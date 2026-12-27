import { cognitionSettings, cognitionStore, COGNITION_CHANGED_EVENT } from './cognition.js';
import { eventSource } from '../../../../events.js';
import { Popup } from '../../../../popup.js';
import { redrawWhenIdle } from './ui-edit-guard.js';
import { peoplePicker } from './ui-cognition-pick.js';
import {
    PARENT_KINDS, PARTNER_KINDS, normalizeWorld, ensurePerson, personKey, personOf, kinNames, treeAround, parentProblem,
    normalizeParentLink, normalizePartnerLink, pruneNameOnly, worldHasKin,
} from './cognition-kin-core.js';
import { normalizeCircle, circlesOf, circleById, pathOf, setMember } from './cognition-circles-core.js';
import { kinChangeLine } from './cognition-kin-story-core.js';
import {
    canonWorld, saveCanonWorld, chatCopyState, makeChatCopy, dropChatCopy, chatWorld, cardsOf, storyChanges, removeStoryChange, saveStoryChangeToWorld,
    exportStoryChanges, importStoryChanges, exportWorldKin, importWorldKin,
} from './cognition-kin.js';

/**
 * WorldKit Cognition: family trees and circles on screen (fork). The profile's Family tab draws
 * the tree around one character, a generation to a row, and edits the world's canon; its Circles
 * tab lists the groups they belong to. The Cognition screen's "Families and circles" box holds a
 * world's family files and this chat's story changes, with export and import; the whole tree and
 * every circle are on that screen's own tabs (ui-cognition-family.js).
 *
 * What the story gets is plain sentences (cognition-kin-recall-core.js); none of this layout
 * reaches the model.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function button(icon, text, title, run, extra = '') {
    const b = el('button', `menu_button snpc-cog-btn${extra ? ` ${extra}` : ''}`);
    b.type = 'button';
    if (title) b.title = title;
    b.append(el('i', `fa-solid ${icon}`));
    if (text) b.append(el('span', '', text));
    b.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        b.disabled = true;
        try { await run(); } catch (err) { toastr.error(String(err?.message || err), 'WorldKit'); } finally { b.disabled = false; }
    });
    return b;
}

const KIND_WORDS = {
    birth: 'birth', adoptive: 'adoptive', step: 'step', guardian: 'guardian',
    spouse: 'married', partner: 'partners', engaged: 'engaged', ex: 'separated', widowed: 'widowed',
};
const WORD_LABELS = { n: 'Neutral words (parent, sibling)', f: 'Female words (mother, sister)', m: 'Male words (father, brother)' };

/**
 * Repeats a draw whenever Cognition or a world's tree changes, while the node is on the page, and
 * never while someone is typing in it.
 */
function follow(node, draw) {
    const on = () => {
        if (!node.isConnected) { eventSource.removeListener(COGNITION_CHANGED_EVENT, on); return; }
        redrawWhenIdle(node, draw);
    };
    eventSource.on(COGNITION_CHANGED_EVENT, on);
}

/** Changes one world's canon: a copy is changed, repaired and saved. */
export function changeCanon(world, change) {
    const rec = normalizeWorld(structuredClone(canonWorld(world)));
    const result = change(rec);
    if (result === false) return false;
    pruneNameOnly(rec);
    saveCanonWorld(world, rec);
    return result ?? true;
}

/**
 * A picker of someone: every card, the name-only people of its tree, and "someone
 * without a card", which shows a name box.
 */
function personPicker(world, rec, { except = '', placeholder = 'Pick someone…' } = {}) {
    const wrap = el('span', 'snpc-kin-picker');
    const select = el('select', 'text_pole');
    select.append(new Option(placeholder, ''));
    for (const c of cardsOf(world).sort((a, b) => a.name.localeCompare(b.name))) {
        const key = personKey(c.id, c.name);
        if (key !== except) select.append(new Option(c.name, key));
    }
    const named = rec.people.filter(p => !p.id && p.key !== except).sort((a, b) => a.name.localeCompare(b.name));
    for (const p of named) select.append(new Option(`${p.name} (no card)`, p.key));
    select.append(new Option('Someone without a card…', '__name__'));
    const name = el('input', 'text_pole');
    name.placeholder = 'Their name';
    name.hidden = true;
    select.addEventListener('change', () => { name.hidden = select.value !== '__name__'; if (!name.hidden) name.focus(); });
    wrap.append(select, name);
    /** The person picked, added to `into` when new: { key } or null. */
    wrap.pick = (into) => {
        if (select.value === '__name__') {
            const n = name.value.trim();
            if (!n) return null;
            const card = cardsOf(world).find(c => c.name.toLowerCase() === n.toLowerCase());
            return ensurePerson(into, card ? { id: card.id, name: card.name } : { name: n });
        }
        if (!select.value) return null;
        const had = personOf(into, select.value);
        if (had) return had;
        const card = cardsOf(world).find(c => personKey(c.id, c.name) === select.value);
        return card ? ensurePerson(into, { id: card.id, name: card.name }) : null;
    };
    return wrap;
}

/** The secret part of a link: who knows, picked by name, and what everyone else believes. */
function secretEditor(world, rec, link, nameOf, onSave) {
    const box = el('div', 'snpc-kin-secret');
    const row = el('label', 'snpc-cog-field-check');
    const on = el('input');
    on.type = 'checkbox';
    on.checked = link.secret.on;
    row.append(on, el('span', '', 'Secret'));
    const cards = cardsOf(world);
    const people = [
        ...cards.map(c => ({ id: personKey(c.id, c.name), name: c.name, aliases: c.aliases || [] })),
        ...rec.people.filter(p => !p.id && !p.unknown).map(p => ({ id: p.key, name: p.name })),
    ];
    const named = (k) => nameOf(k) || people.find(p => p.id === k)?.name || '';
    const source = { people, first: [...link.ends, ...rec.people.map(p => p.key)].filter(k => people.some(p => p.id === k)), nameOf: named };
    const cover = el('input', 'text_pole');
    cover.placeholder = 'Cover story: what everyone else believes (optional)';
    cover.value = link.secret.cover;
    const part = el('div', 'snpc-kin-secret-part');
    let known = null;
    const save = () => onSave({ on: on.checked, knownBy: known.value, cover: cover.value });
    const fill = (value) => {
        known = peoplePicker(source, value, { placeholder: 'Who else knows: type a name…', onChange: save });
        part.replaceChildren(el('span', 'notes', 'Who knows:'), known, cover);
        part.hidden = !on.checked;
    };
    fill(link.secret.knownBy);
    on.addEventListener('change', () => {
        // Turned on with nobody listed: the two people it is about are the likeliest to know.
        fill(on.checked && !known.value.length ? link.ends.filter(k => named(k)) : known.value);
        save();
    });
    cover.addEventListener('change', save);
    box.append(row, part);
    return box;
}

/* ---- the Family tab ------------------------------------------------------------------------ */

function chip(entry, { mine = false, onClick = null } = {}) {
    const c = el(onClick ? 'button' : 'div', `snpc-kin-chip${entry.died ? ' is-died' : ''}${entry.secret ? ' is-secret' : ''}${mine ? ' is-me' : ''}`);
    if (onClick) { c.type = 'button'; c.addEventListener('click', onClick); }
    c.append(el('span', 'snpc-kin-chip-name', entry.name || '?'));
    const status = entry.rel === 'partner' && ['engaged', 'ex', 'widowed'].includes(entry.kind) ? KIND_WORDS[entry.kind] : '';
    const bits = [entry.label, status, entry.died ? 'died' : '', entry.via ? `through ${entry.via}` : ''].filter(Boolean);
    if (bits.length) c.append(el('span', 'snpc-kin-chip-label', bits.join(' · ')));
    if (entry.secret) {
        const lock = el('i', 'fa-solid fa-lock snpc-kin-chip-lock');
        lock.title = entry.cover ? `Secret. Everyone else believes: ${entry.cover}` : 'Secret';
        c.append(lock);
    }
    return c;
}

function generationRow(title, entries, opts) {
    const row = el('div', 'snpc-kin-gen');
    row.append(el('div', 'snpc-kin-gen-title', title));
    const chips = el('div', 'snpc-kin-gen-chips');
    for (const e of entries) chips.append(chip(e, opts(e)));
    row.append(chips);
    return row;
}

/** The tree around one person, a generation to a row. */
function drawTree(host, rec, key, nameOf, { onPick = null, extraUnknown = true } = {}) {
    const t = treeAround(rec, key, nameOf);
    const opts = (e) => ({ onClick: onPick && e.linkId ? () => onPick(e) : null });
    const tree = el('div', 'snpc-kin-tree');
    if (t.grandparents.length) tree.append(generationRow('Grandparents', t.grandparents, opts));
    const parents = [...t.parents];
    if (extraUnknown && t.unknownParents) parents.push({ name: 'Unknown', label: 'other birth parent' });
    if (parents.length) tree.append(generationRow('Parents', parents, opts));
    const me = { name: t.name, died: Boolean(t.person?.died) };
    const middle = el('div', 'snpc-kin-gen is-middle');
    middle.append(el('div', 'snpc-kin-gen-title', t.partners.length ? 'Partners' : ''));
    const mid = el('div', 'snpc-kin-gen-chips');
    mid.append(chip(me, { mine: true }));
    for (const p of t.partners) mid.append(chip(p, opts(p)));
    middle.append(mid);
    tree.append(middle);
    if (t.siblings.length) tree.append(generationRow('Siblings', t.siblings, opts));
    if (t.children.length) tree.append(generationRow('Children', t.children, opts));
    if (t.others.length) tree.append(generationRow('Other family', t.others, opts));
    host.append(tree);
    return t;
}

/** The edit panel for one link, under the tree. */
export function linkEditor(world, rec, entry, nameOf, keyOf, close) {
    const box = el('div', 'snpc-cog-editing');
    const parent = rec.parents.find(l => l.id === entry.linkId);
    const partner = rec.partners.find(l => l.id === entry.linkId);
    const found = parent || partner;
    if (!found) { close(); return box; }
    const link = { ...found, ends: parent ? [parent.parent, parent.child] : [partner.a, partner.b] };
    const title = parent ? `${nameOf(parent.parent)} is a parent of ${nameOf(parent.child)}` : `${nameOf(partner.a)} and ${nameOf(partner.b)}`;
    box.append(el('strong', '', title));
    const kind = el('select', 'text_pole');
    for (const k of parent ? PARENT_KINDS : PARTNER_KINDS) kind.append(new Option(KIND_WORDS[k], k));
    kind.value = link.kind;
    const said = el('small', 'notes');
    kind.addEventListener('change', () => {
        const ok = changeCanon(world, (r) => {
            const l = (parent ? r.parents : r.partners).find(x => x.id === link.id);
            if (!l) return false;
            if (parent) {
                const why = parentProblem(r, l.parent, l.child, kind.value, l.id, l.secret.on);
                if (why) { said.textContent = ` ${why}`; return false; }
            }
            l.kind = kind.value;
            return true;
        });
        if (ok === false) kind.value = link.kind;
    });
    const note = el('input', 'text_pole');
    note.placeholder = 'A note (optional)';
    note.value = link.note;
    note.addEventListener('change', () => changeCanon(world, (r) => {
        const l = (parent ? r.parents : r.partners).find(x => x.id === link.id);
        if (!l) return false;
        l.note = note.value;
        return true;
    }));
    const top = el('div', 'snpc-cog-bar');
    top.append(el('span', 'notes', parent ? 'Kind:' : 'Now:'), kind, note);
    box.append(top, said);
    box.append(secretEditor(world, rec, link, nameOf, (secret) => changeCanon(world, (r) => {
        const l = (parent ? r.parents : r.partners).find(x => x.id === link.id);
        if (!l) return false;
        if (parent && secret.on !== l.secret.on) {
            const why = parentProblem(r, l.parent, l.child, l.kind, l.id, secret.on);
            if (why) { said.textContent = ` ${why}`; return false; }
        }
        // Whoever knows has a place in the record, with a family link or not.
        for (const c of cardsOf(world)) if (secret.knownBy.includes(personKey(c.id, c.name))) ensurePerson(r, { id: c.id, name: c.name });
        l.secret = { ...secret };
        return true;
    })));
    const bar = el('div', 'snpc-cog-bar');
    bar.append(
        button('fa-trash', 'Remove this link', 'Takes this link out of the tree. People with no card and no other link go too.', () => {
            changeCanon(world, (r) => {
                if (parent) r.parents = r.parents.filter(l => l.id !== link.id);
                else r.partners = r.partners.filter(l => l.id !== link.id);
                return true;
            });
            close();
        }, 'is-danger'),
        button('fa-xmark', 'Close', '', close),
    );
    box.append(bar);
    return box;
}

/** The Family tab of a character's profile. */
export function buildFamilyCard(char) {
    const card = el('div', 'snpc-cog-ties snpc-kin');
    let view = 'canon';
    let editing = '';
    const draw = () => {
        card.replaceChildren();
        if (!char?.id) { card.append(el('p', 'notes', 'Family trees are for characters with a card.')); return; }
        const world = '';
        const key = personKey(char.id, char.name);
        const name = char.name || 'This character';
        card.append(el('p', 'notes',
            `${name}'s family. Everyone is in one tree, whatever their group, so a link added here shows on the other person's tab too. `
            + 'Cognition sends a family link to the story only when it matters: the two are together, one is named, or the talk is close to it. '
            + 'Optional: a character with no tree is not affected.'));
        if (!cognitionSettings().familyTrees) card.append(el('p', 'notes', 'Family Trees is off in the Cognition settings, so nothing here reaches the story for now.'));

        const canon = canonWorld(world);
        const changes = storyChanges(world);
        const inChat = Boolean(cognitionStore());
        if (inChat && changes.length) {
            const sw = el('div', 'snpc-cog-bar snpc-kin-view');
            for (const [id, label, hint] of [['canon', ...canonLabel()], ['story', `This chat's story (${changes.length})`, 'Canon with what happened in this chat laid over it.']]) {
                const b = el('button', `menu_button snpc-cog-btn${view === id ? ' is-active' : ''}`, label);
                b.type = 'button';
                b.title = hint;
                b.addEventListener('click', () => { view = id; editing = ''; draw(); });
                sw.append(b);
            }
            card.append(sw);
        } else view = 'canon';

        const rec = view === 'story' ? chatWorld(world).world : canon;
        const { nameOf, keyOf } = kinNames(rec, cardsOf(world));
        const host = el('div');
        card.append(host);
        if (!personOf(rec, key) && view === 'canon') {
            // Not in the tree yet: shown alone, and added once a link is made.
            const temp = normalizeWorld(structuredClone(rec));
            ensurePerson(temp, { id: char.id, name: char.name });
            drawTree(host, temp, key, kinNames(temp, cardsOf(world)).nameOf);
        } else {
            drawTree(host, rec, key, nameOf, { onPick: view === 'canon' ? (e) => { editing = e.linkId; draw(); } : null });
        }
        if (view === 'story') {
            host.append(el('p', 'notes', 'This is the tree as this chat\'s story has it. Edits are made on ' + canonLabel()[0] + '; what changed in this chat is listed below.'));
        }

        if (view === 'canon' && editing) {
            const ed = linkEditor(world, canon, { linkId: editing }, nameOf, keyOf, () => { editing = ''; draw(); });
            card.append(ed);
        }

        if (view === 'canon') {
            // This person: died, and which family words fit them.
            const me = personOf(canon, key);
            const about = el('div', 'snpc-cog-bar');
            const died = el('label', 'snpc-cog-field-check');
            const dead = el('input');
            dead.type = 'checkbox';
            dead.checked = Boolean(me?.died);
            died.append(dead, el('span', '', 'Has died'));
            const words = el('select', 'text_pole');
            for (const [w, label] of Object.entries(WORD_LABELS)) words.append(new Option(label, w));
            words.value = me?.words || 'n';
            words.title = `The family words used for ${name}: mother or father, sister or brother, or parent and sibling.`;
            const setMe = (patch) => changeCanon(world, (r) => { Object.assign(ensurePerson(r, { id: char.id, name: char.name }), patch); return true; });
            dead.addEventListener('change', () => setMe({ died: dead.checked }));
            words.addEventListener('change', () => setMe({ words: words.value }));
            about.append(died, words);
            card.append(about);

            // Adding someone.
            const add = el('div', 'snpc-cog-tie is-new snpc-kin-add');
            const rel = el('select', 'text_pole');
            for (const [v, label] of [['parent', 'Add a parent'], ['partner', 'Add a partner'], ['child', 'Add a child']]) rel.append(new Option(label, v));
            const who = personPicker(world, canon, { except: key });
            const kind = el('select', 'text_pole');
            const fillKinds = () => {
                kind.replaceChildren();
                for (const k of rel.value === 'partner' ? PARTNER_KINDS : PARENT_KINDS) kind.append(new Option(KIND_WORDS[k], k));
            };
            fillKinds();
            rel.addEventListener('change', fillKinds);
            const said = el('small', 'notes');
            const go = button('fa-plus', 'Add', '', () => {
                said.textContent = '';
                const ok = changeCanon(world, (r) => {
                    const me2 = ensurePerson(r, { id: char.id, name: char.name });
                    const other = who.pick(r);
                    if (!other) { said.textContent = ' Pick someone, or type a name.'; return false; }
                    if (other.key === me2.key) { said.textContent = ' Pick someone else.'; return false; }
                    if (rel.value === 'partner') {
                        if (r.partners.some(l => (l.a === me2.key && l.b === other.key) || (l.b === me2.key && l.a === other.key))) { said.textContent = ' Those two are already partners in the tree.'; return false; }
                        r.partners.push(normalizePartnerLink({ a: me2.key, b: other.key, kind: kind.value }));
                        return true;
                    }
                    const [p, c] = rel.value === 'parent' ? [other.key, me2.key] : [me2.key, other.key];
                    const why = parentProblem(r, p, c, kind.value);
                    if (why) { said.textContent = ` ${why}`; return false; }
                    r.parents.push(normalizeParentLink({ parent: p, child: c, kind: kind.value }));
                    return true;
                });
                if (ok !== false) draw();
            });
            add.append(rel, who, kind, go, said);
            card.append(add);
            if (worldHasKin(canon) && personOf(canon, key)) card.append(el('p', 'notes', 'Press someone in the tree to change or remove that link, mark it secret, or give it a cover story.'));
        }

        // This chat's story changes about this person.
        if (inChat) {
            const mine = changes.filter(c => [c.who, c.with, c.name].some(n => n && n.toLowerCase() === String(char.name).toLowerCase()));
            if (mine.length) card.append(storyChangeList(mine, 'In this chat'));
        }
    };
    draw();
    follow(card, draw);
    return card;
}

/** The name of the tree edits go to: the chat's own copy, or the world's default. */
export const canonLabel = () => (chatCopyState().state === 'on' ? ['This chat\'s copy', 'This chat\'s own tree and circles. Edits go here and stay in this chat.'] : ['World default', 'The tree every story starts from. Edits go here, for every chat of this world.']);

/** The switch that gives the open chat its own copy of the tree and circles. Null with no chat open. */
export function chatCopySwitch(redraw = () => {}) {
    const { state, from } = chatCopyState();
    if (state === 'none') return null;
    const box = el('div', `snpc-kin-copy${state === 'on' ? ' is-on' : ''}`);
    const label = el('label', 'checkbox_label');
    const tick = el('input');
    tick.type = 'checkbox';
    tick.checked = state === 'on';
    label.append(tick, el('b', '', 'This chat has its own copy of the family tree and circles'));
    box.append(label, el('small', 'notes', state === 'on'
        ? 'Your edits here stay in this chat. The world\'s default is safe, and changes to it no longer reach this chat.'
        : state === 'other'
            ? `This chat's copy was made in the world "${from}", so it is not used while another world is open. Ticking this replaces it with a copy of this world's default.`
            : 'Off: edits you make here change the world\'s default, for every chat. Things that happen in the story stay in this chat either way.'));
    tick.addEventListener('change', async () => {
        const on = tick.checked;
        const ask = !on
            ? ['Go back to the world\'s default?', 'This deletes this chat\'s copy, with the edits you made to it. To keep it, export the tree and circles first. The story changes of this chat stay.']
            : state === 'other' ? ['Replace this chat\'s copy?', 'The copy it has, made in another world, is deleted.'] : null;
        if (ask && !await Popup.show.confirm(ask[0], ask[1])) { tick.checked = !on; return; }
        if (on) makeChatCopy(); else dropChatCopy();
        redraw();
    });
    return box;
}

/** A list of story changes, each with Undo and Save to world. */
function storyChangeList(changes, title) {
    const box = el('div', 'snpc-kin-changes');
    box.append(el('div', 'snpc-kin-gen-title', title));
    for (const c of changes) {
        const row = el('div', 'snpc-cog-bar');
        row.append(el('span', 'snpc-kin-change-text', kinChangeLine(c)));
        row.append(
            button('fa-rotate-left', 'Undo', 'Takes this change out of this chat. Canon is not touched.', () => removeStoryChange(c.id)),
            button('fa-globe', 'Save to world', 'Makes this change part of the world\'s canon, so every story starts with it. It then leaves this chat\'s list.', () => saveStoryChangeToWorld(c.id)),
        );
        box.append(row);
    }
    return box;
}

/* ---- the Circles tab ----------------------------------------------------------------------- */

/** The Circles tab of a character's profile. */
export function buildCirclesCard(char) {
    const card = el('div', 'snpc-cog-ties snpc-kin');
    const draw = () => {
        card.replaceChildren();
        if (!char?.id) { card.append(el('p', 'notes', 'Circles are for characters with a card.')); return; }
        const world = '';
        const key = personKey(char.id, char.name);
        const name = char.name || 'This character';
        card.append(el('p', 'notes',
            `The circles ${name} belongs to: a house, an order, a crew, a club. A circle can sit inside a bigger one, `
            + 'and a member of the smaller circle counts as in the bigger one too. Optional, like the family tree.'));
        if (!cognitionSettings().circles) card.append(el('p', 'notes', 'Circles is off in the Cognition settings, so nothing here reaches the story for now.'));
        const rec = canonWorld(world);
        const mine = circlesOf(rec.circles, key);
        const list = el('div', 'snpc-cog-tie-list');
        for (const entry of mine) {
            const row = el('div', 'snpc-cog-tie');
            const path = [entry.circle, ...entry.path].reverse().map(c => c.name).join(' › ');
            row.append(el('span', 'snpc-kin-circle-path', path));
            const role = el('input', 'text_pole');
            role.placeholder = 'member';
            role.value = entry.role;
            role.title = 'Their role: member, captain, leader, former member…';
            const secretBox = el('label', 'snpc-cog-field-check');
            const secret = el('input');
            secret.type = 'checkbox';
            secret.checked = Boolean(entry.circle.members.find(m => m.key === key)?.secret);
            secretBox.title = 'Only they and the circle\'s leaders know.';
            secretBox.append(secret, el('span', '', 'Secret'));
            const save = () => changeCanon(world, (r) => {
                const c = circleById(r.circles, entry.circle.id);
                if (!c) return false;
                setMember(c, key, { role: role.value, secret: secret.checked });
                return true;
            });
            role.addEventListener('change', save);
            secret.addEventListener('change', save);
            row.append(role, secretBox, button('fa-trash', '', 'Take them out of this circle', () => changeCanon(world, (r) => {
                const c = circleById(r.circles, entry.circle.id);
                if (!c) return false;
                c.members = c.members.filter(m => m.key !== key);
                return true;
            })));
            list.append(row);
        }
        if (!mine.length) list.append(el('p', 'notes', 'In no circle yet.'));
        card.append(list);

        const add = el('div', 'snpc-cog-tie is-new');
        const pick = el('select', 'text_pole');
        pick.append(new Option('Pick a circle…', ''));
        for (const c of rec.circles.slice().sort((a, b) => a.name.localeCompare(b.name))) {
            if (mine.some(m => m.circle.id === c.id)) continue;
            const above = pathOf(rec.circles, c.id).map(x => x.name);
            pick.append(new Option(above.length ? `${c.name} (inside ${above.join(', inside ')})` : c.name, c.id));
        }
        pick.append(new Option('A new circle…', '__new__'));
        const newName = el('input', 'text_pole');
        newName.placeholder = 'Circle name';
        newName.hidden = true;
        const inside = el('select', 'text_pole');
        inside.append(new Option('Inside no other circle', ''));
        for (const c of rec.circles) inside.append(new Option(`Inside ${c.name}`, c.id));
        inside.hidden = true;
        pick.addEventListener('change', () => { newName.hidden = inside.hidden = pick.value !== '__new__'; });
        const role = el('input', 'text_pole');
        role.placeholder = 'Role (member)';
        const said = el('small', 'notes');
        const go = button('fa-plus', 'Add', '', () => {
            said.textContent = '';
            const ok = changeCanon(world, (r) => {
                let circle = circleById(r.circles, pick.value);
                if (pick.value === '__new__') {
                    const n = newName.value.trim();
                    if (!n) { said.textContent = ' Name the circle.'; return false; }
                    if (r.circles.some(c => c.name.toLowerCase() === n.toLowerCase())) { said.textContent = ' A circle of that name is already there.'; return false; }
                    circle = normalizeCircle({ name: n, parentId: inside.value });
                    delete circle._members;
                    r.circles.push(circle);
                }
                if (!circle) { said.textContent = ' Pick a circle.'; return false; }
                const me = ensurePerson(r, { id: char.id, name: char.name });
                setMember(circle, me.key, { role: role.value || 'member' });
                return true;
            });
            if (ok !== false) draw();
        });
        add.append(pick, newName, inside, role, go, said);
        card.append(add);
        card.append(el('p', 'notes', 'What a circle is, its other names and where it sits are set on the Cognition screen\'s Circles tab.'));
    };
    draw();
    follow(card, draw);
    return card;
}

/* ---- the world box on the Cognition screen -------------------------------------------------- */

let boxOpen = false;

/** The "Families and circles" box on the Cognition screen. */
export function buildFamiliesBox() {
    const box = el('details', 'snpc-cog-settings snpc-kin');
    box.append(el('summary', 'snpc-cog-settings-summary', 'Families and circles'));
    const body = el('div', 'snpc-cog-settings-body');
    box.append(body);
    const draw = () => {
        body.replaceChildren();
        body.append(el('p', 'notes',
            'Everyone is in one family tree with its circles: the canon every story starts from. What happens in a story (a wedding, a birth, a death, '
            + 'someone joining a circle) stays in that chat as a story change, so two stories from the same canon can go their own ways. '
            + 'Save to world makes a change canon for every story. A chat can also have its own copy, so what you edit by hand there stays there too.'));
        const world = '';
        body.append(el('p', 'notes', 'The tree and the circles themselves are on the Family tree and Circles tabs below, where Group shows one group at a time. Here are the files, to share the families or carry a story into another chat.'))

        const files = el('div', 'snpc-cog-bar');
        files.append(
            button('fa-file-export', 'Export families', 'Saves the family tree and circles as a file, by name, to share or keep.', () => exportWorldKin(world)),
            button('fa-file-import', 'Import families', 'Adds what a families file has that the tree is missing. Nothing already here is changed.', async () => {
                const r = await importWorldKin(world);
                if (!r) return;
                if (!r.ok) toastr.warning(r.reason, 'WorldKit');
                else toastr.success(`Added ${r.people} people, ${r.links} links and ${r.circles} circles.`, 'WorldKit');
            }),
        );
        body.append(files);
        const copy = chatCopySwitch();
        if (copy) body.append(copy);

        // This chat's story changes.
        body.append(el('div', 'snpc-kin-gen-title', 'This chat\'s story changes'));
        if (!cognitionStore()) {
            body.append(el('p', 'notes', 'Open a chat to see its story changes.'));
            return;
        }
        const changes = storyChanges(world);
        const { idle } = chatWorld(world);
        if (changes.length) {
            body.append(storyChangeList(changes, `${changes.length} in this chat`));
            if (idle.length) body.append(el('p', 'notes', `${idle.length} of them change nothing now (already true in canon, or naming someone the tree cannot place).`));
        } else body.append(el('p', 'notes', 'Nothing has changed in this chat\'s story yet. Changes are found as replies are read, and each shows under its reply with its own undo.'));
        const io = el('div', 'snpc-cog-bar');
        io.append(
            button('fa-file-export', 'Export story changes', 'Saves this chat\'s story changes as a file, to carry into another chat.', () => {
                const n = exportStoryChanges(world);
                if (!n) toastr.info('This chat has no story changes.', 'WorldKit');
            }),
            button('fa-file-import', 'Import story changes', 'Brings a story-changes file into this chat. Changes already here are skipped. Canon is not touched.', async () => {
                const r = await importStoryChanges(world);
                if (!r) return;
                if (!r.ok) toastr.warning(r.reason || 'That file could not be read.', 'WorldKit');
                else toastr.success(`Added ${r.added} story ${r.added === 1 ? 'change' : 'changes'}${r.skipped ? `, ${r.skipped} already here` : ''}.`, 'WorldKit');
            }),
        );
        body.append(io);
    };
    // The box is drawn once per screen and kept, so it draws its own list again on each change
    // (an undo, a Save to world, a reply read); before, a row stayed after its undo and pressing
    // it again did nothing. It keeps its open state.
    box.open = boxOpen;
    box.addEventListener('toggle', () => { boxOpen = box.open; });
    draw();
    follow(box, draw);
    return box;
}
