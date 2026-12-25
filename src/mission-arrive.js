/**
 * What happens where a walk ends (fork): a fight begins, a treasure lies there, an unknown place shows what it is.
 * mission-walk.js plays the walk and hands its stage over; the chest and the cut into the Combat window stand alone.
 *
 * Everything moves with transform and opacity only. The browser hands those to the graphics chip, so a phone with a fast
 * screen keeps up; a moving background, a filter or a size would be painted again for every frame.
 */

const el = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text !== undefined) n.textContent = text; return n; };
const icon = (name) => { const i = el('i', `fa-solid ${name}`); i.setAttribute('aria-hidden', 'true'); return i; };

/** A world's colours: a the light, b the band, c what is behind. */
const THEMES = Object.freeze({
    bleach: { a: '#8fe3ff', b: '#12305f', c: '#050a16' },
    bc: { a: '#c9f26b', b: '#234019', c: '#0a0f07' },
    aot: { a: '#f2c188', b: '#4b3423', c: '#110c08' },
    fe: { a: '#ffd97a', b: '#6d1525', c: '#14060a' },
    other: { a: '#ffd97a', b: '#3b3350', c: '#0c0a14' },
});
const FOE = Object.freeze({ elite: { a: '#e3a2ff', b: '#4a1766' }, boss: { a: '#ff7a5c', b: '#5c0d10' }, trap: { a: '#ff7a5c', b: '#5c0d10' } });
export const themeOf = (typeId) => THEMES[Object.keys(THEMES).find(k => String(typeId || '').toLowerCase().replace(/[^a-z]/g, '').startsWith(k))] || THEMES.other;
export const paint = (node, typeId, kind = '') => { for (const [k, v] of Object.entries({ ...themeOf(typeId), ...FOE[kind] })) node.style.setProperty(`--${k}`, v); return node; };

/** How long each lasts, in milliseconds. */
export const ARRIVE_MS = Object.freeze({ fight: 1250, elite: 1450, boss: 2100, treasure: 1300, bargain: 1100, event: 1000, rest: 1000, mystery: 1150, chest: 1900 });

const HIT = 'cubic-bezier(.1,.9,.2,1)';
const run = (node, frames, options) => node.animate(frames, { fill: 'both', ...options });

const CHEST = `<svg viewBox="0 0 120 100" aria-hidden="true"><path d="M14 48h92v40a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" fill="#7a4a24"/><path d="M14 48h92v9H14z" fill="#54300f"/><path d="M24 48h9v46h-9zM87 48h9v46h-9z" fill="#d9a53c"/><path d="M14 86h92v2a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" fill="#00000030"/></svg>`;
const LID = `<svg viewBox="0 0 120 100" aria-hidden="true"><path d="M12 50V34a22 22 0 0 1 22-22h52a22 22 0 0 1 22 22v16z" fill="#8d5a2f"/><path d="M12 42h96v8H12z" fill="#5f3914"/><path d="M24 14.500a22 22 0 0 1 9-2.500V50h-9zM87 12a22 22 0 0 1 9 2.500V50h-9z" fill="#e8b84c"/><path d="M50 38h20v20a4 4 0 0 1-4 4H54a4 4 0 0 1-4-4z" fill="#f2cc68"/><circle cx="60" cy="48" r="3.500" fill="#54300f"/></svg>`;
function chest() {
    const box = el('span', 'wk-arr-chest');
    const body = el('span', 'wk-arr-chestbody');
    body.innerHTML = CHEST;
    const lid = el('span', 'wk-arr-chestlid');
    lid.innerHTML = LID;
    box.append(el('span', 'wk-arr-glow'), body, lid);
    return { box, lid, glow: box.firstChild };
}

/** The word across the picture, and a line under it. */
function band(word, note, ms, at = 0) {
    const b = el('span', 'wk-arr-band');
    const bar = el('span', 'wk-arr-bar');
    const text = el('b', 'wk-arr-word', word);
    b.append(bar, text);
    run(bar, [{ transform: 'skewY(-4deg) scaleX(0)' }, { transform: 'skewY(-4deg) scaleX(1)' }], { delay: at, duration: 170, easing: HIT });
    run(text, [{ transform: 'rotate(-4deg) scale(2.6)', opacity: 0 }, { transform: 'rotate(-4deg) scale(.94)', opacity: 1, offset: 0.7 }, { transform: 'rotate(-4deg) scale(1)', opacity: 1 }], { delay: at + 90, duration: 230, easing: 'ease-in' });
    if (note) { const n = el('small', 'wk-arr-note', note); b.append(n); run(n, [{ transform: 'rotate(-4deg) translateX(14%)', opacity: 0 }, { transform: 'rotate(-4deg) translateX(0)', opacity: 1 }], { delay: at + 300, duration: 220, easing: HIT }); }
    return b;
}
const lines = (at) => { const n = el('span', 'wk-arr-lines'); run(n, [{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 0.9, offset: 0.25 }, { transform: 'scale(1)', opacity: 0.35 }], { delay: at, duration: 900, easing: 'ease-out' }); return n; };
const shade = (at, much) => { const n = el('span', 'wk-arr-shade'); run(n, [{ opacity: 0 }, { opacity: much }], { delay: at, duration: 160 }); return n; };
const shake = (node, at, far = 1) => run(node, [0, 1.1, -0.9, 0.6, -0.4, 0].map((x, i) => ({ translate: `${x * far}% ${(i % 2 ? -0.7 : 0.6) * (x ? far : 0)}%` })), { delay: at, duration: 260, fill: 'none' });

/** A fight: the two sides lunge, a cut goes across, and the word lands. */
function clash(root, stage, { kind, word, note }) {
    const boss = kind === 'boss';
    const at = boss ? 520 : 120;
    stage.append(shade(0, boss ? 0.62 : 0.4), lines(at));
    if (boss) for (const side of ['top', 'foot']) { const bar = el('span', `wk-arr-letter is-${side}`); stage.append(bar); run(bar, [{ transform: `translateY(${side === 'top' ? -100 : 100}%)` }, { transform: 'none' }], { duration: 320, easing: HIT }); }
    const cut = el('span', 'wk-arr-cut');
    run(cut, [{ transform: 'rotate(-14deg) translateX(-110%)', opacity: 1 }, { transform: 'rotate(-14deg) translateX(0)', opacity: 1, offset: 0.45 }, { transform: 'rotate(-14deg) scaleY(0)', opacity: 0.6 }], { delay: at, duration: 380, easing: HIT });
    stage.append(cut, band(word, note, 0, at + 160));
    for (const [side, x] of [['party', -4], ['foes', 4]]) {
        const g = root.querySelector(`.wk-walk-group.is-${side}`);
        if (!g) continue;
        // A step back and a leap at each other. The foes are turned round, so theirs is measured the same way.
        run(g, [{ translate: '0 0', scale: '1' }, { translate: `${x}% 0`, scale: '1', offset: 0.35 }, { translate: `${-x * 2}% 0`, scale: boss && side === 'foes' ? '1.5' : '1.18' }], { duration: at + 170, easing: 'ease-in' });
    }
    shake(root.querySelector('.wk-walk-stage') || stage, at + 250, boss ? 1.6 : kind === 'elite' ? 1.2 : 0.8);
}

const FACE = Object.freeze({ treasure: 'fa-box-open', bargain: 'fa-hand-holding', event: 'fa-comment-dots', rest: 'fa-campground', fight: 'fa-khanda' });

/** An unknown place: the coin spins, slows, and shows its other side. */
function reveal(stage, kind) {
    const coin = el('span', 'wk-arr-coin');
    const front = el('span', 'wk-arr-face', '?');
    const back = el('span', 'wk-arr-face is-back');
    back.append(icon(FACE[kind] || FACE.event));
    coin.append(front, back);
    stage.append(shade(0, 0.5), coin);
    run(coin, [{ transform: 'translateY(-160%) rotateY(0)' }, { transform: 'translateY(0) rotateY(900deg)', offset: 0.45, easing: 'cubic-bezier(.2,.6,.3,1)' }, { transform: 'translateY(0) rotateY(1980deg)' }], { duration: ARRIVE_MS.mystery - 150, easing: 'ease-in' });
    return coin;
}

/**
 * Plays an arrival on the stage of a walk. The caller waits `ms` and takes the stage away.
 * @param {HTMLElement} root the walk
 * @param {{ kind: string, hidden?: boolean, word: string, note?: string, typeId: string, foesIn?: Function }} a
 *   hidden: it was an unknown place until now; foesIn: brings the enemies in, for those who were hidden
 * @returns {number} how long it lasts
 */
export function playArrival(root, { kind, hidden = false, word, note = '', typeId, foesIn }) {
    const fights = ['fight', 'elite', 'boss'].includes(kind);
    const show = () => {
        const stage = paint(el('span', `wk-arr is-${kind}`), typeId, kind);
        root.append(stage);
        if (fights) { clash(root, stage, { kind, word, note }); return; }
        stage.append(shade(0, 0.4));
        if (kind === 'treasure') {
            const c = chest();
            stage.append(c.box);
            run(c.box, [{ transform: 'translateY(-190%) rotate(-9deg)', easing: 'ease-in' }, { transform: 'translateY(0) rotate(0)', offset: 0.42, easing: 'ease-out' }, { transform: 'translateY(-16%) rotate(3deg)', offset: 0.6, easing: 'ease-in' }, { transform: 'none', offset: 0.78 }, { transform: 'none' }], { duration: 620 });
            run(c.glow, [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 0.9, transform: 'scale(1)' }], { delay: 480, duration: 420 });
        } else if (!hidden) {
            const mark = el('span', 'wk-arr-mark');
            mark.append(icon(FACE[kind] || FACE.event));
            stage.append(mark);
            run(mark, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 320, easing: HIT });
        }
        stage.append(band(word, note, 0, kind === 'treasure' ? 380 : 160));
    };
    if (!hidden) { show(); return ARRIVE_MS[kind] || ARRIVE_MS.event; }
    const veil = paint(el('span', 'wk-arr is-mystery'), typeId);
    root.append(veil);
    reveal(veil, kind);
    const timer = setTimeout(() => {
        if (!root.isConnected) return;
        if (fights || kind === 'treasure') veil.remove();
        if (fights) foesIn?.(260);
        setTimeout(() => { if (root.isConnected && !root.wkOver) show(); }, fights ? 240 : 0);
    }, ARRIVE_MS.mystery);
    root.addEventListener('wk-over', () => clearTimeout(timer), { once: true });
    return ARRIVE_MS.mystery + (fights ? 240 : 0) + (ARRIVE_MS[kind] || ARRIVE_MS.event);
}

/** The arrival as it is left standing when the walk is over: the chest, without the word and the dark. at once: nothing was seen of it. */
export function settleArrival(root, a, atOnce) {
    if (atOnce) {
        for (const old of root.querySelectorAll('.wk-arr')) old.remove();
        playArrival(root, { ...a, hidden: false });
        for (const m of root.querySelector('.wk-arr')?.getAnimations({ subtree: true }) || []) m.finish();
    }
    for (const n of root.querySelectorAll('.wk-arr > :not(.wk-arr-chest), .wk-arr.is-mystery')) run(n, [{ opacity: getComputedStyle(n).opacity }, { opacity: 0 }], { duration: atOnce ? 1 : 420 });
}

/** Waits, or until a tap or a key. */
export const tapOr = (root, ms) => new Promise((done) => {
    const timer = setTimeout(done, ms);
    root.addEventListener('click', () => { clearTimeout(timer); done(); }, { once: true });
    root.focus({ preventScroll: true });
});

/**
 * A chest is opened over `host`: the lid flies up and what was in it comes out. A trap goes off first.
 * @param {HTMLElement} host
 * @param {{ typeId: string, items: string[], trap?: 'sprung'|'seen'|'', word: string, note?: string, scene?: string, over?: boolean }} c scene: the address of a picture for behind it; over: it lies in the scene that is there already
 */
export async function playChest(host, { typeId, items, trap = '', word, note = '', scene = '', over = false }) {
    const root = paint(el('button', `wk-walk wk-arr-open${over ? ' is-over' : ''}`), typeId);
    root.type = 'button';
    root.setAttribute('aria-label', 'Skip');
    if (scene) { const s = el('span', 'wk-walk-layer is-back'); s.style.backgroundImage = `url("${scene}")`; root.append(s); }
    const stage = el('span', 'wk-arr is-treasure');
    const c = chest();
    const late = trap ? 620 : 0;
    stage.append(shade(0, 0.55), c.box);
    root.append(stage);
    host.append(root);
    run(c.box, [0, -3, 3, -4, 4, 0].map(r => ({ transform: `rotate(${r}deg)` })), { delay: 80, duration: 340 });
    if (trap) {
        const warn = paint(el('span', 'wk-arr-trap'), typeId, 'trap');
        warn.append(band(trap === 'sprung' ? 'A trap!' : 'Trap spotted', '', 0, 60));
        stage.append(warn);
        run(warn, [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: late + 40 });
        if (trap === 'sprung') shake(stage, 160, 1.8);
    }
    const at = 420 + late;
    run(c.lid, [{ transform: 'none' }, { transform: 'translateY(-40%) rotate(-16deg)' }], { delay: at, duration: 260, easing: HIT });
    run(c.glow, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.7)', offset: 0.4 }, { opacity: 0.85, transform: 'scale(1.35)' }], { delay: at, duration: 520, easing: HIT });
    const shown = items.slice(0, 4);
    const most = items.length > 4 ? [...shown.slice(0, 3), `and ${items.length - 3} more`] : shown;
    const list = el('span', 'wk-arr-finds');
    most.forEach((text, i) => {
        const chip = el('span', 'wk-arr-find', text);
        list.append(chip);
        run(chip, [{ transform: 'translateY(var(--from)) scale(.3)', opacity: 0 }, { transform: 'translateY(-10%) scale(1.06)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { delay: at + 80 + i * 110, duration: 380, easing: HIT });
    });
    stage.append(list);
    if (!items.length) stage.append(band(word, note, 0, at + 80));
    await tapOr(root, ARRIVE_MS.chest + late + most.length * 160);
    root.remove();
}

/**
 * The cut into the Combat window: two halves shut over the whole page, `open` does its work behind them, and they part.
 * They always part, also when it fails or takes long.
 */
export async function playCut(typeId, open) {
    const root = paint(el('div', 'wk-arr-shutters'), typeId);
    const halves = ['up', 'down'].map((side) => { const h = el('span', `is-${side}`); root.append(h); return h; });
    const cut = el('span', 'wk-arr-cut');
    root.append(cut);
    document.body.append(root);
    const off = (i) => `translate(${i ? 12 : -12}%, ${i ? 105 : -105}%)`;
    try {
        run(cut, [{ transform: 'rotate(-14deg) translateX(-110%)', opacity: 1 }, { transform: 'rotate(-14deg) translateX(0)', opacity: 1, offset: 0.6 }, { transform: 'rotate(-14deg)', opacity: 0 }], { duration: 420, easing: HIT });
        await Promise.race([Promise.all(halves.map((h, i) => run(h, [{ transform: off(i) }, { transform: 'none' }], { delay: 110, duration: 230, easing: 'ease-in' }).finished)), new Promise(r => setTimeout(r, 900))]);
        const work = open();
        await Promise.race([Promise.resolve(work).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
        await Promise.race([Promise.all(halves.map((h, i) => run(h, [{ transform: 'none' }, { transform: off(i) }], { delay: 60, duration: 340, easing: 'cubic-bezier(.5,0,.8,.4)' }).finished)), new Promise(r => setTimeout(r, 900))]);
        root.remove();
        return await work;
    } finally { root.remove(); }
}
