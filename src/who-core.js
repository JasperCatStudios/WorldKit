/**
 * Which character a name means (fork). Pure: no SillyTavern imports, so node can test it. who.js gives it the cards
 * and what is known about the open chat.
 *
 * Several cards may share a name: a "Kisuke" in the faction "Timeline 0" and another in "Timeline 58". Such cards are
 * VERSIONS of one name, and the faction (the card's category) tells them apart. With one card per name nothing here
 * does anything: the name finds its card exactly as it always did.
 *
 * The order a name is settled in:
 *   1. a card's id
 *   2. the faction written with the name: "Kisuke (Timeline 0)", "Timeline 0 Kisuke"
 *   3. the only version in this scene
 *   4. the only version in this chat's factions, or the version chosen for this chat
 *   5. nobody: the player is asked once, and the answer is kept with the chat
 *
 * A name matches before an alias, always.
 *
 * Each version also has a KEY, its name with the faction, "Kisuke (Timeline 0)". It is what WorldKit's lists that go
 * by name use for that person, so two versions never share an entry. A card whose name nobody shares has its plain
 * name as its key.
 */

export const fold = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** What a version with no faction is called where the faction tells versions apart. */
export const NO_FACTION = 'No faction';

const usable = (c) => Boolean(c && c.id && fold(c.name));
const plainAliases = (c) => (c?.aliases || []).filter(a => a?.pattern && !a.isRegex).map(a => String(a.pattern));
const factionOf = (c) => String(c?.category || '').replace(/\s+/g, ' ').trim();
const tailOf = (id) => String(id).replace(/[^a-z0-9]/gi, '').slice(-4).toLowerCase() || 'x';

/** Whether a card is marked as a persona: its box, or, never marked either way, the "OC" category. */
const marksPersona = (c) => !c.isPlayer && (typeof c.isPersona === 'boolean' ? c.isPersona : fold(c.category) === 'oc');

/**
 * @param {object[]} cards every WorldKit character
 * @param {{ renames?: Record<string, string>, playerName?: string }} [opts]
 *   renames: faction names that were changed, old to new, so text written before a rename still fits.
 *   playerName: who is being played. Their own card (marked Persona) keeps the plain name, and the plain name means it.
 */
export function makeFinder(cards, { renames = {}, playerName = '' } = {}) {
    const all = (Array.isArray(cards) ? cards : []).filter(usable);
    const me = fold(playerName);
    const own = me ? all.find(c => fold(c.name) === me && marksPersona(c)) || null : null;

    const byName = new Map();
    for (const c of all) {
        const n = fold(c.name);
        if (byName.has(n)) byName.get(n).push(c); else byName.set(n, [c]);
    }
    const groups = [...byName.values()].filter(g => g.length > 1);
    const versioned = new Set(groups.flat());

    /** Every spelling of a card's faction: its name now, the names it had, "No faction" when it has none. */
    const factionsOf = (c) => {
        const now = factionOf(c);
        if (!now) return [NO_FACTION];
        const old = Object.entries(renames || {}).filter(([, to]) => fold(to) === fold(now)).map(([from]) => from);
        // A name another faction carries today means that faction, not the one that used to have it.
        return [now, ...old.filter(o => fold(o) && !all.some(x => fold(factionOf(x)) === fold(o)))];
    };

    const keys = new Map();
    for (const g of groups) {
        for (const c of g) {
            if (c === own) { keys.set(c, String(c.name).trim()); continue; }
            const label = factionOf(c) || NO_FACTION;
            const plain = `${String(c.name).trim()} (${label})`;
            const twin = g.some(x => x !== c && x !== own && fold(factionOf(x)) === fold(factionOf(c)));
            keys.set(c, twin || byName.has(fold(plain)) ? `${String(c.name).trim()} (${label}, ${tailOf(c.id)})` : plain);
        }
    }
    const keyOf = (c) => keys.get(c) || (c?.id && [...keys].find(([x]) => x.id === c.id)?.[1]) || String(c?.name ?? '').trim();

    /** The ways a story writes one version with its faction. */
    const formsOf = (c, { aliases = true } = {}) => {
        const out = [];
        for (const n of [String(c.name).trim(), ...(aliases ? plainAliases(c) : [])]) {
            for (const f of factionsOf(c)) out.push(`${n} (${f})`, `${n} [${f}]`, `${f} ${n}`, `${f}'s ${n}`, `${n}, ${f}`, `${n} - ${f}`, `${n} from ${f}`, `${n} of ${f}`);
        }
        return keys.has(c) && c !== own ? [keys.get(c), ...out] : out;
    };

    /** The versions a card shares its name with, itself included; just the card when nobody does. */
    const versionsOf = (c) => byName.get(fold(c?.name)) || (c ? [c] : []);

    /** Everyone a piece of text could mean, before anything about the chat is asked. */
    function candidates(text) {
        const raw = String(text ?? '').trim();
        const n = fold(raw);
        if (!n) return { how: 'none', among: [] };
        const id = all.find(c => String(c.id) === raw);
        if (id) return { how: 'id', among: [id] };
        const named = byName.get(n);
        if (named) return { how: named.length > 1 ? 'versions' : 'name', among: named };
        for (const withAliases of [false, true]) {
            const hit = [...versioned].filter(c => formsOf(c, { aliases: withAliases }).some(f => fold(f) === n));
            // The key of one of two twins names that one alone.
            const exact = hit.filter(c => fold(keys.get(c)) === n);
            if (exact.length === 1) return { how: 'faction', among: exact };
            if (hit.length) return { how: 'faction', among: hit };
        }
        // Someone who had a namesake once is still written with their faction in older messages.
        const once = all.find(c => !versioned.has(c) && factionsOf(c).some(f => fold(`${c.name} (${f})`) === n));
        if (once) return { how: 'faction', among: [once] };
        const calls = (c) => (c.aliases || []).some((a) => {
            if (!a?.pattern) return false;
            if (!a.isRegex) return fold(a.pattern) === n;
            try { return new RegExp(a.pattern, 'i').test(raw); } catch { return false; }
        });
        const first = all.find(calls);
        if (!first) return { how: 'none', among: [] };
        // Two people with different names may share an alias: the first of them has always been the answer.
        const same = versionsOf(first).filter(calls);
        return { how: same.length > 1 ? 'versions' : 'alias', among: same };
    }

    /**
     * Who a name means.
     * @param {string} text a card's id, or the name as the story wrote it
     * @param {{ kept?: Record<string, string>, sceneIds?: Iterable<string>, chatIds?: Iterable<string>, chosen?: Record<string, string> }} [about]
     *   kept: what this message was settled as, by folded name. sceneIds: who is in the scene. chatIds: who belongs to
     *   this chat (left out: everybody). chosen: the version chosen for this chat, by folded name.
     * @returns {{ card: object|null, how: 'id'|'name'|'alias'|'faction'|'own'|'kept'|'scene'|'chat'|'chosen'|'ask'|'none', among: object[] }}
     */
    function find(text, about = {}) {
        const { how, among } = candidates(text);
        if (among.length <= 1) return { card: among[0] || null, how, among };
        const inside = (ids) => { const s = new Set([...(ids || [])].map(String)); return among.filter(c => s.has(String(c.id))); };
        const said = (map) => among.find(c => String(c.id) === String(map?.[fold(text)] ?? '')) || null;
        const kept = said(about.kept);
        if (kept) return { card: kept, how: 'kept', among };
        if (own && among.includes(own) && fold(text) === me) return { card: own, how: 'own', among };
        const scene = inside(about.sceneIds);
        if (scene.length === 1) return { card: scene[0], how: 'scene', among };
        const chat = about.chatIds ? inside(about.chatIds) : among;
        if (chat.length === 1) return { card: chat[0], how: 'chat', among };
        const chosen = said(about.chosen);
        if (chosen) return { card: chosen, how: 'chosen', among };
        return { card: null, how: 'ask', among: chat.length ? chat : among };
    }

    const letters = (ch) => /[\p{L}\p{N}_]/u.test(ch || '');
    /** Where `needle` stands in `body` as whole words, both already lower case. */
    function places(body, needle) {
        const out = [];
        for (let i = body.indexOf(needle); needle && i >= 0; i = body.indexOf(needle, i + 1)) {
            if ((!letters(needle[0]) || !letters(body[i - 1])) && (!letters(needle.at(-1)) || !letters(body[i + needle.length]))) out.push([i, i + needle.length]);
        }
        return out;
    }

    /**
     * The versions a text names together with their faction, and the text without those places.
     * @returns {{ cards: object[], rest: string }}
     */
    function namedIn(text, groupCards = [...versioned]) {
        let body = String(text ?? '').toLowerCase();
        if (!groupCards.length || !body) return { cards: [], rest: String(text ?? '') };
        const forms = groupCards.flatMap(c => [...new Set(formsOf(c).map(f => f.toLowerCase()))].map(f => ({ c, f })))
            .sort((a, b) => b.f.length - a.f.length);
        const found = new Set();
        let rest = String(text ?? '');
        for (const { c, f } of forms) {
            const at = places(body, f);
            if (!at.length) {
                continue;
            }
            // Twins share their plain form, which then names neither.
            if (groupCards.filter(x => formsOf(x).some(y => y.toLowerCase() === f)).length === 1) found.add(c);
            for (const [s, e] of at) {
                body = body.slice(0, s) + '\n'.repeat(e - s) + body.slice(e);
                if (rest.length === body.length) rest = rest.slice(0, s) + '\n'.repeat(e - s) + rest.slice(e);
            }
        }
        return { cards: all.filter(c => found.has(c)), rest: rest.length === body.length ? rest : body };
    }

    return {
        all, groups, own, keyOf, formsOf, versionsOf, candidates, find, namedIn,
        isVersioned: (c) => versioned.has(c) || Boolean(c?.id && [...versioned].some(x => x.id === c.id)),
        byId: (id) => all.find(c => String(c.id) === String(id)) || null,
        /** Cards with the same name in the same faction: probably a mistake, shown side by side. */
        twins: () => groups.flatMap((g) => {
            const by = new Map();
            for (const c of g) { const f = fold(factionOf(c)); by.set(f, [...(by.get(f) || []), c]); }
            return [...by.values()].filter(l => l.length > 1);
        }),
    };
}

/**
 * Text for the story model, with the faction left out of a name when only one version is around. The model is only
 * asked to tell versions apart when there is more than one to tell apart.
 *
 * @param {string} text
 * @param {ReturnType<typeof makeFinder>} finder
 * @param {object} about as find() takes it
 * @param {Iterable<string>} [aroundIds] who is in the scene or named in the latest messages
 */
export function plainWhereAlone(text, finder, about = {}, aroundIds = []) {
    let out = String(text ?? '');
    if (!finder.groups.length || !out) return out;
    const around = new Set([...aroundIds].map(String));
    for (const g of finder.groups) {
        const here = g.filter(c => finder.keyOf(c) !== String(c.name).trim() && out.includes(finder.keyOf(c)));
        if (here.length !== 1) continue;
        const others = g.some(c => c !== here[0] && around.has(String(c.id)));
        if (others || finder.find(here[0].name, about).card !== here[0]) continue;
        out = out.split(finder.keyOf(here[0])).join(String(here[0].name).trim());
    }
    return out;
}

/** What the story model is told when several versions of one name are around, or '' when none are. */
export function versionsPrompt(finder, aroundIds) {
    const around = new Set([...(aroundIds || [])].map(String));
    const lines = [];
    for (const g of finder.groups) {
        const here = g.filter(c => around.has(String(c.id)));
        if (here.length < 2) continue;
        const names = here.map(c => finder.keyOf(c));
        const list = names.length === 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
        lines.push(`${list} are different people who share the name ${String(here[0].name).trim()}. Never mix them up. `
            + 'Each time one of them speaks, acts or is meant, write the name exactly as given here, brackets included, also in a speaker tag.');
    }
    return lines.length ? `[${lines.join('\n')}]` : '';
}

/* ---- records kept under a name --------------------------------------------------------- */

/**
 * Brings a list that is kept by name ({ name, id? }) up to date with the cards, in place: every record of someone with
 * a card gets the card's id, and goes by the name the card has now. So a renamed card, a renamed faction or a second
 * card of the same name never parts anybody from their record. Records of people without a card stay as they are, and
 * so does one whose name fits several cards while this chat does not tell which.
 *
 * @param {{ name: string, id?: string }[]} list
 * @param {ReturnType<typeof makeFinder>} finder
 * @param {{ about?: object, backUp?: (record: object) => void, moved?: (from: string, to: string, record: object) => void }} [opts]
 *   about: what is known of the chat, without its scene. backUp: called before a record takes another name; when it
 *   throws, that record stays exactly as it was.
 * @returns {number} how many records took another name
 */
export function followCards(list, finder, { about = {}, backUp = null, moved = null } = {}) {
    let n = 0;
    const held = new Map();
    for (const r of list) if (r.id && finder.byId(r.id) && !held.has(String(r.id))) held.set(String(r.id), r);
    for (const r of list) {
        // The player's own record is kept by who is played, not by a card.
        if (r.player) continue;
        let card = r.id ? finder.byId(r.id) : null;
        if (!card) {
            const hit = finder.find(r.name, about);
            card = ['alias', 'id'].includes(hit.how) ? null : hit.card;
        }
        // Somebody has one record: a second one is left where it is.
        if (!card || (held.has(String(card.id)) && held.get(String(card.id)) !== r)) continue;
        const key = finder.keyOf(card);
        if (fold(key) !== fold(r.name)) {
            if (list.some(x => x !== r && fold(x.name) === fold(key))) continue;
            // With an id it is certainly theirs, only the name changed. By name alone, a copy is kept of how it was.
            if (!r.id) { try { backUp?.(r); } catch { continue; } }
            const from = r.name;
            r.name = key;
            n += 1;
            moved?.(from, key, r);
        }
        r.id = String(card.id);
        held.set(String(card.id), r);
    }
    return n;
}

/** The turn records of a tracker (before, after, changes), with somebody's old name in them written as the new one. */
export function renameInTurns(turns, from, to) {
    for (const t of turns || []) {
        for (const part of ['before', 'after']) {
            const had = t[part] && Object.keys(t[part]).find(k => fold(k) === fold(from));
            if (had === undefined || had === null || !t[part]) continue;
            t[part] = Object.fromEntries(Object.entries(t[part]).map(([k, v]) => [k === had ? to : k, v]));
        }
        for (const c of t.changes || []) if (fold(c.name) === fold(from)) c.name = to;
    }
}
