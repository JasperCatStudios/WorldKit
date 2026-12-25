/**
 * What the calendar adds to a phone chat (fork): the real gap since the two last had contact, or that there is none, and
 * what day it is to them. Pure. Used only while the calendar is on and linked to the phone; without it the phone's own
 * words stay as they are.
 */
const near = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

/**
 * The last text before the ones the player wrote just now, which are what is being answered.
 * @param {{ who: string, sc?: number|null }[]} thread
 * @param {number} nowMs the story clock
 * @returns {{ last: object|null, justNow: boolean }}
 */
export function lastContact(thread, nowMs) {
    let i = thread.length - 1;
    while (i >= 0 && thread[i].who === 'user' && thread[i].sc != null && nowMs >= thread[i].sc && nowMs - thread[i].sc < 30 * 60000) i--;
    return { last: thread[i] || null, justNow: i < thread.length - 1 };
}

/**
 * @param {{ player: string, first: boolean, gapMs: number|null, metMs: number|null, span: (ms: number) => string }} s
 *   first: no text was ever sent in this thread before the ones being answered; justNow: the player has just written; gapMs: story time since the last text, null when it cannot be told;
 *   metMs: story time since they were last in a scene together, null when unknown
 */
export function gapWords({ player, first, justNow = false, gapMs, metMs, span }) {
    const you = player || 'the player';
    const met = metMs === null ? '' : metMs < 60000 ? ` You and ${you} are in the same scene of the story now or were a moment ago.` : ` You last saw ${you} in the story ${span(metMs)} ago.`;
    if (first) return `${justNow ? `${you[0].toUpperCase()}${you.slice(1)} has just written to you: these are the very first texts between you.` : `This is the very first text between you and ${you}.`} Nobody has been waiting for an answer.${met} Do not mention a silence, a wait or a number of days${metMs === null ? '' : ' other than this'}.`;
    if (gapMs === null) return `How long ago the last text was is not known.${met} Do not name a number of hours or days${metMs === null ? '' : ' other than this'}.`;
    return `${gapMs < 120000 ? `${justNow ? `${you[0].toUpperCase()}${you.slice(1)} has just written to you; the text before that` : 'The last text'} was moments ago.` : `${justNow ? `${you[0].toUpperCase()}${you.slice(1)} has just written to you. ` : ''}Exactly ${span(gapMs)} passed in the story ${justNow ? 'between the last text before that and now' : 'since the last text'}.`}${met} Do not claim any other length of silence.`;
}

const knows = (x, ids) => x.kind !== 'birthday' || x.knows === 'all' || (x.knows === 'some' && ids.some(id => x.who.includes(id))) || ids.includes(x.personId);
/** One name for a day as these people would say it: your birthday, the player's, somebody's, a festival. */
function dayName(x, ids, player) {
    if (x.kind !== 'birthday') return x.name;
    if (x.personId === 'player') return `${player || 'the player'}'s birthday`;
    return ids.includes(x.personId) && ids.length === 1 ? 'your own birthday' : x.name;
}

/** The days around now that the people of a thread know of: a line for the prompt, or ''. */
export function dayWords(days, ids, player) {
    if (!days) return '';
    const fit = (list) => list.filter(x => knows(x, ids));
    const today = fit(days.today).slice(0, 2).map(x => `${dayName(x, ids, player)}${x.what ? ` (${x.what.replace(/\.$/, '')})` : ''}`);
    const soon = fit(days.soon).filter(x => x.inDays <= 3).slice(0, 2).map(x => `${dayName(x, ids, player)} ${near(x.inDays)}`);
    return [today.length ? `Today is ${today.join(' and ')}.` : '', soon.length ? `Coming up: ${soon.join(', ')}.` : ''].filter(Boolean).join(' ');
}

/**
 * A day worth writing first for: the player's birthday, the contact's own, or a festival or holiday today; or a festival
 * tomorrow, to invite them. Null when there is none. `key` names it, so each is used once.
 */
export function occasionFor(days, ids, player) {
    if (!days) return null;
    const you = player || 'the player';
    const key = (x, how) => `${how}|${x.name}`;
    const today = days.today.filter(x => knows(x, ids));
    const mine = today.find(x => x.personId === 'player');
    if (mine) return { key: key(mine, 'wish'), reason: `Today is ${you}'s birthday and you want to wish them well, in your own way.` };
    const own = today.find(x => ids.includes(x.personId));
    if (own) return { key: key(own, 'own'), reason: `Today is your own birthday. You feel like hearing from ${you}; mention it the way you would, or only hint at it.` };
    const fair = today.find(x => x.kind === 'festival' || x.kind === 'holiday');
    if (fair) return { key: key(fair, 'today'), reason: `Today is ${fair.name}${fair.what ? ` (${fair.what.replace(/\.$/, '')})` : ''}. You write to ${you} about it, or ask whether they are coming.` };
    const next = days.soon.find(x => x.inDays === 1 && x.kind === 'festival');
    return next ? { key: key(next, 'ask'), reason: `Tomorrow is ${next.name}${next.what ? ` (${next.what.replace(/\.$/, '')})` : ''}. You would like ${you} to come with you.` } : null;
}
