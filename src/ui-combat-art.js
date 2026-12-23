import { getRequestHeaders } from '../../../../../script.js';
import { getContext } from '../../../../st-context.js';
import { POPUP_TYPE, POPUP_RESULT, Popup } from '../../../../popup.js';
import { getSettings } from './settings.js';
import { activeCombatType, genericClasses, armoury } from './combat-access.js';
import { getTypeData } from './combat-store.js';
import {
    artSettings, saveArtSettings, loadArtIndex, artFiles, artIgnored, artStatus, availableSounds, previewArt, primeArt, whenArtDone, stopArt,
    previewSound, noteChanged, shownUrl, knownNames,
} from './combat-art.js';
import {
    ART_FOLDER, ART_KINDS, ART_KIND_LABELS, ANYONE, DEFAULT_KIND_SOUNDS, SPEEDS, artSlug, hintedSound,
    slotFiles, planUploads, uploadRequest, savedFileName, parseArtFileName, normalizeSpecial, saveSpecial, removeSpecial, lookName, lookWho,
} from './combat-art-core.js';

import { PRODUCT_NAME } from './constants.js';
import { foldMenu, unfoldMenu } from './menu-fold.js';

/**
 * Modules, Combat, Combat Art (fork).
 *
 *   Pictures   pick a person, and their moments and abilities show as tiles. Tap an empty tile to add its picture,
 *              a full one to replace it or add another; Add several saves a batch named after the moments. Every
 *              picture is saved under the name a fight looks for, so nothing is renamed by hand. Replacing asks
 *              first; deleting asks first. Each full tile plays its picture with its sound and picks its sound.
 *   Sounds     the sound of each of the world's abilities and attacks, and of each moment, each with a play button.
 *
 * The rules are in combat-art-core.js.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const button = (label, onClick, className = 'menu_button', title = '') => {
    const b = el('button', className, label);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(e); });
    return b;
};

const check = (labelText, value, onChange, hint) => {
    const label = el('label', 'checkbox_label');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = value;
    box.addEventListener('change', () => onChange(box.checked));
    label.append(box, el('span', '', labelText));
    if (hint) label.title = hint;
    return label;
};

const field = (labelText, control, hint) => {
    const wrap = el('div', 'sillynpc-combat-field');
    const label = el('label', '', labelText);
    if (hint) label.title = hint;
    wrap.append(label, control);
    return wrap;
};

const nice = (slug) => String(slug || '').replace(/_/g, ' ');

/** Which person the Pictures list shows; kept while the tab is redrawn. */
let shownWho = '';
/** In a world with a look of its own: whether the tiles show that look's pictures, or the shared ones. */
let lookShown = true;

/* ---- sounds ------------------------------------------------------------------------- */

/**
 * A sound list with its play button. The first option is the default (named), then silence, then every sound by group.
 * The button plays what the list shows: the default's sound when the default is picked.
 */
function soundPicker(sounds, value, defaultName, onChange) {
    const wrap = el('div', 'sillynpc-combat-art-sound');
    const select = el('select', 'text_pole');
    select.append(new Option(defaultName ? `Default (${nice(defaultName)})` : 'Default (none)', ''));
    select.append(new Option('No sound', 'none'));
    const groups = new Map();
    for (const [name, info] of sounds) {
        const g = info.group || 'Sounds';
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(name);
    }
    for (const [g, names] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const og = el('optgroup');
        og.label = g;
        for (const n of names.sort()) og.append(new Option(nice(n), n));
        select.append(og);
    }
    if (value && value !== 'none' && !sounds.has(value)) select.append(new Option(`${nice(value)} (not in the sound maps)`, value));
    select.value = value || '';
    const play = button('', async () => {
        const name = select.value === 'none' ? '' : (select.value || defaultName);
        if (!name) { toastr.info('No sound is picked for this one.', PRODUCT_NAME); return; }
        if (!await previewSound(name)) toastr.info('That sound did not play. It may be missing from the sound maps, or the browser wants a tap first.', PRODUCT_NAME);
    }, 'menu_button sillynpc-combat-art-play fa-solid fa-play', 'Play this sound');
    const sync = () => { play.disabled = select.value === 'none' || (!select.value && !defaultName); };
    select.addEventListener('change', () => { sync(); onChange(select.value); });
    sync();
    wrap.append(select, play);
    return wrap;
}

function setPick(key, value) {
    const picks = { ...artSettings().picks };
    if (value) picks[key] = value; else delete picks[key];
    Object.assign(artSettings(), { picks });
    saveArtSettings();
}

/** The sound a picture or an ability gets when nothing is picked for it, if the maps have it. */
function defaultSoundFor(what, sounds) {
    const s = artSettings();
    const isKind = ART_KINDS.includes(what);
    const kind = isKind ? what : 'attack';
    for (const n of [isKind ? '' : hintedSound([what], kind), s.kindSounds[kind], DEFAULT_KIND_SOUNDS[kind]]) if (n && sounds.has(n)) return n;
    return '';
}

/* ---- people and what they can have ------------------------------------------------ */

/** Everyone a picture can be for: the persona, the characters and this world's generic enemy classes, by name. */
export function people() {
    const out = [];
    try { const me = getContext()?.name1; if (me) out.push({ name: me, record: (getSettings().characters || []).find(c => c?.name === me) || null }); } catch { /* no persona */ }
    for (const c of getSettings().characters || []) if (c?.name) out.push({ name: c.name, record: c });
    try { for (const g of genericClasses(activeCombatType()?.id) || []) if (g?.name) out.push({ name: g.name, record: null, generic: true }); } catch { /* none */ }
    const seen = new Set();
    return out.filter(p => { const k = artSlug(p.name); if (!k || k === ANYONE || seen.has(k)) return false; seen.add(k); return true; })
        .sort((a, b) => a.name.localeCompare(b.name));
}

/** The world's abilities, actions and named weapons, by label. */
function worldThings() {
    const type = activeCombatType();
    const abilities = [...new Set((type?.abilities || []).map(a => a.label).filter(Boolean))].sort();
    const actions = [...new Set((type?.actions || []).map(a => a.label).filter(Boolean))].sort();
    let weapons = [];
    try { weapons = [...new Set(armoury(type?.id).map(i => i.name).filter(Boolean))].sort(); } catch { /* no armoury */ }
    return { abilities, actions, weapons };
}

/** What one person has on their sheet: their abilities' labels and the names of what they carry. */
function ownThings(record) {
    const type = activeCombatType();
    if (!record || !type) return [];
    let data = null;
    try { data = getTypeData(record, type.dataKey); } catch { return []; }
    const ids = new Set([...(data?.abilities || []), ...(data?.unlocked || [])]);
    const labels = (type.abilities || []).filter(a => ids.has(a.id)).map(a => a.label);
    const gear = [...(data?.gear?.items || []).map(i => i?.name), data?.weapon?.name].filter(Boolean);
    return [...new Set([...labels, ...gear])];
}

/* ---- saving and deleting -------------------------------------------------------- */

export function readFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('Could not read the file.'));
        reader.readAsDataURL(file);
    });
}

/**
 * Saves one picture with SillyTavern's upload route, under the name the fight looks for, and answers the name it was
 * saved under. (SillyTavern's own saveBase64AsFile turns the dots of WHO.WHAT into underscores; see uploadRequest.)
 */
async function uploadPicture(base64, whoName, what, variant, format) {
    const body = uploadRequest(whoName, what, variant, format);
    const response = await fetch('/api/images/upload', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ image: base64, ...body }),
    });
    let answer = null;
    try { answer = await response.json(); } catch { /* no body */ }
    if (!response.ok) throw new Error(answer?.error || `SillyTavern did not save the picture (it answered ${response.status}).`);
    const name = savedFileName(answer?.path);
    if (!name) throw new Error('SillyTavern did not say where it saved the picture.');
    return name;
}

export async function deleteFile(url) {
    const response = await fetch('/api/images/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ path: decodeURIComponent(url).replace(/^\//, '') }),
    });
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
}

/**
 * Saves one picture into a slot. 'replace' saves it as the slot's picture and then deletes the slot's other files (only
 * after the new one is saved, so a failed save loses nothing); 'add' saves it as the next variant.
 * @returns {Promise<string>} the saved file's name
 */
async function saveIntoSlot(file, whoName, what, mode = 'add') {
    const data = await readFile(file);
    const m = /^data:image\/([a-z0-9+.-]+);base64,(.+)$/i.exec(data);
    if (!m) throw new Error(`${file.name} is not a picture.`);
    const raw = m[1].toLowerCase();
    const format = raw === 'jpeg' ? 'jpg' : raw.replace(/\+.*$/, '');
    if (!['webp', 'png', 'gif', 'jpg', 'avif'].includes(format)) throw new Error(`${file.name}: ${format} pictures are not used. Save it as webp, png, gif or jpg.`);
    await loadArtIndex(true);
    const old = slotFiles(artFiles(), whoName, what);
    const variant = mode === 'replace' || !old.length ? 1 : Math.max(...old.map(f => f.variant)) + 1;
    const name = await uploadPicture(m[2], whoName, what, variant, format);
    // Check the saved name reads back as this slot; if SillyTavern saved it under another name, say so plainly.
    const back = parseArtFileName(name, knownNames());
    if (!back || back.who !== artSlug(whoName) || back.what !== artSlug(what)) {
        throw new Error(`SillyTavern saved the picture as ${name}, which is not the name a fight looks for. It is in user/images/${ART_FOLDER}/; nothing old was deleted.`);
    }
    if (mode === 'replace') {
        for (const f of old) {
            if (f.file === name) { noteChanged(f.url); continue; }   // written over in place
            try { await deleteFile(f.url); } catch (err) { toastr.warning(`The old ${f.file} could not be deleted: ${err.message || err}`, PRODUCT_NAME); }
        }
    }
    return name;
}

/** Asks what to do with a picture for a slot that has one: 'replace', 'add' or null. Nothing changes until a press. */
async function askReplace(whoLabel, whatLabel, old, file) {
    const wrap = el('div', 'sillynpc-combat-art-ask');
    wrap.append(el('h3', '', `${whoLabel}: ${whatLabel}`));
    const pair = el('div', 'sillynpc-combat-art-pair');
    const now = el('figure');
    const nowImg = el('img');
    nowImg.src = shownUrl(old[0].url);
    now.append(nowImg, el('figcaption', '', old.length > 1 ? `Now (${old.length} pictures)` : 'Now'));
    const next = el('figure');
    const nextImg = el('img');
    nextImg.src = URL.createObjectURL(file);
    next.append(nextImg, el('figcaption', '', 'New'));
    pair.append(now, next);
    wrap.append(pair, el('p', 'notes', `Replace deletes the picture${old.length > 1 ? 's' : ''} there now. Add another keeps ${old.length > 1 ? 'them' : 'it'}, and one is picked each time.`));
    let answer = null;
    const popup = new Popup(wrap, POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: false,
        customButtons: [
            { text: 'Replace', result: POPUP_RESULT.AFFIRMATIVE, action: () => { answer = 'replace'; } },
            { text: 'Add another', result: POPUP_RESULT.AFFIRMATIVE, action: () => { answer = 'add'; } },
            { text: 'Cancel', result: POPUP_RESULT.NEGATIVE, action: () => { answer = null; } },
        ],
    });
    await popup.show();
    URL.revokeObjectURL(nextImg.src);
    return answer;
}

/** Opens the phone's or computer's picture picker. Resolves the picked files ([] when closed). */
export function pickFiles(multiple = false) {
    return new Promise((resolve) => {
        const input = el('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.multiple = multiple;
        input.style.display = 'none';
        input.addEventListener('change', () => { resolve([...(input.files || [])]); input.remove(); }, { once: true });
        input.addEventListener('cancel', () => { resolve([]); input.remove(); }, { once: true });
        document.body.append(input);
        input.click();
    });
}

/* ---- the view -------------------------------------------------------------------- */

/**
 * @param {HTMLElement} host
 * @param {() => void} rerender redraws the Combat tab
 */
export function renderCombatArt(host, rerender) {
    const cfg = artSettings();
    const set = (patch) => { Object.assign(artSettings(), patch); saveArtSettings(); };

    host.append(el('h4', 'sillynpc-combat-heading', 'Combat art'));
    host.append(el('p', 'notes',
        'A picture plays over the fight when someone attacks, lands a critical hit, is hurt, defends, evades or protects a friend, '
        + 'or uses an ability that has its own picture. Each one plays with a sound. A moment that has no picture shows nothing and '
        + 'plays nothing, so a fight without art is just as it was. Tap a picture in a fight to skip it.'));

    host.append(check('Show Combat Art In Fights', cfg.enabled, (v) => set({ enabled: v })));
    host.append(check('Play A Sound With Each Picture', cfg.sound, (v) => set({ sound: v }),
        'The sound effects volume (Writing Rules, Sound Effects) is used. The sounds work whether or not the [sfx] chips are on.'));
    host.append(check('Also In Fights You Watch', cfg.watched, (v) => set({ watched: v })));
    const speed = el('select', 'text_pole');
    for (const s of Object.keys(SPEEDS)) speed.append(new Option(s[0].toUpperCase() + s.slice(1), s));
    speed.value = cfg.speed;
    speed.addEventListener('change', () => set({ speed: speed.value }));
    host.append(field('Speed', speed));
    const look = el('input', 'text_pole');
    look.value = cfg.look;
    look.maxLength = 30;
    look.placeholder = 'None';
    look.addEventListener('change', () => { set({ look: lookName(look.value) }); lookShown = true; rerender?.(); });
    host.append(field('This World\'s Own Look (optional)', look));
    host.append(el('p', 'notes', 'For a world where people look different, like a war after a time skip: type a name such as War. You can then '
        + 'add pictures that only this world uses. Anyone without one keeps their shared picture.'));

    const pictures = el('div', 'sillynpc-combat-art-pictures');
    const abilitySounds = el('div', 'sillynpc-combat-art-kinds');
    const kinds = el('div', 'sillynpc-combat-art-kinds');
    const status = el('p', 'notes', artStatus());
    host.append(el('div', 'sillynpc-combat-heading', 'Pictures'), status, pictures);
    const soundsHead = el('details', 'sillynpc-combat-art-fold');
    soundsHead.append(el('summary', 'sillynpc-combat-heading', 'Sounds of abilities and attacks'), abilitySounds);
    const kindsHead = el('details', 'sillynpc-combat-art-fold');
    kindsHead.append(el('summary', 'sillynpc-combat-heading', 'Sound of each moment'), kinds);
    host.append(soundsHead, kindsHead);

    const help = el('details', 'sillynpc-combat-art-fold');
    help.append(el('summary', 'sillynpc-combat-heading', 'Where the pictures are kept'));
    help.append(el('p', 'notes', `In your SillyTavern data at data/<your user>/user/images/${ART_FOLDER}/, so they are part of your data backup. `
        + 'You can copy files there yourself, named WHO.WHAT.webp (png, gif and jpg work too):'));
    const examples = el('ul', 'notes sillynpc-combat-art-examples');
    for (const line of [
        'Seraphina.attack.webp, Seraphina.crit.webp, Seraphina.hurt.webp, Seraphina.defend.webp, Seraphina.evade.webp, Seraphina.protect.webp',
        'Seraphina.Bolganone.webp: shown instead of her attack picture whenever she uses Bolganone',
        'any.Bolganone.webp: anyone who uses Bolganone; any.hurt.webp: anyone who is hurt',
        'Seraphina.attack.2.webp: a second attack picture, one of the two is picked each time',
        'A generic enemy uses its class name: Brigand.attack.webp',
        'Seraphina (War).attack.webp: used before Seraphina.attack.webp in a world whose own look is War',
    ]) examples.append(el('li', '', line));
    help.append(examples, button('Read the folder again', async () => { await loadArtIndex(true); rerender?.(); }));
    host.append(help);

    (async () => {
        await loadArtIndex(false);
        const sounds = await availableSounds();
        status.textContent = artStatus() + (sounds.size ? '' : ' No sound maps were found, so pictures play without sound (install the Content Kit).');
        drawPictures(pictures, sounds, rerender);
        drawAbilitySounds(abilitySounds, sounds);
        drawKinds(kinds, sounds);
    })().catch(err => { status.textContent = `Could not read the pictures: ${err.message || err}`; });
}

function drawPictures(host, sounds, rerender) {
    host.replaceChildren();
    const everyone = people();
    const files = artFiles();
    // With a look of its own, a world has two sets: its look's pictures, and the ones every world shares.
    const { look } = artSettings();
    const inLook = Boolean(look && lookShown);
    const fileWho = (name) => (inLook ? lookWho(name, look) : name);
    /** The person a file in some look belongs to ("Edelgard (War)" is Edelgard's), or ''. */
    const looksOf = (f) => { const base = artSlug(/^(.+) \([^()]+\)$/.exec(f.whoName)?.[1]); return base && (base === ANYONE || everyone.some(p => artSlug(p.name) === base)) ? base : ''; };
    // Who to show: the last one picked, else whoever has pictures, else the first person.
    const byWho = new Map();
    for (const f of files) byWho.set(f.who, (byWho.get(f.who) || 0) + 1);
    const count = (name) => { const n = byWho.get(artSlug(fileWho(name))); return n ? ` (${n})` : ''; };
    if (!shownWho || (artSlug(shownWho) !== ANYONE && !everyone.some(p => artSlug(p.name) === artSlug(shownWho)) && !byWho.has(artSlug(shownWho)))) {
        const firstWithArt = everyone.find(p => byWho.has(artSlug(p.name)));
        shownWho = firstWithArt?.name || everyone[0]?.name || ANYONE;
    }

    const who = el('select', 'text_pole');
    who.append(new Option(`Anyone${count(ANYONE)}`, ANYONE));
    for (const p of everyone) who.append(new Option(`${p.name}${count(p.name)}`, p.name));
    // Pictures for a name that is not a character any more stay reachable.
    for (const f of files) {
        if (f.who === ANYONE || everyone.some(p => artSlug(p.name) === f.who) || [...who.options].some(o => artSlug(o.value) === f.who)) continue;
        // A look's pictures are under the person, in the world that has the look; from another world they are here by themselves.
        if (look && looksOf(f) && artSlug(lookWho(f.whoName.replace(/ \([^()]+\)$/, ''), look)) === f.who) continue;
        who.append(new Option(`${f.whoName} (${byWho.get(f.who)}, ${looksOf(f) ? 'another look' : 'not a character now'})`, f.whoName));
    }
    who.value = [...who.options].find(o => artSlug(o.value) === artSlug(shownWho))?.value || ANYONE;
    who.addEventListener('change', () => { shownWho = who.value; drawPictures(host, sounds, rerender); });

    const whoName = who.value;
    const whoLabel = artSlug(whoName) === ANYONE ? 'Anyone' : whoName;
    const person = everyone.find(p => artSlug(p.name) === artSlug(whoName));
    const known = worldThings();
    // Names that already have a picture count too, so a typed name can be added again in a batch.
    const knownAll = [...known.abilities, ...known.actions, ...known.weapons, ...files.map(f => f.whatName)];

    const bar = el('div', 'sillynpc-combat-art-bar');
    bar.append(field('Pictures for', who));
    if (look) {
        const set = el('select', 'text_pole');
        set.append(new Option(`${look}: only in this world`, 'look'), new Option('Shared by every world', ''));
        set.value = inLook ? 'look' : '';
        set.addEventListener('change', () => { lookShown = set.value === 'look'; drawPictures(host, sounds, rerender); });
        bar.append(field('Look', set));
    }
    bar.append(button('Add several...', async () => {
        const picked = await pickFiles(true);
        if (picked.length) await addSeveral(picked, whoName, whoLabel, knownAll, rerender, inLook ? look : '');
    }, 'menu_button', 'Pick several pictures at once, named after the moments or abilities: attack.png, crit.png, hurt.png, Bolganone.png ...'));
    host.append(bar);
    host.append(el('p', 'notes', 'Tap a tile to add its picture. Several at once: pick files named after the moments or abilities, like attack.png, hurt.png or Bolganone.png.'
        + (inLook ? ` A faded picture is the shared one: it plays here until you add one for ${look}.` : '')));

    const tiles = el('div', 'sillynpc-combat-art-tiles');
    const mine = slot => slotFiles(files, fileWho(whoName), slot);
    const shared = slot => (inLook ? slotFiles(files, whoName, slot) : []);
    const slot = (what, label, key = what) => slotTile({ whoName, saveAs: fileWho(whoName), whoLabel, what, label, have: mine(key), shared: shared(key), sounds, rerender });
    const tile = (what, label) => tiles.append(slot(what, label));
    for (const k of ART_KINDS) tile(k, ART_KIND_LABELS[k]);
    host.append(tiles);

    // Their abilities and gear, then anything else that already has a picture for them.
    const own = artSlug(whoName) === ANYONE ? [] : ownThings(person?.record);
    // Specials have their own list below, so their pictures are not shown twice.
    const specials = specialsOf(whoName);
    const shownSlugs = new Set([...ART_KINDS, ...specials.map(sp => sp.what)]);
    const abilityTiles = el('div', 'sillynpc-combat-art-tiles');
    for (const name of own) { if (!shownSlugs.has(artSlug(name))) { shownSlugs.add(artSlug(name)); abilityTiles.append(slot(name, name)); } }
    for (const f of files.filter(x => x.who === artSlug(whoName) || x.who === artSlug(fileWho(whoName)))) {
        if (shownSlugs.has(f.what)) continue;
        shownSlugs.add(f.what);
        abilityTiles.append(slot(f.whatName, f.whatName, f.what));
    }
    if (abilityTiles.childElementCount) {
        host.append(el('div', 'sillynpc-combat-art-sub', artSlug(whoName) === ANYONE ? 'Abilities and attacks, for anyone' : `${whoLabel}'s abilities and attacks`), abilityTiles);
    }

    // Any other ability, action or weapon of the world.
    const other = el('div', 'sillynpc-combat-art-other');
    const what = el('select', 'text_pole');
    what.append(new Option('Another ability, action or weapon...', ''));
    for (const [label, names] of [['Abilities', known.abilities], ['Actions', known.actions], ['Weapons', known.weapons]]) {
        const list = names.filter(n => !shownSlugs.has(artSlug(n)));
        if (!list.length) continue;
        const og = el('optgroup');
        og.label = label;
        for (const n of list) og.append(new Option(n, n));
        what.append(og);
    }
    what.append(new Option('A name I type...', '__typed'));
    const typed = el('input', 'text_pole');
    typed.placeholder = 'e.g. Getsuga Tensho';
    typed.style.display = 'none';
    what.addEventListener('change', () => { typed.style.display = what.value === '__typed' ? '' : 'none'; });
    other.append(what, typed, button('Add a picture for it', async () => {
        const name = what.value === '__typed' ? typed.value.trim() : what.value;
        if (!name || !artSlug(name)) { toastr.warning('Pick or type what the picture is for.', PRODUCT_NAME); return; }
        await addToSlot({ whoName: fileWho(whoName), whoLabel, what: name, label: name, have: mine(name), rerender });
    }));
    host.append(other);

    drawSpecials(host, { whoName, saveAs: fileWho(whoName), shared, whoLabel, person, own, known, specials, mine, sounds, rerender });

    if (artIgnored().length) {
        host.append(el('p', 'notes', `In the folder but not used (not named WHO.WHAT.ext): ${artIgnored().slice(0, 12).join(', ')}${artIgnored().length > 12 ? '...' : ''}`));
    }
    primeArt([whoName]).catch(() => {});
}

/* ---- specials ---------------------------------------------------------------------- */

/** The specials made for this person (or, for Anyone, for anyone). */
function specialsOf(whoName) {
    const who = artSlug(whoName) || ANYONE;
    return (artSettings().specials || []).map(normalizeSpecial).filter(sp => sp && sp.who === who);
}

/** What a special can play on, by slug -> label: the moments, then the person's own things, then the world's. */
function triggerChoices(own, known) {
    const groups = [['Moments', ART_KINDS.map(k => [k, ART_KIND_LABELS[k]])]];
    const seen = new Set(ART_KINDS);
    const add = (title, names) => {
        const list = [];
        for (const n of names) { const k = artSlug(n); if (k && !seen.has(k)) { seen.add(k); list.push([k, n]); } }
        if (list.length) groups.push([title, list]);
    };
    add('Their abilities and gear', own);
    add('Abilities', known.abilities);
    add('Actions', known.actions);
    add('Weapons', known.weapons);
    return groups;
}

function labelOfTrigger(slug, groups) {
    for (const [, list] of groups) for (const [k, label] of list) if (k === slug) return label;
    return nice(slug);
}

function drawSpecials(host, { whoName, saveAs, shared, whoLabel, own, known, specials, mine, sounds, rerender }) {
    host.append(el('div', 'sillynpc-combat-art-sub', artSlug(whoName) === ANYONE ? 'Specials, for anyone' : `${whoLabel}'s specials`));
    host.append(el('p', 'notes', 'A special is art you name yourself, like Bankai, that plays with its name on screen when '
        + 'the abilities or moments you pick happen. It comes before the plain picture for those.'));
    const groups = triggerChoices(own, known);
    const tiles = el('div', 'sillynpc-combat-art-tiles');
    for (const sp of specials) {
        const have = mine(sp.what);
        const plain = shared(sp.what);
        const card = el('div', `sillynpc-combat-art-card is-special${have.length ? '' : ' is-empty'}`);
        const face = el('div', 'sillynpc-combat-art-face');
        face.setAttribute('role', 'button');
        face.tabIndex = 0;
        face.title = `Change ${sp.name}`;
        if (have.length) {
            const img = el('img');
            img.src = shownUrl(have[0].url);
            img.alt = have[0].file;
            face.append(img);
        } else if (plain.length) {
            face.append(sharedPicture(plain[0]));
        } else {
            face.append(el('i', 'fa-solid fa-image'), el('span', '', 'No picture yet'));
        }
        const open = () => editSpecial({ whoName, saveAs, whoLabel, groups, special: sp, have, rerender });
        face.addEventListener('click', open);
        face.addEventListener('keydown', (e) => { if (e.target === face && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } });
        card.append(face, el('div', 'sillynpc-combat-art-what', sp.name));
        card.append(el('div', 'sillynpc-combat-art-on', `Plays on: ${sp.on.map(k => labelOfTrigger(k, groups)).join(', ')}`));
        if (have.length) {
            const key = `${sp.who}|${sp.what}`;
            card.append(soundPicker(sounds, artSettings().picks[key] || '', defaultSoundFor(sp.what, sounds), (v) => setPick(key, v)));
        }
        const buttons = el('div', 'sillynpc-combat-art-buttons');
        if (have.length) buttons.append(button('Play', () => playOverPage({ ...have[0], who: sp.who, whoName }), 'menu_button', 'Play it with its sound'));
        buttons.append(button('Edit', open, 'menu_button', 'Change when it plays, or its picture'));
        buttons.append(button('Remove', () => removeSpecialAsk({ whoLabel, special: sp, have: [...have, ...plain], known, rerender }), 'menu_button', 'Remove this special'));
        card.append(buttons);
        tiles.append(card);
    }
    if (tiles.childElementCount) host.append(tiles);
    host.append(button('Create a special...', () => editSpecial({ whoName, saveAs, whoLabel, groups, special: null, have: [], rerender }), 'menu_button sillynpc-combat-art-create'));
}

/**
 * Makes or changes a special: its name, what it plays on and its picture. Nothing is saved until Save is pressed;
 * a new picture for a special that has one replaces it (the popup says so).
 */
async function editSpecial({ whoName, saveAs, whoLabel, groups, special, have, rerender }) {
    const wrap = el('div', 'sillynpc-combat-art-ask sillynpc-combat-art-special-form');
    wrap.append(el('h3', '', special ? `${special.name} (${whoLabel})` : `A new special for ${whoLabel}`));
    const name = el('input', 'text_pole');
    name.placeholder = 'Its name, e.g. Bankai';
    name.maxLength = 60;
    if (special) { name.value = special.name; name.disabled = true; name.title = 'To give it another name, make a new special.'; }
    wrap.append(field('Name', name));

    // The picture: the one it has, or the one picked here.
    let file = null;
    const preview = el('div', 'sillynpc-combat-art-pair');
    const showPreview = () => {
        preview.replaceChildren();
        const fig = el('figure');
        const img = el('img');
        if (file) img.src = URL.createObjectURL(file);
        else if (have.length) img.src = shownUrl(have[0].url);
        if (file || have.length) fig.append(img);
        fig.append(el('figcaption', '', file ? (have.length ? 'New picture (replaces the current one)' : 'New picture') : (have.length ? 'Current picture' : 'No picture yet')));
        preview.append(fig);
    };
    showPreview();
    wrap.append(preview, button(have.length ? 'Choose another picture' : 'Choose its picture', async () => {
        const [picked] = await pickFiles(false);
        if (picked) { file = picked; showPreview(); }
    }));

    // What it plays on: ticked boxes in groups; its own name is ticked to start when it matches one.
    wrap.append(el('div', 'sillynpc-combat-art-sub', 'Plays when'));
    const boxes = [];
    const box = el('div', 'sillynpc-combat-art-on-list');
    for (const [title, list] of groups) {
        box.append(el('div', 'sillynpc-combat-art-on-title', title));
        for (const [k, label] of list) {
            const lab = el('label', 'checkbox_label');
            const b = el('input');
            b.type = 'checkbox';
            b.value = k;
            b.checked = special ? special.on.includes(k) : false;
            boxes.push(b);
            lab.append(b, el('span', '', label));
            box.append(lab);
        }
    }
    wrap.append(box);
    const tickOwn = () => {
        if (special) return;
        const k = artSlug(name.value);
        for (const b of boxes) if (b.value === k) b.checked = true;
    };
    name.addEventListener('change', tickOwn);
    wrap.append(el('p', 'notes', 'With nothing ticked it plays when an ability, action or weapon with its own name is used.'));

    let go = false;
    await new Popup(wrap, POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: false,
        customButtons: [
            { text: 'Save', result: POPUP_RESULT.AFFIRMATIVE, action: () => { go = true; } },
            { text: 'Cancel', result: POPUP_RESULT.NEGATIVE, action: () => { go = false; } },
        ],
    }).show();
    if (!go) return;
    const made = normalizeSpecial({ whoName, name: special ? special.name : name.value, on: boxes.filter(b => b.checked).map(b => b.value) });
    if (!made) { toastr.warning('Give the special a name that is not one of the six moments.', PRODUCT_NAME); return; }
    if (!special && specialsOf(whoName).some(sp => sp.what === made.what)) {
        toastr.warning(`${whoLabel} already has a special called ${made.name}. Tap it to change it.`, PRODUCT_NAME);
        return;
    }
    if (file) {
        try {
            const saved = await saveIntoSlot(file, saveAs, made.what, have.length ? 'replace' : 'add');
            toastr.success(`Saved its picture as ${saved}.`, PRODUCT_NAME);
        } catch (err) {
            toastr.error(err.message || String(err), PRODUCT_NAME);
            return;
        }
    }
    Object.assign(artSettings(), { specials: saveSpecial(artSettings().specials, made) });
    saveArtSettings();
    if (!file && !have.length && !slotFiles(artFiles(), whoName, made.what).length) toastr.info(`${made.name} is saved. It shows nothing until it has a picture: tap it to choose one.`, PRODUCT_NAME);
    await loadArtIndex(true);
    rerender?.();
}

/** Removes a special after one press; its picture goes too only when that box stays ticked. */
async function removeSpecialAsk({ whoLabel, special, have, known, rerender }) {
    const wrap = el('div', 'sillynpc-combat-art-ask');
    wrap.append(el('h3', '', `Remove ${whoLabel}'s special ${special.name}?`));
    // A picture named after an ability is also that ability's picture, so it is kept unless asked.
    const isThing = [...known.abilities, ...known.actions, ...known.weapons].some(n => artSlug(n) === special.what);
    const lab = el('label', 'checkbox_label');
    const del = el('input');
    del.type = 'checkbox';
    del.checked = have.length > 0 && !isThing;
    lab.append(del, el('span', '', `Also delete its picture${have.length > 1 ? 's' : ''}`));
    if (have.length) wrap.append(lab, el('p', 'notes', isThing
        ? `The picture is also the one ${special.name} shows as a plain ability, so it is kept unless you tick this.`
        : `The file is removed from user/images/${ART_FOLDER}/. This cannot be undone.`));
    let go = false;
    await new Popup(wrap, POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: false,
        customButtons: [
            { text: 'Remove', result: POPUP_RESULT.AFFIRMATIVE, action: () => { go = true; } },
            { text: 'Cancel', result: POPUP_RESULT.NEGATIVE, action: () => { go = false; } },
        ],
    }).show();
    if (!go) return;
    Object.assign(artSettings(), { specials: removeSpecial(artSettings().specials, special.whoName, special.name) });
    saveArtSettings();
    if (del.checked) {
        for (const f of have) {
            try { await deleteFile(f.url); } catch (err) { toastr.error(`Could not delete ${f.file}: ${err.message || err}`, PRODUCT_NAME); }
        }
    }
    toastr.success(`Removed ${special.name}.`, PRODUCT_NAME);
    await loadArtIndex(true);
    rerender?.();
}

/**
 * Plays a picture as a fight would, with the WorldKit menu folded to a bar meanwhile: the picture
 * plays over the page, behind the menu, so with the menu open nothing of it could be seen. The menu
 * opens again by itself when the picture is done (or Stop is pressed on the bar).
 */
async function playOverPage(file) {
    const fold = foldMenu({
        text: 'Playing the picture over the page. Tap it to skip.',
        actions: [{ label: 'Stop', icon: 'fa-stop', run: () => stopArt() }],
    });
    try {
        await previewArt(file);
        await whenArtDone();
    } catch (err) {
        console.warn('[Worldkit] combat art preview failed', err);
    } finally {
        if (fold) unfoldMenu(fold);
    }
}

/** The shared picture in the tile of a look that has none of its own: faded, with the plus to add one. */
function sharedPicture(file) {
    const box = el('div', 'sillynpc-combat-art-shared');
    const img = el('img');
    img.src = shownUrl(file.url);
    img.alt = '';
    img.loading = 'lazy';
    box.append(img, el('i', 'fa-solid fa-plus'), el('span', '', 'Shared'));
    return box;
}

/** One slot: its picture (or an empty tile to add one), its sound with a play button, and its buttons. */
function slotTile({ whoName, saveAs, whoLabel, what, label, have, shared, sounds, rerender }) {
    const card = el('div', `sillynpc-combat-art-card${have.length ? '' : ' is-empty'}`);
    // A div, not a button, so the delete button can sit on the picture.
    const face = el('div', 'sillynpc-combat-art-face');
    face.setAttribute('role', 'button');
    face.tabIndex = 0;
    face.addEventListener('keydown', (e) => { if (e.target === face && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); face.click(); } });
    face.title = have.length ? `Replace or add to ${whoLabel}'s ${label} picture` : `Add ${whoLabel}'s ${label} picture`;
    if (have.length) {
        const img = el('img');
        img.src = shownUrl(have[0].url);
        img.alt = have[0].file;
        img.loading = 'lazy';
        face.append(img);
        if (have.length > 1) face.append(el('span', 'sillynpc-combat-art-count', `${have.length}`));
        // One tap to delete, right on the picture; it asks first.
        face.append(button('', () => deleteFromSlot({ whoLabel, label, have, rerender }),
            'sillynpc-combat-art-trash fa-solid fa-trash-can', `Delete ${whoLabel}'s ${label} picture`));
    } else if (shared.length) {
        face.append(sharedPicture(shared[0]));
    } else {
        face.append(el('i', 'fa-solid fa-plus'), el('span', '', 'Add'));
    }
    face.addEventListener('click', () => addToSlot({ whoName: saveAs, whoLabel, what, label, have, rerender }));
    card.append(face, el('div', 'sillynpc-combat-art-what', label));
    if (!have.length) return card;

    const key = `${artSlug(whoName)}|${artSlug(what)}`;
    card.append(soundPicker(sounds, artSettings().picks[key] || '', defaultSoundFor(artSlug(what), sounds), (v) => setPick(key, v)));
    const buttons = el('div', 'sillynpc-combat-art-buttons');
    buttons.append(button('Play', () => playOverPage({ ...have[Math.floor(Math.random() * have.length)], who: artSlug(whoName), whoName }), 'menu_button', 'Play the picture with its sound'));
    buttons.append(button('Delete', () => deleteFromSlot({ whoLabel, label, have, rerender }), 'menu_button', 'Delete this picture'));
    card.append(buttons);
    return card;
}

/**
 * Deletes a slot's pictures after one confirmed press. With several pictures in the slot each one can be kept or deleted;
 * all are ticked to start. Nothing is deleted when the popup is closed any other way.
 */
async function deleteFromSlot({ whoLabel, label, have, rerender }) {
    const wrap = el('div', 'sillynpc-combat-art-ask');
    wrap.append(el('h3', '', `Delete ${whoLabel}'s ${label} picture${have.length > 1 ? 's' : ''}?`));
    const grid = el('div', 'sillynpc-combat-art-pair');
    const ticks = [];
    for (const f of have) {
        const fig = el('label', 'sillynpc-combat-art-pick');
        const img = el('img');
        img.src = shownUrl(f.url);
        img.alt = f.file;
        const box = el('input');
        box.type = 'checkbox';
        box.checked = true;
        ticks.push([box, f]);
        fig.append(img, box, el('span', '', f.file));
        if (have.length === 1) box.style.display = 'none';
        grid.append(fig);
    }
    wrap.append(grid, el('p', 'notes', `The file${have.length > 1 ? 's you leave ticked are' : ' is'} removed from user/images/${ART_FOLDER}/. This cannot be undone.`));
    let go = false;
    await new Popup(wrap, POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: false,
        customButtons: [
            { text: 'Delete', result: POPUP_RESULT.AFFIRMATIVE, action: () => { go = true; } },
            { text: 'Cancel', result: POPUP_RESULT.NEGATIVE, action: () => { go = false; } },
        ],
    }).show();
    if (!go) return;
    const chosen = ticks.filter(([box]) => box.checked).map(([, f]) => f);
    let gone = 0;
    for (const f of chosen) {
        try { await deleteFile(f.url); gone++; } catch (err) { toastr.error(`Could not delete ${f.file}: ${err.message || err}`, PRODUCT_NAME); }
    }
    if (gone) toastr.success(`Deleted ${gone} picture${gone === 1 ? '' : 's'}.`, PRODUCT_NAME);
    await loadArtIndex(true);
    rerender?.();
}

/** Picks a file for one slot and saves it, asking first when the slot already has a picture. */
async function addToSlot({ whoName, whoLabel, what, label, have, rerender }) {
    const [file] = await pickFiles(false);
    if (!file) return;
    let mode = 'add';
    if (have.length) {
        mode = await askReplace(whoLabel, label, have, file);
        if (!mode) return;
    }
    try {
        const name = await saveIntoSlot(file, whoName, what, mode);
        toastr.success(`Saved as ${name}.`, PRODUCT_NAME);
    } catch (err) {
        toastr.error(err.message || String(err), PRODUCT_NAME);
    }
    await loadArtIndex(true);
    rerender?.();
}

/** Saves a batch: shows what each file becomes first, and asks what to do where a picture is already there. */
async function addSeveral(picked, whoName, whoLabel, known, rerender, look = '') {
    await loadArtIndex(true);
    const plan = planUploads(picked.map(f => f.name), whoName, artFiles(), known, look);
    const wrap = el('div', 'sillynpc-combat-art-ask');
    wrap.append(el('h3', '', `Add ${picked.length} picture${picked.length === 1 ? '' : 's'}`));
    const list = el('ul', 'sillynpc-combat-art-plan');
    for (const p of plan) {
        const who = artSlug(p.whoName) === ANYONE ? 'Anyone' : p.whoName;
        const what = ART_KINDS.includes(p.what) ? ART_KIND_LABELS[p.what] : nice(p.what);
        const text = p.status === 'skip' ? `${p.name}: skipped, ${p.reason}`
            : `${p.name} → ${who}, ${what}${p.status === 'taken' ? ' (has a picture already)' : ''}`;
        list.append(el('li', p.status === 'skip' ? 'is-skip' : '', text));
    }
    wrap.append(list);
    const usable = plan.filter(p => p.status !== 'skip');
    const taken = usable.filter(p => p.status === 'taken').length;
    if (!usable.length) {
        wrap.append(el('p', 'notes', 'None of these can be used. Name each file after a moment (attack, crit, hurt, defend, evade, protect) or an ability, action or weapon of this world, or add them one at a time with the tiles.'));
        await new Popup(wrap, POPUP_TYPE.TEXT, '', { okButton: 'Close' }).show();
        return;
    }
    if (taken) wrap.append(el('p', 'notes', `${taken} of these already ${taken === 1 ? 'has a picture' : 'have pictures'}. Replace deletes what is there now; Keep both adds the new one beside it.`));
    let answer = null;
    const buttons = taken
        ? [
            { text: 'Replace', result: POPUP_RESULT.AFFIRMATIVE, action: () => { answer = 'replace'; } },
            { text: 'Keep both', result: POPUP_RESULT.AFFIRMATIVE, action: () => { answer = 'add'; } },
            { text: 'Cancel', result: POPUP_RESULT.NEGATIVE, action: () => { answer = null; } },
        ]
        : [
            { text: `Save ${usable.length}`, result: POPUP_RESULT.AFFIRMATIVE, action: () => { answer = 'add'; } },
            { text: 'Cancel', result: POPUP_RESULT.NEGATIVE, action: () => { answer = null; } },
        ];
    await new Popup(wrap, POPUP_TYPE.TEXT, '', { okButton: false, cancelButton: false, customButtons: buttons }).show();
    if (!answer) return;
    let saved = 0;
    const done = new Set();
    for (let i = 0; i < plan.length; i++) {
        const p = plan[i];
        if (p.status === 'skip') continue;
        // Two files for one slot in one batch: the first replaces, the next ones are added beside it.
        const key = `${p.who}|${p.what}`;
        const mode = answer === 'replace' && !done.has(key) ? 'replace' : 'add';
        done.add(key);
        try {
            await saveIntoSlot(picked[i], p.whoName, p.what, mode);
            saved++;
        } catch (err) {
            toastr.error(err.message || String(err), PRODUCT_NAME);
        }
    }
    if (saved) toastr.success(`Saved ${saved} picture${saved === 1 ? '' : 's'}.`, PRODUCT_NAME);
    await loadArtIndex(true);
    rerender?.();
}

function drawAbilitySounds(host, sounds) {
    host.replaceChildren();
    const { abilities, actions, weapons } = worldThings();
    host.append(el('p', 'notes', 'The sound each one plays when its picture has no sound picked of its own, for anyone. Press play to hear it.'));
    const all = [['Abilities', abilities], ['Actions', actions], ['Weapons', weapons]].filter(([, n]) => n.length);
    if (!all.length) { host.append(el('p', 'notes', 'Pick a world type under Settings to see its abilities here.')); return; }
    const s = artSettings();
    for (const [title, names] of all) {
        host.append(el('div', 'sillynpc-combat-art-sub', title));
        const grid = el('div', 'sillynpc-combat-art-soundlist');
        for (const name of names) {
            const key = `${ANYONE}|${artSlug(name)}`;
            grid.append(field(name, soundPicker(sounds, s.picks[key] || '', defaultSoundFor(artSlug(name), sounds), (v) => setPick(key, v))));
        }
        host.append(grid);
    }
}

function drawKinds(host, sounds) {
    host.replaceChildren();
    host.append(el('p', 'notes', 'Used when nothing better fits. An ability whose name says what it is (fire, thunder, bow, lance, heal...) gets a sound that fits before these.'));
    const s = artSettings();
    const grid = el('div', 'sillynpc-combat-art-soundlist');
    for (const kind of ART_KINDS) {
        const def = DEFAULT_KIND_SOUNDS[kind];
        grid.append(field(ART_KIND_LABELS[kind], soundPicker(sounds, s.kindSounds[kind] || '', sounds.has(def) ? def : '', (v) => {
            const kindSounds = { ...artSettings().kindSounds };
            if (v) kindSounds[kind] = v; else delete kindSounds[kind];
            Object.assign(artSettings(), { kindSounds });
            saveArtSettings();
        })));
    }
    host.append(grid);
}
