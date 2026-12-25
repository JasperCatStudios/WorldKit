import { listTalk } from './talk-store.js';
import { cognitionSettings, cognitionStore, cognitionRoster, currentPlayerId, playerName } from './cognition.js';
import { chatWorlds, chatReputations, reputationOn } from './cognition-kin.js';
import { countsIn } from './cognition-circles-core.js';
import { reputationKey } from './cognition-reputation-core.js';
import { circleMates, seesAsEnemy } from './phone-invites-core.js';

/**
 * Invites by text (fork): what the phone reads of the rest of WorldKit for them. The rules are in phone-invites-core.js.
 * Each part asks whether its module is on, and gives nothing when it is off or fails: Activities through
 * window.WorldkitActivities.invites (there only while the Activities module is loaded), Explore through the Scene module's
 * explore.js, loaded when first needed, and Cognition's circles.
 */

/** What Activities offers the invites, or null while it is off, not loaded or no chat is open. */
export function inviteKit() {
    try {
        const kit = window.WorldkitActivities?.invites;
        return kit && kit.on() ? kit : null;
    } catch { return null; }
}

/** The activities of this chat with who did them and when: { at, partners }. */
export function recentActivities() {
    try { return listTalk('activities').map(e => ({ at: e.at, partners: e.with || [] })); } catch { return []; }
}

/**
 * Who of `names` is in a circle with the player in good standing, by name, to the circle's name. Empty while Cognition or
 * its circles are off, when there are no circles, or when the player is in none of them.
 */
export function circleMatesNow(names) {
    try {
        const s = cognitionSettings();
        if (!s.enabled || !s.circles) return new Map();
        const rec = chatWorlds().get('');
        if (!rec?.world?.circles?.length) return new Map();
        const { world, keyOf } = rec;
        const roster = cognitionRoster();
        const pid = roster.idOf(playerName()) || currentPlayerId();
        const reps = reputationOn() ? chatReputations(world) : null;
        const store = cognitionStore();
        const enemy = (name) => {
            const id = roster.idOf(name);
            return Boolean(id && store) && seesAsEnemy(store.relationships.find(r => r.from === id && r.to === pid));
        };
        return circleMates({
            circles: world.circles, player: keyOf(playerName()), people: names.map(n => ({ name: n, key: keyOf(n) })),
            bandOf: (circleId) => reps?.get(reputationKey(circleId, pid))?.band?.id || 'neutral', enemy, countsIn,
        });
    } catch (err) {
        console.warn('[Worldkit] invites could not read the circles', err);
        return new Map();
    }
}

const explore = () => import('../modules/scene/explore.js');

/** Whether Explore is on (the Scene module and its Explore switch). */
export async function exploreReady() {
    try { return (await explore()).exploreOn(); } catch { return false; }
}

/** Explore's places in this world, room maps and pins alike: { id, name, spots }. Empty when there are none or they cannot be read. */
export async function meetingPlaces() {
    try {
        const { loadAllMaps, exploreSet } = await import('./explore-store.js');
        const { store, locations, worldMap } = await loadAllMaps();
        return exploreSet({ store, locations, worldMap }).all.map(p => ({ id: p.id, name: p.name, spots: p.spots || [] }));
    } catch (err) {
        console.warn('[Worldkit] invites could not read the Explore places', err);
        return [];
    }
}

/** Opens the map on a place somebody asked to meet at. False when Explore is off. */
export async function openMeeting(placeId, who) {
    try { return await (await explore()).openExploreAt(placeId, who); } catch { return false; }
}
