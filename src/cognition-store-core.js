/**
 * WorldKit Cognition: the store (fork).
 *
 * What each character knows, remembers and feels about other characters, kept per chat in the
 * chat's metadata under one key. Four record kinds:
 *
 *   events         What really happened. One list for the whole chat.
 *   knowledge      One character's relation to one event (who knows, how, how sure, and what
 *                  they believe when it differs). A character who holds no row does not know.
 *   memories       One character's own recollection, in the third person from their side.
 *   relationships  One direction, from one character to another (or to or from the player),
 *                  described in words. Its moments are their own records (`moments`).
 *
 * Every record points at WorldKit character IDs, never at display names, so a rename keeps it.
 * The player is a reserved ID per persona (playerId). The player has relationships but no
 * knowledge or memory rows of their own.
 *
 * Every record also carries where it came from (`source`), when it was made and changed, and a
 * story order the store hands out when the record is kept. Message indexes are not used for
 * order, because they shift when a message is deleted.
 *
 * Undo works by source: what one read of one message added (records) or changed (relationship
 * states) is kept in `reads`, so a swipe, a regenerate, a delete or the one-tap undo takes back
 * exactly that.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

import { normalizeSoFar } from './cognition-sofar-core.js';
import { normalizeLoop } from './cognition-loops-core.js';
import { normalizeFeelings } from './cognition-emotion-core.js';
import { normalizeStandingChange, normalizeStandingBase, foldStanding } from './cognition-standing-core.js';
import { normalizeReputationChange, normalizeReputationBase, foldReputation } from './cognition-reputation-core.js';
import { normalizeDeath } from './cognition-deaths-core.js';

export const STORE_KEY = 'worldkit_cognition';
export const SCHEMA_VERSION = 1;

/*
 * Caps. Chat metadata is written on every chat save, so the store is kept small: no embeddings
 * here (vectors are derived data with their own index), bounded text, and a cap per character.
 * When a cap is reached the least important, oldest record made by a model goes first; records
 * made by hand are never dropped to make room.
 */
export const CAPS = Object.freeze({
    events: 1000,
    /** Past this, a character's oldest memories move out to the chat's memory file (cognition-archive-core.js). */
    memoriesPerHolder: 150,
    /**
     * Only when that file cannot be written do memories stay in the chat past the cap, and only up to
     * this many: then the least important, oldest go, as they always did before the file.
     */
    memoriesInChatAtMost: 400,
    knowledgePerHolder: 200,
    momentsPerDirection: 40,
    historyPerRelationship: 20,
    reads: 400,
    /** Messages read whose undo was let go: only that they were read, so a re-read skips them. */
    readKeys: 20000,
});

export const TEXT = Object.freeze({
    name: 80, title: 120, summary: 600, narrative: 1500, short: 160, tag: 40, quote: 300, explanation: 400, date: 80,
});

export const EVENT_KINDS = Object.freeze(['event', 'claim', 'background', 'activity']);
/**
 * What a memory is about, picked by the reader from this list. scene (what a stretch of the story
 * meant to the holder) and understanding (several memories summed up) are shapes rather than
 * subjects, made by the scene read and the tidy-up, and stay as they are.
 */
export const MEMORY_KINDS = Object.freeze(['experience', 'bond', 'conflict', 'revelation', 'loss', 'achievement', 'routine', 'belief', 'goal', 'fear']);
export const MEMORY_SHAPES = Object.freeze(['scene', 'understanding']);
/** Words older stores and replies used, and the kind each one is now. */
const MEMORY_KIND_WORDS = Object.freeze({
    moment: 'experience', event: 'experience', memory: 'experience', fact: 'belief', habit: 'routine', pattern: 'routine',
    friendship: 'bond', love: 'bond', romance: 'bond', fight: 'conflict', betrayal: 'conflict', argument: 'conflict',
    discovery: 'revelation', secret: 'revelation', lesson: 'revelation', grief: 'loss', death: 'loss', win: 'achievement',
    success: 'achievement', skill: 'achievement', value: 'belief', opinion: 'belief', wish: 'goal', ambition: 'goal', dread: 'fear', trauma: 'fear',
});
/** Whether a memory's kind is one from before the ten kinds (or an unknown word), so it was only guessed. */
export function isOldKind(v) {
    const w = String(v ?? '').trim().toLowerCase();
    return Boolean(w) && !MEMORY_KINDS.includes(w) && !MEMORY_SHAPES.includes(w);
}

/** A memory's kind, repaired: one of MEMORY_KINDS or MEMORY_SHAPES, else experience. */
export function memoryKind(v) {
    const w = String(v ?? '').trim().toLowerCase();
    if (MEMORY_KINDS.includes(w) || MEMORY_SHAPES.includes(w)) return w;
    return MEMORY_KIND_WORDS[w] || 'experience';
}
export const TRUTHS = Object.freeze(['true', 'false', 'unknown']);
export const DATE_PRECISIONS = Object.freeze(['exact', 'day', 'month', 'year', 'season', 'vague', 'unknown']);
export const AWARENESS = Object.freeze(['full', 'partial', 'suspicion', 'rumor']);
export const METHODS = Object.freeze(['participant', 'witness', 'told', 'inference', 'document', 'rumor', 'background', 'creator']);
export const KNOWLEDGE_STATUS = Object.freeze(['current', 'superseded']);
export const KNOWN_FROM = Object.freeze(['background', 'story']);
export const SOURCE_TYPES = Object.freeze(['chat', 'hand', 'import', 'activity', 'tie', 'identity', 'kin']);
/** What a story change to a family tree or a circle can be (cognition-kin-story-core.js). */
export const KIN_OPS = Object.freeze(['birth', 'adopted', 'partner', 'death', 'join', 'leave', 'conflict', 'truce']);

/** Where a player ID starts. The rest is the persona's key (SillyTavern's avatar file name). */
export const PLAYER_PREFIX = 'player:';
/**
 * Someone with no card, named where a record says who said or told something ("npc:The ferryman").
 * Never a holder: only a name to show.
 */
export const UNLISTED_PREFIX = 'npc:';

/* ---- small helpers ------------------------------------------------------------------- */

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
export const str = (v, max = TEXT.summary) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
/** How warm one side feels toward the other, -100 (hostile) to 100 (devoted), or null when nothing says (Jessica, Jan 1: the orbit). */
const warmthOf = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.max(-100, Math.min(100, Math.round(Number(v)))));

/** A short list of short words, lower-cased, without repeats. */
export function tagList(v, max = 8) {
    const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
    const out = [];
    for (const t of raw) {
        const tag = str(t, TEXT.tag).toLowerCase();
        if (tag && !out.includes(tag)) out.push(tag);
    }
    return out.slice(0, max);
}

/** A list of IDs, without blanks or repeats. */
export function idList(v, max = 40) {
    const raw = Array.isArray(v) ? v : [];
    const out = [];
    for (const x of raw) {
        const id = str(x, 120);
        if (id && !out.includes(id)) out.push(id);
    }
    return out.slice(0, max);
}

/**
 * Words someone said, kept verbatim for a key moment: { speaker, text }. speaker is a character
 * ID, or '' when the line is unattributed. A plain string is read as an unattributed quote.
 */
export function quoteList(v, max = 4) {
    const out = [];
    for (const q of Array.isArray(v) ? v : []) {
        const item = typeof q === 'string' ? { speaker: '', text: q } : isObj(q) ? { speaker: q.speaker, text: q.text } : null;
        const text = item ? str(item.text, TEXT.quote) : '';
        if (!text || out.some(x => x.text === text)) continue;
        out.push({ speaker: str(item.speaker, 120), text });
    }
    return out.slice(0, max);
}

/** Which messages a record was read from, for records that cover a stretch of the chat (a scene). */
function spanOf(v) {
    if (!isObj(v)) return null;
    const from = Number.isInteger(v.from) && v.from >= 0 ? v.from : null;
    const to = Number.isInteger(v.to) && v.to >= 0 ? v.to : from;
    return from === null ? null : { from: Math.min(from, to), to: Math.max(from, to) };
}

let counter = 0;
/** A new record ID with a kind prefix: ev_, kn_, mem_, rel_, mo_. */
export function newId(prefix, rng = Math.random, now = Date.now()) {
    counter = (counter + 1) % 1296;
    return `${prefix}_${now.toString(36)}${counter.toString(36).padStart(2, '0')}${Math.floor(rng() * 1296).toString(36).padStart(2, '0')}`;
}

export const playerId = (personaKey) => `${PLAYER_PREFIX}${str(personaKey, 200) || 'default'}`;
export const isPlayerId = (id) => String(id || '').startsWith(PLAYER_PREFIX);

/* ---- source -------------------------------------------------------------------------- */

/**
 * Where a record came from. type chat: a read of one message's swipe (key "messageId:swipeId",
 * with the message's send date so a delete earlier in the chat cannot confuse it). hand: made or
 * fixed by hand. import: brought in from a file. activity: left by a finished activity. tie: set
 * from a known tie on a character's profile. identity: kept in step with a hidden identity's link.
 *
 * hand with a key: an entry put right under its reply (cognition-fix-core.js). It is the person's own wording, and
 * still that reply's: a swipe, a regenerate or a delete takes it back with the rest. hand without one is nobody's but theirs.
 */
export function normalizeSource(raw) {
    const s = isObj(raw) ? raw : {};
    const type = oneOf(s.type, SOURCE_TYPES, 'hand');
    const out = { type };
    if (type === 'chat' || (type === 'hand' && s.key && Number.isInteger(s.messageId))) {
        out.messageId = Number.isInteger(s.messageId) && s.messageId >= 0 ? s.messageId : null;
        out.swipeId = int(s.swipeId, 0, 100000, 0);
        out.key = str(s.key, 60) || (out.messageId === null ? '' : `${out.messageId}:${out.swipeId}`);
        out.sendDate = str(s.sendDate, 60);
    } else if (s.key) {
        out.key = str(s.key, 260);
    }
    // The activity's name, on a view it changed.
    if (type === 'activity' && s.label) out.label = str(s.label, 80);
    return out;
}

/** Whether a record was put right by hand under the reply it was read from, and so goes and comes back with that reply. */
export const fixedInReply = (r) => r?.source?.type === 'hand' && Boolean(r.source.key);

export const readKey = (messageId, swipeId) => `${messageId}:${swipeId ?? 0}`;

function stamp(r, now) {
    const created = num(r.created_at, now);
    return { created_at: created, updated_at: Math.max(created, num(r.updated_at, created)) };
}

/* ---- the four kinds ------------------------------------------------------------------ */

/** The fields of a family tree event that were changed by hand. */
export const KIN_HAND_FIELDS = ['summary', 'participants', 'secret', 'by'];
const handFields = (x) => (Array.isArray(x) ? [...new Set(x.filter(f => KIN_HAND_FIELDS.includes(f)))] : []);

export function normalizeEvent(raw, now = Date.now()) {
    const r = isObj(raw) ? raw : {};
    const secretOwners = idList(r.secret?.owners ?? (r.secret === true ? r.participants : []));
    return {
        id: str(r.id, 60) || newId('ev'),
        kind: oneOf(r.kind, EVENT_KINDS, 'event'),
        summary: str(r.summary),
        /** A longer account, when the summary is not enough (a scene read for recall). */
        narrative: str(r.narrative, TEXT.narrative),
        quotes: quoteList(r.quotes),
        /** The messages it was read from, when it covers more than one. */
        span: spanOf(r.span),
        date: str(r.date, TEXT.date),
        date_precision: oneOf(r.date_precision, DATE_PRECISIONS, r.date ? 'day' : 'unknown'),
        place: str(r.place, TEXT.short),
        participants: idList(r.participants),
        witnesses: (Array.isArray(r.witnesses) ? r.witnesses : []).filter(isObj).map(w => ({
            id: str(w.id, 120), part: str(w.part, TEXT.short),
        })).filter(w => w.id).slice(0, 40),
        /** Who it was done to or near but who did not know it happened (asleep, hidden from). */
        unaware: idList(r.unaware),
        secret: r.secret && (secretOwners.length || r.secret === true || isObj(r.secret)) ? { owners: secretOwners } : null,
        truth: oneOf(r.truth, TRUTHS, 'true'),
        /** For a claim: who said it. */
        by: str(r.by, 120),
        /** For a claim: the event it is about, when there is one. */
        about: str(r.about, 60),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: normalizeSource(r.source),
        // A family tree event: what was changed by hand, which its next sync leaves as it is (cognition-kin-story-core.js#editKinByHand).
        ...(handFields(r.hand).length ? { hand: handFields(r.hand) } : {}),
        ...stamp(r, now),
    };
}

export function normalizeKnowledge(raw, now = Date.now()) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60) || newId('kn'),
        holder: str(r.holder, 120),
        event_id: str(r.event_id, 60),
        awareness: oneOf(r.awareness, AWARENESS, 'full'),
        believed_version: str(r.believed_version),
        method: oneOf(r.method, METHODS, 'witness'),
        source_char: str(r.source_char, 120),
        confidence: int(r.confidence, 0, 100, 80),
        since: { story_order: int(r.since?.story_order, 0, 1e9, 0), date: str(r.since?.date, TEXT.date) },
        status: oneOf(r.status, KNOWLEDGE_STATUS, 'current'),
        explanation: str(r.explanation, TEXT.explanation),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: normalizeSource(r.source),
        ...stamp(r, now),
    };
}

export function normalizeMemory(raw, now = Date.now()) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60) || newId('mem'),
        holder: str(r.holder, 120),
        event_id: str(r.event_id, 60),
        title: str(r.title ?? r.name, TEXT.title),
        /** What it is about (MEMORY_KINDS), or its shape (scene, understanding). See memoryKind. */
        type: memoryKind(r.type ?? r.kind),
        /** Kept from before the ten kinds (an old type like moment, fact or habit): "Sort old memories" can sort it. */
        unsorted: r.unsorted === true || isOldKind(r.type ?? r.kind),
        summary: str(r.summary),
        /** The holder's own fuller account, in the third person from their side. */
        narrative: str(r.narrative, TEXT.narrative),
        importance: int(r.importance, 0, 100, 50),
        emotional_intensity: int(r.emotional_intensity, 0, 100, 30),
        emotions: tagList(r.emotions),
        triggers: tagList(r.triggers, 12),
        /** Words said at the moment, verbatim, with who said them: the "important quotes" of the original plan. */
        quotes: quoteList(r.quotes ?? r.important_quotes, 8),
        /** For an understanding: the memories it sums up (they stay as they are). */
        covers: idList(r.covers),
        /** How the memory still changes the holder (the original plan's persistent impact). */
        impact: str(r.impact ?? r.persistent_impact, TEXT.short),
        /** What led to it, in one line (Jessie, Dec 18: VectFox shows cause and result). */
        cause: str(r.cause, TEXT.short),
        /** What came of it right after, in one line. */
        result: str(r.result, TEXT.short),
        span: spanOf(r.span),
        place: str(r.place, TEXT.short),
        date: str(r.date, TEXT.date),
        pinned: Boolean(r.pinned),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: normalizeSource(r.source),
        ...stamp(r, now),
    };
}

export function normalizeRules(raw) {
    const r = isObj(raw) ? raw : {};
    return {
        platonic: Boolean(r.platonic),
        family: Boolean(r.family),
        /** The two sides feel differently on purpose (Ichigo longs for Seraphina; Seraphina sees a friend): each keeps its own locks. */
        notMutual: Boolean(r.notMutual),
        romance: { on: Boolean(r.romance?.on), stage: str(r.romance?.stage, TEXT.short) },
        gates: { on: Boolean(r.gates?.on), text: str(r.gates?.text, TEXT.summary) },
    };
}

/** Whether the romance track may be used: switched on, and no platonic or family lock. */
export const romanceAllowed = (rules) => Boolean(rules?.romance?.on) && !rules.platonic && !rules.family;

function normalizeState(raw) {
    const r = isObj(raw) ? raw : {};
    return {
        status: str(r.status, TEXT.short),
        stance_tags: tagList(r.stance_tags),
        summary: str(r.summary),
        warmth: warmthOf(r.warmth),
        reason: str(r.reason, TEXT.explanation),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: normalizeSource(r.source),
        at: num(r.at, 0),
    };
}

export function normalizeRelationship(raw, now = Date.now()) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60) || newId('rel'),
        from: str(r.from, 120),
        to: str(r.to, 120),
        status: str(r.status, TEXT.short),
        stance_tags: tagList(r.stance_tags),
        summary: str(r.summary),
        warmth: warmthOf(r.warmth),
        rules: normalizeRules(r.rules),
        known_from: oneOf(r.known_from, KNOWN_FROM, 'story'),
        /** Earlier states, oldest first, so a superseded status keeps its history. */
        history: (Array.isArray(r.history) ? r.history : []).map(normalizeState).slice(-CAPS.historyPerRelationship),
        /** The read that last changed the state, so its undo knows whether it still owns it. */
        changed_by: str(r.changed_by, 60),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: normalizeSource(r.source),
        ...stamp(r, now),
    };
}

export function normalizeMoment(raw, now = Date.now()) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60) || newId('mo'),
        from: str(r.from, 120),
        to: str(r.to, 120),
        text: str(r.text),
        stance_tags: tagList(r.stance_tags),
        event_id: str(r.event_id, 60),
        date: str(r.date, TEXT.date),
        /** Where it happened: the place of its event, else of the message it was read from. */
        place: str(r.place, TEXT.short),
        /** A first meeting, a known tie or a fix kept by hand: kept when the cap trims. */
        pinned: Boolean(r.pinned),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: normalizeSource(r.source),
        ...stamp(r, now),
    };
}

/**
 * A story change to a world's family tree or circles, kept in this chat only and laid over the
 * world's canon. People and circles go by name, so a change reads the same in another chat or
 * after a card transfer. See cognition-kin-story-core.js.
 */
export function normalizeKinChange(raw, now = Date.now()) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60) || newId('kc'),
        world: str(r.world, 120),
        op: oneOf(r.op, KIN_OPS, 'partner'),
        who: str(r.who, TEXT.name),
        with: str(r.with, TEXT.name),
        name: str(r.name, TEXT.name),
        circle: str(r.circle, TEXT.name),
        kind: str(r.kind, 20),
        role: str(r.role, 60),
        // A conflict's heat (op 'conflict'): low, medium or high.
        heat: oneOf(r.heat, ['low', 'medium', 'high', ''], ''),
        words: oneOf(r.words, ['m', 'f', 'n'], 'n'),
        note: str(r.note, TEXT.short),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: normalizeSource(r.source),
        ...stamp(r, now),
    };
}

function normalizeRead(raw) {
    const r = isObj(raw) ? raw : {};
    return {
        key: str(r.key, 60),
        pass: str(r.pass, 20) || 'light',
        ...(r.label ? { label: str(r.label, 80) } : {}),
        messageId: Number.isInteger(r.messageId) ? r.messageId : null,
        swipeId: int(r.swipeId, 0, 100000, 0),
        sendDate: str(r.sendDate, 60),
        at: num(r.at, 0),
        added: (Array.isArray(r.added) ? r.added : []).filter(isObj)
            .map(a => ({ kind: str(a.kind, 20), id: str(a.id, 60) })).filter(a => a.kind && a.id),
        changed: (Array.isArray(r.changed) ? r.changed : []).filter(isObj)
            .map(c => ({ id: str(c.id, 60), before: isObj(c.before) ? normalizeState(c.before) : null, rules: isObj(c.rules) ? normalizeRules(c.rules) : null }))
            .filter(c => c.id),
        /** Knowledge rows this read marked out of date (a belief corrected), with the row that replaced each. */
        superseded: (Array.isArray(r.superseded) ? r.superseded : []).filter(isObj)
            .map(x => ({ id: str(x.id, 60), by: str(x.by, 60) })).filter(x => x.id),
        /** Loops this read settled, with how each stood before. */
        closed: (Array.isArray(r.closed) ? r.closed : []).filter(isObj)
            .map(x => ({ id: str(x.id, 60), before: isObj(x.before) ? { status: str(x.before.status, 20) || 'open', why: str(x.before.why, TEXT.short), closed_order: int(x.before.closed_order, 0, 1e9, 0) } : null }))
            .filter(x => x.id),
        /** What else it moved on, with the value before and after: the story's day, someone's pronouns, how fresh an older loop is. */
        moved: (Array.isArray(r.moved) ? r.moved : []).filter(x => isObj(x) && MOVES[x.what])
            .map(x => ({ what: x.what, id: str(x.id, 120), from: MOVES[x.what].norm(x.from), to: MOVES[x.what].norm(x.to) })),
        /** Loops of earlier replies that had to make room for its own, as they were. */
        pruned: (Array.isArray(r.pruned) ? r.pruned : []).filter(l => isObj(l) && l.id).map(l => normalizeStoredLoop(l)),
    };
}

const plainDay = (c) => (isPlainClock(c) ? { day: c.day, kind: c.kind } : { day: '', kind: '' });
const loopField = (field) => ({
    norm: (v) => int(v, -1, 1e9, 0),
    get: (s, id) => getRecord(s, 'loop', id)?.[field],
    set: (s, id, v) => { const l = getRecord(s, 'loop', id); if (l) l[field] = v; },
});
/** How many of the newest reads keep how fresh older loops were, and which had to make room. */
const MOVES_KEPT = 24;
/** What a read moves on besides its entries, and how each is read and put back. */
const MOVES = Object.freeze({
    clock: { norm: plainDay, get: (s) => plainDay(s.clock), set: (s, id, v) => { s.clock = { ...v }; } },
    pronouns: { norm: (v) => pronounKey(v), get: (s, id) => s.pronouns?.[id] || '', set: (s, id, v) => { if (v) s.pronouns[id] = v; else delete s.pronouns[id]; } },
    touched: loopField('touched'),
    seen_msg: loopField('seen_msg'),
});

/* ---- the tidy log ---------------------------------------------------------------------- */

/** How many applied tidy-ups (merges, out-of-date notes, understandings) can be undone. */
export const TIDY_LOG = 20;

/** The tidy log, repaired: each entry keeps what it removed, what it changed (as before) and what it added. */
export function normalizeTidy(raw) {
    return (Array.isArray(raw) ? raw : []).filter(isObj).map(t => ({
        at: num(t.at, 0),
        label: str(t.label, TEXT.short),
        removed: (Array.isArray(t.removed) ? t.removed : []).filter(isObj)
            .map(x => ({ kind: str(x.kind, 20), record: isObj(x.record) ? x.record : null })).filter(x => x.kind && x.record?.id),
        changed: (Array.isArray(t.changed) ? t.changed : []).filter(isObj)
            .map(x => ({ kind: str(x.kind, 20), before: isObj(x.before) ? x.before : null })).filter(x => x.kind && x.before?.id),
        added: (Array.isArray(t.added) ? t.added : []).filter(isObj)
            .map(x => ({ kind: str(x.kind, 20), id: str(x.id, 60) })).filter(x => x.kind && x.id),
    })).slice(-TIDY_LOG);
}

/* ---- the store ----------------------------------------------------------------------- */

/** A loop, repaired for the store: an ID and a source of the store's own shapes. */
function normalizeStoredLoop(raw, now = Date.now()) {
    const l = normalizeLoop(raw, now);
    l.id = l.id || newId('lp');
    l.source = normalizeSource(l.source);
    return l;
}

/** A gain or loss, between two circles or of one person with a circle, with what the store keeps for every record. */
const storedAs = (norm) => (raw, now = Date.now()) => {
    const r = isObj(raw) ? raw : {};
    return { ...norm(r), story_order: int(r.story_order, 0, 1e9, 0), source: normalizeSource(r.source), ...stamp(r, now) };
};

export const KINDS = Object.freeze({
    event: { list: 'events', norm: normalizeEvent, prefix: 'ev' },
    knowledge: { list: 'knowledge', norm: normalizeKnowledge, prefix: 'kn' },
    memory: { list: 'memories', norm: normalizeMemory, prefix: 'mem' },
    relationship: { list: 'relationships', norm: normalizeRelationship, prefix: 'rel' },
    moment: { list: 'moments', norm: normalizeMoment, prefix: 'mo' },
    kinChange: { list: 'kinChanges', norm: normalizeKinChange, prefix: 'kc' },
    loop: { list: 'loops', norm: normalizeStoredLoop, prefix: 'lp' },
    standing: { list: 'standing', norm: storedAs(normalizeStandingChange), prefix: 'st' },
    reputation: { list: 'reputation', norm: storedAs(normalizeReputationChange), prefix: 'rp' },
    death: { list: 'deaths', norm: storedAs(normalizeDeath), prefix: 'de' },
});

export function emptyStore() {
    return { version: SCHEMA_VERSION, order: 0, events: [], knowledge: [], memories: [], relationships: [], moments: [], kinChanges: [], loops: [], standing: [], standingBase: [], reputation: [], reputationBase: [], deaths: [], reads: [], tidy: [], archive: emptyArchive(), pronouns: {}, clock: { day: '', kind: '' }, readKeys: [], lastDate: '', threadsMoved: false, feelings: {}, names: {}, datesFixed: false, redatesChecked: false, placesFilled: false, quotesSpoken: false, soFar: { parts: [] }, backstoryOff: [], kinOff: [], important: [], meetings: [] };
}

/* ---- the memory file's index ---------------------------------------------------------- */

/*
 * A long chat's older memories live in a file of their own (cognition-archive-core.js). The chat
 * keeps a line for each of them here: what they are searched by (the summary and triggers, the same
 * text as before, so their vectors stay as they are) and what ranks them. The whole memory, with its
 * account and quotes, is read from the file when the story needs it.
 */
/* ---- pronouns ------------------------------------------------------------------------ */

/*
 * Each person's pronouns as the story shows them ('m' he, 'f' she, 'n' they), by ID. The light pass
 * notes them, and they let a stray he or she in a reading be rewritten as the one name it can mean,
 * so the reading is kept instead of dropped. Saved texts still name everyone.
 */
/** The story clock a chat counts loop days by (see advanceClock). */
const isPlainClock = (c) => Boolean(c) && typeof c.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.day) && (c.kind === 'scene' || c.kind === 'real');

const PRONOUN_KEYS = Object.freeze({ he: 'm', him: 'm', his: 'm', m: 'm', male: 'm', she: 'f', her: 'f', hers: 'f', f: 'f', female: 'f', they: 'n', them: 'n', n: 'n' });

/** 'm', 'f', 'n' or '' from "he", "she/her", "they" and the like. */
export function pronounKey(v) {
    const w = String(v ?? '').trim().toLowerCase().split(/[\s/,]+/)[0] || '';
    return PRONOUN_KEYS[w] || '';
}

export function normalizePronouns(raw) {
    const out = {};
    if (!isObj(raw)) return out;
    for (const [id, v] of Object.entries(raw)) {
        const k = pronounKey(v);
        if (id && k) out[id] = k;
    }
    return out;
}

/** Notes the pronouns a reading gave ({ C1: "he", P: "she" }), for the people of its table. */
export function learnPronouns(store, given, table) {
    if (!isObj(given) || !table) return 0;
    if (!isObj(store.pronouns)) store.pronouns = {};
    let n = 0;
    for (const [short, v] of Object.entries(given)) {
        const id = table.real(short);
        const k = pronounKey(v);
        if (!id || !k || store.pronouns[id] === k) continue;
        store.pronouns[id] = k;
        n++;
    }
    return n;
}

/** A name to 'm', 'f' or '' (they, or not known), for the pronoun check. */
export function genderLookup(store, roster) {
    return (name) => {
        const id = roster?.idOf?.(name);
        const k = id ? store?.pronouns?.[id] : '';
        return k === 'm' || k === 'f' ? k : '';
    };
}

export function emptyArchive() {
    return { file: '', index: [] };
}

/** One memory's line in the index. */
export function normalizeIndexEntry(raw) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60),
        holder: str(r.holder, 120),
        title: str(r.title, TEXT.title),
        summary: str(r.summary),
        triggers: tagList(r.triggers, 12),
        importance: int(r.importance, 0, 100, 50),
        emotional_intensity: int(r.emotional_intensity, 0, 100, 30),
        story_order: int(r.story_order, 0, 1e9, 0),
        updated_at: num(r.updated_at, 0),
        date: str(r.date, TEXT.date),
        place: str(r.place, TEXT.short),
        /** Kept or changed by hand: a taken-back read leaves it, as it does in the chat. */
        hand: r.hand === true,
    };
}

/** The index line of a whole memory. */
export function indexEntryOf(m) {
    return normalizeIndexEntry({ ...m, hand: m?.source?.type === 'hand' && !fixedInReply(m) });
}

/** The file's name and its index, repaired. Index lines are unique, and never the player's. */
export function normalizeArchive(raw) {
    const r = isObj(raw) ? raw : {};
    const file = /^[A-Za-z0-9_-]+\.json$/.test(String(r.file || '')) ? String(r.file) : '';
    const seen = new Set();
    const index = [];
    for (const item of Array.isArray(r.index) ? r.index : []) {
        const e = normalizeIndexEntry(item);
        if (!e.id || !e.holder || isPlayerId(e.holder) || seen.has(e.id)) continue;
        seen.add(e.id);
        index.push(e);
    }
    return { file, index };
}

/** Takes one memory out of the index. Returns whether it was there. */
export function dropFromIndex(store, id) {
    const index = store?.archive?.index;
    if (!Array.isArray(index)) return false;
    const at = index.findIndex(e => e.id === id);
    if (at === -1) return false;
    index.splice(at, 1);
    return true;
}

/** The whole store, repaired. Safe on undefined and on garbage. Keeps IDs unique per kind. */
export function normalizeStore(raw, now = Date.now()) {
    const r = isObj(raw) ? raw : {};
    const out = emptyStore();
    out.version = SCHEMA_VERSION;
    let maxOrder = int(r.order, 0, 1e9, 0);
    for (const [, k] of Object.entries(KINDS)) {
        const seen = new Set();
        for (const item of Array.isArray(r[k.list]) ? r[k.list] : []) {
            const rec = k.norm(item, now);
            if (seen.has(rec.id)) continue;
            seen.add(rec.id);
            out[k.list].push(rec);
            maxOrder = Math.max(maxOrder, rec.story_order || 0);
        }
    }
    // One relationship per direction.
    const pairs = new Set();
    out.relationships = out.relationships.filter(rel => {
        if (!rel.from || !rel.to || rel.from === rel.to) return false;
        const k = `${rel.from}>${rel.to}`;
        if (pairs.has(k)) return false;
        pairs.add(k);
        return true;
    });
    // The player never holds knowledge or memories.
    out.knowledge = out.knowledge.filter(k => k.holder && !isPlayerId(k.holder));
    out.memories = out.memories.filter(m => m.holder && !isPlayerId(m.holder));
    out.moments = out.moments.filter(m => m.from && m.to && m.from !== m.to);
    out.standing = out.standing.filter(x => x.a && x.b && x.delta);
    out.standingBase = normalizeStandingBase(r.standingBase);
    out.reputation = out.reputation.filter(x => x.who && x.circle && x.delta);
    out.reputationBase = normalizeReputationBase(r.reputationBase);
    out.deaths = out.deaths.filter(x => x.who);
    const reads = (Array.isArray(r.reads) ? r.reads : []).map(normalizeRead).filter(x => x.key);
    out.readKeys = [...new Set([
        ...(Array.isArray(r.readKeys) ? r.readKeys : []).filter(k => typeof k === 'string' && k.length <= 80),
        ...reads.slice(0, Math.max(0, reads.length - CAPS.reads)).map(markOf),
    ])].slice(-CAPS.readKeys);
    out.reads = reads.slice(-CAPS.reads);
    out.tidy = normalizeTidy(r.tidy);
    // A memory both in the chat and in the file's index is the one in the chat.
    out.archive = normalizeArchive(r.archive);
    const inChat = new Set(out.memories.map(m => m.id));
    out.archive.index = out.archive.index.filter(e => !inChat.has(e.id));
    for (const e of out.archive.index) maxOrder = Math.max(maxOrder, e.story_order || 0);
    out.order = maxOrder;
    out.pronouns = normalizePronouns(r.pronouns);
    out.clock = isPlainClock(r.clock) ? { day: r.clock.day, kind: r.clock.kind } : { day: '', kind: '' };
    out.lastDate = str(r.lastDate, TEXT.date);
    out.threadsMoved = r.threadsMoved === true;
    // The name each ID goes by, so people are found again when the chat moves to an install where their cards have other IDs.
    out.names = {};
    for (const [id, name] of Object.entries(r.names && typeof r.names === 'object' && !Array.isArray(r.names) ? r.names : {}).slice(0, 1000)) if (str(name, TEXT.name)) out.names[str(id, 100)] = str(name, TEXT.name);
    out.datesFixed = r.datesFixed === true;
    out.quotesSpoken = r.quotesSpoken === true;
    out.redatesChecked = r.redatesChecked === true;
    // The places of what was kept before Cognition took them from the scene header, filled in once (cognition-place-core.js).
    out.placesFilled = r.placesFilled === true;
    out.soFar = normalizeSoFar(r.soFar);
    out.feelings = normalizeFeelings(r.feelings);
    // Backstory on people's cards that this chat leaves out (cognition-backstory-core.js).
    out.backstoryOff = [...new Set((Array.isArray(r.backstoryOff) ? r.backstoryOff : []).filter(id => typeof id === 'string' && id.length <= 260))].slice(0, 2000);
    // Family tree secrets and cover stories taken from one person by hand, as "key|holder" (cognition-kin-story-core.js).
    /** Scenes marked important by hand, by their key (cognition-scenes-core.js). */
    out.important = [...new Set((Array.isArray(r.important) ? r.important : []).filter(k => typeof k === 'string' && k && k.length <= 400))].slice(0, 2000);
    /** Where two people first met, marked by hand: `${sceneKey}|${a}+${b}`, the pair in order. */
    out.meetings = [...new Set((Array.isArray(r.meetings) ? r.meetings : []).filter(k => typeof k === 'string' && k.includes('|') && k.length <= 700))].slice(0, 2000);
    out.kinOff = [...new Set((Array.isArray(r.kinOff) ? r.kinOff : []).filter(id => typeof id === 'string' && id.length <= 400))].slice(0, 5000);
    return out;
}

/** The next story order. Every kept record takes one, so the newest is always the largest. */
export function nextOrder(store) {
    store.order = (store.order || 0) + 1;
    return store.order;
}

export function listOf(store, kind) {
    const k = KINDS[kind];
    if (!k) throw new Error(`Unknown record kind: ${kind}`);
    return store[k.list];
}

export function getRecord(store, kind, id) {
    return listOf(store, kind).find(r => r.id === id) || null;
}

/* ---- caps ---------------------------------------------------------------------------- */

const byHand = (r) => r.source?.type === 'hand';

/** Drops the least important, oldest model-made records of one holder past a cap. Returns the dropped IDs. */
function trimByHolder(list, holder, cap, weight) {
    const mine = list.filter(r => r.holder === holder);
    if (mine.length <= cap) return [];
    const removable = mine.filter(r => !byHand(r) && !r.pinned)
        .sort((a, b) => weight(a) - weight(b) || a.story_order - b.story_order);
    const drop = new Set(removable.slice(0, mine.length - cap).map(r => r.id));
    return [...drop];
}

/**
 * Applies every cap. Returns what was dropped, by kind, so a caller can log it.
 * memoryCap: memories per character kept in the chat. Where the memory file takes the older ones,
 * the caller passes CAPS.memoriesInChatAtMost, so that only a file that cannot be written drops any.
 */
export function applyCaps(store, { memoryCap = CAPS.memoriesPerHolder } = {}) {
    const dropped = { event: [], knowledge: [], memory: [], moment: [] };
    // Nothing is dropped here: the oldest gains and losses with circles are added up.
    foldStanding(store);
    foldReputation(store);
    for (const holder of new Set(store.memories.map(m => m.holder))) {
        dropped.memory.push(...trimByHolder(store.memories, holder, memoryCap, m => m.importance + m.emotional_intensity / 2));
    }
    for (const holder of new Set(store.knowledge.map(k => k.holder))) {
        dropped.knowledge.push(...trimByHolder(store.knowledge, holder, CAPS.knowledgePerHolder, k => (k.status === 'current' ? 100 : 0) + k.confidence / 2));
    }
    const dirs = new Set(store.moments.map(m => `${m.from}>${m.to}`));
    for (const dir of dirs) {
        const mine = store.moments.filter(m => `${m.from}>${m.to}` === dir);
        if (mine.length <= CAPS.momentsPerDirection) continue;
        const removable = mine.filter(m => !m.pinned && !byHand(m)).sort((a, b) => a.story_order - b.story_order);
        dropped.moment.push(...removable.slice(0, mine.length - CAPS.momentsPerDirection).map(m => m.id));
    }
    if (store.events.length > CAPS.events) {
        const linked = new Set([...store.knowledge, ...store.memories, ...store.moments].map(r => r.event_id).filter(Boolean));
        const removable = store.events.filter(e => !linked.has(e.id) && !byHand(e)).sort((a, b) => a.story_order - b.story_order);
        dropped.event.push(...removable.slice(0, store.events.length - CAPS.events).map(e => e.id));
    }
    for (const [kind, ids] of Object.entries(dropped)) {
        if (!ids.length) continue;
        const gone = new Set(ids);
        const list = KINDS[kind].list;
        store[list] = store[list].filter(r => !gone.has(r.id));
    }
    return dropped;
}

/* ---- adding, editing, removing ------------------------------------------------------- */

/**
 * Keeps one new record. The store hands out its story order (unless the record brings one, as
 * an import does) and its ID when it has none or the ID is taken.
 * @returns {object} The kept record.
 */
export function addRecord(store, kind, raw, { now = Date.now(), keepOrder = false } = {}) {
    const k = KINDS[kind];
    if (!k) throw new Error(`Unknown record kind: ${kind}`);
    const list = store[k.list];
    const rec = k.norm({ ...raw, created_at: now, updated_at: now }, now);
    if (!raw?.id || list.some(r => r.id === rec.id)) rec.id = newId(k.prefix);
    rec.story_order = keepOrder && rec.story_order ? rec.story_order : nextOrder(store);
    if (keepOrder) store.order = Math.max(store.order, rec.story_order);
    if ((kind === 'knowledge' || kind === 'memory') && isPlayerId(rec.holder)) {
        throw new Error('The player holds no knowledge or memories.');
    }
    if (kind === 'relationship') {
        if (!rec.from || !rec.to || rec.from === rec.to) throw new Error('A relationship needs two different people.');
        if (findRelationship(store, rec.from, rec.to)) throw new Error('That relationship already exists.');
    }
    list.push(rec);
    return rec;
}

/** Changes a record in place. ID, kind, creation time and story order stay. */
export function editRecord(store, kind, id, patch, { now = Date.now() } = {}) {
    const k = KINDS[kind];
    const rec = getRecord(store, kind, id);
    if (!rec) return null;
    const next = k.norm({ ...rec, ...patch, id: rec.id, created_at: rec.created_at, story_order: rec.story_order, updated_at: now }, now);
    Object.assign(rec, next);
    return rec;
}

/**
 * Removes a record. Removing an event also removes the knowledge rows that point at it, and
 * unlinks memories and moments (they stay, as the holder's own recollection). Removing a
 * relationship removes its moments.
 */
export function removeRecord(store, kind, id, { keepMoments = false } = {}) {
    const k = KINDS[kind];
    const list = store[k.list];
    const at = list.findIndex(r => r.id === id);
    // A memory kept in the chat's memory file goes from its index; the file forgets it on its next write.
    if (at === -1) return kind === 'memory' ? dropFromIndex(store, id) : false;
    const [rec] = list.splice(at, 1);
    if (kind === 'event') {
        store.knowledge = store.knowledge.filter(r => r.event_id !== id);
        for (const r of [...store.memories, ...store.moments]) if (r.event_id === id) r.event_id = '';
    }
    if (kind === 'relationship' && !keepMoments) {
        store.moments = store.moments.filter(m => !(m.from === rec.from && m.to === rec.to));
    }
    return true;
}

/** Removes every record that points at one character (the "forget this person" action). */
export function forgetCharacter(store, id) {
    const touches = (r) => r.holder === id || r.from === id || r.to === id;
    let n = 0;
    for (const list of ['knowledge', 'memories', 'relationships', 'moments']) {
        const before = store[list].length;
        store[list] = store[list].filter(r => !touches(r));
        n += before - store[list].length;
    }
    if (Array.isArray(store.archive?.index)) {
        const before = store.archive.index.length;
        store.archive.index = store.archive.index.filter(e => e.holder !== id);
        n += before - store.archive.index.length;
    }
    const loops = store.loops.length;
    store.loops = store.loops.filter(l => l.owes !== id);
    n += loops - store.loops.length;
    for (const l of store.loops) {
        if (l.to === id) l.to = '';
        l.aware = l.aware.filter(a => a !== id);
    }
    for (const e of store.events) {
        e.participants = e.participants.filter(p => p !== id);
        e.witnesses = e.witnesses.filter(w => w.id !== id);
        if (e.secret) e.secret.owners = e.secret.owners.filter(o => o !== id);
    }
    return n;
}

/* ---- relationships ------------------------------------------------------------------- */

export function findRelationship(store, from, to) {
    return store.relationships.find(r => r.from === from && r.to === to) || null;
}

/** Both directions of a pair: [from's view of to, to's view of from], either may be null. */
export function pairOf(store, a, b) {
    return [findRelationship(store, a, b), findRelationship(store, b, a)];
}

export function momentsOf(store, from, to) {
    return store.moments.filter(m => m.from === from && m.to === to).sort((a, b) => a.story_order - b.story_order);
}

/**
 * Sets a relationship's state (status, stance tags, summary), keeping the old state in its
 * history. Creates the relationship when it does not exist yet.
 * @returns {{ rel: object, before: object|null, created: boolean }}
 */
export function setRelationshipState(store, from, to, state, { now = Date.now(), source = { type: 'hand' }, knownFrom = null, reason = '' } = {}) {
    let rel = findRelationship(store, from, to);
    let created = false;
    let before = null;
    if (!rel) {
        rel = addRecord(store, 'relationship', { from, to, known_from: knownFrom || 'story', source }, { now });
        created = true;
    } else {
        before = normalizeState({ status: rel.status, stance_tags: rel.stance_tags, summary: rel.summary, warmth: rel.warmth, story_order: rel.story_order, source: rel.source, at: rel.updated_at });
        if (before.status || before.summary || before.stance_tags.length) {
            rel.history.push(before);
            if (rel.history.length > CAPS.historyPerRelationship) rel.history.splice(0, rel.history.length - CAPS.historyPerRelationship);
        }
    }
    if ('status' in state) rel.status = str(state.status, TEXT.short);
    if ('stance_tags' in state) rel.stance_tags = tagList(state.stance_tags);
    if ('summary' in state) rel.summary = str(state.summary);
    if ('warmth' in state) rel.warmth = warmthOf(state.warmth);
    if (knownFrom) rel.known_from = oneOf(knownFrom, KNOWN_FROM, rel.known_from);
    rel.source = normalizeSource(source);
    rel.changed_by = rel.source.key || '';
    rel.updated_at = now;
    if (!created) rel.story_order = nextOrder(store);
    if (reason && rel.history.length) rel.history[rel.history.length - 1].reason = rel.history[rel.history.length - 1].reason || '';
    return { rel, before, created };
}

/** Puts a relationship back to a state it had (an undo). The state being undone is not kept in the history. */
export function restoreRelationshipState(store, id, before) {
    const rel = getRecord(store, 'relationship', id);
    if (!rel || !before) return false;
    rel.status = before.status;
    rel.stance_tags = [...before.stance_tags];
    rel.summary = before.summary;
    rel.warmth = warmthOf(before.warmth);
    rel.source = normalizeSource(before.source);
    // The state belongs to whoever set it: when that reply goes as well, its undo has to find it.
    rel.changed_by = rel.source.key || '';
    rel.story_order = before.story_order || rel.story_order;
    rel.updated_at = before.at || rel.updated_at;
    const last = rel.history[rel.history.length - 1];
    if (last && last.status === before.status && last.summary === before.summary) rel.history.pop();
    return true;
}

export function setRules(store, id, patch) {
    const rel = getRecord(store, 'relationship', id);
    if (!rel) return null;
    const merged = { ...rel.rules, ...patch };
    if (patch?.romance) merged.romance = { ...rel.rules.romance, ...patch.romance };
    if (patch?.gates) merged.gates = { ...rel.rules.gates, ...patch.gates };
    rel.rules = normalizeRules(merged);
    // A lock switches the romance track off.
    if (rel.rules.platonic || rel.rules.family) rel.rules.romance.on = false;
    return rel.rules;
}

/* ---- reads: what one pass over one message added or changed --------------------------- */

/**
 * Starts the bookkeeping for one read. Calling it for a key read before first takes back what
 * that earlier read did, so a re-read replaces rather than adds.
 */
export function beginRead(store, { key, pass = 'light', messageId = null, swipeId = 0, sendDate = '', now = Date.now() }) {
    const k = str(key, 60);
    if (!k) throw new Error('A read needs a key.');
    revertRead(store, k, pass);
    const read = normalizeRead({ key: k, pass, messageId, swipeId, sendDate, at: now });
    store.reads.push(read);
    if (!Array.isArray(store.readKeys)) store.readKeys = [];
    const mark = markOf(read);
    if (store.readKeys.includes(mark)) store.readKeys = store.readKeys.filter(x => x !== mark);
    if (store.reads.length > CAPS.reads) {
        // The oldest reads' undo is let go, but they stay marked as read, so a re-read never reads
        // (and keeps) those messages twice.
        const gone = store.reads.splice(0, store.reads.length - CAPS.reads);
        store.readKeys.push(...gone.map(markOf));
        if (store.readKeys.length > CAPS.readKeys) store.readKeys.splice(0, store.readKeys.length - CAPS.readKeys);
    }
    return read;
}

const markOf = (read) => `${read.key}|${read.pass}`;

/** Whether a message's pass was read, even if its undo was let go since. */
export function wasRead(store, key, pass) {
    return Boolean(findRead(store, key, pass)) || (Array.isArray(store.readKeys) && store.readKeys.includes(`${key}|${pass}`));
}

export function findRead(store, key, pass = null) {
    return store.reads.find(r => r.key === key && (pass === null || r.pass === pass)) || null;
}

export function noteAdded(read, kind, id) {
    read.added.push({ kind, id });
}

/** A knowledge row this read marked out of date, and the row (if any) that took its place. */
export function noteSuperseded(store, read, rowId, by = '') {
    const row = getRecord(store, 'knowledge', rowId);
    if (!row || row.status !== 'current') return false;
    row.status = 'superseded';
    read.superseded.push({ id: rowId, by });
    return true;
}

/** Puts back rows marked out of date by one read (all of them, or only those replaced by one row). */
export function restoreSuperseded(store, read, by = null) {
    let n = 0;
    for (const x of [...read.superseded]) {
        if (by !== null && x.by !== by) continue;
        const row = getRecord(store, 'knowledge', x.id);
        if (row && row.status === 'superseded') { row.status = 'current'; n++; }
        read.superseded.splice(read.superseded.indexOf(x), 1);
    }
    return n;
}

/** Settles a loop for this read (kept, broken, dropped or expired), so undoing the read opens it again. */
export function noteClosed(store, read, loopId, how, why = '') {
    const loop = getRecord(store, 'loop', loopId);
    if (!loop || loop.status !== 'open') return false;
    read.closed.push({ id: loopId, before: { status: loop.status, why: loop.why, closed_order: loop.closed_order } });
    loop.status = how;
    loop.why = str(why, TEXT.short);
    loop.closed_order = nextOrder(store);
    return true;
}

function reopenClosed(store, read) {
    let n = 0;
    for (const x of read.closed) {
        const loop = getRecord(store, 'loop', x.id);
        if (!loop || loop.status === 'open' || !x.before) continue;
        Object.assign(loop, x.before);
        n++;
    }
    read.closed = [];
    return n;
}

export function noteChanged(read, relId, before, rules = null) {
    if (read.changed.some(c => c.id === relId)) return;
    read.changed.push({ id: relId, before: before ? normalizeState(before) : null, rules: rules ? normalizeRules(rules) : null });
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** What a read can move on besides its entries, as it is now: taken before the read is applied, for noteMoves. */
export const beforeMoves = (store) => ({ clock: plainDay(store.clock), pronouns: { ...store.pronouns }, loops: structuredClone(store.loops) });

/** Writes on the read what it moved on since `before`, so taking the read back puts that back too. */
export function noteMoves(store, read, before) {
    const note = (what, id, from) => { const to = MOVES[what].get(store, id); if (to !== undefined && !same(from, to)) read.moved.push({ what, id, from, to }); };
    note('clock', '', before.clock);
    for (const id of new Set([...Object.keys(before.pronouns), ...Object.keys(store.pronouns || {})])) note('pronouns', id, before.pronouns[id] || '');
    for (const l of before.loops) {
        if (!getRecord(store, 'loop', l.id)) { read.pruned.push(l); continue; }
        note('touched', l.id, l.touched);
        note('seen_msg', l.id, l.seen_msg);
    }
    // Every reply freshens most open loops: only the newest replies keep that, so a long chat's file stays small.
    for (const r of store.reads.slice(0, -MOVES_KEPT)) { r.pruned = []; r.moved = r.moved.filter(m => m.what === 'clock' || m.what === 'pronouns'); }
}

/** Puts back what a read moved on. Where a later read moved it on from there, that read now goes back to where this one began. */
function undoMoves(store, read) {
    for (const l of read.pruned) {
        if (getRecord(store, 'loop', l.id)) continue;
        const at = store.loops.findIndex(x => x.story_order > l.story_order);
        store.loops.splice(at < 0 ? store.loops.length : at, 0, l);
    }
    const others = store.reads.filter(r => r !== read);
    // A loop this read made is not brought back by a later one that had taken it out.
    for (const r of others) r.pruned = r.pruned.filter(l => l.source?.key !== read.key || l.source.type !== 'chat');
    for (const m of read.moved) {
        const onward = others.find(r => r.moved.some(x => x.what === m.what && x.id === m.id && same(x.from, m.to)));
        if (onward) { onward.moved.find(x => x.what === m.what && x.id === m.id).from = m.from; continue; }
        if (!same(MOVES[m.what].get(store, m.id), m.to)) continue;
        // Later replies go on in the story's day this one brought, so it stays theirs.
        const later = m.what === 'clock' && others.filter(r => r.pass === read.pass && r.messageId > read.messageId).sort((a, b) => a.messageId - b.messageId)[0];
        if (later) later.moved.push(m); else MOVES[m.what].set(store, m.id, m.from);
    }
}

/** Takes one reading's state out of a view it started and others changed since. The next one to change it is the one that started it now. */
function handOnStart(store, rel, key) {
    rel.history = rel.history.filter(h => h.source?.key !== key);
    for (const r of store.reads) {
        const next = r.changed.find(c => c.id === rel.id && c.before?.source?.key === key);
        if (!next) continue;
        r.changed = r.changed.filter(c => c !== next);
        noteAdded(r, 'relationship', rel.id);
    }
}

/**
 * Takes back what one read did: removes what it added and puts the relationships it changed
 * back, as long as nothing later changed them again. With pass null, every pass of that key.
 * @returns {number} How many records were removed or put back.
 */
export function revertRead(store, key, pass = null) {
    let n = 0;
    // A read whose undo was let go can no longer be taken back, but it no longer counts as read.
    if (Array.isArray(store.readKeys)) store.readKeys = store.readKeys.filter(m => !(m.startsWith(`${key}|`) && (pass === null || m === `${key}|${pass}`)));
    const mine = store.reads.filter(r => r.key === key && (pass === null || r.pass === pass));
    for (const read of mine.reverse()) {
        for (const a of [...read.added].reverse()) {
            const k = KINDS[a.kind];
            if (!k) continue;
            const rec = getRecord(store, a.kind, a.id);
            if (!rec) {
                // A memory moved to the chat's memory file is taken back from its index, unless kept by hand.
                const line = a.kind === 'memory' && store.archive?.index?.find(e => e.id === a.id);
                if (line && !line.hand && dropFromIndex(store, a.id)) n++;
                continue;
            }
            // A record changed by hand since is the player's own now: unlink it rather than lose it. One put right
            // under this reply is still this reply's: its fix is kept on the message and comes back with it.
            if (rec.source?.type === 'hand' && rec.source.key !== key) continue;
            // A view it started that a later reply has changed since is that reply's now: the view and what came after stay.
            if (a.kind === 'relationship' && rec.changed_by && rec.changed_by !== key) { handOnStart(store, rec, key); continue; }
            // One folded from two rows before the readings were told of it (foldReads) still has the older view in its history.
            const older = a.kind === 'relationship' && rec.history.filter(h => h.source?.key !== key && (h.status || h.summary)).pop();
            if (older) { rec.history = rec.history.filter(h => h.source?.key !== key); restoreRelationshipState(store, rec.id, older); n++; continue; }
            // A view it started goes, but what the two went through before it was another reading's, or a game's, to keep.
            if (removeRecord(store, a.kind, a.id, { keepMoments: true })) n++;
        }
        for (const c of read.changed) {
            const rel = getRecord(store, 'relationship', c.id);
            if (!rel) continue;
            if (rel.changed_by !== key) {
                // A later reply changed it again: taking that one back must not bring this one's state back.
                for (const r of store.reads) for (const x of r === read ? [] : r.changed) if (x.id === c.id && c.before && x.before?.source?.key === key) x.before = c.before;
                rel.history = rel.history.filter(h => h.source?.key !== key);
                continue;
            }
            if (c.before) { restoreRelationshipState(store, c.id, c.before); n++; }
            if (c.rules) rel.rules = normalizeRules(c.rules);
        }
        n += restoreSuperseded(store, read);
        n += reopenClosed(store, read);
        undoMoves(store, read);
        store.reads.splice(store.reads.indexOf(read), 1);
    }
    return n;
}

/** Removes one record a read added, and drops it from that read's list (the one-tap undo). */
export function undoOne(store, kind, id) {
    for (const read of store.reads) {
        const at = read.added.findIndex(a => a.kind === kind && a.id === id);
        if (at !== -1) read.added.splice(at, 1);
        if (kind === 'knowledge') restoreSuperseded(store, read, id);
    }
    return removeRecord(store, kind, id);
}

/** Puts one relationship back to how it was before one read changed it (the one-tap undo of a change). */
export function undoChange(store, key, relId) {
    const read = store.reads.find(r => r.key === key && r.changed.some(c => c.id === relId));
    if (!read) return false;
    const c = read.changed.find(x => x.id === relId);
    const rel = getRecord(store, 'relationship', relId);
    if (!rel) return false;
    if (c.before) restoreRelationshipState(store, relId, c.before);
    else removeRecord(store, 'relationship', relId);
    read.changed.splice(read.changed.indexOf(c), 1);
    return true;
}

/** What activities did to one side of a relationship, newest first: { key, label } of each. */
export function activityChanges(store, relId) {
    return store.reads.filter(r => r.pass === 'activity' && (r.added.some(a => a.kind === 'relationship' && a.id === relId) || r.changed.some(c => c.id === relId)))
        .map(r => ({ key: r.key, label: r.label || 'an activity' })).reverse();
}

/** Takes back what one activity did to how somebody sees another, and nothing else: a view the story changed since stays as it is now. */
export function undoActivity(store, key) {
    const read = store.reads.find(r => r.key === key && r.pass === 'activity');
    if (!read) return false;
    const started = read.added.find(a => a.kind === 'relationship');
    const rel = started && getRecord(store, 'relationship', started.id);
    if (rel && rel.changed_by !== key) {
        read.added = read.added.filter(a => a !== started);
        handOnStart(store, rel, key);
    }
    revertRead(store, key, 'activity');
    return true;
}

/** Opens one loop again that one read settled (the one-tap undo of a settling). */
export function undoClose(store, key, loopId) {
    const read = store.reads.find(r => r.key === key && r.closed.some(c => c.id === loopId));
    if (!read) return false;
    const c = read.closed.find(x => x.id === loopId);
    const loop = getRecord(store, 'loop', loopId);
    read.closed.splice(read.closed.indexOf(c), 1);
    if (!loop || !c.before) return false;
    Object.assign(loop, c.before);
    return true;
}

/** Everything one message (one swipe, or every swipe) added, as { kind, record } pairs, newest last. */
export function addedByMessage(store, messageId, swipeId = null) {
    const out = [];
    for (const read of store.reads) {
        if (read.messageId !== messageId || (swipeId !== null && read.swipeId !== swipeId)) continue;
        for (const a of read.added) {
            const rec = getRecord(store, a.kind, a.id);
            if (rec) out.push({ kind: a.kind, record: rec, key: read.key, pass: read.pass });
        }
        for (const c of read.changed) {
            const rec = getRecord(store, 'relationship', c.id);
            if (rec && rec.changed_by === read.key) out.push({ kind: 'change', record: rec, before: c.before, key: read.key, pass: read.pass });
        }
        for (const c of read.closed) {
            const rec = getRecord(store, 'loop', c.id);
            if (rec && rec.status !== 'open') out.push({ kind: 'closed', record: rec, before: c.before, key: read.key, pass: read.pass });
        }
    }
    return out;
}

/** Keys of reads of one message made on other swipes than the one showing now. */
export function readsOfOtherSwipes(store, messageId, swipeId) {
    return [...new Set(store.reads.filter(r => r.messageId === messageId && r.swipeId !== swipeId).map(r => r.key))];
}

/**
 * Lines the reads up with the chat as it is now (after a delete, a branch, or an edit of the
 * chat file). Each read's message is found by its send date; a read whose message moved follows
 * it (its records' sources follow too), and a read whose message is gone is reverted.
 *
 * @param {object} store
 * @param {{ send_date?: string }[]} chat The chat's messages.
 * @returns {{ moved: number, reverted: number }}
 */
export function reconcileWithChat(store, chat) {
    const list = Array.isArray(chat) ? chat : [];
    let moved = 0;
    let reverted = 0;
    const indexByDate = new Map();
    list.forEach((m, i) => { const d = str(m?.send_date, 60); if (d && !indexByDate.has(d)) indexByDate.set(d, i); });

    // Decide every read first, from the keys as they are now, then change anything. Renaming as
    // it went let a read that had moved take a key another read still had, and the next rename
    // (or a revert, which works by key) then caught both: deleting one message could wipe the
    // reads and memories of the messages after it when they had been read out of order.
    const gone = [];
    const renames = new Map();   // old key -> { key, at }
    const movedReads = [];
    for (const read of store.reads) {
        if (!Number.isInteger(read.messageId)) continue;
        const here = list[read.messageId];
        if (here && (!read.sendDate || str(here.send_date, 60) === read.sendDate)) continue;
        const at = read.sendDate ? indexByDate.get(read.sendDate) : undefined;
        if (at === undefined) { gone.push(read); continue; }
        movedReads.push({ read, at, key: readKey(at, read.swipeId) });
        renames.set(read.key, { key: readKey(at, read.swipeId), at });
    }

    // The newest first, so each puts back what was there before it.
    for (const read of gone.sort((a, b) => b.messageId - a.messageId || store.reads.indexOf(b) - store.reads.indexOf(a))) {
        if (!store.reads.includes(read)) continue;
        revertRead(store, read.key, read.pass);
        reverted++;
    }
    for (const { read, at, key } of movedReads) {
        if (!store.reads.includes(read)) continue;
        read.key = key;
        read.messageId = at;
        moved++;
    }
    if (renames.size) {
        for (const list2 of ['events', 'knowledge', 'memories', 'relationships', 'moments', 'kinChanges', 'loops', 'standing', 'reputation', 'deaths']) {
            for (const rec of store[list2] || []) {
                const bySource = rec.source?.key !== undefined ? renames.get(rec.source.key) : undefined;
                if (bySource) { rec.source.key = bySource.key; rec.source.messageId = bySource.at; }
                const byChange = rec.changed_by !== undefined ? renames.get(rec.changed_by) : undefined;
                if (byChange) rec.changed_by = byChange.key;
            }
        }
        // The states and loops kept for an undo say where they came from too.
        const kept = [...store.relationships.flatMap(r => r.history), ...store.reads.flatMap(r => [...r.changed.map(c => c.before), ...r.pruned])];
        for (const { source } of kept.filter(Boolean)) {
            const to = renames.get(source?.key);
            if (to) { source.key = to.key; source.messageId = to.at; }
        }
    }
    return { moved, reverted };
}

/* ---- names --------------------------------------------------------------------------- */

/**
 * A lookup from IDs to names and back, built from WorldKit's characters (with aliases) and the
 * player. Names in the story match a card's name or any plain alias, ignoring case; a regex
 * alias matches too. A name that matches nothing is unknown, and unknown names are ignored.
 *
 * @param {{ id: string, name: string, aliases?: {pattern: string, isRegex?: boolean}[] }[]} characters
 * @param {{ id: string, name: string }|null} player
 * @param {{ finder?: object, about?: object }} [who] The finder (who-core.js) and what it is told about the chat. With it,
 *   cards that share a name go by their name and faction, and a name alone means whichever of them the chat says.
 */
/**
 * Whether a card is marked as a persona: its profile's persona box, or, never marked either way,
 * the "OC" category (as combat-access.js reads it).
 */
export const isPersonaCard = (c) => Boolean(c) && !c.isPlayer && (typeof c.isPersona === 'boolean' ? c.isPersona : String(c.category || '').trim().toLowerCase() === 'oc');

export function makeRoster(characters, player = null, { finder = null, about = {} } = {}) {
    const people = [];
    const lowerName = (s) => String(s || '').trim().toLowerCase();
    const playerName = player?.id ? lowerName(str(player.name, TEXT.name)) : '';
    // A card marked as a persona with the player's name is the player (Jessie, Dec 18): one
    // person, the player's ID, whatever is kept under the card's.
    const merged = new Map();
    for (const c of Array.isArray(characters) ? characters : []) {
        if (!c?.id || !str(c.name, TEXT.name)) continue;
        if (playerName && isPersonaCard(c) && lowerName(c.name) === playerName) { merged.set(String(c.id), player.id); continue; }
        people.push({
            id: String(c.id),
            name: str(finder ? finder.keyOf(c) : c.name, TEXT.name),
            aliases: (c.aliases || []).filter(a => a?.pattern).map(a => ({ pattern: String(a.pattern), isRegex: Boolean(a.isRegex) })),
            player: false,
        });
    }
    if (player?.id && str(player.name, TEXT.name)) people.push({ id: player.id, name: str(player.name, TEXT.name), aliases: [], player: true });
    const byId = new Map(people.map(p => [p.id, p]));
    for (const [card, to] of merged) if (byId.has(to)) byId.set(card, byId.get(to));
    const lower = lowerName;
    return {
        people,
        player: people.find(p => p.player) || null,
        /** Card IDs that are the player (a persona card with the player's name), to the player's ID. */
        merged,
        /** The one ID someone goes by: the player's for a persona card that is the player. */
        canon: (id) => merged.get(String(id)) || id,
        nameOf: (id) => byId.get(id)?.name || (String(id || '').startsWith(UNLISTED_PREFIX) ? String(id).slice(UNLISTED_PREFIX.length) : ''),
        has: (id) => byId.has(id),
        get: (id) => byId.get(id) || null,
        /** The ID a name in the story belongs to, or '' when it is nobody WorldKit knows. */
        idOf(name) {
            const n = lower(name);
            if (!n) return '';
            if (finder) {
                const { among, how } = finder.candidates(name);
                if (among.length > 1 || how === 'faction') {
                    const card = finder.find(name, about).card;
                    if (card) return merged.get(String(card.id)) || String(card.id);
                    // The player's own name with no card marked as theirs, else nobody can be told.
                    return playerName && n === playerName ? player.id : '';
                }
            }
            for (const p of people) if (lower(p.name) === n) return p.id;
            for (const p of people) {
                for (const a of p.aliases) {
                    if (a.isRegex) {
                        try { if (new RegExp(`^(?:${a.pattern})$`, 'i').test(String(name).trim())) return p.id; } catch { /* a bad regex matches nothing */ }
                    } else if (lower(a.pattern) === n) return p.id;
                }
            }
            return '';
        },
    };
}

/**
 * A copy of the store with every ID in `merged` (card to player) written as the one it goes by, so
 * a persona card and the player are one person in what is sent. Nothing in it is saved.
 */
export function withMergedIds(store, merged) {
    if (!merged?.size) return store;
    const c = (id) => (merged.has(String(id)) ? merged.get(String(id)) : id);
    const list = (a) => (Array.isArray(a) ? [...new Set(a.map(c))] : a);
    return {
        ...store,
        memories: store.memories.map(m => (merged.has(String(m.holder)) || m.quotes?.some(q => merged.has(String(q.speaker)))
            ? { ...m, holder: c(m.holder), quotes: (m.quotes || []).map(q => ({ ...q, speaker: c(q.speaker) })) } : m)),
        relationships: store.relationships.map(r => (merged.has(String(r.from)) || merged.has(String(r.to)) ? { ...r, from: c(r.from), to: c(r.to) } : r))
            .filter(r => r.from !== r.to),
        knowledge: store.knowledge.map(k => (merged.has(String(k.holder)) || merged.has(String(k.source_char)) ? { ...k, holder: c(k.holder), source_char: c(k.source_char) } : k)),
        events: store.events.map(e => ({
            ...e, by: c(e.by), participants: list(e.participants), witnesses: (e.witnesses || []).map(w => ({ ...w, id: c(w.id) })), unaware: list(e.unaware || []),
            secret: e.secret ? { ...e.secret, owners: list(e.secret.owners) } : e.secret,
        })),
        loops: (store.loops || []).map(l => ({ ...l, owes: c(l.owes), to: c(l.to), aware: list(l.aware || []) })),
        moments: Array.isArray(store.moments) ? store.moments.map(m => ({ ...m, from: c(m.from), to: c(m.to) })) : store.moments,
    };
}

/* ---- branches ------------------------------------------------------------------------ */

/**
 * A branch starts from a copy of its parent's store. What the parent's later messages added is
 * not part of this branch's story, so it goes: every read past the branch point is reverted.
 * (reconcileWithChat does the same when it cannot find a message, so this is a plain wrapper
 * kept for the name.)
 */
export function trimToBranch(store, chat) {
    return reconcileWithChat(store, chat);
}

/* ---- counts -------------------------------------------------------------------------- */

export function counts(store) {
    return {
        events: store.events.length,
        memories: store.memories.length,
        knowledge: store.knowledge.length,
        relationships: store.relationships.length,
        moments: store.moments.length,
        loops: store.loops.filter(l => l.status === 'open').length,
    };
}

/* ---- one relationship per pair ----------------------------------------------------------- */

/**
 * Two rows of one pair become one: what the readings wrote down about the old row goes to the row that stays, and the reading that
 * made that row has changed the older view, not started one. Taking that reading back then brings the older view back.
 */
function foldReads(store, win, lose) {
    const before = normalizeState({ status: lose.status, stance_tags: lose.stance_tags, summary: lose.summary, warmth: lose.warmth, story_order: lose.story_order, source: lose.source, at: lose.updated_at });
    for (const r of store.reads || []) {
        if (r.added.some(a => a.kind === 'relationship' && a.id === win.id)) {
            r.added = r.added.filter(a => !(a.kind === 'relationship' && a.id === win.id));
            noteChanged(r, win.id, before);
        }
        for (const a of r.added) if (a.kind === 'relationship' && a.id === lose.id) a.id = win.id;
        for (const c of r.changed) if (c.id === lose.id) c.id = win.id;
    }
}

/**
 * Puts each relationship under its people's one ID (a persona card that is the player is the
 * player), so a pair is never kept twice: Jessie, Dec 19, "only one should be allowed". Where two
 * records of the same direction meet, the one changed last is kept as it is; the other's state goes
 * into its history and its summary, feelings and locks fill what the kept one lacks. Not mutual
 * holds if either had it. Moments are moved over too. Changes the store in place.
 *
 * @param {object} store
 * @param {(id: string) => string} canon
 * @returns {number} how many records were folded into another
 */
export function mergeDuplicateRelationships(store, canon = (id) => id) {
    const c = (id) => canon(id) || id;
    let folded = 0;
    const byPair = new Map();
    const kept = [];
    const newer = (a, b) => (a.updated_at || 0) - (b.updated_at || 0) || (a.story_order || 0) - (b.story_order || 0);
    for (const rel of store.relationships || []) {
        const from = c(rel.from);
        const to = c(rel.to);
        if (!from || !to || from === to) { folded += 1; continue; }
        rel.from = from;
        rel.to = to;
        const key = `${from}>${to}`;
        const have = byPair.get(key);
        if (!have) { byPair.set(key, rel); kept.push(rel); continue; }
        folded += 1;
        const [win, lose] = newer(rel, have) > 0 ? [rel, have] : [have, rel];
        foldReads(store, win, lose);
        win.history = [...(lose.history || []), ...(win.history || []),
            ...(lose.status && lose.status !== win.status ? [{ status: lose.status, stance_tags: lose.stance_tags, summary: lose.summary, warmth: lose.warmth, reason: 'Folded in: the same pair was kept twice.', story_order: lose.story_order, source: lose.source, at: lose.updated_at }] : [])]
            .sort((x, y) => (x.story_order || 0) - (y.story_order || 0)).slice(-CAPS.historyPerRelationship);
        if (!win.summary && lose.summary) win.summary = lose.summary;
        if (!win.stance_tags?.length && lose.stance_tags?.length) win.stance_tags = lose.stance_tags;
        const lr = lose.rules || {};
        const wr = win.rules;
        wr.notMutual = Boolean(wr.notMutual || lr.notMutual);
        wr.family = Boolean(wr.family || lr.family);
        wr.platonic = Boolean(wr.platonic || lr.platonic) && !wr.romance?.on;
        if (!wr.romance?.on && lr.romance?.on && !wr.platonic && !wr.family) wr.romance = { ...lr.romance };
        if (!wr.gates?.on && lr.gates?.on) wr.gates = { ...lr.gates };
        if (win.known_from !== 'background' && lose.known_from === 'background') win.known_from = 'background';
        if (win !== have) { kept[kept.indexOf(have)] = win; byPair.set(key, win); }
    }
    store.relationships = kept;
    for (const m of store.moments || []) { m.from = c(m.from); m.to = c(m.to); }
    store.moments = (store.moments || []).filter(m => m.from && m.to && m.from !== m.to);
    return folded;
}
