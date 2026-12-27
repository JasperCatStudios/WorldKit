import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { getRequestHeaders, saveSettingsDebounced } from '../../../../../script.js';
import { extension_settings } from '../../../../extensions.js';
import { getSettings } from './settings.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import { sceneSettings, saveSceneSettings } from './scene-state.js';
import { sceneNames } from './scene-cast.js';
import { mayJoinScene } from './status-logic.js';
import { keyOf, whoIs } from './who.js';
import { getMarkerPair } from './speaker-marker.js';
import { COGNITION_CHANGED_EVENT, cognitionStore } from './cognition.js';
import { emotionsActive, expressionsModule, classifierApi } from './cognition-emotion.js';
import { waitUntilIdle } from './after-reply.js';
import { splitBySpeaker } from './cognition-emotion-core.js';
import {
    folderFor, labelFromTags, latestParts, pickLabel, chooseSprite, orderCast, spriteArea, layoutSprites, stackOrder,
    latestSpeaker, repairPlacement, isDefaultPlacement, spriteStage, normLabel, spriteLabels, checkCustomName, normalizeMoods, withMoods,
    normalizeHidden, withHidden, splitHidden,
    roomFor, ROOM_LOOKBACK, moveFor, overlayPicture, labelForWord, whyNoSprite,
} from './scene-sprites-core.js';
import { faceForFeeling, talkTime } from './moving-portrait-core.js';
import { createMovingPortrait, loadMovingPack } from './moving-portrait.js';
import { hostPortraitOf } from './host-portrait-core.js';
import { power_user } from '../../../../power-user.js';
import { onMenuClosed, isMenuFolded } from './menu-fold.js';

/**
 * Scene sprites, the SillyTavern side (fork). The rules are in scene-sprites-core.js, the settings in ui-scene-sprites.js.
 *
 * A row of expression sprites outside the chat, one for each person WorldKit has in the scene (scene-cast.js), drawn
 * the way SillyTavern's Character Expressions draws its sprite: on the page beside the chat column, standing on the
 * bottom edge. Each sprite is a file in a SillyTavern sprite folder (characters/<folder>/). Pictures are added and
 * deleted only through SillyTavern's own sprite endpoints, from the Sprites panel, after asking.
 *
 * The expression is each person's own: with Cognition's Check Emotions on, its label for them (SillyTavern's own
 * classifier, already asked once per speaker per reply); otherwise this asks the same classifier for each scene
 * member who speaks in a reply; and a delivery tag in their newest lines ([excited], [cry]) counts too.
 *
 * Off by default, and needs the Scene module on. Off means off: no listeners, no requests, nothing on the page.
 */

const STAGE_ID = 'worldkit-sprite-stage';
const HIDE_ST_CLASS = 'wk-sprites-hide-st';
const MOODS_KEY = 'worldkit_sprite_moods';
const HIDDEN_KEY = 'worldkit_sprite_hidden';
const WAND_ID = 'worldkit_sprites_wand';
/** With an LLM classifying, each label is one more request on the main API, so fewer are asked per reply. */
const LLM_LABELS_MAX = 3;
const LABELS_MAX = 6;

let attached = false;
let drawTimer = 0;
let generation = 0;
let placing = false;
/** The chat placing began in: going to another one ends it, unless the WorldKit menu's bar is there to. */
let placingChat = '';
/** Whose size the bar changes while placing: a card id, or '' for everyone. */
let picked = '';
/** folder -> Promise of its sprite list */
const folders = new Map();
/** image path -> { w, h } */
const sizes = new Map();
/** A browser draws only so many of these at once (a phone the fewest); the rest of a crowd shows the still face. */
const MOVING_MAX = 6;
/** Moving portrait files that could not be read this session, so each is asked for and warned about once. */
const movingBroken = new Set();
/** Card id -> the newest message they spoke in, so a mouth moves for a new line and not for an old one drawn again. */
const heard = new Map();
let settled = false;
/** The last draw, for the status line and the settings section. */
let lastReport = { lines: [], shown: [], missing: {} };
const statusListeners = new Set();

/** The sprite settings, live. */
export function spriteSettings() {
    return sceneSettings().sprites;
}

/** Whether sprites are drawn: WorldKit on, the Scene module on and Show sprites on. */
export function spritesActive() {
    try {
        const s = sceneSettings();
        return Boolean(getSettings().enabled && s.enabled && s.sprites.enabled);
    } catch {
        return false;
    }
}

export function onSpriteStatus(fn) {
    statusListeners.add(fn);
    return () => statusListeners.delete(fn);
}

function notify() {
    for (const fn of [...statusListeners]) {
        try { fn(lastReport); } catch (err) { debugLog('Sprite status listener failed', err); }
    }
}

/** What the last draw showed and why, one line per person in the scene. */
export function spriteReport() {
    return lastReport;
}

/* ---- sprite folders ------------------------------------------------------------------------------------------ */

/** A folder's sprites ({ label, path }[]), read once per session. An unknown folder is an empty list. */
function listSprites(folder) {
    if (!folder) return Promise.resolve([]);
    if (!folders.has(folder)) {
        // A failed read is not remembered as "no sprites": the next draw asks again.
        const p = fetch(`/api/sprites/get?name=${encodeURIComponent(folder)}`)
            .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
            .then(list => (Array.isArray(list) ? list.filter(x => x && x.label && x.path) : []))
            .catch(err => {
                debugLog('Sprites: could not list', folder, err);
                if (folders.get(folder) === p) folders.delete(folder);
                return [];
            });
        folders.set(folder, p);
    }
    return folders.get(folder);
}

/** Reads the folders again (after sprites were added or removed in Character Expressions). */
export function forgetSpriteFolders() {
    folders.clear();
    sizes.clear();
    scheduleDraw(0);
}

/** A folder's sprites read now, never from the session's copy (before a change, so a file added in another tab counts). */
export async function readFolderNow(folder) {
    folders.delete(folder);
    return listSprites(folder);
}

/**
 * Adds one sprite to a folder through SillyTavern's own upload, the one Character Expressions uses. SillyTavern
 * replaces a file of the same name without asking, so the caller asks first (ui-scene-sprites.js). The folder is
 * made if it is not there yet.
 * @param {string} folder
 * @param {string} label one of the expressions
 * @param {File|Blob} file
 * @param {string} spriteName the file name to keep it under, without extension: the label, or label-2 to add another
 */
export async function uploadSprite(folder, label, file, spriteName = label) {
    if (!folder || !label || !file) throw new Error('A folder, an expression and a picture are needed.');
    const form = new FormData();
    form.append('name', folder);
    form.append('label', label);
    form.append('avatar', file);
    form.append('spriteName', spriteName);
    const r = await fetch('/api/sprites/upload', { method: 'POST', headers: getRequestHeaders({ omitContentType: true }), body: form, cache: 'no-cache' });
    if (!r.ok) throw new Error(`SillyTavern did not take the picture (HTTP ${r.status}).`);
    folders.delete(folder);
    scheduleDraw(0);
}

/** Deletes one sprite file (by its name without extension) from a folder, through SillyTavern's own delete. */
export async function deleteSprite(folder, label, spriteName = label) {
    const r = await fetch('/api/sprites/delete', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ name: folder, label, spriteName }) });
    if (!r.ok) throw new Error(`SillyTavern could not delete the sprite (HTTP ${r.status}).`);
    folders.delete(folder);
    scheduleDraw(0);
}

/** How many sprites a folder has, and which labels, for the settings section. */
export async function describeFolder(folder) {
    const list = await listSprites(folder);
    return { count: list.length, labels: [...new Set(list.map(s => String(s.label).toLowerCase()))] };
}

/** An image's natural size, loaded once. */
function sizeOf(path) {
    if (sizes.has(path)) return Promise.resolve(sizes.get(path));
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => { const s = { w: img.naturalWidth || 1, h: img.naturalHeight || 1 }; sizes.set(path, s); resolve(s); };
        img.onerror = () => resolve({ w: 2, h: 3 });
        img.src = path;
    });
}

/**
 * The shape of somebody's place in the row: their moving portrait's, or their neutral picture's (else the first they have), and
 * never the shown expression's. Every expression is drawn as tall as this place, so none makes its person bigger or smaller.
 */
function placeShape(pack, list) {
    if (pack) return Promise.resolve({ w: pack.rig.width || pack.rig.size, h: pack.rig.height || pack.rig.size });
    return sizeOf(chooseSprite(list, 'neutral').path);
}

/* ---- labels ---------------------------------------------------------------------------------------------------- */

function chatMeta() {
    const context = getContext();
    return context?.chatId && context.chatMetadata ? context.chatMetadata : null;
}

function moods() {
    const meta = chatMeta();
    return meta ? normalizeMoods(meta[MOODS_KEY]) : {};
}

/* ---- who you switched off, in this chat ---------------------------------------------------------------------- */

/** The card ids you switched off in this chat. */
export function hiddenInChat() {
    const meta = chatMeta();
    return meta ? normalizeHidden(meta[HIDDEN_KEY]) : [];
}

/** Switches one person's sprite off (true) or back on (false) in this chat. */
export function setHiddenInChat(id, off) {
    const meta = chatMeta();
    if (!meta || !id) return;
    meta[HIDDEN_KEY] = withHidden(meta[HIDDEN_KEY], id, off);
    getContext()?.saveMetadataDebounced?.();
    scheduleDraw(0);
}

/** Everyone back on in this chat. */
export function showEveryone() {
    const meta = chatMeta();
    if (!meta || !normalizeHidden(meta[HIDDEN_KEY]).length) return;
    meta[HIDDEN_KEY] = [];
    getContext()?.saveMetadataDebounced?.();
    scheduleDraw(0);
}

/**
 * The people in the scene with a card, for the quick list: whether each is switched off here, whether their sprite is on
 * the page, why not, and whether they were moved, resized or mirrored.
 */
export function sceneSpriteList() {
    const hidden = new Set(hiddenInChat());
    const onPage = new Set(lastReport.shown.map(x => x.id));
    const { place } = spriteSettings();
    return sceneCards().map(p => {
        const off = hidden.has(p.id);
        const shown = !off && onPage.has(p.id);
        return { id: p.id, name: p.name, off, shown, why: whyNoSprite({ off, shown, missing: lastReport.missing[p.id] }), moved: !isDefaultPlacement(place[p.id] && repairPlacement(place[p.id])) };
    });
}

/* ---- custom expressions: SillyTavern's own list ---------------------------------------------------------------- */

/** Character Expressions' custom expressions (extension_settings.expressions.custom), as they stand now. */
export function customExpressions() {
    const list = extension_settings?.expressions?.custom;
    return Array.isArray(list) ? list.map(normLabel).filter(Boolean) : [];
}

/** Every expression on offer: the 28, then the custom ones. */
export function offeredLabels() {
    return spriteLabels(customExpressions());
}

/**
 * Adds a custom expression to Character Expressions' own list, by its rules, so both see it. SillyTavern's own
 * Expressions settings show it after their next redraw (a reload at the latest).
 * @returns {{ ok: boolean, name: string, reason: string }}
 */
export function addCustomExpression(raw) {
    const check = checkCustomName(raw, customExpressions());
    if (!check.ok) return check;
    if (!extension_settings.expressions || typeof extension_settings.expressions !== 'object') extension_settings.expressions = {};
    if (!Array.isArray(extension_settings.expressions.custom)) extension_settings.expressions.custom = [];
    extension_settings.expressions.custom.push(check.name);
    saveSettingsDebounced();
    scheduleDraw(0);
    return check;
}

/**
 * Takes a custom expression off the list, as Character Expressions' Remove does: its pictures stay in every folder.
 * A fallback that was this expression goes back to SillyTavern's (joy) and WorldKit's (neutral) defaults.
 */
export function removeCustomExpression(name) {
    const list = extension_settings?.expressions?.custom;
    if (!Array.isArray(list)) return false;
    const i = list.findIndex(x => String(x).toLowerCase() === String(name).toLowerCase());
    if (i < 0) return false;
    list.splice(i, 1);
    if (extension_settings.expressions.fallback_expression === name) extension_settings.expressions.fallback_expression = 'joy';
    const s = spriteSettings();
    if (s.fallback === name) { s.fallback = 'neutral'; saveSceneSettings(); }
    saveSettingsDebounced();
    scheduleDraw(0);
    return true;
}

function saveMoods(next) {
    const meta = chatMeta();
    if (!meta) return;
    meta[MOODS_KEY] = next;
    getContext()?.saveMetadataDebounced?.();
}

/** The classifier's newest label for a card id: Cognition's when it is labelling, this module's own otherwise. */
function classifiedFor(id) {
    if (spriteSettings().source !== 'classifier') return null;
    try {
        if (emotionsActive()) {
            const f = cognitionStore()?.feelings?.[id];
            return f?.label ? { label: f.label, messageId: f.messageId } : null;
        }
    } catch { /* no Cognition store */ }
    const f = moods()[id];
    return f?.label ? { label: f.label, messageId: f.messageId } : null;
}

const resolveCard = (name, messageId = null) => {
    const card = name ? whoIs(name, { messageId }).card : null;
    return card?.id && card.name ? card : null;
};

const running = new Set();
/** Replies whose text changed (a swipe) while they were being read: read once more when that read ends. */
const readAgain = new Set();

/**
 * Asks SillyTavern's classifier for the expression of each scene member who speaks in one reply, when Cognition is
 * not already doing so. Never throws.
 */
async function classifyReply(messageId) {
    const s = spriteSettings();
    if (!spritesActive() || s.source !== 'classifier' || emotionsActive()) return;
    if (running.has(messageId)) { readAgain.add(messageId); return; }
    const api = classifierApi();
    if (api === '') return;
    running.add(messageId);
    try {
        await waitUntilIdle();
        const context = getContext();
        const chatId = context?.chatId;
        const message = context?.chat?.[messageId];
        if (!message || message.is_system) return;
        const mod = await expressionsModule();
        if (!mod?.getExpressionLabel) return;
        // A swipe changes the same message object, so its text and swipe are what say it is still this reply.
        const swipeAt = message.swipe_id ?? 0;
        const textAt = String(message.mes ?? '');
        const sameReply = () => getContext()?.chatId === chatId && getContext()?.chat?.[messageId] === message
            && (message.swipe_id ?? 0) === swipeAt && String(message.mes ?? '') === textAt;
        let marker = {};
        try { marker = getMarkerPair(); } catch { /* defaults */ }
        const here = new Set(sceneNames().map(n => String(n).toLowerCase()));
        const isLlm = Number(api) === 2 || Number(api) === 3;
        const parts = splitBySpeaker(String(message.mes ?? ''), marker, '')
            .map(p => ({ ...p, card: resolveCard(p.name, messageId) }))
            .filter(p => p.card && here.has(keyOf(p.card).toLowerCase()) && String(p.text).trim().length >= 4)
            .slice(0, isLlm ? LLM_LABELS_MAX : LABELS_MAX);
        const labels = [];
        for (const p of parts) {
            try {
                const label = normLabel(await mod.getExpressionLabel(String(p.text).slice(0, 1500)));
                if (label) labels.push({ id: p.card.id, label });
            } catch (err) { debugLog('Sprites: one expression label failed', err); }
            if (!sameReply()) { readAgain.add(messageId); return; }
        }
        if (!labels.length || !sameReply()) return;
        saveMoods(withMoods(moods(), labels, messageId));
        debugLog('Sprites: expressions', labels);
        scheduleDraw(0);
    } catch (err) {
        console.warn(LOG_PREFIX, 'Sprites could not classify a reply', err);
    } finally {
        running.delete(messageId);
        if (readAgain.delete(messageId)) classifyReply(messageId);
    }
}

/* ---- drawing --------------------------------------------------------------------------------------------------- */

function stage() {
    let el = document.getElementById(STAGE_ID);
    if (!el) {
        el = document.createElement('div');
        el.id = STAGE_ID;
        el.setAttribute('aria-hidden', 'true');
        document.body.append(el);
    }
    el.classList.toggle('wk-placing', placing);
    return el;
}

function removeStage() {
    document.getElementById(STAGE_ID)?.remove();
    document.body.classList.remove(HIDE_ST_CLASS);
}

/** The chat column's edges, for the area beside it. */
function chatBox() {
    const sheld = document.getElementById('sheld');
    const r = sheld?.getBoundingClientRect?.();
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    return { viewport: vw, chatLeft: r ? r.left : vw / 2, chatRight: r ? r.right : vw / 2, chatTop: r && r.height ? r.top : vh };
}

/** Whether SillyTavern's Visual Novel mode is on (its body class, set on phones too). */
export function isVisualNovel() {
    return document.body.classList.contains('waifuMode');
}

export function scheduleDraw(ms = 60) {
    clearTimeout(drawTimer);
    drawTimer = setTimeout(() => { draw().catch(err => console.warn(LOG_PREFIX, 'Sprites failed to draw', err)); }, ms);
}

/** Who is in the scene with a card, in the order they joined. */
function sceneCards() {
    const out = [];
    const seen = new Set();
    for (const name of sceneNames()) {
        const card = resolveCard(name);
        if (!card || seen.has(card.id)) continue;
        seen.add(card.id);
        out.push({ id: card.id, name: keyOf(card), card });
    }
    return out;
}

/** Someone's moving portrait file, or null: none, switched off, or not readable (then their sprites are used). */
async function movingPackOf(card) {
    const url = spriteSettings().moving ? card?.teaMoving : '';
    if (!url || movingBroken.has(url)) return null;
    try {
        return await loadMovingPack(url);
    } catch (err) {
        movingBroken.add(url);
        console.warn(LOG_PREFIX, `The moving portrait of ${card.name} could not be read, so their sprites are used`, err);
        return null;
    }
}

function dropMoving(holder) {
    clearTimeout(holder.wkMoving?.timer);
    holder.wkMoving?.made?.stop();
    holder.wkMoving?.made?.el.remove();
    delete holder.wkMoving;
    holder.querySelector('.wk-sprite-body img').style.display = '';
}

/** Puts the moving portrait over the still face, or takes it off. The still face stays until the moving one is ready. */
function showMoving(holder, item, moves) {
    const url = item.pack && moves ? item.p.card.teaMoving : '';
    const still = Boolean(power_user?.reduced_motion) || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (holder.wkMoving && (holder.wkMoving.url !== url || holder.wkMoving.still !== still)) dropMoving(holder);
    if (!url) return;
    if (!holder.wkMoving) {
        const mine = holder.wkMoving = { url, still, made: null, timer: 0, face: '', until: 0 };
        createMovingPortrait(item.pack, { still, uncut: true }).then(made => {
            if (holder.wkMoving !== mine || !holder.isConnected) { made.stop(); return; }
            mine.made = made;
            const img = holder.querySelector('.wk-sprite-body img');
            made.el.style.transform = img.style.transform;
            img.style.display = 'none';
            img.before(made.el);
            made.face(mine.face);
            made.talk(Date.now() < mine.until);
            made.start();
        }).catch(err => {
            movingBroken.add(url);
            console.warn(LOG_PREFIX, `The moving portrait of ${item.p.name} could not be drawn, so the still picture stays`, err);
        });
    }
    const m = holder.wkMoving;
    m.face = item.file.label;
    m.made?.face(m.face);
}

/** The mouth moves for about as long as the line takes to say. */
function speakNow(holder, text) {
    const m = holder.wkMoving;
    if (!m) return;
    const ms = talkTime(text);
    m.until = Date.now() + ms;
    m.made?.talk(true);
    clearTimeout(m.timer);
    m.timer = setTimeout(() => m.made?.talk(false), ms);
}

/**
 * People who are not shown but whose room the row keeps: in the scene past the most-shown limit, or stepped out of it after
 * speaking within the last messages. Somebody quiet for a moment who then speaks again must not make the others grow and
 * shrink. Never those you switched off.
 */
function keptRoom(people, shownIds, parts, chatLength) {
    const kept = new Map(people.filter(p => !shownIds.has(p.id)).map(p => [p.id, p.card]));
    const inScene = new Set(people.map(p => p.id));
    for (const part of parts.values()) {
        if (part.messageId < chatLength - ROOM_LOOKBACK || !mayJoinScene(part.name)) continue;
        const card = resolveCard(part.name, part.messageId);
        if (card && !inScene.has(card.id)) kept.set(card.id, card);
    }
    for (const id of hiddenInChat()) kept.delete(id);
    return [...kept.values()];
}

/** The place shapes of people who are not shown; those with no pictures take no room. */
async function shapesOf(cards) {
    const shapes = await Promise.all(cards.map(async card => {
        const pack = await movingPackOf(card);
        const list = pack ? [] : await listSprites(folderFor(card));
        return pack || list.length ? placeShape(pack, list) : null;
    }));
    return shapes.filter(Boolean);
}

async function draw() {
    const gen = ++generation;
    if (!spritesActive() || !chatMeta()) {
        removeStage();
        lastReport = { lines: spritesActive() ? ['No chat is open.'] : [], shown: [], missing: {} };
        notify();
        return;
    }
    const s = spriteSettings();
    const context = getContext();
    let marker = {};
    try { marker = getMarkerPair(); } catch { /* defaults */ }
    const people = sceneCards();
    const parts = latestParts(context.chat, { marker, resolve: (n, at) => { const c = resolveCard(n, at); return c ? keyOf(c) : ''; } });
    const lastSpoke = new Map();
    for (const p of people) {
        const part = parts.get(p.name.toLowerCase());
        if (part) lastSpoke.set(p.id, part.at);
    }

    const lines = [];
    /** Card id -> why their sprite is not on the page (whyNoSprite). */
    const missing = {};
    const strangers = sceneNames().filter(n => !resolveCard(n));
    if (!people.length && !strangers.length) lines.push('Nobody is in the scene yet. A speaker tag (⟦Name⟧) in a reply puts someone in it.');
    for (const n of strangers) lines.push(`${n}: in the scene, but has no WorldKit card, so no sprite.`);

    const labels = offeredLabels();
    const { on, off } = splitHidden(people, hiddenInChat());
    for (const p of off) lines.push(`${p.name}: in the scene, switched off in this chat.`);
    const ordered = orderCast(on, s, lastSpoke);
    const shownIds = new Set(ordered.map(p => p.id));
    for (const p of on) {
        if (shownIds.has(p.id)) continue;
        missing[p.id] = { crowd: s.maxShown };
        lines.push(`${p.name}: in the scene, not shown (more than ${s.maxShown} people).`);
    }

    const items = [];
    for (const p of ordered) {
        const folder = folderFor(p.card);
        const pack = await movingPackOf(p.card);
        const list = pack ? [] : await listSprites(folder);
        if (gen !== generation) return;
        if (!pack && !list.length) {
            missing[p.id] = { folder };
            lines.push(`${p.name}: in the scene, but the sprite folder "${folder}" has no sprites.`);
            continue;
        }
        const part = parts.get(p.name.toLowerCase());
        const tagged = s.source === 'none' ? null : (part ? { label: labelFromTags(part.text, labels), messageId: part.messageId } : null);
        const classified = classifiedFor(p.id);
        const label = s.source === 'none' ? s.fallback : pickLabel({ classified, tagged: tagged?.label ? tagged : null, fallback: s.fallback });
        const face = pack ? faceForFeeling(labelForWord(label, labels) || label, pack.rig.names) : '';
        const file = pack ? { label: face, path: pack.img[`face-${face}`], mirrored: false } : chooseSprite(list, label, s.fallback);
        // A portrait cut in layers has no whole picture of a face.
        if (pack && pack.kind !== 'pictures') file.path = hostPortraitOf(p.card);
        if (!file) { missing[p.id] = { folder }; continue; }
        const why = s.source === 'none' ? 'always the fallback'
            : classified && (!tagged?.label || classified.messageId > tagged.messageId) && normLabel(classified.label) === label ? `the classifier, message #${classified.messageId}`
                : tagged?.label === label ? `a tag in message #${tagged.messageId}` : 'the fallback';
        items.push({ p, folder, list, part, file, pack, why, feeling: normLabel(label) });
    }

    for (const item of items) {
        lines.push(item.pack ? `${item.p.name}: in the scene, moving portrait, showing ${item.file.label} (from ${item.why}).` : `${item.p.name}: in the scene, folder "${item.folder}" (${item.list.length} sprites), showing ${item.file.label}${item.file.mirrored ? ' mirrored' : ''} (from ${item.why}).`);
    }

    // The effects' switches (removing pairs took this line with it, and every draw then stopped here).
    const fx = s.fx;
    const size = await Promise.all(items.map(i => placeShape(i.pack, i.list)));
    const others = await shapesOf(keptRoom(on, shownIds, parts, context.chat.length));
    // The shown pictures are loaded before anything changes, so none is swapped in half loaded.
    await Promise.all(items.map(i => (i.pack ? null : sizeOf(i.file.path))));
    const overlayList = fx.overlays ? await listSprites(fx.overlayFolder) : [];
    if (gen !== generation) return;

    const host = stage();
    host.classList.toggle('wk-reduced', Boolean(power_user?.reduced_motion));
    // The stage runs from under SillyTavern's top bar to the bottom of the window (scene.css), so its own height is the room.
    const stageBox = host.getBoundingClientRect?.() || { top: 0, height: 0 };
    const stageHeight = Math.max(100, stageBox.height || window.innerHeight || 0);
    const vn = isVisualNovel();
    host.classList.toggle('wk-vn', vn);
    const chat = chatBox();
    const where = spriteStage(s, { vn, viewport: chat.viewport, stageHeight, chatLeft: chat.chatLeft, chatRight: chat.chatRight, chatTop: chat.chatTop - (stageBox.top || 0) });
    const area = where.area;
    const sized = items.map((i, n) => {
        const place = repairPlacement(s.place[i.p.id]);
        return { key: i.p.id, width: where.room * (size[n].w / size[n].h), height: where.room, scale: place.scale / 100 };
    });
    const crowd = roomFor([...size, ...others].map(x => where.room * (x.w / x.h)), s.maxShown);
    const spots = layoutSprites({ area, items: sized, crowd, spacing: s.spacing, align: where.align, offsetX: s.offsetX, offsetY: s.offsetY + where.floor, place: s.place, overlap: vn ? 0.4 : 0 });
    const z = stackOrder(items.map(i => i.p.id), lastSpoke);
    const speaker = latestSpeaker(items.map(i => i.p.id), lastSpoke);
    const focus = s.focusLatest && items.length > 1 ? speaker : '';

    const keep = new Set();
    items.forEach((item, n) => {
        const spot = spots[n];
        keep.add(item.p.id);
        let holder = host.querySelector(`.wk-sprite[data-id="${CSS.escape(item.p.id)}"]`);
        if (!holder) {
            holder = document.createElement('div');
            holder.className = 'wk-sprite wk-sprite-new';
            holder.dataset.id = item.p.id;
            const body = document.createElement('div');
            body.className = 'wk-sprite-body';
            const img = document.createElement('img');
            img.alt = '';
            img.draggable = false;
            body.append(img);
            const mark = document.createElement('div');
            mark.className = 'wk-sprite-mark';
            mark.append(document.createElement('img'));
            const tag = document.createElement('span');
            tag.className = 'wk-sprite-name';
            holder.append(body, mark, tag);
            host.append(holder);
            wireDrag(holder);
            requestAnimationFrame(() => holder.classList.remove('wk-sprite-new'));
        }
        holder.classList.remove('wk-sprite-leaving');
        const before = holder.dataset.expression || '';
        // The feeling, not the picture: somebody with only a few pictures still gets the move and the mark for it.
        const changed = before !== item.file.label || holder.dataset.feeling !== item.feeling;
        holder.dataset.feeling = item.feeling;
        const img = holder.querySelector('.wk-sprite-body img');
        if (img.getAttribute('src') !== item.file.path) img.setAttribute('src', item.file.path);
        const place = repairPlacement(s.place[item.p.id]);
        img.style.transform = place.flip ? 'scaleX(-1)' : '';
        if (holder.wkMoving?.made) holder.wkMoving.made.el.style.transform = img.style.transform;
        showMoving(holder, item, items.slice(0, n).filter(i => i.pack).length < MOVING_MAX);
        const spokeIn = item.part?.messageId;
        if (settled && spokeIn !== undefined && spokeIn !== heard.get(item.p.id) && spokeIn === context.chat.length - 1) speakNow(holder, item.part.text);
        if (spokeIn !== undefined) heard.set(item.p.id, spokeIn);
        holder.title = `${item.p.name}: ${item.file.label}`;
        holder.dataset.expression = item.file.label;
        holder.querySelector('.wk-sprite-name').textContent = `${item.p.name} · ${item.file.label}`;
        // Under a finger: a reply arriving must not pull it back to where it stood.
        if (!holder.classList.contains('wk-sprite-dragging')) Object.assign(holder.style, { left: `${spot.left}px`, bottom: `${spot.bottom}px` });
        Object.assign(holder.style, {
            width: `${spot.width}px`, height: `${spot.height}px`,
            zIndex: String(z.get(item.p.id) || 1),
        });
        holder.classList.toggle('wk-sprite-picked', placing && picked === item.p.id);
        holder.classList.toggle('wk-sprite-dim', Boolean(focus) && focus !== item.p.id);
        holder.style.setProperty('--wk-sprite-dim', String(1 - s.dim / 100));

        // A small move when the expression changes (once, not on a loop).
        const body = holder.querySelector('.wk-sprite-body');
        const move = fx.moves && changed && before ? moveFor(item.feeling) : '';
        if (move) {
            body.className = 'wk-sprite-body';
            void body.offsetWidth;
            body.classList.add(`wk-move-${move}`);
            body.addEventListener('animationend', () => { body.className = 'wk-sprite-body'; }, { once: true });
        }

        // The mark above the head: shown when the expression changes, for a few seconds, or kept on.
        const mark = holder.querySelector('.wk-sprite-mark');
        const pic = fx.overlays ? overlayPicture(item.feeling, overlayList) : null;
        mark.style.setProperty('--wk-mark-size', `${fx.overlaySize}%`);
        mark.style.setProperty('--wk-mark-left', `${fx.overlayX}%`);
        mark.style.setProperty('--wk-mark-top', `${fx.overlayY}%`);
        if (!pic) { mark.classList.remove('wk-mark-show'); mark.dataset.kind = ''; }
        else if (changed || fx.overlayStay || mark.dataset.kind !== pic.kind) {
            const mi = mark.querySelector('img');
            if (mi.getAttribute('src') !== pic.src) mi.setAttribute('src', pic.src);
            mark.dataset.kind = pic.kind;
            mark.classList.remove('wk-mark-show');
            void mark.offsetWidth;
            mark.classList.add('wk-mark-show');
            clearTimeout(Number(mark.dataset.timer) || 0);
            if (!fx.overlayStay) mark.dataset.timer = String(setTimeout(() => mark.classList.remove('wk-mark-show'), 4000));
        }
    });
    for (const holder of host.querySelectorAll('.wk-sprite')) {
        if (keep.has(holder.dataset.id) || holder.classList.contains('wk-sprite-leaving')) continue;
        holder.classList.add('wk-sprite-leaving');
        setTimeout(() => { if (holder.classList.contains('wk-sprite-leaving')) holder.remove(); }, 300);
    }
    document.body.classList.toggle(HIDE_ST_CLASS, Boolean(s.hideSillyTavern && items.length));

    settled = true;
    lastReport = { lines, missing, shown: items.map((i, n) => ({ id: i.p.id, name: i.p.name, folder: i.folder, label: i.file.label, mirrored: Boolean(i.file.mirrored), ...spots[n] })) };
    notify();
}

/** The overlay folder's pictures, for the Overlays panel. */
export function overlayFolderSprites() {
    return readFolderNow(spriteSettings().fx.overlayFolder);
}

/* ---- placing by hand ------------------------------------------------------------------------------------------- */

/** Whether the sprites can be dragged and resized on the page. Not saved: it is off again after a reload. */
export function isPlacing() {
    return placing;
}

export function setPlacing(on) {
    const next = !!on;
    if (next === placing) return;
    placing = next;
    placingChat = placing ? getContext()?.chatId : '';
    if (placing) document.addEventListener('keydown', onPlacingKey, true);
    else document.removeEventListener('keydown', onPlacingKey, true);
    if (spritesActive()) {
        stage();
        scheduleDraw(0);
    }
    notify();
}

/** Escape ends placing too, so the sprites never stay in the way. */
function onPlacingKey(e) {
    if (e.key !== 'Escape' || !placing) return;
    // SillyTavern stops the reply being written on Escape: with no menu open this press is only for the sprites.
    if (!isMenuFolded()) e.stopPropagation();
    setPlacing(false);
}

// The sprites catch every tap while placing lasts: closing the menu it was started from ends it.
onMenuClosed(() => { if (placing) setPlacing(false); });

/** Who the size slider on the bar is for while placing: a card id, or '' for everyone. */
export function pickedSprite() {
    return picked;
}

export function pickSprite(id) {
    picked = String(id || '');
    for (const h of document.querySelectorAll(`#${STAGE_ID} .wk-sprite`)) h.classList.toggle('wk-sprite-picked', placing && h.dataset.id === picked);
    notify();
}

/** One person's size, 20 to 300 percent; their place and mirror stay. */
export function setSpriteScale(id, scale) {
    savePlace(id, { ...repairPlacement(spriteSettings().place[id]), scale });
    scheduleDraw(0);
}

/** One person's move, size and mirror back to none, or with no id everyone's. */
export function resetSpritePlace(id = '') {
    const s = spriteSettings();
    if (id) delete s.place[id]; else s.place = {};
    saveSceneSettings();
    scheduleDraw(0);
}

function savePlace(id, place) {
    const s = spriteSettings();
    const fixed = repairPlacement(place);
    if (isDefaultPlacement(fixed)) delete s.place[id];
    else s.place[id] = fixed;
    saveSceneSettings();
}

/** Drag moves one sprite and keeps the move as that person's nudge; the wheel makes them bigger or smaller. */
function wireDrag(holder) {
    holder.addEventListener('pointerdown', (e) => {
        // One finger drags; a second one on the same sprite is no second drag.
        if (!placing || e.button !== 0 || holder.classList.contains('wk-sprite-dragging')) return;
        e.preventDefault();
        const id = holder.dataset.id;
        pickSprite(id);
        const start = repairPlacement(spriteSettings().place[id]);
        const from = { x: e.clientX, y: e.clientY, left: parseFloat(holder.style.left) || 0, bottom: parseFloat(holder.style.bottom) || 0 };
        holder.setPointerCapture?.(e.pointerId);
        holder.classList.add('wk-sprite-dragging');
        let at = from;
        const move = (ev) => {
            if (ev.pointerId !== e.pointerId) return;
            at = { x: ev.clientX, y: ev.clientY };
            holder.style.left = `${from.left + ev.clientX - from.x}px`;
            holder.style.bottom = `${from.bottom - (ev.clientY - from.y)}px`;
        };
        const up = (ev) => {
            if (ev.pointerId !== e.pointerId) return;
            // A drag the device cuts short ends where the finger last was: that event has no place of its own.
            if (ev.type !== 'pointercancel') at = { x: ev.clientX, y: ev.clientY };
            holder.removeEventListener('pointermove', move);
            holder.removeEventListener('pointerup', up);
            holder.removeEventListener('pointercancel', up);
            holder.classList.remove('wk-sprite-dragging');
            savePlace(id, { ...start, x: start.x + Math.round(at.x - from.x), y: start.y - Math.round(at.y - from.y) });
            scheduleDraw(0);
        };
        holder.addEventListener('pointermove', move);
        holder.addEventListener('pointerup', up);
        holder.addEventListener('pointercancel', up);
    });
    holder.addEventListener('wheel', (e) => {
        if (!placing) return;
        e.preventDefault();
        const id = holder.dataset.id;
        const p = repairPlacement(spriteSettings().place[id]);
        if (picked !== id) pickSprite(id);
        setSpriteScale(id, p.scale + (e.deltaY < 0 ? 5 : -5));
    }, { passive: false });
}

/* ---- switching on and off -------------------------------------------------------------------------------------- */

const onCast = () => scheduleDraw();
const onReply = (messageId) => {
    scheduleDraw();
    const id = Number(messageId);
    if (Number.isInteger(id)) classifyReply(id).catch(err => debugLog('Sprites: classify failed', err));
};
const onSwiped = (messageId) => {
    const id = Number(messageId);
    if (Number.isInteger(id)) {
        const before = moods();
        const after = withMoods(before, [], id);
        if (Object.keys(after).length !== Object.keys(before).length) saveMoods(after);
    }
    scheduleDraw();
};
const onChat = () => {
    // A draw from the chat just left, still waiting on a folder or a size, must not put its cast back.
    generation++;
    // Reading the same chat again (SillyTavern does after some edits) is not going to another one.
    if (placing && !isMenuFolded() && getContext()?.chatId !== placingChat) setPlacing(false);
    const host = document.getElementById(STAGE_ID);
    if (host) host.replaceChildren();
    heard.clear();
    settled = false;
    scheduleDraw(800);
};
const onResize = () => scheduleDraw(120);

const HANDLERS = [
    ['sillynpc-status-updated', onCast],
    [COGNITION_CHANGED_EVENT, onCast],
    [event_types.CHARACTER_MESSAGE_RENDERED, onReply],
    [event_types.USER_MESSAGE_RENDERED, onCast],
    [event_types.MESSAGE_SWIPED, onSwiped],
    [event_types.MESSAGE_EDITED, onCast],
    [event_types.MESSAGE_UPDATED, onCast],
    [event_types.MESSAGE_DELETED, onCast],
    [event_types.CHAT_CHANGED, onChat],
];

/** "Who's showing" in the wand menu beside the chat box, so the quick list is a tap away on a phone too. */
function addWandEntry() {
    try {
        const menu = document.getElementById('extensionsMenu');
        if (!(menu instanceof HTMLElement) || document.getElementById(WAND_ID)) return;
        const item = document.createElement('div');
        item.id = WAND_ID;
        item.classList.add('list-group-item', 'flex-container', 'flexGap5');
        item.title = 'Choose whose sprites show in this scene, and move or resize them';
        const icon = document.createElement('div');
        icon.classList.add('fa-solid', 'fa-users-viewfinder', 'extensionsMenuExtensionButton');
        const label = document.createElement('span');
        label.textContent = 'Who\'s showing';
        item.append(icon, label);
        item.addEventListener('click', () => {
            import('./ui-scene-sprites.js').then(m => m.openWhoIsShowing()).catch(err => console.warn(LOG_PREFIX, 'Who\'s showing failed to open', err));
        });
        menu.append(item);
    } catch (err) { debugLog('Sprites: no wand entry', err); }
}

/** Visual Novel mode switched on or off (SillyTavern's body class), or the chat strip changed size: lay out again. */
let bodyWatch = null;
let chatWatch = null;
function watchLayout(on) {
    if (on) {
        if (!bodyWatch && typeof MutationObserver === 'function') {
            let wasVn = isVisualNovel();
            bodyWatch = new MutationObserver(() => {
                const vn = isVisualNovel();
                if (vn !== wasVn) { wasVn = vn; scheduleDraw(50); }
            });
            bodyWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        }
        const sheld = document.getElementById('sheld');
        if (!chatWatch && sheld && typeof ResizeObserver === 'function') {
            chatWatch = new ResizeObserver(() => scheduleDraw(120));
            chatWatch.observe(sheld);
        }
    } else {
        bodyWatch?.disconnect(); bodyWatch = null;
        chatWatch?.disconnect(); chatWatch = null;
    }
}

function attach() {
    addWandEntry();
    watchLayout(true);
    if (attached) return;
    for (const [name, fn] of HANDLERS) if (name) eventSource.on(name, fn);
    window.addEventListener('resize', onResize);
    attached = true;
}

function detach() {
    document.getElementById(WAND_ID)?.remove();
    watchLayout(false);
    if (!attached) return;
    for (const [name, fn] of HANDLERS) if (name) eventSource.removeListener(name, fn);
    window.removeEventListener('resize', onResize);
    attached = false;
}

/** Starts or stops the sprites to match the settings, and redraws. Call after any change to them. */
export function syncSceneSprites() {
    if (spritesActive()) {
        attach();
        scheduleDraw(0);
    } else {
        detach();
        clearTimeout(drawTimer);
        generation++;
        setPlacing(false);
        removeStage();
        lastReport = { lines: [], shown: [], missing: {} };
        notify();
    }
}

export function initSceneSprites() {
    syncSceneSprites();
}
