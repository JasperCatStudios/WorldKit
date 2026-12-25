import { step, nextGoal, PW, PH } from '../../src/activity-quest-core.js';
/** A player for Quest Run: looks about two seconds ahead, tries many ways to press the buttons, and takes the best. Tests only. */
const MOVES = [[1, 0, 0], [1, 1, 0], [1, 0, 1], [1, 1, 1], [0, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [-1, 1, 0], [-1, 0, 1], [-1, 1, 1]].map(([x, jump, act]) => ({ x, jump: Boolean(jump), act: Boolean(act) }));
function copy(q) {
    const marks = q.marks.map(m => ({ ...m }));
    return { ...q, grid: q.grid, own: false, p: { ...q.p }, was: q.was, marks, line: q.line.map(m => marks[q.marks.indexOf(m)]), foes: q.foes.map(f => (Math.abs(f.x - q.p.x) < 25 ? { ...f } : f)), things: q.things, shots: q.shots.map(s => ({ ...s })), trail: q.trail.slice(-3), gas: q.gas.map(g => ({ ...g })), flags: q.flags.map(f => ({ ...f })), relic: q.relic && { ...q.relic }, goal: { ...q.goal }, back: { ...q.back }, events: [] };
}
const cost = (q, start) => {
    if (q.over) return q.won ? -1e6 + q.clock : 1e6;
    const done = q.marks.filter(m => m.state === 'done').length - start.done + (q.relic?.taken && !start.relic ? 1 : 0);
    const g = nextGoal(q); const dx = Math.abs(q.p.x + PW / 2 - g.x); const dy = g.y - (q.p.y + PH);
    return (start.hearts - q.hearts) * 400 - done * 300 + dx + (dx < 12 ? Math.abs(dy) * (12 - dx) / 11 : 0) + (q.p.y > 10 ? 40 : 0) - (q.p.ground ? 0.6 : 0) - q.tank * 0.5 - Math.min(0.5, Math.max(0, ...q.marks.filter(m => m.state === 'wait').map(m => m.rite))) * 12;
};
/** The buttons for the next `hold` seconds. */
export function pilot(q, { width = 40, depth = 13, hold = 0.12 } = {}) {
    const start = { done: q.marks.filter(m => m.state === 'done').length, hearts: q.hearts, relic: Boolean(q.relic?.taken) };
    let beam = [{ q, first: null, cost: 0 }]; let best = null;
    for (let d = 0; d < depth; d++) {
        const seen = new Map();
        for (const b of beam) {
            if (b.q.over) { if (!best || b.cost < best.cost) best = b; continue; }
            for (const m of MOVES) {
                const c = copy(b.q); const broke = m.act || c.shots.length || c.p.swing; if (broke) c.grid = c.grid.map(col => col.slice()); c.things = [];
                step(c, m, hold / 2); step(c, m, hold / 2);
                const k = `${Math.round(c.p.x * 2)},${Math.round(c.p.y * 2)},${Math.round(c.p.vy / 5)},${Math.round(c.p.vx / 6)},${c.was.jump ? 1 : 0}${c.was.act ? 1 : 0}${c.p.hook ? 1 : 0}`;
                const n = { q: c, first: b.first || m, cost: cost(c, start) + d * 0.02 }; const old = seen.get(k);
                if (!old || n.cost < old.cost) seen.set(k, n);
            }
        }
        beam = [...seen.values()].sort((a, b) => a.cost - b.cost).slice(0, width);
        if (!beam.length) break;
    }
    if (beam[0] && (!best || beam[0].cost < best.cost)) best = beam[0];
    return best?.first || MOVES[0];
}
/** Plays a whole run. */
export function fly(q, { limit = 240, ...how } = {}) {
    const log = [];
    while (!q.over && q.clock < limit) { const m = pilot(q, how); for (const e of [...step(q, m, 0.06), ...step(q, m, 0.06)]) log.push({ ...e, clock: +q.clock.toFixed(1), at: +q.p.x.toFixed(1) }); }
    return log;
}
