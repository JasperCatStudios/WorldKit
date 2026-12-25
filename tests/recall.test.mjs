import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as C from '../src/cognition-recall-core.js';
import { normalizeInject } from '../src/cognition-settings-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const inject = normalizeInject({});

function world() {
    const s = S.emptyStore();
    S.setRelationshipState(s, 'c_jeralt', P, { status: 'Protective father', stance_tags: ['fond', 'guarded'], summary: 'Jeralt keeps a secret about Byleth\'s mother.' });
    S.addRecord(s, 'moment', { from: 'c_jeralt', to: P, text: 'Jeralt pulled Byleth aside at the gate.' });
    S.setRelationshipState(s, 'c_rhea', P, { status: 'Watchful patron', stance_tags: ['curious'] });
    S.addRecord(s, 'memory', {
        id: 'mem_river', holder: 'c_jeralt', title: 'The river', summary: 'Jeralt found Byleth asleep by the river.', importance: 60,
        quotes: [{ speaker: 'Byleth', text: 'The monastery bells woke me.' }], triggers: ['river'],
    });
    S.addRecord(s, 'memory', {
        id: 'mem_fire', holder: 'c_jeralt', title: 'The fire', summary: 'Jeralt carried a baby out of a burning room.', importance: 95,
        narrative: 'Jeralt remembers the smoke and the Archbishop saying "the child must live".', impact: 'Jeralt distrusts the Church.',
    });
    S.addRecord(s, 'memory', { id: 'mem_tea', holder: 'c_rhea', title: 'Tea', summary: 'Rhea shared tea with Seteth.', importance: 20 });
    return s;
}

test('quotes are never searched, but always sent with the memory', () => {
    const s = world();
    const river = s.memories.find(m => m.id === 'mem_river');
    const fire = s.memories.find(m => m.id === 'mem_fire');
    assert.ok(!C.memoryEmbedText(river, roster).includes('bells'));
    assert.ok(!C.memoryEmbedText(fire, roster).includes('child must live'));
    assert.equal(C.memoryEmbedText(river, roster), 'Jeralt found Byleth asleep by the river. river');
    assert.ok(!C.memoryEmbedText(fire, roster).includes('distrusts'), 'only the summary and triggers are searched');
    assert.match(C.memoryEntryText(river, roster), /Said: Byleth: "The monastery bells woke me\."/);
    assert.match(C.memoryEntryText(fire, roster), /In Jeralt's words: .*"the child must live"/);
});

test('a trigger word in the last messages counts; the same word in a quote does not make one', () => {
    const river = world().memories.find(m => m.id === 'mem_river');
    assert.equal(C.triggerHit(river, 'They walked down to the river at dusk.'), true);
    assert.equal(C.triggerHit(river, 'The riverbank was empty.'), false);
    assert.equal(C.triggerHit({ ...river, triggers: [] }, 'river'), false);
});

test('similarity comes from the best piece of each memory, and a missing score falls back to order', () => {
    const manifest = { entries: { a: { enabled: true, vectorized: true, chunks: [1, 2] }, b: { enabled: true, vectorized: true, chunks: [3] }, c: { enabled: false, vectorized: true, chunks: [4] } } };
    const m = C.similarityById([{ hash: 2, score: 0.4 }, { hash: 1, score: 0.7 }, { hash: 3, score: 0.2 }, { hash: 4, score: 0.9 }], manifest);
    assert.equal(m.get('a'), 0.7);
    assert.equal(m.get('b'), 0.2);
    assert.equal(m.has('c'), false);
    const ranked = C.similarityById([{ hash: 3 }, { hash: 1 }], manifest);
    assert.ok(ranked.get('b') > ranked.get('a'));
});

test('without vectors the similarity weight is spread over the rest; with them it counts', () => {
    const fire = world().memories.find(m => m.id === 'mem_fire');
    const off = C.scoreMemory(fire, { similarity: null, latest: fire.story_order });
    assert.equal(off.similarity, null);
    const near = C.scoreMemory(fire, { similarity: new Map([[fire.id, 0.9]]), latest: fire.story_order });
    const far = C.scoreMemory(fire, { similarity: new Map([[fire.id, 0.05]]), latest: fire.story_order });
    assert.ok(near.score > far.score);
    assert.ok(off.score > 0 && off.score <= 1.2);
});

test('a memory both close in meaning and named by a trigger gets the dual bonus; pinned gets its own', () => {
    const river = world().memories.find(m => m.id === 'mem_river');
    const sim = new Map([[river.id, 0.5]]);
    const plain = C.scoreMemory(river, { similarity: sim, recentText: 'nothing here', latest: 10 });
    const both = C.scoreMemory(river, { similarity: sim, recentText: 'by the river', latest: 10 });
    assert.ok(both.score - plain.score > C.DUAL_BONUS);
    const pinned = C.scoreMemory({ ...river, pinned: true }, { similarity: sim, recentText: 'nothing here', latest: 10 });
    assert.ok(Math.abs(pinned.score - plain.score - C.PINNED_BONUS) < 1e-9);
});

test('with vectors, an unrelated memory stays out unless it matters a great deal or is pinned; a trigger word alone is not enough', () => {
    const m = { importance: 50, pinned: false };
    assert.equal(C.eligible(m, { similarity: 0.1, hit: false, threshold: 0.25 }), false);
    assert.equal(C.eligible(m, { similarity: 0.3, hit: false, threshold: 0.25 }), true);
    assert.equal(C.eligible(m, { similarity: 0.1, hit: true, threshold: 0.25 }), false, 'a trigger word alone does not let it in while vectors are on');
    assert.equal(C.eligible({ ...m, pinned: true }, { similarity: 0.1, threshold: 0.25 }), true);
    assert.equal(C.eligible({ importance: 85 }, { similarity: 0, threshold: 0.25 }), true);
    assert.equal(C.eligible(m, { similarity: null }), true);
});

test('a memory read from a message still on screen is left out', () => {
    const m = { source: { type: 'chat', messageId: 12 } };
    assert.equal(C.stillVisible(m, new Set([10, 11, 12])), true);
    assert.equal(C.stillVisible(m, new Set([13, 14])), false);
    assert.equal(C.stillVisible({ source: { type: 'hand' } }, new Set([12])), false);
    assert.equal(C.stillVisible({ source: { type: 'chat', messageId: 12 }, span: { from: 8, to: 12 } }, new Set([10, 11, 12])), false);
});

test('near-copies are written once, the better one kept', () => {
    const list = [
        { id: 'a', title: 'The river', summary: 'Jeralt found Byleth asleep by the river at dawn.' },
        { id: 'b', title: 'The river', summary: 'Jeralt found Byleth asleep by the river at dawn!' },
        { id: 'c', title: 'Tea', summary: 'Rhea shared tea with Seteth.' },
    ];
    assert.deepEqual(C.dedupe(list).map(m => m.id), ['a', 'c']);
});

test('the block gives each person only their own: views of who is there, and their own memories', () => {
    const s = world();
    const out = C.buildCognitionBlock(s, roster, { scene: ['c_jeralt', 'c_rhea', P], inject });
    assert.match(out.text, /## JERALT\nRelationships:\n- JERALT'S VIEW OF BYLETH: Protective father \(fond, guarded\)\./);
    assert.match(out.text, /Lately: Jeralt pulled Byleth aside at the gate\./);
    assert.match(out.text, /## RHEA/);
    const jeralt = out.text.slice(out.text.indexOf('## JERALT'), out.text.indexOf('## RHEA'));
    const rhea = out.text.slice(out.text.indexOf('## RHEA'));
    assert.ok(jeralt.includes('The fire') && jeralt.includes('The river'));
    assert.ok(!jeralt.includes('Tea'));
    assert.ok(rhea.includes('Tea') && !rhea.includes('river'));
    assert.ok(out.text.includes(C.BOUNDARY_LINE));
    // The player has no section.
    assert.ok(!/## BYLETH/.test(out.text));
});

test('nobody in the scene but the player: nothing is sent', () => {
    assert.equal(C.buildCognitionBlock(world(), roster, { scene: [P], inject }).text, '');
});

test('a small room keeps whole memories and leaves the rest out, never cut, and everyone keeps their best', () => {
    const s = world();
    const places = ['Gronder Field', 'the Red Canyon', 'Garreg Mach gate', 'the Sealed Forest', 'Fort Merceus', 'Arianrhod walls', 'the Oghma pass', 'Remire village'];
    const feats = ['held the line', 'carried wounded friends', 'broke a cavalry charge', 'scouted ahead alone', 'guarded the supply carts', 'rallied scattered pikemen', 'outlasted a long siege', 'drove off bandits'];
    places.forEach((place, i) => {
        S.addRecord(s, 'memory', { holder: 'c_jeralt', title: `Battle at ${place}`, summary: `Jeralt ${feats[i]} at ${place}.`, importance: 70 });
    });
    const small = { ...inject, budgetTokens: 330, reserveTokens: 60 };
    const out = C.buildCognitionBlock(s, roster, { scene: ['c_jeralt', 'c_rhea', P], inject: small });
    assert.ok(out.tokens <= 330, `${out.tokens} tokens`);
    const rhea = out.people.find(p => p.id === 'c_rhea');
    assert.deepEqual(rhea.kept, ['mem_tea']);
    // Every memory written is whole: each kept title appears with its full summary.
    for (const p of out.people) {
        for (const id of p.kept) {
            const m = s.memories.find(x => x.id === id);
            assert.ok(out.text.includes(m.summary), m.summary);
        }
    }
    const jeralt = out.people.find(p => p.id === 'c_jeralt');
    assert.ok(jeralt.left > 0);
    assert.ok(jeralt.kept.length <= small.perCharacter);
    // The most important memory goes first.
    assert.equal(jeralt.kept[0], 'mem_fire');
});

test('perCharacter caps one person, and vectors keep unrelated memories out', () => {
    const s = world();
    const out = C.buildCognitionBlock(s, roster, {
        scene: ['c_jeralt', P], inject: { ...inject, perCharacter: 1 },
    });
    assert.equal(out.people[0].kept.length, 1);
    const sim = new Map([['mem_river', 0.6], ['mem_fire', 0.1]]);
    // The fire matters 95, so it is still allowed; drop its importance and it stays out.
    S.editRecord(s, 'memory', 'mem_fire', { importance: 40 });
    const out2 = C.buildCognitionBlock(s, roster, { scene: ['c_jeralt', P], inject, similarity: sim });
    assert.deepEqual(out2.people[0].kept, ['mem_river']);
});

test('who gets a section: the scene, then who was named, then the cast; the player always last', () => {
    const scene = C.pickScene({ who: 'scene', sceneNames: ['Jeralt', 'Byleth', 'Nobody Known'], roster });
    assert.deepEqual(scene, ['c_jeralt', P]);
    const named = C.pickScene({ who: 'scene', sceneNames: [], mentionedIds: ['c_rhea'], castIds: ['c_jeralt'], roster });
    assert.deepEqual(named, ['c_rhea', P]);
    const cast = C.pickScene({ who: 'scene', sceneNames: ['Byleth'], mentionedIds: [], castIds: ['c_jeralt'], roster });
    assert.deepEqual(cast, ['c_jeralt', P]);
    const mentioned = C.pickScene({ who: 'mentioned', sceneNames: ['Jeralt'], mentionedIds: [], castIds: ['c_jeralt'], roster });
    assert.deepEqual(mentioned, [P]);
});

test('the window read leaves out system lines, and the reply a swipe replaces', () => {
    const chat = [
        { name: 'Byleth', mes: 'Hello.', is_user: true },
        { name: 'System', mes: 'note', is_system: true },
        { name: 'Jeralt', mes: 'Down by the river.' },
    ];
    const all = C.recentWindow(chat, { count: 6 });
    assert.deepEqual([...all.ids], [0, 2]);
    assert.match(all.text, /river/);
    const swipe = C.recentWindow(chat, { count: 6, skipLastReply: true });
    assert.deepEqual([...swipe.ids], [0]);
    assert.doesNotMatch(swipe.text, /river/);
});
