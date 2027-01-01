import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/cognition-store-core.js';
import { guessWarmth, warmthOf, tieKind, orbitOf, orbitPlaces } from '../src/cognition-orbit-core.js';
import { CHECK_SYSTEM } from '../src/cognition-extract-core.js';

test('warmth is kept on a view and its history, -100 to 100, or none', () => {
    const s = S.emptyStore();
    const { rel } = S.setRelationshipState(s, 'a', 'b', { status: 'Wary acquaintance', warmth: -10 });
    assert.equal(rel.warmth, -10);
    S.setRelationshipState(s, 'a', 'b', { status: 'Old friend', warmth: 250 });
    assert.equal(rel.warmth, 100, 'kept in range');
    assert.equal(rel.history.at(-1).warmth, -10, 'the earlier warmth goes with the earlier status');
    const again = S.normalizeStore(JSON.parse(JSON.stringify(s))).relationships[0];
    assert.equal(again.warmth, 100);
    assert.equal(S.normalizeStore({ relationships: [{ from: 'a', to: 'b', status: 'x' }] }).relationships[0].warmth, null, 'none until the story says');
});

test('the relationship check asks for warmth', () => {
    assert.match(CHECK_SYSTEM, /warmth: how warm the first person feels toward the second now/);
    assert.match(CHECK_SYSTEM, /"warmth":40/);
});

test('a guess from the words, when the story has not given one', () => {
    assert.ok(guessWarmth({ status: 'Devoted lover' }) >= 60);
    assert.ok(guessWarmth({ status: 'Wary rival' }) < 0);
    assert.equal(guessWarmth({ status: "Saru's Master" }), 0);
    assert.ok(guessWarmth({ status: 'Not trusted' }) < 0, 'a word turned by "not"');
    assert.deepEqual(warmthOf({ status: 'Old friend', warmth: 35 }), { value: 35, guessed: false });
    assert.equal(warmthOf({ status: 'Old friend', warmth: null }).guessed, true);
});

test('the kind of tie, from the words and the rules', () => {
    assert.equal(tieKind({ status: 'Protective older brother' }), 'family');
    assert.equal(tieKind({ status: 'Protective admirer', stance_tags: ['romantic interest'] }), 'romance');
    assert.equal(tieKind({ status: 'Protective admirer', stance_tags: ['romantic interest'], rules: { platonic: true } }), 'protector', 'a platonic pair is never romance');
    assert.equal(tieKind({ status: 'Wary rival' }), 'rival');
    assert.equal(tieKind({ status: 'Devoted friend' }), 'friend');
    assert.equal(tieKind({ status: 'Intrigued researcher' }), 'curious');
    assert.equal(tieKind({ status: "Saru's Master" }), 'other');
});

test('the orbit: everyone who keeps something, warmest first, with no view last, and how a view changed', () => {
    const s = S.emptyStore();
    S.setRelationshipState(s, 'x', 'p', { status: 'Wary acquaintance', warmth: 0 });
    S.setRelationshipState(s, 'x', 'p', { status: 'Protective friend', warmth: 60 });
    S.setRelationshipState(s, 'y', 'p', { status: 'Rival', warmth: -40 });
    S.setRelationshipState(s, 'p', 'x', { status: 'Trusted friend', warmth: 70 });
    const rel = (from, to) => s.relationships.find(r => r.from === from && r.to === to);
    const entries = [{ who: 'z', about: ['p'], to: '' }, { who: 'x', about: ['p'], to: '' }, { who: 'p', about: ['x'], to: '' },
        ...[['x', 'p'], ['y', 'p'], ['p', 'x']].map(([a, b]) => ({ kind: 'relationship', who: a, to: b, about: [], r: rel(a, b) }))];
    const o = orbitOf(s, entries, 'p');
    assert.deepEqual(o.map(p => p.id), ['x', 'y', 'z']);
    assert.equal(o[0].change, 60);
    assert.deepEqual(o[0].steps.map(x => x.status), ['Wary acquaintance', 'Protective friend']);
    assert.equal(o[0].back.status, 'Trusted friend');
    assert.equal(o[2].view, null);
    const at = orbitPlaces(o);
    const d = (q) => Math.hypot(q.x - 0.5, q.y - 0.5);
    assert.ok(d(at[0]) < d(at[1]) && d(at[1]) < d(at[2]), 'warmer nearer the middle');
    assert.ok(at.every(q => q.x > 0 && q.x < 1 && q.y > 0 && q.y < 1), 'inside the orbit');
});
