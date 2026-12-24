import { BOSS_TOUGH, DIFFICULTIES, ELITE_TOUGH, RATING_STEPS, difficultyOf, pickWeighted, scaleOf } from './mission-core.js';

/**
 * Drawn missions (fork): the quick way to play a mission. No climb: the squad, its commander, vanguard and healer, the mission and how hard it is
 * are drawn, one thing happens on the way, and it comes down to one fight in the Combat window. Everybody gets a rank.
 *
 * It can be settled with dice instead: a few rounds with one d20 for everybody. One roll: d20 + tier + difficulty. A natural 20 is a critical hit; 5 or less misses, 6 to 14 hits, 15 and up hits hard.
 * Pure: every roll comes from the rng that is handed in.
 */

export const TIERS = Object.freeze([
    { id: 'S', bonus: 4, from: 10 }, { id: 'A', bonus: 2, from: 4 }, { id: 'B', bonus: 1, from: -3 }, { id: 'C', bonus: 0, from: -10 }, { id: 'D', bonus: -1, from: -Infinity },
]);
export const HEARTS = 3;
export const SQUAD = 4;
/** Nobody holds out for ever: after this many rounds the squad pulls back. */
export const ROUNDS_MAX = 10;
/** roll: added to the squad's dice; foes: how many wait; foe: added to theirs; more: a new enemy every so many rounds. */
export const DRAW_RULES = Object.freeze({
    easy: { roll: 1, foes: 4, foe: -1, more: 0, boss: false },
    normal: { roll: 0, foes: 5, foe: 1, more: 0, boss: false },
    hard: { roll: -1, foes: 4, foe: 1, more: 5, boss: true },
});

export const ACTIONS = Object.freeze([
    { id: 'strike', label: 'Strike', icon: 'fa-khanda', about: 'A plain attack.' },
    { id: 'allout', label: 'All out', icon: 'fa-burst', about: 'Harder to land (-3), hits for one more, and you are easier to hit.' },
    { id: 'guard', label: 'Guard', icon: 'fa-shield-halved', about: 'Enemies have a hard time hitting anybody this round.' },
    { id: 'help', label: 'Help', icon: 'fa-hand-holding-medical', about: 'Tend to whoever is worst off.' },
]);

/** What somebody is there for. Only whoever can really heal is the healer, so a squad may have none. */
export const ROLES = Object.freeze({
    commander: { label: 'Commander', icon: 'fa-flag', dice: 'Everybody else rolls 1 higher while they stand.', fight: '' },
    vanguard: { label: 'Vanguard', icon: 'fa-shield-halved', dice: 'Enemies go for them first, and find them harder to hurt.', fight: 'Goes in with their guard up: the first blow against them is halved.' },
    healer: { label: 'Healer', icon: 'fa-staff-snake', dice: 'Their help never fails, and once they get somebody who fell back up.', fight: 'Can mend the others in the middle of the fight.' },
});

/** Hands out the roles: the first one drawn commands (alone, you do), the best healer heals, and whoever takes a blow best goes in front. */
export function giveRoles(squad) {
    const mates = squad.slice(1);
    // The only healer of a larger squad is needed elsewhere.
    const healers = squad.filter(p => p.heals > 0);
    const lead = (squad.length > 2 && healers.length === 1 && mates.find(p => p !== healers[0])) || mates[0] || squad[0];
    for (const p of squad) p.role = '';
    lead.role = 'commander';
    const healer = healers.filter(p => !p.role).sort((a, b) => b.heals - a.heals)[0];
    if (healer) healer.role = 'healer';
    const front = squad.filter(p => !p.role).sort((a, b) => b.sturdy - a.sturdy)[0];
    if (front) front.role = 'vanguard';
    for (const p of squad) p.commander = p.role === 'commander';
}

const d = (n, rng) => 1 + Math.floor(rng() * n);
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Somebody's tier: their level against the usual one of the squad. Without a level it is drawn. */
export function tierFor(level, missionLevel, rng = Math.random) {
    if (!(level > 0)) return pick(['B', 'C', 'C', 'D'], rng);
    return TIERS.find(t => level - missionLevel >= t.from).id;
}
const bonusOf = (tier) => TIERS.find(t => t.id === tier)?.bonus || 0;

/** What a roll comes to: { nat, total, kind: 'miss' | 'hit' | 'strong' | 'critical', hits }. */
export function readRoll(nat, modifier = 0) {
    const total = nat + modifier;
    const kind = nat === 20 ? 'critical' : total <= 5 ? 'miss' : total <= 14 ? 'hit' : 'strong';
    return { nat, total, kind, hits: { miss: 0, hit: 1, strong: 2, critical: 3 }[kind] };
}

/**
 * Draws a mission.
 * @param {{ missions: object[], people: { id, name, level, heals, sturdy }[], player: { name, level, heals, sturdy }, nameOf: (classId: string) => string }} from
 */
export function drawMission({ missions, people, player, nameOf }, { rng = Math.random, id = '' } = {}) {
    const mission = pick(missions, rng);
    const difficulty = pick(DIFFICULTIES, rng).id;
    const rules = DRAW_RULES[difficulty];
    const left = [...people];
    const mates = [];
    while (mates.length < SQUAD - 1 && left.length) mates.push(left.splice(Math.floor(rng() * left.length), 1)[0]);
    // The tiers go by the squad itself: whoever is above the others leads the way, whatever level the mission was written for.
    const levels = [player, ...mates].map(p => Number(p.level) || 0).filter(n => n > 0).sort((a, b) => a - b);
    const usual = levels.length ? levels[levels.length >> 1] : mission.level;
    const seat = (p, playerSeat) => ({ id: playerSeat ? 'player' : String(p.id), name: String(p.name), tier: tierFor(p.level, usual, rng), hearts: HEARTS, hits: 0, beaten: 0, helped: 0, crits: 0, commander: false, role: '', heals: Number(p.heals) || 0, sturdy: Number(p.sturdy) || 0 });
    const squad = [seat(player, true), ...mates.map(p => seat(p, false))];
    // One S on a side: the strongest keeps it.
    squad.filter(p => p.tier === 'S').slice(1).forEach((p) => { p.tier = 'A'; });
    giveRoles(squad);
    const run = { id: String(id), missionId: mission.id, difficulty, round: 0, squad, foes: [], bench: left.map(p => ({ name: String(p.name) })), made: 0, beaten: 0, over: '', twists: [], loot: 0, shift: 0, inspired: '', raised: '' };
    // A small squad meets fewer of them.
    const count = Math.max(1, Math.round(rules.foes * squad.length / SQUAD) - (squad.length === 1 && rules.boss ? 1 : 0));
    for (let i = 0; i < count; i++) addFoe(run, mission, nameOf, rng);
    if (rules.boss) addFoe(run, mission, nameOf, rng, true);
    return { mission, run };
}

function addFoe(run, mission, nameOf, rng, boss = false) {
    const classId = boss ? mission.boss.id : pickWeighted(mission.enemies, rng).id;
    const plain = nameOf(classId) || 'Enemy';
    const same = run.foes.filter(f => f.classId === classId).length;
    // A boss is as tough as the squad is large.
    const most = boss ? 2 + run.squad.length * 2 : 3;
    const foe = { id: `f${++run.made}`, classId, name: same ? `${plain} ${same + 1}` : plain, hearts: most, most, boss };
    run.foes.push(foe);
    return foe;
}

export const upSquad = (run) => run.squad.filter(p => p.hearts > 0);
export const upFoes = (run) => run.foes.filter(f => f.hearts > 0);

/** What a twist does. Each gives its line; `twice` is the elite twist, which does it double. */
const TWISTS = {
    friend(run, ctx) {
        if (!run.bench.length) return TWISTS.object(run, ctx);
        const { name } = run.bench.splice(Math.floor(ctx.rng() * run.bench.length), 1)[0];
        const foe = pick(upFoes(run), ctx.rng);
        const hit = ctx.twice ? 3 : 2;
        foe.hearts = Math.max(0, foe.hearts - hit);
        if (!foe.hearts) run.beaten++;
        run.friends = [...(run.friends || []), name];
        return `${name} comes out of nowhere and strikes ${foe.name}${foe.hearts ? '' : ' down'}, then holds the way back open.`;
    },
    foe(run, ctx) {
        const came = Array.from({ length: ctx.twice ? 2 : 1 }, () => addFoe(run, ctx.mission, ctx.nameOf, ctx.rng).name);
        return `More of them: ${came.join(' and ')} join${came.length > 1 ? '' : 's'} the fight.`;
    },
    ground(run, ctx) {
        const good = ctx.rng() < 0.5;
        run.shift = (good ? 1 : -1) * (ctx.twice ? 4 : 2);
        return good ? 'The ground shifts, and it is the enemy who loses their footing.' : 'The ground shifts underfoot. Everything is harder this round.';
    },
    personal(run, ctx) {
        const p = pick(upSquad(run), ctx.rng);
        run.inspired = p.id;
        if (ctx.twice) p.hearts = HEARTS;
        return `Something comes back to ${p.name}: a voice, a promise. ${ctx.twice ? 'The pain is gone, and the' : 'The'} next move will not miss.`;
    },
    object(run, ctx) {
        run.loot += ctx.twice ? 2 : 1;
        return `Something half buried catches the light. ${ctx.twice ? 'There are two of them. They go' : 'It goes'} into the bag, to be looked at later.`;
    },
};
export const TWIST_LABELS = Object.freeze({ friend: 'A friend arrives', foe: 'Reinforcements', ground: 'The ground shifts', personal: 'A memory', object: 'A strange object' });

/**
 * One round: a twist perhaps, the squad in a hidden order, then the enemies.
 * @param {string} action what the player does (ACTIONS); the others choose for themselves
 * @returns {{ kind: string, text: string, roll?: object }[]} what happened, line by line
 */
export function playRound(mission, run, action, { rng = Math.random, nameOf = () => '' } = {}) {
    if (run.over) return [];
    const rules = DRAW_RULES[run.difficulty];
    const lines = [];
    run.round++;
    run.shift = 0;
    const twist = d(10, rng);
    if (twist >= 7) {
        const kind = pick(Object.keys(TWISTS), rng);
        const text = TWISTS[kind](run, { mission, nameOf, rng, twice: twist === 10 });
        run.twists.push(kind);
        lines.push({ kind: 'twist', title: `${twist === 10 ? 'Elite twist' : 'Twist'}: ${TWIST_LABELS[kind]}`, text });
    }
    if (rules.more && run.squad.length > 2 && run.round > 1 && run.round % rules.more === 0 && upFoes(run).length < 6) lines.push({ kind: 'twist', title: 'Reinforcements', text: `${addFoe(run, mission, nameOf, rng).name} has heard the noise.` });

    const led = run.squad.some(p => p.commander && p.hearts > 0);
    let guard = 0;
    let open = '';
    const order = upSquad(run).map(p => [rng(), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
    for (const p of order) {
        const foes = upFoes(run);
        const worst = upSquad(run).filter(x => x.hearts < HEARTS).sort((a, b) => a.hearts - b.hearts)[0];
        const heals = p.role === 'healer';
        // Once a mission, a healer gets somebody who fell back up.
        const fell = heals && !run.raised ? run.squad.find(x => x.hearts <= 0) : null;
        let act = p.id === 'player' ? action : fell || (heals && worst) ? (rng() < 0.6 ? 'help' : 'strike') : worst?.hearts === 1 && rng() < 0.4 ? 'help' : rng() < 0.12 ? 'guard' : 'strike';
        if (act === 'help' && !worst && !fell) act = 'guard';
        if (!foes.length && act !== 'help') continue;
        const sure = run.inspired === p.id;
        if (sure) run.inspired = '';
        const nat = sure ? Math.max(15, d(20, rng)) : d(20, rng);
        // A commander on their feet steadies everybody else.
        const roll = readRoll(nat, bonusOf(p.tier) + rules.roll + run.shift + (led && !p.commander ? 1 : 0) - (act === 'allout' ? 3 : 0));
        if (roll.kind === 'critical') p.crits++;
        if (act === 'help') {
            if (fell) {
                fell.hearts = 1;
                run.raised = fell.id;
                p.helped += 2;
                lines.push({ kind: 'squad', text: `${p.name} kneels beside ${fell.name} and does not give up. ${fell.name} gets back up.`, roll });
                continue;
            }
            // Whoever knows how to heal does not fail at it.
            if (heals && !roll.hits) Object.assign(roll, { kind: 'hit', hits: 1 });
            if (!roll.hits) { lines.push({ kind: 'squad', text: `${p.name} reaches for ${worst === p ? 'a bandage' : worst.name}, but there is no time.`, roll }); continue; }
            const who = roll.kind === 'critical' ? upSquad(run) : [worst];
            for (const x of who) x.hearts = Math.min(HEARTS, x.hearts + (roll.kind === 'hit' ? 1 : 2));
            p.helped++;
            lines.push({ kind: 'squad', text: roll.kind === 'critical' ? `${p.name} gets everybody back on their feet.` : worst === p ? `${p.name} binds the wound and stands up straighter.` : `${p.name} pulls ${worst.name} back and binds the wound.`, roll });
            continue;
        }
        if (act === 'guard') {
            const held = [2, 4, 6, 8][roll.hits];
            guard = Math.max(guard, held);
            if (roll.hits) p.helped += 0.5;
            lines.push({ kind: 'squad', text: roll.hits ? `${p.name} takes the front and covers the others.` : `${p.name} tries to cover the others, but leaves gaps.`, roll });
            continue;
        }
        if (act === 'allout') open = p.id;
        const foe = foes.find(f => f.hearts < f.most) || pick(foes, rng);
        const hits = roll.hits && roll.hits + (act === 'allout' ? 1 : 0);
        foe.hearts = Math.max(0, foe.hearts - hits);
        p.hits += hits;
        if (hits && !foe.hearts) { p.beaten++; run.beaten++; }
        const how = { miss: [`${p.name} goes for ${foe.name} and misses.`, `${foe.name} slips away from ${p.name}.`], hit: [`${p.name} hits ${foe.name}.`, `${p.name} catches ${foe.name} from the side.`], strong: [`${p.name} lands a heavy blow on ${foe.name}.`, `${p.name} breaks through ${foe.name}'s guard.`], critical: [`${p.name} finds the one opening that matters in ${foe.name}.`] }[roll.kind];
        lines.push({ kind: 'squad', text: `${pick(how, rng)}${hits && !foe.hearts ? ` ${foe.name} is down.` : ''}`, roll });
    }

    // Alone there is nobody to share the blows with, so fewer of them land.
    for (const f of upFoes(run)) {
        const up = upSquad(run);
        if (!up.length) break;
        const front = up.find(p => p.role === 'vanguard');
        const target = (open && rng() < 0.5 && up.find(p => p.id === open)) || (front && rng() < 0.4 && front) || pick(up, rng);
        const nat = d(20, rng);
        const total = nat + rules.foe - (run.squad.length === 1 ? 3 : 0) + (f.boss ? 2 : 0) - run.shift - guard - bonusOf(target.tier) + (target.id === open ? 3 : 0) - (target === front ? 2 : 0);
        const hurt = nat === 20 ? 2 : total >= 13 ? 1 : 0;
        target.hearts = Math.max(0, target.hearts - hurt);
        if (hurt) lines.push({ kind: 'foe', text: `${f.name} ${hurt > 1 ? 'tears into' : 'gets through to'} ${target.name}.${target.hearts ? '' : ` ${target.name} is out of the fight.`}`, roll: { nat, total } });
        else lines.push({ kind: 'foe', text: `${f.name} comes at ${target.name}, and gets nothing.`, roll: { nat, total } });
    }

    if (!upSquad(run).length) run.over = 'fallen';
    else if (!upFoes(run).length) run.over = 'won';
    else if (run.round >= ROUNDS_MAX) run.over = 'left';
    return lines;
}

/* ------------------------------------------------------------------ the one fight, on the battlefield */

/** Who waits on the battlefield: fewer than with dice, by the size of the squad. giants: enemies only a weak spot ends. The boss is always there. */
export function battleFoes(run, giants = false) {
    const boss = run.foes.filter(f => f.boss);
    const { foes, guards } = scaleOf(run.squad.length);
    const most = giants ? Math.max(1, Math.floor(run.squad.length / 2)) : 4;
    const room = Math.max(boss.length ? 0 : 1, Math.min(boss.length ? guards : foes, most - boss.length));
    return [...run.foes.filter(f => !f.boss).slice(0, room), ...boss];
}

/** How the enemies are measured against the squad (easeFor in combat-pace.js): everybody comes fresh to the only fight there is. */
export function battleTerms(run) {
    const { woundsStay, ease, want } = scaleOf(run.squad.length);
    const base = { woundsStay: Boolean(woundsStay), most: ease, want: want[run.difficulty] };
    return run.foes.some(f => f.boss) ? { ...base, ...BOSS_TOUGH[run.difficulty] } : { ...base, ...ELITE_TOUGH[run.difficulty] };
}

/** How often something happens on the way. */
export const WAY_TWIST = 0.7;
/**
 * What happens on the way to the fight, or null: { kind, title, text }. It changes who waits there, or `run.edge`: how many steps weaker they are.
 */
export function twistOnTheWay(mission, run, { rng = Math.random, nameOf = () => '', giants = false } = {}) {
    run.edge = 0;
    if (rng() >= WAY_TWIST) return null;
    let kind = pick(Object.keys(TWISTS), rng);
    if (kind === 'friend' && !run.bench.length) kind = 'object';
    if (kind === 'foe' && (giants || run.foes.length > run.squad.length)) kind = 'ground';
    let text = '';
    if (kind === 'friend') {
        const { name } = run.bench.splice(Math.floor(rng() * run.bench.length), 1)[0];
        run.friends = [name];
        run.edge = 2;
        text = `${name} was here first and has already worn them down.`;
    } else if (kind === 'foe') text = `Somebody has warned them: ${addFoe(run, mission, nameOf, rng).name} has joined them.`;
    else if (kind === 'ground') {
        const good = rng() < 0.5;
        run.edge = good ? 1 : -1;
        text = good ? 'You come at them from the side they do not watch.' : 'They have the better ground, and know it.';
    } else if (kind === 'personal') {
        run.edge = 1;
        text = `Something comes back to ${pick(run.squad, rng).name}: a voice, a promise. It steadies everybody.`;
    } else {
        run.loot += 1;
        text = 'Something half buried catches the light. It goes into the bag, to be looked at later.';
    }
    run.twists.push(kind);
    return { kind, title: TWIST_LABELS[kind], text };
}

/** Takes in how the fight went, as the Combat window tells it, so it can be settled like one with dice. */
export function takeBattle(run, result) {
    if (run.over) return false;
    const share = (n) => clamp(Number(n) || 0, 0, 1);
    for (const p of run.squad) {
        const r = result.people?.[p.id];
        if (!r) continue;
        p.hearts = share(r.health) > 0 ? Math.max(1, Math.round(share(r.health) * HEARTS)) : 0;
        p.dealt = Math.max(0, Number(r.dealt) || 0);
        p.hits = p.dealt * 3;
    }
    const all = run.squad.reduce((n, p) => n + (p.dealt || 0), 0);
    for (const p of run.squad) p.share = all > 0 ? Math.round((p.dealt || 0) / all * 100) : 0;
    run.fought = true;
    run.beaten = result.won ? run.foes.length : Math.min(run.foes.length, Math.floor(all));
    // Quicker than it was measured to take is as good as a few rounds with dice.
    run.round = clamp(Math.round((Number(result.rounds) || 1) / Math.max(1, Number(result.par) || 1) * 5), 1, ROUNDS_MAX);
    run.over = result.won ? 'won' : upSquad(run).length ? 'left' : 'fallen';
    return true;
}

export const fallBack = (run) => { if (!run.over) run.over = 'left'; };

const gradeOf = (score) => RATING_STEPS.find(([, from]) => score >= from)[0];
export const injuryOf = (p) => ['Out of the fight', 'Badly hurt', 'Hurt', 'Unhurt'][clamp(p.hearts, 0, HEARTS)];

/** Everybody's rank and the squad's. xp and finds are smaller than a dungeon's: it is the short way. */
export function settleDraw(run) {
    const won = run.over === 'won';
    const fair = Math.max(1, run.squad.reduce((n, p) => n + p.hits + p.helped * 2, 0) / run.squad.length);
    const people = run.squad.map((p) => {
        const did = clamp((p.hits + p.helped * 2) / fair, 0, 1.5);
        const score = Math.round(clamp((won ? 40 : run.over === 'left' ? 15 : 0) + did * 22 + (p.hearts / HEARTS) * 24 + Math.min(10, p.crits * 5 + p.helped * 2), 0, 100));
        return { ...p, score, grade: gradeOf(score), stars: clamp(Math.round(score / 20), 1, 5), injury: injuryOf(p) };
    });
    const whole = run.squad.reduce((n, p) => n + p.hearts, 0) / (run.squad.length * HEARTS);
    const score = Math.round((won ? 45 : run.over === 'left' ? 15 : 0) + whole * whole * 35 + (won ? clamp((ROUNDS_MAX - run.round) / (ROUNDS_MAX - 3), 0, 1) * 20 : 0));
    const best = [...people].sort((a, b) => b.score - a.score)[0];
    return {
        people, score, grade: gradeOf(score), best: best.name,
        xp: Math.round(run.beaten * 5 * difficultyOf(run.difficulty).xp * (won ? 1 : 0.5)),
        finds: run.over === 'fallen' ? 0 : run.loot + (won ? 1 : 0),
    };
}
