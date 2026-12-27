import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/cognition-store-core.js';
import { applyFixes, findAgain, fixEntry, followFixes, readOf, traceOf } from '../src/cognition-fix-core.js';
import { castTable, applyLightPass, applyCheck } from '../src/cognition-extract-core.js';
import { currentKnowledge, awarenessOf } from '../src/cognition-knowledge-core.js';
import { applyLoopPass } from '../src/cognition-loops-story-core.js';
import { setIn, retell } from './helpers/fix-story.mjs';

/** Entries put right under their reply: what is stored, and what a second reading, a swipe and an undo make of it. */

const { roster, ids, player } = setIn;
const table = castTable(roster, [player, ...Object.values(ids)]);
const ref = (id) => table.shortOf(id);
const source = (m = 5, sw = 0) => ({ type: 'chat', messageId: m, swipeId: sw, key: `${m}:${sw}`, sendDate: `d${m}` });
/** Reads a message as cognition-extract.js does, fixes last. */
function read(store, answer, fixes = [], { m = 5, sw = 0, text = '' } = {}) {
    const r = S.beginRead(store, { key: `${m}:${sw}`, pass: 'light', messageId: m, swipeId: sw, sendDate: `d${m}` });
    applyLightPass(store, answer, { table, roster, read: r, source: source(m, sw), text });
    applyLoopPass(store, answer, { table, roster, read: r, source: source(m, sw), message: text, refs: new Map(store.loops.map(l => ['L1', l.id])) });
    applyFixes(store, r, fixes);
    return r;
}
const check = (store, pairs, fixes = [], { m = 5 } = {}) => {
    const r = S.beginRead(store, { key: `${m}:0`, pass: 'check', messageId: m, swipeId: 0, sendDate: `d${m}` });
    applyCheck(store, { pairs: pairs.map((p, i) => ({ id: `R${i + 1}`, change: true, ...p })) }, { pairs: pairs.map(p => ({ from: p.from, to: p.to })), roster, read: r, source: source(m) });
    applyFixes(store, r, fixes);
    return r;
};
const fix = (store, fixes, kind, id, patch, more = {}) => fixEntry(store, { kind, id, patch, ...more }, { read: readOf(store, kind, id), fixes, nameOf: roster.nameOf });
const valid = (store) => assert.deepEqual(S.normalizeStore(structuredClone(store)).memories.map(m => m.id), store.memories.map(m => m.id));
const story = () => retell(ref);

test('a fixed memory is stored in place, given to the right person, and marked as put right on its reply', () => {
    const s = S.emptyStore(); const fixes = [];
    read(s, story());
    const m = s.memories[0];
    fix(s, fixes, 'memory', m.id, { holder: ids.Tessa, summary: 'Tessa found the brass key under the stair.' });
    assert.equal(s.memories.length, 1);
    assert.equal(s.memories[0].id, m.id);
    assert.equal(s.memories[0].holder, ids.Tessa);
    assert.deepEqual(s.memories[0].source, { type: 'hand', key: '5:0', messageId: 5, swipeId: 0, sendDate: 'd5' });
    assert.equal(S.addedByMessage(s, 5, 0).filter(x => x.kind === 'memory').length, 1, 'still listed under its reply');
    assert.equal(fixes.length, 1);
    valid(s);
});

test('the same reading again, and a reworded one, bring the fix once and never the wrong version', () => {
    for (const again of [story(), retell(ref, { memory: 'Osric discovered a brass key hidden under the old stair.' })]) {
        const s = S.emptyStore(); const fixes = [];
        read(s, story());
        fix(s, fixes, 'memory', s.memories[0].id, { holder: ids.Tessa, summary: 'Tessa found the silver key.' });
        for (let i = 0; i < 3; i++) read(s, again, fixes);
        assert.deepEqual(s.memories.map(m => [m.holder, m.summary]), [[ids.Tessa, 'Tessa found the silver key.']]);
        assert.equal(s.memories[0].event_id, s.events[0].id, 'and it hangs on the event as it is now');
    }
});

test('a reading that leaves the entry out gets the fix back; one that tells it twice keeps only the fix', () => {
    const s = S.emptyStore(); const fixes = [];
    read(s, story());
    fix(s, fixes, 'memory', s.memories[0].id, { summary: 'Osric found the silver key under the stair.' });
    read(s, { ...story(), memories: [] }, fixes);
    assert.deepEqual(s.memories.map(m => m.summary), ['Osric found the silver key under the stair.']);
    const twice = story();
    twice.memories.push({ ...twice.memories[0], summary: 'Osric found the brass key under the stair today.' });
    read(s, twice, fixes);
    assert.deepEqual(s.memories.map(m => m.summary), ['Osric found the silver key under the stair.']);
});

test('another memory of the same person is left alone', () => {
    const s = S.emptyStore(); const fixes = [];
    const two = story();
    two.memories.push({ holder: ref(ids.Osric), title: 'Rain', summary: 'Osric listened to rain on the chapel roof all night.' });
    read(s, two);
    fix(s, fixes, 'memory', s.memories[0].id, { summary: 'Osric found the silver key under the stair.' });
    read(s, two, fixes);
    assert.deepEqual(s.memories.map(m => m.summary).sort(), ['Osric found the silver key under the stair.', 'Osric listened to rain on the chapel roof all night.']);
});

test('taking the read back takes the fixed entry too, and an entry edited on the Cognition screen still stays', () => {
    const s = S.emptyStore(); const fixes = [];
    read(s, story());
    fix(s, fixes, 'memory', s.memories[0].id, { summary: 'Osric found the silver key.' });
    S.revertRead(s, '5:0');
    assert.equal(s.memories.length, 0); assert.equal(s.events.length, 0); assert.equal(s.knowledge.length, 0);
    read(s, story());
    S.editRecord(s, 'memory', s.memories[0].id, { summary: 'By hand.', source: { type: 'hand' } });
    S.revertRead(s, '5:0');
    assert.deepEqual(s.memories.map(m => m.summary), ['By hand.']);
});

test('undo removes a fixed entry, and its fix goes with it', () => {
    const s = S.emptyStore(); const fixes = [];
    const r = read(s, story());
    const id = fix(s, fixes, 'memory', s.memories[0].id, { summary: 'Osric found the silver key.' });
    S.undoOne(s, 'memory', id);
    const after = followFixes(s, r, fixes);
    assert.equal(after.changed, true); assert.deepEqual(after.fixes, []);
});

test('a fix changed again on another screen is kept as it reads now, and stays the reply\'s', () => {
    const s = S.emptyStore(); const fixes = [];
    const r = read(s, story());
    fix(s, fixes, 'memory', s.memories[0].id, { summary: 'Osric found the silver key.' });
    S.editRecord(s, 'memory', s.memories[0].id, { summary: 'Osric found the copper key.', source: { type: 'hand' } });
    const after = followFixes(s, r, fixes);
    read(s, story(), after.fixes);
    assert.deepEqual(s.memories.map(m => m.summary), ['Osric found the copper key.']);
});

test('something that happened: the words, who was there and who knows; the rows follow, and hold through a second reading', () => {
    const s = S.emptyStore(); const fixes = [];
    read(s, story());
    const e = s.events[0];
    assert.equal(awarenessOf(s, e, ids.Osric).state, 'took_part');
    fix(s, fixes, 'event', e.id, { summary: 'Tessa took the silver key.', secret: { owners: [ids.Tessa] } }, {
        people: [{ id: ids.Osric, state: 'unaware' }, { id: ids.Tessa, state: 'took_part' }, { id: ids.Wren, state: 'told', from: ids.Tessa }], without: [ids.Osric],
    });
    const holds = () => {
        const ev = s.events[0];
        assert.equal(s.events.length, 1); assert.equal(ev.summary, 'Tessa took the silver key.');
        assert.deepEqual([ids.Osric, ids.Tessa, ids.Wren].map(id => awarenessOf(s, ev, id).state), ['unaware', 'took_part', 'told']);
        assert.equal(currentKnowledge(s, ids.Osric).length, 0, 'he knows nothing of it');
        assert.equal(s.memories.length, 0, 'and has no memory of it');
        assert.equal(s.knowledge.length, 2);
        assert.ok(s.knowledge.every(k => k.event_id === ev.id));
    };
    holds();
    read(s, story(), fixes); holds();
    read(s, story(), fixes); holds();
});

test('something said: the words, who said it and who heard it, and what the hearers believe follows', () => {
    const s = S.emptyStore(); const fixes = [];
    const said = { claims: [{ by: ref(ids.Osric), to: [ref(ids.Tessa), ref(ids.Wren)], said: 'The mill burned down', doubted_by: [ref(ids.Wren)] }] };
    read(s, said);
    fix(s, fixes, 'event', s.events[0].id, { summary: 'The inn burned down', by: ids.Wren, truth: 'false' }, { heard: [ids.Tessa, ids.Osric] });
    const holds = () => {
        const ev = s.events[0];
        assert.equal(ev.by, ids.Wren); assert.equal(ev.truth, 'false');
        assert.deepEqual([...ev.participants].sort(), [ids.Wren, ids.Tessa, ids.Osric].sort());
        assert.deepEqual(s.knowledge.map(k => [k.holder, k.believed_version, k.source_char]).sort(), [[ids.Osric, 'The inn burned down', ids.Wren], [ids.Tessa, 'The inn burned down', ids.Wren]].sort());
    };
    holds(); read(s, said, fixes); holds();
});

test('a doubter\'s note follows the new words', () => {
    const s = S.emptyStore();
    read(s, { claims: [{ by: ref(ids.Osric), to: [ref(ids.Wren)], said: 'The mill burned down', doubted_by: [ref(ids.Wren)] }] });
    fix(s, [], 'event', s.events[0].id, { summary: 'The inn burned down' });
    assert.equal(s.knowledge[0].explanation, 'Wren does not believe what Osric said: The inn burned down');
    assert.equal(s.knowledge[0].believed_version, '');
});

test('something learned: given to someone else, its words name them, and the first one\'s old belief counts again', () => {
    const s = S.emptyStore(); const fixes = [];
    const ev = S.addRecord(s, 'event', { summary: 'Tessa hid the ledger in the well.', participants: [ids.Tessa] });
    const old = S.addRecord(s, 'knowledge', { holder: ids.Osric, event_id: ev.id, believed_version: 'Wren stole the ledger.' });
    const answer = { learned: [{ who: ref(ids.Osric), event: 'K1', awareness: 'full', what: 'the ledger is in the well', from: ref(ids.Tessa) }] };
    const go = () => {
        const r = S.beginRead(s, { key: '5:0', pass: 'light', messageId: 5, swipeId: 0, sendDate: 'd5' });
        applyLightPass(s, answer, { table, roster, read: r, source: source(), text: '', known: new Map([['K1', ev.id]]) });
        applyFixes(s, r, fixes);
    };
    go();
    const id = s.reads[0].added[0].id;
    assert.equal(S.getRecord(s, 'knowledge', old.id).status, 'superseded');
    fix(s, fixes, 'knowledge', id, { holder: ids.Wren, source_char: ids.Tessa, awareness: 'full', explanation: 'Osric learned from Tessa: the ledger is in the well' });
    const holds = () => {
        const mine = s.knowledge.filter(k => k.id !== old.id);
        assert.equal(mine.length, 1);
        assert.equal(mine[0].holder, ids.Wren); assert.equal(mine[0].explanation, 'Wren learned from Tessa: the ledger is in the well');
        assert.equal(S.getRecord(s, 'knowledge', old.id).status, 'current');
    };
    holds(); go(); holds();
});

test('a view: new words keep its undo; moved to two others, the first two go back to how they stood', () => {
    const s = S.emptyStore(); const fixes = [];
    S.setRelationshipState(s, ids.Osric, ids.Tessa, { status: 'Old friend' });
    const pairs = [{ from: ids.Osric, to: ids.Tessa, status: 'Bitter rival', summary: 'Osric resents Tessa.', reason: 'Tessa laughed at Osric.' }];
    const key = '5:0';
    check(s, pairs);
    let id = fix(s, fixes, 'view', s.relationships[0].id, { status: 'Hurt friend' });
    assert.equal(S.addedByMessage(s, 5, 0).find(x => x.kind === 'change').record.status, 'Hurt friend', 'still listed');
    check(s, pairs, fixes);
    assert.equal(S.findRelationship(s, ids.Osric, ids.Tessa).status, 'Hurt friend');
    assert.equal(S.findRelationship(s, ids.Osric, ids.Tessa).history.length, 1);
    id = fix(s, fixes, 'view', fixes[0].id, { from: ids.Wren, to: ids.Tessa });
    const moved = () => {
        assert.equal(S.findRelationship(s, ids.Osric, ids.Tessa).status, 'Old friend');
        assert.equal(S.findRelationship(s, ids.Wren, ids.Tessa).status, 'Hurt friend');
        assert.deepEqual(s.moments.map(m => [m.from, m.to]), [[ids.Wren, ids.Tessa]], 'what changed it goes along');
    };
    moved(); check(s, pairs, fixes); moved();
    S.undoOne(s, 'relationship', S.findRelationship(s, ids.Wren, ids.Tessa).id);
    assert.equal(S.findRelationship(s, ids.Wren, ids.Tessa), null);
    assert.equal(S.findRelationship(s, ids.Osric, ids.Tessa).status, 'Old friend');
    assert.ok(id && key);
});

test('undoing a fixed change puts the view back to how it was before the reply', () => {
    const s = S.emptyStore(); const fixes = [];
    S.setRelationshipState(s, ids.Osric, ids.Tessa, { status: 'Old friend' });
    const r = check(s, [{ from: ids.Osric, to: ids.Tessa, status: 'Bitter rival' }]);
    const id = fix(s, fixes, 'view', s.relationships[0].id, { status: 'Hurt friend' });
    S.undoChange(s, '5:0', id);
    assert.equal(s.relationships[0].status, 'Old friend');
    assert.deepEqual(followFixes(s, r, fixes).fixes, []);
});

test('unfinished business: who made it and who knows; and how it ended, whoever made it', () => {
    const s = S.emptyStore(); const fixes = []; const later = [];
    const words = 'I will mend the gate by spring';
    const answer = { loops: [{ kind: 'promise', text: 'Osric promised to mend the gate', quote: words, owes: ref(ids.Osric), to: ref(ids.Tessa), heard_by: [] }] };
    read(s, answer, [], { text: words });
    const l = s.loops[0];
    fix(s, fixes, 'loop', l.id, { owes: ids.Wren, text: 'Wren promised to mend the gate', aware: [...l.aware] });
    assert.deepEqual([...s.loops[0].aware].sort(), [ids.Wren, ids.Tessa].sort(), 'he was only listed for having made it');
    read(s, answer, fixes, { text: words });
    assert.deepEqual(s.loops.map(x => [x.owes, x.text]), [[ids.Wren, 'Wren promised to mend the gate']]);

    const ended = { settled: [{ ref: 'L1', how: 'broken', why: 'Wren left' }] };
    read(s, ended, [], { m: 7 });
    assert.equal(s.loops[0].status, 'broken');
    const loop = s.loops[0].id;
    const r = readOf(s, 'closed', loop, '7:0');
    assert.equal(r.messageId, 7);
    fixEntry(s, { kind: 'closed', id: loop, patch: { status: 'kept', why: 'Wren mended the gate' } }, { read: r, fixes: later, nameOf: roster.nameOf });
    for (const again of [ended, { settled: [] }]) {
        read(s, again, later, { m: 7 });
        assert.deepEqual([s.loops[0].status, s.loops[0].why], ['kept', 'Wren mended the gate']);
    }
    S.undoClose(s, '7:0', loop);
    assert.equal(s.loops[0].status, 'open');
    assert.equal(s.loops[0].source.key, '5:0', 'it is still the older reply\'s');
});

test('circles, reputations, deaths, family changes and moments: fixed, held, and never doubled', () => {
    const cases = [
        ['standing', { a: 'Millers', b: 'Rooks', delta: -5, size: 'small', why: 'a quarrel' }, { delta: 15, size: 'big', why: 'they shared bread' }],
        ['reputation', { who: 'Osric', circle: 'Rooks', delta: 5, size: 'small', why: 'helped' }, { who: 'Tessa', delta: -30, size: 'huge' }],
        ['death', { who: 'Osric', how: 'fell' }, { who: 'Wren', how: 'drowned in the well' }],
        ['kinChange', { op: 'partner', kind: 'spouse', who: 'Osric', with: 'Tessa' }, { kind: 'engaged', with: 'Wren' }],
        ['moment', { from: ids.Osric, to: ids.Tessa, text: 'Osric thanked Tessa for the bread' }, { from: ids.Wren }],
    ];
    for (const [kind, raw, patch] of cases) {
        const s = S.emptyStore(); const fixes = [];
        const go = (list = [raw]) => {
            const r = S.beginRead(s, { key: '5:0', pass: 'light', messageId: 5, swipeId: 0, sendDate: 'd5' });
            for (const x of list) S.noteAdded(r, kind, S.addRecord(s, kind, { ...x, source: source() }).id);
            applyFixes(s, r, fixes);
        };
        const list = () => s[S.KINDS[kind].list];
        go();
        fix(s, fixes, kind, list()[0].id, patch);
        for (const again of [[raw], [], [{ ...raw, ...patch }, raw]]) {
            go(again);
            assert.equal(list().length, 1, `${kind}: once`);
            for (const [k, v] of Object.entries({ ...raw, ...patch })) assert.equal(list()[0][k], v, `${kind} ${k}`);
        }
        assert.equal(S.normalizeStore(structuredClone(s))[S.KINDS[kind].list][0].source.messageId, 5, 'it keeps its message through a reload');
    }
});

test('what cannot be saved is said, and nothing is changed', () => {
    const s = S.emptyStore(); const fixes = [];
    read(s, story());
    const before = JSON.stringify(s);
    const no = (kind, id, patch, words) => assert.throws(() => fix(s, fixes, kind, id, patch), words);
    no('memory', s.memories[0].id, { holder: player }, /only for the characters/);
    no('memory', s.memories[0].id, { holder: '' }, /who remembers/);
    no('event', s.events[0].id, { summary: ' ' }, /what happened/);
    no('memory', 'gone', {}, /gone/);
    assert.equal(JSON.stringify(s), before); assert.deepEqual(fixes, []);
});

test('an entry no reading holds any more is a plain edit by hand', () => {
    const s = S.emptyStore();
    const m = S.addRecord(s, 'memory', { holder: ids.Osric, summary: 'Old.', source: source() });
    assert.equal(readOf(s, 'memory', m.id), null);
    fixEntry(s, { kind: 'memory', id: m.id, patch: { summary: 'New.' } }, {});
    assert.deepEqual(s.memories[0].source, { type: 'hand' });
});

test('a form open while the reply is read again still finds its entry, or brings it back', () => {
    const s = S.emptyStore();
    read(s, story());
    const trace = traceOf(s, 'memory', s.memories[0].id);
    let r = read(s, story());
    assert.notEqual(s.memories[0].id, trace.id);
    assert.equal(findAgain(s, r, trace), s.memories[0].id);
    r = read(s, { ...story(), memories: [] });
    assert.ok(findAgain(s, r, trace));
    assert.equal(s.memories.length, 1);
    assert.equal(findAgain(s, null, { ...trace, id: 'gone' }), '');
});

test('the fixes follow a reply that moves in the chat, and a memory in the memory file is not lost', () => {
    const s = S.emptyStore(); const fixes = [];
    const r = read(s, story());
    fix(s, fixes, 'memory', s.memories[0].id, { summary: 'Osric found the silver key.' });
    S.reconcileWithChat(s, [{ send_date: 'x' }, { send_date: 'y' }, { send_date: 'z' }, { send_date: 'd5' }]);
    assert.equal(s.memories[0].source.key, '3:0');
    assert.equal(followFixes(s, r, fixes).fixes.length, 1);
    const line = S.indexEntryOf(s.memories[0]);
    assert.equal(line.hand, false, 'the reply it belongs to can still take it back');
    s.archive.index.push(line); s.memories = [];
    assert.equal(followFixes(s, r, fixes).fixes.length, 1);
    S.revertRead(s, '3:0');
    assert.equal(s.archive.index.length, 0);
});
