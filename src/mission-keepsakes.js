/**
 * Keepsakes (fork): things found on a mission that help for as long as it lasts. They work by themselves, are never in
 * the inventory, and are gone when the mission is over. They belong to no world in particular, so they fit all of them.
 *
 * What one does is in `does`, and what several do adds up (boon):
 *   heal     health back for everybody standing after a fight won, as a share of full
 *   refill   the same for what they fight with (mana, gas)
 *   feast    health back after an elite
 *   luck     added to the chance of every choice at an unknown place
 *   scout    how many floors ahead unknown places are seen through
 *   camp     more (or less) health back at a camp
 *   flask    time with somebody at a camp is a full rest as well
 *   guard    traps and mishaps hurt nobody
 *   foes     how many steps weaker every enemy is (easedFoe in combat-pace.js); below 0, stronger
 *   big      the same for elites and the boss
 *   stand    the same while somebody has less than STAND_AT health left
 *   fewer    enemies less where two or more wait, elites and the boss aside
 *   spoils   the chance of one more reward after a fight
 *   xp       more experience, as a share
 *   sight    more to choose from at a treasure
 *   choices  more to choose from after the boss
 *   prizes   more to take after the boss
 *   now      health at once, when it is taken: below 0 it hurts
 *   rise     the first to fall gets back up, once
 *   again    the first choice that goes wrong goes right instead, once
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const k = (id, name, icon, text, does, needs = '') => ({ id, name, icon, text, does, needs });

export const KEEPSAKES = Object.freeze([
    ...[
        k('warm-bandages', 'Warm Bandages', 'fa-bandage', 'Everybody gets 8% health back after each fight you win.', { heal: 0.08 }),
        k('lucky-coin', 'Lucky Coin', 'fa-coins', 'Choices at ? places go well more often.', { luck: 0.15 }),
        k('worn-map', 'Worn Map', 'fa-map', 'Shows what the ? places on the next 3 floors hold.', { scout: 3 }),
        k('travel-rations', 'Travel Rations', 'fa-drumstick-bite', 'A rest at a camp gives back 20% more health.', { camp: 0.2 }),
        k('thick-cloak', 'Thick Cloak', 'fa-vest', 'Traps and mishaps no longer hurt anybody.', { guard: 1 }),
        k('whetstone', 'Whetstone', 'fa-gem', 'Every enemy is a little easier to beat.', { foes: 1 }),
        k('calming-charm', 'Calming Charm', 'fa-spa', 'Everybody gets 25% of what they fight with back after each fight you win.', { refill: 0.25 }, 'resource'),
        k('scavengers-bag', 'Scavenger\'s Bag', 'fa-sack-dollar', 'After a fight there is sometimes one more reward to bring home.', { spoils: 0.35 }),
        k('hot-meal', 'Hot Meal', 'fa-bowl-food', 'Everybody gets 30% health back at once.', { now: 0.3 }),
        k('field-journal', 'Field Journal', 'fa-book', 'The mission teaches 25% more experience.', { xp: 0.25 }),
        k('knotted-string', 'Knotted String', 'fa-ribbon', 'The first choice that goes wrong goes right instead. Works once.', { again: 1 }),
        k('old-lantern', 'Old Lantern', 'fa-lightbulb', 'One more keepsake to choose from at every treasure.', { sight: 1 }),
    ].map(x => ({ ...x, tier: 'common' })),
    ...[
        k('second-wind', 'Second Wind', 'fa-wind', 'The first of you to fall gets back up. Works once.', { rise: 1 }),
        k('hunters-mark', 'Hunter\'s Mark', 'fa-crosshairs', 'Elites and the boss are much easier to beat.', { big: 2 }),
        k('shared-flask', 'Shared Flask', 'fa-flask', 'Time with somebody at a camp is a full rest for everybody as well.', { flask: 1 }, 'mates'),
        k('smoke-pellets', 'Smoke Pellets', 'fa-smog', 'One enemy less wherever two or more wait. Not for elites or the boss.', { fewer: 1 }, 'mates'),
        k('battle-drum', 'Battle Drum', 'fa-drum', 'Every enemy is easier to beat.', { foes: 2 }),
        k('victors-cup', 'Victor\'s Cup', 'fa-trophy', 'Everybody gets 40% health back after beating an elite, and 4% after any other fight.', { feast: 0.4, heal: 0.04 }),
        k('bright-ribbon', 'Bright Ribbon', 'fa-award', 'Two more rewards to choose from after the boss.', { choices: 2 }),
        k('last-stand', 'Last Stand', 'fa-shield-halved', 'While somebody has less than half their health, every enemy is much easier to beat.', { stand: 3 }),
    ].map(x => ({ ...x, tier: 'rare' })),
    ...[
        k('cracked-mask', 'Cracked Mask', 'fa-masks-theater', 'Every enemy is much easier to beat, but a rest at a camp gives back 20% less health.', { foes: 3, camp: -0.2 }),
        k('heavy-crown', 'Heavy Crown', 'fa-crown', 'Take one more reward after the boss, but every enemy is a little stronger.', { prizes: 1, foes: -1 }),
        k('red-thread', 'Red Thread', 'fa-heart-crack', 'Every enemy is easier to beat, but everybody loses 25% health at once.', { foes: 2, now: -0.25 }),
        k('greedy-purse', 'Greedy Purse', 'fa-wallet', 'Most fights leave one more reward, but choices at ? places go wrong more often.', { spoils: 0.7, luck: -0.15 }),
        k('sleepless-bell', 'Sleepless Bell', 'fa-bell', 'Shows what every ? place holds, and everybody gets 6% health back after each fight you win, but a rest at a camp gives back 25% less.', { scout: 99, heal: 0.06, camp: -0.25 }),
    ].map(x => ({ ...x, tier: 'risky' })),
]);
export const STAND_AT = 0.5;

export const keepsakeOf = (id) => KEEPSAKES.find(x => x.id === id) || null;

/** All of one kind of help the run has. What works once counts until it is used. */
export const boon = (run, key) => (run.keeps || []).reduce((n, x) => n + (x.used === key ? 0 : keepsakeOf(x.id)?.does[key] || 0), 0);

/** Uses up one that works once. True when there was one. */
export function useUp(run, key) {
    const one = (run.keeps || []).find(x => !x.used && keepsakeOf(x.id)?.does[key]);
    if (one) one.used = key;
    return Boolean(one);
}

function shuffled(list, rng) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
}

/** The keepsakes of a run, shuffled as it starts: none comes twice, and none that could do nothing for this party. */
export function keepsakeDeck(party, rng) {
    const fits = (x) => (x.needs !== 'mates' || party.length > 1) && (x.needs !== 'resource' || party.some(p => p.resource !== null));
    return Object.fromEntries(['common', 'rare', 'risky'].map(tier => [tier, shuffled(KEEPSAKES.filter(x => x.tier === tier && fits(x)).map(x => x.id), rng)]));
}

/** Takes `count` off the deck, each a rare one by the chance given, the other kind when one has run out. */
export function drawKeepsakes(run, count, rare, rng) {
    const out = [];
    for (let i = 0; i < count; i++) {
        const [first, second] = rng() < rare ? ['rare', 'common'] : ['common', 'rare'];
        const id = run.deck[first].shift() || run.deck[second].shift();
        if (id) out.push(id);
    }
    return out;
}

/** Those not taken go to the bottom of the deck. */
export const putBack = (run, ids) => { for (const id of ids) { const x = keepsakeOf(id); if (x) run.deck[x.tier].push(id); } };
