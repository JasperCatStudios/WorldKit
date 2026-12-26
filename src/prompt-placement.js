import { getSettings, saveSettings } from './settings.js';
import { cognitionSettings } from './cognition.js';
import { vitalsSettings } from './vitals.js';
import { inventorySettings } from './inventory.js';
import { vectorSettings } from './vector-service.js';
import { likesSettings } from './likes-inject.js';
import { injectSettings } from './history-inject.js';
import { calendarSettings } from './calendar-state.js';
import { layoutById, layoutOf } from './prompt-placement-core.js';

/** The layouts of prompt-placement-core.js on the real settings (fork). Each block still has its own depth box; this sets them together. */

const PLACES = {
    states: { read: () => getSettings().internalStatesInjectDepth ?? 1, write: (n) => { getSettings().internalStatesInjectDepth = n; } },
    vitals: { read: () => vitalsSettings().inject.depth, write: (n) => { const s = vitalsSettings(); s.inject = { ...s.inject, depth: n }; } },
    inventory: { read: () => inventorySettings().inject.depth, write: (n) => { const s = inventorySettings(); s.inject = { ...s.inject, depth: n }; } },
    cognition: { read: () => cognitionSettings().inject.depth, write: (n) => { const s = cognitionSettings(); s.inject = { ...s.inject, depth: n }; } },
    talks: { read: () => vectorSettings().injectDepth, write: (n) => { vectorSettings().injectDepth = n; } },
    likes: { read: () => likesSettings().depth, write: (n) => { likesSettings().depth = n; } },
    history: { read: () => injectSettings().depth, write: (n) => { injectSettings().depth = n; } },
    calendar: { read: () => calendarSettings().depth, write: (n) => { calendarSettings().depth = n; } },
};

export function placementDepths() {
    return Object.fromEntries(Object.entries(PLACES).map(([id, p]) => [id, Number(p.read())]));
}

export const currentLayout = () => layoutOf(placementDepths());

/** Puts every background block where the layout has it. The next reply is the first to use it. */
export function applyLayout(id) {
    const layout = layoutById(id);
    if (!layout) return false;
    for (const [block, depth] of Object.entries(layout.depths)) PLACES[block].write(depth);
    saveSettings();
    return true;
}
