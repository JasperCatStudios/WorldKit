import { eventSource } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { Popup } from '../../../../popup.js';
import { redrawWhenIdle } from './ui-edit-guard.js';
import { morphChildren } from './ui-morph.js';
import { cognitionRevision } from './cognition-rev.js';
import { buildCognitionSoFarBox } from './ui-cognition-sofar.js';
import { renderRecord, scenesToLookAt } from './ui-cognition-record.js';
import { SOFAR_CHANGED_EVENT } from './cognition-sofar.js';
import { buildCognitionSettingsBox, buildCognitionReadingBox, buildCognitionPlacesBox } from './ui-cognition-settings.js';
import { buildCognitionTidyBox } from './ui-cognition-tidy.js';
import { buildFamiliesBox } from './ui-cognition-kin.js';
import { renderFamilyTab, renderCirclesTab, familyTabsOn } from './ui-cognition-family.js';
import { MEMORY_KINDS, findRelationship, momentsOf, isPlayerId, activityChanges } from './cognition-store-core.js';
import { MEMORY_KIND_WORDS, kindLabel, unsortedMemories } from './cognition-sort-core.js';
import { personPicker } from './ui-cognition-pick.js';
import {
    button, buildForm, swapIn, pickSource, whoKnewRows, askDropMemories, MEMORY_FIELDS, EVENT_FIELDS, SECRET_FIELDS, KNOWLEDGE_FIELDS, SIDE_FIELDS,
} from './ui-cognition-form.js';
import { renderLoops, loopCard } from './ui-cognition-loops.js';
import { renderDeaths, anyDeaths } from './ui-cognition-deaths.js';
import { deathsOn } from './cognition-deaths.js';
import { sortOldMemories, sorting, stopSorting } from './cognition-sort.js';
import { rereadChat, learnLocalContext, planReread, rereadConnection, catchingUp, stopCatchUp, checkEventAgain } from './cognition-extract.js';
import {
    cognitionStore, cognitionRoster, currentPlayerId, addByHand, editByHand, removeByHand, undoActivityBond, forgetByHand, setEventAwarenessByHand,
    undoRecord, setRelationshipByHand, setRulesByHand, putBackRelationship, applyTiesToCast, cognitionCounts,
    exportCognitionFile, importCognitionFile, COGNITION_CHANGED_EVENT,
} from './cognition.js';
import { allArchivedMemories } from './cognition-archive.js';
import { whoKnowsEvent, rememberedBy, pairSummary, AWARENESS_WORDS, METHOD_WORDS } from './cognition-view-core.js';
import { peopleChips, tagChips, meter, facts, card } from './ui-cognition-cards.js';
import { listDetail, pickInList } from './ui-cognition-list.js';
import { listGroups } from './ui-cognition-group.js';
import { activityHeading, activityOf, groupIndex, namesOf, shortNames } from './cognition-group-core.js';
import { entryForm } from './ui-cognition-fix.js';
import { loopLabel, knowsLoop, LOOP_END_WORDS } from './cognition-loops-core.js';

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
 * The Cognition screen (fork), its own tab: what each person in this chat remembers, knows,
 * keeps secret and has left open, and how each one sees the others. The reader fills it from the
 * story; everything here can be added and fixed by hand.
 *
 * People are picked by searching, never from one long list: a world can hold hundreds of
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

const TABS = [
    ['everything', 'Everything', 'fa-layer-group', 'All that is kept about this person, of every kind, in one list: by character, by activity or by kind.'],
    ['memories', 'Memories', 'fa-brain', 'What this person remembers, in their own words.'],
    ['knowledge', 'Knowledge', 'fa-book-open', 'What this person knows happened, and how they came to know it.'],
    ['relationships', 'Relationships', 'fa-people-arrows', 'How this person sees each of the others, and how each sees them.'],
    ['secrets', 'Secrets', 'fa-user-secret', 'What this person keeps hidden, and who else knows.'],
    ['loops', 'Unfinished business', 'fa-hourglass-half', 'Promises, threats, debts, deadlines, plans and questions this person knows of that are not settled yet.'],
];
/** The chat's own tab: the story so far, scene by scene. It is the same whoever is picked. */
const recordTab = () => {
    const n = scenesToLookAt();
    return ['record', n ? `Story record (${n})` : 'Story record', 'fa-book', n ? `The story so far, scene by scene. ${n} ${n === 1 ? 'scene needs' : 'scenes need'} a look: a message was edited after it was written.` : 'The story so far, scene by scene: read it, find a scene and fix what is wrong.'];
};
/** The world's tabs, shown when Family Trees or Circles is on. They are the same whoever is picked. */
const WORLD_TABS = [
    ['family', 'Family tree', 'fa-sitemap', 'Everyone in this world\'s family tree, with zoom. Press someone to see and add to their family.', 'family'],
    ['circles', 'Circles', 'fa-circle-nodes', 'This world\'s circles: houses, orders, crews, clubs, and the circles inside them.', 'circles'],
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
        t.append(el('i', `fa-solid ${icon}`), document.createTextNode(` ${label}`));
        t.addEventListener('click', () => { if (tab !== id) { tab = id; renderCognitionView(view); } });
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

/** Goes to a record that may hold the same mistake, on its own tab. */
function openLinked(view, item) {
    const roster = cognitionRoster();
    const home = roster.canon?.(item.home) || item.home;
    if (roster.has(home) && !isPlayerId(home)) picked = home;
    tab = item.tab;
    const same = (id) => (roster.canon?.(id) || id) === picked;
    // Knowledge lists what this person knows of an event, relationships whom it is with; the others list the record itself.
    const key = tab === 'relationships' ? (same(item.from) ? item.to : item.from)
        : item.kind === 'event' && tab === 'knowledge' ? cognitionStore()?.knowledge.find(k => k.event_id === item.id && same(k.holder))?.id || '' : item.id;
    pickInList(`${tab}:${picked}`, tab === 'relationships' ? roster.canon?.(key) || key : key);
    renderCognitionView(view);
    view.querySelector('.snpc-cog-tabs')?.scrollIntoView({ block: 'start' });
}

function openRecordSettings(view) {
    const box = view.querySelector('.snpc-cog-sofar-box');
    if (!box) return;
    box.open = true;
    box.scrollIntoView({ block: 'start' });
}

let picked = '';
let tab = 'everything';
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
    return '';
}

/* ------------------------------------------------------------------ the view */

export function renderCognitionView(view) {
    if (!view) return;
    if (view.isConnected || !currentView?.isConnected) currentView = view;
    if (!listening) {
        listening = true;
        eventSource.on(COGNITION_CHANGED_EVENT, laterRedraw);
        // Its writing says how far it is without changing Cognition.
        eventSource.on(SOFAR_CHANGED_EVENT, () => { if (tab === 'record') laterRedraw(); });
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
    const shows = `${getContext()?.chatId || ''}|${tab}|${picked}`;
    const sameScreen = drawnShows.get(view) === shows;
    drawnShows.set(view, shows);
    // Every row carries the number of Cognition's last change, so after a change only the rows
    // someone is using are kept; the rest are new, with buttons that act on what is there now.
    stampRevision(next, `${shows}|${cognitionRevision()}`);
    // The Family tree and Circles tabs are drawn whole each time and keep their own place (zoom,
    // scroll, what is picked). Matching their nodes kept the old ones whenever the focus sat in a
    // text box there (a name search, a role), so presses seemed to do nothing until the focus left.
    if (tab === 'record' || WORLD_TAB_IDS.includes(tab) || !sameScreen) live.replaceChildren(...next.childNodes);
    else morphChildren(live, next);
    reopenDetails(live, wasOpen, []);
    if (panel) panel.scrollTop = scroll;
}

/** What each view last showed (chat, tab, person). */
const drawnShows = new WeakMap();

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
    view.append(el('h3', 'sillynpc-section-title', 'Cognition'));
    view.append(el('p', 'notes sillynpc-tab-intro',
        'What each person in this chat remembers, knows and keeps secret, and how each one sees the others. Cognition is kept per chat. '
        + 'Each reply is read for it, everything can be added and fixed by hand here, and each person\'s own part goes to the story before each reply. Records always use names, never he, she or they.'));
    let boxes = settingBoxes.get(view);
    if (!boxes) {
        boxes = [buildCognitionSettingsBox(), buildCognitionSoFarBox({ openRecord: () => { tab = 'record'; renderCognitionView(view); view.querySelector('.snpc-cog-tabs')?.scrollIntoView({ block: 'start' }); } }), buildCognitionPlacesBox(), buildCognitionReadingBox(), buildCognitionTidyBox(), buildFamiliesBox()];
        settingBoxes.set(view, boxes);
    }
    view.append(...boxes);
    const live = el('div', 'snpc-cog-live');
    live.setAttribute('data-morph', '');
    view.append(live);
    liveOf.set(view, live);
    return live;
}

/** Everything of the open chat, drawn into `next` (off screen). */
function drawLive(view, next) {
    const store = cognitionStore();
    const shownWorldTabs = worldTabs();
    if (!shownWorldTabs.some(t => t[0] === tab) && ['family', 'circles'].includes(tab)) tab = 'everything';
    if (!store) {
        next.append(el('p', 'notes', 'Open a chat to see its Cognition.'));
        // A world's family tree and circles are canon, so they can be edited with no chat open.
        if (shownWorldTabs.length) {
            if (!shownWorldTabs.some(t => t[0] === tab)) tab = shownWorldTabs[0][0];
            next.append(tabBar(view, shownWorldTabs));
            const body = el('div', 'snpc-cog-body');
            body.setAttribute('data-morph', '');
            next.append(body);
            renderWorldTab(body, { store: null, roster: null, people: null, who: '', name: '', redraw: () => renderCognitionView(view) });
        }
        return;
    }
    const roster = cognitionRoster();
    const people = pickSource(store, roster);
    if (roster.canon && picked) picked = roster.canon(picked) || picked;
    if (!roster.has(picked)) picked = people.first.find(id => !isPlayerId(id)) || people.first[0] || '';

    const deaths = deathsOn() && (anyDeaths(store) || addingDeath) ? [DEATHS_TAB] : [];
    if (tab === 'deaths' && !deaths.length) tab = 'everything';
    renderOverview(next, view);
    if (!picked) {
        next.append(el('p', 'notes', 'Nobody to show yet: add characters to this chat\'s cast first.'));
        // The story itself can be read with no cast.
        tab = 'record';
        next.append(tabBar(view, [recordTab()]));
        const alone = el('div', 'snpc-cog-body');
        next.append(alone);
        renderWorldTab(alone, { view, redraw: () => renderCognitionView(view) });
        return;
    }

    const pickRow = el('div', 'snpc-cog-pick');
    pickRow.append(el('span', 'snpc-cog-pick-label', 'Whose mind'));
    pickRow.append(personPicker(people, picked, {
        required: true, placeholder: 'Show someone else: type a name…',
        onChange: (id) => { if (id) { picked = id; renderCognitionView(view); } },
    }));
    pickRow.append(button('', async () => {
        const n = await exportWhole({ character: picked });
        if (!n) say('info', `Nothing is recorded for ${roster.nameOf(picked)} yet.`);
    }, { icon: 'fa-file-export', title: `Save what ${roster.nameOf(picked)} remembers, knows and feels as a file` }));
    if (!isPlayerId(picked)) {
        pickRow.append(button('', async () => {
            const name = roster.nameOf(picked);
            const ok = await Popup.show.confirm(`Forget ${name} in this chat?`,
                `Every memory, piece of knowledge and relationship ${name} has in this chat goes, and ${name} is taken out of other people's records. The character card stays.`);
            if (ok) forgetByHand(picked);
        }, { icon: 'fa-eraser', title: 'Forget this person in this chat', danger: true }));
    }
    next.append(pickRow);

    next.append(tabBar(view, [recordTab(), ...TABS, ...deaths, ...shownWorldTabs]));

    const body = el('div', 'snpc-cog-body');
    body.setAttribute('data-morph', '');
    next.append(body);
    const ctx = { view, store, roster, people, who: picked, name: roster.nameOf(picked), redraw: () => renderCognitionView(view) };
    if (renderWorldTab(body, ctx)) return;
    try {
        if (tab === 'everything') renderEverything(body, ctx);
        else if (tab === 'knowledge') renderKnowledge(body, ctx);
        else if (tab === 'relationships') renderRelationships(body, ctx);
        else if (tab === 'secrets') renderSecrets(body, ctx);
        else if (tab === 'loops') renderLoops(body, { ...ctx, buildForm, button, swapIn, sourceWords });
        else if (tab === 'deaths') renderDeaths(body, { ...ctx, buildForm, button, swapIn, adding: addingDeath, setAdding: (on) => { addingDeath = on; renderCognitionView(view); } });
        else renderMemories(body, ctx);
    } catch (err) {
        console.error('[Worldkit] Cognition view failed', tab, err);
        body.append(el('p', 'notes', 'This part could not be drawn.'));
    }
}

function renderOverview(view, screen) {
    const c = cognitionCounts() || {};
    const box = el('div', 'snpc-cog-overview');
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
    if (deathsOn() && !anyDeaths(cognitionStore())) bar.append(button('Someone died', () => { addingDeath = true; tab = 'deaths'; renderCognitionView(screen); }, { icon: 'fa-cross', title: 'Write down a death by hand. Deaths in replies, fights and missions are noted by themselves.' }));
    box.append(bar, catchUpRow(), sortRow());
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

/* ------------------------------------------------------------------ everything about one person */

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
    acts.append(button('', () => swapIn(row, back => buildForm(EVENT_FIELDS, e, { people, onSave: (data) => editByHand('event', e.id, data), onCancel: back })), { icon: 'fa-pen', title: 'Edit' }));
    acts.append(button('Who knew', () => swapIn(row, back => whoKnewEditor(e, { store, roster, people }, back)), { icon: 'fa-users', title: 'Who knew: who took part, who did not know, who was told' }));
    acts.append(button('', async () => {
        const ok = await Popup.show.confirm('Delete what happened?', 'The event goes, and so does everyone\'s knowledge of it.');
        if (ok) removeByHand('event', e.id);
    }, { icon: 'fa-trash', title: 'Delete', danger: true }));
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
    acts.append(button('', () => swapIn(row, back => entryForm('moment', m.id, { onClose: back }) || el('p', 'notes', 'This entry is gone.')), { icon: 'fa-pen', title: 'Edit' }));
    if (m.source.type === 'chat') acts.append(button('', () => undoRecord('moment', m.id), { icon: 'fa-rotate-left', title: 'Undo: take back what the reader added' }));
    acts.append(button('', () => removeByHand('moment', m.id), { icon: 'fa-trash', title: 'Delete', danger: true }));
    foot.append(acts);
    row.append(foot);
    box.append(row);
    const other = canon(m.from) === canon(who) ? canon(m.to) : canon(m.from);
    if (roster.has(other)) box.append(renderPair(ctx, other));
    return box;
}

/**
 * All that is kept about one person, whatever kind it is, each entry once: what someone knows of an event stands for the event. The other
 * tabs stay for adding, and for what only one kind can be sorted by.
 */
function renderEverything(body, ctx) {
    const { store, roster, who, name } = ctx;
    const canon = roster.canon || ((x) => x);
    const me = canon(who);
    const is = (id) => Boolean(id) && canon(id) === me;
    const nameOf = namesOf(roster, store);
    const named = (id) => nameOf(id) || 'someone';
    const index = groupIndex(store);
    const { events } = index;
    const from = (r) => { const a = activityOf(r, index); return a ? (a.label ? `from the activity ${a.label}` : 'from an activity') : ''; };
    const items = [];
    const add = (group, kind, r, x) => items.push({ key: `${kind}:${r.id}`, group, kind, r, order: r.story_order || 0, ...x });
    const wasIn = (e) => is(e.by) || e.participants.some(is) || (e.secret?.owners || []).some(is);
    const eventItem = (e, k, r, x = {}) => add(e.secret ? 'Secrets' : wasIn(e) ? 'Happened' : 'Knows', k, r, {
        ev: e, title: e.summary || '(no words)', badge: e.secret ? 'secret' : wasIn(e) ? 'happened' : 'knows', badgeClass: e.secret ? 'is-secret' : '',
        meta: [e.participants.length ? `with ${shortNames(e.participants.filter(id => !is(id)).map(named), 4)}` : '', e.place || e.date].filter(s => s && s !== 'with ').join(' · '),
        text: [e.narrative, e.place, e.date, ...e.participants.map(named)].join(' '), ...x,
    });
    for (const m of store.memories) if (is(m.holder)) add('Remembers', 'memory', m, {
        title: m.title || m.summary.slice(0, 60) || '(untitled)', badge: 'remembers', badgeClass: `is-kind-${m.type}`,
        meta: [kindLabel(m.type), from(m), m.place || m.date].filter(Boolean).join(' · '), text: [m.summary, m.narrative, m.place, m.date, m.emotions.join(' ')].join(' '),
    });
    const told = new Set();
    for (const k of store.knowledge) {
        const e = events.get(k.event_id);
        if (!e || k.status !== 'current' || !is(k.holder) || told.has(e.id)) continue;
        told.add(e.id);
        eventItem(e, 'knowledge', k, k.believed_version ? { group: 'Believes', badge: 'believes', title: k.believed_version, meta: `In truth: ${e.summary}` } : {});
    }
    for (const e of store.events) if (!told.has(e.id) && wasIn(e)) eventItem(e, 'event', e);
    for (const l of store.loops || []) if (is(l.owes) || is(l.to) || knowsLoop(l, who)) add('Unfinished business', 'loop', l, {
        title: l.text || '(no words)', badge: l.status === 'open' ? loopLabel(l.kind) : LOOP_END_WORDS[l.status], badgeClass: l.status === 'open' ? `is-loop-${l.kind}` : `is-end-${l.status}`, dim: l.status !== 'open',
        meta: [l.owes ? `by ${named(l.owes)}` : '', l.to ? `to ${named(l.to)}` : '', l.due ? `due ${l.due}` : ''].filter(Boolean).join(' · '), text: [l.quote, l.about, l.why].join(' '),
    });
    const pairs = new Map();
    for (const r of store.relationships) if (is(r.from) !== is(r.to)) {
        const other = canon(is(r.from) ? r.to : r.from);
        if (!roster.has(other)) continue;
        const had = pairs.get(other);
        pairs.set(other, { r: !had || r.story_order > had.r.story_order ? r : had.r, sides: [...(had?.sides || []), r] });
    }
    for (const [other, { r, sides }] of pairs) {
        const played = sides.flatMap(s => activityChanges(store, s.id).map(a => ({ ...a, s })));
        add('Relationships', 'relationship', r, {
            key: `relationship:${other}`, other, title: `${name} and ${named(other)}`, badge: 'relationship',
            meta: [...sides.map(s => `${named(s.from)}: ${s.status || 'no status yet'}`), played.length ? `changed by the activity ${shortNames([...new Set(played.map(a => a.label))])}` : ''].filter(Boolean).join(' · '), text: sides.map(s => `${s.summary} ${s.stance_tags.join(' ')}`).join(' '),
        });
        // The pair stands with whatever changed it last. By activity, every other activity that changed it is told too, with that activity.
        for (const a of played) if (r.changed_by !== a.key) add('Relationships', 'relationship', r, {
            key: `relationship:${other}:${a.key}`, other, onlyBy: 'activity', heading: activityHeading(index.activities.get(a.key)),
            title: `Changed how ${named(a.s.from)} sees ${named(a.s.to)}`, badge: 'relationship', meta: `Now: ${a.s.status || 'no status yet'}`,
        });
    }
    for (const m of store.moments) if (is(m.from) || is(m.to)) add('Moments', 'moment', m, {
        title: m.text, badge: 'moment', meta: [`${named(m.from)} toward ${named(m.to)}`, from(m), m.date].filter(Boolean).join(' · '), text: m.stance_tags.join(' '),
    });
    const kinds = ['Unfinished business', 'Relationships', 'Remembers', 'Happened', 'Moments', 'Secrets', 'Knows', 'Believes'];
    listDetail(body, {
        id: `everything:${who}`,
        empty: `Nothing is kept about ${name} in this chat yet. The other tabs add to it by hand.`,
        items,
        sorts: [
            { id: 'new', label: 'Newest first', compare: (a, b) => b.order - a.order },
            { id: 'old', label: 'Oldest first', compare: (a, b) => a.order - b.order },
        ],
        filters: [{ id: 'kind', label: 'Kind', options: [['', 'Every kind'], ...kinds.map(k => [k, k])], test: (it, v) => it.group === v }],
        groups: listGroups(ctx, it => [it.kind, it.r], it => it.group),
        detail: (it) => {
            if (it.kind === 'memory') return memoryCard(ctx, it.r);
            if (it.kind === 'loop') return loopCard({ ...ctx, buildForm, button, swapIn, sourceWords }, it.r);
            if (it.kind === 'relationship') return renderPair(ctx, it.other);
            if (it.kind === 'moment') return momentCard(ctx, it.r);
            if (it.ev.secret) return secretCard(ctx, it.ev);
            return it.kind === 'knowledge' ? knowledgeCard(ctx, it.r) : eventCard(ctx, it.r);
        },
    });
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
    acts.append(button('', () => swapIn(row, back => buildForm(MEMORY_FIELDS, m, {
        people, onSave: (data) => editByHand('memory', m.id, { ...data, unsorted: false }), onCancel: back,
    })), { icon: 'fa-pen', title: 'Edit' }));
    acts.append(button('', () => exportCognitionFile({ memoryId: m.id }), { icon: 'fa-file-export', title: 'Save this memory as a file' }));
    if (m.source.type === 'chat') acts.append(button('', () => undoRecord('memory', m.id), { icon: 'fa-rotate-left', title: 'Undo: take back what the reader added' }));
    acts.append(button('', () => removeByHand('memory', m.id), { icon: 'fa-trash', title: 'Delete', danger: true }));
    foot.append(acts);
    row.append(foot);
    return row;
}

function renderMemories(body, { store, roster, people, who, name, redraw }) {
    if (isPlayerId(who)) {
        body.append(el('p', 'notes', 'Your memories are your own: Cognition keeps what the characters remember. Pick a character above.'));
        return;
    }
    const all = store.memories.filter(m => m.holder === who);
    const top = el('div', 'snpc-cog-bar');
    top.append(button('Add a memory', () => {
        const host = el('div', 'snpc-cog-editing');
        host.append(buildForm(MEMORY_FIELDS, { type: 'experience', importance: 50 }, {
            people,
            saveLabel: 'Add',
            onSave: (data) => { addByHand('memory', { ...data, holder: who }); },
            // Drawn again on the way out: after a change while it was open, the form stood in
            // for the Add bar, and only a redraw brings the bar back.
            onCancel: () => { host.remove(); redraw?.(); },
        }));
        top.after(host);
    }, { icon: 'fa-plus' }));
    body.append(top);
    const older = (store.archive?.index || []).filter(e => e.holder === who).length;
    if (older) {
        body.append(el('p', 'notes', `${older} older ${older === 1 ? 'memory' : 'memories'} of ${name} ${older === 1 ? 'is' : 'are'} kept in this chat's memory file, to keep the chat small. ${older === 1 ? 'It comes' : 'They come'} back whole when the story calls for ${older === 1 ? 'it' : 'them'}, and Export this chat includes ${older === 1 ? 'it' : 'them'}.`));
    }
    if (!all.length) {
        if (!older) body.append(el('p', 'notes', `${name} has no memories in this chat yet.`));
        return;
    }
    const byTitle = (m) => (m.title || m.summary || '').toLowerCase();
    listDetail(body, {
        id: `memories:${who}`,
        empty: `${name} has no memories in this chat yet.`,
        items: all.map(m => ({
            key: m.id, m,
            title: m.title || m.summary.slice(0, 60) || '(untitled)',
            badge: kindLabel(m.type), badgeClass: `is-kind-${m.type}${m.unsorted ? ' is-guess' : ''}`,
            meta: [m.pinned ? 'pinned' : '', `importance ${m.importance}`, m.emotions.slice(0, 3).join(', '), m.date || m.place].filter(Boolean).join(' · '),
            text: [m.summary, m.narrative, m.place, m.date, m.emotions.join(' '), m.triggers.join(' '), (m.quotes || []).map(q => q.text).join(' ')].join(' '),
        })),
        sorts: [
            { id: 'new', label: 'Newest first', compare: (a, b) => b.m.story_order - a.m.story_order },
            { id: 'old', label: 'Oldest first', compare: (a, b) => a.m.story_order - b.m.story_order },
            { id: 'important', label: 'Most important', compare: (a, b) => b.m.importance - a.m.importance || b.m.story_order - a.m.story_order },
            { id: 'felt', label: 'Felt most strongly', compare: (a, b) => b.m.emotional_intensity - a.m.emotional_intensity || b.m.story_order - a.m.story_order },
            { id: 'title', label: 'By title, A to Z', compare: (a, b) => byTitle(a.m).localeCompare(byTitle(b.m)) },
        ],
        filters: [
            { id: 'kind', label: 'Kind', options: [['', 'Every kind'], ...[...MEMORY_KINDS, 'scene', 'understanding'].map(k => [k, kindLabel(k)])], test: (it, v) => it.m.type === v },
            { id: 'with', label: 'Who else remembers', options: [['', 'Anyone or nobody'], ['shared', 'Others remember it too'], ['pinned', 'Pinned only']],
                test: (it, v) => (v === 'pinned' ? it.m.pinned : rememberedBy(store, it.m, roster.canon).length > 0) },
        ],
        groups: listGroups({ store, roster, who }, it => ['memory', it.m]),
        detail: (it) => memoryCard({ store, roster, people }, it.m),
    });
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
    acts.append(button('', () => swapIn(row, back => buildForm(KNOWLEDGE_FIELDS, k, {
        people, onSave: (data) => editByHand('knowledge', k.id, data), onCancel: back,
    })), { icon: 'fa-pen', title: 'Edit what they know' }));
    if (ev) {
        acts.append(button('', () => swapIn(row, back => buildForm(EVENT_FIELDS, ev, {
            people, onSave: (data) => editByHand('event', ev.id, data), onCancel: back,
        })), { icon: 'fa-pen-to-square', title: 'Edit the event itself (everyone who knows it sees the change)' }));
        acts.append(button('Who knew', () => swapIn(row, back => whoKnewEditor(ev, { store, roster, people }, back)), { icon: 'fa-users', title: 'Who knew: who took part, who did not know, who was told' }));
    }
    if (k.source.type === 'chat') acts.append(button('', () => undoRecord('knowledge', k.id), { icon: 'fa-rotate-left', title: 'Undo: take back what the reader added' }));
    acts.append(button('', () => removeByHand('knowledge', k.id), { icon: 'fa-trash', title: `${name} no longer knows this`, danger: true }));
    foot.append(acts);
    row.append(foot);
    return row;
}

function renderKnowledge(body, { store, roster, people, who, name, redraw }) {
    if (isPlayerId(who)) {
        body.append(el('p', 'notes', 'What you know is up to you: Cognition keeps what the characters know. Pick a character above.'));
        return;
    }
    const rows = store.knowledge.filter(k => k.holder === who && k.status === 'current').sort((a, b) => b.story_order - a.story_order);
    const top = el('div', 'snpc-cog-bar');
    top.append(button('Add something they know', () => {
        const host = el('div', 'snpc-cog-editing');
        const pickEv = el('select', 'text_pole');
        pickEv.append(new Option('Something new (write it below)', ''));
        for (const e of [...store.events].sort((a, b) => b.story_order - a.story_order)) pickEv.append(new Option(e.summary.slice(0, 90) || e.id, e.id));
        const evHost = el('div');
        const drawEventForm = () => {
            evHost.replaceChildren();
            const fields = pickEv.value ? KNOWLEDGE_FIELDS : [...EVENT_FIELDS, ...KNOWLEDGE_FIELDS];
            evHost.append(buildForm(fields, { kind: 'event', truth: 'true', awareness: 'full', method: 'witness', confidence: 80 }, {
                people,
                saveLabel: 'Add',
                onSave: (data) => {
                    let eventId = pickEv.value;
                    if (!eventId) {
                        const ev = addByHand('event', {
                            summary: data.summary, kind: data.kind, truth: data.truth, by: data.by, narrative: data.narrative, quotes: data.quotes,
                            participants: data.participants, place: data.place, date: data.date,
                        });
                        eventId = ev?.id;
                    }
                    if (!eventId) return;
                    addByHand('knowledge', {
                        holder: who, event_id: eventId, awareness: data.awareness, method: data.method, source_char: data.source_char,
                        believed_version: data.believed_version, confidence: data.confidence, explanation: data.explanation,
                    });
                },
                onCancel: () => { host.remove(); redraw?.(); },
            }));
        };
        pickEv.addEventListener('change', drawEventForm);
        const line = el('label', 'snpc-cog-field');
        line.append(el('span', 'snpc-cog-field-label', 'About'), pickEv);
        host.append(line, evHost);
        drawEventForm();
        top.after(host);
    }, { icon: 'fa-plus' }));
    body.append(top);
    const AWARE_SHORT = { full: 'Knows all', partial: 'Knows part', suspicion: 'Suspects', rumor: 'Rumour' };
    listDetail(body, {
        id: `knowledge:${who}`,
        empty: `Nothing is recorded as known to ${name} in this chat yet.`,
        items: rows.map(k => {
            const ev = store.events.find(e => e.id === k.event_id);
            return {
                key: k.id, k, ev,
                title: ev?.summary || '(the event is gone)',
                badge: ev?.secret ? 'secret' : AWARE_SHORT[k.awareness] || k.awareness,
                badgeClass: ev?.secret ? 'is-secret' : '',
                meta: [ev?.secret ? AWARE_SHORT[k.awareness] : '', METHOD_WORDS[k.method] || k.method, k.source_char ? `from ${roster.nameOf(k.source_char) || 'someone'}` : '', `${k.confidence}% sure`].filter(Boolean).join(' · '),
                text: [ev?.narrative, ev?.place, ev?.date, k.believed_version, k.explanation, (ev?.participants || []).map(id => roster.nameOf(id)).join(' ')].join(' '),
            };
        }),
        sorts: [
            { id: 'new', label: 'Newest first', compare: (a, b) => b.k.story_order - a.k.story_order },
            { id: 'old', label: 'Oldest first', compare: (a, b) => a.k.story_order - b.k.story_order },
            { id: 'sure', label: 'Surest first', compare: (a, b) => b.k.confidence - a.k.confidence || b.k.story_order - a.k.story_order },
            { id: 'unsure', label: 'Least sure first', compare: (a, b) => a.k.confidence - b.k.confidence || b.k.story_order - a.k.story_order },
        ],
        filters: [
            { id: 'aware', label: 'How much they know', options: [['', 'Any amount'], ['full', 'Knows all of it'], ['partial', 'Knows part of it'], ['suspicion', 'Suspects it'], ['rumor', 'Heard a rumour']], test: (it, v) => it.k.awareness === v },
            { id: 'what', label: 'Which', options: [['', 'Everything'], ['secret', 'Secrets only'], ['wrong', 'Believes something else'], ['untrue', 'Not true or unsure']],
                test: (it, v) => (v === 'secret' ? Boolean(it.ev?.secret) : v === 'wrong' ? Boolean(it.k.believed_version) : Boolean(it.ev && it.ev.truth !== 'true')) },
        ],
        groups: listGroups({ store, roster, who }, it => ['knowledge', it.k]),
        detail: (it) => knowledgeCard({ store, roster, people, who, name }, it.k),
    });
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
        acts.append(button('', () => swapIn(row, back => buildForm(SECRET_FIELDS, { ...e, owners: e.secret.owners }, {
            people,
            onSave: (data) => {
                const { owners, ...rest } = data;
                editByHand('event', e.id, { ...rest, secret: { owners } });
            },
            onCancel: back,
        })), { icon: 'fa-pen', title: 'Edit' }));
        acts.append(button('Who knew', () => swapIn(row, back => whoKnewEditor(e, { store, roster, people }, back)), { icon: 'fa-users', title: 'Who knew: who took part, who did not know, who was told' }));
        acts.append(button('', async () => {
            const ok = await Popup.show.confirm('Delete this secret?', 'The event goes, and so does everyone\'s knowledge of it.');
            if (ok) removeByHand('event', e.id);
        }, { icon: 'fa-trash', title: 'Delete', danger: true }));
        foot.append(acts);
        row.append(foot);
        return row;
    }
}

function renderSecrets(body, { store, roster, people, who, name, redraw }) {
    const mine = store.events.filter(e => e.secret && e.secret.owners.includes(who));
    const known = store.events.filter(e => e.secret && !e.secret.owners.includes(who)
        && store.knowledge.some(k => k.holder === who && k.event_id === e.id && k.status === 'current'));
    const top = el('div', 'snpc-cog-bar');
    top.append(button('Add a secret', () => {
        const host = el('div', 'snpc-cog-editing');
        host.append(buildForm(SECRET_FIELDS, { kind: 'event', truth: 'true', owners: [who], participants: [who] }, {
            people,
            saveLabel: 'Add',
            onSave: (data) => {
                const { owners, ...rest } = data;
                const ev = addByHand('event', { ...rest, secret: { owners: owners.length ? owners : [who] } });
                // Whoever keeps a secret knows it.
                for (const id of (ev?.secret?.owners || []).filter(o => !isPlayerId(o))) addByHand('knowledge', { holder: id, event_id: ev.id, awareness: 'full', method: 'participant', confidence: 100 });
            },
            // Drawn again on the way out: after a change while it was open, the form stood in
            // for the Add bar, and only a redraw brings the bar back.
            onCancel: () => { host.remove(); redraw?.(); },
        }));
        top.after(host);
    }, { icon: 'fa-plus' }));
    body.append(top);

    const stands = (e) => whoKnowsEvent(store, e, roster.canon);
    listDetail(body, {
        id: `secrets:${who}`,
        empty: `${name} keeps no secrets and knows nobody else's in this chat yet.`,
        items: [...mine.map(e => ({ e, own: true })), ...known.map(e => ({ e, own: false }))].map(({ e, own }) => {
            const st = stands(e);
            const keepers = st.filter(p => p.stand === 'keeps').map(p => roster.nameOf(p.id)).filter(Boolean);
            const others = st.filter(p => p.stand !== 'keeps' && p.stand !== 'unaware').length;
            return {
                key: e.id, e, own,
                title: e.summary || '(no words)',
                badge: own ? 'theirs' : 'someone else\'s',
                badgeClass: own ? 'is-secret' : '',
                meta: [`kept by ${keepers.join(', ') || 'nobody'}`, others ? `${others} more ${others === 1 ? 'knows' : 'know'}` : 'nobody else knows', st.some(p => p.stand === 'unaware') ? 'someone did not know' : ''].filter(Boolean).join(' · '),
                text: [e.narrative, e.place, e.date, st.map(p => roster.nameOf(p.id)).join(' ')].join(' '),
            };
        }),
        sorts: [
            { id: 'new', label: 'Newest first', compare: (a, b) => b.e.story_order - a.e.story_order },
            { id: 'old', label: 'Oldest first', compare: (a, b) => a.e.story_order - b.e.story_order },
            { id: 'widest', label: 'Most people know', compare: (a, b) => stands(b.e).length - stands(a.e).length },
        ],
        filters: [
            { id: 'whose', label: 'Whose secret', options: [['', 'Theirs and others\''], ['own', `${name}'s own`], ['other', 'Other people\'s']], test: (it, v) => (v === 'own' ? it.own : !it.own) },
            { id: 'who', label: 'Who knows', options: [['', 'Anyone'], ['alone', 'Nobody else knows'], ['unaware', 'Someone did not know']],
                test: (it, v) => (v === 'unaware' ? stands(it.e).some(p => p.stand === 'unaware') : !stands(it.e).some(p => p.stand !== 'keeps' && p.stand !== 'unaware')) },
        ],
        groups: listGroups({ store, roster, who }, it => ['event', it.e]),
        detail: (it) => secretCard({ store, roster, people }, it.e),
    });
}

/* ------------------------------------------------------------------ relationships */

function renderSide(ctx, from, to) {
    const { store, roster, people } = ctx;
    const rel = findRelationship(store, from, to);
    const col = el('div', 'snpc-cog-side');
    col.append(el('div', 'snpc-cog-side-title', `${roster.nameOf(from)} → ${roster.nameOf(to)}`));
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
                button('', () => undoActivityBond(a.key), { icon: 'fa-rotate-left', title: `Take back only what ${a.label} changed` }));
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
    acts.append(button(rel ? 'Edit' : 'Set', () => swapIn(col, back => buildForm(SIDE_FIELDS, rel || {}, {
        people,
        onSave: (data) => {
            const { moment, ...state } = data;
            setRelationshipByHand(from, to, state, { asMoment: moment });
        },
        onCancel: back,
    })), { icon: 'fa-pen' }));
    if (rel?.history.length) {
        const last = rel.history[rel.history.length - 1];
        acts.append(button('Put back', () => putBackRelationship(rel.id), { icon: 'fa-rotate-left', title: `Back to: ${last.status || 'no status'}` }));
    }
    if (rel) acts.append(button('', () => removeByHand('relationship', rel.id), { icon: 'fa-trash', title: 'Delete this side and its moments', danger: true }));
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

function renderRelationships(body, ctx) {
    const { store, roster, people, who, name } = ctx;
    // One row per person: a persona card that is the player counts as the player.
    const canon = roster.canon || ((x) => x);
    const others = new Set();
    for (const r of store.relationships) {
        if (canon(r.from) === canon(who) && canon(r.to) !== canon(who)) others.add(canon(r.to));
        if (canon(r.to) === canon(who) && canon(r.from) !== canon(who)) others.add(canon(r.from));
    }
    const top = el('div', 'snpc-cog-bar');
    const host = el('div', 'snpc-cog-add-pair');
    const draw = () => host.replaceChildren(personPicker({ ...people, people: people.people.filter(p => canon(p.id) !== canon(who) && !others.has(canon(p.id))) }, '', {
        blank: '', placeholder: 'Add a relationship: type a name…',
        onChange: (id) => { if (!id) return; id = canon(id); if (others.has(id)) return; others.add(id); top.after(renderPair({ ...ctx }, id)); draw(); },
    }));
    draw();
    top.append(host);
    body.append(top);
    const sideText = (rel) => (rel ? `${rel.status || 'no status yet'}` : 'nothing yet');
    const changed = (id) => Math.max(findRelationship(store, who, id)?.story_order || 0, findRelationship(store, id, who)?.story_order || 0);
    listDetail(body, {
        id: `relationships:${who}`,
        empty: `No relationships for ${name} in this chat yet. Pick someone above, or use Set known ties.`,
        items: [...others].filter(id => roster.has(id)).map(id => {
            const ab = findRelationship(store, who, id);
            const ba = findRelationship(store, id, who);
            const notMutual = Boolean(ab?.rules?.notMutual || ba?.rules?.notMutual);
            return {
                key: id, other: id, ab, ba, notMutual,
                title: roster.nameOf(id),
                badge: notMutual ? 'Not mutual' : '', badgeClass: 'is-notmutual',
                meta: `${name}: ${sideText(ab)} · ${roster.nameOf(id)}: ${sideText(ba)}`,
                text: [ab?.summary, ba?.summary, (ab?.stance_tags || []).join(' '), (ba?.stance_tags || []).join(' ')].join(' '),
            };
        }),
        sorts: [
            { id: 'name', label: 'By name, A to Z', compare: (a, b) => a.title.localeCompare(b.title) },
            { id: 'recent', label: 'Changed most lately', compare: (a, b) => changed(b.other) - changed(a.other) },
        ],
        filters: [
            { id: 'kind', label: 'Which', options: [['', 'Everyone'], ['notmutual', 'Not mutual'], ['romance', 'Romance on'], ['family', 'Family'], ['player', 'You']],
                test: (it, v) => {
                    const rules = [it.ab?.rules, it.ba?.rules].filter(Boolean);
                    if (v === 'notmutual') return it.notMutual;
                    if (v === 'romance') return rules.some(r => r.romance?.on);
                    if (v === 'family') return rules.some(r => r.family);
                    return isPlayerId(it.other);
                } },
        ],
        detail: (it) => renderPair(ctx, it.other),
    });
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
    box.append(cols, renderRules(ctx, who, other));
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
    if (rest.length > 6) card.append(el('small', 'notes', `${rest.length - 6} more in Trackers, Cognition.`));
    if (!rest.length && !findRelationship(store, char.id, me) && !findRelationship(store, me, char.id)) {
        card.append(el('small', 'notes', 'Nothing recorded in this chat yet. Set them by hand in Trackers, Cognition, or give the card known ties.'));
    }
    return card;
}
