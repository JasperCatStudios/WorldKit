import { getRequestHeaders } from '../../../../../script.js';
import { folderExists } from './image-folders-core.js';
import { existingImageFolders } from './image-folders.js';
import { readKitPacks, kitPackUrl } from './kit-packs.js';
import { playArrival, settleArrival, tapOr } from './mission-arrive.js';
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

export const sceneFor = (mission, typeId) => sceneNames(mission, typeId).map(n => pictures?.[n]).find(Boolean) || drawnScene(typeId, mission.look, mission.id);

const el = (tag, className) => { const n = document.createElement(tag); n.className = className; return n; };
export const calm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Plays a walk over `host`. A tap or a key ends it early. Resolves when it is over, also when the host is taken away.
 * @param {HTMLElement} host
 * @param {{ mission: object, typeId: string, party: object[], foes: object[], back: boolean, show: Function, ms?: number }} walk
 *   party and foes as showPose takes them; back: they walk to the left; show: showPose of the battle map
 *   arrive: what is where they get to, as playArrival takes it; nothing for a walk that just ends
 *   meanwhile: heavy work for what comes next, begun while the word stands still and nothing moves that could stutter
 *   stay: the scene is left standing where the walk ended, and given back
 * @returns {Promise<HTMLElement|null>} the scene, when it stays
 */
export async function playWalk(host, { mission, typeId, party, foes, back, show, arrive = null, stay = false, meanwhile = null, ms = arrive ? 1900 : 2300 }) {
    const layers = sceneFor(mission, typeId);
    const pace = layerPace(layers);
    const root = el('button', `wk-walk${back ? ' is-back' : ''}`);
    root.type = 'button';
    root.setAttribute('aria-label', 'Skip the walk');
    root.style.setProperty('--floor', String(FLOOR_AT));
    // What shakes when a blow lands: the scene and the people, not the words over them.
    const stage = el('span', 'wk-walk-stage');
    root.append(stage);
    host.append(root);
    const far = root.clientWidth * 0.62;
    const moves = [];
    const layer = (name) => {
        if (!layers[name]) return;
        const d = el('span', `wk-walk-layer is-${name}`);
        d.style.backgroundImage = `url("${layers[name]}")`;
        // Wider by as far as it goes, and slid along: a phone moves a finished picture, where a moving background is painted anew for every frame.
        d.style.right = `${-far * pace[name]}px`;
        stage.append(d);
        moves.push(d.animate([{ transform: 'translate3d(0, 0, 0)' }, { transform: `translate3d(${-far * pace[name]}px, 0, 0)` }], { duration: ms, easing: 'cubic-bezier(.3,.1,.7,.95)', fill: 'forwards' }));
    };
    for (const name of ['back', 'mid', 'floor']) layer(name);
    const group = (people, side) => {
        const g = el('span', `wk-walk-group is-${side}`);
        people.forEach((p, i) => {
            const who = el('span', 'wk-walk-who');
            who.style.setProperty('--at', String(i));
            if (p.id) who.dataset.who = p.id;
            const body = el('span', 'wk-walk-body');
            show(body, p, 'idle', { loop: true });
            who.append(el('span', 'wk-walk-shadow'), body);
            g.append(who);
        });
        stage.append(g);
        return g;
    };
    group(party, 'party');
    let enemies = null;
    if (foes.length) {
        // Three at most: some are large, and more would stand on top of the party.
        enemies = group(foes.slice(0, 3), 'foes');
        // They come into view with the ground they stand on. Those of an unknown place stay out of sight until it shows itself.
        if (arrive?.hidden) enemies.style.visibility = 'hidden';
        else moves.push(enemies.animate([{ translate: '120% 0' }, { translate: '120% 0', offset: 0.6 }, { translate: '0 0' }], { duration: ms, easing: 'ease-out', fill: 'forwards' }));
    }
    layer('front');
    const foesIn = (quick) => { if (enemies) { enemies.style.visibility = ''; moves.push(enemies.animate([{ translate: '120% 0' }, { translate: '0 0' }], { duration: quick, easing: 'ease-out', fill: 'forwards' })); } };
    let skipped = false;
    let tapped = false;
    root.addEventListener('click', () => { tapped = true; });
    if (ms > 0) await tapOr(root, ms);
    skipped = tapped;
    if (arrive && !skipped && root.isConnected) {
        root.classList.add('has-arrived');
        const lasts = playArrival(root, { ...arrive, typeId, foesIn });
        const held = meanwhile && setTimeout(meanwhile, Math.max(0, lasts - 520));
        await tapOr(root, lasts);
        clearTimeout(held);
    }
    root.wkOver = true;
    root.dispatchEvent(new Event('wk-over'));
    if (stay && root.isConnected) {
        for (const m of moves) m.finish();
        if (enemies) enemies.style.visibility = '';
        root.classList.add('has-arrived', 'is-still');
        root.tabIndex = -1;
        root.setAttribute('aria-hidden', 'true');
        if (document.activeElement === root) root.blur();
        if (arrive && !['fight', 'elite', 'boss'].includes(arrive.kind)) settleArrival(root, { ...arrive, typeId }, tapped);
        return root;
    }
    for (const m of moves) m.cancel();
    root.remove();
    return null;
}
