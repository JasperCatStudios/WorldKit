/**
 * Prompt placement in one choice (fork): how far back in the chat the background blocks go.
 *
 * Depth 0 is after the newest message, the last thing the model reads; 4 is four messages further up. What asks something of
 * the very next reply (the dialogue format, the scene header, delivery tags, sounds, a result, somebody arriving) has to be
 * there. What the model only needs to know does not, and it buries the player's own message when it is.
 * So a layout moves only the background blocks. The others keep the depth their own settings give them.
 *
 * Pure: no DOM, no SillyTavern imports. prompt-placement.js reads and writes the settings.
 */

export const PLACED_BLOCKS = Object.freeze([
    { id: 'states', label: 'Internal States' },
    { id: 'vitals', label: 'Vitals' },
    { id: 'inventory', label: 'Inventory' },
    { id: 'cognition', label: 'Cognition' },
    { id: 'talks', label: 'Earlier talks (Vectors)' },
    { id: 'likes', label: 'Likes and dislikes' },
    { id: 'history', label: 'Shared history' },
    { id: 'calendar', label: 'Calendar' },
]);

/** 'close' is what every block starts with. 'balanced' was tested in a 346-message chat on 2026-12-24 (four presets, two models) and block by block on 2026-12-26 (three presets). */
export const PLACEMENT_LAYOUTS = Object.freeze([
    {
        id: 'close', label: 'Close',
        depths: Object.freeze({ states: 1, vitals: 1, inventory: 1, cognition: 2, talks: 2, likes: 4, history: 4, calendar: 0 }),
    },
    {
        id: 'balanced', label: 'Balanced',
        depths: Object.freeze({ states: 4, vitals: 4, inventory: 4, cognition: 4, talks: 4, likes: 4, history: 4, calendar: 4 }),
    },
]);

export const OWN_LAYOUT = 'own';

export const layoutById = (id) => PLACEMENT_LAYOUTS.find(l => l.id === id) || null;

/** Which layout these depths are, or 'own' when somebody has set one differently. */
export function layoutOf(depths) {
    const hit = PLACEMENT_LAYOUTS.find(l => PLACED_BLOCKS.every(b => Number(depths?.[b.id]) === l.depths[b.id]));
    return hit ? hit.id : OWN_LAYOUT;
}

/** A depth in words. */
export function depthWords(depth) {
    const n = Number(depth);
    if (n === 0) return 'after your newest message';
    if (n === 1) return 'right before your newest message';
    return `${n} messages back`;
}
