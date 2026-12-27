/**
 * WorldKit Cognition: circles (fork).
 *
 * A circle is a group a character belongs to that is not family: a house, a squad, an order, a
 * guild. A circle can sit inside one bigger circle, the way places sit inside places on the
 * location map, never inside itself or one of its own smaller circles. Each world keeps one
 * list, inside its family record (cognition-kin-core.js).
 *
 *   { id, name, kind, parentId, about, aliases, secret, ranked, members: [{ key, role, secret, note, rank }] }
 *
 * Ranks are optional: a circle with `ranked` on orders its members by `rank` (1 is the highest,
 * two members can share a rank, 0 means no rank given). A group of friends leaves it off.
 *
 * Joining a circle also counts as being in every circle above it, shown as "via Blue Lions",
 * and never the other way round.
 *
 * A secret circle is known only to its members. A secret membership of a public circle is known
 * to the member and to the circle's leaders.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => str(s).toLowerCase();

export const CIRCLE_CAPS = Object.freeze({ circles: 300, members: 200 });
/** Roles that make someone a leader of a circle, who knows its secret members. */
export const LEAD_WORDS = Object.freeze(['leader', 'head', 'captain', 'chief', 'master', 'commander', 'founder', 'archbishop', 'king', 'queen', 'lord']);
/** Roles that mean someone is no longer in the circle. */
export const FORMER_WORDS = Object.freeze(['former', 'ex-member', 'left', 'retired', 'expelled']);

export const isLead = (role) => fold(role).split(/[\s,/-]+/).some(w => LEAD_WORDS.includes(w));
export const isFormer = (role) => FORMER_WORDS.some(w => fold(role).startsWith(w));

let counter = 0;
const circleId = () => {
    counter = (counter + 1) % 1296;
    return `kc_${Date.now().toString(36)}${counter.toString(36).padStart(2, '0')}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
};

export function normalizeMember(raw) {
    const m = isObj(raw) ? raw : {};
    return { key: str(m.key, 200), role: str(m.role, 60), secret: Boolean(m.secret), note: str(m.note, 300), rank: rankOf(m.rank) };
}

/** A rank as a whole number from 1 (the highest) to 999, or 0 for none. */
export function rankOf(v) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, 999) : 0;
}

export function normalizeCircle(raw) {
    const c = isObj(raw) ? raw : {};
    const aliases = [...new Set((Array.isArray(c.aliases) ? c.aliases : typeof c.aliases === 'string' ? c.aliases.split(',') : []).map(a => str(a, 80)).filter(Boolean))].slice(0, 10);
    return {
        id: str(c.id, 60) || circleId(),
        name: str(c.name, 80),
        kind: str(c.kind, 40),
        parentId: str(c.parentId, 60),
        about: str(c.about, 300),
        aliases,
        secret: Boolean(c.secret),
        ranked: Boolean(c.ranked),
        members: [],
        _members: Array.isArray(c.members) ? c.members : [],
    };
}

/**
 * Whether a circle can sit inside another: not inside itself, and not inside one of its own
 * smaller circles (which would make a loop). '' (inside nothing) is always fine.
 */
export function canNest(circles, id, parentId) {
    if (!parentId) return true;
    if (parentId === id) return false;
    const byId = new Map(circles.map(c => [c.id, c]));
    if (!byId.has(parentId)) return false;
    const seen = new Set();
    for (let at = parentId; at; at = byId.get(at)?.parentId || '') {
        if (at === id || seen.has(at)) return false;
        seen.add(at);
    }
    return true;
}

/**
 * A world's circles, repaired: names unique, a parent that is missing or would make a loop is
 * cleared, members unknown to the world (when `keys` is given) are dropped and each is listed once.
 */
export function normalizeCircles(raw, keys = null) {
    const out = [];
    for (const r of Array.isArray(raw) ? raw : []) {
        const c = normalizeCircle(r);
        if (!c.name || out.some(x => x.id === c.id || fold(x.name) === fold(c.name))) continue;
        for (const m of c._members) {
            const member = normalizeMember(m);
            if (!member.key || (keys && !keys.has(member.key)) || c.members.some(x => x.key === member.key)) continue;
            c.members.push(member);
            if (c.members.length >= CIRCLE_CAPS.members) break;
        }
        delete c._members;
        out.push(c);
        if (out.length >= CIRCLE_CAPS.circles) break;
    }
    for (const c of out) {
        const parent = c.parentId;
        c.parentId = '';
        if (parent && canNest(out, c.id, parent)) c.parentId = parent;
    }
    return out;
}

export const circleById = (circles, id) => circles.find(c => c.id === id) || null;
export const circleByName = (circles, name) => {
    const n = fold(name);
    if (!n) return null;
    // A circle's own name comes before another's old name or alias.
    return circles.find(c => fold(c.name) === n) || circles.find(c => c.aliases.some(a => fold(a) === n)) || null;
};

/** The circles a circle sits inside, closest first. */
export function pathOf(circles, id) {
    const out = [];
    const seen = new Set([id]);
    for (let at = circleById(circles, id)?.parentId; at && !seen.has(at); at = circleById(circles, at)?.parentId) {
        seen.add(at);
        const c = circleById(circles, at);
        if (!c) break;
        out.push(c);
    }
    return out;
}

/** Every circle inside one, at any depth. */
export function insideOf(circles, id) {
    const out = [];
    const walk = (at) => {
        for (const c of circles) if (c.parentId === at && !out.includes(c)) { out.push(c); walk(c.id); }
    };
    walk(id);
    return out;
}

/**
 * Whether a viewer may know a membership. `viewer` is a person key, or null for "everyone"
 * (only what is public). A secret circle is known to everyone in it, directly or through a circle
 * inside it; a secret membership to the member and the circle's leaders.
 */
export function canSee(circles, circle, member, viewer = null) {
    if (circle.secret && !(viewer && countsIn(circles, circle.id, viewer))) return false;
    if (member?.secret && !(viewer && (member.key === viewer || circle.members.some(m => m.key === viewer && isLead(m.role) && !m.secret)))) return false;
    return true;
}

/** Whether someone is in a circle, directly or through one inside it (former members are not). */
export function countsIn(circles, id, key) {
    const own = [circleById(circles, id), ...insideOf(circles, id)].filter(Boolean);
    return own.some(c => c.members.some(m => m.key === key && !isFormer(m.role)));
}

/**
 * Everyone who counts as a member of a circle: its own members, then those of every circle
 * inside it, each once, with `via` naming the smaller circle they are in.
 * Own members come in rank order when the circle is ranked, with `rank` (0 otherwise).
 * @returns {{ key: string, role: string, via: string, viaId: string, secret: boolean, rank: number }[]}
 */
export function membersOf(circles, id, { viewer = undefined } = {}) {
    const circle = circleById(circles, id);
    if (!circle) return [];
    const out = [];
    const seen = new Set();
    const take = (c, via) => {
        for (const m of rankedMembers(c)) {
            if (seen.has(m.key) || (viewer !== undefined && !canSee(circles, c, m, viewer))) continue;
            seen.add(m.key);
            out.push({ key: m.key, role: via ? '' : m.role, via: via ? c.name : '', viaId: via ? c.id : '', secret: m.secret || c.secret, rank: !via && c.ranked ? m.rank : 0 });
        }
    };
    take(circle, false);
    for (const c of insideOf(circles, id)) {
        if (viewer !== undefined && c.secret && !canSee(circles, c, null, viewer)) continue;
        take(c, true);
    }
    return out;
}

/**
 * The circles one person is in: each direct membership, with the path above it.
 * @returns {{ circle: object, role: string, secret: boolean, path: object[] }[]}
 */
export function circlesOf(circles, key, { viewer = undefined } = {}) {
    const out = [];
    for (const c of circles) {
        const m = c.members.find(x => x.key === key);
        if (!m) continue;
        if (viewer !== undefined && !canSee(circles, c, m, viewer)) continue;
        // A public circle inside a secret one never names the secret one to someone who may not know of it.
        const path = pathOf(circles, c.id).filter(p => viewer === undefined || canSee(circles, p, null, viewer));
        out.push({ circle: c, role: m.role, secret: m.secret || c.secret, path, member: m });
    }
    return out;
}

const article = (role) => (/^[aeiou]/i.test(role) ? 'an' : 'a');
const roleWords = (role) => {
    const r = str(role, 60);
    if (!r || fold(r) === 'member') return 'a member';
    if (isLead(r)) return `the ${r}`;
    return `${article(r)} ${r}`;
};
const pathWords = (circle, path) => {
    const bits = [];
    if (circle.kind) bits.push(`${article(circle.kind)} ${circle.kind}`);
    if (path.length) bits.push(`inside ${path.map(p => p.name).join(', inside ')}`);
    return bits.length ? `, ${bits.join(' ')}` : '';
};

/** One membership as a sentence: "Jeralt is the captain of Knights of Seiros, an order inside Church of Seiros." */
export function membershipSentence(who, entry) {
    const { circle, role, path } = entry;
    if (!who || !circle) return '';
    if (isFormer(role)) return `${who} was a member of ${circle.name}${pathWords(circle, path)}.`;
    const rank = rankSentence(circle, entry.member);
    return `${who} is ${roleWords(role)} of ${circle.name}${pathWords(circle, path)}.${rank ? ` ${rank}` : ''}`;
}

/**
 * A circle several people here are in, as sentences: who of them is in it, what it is, their roles and what it is about.
 * "Veta, Oswin and Notos are all in The Stormbound Tide, a pirate crew. Veta is the captain. What it is: smugglers who raid the empire."
 * @param {object} circle
 * @param {{ name: string, role: string, via: string, rank: number }[]} who
 * @param {{ path?: object[], about?: string }} opts path: the circles it sits inside that may be named; about: '' leaves it out
 */
export function sharedCircleLine(circle, who, { path = [], about = circle.about } = {}) {
    if (who.length < 2) return '';
    const names = who.map(p => p.name);
    const parts = [`${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} are ${who.length > 2 ? 'all' : 'both'} in ${circle.name}${pathWords(circle, path)}.`];
    const low = lowestRank(circle);
    const bits = who.map((p) => {
        const rank = p.rank && low > 1 ? `rank ${p.rank} of ${low}` : '';
        if (p.via) return `${p.name} is in it through ${p.via}`;
        if (p.role && fold(p.role) !== 'member') return `${p.name} is ${roleWords(p.role)}${rank ? ` (${rank})` : ''}`;
        return rank ? `${p.name} is ${rank}` : '';
    }).filter(Boolean);
    if (bits.length) parts.push(`${bits.join('; ')}.${who.some(p => p.rank) && low > 1 ? ' Rank 1 is the highest.' : ''}`);
    if (about) parts.push(`What it is: ${about.replace(/[.!?]*$/, m => m || '.')}`);
    return parts.join(' ');
}

/** Puts someone in a circle (or changes their role). Returns the member. A rank left out stays as it was. */
export function setMember(circle, key, { role = '', secret = false, note = '', rank = undefined } = {}) {
    let m = circle.members.find(x => x.key === key);
    if (!m) { m = normalizeMember({ key }); circle.members.push(m); }
    m.role = str(role, 60);
    m.secret = Boolean(secret);
    if (note) m.note = str(note, 300);
    if (rank !== undefined) m.rank = rankOf(rank);
    return m;
}

/**
 * A circle's own members in the order to show them: by rank when the circle is ranked (highest
 * first, those with no rank last, former members after everyone), otherwise as listed.
 */
export function rankedMembers(circle) {
    const list = [...(circle?.members || [])];
    if (!circle?.ranked) return list;
    const at = new Map(list.map((m, i) => [m, i]));
    const score = (m) => (isFormer(m.role) ? 2000 : m.rank || 1000);
    return list.sort((a, b) => score(a) - score(b) || at.get(a) - at.get(b));
}

/** The lowest rank given in a ranked circle (the "of 4" in "rank 2 of 4"), or 0. */
export function lowestRank(circle) {
    if (!circle?.ranked) return 0;
    return Math.max(0, ...circle.members.filter(m => !isFormer(m.role)).map(m => m.rank || 0));
}

/** "Rank 2 of 4 there, where 1 is the highest." or '' for an unranked circle or member. */
export function rankSentence(circle, member) {
    if (!circle?.ranked || !member?.rank || isFormer(member.role)) return '';
    const low = lowestRank(circle);
    if (low <= 1) return '';
    return `Rank ${member.rank} of ${low} there, where 1 is the highest.`;
}

/** Gives a circle another name, in place. The old one stays as an alias, so what was kept under it still finds the circle. */
export function renameCircle(circles, id, name) {
    const c = circleById(circles, id);
    const n = str(name, 80);
    if (!c || !n || circles.some(o => o.id !== id && fold(o.name) === fold(n))) return false;
    if (fold(c.name) !== fold(n)) c.aliases = [c.name, ...c.aliases.filter(a => fold(a) !== fold(n) && fold(a) !== fold(c.name))].slice(0, 10);
    c.name = n;
    return true;
}

/** Removes a circle. Its smaller circles move up to where it was. */
export function removeCircle(circles, id) {
    const gone = circleById(circles, id);
    if (!gone) return circles;
    for (const c of circles) if (c.parentId === id) c.parentId = gone.parentId;
    return circles.filter(c => c.id !== id);
}
