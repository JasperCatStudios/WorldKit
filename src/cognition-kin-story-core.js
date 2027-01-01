/**
 * WorldKit Cognition: family trees and circles in one chat's story (fork).
 *
 * Canon is one record per world in the extension settings. What happens in one chat's story (a
 * wedding, a birth, a death, someone joining or leaving a circle) is kept in that chat's
 * Cognition store as a story change (`kinChanges`), laid over canon whenever the chat reads its
 * tree. Each chat keeps its own, so one canon can start several stories that go different ways.
 * A change can be undone like anything else a read kept, saved to a file and brought into
 * another chat, or made canon with Save to world.
 *
 * This file also keeps secrets in step: a secret link, a secret circle or a secret membership
 * becomes a background event kept by the people it is about, with "knows" rows for the others
 * listed on it, and a cover story becomes a claim everyone else in the cast believes. It works
 * the same way as hidden identities (syncIdentities).
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { addRecord, removeRecord, noteAdded, isPlayerId, normalizeKinChange, KIN_OPS } from './cognition-store-core.js';
import { findPronouns } from './cognition-names-core.js';
import {
    normalizeWorld, ensurePerson, personOf, kinNames, parentProblem, normalizePartnerLink, normalizeParentLink, PARTNER_KINDS, kinWord, pairTruth, kinSentence,
} from './cognition-kin-core.js';
import { circleByName, normalizeCircle, setMember, countsIn, isLead, isFormer, membersOf } from './cognition-circles-core.js';
import { standingChangesToFile, standingChangesFromFile, STANDING_SIZES, standingSize, standingWay, sizeOfDelta, standingKey, standingChangeLine } from './cognition-standing-core.js';
import { reputationChangesToFile, reputationChangesFromFile, reputationChangeLine } from './cognition-reputation-core.js';
import { conflictBetween, normalizeConflict, conflictKind, CONFLICT_KINDS } from './cognition-conflicts-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => str(s).toLowerCase();
const listNames = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export const STORY_FILE_FORMAT = 'worldkit-story-changes';
export const STORY_FILE_VERSION = 1;

/* ---- laying story changes over canon --------------------------------------------------- */

/** The person a change names: a person of the world, a card of that name, or a new name-only person. */
function personFor(world, cards, name, words = 'n') {
    const n = str(name, 80);
    if (!n) return null;
    const { keyOf } = kinNames(world, cards);
    const key = keyOf(n);
    if (key) {
        const had = personOf(world, key);
        if (had) return had;
        const card = (cards || []).find(c => key === `c:${c.id}`);
        if (card) return ensurePerson(world, { id: card.id, name: card.name, words });
    }
    return ensurePerson(world, { name: n, words });
}

/**
 * Applies one story change to a world record, in place. Returns true when it changed anything.
 * Each thing it adds or changes is marked with the change's ID (`chat`), so a view can say
 * "in this chat".
 */
export function applyKinChange(world, change, cards = []) {
    const c = normalizeKinChange(change);
    const mark = (x) => { if (x && c.id) x.chat = c.id; return x; };
    switch (c.op) {
        case 'birth':
        case 'adopted': {
            const child = personFor(world, cards, c.name, c.words);
            const parents = [c.who, c.with].filter(Boolean).map(n => personFor(world, cards, n)).filter(Boolean);
            if (!child || !parents.length) return false;
            let did = false;
            for (const p of parents.slice(0, c.op === 'adopted' ? 1 : 2)) {
                const kind = c.op === 'adopted' ? 'adoptive' : 'birth';
                if (parentProblem(world, p.key, child.key, kind)) continue;
                world.parents.push(mark(normalizeParentLink({ parent: p.key, child: child.key, kind })));
                did = true;
            }
            if (did) mark(child);
            return did;
        }
        case 'partner': {
            const a = personFor(world, cards, c.who);
            const b = personFor(world, cards, c.with);
            if (!a || !b || a.key === b.key) return false;
            const kind = PARTNER_KINDS.includes(c.kind) ? c.kind : 'spouse';
            const had = world.partners.find(l => (l.a === a.key && l.b === b.key) || (l.a === b.key && l.b === a.key));
            if (had) {
                if (had.kind === kind) return false;
                had.kind = kind;
                mark(had);
                return true;
            }
            world.partners.push(mark(normalizePartnerLink({ a: a.key, b: b.key, kind })));
            return true;
        }
        case 'death': {
            const p = personFor(world, cards, c.who);
            if (!p || p.died) return false;
            p.died = true;
            mark(p);
            for (const l of world.partners) if ((l.a === p.key || l.b === p.key) && l.kind === 'spouse') { l.kind = 'widowed'; mark(l); }
            return true;
        }
        case 'join':
        case 'leave': {
            const p = personFor(world, cards, c.who);
            if (!p || !c.circle) return false;
            let circle = circleByName(world.circles, c.circle);
            if (!circle) {
                if (c.op === 'leave') return false;
                circle = mark(normalizeCircle({ name: c.circle }));
                delete circle._members;
                world.circles.push(circle);
            }
            const had = circle.members.find(m => m.key === p.key);
            if (c.op === 'leave') {
                if (!had || isFormer(had.role)) return false;
                had.role = 'former';
                mark(had);
                return true;
            }
            const role = c.role || 'member';
            if (had && fold(had.role) === fold(role)) return false;
            mark(setMember(circle, p.key, { role, secret: had?.secret || false }));
            return true;
        }
        case 'conflict':
        case 'truce': {
            const a = circleByName(world.circles, c.circle);
            const b = c.with ? circleByName(world.circles, c.with) : null;
            if (!a || (c.with && !b) || a === b) return false;
            if (!Array.isArray(world.conflicts)) world.conflicts = [];
            const had = conflictBetween(world.conflicts, a.id, b?.id || '');
            if (c.op === 'truce') {
                if (!had) return false;
                world.conflicts = world.conflicts.filter(x => x !== had);
                return true;
            }
            const kind = conflictKind(c.kind) || had?.kind || 'rivals';
            const heat = c.heat || had?.heat || 'medium';
            const about = c.note || had?.about || '';
            if (had && had.kind === kind && had.heat === heat && had.about === about) return false;
            if (had) {
                Object.assign(had, { kind, heat, about });
                mark(had);
            } else {
                world.conflicts.push(mark(normalizeConflict({ a: a.id, b: b?.id || '', kind, heat, about })));
            }
            return true;
        }
        default:
            return false;
    }
}

/**
 * A world as one chat's story has it: canon with that chat's story changes for this world laid
 * over it, oldest first. Canon itself is not touched.
 * @returns {{ world: object, applied: string[], idle: string[] }} idle: changes that did nothing
 *   (already true in canon, or naming someone the tree cannot place).
 */
export function storyWorld(canon, changes, worldName, cards = []) {
    const world = normalizeWorld(structuredClone(canon || {}));
    const applied = [];
    const idle = [];
    const mine = (changes || []).filter(c => fold(c.world) === fold(worldName)).sort((a, b) => (a.story_order || 0) - (b.story_order || 0));
    for (const c of mine) (applyKinChange(world, c, cards) ? applied : idle).push(c.id);
    return { world: normalizeWorld(world), applied, idle };
}

/** One story change in words, for the list under a reply and the story-changes list. */
export function kinChangeLine(change) {
    const c = normalizeKinChange(change);
    const kind = { spouse: 'married', partner: 'became partners', engaged: 'got engaged', ex: 'separated', widowed: 'were widowed' }[c.kind] || 'became partners';
    switch (c.op) {
        case 'birth': return `${c.name} was born${c.who ? ` to ${listNames([c.who, c.with].filter(Boolean))}` : ''}.`;
        case 'adopted': return `${c.who} adopted ${c.name}.`;
        case 'partner': return `${c.who} and ${c.with} ${kind}.`;
        case 'death': return `${c.who} died.`;
        case 'join': return `${c.who} joined ${c.circle}${c.role && fold(c.role) !== 'member' ? ` as ${c.role}` : ''}.`;
        case 'leave': return `${c.who} left ${c.circle}.`;
        case 'conflict': {
            const words = { rivals: 'became rivals', feud: 'started a feud', war: 'went to war', distrust: 'came to distrust each other', allied: 'became allies' }[conflictKind(c.kind) || 'rivals'];
            const heat = c.heat === 'high' ? ' Feelings are running high.' : c.heat === 'low' ? ' It is quiet for now.' : '';
            const about = c.note ? ` (${c.note.replace(/[.!?]*$/, '')})` : '';
            return c.with ? `${c.circle} and ${c.with} ${words}${about}.${heat}` : `${c.circle} and everyone outside it ${words}${about}.${heat}`;
        }
        case 'truce': return c.with ? `${c.circle} and ${c.with} made peace.` : `${c.circle} made peace with everyone outside it.`;
        default: return '';
    }
}

/**
 * Makes one story change canon: applied to the world's record, which is returned (repaired).
 * The caller removes the change from the chat once canon is saved.
 */
export function saveChangeToWorld(canon, change, cards = []) {
    const world = normalizeWorld(structuredClone(canon || {}));
    applyKinChange(world, { ...change, id: '' }, cards);
    return normalizeWorld(world);
}

/* ---- the reading pass ------------------------------------------------------------------ */

/** Extra rules for the light pass while family trees or circles are on. */
export const KIN_RULES = [
    '- family: only when the NEW MESSAGE shows one of these happen, never for something earlier or only talked about.',
    '  type "wedding" (who and with married), "engaged", "separated" (a break-up or divorce), "birth" (child is the baby\'s name, who is a parent, with is the other parent if the message names one),',
    '  "adopted" (who adopts child), "death" (who died), "join" or "leave" (who joins or leaves a circle from CIRCLES; role: their role, if said).',
    '  type "conflict" when two circles from CIRCLES fall out, go to war, become rivals or allies, or a quarrel changes (circle and against are circle names, against is "outsiders" for everyone outside the circle;',
    `  kind: one of ${CONFLICT_KINDS.join(', ')}; heat: low, medium or high; about: a few words), or "truce" when they make peace. who may be empty for these.`,
    '  who and with are IDs from PEOPLE. child is a name. circle is a name from CIRCLES.',
].join('\n');

export const KIN_SHAPE = ' "family":[{"type":"wedding","who":"C1","with":"C2","child":"","circle":"","role":""},{"type":"conflict","circle":"","against":"","kind":"","heat":"","about":""}]';

/** Extra rules for the light pass when there are two circles or more to stand with each other. */
export const STANDING_RULES = [
    '- standing: only when the NEW MESSAGE shows members of one circle from CIRCLES act for their circle toward another circle from CIRCLES, so that the two circles get on better or worse. Two people getting on better or worse is not enough. At most two, and usually none.',
    '  circle and with are two different names from CIRCLES. change: "up" (better) or "down" (worse). size: "small", "big" or "huge". why: a few words on what was done.',
].join('\n');

export const STANDING_SHAPE = ' "standing":[{"circle":"","with":"","change":"down","size":"small","why":""}]';

/** Extra rules for the light pass when there is a circle to have a name with. */
export const REPUTATION_RULES = [
    '- reputation: only when the NEW MESSAGE shows someone from PEOPLE do something that a circle from CIRCLES, as a group, will think better or worse of them for: they helped it, shamed it, broke its rules, won its trust. One member\'s own feeling about them is not enough. P can be in it. At most two, and usually none.',
    '  who is an ID from PEOPLE. circle is a name from CIRCLES. change: "up" (better) or "down" (worse). size: "small", "big" or "huge". why: a few words on what they did.',
].join('\n');

export const REPUTATION_SHAPE = ' "reputation":[{"who":"P","circle":"","change":"up","size":"small","why":""}]';

/** At most this many standing changes, and as many reputation changes, from one message. */
const STANDING_PER_READ = 2;

const TYPE_OP = Object.freeze({
    wedding: ['partner', 'spouse'], married: ['partner', 'spouse'], engaged: ['partner', 'engaged'], separated: ['partner', 'ex'], divorce: ['partner', 'ex'],
    birth: ['birth', ''], born: ['birth', ''], adopted: ['adopted', ''], death: ['death', ''], died: ['death', ''], join: ['join', ''], leave: ['leave', ''],
    conflict: ['conflict', ''], war: ['conflict', 'war'], feud: ['conflict', 'feud'], rivals: ['conflict', 'rivals'], alliance: ['conflict', 'allied'],
    truce: ['truce', ''], peace: ['truce', ''],
});

/**
 * Keeps the family changes a light pass found, each as a story change of this chat noted on the
 * read, so undo, a swipe or a regenerate takes it back.
 *
 * @param {object} store
 * @param {object[]} list The answer's "family" list.
 * @param {{ table: object, roster: object, read: object, source: object, worldOf: (id: string) => string,
 *           storyOf: (world: string) => object, circlesOf?: (world: string) => object[], standing?: object[], now?: number }} ctx
 *   worldOf: the world of a roster ID ('' for the player). storyOf: that world as this chat has it now.
 *   standing: the answer's "standing" list, which names the other circle when "family" only says "outsiders".
 * @returns {{ added: object[], dropped: object[] }}
 */
export function applyKinPass(store, list, { table, roster, read, source, worldOf, storyOf, standing = [], now = Date.now() }) {
    const added = [];
    const dropped = [];
    for (const f of (Array.isArray(list) ? list : []).filter(isObj).slice(0, 6)) {
        const [op, kind] = TYPE_OP[fold(f.type)] || [];
        if (!op) continue;
        if (op === 'conflict' || op === 'truce') {
            const change = conflictChange(f, op, kind, { table, worldOf, storyOf, source, standing, now });
            if (!change.ok) { dropped.push({ what: `family ${f.type} ${str(f.circle, 80)}`, why: change.why }); continue; }
            const probe = normalizeWorld(structuredClone(storyOf(change.change.world) || {}));
            if (!applyKinChange(probe, change.change, [])) continue;
            const rec = addRecord(store, 'kinChange', change.change, { now });
            noteAdded(read, 'kinChange', rec.id);
            added.push({ kind: 'kinChange', id: rec.id, label: kinChangeLine(rec) });
            continue;
        }
        const who = table.real(f.who);
        const withId = table.real(f.with);
        if (!who) { dropped.push({ what: `family ${f.type}`, why: 'not someone it was given' }); continue; }
        if (op === 'partner' && (!withId || withId === who)) { dropped.push({ what: `family ${f.type}`, why: 'needs two people it was given' }); continue; }
        const child = str(f.child ?? f.name, 80);
        if ((op === 'birth' || op === 'adopted') && (!child || findPronouns(child).length || roster.idOf(child) === who)) { dropped.push({ what: `family ${f.type}`, why: 'no name for the child' }); continue; }
        const world = worldOf(who) || (withId ? worldOf(withId) : '');
        const story = storyOf(world);
        const circleName = str(f.circle, 80);
        if (op === 'join' || op === 'leave') {
            const circle = circleByName(story?.circles || [], circleName);
            if (!circle) { dropped.push({ what: `family ${f.type} ${circleName}`, why: 'not a circle of this world' }); continue; }
        }
        const change = normalizeKinChange({
            world, op, kind, who: roster.nameOf(who), with: withId ? roster.nameOf(withId) : '', name: child,
            circle: op === 'join' || op === 'leave' ? circleByName(story.circles, circleName).name : '', role: str(f.role, 60), source,
        }, now);
        // Something already true in this chat's story is not a change.
        const probe = normalizeWorld(structuredClone(story || {}));
        if (!applyKinChange(probe, change, [])) continue;
        const rec = addRecord(store, 'kinChange', change, { now });
        noteAdded(read, 'kinChange', rec.id);
        added.push({ kind: 'kinChange', id: rec.id, label: kinChangeLine(rec) });
    }
    return { added, dropped };
}

/**
 * A conflict or truce the pass found, as a story change, or why it was dropped. The circles must
 * be circles of one world: the world of who, when given, or the world of the cast that has them.
 */
function conflictChange(f, op, kind, { table, worldOf, storyOf, source, standing = [], now }) {
    const name = str(f.circle, 80);
    let against = str(f.against ?? f.with, 80);
    const everyone = (t) => !t || /^(outsiders?|everyone( else)?|others|everyone outside)$/i.test(t);
    // "outsiders" for a pact with one circle, while the same answer's "standing" says which one it was: that one is meant.
    if (everyone(against)) {
        const pairs = (Array.isArray(standing) ? standing : []).filter(isObj).map(p => [str(p.circle, 80), str(p.with, 80)]);
        const others = [...new Set(pairs.filter(p => p.some(n => fold(n) === fold(name))).map(p => p.find(n => fold(n) !== fold(name)) || '').filter(Boolean))];
        if (others.length === 1) against = others[0];
    }
    const outsiders = everyone(against);
    const worlds = new Set();
    const who = table.real(f.who);
    if (who) worlds.add(worldOf(who));
    for (const id of table.ids || []) worlds.add(worldOf(id));
    for (const w of worlds) {
        const story = storyOf(w);
        const a = circleByName(story?.circles || [], name);
        const b = outsiders ? null : circleByName(story?.circles || [], against);
        if (!a || (!outsiders && !b) || a === b) continue;
        return {
            ok: true,
            change: normalizeKinChange({
                world: w, op, circle: a.name, with: b?.name || '', kind: conflictKind(f.kind) || kind || '',
                heat: ['low', 'medium', 'high'].includes(fold(f.heat)) ? fold(f.heat) : '', note: str(f.about, 300), source,
            }, now),
        };
    }
    return { ok: false, why: 'not circles of this world' };
}

/**
 * What a truce or a war the same reading found does to the two circles' standing, when that is switched on. Noted on the same
 * read, so they go back together.
 *
 * @param {object} store
 * @param {object[]} found What applyKinPass added.
 * @param {{ read: object, source: object, storyOf: (world: string) => object, on: { truces?: boolean, wars?: boolean }, date?: string, now?: number }} ctx
 * @returns {{ added: object[], pairs: string[] }} pairs: standingKey of the circle IDs
 */
export function standingFromChanges(store, found, { read, source, storyOf, on, date = '', now = Date.now() }) {
    const added = [];
    const pairs = [];
    for (const f of found || []) {
        const c = f.kind === 'kinChange' ? store.kinChanges.find(x => x.id === f.id) : null;
        const truce = c?.op === 'truce' && on?.truces;
        const war = c?.op === 'conflict' && c.kind === 'war' && on?.wars;
        if (!c?.with || !(truce || war)) continue;
        const circles = storyOf(c.world)?.circles || [];
        const [a, b] = [circleByName(circles, c.circle), circleByName(circles, c.with)];
        if (!a || !b || a === b) continue;
        const size = truce ? 'big' : 'huge';
        const rec = addRecord(store, 'standing', {
            world: c.world, a: a.name, b: b.name, delta: (truce ? 1 : -1) * STANDING_SIZES[size], size, why: c.note || (truce ? 'they made peace' : 'they went to war'), date, by: truce ? 'truce' : 'war', source,
        }, { now });
        noteAdded(read, 'standing', rec.id);
        added.push({ kind: 'standing', id: rec.id, label: standingChangeLine(rec) });
        pairs.push(standingKey(a.id, b.id));
    }
    return { added, pairs };
}

/**
 * Keeps the standing changes a light pass found, each noted on the read, so whatever takes the read back takes them back. Small
 * models get this wrong in the same few ways: a circle that does not exist, a circle with itself, a number for a word, the same
 * pair twice.
 *
 * @param {object} store
 * @param {object[]} list The answer's "standing" list.
 * @param {{ table: object, read: object, source: object, worldOf: (id: string) => string, storyOf: (world: string) => object, date?: string, now?: number }} ctx
 * @param {string[]} [ctx.done] Pairs this message already changed (standingFromChanges), which are not changed twice.
 * @returns {{ added: object[], dropped: object[] }}
 */
export function applyStandingPass(store, list, { table, read, source, worldOf, storyOf, date = '', done = [], now = Date.now() }) {
    const added = [];
    const dropped = [];
    const worlds = [...new Set((table.ids || []).map(worldOf))];
    const seen = new Set(done);
    for (const f of (Array.isArray(list) ? list : []).filter(isObj).slice(0, 6)) {
        const [na, nb] = [str(f.circle, 80), str(f.with ?? f.against, 80)];
        if (!na && !nb) continue;
        const no = (why) => dropped.push({ what: `standing ${na} and ${nb}`, why });
        let found = null;
        for (const w of worlds) {
            const circles = storyOf(w)?.circles || [];
            const [a, b] = [circleByName(circles, na), circleByName(circles, nb)];
            if (a && b) { found = { w, a, b }; break; }
        }
        if (!found) { no('not circles of this world'); continue; }
        if (found.a === found.b) { no('a circle has no standing with itself'); continue; }
        const way = standingWay(f.change);
        if (!way) { no('neither up nor down'); continue; }
        const key = standingKey(found.a.id, found.b.id);
        if (seen.has(key)) { no('that pair again'); continue; }
        if (added.length >= STANDING_PER_READ) { no('too many for one message'); continue; }
        seen.add(key);
        const points = [f.size, f.change].map(v => Math.abs(Number(v))).find(n => n > 0);
        const size = standingSize(f.size) || (points ? sizeOfDelta(points) : 'small');
        const rec = addRecord(store, 'standing', {
            world: found.w, a: found.a.name, b: found.b.name, delta: way * STANDING_SIZES[size], size, why: str(f.why ?? f.about, 200), date, by: 'read', source,
        }, { now });
        noteAdded(read, 'standing', rec.id);
        added.push({ kind: 'standing', id: rec.id, label: standingChangeLine(rec) });
    }
    return { added, dropped };
}

/**
 * Keeps the reputation changes a light pass found, each noted on the read. The same care as applyStandingPass: only people it was
 * given, only circles that exist, one change a pair.
 *
 * @param {object} store
 * @param {object[]} list The answer's "reputation" list.
 * @param {{ table: object, roster: object, read: object, source: object, worldOf: (id: string) => string, storyOf: (world: string) => object, date?: string, now?: number }} ctx
 * @returns {{ added: object[], dropped: object[] }}
 */
export function applyReputationPass(store, list, { table, roster, read, source, worldOf, storyOf, date = '', now = Date.now() }) {
    const added = [];
    const dropped = [];
    const worlds = [...new Set((table.ids || []).map(worldOf))];
    const seen = new Set();
    for (const f of (Array.isArray(list) ? list : []).filter(isObj).slice(0, 6)) {
        const [said, name] = [str(f.who, 80), str(f.circle ?? f.with, 80)];
        if (!said && !name) continue;
        const no = (why) => dropped.push({ what: `reputation of ${said} with ${name}`, why });
        const id = table.real(said);
        const who = id ? roster.nameOf(id) : '';
        if (!who) { no('nobody from the list'); continue; }
        const circle = worlds.map(w => circleByName(storyOf(w)?.circles || [], name)).find(Boolean);
        if (!circle) { no('not a circle of this world'); continue; }
        const way = standingWay(f.change);
        if (!way) { no('neither up nor down'); continue; }
        const key = `${circle.id}|${id}`;
        if (seen.has(key)) { no('that pair again'); continue; }
        if (added.length >= STANDING_PER_READ) { no('too many for one message'); continue; }
        seen.add(key);
        const points = [f.size, f.change].map(v => Math.abs(Number(v))).find(n => n > 0);
        const size = standingSize(f.size) || (points ? sizeOfDelta(points) : 'small');
        const rec = addRecord(store, 'reputation', { who, circle: circle.name, delta: way * STANDING_SIZES[size], size, why: str(f.why ?? f.about, 200), date, by: 'read', source }, { now });
        noteAdded(read, 'reputation', rec.id);
        added.push({ kind: 'reputation', id: rec.id, label: reputationChangeLine(rec) });
    }
    return { added, dropped };
}

export { KIN_OPS };

/* ---- files ----------------------------------------------------------------------------- */

/**
 * One chat's story changes as a file (all worlds, or one). `store`: the chat's store, for how its circles stand and
 * what they think of people; an older WorldKit reads the file and leaves those parts out.
 */
export function storyChangesToFile(changes, { world = null, store = null, now = Date.now() } = {}) {
    const list = (changes || []).filter(c => world === null || fold(c.world) === fold(world))
        .sort((a, b) => (a.story_order || 0) - (b.story_order || 0))
        .map(c => {
            const { world: w, op, who, with: w2, name, circle, kind, role, heat, words, note } = normalizeKinChange(c);
            return { world: w, op, who, with: w2, name, circle, kind, role, heat, words, note };
        });
    return { format: STORY_FILE_FORMAT, version: STORY_FILE_VERSION, exported: now, world: world ?? '', changes: list, standing: standingChangesToFile(store), reputation: reputationChangesToFile(store) };
}

/**
 * Brings a story-changes file into a chat. With `world`, every change goes into that world
 * (worlds can be named differently between installs). A change already here is skipped.
 * @returns {{ ok: boolean, reason?: string, added: number, skipped: number }}
 */
export function storyChangesFromFile(store, data, { world = null, now = Date.now() } = {}) {
    if (!isObj(data) || data.format !== STORY_FILE_FORMAT) return { ok: false, reason: 'That is not a WorldKit story-changes file.', added: 0, skipped: 0 };
    if (Number(data.version) > STORY_FILE_VERSION) return { ok: false, reason: 'That file was made by a newer WorldKit. Update WorldKit first.', added: 0, skipped: 0 };
    let added = 0;
    let skipped = 0;
    const same = (a, b) => ['world', 'op', 'who', 'with', 'name', 'circle', 'kind', 'role', 'heat'].every(f => fold(a[f]) === fold(b[f]));
    for (const raw of Array.isArray(data.changes) ? data.changes : []) {
        if (!isObj(raw)) continue;
        const c = normalizeKinChange({ ...raw, id: '', world: world ?? raw.world, source: { type: 'import' } }, now);
        if (store.kinChanges.some(x => same(x, c))) { skipped++; continue; }
        addRecord(store, 'kinChange', c, { now });
        added++;
    }
    const stood = standingChangesFromFile(store, data.standing);
    for (const x of stood.add) addRecord(store, 'standing', { ...x, world: world ?? '', source: { type: 'import' } }, { now });
    if (stood.base.length) store.standingBase = [...(store.standingBase || []), ...stood.base];
    const thought = reputationChangesFromFile(store, data.reputation);
    for (const x of thought.add) addRecord(store, 'reputation', { ...x, by: 'import', source: { type: 'import' } }, { now });
    if (thought.base.length) store.reputationBase = [...(store.reputationBase || []), ...thought.base];
    added += stood.add.length + stood.base.length + thought.add.length + thought.base.length;
    skipped += stood.skipped + thought.skipped;
    return { ok: true, added, skipped };
}

/* ---- secrets --------------------------------------------------------------------------- */

const KIN_SOURCE = 'kin';

/** The roster ID of a person of the world, or ''. */
export function rosterIdOf(world, key, roster, nameOf) {
    const p = personOf(world, key);
    if (!p) return '';
    if (p.id && roster.has(p.id)) return p.id;
    return roster.idOf(nameOf(key)) || '';
}

/** What a parent link says, from the child's side: "Flayn is Seteth's daughter." */
function parentSentence(world, l, nameOf) {
    const child = personOf(world, l.child);
    const word = kinWord({ rel: 'child', kind: l.kind }, child?.words || 'n');
    return `${nameOf(l.child)} is ${nameOf(l.parent)}'s ${word}.`;
}

function partnerSentence(l, nameOf) {
    const [a, b] = [nameOf(l.a), nameOf(l.b)];
    return {
        spouse: `${a} and ${b} are married.`, partner: `${a} and ${b} are partners.`, engaged: `${a} and ${b} are engaged.`,
        ex: `${a} and ${b} were together once.`, widowed: `${a} and ${b} were married.`,
    }[l.kind] || `${a} and ${b} are partners.`;
}

/**
 * Keeps secret links, secret circles, secret memberships and cover stories in step with this
 * chat's store, for the people of this chat's cast. What a world no longer holds is taken out.
 *
 * @param {object} store
 * @param {{ name: string, world: object, nameOf: (key: string) => string }[]} worlds This chat's story of each world.
 * @param {object} roster
 * @param {{ cast: Set<string>, now?: number }} opts cast: roster IDs whose rows are kept (the player's included or not).
 * @returns {{ added: number, removed: number, updated: number }} updated: beliefs that took a cover story's new words.
 */
export function syncKinSecrets(store, worlds, roster, { cast, now = Date.now() } = {}) {
    const inCast = (id) => Boolean(id) && (!cast || cast.has(id)) && !isPlayerId(id);
    const wanted = new Map();
    const want = (key, spec) => { if (spec.owners.length) wanted.set(key, spec); };

    for (const { name, world, nameOf } of worlds || []) {
        const rid = (k) => rosterIdOf(world, k, roster, nameOf);
        const link = (l, kind, sentence, ends) => {
            if (!l.secret.on) return;
            const knowing = [...new Set(l.secret.knownBy.map(rid).filter(inCast))];
            let owners = ends.map(rid).filter(id => knowing.includes(id));
            if (!owners.length) owners = knowing;
            const key = `kin:${kind}:${name}:${l.id}`;
            want(key, { summary: sentence, owners, knowers: knowing.filter(id => !owners.includes(id)) });
            if (l.secret.cover && owners.length) {
                const believers = [...(cast || [])].filter(id => inCast(id) && !knowing.includes(id));
                wanted.set(`kin:cover:${name}:${l.id}`, { claim: true, summary: l.secret.cover, by: owners[0], about: key, believers, owners: [] });
            }
        };
        // Someone unknown is only a place in the tree: no secret about them reaches the story.
        const known = (...keys) => !keys.some(k => personOf(world, k)?.unknown);
        for (const l of world.parents) if (known(l.parent, l.child)) link(l, 'p', parentSentence(world, l, nameOf), [l.parent, l.child]);
        for (const l of world.partners) if (known(l.a, l.b)) link(l, 'r', partnerSentence(l, nameOf), [l.a, l.b]);
        // A secret on everything between two people (stepsiblings who do not know it).
        for (const x of world.pairSecrets || []) {
            if (!known(x.a, x.b)) continue;
            const { r } = pairTruth(world, x);
            const line = r ? kinSentence(world, x.a, r, nameOf) : '';
            const sentence = line || (nameOf(x.a) && nameOf(x.b) ? `${nameOf(x.a)} and ${nameOf(x.b)} are family.` : '');
            if (!sentence) continue;
            link({ id: x.id, secret: { on: true, knownBy: x.knownBy, cover: x.cover } }, 's', sentence, [x.a, x.b]);
        }
        for (const c of world.circles) {
            if (c.secret) {
                const all = membersOf(world.circles, c.id).filter(m => countsIn(world.circles, c.id, m.key));
                const names = all.map(m => nameOf(m.key)).filter(Boolean);
                const what = c.about ? ` What it is: ${c.about.replace(/[.!?]*$/, m => m || '.')}` : c.kind ? ` It is ${/^[aeiou]/i.test(c.kind) ? 'an' : 'a'} ${c.kind}.` : '';
                const owners = [...new Set(all.map(m => rid(m.key)).filter(inCast))];
                if (names.length) want(`kin:c:${name}:${c.id}`, { summary: `${listNames(names)} ${names.length > 1 ? 'are members' : 'is a member'} of ${c.name}, which is kept secret.${what}`, owners, knowers: [] });
            }
            for (const m of c.members) {
                if (!m.secret || c.secret || isFormer(m.role)) continue;
                const who = rid(m.key);
                // The player keeps no knowledge of their own here: their secret place is kept by the leaders who know of it.
                const player = isPlayerId((roster.canon || ((id) => id))(who));
                if (!inCast(who) && !player) continue;
                const leaders = c.members.filter(x => isLead(x.role) && !x.secret && x.key !== m.key).map(x => rid(x.key)).filter(inCast);
                want(`kin:m:${name}:${c.id}:${m.key}`, { summary: `${nameOf(m.key)} is secretly ${m.role && fold(m.role) !== 'member' ? `the ${m.role}` : 'a member'} of ${c.name}.`, owners: inCast(who) ? [who] : leaders, knowers: inCast(who) ? leaders : [] });
            }
        }
    }

    let added = 0;
    let removed = 0;
    let updated = 0;
    // Someone this was taken from by hand is left out from then on (dropKinKnowledge), and a secret deleted by hand is not written again (dropKinEvent).
    const off = new Set(store.kinOff || []);
    for (const key of [...wanted.keys()]) if (off.has(`${key}|*`)) wanted.delete(key);
    const kept = (key, id) => !off.has(`${key}|${id}`);
    const mine = (r) => r.source?.type === KIN_SOURCE;
    const rowsOf = (e) => store.knowledge.filter(k => k.event_id === e.id && mine(k));
    const ids = new Map();

    // Secrets first, so a cover story can point at its secret.
    const order = [...wanted.entries()].sort((a, b) => Number(Boolean(a[1].claim)) - Number(Boolean(b[1].claim)));
    // What the story itself put on a family secret (someone learned it, a memory points at it, a
    // row made by hand) is not ours to throw away when the secret stops being written for now (its
    // keeper left the cast, trees were switched off). Such an event stays with only our rows taken
    // off, and is picked up again by its key when it is wanted.
    const heldByStory = (e) => store.knowledge.some(k => k.event_id === e.id && !mine(k))
        || [...store.memories, ...store.moments].some(r => r.event_id === e.id);
    for (const e of [...store.events.filter(mine)]) {
        if (wanted.has(e.source.key)) continue;
        if (heldByStory(e)) {
            const before = store.knowledge.length;
            store.knowledge = store.knowledge.filter(k => !(k.event_id === e.id && mine(k)));
            if (store.knowledge.length !== before) removed++;
            continue;
        }
        removeRecord(store, 'event', e.id);
        removed++;
    }
    for (const [key, w] of order) {
        let e = store.events.find(x => mine(x) && x.source.key === key);
        const before = e?.summary;
        const about = w.claim ? ids.get(w.about) : null;
        if (w.claim && !about) { if (e) { removeRecord(store, 'event', e.id); removed++; } continue; }
        // Someone who found out the truth in the story no longer believes the cover.
        const learned = (id) => about && store.knowledge.some(k => k.holder === id && k.event_id === about.id && k.status === 'current' && !mine(k) && k.awareness === 'full' && !k.believed_version);
        const believers = w.claim ? w.believers.filter(id => id !== w.by && !learned(id) && kept(key, id)) : [];
        const fields = w.claim
            ? { kind: 'claim', summary: w.summary, by: w.by, participants: [w.by, ...believers], truth: 'false', about: about.id, secret: null }
            : { kind: 'background', summary: w.summary, participants: w.owners, secret: { owners: w.owners }, truth: 'true' };
        if (!e) {
            e = addRecord(store, 'event', { ...fields, source: { type: KIN_SOURCE, key } }, { now });
            added++;
        } else {
            // What was changed by hand stays as it was written (editKinByHand); the rest follows the tree.
            const own = new Set(e.hand || []);
            const put = { summary: fields.summary, participants: fields.participants, secret: fields.secret, by: fields.by ?? e.by };
            for (const f of Object.keys(put)) if (!own.has(f)) e[f] = put[f];
            e.about = fields.about ?? e.about;
        }
        ids.set(key, e);
        const holders = w.claim ? believers : w.knowers.filter(id => kept(key, id));
        for (const k of rowsOf(e)) if (!holders.includes(k.holder)) { removeRecord(store, 'knowledge', k.id); removed++; }
        // A cover story that was reworded, or is told by someone else now, is what they believe from here on.
        // A belief that was changed by hand (its change date is newer) keeps its words.
        if (w.claim) for (const k of rowsOf(e)) {
            if (k.believed_version !== before && k.updated_at !== k.created_at) continue;
            if (k.believed_version === w.summary && k.source_char === w.by) continue;
            Object.assign(k, { believed_version: w.summary, source_char: w.by });
            updated++;
        }
        for (const id of holders) {
            if (store.knowledge.some(k => k.holder === id && k.event_id === e.id)) continue;
            addRecord(store, 'knowledge', w.claim
                ? { holder: id, event_id: e.id, awareness: 'full', method: 'told', source_char: w.by, confidence: 80, believed_version: w.summary, source: { type: KIN_SOURCE, key } }
                : { holder: id, event_id: e.id, awareness: 'full', method: 'background', confidence: 100, source: { type: KIN_SOURCE, key } }, { now });
            added++;
        }
    }
    return { added, removed, updated };
}

/**
 * Changes a family tree secret or cover story by hand. It stays the tree's, so its next sync finds it and adds no second copy beside it
 * (Jessica, Dec 31); the fields changed are noted, and the sync leaves those as written. Returns the event, or null.
 * @param {object} store
 * @param {string} id the event's ID
 * @param {object} patch what the form gave
 * @param {(store: object, kind: string, id: string, patch: object) => object} edit editRecord, as the store's own edit
 */
export function editKinByHand(store, id, patch, edit) {
    const e = store.events.find(x => x.id === id);
    if (!e || e.source?.type !== KIN_SOURCE || !e.source.key) return null;
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    const owners = (x) => [...(x?.owners || [])].sort();
    const changed = Object.keys(patch).filter(f => (f === 'secret' ? !same(owners(e.secret), owners(patch.secret)) : f === 'participants' ? !same([...(e.participants || [])].sort(), [...(patch.participants || [])].sort()) : !same(e[f], patch[f])));
    const hand = [...new Set([...(e.hand || []), ...changed])];
    // The tree's source and key stay: without them the sync would not know it, and would write the secret again.
    return edit(store, 'event', id, { ...patch, source: e.source, hand });
}

/**
 * Deletes a family tree secret or cover story in this chat, for good: its next sync does not write it again, and a cover story of a
 * secret deleted goes with it (Jessica, Jan 1: delete secrets from a character's page). The tree itself keeps the link.
 * Returns whether the event was one of the family tree's.
 * @param {object} store
 * @param {string} id the event's ID
 */
export function dropKinEvent(store, id) {
    const e = store.events.find(x => x.id === id);
    if (!e || e.source?.type !== KIN_SOURCE || !e.source.key) return false;
    store.kinOff = [...new Set([...(store.kinOff || []), `${e.source.key}|*`])];
    const covers = store.events.filter(x => x.source?.type === KIN_SOURCE && x.about === e.id);
    removeRecord(store, 'event', e.id);
    for (const x of covers) removeRecord(store, 'event', x.id);
    return true;
}

/**
 * Takes a family tree secret or cover story from one person by hand, for good: the next sync leaves them out, where it would
 * give it back to everyone in the cast who is not in on the secret (Jessica, Dec 31: Grimmjow was told Isshin's cover story).
 * Returns whether the row was one of the family tree's.
 * @param {object} store
 * @param {string} id the knowledge row's ID
 */
export function dropKinKnowledge(store, id) {
    const k = store.knowledge.find(x => x.id === id);
    if (!k || k.source?.type !== KIN_SOURCE || !k.source.key) return false;
    store.kinOff = [...new Set([...(store.kinOff || []), `${k.source.key}|${k.holder}`])];
    const ev = store.events.find(e => e.id === k.event_id);
    // A cover story is told to its believers: they stand in it as people it was said to.
    if (ev?.kind === 'claim' && ev.source?.type === KIN_SOURCE) ev.participants = ev.participants.filter(p => p !== k.holder);
    removeRecord(store, 'knowledge', id);
    return true;
}
