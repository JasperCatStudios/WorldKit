import { sceneFold } from '../../src/ui-scene-fold.js';
import { sceneSettings, saveSceneSettings } from '../../src/scene-state.js';
import { syncExplore, toggleExplore } from './explore.js';
import { renderExploreMaps } from './explore-editor.js';

/**
 * Explore's part of the Scene pane (fork): the switch, where the place and its weather show while the map is open, and
 * the maps of the places. The maps are read only once their fold is opened.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };

export function renderExploreSection(pane, { makeSwitch } = {}) {
    const s = sceneSettings();
    const fold = sceneFold('explore', 'Explore maps', {
        line: 'Walk around a map of the place, beside the chat.',
        main: { on: s.explore.enabled, makeSwitch, set: (on) => { s.explore.enabled = on; saveSceneSettings(); syncExplore(); } },
    });
    fold.body.append(el('p', 'notes', 'Walk your character around a top-down map of the place the story is in, beside the chat (a sheet on a phone). Tap the ground to walk, a person to go up to them, a door to go to another place: the story hears where you went with the next reply. The Explore button opens it. It needs a chat open, and steps aside in Visual Novel mode.'));

    // Where people are: Internal States' own location tracking, read for these maps. Internal States leaves its locations out meanwhile.
    const trackRow = el('label', 'sillynpc-pane-opt sillynpc-scene-opt');
    trackRow.title = 'A short request after each reply, on the Explore connection (Connections tab; else the Internal States one), reads where everybody is and what they are doing. Somebody somewhere no map shows is off these maps. While this is on, Internal States leaves its NPC LOCATIONS out.';
    trackRow.append(makeSwitch ? makeSwitch(s.explore.track, (on) => { s.explore.track = on; saveSceneSettings(); syncExplore(); }) : el('span'), el('span', '', 'Keep track of where people are (instead of Internal States)'));

    const look = el('select', 'text_pole');
    look.append(new Option('On the chat: the place\'s background, and weather over the chat', 'scene'), new Option('On the map: weather on the map, the chat background left as it is', 'map'));
    look.value = s.explore.look;
    look.addEventListener('change', () => { s.explore.look = look.value === 'map' ? 'map' : 'scene'; saveSceneSettings(); syncExplore(); });
    const lookRow = el('label', 'sillynpc-setting-row sillynpc-scene-row');
    lookRow.append(el('span', '', 'While a map is open, the place and its weather show'), look);
    lookRow.title = 'Only one of the two is ever drawn, so the weather never runs twice.';

    const openBtn = el('button', 'menu_button', 'Open the map');
    openBtn.type = 'button';
    openBtn.addEventListener('click', () => { void toggleExplore(); });

    const maps = sceneFold('explore/maps', 'Maps of the places', { inner: true });
    const host = el('div');
    maps.body.append(host);
    let flush = null;
    // Drawn once each time it is opened: a part that starts open gets a toggle event of its own as well, and a second drawing
    // would shut whatever was opened in the first.
    const draw = () => { flush ||= renderExploreMaps(host); };
    maps.box.addEventListener('toggle', () => { if (maps.box.open) draw(); else { void flush?.then(f => f()); flush = null; host.replaceChildren(); } });
    if (maps.box.open) draw();
    fold.body.append(trackRow, lookRow, openBtn, maps.box);
    pane.append(fold.box);
}
