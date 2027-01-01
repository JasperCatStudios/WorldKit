/**
 * WorldKit Cognition: reading the story (fork). Two passes, both run by WorldKit itself on its
 * own connection after the story reply is in, so nothing waits on the story model:
 *
 *   light pass   Every reply. Events (what happened, who took part, who saw or heard which
 *                part), each character's own memories of them, and relationship moments.
 *   check        Every few replies and on demand. For each pair it is given, the current
 *                status, stance tags and summary of one direction, or an explicit "no change",
 *                so a silent model is noticed rather than leaving everyone a stranger.
 *
 * The model is given the cast as short IDs (C1, C2, P for the player) and anything that names
 * someone it was not given is dropped. Every text it returns is checked for pronouns: a pronoun
 * that can only mean one person is rewritten with the name, and a record that still has one is
 * dropped (or loses that field), never kept as it came. Quotes must be words that really are in
 * the messages read. The player never gets a memory, and nothing here changes how the player
 * feels about anyone.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { spokenText } from './spoken-core.js';
import { DEATH_RULES, DEATH_SHAPE, RETURN_RULES, RETURN_SHAPE } from './cognition-deaths-core.js';
import {
    str, TEXT, tagList, addRecord, findRelationship, setRelationshipState, noteAdded, noteChanged, noteSuperseded,
    momentsOf, isPlayerId, AWARENESS, MEMORY_KINDS, memoryKind, learnPronouns, genderLookup,
} from './cognition-store-core.js';
import { AWARE_RANK, currentKnowledge, rowsForEvent, usefulPart } from './cognition-knowledge-core.js';
import { findPronouns, fixPronouns, fixPronounsBy, namesIn } from './cognition-names-core.js';
import { relationshipLine } from './cognition-relations-core.js';
import { KIN_RULES, KIN_SHAPE, STANDING_RULES, STANDING_SHAPE, REPUTATION_RULES, REPUTATION_SHAPE } from './cognition-kin-story-core.js';
import { copiedFrom } from './cognition-there-core.js';
import { LOOP_RULES, LOOP_SHAPE } from './cognition-loops-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const int = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** At most this much of one read is kept, so a runaway answer cannot flood the store. */
export const PER_READ = Object.freeze({ events: 6, memories: 12, moments: 12, learned: 8, claims: 4 });

/* ---- the model's answer -------------------------------------------------------------- */

/** The first balanced {...} in some text, or ''. */
function firstJsonObject(text) {
    const s = String(text ?? '');
    const start = s.indexOf('{');
    if (start === -1) return '';
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i++) {
        const c = s[i];
        if (inStr) {
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') inStr = true;
        else if (c === '{') depth++;
        else if (c === '}' && --depth === 0) return s.slice(start, i + 1);
    }
    return '';
}

/** The reply with thinking blocks taken out (a block left open takes the rest of the reply). */
export function withoutThinking(raw) {
    return String(raw ?? '')
        .replace(/<(think|thinking|thought|reasoning)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/<(think|thinking|thought|reasoning)\b[^>]*>[\s\S]*$/i, '')
        .replace(/```(?:json)?/gi, '');
}

const noTrailingCommas = (json) => json.replace(/,\s*([}\]])/g, '$1');

/**
 * Mends the brackets of a nearly right JSON object: a list closed too early ("}],{"), a bracket left out or of the
 * wrong kind, and a reply that stops in the middle (what is not complete is left out). `cut`: it stopped in the middle.
 */
export function mendJson(raw) {
    const s = withoutThinking(raw);
    const start = s.indexOf('{');
    if (start === -1) return { json: '', cut: false };
    const open = [];
    const closers = () => [...open].reverse().map(c => (c === '{' ? '}' : ']')).join('');
    let out = '';
    let whole = '';     // up to the last complete entry, closed off
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i++) {
        const c = s[i];
        if (inStr) {
            out += c;
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') inStr = true;
        if (c === '{' || c === '[') open.push(c);
        if (c !== '}' && c !== ']') { out += c; continue; }
        const mine = c === '}' ? '{' : '[';
        // A list inside an object, closed and followed by another entry: it was not finished yet.
        if (c === ']' && open[open.length - 1] === '[' && open[open.length - 2] === '{' && /^\s*,\s*\{/.test(s.slice(i + 1, i + 40))) continue;
        if (!open.includes(mine)) continue;
        while (open[open.length - 1] !== mine) out += open.pop() === '{' ? '}' : ']';
        open.pop();
        out += c;
        if (!open.length) return { json: out, cut: false };
        whole = out + closers();
    }
    return { json: whole, cut: true };
}

/**
 * How many tokens a light pass may answer with. Each person after the sixth brings memories and moments of their own, and
 * circles, promises and deaths come last: with too little room they are what goes missing. It is a ceiling, not a cost.
 */
export function lightReplyBudget(maxTokens, people) {
    return Number(maxTokens) + 150 * Math.max(0, Number(people || 0) - 6);
}

/** Whether a reply stopped before its JSON was finished: the reply budget was too small for it. */
export function replyWasCut(raw) {
    return !firstJsonObject(withoutThinking(raw)) && mendJson(raw).cut;
}

/**
 * The JSON object a model replied with, or null. Tolerant of thinking blocks, code fences, prose
 * around it, a trailing comma, wrong brackets and a reply that was cut off.
 */
export function parseJsonReply(raw) {
    const json = firstJsonObject(withoutThinking(raw));
    for (const make of [() => json, () => noTrailingCommas(json), () => noTrailingCommas(mendJson(raw).json)]) {
        try {
            const data = JSON.parse(make());
            if (isObj(data)) return data;
        } catch { /* try the next form */ }
    }
    return null;
}

/** Why a reply could not be used, in a line. */
export function describeBadReply(raw) {
    const text = String(raw ?? '');
    if (!text.trim()) return 'the reply was empty (a thinking model may have used the whole reply budget; raise Reply Budget)';
    if (/<(think|thinking|reasoning)\b/i.test(text) && !withoutThinking(text).trim()) return 'the reply ended while the model was still thinking; raise Reply Budget';
    return `the reply was not JSON (it began: "${clip(withoutThinking(text), 80)}")`;
}

/* ---- the cast, as short IDs ---------------------------------------------------------- */

/**
 * The people a pass may name, as short IDs: P for the player, C1, C2... for characters, in the
 * order given. The model answers with these; a name of one of these people is accepted too
 * (small models often write the name), and anything else is nobody.
 *
 * @param {object} roster makeRoster(...)
 * @param {string[]} ids Real IDs, the player's included or not.
 */
export function castTable(roster, ids) {
    const rows = [];
    let n = 0;
    for (const id of [...new Set(ids || [])]) {
        const p = roster.get(id);
        if (!p) continue;
        rows.push({ short: p.player ? 'P' : `C${++n}`, id, name: p.name, aliases: p.aliases.filter(a => !a.isRegex).map(a => a.pattern), regexes: p.aliases.filter(a => a.isRegex).map(a => a.pattern), player: p.player });
    }
    const byShort = new Map(rows.map(r => [r.short.toLowerCase(), r]));
    const given = new Set(rows.map(r => r.id));
    return {
        rows,
        ids: rows.map(r => r.id),
        /** The real ID for what the model wrote (a short ID or a given person's name), or ''. */
        real(v) {
            const t = String(v ?? '').trim().replace(/^\[|\]$/g, '');
            if (!t) return '';
            const hit = byShort.get(t.toLowerCase());
            if (hit) return hit.id;
            const id = roster.idOf(t);
            return given.has(id) ? id : '';
        },
        shortOf: (id) => rows.find(r => r.id === id)?.short || '',
        /** The lines that tell the model who is who. */
        lines() {
            return rows.map(r => `${r.short} = ${r.name}${r.player ? ' (the player)' : ''}${r.aliases.length ? ` (also called ${r.aliases.slice(0, 4).join(', ')})` : ''}`);
        },
        /** Saved with a remembered answer, so swiping back maps the IDs the same way. */
        toJSON: () => Object.fromEntries(rows.map(r => [r.short, r.id])),
    };
}

/** A table rebuilt from a saved one ({ short: realId }), for a remembered answer. */
export function castTableFrom(roster, saved) {
    const entries = Object.entries(isObj(saved) ? saved : {});
    const table = castTable(roster, entries.map(([, id]) => id));
    const map = new Map(entries.map(([s, id]) => [s.toLowerCase(), id]));
    const real = table.real;
    table.real = (v) => {
        const t = String(v ?? '').trim().toLowerCase();
        const id = map.get(t);
        return id && roster.has(id) ? id : real(v);
    };
    return table;
}

/* ---- names, never pronouns ----------------------------------------------------------- */

const MASC = new Set(['he', 'him', 'his', 'himself']);
const FEM = new Set(['she', 'her', 'hers', 'herself']);
const familyOf = (p) => (MASC.has(p) ? 'm' : FEM.has(p) ? 'f' : '');

/**
 * A text made safe to keep. WorldKit does not know anyone's gender, so a pronoun is rewritten
 * only when it cannot mean anyone else:
 *
 *  - A text that starts with He or She means its owner (the memory's holder, the moment's first
 *    person), because the passes write from that side.
 *  - Otherwise he, him, his, she or her are rewritten only when the text names nobody, and the
 *    record has exactly one person of its own.
 *
 * Anything else (they, I, you, we, both he and she, or a pronoun beside other names) is left
 * unresolved, and the caller drops the record or the field rather than guess.
 *
 * @param {string} text
 * @param {string[]} own The record's own people by name, its owner first.
 * @param {string[]} allNames Everyone WorldKit can name.
 * @returns {{ text: string, ok: boolean, pronouns: string[] }}
 */
export function namedText(text, own, allNames, opts = {}) {
    const first = byNames(text, own, allNames);
    if (first.ok || !opts.genderOf) return first;
    return byGender(String(text ?? '').trim(), own, allNames, opts) || first;
}

/**
 * The second try, when WorldKit knows people's pronouns (genderOf: a name to 'm', 'f' or '').
 * Each he or she is rewritten when exactly one person the text names, or the record's own, has
 * those pronouns. I, me and my mean the holder when firstPerson names one (a memory, written
 * from the holder's side). They, we and you are never guessed.
 * @returns {{ text: string, ok: boolean, pronouns: string[] } | null} null: no sure rewrite
 */
function byGender(t, own, allNames, { genderOf, firstPerson = '' }) {
    const found = findPronouns(t);
    if (!found.length) return null;
    const firstOk = Boolean(firstPerson) && found.every(p => familyOf(p) || FIRST_SINGULAR.has(p));
    if (!found.every(p => familyOf(p) || (firstOk && FIRST_SINGULAR.has(p)))) return null;
    const people = [...new Set([...namesIn(t, allNames), ...(own || []).map(n => String(n || '').trim()).filter(Boolean)])];
    const byFamily = firstOk ? { first: firstPerson } : {};
    for (const fam of new Set(found.map(familyOf).filter(Boolean))) {
        const match = people.filter(n => genderOf(n) === fam);
        // Somebody else it names whose pronouns are not known could be meant just as well: "Rangiku held Mia's hands to calm her".
        if (match.length !== 1 || people.some(n => !genderOf(n))) return null;
        byFamily[fam] = match[0];
    }
    const fixed = fixPronounsBy(t, byFamily);
    return fixed.unresolved.length ? null : { text: fixed.text, ok: true, pronouns: [] };
}

const FIRST_SINGULAR = new Set(['i', 'me', 'my', 'mine', 'myself']);

function byNames(text, own, allNames) {
    let t = String(text ?? '').trim();
    const found = findPronouns(t);
    if (!t || !found.length) return { text: t, ok: true, pronouns: [] };
    const bad = (list = findPronouns(t)) => ({ text: t, ok: false, pronouns: list });
    if (found.some(p => !familyOf(p))) return bad(found);
    const owner = String(own?.[0] || '').trim();
    const lead = /^(\s*)(He|She)\b/.exec(t);
    let leadFamily = '';
    if (lead && owner) {
        leadFamily = lead[2] === 'He' ? 'm' : 'f';
        t = `${lead[1]}${owner}${t.slice(lead[0].length)}`;
    }
    const rest = findPronouns(t);
    if (!rest.length) return { text: t, ok: true, pronouns: [] };
    const families = new Set(rest.map(familyOf));
    if (families.size > 1 || (leadFamily && !families.has(leadFamily))) return bad(rest);
    const named = namesIn(t, allNames);
    let who = '';
    if (leadFamily) who = named.every(n => n.toLowerCase() === owner.toLowerCase()) ? owner : '';
    else if (!named.length && new Set((own || []).filter(Boolean)).size === 1) who = owner;
    if (!who) return bad(rest);
    const fixed = fixPronouns(t, [who]);
    return { text: fixed.text, ok: !fixed.unresolved.length, pronouns: fixed.unresolved };
}

/* ---- quotes -------------------------------------------------------------------------- */

const squash = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Quotes kept: words that really were said aloud in the messages read, with a speaker the pass was given. A thought is not kept.
 * Speakers are stored as names, so a quote reads the same after an export.
 */
export function keptQuotes(list, table, roster, source, max = 4) {
    // Only words said aloud: a thought is never a quote (spoken-core.js).
    const haystack = squash(spokenText(source));
    const out = [];
    for (const q of Array.isArray(list) ? list : []) {
        if (!isObj(q)) continue;
        const text = str(q.text ?? q.words ?? q.quote, TEXT.quote).replace(/^["“”']+|["“”']+$/g, '').trim();
        const id = table.real(q.speaker ?? q.who);
        if (!text || !id) continue;
        const key = squash(text);
        if (key.length < 3 || !haystack.includes(key)) continue;
        if (out.some(o => squash(o.text) === key)) continue;
        out.push({ speaker: roster.nameOf(id), text });
        if (out.length >= max) break;
    }
    return out;
}

/* ---- the light pass ------------------------------------------------------------------ */

export const LIGHT_SYSTEM = [
    'You read the NEW MESSAGE of a roleplay and note what the people in it will remember.',
    'Reply with ONE JSON object and nothing else. No explanation, no code fence.',
    '',
    'Rules:',
    '- Use only the IDs from PEOPLE. Anyone not listed is ignored.',
    '- Write every text in the third person with names. Never write he, she, they, him, her, his, their, I, me, my, we, you or your. Write "Jeralt warned Byleth", not "He warned me".',
    '- Only what happens or is said in the NEW MESSAGE. The earlier messages are context only.',
    '- A line that starts with a name in brackets, such as ⟦Rukia Kuchiki⟧, is said or thought by that person. Use those tags to tell who speaks and who acts, and write their names, never he or she.',
    '- Words in quotation marks after the name are said aloud. Words in parentheses after the name, between asterisks, in italics or told as thinking are a thought: nobody else heard it. A thought can shape that person\'s own memory or belief, but it is never a quote, never an event, and never something another person knows.',
    '- An event is something that happened. participants: who took part. witnesses: who was there but saw or heard only part of it, with "part" saying which part.',
    '- One event for each separate thing that happened or was told, up to 4. A long message usually holds more than one: a talk that reveals something and a fight after it are two events.',
    '- details: on an event, at most 30 words with names: the plain facts someone could ask about weeks later that the summary leaves out. What was revealed, who has or gave which object, what was agreed or paid and how much, how it ended. Name each thing exactly as the message does. No moods, looks or gestures. "" when there are none.',
    '- unaware: on an event, who it was done to or near but who did not know it happened: asleep, unconscious, hidden from, looking away. Never in participants or witnesses, no memory of it, and never told it unless a later message shows them finding out.',
    '- pronouns: for each person in PEOPLE whose pronouns the messages show, "he", "she" or "they". It only helps fix a stray pronoun; still write names.',
    '- A memory belongs to one character, never P, written from that character\'s side, and only for something that character took part in, saw or heard. Skip small talk.',
    `- kind: what the memory is about, one of ${MEMORY_KINDS.join(', ')}. experience: something that happened to them. bond: a moment that brought two people closer. conflict: a fight, a betrayal or a falling out. revelation: finding out something that changes how they see things. loss: a death, a parting or something taken away. achievement: a win, a skill learned or a goal reached. routine: a habit or something that happens again and again. belief: something they now hold true. goal: something they want and mean to get. fear: something they dread or now avoid.`,
    '- importance: 0 to 100 (100 changes a life). emotional_intensity: 0 to 100.',
    '- quotes: up to 4 lines said aloud in the NEW MESSAGE (or sent as a text), copied word for word, with the speaker\'s ID. Never a thought.',
    '- cause: what led to it, in one short line with names, only when the messages show it. result: what came of it right after, in one short line with names, only when the NEW MESSAGE shows it. Else "".',
    '- A moment is a turning point or a shared moment between two people, from one side ("from") toward the other ("to"). "from" is never P. first_meeting is true only when the message shows the two had never met.',
    '- Someone the NEW MESSAGE only talks about, thinks of or remembers is not there: no memory of theirs, and never "from" in a moment. They can be "to" when someone who is there clearly feels something new about them. List them in "absent".',
    '- Being in the same room or the same group is not a moment. Neither is a relationship that is simply as it always was. A moment needs something said, done or thought in the NEW MESSAGE by "from" about "to".',
    '- secret: on an event, the IDs of the people keeping it hidden from others, only when the message shows it is a secret.',
    '- learned: someone (never P) found out about something they did not take part in: an event of the NEW MESSAGE ("e1") or one of the KNOWN EVENTS ("K1"). awareness: full, partial, suspicion or rumor. how: told, overheard, inference, document or rumor. from: the ID of who told them, if anyone. what: what they now know, with names.',
    '- learned can also hold a wrong belief: believes is what that person now wrongly thinks, with names. Someone who finds out a claim was false: learned with that claim\'s ref, awareness full, no believes.',
    '- claims: something someone said that is false or may be false: a lie, a cover story, a mistake passed on. Not true statements. by: who said it. to: who heard it. said: what was claimed, with names, as a plain statement. truth: "false" only when the NEW MESSAGE or KNOWN EVENTS show it is false, else "unknown". about: the event it is about (e1 or K1), if any. doubted_by: who heard it and does not believe it.',
    '- Nothing worth keeping: {"absent":[],"events":[],"memories":[],"moments":[],"learned":[],"claims":[]}',
    '',
    'Shape:',
    '{"pronouns":{"C1":"he","P":"she"},"absent":[],',
    ' "events":[{"ref":"e1","summary":"","details":"","place":"","participants":["C1"],"witnesses":[{"id":"C2","part":""}],"unaware":[],"secret":[],"quotes":[{"speaker":"C1","text":""}]}],',
    ' "memories":[{"holder":"C1","event":"e1","kind":"experience","title":"","summary":"","narrative":"","importance":60,"emotional_intensity":40,"emotions":[""],"triggers":[""],"quotes":[{"speaker":"C1","text":""}],"impact":"","cause":"","result":""}],',
    ' "moments":[{"from":"C1","to":"P","event":"e1","text":"","stance_tags":[""],"first_meeting":false}],',
    ' "learned":[{"who":"C2","event":"K1","from":"C1","awareness":"full","how":"told","what":"","believes":""}],',
    ' "claims":[{"by":"C1","to":["C2"],"said":"","truth":"false","about":"K1","doubted_by":[]}]}',
].join('\n');

/**
 * The light pass's prompt.
 * @param {{ table: object, earlier?: string, message: string, speaker?: string, date?: string, place?: string, known?: string[], kin?: { circles: string[] } | null }} ctx
 *   known: the KNOWN EVENTS lines (knownEventsTable), so the model can say who learned about one.
 *   kin: while family trees or circles are on, the circles of the people's worlds (one line each),
 *   so the model can note a wedding, a birth, a death or someone joining or leaving a circle.
 *   loops: while open loops are on, { lines } from openLoopsTable (may be empty), so the model can
 *   say which were settled and note new ones. null leaves loops out of the prompt.
 *   away: the IDs of who is not in the NEW MESSAGE's scene (whoIsThere), so nothing is noted from their side.
 *   deaths: while deaths are kept, { dead: names } of who died so far, so the model can note a death, or that one of them lives.
 */
export function buildLightPrompt({ table, earlier = '', message, speaker = '', date = '', place = '', known = [], kin = null, loops = null, states = '', deaths = null, away = [] }) {
    const user = [
        `### PEOPLE\n${table.lines().join('\n')}`,
        away.length ? `### NOT THERE (named earlier or only talked about: no memory or moment of theirs)\n${away.map(id => `${table.shortOf(id)} = ${table.rows.find(r => r.id === id)?.name}`).join('\n')}` : '',
        kin?.circles?.length ? `### CIRCLES\n${kin.circles.join('\n')}` : '',
        known.length ? `### KNOWN EVENTS (for "learned" only)\n${known.join('\n')}` : '',
        loops?.lines?.length ? `### OPEN LOOPS (for "settled" only)\n${loops.lines.join('\n')}` : '',
        deaths?.dead?.length ? `### DEAD SO FAR\n${deaths.dead.join('\n')}` : '',
        date || place ? `### WHEN AND WHERE\n${[date && `Date: ${date}`, place && `Place: ${place}`].filter(Boolean).join('\n')}` : '',
        earlier ? `### EARLIER (context only)\n${earlier}` : '',
        `### NEW MESSAGE${speaker ? ` (${speaker})` : ''}\n${message}`,
        states ? `### INTERNAL STATES AFTER THE NEW MESSAGE (context only)\nThe tracker's notes on thoughts, moods, agendas and whereabouts. Use them to tell who feels what, who is where and who is aware of what. A private thought is known only to its thinker, and nothing here happened unless the NEW MESSAGE shows it.\n${states}` : '',
        '### TASK\nReturn the JSON.',
    ].filter(Boolean).join('\n\n');
    return { system: lightSystem({ kin: Boolean(kin), standing: standingAsked(kin), reputation: reputationAsked(kin), loops: Boolean(loops), deaths: Boolean(deaths), dead: Boolean(deaths?.dead?.length) }), user };
}

/** Whether a reading is asked how circles stand: only with two circles or more to choose from. */
export const standingAsked = (kin) => (kin?.circles?.length || 0) >= 2;
/** Whether it is asked what circles think of people: with a circle to choose from, unless that is switched off. */
export const reputationAsked = (kin) => (kin?.circles?.length || 0) >= 1 && kin.reputation === true;

/** The light pass's system prompt, with the family, standing, reputation and loop rules (and their lists in its shape) when each is on. */
export function lightSystem({ kin = false, standing = false, reputation = false, loops = false, deaths = false, dead = false } = {}) {
    let out = LIGHT_SYSTEM;
    const lists = [];
    // A death has a list of its own, with how it came, so the family list does not ask for it as well.
    const family = deaths ? KIN_RULES.replace(' "death" (who died),', '') : KIN_RULES;
    for (const [on, rules, shape] of [[kin, family, KIN_SHAPE], [kin && standing, STANDING_RULES, STANDING_SHAPE],
        [kin && reputation, REPUTATION_RULES, REPUTATION_SHAPE], [loops, LOOP_RULES, LOOP_SHAPE],
        [deaths, DEATH_RULES, DEATH_SHAPE], [deaths && dead, RETURN_RULES, RETURN_SHAPE]]) {
        if (!on) continue;
        out = out.replace('\n- Nothing worth keeping', `\n${rules}\n- Nothing worth keeping`);
        lists.push(`${shape},`);
    }
    // The short lists stand before the long memories: an answer that runs out of room loses a memory, not a war or a death.
    // The example of an empty answer names every list as well: with five of them shown, a model leaves the others out.
    const names = lists.join('\n').match(/(?<=^ ")[a-z]+(?=":)/gm) || [];
    if (names.length) out = out.replace('"events":[],"memories":[]', `"events":[],${names.map(n => `"${n}":[]`).join(',')},"memories":[]`);
    if (lists.length) out = out.replace('\n "memories":', `\n${lists.join('\n')}\n "memories":`).replace('\n- Nothing worth keeping', '\n- Write every list of the shape, in its order: the short ones before "memories". One with nothing in it is [].\n- Nothing worth keeping');
    return out;
}

/** The light pass's system prompt with the family rules and the "family" list in its shape. */
export const lightSystemWithKin = () => lightSystem({ kin: true });

/** An event's facts to look up later, or '' when there are none, they only repeat the summary, or (strict) a pronoun in them is unclear. */
function detailsOf(e, summary, own, allNames, { genderOf, strict }) {
    const t = namedText(str(e.details), own, allNames, { genderOf });
    if (!t.text || (!t.ok && strict) || t.text.toLowerCase() === summary.toLowerCase()) return '';
    return wholeSentences(t.text, DETAILS_CHARS);
}

/** The most kept of an event's details: a small model writes on past what it was asked for, and every line costs room in the story. */
const DETAILS_CHARS = 280;

/** The sentences of a text that fit, or its start when not even the first does. */
function wholeSentences(text, most) {
    if (text.length <= most) return text;
    const cut = text.slice(0, most);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    return end > 40 ? cut.slice(0, end + 1) : clip(text, most);
}

const listOf = (v) => (Array.isArray(v) ? v.filter(isObj) : []);

/**
 * Keeps what a light pass found. Everything kept is noted on the read, so undo, a swipe, a
 * regenerate or a delete takes back exactly this.
 *
 * @param {object} store
 * @param {object} answer parseJsonReply(...)
 * Each event also leaves a knowledge row for every character in it (participants fully,
 * witnesses in part). Those rows go with their event, so they are not listed on their own.
 *
 * @param {{ table: object, roster: object, read: object, source: object, text: string, date?: string, place?: string, now?: number, known?: Map<string,string> }} ctx
 *   text: the messages read (the new one and the earlier ones), for checking quotes.
 *   known: K1… to event IDs, from knownEventsTable, for what someone learned about an older event.
 *   scene: whoIsThere(...) of the message. With it, only someone who is there remembers, learns or feels anything.
 * @returns {{ added: { kind: string, id: string, label: string }[], dropped: { what: string, why: string }[] }}
 */
export function applyLightPass(store, answer, { table, roster, read, source, text, date = '', place = '', now = Date.now(), known = new Map(), strict = false, scene = null }) {
    const added = [];
    const dropped = [];
    const allNames = roster.people.map(p => p.name);
    const nameOf = (id) => roster.nameOf(id);
    const drop = (what, why) => dropped.push({ what: clip(what, 80), why });
    const a = isObj(answer) ? answer : {};
    const refs = new Map();
    const unawareOf = new Map();
    learnPronouns(store, a.pronouns, table);
    const genderOf = genderLookup(store, roster);
    // The model's own word counts too, except against someone who speaks in the message.
    const saidAway = new Set((Array.isArray(a.absent) ? a.absent : []).map(table.real).filter(id => id && !isPlayerId(id) && !scene?.tagged.has(id)));
    const there = (id) => !scene || (scene.there.has(id) && !saidAway.has(id));
    const named = (id) => !scene || scene.named.has(id);
    const AWAY = 'not in this scene';

    for (const e of listOf(a.events).slice(0, PER_READ.events * 2)) {
        if (added.filter(x => x.kind === 'event').length >= PER_READ.events) break;
        // Someone asleep or unaware is never one who knows, whatever else the reading says.
        const unaware = new Set((Array.isArray(e.unaware) ? e.unaware : []).map(table.real).filter(Boolean));
        const participants = [...new Set((Array.isArray(e.participants) ? e.participants : []).map(table.real).filter(Boolean))].filter(id => !unaware.has(id));
        const witnesses = listOf(e.witnesses).map(w => ({ id: table.real(w.id ?? w.who), part: str(w.part, TEXT.short) }))
            .filter(w => w.id && !participants.includes(w.id) && !unaware.has(w.id));
        const strangers = [...participants, ...witnesses.map(w => w.id)].filter(id => !named(id));
        if (strangers.length) {
            drop(`event people ${strangers.map(nameOf).join(', ')}`, AWAY);
            participants.splice(0, participants.length, ...participants.filter(named));
            witnesses.splice(0, witnesses.length, ...witnesses.filter(w => named(w.id)));
        }
        const unknown = (Array.isArray(e.participants) ? e.participants : []).filter(x => !table.real(x));
        if (unknown.length) drop(`event people ${unknown.join(', ')}`, 'not someone it was given');
        if (!participants.length && !witnesses.length) { drop(e.summary || 'an event', 'nobody it was given took part'); continue; }
        const own = [...participants, ...witnesses.map(w => w.id)].map(nameOf);
        const summary = namedText(str(e.summary), own, allNames, { genderOf });
        if (!summary.text) { drop('an event', 'no summary'); continue; }
        // A he or she WorldKit cannot place is kept as written (Jessie, Dec 18): who took part is
        // in the note's own fields. Only the Drop Unclear Pronouns setting drops it.
        if (!summary.ok && strict) { drop(summary.text, `pronouns (${summary.pronouns.join(', ')})`); continue; }
        for (const w of witnesses) {
            const part = namedText(w.part, own, allNames, { genderOf });
            w.part = part.ok || !strict ? usefulPart(part.text) : '';
        }
        const keepers = [...new Set((Array.isArray(e.secret) ? e.secret : []).map(table.real).filter(id => id && (participants.includes(id) || witnesses.some(w => w.id === id))))];
        const ev = addRecord(store, 'event', {
            kind: 'event', summary: summary.text, narrative: detailsOf(e, summary.text, own, allNames, { genderOf, strict }), place: str(e.place, TEXT.short) || str(place, TEXT.short), date, participants, witnesses, unaware: [...unaware],
            secret: keepers.length ? { owners: keepers } : null,
            quotes: keptQuotes(e.quotes, table, roster, text), source,
        }, { now });
        noteAdded(read, 'event', ev.id);
        for (const row of rowsForEvent(ev, roster, { date })) addRecord(store, 'knowledge', { ...row, source }, { now });
        added.push({ kind: 'event', id: ev.id, label: ev.summary });
        if (e.ref !== undefined) refs.set(String(e.ref), ev);
        if (e.ref !== undefined && unaware.size) unawareOf.set(String(e.ref), unaware);
    }

    const eventFor = (ref) => (ref === undefined || ref === null || ref === '' ? null : refs.get(String(ref)) || null);
    // What is kept with no event of its own stands where this message's first event does, else where its header says.
    const kept = new Set(added.filter(x => x.kind === 'event').map(x => x.id));
    const here = store.events.find(x => kept.has(x.id) && x.place)?.place || str(place, TEXT.short);
    const wasUnaware = (ref, id) => Boolean(ref !== undefined && ref !== null && unawareOf.get(String(ref))?.has(id));
    const seen = new Set();

    for (const m of listOf(a.memories)) {
        if (added.filter(x => x.kind === 'memory').length >= PER_READ.memories) break;
        const holder = table.real(m.holder ?? m.character ?? m.name);
        if (!holder) { drop(`memory for ${m.holder ?? 'nobody'}`, 'not someone it was given'); continue; }
        if (isPlayerId(holder)) { drop(`memory for ${nameOf(holder)}`, 'the player keeps no memories'); continue; }
        if (!there(holder)) { drop(`memory for ${nameOf(holder)}`, AWAY); continue; }
        if (wasUnaware(m.event ?? m.event_ref, holder)) { drop(`memory for ${nameOf(holder)}`, 'did not know it happened'); continue; }
        const own = [nameOf(holder)];
        const summary = namedText(str(m.summary ?? m.memory), own, allNames, { genderOf, firstPerson: nameOf(holder) });
        if (!summary.text) { drop(`memory for ${nameOf(holder)}`, 'no summary'); continue; }
        // A he or she WorldKit cannot place is kept as written (Jessie, Dec 18): who took part is
        // in the note's own fields. Only the Drop Unclear Pronouns setting drops it.
        if (!summary.ok && strict) { drop(summary.text, `pronouns (${summary.pronouns.join(', ')})`); continue; }
        const key = `${holder}|${summary.text.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const field = (v, max) => { const r = namedText(str(v, max), own, allNames, { genderOf, firstPerson: nameOf(holder) }); return r.ok || !strict ? r.text : ''; };
        const ev = eventFor(m.event ?? m.event_ref);
        const mem = addRecord(store, 'memory', {
            holder,
            event_id: ev?.id || '',
            title: field(m.title, TEXT.title) || clip(summary.text, 60),
            type: memoryKind(m.kind ?? m.type),
            summary: summary.text,
            narrative: field(m.narrative, TEXT.narrative),
            importance: int(m.importance, 0, 100, 50),
            emotional_intensity: int(m.emotional_intensity ?? m.intensity, 0, 100, 30),
            emotions: tagList(m.emotions),
            triggers: tagList(m.triggers, 12),
            quotes: keptQuotes(m.quotes, table, roster, text),
            impact: field(m.impact, TEXT.short),
            cause: field(m.cause, TEXT.short),
            result: field(m.result, TEXT.short),
            place: ev?.place || here,
            date,
            source,
        }, { now });
        noteAdded(read, 'memory', mem.id);
        added.push({ kind: 'memory', id: mem.id, label: `${nameOf(holder)}: ${mem.title}` });
    }

    for (const m of listOf(a.moments)) {
        if (added.filter(x => x.kind === 'moment').length >= PER_READ.moments) break;
        const from = table.real(m.from);
        const to = table.real(m.to);
        if (!from || !to) { drop(`moment ${m.from ?? '?'} to ${m.to ?? '?'}`, 'not someone it was given'); continue; }
        if (from === to) continue;
        if (isPlayerId(from)) { drop(`moment from ${nameOf(from)}`, 'the player\'s side is set by hand'); continue; }
        if (!there(from) || !named(to)) { drop(`moment ${nameOf(from)} to ${nameOf(to)}`, AWAY); continue; }
        const own = [nameOf(from), nameOf(to)];
        const said = namedText(str(m.text ?? m.summary), own, allNames, { genderOf });
        if (!said.text) continue;
        if (!said.ok && strict) { drop(said.text, `pronouns (${said.pronouns.join(', ')})`); continue; }
        const key = `${from}>${to}|${said.text.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const ev = eventFor(m.event ?? m.event_ref);
        const mo = addRecord(store, 'moment', {
            from, to, text: said.text, stance_tags: tagList(m.stance_tags ?? m.tags), event_id: ev?.id || '', date, place: ev?.place || here,
            pinned: m.first_meeting === true, source,
        }, { now });
        noteAdded(read, 'moment', mo.id);
        added.push({ kind: 'moment', id: mo.id, label: said.text, first: m.first_meeting === true });
    }

    for (const c of listOf(a.claims)) {
        if (added.filter(x => x.kind === 'event' && x.claim).length >= PER_READ.claims) break;
        const by = table.real(c.by ?? c.speaker);
        const to = [...new Set((Array.isArray(c.to) ? c.to : [c.to]).map(table.real).filter(id => id && id !== by))];
        if (!by || !to.length) { drop(`claim by ${c.by ?? '?'}`, 'not someone it was given'); continue; }
        // What someone claims is kept only as written with names: a pronoun in it could mean the
        // speaker or a listener, and a wrong guess would put a false belief on the wrong person.
        const said = { text: str(c.said ?? c.claim ?? c.summary) };
        if (!said.text) continue;
        const stray = findPronouns(said.text);
        if (stray.length && strict) { drop(said.text, `pronouns (${stray.join(', ')})`); continue; }
        const about = eventFor(c.about) || (c.about !== undefined && known.has(String(c.about)) ? store.events.find(x => x.id === known.get(String(c.about))) : null);
        const truth = c.truth === 'false' || c.truth === false ? 'false' : 'unknown';
        const ev = addRecord(store, 'event', {
            kind: 'claim', summary: said.text, by, participants: [by, ...to], truth, about: about?.id || '', date, place: here, source,
        }, { now });
        noteAdded(read, 'event', ev.id);
        const doubters = new Set((Array.isArray(c.doubted_by) ? c.doubted_by : []).map(table.real).filter(Boolean));
        for (const id of to) {
            if (isPlayerId(id)) continue;
            const doubts = doubters.has(id);
            addRecord(store, 'knowledge', {
                holder: id, event_id: ev.id, awareness: 'full', method: 'told', source_char: by, confidence: doubts ? 30 : 80,
                believed_version: doubts ? '' : said.text,
                explanation: doubts ? `${nameOf(id)} does not believe what ${nameOf(by)} said: ${said.text}` : '',
                since: { date }, source,
            }, { now });
        }
        if (c.ref !== undefined) refs.set(String(c.ref), ev);
        added.push({ kind: 'event', id: ev.id, label: said.text, claim: true });
    }

    for (const l of listOf(a.learned)) {
        if (added.filter(x => x.kind === 'knowledge').length >= PER_READ.learned) break;
        const who = table.real(l.who ?? l.holder);
        if (!who) { drop(`learned by ${l.who ?? 'nobody'}`, 'not someone it was given'); continue; }
        if (isPlayerId(who)) continue;
        if (!there(who)) { drop(`learned by ${nameOf(who)}`, AWAY); continue; }
        const ref = l.event ?? l.event_ref;
        const ev = eventFor(ref) || (ref !== undefined && known.has(String(ref)) ? store.events.find(x => x.id === known.get(String(ref))) : null);
        if (!ev) { drop(`learned by ${nameOf(who)}`, 'no event it was given'); continue; }
        const awareness = AWARENESS.includes(l.awareness) ? l.awareness : 'full';
        if (ev.secret?.owners?.includes(who) || (ev.kind === 'claim' && ev.by === who)) continue;
        const name = nameOf(who);
        const wrong = namedText(str(l.believes ?? l.believed_version, TEXT.summary), [name], allNames, { genderOf });
        const believes = wrong.ok || !strict ? wrong.text : '';
        const mine = store.knowledge.filter(k => k.holder === who && k.event_id === ev.id && k.status === 'current');
        // Finding out the truth puts an old belief about it out of date (kept, marked, undone with the read).
        const corrects = !believes && awareness === 'full' ? mine.filter(k => k.believed_version) : [];
        const had = currentKnowledge(store, who).find(k => k.event_id === ev.id && !corrects.includes(k));
        if (!believes && !corrects.length && had && AWARE_RANK[had.awareness] >= AWARE_RANK[awareness]) continue;
        if (believes && mine.some(k => k.believed_version.toLowerCase() === believes.toLowerCase())) continue;
        const fromId = table.real(l.from ?? l.source);
        const teller = fromId && fromId !== who ? nameOf(fromId) : '';
        const said = namedText(str(l.what ?? l.summary, TEXT.explanation), [name], allNames, { genderOf });
        let explanation = said.ok || !strict ? said.text : '';
        if (explanation && !explanation.toLowerCase().startsWith(name.toLowerCase())) explanation = `${name} learned${teller ? ` from ${teller}` : ''}: ${explanation}`;
        const kn = addRecord(store, 'knowledge', {
            holder: who, event_id: ev.id, awareness, method: LEARNED_HOW[l.how] || (teller ? 'told' : 'inference'),
            source_char: fromId && fromId !== who ? fromId : '', confidence: awareness === 'full' ? 90 : 60,
            explanation: believes ? '' : explanation, believed_version: believes, since: { date }, source,
        }, { now });
        noteAdded(read, 'knowledge', kn.id);
        for (const old of [...corrects, ...(believes ? mine.filter(k => k.believed_version) : [])]) noteSuperseded(store, read, old.id, kn.id);
        added.push({ kind: 'knowledge', id: kn.id, label: believes ? `${name} believes: ${believes}` : explanation || `${name} learned: ${ev.summary}` });
    }
    return { added, dropped };
}

const LEARNED_HOW = Object.freeze({ told: 'told', overheard: 'witness', inference: 'inference', document: 'document', rumor: 'rumor', saw: 'witness' });

/* ---- the relationship check ---------------------------------------------------------- */

/** Words that put a relationship on a romantic footing, refused for a family or platonic pair. */
export const ROMANCE_WORDS = Object.freeze([
    'lover', 'lovers', 'romance', 'romantic', 'romantically', 'sweetheart', 'beloved', 'crush', 'courting', 'courtship',
    'dating', 'girlfriend', 'boyfriend', 'partner in love', 'infatuated', 'smitten', 'in love', 'flirting', 'flirtatious',
    'attracted', 'desire', 'desires', 'fiance', 'fiancé', 'fiancee', 'fiancée', 'betrothed', 'spouse', 'husband', 'wife',
]);

export function soundsRomantic(text) {
    const t = ` ${String(text || '').toLowerCase().replace(/[^\p{L}\s]+/gu, ' ').replace(/\s+/g, ' ')} `;
    return ROMANCE_WORDS.some(w => t.includes(` ${w} `));
}

const STRANGER = /\b(?:stranger|strangers|never met|first meeting|just met|unknown to|does not know)\b/i;

/** What the story itself showed between two people: no ties, and nothing from an activity, which has a check of its own. */
const sceneMoments = (store, p) => momentsOf(store, p.from, p.to).filter(m => !['tie', 'activity'].includes(m.source?.type));

/** An event with more people than this is a crowd: being part of it says nothing about any two of them. */
const CROWD = 4;

/**
 * The pairs a check looks at, one direction each: only pairs something happened between, seen from someone who is there, and
 * never from the player. Being in one room is not enough. First the pairs who shared a moment since the last check (the way
 * back too, when the other one is there); then pairs who took part in the same event since then and have no relationship yet;
 * then pairs whose moments are newer than what is kept of how they see each other (someone who had left, or was past the limit).
 *
 * @param {object} store
 * @param {{ present?: string[], since?: number, limit?: number, roster?: object, anyone?: boolean }} opts
 *   present: who is there now (whoIsThere). since: moments and events made after this time (ms) count as recent.
 *   anyone: you asked for the check yourself and nothing is on record between the people there, so any two of them are looked at.
 * @returns {{ from: string, to: string }[]}
 */
export function checkPairs(store, { present = [], since = 0, limit = 8, roster = null, anyone = false } = {}) {
    const out = [];
    const has = (f, t) => out.some(p => p.from === f && p.to === t);
    const ok = (id) => !roster || roster.has(id);
    // A persona card that is the player goes by the player's ID, as the views are kept: under the card's there never is one.
    const canon = (id) => roster?.canon?.(id) || id;
    const here = [...new Set(present.map(canon))].filter(ok);
    const add = (from, to) => {
        const [f, t] = [canon(from), canon(to)];
        if (out.length >= limit || !f || !t || f === t || isPlayerId(f) || has(f, t) || !here.includes(f) || !ok(t)) return;
        out.push({ from: f, to: t });
    };
    // What a check wrote down itself is its own answer, not something that happened since. What an activity did to a view is that
    // activity's own (runActivityCheck), so a scene is never asked about it.
    const answers = new Set(store.reads.filter(r => r.pass === 'check').flatMap(r => r.added.filter(a => a.kind === 'moment').map(a => a.id)));
    const moments = store.moments.filter(m => !['tie', 'activity'].includes(m.source?.type) && !answers.has(m.id)).sort((a, b) => b.story_order - a.story_order);
    const recent = moments.filter(m => m.created_at > since);
    for (const m of recent) add(m.from, m.to);
    for (const m of recent) if (here.includes(canon(m.from))) add(m.to, m.from);
    const events = store.events.filter(e => e.created_at > since && e.kind === 'event' && e.source?.type === 'chat' && e.participants.length <= CROWD)
        .sort((a, b) => b.story_order - a.story_order);
    for (const e of events) for (const f of e.participants) for (const t of e.participants) if (!findRelationship(store, canon(f), canon(t))) add(f, t);
    for (const m of moments) if (m.created_at > (findRelationship(store, canon(m.from), canon(m.to))?.updated_at ?? 0)) add(m.from, m.to);
    if (!out.length && anyone) for (const f of here) for (const t of here) add(f, t);
    return out;
}

export const CHECK_SYSTEM = [
    'You judge how each character sees another person right now, from the story so far.',
    'Reply with ONE JSON object and nothing else. No explanation, no code fence.',
    '',
    'Rules:',
    '- Answer for EVERY pair listed, by its ID. When nothing has changed, answer {"id":"R1","change":false}.',
    '- Each pair is one direction: how the first person sees the second. The two directions can differ.',
    '- status is a short label such as "Protective father", "Wary acquaintance", "Old friend" or "Rival". No numbers, meters or scores in it.',
    '- warmth: how warm the first person feels toward the second now, a whole number from -100 (hostile, hateful) through 0 (neutral, a stranger) to 100 (devoted). Give it with every change.',
    '- A pair with no status yet: word it from what is already known (the known tie, the ABOUT text) and from what passes between the two. Use "Stranger" only when the story shows the two had really never met.',
    '- Judge by RECENT STORY and the pair\'s own Moments. ABOUT is background: it helps to word a view, and is never a reason for a change.',
    '- Two people being in the same room, the same group or the same talk is no change. If nothing passes between the two, answer change false, also for a pair with no status yet.',
    '- shown: for every change, 4 to 15 words copied word for word from RECENT STORY or from that pair\'s Moments, that show it. No such words: answer change false.',
    '- Change a status only for something the story shows. A known tie (family, old friends) never becomes "Stranger".',
    '- A pair marked FAMILY or PLATONIC is never romantic.',
    '- Write summary and reason in the third person with names. Never write he, she, they, him, her, his, their, I, me, you or your.',
    '- summary: how the first person sees the second now, in one or two sentences. reason: what in the story shows it, in one sentence.',
    '',
    'Shape:',
    '{"pairs":[{"id":"R1","change":true,"status":"","stance_tags":[""],"summary":"","warmth":40,"reason":"","shown":""},{"id":"R2","change":false}]}',
].join('\n');

/**
 * The check's prompt.
 * @param {object} store
 * @param {{ pairs: {from:string,to:string}[], roster: object, ties?: object[], about?: Map<string,string>, recent?: string, moments?: number }} ctx
 *   ties: resolveTies(...). about: what is known of each person (lore, or the persona for the player).
 */
export function buildCheckPrompt(store, { pairs, roster, ties = [], about = new Map(), recent = '', moments = 4 }) {
    const people = [...new Set(pairs.flatMap(p => [p.from, p.to]))];
    const aboutLines = people.map(id => {
        const t = clip(about.get(id) || '', 600);
        return t ? `${roster.nameOf(id)}: ${t}` : '';
    }).filter(Boolean);
    const rows = pairs.map((p, i) => {
        const a = roster.nameOf(p.from);
        const b = roster.nameOf(p.to);
        const rel = findRelationship(store, p.from, p.to);
        const lines = [`R${i + 1}: how ${a} sees ${b}.`];
        if (rel?.rules.family) lines.push('  FAMILY.');
        else if (rel?.rules.platonic) lines.push('  PLATONIC.');
        if (rel?.rules.notMutual) {
            const other = findRelationship(store, p.to, p.from);
            lines.push(`  NOT MUTUAL: ${a} and ${b} feel differently about each other. Keep ${a}'s side as ${a} feels it; do not make it match ${b}'s.`);
            if (other?.status) lines.push(`  ${b}'s side, for contrast: ${other.status}.`);
        }
        lines.push(rel && (rel.status || rel.summary) ? `  Now: ${relationshipLine(rel, roster, { withRules: false }).replace(/^[^:]+:\s*/, '')}` : '  Now: no status yet.');
        const tie = ties.find(t => (t.from === p.from && t.to === p.to) || (t.from === p.to && t.to === p.from));
        if (tie) lines.push(`  Known tie: ${roster.nameOf(tie.to)} is ${roster.nameOf(tie.from)}'s ${tie.label}.`);
        const ms = sceneMoments(store, p).slice(-moments);
        if (ms.length) lines.push('  Moments, oldest first:', ...ms.map(m => `  - ${m.text}`));
        return lines.join('\n');
    });
    const user = [
        aboutLines.length ? `### ABOUT\n${aboutLines.join('\n')}` : '',
        recent ? `### RECENT STORY\n${recent}` : '',
        `### PAIRS\n${rows.join('\n\n')}`,
        '### TASK\nReturn the JSON, with one answer for every pair.',
    ].filter(Boolean).join('\n\n');
    return { system: CHECK_SYSTEM, user };
}

const yes = (v) => v === true || /^(?:true|yes|changed)$/i.test(String(v ?? '').trim());

/**
 * Applies a check. A change is kept at once, with the state before it on the read (the one-tap
 * undo), and is kept as a moment too. "No change" leaves the pair alone; a pair it did not
 * answer is reported, so a model that says nothing is noticed.
 *
 * @param {object} store
 * @param {object} answer parseJsonReply(...)
 * @param {{ pairs: {from,to}[], roster: object, read: object, source: object, ties?: object[], date?: string, place?: string, now?: number }} ctx
 *   recent: the RECENT STORY the check was given. With it, a change must come with words copied from there or from the pair's moments.
 * @returns {{ changed: object[], unchanged: object[], missing: object[], dropped: { what: string, why: string }[] }}
 */
export function applyCheck(store, answer, { pairs, roster, read, source, ties = [], date = '', place = '', now = Date.now(), strict = false, recent = '' }) {
    // A moment stands where what else was read from its message does, else where the header says.
    const placeHere = (store.events || []).find(e => e.place && e.source?.type === 'chat' && source?.type === 'chat' && e.source.messageId === source.messageId)?.place || str(place, TEXT.short);
    const out = { changed: [], unchanged: [], missing: [], dropped: [] };
    const canon = (id) => roster.canon?.(id) || id;
    const allNames = roster.people.map(p => p.name);
    const genderOf = genderLookup(store, roster);
    const list = Array.isArray(answer?.pairs) ? answer.pairs.filter(isObj) : (Array.isArray(answer) ? answer.filter(isObj) : []);
    const byId = new Map();
    list.forEach((x, i) => {
        const id = String(x.id ?? x.pair ?? '').trim().toUpperCase() || `R${i + 1}`;
        if (!byId.has(id)) byId.set(id, x);
    });
    pairs.map(p => ({ ...p, from: canon(p.from), to: canon(p.to) })).forEach((p, i) => {
        const tag = `R${i + 1}`;
        const a = roster.nameOf(p.from);
        const b = roster.nameOf(p.to);
        const label = `${a}'s view of ${b}`;
        if (isPlayerId(p.from)) { out.dropped.push({ ...p, what: label, why: 'the player\'s side is set by hand' }); return; }
        const x = byId.get(tag);
        if (!x) { out.missing.push({ ...p, label }); return; }
        const changed = x.change === undefined ? Boolean(x.status || x.summary) : yes(x.change);
        if (!changed) { out.unchanged.push({ ...p, label }); return; }
        if (recent && !copiedFrom(x.shown, [recent, ...sceneMoments(store, p).map(m => m.text)].join('\n'))) {
            out.dropped.push({ ...p, what: label, why: 'nothing in the story was given for it' });
            return;
        }
        const own = [a, b];
        const status = namedText(str(x.status, TEXT.short), own, allNames, { genderOf });
        if (!status.text || (!status.ok && strict)) { out.dropped.push({ ...p, what: label, why: status.text ? `pronouns (${status.pronouns.join(', ')})` : 'no status' }); return; }
        const summary = namedText(str(x.summary), own, allNames, { genderOf });
        const reason = namedText(str(x.reason, TEXT.explanation), own, allNames, { genderOf });
        const tags = tagList(x.stance_tags ?? x.tags);
        const rel = findRelationship(store, p.from, p.to);
        const rules = rel?.rules;
        const words = `${status.text} ${summary.text} ${tags.join(' ')}`;
        if (rules && (rules.family || rules.platonic) && soundsRomantic(words)) {
            out.dropped.push({ ...p, what: label, why: rules.family ? 'a family pair is never romantic' : 'a platonic pair is never romantic' });
            return;
        }
        const tied = ties.some(t => (t.from === p.from && t.to === p.to) || (t.from === p.to && t.to === p.from));
        if ((tied || rel?.known_from === 'background') && STRANGER.test(status.text)) {
            out.dropped.push({ ...p, what: label, why: 'a known tie is never strangers' });
            return;
        }
        const state = { status: status.text, stance_tags: tags };
        if (summary.ok && summary.text) state.summary = summary.text;
        if (x.warmth !== undefined && x.warmth !== null && x.warmth !== '' && Number.isFinite(Number(x.warmth))) state.warmth = Math.max(-100, Math.min(100, Math.round(Number(x.warmth))));
        if (rel && rel.status === state.status && (state.summary ?? rel.summary) === rel.summary
            && rel.stance_tags.join('|') === tags.join('|') && (state.warmth === undefined || state.warmth === rel.warmth)) {
            out.unchanged.push({ ...p, label });
            return;
        }
        const { rel: kept, before, created } = setRelationshipState(store, p.from, p.to, state, { now, source });
        if (created) noteAdded(read, 'relationship', kept.id);
        else noteChanged(read, kept.id, before);
        // With no reason given there is nothing to tell: the view itself already says what it is now.
        const why = reason.ok && reason.text ? reason.text : (state.summary || '');
        if (why) noteAdded(read, 'moment', addRecord(store, 'moment', { from: p.from, to: p.to, text: why, stance_tags: tags, date, place: placeHere, source }, { now }).id);
        out.changed.push({ ...p, label, id: kept.id, status: kept.status, before: before?.status || '', created });
    });
    return out;
}

/** One line for a check's result, for a notice. */
export function describeCheck(result) {
    const parts = [];
    if (result.changed.length) parts.push(result.changed.map(c => `${c.label}: ${c.status}`).join('; '));
    if (result.unchanged.length) parts.push(`${result.unchanged.length} unchanged`);
    if (result.missing.length) parts.push(`${result.missing.length} not answered`);
    if (result.dropped.length) parts.push(`${result.dropped.length} not kept`);
    return parts.join('. ') || 'Nothing to check.';
}

/** Whether a read added anything a reader would want to see. */
export const addedAnything = (r) => Boolean(r && (r.added?.length || r.changed?.length));


/* ---- the story part of a message ---------------------------------------------------------- */

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OOC_START = /^\s*(?:\(\(|\[\s*OOC\b|\(\s*OOC\b|OOC\s*[:\-–—]|\{\{\s*OOC\b)/i;

/**
 * What the reader reads of a message (Jessie, Dec 18): out-of-character notes taken out (a
 * paragraph that opens with "OOC:", "(OOC", "[OOC" or "((", to the end of that paragraph, and
 * ((asides)) inside a line), and each speaker tag with a short name, such as ⟦Toshiro⟧, written
 * with the card's full name when only one card fits, so who is speaking is never a guess.
 *
 * @param {string} text The message as written.
 * @param {{ name: string, aliases?: ({ pattern?: string, isRegex?: boolean }|string)[] }[]} cards
 * @param {{ open?: string, close?: string }} marker The speaker tag's brackets.
 */
export function storyTextOf(text, cards = [], { open = '⟦', close = '⟧' } = {}) {
    let t = String(text ?? '');
    // An Internal States block written in the reply is not story; it is sent on its own when that setting is on.
    t = t.replace(/<!-- GFX_START -->[\s\S]*?<!-- GFX_END -->/g, '').replace(/<internal_states>[\s\S]*?<\/internal_states>/gi, '');
    t = t.split(/\n[ \t]*\n/).filter(p => !OOC_START.test(p)).join('\n\n');
    t = t.replace(/\(\([\s\S]*?\)\)/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const list = (cards || []).filter(c => c?.name);
    const fits = (said) => {
        const n = said.trim().toLowerCase();
        if (!n) return [];
        const exact = list.filter(c => c.name.toLowerCase() === n);
        if (exact.length) return exact;
        const alias = list.filter(c => (c.aliases || []).some(a => { const p = typeof a === 'string' ? a : (!a?.isRegex && a?.pattern); return p && String(p).trim().toLowerCase() === n; }));
        if (alias.length) return alias;
        return list.filter(c => c.name.toLowerCase().split(/\s+/).includes(n));
    };
    const tag = new RegExp(`${escapeRe(open)}([^${escapeRe(close)}\\n]{1,80})${escapeRe(close)}`, 'g');
    return t.replace(tag, (whole, said) => {
        const found = fits(said);
        return found.length === 1 && found[0].name !== said.trim() ? `${open}${found[0].name}${close}` : whole;
    });
}
