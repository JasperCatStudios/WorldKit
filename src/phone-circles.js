import { cognitionSettings, playerName } from './cognition.js';
import { chatWorlds } from './cognition-kin.js';
import { cardNamed, finder } from './who.js';
import { circleFollows } from './phone-follow-core.js';

/**
 * The player's circles for Buzz (fork, Dec 29 2026): which people on the phone share one with whoever is being played, by
 * the circles of this chat. The rules, and what stays secret, are in phone-follow-core.js.
 */

/** The person in the tree that a card is, by its id, so somebody else of the same name is never taken for them. '' when none. */
function keyFor(rec, name, card) {
    const id = String(card?.id || '');
    const own = id && rec.world.people.find(p => p.id === id || p.key === `c:${id}`);
    if (own) return own.key;
    const p = rec.world.people.find(x => x.key === rec.keyOf(name));
    return p && (!p.id || p.id === id) ? p.key : '';
}

/** The key of whoever is being played: their own card, the one card of that name, or a relative added by name. */
function playerKey(rec) {
    const f = finder();
    const { among } = f.candidates(playerName());
    const named = among.filter(c => String(c.name).trim().toLowerCase() === playerName().trim().toLowerCase());
    if (!f.own && named.length > 1) return '';   // several people of that name, and none is marked as the player
    return keyFor(rec, playerName(), f.own || named[0] || null);
}

/**
 * @param {string[]} names the people on the phone, by the name the phone has them under
 * @returns {{ on: boolean, mates: Map<string, string> }} on: Cognition and its circles are switched on; mates: name to circle
 */
export function circlePeopleNow(names) {
    const mates = new Map();
    try {
        const s = cognitionSettings();
        if (!s.enabled || !s.circles) return { on: false, mates };
        const rec = chatWorlds().get('');
        const player = rec?.world?.circles?.length ? playerKey(rec) : '';
        const found = player ? circleFollows({ circles: rec.world.circles, player }) : new Map();
        if (found.size) {
            for (const n of names) {
                const card = cardNamed(n);
                const circle = card ? found.get(keyFor(rec, n, card)) : '';
                if (circle) mates.set(n, circle);
            }
        }
        return { on: true, mates };
    } catch (err) {
        console.warn('[Worldkit] Buzz could not read the circles', err);
        return { on: false, mates: new Map() };
    }
}
