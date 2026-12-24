import test from 'node:test';
import assert from 'node:assert/strict';
import { studyLook, lookWord, lookMeanings, STUDY_LOOKS } from '../src/activity-study-looks.js';
import { newGame, PAIR_OPTIONS } from '../src/activity-memory-core.js';

test('Attack on Titan studies drawn field signs, unless the world has symbols of its own', () => {
    assert.equal(studyLook('aot', []), STUDY_LOOKS.aot); assert.equal(studyLook('aot', ['A']), null); assert.equal(studyLook('fe', []), null); assert.equal(studyLook('', undefined), null);
    assert.equal(lookWord(STUDY_LOOKS.aot, 'tile', 'tile', 'tile'), 'field sign'); assert.equal(lookWord(STUDY_LOOKS.aot, 'tile', 'badge', 'tile'), 'badge'); assert.equal(lookWord(null, 'tile', 'tile', 'tile'), 'tile');
});

test('there are signs and meanings enough for the largest board, and no two look or mean the same', () => {
    for (const look of Object.values(STUDY_LOOKS)) {
        const signs = Object.values(look.signs), most = Math.max(...PAIR_OPTIONS);
        assert.ok(signs.length >= most);
        for (const key of ['word', 'name', 'svg']) assert.equal(new Set(signs.map(s => s[key])).size, signs.length, key);
        const ids = Object.keys(look.signs);
        for (const meanings of [null, lookMeanings(look)]) { const g = newGame({ pairs: most, runes: ids, meanings }); assert.equal(g.mode, meanings ? 'meaning' : 'same'); assert.ok(g.tiles.every(t => ids.includes(t.symbol))); }
        for (const s of signs) assert.ok(s.word.length <= 24 && !/<script|href|url\(/i.test(s.svg));
    }
});
