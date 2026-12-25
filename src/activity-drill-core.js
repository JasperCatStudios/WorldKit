import { WORLD_DRILLS } from './drill-presets.js';
import { GRADE_XP } from './activity-memory-core.js';
import { isDrillGame } from './drill-games/index.js';
import { WEAPONS } from './activity-archery-core.js';

/**
 * Skill drills (fork): short, repeatable practice for one proficiency, written as DATA so a world can add its own
 * (a bow drill, a spell-practice drill, a riding drill) without any new code. A drill names a game of its own (`game`, src/drill-games),
 * a weapon of the Archery Range (`range`), or picks one of five moves (`mechanic`): "popup" (tap marks that pop up and fade), "swipe" (strike the way the
 * arrow points as the ring closes), "sigil" (draw through numbered points in order) and "beat" (step in the right lane on the
 * beat). Their rules are in activity-drill-moves-core.js. A drill also chooses how many rounds, how fast, how wide the ring is, and
 * how much the mark wobbles (wind, a nervous horse, an unsteady hand).
 *
 * The words (what the mark is called, what the tap does) are data on the drill, never code, so a drill can be renamed for
 * any world. Pure: no DOM, no SillyTavern imports. Chance is injected as `rng`.
 */

export const DRILL_MECHANICS = Object.freeze(['popup', 'swipe', 'sigil', 'beat', 'track']);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt; };
const slug = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30);

/** Neutral built-in drills. A preset's own drills replace these by id and may add more. */
export const GENERIC_DRILLS = Object.freeze({
    target: Object.freeze({
        id: 'target', mechanic: 'popup', label: 'Target Practice', rounds: 8, wobble: 0, speed: 1, ring: 1,
        blurb: 'Targets pop up and fade. Tap each one before it is gone: the quicker, the better.',
        terms: Object.freeze({ mark: 'target', action: 'Tap', place: 'the range' }),
    }),
    moving: Object.freeze({
        id: 'moving', mechanic: 'track', label: 'Moving Targets', rounds: 12, wobble: 0.6, speed: 1, ring: 1,
        blurb: 'Targets run, pop up, swing and fly past. Hit each one before it gets away, and leave the friends alone.',
        terms: Object.freeze({ mark: 'target', action: 'Tap', place: 'the range' }),
    }),
});

/** One drill from raw data, or null. Unknown fields are ignored; every number is clamped. */
export function normalizeDrill(raw, fallbackId = '') {
    const r = obj(raw);
    const id = slug(r.id) || slug(fallbackId);
    if (!id) return null;
    const terms = obj(r.terms);
    return {
        id,
        mechanic: DRILL_MECHANICS.includes(r.mechanic) ? r.mechanic : 'popup',
        // A game of its own, or the Archery Range, instead of a move.
        ...(isDrillGame(r.game) ? { game: r.game, ...(isDrillGame(r.examGame) ? { examGame: r.examGame } : {}) } : Object.hasOwn(WEAPONS, r.range || '') ? { range: r.range } : {}),
        ...(r.extra === true ? { extra: true } : {}),
        ...(r.everyone === true ? { everyone: true } : {}),
        label: text(r.label, 40) || id,
        blurb: text(r.blurb, 120),
        // The proficiency this drill trains (an id of the active combat type); empty lets the player pick one at the start.
        prof: text(r.prof, 40),
        // Other skills it trains too, and the moves an exam may set with it (without them: any move).
        ...(Array.isArray(r.profs) && r.profs.length ? { profs: r.profs.map(p => text(p, 40)).filter(Boolean).slice(0, 12) } : {}),
        ...(Array.isArray(r.moves) && r.moves.some(m => DRILL_MECHANICS.includes(m)) ? { moves: [...new Set(r.moves.filter(m => DRILL_MECHANICS.includes(m)))] } : {}),
        rounds: Math.round(num(r.rounds, 3, 15, 6)),
        // 0 is steady; up to 1 the speed swings strongly.
        wobble: num(r.wobble, 0, 1, 0),
        // Times the normal speed (above 1 is faster) and times the normal ring width (below 1 is a smaller ring).
        speed: num(r.speed, 0.5, 2, 1),
        ring: num(r.ring, 0.4, 1.6, 1),
        terms: {
            mark: text(terms.mark, 24) || 'target',
            action: text(terms.action, 20) || 'Tap',
            place: text(terms.place, 30) || 'the range',
            ...(text(terms.hit, 14) ? { hit: text(terms.hit, 14) } : {}),
            ...(/^fa-[a-z0-9-]{1,40}$/.test(terms.icon || '') ? { icon: terms.icon } : {}),
        },
        ...(text(r.music, 60) ? { music: text(r.music, 60) } : {}),
        // A sound-map tag played each time the button is pressed (a sword swing, a spell, a step). Empty is silence.
        ...(text(r.sound, 60) ? { sound: text(r.sound, 60) } : {}),
    };
}

/** Every skill a drill is for. */
export const drillSkills = (drill) => [drill?.prof, ...(drill?.profs || [])].filter(Boolean);

/** The ids of the drills that belong to a skill; when none does, the neutral ones, and with none of those every drill. */
export function drillsForSkill(drills, skill) {
    const ids = Object.keys(drills || {});
    const own = ids.filter(id => !drills[id].extra && drillSkills(drills[id]).includes(skill));
    const neutral = ids.filter(id => !drills[id].extra && !drills[id].prof);
    return own.length ? own : neutral.length ? neutral : ids;
}

/** The drills of a preset: its own, plus any built-in one it does not replace. */
export function normalizeDrills(raw, world = '') {
    const out = {};
    for (const [id, d] of Object.entries({ ...(Object.hasOwn(WORLD_DRILLS, world) ? WORLD_DRILLS[world] : {}), ...obj(raw) })) {
        const drill = normalizeDrill(d, id);
        if (drill) out[drill.id] = drill;
    }
    for (const [id, d] of Object.entries(GENERIC_DRILLS)) if (!out[id]) out[id] = normalizeDrill(d, id);
    return out;
}

/** Points: perfect 2, good 1, miss 0, as a share of the best possible (0 to 1). */
export function scoreOf(results) {
    const list = Array.isArray(results) ? results : [];
    if (!list.length) return 0;
    const points = list.reduce((n, q) => n + (q === 'perfect' ? 2 : q === 'good' ? 1 : 0), 0);
    return points / (list.length * 2);
}

/** perfect: 90% of the points or more; good: 65%; fair: 40%; otherwise poor. */
export function gradeOf(results) {
    const s = scoreOf(results);
    return s >= 0.9 ? 'perfect' : s >= 0.65 ? 'good' : s >= 0.4 ? 'fair' : 'poor';
}

/**
 * What the drill is worth. Harder settings pay a little more. A partner who drills along learns half as much.
 * @returns {{ grade: string, profXp: number, partnerProfXp: number, levelXp: number }}
 */
export function drillRewards(state) {
    const grade = gradeOf(state.results);
    const mult = GRADE_XP[grade] ?? 0;
    const hard = { easy: 0.85, normal: 1, hard: 1.2 }[state.difficulty] || 1;
    const profXp = Math.round(state.drill.rounds * 2 * mult * hard);
    return {
        grade, profXp,
        partnerProfXp: Math.floor(profXp / 2),
        levelXp: Math.round((4 + state.drill.rounds / 2) * mult),
    };
}

/** The run in plain words, for the partner's talk: "5 of 8 taps were good or better". */
export function describeDrill(state) {
    const total = state.results.length;
    const good = state.results.filter(q => q !== 'miss').length;
    return `${good} of ${total} ${state.drill.terms.mark} rounds were hit${state.results.includes('perfect') ? `, ${state.results.filter(q => q === 'perfect').length} dead centre` : ''}`;
}
