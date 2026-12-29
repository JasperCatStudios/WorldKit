/**
 * The phone's notifications (fork, Dec 29 2026): what one says, which are put together, which goes first, and when it sounds.
 *
 * Every app on the phone uses the same ones. An app hands over an Event; modules/phone/phone.js adds where it leads, and
 * modules/phone/notices.js draws it. This file is pure: no page, no clock of its own.
 *
 * Event = { app: 'messages'|'buzz'|'spark', kind, key, names: string[], text?, count?, place? }
 *   kind    one of KINDS below
 *   key     events with the same key become one notification: a conversation, a post, all the likes of an app
 *   place   the post it is about, so likes on two posts can say so
 */

export const NOTICE_APPS = Object.freeze(['messages', 'buzz', 'spark']);
export const APP_WORDS = Object.freeze({ messages: 'Messages', buzz: 'Buzz', spark: 'Spark' });
/** 2: somebody said something to you. 1: a like. A 2 goes ahead of a 1. */
export const KINDS = Object.freeze({ text: 2, reply: 2, mention: 2, match: 2, request: 2, message: 2, date: 2, react: 1, like: 1 });
/** How long one stays, in ms. */
export const STAY_MS = 7000;
/** The shortest time one is seen before another of the same weight takes its place. */
export const LEAST_MS = 3000;
/** Only so many wait behind the one showing; the rest are on the apps' own marks. */
export const MOST_WAITING = 3;
/** Likes of one app come up at most once in this time, together. */
export const LIKES_APART_MS = 10 * 60000;
/** Two sounds are at least this far apart. */
export const SOUND_APART_MS = 3000;
/** A text this soon after yours is an answer to it, and sounds in quiet hours too. */
export const ANSWER_MS = 10 * 60000;
export const TEXT_MAX = 140;

const str = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
export const levelOf = (kind) => KINDS[kind] || 1;

/** Which apps may notify: all of them until switched off. */
export function noticeApps(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return Object.fromEntries(NOTICE_APPS.map(a => [a, r[a] !== false]));
}

export function shorten(text, max = TEXT_MAX) {
    const s = str(text); const chars = [...s];
    if (chars.length <= max) return s;
    const cut = chars.slice(0, max - 1).join(''); const at = cut.lastIndexOf(' ');
    return `${(at > max * 0.6 ? cut.slice(0, at) : cut).trimEnd()}…`;
}

/** "A", "A and B", "A, B and C", "A, B and 3 others". */
export function nameList(names) {
    const l = [...new Set(names)];
    if (l.length <= 1) return l[0] || 'Someone';
    if (l.length <= 3) return `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
    return `${l[0]}, ${l[1]} and ${l.length - 2} others`;
}

/** What a notification says: its title, the words under it, and the small line with the app's name. */
export function noticeWords(n) {
    const who = nameList(n.names); const many = new Set(n.names).size > 1;
    const title = {
        text: who, message: who,
        reply: n.own === false ? `${who} replied to you` : `${who} replied to your post`,
        mention: `${who} mentioned you`,
        react: `${who} reacted to your ${(n.places?.length || 1) > 1 ? 'posts' : 'post'}`,
        like: `${who} ${many ? 'like' : 'likes'} you`,
        match: `You matched with ${who}`,
        request: `${who} wants to message you`,
        date: `${who} asked you out`,
    }[n.kind] || who;
    const counted = ['text', 'message', 'reply'].includes(n.kind) && n.count > 1;
    return { title, text: shorten(n.text), app: `${APP_WORDS[n.app] || ''}${counted ? ` · ${n.count} new` : ''}` };
}

/** Whether a text speaks of the player: "@Name", their whole name, or their first name, as a word of its own. */
export function mentions(text, player) {
    const name = str(player); if (!name) return false;
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
    const first = name.split(' ')[0];
    const word = (s, flags = 'u') => new RegExp(`(?<![\\p{L}\\p{N}_])${esc(s)}(?![\\p{L}\\p{N}_])`, flags);
    const t = String(text ?? '');
    return word(name, 'iu').test(t) || word(first, 'u').test(t) || new RegExp(`@${esc(first)}(?![\\p{L}\\p{N}_])`, 'iu').test(t);
}

/** Two events with one key, as one. The newest says what it is; who and how many add up. */
export function mergeNotices(old, next) {
    const names = [...new Set([...next.names, ...old.names])];
    // a match, then their first words: the words are what is new
    return { ...old, ...next, names, count: (old.count || 1) + (next.count || 1), text: next.text || old.text, places: [...new Set([...(old.places || []), ...(next.places || [])])] };
}

/**
 * Whether it sounds. Quiet hours keep it silent, except an answer to what you just wrote.
 * @returns {boolean}
 */
export const soundsNow = ({ on, quiet = false, answer = false, last = 0, now }) => Boolean(on) && (!quiet || answer) && now - last >= SOUND_APART_MS;

/**
 * One notification at a time, the others waiting behind it.
 *
 * @param {{ show: (n: object, isNew: boolean) => void, hide: () => void, now: () => number,
 *   setTimer: (fn: () => void, ms: number) => any, clearTimer: (id: any) => void }} deps
 *   show   draws it; isNew is false when the one showing only changed
 * An added notice may have done(): true once it is in front of the player or no longer wanted, and it goes by itself.
 */
export function createNoticeQueue({ show, hide, now, setTimer, clearTimer }) {
    let cur = null; let since = 0; let timer = null; let held = false;
    let waiting = [];
    const likesAt = new Map();    // key -> when its likes last came up
    const kept = new Map();       // key -> likes gathered since

    const over = (n) => { try { return Boolean(n.done?.()); } catch { return false; } };
    const stop = () => { if (timer !== null) clearTimer(timer); timer = null; };
    const wait = () => {
        stop(); if (!cur || held) return;
        const stay = waiting.some(n => n.level >= cur.level) ? LEAST_MS : STAY_MS;
        timer = setTimer(next, Math.max(0, since + stay - now()));
    };
    function put(n) { cur = n; since = now(); show(n, true); wait(); }
    function next() {
        stop(); cur = null;
        waiting = waiting.filter(n => !over(n));
        const n = waiting.shift();
        if (n) put(n); else { held = false; hide(); }
    }
    /** Behind the others of its weight, ahead of the lighter ones. */
    function queue(n, front = false) {
        const at = waiting.findIndex(x => (front ? x.level <= n.level : x.level < n.level));
        waiting.splice(at < 0 ? waiting.length : at, 0, n);
        waiting = waiting.slice(0, MOST_WAITING);
    }
    return {
        /** @returns {boolean} whether it came up or waits; false when it was already seen, or its likes are kept for later */
        add(event) {
            let n = { count: 1, text: '', places: event.place ? [event.place] : [], ...event, level: levelOf(event.kind) };
            if (over(n)) return false;
            if (cur?.key === n.key) { cur = { ...mergeNotices(cur, n), level: Math.max(cur.level, n.level) }; since = now(); show(cur, false); wait(); return true; }
            const i = waiting.findIndex(x => x.key === n.key);
            if (i >= 0) { waiting[i] = { ...mergeNotices(waiting[i], n), level: Math.max(waiting[i].level, n.level) }; return true; }
            if (n.level === 1) {
                if (kept.has(n.key)) n = { ...mergeNotices(kept.get(n.key), n), level: 1 };
                if (likesAt.has(n.key) && now() - likesAt.get(n.key) < LIKES_APART_MS) { kept.set(n.key, n); return false; }
                kept.delete(n.key); likesAt.set(n.key, now());
            }
            if (!cur) { put(n); return true; }
            // words take a like's place at once; the like comes back after them. Not while it is being pressed or read.
            if (n.level > cur.level && !held) { queue(cur, true); put(n); return true; }
            queue(n); wait();
            return true;
        },
        /** The pointer or the keyboard is on it, or nobody is looking at the page: it stays. */
        hold(on) { if (held === on) return; held = on; if (on) stop(); else { since = now(); wait(); } },
        /** Pressed or closed. */
        close() { held = false; next(); },
        /** Something was opened or changed: what has been seen goes. */
        check() { waiting = waiting.filter(n => !over(n)); if (cur && over(cur)) { held = false; next(); } },
        clear() { waiting = []; kept.clear(); if (cur) { held = false; next(); } },
        current: () => cur,
    };
}
