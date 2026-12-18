/**
 * WorldKit Cognition: fill a family tree and circles from lore (fork).
 *
 * A button on the Family tree tab reads one character's linked lorebook entry (and card text)
 * with the Cognition connection, and asks for the family links and circles the text states. The
 * answer becomes a list of suggestions that the person ticks; only ticked ones are added, and
 * nothing already in the tree is suggested again.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { parseJsonReply } from './cognition-extract-core.js';
import { PARENT_KINDS, PARTNER_KINDS, personKey, ensurePerson, parentProblem, normalizeParentLink, normalizePartnerLink } from './cognition-kin-core.js';
import { circleByName, normalizeCircle, setMember, canNest, isLead, isFormer } from './cognition-circles-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => str(s).toLowerCase();

export const FILL_CAPS = Object.freeze({ text: 6000, family: 20, circles: 12 });
const RELS = ['parent', 'child', 'partner', 'sibling'];

const FILL_SHAPE = '{"family":[{"who":"","is":"parent","kind":"birth","died":false}],"circles":[{"name":"","kind":"","inside":"","role":""}]}';

/**
 * The request for one character.
 * @param {{ name: string, text: string, people?: string[], circles?: string[] }} input
 */
export function fillPrompt({ name, text, people = [], circles = [] }) {
    const system = [
        'You read character notes for a story and list the family and the groups they state.',
        'Answer with JSON only, in this shape:',
        FILL_SHAPE,
        'Rules:',
        `- "family": each relative of ${name} the text names. "who" is the relative's name as written. "is" is what that person is to ${name}: parent, child, partner or sibling.`,
        '- "kind" for a parent or child: birth, adoptive, step or guardian. For a partner: spouse, partner, engaged, ex or widowed. Use birth or spouse when the text does not say.',
        '- "died": true only when the text says that relative has died.',
        `- "circles": each group ${name} belongs to that is not family: a house, guild, order, crew, club, army, school. "kind" is one word for what it is, "inside" a bigger group it is part of if the text says so, "role" what ${name} is in it (member if not said, former member if they left).`,
        '- Only what the text states. Do not guess, and leave out relatives or groups that are only hinted at.',
        '- Never work out whether someone is a man or a woman: "parent" and "sibling" are enough.',
        '- Empty lists are fine.',
    ].join('\n');
    const user = [
        `Character: ${name}`,
        people.length ? `People already known in this world (use these spellings when the text means them): ${people.slice(0, 80).join(', ')}` : '',
        circles.length ? `Groups already known in this world: ${circles.slice(0, 60).join(', ')}` : '',
        '',
        'Notes:',
        str(text, FILL_CAPS.text * 2).slice(0, FILL_CAPS.text),
    ].filter(x => x !== '').join('\n');
    return { system, user };
}

/** The reply, repaired: { family: [{ who, is, kind, died }], circles: [{ name, kind, inside, role }] }, or null. */
export function parseFillReply(raw) {
    const data = typeof raw === 'string' ? parseJsonReply(raw) : (isObj(raw) ? raw : null);
    if (!data) return null;
    const family = [];
    for (const f of Array.isArray(data.family) ? data.family : []) {
        if (!isObj(f)) continue;
        const who = str(f.who, 80);
        const is = fold(f.is).replace(/s$/, '');
        if (!who || !RELS.includes(is)) continue;
        const kinds = is === 'partner' ? PARTNER_KINDS : PARENT_KINDS;
        const kind = kinds.includes(fold(f.kind)) ? fold(f.kind) : kinds[0];
        if (family.some(x => fold(x.who) === fold(who) && x.is === is)) continue;
        family.push({ who, is, kind, died: f.died === true });
        if (family.length >= FILL_CAPS.family) break;
    }
    const circles = [];
    for (const c of Array.isArray(data.circles) ? data.circles : []) {
        if (!isObj(c)) continue;
        const name = str(c.name, 80);
        if (!name || circles.some(x => fold(x.name) === fold(name))) continue;
        circles.push({ name, kind: str(c.kind, 40), inside: str(c.inside, 80), role: str(c.role, 60) || 'member' });
        if (circles.length >= FILL_CAPS.circles) break;
    }
    return { family, circles };
}

/**
 * The card or name a name in the lore means: the card of that name or alias, else someone in the
 * tree by that name, else the one card (or name-only person in the tree) whose first name it is,
 * else a name only.
 * @returns {{ id: string, name: string }}
 */
export function resolveName(name, world, cards = []) {
    const n = fold(name);
    const firstOf = (x) => fold(x).split(' ')[0];
    const byName = cards.find(c => fold(c.name) === n || (c.aliases || []).some(a => !a?.isRegex && fold(a?.pattern) === n));
    if (byName) return { id: String(byName.id), name: byName.name };
    const known = world.people.find(p => fold(p.name) === n);
    if (known) return { id: known.id || '', name: known.name };
    if (!n.includes(' ')) {
        const first = cards.filter(c => firstOf(c.name) === n);
        if (first.length === 1) return { id: String(first[0].id), name: first[0].name };
        const inTree = world.people.filter(p => !p.id && firstOf(p.name) === n);
        if (!first.length && inTree.length === 1) return { id: '', name: inTree[0].name };
    }
    return { id: '', name: str(name, 80) };
}

const KIND_WORDS = {
    birth: '', adoptive: 'adoptive', step: 'step', guardian: 'guardian',
    spouse: 'married to', partner: 'partners with', engaged: 'engaged to', ex: 'formerly with', widowed: 'widowed from',
};

/**
 * The suggestions to tick, with what is already in the tree left out.
 * @param {object} world The canon world.
 * @param {{ id?: string, name: string }} me The character the lore is about.
 * @param {{ family: object[], circles: object[] }} parsed parseFillReply(...)
 * @param {object[]} cards The world's cards.
 * @returns {{ id: string, text: string, type: 'family'|'circle', item: object, who?: object }[]}
 */
export function fillSuggestions(world, me, parsed, cards = []) {
    const out = [];
    if (!parsed) return out;
    const self = personKey(me.id, me.name);
    for (const [i, f] of parsed.family.entries()) {
        const who = resolveName(f.who, world, cards);
        const key = personKey(who.id, who.name);
        if (!key || key === self || fold(who.name) === fold(me.name)) continue;
        if (haveLink(world, self, key, f)) continue;
        const extra = !who.id ? ' (no card)' : '';
        const died = f.died ? ', who has died' : '';
        let text;
        if (f.is === 'partner') {
            text = `${me.name} is ${KIND_WORDS[f.kind] || 'partners with'} ${who.name}${extra}${died}.`;
        } else if (f.is === 'sibling') {
            const parentKnown = world.parents.some(l => l.child === self);
            text = `${who.name}${extra} is ${me.name}'s sibling${died}${parentKnown ? '' : ` (needs a parent of ${me.name} in the tree)`}.`;
        } else {
            const k = KIND_WORDS[f.kind] ? `${KIND_WORDS[f.kind]} ` : '';
            text = `${who.name}${extra} is ${me.name}'s ${k}${f.is}${died}.`;
        }
        out.push({ id: `f${i}`, type: 'family', text, item: f, who });
    }
    for (const [i, c] of parsed.circles.entries()) {
        const had = circleByName(world.circles, c.name);
        if (had?.members.some(m => m.key === self)) continue;
        const r = c.role || 'member';
        const role = isLead(r) ? `the ${r}` : `${/^[aeiou]/i.test(r) ? 'an' : 'a'} ${r}`;
        const kindWord = c.kind || 'circle';
        const isNew = had ? '' : ` (a new ${kindWord}${c.inside ? `, inside ${c.inside}` : ''})`;
        const verb = isFormer(r) ? 'was a member' : `is ${role}`;
        out.push({ id: `c${i}`, type: 'circle', text: `${me.name} ${verb} of ${had?.name || c.name}${isNew}.`, item: c });
    }
    return out;
}

function haveLink(world, self, other, f) {
    if (f.is === 'partner') return world.partners.some(l => (l.a === self && l.b === other) || (l.a === other && l.b === self));
    if (f.is === 'parent') return world.parents.some(l => l.parent === other && l.child === self);
    if (f.is === 'child') return world.parents.some(l => l.parent === self && l.child === other);
    const mine = world.parents.filter(l => l.child === self).map(l => l.parent);
    return mine.length > 0 && world.parents.some(l => l.child === other && mine.includes(l.parent));
}

/**
 * Adds the ticked suggestions to a world. Each that cannot go in says why.
 * @returns {{ added: number, problems: string[] }}
 */
export function applyFill(world, me, picks) {
    const problems = [];
    let added = 0;
    const before = new Set(world.people.map(p => p.key));
    const self = ensurePerson(world, me);
    if (!self) return { added, problems: ['That character has no name.'] };
    for (const s of picks) {
        if (s.type === 'family') {
            const f = s.item;
            const other = ensurePerson(world, s.who);
            if (!other || other.key === self.key) continue;
            if (f.died) other.died = true;
            if (f.is === 'partner') {
                if (world.partners.some(l => (l.a === self.key && l.b === other.key) || (l.a === other.key && l.b === self.key))) continue;
                world.partners.push(normalizePartnerLink({ a: self.key, b: other.key, kind: f.kind }));
                added++;
            } else if (f.is === 'sibling') {
                const mine = world.parents.filter(l => l.child === self.key);
                if (!mine.length) { problems.push(`${s.who.name}: add a parent of ${me.name} first, since siblings are joined through a parent.`); continue; }
                let any = false;
                for (const l of mine) {
                    if (world.parents.some(x => x.parent === l.parent && x.child === other.key)) continue;
                    const why = parentProblem(world, l.parent, other.key, l.kind);
                    if (why) { problems.push(`${s.who.name}: ${why}`); continue; }
                    world.parents.push(normalizeParentLink({ parent: l.parent, child: other.key, kind: l.kind }));
                    any = true;
                }
                if (any) added++;
            } else {
                const [p, c] = f.is === 'parent' ? [other.key, self.key] : [self.key, other.key];
                const why = parentProblem(world, p, c, f.kind);
                if (why) { problems.push(`${s.who.name}: ${why}`); continue; }
                world.parents.push(normalizeParentLink({ parent: p, child: c, kind: f.kind }));
                added++;
            }
        } else if (s.type === 'circle') {
            const c = s.item;
            let circle = circleByName(world.circles, c.name);
            if (!circle) {
                circle = normalizeCircle({ name: c.name, kind: c.kind });
                delete circle._members;
                const parent = c.inside ? circleByName(world.circles, c.inside) : null;
                if (parent && canNest([...world.circles, circle], circle.id, parent.id)) circle.parentId = parent.id;
                world.circles.push(circle);
            }
            if (circle.members.some(m => m.key === self.key)) continue;
            setMember(circle, self.key, { role: c.role || 'member' });
            added++;
        }
    }
    // A person added only to be linked who then got no link is taken out again.
    const linked = new Set([
        ...world.parents.flatMap(l => [l.parent, l.child]),
        ...world.partners.flatMap(l => [l.a, l.b]),
        ...world.circles.flatMap(c => c.members.map(m => m.key)),
    ]);
    world.people = world.people.filter(p => before.has(p.key) || linked.has(p.key));
    return { added, problems };
}
