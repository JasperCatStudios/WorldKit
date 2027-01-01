import { eventSource, event_types } from '../../../../events.js';
import { warmthOf } from './cognition-orbit-core.js';
import { getContext } from '../../../../st-context.js';
import { Popup } from '../../../../popup.js';
import { redrawWhenIdle } from './ui-edit-guard.js';
import { morphChildren } from './ui-morph.js';
import { cognitionRevision } from './cognition-rev.js';
import { buildCognitionSoFarBox } from './ui-cognition-sofar.js';
import { renderRecord, scenesToLookAt, openRecordAt } from './ui-cognition-record.js';
import { renderMinds, mindsShown, askForScene, renderPersonMind } from './ui-cognition-scenes.js';
import { renderSecrets } from './ui-secrets.js';
import { renderPersonTies, renderTiesWithoutChat, tieBetween, setTieBetween } from './ui-person-ties.js';
import { goTo } from './ui-nav.js';
import { SOFAR_CHANGED_EVENT, SOFAR_SENT_EVENT } from './cognition-sofar.js';
import { buildCognitionSettingsBox, buildCognitionReadingBox, buildCognitionPlacesBox } from './ui-cognition-settings.js';
import { buildCognitionTidyBox } from './ui-cognition-tidy.js';
import { buildFamiliesBox } from './ui-cognition-kin.js';
import { renderFamilyTab, renderCirclesTab, familyTabsOn, openGroup } from './ui-cognition-family.js';
import { findRelationship, momentsOf, isPlayerId, activityChanges } from './cognition-store-core.js';
import { MEMORY_KIND_WORDS, kindLabel, unsortedMemories } from './cognition-sort-core.js';
import {
    button, buildForm, swapIn, pickSource, whoKnewRows, askDropMemories, MEMORY_FIELDS, EVENT_FIELDS, SECRET_FIELDS, KNOWLEDGE_FIELDS, SIDE_FIELDS,
} from './ui-cognition-form.js';
import { loopCard } from './ui-cognition-loops.js';
import { renderDeaths, anyDeaths } from './ui-cognition-deaths.js';
import { deathsOn } from './cognition-deaths.js';
import { sortOldMemories, sorting, stopSorting } from './cognition-sort.js';
import { rereadChat, learnLocalContext, planReread, rereadConnection, catchingUp, stopCatchUp, checkEventAgain } from './cognition-extract.js';
import {
    cognitionStore, cognitionRoster, currentPlayerId, editByHand, removeByHand, undoActivityBond, forgetByHand, setEventAwarenessByHand,
    undoRecord, setRelationshipByHand, setRulesByHand, putBackRelationship, applyTiesToCast, cognitionCounts,
    exportCognitionFile, importCognitionFile, COGNITION_CHANGED_EVENT,
} from './cognition.js';
import { allArchivedMemories } from './cognition-archive.js';
import { whoKnowsEvent, rememberedBy, pairSummary, AWARENESS_WORDS, METHOD_WORDS } from './cognition-view-core.js';
import { peopleChips, tagChips, meter, facts, card } from './ui-cognition-cards.js';
import { entryForm } from './ui-cognition-fix.js';

/**
 * Saves a file of the chat or of one character, with the older memories from the chat's memory file
 * read whole. If that file cannot be read, the rest is still saved, and the gap is said.
 */
async function exportWhole(opts = {}) {
    let archived = [];
    if (!opts.memoryId) {
        try {
            const store = cognitionStore();
            archived = (await allArchivedMemories(store)).filter(m => !opts.character || m.holder === opts.character);
        } catch (err) {
            say('warning', `This chat's older memories could not be read from its memory file, so the saved file leaves them out. ${err?.message || err}`);
        }
    }
    return exportCognitionFile({ ...opts, archived });
}

/**
 * WorldKit Cognition on screen (fork): what each person in this chat remembers, knows, keeps secret and has left open, and how each one
 * sees the others. The reader fills it from the story; everything here can be added and fixed by hand.
 *
 * It was one screen with everything in it; since Jan 1 it is four pages of the menu and three tabs of a character, all drawn by this file,
 * each view keeping its own page (PAGES):
 *   timeline  the story scene by scene (ui-cognition-scenes.js), the Story record, and who died
 *   secrets   every secret, to find and change (ui-secrets.js)
 *   family    the family tree and the groups (ui-cognition-family.js)
 *   settings  Cognition's switches, and reading the story
 *   person    one character's mind, secrets or relationships, on their own page
 * This file has the top bar, the panels, and the card each kind of record is shown on.
 *
 * People are picked by searching or by portrait, never from one long list: a world can hold hundreds of
 * characters. Who said or told something can also be someone with no card, kept by name.
 *
 * Saved records always use names, never he, she or they: a small model reading "she told him"
 * cannot tell who is meant. The editors check for those words and ask once before saving.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const say = (kind, text) => {
    try { globalThis.toastr?.[kind]?.(text); } catch { /* no toasts in this page */ }
};

/** What each person holds, scene by scene (ui-cognition-scenes.js). */
const MINDS_TAB = ['minds', 'Scenes', 'fa-clock-rotate-left', 'What each person remembers, knows, feels and hides, scene by scene or by who it is about.'];
/** The chat's own tab: the story so far, scene by scene. It is the same whoever is picked. */
const recordTab = () => {
    const n = scenesToLookAt();
    return ['record', n ? `Story record (${n})` : 'Story record', 'fa-book', n ? `The story so far, scene by scene. ${n} ${n === 1 ? 'scene needs' : 'scenes need'} a look: a message was edited after it was written.` : 'The story so far, scene by scene: read it, find a scene and fix what is wrong.'];
};
/** The world's tabs, shown when Family Trees or Circles is on. They are the same whoever is picked. */
const WORLD_TABS = [
    ['family', 'Family tree', 'fa-sitemap', 'Everyone in this world\'s family tree, with zoom. Press someone to see and add to their family.', 'family'],
    ['circles', 'Groups', 'fa-people-group', 'This world\'s groups: houses, orders, crews, clubs, and the groups inside them.', 'circles'],
];
/** Only there once somebody has died, or while a death is being written down. */
const DEATHS_TAB = ['deaths', 'Who died', 'fa-cross', 'Everyone who died in this chat, how, and when and where it was in the story.'];
let addingDeath = false;
const WORLD_TAB_IDS = WORLD_TABS.map(t => t[0]);
const worldTabs = () => { const on = familyTabsOn(); return WORLD_TABS.filter(t => on[t[4]]); };

/** The tab row. */
function tabBar(view, list) {
    const bar = el('div', 'sillynpc-charview-tabs snpc-cog-tabs');
    for (const [id, label, icon, hint] of list) {
        const t = el('button', `sillynpc-charview-tab${tab === id ? ' active' : ''}`);
        t.type = 'button';
        t.title = hint;
        t.dataset.focus = `tab ${id}`;
        t.append(el('i', `fa-solid ${icon}`), document.createTextNode(` ${label}`));
        t.addEventListener('click', () => { if (t.classList.contains('active')) return; setTab(pageOf(view).page, id); renderCognitionView(view); });
        bar.append(t);
    }
    return bar;
}

/** Draws a world tab into body; false when `tab` is not one. */
function renderWorldTab(body, ctx) {
    try {
        if (tab === 'record') {
            const view = ctx.view;
            renderRecord(body, { view, redraw: ctx.redraw, openRecord: x => openLinked(view, x), openSettings: () => openRecordSettings(view) });
        } else if (tab === 'family') renderFamilyTab(body, ctx);
        else if (tab === 'circles') renderCirclesTab(body, ctx);
        else return false;
    } catch (err) {
        console.error('[Worldkit] Cognition view failed', tab, err);
        body.append(el('p', 'notes', 'This part could not be drawn.'));
    }
    return true;
}

/** Goes to a record that may hold the same mistake, in its scene. */
function openLinked(view, item) {
    showInCognition({ who: item.home, kind: item.kind, id: item.id });
    renderCognitionView(view);
    view.querySelector('.snpc-cog-top')?.scrollIntoView({ block: 'start' });
}

/** Opens the Timeline at one place, from another page. target: see showInCognition. */
function openTimeline(target) {
    showInCognition(target);
    goTo('timeline');
}

/** Opens the Family and groups page: 'family' or 'circles', and there one group ('' for the list). */
export function openFamilyPage(which, groupId = '') {
    setTab('family', which);
    if (which === 'circles') openGroup(groupId);
    goTo('family');
}

/**
 * Turns the Cognition screen to one scene, shown the next time it is drawn. To open the menu there as well: openCognitionAt in ui-manage.js.
 * @param {{ who?: string, about?: string, scene?: string, messageId?: number, kind?: string, id?: string }} target
 *   about: a character's ID, for everything about them in everyone's minds. Else who: a character's ID, whose mind to show (left out: everyone's). Then one of: a record (kind: memory, knowledge, relationship, moment,
 *   loop, event or secret, and its id), which opens in its scene; messageId, for the scene that message was read into; or a scene's key.
 */
export function showInCognition(target = {}) {
    setTab('timeline', 'minds');
    askForScene(target);
}

function openRecordSettings() {
    wantedBox = '.snpc-cog-sofar-box';
    goTo('cognition');
}

/** The pages (see the top of this file), what each is called, and which of its tabs is open. */
const PAGES = {
    timeline: ['Timeline', 'minds'], secrets: ['Secrets', 'secrets'], family: ['Family and groups', 'family'], settings: ['Cognition settings', 'settings'], person: ['', 'person'],
};
const tabs = Object.fromEntries(Object.entries(PAGES).map(([id, x]) => [id, x[1]]));
/** Which page each view is: { page, part, char } (part and char: a character's own tabs). */
const pages = new WeakMap();
const pageOf = (view) => pages.get(view) || { page: 'timeline' };
/** The open tab of the view being drawn. */
let tab = 'minds';
let drawing = 'timeline';
function setTab(page, id) { tabs[page] = id; if (drawing === page) tab = id; }
/** A settings box to open the next time the settings are drawn: another page asked for it. */
let wantedBox = '';
/** Whether the panel for reading the story and for files is open. */
let reading = false;
let currentView = null;
let listening = false;
let catchUpCount = 30;
/** What the last re-read came to, so a redraw does not lose it. */
let rereadStatus = '';
const settingBoxes = new WeakMap();
const liveOf = new WeakMap();
let redrawTimer = null;

/**
 * A change to the chat's Cognition redraws the screen, gathered up: a re-read saves after each
 * message. The redraw itself only changes what changed (renderCognitionView).
 */
function laterRedraw() {
    if (!currentView?.isConnected || redrawTimer) return;
    redrawTimer = setTimeout(() => {
        redrawTimer = null;
        if (currentView?.isConnected) redrawWhenIdle(currentView, () => renderCognitionView(currentView));
    }, catchingUp() ? 1000 : 250);
}

/** Which open folds the view has, by their headings (the settings boxes keep their own). */
function openDetailKeys(view) {
    const out = new Set();
    view.querySelectorAll('details[open]').forEach((d) => { out.add(detailKey(d)); });
    return out;
}
function detailKey(d) {
    const parts = [];
    for (let n = d; n && n.matches; n = n.parentElement?.closest('details')) parts.unshift(n.dataset.fold || n.querySelector(':scope > summary')?.textContent?.trim() || '');
    return parts.join(' / ');
}
function reopenDetails(view, keys, keep) {
    if (!keys.size) return;
    view.querySelectorAll('details').forEach((d) => {
        if (keep.some(b => b === d || b.contains(d))) return;
        if (keys.has(detailKey(d))) d.open = true;
    });
}

/* ------------------------------------------------------------------ small helpers */

function sourceWords(rec) {
    const s = rec?.source || {};
    if (s.type === 'chat') return s.messageId !== null && s.messageId !== undefined ? `read from message ${s.messageId}` : 'read from the story';
    if (s.type === 'hand') return Number.isInteger(s.messageId) ? `read from message ${s.messageId}, put right by you` : 'set by hand';
    if (s.type === 'import') return 'imported';
    if (s.type === 'tie') return 'from a known tie';
    if (s.type === 'activity') return s.label ? `from the activity ${s.label}` : 'from an activity';
    if (s.type === 'identity') return 'from a hidden identity';
    if (s.type === 'kin') return String(s.key || '').startsWith('kin:cover:') ? 'from the family tree: the cover story of a secret, told to everyone in the cast who is not in on it' : 'from the family tree';
    return '';
}

/* ------------------------------------------------------------------ the view */

/**
 * @param {HTMLElement} view
 * @param {{ page?: string, part?: string, char?: object }} [what] which page this view is (PAGES); kept, so a redraw need not say it
 */
export function renderCognitionView(view, what = null) {
    if (!view) return;
    if (what) pages.set(view, what);
    const { page } = pageOf(view);
    drawing = page;
    tab = tabs[page];
    if (view.isConnected || !currentView?.isConnected) currentView = view;
    if (!listening) {
        listening = true;
        eventSource.on(COGNITION_CHANGED_EVENT, laterRedraw);
        // Which of the people is you.
        eventSource.on(event_types.PERSONA_CHANGED, laterRedraw);
        // Its writing says how far it is without changing Cognition.
        eventSource.on(SOFAR_CHANGED_EVENT, () => { if (tabs.timeline === 'record') laterRedraw(); });
        eventSource.on(SOFAR_SENT_EVENT, () => { if (tabs.timeline === 'record') laterRedraw(); });
    }
    // A drawing for the settings search (off screen) must not cancel the real screen's redraw.
    if (view === currentView) {
        clearTimeout(redrawTimer);
        redrawTimer = null;
    }
    const panel = view.closest('.sillynpc-tab-panel');
    const scroll = panel?.scrollTop ?? 0;
    const live = staticPart(view);
    const wasOpen = openDetailKeys(live);
    // The new drawing is made off screen, then only what changed goes on screen: an unchanged row
    // keeps its open folds and any form open on it (ui-morph.js).
    const next = el('div');
    drawLive(view, next);
    // What the screen shows: the chat, the tab and the person. Another of any of them is a new
    // screen, drawn whole: a kept row held buttons bound to the person shown before (Add a memory
    // then filed it under them), and a form left open stood in for a row of the new tab.
    const mine = pageOf(view);
    const shows = `${getContext()?.chatId || ''}|${tab}|${tab === 'minds' ? mindsShown() : ''}|${mine.part || ''}|${mine.char?.id || ''}`;
    const sameScreen = drawnShows.get(view) === shows;
    drawnShows.set(view, shows);
    // Every row carries the number of Cognition's last change, so after a change only the rows
    // someone is using are kept; the rest are new, with buttons that act on what is there now.
    stampRevision(next, `${shows}|${cognitionRevision()}`);
    // The Family tree and Circles tabs are drawn whole each time and keep their own place (zoom,
    // scroll, what is picked). Matching their nodes kept the old ones whenever the focus sat in a
    // text box there (a name search, a role), so presses seemed to do nothing until the focus left.
    const spine = sameChat(view) ? live.querySelector('.snpc-cog-spine')?.scrollTop || 0 : 0;
    const focus = focusIn(view);
    if (tab === 'record' || WORLD_TAB_IDS.includes(tab) || !sameScreen) live.replaceChildren(...next.childNodes);
    else morphChildren(live, next);
    reopenDetails(live, wasOpen, []);
    const list = live.querySelector('.snpc-cog-spine');
    if (list && spine) list.scrollTop = spine;
    focus?.();
    if (panel) panel.scrollTop = scroll;
}

/** What each view last showed (chat, tab, person, scene). */
const drawnShows = new WeakMap();
const drawnChat = new WeakMap();
/** Whether a view is drawn again for the chat it had. */
function sameChat(view) {
    const id = String(getContext()?.chatId || '');
    const same = drawnChat.get(view) === id;
    drawnChat.set(view, id);
    return same;
}

/** The focus of a redraw: a button that is drawn anew gets it back, and a search box keeps its caret. */
function focusIn(view) {
    const had = view.contains(document.activeElement) ? document.activeElement : null;
    const key = had?.dataset?.focus;
    if (!key) return null;
    const at = had.tagName === 'INPUT' ? [had.selectionStart, had.selectionEnd] : null;
    return () => {
        if (had.isConnected && document.activeElement === had) return;
        const now = [...view.querySelectorAll('[data-focus]')].find(n => n.dataset.focus === key);
        now?.focus({ preventScroll: true });
        if (now && at) try { now.setSelectionRange(...at); } catch { /* not a box with a caret */ }
    };
}

/** Marks every row the morph compares (the children of each container) with `rev`. */
function stampRevision(node, rev) {
    for (const child of node.children) {
        if (child.hasAttribute('data-morph')) stampRevision(child, rev);
        else child.setAttribute('data-rev', rev);
    }
}

/**
 * The part of the screen that holds nothing of the chat (the heading, the intro and the settings
 * boxes), made once per view, and the box everything else is drawn in.
 */
function staticPart(view) {
    const have = liveOf.get(view);
    if (have && have.parentNode === view) return have;
    view.replaceChildren();
    view.classList.add('snpc-cognition');
    const { page } = pageOf(view);
    view.dataset.page = page;
    const live = el('div', 'snpc-cog-live');
    live.setAttribute('data-morph', '');
    liveOf.set(view, live);
    // On a character's page the character's own heading and tabs are above it.
    if (page === 'person') { view.append(live); return live; }
    const top = el('div', 'snpc-cog-top');
    top.append(el('h3', 'sillynpc-section-title', PAGES[page][0]), el('div', 'snpc-cog-tabs-host'));
    // Each says what it opens in words, not by an icon alone (Jessica, Dec 31).
    const small = (icon, words, title, run) => {
        const b = el('button', 'snpc-cog-top-btn');
        b.type = 'button';
        b.title = title;
        const i = el('i', `fa-solid ${icon}`);
        i.setAttribute('aria-hidden', 'true');
        b.append(i, el('span', 'snpc-cog-top-words', words));
        b.addEventListener('click', run);
        return b;
    };
    if (page === 'timeline') {
        const book = small('fa-book-open-reader', 'Read & export', 'Read the story, export and import', () => { reading = !reading; renderCognitionView(view); });
        book.classList.add('is-reading');
        book.setAttribute('aria-expanded', 'false');
        top.append(book);
    }
    if (page !== 'settings') {
        const gear = small('fa-gear', 'Settings', 'Cognition settings', () => goTo('cognition'));
        gear.classList.add('is-gear');
        top.append(gear);
        view.append(top, live);
        return live;
    }
    // A fold that is always open: the settings search opens the folds around what it found.
    const box = el('details', 'snpc-cog-gear');
    box.open = true;
    const label = el('summary', 'snpc-cog-gear-label', 'Cognition settings');
    label.tabIndex = -1;
    label.setAttribute('aria-hidden', 'true');
    box.append(label, el('p', 'notes sillynpc-tab-intro',
        'Cognition is what each person in this chat remembers, knows and keeps secret, and how each one sees the others. It is kept per chat. '
        + 'Each reply is read for it, everything can be added and fixed by hand, and each person\'s own part goes to the story before each reply. Records always use names, never he, she or they.'));
    let boxes = settingBoxes.get(view);
    if (!boxes) {
        boxes = [buildCognitionSettingsBox(), buildCognitionSoFarBox({ openRecord: () => { setTab('timeline', 'record'); goTo('timeline'); } }), buildCognitionPlacesBox(), buildCognitionReadingBox(), buildCognitionTidyBox(), buildFamiliesBox()];
        settingBoxes.set(view, boxes);
    }
    box.append(...boxes);
    view.append(top, box, live);
    return live;
}

/** Puts the tab row in the top bar, which is not drawn again: only when it says something new. */
function showTabs(view, list) {
    const host = view.querySelector('.snpc-cog-tabs-host');
    if (!host) return;
    const bar = tabBar(view, list);
    if (host.firstChild?.outerHTML !== bar.outerHTML) {
        const had = host.contains(document.activeElement) ? document.activeElement.dataset.focus : '';
        host.replaceChildren(bar);
        if (had) [...bar.children].find(b => b.dataset.focus === had)?.focus({ preventScroll: true });
    }
    view.querySelector('.snpc-cog-top-btn.is-reading')?.setAttribute('aria-expanded', String(reading));
}

/** A character's own tab: what they know, their secrets, or who they are to others. */
function drawPerson(view, next) {
    const { part, char } = pageOf(view);
    const body = el('div', 'snpc-cog-body snpc-per');
    body.setAttribute('data-morph', '');
    next.append(body);
    const redraw = () => renderCognitionView(view);
    const store = cognitionStore();
    try {
        if (!store) {
            if (part === 'ties') renderTiesWithoutChat(body, { redraw, openFamily: openFamilyPage }, char);
            else body.append(el('p', 'notes', part === 'secrets' ? 'Secrets belong to the chat they happened in. Open a chat to see them here.' : ''));
            return;
        }
        const roster = cognitionRoster();
        const who = roster.canon(String(char.id));
        const ctx = sharedCtx(view, { store, roster, people: pickSource(store, roster), who, name: roster.nameOf(who), char, redraw });
        if (part === 'secrets') renderSecrets(body, ctx);
        else if (part === 'ties') renderPersonTies(body, { ...ctx, pair: (other) => renderPair({ ...ctx, before: true }, other) });
        else renderPersonMind(body, ctx, who);
    } catch (err) {
        console.error('[Worldkit] Cognition view failed', part, err);
        body.append(el('p', 'notes', 'This part could not be drawn.'));
    }
}

/** What every page that lists entries draws with: how each kind of entry looks opened, and the ways to other pages. */
function sharedCtx(view, ctx) {
    return {
        ...ctx, view, chatId: String(getContext()?.chatId || ''), later: laterTyped, openTimeline, openFamily: openFamilyPage, openPerson: (id) => goTo('characters', id),
        cards: { entry: (e, who) => entryCard({ ...ctx, who, name: ctx.roster.nameOf(who) }, e), event: (e) => (e.secret ? secretCard(ctx, e) : eventCard(ctx, e)) },
    };
}

/** Everything of the open chat, drawn into `next` (off screen). */
function drawLive(view, next) {
    const { page } = pageOf(view);
    if (page === 'person') { drawPerson(view, next); return; }
    const store = cognitionStore();
    if (page === 'settings') {
        if (store) renderOverview(next, view);
        if (wantedBox) {
            const box = view.querySelector(wantedBox);
            wantedBox = '';
            if (box) { box.open = true; setTimeout(() => box.scrollIntoView?.({ block: 'start' }), 0); }
        }
        return;
    }
    if (page === 'family') {
        const list = worldTabs();
        showTabs(view, list);
        if (!list.length) { next.append(el('p', 'notes', 'Family trees and groups are both switched off. Turn them on in the Settings, under Sending Cognition to the story. What you wrote is kept.')); return; }
        if (!list.some(t => t[0] === tab)) setTab('family', list[0][0]);
        showTabs(view, list);
        const body = el('div', 'snpc-cog-body');
        body.setAttribute('data-morph', '');
        next.append(body);
        // A world's family tree and groups are canon, so they can be edited with no chat open.
        const roster = store ? cognitionRoster() : null;
        renderWorldTab(body, { view, store, roster, people: store ? pickSource(store, roster) : null, who: '', name: '', redraw: () => renderCognitionView(view) });
        return;
    }
    if (!store) {
        next.append(el('p', 'notes', page === 'secrets' ? 'Open a chat to see its secrets.' : 'Open a chat to see its timeline.'));
        showTabs(view, []);
        return;
    }
    const roster = cognitionRoster();
    const people = pickSource(store, roster);
    const deaths = deathsOn() && (anyDeaths(store) || addingDeath) ? [DEATHS_TAB] : [];
    if (tab === 'deaths' && !deaths.length) setTab('timeline', 'minds');
    if (page === 'timeline') showTabs(view, [MINDS_TAB, recordTab(), ...deaths]);
    if (reading && page === 'timeline') renderOverview(next, view);
    else if (catchingUp() || sorting()) next.append(busyRow(view));

    const body = el('div', 'snpc-cog-body');
    body.setAttribute('data-morph', '');
    next.append(body);
    const redraw = () => renderCognitionView(view);
    const ctx = sharedCtx(view, { view, store, roster, people, who: '', name: '', redraw });
    if (renderWorldTab(body, ctx)) return;
    try {
        if (page === 'secrets') renderSecrets(body, ctx);
        else if (tab === 'deaths') renderDeaths(body, { ...ctx, buildForm, button, swapIn, adding: addingDeath, setAdding: (on) => { addingDeath = on; redraw(); } });
        else renderMinds(body, {
            ...ctx, savePerson: async (id) => { if (!await exportWhole({ character: id })) say('info', `Nothing is recorded for ${roster.nameOf(id)} yet.`); },
            openRecord: (from, until) => { openRecordAt(from, until); setTab('timeline', 'record'); redraw(); view.querySelector('.snpc-cog-top')?.scrollIntoView({ block: 'start' }); },
            forgetPerson: async (id) => {
                const name = roster.nameOf(id) || 'this person';
                const ok = await Popup.show.confirm(`Forget ${name} in this chat?`,
                    `Every memory, piece of knowledge and relationship ${name} has in this chat goes, and ${name} is taken out of other people's records. The character card stays.`);
                if (ok) forgetByHand(id);
            },
        });
    } catch (err) {
        console.error('[Worldkit] Cognition view failed', tab, err);
        body.append(el('p', 'notes', 'This part could not be drawn.'));
    }
}

let typedTimer = null;
/** A redraw for what is typed in a search box, once the typing rests. */
function laterTyped() {
    clearTimeout(typedTimer);
    typedTimer = setTimeout(() => { typedTimer = null; if (currentView?.isConnected) renderCognitionView(currentView); }, 120);
}

/** One entry of the Minds page, whole. ctx.who: whose side it is seen from. */
function entryCard(ctx, e) {
    if (e.kind === 'memory') return memoryCard(ctx, e.r);
    if (e.kind === 'knowledge') return knowledgeCard(ctx, e.r);
    if (e.kind === 'secret') return secretCard(ctx, e.ev);
    if (e.kind === 'moment') return momentCard(ctx, e.r);
    if (e.kind === 'loop') return loopCard({ ...ctx, buildForm, button, swapIn, sourceWords }, e.r);
    return renderPair(ctx, ctx.who === e.who ? e.to : e.who);
}

/** While the chat is read with its panel closed: that it runs, how far it is, and the way back to Stop. */
function busyRow(view) {
    const row = el('div', 'snpc-cog-bar snpc-cog-busy');
    row.append(el('small', `notes${catchingUp() ? ' snpc-cog-reread-status' : ''}`, catchingUp() ? rereadStatus || 'Reading…' : 'Sorting old memories…'),
        button('Show', () => { if (pageOf(view).page === 'timeline') { reading = true; renderCognitionView(view); } else goTo('cognition'); }, { icon: 'fa-book-open-reader', title: 'Shows the panel with Stop' }));
    return row;
}

function renderOverview(view, screen) {
    const c = cognitionCounts() || {};
    const box = el('div', 'snpc-cog-overview snpc-cog-panel');
    box.append(el('b', 'snpc-cog-panel-title', 'Read the story'));
    box.append(el('div', 'snpc-cog-counts',
        `${c.memories || 0} memories${c.archived ? ` (and ${c.archived} older in the memory file)` : ''} · ${c.knowledge || 0} things known · ${c.relationships || 0} relationship sides · ${c.moments || 0} moments · ${c.events || 0} events · ${c.loops || 0} unfinished business`));
    const bar = el('div', 'snpc-cog-bar');
    bar.append(
        button('Export this chat', async () => {
            const n = await exportWhole();
            if (!n) say('info', 'Nothing is recorded in this chat yet.');
        }, { icon: 'fa-file-export', title: 'Save all of this chat\'s Cognition as a file, to bring into another chat' }),
        button('Import', async () => {
            const result = await importCognitionFile('merge').catch(err => ({ ok: false, message: String(err?.message || err) }));
            if (result) say(result.ok ? 'success' : 'warning', result.message);
        }, { icon: 'fa-file-import', title: 'Add a Cognition file to this chat. What is already here stays.' }),
        button('Replace', async () => {
            const ok = await Popup.show.confirm('Replace this chat\'s Cognition?', 'Everything recorded in this chat is swapped for what the file holds.');
            if (!ok) return;
            const result = await importCognitionFile('replace').catch(err => ({ ok: false, message: String(err?.message || err) }));
            if (result) say(result.ok ? 'success' : 'warning', result.message);
        }, { icon: 'fa-right-left', title: 'Swap this chat\'s Cognition for a file\'s', danger: true }),
        button('Set known ties', () => {
            const done = applyTiesToCast();
            say('info', done.length ? `Started ${done.length} relationship sides from known ties.` : 'No new pairs: every tie in this cast is already set, or no card has ties.');
        }, { icon: 'fa-link', title: 'Start the relationships the cast\'s cards name (Jeralt\'s son, Flayn\'s brother). A pair already in this chat is left alone.' }),
    );
    if (deathsOn() && !anyDeaths(cognitionStore())) bar.append(button('Someone died', () => { addingDeath = true; reading = false; setTab('timeline', 'deaths'); if (pageOf(screen).page === 'timeline') renderCognitionView(screen); else goTo('timeline'); }, { icon: 'fa-cross', title: 'Write down a death by hand. Deaths in replies, fights and missions are noted by themselves.' }));
    box.append(catchUpRow(), sortRow(), el('b', 'snpc-cog-panel-title', 'This chat\'s Cognition'), bar);
    view.append(box);
}

/** Reading earlier messages that were never read: the same read as after each reply, one message at a time. */
function catchUpRow() {
    const box = el('div', 'snpc-cog-catchup');
    const row = el('div', 'snpc-cog-bar');
    const n = el('input', 'text_pole');
    n.type = 'number';
    n.min = '1';
    n.max = '100000';
    n.value = String(catchUpCount);
    n.title = 'How many of the latest messages to look at. Messages read before are skipped.';
    n.addEventListener('change', () => { catchUpCount = Math.max(1, Math.min(100000, Number(n.value) || 30)); n.value = String(catchUpCount); });
    const conn = rereadConnection();
    const where = el('small', 'notes', conn.ok
        ? `On ${conn.name}${conn.remote ? ' (an online API)' : ''}, ${conn.contextTokens.toLocaleString()} tokens of context${conn.contextFrom === 'guess' ? ' (its preset gives none, so this is a guess; you can set it in Reading)' : ''}. Several messages go in each request.`
        : conn.why);
    const status = el('small', 'notes snpc-cog-reread-status', catchingUp() ? (rereadStatus || 'Reading…') : rereadStatus);
    const show = (text) => { rereadStatus = text; status.textContent = text; };
    const buttons = [];
    // Every copy of these buttons on the page, not only this drawing's: the screen draws itself
    // again while a read runs, and a copy left saying Stop started a new read when pressed.
    const setRunning = (on) => document.querySelectorAll('[data-catchup-label]').forEach(b => {
        const span = b.querySelector('span');
        if (span) span.textContent = on ? 'Stop' : b.dataset.catchupLabel;
    });
    const start = async (count, again = false) => {
        if (catchingUp()) { stopCatchUp(); show('Stopping after this request…'); return; }
        await learnLocalContext();
        const plan = planReread(count, { again });
        if (!plan.ok) { show(plan.why); return; }
        if (!plan.messages) { show('Every one of those messages was read already.'); return; }
        if (again) {
            const ok = await Popup.show.confirm(`Read the last ${plan.messages} ${plan.messages === 1 ? 'message' : 'messages'} again?`,
                'Each of them is read anew, and what its old reading kept is replaced by the new one. Use it after WorldKit learns to read better, or when an earlier reading missed people.');
            if (!ok) return;
        }
        if (plan.remote) {
            const ok = await Popup.show.confirm('Re-read on an online API?',
                `${plan.name} looks like an online API. Re-reading ${plan.messages} ${plan.messages === 1 ? 'message' : 'messages'} takes about ${plan.requests} ${plan.requests === 1 ? 'request' : 'requests'}, and up to as many again: a short one when a reading says he or she where WorldKit cannot tell who is meant, and a relationship check every few messages. That can cost money and count toward its rate limits. WorldKit waits a few seconds between requests. You can stop at any time.`);
            if (!ok) return;
        }
        setRunning(true);
        show(`Reading ${plan.messages} messages in about ${plan.requests} requests…`);
        const r = await rereadChat(count, (done, total) => { show(`Read ${done} of ${total}.`); document.querySelectorAll('.snpc-cog-reread-status').forEach(n => { n.textContent = rereadStatus; }); }, { again });
        setRunning(false);
        const kept = r.added ? ` Kept ${r.added} ${r.added === 1 ? 'thing' : 'things'}.` : '';
        const said = r.why && r.why !== 'stopped'
            ? `${r.last === null ? 'Stopped before any message was read' : `Stopped after message ${r.last}`}: ${r.why}. Read ${r.read} of ${r.total}.${kept} Press it again to go on from there.`
            : r.total ? `${r.why ? `Stopped${r.last === null ? '' : ` after message ${r.last}`}` : 'Done'}: read ${r.read} of ${r.total} messages in ${r.requests} ${r.requests === 1 ? 'request' : 'requests'}${r.checks ? `, with ${r.checks} relationship ${r.checks === 1 ? 'check' : 'checks'}` : ''}.${kept}` : 'Every one of those messages was read already.';
        show(said);
        document.querySelectorAll('.snpc-cog-reread-status').forEach(n => { n.textContent = said; });
        if (r.why && r.why !== 'stopped') say('warning', `Cognition re-read: ${said}`);
        laterRedraw();
    };
    for (const [label, count, icon, title, again = false] of [
        ['Catch up', () => catchUpCount, 'fa-forward', 'Read the latest messages that were never read, oldest first. Each message keeps its own undo.'],
        ['Whole chat', () => Infinity, 'fa-book-open', 'Read every message of this chat that was never read, hidden ones too, oldest first. Each message keeps its own undo.'],
        ['Read again', () => catchUpCount, 'fa-rotate', 'Read the latest messages again, read before or not. Each new reading replaces what that message\'s old one kept.', true],
    ]) {
        const b = button(catchingUp() ? 'Stop' : label, () => start(count(), again), { icon, title });
        b.dataset.catchupLabel = label;
        buttons.push({ button: b, label });
    }
    row.append(el('span', '', 'Read the last'), n, el('span', '', 'messages not read yet'), ...buttons.map(b => b.button));
    box.append(row, where, status);
    return box;
}

/** Sorting memories kept before the ten kinds. */
function sortRow() {
    const row = el('div', 'snpc-cog-bar');
    const store = cognitionStore();
    const left = store ? unsortedMemories(store).length : 0;
    if (!left && !sorting()) return row;
    const status = el('small', 'notes', `${left} ${left === 1 ? 'memory was' : 'memories were'} kept before the ten kinds.`);
    const go = button(sorting() ? 'Stop' : 'Sort old memories', async () => {
        if (sorting()) { stopSorting(); status.textContent = 'Stopping after this batch…'; return; }
        go.querySelector('span').textContent = 'Stop';
        const r = await sortOldMemories((done, rest) => { status.textContent = `Sorted ${done}, ${rest} left.`; });
        go.querySelector('span').textContent = 'Sort old memories';
        status.textContent = r.why ? `Sorted ${r.sorted}; stopped: ${r.why}.` : `Sorted ${r.sorted}.${r.left ? ` ${r.left} left.` : ''} Tidying up, Undo the last change puts a batch back.`;
    }, { icon: 'fa-layer-group', title: 'The Cognition connection picks the kind of each, 20 at a time. Only the kind changes. Each batch can be undone in Tidying up.' });
    row.append(go, status);
    return row;
}

/* ------------------------------------------------------------------ what happened, and moments */

/** Something that happened and is no secret, whole, with its buttons. */
function eventCard({ store, roster, people }, e) {
    const row = card();
    const head = el('div', 'snpc-cog-row-head');
    head.append(el('b', 'snpc-cog-card-title', e.summary || '(no words)'));
    if (e.truth !== 'true') head.append(el('span', 'snpc-cog-badge is-untrue', e.truth === 'false' ? 'not true' : 'unsure'));
    row.append(head);
    if (e.narrative) row.append(el('div', 'snpc-cog-text', e.narrative));
    const grid = facts([['Place', e.place], ['Story date', e.date]]);
    if (grid) row.append(grid);
    const all = whoKnowsEvent(store, e, roster.canon).map(p => ({ name: roster.nameOf(p.id), stand: p.stand, title: p.part ? `Saw: ${p.part}` : '' })).filter(p => p.name);
    if (all.length) row.append(peopleChips('Who knew', all));
    const foot = el('div', 'snpc-cog-row-foot');
    foot.append(el('small', 'notes', sourceWords(e)));
    const acts = el('span', 'snpc-cog-acts');
    acts.append(button('Edit', () => swapIn(row, back => buildForm(EVENT_FIELDS, e, { people, onSave: (data) => editByHand('event', e.id, data), onCancel: back })), { icon: 'fa-pen', title: 'Edit what happened' }));
    acts.append(button('Who knew', () => swapIn(row, back => whoKnewEditor(e, { store, roster, people }, back)), { icon: 'fa-users', title: 'Who knew: who took part, who did not know, who was told' }));
    acts.append(button('Delete what happened', async () => {
        const ok = await Popup.show.confirm('Delete what happened?', 'The event goes, and so does everyone\'s knowledge of it.');
        if (ok) removeByHand('event', e.id);
    }, { icon: 'fa-trash', title: 'The event goes, and so does everyone\'s knowledge of it. It asks first.', danger: true }));
    foot.append(acts);
    row.append(foot);
    return row;
}

/** A moment between two people, whole, with its buttons, and how the two see each other below it. */
function momentCard(ctx, m) {
    const { roster, who } = ctx;
    const canon = roster.canon || ((x) => x);
    const box = el('div');
    const row = card();
    const head = el('div', 'snpc-cog-row-head');
    head.append(el('b', 'snpc-cog-card-title', m.text));
    row.append(head);
    if (m.stance_tags.length) row.append(tagChips(m.stance_tags, 'feeling'));
    const foot = el('div', 'snpc-cog-row-foot');
    foot.append(el('small', 'notes', [`${roster.nameOf(m.from) || 'someone'} toward ${roster.nameOf(m.to) || 'someone'}`, m.date, sourceWords(m)].filter(Boolean).join(' · ')));
    const acts = el('span', 'snpc-cog-acts');
    acts.append(button('Edit', () => swapIn(row, back => entryForm('moment', m.id, { onClose: back }) || el('p', 'notes', 'This entry is gone.')), { icon: 'fa-pen', title: 'Edit this moment' }));
    if (m.source.type === 'chat') acts.append(button('Take back', () => undoRecord('moment', m.id), { icon: 'fa-rotate-left', title: 'Undo: take back what the reader added' }));
    acts.append(button('Delete this moment', () => removeByHand('moment', m.id), { icon: 'fa-trash', title: 'Delete this moment', danger: true }));
    foot.append(acts);
    row.append(foot);
    box.append(row);
    const other = canon(m.from) === canon(who) ? canon(m.to) : canon(m.from);
    if (roster.has(other)) box.append(renderPair(ctx, other));
    return box;
}

/* ------------------------------------------------------------------ memories */

/** One memory, whole, with its buttons. */
function memoryCard({ store, roster, people }, m) {
    const canon = roster.canon || ((x) => x);
    const row = card(m.pinned ? 'is-pinned' : '');
    const head = el('div', 'snpc-cog-row-head');
    if (m.pinned) head.append(el('i', 'fa-solid fa-thumbtack snpc-cog-pin', ''));
    head.append(el('b', 'snpc-cog-card-title', m.title || m.summary.slice(0, 60) || '(untitled)'));
    const badge = el('span', `snpc-cog-badge is-kind-${m.type}`, kindLabel(m.type));
    badge.title = m.unsorted ? `${MEMORY_KIND_WORDS[m.type]?.[1] || ''}. Kept before the ten kinds, so this kind is a guess: edit it, or use Sort old memories.` : MEMORY_KIND_WORDS[m.type]?.[1] || '';
    if (m.unsorted) badge.classList.add('is-guess');
    head.append(badge);
    row.append(head);
    const gauges = el('div', 'snpc-cog-gauges');
    gauges.append(meter('Importance', m.importance, 'How much this memory matters to them'), meter('Feeling', m.emotional_intensity, 'How strongly they felt it'));
    if (m.emotions.length) gauges.append(tagChips(m.emotions, 'feeling'));
    row.append(gauges);
    if (m.summary) row.append(el('div', 'snpc-cog-text', m.summary));
    if (m.narrative) {
        const more = el('details', 'snpc-cog-more');
        more.append(el('summary', '', 'Full account'), el('div', 'snpc-cog-text', m.narrative));
        row.append(more);
    }
    for (const q of m.quotes) {
        const who = roster.nameOf(q.speaker) || q.speaker;
        const line = el('div', 'snpc-cog-quote');
        if (who) line.append(el('b', '', `${who}: `));
        line.append(document.createTextNode(`“${q.text}”`));
        row.append(line);
    }
    const grid = facts([['What led to it', m.cause], ['What came of it', m.result], ['Still affects them', m.impact], ['Place', m.place], ['Story date', m.date]]);
    if (grid) row.append(grid);
    const also = rememberedBy(store, m, canon).map(id => ({ name: roster.nameOf(id), stand: 'knows', words: '' })).filter(p => p.name);
    if (also.length) row.append(peopleChips('Also remembered by', also));
    const foot = el('div', 'snpc-cog-row-foot');
    foot.append(el('small', 'notes', [sourceWords(m), m.triggers.length ? `brought back by ${m.triggers.join(', ')}` : ''].filter(Boolean).join(' · ')));
    const acts = el('span', 'snpc-cog-acts');
    acts.append(button('Edit', () => swapIn(row, back => buildForm(MEMORY_FIELDS, m, {
        people, onSave: (data) => editByHand('memory', m.id, { ...data, unsorted: false }), onCancel: back,
    })), { icon: 'fa-pen', title: 'Edit this memory' }));
    acts.append(button('Save as file', () => exportCognitionFile({ memoryId: m.id }), { icon: 'fa-file-export', title: 'Save this memory as a file' }));
    if (m.source.type === 'chat') acts.append(button('Take back', () => undoRecord('memory', m.id), { icon: 'fa-rotate-left', title: 'Undo: take back what the reader added' }));
    acts.append(button(`Remove from ${roster.nameOf(m.holder) || 'their'}'s mind`, () => removeByHand('memory', m.id), { icon: 'fa-trash', title: 'Only this person forgets it. Nobody else changes, and the chat stays as it is.', danger: true }));
    foot.append(acts);
    row.append(foot);
    return row;
}

/* ------------------------------------------------------------------ events (shared by knowledge and secrets) */

function eventLine(store, roster, eventId) {
    const ev = store.events.find(e => e.id === eventId);
    if (!ev) return { ev: null, text: '(the event is gone)' };
    return { ev, text: ev.summary || '(no words)' };
}

/* ------------------------------------------------------------------ who knew */

/**
 * The "Who knew" editor of one event: a row per person it touches, each with how they stand to
 * it (took part and knows, was there but did not know, saw part, was told, does not know), and a
 * row to add someone. Save keeps them all at once. Check again reads the event's message anew.
 */
function whoKnewEditor(ev, { store, roster, people }, back) {
    const host = el('div', 'snpc-cog-editing snpc-cog-whoknew');
    host.append(el('b', '', 'Who knew'));
    host.append(el('p', 'notes', 'Someone asleep, knocked out or hidden from was there but did not know: they keep no knowledge or memory of it, and the story is never told they know.'));
    const who = whoKnewRows(ev, { store, roster, people });
    host.append(...who.nodes);
    const acts = el('div', 'snpc-cog-bar');
    acts.append(button('Save', async () => {
        const changes = who.changes();
        if (!changes.length) { back(); return; }
        const dropMemories = await askDropMemories(ev, changes, { store, roster });
        // Close the editor first: an open form is kept through a redraw, so it would stay over the list.
        back();
        setEventAwarenessByHand(ev.id, changes, { dropMemories });
    }, { icon: 'fa-check' }));
    if (ev.source?.type === 'chat') {
        const again = button('Check again', async () => {
            const b = again;
            const ok = await Popup.show.confirm('Read this message again?', `Message ${ev.source.messageId} is read anew with today's rules, so someone asleep is no longer one who knows. What was read from it before is replaced, except what you put right under the message itself. It costs one request on the Cognition connection.`);
            if (!ok) return;
            if (b) b.disabled = true;
            const out = await checkEventAgain(ev.id);
            if (b) b.disabled = false;
            if (out.ok) { back(); globalThis.toastr?.success('Read again.', 'WorldKit'); }
            else globalThis.toastr?.warning(out.why, 'WorldKit');
        }, { icon: 'fa-rotate', title: 'Read the message this came from again' });
        acts.append(again);
    }
    acts.append(button('Cancel', back));
    host.append(acts);
    return host;
}

/* ------------------------------------------------------------------ knowledge */

/** One thing someone knows, whole, with its buttons. */
function knowledgeCard({ store, roster, people, who, name }, k) {
    const canon = roster.canon || ((x) => x);
    const { ev, text } = eventLine(store, roster, k.event_id);
    const row = card(ev?.secret ? 'is-secret' : '');
    const head = el('div', 'snpc-cog-row-head');
    head.append(el('b', 'snpc-cog-card-title', text));
    if (ev?.secret) head.append(el('span', 'snpc-cog-badge is-secret', 'secret'));
    if (ev && ev.truth !== 'true') head.append(el('span', 'snpc-cog-badge is-untrue', ev.truth === 'false' ? 'not true' : 'unsure'));
    row.append(head);
    const how = el('div', 'snpc-cog-gauges');
    const aware = el('span', `snpc-cog-chip is-${k.awareness === 'full' ? 'knows' : k.awareness === 'partial' ? 'part' : k.awareness === 'suspicion' ? 'suspects' : 'rumor'}`);
    aware.append(el('b', '', AWARENESS_WORDS[k.awareness] || k.awareness));
    const means = [METHOD_WORDS[k.method] || k.method, k.source_char ? `from ${roster.nameOf(k.source_char) || 'someone'}` : ''].filter(Boolean).join(', ');
    if (means) aware.append(el('span', '', means));
    how.append(aware, meter('Sure', k.confidence, 'How sure they are'));
    row.append(how);
    if (k.believed_version) {
        const b = el('div', 'snpc-cog-believes');
        b.append(el('b', '', 'Believes instead: '), document.createTextNode(k.believed_version));
        row.append(b);
    }
    if (k.explanation) row.append(el('div', 'notes', k.explanation));
    const others = whoKnowsEvent(store, ev, canon).filter(p => p.id !== canon(who))
        .map(p => ({ name: roster.nameOf(p.id), stand: p.stand, title: p.part ? `Saw: ${p.part}` : '' })).filter(p => p.name);
    if (others.length) row.append(peopleChips('Others', others));
    const foot = el('div', 'snpc-cog-row-foot');
    foot.append(el('small', 'notes', sourceWords(k)));
    const acts = el('span', 'snpc-cog-acts');
    acts.append(button('Edit', () => swapIn(row, back => buildForm(KNOWLEDGE_FIELDS, k, {
        people, onSave: (data) => editByHand('knowledge', k.id, data), onCancel: back,
    })), { icon: 'fa-pen', title: 'Edit what they know' }));
    if (ev) {
        acts.append(button('Edit the event', () => swapIn(row, back => buildForm(EVENT_FIELDS, ev, {
            people, onSave: (data) => editByHand('event', ev.id, data), onCancel: back,
        })), { icon: 'fa-pen-to-square', title: 'Edit the event itself (everyone who knows it sees the change)' }));
        acts.append(button('Who knew', () => swapIn(row, back => whoKnewEditor(ev, { store, roster, people }, back)), { icon: 'fa-users', title: 'Who knew: who took part, who did not know, who was told' }));
    }
    if (k.source.type === 'chat') acts.append(button('Take back', () => undoRecord('knowledge', k.id), { icon: 'fa-rotate-left', title: 'Undo: take back what the reader added' }));
    acts.append(button(`Remove from ${name || 'their'}'s mind`, async () => {
        const ok = await Popup.show.confirm(`Take this from ${name || 'them'}?`, k.source?.type === 'kin'
            ? `${name || 'They'} will no longer believe or know this, and the family tree will not give it back. Everyone else keeps it; to change who knows the secret, edit it in the Family tree.`
            : `${name || 'They'} will no longer know this. Nobody else's entries change.`);
        if (ok) removeByHand('knowledge', k.id);
    }, { icon: 'fa-trash', title: `${name} no longer knows this. It asks first.`, danger: true }));
    foot.append(acts);
    row.append(foot);
    return row;
}

/* ------------------------------------------------------------------ secrets */

/** One secret, whole, with its buttons. */
function secretCard({ store, roster, people }, e) {
    const canon = roster.canon || ((x) => x);
    {
        const row = card('is-secret');
        const head = el('div', 'snpc-cog-row-head');
        head.append(el('i', 'fa-solid fa-user-secret snpc-cog-pin'), el('b', 'snpc-cog-card-title', e.summary || '(no words)'));
        if (e.truth !== 'true') head.append(el('span', 'snpc-cog-badge is-untrue', e.truth === 'false' ? 'not true' : 'unsure'));
        row.append(head);
        const all = whoKnowsEvent(store, e, canon).map(p => ({ name: roster.nameOf(p.id), stand: p.stand, title: p.part ? `Saw: ${p.part}` : '' })).filter(p => p.name);
        const keeps = all.filter(p => p.stand === 'keeps');
        const knows = all.filter(p => p.stand !== 'keeps' && p.stand !== 'unaware');
        const unaware = all.filter(p => p.stand === 'unaware');
        row.append(peopleChips('Kept by', keeps.length ? keeps.map(p => ({ ...p, words: '' })) : [{ name: 'nobody', words: '' }]));
        row.append(knows.length ? peopleChips('Also known to', knows) : el('div', 'notes', 'Nobody else knows.'));
        if (unaware.length) row.append(peopleChips('Did not know it happened', unaware.map(p => ({ ...p, words: '' }))));
        const foot = el('div', 'snpc-cog-row-foot');
        foot.append(el('small', 'notes', sourceWords(e)));
        const acts = el('span', 'snpc-cog-acts');
        acts.append(button('Edit', () => swapIn(row, back => buildForm(SECRET_FIELDS, { ...e, owners: e.secret.owners }, {
            people,
            onSave: (data) => {
                const { owners, ...rest } = data;
                editByHand('event', e.id, { ...rest, secret: { owners } });
            },
            onCancel: back,
        })), { icon: 'fa-pen', title: 'Edit this secret' }));
        acts.append(button('Who knew', () => swapIn(row, back => whoKnewEditor(e, { store, roster, people }, back)), { icon: 'fa-users', title: 'Who knew: who took part, who did not know, who was told' }));
        acts.append(button('Delete secret', async () => {
            const ok = await Popup.show.confirm('Delete this secret?', e.source?.type === 'kin'
                ? 'The secret and its cover story go from this chat, with everyone\'s knowledge of them, and the Family tree does not write them again here. The tree itself keeps the link.'
                : 'The event goes, and so does everyone\'s knowledge of it.');
            if (ok) removeByHand('event', e.id);
        }, { icon: 'fa-trash', title: 'The secret goes, and so does everyone\'s knowledge of it. It asks first.', danger: true }));
        foot.append(acts);
        row.append(foot);
        return row;
    }
}

/* ------------------------------------------------------------------ relationships */

function renderSide(ctx, from, to) {
    const { store, roster, people } = ctx;
    const rel = findRelationship(store, from, to);
    const col = el('div', 'snpc-cog-side');
    col.append(el('div', 'snpc-cog-side-title', ctx.before ? `${roster.nameOf(from)} about ${roster.nameOf(to)}` : `${roster.nameOf(from)} → ${roster.nameOf(to)}`));
    // On a character's page one card says both: who the other was to them when the story began, and how they see them now.
    const tie = ctx.before ? tieBetween(from, to, roster) : null;
    if (tie) col.append(facts([['Before the story', tie.label ? `${roster.nameOf(from)}'s ${tie.label}${tie.note ? `. ${tie.note}` : ''}` : 'Not written']]), el('small', 'notes snpc-per-now', 'Now'));
    const body = el('div');
    col.append(body);
    if (!rel) {
        body.append(el('p', 'notes', isPlayerId(from) ? 'Your side is yours: the reader never sets it.' : 'Nothing yet.'));
    } else {
        body.append(el('div', 'snpc-cog-status', rel.status || 'No status yet'));
        if (rel.stance_tags.length) body.append(tagChips(rel.stance_tags, 'feeling'));
        if (rel.summary) body.append(el('div', 'snpc-cog-text', rel.summary));
        const notes = [rel.known_from === 'background' ? 'known from before the story' : '', sourceWords(rel)].filter(Boolean);
        body.append(el('small', 'notes', notes.join(' · ')));
        for (const a of activityChanges(store, rel.id)) {
            const row = el('div', 'snpc-cog-from-activity');
            row.append(el('small', 'notes', `Changed by the activity ${a.label}`),
                button('Take back', () => undoActivityBond(a.key), { icon: 'fa-rotate-left', title: `Take back only what ${a.label} changed` }));
            body.append(row);
        }
        const moments = momentsOf(store, from, to);
        if (moments.length) {
            const list = el('ul', 'snpc-cog-moments');
            for (const m of moments.slice(-5).reverse()) list.append(el('li', '', m.text));
            body.append(list);
            if (moments.length > 5) body.append(el('small', 'notes', `${moments.length - 5} older moments kept.`));
        }
    }
    const acts = el('div', 'snpc-cog-acts');
    const fields = tie ? [{ key: 'before', kind: 'text', label: 'Before the story began', placeholder: 'son, sister, old friend, rival', hint: `What ${roster.nameOf(to)} is to ${roster.nameOf(from)} when every story starts. It is kept on the card. Leave it empty for strangers.` }, ...SIDE_FIELDS] : SIDE_FIELDS;
    acts.append(button(rel || tie?.label ? 'Edit' : 'Set', () => swapIn(col, back => buildForm(fields, { ...(rel ? { ...rel, warmth: warmthOf(rel).value } : {}), before: tie?.label || '' }, {
        people,
        onSave: (data) => {
            const { moment, before, ...state } = data;
            if (tie) setTieBetween(from, to, before, roster);
            // Only what was before is written: how they feel now is left to the story.
            if (!rel && !moment && !state.status && !state.summary && !state.stance_tags?.length) { back(); laterRedraw(); return; }
            setRelationshipByHand(from, to, state, { asMoment: moment });
        },
        onCancel: back,
    })), { icon: 'fa-pen', title: 'Edit how this person sees the other' }));
    if (rel?.history.length) {
        const last = rel.history[rel.history.length - 1];
        acts.append(button('Put back', () => putBackRelationship(rel.id), { icon: 'fa-rotate-left', title: `Back to: ${last.status || 'no status'}` }));
    }
    if (rel) acts.append(button('Delete this side', () => removeByHand('relationship', rel.id), { icon: 'fa-trash', title: 'Delete this side and its moments', danger: true }));
    col.append(acts);
    return col;
}

/** The lock and guidance boxes of one side, or of both at once (`sides` holds one or two records). */
function ruleBoxes(sides, { family = true } = {}) {
    const box = el('div', 'snpc-cog-rule-set');
    const r = sides[0].rules;
    const setAll = (patch) => { for (const s of sides) setRulesByHand(s.id, patch); };
    const check = (label, on, patch, title) => {
        const lab = el('label', 'checkbox_label');
        const box2 = el('input');
        box2.type = 'checkbox';
        box2.checked = on;
        box2.addEventListener('change', () => setAll(patch(box2.checked)));
        lab.title = title;
        lab.append(box2, el('span', '', label));
        return lab;
    };
    if (family) box.append(check('Family (no romance)', r.family, v => ({ family: v }), 'A lock: nothing romantic between these two.'));
    if (!r.family) box.append(check('Platonic', r.platonic, v => ({ platonic: v }), sides.length > 1 ? 'A lock: their feelings stay platonic.' : 'A lock: this side\'s feelings stay platonic.'));
    if (!r.family && !r.platonic) {
        box.append(check('Romance', r.romance.on, v => ({ romance: { on: v } }), 'Lets the romance stage be sent with this pair.'));
        if (r.romance.on) {
            const stage = el('input', 'text_pole');
            stage.placeholder = 'Stage, like first spark or courting';
            stage.value = r.romance.stage;
            stage.addEventListener('change', () => setAll({ romance: { stage: stage.value } }));
            box.append(stage);
        }
    }
    box.append(check('Guidance', r.gates.on, v => ({ gates: { on: v } }), 'Your own words on what fits between them right now, sent with the relationship.'));
    if (r.gates.on) {
        const gate = el('input', 'text_pole');
        gate.placeholder = 'Byleth and Dimitri are allies, nothing more yet.';
        gate.value = r.gates.text;
        gate.addEventListener('change', () => setAll({ gates: { text: gate.value } }));
        box.append(gate);
    }
    return box;
}

function renderRules(ctx, a, b) {
    const { store, roster } = ctx;
    const ab = findRelationship(store, a, b);
    const ba = findRelationship(store, b, a);
    const sides = [ab, ba].filter(Boolean);
    const box = el('div', 'snpc-cog-rules');
    if (!sides.length) return box;
    const notMutual = sides.some(s => s.rules.notMutual);
    const lab = el('label', 'checkbox_label snpc-cog-notmutual');
    const tick = el('input');
    tick.type = 'checkbox';
    tick.checked = notMutual;
    tick.addEventListener('change', () => { for (const s of sides) setRulesByHand(s.id, { notMutual: tick.checked }); });
    lab.title = `The two sides feel differently on purpose, like one longing for the other while the other sees a friend. Each side keeps its own Platonic, Romance and Guidance, the reader keeps the sides apart, and the story is told it is not mutual.`;
    lab.append(tick, el('span', '', 'Not mutual'));
    box.append(lab);
    if (!notMutual) {
        box.append(ruleBoxes(sides));
        return box;
    }
    // Family holds for both; the rest is each side's own.
    box.append(ruleBoxes(sides, { family: true }).firstChild);
    const split = el('div', 'snpc-cog-rule-sides');
    for (const [rel, from, to] of [[ab, a, b], [ba, b, a]]) {
        const col = el('div', 'snpc-cog-rule-side');
        col.append(el('div', 'snpc-cog-side-title', `${roster.nameOf(from)} toward ${roster.nameOf(to)}`));
        if (!rel) col.append(el('small', 'notes', 'Set this side first.'));
        else if (rel.rules.family) col.append(el('small', 'notes', 'Family: nothing romantic.'));
        else col.append(ruleBoxes([rel], { family: false }));
        split.append(col);
    }
    box.append(split);
    return box;
}

function renderPair(ctx, other) {
    const { who, roster } = ctx;
    const { store } = ctx;
    const box = el('div', 'snpc-cog-pair');
    const title = el('div', 'snpc-cog-pair-title', `${roster.nameOf(who)} and ${roster.nameOf(other)}`);
    const sum = pairSummary(store, who, other, (id) => roster.nameOf(id));
    if (sum.notMutual) title.append(el('span', 'snpc-cog-badge is-notmutual', 'Not mutual'));
    box.append(title);
    if (sum.notMutual) box.classList.add('is-notmutual');
    const cols = el('div', 'snpc-cog-sides');
    cols.append(renderSide(ctx, who, other), renderSide(ctx, other, who));
    const rules = renderRules(ctx, who, other);
    if (ctx.before && rules.childNodes.length) {
        const more = el('details', 'snpc-gr-fold');
        more.dataset.fold = 'pair rules';
        more.append(el('summary', '', 'Family, romance and guidance'), rules);
        box.append(cols, more);
    } else box.append(cols, rules);
    return box;
}

/* ------------------------------------------------------------------ on the character profile */

/**
 * The profile's Relationship card: how this character and the player see each other in the open
 * chat, and the character's other relationships, in words. Edits happen in Trackers, Cognition.
 */
export function buildRelationshipCard(char) {
    const card = el('div', 'snpc-cog-card');
    card.append(el('div', 'snpc-vit-title', 'Relationships'));
    const store = cognitionStore();
    if (!store) {
        card.append(el('small', 'notes', 'Open a chat to see this character\'s relationships in it.'));
        return card;
    }
    const roster = cognitionRoster();
    const me = currentPlayerId();
    const line = (from, to) => {
        const rel = findRelationship(store, from, to);
        const row = el('div', 'snpc-cog-card-line');
        row.append(el('span', 'snpc-cog-card-who', `${roster.nameOf(from) || 'Someone'} → ${roster.nameOf(to) || 'someone'}`));
        row.append(el('span', '', rel ? `${rel.status || 'no status'}${rel.stance_tags.length ? ` (${rel.stance_tags.join(', ')})` : ''}` : 'nothing yet'));
        if (rel?.summary) row.title = rel.summary;
        return row;
    };
    if (roster.has(char.id) && roster.has(me)) card.append(line(char.id, me), line(me, char.id));
    const rest = store.relationships.filter(r => r.from === char.id && r.to !== me && roster.has(r.to));
    for (const r of rest.slice(0, 6)) card.append(line(r.from, r.to));
    if (rest.length > 6) card.append(el('small', 'notes', `${rest.length - 6} more under Relationships.`));
    if (!rest.length && !findRelationship(store, char.id, me) && !findRelationship(store, me, char.id)) {
        card.append(el('small', 'notes', 'Nothing recorded in this chat yet. The story adds it, or write it yourself under Relationships.'));
    }
    return card;
}
