import { paint } from './mission-arrive.js';

/**
 * From a mission's scene into the fight and back without a cut (fork). The scene a walk ended in grows into the battlefield,
 * and everybody in it leaps to the tile they start on. Afterwards whoever still stands goes back to the map of the mission.
 *
 * It is all shown over the page, on copies: when anything is missing it fades, and what is under it is already right.
 */

const el = (tag, className) => { const n = document.createElement(tag); n.className = className; return n; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
/** An animation that is over, however it ends, and never waited for longer than it takes. */
const played = (animations, ms) => Promise.race([Promise.allSettled(animations.map(a => a.finished)), wait(ms + 300)]);
const frame = () => Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), wait(120)]);
const run = (node, frames, options) => node.animate(frames, { fill: 'both', ...options });
const middle = (r) => [r.left + r.width / 2, r.top + r.height / 2];

/** A copy of a figure, laid exactly over `rect`. from: the box it is drawn in now. */
function copyOf(from, rect, foe) {
    const fly = el('span', `wk-into-fly${from.has ? ' has-sprite' : from.standin ? ' is-standin' : ''}`);
    Object.assign(fly.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    const body = el('span', '');
    Object.assign(body.style, { backgroundImage: from.image, backgroundSize: from.size, backgroundPosition: from.has ? '0% 0%' : '' });
    if (!from.portrait && foe) body.style.scale = '-1 1';
    body.textContent = from.text;
    fly.append(body);
    return fly;
}
const lookOf = (body) => ({
    image: body.style.backgroundImage, size: body.style.backgroundSize, text: body.textContent,
    has: body.classList.contains('has-sprite'), standin: body.classList.contains('is-standin'),
    portrait: !body.classList.contains('has-sprite') && !body.classList.contains('is-standin'),
});

/** The figures on the battlefield that still stand on the side of the party, as they are now: for carryOut. */
export function takeFigures(field) {
    return [...(field?.querySelectorAll('.wk-map-unit.is-player:not(.is-gone)') || [])].map((unit) => {
        const body = unit.querySelector('.wk-map-body');
        return { rect: body.getBoundingClientRect(), look: lookOf(body) };
    }).filter(f => f.rect.width > 0);
}

/**
 * @param {HTMLElement} scene the walk, still standing (playWalk with stay)
 * @param {string} typeId
 * @param {() => Promise<boolean>} open begins the fight behind it; false when it could not
 */
export async function carryIn(scene, typeId, open) {
    const at = scene.getBoundingClientRect();
    const veil = paint(el('div', 'wk-into'), typeId);
    const dark = el('span', 'wk-into-dark');
    const box = el('div', 'wk-into-scene');
    Object.assign(box.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
    box.append(scene);
    veil.append(dark, box);
    document.body.append(veil);
    let field = null;
    try {
        for (const words of scene.querySelectorAll('.wk-arr')) run(words, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 });
        await played([run(dark, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 })], 220);
        const ok = await Promise.race([Promise.resolve(open()).catch(() => false), wait(6000)]);
        await frame();
        field = ok === false ? null : document.querySelector('#snpc-fight.is-open .wk-map-field');
        const to = field?.getBoundingClientRect();
        const flies = [];
        if (to?.width > 0) {
            field.classList.add('is-arriving');
            const units = [...field.querySelectorAll('.wk-map-unit')];
            let i = 0;
            for (const who of scene.querySelectorAll('.wk-walk-who')) {
                const unit = units.find(u => u.dataset.who === who.dataset.who);
                const body = who.querySelector('.wk-walk-body');
                const goal = unit?.querySelector('.wk-map-body').getBoundingClientRect();
                const here = body?.getBoundingClientRect();
                if (!goal?.width || !here?.width) continue;
                const fly = copyOf(lookOf(body), goal, unit.classList.contains('is-foe'));
                veil.append(fly);
                body.style.visibility = 'hidden';
                const [a, b] = [middle(here), middle(goal)];
                const [x, y, k] = [a[0] - b[0], a[1] - b[1], here.width / goal.width];
                const up = Math.max(40, Math.abs(y) * 0.25);
                flies.push(run(fly, [
                    { transform: `translate(${x}px, ${y}px) scale(${k})`, easing: 'cubic-bezier(.3,.6,.5,1)' },
                    { transform: `translate(${x / 2}px, ${y / 2 - up}px) scale(${(k + 1) / 2 * 1.08})`, offset: 0.5, easing: 'cubic-bezier(.5,0,.8,.5)' },
                    { transform: 'translate(0, 0) scale(1)' },
                ], { duration: 520, delay: 60 + 45 * i++ }));
                unit.dataset.landed = '';
            }
            const [a, b] = [middle(at), middle(to)];
            run(box, [{ transform: 'none', opacity: 1 }, { opacity: 0.85, offset: 0.35 }, { transform: `translate(${b[0] - a[0]}px, ${b[1] - a[1]}px) scale(${Math.max(to.width / at.width, to.height / at.height)})`, opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.4,0,.3,1)' });
        } else run(box, [{ opacity: 1 }, { opacity: ok === false ? 1 : 0 }], { duration: 260 });
        await played([run(dark, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-in' }), ...flies], 1000);
        return ok !== false;
    } finally {
        for (const unit of field?.querySelectorAll('.wk-map-unit') || []) {
            if (!('landed' in unit.dataset)) continue;
            delete unit.dataset.landed;
            // The copy goes and the figure itself is there at once; anybody else of them comes in with a fade.
            unit.style.transition = 'none';
            setTimeout(() => { unit.style.transition = ''; }, 80);
            unit.querySelector('.wk-map-body').animate([{ translate: '0 -7%' }, { translate: '0 2%', offset: 0.45 }, { translate: '0 0' }], { duration: 220, easing: 'ease-out' });
        }
        field?.classList.remove('is-arriving');
        veil.remove();
    }
}

/**
 * Back from the fight: call it before the page under it changes, and it covers the change.
 * @param {string} typeId
 * @param {ReturnType<typeof takeFigures>} figures
 * @param {() => HTMLElement|null} under puts the mission back and gives where the party stands on it
 */
export async function carryOut(typeId, figures, under) {
    const veil = paint(el('div', 'wk-into'), typeId);
    const dark = el('span', 'wk-into-dark');
    veil.append(dark);
    const flies = figures.map((f) => { const fly = copyOf(f.look, f.rect, false); veil.append(fly); return fly; });
    document.body.append(veil);
    try {
        const spot = under();
        await frame();
        const to = spot?.getBoundingClientRect();
        const list = [run(dark, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-in' })];
        flies.forEach((fly, i) => {
            const { rect } = figures[i];
            const [a, b] = [middle(rect), to?.width ? middle(to) : null];
            const end = b ? `translate(${b[0] - a[0]}px, ${b[1] - a[1]}px) scale(${Math.min(1, (to.width * 1.6) / rect.width)})` : 'translate(0, -30px)';
            const half = b ? `translate(${(b[0] - a[0]) / 2}px, ${(b[1] - a[1]) / 2 - 50}px) scale(1.05)` : 'translate(0, -15px)';
            list.push(run(fly, [{ transform: 'none', opacity: 1 }, { transform: half, opacity: 1, offset: 0.55 }, { transform: end, opacity: 0 }], { duration: 480, delay: 40 * i, easing: 'ease-in-out' }));
        });
        await played(list, 900);
    } finally { veil.remove(); }
}
