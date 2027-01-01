/**
 * WorldKit Cognition: what goes into the story prompt (fork).
 *
 * The block is built per person in the scene, and each person gets only their own: their views of
 * the others who are there, and the memories they hold. Nobody's memory is ever written under
 * someone else's name.
 *
 * Whole entries only. A memory is searched by a short searchable text (embedText), and when it is
 * picked it goes in whole: title, summary, the holder's account, the words said and what it still
 * changes. Quotes are never part of the searchable text, so words someone happened to say cannot
 * pull a memory in; they come along once the memory is chosen for what it is about.
 *
 * Ranking blends a few signals, the way VectFox does (relevance, importance, a keep flag, recency):
 *   similarity  how close the memory is in meaning to the last messages (vectors; absent when off)
 *   triggers    a trigger word of the memory appears in the last messages
 *   importance  how much it matters to the holder
 *   recency     newer is a little stronger, halving every `halfLife` steps of story order
 *   emotion     how strongly it is felt
 * A weight left without its signal (vectors off) is spread over the rest. A memory that both means
 * the same and names a trigger gets a small extra lift (VectFox's dual-signal bonus), and a pinned
 * memory a fixed one (VectFox's should_persist). A memory whose own message is still in the last
 * messages is left out: the story can already see it (VectFox's context dedup), and near-copies are
 * written once (its pairwise dedup).
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { DEATHS_HEADING } from './cognition-deaths-core.js';
import { withoutQuotes } from './cognition-names-core.js';
import { relationshipLine, recentMoments } from './cognition-relations-core.js';
import { DEFAULT_WEIGHTS } from './cognition-settings-core.js';
import { sharedKnowledge, uniqueNames } from './cognition-knowledge-core.js';
import { isPlayerId, withMergedIds } from './cognition-store-core.js';
import { openLoopsFor, loopLine, everyoneKnows, knowsLoop, loopScore } from './cognition-loops-core.js';
import { memorySearchText } from './cognition-search-core.js';
import { roundRobin } from './cognition-agent-core.js';
import { feelingMatches, FEELING_BONUS } from './cognition-emotion-core.js';

/** Approx tokens: characters / 4, as vector-core counts them. */
export const tokens = (text) => Math.ceil(String(text ?? '').length / 4);

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const sentence = (s) => { const t = clean(s); return t && !/[.!?]["”']?$/.test(t) ? `${t}.` : t; };

/* ---- what is searched, and what is sent ------------------------------------------------ */

/**
 * The text a memory is embedded as: its summary and its trigger words, nothing else (Jessie's rule,
 * Dec 16). No quotes: words said are written with the memory, never searched. The same text is
 * what the word scoring reads (cognition-search-core.js), so both sides look at one thing. The
 * memory is still sent whole when it is picked (memoryEntryText).
 */
export function memoryEmbedText(m, _roster) {
    return memorySearchText(m).slice(0, 2000);
}

/** A quote as written in the block: the speaker's name and the words, as said. */
export function quoteLine(q, roster) {
    const who = roster?.nameOf?.(q.speaker) || q.speaker || '';
    return who ? `${who}: "${q.text}"` : `"${q.text}"`;
}

/**
 * One memory as it is sent, whole: every part it has, never cut. `sameDate`: the entry before it
 * in its list has the same date, so it is not written again.
 */
export function memoryEntryText(m, roster, { sameDate = false, causes = true } = {}) {
    const holder = roster?.nameOf?.(m.holder) || 'They';
    const head = clean(m.title) || clean(m.summary).slice(0, 80) || 'A memory';
    const date = m.date && !sameDate ? ` (${m.date})` : '';
    const lines = [`- ${head}${date}${m.place ? ` at ${m.place}` : ''}: ${sentence(m.summary)}`.replace(/: $/, '')];
    if (m.narrative) lines.push(`  In ${holder}'s words: ${clean(m.narrative)}`);
    if (causes && (m.cause || m.result)) lines.push(`  ${[m.cause ? `Because: ${sentence(m.cause)}` : '', m.result ? `Then: ${sentence(m.result)}` : ''].filter(Boolean).join(' ')}`);
    if (m.quotes?.length) lines.push(`  Said: ${m.quotes.map(q => quoteLine(q, roster)).join(' ')}`);
    if (m.impact) lines.push(`  Still: ${sentence(m.impact)}`);
    if (m.emotions?.length) lines.push(`  Felt: ${m.emotions.join(', ')}`);
    return lines.join('\n');
}

/* ---- signals --------------------------------------------------------------------------- */

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether any of the memory's trigger words or phrases appears in `text` as whole words. */
export function triggerHit(m, text) {
    const body = String(text || '');
    if (!body || !m.triggers?.length) return false;
    return m.triggers.some((t) => {
        const w = clean(t);
        if (w.length < 2) return false;
        return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(w)}($|[^\\p{L}\\p{N}])`, 'iu').test(body);
    });
}

/** 1 for the newest story order, halving every `halfLife` steps back. */
export function recency(order, latest, halfLife = 40) {
    const gap = Math.max(0, Number(latest) - Number(order));
    return halfLife > 0 ? 0.5 ** (gap / halfLife) : 1;
}

/**
 * Best score per memory from a vector search. Several pieces of one memory count once (its best);
 * with no scores from the server, its order is used.
 *
 * @param {{ hash: number, score?: number }[]} results
 * @param {object} manifest a vector manifest: entries[id].chunks are its hashes
 * @returns {Map<string, number>} memory id → similarity, 0 to 1
 */
export function similarityById(results, manifest) {
    const byHash = new Map();
    for (const [id, rec] of Object.entries(manifest?.entries || {})) {
        if (!rec?.enabled || rec.deleted || !rec.vectorized) continue;
        for (const h of rec.chunks || []) byHash.set(Number(h), id);
    }
    const best = new Map();
    (results || []).forEach((r, rank) => {
        const id = byHash.get(Number(r?.hash));
        if (!id) return;
        const has = r.score !== null && r.score !== undefined && Number.isFinite(Number(r.score));
        const s = Math.max(0, Math.min(1, has ? Number(r.score) : 1 - rank * 0.02));
        if (!best.has(id) || best.get(id) < s) best.set(id, s);
    });
    return best;
}

/** Extra for a memory found both by meaning and by a trigger word. */
export const DUAL_BONUS = 0.08;
/** Extra for a pinned memory, which the holder always keeps. */
export const PINNED_BONUS = 0.1;
/** Extra for a memory of a scene marked important, with "Sent before others" or "Always sent": above any unmarked one. */
export const IMPORTANT_BONUS = 1.5;

/**
 * A memory's score, 0 to about 1.2. `similarity` is a Map from a vector search, or null when
 * vectors are off or failed: then its weight is spread over the other signals.
 */
export function scoreMemory(m, { similarity = null, recentText = '', latest = 0, weights = DEFAULT_WEIGHTS, halfLife = 40, feeling = '' } = {}) {
    const w = { ...DEFAULT_WEIGHTS, ...weights };
    const sim = similarity ? (similarity.get(m.id) || 0) : null;
    const hit = triggerHit(m, recentText);
    const parts = [
        [w.importance, (m.importance || 0) / 100],
        [w.triggers, hit ? 1 : 0],
        [w.recency, recency(m.story_order, latest, halfLife)],
        [w.emotion, (m.emotional_intensity || 0) / 100],
    ];
    if (sim !== null) parts.push([w.similarity, sim]);
    const total = parts.reduce((a, [wt]) => a + wt, 0) || 1;
    let score = parts.reduce((a, [wt, v]) => a + wt * v, 0) / total;
    if (sim !== null && hit && sim > 0) score += DUAL_BONUS;
    if (m.pinned) score += PINNED_BONUS;
    // A memory that felt the way its holder feels now comes to mind a little sooner.
    const felt = feelingMatches(feeling, m.emotions);
    if (felt) score += FEELING_BONUS;
    return { score, similarity: sim, hit, felt };
}

/**
 * Whether a memory may be sent at all this turn. With a vector search, a memory must be close in
 * meaning (at least `threshold`), be pinned, or matter a great deal (80 or more): otherwise an
 * unrelated memory would fill the room. A trigger word alone never lets one in while vectors are
 * on (Jessie, Dec 18); it still lifts one that is in. Without a search, every memory may go and
 * the ranking decides, trigger words included.
 */
export function eligible(m, { similarity = null, threshold = 0.25 } = {}) {
    if (similarity === null) return true;
    return similarity >= threshold || m.pinned || (m.importance || 0) >= 80;
}

/** Whether a memory was read from a message the story can still see (in `recentIds`). */
export function stillVisible(m, recentIds) {
    if (!recentIds?.size || m.source?.type !== 'chat') return false;
    const ids = [];
    if (m.source.messageId !== null && m.source.messageId !== undefined) ids.push(Number(m.source.messageId));
    if (m.span && Number.isFinite(m.span.from)) for (let i = m.span.from; i <= m.span.to && ids.length < 50; i++) ids.push(i);
    return ids.length > 0 && ids.every(id => recentIds.has(id));
}

const words = (s) => new Set(clean(s).toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(x => x.length > 2));

/** Word overlap of two texts, 0 to 1. */
export function overlap(a, b) {
    const x = words(a);
    const y = words(b);
    if (!x.size || !y.size) return 0;
    let both = 0;
    for (const v of x) if (y.has(v)) both++;
    return both / (x.size + y.size - both);
}

/** Drops near-copies (overlap at or above `limit`), keeping the earlier one: give the list best first. */
export function dedupe(list, textOf = (m) => `${m.title} ${m.summary}`, limit = 0.8) {
    const kept = [];
    for (const m of list) if (!kept.some(k => overlap(textOf(k), textOf(m)) >= limit)) kept.push(m);
    return kept;
}

/* ---- the block ------------------------------------------------------------------------- */

/** The heading of the open loops: they were said already, so they are context, not lines to say again. */
export const LOOPS_HEADING = 'Still open (already said; context, not lines to repeat):';

/** The heading of what several people know: each line names who. */
export const SHARED_HEADING = 'Known in the scene (only the people a line names know it):';

/** The heading of memories more than one person holds. */
export const TOGETHER_HEADING = 'Remembered together:';

/**
 * The heading of the circles people here are in together. It stands before BOUNDARY_LINE and the lists of what is known, so
 * a bond is not read as one more thing to keep quiet about; it says what the lines are for and asks for no mention.
 */
export const BONDS_HEADING = 'What people here belong to together (part of who they are to each other; it can color how they talk, act and think, whether or not anyone names it):';

export const BOUNDARY_LINE = 'Each person knows only what is written under their own name, or on a line that names them. Nobody may use, hint at or know anything else.';

/**
 * The share of the room kept for memories whatever else there is: what is known and still open
 * is cut, least wanted first, until memories have at least this much (her block once sent none,
 * Dec 18, because every person's lists filled the room first).
 */
export const MEMORY_SHARE = 0.4;

const listNames = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** A memory held by more than one person in the scene, written once: each holder's own words under it. */
export function togetherEntryText(group, roster, { causes = true } = {}) {
    const [first] = group;
    const names = uniqueNames(group.map(m => roster?.nameOf?.(m.holder) || ''));
    const head = clean(first.title) || clean(first.summary).slice(0, 80) || 'A memory';
    const lines = [`- ${head}${first.date ? ` (${first.date})` : ''}${first.place ? ` at ${first.place}` : ''}: ${sentence(first.summary)} Remembered by ${listNames(names)}.`];
    const cause = group.map(m => m.cause).find(Boolean);
    const result = group.map(m => m.result).find(Boolean);
    if (causes && (cause || result)) lines.push(`  ${[cause ? `Because: ${sentence(cause)}` : '', result ? `Then: ${sentence(result)}` : ''].filter(Boolean).join(' ')}`);
    lines.push(...perspectiveLines(group, roster));
    const quotes = [];
    const seenQuote = new Set();
    for (const m of group) for (const q of m.quotes || []) {
        const key = clean(q.text).toLowerCase();
        if (!key || seenQuote.has(key)) continue;
        seenQuote.add(key);
        quotes.push(quoteLine(q, roster));
    }
    if (quotes.length) lines.push(`  Said: ${quotes.join(' ')}`);
    return lines.join('\n');
}

/** Each holder's own side of a shared memory: their words, what it still changes, what they felt. */
function perspectiveLines(group, roster) {
    const [first] = group;
    const out = [];
    for (const m of group) {
        const who = roster?.nameOf?.(m.holder) || 'They';
        const words = clean(m.narrative) || (m === first || overlap(m.summary, first.summary) >= 0.5 ? '' : clean(m.summary));
        const bits = [];
        if (words) bits.push(words);
        if (m.impact) bits.push(`Still: ${sentence(m.impact)}`);
        if (m.emotions?.length) bits.push(`Felt: ${m.emotions.join(', ')}.`);
        if (bits.length) out.push(`  ${who}: ${bits.join(' ')}`);
    }
    return out;
}

/**
 * Builds the Cognition block for the people in the scene.
 *
 * Written to spend as few tokens as it can (Jessie, Dec 18): a fact, a secret or an open loop that
 * several people know goes once, near the top, naming who knows it; a memory several people in
 * the scene hold of one event goes once, with each person's own side under it. What is only one
 * person's (their view of the others, a belief, a lie they told, a memory nobody else here holds)
 * goes under their name.
 *
 * Memories keep at least MEMORY_SHARE of the room: what is known and still open is cut first,
 * least wanted first, then "Lately" moments, then secrets, then how people see each other. How
 * someone sees the player always goes in. Memories go in whole, in two rounds: first each
 * person's best within their own reserve, so nobody is crowded out, then the rest of the room goes
 * to whoever has the most relevant memories left, up to `perCharacter` each. A memory that does
 * not fit is left out, never cut.
 *
 * @param {object} store
 * @param {object} roster makeRoster(...)
 * @param {{ scene: string[], recentText?: string, recentIds?: Set<number>, similarity?: Map<string, number>|null,
 *           inject: object, threshold?: number, halfLife?: number, moments?: number,
 *           kin?: Map<string, { family: string[], circles: string[] }>|null }} opts
 *   kin: each person's Family and Circles lines (kinBlockLines), already chosen and counted.
 *   shared: the circles people here are in together (sharedCircles), each written once above everything else.
 *   agent: the recall agent's finds (cognition-agent-core.js), { lists: [{ id }][], extra }. After the two rounds,
 *   up to `extra` more memories go in, one per search in turn, each under the same rules as the rest: its holder
 *   is in the scene, it is not in view, not a near-copy of one kept and not summed up in one kept, and it fits.
 *   holders: only these people of the scene get a section, and only what they know goes in (a request that voices them, not the
 *   whole scene); the budget then binds even when nobody has a memory. null: everyone, as in the story.
 *   heading: the block's first line; '' for the story's own.
 *   deaths: the lines about who died in this story (cognition-deaths-core.js); none while everybody is alive.
 *   named: people of `scene` who were only named, not heard lately: nothing secret of theirs goes in, and their heading says so.
 *   secrets: false leaves out every secret, every memory of a secret event and every loop some of the holders do not know of.
 * @returns {{ text: string, tokens: number, people: { id: string, name: string, kept: string[], left: number, agent: string[] }[],
 *             agent: { id: string, search: number }[], cut: number }}
 */
export function buildCognitionBlock(store, roster, {
    scene = [], recentText = '', recentIds = null, similarity = null, inject, threshold = 0.25, halfLife = 40, moments = 2, kin = null, shared = [],
    agent = null, feelings = null, holders: only = null, heading = '', secrets = true, deaths = [], named = [], important = null,
} = {}) {
    // A persona card with the player's name is the player: one person, under the player's ID.
    store = withMergedIds(store, roster.merged);
    const canon = roster.canon || ((id) => id);
    const ids = [...new Set(scene.map(canon))].filter(id => roster.has(id));
    // The player gets a section only for memories kept under their persona card.
    const voices = only ? new Set(only.map(canon)) : null;
    const holders = ids.filter(id => (voices ? voices.has(id) : true) && (!isPlayerId(id) || store.memories.some(m => m.holder === id)));
    if (!holders.some(id => !isPlayerId(id))) return { text: '', tokens: 0, people: [], agent: [], cut: 0 };
    const away = new Set(named.map(canon));
    const heard = ids.filter(id => !away.has(id));
    const latest = store.order || 0;
    const budget = inject?.budgetTokens ?? 1200;
    const reserve = inject?.reserveTokens ?? 100;
    const most = inject?.perCharacter ?? 6;
    const weights = inject?.weights || DEFAULT_WEIGHTS;
    const causes = inject?.causes !== false;
    const nameOf = (id) => roster.nameOf(id) || '';
    // A memory of a scene marked important: ranked before others, or sent first whatever it is about (Jessica, Jan 1).
    const mode = important?.size ? (inject?.important || 'off') : 'off';
    const marked = (m) => mode !== 'off' && important.has(m.id);

    // What is known: each fact once. What is still open: each loop once, naming who knows of it.
    // A secret circle written above needs no second line, unless someone here who is not in that line knows of it too.
    const bonds = (shared || []).filter(b => b.line && (secrets || !b.secret));
    const told = new Set(store.events.filter((e) => {
        const b = e.source?.type === 'kin' && bonds.find(x => x.secret && e.source.key === `kin:c:${x.world}:${x.circleId}`);
        if (!b) return false;
        const inLine = new Set(b.ids.map(canon));
        const knows = [...(e.secret?.owners || []), ...(e.participants || []), ...(e.witnesses || []).map(w => w.id),
            ...store.knowledge.filter(k => k.event_id === e.id).map(k => k.holder)];
        return knows.every(id => inLine.has(id) || !ids.includes(id));
    }).map(e => e.id));
    const known = sharedKnowledge(told.size ? { ...store, events: store.events.filter(e => !told.has(e.id)) } : store, roster, ids, { recentText, most: inject?.knowledgePerCharacter ?? 4, holders: voices ? holders : away.size ? heard : null });
    const loopsMost = inject?.loopsPerCharacter ?? 3;
    const loopPick = new Map();
    if (loopsMost) {
        const everyone = (store.loops || []).filter(l => l.status === 'open' && everyoneKnows(l));
        for (const l of openLoopsFor({ ...store, loops: everyone }, '', { halfLife }).slice(0, loopsMost)) loopPick.set(l.id, l);
        for (const id of holders.filter(h => !away.has(h))) {
            for (const l of openLoopsFor(store, id, { halfLife }).filter(l => !everyoneKnows(l)).slice(0, loopsMost)) loopPick.set(l.id, l);
        }
    }
    if (!secrets) for (const l of [...loopPick.values()]) if (!everyoneKnows(l) && !holders.every(id => knowsLoop(l, id))) loopPick.delete(l.id);
    const loopItems = [...loopPick.values()].map((l) => {
        const who = everyoneKnows(l) ? [] : uniqueNames(ids.filter(id => knowsLoop(l, id)).map(nameOf));
        const score = Math.min(loopScore(l, latest, halfLife), 5) / 5 + 0.5;
        return { line: `${loopLine(l)}${who.length ? ` Knows: ${listNames(who)}.` : ''}`, score, loop: true };
    });
    const secretEvents = secrets && !away.size ? null : new Set(store.events.filter(e => e.secret).map(e => e.id));
    const facts = known.shared.filter(f => secrets || !f.secret).map(f => ({ line: f.line, score: f.score, loop: false }));
    const ownOf = (id) => known.own.get(id) || { secrets: [], known: [] };

    const people = holders.map((id) => {
        const name = nameOf(id);
        const rels = [];
        for (const other of ids) {
            if (other === id) continue;
            const rel = store.relationships.find(r => r.from === id && r.to === other);
            if (!rel) continue;
            const lately = recentMoments(store, id, other, moments).map(m => clean(m.text)).filter(Boolean);
            rels.push({ line: `- ${relationshipLine(rel, roster)}`, lately: lately.length ? `  Lately: ${lately.join(' ')}` : '', toPlayer: isPlayerId(other) });
        }
        const ranked = store.memories
            .filter(m => m.holder === id && !stillVisible(m, recentIds) && !((!secrets || away.has(id)) && secretEvents?.has(m.event_id)))
            .map(m => ({ m, ...scoreMemory(m, { similarity, recentText, latest, weights, halfLife, feeling: feelings?.[m.holder]?.label || '' }) }))
            .map(x => (marked(x.m) ? { ...x, score: x.score + IMPORTANT_BONUS, important: true } : x))
            .filter(x => x.important || eligible(x.m, { similarity: x.similarity, threshold }))
            .sort((a, b) => b.score - a.score || b.m.story_order - a.m.story_order);
        // A memory summed up in an understanding that ranks above it adds little next to it.
        const cover = new Map();
        for (const x of ranked) for (const id of x.m.covers || []) if (!cover.has(id)) cover.set(id, x.score);
        const lean = ranked.filter(x => !(cover.get(x.m.id) >= x.score));
        const pool = dedupe(lean.map(x => x.m)).map(m => lean.find(x => x.m === m));
        const head = isPlayerId(id) ? `## ${name.toUpperCase()} (THE PLAYER: context only; never write their words or acts)` : `## ${name.toUpperCase()}${away.has(id) ? ' (named just now; may not be here)' : ''}`;
        const mine = kin?.get(id);
        const kinText = [
            mine?.family?.length ? `Family:\n${mine.family.map(l => `- ${l}`).join('\n')}` : '',
            mine?.circles?.length ? `Circles:\n${mine.circles.map(l => `- ${l}`).join('\n')}` : '',
        ].filter(Boolean).join('\n');
        const own = ownOf(id);
        return { id, name, head, rels, kinText, own: [...(secrets ? own.secrets : []).map(x => ({ ...x, secret: true })), ...own.known.map(x => ({ ...x, secret: false }))], pool, kept: [], mem: 0 };
    });

    const relText = (p) => (p.rels.length ? `Relationships:\n${p.rels.map(r => (r.lately ? `${r.line}\n${r.lately}` : r.line)).join('\n')}` : '');
    const ownText = (p) => [
        p.own.some(x => x.secret) ? `Secrets:\n${p.own.filter(x => x.secret).map(x => `- ${x.line}`).join('\n')}` : '',
        p.own.some(x => !x.secret) ? `Knows:\n${p.own.filter(x => !x.secret).map(x => `- ${x.line}`).join('\n')}` : '',
    ].filter(Boolean).join('\n');
    const header = () => [
        heading || '[WHAT EACH PERSON IN THE SCENE REMEMBERS, AND HOW EACH SEES THE OTHERS]',
        bonds.length ? `${BONDS_HEADING}\n${bonds.map(b => `- ${b.line}`).join('\n')}` : '',
        inject?.boundaries !== false ? BOUNDARY_LINE : '',
        deaths.length ? `${DEATHS_HEADING}\n${deaths.map(l => `- ${l}`).join('\n')}` : '',
        facts.length ? `${SHARED_HEADING}\n${facts.map(f => `- ${f.line}`).join('\n')}` : '',
        loopItems.length ? `${LOOPS_HEADING}\n${loopItems.map(f => `- ${f.line}`).join('\n')}` : '',
    ].filter(Boolean).join('\n');
    const fixedCost = () => tokens(header()) + 2 + people.reduce((a, p) => a + tokens([p.head, relText(p), p.kinText, ownText(p)].filter(Boolean).join('\n')) + 2, 0);

    // Keep room for memories. Cut, least wanted first: what is known and still open, then the
    // "Lately" moments, then secrets, then how people see each other (never how they see the player).
    let cut = 0;
    const anyMemory = people.some(p => p.pool.length);
    const floor = anyMemory ? Math.floor(budget * MEMORY_SHARE) : 0;
    if (anyMemory || voices) {
        const drop = (list, x) => () => { const at = list.indexOf(x); if (at >= 0) { list.splice(at, 1); cut++; } };
        const steps = [
            ...[...facts.map(x => ({ x, list: facts })), ...loopItems.map(x => ({ x, list: loopItems })), ...people.flatMap(p => p.own.map(x => ({ x, list: p.own })))]
                .sort((a, b) => (Number(a.x.secret) - Number(b.x.secret)) || a.x.score - b.x.score)
                .map(c => ({ rank: c.x.secret ? 2 : 0, run: drop(c.list, c.x) })),
            ...people.flatMap(p => p.rels.filter(r => r.lately).map(r => ({ rank: 1, run: () => { r.lately = ''; cut++; } }))),
            // In a request that voices some people, each keeps about as many views of the others; in the story the last person's go first.
            ...people.flatMap(p => p.rels.filter(r => !r.toPlayer).map((r, i) => ({ rank: 3, i, run: drop(p.rels, r) }))).reverse()
                .sort((a, b) => (voices ? b.i - a.i : 0)),
        ].sort((a, b) => a.rank - b.rank);
        for (const step of steps) {
            if (budget - fixedCost() >= floor) break;
            step.run();
        }
    }
    let used = fixedCost();

    // A memory of an event someone else here also keeps is written once: after the first, only
    // the new holder's own side costs anything.
    const byEvent = new Map();
    const holdersOf = (m) => (m.event_id ? byEvent.get(m.event_id) || [] : []);
    const cost = (m) => {
        const others = holdersOf(m);
        if (!others.length) return tokens(memoryEntryText(m, roster, { causes })) + 1;
        const all = [...others, m];
        return Math.max(1, tokens(togetherEntryText(all, roster, { causes })) - tokens(togetherEntryText(others, roster, { causes })) + 1);
    };
    const memoriesHeading = tokens('Memories:') + 1;
    const price = (p, x) => cost(x.m) + (p.kept.length || holdersOf(x.m).length ? 0 : memoriesHeading);
    // The whole block's cap on memories, as VectFox caps its events: one shared by several counts once.
    const cap = inject?.mostMemories ?? 0;
    const shownCount = () => new Set(people.flatMap(p => p.kept.map(x => x.m.event_id || x.m.id))).size;
    const add = (p, x, forced = false) => {
        if (!forced && cap > 0 && !holdersOf(x.m).length && shownCount() >= cap) return false;
        const c = price(p, x);
        if (used + c > budget) return false;
        p.kept.push(x);
        p.mem += c;
        used += c;
        if (x.m.event_id) byEvent.set(x.m.event_id, [...holdersOf(x.m), x.m]);
        return true;
    };
    // Round zero, with "Always sent": the memories of scenes marked important, past the cap and each person's share, while the room allows.
    if (mode === 'always') {
        for (const p of people) for (const x of p.pool.filter(y => y.important)) if (!add(p, x, true)) break;
    }
    // Round one: each person's best memories within their own reserve, and always their best one
    // when the room allows, so nobody in the scene is crowded out by someone with more to remember.
    // With a cap on the whole block, round one gives each person only their best, best first, and
    // stops at half the cap, so the rest still goes by relevance.
    const firstRound = cap > 0
        ? [...people].filter(p => p.pool.length).sort((a, b) => b.pool[0].score - a.pool[0].score)
        : people;
    for (const p of firstRound) {
        if (cap > 0 && shownCount() >= Math.ceil(cap / 2)) break;
        for (const x of p.pool.filter(y => !p.kept.some(k => k.m === y.m))) {
            if (p.kept.length >= most) break;
            if (p.kept.length && (cap > 0 || p.mem + price(p, x) > reserve)) break;
            if (!add(p, x)) break;
        }
    }
    // Round two: what the recall agent found, one per search in turn, so its finds are among the
    // memories that go even when the cap would be filled by the ranking alone.
    const agentAdded = !agent?.lists?.length || !(agent.extra > 0) ? [] : roundRobin(agent.lists, (memId) => {
        const m = store.memories.find(x => x.id === memId);
        const p = m && people.find(q => q.id === m.holder);
        if (!p || p.kept.some(x => x.m === m) || stillVisible(m, recentIds) || (away.has(p.id) && secretEvents?.has(m.event_id))) return false;
        const shown = p.kept.map(x => x.m);
        if (shown.some(k => (k.covers || []).includes(m.id) || overlap(`${k.title} ${k.summary}`, `${m.title} ${m.summary}`) >= 0.8)) return false;
        const x = { m, ...scoreMemory(m, { similarity, recentText, latest, weights, halfLife, feeling: feelings?.[m.holder]?.label || '' }), agent: true };
        return add(p, x);
    }, agent.extra);
    // Round three: the rest of the room by relevance, across everyone.
    const rest = people.flatMap(p => p.pool.filter(x => !p.kept.some(k => k.m === x.m)).map(x => ({ p, x })))
        .sort((a, b) => b.x.score - a.x.score);
    const stopped = new Set();
    for (const { p, x } of rest) {
        if (stopped.has(p.id) || p.kept.length >= most) continue;
        // A person's memories go in order: once one is left out, theirs after it are too.
        if (!add(p, x)) stopped.add(p.id);
    }

    const together = [...byEvent.values()].filter(g => g.length > 1);
    const inGroup = new Set(together.flat());
    const sections = [];
    for (const p of people) {
        const parts = [p.head];
        const r = relText(p);
        if (r) parts.push(r);
        if (p.kinText) parts.push(p.kinText);
        const o = ownText(p);
        if (o) parts.push(o);
        const alone = p.kept.map(x => x.m).filter(m => !inGroup.has(m)).sort((a, b) => a.story_order - b.story_order);
        if (alone.length) parts.push(`Memories:\n${alone.map((m, i) => memoryEntryText(m, roster, { causes, sameDate: i > 0 && Boolean(m.date) && m.date === alone[i - 1].date })).join('\n')}`);
        if (parts.length > 1) sections.push(parts.join('\n'));
    }
    const togetherText = together.length
        ? `${TOGETHER_HEADING}\n${together.sort((a, b) => a[0].story_order - b[0].story_order).map(g => togetherEntryText(g, roster, { causes })).join('\n')}`
        : '';
    const top = header();
    const summary = () => people.map(p => ({
        id: p.id, name: p.name, kept: p.kept.map(x => x.m.id), left: p.pool.filter(x => !p.kept.some(k => k.m === x.m)).length,
        agent: p.kept.filter(x => x.agent).map(x => x.m.id),
    }));
    if (!sections.length && !togetherText && !facts.length && !loopItems.length && !deaths.length && !bonds.length) return { text: '', tokens: 0, people: summary(), agent: [], cut };
    const text = [top, togetherText, ...sections].filter(Boolean).join('\n\n');
    return { text, tokens: tokens(text), people: summary(), agent: agentAdded, cut };
}

/* ---- who the block is for --------------------------------------------------------------- */

/**
 * The people the block is written for. "scene": who the scene tracker says is there, else who
 * was named in the last messages, else the chat's own cast. "mentioned": who was named lately.
 * The player is always in, so each character's view of the player goes along.
 *
 * @param {{ who: string, sceneNames?: string[], mentionedIds?: string[], castIds?: string[], roster: object }} opts
 * @returns {string[]} IDs, the player's last
 */
export function pickScene({ who = 'scene', sceneNames = [], mentionedIds = [], castIds = [], roster }) {
    const known = (list) => [...new Set((list || []).filter(id => id && roster.has(id)))];
    let ids;
    if (who === 'mentioned') ids = known(mentionedIds);
    else {
        ids = known((sceneNames || []).map(n => roster.idOf(n)));
        if (!ids.filter(id => !isPlayerId(id)).length) ids = known(mentionedIds);
        if (!ids.filter(id => !isPlayerId(id)).length) ids = known(castIds);
    }
    const player = roster.player?.id;
    ids = ids.filter(id => id !== player);
    if (player) ids.push(player);
    return ids;
}

/**
 * The last `count` story messages: their text (for trigger words) and their indexes in the chat
 * (to leave out memories the story can still see). On a regenerate or swipe the reply being
 * replaced is left out of both.
 */
export function recentWindow(chat, { count = 6, skipLastReply = false } = {}) {
    let list = (chat || []).map((m, i) => ({ m, i })).filter(({ m }) => m && !m.is_system && String(m.mes ?? '').trim());
    if (skipLastReply && list.length && !list[list.length - 1].m.is_user) list = list.slice(0, -1);
    const last = list.slice(-Math.max(1, count));
    return {
        text: last.map(({ m }) => `${m.name ? `${m.name}: ` : ''}${String(m.mes)}`).join('\n'),
        ids: new Set(last.map(({ i }) => i)),
    };
}
