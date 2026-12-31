/**
 * WorldKit Cognition: tidying up, with review (fork).
 *
 * Three kinds of suggestion, never applied without a press:
 *   merge       two or more memories of one person about the same event, or near-copies, become one.
 *               Different people's memories are never merged, and neither are memories of two
 *               different events.
 *   supersede   an older, weaker knowledge row (a rumor, a suspicion, a belief) is marked out of
 *               date once the same person holds a stronger, newer row about the same event. The
 *               row is kept; a rumor is never turned into knowledge.
 *   understand  many memories one person has of another become one lasting understanding, written
 *               by the model from that person's side. The memories it sums up stay as they are.
 *
 * Each applied suggestion is logged on the store (`tidy`), so the last one can be undone.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { str, TEXT, tagList, addRecord, removeRecord, getRecord, isPlayerId, normalizeTidy, KINDS, TIDY_LOG } from './cognition-store-core.js';
import { AWARE_RANK } from './cognition-knowledge-core.js';
import { overlap } from './cognition-recall-core.js';
import { findPronouns } from './cognition-names-core.js';
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const clip = (s, n) => { const t = clean(s); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

const memText = (m) => `${m.title} ${m.summary}`;

/* ---- finding suggestions --------------------------------------------------------------- */

/**
 * Groups of one person's memories that tell the same thing: the same event, or (where one has no
 * event) words that overlap at or above `limit`. Two different events are never one group.
 */
export function suggestMerges(store, roster, { limit = 0.6 } = {}) {
    const out = [];
    const holders = [...new Set(store.memories.map(m => m.holder))].filter(h => !isPlayerId(h));
    for (const holder of holders) {
        const mine = store.memories.filter(m => m.holder === holder && m.type !== 'understanding').sort((a, b) => a.story_order - b.story_order);
        const parent = new Map(mine.map(m => [m.id, m.id]));
        const root = (id) => { while (parent.get(id) !== id) id = parent.get(id); return id; };
        const groupEvent = (id) => { const r = root(id); return mine.filter(m => root(m.id) === r).map(m => m.event_id).find(Boolean) || ''; };
        for (let i = 0; i < mine.length; i++) {
            for (let j = i + 1; j < mine.length; j++) {
                const a = mine[i];
                const b = mine[j];
                if (root(a.id) === root(b.id)) continue;
                const ea = groupEvent(a.id);
                const eb = groupEvent(b.id);
                // Two events are never one memory; one event told twice needs only half the overlap.
                const same = ea && eb ? ea === eb && overlap(memText(a), memText(b)) >= limit / 2 : overlap(memText(a), memText(b)) >= limit;
                if (same) parent.set(root(b.id), root(a.id));
            }
        }
        const groups = new Map();
        for (const m of mine) {
            const r = root(m.id);
            if (!groups.has(r)) groups.set(r, []);
            groups.get(r).push(m);
        }
        for (const list of groups.values()) {
            if (list.length < 2) continue;
            const ids = list.map(m => m.id);
            out.push({ type: 'merge', key: `merge:${ids.join(',')}`, holder, ids, label: `${roster.nameOf(holder)}: ${list.length} memories of the same thing`, items: list.map(m => m.title || clip(m.summary, 80)) });
        }
    }
    return out;
}

/** Older, weaker current rows of one person about one event, where a stronger, newer one exists. */
export function suggestSupersedes(store, roster) {
    const out = [];
    const byKey = new Map();
    for (const k of store.knowledge) {
        if (k.status !== 'current' || !k.event_id) continue;
        const key = `${k.holder}|${k.event_id}`;
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(k);
    }
    const events = new Map(store.events.map(e => [e.id, e]));
    for (const rows of byKey.values()) {
        if (rows.length < 2) continue;
        const strength = (k) => (k.believed_version ? -1 : AWARE_RANK[k.awareness]);
        const best = [...rows].sort((a, b) => strength(b) - strength(a) || b.story_order - a.story_order)[0];
        const old = rows.filter(k => k !== best && k.story_order < best.story_order && strength(k) <= strength(best));
        if (!old.length) continue;
        const ev = events.get(best.event_id);
        out.push({
            type: 'supersede', key: `supersede:${old.map(k => k.id).join(',')}`, holder: best.holder, ids: old.map(k => k.id), by: best.id,
            label: `${roster.nameOf(best.holder)}: ${old.length} older ${old.length === 1 ? 'note' : 'notes'} about "${clip(ev?.summary, 60)}"`,
            items: old.map(k => k.believed_version ? `believed: ${clip(k.believed_version, 80)}` : `${k.awareness} (${k.method})`),
        });
    }
    return out;
}

/** Who a memory is about besides its holder: the event's people, and people the text names. */
function aboutOf(m, store, roster) {
    const ev = m.event_id ? store.events.find(e => e.id === m.event_id) : null;
    const ids = new Set();
    if (ev) for (const id of [...ev.participants, ...ev.witnesses.map(w => w.id), ev.by].filter(Boolean)) ids.add(id);
    const text = ` ${clean(`${m.title} ${m.summary} ${m.narrative}`).toLowerCase()} `;
    for (const p of roster.people) if (text.includes(` ${p.name.toLowerCase()}`)) ids.add(p.id);
    ids.delete(m.holder);
    return ids;
}

/** One person's memories about another, when there are enough of them and no understanding sums them up yet. */
export function suggestUnderstandings(store, roster, { min = 4 } = {}) {
    const out = [];
    const covered = new Set(store.memories.filter(m => m.type === 'understanding').flatMap(m => m.covers || []));
    const pairs = new Map();
    for (const m of store.memories) {
        if (isPlayerId(m.holder) || m.type === 'understanding' || covered.has(m.id)) continue;
        for (const other of aboutOf(m, store, roster)) {
            if (!roster.has(other)) continue;
            const key = `${m.holder}>${other}`;
            if (!pairs.has(key)) pairs.set(key, []);
            pairs.get(key).push(m);
        }
    }
    for (const [key, list] of pairs) {
        if (list.length < min) continue;
        const [holder, about] = key.split('>');
        out.push({ type: 'understand', key: `understand:${key}`, holder, about, ids: list.map(m => m.id), label: `${roster.nameOf(holder)} about ${roster.nameOf(about)}: ${list.length} memories to sum up` });
    }
    return out.sort((a, b) => b.ids.length - a.ids.length);
}

export function suggestAll(store, roster, opts = {}) {
    return [...suggestMerges(store, roster, opts), ...suggestSupersedes(store, roster), ...suggestUnderstandings(store, roster, opts)];
}

/* ---- applying -------------------------------------------------------------------------- */

function log(store, entry, now) {
    store.tidy = normalizeTidy(store.tidy);
    store.tidy.push({ at: now, ...entry });
    if (store.tidy.length > TIDY_LOG) store.tidy.splice(0, store.tidy.length - TIDY_LOG);
}

/** A record reviewed and kept is no longer a read's to take back with a swipe. */
function releaseFromReads(store, kind, ids) {
    const gone = new Set(ids);
    for (const read of store.reads) read.added = read.added.filter(a => !(a.kind === kind && gone.has(a.id)));
}

/** The merged memory as it would be kept, without changing the store. */
export function mergeDraft(memories) {
    const list = [...memories].sort((a, b) => a.story_order - b.story_order);
    const kept = [...list].sort((a, b) => b.importance - a.importance || a.story_order - b.story_order)[0];
    const quotes = [];
    for (const m of list) for (const q of m.quotes) if (!quotes.some(x => x.text.toLowerCase() === q.text.toLowerCase())) quotes.push(q);
    const longest = (field) => list.map(m => m[field]).filter(Boolean).sort((a, b) => b.length - a.length)[0] || '';
    const narratives = [...new Set(list.map(m => m.narrative).filter(Boolean))];
    return {
        ...kept,
        event_id: kept.event_id || list.map(m => m.event_id).find(Boolean) || '',
        narrative: kept.narrative || (narratives.length > 1 ? narratives.join(' ') : narratives[0] || ''),
        quotes,
        importance: Math.max(...list.map(m => m.importance)),
        emotional_intensity: Math.max(...list.map(m => m.emotional_intensity)),
        emotions: tagList(list.flatMap(m => m.emotions)),
        triggers: tagList(list.flatMap(m => m.triggers), 12),
        impact: kept.impact || longest('impact'),
        place: kept.place || list.map(m => m.place).find(Boolean) || '',
        date: list.map(m => m.date).find(Boolean) || '',
        pinned: list.some(m => m.pinned),
        story_order: list[0].story_order,
    };
}

/**
 * Applies one suggestion. merge and supersede need nothing more; understand needs `answer`
 * (parseJsonReply of the model's reply, as the person saw it in the draft).
 * @returns {{ ok: boolean, why?: string, label?: string }}
 */
export function applySuggestion(store, roster, sug, { answer = null, now = Date.now() } = {}) {
    if (sug.type === 'merge') {
        const list = sug.ids.map(id => getRecord(store, 'memory', id)).filter(Boolean);
        if (list.length < 2 || list.some(m => m.holder !== sug.holder)) return { ok: false, why: 'these memories changed since' };
        const draft = mergeDraft(list);
        const kept = getRecord(store, 'memory', draft.id);
        const before = JSON.parse(JSON.stringify(kept));
        Object.assign(kept, KINDS.memory.norm({ ...draft, updated_at: now }, now), { id: kept.id, created_at: kept.created_at, story_order: draft.story_order });
        const removed = [];
        for (const m of list) {
            if (m.id === kept.id) continue;
            removed.push({ kind: 'memory', record: JSON.parse(JSON.stringify(m)) });
            removeRecord(store, 'memory', m.id);
        }
        releaseFromReads(store, 'memory', [kept.id]);
        log(store, { label: sug.label, removed, changed: [{ kind: 'memory', before }], added: [] }, now);
        return { ok: true, label: sug.label };
    }
    if (sug.type === 'supersede') {
        const rows = sug.ids.map(id => getRecord(store, 'knowledge', id)).filter(k => k && k.status === 'current');
        if (!rows.length) return { ok: false, why: 'these notes changed since' };
        const changed = rows.map(k => ({ kind: 'knowledge', before: JSON.parse(JSON.stringify(k)) }));
        for (const k of rows) k.status = 'superseded';
        log(store, { label: sug.label, removed: [], changed, added: [] }, now);
        return { ok: true, label: sug.label };
    }
    if (sug.type === 'understand') {
        const made = understandingFrom(store, roster, sug, answer);
        if (!made.ok) return made;
        const mem = addRecord(store, 'memory', made.memory, { now });
        log(store, { label: sug.label, removed: [], changed: [], added: [{ kind: 'memory', id: mem.id }] }, now);
        return { ok: true, label: sug.label, id: mem.id };
    }
    return { ok: false, why: 'unknown suggestion' };
}

/** Takes back the last applied suggestion. */
export function undoTidy(store) {
    store.tidy = normalizeTidy(store.tidy);
    const last = store.tidy.pop();
    if (!last) return null;
    for (const a of last.added) removeRecord(store, a.kind, a.id);
    for (const c of last.changed) {
        const rec = getRecord(store, c.kind, c.before.id);
        if (rec) Object.assign(rec, KINDS[c.kind].norm(c.before));
    }
    for (const r of last.removed) {
        const k = KINDS[r.kind];
        if (!k || getRecord(store, r.kind, r.record.id)) continue;
        store[k.list].push(k.norm(r.record));
    }
    return last.label;
}

/* ---- the understanding prompt ---------------------------------------------------------- */

export const UNDERSTAND_SYSTEM = [
    'You sum up what one character has come to understand about another, from that character\'s own memories.',
    'Reply with ONE JSON object and nothing else.',
    '',
    'Rules:',
    '- Only from the memories given. Add nothing they do not say.',
    '- From the holder\'s side only: what the holder saw, heard, was told or believes. Never what the holder cannot know.',
    '- A rumor stays a rumor and a suspicion stays a suspicion. Do not turn either into fact.',
    '- Keep contradictions: if the memories disagree, say so.',
    '- Write in the third person with names. Never write he, she, they, him, her, his, their, I, me, my, we, you or your.',
    '- quotes: up to 3 lines copied word for word from the quotes given, with the speaker\'s name. Only words said aloud, never a thought.',
    '',
    'Shape: {"title":"","summary":"","narrative":"","impact":"","emotions":[""],"triggers":[""],"quotes":[{"speaker":"","text":""}]}',
].join('\n');

export function buildUnderstandingPrompt(store, roster, sug) {
    const h = roster.nameOf(sug.holder);
    const o = roster.nameOf(sug.about);
    const mems = sug.ids.map(id => getRecord(store, 'memory', id)).filter(Boolean).sort((a, b) => a.story_order - b.story_order);
    const lines = mems.map((m, i) => {
        const q = m.quotes.map(x => `  ${x.speaker ? `${x.speaker}: ` : ''}"${x.text}"`).join('\n');
        return `M${i + 1}. ${m.title ? `${m.title}. ` : ''}${m.summary}${m.date ? ` (${m.date})` : ''}${m.impact ? ` Still: ${m.impact}` : ''}${q ? `\n${q}` : ''}`;
    });
    return {
        system: UNDERSTAND_SYSTEM,
        user: `### HOLDER\n${h}\n\n### ABOUT\n${o}\n\n### ${h.toUpperCase()}'S MEMORIES\n${lines.join('\n')}\n\n### TASK\nWhat has ${h} come to understand about ${o}? Return the JSON.`,
    };
}

/** The understanding memory a model's answer gives, checked. */
export function understandingFrom(store, roster, sug, answer) {
    const a = isObj(answer) ? answer : null;
    if (!a) return { ok: false, why: 'no usable answer' };
    const mems = sug.ids.map(id => getRecord(store, 'memory', id)).filter(Boolean);
    if (!mems.length) return { ok: false, why: 'the memories are gone' };
    const summary = str(a.summary);
    if (!summary) return { ok: false, why: 'no summary' };
    const texts = [a.title, summary, a.narrative, a.impact].map(t => str(t, TEXT.narrative));
    const stray = [...new Set(texts.flatMap(t => findPronouns(t)))];
    if (stray.length) return { ok: false, why: `pronouns (${stray.join(', ')})` };
    const said = mems.flatMap(m => m.quotes);
    const quotes = (Array.isArray(a.quotes) ? a.quotes : []).filter(isObj)
        .map(q => said.find(x => clean(x.text).toLowerCase() === clean(q.text).toLowerCase()))
        .filter(Boolean).slice(0, 3);
    return {
        ok: true,
        memory: {
            holder: sug.holder,
            type: 'understanding',
            title: str(a.title, TEXT.title) || `What ${roster.nameOf(sug.holder)} understands about ${roster.nameOf(sug.about)}`,
            summary,
            narrative: str(a.narrative, TEXT.narrative),
            impact: str(a.impact, TEXT.short),
            emotions: tagList(a.emotions),
            triggers: tagList([...(Array.isArray(a.triggers) ? a.triggers : []), roster.nameOf(sug.about)], 12),
            quotes,
            importance: Math.max(...mems.map(m => m.importance)),
            emotional_intensity: Math.max(...mems.map(m => m.emotional_intensity)),
            covers: mems.map(m => m.id),
            date: mems.map(m => m.date).filter(Boolean).pop() || '',
            source: { type: 'hand' },
        },
    };
}
