import { H, clamp, lerp, base, tell, speak, gain, slip } from './kit.js';
import { makeSword, makeBoxing, axe, relic } from './weapons.js';
import { makeMatch } from './match.js';
import { kata, dance } from './lance.js';
/** Fire Emblem: magic and armour training. The rules only; every drill can be played with the pointer or with one button. */

/* ---- Heavy armour: brace, march, bash ------------------------------------------------------ */
export const armor = {
    make(o) { const s = base('armor', o), r = s.rng; Object.assign(s, { x: Math.max(96, s.W * 0.24), d: 0, brace: 0, threat: null, rest: 2.2, n: 0, list: [] }); const bag = ['arrows', 'charge', 'magic']; for (let k = 0; k < 20; k++) s.list.push(k < 2 ? 'arrows' : k < 4 ? 'charge' : k < 6 ? 'magic' : bag[Math.floor(r() * 3)]); s.total = s.list.length; return s; },
    step(s, dt, i) {
        const hold = i.down || i.hold, was = s.up; s.up = hold; if (hold && !was) { s.since = s.t; tell(s, 'move'); } if (!hold && was) s.freed = s.t; if (s.t < (s.down || 0)) return; if (!hold) s.d += 92 * s.lv.pace * dt;
        const p = s.lv.pace, T = s.threat; if (!T) { s.rest -= dt; if (s.rest <= 0) { if (s.n >= s.list.length) { s.gate ??= s.d + s.W - s.x; if (s.d > s.gate - 170 || s.t - (s.endAt ??= s.t) > 14) s.over = 'done'; return; } const kind = s.list[s.n++]; s.threat = { kind, at: s.t, lands: s.t + ({ arrows: 1.25, charge: 1.5, magic: 1.35 }[kind]) / p, d: s.d }; tell(s, 'portal'); if (kind === 'magic' && !s.saidMagic) { s.saidMagic = true; speak(s, 'Magic goes through armour! Do not stand still, march on.'); } if (s.n === 1) speak(s, 'Arrows! Hold to raise the shield.'); if (kind === 'charge' && !s.saidCharge) { s.saidCharge = true; speak(s, 'A charge. Hold until it hits, then let go at once: shield bash!'); } } return; }
        const done = (rest) => { s.threat = null; s.past = { ...T, end: s.t }; s.rest = rest / p; }; const hurt = (text) => { tell(s, 'hurt', { x: s.x, y: 360 }); s.down = s.t + 0.5; slip(s, text); };
        if (T.kind === 'arrows' && s.t >= T.lands) { if (!T.hit && !s.up) { T.hit = true; hurt('Shield up when the shadows of the arrows fall!'); } if (s.t > T.lands + 0.75) { if (!T.hit) tell(s, 'guard', { x: s.x + 20, y: 320, n: gain(s, 15) }); done(0.75); } }
        else if (T.kind === 'charge' && s.t >= T.lands) { if (!T.met) { T.met = true; if (!s.up) { hurt('Brace before a charge, or it throws you down.'); done(0.9); return; } tell(s, 'guard', { x: s.x + 50, y: 350, n: gain(s, 15) }); T.open = s.t + 0.6 * s.lv.room; } if (!s.up && s.t <= T.open) { s.score += 20; T.bashed = true; s.bash = s.t; tell(s, 'counter', { x: s.x + 60, y: 350, n: 20 }); done(0.7); } else if (s.t > T.open) done(0.6); }
        else if (T.kind === 'magic' && s.t >= T.lands) { const off = s.d - T.d; if (off < 66 * p / Math.sqrt(s.lv.room)) hurt('Fire finds whoever stands still. March!'); else tell(s, 'strike', { x: s.x, y: 330, n: gain(s, 15) }); done(0.8); }
    },
    progress: (s) => clamp((s.good + s.slips) / s.total, 0, 1),
};
/* ---- Authority: rally a battalion behind the banner ------------------------------------------ */
export const authority = {
    make(o) { const s = base('authority', o); Object.assign(s, { x: s.W / 2, y: 400, a: -1.57, n: 4, foes: [], lost: [], wave: -1, rest: 0.8, spirit: 1, rush: 0, held: 0, safe: 0, trail: [], sizes: [2, 4, 7, 10, 14, 19, 26] }); s.total = 22; return s; },
    power: (s) => (s.rush > 0 ? Math.ceil(s.n * 1.6) + 2 : s.n),
    step(s, dt, i) {
        s.safe = Math.max(0, s.safe - dt); s.spirit = Math.min(1, s.spirit + dt / 6); s.rush = Math.max(0, s.rush - dt); if (i.press) s.held = 0; if (i.hold) s.held += dt;
        if (i.hit) s.tapAt = s.t; if (((i.letGo && s.held >= 0.3) || (i.up && s.t - (s.tapAt ?? -9) < 0.22)) && s.spirit >= 1) { s.spirit = 0; s.rush = 1.7; tell(s, 'counter', { x: s.x, y: s.y }); speak(s, 'Charge!'); }
        const own = i.turn || 0; if (own) { s.keys = true; s.goal = null; s.auto = false; } else if (i.press) { s.keys = true; s.auto = true; } else if (i.moved || i.hit) { s.keys = false; s.goal = null; s.auto = false; } let go = 1;
        if (s.auto) { const L = [...s.lost, ...s.foes].sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)); if (!L.includes(s.goal)) s.goal = L.find(q => s.lost.includes(q)) || null; if (i.letGo && s.held < 0.3 && L.length) { const all = [...s.lost, ...s.foes]; s.goal = all[(all.indexOf(s.goal) + 1) % all.length]; tell(s, 'move'); } }
        if (own) s.a += own * 3.6 * dt; else if (!s.keys && i.over) { const dx = i.x - s.x, dy = i.y - s.y, d = Math.hypot(dx, dy); if (d > 6) { const by = Math.atan2(dy, dx) - s.a; s.a += clamp(Math.atan2(Math.sin(by), Math.cos(by)), -11 * dt, 11 * dt); } go = clamp((d - 6) / 40, 0, 1); } else if (s.auto) { const g = s.goal, big = s.foes.filter(f => f !== g && f.n >= s.n && Math.hypot(f.x - s.x, f.y - s.y) < 140)[0]; let dx = g ? g.x - s.x : 0, dy = g ? g.y - s.y : 0; if (big) { const bx = s.x - big.x, by = s.y - big.y, side = Math.sign(dx * by - dy * bx) || 1, l = Math.hypot(bx, by) || 1; dx = bx / l * 60 + (dx ? -by / l * 70 * -side : 0); dy = by / l * 60 + (dy ? bx / l * 70 * -side : 0); } if (dx || dy) { const t = Math.atan2(dy, dx) - s.a; s.a += clamp(Math.atan2(Math.sin(t), Math.cos(t)), -9 * dt, 9 * dt); } else go = 0; } else if (!s.keys) go = 0;
        const v = (s.rush > 0 ? 330 : 172) * go; s.x += Math.cos(s.a) * v * dt; s.y += Math.sin(s.a) * v * dt; if (s.x < 34 || s.x > s.W - 34) { s.x = clamp(s.x, 34, s.W - 34); if (s.keys && !s.auto) s.a = Math.PI - s.a; } if (s.y < 92 || s.y > H - 22) { s.y = clamp(s.y, 92, H - 22); if (s.keys && !s.auto) s.a = -s.a; } s.trail.unshift([s.x, s.y]); if (s.trail.length > 150) s.trail.pop();
        const free = () => { for (let k = 0; k < 20; k++) { const x = 60 + s.rng() * (s.W - 120), y = 120 + s.rng() * (H - 160); if (Math.hypot(x - s.x, y - s.y) > 130 && !s.foes.some(f => Math.hypot(x - f.x, y - f.y) < 100)) return { x, y }; } return { x: s.W - s.x, y: 300 }; };
        const call = (want) => { while (want > 0) { const n = Math.min(want, 2 + Math.floor(s.rng() * 3)); s.lost.push({ ...free(), n, at: s.t }); want -= n; } };
        if (!s.foes.length) { s.rest -= dt; if (s.rest <= 0) { if (++s.wave >= s.sizes.length) { s.over = 'done'; return; } const m = s.sizes[s.wave], boss = s.wave === s.sizes.length - 1; s.foes.push({ ...free(), n: m, m, boss, at: s.t }); call(Math.max(2, m + 3 - s.n)); tell(s, 'portal'); if (s.wave === 0) speak(s, 'Rally the soldiers in white, then charge a smaller battalion.'); if (boss) speak(s, 'Now lead them against my battalion!'); if (s.wave > 1 && s.wave < 6) { const m2 = Math.ceil(m * 0.6); s.foes.push({ ...free(), n: m2, m: m2, at: s.t }); } } }
        else if (!s.lost.length && s.foes.every(f => f.n >= s.n)) call(Math.min(...s.foes.map(f => f.n)) + 2 - s.n);
        for (const q of s.lost) { const d = Math.hypot(q.x - s.x, q.y - s.y) || 1, near = s.foes.some(f => f.n >= s.n && Math.hypot(f.x - q.x, f.y - q.y) < 150); if (s.t < (s.truce || 0) || near || d < 110) { q.x += (s.x - q.x) / d * 95 * dt; q.y += (s.y - q.y) / d * 95 * dt; } }
        for (const q of s.lost) if (Math.hypot(q.x - s.x, q.y - s.y) < 44) { q.gone = true; s.n += q.n; s.total++; tell(s, 'mote', { x: q.x, y: q.y, n: gain(s, 5 * q.n) }); }
        s.lost = s.lost.filter(q => !q.gone);
        for (const a of s.foes) for (const c of s.foes) if (a !== c) { const dx = a.x - c.x, dy = a.y - c.y || 1, d = Math.hypot(dx, dy); if (d < 190) { a.x += dx / d * 60 * dt; a.y += dy / d * 60 * dt; } }
        for (const f of s.foes) if (s.t - f.at > 25 && s.t > (f.leave || 0) && f.n > 1) { f.n--; f.leave = s.t + 2; }
        for (const f of s.foes) {
            const dx = s.x - f.x, dy = s.y - f.y, d = Math.hypot(dx, dy) || 1, bold = f.n >= s.n; const v2 = (s.t - f.at < 2.5 ? 0 : bold ? (s.t < (s.truce || 0) ? -95 : (s.t - f.at) % 9 > 6 ? 0 : 38) : -30) * s.lv.pace * (s.level === 'relaxed' ? 0.7 : 1); f.x = clamp(f.x + dx / d * v2 * dt, 60, s.W - 60); f.y = clamp(f.y + dy / d * v2 * dt, 120, H - 40); if (d > 58 || s.safe) continue;
            if (authority.power(s) > f.n) { f.gone = true; const cost = Math.ceil(f.n * (s.rush > 0 ? 0.12 : 0.25)); s.n = Math.max(1, s.n - cost); s.clash = { x: f.x, y: f.y, at: s.t, n: f.n }; const n = gain(s, 10 * f.n); s.good++; tell(s, 'perfect', { x: f.x, y: f.y, n }); s.rest = 1; }
            else { s.n = Math.max(2, Math.floor(s.n * 0.55)); s.safe = 1.6; s.goal = null; s.truce = s.t + 5; s.x = clamp(s.x - dx / d * -90, 40, s.W - 40); s.y = clamp(s.y - dy / d * -90, 100, H - 30); tell(s, 'hurt', { x: s.x, y: s.y }); slip(s, 'They outnumber you! Rally more soldiers first.'); }
        }
        s.foes = s.foes.filter(f => !f.gone); if (s.t > 200) s.over ||= 'done';
    },
    progress: (s) => clamp((s.wave + (s.foes.length ? 0 : 1)) / s.sizes.length, 0, 1),
};

/* ---- Reason: link runes, cast spells ---------------------------------------------------------- */
export const RUNES = ['fire', 'thunder', 'blizzard', 'wind']; const COLS = 6, ROWSR = 4;
export const reason = {
    cell: (s) => Math.min(62, (s.W - 20) / COLS), top: 288, spot: (s, k) => { const c = reason.cell(s); return { x: s.W / 2 + (k % COLS - (COLS - 1) / 2) * c, y: reason.top + c / 2 + Math.floor(k / COLS) * c }; },
    make(o) { const s = base('reason', o); Object.assign(s, { grid: Array.from({ length: COLS * ROWSR }, () => Math.floor(s.rng() * 4)), fall: [], path: [], foes: [], cast: null, wait: 0, next: 1.4, left: 20, pick: 0 }); s.total = 20; reason.stir(s); return s; },
    beside: (a, b) => a !== b && Math.abs(a % COLS - b % COLS) <= 1 && Math.abs(Math.floor(a / COLS) - Math.floor(b / COLS)) <= 1,
    /** The longest link that starts anywhere, for every element. */
    links(s) { const best = [[], [], [], []]; const walk = (p) => { const e = s.grid[p[0]]; if (p.length > best[e].length) best[e] = [...p]; if (p.length >= 7) return; for (let k = 0; k < s.grid.length; k++) if (s.grid[k] === e && !p.includes(k) && reason.beside(p.at(-1), k)) { p.push(k); walk(p); p.pop(); if (best[e].length >= 7) return; } }; s.grid.forEach((_, k) => walk([k])); return best.map((p, e) => ({ e, p })).filter(q => q.p.length > 2).sort((a, b) => b.p.length - a.p.length); },
    stir(s) { let n = 0; while (!(s.ways = reason.links(s)).length && n++ < 50) s.grid = s.grid.map(() => Math.floor(s.rng() * 4)); s.pick = 0; s.pickAt = s.t; },
    front: (s) => s.foes.filter(f => !f.gone).sort((a, b) => a.x - b.x),
    fire(s, path) {
        const e = s.grid[path[0]], L = reason.front(s), all = path.length >= 5; s.wait = 0.45; const hit = all ? L : L.filter(f => f.weak === e).slice(0, 1).concat(L).slice(0, 1); s.cast = { e, at: s.t, n: path.length, to: hit.map(f => ({ x: f.x })), from: path.map(k => reason.spot(s, k)) }; tell(s, all ? 'made' : 'jump');
        for (const f of hit) { const weak = f.weak === e; f.hp -= path.length * (weak ? 2 : 1) * (f === L[0] ? 1 : 0.5); f.hurt = s.t; if (f.hp <= 0) { f.gone = s.t; tell(s, weak ? 'perfect' : 'strike', { x: f.x, y: 190, n: gain(s, 20 + 10 * (path.length - 3)) }); } else { f.x = Math.min(s.W - 30, f.x + 34); tell(s, 'clash', { x: f.x, y: 190 }); } }
        if (all) speak(s, ['Bolganone!', 'Thoron!', 'Fimbulvetr!', 'Excalibur!'][e]); for (const k of path) { s.grid[k] = -1; } for (let c = 0; c < COLS; c++) { const col = []; for (let r = ROWSR - 1; r >= 0; r--) if (s.grid[r * COLS + c] >= 0) col.push(s.grid[r * COLS + c]); for (let r = ROWSR - 1; r >= 0; r--) { const k = r * COLS + c, had = s.grid[k]; s.grid[k] = col.length ? col.shift() : Math.floor(s.rng() * 4); if (had !== s.grid[k] || had < 0) s.fall[k] = s.t; } } s.path = []; reason.stir(s);
    },
    step(s, dt, i) {
        s.wait = Math.max(0, s.wait - dt); if (s.left > 0) { s.next -= dt; if (s.next <= 0 || !reason.front(s).length) { const n = 20 - s.left--; s.foes.push({ n, x: s.W + 30, weak: Math.floor(s.rng() * 4), hp: n % 5 === 4 ? 20 : n < 3 ? 6 : 9, big: n % 5 === 4, at: s.t }); s.foes.at(-1).full = s.foes.at(-1).hp; s.next = lerp(5.4, 3.3, n / 20) / s.lv.pace; if (n === 0) speak(s, 'The sign over a foe is its weakness: double damage.'); } }
        for (const f of s.foes) { if (f.gone) continue; f.x -= (f.big ? 22 : 31) * s.lv.pace * s.W / 760 * dt; if (f.x < 96) { f.gone = s.t; f.won = true; tell(s, 'hurt', { x: 80, y: 200 }); slip(s, 'It reached you. Longer links make stronger spells.'); } }
        if (s.t - (s.pickAt || 0) > 0.95 / s.lv.pace && s.ways.length) { s.pickAt = s.t; s.pick = (s.pick + 1) % s.ways.length; }
        if (i.press && !s.wait && s.ways.length) { reason.fire(s, s.ways[s.pick].p); return; }
        if (i.down) { const c = reason.cell(s); for (let k = 0; k < s.grid.length; k++) { const p = reason.spot(s, k); if (Math.hypot(i.x - p.x, i.y - p.y) > c * 0.42) continue; if (!s.path.length) { if (i.hit || s.free) { s.path = [k]; tell(s, 'move'); } } else if (s.path.at(-2) === k) s.path.pop(); else if (!s.path.includes(k) && s.grid[k] === s.grid[s.path[0]] && reason.beside(s.path.at(-1), k)) { s.path.push(k); tell(s, 'knot'); } } }
        else if (s.path.length) { if (s.path.length > 2 && !s.wait) reason.fire(s, s.path); else { if (s.path.length > 1) tell(s, 'miss'); s.path = []; } }
        if (!s.left && s.foes.every(f => f.gone && s.t - f.gone > 0.9)) s.over ||= 'done';
    },
    progress: (s) => clamp((s.good + s.slips) / s.total, 0, 1),
};

/* ---- The games made of shared rules, in the words of Fódlan ------------------------------------ */
export const sword = makeSword('sword', { shield: 'Shields only give way to blue, or after a parry.', hard: 'Shields and stone only give way to the blue part.', many: 'in one stroke. Astra!' });
export const brawling = makeBoxing('brawling');
export const faith = makeMatch('faith', ['Injury', 'Poison', 'Pain', 'Burn', 'Curse', 'Fatigue'], { all: 'Fortify! Every one of them, gone.', row: 'Physic! A whole row and column.', next: 'Off to the infirmary with this one. Clear the ailments in the list first.', four: 'Four in a row makes a Physic, five a Fortify.' });
export { axe, relic, kata, dance };
