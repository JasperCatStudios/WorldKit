/** Three made-up townsfolk, two circles, and a reading that keeps one of every kind of entry, for the tests of what a swipe takes back. */
import { host, chat, context, bus, wait, put, reply, freshChat } from './swipe-host.mjs';

const settings = await import('../../src/settings.js');
settings.initSettings();
export const S = settings.getSettings();
Object.assign(S, { enabled: true, categories: ['Town'] });
S.characters = ['Osric', 'Tessa', 'Wren'].map(name => ({ id: `id-${name}`, name, category: 'Town', aliases: [], images: [], statusOverrides: {} }));

export const cognition = await import('../../src/cognition.js');
export const extract = await import('../../src/cognition-extract.js');
const inject = await import('../../src/cognition-inject.js');
const kin = await import('../../src/cognition-kin.js');
const { normalizeWorld } = await import('../../src/cognition-kin-core.js');
const scene = await import('../../src/scene-state.js');
export const calendar = await import('../../src/calendar-state.js');
const calendarInject = await import('../../src/calendar-inject.js');
export const { calendarPromises } = await import('../../src/calendar-promises.js');

Object.assign(cognition.cognitionSettings(), { enabled: true, checkEvery: 1, sendStates: false, fixPronouns: false, emotions: false, familyTrees: true, circles: true, deaths: true });
kin.saveDefaultWorld(normalizeWorld({ circles: [{ id: 'k1', name: 'Millers' }, { id: 'k2', name: 'Rooks' }] }));
globalThis.window ||= { addEventListener() {}, removeEventListener() {} };
scene.sceneSettings().enabled = true;
// The order index.js starts them in: the block that goes to the story listens before the reader does.
cognition.initCognition(); inject.initCognitionInject(); extract.initCognitionExtract(); calendarInject.initCalendarPrompt();
calendar.calendarSettings().enabled = true;
calendar.calendarSettings().links.cognition = true;
calendar.syncCalendar();

/** A reply on a day of May 1180, with a number the stand-in model answers by. */
export const text = (n, day = 1) => `[ 🕰️ Time 09:00 AM | 🗓️ Monday, May ${String(day).padStart(2, '0')}, 1180 | 📍 Mill | ☀️ Clear ]\nOsric knelt down. Tessa and Wren held the lamp. "I will mend wheel ${n}." NO${n}`;

/** One of every kind. `n` is in every line, so what is kept shows which reply it was read from. */
export const everything = (n) => ({
    pronouns: { Osric: 'he', Tessa: 'she', Wren: n % 2 ? 'he' : 'she' },
    events: [{ ref: 'e1', summary: `Osric hid ring ${n}`, participants: ['Osric'], secret: ['Osric'] }],
    memories: [{ holder: 'Osric', title: `Ring ${n}`, summary: `Osric hid ring ${n} in the mill`, event: 'e1' }],
    moments: [{ from: 'Osric', to: 'Tessa', text: `Osric shared loaf ${n} with Tessa` }],
    claims: [{ by: 'Tessa', to: ['Wren'], said: `Bridge ${n} is out`, truth: 'false' }],
    learned: [{ who: 'Wren', event: 'e1', what: `ring ${n} is hidden`, from: 'Tessa' }],
    loops: [{ kind: 'promise', text: `Osric will mend wheel ${n} for Tessa`, quote: `I will mend wheel ${n}`, owes: 'Osric', to: 'Tessa', due: 'in three days', due_days: 3 }],
    settled: [{ ref: 'L1', how: 'kept', why: `Osric was done by ${n}` }],
    deaths: [{ who: 'Wren', how: `fell from roof ${n}` }],
    family: [n === 1 ? { type: 'married', who: 'Osric', with: 'Tessa' } : { type: 'join', who: 'Osric', circle: 'Rooks', role: `keeper ${n}` }],
    standing: [{ circle: 'Millers', with: 'Rooks', change: 'worse', size: 'big', why: `quarrel ${n}` }],
    reputation: [{ who: 'Osric', circle: 'Rooks', change: 'better', size: 'big', why: `fed bird ${n}` }],
});
/** What the model answers, by the reply's number; a reply with none is read as holding nothing. */
export const answers = new Map();
export const model = { slow: 300 };
host.ask = async (key, system, user) => {
    const n = Number([...user.matchAll(/NO(\d+)/g)].pop()?.[1]);
    const check = /"pairs"/.test(system);
    host.asked.push(`${check ? 'check' : 'read'} ${n}`);
    await wait(model.slow);
    if (!answers.has(n)) return check ? '{"pairs":[]}' : '{"events":[]}';
    if (!check) return JSON.stringify(answers.get(n));
    return JSON.stringify({ pairs: Array.from({ length: 12 }, (_, i) => ({ id: `R${i + 1}`, change: true, status: `Friend ${n}`, stance_tags: ['fond'], summary: `They shared loaf ${n}`, reason: `Loaf ${n} was shared`, shown: `I will mend wheel ${n}` })) });
};
export const settle = (ms = 12000) => wait(ms);
export const store = () => cognition.cognitionStore();
/** Everything Cognition holds, without the counter behind the order, the notes of what was read and other housekeeping. */
export const holds = () => { const { order, reads, readKeys, names, datesFixed, placesFilled, quotesSpoken, threadsMoved, ...rest } = structuredClone(store()); return rest; };
/** Everything Cognition holds and everything it says to the story, as one text, to look for a reply's number in. */
export const traces = (n) => JSON.stringify(holds()).match(new RegExp(`(ring|loaf|Bridge|wheel|roof|quarrel|bird|by|keeper|Friend|Loaf) ${n}\\b`, 'g')) || [];

let nth = 0;
/** A chat with one reply that kept some of everything, and everything settled. */
export async function begin() {
    answers.clear(); model.slow = 300;
    await freshChat(`full ${++nth}`);
    put('Robin arrives.', { user: true });
    const { deaths, settled, ...first } = everything(1);
    answers.set(1, first);
    await reply(text(1, 1)); await settle();
    host.asked.length = 0;
}
export { host, chat, context, bus, wait };
