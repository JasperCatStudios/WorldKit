/**
 * WorldKit Cognition: who is really there (fork).
 *
 * Someone a message only talks about is not in its scene. Everyone it names used to count as "together", so a character
 * who was asked after three messages ago got a view of people never met there. Here a message says for itself who is in it:
 *
 *   there   they speak or think in it (a speaker tag), or its narration has them do something
 *   named   it says their name anywhere, there or not
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const START = '(?<![\\p{L}\\p{N}_])';
const END = '(?![\\p{L}\\p{N}_])';

/** Words of a name that say what someone is, not who. */
const TITLES = new Set(['captain', 'lady', 'lord', 'king', 'queen', 'prince', 'princess', 'doctor', 'professor', 'master', 'mistress', 'miss', 'sister', 'brother', 'father', 'mother', 'saint', 'general', 'commander', 'the', 'from', 'with', 'young', 'little']);
/** What of someone can only be there when they are: "Rukia's violet eyes", but not "Hiro's hallway". */
const BODY = 'eyes?|gaze|glance|stare|voice|hands?|fingers?|palms?|fists?|knuckles|arms?|elbows?|shoulders?|chest|heart|head|hair|face|cheeks?|brows?|eyebrows?|jaw|mouth|lips?|teeth|smile|grin|smirk|frown|expression|breath|throat|neck|back|spine|legs?|knees?|feet|foot|body|posture|grip|laugh|laughter|attention';

/** The names someone goes by in a text: card name, aliases, and the words of those that nobody else shares (Kurosaki). */
function formsOf(rows) {
    const whole = new Map(rows.map(r => [r.id, [...new Set([r.name, String(r.name).replace(/ \([^()]+\)$/, ''), ...(r.aliases || [])].map(n => String(n || '').trim()).filter(Boolean))]]));
    const wordsOf = (names) => new Set(names.flatMap(n => n.split(/[\s,]+/)).filter(w => w.length > 3 && /^\p{Lu}/u.test(w) && !TITLES.has(w.toLowerCase())));
    const count = new Map();
    for (const names of whole.values()) for (const w of wordsOf(names)) count.set(w, (count.get(w) || 0) + 1);
    return new Map(rows.map(r => [r.id, { names: whole.get(r.id), words: [...wordsOf(whole.get(r.id))].filter(w => count.get(w) === 1), regexes: r.regexes || [] }]));
}

const anyOf = (list) => [...list].sort((a, b) => b.length - a.length).map(escapeRe).join('|');

function patternsOf({ names, words, regexes }) {
    const make = (tail, place = '') => {
        const out = [new RegExp(`${START}(?:${anyOf(names)})${tail}`, 'u')];
        // A name counts only as it is written: Rose is somebody, and smoke that rose is not. `place`: the Urahara Shop is not Urahara.
        if (words.length) out.push(new RegExp(`${START}(?:${anyOf(words)})${place}${tail}`, 'u'));
        for (const r of regexes) { try { out.push(new RegExp(`${START}(?:${r})${tail}`, 'iu')); } catch { /* a bad regex matches nothing */ } }
        return out;
    };
    // "Hiro" in "Hiro Asano's hallway" is the start of a longer name of theirs, which has to be read whole.
    const more = `(?!\\s+(?:${anyOf(new Set(names.flatMap(n => n.split(/\s+/))))})${END})`;
    return { named: make(END), acts: make(`${more}(?:${END}(?!['’]s?(?![\\p{L}]))|['’]s?\\s+(?:[\\p{L}-]+\\s+){0,2}(?:${BODY})${END})`, '(?!\\s+\\p{Lu})') };
}

/** The narration of a text: its speaker tags, speech and tagged thoughts taken out. `tags`: what the speaker tags say. */
function partsOf(text, { open = '⟦', close = '⟧' } = {}) {
    const tags = [];
    const tag = new RegExp(`${escapeRe(open)}([^${escapeRe(close)}\\n]{1,80})${escapeRe(close)}(?:[ \\t]*(?:\\[[^\\]\\n]*\\])?[ \\t]*\\([^()]*\\))?`, 'gu');
    const rest = String(text ?? '').replace(tag, (_, who) => { tags.push(who.trim()); return ' '; });
    return { tags, narration: rest.replace(/"[^"\n]*"|“[^”\n]*”|«[^»\n]*»/g, ' ') };
}

/**
 * @param {string} text The message, as storyTextOf gives it.
 * @param {{ id: string, name: string, aliases?: string[], regexes?: string[], player?: boolean }[]} rows Who it could be (castTable's rows).
 * @param {{ before?: string, speaker?: string, marker?: { open?: string, close?: string } }} [opts]
 *   before: the messages just before it. In a message with no speaker tags someone can be there as "she" alone, so who was
 *   there a moment ago still counts. With tags, everybody who takes part is named, and it does not.
 *   speaker: the ID of the message's own writer, who is always there.
 * @returns {{ there: Set<string>, named: Set<string>, tagged: Set<string> }} IDs. The player is always there.
 */
export function whoIsThere(text, rows, { before = '', speaker = '', marker = {} } = {}) {
    // The scene's header line ([ time | date | place | weather ]) names places, not people.
    text = String(text ?? '').replace(/^[ \t]*\[[^\n\]]*\|[^\n\]]*\][ \t]*$/gmu, '');
    const forms = formsOf(rows || []);
    const { tags, narration } = partsOf(text, marker);
    const out = { there: new Set(), named: new Set(), tagged: new Set() };
    for (const r of rows || []) {
        const find = patternsOf(forms.get(r.id));
        const said = tags.some(t => forms.get(r.id).names.some(n => n.toLowerCase() === t.toLowerCase()) || find.named.some(re => re.test(t)));
        if (said) out.tagged.add(r.id);
        if (said || r.player || r.id === speaker || find.acts.some(re => re.test(narration))) out.there.add(r.id);
        if (out.there.has(r.id) || find.named.some(re => re.test(text))) out.named.add(r.id);
    }
    if (!tags.length && before) for (const id of whoIsThere(before, rows, { marker }).there) { out.there.add(id); out.named.add(id); }
    return out;
}

/**
 * The newest messages as one text, oldest first, in at most `most` characters. The newest one is kept before any other: a check
 * that is cut must lose what came first, not what just happened.
 * @param {string[]} messages oldest first
 */
export function newestText(messages, most) {
    const out = [];
    let left = most;
    for (const m of [...(messages || [])].reverse()) {
        const t = String(m ?? '').trim();
        if (!t) continue;
        if (left < 200 && out.length) break;
        out.unshift(t.length > left ? `…${t.slice(t.length - left + 1)}` : t);
        left -= t.length + 2;
    }
    return out.join('\n\n');
}

const wordsOf = (s) => String(s ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/** Whether some words were really copied from a text: all of them when they are few, else any five in a row. */
export function copiedFrom(words, text) {
    const w = wordsOf(words);
    if (w.length < 2) return false;
    const hay = ` ${wordsOf(text).join(' ')} `;
    const run = Math.min(5, w.length);
    for (let i = 0; i + run <= w.length; i++) if (hay.includes(` ${w.slice(i, i + run).join(' ')} `)) return true;
    return false;
}
