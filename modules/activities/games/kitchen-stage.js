import { withAction } from '../../../src/action-button.js';
import { sharp, soft } from '../../../src/sharpness.js';
import { foodLook } from '../../../src/activity-kitchen-core.js';

/**
 * The screen of the Busy Kitchen (fork): every step of a dish on one canvas, with a finger, the mouse or the keys. It plays the steps
 * of a plan (kitchenPlan in src/activity-kitchen-core.js) and gives each 0 to 1; the talk, the sounds, the pay and the result card
 * are kitchen-ui.js's. All of it is drawn here, so it needs no pictures. stop() takes everything off the page again.
 *
 * Each thing to do is an entry of M: start(settings), tick(seconds), paint(), and what it listens to: down, move, up, key, next.
 * G is the dish being cooked, S the state of the step being played; both are made anew each time.
 */
const LEVEL = { easy: { k: 0.75, tol: 1.3 }, normal: { k: 1, tol: 1 }, hard: { k: 1.3, tol: 0.78 } };
/** Wall and worktop of the kitchens of each world. */
const ROOMS = { fe: ['#7d6a58', '#8a5f3c'], bleach: ['#5f6b78', '#9a7350'], bc: ['#4f466a', '#7a5648'], aot: ['#6b6a5c', '#80603f'], any: ['#6f6a60', '#87613f'] };
const GOLD = '#ffd65a';
const BAD = '#ffb8a8';
const TAU = 6.2832;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;

/**
 * @param {{ plan: object, difficulty?: string, assist?: boolean, skill?: number, touch?: boolean, world?: string, guest?: string, calm?: boolean, rng?: () => number, isOpen?: () => boolean,
 *           onSay?: (text: string) => void, onSound?: (name: string) => void, onBuzz?: (ms: number | number[]) => void, onStep?: (step: object, index: number) => void,
 *           onScore?: (score: number, step: object) => void, onOver?: (scores: number[]) => void }} o skill: 0 to 1, from the cook's own rank: a little more room for error
 */
export function createKitchenStage({
    plan,
    difficulty = 'normal',
    assist = false,
    skill = 0,
    touch = false,
    world = 'any',
    guest = '',
    calm = false,
    rng = Math.random,
    isOpen = () => true,
    onSay = () => {},
    onSound = () => {},
    onBuzz = () => {},
    onStep = () => {},
    onScore = () => {},
    onOver = () => {},
}) {
    const root = document.createElement('div');
    root.className = 'snpc-kitchen-box';
    const cv = document.createElement('canvas');
    cv.className = 'snpc-kitchen';
    cv.tabIndex = 0;
    cv.setAttribute('role', 'application');
    cv.dataset.action = 'Space';
    cv.setAttribute('aria-label', `The kitchen: ${plan.name}`);
    const nextB = document.createElement('button');
    nextB.type = 'button';
    nextB.className = 'snpc-act-btn';
    nextB.hidden = true;
    const bar = document.createElement('div');
    bar.className = 'snpc-act-row snpc-kitchen-bar';
    bar.append(nextB);
    root.append(cv, bar);
    const g = cv.getContext?.('2d');
    let G = null,
        S = null,
        raf = 0,
        last = 0,
        W = 1,
        H = 1,
        stopped = false,
        said = '';
    const rnd = (a, b) => a + rng() * (b - a);
    const sound = onSound,
        buzz = onBuzz;
    const say = (t) => {
            if (said !== t) {
                said = t;
                onSay(t);
            }
        },
        by = (finger, mouse) => (touch ? finger : withAction(mouse));
    const tall = () => H > W,
        U = () => Math.min(W, H);
    function pop(x, y, text, c = '#fff') {
        G.pops = G.pops.filter((p) => Math.hypot(p.x - x, p.y - y) > 60);
        G.pops.push({ x, y, t: 0, text, c });
    }
    function bits(x, y, c, n = 7, up = 130) {
        if (calm) n = Math.min(n, 2);
        for (let i = 0; i < n; i++) G.bits.push({ x, y, vx: rnd(-90, 90), vy: rnd(-up, -20), t: rnd(0.3, 0.6), c, r: rnd(1.5, 4) });
    }
    const smoke = (x, y, c = '#d8d2cc') => G.bits.push({ x, y, vx: rnd(-12, 12), vy: -55, t: 1.3, c, r: rnd(6, 12), smoke: 1 });
    const nextBtn = (t) => {
        nextB.hidden = !t;
        if (t) nextB.textContent = t;
    };
    /** Ends a step: 0 to 1, and says how it went. */
    function finish(v, word) {
        if (G.wait > 0) return;
        v = clamp(v, 0, 1);
        G.scores.push(v);
        G.wait = 1.25;
        onScore(v, G.steps[G.i]);
        nextBtn('');
        pop(W / 2, H * (G.m?.wordAt || 0.3), word || (v > 0.88 ? 'Perfect!' : v > 0.68 ? 'Nicely done' : v > 0.45 ? 'It will do' : 'Oh dear...'), v > 0.88 ? GOLD : v > 0.45 ? '#fff' : BAD);
        sound(v > 0.88 ? 'bell' : v > 0.45 ? 'good' : 'bad');
        buzz(25);
    }
    /* ---- colours and food */
    const mix = (a, b, k) => {
        const f = (s) => {
                const n = parseInt(s.slice(1), 16);
                return [n >> 16, (n >> 8) & 255, n & 255];
            },
            p = f(a),
            q = f(b);
        return `#${p
            .map((v, i) =>
                Math.round(v + (q[i] - v) * clamp(k, 0, 1))
                    .toString(16)
                    .padStart(2, '0'),
            )
            .join('')}`;
    };
    const cooked = (c, b) => (b < 0.6 ? mix(c, '#c98a3c', b * 0.75) : b < 1 ? mix(mix(c, '#c98a3c', 0.45), '#8a4c1c', (b - 0.6) * 1.5) : mix('#8a4c1c', '#17110f', (b - 1) * 1.8));
    const goodSide = (b) => (b < 0.45 ? (b / 0.45) * 0.5 : b < 0.65 ? 0.5 + ((b - 0.45) / 0.2) * 0.5 : b <= 1 ? 1 : Math.max(0, 1 - (b - 1) * 2.6));
    const oval = (x, y, a, b, c, r = 0) => {
            g.fillStyle = c;
            g.beginPath();
            g.ellipse(x, y, Math.max(0, a), Math.max(0, b), r, 0, 7);
            g.fill();
        },
        box = (x, y, w, h, r, c) => {
            g.fillStyle = c;
            g.beginPath();
            g.roundRect(x, y, Math.max(0, w), Math.max(0, h), r);
            g.fill();
        };
    const label = (t, x, y, c = '#fff', px = 15, al = 'center', halo = 5) => {
        g.save();
        g.shadowColor = '#000';
        g.shadowBlur = soft(halo);
        g.fillStyle = c;
        g.textAlign = al;
        g.font = `600 ${px}px system-ui`;
        g.fillText(t, x, y);
        g.restore();
    };
    function meter(x, y, w, v, a, z, c = '#ffc13a') {
        box(x - 2, y - 2, w + 4, 17, 8, '#0009');
        g.fillStyle = '#7ddc9cb0';
        g.fillRect(x + w * a, y, w * (z - a), 13);
        box(x, y + 3, w * clamp(v, 0, 1), 7, 3, c);
        g.fillStyle = '#fff';
        g.fillRect(x + w * clamp(v, 0, 1) - 2, y - 4, 4, 21);
    }
    function whole(shape, x0, x1, y, h, c) {
        const w = x1 - x0;
        g.beginPath();
        if (shape === 'long') {
            g.moveTo(x0, y - h * 0.35);
            g.quadraticCurveTo(x0 + w * 0.5, y - h * 0.9, x1, y - h * 0.6);
            g.quadraticCurveTo(x1 + h * 0.5, y, x1, y + h * 0.6);
            g.quadraticCurveTo(x0 + w * 0.5, y + h * 0.9, x0, y + h * 0.35);
            g.quadraticCurveTo(x0 - h * 0.3, y, x0, y - h * 0.35);
        } else if (shape === 'fish') {
            fishShape(x0 - h * 0.4, y, w + h * 0.8, h * 2.1, c);
            return;
        } else if (shape === 'round') g.ellipse((x0 + x1) / 2, y, w * 0.5, h * 1.5, 0, 0, 7);
        else g.roundRect(x0, y - h * 1.05, w, h * 2.1, h * 0.65);
        g.fillStyle = c;
        g.fill();
    }
    function piece(p, x, y, s, b = 0) {
        if (p.shape === 'fish') {
            g.save();
            g.translate(x, y);
            g.rotate((p.rot || 0) * 0.4);
            fishShape(-s * 1.4, 0, s * 2.8, s * 1.5, cooked(p.c, b));
            g.restore();
            return;
        }
        const r = s * Math.sqrt(p.size || 1);
        g.save();
        g.translate(x, y);
        g.rotate(p.rot || 0);
        g.scale(1, 0.76);
        for (const [k, c] of [
            [1, p.c],
            [0.78, p.c2],
        ]) {
            g.fillStyle = cooked(c, b);
            g.beginPath();
            if (p.shape === 'loaf') g.roundRect(-r * k, -r * 0.75 * k, r * 2 * k, r * 1.5 * k, r * 0.3);
            else g.arc(0, -r * 0.08 * (k < 1), r * k, 0, 7);
            g.fill();
        }
        if (b > 0.45) {
            g.strokeStyle = `rgba(60,28,10,${clamp((b - 0.45) * 0.9, 0, 0.7)})`;
            g.lineWidth = r * 0.13;
            for (const k of [-0.35, 0.15, 0.55]) {
                g.beginPath();
                g.moveTo(-r * 0.5, r * k - r * 0.1);
                g.lineTo(r * 0.5, r * k - r * 0.25);
                g.stroke();
            }
        }
        oval(-r * 0.25, -r * 0.35, r * 0.28, r * 0.12, '#ffffff40', -0.3);
        g.restore();
    }
    function room() {
        const d = G.d,
            h = H * 0.36,
            w = g.createLinearGradient(0, 0, 0, h);
        w.addColorStop(0, mix(d.wall, '#000000', 0.4));
        w.addColorStop(1, d.wall);
        g.fillStyle = w;
        g.fillRect(0, 0, W, h);
        g.strokeStyle = '#0002';
        g.lineWidth = 2;
        for (let r = 0; r < 5; r++) {
            const y = (h * r) / 5;
            g.beginPath();
            g.moveTo(0, y);
            g.lineTo(W, y);
            for (let x = (r % 2) * 40; x < W; x += 80) {
                g.moveTo(x, y);
                g.lineTo(x, y + h / 5);
            }
            g.stroke();
        }
        const t = g.createLinearGradient(0, h, 0, H);
        t.addColorStop(0, mix(d.top, '#ffffff', 0.12));
        t.addColorStop(1, mix(d.top, '#000000', 0.35));
        g.fillStyle = t;
        g.fillRect(0, h, W, H);
        g.strokeStyle = '#0000001c';
        for (let i = 1; i < 7; i++) {
            const y = h + ((H - h) * i * i) / 49;
            g.beginPath();
            g.moveTo(0, y);
            g.bezierCurveTo(W * 0.3, y + 5, W * 0.6, y - 5, W, y + 2);
            g.stroke();
        }
        g.fillStyle = '#0003';
        g.fillRect(0, h - 3, W, 6);
    }
    function board(x, y, w, h) {
        box(x - w / 2 + 6, y - h / 2 + 12, w, h, 18, '#0004');
        box(x - w / 2, y - h / 2 + 7, w, h, 18, '#a9753f');
        box(x - w / 2, y - h / 2, w, h, 18, '#d9ab6c');
        g.strokeStyle = '#b9854a80';
        g.lineWidth = 2;
        for (let i = 1; i < 6; i++) {
            const q = y - h / 2 + (h * i) / 6;
            g.beginPath();
            g.moveTo(x - w * 0.47, q);
            g.bezierCurveTo(x - w * 0.2, q + 5, x + w * 0.2, q - 6, x + w * 0.47, q);
            g.stroke();
        }
    }
    function flames(x, y, w, h, n) {
        for (let i = 0; i < n; i++) {
            const q = x - w / 2 + (w * (i + 0.5)) / n,
                k = h * (0.75 + 0.3 * Math.sin(G.t * 15 + i * 2.1)),
                m = (w / n) * 0.6;
            for (const [c, z] of [
                ['#e8461c', 1],
                ['#ff9a3a', 0.7],
                ['#ffe9a0', 0.36],
            ]) {
                g.fillStyle = c;
                g.beginPath();
                g.moveTo(q - m * z, y);
                g.quadraticCurveTo(q - m * z * 0.7, y - k * z * 0.5, q + Math.sin(G.t * 8 + i) * m * 0.3, y - k * z);
                g.quadraticCurveTo(q + m * z * 0.8, y - k * z * 0.5, q + m * z, y);
                g.fill();
            }
        }
    }
    function ring(x, y, r, a, b, c, w = 6) {
        g.strokeStyle = c;
        g.lineWidth = w;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(x, y, r, a, b);
        g.stroke();
    }
    function arrow(x, y, r, ang, c) {
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(r, 0);
        g.lineTo(0, -r * 0.75);
        g.lineTo(0, -r * 0.3);
        g.lineTo(-r * 0.9, -r * 0.3);
        g.lineTo(-r * 0.9, r * 0.3);
        g.lineTo(0, r * 0.3);
        g.lineTo(0, r * 0.75);
        g.fill();
        g.restore();
    }
    /* ---- the twelve things to do. Each: start(settings), tick(dt), paint(), and what it listens to: down, move, up, key, next */
    const M = {
        /* cut at the marks */
        chop: {
            start(o) {
                Object.assign(S, { parts: o.parts.map((p) => [p.name, p.c, p.c2, p.shape, p.cuts]), n: 0, got: [], down: 0, hover: 0.02 });
                this.part();
                say(by('Swipe down (or tap) at each mark.', 'Click at each mark. Or keys: the knife moves by itself, Space cuts.'));
            },
            part() {
                const n = S.parts[S.n][4];
                S.marks = Array.from({ length: n }, (_, i) => ({ u: (i + 1) / (n + 1), cut: null }));
                S.slide = 1;
            },
            f() {
                const w = Math.min(W * 0.6, H * 0.75);
                return { x0: W / 2 - w / 2, w, y: H * 0.6, h: Math.min(H * 0.09, W * 0.12) };
            },
            cut(u) {
                if (S.slide > 0.05 || S.pause || u < -0.03 || u > 1.03) return;
                const n = S.marks.length + 1,
                    m = S.marks.filter((q) => q.cut === null).sort((a, b) => Math.abs(a.u - u) - Math.abs(b.u - u))[0];
                if (!m) return;
                const e = Math.abs(m.u - u) * n,
                    f = this.f(),
                    x = f.x0 + f.w * u;
                S.down = 0.15;
                S.kx = u;
                sound('chop');
                buzz(14);
                if (e > 0.8) return;
                m.cut = u;
                const v = e < 0.13 * G.lv.tol ? 1 : clamp(1.05 - e / G.lv.tol, 0.2, 0.92);
                S.got.push(v);
                pop(x, f.y - f.h * 2.2, v === 1 ? 'Perfect' : v > 0.55 ? 'Good' : 'Uneven', v === 1 ? GOLD : v > 0.55 ? '#fff' : BAD);
                bits(x, f.y, S.parts[S.n][2]);
                if (S.marks.every((q) => q.cut !== null)) S.pause = 0.6;
            },
            tick(dt) {
                S.slide = Math.max(0, S.slide - dt * 3);
                S.down = Math.max(0, S.down - dt);
                if (G.kb) S.hover = 0.5 - 0.52 * Math.cos((S.tt = (S.tt || 0) + dt) * 1.1 * G.lv.k);
                if (S.pause && (S.pause -= dt) <= 0) {
                    S.pause = 0;
                    const p = S.parts[S.n];
                    for (let i = 0; i <= p[4]; i++) G.food.push({ c: p[1], c2: p[2], shape: p[3] === 'fish' ? 'loaf' : p[3], size: rnd(0.8, 1.15), rot: rnd(0, 3) });
                    if (++S.n < S.parts.length) this.part();
                    else {
                        S.n--;
                        S.gone = 1;
                        finish(S.got.reduce((a, b) => a + b, 0) / S.got.length);
                    }
                }
            },
            down(x, y) {
                const f = this.f();
                if (y > f.y - f.h * 2.2) this.cut((x - f.x0) / f.w);
                else S.above = 1;
            },
            move(x, y) {
                const f = this.f();
                S.hover = clamp((x - f.x0) / f.w, 0, 1);
                if (S.above && G.ptr && y > f.y - f.h * 0.6) {
                    S.above = 0;
                    this.cut((x - f.x0) / f.w);
                }
            },
            up() {
                S.above = 0;
            },
            key(k) {
                if (k === 'Space') this.cut(S.hover);
            },
            paint() {
                const f = this.f(),
                    [name, c, c2, shape] = S.parts[S.n];
                board(W / 2, f.y, Math.min(W * 0.9, f.w * 1.35), f.h * 4.4);
                const cuts = [
                        0,
                        ...S.marks
                            .filter((m) => m.cut !== null)
                            .map((m) => m.cut)
                            .sort((a, b) => a - b),
                        1,
                    ],
                    gap = Math.min(8, f.w * 0.014);
                g.save();
                g.translate(S.slide * W * 0.9, 0);
                for (let i = 0; i < cuts.length - 1; i++) {
                    const a = f.x0 + f.w * cuts[i],
                        z = f.x0 + f.w * cuts[i + 1],
                        l = i ? a : a - f.h,
                        r = i < cuts.length - 2 ? z : z + f.h;
                    g.save();
                    g.translate((i - (cuts.length - 2) / 2) * gap, 0);
                    g.beginPath();
                    g.rect(l, f.y - f.h * 2, r - l, f.h * 4);
                    g.clip();
                    whole(shape, f.x0, f.x0 + f.w, f.y + 5, f.h, '#5a3a1c60');
                    whole(shape, f.x0, f.x0 + f.w, f.y, f.h, c);
                    whole(shape, f.x0 + 6, f.x0 + f.w - 6, f.y - f.h * 0.25, f.h * 0.55, mix(c, '#ffffff', 0.16));
                    if (i) {
                        g.fillStyle = c2;
                        g.fillRect(a, f.y - f.h * 0.8, 4, f.h * 1.6);
                    }
                    g.restore();
                }
                g.strokeStyle = '#fffc';
                g.lineWidth = 2.5;
                g.setLineDash([6, 6]);
                for (const m of S.marks)
                    if (m.cut === null) {
                        const x = f.x0 + f.w * m.u;
                        g.beginPath();
                        g.moveTo(x, f.y - f.h * 1.75);
                        g.lineTo(x, f.y + f.h * 1.75);
                        g.stroke();
                    }
                g.setLineDash([]);
                g.restore();
                const L = f.h * 3.2;
                g.save();
                g.translate(f.x0 + f.w * (S.down ? S.kx : S.hover), f.y - f.h * (S.down ? 0.2 : 2));
                g.fillStyle = '#e6ebef';
                g.beginPath();
                g.moveTo(-3, -L * 0.55);
                g.lineTo(5, -L * 0.55);
                g.lineTo(5, L * 0.42);
                g.quadraticCurveTo(-3, L * 0.4, -3, L * 0.2);
                g.fill();
                box(-5, -L * 0.98, 12, L * 0.45, 4, '#4a2f22');
                g.restore();
                label(`${name}: ${S.marks.filter((m) => m.cut !== null).length} of ${S.marks.length}`, W / 2, f.y + f.h * 2.2 + 30);
            },
        },
        /* toss it in the pan */
        toss: {
            start() {
                const src = G.food.length
                    ? G.food.slice(-16)
                    : Array.from({ length: 12 }, (_, i) => {
                          const f = G.d.foods[i % Math.min(3, G.d.foods.length)];
                          return { c: f.c, c2: f.c2, shape: f.shape === 'fish' ? 'loaf' : f.shape, size: rnd(0.8, 1.15), rot: rnd(0, 3) };
                      });
                S.p = src.map((q) => {
                    const a = rnd(0, 6.28),
                        r = Math.sqrt(rng()) * 0.72;
                    return { ...q, x: Math.cos(a) * r, y: Math.sin(a) * r, z: 0, vz: 0, side: 0, b: [0, 0] };
                });
                S.heat = 0.55;
                S.temp = 0.3;
                S.air = 0;
                nextBtn('Take it off');
                say(
                    by(
                        'Slide the heat on the right. Swipe up in the pan to toss. Golden on both sides!',
                        'Drag the heat (or up and down keys). Swipe up in the pan (or Space) to toss. Golden on both sides!',
                    ),
                );
            },
            pan() {
                return { x: W * 0.45, y: H * 0.62, r: Math.min(W * 0.36, H * 0.3) };
            },
            knob() {
                return { x: W - Math.max(32, W * 0.07), y0: H * 0.86, y1: H * 0.36 };
            },
            toss() {
                if (S.air > 0) return;
                S.air = 0.8;
                sound('sizzle');
                buzz(18);
                for (const q of S.p) {
                    q.vz = rnd(2.1, 3);
                    q.flip = rng() < 0.9;
                    q.vx = rnd(-0.3, 0.3);
                    q.vr = rnd(-6, 6);
                }
            },
            tick(dt) {
                S.air -= dt;
                if (G.keys.has('ArrowUp')) S.heat = Math.min(1, S.heat + dt * 0.6);
                if (G.keys.has('ArrowDown')) S.heat = Math.max(0, S.heat - dt * 0.6);
                S.temp += (S.heat - S.temp) * dt;
                let burnt = 0;
                for (const q of S.p) {
                    if (q.z > 0 || q.vz) {
                        q.z += q.vz * dt;
                        q.vz -= 6.4 * dt;
                        q.x = clamp(q.x + q.vx * dt, -0.75, 0.75);
                        q.rot += q.vr * dt;
                        if (q.z <= 0) {
                            q.z = q.vz = 0;
                            if (q.flip) q.side = 1 - q.side;
                        }
                    } else {
                        q.b[q.side] = Math.min(1.7, q.b[q.side] + dt * Math.max(0, S.temp - 0.1) * 0.19 * G.lv.k);
                        if (q.b[q.side] > 1.05) burnt++;
                    }
                }
                const p = this.pan();
                if (burnt && rng() < dt * burnt * 2) smoke(p.x + rnd(-0.5, 0.5) * p.r, p.y, '#55504c');
                if ((S.h = (S.h || 0) - dt) < 0) {
                    S.h = 0.35;
                    if (S.temp > 0.2) sound('sizzle');
                }
            },
            next() {
                finish(S.p.reduce((a, q) => a + goodSide(q.b[0]) + goodSide(q.b[1]), 0) / S.p.length / 2);
            },
            down(x, y) {
                const k = this.knob();
                if (x > k.x - 34) {
                    S.knob = 1;
                    this.move(x, y);
                } else S.y0 = y;
            },
            move(x, y) {
                if (!G.ptr) return;
                if (S.knob) {
                    const k = this.knob();
                    S.heat = clamp((k.y0 - y) / (k.y0 - k.y1), 0, 1);
                } else if (S.y0 - y > H * 0.09) {
                    this.toss();
                    S.y0 = -1e4;
                }
            },
            up() {
                S.knob = 0;
            },
            key(k) {
                if (k === 'Space') this.toss();
            },
            paint() {
                const p = this.pan(),
                    ry = p.r * 0.6;
                flames(p.x, p.y + ry * 1.25, p.r * 1.7, p.r * (0.1 + 0.45 * S.heat), 9);
                box(p.x - p.r * 1.6, p.y + 4, p.r * 0.75, p.r * 0.15, 8, '#4a2f22');
                oval(p.x, p.y + p.r * 0.12, p.r, ry, '#17181a');
                oval(p.x, p.y, p.r, ry, '#3b3e43');
                oval(p.x, p.y + 3, p.r * 0.9, ry * 0.88, mix('#1f2024', '#8a2a12', Math.max(0, S.temp - 0.5)));
                for (const q of [...S.p].sort((a, b) => a.z - b.z || a.y - b.y)) piece(q, p.x + q.x * p.r * 0.85, p.y + q.y * ry * 0.8 - q.z * p.r * 0.9, p.r * 0.12, q.b[1 - q.side]);
                const m = (i) => S.p.reduce((a, q) => a + q.b[i ? q.side : 1 - q.side], 0) / S.p.length,
                    w = Math.min(W * 0.42, 260);
                ['Top', 'Under'].forEach((t, i) => {
                    label(t, p.x - w / 2 - 10, H * 0.16 + i * 28 + 11, '#fff', 14, 'right');
                    meter(p.x - w / 2, H * 0.16 + i * 28, w, m(i) / 1.4, 0.46, 0.71);
                });
                const k = this.knob(),
                    ky = k.y0 - (k.y0 - k.y1) * S.heat;
                box(k.x - 11, k.y1 - 8, 22, k.y0 - k.y1 + 16, 11, '#0008');
                box(k.x - 5, ky, 10, k.y0 - ky, 5, mix('#3f8cff', '#e8321c', S.heat));
                oval(k.x, ky, 17, 17, '#fff');
                oval(k.x, ky, 12, 12, '#e8562c');
                label('Heat', k.x, k.y1 - 16, '#fff', 14);
            },
        },
        /* pour to the line */
        pour: {
            start(o) {
                Object.assign(S, { pours: o.pours, n: 0, lv: 0, tilt: 0, from: 0, got: [], lay: [] });
                this.word();
            },
            word() {
                say(`${S.pours[S.n].name}: ${by('hold your finger', 'hold the mouse (or Space)')} to tip the jug, and let go before the line. It drips a little after.`);
            },
            tick(dt) {
                if (S.rest) {
                    if ((S.rest -= dt) <= 0) {
                        S.rest = 0;
                        S.lay.push([S.pours[S.n].c, S.lv]);
                        S.from = S.lv;
                        if (++S.n >= S.pours.length) {
                            S.n--;
                            S.all = 1;
                            finish(S.got.reduce((a, b) => a + b, 0) / S.got.length);
                        } else this.word();
                    }
                    return;
                }
                if (S.all) return;
                const on = G.ptr || G.keys.has('Space');
                S.tilt = clamp(S.tilt + (on ? dt * 1.1 : -dt * 2.6), 0, 1);
                const flow = Math.max(0, S.tilt - 0.3) * 0.42 * G.lv.k;
                S.flow = flow;
                S.lv = Math.min(1, S.lv + flow * dt);
                if (flow && (S.q = (S.q || 0) - dt) < 0) {
                    S.q = 0.12;
                    sound('water');
                }
                const to = S.pours[S.n].to;
                if (!on && !flow && S.lv > S.from + 0.01) {
                    const d = to - S.lv;
                    if (d > 0.045) {
                        if (!S.more) {
                            S.more = 1;
                            say('A little more...');
                        }
                    } else {
                        const v = clamp(1.1 - Math.abs(d) / (0.075 * G.lv.tol), 0, 1);
                        S.got.push(v);
                        pop(W / 2, H * 0.3, v > 0.85 ? 'On the line!' : d < 0 ? 'Too much' : 'Close', v > 0.85 ? GOLD : '#fff');
                        sound(v > 0.5 ? 'good' : 'bad');
                        S.rest = 0.8;
                        S.more = 0;
                    }
                }
            },
            paint() {
                const w = U() * 0.4,
                    h = H * 0.44,
                    x = W / 2 - w / 2,
                    y = H * 0.92 - h,
                    Y = (v) => y + h * (1 - v * 0.94);
                oval(W / 2, y + h + 4, w * 0.62, 14, '#0004');
                let a = 0;
                const all = [...S.lay];
                if ((!S.all && !S.rest) || S.rest) all.push([S.pours[S.n].c, S.lv]);
                g.save();
                g.beginPath();
                g.roundRect(x + 5, y, w - 10, h - 4, 16);
                g.clip();
                for (const [c, l] of all) {
                    g.fillStyle = c;
                    const wob = S.flow ? Math.sin(G.t * 20) * 2 : 0;
                    g.fillRect(x, Y(l) + wob, w, Y(a) - Y(l) + 2);
                    a = l;
                }
                g.restore();
                g.strokeStyle = '#e9f6ffb0';
                g.lineWidth = 5;
                g.beginPath();
                g.moveTo(x, y - 8);
                g.lineTo(x, y + h - 16);
                g.quadraticCurveTo(x, y + h, x + 16, y + h);
                g.lineTo(x + w - 16, y + h);
                g.quadraticCurveTo(x + w, y + h, x + w, y + h - 16);
                g.lineTo(x + w, y - 8);
                g.stroke();
                S.pours.forEach(({ name: t, to: l }, i) => {
                    const on = i === S.n && !S.all;
                    g.strokeStyle = on ? GOLD : '#ffffff80';
                    g.lineWidth = on ? 4 : 2;
                    g.setLineDash(on ? [] : [5, 6]);
                    g.beginPath();
                    g.moveTo(x - 10, Y(l));
                    g.lineTo(x + w * (on ? 1 : 0.25), Y(l));
                    g.stroke();
                    g.setLineDash([]);
                    label(t, x - 16, Y(l) + 5, on ? GOLD : '#fff', 14, 'right');
                });
                if (!S.all) {
                    const jx = x + w * 0.98,
                        jy = y - H * 0.1,
                        s = U() * 0.13;
                    if (S.flow) {
                        g.strokeStyle = S.pours[S.n].c;
                        g.lineWidth = 4 + S.flow * 46;
                        g.lineCap = 'round';
                        g.beginPath();
                        g.moveTo(jx - s * 0.6, jy);
                        g.quadraticCurveTo(W / 2 + w * 0.18, jy + 6, W / 2 + w * 0.15, Y(S.lv));
                        g.stroke();
                    }
                    g.save();
                    g.translate(jx, jy);
                    g.rotate(-S.tilt * 1.15);
                    box(-s * 0.6, -s * 0.8, s * 1.2, s * 1.6, s * 0.25, '#c98f5e');
                    box(-s * 0.7, -s * 0.9, s * 1.35, s * 0.25, 6, '#a9713f');
                    g.strokeStyle = '#a9713f';
                    g.lineWidth = s * 0.16;
                    g.beginPath();
                    g.arc(s * 0.62, 0, s * 0.4, -1.4, 1.4);
                    g.stroke();
                    oval(0, s * 0.1, s * 0.3, s * 0.3, S.pours[S.n].c);
                    g.restore();
                }
            },
        },
        /* round and round at the right speed */
        stir: {
            start(o) {
                Object.assign(S, {
                    o: o.foam ? o : { from: mix(G.d.soup, '#ffe6b0', 0.45), to: G.d.soup, bits: [0, 1, 2].map((i) => G.d.foods[i % G.d.foods.length].c2) },
                    a: 0,
                    w: 0,
                    done: 0,
                    spill: 0,
                    dir: 1,
                    long: 0,
                });
                this.word();
            },
            word() {
                say(`Stir ${S.dir > 0 ? 'clockwise' : 'the other way'}: ${by('circle with your finger', 'draw circles with the mouse (or hold Space)')} and keep the needle in the green.`);
            },
            c() {
                return { x: W / 2, y: H * 0.62, r: Math.min(W * 0.4, H * 0.31) };
            },
            move(x, y) {
                if (!G.ptr) return;
                const c = this.c(),
                    a = Math.atan2((y - c.y) / 0.62, x - c.x);
                if (S.la !== undefined) {
                    let d = a - S.la;
                    d -= TAU * Math.round(d / TAU);
                    S.push = (S.push || 0) + d;
                }
                S.la = a;
            },
            up() {
                S.la = undefined;
            },
            tick(dt) {
                if (G.keys.has('Space')) S.w += S.dir * dt * 6;
                else S.w += ((S.push || 0) / Math.max(dt, 0.008) - S.w) * Math.min(1, dt * (S.push ? 7 : 2.2));
                S.push = 0;
                S.a += S.w * dt;
                const v = (S.w * S.dir) / 9;
                S.v = v;
                S.long += dt;
                S.hot = Math.max(0, (S.hot || 0) - dt);
                if (S.over) return;
                if (v > 0.4 && v < 0.4 + 0.34 * G.lv.tol) S.done += dt / 6.5;
                else if (v > 0.1) S.done += dt / 30;
                if (v > 0.95 && !S.hot) {
                    S.hot = 1;
                    S.spill++;
                    const c = this.c();
                    bits(c.x + rnd(-1, 1) * c.r * 0.6, c.y - c.r * 0.4, S.o.to || S.o.foam, 14, 220);
                    pop(W / 2, H * 0.32, 'Too wild!', BAD);
                    sound('bad');
                }
                if ((S.q = (S.q || 0) - dt) < 0 && v > 0.2) {
                    S.q = 0.3;
                    sound('water');
                }
                if (S.done > 0.5 && S.dir > 0) {
                    S.dir = -1;
                    pop(W / 2, H * 0.32, 'Other way!', GOLD);
                    this.word();
                }
                if (S.done >= 1) {
                    S.over = 1;
                    finish(1 - S.spill * 0.12 - Math.max(0, S.long - 14) * 0.02);
                }
            },
            paint() {
                const c = this.c(),
                    k = c.r * 0.62,
                    o = S.o;
                if (o.to) flames(c.x, c.y + k * 1.35, c.r * 1.6, c.r * 0.28, 9);
                oval(c.x, c.y + c.r * 0.16, c.r * 1.08, k * 1.1, '#22252a');
                oval(c.x, c.y, c.r * 1.08, k * 1.08, o.to ? '#4a4f57' : '#c9d6dc');
                const col = mix(o.from, o.to || '#fff2c4', S.done);
                oval(c.x, c.y + 4, c.r * 0.96, k * 0.94, col);
                g.lineWidth = 5;
                for (let i = 0; i < 5; i++) {
                    g.strokeStyle = `rgba(255,255,255,${0.1 + 0.05 * i * S.done})`;
                    g.beginPath();
                    g.ellipse(c.x, c.y + 4, c.r * (0.2 + i * 0.15), k * (0.2 + i * 0.15), 0, S.a * (1.2 - i * 0.12) + i, S.a * (1.2 - i * 0.12) + i + 2.2);
                    g.stroke();
                }
                if (o.bits)
                    for (let i = 0; i < 16; i++) {
                        const r = 0.25 + 0.6 * ((i * 0.37) % 1),
                            a = i * 2.4 + S.a * (1.1 - r * 0.4);
                        oval(c.x + Math.cos(a) * c.r * r, c.y + 4 + Math.sin(a) * k * r, c.r * 0.07, c.r * 0.05, o.bits[i % 3]);
                    }
                else
                    for (let i = 0; i < 14; i++) {
                        const u = clamp(1.2 - S.done * 1.3 - i * 0.02, 0, 1),
                            r = 0.2 + 0.65 * ((i * 0.37) % 1),
                            a = i * 2.4 + S.a;
                        oval(c.x + Math.cos(a) * c.r * r, c.y + 4 + Math.sin(a) * k * r, c.r * 0.07 * u, c.r * 0.05 * u, '#fffdf0');
                    }
                const sx = c.x + Math.cos(S.a) * c.r * 0.55,
                    sy = c.y + Math.sin(S.a) * k * 0.55;
                g.lineCap = 'round';
                g.strokeStyle = '#8a5c34';
                g.lineWidth = c.r * 0.07;
                g.beginPath();
                g.moveTo(sx, sy);
                g.lineTo(sx + c.r * 0.35, sy - c.r * 0.85);
                g.stroke();
                oval(sx, sy, c.r * 0.12, c.r * 0.08, o.to ? '#a9744a' : '#dfe6ea');
                for (let i = 0; i < 3; i++) {
                    const a = G.t * S.dir * 1.6 + (i * TAU) / 3;
                    arrow(c.x + Math.cos(a) * c.r * 1.22, c.y + Math.sin(a) * k * 1.25, 9, Math.atan2(Math.cos(a) * 0.62, -Math.sin(a)) + (S.dir < 0 ? Math.PI : 0), '#ffd65ac0');
                }
                const w = Math.min(W * 0.6, 330);
                label('Speed', W / 2, H * 0.13, '#fff', 14);
                meter(W / 2 - w / 2, H * 0.15, w, clamp(S.v || 0, 0, 1.1) / 1.1, 0.4 / 1.1, (0.4 + 0.34 * G.lv.tol) / 1.1);
                ring(W - 34, H * 0.17, 18, -1.57, 4.71, '#0007');
                ring(W - 34, H * 0.17, 18, -1.57, -1.57 + TAU * Math.min(1, S.done), '#7ddc9c');
            },
        },
        /* shake the jars */
        season: {
            wordAt: 0.47, // the meters are where words usually go
            get J() {
                return S.o.sweet
                    ? [
                          ['Sugar', '#f4f4f4'],
                          ['Cinnamon', '#a8683c'],
                          ['Vanilla', '#ecd9a0'],
                      ]
                    : [
                          ['Salt', '#f4f4f4'],
                          ['Herbs', '#7fb45a'],
                          ['Spice', '#d4482e'],
                      ];
            },
            start(o) {
                Object.assign(S, { o: { ...o, taste: o.want, hint: hintFor(o.taste) }, v: [0, 0, 0], sel: 1, gr: [] });
                nextBtn('Taste it');
                say(`${S.o.hint} ${by('Hold a jar and shake it.', 'Hold a jar and shake it, or choose with left and right and hold Space.')}`);
            },
            at(i) {
                return { x: W * (0.5 + (i - 1) * (tall() ? 0.3 : 0.2)), y: H * 0.17, w: Math.min(W * 0.13, H * 0.1), h: H * 0.15 };
            },
            shake(i, a) {
                if (S.v[i] >= 1.2) return;
                S.v[i] = Math.min(1.2, S.v[i] + a);
                const j = this.at(i),
                    x = S.held === i ? G.ptr.x : j.x,
                    y = S.held === i ? G.ptr.y : j.y + j.h;
                for (let k = 0; k < 3; k++) S.gr.push({ x: x + rnd(-12, 12), y, to: W / 2 + (x - W / 2) * 0.45 + rnd(-18, 18), v: rnd(150, 240), end: H * 0.66 + rnd(-1, 1) * H * 0.08, i });
                if (S.gr.length > 240) S.gr.splice(0, 40);
                if ((S.q = (S.q || 0) + a) > 0.05) {
                    S.q = 0;
                    sound('shake');
                }
            },
            tick(dt) {
                if (G.keys.has('Space')) this.shake(S.sel, dt * 0.32);
                // It is shaken towards the dish, whichever jar it comes from.
                for (const q of S.gr) {
                    const left = q.end - q.y,
                        dy = Math.min(left, q.v * dt);
                    if (left > 0) q.x += ((q.to - q.x) * dy) / left;
                    q.y += Math.max(0, dy);
                }
            },
            down(x, y) {
                const i = [0, 1, 2].find((i) => {
                    const j = this.at(i);
                    return Math.abs(x - j.x) < j.w && y > j.y - 24 && y < j.y + j.h + 30;
                });
                if (i !== undefined) S.held = S.sel = i;
            },
            move(x, y, d) {
                if (G.ptr && S.held !== undefined) this.shake(S.held, (Math.min(40, d) / H) * 0.16);
            },
            up() {
                S.held = undefined;
            },
            key(k) {
                if (k === 'ArrowLeft') S.sel = Math.max(0, S.sel - 1);
                if (k === 'ArrowRight') S.sel = Math.min(2, S.sel + 1);
            },
            next() {
                const e = S.v.map((v, i) => v - S.o.taste[i]),
                    m = e.map(Math.abs),
                    w = m.indexOf(Math.max(...m)),
                    s = 1.08 - (m[0] + m[1] + m[2]) * 0.85;
                finish(s, s > 0.88 ? 'Just right!' : `${e[w] > 0 ? 'Too much' : 'Not enough'} ${this.J[w][0].toLowerCase()}`);
            },
            paint() {
                dishArt(W / 2, H * 0.68, Math.min(W * 0.34, H * 0.26));
                for (const q of S.gr) {
                    g.fillStyle = this.J[q.i][1];
                    g.fillRect(q.x - 1.2, q.y - 1.2, 2.4, 2.4);
                }
                this.J.forEach(([n, c], i) => {
                    const j = this.at(i),
                        h = S.held === i,
                        k = G.keys.has('Space') && S.sel === i;
                    g.save();
                    g.translate(h ? G.ptr.x : j.x + (k ? Math.sin(G.t * 40) * 5 : 0), h ? G.ptr.y : j.y + j.h / 2);
                    if (h || k) g.rotate(Math.PI);
                    box(-j.w / 2, -j.h * 0.38, j.w, j.h * 0.88, 6, '#e9f1f4b0');
                    g.fillStyle = c;
                    g.fillRect(-j.w / 2 + 4, -j.h * 0.1, j.w - 8, j.h * 0.54);
                    box(-j.w / 2 - 2, -j.h * 0.55, j.w + 4, j.h * 0.2, 4, '#8d969c');
                    g.restore();
                    label(n, j.x, j.y - 10, G.kb && S.sel === i ? GOLD : '#fff', 14);
                    const w = j.w * 1.6,
                        t = S.o.taste[i];
                    meter(j.x - w / 2, j.y + j.h + 10, w, S.v[i] / 1.2, G.hard ? 0 : clamp(t - 0.1, 0, 1) / 1.2, G.hard ? 0 : clamp(t + 0.1, 0, 1) / 1.2, c);
                });
            },
        },
        /* crack eggs: not too soft, not too hard */
        crack: {
            start(o) {
                Object.assign(S, { n: 0, of: o.eggs, got: [], soft: 0, shell: [], yolk: [], t: 0 });
                say(
                    by(
                        'Tap when the needle is in the green: too soft and nothing happens, too hard and you fish out shell.',
                        'Click (or Space) when the needle is in the green: too soft and nothing happens, too hard and you fish out shell.',
                    ),
                );
            },
            v() {
                return 0.5 - 0.5 * Math.cos(S.t * (2 + S.n * 0.5) * G.lv.k);
            },
            b() {
                return { x: W / 2, y: H * 0.68, r: Math.min(W * 0.34, H * 0.26) };
            },
            tick(dt) {
                if (!S.shell.length && !S.open) S.t += dt;
                if (S.open && (S.open -= dt) <= 0) {
                    S.open = 0;
                    S.n++;
                    S.t = 0;
                    S.soft = 0;
                }
                if (S.n >= S.of && !S.shell.length && !S.end) {
                    S.end = 1;
                    finish(S.got.reduce((a, b) => a + b, 0) / S.of);
                }
            },
            hit(x, y) {
                if (S.end || S.open) return;
                if (S.shell.length) {
                    const b = this.b(),
                        i = x === undefined ? 0 : S.shell.findIndex((q) => Math.hypot(b.x + q.x * b.r - x, b.y + q.y * b.r * 0.6 - y) < 28);
                    if (i >= 0) {
                        S.shell.splice(i, 1);
                        sound('snip');
                        buzz(10);
                        if (!S.shell.length) say('Shell is out. Next egg!');
                    }
                    return;
                }
                const v = this.v(),
                    w = 0.13 * G.lv.tol;
                sound('chop');
                buzz(15);
                S.bump = 0.15;
                if (v < 0.62 - w) {
                    S.soft++;
                    pop(W / 2, H * 0.34, 'Too soft', '#fff');
                    return;
                }
                const hard = v > 0.62 + w;
                S.got.push(hard ? 0.4 : Math.max(0.5, 1 - Math.max(0, S.soft - 1) * 0.15 - (Math.abs(v - 0.62) / w) * 0.12));
                S.yolk.push([rnd(-0.4, 0.4), rnd(-0.35, 0.35)]);
                S.open = 0.7;
                if (hard) {
                    S.shell = Array.from({ length: 3 }, () => ({ x: rnd(-0.6, 0.6), y: rnd(-0.5, 0.5), r: rnd(0, 3) }));
                    pop(W / 2, H * 0.34, 'Too hard: shell!', BAD);
                    say(by('Tap the bits of shell to fish them out.', 'Click the bits of shell (or Space) to fish them out.'));
                    sound('bad');
                } else {
                    pop(W / 2, H * 0.34, 'Clean!', GOLD);
                    sound('good');
                }
            },
            down(x, y) {
                this.hit(x, y);
            },
            key(k) {
                if (k === 'Space') this.hit();
            },
            paint() {
                const b = this.b(),
                    k = 0.6;
                oval(b.x, b.y + b.r * 0.2, b.r * 1.06, b.r * k * 1.08, '#0004');
                oval(b.x, b.y + 8, b.r * 1.06, b.r * k * 1.06, '#8fa3b0');
                oval(b.x, b.y, b.r * 1.04, b.r * k * 1.04, '#dfe9ee');
                oval(b.x, b.y + 4, b.r * 0.94, b.r * k * 0.9, S.yolk.length ? '#f8f3e0' : '#b9c8d0');
                for (const [x, y] of S.yolk) {
                    oval(b.x + x * b.r, b.y + y * b.r * k, b.r * 0.22, b.r * 0.15, '#f6b126');
                    oval(b.x + x * b.r - 6, b.y + y * b.r * k - 5, b.r * 0.06, b.r * 0.035, '#fff8');
                }
                for (const q of S.shell) {
                    g.save();
                    g.translate(b.x + q.x * b.r, b.y + q.y * b.r * k);
                    g.rotate(q.r);
                    g.fillStyle = '#fff';
                    g.strokeStyle = '#c98b5e';
                    g.lineWidth = 2;
                    g.beginPath();
                    g.moveTo(-11, 6);
                    g.lineTo(-4, -9);
                    g.lineTo(3, -3);
                    g.lineTo(11, -7);
                    g.lineTo(8, 8);
                    g.closePath();
                    g.fill();
                    g.stroke();
                    g.restore();
                }
                if (S.n < S.of) {
                    const e = b.r * 0.22,
                        lift = S.open || S.shell.length ? 0 : this.v(),
                        x = b.x + b.r * 0.55,
                        y = b.y - b.r * 0.62 - lift * b.r * 0.55;
                    if (S.open || S.shell.length)
                        for (const m of [-1, 1]) {
                            g.save();
                            g.translate(x - b.r * 0.4 + m * e * 0.9, y - e * 0.6);
                            g.rotate(m * 0.8);
                            g.fillStyle = '#f0d3b0';
                            g.beginPath();
                            g.ellipse(0, 0, e * 0.8, e, 0, m > 0 ? -1.57 : 1.57, m > 0 ? 1.57 : 4.71);
                            g.fill();
                            g.restore();
                        }
                    else {
                        oval(x, y, e * 0.8, e, '#f0d3b0');
                        oval(x - e * 0.25, y - e * 0.35, e * 0.2, e * 0.3, '#fff6');
                    }
                }
                const w = Math.min(W * 0.62, 340),
                    q = 0.13 * G.lv.tol;
                label(`Egg ${Math.min(S.n + 1, S.of)} of ${S.of}`, W / 2, H * 0.13, '#fff', 14);
                meter(W / 2 - w / 2, H * 0.15, w, S.open ? 0 : this.v(), 0.62 - q, 0.62 + q, '#f0d3b0');
            },
        },
        /* flick it up and catch it */
        flip: {
            start(o) {
                Object.assign(S, { o, b: [0, 0], side: 0, z: 0, vz: 0, px: 0, cx: 0, vx: 0, n: 0, got: [], rot: 0 });
                say(
                    by(
                        'Wait until it is golden underneath, swipe up to flip, then slide the pan under it!',
                        'Wait until it is golden underneath, swipe up (or Space) to flip, then move the pan under it (drag, or left and right)!',
                    ),
                );
            },
            r() {
                return Math.min(W * 0.25, H * 0.25);
            },
            span() {
                return W * 0.5 - this.r() * 1.05;
            },
            go() {
                if (S.z > 0 || S.vz || S.end) return;
                if (S.b[S.side] < 0.25) {
                    pop(W / 2, H * 0.34, 'Too soon: it is still runny');
                    return;
                }
                S.vz = 2.35;
                S.vx = (rng() < 0.5 ? -1 : 1) * rnd(0.22, 0.36) * G.lv.k * (S.px > 0.4 ? -1 : S.px < -0.4 ? 1 : 1);
                if (Math.abs(S.cx + S.vx * 1.7) > 0.95) S.vx *= -1;
                S.vr = (TAU * 1.5) / 1.7;
                sound('loose');
                buzz(20);
            },
            tick(dt) {
                const k = G.keys;
                if (k.has('ArrowLeft')) S.px -= dt * 1.1;
                if (k.has('ArrowRight')) S.px += dt * 1.1;
                S.px = clamp(S.px, -1, 1);
                if (S.vz || S.z > 0) {
                    S.z += S.vz * dt;
                    S.vz -= 2.76 * dt;
                    S.cx = clamp(S.cx + S.vx * dt, -1, 1);
                    S.rot += S.vr * dt;
                    if (S.z <= 0) {
                        S.z = S.vz = 0;
                        S.rot = 0;
                        S.side = 1 - S.side;
                        const d = (Math.abs(S.cx - S.px) * this.span()) / this.r(),
                            v = clamp(1.25 - d / G.lv.tol, 0, 1);
                        S.got.push(v);
                        S.cx = S.px;
                        pop(W / 2, H * 0.34, v > 0.85 ? 'Caught!' : v > 0.3 ? 'Just caught it' : 'Splat! Scoop it back', v > 0.85 ? GOLD : v > 0.3 ? '#fff' : BAD);
                        sound(v > 0.3 ? 'thud' : 'bad');
                        buzz(30);
                        if (v < 0.3) S.torn = 1;
                        if (++S.n === 2) {
                            S.end = 1;
                            finish((S.got[0] + S.got[1]) * 0.25 + (goodSide(S.b[0]) + goodSide(S.b[1])) * 0.25);
                        } else say('Now the other side. Golden, flip, catch!');
                    }
                } else if (!S.end) {
                    S.cx = S.px;
                    S.b[S.side] = Math.min(1.7, S.b[S.side] + dt * 0.15 * G.lv.k);
                    if (S.b[S.side] > 1.05 && rng() < dt * 5) smoke(W / 2 + S.px * this.span(), H * 0.7, '#55504c');
                    if ((S.q = (S.q || 0) - dt) < 0) {
                        S.q = 0.4;
                        sound('sizzle');
                    }
                }
            },
            down(x, y) {
                S.y0 = y;
                S.x0 = x;
                S.p0 = S.px;
            },
            move(x, y) {
                if (!G.ptr) return;
                S.px = clamp(S.p0 + (x - S.x0) / this.span(), -1, 1);
                if (S.y0 - y > H * 0.1) {
                    S.y0 = -1e4;
                    this.go();
                }
            },
            key(k) {
                if (k === 'Space') this.go();
            },
            paint() {
                const r = this.r(),
                    x = W / 2 + S.px * this.span(),
                    y = H * 0.74,
                    k = 0.42;
                flames(W / 2, H * 0.93, W * 0.8, H * 0.07, 16);
                box(x + (S.px > 0 ? -r * 1.75 : r * 0.95), y - 5, r * 0.8, r * 0.15, 6, '#4a2f22');
                oval(x, y + r * 0.1, r * 1.08, r * k * 1.1, '#17181a');
                oval(x, y, r * 1.08, r * k * 1.08, '#3b3e43');
                oval(x, y + 3, r * 0.98, r * k * 0.94, '#1f2024');
                const cx = W / 2 + S.cx * this.span(),
                    cy = y - S.z * H * 0.46,
                    sq = S.z > 0 ? Math.max(0.08, Math.abs(Math.cos(S.rot))) * 0.9 : k * 0.86,
                    top = S.z > 0 && Math.cos(S.rot) < 0 ? S.b[S.side] : S.b[1 - S.side];
                if (S.z > 0) oval(cx, y + 4, r * 0.5, r * 0.14, '#0005');
                oval(cx, cy + 6, r * 0.86, r * sq, cooked('#d9b877', 0.3));
                oval(cx, cy, r * 0.86, r * sq, cooked('#f3dfa8', top));
                for (let i = 0; i < 12; i++) {
                    const a = i * 2.4,
                        q = r * 0.7 * Math.sqrt(i / 12);
                    oval(cx + Math.cos(a) * q, cy + Math.sin(a) * q * sq, r * 0.06, r * 0.06 * Math.max(0.3, sq), S.o.bits[i % S.o.bits.length]);
                }
                if (S.z > 0) {
                    g.strokeStyle = '#ffd65a80';
                    g.lineWidth = 2;
                    g.setLineDash([4, 6]);
                    g.beginPath();
                    g.moveTo(cx, cy);
                    g.lineTo(cx, y);
                    g.stroke();
                    g.setLineDash([]);
                }
                const w = Math.min(W * 0.6, 320);
                label('Underneath', W / 2, H * 0.13, '#fff', 14);
                meter(W / 2 - w / 2, H * 0.15, w, S.b[S.side] / 1.4, 0.46, 0.71);
            },
        },
        /* follow the line */
        draw: {
            start(o) {
                S.o = o;
                S.ink = [];
                S.x = 0.0;
                S.seg = 0;
                const z = (y0, y1, n, x0, x1) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, i % 2 ? y1 : y0]);
                S.path = !o.score
                    ? [z(-0.5, 0.5, 8, -0.72, 0.72)]
                    : [-1, 0, 1].map((i) => [
                          [i * 0.48 - 0.16, 0.5],
                          [i * 0.48 + 0.16, -0.5],
                      ]);
                S.pts = S.path.flatMap((l, s) =>
                    l.slice(1).flatMap((b, i) => Array.from({ length: 16 }, (_, k) => ({ x: l[i][0] + ((b[0] - l[i][0]) * k) / 16, y: l[i][1] + ((b[1] - l[i][1]) * k) / 16, s, d: 9 }))),
                );
                S.cur = { x: S.path[0][0][0], y: S.path[0][0][1] };
                say(
                    !o.score
                        ? by(`Draw the ${o.sauce.toLowerCase()} along the dots in one go.`, `Draw the ${o.sauce.toLowerCase()} along the dots. Or hold Space and steer with the arrow keys.`)
                        : by('Slash along the three lines, so it can open in the oven.', 'Slash along the three lines. Or hold Space and steer with the arrow keys.'),
                );
            },
            c() {
                return { x: W / 2, y: H * 0.62, r: Math.min(W * 0.42, H * 0.34), k: 0.62 };
            },
            put(x, y) {
                if (S.end) return;
                const p = S.ink[S.ink.length - 1];
                if (!p || p.cut || Math.hypot(p.x - x, p.y - y) > 0.02) {
                    S.ink.push({ x, y });
                    if ((S.q = (S.q || 0) + 1) % 5 === 0) sound(!S.o.score ? 'water' : 'snip');
                }
                for (const q of S.pts) q.d = Math.min(q.d, Math.hypot(q.x - x, q.y - y));
            },
            seg(ax, ay, bx, by2) {
                const n = Math.ceil(Math.hypot(bx - ax, by2 - ay) / 0.03) || 1;
                for (let i = 1; i <= n; i++) this.put(ax + ((bx - ax) * i) / n, ay + ((by2 - ay) * i) / n);
            },
            n(x, y) {
                const c = this.c();
                return [(x - c.x) / c.r, (y - c.y) / c.r / c.k];
            },
            done() {
                if (S.end || S.ink.length < 8) return;
                const hit = S.pts.filter((q) => q.d < 0.16).length / S.pts.length;
                if (hit < 0.93 && !S.force) {
                    say(!S.o.score ? 'Fill in what is missing, or press Done.' : 'There is a line left to slash.');
                    nextBtn('Done');
                    return;
                }
                S.end = 1;
                const t = 0.07 * G.lv.tol,
                    off = S.ink.filter((p) => !p.cut).reduce((a, p) => a + Math.min(0.3, Math.min(...S.pts.map((q) => Math.hypot(q.x - p.x, q.y - p.y)))), 0) / S.ink.filter((p) => !p.cut).length;
                finish(hit * clamp(1.35 - (off / t) * 0.55, 0.2, 1));
            },
            next() {
                S.force = 1;
                this.done();
            },
            down(x, y) {
                const [a, b] = this.n(x, y);
                S.on = 1;
                S.lx = a;
                S.ly = b;
                this.put(a, b);
            },
            move(x, y) {
                if (!S.on || !G.ptr) return;
                const [a, b] = this.n(x, y);
                this.seg(S.lx, S.ly, a, b);
                S.lx = a;
                S.ly = b;
                S.cur = { x: a, y: b };
            },
            up() {
                if (!S.on) return;
                S.on = 0;
                S.ink.push({ cut: 1, x: 9, y: 9 });
                this.done();
            },
            tick(dt) {
                const k = G.keys;
                if (!G.kb || S.end) return;
                const v = dt * 0.55,
                    o = { ...S.cur };
                S.cur.x = clamp(S.cur.x + v * (k.has('ArrowRight') - k.has('ArrowLeft')), -1, 1);
                S.cur.y = clamp(S.cur.y + v * 1.4 * (k.has('ArrowDown') - k.has('ArrowUp')), -0.8, 0.8);
                if (k.has('Space')) {
                    this.seg(o.x, o.y, S.cur.x, S.cur.y);
                    S.kd = 1;
                } else if (S.kd) {
                    S.kd = 0;
                    S.ink.push({ cut: 1, x: 9, y: 9 });
                    this.done();
                }
            },
            paint() {
                const c = this.c(),
                    X = (p) => c.x + p.x * c.r,
                    Y = (p) => c.y + p.y * c.r * c.k,
                    sauce = !S.o.score;
                if (sauce) {
                    oval(c.x, c.y + 10, c.r * 1.12, c.r * c.k * 1.12, '#0004');
                    oval(c.x, c.y, c.r * 1.1, c.r * c.k * 1.1, '#f4f0e6');
                    dishArt(c.x, c.y, c.r * 1.02, true);
                } else {
                    board(c.x, c.y, c.r * 2.2, c.r * 1.6);
                    oval(c.x, c.y + 8, c.r * 0.95, c.r * c.k * 0.85, '#9c7444');
                    oval(c.x, c.y, c.r * 0.95, c.r * c.k * 0.85, '#efdcb2');
                    oval(c.x - c.r * 0.2, c.y - c.r * 0.2, c.r * 0.5, c.r * 0.16, '#fff5');
                }
                for (const q of S.pts) {
                    const ok = q.d < 0.16;
                    oval(X(q), Y(q), ok ? 2 : 4, ok ? 2 : 4, ok ? '#7ddc9c' : sauce ? '#fff' : '#7a5a34');
                }
                for (const [a, w] of sauce
                    ? [
                          [S.o.color[0], c.r * 0.075],
                          [S.o.color[1], c.r * 0.04],
                      ]
                    : [
                          ['#a87c46', c.r * 0.09],
                          ['#fff2d4', c.r * 0.045],
                      ]) {
                    g.strokeStyle = a;
                    g.lineWidth = w;
                    g.lineCap = g.lineJoin = 'round';
                    g.beginPath();
                    let up = 1;
                    for (const p of S.ink) {
                        if (p.cut) {
                            up = 1;
                            continue;
                        }
                        up ? g.moveTo(X(p), Y(p)) : g.lineTo(X(p), Y(p));
                        up = 0;
                    }
                    g.stroke();
                }
                const x = X(S.cur),
                    y = Y(S.cur);
                g.save();
                g.translate(x, y);
                g.rotate(0.5);
                if (sauce) {
                    box(-9, -70, 18, 56, 6, S.o.color[1]);
                    g.fillStyle = '#e6d8bd';
                    g.beginPath();
                    g.moveTo(-6, -14);
                    g.lineTo(0, 0);
                    g.lineTo(6, -14);
                    g.fill();
                } else {
                    g.fillStyle = '#e6ebef';
                    g.beginPath();
                    g.moveTo(0, 0);
                    g.lineTo(9, -34);
                    g.lineTo(-3, -34);
                    g.fill();
                    box(-5, -78, 15, 46, 4, '#4a2f22');
                }
                g.restore();
            },
        },
        /* catch the right piece on the skewer */
        thread: {
            start(o) {
                const k = trio(o.foods);
                Object.assign(S, { k, n: 0, on: [], miss: 0, belt: [], T: 0 });
                S.want = [0, 1].map(() => {
                    const l = [];
                    while (l.length < 5) {
                        const q = k[Math.floor(rnd(0, 3))];
                        if (q !== l[l.length - 1]) l.push(q);
                    }
                    return l;
                });
                say(by('Tap when the next piece on the card is over the skewer.', 'Click (or Space) when the next piece on the card is over the skewer.'));
            },
            tick(dt) {
                if (S.stab) S.stab = Math.max(0, S.stab - dt);
                if (S.end) return;
                for (const b of S.belt) b.x += dt * 0.3 * G.lv.k;
                S.belt = S.belt.filter((b) => b.x < 1.15);
                if ((S.T -= dt) <= 0) {
                    S.T = 0.75 / G.lv.k;
                    const w = S.want[S.n]?.[S.on.length],
                        r = rng() < 0.5 && w ? w : S.k[Math.floor(rnd(0, 3))];
                    S.belt.push({ k: r, x: -0.1 });
                }
            },
            tap() {
                if (S.end || S.stab) return;
                S.stab = 0.22;
                const b = S.belt.filter((b) => Math.abs(b.x - 0.5) < 0.065 * Math.max(1, G.lv.tol)).sort((a, c) => Math.abs(a.x - 0.5) - Math.abs(c.x - 0.5))[0];
                if (!b) {
                    S.miss += 0.5;
                    sound('chop');
                    return;
                }
                if (b.k !== S.want[S.n][S.on.length]) {
                    S.miss++;
                    pop(W / 2, H * 0.36, 'Not that one', BAD);
                    sound('bad');
                    return;
                }
                S.belt.splice(S.belt.indexOf(b), 1);
                S.on.push(b.k);
                sound('pop');
                buzz(18);
                if (S.on.length === 5) {
                    S.n++;
                    sound('good');
                    if (S.n === 2) {
                        S.end = 1;
                        finish(1 - S.miss * 0.09);
                    } else {
                        S.on = [];
                        pop(W / 2, H * 0.36, 'One done!', GOLD);
                    }
                }
            },
            down() {
                this.tap();
            },
            key(k) {
                if (k === 'Space') this.tap();
            },
            paint() {
                const y = H * 0.45,
                    r = Math.min(W * 0.065, H * 0.055),
                    x = W / 2,
                    st = S.stab ? Math.sin((S.stab / 0.22) * 3.14) * r * 2.2 : 0;
                box(0, y - r * 1.5, W, r * 3, 0, '#3a3532');
                for (let i = 0; i < 14; i++) box(((i / 14 + (G.t * 0.3 * G.lv.k) / 1.0) % 1) * W, y - r * 1.5, 3, r * 3, 0, '#0004');
                for (const b of S.belt) piece(b.k, b.x * W, y, r * (Math.abs(b.x - 0.5) < 0.065 ? 1.12 : 1));
                const by0 = y + r * 2.6 - st;
                g.strokeStyle = '#d9b98a';
                g.lineWidth = 5;
                g.lineCap = 'round';
                g.beginPath();
                g.moveTo(x, by0);
                g.lineTo(x, H * 0.98 - st);
                g.stroke();
                g.fillStyle = '#fff2d4';
                g.beginPath();
                g.moveTo(x, by0 - 14);
                g.lineTo(x - 4, by0);
                g.lineTo(x + 4, by0);
                g.fill();
                const on = S.end ? S.want[1] : S.on;
                on.forEach((k, i) => piece(k, x, H * 0.93 - i * r * 1.55 - st, r));
                const w = S.want[Math.min(S.n, 1)],
                    cw = r * 2.5;
                box(x - cw * 2.6, H * 0.12, cw * 5.2, r * 2.7, 10, '#f3e8cfe8');
                w.forEach((k, i) => {
                    const cx = x + (i - 2) * cw,
                        cy = H * 0.12 + r * 1.35;
                    g.globalAlpha = i < on.length ? 0.3 : 1;
                    piece(k, cx, cy, r * 0.85);
                    g.globalAlpha = 1;
                    if (i === on.length) {
                        g.strokeStyle = '#d9821c';
                        g.lineWidth = 3;
                        g.beginPath();
                        g.roundRect(cx - cw * 0.46, H * 0.12 + 3, cw * 0.92, r * 2.7 - 6, 8);
                        g.stroke();
                    }
                });
                label(`Skewer ${Math.min(2, S.n + 1)} of 2`, W - 12, H * 0.12 + r * 3.5, '#fff', 14, 'right');
            },
        },
        /* four skewers over one moving fire */
        grill: {
            start(o) {
                S.o = o;
                S.s = Array.from({ length: 4 }, () => ({ b: [0, 0], side: 0, off: 0, turn: 0 }));
                S.sel = 0;
                S.hot = 0;
                say(
                    by(
                        'Tap a piece to turn it when it is golden, and tap again to take it off. The fire moves!',
                        'Click a piece to turn it when it is golden, and again to take it off. The fire moves! Keys: 1 to 4.',
                    ),
                );
            },
            at(i) {
                return tall() ? { x: W * 0.5, y: H * (0.36 + i * 0.145), w: W * 0.66 } : { x: W * 0.5, y: H * (0.36 + i * 0.14), w: W * 0.6 };
            },
            tap(i) {
                const s = S.s[i];
                if (!s || s.off) return;
                sound('sizzle');
                buzz(15);
                const v = s.b[s.side],
                    a = this.at(i);
                if (v < 0.3) {
                    pop(a.x, a.y - 10, 'Too soon');
                    return;
                }
                const q = goodSide(v);
                pop(a.x, a.y - 10, q > 0.95 ? 'Golden!' : v > 1 ? 'Burnt' : 'A bit pale', q > 0.95 ? GOLD : v > 1 ? BAD : '#fff');
                if (!s.side) {
                    s.side = 1;
                    s.turn = 0.3;
                } else {
                    s.off = 1;
                    if (S.s.every((z) => z.off)) finish(S.s.reduce((t, z) => t + goodSide(z.b[0]) + goodSide(z.b[1]), 0) / 8);
                }
            },
            down(x, y) {
                let b = -1,
                    d = 1e9;
                for (let i = 0; i < 4; i++) {
                    const e = Math.abs(this.at(i).y - y);
                    if (e < d) {
                        d = e;
                        b = i;
                    }
                }
                if (d < H * 0.075) this.tap(b);
            },
            key(k) {
                if (/^Digit[1-4]$/.test(k)) this.tap(k[5] - 1);
                if (k === 'ArrowUp') S.sel = Math.max(0, S.sel - 1);
                if (k === 'ArrowDown') S.sel = Math.min(3, S.sel + 1);
                if (k === 'Space') this.tap(S.sel);
            },
            tick(dt) {
                S.hot = 1.5 + 1.7 * Math.sin(G.t * 0.55);
                S.s.forEach((s, i) => {
                    s.turn = Math.max(0, s.turn - dt);
                    if (s.off) return;
                    const h = 0.55 + 0.75 * Math.exp(-((i - S.hot) ** 2) / 1.1);
                    s.h = h;
                    s.b[s.side] = Math.min(1.7, s.b[s.side] + dt * 0.115 * h * G.lv.k);
                    if (s.b[s.side] > 1.05 && rng() < dt * 4) smoke(this.at(i).x + rnd(-0.3, 0.3) * this.at(i).w, this.at(i).y, '#55504c');
                });
                if ((S.q = (S.q || 0) - dt) < 0) {
                    S.q = 0.4;
                    sound('sizzle');
                }
            },
            paint() {
                const a0 = this.at(0),
                    a3 = this.at(3),
                    x0 = W * 0.5 - a0.w * 0.56,
                    h = a3.y - a0.y + H * 0.13;
                box(x0, a0.y - H * 0.065, a0.w * 1.12, h, 12, '#2a2624');
                for (let i = 0; i < 4; i++) {
                    const a = this.at(i),
                        e = S.s[i].off ? 0.3 : S.s[i].h || 0.6;
                    for (let k = 0; k < 9; k++)
                        oval(x0 + (a0.w * 1.12 * (k + 0.5)) / 9, a.y + 8, a0.w * 0.05, 9, mix('#4a1c10', '#ff8a2e', clamp(e - 0.4 + 0.12 * Math.sin(G.t * 6 + k * 2 + i), 0, 1)));
                    if (!S.s[i].off) flames(W / 2, a.y + H * 0.045, a.w, H * 0.085 * Math.max(0, e - 0.6), 9);
                }
                g.strokeStyle = '#777d82';
                g.lineWidth = 3;
                for (let k = 0; k <= 12; k++) {
                    const x = x0 + (a0.w * 1.12 * k) / 12;
                    g.beginPath();
                    g.moveTo(x, a0.y - H * 0.065);
                    g.lineTo(x, a0.y - H * 0.065 + h);
                    g.stroke();
                }
                const K = trio(S.o.foods).map((f) => [f.c, f.c2, f.shape]),
                    sk = G.d.kind === 'skewers' || G.steps.some((q) => q.do === 'thread');
                S.s.forEach((s, i) => {
                    const a = this.at(i),
                        r = Math.min(H * 0.045, a.w * 0.075);
                    if (s.off) {
                        label('Off the fire', a.x, a.y + 5, '#a9e6b8', 14);
                        return;
                    }
                    if (G.kb && S.sel === i) {
                        g.strokeStyle = GOLD;
                        g.lineWidth = 2;
                        g.strokeRect(a.x - a.w / 2, a.y - r * 1.4, a.w, r * 2.8);
                    }
                    if (sk) {
                        g.strokeStyle = '#d9b98a';
                        g.lineWidth = 4;
                        g.beginPath();
                        g.moveTo(a.x - a.w * 0.5, a.y);
                        g.lineTo(a.x + a.w * 0.5, a.y);
                        g.stroke();
                    }
                    const sq = s.turn ? Math.abs(Math.cos((s.turn / 0.3) * 3.14)) : 1;
                    if (!sk) {
                        const f = S.o.foods[i % Math.min(2, S.o.foods.length)];
                        g.save();
                        g.translate(a.x, a.y);
                        g.scale(1, Math.max(0.15, sq));
                        const L = a.w * (f.shape === 'round' ? 0.22 : 0.6),
                            b = s.b[1 - s.side];
                        whole(f.shape === 'fish' ? 'fish' : f.shape, -L / 2, L / 2, 0, r * (f.shape === 'round' ? 0.75 : 1), cooked(f.c, b));
                        if (b > 0.45) {
                            g.strokeStyle = `rgba(50,22,8,${clamp((b - 0.4) * 0.9, 0, 0.75)})`;
                            g.lineWidth = 4;
                            for (let k = -2; k < 3; k++) {
                                g.beginPath();
                                g.moveTo(k * L * 0.15 - 5, -r * 0.7);
                                g.lineTo(k * L * 0.15 + 5, r * 0.7);
                                g.stroke();
                            }
                        }
                        g.restore();
                    } else
                        for (let k = 0; k < 5; k++) {
                            const q = K[(k + i) % 3];
                            g.save();
                            g.translate(a.x + (k - 2) * a.w * 0.15, a.y);
                            g.scale(1, Math.max(0.15, sq));
                            piece({ c: q[0], c2: q[1], shape: q[2] }, 0, 0, r, s.b[1 - s.side]);
                            g.restore();
                        }
                    const v = s.b[s.side],
                        gold = v >= 0.65 && v <= 1;
                    ring(a.x + a.w * 0.5 + 4, a.y, 13, -1.57, 4.71, '#000a', 7);
                    ring(a.x + a.w * 0.5 + 4, a.y, 13, -1.57, -1.57 + TAU * clamp(v / 1.0, 0.02, 1), v > 1 ? '#ff5a3a' : gold ? GOLD : '#fff', 5);
                    label(s.side ? 'off' : 'turn', a.x + a.w * 0.5 + 4, a.y + 30, gold ? GOLD : '#ffffff90', 12);
                });
            },
        },
        /* cover it all with the brush */
        spread: {
            start(o) {
                S.o = o;
                S.loafy = G.d.kind !== 'skewers';
                S.N = 16;
                S.M = 9;
                S.cell = new Float32Array(S.N * S.M);
                S.load = 1;
                S.x = 0;
                S.y = 0;
                S.extra = 0;
                nextBtn('Enough');
                say(`Spread ${o.coat.toLowerCase()} over all of it${by('', ' (or steer with the arrow keys)')}. When the brush runs dry, dip it in the pot again.`);
            },
            c() {
                return { x: W * 0.45, y: H * 0.62, w: Math.min(W * 0.68, H * 0.85), h: Math.min(H * 0.44, W * 0.6) };
            },
            pot() {
                return tall() ? { x: W * 0.87, y: H * 0.25, r: W * 0.095 } : { x: W * 0.88, y: H * 0.45, r: H * 0.1 };
            },
            inside(i, j) {
                if (!S.loafy) return true;
                const x = ((i + 0.5) / S.N) * 2 - 1,
                    y = ((j + 0.5) / S.M) * 2 - 1;
                return x * x + y * y < 0.95;
            },
            rub(x, y) {
                const c = this.c(),
                    p = this.pot(),
                    // By the way it went, not by the moment: a slow, careful hand spreads no thicker than a quick one.
                    far = clamp(Math.hypot(x - S.x, y - S.y) / 14, 0.04, 1);
                S.x = x;
                S.y = y;
                if (Math.hypot(x - p.x, y - p.y) < p.r * 1.25) {
                    if (S.load < 0.9) {
                        sound('pop');
                        buzz(10);
                    }
                    S.load = 1;
                    return;
                }
                if (S.load <= 0 || S.end) return;
                const u = ((x - c.x) / c.w + 0.5) * S.N,
                    v = ((y - c.y) / c.h + 0.5) * S.M;
                let n = 0;
                for (let j = 0; j < S.M; j++)
                    for (let i = 0; i < S.N; i++) {
                        const d = Math.hypot((i + 0.5 - u) / 1.9, (j + 0.5 - v) / 1.55);
                        if (d < 1 && this.inside(i, j)) {
                            const k = j * S.N + i,
                                was = S.cell[k];
                            S.cell[k] = Math.min(3, was + 0.26 * far * (1 - d * 0.5));
                            if (was > 2.8) S.extra += 0.0004 * far;
                            n++;
                        }
                    }
                if (n) {
                    S.load = Math.max(0, S.load - 0.011 * far);
                    if ((S.q = (S.q || 0) + far) > 7) {
                        S.q = 0;
                        sound('shake');
                    }
                }
                if (!S.load && !S.told) {
                    S.told = 1;
                    pop(x, y - 30, 'Dry! Dip it again');
                }
                if (this.cov() > 0.985) {
                    S.end = 1;
                    finish(1 - Math.min(0.25, S.extra));
                }
            },
            cov() {
                let a = 0,
                    b = 0;
                for (let j = 0; j < S.M; j++)
                    for (let i = 0; i < S.N; i++)
                        if (this.inside(i, j)) {
                            b++;
                            if (S.cell[j * S.N + i] > 0.45) a++;
                        }
                return a / b;
            },
            next() {
                S.end = 1;
                finish(this.cov() - Math.min(0.25, S.extra));
            },
            down(x, y) {
                S.told = 0;
                this.rub(x, y);
            },
            move(x, y) {
                if (G.ptr) {
                    const n = Math.ceil(Math.hypot(x - S.x, y - S.y) / 14),
                        a = S.x,
                        b = S.y;
                    for (let i = 1; i <= n; i++) this.rub(a + ((x - a) * i) / n, b + ((y - b) * i) / n);
                }
            },
            tick(dt) {
                const k = G.keys;
                if (!G.kb) return;
                if (!S.x) {
                    S.x = W * 0.45;
                    S.y = H * 0.6;
                }
                const v = dt * W * 0.65,
                    dx = k.has('ArrowRight') - k.has('ArrowLeft'),
                    dy = k.has('ArrowDown') - k.has('ArrowUp');
                if (dx || dy) {
                    S.told = S.load > 0 ? 0 : S.told;
                    this.rub(clamp(S.x + dx * v, 0, W), clamp(S.y + dy * v, 0, H));
                }
            },
            paint() {
                const c = this.c(),
                    p = this.pot(),
                    col = S.o.color,
                    rgb = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)).join(',');
                if (S.loafy) {
                    board(c.x, c.y, c.w * 1.12, c.h * 1.2);
                    baked(c.x, c.y, c.w / 2, c.h / 2);
                } else {
                    box(c.x - c.w * 0.56, c.y - c.h * 0.6, c.w * 1.12, c.h * 1.2, 14, '#e9e3d6');
                    for (let i = 0; i < 4; i++) skewer(c.x, c.y + (i - 1.5) * c.h * 0.26, c.w, c.h * 0.11, i);
                }
                for (let j = 0; j < S.M; j++)
                    for (let i = 0; i < S.N; i++) {
                        const v = S.cell[j * S.N + i];
                        if (v > 0.05) {
                            oval(c.x + ((i + 0.5) / S.N - 0.5) * c.w, c.y + ((j + 0.5) / S.M - 0.5) * c.h, (c.w / S.N) * 0.85, (c.h / S.M) * 0.8, `rgba(${rgb},${Math.min(0.6, v * 0.42)})`);
                        }
                    }
                oval(p.x, p.y + p.r * 0.2, p.r * 1.1, p.r * 0.75, '#0004');
                oval(p.x, p.y, p.r * 1.1, p.r * 0.75, '#e9e3d6');
                oval(p.x, p.y, p.r * 0.9, p.r * 0.58, col);
                if (!S.load) ring(p.x, p.y, p.r * (1.3 + 0.08 * Math.sin(G.t * 8)), 0, 7, GOLD, 4);
                const x = S.x || c.x,
                    y = S.y || c.y;
                g.save();
                g.translate(x, y);
                g.rotate(0.6);
                box(-5, -88, 10, 66, 4, '#8a5c34');
                box(-11, -26, 22, 28, 5, '#d9b98a');
                oval(0, 2, 10, 7, S.load ? col : '#fff3');
                g.restore();
                const w = Math.min(W * 0.5, 280);
                label('Covered', W / 2, H * 0.13, '#fff', 14);
                meter(W / 2 - w / 2, H * 0.15, w, this.cov(), 0.93, 1);
                box(x - 20, y + 16, 40, 6, 3, '#0008');
                box(x - 20, y + 16, 40 * S.load, 6, 3, col);
            },
        },
        /* push the way the dough asks */
        knead: {
            D: [
                ['ArrowRight', 0],
                ['ArrowDown', 1.571],
                ['ArrowLeft', 3.142],
                ['ArrowUp', 4.712],
            ],
            start() {
                Object.assign(S, { n: 0, of: 10, got: [], sx: 1, sy: 1, t: 0 });
                this.ask();
                say(by('Swipe the dough the way the arrow points, when the ring closes on it.', 'Drag the way the arrow points (or press that arrow key), when the ring closes on it.'));
            },
            ask() {
                let d;
                do d = Math.floor(rnd(0, 4));
                while (d === S.d);
                S.d = d;
                S.t = 1;
                S.did = 0;
            },
            tick(dt) {
                S.sx += (1 - S.sx) * dt * 3;
                S.sy += (1 - S.sy) * dt * 3;
                if (S.end) return;
                S.t -= dt * 0.62 * G.lv.k * (1 + S.n * 0.035);
                if (S.t < -0.28 && !S.did) this.push(-1);
                if (S.did && (S.did -= dt) <= 0) {
                    if (++S.n >= S.of) {
                        S.end = 1;
                        finish(S.got.reduce((a, b) => a + b, 0) / S.of);
                    } else this.ask();
                }
            },
            push(d) {
                if (S.did || S.end || (d >= 0 && S.t > 0.6)) return;
                const e = Math.abs(S.t),
                    ok = d === S.d,
                    v = !ok ? 0 : clamp(1.25 - e / (0.32 * G.lv.tol), 0.25, 1),
                    c = this.c();
                S.got.push(v);
                S.did = 0.28;
                pop(c.x, c.y - c.r * 1.35, !ok ? (d < 0 ? 'Too late' : 'Wrong way') : v > 0.85 ? 'Good push!' : S.t > 0 ? 'Early' : 'Late', v > 0.85 ? GOLD : v ? '#fff' : BAD);
                if (d >= 0) {
                    const h = d % 2 === 0;
                    S.sx = h ? 1.35 : 0.75;
                    S.sy = h ? 0.75 : 1.35;
                    sound('thud');
                    buzz(22);
                } else sound('bad');
            },
            c() {
                return { x: W / 2, y: H * 0.6, r: Math.min(W * 0.25, H * 0.2) };
            },
            down(x, y) {
                S.a = [x, y];
            },
            move(x, y) {
                if (!G.ptr || !S.a) return;
                const dx = x - S.a[0],
                    dy = y - S.a[1];
                if (Math.hypot(dx, dy) < H * 0.06) return;
                S.a = null;
                this.push(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3);
            },
            key(k) {
                const i = this.D.findIndex((d) => d[0] === k);
                if (i >= 0) this.push(i);
            },
            paint() {
                const c = this.c(),
                    s = S.n / S.of;
                board(c.x, c.y + 10, c.r * 3.4, c.r * 2.5);
                oval(c.x, c.y + 14, c.r * 1.12 * S.sx, c.r * 0.8 * S.sy, '#8a653b60');
                oval(c.x, c.y, c.r * 1.08 * S.sx, c.r * 0.8 * S.sy, '#d9bd88');
                oval(c.x - 4, c.y - 7, c.r * 1.02 * S.sx, c.r * 0.72 * S.sy, '#efdcb2');
                for (let i = 0; i < 9; i++)
                    if (i / 9 > s - 0.05) {
                        const a = i * 2.4;
                        oval(c.x + Math.cos(a) * c.r * 0.6 * S.sx, c.y - 6 + Math.sin(a) * c.r * 0.4 * S.sy, c.r * 0.07, c.r * 0.05, '#cfae72');
                    }
                if (!S.end && !S.did) {
                    const near = Math.abs(S.t) < 0.2;
                    arrow(c.x, c.y - 6, c.r * 0.42, this.D[S.d][1], near ? '#d9621c' : '#8a5c34');
                    ring(c.x, c.y - 6, c.r * (0.62 + Math.max(-0.12, S.t) * 0.95), 0, 7, near ? GOLD : '#fff9', near ? 7 : 4);
                    ring(c.x, c.y - 6, c.r * 0.62, 0, 7, '#d9621c70', 2);
                }
                label(`${Math.min(S.of, S.n + 1)} of ${S.of}`, c.x, c.y + c.r * 1.6 + 8, '#fff', 15);
            },
        },
        /* keep the oven hot and take it out in time */
        bake: {
            start() {
                Object.assign(S, { b: 0, h: 0.5, rise: 0, out: 0, bad: 0 });
                nextBtn('Take it out');
                say(
                    by(
                        'Tap the bellows to keep the heat in the green. Take it out when it is golden brown.',
                        'Click the bellows (or Space) to keep the heat in the green. Take it out when it is golden brown.',
                    ),
                );
            },
            blow() {
                if (S.end) return;
                S.h = Math.min(1, S.h + 0.13);
                S.puff = 0.25;
                sound('fire');
                buzz(12);
            },
            down() {
                this.blow();
            },
            key(k) {
                if (k === 'Space') this.blow();
            },
            tick(dt) {
                S.puff = Math.max(0, (S.puff || 0) - dt);
                if (S.end) return;
                S.h = Math.max(0, S.h - dt * (0.11 + 0.05 * Math.sin(G.t * 0.9)) * G.lv.k);
                const a = 0.5 - 0.13 * G.lv.tol,
                    z = 0.5 + 0.13 * G.lv.tol,
                    ok = S.h > a && S.h < z;
                S.b = Math.min(1.7, S.b + dt * (S.h <= a ? 0.03 : ok ? 0.068 : 0.12) * G.lv.k);
                if (ok) S.rise = Math.min(1, S.rise + dt * 0.09);
                else S.bad += dt;
                if (S.b > 1.02 && rng() < dt * 6) smoke(W / 2 + rnd(-60, 60), H * 0.4, '#55504c');
                if (S.b > 0.8 && !S.told) {
                    S.told = 1;
                    pop(W / 2, H * 0.3, 'It smells ready...', GOLD);
                    sound('pop');
                }
            },
            next() {
                S.end = 1;
                const v = S.b,
                    col = v < 0.5 ? 0.3 : v < 0.78 ? 0.3 + (v - 0.5) * 2.5 : v <= 1 ? 1 : 1 - (v - 1) * 2.4;
                finish(col * 0.75 + 0.25 * clamp(1.15 - S.bad * 0.1, 0, 1), v < 0.72 ? 'Still pale inside' : v > 1.05 ? 'A bit too dark' : undefined);
            },
            paint() {
                const w = Math.min(W * 0.86, H * 1.05),
                    h = H * 0.6,
                    x = W / 2 - w / 2,
                    y = H * 0.27;
                box(x, y, w, h, 20, '#7a5a4a');
                for (let r = 0; r < 6; r++) for (let i = 0; i < 8; i++) box(x + 6 + ((i + (r % 2) * 0.5) * w) / 8.5, y + 6 + (r * h) / 6.1, w / 9.2, h / 7, 3, r % 2 ? '#8c6a58' : '#84624f');
                const ox = W / 2,
                    oy = y + h * 0.62,
                    ow = w * 0.37,
                    oh = h * 0.52;
                g.fillStyle = '#1c0f0a';
                g.beginPath();
                g.moveTo(ox - ow, oy + oh * 0.55);
                g.lineTo(ox - ow, oy - oh * 0.2);
                g.quadraticCurveTo(ox - ow, oy - oh * 0.85, ox, oy - oh * 0.85);
                g.quadraticCurveTo(ox + ow, oy - oh * 0.85, ox + ow, oy - oh * 0.2);
                g.lineTo(ox + ow, oy + oh * 0.55);
                g.fill();
                const gl = g.createRadialGradient(ox, oy + oh * 0.4, 10, ox, oy, ow);
                gl.addColorStop(0, `rgba(255,140,40,${0.25 + S.h * 0.6})`);
                gl.addColorStop(1, 'rgba(255,90,20,0)');
                g.fillStyle = gl;
                g.fillRect(ox - ow, oy - oh * 0.8, ow * 2, oh * 1.35);
                flames(ox, oy + oh * 0.53, ow * 1.8, oh * (0.12 + S.h * 0.75), 10);
                if (!S.end) baked(ox, oy + oh * 0.12, ow * 0.62, oh * (0.2 + 0.12 * S.rise), S.b);
                box(ox - ow * 0.8, oy + oh * 0.34, ow * 1.6, 6, 2, '#5a5f64');
                const bx = Math.min(W - U() * 0.11, x + w * 0.97),
                    by1 = y + h * 0.86,
                    s = U() * 0.085,
                    q = 1 - (S.puff ? 0.45 : 0);
                g.strokeStyle = '#2a1a10';
                g.lineWidth = 3;
                g.fillStyle = '#b5763f';
                g.beginPath();
                g.moveTo(bx - s * 2, by1);
                g.lineTo(bx, by1 - s * q);
                g.lineTo(bx + s * 1.2, by1 - s * 0.9 * q);
                g.lineTo(bx + s * 1.2, by1 + s * 0.9 * q);
                g.lineTo(bx, by1 + s * q);
                g.closePath();
                g.fill();
                g.stroke();
                label('Bellows', bx - s * 0.2, by1 + s * 1.7, '#fff', 13);
                const mw = Math.min(W * 0.42, 250);
                label('Heat', W / 2 - mw / 2 - 10, H * 0.135 + 11, '#fff', 14, 'right');
                meter(W / 2 - mw / 2, H * 0.135, mw, S.h, 0.5 - 0.13 * G.lv.tol, 0.5 + 0.13 * G.lv.tol, '#ff8a3a');
                label('Food', W / 2 - mw / 2 - 10, H * 0.195 + 11, '#fff', 14, 'right');
                meter(W / 2 - mw / 2, H * 0.195, mw, S.b / 1.4, 0.78 / 1.4, 1 / 1.4, cooked('#efdcb2', S.b));
            },
        },
        /* ---- twelve more, after the steps of Cooking Mama ---- */
        /* long strokes down the skin, not too fast */
        peel: {
            start(o) {
                Object.assign(S, { f: o.food, n: 0, of: 2, nick: 0, long: 0, sel: 0 });
                this.fresh();
                say(
                    by(
                        'Draw your finger down each strip of skin. Slowly: too fast and you cut into it.',
                        'Drag down each strip of skin, not too fast. Or choose a strip with left and right and hold Space.',
                    ),
                );
            },
            fresh() {
                S.p = Array.from({ length: 5 }, () => 0);
                S.in = 1;
            },
            f() {
                const h = H * 0.52,
                    w = Math.min(W * 0.52, h * 0.78);
                return { x: W / 2 - w / 2, y: H * 0.36, w, h };
            },
            pull(i, to, speed) {
                if (S.p[i] >= 1 || S.in > 0.1 || S.end) return;
                if (to < S.p[i] || to > S.p[i] + 0.3) return;
                if (speed > 2.3 / G.lv.k && !S.sore) {
                    S.sore = 0.6;
                    S.nick++;
                    pop(W / 2, H * 0.3, 'Too fast!', BAD);
                    sound('bad');
                    buzz(30);
                }
                const was = S.p[i];
                S.p[i] = Math.min(1, to);
                if (Math.floor(was * 6) !== Math.floor(S.p[i] * 6)) sound('grate');
                if (S.p[i] > 0.93) {
                    S.p[i] = 1;
                    const q = this.f();
                    bits(q.x + (q.w * (i + 0.5)) / 5, q.y + q.h, S.f.c, 6, 60);
                    sound('pop');
                    buzz(12);
                    if (S.p.every((v) => v === 1)) {
                        if (++S.n >= S.of) {
                            S.end = 1;
                            finish(1 - S.nick * 0.09 - Math.max(0, S.long - 16) * 0.02);
                        } else {
                            S.gone = 0.45;
                        }
                    }
                }
            },
            tick(dt) {
                S.long += dt;
                S.in = Math.max(0, S.in - dt * 3);
                S.sore = Math.max(0, (S.sore || 0) - dt);
                if (S.gone && (S.gone -= dt) <= 0) {
                    S.gone = 0;
                    this.fresh();
                }
                if (G.keys.has('Space')) this.pull(S.sel, S.p[S.sel] + dt * 0.95, 0);
            },
            at(x, y) {
                const q = this.f();
                return [Math.floor(((x - q.x) / q.w) * 5), (y - q.y) / q.h];
            },
            down(x, y) {
                S.v = 0;
                S.ly = y;
                S.lt = G.t;
                const [i, v] = this.at(x, y);
                if (i >= 0 && i < 5) {
                    S.sel = i;
                    if (v < 0.25) this.pull(i, Math.max(v, 0.02), 0);
                }
            },
            move(x, y) {
                if (!G.ptr) return;
                const q = this.f(),
                    dt = Math.max(0.012, G.t - S.lt);
                S.v += ((y - S.ly) / q.h / dt - S.v) * Math.min(1, dt * 9);
                S.ly = y;
                S.lt = G.t;
                const [i, v] = this.at(x, y);
                if (i < 0 || i > 4) return;
                S.sel = i;
                if (v > S.p[i]) this.pull(i, Math.min(v, S.p[i] + 0.3), S.v);
            },
            key(k) {
                if (k === 'ArrowLeft') S.sel = Math.max(0, S.sel - 1);
                if (k === 'ArrowRight') S.sel = Math.min(4, S.sel + 1);
            },
            paint() {
                const q = this.f(),
                    r = q.w / 2;
                board(W / 2, q.y + q.h / 2, q.w * 1.7, q.h * 1.12);
                g.save();
                g.translate(S.in * W, 0);
                const body = () => {
                    g.beginPath();
                    g.ellipse(W / 2, q.y + q.h / 2, r, q.h / 2, 0, 0, 7);
                };
                g.save();
                body();
                g.clip();
                g.fillStyle = S.f.c2;
                g.fillRect(q.x, q.y, q.w, q.h);
                g.fillStyle = '#ffffff30';
                g.fillRect(q.x + q.w * 0.2, q.y, q.w * 0.12, q.h);
                S.p.forEach((p, i) => {
                    const x = q.x + (q.w * i) / 5;
                    if (p < 1) {
                        g.fillStyle = mix(S.f.c, '#000000', 0.06 * (i % 2));
                        g.fillRect(x, q.y + q.h * p, q.w / 5 + 1, q.h);
                        g.fillStyle = '#0002';
                        for (let k = 0; k < 5; k++) g.fillRect(x + (((k * 37) % 20) / 20) * q.w * 0.18, q.y + q.h * (p + ((1 - p) * (k + 0.5)) / 5), 5, 3);
                    }
                });
                g.restore();
                g.strokeStyle = '#0003';
                g.lineWidth = 3;
                body();
                g.stroke();
                const p = S.p[S.sel],
                    x = q.x + (q.w * (S.sel + 0.5)) / 5;
                if (p > 0 && p < 1) {
                    g.strokeStyle = S.f.c;
                    g.lineWidth = q.w * 0.13;
                    g.lineCap = 'round';
                    g.beginPath();
                    g.moveTo(x, q.y + q.h * p);
                    g.quadraticCurveTo(x + 26, q.y + q.h * p - 22 - p * 20, x + 12 + p * 16, q.y + q.h * p + 14);
                    g.stroke();
                }
                if (p < 1) {
                    const y = q.y + q.h * Math.max(0.04, p);
                    g.save();
                    g.translate(x, y);
                    box(-q.w * 0.13, -8, q.w * 0.26, 12, 5, '#dfe6ea');
                    box(-5, -62, 10, 54, 5, '#8a3d2c');
                    g.restore();
                    if (G.kb || !p) arrow(x, y + 26, 9, 1.571, GOLD);
                }
                g.restore();
                label(`${S.f.name} ${Math.min(S.of, S.n + 1)} of ${S.of}`, W / 2, H * 0.15);
                const w = Math.min(W * 0.5, 280);
                meter(W / 2 - w / 2, H * 0.19, w, clamp(((S.v || 0) / 3.4) * (G.ptr ? 1 : 0), 0, 1), 0.02, 2.3 / G.lv.k / 3.4);
                label('Speed', W / 2 - w / 2 - 10, H * 0.19 + 11, '#fff', 13, 'right');
            },
        },
        /* rub, knock it clean, stop before the knuckles */
        grate: {
            start(o) {
                Object.assign(S, { f: o.food, p: 0, clog: 0, x: 0.5, y: 0, pile: [], ow: 0 });
                nextBtn('That is enough');
                say(
                    by(
                        "Rub up and down. When it clogs, tap the grater's handle. Stop when only a little is left!",
                        'Drag up and down (or press up and down in turn). When it clogs, click the handle (or left). Stop when only a little is left!',
                    ),
                );
            },
            f() {
                const h = H * 0.56;
                return { x: W * 0.46, y: H * 0.3, w: Math.min(W * 0.36, h * 0.6), h };
            },
            rub(d) {
                if (S.end) return;
                const slow = S.clog > 1 ? 0.12 : 1;
                S.p += d * 0.052 * slow;
                S.clog = Math.min(1.25, S.clog + d * 0.085 * G.lv.k);
                if ((S.q = (S.q || 0) + d) > 0.55) {
                    S.q = 0;
                    sound(S.clog > 1 ? 'bad' : 'grate');
                    if (S.clog <= 1) {
                        S.pile.push([rnd(-1, 1), rnd(0, 1)]);
                    } else if (!S.told) {
                        S.told = 1;
                        pop(W / 2, H * 0.26, 'Clogged! Tap the handle');
                    }
                }
                if (S.p >= 1) {
                    S.end = 1;
                    S.ow = 1;
                    buzz([60, 40, 60]);
                    finish(0.35, 'Ow, my knuckles!');
                }
            },
            knock() {
                if (S.clog < 0.15) return;
                S.clog = 0;
                S.told = 0;
                S.hit = 0.2;
                sound('thud');
                buzz(20);
                const q = this.f();
                bits(q.x, q.y + q.h, S.f.c2, 14, 40);
            },
            next() {
                S.end = 1;
                const v = S.p;
                finish(v > 0.84 ? 1 : 1 - (0.84 - v) * 1.7, v > 0.84 ? 'Just in time!' : v > 0.6 ? 'There was more in it' : 'Hardly any');
            },
            down(x, y) {
                const q = this.f();
                if (y < q.y + 6) this.knock();
                S.ly = y;
            },
            move(x, y) {
                if (!G.ptr) return;
                const q = this.f();
                S.y = clamp((y - q.y) / q.h, 0, 1);
                if (y > q.y) this.rub(Math.abs(y - S.ly) / q.h);
                S.ly = y;
            },
            key(k) {
                if ((k === 'ArrowUp' || k === 'ArrowDown') && k !== S.k) {
                    S.k = k;
                    S.y = k === 'ArrowUp' ? 0.2 : 0.8;
                    this.rub(0.6);
                }
                if (k === 'ArrowLeft') this.knock();
                if (k === 'Space') this.next();
            },
            tick(dt) {
                S.hit = Math.max(0, (S.hit || 0) - dt);
            },
            paint() {
                const q = this.f(),
                    dy = S.hit ? Math.sin(S.hit * 40) * 6 : 0;
                oval(q.x, q.y + q.h * 1.02, q.w * 1.1, H * 0.06, '#e9e3d6');
                for (const [a, b] of S.pile) oval(q.x + a * q.w * 0.75 * (1 - b * 0.5), q.y + q.h * (1.02 - b * 0.07 * Math.min(1, S.pile.length / 20)), 9, 3, S.f.c2, a);
                g.save();
                g.translate(0, dy);
                g.strokeStyle = S.clog > 1 ? GOLD : '#8a5c34';
                g.lineWidth = 14;
                g.beginPath();
                g.arc(q.x, q.y + 4, q.w * 0.32, Math.PI, 0);
                g.stroke();
                g.fillStyle = '#aeb8bf';
                g.beginPath();
                g.moveTo(q.x - q.w * 0.42, q.y);
                g.lineTo(q.x + q.w * 0.42, q.y);
                g.lineTo(q.x + q.w * 0.55, q.y + q.h);
                g.lineTo(q.x - q.w * 0.55, q.y + q.h);
                g.fill();
                for (let r = 0; r < 9; r++)
                    for (let i = 0; i < 6; i++) {
                        const x = q.x + (i - 2.5 + (r % 2) * 0.4) * q.w * 0.14,
                            y = q.y + q.h * (0.08 + r * 0.1);
                        oval(x, y, 5, 3.4, '#4d565c');
                        if (((r * 7 + i * 3) % 10) / 10 < S.clog - 0.1) oval(x, y + 2, 7, 5, S.f.c2);
                    }
                g.restore();
                const s = q.w * 0.42 * (1 - S.p * 0.78),
                    y = q.y + q.h * (0.12 + S.y * 0.76);
                if (!S.end || !S.ow) piece({ ...S.f, size: 1 }, q.x, y, s);
                oval(q.x + s * 0.5, y - s * 0.3, 15, 11, '#e8b890');
                oval(q.x + s * 0.5 + 8, y - s * 0.3 + 14, 15, 11, '#e2ae84');
                oval(q.x + s * 0.5 + 26, y - s * 0.3 + 4, 26, 20, '#e8b890');
                const w = Math.min(W * 0.5, 280);
                label('Grated', W / 2 - w / 2 - 10, H * 0.13 + 11, '#fff', 13, 'right');
                meter(W / 2 - w / 2, H * 0.13, w, S.p, 0.84, 0.97);
                label('Clogged', W / 2 - w / 2 - 10, H * 0.19 + 11, '#fff', 13, 'right');
                meter(W / 2 - w / 2, H * 0.19, w, S.clog / 1.25, 0, 0, S.clog > 1 ? '#ff5a3a' : '#b9c4ca');
            },
        },
        /* against the grain */
        scale: {
            start(o) {
                Object.assign(S, {
                    f: o.food,
                    c: Array.from({ length: 60 }, (_, i) => ({ u: ((i % 12) + 0.5 + (Math.floor(i / 12) % 2) * 0.4) / 12.5, v: (Math.floor(i / 12) + 0.5) / 5, on: 1 })),
                    long: 0,
                    wrong: 0,
                    kx: 0.5,
                    ky: 0.5,
                });
                S.of = S.c.filter((q) => this.inside(q)).length;
                say(
                    by(
                        'Scrape from the tail to the head: from right to left. The other way does nothing.',
                        'Scrape from the tail to the head: drag from right to left. Or hold Space and steer with the arrow keys.',
                    ),
                );
            },
            inside(q) {
                return ((q.u - 0.46) / 0.5) ** 2 + ((q.v - 0.5) / 0.52) ** 2 < 1;
            },
            f() {
                const w = Math.min(W * 0.72, H * 1.05);
                return { x: W / 2 - w / 2, y: H * 0.6, w, h: Math.min(w * 0.42, H * 0.4) };
            },
            scrape(ax, ay, bx, by2) {
                const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by2 - ay) / 0.03));
                let hit = 0;
                const right = bx > ax;
                for (let i = 1; i <= n; i++) {
                    const x = ax + ((bx - ax) * i) / n,
                        y = ay + ((by2 - ay) * i) / n;
                    S.kx = x;
                    S.ky = y;
                    if (right || S.end) continue;
                    for (const q of S.c)
                        if (q.on && this.inside(q) && Math.abs(q.u - x) < 0.05 && Math.abs(q.v - y) < 0.13 * Math.max(1, G.lv.tol)) {
                            q.on = 0;
                            hit++;
                        }
                }
                if (right && !S.told && bx - ax > 0.01 && S.c.some((q) => q.on && Math.abs(q.u - bx) < 0.06 && Math.abs(q.v - by2) < 0.12)) {
                    S.wrong++;
                    if (S.wrong > 14) {
                        S.told = 1;
                        pop(W / 2, H * 0.32, 'The other way!');
                    }
                }
                if (hit) {
                    const q = this.f();
                    bits(q.x + bx * q.w, q.y + (by2 - 0.5) * q.h, '#dfeaf0', hit * 2, 170);
                    if ((S.q = (S.q || 0) - 1) < 0) {
                        S.q = 2;
                        sound('grate');
                    }
                }
                if (!S.end && !S.c.some((q) => q.on && this.inside(q))) {
                    S.end = 1;
                    finish(1 - Math.max(0, S.long - 11 / G.lv.k) * 0.035);
                }
            },
            n(x, y) {
                const q = this.f();
                return [(x - q.x) / q.w, (y - q.y) / q.h + 0.5];
            },
            down(x, y) {
                [S.lx, S.ly] = this.n(x, y);
            },
            move(x, y) {
                const [a, b] = this.n(x, y);
                if (G.ptr) this.scrape(S.lx, S.ly, a, b);
                else {
                    S.kx = a;
                    S.ky = b;
                }
                S.lx = a;
                S.ly = b;
            },
            tick(dt) {
                S.long += dt;
                if (!G.kb) return;
                const k = G.keys,
                    v = dt * 0.75,
                    x = clamp(S.kx + v * (k.has('ArrowRight') - k.has('ArrowLeft')), -0.02, 1),
                    y = clamp(S.ky + v * 1.5 * (k.has('ArrowDown') - k.has('ArrowUp')), 0, 1);
                if (k.has('Space')) this.scrape(S.kx, S.ky, x, y);
                S.kx = x;
                S.ky = y;
            },
            paint() {
                const q = this.f();
                board(W / 2, q.y, q.w * 1.16, q.h * 1.5);
                fishShape(q.x, q.y, q.w, q.h, S.f.c);
                for (const s of S.c)
                    if (s.on && this.inside(s)) {
                        const x = q.x + s.u * q.w,
                            y = q.y + (s.v - 0.5) * q.h;
                        g.strokeStyle = '#ffffff90';
                        g.fillStyle = mix(S.f.c, '#ffffff', 0.25 + 0.1 * Math.sin(s.u * 20 + G.t * 2));
                        g.lineWidth = 1.5;
                        g.beginPath();
                        g.arc(x, y, q.w * 0.042, 1.2, 5.08);
                        g.closePath();
                        g.fill();
                        g.stroke();
                    }
                const x = q.x + S.kx * q.w,
                    y = q.y + (S.ky - 0.5) * q.h;
                g.save();
                g.translate(x, y);
                g.rotate(0.25);
                g.fillStyle = '#e6ebef';
                g.beginPath();
                g.moveTo(-4, -26);
                g.lineTo(9, -26);
                g.lineTo(9, 26);
                g.lineTo(-4, 20);
                g.fill();
                box(-3, 24, 11, 52, 4, '#4a2f22');
                g.restore();
                for (let i = 0; i < 3; i++) arrow(W / 2 + (1 - i) * 34, q.y - q.h * 0.62, 11, Math.PI, `rgba(255,214,90,${0.35 + 0.5 * Math.max(0, Math.sin(G.t * 5 - i))})`);
                const w = Math.min(W * 0.5, 280);
                label(S.f.name, W / 2, H * 0.13);
                meter(W / 2 - w / 2, H * 0.16, w, 1 - S.c.filter((s) => s.on && this.inside(s)).length / S.of, 0.97, 1);
            },
        },
        /* remember the list */
        gather: {
            start(o) {
                const more = ['Salt', 'Egg', 'Carrot', 'Mushroom', 'Cheese', 'Lemon', 'Cabbage', 'Pepper', 'Onion', 'Herbs', 'Milk', 'Berries'].map(foodLook),
                    all = [...o.foods];
                for (const f of more.sort(() => rng() - 0.5)) if (all.length < 8 && !all.some((x) => x.name.toLowerCase() === f.name.toLowerCase() || x.c === f.c)) all.push(f);
                const n = G.hard ? 5 : G.easy ? 3 : 4;
                Object.assign(S, {
                    list: [...all.slice(0, Math.max(n, 3))].sort(() => rng() - 0.5).slice(0, n),
                    all: [...all].sort(() => rng() - 0.5),
                    n: 0,
                    miss: 0,
                    show: G.easy ? 4.5 : 3.4,
                    sel: 0,
                    peeks: 0,
                    bowl: [],
                });
                say('Remember the order on the card.');
            },
            at(i) {
                const cols = tall() ? 2 : 4,
                    rows = Math.ceil(S.all.length / cols),
                    w = Math.min(W * 0.92, 720) / cols,
                    h = Math.min((H * 0.5) / rows, 96);
                return { x: W / 2 + ((i % cols) - (cols - 1) / 2) * w, y: H * 0.4 + h / 2 + Math.floor(i / cols) * h, w: w - 10, h: h - 10 };
            },
            tap(i) {
                if (S.show > 0 || S.end || S.bowl.includes(i)) return;
                const f = S.all[i];
                if (!f) return;
                if (f === S.list[S.n]) {
                    S.bowl.push(i);
                    S.n++;
                    sound('pop');
                    buzz(12);
                    const a = this.at(i);
                    bits(a.x, a.y, f.c2, 8);
                    if (S.n >= S.list.length) {
                        S.end = 1;
                        finish(1 - S.miss * 0.2 - S.peeks * 0.1);
                    }
                } else {
                    S.miss++;
                    const a = this.at(i);
                    pop(a.x, a.y, S.list.includes(f) ? 'Not yet!' : 'That is not on the list', BAD);
                    sound('bad');
                    buzz(40);
                }
            },
            next() {
                S.peeks++;
                S.show = 1.8;
                nextBtn('');
            },
            tick(dt) {
                if (S.show > 0 && (S.show -= dt) <= 0) {
                    say(by('Now tap them in that order.', 'Now click them in that order (or arrow keys and Space).'));
                    nextBtn('Look again');
                }
            },
            down(x, y) {
                const i = S.all.findIndex((_, k) => {
                    const a = this.at(k);
                    return Math.abs(x - a.x) < a.w / 2 && Math.abs(y - a.y) < a.h / 2;
                });
                if (i >= 0) {
                    S.sel = i;
                    this.tap(i);
                }
            },
            key(k) {
                const cols = tall() ? 2 : 4;
                if (k === 'Space') this.tap(S.sel);
                const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[k];
                if (d && S.all[S.sel + d]) S.sel += d;
            },
            paint() {
                const n = S.list.length,
                    cw = Math.min((W * 0.94) / n, 120),
                    y = H * 0.1;
                box(W / 2 - (cw * n) / 2 - 8, y, cw * n + 16, H * 0.22, 10, '#f3e8cf');
                S.list.forEach((f, i) => {
                    const x = W / 2 + (i - (n - 1) / 2) * cw;
                    if (S.show > 0 || i < S.n) {
                        piece(f, x, y + H * 0.085, Math.min(cw * 0.26, H * 0.055));
                        label(`${i + 1}. ${f.name}`, x, y + H * 0.19, '#3a2a1c', Math.min(13, cw / 7.5), 'center', 0);
                    } else label('?', x, y + H * 0.13, '#a08a68', 26, 'center', 0);
                });
                S.all.forEach((f, i) => {
                    const a = this.at(i),
                        used = S.bowl.includes(i);
                    g.globalAlpha = S.show > 0 ? 0.25 : used ? 0.3 : 1;
                    box(a.x - a.w / 2, a.y - a.h / 2, a.w, a.h, 10, G.kb && S.sel === i ? '#6b4a22' : '#2b2420e0');
                    piece(f, a.x - a.w / 2 + a.h * 0.5, a.y, a.h * 0.27);
                    label(used ? '✓' : f.name, a.x + a.h * 0.3, a.y + 5, '#fff', Math.min(15, a.w / 8));
                    g.globalAlpha = 1;
                });
            },
        },
        /* the outline is the goal */
        roll: {
            wordAt: 0.5, // the meters are where words usually go
            start() {
                Object.assign(S, { n: 0, got: [] });
                this.fresh();
                nextBtn('That is it');
                say(
                    by(
                        'Roll the way it must grow: up and down for longer, sideways for wider. Fill the outline, not more.',
                        'Drag up and down to make it longer, sideways to make it wider (or the arrow keys). Fill the outline, not more.',
                    ),
                );
            },
            fresh() {
                const long = rng() < 0.5;
                S.want = S.n ? (long ? [1.05, 0.66] : [0.62, 1.02]) : [0.92, 0.92];
                S.w = 0.42;
                S.h = 0.4;
                S.a = 0;
            },
            c() {
                return { x: W / 2, y: H * 0.6, r: Math.min(W * 0.4, H * 0.32) };
            },
            push(dx, dy) {
                if (S.end || S.rest) return;
                const k = 0.105 * G.lv.k;
                S.w += Math.abs(dx) * k;
                S.h += Math.abs(dy) * k;
                if (Math.abs(dx) > Math.abs(dy)) S.a = 1.571;
                else S.a = 0;
                if ((S.q = (S.q || 0) + Math.abs(dx) + Math.abs(dy)) > 0.8) {
                    S.q = 0;
                    sound('roll');
                }
                S.w = Math.min(1.35, S.w);
                S.h = Math.min(1.35, S.h);
            },
            next() {
                if (S.rest) return;
                const e = Math.abs(S.w - S.want[0]) + Math.abs(S.h - S.want[1]),
                    v = clamp(1.1 - (e / G.lv.tol) * 1.7, 0, 1),
                    over = S.w > S.want[0] + 0.1 || S.h > S.want[1] + 0.1;
                S.got.push(v);
                pop(W / 2, H * this.wordAt, v > 0.88 ? 'A perfect fit!' : over ? 'Too thin at the edge' : v > 0.5 ? 'Close' : 'Still too thick', v > 0.88 ? GOLD : '#fff');
                sound(v > 0.6 ? 'good' : 'bad');
                S.rest = 0.8;
            },
            tick(dt) {
                if (S.rest && (S.rest -= dt) <= 0) {
                    S.rest = 0;
                    if (++S.n >= 2) {
                        S.end = 1;
                        finish((S.got[0] + S.got[1]) / 2);
                    } else this.fresh();
                }
                const k = G.keys;
                this.push((k.has('ArrowRight') || k.has('ArrowLeft')) * dt * 3.2, (k.has('ArrowUp') || k.has('ArrowDown')) * dt * 3.2);
            },
            down(x, y) {
                S.lx = x;
                S.ly = y;
                S.px = x;
                S.py = y;
            },
            move(x, y) {
                if (!G.ptr) return;
                const r = this.c().r;
                this.push((x - S.lx) / r, (y - S.ly) / r);
                S.lx = x;
                S.ly = y;
                S.px = x;
                S.py = y;
            },
            paint() {
                const c = this.c(),
                    Y = 0.86;
                board(c.x, c.y, c.r * 2.9, c.r * 2.35);
                for (let i = 0; i < 26; i++) oval(c.x + Math.cos(i * 2.4) * c.r * 1.2 * Math.sqrt(i / 26), c.y + Math.sin(i * 2.4) * c.r * Math.sqrt(i / 26), 5, 3, '#fff6e040');
                oval(c.x, c.y + 6, c.r * S.w, c.r * S.h * Y, '#a07a4860');
                oval(c.x, c.y, c.r * S.w, c.r * S.h * Y, '#f0ddb4');
                oval(c.x - c.r * 0.08, c.y - c.r * 0.08, c.r * S.w * 0.78, c.r * S.h * Y * 0.74, '#f8ebcc');
                const e = Math.max(Math.abs(S.w - S.want[0]), Math.abs(S.h - S.want[1]));
                g.strokeStyle = e < 0.07 * G.lv.tol ? '#7ddc9c' : '#d9621c';
                g.lineWidth = 4;
                g.setLineDash([9, 7]);
                g.beginPath();
                g.ellipse(c.x, c.y, c.r * S.want[0], c.r * S.want[1] * Y, 0, 0, 7);
                g.stroke();
                g.setLineDash([]);
                const px = G.ptr ? S.px : c.x + Math.sin(G.t * 5) * (S.a ? 20 : 0),
                    py = G.ptr ? S.py : c.y + c.r * 0.1;
                g.save();
                g.translate(clamp(px, c.x - c.r, c.x + c.r), clamp(py, c.y - c.r, c.y + c.r));
                g.rotate(S.a);
                box(-c.r * 0.95, -7, c.r * 1.9, 14, 7, '#7a4c2a');
                box(-c.r * 0.62, -17, c.r * 1.24, 34, 10, '#c98f5e');
                box(-c.r * 0.58, -13, c.r * 1.16, 7, 4, '#e6b98a');
                g.restore();
                label(`Dough ${Math.min(2, S.n + 1)} of 2`, W / 2, H * 0.16);
                [
                    ['Wide', S.w, S.want[0]],
                    ['Long', S.h, S.want[1]],
                ].forEach(([t, v, w0], i) => {
                    const w = Math.min(W * 0.34, 170),
                        x = W / 2 + (i ? 12 : -12 - w);
                    meter(x, H * 0.19, w, v / 1.35, (w0 - 0.07 * G.lv.tol) / 1.35, (w0 + 0.07 * G.lv.tol) / 1.35);
                    label(t, x + w / 2, H * 0.19 + 32, '#fff', 13);
                });
            },
        },
        /* fill, then fold the way it asks */
        fold: {
            start(o) {
                Object.assign(S, { f: o.foods[0], n: 0, got: [] });
                this.fresh();
                say(
                    by(
                        'Hold to put in the filling and let go in the green. Then swipe the way each arrow points.',
                        'Hold the mouse (or Space) for the filling and let go in the green. Then drag, or press, the way each arrow points.',
                    ),
                );
            },
            fresh() {
                S.v = 0;
                S.st = 0;
                S.turn = [0, 1, 2, 3].sort(() => rng() - 0.5).slice(0, 3);
                S.k = 0;
                S.bad = 0;
                S.t = 0;
                S.shut = 0;
            },
            D: ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'],
            c() {
                return { x: W / 2, y: H * 0.6, r: Math.min(W * 0.3, H * 0.25) };
            },
            go(d) {
                if (S.st !== 1 || S.rest) return;
                if (d === S.turn[S.k]) {
                    S.k++;
                    sound('roll');
                    buzz(14);
                    if (S.k >= 3) {
                        const f = clamp(1.15 - Math.abs(S.v - 0.62) / (0.24 * G.lv.tol), 0.1, 1),
                            v = clamp(f - S.bad * 0.22 - Math.max(0, S.t - 4 / G.lv.k) * 0.06, 0, 1);
                        S.got.push(v);
                        S.rest = 0.7;
                        S.shut = 1;
                        pop(W / 2, H * 0.32, S.v > 0.88 ? 'It bursts at the seams' : S.v < 0.34 ? 'A thin one' : v > 0.85 ? 'Neat!' : 'It holds', v > 0.85 ? GOLD : '#fff');
                        sound(v > 0.5 ? 'good' : 'bad');
                    }
                } else {
                    S.bad++;
                    pop(W / 2, H * 0.32, 'The other way', BAD);
                    sound('bad');
                }
            },
            tick(dt) {
                if (S.rest) {
                    if ((S.rest -= dt) <= 0) {
                        S.rest = 0;
                        if (++S.n >= 3) {
                            S.end = 1;
                            S.n = 2;
                            finish(S.got.reduce((a, b) => a + b, 0) / 3);
                        } else this.fresh();
                    }
                    return;
                }
                if (S.end) return;
                if (S.st === 0) {
                    const on = (G.ptr && S.held) || G.keys.has('Space');
                    if (on) {
                        S.v = Math.min(1.1, S.v + dt * 0.52 * G.lv.k);
                        S.was = 1;
                        if ((S.q = (S.q || 0) - dt) < 0) {
                            S.q = 0.14;
                            sound('pop');
                        }
                    } else if (S.was) {
                        S.was = 0;
                        if (S.v > 0.12) S.st = 1;
                    }
                } else S.t += dt;
            },
            down(x, y) {
                S.a = [x, y];
                S.held = S.st === 0;
            },
            up() {
                S.held = 0;
            },
            move(x, y) {
                if (!G.ptr || !S.a || S.st !== 1 || S.held) return;
                const dx = x - S.a[0],
                    dy = y - S.a[1];
                if (Math.hypot(dx, dy) < H * 0.07) return;
                S.a = null;
                this.go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3);
            },
            key(k) {
                const d = this.D.indexOf(k);
                if (d >= 0) this.go(d);
            },
            paint() {
                const c = this.c();
                board(c.x, c.y + 6, c.r * 3.1, c.r * 2.4);
                if (S.shut) dumpling(c.x, c.y, c.r * 0.8);
                else {
                    oval(c.x, c.y + 6, c.r, c.r * 0.84, '#8a653b60');
                    oval(c.x, c.y, c.r, c.r * 0.84, '#f3e4c2');
                    oval(c.x, c.y - 3, c.r * 0.92, c.r * 0.76, '#fbf1d8');
                    const n = Math.round(S.v * 20);
                    for (let i = 0; i < n; i++)
                        piece(
                            { ...S.f, c: i % 3 ? S.f.c : '#8fae5f', size: 0.6, rot: i },
                            c.x + Math.cos(i * 2.4) * c.r * 0.6 * Math.sqrt(i / 22),
                            c.y + Math.sin(i * 2.4) * c.r * 0.5 * Math.sqrt(i / 22),
                            c.r * 0.17,
                        );
                    for (let i = 0; i < S.k; i++) {
                        const a = S.turn[i] * 1.571 + Math.PI;
                        g.save();
                        g.translate(c.x, c.y);
                        g.rotate(a);
                        g.fillStyle = '#ecd9b0';
                        g.beginPath();
                        g.ellipse(c.r * 0.52, 0, c.r * 0.5, c.r * 0.72, 0, 0, 7);
                        g.fill();
                        g.strokeStyle = '#cbb07e';
                        g.lineWidth = 3;
                        g.stroke();
                        g.restore();
                    }
                    if (S.st === 1 && S.k < 3) {
                        oval(c.x, c.y, c.r * 0.4, c.r * 0.4, '#0009');
                        arrow(c.x, c.y, c.r * 0.28, S.turn[S.k] * 1.571, GOLD);
                    }
                }
                for (let i = 0; i < S.got.length; i++) dumpling(W * 0.12 + i * U() * 0.16, H * 0.9, U() * 0.07);
                const w = Math.min(W * 0.55, 300);
                label(`${Math.min(3, S.n + 1)} of 3`, W / 2, H * 0.14);
                meter(W / 2 - w / 2, H * 0.17, w, S.v / 1.1, (0.62 - 0.15 * G.lv.tol) / 1.1, (0.62 + 0.15 * G.lv.tol) / 1.1, S.f.c2);
            },
        },
        /* mind the hands */
        pound: {
            start() {
                Object.assign(S, { t: 0, n: 0, of: 12, got: [], did: 0, down: 0, beat: 1.5 / G.lv.k, ow: 0 });
                say(by('Tap when the hands are away. They turn the dough between two blows!', 'Click (or Space) when the hands are away. They turn the dough between two blows!'));
            },
            ph() {
                return S.t / S.beat;
            },
            hit() {
                if (S.end || S.did) return;
                const p = this.ph();
                S.down = 0.22;
                if (p < 0.46) {
                    S.did = 1;
                    S.ow = 0.7;
                    S.got.push(0);
                    pop(W / 2, H * 0.32, 'Ow! My fingers!', BAD);
                    sound('bad');
                    buzz([50, 40, 50]);
                    return;
                }
                const v = clamp(1.2 - Math.abs(p - 0.72) / (0.24 * G.lv.tol), 0.45, 1);
                S.did = 1;
                S.got.push(v);
                sound('thud');
                buzz(24);
                bits(W / 2, H * 0.7, '#fffaf0', 6, 90);
                if (v > 0.95) pop(W / 2, H * 0.34, 'Thump!', GOLD);
            },
            tick(dt) {
                S.down = Math.max(0, S.down - dt);
                S.ow = Math.max(0, S.ow - dt);
                if (S.end) return;
                S.t += dt;
                if (S.t >= S.beat) {
                    if (!S.did) {
                        S.got.push(0.15);
                        pop(W / 2, H * 0.34, 'Missed the beat');
                    }
                    S.did = 0;
                    S.t = 0;
                    S.n++;
                    S.beat = Math.max(0.72, S.beat * 0.965);
                    if (S.n >= S.of) {
                        S.end = 1;
                        S.n = S.of - 1;
                        finish(S.got.reduce((a, b) => a + b, 0) / S.of);
                    }
                }
            },
            down() {
                this.hit();
            },
            key(k) {
                if (k === 'Space') this.hit();
            },
            paint() {
                const x = W / 2,
                    y = H * 0.7,
                    r = Math.min(W * 0.27, H * 0.24),
                    p = this.ph(),
                    inn = S.end ? 0 : p < 0.38 ? 1 : p < 0.5 ? 1 - (p - 0.38) / 0.12 : p > 0.94 ? (p - 0.94) / 0.06 : 0,
                    sq = S.down > 0.1 ? 0.7 : 1;
                box(x - r * 1.1, y, r * 2.2, r * 0.95, 20, '#7a5230');
                oval(x, y + r * 0.95, r * 1.1, r * 0.3, '#5f3f24');
                oval(x, y, r * 1.12, r * 0.42, '#a9774a');
                oval(x, y, r * 0.95, r * 0.33, '#5f3f24');
                oval(x, y - r * 0.05, (r * 0.7) / sq, r * 0.3 * sq, '#e6dccb');
                oval(x, y - r * 0.12, (r * 0.64) / sq, r * 0.25 * sq, '#fffaf0');
                const hx = x + r * (1.9 - inn * 1.35),
                    hy = y - r * 0.18 + (S.ow ? Math.sin(G.t * 50) * 5 : 0),
                    skin = S.ow ? '#f07a5a' : '#e8b890';
                box(hx, hy - 14, r * 1.7, 30, 14, '#5d6d8a');
                oval(hx - 4, hy, r * 0.27, r * 0.15, skin);
                for (let i = 0; i < 3; i++) oval(hx - r * 0.22, hy - 8 + i * 8, r * 0.13, 5, skin);
                const up = S.down ? 0 : 1,
                    my = y - r * (0.35 + up * 0.95);
                g.save();
                g.translate(x - r * 0.05, my);
                g.rotate(-0.12 * up);
                box(-r * 0.24, -r * 0.55, r * 0.48, r * 0.72, 10, '#c99561');
                box(-r * 0.24, -r * 0.1, r * 0.48, r * 0.1, 0, '#8a5c34');
                box(-r * 1.5, -r * 0.27, r * 1.3, r * 0.13, 6, '#a9774a');
                g.restore();
                const w = Math.min(W * 0.55, 300);
                label(`${Math.min(S.of, S.n + 1)} of ${S.of}`, x, H * 0.14);
                meter(x - w / 2, H * 0.17, w, clamp(p, 0, 1), 0.72 - 0.17 * G.lv.tol, Math.min(0.94, 0.72 + 0.17 * G.lv.tol));
            },
        },
        /* the angle that empties the pot and not the plate */
        drain: {
            start() {
                Object.assign(S, { tilt: 0, v: 0, w: 1, lost: 0, t: 0, fall: [] });
                S.food = G.d.foods[0];
                say(
                    by(
                        'Hold to tip the pot, let go to ease it back. Keep the needle in the green: the green moves.',
                        'Hold the mouse (or Space) to tip the pot, let go to ease it back. Keep the needle in the green: the green moves.',
                    ),
                );
            },
            band() {
                const c = 0.56 + 0.17 * Math.sin(S.t * 1.05) - 0.08 * (1 - S.w);
                return [c - 0.105 * G.lv.tol, c + 0.105 * G.lv.tol];
            },
            tick(dt) {
                for (const q of S.fall) {
                    q.y += q.vy * dt;
                    q.vy += 500 * dt;
                    q.x += q.vx * dt;
                }
                S.fall = S.fall.filter((q) => q.y < H);
                if (S.end) {
                    S.tilt = Math.max(0, S.tilt - dt);
                    return;
                }
                S.t += dt;
                const on = G.ptr || G.keys.has('Space');
                S.v = clamp(S.v + (on ? 1.5 : -1.7) * dt * G.lv.k, -0.75, 0.75);
                S.tilt = clamp(S.tilt + S.v * dt, 0, 1);
                if (S.tilt <= 0 || S.tilt >= 1) S.v = 0;
                const [a, z] = this.band(),
                    c = this.lip();
                if (S.tilt >= a && S.tilt <= z) {
                    S.w -= dt * 0.125;
                    if ((S.q = (S.q || 0) - dt) < 0) {
                        S.q = 0.3;
                        sound('water');
                    }
                } else if (S.tilt > z) {
                    S.w -= dt * 0.16;
                    if ((S.n = (S.n || 0) - dt) < 0) {
                        S.n = 0.35;
                        S.lost++;
                        S.fall.push({ x: c[0], y: c[1], vx: -40, vy: 20, r: rnd(0, 3) });
                        sound('bad');
                        buzz(25);
                        if (S.lost % 3 === 1) pop(c[0], c[1] - 20, 'The food slips!', BAD);
                    }
                } else if (S.tilt > 0.2) S.w -= dt * 0.025;
                if (S.w <= 0) {
                    S.w = 0;
                    S.end = 1;
                    finish(1 - S.lost * 0.075 - Math.max(0, S.t - 14) * 0.02);
                }
            },
            lip() {
                const r = Math.min(W * 0.26, H * 0.22),
                    a = -S.tilt * 1.1;
                return [W * 0.56 - Math.cos(a) * r - Math.sin(a) * -r * 0.7, H * 0.5 - Math.sin(a) * r - r * 0.5];
            },
            paint() {
                const r = Math.min(W * 0.26, H * 0.22),
                    [lx, ly] = this.lip(),
                    [a, z] = this.band(),
                    wet = !S.end && S.tilt > 0.2 && S.w > 0;
                box(W * 0.08, H * 0.84, W * 0.44, H * 0.13, 16, '#8a979e');
                oval(W * 0.3, H * 0.84, W * 0.22, H * 0.035, '#59656c');
                oval(W * 0.3, H * 0.845, W * 0.2, H * 0.028, '#8ec4dc');
                if (wet) {
                    g.strokeStyle = '#a8daeecc';
                    g.lineWidth = 5 + 18 * clamp(S.tilt - 0.2, 0, 0.5);
                    g.lineCap = 'round';
                    g.beginPath();
                    g.moveTo(lx, ly);
                    g.quadraticCurveTo(lx - 26, ly + 20, lx - 30, H * 0.84);
                    g.stroke();
                    smoke(lx - 20, H * 0.75, '#ffffff');
                    if (G.bits.length > 60) G.bits.splice(0, 20);
                }
                for (const q of S.fall) piece({ ...S.food, rot: q.r }, q.x, q.y, 11);
                g.save();
                g.translate(W * 0.56, H * 0.5);
                g.rotate(-S.tilt * 1.1);
                box(r * 0.95, -r * 0.35, r * 0.9, r * 0.17, 8, '#3a2a20');
                oval(0, -r * 0.5, r, r * 0.26, '#6d767c');
                g.save();
                g.beginPath();
                g.ellipse(0, -r * 0.5, r * 0.9, r * 0.2, 0, 0, 7);
                g.clip();
                g.fillStyle = S.w > 0.15 ? '#8ec4dc' : '#5a6268';
                g.fillRect(-r, -r, r * 2, r);
                for (let i = 0; i < 26; i++) {
                    g.strokeStyle = i % 2 ? '#f6e6b4' : '#e2c987';
                    g.lineWidth = 5;
                    g.beginPath();
                    g.arc(Math.cos(i * 2.4) * r * 0.6, -r * 0.5 + Math.sin(i * 2.4) * r * 0.12, r * 0.2, i, i + 2.4);
                    g.stroke();
                }
                g.restore();
                g.fillStyle = '#7d878d';
                g.beginPath();
                g.moveTo(-r, -r * 0.5);
                g.quadraticCurveTo(0, -r * 0.02, r, -r * 0.5);
                g.lineTo(r * 0.92, r * 0.42);
                g.quadraticCurveTo(0, r * 0.75, -r * 0.92, r * 0.42);
                g.fill();
                g.fillStyle = '#ffffff25';
                g.fillRect(-r * 0.6, -r * 0.2, r * 0.16, r * 0.6);
                g.restore();
                const w = Math.min(W * 0.6, 330);
                label('Tilt', W / 2 - w / 2 - 10, H * 0.14 + 11, '#fff', 13, 'right');
                meter(W / 2 - w / 2, H * 0.14, w, S.tilt, a, z);
                label('Water', W / 2 - w / 2 - 10, H * 0.2 + 11, '#fff', 13, 'right');
                meter(W / 2 - w / 2, H * 0.2, w, S.w, 0, 0, '#8ec4dc');
            },
        },
        /* the foam keeps coming */
        skim: {
            start() {
                Object.assign(S, { foam: [], t: 0, T: 0.4, over: 0, got: 0, lx: 0, ly: 0, kx: 0, ky: 0, of: 14 });
                say(
                    by(
                        'Wipe the foam off before it boils over. Careful, it comes faster and faster.',
                        'Drag over the foam to skim it off (or hold Space and steer with the arrow keys) before it boils over.',
                    ),
                );
            },
            c() {
                return { x: W / 2, y: H * 0.6, r: Math.min(W * 0.4, H * 0.33) };
            },
            tick(dt) {
                if (S.end) return;
                S.t += dt;
                const k = G.keys;
                if (G.kb) {
                    S.kx = clamp(S.kx + dt * 1.6 * (k.has('ArrowRight') - k.has('ArrowLeft')), -0.9, 0.9);
                    S.ky = clamp(S.ky + dt * 1.6 * (k.has('ArrowDown') - k.has('ArrowUp')), -0.9, 0.9);
                    if (k.has('Space')) this.wipe(S.kx, S.ky, dt * 3.4);
                }
                if ((S.T -= dt) <= 0 && S.t < S.of - 1.5) {
                    S.T = Math.max(0.42, 1.15 - S.t * 0.055) / G.lv.k;
                    const a = rnd(0, TAU),
                        r = Math.sqrt(rng()) * 0.75;
                    S.foam.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, s: 0.1 });
                }
                for (const f of S.foam) f.s = Math.min(0.5, f.s + dt * 0.075 * G.lv.k);
                const sum = this.sum();
                if (sum > 1 && !S.cool) {
                    S.over++;
                    S.cool = 1.6;
                    S.foam = S.foam.slice(3);
                    const c = this.c();
                    bits(c.x, c.y - c.r * 0.5, '#fff6e0', 24, 260);
                    pop(W / 2, H * 0.32, 'It boils over!', BAD);
                    sound('fire');
                    buzz([60, 40, 60]);
                }
                S.cool = Math.max(0, (S.cool || 0) - dt);
                if ((S.q = (S.q || 0) - dt) < 0) {
                    S.q = 0.9;
                    sound('boil');
                }
                if (S.t >= S.of) {
                    S.end = 1;
                    finish(1 - S.over * 0.2 - sum * 0.18);
                }
            },
            sum() {
                return S.foam.reduce((a, f) => a + f.s, 0) / 2.3;
            },
            wipe(x, y, p) {
                S.kx = x;
                S.ky = y;
                for (const f of S.foam) if (Math.hypot(f.x - x, f.y - y) < f.s * 0.6 + 0.16) f.s -= p;
                const n = S.foam.length;
                S.foam = S.foam.filter((f) => f.s > 0.05);
                if (S.foam.length < n) {
                    S.got++;
                    sound('pop');
                    buzz(8);
                }
            },
            n(x, y) {
                const c = this.c();
                return [(x - c.x) / c.r, (y - c.y) / c.r / 0.62];
            },
            down(x, y) {
                const [a, b] = this.n(x, y);
                this.wipe(a, b, 0.05);
                S.lx = a;
                S.ly = b;
            },
            move(x, y) {
                const [a, b] = this.n(x, y);
                if (G.ptr) this.wipe(a, b, Math.min(0.3, Math.hypot(a - S.lx, b - S.ly) * 0.75));
                else {
                    S.kx = clamp(a, -0.9, 0.9);
                    S.ky = clamp(b, -0.9, 0.9);
                }
                S.lx = a;
                S.ly = b;
            },
            paint() {
                const c = this.c(),
                    k = c.r * 0.62,
                    sum = this.sum();
                flames(c.x, c.y + k * 1.35, c.r * 1.6, c.r * 0.3, 9);
                oval(c.x, c.y + c.r * 0.16, c.r * 1.08, k * 1.1, '#22252a');
                oval(c.x, c.y, c.r * 1.08, k * 1.08, '#4a4f57');
                oval(c.x, c.y + 4, c.r * 0.96, k * 0.94, G.d.soup);
                for (let i = 0; i < 15; i++) {
                    const a = i * 2.4 + G.t * 0.12,
                        q = c.r * 0.75 * Math.sqrt(i / 15);
                    piece({ ...G.d.foods[i % G.d.foods.length], size: 0.7, rot: i }, c.x + Math.cos(a) * q, c.y + 4 + Math.sin(a) * q * 0.62 + Math.sin(G.t * 6 + i) * 2, c.r * 0.08);
                }
                for (let i = 0; i < 9; i++) ring(c.x + Math.cos(i * 1.7) * c.r * 0.6, c.y + Math.sin(i * 2.9) * k * 0.6, 3 + ((G.t * 14 + i * 5) % 9), 0, 7, '#ffffff50', 1.5);
                for (const f of S.foam)
                    for (let i = 0; i < 6; i++) {
                        const a = i * 1.05 + f.x * 9;
                        oval(c.x + (f.x + Math.cos(a) * f.s * 0.45) * c.r, c.y + (f.y + Math.sin(a) * f.s * 0.45) * k, f.s * c.r * 0.42, f.s * c.r * 0.3, i % 2 ? '#fff6e0f0' : '#efe2c2f0');
                    }
                const x = c.x + S.kx * c.r,
                    y = c.y + S.ky * k;
                g.strokeStyle = '#8a5c34';
                g.lineWidth = 9;
                g.lineCap = 'round';
                g.beginPath();
                g.moveTo(x + 10, y - 6);
                g.lineTo(x + c.r * 0.45, y - c.r * 0.7);
                g.stroke();
                oval(x, y, c.r * 0.15, c.r * 0.09, '#cfd8dd');
                for (let i = 0; i < 5; i++) oval(x + Math.cos(i * 1.26) * c.r * 0.08, y + Math.sin(i * 1.26) * c.r * 0.045, 2.5, 2, '#6d767c');
                const w = Math.min(W * 0.6, 330);
                label('Foam', W / 2 - w / 2 - 10, H * 0.14 + 11, '#fff', 13, 'right');
                meter(W / 2 - w / 2, H * 0.14, w, sum, 0, 0.5, sum > 0.75 ? '#ff5a3a' : '#fff6e0');
                label('Time', W / 2 - w / 2 - 10, H * 0.2 + 11, '#fff', 13, 'right');
                meter(W / 2 - w / 2, H * 0.2, w, S.t / S.of, 0, 0, '#7ddc9c');
            },
        },
        /* hot oil, five things to watch */
        fry: {
            start(o) {
                Object.assign(S, { p: Array.from({ length: 5 }, (_, i) => ({ f: o.foods[i % o.foods.length], st: 0, b: 0, z: 0, r: rnd(0.8, 1.25) })), heat: 1, sel: 0 });
                say(
                    by(
                        'Tap a piece to drop it in. Take it out when it is golden. Too many at once cool the oil!',
                        'Click a piece to drop it in (or keys 1 to 5). Take it out when it is golden. Too many at once cool the oil!',
                    ),
                );
            },
            c() {
                return { x: W / 2, y: H * 0.62, r: Math.min(W * 0.43, H * 0.34) };
            },
            at(i) {
                const c = this.c(),
                    q = S.p[i],
                    a = (i * TAU) / 5 - 1.57;
                return q.st === 1 ? { x: c.x + Math.cos(a) * c.r * 0.56 + Math.sin(G.t * 2 + i) * 4, y: c.y + Math.sin(a) * c.r * 0.33 } : { x: W * (0.14 + i * 0.18), y: q.st ? H * 0.93 : H * 0.24 };
            },
            size() {
                return Math.min(W * 0.075, H * 0.07);
            },
            tap(i) {
                const q = S.p[i];
                if (!q || S.end || q.st === 2) return;
                const a = this.at(i);
                if (q.st === 0) {
                    q.st = 1;
                    q.z = 1;
                    S.heat -= 0.17;
                    sound('sizzle');
                    buzz(15);
                    bits(a.x, a.y, '#ffd98a', 4);
                } else if (q.b < 0.3) pop(a.x, a.y - 14, 'Still raw');
                else {
                    q.st = 2;
                    const v = goodSide(q.b);
                    pop(a.x, a.y - 14, v > 0.95 ? 'Golden!' : q.b > 1 ? 'Burnt' : 'A bit pale', v > 0.95 ? GOLD : q.b > 1 ? BAD : '#fff');
                    sound(v > 0.7 ? 'good' : 'bad');
                    buzz(20);
                    if (S.p.every((z) => z.st === 2)) {
                        S.end = 1;
                        finish(S.p.reduce((t, z) => t + goodSide(z.b), 0) / 5);
                    }
                }
            },
            tick(dt) {
                S.heat += (1 - S.heat) * dt * 0.32;
                let n = 0;
                S.p.forEach((q, i) => {
                    q.z = Math.max(0, q.z - dt * 2);
                    if (q.st !== 1) return;
                    n++;
                    q.b = Math.min(1.7, q.b + dt * 0.145 * G.lv.k * q.r * clamp(S.heat, 0.25, 1));
                    if (q.b > 1.05 && rng() < dt * 5) {
                        const a = this.at(i);
                        smoke(a.x, a.y, '#55504c');
                    }
                });
                if (n && (S.q = (S.q || 0) - dt) < 0) {
                    S.q = 0.45;
                    sound('sizzle');
                }
            },
            down(x, y) {
                let b = -1,
                    d = this.size() * 1.9;
                S.p.forEach((q, i) => {
                    const a = this.at(i),
                        e = Math.hypot(a.x - x, a.y - y);
                    if (q.st < 2 && e < d) {
                        d = e;
                        b = i;
                    }
                });
                if (b >= 0) this.tap(b);
            },
            key(k) {
                if (/^Digit[1-5]$/.test(k)) this.tap(k[5] - 1);
                if (k === 'ArrowLeft') S.sel = (S.sel + 4) % 5;
                if (k === 'ArrowRight') S.sel = (S.sel + 1) % 5;
                if (k === 'Space') this.tap(S.sel);
            },
            paint() {
                const c = this.c(),
                    k = c.r * 0.6,
                    s = this.size();
                flames(c.x, c.y + k * 1.3, c.r * 1.6, c.r * 0.28, 9);
                oval(c.x, c.y + c.r * 0.15, c.r * 1.08, k * 1.1, '#17181a');
                oval(c.x, c.y, c.r * 1.08, k * 1.08, '#3b3e43');
                oval(c.x, c.y + 4, c.r * 0.96, k * 0.94, mix('#a87420', '#eab13c', clamp(S.heat, 0, 1)));
                box(W * 0.04, H * 0.24 - s * 1.5, W * 0.92, s * 3, 12, '#e9e3d6');
                box(W * 0.04, H * 0.93 - s * 0.9, W * 0.92, s * 1.8, 8, '#8d969c70');
                S.p.forEach((q, i) => {
                    const a = this.at(i);
                    if (q.st === 1)
                        for (let j = 0; j < 7; j++) {
                            const u = (G.t * 1.6 + j * 0.37 + i * 0.2) % 1;
                            oval(a.x + Math.cos(j * 0.9) * s * 1.4, a.y + Math.sin(j * 0.9) * s * 0.9, 2 + 3 * u, 2 + 3 * u, `rgba(255,240,190,${0.8 * (1 - u) * S.heat})`);
                        }
                    if (G.kb && S.sel === i && q.st < 2) ring(a.x, a.y, s * 1.6, 0, 7, GOLD, 3);
                    piece({ ...q.f, c: mix(q.f.c, '#efd9a4', 0.55), rot: i }, a.x, a.y - Math.sin(q.z * 3.14) * 40, s, q.b);
                    if (q.st === 1) {
                        const v = q.b,
                            gold = v >= 0.65 && v <= 1;
                        ring(a.x, a.y, s * 1.35, -1.57, -1.57 + TAU * clamp(v, 0.02, 1), v > 1 ? '#ff5a3a' : gold ? GOLD : '#ffffffb0', 4);
                    }
                    if (G.kb && q.st < 2) label(String(i + 1), a.x + s * 1.3, a.y - s, '#3a2a1c', 12, 'center', 0);
                });
                const w = Math.min(W * 0.4, 220);
                label('Oil', W / 2 - w / 2 - 10, H * 0.085 + 9, '#fff', 13, 'right');
                meter(W / 2 - w / 2, H * 0.085, w, clamp(S.heat, 0, 1), 0.7, 1, '#ff8a3a');
            },
        },
        /* left, right, and stop at the line */
        squeeze: {
            start(o) {
                Object.assign(S, { f: o.food, v: 0, side: 0, a: 0, last: -9, pips: [], to: rnd(0.62, 0.78), n: 0, vv: 0 });
                nextBtn('Stop here');
                say(
                    by(
                        'Twist left and right in turn, not too hastily or the pips fall in. Stop at the line.',
                        'Drag left and right in turn (or the arrow keys), not too hastily or the pips fall in. Stop at the line.',
                    ),
                );
            },
            c() {
                return { x: W * 0.5, y: H * 0.42, r: Math.min(W * 0.2, H * 0.17) };
            },
            twist(d) {
                if (S.end || d === S.side) return;
                const gap = G.t - S.last;
                S.side = d;
                S.last = G.t;
                S.n++;
                const fast = gap < (0.2 / G.lv.k) * (G.easy ? 0.7 : 1);
                S.vv += (fast ? 0.028 : 0.062) * Math.max(0.35, 1 - S.n * 0.012);
                sound('water');
                buzz(10);
                bits(W * 0.5, H * 0.52, S.f.c2, 3, 20);
                if (fast && (S.hasty = (S.hasty || 0) + 1) % 3 === 0) {
                    S.pips.push(rnd(-0.8, 0.8));
                    pop(W / 2, H * 0.24, 'A pip! Slower', BAD);
                    sound('bad');
                }
                if (S.v + S.vv > 1) {
                    S.end = 1;
                    finish(0.3, 'It runs over');
                }
            },
            next() {
                S.end = 1;
                const e = S.v + S.vv - S.to;
                finish(1.12 - (Math.abs(e) / (0.16 * G.lv.tol)) * 0.5 - S.pips.length * 0.1, Math.abs(e) < 0.04 ? 'To the drop!' : e > 0 ? 'A bit too sour' : 'It could use more');
            },
            tick(dt) {
                const d = Math.min(S.vv, dt * 0.16);
                S.vv -= d;
                S.v += d;
                S.a += (S.side * 0.75 - S.a) * Math.min(1, dt * 14);
            },
            down(x) {
                S.x0 = x;
            },
            move(x) {
                if (!G.ptr) return;
                const d = x - S.x0;
                if (Math.abs(d) > W * 0.045) {
                    this.twist(Math.sign(d));
                    S.x0 = x;
                }
            },
            key(k) {
                if (k === 'ArrowLeft') this.twist(-1);
                if (k === 'ArrowRight') this.twist(1);
                if (k === 'Space') this.next();
            },
            paint() {
                const c = this.c(),
                    w = U() * 0.34,
                    h = H * 0.34,
                    x = W / 2 - w / 2,
                    y = H * 0.92 - h;
                oval(W / 2, y + h + 3, w * 0.6, 12, '#0004');
                g.save();
                g.beginPath();
                g.roundRect(x + 4, y, w - 8, h - 3, 14);
                g.clip();
                g.fillStyle = mix(S.f.c, '#fff3b0', 0.3);
                g.fillRect(x, y + h * (1 - S.v * 0.95), w, h);
                for (const p of S.pips) oval(W / 2 + p * w * 0.35, y + h - 10, 6, 4, '#8a6a34', p);
                g.restore();
                if (S.vv > 0.004) {
                    g.strokeStyle = S.f.c;
                    g.lineWidth = 5;
                    g.beginPath();
                    g.moveTo(W / 2, c.y + c.r);
                    g.lineTo(W / 2, y + h * (1 - S.v * 0.95));
                    g.stroke();
                }
                g.strokeStyle = '#e9f6ffb0';
                g.lineWidth = 5;
                g.beginPath();
                g.roundRect(x, y - 6, w, h + 6, 14);
                g.stroke();
                g.strokeStyle = GOLD;
                g.lineWidth = 4;
                g.beginPath();
                g.moveTo(x - 12, y + h * (1 - S.to * 0.95));
                g.lineTo(x + w + 12, y + h * (1 - S.to * 0.95));
                g.stroke();
                oval(W / 2, c.y + c.r * 0.85, c.r * 1.25, c.r * 0.34, '#dfe6ea');
                oval(W / 2, c.y + c.r * 0.78, c.r * 1.05, c.r * 0.24, '#b8c2c8');
                g.save();
                g.translate(c.x, c.y);
                g.rotate(S.a);
                oval(0, 0, c.r, c.r * 0.86, mix(S.f.c, '#000000', 0.12));
                oval(-2, -3, c.r * 0.96, c.r * 0.8, S.f.c);
                for (let i = 0; i < 9; i++) oval(Math.cos(i * 2.4) * c.r * 0.6, Math.sin(i * 2.4) * c.r * 0.5, 2.5, 2.5, '#0002');
                oval(0, -c.r * 0.5, c.r * 0.55, c.r * 0.36, '#e8b890');
                for (let i = 0; i < 4; i++) box(-c.r * 0.5 + i * c.r * 0.26, -c.r * 0.5, c.r * 0.22, c.r * 0.62, 9, i % 2 ? '#e2ae84' : '#e8b890');
                g.restore();
                const d = S.side <= 0 ? 1 : -1;
                arrow(c.x + d * c.r * 1.7, c.y, 15, d > 0 ? 0 : Math.PI, GOLD);
                label(S.f.name, W / 2, H * 0.14);
            },
        },
        /* let each layer go over the pile */
        stack: {
            start(o) {
                const l = o.foods.filter((f) => !/bread|bun|sponge|cake/i.test(f.name)).slice(0, 4);
                while (l.length < 4) l.push(foodLook(['Cheese', 'Tomato', 'Lettuce', 'Onion'][l.length]));
                const cake = G.d.kind === 'cake',
                    bun = cake ? { name: 'Sponge', c: '#d9a65a', c2: '#f3d79a' } : { name: 'Bread', c: '#c98a3c', c2: '#f0d29a' };
                Object.assign(S, { all: [bun, ...l, { ...bun, top: 1 }], on: [], x: 0, t: rnd(0, 3), fall: 0, got: [], lean: 0, drop: 0 });
                say(by('Tap to let go of each layer when it hangs over the pile.', 'Click (or Space) to let go of each layer when it hangs over the pile.'));
            },
            r() {
                return Math.min(W * 0.24, H * 0.26);
            },
            lh() {
                return H * 0.062;
            },
            top() {
                return S.on.length ? S.on[S.on.length - 1].x : 0;
            },
            go() {
                if (S.fall || S.end || S.rest) return;
                S.fall = 0.001;
                sound('loose');
            },
            tick(dt) {
                if (S.rest && (S.rest -= dt) <= 0) S.rest = 0;
                if (S.end) return;
                if (!S.fall) {
                    S.t += dt * (1.35 + S.on.length * 0.16) * G.lv.k;
                    S.x = (Math.sin(S.t) * (W * 0.36)) / this.r();
                    return;
                }
                S.fall += dt * (2 + S.fall * 9);
                if (S.fall < 1) return;
                S.fall = 0;
                const e = Math.abs(S.x - this.top()),
                    first = !S.on.length;
                if (!first && e > 0.95) {
                    S.drop++;
                    pop(W / 2, H * 0.3, 'Missed the plate!', BAD);
                    sound('bad');
                    buzz(50);
                    S.got.push(0.2);
                    S.rest = 0.3;
                    if (S.drop < 3) return;
                }
                const v = first ? 1 : clamp(1.12 - e / (0.42 * G.lv.tol), 0.1, 1);
                if (e <= 0.95 || first) S.got.push(v);
                S.on.push({ f: S.all[S.on.length], x: first ? clamp(S.x, -0.4, 0.4) : e > 0.95 ? this.top() : S.x });
                S.squash = 0.2;
                sound('thud');
                buzz(18);
                if (!first && e <= 0.95) pop(W / 2, H * 0.3, v > 0.9 ? 'Dead centre!' : v > 0.5 ? 'Good' : 'It leans...', v > 0.9 ? GOLD : '#fff');
                if (S.on.length >= S.all.length) {
                    S.end = 1;
                    finish(S.got.reduce((a, b) => a + b, 0) / S.got.length);
                }
            },
            down() {
                this.go();
            },
            key(k) {
                if (k === 'Space') this.go();
            },
            paint() {
                const r = this.r(),
                    h = this.lh(),
                    y0 = H * 0.88;
                oval(W / 2, y0 + 12, r * 1.7, r * 0.3, '#0004');
                oval(W / 2, y0 + 4, r * 1.65, r * 0.28, '#fbf8f1');
                oval(W / 2, y0 + 2, r * 1.3, r * 0.2, '#e6dfd0');
                S.on.forEach((q, i) => layer(q.f, W / 2 + q.x * r, y0 - i * h, r, h));
                const n = S.on.length,
                    f = S.all[n];
                if (f && !S.end) {
                    const from = H * 0.27,
                        to = y0 - n * h,
                        y = from + (to - from) * Math.min(1, S.fall);
                    if (!S.fall) {
                        g.strokeStyle = '#fff5';
                        g.lineWidth = 2;
                        g.setLineDash([4, 7]);
                        g.beginPath();
                        g.moveTo(W / 2 + S.x * r, from + h);
                        g.lineTo(W / 2 + S.x * r, to);
                        g.stroke();
                        g.setLineDash([]);
                    }
                    layer(f, W / 2 + S.x * r, y, r, h);
                }
                label(f ? f.name : '', W / 2, H * 0.15);
            },
        },
    };
    M.whisk = {
        ...M.stir,
        start() {
            M.stir.start.call(this, { from: G.steps.some((s) => s.do === 'crack') ? '#f3b43a' : '#f3ead6', foam: '#fff2c4' });
        },
    };
    M.score = {
        ...M.draw,
        start(o) {
            M.draw.start.call(this, { ...o, score: 1 });
        },
    };
    /* ---- finished food */
    function loaf(x, y, a, b, k = 0.85) {
        oval(x, y + b * 0.2, a, b * 0.95, cooked('#d9bd88', k * 0.95));
        oval(x, y, a, b * 0.92, cooked('#efdcb2', k * 0.78));
        g.lineCap = 'round';
        for (const i of [-1, 0, 1])
            for (const [c, w] of [
                [cooked('#c9a566', k), b * 0.22],
                ['#f6e3b8', b * 0.1],
            ]) {
                g.strokeStyle = c;
                g.lineWidth = w;
                g.beginPath();
                g.moveTo(x + a * (i * 0.48 - 0.12), y + b * 0.4);
                g.lineTo(x + a * (i * 0.48 + 0.12), y - b * 0.45);
                g.stroke();
            }
    }
    function skewer(x, y, w, r, i = 0, b = 0.82) {
        g.strokeStyle = '#d9b98a';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(x - w * 0.5, y);
        g.lineTo(x + w * 0.5, y);
        g.stroke();
        const K = trio(G.d.foods).map((f) => [f.c, f.c2, f.shape]);
        for (let k = 0; k < 5; k++) {
            const q = K[(k + i) % 3];
            piece({ c: q[0], c2: q[1], shape: q[2] }, x + (k - 2) * w * 0.16, y, r, b * (q[2] === 'loaf' ? 1 : 0.5));
        }
    }
    /** Three looks for a skewer or a belt, always three different colours. */
    function trio(foods) {
        const out = [];
        for (const f of [...foods, ...G.d.foods, foodLook('Meat'), foodLook('Pepper'), foodLook('Potato')]) if (out.length < 3 && !out.some((x) => x.c === f.c)) out.push(f);
        return out;
    }
    const hintFor = (taste) =>
        `${guest || 'Your guest'} ${{ salty: 'likes it salty: plenty of salt.', herby: 'likes it herby: plenty of herbs, little spice.', spicy: 'likes it hot: plenty of spice.', mild: 'likes it mild: a little of each.', sweet: 'has a sweet tooth: plenty of sugar.' }[taste] || 'is hungry.'}`;
    function fishShape(x, y, w, h, c) {
        g.fillStyle = mix(c, '#000000', 0.2);
        g.beginPath();
        g.moveTo(x + w * 0.84, y);
        g.lineTo(x + w, y - h * 0.4);
        g.lineTo(x + w * 0.95, y);
        g.lineTo(x + w, y + h * 0.4);
        g.fill();
        g.beginPath();
        g.moveTo(x + w * 0.35, y - h * 0.4);
        g.quadraticCurveTo(x + w * 0.52, y - h * 0.78, x + w * 0.66, y - h * 0.3);
        g.fill();
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + w * 0.36, y - h, x + w * 0.88, y);
        g.quadraticCurveTo(x + w * 0.36, y + h, x, y);
        g.fill();
        g.fillStyle = '#ffffff40';
        g.beginPath();
        g.moveTo(x + w * 0.03, y + h * 0.05);
        g.quadraticCurveTo(x + w * 0.36, y + h * 0.95, x + w * 0.85, y + h * 0.03);
        g.quadraticCurveTo(x + w * 0.4, y + h * 0.35, x + w * 0.03, y + h * 0.05);
        g.fill();
        g.strokeStyle = '#0004';
        g.lineWidth = Math.max(1, w * 0.008);
        g.beginPath();
        g.arc(x + w * 0.12, y, h * 0.3, -0.9, 0.9);
        g.stroke();
        oval(x + w * 0.09, y - h * 0.1, h * 0.06, h * 0.06, '#fff');
        oval(x + w * 0.09, y - h * 0.1, h * 0.035, h * 0.035, '#111');
    }
    function dumpling(x, y, r) {
        oval(x, y + r * 0.42, r * 1.05, r * 0.2, '#0003');
        g.fillStyle = '#f0ddb4';
        g.beginPath();
        g.moveTo(x - r, y + r * 0.35);
        g.quadraticCurveTo(x - r * 0.9, y - r * 0.75, x, y - r * 0.72);
        g.quadraticCurveTo(x + r * 0.9, y - r * 0.75, x + r, y + r * 0.35);
        g.quadraticCurveTo(x, y + r * 0.62, x - r, y + r * 0.35);
        g.fill();
        g.strokeStyle = '#c9a96c';
        g.lineWidth = Math.max(1.5, r * 0.07);
        for (let i = -3; i <= 3; i++) {
            g.beginPath();
            g.moveTo(x + i * r * 0.22, y - r * (0.68 - Math.abs(i) * 0.07));
            g.quadraticCurveTo(x + i * r * 0.17, y - r * 0.4, x + i * r * 0.2, y - r * 0.15);
            g.stroke();
        }
        oval(x - r * 0.35, y - r * 0.2, r * 0.24, r * 0.12, '#fff8');
    }
    function layer(f, x, y, r, h) {
        const bread = /bread|sponge|bun|cake/i.test(f.name),
            top = f.top;
        if (bread) {
            box(x - r, y - h, r * 2, h, top ? h * 0.3 : h * 0.4, f.c);
            box(x - r * 0.97, y - h * 0.62, r * 1.94, h * 0.42, 4, f.c2);
            if (top) {
                g.fillStyle = f.c;
                g.beginPath();
                g.ellipse(x, y - h * 0.8, r, h * 1.1, 0, Math.PI, 0);
                g.fill();
                for (let i = 0; i < 9; i++) oval(x + (i - 4) * r * 0.19, y - h * (1.3 + 0.3 * Math.sin(i * 2)), 4, 2.4, '#fff2d0', i);
            }
            return;
        }
        if (/lettuce|cabbage|spinach|leaf|herb|kale/i.test(f.name)) {
            g.fillStyle = f.c;
            g.beginPath();
            g.moveTo(x - r * 1.12, y - h * 0.6);
            for (let i = 0; i <= 10; i++) g.lineTo(x - r * 1.12 + (r * 2.24 * i) / 10, y - (i % 2 ? h * 0.05 : h * 0.55));
            g.lineTo(x + r * 1.05, y - h * 0.9);
            g.lineTo(x - r * 1.05, y - h * 0.9);
            g.fill();
            return;
        }
        box(x - r * 0.94, y - h * 0.94, r * 1.88, h * 0.88, h * 0.35, f.c);
        box(x - r * 0.9, y - h * 0.8, r * 1.8, h * 0.3, h * 0.15, mix(f.c, f.c2, 0.55));
        if (/cheese/i.test(f.name)) {
            g.fillStyle = f.c;
            g.beginPath();
            g.moveTo(x + r * 0.3, y - h * 0.2);
            g.lineTo(x + r * 0.55, y + h * 0.5);
            g.lineTo(x + r * 0.8, y - h * 0.2);
            g.fill();
        }
    }
    /** What comes out of the oven, or lies there to be brushed: b is how brown it is. */
    function baked(x, y, a, b, k = 0.85) {
        const kind = G.d.kind;
        if (kind === 'pie') {
            oval(x, y + b * 0.25, a, b * 0.95, '#6d767c');
            oval(x, y, a * 0.98, b * 0.9, cooked('#efdcb2', k * 0.85));
            oval(x, y, a * 0.82, b * 0.72, mix(G.d.foods[0].c2, G.d.foods[0].c, 0.6));
            g.strokeStyle = cooked('#f3e0b6', k * 0.8);
            g.lineWidth = b * 0.13;
            for (let i = -2; i <= 2; i++) {
                const q = Math.sqrt(1 - (i * 0.32) ** 2) * 0.8;
                g.beginPath();
                g.moveTo(x + i * a * 0.3 - a * 0.06, y - b * q);
                g.lineTo(x + i * a * 0.3 + a * 0.06, y + b * q);
                g.moveTo(x - a * q, y + i * b * 0.29 + b * 0.05);
                g.lineTo(x + a * q, y + i * b * 0.29 - b * 0.05);
                g.stroke();
            }
            return;
        }
        if (kind === 'cake' || kind === 'sweets') {
            box(x - a * 0.86, y - b * 0.1, a * 1.72, b * 0.8, b * 0.2, cooked('#d9b877', k));
            oval(x, y + b * 0.68, a * 0.86, b * 0.32, cooked('#d9b877', k));
            oval(x, y - b * 0.1, a * 0.86, b * 0.62, cooked('#f3dfa8', k * 0.85));
            return;
        }
        if (['bread', 'rice', 'noodles', 'stack'].includes(kind)) {
            loaf(x, y, a, b, k);
            return;
        }
        if (kind === 'pancake') {
            oval(x, y + b * 0.2, a * 0.95, b * 0.9, cooked('#d9b877', k));
            oval(x, y, a * 0.95, b * 0.9, cooked('#f3dfa8', k * 0.85));
            return;
        }
        // Fish, a roast or vegetables: the food itself, in a dish.
        const f = G.d.foods[0];
        oval(x, y + b * 0.12, a, b, '#8d969c');
        oval(x, y, a * 0.95, b * 0.92, '#5a6268');
        if (f.shape === 'fish') fishShape(x - a * 0.8, y, a * 1.6, b * 0.9, cooked(f.c, k * 0.7));
        else if (f.shape === 'loaf') whole('loaf', x - a * 0.7, x + a * 0.7, y, b * 0.5, cooked(f.c, k * 0.8));
        else
            for (let i = 0; i < 14; i++) {
                const t = G.d.foods[i % Math.min(3, G.d.foods.length)],
                    q = Math.sqrt(i / 14) * 0.75;
                piece({ ...t, rot: i }, x + Math.cos(i * 2.4) * a * q, y + Math.sin(i * 2.4) * b * q, a * 0.13, k * 0.8);
            }
    }
    /** The dish on its plate. plain: before the sauce goes on. */
    function dishArt(x, y, r, plain = false) {
        const k = 0.6,
            d = G.d.kind,
            F = G.d.foods,
            cut = (i) => {
                const f = F[i % F.length];
                return { c: f.c, c2: f.c2, shape: f.shape === 'fish' ? 'loaf' : f.shape, rot: i };
            };
        const spot = (i, n, m = 0.7) => [x + Math.cos(i * 2.4) * r * m * Math.sqrt(i / n), y + Math.sin(i * 2.4) * r * m * k * Math.sqrt(i / n)];
        oval(x, y + 12, r * 1.1, r * k * 1.1, '#0004');
        if (d === 'bread') board(x, y, r * 2.3, r * 1.5);
        else
            for (const [m, c] of [
                [1.06, '#cfc8bb'],
                [1.02, '#fbf8f1'],
                [0.84, '#ebe5d8'],
            ])
                oval(x, y, r * m, r * k * m, c);
        const sauce = G.steps.find((q) => q.do === 'draw'),
            zig = (w, h) => {
                if (plain || !sauce) return;
                g.strokeStyle = sauce.color[1];
                g.lineWidth = r * 0.05;
                g.lineJoin = g.lineCap = 'round';
                g.beginPath();
                for (let i = 0; i <= 8; i++) g.lineTo(x - r * w + (r * w * 2 * i) / 8, y - 6 + (i % 2 ? 1 : -1) * r * h);
                g.stroke();
            },
            green = (n = 8, m = 0.5) => {
                for (let i = 0; i < n; i++) {
                    const [a, b] = spot(i + 1, n + 1, m);
                    oval(a, b - 7, 4, 2.4, '#6fbf5a', i * 2.4);
                }
            };
        if (d === 'stew' || d === 'noodles') {
            oval(x, y, r * 0.88, r * k * 0.86, mix(G.d.soup, '#000000', 0.25));
            oval(x, y + 3, r * 0.83, r * k * 0.79, G.d.soup);
            if (d === 'noodles')
                for (let i = 0; i < 22; i++) {
                    const [a, b] = spot(i, 22, 0.6);
                    g.strokeStyle = i % 2 ? '#f6e6b4' : '#e2c987';
                    g.lineWidth = r * 0.035;
                    g.beginPath();
                    g.arc(a, b, r * 0.17, i, i + 3);
                    g.stroke();
                }
            for (let i = 0; i < 18; i++) {
                const [a, b] = spot(i, 18, d === 'noodles' ? 0.5 : 0.7);
                if (d === 'stew' || i % 2) piece(cut(i), a, b, r * 0.085, 0.4 * (i % 2));
            }
            if (F[0].shape === 'fish') fishShape(x - r * 0.42, y - r * 0.05, r * 0.84, r * 0.34, cooked(F[0].c, 0.3));
            green(6);
        } else if (d === 'rice') {
            for (let i = 0; i < 3; i++) {
                const a = x + (i - 1) * r * 0.5,
                    b = y + (i % 2 ? 0.12 : -0.05) * r;
                g.fillStyle = '#fffaf0';
                g.beginPath();
                g.moveTo(a - r * 0.25, b + r * 0.2);
                g.quadraticCurveTo(a, b - r * 0.62, a + r * 0.25, b + r * 0.2);
                g.quadraticCurveTo(a, b + r * 0.32, a - r * 0.25, b + r * 0.2);
                g.fill();
                box(a - r * 0.09, b - r * 0.02, r * 0.18, r * 0.27, 3, '#24382c');
            }
            zig(0.6, 0.12);
        } else if (d === 'salad') {
            for (let i = 0; i < 26; i++) {
                const [a, b] = spot(i, 26, 0.72);
                oval(a, b, r * 0.17, r * 0.08, i % 2 ? '#7db35c' : '#a5cf7e', i);
            }
            for (let i = 0; i < 12; i++) {
                const [a, b] = spot(i, 12, 0.6);
                piece(cut(i), a, b - 4, r * 0.08);
            }
            zig(0.5, 0.18);
        } else if (d === 'pancake') {
            oval(x, y, r * 0.78, r * k * 0.78, '#a86a2c');
            oval(x, y - 5, r * 0.76, r * k * 0.75, '#c98a3c');
            zig(0.58, 0.27);
            green(12, 0.6);
        } else if (d === 'skewers') {
            for (let i = 0; i < 3; i++) skewer(x, y + (i - 1) * r * 0.32, r * 1.5, r * 0.12, i);
            zig(0.6, 0.3);
        } else if (d === 'bread') {
            loaf(x, y, r * 0.85, r * 0.42);
            zig(0.5, 0.14);
        } else if (d === 'pie' || d === 'cake') {
            baked(x, y - r * 0.05, r * 0.78, r * 0.44);
            if (d === 'cake') {
                oval(x, y - r * 0.1, r * 0.6, r * 0.24, '#fff6e6');
                for (let i = 0; i < 6; i++) oval(x + Math.cos(i * 1.05) * r * 0.42, y - r * 0.12 + Math.sin(i * 1.05) * r * 0.16, r * 0.06, r * 0.06, F[0].c);
            }
            zig(0.45, 0.13);
        } else if (d === 'dumplings') {
            for (let i = 0; i < 5; i++) dumpling(x + ((i % 3) - (i < 3 ? 1 : 0.5)) * r * 0.5, y + (i < 3 ? -0.12 : 0.24) * r, r * 0.25);
            zig(0.55, 0.2);
        } else if (d === 'fried') {
            for (let i = 0; i < 9; i++) {
                const [a, b] = spot(i, 9, 0.62);
                piece({ ...cut(i), c: mix(cut(i).c, '#e8b860', 0.6) }, a, b, r * 0.15, 0.55);
            }
            zig(0.5, 0.2);
        } else if (d === 'stack') {
            const f = [{ name: 'Bread', c: '#c98a3c', c2: '#f0d29a' }, ...F.filter((q) => !/bread/i.test(q.name)).slice(0, 4), { name: 'Bread', c: '#c98a3c', c2: '#f0d29a', top: 1 }];
            f.forEach((q, i) => layer(q, x, y + r * 0.2 - i * r * 0.13, r * 0.52, r * 0.13));
        } else if (d === 'sweets') {
            for (let i = 0; i < 6; i++) {
                const [a, b] = spot(i, 6, 0.62);
                oval(a, b + 5, r * 0.19, r * 0.13, '#0002');
                oval(a, b, r * 0.19, r * 0.15, i % 2 ? mix(F[0].c2, '#ffffff', 0.3) : '#fff4e4');
                oval(a - 4, b - 6, r * 0.06, r * 0.03, '#fff');
            }
            zig(0.5, 0.2);
        } else {
            const f = F[0];
            if (f.shape === 'fish') fishShape(x - r * 0.72, y, r * 1.44, r * 0.52, cooked(f.c, 0.45));
            else
                for (let i = 0; i < 12; i++) {
                    const [a, b] = spot(i, 12, 0.6);
                    piece(cut(i), a, b, r * 0.13, 0.6);
                }
            if (f.shape === 'fish') for (let i = 0; i < 4; i++) piece(cut(i + 1), x + (i - 1.5) * r * 0.3, y + r * 0.36, r * 0.08, 0.3);
            zig(0.5, 0.15);
            green(5, 0.5);
        }
    }

    /* ---- running */
    function begin() {
        const o = G.steps[G.i],
            m = o.do;
        S = {};
        G.m = M[m];
        G.mode = m;
        said = '';
        G.spent = 0;
        G.leave = false;
        onStep(o, G.i);
        G.ptr = null;
        nextBtn('');
        G.m.start(o);
        if (G.i) sound('pop');
    }
    function tick(dt) {
        G.t += dt;
        for (const b of G.bits) {
            b.t -= dt;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (!b.smoke) b.vy += 380 * dt;
        }
        G.bits = G.bits.filter((b) => b.t > 0);
        for (const p of G.pops) p.t += dt;
        G.pops = G.pops.filter((p) => p.t < 1.2);
        if (G.wait > 0) {
            if ((G.wait -= dt) <= 0) {
                G.wait = 0;
                if (++G.i >= G.steps.length) {
                    G.i--;
                    G.eat = 1.9;
                    say(guest ? `${guest} takes a bite...` : 'Time to taste it...');
                } else begin();
            }
            return;
        }
        if (G.eat) {
            if ((G.eat -= dt) <= 0) {
                const scores = G.scores;
                stop();
                onOver(scores);
            }
            return;
        }
        G.m.tick(dt);
        // Nobody is kept at a step they cannot do: after a while it may be left as it is.
        if (G.wait <= 0 && (G.spent += dt) > 45 && nextB.hidden) {
            G.leave = true;
            nextBtn('Leave it at that');
        }
    }
    function paint() {
        room();
        if (G.eat) {
            dishArt(W / 2, H * 0.6, Math.min(W * 0.4, H * 0.32));
            for (let i = 0; i < 4; i++) {
                const u = (G.t * 0.35 + i * 0.25) % 1,
                    x = W / 2 + (i - 1.5) * W * 0.09;
                g.strokeStyle = `rgba(255,255,255,${0.35 * (1 - u)})`;
                g.lineWidth = 5;
                g.beginPath();
                g.moveTo(x, H * 0.5 - u * H * 0.18);
                g.quadraticCurveTo(x + 12, H * 0.46 - u * H * 0.18, x, H * 0.41 - u * H * 0.18);
                g.stroke();
            }
            label(G.d.name, W / 2, H * 0.2, GOLD, 22);
        } else G.m.paint();
        for (const b of G.bits) {
            g.globalAlpha = Math.min(1, b.t * (b.smoke ? 0.45 : 3));
            oval(b.x, b.y, b.r, b.r, b.c);
        }
        g.globalAlpha = 1;
        let x = 12;
        const small = W < 500 || H < 280,
            px = small ? 12 : 14;
        G.steps.forEach((q, i) => {
            if (small && i !== G.i) {
                oval(x + 5, 17, 4.5, 4.5, G.eat || i < G.i ? '#a9e6b8' : '#ffffff60');
                x += 16;
                return;
            }
            const s = q.title,
                t = `${i < G.i || G.eat ? '✓ ' : ''}${s}`;
            g.font = `600 ${px}px system-ui`;
            label(t, x, 22, G.eat || i < G.i ? '#a9e6b8' : i === G.i ? GOLD : '#ffffff90', px, 'left');
            x += g.measureText(t).width + (small ? 10 : 18);
        });
        for (const p of G.pops) {
            g.globalAlpha = Math.min(1, (1.2 - p.t) * 2.5);
            g.font = '700 22px Georgia';
            const m = g.measureText(p.text).width / 2 + 8;
            g.save();
            g.shadowColor = '#000';
            g.shadowBlur = 6;
            g.fillStyle = p.c;
            g.textAlign = 'center';
            g.fillText(p.text, clamp(p.x, m, W - m), Math.max(64, p.y - p.t * 26));
            g.restore();
        }
        g.globalAlpha = 1;
    }
    function size() {
        const r = cv.getBoundingClientRect(),
            q = sharp();
        if (r.width && (cv.width !== Math.round(r.width * q) || cv.height !== Math.round(r.height * q))) {
            cv.width = Math.round(r.width * q);
            cv.height = Math.round(r.height * q);
        }
        W = r.width || 1;
        H = r.height || 1;
        g.setTransform(q, 0, 0, q, 0, 0);
    }
    function frame(now) {
        if (stopped) return;
        const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
        last = now;
        size();
        const paused = typing(document.activeElement) || !isOpen() || document.hidden;
        if (!paused) tick(dt);
        if (stopped) return;
        if (g && isOpen()) {
            paint();
            if (paused) {
                g.fillStyle = '#000a';
                g.fillRect(0, 0, W, H);
                label('Paused while you talk', W / 2, H / 2, '#fff', 18);
            }
        }
        raf = requestAnimationFrame(frame);
    }
    const xy = (e) => {
            const r = cv.getBoundingClientRect();
            return [e.clientX - r.left, e.clientY - r.top];
        },
        live = () => G && !G.wait && !G.eat;
    cv.addEventListener('pointerdown', (e) => {
        if (!live() || G.ptr) return;
        e.preventDefault();
        cv.focus();
        G.kb = false;
        try {
            cv.setPointerCapture(e.pointerId);
        } catch {}
        const [x, y] = xy(e);
        G.ptr = { id: e.pointerId, x, y };
        G.m.down?.(x, y);
    });
    cv.addEventListener('pointermove', (e) => {
        if (!live()) return;
        const [x, y] = xy(e),
            p = G.ptr;
        if (p && p.id !== e.pointerId) return;
        const d = p ? Math.hypot(x - p.x, y - p.y) : 0;
        if (p) {
            p.x = x;
            p.y = y;
        }
        if (p || e.pointerType === 'mouse') G.m.move?.(x, y, d);
    });
    const up = (e) => {
        if (G?.ptr?.id === e.pointerId) {
            if (live()) G.m.up?.();
            G.ptr = null;
        }
    };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(n, up);
    cv.addEventListener('keydown', (e) => {
        if (!G || !/^(Arrow|Space|Enter|Digit)/.test(e.code)) return;
        e.preventDefault();
        if (!live() || e.repeat) return;
        G.kb = true;
        G.keys.add(e.code);
        if (e.code === 'Enter') {
            if (!nextB.hidden) nextB.click();
            return;
        }
        G.m.key?.(e.code);
    });
    const keyUp = (e) => G?.keys.delete(e.code);
    const letGo = () => {
        if (G) {
            G.keys.clear();
            if (live()) G.m.up?.();
            G.ptr = null;
        }
    };
    addEventListener('keyup', keyUp);
    addEventListener('blur', letGo);
    nextB.onclick = () => {
        if (live()) {
            if (G.leave) finish(0.3, 'Good enough');
            else G.m.next?.();
        }
        cv.focus({ preventScroll: true });
    };
    function stop() {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(raf);
        removeEventListener('keyup', keyUp);
        removeEventListener('blur', letGo);
    }
    const lv = LEVEL[difficulty] || LEVEL.normal,
        room3 = ROOMS[world] || ROOMS.any,
        broth = plan.steps.find((s) => s.do === 'pour')?.pours[0].c;
    G = {
        d: { ...plan, wall: room3[0], top: room3[1], soup: plan.sweet ? '#c9824a' : broth ? mix(broth, '#96582a', 0.6) : '#96582a' },
        steps: plan.steps,
        lv: { k: lv.k * (assist ? 0.8 : 1), tol: lv.tol * (assist ? 1.3 : 1) * (1 + 0.2 * clamp(skill, 0, 1)) },
        hard: difficulty === 'hard',
        easy: difficulty === 'easy' || assist,
        i: 0,
        t: 0,
        wait: 0,
        eat: 0,
        scores: [],
        bits: [],
        pops: [],
        food: [],
        keys: new Set(),
        ptr: null,
        kb: false,
    };
    begin();
    last = performance.now();
    raf = requestAnimationFrame(frame);
    return {
        el: root,
        focus: () => cv.focus({ preventScroll: true }),
        stop,
        state: {
            get G() {
                return G;
            },
            get S() {
                return S;
            },
            M,
            size: () => [W, H],
        },
        step: (ms) => {
            for (let t = 0; t < ms && !stopped; t += 16) tick(0.016);
        },
    };
}
