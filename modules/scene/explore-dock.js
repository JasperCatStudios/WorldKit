import { SIDE, walkWay, entryOf, whoIsWhere, welcome, standing, nearestFree, spotActivity, guessSpots, isFree, seatPeople, nearestSeat, busyPeople, placeInWords } from '../../src/explore-core.js';
import { loadAllMaps, exploreSet, placesCalled } from '../../src/explore-store.js';
import { loadMapArt } from '../../src/combat-map-art.js';
import { folkFigures } from '../combat/combat-window.js';
import { showPose } from '../combat/combat-map.js';
import { activePreset, activitySettings, partnerList, cardOf, userName, missionDead, currentDay } from '../activities/activities-runtime.js';
import { GENERIC_ACTIVITIES } from '../../src/activity-config-core.js';
import { getContext } from '../../../../../extensions.js';
import { eventSource } from '../../../../../events.js';
import { sceneClock, sceneNames } from '../shim.js';
import { calendarOn } from '../../src/calendar-state.js';
import { WASD, actionKey, withAction } from '../../src/action-button.js';
import { sceneSettings, getScene, holdBackground, SCENE_CHANGED_EVENT, onLocationsChanged } from '../../src/scene-state.js';
import { setWeatherHost } from '../../src/scene-weather.js';
import { tellStory, pendingNote, clearNote } from './explore.js';
import { openMapEditor } from './explore-editor.js';
import { createWorldView } from './explore-worldview.js';
import { resolvePins, worldLevel, pathToPin, pinHolds, LEVELS } from '../../src/explore-world.js';
import { getSettings } from '../../src/settings.js';
import { exploreTracksPlaces, PLACES_READ_EVENT } from '../../src/npc-locations-core.js';
import { knownPlaces, START_PLACE_EVENT } from '../../src/start-place-core.js';
import { startsFor } from './explore-track.js';

/**
 * Explore's map beside the chat (fork, Scene module). The place shown is the Scene's place when it has a map, and
 * walking through a door tells the story where the player went. The map shows where people are and what they are doing:
 * everybody in one place, moving twice a day of the story, some training at a thing to do there, some together, some
 * sitting. Talking is done in the chat; on the map you go up to somebody to see what they are up to and invite them.
 * Tap the ground to walk, a person to go up to them, a door to go through; the arrow keys walk too, and the action button does what is
 * near. Whoever is in the scene of the chat is where the story is. Maps of the Content Kit are there without being added (explore-store.js).
 *
 * Where the place and its weather show while the map is open is the Scene's choice (Explore, Background and weather): on
 * the chat (the background switches and the weather falls over the chat) or on the map (the weather falls on the map and
 * the chat background is left alone). Never both: there is one weather engine, and it is moved.
 *
 * On a phone the panel is a sheet over the bottom of the chat that folds down to its title, so the chat box is free to
 * type in. In SillyTavern's Visual Novel mode the map steps aside and says so; nothing of it runs there.
 */

const DOCK_ID = 'worldkit-explore-dock';
const DOCKED_CLASS = 'wk-exp-docked';
/** While the sheet is up on a phone, WorldKit's floating buttons are out of its way; folding it down brings them back. */
const SHEET_CLASS = 'wk-exp-sheeted';
const META_KEY = 'worldkit_explore';
const STEP = 135;
const STROLL = 260;
const ZOOMS = [1, 1.5, 2, 2.75];
/** How close the map is, for as long as the page is open. */
let zoom = 1;
/** The room you are in, or the world map: kept the same way. */
let view = 'room';
const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };

const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const button = (text, className, on, icon = '') => { const b = el('button', `menu_button wk-exp-btn${className ? ` ${className}` : ''}`); b.type = 'button'; if (icon) b.append(el('i', `fa-solid ${icon}`), ' '); b.append(text); b.addEventListener('click', on); return b; };
const iconButton = (icon, label, on) => { const b = el('button', 'wk-exp-icon'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.append(el('i', `fa-solid ${icon}`)); b.addEventListener('click', on); return b; };
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;
const percent = (v) => `${((v + 0.5) / SIDE) * 100}%`;
// SillyTavern's own phone and tablet layout starts at 1000 pixels: the chat takes the whole width there.
const narrow = () => (window.innerWidth || 1200) <= 1000;
const visualNovel = () => document.body.classList.contains('waifuMode');

/** People move about twice a day of the story: by its date and whether it is before or after noon, else by the real clock. */
function timeOf() {
    const clock = sceneClock(undefined, 'explore');
    const hour = Number(/(\d{1,2}):\d\d/.exec(String(clock?.timeText || ''))?.[1]);
    const late = /pm|evening|night|afternoon/i.test(String(clock?.timeText || '')) || hour >= 12;
    return clock?.dateText ? `${currentDay()}|${late}` : `${new Date().toDateString()}|${new Date().getHours() >= 12}`;
}

/** Where the player was in this chat: { place, x, y, with }. */
function remembered() {
    const meta = getContext()?.chatMetadata;
    const v = meta?.[META_KEY];
    return v && typeof v === 'object' ? v : null;
}
function remember(at) {
    const ctx = getContext();
    if (!ctx?.chatMetadata || !ctx.chatId) return;
    ctx.chatMetadata[META_KEY] = at;
    ctx.saveMetadataDebounced?.();
}

/* ------------------------------------------------------------------ the panel */

let root = null;
/** The running map, or null: { stop() } */
let run = null;
let watchVn = null;
let folded = false;

export const isDockOpen = () => Boolean(root?.isConnected);

export function toggleDock() { if (isDockOpen()) closeDock(); else openDock(); }

/** A place somebody asked to meet at, from a pin in their text (src/phone-invites-core.js): shown once the map is drawn.
 *  Not called `meet`: startMap has a function of that name, which this would hide. */
let meetAt = null;
/** Opens the map on the card of a place to meet at: who asked, and the way there. */
export function openDockAt(placeId, who = '') {
    meetAt = { id: String(placeId || ''), who: String(who || '') };
    if (isDockOpen()) refreshDock(); else openDock();
}

export function openDock() {
    if (isDockOpen()) { refreshDock(); return; }
    root = el('aside', 'wk-exp-dock');
    root.id = DOCK_ID;
    root.setAttribute('aria-label', 'Explore');
    folded = false;
    document.body.append(root);
    layout();
    window.addEventListener('resize', layout);
    // Visual Novel mode is a body class SillyTavern puts on and takes off: the map steps aside while it is there.
    watchVn = new MutationObserver(() => { if (vnShown !== visualNovel()) refreshDock(); });
    watchVn.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    refreshDock();
}

export function closeDock() {
    stopRun();
    window.removeEventListener('resize', layout);
    watchVn?.disconnect(); watchVn = null;
    document.body.classList.remove(DOCKED_CLASS, SHEET_CLASS);
    document.body.style.removeProperty('--wk-exp-w');
    root?.remove(); root = null;
}

function stopRun() {
    const r = run; run = null;
    try { r?.stop(); } catch (err) { console.warn('[Worldkit] Explore did not stop cleanly', err); }
    setWeatherHost(null);
    holdBackground('');
}

/** Beside the chat on a computer; a sheet over the bottom of the chat on a phone. */
function layout() {
    if (!root) return;
    const sheet = narrow();
    root.classList.toggle('is-sheet', sheet);
    root.classList.toggle('is-folded', sheet && folded);
    const docked = !sheet && !vnShown;
    document.body.classList.toggle(DOCKED_CLASS, docked);
    document.body.classList.toggle(SHEET_CLASS, sheet && !folded);
    if (docked) document.body.style.setProperty('--wk-exp-w', `${Math.round(Math.max(320, Math.min(560, window.innerWidth * 0.34)))}px`);
    else document.body.style.removeProperty('--wk-exp-w');
}

let vnShown = false;

/** Draws the panel again from the start: after a chat change, a switch, Visual Novel mode coming or going. */
export function refreshDock() {
    if (!root) return;
    stopRun();
    vnShown = visualNovel();
    layout();
    const head = el('div', 'wk-exp-head');
    const title = el('strong', 'wk-exp-title', 'Explore');
    const fold = iconButton('fa-chevron-down', 'Fold the map down', () => setFolded(!folded));
    fold.classList.add('wk-exp-fold');
    const calendar = calendarOn() ? [iconButton('fa-calendar-days', 'Calendar', () => window.WorldkitCalendar?.open())] : [];
    head.append(el('i', 'fa-solid fa-compass wk-exp-logo'), title, ...calendar, fold, iconButton('fa-xmark', 'Close Explore', closeDock));
    const body = el('div', 'wk-exp-body-wrap');
    root.replaceChildren(head, body);
    if (vnShown) {
        body.append(el('p', 'wk-exp-note', 'Explore does not work in Visual Novel mode. Switch it off to walk on the map; you can switch it on again in SillyTavern\'s User Settings.'));
        // SillyTavern's own switch is pressed, so that it saves and redraws as always. The panel follows by itself.
        const own = document.getElementById('waifuMode');
        if (own) { const row = el('div', 'wk-exp-row'); row.append(button('Switch Visual Novel mode off', '', () => { if (own.checked) own.click(); })); body.append(row); }
        return;
    }
    if (!getContext()?.chatId) { body.append(el('p', 'wk-exp-note', 'Open a chat first: the map shows where its story is.')); return; }
    run = startMap(body, { setTitle: (t) => { title.textContent = t; }, fold: setFolded });
}

function setFolded(on) {
    folded = Boolean(on) && narrow();
    root?.classList.toggle('is-folded', folded);
    document.body.classList.toggle(SHEET_CLASS, Boolean(root) && narrow() && !folded);
    const b = root?.querySelector('.wk-exp-fold');
    if (b) { b.setAttribute('aria-label', folded ? 'Open the map' : 'Fold the map down'); b.title = b.getAttribute('aria-label'); b.firstChild.className = `fa-solid ${folded ? 'fa-chevron-up' : 'fa-chevron-down'}`; }
}

/* ------------------------------------------------------------------ the map */

function startMap(host, ui) {
    let gone = false; let timer = 0; let way = []; let then = null; let mine = null; let friend = null; let held = '';
    let set = null; let place = null; let me = { x: 0, y: 0 }; let here = []; let beside = null; let sitting = false;
    let stroll = 0; let aim = null; let storyId = '';
    /** The places with all their names, for reading where the story says people are (made when first needed). */
    let called = null;
    /** Who starts where (their profiles), by name: made with the set, and again when a profile changes. */
    let starts = {};
    /** Where the player is: a place with a room map, or only a pin on the world map. `picked` is the pin the card speaks of. */
    let hereId = ''; let picked = '';
    /** The map of the world that is open: the ids of the pins it lies in, from the outside in. */
    let level = [];
    let company = ''; let faceLeft = false; let figures = {}; let people = [];
    const alive = () => !gone && host.isConnected;
    const offs = [];

    const stage = el('div', 'wk-exp-stage');
    stage.tabIndex = 0; stage.setAttribute('role', 'application');
    stage.setAttribute('aria-label', withAction('The map. The arrow keys walk; Space does what is near.', WASD));
    const ground = el('div', 'wk-exp-ground'); const marks = el('div', 'wk-exp-layer'); const folk = el('div', 'wk-exp-layer'); const tops = el('div', 'wk-exp-layer');
    const sky = el('div', 'wk-exp-sky'); sky.setAttribute('aria-hidden', 'true');
    const banner = el('div', 'wk-exp-name'); banner.setAttribute('aria-live', 'polite');
    // What the camera moves; the weather and the name stay in front of it.
    const world = el('div', 'wk-exp-world'); world.append(ground, marks, folk, tops);
    const lens = el('div', 'wk-exp-zoom');
    const lensBtn = (icon, label, by) => { const b = iconButton(icon, label, (e) => { e.stopPropagation(); look(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.findIndex(z => z >= zoom - 0.01) + by))]); }); b.classList.add('wk-exp-lens'); return b; };
    lens.append(lensBtn('fa-magnifying-glass-plus', 'Closer', 1), lensBtn('fa-magnifying-glass-minus', 'Further away', -1));
    stage.append(world, sky, banner, lens);
    const card = el('div', 'wk-exp-card'); card.setAttribute('aria-live', 'polite');
    const bar = el('div', 'wk-exp-bar');
    const list = el('div', 'wk-exp-places'); list.hidden = true;
    const worldMap = createWorldView({ onPick: (id, tapped) => { beside = null; list.hidden = true; if (tapped && levelPin(id)?.map) openLevel(id); else { showPin(id); drawWorld(); } }, onAct: () => card.querySelector('.wk-exp-row button')?.click(), onUp: () => { const from = level.at(-1); level = level.slice(0, -1); beside = null; list.hidden = true; showPin(from); drawWorld(true); } });
    const worldBtn = button('World', '', () => { halt(); list.hidden = true; if (view === 'world') setView('room'); else if (set.worldMap) { setView('world'); worldMap.focus(); } else say('No world map yet', 'One picture of the whole world with a pin for each place. Tapping a pin takes you there, also to a place without a map of its own.', [button('Make a world map', '', () => { void openMapEditor('', { world: true, guide: true }).then(() => { if (alive()) reload(); }); }, 'fa-plus'), button('Not now', 'is-quiet', showPlace)]); }, 'fa-earth-europe');
    bar.append(worldBtn, button('Places', '', () => { halt(); list.hidden = !list.hidden; if (!list.hidden) drawPlaces(); }, 'fa-map-location-dot'),
        button('Edit map', 'is-quiet', () => { void openMapEditor(isMapped(hereId) && view === 'room' ? hereId : '', { world: view === 'world' }).then(() => { if (alive()) reload(); }); }, 'fa-pen'));
    host.append(el('p', 'wk-exp-note', 'Opening the maps...'));

    const stop = () => {
        gone = true; halt(); stopStrolls(); worldMap.stop();
        for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
        if (hereId) remember(where());
    };
    const isMapped = (id) => Boolean(set?.places.some(p => p.id === id));
    const known = (id) => Boolean(set?.all.some(p => p.id === id));

    async function reload() {
        let store; let locations; let wm;
        try { [{ store, locations, worldMap: wm }] = await Promise.all([loadAllMaps(), loadMapArt().catch(() => null)]); } catch (err) {
            if (alive()) host.replaceChildren(el('p', 'wk-exp-note', err.message));
            return;
        }
        if (!alive()) return;
        set = exploreSet({ store, locations, worldMap: wm }); called = null; starts = startsFor(set);
        if (!set.all.length) {
            host.replaceChildren(el('p', 'wk-exp-note', 'No place has a map yet. Any square picture of a place seen from above will do: each one becomes a place of the Scene, or the map of one you have.'),
                button('Make a world map', '', () => { void openMapEditor('', { world: true, guide: true }).then(() => { if (alive()) reload(); }); }, 'fa-earth-europe'), button('Add maps', '', () => { void openMapEditor('').then(() => { if (alive()) reload(); }); }, 'fa-plus'));
            return;
        }
        const dead = new Set(missionDead().map(d => String(d?.name || '').toLowerCase()));
        people = partnerList().map(p => p.name).filter(n => !dead.has(n.toLowerCase()));
        const last = remembered();
        company = last?.with && people.includes(last.with) ? last.with : '';
        figures = folkFigures(userName(), people);
        host.replaceChildren(stage, worldMap.el, card, bar, list);
        const scene = getScene(); const scenePlace = scene?.location?.id;
        storyId = placeOf(scene);
        const startId = storyId || (known(last?.place) ? last.place : set.all[0].id);
        if (!set.worldMap) view = 'room';
        if (isMapped(startId)) go(startId, startId === last?.place ? last : null, { quiet: true, keep: true }); else arrive(startId);
        if (scenePlace && !storyId) noMap(scenePlace);
        if (meetAt) { const m = meetAt; meetAt = null; if (known(m.id)) showMeet(m); }
        if (view === 'world') worldMap.focus(); else stage.focus({ preventScroll: true });
    }
    /** The card of a place somebody asked to meet at by text. Going there tells the story, as any walk does. */
    function showMeet(m) {
        const who = m.who || 'Somebody';
        if (m.id === hereId) { say(nameOf(m.id), `${who} wants to meet you here, and you are here.`, [button('OK', 'is-quiet', showPlace)]); return; }
        say(nameOf(m.id), `${who} wants to meet you here.`, [button(company ? `Go there with ${company}` : 'Go there', '', () => travel(m.id), 'fa-person-walking'), button('Not now', 'is-quiet', showPlace)]);
    }

    /** The mapped place a scene is in: the Scene's own, else the one its words mean (a kit's place the Scene does not know). '' when there is none. */
    function placeOf(scene) {
        if (known(scene?.location?.id)) return scene.location.id;
        return placeInWords(set.all, scene?.place)?.id || '';
    }
    /** Whoever is in the scene of the chat is where the story is, whatever the time of day. */
    const cast = () => { const now = storyId ? sceneNames() : null; return now ? { place: storyId, names: people.filter(n => n !== company && now.has(n.toLowerCase())) } : null; };
    /**
     * Where the story says people are (explore-track.js): at a place of these maps, off them, or not known (then drawn as before);
     * whoever the story has not placed is where their profile says they start. Read again from the chat each time, so a swipe or a
     * deleted reply is followed. While the tracking is off only the starting places count.
     */
    const storySays = () => knownPlaces({ chat: getContext()?.chat || [], people, starts, tracking: exploreTracksPlaces(getSettings()), findPlace: (words) => placeInWords(called ||= placesCalled(set), words) });
    const whereabouts = () => whoIsWhere({ ...set, places: set.all }, welcome(set, people).filter(n => n !== company), timeOf(), cast(), storySays());

    /* ---- figures */
    function figure(name, x, y, cls = '', doingText = '') {
        const box = el('button', `wk-exp-who ${cls}`.trim()); box.type = 'button';
        box.setAttribute('aria-label', cls.includes('is-me') ? `You, ${name}` : `Go to ${name}`);
        if (cls.includes('is-me') || cls.includes('is-friend')) { box.tabIndex = -1; box.disabled = true; }
        const body = el('div', 'wk-exp-body');
        const look = figures[name] || { name, words: name, side: 'player', style: 'fists', portrait: cardOf(name)?.imageUrl || '', names: [name] };
        if (cls.includes('is-sitting')) {
            // Somebody sitting is their portrait in the seat: no sprite has a sitting pose.
            const face = look.portrait || cardOf(name)?.imageUrl || '';
            body.classList.add('is-portrait');
            if (face) body.style.backgroundImage = `url("${face.replace(/"/g, '%22')}")`; else body.textContent = name.slice(0, 1).toUpperCase();
        } else showPose(body, look, 'idle', { loop: true });
        const tag = el('span', 'wk-exp-tag', cls.includes('is-me') ? 'You' : name);
        if (doingText) tag.append(el('small', 'wk-exp-doing', doingText));
        box.append(el('span', 'wk-exp-shadow'), body, tag);
        put(box, { x, y }); folk.append(box);
        return box;
    }
    function put(node, t) { node.style.left = percent(t.x); node.style.top = percent(t.y); node.style.zIndex = String(10 + t.y); }
    /** The camera: at this closeness, with the player in the middle as far as the edge allows. */
    function look(z = zoom) {
        zoom = Math.max(1, Math.min(3, z));
        const off = (v) => Math.max(1 - zoom, Math.min(0, 0.5 - ((v + 0.5) / SIDE) * zoom)) * 100;
        world.style.transform = zoom === 1 ? '' : `translate(${off(me.x)}%, ${off(me.y)}%) scale(${zoom})`;
        lens.firstChild.disabled = zoom >= ZOOMS.at(-1); lens.lastChild.disabled = zoom <= 1;
    }
    const edge = (o) => `${o.x < 3 ? ' at-left' : o.x > SIDE - 4 ? ' at-right' : ''}${o.y > SIDE - 3 ? ' at-bottom' : ''}`;
    const nameOf = (id) => set.all.find(p => p.id === id)?.name || set.locations.find(l => l.id === id)?.name || 'somewhere';

    function drawPlace() {
        stage.style.setProperty('--size', String(place.size));
        ground.style.backgroundImage = place.picture ? `url("${place.picture}")` : '';
        ground.classList.toggle('is-bare', !place.picture);
        stopStrolls(); marks.replaceChildren(); folk.replaceChildren(); tops.replaceChildren();
        for (const d of place.doors) {
            const b = el('button', `wk-exp-mark is-door${edge(d)}`); b.type = 'button';
            b.title = nameOf(d.to); b.setAttribute('aria-label', `Go to ${nameOf(d.to)}`);
            b.append(el('i', 'fa-solid fa-door-open'), el('span', '', nameOf(d.to))); put(b, d);
            b.addEventListener('click', (e) => { e.stopPropagation(); walk(d, () => through(d)); });
            marks.append(b);
        }
        for (const s of spots()) {
            if (s.x === null) continue;
            const b = el('button', `wk-exp-mark is-spot${edge(s)}`); b.type = 'button'; b.title = s.text; b.setAttribute('aria-label', s.text);
            b.append(el('i', `fa-solid ${s.found.icon || 'fa-star'}`), el('span', '', s.text)); put(b, s);
            b.addEventListener('click', (e) => { e.stopPropagation(); walk(s, () => showSpot(s)); });
            marks.append(b);
        }
        for (const p of here) {
            p.node = figure(p.name, p.x, p.y, p.sitting ? 'is-sitting' : '', doingOf(p, true));
            p.node.addEventListener('click', (e) => { e.stopPropagation(); goTo(p); });
        }
        mine = figure(userName(), me.x, me.y, `is-me${sitting ? ' is-sitting' : ''}`);
        friend = null;
        if (company) friend = figure(company, me.x, me.y, 'is-friend');
        if (friend) friend.style.translate = '-26% 0';
        // Parts of the picture in front of people: drawn again over them, cut to their box.
        if (place.picture) {
            for (const f of place.fronts) {
                const box = el('div', 'wk-exp-front');
                Object.assign(box.style, { left: `${(f.x / SIDE) * 100}%`, top: `${(f.y / SIDE) * 100}%`, width: `${(f.w / SIDE) * 100}%`, height: `${(f.h / SIDE) * 100}%`, zIndex: String(10 + f.y + f.h) });
                const pic = el('span');
                Object.assign(pic.style, { width: `${(SIDE / f.w) * 100}%`, height: `${(SIDE / f.h) * 100}%`, left: `${(-f.x / f.w) * 100}%`, top: `${(-f.y / f.h) * 100}%`, backgroundImage: `url("${place.picture}")` });
                box.append(pic); tops.append(box);
            }
        }
        turn(faceLeft); look(); nextStroll();
    }
    const kindOf = (id) => GENERIC_ACTIVITIES.find(a => a.id === id)?.kind || '';
    const activitiesOn = () => { try { return activitySettings().enabled !== false && typeof window.WorldkitActivities?.openFromMap === 'function'; } catch { return false; } };
    const spots = () => spotsOf(place);
    function spotsOf(pl) {
        if (!activitiesOn() || !pl) return [];
        const listed = [...activePreset().activities, ...(window.WorldkitActivities?.list?.() || [])];
        const from = pl.spots.length ? pl.spots : guessSpots(pl.name);
        return from.map(s => { const found = spotActivity(s, listed, kindOf); return found ? { ...s, found, text: s.label || found.label } : null; }).filter(Boolean);
    }
    /** What somebody is up to, in a few words: "Smithing", "with Annette", "sitting". */
    function doingOf(p, short = false) {
        if (!p) return '';
        const label = p.doing ? (spots().find(s => s.activity === p.doing)?.text || p.doing) : '';
        // What the story says they are doing, when the map gives them nothing to do.
        const told = storySays()[p.name]?.doing || '';
        if (short) return label || (p.with ? `with ${p.with}` : told || (p.sitting ? 'sitting' : ''));
        if (label) return `${p.name} is busy: ${label}.`;
        if (p.with) return `${p.name} is here with ${p.with}${p.sitting ? ', sitting' : ''}.`;
        if (told) return `${p.name} is here${p.sitting ? ', sitting' : ''}: ${told.replace(/([^.!?])$/, '$1.')}`;
        return `${p.name} is here${p.sitting ? ', sitting' : ''}.`;
    }
    function turn(left) { faceLeft = left; for (const f of [mine, friend]) f?.classList.toggle('is-left', left); }

    /* ---- walking */
    function halt() { clearTimeout(timer); timer = 0; way = []; then = null; mine?.classList.remove('is-walking'); friend?.classList.remove('is-walking'); }
    function walk(to, done = null) {
        halt(); beside = null; aim = null;
        if (sitting) { sitting = false; drawPlace(); }
        showPlace();
        way = walkWay(place, me, to); then = done;
        list.hidden = true;
        if (!way.length) { finish(); return; }
        mine.classList.add('is-walking'); friend?.classList.add('is-walking');
        step();
    }
    function step() {
        if (!alive()) return;
        const t = way.shift();
        if (!t) { finish(); return; }
        if (t.x !== me.x) turn(t.x < me.x);
        if (friend) { put(friend, me); friend.style.translate = ''; }
        me = t; put(mine, me); look();
        timer = setTimeout(step, calm() ? 40 : STEP);
    }
    function finish() {
        const done = then; halt();
        const door = !done && place.doors.find(d => d.x === me.x && d.y === me.y);
        if (door) { through(door); return; }
        if (regroupLater && !sitting) regroup();
        if (done) { done(); return; }
        near();
    }
    /** People go to where the story has them now; you stay where you are. */
    let regroupLater = false;
    function regroup() { regroupLater = false; go(hereId, { x: me.x, y: me.y }, { quiet: true, keep: true }); }
    function near() {
        const close = (o) => o.x !== null && Math.hypot(o.x - me.x, o.y - me.y) <= 1.8;
        const p = here.find(close);
        if (p) { meet(p); return; }
        const s = spots().find(close);
        if (s) showSpot(s); else showPlace();
    }
    function goTo(p) {
        if (beside === p.name) { showPerson(p.name); return; }
        rest(p);
        const left = me.x <= p.x;
        const next = [[left ? -2 : 2, 0], [left ? 2 : -2, 0], [left ? -1 : 1, 0], [0, 2], [0, 1], [left ? 1 : -1, 0]].map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy })).find(t => isFree(place, t.x, t.y));
        walk(next || nearestFree(place, p.x, p.y, [p]), () => meet(p));
        aim = p;
    }
    /* ---- people who stroll about */
    function stopStrolls() { clearTimeout(stroll); stroll = 0; }
    /** Stops somebody who is walking, on the tile they are on. */
    function rest(p) { p.way = []; p.node?.classList.remove('is-walking'); }
    /** Now and then somebody who is not busy, sitting or with somebody walks a few steps. Not where motion is not wanted. */
    function nextStroll() {
        stopStrolls();
        const free = (p) => !p.sitting && !p.doing && !p.with;
        if (calm() || !alive() || !here.some(free)) return;
        stroll = setTimeout(() => {
            if (!alive()) return;
            const idle = here.filter(p => free(p) && p !== aim && p.name !== beside);
            const p = document.hidden || folded ? null : idle[Math.floor(Math.random() * idle.length)];
            const taken = [me, ...here.filter(q => q !== p), ...place.doors, ...spots().filter(s => s.x !== null)];
            const open = (t) => t.x > 0 && t.x < SIDE - 1 && t.y > 1 && t.y < SIDE - 1 && isFree(place, t.x, t.y) && !taken.some(o => Math.hypot(o.x - t.x, o.y - t.y) < 2);
            // Among tables most tiles are taken, so a few are tried.
            const to = p && Array.from({ length: 12 }, () => ({ x: p.x + Math.round(Math.random() * 8 - 4), y: p.y + Math.round(Math.random() * 6 - 3) })).find(open);
            if (!to) { nextStroll(); return; }
            p.way = walkWay(place, p, to).slice(0, 8);
            p.node.classList.add('is-walking');
            pace(p);
        }, 2200 + Math.random() * 3800);
    }
    function pace(p) {
        if (!alive() || !p.node.isConnected) return;
        const t = p.way?.shift();
        if (!t) { rest(p); nextStroll(); return; }
        if (t.x !== p.x) p.node.classList.toggle('is-left', t.x < p.x);
        p.x = t.x; p.y = t.y; put(p.node, p);
        stroll = setTimeout(() => pace(p), STROLL);
    }
    function meet(p) {
        beside = p.name; aim = null;
        turn(p.x < me.x); p.node?.classList.toggle('is-left', me.x < p.x);
        showPerson(p.name);
    }
    /** A door: the map moves on, and the story hears of it with the next reply. */
    function through(d) {
        const from = place.name;
        tellStory(`${userName()} walked from ${from} to ${nameOf(d.to)}${company ? ` with ${company}` : ''}.`, thereIs(d.to));
        if (known(d.to)) arrive(d.to);
        else noMap(d.to);
    }
    /** What the story is told of the place the player came to: what it is like and who is about. */
    function thereIs(id) {
        const p = set.all.find(q => q.id === id);
        if (!p) return '';
        const who = whereabouts()[id] || [];
        // Said outright: told only of the walk, a model often stays where the last reply was, and its scene header then pulls the map back.
        return [p.about ? `${p.name}: ${p.about.replace(/([^.!?])$/, '$1.')}` : '', who.length ? `Also there: ${who.join(', ')}.` : '', `The scene has moved: the next reply takes place at ${p.name}, not at the place before it, and a scene header names ${p.name}.`].filter(Boolean).join(' ');
    }
    function sitDown() {
        const taken = here.filter(p => p.sitting);
        const seat = nearestSeat(place, me, taken);
        if (!seat) return;
        walk(seat, () => {
            me = { x: seat.x, y: seat.y };
            sitting = true; drawPlace();
            showPlace();
        });
    }

    /* ---- the card under the map */
    function say(heading, sub, buttons) {
        const row = el('div', 'wk-exp-row');
        row.append(...buttons);
        const told = pendingNote();
        const line = told ? el('small', 'wk-exp-told', `The story hears with the next reply: ${told} `) : null;
        line?.append(button('Do not tell it', 'is-quiet is-small', () => { clearNote(); line.remove(); }));
        card.replaceChildren(el('strong', '', heading), ...(sub ? [el('small', '', sub)] : []), row, ...(line ? [line] : []));
    }
    function doing(a, partner) {
        if (!partner && !a.solo) {
            const near_ = isMapped(hereId) ? here : (whereabouts()[hereId] || []).map(name => ({ name }));
            say(a.label, near_.length ? 'Who with?' : 'This is for two. Bring somebody along, or find somebody first.', [...near_.map(p => button(p.name, '', () => doing(a, p.name))), button('Not now', 'is-quiet', showPlace)]);
            return;
        }
        halt();
        window.WorldkitActivities?.openFromMap?.(a.id, partner || '');
    }
    const where = () => ({ place: hereId, x: me.x, y: me.y, with: company });
    /* ---- the world map */
    /** The world map or the room. A place that has no room can only be seen on the world map. */
    function setView(v) {
        view = v === 'world' || !isMapped(hereId) ? 'world' : 'room';
        const w = view === 'world'; halt(); beside = null;
        stage.hidden = w; worldMap.el.hidden = !w;
        worldBtn.hidden = w && !isMapped(hereId); worldBtn.lastChild.textContent = w ? 'Back to the room' : 'World';
        if (w) { stopStrolls(); picked = hereId; level = pathToPin(set.worldMap, set.locations, hereId) || []; drawWorld(true); } else drawPlace();
        lookFor(); showPlace();
    }
    const levelPins = () => resolvePins(worldLevel(set.worldMap, set.locations, level).map, set.locations);
    const levelPin = (id) => levelPins().find(p => p.id === id);
    /** The map inside a pin. Its card is the one of the whole place, or yours when you are in there. */
    function openLevel(id) { level = [...level, id]; showPin(hereId !== id && levelPin(hereId) ? hereId : id); drawWorld(true); }
    function drawWorld(centre = false) {
        if (view !== 'world') return;
        const at = whereabouts(); const open = worldLevel(set.worldMap, set.locations, level); level = open.path;
        worldMap.show({ picture: open.map?.picture || '', picked, up: level.length ? open.names.at(-2) || 'the world map' : '', pins: levelPins().map(p => ({ ...p, holds: pinHolds(p, set.locations) })).map(p => ({ ...p, you: p.holds.includes(hereId) ? { name: userName(), face: figures[userName()]?.portrait || cardOf(userName())?.imageUrl || '' } : null, story: p.holds.includes(storyId), mapped: isMapped(p.id), people: p.holds.flatMap(q => at[q] || []).map(name => ({ name, face: cardOf(name)?.imageUrl || '' })) })) }, centre);
    }
    /** The card of a pinned place: who is there, and the way to it. Where you are already, what there is to do. */
    function showPin(id) {
        picked = id; const p = set.all.find(q => q.id === id);
        if (!p) { say('The world map', 'Choose a place.', []); return; }
        const names = whereabouts()[id] || []; const there = id === hereId; const who = placeWho(p, names);
        const sub = `${p.about ? `${p.about.replace(/([^.!?])$/, '$1.')} ` : ''}${who ? `${there ? 'Here' : 'There'} now: ${who}.` : `Nobody${there ? ' else' : ''} is ${there ? 'here' : 'there'} right now.`}${id === storyId ? ' The story is here.' : ''}`;
        // A place with a map inside it: that map comes first.
        const inner = levelPin(id)?.map ? [button('Open its map', '', () => { openLevel(id); worldMap.focus(); }, 'fa-map')] : [];
        const addInner = levelPin(id) && !levelPin(id).map && level.length < LEVELS ? [button('Add a map inside', 'is-quiet', () => { const way = level; void openMapEditor('', { world: true, inside: id }).then(async () => {
            if (!alive()) return;
            await reload(); if (!alive() || view !== 'world') return;
            level = way; if (levelPin(id)?.map) openLevel(id); else { showPin(id); drawWorld(true); }
        }); }, 'fa-map')] : [];
        if (!there) { say(p.name, sub, [...inner, button(company ? `Go there with ${company}` : 'Go there', '', () => travel(id), 'fa-person-walking'), ...addInner]); return; }
        if (isMapped(id)) { say(p.name, `You are here. ${sub}`, [...inner, button('Walk around', '', () => setView('room'), 'fa-door-open'), ...addInner]); return; }
        say(p.name, `You are here. ${sub}`, [
            ...inner,
            ...names.map(n => button(n, '', () => showPerson(n))),
            ...spotsOf(p).map(s => button(s.text, '', () => doing(s.found, company), s.found.icon)),
            ...(company ? [button(`Part ways with ${company}`, 'is-quiet', () => { company = ''; remember(where()); drawWorld(); showPlace(); })] : []),
            button('Add a room map', 'is-quiet', () => { void openMapEditor(id.startsWith('pin:') ? '' : id).then(() => { if (alive()) reload(); }); }, 'fa-plus'),
            ...addInner,
        ]);
    }
    /** To another place, not through a door: from the world map or the list. The story hears of it with the next reply. */
    function travel(id) {
        tellStory(`${userName()} went from ${nameOf(hereId)} to ${nameOf(id)}${company ? ` with ${company}` : ''}.`, thereIs(id));
        arrive(id);
    }
    /** The player is there now: in its room, or at its pin when it has none. `keep`: the world map stays open. */
    function arrive(id, { keep = false } = {}) {
        if (isMapped(id)) { go(id, null, { keep }); return; }
        hereId = id; sitting = false; here = []; list.hidden = true; ui.setTitle(nameOf(id)); setView('world'); remember(where());
    }
    function showPlace() {
        if (view === 'world') { showPin(levelPin(hereId) || !level.length ? hereId : picked); drawWorld(); return; }
        const loose = spots().filter(s => s.x === null);
        const taken = here.filter(p => p.sitting);
        const seat = !sitting && place.seats.length && nearestSeat(place, me, taken);
        const bits = (place.about ? `${place.about.replace(/([^.!?])$/, '$1.')} ` : '') + (here.length ? `Here now: ${here.map(p => { const d = doingOf(p, true); return d ? `${p.name} (${d})` : p.name; }).join(', ')}.` : 'Nobody else is here right now.') + (place.id === storyId ? ' The story is here.' : '');
        say(place.name, bits, [
            ...loose.map(s => button(s.text, '', () => doing(s.found, company), s.found.icon)),
            ...(seat ? [button('Sit down', '', sitDown, 'fa-chair')] : []),
            ...(sitting ? [button('Stand up', '', () => { sitting = false; me = nearestFree(place, me.x, me.y + 1, here); drawPlace(); showPlace(); })] : []),
            ...(company ? [button(`Part ways with ${company}`, 'is-quiet', () => { const was = company; company = ''; here.push({ name: was, sitting: false, doing: '', with: '', ...nearestFree(place, me.x + 2, me.y, [me, ...here]) }); drawPlace(); showPlace(); })] : []),
        ]);
    }
    function showSpot(s) { say(s.text, s.found.blurb || '', [button(company ? `${s.found.label} with ${company}` : s.found.label, '', () => doing(s.found, company), s.found.icon), button('Not now', 'is-quiet', showPlace)]); }
    function showPerson(name) {
        const p = here.find(q => q.name === name);
        const has = (kind) => (activitiesOn() ? activePreset().activities.find(a => a.kind === kind && !a.off && !a.soon && !a.unsupported) : null);
        const busy = p?.doing ? spots().find(s => s.activity === p.doing) : null;
        const offers = [['tea', 'Invite to tea'], ['meal', 'Invite to eat'], ['rhythm', 'Invite to spar']].map(([kind, label]) => { const a = has(kind); return a && a.id !== busy?.found.id ? button(label, '', () => doing(a, name), a.icon) : null; }).filter(Boolean);
        say(name, doingOf(p), [
            ...(busy ? [button(`Join in: ${busy.text}`, '', () => doing(busy.found, name), busy.found.icon)] : []),
            button('Invite along', '', () => invite(name), 'fa-user-plus'),
            ...offers,
        ]);
    }
    /** Somebody joins the player and walks with them; the story hears of it with the next reply. Talking is done in the chat. */
    function invite(name) {
        const p = here.find(q => q.name === name);
        tellStory(`At ${nameOf(hereId)}, ${userName()} invited ${name} to come along${p?.doing ? ` from ${doingOf(p, true).toLowerCase()}` : p?.with ? `, leaving ${p.with}` : ''}, and ${name} joined them.`);
        const was = company; company = name;
        if (!isMapped(hereId)) { remember(where()); showPlace(); return; }
        here = here.filter(q => q.name !== name).map(q => (q.with === name ? { ...q, with: '' } : q));
        if (was) here.push({ name: was, sitting: false, doing: '', with: '', ...nearestFree(place, me.x + 2, me.y, [me, ...here]) });
        beside = null; drawPlace(); showPlace();
    }
    function noMap(id) {
        halt();
        say(nameOf(id), 'This place has no map yet. The story still knows you are here.', [button('Places', '', () => { list.hidden = false; drawPlaces(); }, 'fa-map-location-dot'), button('Add a map', 'is-quiet', () => { void openMapEditor(id).then(() => { if (alive()) reload(); }); }, 'fa-plus')]);
    }
    /** Who is in another place and what they are doing there, for the list of places. */
    function placeWho(p, names) {
        if (!names.length) return '';
        if (p.unmapped) return names.join(', ');
        const seed = timeOf();
        try {
            const placed = busyPeople(p, seatPeople(p, standing(p, names, seed, entryOf(p)), seed), spotsOf(p), seed);
            return placed.map(q => { const d = q.doing ? (spotsOf(p).find(s => s.activity === q.doing)?.text || '') : (q.with ? `with ${q.with}` : ''); return d ? `${q.name} (${d})` : q.name; }).join(', ');
        } catch { return names.join(', '); }
    }
    function drawPlaces() {
        const at = whereabouts();
        list.replaceChildren(...set.all.map((p) => {
            const b = el('button', `wk-exp-place${p.id === hereId ? ' is-here' : ''}${p.unmapped ? ' is-empty' : ''}`); b.type = 'button';
            const pic = el('span', 'wk-exp-thumb'); if (p.picture) pic.style.backgroundImage = `url("${p.picture}")`;
            if (p.id === storyId) { const i = el('i', 'fa-solid fa-book-open'); i.title = 'The story is here'; pic.append(i); }
            b.append(pic, el('strong', '', p.name), el('small', '', placeWho(p, at[p.id])));
            b.addEventListener('click', () => {
                list.hidden = true;
                if (p.id !== hereId) travel(p.id);
            });
            return b;
        }));
        // Somebody the story has somewhere none of these maps shows.
        const k = storySays();
        const away = welcome(set, people).filter(n => n !== company && k[n]?.off);
        if (away.length) {
            const box = el('div', 'wk-exp-place is-away');
            box.append(el('strong', '', 'Off these maps'), el('small', '', away.map(n => { const d = k[n].said.replace(/^[^,]*off (this|the) map[^,]*,?\s*/i, ''); return d ? `${n} (${d})` : n; }).join(', ')));
            list.append(box);
        }
    }

    /** Where the place shows, and its weather: on the map, or on the chat (the Scene's own way). */
    function lookFor() {
        if (sceneSettings().explore.look === 'map') {
            holdBackground('Explore is showing the place on its map, so the chat background is left as it is.');
            setWeatherHost(view === 'world' ? worldMap.sky : sky, { indoor: view === 'room' && place.indoors });
        } else {
            holdBackground('');
            setWeatherHost(null);
        }
    }

    function go(id, spot = null, { quiet = false, keep = false } = {}) {
        const was = hereId || place?.id || '';
        halt(); beside = null; sitting = false;
        place = set.places.find(p => p.id === id) || set.places[0]; hereId = place.id;
        const entry = entryOf(place, was);
        me = spot && isFree(place, spot.x, spot.y) ? { x: spot.x, y: spot.y } : entry;
        const seed = timeOf();
        regroupLater = false;
        const standingHere = standing(place, whereabouts()[place.id], seed, entryOf(place));
        here = busyPeople(place, seatPeople(place, standingHere, seed), spots(), seed);
        list.hidden = true;
        banner.textContent = place.name;
        if (!quiet) { banner.classList.remove('is-shown'); void banner.offsetWidth; banner.classList.add('is-shown'); }
        stage.setAttribute('aria-label', withAction(`${place.name}. The arrow keys walk; Space does what is near.`, WASD));
        ui.setTitle(place.name); setView(keep ? view : 'room');
        remember(where());
    }

    stage.addEventListener('click', (e) => {
        // The whole map, also where it reaches past the frame when it is closer.
        const f = stage.getBoundingClientRect(); const r = zoom === 1 ? f : world.getBoundingClientRect();
        if (!r.width || !place) return;
        const clamp = (v) => Math.max(0, Math.min(SIDE - 1, Math.floor(v * SIDE)));
        walk({ x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) });
    });
    // Two fingers bring the map closer. One finger still scrolls the panel and taps.
    let pinch = null;
    const apart = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    stage.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { e.preventDefault(); pinch = { d: apart(e) || 1, z: zoom }; } }, { passive: false });
    stage.addEventListener('touchmove', (e) => { if (pinch && e.touches.length === 2) { e.preventDefault(); look(pinch.z * apart(e) / pinch.d); } }, { passive: false });
    for (const end of ['touchend', 'touchcancel']) stage.addEventListener(end, () => { pinch = null; });

    stage.addEventListener('keydown', (e) => {
        if (typing(e.target) || !place) return;
        if (e.code === 'Enter' && e.target === stage) { e.preventDefault(); if (!way.length) { near(); card.querySelector('button')?.focus(); } return; }
        const d = KEYS[e.code];
        // The action button does what is near: it presses the first button of the card (Enter only goes to it).
        if (e.target === stage && !e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'Space' || (!d && e.code === actionKey()))) { e.preventDefault(); if (!e.repeat && !way.length) { near(); card.querySelector('.wk-exp-row button')?.click(); } return; }
        if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (held && timer) { held = e.code; return; }
        held = e.code; stride();
    });
    const release = (e) => { if (!e?.code || e.code === held) held = ''; };
    stage.addEventListener('keyup', release); stage.addEventListener('blur', () => release());
    function stride() {
        const d = KEYS[held];
        if (!d || !alive()) return;
        const t = { x: me.x + d[0], y: me.y + d[1] };
        if (!isFree(place, t.x, t.y)) { if (d[0]) turn(d[0] < 0); near(); return; }
        const from = place.id;
        walk(t, () => { const door = place.doors.find(q => q.x === me.x && q.y === me.y); if (door) { held = ''; through(door); } else if (held && place.id === from) stride(); else near(); });
    }

    // The story moved somewhere else (a reply's scene header): the map follows when that place has one.
    const onScene = ({ changed, after } = {}) => {
        if (!alive() || !set || !changed?.includes('place')) return;
        const id = placeOf(after); storyId = id;
        if (id && id === hereId) { showPlace(); return; }
        if (id) arrive(id, { keep: true }); else if (after?.location?.id) noMap(after.location.id);
    };
    eventSource.on(SCENE_CHANGED_EVENT, onScene);
    offs.push(() => eventSource.removeListener(SCENE_CHANGED_EVENT, onScene));
    // A reply was read for where people are: they move to where the story has them (you stay where you are).
    // Not under your feet: while you walk they move when you stop, and while you sit when you get up or go somewhere.
    const onPlaces = () => {
        if (!alive() || !set) return;
        if (view !== 'room' || !place) { drawWorld(); showPlace(); return; }
        if (way.length || sitting) { regroupLater = true; return; }
        regroup();
    };
    eventSource.on(PLACES_READ_EVENT, onPlaces);
    offs.push(() => eventSource.removeListener(PLACES_READ_EVENT, onPlaces));
    const onStart = () => { if (alive() && set) { starts = startsFor(set); onPlaces(); } };
    eventSource.on(START_PLACE_EVENT, onStart);
    offs.push(() => eventSource.removeListener(START_PLACE_EVENT, onStart));
    // A place renamed or added in the Scene's map while this is open.
    offs.push(onLocationsChanged(() => { if (alive()) void reload(); }));

    void reload();
    return { stop };
}

/** For the tests: the panel, when it is open. */
export const dockElement = () => root;
