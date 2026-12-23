/**
 * Share a Meal, the living table (fork): the rules without the screen.
 *
 * Setting the table: each thing on the tray has its place on the mat (the dish on the plate's spot, a drink top right, cutlery on
 * the right, the napkin on the left, a candle at the top). The player drags each one to its spot, or taps it and then the spot.
 * A thing put on the wrong spot goes back to the tray. The dish must be on the table to serve.
 *
 * The meal: once served, the guest eats and drinks. Their glass empties as they drink; topping it up when it runs low pleases them,
 * topping up a full glass spills, and an empty glass left too long cools the mood. Talking warms it. A mood meter shows how it is
 * going, and the mood at the end adds to (or takes from) the grade.
 *
 * Time is fed in by the screen (stepMeal). Pure: no DOM, no SillyTavern imports.
 */

export const PLACES = Object.freeze([
    { id: 'plate', label: 'the plate', x: 0.5, y: 0.58, takes: ['dish'] },
    { id: 'drink', label: 'the glass', x: 0.8, y: 0.3, takes: ['water', 'tea'] },
    { id: 'cutlery', label: 'the cutlery', x: 0.8, y: 0.68, takes: ['cutlery'] },
    { id: 'napkin', label: 'the napkin', x: 0.2, y: 0.62, takes: ['napkin'] },
    { id: 'candle', label: 'the candle', x: 0.5, y: 0.18, takes: ['candle'] },
]);
export const EXTRAS = Object.freeze(['cutlery', 'napkin', 'candle']);
export const START_MOOD = Object.freeze({ delighted: 74, pleased: 62, neutral: 50, uneasy: 38, displeased: 28 });
/** How close to a spot a dropped thing must land (in mat units, the mat being 1 across). */
export const DROP_REACH = 0.16;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** A fresh table: nothing placed. */
export function newSetting() {
    return { placed: {}, wrong: 0 };
}

/** The place an item belongs on. */
export const placeFor = (item) => PLACES.find(p => p.takes.includes(item)) || null;

/**
 * Puts an item on a place. Returns 'placed', 'wrong' (it belongs elsewhere: it goes back), 'taken' (something is already there)
 * or 'moved' (a drink swapped for the other one).
 */
export function placeItem(s, item, placeId) {
    const place = PLACES.find(p => p.id === placeId);
    if (!place) return 'wrong';
    if (!place.takes.includes(item)) { s.wrong += 1; return 'wrong'; }
    const there = s.placed[placeId];
    if (there && there !== item && placeId !== 'drink') return 'taken';
    // A thing already on another spot moves.
    for (const [k, v] of Object.entries(s.placed)) if (v === item) delete s.placed[k];
    s.placed[placeId] = item;
    return there && there !== item ? 'moved' : 'placed';
}

/** Takes an item back off the table. */
export function takeBack(s, item) {
    for (const [k, v] of Object.entries(s.placed)) if (v === item) delete s.placed[k];
}

/** The nearest place to a drop point (x, y from 0 to 1 on the mat) within reach, or null. */
export function placeAt(x, y) {
    let best = null;
    for (const p of PLACES) {
        const d = Math.hypot(p.x - x, (p.y - y) * 0.75);
        if (d <= DROP_REACH && (!best || d < best.d)) best = { place: p, d };
    }
    return best ? best.place : null;
}

/** How the table looks: the drink chosen, the extras laid, a 0..1 neatness, and whether the dish is out (needed to serve). */
export function settingScore(s) {
    const extras = EXTRAS.filter(x => Object.values(s.placed).includes(x)).length;
    const neat = clamp((extras / EXTRAS.length) - 0.1 * s.wrong, 0, 1);
    return { drink: s.placed.drink || '', extras, neat, dish: s.placed.plate === 'dish', laid: extras >= 2 };
}

/**
 * The meal once served.
 * @param {{ reaction?: string, neat?: number, assist?: boolean }} opts
 */
export function newMeal({ reaction = 'neutral', neat = 0, assist = false } = {}, rng = Math.random) {
    return {
        mood: clamp((START_MOOD[reaction] ?? 50) + Math.round(neat * 8), 0, 100),
        glass: 1, plate: 1, t: 0, dryFor: 0, talked: 0,
        drinkRate: (0.05 + rng() * 0.02) / (assist ? 1.3 : 1),       // glasses a second
        eatRate: 1 / 40,                                              // plates a second: a meal of about 40 seconds
        refills: { good: 0, spill: 0, late: 0 }, over: false, peak: 0,
    };
}

/** Moves the meal on. Returns events: 'low' (the glass is running low), 'empty', 'cooling' (left dry too long), 'done'. */
export function stepMeal(m, dtMs) {
    const events = [];
    if (m.over) return events;
    const dt = clamp(Number(dtMs) || 0, 0, 200) / 1000;
    m.t += dt * 1000;
    const before = m.glass;
    m.glass = clamp(m.glass - m.drinkRate * dt, 0, 1);
    m.plate = clamp(m.plate - m.eatRate * dt, 0, 1);
    if (before > 0.35 && m.glass <= 0.35) events.push({ type: 'low' });
    if (before > 0 && m.glass <= 0) events.push({ type: 'empty' });
    if (m.glass <= 0) {
        m.dryFor += dt * 1000;
        if (m.dryFor > 3000) { m.mood = clamp(m.mood - 3 * dt, 0, 100); if (Math.floor((m.dryFor - dt * 1000) / 4000) !== Math.floor(m.dryFor / 4000)) events.push({ type: 'cooling' }); }
    } else m.dryFor = 0;
    // A meal with nothing going wrong slowly warms.
    if (m.glass > 0) m.mood = clamp(m.mood + 0.15 * dt, 0, 100);
    m.peak = Math.max(m.peak, m.mood);
    if (m.plate <= 0) { m.over = true; events.push({ type: 'done' }); }
    return events;
}

/** The player tops up the glass: 'good' when it was low, 'spill' when it was nearly full, 'ok' otherwise. */
export function refill(m) {
    if (m.over) return '';
    let out = 'ok';
    if (m.glass >= 0.75) { out = 'spill'; m.refills.spill += 1; m.mood = clamp(m.mood - 4, 0, 100); }
    else if (m.glass <= 0.35) {
        if (m.dryFor > 3000) { m.refills.late += 1; m.mood = clamp(m.mood + 2, 0, 100); out = 'late'; }
        else { m.refills.good += 1; m.mood = clamp(m.mood + 6, 0, 100); out = 'good'; }
    }
    m.glass = 1;
    m.dryFor = 0;
    return out;
}

/** The player said something: the first few lines warm the mood, later ones a little less. */
export function talked(m) {
    if (m.over) return;
    m.talked += 1;
    m.mood = clamp(m.mood + (m.talked <= 3 ? 6 : 2), 0, 100);
}

/** What the mood at the end adds to the hosting points: +2 a warm meal, +1 a pleasant one, -1 a cold one. */
export function moodBonus(mood) {
    return mood >= 80 ? 2 : mood >= 62 ? 1 : mood < 35 ? -1 : 0;
}

/** A word for the mood, for the meter and the partner's talk. */
export const moodWord = (mood) => (mood >= 80 ? 'warm and happy' : mood >= 62 ? 'enjoying it' : mood >= 45 ? 'comfortable' : mood >= 30 ? 'a little cool' : 'cold');
