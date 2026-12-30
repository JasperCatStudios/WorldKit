import { redrawWhenIdle } from './ui-edit-guard.js';
import { sceneFold } from './ui-scene-fold.js';
import { offerDownload } from './utils.js';
import { PRODUCT_NAME } from './constants.js';
import { sceneSettings, saveSceneSettings } from './scene-state.js';
import { worldLabels } from './scene-locations.js';
import { getSettings } from './settings.js';
import { CALENDAR_LISTS, listEvents, cardsForBirthday, LIST_NOTE } from './calendar-lists.js';
import { DEFAULT_TEXTS, MONTHS, normalizeEvents, partsOf, storyMs } from './calendar-core.js';
import { el, btn, drawFlow, picker } from './calendar-view.js';
import {
    calendarSettings, setCalendarEnabled, onCalendar, calendarNow, calendarWorld, refreshBreak, startBreaks, saveCalendarEvent, newEventId, syncCalendar,
} from './calendar-state.js';

/**
 * The Calendar part of the Scene pane (fork): how game time flows, what the story model is told, which modules may use it,
 * the ready lists, and the month names. Text boxes save as they are typed and nothing redraws while somebody types. Adding
 * and changing single events is the window's (modules/scene/calendar-window.js).
 */
const LINK_WORDS = {
    phone: ['Phone', 'Texts know the real gap since the last one, birthdays and festivals.'],
    activities: ['Activities', 'What you do takes story time, a birthday counts more, and a festival stands in front.'],
    cognition: ['Cognition', 'Promises run out by the calendar, and it shows them.'],
    explore: ['Explore and weather', 'Maps and weather go by the calendar\'s time, and the story hears the season.'],
};
const TEXT_WORDS = { line: 'While you write on', each: 'While you write on, with a set time per message', free: 'While you write on, when the model decides', hold: 'While time is held', short: 'After a break: under 3 hours', day: 'After a break: up to a day', week: 'After a break: up to a week', long: 'After a break: longer' };

export function renderCalendarSection(host, { makeSwitch } = {}) {
    const cfg = () => calendarSettings();
    const fold = sceneFold('calendar', 'Calendar', {
        line: 'Story time tied to your real time, with birthdays, holidays and events.',
        main: { on: cfg().enabled, makeSwitch, set: (on) => { setCalendarEnabled(on); drawAll(); } },
    });
    host.append(fold.box);
    const body = el('div', 'wkc is-plain wkc-form');
    fold.body.append(body);
    const save = () => { saveSceneSettings(); };
    const row = (words, checked, on) => {
        const r = el('label', 'sillynpc-pane-opt sillynpc-scene-opt');
        const text = el('span'); text.append(el('span', '', words[0])); if (words[1]) { const s = el('small', 'wkc-hint', words[1]); s.style.display = 'block'; text.append(s); }
        r.append(makeSwitch(checked, on), text);
        return r;
    };

    const top = el('div', 'wkc-acts');
    const flow = el('div', 'wkc-flow');
    const told = el('div');
    const links = el('div');

    const drawTop = () => {
        top.replaceChildren(btn('Open the calendar', () => window.WorldkitCalendar?.open(), { icon: 'fa-calendar-days' }));
        top.firstChild.disabled = !cfg().enabled || !sceneSettings().enabled;
    };
    let quiet = false;
    let wasAway = cfg().away.on;
    const drawFlowBox = () => drawFlow(flow, cfg(), { t: calendarNow(), makeSwitch, on: { save: () => {
        saveSceneSettings();
        // Switched on now: the time you were gone before that does not count.
        const away = cfg().away.on; if (away && !wasAway) startBreaks(); wasAway = away;
        quiet = true; refreshBreak(); quiet = false;
    } } });

    const drawTold = () => {
        const s = cfg();
        told.replaceChildren(row(['Tell the story model', 'One short line with each reply, and more after a break. With a set time per message, replies with a time header get that time in any case.'], s.tell, (on) => { cfg().tell = on; save(); syncCalendar(); }));
        const words = sceneFold('calendar/words', 'The words it gets', { inner: true });
        const draw = () => {
            words.body.replaceChildren();
            for (const [key, label] of Object.entries(TEXT_WORDS)) {
                const f = el('div', 'wkc-field'); f.style.flexDirection = 'column'; f.style.alignItems = 'stretch'; f.style.marginBottom = '8px';
                const box = el('textarea', 'text_pole wkc-input'); box.rows = key === 'line' || key === 'hold' || key === 'short' ? 2 : key === 'each' || key === 'free' ? 4 : 6; box.maxLength = 4000; box.value = cfg().texts[key] || DEFAULT_TEXTS[key]; box.setAttribute('aria-label', label);
                box.addEventListener('input', () => { const t = cfg().texts; if (box.value.trim() && box.value !== DEFAULT_TEXTS[key]) t[key] = box.value; else delete t[key]; save(); });
                const back = btn('Restore the original', () => { delete cfg().texts[key]; box.value = DEFAULT_TEXTS[key]; save(); }, { className: 'is-quiet' }); back.style.alignSelf = 'flex-start';
                f.append(el('span', 'wkc-label', label), box, back);
                words.body.append(f);
            }
            words.body.append(el('small', 'wkc-hint', '{{now}}, {{then}}, {{span}}, {{since}}, {{place}}, {{stay}}, {{header}}, {{mine}} (when your message was, with a set time per message) and {{step}} (the set time) are filled in. Days nearby are added after it.'));
        };
        words.box.addEventListener('toggle', () => { if (words.box.open && !words.body.childElementCount) draw(); });
        if (words.box.open) draw();
        told.append(words.box);
    };

    const drawLinks = () => {
        const fl = sceneFold('calendar/links', 'Use it in other modules', { inner: true });
        for (const [key, words] of Object.entries(LINK_WORDS)) fl.body.append(row(words, cfg().links[key], (on) => { cfg().links[key] = on; save(); syncCalendar(); }));
        links.replaceChildren(fl.box);
    };

    /* ---- events: the ready lists, a file, the month names ---- */
    const events = sceneFold('calendar/events', 'Birthdays and events', { inner: true });
    const said = el('p', 'wkc-hint'); said.setAttribute('role', 'status');
    const lists = el('div', 'wkc-form');
    const sayCount = () => events.say(`${cfg().events.length} event${cfg().events.length === 1 ? '' : 's'}`);
    let picked = '';
    const drawList = () => {
        lists.replaceChildren();
        const list = CALENDAR_LISTS.find(l => l.id === picked);
        if (!list) return;
        const { events: ready, birthdays } = listEvents(list);
        const have = new Set(cfg().events.map(e => e.from).filter(Boolean));
        const chosen = new Set();
        const labels = worldLabels(sceneSettings().locations);
        let world = labels.find(w => w.toLowerCase() === list.world.toLowerCase()) || calendarWorld();
        const items = el('div', 'wkc-ready');
        const line = (id, title, sub, off, checked) => {
            const r = el('label', 'wkc-ready-row'); const c = el('input'); c.type = 'checkbox'; c.checked = checked && !off; c.disabled = Boolean(off);
            if (c.checked) chosen.add(id);
            c.addEventListener('change', () => { if (c.checked) chosen.add(id); else chosen.delete(id); say(); });
            const t = el('span'); t.append(el('b', '', title), el('small', '', [sub, off].filter(Boolean).join(' · '))); r.append(c, t); return r;
        };
        const cards = birthdays.map(b => ({ b, cards: cardsForBirthday(b, getSettings().characters || [], birthdays) }));
        if (ready.length) items.append(el('strong', '', 'Days'));
        for (const e of ready) items.append(line(e.from, e.name, [when(e), e.sure ? '' : 'date not certain', e.what].filter(Boolean).join(' · '), have.has(e.from) ? 'already in your calendar' : '', e.sure));
        if (cards.length) items.append(el('strong', '', 'Birthdays'));
        for (const { b, cards: found } of cards) {
            const off = !found.length ? 'no character with this name' : found.every(c => c.birthday) ? 'has a birthday already' : '';
            items.append(line(`b:${b.name}`, b.name, [`${MONTHS[b.month - 1]} ${b.day}`, b.sure === false ? 'date not certain' : ''].filter(Boolean).join(' · '), off, b.sure !== false));
        }
        const add = btn('', () => {
            let n = 0; let m = 0;
            for (const e of ready) if (chosen.has(e.from)) { cfg().events.push({ ...e, id: newEventId(), world }); n++; }
            for (const { b, cards: found } of cards) if (chosen.has(`b:${b.name}`)) for (const c of found) if (!c.birthday) { c.birthday = { month: b.month, day: b.day, year: null, knows: 'all', who: [] }; m++; }
            if (list.months && !cfg().months[world]) cfg().months[world] = [...list.months];
            save(); syncCalendar(); sayCount(); drawMonths(); drawList();
            said.textContent = `Added ${n} day${n === 1 ? '' : 's'} and ${m} birthday${m === 1 ? '' : 's'}.`;
        }, { className: 'is-on' });
        const say = () => { add.replaceChildren(el('span', '', `Add ${chosen.size}`)); add.disabled = !chosen.size; };
        say();
        lists.append(el('p', 'wkc-hint', list.about), items);
        if (labels.length) { const f = el('div', 'wkc-field'); f.append(el('span', 'wkc-label', 'For the world'), picker({ '': 'Every world', ...Object.fromEntries(labels.map(l => [l, l])) }, labels.includes(world) ? world : '', (v) => { world = v; }, 'For the world')); lists.append(f); }
        const acts = el('div', 'wkc-acts'); acts.append(add); lists.append(acts);
    };
    const choose = picker({ '': 'Pick a ready list', ...Object.fromEntries(CALENDAR_LISTS.map(l => [l.id, l.name])) }, '', (v) => { picked = v; said.textContent = ''; drawList(); }, 'Ready lists');
    const file = el('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
    file.addEventListener('change', async () => {
        const f = file.files?.[0]; file.value = '';
        if (!f) return;
        let got = [];
        try { const data = JSON.parse(await f.text()); got = normalizeEvents(data?.format === 'worldkit-calendar' ? data.events : null); } catch { got = []; }
        if (!got.length) { toastr.error('That file holds no calendar events.', PRODUCT_NAME); return; }
        const same = (a, b) => a.name === b.name && a.month === b.month && a.day === b.day && a.weekday === b.weekday && a.year === b.year && a.world === b.world;
        const fresh = got.filter(e => !cfg().events.some(x => same(x, e)));
        for (const e of fresh) saveCalendarEvent({ ...e, id: newEventId() });
        sayCount();
        said.textContent = `${fresh.length} added, ${got.length - fresh.length} already there.`;
    });
    const files = el('div', 'wkc-acts');
    files.append(btn('Import a file', () => file.click(), { className: 'is-quiet' }), btn('Export my events', () => offerDownload({ format: 'worldkit-calendar', version: 1, events: cfg().events }, 'worldkit-calendar.json'), { className: 'is-quiet' }), file);
    const months = el('div', 'wkc-form');
    const drawMonths = () => {
        months.replaceChildren();
        const world = calendarWorld(); const names = cfg().months[world] || [];
        const box = sceneFold('calendar/months', 'Month names of this world', { inner: true });
        const grid = el('div', 'wkc-two');
        MONTHS.forEach((m, i) => {
            const f = el('label', 'wkc-field'); const n = el('input', 'text_pole wkc-input'); n.type = 'text'; n.maxLength = 40; n.value = names[i] || ''; n.placeholder = m; n.setAttribute('aria-label', `Name of ${m}`);
            n.addEventListener('input', () => { const all = cfg().months; const own = [...(all[world] || Array(12).fill(''))]; own[i] = n.value.trim(); if (own.some(Boolean)) all[world] = own; else delete all[world]; save(); });
            f.append(el('span', 'wkc-label', m), n); grid.append(f);
        });
        box.body.append(el('p', 'wkc-hint', 'Shown beside the normal month. The scene header keeps the normal ones, because the phone and the games read those.'), grid);
        months.append(box.box);
    };
    events.body.append(el('p', 'wkc-hint', 'Tap a day in the calendar to add your own. A birthday is set on a character\'s page, in the Birthday tab.'), choose, said, lists, el('p', 'wkc-hint', LIST_NOTE), files, months);

    body.append(top, flow, told, links, events.box);
    const drawAll = () => { drawTop(); drawFlowBox(); drawTold(); drawLinks(); sayCount(); };
    drawAll(); drawMonths();

    const off = onCalendar(() => {
        if (!body.isConnected) { off(); return; }
        if (quiet) return;
        sayCount(); drawTop();
        redrawWhenIdle(flow, drawFlowBox);
    });
}

function when(e) {
    if (e.repeat === 'week') return 'every week';
    const y = new Date().getFullYear();
    if (e.rule?.equinox) return `about ${MONTHS[e.month - 1]} ${e.month === 3 ? 20 : 23}`;
    if (e.rule) return `the ${['first', 'second', 'third', 'fourth', 'fifth'][e.rule.nth - 1]} ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][e.rule.weekday]} of ${MONTHS[e.month - 1]}`;
    const at = partsOf(storyMs(y, e.month, e.day));
    return `${MONTHS[at.month - 1]} ${at.day}${e.days > 1 ? `, ${e.days} days` : ''}`;
}
