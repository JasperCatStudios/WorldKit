/**
 * WorldKit Cognition: adding someone to a scene by hand, and their side of it (Jessica, Dec 30: "i wanted to add someone to a scene ...
 * it also needs a way to add that person's perspective").
 *
 * How they were there is set on every event of the scene, as the "Who knew" editor sets it on one (setEventAwareness). Their side of it is
 * written by them, or Cognition reads the scene's messages for that one person: buildJoinPrompt asks, applyJoinAnswer keeps the memories
 * and what they believe of each event.
 *
 * Pure: no DOM, no SillyTavern imports.
 */
import { addRecord, isPlayerId, memoryKind } from './cognition-store-core.js';
import { currentKnowledge, setEventAwareness } from './cognition-knowledge-core.js';

/** How someone added to a scene was there, in the words of the form. `none` is not offered: someone added is in it somehow. */
export const JOIN_STATES = Object.freeze([
    { id: 'took_part', label: 'Took part', said: 'took part in it and knows what happened' },
    { id: 'saw_part', label: 'Saw or heard part', said: 'saw or heard part of it' },
    { id: 'told', label: 'Was told later', said: 'was not there, and was told about it or found out later' },
    { id: 'unaware', label: 'There, but knew nothing', said: 'was there but did not know what happened (asleep, or it was hidden from them)' },
]);

/** How their side of it is made. Reading needs the scene's messages: an activity or a scene written by hand has none. */
export const JOIN_SIDES = Object.freeze([
    { id: 'read', label: 'Cognition reads the scene for them' },
    { id: 'write', label: 'I\'ll write it' },
    { id: 'both', label: 'Both' },
    { id: 'none', label: 'Nothing yet' },
]);

/** Most memories one reading keeps. */
export const JOIN_MEMORIES = 4;
/** What the reading is sent of the story, in characters: the end of the scene when it is longer. */
export const JOIN_STORY = 12000;

/** Whether their side can be made at all, and how: the player keeps no memories, and reading needs messages. */
export function sidesFor(id, scene) {
    if (isPlayerId(id)) return [];
    const readable = Boolean(scene && !scene.activity && Number.isInteger(scene.from) && Number.isInteger(scene.until));
    return JOIN_SIDES.filter(x => readable || (x.id !== 'read' && x.id !== 'both'));
}

/**
 * Puts someone in every event of a scene, as `state` says. A scene with no event has nothing to put them in: their side is all there is.
 * @returns {{ events: number, memories: string[] }} memories: theirs of these events, which someone who knew nothing should not keep
 */
export function joinScene(store, eventIds, id, { state = 'took_part', part = '', from = '', name = '', source = { type: 'hand' }, now = Date.now() } = {}) {
    let events = 0;
    const memories = [];
    for (const eventId of eventIds || []) {
        const out = setEventAwareness(store, eventId, id, { state, part, from, name, source, now });
        if (!out.ok) continue;
        events++;
        memories.push(...out.memories);
    }
    return { events, memories };
}

const clip = (s, max) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t; };

export const JOIN_SYSTEM = [
    'You read one scene of a role-play story for ONE person and write what that person took from it: their memories and what they believe happened.',
    'Answer with one JSON object and nothing else:',
    '{"memories":[{"event":"E1","title":"short title","summary":"one or two sentences, in the third person, using their name","kind":"experience","importance":50,"emotions":["word"]}],',
    ' "beliefs":[{"event":"E1","believes":"what they think happened, only if it is not what happened","note":"how they came to know, in a few words"}]}',
    `Write at most ${JOIN_MEMORIES} memories, only of what matters to this person. "event" is the reference of what happened that the memory is of, or "" for none.`,
    'kind is one of: experience, bond, conflict, revelation, loss, achievement, routine, belief, goal, fear. importance is 0 to 100.',
    'Keep to how they were there: someone who was told later remembers being told, not being there; someone who saw part knows only that part;',
    'someone who knew nothing keeps no memory of what happened, only of what they did notice. Never give them knowledge the story does not give them.',
    'Leave "beliefs" empty when they believe what happened.',
].join('\n');

/**
 * The request for one person's side of a scene.
 * @param {{ name: string, how: string, part?: string, from?: string, about?: string, scene: { name: string, day?: string, place?: string },
 *   events: { ref: string, summary: string }[], story: string }} o
 *   how: an id of JOIN_STATES; from: who told them, by name; about: a line on who they are; story: the scene's messages, as read
 */
export function buildJoinPrompt({ name, how = 'took_part', part = '', from = '', about = '', scene, events = [], story = '' }) {
    const st = JOIN_STATES.find(x => x.id === how) || JOIN_STATES[0];
    const lines = [
        `Person: ${name}${about ? ` (${clip(about, 300)})` : ''}`,
        `How ${name} was part of this scene: ${name} ${st.said}${how === 'saw_part' && part ? `: ${clip(part, 200)}` : ''}${how === 'told' && from ? `, by ${from}` : ''}.`,
        `Scene: ${scene?.name || 'unnamed'}${scene?.day ? `, ${scene.day}` : ''}${scene?.place && scene.place !== scene.name ? `, at ${scene.place}` : ''}`,
        '',
        'What happened:',
        ...(events.length ? events.map(e => `${e.ref}: ${clip(e.summary, 300)}`) : ['(nothing was noted as an event)']),
        '',
        'The scene\'s messages:',
        story.length > JOIN_STORY ? `…${story.slice(-JOIN_STORY)}` : story,
    ];
    return { system: JOIN_SYSTEM, user: lines.join('\n') };
}

const listOf = (v) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const int = (v, lo, hi, d) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/**
 * Keeps one person's side of a scene: their memories, and what they believe of each event where it is not what happened.
 * @param {object} answer parseJsonReply(...)
 * @param {{ holder: string, refs: Map<string,string>, how?: string, place?: string, date?: string, source?: object, now?: number }} ctx
 *   refs: event reference (E1) to event ID
 * @returns {{ memories: string[], beliefs: number }} the IDs of the memories kept
 */
export function applyJoinAnswer(store, answer, { holder, refs = new Map(), how = 'took_part', place = '', date = '', source = { type: 'hand' }, now = Date.now() }) {
    const out = { memories: [], beliefs: 0 };
    if (!holder || isPlayerId(holder) || !answer || typeof answer !== 'object') return out;
    const eventOf = (ref) => store.events.find(e => e.id === refs.get(String(ref ?? '').trim())) || null;
    const seen = new Set(store.memories.filter(m => m.holder === holder).map(m => m.summary.toLowerCase()));
    for (const m of listOf(answer.memories)) {
        if (out.memories.length >= JOIN_MEMORIES) break;
        const summary = clip(m.summary ?? m.memory, 600);
        if (!summary || seen.has(summary.toLowerCase())) continue;
        const ev = eventOf(m.event);
        // Someone who did not know it happened has no memory of it.
        if (ev && (how === 'unaware' || ev.unaware?.includes(holder))) continue;
        seen.add(summary.toLowerCase());
        const mem = addRecord(store, 'memory', {
            holder, event_id: ev?.id || '', title: clip(m.title, 80) || clip(summary, 60), type: memoryKind(m.kind ?? m.type), summary,
            importance: int(m.importance, 0, 100, 50), emotions: Array.isArray(m.emotions) ? m.emotions.map(x => clip(x, 30)).filter(Boolean).slice(0, 6) : [],
            place: ev?.place || place, date: ev?.date || date, source,
        }, { now });
        out.memories.push(mem.id);
    }
    for (const b of listOf(answer.beliefs)) {
        const ev = eventOf(b.event);
        if (!ev) continue;
        const k = currentKnowledge(store, holder).find(r => r.event_id === ev.id);
        if (!k) continue;
        const believes = clip(b.believes ?? b.believed_version, 400);
        const note = clip(b.note ?? b.explanation, 200);
        if (believes && believes.toLowerCase() !== String(ev.summary || '').toLowerCase()) { k.believed_version = believes; out.beliefs++; }
        if (note && !k.explanation) k.explanation = note;
    }
    return out;
}
