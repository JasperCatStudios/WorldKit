/**
 * Rhythm Duel (fork): the rules, with no screen. Strikes come from four sides; press the way each one points as it lands, and let the
 * feints pass. Without music the bout keeps its own beat; with a song the strikes are placed on the beats found in it.
 *
 * Pure: no DOM, no SillyTavern imports. A song comes in as an AudioBuffer (or anything with the same fields).
 */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const DIRS = Object.freeze(['up', 'right', 'down', 'left']);
/** A bout without music has this many strikes; the score of a bout with music is scaled to it, so all songs share one leaderboard. */
export const STANDARD = 64;
/** What a nearly faultless bout scores: the top of the leaderboard. */
export const TOP = 48000;
/** How wide the windows are, how far apart the strikes, and how many are feints. */
const LEVELS = { easy: { window: 1.3, gap: 1.22, feint: 0.07 }, normal: { window: 1, gap: 1, feint: 0.12 }, hard: { window: 0.8, gap: 0.88, feint: 0.18 } };
const levelOf = (d) => LEVELS[d] || LEVELS.normal;

/** What each world spars with: the skills it trains, the sound of a parry, and the words for a strike and a feint. */
export const STYLES = Object.freeze({
    fe: [
        { id: 'sword', label: 'Swords', blurb: 'Quick cuts from every side.', profs: ['sword'], sound: 'sword_clash', strike: 'cut', feint: 'feint' },
        { id: 'lance', label: 'Lances', blurb: 'Thrusts and sweeps.', profs: ['lance'], sound: 'activity_lance_thrust', strike: 'thrust', feint: 'feint' },
        { id: 'axe', label: 'Axes', blurb: 'Heavy blows.', profs: ['axe'], sound: 'activity_axe_swing', strike: 'blow', feint: 'feint' },
        { id: 'brawl', label: 'Brawling', blurb: 'Fists, elbows and kicks.', profs: ['brawling'], sound: 'activity_punch_combo', strike: 'punch', feint: 'feint' },
    ],
    bleach: [
        { id: 'zan', label: 'Zanjutsu', blurb: 'Sword forms at full speed.', profs: ['zanjutsu'], sound: 'sword_clash', strike: 'cut', feint: 'feint' },
        { id: 'hakuda', label: 'Hakuda', blurb: 'Hand to hand.', profs: ['hakuda', 'hand_to_hand'], sound: 'activity_punch_combo', strike: 'blow', feint: 'feint' },
    ],
    bc: [
        { id: 'hand', label: 'Hand to hand', blurb: 'Mana in the skin, fists up.', profs: ['hand_to_hand', 'reinforcement'], sound: 'activity_punch_combo', strike: 'blow', feint: 'feint' },
        { id: 'spell', label: 'Spell deflection', blurb: 'Bat the spells away, let the illusions pass.', profs: ['mana_control', 'mana_sensory'], sound: 'activity_parry_clash', strike: 'spell', feint: 'illusion' },
    ],
    aot: [
        { id: 'hand', label: 'Hand-to-hand drill', blurb: 'Kicks, grabs and throws.', profs: ['close'], sound: 'activity_punch_combo', strike: 'kick', feint: 'fake' },
        { id: 'blades', label: 'Blades', blurb: 'Practice blades, both hands.', profs: ['blades', 'close'], sound: 'sword_clash', strike: 'cut', feint: 'fake' },
    ],
});
const PLAIN = [{ id: 'spar', label: 'Sparring', blurb: 'Block what comes, let the feints pass.', profs: [], sound: 'activity_parry_clash', strike: 'blow', feint: 'feint' }];
export const stylesOf = (world) => STYLES[world] || PLAIN;

/* ---- music ---- */

/**
 * The tempo and the beats of a song: a curve of how suddenly it gets louder, the tempo that repeats best in it, then each beat pulled
 * to the strongest onset nearby, so a song that drifts a little stays on the beat to the end.
 * @returns {{ bpm: number, beats: { t: number, s: number }[], duration: number }} t in seconds, s how strong
 */
export function analyze(buffer) {
    const rate = buffer.sampleRate; const hop = 512; const len = buffer.length;
    const sides = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i));
    const n = Math.floor(len / hop); const fps = rate / hop;
    const loud = new Float32Array(n);
    let prev = 0;
    for (let i = 0; i < n; i++) {
        let e = 0;
        for (let j = i * hop, end = j + hop; j < end; j++) {
            let v = 0; for (const side of sides) v += side[j]; v /= sides.length;
            const high = v - prev; prev = v;   // drums and plucks stand out
            e += high * high;
        }
        loud[i] = Math.log(1e-10 + e);
    }
    // Less a moving average, so loud passages do not swamp the quiet ones.
    const env = new Float32Array(n); const W = 16; const jump = new Float32Array(n); let acc = 0;
    for (let i = 1; i < n; i++) jump[i] = Math.max(0, loud[i] - loud[i - 1]);
    for (let i = 0; i < n; i++) { acc += jump[i]; if (i >= W) acc -= jump[i - W]; env[i] = Math.max(0, jump[i] - acc / Math.min(i + 1, W)); }
    const comb = (bpm) => {
        const lag = fps * 60 / bpm; let sum = 0;
        for (let i = 0; i + 4 * lag < n; i += 2) sum += env[i] * (env[Math.round(i + lag)] + 0.5 * env[Math.round(i + 2 * lag)] + 0.25 * env[Math.round(i + 4 * lag)]);
        return sum;
    };
    let best = 120; let top = -1;
    for (let bpm = 70; bpm <= 185; bpm += 0.5) { const sc = comb(bpm) * Math.exp(-0.5 * (Math.log2(bpm / 120) / 1.2) ** 2); if (sc > top) { top = sc; best = bpm; } }
    // Tempo and starting point together, on a grid laid over the whole song: a hair off in the tempo is seconds off by the end.
    const soft = env.map((v, i) => Math.max(v, 0.6 * (env[i - 1] || 0), 0.6 * (env[i + 1] || 0)));
    const near = best; let phase = 0; top = -1;
    for (let bpm = near - 1.5; bpm <= near + 1.5; bpm += 0.02) {
        const step = fps * 60 / bpm;
        for (let p = 0; p < step; p++) { let sc = 0; let c = 0; for (let k = p; k < n; k += step) { sc += soft[Math.round(k)] || 0; c++; } sc /= Math.sqrt(c); if (sc > top) { top = sc; phase = p; best = bpm; } }
    }
    const period = fps * 60 / best;
    const beats = []; const win = Math.max(2, Math.round(period * 0.12));
    for (let k = phase; k < n;) {
        const i = Math.round(k); let at = i; let s = env[i] || 0;
        for (let d = -win; d <= win; d++) if ((env[i + d] || 0) > s) { s = env[i + d]; at = i + d; }
        const use = s > 0 ? at + (i - at) * 0.3 : i;
        beats.push({ t: use / fps, s });
        k = use + period;
    }
    return { bpm: best, beats, duration: len / rate };
}

/** The same song with strikes half as often ('half') or twice as often ('double'); anything else leaves it as it is. */
export function atSpeed(song, speed) {
    if (speed === 'half') return { ...song, bpm: song.bpm / 2, beats: song.beats.filter((_, i) => i % 2 === 0) };
    if (speed !== 'double') return song;
    const beats = [];
    song.beats.forEach((b, i) => { beats.push(b); const next = song.beats[i + 1]; if (next) beats.push({ t: (b.t + next.t) / 2, s: Math.min(b.s, next.s) * 0.8 }); });
    return { ...song, bpm: song.bpm * 2, beats };
}

/* ---- the strikes ---- */

function wayAfter(prev, rng) {
    let d; do { d = DIRS[Math.floor(rng() * 4)]; } while (prev.length >= 2 && d === prev[0] && d === prev[1]);
    prev.unshift(d); prev.length = Math.min(prev.length, 2); return d;
}
export function chartStandard({ difficulty = 'normal', rng = Math.random } = {}) {
    const lv = levelOf(difficulty); const cues = []; const prev = []; let t = 2000;
    for (let i = 0; i < STANDARD; i++) {
        cues.push({ dir: wayAfter(prev, rng), at: t, feint: i > 7 && rng() < lv.feint, judged: false });
        t += (820 - 360 * (i / STANDARD)) * lv.gap * (rng() < 0.15 ? 1.5 : 1);
    }
    const end = t;
    return { cues, travel: at => 1650 - 600 * Math.min(1, at / end), music: false };
}
/** The strikes of a song, on its beats; `seconds` ends it early (0 plays it all). Null when too few beats are found. */
export function chartFromMusic(song, { difficulty = 'normal', rng = Math.random, seconds = 0 } = {}) {
    if (!(song?.beats?.length > 8)) return null;
    const lv = levelOf(difficulty); const strong = song.beats.map(b => b.s).sort((a, b) => a - b); const loud = strong[Math.floor(strong.length * 0.9)] || 1;
    const start = Math.max(0, song.beats.findIndex(b => b.s > loud * 0.15)); const first = song.beats[start].t;
    const period = 60 / song.bpm; const step = period < 0.38 ? 2 : 1;
    const stop = seconds > 0 ? first + seconds : Infinity; const whole = Math.min(song.duration - first, seconds > 0 ? seconds : Infinity);
    const cues = []; const prev = []; let last = -1e9;
    for (let i = start; i < song.beats.length; i++) {
        const b = song.beats[i];
        if (b.t > stop) break;
        // It starts gently; on easy every other beat is a rest all the way when the song is quick.
        const slow = period < 0.6 && (b.t - first < whole * 0.2 || difficulty === 'easy');
        if ((i - start) % (slow ? step * 2 : step) || b.s < loud * 0.06) continue;
        const at = b.t * 1000;
        if (at - last < 340) continue;
        cues.push({ dir: wayAfter(prev, rng), at, feint: cues.length > 7 && rng() < lv.feint, judged: false });
        last = at;
    }
    if (cues.length < 8) return null;
    const travel = clamp(period * 1000 * 2.3, 950, 1550);
    return { cues, travel: () => travel, music: true };
}

/* ---- the bout ---- */

/** @param {{ chart: object, difficulty?: string, assist?: boolean, me?: { speed: number, skill: number } }} o me: runnerOf(); quick people have a little longer */
export function newBout({ chart, difficulty = 'normal', assist = false, me = null }) {
    const wide = levelOf(difficulty).window * (assist ? 1.15 : 1) * (1 + 0.12 * clamp(Number(me?.speed) || 0, 0, 1) + 0.08 * clamp(Number(me?.skill) || 0, 0, 1));
    return { cues: chart.cues, travel: chart.travel, music: chart.music, wide, raw: 0, streak: 0, best: 0, perfect: 0, good: 0, miss: 0, read: 0, bit: 0, over: false, get points() { return scoreOf(this); }, get bestCombo() { return this.best; } };
}
const multOf = (streak) => Math.min(4, 1 + Math.floor(streak / 10));
export const multiplier = (b) => multOf(b.streak);
export const scoreOf = (b) => Math.round(b.raw * (b.music ? STANDARD / b.cues.length : 1));
export const lastAt = (b) => b.cues[b.cues.length - 1].at;

/** A press. dir 'any' is the one-button way: it meets the nearest strike from any side, and is Good at most. Returns what it was: { type: 'perfect'|'good'|'late'|'early'|'feint'|'air', dir, cue? }. */
export function judge(b, dir, now) {
    let best = null; let off = Infinity;
    for (const q of b.cues) {
        if (q.at > now + 400) break;
        if (q.judged || (dir !== 'any' && q.dir !== dir)) continue;
        const d = Math.abs(now - q.at);
        if (d < off) { off = d; best = q; }
    }
    const any = dir === 'any'; if (any) dir = best?.dir || 'up';
    if (!best || off > 190 * b.wide) { b.streak = 0; return { type: 'air', dir }; }
    best.judged = true;
    if (best.feint) { b.bit++; b.streak = 0; b.raw = Math.max(0, b.raw - 100); return { type: 'feint', dir, cue: best }; }
    const type = off <= 80 * b.wide && !any ? 'perfect' : off <= 150 * b.wide ? 'good' : now < best.at ? 'early' : 'late';
    b.raw += ({ perfect: 300, good: 150 }[type] || 60) * multOf(b.streak);
    b.streak++; b.best = Math.max(b.best, b.streak);
    if (type === 'perfect') b.perfect++; else b.good++;
    return { type, dir, cue: best };
}
/** Time passes: strikes nobody pressed are missed, feints left alone are worth something. Returns [{ type: 'miss'|'read', dir }]. */
export function passed(b, now) {
    const out = [];
    for (const q of b.cues) {
        if (q.at > now) break;
        if (q.judged || now - q.at <= 190 * b.wide) continue;
        q.judged = true;
        if (q.feint) { b.read++; b.raw += 50; out.push({ type: 'read', dir: q.dir }); } else { b.miss++; b.streak = 0; out.push({ type: 'miss', dir: q.dir }); }
    }
    if (now > lastAt(b) + 900) b.over = true;
    return out;
}

const WORTH = { perfect: 1.5, good: 1, fair: 0.6, poor: 0.3 };
export function rhythmRewards(b, difficulty = 'normal') {
    const real = Math.max(1, b.perfect + b.good + b.miss);
    const share = (b.perfect + 0.6 * b.good) / real - 0.02 * b.bit;
    const grade = share >= 0.85 ? 'perfect' : share >= 0.62 ? 'good' : share >= 0.35 ? 'fair' : 'poor';
    const profXp = Math.round(24 * WORTH[grade] * ({ easy: 0.85, hard: 1.2 }[difficulty] || 1));
    return { grade, profXp, partnerProfXp: Math.floor(profXp / 2), levelXp: Math.round(10 * WORTH[grade]) };
}

/* ---- the music folder ---- */

/** A folder name SillyTavern takes: letters, digits, spaces, - and _. */
export const cleanFolder = (v) => String(v ?? '').replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);
export const isSong = (file) => /\.(mp3|wav|ogg|flac|aac|m4a)$/i.test(String(file ?? ''));
export const songName = (file) => String(file ?? '').replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim() || 'A song';
