/**
 * Invites by text (fork, Phone + Activities): now and then somebody texts the player to do an activity together, or asks
 * them along on a mission, with an Accept and a Not now under the text. With Explore on, the text can carry a pin of the
 * place to meet. Pure: the phone (modules/phone/phone.js) and src/phone-invites.js read the world and call these.
 *
 * Who may write: somebody the player was with lately (texted on the phone, did an activity with, or who is in the last
 * stretch of the story), or, with Cognition and its circles on, somebody in a circle with the player while the player's
 * name with that circle is not Disliked or Hated and the person does not see the player as an enemy.
 *
 * How often (Jessie, Dec 25: "make it happen manually or determine how often or random"):
 *   off      never
 *   manual   only when asked: "Ask for plans" in the phone's ✨ menu, the button in the settings, or /phone-invite
 *   every    one every so many minutes (of the story when it has a clock, else of the real clock)
 *   random   at random, about one every so many real minutes on average
 * Quiet hours and the most per day count for all but a text asked for by hand.
 */

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => str(s).toLowerCase();
const whole = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export const INVITE_MODES = Object.freeze(['off', 'manual', 'every', 'random']);
export const INVITE_DEFAULTS = Object.freeze({
    mode: 'random',
    everyMinutes: 240,
    randomMinutes: 180,
    perDay: 3,
    recentDays: 7,
    activities: true,
    missions: true,
    pins: true,
    circles: true,
});
/** How much of the main story counts as "lately": the last this many messages. */
export const STORY_LOOKBACK = 40;
/** Of the texts that come by themselves, about this share asks for a mission when one can be given. */
export const MISSION_SHARE = 0.3;
/** Kinds of activity nobody is invited to by text: missions have their own request, an exam is set, not shared. */
const NOT_INVITED = new Set(['mission', 'exam']);
const DAY_MS = 86400000;

/** The settings, repaired. */
export function normalizeInvites(raw) {
    const r = isObj(raw) ? raw : {};
    const bool = (k) => (typeof r[k] === 'boolean' ? r[k] : INVITE_DEFAULTS[k]);
    return {
        mode: INVITE_MODES.includes(r.mode) ? r.mode : INVITE_DEFAULTS.mode,
        everyMinutes: whole(r.everyMinutes, 10, 10080, INVITE_DEFAULTS.everyMinutes),
        randomMinutes: whole(r.randomMinutes, 10, 10080, INVITE_DEFAULTS.randomMinutes),
        perDay: whole(r.perDay, 1, 20, INVITE_DEFAULTS.perDay),
        recentDays: whole(r.recentDays, 1, 60, INVITE_DEFAULTS.recentDays),
        activities: bool('activities'),
        missions: bool('missions'),
        pins: bool('pins'),
        circles: bool('circles'),
    };
}

/** When the last invite came and how many came today: { at, sc, day, today, from }. */
export function normalizeInviteState(raw) {
    const r = isObj(raw) ? raw : {};
    return { at: Math.max(0, Number(r.at) || 0), sc: Number.isFinite(Number(r.sc)) && r.sc !== null && r.sc !== '' ? Number(r.sc) : null, day: str(r.day, 80), today: whole(r.today, 0, 99, 0), from: str(r.from, 120) };
}

/** The state after one more invite, from `from`, now. */
export function countInvite(state, { now, sc = null, day, from = '' }) {
    const s = normalizeInviteState(state);
    return { at: now, sc: Number.isFinite(sc) ? sc : null, day: str(day, 80), today: (s.day === str(day, 80) ? s.today : 0) + 1, from: str(from, 120) };
}

/**
 * Whether an invite comes by itself on this tick (the phone ticks once a real minute).
 * @param {object} cfg normalizeInvites(...)
 * @param {object} state normalizeInviteState(...)
 * @param {{ now: number, day: string, storyMs?: number|null }} at storyMs: the story clock now, when there is one
 */
export function inviteDue(cfg, state, { now, day, storyMs = null }, rand = Math.random) {
    const c = normalizeInvites(cfg);
    const s = normalizeInviteState(state);
    if (c.mode === 'off' || c.mode === 'manual') return false;
    if (s.day === day && s.today >= c.perDay) return false;
    const realMin = s.at ? (now - s.at) / 60000 : Infinity;
    if (c.mode === 'every') {
        // The story's own minutes, when the story keeps a clock and the last invite was sent in it.
        const min = Number.isFinite(storyMs) && Number.isFinite(s.sc) && storyMs >= s.sc ? (storyMs - s.sc) / 60000 : realMin;
        return min >= c.everyMinutes;
    }
    // Random: no sooner than a quarter of the average, then a chance each minute that makes the average come out right.
    if (realMin < c.randomMinutes / 4) return false;
    return rand() < 1 / (c.randomMinutes * 0.75);
}

/**
 * Who the player was with lately, by lower-case name: texted on the phone, did an activity with, or is in the last stretch
 * of the story.
 * @param {{ texts?: { name: string, ts: number }[], activities?: { at: number, partners: string[] }[], story?: string[], now: number, days: number }} p
 * @returns {Map<string, string>} name (as given) to why: 'texted', 'activity' or 'story'
 */
export function recentPeople({ texts = [], activities = [], story = [], now, days }) {
    const since = now - Math.max(1, Number(days) || 1) * DAY_MS;
    const out = new Map();
    const put = (name, why) => { const n = str(name, 120); if (n && !out.has(fold(n))) out.set(fold(n), { name: n, why }); };
    for (const t of texts) if (Number(t?.ts) >= since) put(t.name, 'texted');
    for (const a of activities) if (Number(a?.at) >= since) for (const p of a.partners || []) put(p, 'activity');
    for (const n of story) put(n, 'story');
    return new Map([...out.values()].map(x => [x.name, x.why]));
}

/** Words that mean somebody sees the player as an enemy, in a relationship's status or stance. */
const ENEMY_WORDS = ['hostile', 'enemy', 'enemies', 'hate', 'hates', 'hatred', 'despise', 'despises', 'loathe', 'loathes', 'nemesis', 'feud', 'vendetta'];
export function seesAsEnemy(rel) {
    if (!rel) return false;
    const words = [rel.status, ...(rel.stance_tags || [])].map(fold).join(' ').split(/[^a-z]+/);
    return words.some(w => ENEMY_WORDS.includes(w));
}

/** Reputation bands that are not good standing. */
const BAD_BANDS = new Set(['cold', 'hostile']);

/**
 * Who is in a circle with the player in good standing: the player and the person both count in the circle (former members
 * do not), the circle does not see the player as Disliked or Hated, and the person does not see the player as an enemy.
 * A secret circle counts: both are in it, so both know of it.
 *
 * @param {{ circles: object[], player: string, people: { name: string, key: string }[], bandOf?: (circleId: string) => string,
 *           enemy?: (name: string) => boolean, countsIn: (circles: object[], id: string, key: string) => boolean }} p
 *   player and key: person keys of the world. bandOf: the band id of the player's reputation with a circle ('neutral' when none).
 * @returns {Map<string, string>} name to the circle's name
 */
export function circleMates({ circles = [], player, people = [], bandOf = () => 'neutral', enemy = () => false, countsIn }) {
    const out = new Map();
    if (!player) return out;
    const mine = circles.filter(c => countsIn(circles, c.id, player) && !BAD_BANDS.has(bandOf(c.id)));
    for (const p of people) {
        if (!p?.key || p.key === player || out.has(p.name) || enemy(p.name)) continue;
        const c = mine.find(x => countsIn(circles, x.id, p.key));
        if (c) out.set(p.name, c.name);
    }
    return out;
}

/**
 * Picks who writes. Somebody both recent and in a circle counts most; the last one to invite is passed over when anybody
 * else can write.
 * @param {{ name: string, recent?: string, circle?: string }[]} candidates
 * @returns {{ name: string, recent: string, circle: string } | null}
 */
export function pickSender(candidates, { last = '', rand = Math.random } = {}) {
    const seen = new Set();
    const list = (candidates || []).filter(c => c?.name && !seen.has(fold(c.name)) && seen.add(fold(c.name)));
    const pool = list.length > 1 ? list.filter(c => fold(c.name) !== fold(last)) : list;
    if (!pool.length) return null;
    const weight = (c) => (c.recent ? 2 : 0) + (c.circle ? 1 : 0) || 1;
    const total = pool.reduce((a, c) => a + weight(c), 0);
    let r = rand() * total;
    for (const c of pool) { r -= weight(c); if (r < 0) return { name: c.name, recent: c.recent || '', circle: c.circle || '' }; }
    const c = pool[pool.length - 1];
    return { name: c.name, recent: c.recent || '', circle: c.circle || '' };
}

/** The activities somebody can be invited to: every tile that is there to play (not switched off or still to come), but missions and exams. */
export function invitableActivities(list) {
    return (list || []).filter(a => a && a.id && a.label && !NOT_INVITED.has(a.kind) && a.off !== true && a.soon !== true);
}

/**
 * What the text asks for: { kind: 'mission' } or { kind: 'activity', activity }, or null when there is nothing to ask.
 * @param {{ activities: object[], missionOk: boolean, cfg: object, want?: ''|'activity'|'mission' }} p
 */
export function pickInvite({ activities, missionOk, cfg, want = '' }, rand = Math.random) {
    const c = normalizeInvites(cfg);
    const acts = c.activities ? invitableActivities(activities) : [];
    const mission = c.missions && missionOk;
    if (want === 'mission') return mission ? { kind: 'mission' } : null;
    if (want === 'activity') return acts.length ? { kind: 'activity', activity: acts[Math.floor(rand() * acts.length) % acts.length] } : null;
    if (mission && (!acts.length || rand() < MISSION_SHARE)) return { kind: 'mission' };
    return acts.length ? { kind: 'activity', activity: acts[Math.floor(rand() * acts.length) % acts.length] } : null;
}

/**
 * A place to meet, from Explore's places: one where the activity is done when there is one, else any.
 * @param {{ id: string, name: string, spots?: { activity: string }[] }[]} places
 * @param {{ id?: string, kind?: string } | null} activity
 * @returns {{ id: string, name: string } | null}
 */
export function pickPin(places, activity, rand = Math.random) {
    const all = (places || []).filter(p => p?.id && p.name);
    if (!all.length) return null;
    const fits = activity ? all.filter(p => (p.spots || []).some(s => s && (s.activity === activity.id || (activity.kind && s.activity === activity.kind)))) : [];
    const pool = fits.length ? fits : all;
    const p = pool[Math.floor(rand() * pool.length) % pool.length];
    return { id: str(p.id, 120), name: str(p.name, 120) };
}

/** What the person is told about why they write now, for the phone's reply prompt. */
export function inviteReason({ user, invite, place = null, mission = null }) {
    const who = str(user, 80) || 'the player';
    const at = place?.name ? ` Suggest meeting at ${str(place.name, 120)}: a pin of it is attached to your text, so name the place but do not describe the pin.` : '';
    if (invite?.kind === 'mission') {
        const m = mission?.name ? ` The ${str(mission.what || 'mission', 40).toLowerCase()} is "${str(mission.name, 120)}"${mission.blurb ? `: ${str(mission.blurb, 300).replace(/([^.!?])$/, '$1.')}` : '.'}` : '';
        return `You are texting ${who} to ask them along on a ${str(mission?.what || 'mission', 40).toLowerCase()}, in your own voice, with why it matters to you.${m}${at} Ask; do not set out or tell how it goes. Buttons to accept or turn it down are attached for them, so do not explain how to answer.`;
    }
    const label = str(invite?.activity?.label, 80) || 'something';
    return `You are texting ${who} to invite them to ${label.toLowerCase()} with you, in your own voice and for your own reasons.${at} Only ask: it has not happened yet. Buttons to accept or say not now are attached for them, so do not explain how to answer.`;
}

/** What the player answers with a button, as a text of theirs. */
export function answerText(invite, yes) {
    if (invite?.kind === 'mission') return yes ? "Count me in. I'll get ready." : "I can't take this one on right now, sorry.";
    return yes ? "Sure, I'm in!" : "I can't right now, sorry. Another time?";
}

/** The invite kept on the message: what it asks, where, and how it was answered. */
export function normalizeInvite(raw) {
    const r = isObj(raw) ? raw : {};
    const kind = r.kind === 'mission' ? 'mission' : r.kind === 'activity' ? 'activity' : '';
    if (!kind) return null;
    return {
        kind,
        id: str(r.id, 120),
        label: str(r.label, 120) || (kind === 'mission' ? 'Mission' : 'Activity'),
        icon: /^fa-[a-z0-9-]+$/.test(str(r.icon, 60)) ? str(r.icon, 60) : '',
        place: isObj(r.place) && str(r.place.id, 120) ? { id: str(r.place.id, 120), name: str(r.place.name, 120) } : null,
        offer: kind === 'mission' && isObj(r.offer) ? r.offer : null,
        state: ['open', 'yes', 'no'].includes(r.state) ? r.state : 'open',
    };
}

/** The line under the text, by how it was answered. */
export function inviteStatus(invite) {
    const i = normalizeInvite(invite);
    if (!i) return '';
    if (i.state === 'yes') return i.kind === 'mission' ? 'You said yes. It waits under Missions.' : 'You said yes.';
    if (i.state === 'no') return i.kind === 'mission' ? 'You turned it down.' : 'You said not now.';
    return '';
}
