import { SIDE, setsFor, walkWay, entryOf, whoIsWhere, welcome, standing, nearestFree, spotActivity, guessSpots, isFree } from '../../../src/explore-core.js';
import { loadSets } from '../../../src/explore-store.js';
import { loadMapArt } from '../../../src/combat-map-art.js';
import { folkFigures } from '../../combat/combat-window.js';
import { showPose } from '../../combat/combat-map.js';
import { activePreset, partnerList, cardOf, userName, missionDead, currentDay, settleActivity } from '../activities-runtime.js';
import { getContext } from '../../../../../../extensions.js';
import { GENERIC_ACTIVITIES } from '../../../src/activity-config-core.js';
import { sceneClock } from '../../shim.js';
import { getActiveSystem } from '../../../src/status-logic.js';
import { talker } from './harvest-ui.js';
import { whenGone } from './gone.js';

/**
 * Exploring (fork): the player's figure walks about a picture seen from above. Tap the ground to walk there, a person to go up to
 * them, a door to go through. What there is to do in a place opens the real activity, and leaving that one leads back here.
 * Without pictures of figures, people are their portraits; without those, drawn stand-ins.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const button = (text, className, on, icon = '') => { const b = el('button', `snpc-act-btn${className ? ` ${className}` : ''}`); b.type = 'button'; if (icon) b.append(el('i', `fa-solid ${icon}`), ' '); b.append(text); b.addEventListener('click', on); return b; };
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const STEP = 135;
const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;
const percent = (v) => `${((v + 0.5) / SIDE) * 100}%`;

/** People move about twice a day of the story: by its date and whether it is before or after noon, else by the real clock. */
function timeOf() {
    const clock = sceneClock();
    const hour = Number(/(\d{1,2}):\d\d/.exec(String(clock?.timeText || ''))?.[1]);
    const late = /pm|evening|night|afternoon/i.test(String(clock?.timeText || '')) || hour >= 12;
    return clock?.dateText ? `${currentDay()}|${late}` : `${new Date().toDateString()}|${new Date().getHours() >= 12}`;
}

/**
 * @param {object} win
 * @param {{ activity: object, from: object|null, seat: Function, openActivity: (a: object, partner: string, back: object) => void, onEdit: () => void, onLeave: () => void }} ctx
 *   from: where the player was ({ set, place, x, y, with }), when they come back from an activity.
 */
export async function runExplore(win, ctx) {
    const { activity, seat } = ctx;
    win.resetTalk(); win.setView('hub'); win.setTitle(activity.label, activity.icon);
    const root = el('div', 'wk-exp');
    root.append(el('p', 'snpc-act-note', 'Opening the maps...'));
    win.main.replaceChildren(root);
    let gone = false; let timer = 0; let way = []; let then = null; let speaker = ''; let mine = null; let friend = null; let friendAt = null;
    const alive = () => !gone && win.isOpen() && root.isConnected;
    whenGone(root, () => { gone = true; halt(); leaveTalk(); });

    let all = [];
    try { [all] = await Promise.all([loadSets(), loadMapArt().catch(() => null)]); } catch (err) {
        if (alive()) root.replaceChildren(el('p', 'snpc-act-note', err.message), button('Back', 'is-quiet', ctx.onLeave));
        return;
    }
    if (!alive()) return;
    const sets = setsFor(all, getActiveSystem());
    if (!sets.length) {
        const row = el('div', 'snpc-act-row');
        row.append(button('Add maps', '', ctx.onEdit, 'fa-plus'), button('Back', 'is-quiet', ctx.onLeave));
        root.replaceChildren(el('p', 'snpc-act-note', 'There are no maps for this world yet. Any square picture of a place seen from above will do: add one or many, and walk around in them.'), row);
        return;
    }

    let set = sets.find(s => s.id === ctx.from?.set) || sets[0];
    let place = null; let me = { x: 0, y: 0 }; let here = []; let beside = null;
    let company = ctx.from?.with || ''; let talkedIn = ''; let faceLeft = false; let held = '';
    const dead = new Set(missionDead().map(d => String(d?.name || '').toLowerCase()));
    const people = partnerList().map(p => p.name).filter(n => !dead.has(n.toLowerCase()));
    if (company && !people.includes(company)) company = '';
    const figures = folkFigures(userName(), people);

    const stage = el('div', 'wk-exp-stage');
    stage.tabIndex = 0; stage.setAttribute('role', 'application');
    stage.setAttribute('aria-label', 'The map. The arrow keys walk; Enter does what is near.');
    const ground = el('div', 'wk-exp-ground'); const marks = el('div', 'wk-exp-layer'); const folk = el('div', 'wk-exp-layer');
    const banner = el('div', 'wk-exp-name'); banner.setAttribute('aria-live', 'polite');
    stage.append(ground, marks, folk, banner);
    const card = el('div', 'wk-exp-card'); card.setAttribute('aria-live', 'polite');
    const bar = el('div', 'snpc-act-row wk-exp-bar');
    const places = el('div', 'wk-exp-places'); places.hidden = true;
    const listBtn = button('Places', '', () => { halt(); places.hidden = !places.hidden; if (!places.hidden) drawPlaces(); }, 'fa-map-location-dot');
    bar.append(listBtn, button('Edit maps', 'is-quiet', ctx.onEdit, 'fa-pen'), button('Leave', 'is-quiet', ctx.onLeave));
    const picker = el('select', 'snpc-act-select'); picker.setAttribute('aria-label', 'Which maps');
    for (const s of sets) picker.append(new Option(s.name, s.id));
    picker.value = set.id;
    picker.addEventListener('change', () => { set = sets.find(s => s.id === picker.value); go(set.places[0].id); });
    if (sets.length > 1) bar.prepend(picker);
    const side = el('div', 'wk-exp-side'); side.append(card, bar);
    root.replaceChildren(stage, side, places);

    /* ---- the side talk: only while standing with somebody */
    const speak = (name) => talker(win, name, activity.label, () => `You and ${name} are at this place: ${place.name}. ${name} was spending time there when ${userName()} walked up to them.`);
    function leaveTalk() {
        const said = win.talk();
        // A talk belongs to the chat it was had in; one cut short by opening another chat is let go.
        if (speaker && talkedIn === String(getContext()?.chatId ?? '') && said.some(l => l.kind === 'user' || l.who === win.userName)) {
            settleActivity({ activityId: activity.id, label: `A talk (${place.name})`, partner: speaker, summary: `${userName()} and ${speaker} talked at ${place.name}.`, rewards: { grade: 'good' }, lines: said });
        }
        speaker = '';
    }
    function endTalk() {
        if (!speaker) return;
        leaveTalk(); win.onSay(null); win.resetTalk(); win.setView('hub');
    }
    function talkWith(name) {
        if (speaker === name) return;
        endTalk();
        speaker = name; talkedIn = String(getContext()?.chatId ?? '');
        win.resetTalk(); win.setView('play');
        seat(win, { name, avatar: cardOf(name)?.imageUrl || '' }, place.name);
        win.setHelp([{ title: 'Exploring', text: 'Tap the ground to walk, a person to go up to them, a blue mark to go through a door and a gold one for something to do. The arrow keys walk too.' }, { title: 'Who is where', text: 'People are somewhere else in the morning than later in the day of your story.' }]);
        const say = speak(name);
        win.onSay((t) => { say('chat', t); });
        void say('start');
        showPerson(name);
    }

    /* ---- figures */
    function figure(name, x, y, cls = '') {
        const box = el('button', `wk-exp-who ${cls}`.trim()); box.type = 'button';
        box.setAttribute('aria-label', cls ? name : `Go to ${name}`);
        if (cls) { box.tabIndex = -1; box.disabled = true; }
        const body = el('div', 'wk-exp-body');
        showPose(body, figures[name] || { name, words: name, side: 'player', style: 'fists', portrait: '', names: [name] }, 'idle', { loop: true });
        box.append(el('span', 'wk-exp-shadow'), body, el('span', 'wk-exp-tag', cls === 'is-me' ? 'You' : name));
        put(box, { x, y }); folk.append(box);
        return box;
    }
    function put(node, t) { node.style.left = percent(t.x); node.style.top = percent(t.y); node.style.zIndex = String(10 + t.y); }
    /** The name of a mark near an edge goes the other way, so it can be read. */
    const edge = (o) => `${o.x < 3 ? ' at-left' : o.x > SIDE - 4 ? ' at-right' : ''}${o.y > SIDE - 3 ? ' at-bottom' : ''}`;

    function drawPlace() {
        stage.style.setProperty('--size', String(place.size));
        ground.style.backgroundImage = place.picture ? `url("${place.picture}")` : '';
        ground.classList.toggle('is-bare', !place.picture);
        marks.replaceChildren(); folk.replaceChildren();
        for (const d of place.doors) {
            const to = set.places.find(p => p.id === d.to);
            if (!to) continue;
            const b = el('button', `wk-exp-mark is-door${edge(d)}`); b.type = 'button'; b.title = to.name; b.setAttribute('aria-label', `Go to ${to.name}`);
            b.append(el('i', 'fa-solid fa-door-open'), el('span', '', to.name)); put(b, d);
            b.addEventListener('click', (e) => { e.stopPropagation(); walk(d, () => go(to.id)); });
            marks.append(b);
        }
        for (const s of spots()) {
            if (s.x === null) continue;
            const b = el('button', `wk-exp-mark is-spot${edge(s)}`); b.type = 'button'; b.title = s.text; b.setAttribute('aria-label', s.text);
            b.append(el('i', `fa-solid ${s.found.icon || 'fa-star'}`), el('span', '', s.text)); put(b, s);
            b.addEventListener('click', (e) => { e.stopPropagation(); walk(s, () => showSpot(s)); });
            marks.append(b);
        }
        for (const p of here) {
            p.node = figure(p.name, p.x, p.y);
            p.node.addEventListener('click', (e) => { e.stopPropagation(); goTo(p); });
        }
        mine = figure(userName(), me.x, me.y, 'is-me');
        friend = null;
        if (company) { friendAt = { ...me }; friend = figure(company, me.x, me.y, 'is-friend'); friend.style.translate = '-26% 0'; }
        turn(faceLeft);
    }
    const kindOf = (id) => GENERIC_ACTIVITIES.find(a => a.id === id)?.kind || '';
    function spots() {
        const listed = [...activePreset().activities, ...(window.WorldkitActivities?.list?.() || [])];
        const from = place.spots.length ? place.spots : guessSpots(place.name);
        return from.map(s => { const found = spotActivity(s, listed, kindOf); return found ? { ...s, found, text: s.label || found.label } : null; }).filter(Boolean);
    }
    function turn(left) { faceLeft = left; for (const f of [mine, friend]) f?.classList.toggle('is-left', left); }

    /* ---- walking */
    function halt() { clearTimeout(timer); timer = 0; way = []; then = null; mine?.classList.remove('is-walking'); friend?.classList.remove('is-walking'); }
    function walk(to, done = null) {
        halt(); beside = null;
        endTalk(); showPlace();
        way = walkWay(place, me, to); then = done;
        places.hidden = true;
        if (!way.length) { finish(); return; }
        mine.classList.add('is-walking'); friend?.classList.add('is-walking');
        step();
    }
    function step() {
        if (!alive()) return;
        const t = way.shift();
        if (!t) { finish(); return; }
        if (t.x !== me.x) turn(t.x < me.x);
        if (friend) { friendAt = { ...me }; put(friend, friendAt); friend.style.translate = ''; }
        me = t; put(mine, me);
        timer = setTimeout(step, calm() ? 40 : STEP);
    }
    function finish() {
        const done = then; halt();
        const door = !done && place.doors.find(d => d.x === me.x && d.y === me.y && set.places.some(p => p.id === d.to));
        if (door) { go(door.to); return; }
        if (done) { done(); return; }
        near();
    }
    /** What is within reach when standing still: somebody, or something to do. */
    function near() {
        const close = (o) => o.x !== null && Math.hypot(o.x - me.x, o.y - me.y) <= 1.8;
        const p = here.find(close);
        if (p) { meet(p); return; }
        const s = spots().find(close);
        if (s) showSpot(s); else showPlace();
    }
    function goTo(p) {
        if (beside === p.name) { showPerson(p.name); return; }
        // Beside them, on the side the player comes from.
        const left = me.x <= p.x;
        const next = [[left ? -2 : 2, 0], [left ? 2 : -2, 0], [left ? -1 : 1, 0], [0, 2], [0, 1], [left ? 1 : -1, 0]].map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy })).find(t => isFree(place, t.x, t.y));
        walk(next || nearestFree(place, p.x, p.y, [p]), () => meet(p));
    }
    function meet(p) {
        beside = p.name;
        turn(p.x < me.x); p.node.classList.toggle('is-left', me.x < p.x);
        showPerson(p.name);
    }

    /* ---- the card under the map */
    function say(title, sub, buttons) {
        const row = el('div', 'snpc-act-row');
        row.append(...buttons);
        card.replaceChildren(el('strong', '', title), ...(sub ? [el('small', '', sub)] : []), row);
        card.hidden = false;
    }
    function doing(a, partner) {
        if (!partner && !a.solo) {
            say(a.label, here.length ? 'Who with?' : 'This is for two. Bring somebody along, or find somebody first.', [...here.map(p => button(p.name, '', () => doing(a, p.name))), button('Not now', 'is-quiet', showPlace)]);
            return;
        }
        const back = where(); halt(); endTalk(); ctx.openActivity(a, partner, back);
    }
    const where = () => ({ set: set.id, place: place.id, x: me.x, y: me.y, with: company });
    function showPlace() {
        const loose = spots().filter(s => s.x === null);
        const bits = here.length ? `Here now: ${here.map(p => p.name).join(', ')}.` : 'Nobody else is here right now.';
        say(place.name, bits, [...loose.map(s => button(s.text, '', () => doing(s.found, company), s.found.icon)), ...(company ? [button(`Part ways with ${company}`, 'is-quiet', () => { const was = company; company = ''; here.push({ name: was, ...nearestFree(place, me.x + 2, me.y, [me, ...here]) }); drawPlace(); showPlace(); })] : [])]);
    }
    function showSpot(s) { say(s.text, s.found.blurb || '', [button(company ? `${s.found.label} with ${company}` : s.found.label, '', () => doing(s.found, company), s.found.icon), button('Not now', 'is-quiet', showPlace)]); }
    function showPerson(name) {
        const has = (kind) => activePreset().activities.find(a => a.kind === kind && !a.off && !a.soon && !a.unsupported);
        const offers = [['tea', 'Tea'], ['meal', 'Eat together'], ['rhythm', 'Spar']].map(([kind, label]) => { const a = has(kind); return a ? button(label, '', () => doing(a, name), a.icon) : null; }).filter(Boolean);
        say(name, speaker === name ? 'Say something in the chat.' : `${name} is here.`, [
            ...(speaker === name ? [] : [button('Talk', '', () => talkWith(name), 'fa-comment')]), ...offers,
            button('Come along', 'is-quiet', () => {
                endTalk();
                const was = company; company = name;
                here = here.filter(p => p.name !== name);
                if (was) here.push({ name: was, ...nearestFree(place, me.x + 2, me.y, [me, ...here]) });
                beside = null; drawPlace(); showPlace();
            }, 'fa-user-plus'),
            ...(speaker === name ? [button('Goodbye', 'is-quiet', () => { endTalk(); beside = null; showPlace(); })] : []),
        ]);
    }
    function drawPlaces() {
        const where = whoIsWhere(set, welcome(set, people).filter(n => n !== company), timeOf());
        places.replaceChildren(...set.places.map((p) => {
            const b = el('button', `wk-exp-place${p.id === place.id ? ' is-here' : ''}`); b.type = 'button';
            const pic = el('span', 'wk-exp-thumb'); if (p.picture) pic.style.backgroundImage = `url("${p.picture}")`;
            b.append(pic, el('strong', '', p.name), el('small', '', where[p.id].join(', ')));
            b.addEventListener('click', () => { places.hidden = true; if (p.id !== place.id) go(p.id); });
            return b;
        }));
        places.scrollIntoView?.({ block: 'nearest' });
    }

    function go(id, spot = null) {
        const was = place?.id || '';
        halt(); endTalk(); beside = null;
        place = set.places.find(p => p.id === id) || set.places[0];
        const entry = entryOf(place, was);
        me = spot && isFree(place, spot.x, spot.y) ? { x: spot.x, y: spot.y } : entry;
        const seed = timeOf();
        here = standing(place, whoIsWhere(set, welcome(set, people).filter(n => n !== company), seed)[place.id], seed, entryOf(place));
        places.hidden = true;
        banner.textContent = place.name; banner.classList.remove('is-shown'); void banner.offsetWidth; banner.classList.add('is-shown');
        stage.setAttribute('aria-label', `${place.name}. The arrow keys walk; Enter does what is near.`);
        drawPlace(); showPlace(); win.setTitle(place.name, activity.icon);
        ctx.onPlace?.(where());
    }

    stage.addEventListener('click', (e) => {
        const r = stage.getBoundingClientRect();
        if (!r.width) return;
        const clamp = (v) => Math.max(0, Math.min(SIDE - 1, Math.floor(v * SIDE)));
        walk({ x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) });
    });
    stage.addEventListener('keydown', (e) => {
        if (typing(e.target)) return;
        if (e.code === 'Enter' && e.target === stage) { e.preventDefault(); if (!way.length) { near(); card.querySelector('button')?.focus(); } return; }
        const d = KEYS[e.code];
        if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (held && timer) { held = e.code; return; }
        held = e.code; stride();
    });
    const release = (e) => { if (!e?.code || e.code === held) held = ''; };
    stage.addEventListener('keyup', release); stage.addEventListener('blur', () => release());
    /** One tile for a press, and on for as long as the key is held. */
    function stride() {
        const d = KEYS[held];
        if (!d || !alive()) return;
        const t = { x: me.x + d[0], y: me.y + d[1] };
        if (!isFree(place, t.x, t.y)) { if (d[0]) turn(d[0] < 0); near(); return; }
        const from = place.id;
        walk(t, () => { const door = place.doors.find(q => q.x === me.x && q.y === me.y && set.places.some(p => p.id === q.to)); if (door) { held = ''; go(door.to); } else if (held && place.id === from) stride(); else near(); });
    }

    ctx.onStop?.(() => { halt(); endTalk(); });
    go(set.places.some(p => p.id === ctx.from?.place) ? ctx.from.place : set.places[0].id, ctx.from);
    stage.focus({ preventScroll: true });
}
