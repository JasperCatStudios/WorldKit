import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { project } from '../src/combat-roles.js';
import { classMov, classFlies, clampMov, isMov } from '../src/combat-mov.js';
import { mapRow } from '../src/combat-lore-parse.js';
import { combatSheet } from '../src/wiki-read-core.js';
import { blankGenericClass } from '../src/combat-generic.js';
import { movOf, flies } from '../src/combat-map-core.js';

const types = Array.isArray(BUILTIN_TYPES) ? BUILTIN_TYPES : Object.values(BUILTIN_TYPES);
const fe = types.find(t => t.id === 'fe');
const sheet = (cls, mov) => project({ stats: mov === undefined ? {} : { mov }, meta: { class: cls }, profs: {} }, fe);

test('every world that comes with WorldKit has the stat', () => {
    for (const t of types.filter(t => ['fe', 'bleach', 'bc'].includes(t.id))) assert.ok(t.stats.some(isMov), t.id);
});

test('a blank MOV comes from the class, a written one always counts', () => {
    assert.deepEqual(['Swordmaster', 'Fortress Knight', 'Assassin', 'Paladin', 'Falcon Knight', 'Moon Knight', ''].map(c => sheet(c).mov), [2, 1, 3, 3, 2, 2, 2]);
    assert.equal(sheet('Paladin', 2).mov, 2);
    assert.equal(sheet('Fortress Knight', 4).stats.mov, 4);
    assert.deepEqual([sheet('Mage', 0).mov, sheet('Mage', 70).mov, sheet('Mage', 2.4).mov], [1, 5, 2]);
    assert.equal(sheet('Falcon Knight', 5).flies, true);
});

test('a class of their own making is used before the listed one', () => {
    assert.equal(project({ stats: {}, meta: { class: 'Paladin', classCustom: 'Fortress Keeper' }, profs: {} }, fe).mov, 1);
});

test('without a class, training decides', () => {
    assert.equal(classMov('', new Set(['armored'])), 1);
    assert.equal(classMov('', new Set(['flying'])), 2);
    assert.equal(classFlies('', new Set(['flying'])), true);
    assert.equal(classFlies('Mage', new Set(['flying'])), false);
});

test('a world without the stat, or with its own on another scale, still moves people', () => {
    const none = { ...fe, stats: fe.stats.filter(s => s.id !== 'mov') };
    assert.equal(project({ stats: {}, meta: { class: 'Assassin' }, profs: {} }, none).mov, 3);
    const own = { ...fe, stats: [...none.stats, { id: 'mov', label: 'Movement', scale: { min: 0, max: 100 }, default: 20 }] };
    const p = project({ stats: { mov: 60 }, meta: { class: 'Mage' }, profs: {} }, own);
    assert.deepEqual([p.mov, p.stats.mov === 60], [2, true]);
});

test('the map reads it, and copes with a fighter who has only a class', () => {
    assert.deepEqual([movOf({ view: sheet('Mage', 4) }), flies({ view: sheet('Wyvern Lord') })], [4, true]);
    assert.deepEqual([movOf({ className: 'General' }), flies({ className: 'Pegasus Knight' })], [1, true]);
    assert.equal(clampMov(''), null);
});

test('nothing guesses it: readers take steps only, new enemies follow their class', () => {
    const row = (v) => mapRow({ attributes: { MOV: v }, proficiencies: {} }, fe);
    assert.deepEqual(row('3').writes.map(w => [w.target, w.value]), [['stats.mov', 3]]);
    assert.equal(row('60').writes.length, 0);
    assert.equal(row('60').unknown.length, 1);
    assert.equal(combatSheet({ stats: { Strength: 50, Movement: 80 }, skills: {}, techniques: [] }, fe).stats.mov, undefined);
    assert.equal(blankGenericClass(fe).stats.mov, undefined);
});
