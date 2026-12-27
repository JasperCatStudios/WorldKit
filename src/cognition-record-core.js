/**
 * WorldKit Cognition: the story record, the rules behind its screen (fork).
 *
 * The record is the story so far (cognition-sofar-core.js) shown scene by scene. This says where each part took place,
 * and, when a sentence of it is put right, what else may hold the same mistake: other sentences of the record, and what
 * Cognition keeps apart from it (events, secrets, memories, beliefs, how two people stand, unfinished business).
 *
 * Nothing here changes those by itself. Each comes back as a proposal, and only what the reader ticks is changed.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { sentences } from './cognition-sofar-core.js';
import { editRecord, getRecord } from './cognition-store-core.js';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const STOP = new Set(('a an the and or but nor so of to in on at by for from with without into onto over under after before about again also than then that this these those there here '
    + 'is are was were be been being has have had having do does did done will would can could may might must shall should not no yes his her hers him he she they them their theirs its it you your '
    + 'who whom whose what when where which while why how one two out off up down all any both each every some such only own same too very just because until during against between through '
    + 'said says went came got gave give took take made make told tell known knows know asked still later now once back away around').split(' '));

/** The words of a text that carry its meaning, lower case, without a 's. */
export function keyWords(text) {
    const out = new Set();
    for (const raw of clean(text).toLowerCase().split(/[^\p{L}\p{N}'’]+/u)) {
        const w = raw.replace(/['’]s$/u, '').replace(/^['’]+|['’]+$/gu, '');
        if (w.length > 2 && !STOP.has(w)) out.add(w);
    }
    return out;
}

const bare = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/u, '');

/** The longest run of words two texts share, as pairs of places (a plain diff; a part has a few hundred words). */
function common(a, b) {
    const n = b.length + 1;
    const len = new Uint16Array((a.length + 1) * n);
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) len[i * n + j] = a[i] === b[j] ? len[(i + 1) * n + j + 1] + 1 : Math.max(len[(i + 1) * n + j], len[i * n + j + 1]);
    const out = [];
    for (let i = 0, j = 0; i < a.length && j < b.length;) {
        if (a[i] === b[j]) { out.push([i, j]); i++; j++; } else if (len[(i + 1) * n + j] >= len[i * n + j + 1]) i++; else j++;
    }
    return out;
}

/** What differs, piece by piece: { same } or { cut, put }, words joined by one space. */
export function wordDiff(before, after) {
    const a = clean(before).split(' ').filter(Boolean);
    const b = clean(after).split(' ').filter(Boolean);
    const out = [];
    let i = 0;
    let j = 0;
    for (const [x, y] of [...common(a, b), [a.length, b.length]]) {
        if (x > i || y > j) out.push({ cut: a.slice(i, x).join(' '), put: b.slice(j, y).join(' ') });
        if (x < a.length || y < b.length) {
            const last = out[out.length - 1];
            if (last?.same) last.same += ` ${a[x]}`; else out.push({ same: a[x] });
        }
        i = x + 1;
        j = y + 1;
    }
    return out;
}

/**
 * What a fix changed.
 * @returns {{ swap: { from: string, to: string }|null, gone: Set<string> }} swap: when one wording took the place of
 *   another throughout (Mara, now Isolde), which can be proposed elsewhere; gone: the words that were taken out
 */
export function whatChanged(before, after) {
    const pieces = wordDiff(before, after).filter(p => !p.same);
    const swaps = pieces.map(p => ({ from: p.cut.split(' ').map(bare).filter(Boolean).join(' '), to: p.put.split(' ').map(bare).filter(Boolean).join(' ') })).filter(p => p.from !== p.to);
    const first = swaps[0];
    const one = first && first.from && first.to && swaps.every(s => s.from === first.from && s.to === first.to)
        && Math.max(first.from.split(' ').length, first.to.split(' ').length) <= 4 && keyWords(first.from).size;
    const left = keyWords(after);
    return { swap: one ? first : null, gone: new Set([...keyWords(before)].filter(w => !left.has(w))) };
}

/** Puts `to` where `from` stands as whole words. */
export function swapWords(text, swap) {
    if (!swap?.from) return String(text ?? '');
    const esc = swap.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
    return String(text ?? '').replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'gu'), () => swap.to);
}

/* ---- where a part took place ------------------------------------------------------------- */

/**
 * The scenes a part tells of, in order: each place once in a row, with the day it was first seen.
 * @param {{ ids: number[] }} part
 * @param {{ place: string, date: string }[]} scenes one for each message of the chat, the last known when a message names none
 */
export function scenesOf(part, scenes) {
    const out = [];
    for (const id of part.ids || []) {
        const s = scenes[id];
        if (s?.place && out[out.length - 1]?.place !== s.place) out.push({ place: s.place, date: s.date });
    }
    return out;
}

/** A part's heading: its place, and that it goes on elsewhere; '' when the messages name no place. */
export function sceneTitle(places) {
    const names = [...new Set(places.map(p => p.place))];
    if (names.length < 3) return names.join(', then ');
    return `${names[0]}, then ${names.length - 1} more places`;
}

/* ---- what else may hold the mistake ------------------------------------------------------ */

/** The words of each kind of record that a fix may touch. Quotes are what was said, so they are left out. */
const FIELDS = {
    event: ['summary', 'narrative'],
    memory: ['title', 'summary', 'narrative', 'cause', 'result', 'impact'],
    knowledge: ['believed_version'],
    relationship: ['status', 'summary'],
    moment: ['text'],
    loop: ['text'],
};
const LISTS = { event: 'events', memory: 'memories', knowledge: 'knowledge', relationship: 'relationships', moment: 'moments', loop: 'loops' };
const LABELS = { event: 'What happened', memory: 'Memory', knowledge: 'Belief', relationship: 'Relationship', moment: 'Moment between two people', loop: 'Unfinished business' };
/** The tab of the Cognition screen a record is on. */
const TABS = { event: 'knowledge', memory: 'memories', knowledge: 'knowledge', relationship: 'relationships', moment: 'relationships', loop: 'loops' };
export const MOST_LINKED = 30;

/** Whose mind a record is found under. */
function homeOf(store, kind, rec) {
    if (kind === 'event') return rec.secret?.owners?.[0] || store.knowledge.find(k => k.event_id === rec.id)?.holder || rec.participants?.[0] || '';
    if (kind === 'loop') return rec.owes || rec.to || rec.aware?.[0] || '';
    return rec.holder || rec.from || '';
}

/**
 * What else may need the same fix, most likely first.
 *
 * @param {object} store the Cognition store, with the fix already in its account
 * @param {{ partId: string, before: string, after: string, nameOf?: (id: string) => string, isMessage?: (source: object) => boolean, own?: string[] }} opts
 *   before, after: the words that were changed. isMessage: whether a record's message number can be trusted (an imported
 *   chat can have one date for every message). own: other parts to look in as closely as in this one (behind a short version).
 * @returns {{ list: object[], more: number }}
 */
export function linkedTo(store, { partId, before, after, nameOf = () => '', isMessage = () => true, own = [] }) {
    const parts = store.soFar.parts;
    const mine = new Set([partId, ...own]);
    const ids = new Set(parts.filter(p => mine.has(p.id)).flatMap(p => p.ids));
    const { swap, gone } = whatChanged(before, after);
    const about = keyWords(before);
    const names = keyWords([...new Set([...store.memories, ...store.knowledge].map(r => r.holder).concat(store.relationships.flatMap(r => [r.from, r.to]), store.events.flatMap(e => e.participants || [])))].map(nameOf).join(' '));
    const wrongIn = (text) => (swap ? swapWords(text, swap) !== text : [...keyWords(text)].some(w => gone.has(w)));
    const out = [];
    /** Weighs one text; keeps it when it seems to tell of the same thing. */
    const weigh = (item, text, near) => {
        const words = keyWords(text);
        const shared = [...about].filter(w => words.has(w));
        const things = shared.filter(w => !names.has(w)).length;
        const wrong = wrongIn(text);
        if (near ? !(things >= 2 || (wrong && things >= 1)) : !(things >= 3 || (wrong && things >= 2))) return;
        out.push({ ...item, near, wrong, score: (near ? 4 : 0) + (wrong ? 3 : 0) + things });
    };

    for (const p of parts) {
        if (p.of.length) continue;
        sentences(p.text).forEach((text, index) => {
            if (p.id === partId && (text === clean(after) || clean(after).includes(text))) return;
            weigh({ kind: 'record', id: `${p.id}:${index}`, part: p.id, index, label: 'Story record', who: '', fields: [{ key: 'text', text, to: swapWords(text, swap) }] }, text, mine.has(p.id));
        });
    }
    for (const [kind, list] of Object.entries(LISTS)) {
        for (const rec of store[list] || []) {
            const fields = FIELDS[kind].map(key => ({ key, text: String(rec[key] || '') })).filter(f => f.text).map(f => ({ ...f, to: swapWords(f.text, swap) }));
            if (!fields.length) continue;
            const src = rec.source || {};
            const near = src.type === 'chat' && ids.has(src.messageId) && isMessage(src);
            const people = kind === 'relationship' || kind === 'moment' ? [rec.from, rec.to] : kind === 'loop' ? [rec.owes, rec.to] : kind === 'event' ? (rec.secret?.owners?.length ? rec.secret.owners : []) : [rec.holder];
            weigh({
                kind, id: rec.id, label: kind === 'event' && rec.secret ? 'Secret' : LABELS[kind], who: [...new Set(people.map(nameOf).filter(Boolean))].join(' and '),
                fields, message: near ? src.messageId : null, hand: src.type === 'hand', tab: kind === 'event' && rec.secret ? 'secrets' : TABS[kind], home: homeOf(store, kind, rec), from: rec.from || '', to: rec.to || '',
                // Kept under the very name that was wrong: other words do not move it to somebody else.
                misplaced: Boolean(swap) && people.map(nameOf).some(n => n && swapWords(n, swap) !== n),
            }, fields.map(f => f.text).join(' '), near);
        }
    }
    for (const x of out) x.on = Boolean(swap) && x.wrong && x.near && x.kind !== 'knowledge' && !x.hand && !x.misplaced;
    out.sort((a, b) => Number(b.on) - Number(a.on) || b.score - a.score);
    return { list: out.slice(0, MOST_LINKED), more: Math.max(0, out.length - MOST_LINKED) };
}

/** Whether a proposal says anything new. */
export const isChanged = (item) => item.fields.some(f => clean(f.to) && f.to !== f.text);

/**
 * Changes the ticked records (not the sentences of the record: those go through fixPart). A record changed since it was
 * proposed is left alone. Changed ones count as made by hand, so reading a message again does not overwrite them.
 * @returns {{ kind: string, id: string, before: object, after: object }[]} what undoRecords needs
 */
export function changeRecords(store, items, { now = Date.now() } = {}) {
    const done = [];
    for (const item of items) {
        const rec = item.kind === 'record' ? null : getRecord(store, item.kind, item.id);
        if (!rec || !isChanged(item) || item.fields.some(f => String(rec[f.key] || '') !== f.text)) continue;
        const patch = Object.fromEntries(item.fields.filter(f => clean(f.to) && f.to !== f.text).map(f => [f.key, f.to]));
        const before = { source: rec.source, ...Object.fromEntries(Object.keys(patch).map(k => [k, rec[k]])) };
        editRecord(store, item.kind, item.id, { ...patch, source: { type: 'hand' } }, { now });
        done.push({ kind: item.kind, id: item.id, before, after: Object.fromEntries(Object.keys(patch).map(k => [k, rec[k]])) });
    }
    return done;
}

/** Puts records back as they were. One changed again since, or gone, is left. Returns how many went back. */
export function undoRecords(store, done, { now = Date.now() } = {}) {
    let n = 0;
    for (const d of done || []) {
        const rec = getRecord(store, d.kind, d.id);
        if (!rec || Object.entries(d.after).some(([k, v]) => rec[k] !== v)) continue;
        editRecord(store, d.kind, d.id, d.before, { now });
        n++;
    }
    return n;
}

/* ---- finding a scene --------------------------------------------------------------------- */

/** Whether a scene fits what was typed: a message number it covers, or every word, in its heading, day or text. */
export function sceneFits(scene, query) {
    const q = clean(query).toLowerCase().replace(/^#/, '');
    if (!q) return true;
    if (/^\d+$/.test(q) && Number(q) >= scene.from && Number(q) <= scene.to) return true;
    const text = `${scene.title} ${scene.date} ${scene.text}`.toLowerCase();
    return q.split(' ').every(w => text.includes(w));
}

/** The message a sentence most likely came from, or null: the one that shares most of its words. A guess, and shown as one. */
export function likelySource(sentence, messages) {
    const want = keyWords(sentence);
    let best = null;
    for (const m of messages) {
        const have = keyWords(`${m.speaker} ${m.text}`);
        const n = [...want].filter(w => have.has(w)).length;
        if (n >= 2 && (!best || n > best.n)) best = { ...m, n };
    }
    return best;
}

/** The piece of a message around the words a sentence shares with it. */
export function excerpt(text, sentence, most = 260) {
    const want = keyWords(sentence);
    const list = sentences(text);
    if (!list.length) return '';
    const hits = list.map(s => [...keyWords(s)].filter(w => want.has(w)).length);
    let a = hits.indexOf(Math.max(...hits));
    let b = a;
    const size = () => list.slice(a, b + 1).join(' ').length;
    while (size() < most && (a > 0 || b < list.length - 1)) {
        const left = a > 0 ? hits[a - 1] : -1;
        const right = b < list.length - 1 ? hits[b + 1] : -1;
        if (left > right) { if (size() + list[a - 1].length > most) break; a--; } else { if (b + 1 >= list.length || size() + list[b + 1].length > most) break; b++; }
    }
    const out = list.slice(a, b + 1).join(' ');
    return `${a > 0 ? '… ' : ''}${out.length > most * 2 ? `${out.slice(0, most * 2)}…` : out}${b < list.length - 1 ? ' …' : ''}`;
}
