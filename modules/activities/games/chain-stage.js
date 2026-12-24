import { passTime, pressSign, limitOf, LIVES } from '../../../src/activity-chain-core.js';
import { createShell, hearts, el, cover } from './arcade-shell.js';

/** Spell Chain on the screen (fork): the signs are real buttons in a ring, so a finger, a mouse, the number keys and a screen reader all work. */
export function createChainStage({ game: c, calm = false, face = null, art = null, isOpen, onEvent, onOver }) {
    const keys = {}; for (let i = 0; i < c.signs.length; i++) { keys[`Digit${i + 1}`] = `s${i}`; keys[`Numpad${i + 1}`] = `s${i}`; }
    let flash = -1; let flashAt = 0; let ended = 0;
    const shell = createShell({ className: 'snpc-chain', label: `${c.skin.title}: repeat the ${c.skin.many}`, keys, action: 'event', face, isOpen, update, draw, onDown: (name) => press(Number(name.slice(1))) });
    const ring = el('div', 'snpc-chain-ring'); const mid = el('div', 'snpc-chain-mid'); const word = el('strong'); const count = el('span'); const bar = el('i'); mid.append(word, count, bar);
    const buttons = c.signs.map((s, i) => {
        const b = el('button', 'snpc-chain-sign'); b.type = 'button'; b.style.setProperty('--sign', s.color); const a = (i / c.signs.length) * Math.PI * 2 - Math.PI / 2;
        b.style.left = `${50 + Math.cos(a) * 37}%`; b.style.top = `${50 + Math.sin(a) * 37}%`;
        b.append(el('b', '', s.mark), el('small', '', s.label)); b.setAttribute('aria-label', `${s.label}, key ${i + 1}`);
        // A press by hand counts as it lands; a press by keyboard or a reader comes as a click with no pointer.
        b.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); press(i); }); b.addEventListener('click', (e) => { if (e.detail === 0) press(i); });
        ring.append(b); return b;
    });
    ring.append(mid); shell.root.append(ring);
    const at = () => buttons.indexOf(document.activeElement);
    shell.root.addEventListener('wk-action', () => { const i = at(); if (i < 0) buttons[0].focus(); else press(i); });
    shell.root.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.code]; if (!d) return; e.preventDefault(); const i = at(); buttons[i < 0 ? 0 : (i + d + buttons.length) % buttons.length].focus(); });
    function tell(events) { for (const e of events) { if (e.type === 'show') { flash = e.sign; flashAt = shell.time; } onEvent(e); if (e.type === 'won' || e.type === 'over') ended = shell.time + 0.9; } }
    function press(i) { if (c.over || !isOpen()) return; if (c.phase === 'say') { flash = i; flashAt = shell.time; } tell(pressSign(c, i)); }
    const put = (n, t) => { if (n.textContent !== t) n.textContent = t; };
    function update(dt) {
        if (ended && shell.time > ended) { shell.stop(); onOver(); return; }
        tell(passTime(c, dt * 1000));
        const say = c.phase === 'say' && !c.over;
        buttons.forEach((b, i) => { b.classList.toggle('is-lit', c.lit === i || (flash === i && shell.time - flashAt < 0.22 && c.phase !== 'show')); });
        ring.classList.toggle('is-yours', say);
        put(word, c.over ? (c.won ? 'Done!' : 'It breaks') : say ? 'Your turn' : c.phase === 'show' ? 'Watch' : c.again ? 'Again' : 'Good!');
        put(count, say ? `${c.at} of ${c.order.length}` : `${c.order.length} ${c.skin.many}`);
        const left = say ? Math.max(0, 1 - c.clock / limitOf(c)) : 0; bar.style.width = `${Math.round(left * 100)}%`;
        shell.counts(`${hearts(c.lives, LIVES)} Chain ${c.round}`, `${c.points.toLocaleString('en')} pts`);
    }
    function draw(cx, w, h, time) {
        const g = cx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.7); g.addColorStop(0, '#2e3350'); g.addColorStop(1, '#12131f'); cx.fillStyle = g; cx.fillRect(0, 0, w, h);
        cover(cx, art, w, h, 0.22);
        const r = Math.min(w, h) * 0.4; cx.translate(w / 2, h / 2); cx.rotate(calm ? 0 : time * 0.06); cx.strokeStyle = '#ffffff24'; cx.lineWidth = 2;
        for (const k of [1, 0.52]) { cx.beginPath(); cx.arc(0, 0, r * k, 0, Math.PI * 2); cx.stroke(); }
        cx.beginPath(); for (let i = 0; i <= c.signs.length; i++) { const a = (i * 2 / c.signs.length) * Math.PI * 2; cx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } cx.stroke();
    }
    return { el: shell.el, focus: shell.focus, stop: shell.stop, press };
}
