import { moveWords } from './combat-moves.js';

/**
 * A fight in words (fork): one line for each thing that happened, and the report "Send to story" passes on. Skills are named with
 * what they did, bosses are called bosses, and every round has its heading.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const BANDS = { miss: 'Miss', stalemate: 'Stalemate', hit: 'Hit', strong: 'Strong hit', crit: 'Critical' };
export const asPercent = (role) => role !== 'resource';
export function percentOf(cur, max) {
    if (!(max > 0)) return 0;
    const raw = (cur / max) * 100;
    if (cur >= max) return 100;
    if (cur <= 0) return 0;
    return Math.max(1, Math.min(99, Math.round(raw)));
}

const andList = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');
const named = (fighter, label) => (fighter?.abilities || []).find(a => a.label === label);
/** The skill of this blow with that effect, if one fired. */
const skillThat = (fighter, event, effect) => (event.passives || []).map(l => named(fighter, l)).find(a => Number(a?.effect?.[effect]) > 0);

/** A skill that fired in a blow, with what it did. */
function skillWords(event, label, actor, target) {
    if (label === 'evaded') return '';   // said as a dodge
    if (label === 'braced') return `${target.name} had braced for it`;
    const mine = named(actor, label);
    if (mine && mine.kind === 'passive' && mine.trigger === 'attack') {
        const e = mine.effect || {};
        const does = [
            e.ignoreDef > 0 ? `the blow goes past ${event.ignored || Math.round(e.ignoreDef * 100)}% of ${target.name}'s defence` : '',
            e.drain > 0 ? `the blow feeds ${actor.name}` : '',
            e.dmgMult > 1 || e.missingBonus > 0 ? 'the blow lands harder' : '',
        ].filter(Boolean);
        return does.length ? `${label}: ${does.join(', ')}` : label;
    }
    const theirs = named(target, label);
    if (theirs) {
        const e = theirs.effect || {};
        const does = [e.block > 0 ? 'wards off part of it' : '', e.heal > 0 ? 'closes wounds' : ''].filter(Boolean);
        if (e.block >= 1) does[0] = 'turns it aside completely';
        return does.length ? `${target.name}'s ${label} ${does.join(' and ')}` : `${target.name}'s ${label}`;
    }
    return label;
}

export function describeEvent(state, event) {
    if (event.skip) return event.reason;
    const actor = state.fighters[event.actor];
    const target = state.fighters[event.target];
    if (event.passive && event.mended !== undefined) return `${actor.name}'s wounds close${event.mended > 0 ? ` (cuts ${event.cuts}/${event.need})` : ''}${event.healed > 0 ? `, ${Math.max(1, Math.round((event.healed / actor.view.pools.health.max) * 100))}% health back` : ''}.`;
    if (event.bite) return `${actor.name} bites down on ${target.name}: ${Math.max(1, Math.round((event.taken / Math.max(1, target.view.pools[event.pool]?.max || 1)) * 100))}% to ${event.pool}.${event.down ? ` ${target.name} falls.` : ''}`;
    const worn = () => `${Math.max(1, Math.round((event.taken / Math.max(1, actor.view.pools.health?.max || 1)) * 100))}%`;
    if (event.poison) return `Poison takes ${worn()} of ${actor.name}'s health.`;
    if (event.recoil) return `${event.label} takes its price: ${worn()} of ${actor.name}'s own health.`;
    if (event.passive) return `${actor.name} — ${event.label}: recovers ${Math.max(1, Math.round((event.healed / actor.view.pools.health.max) * 100))}% health.`;
    const share = (who, n) => `${Math.max(1, Math.round((n / Math.max(1, who.view.pools.health?.max || 1)) * 100))}%`;
    // Running away (fork): the try, and how it went.
    if (event.flee) {
        if (event.escaped) return `${actor.name} runs for it (${event.chance}% chance) and gets away${event.clean ? ' clean' : ''}.`;
        if (event.cutDown) return `${actor.name} runs for it (${event.chance}% chance), but is cut down before getting clear.`;
        return `${actor.name} tries to run (${event.chance}% chance), but is caught and loses the turn.`;
    }
    // Tools from the belt (fork).
    if (event.tool) {
        const left = event.usesLeft > 0 ? ` (${event.usesLeft} left)` : ' (the last one)';
        const lead = `${actor.name} ${event.verb || 'uses'} ${event.label}${left}`;
        if (event.toolType === 'heal') return `${lead}: ${target.name} recovers ${share(target, event.healed || 0)} health${event.cured ? ', and the poison is gone' : ''}.`;
        if (event.toolType === 'smoke') return `${lead}: cover for ${target.name}.`;
        if (event.toolType === 'blind') return `${lead} at ${target.name}: ${event.landed ? 'blinded' : 'it misses'} (${event.chance}% chance).`;
        if (event.toolType === 'stun') return `${lead} at ${target.name}: ${event.landed ? 'stunned' : 'it misses'} (${event.chance}% chance).`;
        const hurt = event.taken > 0 ? `${BANDS[event.band] || event.band}, ${share(target, event.taken)} to ${event.pool}` : (BANDS[event.band] || event.band || 'no harm');
        return `${lead} at ${target.name}: ${hurt}${event.slowed ? ', slowed' : ''}.${event.down ? ` ${target.name} falls.` : ''}`;
    }
    if (event.guard) {
        return `${actor.name} stands guard over ${target.name}: blows aimed at ${target.name} go to ${actor.name} instead${event.braced > 0 ? `, and the first is braced (${Math.round(event.braced * 100)}% off)` : ''}.`;
    }
    if (event.support) {
        if (event.healed > 0) return `${actor.name} — ${event.label}: ${target.name} recovers ${Math.max(1, Math.round((event.healed / target.view.pools.health.max) * 100))}% health${event.cured ? ', and the poison is gone' : ''}.`;
        if (event.moved) return `${actor.name} — ${event.label}: ${actor.name} ${moveWords(event.move, actor.side, target.name, event.moved)}.`;
        if (event.again) return `${actor.name} — ${event.label}: ${target.name} can act again.`;
        return `${actor.name} — ${event.label}: ${target.name} has ${andList(event.buffs.map(b => `${b.name} +${b.n}`))} for a turn.`;
    }
    if (event.ability && event.target === event.actor) {
        const bits = [];
        if (event.turned) return `${actor.name} turns: ${event.form}!`;
        if (event.release) return `${actor.name} releases ${event.label}: ${event.form}!`;
        if (event.form) bits.push(`takes up ${event.form}`);
        if (event.healed > 0) bits.push(`recovers ${Math.max(1, Math.round((event.healed / actor.view.pools.health.max) * 100))}% health`);
        if (event.cured) bits.push('is rid of the poison');
        if (event.braced > 0) bits.push(`braces against the next blow (${Math.round(event.braced * 100)}% off)`);
        if (event.evading > 0) bits.push('watches for a chance to dodge the next blow');
        return `${actor.name} — ${event.label}: ${bits.join(', ') || 'no effect'}.`;
    }
    const band = BANDS[event.band] || event.band;
    const how = event.weapon ? `${event.label}, ${event.weapon}` : event.label;
    const lead = event.parting ? `${actor.name} catches ${target.name} running (${event.label})` : event.riposte ? `${actor.name} ripostes the blow they turned aside` : event.counter ? `${actor.name} strikes back (${event.label})` : event.twice ? `${actor.name} strikes twice (${event.label})` : event.offhand ? `${actor.name} strikes again with the second blade (${event.label})` : event.follow ? `${actor.name} follows up` : `${actor.name} — ${how}`;
    if (event.splash && !(event.taken > 0) && !(event.cut > 0) && !event.blocked) return `${target.name} is caught in it too: ${event.body ? 'it glances off' : 'no harm done'}.`;
    const edge = event.advantage?.length ? ` (${event.advantage.join(', ')})` : '';
    const pool = target.view.pools[event.pool];
    const amount = pool && asPercent(event.pool) ? `${Math.max(1, Math.round((event.taken / pool.max) * 100))}%` : event.taken;
    const extras = [];
    for (const label of event.passives || []) { const said = skillWords(event, label, actor, target); if (said) extras.push(said); }
    if (event.ignored > 0 && !skillThat(actor, event, 'ignoreDef')) extras.push(`goes past ${event.ignored}% of ${target.name}'s defence`);
    if (event.gearCrit) extras.push('finds a weak point');
    if (event.opening) extras.push('seizes the opening from the dodge');
    if (event.guarded) extras.push(`${target.name} steps in for ${state.fighters[event.guarded]?.name || 'a friend'}`);
    if (event.evaded) extras.push(`dodged: ${target.name} gains an opening`);
    if (event.blocked > 0) extras.push(`${event.blocked}% blocked`);
    if (event.healed > 0) extras.push(`recovers ${Math.max(1, Math.round((event.healed / target.view.pools.health.max) * 100))}% health`);
    if (event.paid) extras.push(`everything ${actor.name} had stored goes into it`);
    if (event.stored > 0) extras.push(`${target.name} keeps the force of it (${event.stored}% of what they can carry)`);
    if (event.cut > 0) extras.push(event.opened ? `the ${event.weakName} lies open` : `cut ${event.cuts}/${event.need}`);
    else if (event.body && !event.weak && event.band !== 'miss' && event.band !== 'stalemate') extras.push('it glances off');
    if (event.weak === 'struck') extras.push(`into the ${event.weakName}`);
    if (event.weak === 'closed') extras.push(`the ${event.weakName} is still covered`);
    if (event.freed) extras.push(`${state.fighters[event.freed]?.name || 'a friend'} is free`);
    if (event.seized) extras.push(`${target.name} is seized`);
    if (event.poisoned) extras.push(`${target.name} is poisoned`);
    if (event.bound) extras.push(`${target.name} is bound and loses the next turn`);
    if (event.drained > 0) extras.push(`${actor.name} drains ${Math.max(1, Math.round((event.drained / actor.view.pools.health.max) * 100))}% health`);
    const note = extras.length ? ` [${extras.join('; ')}]` : '';
    const blow = event.taken > 0 ? `${band}, ${amount} to ${event.pool}${edge}${note}.` : (event.blocked > 0 ? `${band}, blocked${edge}${note}.` : `${band}${edge}${note}.`);
    const end = event.down ? (state.mode === 'spar' ? ` ${target.name} yields.` : ` ${target.name}${target.boss ? ', the boss,' : ''} falls.`) : '';
    return `${event.splash ? `${target.name} is caught in it too` : lead}: ${blow}${end}`;
}

const skillNames = (f) => (f.abilities || []).filter(a => !a.body).map(a => a.label).filter(Boolean);

/**
 * The whole fight as plain text: who won, how everybody came out of it, and every round blow by blow. Bosses are marked, with their skills.
 * No XP, level or stat goes in: the story is never told those.
 * @param {{ state: object, type: object, note?: string }} o note: a line about who died
 */
export function battleReport({ state, type, note = '' }) {
    const all = state.order.map(id => state.fighters[id]);
    const players = all.filter(f => f.side === 'player');
    const foes = all.filter(f => f.side === 'foe');
    const lost = state.over.loser === 'player' ? players : foes;
    const won = state.over.loser === 'player' ? foes : players;
    const names = (list) => list.map(f => f.name).join(' and ');
    const billed = (list) => list.map(f => `${f.name}${f.boss ? ' (boss)' : ''}`).join(' and ');
    const lines = [`[Combat report: ${state.mode === 'spar' ? 'sparring match' : 'fight'}, ${billed(players)} against ${billed(foes)}, ${type.name}]`];
    const rounds = `${state.round} round${state.round === 1 ? '' : 's'}`;
    const ran = [...players, ...foes].filter(f => f.fled);
    const fell = lost.filter(f => !f.fled);
    if (state.over.fled) {
        lines.push(`Result: ${names(lost.filter(f => f.fled))} fled from ${names(won)} after ${rounds}.${fell.length ? ` ${names(fell)} fell.` : ''}`);
    } else {
        lines.push(`Result: ${names(won)} won after ${rounds}. ${names(fell.length ? fell : lost)} ${state.mode === 'spar' ? 'yielded' : 'fell'}.`);
        if (ran.length) lines.push(`${names(ran)} fled the fight.`);
    }
    if (note) lines.push(note);
    for (const f of [...players, ...foes]) {
        const parts = Object.entries(f.view.pools).map(([role, pool]) => `${pool.label} ${asPercent(role) ? `${percentOf(pool.cur, pool.max)}%` : `${Math.round(pool.cur)}/${pool.max}`}`);
        const what = [f.boss ? 'boss' : '', f.weaponName].filter(Boolean).join(', ');
        lines.push(`${f.name}${what ? ` (${what})` : ''}: ${parts.join(', ')}.${f.boss && skillNames(f).length ? ` Skills: ${skillNames(f).join(', ')}.` : ''}`);
    }
    lines.push('Blow by blow:');
    let round = 0;
    for (const event of state.log) {
        if (event.round && event.round !== round) { round = event.round; lines.push(`Round ${round}:`); }
        lines.push(`- ${describeEvent(state, event)}`);
    }
    return lines.join('\n');
}
