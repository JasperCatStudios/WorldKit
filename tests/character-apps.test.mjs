import test from 'node:test';
import assert from 'node:assert/strict';
import { PHONE_APPS, appOn, setAppOn, appsForFile, appsFromFile } from '../src/character-apps-core.js';

test('Spark is off and Buzz is on until switched', () => {
    assert.deepEqual(PHONE_APPS.map(a => a.id), ['buzz', 'spark']);
    const card = { name: 'Oswin' };
    assert.equal(appOn(card, 'spark'), false);
    assert.equal(appOn(card, 'buzz'), true);
    assert.equal(appOn(null, 'buzz'), false);
    assert.equal(appOn(card, 'nope'), false);
});

test('an older card ticked as an adult is on Spark, and the first switch takes the tick over', () => {
    const card = { name: 'Maribel', adult: true };
    assert.equal(appOn(card, 'spark'), true);
    setAppOn(card, 'spark', false);
    assert.equal(appOn(card, 'spark'), false);
    assert.equal('adult' in card, false, 'one place for it');
    setAppOn(card, 'spark', true);
    assert.equal(appOn(card, 'spark'), true);
    setAppOn(card, 'buzz', false);
    assert.deepEqual(card.apps, { spark: true, buzz: false });
});

test('character files carry the switches, and an old file\'s adult tick still counts', () => {
    assert.deepEqual(appsForFile({ name: 'A' }), {}, 'nothing set, nothing written');
    assert.deepEqual(appsForFile({ name: 'B', adult: true }), { apps: { buzz: true, spark: true }, adult: true });
    const c = { name: 'C' }; setAppOn(c, 'buzz', false);
    assert.deepEqual(appsForFile(c), { apps: { buzz: false, spark: false } });
    const into = { name: 'D' };
    appsFromFile(into, { adult: true });
    assert.equal(appOn(into, 'spark'), true);
    appsFromFile(into, { apps: { buzz: false } });
    assert.equal(appOn(into, 'buzz'), false);
    assert.equal(appOn(into, 'spark'), true, 'a file without a Spark switch leaves it');
    appsFromFile(into, {});
    assert.equal(appOn(into, 'buzz'), false, 'a file without any leaves the card as it was');
});
