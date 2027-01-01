import { getSettings, saveSettings } from './settings.js';
import { cognitionSettings, applyTiesToCast } from './cognition.js';
import { bumpCognitionRevision } from './cognition-rev.js';
import { isPlayerId } from './cognition-store-core.js';
import { normalizeTies, tieTarget } from './cognition-relations-core.js';
import { orbitOf } from './cognition-orbit-core.js';
import { matchPeople } from './cognition-pick-core.js';
import { kinNames, personKey, relativesOf, kinLabel, personOf } from './cognition-kin-core.js';
import { circlesOf, isFormer } from './cognition-circles-core.js';
import { chatWorld, cardsOf, chatStandings, chatReputations } from './cognition-kin.js';
import { tiesOfGroup } from './cognition-group-tie-core.js';
import { buildFamilyCard } from './ui-cognition-kin.js';
import { familyTabsOn } from './ui-cognition-family.js';
import { buildTiesCard } from './ui-cognition-ties.js';
import { button } from './ui-cognition-form.js';
import { context, face, orbitBoard, narrowScreen } from './ui-cognition-scenes.js';

/**
 * The Relationships tab of a character (fork): everyone close to them on one picture, and for the one picked, both sides with how it was
 * before the story and how it is now; then their family, and the groups they are in with how each is doing. It takes the place of the Ties,
 * Family and Circles tabs, which said three parts of one thing in three places (Jan 1). Groups are only read here: they are changed on
 * their own page, which a press on the name opens.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** What is picked on each character's orbit, and what is typed, for the session. */
const looks = new Map();
const lookOf = (key) => { if (!looks.has(key)) looks.set(key, { picked: '', kind: '', find: '', family: false }); return looks.get(key); };

const cardBy = (id) => (getSettings().characters || []).find(c => c.id === id) || null;

/** The tie `from` has to `to` from before the story, on its card: what the other is to them. null when the one has no card (you). */
export function tieBetween(from, to, roster) {
    const card = cardBy(from);
    if (!card) return null;
    const canon = roster.canon || ((x) => x);
    return normalizeTies(card.ties).find(t => canon(tieTarget(t, roster)) === to) || { to: '', name: '', label: '', note: '' };
}

/** Writes it: an empty label takes the tie away. */
export function setTieBetween(from, to, label, roster) {
    const card = cardBy(from);
    if (!card) return false;
    const canon = roster.canon || ((x) => x);
    const ties = normalizeTies(card.ties);
    const at = ties.findIndex(t => canon(tieTarget(t, roster)) === to);
    const words = String(label || '').trim();
    if ((at >= 0 ? ties[at].label : '') === words) return false;
    // The player goes by name: the ID is one persona's.
    const who = isPlayerId(to) ? { to: '', name: roster.player?.name || roster.nameOf(to) } : { to, name: roster.nameOf(to) };
    if (!words) ties.splice(at, 1);
    else if (at >= 0) ties[at] = { ...ties[at], label: words };
    else ties.push({ ...who, label: words, note: '' });
    card.ties = normalizeTies(ties);
    saveSettings();
    if (words) applyTiesToCast();
    // The card changed and not the chat: what is on screen of it is drawn anew all the same.
    bumpCognitionRevision();
    return true;
}

function familyPart(ctx, char) {
    const out = [el('h4', 'snpc-per-title', 'Family')];
    const { world } = chatWorld('');
    const { nameOf } = kinNames(world, cardsOf(''));
    const key = personKey(char.id, char.name);
    const near = new Set(['parent', 'stepparent', 'partner', 'sibling', 'half', 'stepsibling', 'child', 'stepchild']);
    const list = relativesOf(world, key).filter(r => near.has(r.rel) && nameOf(r.key));
    const words = list.slice(0, 10).map(r => `${nameOf(r.key)} (${kinLabel(r, personOf(world, r.key)?.words)})`);
    const row = el('div', 'snpc-per-row');
    row.append(el('span', '', words.length ? `${words.join(', ')}${list.length > 10 ? `, and ${list.length - 10} more` : ''}` : 'No family written down yet.'));
    row.append(button('Open the family tree', () => ctx.openFamily('family'), { icon: 'fa-sitemap' }));
    const look = lookOf(char.id);
    const fold = el('details', 'snpc-gr-fold');
    fold.dataset.fold = 'person family';
    fold.append(el('summary', '', `Add to or change ${char.name || 'their'}'s family`));
    fold.open = look.family;
    const fill = () => { if (fold.open && !fold.querySelector('.snpc-kin')) fold.append(buildFamilyCard(char)); };
    fold.addEventListener('toggle', () => { look.family = fold.open; fill(); });
    fill();
    return [...out, row, fold];
}

function groupsPart(ctx, char, who) {
    const { world } = chatWorld('');
    const standings = chatStandings(world);
    const mine = circlesOf(world.circles, personKey(char.id, char.name));
    const name = char.name || 'They';
    const head = el('h4', 'snpc-per-title', 'Groups');
    const link = (c) => { const b = el('button', 'snpc-gr-link', c.name); b.type = 'button'; b.title = 'Open this group'; b.addEventListener('click', () => ctx.openFamily('circles', c.id)); return b; };
    const out = [head, el('p', 'notes', mine.length ? 'To change any of this, press the group\'s name.' : `${name} is in no group.`)];
    for (const { circle, role } of mine) {
        const member = circle.members.find(m => m.key === personKey(char.id, char.name));
        const row = el('div', 'snpc-per-row snpc-per-group');
        const left = el('span', 'snpc-per-group-who');
        left.append(link(circle), el('small', 'notes', [role || 'member', circle.ranked && member?.rank && !isFormer(role) ? `rank ${member.rank}` : '', circle.secret ? 'secret group' : '', member?.secret ? 'secret member' : ''].filter(Boolean).join(', ')));
        const right = el('span', 'snpc-per-group-ties');
        const ties = tiesOfGroup(world, standings, circle.id);
        right.append(...ties.slice(0, 4).map(t => el('span', `snpc-gr-tie is-${t.side}`, t.words)));
        if (ties.length > 4) right.append(el('small', 'notes', `and ${ties.length - 4} more`));
        if (!ties.length) right.append(el('span', 'snpc-gr-tie is-calm', 'No conflicts'));
        row.append(left, right);
        out.push(row);
    }
    const add = button(mine.length ? 'Open all groups' : 'Put them in a group', () => ctx.openFamily('circles', ''), { icon: 'fa-people-group' });
    out.push(add);
    if (!cognitionSettings().standing.reputation) return out;
    const thinks = [...chatReputations(world).values()].filter(e => ctx.roster.canon(e.whoKey) === who && world.circles.some(c => c.id === e.circle));
    if (thinks.length) {
        out.push(el('h4', 'snpc-per-title', `What groups think of ${name}`));
        for (const e of thinks.sort((a, b) => Math.abs(b.score) - Math.abs(a.score))) {
            const row = el('div', 'snpc-per-row');
            row.append(link(world.circles.find(c => c.id === e.circle)), el('span', `snpc-gr-tie is-${e.score <= -20 ? 'foe' : e.score >= 20 ? 'friend' : 'calm'}`, e.band.label));
            out.push(row);
        }
    }
    return out;
}

/** With no chat open: what is on the card and in the world. */
export function renderTiesWithoutChat(body, ctx, char) {
    body.append(el('h4', 'snpc-per-title', 'Before the story'), el('p', 'notes', 'How they feel now belongs to a chat. Open one to see it here.'), buildTiesCard(char));
    worldParts(body, { ...ctx, roster: { canon: (x) => x } }, char, String(char.id));
}

function worldParts(body, ctx, char, who) {
    const on = familyTabsOn();
    if (on.family) body.append(...familyPart(ctx, char));
    if (on.circles) body.append(...groupsPart(ctx, char, who));
}

/**
 * @param {HTMLElement} body
 * @param {object} ctx renderMinds' ctx, and who, char, pair(other) (the two sides as cards), openFamily(tab, group), openPerson(id)
 */
export function renderPersonTies(body, ctx) {
    const { char, who } = ctx;
    const c = context(ctx);
    const look = lookOf(char.id);
    const name = c.nameOf(who);
    const people = orbitOf(c.store, c.laid.entries, who);
    const have = new Set(people.map(p => p.id));
    // Those they know from before the story, or see in some way themselves, without the other keeping anything about them yet.
    const more = [...normalizeTies(char.ties).map(t => c.canon(tieTarget(t, c.roster))), ...c.store.relationships.filter(r => c.canon(r.from) === who).map(r => c.canon(r.to))];
    for (const id of more) if (id && id !== who && !have.has(id)) { have.add(id); people.push({ id, view: null, kept: 0, warmth: null, guessed: false, kind: 'other', steps: [], change: 0, back: null }); }
    if (look.picked && !have.has(look.picked) && !c.roster.has(look.picked)) look.picked = '';
    const pick = (id) => { look.picked = id; look.find = ''; ctx.redraw(); };
    if (people.length) {
        const board = orbitBoard(c, who, people, { picked: look.picked, kind: look.kind, narrow: narrowScreen(), onPick: pick, onKind: (k) => { look.kind = k; ctx.redraw(); } });
        body.append(el('p', 'notes', `Nearer the middle feels warmer about ${name}. Press a face to see both sides.`), board);
    } else body.append(el('p', 'notes', `Nothing between ${name} and anyone yet. The story adds it as it goes, or find someone below to write it yourself.`));

    const find = el('input', 'text_pole snpc-per-find');
    find.type = 'search';
    find.placeholder = 'Find anyone by name';
    find.setAttribute('aria-label', `Find someone to see what is between them and ${name}`);
    find.dataset.focus = 'ties find';
    find.value = look.find;
    find.addEventListener('input', () => { look.find = find.value; ctx.later(); });
    body.append(find);
    if (look.find.trim()) {
        const row = el('div', 'snpc-per-found');
        const hits = [...new Set(matchPeople(c.roster.people, look.find, { first: [...have], limit: 12 }).map(p => c.canon(p.id)))].filter(id => id !== who);
        for (const id of hits) {
            const b = el('button', 'snpc-cog-person');
            b.type = 'button';
            b.dataset.focus = `ties ${id}`;
            b.append(face(c, id), el('span', '', c.fullName(id)));
            b.addEventListener('click', () => pick(id));
            row.append(b);
        }
        if (!hits.length) row.append(el('small', 'notes', 'Nobody of that name.'));
        body.append(row);
    }
    if (look.picked) {
        const box = el('div', 'snpc-per-pair');
        box.append(ctx.pair(look.picked));
        if (cardBy(look.picked)) {
            const acts = el('div', 'snpc-cog-bar');
            acts.append(button(`Open ${c.nameOf(look.picked)}'s page`, () => ctx.openPerson(look.picked), { icon: 'fa-user' }));
            box.append(acts);
        }
        body.append(box);
    }
    worldParts(body, ctx, char, who);
}
