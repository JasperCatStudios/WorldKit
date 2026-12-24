import { withAction } from '../../../src/action-button.js';
import { sharp, soft } from '../../../src/sharpness.js';
import {
    CASTS, LEVELS, WIDE, MAX_LINE, rod, line, classOf, avgKg, tired, newPond, castInto, stepPond, tapPond, replaceShadow, reelIn, newFight, stepFight, castText,
} from '../../../src/activity-tension-core.js';

/**
 * The screen of Tension Fishing (fork): the water, the buttons and the keys. It plays the five casts and says what happens; the talk,
 * the sounds, the pay and the result card are fishing-ui.js's. Everything is drawn here, so it needs no pictures.
 * stop() takes everything off the page again.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text !== undefined) n.textContent = text; return n; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const KEYS = { Space: 'reel', KeyW: 'reel', ArrowUp: 'reel', KeyJ: 'reel', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;
const FONT = 'system-ui, sans-serif';
const GOLD = '#ffd65a';
/** The colours of the water: near, far, and the light on it. */
const WATER = { fe: ['#2f7486', '#0e3444', '#cfeaf2'], bleach: ['#24505f', '#0b1c2c', '#ffd9a0'], bc: ['#2c7a6c', '#0c3436', '#d6ffe9'], aot: ['#4d7a70', '#1b3b40', '#e9f2d8'], any: ['#2b6f84', '#0d3040', '#d5eef5'] };
const FISH = { small: '#8fb3b8', medium: '#a9b97a', large: '#d19a55', legend: '#ffe08a' };

/**
 * @param {{ waters: object[], rodId: string, lineId: string, world?: string, difficulty?: string, assist?: boolean, touch?: number, calm?: boolean, corner?: HTMLElement|null,
 *           rng?: () => number, isOpen?: () => boolean, onEvent?: (e: object) => void, onOver?: (results: object[]) => void }} o touch: how well the player handles things, 0 to 1
 */
export function createFishingStage({ waters, rodId, lineId, world = 'any', difficulty = 'normal', assist = false, touch = 0, calm = false, corner = null, rng = Math.random, isOpen = () => true, onEvent = () => {}, onOver = () => {} }) {
    const box = el('div', 'snpc-fishing-box');
    const root = el('div', 'snpc-fly snpc-fishing');
    root.tabIndex = 0;
    root.setAttribute('role', 'application');
    root.dataset.action = 'Space';
    root.setAttribute('aria-label', withAction('Fishing: hold Space to cast and to reel, tap it to strike, pull the rod with the left and right arrow keys.'));
    const canvas = el('canvas', 'snpc-fly-view'); canvas.setAttribute('aria-hidden', 'true');
    const count = el('div', 'snpc-fly-count'); const points = el('div', 'snpc-fly-points');
    const says = el('div', 'snpc-fishing-says'); says.setAttribute('aria-live', 'polite');
    root.append(canvas, count, points, says, ...(corner ? [corner] : []));
    const pads = el('div', 'snpc-pads');
    const leftPad = el('button', 'snpc-pad', '◀'); leftPad.setAttribute('aria-label', 'Pull the rod left');
    const reelPad = el('button', 'snpc-pad is-main', 'Hold to cast');
    const rightPad = el('button', 'snpc-pad', '▶'); rightPad.setAttribute('aria-label', 'Pull the rod right');
    for (const b of [leftPad, reelPad, rightPad]) b.type = 'button';
    pads.append(leftPad, reelPad, rightPad);
    box.append(root, pads);
    const cx = canvas.getContext?.('2d');

    const level = LEVELS[difficulty] || LEVELS.normal;
    const water = WATER[world] || WATER.any;
    const r = {
        rod: rod(rodId), line: line(lineId), pond: newPond(waters, rng), phase: 'aim', aimX: 0, charging: false, chargeMs: 0, power: 0.4, fly: null, results: [], score: 0,
        fight: null, hooked: null, said: null, rings: [], wasReel: false, downAt: 0, showUntil: 0, bend: 0, creakAt: 0, hintAt: 0, clock: 0, last: null,
    };
    const tell = (type, more = {}) => onEvent({ type, ...more });
    const phase = (name) => { r.phase = name; tell('phase', { phase: name }); };
    const say = (text, color = '#fff', ms = 1600) => { if (says.textContent !== text) says.textContent = text; says.style.color = color; r.said = r.clock + ms; };

    /* ---- the controls: the keys, the buttons and the picture all feed one state ---- */
    const held = { keys: new Set(), pads: new Set(), grip: null, steer: 0 };
    const reeling = () => held.keys.has('reel') || held.pads.has('reel') || Boolean(held.grip);
    const side = (name, sign) => held.keys.has(name) || held.pads.has(name) || Math.sign(held.steer) === sign;
    const steer = () => (side('right', 1) ? 1 : 0) - (side('left', -1) ? 1 : 0);
    const letGo = () => { held.keys.clear(); held.pads.clear(); held.grip = null; held.steer = 0; for (const b of [leftPad, reelPad, rightPad]) b.classList.remove('is-down'); };
    for (const [b, name] of [[leftPad, 'left'], [reelPad, 'reel'], [rightPad, 'right']]) {
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); held.pads.add(name); b.classList.add('is-down'); try { b.setPointerCapture(e.pointerId); } catch { /* fine */ } });
        const off = () => { held.pads.delete(name); b.classList.remove('is-down'); };
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off);
        b.addEventListener('contextmenu', e => e.preventDefault());
    }
    root.addEventListener('pointerdown', (e) => {
        if (e.button > 0 || held.grip) return;
        e.preventDefault(); root.focus({ preventScroll: true });
        try { root.setPointerCapture(e.pointerId); } catch { /* fine */ }
        const at = root.getBoundingClientRect();
        held.grip = { id: e.pointerId, x: e.clientX }; held.steer = 0;
        if (r.phase === 'aim') r.aimX = clamp(((e.clientX - at.left) / at.width - 0.5) * 2.1, -0.95, 0.95);
    });
    root.addEventListener('pointermove', (e) => { if (held.grip?.id !== e.pointerId || r.phase === 'aim') return; const dx = e.clientX - held.grip.x; held.steer = dx < -22 ? -1 : dx > 22 ? 1 : 0; });
    const off = (e) => { if (held.grip?.id === e.pointerId) { held.grip = null; held.steer = 0; } };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(ev, off);
    root.addEventListener('contextmenu', e => e.preventDefault());
    const onKey = (e) => {
        if (!box.isConnected) { stop(); return; }
        const k = KEYS[e.code];
        if (!k || !isOpen() || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
        // Space on another button of the window presses that button.
        if (e.code === 'Space' && e.target?.closest?.('button') && !box.contains(e.target)) return;
        e.preventDefault();
        held.keys.add(k);
    };
    const onKeyUp = (e) => { const k = KEYS[e.code]; if (k) held.keys.delete(k); };
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp); window.addEventListener('blur', letGo);

    /* ---- the five casts ---- */
    function press() {
        r.downAt = r.clock;
        if (r.phase === 'aim') { r.charging = true; r.chargeMs = 0; return; }
        if (r.phase !== 'wait') return;
        const did = tapPond(r.pond, rng);
        if (did.what === 'hooked') { hook(did.shadow); return; }
        if (did.what === 'spooked') say('Too soon. That was only a nibble.', '#ffb27a');
        else if (did.what === 'scared') say('Too much splashing. They scattered.', '#ffb27a');
        else if (did.what === 'twitch') r.rings.push({ x: r.pond.lure.x, y: r.pond.lure.y, born: r.clock });
        if (did.what) tell(did.what);
    }
    function release() {
        if (r.phase !== 'aim' || !r.charging) return;
        r.charging = false;
        r.fly = { x: r.aimX * WIDE, y: 5 + r.power * 38, t0: r.clock };
        phase('fly'); tell('cast');
    }
    function hook(shadow) {
        r.hooked = shadow;
        r.fight = newFight({ fish: shadow.fish, kg: shadow.kg, rod: r.rod, line: r.line, dist: r.pond.lure.y, x: r.pond.lure.x / WIDE, assist, level, touch, rng });
        r.pond.lure = null;
        const legend = shadow.fish.cls === 'legend';
        say(legend ? `${shadow.fish.name}! Hold on!` : 'Hooked!', legend ? GOLD : '#fff', 1400);
        phase('fight'); tell('hooked', { fish: shadow.fish });
    }
    function endCast(res) {
        r.results.push(res); r.last = res;
        if (res.caught) { r.score += res.pts; say(`${castText(res)} · +${res.pts.toLocaleString('en')}`, res.fish.cls === 'legend' ? GOLD : '#9ff0b0', 2400); }
        else say({ snapped: 'The line snapped.', thrown: 'Too much slack. It threw the hook.', ranout: 'It took all your line.', empty: 'You reel the line in empty.' }[res.end] || 'It got away.', res.end === 'empty' ? '#ddd' : '#ff9d9d', 2000);
        if (r.hooked) replaceShadow(r.pond, r.hooked, rng); else reelIn(r.pond);
        r.hooked = null; r.fight = null;
        r.showUntil = r.clock + (res.caught && res.fish.cls === 'legend' ? 2800 : 1900);
        phase('show'); tell(res.caught ? 'caught' : res.end === 'empty' ? 'empty' : 'lost', { result: res, n: r.results.length });
    }
    function step(dt) {
        r.clock += dt;
        const reel = reeling(); const pull = steer();
        if (reel && !r.wasReel) press();
        if (!reel && r.wasReel) release();
        r.wasReel = reel;
        r.bend += (pull - r.bend) * Math.min(1, dt / 120);
        if (r.phase === 'aim') {
            r.aimX = clamp(r.aimX + pull * 1.1 * dt / 1000, -0.95, 0.95);
            if (r.charging) { r.chargeMs += dt; const t = (r.chargeMs / 1300) % 2; r.power = t < 1 ? t : 2 - t; }
        } else if (r.phase === 'fly') {
            if (r.clock - r.fly.t0 >= 550) {
                castInto(r.pond, r.fly.x, r.fly.y, rng);
                r.rings.push({ x: r.fly.x, y: r.fly.y, born: r.clock, big: true });
                r.hintAt = r.clock + 16000;
                phase('wait'); tell('splash');
            }
        } else if (r.phase === 'wait') {
            for (const e of stepPond(r.pond, dt, r.line, rng, assist, level)) {
                if (e === 'bite') say('Strike!', GOLD, 900); else if (e === 'missed') say('It took the bait and swam off.', '#ffb27a');
                tell(e);
            }
            if (reel && r.clock - r.downAt > 700) endCast({ end: 'empty', caught: false, pts: 0 });
            else if (r.clock > r.hintAt) { say('Nothing yet. Tap to twitch the lure, or hold to reel in and cast somewhere else.', '#ddd', 3200); r.hintAt = r.clock + 20000; }
        } else if (r.phase === 'fight') {
            const f = r.fight; const before = f.mode;
            const end = stepFight(f, dt, { reel, steer: pull }, rng);
            if (f.mode === 'warn' && before !== 'warn') tell('warn');
            if (f.tension > 0.88 && r.clock > r.creakAt) { r.creakAt = r.clock + 700; tell('creak'); }
            tell('reel', { on: reel && !end });
            if (end) { endCast(f.result); return; }
            if (f.slackMs > 700 && f.tension < 0.1) say('Slack! Reel a little.', '#d8dde0', 300);
            else if (f.tension >= 1) say('Too tight! Let go!', '#ff9d9d', 300);
            else if (f.dist > 58) say('It is taking all your line!', '#ff9d9d', 300);
        } else if (r.phase === 'show' && r.clock >= r.showUntil) {
            if (r.results.length >= CASTS) { stop(); onOver(r.results); return; }
            r.last = null; phase('aim');
        }
    }

    /* ---- the picture ---- */
    let w = 0; let h = 0;
    function fit() {
        const k = sharp(); const cw = root.clientWidth || 600; const ch = root.clientHeight || 360;
        if (cw === w && ch === h && canvas.width === Math.round(w * k)) return;
        w = cw; h = ch; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); cx.setTransform(k, 0, 0, k, 0, 0);
    }
    const geo = () => { const dock = h - 16; const top = 62; return { dock, top, y: m => dock - (m / 46) * (dock - top), x: m => w / 2 + (m / WIDE) * (w / 2 - 34), s: clamp(Math.min(w, h) / 520, 0.75, 1.3) }; };
    const tip = (g) => ({ x: w / 2 + r.bend * 46 * g.s, y: g.dock - 26 * g.s });
    const ring = (x, y, rx, a, wide = 2) => { cx.strokeStyle = `rgba(255,255,255,${a})`; cx.lineWidth = wide; cx.beginPath(); cx.ellipse(x, y, rx, rx * 0.45, 0, 0, Math.PI * 2); cx.stroke(); };
    const write = (text, x, y, size, color, weight = 600, align = 'center') => { cx.font = `${weight} ${Math.round(size)}px ${FONT}`; cx.textAlign = align; cx.fillStyle = color; cx.fillText(text, x, y); };
    const now = () => (calm ? 0 : r.clock);
    function drawWater(g) {
        const sky = cx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, water[1]); sky.addColorStop(1, water[0]);
        cx.fillStyle = sky; cx.fillRect(0, 0, w, h);
        // The far bank, reeds at the sides, and light on the ripples.
        cx.fillStyle = '#0a1a14b0'; cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(w, 0); cx.lineTo(w, 16);
        for (let i = 12; i >= 0; i--) cx.lineTo((i / 12) * w, 12 + 9 * Math.sin(i * 2.3) + 5 * Math.sin(i * 5.1));
        cx.fill();
        cx.strokeStyle = water[2]; cx.lineWidth = 1.5;
        for (let i = 0; i < 26; i++) {
            const y = 34 + ((i * 53) % Math.max(1, h - 60)) + Math.sin(now() / 1400 + i) * 5; const x = (i * 97 + 13 * Math.sin(now() / 2600 + i)) % w; const long = 18 + (i % 4) * 9;
            cx.globalAlpha = 0.07 + 0.05 * (i % 3); cx.beginPath(); cx.moveTo(x, y); cx.quadraticCurveTo(x + long / 2, y - 4, x + long, y); cx.stroke();
        }
        cx.globalAlpha = 1; cx.lineCap = 'round';
        for (let i = 0; i < 14; i++) {
            const left = i % 2 === 0; const x = left ? 4 + (i * 7) % 26 : w - 4 - (i * 7) % 26; const tall = 26 + (i * 11) % 24; const sway = Math.sin(now() / 900 + i) * 3;
            cx.strokeStyle = i % 3 ? '#3f6b3a' : '#5b8446'; cx.lineWidth = 2.4; cx.beginPath(); cx.moveTo(x, h); cx.quadraticCurveTo(x, h - tall / 2, x + sway, h - tall); cx.stroke();
        }
        cx.lineCap = 'butt'; cx.textBaseline = 'middle';
        for (const m of [10, 20, 30, 40]) {
            const y = g.y(m); cx.strokeStyle = '#ffffff20'; cx.lineWidth = 1; cx.setLineDash([4, 8]); cx.beginPath(); cx.moveTo(0, y); cx.lineTo(w, y); cx.stroke(); cx.setLineDash([]);
            write(`${m} m`, 6, y - 7, 11, '#ffffff80', 400, 'left');
        }
    }
    function drawJetty(g) {
        cx.fillStyle = '#0004'; cx.fillRect(w / 2 - 38, g.dock - 2, 76, 30);
        cx.fillStyle = '#6b5138'; cx.fillRect(w / 2 - 34, g.dock - 6, 68, 30);
        cx.strokeStyle = '#3c2c1e'; cx.lineWidth = 2;
        for (let i = 1; i < 4; i++) { cx.beginPath(); cx.moveTo(w / 2 - 34 + i * 17, g.dock - 6); cx.lineTo(w / 2 - 34 + i * 17, h); cx.stroke(); }
        const t = tip(g); const y = g.dock + 2;
        cx.strokeStyle = '#d8b27a'; cx.lineWidth = 3 * g.s; cx.lineCap = 'round';
        cx.beginPath(); cx.moveTo(w / 2, y); cx.quadraticCurveTo(w / 2 + r.bend * 10, y - 16 * g.s, t.x, t.y); cx.stroke(); cx.lineCap = 'butt';
        // Whoever holds the rod, seen from above: shoulders and a hood.
        cx.fillStyle = '#2b3a4c'; cx.beginPath(); cx.ellipse(w / 2, y + 8, 13 * g.s, 8 * g.s, 0, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = '#4a6179'; cx.beginPath(); cx.arc(w / 2, y + 6, 7 * g.s, 0, Math.PI * 2); cx.fill();
    }
    function drawFish(x, y, angle, long, alpha, { glow = false, color = '#04121a' } = {}) {
        cx.save(); cx.translate(x, y); cx.rotate(angle); cx.globalAlpha = alpha; cx.fillStyle = color;
        if (glow) { cx.shadowColor = '#ffe69a'; cx.shadowBlur = soft(18); }
        cx.beginPath(); cx.ellipse(0, 0, long * 0.38, long * 0.15, 0, 0, Math.PI * 2); cx.fill();
        cx.beginPath(); cx.moveTo(-long * 0.3, 0); cx.lineTo(-long * 0.52, -long * 0.15); cx.lineTo(-long * 0.45, 0); cx.lineTo(-long * 0.52, long * 0.15); cx.closePath(); cx.fill();
        cx.beginPath(); cx.moveTo(long * 0.08, -long * 0.12); cx.lineTo(-long * 0.1, -long * 0.24); cx.lineTo(-long * 0.12, -long * 0.1); cx.closePath(); cx.fill();
        cx.restore();
    }
    const longOf = (fish, kg, g) => 46 * classOf(fish).size * (0.85 + 0.3 * clamp(kg / avgKg(fish), 0.5, 1.6)) * g.s;
    const lineTo = (a, b, color, sag, wide = 1.5) => { cx.strokeStyle = color; cx.lineWidth = wide; cx.beginPath(); cx.moveTo(a.x, a.y); cx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y); cx.stroke(); };
    function drawFloat(x, y, dip, g) {
        const s = 10 * g.s; const sink = Math.min(1, dip); const big = s * (1 - 0.5 * sink);
        cx.fillStyle = '#f4efe6'; cx.beginPath(); cx.arc(x, y + sink * 4, big, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = '#e04040'; cx.beginPath(); cx.arc(x, y + sink * 4, big, Math.PI, 0); cx.fill();
        if (dip > 0.05) ring(x, y + 4, s * (1.4 + ((r.clock / 300) % 1) * 1.2), 0.5 * Math.min(1, dip));
        if (dip >= 1) write('!', x, y - 22 * g.s, 28 * g.s, GOLD, 800);
    }
    const heat = (t) => (t < 0.1 ? '#9aa3a8' : t < 0.3 ? '#e9f2f4' : t < 0.85 ? '#5fe08a' : t < 1 ? '#ffae42' : '#ff4d4d');
    function drawGauge(g, f) {
        const x = w - 30; const top = g.top + 4; const low = h - 64; const tall = low - top; const at = v => low - Math.min(1.15, v) / 1.15 * tall;
        const zone = (a, b, color) => { cx.fillStyle = color; cx.fillRect(x, at(b), 16, at(a) - at(b)); };
        const blink = (ms) => Math.floor(r.clock / ms) % 2;
        cx.fillStyle = '#000a'; cx.fillRect(x - 5, top - 5, 26, tall + 10);
        zone(0, 0.1, f.slackMs > 500 && blink(200) ? '#d8dde0' : '#5b6266'); zone(0.1, 0.3, '#8fa2a8'); zone(0.3, 0.85, '#2f9e5a'); zone(0.85, 1, '#c77a1c'); zone(1, 1.15, f.redMs > 0 && blink(90) ? '#ff8080' : '#b52a2a');
        const y = at(f.tension);
        cx.fillStyle = '#fff'; cx.beginPath(); cx.moveTo(x - 9, y); cx.lineTo(x - 2, y - 6); cx.lineTo(x - 2, y + 6); cx.closePath(); cx.fill(); cx.fillRect(x - 2, y - 1.5, 20, 3);
        cx.save(); cx.translate(x - 15, (top + low) / 2); cx.rotate(-Math.PI / 2); write('TENSION', 0, 0, 11, '#ffffffc0'); cx.restore();
        write(`${Math.round(f.dist)} m`, w - 8, low + 22, 13, f.dist > 55 ? '#ff9d9d' : '#fff', 600, 'right'); write(`of ${MAX_LINE}`, w - 8, low + 37, 11, '#ffffffa0', 400, 'right');
    }
    function drawFight(g) {
        const f = r.fight; const t = tip(g); const x = g.x(f.x * WIDE * 0.92); const y = g.y(f.dist); const weary = tired(f);
        lineTo(t, { x, y }, heat(f.tension), f.tension < 0.3 ? (0.3 - f.tension) * 120 * g.s : 0, f.tension > 0.85 ? 2.6 : 1.8);
        const off = f.mode === 'run' || f.mode === 'lunge' ? 0.35 : f.mode === 'swim' ? 0.9 : 0;
        const angle = off && f.dir ? (f.dir > 0 ? -off : -Math.PI + off) : -Math.PI / 2;
        drawFish(x, y, angle + Math.sin(r.clock / (weary ? 400 : 110)) * (weary ? 0.1 : 0.25), longOf(f.fish, f.kg, g), 0.9, { glow: f.fish.cls === 'legend' });
        if (f.mode === 'run' || f.mode === 'lunge') for (let i = 0; i < 3; i++) { const a = r.clock / 90 + i * 2; cx.strokeStyle = '#ffffff90'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x + Math.cos(a) * 14, y + Math.sin(a) * 6, 4 + i, 0, Math.PI); cx.stroke(); }
        if (f.mode === 'warn' && Math.floor(r.clock / 120) % 2) write('!', x, y - 26 * g.s, 32 * g.s, '#ff6a6a', 900);
        if (weary) write('tired', x, y - 20 * g.s, 13, '#9ff0b0', 700);
        const run = f.mode === 'run' || f.mode === 'lunge' || f.mode === 'swim' ? f.dir : 0;
        if (run && !weary) {
            const ax = run > 0 ? 40 : w - 78; const ay = h * 0.52; cx.globalAlpha = f.counter ? 0.95 : 0.55 + 0.4 * Math.abs(Math.sin(r.clock / 180));
            write(run > 0 ? '◀' : '▶', ax, ay, 36 * g.s, f.counter ? '#5fe08a' : '#fff', 800); write('pull', ax, ay + 20, 12, f.counter ? '#5fe08a' : '#fff'); cx.globalAlpha = 1;
        }
        const bw = Math.min(260, w * 0.5); const bx = (w - bw) / 2; const by = g.top - 6;
        cx.fillStyle = '#000a'; cx.fillRect(bx - 6, by - 17, bw + 12, 29);
        cx.font = `600 12px ${FONT}`; cx.textAlign = 'left'; cx.fillStyle = '#fff'; cx.fillText(`${f.fish.name}, about ${Math.max(0.1, f.kg >= 1 ? Math.round(f.kg) : Math.round(f.kg * 10) / 10)} kg`, bx, by - 7, bw);
        cx.fillStyle = '#ffffff22'; cx.fillRect(bx, by, bw, 7); cx.fillStyle = weary ? '#9ff0b0' : '#e8b04a'; cx.fillRect(bx, by, bw * f.stamina, 7);
        drawGauge(g, f);
    }
    function drawAim(g) {
        const t = tip(g); const dist = 5 + r.power * 38; const x = g.x(r.aimX * WIDE); const y = g.y(dist);
        cx.strokeStyle = r.charging ? '#ffffffd0' : '#ffffff70'; cx.setLineDash([6, 6]); cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(t.x, t.y); cx.lineTo(x, y); cx.stroke(); cx.setLineDash([]);
        cx.strokeStyle = GOLD; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(x, y, 16 * g.s, 7 * g.s, 0, 0, Math.PI * 2); cx.stroke();
        const tall = Math.min(170, h * 0.4); const bx = w - 26; const by = h - 26 - tall;
        cx.fillStyle = '#000a'; cx.fillRect(bx - 4, by - 4, 20, tall + 8); cx.fillStyle = '#ffffff22'; cx.fillRect(bx, by, 12, tall);
        cx.fillStyle = GOLD; cx.fillRect(bx, by + tall * (1 - r.power), 12, tall * r.power); write(`${Math.round(dist)} m`, bx - 8, by + tall * (1 - r.power), 13, '#fff', 600, 'right');
    }
    function drawCatch() {
        const res = r.last; if (!res?.caught) return;
        const long = Math.min(w * 0.5, 120 + 60 * classOf(res.fish).size); const y = h * 0.42; const wob = calm ? 0 : Math.sin(r.clock / 90) * 0.06;
        cx.fillStyle = '#0009'; cx.beginPath(); cx.ellipse(w / 2, y, long * 0.72, long * 0.38, 0, 0, Math.PI * 2); cx.fill();
        drawFish(w / 2, y, wob, long, 1, { color: FISH[res.fish.cls], glow: res.fish.cls === 'legend' });
        cx.fillStyle = '#ffffff55'; cx.beginPath(); cx.ellipse(w / 2 + long * 0.03, y + long * 0.05, long * 0.26, long * 0.05, wob, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = '#10181c'; cx.beginPath(); cx.arc(w / 2 + long * 0.27, y - long * 0.03, Math.max(2.5, long * 0.02), 0, Math.PI * 2); cx.fill();
    }
    function draw() {
        if (!cx) return;
        fit();
        const g = geo(); const t = tip(g);
        cx.clearRect(0, 0, w, h);
        drawWater(g);
        for (const s of r.pond.shadows) if (s !== r.hooked) drawFish(g.x(s.x), g.y(s.y), -s.heading + Math.sin(r.clock / 260 + s.x) * 0.12, longOf(s.fish, s.kg, g), r.phase === 'fight' ? 0.18 : 0.5, { glow: s.fish.cls === 'legend' && r.phase !== 'fight' });
        r.rings = r.rings.filter(e => r.clock - e.born < 900);
        for (const e of r.rings) { const a = (r.clock - e.born) / 900; ring(g.x(e.x), g.y(e.y), (e.big ? 26 : 14) * g.s * (0.4 + a), 0.6 * (1 - a)); }
        drawJetty(g);
        if (r.phase === 'aim') drawAim(g);
        else if (r.phase === 'fly') {
            const k = Math.min(1, (r.clock - r.fly.t0) / 550); const x = t.x + (g.x(r.fly.x) - t.x) * k; const y = t.y + (g.y(r.fly.y) - t.y) * k - Math.sin(Math.PI * k) * 60 * g.s;
            lineTo(t, { x, y }, '#ffffff99', 0, 1); drawFloat(x, y, 0, g);
        } else if (r.phase === 'wait' && r.pond.lure) { const l = r.pond.lure; const x = g.x(l.x); const y = g.y(l.y); lineTo(t, { x, y }, '#ffffffa0', 10 * g.s, 1); drawFloat(x, y, l.dip, g); }
        else if (r.phase === 'fight') drawFight(g);
        else if (r.phase === 'show') drawCatch();
    }
    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    function words() {
        put(count, `Cast ${Math.min(CASTS, r.results.length + (r.phase === 'show' ? 0 : 1))} of ${CASTS}`);
        put(points, `${r.score.toLocaleString('en')} points`);
        put(reelPad, r.phase === 'aim' ? (r.charging ? 'Let go to cast' : 'Hold to cast') : r.phase === 'wait' ? 'Tap to strike' : r.phase === 'fight' ? 'Hold to reel' : '…');
        if (r.said && r.clock > r.said) { r.said = null; says.textContent = ''; }
    }

    let raf = 0; let last = 0; let done = false;
    function frame(at) {
        if (done) return;
        if (!box.isConnected) { if (last) { stop(); return; } }
        const dt = last ? Math.min(50, at - last) : 0;
        last = at;
        if (isOpen() && !document.hidden) { step(dt); if (done) return; draw(); words(); } else letGo();
        raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    function stop() {
        if (done) return;
        done = true; cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', letGo);
    }
    return { el: box, focus: () => root.focus({ preventScroll: true }), state: r, step, stop };
}
