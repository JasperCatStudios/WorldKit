import { statesTrackPlaces, promptWithoutLocations, blockWithoutLocations } from './npc-locations-core.js';

/**
 * The parts of Internal States (fork), each with a switch of its own. A part that is off is not asked for, is left out of the
 * previous state the writer is shown, and is not told to the story model, so it costs nothing anywhere. Blocks written before
 * keep it in what is stored and shown under their reply.
 *
 * NPC LOCATIONS has its own rules, since Explore can take it over: npc-locations-core.js.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/** `also`: what else in WorldKit keeps the same thing: the switch it hangs on, and what to call it. */
export const STATES_PARTS = Object.freeze([
    { id: 'agendas', key: 'internalStatesAgendas', label: 'NPC Agendas', title: 'NPC AGENDAS', rule: 'Agendas', word: 'agendas', help: 'What each named NPC is up to, step by step, with the secrets they know, their lies and their allies.' },
    { id: 'locations', key: 'internalStatesLocations', label: 'NPC Locations', title: 'NPC LOCATIONS', rule: 'Locations', word: 'locations', help: 'Where every named NPC is and what they are doing. Left out by itself while Explore keeps track of where people are.' },
    { id: 'gun', key: 'internalStatesGun', label: 'Chekhov\'s Gun', title: 'CHEKHOV', rule: 'Chekhov\'s Gun', word: 'planted details', help: 'Details planted in the story that come back later.' },
    { id: 'body', key: 'internalStatesBody', label: 'Body Scale', title: 'BODY SCALE', rule: 'Body scale', help: 'Height, build and how clothes sit, for you and everybody in the scene. It hardly changes from reply to reply, and it is one of the longest parts.' },
    { id: 'thoughts', key: 'internalStatesThoughts', label: 'Internal Thoughts', title: 'INTERNAL THOUGHTS', rule: 'Internal thoughts', word: 'moods', also: 'cognition', help: 'Mood, a private thought and the stance of up to three NPCs.' },
    { id: 'notebook', key: 'internalStatesNotebook', label: 'GM\'s Notebook', title: 'NOTEBOOK', rule: 'GM\'s Notebook', also: 'cognition', help: 'Up to 20 notes: reminders and open threads.' },
    { id: 'world', key: 'internalStatesWorld', label: 'World Sim', title: 'WORLD SIM', rule: 'World Sim', help: 'Whether the scene may be interrupted, and one small event.' },
    { id: 'physics', key: 'internalStatesPhysics', label: 'Physics, Engine And World', title: 'PHYSICS', rule: '', also: 'sceneHeader', help: 'Weather, dangers, and where people stand.' },
]);

/** What else keeps the same thing, and whether it is on. */
const ALSO = Object.freeze({
    cognition: { label: 'Cognition', what: 'feelings, views and unfinished business', on: (s) => s.cognition?.enabled !== false },
    sceneHeader: { label: 'the Scene Header', what: 'the place and the weather', on: (s) => s.sceneHeader?.enabled === true },
});

/** Whether a part is kept. All are, unless switched off. */
export const partOn = (settings, part) => (part.id === 'locations' ? statesTrackPlaces(settings) : settings?.[part.key] !== false);
export const partsOff = (settings) => STATES_PARTS.filter(p => !partOn(settings, p));
/** With every part off there is nothing to write or to send. */
export const nothingKept = (settings) => partsOff(settings).length === STATES_PARTS.length;

/** What else is on that keeps the same thing as this part: { label, what }, or null. */
export function keptElsewhere(settings, part) {
    const also = part.also && ALSO[part.also];
    return also && settings?.enabled !== false && also.on(settings || {}) ? { label: also.label, what: also.what } : null;
}
/** The parts that are on although something else keeps the same thing. */
export const doubled = (settings) => STATES_PARTS.filter(p => partOn(settings, p) && keptElsewhere(settings, p));

const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]");
/** A section with the blank line after it. The first </details> closes it: sections hold no others. */
const sectionRe = (part) => new RegExp(`[ \\t]*<details\\b[^>]*>\\s*<summary\\b[^>]*>[^<]*${escaped(part.title)}[^<]*</summary>[\\s\\S]*?</details>[ \\t]*(?:\\r?\\n[ \\t]*(?=\\r?\\n))?\\r?\\n?`, 'gi');

/** The writer's prompt without the rules and the sections of these parts. */
export function promptWithoutParts(prompt, parts) {
    let out = String(prompt ?? '');
    for (const p of parts) {
        if (p.id === 'locations') { out = promptWithoutLocations(out); continue; }
        if (p.rule) out = out.replace(new RegExp(`^[ \\t]*-[ \\t]*${escaped(p.rule)}\\b[^:\\n]*:[^\\n]*\\n?`, 'gim'), '');
        out = out.replace(sectionRe(p), '');
    }
    return out;
}

/** A block (HTML) without the sections of these parts. */
export function blockWithoutParts(html, parts) {
    return parts.reduce((out, p) => (p.id === 'locations' ? blockWithoutLocations(out) : out.replace(sectionRe(p), '')), String(html ?? ''));
}

/** "agendas, locations and secrets": what the story model is told to take from the block. */
export function groundTruth(settings) {
    const words = STATES_PARTS.filter(p => p.word && partOn(settings, p)).map(p => p.word);
    if (partOn(settings, STATES_PARTS[0])) words.push('secrets');
    if (!words.length) return 'the state of the scene';
    return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0];
}
