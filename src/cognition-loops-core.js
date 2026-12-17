/**
 * WorldKit Cognition: open loops, what is said and not yet settled (fork).
 *
 * This is what the Threads module did, moved into Cognition. A promise, a threat, a debt, a
 * deadline, a plan or an open question is caught when it is said, kept with the words it was
 * said in, sent along while it is open, and settled when the story settles it. The reader is
 * never asked "will this matter later", only "did anything here start something that is not
 * finished": those are acts people can see as they happen, and they are few.
 *
 * What Cognition adds to Threads: a loop belongs to the people who know about it (who made it,
 * who it is to, and who heard it), so it reaches only their part of the story block, the way a
 * secret does. A loop marked `everyone` (or with nobody listed) is known to everyone in the scene:
 * a loop moved over from Threads, which kept no people, starts like that.
 *
 * A loop:
 *   { id, kind, text, quote, owes, to, aware: [ids], everyone, about, due, status, why, pinned,
 *     touched, closed_order, story_order, source, created_at, updated_at }
 *   kind: LOOP_KINDS. owes: who made it (the one who promised, threatens, owes, plans, asks).
 *   to: who it is toward, if anyone. aware: everyone who knows of it (owes and to always).
 *   about: a name the loop is about that is nobody Cognition knows (a moved-over thread).
 *   status: open, or how it ended (LOOP_ENDS). why: one line on how it ended.
 *   touched: the story order when the story last had to do with it; fading starts from there.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, n = 600) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const int = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const idList = (v) => [...new Set((Array.isArray(v) ? v : []).map(x => str(x, 120)).filter(Boolean))].slice(0, 40);
const fold = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The kinds. weight is how well a kind lasts when the story leaves it alone: a promise or a
 * debt stays true until it is paid, a threat is often talk the scene moves past, and a plan is
 * the one most often dropped without anyone saying so.
 */
export const LOOP_KIND_LIST = Object.freeze([
    { id: 'promise', label: 'Promise', word: 'a promise', hint: 'someone undertook to do something', weight: 1.0 },
    { id: 'threat', label: 'Threat', word: 'a threat', hint: 'someone said what would happen if', weight: 0.6 },
    { id: 'debt', label: 'Debt', word: 'a debt', hint: 'someone owes or is owed a thing or a favour', weight: 1.0 },
    { id: 'deadline', label: 'Deadline', word: 'a deadline', hint: 'something must happen by a time or an event', weight: 0.8 },
    { id: 'plan', label: 'Plan', word: 'a plan', hint: 'someone set out to do something later', weight: 0.5 },
    { id: 'question', label: 'Question', word: 'an open question', hint: 'something asked or wondered that nobody has answered yet', weight: 0.7 },
]);
export const LOOP_KINDS = Object.freeze(LOOP_KIND_LIST.map(k => k.id));
const KIND = new Map(LOOP_KIND_LIST.map(k => [k.id, k]));
/** How a loop can end. */
export const LOOP_ENDS = Object.freeze(['kept', 'broken', 'dropped', 'expired']);
export const LOOP_END_WORDS = Object.freeze({ kept: 'kept', broken: 'broken', dropped: 'dropped', expired: 'ran out' });
/** Threads' kinds that are not loop kinds, and what each becomes. */
const OLD_KINDS = Object.freeze({ secret: 'question' });

export const loopKind = (v) => {
    const w = String(v ?? '').trim().toLowerCase();
    return KIND.has(w) ? w : OLD_KINDS[w] || 'plan';
};
export const loopWeight = (kind) => KIND.get(kind)?.weight ?? 0.5;
export const loopLabel = (kind) => KIND.get(kind)?.label || 'Plan';
export const isOpen = (l) => l?.status === 'open';

export function normalizeLoop(raw, now = Date.now(), { source = null } = {}) {
    const r = isObj(raw) ? raw : {};
    const owes = str(r.owes, 120);
    const to = str(r.to, 120);
    const aware = idList([owes, to, ...(Array.isArray(r.aware) ? r.aware : [])]);
    const status = r.status === 'open' || !LOOP_ENDS.includes(r.status) ? 'open' : r.status;
    const created = Number.isFinite(Number(r.created_at)) ? Number(r.created_at) : now;
    return {
        id: str(r.id, 60),
        kind: loopKind(r.kind),
        text: str(r.text, 300),
        quote: str(r.quote, 300),
        owes,
        to,
        aware,
        everyone: r.everyone === true,
        about: str(r.about, 80),
        due: str(r.due, 80),
        status,
        why: status === 'open' ? '' : str(r.why, 300),
        pinned: Boolean(r.pinned),
        touched: int(r.touched, 0, 1e9, int(r.story_order, 0, 1e9, 0)),
        closed_order: status === 'open' ? 0 : int(r.closed_order, 0, 1e9, 0),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: source ?? r.source,
        created_at: created,
        updated_at: Math.max(created, Number(r.updated_at) || created),
    };
}

/** Whether everyone in the scene knows of the loop. */
export const everyoneKnows = (loop) => Boolean(loop.everyone) || !loop.aware.length;
/** Whether someone knows of the loop. */
export const knowsLoop = (loop, id) => everyoneKnows(loop) || loop.aware.includes(id);

/**
 * How much a loop is worth now: its kind's weight, halved each halfLife of story since it was
 * last touched. A pinned loop is worth the most whatever its age.
 */
export function loopScore(loop, latest, halfLife = 60) {
    if (loop.pinned) return Infinity;
    const age = Math.max(0, (latest || 0) - (loop.touched || loop.story_order || 0));
    return loopWeight(loop.kind) / (1 + age / Math.max(1, halfLife));
}

/** The open loops someone knows of, best first. */
export function openLoopsFor(store, id, { halfLife = 60 } = {}) {
    const latest = store.order || 0;
    return (store.loops || []).filter(l => isOpen(l) && knowsLoop(l, id))
        .map(l => ({ l, score: loopScore(l, latest, halfLife) }))
        .sort((a, b) => b.score - a.score || b.l.story_order - a.l.story_order)
        .map(x => x.l);
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The parts of a name worth looking for: the whole name and each part of three letters or more. */
const nameParts = (name) => {
    const n = String(name || '').trim();
    return n ? [n, ...n.split(/\s+/).filter(w => w.length >= 3)] : [];
};
const named = (text, name) => nameParts(name).some(p => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(p)}($|[^\\p{L}\\p{N}])`, 'iu').test(text));

/**
 * Touches the open loops whose people are named in `text`, so a loop someone walks back into
 * the story with is no longer cold. Returns how many were touched.
 */
export function touchLoops(store, text, nameOf, order) {
    const t = String(text || '');
    if (!t) return 0;
    let n = 0;
    for (const l of store.loops || []) {
        if (!isOpen(l)) continue;
        const names = [l.owes, l.to].map(nameOf).filter(Boolean);
        if (l.about) names.push(l.about);
        if (names.some(name => named(t, name)) && l.touched < order) { l.touched = order; n++; }
    }
    return n;
}

/**
 * Keeps the list in bounds: past openMax open loops the least worth goes (pinned ones and ones
 * written by hand do not count and never go), and past closedKeep settled ones the oldest go.
 * @returns {{ open: number, closed: number, ids: string[] }} What went.
 */
export function pruneLoops(store, { openMax = 20, closedKeep = 10, halfLife = 60 } = {}) {
    const latest = store.order || 0;
    const ids = [];
    const loose = (l) => !l.pinned && l.source?.type !== 'hand';
    const open = (store.loops || []).filter(l => isOpen(l) && loose(l))
        .sort((a, b) => loopScore(b, latest, halfLife) - loopScore(a, latest, halfLife));
    const openGone = open.slice(Math.max(0, openMax));
    const closed = (store.loops || []).filter(l => !isOpen(l)).sort((a, b) => b.closed_order - a.closed_order);
    const closedGone = closed.slice(Math.max(0, closedKeep)).filter(loose);
    for (const l of [...openGone, ...closedGone]) ids.push(l.id);
    if (ids.length) store.loops = store.loops.filter(l => !ids.includes(l.id));
    return { open: openGone.length, closed: closedGone.length, ids };
}

/** Whether two loops are the same one said again (the same words, or the same act by the same people). */
export function sameLoop(a, b) {
    if (a.quote && b.quote && fold(a.quote) === fold(b.quote)) return true;
    return a.kind === b.kind && a.owes === b.owes && a.to === b.to && fold(a.text) === fold(b.text);
}

const sentence = (s) => {
    const t = str(s, 400);
    return !t ? '' : /[.!?…"']$/.test(t) ? t : `${t}.`;
};

/** A loop as one line of the story block. */
export function loopLine(loop, nameOf = () => '') {
    const bits = [`${KIND.get(loop.kind)?.label || 'Plan'}: ${sentence(loop.text)}`];
    if (loop.due) bits.push(`Due: ${sentence(loop.due)}`);
    if (loop.quote && fold(loop.quote) !== fold(loop.text)) bits.push(`("${loop.quote}")`);
    return bits.join(' ');
}

/** A settled loop as one line: how it ended. */
export function endedLine(loop) {
    const how = LOOP_END_WORDS[loop.status] || loop.status;
    return `${KIND.get(loop.kind)?.label || 'Plan'} ${how}: ${sentence(loop.text)}${loop.why ? ` ${sentence(loop.why)}` : ''}`;
}

/* ---- the reader's part ------------------------------------------------------------------ */

/** What the light pass is told about loops (added to its rules). */
export const LOOP_RULES = [
    `- loops: things started in the NEW MESSAGE that are not finished: ${LOOP_KIND_LIST.map(k => `${k.id} (${k.hint})`).join(', ')}. Only acts the message shows, never guesses.`,
    '- Each loop: kind; text: what is outstanding, in one line with names; quote: the words from the NEW MESSAGE it was said in, copied exactly (no quote, no loop); owes: who made it, from PEOPLE; to: who it is toward, from PEOPLE, if anyone; heard_by: others from PEOPLE who heard it; due: by when, if said.',
    '- settled: loops from OPEN LOOPS that the NEW MESSAGE settles. how: kept, broken, dropped or expired. why: one line with names.',
].join('\n');
export const LOOP_SHAPE = ' "loops":[{"kind":"promise","text":"","quote":"","owes":"C1","to":"C2","heard_by":[],"due":""}],\n "settled":[{"ref":"L1","how":"kept","why":""}]';

/**
 * The OPEN LOOPS lines for the prompt (the open loops of the people being read), and the refs
 * to loop IDs. At most `most`, the best first.
 */
export function openLoopsTable(store, ids, { nameOf = () => '', most = 12, halfLife = 60 } = {}) {
    const latest = store.order || 0;
    const want = new Set(ids);
    const list = (store.loops || []).filter(l => isOpen(l) && (everyoneKnows(l) || l.aware.some(id => want.has(id))))
        .sort((a, b) => loopScore(b, latest, halfLife) - loopScore(a, latest, halfLife))
        .slice(0, most);
    const refs = new Map();
    const lines = list.map((l, i) => {
        const ref = `L${i + 1}`;
        refs.set(ref, l.id);
        const who = [l.owes && nameOf(l.owes), l.to && `to ${nameOf(l.to)}`].filter(Boolean).join(' ');
        return `${ref}: ${l.kind}${who ? ` (${who})` : ''}: ${l.text}`;
    });
    return { lines, refs };
}

/** Whether the quote is words of `text` (spacing and case aside). */
export function quoteIn(quote, text) {
    const q = fold(quote);
    return q.length >= 4 && fold(text).includes(q);
}

/* ---- from Threads ---------------------------------------------------------------------- */

/**
 * The threads a Threads store kept, as loops. A thread named who it was about by a name only:
 * a name Cognition knows becomes the one who made it; any other name is kept as what it is
 * about. Its people are not known, so everyone in the scene knows of it, as with Threads.
 *
 * @param {object} threadsStore The chat's Threads store ({ threads: [...] }).
 * @param {(name: string) => string} idOf A name to a Cognition ID, or ''.
 * @param {number} startOrder The story order to number them from.
 */
export function loopsFromThreads(threadsStore, idOf, startOrder = 0) {
    const list = Array.isArray(threadsStore?.threads) ? threadsStore.threads.filter(isObj) : [];
    const sorted = [...list].sort((a, b) => (Number(a.opened) || 0) - (Number(b.opened) || 0));
    let order = startOrder;
    return sorted.map(t => {
        order += 1;
        const who = str(t.who, 80);
        const id = who ? idOf(who) : '';
        const closed = t.status === 'closed';
        return normalizeLoop({
            kind: t.kind, text: t.text || t.quote, quote: t.quote, owes: id, about: id ? '' : who, everyone: true,
            pinned: t.pinned === true, status: closed ? 'kept' : 'open', why: closed ? 'Settled in Threads.' : '',
            story_order: order, touched: order, closed_order: closed ? order : 0,
        }, Date.now(), { source: { type: 'import' } });
    }).filter(l => l.text);
}
