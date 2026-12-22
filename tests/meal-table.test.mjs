import test from 'node:test';
import assert from 'node:assert/strict';
import { newSetting, placeItem, placeAt, settingScore, newMeal, stepMeal, refill, talked, moodBonus, PLACES } from '../src/activity-meal-table-core.js';
import { seeded } from '../src/activity-harvest-core.js';

test('laying the table: things go on their own spots, and the dish is needed to serve', () => {
    const s = newSetting();
    assert.equal(settingScore(s).dish, false);
    assert.equal(placeItem(s, 'dish', 'napkin'), 'wrong');
    assert.equal(placeItem(s, 'dish', 'plate'), 'placed');
    assert.equal(placeItem(s, 'water', 'drink'), 'placed');
    assert.equal(placeItem(s, 'tea', 'drink'), 'moved', 'the other drink swaps in');
    assert.equal(placeItem(s, 'cutlery', 'cutlery'), 'placed');
    assert.equal(placeItem(s, 'napkin', 'napkin'), 'placed');
    const sc = settingScore(s);
    assert.equal(sc.dish, true);
    assert.equal(sc.drink, 'tea');
    assert.equal(sc.extras, 2);
    assert.equal(sc.laid, true);
    assert.ok(sc.neat < 2 / 3, 'a wrong drop costs a little neatness');
    for (const p of PLACES) assert.equal(placeAt(p.x, p.y).id, p.id);
    assert.equal(placeAt(0.02, 0.98), null);
});

test('the meal: the glass empties, a timely top-up pleases, a full one spills, an empty glass cools the mood', () => {
    const m = newMeal({ reaction: 'pleased', neat: 1 }, seeded(1));
    const start = m.mood;
    assert.equal(refill(m), 'spill');
    assert.ok(m.mood < start);
    let low = false;
    for (let i = 0; i < 400 && !low; i++) low = stepMeal(m, 50).some(e => e.type === 'low');
    assert.ok(low);
    const before = m.mood;
    assert.equal(refill(m), 'good');
    assert.ok(m.mood > before);
    for (let i = 0; i < 600 && m.glass > 0; i++) stepMeal(m, 50);
    const dry = m.mood;
    for (let i = 0; i < 100; i++) stepMeal(m, 50);
    assert.ok(m.mood < dry, 'left dry, the mood cools');
    talked(m);
    assert.ok(m.mood > dry - 20);
    let done = false;
    for (let i = 0; i < 2000 && !done; i++) done = stepMeal(m, 50).some(e => e.type === 'done');
    assert.equal(done, true, 'the meal ends when the plate is empty');
    assert.equal(moodBonus(85), 2);
    assert.equal(moodBonus(65), 1);
    assert.equal(moodBonus(30), -1);
});
