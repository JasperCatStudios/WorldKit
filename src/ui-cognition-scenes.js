import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { resolvePersonaAvatarAndName, getPlayerImageUrl } from './status-logic.js';
import { getUserAvatar } from '../../../../personas.js';
import { cognitionStore, cognitionSettings, castCharacters, addByHand, addSecretByHand, setRelationshipByHand, addToSceneByHand, deleteSceneByHand, forgetScenesByHand, markImportantByHand, markMeetingByHand, addFirstMeetingByHand } from './cognition.js';
import { canDeleteScene, partsInWords, sceneDeleteParts, forgetParts, forgetInWords } from './cognition-scene-delete-core.js';
import { readSceneFor } from './cognition-scene-join.js';
import { JOIN_STATES, sidesFor } from './cognition-scene-join-core.js';
import { MEMORY_KINDS, findRelationship, isPlayerId } from './cognition-store-core.js';
import { kindLabel } from './cognition-sort-core.js';
import { LOOP_KIND_LIST, LOOP_END_WORDS, isStaleLoop, loopLabel } from './cognition-loops-core.js';
import { METHOD_WORDS, rememberedBy } from './cognition-view-core.js';
import { matchPeople } from './cognition-pick-core.js';
import { initials } from './cognition-kin-layout-core.js';
import { namesOf, personName, shortNames } from './cognition-group-core.js';
import { personPicker } from './ui-cognition-pick.js';
import { TIE_KINDS, orbitOf, orbitPlaces, warmthOf } from './cognition-orbit-core.js';
import { placeBox } from './ui-cognition-place.js';
import { LOOP_FIELDS } from './ui-cognition-loops.js';
import { button, buildForm, MEMORY_FIELDS, EVENT_FIELDS, SECRET_FIELDS, KNOWLEDGE_FIELDS, SIDE_FIELDS } from './ui-cognition-form.js';
import {
    ENTRY_KINDS, FILTERS, aboutWhom, arrange, byDay, findRecord, firstMeetings, heardIn, isImportant, isIn, isMeeting, layOut, listScenes, matchesQuery, narrow, onePerPair, ordersFor, sceneOfMessage, takenBy, tookPart,
} from './cognition-scenes-core.js';

/**
 * WorldKit Cognition: the Minds page of the Cognition screen (fork). The menu is the story: scenes and activities by day on the left, or
 * the people its entries are about, and on the right what happened and what each person took from it. Whose eyes it is seen through is
 * picked on the page itself, by the faces of who was there (design B, Jessica, Dec 31), and a bar over the entries says it in words. The rules
 * are in cognition-scenes-core.js.
 *
 * What is picked, typed, folded and open is kept here and not in the page, so a redraw (a reply was read) leaves the reader where they
 * were. On a phone the list and what is picked in it are two pages.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const icon = (name) => { const i = el('i', `fa-solid ${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
/** A plain button of this page. `focus` names it, so the focus can come back to it after a redraw. */
function press(className, focus, onClick) {
    const b = el('button', className);
    b.type = 'button';
    b.dataset.focus = focus;
    b.addEventListener('click', onClick);
    return b;
}

const fresh = (chatId) => ({
    chatId, by: 'activity', mind: '', scene: null, about: null, page: false,
    query: '', kind: '', order: 'new', filters: {}, filtering: false,
    days: {}, folds: {}, more: {}, open: new Set(), picking: false, find: '', adding: false,
    // Adding someone to a scene: { scene, id, how, part, from, side }; writing: the scene whose side the mind writes; reading: scene|who.
    joining: null, writing: '', reading: new Set(),
    // meeting: the "Add how they first met" form that is open, as 'meet <holder> <who>'.
    meeting: '',
    // The orbit on a person's page: the kind of tie picked ('' for all), and what is typed in its find box.
    orbitKind: '', orbitFind: '',
    // The Scene actions menu is open; deleting: the scene's delete box is open.
    acts: false, deleting: false,
    // forgetting: '', or 'scene|<id>' / 'all|<id>': the box that clears this scene, or every scene, from that person's mind.
    forgetting: '',
    // adding: false, or { kind, who, scene }: the Add your own page.
});
let S = fresh('');
/** Where to go once the page is drawn: another part of WorldKit asked for it, maybe before the chat's entries are laid out. */
let wanted = null;

/** The state for the open chat; another chat starts anew. */
function state() {
    const chatId = String(getContext()?.chatId || '');
    if (S.chatId !== chatId) S = fresh(chatId);
    return S;
}

/** What the page shows, for the drawing to tell a new page from a redraw of the same one. */
export function mindsShown() {
    const s = state();
    // Each step of adding someone to a scene is a page of its own: a kept row would still offer the step before.
    const j = s.joining ? `joining ${s.joining.scene} ${s.joining.id} ${s.joining.how} ${s.joining.side}` : '';
    const add = s.adding ? `adding ${s.adding.kind} ${s.adding.who} ${s.adding.scene}` : '';
    return [s.by, s.mind, s.scene, s.about, s.page, s.picking, j, s.writing, s.meeting, s.acts, s.deleting, s.forgetting, add].join('|');
}

/** Whose mind is shown, or '' for everyone's. */
export const pickedMind = () => state().mind;

/**
 * Asks the Minds page for one place, shown the next time it is drawn.
 * @param {{ who?: string, about?: string, scene?: string, messageId?: number, kind?: string, id?: string }} target
 *   about: everything about that person, in everyone's minds. Else who: a character's ID ('' or left out: everyone's); then a scene's key, a message it was read from, or a record (its kind and ID)
 */
export function askForScene(target) { wanted = { ...target }; }

const ROWS_FIRST = 12;
const PEOPLE_FIRST = 10;

/* ---- people ------------------------------------------------------------------------------ */

const cardOf = (id) => (getSettings().characters || []).find(c => c.id === id) || null;

function pictureOf(id, roster) {
    if (roster.player?.id === id) {
        try { return getPlayerImageUrl() || getUserAvatar(resolvePersonaAvatarAndName().avatar) || ''; } catch { return ''; }
    }
    return cardOf(id)?.imageUrl || '';
}

/** Someone's portrait, or the letters of their name on their own colour. */
export function face(c, id, className = '') {
    const box = el('span', `snpc-cog-face ${className}`.trim());
    box.setAttribute('aria-hidden', 'true');
    const colour = cardOf(id)?.color;
    if (/^#[0-9a-f]{3,8}$/i.test(colour || '')) box.style.setProperty('--face', colour);
    box.append(el('span', '', id ? initials(c.roster.nameOf(id) || c.nameOf(id)) : '?'));
    const src = id ? pictureOf(id, c.roster) : '';
    if (src) {
        const img = el('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = src;
        img.addEventListener('error', () => img.remove());
        box.append(img);
    }
    return box;
}

/** Tells two people of one name apart: the group of the card, else another name it goes by. */
function groupOf(c, id) {
    if (isPlayerId(id)) return 'Your character';
    const card = cardOf(id);
    const group = card?.category || (card?.aliases || []).find(a => a?.pattern && !a.isRegex)?.pattern || '';
    // Two of one name have the group in their name already.
    return group && c.roster.nameOf(id).includes(`(${group})`) ? '' : group;
}

/** Helpers every part of the page draws with, made once per drawing. */
export function context(ctx) {
    const { store, roster } = ctx;
    const canon = roster.canon || ((id) => id);
    const plain = namesOf(roster, store);
    const nameOf = (id) => { const n = id ? personName(id, plain) : 'Nobody in particular'; return isPlayerId(id) && !n.endsWith('(you)') ? `${n} (you)` : n; };
    const laid = layOut(store, roster);
    const names = new Map();
    for (const e of laid.entries) for (const id of [e.who, ...e.about]) if (id) names.set(id, nameOf(id));
    const times = new Map();
    for (const n of names.values()) times.set(n, (times.get(n) || 0) + 1);
    const lastMessage = Math.max(0, (getContext()?.chat?.length || 1) - 1);
    const o = {
        store, canon, isPlayer: isPlayerId, isStale: (l) => isStaleLoop(l, lastMessage, cognitionSettings().loopsStaleAfter),
        remembered: (m) => rememberedBy(store, m, canon).length > 0,
    };
    return { ...ctx, canon, laid, nameOf, o, fullName: (id) => (times.get(nameOf(id)) > 1 && groupOf(ctx, id) ? `${nameOf(id)}, ${groupOf(ctx, id)}` : nameOf(id)) };
}

/* ---- one entry --------------------------------------------------------------------------- */

const AWARE_SHORT = { full: 'Knows all', partial: 'Knows part', suspicion: 'Suspects', rumor: 'Heard a rumour' };
const join = (...parts) => parts.flat().filter(Boolean).join(' · ');

/**
 * What is true, beside a belief. A cover story is an event of its own whose words are the lie: the truth is the secret it covers
 * (event.about). Nothing is said when there is nothing truer to say.
 */
function truthOf(c, ev, believed) {
    if (!ev) return '';
    const covered = ev.kind === 'claim' && typeof ev.about === 'string' ? c.store.events.find(x => x.id === ev.about) : null;
    const truth = covered?.summary || (ev.kind === 'claim' ? '' : ev.summary);
    return truth && truth.trim() !== String(believed).trim() ? `In truth: ${truth}` : ev.truth === 'false' ? 'Not true' : '';
}

/** The words of an entry in a list: { title, meta, badge, badgeClass, dim }. */
function wordsOf(c, e) {
    const { r, ev } = e;
    if (e.kind === 'memory') return { title: r.title || r.summary.slice(0, 60) || '(untitled)', meta: join(kindLabel(r.type), `importance ${r.importance}`, r.emotions.slice(0, 3).join(', ')), badge: r.pinned ? 'pinned' : '' };
    if (e.kind === 'knowledge') {
        return {
            title: r.believed_version || ev.summary || '(no words)',
            meta: join(r.believed_version ? truthOf(c, ev, r.believed_version) : '', AWARE_SHORT[r.awareness] || r.awareness, `${METHOD_WORDS[r.method] || r.method}${r.source_char ? `, from ${c.nameOf(c.canon(r.source_char))}` : ''}`),
            badge: r.believed_version ? 'believes' : ev.secret ? 'secret' : ev.truth !== 'true' ? (ev.truth === 'false' ? 'not true' : 'unsure') : '', badgeClass: ev.secret ? 'is-secret' : ev.truth !== 'true' ? 'is-untrue' : '',
        };
    }
    if (e.kind === 'relationship') {
        const mine = !c.mind || e.who === c.mind;
        return { title: mine ? `${c.fullName(e.to)}: ${r.status || 'no status yet'}` : `${c.fullName(e.who)} sees ${c.nameOf(c.mind)} as: ${r.status || 'no status yet'}`, meta: r.stance_tags.join(', '), badge: r.rules?.notMutual ? 'Not mutual' : '', badgeClass: 'is-notmutual' };
    }
    if (e.kind === 'moment') return { title: r.text, meta: join(`${c.nameOf(e.who)} toward ${c.nameOf(e.to)}`, r.stance_tags.join(', ')) };
    if (e.kind === 'secret') return { title: ev.summary || '(no words)', meta: join(`kept by ${shortNames(ev.secret.owners.map(id => c.nameOf(c.canon(id))))}`), badge: 'secret', badgeClass: 'is-secret' };
    const open = r.status === 'open';
    const stale = open && c.o.isStale(r);
    return {
        title: r.text || '(no words)', meta: join(r.owes ? `by ${c.nameOf(c.canon(r.owes))}` : '', r.to ? `to ${c.nameOf(c.canon(r.to))}` : '', r.due ? `due ${r.due}` : '', r.pinned ? 'pinned' : ''),
        badge: !open ? LOOP_END_WORDS[r.status] : stale ? 'maybe stale' : loopLabel(r.kind), badgeClass: !open ? `is-end-${r.status}` : stale ? 'is-stale' : `is-loop-${r.kind}`, dim: !open,
    };
}

/** What a search looks in: an entry, or something that happened. */
function textOf(c, x) {
    const e = x.kind && 'r' in x ? x : null;
    const ev = e ? e.ev : x;
    const of = ev ? [ev.summary, ev.narrative, ev.place, ev.date, (ev.quotes || []).map(q => q.text), (ev.participants || []).map(id => c.nameOf(c.canon(id)))] : [];
    if (!e) return of.flat().join(' ');
    const { r } = e;
    const w = wordsOf(c, e);
    return [w.title, w.meta, c.nameOf(e.who), e.about.map(c.nameOf), r.summary, r.narrative, r.place, r.date, r.emotions, r.triggers, (Array.isArray(r.quotes) ? r.quotes : []).map(q => q.text), r.quote, typeof r.about === 'string' ? r.about : '', r.why, r.explanation, of].flat(2).filter(Boolean).join(' ');
}

/** One line of a list that opens into its card. Only an open one has its card made. */
export function line(c, key, words, makeCard) {
    const s = S;
    const box = el('div', `snpc-cog-entry${words.dim ? ' is-dim' : ''}`);
    const open = s.open.has(key);
    const b = press('snpc-cog-entry-head', `entry ${key}`, () => {
        if (s.open.has(key)) s.open.delete(key); else s.open.add(key);
        // What is being read stays, whatever scene comes in as the newest.
        if (s.by === 'activity' && s.scene === null) s.scene = c.scene ?? null;
        c.redraw();
    });
    b.setAttribute('aria-expanded', String(open));
    const top = el('span', 'snpc-cog-entry-top');
    top.append(el('span', 'snpc-cog-entry-title', words.title));
    if (words.badge) top.append(el('span', `snpc-cog-badge ${words.badgeClass || ''}`.trim(), words.badge));
    b.append(top);
    if (words.meta) b.append(el('span', 'snpc-cog-entry-meta', words.meta));
    box.append(b);
    if (open) {
        try { box.append(makeCard()); } catch (err) {
            console.error('[Worldkit] Cognition entry failed', err);
            box.append(el('p', 'notes', 'This entry could not be drawn.'));
        }
    }
    return box;
}

/** withName: say whose it is, where a list holds several people's. */
function entryLine(c, e, withName = false) {
    const words = wordsOf(c, e);
    if (withName && e.kind !== 'moment') words.meta = join(c.fullName(e.who), words.meta);
    return line(c, e.key, words, () => c.cards.entry(e, c.mind && isIn(e, c.mind) && e.kind === 'relationship' ? c.mind : e.who));
}
const eventLine = (c, ev, meta = '') => line(c, `event:${ev.id}`, {
    title: ev.summary || '(no words)', meta, badge: ev.secret ? 'secret' : ev.truth !== 'true' ? (ev.truth === 'false' ? 'not true' : 'unsure') : '', badgeClass: ev.secret ? 'is-secret' : 'is-untrue',
}, () => c.cards.event(ev));

/** The first of a long list, and a button for the rest. An open entry is never left behind the button. */
export function firstOf(c, key, list, most, draw, words = 'more') {
    const s = S;
    if (s.more[key] || list.length <= most + 2) return list.map(draw);
    const b = press('snpc-cog-more-btn', `more ${key}`, () => { s.more[key] = true; c.redraw(); });
    b.textContent = `Show ${list.length - most} ${words}`;
    return [...list.slice(0, most).map(draw), b];
}

/** A heading that folds. open: how it starts. */
function foldHead(c, key, open, parts, count, label = '') {
    const s = S;
    const b = press('snpc-cog-fold', `fold ${key}`, () => { s.folds[key] = !open; c.redraw(); });
    b.setAttribute('aria-expanded', String(open));
    if (label) b.setAttribute('aria-label', label);
    b.append(...parts, el('span', 'snpc-cog-fold-count', String(count)), icon(open ? 'fa-chevron-down' : 'fa-chevron-right'));
    return b;
}
function twoLines(title, small) {
    const t = el('span', 'snpc-cog-two-lines');
    t.append(el('b', '', title));
    if (small) t.append(el('small', '', small));
    return t;
}

/** A box whose rows a redraw matches one by one. */
function rowsBox(className, children) {
    const box = el('div', className);
    box.setAttribute('data-morph', '');
    box.append(...children.filter(Boolean));
    return box;
}

/** Entries of one person under the names of their kinds. */
function byKind(c, key, entries) {
    return Object.entries(ENTRY_KINDS).flatMap(([kind, words]) => {
        const list = entries.filter(e => e.kind === kind);
        if (!list.length) return [];
        return [el('h5', 'snpc-cog-kind', words), ...firstOf(c, `${key} ${kind}`, list, ROWS_FIRST, e => entryLine(c, e))];
    });
}

/* ---- whose eyes -------------------------------------------------------------------------- */

/*
 * Design B (Jessica, Dec 31): the scene is the hub. Whose mind is shown is picked by the faces of who was there, on the scene itself, and a
 * bar over the entries says in words whose eyes they are seen through. There is no Change page and no Add menu any more.
 */

/** The bar over the entries: whose eyes, in words. `lead` stands over the name, `small` under it. */
function lensBar(c, lead, small) {
    const s = S;
    const bar = el('div', 'snpc-cog-who snpc-cog-lens');
    if (s.mind) bar.append(face(c, s.mind, 'is-large'));
    else {
        const crowd = el('span', 'snpc-cog-face is-large');
        crowd.setAttribute('aria-hidden', 'true');
        crowd.append(icon('fa-users'));
        bar.append(crowd);
    }
    const words = el('div', 'snpc-cog-who-words');
    words.append(el('small', '', lead), el('h4', '', s.mind ? c.nameOf(s.mind) : s.by === 'activity' ? 'Everyone there' : 'Everyone'));
    if (small) words.append(el('small', '', small));
    bar.append(words);
    return bar;
}

/** The people of the scene that is shown, or of the newest, most to tell first; the player last. */
function peopleHere(c) {
    const scene = sceneShown(c);
    if (!scene) return [];
    const ids = [...takenBy(scene.entries).map(x => x.id), ...scene.events.flatMap(e => e.participants.map(c.canon))].filter(Boolean);
    return [...new Set(ids)].sort((a, b) => Number(isPlayerId(a)) - Number(isPlayerId(b)));
}
const newest = (c) => [...c.laid.scenes.values()].filter(x => x.key).sort((a, b) => b.at - a.at)[0] || null;
/** The scene the picker is for: the one shown, else the newest. */
const sceneShown = (c) => c.laid.scenes.get(c.scene) || newest(c);
/** When and from which messages a scene was read, in a line. */
function sceneWhen(scene) {
    const read = scene.from === null ? '' : scene.from === scene.until ? `message ${scene.from}` : `messages ${scene.from} to ${scene.until}`;
    return join(scene.activity ? 'Activity' : '', scene.day, read);
}

/** Looks through someone's eyes ('' for everyone's). The scene and page stay where they are: only what is shown of them changes. */
function choose(c, id) {
    const s = S;
    Object.assign(s, { mind: id, picking: false, find: '', adding: false, joining: null });
    if (s.about === id && s.by === 'activity') s.about = null;
    c.redraw();
}

/** How many entries each person holds in the whole chat. */
function countsOf(c) {
    const count = new Map();
    for (const e of c.laid.entries) if (e.who) count.set(e.who, (count.get(e.who) || 0) + 1);
    return count;
}

/** One face to press. */
function tile(c, id, count, under = groupOf(c, id)) {
    const b = press(`snpc-cog-tile${S.mind === id ? ' is-on' : ''}`, `mind ${id}`, () => choose(c, id));
    b.setAttribute('aria-pressed', String(S.mind === id));
    const words = el('span', 'snpc-cog-tile-words');
    words.append(el('b', '', c.nameOf(id)));
    if (under) words.append(el('small', '', under));
    b.append(face(c, id), words);
    if (count) b.append(el('span', 'snpc-cog-tile-count', String(count)));
    return b;
}

/** The Everyone tile: no one person's eyes. */
function everyoneTile(c, under) {
    const b = press(`snpc-cog-tile is-all${S.mind ? '' : ' is-on'}`, 'mind ', () => choose(c, ''));
    b.setAttribute('aria-pressed', String(!S.mind));
    const crowd = el('span', 'snpc-cog-face');
    crowd.setAttribute('aria-hidden', 'true');
    crowd.append(icon('fa-users'));
    const words = el('span', 'snpc-cog-tile-words');
    words.append(el('b', '', 'Everyone'), el('small', '', under));
    b.append(crowd, words);
    return b;
}

/** "Who was here": a face for each person of the scene, the +, and someone who was not there. */
function whoStrip(c, scene) {
    const s = S;
    const count = countsOf(c);
    // Matched part by part on a redraw (rowsBox): kept whole, a search typed in it stood still while the caret was in its box.
    const box = rowsBox('snpc-cog-panel snpc-cog-here', []);
    const head = el('div', 'snpc-cog-here-head');
    head.append(el('b', 'snpc-cog-panel-title', 'Who was here'), el('small', 'notes', 'Press a face to see this scene through their eyes. Nothing in the story changes.'));
    box.append(head);
    const here = peopleHere(c).slice(0, 12);
    const inScene = (id) => scene.events.some(e => tookPart(e, id, c.canon));
    const tiles = [everyoneTile(c, 'All their sides'), ...here.map(id => tile(c, id, count.get(id), isPlayerId(id) ? 'Your character' : inScene(id) ? 'Took part' : groupOf(c, id)))];
    if (scene.key) tiles.push(addTile(c, scene));
    const other = press(`snpc-cog-tile is-other${s.picking ? ' is-on' : ''}`, 'someone else', () => { Object.assign(s, { picking: !s.picking, find: '', joining: null }); c.redraw(); });
    other.setAttribute('aria-expanded', String(s.picking));
    const q = el('span', 'snpc-cog-face');
    q.setAttribute('aria-hidden', 'true');
    q.append(icon('fa-magnifying-glass'));
    const words = el('span', 'snpc-cog-tile-words');
    words.append(el('b', '', 'Someone else'), el('small', '', 'who wasn\'t here'));
    other.append(q, words);
    tiles.push(other);
    box.append(rowsBox('snpc-cog-wall', tiles));
    if (s.joining && s.joining.scene === scene.key) box.append(joinForm(c, scene));
    else if (s.picking) box.append(otherPicker(c, here));
    return box;
}

/** Someone who was not in the scene, found by name: whose eyes to see it through. */
function otherPicker(c, here) {
    const s = S;
    const count = countsOf(c);
    const box = rowsBox('snpc-cog-picker-page', []);
    const head = el('div', 'snpc-cog-picker-head');
    const input = el('input', 'text_pole');
    input.type = 'search';
    input.placeholder = 'See it through someone else\'s eyes: a name or a group';
    input.setAttribute('aria-label', 'Find someone');
    input.dataset.focus = 'find';
    input.value = s.find;
    input.addEventListener('input', () => { s.find = input.value; c.later(); });
    head.append(input);
    box.append(head);
    const row = (id, via = '') => {
        const b = press(`snpc-cog-person${s.mind === id ? ' is-on' : ''}`, `mind ${id}`, () => choose(c, id));
        b.append(face(c, id), twoLines(c.nameOf(id), join(groupOf(c, id), via ? `also called ${via}` : '')), el('span', 'snpc-cog-fold-count', String(count.get(id) || 0)));
        return b;
    };
    const q = s.find.trim();
    if (q) {
        const found = matchPeople(c.roster.people, q, { first: [...count.keys()], limit: 40 });
        const ids = new Map(found.map(p => [p.id, p.via]));
        for (const p of c.roster.people) if (!ids.has(p.id) && ids.size < 80 && matchesQuery(groupOf(c, p.id), q)) ids.set(p.id, '');
        // Someone whose card is gone still has a mind in this chat.
        for (const id of count.keys()) if (!ids.has(id) && matchesQuery(c.nameOf(id), q)) ids.set(id, '');
        box.append(ids.size ? rowsBox('snpc-cog-people-rows', [...ids].map(([id, via]) => row(id, via))) : el('p', 'notes', 'Nobody by that name or in that group.'));
        return box;
    }
    const much = [...count].filter(([id, n]) => n >= 15 && !here.includes(id)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);
    const cast = [c.roster.player?.id, ...castCharacters().map(x => c.canon(x.id))].filter(Boolean);
    const rest = [...new Set([...count.keys(), ...cast])].filter(id => !here.includes(id) && !much.includes(id)).sort((a, b) => c.nameOf(a).localeCompare(c.nameOf(b)));
    if (much.length) box.append(el('h5', 'snpc-cog-sub-title', 'Others who remember a lot'), rowsBox('snpc-cog-wall', much.map(id => tile(c, id, count.get(id)))));
    if (rest.length) box.append(el('h5', 'snpc-cog-sub-title', 'Everyone else, A to Z'), rowsBox('snpc-cog-people-rows', firstOf(c, 'people', rest, 24, id => row(id), 'more people')));
    box.append(el('p', 'notes', 'Someone with nothing kept yet can be found by name.'));
    return box;
}

/* ---- adding someone to a scene ----------------------------------------------------------- */

/** The + among the faces of "Who was here". */
function addTile(c, scene) {
    const s = S;
    const b = press(`snpc-cog-tile is-add${s.joining ? ' is-on' : ''}`, 'join scene', () => {
        if (s.joining) { s.joining = null; c.redraw(); return; }
        const sides = sidesFor('', scene);
        s.picking = false;
        s.joining = { scene: scene.key, id: '', how: 'took_part', part: '', from: '', side: sides.some(x => x.id === 'read') ? 'read' : 'write' };
        c.redraw();
        setTimeout(() => c.view?.querySelector?.('.snpc-cog-join input.text_pole')?.focus?.({ preventScroll: true }), 0);
    });
    b.setAttribute('aria-label', `Add someone to ${scene.name}`);
    b.setAttribute('aria-expanded', String(Boolean(s.joining)));
    b.title = `Add someone to ${scene.name}, and their side of it`;
    const plus = el('span', 'snpc-cog-face');
    plus.setAttribute('aria-hidden', 'true');
    plus.append(icon('fa-plus'));
    const words = el('span', 'snpc-cog-tile-words');
    words.append(el('b', '', 'Add someone'), el('small', '', 'who was here'));
    b.append(plus, words);
    return b;
}

/** A row of choices, one pressed. */
function choices(c, focus, list, value, onPick) {
    const row = el('div', 'snpc-cog-choices');
    row.setAttribute('role', 'group');
    for (const x of list) {
        const b = press(`snpc-cog-choice${x.id === value ? ' is-on' : ''}`, `${focus} ${x.id}`, () => { onPick(x.id); c.redraw(); });
        b.setAttribute('aria-pressed', String(x.id === value));
        b.textContent = x.label;
        row.append(b);
    }
    return row;
}

/** Who to add to a scene, how they were there, and how their side of it is made: one form (concept A). */
function joinForm(c, scene) {
    const s = S;
    const j = s.joining;
    const box = el('div', 'snpc-cog-panel snpc-cog-join');
    const here = new Set(peopleHere(c));
    const cancel = () => { s.joining = null; c.redraw(); };
    const head = el('div', 'snpc-cog-join-head');
    head.append(el('b', 'snpc-cog-panel-title', `Add someone to ${scene.name}`));
    box.append(head);
    if (!j.id) {
        // Cancel stands beside the title: under the name box, the list of names that opens on it covered it, and a press there picked someone.
        const no = button('Cancel', cancel);
        no.dataset.focus = 'join cancel';
        head.append(no);
        box.append(personPicker({ ...c.people, people: (c.people?.people || []).filter(p => !here.has(c.canon(p.id))) }, '', {
            placeholder: 'Who else was here? Type a name…', onChange: (id) => { if (id) { j.id = c.canon(id); c.redraw(); } },
        }));
        box.append(el('p', 'notes', 'Someone already in this scene is not offered.'));
        return box;
    }
    const name = c.nameOf(j.id);
    const who = el('div', 'snpc-cog-join-who');
    const other = button('Someone else', () => { j.id = ''; c.redraw(); });
    other.dataset.focus = 'join other';
    who.append(face(c, j.id), twoLines(name, groupOf(c, j.id)), other);
    box.append(who);
    if (scene.events.length) {
        box.append(el('span', 'snpc-cog-field-label', `How was ${name} part of it?`), choices(c, 'join how', JOIN_STATES, j.how, (v) => { j.how = v; }));
        if (j.how === 'saw_part') {
            const part = el('input', 'text_pole');
            part.placeholder = 'Which part they saw or heard';
            part.setAttribute('aria-label', 'Which part they saw or heard');
            part.dataset.focus = 'join part';
            part.value = j.part;
            part.addEventListener('input', () => { j.part = part.value; });
            box.append(part);
        }
        if (j.how === 'told') {
            const from = el('select', 'text_pole');
            from.setAttribute('aria-label', 'Who told them');
            from.dataset.focus = 'join from';
            from.append(new Option('Told by nobody in particular', ''));
            for (const id of here) if (id && id !== j.id) from.append(new Option(`Told by ${c.nameOf(id)}`, id));
            from.value = j.from;
            from.addEventListener('change', () => { j.from = from.value; });
            box.append(from);
        }
    } else box.append(el('p', 'notes', 'Nothing was noted as an event in this scene, so there is only their side of it to add.'));
    const sides = sidesFor(j.id, scene);
    if (sides.length) {
        if (!sides.some(x => x.id === j.side)) j.side = sides[0].id;
        box.append(el('span', 'snpc-cog-field-label', `${name}'s side of it`), choices(c, 'join side', sides, j.side, (v) => { j.side = v; }));
        if (j.side === 'read' || j.side === 'both') box.append(el('p', 'notes', `Cognition reads ${scene.from === scene.until ? `message ${scene.from}` : `messages ${scene.from} to ${scene.until}`} for ${name} alone, on Cognition's connection, and keeps their memories and what they believe happened.`));
    } else if (isPlayerId(j.id)) box.append(el('p', 'notes', 'Your character keeps no memories here: what you know is the story itself.'));
    const acts = el('div', 'snpc-cog-formbar');
    const add = button(`Add ${name} to the scene`, () => joinNow(c, scene), { icon: 'fa-user-plus' });
    add.classList.add('is-main');
    add.dataset.focus = 'join add';
    const no = button('Cancel', cancel);
    no.dataset.focus = 'join cancel';
    acts.append(add, no);
    box.append(acts);
    return box;
}

function joinNow(c, scene) {
    const s = S;
    const j = { ...s.joining };
    if (!j.id || (!scene.events.length && !sidesFor(j.id, scene).length)) return;
    if (scene.events.length) addToSceneByHand(scene.events.map(e => e.id), { id: j.id, state: j.how, part: j.part.trim(), from: j.from });
    const side = sidesFor(j.id, scene).some(x => x.id === j.side) ? j.side : 'none';
    Object.assign(s, { joining: null, picking: false, find: '', adding: false, mind: j.id, by: 'activity', scene: scene.key, page: true, writing: side === 'write' || side === 'both' ? scene.key : '' });
    if (side === 'read' || side === 'both') readFor(c, scene, j);
    c.redraw();
    toTop(c);
}

/** Cognition reads the scene for one person; the page says so until it is done. */
function readFor(c, scene, j) {
    const s = S;
    const key = `${scene.key}|${j.id}`;
    const name = c.nameOf(j.id);
    s.reading.add(key);
    readSceneFor(j.id, scene, { how: j.how, part: j.part.trim(), from: j.from }).then((out) => {
        const n = out?.memories?.length || 0;
        const b = out?.beliefs || 0;
        toastr.success(n || b ? `Kept ${n} ${n === 1 ? 'memory' : 'memories'}${b ? ` and ${b} ${b === 1 ? 'belief' : 'beliefs'}` : ''} for ${name} from ${scene.name}.` : `${name} took nothing more from ${scene.name}.`, PRODUCT);
    }).catch((err) => {
        console.warn('[Worldkit] Cognition: reading a scene for one person failed', err);
        toastr.warning(`Cognition could not read ${scene.name} for ${name}: ${err?.message || err}.`, PRODUCT);
    }).finally(() => { s.reading.delete(key); if (S === s) c.redraw(); });
}
const PRODUCT = 'WorldKit';

/** The mind's own side of the scene, written by hand: a memory, with the scene's place and day. */
function sideForm(c) {
    const s = S;
    const scene = c.laid.scenes.get(s.writing);
    if (!scene || !s.mind) return null;
    const who = s.mind;
    const host = el('div', 'snpc-cog-panel snpc-cog-editing snpc-cog-side');
    host.append(el('b', 'snpc-cog-panel-title', `Write ${c.nameOf(who)}'s side of ${scene.name}`));
    const place = scene.events.find(e => e.place)?.place || scene.entries.find(e => e.r.place)?.r.place || '';
    const done = () => { s.writing = ''; c.redraw(); };
    host.append(buildForm(MEMORY_FIELDS, { type: 'experience', importance: 50, place, date: scene.day }, {
        people: c.people, saveLabel: 'Add', onCancel: done,
        onSave: (data) => {
            const rec = addByHand('memory', { ...data, holder: who, event_id: scene.events.length === 1 ? scene.events[0].id : '' });
            const at = rec && findRecord(layOut(cognitionStore(), c.roster), 'memory', rec.id, who);
            if (at) { s.scene = at.scene; s.open.add(at.entry); }
            s.writing = '';
        },
    }));
    return host;
}

/* ---- adding by hand ---------------------------------------------------------------------- */

/** Puts what was just added in view: its scene, in that person's mind, with the entry open. */
function landedAt(c, who) {
    const s = S;
    return (kind, rec) => {
        // The store of now: a change puts a new copy in place of the one this page was drawn from.
        const at = rec && findRecord(layOut(cognitionStore(), c.roster), kind, rec.id, who);
        s.adding = false;
        if (!at) { c.redraw(); return; }
        s.by = 'activity'; s.scene = at.scene; s.page = true; s.open.add(at.entry);
        if (s.mind !== who) s.mind = who;
        if (s.kind && s.kind !== kind) s.kind = '';
        s.filters = {}; s.query = '';
    };
}

/**
 * The form that writes one kind of entry into someone's mind. here: the place and day it goes under ({} for no scene); sceneKey: the
 * scene whose events come first where something known is picked; cancel: after the form is taken away.
 */
function addForm(c, kind, who, { here = {}, sceneKey = null, landed, cancel }) {
    const { store, people } = c;
    const name = c.nameOf(who);
    const host = el('div', 'snpc-cog-editing');
    // An open form is kept through a redraw, so it goes first.
    const close = () => { host.remove(); cancel(); };
    const form = (fields, values, onSave) => { host.append(buildForm(fields, values, { people, saveLabel: 'Add', onSave, onCancel: close })); return host; };
    if (kind === 'memory') return form(MEMORY_FIELDS, { type: 'experience', importance: 50, ...here }, (data) => landed('memory', addByHand('memory', { ...data, holder: who })));
    if (kind === 'knowledge') return knowledgeForm(c, who, { host, here, sceneKey, landed, close });
    if (kind === 'secret') {
        return form(SECRET_FIELDS, { kind: 'event', truth: 'true', owners: [who], participants: [who], ...here }, (data) => landed('secret', addSecretByHand(data, who)));
    }
    if (kind === 'loop') {
        return form(LOOP_FIELDS, { kind: 'promise', owes: who }, (data) => {
            if (!data.text) throw new Error('Write what is left open first.');
            landed('loop', addByHand('loop', { ...data, aware: [...data.aware, who] }));
        });
    }
    // How they see someone: who first, then their side of it.
    host.append(el('b', '', `How ${name} sees…`), personPicker({ ...people, people: people.people.filter(p => c.canon(p.id) !== who) }, '', {
        placeholder: 'Type a name…', onChange: (id) => {
            if (!id) return;
            const to = c.canon(id);
            const rel = findRelationship(store, who, to);
            host.replaceChildren(el('b', '', `How ${name} sees ${c.nameOf(to)}`), buildForm(SIDE_FIELDS, rel ? { ...rel, warmth: warmthOf(rel).value } : {}, {
                people, saveLabel: rel ? 'Save' : 'Add', onCancel: close,
                onSave: ({ moment, ...side }) => { setRelationshipByHand(who, to, side, { asMoment: moment }); landed('relationship', findRelationship(cognitionStore(), who, to)); },
            }));
        },
    }), button('Cancel', close));
    return host;
}

/** What can be written into the shown mind by hand, under its entries; each opens its form in its place. */
function writeRow(c) {
    const s = S;
    const who = s.mind;
    const name = c.nameOf(who);
    const scene = c.laid.scenes.get(c.scene);
    // What is written down while a scene is open belongs to it, unless the form says otherwise.
    const here = hereOf(scene);
    const box = el('div', 'snpc-cog-panel snpc-cog-add snpc-cog-write');
    const open = (kind) => {
        s.adding = false;
        const node = addForm(c, kind, who, { here, sceneKey: c.scene, landed: landedAt(c, who), cancel: () => c.redraw() });
        box.replaceWith(node);
        node.querySelector('input, textarea, select')?.focus?.({ preventScroll: true });
    };
    const row = (words, iconName, run, title = '', danger = false) => { const b = button(words, run, { icon: iconName, title, danger }); box.append(b); };
    const player = isPlayerId(who);
    box.append(el('b', 'snpc-cog-panel-title', scene?.key ? `Write into ${name}'s mind for ${scene.name}` : `Write into ${name}'s mind`));
    for (const [kind, words, iconName] of ADD_KINDS) if (!(player && NOT_FOR_PLAYER.has(kind))) row(words, iconName, () => open(kind));
    box.append(el('b', 'snpc-cog-panel-title', `All of ${name}`));
    row(`Save ${name}'s mind as a file`, 'fa-file-export', () => { s.adding = false; c.redraw(); c.savePerson(who); }, `Save what ${name} remembers, knows and feels as a file`);
    if (!player) row(`Forget ${name} in this chat`, 'fa-eraser', () => c.forgetPerson(who), `Takes ${name} out of this chat's Cognition. It asks first.`, true);
    return box;
}

/** Something someone knows: of what is kept already, the open scene's first, or something new. */
function knowledgeForm(c, who, { host, here, sceneKey, landed, close }) {
    const { store, people } = c;
    const pickEv = el('select', 'text_pole');
    pickEv.append(new Option('Something new (write it below)', ''));
    const inScene = new Set((c.laid.scenes.get(sceneKey)?.events || []).map(e => e.id));
    const all = [...store.events].sort((a, b) => Number(inScene.has(b.id)) - Number(inScene.has(a.id)) || b.story_order - a.story_order);
    for (const e of all) pickEv.append(new Option(e.summary.slice(0, 90) || e.id, e.id));
    const slot = el('div');
    const draw = () => slot.replaceChildren(buildForm(pickEv.value ? KNOWLEDGE_FIELDS : [...EVENT_FIELDS, ...KNOWLEDGE_FIELDS], { kind: 'event', truth: 'true', awareness: 'full', method: 'witness', confidence: 80, ...here }, {
        people, saveLabel: 'Add', onCancel: close,
        onSave: (data) => {
            const id = pickEv.value || addByHand('event', {
                summary: data.summary, kind: data.kind, truth: data.truth, by: data.by, narrative: data.narrative, quotes: data.quotes, participants: data.participants, place: data.place, date: data.date,
            })?.id;
            if (!id) return;
            landed('knowledge', addByHand('knowledge', {
                holder: who, event_id: id, awareness: data.awareness, method: data.method, source_char: data.source_char, believed_version: data.believed_version, confidence: data.confidence, explanation: data.explanation,
            }));
        },
    }));
    pickEv.addEventListener('change', draw);
    const label = el('label', 'snpc-cog-field');
    label.append(el('span', 'snpc-cog-field-label', 'About'), pickEv);
    host.append(label, slot);
    draw();
    return host;
}

/* ---- adding your own, from the top of the list (Jessica, Dec 31) ------------------------------------------------- */

const ADD_KINDS = [
    ['memory', 'A memory', 'fa-brain', 'Something they remember'],
    ['knowledge', 'Something they know', 'fa-book-open', 'A fact, a rumour, or a lie they believe'],
    ['secret', 'A secret', 'fa-user-secret', 'Something they keep from others'],
    ['relationship', 'How they see someone', 'fa-people-arrows', 'Their side of a relationship'],
    ['loop', 'Unfinished business', 'fa-hourglass-half', 'A promise, a debt, a plan left open'],
];
/** Your own character keeps no memories or knowledge of their own here. */
const NOT_FOR_PLAYER = new Set(['memory', 'knowledge']);
/** What goes under a scene: the place and day its entries carry. */
function hereOf(scene) {
    return scene?.key && !scene.activity ? { place: scene.events.find(e => e.place)?.place || scene.entries.find(e => e.r.place)?.r.place || '', date: scene.day } : {};
}

/** "Add your own": what it is, whose mind, which scene, then the form. */
function addPage(c) {
    const s = S;
    const a = s.adding;
    const close = () => { s.adding = false; c.redraw(); };
    const out = [];
    const top = el('div', 'snpc-cog-page-top');
    top.append(pageHead('Add your own', 'Write something into someone\'s mind yourself. It is kept as yours, and the story reads it like anything else.'));
    const cancel = button('Cancel', close, { icon: 'fa-xmark' });
    cancel.dataset.focus = 'add cancel';
    top.append(cancel);
    out.push(top);
    // 1. What it is.
    const what = rowsBox('snpc-cog-panel snpc-cog-add-step', [el('b', 'snpc-cog-panel-title', '1. What is it?')]);
    const kinds = rowsBox('snpc-cog-add-kinds', ADD_KINDS.map(([id, words, iconName, small]) => {
        const b = press(`snpc-cog-add-kind${a.kind === id ? ' is-on' : ''}`, `add kind ${id}`, () => { a.kind = id; if (NOT_FOR_PLAYER.has(id) && isPlayerId(a.who)) a.who = ''; c.redraw(); });
        b.setAttribute('aria-pressed', String(a.kind === id));
        b.append(icon(iconName), twoLines(words, small));
        return b;
    }));
    what.append(kinds);
    out.push(what);
    if (!a.kind) return out;
    // 2. Whose mind: found by name, since a cast can be hundreds (Jessica, Dec 31); once picked, one line with Change.
    const title = a.kind === 'secret' ? '2. Who keeps it?' : a.kind === 'loop' ? '2. Who owes it, or left it open?' : '2. Whose mind?';
    const who = rowsBox('snpc-cog-panel snpc-cog-add-step snpc-cog-add-who', [el('b', 'snpc-cog-panel-title', title)]);
    const count = countsOf(c);
    const allowed = (id) => !(NOT_FOR_PLAYER.has(a.kind) && isPlayerId(id));
    const row = (id, via = '') => {
        const b = press(`snpc-cog-person${a.who === id ? ' is-on' : ''}`, `add who ${id}`, () => { a.who = id; a.find = ''; c.redraw(); });
        b.setAttribute('aria-pressed', String(a.who === id));
        b.append(face(c, id), twoLines(c.nameOf(id), join(isPlayerId(id) ? 'Your character' : groupOf(c, id), via ? `also called ${via}` : '')));
        if (count.get(id)) b.append(el('span', 'snpc-cog-fold-count', String(count.get(id))));
        return b;
    };
    if (a.who) {
        const change = button('Change', () => { a.who = ''; a.find = ''; c.redraw(); }, { icon: 'fa-pen' });
        change.dataset.focus = 'add who change';
        who.append(rowsBox('snpc-cog-add-picked', [row(a.who), change]));
    } else {
        const input = el('input', 'text_pole');
        input.type = 'search';
        input.placeholder = 'Search by name, another name or a group';
        input.setAttribute('aria-label', 'Search for someone');
        input.dataset.focus = 'add find';
        input.value = a.find || '';
        input.addEventListener('input', () => { a.find = input.value; c.later(); });
        who.append(input);
        const q = (a.find || '').trim();
        let list;
        if (q) {
            const found = matchPeople(c.roster.people, q, { first: [...count.keys()], limit: 40 });
            const ids = new Map(found.map(p => [c.canon(p.id), p.via]));
            for (const p of c.roster.people) if (!ids.has(c.canon(p.id)) && ids.size < 60 && matchesQuery(groupOf(c, p.id), q)) ids.set(c.canon(p.id), '');
            for (const id of count.keys()) if (!ids.has(id) && matchesQuery(c.nameOf(id), q)) ids.set(id, '');
            const rows = [...ids].filter(([id]) => allowed(id));
            list = rows.length ? rows.map(([id, via]) => row(id, via)) : [el('p', 'notes', 'Nobody by that name or in that group.')];
        } else {
            const first = [...new Set([...peopleHere(c), ...[...count].sort((x, y) => y[1] - x[1]).map(x => x[0])])].filter(allowed).slice(0, 8);
            list = [el('small', 'notes', first.length ? 'Who remembers most, or type to find anyone:' : 'Type a name to find someone.'), ...first.map(id => row(id))];
        }
        who.append(rowsBox('snpc-cog-people-rows', list));
    }
    out.push(who);
    if (!a.who) return out;
    // 3. Which scene, for what has a place and a day.
    const placed = ['memory', 'knowledge', 'secret'].includes(a.kind);
    let scene = null;
    if (placed) {
        const step = rowsBox('snpc-cog-panel snpc-cog-add-step', [el('b', 'snpc-cog-panel-title', '3. Which scene?')]);
        const pick = el('select', 'text_pole');
        pick.setAttribute('aria-label', 'Which scene');
        pick.dataset.focus = 'add scene';
        pick.append(new Option('No scene (what they always knew, or from before the story)', ''));
        const list = [...c.laid.scenes.values()].filter(x => x.key && !x.activity).sort((x, y) => y.at - x.at);
        for (const x of list) pick.append(new Option(join(x.name, x.day), x.key));
        pick.value = list.some(x => x.key === a.scene) ? a.scene : '';
        pick.addEventListener('change', () => { a.scene = pick.value; c.redraw(); });
        step.append(pick, el('small', 'notes', 'It is put in the scene whose place and day it has. You can change both in the form.'));
        out.push(step);
        scene = c.laid.scenes.get(pick.value) || null;
    }
    // 4. The form.
    const step = el('div', 'snpc-cog-panel snpc-cog-add-step');
    step.append(el('b', 'snpc-cog-panel-title', `${placed ? 4 : 3}. Write it`));
    step.append(addForm(c, a.kind, a.who, { here: hereOf(scene), sceneKey: scene?.key ?? null, landed: landedAt(c, a.who), cancel: close }));
    out.push(step);
    return out;
}

/* ---- the list on the left ---------------------------------------------------------------- */

function filterPanel(c) {
    const s = S;
    const box = el('div', 'snpc-cog-panel snpc-cog-filters');
    const field = (label, options, value, onPick) => {
        const l = el('label', 'snpc-cog-field');
        const pick = el('select', 'text_pole');
        pick.dataset.focus = `filter ${label}`;
        for (const [v, words] of options) pick.append(new Option(words, v));
        pick.value = value;
        pick.addEventListener('change', () => { onPick(pick.value); pick.blur(); c.redraw(); });
        l.append(el('span', 'snpc-cog-field-label', label), pick);
        box.append(l);
    };
    field('Show', [['', 'Every kind'], ...Object.entries(ENTRY_KINDS)], s.kind, (v) => { s.kind = v; s.filters = {}; if (!ordersFor(v).some(([id]) => id === s.order)) s.order = 'new'; });
    field('Order', ordersFor(s.kind).map(([id, x]) => [id, x.label]), s.order, (v) => { s.order = v; });
    const kinds = { type: [['', 'Every kind'], ...[...MEMORY_KINDS, 'scene', 'understanding'].map(k => [k, kindLabel(k)])], loop: [['', 'Every kind'], ...LOOP_KIND_LIST.map(k => [k.id, k.label])] };
    for (const [id, label, options] of FILTERS[s.kind] || []) field(label, options || kinds[id], s.filters[id] || '', (v) => { s.filters[id] = v; });
    if (filterCount()) { const b = button('Clear', () => { Object.assign(s, { kind: '', order: 'new', filters: {} }); c.redraw(); }, { icon: 'fa-xmark' }); b.dataset.focus = 'clear'; box.append(b); }
    return box;
}
const filterCount = () => Number(Boolean(S.kind)) + Number(S.order !== 'new') + Object.values(S.filters).filter(Boolean).length;

function sceneButton(c, x) {
    const s = S;
    const { scene } = x;
    const on = c.scene === scene.key;
    const b = press(`snpc-cog-scene${on ? ' is-on' : ''}`, `scene ${scene.key}`, () => { Object.assign(s, { scene: scene.key, page: true, adding: false, acts: false, deleting: false, forgetting: '', joining: null, picking: false, find: '' }); c.redraw(); toPage(c); });
    if (on) b.setAttribute('aria-current', 'true');
    b.append(el('b', '', scene.key ? scene.name : 'Place and day not noted'));
    const there = s.mind ? [] : [...new Set(x.events.flatMap(e => e.participants.map(c.canon)))].map(id => c.nameOf(id));
    b.append(el('small', '', join(scene.activity ? 'Activity' : '', there.length ? shortNames(there, 3) : '', `${x.entries.length} kept`)));
    return b;
}

function sceneList(c, list) {
    const s = S;
    const total = list.length;
    // A list in order of weight is one list: its scenes are from days all over.
    const flat = !['new', 'old'].includes(s.order);
    if (flat) return firstOf(c, 'scenes', list, 40, x => sceneButton(c, x), 'more scenes');
    return byDay(list).flatMap((day, i) => {
        const has = day.scenes.some(x => x.scene.key === c.scene);
        const open = s.days[day.key] ?? (total <= 15 || i === 0 || has || (Boolean(s.query) && total <= 40));
        const b = press('snpc-cog-day', `day ${day.key}`, () => { s.days[day.key] = !open; c.redraw(); });
        b.setAttribute('aria-expanded', String(open));
        b.append(icon(open ? 'fa-chevron-down' : 'fa-chevron-right'), el('span', '', day.title), el('span', 'snpc-cog-fold-count', `${day.scenes.length} ${day.scenes.length === 1 ? 'scene' : 'scenes'}`));
        return [b, ...(open ? day.scenes.map(x => sceneButton(c, x)) : [])];
    });
}

function spine(c, { scenes, people }) {
    const s = S;
    const seg = el('div', 'snpc-cog-seg');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'List by');
    for (const [id, words] of [['activity', 'Scenes'], ['character', 'People']]) {
        const b = press(s.by === id ? 'is-on' : '', `by ${id}`, () => { s.by = id; s.page = false; s.query = ''; c.redraw(); });
        b.setAttribute('aria-pressed', String(s.by === id));
        b.textContent = words;
        seg.append(b);
    }
    const tools = el('div', 'snpc-cog-tools');
    const input = el('input', 'text_pole');
    input.type = 'search';
    input.placeholder = s.by === 'activity' ? 'Search scenes and entries' : 'Search people and entries';
    input.setAttribute('aria-label', input.placeholder);
    input.dataset.focus = 'search';
    input.value = s.query;
    input.addEventListener('input', () => { s.query = input.value; c.later(); });
    const n = filterCount();
    const filter = button(n ? `Filter (${n})` : 'Filter', () => { s.filtering = !s.filtering; c.redraw(); }, { icon: 'fa-sliders', title: 'What kinds to show, and in what order' });
    filter.dataset.focus = 'filter';
    filter.setAttribute('aria-expanded', String(s.filtering));
    tools.append(input);
    const add = button('Add your own', () => { Object.assign(s, { adding: { kind: '', who: s.mind || '', find: '', scene: s.by === 'activity' && c.scene ? c.scene : '' }, page: true, picking: false, joining: null }); c.redraw(); toPage(c); }, { icon: 'fa-plus', title: 'Write a memory, something someone knows, a secret, how someone sees someone, or unfinished business' });
    add.classList.add('snpc-cog-add-own');
    if (s.adding) add.classList.add('is-on');
    add.dataset.focus = 'add your own';
    const out = [seg, add, tools, filter];
    if (s.filtering) out.push(filterPanel(c));
    // The list follows the mind that is shown: say so, with the way back to everyone's (Jessica, Dec 31).
    if (s.mind) {
        const note = el('div', `snpc-cog-mind-note${s.by === 'activity' ? '' : ' snpc-cog-about-note'}`);
        note.append(el('small', '', s.by === 'activity' ? `Only scenes with something of ${c.nameOf(s.mind)}'s` : `Only who ${c.nameOf(s.mind)}'s entries are about`));
        const all = button('Show everyone\'s', () => choose(c, ''), { icon: 'fa-users' });
        all.dataset.focus = 'show everyone';
        note.append(all);
        out.push(note);
    }
    if (s.by === 'activity') out.push(...(scenes.length ? sceneList(c, scenes) : [el('p', 'notes', s.query || n ? 'No scene fits that. Clear the search or the filter.' : 'Nothing is kept here yet.')]));
    else {
        const row = ({ id, count }) => {
            const b = press(`snpc-cog-person${c.about === id ? ' is-on' : ''}`, `about ${id}`, () => { s.about = id; s.page = true; s.adding = false; c.redraw(); toPage(c); });
            if (c.about === id) b.setAttribute('aria-current', 'true');
            b.append(face(c, id), twoLines(c.nameOf(id), id ? groupOf(c, id) : 'Entries about nobody else'), el('span', 'snpc-cog-fold-count', String(count)));
            return b;
        };
        out.push(...(people.length ? firstOf(c, 'about', people, 16, row, 'more people') : [el('p', 'notes', s.query || n ? 'Nobody fits that. Clear the search or the filter.' : 'Nothing is kept here yet.')]));
    }
    const older = s.mind ? (c.store.archive?.index || []).filter(x => x.holder === s.mind).length : 0;
    if (older) out.push(el('p', 'notes', `${older} older ${older === 1 ? 'memory' : 'memories'} of ${c.nameOf(s.mind)} ${older === 1 ? 'is' : 'are'} in this chat's memory file, to keep the chat small. The story still gets ${older === 1 ? 'it' : 'them'} when it calls for ${older === 1 ? 'it' : 'them'}, and Export this chat includes ${older === 1 ? 'it' : 'them'}.`));
    return rowsBox('snpc-cog-spine', out);
}

/* ---- what is picked, on the right -------------------------------------------------------- */

function backButton(c, words) {
    const b = button(words, () => { S.page = false; c.redraw(); toTop(c); }, { icon: 'fa-arrow-left' });
    b.classList.add('snpc-cog-back');
    b.dataset.focus = 'back';
    return b;
}

function pageHead(title, small) {
    const head = el('div', 'snpc-cog-page-head');
    head.append(el('h4', '', title));
    if (small) head.append(el('small', '', small));
    return head;
}

/** The scene's own buttons, behind "Scene actions": the story record of its messages, and deleting it. */
function sceneActions(c, scene) {
    const s = S;
    const acts = [];
    if (scene.from !== null && !scene.activity) acts.push(['Read or fix the story record', 'fa-book', () => c.openRecord(scene.from, scene.until), false]);
    if (canDeleteScene(scene)) acts.push(['Delete this scene', 'fa-trash', () => { Object.assign(s, { acts: false, deleting: true, forgetting: '' }); c.redraw(); }, true]);
    if (s.mind && forgetParts([scene], s.mind).total) acts.push([`Clear this scene from ${c.nameOf(s.mind)}'s mind`, 'fa-eraser', () => { Object.assign(s, { acts: false, deleting: false, forgetting: `scene|${s.mind}` }); c.redraw(); }, true]);
    if (s.mind && forgetParts([...c.laid.scenes.values()], s.mind).total) acts.push([`Clear every scene from ${c.nameOf(s.mind)}'s mind`, 'fa-eraser', () => { Object.assign(s, { acts: false, deleting: false, forgetting: `all|${s.mind}` }); c.redraw(); }, true]);
    if (!acts.length) return { button: null, menu: null };
    const b = button('Scene actions', () => { s.acts = !s.acts; c.redraw(); }, { icon: 'fa-ellipsis', title: 'Read this scene\'s messages, delete it, or clear it from one person\'s mind' });
    b.dataset.focus = 'scene actions';
    b.setAttribute('aria-expanded', String(s.acts));
    if (!s.acts) return { button: b, menu: null };
    const menu = el('div', 'snpc-cog-panel snpc-cog-scene-acts');
    for (const [words, iconName, run, danger] of acts) {
        const a = button(words, run, { icon: iconName, danger });
        a.dataset.focus = `scene act ${words}`;
        menu.append(a);
    }
    return { button: b, menu };
}

/** Before a scene is deleted: what goes with it and what stays, in words, and the one button that does it. */
/** The box that clears this scene, or every scene, from the mind shown. Only that person stops recalling it. */
function forgetBox(c, scene, all) {
    const s = S;
    const who = s.mind;
    const name = c.nameOf(who);
    const p = forgetParts(all ? [...c.laid.scenes.values()] : [scene], who);
    const what = all ? `every scene` : scene.name;
    const box = el('div', 'snpc-cog-panel snpc-cog-delete-scene snpc-cog-forget');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-label', `Clear ${what} from ${name}'s mind?`);
    box.append(el('b', 'snpc-cog-panel-title', `Clear ${what} from ${name}'s mind?`));
    const cols = el('div', 'snpc-cog-delete-cols');
    const goes = el('div', 'snpc-cog-delete-goes');
    goes.append(el('b', '', `Goes, for ${name} only`), el('p', '', `${forgetInWords(p)}. ${name} stops recalling ${all ? 'them' : 'it'}.`));
    const stays = el('div', 'snpc-cog-delete-stays');
    stays.append(el('b', '', 'Stays'), el('p', '', `The story record keeps ${all ? 'every scene' : 'this scene'}. What happened stays for everyone else, and so do relationships, unfinished business and the chat's messages.`));
    cols.append(goes, stays);
    box.append(cols, el('p', 'notes', 'This only removes it from being recalled. It can\'t be undone, and reading those messages again later could bring it back.'));
    const bar = el('div', 'snpc-cog-formbar');
    const yes = button(`Clear it from ${name}'s mind`, () => {
        forgetScenesByHand(p.ids);
        s.forgetting = '';
        try { toastr.success(`${all ? 'Every scene was' : `${scene.name} was`} cleared from ${name}'s mind. The story record still keeps ${all ? 'them' : 'it'}.`, PRODUCT); } catch { /* no toasts in this page */ }
        c.redraw();
    }, { icon: 'fa-eraser', danger: true });
    yes.classList.add('is-main');
    yes.dataset.focus = 'forget scene yes';
    const no = button('Keep it', () => { s.forgetting = ''; c.redraw(); });
    no.dataset.focus = 'forget scene no';
    bar.append(yes, no);
    box.append(bar);
    return box;
}

function deleteBox(c, scene) {
    const s = S;
    const p = sceneDeleteParts(scene);
    const box = el('div', 'snpc-cog-panel snpc-cog-delete-scene');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-label', `Delete ${scene.name}?`);
    box.append(el('b', 'snpc-cog-panel-title', `Delete ${scene.name}?`));
    const cols = el('div', 'snpc-cog-delete-cols');
    const goes = el('div', 'snpc-cog-delete-goes');
    goes.append(el('b', '', 'Goes, for everyone'), el('p', '', partsInWords(p)));
    const stays = el('div', 'snpc-cog-delete-stays');
    const read = p.from === null ? '' : p.from === p.until ? `Message ${p.from} in the chat` : `Messages ${p.from} to ${p.until} in the chat`;
    const kept = [read, p.relationships ? `${p.relationships} ${p.relationships === 1 ? 'relationship' : 'relationships'} (how people see each other), so the scene stays in the list with just ${p.relationships === 1 ? 'that' : 'those'}` : 'Relationships', 'Everything in other scenes'].filter(Boolean);
    stays.append(el('b', '', 'Stays'), el('p', '', kept.join('. ') + '.'));
    cols.append(goes, stays);
    box.append(cols, el('p', 'notes', `This can't be undone.${p.from === null ? '' : ' Reading those messages again later could bring the scene back.'}`));
    const bar = el('div', 'snpc-cog-formbar');
    const yes = button(`Delete the scene and its ${p.total} ${p.total === 1 ? 'entry' : 'entries'}`, () => {
        deleteSceneByHand(p.ids);
        Object.assign(s, { deleting: false, acts: false, scene: null, page: false, joining: null, picking: false, writing: '' });
        try { toastr.success(`${scene.name} was deleted.`, PRODUCT); } catch { /* no toasts in this page */ }
        c.redraw();
        toTop(c);
    }, { icon: 'fa-trash', danger: true });
    yes.classList.add('is-main');
    yes.dataset.focus = 'delete scene yes';
    const no = button('Keep it', () => { s.deleting = false; c.redraw(); });
    no.dataset.focus = 'delete scene no';
    bar.append(yes, no);
    box.append(bar);
    return box;
}

function scenePage(c, scenes) {
    const s = S;
    const scene = c.laid.scenes.get(c.scene);
    const back = backButton(c, 'All scenes');
    if (!scene) return [el('p', 'notes', 'Pick a scene.')];
    const shown = scenes.find(x => x.scene === scene);
    const read = scene.from === null ? '' : scene.from === scene.until ? `message ${scene.from}` : `messages ${scene.from} to ${scene.until}`;
    const head = scene.key ? pageHead(scene.name, join(scene.activity ? 'Activity' : '', scene.day, read)) : pageHead('Place and day not noted', 'Entries kept with no scene, like what someone always knew or what was written by hand.');
    const { button: actsButton, menu } = sceneActions(c, scene);
    const top = el('div', 'snpc-cog-page-top');
    top.append(head);
    if (actsButton) top.append(actsButton);
    const out = [back, top];
    if (menu) out.push(menu);
    if (s.deleting && canDeleteScene(scene)) out.push(deleteBox(c, scene));
    else s.deleting = false;
    // The box is for the person it was opened for: another mind picked since closes it.
    const [forgetWhat, forgetWho] = String(s.forgetting || '').split('|');
    const forgetAll = forgetWhat === 'all';
    if (forgetWhat && s.mind && forgetWho === s.mind && forgetParts(forgetAll ? [...c.laid.scenes.values()] : [scene], s.mind).total) out.push(forgetBox(c, scene, forgetAll));
    else s.forgetting = '';
    // A scene whose messages name no place: where it was can be picked here (ui-cognition-place.js).
    const where = placeBox(c, scene, { goTo: (key) => { s.scene = key || null; } });
    if (where) out.push(where);
    out.push(whoStrip(c, scene));
    if (scene.key || scene.events.length) {
        const box = rowsBox('snpc-cog-happened', []);
        box.append(el('b', 'snpc-cog-panel-title', 'What happened'));
        if (scene.events.length) box.append(...firstOf(c, `${scene.key} events`, [...scene.events].sort((a, b) => a.story_order - b.story_order), 3, e => eventLine(c, e), 'more things'));
        else box.append(el('p', 'notes', scene.activity ? 'An activity. What came of it is below.' : 'Nothing was noted as an event here.'));
        out.push(box);
    }
    const name = s.mind ? c.nameOf(s.mind) : '';
    const heard = scene.key ? heardIn(scene, s.mind || '', c.canon) : { said: [], notes: [] };
    if (heard.said.length) {
        const box = rowsBox('snpc-cog-said', []);
        box.append(el('b', 'snpc-cog-panel-title', s.mind ? `What ${name} heard said` : 'What was said'));
        box.append(...firstOf(c, `${scene.key} said ${s.mind || ''}`, heard.said, 4, q => el('p', 'snpc-cog-said-line', `${q.speaker} said: “${q.text}”`), 'more lines'));
        box.append(el('small', 'notes', 'Words said aloud only. Thoughts are never kept here.'));
        out.push(box);
    }
    if (heard.notes.length) {
        const box = rowsBox('snpc-cog-notes', []);
        box.append(el('b', 'snpc-cog-panel-title', s.mind ? `Details ${name} knows` : 'Details'));
        box.append(...firstOf(c, `${scene.key} notes ${s.mind || ''}`, heard.notes, 3, t => el('p', 'snpc-cog-note-line', t), 'more details'));
        out.push(box);
    }
    const wasHere = s.mind && (scene.entries.some(e => isIn(e, s.mind)) || scene.events.some(e => tookPart(e, s.mind, c.canon)));
    out.push(lensBar(c, scene.key ? `Seeing ${scene.name} through the eyes of` : 'Seeing these entries through the eyes of',
        !s.mind ? 'Everything anyone took from it. Press a face above to see one person\'s side.'
            : wasHere ? `Only what ${name} remembers and knows of it. Nothing in the story changes.`
                : `${name} wasn't in this scene, so this shows only what ${name} heard of it.`));
    if (s.mind && s.reading.has(`${scene.key}|${s.mind}`)) out.push(el('p', 'notes snpc-cog-reading', `Cognition is reading this scene for ${name}…`));
    const side = s.writing && s.mind ? sideForm(c) : null;
    if (side) out.push(side); else s.writing = '';
    const write = () => (s.mind ? [writeRow(c)] : []);
    if (!shown || !shown.entries.length) {
        out.push(el('p', 'notes', s.query || filterCount() ? 'Nothing else here fits the search or the filter.' : s.mind ? `${name} took nothing else from this.` : 'Nobody took anything from this yet.'), ...write());
        return out;
    }
    if (s.mind) {
        out.push(el('h5', 'snpc-cog-sub-title', `What ${name} took from it`), rowsBox('snpc-cog-group', byKind(c, `${scene.key} ${s.mind}`, shown.entries)), ...write());
        return out;
    }
    out.push(el('h5', 'snpc-cog-sub-title', 'What each person took from it'));
    const groups = takenBy(shown.entries);
    // Whoever has the entry that was asked for stands first, or the page would open with it out of sight.
    const lead = groups.findIndex(g => g.entries.some(e => s.open.has(e.key)));
    out.push(...firstOf(c, `${scene.key} people`, lead >= PEOPLE_FIRST ? [groups[lead], ...groups.filter((_, i) => i !== lead)] : groups, PEOPLE_FIRST, (g) => {
        const key = `${scene.key} ${g.id}`;
        const open = s.folds[key] ?? (g === groups[0] || g.entries.some(e => s.open.has(e.key)) || (Boolean(s.query) && shown.entries.length <= 20));
        return rowsBox('snpc-cog-group', [foldHead(c, key, open, [face(c, g.id), twoLines(c.fullName(g.id), '')], g.entries.length), ...(open ? byKind(c, key, g.entries) : [])]);
    }, 'more people'));
    return out;
}

/** What several people know of one thing is one line there: the names in it, and who knew what in its card. */
function foldKnown(c, entries) {
    if (S.mind) return entries.map(e => ({ entry: e }));
    const out = [];
    const known = new Map();
    for (const e of entries) {
        if (e.kind !== 'knowledge' || e.r.believed_version) { out.push({ entry: e }); continue; }
        if (!known.has(e.ev.id)) { const x = { ev: e.ev, who: [] }; known.set(e.ev.id, x); out.push(x); }
        known.get(e.ev.id).who.push(e.who);
    }
    return out;
}

/** "In whose mind?": everyone who holds something about one person, with how much, to pick whose to show. */
/** The most faces the orbit holds; the rest are found by name. */
const ORBIT_MOST = 20;

/**
 * "Who is close to …": everyone who keeps something about the person, on rings round them, warmer nearer the middle, with the kind of tie
 * as the colour round each face (Jessica picked it, Jan 1). Pressing a face shows only that person's side, as the faces above did; beside
 * it, how they see the person. It takes the place of the row of faces and the bar that said whose mind it is.
 */
/**
 * The orbit itself: someone in the middle, and everyone who keeps something about them round it. Also on a character's Relationships tab.
 * look: { picked (ID or ''), kind ('' for all), onPick(id), onKind(kind), narrow }
 */
export function orbitBoard(c, who, people, look) {
    const name = c.nameOf(who);
    const shownIds = new Set(people.slice(0, look.narrow ? 12 : ORBIT_MOST).map(p => p.id));
    if (people.some(p => p.id === look.picked)) shownIds.add(look.picked);
    const inOrbit = people.filter(p => shownIds.has(p.id));
    const left = el('div', 'snpc-cog-orbit-left');
    const kinds = [...new Set(inOrbit.filter(p => p.view).map(p => p.kind))];
    if (kinds.length > 1) {
        left.append(rowsBox('snpc-cog-orbit-kinds', [['', 'All'], ...Object.keys(TIE_KINDS).filter(k => kinds.includes(k)).map(k => [k, TIE_KINDS[k][0]])].map(([k, words]) => {
            const b = press(`snpc-cog-chip snpc-cog-orbit-kind${look.kind === k ? ' is-on' : ''}`, `orbit kind ${k}`, () => look.onKind(look.kind === k ? '' : k));
            b.setAttribute('aria-pressed', String(look.kind === k));
            if (k) b.style.setProperty('--tie', TIE_KINDS[k][1]);
            b.textContent = words;
            return b;
        })));
    }
    const orbit = rowsBox('snpc-cog-orbit', []);
    orbit.setAttribute('role', 'group');
    orbit.setAttribute('aria-label', `Who is close to ${name}`);
    for (const [r, words] of [[0.24, 'warm'], [0.36, 'in between'], [0.46, 'cool, or no view yet']]) {
        const ring = el('span', 'snpc-cog-orbit-ring');
        ring.setAttribute('aria-hidden', 'true');
        ring.style.setProperty('--r', String(r));
        ring.append(el('small', '', words));
        orbit.append(ring);
    }
    const middle = el('span', 'snpc-cog-orbit-middle');
    middle.setAttribute('aria-hidden', 'true');
    middle.append(face(c, who, 'is-large'));
    orbit.append(middle);
    const places = new Map(orbitPlaces(inOrbit, { gap: look.narrow ? 0.19 : 0.14 }).map(x => [x.id, x]));
    for (const p of inOrbit) {
        const at = places.get(p.id);
        const words = p.view ? `${c.nameOf(p.id)}: ${p.view.status || 'no status yet'}` : `${c.nameOf(p.id)}: no view of ${name} yet`;
        const b = press(`snpc-cog-tile snpc-cog-orbit-face${look.picked === p.id ? ' is-on' : ''}${!p.view || (look.kind && look.kind !== p.kind) ? ' is-dim' : ''}`, `mind ${p.id}`, () => look.onPick(look.picked === p.id ? '' : p.id));
        b.setAttribute('aria-pressed', String(look.picked === p.id));
        b.setAttribute('aria-label', words);
        b.title = words;
        b.style.left = `${(at.x * 100).toFixed(2)}%`;
        b.style.top = `${(at.y * 100).toFixed(2)}%`;
        b.style.setProperty('--tie', TIE_KINDS[p.kind][1]);
        const label = el('span', 'snpc-cog-tile-words');
        label.append(el('b', '', c.nameOf(p.id)));
        b.append(face(c, p.id), label);
        orbit.append(b);
    }
    left.append(orbit);
    if (people.length > inOrbit.length) left.append(el('small', 'notes', `${people.length - inOrbit.length} more keep something about ${name}: find them by name.`));
    return left;
}

/** Whether the screen is a phone's width: fewer faces round the middle, further apart. */
export const narrowScreen = () => typeof matchMedia === 'function' && matchMedia('(max-width: 700px)').matches;

function orbitSection(c, who) {
    const s = S;
    const people = orbitOf(c.store, c.laid.entries, who);
    const picked = people.find(p => p.id === s.mind) || null;
    return section(c, 'whose', {
        className: 'snpc-cog-panel snpc-cog-here snpc-cog-orbit-panel', title: `Who is close to ${c.nameOf(who)}`, iconName: 'fa-circle-nodes',
        small: 'Nearer the middle is warmer. Press a face to see only that person\'s side.', count: s.mind ? c.nameOf(s.mind) : 'Everyone',
    }, () => {
        const board = orbitBoard(c, who, people, {
            picked: s.mind, kind: s.orbitKind, narrow: narrowScreen(), onPick: (id) => choose(c, id), onKind: (k) => { s.orbitKind = k; c.redraw(); },
        });
        return [rowsBox('snpc-cog-orbit-wrap', [board, orbitSide(c, who, people, picked)])];
    });
}

/** Beside the orbit: whose side is shown, a box to find anyone by name, and how the one picked sees the person. */
function orbitSide(c, who, people, picked) {
    const s = S;
    const name = c.nameOf(who);
    const side = rowsBox('snpc-cog-orbit-side', []);
    const lens = el('div', 'snpc-cog-who snpc-cog-lens');
    if (s.mind) lens.append(face(c, s.mind, 'is-large'));
    else { const crowd = el('span', 'snpc-cog-face is-large'); crowd.setAttribute('aria-hidden', 'true'); crowd.append(icon('fa-users')); lens.append(crowd); }
    const words = el('div', 'snpc-cog-who-words');
    words.append(el('small', '', `Showing what this mind holds about ${name}`), el('h4', '', s.mind ? c.nameOf(s.mind) : 'Everyone'),
        el('small', '', s.mind ? (s.mind === who ? `What ${name} knows and feels about ${name}.` : `These are ${c.nameOf(s.mind)}'s memories and beliefs, not ${name}'s. Removing one takes it out of ${c.nameOf(s.mind)}'s mind only.`) : `Everyone's memories and beliefs about ${name}.`));
    lens.append(words);
    side.append(lens);
    if (s.mind) side.append(everyoneTile(c, `back to everyone's view of ${name}`));
    const input = el('input', 'text_pole snpc-cog-orbit-find');
    input.type = 'search';
    input.placeholder = 'Find someone by name';
    input.setAttribute('aria-label', 'Find someone by name');
    input.dataset.focus = 'orbit find';
    input.value = s.orbitFind;
    input.addEventListener('input', () => { s.orbitFind = input.value; c.later(); });
    side.append(input);
    if (s.orbitFind.trim()) {
        const found = people.filter(p => matchesQuery(`${c.fullName(p.id)} ${c.nameOf(p.id)} ${groupOf(c, p.id)}`, s.orbitFind)).map(p => p.id).slice(0, 8);
        side.append(found.length ? rowsBox('snpc-cog-wall snpc-cog-orbit-found', found.map(id => tile(c, id, people.find(p => p.id === id)?.kept || 0))) : el('small', 'notes', `Nobody of that name keeps anything about ${name}.`));
    }
    if (picked) side.append(orbitCard(c, who, picked));
    return side;
}

/** How one person sees the person the page is about: the kind of tie, the words, how warm, how it changed, and their side back. */
function orbitCard(c, who, p) {
    const name = c.nameOf(who);
    const holder = c.nameOf(p.id);
    const card = el('div', 'snpc-cog-orbit-card');
    card.style.setProperty('--tie', TIE_KINDS[p.kind][1]);
    if (!p.view) {
        card.append(el('b', '', `${holder} has no view of ${name} yet`), el('small', 'notes', `${holder} keeps ${counted(p.kept, 'thing', 'things')} about ${name}, shown below. A view comes when the story shows how ${holder} feels.`));
        return card;
    }
    const v = p.view;
    const head = el('div', 'snpc-cog-orbit-card-head');
    head.append(el('span', 'snpc-cog-orbit-badge', TIE_KINDS[p.kind][0].replace(/s$/, '')), el('small', 'notes', `Sees ${name} as`));
    card.append(head, el('b', 'snpc-cog-orbit-status', v.status || 'no status yet'));
    if (v.stance_tags.length) { const tags = el('div', 'snpc-cog-orbit-tags'); tags.append(...v.stance_tags.slice(0, 6).map(x => el('span', 'snpc-cog-chip', x))); card.append(tags); }
    const meter = el('div', 'snpc-cog-orbit-meter');
    meter.setAttribute('role', 'img');
    const warmWords = p.warmth >= 60 ? 'very warm' : p.warmth >= 20 ? 'warm' : p.warmth > -20 ? 'in between' : p.warmth > -60 ? 'cool' : 'cold';
    meter.setAttribute('aria-label', `${warmWords}, ${p.warmth} of 100`);
    const fill = el('span', `snpc-cog-orbit-fill${p.warmth < 0 ? ' is-cold' : ''}`);
    fill.style.setProperty('--w', String(Math.abs(p.warmth) / 2));
    meter.append(fill);
    card.append(el('small', 'snpc-cog-orbit-warm-words', `${warmWords[0].toUpperCase()}${warmWords.slice(1)} (${p.warmth > 0 ? '+' : ''}${p.warmth})${p.guessed ? ', guessed from the words until the story is read again' : ', read from the story'}`), meter);
    if (v.summary) card.append(el('p', 'snpc-cog-orbit-summary', v.summary));
    if (p.steps.length > 1) {
        const steps = el('div', 'snpc-cog-orbit-steps');
        steps.append(el('small', 'notes', 'How it changed'));
        for (const x of p.steps) steps.append(el('span', '', x.status));
        if (p.change) steps.append(el('small', p.change > 0 ? 'is-warmer' : 'is-cooler', p.change > 0 ? `Warmer by ${p.change} since the first view` : `Cooler by ${-p.change} since the first view`));
        card.append(steps);
    }
    if (p.back) card.append(el('small', 'notes', `${name} sees ${holder} as: ${p.back.status || 'no status yet'}`));
    const e = c.laid.entries.find(x => x.kind === 'relationship' && x.r.id === v.id);
    if (e) card.append(line(c, `view:${v.id}`, { title: `Edit how ${holder} sees ${name}`, meta: 'its words, feelings and warmth' }, () => c.cards.entry(e, e.who)));
    return card;
}

/* ---- a person's scenes, as a timeline (Jessica picked it, Dec 31) ------------------------------------------------- */

/** The colour each kind of entry has in a scene's bar, and its word. */
const TL_KINDS = [['memory', 'memory', 'memories'], ['knowledge', 'thing known', 'things known'], ['moment', 'moment', 'moments'], ['loop', 'unfinished', 'unfinished'], ['secret', 'secret', 'secrets']];
const TL_DAYS = 4;
const TL_FIRST = 4;
const counted = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** What one person's entries in a scene take, if they are cleared: their memories, what they know and their moments. */
function aboutParts(mine) {
    const ids = { memories: [], knowledge: [], moments: [] };
    const where = { memory: 'memories', knowledge: 'knowledge', moment: 'moments' };
    for (const e of mine) if (where[e.kind] && !ids[where[e.kind]].includes(e.r.id)) ids[where[e.kind]].push(e.r.id);
    return { ids, memories: ids.memories.length, knowledge: ids.knowledge.length, moments: ids.moments.length, total: ids.memories.length + ids.knowledge.length + ids.moments.length };
}

/** The box that clears what one mind, or everyone, keeps about this person from one scene. */
function aboutForgetBox(c, scene, mine, aboutName) {
    const s = S;
    const p = aboutParts(mine);
    const holders = [...new Set(mine.filter(e => ['memory', 'knowledge', 'moment'].includes(e.kind)).map(e => e.who))];
    const whose = s.mind ? `${c.nameOf(s.mind)}'s mind` : holders.length === 1 ? `${c.nameOf(holders[0])}'s mind` : `${holders.length} minds`;
    const place = scene?.key ? scene.name : 'this scene';
    const box = el('div', 'snpc-cog-panel snpc-cog-delete-scene snpc-cog-forget');
    box.setAttribute('role', 'alertdialog');
    const title = `Clear what ${s.mind ? c.nameOf(s.mind) : 'everyone'} keeps about ${aboutName} from ${place}?`;
    box.setAttribute('aria-label', title);
    box.append(el('b', 'snpc-cog-panel-title', title));
    const cols = el('div', 'snpc-cog-delete-cols');
    const goes = el('div', 'snpc-cog-delete-goes');
    goes.append(el('b', '', s.mind ? `Goes, for ${c.nameOf(s.mind)} only` : 'Goes'), el('p', '', `${forgetInWords(p)}, from ${whose}${s.mind || holders.length === 1 ? '' : `: ${shortNames(holders.map(c.nameOf), 6)}`}.`));
    const stays = el('div', 'snpc-cog-delete-stays');
    stays.append(el('b', '', 'Stays'), el('p', '', `The story record keeps this scene. What happened stays, and so do how everyone sees ${aboutName} now, unfinished business, the rest of the scene and the chat's messages.`));
    cols.append(goes, stays);
    box.append(cols, el('p', 'notes', 'It can\'t be undone, and reading those messages again later could bring it back.'));
    const bar = el('div', 'snpc-cog-formbar');
    const yes = button('Clear them', () => {
        forgetScenesByHand(p.ids);
        s.forgetting = '';
        try { toastr.success(`Cleared from ${whose}. The story record still keeps ${place}.`, PRODUCT); } catch { /* no toasts in this page */ }
        c.redraw();
    }, { icon: 'fa-eraser', danger: true });
    yes.classList.add('is-main');
    yes.dataset.focus = 'forget about yes';
    const no = button('Keep them', () => { s.forgetting = ''; c.redraw(); });
    no.dataset.focus = 'forget about no';
    bar.append(yes, no);
    box.append(bar);
    return box;
}

/** A thin bar of the kinds kept in a scene, and the same in words. */
function kindsBar(mine) {
    const box = el('span', 'snpc-cog-tl-kinds');
    const bar = el('span', 'snpc-cog-tl-bar');
    const words = [];
    for (const [kind, one, many] of TL_KINDS) {
        const n = mine.filter(e => e.kind === kind).length;
        if (!n) continue;
        const part = el('span', `snpc-cog-tl-part is-${kind}`);
        part.style.flexGrow = String(n);
        part.title = counted(n, one, many);
        bar.append(part);
        words.push(counted(n, one, many));
    }
    box.append(bar, el('small', '', words.join(' · ')));
    return box;
}

/** The faces of who keeps something here, most first. */
function facesStack(c, mine) {
    const count = new Map();
    for (const e of mine) count.set(e.who, (count.get(e.who) || 0) + 1);
    const ids = [...count].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const box = el('span', 'snpc-cog-tl-faces');
    box.setAttribute('aria-label', `Kept by ${shortNames(ids.map(c.nameOf), 5)}`);
    box.append(...ids.slice(0, 5).map(id => face(c, id)));
    if (ids.length > 5) box.append(el('span', 'snpc-cog-face snpc-cog-tl-more', `+${ids.length - 5}`));
    return box;
}

/** Someone's own colour, from their card, for the rings of a first meeting; a soft grey for someone with none. */
function colourOf(c, id) {
    // The player's colour is on a card of their name, when there is one.
    const name = isPlayerId(id) ? c.nameOf(id).replace(/\s*\(you\)$/, '').toLowerCase() : '';
    const colour = (cardOf(id) || (name && (getSettings().characters || []).find(x => String(x.name || '').toLowerCase() === name)))?.color;
    return /^#[0-9a-f]{3,8}$/i.test(colour || '') ? colour : '#8a857a';
}

/** Two joined rings, one in each person's colour. */
function meetingRings() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 34 24');
    svg.setAttribute('class', 'snpc-cog-tl-rings');
    for (const [cls, cx] of [['is-one', 12], ['is-two', 22]]) {
        const ring = document.createElementNS(ns, 'circle');
        ring.setAttribute('class', cls);
        ring.setAttribute('cx', String(cx));
        ring.setAttribute('cy', '12');
        ring.setAttribute('r', '8.5');
        svg.append(ring);
    }
    return svg;
}

/** "Add how they first met": a dashed row, and its form once pressed. Optional: nothing is asked of anyone who leaves it. */
function meetingToAdd(c, holder, who) {
    const s = S;
    const names = `${c.nameOf(holder)} and ${c.nameOf(who)}`;
    const key = `meet ${holder} ${who}`;
    const row = rowsBox('snpc-cog-tl-scene is-meeting is-to-add', []);
    row.style.setProperty('--tl-c1', colourOf(c, who));
    row.style.setProperty('--tl-c2', colourOf(c, holder));
    const node = el('span', 'snpc-cog-tl-node');
    node.setAttribute('aria-hidden', 'true');
    node.append(meetingRings());
    const card = el('div', 'snpc-cog-tl-card');
    const words = el('div', 'snpc-cog-tl-add-words');
    words.append(el('b', '', `No first meeting of ${names} in the story`), el('small', '', 'If you want, write how they met, and it shows here as their first meeting.'));
    card.append(words);
    if (s.meeting === key) {
        const host = el('div', 'snpc-cog-editing');
        host.append(buildForm([
            { key: 'place', kind: 'text', label: 'Where they met', hint: 'A place, so it has a scene of its own.' },
            { key: 'date', kind: 'text', label: 'When, in the story', hint: 'Optional.' },
            { key: 'summary', kind: 'textarea', label: 'What happened', hint: `With names: "${c.nameOf(holder)} met ${c.nameOf(who)} at …"` },
        ], {}, {
            saveLabel: 'Add',
            onSave: (data) => { addFirstMeetingByHand({ a: holder, b: who, place: data.place, date: data.date, text: data.summary }); },
            onCancel: () => { s.meeting = ''; c.redraw(); },
        }));
        card.append(host);
    } else {
        const add = button('Add how they first met', () => { s.meeting = key; c.redraw(); }, { icon: 'fa-plus' });
        add.dataset.focus = key;
        card.append(add);
    }
    row.append(node, card);
    return row;
}

/** A person's scenes down a line, under the day they happened; each opens where it is. */
function timeline(c, who, list) {
    const s = S;
    const key = `about ${who}`;
    // A first meeting is always shown, even past the first scenes, where it would sit last with the newest first.
    const meets = firstMeetings(c.store, list, who);
    const shown = s.more[key] || list.length <= 16 ? list : list.filter(([k], i) => i < 14 || meets.has(k));
    const days = [];
    for (const [sceneKey, mine] of shown) {
        const scene = c.laid.scenes.get(sceneKey);
        const day = sceneKey ? scene?.day || '' : 'Without a scene';
        if (!days.length || days[days.length - 1].day !== day) days.push({ day, scenes: [] });
        days[days.length - 1].scenes.push([sceneKey, mine, scene]);
    }
    const aboutName = c.nameOf(who);
    // A scene marked important, and where someone first met the person the page is about, stand out (Jessica, Jan 1); the rest keep
    // their day's colour ("i kind of like how the dates work").
    const box = rowsBox('snpc-cog-tl', days.map((d, i) => {
        const [top, ...restOfDay] = (d.day || 'Day not noted').split(', ');
        const label = el('div', 'snpc-cog-tl-when');
        label.append(el('b', '', top), el('small', '', restOfDay.join(', ')), el('small', 'notes', counted(d.scenes.length, 'scene', 'scenes')));
        const day = rowsBox(`snpc-cog-tl-day is-day-${i % TL_DAYS}`, [label, rowsBox('snpc-cog-tl-list', d.scenes.map(([sceneKey, mine, scene]) => {
            const fold = `about ${who} ${sceneKey}`;
            const open = s.folds[fold] ?? (sceneKey === list[0][0] || mine.some(e => s.open.has(e.key)));
            const important = isImportant(c.store, sceneKey);
            const met = meets.get(sceneKey) || [];
            const row = rowsBox(`snpc-cog-tl-scene${open ? ' is-open' : ''}${important ? ' is-important' : ''}${met.length ? ' is-meeting' : ''}`, []);
            row.style.setProperty('--tl-dot', `${Math.round(Math.min(40, 10 + Math.sqrt(mine.length) * 3.4))}px`);
            if (met.length) { row.style.setProperty('--tl-c1', colourOf(c, who)); row.style.setProperty('--tl-c2', colourOf(c, met[0])); }
            const node = el('span', 'snpc-cog-tl-node');
            node.setAttribute('aria-hidden', 'true');
            if (met.length) node.append(meetingRings());
            const [place, spot] = sceneKey ? [scene.name.split(', ')[0], scene.name.split(', ').slice(1).join(', ')] : ['', ''];
            const name = sceneKey ? (spot || place) : 'Place and day not noted';
            const small = join(scene?.activity ? 'Activity' : '', spot ? place : '', scene?.from !== null && scene?.from !== undefined ? (scene.from === scene.until ? `message ${scene.from}` : `messages ${scene.from} to ${scene.until}`) : '');
            const lines = foldKnown(c, mine);
            const marks = el('div', 'snpc-cog-tl-marks');
            if (important) marks.append(el('span', 'snpc-cog-tl-mark is-important', 'Important'));
            if (met.length) marks.append(el('span', 'snpc-cog-tl-mark is-meeting', `First meeting · ${shortNames([aboutName, ...met.map(c.nameOf)], 3)}`));
            const card = rowsBox('snpc-cog-tl-card', [...(marks.childNodes.length ? [marks] : []), foldHead(c, fold, open, [twoLines(name, small), kindsBar(mine), facesStack(c, mine)], mine.length, `${name}, ${mine.length} kept`)]);
            row.append(node, card);
            if (!open) return row;
            card.append(...firstOf(c, fold, lines, TL_FIRST, x => (x.entry ? entryLine(c, x.entry, !s.mind) : eventLine(c, x.ev, `Known to ${shortNames(x.who.map(c.nameOf))}`))));
            const forgetKey = `about|${sceneKey}|${s.mind || '*'}`;
            if (s.forgetting === forgetKey && aboutParts(mine).total) card.append(aboutForgetBox(c, scene, mine, aboutName));
            const bar = el('div', 'snpc-cog-tl-acts');
            const go = press('snpc-cog-more-btn', `see ${sceneKey}`, () => { Object.assign(s, { by: 'activity', scene: sceneKey, page: true, query: '', forgetting: '' }); c.redraw(); toPage(c); });
            go.textContent = 'See the whole scene';
            bar.append(go);
            if (sceneKey) {
                const mark = button(important ? 'Important: take the mark off' : 'Mark important', () => { markImportantByHand(sceneKey, !important); c.redraw(); },
                    { icon: 'fa-star', title: 'An important scene stands out here. Cognition settings say whether it is also sent to the story first.' });
                mark.dataset.focus = `important ${sceneKey}`;
                if (important) mark.classList.add('is-on');
                bar.append(mark);
                // With one mind picked, this can be marked as where the two of them first met.
                if (s.mind && s.mind !== who) {
                    const here = isMeeting(c.store, sceneKey, s.mind, who);
                    const meet = button(here ? 'First meeting: take the mark off' : `Where ${c.nameOf(s.mind)} and ${aboutName} first met`, () => { markMeetingByHand(sceneKey, s.mind, who, !here); c.redraw(); }, { icon: 'fa-handshake' });
                    meet.dataset.focus = `meeting ${sceneKey}`;
                    bar.append(meet);
                }
            }
            if (aboutParts(mine).total && s.forgetting !== forgetKey) {
                const clear = button(`Clear what ${s.mind ? c.nameOf(s.mind) : 'everyone'} keeps about ${aboutName} here`, () => { s.forgetting = forgetKey; c.redraw(); }, { icon: 'fa-eraser', danger: true });
                clear.dataset.focus = `forget ${forgetKey}`;
                bar.append(clear);
            }
            card.append(bar);
            return row;
        }))]);
        return day;
    }));
    // With one mind picked and no first meeting of the two in the story: an optional row to write it (Jessica, Jan 1).
    if (s.mind && s.mind !== who && ![...meets.values()].some(ids => ids.includes(s.mind))) {
        // On the line like a day of its own, where their story starts.
        const label = el('div', 'snpc-cog-tl-when');
        label.append(el('b', '', 'First meeting'), el('small', 'notes', 'not in the story yet'));
        const day = rowsBox('snpc-cog-tl-day is-meet-day', [label, rowsBox('snpc-cog-tl-list', [meetingToAdd(c, s.mind, who)])]);
        if (s.order === 'new' && shown.length === list.length) box.append(day); else box.prepend(day);
    }
    if (shown.length < list.length) {
        const more = press('snpc-cog-more-btn', `more ${key}`, () => { s.more[key] = true; c.redraw(); });
        more.textContent = `Show ${list.length - shown.length} more scenes`;
        box.append(more);
    }
    return box;
}

/**
 * One part of a person's page, under a heading that folds it (Jessica, Jan 1: "collapsible sections, to make it easier to read").
 * body: made only when it is open. What was opened or folded stays so for that person.
 */
function section(c, id, { className, title, small = '', count = null, iconName = '', titleTag = 'b', open: first = true }, body) {
    const s = S;
    const key = `section ${c.about} ${id}`;
    const open = s.folds[key] ?? first;
    const box = rowsBox(`${className} snpc-cog-section${open ? ' is-open' : ''}`, []);
    const head = press('snpc-cog-section-head', `section ${id}`, () => { s.folds[key] = !open; c.redraw(); });
    head.setAttribute('aria-expanded', String(open));
    const words = el('span', 'snpc-cog-section-words');
    words.append(el(titleTag, titleTag === 'b' ? 'snpc-cog-panel-title' : 'snpc-cog-sub-title', title));
    if (small) words.append(el('small', 'notes', small));
    if (iconName) head.append(icon(iconName));
    head.append(words);
    if (count !== null) head.append(el('span', 'snpc-cog-fold-count', String(count)));
    head.append(icon(open ? 'fa-chevron-down' : 'fa-chevron-right'));
    box.append(head);
    if (open) box.append(...body().filter(Boolean));
    return box;
}

/**
 * The secrets on a person's page: the ones they keep, and the ones about them that others keep. With one mind shown, only what
 * that mind keeps or knows. Each opens into its card, to edit or delete it there (Jessica, Jan 1).
 */
function secretsOf(c, who) {
    const s = S;
    const canon = c.canon;
    const ids = new Set();
    for (const e of c.laid.entries) if (e.kind === 'secret' && e.ev && (e.who === who || e.about.includes(who))) ids.add(e.ev.id);
    for (const ev of c.store.events) if (ev.secret && [...(ev.secret.owners || []), ...(ev.participants || [])].map(canon).includes(who)) ids.add(ev.id);
    let list = c.store.events.filter(ev => ids.has(ev.id));
    if (s.mind) list = list.filter(ev => (ev.secret.owners || []).map(canon).includes(s.mind) || c.store.knowledge.some(k => k.event_id === ev.id && canon(k.holder) === s.mind && k.status === 'current'));
    const keeps = list.filter(ev => (ev.secret.owners || []).map(canon).includes(who)).sort((a, b) => b.story_order - a.story_order);
    const others = list.filter(ev => !keeps.includes(ev)).sort((a, b) => b.story_order - a.story_order);
    return { keeps, others, total: list.length };
}

function secretRow(c, ev) {
    const where = new Map();
    for (const sc of c.laid.scenes.values()) for (const x of sc.events) where.set(x.id, sc.key ? sc.name : '');
    const keep = shortNames((ev.secret.owners || []).map(id => c.nameOf(c.canon(id))), 4);
    const from = ev.source?.type === 'hand' ? 'written by you' : ev.source?.type === 'kin' ? 'from the Family tree' : '';
    return line(c, `event:${ev.id}`, {
        title: ev.summary || '(no words)', meta: join(keep ? `kept by ${keep}` : '', where.get(ev.id) || 'no scene', from),
        badge: ev.truth !== 'true' ? (ev.truth === 'false' ? 'not true' : 'unsure') : '', badgeClass: 'is-untrue',
    }, () => c.cards.event(ev));
}

function aboutPage(c, entries) {
    const s = S;
    const who = c.about;
    const back = backButton(c, 'All people');
    if (who === null) return [el('p', 'notes', 'Pick someone.')];
    // Whose mind it is and who it is about, both in words (Jessica, Dec 31); the gold bar under the faces says it again.
    const title = s.mind ? `${who ? c.nameOf(who) : 'About nobody else'}, in ${c.nameOf(s.mind)}'s mind` : who ? `Everything kept about ${c.nameOf(who)}` : 'About nobody else';
    const head = pageHead(title, join(who ? groupOf(c, who) : '', 'press a heading to fold it'));
    const out = [back, head];
    const name = s.mind ? c.nameOf(s.mind) : '';
    const about = who ? c.nameOf(who) : 'nobody else';
    // Who is close to them, round them, in place of the row of faces and the bar that said whose mind it is (Jessica, Jan 1).
    if (who) out.push(orbitSection(c, who));
    else out.push(lensBar(c, `Showing what this mind holds about ${about}`, s.mind ? `These are ${name}'s memories and beliefs.` : 'Everyone\'s memories and beliefs.'));
    const views = who ? entries.filter(e => e.kind === 'relationship').filter((e, i, all) => all.findIndex(x => x.r.id === e.r.id) === i) : [];
    if (views.length) {
        out.push(section(c, 'seen', { className: 'snpc-cog-happened', title: 'Seen now as', small: `How each person sees ${about} today`, count: views.length },
            () => firstOf(c, `about ${who} views`, views, 8, e => line(c, `view:${e.r.id}`, { ...wordsOf(c, e), title: `${c.fullName(e.who)}: ${e.r.status || 'no status yet'}` }, () => c.cards.entry(e, e.who)))));
    }
    if (who) {
        const sec = secretsOf(c, who);
        out.push(section(c, 'secrets', { className: 'snpc-cog-panel snpc-cog-secrets', title: 'Secrets', small: s.mind ? `What ${name} keeps or knows` : `What ${about} keeps, and what others keep about ${about}. Press one to edit or delete it.`, count: sec.total, iconName: 'fa-user-secret' }, () => {
            const add = button(`Add a secret ${isPlayerId(who) ? 'you keep' : `${about} keeps`}`, () => { Object.assign(s, { adding: { kind: 'secret', who, find: '', scene: '' }, page: true }); c.redraw(); toPage(c); }, { icon: 'fa-plus' });
            add.dataset.focus = 'add secret';
            const parts = [];
            if (sec.keeps.length) parts.push(el('h5', 'snpc-cog-sub-title', isPlayerId(who) ? 'Kept by you' : `Kept by ${about}`), ...firstOf(c, `secrets ${who} keeps`, sec.keeps, 8, ev => secretRow(c, ev), 'more secrets'));
            if (sec.others.length) parts.push(el('h5', 'snpc-cog-sub-title', `About ${about}, kept by others`), ...firstOf(c, `secrets ${who} others`, sec.others, 8, ev => secretRow(c, ev), 'more secrets'));
            if (!sec.total) parts.push(el('p', 'notes', s.mind ? `${name} keeps or knows no secret about ${about}.` : `No secrets about ${about} yet.`));
            return [...parts, add];
        }));
    }
    const rest = entries.filter(e => e.kind !== 'relationship');
    const scenes = new Map();
    for (const e of rest) { if (!scenes.has(e.scene)) scenes.set(e.scene, []); scenes.get(e.scene).push(e); }
    // As in the list of scenes: what has none comes last.
    const list = [...scenes].sort((a, b) => Number(!a[0]) - Number(!b[0]));
    // A heading of its own, so the scenes read apart from how everyone sees them now (Jessica, Dec 31), then the scenes as a timeline.
    if (list.length) {
        const kept = list.reduce((n, [, mine]) => n + mine.length, 0);
        out.push(section(c, 'scenes', { className: 'snpc-cog-about-scenes', titleTag: 'h5', title: s.mind ? `Scenes in ${name}'s mind about ${about}` : `Scenes with ${about}`, small: join(counted(list.length, 'scene', 'scenes'), `${kept} kept`, s.order === 'new' ? 'newest first' : ''), iconName: 'fa-timeline' },
            () => [timeline(c, who, list)]));
    }
    if (!entries.length && !(who && secretsOf(c, who).total)) out.push(el('p', 'notes', 'Nothing here fits.'));
    return out;
}

/* ---- the page ---------------------------------------------------------------------------- */

const phone = () => Boolean(globalThis.matchMedia?.('(max-width: 700px)').matches);
/** Brings the top of the Minds page into view. */
function toTop(c) { setTimeout(() => c.view.querySelector('.snpc-cog-who')?.scrollIntoView?.({ block: 'nearest' }), 0); }
/** After a pick in the list: on a phone the page takes the list's place, so it starts from its top. */
function toPage(c) { if (phone()) setTimeout(() => c.view.querySelector('.snpc-cog-page')?.scrollIntoView?.({ block: 'start' }), 0); }

/** Goes where another part of WorldKit asked for, now that the entries are laid out. */
function goWanted(c) {
    const s = S;
    const w = wanted;
    wanted = null;
    const who = w.who ? c.canon(w.who) : '';
    // A person, when they have something here or a card; else everyone's.
    const mind = who && (c.roster.has(who) || c.laid.entries.some(e => isIn(e, who))) ? who : '';
    Object.assign(s, { by: 'activity', mind, picking: false, adding: false, query: '', kind: '', order: 'new', filters: {}, page: false });
    // What others hold about someone, whoever they are.
    if (w.about) { Object.assign(s, { by: 'character', mind: '', about: c.canon(w.about), page: true }); return; }
    const found = w.id ? findRecord(c.laid, w.kind, w.id, mind) : null;
    const key = found?.scene ?? (typeof w.scene === 'string' && c.laid.scenes.has(w.scene) ? w.scene : Number.isInteger(w.messageId) ? sceneOfMessage(c.laid, w.messageId) : null);
    if (key === null || key === undefined) { s.scene = null; return; }
    s.scene = key;
    s.page = true;
    if (found?.entry) {
        const e = c.laid.entries.find(x => x.key === found.entry);
        // The record belongs to someone else: their mind cannot show it, everyone's can.
        if (e && mind && !isIn(e, mind)) s.mind = '';
        s.open.add(found.entry);
        s.more = {};
        if (e) s.folds[`${key} ${e.who}`] = true;
        const list = e ? c.laid.scenes.get(key).entries.filter(x => x.who === e.who && x.kind === e.kind) : [];
        if (list.length > ROWS_FIRST) s.more[`${key} ${e.who} ${e.kind}`] = s.more[`${key} ${s.mind} ${e.kind}`] = true;
        if (!e) s.more[`${key} events`] = true;
        setTimeout(() => c.view.querySelector(`[data-focus="entry ${globalThis.CSS?.escape ? CSS.escape(found.entry) : found.entry}"]`)?.scrollIntoView?.({ block: 'center' }), 0);
    }
}

/**
 * Draws the Minds page into `body`.
 * @param {HTMLElement} body a data-morph box
 * @param {object} ctx { view, store, roster, people, redraw, later, cards: { entry(e, who), event(ev) }, openRecord(from, until), savePerson(id), forgetPerson(id) }
 */
export function renderMinds(body, ctx) {
    const s = state();
    const c = context(ctx);
    if (wanted) goWanted(c);
    // Forgotten in this chat, or a card that is gone: back to everyone.
    if (s.mind) s.mind = c.canon(s.mind);
    if (s.mind && !c.roster.has(s.mind) && !c.laid.entries.some(e => isIn(e, s.mind))) s.mind = '';
    c.mind = s.mind;
    if (s.scene !== null && !c.laid.scenes.has(s.scene)) s.scene = null;
    const o = { who: s.mind, kind: s.kind, filters: s.filters, order: s.order, query: s.query, canon: c.canon, o: c.o, textOf: (x) => textOf(c, x) };
    const scenes = s.by === 'activity' || s.scene === null ? listScenes(c.laid, o) : [];
    c.scene = s.scene ?? scenes[0]?.scene.key ?? null;
    c.about = null;

    if (s.writing && !s.mind) s.writing = '';
    // Looking for someone who was not there, or adding someone, belongs to the scene page.
    if (s.by !== 'activity') Object.assign(s, { picking: false, joining: null });

    let page;
    let people = [];
    if (s.by === 'activity') page = scenePage(c, scenes);
    else {
        let entries = narrow(c.laid.entries, o);
        if (s.mind) entries = onePerPair(entries, s.mind).map(e => (e.kind === 'relationship' && e.who !== s.mind ? { ...e, about: [e.who] } : { ...e, about: e.about.filter(p => p !== s.mind).concat(e.who && e.who !== s.mind && !e.about.includes(e.who) ? [e.who] : []) }));
        if (s.query) {
            // A name that fits keeps all about them; else the entries that hold the words.
            const all = aboutWhom(entries);
            const named = new Set(all.filter(p => matchesQuery(`${c.nameOf(p.id)} ${groupOf(c, p.id)}`, s.query)).map(p => p.id));
            entries = entries.map(e => (matchesQuery(textOf(c, e), s.query) ? e : { ...e, about: e.about.filter(p => named.has(p)), out: !e.about.some(p => named.has(p)) })).filter(e => !e.out);
            people = aboutWhom(entries).sort((a, b) => Number(named.has(b.id)) - Number(named.has(a.id)));
        } else people = aboutWhom(entries);
        c.about = s.about ?? people[0]?.id ?? null;
        page = aboutPage(c, arrange(entries.filter(e => (c.about ? e.about.includes(c.about) : !e.about.length)), s.order, c.o));
    }
    if (s.adding) page = addPage(c);
    const two = rowsBox(`snpc-cog-scenes${s.page ? ' is-page' : ''}`, [spine(c, { scenes, people }), rowsBox('snpc-cog-page', page)]);
    body.append(two);
}

/* ---- on a character's page ----------------------------------------------------------------- */

/**
 * The lower half of a character's Mind tab: what they know and what they left unfinished, each opening into its card. Their memories are
 * above it (ui-profile-memories.js).
 */
export function renderPersonMind(body, ctx, who) {
    const s = state();
    const c = context(ctx);
    c.mind = '';
    c.about = who;
    // What is theirs: a promise between two others that they only know of is not their unfinished business.
    const mine = c.laid.entries.filter(e => (e.kind === 'loop' ? [e.r.owes, e.r.to].filter(Boolean).map(c.canon).includes(who) || (!e.r.owes && e.who === who) : e.who === who));
    const name = c.nameOf(who);
    const q = s.personFind || '';
    const fits = (e) => !q.trim() || matchesQuery(textOf(c, e), q);
    const newest = (a, b) => (b.r.story_order || 0) - (a.r.story_order || 0);
    const known = mine.filter(e => e.kind === 'knowledge').sort(newest);
    const open = mine.filter(e => e.kind === 'loop' && e.r.status === 'open').sort(newest);
    if (known.length + open.length > 12) {
        const find = el('input', 'text_pole snpc-cog-person-find');
        find.type = 'search';
        find.placeholder = `Find something ${name} knows`;
        find.setAttribute('aria-label', find.placeholder);
        find.dataset.focus = 'person find';
        find.value = q;
        find.addEventListener('input', () => { s.personFind = find.value; c.later(); });
        body.append(find);
    }
    const part = (id, title, small, list, none) => section(c, `person ${id}`, { className: 'snpc-cog-panel', title, small, count: list.filter(fits).length, open: id === 'knows' ? Boolean(q) : true },
        () => (list.some(fits) ? firstOf(c, `person ${who} ${id}`, list.filter(fits), 12, e => entryLine(c, e)) : [el('p', 'notes', q ? 'Nothing here fits.' : none)]));
    body.append(part('open', 'Unfinished business', 'Promises, debts and plans still open', open, 'Nothing left open.'), part('knows', `What ${name} knows`, 'Secrets have their own tab', known.filter(e => !e.ev?.secret), 'Nothing yet.'));
}
