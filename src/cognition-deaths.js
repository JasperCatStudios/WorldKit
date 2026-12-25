import { getContext } from '../../../../st-context.js';
import { cognitionSettings, cognitionStore, cognitionRoster, changeCognition, liveDeaths } from './cognition.js';
import { getSettings } from './settings.js';
import { sceneFromChat } from './scene-header.js';
import { addRecord, removeRecord, undoOne } from './cognition-store-core.js';
import { deadNow, isDead, whoKey, sceneOf, dropFightDeaths, deathLines } from './cognition-deaths-core.js';
import { debugLog } from './constants.js';

/**
 * WorldKit Cognition: who died in this story, SillyTavern side (fork). The reading pass adds what replies show
 * (cognition-extract.js); fights and missions add what the player says at their end; the rules are in cognition-deaths-core.js.
 */

/** Whether deaths are kept, told to the story and shown. */
export const deathsOn = () => { const s = cognitionSettings(); return Boolean(getSettings().enabled && s.enabled && s.deaths); };

/** Everyone who is dead in the open chat, the latest first. [] while everybody lives, or with it switched off. */
export function chatDeaths() {
    const store = deathsOn() ? liveDeaths() : null;
    return store?.deaths.length || store?.kinChanges.length ? deadNow(store, whoKey(cognitionRoster())) : [];
}

/** The date, time and place of the story at a message (or now): the nearest header at or before it, blanks when there is none. */
export function sceneAt(messageId = null) {
    try {
        const chat = getContext()?.chat || [];
        return sceneOf(sceneFromChat(messageId === null ? chat : chat.slice(0, messageId + 1)));
    } catch (err) { debugLog('Cognition: no scene for a death', err); return sceneOf(null); }
}

/** Notes deaths by name, each once: { how, from, by, fight } go on each entry, with the scene as it is now. Returns how many. */
export function noteDeaths(names, { how = '', from = '', by = 'hand', fight = '', scene = null } = {}) {
    if (!deathsOn() || !cognitionStore()) return 0;
    const roster = cognitionRoster();
    const key = whoKey(roster);
    const now = scene || sceneAt();
    return changeCognition((s) => {
        let n = 0;
        for (const raw of names || []) {
            const who = roster.nameOf(roster.idOf(raw)) || String(raw || '').trim();
            if (!who || isDead(s, who, key)) continue;
            addRecord(s, 'death', { who, how, from, by, fight, ...now, source: { type: by === 'hand' ? 'hand' : 'activity' } });
            n++;
        }
        return n;
    }) || 0;
}

/** Someone is alive again: an entry of their own, so the death stays in the list of what happened. */
export function noteReturn(who, how = '') {
    if (!cognitionStore()) return false;
    const key = whoKey(cognitionRoster());
    return changeCognition((s) => {
        if (!isDead(s, who, key)) return false;
        addRecord(s, 'death', { who, how, by: 'hand', back: true, ...sceneAt(), source: { type: 'hand' } });
        return true;
    });
}

/** Takes one entry out as if it had never been noted. One an earlier version kept as a family change goes from there. */
export const removeDeath = (d) => changeCognition(s => (d.kin ? removeRecord(s, 'kinChange', d.id) : undoOne(s, 'death', d.id)));

/** A fight's record was removed, or somebody recovered after all: its deaths go. `who` takes only that person's. */
export function forgetFightDeaths(fight, who = '') {
    const store = cognitionStore();
    if (!fight || !store?.deaths?.some(x => x.fight === fight)) return;
    if (!who) { changeCognition(s => dropFightDeaths(s, fight)); return; }
    const key = whoKey(cognitionRoster());
    changeCognition((s) => { for (const x of s.deaths.filter(x => x.fight === fight && key(x.who) === key(who))) removeRecord(s, 'death', x.id); });
}

/** The lines the story, the phone, an activity or a fight gets. [] while everybody is alive. */
export function deathsForBlock(store, roster, recentText = '', most = 8) {
    if (!deathsOn() || !store) return [];
    const text = String(recentText || '').toLowerCase();
    return deathLines(store, { most, keyOf: whoKey(roster), said: (n) => text.includes(String(n).toLowerCase().split(' ')[0]) });
}
