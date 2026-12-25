import { WASD } from '../../../src/action-button.js';
import { soft } from '../../../src/sharpness.js';
import { step, nextGoal, spotOf, hookFor, titanPhase, titanHand, TITAN, ROWS, PW, PH, HEARTS, RITE, SOLID, LEDGE, SPIKE, BLOCK } from '../../../src/activity-quest-core.js';
import { createShell, createSparks, hearts, cover, clamp, FONT } from './arcade-shell.js';

/** Quest Run on the screen (fork): everything is drawn from the rules with plain shapes, so it needs no art; a painting may lie behind it. */
const DONE = { rescue: 'Follow me!', souls: 'At peace', relic: 'Keystone!', relay: 'Orders delivered' };
const LOST = { rescue: 'Too late…', souls: 'A Hollow!', relay: 'Too late…' };
export function createQuestStage({ game: q, calm = false, face = null, art = null, isOpen, onEvent, onOver }) {
    const sparks = createSparks(calm); const S = q.skin; let camX = 0; let set = false; let seen = 0; let shake = 0; let ended = 0; let legs = 0;
    const pads = [['left', '◀'], ['right', '▶'], ['act', S.act], ['jump', 'Jump', 'is-main']];
    const shell = createShell({
        className: 'snpc-quest', label: `${S.title}: ${S.job}`, pads, face, isOpen, update, draw, action: 'KeyJ', steer: `${WASD} Space`,
        keys: { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', KeyJ: 'act', KeyX: 'act', KeyE: 'act', ShiftLeft: 'act', ShiftRight: 'act' },
    });
    function update(dt) {
        if (ended) { if (shell.time > ended) { shell.stop(); onOver(); } return; }
        const has = (n) => shell.held.has(n);
        const events = step(q, { x: (has('right') ? 1 : 0) - (has('left') ? 1 : 0), jump: has('jump'), act: has('act') }, dt);
        legs += Math.abs(q.p.vx) * dt; shake = Math.max(0, shake - dt * 3);
        for (const e of events) {
            const say = (text, color, ring = 0) => sparks.add(e.x ?? q.p.x + 0.35, (e.y ?? q.p.y) - 0.7, text, color, shell.time, ring);
            if (e.type === 'hurt') { shake = 1; say(`Hit by ${e.why}`, '#ffd0c4', 34); } else if (e.type === 'mark') say(e.again ? 'Found again' : DONE[q.kind], '#b9ffd0', 44); else if (e.type === 'lost') say(LOST[q.kind], '#ffb0a0', 40);
            else if (e.type === 'thing') say('+50', '#ffe680'); else if (e.type === 'slay') say(e.big ? '+300' : '+100', '#fff', e.big ? 60 : 30); else if (e.type === 'smash') say('', '#fff', 30); else if (e.type === 'gas') say('Gas', '#bfffd8', 26); else if (e.type === 'flag') say('You start again here', '#ffe680');
            else if (e.type === 'relic') { shake = 1; say('The relic! Now run!', '#ffe680', 60); } else if (e.type === 'open') say('The treasure room is open', '#ffe680'); else if (e.type === 'scatter') say('They ran off!', '#ffd0c4'); else if (e.type === 'nogas') say('No gas', '#ffd0c4');
            onEvent(e); if (e.type === 'won' || e.type === 'failed') ended = shell.time + 1.1;
        }
        const g = nextGoal(q); const all = q.marks.length; const done = q.kind === 'rescue' ? q.line.length : q.saved;
        shell.counts(`${hearts(q.hearts, HEARTS)} ${done}/${all} ${S.mark[1]}`, `${q.score.toLocaleString('en')} pts`);
        const far = Math.round(Math.abs(g.x - q.p.x)); shell.say(q.over ? '' : `${g.x < q.p.x - 1 ? '◀ ' : ''}${g.what}${far > 2 ? ` ${far} m` : ''}${g.left ? `, ${Math.ceil(g.left)} s` : ''}${g.x > q.p.x + 1 ? ' ▶' : ''}`);
    }
    const person = (cx, x, y, k, { coat, hood, cape = '', dir = 1, run = 0, arm = 0, skin = '#f0c9a4' }) => {
        // x, y: between the feet. dir 1 looks right; the cape always hangs behind.
        cx.save(); cx.translate(x, y); cx.scale(dir * k, k); const sw = Math.sin(run) * 0.2; cx.lineCap = 'round';
        if (cape) { cx.fillStyle = cape; cx.beginPath(); cx.moveTo(-0.08, -0.62); cx.lineTo(-0.5 - Math.abs(sw) * 0.6, -0.2 + sw * 0.2); cx.lineTo(-0.12, -0.18); cx.closePath(); cx.fill(); }
        cx.strokeStyle = '#2b2630'; cx.lineWidth = 0.13; cx.beginPath(); cx.moveTo(-0.07, -0.26); cx.lineTo(-0.07 + sw, -0.03); cx.moveTo(0.07, -0.26); cx.lineTo(0.07 - sw, -0.03); cx.stroke();
        cx.fillStyle = coat; cx.beginPath(); cx.ellipse(0, -0.4, 0.2, 0.24, 0, 0, 7); cx.fill();
        cx.strokeStyle = coat; cx.lineWidth = 0.11; cx.beginPath(); cx.moveTo(0.04, -0.48); cx.lineTo(0.2 + arm * 0.22, -0.36 - arm * 0.12); cx.stroke();
        cx.fillStyle = hood; cx.beginPath(); cx.arc(0, -0.76, 0.21, 0, 7); cx.fill(); cx.fillStyle = skin; cx.beginPath(); cx.ellipse(0.08, -0.74, 0.12, 0.13, 0, 0, 7); cx.fill(); cx.fillStyle = '#221a20'; cx.fillRect(0.11, -0.78, 0.035, 0.07); cx.restore();
    };
    const HERO = { rescue: { coat: '#3d5b8c', hood: '#6b4a2e', cape: '#b23a3a' }, souls: { coat: '#1a1920', hood: '#2a2430' }, relic: { coat: '#2b2838', hood: '#e3d7c0', cape: '#4a8a6a' }, relay: { coat: '#c9a876', hood: '#5a3d28', cape: '#3f7047' } }[q.kind];
    const drop = (cx, x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(x, y, w, h); };
    function draw(cx, w, h, time) {
        const k = Math.min(h / ROWS, w / 12.5); const floor = h - ROWS * k; const wide = w / k; const p = q.p;
        const want = clamp(p.x + PW / 2 + p.face * wide * 0.12 - wide / 2, 0, Math.max(0, q.cols - wide)); camX = set ? camX + (want - camX) * (1 - 0.88 ** (Math.max(0, time - seen) * 60)) : want; set = true; seen = time;   // by time, so it follows alike at 60 and 120 pictures a second
        const X = (x) => (x - camX) * k; const Y = (y) => floor + y * k; const place = (x, y) => [X(x), Y(y)];
        const g = cx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, S.sky[0]); g.addColorStop(1, S.sky[1]); cx.fillStyle = g; cx.fillRect(0, 0, w, h);
        if (!cover(cx, art, w, h, 0.5, clamp(camX / q.cols, 0, 1))) far(cx, w, h, k);
        if (shake && !calm) cx.translate((Math.random() - 0.5) * 8 * shake, (Math.random() - 0.5) * 8 * shake);
        const a = Math.max(0, Math.floor(camX) - 1); const b = Math.min(q.cols - 1, Math.ceil(camX + wide) + 1);
        for (let x = a; x <= b; x++) for (let y = 0; y < ROWS; y++) {
            const t = q.grid[x][y]; if (!t) continue; const px = Math.floor(X(x)); const py = Math.floor(Y(y)); const s = Math.ceil(k) + 1;
            if (t === SOLID) { drop(cx, px, py, s, s, S.ground); if (y && q.grid[x][y - 1] !== SOLID) { drop(cx, px, py, s, k * 0.24, S.top); drop(cx, px, py, s, 2, '#ffffff55'); } else if ((x * 7 + y * 3) % 5 === 0) drop(cx, px + k * 0.2, py + k * 0.35, k * 0.5, k * 0.12, '#0002'); }
            else if (t === LEDGE) { drop(cx, px, py, s, k * 0.3, S.plat); drop(cx, px, py, s, 2, '#ffffff66'); drop(cx, px + k * 0.42, py + k * 0.3, k * 0.12, k * 0.25, S.plat); }
            else if (t === SPIKE) { cx.fillStyle = '#d9dde4'; cx.strokeStyle = '#3a2026'; cx.lineWidth = 1.5; cx.beginPath(); for (let i = 0; i < 3; i++) { cx.moveTo(px + i * k / 3, py + k); cx.lineTo(px + (i + 0.5) * k / 3, py + k * 0.35); cx.lineTo(px + (i + 1) * k / 3, py + k); } cx.fill(); cx.stroke(); }
            else if (t === BLOCK) { drop(cx, px + 1, py + 1, s - 3, s - 3, S.wall); cx.strokeStyle = '#1a1420'; cx.lineWidth = 2; cx.strokeRect(px + 1, py + 1, s - 3, s - 3); cx.beginPath(); cx.moveTo(px + 2, py + k * 0.7); cx.lineTo(px + k * 0.5, py + k * 0.25); cx.lineTo(px + k * 0.9, py + k * 0.8); cx.stroke(); }
        }
        for (const f of q.flags) { const [x, y] = place(f.x, f.y); drop(cx, x, y - k * 1.3, 3, k * 1.3, '#efe6d0'); cx.fillStyle = f.up ? S.accent : '#8a8a92'; cx.beginPath(); cx.moveTo(x + 3, y - k * 1.3); cx.lineTo(x + k * 0.65, y - k * 1.08); cx.lineTo(x + 3, y - k * 0.86); cx.fill(); }
        gate(cx, ...place(q.goal.x, q.goal.y), k, q.goal.open, time);
        if (q.relic) { const [x, y] = place(q.relic.x, q.relic.y); const open = q.marks.every(m => m.state === 'done'); drop(cx, x - k * 0.7, y - k * 0.5, k * 1.4, k * 0.5, '#8d7bb0'); if (!q.relic.taken) { cx.fillStyle = open ? '#ffe680' : '#7b7488'; cx.strokeStyle = '#1a1420'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x, y - k * 0.95, k * 0.34, 0, 7); cx.fill(); cx.stroke(); if (!open) label(cx, 'Shut', x, y - k * 1.5); } }
        for (const t of q.things) if (!t.got && t.x > a && t.x < b) { const [x, y] = place(t.x, t.y + (calm ? 0 : Math.sin(time * 3 + t.x) * 0.08)); cx.fillStyle = '#ffdf6b'; cx.strokeStyle = '#5a3d10'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x, y, k * 0.2, 0, 7); cx.fill(); cx.stroke(); }
        for (const t of q.gas) if (!t.got) { const [x, y] = place(t.x, t.y); drop(cx, x - k * 0.2, y - k * 0.35, k * 0.4, k * 0.7, '#5fae7a'); drop(cx, x - k * 0.1, y - k * 0.47, k * 0.2, k * 0.14, '#dfe8e2'); label(cx, 'Gas', x, y - k * 0.6); }
        if (q.kind === 'relay') { const next = p.hook || hookFor(q); for (const o of q.hooks) { const [x, y] = place(o.x, o.y); const on = o === next; drop(cx, x - k * 0.6, y - k * 0.12, k * 1.2, k * 0.22, '#6a4a30'); cx.strokeStyle = on ? '#ffe25a' : '#f1ead8'; cx.lineWidth = on ? 4 : 2; cx.beginPath(); cx.arc(x, y, k * (on ? 0.4 : 0.26), 0, 7); cx.stroke(); } }
        for (const m of q.marks) if (m.x > a - 2 && m.x < b + 2) mark(cx, m, ...place(m.x, m.y), k, time);
        for (const f of q.foes) if (f.x > a - 4 && f.x < b + 4) foe(cx, f, k, time, place);
        for (const s of q.shots) { const [x, y] = place(s.x, s.y); cx.fillStyle = S.accent; cx.beginPath(); cx.arc(x, y, k * 0.24, 0, 7); cx.fill(); cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(x, y, k * 0.11, 0, 7); cx.fill(); }
        if (q.kind === 'rescue') q.line.forEach((m, i) => { const at = spotOf(q, i); const [x, y] = place(at.x, at.y); person(cx, x, y, k * 0.82, { coat: ['#a8743c', '#5f8a5a', '#8a5a7a', '#4f7a94'][m.who % 4], hood: ['#5a3d28', '#8a6a42', '#3a2a22'][m.who % 3], dir: at.x > p.x + PW / 2 ? -1 : 1, run: legs * 2.4 + i }); });
        // The runner.
        const [px, py] = place(p.x + PW / 2, p.y + PH);
        if (p.hook) { const [hx, hy] = place(p.hook.x, p.hook.y); cx.strokeStyle = '#eef2f4'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(px, py - k * 0.5); cx.lineTo(hx, hy); cx.stroke(); }
        if (p.dash > 0) { cx.globalAlpha = 0.35; for (const i of [1, 2, 3]) person(cx, px - p.face * i * k * 0.5, py, k, { ...HERO, dir: p.face }); cx.globalAlpha = 1; }
        if (!(q.inv > 0 && Math.floor(time * 12) % 2 && !calm)) {
            if (p.flying) { cx.save(); cx.translate(px, py - k * 0.12); cx.scale(p.face, 1); drop(cx, -k * 0.7, -2, k * 1.4, 4, '#8a5f38'); drop(cx, -k * 1.05, -k * 0.13, k * 0.4, k * 0.26, '#d8b565'); cx.restore(); }
            cx.shadowColor = '#ffffffd0'; cx.shadowBlur = soft(6);   // a pale edge, so they stand out from any night
            person(cx, px, py, k, { ...HERO, dir: p.face, run: p.ground ? legs * 2.4 : 1, arm: p.swing > 0 || p.rest > 0.2 || p.hook ? 1 : 0 }); cx.shadowBlur = 0;
        }
        if (p.swing > 0) { cx.strokeStyle = '#fff'; cx.lineWidth = 4; cx.beginPath(); const s = p.face > 0 ? 0 : Math.PI; cx.arc(px, py - k * 0.45, k * 1.35, s - 0.9, s + 0.9); cx.stroke(); }
        if (q.wave !== null) { const x = X(q.wave); const f = cx.createLinearGradient(x - k * 1.5, 0, x + k, 0); f.addColorStop(0, '#0000'); f.addColorStop(1, '#120c1cf2'); cx.fillStyle = f; cx.fillRect(x - k * 1.5, 0, w - x + k * 3, h); cx.fillStyle = '#6a5a80'; for (let i = 0; i < 9; i++) { const t = (time * (1.3 + (i % 3) * 0.4) + i * 0.37) % 1; const r = k * (0.3 + (i % 4) * 0.13); cx.fillRect(x + ((i * 53) % 90) / 45 * k, t * h, r, r); } }
        if (q.kind === 'relic' || q.kind === 'relay') { const bw = Math.min(120, w * 0.3); const by = w < 560 ? 54 : 36; drop(cx, 12, by, bw, 9, '#0008'); drop(cx, 12, by, bw * clamp(q.tank / q.tankMax, 0, 1), 9, q.tank < 0.25 ? '#ff8a6b' : '#7be0b0'); cx.strokeStyle = '#fffa'; cx.lineWidth = 1; cx.strokeRect(12, by, bw, 9); cx.fillStyle = '#fff'; cx.font = `600 11px ${FONT}`; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.lineWidth = 3; cx.strokeStyle = '#000b'; cx.strokeText(q.kind === 'relic' ? 'Mana' : 'Gas', 18 + bw, by + 5); cx.fillText(q.kind === 'relic' ? 'Mana' : 'Gas', 18 + bw, by + 5); }
        sparks.draw(cx, shell.time, place, w);
    }
    function label(cx, text, x, y, color = '#fff') { cx.font = `700 12px ${FONT}`; cx.textAlign = 'center'; cx.textBaseline = 'alphabetic'; cx.lineWidth = 3.5; cx.strokeStyle = '#000c'; cx.strokeText(text, x, y); cx.fillStyle = color; cx.fillText(text, x, y); }
    function far(cx, w, h, k) {
        for (const [i, part] of [0.15, 0.32].entries()) {
            const off = camX * k * part; cx.fillStyle = i ? '#00000038' : '#00000022'; const step = k * (S.far === 'hills' ? 6 : 3.4);
            for (let n = Math.floor(off / step) - 1; n * step - off < w + step; n++) {
                const x = n * step - off; const r = Math.abs(Math.sin(n * 12.9 + i * 4)) ; const top = h * (i ? 0.62 : 0.48) - r * h * 0.18;
                if (S.far === 'hills') { cx.beginPath(); cx.ellipse(x, h, step * 0.9, h - top, 0, 0, 7); cx.fill(); } else if (S.far === 'cave') { cx.beginPath(); cx.moveTo(x, 0); cx.lineTo(x + step * 0.4, h * 0.2 + r * h * 0.2); cx.lineTo(x + step * 0.8, 0); cx.fill(); cx.beginPath(); cx.moveTo(x, h); cx.lineTo(x + step * 0.5, top + h * 0.15); cx.lineTo(x + step, h); cx.fill(); }
                else { cx.fillRect(x, top, step * 0.82, h - top); cx.beginPath(); cx.moveTo(x - step * 0.06, top); cx.lineTo(x + step * 0.41, top - k * (S.far === 'wall' ? 1.4 : 0.6)); cx.lineTo(x + step * 0.88, top); cx.fill(); }
            }
        }
        if (S.far === 'town') { cx.fillStyle = '#f4f0dc'; cx.beginPath(); cx.arc(w * 0.78, h * 0.2, k * 0.9, 0, 7); cx.fill(); }
    }
    function gate(cx, x, y, k, open, time) {
        cx.fillStyle = open ? S.accent : '#6b6b76'; cx.strokeStyle = '#1a1420'; cx.lineWidth = 2;
        for (const s of [-1, 1]) { cx.fillRect(x + s * k * 0.9 - k * 0.15, y - k * 2.4, k * 0.3, k * 2.4); cx.strokeRect(x + s * k * 0.9 - k * 0.15, y - k * 2.4, k * 0.3, k * 2.4); } cx.fillRect(x - k * 1.25, y - k * 2.7, k * 2.5, k * 0.36); cx.strokeRect(x - k * 1.25, y - k * 2.7, k * 2.5, k * 0.36);
        if (open) { cx.globalAlpha = 0.35 + (calm ? 0 : 0.12 * Math.sin(time * 3)); cx.fillStyle = '#fffbe0'; cx.fillRect(x - k * 0.75, y - k * 2.34, k * 1.5, k * 2.34); cx.globalAlpha = 1; }
        label(cx, open ? S.goal.replace(/^the /, '') : 'Later', x, y - k * 2.95);
    }
    function mark(cx, m, x, y, k, time) {
        const left = m.limit ? m.limit - q.clock : 99; const hurry = m.state === 'wait' && left < 8; const old = q.clock - (m.at || 0);
        if (q.kind === 'rescue') {
            if (!m.fled) { const lost = m.state === 'lost'; cx.fillStyle = lost ? '#3a3230' : '#d8c4a0'; cx.fillRect(x - k * 0.2, y - k * 1.5, k * 1.7, k * 1.5); cx.fillStyle = lost ? '#241e1e' : '#a5483a'; cx.beginPath(); cx.moveTo(x - k * 0.45, y - k * 1.45); cx.lineTo(x + k * 0.65, y - k * 2.35); cx.lineTo(x + k * 1.75, y - k * 1.45); cx.fill(); cx.fillStyle = '#4a3324'; cx.fillRect(x + k * 0.9, y - k * 0.85, k * 0.42, k * 0.85); if (hurry || (lost && old < 6)) flame(cx, x + k * 0.65, y - k * 1.9, k, time); }
            if (m.state === 'wait') person(cx, x, y, k * 0.82, { coat: '#a8743c', hood: '#5a3d28', run: calm ? 0 : time * 6, arm: 1, dir: -1 });
        } else if (q.kind === 'souls') {
            if (m.state === 'wait') { cx.globalAlpha = 0.75; person(cx, x, y - (calm ? 0 : Math.sin(time * 2 + m.x) * 2), k * 0.92, { coat: '#bfe2f5', hood: '#dff3ff', skin: '#f3fbff', dir: -1 }); cx.globalAlpha = 1; const n = Math.max(1, Math.ceil(clamp(left / Math.max(1, m.limit), 0, 1) * 6)); cx.strokeStyle = hurry ? '#ff9a80' : '#e8eef4'; cx.lineWidth = 2.5; for (let i = 0; i < n; i++) { cx.beginPath(); cx.ellipse(x - k * 0.1 - i * k * 0.14, y - k * 0.42 + i * k * 0.07, k * 0.1, k * 0.06, 0.5, 0, 7); cx.stroke(); }
                if (m.rite > 0) { cx.strokeStyle = '#fff6b0'; cx.lineWidth = 5; cx.beginPath(); cx.arc(x, y - k * 0.5, k * 0.85, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m.rite / RITE); cx.stroke(); } } else if (m.state === 'done' && old < 1.4) { cx.globalAlpha = 1 - old / 1.4; cx.fillStyle = '#bfe8ff'; cx.fillRect(x - k * 0.3, y - k * (1 + old * 5), k * 0.6, k * (1 + old * 5)); cx.globalAlpha = 1; }
        } else if (q.kind === 'relic') { if (m.state === 'wait') { cx.save(); cx.translate(x, y - k * 0.7); cx.rotate(calm ? 0 : Math.sin(time * 2) * 0.2); cx.fillStyle = S.accent; cx.strokeStyle = '#123'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(0, -k * 0.5); cx.lineTo(k * 0.34, 0); cx.lineTo(0, k * 0.5); cx.lineTo(-k * 0.34, 0); cx.closePath(); cx.fill(); cx.stroke(); cx.restore(); } }
        else { cx.fillStyle = '#6a4a30'; cx.fillRect(x + k * 0.55, y - k * 2.1, k * 0.12, k * 2.1); cx.fillStyle = m.state === 'done' ? S.accent : m.state === 'lost' ? '#5a5a60' : '#d8b04a'; cx.fillRect(x + k * 0.67, y - k * 2.1, k * 0.8, k * 0.5); person(cx, x, y, k * 0.92, { coat: '#c9a876', hood: '#4a3326', cape: '#3f7047', dir: -1, arm: m.state === 'wait' ? 1 : 0 }); }
        if (m.state === 'wait' && m.limit && left < 30) label(cx, `${Math.ceil(left)} s`, x, y - k * (q.kind === 'souls' ? 1.35 : 1.2), hurry ? '#ffb09a' : '#fff');
    }
    function flame(cx, x, y, k, time) { for (const [i, c] of ['#ff7a3a', '#ffd65a'].entries()) { const r = k * (0.55 - i * 0.22); const s = calm ? 0 : Math.sin(time * 13 + i) * 0.12; cx.fillStyle = c; cx.beginPath(); cx.moveTo(x - r, y); cx.quadraticCurveTo(x - r * 0.7, y - r * 1.5, x + s * k, y - r * 2.3); cx.quadraticCurveTo(x + r * 0.7, y - r * 1.5, x + r, y); cx.fill(); } }
    function foe(cx, f, k, time, place) {
        const old = q.clock - (f.at || 0); if (!f.alive && old > 0.4) return; cx.globalAlpha = f.alive ? 1 : 1 - old / 0.4;
        if (f.type === 'titan') {
            const [x, y] = place(f.x, f.y); const ground = place(0, ROWS)[1]; const phase = f.alive ? titanPhase(f, q.clock) : 'rest'; const hand = titanHand(f); const [hx, hy] = place(hand.x, hand.y); const T = k;
            cx.fillStyle = '#c08c6c'; cx.fillRect(x - T * 0.9, y + T * 0.9, T * 1.8, ground - y); cx.fillStyle = S.foeColor; cx.beginPath(); cx.ellipse(x, y, T * 0.95, T * 1.1, 0, 0, 7); cx.fill(); cx.fillStyle = '#4a3326'; cx.beginPath(); cx.ellipse(x, y - T * 0.5, T * 1, T * 0.65, 0, Math.PI, 0); cx.fill();
            cx.fillStyle = '#fff'; for (const s of [-1, 1]) { cx.beginPath(); cx.arc(x + s * T * 0.36, y - T * 0.05, T * 0.18, 0, 7); cx.fill(); } cx.fillStyle = '#201818'; for (const s of [-1, 1]) { cx.beginPath(); cx.arc(x + s * T * 0.36 + p1(f) * T * 0.07, y - T * 0.05, T * 0.08, 0, 7); cx.fill(); } cx.fillStyle = '#7a2f2a'; cx.fillRect(x - T * 0.45, y + T * 0.45, T * 0.9, T * 0.2);
            if (phase !== 'rest') { cx.strokeStyle = '#ffd84d'; cx.setLineDash([7, 5]); cx.lineWidth = 3; cx.beginPath(); cx.ellipse(hx, hy, k * (TITAN.reach / 2 + 0.3), k, 0, 0, 7); cx.stroke(); cx.setLineDash([]); if (phase === 'warn') label(cx, '!', hx, hy, '#ffd84d'); }
            const reach = phase === 'grab' ? 1 : 0.25; const ax = x + (hx - x) * reach; const ay = y + T * 1.4 + (hy - y - T * 1.4) * reach; cx.strokeStyle = S.foeColor; cx.lineWidth = T * 0.5; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(x - T * 0.8, y + T * 1.4); cx.lineTo(ax, ay); cx.stroke(); cx.fillStyle = S.foeColor; cx.beginPath(); cx.arc(ax, ay, T * (phase === 'grab' ? 0.9 : 0.4), 0, 7); cx.fill(); cx.lineCap = 'butt'; cx.globalAlpha = 1; return;
        }
        const [x, y] = place(f.x + f.w / 2, f.y + f.h); const dir = f.vx < 0 || f.type === 'fly' ? -1 : 1; cx.save(); cx.translate(x, y); cx.scale(dir, 1); cx.strokeStyle = '#1a1420'; cx.lineWidth = 2;
        if (q.kind === 'souls') { cx.fillStyle = '#2e2a38'; cx.beginPath(); cx.ellipse(-k * 0.06, -k * 0.36, k * 0.42, k * 0.38, 0, 0, 7); cx.fill(); cx.stroke(); cx.fillStyle = S.foeColor; cx.beginPath(); cx.ellipse(k * 0.14, -k * 0.5, k * 0.27, k * 0.3, 0.1, 0, 7); cx.fill(); cx.stroke(); cx.fillStyle = '#1a1420'; cx.fillRect(k * 0.06, -k * 0.58, k * 0.09, k * 0.1); cx.fillRect(k * 0.23, -k * 0.58, k * 0.09, k * 0.1); cx.fillStyle = '#c0392b'; cx.fillRect(k * 0.04, -k * 0.36, k * 0.24, k * 0.05); if (f.type === 'fly') wings(cx, k, time, '#e8e6df'); }
        else if (q.kind === 'relic') { cx.fillStyle = S.foeColor; if (f.type === 'fly') wings(cx, k, time, '#a35a40'); cx.beginPath(); if (cx.roundRect) cx.roundRect(-k * 0.4, -k * 0.8, k * 0.8, k * 0.8, k * 0.14); else cx.rect(-k * 0.4, -k * 0.8, k * 0.8, k * 0.8); cx.fill(); cx.stroke(); cx.fillStyle = '#ffe680'; cx.beginPath(); cx.arc(k * 0.12, -k * 0.48, k * 0.14, 0, 7); cx.fill(); }
        else { cx.restore(); cx.save(); if (f.type === 'fly') { cx.translate(x, y); cx.fillStyle = '#4a5a48'; cx.strokeStyle = '#1a1420'; cx.lineWidth = 2; wings(cx, k, time, '#6a7d62'); cx.beginPath(); cx.ellipse(0, -k * 0.4, k * 0.42, k * 0.26, 0, 0, 7); cx.fill(); cx.stroke(); } else person(cx, x, y, k * 0.95, { coat: S.foeColor, hood: '#3a2a26', dir, run: time * 9, arm: 1, skin: '#d8a583' }); }
        cx.restore(); cx.globalAlpha = 1;
    }
    const p1 = (f) => Math.sign(q.p.x - f.x);
    function wings(cx, k, time, c) { const keep = cx.fillStyle; const s = calm ? 0.2 : Math.sin(time * 11) * 0.35; cx.fillStyle = c; for (const d of [-1, 1]) { cx.beginPath(); cx.moveTo(d * k * 0.1, -k * 0.5); cx.lineTo(d * k * 0.8, -k * (0.75 + s)); cx.lineTo(d * k * 0.45, -k * 0.35); cx.closePath(); cx.fill(); cx.stroke(); } cx.fillStyle = keep; }
    return { el: shell.el, focus: shell.focus, stop: shell.stop };
}
