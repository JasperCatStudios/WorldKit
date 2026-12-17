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

import { withoutQuotes } from './cognition-names-core.js';
import { relationshipLine, recentMoments } from './cognition-relations-core.js';
import { DEFAULT_WEIGHTS } from './cognition-settings-core.js';
import { knowledgeFor } from './cognition-knowledge-core.js';
import { isPlayerId } from './cognition-store-core.js';
import { openLoopsFor, loopLine, everyoneKnows } from './cognition-loops-core.js';
import { memorySearchText } from './cognition-search-core.js';
import { roundRobin } from './cognition-agent-core.js';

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

/** One memory as it is sent, whole: every part it has, never cut. */
export function memoryEntryText(m, roster) {
    const holder = roster?.nameOf?.(m.holder) || 'They';
    const head = clean(m.title) || clean(m.summary).slice(0, 80) || 'A memory';
    const lines = [`- ${head}${m.date ? ` (${m.date})` : ''}${m.place ? ` at ${m.place}` : ''}: ${sentence(m.summary)}`.replace(/: $/, '')];
    if (m.narrative) lines.push(`  In ${holder}'s words: ${clean(m.narrative)}`);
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

/**
 * A memory's score, 0 to about 1.2. `similarity` is a Map from a vector search, or null when
 * vectors are off or failed: then its weight is spread over the other signals.
 */
export function scoreMemory(m, { similarity = null, recentText = '', latest = 0, weights = DEFAULT_WEIGHTS, halfLife = 40 } = {}) {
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
    return { score, similarity: sim, hit };
}

/**
 * Whether a memory may be sent at all this turn. With a vector search, a memory must be close in
 * meaning (at least `threshold`), name a trigger, be pinned, or matter a great deal (80 or more):
 * otherwise an unrelated memory would fill the room. Without one, every memory may go and the
 * ranking decides.
 */
export function eligible(m, { similarity = null, hit = false, threshold = 0.25 } = {}) {
    if (similarity === null) return true;
    return similarity >= threshold || hit || m.pinned || (m.importance || 0) >= 80;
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

export const BOUNDARY_LINE = 'Each person below knows only what is written under their own name. Nobody may use, hint at or know what is written under someone else\'s.';

/**
 * Builds the Cognition block for the people in the scene.
 *
 * Every person in the scene who is not the player gets a section: their view of each other person
 * there (one line each, with the last few moments), then their memories. Relationship lines always
 * go in. Memories go in whole, in two rounds: first each person's best within their own reserve, so
 * nobody is crowded out, then the rest of the room goes to whoever has the most relevant memories
 * left, up to `perCharacter` each. A memory that does not fit is left out, never cut.
 *
 * @param {object} store
 * @param {object} roster makeRoster(...)
 * @param {{ scene: string[], recentText?: string, recentIds?: Set<number>, similarity?: Map<string, number>|null,
 *           inject: object, threshold?: number, halfLife?: number, moments?: number,
 *           kin?: Map<string, { family: string[], circles: string[] }>|null }} opts
 *   kin: each person's Family and Circles lines (kinBlockLines), already chosen and counted.
 *   agent: the recall agent's finds (cognition-agent-core.js), { lists: [{ id }][], extra }. After the two rounds,
 *   up to `extra` more memories go in, one per search in turn, each under the same rules as the rest: its holder
 *   is in the scene, it is not in view, not a near-copy of one kept and not summed up in one kept, and it fits.
 * @returns {{ text: string, tokens: number, people: { id: string, name: string, kept: string[], left: number, agent: string[] }[],
 *             agent: { id: string, search: number }[] }}
 */
export function buildCognitionBlock(store, roster, {
    scene = [], recentText = '', recentIds = null, similarity = null, inject, threshold = 0.25, halfLife = 40, moments = 2, kin = null,
    agent = null,
} = {}) {
    const ids = [...new Set(scene)].filter(id => roster.has(id));
    const holders = ids.filter(id => !isPlayerId(id));
    if (!holders.length) return { text: '', tokens: 0, people: [] };
    const latest = store.order || 0;
    const budget = inject?.budgetTokens ?? 1200;
    const reserve = inject?.reserveTokens ?? 100;
    const most = inject?.perCharacter ?? 6;
    const weights = inject?.weights || DEFAULT_WEIGHTS;

    const loopsMost = inject?.loopsPerCharacter ?? 3;
    // A loop with nobody listed (one moved over from Threads) is everyone's, so it goes once, up top.
    const shared = loopsMost ? (store.loops || []).filter(l => l.status === 'open' && everyoneKnows(l)) : [];
    const sharedLines = openLoopsFor({ ...store, loops: shared }, '', { halfLife }).slice(0, loopsMost).map(l => `- ${loopLine(l)}`);
    const header = [
        '[WHAT EACH PERSON IN THE SCENE REMEMBERS, AND HOW EACH SEES THE OTHERS]',
        inject?.boundaries !== false ? BOUNDARY_LINE : '',
        sharedLines.length ? `${LOOPS_HEADING}\n${sharedLines.join('\n')}` : '',
    ].filter(Boolean).join('\n');
    let used = tokens(header) + 2;

    const people = holders.map((id) => {
        const name = roster.nameOf(id);
        const rels = [];
        for (const other of ids) {
            if (other === id) continue;
            const rel = store.relationships.find(r => r.from === id && r.to === other);
            if (!rel) continue;
            let line = `- ${relationshipLine(rel, roster)}`;
            const lately = recentMoments(store, id, other, moments).map(m => clean(m.text)).filter(Boolean);
            if (lately.length) line += `\n  Lately: ${lately.join(' ')}`;
            rels.push(line);
        }
        const ranked = store.memories
            .filter(m => m.holder === id && !stillVisible(m, recentIds))
            .map(m => ({ m, ...scoreMemory(m, { similarity, recentText, latest, weights, halfLife }) }))
            .filter(x => eligible(x.m, { similarity: x.similarity, hit: x.hit, threshold }))
            .sort((a, b) => b.score - a.score || b.m.story_order - a.m.story_order);
        // A memory summed up in an understanding that ranks above it adds little next to it.
        const cover = new Map();
        for (const x of ranked) for (const id of x.m.covers || []) if (!cover.has(id)) cover.set(id, x.score);
        const lean = ranked.filter(x => !(cover.get(x.m.id) >= x.score));
        const pool = dedupe(lean.map(x => x.m)).map(m => lean.find(x => x.m === m));
        const head = `## ${name.toUpperCase()}`;
        const relText = rels.length ? `Relationships:\n${rels.join('\n')}` : '';
        const mine = kin?.get(id);
        const kinText = [
            mine?.family?.length ? `Family:\n${mine.family.map(l => `- ${l}`).join('\n')}` : '',
            mine?.circles?.length ? `Circles:\n${mine.circles.map(l => `- ${l}`).join('\n')}` : '',
        ].filter(Boolean).join('\n');
        // What this person knows that others in the scene may not: only their own rows, and
        // someone else's secret only while its keeper is here.
        const known = knowledgeFor(store, roster, id, { scene: ids, recentText, most: inject?.knowledgePerCharacter ?? 4 });
        const knowText = [
            known.secrets.length ? `Secrets:\n${known.secrets.map(l => `- ${l}`).join('\n')}` : '',
            known.known.length ? `Knows:\n${known.known.map(l => `- ${l}`).join('\n')}` : '',
        ].filter(Boolean).join('\n');
        const loops = loopsMost ? openLoopsFor(store, id, { halfLife }).filter(l => !everyoneKnows(l)).slice(0, loopsMost) : [];
        const loopText = loops.length ? `${LOOPS_HEADING}\n${loops.map(l => `- ${loopLine(l)}`).join('\n')}` : '';
        const fixed = tokens([head, relText, kinText, knowText, loopText].filter(Boolean).join('\n')) + 1;
        used += fixed;
        return { id, name, head, relText, kinText, knowText, loopText, pool, kept: [], mem: 0 };
    });

    const cost = (m) => tokens(memoryEntryText(m, roster)) + 1;
    const memoriesHeading = tokens('Memories:') + 1;
    const price = (p, x) => cost(x.m) + (p.kept.length ? 0 : memoriesHeading);
    const add = (p, x) => {
        const c = price(p, x);
        if (used + c > budget) return false;
        p.kept.push(x);
        p.mem += c;
        used += c;
        return true;
    };
    // Round one: each person's best memories within their own reserve, and always their best one
    // when the room allows, so nobody in the scene is crowded out by someone with more to remember.
    for (const p of people) {
        for (const x of p.pool) {
            if (p.kept.length >= most) break;
            if (p.kept.length && p.mem + price(p, x) > reserve) break;
            if (!add(p, x)) break;
        }
    }
    // Round two: the rest of the room by relevance, across everyone.
    const rest = people.flatMap(p => p.pool.filter(x => !p.kept.includes(x)).map(x => ({ p, x })))
        .sort((a, b) => b.x.score - a.x.score);
    const stopped = new Set();
    for (const { p, x } of rest) {
        if (stopped.has(p.id) || p.kept.length >= most) continue;
        // A person's memories go in order: once one is left out, theirs after it are too.
        if (!add(p, x)) stopped.add(p.id);
    }
    // Round three: what the recall agent found, on top of the rest, one per search in turn.
    const agentAdded = !agent?.lists?.length || !(agent.extra > 0) ? [] : roundRobin(agent.lists, (memId) => {
        const m = store.memories.find(x => x.id === memId);
        const p = m && people.find(q => q.id === m.holder);
        if (!p || p.kept.some(x => x.m === m) || stillVisible(m, recentIds)) return false;
        const shown = p.kept.map(x => x.m);
        if (shown.some(k => (k.covers || []).includes(m.id) || overlap(`${k.title} ${k.summary}`, `${m.title} ${m.summary}`) >= 0.8)) return false;
        const x = { m, ...scoreMemory(m, { similarity, recentText, latest, weights, halfLife }), agent: true };
        return add(p, x);
    }, agent.extra);

    const sections = [];
    for (const p of people) {
        const parts = [p.head];
        if (p.relText) parts.push(p.relText);
        if (p.kinText) parts.push(p.kinText);
        if (p.knowText) parts.push(p.knowText);
        if (p.loopText) parts.push(p.loopText);
        if (p.kept.length) {
            const shown = p.kept.map(x => x.m).sort((a, b) => a.story_order - b.story_order);
            parts.push(`Memories:\n${shown.map(m => memoryEntryText(m, roster)).join('\n')}`);
        }
        if (parts.length > 1) sections.push(parts.join('\n'));
    }
    if (!sections.length && !sharedLines.length) return { text: '', tokens: 0, people: people.map(p => ({ id: p.id, name: p.name, kept: [], left: p.pool.length, agent: [] })), agent: [] };
    const text = [header, ...sections].join('\n\n');
    return {
        text,
        tokens: tokens(text),
        people: people.map(p => ({
            id: p.id, name: p.name, kept: p.kept.map(x => x.m.id), left: p.pool.filter(x => !p.kept.includes(x)).length,
            agent: p.kept.filter(x => x.agent).map(x => x.m.id),
        })),
        agent: agentAdded,
    };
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
