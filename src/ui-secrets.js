import { addSecretByHand } from './cognition.js';
import { isPlayerId } from './cognition-store-core.js';
import { matchesQuery } from './cognition-scenes-core.js';
import { shortNames } from './cognition-group-core.js';
import { button, buildForm, SECRET_FIELDS } from './ui-cognition-form.js';
import { context, face, line, firstOf } from './ui-cognition-scenes.js';
import { secretsIn, secretsOfPerson } from './cognition-secrets-core.js';

/**
 * The Secrets page and the Secrets tab of a character (fork). Secrets have a place of their own, apart from the timeline, so one is found
 * and changed without knowing which scene it came from (Jessica, Jan 1). Each opens into the same card as everywhere else: edit it, say who
 * knows, delete it, or open its scene on the timeline. Which secrets belong to whom is in cognition-secrets-core.js.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** What is typed, picked and being written, per chat. */
let P = { chat: null, query: '', who: '', order: 'new', adding: '' };
const FIRST = 20;

function row(c, s, { openTimeline }) {
    const { ev } = s;
    const keep = s.keepers.map(c.nameOf);
    const know = s.knowers.map(c.nameOf);
    const box = line(c, `event:${ev.id}`, {
        title: ev.summary || '(no words)',
        meta: [keep.length ? `Kept by ${shortNames(keep, 3)}` : 'Kept by nobody', know.length ? `known to ${shortNames(know, 3)}` : 'nobody else knows', [ev.place, ev.date].filter(Boolean).join(', '), ev.source?.type === 'kin' ? 'from the family tree' : ''].filter(Boolean).join(' · '),
        badge: ev.truth !== 'true' ? (ev.truth === 'false' ? 'not true' : 'unsure') : '', badgeClass: 'is-untrue',
    }, () => {
        const card = c.cards.event(ev);
        card.querySelector('.snpc-cog-acts')?.prepend(button('Open in the timeline', () => openTimeline({ kind: 'secret', id: ev.id }), { icon: 'fa-clock-rotate-left', title: 'The scene this secret is from' }));
        return card;
    });
    box.classList.add('snpc-sec-row');
    const faces = el('span', 'snpc-sec-faces');
    faces.append(...s.keepers.slice(0, 3).map(id => face(c, id)));
    box.querySelector('.snpc-cog-entry-head')?.prepend(faces);
    return box;
}

/** The form for a new one, open under its button. who: who keeps it, when it is added from a character. */
function addForm(c, who, redraw) {
    const host = el('div', 'snpc-cog-editing');
    const close = () => { P.adding = ''; host.remove(); redraw(); };
    host.append(el('b', '', 'A new secret'), buildForm(SECRET_FIELDS, { kind: 'event', truth: 'true', owners: who ? [who] : [], participants: who ? [who] : [] }, {
        people: c.people, saveLabel: 'Add', onCancel: close,
        onSave: (data) => {
            if (!data.summary) throw new Error('Write what the secret is first.');
            if (!data.owners.length && !who) throw new Error('Say whose secret it is, near the bottom.');
            addSecretByHand(data, who);
            close();
        },
    }));
    return host;
}

const heading = (title, n) => { const h = el('h5', 'snpc-cog-sub-title', title); h.append(el('span', 'snpc-cog-fold-count', String(n))); return h; };

/**
 * @param {HTMLElement} body a data-morph box
 * @param {object} ctx as renderMinds has it, and openTimeline(target); `who`: a person, for their own tab
 */
export function renderSecrets(body, ctx) {
    const c = context(ctx);
    c.mind = '';
    const chat = ctx.chatId;
    if (P.chat !== chat) P = { chat, query: '', who: '', order: 'new', adding: '' };
    const redraw = ctx.redraw;
    const own = ctx.who || '';
    const all = secretsIn(c.store, c.canon);
    const text = (s) => [s.ev.summary, s.ev.narrative, s.ev.place, s.ev.date, ...s.keepers.map(c.nameOf), ...s.knowers.map(c.nameOf)].join(' ');
    const fits = (s) => !P.query.trim() || matchesQuery(text(s), P.query);
    const addKey = `new ${own}`;

    const bar = el('div', 'snpc-cog-bar snpc-sec-bar');
    const total = own ? Object.values(secretsOfPerson(all, own)).flat().length : all.length;
    if (!own || total > 8) {
        const find = el('input', 'text_pole snpc-sec-find');
        find.type = 'search';
        find.placeholder = 'Find a secret, or a name';
        find.setAttribute('aria-label', 'Find a secret, or a name');
        find.dataset.focus = 'secrets find';
        find.value = P.query;
        find.addEventListener('input', () => { P.query = find.value; ctx.later(); });
        bar.append(find);
    }
    if (!own) {
        const whose = el('select', 'text_pole');
        whose.setAttribute('aria-label', 'Whose secrets');
        whose.dataset.focus = 'secrets whose';
        const count = new Map();
        for (const s of all) for (const id of s.keepers) count.set(id, (count.get(id) || 0) + 1);
        if (P.who && !count.has(P.who)) P.who = '';
        whose.append(new Option(`Everyone's secrets (${all.length})`, ''));
        for (const [id, n] of [...count].sort((a, b) => c.nameOf(a[0]).localeCompare(c.nameOf(b[0])))) whose.append(new Option(`${c.fullName(id)} (${n})`, id));
        whose.value = P.who;
        whose.addEventListener('change', () => { P.who = whose.value; redraw(); });
        const order = el('select', 'text_pole');
        order.setAttribute('aria-label', 'In what order');
        order.dataset.focus = 'secrets order';
        order.append(new Option('Newest first', 'new'), new Option('Oldest first', 'old'), new Option('Fewest who know', 'few'));
        order.value = P.order;
        order.addEventListener('change', () => { P.order = order.value; redraw(); });
        bar.append(whose, order);
    }
    const add = button(own ? `Add a secret ${isPlayerId(own) ? 'you keep' : `${c.nameOf(own)} keeps`}` : 'Add a secret', () => { P.adding = addKey; redraw(); }, { icon: 'fa-plus' });
    add.dataset.focus = 'secrets add';
    bar.append(add);
    body.append(bar);
    if (P.adding === addKey) body.append(addForm(c, own, redraw));

    const sorted = (list) => [...list].sort(P.order === 'old' && !own ? (a, b) => a.ev.story_order - b.ev.story_order : P.order === 'few' && !own ? (a, b) => a.knowers.length - b.knowers.length || b.ev.story_order - a.ev.story_order : (a, b) => b.ev.story_order - a.ev.story_order);
    const draw = (key, list) => firstOf(c, `secrets page ${key} ${P.who}`, sorted(list), FIRST, s => row(c, s, ctx), 'more secrets');
    if (!own) {
        const list = all.filter(s => (!P.who || s.keepers.includes(P.who)) && fits(s));
        body.append(...draw('all', list));
        if (!list.length) body.append(el('p', 'notes', all.length ? 'No secret fits.' : 'No secrets in this chat yet. The story adds them as it goes, or add one yourself.'));
        return;
    }
    const name = c.nameOf(own);
    const mine = secretsOfPerson(all, own);
    let shown = 0;
    for (const [key, title] of [['keeps', isPlayerId(own) ? 'Kept by you' : `Kept by ${name}`], ['knows', `Others' secrets ${name} knows`], ['about', `About ${name}, kept from them`]]) {
        const list = mine[key].filter(fits);
        if (!list.length) continue;
        shown += list.length;
        body.append(heading(title, list.length), ...draw(`${own} ${key}`, list));
    }
    if (!shown) body.append(el('p', 'notes', total ? 'No secret fits.' : `${name} keeps no secrets in this chat, and knows of none.`));
}
