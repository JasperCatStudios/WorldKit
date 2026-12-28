import {
    offeredActions, canPay, activeAbilities, toolActions, defensiveLocked, living, forecast, concede, fleeChance, supportsOf, supportBlocked, areaTargets, isPoisoned,
} from '../../src/combat-fight.js';
import { areaOf, areaText } from '../../src/combat-area.js';
import { abilityFactLines } from '../../src/combat-ability-facts.js';
import {
    COLS, ROWS, keyOf, distance, reachable, pathTo, threatTiles, dangerArea, attackTile, canAnswer, actionRange,
    attacksOf, unitAt, waiting, actOnMap, endPhase, autoStep, playOut, weaponStyle, hitNames, swingNames, stepNames, downNames, spriteFor, normalizeRows, FLEE, createBoard, nextSpot,
    shotOf, walkArrow, aimArrow, areaTiles,
} from '../../src/combat-map-core.js';
import { moveWords } from '../../src/combat-moves.js';
import { bossTag, unitBadge } from '../../src/ui-unit-badge.js';
import { UNIT_LABELS, unitType, hasUnitTypes } from '../../src/combat-mov.js';
import { standIn } from '../../src/combat-standin.js';
import { paintFace, whenLost } from '../../src/portrait-face.js';
import { artSettings, saveArtSettings } from '../../src/combat-art.js';
import { figureSize } from '../../src/combat-art-core.js';
import { figureIndex, framesOf, allMaps, mapById, effectFor, playMapSound, stopMapSounds, mapSoundOn, figuresOf } from '../../src/combat-map-art.js';

/**
 * The battle map on screen (fork). The rules are in combat-map-core.js; this shows them and takes taps and drags.
 *
 * It keeps its own element between redraws of the combat window, so a figure walking is not cut short. A turn is always
 * settled first and shown after: closing the window half way through a scene loses nothing.
 */

const ICONS = { sword: '⚔', lance: '🔱', axe: '🪓', bow: '🏹', dagger: '🗡', fists: '👊', tome: '📖', staff: '✚', greatsword: '🗡', gun: '🔫', whip: '⛓', gadget: '💣', beast: '🐾', breath: '🔥' };
const POOL_OF = { spar: 'guard', fight: 'health' };

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const button = (text, title, onClick, className = '') => {
    const b = el('button', `menu_button ${className}`.trim(), text);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', onClick);
    return b;
};
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const percent = (cur, max) => (!(max > 0) || cur <= 0 ? 0 : cur >= max ? 100 : Math.max(1, Math.min(99, Math.round((cur / max) * 100))));

/** Puts a pose of a fighter in a box: their picture (a strip is played), or their face, or a drawn stand-in with their weapon. */
export function showPose(box, person, pose, { loop = false, ms = 0 } = {}) {
    const ticket = (box.poseTicket || 0) + 1;
    box.poseTicket = ticket;
    const url = spriteFor(figureIndex(), person.names, pose)[0];
    const plain = (portrait = person.portrait) => {
        box.classList.remove('has-sprite');
        box.style.removeProperty('--wk-size');
        const drawn = !portrait && person.style;
        box.classList.toggle('is-standin', Boolean(drawn));
        box.style.backgroundImage = portrait ? `url("${portrait.replace(/"/g, '%22')}")` : drawn ? `url("${standIn(person.style, person.side, person.words || person.name)}")` : '';
        box.style.backgroundSize = box.style.backgroundPosition = '';
        box.textContent = portrait || drawn ? '' : person.name.slice(0, 1).toUpperCase();
        // A portrait whose file is gone is as good as none.
        if (portrait) whenLost(portrait, () => { if (box.poseTicket === ticket) plain(''); });
    };
    if (!url) { plain(); return; }
    framesOf(url).then((frames) => {
        if (box.poseTicket !== ticket) return;
        box.moving?.cancel();
        if (!frames) { plain(); return; }
        box.classList.remove('is-standin');
        box.classList.add('has-sprite');
        box.style.setProperty('--wk-size', String(figureSize(url)));
        box.textContent = '';
        box.style.backgroundImage = `url("${url}")`;
        box.style.backgroundSize = `${frames * 100}% 100%`;
        box.style.backgroundPosition = '0% 0%';
        if (frames < 2 || calm()) return;
        box.moving = box.animate([{ backgroundPosition: '0% 0%' }, { backgroundPosition: '100% 0%' }], {
            duration: ms || frames * 80, iterations: loop ? Infinity : 1, easing: `steps(${frames}, jump-none)`, fill: 'forwards',
        });
    });
}

/** A blow landing, played once over somebody. Turned round when it comes from the right. */
async function showEffect(host, names, { ms, mirrored = false }) {
    const url = calm() ? '' : effectFor(names);
    const frames = url ? await framesOf(url) : 0;
    if (!frames || !host.isConnected) return;
    const fx = el('div', `wk-map-fx${mirrored ? ' is-mirrored' : ''}`);
    fx.style.backgroundImage = `url("${url}")`;
    fx.style.backgroundSize = `${frames * 100}% 100%`;
    host.append(fx);
    const play = fx.animate([{ backgroundPosition: '0% 0%' }, { backgroundPosition: '100% 0%' }], { duration: Math.max(260, frames * 45) * ms, easing: `steps(${frames}, jump-none)`, fill: 'forwards' });
    play.finished.catch(() => { /* taken down half way */ }).then(() => fx.remove());
}

/**
 * What was shot flies from one box to another inside `host`: its picture, or a drawn streak. Pointing right in the file,
 * it is turned to where it goes. It thins out as it passes through the target.
 */
async function showShot(host, from, to, shot, { ms, size }) {
    if (calm()) return;
    // The first name that has either picture decides: a beam of their own goes before an arrow for everybody.
    const name = shot.names.find(n => effectFor([n], 'beam') || effectFor([n], 'shot'));
    const beam = name ? effectFor([name], 'beam') : '';
    const url = beam || (name ? effectFor([name], 'shot') : '');
    const frames = url ? await framesOf(url) : 0;
    if ((!frames && !shot.bolt) || !host.isConnected) return;
    const frame = host.getBoundingClientRect();
    const middle = (box) => { const r = box.getBoundingClientRect(); return [r.left + r.width / 2 - frame.left, r.top + r.height * (box.classList.contains('has-sprite') ? 0.63 : 0.5) - frame.top]; };
    const [a, b] = [middle(from), middle(to)];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const node = el('div', `wk-map-shot${frames ? '' : ' is-drawn'}${beam ? ' is-beam' : ''}`);
    const long = Math.hypot(dx, dy);
    node.style.width = `${beam ? long + size * 0.35 : size}px`;
    if (beam) node.style.height = `${size}px`;
    node.style.rotate = `${Math.atan2(dy, dx)}rad`;
    if (frames) { node.style.backgroundImage = `url("${url}")`; node.style.backgroundSize = `${frames * 100}% 100%`; }
    host.append(node);
    if (beam) {
        // It leaves the caster's hand and ends just behind the target, turning about its near end.
        node.style.transformOrigin = '0 50%';
        node.style.translate = `${a[0]}px calc(${a[1]}px - 50%)`;
        node.animate([{ backgroundPosition: '0% 0%' }, { backgroundPosition: '100% 0%' }], { duration: BEAM_MS * ms, easing: `steps(${frames}, jump-none)`, fill: 'forwards' })
            .finished.catch(() => { /* taken down half way */ }).then(() => node.remove());
        return;
    }
    const at = (part) => `${a[0] + dx * part - size / 2}px calc(${a[1] + dy * part}px - 50%)`;
    const time = { duration: SHOT_MS * ms, fill: 'forwards' };
    if (frames > 1) node.animate([{ backgroundPosition: '0% 0%' }, { backgroundPosition: '100% 0%' }], { ...time, easing: `steps(${frames}, jump-none)` });
    const fly = node.animate([{ translate: at(0.3), opacity: 1 }, { translate: at(1), opacity: 1, offset: 0.6 }, { translate: at(1.25), opacity: 0 }], time);
    fly.finished.catch(() => { /* taken down half way */ }).then(() => node.remove());
}
/** A shot: how long the whole movement takes, when in it the arrow leaves, how long the arrow is seen, when it arrives. */
const [DRAW_MS, LEAVES_MS, SHOT_MS, ARRIVES_MS] = [780, 520, 230, 110];
/** A beam stays a moment longer than an arrow. */
const BEAM_MS = 520;

/** The ground of a map in an element: its picture, or drawn tiles. */
export function paintGround(board, map) {
    board.style.backgroundImage = map.image ? `url("${map.image}")` : '';
    board.classList.toggle('is-drawn', !map.image);
    board.dataset.look = map.image ? '' : map.look || 'grass';
}

/**
 * @param {object} ctx
 * @param {object} ctx.type      the world type
 * @param {object} ctx.state     the fight, already on its board
 * @param {object} ctx.board     from createBoard
 * @param {boolean} ctx.watched  nobody is steered: the turns are asked for with step()
 * @param {(id: string) => { names: string[], portrait: string }} ctx.person
 * @param {(turn: object) => void} ctx.onTurn     a turn is settled (before it is shown)
 * @param {(turn: object) => void} ctx.afterTurn  a turn has been shown
 * @param {() => void} ctx.onIdle  nothing is being shown any more
 * @param {(reason: string) => void} ctx.warn
 * @param {(turn: object) => Promise<void>} ctx.cutIn  the combat art of one moment; resolves when it is over
 * @param {{ get: () => boolean, set: (on: boolean) => void }} ctx.scenes whether blows show as a close-up scene
 */
export function createMapView(ctx) {
    const { type, state, board, watched } = ctx;
    const map = mapById(board.mapId) || { id: board.mapId, rows: board.rows };
    const people = {};
    for (const id of state.order) {
        const f = state.fighters[id];
        const p = ctx.person(id);
        people[id] = { name: f.name, side: f.side, portrait: p.portrait, words: p.words || ' ', style: weaponStyle(f), extra: p.names.slice(1), names: figuresOf(f, p.names.slice(1)), form: f.form?.id || '' };
    }

    let sel = null;        // { id, reach, at: {x,y}, targetId, key }
    let looked = null;     // somebody not steered, whose reach is being looked at
    let danger = false;
    let auto = false;
    let busy = false;
    let paused = false;
    let gone = false;
    let speed = 1;

    const root = el('div', 'wk-map');
    const info = el('div', 'wk-map-info');
    info.setAttribute('aria-live', 'polite');
    const field = el('div', 'wk-map-field');
    paintGround(field, map);
    const tiles = {};
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            const t = el('button', `wk-map-tile is-g-${board.rows[y][x] === '#' ? 'wall' : board.rows[y][x] === '.' ? 'open' : board.rows[y][x]}`);
            t.type = 'button';
            t.tabIndex = -1;
            t.dataset.x = x;
            t.dataset.y = y;
            tiles[keyOf(x, y)] = t;
            field.append(t);
        }
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'wk-map-path');
    svg.setAttribute('viewBox', `0 0 ${COLS} ${ROWS}`);
    const shape = (tag, className) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); if (className) n.setAttribute('class', className); return n; };
    // The way they walk, with a head on it; and over everybody, the way the blow goes from there.
    const [lineEdge, line, lineHead] = [shape('polyline', 'is-edge'), shape('polyline'), shape('polygon')];
    svg.append(lineEdge, line, lineHead);
    const aimed = svg.cloneNode(false);
    aimed.setAttribute('class', 'wk-map-path is-aim');
    const [aimEdge, aimLine, aimHead] = [shape('path', 'is-edge'), shape('path'), shape('polygon')];
    aimed.append(aimEdge, aimLine, aimHead);
    field.append(svg, aimed);
    const pieces = {};
    for (const id of state.order) {
        const p = people[id];
        const piece = el('div', `wk-map-unit is-${p.side}`);
        piece.dataset.who = id;
        const body = el('div', 'wk-map-body');
        showPose(body, p, 'idle', { loop: true });
        const hp = el('div', 'wk-map-hp');
        const num = el('span', 'wk-map-hpnum');
        const track = el('span', 'wk-map-hptrack');
        const fill = el('span', 'wk-map-hpfill');
        track.append(fill);
        hp.append(num, track);
        const icon = el('span', `wk-map-icon is-${p.style}`, ICONS[p.style]);
        const badge = unitBadge(type, state.fighters[id].view);
        piece.append(body, icon, ...(badge ? [badge] : []), ...(state.fighters[id].boss ? [bossTag()] : []), hp);
        pieces[id] = { piece, body, num, fill, icon };
        field.append(piece);
    }
    const banner = el('div', 'wk-map-banner');
    const scene = el('div', 'wk-map-scene');
    field.append(scene, banner);
    const acts = el('div', 'wk-map-acts snpc-fight-actions');
    const bar = el('div', 'wk-map-bar snpc-fight-actions');
    root.append(info, field, acts, bar);

    /* ---- time ---------------------------------------------------------------- */

    const nap = async (ms) => {
        await new Promise(r => setTimeout(r, ms / speed));
        while (paused && !gone) await new Promise(r => setTimeout(r, 150));
    };

    /* ---- what is shown ------------------------------------------------------- */

    const poolRole = (f) => (state.mode === 'spar' && f.view.pools.guard ? POOL_OF.spar : POOL_OF.fight);
    const health = Object.fromEntries(state.order.map(id => [id, 0]));
    const settleHealth = () => { for (const id of state.order) { const f = state.fighters[id]; health[id] = f.view.pools[poolRole(f)]?.cur || 0; } };
    const maxOf = (id) => state.fighters[id].view.pools[poolRole(state.fighters[id])]?.max || 1;

    function drawHealth(id) {
        const pct = percent(health[id], maxOf(id));
        pieces[id].num.textContent = String(pct);
        pieces[id].fill.style.width = `${pct}%`;
    }
    const putAt = (id, at) => { pieces[id].piece.style.left = `${(at.x / COLS) * 100}%`; pieces[id].piece.style.top = `${(at.y / ROWS) * 100}%`; pieces[id].piece.style.zIndex = String(10 + at.y); };

    /** Everything as it really is. */
    function sync() {
        settleHealth();
        for (const id of state.order) {
            const f = state.fighters[id];
            const at = sel?.id === id ? sel.at : board.units[id];
            putAt(id, at);
            drawHealth(id);
            const c = pieces[id].piece.classList;
            c.toggle('is-gone', Boolean(f.down));
            c.toggle('is-done', !f.down && f.side === board.phase && board.units[id].acted && !state.over);
            c.toggle('is-picked', sel?.id === id);
            c.toggle('is-poisoned', !f.down && isPoisoned(f));
            pieces[id].piece.setAttribute('aria-label', `${f.name}${f.boss ? ', boss' : ''}, ${percent(health[id], maxOf(id))}%${!f.down && isPoisoned(f) ? ', poisoned' : ''}`);
        }
    }

    /** Whoever has taken up a form, or left it, is drawn anew: a released blade is another weapon. */
    function checkForms() {
        for (const id of state.order) {
            const f = state.fighters[id];
            const p = people[id];
            if ((f.form?.id || '') === p.form) continue;
            Object.assign(p, { form: f.form?.id || '', style: weaponStyle(f), names: figuresOf(f, p.extra) });
            pieces[id].icon.textContent = ICONS[p.style];
            showPose(pieces[id].body, p, 'idle', { loop: true });
        }
    }

    function paintTiles() {
        const who = sel?.id || looked;
        const reach = sel?.reach || (looked ? reachable(state, board, looked) : null);
        const chosen = sel ? actionByKey(sel.key) : null;
        const strikes = who ? threatTiles(type, state, board, who, reach, chosen && !chosen.self ? chosen : null) : new Set();
        const caught = sel?.targetId ? areaTiles(state, board, sel.id, sel.targetId, sel.at, strikeFor(sel.targetId)) : new Set();
        const risky = danger && !state.over ? dangerArea(type, state, board, 'foe') : new Set();
        for (const [k, t] of Object.entries(tiles)) {
            const c = t.classList;
            c.toggle('is-move', Boolean(reach?.get(k)?.stop));
            c.toggle('is-strike', strikes.has(k) && !reach?.get(k)?.stop);
            c.toggle('is-danger', risky.has(k));
            c.toggle('is-area', caught.has(k));
            c.toggle('is-goal', Boolean(sel) && keyOf(sel.at.x, sel.at.y) === k);
        }
        const also = new Set(alsoHit().map(f => f.id));
        for (const id of state.order) {
            pieces[id].piece.classList.toggle('is-target', sel?.targetId === id);
            pieces[id].piece.classList.toggle('is-caught', also.has(id));
        }
        const path = sel ? pathTo(sel.reach, sel.at.x, sel.at.y) : [];
        drawArrows(path, sel?.targetId ? board.units[sel.targetId] : null);
    }

    /** Who else the attack being aimed would catch. */
    function alsoHit() {
        const act = sel?.targetId && strikeFor(sel.targetId);
        return act ? areaTargets(state, state.fighters[sel.id], state.fighters[sel.targetId], act, sel.at) : [];
    }

    /** The two arrows of a turn being planned. Nothing for a path of one tile, and nothing when nobody is aimed at. */
    function drawArrows(path = [], foe = null) {
        const w = walkArrow(path);
        for (const n of [lineEdge, line]) n.setAttribute('points', w.points);
        lineHead.setAttribute('points', w.head);
        const a = foe ? aimArrow(sel.at, foe) : { d: '', head: '' };
        for (const n of [aimEdge, aimLine]) n.setAttribute('d', a.d);
        aimHead.setAttribute('points', a.head);
        aimed.classList.toggle('is-on', Boolean(foe));
    }

    function personBox(id, extra) {
        const f = state.fighters[id];
        const box = el('div', `wk-map-who is-${f.side}`);
        const face = el('div', 'wk-map-face');
        paintFace(face, { portrait: people[id].portrait, words: people[id].words || f.name, side: f.side });
        const text = el('div', 'wk-map-whotext');
        const name = el('b', '', f.name);
        const badge = unitBadge(type, f.view);
        if (badge) name.prepend(badge);
        if (f.boss) name.append(bossTag());
        text.append(name, ...extra.map(x => el('span', '', x)));
        box.append(face, text);
        return box;
    }

    /** What friends have raised, in words: "STR +12, MOV +1". */
    const rallies = (f) => (f.effects || []).filter(e => e.type === 'buff')
        .flatMap(e => Object.entries(e.buff).map(([id, n]) => `${type.stats.find(s => s.id === id)?.abbr || id} +${n}`)).join(', ');

    function drawInfo() {
        info.replaceChildren();
        if (sel?.targetId) {
            const act = strikeFor(sel.targetId);
            const me = state.fighters[sel.id];
            const foe = state.fighters[sel.targetId];
            const side = (a, b, action) => {
                const role = poolRole(b);
                const max = b.view.pools[role]?.max || 1;
                const now = percent(b.view.pools[role]?.cur || 0, max);
                if (!action) return { deal: 'cannot answer', left: `${now}%` };
                const f = forecast(type, state, a.id, b.id, action);
                const after = percent((b.view.pools[role]?.cur || 0) - f.expected, max);
                if (f.body && !f.weak) return { deal: `Cuts it ${Math.round(f.hit * 100)}%`, left: f.open ? `${now}%, ${f.body.weak} open` : `${now}%, cuts ${f.cuts}/${f.body.cuts}` };
                return {
                    deal: `${Math.round((f.min / max) * 100)}–${Math.round((f.max / max) * 100)}%, hits ${Math.round(f.hit * 100)}%${f.crit > 0 ? `, crit ${Math.round(f.crit * 100)}%` : ''}`,
                    left: `${now}% → ${after}%`,
                };
            };
            if (act?.key.startsWith('tool:')) {
                info.append(personBox(me.id, [act.name]), el('div', 'wk-map-versus', '➤'), personBox(foe.id, [`${percent(health[foe.id], maxOf(foe.id))}%`]));
                return;
            }
            const back = canAnswer(type, state, board, foe.id, sel.at)
                ? offeredActions(type, foe.view, foe.weapon, [], state.mode, foe.loadout)
                    .find(a => !a.self && !a.cost?.amount && inRange(foe, a, distance(sel.at, board.units[foe.id]))) : null;
            const mine = side(me, foe, act);
            const theirs = side(foe, me, back);
            info.append(
                personBox(me.id, [act?.weaponLabel || act?.label || '', theirs.left, mine.deal]),
                el('div', 'wk-map-versus', '⚔'),
                personBox(foe.id, [back?.weaponLabel || back?.label || 'No answer', mine.left, theirs.deal]),
            );
            const also = alsoHit();
            if (also.length) info.append(el('div', 'wk-map-hint wk-map-also', `Also catches ${also.map(f => f.name).join(', ')}, at ${Math.round(areaOf(act).share * 100)}% strength.`));
            return;
        }
        const picked = sel ? actionByKey(sel.key) : null;
        if (picked) {
            // An attack is chosen and aimed at nobody: say what it is waiting for.
            const [lo, hi] = actionRange(state.fighters[sel.id], picked);
            info.append(el('div', 'wk-map-hint', [
                `${picked.name}, reach ${lo === hi ? hi : `${lo}–${hi}`}.`,
                foesInReach(picked).length ? 'Tap a foe on a red tile to aim at them.'
                    : 'Nobody is close enough this turn. Tap a blue tile to move closer, then Wait.',
                picked.tip,
            ].filter(Boolean).join(' ')));
            return;
        }
        const id = sel?.id || looked;
        if (id) {
            const f = state.fighters[id];
            const u = board.units[id];
            const pools = Object.entries(f.view.pools).filter(([, p]) => p.max > 0)
                .map(([role, p]) => `${p.abbr || p.label} ${role === 'resource' ? `${Math.round(p.cur)}/${p.max}` : `${percent(p.cur, p.max)}%`}`).join('  ');
            const reach = attacksOf(type, state, f).map(a => a.range);
            const far = reach.length ? Math.max(...reach.map(r => r[1])) : 0;
            const near = reach.length ? Math.min(...reach.map(r => r[0])) : 0;
            info.append(personBox(id, [pools, `${f.weaponName || 'Unarmed'} · range ${near === far ? far : `${near}–${far}`}`, [hasUnitTypes(type) ? UNIT_LABELS[unitType(f.view.tags)] : '', `MOV ${u.steps}`, u.flying && !hasUnitTypes(type) ? 'flies' : '', f.stun > 0 ? 'stunned' : '', isPoisoned(f) ? 'poisoned' : ''].filter(Boolean).join(' · '), ...(rallies(f) ? [`Rallied: ${rallies(f)}`] : [])]));
            return;
        }
        info.append(el('span', 'notes', state.over ? 'The fight is over.'
            : watched ? `Turn ${board.turn}, ${board.phase === 'player' ? 'Team A' : 'Team B'}'s phase.`
                : board.phase === 'player' ? `Turn ${board.turn}. Tap or drag one of your people. Tap a foe to see how far they reach.` : `Turn ${board.turn}. Their phase.`));
    }

    /* ---- what can be done ---------------------------------------------------- */

    const inRange = (f, a, d) => { const [lo, hi] = actionRange(f, a); return d >= lo && d <= hi; };

    /** The selected fighter's choices: attacks, things done to oneself, tools. */
    function choices() {
        if (!sel) return [];
        const f = state.fighters[sel.id];
        const list = offeredActions(type, f.view, f.weapon, activeAbilities(f), state.mode, f.loadout, { generic: true, fighter: f }).map((a) => {
            const pool = type.pools.find(p => p.role === a.cost?.pool)?.label || a.cost?.pool;
            const whole = a.key === 'heal' && f.view.pools.health && f.view.pools.health.cur >= f.view.pools.health.max;
            const why = a.locked || (whole ? `${f.name} is not hurt.` : '') || (canPay(f.view, a) ? '' : `Needs ${a.cost.amount} ${pool}.`);
            return { ...a, name: a.label, why, tip: [a.desc, ...(a.ability ? abilityFactLines(type, a) : [areaText(a, true)]), a.cost?.amount ? `Costs ${a.cost.amount} ${pool}.` : ''].filter(Boolean).join(' ') };
        });
        for (const t of toolActions(state, f)) {
            list.push({ key: t.key, tool: true, self: !t.needsTarget, name: `${t.name} ×${t.uses}`, why: t.usable ? '' : t.reason, tip: `${t.verb} ${t.name}. Takes the turn.` });
        }
        return list;
    }
    const actionByKey = (key) => (key ? choices().find(a => a.key === key) || null : null);

    /** What the selected fighter would use on this foe from where they are set to stand. */
    function strikeFor(targetId) {
        const f = state.fighters[sel.id];
        const d = distance(sel.at, board.units[targetId]);
        const usable = choices().filter(a => !a.self && !a.why && inRange(f, a, d));
        return usable.find(a => a.key === sel.key) || usable.find(a => !a.cost?.amount && !a.tool) || usable.find(a => !a.tool) || null;
    }

    const steerable = (id) => !watched && !busy && !auto && !state.over && board.phase === 'player' && state.fighters[id]?.side === 'player'
        && !state.fighters[id].down && !board.units[id].acted;

    function pick(id) {
        looked = null;
        sel = { id, reach: reachable(state, board, id), at: { x: board.units[id].x, y: board.units[id].y }, targetId: null, key: null };
        refresh();
    }
    function drop() { sel = null; looked = null; refresh(); }

    /** The foes the selected fighter could use an attack on this turn, the nearest first. */
    function foesInReach(a) {
        return living(state, 'foe').filter(foe => attackTile(type, state, board, sel.id, foe.id, sel.reach, sel.at, a))
            .sort((x, y) => distance(sel.at, board.units[x.id]) - distance(sel.at, board.units[y.id]));
    }

    /** Aims the selected fighter at a foe, walking them to a tile it can be done from. False when it cannot. */
    function aim(targetId) {
        const a = actionByKey(sel.key);
        const at = attackTile(type, state, board, sel.id, targetId, sel.reach, sel.at, a && !a.self ? a : null);
        if (!at) return false;
        sel.at = at;
        sel.targetId = targetId;
        refresh();
        return true;
    }

    function refresh() {
        if (gone) return;
        checkForms();
        sync();
        paintTiles();
        drawInfo();
        drawActs();
        drawBar();
    }

    function drawActs() {
        acts.replaceChildren();
        if (!sel || busy) return;
        const f = state.fighters[sel.id];
        // Aimed: one button does it, and says to whom. What it uses is not offered a second time beside it.
        const ready = sel.targetId ? strikeFor(sel.targetId) : null;
        if (ready) acts.append(button(`${ready.name}: ${state.fighters[sel.targetId].name}`, `${ready.tip ? `${ready.tip} ` : ''}Tapping the foe again does the same.`, () => strike(), 'is-go'));
        for (const a of choices()) {
            if (a.key === ready?.key) continue;
            const b = button(a.name, a.why || a.tip, () => {
                if (a.self) { commit({ action: a.key, targetId: sel.id }); return; }
                // Pressed again: put away.
                if (sel.key === a.key) { sel.key = null; refresh(); return; }
                const was = sel.targetId;
                sel.key = a.key;
                sel.targetId = null;
                if (was && aim(was)) return;
                const near = foesInReach(a)[0];
                if (!near || !aim(near.id)) refresh();
            }, `${a.ability ? 'is-ability' : ''} ${a.tool ? 'is-tool' : ''} ${sel.key === a.key ? 'is-active' : ''}`);
            b.disabled = Boolean(a.why);
            acts.append(b);
        }
        const lock = defensiveLocked(f);
        for (const friend of living(state, 'player')) {
            if (friend.id === f.id || distance(sel.at, board.units[friend.id]) !== 1) continue;
            const b = button(`Guard ${friend.name}`, lock || `Until your next turn, blows aimed at ${friend.name} go to ${f.name} while they stand side by side.`,
                () => commit({ action: 'guard', targetId: friend.id }), 'is-guard');
            b.disabled = Boolean(lock);
            acts.append(b);
        }
        for (const a of supportsOf(f, state.mode)) {
            const [near, reach] = actionRange(f, a);
            for (const friend of living(state, 'player')) {
                const away = distance(sel.at, board.units[friend.id]);
                if (friend.id === f.id || away < near || away > reach) continue;
                const now = board.units[f.id];
                const was = { x: now.x, y: now.y };
                Object.assign(now, { x: sel.at.x, y: sel.at.y });
                const why = supportBlocked(state, f, a, friend);
                // Where it would put them, said before it is done.
                const goes = a.effect.move && !why ? `${f.name} ${moveWords(a.effect.move, f.side, friend.name, state.shiftFor(f.id, friend.id, a.effect.move))}. ` : '';
                Object.assign(now, was);
                const b = button(`${a.label}: ${friend.name}`, why || `${goes || a.desc} ${a.effect.move ? `${friend.name} keeps their own turn. ` : ''}Takes the turn.`.replace(/ {2,}/g, ' '), () => commit({ action: a.key, targetId: friend.id }), 'is-ability is-support');
                b.disabled = Boolean(why);
                acts.append(b);
            }
        }
        const odds = fleeChance(type, state, f);
        if (odds) {
            acts.append(button(`Run (${odds.chance}%)`, `${f.name} tries to leave the fight. ${odds.quickest ? `${odds.quickest.name} is the quickest after them. ` : ''}A narrow escape can cost a parting blow; a failed try loses the turn, but the next is easier.`,
                () => commit({ action: FLEE }), 'is-flee'));
        }
        acts.append(button('Wait', 'Stay here and end this one\'s turn.', () => commit({})), button('Cancel', '', () => drop()));
    }

    function drawBar() {
        bar.replaceChildren();
        if (state.over) return;
        const dangerBtn = button('Danger area', 'Shows every tile the other side could strike next.', () => { danger = !danger; refresh(); }, danger ? 'is-active' : '');
        const scenes = button(`Close-ups: ${ctx.scenes.get() ? 'on' : 'off'}`, 'Shows each blow as a close-up scene when it lands. Off is quicker.', () => { ctx.scenes.set(!ctx.scenes.get()); drawBar(); }, ctx.scenes.get() ? 'is-active' : '');
        const quick = button(`Fast: ${speed > 1 ? 'on' : 'off'}`, 'Plays the fight\'s animations more than twice as quickly.', () => { speed = speed === 1 ? 2.5 : 1; drawBar(); }, speed > 1 ? 'is-active' : '');
        const sound = button(`Sound: ${mapSoundOn() ? 'on' : 'off'}`, 'The sounds of the fight. How loud they are is set in Writing Rules, Sound Effects.', () => { artSettings().mapSound = !mapSoundOn(); if (!mapSoundOn()) stopMapSounds(); saveArtSettings(); drawBar(); }, mapSoundOn() ? 'is-active' : '');
        bar.append(dangerBtn, scenes, quick, sound);
        if (watched) return;
        const mine = board.phase === 'player';
        const autoBtn = button('Auto', 'Your side fights by itself until you switch this off.', () => { auto = !auto; sel = null; refresh(); if (auto && !busy) runAuto(); }, auto ? 'is-active' : '');
        const end = button('End turn', 'Everyone who has not acted stays where they are.', () => { if (!busy && !auto) finishPhase(); });
        end.disabled = busy || auto || !mine;
        const yieldBtn = button(state.mode === 'spar' ? 'Yield' : 'Fall back', 'Your side gives up the field: this counts as a loss. Asks once more.', () => {
            if (busy) return;
            if (!yieldBtn.sure) { yieldBtn.sure = true; yieldBtn.textContent = 'Sure?'; return; }
            concede(state, 'player', state.mode === 'spar' ? 'Your side yields.' : 'Your side falls back.');
            sel = null;
            ctx.onTurn(null);
            refresh();
            ctx.onIdle();
        });
        yieldBtn.disabled = busy;
        bar.append(autoBtn, end, yieldBtn);
    }

    /* ---- showing a turn ------------------------------------------------------ */

    /** A sound of this fight. A turn still being shown when the fight is left or its window closed makes no more of them. */
    const hear = (names, how) => { if (!gone && !paused) playMapSound(names, how); };

    async function walk(id, path) {
        hear(stepNames(state.fighters[id]), { ms: path.length * 170 + 250 });
        for (const at of path.slice(1)) { putAt(id, at); await nap(170); }
    }

    function floatText(host, text, className) {
        const n = el('span', `wk-map-float ${className}`, text);
        host.append(n);
        setTimeout(() => n.remove(), 900);
    }

    /** The change one event makes, onto the health that is shown. Returns what to write over the one it happened to. */
    function apply(e) {
        const word = [];
        if (e.release) return [[e.actor, `${e.form}!`, 'is-crit is-word']];
        if (e.moved) return [[e.target, `${e.label}!`, 'is-heal is-word']];
        if (e.support && !(e.healed > 0)) return [[e.target, e.again ? 'Again!' : e.buffs.length > 2 ? 'All up!' : e.buffs.map(b => `${b.name} +${b.n}`).join(' '), 'is-heal is-word']];
        if (e.flee) return e.cutDown ? word : [[e.actor, e.escaped ? 'Got away' : 'Caught', 'is-miss']];
        const hit = state.fighters[e.target];
        if (hit && e.taken > 0 && e.pool === poolRole(hit)) health[e.target] = Math.max(0, health[e.target] - e.taken);
        if (hit && e.taken > 0) word.push([e.target, `${Math.max(1, Math.round((e.taken / Math.max(1, hit.view.pools[e.pool]?.max || 1)) * 100))}`, e.band === 'crit' ? 'is-crit' : 'is-hurt']);
        if (e.poisoned) word.push([e.target, 'Poisoned!', 'is-miss is-word']);
        if (e.cured) word.push([e.target, 'Poison gone', 'is-heal is-word']);
        if (e.bound) word.push([e.target, 'Bound!', 'is-miss is-word']);
        if (e.seized) word.push([e.target, 'Seized!', 'is-miss is-word']);
        if (e.freed) word.push([e.freed, 'Free!', 'is-heal is-word']);
        if (e.cut > 0) word.push([e.target, e.opened ? `${e.weakName[0].toUpperCase()}${e.weakName.slice(1)} open!` : `Cut ${e.cuts}/${e.need}`, e.opened ? 'is-crit is-word' : 'is-hurt is-word']);
        if (e.taken > 0 || e.cut > 0) { /* said above */ } else if (e.body && e.band !== 'miss' && e.band !== 'stalemate') word.push([e.target, e.weak ? 'Covered' : 'Glances off', 'is-miss']);
        else if (hit && e.target !== e.actor && !e.guard && !e.tool && !e.support) word.push([e.target, e.blocked > 0 ? 'Blocked' : e.evaded ? 'Dodged' : 'Miss', 'is-miss']);
        const gain = (id, n) => {
            if (!(n > 0) || poolRole(state.fighters[id]) !== 'health') return;
            health[id] = Math.min(maxOf(id), health[id] + n);
            word.push([id, `+${Math.max(1, Math.round((n / maxOf(id)) * 100))}`, 'is-heal']);
        };
        gain(e.target, e.healed);
        gain(e.actor, e.drained);
        return word;
    }

    /** What is heard as a weapon is swung, and what is seen and heard as it lands. `spot(id)` is where a fighter is shown. */
    const swing = (e) => hear(swingNames(e, state.fighters[e.actor]));
    function land(e, spot, mirrored) {
        const names = hitNames(e, state.fighters[e.actor]);
        const at = spot(e.target);
        // A ward that caught the blow is seen on the one it protects, if it has a picture of its own.
        const ward = at && (e.passives || []).find(n => effectFor([n], 'effect'));
        if (ward) showEffect(at, [ward], { ms: 1 / speed, mirrored: !mirrored });
        if (at && (isBlow(e) || e.healed > 0 || e.mended > 0 || e.poison || e.recoil || e.release || (e.target === e.actor && (e.braced > 0 || e.evading > 0)))) { showEffect(at, names, { ms: 1 / speed, mirrored }); hear(names); }
        else if (e.moved) for (const m of e.moved) hear(stepNames(state.fighters[m.id]), { ms: 400 });
        else if (e.support) hear([e.again ? 'dance' : 'rally']);
        else if (e.guard) hear(['defend']);
        else if (e.tool) hear([e.toolType === 'stun' && e.landed ? 'stun' : e.toolType === 'smoke' || e.toolType === 'blind' ? 'smoke' : e.toolType === 'damage' ? 'fire crit' : 'miss']);
        if (e.opened) setTimeout(() => { if (gone) return; hear(['weak open', 'crit']); if (at) showEffect(at, ['weak open'], { ms: 1 / speed }); }, 200 / speed);
        if (e.bound) setTimeout(() => { if (!gone) hear(['bound']); }, 260 / speed);
        // Heard once as somebody of yours falls to a quarter of their health, not at every blow after it.
        const f = state.fighters[e.target];
        const quarter = maxOf(e.target) / 4;
        if (f?.side === 'player' && !e.down && e.taken > 0 && e.pool === poolRole(f) && health[e.target] > quarter && health[e.target] - e.taken <= quarter) setTimeout(() => { if (!gone) hear(['low health']); }, 500 / speed);
        if (e.down) setTimeout(() => { if (!gone) hear(downNames(f)); }, 380 / speed);
    }

    /** Whether a blow is shot or cast from where they stand, and what flies. */
    const shotIn = (e) => {
        const [from, to] = [board.units[e.actor], board.units[e.target]];
        return isBlow(e) ? shotOf(e, state.fighters[e.actor], Boolean(from && to) && Math.abs(from.x - to.x) + Math.abs(from.y - to.y) > 1) : null;
    };
    async function shoot(e, shot, host, a, b, size) {
        showPose(a, people[e.actor], 'attack', { ms: DRAW_MS / speed });
        await nap(LEAVES_MS);
        if (gone) return;
        swing(e);
        showShot(host, a, b, shot, { ms: 1 / speed, size });
        await nap(ARRIVES_MS);
    }

    const isBlow = (e) => e.target && e.actor && e.target !== e.actor && !e.skip && !e.guard && !e.tool && !e.passive && !e.support;

    /** Two fighters close up: each blow lunges, lands and takes its share of health. */
    async function playScene(turn, events) {
        const first = events.find(isBlow);
        const pair = [first.actor, first.target].sort((a, b) => (people[a].side === 'player' ? -1 : 1) - (people[b].side === 'player' ? -1 : 1));
        scene.replaceChildren();
        scene.style.backgroundImage = map.scene ? `url("${map.scene}")` : '';
        scene.classList.toggle('is-drawn', !map.scene);
        scene.classList.toggle('is-afar', events.some(shotIn));
        const actors = {};
        pair.forEach((id, i) => {
            const spot = el('div', `wk-map-actor is-${i ? 'right' : 'left'}`);
            const body = el('div', 'wk-map-actorbody');
            showPose(body, people[id], 'ready', { loop: true });
            const plate = el('div', `wk-map-plate is-${people[id].side} is-${i ? 'right' : 'left'}`);
            const num = el('b', '');
            const fill = el('span', 'wk-map-hpfill');
            const track = el('span', 'wk-map-hptrack');
            track.append(fill);
            plate.append(el('span', '', people[id].name), num, track);
            spot.append(body);
            scene.append(spot, plate);
            actors[id] = { spot, body, show: () => { const p = percent(health[id], maxOf(id)); num.textContent = String(p); fill.style.width = `${p}%`; } };
            actors[id].show();
        });
        const ribbon = el('div', 'wk-map-ribbon');
        scene.append(ribbon);
        scene.classList.add('is-on');
        await nap(260);
        for (const e of events) {
            if (gone) return;
            await ctx.cutIn({ actor: state.fighters[e.actor], events: [e] });
            const a = actors[e.actor];
            const b = actors[e.target];
            const blow = isBlow(e);
            ribbon.textContent = e.counter ? `${people[e.actor].name} answers` : e.follow ? 'Again!' : e.label || '';
            ribbon.classList.toggle('is-on', Boolean(ribbon.textContent));
            const shot = blow && a && b ? shotIn(e) : null;
            if (shot) await shoot(e, shot, scene, a.body, b.body, scene.clientWidth * 0.62);
            else if (blow && a) {
                showPose(a.body, people[e.actor], 'attack', { ms: 520 / speed });
                a.spot.classList.add('is-lunge');
                swing(e);
                await nap(280);
            }
            land(e, (id) => actors[id]?.spot, e.actor === pair[1]);
            for (const [id, text, look] of apply(e)) if (actors[id]) floatText(actors[id].spot, text, look);
            for (const x of Object.values(actors)) x.show();
            if (blow && b && e.taken > 0) { showPose(b.body, people[e.target], 'hurt'); b.spot.classList.add('is-struck'); }
            await nap(420);
            a?.spot.classList.remove('is-lunge');
            b?.spot.classList.remove('is-struck');
            if ((e.down || e.escaped) && b) { b.spot.classList.add('is-fallen'); await nap(420); } else if (b) showPose(b.body, people[e.target], 'ready', { loop: true });
            if (a) showPose(a.body, people[e.actor], 'ready', { loop: true });
            await nap(120);
        }
        await nap(260);
        scene.classList.remove('is-on');
    }

    /** The same on the map itself: a nudge towards the target, and the number over it. */
    async function playSmall(events) {
        for (const e of events) {
            if (gone) return;
            await ctx.cutIn({ actor: state.fighters[e.actor], events: [e] });
            const a = pieces[e.actor];
            const b = pieces[e.target];
            const shot = a && b ? shotIn(e) : null;
            if (shot) await shoot(e, shot, field, a.body, b.body, a.piece.clientWidth * 2.2);
            else if (a && b && isBlow(e)) {
                const from = board.units[e.actor];
                const to = board.units[e.target];
                a.body.animate([{ translate: '0 0' }, { translate: `${Math.sign(to.x - from.x) * 35}% ${Math.sign(to.y - from.y) * 35}%` }, { translate: '0 0' }], { duration: 260 / speed });
                showPose(a.body, people[e.actor], 'attack', { ms: 260 / speed });
                swing(e);
                await nap(140);
            }
            land(e, (id) => pieces[id]?.piece, b && a && board.units[e.actor].x > board.units[e.target].x);
            for (const m of e.moved || []) putAt(m.id, m.to);
            for (const [id, text, look] of apply(e)) { floatText(pieces[id].piece, text, look); drawHealth(id); }
            if (b && (e.down || e.escaped)) b.piece.classList.add('is-gone');
            await nap(330);
            if (a) showPose(a.body, people[e.actor], 'idle', { loop: true });
        }
    }

    /** Everybody else an attack caught, all at once: it is one blow. */
    async function playCaught(events) {
        for (const e of events) {
            const b = pieces[e.target];
            land(e, (id) => pieces[id]?.piece, board.units[e.actor].x > board.units[e.target].x);
            for (const [id, text, look] of apply(e)) { floatText(pieces[id].piece, text, look); drawHealth(id); }
            if (e.taken > 0) showPose(b.body, people[e.target], 'hurt', { ms: 420 / speed });
            if (e.down) b.piece.classList.add('is-gone');
        }
        await nap(620);
        for (const e of events) if (!e.down && !gone) showPose(pieces[e.target].body, people[e.target], 'idle', { loop: true });
    }

    /** Poison and healing weapons as a phase opens, on everybody at once. */
    async function playOpened(events) {
        if (!events.length || gone) return;
        for (const e of events) {
            land(e, (id) => pieces[id]?.piece, false);
            for (const [id, text, look] of apply(e)) { floatText(pieces[id].piece, text, look); drawHealth(id); }
        }
        await nap(700);
    }

    /** Shows a settled turn: the walk, then the blows. The health shown before it is what was there before it. */
    async function show(turn, path) {
        for (const x of Object.values(tiles)) x.classList.remove('is-move', 'is-strike', 'is-goal', 'is-area');
        for (const x of Object.values(pieces)) x.piece.classList.remove('is-target', 'is-picked', 'is-caught');
        line.setAttribute('points', '');
        if (path?.length > 1) await walk(turn.actor.id, path);
        const events = turn.events.filter(e => !e.skip);
        if (!events.length) return;
        // The close-up is of the two who fight; the others it caught are shown on the map, where they stand.
        const caught = events.filter(e => e.splash);
        const blows = events.filter(e => !e.splash);
        if (ctx.scenes.get() && blows.some(isBlow)) await playScene(turn, blows);
        else await playSmall(blows);
        if (caught.length && !gone) await playCaught(caught);
    }

    async function announce(text, side) {
        banner.textContent = text;
        banner.className = `wk-map-banner is-on is-${side}`;
        await nap(950);
        banner.classList.remove('is-on');
    }

    /** Runs something that takes time; taps wait until it is over. */
    async function during(work) {
        if (busy || gone) return;
        busy = true;
        drawArrows();
        drawBar();
        acts.replaceChildren();
        try { await work(); } catch (err) { console.warn('[Worldkit] the battle map stumbled', err); scene.classList.remove('is-on'); } finally {
            busy = false;
            if (!gone) { refresh(); ctx.onIdle(); }
        }
    }

    async function settle(turn, path) {
        ctx.onTurn(turn);
        await show(turn, path);
        if (gone) return;
        sync();
        ctx.afterTurn(turn);
        if (state.over) hear([watched || state.over.loser === 'foe' ? 'victory' : 'defeat']);
        if (state.over) await announce(state.over.loser === 'foe' ? (watched ? 'Team A wins' : 'Victory!') : (watched ? 'Team B wins' : 'Defeat'), state.over.loser === 'foe' ? 'player' : 'foe');
    }

    const phaseName = () => (watched ? (board.phase === 'player' ? 'Team A' : 'Team B') : board.phase === 'player' ? 'Your phase' : 'Enemy phase');

    async function nextPhase() {
        endPhase(state, board);
        ctx.onTurn(null);
        if (state.over || gone) return;
        await playOpened(board.opened);
        if (gone) return;
        sync();
        paintTiles();
        drawInfo();
        hear([`phase ${board.phase}`]);
        await announce(`${phaseName()} · Turn ${board.turn}`, board.phase);
    }

    /** One computer-run turn, and the phase handed over after the last. */
    async function computerTurn() {
        const out = autoStep(type, state, board);
        if (!out) { await nextPhase(); return; }
        await settle({ actor: out.actor, events: out.events }, out.path);
        if (!state.over && !gone && out.phaseOver) await nextPhase();
    }

    /** Lets the computer play until it is the player's to steer again. */
    async function computerRuns() {
        while (!state.over && !gone && (board.phase === 'foe' || auto)) { await computerTurn(); await nap(120); }
    }

    const finishPhase = () => during(async () => { sel = null; await nextPhase(); await computerRuns(); });
    const runAuto = () => during(computerRuns);

    /** The selected fighter's turn, as chosen. */
    function commit(order) {
        if (!sel || busy) return;
        const { id, at } = sel;
        const out = actOnMap(type, state, board, id, { to: at, ...order });
        if (!out.ok) { ctx.warn(out.reason); return; }
        if (out.free) {
            // A release: they stay picked, where they were set to go, and still have their turn.
            const kept = { ...sel, key: null, targetId: null };
            during(async () => { await settle({ actor: state.fighters[id], events: out.events }); if (!state.over && !gone) sel = kept; });
            return;
        }
        sel = null;
        // They are already shown where they were set to go, so there is no walk to play.
        during(async () => {
            await settle({ actor: state.fighters[id], events: out.events });
            if (state.over || gone) return;
            if (out.phaseOver) await nextPhase();
            await computerRuns();
        });
    }

    function strike() {
        const a = sel?.targetId && strikeFor(sel.targetId);
        if (a) commit({ action: a.key, targetId: sel.targetId });
    }

    /* ---- taps and drags ------------------------------------------------------ */

    const tileUnder = (ev) => {
        const r = field.getBoundingClientRect();
        const x = Math.floor(((ev.clientX - r.left) / r.width) * COLS);
        const y = Math.floor(((ev.clientY - r.top) / r.height) * ROWS);
        return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
    };
    /** Who is on a tile as shown: the selected fighter counts where they are set to stand. */
    const whoAt = (t) => {
        if (sel && sel.at.x === t.x && sel.at.y === t.y) return sel.id;
        const u = unitAt(state, board, t.x, t.y);
        return u && u.id !== sel?.id ? u.id : null;
    };

    function tap(t) {
        if (busy || state.over) return;
        const id = whoAt(t);
        if (sel && id === sel.id) { if (keyOf(t.x, t.y) === keyOf(board.units[id].x, board.units[id].y)) drop(); else { sel.at = { x: board.units[id].x, y: board.units[id].y }; sel.targetId = null; refresh(); } return; }
        if (sel && id && state.fighters[id].side === 'foe') {
            if (sel.targetId === id) { strike(); return; }
            if (aim(id)) return;
            if (sel.key) { refresh(); return; }   // too far for the chosen attack: it stays chosen, and the line above says so
        }
        if (id && steerable(id)) { pick(id); return; }
        if (id) { const same = looked === id; sel = null; looked = same ? null : id; refresh(); return; }
        if (sel?.reach.get(keyOf(t.x, t.y))?.stop) { sel.at = t; sel.targetId = null; refresh(); return; }
        drop();
    }

    let drag = null;
    field.addEventListener('pointerdown', (ev) => {
        if (ev.button > 0) return;
        const t = ev.target.closest('.wk-map-result') ? null : tileUnder(ev);
        if (!t) return;
        const id = whoAt(t);
        drag = { t, id: id && steerable(id) ? id : null, moved: false, last: keyOf(t.x, t.y) };
        if (drag.id) field.setPointerCapture(ev.pointerId);
    });
    field.addEventListener('pointermove', (ev) => {
        if (!drag?.id) return;
        const t = tileUnder(ev);
        if (!t || keyOf(t.x, t.y) === drag.last) return;
        drag.last = keyOf(t.x, t.y);
        if (!drag.moved) { drag.moved = true; if (sel?.id !== drag.id) pick(drag.id); }
        const u = unitAt(state, board, t.x, t.y);
        if (u && state.fighters[u.id].side === 'foe') { aim(u.id); return; }
        sel.targetId = null;
        if (sel.reach.get(drag.last)?.stop) sel.at = t;
        refresh();
    });
    field.addEventListener('pointerup', (ev) => {
        const d = drag;
        drag = null;
        const t = tileUnder(ev);
        if (!d || !t) return;
        if (!d.moved) { tap(t); return; }
        // Let go over a foe: strike. Over the ground: they stand there, and what to do next is still open.
        const u = unitAt(state, board, t.x, t.y);
        if (sel?.targetId && u?.id === sel.targetId) strike();
    });
    field.addEventListener('pointercancel', () => { drag = null; });
    // The keyboard: the arrows move a marker, Enter taps it, Escape lets go.
    const cursor = { x: 2, y: ROWS - 1 };
    field.tabIndex = 0;
    field.setAttribute('role', 'application');
    field.setAttribute('aria-label', 'Battle map. Arrow keys move the marker, Enter picks, Escape cancels.');
    const mark = () => { for (const t of Object.values(tiles)) t.classList.remove('is-cursor'); tiles[keyOf(cursor.x, cursor.y)].classList.add('is-cursor'); };
    field.addEventListener('keydown', (ev) => {
        if (ev.target !== field) return;   // a button in the result box has its own keys
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
        if (step) {
            cursor.x = Math.max(0, Math.min(COLS - 1, cursor.x + step[0]));
            cursor.y = Math.max(0, Math.min(ROWS - 1, cursor.y + step[1]));
            mark();
        } else if (ev.key === 'Enter' || ev.key === ' ') { mark(); tap({ ...cursor }); } else if (ev.key === 'Escape' && (sel || looked)) drop();
        else return;
        ev.preventDefault();
        ev.stopPropagation();
    });

    refresh();
    if (!watched) during(async () => { await announce(`${phaseName()} · Turn ${board.turn}`, board.phase); if (!waiting(state, board).length) await nextPhase(); await computerRuns(); });

    return {
        root,
        busy: () => busy,
        /** Puts how the fight ended over the field. */
        result: (node) => { field.querySelector('.wk-map-result')?.remove(); node.classList.add('wk-map-result'); field.append(node); },
        /** A watched fight: one turn. */
        step: () => during(computerTurn),
        /** A watched fight: everything at once, nothing shown. */
        finish: () => { if (busy) return false; playOut(type, state, board); ctx.onTurn(null); refresh(); ctx.onIdle(); return true; },
        pause: () => { paused = true; auto = false; stopMapSounds(); },
        resume: () => { paused = false; if (!busy) refresh(); },
        destroy: () => { gone = true; stopMapSounds(); root.remove(); },
    };
}

/* ---- choosing a battlefield ------------------------------------------------------------ */

/** The class of a tile of this ground. */
export const tileClass = (c) => `wk-map-tile is-g-${{ '#': 'wall', '.': 'open' }[c] || c}`;

/**
 * The battlefield on the setup screen: everybody on the tile they will start from, each a button, and a + where the next
 * one of a side would stand.
 * @param {object} o
 * @param {object|null} o.state   the fight as it would start (it is only looked at), or null while one side is empty
 * @param {object|null} o.map     null for a fight without a map
 * @param {string} o.shown        whose panel is open; '+player' or '+foe' while adding
 * @param {(id: string) => { names: string[], portrait: string }} o.person
 * @param {(id: string) => void} o.onPick
 * @param {{ player: Function|null, foe: Function|null }} o.add
 * @param {{ id: string, name: string }|null} o.alone  who stands there when there is no state
 */
export function setupBoard({ type, state, map, shown, person, onPick, add, alone }) {
    const rows = normalizeRows(map?.rows);
    const units = state ? createBoard(state, { id: map?.id, rows }).units : {};
    const field = el('div', `wk-map-field is-setup${map ? '' : ' is-none'}`);
    if (map) paintGround(field, map);
    for (const c of rows.join('')) field.append(el('span', tileClass(c)));
    const place = (node, at) => { node.style.left = `${(at.x / COLS) * 100}%`; node.style.top = `${(at.y / ROWS) * 100}%`; node.style.zIndex = String(10 + at.y); field.append(node); };
    const figure = (id, name, side, at, f) => {
        const p = person(id);
        const b = button('', '', () => onPick(id), `wk-map-unit is-${side}${shown === id ? ' is-picked' : ''}`);
        b.classList.remove('menu_button');
        b.setAttribute('aria-label', `${name}: change weapon and tools`);
        b.setAttribute('aria-pressed', String(shown === id));
        const body = el('span', 'wk-map-body');
        showPose(body, { name, words: p.words, portrait: p.portrait, style: f ? weaponStyle(f) : 'fists', side: f?.side, names: f ? figuresOf(f, p.names.slice(1)) : [name] }, 'idle', { loop: true });
        b.append(body);
        if (f) b.append(el('span', 'wk-map-icon', ICONS[weaponStyle(f)]));
        const badge = f && unitBadge(type, f.view);
        if (badge) b.append(badge);
        if (f?.boss) b.append(bossTag());
        b.append(el('span', 'wk-map-name', name));
        place(b, at);
    };
    if (alone) { units[alone.id] = { ...nextSpot(rows, {}, 'player') }; figure(alone.id, alone.name, 'player', units[alone.id], null); }
    else for (const u of Object.values(units)) figure(u.id, state.fighters[u.id].name, state.fighters[u.id].side, u, state.fighters[u.id]);
    for (const side of ['player', 'foe']) {
        const at = add[side] && nextSpot(rows, units, side);
        if (!at) continue;
        const b = button('+', side === 'player' ? 'Add somebody to this side' : 'Add somebody to the far side', add[side], `wk-map-add is-${side}${shown === `+${side}` ? ' is-picked' : ''}`);
        b.classList.remove('menu_button');
        b.setAttribute('aria-label', b.title);
        place(b, at);
    }
    return field;
}
