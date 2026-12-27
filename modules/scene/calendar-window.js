import { eventSource } from '../../../../../events.js';
import { getContext } from '../../../../../st-context.js';
import { redrawWhenIdle } from '../../src/ui-edit-guard.js';
import { applyFactionTheme } from '../../src/ui-faction.js';
import { sceneSettings } from '../../src/scene-state.js';
import { pathLabel, worldLabels } from '../../src/scene-locations.js';
import { getAllCategories, getActiveCharacters } from '../../src/characters.js';
import { calendarPromises } from '../../src/calendar-promises.js';
import { COGNITION_CHANGED_EVENT } from '../../src/cognition.js';
import { removeLoop } from '../../src/cognition-fix.js';
import { loopForm } from '../../src/ui-cognition-fix.js';
import { DAY, between, dayStart, fullText, partsOf, shortDate, storyMs, seasonOf } from '../../src/calendar-core.js';
import { isCorrection, namesOf, recordedOn, redate } from '../../src/calendar-redate.js';
import { el, btn, drawMonth, drawBar, drawEventForm, drawSetDate } from '../../src/calendar-view.js';
import {
    onCalendar, calendarOn, calendarSettings, calendarNow, calendarHeld, calendarFar, calendarEvents, calendarPeople, calendarWorld, breakShown, shutBreak,
    chooseCalendarBreak, tellCalendarBreak, setCalendarDate, holdTime, saveCalendarEvent, removeCalendarEvent, newEventId, calendarChatOpen,
} from '../../src/calendar-state.js';

/**
 * The Calendar window and the bar above the chat box (fork, Scene module). The window opens from the wand menu, the Scene
 * pane and Explore. Both only draw what calendar-state.js says; a redraw waits while somebody types in them.
 */

const WAND_ID = 'worldkit_calendar_wand';
const BAR_ID = 'worldkit-calendar-bar';

/** The colours of the faction most people of this chat belong to, as on their pages; the neutral ones when there is none. */
function paint(node) {
    try {
        const count = new Map();
        for (const c of getActiveCharacters()) if (c.category) count.set(c.category, (count.get(c.category) || 0) + 1);
        applyFactionTheme(node, [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || '');
    } catch { /* the plain colours */ }
}

/* ---- the window ------------------------------------------------------------------------------------------------- */

let win = null;

export function openCalendar() {
    if (!calendarOn()) return false;
    if (win) { win.dialog.focus(); return true; }
    const dialog = el('dialog', 'wkc wkc-dialog');
    dialog.setAttribute('aria-label', 'Calendar');
    const back = document.activeElement;
    paint(dialog);
    const head = el('div', 'wkc-dialog-head');
    const close = () => dialog.close();
    head.append(el('strong', '', 'Calendar'), btn('', close, { icon: 'fa-xmark', title: 'Close the calendar', className: 'is-icon' }));
    const body = el('div', 'wkc-window');
    const now = el('div', 'wkc-now'); const sheet = el('div', 'wkc-sheet'); const page = el('div', 'wkc-page');
    body.append(now, sheet, page);
    dialog.append(head, body);
    document.body.append(dialog);
    win = { dialog, now, sheet, page, view: null, sel: null, form: '', follow: true, off: null };
    const offCalendar = onCalendar(() => refreshWindow());
    eventSource.on(COGNITION_CHANGED_EVENT, followPromises);
    win.off = () => { offCalendar(); eventSource.removeListener(COGNITION_CHANGED_EVENT, followPromises); };
    dialog.addEventListener('close', () => {
        win?.off?.(); win = null; dialog.remove();
        if (back?.isConnected) back.focus?.({ preventScroll: true });
    });
    // A press beside the window closes it, unless a form is open.
    dialog.addEventListener('pointerdown', (e) => {
        if (e.target !== dialog || win?.form) return;
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    });
    refreshWindow();
    dialog.showModal();
    return true;
}
export function closeCalendar() { win?.dialog.close(); }

function follow() {
    const t = calendarNow() ?? dayStart(storyMs(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()));
    const p = partsOf(t);
    win.view = { year: p.year, month: p.month }; win.sel = dayStart(t); win.last = t; win.follow = true;
}

function refreshWindow() {
    if (!win) return;
    if (!calendarOn()) { closeCalendar(); return; }
    const t = calendarNow();
    if (!win.view || (win.follow && t !== null && t !== win.last)) follow();
    drawNow();
    drawPage();
}

/** A reply was read, swiped away or deleted: the days are drawn again when what Cognition has for them is another. */
function followPromises() {
    if (win && calendarOn() && JSON.stringify(calendarPromises()) !== win.promises) drawPage();
}

function drawNow() {
    const w = win; if (!w) return;
    const t = calendarNow();
    const box = el('div', 'wkc-now-text');
    const tools = el('div', 'wkc-acts');
    if (t === null) {
        box.append(el('b', '', 'No date yet'), el('small', '', calendarChatOpen() ? 'This story has not said what day it is. Set the day it starts on.' : 'Open a chat to see its story time.'));
        if (calendarChatOpen()) tools.append(btn('Set the date', () => toggleDate(true), { className: 'is-on' }));
    } else {
        const next = between(calendarEvents(), calendarPeople(), t + DAY, t + 21 * DAY).find(x => x.event?.repeat !== 'week');
        const season = seasonOf(partsOf(t).month);
        box.append(el('b', '', fullText(t)), el('small', '', [season.charAt(0).toUpperCase() + season.slice(1), next ? `next: ${next.name}, ${shortDate(next.at)}` : ''].filter(Boolean).join(' · ')));
        const held = calendarHeld();
        const hold = btn(held ? 'Time is held' : 'Hold time', () => holdTime(!calendarHeld()), { className: held ? 'is-on' : '', title: 'Time stands still in this chat until you let it go' });
        hold.setAttribute('aria-pressed', String(held));
        tools.append(btn('Set the date', () => toggleDate(false)), hold);
        const far = calendarFar();
        if (far !== null) {
            const row = el('div', 'wkc-far');
            row.append(el('span', '', `The last reply says ${fullText(far)}. That is far ahead, so the calendar stayed here.`), btn('Go there', () => setCalendarDate(far)));
            w.now.replaceChildren(box, tools, row);
            return;
        }
    }
    w.now.replaceChildren(box, tools);
}

function toggleDate(start) {
    if (win.form === 'date') { shutSheet(); return; }
    const today = new Date();
    drawSetDate(win.sheet, calendarNow() ?? storyMs(today.getFullYear(), today.getMonth() + 1, today.getDate(), 8), { set: setDate }, { start });
    win.form = 'date';
    win.sheet.querySelector('input')?.focus();
}
/** You set the date. What was recorded on the day that was wrong goes along, or is offered (calendar-redate.js). */
function setDate(to, { typed = false } = {}) {
    const from = calendarNow();
    const other = from !== null && dayStart(from) !== dayStart(to);
    const entries = other ? recordedOn(from) : [];
    shutSheet(); win.follow = true;
    setCalendarDate(to);
    if (!other) return;
    // Also with nothing recorded yet: the reply with the wrong date may still be read.
    const moved = isCorrection(from, to);
    if (moved) void redate(entries, from, to);
    if (namesOf(entries) && (moved || typed)) tellRedated(entries, from, to, moved);
}

/** Says which entries went to the new day, or still have the old one, with a button for the other way. */
function tellRedated(entries, from, to, moved) {
    if (!win) return;
    const names = namesOf(entries);
    const one = entries.length === 1;
    const chatId = getContext()?.chatId;
    const row = el('div', 'wkc-far');
    row.setAttribute('role', 'status');
    row.append(el('span', '', moved ? `${names} moved to ${shortDate(to)} too.` : `${names} ${one ? 'is' : 'are'} still dated the day before you changed it.`),
        btn(moved ? 'Put back' : `Move to ${shortDate(to)} too`, () => { if (getContext()?.chatId !== chatId) { shutSheet(); return; } void redate(entries, from, moved ? null : to); tellRedated(entries, from, to, !moved); }),
        btn('', shutSheet, { icon: 'fa-xmark', title: 'Close this note', className: 'is-icon' }));
    win.sheet.replaceChildren(row);
}

function shutSheet() { if (!win) return; win.sheet.replaceChildren(); win.form = ''; }

const promiseEvent = (x) => ({ name: x.name.slice(0, 120), kind: 'own', repeat: 'once', what: x.note || '', ...pick(partsOf(x.at)) });
const pick = ({ year, month, day }) => ({ year, month, day });

function openForm(e, isNew) {
    const p = partsOf(win.sel);
    const places = sceneSettings().locations.map(l => ({ id: l.id, label: pathLabel(sceneSettings().locations, l) }));
    const worlds = [...new Set([...worldLabels(sceneSettings().locations), ...calendarSettings().events.map(x => x.world).filter(Boolean)])];
    const first = drawEventForm(win.sheet, { world: isNew ? calendarWorld() : '', ...e }, {
        isNew, ...pick(p), places, worlds, factions: getAllCategories(), canChat: calendarChatOpen(), chat: isNew ? calendarChatOpen() : Boolean(e.chat),
    }, {
        cancel: shutSheet,
        save: (d, { chat }) => { shutSheet(); saveCalendarEvent({ ...d, id: d.id || newEventId() }, { chat }); },
        remove: (d) => { shutSheet(); removeCalendarEvent(d.id); },
    });
    win.form = 'event';
    win.dialog.scrollTop = 0;
    first.focus();
}

/** Opens the form of something Cognition put here, the same as under its reply. */
function openPromise(x) {
    const form = loopForm(x.id, { onClose: shutSheet });
    if (!form) { drawPage(); return; }
    win.sheet.replaceChildren(form);
    win.form = `promise ${x.id}`;
    win.dialog.scrollTop = 0;
    form.querySelector('textarea')?.focus();
}

function drawPage() {
    const w = win; if (!w) return;
    const promises = calendarPromises();
    w.promises = JSON.stringify(promises);
    const s = sceneSettings();
    const hadDay = w.page.contains(document.activeElement) ? document.activeElement.dataset.day : '';
    const scroll = w.page.querySelector('.wkc-list')?.scrollTop || 0;
    drawMonth(w.page, {
        t: calendarNow(), ...w.view, sel: w.sel, events: calendarEvents(), people: calendarPeople(), extra: promises,
        monthNames: calendarSettings().months[calendarWorld()] || Object.values(calendarSettings().months)[0],
        portraitOf: (p) => p.image, placeName: (id) => s.locations.find(l => l.id === id)?.name || '',
    }, {
        month: (n) => { const m = w.view.month - 1 + n; w.view = { year: w.view.year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 + 1 }; w.sel = storyMs(w.view.year, w.view.month, 1); w.follow = false; drawPage(); focusOn(n < 0 ? 0 : 1); },
        today: () => { follow(); drawPage(); },
        day: (t) => { const p = partsOf(t); w.view = { year: p.year, month: p.month }; w.sel = t; w.follow = false; drawPage(); w.page.querySelector(`[data-day="${t}"]`)?.focus({ preventScroll: true }); },
        add: (t) => { w.sel = t; openForm({ ...pick(partsOf(t)), weekday: partsOf(t).weekday }, true); },
        edit: (e) => openForm(e, false),
        promise: (x) => openForm(promiseEvent(x), true),
        fixPromise: openPromise,
        dropPromise: (x) => { if (win.form === `promise ${x.id}`) shutSheet(); removeLoop(x.id); followPromises(); },
    });
    const list = w.page.querySelector('.wkc-list'); if (list) list.scrollTop = scroll;
    if (hadDay) w.page.querySelector(`[data-day="${hadDay}"]`)?.focus({ preventScroll: true });
}
const focusOn = (i) => win?.page.querySelectorAll('.wkc-month-head .is-icon')[i]?.focus({ preventScroll: true });

/* ---- the bar above the chat box --------------------------------------------------------------------------------- */

/** WorldKit's floating buttons stand over the bar on a small screen: they step up while it is there. */
function clearButtons(bar) {
    const holder = document.getElementById('rpg-buttons-container');
    if (!holder) return;
    holder.style.translate = '';
    if (!bar) return;
    const a = holder.getBoundingClientRect(); const b = bar.getBoundingClientRect();
    if (a.width && a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom && a.top - (a.bottom - b.top) - 8 > 0) holder.style.translate = `0 ${Math.round(b.top - a.bottom - 8)}px`;
}

const keyOfBar = (b) => JSON.stringify([b.away.from, b.away.real, b.away.choice, b.t, b.how, b.sent]);

function drawChatBar() {
    const b = calendarOn() ? breakShown() : null;
    let bar = document.getElementById(BAR_ID);
    if (!b) { bar?.remove(); clearButtons(null); return; }
    if (bar && bar.dataset.key === keyOfBar(b)) return;
    const send = document.getElementById('send_form');
    if (!send?.parentElement) return;
    if (!bar) {
        bar = el('div', 'wkc wkc-away'); bar.id = BAR_ID; bar.setAttribute('role', 'status');
        paint(bar);
        send.before(bar);
    }
    // It may run later (somebody is typing in the bar), so it reads the break as it is then.
    const draw = () => {
        const x = calendarOn() ? breakShown() : null;
        if (!x) { bar.remove(); clearButtons(null); return; }
        bar.dataset.key = keyOfBar(x);
        drawBar(bar, { cfg: calendarSettings(), away: x.away, t: x.t, how: x.how, sent: x.sent }, { choose: (k) => chooseCalendarBreak(k), tell: (y) => tellCalendarBreak(y), close: shutBreak, size: () => clearButtons(bar) });
        clearButtons(bar);
    };
    redrawWhenIdle(bar, draw);
}

/* ---- the entry in the wand menu --------------------------------------------------------------------------------- */

function syncEntry() {
    const on = calendarOn();
    const old = document.getElementById(WAND_ID);
    if (!on) { old?.remove(); return; }
    const menu = document.getElementById('extensionsMenu');
    if (old || !menu) return;
    const item = el('div', 'list-group-item flex-container flexGap5'); item.id = WAND_ID; item.title = 'Story time, birthdays and events';
    item.append(el('div', 'fa-solid fa-calendar-days extensionsMenuExtensionButton'), el('span', '', 'Calendar'));
    item.addEventListener('click', openCalendar);
    menu.append(item);
}

/** Calls fn when the calendar is switched on or off (Explore shows a button for it). */
export function onCalendarSwitch(fn) {
    let was = calendarOn();
    onCalendar(() => { const on = calendarOn(); if (on !== was) { was = on; fn(); } });
}

export function initCalendarWindow() {
    const sync = () => { syncEntry(); drawChatBar(); if (!calendarOn()) closeCalendar(); };
    onCalendar(sync);
    sync();
}
