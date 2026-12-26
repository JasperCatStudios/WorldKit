/**
 * Leaderboards for the training games (fork): the people of a world with the scores they would get, by what their combat sheets say,
 * and the player among them. A score is made up once from the name and the board, so it is the same each time; it only moves when the
 * person's skill or stats do. Pure: no DOM, no SillyTavern imports.
 */
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const hash = (text) => { let h = 2166136261; for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };

/** How able somebody is at a game, 0 to 1: mostly the skill it trains, then speed and handling. Whoever likes doing it ('like') does it more, and better. */
export const abilityOf = ({ rank = 0, speed = 0, handling = 0, taste = null } = {}) => clamp(0.55 * rank + 0.25 * speed + 0.2 * handling + (taste === 'like' ? 0.25 : taste === 'dislike' ? -0.15 : 0), 0, 1);

/**
 * @param {{ board: string, people: { name: string, ability: number }[], player?: { name: string, points: number } | null, top: number, show?: number, keep?: string, beaten?: Object<string, { points: number }> }} o
 *   beaten: scores somebody really made in this chat (they beat the player's), by name in lower case
 *   top: what a faultless game scores; show: how many of the best to list; keep: somebody who is listed wherever they stand (the partner)
 * @returns {{ rows: { place: number, name: string, points: number, me: boolean }[], all: object[], rival: string, place: number, count: number, next: { name: string, points: number } | null }}
 *   place: the player's (0 without a score); next: who stands just above the player; rival: who beat the player's score and is still ahead
 */
export function makeBoard({ board, people = [], player = null, top, show = 5, keep = '', beaten = {} }) {
    const seen = new Set([String(player?.name || '').trim().toLowerCase()]);
    const cast = people.filter((p) => { const k = String(p?.name || '').trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
    // Where somebody stands among their own people counts as much as the bare numbers, so every world has its champions.
    const order = cast.map(p => clamp(Number(p.ability) || 0, 0, 1)).sort((a, b) => a - b);
    const standing = (a) => (order.length < 2 ? 0.5 : (order.filter(x => x < a).length + (order.filter(x => x === a).length - 1) / 2) / (order.length - 1));
    const all = cast.map((p) => {
        const a = clamp(Number(p.ability) || 0, 0, 1);
        const share = 0.3 + 0.32 * a + 0.27 * standing(a) + (hash(`${board}|${p.name}`) - 0.5) * 0.14;
        const usual = Math.round(clamp(share, 0.15, 0.97) * top / 10) * 10;
        return { name: p.name, points: Math.max(usual, beaten[p.name.trim().toLowerCase()]?.points || 0), me: false };
    });
    if (player?.points > 0) all.push({ name: player.name, points: Math.round(player.points), me: true });
    all.sort((a, b) => b.points - a.points || Number(b.me) - Number(a.me) || a.name.localeCompare(b.name));
    all.forEach((r, i) => { r.place = i + 1; });
    const mine = all.find(r => r.me);
    const near = mine ? [mine.place - 1, mine.place, mine.place + 1] : [];
    const kept = String(keep).toLowerCase();
    return {
        rows: all.filter(r => r.place <= show || near.includes(r.place) || (kept && r.name.toLowerCase() === kept)),
        all, rival: mine ? all.find(r => r.place < mine.place && beaten[r.name.trim().toLowerCase()])?.name || '' : '',
        place: mine?.place || 0, count: all.length, next: mine && mine.place > 1 ? { name: all[mine.place - 2].name, points: all[mine.place - 2].points } : null,
    };
}

/**
 * Whose score to beat now: the lowest one still above the player's best and above what this run has made so far; the next one once
 * that is passed. A partner on the board comes first, for as long as they are ahead of this run.
 * @returns {{ name: string, points: number, best: number }} name '' when nobody is above the player; best: the player's own (0 without one)
 */
export function toBeat({ all = [], now = 0, partner = '' } = {}) {
    const best = all.find(r => r.me)?.points || 0;
    const others = all.filter(r => !r.me);
    const mate = partner && others.find(r => r.name.trim().toLowerCase() === partner.trim().toLowerCase());
    if (mate && mate.points >= now) return { name: mate.name, points: mate.points, best };
    const next = others.filter(r => r.points > Math.max(best, now)).sort((a, b) => a.points - b.points)[0];
    return { name: next?.name || '', points: next?.points || 0, best };
}

const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '');

/**
 * What a new best means on the board, for the story: who was passed (those who had beaten the player first, then the partner, then the
 * highest) and where the player stands now. '' when nobody was passed.
 */
export function passedText({ all = [], player, label, before = 0, after = 0, partner = '', beaten = {} }) {
    const others = all.filter(r => !r.me);
    const passed = others.filter(r => r.points <= after && r.points > before);
    if (!(after > before) || !passed.length) return '';
    const low = (n) => String(n).trim().toLowerCase();
    const worth = (r) => (beaten[low(r.name)] ? 2 : 0) + (partner && low(r.name) === low(partner) ? 1 : 0);
    const named = [...passed].sort((a, b) => worth(b) - worth(a) || b.points - a.points).slice(0, 2).map(r => r.name);
    const more = passed.length - named.length;
    const place = 1 + others.filter(r => r.points > after).length;
    const back = passed.some(r => beaten[low(r.name)] && named.includes(r.name));
    return `${player} set a new best score in ${label} (${Math.round(after)} points), ${back ? 'winning the place back from' : 'beating'} ${list(more > 0 ? [...named, `${more} other${more === 1 ? '' : 's'}`] : named)}, and now stands ${place === 1 ? 'first' : `number ${place}`} of ${others.length + 1} on the leaderboard.`;
}

/**
 * Somebody a little below the player has a good day and beats their score. The nearer they are, the likelier it is them.
 * @returns {{ name: string, points: number } | null} null when nobody could: the score is as good as faultless, or nobody is near
 */
export function pickChallenger({ all = [], top, rng = Math.random }) {
    const mine = all.find(r => r.me);
    if (!mine || mine.points >= top * 0.99) return null;
    const near = all.filter(r => !r.me && r.points <= mine.points && r.points >= mine.points * 0.6).sort((a, b) => b.points - a.points).slice(0, 6);
    if (!near.length) return null;
    const weights = near.map((_, i) => near.length - i);
    let roll = rng() * weights.reduce((a, b) => a + b, 0);
    const who = near.find((_, i) => (roll -= weights[i]) < 0) || near[0];
    return { name: who.name, points: Math.round(Math.min(top, mine.points + Math.max(1, top * (0.005 + 0.035 * rng())))) };
}

/** The boards the player is on in a chat: { [id]: { label, profs, top, beaten: { [name]: { points, day } } } }, repaired. */
export function normalizeBoards(raw) {
    const o = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const num = (v) => Math.max(0, Math.min(1e7, Math.round(Number(v) || 0)));
    const out = {};
    for (const [k, v] of Object.entries(o(raw)).slice(-60)) {
        const id = boardId(k); const top = num(o(v).top);
        if (!id || !top) continue;
        const beaten = Object.fromEntries(Object.entries(o(v.beaten)).slice(-20).map(([n, b]) => [n.trim().toLowerCase().slice(0, 100), { points: num(o(b).points), day: String(o(b).day ?? '').slice(0, 80) }]).filter(([n, b]) => n && b.points));
        out[id] = { label: String(v.label ?? '').slice(0, 100), profs: (Array.isArray(v.profs) ? v.profs : []).map(String).slice(0, 6), ...(v.taste ? { taste: String(v.taste).slice(0, 120) } : {}), top, beaten };
    }
    return out;
}
export const boardId = (id) => String(id ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30);

/** High scores kept across chats: { 'world|name': bests }, with only so many people, the newest last. `clean` repairs one person's bests. */
export function normalizeHighScores(raw, clean) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return Object.fromEntries(Object.entries(r).filter(([k]) => k.includes('|') && k.length <= 160).slice(-40).map(([k, v]) => [k, clean(v)]).filter(([, v]) => Object.keys(v).length));
}
/** The player's own high scores go under `file:` and their persona's picture file; the plain name is where they were before. */
export const highScoreKey = (world, name) => `${String(world || 'any').toLowerCase()}|${String(name || '').trim().toLowerCase().slice(0, 100)}`;
