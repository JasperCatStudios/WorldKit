import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    LORE_FOOTER, LORE_HEADING, buildLoreBlock, entryTokens, findByWords, normalizeEntry, partsOf, rankFound, roomFor, sentByLorebook, titleFrom,
} from '../src/lore-entries-core.js';
import { ensureManifest, forgetMissing, markInserted, normalizeVectorSettings, planSync } from '../src/vector-core.js';
import { wordsOf } from '../src/cognition-search-core.js';

const SCENE = readFileSync(new URL('./fixtures/whole-scene.md', import.meta.url), 'utf8');
const entry = (id, text, title = titleFrom(text)) => ({ ...normalizeEntry({ id, title, text }), order: Number(id.replace(/\D/g, '')) });
const lost = (text, parts) => { const have = new Set(parts.flatMap(p => wordsOf(p))); return wordsOf(text).filter(w => !have.has(w)); };

test('the title is the first heading, without its marks', () => {
    assert.equal(titleFrom(SCENE), 'The Salt Mill Fire');
    assert.equal(titleFrom('\r\n- **A bridge** of glass\r\nmore'), 'A bridge of glass');
    assert.equal(titleFrom('  \n'), '');
});

test('a scene of over 9,000 characters: every word is in a part, and each part says where it is from', () => {
    assert.ok(SCENE.length > 9000, String(SCENE.length));
    const parts = partsOf(SCENE, 'The Salt Mill Fire');
    assert.deepEqual(lost(SCENE, parts), []);
    assert.ok(parts.every(p => p.startsWith('The Salt Mill Fire') && p.length < 1100));
    const boot = parts.find(p => p.includes('false heel, and inside'));
    assert.match(boot, /^The Salt Mill Fire > Notable Details\n/);
    // No bullet of it is torn in two.
    for (const line of SCENE.split('\n').filter(l => l.startsWith('- '))) assert.ok(parts.some(p => p.includes(line)), line);
});

test('odd texts lose no word either', () => {
    const all = {
        windows: SCENE.replace(/\n/g, '\r\n'), oneLine: SCENE.replace(/\n/g, ' '), noSpaces: `# Wall\n${'abcde'.repeat(900)}`,
        nested: '# A\n- one\n  - under one\n  more of it\n\n    far in\n#### deep\n1. first\n2) second', headingsOnly: '# Only\n## Names\n## Here',
        signs: '# 雪の夜 🌙\n- «Élodie» said “no…” — twice & <b>loud</b> {{user}} \\ `x` $& $1\n- 猫がいた。犬もいた。', emoji: `# E\n${'👩‍👩‍👧'.repeat(400)}`,
    };
    for (const [name, text] of Object.entries(all)) {
        const parts = partsOf(text, titleFrom(text));
        assert.ok(parts.length, name);
        if (!['noSpaces', 'emoji'].includes(name)) assert.deepEqual(lost(text, parts), [], name);
        assert.ok(parts.every(p => p.isWellFormed()), `${name}: no character is cut in half`);
    }
    assert.equal(partsOf(all.noSpaces, 'Wall').map(p => p.replace('Wall\n', '')).join(''), 'abcde'.repeat(900));
});

test('what is sent holds the text character for character', () => {
    const long = `${SCENE}\n`.repeat(12);
    for (const text of [SCENE, SCENE.replace(/\n/g, '\r\n'), long, '  \t# x\n\n\n  spaced  \n\u00a0"quotes" \u2028 {{char}} 𝒳 \u0000 end  \n\n']) {
        const b = buildLoreBlock([entry('e1', text)], { room: 1e6, most: 3 });
        const start = b.text.indexOf(']\n', b.text.indexOf('[RECORD: ')) + 2;
        assert.equal(b.text.slice(start, b.text.length - LORE_FOOTER.length - 1), text);
        assert.ok(b.text.startsWith(LORE_HEADING));
        assert.equal(normalizeEntry(JSON.parse(JSON.stringify(entry('e1', text)))).text, text, 'and so does what is saved');
    }
});

test('whole or not at all: what does not fit is named, and a smaller one still gets in', () => {
    const [a, b, c] = [entry('e1', SCENE), entry('e2', `${SCENE}\nTwo.`), entry('e3', '# Small\n- A short one.')];
    const r = buildLoreBlock([b, a, c], { room: roomFor(b) + 100, most: 5 });
    assert.deepEqual(r.sent.map(e => e.id), ['e2', 'e3']);
    assert.deepEqual(r.left.map(e => [e.id, e.tokens]), [['e1', entryTokens(a)]]);
    assert.ok(r.tokens <= roomFor(b) + 100);
    const none = buildLoreBlock([a], { room: 500, most: 5 });
    assert.equal(none.text, '');
    assert.equal(none.left.length, 1);
    // Several at once are written in the order of the list, not of the match.
    const many = buildLoreBlock([c, b, a], { room: 1e5, most: 5 });
    assert.ok(many.text.indexOf('Two.') < many.text.indexOf('A short one.') && many.text.indexOf('[RECORD: The Salt Mill Fire]') < many.text.indexOf('Two.'));
    assert.equal(buildLoreBlock([c, b, a], { room: 1e5, most: 2 }).sent.length, 2);
    // Exactly the room it needs is enough.
    assert.equal(buildLoreBlock([a], { room: roomFor(a), most: 1 }).sent.length, 1);
});

test('one the lorebook sent is not sent twice, by its place or by its words', () => {
    const linked = { ...entry('e1', 'One.'), link: { world: 'Book', uid: 4 } };
    assert.ok(sentByLorebook(linked, [{ world: 'Book', uid: 4, content: 'x' }]));
    assert.ok(!sentByLorebook(linked, [{ world: 'Other', uid: 4, content: 'x' }]));
    assert.ok(sentByLorebook(entry('e2', 'Same\r\ntext'), [{ world: 'Book', uid: 9, content: 'Same\ntext\n' }]));
    assert.ok(!sentByLorebook(entry('e3', ''), [{ world: 'Book', uid: 9, content: '' }]));
});

test('by words alone: a detail finds its text, small talk does not', () => {
    const docs = [entry('e1', SCENE), entry('e2', '# The Lighthouse\n- The keeper sold his boat in spring.')].map(e => ({ ...e, parts: partsOf(e.text, e.title) }));
    assert.deepEqual(findByWords(docs, 'I turn the boot over. Is there a violet inside the false heel?'), ['e1']);
    assert.deepEqual(findByWords(docs, 'Did the keeper really sell the boat?'), ['e2']);
    assert.deepEqual(findByWords(docs, 'What happened at the salt mill, with the fire?')[0], 'e1');
    assert.deepEqual(findByWords(docs, 'She smiles, takes his hand and walks to the door.'), []);
    assert.deepEqual(findByWords(docs, ''), []);
});

test('the best place counts most', () => {
    assert.deepEqual(rankFound([{ ids: ['a', 'b'], weight: 1 }, { ids: ['b', 'c', 'a'], weight: 0.5 }]), ['a', 'b', 'c']);
});

test('the search holds the parts, an edit replaces them, and an emptied store is filled again', () => {
    const text = SCENE;
    const item = (t) => ({ id: 'e1', text: `T\n${t}`, parts: () => partsOf(t, 'T'), eligible: true });
    let { manifest } = ensureManifest(null, { owner: 'c', model: 'm' });
    let plan = planSync('lore', manifest, [item(text)]);
    assert.deepEqual(plan.toInsert[0].chunks.map(c => c.text), partsOf(text, 'T'));
    manifest = plan.manifest; markInserted(manifest, plan.toInsert[0]);
    const hashes = manifest.entries.e1.chunks;
    assert.equal(new Set(hashes).size, hashes.length);
    assert.equal(planSync('lore', manifest, [item(text)]).toInsert.length, 0);
    // One character past what WorldKit's other kinds keep.
    plan = planSync('lore', manifest, [item(`${text}!`)]);
    assert.deepEqual([plan.toDelete.length, plan.toInsert.length], [hashes.length, 1]);
    assert.equal(forgetMissing(manifest, hashes), 0);
    assert.equal(forgetMissing(manifest, hashes.slice(1)), 1);
    plan = planSync('lore', manifest, [item(text)]);
    assert.deepEqual([plan.toDelete.length, plan.toInsert.length], [hashes.length - 1, 1]);
});

test('its settings: on with a room of its own, and repaired', () => {
    assert.deepEqual(normalizeVectorSettings({}).modules.lore, { enabled: true, recall: 3, room: 6000, threshold: 0.4 });
    assert.deepEqual(normalizeVectorSettings({ modules: { lore: { enabled: false, recall: 99, room: 5, threshold: 0 } } }).modules.lore, { enabled: false, recall: 20, room: 200, threshold: 0 });
});
