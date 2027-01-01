import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as R from '../src/cognition-relations-core.js';
import * as X from '../src/cognition-extract-core.js';
import { findPronouns } from '../src/cognition-names-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const MESSAGE = 'Jeralt pulls Byleth aside before the gate. "Listen. Whatever happens in there, don\'t mention your mother to Lady Rhea. Not a word." Rhea watches from the steps as Jeralt introduces Byleth as his son, too far off to hear the warning.';
const source = { type: 'chat', messageId: 2, swipeId: 1, key: '2:1', sendDate: 'd2' };

function read(store, pass = 'light') {
    return S.beginRead(store, { key: '2:1', pass, messageId: 2, swipeId: 1, sendDate: 'd2' });
}

test('parses JSON from thinking blocks, fences and trailing commas', () => {
    assert.deepEqual(X.parseJsonReply('<think>{"no":1}</think>Sure! ```json\n{"events":[],}\n```'), { events: [] });
    assert.equal(X.parseJsonReply('<think>still going'), null);
    assert.match(X.describeBadReply('<think>still going'), /still thinking/);
    assert.match(X.describeBadReply(''), /empty/);
});

test('the cast goes as short IDs, and only given people come back', () => {
    const t = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    assert.deepEqual(t.lines(), ['C1 = Jeralt (also called Captain Jeralt, Blade Breaker)', 'C2 = Rhea (also called Lady Rhea, Archbishop)', 'P = Byleth (the player)']);
    assert.equal(t.real('C2'), 'c_rhea');
    assert.equal(t.real('Lady Rhea'), 'c_rhea');
    assert.equal(t.real('P'), P);
    assert.equal(t.real('C9'), '');
    assert.equal(t.real('Seteth'), '', 'a known character who was not given is nobody here');
    const back = X.castTableFrom(roster, t.toJSON());
    assert.equal(back.real('C1'), 'c_jeralt');
});

test('the light pass keeps events, memories and moments with names, and drops what it must', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    const r = read(s);
    const answer = {
        events: [{ ref: 'e1', summary: 'Jeralt warned Byleth not to mention Byleth\'s mother to Rhea.', place: 'Monastery gate',
            participants: ['C1', 'P'], witnesses: [{ id: 'C2', part: 'saw Jeralt introduce Byleth, did not hear the warning' }],
            quotes: [{ speaker: 'C1', text: 'Whatever happens in there, don\'t mention your mother to Lady Rhea.' }, { speaker: 'C1', text: 'I made this up' }] }],
        memories: [
            { holder: 'C1', event: 'e1', title: 'The warning at the gate', summary: 'Jeralt warned Byleth to keep quiet about Byleth\'s mother.', importance: 85, emotional_intensity: 70,
                triggers: ['mother'], quotes: [{ speaker: 'C1', text: 'Not a word.' }], impact: 'He worries.' },
            { holder: 'P', summary: 'Byleth heard a warning.' },
            { holder: 'C2', event: 'e1', summary: 'She saw Jeralt introduce Byleth.' },
            { holder: 'C2', event: 'e1', summary: 'He seemed tense to her.' },
            { holder: 'Seteth', summary: 'Seteth was not even there.' },
        ],
        moments: [
            { from: 'C1', to: 'P', event: 'e1', text: 'Jeralt shielded Byleth from Rhea\'s questions.', stance_tags: ['protective'] },
            { from: 'P', to: 'C1', text: 'Byleth trusted Jeralt.' },
            { from: 'C2', to: 'C1', text: 'Rhea noticed something hidden.', first_meeting: false },
        ],
    };
    const out = X.applyLightPass(s, answer, { table, roster, read: r, source, text: MESSAGE, date: 'Day 1', strict: true });
    assert.equal(s.events.length, 1);
    const ev = s.events[0];
    assert.deepEqual(ev.participants, ['c_jeralt', P]);
    assert.deepEqual(ev.witnesses.map(w => w.id), ['c_rhea']);
    assert.equal(ev.quotes.length, 1, 'an invented quote is not kept');
    assert.equal(ev.quotes[0].speaker, 'Jeralt');
    const mems = s.memories;
    assert.deepEqual(mems.map(m => m.holder), ['c_jeralt', 'c_rhea']);
    assert.equal(mems[0].event_id, ev.id);
    assert.equal(mems[0].impact, 'Jeralt worries.', 'a pronoun that can only mean one person is rewritten');
    assert.equal(mems[1].summary, 'Rhea saw Jeralt introduce Byleth.');
    assert.equal(mems[0].place, 'Monastery gate');
    assert.equal(mems[0].date, 'Day 1');
    assert.deepEqual(s.moments.map(m => [m.from, m.to]), [['c_jeralt', P], ['c_rhea', 'c_jeralt']]);
    const why = out.dropped.map(d => d.why).join(' | ');
    assert.match(why, /player keeps no memories/);
    assert.match(why, /pronouns/);
    assert.match(why, /not someone it was given/);
    assert.match(why, /set by hand/);
    for (const rec of [...s.events, ...s.memories, ...s.moments]) {
        for (const t of [rec.summary, rec.title, rec.text, rec.impact, rec.narrative].filter(Boolean)) assert.deepEqual(findPronouns(t), [], t);
    }
    assert.equal(r.added.length, out.added.length);
    S.revertRead(s, '2:1');
    assert.deepEqual(S.counts(s), { events: 0, memories: 0, knowledge: 0, relationships: 0, moments: 0, loops: 0 }, 'a swipe takes it all back');
});

test('the check answers every pair, applies a change with undo, and notices silence', () => {
    const s = S.emptyStore();
    R.applyKnownTies(s, cast.characters, roster);
    const ties = R.resolveTies(cast.characters, roster);
    assert.deepEqual(X.checkPairs(s, { present: ['c_jeralt', 'c_rhea', P], roster }), [], 'sharing a room is not enough');
    const pairs = X.checkPairs(s, { present: ['c_jeralt', 'c_rhea', P], roster, anyone: true });
    assert.ok(pairs.every(p => p.from !== P), 'never the player\'s side');
    assert.ok(pairs.some(p => p.from === 'c_rhea' && p.to === 'c_jeralt'), 'a pair together with no relationship is looked at');
    const { user } = X.buildCheckPrompt(s, { pairs, roster, ties, about: new Map([['c_rhea', 'Archbishop of the Church of Seiros.']]) });
    assert.match(user, /Known tie: Byleth is Jeralt's son/);
    assert.match(user, /FAMILY/);
    assert.match(user, /Rhea: Archbishop/);
    const ix = (f, t) => `R${pairs.findIndex(p => p.from === f && p.to === t) + 1}`;
    const r = read(s, 'check');
    const res = X.applyCheck(s, { pairs: [
        { id: ix('c_jeralt', P), change: true, status: 'Protective father', stance_tags: ['fond', 'guarded'], summary: 'Jeralt hides something about Byleth\'s mother to keep Byleth safe.', reason: 'Jeralt warned Byleth at the gate.' },
        { id: ix('c_rhea', 'c_jeralt'), change: true, status: 'Old acquaintance', stance_tags: ['curious'], summary: 'She wonders what he hides.' },
    ] }, { pairs, roster, read: r, source: { ...source, key: '2:1' }, ties });
    const jb = S.findRelationship(s, 'c_jeralt', P);
    assert.equal(jb.status, 'Protective father');
    const rj = S.findRelationship(s, 'c_rhea', 'c_jeralt');
    assert.equal(rj.status, 'Old acquaintance');
    assert.equal(rj.summary, '', 'a summary with unclear pronouns is left out, the status kept');
    assert.equal(res.changed.length, 2);
    assert.ok(res.missing.length >= 1, 'pairs it did not answer are noticed');
    assert.ok(s.moments.some(m => m.text === 'Jeralt warned Byleth at the gate.'), 'a change is kept as a moment');
    assert.ok(S.undoChange(s, '2:1', jb.id));
    assert.equal(S.findRelationship(s, 'c_jeralt', P).status, "Jeralt's son");
    S.revertRead(s, '2:1');
    assert.equal(S.findRelationship(s, 'c_rhea', 'c_jeralt'), null, 'a relationship the check started goes with its read');
});

test('locks and known ties hold against the check', () => {
    const s = S.emptyStore();
    R.applyKnownTies(s, cast.characters, roster);
    const ties = R.resolveTies(cast.characters, roster);
    const pairs = [{ from: 'c_jeralt', to: P }, { from: 'c_flayn', to: 'c_seteth' }];
    const r = read(s, 'check');
    const res = X.applyCheck(s, { pairs: [
        { id: 'R1', change: true, status: 'Stranger' },
        { id: 'R2', change: true, status: 'Devoted lover', summary: 'Flayn is in love with Seteth.' },
    ] }, { pairs, roster, read: r, source, ties });
    assert.equal(res.changed.length, 0);
    assert.deepEqual(res.dropped.map(d => d.why), ['a known tie is never strangers', 'a family pair is never romantic']);
    assert.equal(X.soundsRomantic('A wary acquaintance'), false);
});

test('no change and an unchanged answer leave the pair alone', () => {
    const s = S.emptyStore();
    S.setRelationshipState(s, 'c_rhea', 'c_seteth', { status: 'Trusted aide', stance_tags: ['reliant'], summary: 'Rhea relies on Seteth.' });
    const pairs = [{ from: 'c_rhea', to: 'c_seteth' }, { from: 'c_seteth', to: 'c_rhea' }];
    const r = read(s, 'check');
    const res = X.applyCheck(s, { pairs: [{ id: 'R1', change: true, status: 'Trusted aide', stance_tags: ['reliant'], summary: 'Rhea relies on Seteth.' }, { id: 'R2', change: false }] },
        { pairs, roster, read: r, source });
    assert.equal(res.unchanged.length, 2);
    assert.equal(r.changed.length + r.added.length, 0);
    assert.match(X.describeCheck(res), /2 unchanged/);
});

test('pronouns are rewritten only when they can mean one person', () => {
    const all = roster.people.map(p => p.name);
    assert.deepEqual(X.namedText('She saw Jeralt introduce Byleth.', ['Rhea'], all), { text: 'Rhea saw Jeralt introduce Byleth.', ok: true, pronouns: [] });
    assert.equal(X.namedText('He worries about his past.', ['Jeralt'], all).text, "Jeralt worries about Jeralt's past.");
    assert.equal(X.namedText('He seemed tense to her.', ['Rhea'], all).ok, false, 'two kinds of pronoun are never guessed');
    assert.equal(X.namedText('Rhea worried about him.', ['Rhea'], all).ok, false, 'a pronoun beside a name is never guessed');
    assert.equal(X.namedText('They argued.', ['Rhea'], all).ok, false);
    assert.equal(X.namedText('Jeralt said "I will protect you."', ['Jeralt'], all).ok, true, 'quoted speech is left alone');
});

test('a reply with a list closed too early, a wrong bracket or a missing end is mended', async () => {
    const { parseJsonReply, replyWasCut } = await import('../src/cognition-extract-core.js');
    const early = '{"events":[{"ref":"e1"}],"memories":[{"holder":"C1","t":["a","b"]}],\n{"holder":"C2"}],\n"standing":[{"circle":"A","with":"B"}]}';
    const mended = parseJsonReply(early);
    assert.deepEqual(mended.memories.map(m => m.holder), ['C1', 'C2']);
    assert.equal(mended.standing[0].with, 'B');
    assert.equal(replyWasCut(early), false);
    assert.deepEqual(parseJsonReply('{"a":[{"b":1},{"b":2}}'), { a: [{ b: 1 }, { b: 2 }] });
    const cut = '```json\n{"events":[{"ref":"e1"}],"memories":[{"holder":"C1"},{"holder":"C2","summary":"Nora ]} held the';
    assert.deepEqual(parseJsonReply(cut), { events: [{ ref: 'e1' }], memories: [{ holder: 'C1' }] });
    assert.equal(replyWasCut(cut), true);
    assert.equal(replyWasCut('{"events":[]}'), false);
    assert.equal(parseJsonReply('I cannot do that.'), null);
    assert.equal(parseJsonReply('{"events'), null);
    // Right JSON, and brackets inside a text, stay as they are.
    assert.deepEqual(parseJsonReply('{"a":"x],{y","b":[[1],[2]]}'), { a: 'x],{y', b: [[1], [2]] });
});

test('a crowded scene may answer at greater length', () => {
    assert.equal(X.lightReplyBudget(1500, 4), 1500);
    assert.equal(X.lightReplyBudget(1500, 15), 2850);
});

test('the short lists are asked for before the long memories, and the shape stays JSON', () => {
    const all = X.lightSystem({ kin: true, standing: true, reputation: true, loops: true, deaths: true, dead: true });
    const shape = all.slice(all.indexOf('{"pronouns"'));
    const keys = Object.keys(JSON.parse(shape));
    for (const k of ['family', 'standing', 'reputation', 'loops', 'settled', 'deaths', 'returned']) assert.ok(keys.indexOf(k) > 0 && keys.indexOf(k) < keys.indexOf('memories'), k);
    assert.deepEqual(keys.slice(-4), ['memories', 'moments', 'learned', 'claims']);
    const empty = JSON.parse(/- Nothing worth keeping: (\{.*\})/.exec(all)[1]);
    assert.deepEqual(Object.keys(empty), keys.slice(1), 'the empty answer shows every list');
    assert.equal(X.lightSystem({}), X.LIGHT_SYSTEM);
});

test('a persona card that is the player: the view there already is gets asked about and moved on, never a second one', () => {
    const card = { id: 'card_byleth', name: 'Byleth', isPersona: true };
    const two = S.makeRoster([...cast.characters.filter(c => c.name !== 'Byleth'), card], cast.player);
    const s = S.emptyStore();
    const { rel } = S.setRelationshipState(s, 'c_rhea', P, { status: 'Secretly longing' }, { now: 1 });
    S.addRecord(s, 'event', { summary: 'Rhea and Byleth spoke.', participants: ['c_rhea', card.id], source }, { now: 5 });
    S.addRecord(s, 'moment', { from: 'c_rhea', to: card.id, text: 'Rhea kissed Byleth.', source }, { now: 5 });
    const pairs = X.checkPairs(s, { present: ['c_rhea', card.id], since: 2, roster: two });
    assert.deepEqual(pairs, [{ from: 'c_rhea', to: P }], 'one direction, never the player\'s own side');
    assert.match(X.buildCheckPrompt(s, { pairs, roster: two }).user, /Now: .*Secretly longing/);
    // Pairs kept from before this was so still go to the same view.
    X.applyCheck(s, { pairs: [{ id: 'R1', change: true, status: 'In love' }] }, { pairs: [{ from: 'c_rhea', to: card.id }], roster: two, read: read(s, 'check'), source });
    assert.deepEqual(s.relationships.map(r => [r.id, r.status, r.history.length]), [[rel.id, 'In love', 1]]);
});
