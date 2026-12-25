import { H, clamp, lerp, base, tell, speak, gain, slip } from './kit.js';
/**
 * Devil Training. The student and the devil circle a seal, always across from each other: one move steers both. Shadows run at the seal from
 * the edge of the hall; whoever stands in the way cuts them down. Two cut at once is fighting in step. Cuts fill the Union: a tap on the
 * action button, and the two are one for a while, fly to the pointer (or to the nearest foe) and break what the blades cannot.
 * Normal and Hard give a reason to let go: circling without a rest wears the leash thin until the devil breaks loose, curse signs on the ring
 * have to be waited out, and a cut made standing still fills the Union faster. The last lesson is the teacher in person. One button does it all: hold to circle, tap for the Union.
 */
export const RING = 122, FAR = 232, SEAL = 34, TAP = 0.17, UNION = 5;
const TAU = Math.PI * 2, wrap = (a) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export const place = (s, a, d) => ({ x: s.cx + Math.cos(a) * d, y: s.cy + Math.sin(a) * d * 0.94 });
/** The leash: how far (in radians) the pair may circle without a rest, and how often a curse sign comes. Relaxed has neither. */
export const LEASH = { normal: { far: 7.2, every: 6.5, stay: 1.7 }, hard: { far: 6.2, every: 5.5, stay: 1.6 } };
export const training = {
    make(o) {
        const s = base('training', o), r = s.rng; Object.assign(s, { cx: s.W / 2, cy: 298, a: Math.PI, foes: [], union: 0, one: 0, x: 0, y: 0, held: 0, lesson: 0, nacht: null, cuts: [], told: false, seal: 1, leash: LEASH[o.level], strain: 0, loose: 0, still: 0, signs: [], signIn: 2.5 });
        // The plan: [when, kind, angle]. Relaxed has more time between them.
        const plan = []; let t = 2, n = 0; const add = (kind, a, wait) => { plan.push({ n: n++, at: t, kind, a }); t += wait; }, gap = 1 / Math.sqrt(s.lv.pace);
        const pair = (a, wait) => { add('hound', a, 0); add('hound', a + Math.PI, wait); }; let a = r() * TAU; const turn = (by) => (a += (r() < 0.5 ? -1 : 1) * by);
        for (let i = 0; i < 6; i++) { turn(0.6 + r() * 0.7); add('hound', a, 1.7 * gap); } pair(turn(0.9), 2.4 * gap); pair(turn(1), 2.6 * gap); s.second = t; t += 1.4;
        pair(turn(1), 2.1 * gap); for (let i = 0; i < 3; i++) { add('hound', turn(0.8), 1.15 * gap); } add('brute', turn(1), 3.6 * gap); pair(turn(1), 1.9 * gap); pair(turn(0.8), 2.2 * gap); add('brute', turn(1.2), 1.8 * gap); pair(turn(1), 2 * gap); add('hound', turn(0.7), 1.2 * gap); pair(turn(0.9), 3 * gap);
        s.third = t + 1; s.plan = plan; s.life = 6; s.total = plan.length + s.life; s.gap = gap; return s;
    },
    ready: (s) => s.union >= 1 && !s.one,
    /** Everybody who fights: one or two bodies. */
    bodies: (s) => (s.one ? [{ x: s.x, y: s.y }] : [0, 1].map(i => ({ ...place(s, s.a + i * Math.PI, RING), i }))),
    step(s, dt, i) {
        const T = training; s.fresh = false;
        /* ---- the hands */
        if (i.press) s.held = 0; if (i.hold) s.held += dt; const tap = i.letGo && s.held < TAP;
        if (tap || (i.hit && T.ready(s) && Math.hypot(i.x - s.cx, i.y - s.cy) < SEAL + 24)) {
            if (T.ready(s)) { s.one = UNION * Math.sqrt(s.lv.room); s.most = s.one; s.union = 0; s.x = s.cx; s.y = s.cy; s.told = true; tell(s, 'union', { x: s.cx, y: s.cy }); speak(s, 'Devil Union! It will not last, so go for the big ones.'); }
        }
        const was = s.a; s.loose = Math.max(0, s.loose - dt); const own = i.turn || (i.hold && s.held >= TAP ? 1 : 0); if (own) s.keys = true; else if (i.moved) s.keys = false;
        if (s.loose) s.a = wrap(s.a + 9 * dt * (s.loose / 1.1)); else if (own) s.a = wrap(s.a + own * 3.6 * s.lv.pace ** 1.2 * dt);
        else if (!s.keys && i.over) { const d = Math.hypot(i.x - s.cx, i.y - s.cy); if (d > 22) { let by = wrap(Math.atan2((i.y - s.cy) / 0.94, i.x - s.cx) - s.a); s.a = wrap(s.a + clamp(by, -8.5 * dt, 8.5 * dt)); } }
        /* ---- the leash: a reason to let go */
        const L = s.leash; if (L) {
            const by = Math.abs(wrap(s.a - was)); s.still = by < 0.4 * dt ? s.still + dt : 0; if (s.one || s.loose) s.strain = 0; else if (by >= 0.4 * dt) s.strain += by / L.far; else s.strain = Math.max(0, s.strain - dt * 1.7);
            if (s.strain > 0.6 && !s.saidLeash) { s.saidLeash = true; speak(s, 'Your devil is pulling on the leash. Let go and stand still for a moment!'); }
            if (s.strain >= 1) { s.strain = 0; s.loose = 1.1; tell(s, 'loose', T.bodies(s)[1]); slip(s, 'Your devil broke loose! Circle, then rest. You hold the leash.'); }
            if (s.lesson === 2 || s.nacht) { s.signIn -= dt; if (s.signIn <= 0 && !s.one && s.nacht?.state !== 'aim' && s.nacht?.state !== 'dash') { const free = (a) => [s.a, ...s.foes.map(f => f.a)].every(q => Math.abs(Math.sin(a - q)) > 0.5); let a = 0, k = 0; do a = s.rng() * TAU; while (!free(a) && ++k < 30); if (k < 30) { s.signs.push({ a: wrap(a), t: 0, ...place(s, a, RING) }); tell(s, 'curse'); if (!s.saidSign) { s.saidSign = true; speak(s, 'A curse sign on your path. Stop, and wait until it fades!'); } } s.signIn = k < 30 ? L.every : 0.5; } }
            for (const q of s.signs) { q.t += dt; if (q.t > 0.6 && !q.hit && !s.one && !s.loose) for (const b of T.bodies(s)) if (Math.abs(wrap(q.a - Math.atan2((b.y - s.cy) / 0.94, b.x - s.cx))) < 0.2) { q.hit = true; tell(s, 'hurt', { x: q.x, y: q.y }); slip(s, 'You ran into the curse. Let go before you reach it.'); break; } } s.signs = s.signs.filter(q => !q.hit && q.t < 0.6 + L.stay);
        }
        /* ---- one body: it flies */
        if (s.one) {
            s.one = Math.max(0, s.one - dt); let to = null; const near = () => { const f = [...s.foes, ...(s.nacht?.state === 'open' ? [s.nacht] : [])].filter(f => f.kind === 'teacher' || f.t > 0.3).map(f => [Math.hypot(f.x - s.x, f.y - s.y) + (f.kind === 'hound' ? 60 : 0), f]).sort((p, q) => p[0] - q[0])[0]; return f && f[1]; };
            if (!s.keys && i.over) to = { x: i.x, y: i.y }; else to = near() || { x: s.cx, y: s.cy };
            const dx = to.x - s.x, dy = to.y - s.y, d = Math.hypot(dx, dy) || 1, go = Math.min(d, 760 * dt); s.vx = dx / d * go / dt; s.x = clamp(s.x + dx / d * go, 30, s.W - 30); s.y = clamp(s.y + dy / d * go, 64, H - 30);
            if (!s.one) { s.a = Math.atan2(s.y - s.cy, s.x - s.cx); tell(s, 'part', { x: s.x, y: s.y }); }
        }
        /* ---- the shadows */
        while (s.plan.length && s.plan[0].at <= s.t) { const p = s.plan.shift(); s.foes.push({ ...p, t: 0, d: FAR, hp: p.kind === 'brute' ? 3 : 1, push: 0, ...place(s, p.a, FAR) }); tell(s, 'portal'); }
        const bodies = T.bodies(s), cut = [];
        for (const f of s.foes) {
            f.t += dt; if (f.t < 0.75) continue; f.push = Math.max(0, f.push - dt * 420); const v = (f.kind === 'brute' ? 26 : 50 + Math.min(16, f.n * 0.6)) * s.lv.pace ** 0.8; f.d += (f.push - (f.push > 0 ? 0 : v)) * dt; Object.assign(f, place(s, f.a, f.d));
            for (const b of bodies) {
                const reach = s.one ? 62 : 41 * Math.sqrt(s.lv.room); if (s.loose || f.gone || f.push > 0 || Math.hypot(b.x - f.x, b.y - f.y) > reach) continue;
                const firm = s.leash && !s.one && s.still > 0.12; f.hp -= s.one ? 3 : firm ? 2 : 1; if (f.hp > 0) { f.push = 190; tell(s, 'clash', { x: f.x, y: f.y, who: b.i }); if (!s.one && !s.saidBrute) { s.saidBrute = true; speak(s, 'A high-ranking devil. One cut will not do: three, or the Union.'); } continue; }
                f.gone = true; cut.push(f); s.cuts.push({ at: s.t, a: f.a, i: b.i }); if (!s.one) s.union = Math.min(1, s.union + (f.kind === 'brute' ? 0.3 : 0.12) * (firm ? 1.7 : 1)); if (firm) tell(s, 'firm', { x: f.x, y: f.y }); tell(s, 'strike', { x: f.x, y: f.y, who: b.i, n: gain(s, f.kind === 'brute' ? 60 : s.one ? 25 : 20) });
                const other = s.cuts.find(c => s.t - c.at < 0.6 && c.i !== b.i && !c.used && c.at !== undefined && !s.one); if (other) { other.used = s.cuts.at(-1).used = true; s.union = Math.min(1, s.union + 0.2); s.step2 = s.t; s.score += 30; tell(s, 'perfect', { x: s.cx, y: s.cy - 20, n: 30, together: true }); }
            }
            if (!f.gone && f.d < SEAL) { f.gone = true; s.hurtAt = s.t; tell(s, 'hurt', { x: s.cx, y: s.cy }); slip(s, f.kind === 'brute' ? 'It broke through. High-ranking devils take three cuts, or the Union.' : 'One reached the seal. You are not fighting alone, so stop acting like it.'); if (s.level === 'relaxed') s.union = Math.min(1, s.union + 0.06); }
        }
        s.foes = s.foes.filter(f => !f.gone); s.cuts = s.cuts.filter(c => s.t - c.at < 0.7);
        if (T.ready(s) && !s.told && s.t > 3) { s.told = true; speak(s, 'Your power is in step. Tap the button: Devil Union!'); tell(s, 'made'); }
        /* ---- the teacher */
        if (s.lesson === 0) { s.lesson = 1; speak(s, 'First: move as a pair. Where you go, your devil goes too.'); }
        if (s.lesson === 1 && s.t > s.second - 0.6) { s.lesson = 2; tell(s, 'lesson'); speak(s, 'Now both sides at once. Trust your devil to guard your back.'); }
        if (s.lesson === 2 && s.t > s.third && !s.foes.length) { s.lesson = 3; tell(s, 'lesson'); speak(s, 'That was the warm-up. Now you fight me. Stand in my path!'); s.union = Math.max(s.union, 0.5); s.nacht = { kind: 'teacher', state: 'away', t: 0, wait: 2.2, a: 0, x: -99, y: -99, runs: 0 }; }
        const N = s.nacht; if (!N) return; N.t += dt; const next = (state) => { N.state = state; N.t = 0; };
        if (N.state === 'away' && N.runs >= 11 && s.level === 'relaxed') { N.state = 'done'; N.t = 0; N.x = s.cx; N.y = 130; s.foes = []; s.one = 0; tell(s, 'made'); speak(s, 'Enough for today. Come back tomorrow.'); }
        else if (N.state === 'away' && N.t > N.wait) { N.a = wrap(s.a + (s.rng() < 0.5 ? -1 : 1) * (0.5 + s.rng() * 1)); if (s.rng() < 0.5) N.a = wrap(N.a + Math.PI); N.runs++; N.d = FAR; s.signs = s.signs.filter(q => Math.abs(Math.sin(q.a - N.a)) > 0.5); Object.assign(N, place(s, N.a, N.d)); next('aim'); tell(s, 'portal'); if (N.runs > 2 && !s.one && ++s.total) s.foes.push({ n: 30, kind: 'hound', a: N.a + Math.PI, t: 0, d: FAR, hp: 1, push: 0, extra: true, ...place(s, N.a + Math.PI, FAR) }); }
        else if (N.state === 'aim' && N.t > 1.25 / Math.sqrt(s.lv.pace)) { next('dash'); tell(s, 'jump'); }
        else if (N.state === 'dash') {
            N.d -= 430 * dt; Object.assign(N, place(s, N.a, N.d)); const b = bodies.find(b => Math.hypot(b.x - N.x, b.y - N.y) < (s.one ? 74 : 52 * Math.sqrt(s.lv.room)));
            if (b) { N.d += 46; Object.assign(N, place(s, N.a, N.d)); hit(s, N, 1, b.i, 'guard'); if (N.state !== 'done') next('open'); }
            else if (N.d < SEAL) { s.hurtAt = s.t; tell(s, 'hurt', { x: s.cx, y: s.cy }); slip(s, 'Too slow. My shadow on the floor shows where I will come from.'); s.union = Math.min(1, s.union + 0.15); N.x = N.y = -99; N.wait = 1.1; next('away'); }
        } else if (N.state === 'open') {
            if (s.one && N.t > 0.25 && bodies.some(b => Math.hypot(b.x - N.x, b.y - N.y) < 78)) { hit(s, N, 2, undefined, 'counter'); if (N.state !== 'done') { N.wait = 0.9; next('away'); N.x = N.y = -99; } }
            else if (N.t > (s.one ? 1.6 : 0.8)) { N.x = N.y = -99; N.wait = 0.9 * s.gap; next('away'); }
        }
        if (N.state === 'done' && N.t > 2.4) s.over ||= 'done';
        function hit(s, N, n, who, type) { n = Math.min(n, s.life); s.life -= n; const from = s.good; const p = gain(s, 50 * n); s.good = from + n; if (!s.one) s.union = Math.min(1, s.union + 0.34); N.hurt = s.t; tell(s, type, { x: N.x, y: N.y, n: p, who }); if (s.life <= 0) { N.state = 'done'; N.t = 0; s.one = 0; s.foes = []; tell(s, 'made'); speak(s, 'Enough. You two are a real pair now.'); } else speak(s, type === 'counter' ? 'Good. That one I felt.' : T.ready(s) ? 'You held. Now unite, and hit back!' : 'You held. Again.'); }
    },
    progress: (s) => clamp((s.good + s.slips) / s.total, 0, 1),
};
