/**
 * What every drill shares: the field (540 high, W wide), the levels, points, slips and stars. Nothing is drawn here, so node can play a drill.
 * step(s, dt, input): input = { x, y, down, hit, up, over } of the pointer, { hold, press, letGo } of the action button, turn: -1, 0 or 1 of the arrows.
 */
export const H = 540;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const LEVELS = { relaxed: { pace: 0.8, room: 1.3, hearts: Infinity }, normal: { pace: 1, room: 1, hearts: 5 }, hard: { pace: 1.25, room: 0.78, hearts: 3 } };
export const rngOf = (seed) => { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const base = (id, { W = 960, level = 'relaxed', seed = Date.now() } = {}) => ({ id, W, level, lv: LEVELS[level] || LEVELS.relaxed, rng: rngOf(seed), t: 0, score: 0, best: 0, combo: 0, good: 0, total: 0, slips: 0, hearts: (LEVELS[level] || LEVELS.relaxed).hearts, over: '', events: [], say: '', sayAt: -9 });
export const tell = (s, type, more = {}) => s.events.push({ type, ...more });
export const speak = (s, text) => { s.say = text; s.sayAt = s.t; };
export const gain = (s, n) => { s.combo++; s.best = Math.max(s.best, s.combo); s.good++; const g = Math.round(n * (1 + Math.min(10, s.combo - 1) * 0.1)); s.score += g; return g; };
export const slip = (s, text) => { s.combo = 0; s.slips++; s.hearts--; if (text) speak(s, text); if (s.hearts <= 0) s.over = 'lost'; };
/** Three stars, two, one or none: by the share done well, with the slips taken off. */
export const stars = (s) => { const k = (s.good - s.slips * 0.5) / Math.max(1, s.total); return s.over === 'lost' ? 0 : k >= 0.85 ? 3 : k >= 0.6 ? 2 : k >= 0.3 ? 1 : 0; };

export function advance(drills, s, dt, input) { if (s.over) return; s.t += dt; drills[s.id].step(s, dt, input); }
