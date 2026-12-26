import { pinTowards } from '../../src/explore-world.js';
import { actionKey } from '../../src/action-button.js';

/**
 * The world map in Explore's panel (fork, Scene module): the picture with its pins, who is at each of them, and you. It draws and says what
 * was chosen; what happens then is the panel's (explore-dock.js). A wide picture can be dragged about in its frame.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
/** 0 is the whole picture; 1 fills the frame. Kept for as long as the page is open. */
const ZOOMS = [0, 1, 1.6, 2.4];
let zoom = null;

/**
 * @param {{ onPick: (id: string, tapped: boolean) => void, onAct: () => void, onUp?: () => void }} o onPick: a pin was chosen (`tapped`, not by the
 * arrow keys); onAct: the action button was pressed; onUp: back to the map this one lies in
 */
export function createWorldView({ onPick, onAct, onUp = () => {} }) {
    const box = el('div', 'wk-exp-wmap');
    const frame = el('div', 'wk-exp-wframe'); frame.tabIndex = 0; frame.setAttribute('role', 'application'); frame.setAttribute('aria-label', 'The world map. The arrow keys choose a place; Space goes there.');
    const land = el('div', 'wk-exp-wland'); const sky = el('div', 'wk-exp-sky'); sky.setAttribute('aria-hidden', 'true');
    const lens = el('div', 'wk-exp-zoom'); const buttons = [['plus', 'Closer', 1], ['minus', 'Further away', -1]].map(([icon, label, by]) => {
        const b = el('button', 'wk-exp-icon wk-exp-lens'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', `${label} on the world map`); b.append(el('i', `fa-solid fa-magnifying-glass-${icon}`));
        b.addEventListener('click', () => { zoom = Math.max(0, Math.min(ZOOMS.length - 1, zoom + by)); size(true); }); return b;
    });
    const upBtn = el('button', 'wk-exp-icon wk-exp-up'); upBtn.type = 'button'; upBtn.hidden = true; const upName = el('span'); upBtn.append(el('i', 'fa-solid fa-arrow-left'), upName);
    const goUp = () => { onUp(); frame.focus({ preventScroll: true }); }; upBtn.addEventListener('click', goUp);
    lens.append(...buttons); frame.append(land); box.append(frame, sky, lens, upBtn);
    let pins = []; let picked = ''; let shape = 1.5; let src = null;

    const mid = () => pins.find(p => p.id === picked) || pins.find(p => p.you) || { x: 50, y: 50 };
    function size(centre = false) {
        const w = frame.clientWidth; const h = frame.clientHeight; if (!w || !h) return;
        zoom ??= w >= 480 ? 0 : 1;
        const whole = Math.min(w, h * shape); const fill = Math.max(w, h * shape); const wide = zoom === 0 ? whole : fill * ZOOMS[zoom];
        land.style.width = `${wide}px`; land.style.height = `${wide / shape}px`;
        land.classList.toggle('is-far', wide < 620);
        buttons[0].disabled = zoom >= ZOOMS.length - 1; buttons[1].disabled = zoom <= 0;
        if (centre) { const m = mid(); frame.scrollLeft = (wide * m.x) / 100 - w / 2; frame.scrollTop = ((wide / shape) * m.y) / 100 - h / 2; }
    }
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => size(false)) : null; watch?.observe(frame);

    function draw() {
        land.replaceChildren(...pins.map((p) => {
            const b = el('button', `wk-exp-pin${p.you ? ' is-you' : ''}${p.id === picked ? ' is-picked' : ''}${p.map ? ' is-map' : p.mapped ? '' : ' is-plain'}${p.x < 12 ? ' at-left' : p.x > 88 ? ' at-right' : ''}`); b.type = 'button'; b.tabIndex = -1; b.dataset.id = p.id;
            b.style.left = `${p.x}%`; b.style.top = `${p.y}%`;
            const who = p.people.map(q => q.name);
            b.title = p.name; b.setAttribute('aria-label', `${p.name}${p.map ? ', opens its own map' : ''}${p.you ? ', you are here' : ''}${who.length ? `. Here: ${who.join(', ')}` : ''}`); b.setAttribute('aria-pressed', String(p.id === picked));
            const dot = el('span', 'wk-exp-pindot'); const first = p.you ? (p.you.face ? p.you : null) : p.people[0]; const more = p.people.length - (p.you ? 0 : 1);
            // The letter is under the face, for a picture that does not load.
            if (first) { dot.classList.add('is-face'); dot.textContent = first.name.slice(0, 1).toUpperCase(); if (first.face) { const img = el('img'); img.alt = ''; img.draggable = false; img.addEventListener('error', () => img.remove()); img.src = first.face; dot.append(img); } } else dot.append(el('i', `fa-solid ${p.you ? 'fa-location-dot' : p.story ? 'fa-book-open' : p.map ? 'fa-map' : p.mapped ? 'fa-door-open' : 'fa-circle'}`));
            b.append(dot); if (more > 0) b.append(el('span', 'wk-exp-pinmore', `+${more}`));
            b.append(el('span', 'wk-exp-pinname', p.you ? `${p.name} (you)` : p.name)); return b;
        }));
    }
    /** The nearest pin to a tap, so that a small pin is easy to hit with a finger. */
    function nearest(e) {
        const r = land.getBoundingClientRect(); let best = null; let top = 34;
        for (const p of pins) { const d = Math.hypot(e.clientX - r.left - (r.width * p.x) / 100, e.clientY - r.top - (r.height * p.y) / 100); if (d < top) { top = d; best = p; } }
        return best;
    }
    let drag = null; let moved = false;
    frame.addEventListener('pointerdown', (e) => { moved = false; if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, y: e.clientY, l: frame.scrollLeft, t: frame.scrollTop }; });
    frame.addEventListener('pointermove', (e) => { if (!drag) return; if (!(e.buttons & 1)) { drag = null; return; } const dx = e.clientX - drag.x; const dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 5) moved = true; if (moved) { frame.scrollLeft = drag.l - dx; frame.scrollTop = drag.t - dy; } });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) frame.addEventListener(ev, () => { drag = null; });
    frame.addEventListener('dragstart', e => e.preventDefault());
    frame.addEventListener('click', (e) => {
        if (moved) { moved = false; return; }
        // A key press on a pin has no place of its own.
        const p = (e.detail === 0 && pins.find(q => q.id === e.target.closest?.('.wk-exp-pin')?.dataset.id)) || nearest(e); if (p) { frame.focus({ preventScroll: true }); onPick(p.id, true); }
    });
    frame.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return; const d = DIRS[e.code];
        if (e.code === 'Space' || e.code === 'Enter' || (!d && e.code === actionKey())) { e.preventDefault(); if (!e.repeat) onAct(); return; }
        if (e.code === 'Backspace' && !upBtn.hidden) { e.preventDefault(); goUp(); return; }
        if (!d) return; e.preventDefault(); const p = pinTowards(pins, mid(), d[0], d[1]); if (p) { onPick(p.id, false); reveal(p); }
    });
    function reveal(p) { const x = (land.offsetWidth * p.x) / 100; const y = (land.offsetHeight * p.y) / 100; if (x < frame.scrollLeft + 40 || x > frame.scrollLeft + frame.clientWidth - 40 || y < frame.scrollTop + 40 || y > frame.scrollTop + frame.clientHeight - 40) { frame.scrollLeft = x - frame.clientWidth / 2; frame.scrollTop = y - frame.clientHeight / 2; } }

    return {
        el: box, sky,
        /** @param {{ picture: string, pins: { id: string, x: number, y: number, name: string, you: { name: string, face: string }|null, story: boolean, mapped: boolean, people: { name: string, face: string }[], map?: object }[], picked: string, up?: string }} v up: the map this one lies in, '' for the outermost */
        show(v, centre = false) {
            pins = v.pins; picked = v.picked; upBtn.hidden = !v.up; upName.textContent = v.up ? v.up.charAt(0).toUpperCase() + v.up.slice(1) : ''; upBtn.title = v.up ? `Back to ${v.up}` : ''; upBtn.setAttribute('aria-label', upBtn.title);
            if (src !== v.picture) {
                src = v.picture; land.style.backgroundImage = src ? `url("${src}")` : ''; land.classList.toggle('is-bare', !src); shape = 1.5;
                if (src) { const was = src; const img = new Image(); img.onload = () => { if (src === was && img.naturalWidth && img.naturalHeight) { shape = img.naturalWidth / img.naturalHeight; size(true); } }; img.onerror = () => { if (src === was) land.classList.add('is-bare'); }; img.src = src; }
            }
            draw(); size(centre);
        },
        focus: () => frame.focus({ preventScroll: true }),
        stop() { watch?.disconnect(); },
    };
}
