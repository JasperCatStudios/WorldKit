import { eventSource } from '../../../../events.js';
import { saveSettings, getSettings } from './settings.js';
import { sceneSettings, onLocationsChanged } from './scene-state.js';
import { loadAllMaps, exploreSet, placesCalled } from './explore-store.js';
import { exploreTracksPlaces } from './npc-locations-core.js';
import { isMarkedPersona, isCombatDisabled } from './combat-access.js';
import { keyOf } from './who.js';
import { whenNotPressed } from './ui-edit-guard.js';
import { normalizeStartPlace, startChoices, searchChoices, findStart, START_PLACE_EVENT } from './start-place-core.js';

/**
 * The Starting place tab of a character's page (fork): where Explore has them until the story puts them somewhere (the rules are in
 * start-place-core.js). Kept on the card (char.startPlace); a card is only given the field once a place is picked.
 *
 * The search box is made once and never drawn again, so nothing typed is lost when places change while this is open. The list
 * is read again then, and each time the box is entered (a pin put on the world map tells nobody).
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const SHOWN = 150;

/** The cards on the page that hear of changed places. One listener for all, so a page drawn often leaves nothing behind. */
const live = new Set();
let listening = false;
/** Off the page for good, not only made a moment ago and on its way to it. */
const gone = (c) => !c.root.isConnected && Date.now() - c.made > 5000;
function follow(card) {
    for (const c of live) if (gone(c)) live.delete(c);
    live.add(card);
    if (listening) return;
    listening = true;
    onLocationsChanged(() => { for (const c of [...live]) if (gone(c)) live.delete(c); else void c.read(); });
}

/**
 * @param {object} char the character card (the saved object)
 * @returns {HTMLElement}
 */
export function buildStartPlaceCard(char) {
    const root = el('div', 'snpc-start');
    const now = el('div', 'snpc-start-now');
    const hint = el('p', 'notes'); hint.setAttribute('role', 'status');
    const find = el('input', 'text_pole');
    find.type = 'search'; find.placeholder = 'Search your places'; find.setAttribute('aria-label', 'Search your places'); find.autocomplete = 'off'; find.maxLength = 100;
    const list = el('div', 'snpc-start-list'); list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Places to start in');
    root.append(el('p', 'notes', 'Where Explore has them until the story puts them somewhere. After that the story decides.'), now, hint, find, list);

    /** The places of this world, or null while they are read. */
    let choices = null; let away = []; let failed = '';
    const card = { root, made: Date.now(), read };

    const set = (place) => {
        if (place) char.startPlace = { id: place.id, name: place.name, inside: place.inside }; else delete char.startPlace;
        saveSettings();
        void eventSource.emit(START_PLACE_EVENT, char.id);
        draw();
    };

    /** Why it is not used, or what to know of it; the first that is true. */
    function about(start, found) {
        if (failed) return failed;
        if (!choices) return 'Reading your places...';
        if (char.isPlayer || isMarkedPersona(char)) return 'This card is you. On the map you are where the story is, so a starting place is not used.';
        if (isCombatDisabled(char)) return 'Combat is switched off for this character, and Explore leaves them off the map, so a starting place is not used.';
        if (away.includes(String(keyOf(char) || char.name).toLowerCase())) return 'They are under "Never on these maps" in this world, so a starting place is not used.';
        if (start && !found.place) return found.why === 'several' ? `Several places here are called ${start.name}. Pick the one you mean; until then they are placed as if they had none.`
            : `${start.name} is not a place of this world now. It counts again if it comes back; until then they are placed as if they had none.`;
        const scene = sceneSettings();
        if (start && !(getSettings().enabled !== false && scene.enabled && scene.explore.enabled)) return 'Saved. It is used while Explore is on (Modules, Scene, Explore maps).';
        if (start && !exploreTracksPlaces(getSettings())) return 'Keep track of where people are is off, so only the map uses this: the story is not told, and they stay here on the map unless they are in the scene.';
        if (found.place && !found.place.mapped) return 'No map shows this place yet. The story is told they are there, and Explore lists them under Off these maps.';
        return start ? '' : 'None picked: until the story places them, they turn up in different places on the map.';
    }

    function draw() {
        const start = normalizeStartPlace(char.startPlace);
        const found = choices ? findStart(start, choices) : { place: null, why: '' };
        const place = found.place;
        // A place picked by name (from a file), renamed or moved: the card keeps up, so the name still finds it on another install.
        if (place && (place.id !== start.id || place.name !== start.name || place.inside !== start.inside)) { char.startPlace = { id: place.id, name: place.name, inside: place.inside }; saveSettings(); }
        now.replaceChildren(el('i', 'fa-solid fa-location-dot'), el('strong', '', place?.name || start?.name || 'No starting place'));
        const inside = place ? place.inside : start?.inside;
        if (start && inside) now.append(el('small', '', `in ${inside}`));
        if (start) {
            const clear = el('button', 'menu_button snpc-start-clear', 'Clear'); clear.type = 'button'; clear.setAttribute('aria-label', 'Clear the starting place');
            clear.addEventListener('click', () => { set(null); find.focus({ preventScroll: true }); });
            now.append(clear);
        }
        now.classList.toggle('is-missing', Boolean(start && choices && !place));
        hint.textContent = about(start, found); hint.hidden = !hint.textContent;
        drawList(place?.id || '');
    }

    function drawList(picked = findStart(char.startPlace, choices || []).place?.id || '') {
        const focused = list.contains(document.activeElement) ? document.activeElement.dataset.place : '';
        const top = list.scrollTop;
        const all = searchChoices(choices || [], find.value);
        list.replaceChildren(...all.slice(0, SHOWN).map((p) => {
            const b = el('button', `snpc-start-row${p.id === picked ? ' is-picked' : ''}`); b.type = 'button'; b.dataset.place = p.id; b.setAttribute('aria-pressed', String(p.id === picked));
            b.append(el('span', 'snpc-start-name', p.name));
            const more = [p.inside ? `in ${p.inside}` : '', p.mapped ? '' : 'on no map yet'].filter(Boolean).join(', ');
            if (more) b.append(el('small', '', more));
            b.addEventListener('click', () => set(p));
            return b;
        }));
        if (all.length > SHOWN) list.append(el('p', 'notes', `The first ${SHOWN} of ${all.length} are shown. Type to find the rest.`));
        if (choices && !all.length) list.append(el('p', 'notes', choices.length ? 'No place matches.' : 'This world has no places yet. Add them in Modules, Scene, or with Edit map on the Explore map.'));
        list.scrollTop = top;
        if (focused) [...list.children].find(b => b.dataset.place === focused)?.focus({ preventScroll: true });
    }

    let turn = 0;
    async function read() {
        const mine = ++turn;
        let next = null; let kept = []; let wrong = '';
        try {
            const { store, locations, worldMap } = await loadAllMaps();
            const all = exploreSet({ store, locations, worldMap });
            next = startChoices({ places: placesCalled(all), locations, worldMap, world: sceneSettings().matchWorld });
            kept = all.away.map(n => n.toLowerCase());
        } catch (err) { console.warn('[Worldkit] the places for a starting place could not be read', err); wrong = `Your places could not be read: ${err?.message || err}`; }
        // A slower, older reading never lands on a newer one; a list that could be read stays when a later reading fails.
        if (mine !== turn) return;
        whenNotPressed(() => { if (mine !== turn) return; if (next) { choices = next; away = kept; } failed = choices ? '' : wrong; draw(); });
    }

    find.addEventListener('input', () => { list.scrollTop = 0; drawList(); });
    find.addEventListener('focus', () => { void read(); });
    find.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { const first = list.querySelector('button'); if (first) { e.preventDefault(); first.focus(); } }
        // Enter picks only when there is one place left to pick.
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const rows = list.querySelectorAll('button'); if (rows.length === 1) rows[0].click(); }
    });
    list.addEventListener('keydown', (e) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const rows = [...list.querySelectorAll('button')]; const at = rows.indexOf(document.activeElement) + step;
        if (at < 0) find.focus(); else rows[at]?.focus();
    });
    follow(card);
    draw();
    void read();
    return root;
}
