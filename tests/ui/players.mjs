/**
 * A player for the drill screens that uses the device's own controls: keys on desktop, taps, swipes and drags on a phone. It reads
 * the run to know where the next mark is, as a person reads the screen, and acts at a good moment.
 */
export function makePlayer(t, win, moveView) {
    const main = () => win.main;
    const stage = () => main().querySelector('.snpc-drill-stage');
    /** Waits for the next live round. */
    function untilLive(run, limit = 4000) { for (let i = 0; i < limit / 16 && !run.over; i++) { if (run.phase === 'live') return; t.advance(16); } }

    /** Plays one round of each move as a real player would, with the device's own input: keys on desktop, taps and swipes on a phone. */
    function playRound(run) {
        const phone = t.device === 'phone';
        if (run.mechanic === 'beat') {
            const n = run.beat.notes.find(x => !x.judged && !x.ghost);
            if (!n) { t.advance(16); return; }
            while (run.t < n.hitAt - 4 && !run.over) t.advance(4);
            if (phone) t.tap(main().querySelectorAll('.snpc-drill-lane')[n.lane], { hold: 1 });
            else t.key(run.beat && moveView(run).lanes === 3 ? ['ArrowLeft', 'ArrowDown', 'ArrowRight'][n.lane] : n.lane === 0 ? 'ArrowLeft' : 'ArrowRight');
            return;
        }
        untilLive(run);
        if (run.over) return;
        const v = moveView(run);
        if (run.mechanic === 'popup') {
            if (phone) t.tap(main().querySelectorAll('.snpc-drill-cell')[v.cells.find(c => c.kind === 'mark').cell], { hold: 1 });
            else t.key(`Digit${v.cells.find(c => c.kind === 'mark').cell + 1}`);
        } else if (run.mechanic === 'swipe') {
            while (run.cur.at < run.cur.window * 0.7 - 8) t.advance(4);
            const d = moveView(run).dir;
            if (phone) {
                const vec = { up: [0, -0.3], down: [0, 0.3], left: [-0.3, 0], right: [0.3, 0] }[d];
                t.drag(stage(), [[0.5, 0.5], [0.5 + vec[0], 0.5 + vec[1]]], { stepMs: 2 });
            } else t.key({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[d]);
        } else if (run.mechanic === 'sigil') {
            const pts = v.points.filter(p => !p.decoy).sort((a, b) => a.n - b.n);
            if (phone) t.drag(stage(), pts.map(p => [p.x, p.y]), { stepMs: 8 });
            else for (const p of pts) t.key(`Digit${p.n}`);
        } else if (run.mechanic === 'track') {
            const st = stage();
            st.__rect = { left: 0, top: 0, width: 560, height: 350, right: 560, bottom: 350, x: 0, y: 0 };
            if (phone) {
                const m = moveView(run).mark;
                t.tap(st, { x: m.x, y: m.y, hold: 1 });
            } else {
                // Steer the crosshair with the arrow keys onto the target, then shoot with Space. The aim is only drawn on the canvas,
                // so the player keeps count of where the keys have taken it (0.8 of the range a second).
                const at = run.__aim ||= { x: 0.5, y: 0.5 };
                for (let i = 0; i < 400 && !run.over; i++) {
                    const m = moveView(run).mark;
                    if (!m) return;
                    const dx = m.x - at.x;
                    const dy = (m.y - at.y) * run.range.aspect;
                    if (Math.hypot(dx, dy) < m.r * 0.6) break;
                    const across = Math.abs(dx) > Math.abs(dy);
                    const code = across ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp');
                    t.fire(t.document.body, 'keydown', { code, key: code });
                    const from = run.t;
                    t.advance(16);
                    t.fire(t.document.body, 'keyup', { code, key: code });
                    const step = 0.8 * (run.t - from) / 1000;
                    if (across) at.x = Math.min(1, Math.max(0, at.x + Math.sign(dx) * step)); else at.y = Math.min(1, Math.max(0, at.y + Math.sign(dy) * step / run.range.aspect));
                }
                t.key('Space', { target: t.document.body });
            }
        } else if (run.mechanic === 'target') {
            while (Math.abs(moveView(run).mark - moveView(run).center) > run.cur.width / 8 && !run.over && run.phase === 'live') t.advance(2);
            if (phone) t.tap(main().querySelector('.snpc-act-bigtap'), { hold: 1 }); else t.key('Space');
        }
    }

    return { untilLive, playRound };
}
