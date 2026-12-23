import { getRequestHeaders } from '../../../../../script.js';
import { folderExists } from './image-folders-core.js';
import { existingImageFolders } from './image-folders.js';
import { readKitPacks, kitPackUrl } from './kit-packs.js';
import { WALK_LAYERS, FLOOR_AT, drawnScene, sceneNames, layerPace } from './mission-scenery.js';

/**
 * The walk between two places of a mission (fork): the party's map figures hop along in front of a scene that goes by.
 *
 * Pictures of your own go in user/images/mission-walks/, named NAME.LAYER.webp (or png, jpg). LAYER is back, mid, floor or
 * front; any of them may be missing. NAME is the mission (newfound-dungeon), the world and place (bleach-town), the world
 * (bleach) or the place (stone, forest, cave, sand, town), and the first that has a picture is used. All layers of a scene
 * have the same height, with the floor in the lowest quarter, and repeat sideways. With none, the scene is drawn.
 */

export const WALK_FOLDER = 'mission-walks';
const FILE = /^(.+)\.(back|mid|floor|front)\.(webp|png|jpe?g)$/i;

let pictures = null;
/** What there is: { name: { layer: address } }: the Content Kit's backdrops, and over them the folder. Read once for each game that is opened. */
export async function readWalkPictures() {
    const out = {};
    const add = (file, url) => {
        const m = FILE.exec(file);
        if (m) (out[m[1].trim().toLowerCase().replace(/[\s_]+/g, '-')] ||= {})[m[2].toLowerCase()] = url;
    };
    try {
        for (const p of (await readKitPacks()).backdrops) for (const file of p.files) add(file, `${kitPackUrl(p.path)}${encodeURIComponent(file)}`);
        // Listing makes the folder, so one that is not there yet is not asked about.
        if (folderExists(WALK_FOLDER, await existingImageFolders())) {
            const response = await fetch('/api/images/list', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ folder: WALK_FOLDER, sortField: 'date', sortOrder: 'asc' }) });
            for (const file of response.ok ? await response.json() : []) add(file, `/user/images/${WALK_FOLDER}/${encodeURIComponent(file)}`);
        }
    } catch (err) { console.warn('[Worldkit] could not read the pictures for walks', err); }
    pictures = out;
}

/** The painting for a place behind a game: the first of the names there is one for, or ''. Read the pictures first. */
export const scenePicture = (names) => names.map(n => pictures?.[n]?.back).find(Boolean) || '';

const sceneFor = (mission, typeId) => sceneNames(mission, typeId).map(n => pictures?.[n]).find(Boolean) || drawnScene(typeId, mission.look, mission.id);

const el = (tag, className) => { const n = document.createElement(tag); n.className = className; return n; };
export const calm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Plays a walk over `host`. A tap or a key ends it early. Resolves when it is over, also when the host is taken away.
 * @param {HTMLElement} host
 * @param {{ mission: object, typeId: string, party: object[], foes: object[], back: boolean, show: Function, ms?: number }} walk
 *   party and foes as showPose takes them; back: they walk to the left; show: showPose of the battle map
 */
export async function playWalk(host, { mission, typeId, party, foes, back, show, ms = 2300 }) {
    const layers = sceneFor(mission, typeId);
    const pace = layerPace(layers);
    const root = el('button', `wk-walk${back ? ' is-back' : ''}`);
    root.type = 'button';
    root.setAttribute('aria-label', 'Skip the walk');
    root.style.setProperty('--floor', String(FLOOR_AT));
    host.append(root);
    const far = root.clientWidth * 0.62;
    const moves = [];
    const layer = (name) => {
        if (!layers[name]) return;
        const d = el('span', `wk-walk-layer is-${name}`);
        d.style.backgroundImage = `url("${layers[name]}")`;
        root.append(d);
        moves.push(d.animate([{ backgroundPositionX: '0px' }, { backgroundPositionX: `${-far * pace[name]}px` }], { duration: ms, easing: 'cubic-bezier(.3,.1,.7,.95)', fill: 'forwards' }));
    };
    for (const name of ['back', 'mid', 'floor']) layer(name);
    const group = (people, side) => {
        const g = el('span', `wk-walk-group is-${side}`);
        people.forEach((p, i) => {
            const who = el('span', 'wk-walk-who');
            who.style.setProperty('--at', String(i));
            const body = el('span', 'wk-walk-body');
            show(body, p, 'idle', { loop: true });
            who.append(el('span', 'wk-walk-shadow'), body);
            g.append(who);
        });
        root.append(g);
        return g;
    };
    group(party, 'party');
    if (foes.length) {
        // Three at most: some are large, and more would stand on top of the party.
        const g = group(foes.slice(0, 3), 'foes');
        // They come into view with the ground they stand on.
        moves.push(g.animate([{ translate: '120% 0' }, { translate: '120% 0', offset: 0.6 }, { translate: '0 0' }], { duration: ms, easing: 'ease-out', fill: 'forwards' }));
        const mark = el('span', 'wk-walk-mark');
        mark.textContent = '!';
        root.append(mark);
        moves.push(mark.animate([{ opacity: 0, scale: 0.4 }, { opacity: 0, scale: 0.4, offset: 0.84 }, { opacity: 1, scale: 1.25, offset: 0.92 }, { opacity: 1, scale: 1 }], { duration: ms, fill: 'forwards' }));
    }
    layer('front');
    await new Promise((done) => {
        const timer = setTimeout(done, ms + (foes.length ? 450 : 0));
        root.addEventListener('click', () => { clearTimeout(timer); done(); }, { once: true });
        root.focus({ preventScroll: true });
    });
    for (const m of moves) m.cancel();
    root.remove();
}
