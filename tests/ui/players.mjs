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
                // Steer the crosshair with the arrow keys onto the target, then shoot with Space.
                const cross = main().querySelector('.snpc-drill-cross');
                const held = new Set();
                const want = (code, on) => {
                    if (on && !held.has(code)) { held.add(code); t.fire(t.document.body, 'keydown', { code, key: code }); }
                    if (!on && held.has(code)) { held.delete(code); t.fire(t.document.body, 'keyup', { code, key: code }); }
                };
                for (let i = 0; i < 400 && run.phase === 'live' && !run.over; i++) {
                    const v = moveView(run);
                    if (!v.mark) break;
                    const cx = parseFloat(cross.style.left) / 100;
                    const cy = parseFloat(cross.style.top) / 100;
                    const dx = v.mark.x - cx;
                    const dy = (v.mark.y - cy) * 0.625;
                    if (Math.hypot(dx, dy) < v.r * 0.35) break;
                    const tol = v.r * 0.2;
                    want('ArrowRight', dx > tol); want('ArrowLeft', dx < -tol); want('ArrowDown', dy > tol); want('ArrowUp', dy < -tol);
                    t.advance(16);
                }
                for (const code of [...held]) want(code, false);
                if (run.phase === 'live') t.key('Space', { target: t.document.body });
            }
        } else if (run.mechanic === 'target') {
            while (Math.abs(moveView(run).mark - moveView(run).center) > run.cur.width / 8 && !run.over && run.phase === 'live') t.advance(2);
            if (phone) t.tap(main().querySelector('.snpc-act-bigtap'), { hold: 1 }); else t.key('Space');
        }
    }

    return { untilLive, playRound };
}
