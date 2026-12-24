import test from 'node:test';
import assert from 'node:assert/strict';
import { resultBlockText, historyReportText, withTime, PLAYED_BEFORE } from '../src/result-injection.js';
import { activityReport, timeWords } from '../src/activity-record.js';
import { giversFor, missionMinutes, ordersText, readTimeChoice, TIME_CHOICES } from '../src/mission-orders.js';
import { giveRoles, ROLES, drawMission, playRound } from '../src/mission-draw-core.js';
import { packFor } from '../src/mission-packs.js';
import { missionsFor } from '../src/mission-data.js';
import { normalizeGenericList } from '../src/combat-generic.js';
import { starterEnemies } from '../src/combat-enemies.js';
import * as core from '../src/mission-core.js';
import { normalizeActivityStore } from '../src/activity-store-core.js';
import { normalizeActivitySettings } from '../src/activity-config-core.js';
import { healerOf } from '../src/combat-healers.js';
import { validateAbilities } from '../src/combat-abilities.js';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';



const report = (id, head) => resultBlockText({ id, report: `[${head}]\nAna won.`, user: 'Al$&ex' });

test('the story is told that a played result was chosen, is over, and still has to be told', () => {
    for (const [id, head] of [['combat', 'Combat report: fight, Alex against Ana'], ['games', 'Game report: Chess, Alex with Ana'], ['activities', 'Activity report: Fishing']]) {
        const text = report(id, head);
        for (const said of ['separate game engine', 'chose to play the one below, and it is finished', 'happened after the last message', 'Write it into this reply', 'Ana won.', 'Never mention the engine']) assert.ok(text.includes(said), `${id}: ${said}`);
        assert.ok(text.includes('Al$&ex chose') && !/<<user>>/i.test(text));
        assert.ok(text.indexOf('chose to play') < text.indexOf('Ana won.') && text.indexOf('Ana won.') < text.indexOf('Write it into this reply'));
        // The player's own instruction replaces how to tell it, never what it is.
        const own = resultBlockText({ id, report: `[${head}]\nAna won.`, instruction: 'In one line.' });
        assert.ok(own.includes('In one line.') && own.includes('separate game engine'));
    }
});

test('news, level-ups and twists are not told as something that was played', () => {
    for (const [id, text] of [['activities', '[Activity news: Fishing]\nBo beat it.'], ['activities', '[Trophy] Alex takes out a ring.'], ['combat', '[After the fight] Bo survived after all.'], ['levelup', 'Bo has grown stronger.'], ['knives', 'Bo owes money.']]) {
        const out = resultBlockText({ id, report: text });
        assert.ok(out.startsWith(text) && out.length > text.length && !out.includes('game engine'), text);
    }
});

test('a result sent again from the history is headed as a report', () => {
    const text = historyReportText('Alex beat Ana.', '', 'Combat');
    assert.equal(text, '[Combat report]\nAlex beat Ana.');
    assert.ok(resultBlockText({ id: 'combat', report: text, user: 'Alex' }).startsWith(PLAYED_BEFORE.replace(/<<user>>/g, 'Alex')));
    assert.equal(historyReportText(''), '');
});

test('orders for a mission ask for the orders only, also beside a played report', () => {
    const line = ordersText({ user: 'Alex', giver: { name: 'Yami', title: 'captain of the Black Bulls' }, what: 'Dungeon raid', name: 'The Boar Hollow', blurb: 'Beasts have nested.', foes: 'Mana Boar', squad: [{ id: 'player', name: 'Alex', role: 'vanguard' }, { id: 'a', name: 'Asta', role: 'commander' }], minutes: 480 });
    assert.ok(!line.includes('\n'));
    for (const said of ['given a dungeon raid by Yami (captain of the Black Bulls)', 'The Boar Hollow', 'Asta is in command', 'about 8 hours', 'nobody sets out yet']) assert.ok(line.includes(said), said);
    assert.equal(resultBlockText({ id: 'activities', report: line }), line);
    const both = resultBlockText({ id: 'activities', report: `[Activity report: Fishing]\nIt went well.\n${line}`, user: 'Alex' });
    assert.ok(both.includes('chose to play') && both.endsWith(line) && both.split('[Mission orders]').length === 2);
    assert.ok(ordersText({ user: 'Alex', what: 'Expedition', name: 'X' }).includes('given an expedition by'));
    assert.ok(ordersText({ user: 'Alex', what: 'Mission', name: 'X' }).includes('whoever in this world'));
});

test('who gives a mission: the player\'s own captain first, then whoever is above', () => {
    const p = (...names) => names.map(n => ({ id: n, name: n }));
    const first = (type, people, group) => giversFor(type, people, group)[0]?.name;
    const bc = p('Asta', 'Charlotte Roselei', 'Yami Sukehiro', 'Julius');
    assert.equal(first('bc', bc, 'Black Bulls'), 'Yami Sukehiro');
    assert.equal(first('bc', bc, 'Blue Rose'), 'Charlotte Roselei');
    assert.equal(first('bc', bc, 'Clover Kingdom'), 'Julius');
    assert.equal(first('bleach', p('Ichigo', 'Yamamoto', 'Aizen'), 'Espada'), 'Aizen');
    assert.equal(first('bleach', p('Ichigo', 'Yamamoto', 'Aizen'), 'Soul Society'), 'Yamamoto');
    assert.equal(first('aot', p('Eren', 'Levi', 'Erwin Smith'), '104th and Scouts'), 'Erwin Smith');
    assert.equal(first('fe', p('Rheannon', 'Seteth', 'Dimitri'), 'Church of Seiros'), 'Seteth', 'a name is matched whole');
    assert.deepEqual(giversFor('my-own', bc), []);
    assert.equal(giversFor('bc', [{ id: 'w', name: 'The King', aliases: ['Julius Novachrono'] }])[0].id, 'w');
});

test('how long a mission takes, in words and in the report', () => {
    assert.deepEqual([30, 60, 90, 1440, 2160, 2880, 1500, 10080].map(timeWords), ['30 minutes', 'an hour', 'an hour and a half', 'a day', 'a day and a half', '2 days', 'a day and an hour', 'a week']);
    const m = { hours: 24 };
    assert.equal(missionMinutes(m), 1440);
    assert.equal(missionMinutes(m, { drawn: true }), 480);
    assert.equal(missionMinutes(m, { difficulty: 'hard' }), 2880);
    assert.ok(missionMinutes(m, { over: 'left' }) < 1440);
    assert.equal(missionMinutes(m, { choice: 0 }), 0);
    assert.equal(missionMinutes({}, { choice: 'auto' }), 720);
    assert.deepEqual([undefined, null, '', 'auto', 7, '180', 0].map(readTimeChoice), ['auto', 'auto', 'auto', 'auto', 'auto', 180, 0]);
    assert.ok(TIME_CHOICES.includes(0) && normalizeActivitySettings({}).missionTime === 'auto' && normalizeActivitySettings({ missionTime: 1440 }).missionTime === 1440);
    assert.equal(normalizeActivitySettings({}).missionOrders, false);
    const text = activityReport({ label: 'Dungeon raid', user: 'Alex', partners: ['Asta'], minutes: 2880, extra: ['They won.'], told: true });
    assert.equal(text, '[Activity report: Dungeon raid]\nAbout 2 days of story time passed.\nThey won.');
    assert.equal(withTime(text, 'an hour'), '[Activity report: Dungeon raid]\nAbout an hour of story time passed.\nThey won.');
    assert.equal(withTime(withTime(text, ''), '2 days'), text);
});

test('the roles of a drawn squad', () => {
    const squad = (...heals) => heals.map((h, i) => ({ id: i ? `p${i}` : 'player', name: `P${i}`, heals: h, sturdy: i * 10 }));
    const roles = (...heals) => { const s = squad(...heals); giveRoles(s); assert.equal(s.filter(p => p.commander).length, 1); return s.map(p => p.role); };
    assert.deepEqual(roles(0), ['commander']);
    assert.deepEqual(roles(0, 0), ['vanguard', 'commander']);
    assert.deepEqual(roles(2, 0), ['healer', 'commander']);
    assert.deepEqual(roles(0, 0, 0, 0), ['', 'commander', '', 'vanguard'], 'nobody heals: no healer');
    assert.deepEqual(roles(0, 2, 0, 0), ['', 'healer', 'commander', 'vanguard'], 'the only healer does not command');
    assert.deepEqual(roles(1, 0, 2, 0), ['', 'commander', 'healer', 'vanguard'], 'the best of them heals');
    assert.deepEqual(Object.keys(ROLES), ['commander', 'vanguard', 'healer']);
});

test('dice: a healer gets one of the fallen up, once', () => {
    const classes = normalizeGenericList(starterEnemies('fe'));
    const missions = missionsFor(packFor('fe', classes), classes);
    let seed = 3; const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let raised = 0;
    for (let i = 0; i < 60; i++) {
        const { mission, run } = drawMission({ missions, people: [1, 2, 3].map(n => ({ id: `p${n}`, name: `P${n}`, level: 5, heals: n === 2 ? 2 : 0 })), player: { name: 'You', level: 5 }, nameOf: () => 'Bandit' }, { rng });
        run.squad.find(p => p.role !== 'healer' && p.id !== 'player').hearts = 0;
        let ups = 0;
        while (!run.over) ups += playRound(mission, run, 'strike', { rng, nameOf: () => 'Bandit' }).filter(l => /gets back up/.test(l.text)).length;
        assert.ok(ups <= 1);
        raised += ups;
    }
    assert.ok(raised > 30, `${raised} of 60`);
});

test('a camp revives one of the fallen, and with a healer standing everybody', () => {
    const classes = normalizeGenericList(starterEnemies('fe'));
    const mission = core.atDifficulty(missionsFor(packFor('fe', classes), classes)[0], 'normal');
    const camp = (heals) => {
        const run = core.startRun(mission, [{ id: 'player', name: 'You', health: 1, heals }, ...['a', 'b'].map(id => ({ id, name: id, health: 1 }))], { id: 'x' });
        const m = core.onMap(mission, run);
        run.at = m.spots.find(s => s.kind === 'rest').id;
        run.party[1].health = run.party[2].health = 0;
        return { m, run };
    };
    for (const [heals, up, health] of [[0, 1, core.UP_AGAIN], [1, 2, core.UP_AGAIN], [2, 2, core.UP_HEALED]]) {
        const { m, run } = camp(heals);
        assert.ok(core.thingsHere(m, run).includes('revive'), 'at a camp');
        const did = [core.revive(m, run, 'a'), core.revive(m, run, 'b')].filter(Boolean).length;
        assert.equal(did, up, `healer ${heals}`);
        assert.equal(run.party[1].health, health);
    }
    assert.equal(core.startRun(mission, [{ id: 'player', name: 'You', health: 1 }], { id: 'x' }).party[0].heals, 0);
});

test('a mission given in the story is kept in the chat, and dropped when it makes no sense', () => {
    const run = { id: '1', missionId: 'm', squad: [{ id: 'player' }], foes: [] };
    const kept = normalizeActivityStore({ missionOffer: { typeId: 'bc', missionId: 'm', giver: 'Yami', run, at: 5 } }).missionOffer;
    assert.deepEqual(kept, { typeId: 'bc', missionId: 'm', giver: 'Yami', run, at: 5 });
    for (const bad of [null, {}, { typeId: 'bc', missionId: 'other', run }, { typeId: 'bc', missionId: 'm', run: { ...run, over: 'won' } }]) assert.equal(normalizeActivityStore({ missionOffer: bad }).missionOffer, null);
});

test('every world has healing for others, and its abilities are in order', () => {
    for (const type of Object.values(BUILTIN_TYPES)) {
        assert.deepEqual(validateAbilities(type, () => ({ ok: true })).errors, [], type.id);
        const level = Math.max(...(type.abilities || []).map(a => healerOf(type, { abilities: [a.id] }).level));
        assert.equal(level, 2, `${type.id} has a strong healer`);
    }
    assert.equal(healerOf(BUILTIN_TYPES.fe, {}).level, 0);
});
