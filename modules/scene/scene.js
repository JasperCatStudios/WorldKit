import { registerModulePane } from '../../src/module-panes.js';
import { renderScenePane } from '../../src/ui-scene.js';
import { initScene } from '../../src/scene-state.js';
import { initSceneWeather } from '../../src/scene-weather.js';
import { initSceneSprites } from '../../src/scene-sprites.js';
import { initExplore, syncExplore, openExplore } from './explore.js';
import { renderExploreSection } from './explore-pane.js';
import { renderCalendarSection } from '../../src/ui-calendar.js';
import { syncCalendar } from '../../src/calendar-state.js';
import { initCalendarPrompt } from '../../src/calendar-inject.js';
import { initCalendarWindow, openCalendar, onCalendarSwitch } from './calendar-window.js';

/**
 * The Scene module (fork): where and when the story is, a map of places, and a background for each. The rules live in
 * src/scene-*.js, the pane in src/ui-scene.js. Off by default; initScene attaches nothing while it is off. Loading is
 * isolated by index.js, so a fault here takes nothing else with it. Explore (walking on top-down maps of the places) is
 * part of it: modules/scene/explore*.js.
 */
registerModulePane('scene', (pane, opts = {}) => {
    const at = renderScenePane(pane, opts);
    if (opts.live === false) return;
    try { renderCalendarSection(at?.time || pane, opts); } catch (err) { console.warn('[Worldkit] Calendar settings failed to draw', err); }
    try { renderExploreSection(at?.places || pane, opts); } catch (err) { console.warn('[Worldkit] Explore settings failed to draw', err); }
    // The Scene switch takes Explore's button with it.
    opts.head?.querySelector('input[type="checkbox"]')?.addEventListener('change', () => setTimeout(() => { syncExplore(); syncCalendar(); }, 0));
});
initScene();
// Weather effects (src/scene-weather.js): only when the Scene module and its Weather switch are both on.
try { initSceneWeather(); } catch (err) { console.warn('[Worldkit] Weather effects failed to start', err); }
// Expression sprites (src/scene-sprites.js): only when the Scene module and its sprites switch are both on.
try { initSceneSprites(); } catch (err) { console.warn('[Worldkit] Scene sprites failed to start', err); }
// Explore: only when the Scene module and its Explore switch are both on.
try { initExplore(); } catch (err) { console.warn('[Worldkit] Explore failed to start', err); }
try { window.WorldkitExplore = Object.freeze({ open: openExplore }); } catch { /* no window */ }
// The calendar: only when the Scene module and its Calendar switch are both on. Off, it listens to nothing.
try { initCalendarPrompt(); initCalendarWindow(); onCalendarSwitch(syncExplore); syncCalendar(); window.WorldkitCalendar = Object.freeze({ open: openCalendar }); } catch (err) { console.warn('[Worldkit] The calendar failed to start', err); }
