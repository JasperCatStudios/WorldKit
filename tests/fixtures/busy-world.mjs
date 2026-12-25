/**
 * A busy test world for the Cognition blocks: the ten people of cast.json with views of each other, memories (some of one shared
 * event), secrets, a lie, things only some know and open loops. Not real chat data. Every id and time is fixed, so a block built
 * from it is the same text on every run.
 */
import { readFileSync } from 'node:fs';
import * as S from '../../src/cognition-store-core.js';

export const cast = JSON.parse(readFileSync(new URL('./cast.json', import.meta.url)));
export const PLAYER = cast.player.id;
export const roster = S.makeRoster(cast.characters, cast.player);
export const EVERYONE = cast.characters.map(c => c.id);

/** A word that appears in one secret only, by its keeper: a test looks for it where it must not be. */
export const SECRET_WORDS = Object.freeze({
    c_jeralt: 'crestless', c_rhea: 'goddessblood', c_seteth: 'cichol', c_flayn: 'cethleann', c_edelgard: 'flamemask',
    c_hubert: 'nightshade', c_dimitri: 'headaches', c_claude: 'almyran', c_sothis: 'throneroom', c_alois: 'gambling',
});

export function busyWorld() {
    const s = S.emptyStore();
    const now = { now: 1000 };
    let n = 0;
    const id = (p) => `${p}_${String(++n).padStart(3, '0')}`;
    const name = (x) => roster.nameOf(x);
    for (const [i, a] of EVERYONE.entries()) {
        for (const b of [...EVERYONE, PLAYER]) {
            if (a === b) continue;
            S.setRelationshipState(s, a, b, { status: `${name(a)}'s ally`, stance_tags: ['steady'], summary: `${name(a)} has known ${name(b)} since the spring march.` }, now);
        }
        const word = SECRET_WORDS[a];
        const secret = S.addRecord(s, 'event', { id: id('ev'), summary: `${name(a)} hides the ${word} letter.`, participants: [a], secret: { owners: [a] } }, now);
        const knower = EVERYONE[(i + 1) % EVERYONE.length];
        S.addRecord(s, 'knowledge', { id: id('kn'), holder: knower, event_id: secret.id, method: 'told', awareness: 'full', source_char: a }, now);
        S.addRecord(s, 'memory', {
            id: id('mem'), holder: a, title: `The ${word} letter`, summary: `${name(a)} burned a page of the ${word} letter.`, event_id: secret.id, importance: 90, triggers: ['letter'],
        }, now);
        S.addRecord(s, 'memory', {
            id: id('mem'), holder: a, title: `${name(a)} at the lake`, summary: `${name(a)} skipped stones on the lake with ${name(knower)}.`, narrative: `${name(a)} still thinks of that quiet hour.`,
            importance: 40 + i, triggers: ['lake'], quotes: [{ speaker: name(a), text: 'Four skips. Beat that.' }],
        }, now);
        S.addRecord(s, 'loop', { id: id('loop'), kind: 'promise', text: `${name(a)} promised ${name(knower)} a new saddle.`, owes: a, to: knower }, now);
    }
    const feast = S.addRecord(s, 'event', { id: id('ev'), summary: 'The kitchen roof fell in during the harvest feast.', participants: ['c_alois', 'c_claude', 'c_dimitri'], witnesses: [{ id: 'c_flayn', part: 'the noise' }] }, now);
    for (const who of ['c_alois', 'c_claude', 'c_dimitri']) {
        S.addRecord(s, 'memory', { id: id('mem'), holder: who, title: 'The harvest feast', summary: 'The kitchen roof fell in during the harvest feast.', event_id: feast.id, importance: 70, impact: `${name(who)} no longer trusts old beams.` }, now);
    }
    S.addRecord(s, 'event', { id: id('ev'), kind: 'claim', truth: 'false', by: 'c_claude', summary: 'Claude says the map was lost at sea.', claim: 'the map was lost at sea', participants: ['c_claude'] }, now);
    S.addRecord(s, 'loop', { id: id('loop'), kind: 'deadline', text: 'The bridge must be repaired before the first snow.' }, now);
    return s;
}
