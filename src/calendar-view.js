import {
    DAY, HOUR, MINUTE, WEEK, MONTHS, WEEKDAYS, FLOW_UNITS, PLAY_CHOICES, PLAY_MOST, READY_PRESETS, EVENT_KINDS, REPEATS,
    partsOf, dayStart, sameDay, daysIn, storyMs, between, onDay, monthGrid, dateText, timeText, shortDate, spanText, fromInputs, toInputs,
    dateValue, dateParts,
    breakChoices, jumpFor, skipFrom, nextMorning, flowText, playRate, presetNow, usePreset, savePreset, removePreset,
} from './calendar-core.js';

/**
 * The calendar's drawing (fork, Scene module): the month, the bar after a break, the flow settings and the event form.
 * Plain DOM from plain data: no SillyTavern imports, so the try-out page draws with this very file. What a tap does is
 * the caller's (the `on` functions). Nothing here keeps a copy of the story's time.
 */

export const el = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
};
export const btn = (label, on, { className = '', title = '', icon = '' } = {}) => {
    const b = el('button', `wkc-btn${className ? ` ${className}` : ''}`);
    b.type = 'button';
    if (icon) { const i = el('i', `fa-solid ${icon}`); i.setAttribute('aria-hidden', 'true'); b.append(i); }
    if (label) b.append(el('span', '', label));
    if (title) { b.title = title; if (!label) b.setAttribute('aria-label', title); }
    b.addEventListener('click', on);
    return b;
};
const option = (value, label) => { const o = el('option', '', label); o.value = value; return o; };
export const picker = (table, value, on, label = '') => {
    const s = el('select', 'text_pole wkc-input');
    for (const [k, v] of Object.entries(table)) s.append(option(k, typeof v === 'string' ? v : v.label));
    s.value = value;
    if (label) s.setAttribute('aria-label', label);
    s.addEventListener('change', () => on(s.value));
    return s;
};
const input = (type, value, label, { min, max, step, on, holder, size } = {}) => {
    const i = el('input', 'text_pole wkc-input');
    i.type = type; i.value = value ?? '';
    if (min !== undefined) i.min = String(min);
    if (max !== undefined) i.max = String(max);
    if (step !== undefined) i.step = String(step);
    if (holder) i.placeholder = holder;
    if (size) i.style.width = size;
    if (label) i.setAttribute('aria-label', label);
    if (on) i.addEventListener('input', () => on(i.value));
    return i;
};
/**
 * A date in the story: month, day and year, each a box of its own. The browser's own date box is not used, since its picker
 * will not go back to a year like 850 (a phone's stops at 1900) and some take a two-digit year for 19xx. Any year is taken
 * as written. Its value reads and sets "YYYY-MM-DD" as dateValue writes it, '' when no such day is filled in.
 */
export function dateField(value = '', label = 'Date in the story', { className = 'text_pole wkc-input' } = {}) {
    const box = el('span', 'wkc-date');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    const month = el('select', className);
    MONTHS.forEach((m, i) => month.append(option(String(i + 1), m)));
    month.setAttribute('aria-label', 'Month');
    const day = el('input', className);
    day.type = 'number'; day.min = '1'; day.max = '31'; day.inputMode = 'numeric'; day.style.width = '4.5em';
    day.setAttribute('aria-label', 'Day');
    const year = el('input', className);
    year.type = 'text'; year.inputMode = 'numeric'; year.autocomplete = 'off'; year.placeholder = 'Year'; year.style.width = '6em';
    year.setAttribute('aria-label', 'Year');
    for (const n of [month, day, year]) n.addEventListener(n === month ? 'change' : 'input', () => box.classList.remove('is-bad'));
    Object.defineProperty(box, 'value', {
        get: () => dateValue(year.value.trim(), month.value, day.value),
        set: (v) => {
            const p = dateParts(v);
            if (p) { month.value = String(p.month); day.value = String(p.day); year.value = String(p.year); } else { day.value = ''; year.value = ''; }
        },
    });
    box.focus = (opts) => month.focus(opts);
    box.value = value;
    box.append(month, day, year);
    return box;
}
const badDate = (box) => { box.classList.add('is-bad'); box.focus(); };
const field = (label, ...controls) => { const w = el('label', 'wkc-field'); w.append(el('span', 'wkc-label', label), ...controls); return w; };

/* ---- the month -------------------------------------------------------------------------------------------------- */

const ICONS = { birthday: 'fa-cake-candles', festival: 'fa-star', holiday: 'fa-flag', own: 'fa-calendar-check', promise: 'fa-handshake' };

function face(person, portraitOf, className) {
    const f = el('span', className);
    const src = portraitOf?.(person) || '';
    f.append(el('b', '', (person.name || '?').trim().charAt(0).toUpperCase()));
    if (person.color) f.style.backgroundColor = person.color;
    if (src) {
        const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.src = src;
        img.addEventListener('error', () => img.remove());
        f.append(img);
    }
    return f;
}

/**
 * Draws the month and the chosen day into host.
 * @param {{ t: number|null, year: number, month: number, sel: number, events: object[], people: object[], extra?: object[],
 *   portraitOf?: Function, monthNames?: string[], weekStart?: number, placeName?: (id: string) => string }} m
 *   extra: things from elsewhere (Cognition's promises): { id, at, end, kind: 'promise', name, note }
 */
export function drawMonth(host, m, on) {
    const grid = monthGrid(m.year, m.month, m.weekStart || 0);
    const all = [...between(m.events, m.people, grid[0].t, grid[grid.length - 1].t), ...(m.extra || [])];
    const dayItems = (t) => all.filter(x => x.at <= t && x.end >= t);
    const own = m.monthNames?.[m.month - 1] || '';

    const head = el('div', 'wkc-month-head');
    const name = el('div', 'wkc-month-name');
    name.append(el('strong', '', `${MONTHS[m.month - 1]} ${m.year}`));
    if (own) name.append(el('small', '', own));
    head.append(btn('', () => on.month(-1), { icon: 'fa-chevron-left', title: 'The month before', className: 'is-icon' }), name,
        btn('', () => on.month(1), { icon: 'fa-chevron-right', title: 'The next month', className: 'is-icon' }));
    if (m.t !== null) head.append(btn('Today', () => on.today(), { className: 'is-quiet' }));

    const table = el('div', 'wkc-grid');
    table.setAttribute('role', 'group');
    table.setAttribute('aria-label', `${MONTHS[m.month - 1]} ${m.year}`);
    for (let i = 0; i < 7; i++) table.append(el('div', 'wkc-dow', WEEKDAYS[(i + (m.weekStart || 0)) % 7].slice(0, 3)));
    for (const g of grid) {
        const items = dayItems(g.t);
        const cell = el('button', 'wkc-day');
        cell.type = 'button';
        cell.dataset.day = String(g.t);
        if (!g.inside) cell.classList.add('is-out');
        if (m.t !== null && sameDay(g.t, m.t)) { cell.classList.add('is-today'); cell.setAttribute('aria-current', 'date'); }
        const chosen = sameDay(g.t, m.sel);
        if (chosen) cell.classList.add('is-chosen');
        cell.setAttribute('aria-pressed', String(chosen));
        cell.setAttribute('aria-label', `${dateText(g.t)}${items.length ? `: ${items.map(x => x.name).join(', ')}` : ''}`);
        cell.append(el('span', 'wkc-num', String(g.day)));
        const bdays = items.filter(x => x.kind === 'birthday');
        const rest = items.filter(x => x.kind !== 'birthday');
        if (bdays.length) {
            const faces = el('span', 'wkc-faces');
            for (const x of bdays.slice(0, 2)) faces.append(face(x.person, m.portraitOf, 'wkc-face'));
            if (bdays.length > 2) faces.append(el('span', 'wkc-more', `+${bdays.length - 2}`));
            cell.append(faces);
        }
        if (rest.length) {
            const bars = el('span', 'wkc-bars');
            for (const x of rest.slice(0, 2)) {
                const bar = el('span', `wkc-bar is-${x.kind}`, sameDay(x.at, g.t) || g.t === grid[0].t ? x.name : '\u00a0');
                bar.title = x.name;
                bars.append(bar);
            }
            if (rest.length > 2) bars.append(el('span', 'wkc-more', `+${rest.length - 2}`));
            cell.append(bars);
        }
        cell.addEventListener('click', () => on.day(dayStart(g.t)));
        table.append(cell);
    }

    const side = el('div', 'wkc-side');
    drawDay(side, m, dayItems(dayStart(m.sel)), on);
    host.replaceChildren(head, table, side);
}

/** Makes a button ask for a second tap: the first one shows `again` for three seconds. */
function twice(b, again, on) {
    let armed = 0;
    b.addEventListener('click', () => {
        if (armed) { clearTimeout(armed); on(); return; }
        const say = el('span', '', again);
        b.append(say); b.classList.remove('is-icon');
        armed = setTimeout(() => { armed = 0; say.remove(); b.classList.add('is-icon'); }, 3000);
    });
    return b;
}

function drawDay(side, m, items, on) {
    const top = el('div', 'wkc-side-head');
    top.append(el('strong', '', dateText(m.sel).replace(/, -?\d+$/, '')), btn('Add', () => on.add(m.sel), { icon: 'fa-plus', className: 'is-quiet', title: 'Add something on this day' }));
    side.append(top);
    const list = el('div', 'wkc-list');
    if (!items.length) list.append(el('p', 'wkc-none', 'Nothing on this day.'));
    for (const x of items) {
        const row = el('div', `wkc-item is-${x.kind}`);
        if (x.kind === 'birthday') row.append(face(x.person, m.portraitOf, 'wkc-face is-big'));
        else { const i = el('span', 'wkc-mark'); i.append(el('i', `fa-solid ${ICONS[x.kind]}`)); row.append(i); }
        const words = el('div', 'wkc-words');
        words.append(el('b', '', x.name));
        const bits = [];
        if (x.kind === 'birthday') {
            if (x.age !== null && x.age !== undefined) bits.push(`Turns ${x.age}`);
            bits.push({ all: 'Everybody knows', some: 'Only some know', none: 'Nobody knows' }[x.person.birthday.knows]);
        } else if (x.event) {
            bits.push(EVENT_KINDS[x.event.kind], REPEATS[x.event.repeat].toLowerCase());
            if (x.event.days > 1) bits.push(`${x.event.days} days`);
            const place = x.event.placeId && m.placeName?.(x.event.placeId); if (place) bits.push(place);
            if (x.event.faction) bits.push(x.event.faction);
            if (!x.event.sure) bits.push('date not certain');
        } else if (x.kind === 'promise') bits.push('From Cognition');
        words.append(el('small', '', bits.filter(Boolean).join(' · ')));
        const more = x.event?.what || x.note;
        if (more) words.append(el('p', '', more));
        row.append(words);
        if (x.kind === 'promise' && on.promise) {
            const acts = el('div', 'wkc-item-acts');
            acts.append(btn('Make it an event', () => on.promise(x), { className: 'is-quiet' }), btn('', () => on.fixPromise(x), { icon: 'fa-pen', title: `Change ${x.name}`, className: 'is-icon' }),
                twice(btn('', () => {}, { icon: 'fa-trash', title: `Remove ${x.name}`, className: 'is-icon' }), 'Tap again to remove', () => on.dropPromise(x)));
            row.append(acts);
        }
        if (x.event || (x.kind === 'birthday' && on.person)) row.append(btn('', () => (x.event ? on.edit(x.event) : on.person(x.person)), { icon: 'fa-pen', title: `Change ${x.name}`, className: 'is-icon' }));
        list.append(row);
    }
    side.append(list);
}

/* ---- the bar after a break -------------------------------------------------------------------------------------- */

/**
 * The bar above the chat box. It blocks nothing, and every answer can be changed as long as the bar is there.
 * @param {{ cfg: object, away: object, t: number, how?: string }} m how: what the reply did with it ('stayed', or '')
 */
export function drawBar(host, m, on) {
    const { cfg, away, t } = m;
    const jump = t - away.from;
    const open = host.dataset.open === '1';
    const say = el('div', 'wkc-bar-say');
    const line = el('b', '');
    const small = el('small', '');
    if (m.how === 'stayed') {
        line.textContent = 'The story stayed in the same moment.';
        small.textContent = `It is still ${dateText(t)}, ${timeText(t)}. The time you were away is not added later.`;
    } else if (away.choice === 'ask') {
        line.textContent = `You were away ${spanText(away.real)}. How long was it in the story?`;
        small.textContent = 'If you write without choosing, no time passes.';
    } else {
        line.textContent = jump >= MINUTE ? `${cap(spanText(jump))} passed in the story while you were away.` : 'No time passed in the story while you were away.';
        small.textContent = `You were gone ${spanText(away.real)}. It is now ${dateText(t)}, ${timeText(t)}.`;
    }
    say.append(line, small);
    const row = el('div', 'wkc-bar-row');
    const c = breakChoices(cfg, away);
    const choice = (key, label) => {
        const b = btn(label, () => on.choose(key));
        const is = away.choice === key || (key === 'pass' && away.choice === 'auto');
        b.classList.toggle('is-on', is && m.how !== 'stayed');
        b.setAttribute('aria-pressed', String(is && m.how !== 'stayed'));
        return b;
    };
    if (c.pass > away.from) row.append(choice('pass', `${cap(spanText(c.pass - away.from))}`));
    if (c.morning !== c.pass) row.append(choice('morning', 'Until next morning'));
    row.append(choice('none', 'Stay in the scene'));
    row.append(btn(open ? 'Less' : 'More', () => { host.dataset.open = open ? '' : '1'; drawBar(host, m, on); }, { className: 'is-quiet' }));
    const shut = btn('', () => on.close(), { icon: 'fa-xmark', title: 'Close this bar', className: 'is-icon' });
    host.replaceChildren(say, shut);
    if (m.how === 'stayed') return;
    host.append(row);
    if (m.sent) small.textContent += ' After a change, swipe the reply to have it written anew.';
    if (open) {
        const more = el('div', 'wkc-bar-more');
        const at = toInputs(t);
        const date = dateField(at.date); const time = input('time', at.time, 'Time in the story');
        const go = btn('Set', () => { const v = fromInputs(date.value, time.value); if (v !== null) on.choose(v); else badDate(date); });
        const own = el('div', 'wkc-field'); own.append(el('span', 'wkc-label', 'It is now'), date, time, go);
        const bond = picker({ '': 'Let the story decide', together: 'We were together', apart: 'We were apart' }, away.bond || '', (v) => on.tell({ bond: v }), 'Together or apart');
        const note = input('text', away.note || '', 'What you did in that time', { holder: 'I was on a mission up north', on: (v) => on.tell({ note: v }) });
        note.maxLength = 300;
        more.append(own, field('In that time', bond), field('What you did', note));
        if (jump > cfg.away.maxDays * DAY - HOUR && away.choice !== 'own') more.append(el('small', 'wkc-hint', `Held to your longest jump, ${spanText(cfg.away.maxDays * DAY)}.`));
        host.append(more);
    }
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---- the flow settings ------------------------------------------------------------------------------------------ */

const sw = (label, checked, on, makeSwitch) => {
    const w = el('label', 'wkc-switch');
    if (makeSwitch) w.append(makeSwitch(checked, on));
    else { const c = el('input'); c.type = 'checkbox'; c.checked = checked; c.addEventListener('change', () => on(c.checked)); w.append(c, el('i', 'wkc-track')); }
    w.append(el('span', '', label));
    return w;
};

/** What the settings of now would do, as lines of [real, story]. `t` is the story's own time, or null. */
export function flowExamples(cfg, t = null) {
    const jump = (real) => { const ms = jumpFor(cfg, real); const held = ms < Math.floor(real * (Number(cfg.away.flow.n) * FLOW_UNITS[cfg.away.flow.unit] / WEEK)) - MINUTE; return `${spanText(ms)}${t !== null ? `, to ${shortDate(t + ms)}` : ''}${held ? ' (your longest jump)' : ''}`; };
    return [['A night, 8 hours', jump(8 * HOUR)], ['A weekend, 2 days', jump(2 * DAY)], ['Two weeks', jump(14 * DAY)]];
}

/**
 * How game time flows: the week, the presets, and playing. Changes cfg in place and calls on.save(); typing never redraws
 * the box that is typed in.
 */
export function drawFlow(host, cfg, { t = null, makeSwitch, on }) {
    const redraw = () => { on.save(); drawFlow(host, cfg, { t, makeSwitch, on }); };
    const away = el('section', 'wkc-part');
    away.append(sw('While I am away', cfg.away.on, (v) => { cfg.away.on = v; redraw(); }, makeSwitch));
    const table = el('div', 'wkc-examples');
    const presets = el('div', 'wkc-chips');
    const drawPresets = () => {
        const now = presetNow(cfg);
        presets.replaceChildren();
        for (const p of [...READY_PRESETS, ...cfg.presets]) {
            const mine = cfg.presets.includes(p);
            const b = btn(p.name, () => { usePreset(cfg, p.id); redraw(); }, { title: mine ? `1 real week = ${flowText(p.flow)}; while I play: ${PLAY_CHOICES[p.play.mode].label}` : `1 real week = ${flowText(p.flow)}. ${p.text}` });
            b.classList.toggle('is-on', now === p.id);
            b.setAttribute('aria-pressed', String(now === p.id));
            if (!mine) { presets.append(b); continue; }
            const pair = el('span', 'wkc-pair');
            pair.append(b, btn('', () => { removePreset(cfg, p.id); redraw(); }, { icon: 'fa-xmark', title: `Delete the preset ${p.name}`, className: 'is-icon' }));
            presets.append(pair);
        }
    };
    const drawExamples = () => {
        table.replaceChildren();
        for (const [real, story] of flowExamples(cfg, t)) { const r = el('div'); r.append(el('span', '', real), el('b', '', story)); table.append(r); }
    };
    const refresh = () => { on.save(); drawPresets(); drawExamples(); };
    if (!cfg.away.on) away.append(el('p', 'wkc-hint', 'The story waits. Come back after two weeks, and it goes on at the same minute.'));
    else {
        const week = el('div', 'wkc-week');
        const n = input('number', cfg.away.flow.n, 'How much story time one real week is', { min: 0.1, max: 999, step: 'any', size: '5.5em', on: (v) => { const x = Number(v); if (x >= 0.1 && x <= 999) { cfg.away.flow.n = Math.round(x * 100) / 100; refresh(); } } });
        n.addEventListener('change', () => { n.value = cfg.away.flow.n; });
        week.append(el('b', '', '1 real week ='), n, picker(Object.fromEntries(Object.keys(FLOW_UNITS).map(k => [k, k])), cfg.away.flow.unit, (v) => { cfg.away.flow.unit = v; refresh(); }, 'Unit'), el('span', '', 'in the story'));
        away.append(week, el('span', 'wkc-label', 'Presets'), presets);
        const save = el('div', 'wkc-save');
        const name = input('text', '', 'A name for your preset', { holder: 'Name this flow' });
        name.maxLength = 40;
        const keep = () => { if (savePreset(cfg, name.value)) redraw(); else name.focus(); };
        name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); keep(); } });
        save.append(name, btn('Save as preset', keep));
        away.append(save, table);
        const more = el('div', 'wkc-more-row');
        more.append(
            field('A break starts after (minutes)', input('number', cfg.away.after, 'Minutes until a break starts', { min: 5, max: 1440, size: '5.5em', on: (v) => { const x = Number(v); if (x >= 5 && x <= 1440) { cfg.away.after = Math.round(x); on.save(); } } })),
            field('Longest jump (story days)', input('number', cfg.away.maxDays, 'Longest jump in story days', { min: 1, max: 3660, size: '5.5em', on: (v) => { const x = Number(v); if (x >= 1 && x <= 3660) { cfg.away.maxDays = Math.round(x); on.save(); drawExamples(); } } })),
        );
        away.append(more, sw('Ask me each time before any time passes', cfg.away.ask, (v) => { cfg.away.ask = v; on.save(); }, makeSwitch));
        drawPresets(); drawExamples();
    }

    const play = el('section', 'wkc-part');
    const hint = el('p', 'wkc-hint');
    const custom = el('div', 'wkc-week');
    const perMessage = el('div', 'wkc-week');
    const drawHint = () => {
        const r = playRate(cfg.play);
        const words = cfg.play.mode === 'message' ? `Every message adds ${spanText(cfg.play.each * MINUTE)}: each message you send, and each reply, so a reply always takes place ${spanText(cfg.play.each * MINUTE)} after your message. How long you take to write makes no difference, and a swipe adds nothing. The replies are told their time for their header, and a few minutes more there are not counted. When the scene skips more than ${spanText(skipFrom(cfg))} ahead (travel, sleep), the calendar follows.`
            : cfg.play.mode === 'custom' ? `Ten minutes between two messages are ${spanText(Math.min(PLAY_MOST, 10 * MINUTE * r))} in the story.` : PLAY_CHOICES[cfg.play.mode].text;
        hint.textContent = r ? `${words} One message never adds more than ${spanText(PLAY_MOST)}.` : words;
        custom.hidden = cfg.play.mode !== 'custom';
        perMessage.hidden = cfg.play.mode !== 'message';
    };
    const rate = input('number', cfg.play.rate, 'Story minutes for one real minute', { min: 0.1, max: 1440, step: 'any', size: '5.5em', on: (v) => { const x = Number(v); if (x >= 0.1 && x <= 1440) { cfg.play.rate = x; on.save(); drawHint(); drawPresets(); } } });
    custom.append(el('b', '', '1 real minute ='), rate, el('span', '', 'story minutes'));
    const each = input('number', cfg.play.each, 'Story minutes for each message you send', { min: 1, max: 1440, step: 1, size: '5.5em', on: (v) => { const x = Math.round(Number(v)); if (x >= 1 && x <= 1440) { cfg.play.each = x; on.save(); drawHint(); drawPresets(); } } });
    perMessage.append(el('b', '', 'Each message ='), each, el('span', '', 'story minutes'));
    play.append(el('strong', 'wkc-title', 'While I play'), picker(PLAY_CHOICES, cfg.play.mode, (v) => { cfg.play.mode = v; on.save(); drawHint(); drawPresets(); }, 'While I play'), custom, perMessage, hint);
    drawHint();
    host.replaceChildren(away, play);
}

/* ---- the event form --------------------------------------------------------------------------------------------- */

/**
 * A form for one event. Nothing is saved until Save.
 * @param {object} e an event, or a new one ({ month, day, year })
 * @param {{ places?: { id: string, label: string }[], factions?: string[], worlds?: string[], isNew?: boolean, chat?: boolean }} opts
 *   chat: whether a one-time event belongs to this chat only
 */
export function drawEventForm(host, e, opts, on) {
    const d = { kind: 'own', repeat: 'once', days: 1, name: '', what: '', world: '', placeId: '', faction: '', sure: true, weekday: 1, ...e };
    const form = el('form', 'wkc-form');
    const name = input('text', d.name, 'Name', { holder: 'Harvest fair', on: (v) => { d.name = v; name.classList.remove('is-bad'); } });
    name.maxLength = 120;
    const when = el('div', 'wkc-when');
    const chatRow = el('div');
    let chat = opts.chat === true;
    const drawWhen = () => {
        when.replaceChildren();
        chatRow.replaceChildren();
        if (d.repeat === 'week') when.append(picker(Object.fromEntries(WEEKDAYS.map((w, i) => [i, w])), String(d.weekday), (v) => { d.weekday = Number(v); }, 'Day of the week'));
        else if (d.rule) when.append(el('span', 'wkc-hint', d.rule.equinox ? 'Moves with the equinox.' : `The ${['first', 'second', 'third', 'fourth', 'fifth'][d.rule.nth - 1]} ${WEEKDAYS[d.rule.weekday]} of ${MONTHS[d.month - 1]}.`), btn('Set a fixed day', () => { delete d.rule; drawWhen(); }, { className: 'is-quiet' }));
        else {
            when.append(picker(Object.fromEntries(MONTHS.map((x, i) => [i + 1, x])), String(d.month), (v) => { d.month = Number(v); }, 'Month'),
                input('number', d.day, 'Day', { min: 1, max: 31, size: '4.5em', on: (v) => { d.day = v; } }));
            if (d.repeat === 'once') when.append(input('number', d.year, 'Year', { size: '5.5em', on: (v) => { d.year = v; } }));
        }
        if (d.repeat === 'once' && opts.canChat) chatRow.append(sw('Only in this chat', chat, (v) => { chat = v; }));
    };
    drawWhen();
    const what = el('textarea', 'text_pole wkc-input'); what.rows = 3; what.maxLength = 600; what.value = d.what; what.placeholder = 'What people do on that day'; what.setAttribute('aria-label', 'What people do');
    what.addEventListener('input', () => { d.what = what.value; });
    const row = (...x) => { const r = el('div', 'wkc-two'); r.append(...x); return r; };
    form.append(field('Name', name),
        row(field('What it is', picker(EVENT_KINDS, d.kind, (v) => { d.kind = v; })), field('How often', picker(REPEATS, d.repeat, (v) => { d.repeat = v; if (v === 'once' && !d.year) d.year = opts.year; if (v !== 'week' && !d.month) { d.month = opts.month; d.day = opts.day; } drawWhen(); }))),
        field('When', when), chatRow,
        field('How many days', input('number', d.days, 'How many days', { min: 1, max: 60, size: '5em', on: (v) => { d.days = v; } })),
        field('What people do', what));
    const extra = [];
    if (opts.places?.length) extra.push(field('Place', picker({ '': 'Anywhere', ...Object.fromEntries(opts.places.map(p => [p.id, p.label])) }, d.placeId, (v) => { d.placeId = v; })));
    if (opts.factions?.length) extra.push(field('Faction', picker({ '': 'Everybody', ...Object.fromEntries(opts.factions.map(f => [f, f])) }, d.faction, (v) => { d.faction = v; })));
    if (extra.length) form.append(row(...extra));
    if (opts.worlds?.length) form.append(field('World', picker({ '': 'Every world', ...Object.fromEntries(opts.worlds.map(w => [w, w])) }, d.world, (v) => { d.world = v; })));
    const acts = el('div', 'wkc-acts');
    const save = btn('Save', () => {}, { className: 'is-on' }); save.type = 'submit';
    acts.append(save, btn('Cancel', () => on.cancel(), { className: 'is-quiet' }));
    if (!opts.isNew) {
        let armed = 0;
        const del = btn('Delete', () => {
            if (armed) { clearTimeout(armed); on.remove(d); return; }
            del.lastChild.textContent = 'Tap again to delete';
            armed = setTimeout(() => { armed = 0; del.lastChild.textContent = 'Delete'; }, 3000);
        }, { className: 'is-quiet' });
        acts.append(del);
    }
    form.append(acts);
    form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (!d.name.trim()) { name.classList.add('is-bad'); name.focus(); return; }
        if (d.repeat !== 'week') d.day = Math.min(Math.max(1, Math.round(Number(d.day)) || 1), daysIn(d.repeat === 'once' ? Number(d.year) || 2000 : 2000, d.month));
        on.save(d, { chat: d.repeat === 'once' && chat });
    });
    host.replaceChildren(form);
    return name;
}

/** Skip to... and setting the date by hand. */
export function drawSetDate(host, t, on, { start = false } = {}) {
    const at = toInputs(t);
    const date = dateField(at.date); const time = input('time', at.time, 'Time in the story');
    const row = el('div', 'wkc-week');
    row.append(el('b', '', start ? 'The story starts on' : 'It is now'), date, time, btn(start ? 'Start' : 'Set', () => { const v = fromInputs(date.value, time.value); if (v !== null) on.set(v, { typed: true }); else badDate(date); }, { className: 'is-on' }));
    host.replaceChildren(row);
    if (!start) {
        const skip = el('div', 'wkc-chips');
        for (const [label, to] of [['An hour later', t + HOUR], ['Next morning', nextMorning(t)], ['A day later', t + DAY], ['A week later', t + WEEK]]) skip.append(btn(label, () => on.set(to)));
        host.append(el('span', 'wkc-label', 'Skip to'), skip);
    }
}

export { partsOf, storyMs, onDay };
