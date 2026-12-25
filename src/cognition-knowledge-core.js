/**
 * WorldKit Cognition: who knows what (fork).
 *
 * A knowledge row is one character's relation to one event. Lists are positive only: a character
 * with no current row for an event does not know it, whoever else does. This file turns rows into
 * the lines each person's section of the block carries, keeps secrets inside the sections of the
 * people who hold them, and feeds hidden identities in as secrets with their own list of who knows.
 *
 * Permissions are a filter, never a weight: a person's section only ever reads that person's own
 * rows, and a secret whose keepers are not in the scene is left out altogether.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { str, TEXT, addRecord, removeRecord, isPlayerId } from './cognition-store-core.js';
import { linkedCard, whoKnows, normalizeLink } from './identity-core.js';

/** How much each awareness knows, so the strongest current row for an event is the one used. */
export const AWARE_RANK = Object.freeze({ full: 3, partial: 2, suspicion: 1, rumor: 0 });

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const dot = (s) => { const t = clean(s); return !t || /[.!?…"”]$/.test(t) ? t : `${t}.`; };
const listNames = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** Names once each, in order, leaving out empty ones and any in `skip`. */
export const uniqueNames = (names, skip = []) => {
    const out = [];
    const seen = new Set(skip.map(n => clean(n).toLowerCase()));
    for (const n of names) {
        const k = clean(n).toLowerCase();
        if (!k || seen.has(k)) continue;
        seen.add(k);
        out.push(clean(n));
    }
    return out;
};

/** Words that say how much was seen, never what: "full", "all", "the fight". */
const EMPTY_PART_WORDS = new Set(['the', 'and', 'of', 'a', 'an', 'it', 'its', 'this', 'that', 'these', 'those', 'was', 'were', 'is', 'all', 'full',
    'fully', 'whole', 'part', 'partial', 'partly', 'some', 'most', 'everything', 'anything', 'nothing', 'none', 'yes', 'no', 'event', 'scene',
    'saw', 'seen', 'heard', 'with', 'group', 'others', 'everyone', 'what', 'happened', 'there', 'thing', 'things', 'rest', 'end', 'start', 'beginning', 'fight', 'talk',
    'conversation', 'moment', 'aftermath', 'only', 'just', 'interaction', 'interactions', 'exchange', 'encounter', 'situation', 'incident', 'events', 'whole', 'entire', 'parts', 'bits', 'some']);

/**
 * The part of an event a witness saw, worth keeping, or '' when it says nothing (a reader once
 * wrote "full", "all" or "the fight" there). The holder's own name in front, which reading put
 * there, is taken off: the line names them already.
 */
export function usefulPart(part, name = '') {
    let t = clean(part);
    const n = clean(name);
    if (n && t.toLowerCase().startsWith(`${n.toLowerCase()} `)) t = t.slice(n.length + 1);
    const content = t.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(w => w.length > 2 && !EMPTY_PART_WORDS.has(w));
    return content.length >= 1 ? t.replace(/[.!?]+$/, '') : '';
}

/** The current rows of one holder, strongest per event. */
export function currentKnowledge(store, holder) {
    const best = new Map();
    for (const k of store.knowledge) {
        if (k.holder !== holder || k.status !== 'current' || !k.event_id) continue;
        const had = best.get(k.event_id);
        if (!had || AWARE_RANK[k.awareness] > AWARE_RANK[had.awareness]
            || (AWARE_RANK[k.awareness] === AWARE_RANK[had.awareness] && k.story_order > had.story_order)) best.set(k.event_id, k);
    }
    return [...best.values()];
}

/**
 * Whether someone knows all of an event: they keep it, took part in it, saw all of it, or hold a
 * current row that knows all of it. A part seen, a suspicion or a rumor is not knowing it, so a
 * secret is still kept from them (and the keeper is not told that they suspect).
 */
export function knows(store, holder, event) {
    if (!event || event.unaware?.includes(holder)) return false;
    if (event.secret?.owners?.includes(holder) || event.participants?.includes(holder)) return true;
    if (event.witnesses?.some(w => w.id === holder && !w.part)) return true;
    return store.knowledge.some(k => k.holder === holder && k.event_id === event.id && k.status === 'current' && k.awareness === 'full' && !k.believed_version);
}

/**
 * A claim in words. The summary of a claim is what was said; who said it and to whom are its
 * speaker and its other participants. verb: 'told', 'lied to' or 'tell' (after "heard").
 */
export function claimLine(event, roster, verb = 'told') {
    const by = roster.nameOf(event.by);
    const to = event.participants.filter(id => id !== event.by).map(id => roster.nameOf(id)).filter(Boolean);
    const said = dot(event.summary);
    if (!by) return said;
    if (verb === 'tell') return `${by} say${to.length ? ` to ${listNames(to)}` : ''}: ${said}`;
    return `${by} ${verb}${to.length ? ` ${listNames(to)}` : ''}: ${said}`;
}

/** Whether someone holds a current belief in what a claim said (they heard it and took it in). */
export function believesClaim(store, holder, claim) {
    return store.knowledge.some(k => k.holder === holder && k.event_id === claim.id && k.status === 'current' && k.believed_version);
}

/**
 * One row as a line in the holder's words. A belief is written as the holder holds it, never
 * corrected: the holder's section must not tell the story model that it is wrong.
 */
export function knowledgeLine(k, event, roster) {
    const h = roster.nameOf(k.holder);
    if (!h || !event) return '';
    const teller = k.source_char && k.source_char !== k.holder ? roster.nameOf(k.source_char) : '';
    if (k.believed_version) return teller ? `${h} believes what ${teller} said: ${dot(k.believed_version)}` : `${h} believes: ${dot(k.believed_version)}`;
    if (k.explanation) return dot(k.explanation);
    const what = dot(event.summary);
    if (event.kind === 'claim' && event.truth === 'false' && k.awareness === 'full') {
        return event.by && event.by !== k.holder ? `${h} knows that ${claimLine(event, roster, 'lied to')}` : `${h} knows this is not true: ${what}`;
    }
    if (event.kind === 'claim') return `${h} heard ${claimLine(event, roster, 'tell')}`;
    switch (k.awareness) {
        case 'partial': return `${h} knows only part of it: ${what}`;
        case 'suspicion': return `${h} suspects: ${what}`;
        case 'rumor': return `${h} has heard a rumor: ${what}`;
        default: return `${h} knows: ${what}`;
    }
}

const words = (s) => new Set(clean(s).toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(w => w.length > 3));

/**
 * The lines of one person's section about what they know: their own secrets first (with who in
 * the scene does not know them), then what they know of someone else's secret, then what they
 * know only in part or suspect about people in the scene, then the rest by how much it touches
 * the scene and the last messages. A row that only says the holder was there is left out (the
 * memory of it carries that), and so is a part seen of an event the holder remembers.
 *
 * @param {object} store
 * @param {object} roster
 * @param {string} holder
 * @param {{ scene: string[], recentText?: string, most?: number }} opts
 * @returns {{ secrets: string[], known: string[] }}
 */
export function knowledgeFor(store, roster, holder, { scene = [], recentText = '', most = 4 } = {}) {
    if (!most || isPlayerId(holder)) return { secrets: [], known: [] };
    const here = new Set(scene);
    const events = new Map(store.events.map(e => [e.id, e]));
    const remembered = new Set(store.memories.filter(m => m.holder === holder && m.event_id).map(m => m.event_id));
    const recent = words(recentText);
    const rows = [];

    // Secrets this person keeps, whether or not a knowledge row says so.
    for (const e of store.events) {
        if (!e.secret?.owners?.includes(holder)) continue;
        const others = uniqueNames(e.secret.owners.filter(id => id !== holder).map(id => roster.nameOf(id)), [roster.nameOf(holder)]);
        const from = uniqueNames([...here].filter(id => id !== holder && !e.secret.owners.includes(id) && !knows(store, id, e)).map(id => roster.nameOf(id)), [roster.nameOf(holder), ...others]);
        const who = others.length ? `${roster.nameOf(holder)} and ${listNames(others)} keep` : `${roster.nameOf(holder)} keeps`;
        const line = `${who} this secret${from.length ? ` from ${listNames(from)}` : ''}: ${dot(e.summary)}`;
        rows.push({ kind: 'secret', line, score: 3 + e.story_order / 1e9 });
    }

    // Lies this person told, and which of the listeners here still believe them.
    for (const e of store.events) {
        if (e.kind !== 'claim' || e.truth !== 'false' || e.by !== holder) continue;
        const fooled = [...here].filter(id => id !== holder && believesClaim(store, id, e)).map(id => roster.nameOf(id)).filter(Boolean);
        const line = `${claimLine(e, roster, 'lied to')}${fooled.length ? ` ${listNames(fooled)} ${fooled.length > 1 ? 'believe' : 'believes'} it.` : ''}`;
        rows.push({ kind: 'secret', line, score: 2.5 + e.story_order / 1e9 });
    }

    for (const k of currentKnowledge(store, holder)) {
        const e = events.get(k.event_id);
        if (!e || e.secret?.owners?.includes(holder)) continue;
        if (e.kind === 'claim' && e.by === holder) continue;
        const keepers = e.secret?.owners || [];
        // Someone else's secret goes only while one of its keepers is in the scene.
        if (keepers.length && !keepers.some(id => here.has(id))) continue;
        // A row that only records being there adds nothing to the story; what someone was told,
        // worked out, half saw, believes wrongly or keeps for someone else does.
        const there = k.method === 'participant' || k.method === 'witness';
        const extra = Boolean(keepers.length || k.believed_version);
        if (there && !extra && (k.awareness === 'full' || remembered.has(e.id))) continue;
        let line = knowledgeLine(k, e, roster);
        if (!line) continue;
        if (keepers.length) {
            const names = keepers.map(id => roster.nameOf(id)).filter(Boolean);
            line = `${line} It is a secret ${listNames(names)} ${names.length > 1 ? 'keep' : 'keeps'}.`;
        }
        const touches = [...e.participants, ...e.witnesses.map(w => w.id)].some(id => id !== holder && here.has(id));
        const hit = [...words(e.summary)].some(w => recent.has(w));
        const score = (keepers.length ? 2 : 0) + (extra || !there ? 0.5 : 0) + (touches ? 0.5 : 0) + (hit ? 0.3 : 0) + k.story_order / 1e9;
        rows.push({ kind: keepers.length ? 'secret' : 'known', line, score });
    }
    rows.sort((a, b) => b.score - a.score);
    const kept = rows.slice(0, most);
    return {
        secrets: kept.filter(r => r.kind === 'secret').map(r => r.line),
        known: kept.filter(r => r.kind === 'known').map(r => r.line),
    };
}

/* ---- rows a light pass leaves -------------------------------------------------------- */

/**
 * What an event's people know of it: each participant fully, each witness in part (with what
 * they saw or heard). The player keeps no rows. Returns the rows' raw fields for addRecord.
 */
export function rowsForEvent(event, roster, { date = '' } = {}) {
    const out = [];
    for (const id of event.participants) {
        if (isPlayerId(id) || !roster.has(id)) continue;
        out.push({ holder: id, event_id: event.id, awareness: 'full', method: 'participant', confidence: 100, since: { date } });
    }
    for (const w of event.witnesses) {
        if (isPlayerId(w.id) || !roster.has(w.id) || event.participants.includes(w.id)) continue;
        const name = roster.nameOf(w.id);
        const bare = usefulPart(w.part, name);
        const part = bare ? `${name} ${bare[0].toLowerCase()}${bare.slice(1)}` : '';
        out.push({
            holder: w.id, event_id: event.id, awareness: part ? 'partial' : 'full', method: 'witness', confidence: 90,
            explanation: str(part, TEXT.explanation), since: { date },
        });
    }
    return out;
}

/**
 * The KNOWN EVENTS a light pass may say someone learned about: the latest events (and secrets)
 * the people in the read took part in, saw or keep, as "K1: summary" lines with names.
 *
 * @param {object} store
 * @param {object} roster
 * @param {string[]} ids The people in the read.
 * @returns {{ lines: string[], refs: Map<string, string> }}
 */
export function knownEventsTable(store, roster, ids, limit = 10) {
    const given = new Set(ids || []);
    const touches = (e) => given.has(e.by) || e.participants.some(id => given.has(id)) || e.witnesses.some(w => given.has(w.id)) || e.secret?.owners?.some(id => given.has(id));
    const picked = store.events.filter(e => e.summary && touches(e)).sort((a, b) => b.story_order - a.story_order).slice(0, limit);
    const lines = [];
    const refs = new Map();
    picked.forEach((e, i) => {
        const ref = `K${i + 1}`;
        refs.set(ref, e.id);
        const keepers = (e.secret?.owners || []).map(id => roster.nameOf(id)).filter(Boolean);
        const notes = [];
        if (keepers.length) notes.push(`a secret ${listNames(keepers)} ${keepers.length > 1 ? 'keep' : 'keeps'}`);
        if (e.kind === 'claim') notes.push(e.truth === 'false' ? 'not true' : e.truth === 'unknown' ? 'may not be true' : 'true');
        lines.push(`${ref}: ${e.kind === 'claim' ? claimLine(e, roster) : dot(e.summary)}${notes.length ? ` (${notes.join('; ')})` : ''}`);
    });
    return { lines, refs };
}

/* ---- hidden identities --------------------------------------------------------------- */

const identityKey = (a, b) => `identity:${[a, b].sort().join('|')}`;

/**
 * Keeps one secret per hidden identity: "A and B are the same person", kept by the two, with a
 * row for everyone the identity lists as knowing. Re-run whenever the cards change; what it made
 * before and no longer matches goes, and rows made by hand are left alone.
 *
 * @param {object} store
 * @param {object[]} characters WorldKit characters (with their identity links).
 * @param {object} roster
 * @returns {{ added: number, removed: number }}
 */
export function syncIdentities(store, characters, roster, { now = Date.now() } = {}) {
    let added = 0;
    let removed = 0;
    const wanted = new Map();
    for (const c of characters || []) {
        if (!c?.id || !roster.has(c.id) || !normalizeLink(c.identity)) continue;
        const other = linkedCard(c, characters);
        if (!other?.id || !roster.has(other.id)) continue;
        const key = identityKey(c.id, other.id);
        if (wanted.has(key)) continue;
        const knowers = whoKnows(c, other, characters).map(n => roster.idOf(n)).filter(id => id && id !== c.id && id !== other.id);
        const [a, b] = [c.id, other.id].sort();
        wanted.set(key, { a, b, knowers: [...new Set(knowers)] });
    }
    const mine = (r) => r.source?.type === 'identity';
    for (const e of [...store.events.filter(mine)]) {
        const want = wanted.get(e.source.key);
        if (!want) {
            for (const k of store.knowledge.filter(x => x.event_id === e.id && mine(x))) { removeRecord(store, 'knowledge', k.id); removed++; }
            removeRecord(store, 'event', e.id);
            removed++;
            continue;
        }
        const rows = store.knowledge.filter(x => x.event_id === e.id && mine(x));
        for (const k of rows) if (!want.knowers.includes(k.holder)) { removeRecord(store, 'knowledge', k.id); removed++; }
        for (const id of want.knowers) {
            if (rows.some(k => k.holder === id) || store.knowledge.some(k => k.holder === id && k.event_id === e.id)) continue;
            addRecord(store, 'knowledge', { holder: id, event_id: e.id, awareness: 'full', method: 'background', confidence: 100, source: { type: 'identity', key: e.source.key } }, { now });
            added++;
        }
        wanted.delete(e.source.key);
    }
    for (const [key, w] of wanted) {
        const summary = `${roster.nameOf(w.a)} and ${roster.nameOf(w.b)} are the same person.`;
        const ev = addRecord(store, 'event', {
            kind: 'background', summary, participants: [w.a, w.b], secret: { owners: [w.a, w.b] }, truth: 'true', source: { type: 'identity', key },
        }, { now });
        added++;
        for (const id of w.knowers) {
            addRecord(store, 'knowledge', { holder: id, event_id: ev.id, awareness: 'full', method: 'background', confidence: 100, source: { type: 'identity', key } }, { now });
            added++;
        }
    }
    return { added, removed };
}

/* ---- what the people in the scene know, each fact once --------------------------------- */

/**
 * What the people in the scene know, written once per fact with who knows it (Jessie, Dec 18:
 * "if it shows an event with multiple people involved share it once"). Each person still picks
 * their own best `most` facts, as knowledgeFor does; a fact picked by anyone is then written once,
 * naming everyone in the scene who knows it and how.
 *
 * What only one person holds as their own view (a lie they told, a wrong belief, what they were
 * told in their own words) is a perspective, so it stays under that person's name in `own`: a
 * shared line must never tell the story model that a belief is wrong.
 *
 * @param {object} store
 * @param {object} roster
 * @param {string[]} scene everyone in the scene, the player too
 * @param {{ recentText?: string, most?: number, holders?: string[]|null }} opts
 *   holders: pick only what these people know (a request that voices some of the people there); null: everyone
 * @returns {{ shared: { line: string, score: number, secret: boolean, event: string }[],
 *             own: Map<string, { secrets: { line: string, score: number }[], known: { line: string, score: number }[] }> }}
 */
export function sharedKnowledge(store, roster, scene, { recentText = '', most = 4, holders: only = null } = {}) {
    const here = new Set(scene);
    const holders = [...here].filter(id => !isPlayerId(id) && (!only || only.includes(id)));
    const own = new Map();
    if (!most) return { shared: [], own };
    const events = new Map(store.events.map(e => [e.id, e]));
    const recent = words(recentText);
    const picked = new Map();
    for (const holder of holders) {
        const remembered = new Set(store.memories.filter(m => m.holder === holder && m.event_id).map(m => m.event_id));
        const rows = [];
        for (const e of store.events) {
            if (!e.secret?.owners?.includes(holder)) continue;
            rows.push({ event: e.id, secret: true, score: 3 + e.story_order / 1e9 });
        }
        for (const e of store.events) {
            if (e.kind !== 'claim' || e.truth !== 'false' || e.by !== holder) continue;
            const fooled = uniqueNames([...here].filter(id => id !== holder && believesClaim(store, id, e)).map(id => roster.nameOf(id)));
            const line = `${claimLine(e, roster, 'lied to')}${fooled.length ? ` ${listNames(fooled)} ${fooled.length > 1 ? 'believe' : 'believes'} it.` : ''}`;
            rows.push({ line, secret: true, score: 2.5 + e.story_order / 1e9 });
        }
        for (const k of currentKnowledge(store, holder)) {
            const e = events.get(k.event_id);
            if (!e || e.secret?.owners?.includes(holder)) continue;
            if (e.kind === 'claim' && e.by === holder) continue;
            const keepers = e.secret?.owners || [];
            if (keepers.length && !keepers.some(id => here.has(id))) continue;
            const there = k.method === 'participant' || k.method === 'witness';
            const part = there ? usefulPart(k.explanation, roster.nameOf(holder)) : '';
            const extra = Boolean(keepers.length || k.believed_version);
            const aware = there && !part ? 'full' : k.awareness;
            if (there && !extra && (aware === 'full' || remembered.has(e.id))) continue;
            const touches = [...e.participants, ...e.witnesses.map(w => w.id)].some(id => id !== holder && here.has(id));
            const hit = [...words(e.summary)].some(w => recent.has(w));
            const score = (keepers.length ? 2 : 0) + (extra || !there ? 0.5 : 0) + (touches ? 0.5 : 0) + (hit ? 0.3 : 0) + k.story_order / 1e9;
            // A belief, a claim heard or what someone was told in their own words is theirs alone.
            const mine = Boolean(k.believed_version) || e.kind === 'claim' || (!there && k.explanation);
            if (mine) {
                const line = knowledgeLine(k, e, roster);
                if (line) rows.push({ line, secret: keepers.length > 0, score });
            } else rows.push({ event: e.id, secret: keepers.length > 0, score });
        }
        rows.sort((a, b) => b.score - a.score);
        const mineNow = { secrets: [], known: [] };
        for (const r of rows.slice(0, most)) {
            if (r.event) picked.set(r.event, Math.max(picked.get(r.event) ?? -Infinity, r.score));
            else (r.secret ? mineNow.secrets : mineNow.known).push({ line: r.line, score: r.score });
        }
        if (mineNow.secrets.length || mineNow.known.length) own.set(holder, mineNow);
    }
    // The same view held by several people here ("Seraphina does not believe what Mayuri said: …",
    // the same words after each name) is written once, naming them.
    const alike = new Map();
    for (const [holder, mine] of own) {
        const name = roster.nameOf(holder) || '';
        for (const kind of ['known', 'secrets']) for (const r of mine[kind]) {
            if (!name || !r.line.startsWith(`${name} `)) continue;
            const key = `${kind}|${r.line.slice(name.length + 1).toLowerCase()}`;
            if (!alike.has(key)) alike.set(key, { tail: r.line.slice(name.length + 1), kind, rows: [] });
            alike.get(key).rows.push({ holder, name, r });
        }
    }
    const views = [];
    for (const g of alike.values()) {
        const names = uniqueNames(g.rows.map(x => x.name));
        if (names.length < 2) continue;
        for (const x of g.rows) {
            const list = own.get(x.holder)[g.kind];
            list.splice(list.indexOf(x.r), 1);
        }
        views.push({ line: `${listNames(names)}: ${g.tail}`, score: Math.max(...g.rows.map(x => x.r.score)), secret: g.kind === 'secrets', event: '' });
    }
    for (const [holder, mine] of [...own]) if (!mine.secrets.length && !mine.known.length) own.delete(holder);
    const shared = [...picked].map(([id, score]) => {
        const e = events.get(id);
        return { line: factLine(store, roster, e, here), score, secret: Boolean(e.secret?.owners?.length), event: id };
    }).filter(x => x.line).concat(views).sort((a, b) => b.score - a.score);
    return { shared, own };
}

/**
 * One fact as a line, with who in the scene knows it and how: "Secret: … Kept by Ichigo. Knows:
 * Rukia (told by Renji). Saw part: Byakuya (the arrival of the group)." Everyone is named once.
 */
export function factLine(store, roster, e, here) {
    if (!e) return '';
    const name = (id) => roster.nameOf(id) || '';
    const keepers = (e.secret?.owners || []).filter(id => here.has(id));
    const seen = [];
    const take = (list) => { const out = uniqueNames(list, seen); seen.push(...out); return out; };
    const kept = take(keepers.map(name));
    const knowers = [];
    const parts = [];
    const partial = [];
    const suspects = [];
    const rumor = [];
    for (const id of e.participants || []) if (here.has(id)) knowers.push(name(id));
    for (const w of e.witnesses || []) {
        if (!here.has(w.id)) continue;
        const bit = usefulPart(w.part, name(w.id));
        if (bit) parts.push({ who: name(w.id), bit });
        else knowers.push(name(w.id));
    }
    for (const id of here) {
        if (isPlayerId(id)) continue;
        const k = currentKnowledge(store, id).find(r => r.event_id === e.id);
        if (!k || k.believed_version) continue;
        if (k.method === 'participant' || k.method === 'witness') continue;
        const teller = k.source_char && k.source_char !== id ? name(k.source_char) : '';
        const who = teller ? `${name(id)} (told by ${teller})` : name(id);
        if (k.awareness === 'full') knowers.push(who);
        else if (k.awareness === 'partial') partial.push(who);
        else if (k.awareness === 'suspicion') suspects.push(who);
        else if (k.awareness === 'rumor') rumor.push(who);
    }
    // Once per person: the first way they are named wins (kept, then knows, then part).
    const base = (s) => s.replace(/ \(told by .*\)$/, '');
    const once = (list) => {
        const out = [];
        for (const n of list) {
            if (seen.some(x => x.toLowerCase() === base(n).toLowerCase())) continue;
            seen.push(base(n));
            out.push(n);
        }
        return out;
    };
    const knows = once(knowers);
    // People who saw the same part are named together: "Saw part (the arrival): A and B."
    const byBit = new Map();
    for (const p of parts) {
        if (!once([p.who]).length) continue;
        const key = p.bit.toLowerCase();
        if (!byBit.has(key)) byBit.set(key, { bit: p.bit, who: [] });
        byBit.get(key).who.push(p.who);
    }
    const saw = [...byBit.values()].map(g => (g.who.length > 1 ? `${listNames(g.who)} (${g.bit})` : `${g.who[0]} (${g.bit})`));
    const bits = [`${kept.length ? 'Secret: ' : ''}${dot(e.summary)}`];
    if (kept.length) bits.push(`Kept by ${listNames(kept)}.`);
    if (knows.length) bits.push(`${kept.length ? 'Also knows' : 'Knows'}: ${listNames(knows)}.`);
    if (saw.length) bits.push(`Saw part: ${saw.join('; ')}.`);
    const p = once(partial); if (p.length) bits.push(`Knows part: ${listNames(p)}.`);
    const s = once(suspects); if (s.length) bits.push(`Suspects: ${listNames(s)}.`);
    const r = once(rumor); if (r.length) bits.push(`Heard a rumor: ${listNames(r)}.`);
    return bits.length > 1 ? bits.join(' ') : '';
}

/* ---- who knew of an event, set by hand -------------------------------------------------- */

/** How one person can stand to an event, as the "Who knew" editor offers it. */
export const AWARE_STATES = Object.freeze([
    { id: 'took_part', label: 'Took part, and knows' },
    { id: 'unaware', label: 'Was there but did not know (asleep, hidden from)' },
    { id: 'saw_part', label: 'Saw or heard part of it' },
    { id: 'told', label: 'Was told or found out later' },
    { id: 'none', label: 'Does not know' },
]);

/**
 * Where one person stands to an event now: { state, part, from }.
 */
export function awarenessOf(store, event, id) {
    if (!event) return { state: 'none', part: '', from: '' };
    if (event.unaware?.includes(id)) return { state: 'unaware', part: '', from: '' };
    if (event.participants?.includes(id) || event.secret?.owners?.includes(id)) return { state: 'took_part', part: '', from: '' };
    const w = event.witnesses?.find(x => x.id === id);
    if (w) return w.part ? { state: 'saw_part', part: w.part, from: '' } : { state: 'took_part', part: '', from: '' };
    const k = currentKnowledge(store, id).find(r => r.event_id === event.id);
    if (k) return { state: 'told', part: '', from: k.source_char || '' };
    return { state: 'none', part: '', from: '' };
}

/** Everyone an event touches, in the order the editor lists them. */
export function peopleOfEvent(store, event) {
    if (!event) return [];
    const ids = [...(event.secret?.owners || []), ...(event.participants || []), ...(event.witnesses || []).map(w => w.id), ...(event.unaware || []),
        ...store.knowledge.filter(k => k.event_id === event.id && k.status === 'current').map(k => k.holder)];
    return [...new Set(ids.filter(Boolean))];
}

/**
 * Sets how one person stands to an event (Jessie, Dec 18: "make her unaware of this secret
 * without removing her from being involved"). Their old rows for it go and the new one is kept;
 * someone who did not know of it stops keeping it as a secret. Returns the IDs of their memories
 * of the event, which the caller may take away for someone who did not know or does not know.
 *
 * @param {{ state: string, part?: string, from?: string, name?: string, source?: object, now?: number }} opts
 * @returns {{ ok: boolean, memories: string[] }}
 */
export function setEventAwareness(store, eventId, id, { state, part = '', from = '', name = '', source = { type: 'hand' }, now = Date.now() } = {}) {
    const e = store.events.find(x => x.id === eventId);
    if (!e || !id || !AWARE_STATES.some(s => s.id === state)) return { ok: false, memories: [] };
    e.participants = e.participants.filter(x => x !== id);
    e.witnesses = e.witnesses.filter(w => w.id !== id);
    e.unaware = (e.unaware || []).filter(x => x !== id);
    for (const k of store.knowledge.filter(r => r.holder === id && r.event_id === e.id)) removeRecord(store, 'knowledge', k.id);
    if ((state === 'unaware' || state === 'none' || state === 'told') && e.secret?.owners?.includes(id)) {
        e.secret.owners = e.secret.owners.filter(x => x !== id);
    }
    const player = isPlayerId(id);
    const bit = clean(part);
    if (state === 'took_part') {
        e.participants.push(id);
        if (!player) addRecord(store, 'knowledge', { holder: id, event_id: e.id, awareness: 'full', method: 'participant', confidence: 100, source }, { now });
    } else if (state === 'saw_part') {
        e.witnesses.push({ id, part: bit });
        if (!player) {
            addRecord(store, 'knowledge', {
                holder: id, event_id: e.id, awareness: bit ? 'partial' : 'full', method: 'witness', confidence: 90,
                explanation: bit && name ? `${name} ${bit[0].toLowerCase()}${bit.slice(1)}` : bit, source,
            }, { now });
        }
    } else if (state === 'told') {
        if (!player) addRecord(store, 'knowledge', { holder: id, event_id: e.id, awareness: 'full', method: 'told', source_char: from, confidence: 90, source }, { now });
    } else if (state === 'unaware') {
        e.unaware.push(id);
    }
    const memories = state === 'unaware' || state === 'none'
        ? store.memories.filter(m => m.holder === id && m.event_id === e.id).map(m => m.id) : [];
    return { ok: true, memories };
}
