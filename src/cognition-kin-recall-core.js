/**
 * WorldKit Cognition: which family and circle facts go to the story model, and when (fork).
 *
 * The story model gets short sentences with names, one fact each, in the person's own section
 * of the Cognition block, under "Family:" and "Circles:". A circle several people here are in goes
 * once, at the top of the block, with who is in it, their roles and what it is (sharedCircles). Never a tree, arrows or IDs. A fact
 * goes in when the scene or the recall search makes it matter, in this order:
 *
 *   1. In the scene: a family link between two people who are both there, or a circle two or more of them are in.
 *   2. Named lately: a relative, a circle or a circle's alias named in the last messages (or the
 *      kin word, so "Where is your mother?" brings in the mother).
 *   3. Found by meaning: each fact is a small record in the Cognition vector collection, found
 *      like a memory with the same threshold.
 *   4. Asked for by the agent: the recall agent (planned) gets the scene's close family and
 *      circle names (kinNamesForAgent) and its searches go through rule 3.
 *
 * Only public facts go here; secrets go under Secrets through syncKinSecrets. The one exception is a secret
 * circle whose members are here together: sharedCircles gives it as a line marked secret, naming who keeps it.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { familyLines, personOf, kinWord, personKey } from './cognition-kin-core.js';
import { standingLinesFor } from './cognition-standing-core.js';
import { reputationLinesFor } from './cognition-reputation-core.js';
import { conflictLinesFor, conflictNoteLines } from './cognition-conflicts-core.js';
import { circlesOf, membershipSentence, sharedCircleLine, isFormer, pathOf, membersOf, insideOf } from './cognition-circles-core.js';
import { isPlayerId } from './cognition-store-core.js';

const fold = (s) => String(s ?? '').trim().toLowerCase();
const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const said = (text, word) => {
    const w = fold(word);
    if (!w || w.length < 2) return false;
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(w)}($|[^\\p{L}\\p{N}])`, 'iu').test(text);
};

/** The key a roster ID has in a world, or ''. */
export function keyInWorld(world, id, roster, keyOf) {
    if (!id) return '';
    if (personOf(world, personKey(id))) return personKey(id);
    const byName = keyOf(roster.nameOf(id));
    return byName && personOf(world, byName) ? byName : '';
}

/** The vector record ID of one fact. */
export const factId = (world, holder, what) => `kinfact:${world}:${holder}:${what}`;

/** The vector record ID of one circle's own note (what it is and who is in it). */
export const circleNoteId = (world, circleId) => `kinfact:${world}:circle:${circleId}`;

/** Names listed in a circle's note; the rest are counted. */
const NOTE_NAMES = 30;

const listWords = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/**
 * One circle's note for the vector collection and the recall agent: what it is, where it sits,
 * what it is about and who is in it, public facts only. '' for a secret circle, or one inside a
 * secret circle, since the note is for anyone to find.
 */
export function circleNoteText(world, circleId, nameOf) {
    const circles = world.circles || [];
    const circle = circles.find(c => c.id === circleId);
    if (!circle || circle.secret) return '';
    const path = pathOf(circles, circle.id);
    if (path.some(c => c.secret)) return '';
    const a = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');
    let what = circle.name;
    if (circle.kind) what += ` is ${a(circle.kind)} ${circle.kind}`;
    else what += ' is a circle';
    if (path.length) what += ` inside ${path.map(c => c.name).join(', inside ')}`;
    const parts = [`${what}.`];
    if (circle.about) parts.push(circle.about.replace(/[.!?]*$/, '.'));
    if (circle.aliases?.length) parts.push(`It is also called ${listWords(circle.aliases)}.`);
    const people = membersOf(circles, circle.id, { viewer: null });
    const now = people.filter(m => !isFormer(m.role));
    const named = now.slice(0, NOTE_NAMES).map(m => {
        const n = nameOf(m.key);
        if (!n) return '';
        if (m.via) return `${n} (through ${m.via})`;
        const bits = [m.role && !/^member$/i.test(m.role) ? m.role : '', m.rank ? `rank ${m.rank}` : ''].filter(Boolean);
        return bits.length ? `${n} (${bits.join(', ')})` : n;
    }).filter(Boolean);
    if (named.length) {
        const more = now.length - named.length;
        const ranked = circle.ranked && now.some(m => m.rank);
        parts.push(`${ranked ? 'Its members, highest rank first (1 is the highest)' : 'Its members'}: ${named.join(', ')}${more > 0 ? `, and ${more} more` : ''}.`);
    } else {
        parts.push('It has no members listed.');
    }
    const former = people.filter(m => isFormer(m.role)).map(m => nameOf(m.key)).filter(Boolean).slice(0, 10);
    if (former.length) parts.push(`Former members: ${former.join(', ')}.`);
    const inside = insideOf(circles, circle.id).filter(c => c.parentId === circle.id && !c.secret).map(c => c.name);
    if (inside.length) parts.push(`Circles inside it: ${inside.join(', ')}.`);
    parts.push(...conflictNoteLines(world, circle.id));
    return parts.join(' ');
}

/** Other members of a circle to name in a line, public and current, without those in `but`. */
function othersIn(world, circleId, but, nameOf, most = 5) {
    const now = membersOf(world.circles, circleId, { viewer: null }).filter(m => !but.has(m.key) && !isFormer(m.role));
    const names = now.slice(0, most).map(m => nameOf(m.key)).filter(Boolean);
    if (!names.length) return '';
    const more = now.length - names.length;
    return ` Others in it: ${names.join(', ')}${more > 0 ? `, and ${more} more` : ''}.`;
}

/**
 * Every public fact of a world, one per person and relative or circle, for the vector collection.
 * Only people with a card (or the persona, by name) hold facts: a name-only person has no section.
 * @returns {{ id: string, holder: string, text: string, label: string }[]}
 */
export function kinFactRecords(worldName, world, nameOf, { family = true, circles = true } = {}) {
    const out = [];
    for (const p of world.people) {
        if (!p.id) continue;
        if (family) {
            for (const f of familyLines(world, p.key, nameOf)) {
                out.push({ id: factId(worldName, p.key, f.key), holder: p.key, text: f.line, label: `${nameOf(p.key)}: ${f.line}` });
            }
        }
        if (circles) {
            for (const entry of circlesOf(world.circles, p.key, { viewer: null })) {
                const line = membershipSentence(nameOf(p.key), entry);
                const about = entry.circle.about ? ` ${entry.circle.name}: ${entry.circle.about}` : '';
                out.push({ id: factId(worldName, p.key, `circle:${entry.circle.id}`), holder: p.key, text: `${line}${about}`, label: `${nameOf(p.key)}: ${line}` });
            }
        }
    }
    if (circles) {
        for (const c of world.circles || []) {
            const text = circleNoteText(world, c.id, nameOf);
            if (text) out.push({ id: circleNoteId(worldName, c.id), holder: '', text, label: `Circle: ${c.name}` });
        }
    }
    return out;
}

/** Most shared circles written out for a scene, and how many of them say what they are about. */
export const SHARED_MOST = 6;
export const SHARED_FULL = 3;

/** Whole sentences of a circle's "about" that fit in `max` characters; '' when not even the first does. */
function aboutWithin(about, max) {
    if (about.length <= max) return about;
    const cut = about.slice(0, max + 1);
    const end = Math.max(...['. ', '! ', '? '].map(x => cut.lastIndexOf(x)));
    return end > 0 ? about.slice(0, end + 1) : '';
}

/**
 * The circles two or more people of the scene are in, each once for the whole scene, those most of them share first.
 *
 * A public circle counts its public, current members. A secret circle counts only people who are there (not in `named`)
 * and whose place in it all the others may know, and its line says who keeps it. When the same people share a circle and
 * one inside it, only the inner one is written: its line says what it sits inside.
 *
 * @param {object} opts The scene's part of kinBlockLines' own, and:
 *   named: people of `scene` who were only named, not heard lately. voices: only circles one of these is in (a request that
 *   speaks for them), or null. secrets: false leaves secret circles out. full: how many circles say what they are about.
 * @returns {{ world: string, circleId: string, ids: string[], keys: Set<string>, secret: boolean, line: string }[]}
 */
export function sharedCircles({
    worlds, worldOf, roster, scene = [], recentText = '', similarity = null, threshold = 0.25, named = [], voices = null, secrets = true,
    most = SHARED_MOST, full = SHARED_FULL, aboutMax = Infinity,
}) {
    const text = String(recentText || '');
    const away = new Set(named);
    const found = [];
    for (const name of new Set(scene.filter(id => !isPlayerId(id)).map(worldOf))) {
        const rec = worlds.get(name);
        if (!rec?.world.circles?.length) continue;
        const { circles } = rec.world;
        // One person may be here twice, as a card and as the player: each counts once.
        const here = new Map();
        for (const id of scene) {
            const key = roster.has(id) ? keyInWorld(rec.world, id, roster, rec.keyOf) : '';
            if (key && !here.has(key)) here.set(key, id);
        }
        if (here.size < 2) continue;
        const mine = [];
        for (const circle of circles) {
            if (circle.secret && !secrets) continue;
            let who = membersOf(circles, circle.id, circle.secret ? {} : { viewer: null })
                .filter(m => here.has(m.key) && !isFormer(m.role) && !(circle.secret && away.has(here.get(m.key))));
            if (circle.secret) {
                const seen = who.map(v => new Set(membersOf(circles, circle.id, { viewer: v.key }).map(m => m.key)));
                who = who.filter(m => seen.every(s => s.has(m.key)));
            }
            if (who.length < 2 || (voices && !who.some(m => voices.includes(here.get(m.key))))) continue;
            mine.push({ circle, who, keys: new Set(who.map(m => m.key)) });
        }
        const same = (a, b) => a.keys.size === b.keys.size && [...a.keys].every(k => b.keys.has(k));
        for (const x of mine) {
            const inner = insideOf(circles, x.circle.id);
            // A secret inner circle does not stand in for the open one around it: others may know of that.
            if (mine.some(y => inner.includes(y.circle) && y.circle.secret === x.circle.secret && same(x, y))) continue;
            const { circle } = x;
            const note = similarity ? similarity.get(circleNoteId(name, circle.id)) || 0 : 0;
            const talked = [circle.name, ...circle.aliases].some(n => said(text, n)) || note >= threshold;
            found.push({ ...x, name, rec, talked, note, depth: pathOf(circles, circle.id).length, size: membersOf(circles, circle.id).length });
        }
    }
    found.sort((a, b) => Number(b.talked) - Number(a.talked) || b.who.length - a.who.length || b.depth - a.depth || a.size - b.size);
    return found.slice(0, Math.max(0, most)).map(({ circle, who, keys, name, rec, note }, i) => {
        const { world, nameOf, keyOf } = rec;
        const idOf = new Map();
        for (const id of scene) { const k = keyInWorld(world, id, roster, keyOf); if (keys.has(k) && !idOf.has(k)) idOf.set(k, id); }
        const people = who.map(m => ({ name: roster.nameOf(idOf.get(m.key)) || nameOf(m.key), role: m.role, via: m.via, rank: m.rank }));
        const path = pathOf(world.circles, circle.id).filter(c => circle.secret || !c.secret);
        let line = sharedCircleLine(circle, people, { path, about: i < full ? aboutWithin(circle.about, aboutMax) : '' });
        if (circle.secret) line = `Secret: ${line} Kept by ${listWords(people.map(p => p.name))}, who can speak of it when no one else can hear.`;
        else if (note >= threshold) line += othersIn(world, circle.id, keys, nameOf);
        return { world: name, circleId: circle.id, ids: [...idOf.values()], keys, secret: circle.secret, line };
    });
}

/**
 * The Family and Circles lines of each person in the scene.
 *
 * @param {{ worlds: Map<string, { world: object, nameOf: Function, keyOf: Function }>, worldOf: (id: string) => string,
 *           roster: object, scene: string[], recentText?: string, similarity?: Map<string, number>|null,
 *           threshold?: number, most?: number, family?: boolean, circles?: boolean, secrets?: boolean }} opts
 *   A world's `standings` (standingsOf) adds how its circles stand with each other: said once, by the first person it is about,
 *   except a secret circle's, which stays with each of its members. secrets false leaves out what only members know: for one
 *   answer that speaks for several people.
 *   shared: what sharedCircles gave for this scene. Someone named in one of those lines gets no line of their own about that circle.
 *   Its `reputations` (reputationsOf, keyed by roster ID) add what circles think of people, picked and said the same way.
 * @returns {Map<string, { family: string[], circles: string[] }>} By roster ID.
 */
export function kinBlockLines({
    worlds, worldOf, roster, scene = [], recentText = '', similarity = null, threshold = 0.25, most = 4, family = true, circles = true, secrets = true, shared: together = [],
}) {
    const out = new Map();
    if (!most || (!family && !circles)) return out;
    const text = String(recentText || '');
    const told = new Set();
    // A relative named lately, by name or by what they are to someone here ("your mother"), is
    // named for everyone in the scene who is related to them.
    const named = new Map();
    if (family) {
        for (const id of scene) {
            const rec = !isPlayerId(id) && worlds.get(worldOf(id));
            if (!rec) continue;
            const me = keyInWorld(rec.world, id, roster, rec.keyOf);
            if (!me) continue;
            const set = named.get(worldOf(id)) || new Set();
            for (const f of familyLines(rec.world, me, rec.nameOf)) {
                // Any form of the word counts: the story may say "mother" of someone the tree calls a parent.
                const words = new Set(['m', 'f', 'n'].map(w => kinWord(f, w)).filter(Boolean));
                if (said(text, rec.nameOf(f.key)) || [...words].some(w => said(text, w))) set.add(f.key);
            }
            named.set(worldOf(id), set);
        }
    }
    for (const id of scene) {
        if (isPlayerId(id) || !roster.has(id)) continue;
        const name = worldOf(id);
        const rec = worlds.get(name);
        if (!rec) continue;
        const { world, nameOf, keyOf } = rec;
        const me = keyInWorld(world, id, roster, keyOf);
        if (!me) continue;
        const here = new Set(scene.map(x => keyInWorld(world, x, roster, keyOf)).filter(Boolean));
        here.delete(me);
        const sim = (what) => (similarity ? similarity.get(factId(name, me, what)) || 0 : 0);
        const noteSim = (circleId) => (similarity ? similarity.get(circleNoteId(name, circleId)) || 0 : 0);
        const rows = [];
        if (family) {
            for (const f of familyLines(world, me, nameOf)) {
                const s = sim(f.key);
                const score = here.has(f.key) ? 3 : named.get(name)?.has(f.key) ? 2 : s >= threshold ? 1 + s : 0;
                if (score) rows.push({ part: 'family', line: f.line, score });
            }
        }
        if (circles) {
            const shared = new Set();
            for (const entry of circlesOf(world.circles, me, { viewer: null })) {
                if (together.some(x => x.world === name && x.circleId === entry.circle.id && x.keys.has(me))) continue;
                const names = [entry.circle, ...entry.path].flatMap(c => [c.name, ...c.aliases]);
                const named = names.some(n => said(text, n));
                // A circle's own note found by meaning counts for everyone in it, also through a circle inside it.
                const note = [entry.circle, ...entry.path].reduce((m, c) => Math.max(m, noteSim(c.id)), 0);
                const s = Math.max(sim(`circle:${entry.circle.id}`), note);
                const score = named ? 2 : s >= threshold ? 1 + s : 0;
                if (!score) continue;
                const current = !isFormer(entry.role);
                let line = membershipSentence(nameOf(me), entry);
                if ((named || note >= threshold) && entry.circle.about && current) line += ` ${entry.circle.name}: ${entry.circle.about.replace(/[.!?]*$/, '.')}`;
                if (note >= threshold && current && !entry.circle.secret && !entry.secret) line += othersIn(world, entry.circle.id, new Set([me]), nameOf);
                rows.push({ part: 'circles', line, score });
            }
            // Conflicts between circles, or with everyone outside one (cognition-conflicts-core.js).
            const sceneKeys = scene.filter(x => x !== id).map(x => keyInWorld(world, x, roster, keyOf) || null);
            for (const c of conflictLinesFor(world, { me, sceneKeys, said: (n) => said(text, n) })) {
                if (!secrets && world.conflicts.find(x => x.id === c.id)?.secret) continue;
                if (!shared.has(c.line)) { shared.add(c.line); rows.push({ part: 'circles', line: c.line, score: c.score }); }
            }
            const sceneWho = scene.filter(x => x !== id);
            for (const x of [...standingLinesFor(world, rec.standings, { me, sceneKeys, said: (n) => said(text, n) }),
                ...reputationLinesFor(world, rec.reputations, { me, meWho: id, sceneKeys, sceneWho, said: (n) => said(text, n) })]) {
                if (x.secret ? secrets : !told.has(x.line)) rows.push({ part: 'circles', line: x.line, score: x.score, once: !x.secret });
            }
        }
        rows.sort((a, b) => b.score - a.score);
        const kept = rows.slice(0, most);
        for (const r of kept) if (r.once) told.add(r.line);
        if (!kept.length) continue;
        out.set(id, { family: kept.filter(r => r.part === 'family').map(r => r.line), circles: kept.filter(r => r.part === 'circles').map(r => r.line) });
    }
    return out;
}

/**
 * The names the recall agent can search for, for the people in the scene: their close family
 * (parents, children, partners, siblings) and their circles, public facts only.
 */
export function kinNamesForAgent({ worlds, worldOf, roster, scene = [] }) {
    const names = new Set();
    for (const id of scene) {
        if (isPlayerId(id)) continue;
        const rec = worlds.get(worldOf(id));
        if (!rec) continue;
        const me = keyInWorld(rec.world, id, roster, rec.keyOf);
        if (!me) continue;
        for (const f of familyLines(rec.world, me, rec.nameOf)) {
            if (['parent', 'child', 'partner', 'sibling', 'half'].includes(f.rel)) names.add(rec.nameOf(f.key));
        }
        for (const e of circlesOf(rec.world.circles, me, { viewer: null })) {
            names.add(e.circle.name);
            for (const c of pathOf(rec.world.circles, e.circle.id)) names.add(c.name);
        }
    }
    return [...names].filter(Boolean);
}
