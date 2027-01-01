import { Popup } from '../../../../popup.js';
import { cognitionSettings, cognitionStore } from './cognition.js';
import { getSettings } from './settings.js';
import {
    PARENT_KINDS, PARTNER_KINDS, ensurePerson, personKey, personOf, kinNames, parentProblem,
    normalizeParentLink, normalizePartnerLink, relativesOf, kinLabel, removePerson, groupView, personView, groupCircles,
} from './cognition-kin-core.js';
import { normalizeCircle, circleById, canNest, pathOf, setMember, removeCircle, renameCircle, membersOf, countsIn, isFormer, rankedMembers } from './cognition-circles-core.js';
import { canonWorld, chatWorld, cardsOf, storyChanges, worldList, chatStandings, chatReputations, forgetStandingOf } from './cognition-kin.js';
import { tiesOfGroup } from './cognition-group-tie-core.js';
import { standingKey, standingGoWarning, standingLine } from './cognition-standing-core.js';
import { friendsBox, tiesInShort, reputationBox, resetStandingBox } from './ui-cognition-standing.js';
import { reputationGoWarning } from './cognition-reputation-core.js';
import { treeLayout, circleLayout, circleBoard, portraitSpots, initials, removeWarning, CIRCLES } from './cognition-kin-layout-core.js';
import { changeCanon, linkEditor, canonLabel, chatCopySwitch, storyChangeList } from './ui-cognition-kin.js';
import { personPicker } from './ui-cognition-pick.js';
import { isUnlisted } from './cognition-pick-core.js';
import { circleNoteText } from './cognition-kin-recall-core.js';
import { pinchToZoom } from './pinch-zoom.js';
import { addRelative, nameUnknown, throughOptions, unknownWhat } from './cognition-kin-add-core.js';
import { exportKinPart, importKinPart } from './cognition-kin.js';
import { secretBetween, truthLine } from './cognition-kin-secret-core.js';
import { openSecretPanel, closeSecret, secretOpen, secretPeople, pickForSecret, secretPanel, secretList } from './ui-cognition-secret.js';
import { fillPrompt, parseFillReply, fillSuggestions, applyFill } from './cognition-kin-fill-core.js';
import { describeBadReply } from './cognition-extract-core.js';
import { readLoreEntry } from './character-fill.js';
import { requestOnConnection } from './connections.js';
import {
    conflictsOf, conflictSentence, conflictBetween, conflictsGoWarning,
} from './cognition-conflicts-core.js';

/**
 * WorldKit Cognition: the Family tree and Circles tabs (fork).
 *
 * Family tree: everyone in the one tree on one chart (a group filter narrows it), a generation to a row, with zoom. Press
 * someone to see their family and add to it; anyone in the cast can be added with a search, and
 * someone with no card by name.
 *
 * Circles: each small circle is its members' portraits around its name; a big one (more than
 * eight people, or holding other circles) is a thick ring with its smaller circles inside. Press
 * a circle to change it or its members; Open goes inside a ring. Removing one always asks first.
 *
 * Both edit the tree's canon, which every chat starts from. The layout rules are in
 * cognition-kin-layout-core.js; none of this reaches the story model.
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
    if (icon) b.append(el('i', `fa-solid ${icon}`));
    if (text) b.append(el('span', '', text));
    b.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        b.disabled = true;
        try { await run(); } catch (err) { globalThis.toastr?.error(String(err?.message || err), 'WorldKit'); } finally { b.disabled = false; }
    });
    return b;
}

const KIND_WORDS = {
    birth: 'birth', adoptive: 'adoptive', step: 'step', guardian: 'guardian',
    spouse: 'married', partner: 'partners', engaged: 'engaged', ex: 'separated', widowed: 'widowed',
};
const CLOSE_RELS = ['parent', 'stepparent', 'partner', 'sibling', 'half', 'stepsibling', 'child', 'stepchild', 'grandparent', 'grandchild', 'auntuncle', 'nibling', 'cousin'];

/* ---- shared --------------------------------------------------------------------------------- */

/**
 * Press and drag on a board to move it, like a map. A press on a card, a button or a box still
 * works as usual, and the click that ends a drag does not count as a press.
 */
function dragToPan(viewport) {
    let start = null;
    let moved = false;
    viewport.classList.add('is-pannable');
    let endedAt = 0;
    viewport.addEventListener('pointerdown', (e) => {
        moved = false;
        // A finger is the browser's to scroll with, and two are a pinch (pinchToZoom).
        if (e.pointerType === 'touch') return;
        if (e.button !== 0 || e.target.closest?.('button, input, select, textarea, a, summary, label')) return;
        start = { x: e.clientX, y: e.clientY, left: viewport.scrollLeft, top: viewport.scrollTop, id: e.pointerId };
        moved = false;
    });
    viewport.addEventListener('pointermove', (e) => {
        if (!start || e.pointerId !== start.id) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved) { moved = true; viewport.classList.add('is-panning'); try { viewport.setPointerCapture?.(e.pointerId); } catch { /* not every browser */ } }
        viewport.scrollLeft = start.left - dx;
        viewport.scrollTop = start.top - dy;
        e.preventDefault();
    });
    const end = (e) => {
        if (!start || (e && e.pointerId !== start.id)) return;
        start = null;
        if (moved) endedAt = Date.now();
        viewport.classList.remove('is-panning');
    };
    viewport.addEventListener('pointerup', end);
    viewport.addEventListener('pointercancel', end);
    // The click that ends a drag lands on whatever was under the pointer: it is not a press.
    viewport.addEventListener('click', (e) => {
        if (moved && Date.now() - endedAt < 400) { e.stopPropagation(); e.preventDefault(); }
        moved = false;
    }, true);
}


/** Everyone is in one tree; the group filter (a character's category) only narrows what shows. */
let group = null;
const EVERYONE = '\u0000everyone';

/** The one tree's key: the tabs always edit the whole tree. */
function shownWorld() { return ''; }

/** The group the tabs show, or null for everyone. */
function shownGroup() {
    if (group !== null && group !== '' && !worldList().includes(group)) group = null;
    return group;
}

function worldPicker(ctx, extra = []) {
    const bar = el('div', 'snpc-cog-bar snpc-ft-top');
    const pick = el('select', 'text_pole');
    pick.title = 'Everyone is in one tree. Pick a category to show only its people and their close family.';
    pick.append(new Option('Everyone', EVERYONE));
    for (const g of worldList()) pick.append(new Option(g, g));
    if ((getSettings().characters || []).some(c => c?.id && !c.category)) pick.append(new Option('No category', ''));
    const now = shownGroup();
    pick.value = now === null ? EVERYONE : now;
    pick.addEventListener('change', () => { group = pick.value === EVERYONE ? null : pick.value; famOf = ''; famSel = ''; famEdit = ''; crSel = ''; crFocus = ''; crFind = ''; ctx.redraw(); });
    bar.append(el('span', 'notes', 'Category:'), pick, ...extra);
    return bar;
}

/** Everyone a search can offer: every card, then the people of its tree with no card. */
function sourceFor(w, rec, ctx) {
    const cards = cardsOf(w);
    const people = cards.map(c => ({ id: personKey(c.id, c.name), name: c.name, aliases: c.aliases || [] }));
    for (const p of rec.people) if (!p.id) people.push({ id: p.key, name: p.name });
    const first = [...(ctx?.people?.first || [])].map(id => cards.find(c => c.id === id)).filter(Boolean).map(c => personKey(c.id, c.name));
    const { nameOf } = kinNames(rec, cards);
    return { people, first, nameOf: (id) => nameOf(id) || people.find(p => p.id === id)?.name || (isUnlisted(id) ? id.slice(id.indexOf(':') + 1) : '') };
}

/** A picked value as a person of `rec`, added when new: a card, a person with no card, or a typed name. */
function takePick(w, rec, value) {
    if (!value) return null;
    if (isUnlisted(value)) {
        const name = value.slice(value.indexOf(':') + 1).trim();
        const card = cardsOf(w).find(c => c.name.toLowerCase() === name.toLowerCase());
        return ensurePerson(rec, card ? { id: card.id, name: card.name } : { name });
    }
    const had = personOf(rec, value);
    if (had) return had;
    const card = cardsOf(w).find(c => personKey(c.id, c.name) === value);
    return card ? ensurePerson(rec, { id: card.id, name: card.name }) : null;
}

/** A round portrait: the card's picture, or initials; dashed for someone with no card. */
function portrait(w, rec, key, nameOf, size = 36) {
    const p = personOf(rec, key);
    const card = p?.id ? cardsOf(w).find(c => c.id === p.id) : (key.startsWith('c:') ? cardsOf(w).find(c => `c:${c.id}` === key) : null);
    const name = nameOf(key) || p?.name || '';
    const box = el('span', `snpc-portrait${card ? '' : ' is-nocard'}${p?.died ? ' is-died' : ''}`);
    box.style.width = box.style.height = `${size}px`;
    box.style.fontSize = `${Math.round(size * 0.34)}px`;
    const letters = el('span', 'snpc-portrait-initials', initials(name));
    box.append(letters);
    if (card?.imageUrl) {
        const img = el('img');
        img.alt = '';
        img.loading = 'lazy';
        img.src = card.imageUrl;
        img.addEventListener('error', () => img.remove());
        box.append(img);
    }
    return box;
}

/* ---- the Family tree tab ------------------------------------------------------------------- */

let famSel = '';
let famEdit = '';
/** How far the tree is zoomed, and who sets it: 'auto' (fits by itself, never too small to read), 'all' (everyone in view) or 'hand'. */
let famZoom = 1;
let famFit = 'auto';
/** The smallest the tree gets by itself. */
const READABLE = 0.75;
/** How wide the tree's view was last, for the first drawing of the next one. */
let famRoom = 0;
/** What the last chart showed, to bring whoever is picked into view only when that changes. */
let famShown = '';
/** What a secret just saved came to, shown until something else is picked. */
let famSaid = { key: '', text: '' };
/** The panel to bring into view after the next drawing (it sits under the tree on a phone). */
let famToPanel = false;
/** A note to show once under the Add form (unknown people made in between). */
let famNote = '';
/** Suggestions read from a character's lore: { key, busy, list, ticked: Set, said }. */
let famFill = null;
let famView = 'canon';
let famScroll = { left: 0, top: 0, key: null };
/** Whose family the tree shows ('' for the group's or everyone's), and how far it reaches: 'near' or 'all'. */
let famOf = '';
let famReach = 'near';

function showFamilyOf(key, ctx) {
    famOf = key;
    famScroll = { left: 0, top: 0, key: null };
    if (key) { group = null; famFit = 'auto'; }
    ctx.redraw();
}

/** "Family of": one person's family instead of a whole group. */
function familyOfPicker(rec, nameOf, ctx) {
    const linked = new Set([...rec.parents.flatMap(l => [l.parent, l.child]), ...rec.partners.flatMap(l => [l.a, l.b])]);
    const people = rec.people.filter(p => linked.has(p.key) && !p.unknown).map(p => ({ key: p.key, name: nameOf(p.key) })).sort((a, b) => a.name.localeCompare(b.name));
    if (famOf && !people.some(p => p.key === famOf)) famOf = '';
    const who = el('select', 'text_pole');
    who.title = 'Show only one person\'s family';
    who.setAttribute('aria-label', 'Family of');
    who.append(new Option('Anyone', ''));
    for (const p of people) who.append(new Option(p.name, p.key));
    who.value = famOf;
    who.addEventListener('change', () => { famSel = who.value; famEdit = ''; showFamilyOf(who.value, ctx); });
    const reach = el('select', 'text_pole');
    reach.title = 'Close family: parents, siblings, children, grandparents, aunts, uncles and cousins. Everyone related: whoever is joined to them by any chain of family links.';
    reach.setAttribute('aria-label', 'How much of the family');
    reach.append(new Option('Close family', 'near'), new Option('Everyone related', 'all'));
    reach.value = famReach;
    reach.hidden = !famOf;
    reach.addEventListener('change', () => { famReach = reach.value; showFamilyOf(famOf, ctx); });
    return [el('span', 'notes', 'Family of:'), who, reach];
}

/** An unknown person's name without whom they belong to, which the lines show: "Unknown parent". */
const shortUnknown = (name) => name.replace(/^(Unknown .+?) (?:of|in) .+$/, '$1');

/** What a secret line keeps, and who knows. */
function secretTitle(rec, line, nameOf) {
    const id = line.linkIds[0];
    const s = [...rec.parents, ...rec.partners].find(l => l.id === id) || (rec.pairSecrets || []).find(x => x.id === id);
    if (!s) return 'Secret';
    const [a, b] = [s.a || s.child, s.b || s.parent];
    const known = (s.secret || s).knownBy.map(nameOf).filter(Boolean).join(', ');
    return `Secret: ${truthLine(rec, a, b, nameOf)} Known by ${known || 'nobody'}.`;
}

/** Draws a chart from treeLayout into `inner`. */
function drawTree(inner, L, { w, rec, nameOf, ctx }) {
    // Each family that is not joined to another sits apart, under its name.
    for (const f of L.families || []) {
        const band = el('div', `snpc-ft-family${f.picked ? '' : ' is-default'}`);
        band.style.left = `${f.x}px`;
        band.style.top = `${f.y}px`;
        band.style.width = `${f.width}px`;
        band.style.height = `${f.height}px`;
        const label = el('button', 'snpc-ft-family-name', f.name);
        label.type = 'button';
        label.title = f.picked ? 'Press to rename this family' : 'Press to pick a name for this family';
        if (famView === 'canon') {
            label.addEventListener('click', async () => {
                const text = await Popup.show.input('Family name', 'What this family is called, such as House Blaiddyd. Leave it empty to go back to the name worked out from its people.', f.picked ? f.name : '');
                if (text === null || text === undefined || text === false) return;
                const pickedName = String(text).trim().slice(0, 60);
                changeCanon(w, (r) => { for (const k of f.keys) { const p = personOf(r, k); if (p) p.family = pickedName; } return true; });
                ctx.redraw();
            });
        } else label.disabled = true;
        band.append(label);
        inner.append(band);
    }

    if (L.nodes.length) {
        const NS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('width', String(L.width));
        svg.setAttribute('height', String(L.height));
        svg.setAttribute('class', 'snpc-ft-lines');
        svg.setAttribute('aria-hidden', 'true');
        for (const line of L.lines) {
            const path = document.createElementNS(NS, 'path');
            path.setAttribute('d', line.points.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' '));
            path.setAttribute('class', `is-${line.style}${line.kind === 'pair' ? ' is-pair' : ''}`);
            if (line.style === 'secret') {
                const t = document.createElementNS(NS, 'title');
                t.textContent = secretTitle(rec, line, nameOf);
                path.append(t);
            }
            svg.append(path);
        }
        inner.append(svg);
        for (const n of L.nodes) {
            const p = personOf(rec, n.key);
            const card = el('button', `snpc-ft-card${p?.id ? '' : ' is-nocard'}${p?.unknown ? ' is-unknown' : ''}${p?.died ? ' is-died' : ''}${(secretOpen() ? secretPeople().includes(n.key) : famSel === n.key) ? ' is-picked' : ''}`);
            card.type = 'button';
            card.style.left = `${n.x}px`;
            card.style.top = `${n.y}px`;
            card.style.width = `${n.w}px`;
            card.style.height = `${n.h}px`;
            const text = el('span', 'snpc-ft-card-text');
            text.append(el('span', 'snpc-ft-card-name', p?.unknown ? shortUnknown(nameOf(n.key)) : nameOf(n.key)));
            const sub = [p?.died ? 'died' : '', p?.unknown || p?.id ? '' : 'no card'].filter(Boolean).join(' · ');
            if (sub) text.append(el('span', 'snpc-ft-card-sub', sub));
            if (!p?.unknown) card.append(portrait(w, rec, n.key, nameOf, 34));
            card.append(text);
            card.title = secretOpen() ? `${nameOf(n.key)}: press to pick for the secret` : `${nameOf(n.key)}: press to see and change this family`;
            card.addEventListener('click', () => {
                if (secretOpen()) { pickForSecret(n.key); famToPanel = true; } else { famSel = n.key; famEdit = ''; }
                ctx.redraw();
            });
            inner.append(card);
        }
    } else {
        inner.append(el('p', 'notes snpc-ft-empty', shownGroup() === null
            ? 'Nobody has family links yet. Pick someone on the right to start the tree.'
            : 'Nobody in this group has family links yet. Pick someone on the right, or show Everyone.'));
    }
}

export function renderFamilyTab(body, ctx) {
    const w = shownWorld(ctx);
    const changes = cognitionStore() ? storyChanges(w) : [];
    if (!changes.length) famView = 'canon';
    const extra = [];
    if (changes.length) {
        for (const [id, label, hint] of [['canon', ...canonLabel()], ['story', `This chat's story (${changes.length})`, 'Canon with what happened in this chat laid over it.']]) {
            const b = el('button', `menu_button snpc-cog-btn${famView === id ? ' is-active' : ''}`, label);
            b.type = 'button';
            b.title = hint;
            b.addEventListener('click', () => { famView = id; famEdit = ''; ctx.redraw(); });
            extra.push(b);
        }
    }
    const canon = canonWorld(w);
    const rec = famView === 'story' ? chatWorld(w).world : canon;
    const cards = cardsOf(w);
    const { nameOf, keyOf } = kinNames(rec, cards);
    body.append(worldPicker(ctx, [...familyOfPicker(rec, nameOf, ctx), ...extra]));
    const copy = chatCopySwitch(ctx.redraw);
    if (copy) body.append(copy);
    if (!cognitionSettings().familyTrees) body.append(el('p', 'notes', 'Family Trees is off in the Cognition settings, so nothing here reaches the story for now.'));

    const shown = famOf ? personView(rec, famOf, famReach) : groupView(rec, cards, shownGroup());
    let L = null;

    const wrap = el('div', 'snpc-ft');
    const chart = el('div', 'snpc-ft-chart');
    const tools = el('div', 'snpc-cog-bar snpc-ft-tools');
    const viewport = el('div', 'snpc-ft-viewport');
    const stage = el('div', 'snpc-ft-stage');
    const inner = el('div', 'snpc-ft-inner');
    const zoomText = el('span', 'snpc-ft-zoom');
    const size = () => {
        stage.style.width = L.nodes.length ? `${L.width * famZoom}px` : '';
        stage.style.height = L.nodes.length ? `${L.height * famZoom}px` : '';
        inner.style.transform = `scale(${famZoom})`;
        zoomText.textContent = `${Math.round(famZoom * 100)}%`;
    };
    const setZoom = (z) => {
        const before = famZoom;
        famZoom = Math.max(0.2, Math.min(2, Math.round(z * 100) / 100));
        // Zoom about the middle of what is shown.
        const cx = (viewport.scrollLeft + viewport.clientWidth / 2) / before;
        const cy = (viewport.scrollTop + viewport.clientHeight / 2) / before;
        size();
        viewport.scrollLeft = cx * famZoom - viewport.clientWidth / 2;
        viewport.scrollTop = cy * famZoom - viewport.clientHeight / 2;
    };
    const byHand = (z) => { famFit = 'hand'; setZoom(z); };
    // Measured with a scroll bar taken off, there or not, so one coming or going never sets the tree out again.
    const roomIn = () => (viewport.isConnected && viewport.clientWidth ? viewport.offsetWidth - 18 : 0);
    const fit = () => {
        if (famFit === 'hand' || !roomIn() || !L.nodes.length) return;
        const whole = Math.min(1, roomIn() / L.width, (viewport.offsetHeight - 18) / L.height);
        setZoom(famFit === 'all' ? whole : Math.max(READABLE, whole));
    };
    tools.append(
        button('fa-user-secret', 'Secret relationship', 'Gives any two people a secret relationship, or changes one', () => {
            const start = famSel && !isUnlisted(famSel) && !personOf(rec, famSel)?.unknown ? famSel : '';
            famView = 'canon';
            openSecretPanel(start);
            famToPanel = true;
            ctx.redraw();
        }, 'is-primary snpc-ft-secret-open'),
        button('fa-minus', '', 'Zoom out', () => byHand(famZoom - 0.1)),
        zoomText,
        button('fa-plus', '', 'Zoom in', () => byHand(famZoom + 0.1)),
        button('fa-expand', 'Fit all', 'Shows the whole tree at once, and keeps it so as the tree changes', () => { famFit = 'all'; fit(); }),
        ...partButtons('tree', ctx),
    );
    const legend = el('span', 'snpc-ft-legend notes');
    for (const [cls, text] of [['is-solid', 'birth or married'], ['is-dashed', 'step, former or late'], ['is-secret', 'secret'], ['is-nocard', 'no card']]) {
        const item = el('span', `snpc-ft-key ${cls}`);
        item.append(el('i'), document.createTextNode(text));
        legend.append(item);
    }
    tools.append(legend);

    /** Sets everyone out for the room there is, and draws the chart. */
    const drawChart = (room) => {
        L = treeLayout(shown, nameOf, { room });
        inner.replaceChildren();
        inner.style.width = `${L.width}px`;
        inner.style.height = `${L.height}px`;
        drawTree(inner, L, { w, rec, nameOf, ctx });
        size();
        fit();
    };
    drawChart(famRoom);
    stage.append(inner);
    viewport.append(stage);
    viewport.addEventListener('scroll', () => { famScroll = { left: viewport.scrollLeft, top: viewport.scrollTop, key: w }; });
    dragToPan(viewport);
    viewport.addEventListener('wheel', (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        byHand(famZoom * (e.deltaY < 0 ? 1.1 : 0.9));
    }, { passive: false });
    pinchToZoom(viewport, { zoom: () => famZoom, setZoom: byHand, min: 0.2, max: 2 });
    chart.append(tools, viewport);

    wrap.append(chart, familySide(ctx, w, canon, rec, nameOf, keyOf));
    body.append(wrap);
    // The tab is drawn off screen and put in place after: the room there is, the zoom that fits and
    // the scroll are settled once it is there, and again when the view gets wider or narrower.
    const back = famScroll.key === w ? { ...famScroll } : null;
    const toPanel = famToPanel;
    famToPanel = false;
    const place = () => {
        const room = roomIn();
        if (!room) return;
        if (Math.abs(room - famRoom) > 2) { famRoom = room; drawChart(room); } else fit();
        if (back) { viewport.scrollLeft = back.left; viewport.scrollTop = back.top; }
        const shows = `${famSel}|${L.width}|${L.nodes.length}|${L.lines.length}`;
        // Nothing picked and never scrolled: the top of the first family, not an empty corner.
        const n = L.nodes.find(x => x.key === famSel) || (back ? null : [...L.nodes].sort((a, b) => a.y - b.y || a.x - b.x)[0]);
        if (n && shows !== famShown) bringIntoView(viewport, n);
        famShown = shows;
    };
    const soon = globalThis.requestAnimationFrame || ((f) => setTimeout(f, 0));
    soon(() => {
        place();
        if (toPanel && wrap.isConnected) wrap.querySelector('.snpc-ft-side')?.scrollIntoView?.({ block: 'nearest' });
        if (!globalThis.ResizeObserver || !viewport.isConnected) return;
        const watch = new ResizeObserver(() => {
            if (!viewport.isConnected) { watch.disconnect(); return; }
            const room = roomIn();
            if (room && Math.abs(room - famRoom) > 2) { famRoom = room; drawChart(room); }
        });
        watch.observe(viewport);
    });
}

/** Scrolls the tree so a card is in view, when it is not. */
function bringIntoView(viewport, n) {
    const [x, y, r, b] = [n.x, n.y, n.x + n.w, n.y + n.h].map(v => v * famZoom);
    if (x < viewport.scrollLeft || r > viewport.scrollLeft + viewport.clientWidth) viewport.scrollLeft = (x + r - viewport.clientWidth) / 2;
    if (y < viewport.scrollTop || b > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = (y + b - viewport.clientHeight) / 2;
}

/** The panel beside the tree: a secret relationship, the person pressed, or adding someone. */
function familySide(ctx, w, canon, rec, nameOf, keyOf) {
    const side = el('aside', 'snpc-ft-side');
    const editable = famView === 'canon';
    const source = sourceFor(w, rec, ctx);
    const secret = (a, b = '') => { famSaid = { key: '', text: '' }; openSecretPanel(a, b); famEdit = ''; famToPanel = true; ctx.redraw(); };

    if (secretOpen() && editable) {
        side.append(secretPanel(source, {
            redraw: () => { famToPanel = secretOpen(); ctx.redraw(); },
            done: (key, said) => { famSel = key; famSaid = { key, text: said }; famToPanel = true; ctx.redraw(); },
            face: (key) => portrait(w, rec, key, (k) => nameOf(k) || source.nameOf(k), 22),
        }));
        return side;
    }
    closeSecret();
    if (famSaid.text && famSaid.key === famSel) side.append(el('p', 'snpc-ft-secret-done', famSaid.text));
    else famSaid = { key: '', text: '' };

    if (!famSel) {
        side.append(el('h4', 'snpc-ft-side-title', 'Add to the tree'));
        side.append(el('p', 'notes', 'Pick anyone in the cast, or type a name for someone with no card. Then add their parents, partners or children.'));
        side.append(personPicker(source, '', {
            allowUnlisted: true, placeholder: 'Type a name…',
            onChange: (v) => {
                if (!v) return;
                if (isUnlisted(v)) {
                    // A name with no card joins the tree once a link is made, so it is kept as typed.
                    famSel = v;
                } else famSel = v;
                famEdit = '';
                ctx.redraw();
            },
        }));
        if (!editable) side.append(el('p', 'notes', 'This is the tree as this chat\'s story has it. Switch to ' + canonLabel()[0] + ' to change it.'));
        else { const all = secretList(nameOf, secret); if (all) side.append(all); }
        return side;
    }

    const typed = isUnlisted(famSel) ? famSel.slice(famSel.indexOf(':') + 1).trim() : '';
    const key = typed ? (keyOf(typed) || personKey('', typed)) : famSel;
    const me = personOf(rec, key);
    const card = cardsOf(w).find(c => personKey(c.id, c.name) === key);
    const name = nameOf(key) || card?.name || typed || '?';
    const head = el('div', 'snpc-ft-side-head');
    head.append(portrait(w, me ? rec : { people: [] }, key, () => name, 44));
    const who = el('div');
    who.append(el('h4', 'snpc-ft-side-title', name));
    who.append(el('span', 'notes', [me?.died ? 'Died' : '', card ? '' : 'No card'].filter(Boolean).join(' · ')));
    head.append(who, button('fa-xmark', '', 'Close', () => { famSel = ''; famEdit = ''; ctx.redraw(); }));
    side.append(head);
    if (editable && !me?.unknown) {
        side.append(button('fa-user-secret', 'Secret relationship', `Gives ${name} a secret relationship with anyone`, () => secret(card ? personKey(card.id, card.name) : me ? key : famSel), 'is-primary'));
    }
    if (me && !me.unknown && famOf !== key && [...rec.parents, ...rec.partners].some(l => [l.parent, l.child, l.a, l.b].includes(key))) {
        side.append(button('fa-filter', 'Show only this family', `The tree shows only ${name}'s family`, () => showFamilyOf(key, ctx)));
    } else if (famOf === key) side.append(button('fa-filter-circle-xmark', 'Show everyone again', '', () => showFamilyOf('', ctx)));

    const rels = me ? relativesOf(rec, key).filter(r => CLOSE_RELS.includes(r.rel)) : [];
    const list = el('div', 'snpc-ft-rels');
    if (!rels.length) list.append(el('p', 'notes', me ? 'No close family in the tree.' : 'Not in the tree yet. Add a parent, partner or child to place them.'));
    for (const r of rels) {
        const row = el('button', 'snpc-ft-rel');
        row.type = 'button';
        const link = rec.parents.find(l => (l.parent === r.key && l.child === key) || (l.parent === key && l.child === r.key))
            || rec.partners.find(l => (l.a === key && l.b === r.key) || (l.b === key && l.a === r.key));
        row.append(portrait(w, rec, r.key, nameOf, 26), el('span', 'snpc-ft-rel-name', nameOf(r.key)));
        const status = r.rel === 'partner' && ['engaged', 'ex', 'widowed'].includes(r.kind) ? KIND_WORDS[r.kind] : '';
        const bits = [kinLabel(r, personOf(rec, r.key)?.words || 'n'), status, personOf(rec, r.key)?.died ? 'died' : ''].filter(Boolean);
        row.append(el('span', 'snpc-ft-rel-label notes', bits.join(' · ')));
        const hidden = Boolean(secretBetween(rec, key, r.key).secret);
        if (hidden) {
            row.classList.add('is-secret');
            row.append(el('i', 'fa-solid fa-lock'));
        }
        row.title = link && editable ? 'Press to change this link' : `Press to show ${nameOf(r.key)}`;
        row.addEventListener('click', () => {
            if (link && editable) famEdit = famEdit === link.id ? '' : link.id;
            else { famSel = r.key; famEdit = ''; }
            ctx.redraw();
        });
        const line = el('div', 'snpc-ft-rel-line');
        line.append(row);
        if (editable && !me?.unknown && !personOf(rec, r.key)?.unknown) {
            line.append(button(hidden ? 'fa-lock' : 'fa-lock-open', '', hidden ? `Change the secret between ${name} and ${nameOf(r.key)}` : `Make what ${name} and ${nameOf(r.key)} are to each other a secret`,
                () => secret(key, r.key), `snpc-ft-pair-lock${hidden ? ' is-on' : ''}`));
        }
        list.append(line);
        if (link && famEdit === link.id) {
            list.append(linkEditor(w, canon, { linkId: link.id }, nameOf, keyOf, () => { famEdit = ''; ctx.redraw(); }));
            const go = button('fa-arrow-right', `Show ${nameOf(r.key)}`, '', () => { famSel = r.key; famEdit = ''; ctx.redraw(); });
            list.append(go);
        }
    }
    side.append(list);

    if (!editable) {
        side.append(el('p', 'notes', 'This is the tree as this chat\'s story has it. Switch to ' + canonLabel()[0] + ' to change it.'));
        return side;
    }

    const ensureMe = (r) => (card ? ensurePerson(r, { id: card.id, name: card.name }) : ensurePerson(r, { name }));

    if (me) {
        const about = el('div', 'snpc-cog-bar');
        const died = el('label', 'snpc-cog-field-check');
        const dead = el('input');
        dead.type = 'checkbox';
        dead.checked = Boolean(me.died);
        died.append(dead, el('span', '', 'Has died'));
        dead.addEventListener('change', () => changeCanon(w, (r) => { ensureMe(r).died = dead.checked; return true; }));
        const words = el('select', 'text_pole');
        for (const [v, label] of [['n', 'parent, sibling'], ['f', 'mother, sister'], ['m', 'father, brother']]) words.append(new Option(label, v));
        words.value = me.words || 'n';
        words.title = `The family words used for ${name}`;
        words.addEventListener('change', () => changeCanon(w, (r) => { ensureMe(r).words = words.value; return true; }));
        about.append(died, words);
        side.append(about);
    }

    // An unknown person can be named once it is known who it is.
    if (me?.unknown) {
        const box = el('div', 'snpc-ft-add');
        box.append(el('div', 'snpc-kin-gen-title', 'Who is this?'));
        box.append(el('p', 'notes', 'Pick who this unknown person turns out to be. Every link moves to them.'));
        const real = personPicker(source, '', { allowUnlisted: true, placeholder: 'Type a name…' });
        const said = el('small', 'notes');
        box.append(real, said, button('fa-user-check', 'This is them', '', () => {
            let to = '';
            const ok = changeCanon(w, (r) => {
                const p = takePick(w, r, real.value);
                if (!p) { said.textContent = ' Pick someone, or type a name.'; return false; }
                const why = nameUnknown(r, key, p.key);
                if (why) { said.textContent = ` ${why}`; return false; }
                to = p.key;
                return true;
            });
            if (ok !== false && to) { famSel = to; ctx.redraw(); }
        }, 'is-primary'));
        side.append(box);
    }

    // Adding someone to this person's family.
    const add = el('div', 'snpc-ft-add');
    add.append(el('div', 'snpc-kin-gen-title', `Add to ${name}'s family`));
    const rel = el('select', 'text_pole');
    for (const [v, label] of [['parent', 'a parent'], ['partner', 'a partner'], ['child', 'a child'], ['sibling', 'a brother or sister'], ['stepsibling', 'a stepbrother or stepsister'],
        ['auntuncle', 'an aunt or uncle'], ['cousin', 'a cousin']]) rel.append(new Option(label, v));
    const kind = el('select', 'text_pole');
    const through = el('select', 'text_pole');
    through.title = 'Which side of the family';
    const unknownBox = el('label', 'snpc-cog-field-check');
    const unknown = el('input');
    unknown.type = 'checkbox';
    unknownBox.append(unknown, el('span', '', 'Unknown (nobody knows who yet)'));
    const words = el('select', 'text_pole');
    const pick = personPicker(source, '', { allowUnlisted: true, placeholder: 'Who: type a name…' });
    let many = null;
    const fill = () => {
        kind.replaceChildren();
        const kinds = rel.value === 'partner' ? PARTNER_KINDS : ['parent', 'child'].includes(rel.value) ? PARENT_KINDS : [];
        for (const k of kinds) kind.append(new Option(KIND_WORDS[k], k));
        kind.hidden = !kinds.length;
        through.replaceChildren();
        const opts = me ? throughOptions(rec, key, rel.value) : [];
        if (rel.value === 'auntuncle') {
            for (const o of opts) through.append(new Option(`on ${nameOf(o.key)}'s side`, o.key));
            through.append(new Option('on an unknown parent\'s side', ''));
        } else if (rel.value === 'cousin') {
            for (const o of opts) through.append(new Option(`a child of ${nameOf(o.key)}`, o.key));
            through.append(new Option('through an unknown aunt or uncle', ''));
        }
        through.hidden = !['auntuncle', 'cousin'].includes(rel.value);
        words.replaceChildren();
        for (const v of ['n', 'm', 'f']) words.append(new Option(unknownWhat(rel.value, v), v));
        words.hidden = !unknown.checked;
        if (many) many.hidden = !unknown.checked;
        pick.hidden = unknown.checked;
    };
    fill();
    rel.addEventListener('change', fill);
    unknown.addEventListener('change', fill);
    const said = el('small', 'notes');
    const row = el('div', 'snpc-cog-bar');
    row.append(rel, kind, through);
    const row2 = el('div', 'snpc-cog-bar');
    many = el('input', 'text_pole snpc-ft-many');
    many.type = 'number';
    many.min = '1';
    many.max = '30';
    many.value = '1';
    many.title = 'How many unknown relatives of this kind to add at once';
    many.setAttribute('aria-label', 'How many');
    many.hidden = !unknown.checked;
    row2.append(unknownBox, words, many);
    add.append(row, row2, pick, said, button('fa-plus', 'Add', '', () => {
        said.textContent = '';
        let placed = '';
        const ok = changeCanon(w, (r) => {
            const self = ensureMe(r);
            let other = '';
            if (!unknown.checked) {
                const p = takePick(w, r, pick.value);
                if (!p) { said.textContent = ' Pick someone, type a name, or tick Unknown.'; return false; }
                other = p.key;
            }
            const res = addRelative(r, self.key, { rel: rel.value, other, unknown: unknown.checked, count: many?.value, words: words.value, kind: kind.value, through: through.value }, (k) => kinNames(r, cardsOf(w)).nameOf(k) || name);
            if (!res.ok) { said.textContent = ` ${res.said}`; return false; }
            famNote = res.said;
            placed = self.key;
            return true;
        });
        if (ok !== false) { famSel = placed || famSel; ctx.redraw(); }
    }));
    if (famNote) { add.append(el('p', 'notes', famNote.trim())); famNote = ''; }
    side.append(add);

    if (card) side.append(fillBox(w, rec, card, key, ctx));

    if (me) {
        side.append(button('fa-user-minus', 'Take out of the tree', `Takes ${name} and every family link of theirs out of the family tree. Their card stays.`, async () => {
            const yes = await Popup.show.confirm(`Take ${name} out of the family tree?`,
                `Every family link and group membership ${name} has goes. Their card stays, and so do story changes already made in chats.`);
            if (!yes) return;
            changeCanon(w, (r) => { removePerson(r, key); return true; });
            famSel = '';
            famEdit = '';
            ctx.redraw();
        }, 'is-danger'));
    }
    return side;
}

/** Export and import buttons for the family tree alone or the circles alone. */
function partButtons(part, ctx) {
    const what = part === 'tree' ? 'family tree' : 'circles';
    return [
        button('fa-file-export', part === 'tree' ? 'Export tree' : 'Export groups', `Save the ${what} alone as a file, by name, to share or keep`, () => {
            const n = exportKinPart(part);
            if (!n) globalThis.toastr?.info(`There is no ${what} to save yet.`, 'WorldKit');
        }),
        button('fa-file-import', part === 'tree' ? 'Import tree' : 'Import groups', `Add what a ${what} file has that is missing here. Nothing already here is changed.`, async () => {
            const res = await importKinPart(part);
            if (!res) return;
            if (!res.ok) { globalThis.toastr?.warning(res.reason, 'WorldKit'); return; }
            const bits = part === 'tree'
                ? [`${res.people} people`, `${res.links} links`, res.secrets ? `${res.secrets} secrets` : '']
                : [`${res.circles} groups`, res.conflicts ? `${res.conflicts} conflicts` : '', res.people ? `${res.people} people` : ''];
            globalThis.toastr?.success(`Added ${bits.filter(Boolean).join(', ')}.`, 'WorldKit');
            ctx.redraw();
        }),
    ];
}

/**
 * Fill from lore: reads the character's linked lorebook entry with the Cognition connection and
 * lists the family links and circles it states, to tick. Only ticked ones are added.
 */
function fillBox(w, rec, card, key, ctx) {
    const box = el('details', 'snpc-cr-details snpc-ft-fill');
    const mine = famFill?.key === key ? famFill : null;
    box.open = Boolean(mine);
    box.append(el('summary', '', 'Fill from lore'));
    if (!card.lorebook?.world) {
        box.append(el('p', 'notes', `${card.name} has no linked lorebook entry, so there is nothing to read. Link one on the character's profile first.`));
        return box;
    }
    box.append(el('p', 'notes', `Reads ${card.name}'s lorebook entry with the Cognition connection and lists the family and groups it states. Nothing is added until you tick it and press Add ticked.`));
    const me = { id: card.id, name: card.name };
    if (mine?.busy) {
        box.append(el('p', 'notes', 'Reading the lore…'));
        return box;
    }
    box.append(button('fa-wand-magic-sparkles', mine?.list ? 'Read it again' : 'Read the lore', 'Asks the Cognition connection. It can take a moment.', async () => {
        famFill = { key, busy: true, list: null, ticked: new Set(), said: '' };
        ctx.redraw();
        let said = '';
        let list = null;
        try {
            const text = await readLoreEntry(card);
            if (!text.trim()) said = `${card.name}'s lorebook entry is empty.`;
            else {
                const fresh = canonWorld(w);
                const { nameOf } = kinNames(fresh, cardsOf(w));
                const people = [...new Set([...cardsOf(w).map(c => c.name), ...fresh.people.map(p => nameOf(p.key))].filter(n => n && n !== card.name))];
                const { system, user } = fillPrompt({ name: card.name, text, people, circles: fresh.circles.map(c => c.name) });
                const raw = await requestOnConnection('cognitionProfileId', system, user, Math.max(800, cognitionSettings().maxTokens || 0));
                const parsed = parseFillReply(raw);
                if (!parsed) said = `The reply could not be read: ${describeBadReply(raw)}.`;
                else {
                    list = fillSuggestions(fresh, me, parsed, cardsOf(w));
                    if (!list.length) said = (parsed.family.length || parsed.circles.length) ? 'Everything the lore states is already in the tree.' : 'The lore names no family or groups.';
                }
            }
        } catch (err) {
            said = `The lore could not be read: ${err?.message || err}.`;
        }
        famFill = { key, busy: false, list, ticked: new Set((list || []).map(x => x.id)), said };
        if (famSel === key) ctx.redraw();
    }));
    if (mine?.said) box.append(el('p', 'notes snpc-ft-fill-said', mine.said));
    if (mine?.list?.length) {
        const rows = el('div', 'snpc-ft-fill-list');
        for (const s of mine.list) {
            const row = el('label', 'snpc-cog-field-check');
            const tick = el('input');
            tick.type = 'checkbox';
            tick.checked = mine.ticked.has(s.id);
            tick.addEventListener('change', () => { if (tick.checked) mine.ticked.add(s.id); else mine.ticked.delete(s.id); });
            row.append(tick, el('span', '', s.text));
            rows.append(row);
        }
        box.append(rows, button('fa-plus', 'Add ticked', 'Adds only the ticked lines to the family tree and groups', () => {
            const picks = mine.list.filter(x => mine.ticked.has(x.id));
            if (!picks.length) { mine.said = 'Tick at least one line.'; ctx.redraw(); return; }
            let res = { added: 0, problems: [] };
            changeCanon(w, (r) => { res = applyFill(r, me, picks); return res.added > 0; });
            const left = mine.list.filter(x => !mine.ticked.has(x.id));
            famFill = { key, busy: false, list: left, ticked: new Set(), said: [`Added ${res.added}.`, ...res.problems].join(' ') };
            ctx.redraw();
        }, 'is-primary'));
    }
    return box;
}

/* ---- the Circles tab ----------------------------------------------------------------------- */

let crSel = '';
/** How the groups show: 'list' or 'map'; and what is typed in the list's search. */
let crView = 'list';
let crListFind = '';
let crFocus = '';
let crFind = '';
/** What is typed in the New circle form, while it is open. */
let newDraft = null;
/** The circle a "Circle inside" press is for, picked in the New circle form. */
let newInside = '';
/** Whether the board draws lines between circles in conflict. */
let crLines = false;
/** A circle just made, whose details open once. */
let crJustMade = '';
/** How far the board is zoomed (null until it is first fitted to the view), and where it was scrolled. */
let crZoom = null;
let crScroll = { left: 0, top: 0, key: '' };

export function renderCirclesTab(body, ctx) {
    const w = shownWorld(ctx);
    const rec = canonWorld(w);
    const cards = cardsOf(w);
    const { nameOf } = kinNames(rec, cards);
    if (crFocus && !circleById(rec.circles, crFocus)) crFocus = '';
    if (crSel && crSel !== '__new__' && !circleById(rec.circles, crSel)) crSel = '';
    const source = sourceFor(w, rec, ctx);

    const top = worldPicker(ctx);
    if (crView === 'list') {
        if (!crSel) top.append(button('fa-plus', 'New group', '', () => { crSel = '__new__'; ctx.redraw(); }, 'is-primary'), button('fa-circle-nodes', 'Show the map', 'Every group as a circle, with its members and the lines between groups at odds', () => { crView = 'map'; ctx.redraw(); }), ...partButtons('circles', ctx));
    } else top.append(button('fa-list', 'Show the list', 'The groups as a list', () => { crView = 'list'; crSel = ''; ctx.redraw(); }));
    if (crView === 'map' || !crSel) body.append(top);
    if (crView === 'list') {
        renderGroupList(body, w, rec, source, ctx);
        if (!crSel) { const copy = chatCopySwitch(ctx.redraw); if (copy) body.append(copy); }
        return;
    }
    const copy = chatCopySwitch(ctx.redraw);
    if (copy) body.append(copy);
    // The marks and lines are of the open chat's story, as the panel beside them is.
    const live = chatWorld(w).world;
    const drawn = { ...rec, conflicts: live.conflicts.filter(x => circleById(rec.circles, x.a) && (!x.b || circleById(rec.circles, x.b))) };

    const wrap = el('div', 'snpc-cr');
    const main = el('div', 'snpc-cr-main');
    const tools = el('div', 'snpc-cog-bar snpc-cr-tools');
    const crumbs = el('div', 'snpc-cr-crumbs');
    const crumb = (text, id) => {
        const b = el('button', 'snpc-cr-crumb', text);
        b.type = 'button';
        b.addEventListener('click', () => { crFocus = id; crSel = id; ctx.redraw(); });
        return b;
    };
    crumbs.append(crumb('All groups', ''));
    if (crFocus) {
        for (const c of [...pathOf(rec.circles, crFocus)].reverse()) crumbs.append(el('span', 'snpc-cr-sep', '›'), crumb(c.name, c.id));
        crumbs.append(el('span', 'snpc-cr-sep', '›'), crumb(circleById(rec.circles, crFocus).name, crFocus));
    }
    const find = personPicker(source, crFind, {
        blank: '', placeholder: 'Show the groups of: type a name…',
        onChange: (v) => { crFind = isUnlisted(v) ? '' : v; ctx.redraw(); },
    });
    find.classList.add('snpc-cr-find');
    // Only pairs with something to say: not neutral.
    const stood = [...chatStandings().values()].filter(e => e.band.id !== 'neutral' && circleById(rec.circles, e.a) && circleById(rec.circles, e.b));
    if (drawn.conflicts.length || stood.length) {
        const what = [drawn.conflicts.length ? 'conflicts' : '', stood.length ? 'standing' : ''].filter(Boolean).join(' and ');
        tools.append(button('fa-diagram-project', `${crLines ? 'Hide' : 'Show'} ${what}`,
            'Draws a line between groups in conflict, or that get on well or badly, on this board, and marks groups at odds with everyone outside them.',
            () => { crLines = !crLines; ctx.redraw(); }, crLines ? 'is-on' : ''));
    }
    tools.append(crumbs, find, ...partButtons('circles', ctx), button('fa-plus', 'New group', crFocus ? 'A new group inside the one you are in' : 'A new group', () => { crSel = '__new__'; ctx.redraw(); }, 'is-primary'));
    main.append(tools);

    const shownCircles = groupCircles(rec, cards, shownGroup());
    const nodes = circleLayout(shownCircles, crFocus, (id) => membersOf(rec.circles, id));
    const B = circleBoard(nodes);
    const viewport = el('div', 'snpc-ft-viewport snpc-cr-viewport');
    const stage = el('div', 'snpc-ft-stage');
    const board = el('div', 'snpc-cr-board');
    const zoom = () => crZoom ?? 1;
    const zoomText = el('span', 'snpc-ft-zoom', `${Math.round(zoom() * 100)}%`);
    const size = () => {
        stage.style.width = `${B.width * zoom()}px`;
        stage.style.height = `${B.height * zoom()}px`;
        board.style.transform = `scale(${zoom()})`;
        zoomText.textContent = `${Math.round(zoom() * 100)}%`;
    };
    const setZoom = (z) => {
        const before = zoom();
        crZoom = Math.max(0.3, Math.min(2, Math.round(z * 100) / 100));
        const cx = (viewport.scrollLeft + viewport.clientWidth / 2) / before;
        const cy = (viewport.scrollTop + viewport.clientHeight / 2) / before;
        size();
        viewport.scrollLeft = cx * crZoom - viewport.clientWidth / 2;
        viewport.scrollTop = cy * crZoom - viewport.clientHeight / 2;
    };
    const fit = () => {
        if (!viewport.clientWidth || !viewport.clientHeight) return;
        setZoom(Math.min(1, (viewport.clientWidth - 8) / (B.width || 1), (viewport.clientHeight - 8) / (B.height || 1)));
    };
    const zoomBar = el('div', 'snpc-cog-bar snpc-ft-tools');
    zoomBar.append(
        button('fa-minus', '', 'Zoom out', () => setZoom(zoom() - 0.1)),
        zoomText,
        button('fa-plus', '', 'Zoom in', () => setZoom(zoom() + 0.1)),
        button('fa-expand', 'Fit all', 'Shows every group on this layer at once', fit),
        circleLegend(drawn),
    );
    main.append(zoomBar);

    board.style.width = `${B.width}px`;
    board.style.height = `${B.height}px`;
    board.style.padding = `${B.pad}px`;
    if (!nodes.length) {
        board.append(el('p', 'notes', shownGroup() !== null && rec.circles.length ? 'No group here has anyone from this group. Show Everyone to see them all.' : crFocus ? 'No groups inside this one yet. Press New group to add one.' : 'No groups yet: a house, an order, a crew, a club. Press New group to add one.'));
        board.style.width = board.style.height = '';
        board.classList.add('is-empty');
    }
    const gap = `${Math.round(CIRCLES.gap * 1.6)}px`;
    board.style.gap = gap;
    for (const row of B.rows) {
        const line = el('div', 'snpc-cr-row');
        line.style.gap = gap;
        for (const n of row) line.append(drawCircle(w, drawn, n, nameOf, ctx));
        board.append(line);
    }
    stage.append(board);
    viewport.append(stage);
    if (nodes.length) size();
    viewport.addEventListener('scroll', () => { crScroll = { left: viewport.scrollLeft, top: viewport.scrollTop, key: `${w}|${shownGroup()}|${crFocus}` }; });
    dragToPan(viewport);
    viewport.addEventListener('wheel', (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        setZoom(zoom() * (e.deltaY < 0 ? 1.1 : 0.9));
    }, { passive: false });
    pinchToZoom(viewport, { zoom, setZoom, min: 0.3, max: 2 });
    main.append(viewport);
    if (crLines) drawConflictLines(board, drawn, zoom, stood);
    main.append(el('p', 'notes snpc-cr-hint',
        `A small group shows each member's portrait around its name. A group with more than ${CIRCLES.smallMax} people, or with groups inside it, is a ring: press its name to see who is in it, and Open to go inside. Ctrl and the mouse wheel zoom, or pinch with two fingers on a phone, and the bottom corner of the board drags to make it taller.`));
    const later = globalThis.requestAnimationFrame || ((f) => setTimeout(f, 0));
    later(() => {
        if (!viewport.isConnected) return;
        if (crZoom === null && nodes.length) fit();
        else if (crScroll.key === `${w}|${shownGroup()}|${crFocus}`) { viewport.scrollLeft = crScroll.left; viewport.scrollTop = crScroll.top; }
    });
    wrap.append(main, circleSide(w, rec, nameOf, source, ctx));
    body.append(wrap);
}

/** What the marks on the board mean. */
function circleLegend(rec) {
    const legend = el('span', 'snpc-ft-legend snpc-cr-legend notes');
    const item = (cls, text, mark = null) => {
        const x = el('span', `snpc-cr-key ${cls}`);
        x.append(mark || el('i'), document.createTextNode(text));
        legend.append(x);
    };
    item('is-secret', 'secret group');
    item('is-nocard', 'no card');
    item('is-former', 'former member');
    if (rec.circles.some(c => c.ranked)) item('is-rank', 'rank', el('b', '', '1'));
    if (rec.conflicts.length) item('is-clash', 'in a conflict', swords('in a conflict'));
    return legend;
}

function hitClass(rec, c) {
    if (!crFind) return '';
    return countsIn(rec.circles, c.id, crFind) ? ' is-hit' : ' is-dim';
}

/** Two crossed swords, for a circle in conflict (Font Awesome's free set has none). */
function swords(title) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'snpc-cr-clash');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', title);
    const t = document.createElementNS(ns, 'title');
    t.textContent = title;
    svg.append(t);
    for (const d of ['M4 3 L14 13 M12 15 L15 12 M13 14 L18 19 M17 21 L21 17', 'M20 3 L10 13 M12 15 L9 12 M11 14 L6 19 M7 21 L3 17']) {
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', d);
        svg.append(path);
    }
    return svg;
}

function clashMark(rec, c) {
    const list = conflictsOf(rec.conflicts, c.id);
    if (!list.length) return null;
    return swords(list.map(x => conflictSentence(x, rec.circles)).join('\n'));
}

function drawCircle(w, rec, n, nameOf, ctx) {
    const c = n.circle;
    const pick = (e) => { e.stopPropagation(); crSel = c.id; ctx.redraw(); };
    const open = (e) => { e.stopPropagation(); crFocus = c.id; crSel = c.id; ctx.redraw(); };
    if (!n.big) {
        const node = el('div', `snpc-cr-small${c.secret ? ' is-secret' : ''}${crSel === c.id ? ' is-picked' : ''}${hitClass(rec, c)}`);
        node.style.width = node.style.height = `${n.size}px`;
        node.tabIndex = 0;
        node.setAttribute('role', 'button');
        node.setAttribute('aria-label', c.name);
        node.addEventListener('click', pick);
        node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') pick(e); });
        const title = el('div', 'snpc-cr-title');
        const room = CIRCLES.titleRoom * 2;
        title.style.width = `${Math.round(room * 0.92)}px`;
        title.style.height = `${Math.round(room * 0.8)}px`;
        title.append(el('span', 'snpc-cr-name', c.name));
        if (c.kind || c.secret) title.append(el('span', 'snpc-cr-kind', [c.kind, c.secret ? 'secret' : ''].filter(Boolean).join(' · ')));
        const mark = clashMark(rec, c);
        if (mark) title.prepend(mark);
        node.dataset.circle = c.id;
        node.append(title);
        const spots = portraitSpots(n.members.length, n.size, CIRCLES.portrait);
        n.members.forEach((m, i) => {
            const face = portrait(w, rec, m.key, nameOf, CIRCLES.portrait);
            face.classList.add('snpc-cr-face');
            if (isFormer(m.role)) face.classList.add('is-former');
            if (m.secret) face.classList.add('is-secret');
            face.style.left = `${spots[i].left}px`;
            face.style.top = `${spots[i].top}px`;
            const rank = c.ranked && m.rank && !isFormer(m.role) ? m.rank : 0;
            face.title = `${nameOf(m.key)}${m.role ? `, ${m.role}` : ''}${rank ? `, rank ${rank}` : ''}${m.secret ? ' (secret)' : ''}`;
            if (rank) {
                const badge = el('b', 'snpc-cr-rank', String(rank));
                badge.style.left = `${spots[i].left + CIRCLES.portrait - 12}px`;
                badge.style.top = `${spots[i].top - 3}px`;
                node.append(face, badge);
            } else node.append(face);
        });
        return node;
    }
    const ring = el('div', `snpc-cr-ring${c.secret ? ' is-secret' : ''}${crSel === c.id ? ' is-picked' : ''}${hitClass(rec, c)}`);
    ring.style.width = ring.style.height = `${n.size}px`;
    ring.style.borderWidth = `${CIRCLES.ringBorder}px`;
    ring.style.paddingTop = `${CIRCLES.labelH}px`;
    ring.tabIndex = 0;
    ring.setAttribute('role', 'button');
    ring.setAttribute('aria-label', `${c.name}, ${n.count} people`);
    ring.addEventListener('click', pick);
    ring.addEventListener('dblclick', open);
    ring.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); else if (e.key === ' ') pick(e); });
    const inside = rec.circles.filter(x => x.parentId === c.id).length;
    const label = el('button', 'snpc-cr-ring-label');
    label.append(el('span', 'snpc-cr-ring-name', c.name),
        el('span', 'snpc-cr-ring-meta', [`${n.count} ${n.count === 1 ? 'person' : 'people'}`, inside ? `${inside} inside` : '', c.kind, c.secret ? 'secret' : ''].filter(Boolean).join(' · ')));
    label.style.maxWidth = `${n.labelW}px`;
    label.style.top = `${-CIRCLES.ringBorder / 2}px`;
    label.type = 'button';
    label.title = 'Press to see who is in it. Double-press the ring, or press Open, to go inside.';
    label.addEventListener('click', pick);
    const mark = clashMark(rec, c);
    if (mark) label.firstChild.prepend(mark);
    ring.dataset.circle = c.id;
    ring.append(label);
    if (n.closed) {
        const more = el('button', 'snpc-cr-more', `Open: ${n.closed} ${n.closed === 1 ? 'circle' : 'circles'} inside`);
        more.type = 'button';
        more.addEventListener('click', open);
        ring.append(more);
    } else if (n.children.length) {
        const holder = el('div', 'snpc-cr-inner');
        holder.style.gap = `${CIRCLES.gap}px`;
        for (const row of n.rows) {
            const line = el('div', 'snpc-cr-row');
            line.style.gap = `${CIRCLES.gap}px`;
            for (const k of row) line.append(drawCircle(w, rec, k, nameOf, ctx));
            holder.append(line);
        }
        ring.append(holder);
    } else {
        const more = el('button', 'snpc-cr-more', `See all ${n.count}`);
        more.type = 'button';
        more.addEventListener('click', pick);
        ring.append(more);
    }
    return ring;
}

/**
 * Lines between the circles in conflict that this board shows, drawn once the board is laid out.
 * A circle at odds with everyone outside it gets a marked edge instead. A pair that gets on well or
 * badly with no conflict line between them gets a line in its band's colour (stood: standingsOf entries).
 */
function drawConflictLines(board, rec, zoom = () => 1, stood = []) {
    const draw = () => {
        board.querySelector('.snpc-cr-lines')?.remove();
        const box = board.getBoundingClientRect();
        const z = zoom() || 1;
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('class', 'snpc-cr-lines');
        svg.setAttribute('width', String(board.offsetWidth || board.scrollWidth));
        svg.setAttribute('height', String(board.offsetHeight || board.scrollHeight));
        const at = (id) => {
            const node = [...board.querySelectorAll('[data-circle]')].find(x => x.dataset.circle === id);
            if (!node) return null;
            const r = node.getBoundingClientRect();
            // The board is scaled, so a place on screen is z times its place on the board.
            return { x: (r.left - box.left + r.width / 2) / z, y: (r.top - box.top + r.height / 2) / z, node };
        };
        for (const c of rec.conflicts) {
            const a = at(c.a);
            if (!a) continue;
            if (!c.b) { a.node.classList.add('has-outsider-clash', `is-${c.kind}`); continue; }
            const b = at(c.b);
            if (!b) continue;
            const line = document.createElementNS(ns, 'line');
            for (const [k, v] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })) line.setAttribute(k, String(Math.round(v)));
            line.setAttribute('class', `snpc-cr-line is-${c.kind} heat-${c.heat}${c.secret ? ' is-secret' : ''}`);
            const t = document.createElementNS(ns, 'title');
            const known = stood.find(e => standingKey(e.a, e.b) === standingKey(c.a, c.b));
            t.textContent = [conflictSentence(c, rec.circles), known ? standingLine(known, rec.circles) : ''].filter(Boolean).join('\n');
            line.append(t);
            svg.append(line);
        }
        for (const e of stood) {
            const [a, b] = [at(e.a), at(e.b)];
            if (!a || !b || conflictBetween(rec.conflicts, e.a, e.b)) continue;
            const line = document.createElementNS(ns, 'line');
            for (const [k, v] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })) line.setAttribute(k, String(Math.round(v)));
            line.setAttribute('class', `snpc-cr-line is-band is-${e.band.id}`);
            const t = document.createElementNS(ns, 'title');
            t.textContent = standingLine(e, rec.circles);
            line.append(t);
            svg.append(line);
        }
        board.prepend(svg);
    };
    // Drawn while hidden (another tab showing, or the menu folded to a bar), every circle measures
    // nothing and the lines all meet in a corner: then they are drawn once the board is seen.
    const whenShown = () => {
        if (!board.isConnected) return;
        if (board.offsetWidth || typeof ResizeObserver !== 'function') { draw(); return; }
        const watch = new ResizeObserver(() => {
            if (!board.isConnected) { watch.disconnect(); return; }
            if (!board.offsetWidth) return;
            watch.disconnect();
            draw();
        });
        watch.observe(board);
    };
    (globalThis.requestAnimationFrame || ((f) => setTimeout(f, 0)))(whenShown);
}


/** The panel beside the circles: the one pressed, or a new one. */
function circleSide(w, rec, nameOf, source, ctx) {
    const side = el('aside', 'snpc-ft-side snpc-cr-side');
    if (crSel !== '__new__') { newInside = ''; newDraft = null; }
    if (crSel === '__new__') {
        side.append(el('h4', 'snpc-ft-side-title', 'New group'));
        // What is typed is kept while the tab draws itself again (a tick, a pick in Find), and
        // the name box takes the focus only when the form opens, not on every redraw.
        const firstDraw = !newDraft;
        if (!newDraft) newDraft = { name: '', kind: '' };
        const name = el('input', 'text_pole');
        name.placeholder = 'Name: The Lantern Society';
        name.value = newDraft.name;
        name.addEventListener('input', () => { newDraft.name = name.value; });
        const kind = el('input', 'text_pole');
        kind.placeholder = 'What kind: house, order, crew, club (optional)';
        kind.value = newDraft.kind;
        kind.addEventListener('input', () => { newDraft.kind = kind.value; });
        const inside = el('select', 'text_pole');
        inside.append(new Option('Inside no other group (a top layer)', ''));
        for (const c of rec.circles.slice().sort((a, b) => a.name.localeCompare(b.name))) inside.append(new Option(`Inside ${c.name}`, c.id));
        inside.value = newInside || crFocus;
        const said = el('small', 'notes');
        side.append(name, kind, inside, said, button('fa-plus', 'Add group', '', () => {
            const n = name.value.trim();
            if (!n) { said.textContent = 'Name the group.'; return; }
            let made = '';
            changeCanon(w, (r) => {
                if (r.circles.some(c => c.name.toLowerCase() === n.toLowerCase())) { said.textContent = 'A group of that name is already there.'; return false; }
                const c = normalizeCircle({ name: n, kind: kind.value, parentId: inside.value });
                delete c._members;
                r.circles.push(c);
                made = c.id;
                return true;
            });
            if (made) { crSel = made; crJustMade = made; ctx.redraw(); }
        }, 'is-primary'), button('fa-xmark', 'Cancel', '', () => { crSel = ''; ctx.redraw(); }));
        name.addEventListener('keydown', (e) => { if (e.key === 'Enter') side.querySelector('.is-primary')?.click(); });
        if (firstDraw) setTimeout(() => name.focus(), 0);
        return side;
    }
    const c = circleById(rec.circles, crSel);
    if (!c) {
        side.append(el('h4', 'snpc-ft-side-title', 'Groups'));
        side.append(el('p', 'notes', 'Press a group to see who is in it and change it. A group can sit inside a bigger one, and a member of the smaller one counts as in the bigger one too.'));
        side.append(el('p', 'notes', 'The story gets a group only when it matters: two members are in the scene, or the group is named.'));
        return side;
    }
    const head = el('div', 'snpc-ft-side-head');
    head.append(el('h4', 'snpc-ft-side-title', c.name), button('fa-xmark', '', 'Close', () => { crSel = ''; ctx.redraw(); }));
    side.append(head, ...groupParts(w, rec, c, nameOf, source, ctx));
    return side;
}

/** A fold of a group's page. `key` names it, so it stays open while what its heading says changes. */
function groupFold(key, title, small, parts) {
    const box = el('details', 'snpc-gr-fold');
    box.dataset.fold = `group ${key}`;
    const sum = el('summary', '');
    sum.append(el('b', '', title), el('small', 'notes', small));
    box.append(sum, ...parts.filter(Boolean));
    return box;
}

/**
 * Everything of one group, the same beside the map and on its own page: what it is about and who is in it first, the rest folded
 * (Jan 1: all of it at once was too much to take in).
 */
function groupParts(w, rec, c, nameOf, source, ctx) {
    const edit = (apply) => changeCanon(w, (r) => { const x = circleById(r.circles, c.id); return x ? apply(x, r) : false; });
    const field = (label, value, placeholder, apply, tag = 'input') => {
        const input = el(tag, 'text_pole');
        if (tag === 'textarea') input.rows = 2;
        input.value = value;
        input.placeholder = placeholder;
        input.addEventListener('change', () => edit((x, r) => apply(x, input.value, r)));
        const f = el('label', 'snpc-cog-field');
        f.append(el('span', 'notes', label), input);
        return f;
    };
    const out = [];
    const goTo = (x) => { const b = el('button', 'snpc-gr-link', x.name); b.type = 'button'; b.addEventListener('click', () => { crSel = x.id; ctx.redraw(); }); return b; };
    const what = el('p', 'notes snpc-cr-path', [c.kind, c.secret ? 'secret: only its members know it exists' : ''].filter(Boolean).join(', '));
    const above = pathOf(rec.circles, c.id);
    if (above.length) { what.append(what.textContent ? ', inside ' : 'Inside '); above.forEach((x, i) => what.append(...(i ? [', inside '] : []), goTo(x))); }
    if (what.textContent) out.push(what);
    out.push(field('What this group is about. The story is told this.', c.about, 'The students from the north', (x, v) => { x.about = v.trim(); return true; }, 'textarea'));

    // Members.
    const all = membersOf(rec.circles, c.id);
    const through = all.filter(m => m.via);
    out.push(el('div', 'snpc-kin-gen-title', `${c.members.length} ${c.members.length === 1 ? 'member' : 'members'}${through.length ? `, and ${through.length} through groups inside` : ''}`));
    const list = el('div', 'snpc-cr-members');
    const order = c.ranked ? rankedMembers(c) : c.members.slice().sort((a, b) => nameOf(a.key).localeCompare(nameOf(b.key)));
    for (const m of order) {
        const row = el('div', `snpc-cr-member${isFormer(m.role) ? ' is-former' : ''}`);
        const top = el('div', 'snpc-cr-member-top');
        const bits = el('div', 'snpc-cr-member-bits');
        const role = el('input', 'text_pole');
        role.placeholder = 'member';
        role.value = m.role;
        role.title = 'Their role: member, captain, leader, former member…';
        role.setAttribute('aria-label', `Role of ${nameOf(m.key)}`);
        const sec = el('input');
        sec.type = 'checkbox';
        sec.checked = m.secret;
        sec.title = 'A secret member: only they and the group\'s leaders know.';
        let rank = null;
        if (c.ranked) {
            rank = el('input', 'text_pole snpc-cr-rank-input');
            rank.type = 'number';
            rank.min = '1';
            rank.max = '999';
            rank.value = m.rank ? String(m.rank) : '';
            rank.placeholder = '–';
            rank.title = 'Rank: 1 is the highest. Leave it empty for no rank.';
            rank.setAttribute('aria-label', `Rank of ${nameOf(m.key)}`);
        }
        const save = () => edit((x) => { setMember(x, m.key, { role: role.value, secret: sec.checked, note: m.note, rank: rank ? rank.value : undefined }); return true; });
        role.addEventListener('change', save);
        sec.addEventListener('change', save);
        rank?.addEventListener('change', save);
        const secLabel = el('label', 'snpc-cr-member-secret');
        secLabel.title = sec.title;
        secLabel.append(sec, el('i', 'fa-solid fa-lock'), el('span', '', 'secret'));
        const name = el('span', 'snpc-cr-member-name', nameOf(m.key));
        name.title = nameOf(m.key);
        top.append(portrait(w, rec, m.key, nameOf, 26), name,
            button('fa-xmark', '', `Take ${nameOf(m.key)} out of ${c.name}`, () => edit((x) => { x.members = x.members.filter(y => y.key !== m.key); return true; })));
        if (rank) {
            const r = el('label', 'snpc-cr-member-rank');
            r.append(el('span', 'notes', 'Rank'), rank);
            bits.append(r);
        }
        bits.append(role, secLabel);
        row.append(top, bits);
        list.append(row);
    }
    if (!c.members.length) list.append(el('p', 'notes', 'Nobody in it directly yet.'));
    out.push(list);
    if (through.length) {
        const more = el('details', 'snpc-cr-through');
        more.append(el('summary', 'notes', `Through groups inside (${through.length})`));
        more.append(el('p', 'notes', through.map(m => `${nameOf(m.key)} (${m.via})`).join(', ')));
        out.push(more);
    }
    // Who the story of this chat had join or leave: the list above is the world's.
    const came = storyChanges().filter(x => (x.op === 'join' || x.op === 'leave') && x.circle.toLowerCase() === c.name.toLowerCase());
    if (came.length) out.push(storyChangeList(came, 'In this chat'));
    const add = el('div', 'snpc-cr-add snpc-gr-add');
    const who = personPicker(source, '', { allowUnlisted: true, placeholder: 'Add a member: type a name…' });
    const role = el('input', 'text_pole');
    role.placeholder = 'Role (member)';
    const said = el('small', 'notes');
    add.append(who, role, button('fa-plus', 'Add member', '', () => {
        said.textContent = '';
        changeCanon(w, (r) => {
            const x = circleById(r.circles, c.id);
            const p = takePick(w, r, who.value);
            if (!x) return false;
            if (!p) { said.textContent = 'Pick someone, or type a name.'; return false; }
            setMember(x, p.key, { role: role.value.trim() || 'member' });
            return true;
        });
    }), said);
    out.push(add);

    const show = (id) => { crSel = id; ctx.redraw(); };
    const redraw = () => ctx.redraw();
    out.push(groupFold('ties', 'Friends and enemies', tiesInShort(c), [friendsBox(c, { redraw, show })]));
    if (cognitionSettings().standing.reputation) {
        const n = [...chatReputations().values()].filter(e => e.circle === c.id).length;
        out.push(groupFold('people', 'What they think of people', n ? `${n} ${n === 1 ? 'person' : 'people'}` : 'Nobody yet', [reputationBox(c, { redraw })]));
    }

    // Ranks are optional: a group of friends has none.
    const rankBox = el('label', 'snpc-cog-field-check snpc-cr-ranked');
    const ranked = el('input');
    ranked.type = 'checkbox';
    ranked.checked = c.ranked;
    ranked.addEventListener('change', () => edit((x) => {
        x.ranked = ranked.checked;
        // Turning ranks on for the first time: number everyone in the order they are listed.
        if (x.ranked && !x.members.some(m => m.rank)) x.members.filter(m => !isFormer(m.role)).forEach((m, i) => { m.rank = i + 1; });
        return true;
    }));
    rankBox.append(ranked, el('span', '', 'Members have a rank, 1 the highest'));
    out.push(groupFold('ranks', 'Ranks', c.ranked ? 'On' : 'Off', [rankBox, el('p', 'notes', c.ranked ? 'Set each rank in the list of members above. Two members can share one.' : 'Leave this off for a group of friends.')]));

    const parent = el('select', 'text_pole');
    parent.append(new Option('Inside no other group', ''));
    for (const o of rec.circles) if (o.id !== c.id && canNest(rec.circles, c.id, o.id)) parent.append(new Option(`Inside ${o.name}`, o.id));
    parent.value = c.parentId;
    parent.setAttribute('aria-label', 'Which bigger group it sits inside');
    parent.addEventListener('change', () => edit((x, r) => { if (!canNest(r.circles, c.id, parent.value)) return false; x.parentId = parent.value; return true; }));
    const secretBox = el('label', 'snpc-cog-field-check');
    const secret = el('input');
    secret.type = 'checkbox';
    secret.checked = c.secret;
    secret.addEventListener('change', () => edit((x) => { x.secret = secret.checked; return true; }));
    secretBox.append(secret, el('span', '', 'Secret group (only its members know it exists)'));
    // The note the search and the recall agent can find for this group (cognition-kin-recall-core.js).
    const noteBox = el('details', 'snpc-cr-details');
    noteBox.append(el('summary', '', 'What the recall agent can find'));
    noteBox.append(el('div', 'notes snpc-cr-note', circleNoteText(rec, c.id, nameOf)
        || 'Nothing: this group is secret, or sits inside a secret group, so it has no note anyone can find. Its members still have it in mind.'));
    const acts = el('div', 'snpc-cog-bar');
    acts.append(button('fa-circle-plus', 'New group inside', `A new group inside ${c.name}`, () => { crSel = '__new__'; newInside = c.id; ctx.redraw(); }));
    if (crView === 'map' && rec.circles.some(x => x.parentId === c.id)) acts.append(button('fa-right-to-bracket', 'Open on the map', `Go inside ${c.name}`, () => { crFocus = c.id; ctx.redraw(); }));
    acts.append(button('fa-trash', 'Delete this group', 'Asks first, and says what happens to the groups inside it.', async () => {
        const yes = await Popup.show.confirm(`Delete ${c.name}?`, removeWarning(rec.circles, c.id, (x) => x.members, nameOf, [conflictsGoWarning(rec, c.id), standingGoWarning(chatWorld(w).world, cognitionStore(), c.id), reputationGoWarning(chatWorld(w).world, cognitionStore(), c.id)].filter(Boolean).join(' ')));
        if (!yes) return;
        forgetStandingOf(c.id);
        changeCanon(w, (r) => { r.circles = removeCircle(r.circles, c.id); return true; });
        if (crFocus === c.id) crFocus = c.parentId || '';
        crSel = '';
        ctx.redraw();
    }, 'is-danger'));
    const more = groupFold('more', 'More', 'name, kind, where it sits, secret', [
        field('Name', c.name, 'Group name', (x, v, r) => renameCircle(r.circles, x.id, v)),
        field('Kind', c.kind, 'house, order, crew, club', (x, v) => { x.kind = v.trim(); return true; }),
        field('Other names', c.aliases.join(', '), 'Names the story may use for it, with commas', (x, v) => {
            x.aliases = v.split(',').map(s => s.trim()).filter(Boolean).slice(0, 10);
            return true;
        }),
        parent, secretBox, noteBox, acts,
    ]);
    if (crJustMade === c.id) { more.open = true; crJustMade = ''; }
    out.push(more);
    return out;
}

/* ---- the list of groups (Jan 1): what the Groups tab opens on; the map is a button away ---- */

/** The group the list was left for. */
let crLeft = '';

/** Opens one group on the Groups tab, the next time it is drawn ('' for the list). */
export function openGroup(id = '') { crSel = id; crView = 'list'; crListFind = ''; }

/** One group of the list, with the groups inside it. */
function groupCard(w, live, c, nameOf, ctx, { nested = true, standings }) {
    const box = el('div', 'snpc-gr-card');
    box.dataset.group = c.id;
    const head = el('button', 'snpc-gr-head');
    head.type = 'button';
    head.dataset.focus = `group ${c.id}`;
    const ties = tiesOfGroup(live, standings, c.id).filter(t => ['war', 'feud', 'rivals', 'distrust', 'hostile', 'allied'].includes(t.choice));
    const words = el('span', 'snpc-gr-words');
    words.append(el('b', '', c.name));
    const small = el('small', 'notes', [c.kind, c.secret ? 'secret' : ''].filter(Boolean).join(', '));
    for (const t of ties.slice(0, 2)) small.append(small.textContent ? ' · ' : '', el('span', `snpc-gr-tie is-${t.side}`, t.words));
    if (ties.length > 2) small.append(` · ${ties.length - 2} more`);
    words.append(small);
    const members = membersOf(live.circles, c.id).filter(m => !isFormer(m.role));
    const faces = el('span', 'snpc-gr-faces');
    faces.append(...members.slice(0, 5).map(m => portrait(w, live, m.key, nameOf, 28)));
    if (members.length > 5) faces.append(el('small', 'notes', `+${members.length - 5}`));
    faces.setAttribute('aria-hidden', 'true');
    head.append(words, faces);
    head.setAttribute('aria-label', `${c.name}, ${members.length} ${members.length === 1 ? 'person' : 'people'}`);
    head.addEventListener('click', () => { crLeft = c.id; crSel = c.id; ctx.redraw(); ctx.view?.querySelector?.('.snpc-cog-top')?.scrollIntoView?.({ block: 'start' }); });
    box.append(head);
    if (nested) for (const x of live.circles.filter(y => y.parentId === c.id).sort((m, n) => m.name.localeCompare(n.name))) box.append(groupCard(w, live, x, nameOf, ctx, { standings }));
    return box;
}

/** The list, one group's page, or the form of a new one. */
function renderGroupList(body, w, rec, source, ctx) {
    const live = chatWorld(w).world;
    const { nameOf } = kinNames(live, cardsOf(w));
    if (crSel) {
        const page = el('div', 'snpc-gr-page');
        const back = button('fa-arrow-left', 'All groups', '', () => {
            crSel = ''; ctx.redraw();
            // Back at the group it was opened from, not at the top of a long list.
            const was = crLeft && ctx.view?.querySelector?.(`.snpc-gr-card[data-group="${CSS.escape(crLeft)}"]`);
            was?.scrollIntoView?.({ block: 'center' });
            crLeft = '';
        });
        back.dataset.focus = 'groups back';
        page.append(back);
        if (crSel === '__new__') page.append(circleSide(w, rec, nameOf, source, ctx));
        else {
            const c = circleById(rec.circles, crSel);
            page.append(el('h4', 'snpc-gr-title', c.name), ...groupParts(w, rec, c, kinNames(rec, cardsOf(w)).nameOf, source, ctx));
        }
        body.append(page);
        return;
    }
    const shown = groupCircles(rec, cardsOf(w), shownGroup());
    const standings = chatStandings(live);
    const host = el('div', 'snpc-gr-list');
    const fill = () => {
        const q = crListFind.trim().toLowerCase();
        const all = shown.map(c => circleById(live.circles, c.id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
        const ids = new Set(all.map(c => c.id));
        const hits = q ? all.filter(c => [c.name, c.kind, c.about, ...c.aliases, ...c.members.map(m => nameOf(m.key))].some(x => String(x).toLowerCase().includes(q)))
            : all.filter(c => !ids.has(c.parentId));
        host.replaceChildren(...hits.map(c => groupCard(w, live, c, nameOf, ctx, { nested: !q, standings })));
        if (!hits.length) host.append(el('p', 'notes', q ? 'No group or member of that name.' : shownGroup() !== null && rec.circles.length ? 'No group here has anyone from this category. Show Everyone to see them all.' : 'No groups yet: a house, an order, a crew, a group of friends. Press New group to add one.'));
    };
    const find = el('input', 'text_pole snpc-gr-find');
    find.type = 'search';
    find.placeholder = 'Find a group, or who is in one';
    find.setAttribute('aria-label', 'Find a group, or who is in one');
    find.dataset.focus = 'groups find';
    find.value = crListFind;
    find.addEventListener('input', () => { crListFind = find.value; fill(); });
    fill();
    if (rec.circles.length > 4) body.append(find);
    body.append(host);
    // A group the story made is in this chat only, until it is saved to the world.
    const made = storyChanges().filter(x => x.op === 'join' && !rec.circles.some(c => c.name.toLowerCase() === x.circle.toLowerCase()));
    if (made.length) body.append(storyChangeList(made, 'Groups only in this chat\'s story'));
}

/** Whether either tab is shown. */
export const familyTabsOn = () => ({ family: Boolean(cognitionSettings().familyTrees), circles: Boolean(cognitionSettings().circles) });

/** For tests: forget what was picked. */
export function resetFamilyTabs() {
    group = null; crZoom = null; crScroll = { left: 0, top: 0, key: '' }; famSel = ''; famEdit = ''; famFill = null; famZoom = 1; famFit = 'auto'; closeSecret(); famView = 'canon'; famScroll = { left: 0, top: 0, key: null };
    crSel = ''; crFocus = ''; crFind = ''; newInside = ''; crLines = false; crView = 'list'; crListFind = '';
    resetStandingBox();
}
