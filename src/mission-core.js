import { CLIMBS, drawClimb } from './mission-climb.js';
import { STAND_AT, boon, drawKeepsakes, keepsakeDeck, keepsakeOf, putBack, useUp } from './mission-keepsakes.js';

/**
 * Missions (fork): the rules of a short dungeon, without a screen. A run is one visit to it, on a map drawn for that visit
 * (mission-climb.js): the party climbs from place to place, only ever forward, up to the boss. What every place holds is
 * rolled as the run starts and kept in it, so closing the browser never rolls it again, and nothing is handed out twice.
 *
 * A run is plain data, saved in the chat after every step. The functions change the run they are given and say what
 * happened. Chance is always passed in. `mission` is always the mission on the run's map (onMap).
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const PARTY_MAX = 4;
/** What a rest gives back, and what a trap takes, as a share of full health. Whoever fell is revived with UP_AGAIN at a camp, or gets up with it by a keepsake or a friend. */
export const REST_HEAL = 0.35;
export const TRAP_HURT = 0.12;
export const UP_AGAIN = 0.5;
/** The same, with a strong healer standing by. */
export const UP_HEALED = 0.75;
/** Time spent together at a camp mends a little too. */
export const BOND_HEAL = 0.15;
/** How many floors scouting ahead looks into. */
export const SCOUT_FLOORS = 3;
/**
 * What a small party meets. foes: the most in one room (one more on hard); guards: the most beside the boss (one more on
 * hard, but never for somebody alone); rest: health back at a rest; ease: how far enemies may be made weaker, and the share of fights to be won
 * (easeFor in combat-pace.js).
 */
export const PARTY_SCALE = Object.freeze({
    1: { woundsStay: true, foes: 1, guards: 0, rest: 0.6, ease: 11, want: { easy: 0.96, normal: 0.87, hard: 0.77 } },
    2: { foes: 2, guards: 1, rest: 0.45, ease: 11, want: { easy: 0.96, normal: 0.85, hard: 0.77 } },
});
/** Three or four: the mission as written, eased a little when it is far too much for them. */
const GROUP = Object.freeze({ foes: Infinity, guards: Infinity, rest: REST_HEAL, ease: 9, want: { easy: 0.96, normal: 0.85, hard: 0.77 } });
/** A boss that would be beaten nearly every time stands up straighter, on normal and hard. */
export const BOSS_TOUGH = Object.freeze({ easy: {}, normal: { tough: 3, atMost: 0.93 }, hard: { tough: 5, atMost: 0.88 } });
/** How often a keepsake is one of the better ones: at a treasure, and after an elite. */
export const RARE_ODDS = Object.freeze({ treasure: 0.25, elite: 0.75 });
/** How often something good found at an unknown place is a keepsake, and not a reward to bring home. */
export const EVENT_KEEPSAKE = 0.5;
/** An elite is tougher than an ordinary fight, and always leaves a keepsake. */
export const ELITE_TOUGH = Object.freeze({ easy: {}, normal: { tough: 2, atMost: 0.95 }, hard: { tough: 3, atMost: 0.92 } });
/**
 * How many stand beside the boss for a party of this size. `giants`: enemies only a weak spot ends (hasBody in combat-pace.js).
 * Weaker numbers hardly help against those, so there are fewer of them at a time instead.
 */
export function guardsFor(mission, size, giants = false) {
    const hard = difficultyOf(mission.difficulty);
    return Math.min(giants ? Math.floor(size / 3) : Infinity, scaleOf(size).guards + (size > 1 && hard.id === 'hard' ? 1 : 0), Math.max(0, (mission.boss.guards ?? size - 2) + hard.foes));
}
export const scaleOf = (size) => PARTY_SCALE[size] || GROUP;
/** The most a guarded chest, an ambush or a room can hold. The far side of a fight has room for eight. */
const FOES_MAX = 5;

export const RATING_PARTS = Object.freeze({ finished: 40, standing: 20, health: 15, speed: 15, explored: 10 });
export const RATING_STEPS = Object.freeze([['S', 90], ['A', 75], ['B', 60], ['C', 40], ['D', 0]]);

/**
 * How hard a mission is. A harder one is a longer climb with more ways (CLIMBS in mission-climb.js).
 * foes: more or fewer in a room; level: the world's own difficulty row for the dice; loot: the odds of one more find;
 * ventures: how many chests, unknown places, elites and talks at a camp make a full score for exploring.
 */
export const DIFFICULTIES = Object.freeze([
    { id: 'easy', label: 'Easy', foes: -1, level: 1, xp: 0.75, loot: 0, ventures: 3 },
    { id: 'normal', label: 'Normal', foes: 0, level: 2, xp: 1, loot: 0.25, ventures: 4 },
    { id: 'hard', label: 'Hard', foes: 1, level: 3, xp: 1.5, loot: 0.6, ventures: 5 },
]);
export const difficultyOf = (id) => DIFFICULTIES.find(d => d.id === id) || DIFFICULTIES[1];

/** The mission at a difficulty. Its map is drawn when a run starts. */
export const atDifficulty = (mission, id) => ({ ...mission, difficulty: difficultyOf(id).id });
/** The mission on the map of a run. */
export const onMap = (mission, run) => ({ ...atDifficulty(mission, run.difficulty), ...run.map });
export const floorsOf = (id) => (CLIMBS[id] || CLIMBS.normal).floors;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const share = (n) => clamp(Number(n) || 0, 0, 1);

/** One of a list, by weight (1 when it names none). Null when there is nothing to pick. */
export function pickWeighted(list, rng) {
    const total = (list || []).reduce((n, x) => n + (x.weight ?? 1), 0);
    if (!(total > 0)) return null;
    let at = rng() * total;
    for (const x of list) { at -= x.weight ?? 1; if (at < 0) return x; }
    return list[list.length - 1];
}

function rollFoes(mission, count, rng) {
    const out = [];
    for (let i = 0; i < Math.min(FOES_MAX, count); i++) {
        const open = mission.enemies.filter(e => !e.max || out.filter(id => id === e.id).length < e.max);
        const e = pickWeighted(open, rng);
        if (e) out.push(e.id);
    }
    return out;
}

export function rollLoot(mission, rng, rare = false) {
    const table = rare && mission.rare.length ? mission.rare : mission.loot;
    const it = pickWeighted(table, rng);
    if (!it) return [];
    return [{ name: it.item, qty: it.min + Math.floor(rng() * (it.max - it.min + 1)), kind: it.kind, note: it.note }];
}

/**
 * Starts a run at the foot of a new map.
 * @param {object} mission a normalized mission, at its difficulty
 * @param {{ id: string, name: string, health?: number, resource?: number|null }[]} party health and resource as shares of full
 */
export function startRun(mission, party, { rng = Math.random, id = '', map = null, giants = false } = {}) {
    const people = party.slice(0, PARTY_MAX).map(p => ({
        id: String(p.id), name: String(p.name), health: Math.max(0.05, share(p.health ?? 1)),
        resource: p.resource === null || p.resource === undefined ? null : share(p.resource), dealt: 0, bond: 0, heals: clamp(Number(p.heals) || 0, 0, 2),
    }));
    const size = people.length;
    const hard = difficultyOf(mission.difficulty);
    const scale = scaleOf(size);
    const more = hard.id === 'hard' ? 1 : 0;
    // One more than the party size allows, on hard, is for elites (and the boss).
    const crowd = (n, big = 0) => Math.min(giants ? Math.ceil(size / 2) + (size > 2 ? more : 0) : scale.foes + big, n);
    const ground = map || drawClimb(rng, hard.id, mission.rooms);
    // The party passes one place on a floor, so nothing comes twice when each floor has its own event.
    const deck = mission.events.map((_, i) => i);
    for (let i = deck.length - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1)); [deck[i], deck[k]] = [deck[k], deck[i]]; }
    const unknown = [...new Set(ground.spots.filter(s => s.kind === 'mystery').map(s => s.floor))];
    const holds = {};
    for (const s of ground.spots) {
        const h = { foes: [], loot: [] };
        let kind = s.kind;
        if (kind === 'mystery') {
            const luck = rng();
            kind = luck < 0.15 ? 'bargain' : luck < 0.28 ? 'fight' : luck < 0.42 || !deck.length ? 'treasure' : 'event';
            h.is = kind;
        }
        if (kind === 'fight') {
            h.foes = rollFoes(mission, crowd(Math.max(1, size - 1 + hard.foes + Math.floor(rng() * 2))), rng);
            if (rng() < 0.35 + hard.loot / 4) h.loot = rollLoot(mission, rng);
        } else if (kind === 'elite') {
            h.foes = rollFoes(mission, crowd(Math.max(1, size + hard.foes), more), rng);
        } else if (kind === 'boss') {
            h.foes = [mission.boss.id, ...rollFoes(mission, guardsFor(mission, size, giants), rng)].filter(Boolean);
            h.loot = [...rollLoot(mission, rng, true), ...rollLoot(mission, rng)];
        } else if (kind === 'treasure') {
            if (rng() < hard.loot) h.loot = rollLoot(mission, rng, hard.id === 'hard');
            const luck = rng();
            if (luck < 0.25) h.trap = true;
            else if (luck < 0.4) h.foes = rollFoes(mission, crowd(Math.max(1, size - 1 + hard.foes)), rng);
        } else if (kind === 'event') {
            h.event = deck[unknown.indexOf(s.floor) % deck.length];
        }
        holds[s.id] = h;
    }
    const start = ground.spots.find(s => s.kind === 'entrance');
    return {
        v: 2, id: String(id), missionId: mission.id, difficulty: hard.id, map: ground, at: start.id, from: '', seen: [start.id], known: [], done: {}, holds, party: people,
        loot: [], rounds: 0, par: 0, beaten: 0, boss: false, wins: 0, falls: 0, fightNo: 0, fighting: 0, over: '',
        ...(giants ? { giants } : {}), keeps: [], offer: null, deck: keepsakeDeck(people, rng), prizes: null, bonds: [],
    };
}

/** Whether a saved run is still whole, and one of this mission whose events are still there. */
export function runFits(mission, run) {
    const ids = new Set((run?.map?.spots || []).map(s => s.id));
    return Boolean(run && mission && run.v === 2 && run.missionId === mission.id && ids.has(run.at) && Array.isArray(run.map.lines) && Array.isArray(run.party) && run.party.length
        && Array.isArray(run.seen) && run.seen.every(id => ids.has(id)) && Array.isArray(run.loot) && Array.isArray(run.keeps) && run.deck && run.done
        && [...ids].every(id => run.holds?.[id] && (run.holds[id].event === undefined || mission.events[run.holds[id].event])));
}

export const spotOf = (mission, id) => mission.spots.find(s => s.id === id) || null;
export const standing = (run) => run.party.filter(p => p.health > 0);
/** What a place is: an unknown one is what it turned out to be. */
export const kindAt = (run, spot) => run.holds[spot.id]?.is || spot.kind;
/** Whether the party knows what an unknown place holds: it was there, or somebody scouted ahead. */
export function isKnown(run, spot) {
    if (spot.kind !== 'mystery' || run.seen.includes(spot.id) || (run.known || []).includes(spot.id)) return true;
    const far = boon(run, 'scout');
    return far > 0 && spot.floor <= run.map.spots.find(s => s.id === run.at).floor + far;
}
/** The unknown places somebody could scout from here: still ahead, and on the next SCOUT_FLOORS floors. */
export function unknownAhead(mission, run) {
    const floor = spotOf(mission, run.at).floor;
    const ahead = stillAhead(mission, run);
    return mission.spots.filter(s => ahead.has(s.id) && s.kind === 'mystery' && s.floor > floor && s.floor <= floor + SCOUT_FLOORS && !isKnown(run, s)).map(s => s.id);
}
const did = (run, id) => (run.done[id] ||= {});

/** Whether enemies stand at the spot the party is on. Nothing else can be done there until they are beaten. */
export const foesHere = (run) => (run.done[run.at]?.fight ? [] : run.holds[run.at]?.foes || []);

/** What can be done here now: 'offer' (keepsakes to choose from), 'fight', 'loot', 'event', 'bargain', 'revive', 'rest', 'leave'. */
export function thingsHere(mission, run) {
    if (run.over) return [];
    if (run.offer) return ['offer'];
    const spot = spotOf(mission, run.at);
    const kind = kindAt(run, spot);
    const done = run.done[run.at] || {};
    if (foesHere(run).length) return ['fight'];
    const out = [];
    if (kind === 'treasure' && !done.loot) out.push('loot');
    if (kind === 'event' && !done.event) out.push('event');
    if (kind === 'bargain' && !done.bargain && run.deck.risky.length) out.push('bargain');
    if (kind === 'rest' && (!done.revive || healerUp(run)) && standing(run).length < run.party.length) out.push('revive');
    if (kind === 'rest' && !done.rest) out.push('rest');
    return [...out, 'leave'];
}

export const waysUp = (mission, id) => mission.lines.filter(l => l[0] === id).map(l => l[1]);

/** Where the party may go: up along a line, once the enemies here are beaten. */
export const openWays = (mission, run) => (run.over || run.fighting || run.offer || foesHere(run).length ? [] : waysUp(mission, run.at));

/** Every place that can still be reached from where the party stands. */
export function stillAhead(mission, run) {
    const out = new Set([run.at]);
    for (const id of out) for (const to of waysUp(mission, id)) out.add(to);
    return out;
}

export function moveTo(mission, run, id) {
    if (!openWays(mission, run).includes(id)) return false;
    run.from = run.at;
    run.at = id;
    if (!run.seen.includes(id)) {
        run.seen.push(id);
        const spot = spotOf(mission, id);
        const foes = run.holds[id].foes;
        if (!['elite', 'boss'].includes(spot.kind)) foes.splice(Math.max(1, foes.length - boon(run, 'fewer')));
    }
    return true;
}

/**
 * How often a fight on the way should be won, by a party that is not hurt. A climb has five or more of them after each other,
 * so an ordinary one only wears the party down; what can end the climb is an elite or the boss (`want` of PARTY_SCALE).
 */
export const WAY_WANT = Object.freeze({ easy: 0.99, normal: 0.96, hard: 0.95 });
/** How far enemies on the way may be made weaker for it. */
export const WAY_EASE = 11;
/** A breath after every fight won: health back for whoever stands. */
export const BREATH = Object.freeze({ easy: 0.2, normal: 0.17, hard: 0.15 });

/** How hard the fight here is to be: what easeFor in combat-pace.js takes. */
export function fightTerms(mission, run) {
    const { kind } = spotOf(mission, run.at);
    const { woundsStay, ease, want } = scaleOf(run.party.length);
    const base = { woundsStay: Boolean(woundsStay), most: ease, want: want[run.difficulty] };
    if (kind === 'boss') return { ...base, ...BOSS_TOUGH[run.difficulty] };
    if (kind === 'elite') return { ...base, want: Math.min(0.95, base.want + 0.1), ...ELITE_TOUGH[run.difficulty] };
    return { ...base, most: WAY_EASE, want: WAY_WANT[run.difficulty] };
}

/** How many steps weaker the enemies here are for the keepsakes of the party, on top of what the party size asks. */
export function edgeHere(mission, run) {
    const big = ['elite', 'boss'].includes(spotOf(mission, run.at).kind);
    const hurt = standing(run).some(p => p.health < STAND_AT);
    return clamp(boon(run, 'foes') + (big ? boon(run, 'big') : 0) + (hurt ? boon(run, 'stand') : 0), -3, 6);
}

/** Takes a keepsake. What it does at once is done. */
function keep(run, id) {
    run.keeps.push({ id });
    const now = keepsakeOf(id).does.now || 0;
    if (now) for (const p of standing(run)) p.health = share(Math.max(0.05, p.health + now));
}

/** Takes one of the keepsakes on offer, or none of them (''). */
export function takeOffer(run, id = '') {
    if (run.over || !run.offer || (id && !run.offer.includes(id))) return false;
    putBack(run, run.offer.filter(x => x !== id));
    run.offer = null;
    if (id) keep(run, id);
    return true;
}

/** What is offered at a bargain: one with a catch. And taking it, or leaving it there. */
export const bargainHere = (run) => run.deck.risky[0] || '';
export function takeBargain(mission, run, yes) {
    if (!thingsHere(mission, run).includes('bargain')) return false;
    did(run, run.at).bargain = yes ? 'taken' : 'left';
    const id = run.deck.risky.shift();
    if (yes) keep(run, id);
    return true;
}

/** Begins the fight here. Returns its number, which its result must name: a result counts once. 0 when there is none. */
export function beginFight(run) {
    if (run.over || !foesHere(run).length) return 0;
    run.fightNo += 1;
    run.fighting = run.fightNo;
    return run.fightNo;
}

/** A fight that never ended (the browser was closed): it can be begun again, with the health from before it. */
export function dropFight(run) { run.fighting = 0; }

/**
 * Takes in how a fight went.
 * @param {{ no: number, won: boolean, rounds: number, par: number, people: Record<string, { health: number, resource?: number|null, dealt?: number }> }} result
 * @returns {{ ok: boolean, won?: boolean, fell?: string[], back?: string[], loot?: object[], keeps?: string[], retreat?: boolean }} back: who got up again; keeps: keepsakes found
 */
export function endFight(mission, run, result, { rng = Math.random } = {}) {
    if (!run.fighting || result.no !== run.fighting || run.over) return { ok: false };
    run.fighting = 0;
    run.rounds += Math.max(0, Number(result.rounds) || 0);
    run.par += Math.max(0, Number(result.par) || 0);
    const fell = [];
    for (const p of run.party) {
        const r = result.people?.[p.id];
        if (!r || p.health <= 0) continue;
        // Nobody gets more health out of a fight than they took in, unless they were healed there.
        p.health = share(r.health);
        if (p.resource !== null && r.resource !== null && r.resource !== undefined) p.resource = share(r.resource);
        p.dealt += Math.max(0, Number(r.dealt) || 0);
        if (p.health <= 0) fell.push(p.name);
    }
    const here = run.holds[run.at];
    // Somebody they grew close to at a camp gets back up, once for every time.
    const back = [];
    const first = fell.length ? run.party.find(p => p.name === fell[0]) : null;
    if (first && boon(run, 'rise') && useUp(run, 'rise')) { first.health = UP_AGAIN; back.push(first.name); }
    if (result.won || standing(run).length) for (const p of run.party) if (p.health <= 0 && p.bond > 0) { p.bond -= 1; p.health = UP_AGAIN; back.push(p.name); }
    run.falls += fell.filter(n => !back.includes(n)).length;
    if (result.won) {
        // They won and then nobody was left on their feet: the first of them struggles up.
        if (!standing(run).length) run.party[0].health = 0.05;
        mend(run, BREATH[run.difficulty]);
        did(run, run.at).fight = true;
        run.wins += 1;
        run.beaten += here.foes.length;
        const spot = spotOf(mission, run.at);
        const boss = spot.kind === 'boss';
        if (boss) run.boss = true;
        // A guarded chest keeps its loot until it is opened.
        const kind = kindAt(run, spot);
        const loot = kind === 'treasure' ? [] : takeLoot(run);
        if (rng() < boon(run, 'spoils')) { const more = rollLoot(mission, rng); addLoot(run, more); loot.push(...more); }
        mend(run, boon(run, 'heal') + (kind === 'elite' ? boon(run, 'feast') : 0));
        for (const p of standing(run)) if (p.resource !== null) p.resource = share(p.resource + boon(run, 'refill'));
        const keeps = kind === 'elite' ? drawKeepsakes(run, 1, RARE_ODDS.elite, rng) : [];
        for (const id of keeps) keep(run, id);
        return { ok: true, won: true, fell, back, loot, keeps, boss };
    }
    if (!standing(run).length) { run.over = 'fallen'; return { ok: true, won: false, fell, loot: [] }; }
    // Driven back a step: they can try again, or take another way.
    if (run.from) { run.at = run.from; run.from = ''; }
    return { ok: true, won: false, fell, back, loot: [], retreat: true };
}

function takeLoot(run) {
    const here = run.holds[run.at];
    const loot = here.loot;
    here.loot = [];
    addLoot(run, loot);
    return loot;
}

function addLoot(run, items) {
    for (const it of items) {
        const had = run.loot.find(x => x.name === it.name);
        if (had) had.qty += it.qty; else run.loot.push({ ...it });
    }
}

const hurtPeople = (run, by, only) => {
    if (boon(run, 'guard')) return;
    for (const p of only ? [only] : standing(run)) p.health = Math.max(0.05, p.health - by);   // a trap never fells anybody
};

/**
 * Opens the chest here: keepsakes to choose one from (takeOffer), and now and then a reward. A trap is sprung unless somebody
 * sees it: chance is that of the sharpest eyes.
 */
export function openChest(mission, run, { rng = Math.random, chance = 0.5 } = {}) {
    if (!thingsHere(mission, run).includes('loot')) return { ok: false };
    did(run, run.at).loot = true;
    const trap = Boolean(run.holds[run.at].trap);
    const spotted = trap && rng() < chance;
    if (trap && !spotted) hurtPeople(run, TRAP_HURT);
    const offer = drawKeepsakes(run, 3 + boon(run, 'sight'), RARE_ODDS.treasure, rng);
    if (offer.length) run.offer = offer;
    return { ok: true, trap, spotted, loot: takeLoot(run) };
}

/** What an opened chest says when no item flies out: the keepsakes in it are chosen on the next screen, so it is not empty then. */
export const chestWord = (run) => (!run.offer?.length ? 'Empty' : run.offer.length > 1 ? 'Choose one' : 'A keepsake');

/** The chance at an unknown place, with the luck the party found. */
export const eventChance = (run, chance) => clamp(chance + boon(run, 'luck'), 0.05, 0.95);

/** Tries one way through the event here. `chance` is that of whoever tries it (id `who`). */
export function tryEvent(mission, run, optionAt, { rng = Math.random, chance = 0.5, who = '' } = {}) {
    if (!thingsHere(mission, run).includes('event')) return { ok: false };
    const option = mission.events[run.holds[run.at].event]?.options[optionAt];
    if (!option) return { ok: false };
    const good = !option.test || rng() < eventChance(run, chance) || useUp(run, 'again');
    const out = good ? option.good : option.bad;
    Object.assign(did(run, run.at), { event: true, well: good });
    if (out.hurt) hurtPeople(run, out.hurt, run.party.find(p => p.id === who && p.health > 0));
    if (out.heal) for (const p of standing(run)) p.health = share(p.health + out.heal);
    let loot = [];
    let keeps = [];
    if (out.loot) {
        if (rng() < EVENT_KEEPSAKE) keeps = drawKeepsakes(run, 1, 0, rng);
        for (const id of keeps) keep(run, id);
        if (!keeps.length) { loot = rollLoot(mission, rng); addLoot(run, loot); }
    }
    if (out.fight) {
        run.holds[run.at].foes = rollFoes(mission, Math.max(1, run.giants ? Math.ceil(standing(run).length / 2) : standing(run).length - 1), rng);
        did(run, run.at).fight = false;
    }
    return { ok: true, good, text: out.text, loot, keeps, fight: Boolean(out.fight) };
}

/** What can be said to somebody by the fire. `say` is what the player says; `quiet` is told when nobody can answer. */
export const CAMP_TALK = Object.freeze([
    { id: 'holding', label: 'Ask how they are holding up', say: 'How are you holding up?', quiet: '{name} thinks about it for a while, and looks less tired for having been asked.' },
    { id: 'praise', label: 'Tell them they did well', say: 'You did well today. I mean it.', quiet: '{name} looks into the fire, and is not quite able to hide a smile.' },
    { id: 'past', label: 'Ask about their past', say: 'Tell me something about you I do not know yet.', quiet: '{name} tells a story from long ago. The fire burns low before it ends.' },
    { id: 'food', label: 'Share a meal', say: 'Here, eat something. Sit with me for a while.', quiet: 'You share what there is with {name}. It tastes better than it should.' },
]);

/** What a rest gives back to this party, as a share of full health. */
export const restHeal = (run) => Math.max(0.1, scaleOf(run.party.length).rest + boon(run, 'camp'));

const mend = (run, by) => { for (const p of standing(run)) p.health = share(p.health + by); };

/** The best healer who is still standing (combat-healers.js), or null. */
export const healerUp = (run) => standing(run).filter(p => p.heals > 0).sort((a, b) => b.heals - a.heals)[0] || null;

/** How much health somebody gets up with at a camp: more in the hands of a strong healer. */
export const upWith = (run) => (healerUp(run)?.heals > 1 ? UP_HEALED : UP_AGAIN);

/** Every camp can get one of the fallen back on their feet, on top of what else it is used for. With a healer standing, all of them. */
export function revive(mission, run, who) {
    const p = run.party.find(x => x.id === who && x.health <= 0);
    if (!p || !thingsHere(mission, run).includes('revive')) return false;
    const health = upWith(run);
    did(run, run.at).revive = p.id;
    p.health = health;
    return true;
}

/**
 * A camp is good for one of three things:
 *   rest    health back for everybody standing, and all of what they fight with (mana, gas)
 *   bond    time with somebody (`who`): a little health for everybody, and that one gets back up once when they fall;
 *           with a Shared Flask it is a full rest too
 *   scout   a little health, and a look at what the unknown places of the next floors hold
 */
export function camp(mission, run, what = 'rest', who = '') {
    if (!thingsHere(mission, run).includes('rest')) return { ok: false };
    const friend = run.party.find(p => p.id === who && p.id !== 'player' && p.health > 0);
    if (what === 'bond' && !friend) return { ok: false };
    did(run, run.at).rest = what;
    let found = 0;
    const flask = boon(run, 'flask') > 0;
    if (what === 'bond') { friend.bond = (friend.bond || 0) + 1; run.bonds.push(friend.name); if (!flask) mend(run, BOND_HEAL); } else if (what === 'scout') {
        mend(run, BOND_HEAL);
        const seen = unknownAhead(mission, run);
        run.known = [...(run.known || []), ...seen];
        found = seen.length;
    }
    if (what === 'rest' || (what === 'bond' && flask)) {
        mend(run, restHeal(run));
        for (const p of run.party) if (p.resource !== null) p.resource = 1;
    }
    return { ok: true, friend: friend?.name || '', found };
}

/** Leaves, with what was found: from anywhere no enemies stand. The mission is done once the boss is beaten. */
export function leave(mission, run) {
    if (!thingsHere(mission, run).includes('leave')) return false;
    run.over = run.boss ? 'won' : 'left';
    return true;
}

/** Gives up in the middle: the mission is lost, and so is what was found. */
export function giveUp(run) {
    if (run.over || run.fighting) return false;
    run.over = 'fallen';
    return true;
}

/** Whether it ended because they gave up, with somebody still on their feet, and not because everybody fell. */
export const gaveUp = (run) => run.over === 'fallen' && standing(run).length > 0;

/** Events that went well, of all that were met: the bonus goal. */
export function goalCount(mission, run) {
    const all = run.seen.filter(id => run.holds[id].event !== undefined);
    return { did: all.filter(id => run.done[id]?.well).length, of: all.length };
}

/** What was dared on the way: chests opened, unknown places, elites beaten, time spent together. */
export function ventures(mission, run) {
    return run.seen.reduce((n, id) => {
        const d = run.done[id] || {};
        const spot = spotOf(mission, id);
        if (run.holds[id].event !== undefined) return n + (d.event ? (d.well ? 1 : 0.5) : 0);
        return n + (d.loot || (spot.kind === 'elite' || spot.kind === 'mystery') && d.fight || d.bargain === 'taken' || d.rest === 'bond' ? 1 : 0);
    }, 0);
}

/** @returns {{ score: number, grade: string, parts: { id: string, points: number, of: number }[] }} */
export function rateRun(mission, run) {
    const of = { ...RATING_PARTS, ...mission.rating };
    // Alone, being on your feet is no feat of its own: those points are for the health left.
    if (run.party.length === 1) { of.health += of.standing; of.standing = 0; }
    const total = Object.values(of).reduce((a, b) => a + b, 0) || 1;
    const people = run.party.length;
    // Nothing done is worth nothing: health and speed count only once somebody was fought.
    const fought = run.wins > 0;
    const shares = {
        finished: run.boss ? 1 : 0,
        standing: fought ? share(1 - (run.falls || 0) / (people * 1.5)) : 0,
        health: fought ? share(run.party.reduce((n, p) => n + p.health, 0) / people / 0.75) : 0,
        speed: fought && run.par > 0 ? share(2 - run.rounds / run.par) : 0,
        explored: share(ventures(mission, run) / difficultyOf(run.difficulty).ventures),
    };
    const parts = Object.keys(RATING_PARTS).filter(id => of[id] > 0).map(id => ({ id, of: of[id], points: Math.round(shares[id] * of[id]) }));
    const score = Math.round((Object.keys(RATING_PARTS).reduce((n, id) => n + shares[id] * of[id], 0) / total) * 100);
    return { score, grade: RATING_STEPS.find(([, from]) => score >= from)[0], parts };
}

export const betterGrade = (a, b) => {
    const at = (g) => { const i = RATING_STEPS.findIndex(([x]) => x === g); return i < 0 ? 99 : i; };
    return at(a) <= at(b) ? a : b;
};

/** How many of the choices after the boss are from the better rewards, by rating. */
const BETTER = Object.freeze({ S: 3, A: 2, B: 1, C: 0, D: 0 });

/**
 * The rewards to choose from after the boss, rolled once and kept in the run: { items, take }. Null when there are none.
 * The better the rating, the more of them are rare ones; an ordinary one comes by two.
 */
export function prizesOf(mission, run, { rng = Math.random } = {}) {
    if (run.over !== 'won') return null;
    if (run.prizes) return run.prizes;
    const count = 3 + boon(run, 'choices');
    const items = [];
    const draw = (table, times) => {
        const left = table.filter(x => !items.some(i => i.name === x.item));
        const it = pickWeighted(left, rng);
        if (it) items.push({ name: it.item, qty: it.min * times, kind: it.kind, note: it.note });
        return Boolean(it);
    };
    for (let i = 0; i < BETTER[rateRun(mission, run).grade]; i++) draw(mission.rare, 1);
    while (items.length < count && draw(mission.loot, 2));
    while (items.length < count && draw(mission.rare, 1));
    run.prizes = { items, take: Math.min(items.length, 1 + boon(run, 'prizes')), taken: [] };
    return run.prizes;
}

/** Who was still down when it ended. They recover, unless the player says they died (run.dead, ids). */
export const fallenOf = (run) => run.party.filter(p => p.health <= 0);

/** The words for that in the story: who died, and who will recover. `names` puts names in a row. */
export function fallenStory(fallen, dead, names) {
    const died = fallen.filter(p => dead.includes(p.id)).map(p => p.name);
    const hurt = fallen.filter(p => !dead.includes(p.id)).map(p => p.name);
    return [
        died.length ? `${names(died)} fell there and died. ${died.length > 1 ? 'Their deaths are' : 'This death is'} real and final, and the others know it.` : '',
        hurt.length ? `${names(hurt)} fell on the way and had to be carried out, but will recover.` : '',
    ].filter(Boolean);
}

/** Takes one of them, by its place in the list. */
export function takePrize(run, at) {
    const p = run.prizes;
    if (!p?.items[at] || p.taken.includes(at) || p.taken.length >= p.take) return false;
    p.taken.push(at);
    addLoot(run, [p.items[at]]);
    return true;
}

/**
 * What a finished run hands out: everything found and chosen, except after a defeat. Keepsakes stay behind.
 * @returns {{ grade: string, score: number, parts: object[], loot: object[], xp: number, best: string }}
 */
export function settleRun(mission, run, { xpPerFoe = 10 } = {}) {
    const rated = rateRun(mission, run);
    const loot = run.over === 'fallen' ? [] : run.loot;
    const best = run.party.reduce((a, b) => (b.dealt > (a?.dealt || 0) ? b : a), null);
    return { ...rated, loot, xp: Math.round(run.beaten * xpPerFoe * difficultyOf(run.difficulty).xp * (1 + boon(run, 'xp')) * (rated.score / 100)), best: best?.name || '' };
}

/* ------------------------------------------------------------------ tests of a stat */

/** What each kind of test asks for, in every world's own stats: the first a world has is used. */
export const TESTS = Object.freeze({
    force: ['str', 'strength', 'offense', 'attack'],
    quick: ['spd', 'speed', 'mobility', 'agility', 'dex'],
    wits: ['int', 'intellect', 'intelligence', 'wis', 'dex', 'mag'],
    charm: ['cha', 'charm', 'charisma', 'lck', 'intellect'],
    tough: ['con', 'def', 'endurance', 'defense', 'hp'],
});

/** The stat a test asks for in this world, or null: then it is even odds. */
export function testStat(type, test) {
    for (const id of TESTS[test] || []) {
        const s = (type?.stats || []).find(x => String(x.id).toLowerCase() === id);
        if (s) return s;
    }
    return null;
}

/** The chance of somebody with `mine` in a stat, against `bar`, what the enemies of the mission have of it. */
export function testChance(mine, bar) {
    const [a, b] = [Number(mine), Number(bar)];
    if (!Number.isFinite(a) || !Number.isFinite(b) || Math.max(a, b) <= 0) return 0.5;
    return clamp(0.55 + 0.6 * ((a - b) / Math.max(a, b)), 0.15, 0.9);
}
