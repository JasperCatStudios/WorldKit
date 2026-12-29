import test from 'node:test';
import assert from 'node:assert/strict';
import { host, wait, put, freshChat, context } from './helpers/swipe-host.mjs';
import { CAST, BEFORE, USER, REPLY } from './fixtures/tea-room.mjs';
import { whoIsThere, newestText, copiedFrom } from '../src/cognition-there-core.js';
import * as St from '../src/cognition-store-core.js';
import { namedText, storyTextOf } from '../src/cognition-extract-core.js';

/**
 * Only what a scene shows changes how two people see each other, and nobody who is not there gets a view, a memory or a moment: the
 * real reader and check on a stand-in SillyTavern, over a crowded room (fixtures/tea-room.mjs) and a model that answers wrongly.
 */
const settings = await import('../src/settings.js');
settings.initSettings();
Object.assign(settings.getSettings(), { enabled: true, categories: ['Bleach', 'OC'], characters: CAST });
const cognition = await import('../src/cognition.js');
const extract = await import('../src/cognition-extract.js');
extract.initCognitionExtract();
Object.assign(cognition.cognitionSettings(), { enabled: true, sendStates: false, fixPronouns: false, emotions: false });

/** A model that hands a view to every pair it is asked about, as eager ones do; what it says the reading was is the test's. */
let reading = {}; let shown = () => ''; let asked = []; let light = '';
host.ask = async (key, system, user) => {
    if (!/judge how each/.test(system)) { light = user; return JSON.stringify(reading); }
    const pairs = [...user.matchAll(/^(R\d+): how (.+) sees (.+)\.$/gm)].map(m => ({ id: m[1], from: m[2], to: m[3] }));
    asked.push({ user, pairs: pairs.map(p => `${p.from} > ${p.to}`) });
    return JSON.stringify({ pairs: pairs.map(p => ({ id: p.id, change: true, status: 'Known associate', summary: `${p.from} knows ${p.to}.`, reason: `${p.from} is in the room with ${p.to}.`, shown: shown(p) })) });
};
const moment = (from, to, text) => ({ from, to, text });
let nth = 0;
async function scene(answer, { onList = [], reply = REPLY, pulled = false } = {}) {
    reading = answer; asked = [];
    await freshChat(`tea ${++nth}`);
    put(BEFORE); put(USER, { user: true });
    const id = put(reply);
    if (onList.length) context.chatMetadata.sillynpc_scene = { tick: 1, messageId: '0', seen: [], present: onList.map(name => ({ name, lastSeenTick: 0 })) };
    await extract.runLightPass(id, { pulled: true, quiet: true });
    await extract.runCheck(id, { quiet: true, pulled });
    return id;
}
const store = () => cognition.cognitionStore();
const name = (id) => cognition.cognitionRoster().nameOf(id);
const views = () => store().relationships.map(r => `${name(r.from)} > ${name(r.to)}`).sort();
const moments = () => store().moments.map(m => `${name(m.from)} > ${name(m.to)}`);
/** What the reader noted of the scene, with the mistakes of the report: an absent Kenta with a bond, an event and a memory. */
const REPORTED = {
    absent: [],
    events: [{ ref: 'e1', summary: 'Rangiku and Ichigo comfort Robin.', participants: ['Rangiku', 'Ichigo', 'P', 'Kenta'] },
        { ref: 'e2', summary: 'Everyone sits around the table.', participants: ['Rangiku', 'Ichigo', 'Ikkaku', 'Kisuke', 'Toshiro', 'P'] }],
    memories: [{ holder: 'Renji', title: "Robin's bravery", summary: 'Renji admires how Robin walked into the gate.' }, { holder: 'Kenta', summary: 'Kenta heard about the gate.' }],
    moments: [moment('Rangiku', 'P', "Rangiku warms Robin's hands."), moment('Ichigo', 'P', "Ichigo ruffles Robin's hair."), moment('Kenta', 'P', 'Kenta feels close to Robin.'), moment('Ichigo', 'Kenta', 'Ichigo misses Kenta.')],
    learned: [{ who: 'Kenta', event: 'e1', what: 'Robin was in the gate' }],
};

test('someone who is not in the scene gets no view, memory or moment, whatever the model says', async () => {
    for (const onList of [[], ['Kenta'], ['Kenta', 'Kisuke', 'Ikkaku']]) {
        shown = () => 'Both hands on it. Get warm before you start';
        await scene(REPORTED, { onList });
        assert.doesNotMatch(JSON.stringify([views(), moments(), store().memories, store().events, store().knowledge]), /Kenta|id-kenta/, `on the scene list: ${onList}`);
        assert.ok(!asked[0].pairs.some(p => /Kenta/.test(p)), 'nor is the model asked about it');
        assert.deepEqual(store().memories.map(m => name(m.holder)), ['Renji'], 'the others keep theirs');
        assert.match(light, /### NOT THERE[^#]*= Kenta/, 'the reader is told');
    }
});

/** Finishes a hunt with these people and lets its own check run. */
async function hunt(partners, day = '1', label = 'Hollow hunt') {
    asked = [];
    for (const partner of partners) cognition.recordActivity({ partner, label, grade: 'good', day, date: 'Monday' });
    await wait(4000);
}
const viewOf = (from) => store().relationships.find(r => r.from === `id-${from}`);
const HUNTED = (p) => `${p.from} shared Hollow hunt with Robin`;

test('an activity changes a bond as its own, never under a reply, and is taken back by itself', async () => {
    shown = HUNTED;
    const id = await scene({ events: [], moments: [] });
    await hunt(['Kenta', 'Renji']);
    assert.equal(asked.length, 1, 'one request for the whole activity');
    assert.deepEqual(views(), ['Kenta > Robin', 'Renji > Robin']);
    assert.deepEqual([viewOf('kenta').source.type, viewOf('kenta').source.label], ['activity', 'Hollow hunt']);
    assert.deepEqual(St.addedByMessage(store(), id), [], 'under no reply');
    asked = [];
    await extract.runCheck(put('⟦Kenta Morioka⟧ "I am back."'), { quiet: true });
    assert.deepEqual([asked.length, views().length], [0, 2], 'and no scene is asked about it');
    cognition.undoActivityBond(St.activityChanges(store(), viewOf('kenta').id)[0].key);
    assert.deepEqual(views(), ['Renji > Robin'], "Kenta's goes, Renji's stays");
    assert.ok(store().memories.some(m => name(m.holder) === 'Kenta'), 'the hunt is still remembered');
});

test('taking an activity back leaves what the story did before and after it', async () => {
    shown = () => 'For everybody. You walked into that thing';
    await scene({ events: [], moments: [moment('Ichigo', 'P', 'Ichigo ruffles hair.')] });
    cognition.changeCognition(s => { St.setRelationshipState(s, 'id-ichigo', cognition.currentPlayerId(), { status: 'Old friend' }, { source: { type: 'hand' } }); });
    shown = HUNTED; await hunt(['Ichigo', 'Renji']);
    assert.equal(viewOf('ichigo').status, 'Known associate');
    cognition.undoActivityBond(St.activityChanges(store(), viewOf('ichigo').id)[0].key);
    assert.equal(viewOf('ichigo').status, 'Old friend', 'back to what it was');
    // Renji's view was started by the hunt, and the story changed it since.
    const read = cognition.changeCognition((s) => {
        const r = St.beginRead(s, { key: '99:0', pass: 'check' });
        const { rel, before } = St.setRelationshipState(s, 'id-renji', cognition.currentPlayerId(), { status: 'Sworn friend' }, { source: { type: 'chat', messageId: 99, key: '99:0' } });
        St.noteChanged(r, rel.id, before);
        return r;
    });
    cognition.undoActivityBond(St.activityChanges(store(), viewOf('renji').id)[0].key);
    assert.equal(viewOf('renji').status, 'Sworn friend');
    assert.deepEqual(viewOf('renji').history, []);
    cognition.changeCognition(s => St.revertRead(s, read.key, 'check'));
    assert.equal(viewOf('renji'), undefined, 'and the reply that made it what it is takes it along');
});

test('with activities changing no bonds, nothing is asked and an old one colours no later check', async () => {
    cognition.cognitionSettings().activityBonds = false;
    shown = HUNTED;
    await scene({ events: [], moments: [] });
    await hunt(['Kenta', 'Ichigo']);
    assert.deepEqual([asked.length, views()], [0, []]);
    assert.equal(store().memories.length, 2, 'still remembered');
    reading = { events: [], moments: [moment('Ichigo', 'P', 'Ichigo waves.')] };
    const id = put('⟦Ichigo Kurosaki⟧ "Hey."\n\n⟦Kenta Morioka⟧ "Hey."');
    await extract.runLightPass(id, { pulled: true, quiet: true });
    await extract.runCheck(id, { quiet: true });
    cognition.cognitionSettings().activityBonds = true;
    assert.deepEqual(asked[0].pairs, ['Ichigo > Robin']);
    assert.doesNotMatch(asked[0].user, /Hollow hunt/);
    assert.deepEqual(views(), [], 'and it is no proof of anything');
});

test('checking a reply again keeps what two people went through before', async () => {
    shown = () => 'For everybody. You walked into that thing';
    const id = await scene({ events: [], moments: [moment('Ichigo', 'P', 'Ichigo ruffles hair.')] });
    await extract.runCheck(id, { quiet: true, force: true });
    assert.ok(store().moments.some(m => m.text === 'Ichigo ruffles hair.'));
    assert.deepEqual(views(), ['Ichigo > Robin']);
});

test('the check has its stray pronouns written with names too', async () => {
    const was = host.ask;
    host.ask = async (key, system, user) => {
        if (/You fix short notes/.test(system)) { asked.push({ user }); return JSON.stringify({ 1: "Rangiku held Robin's hands to calm Robin." }); }
        if (!/judge how each/.test(system)) return JSON.stringify(reading);
        return JSON.stringify({ pairs: [{ id: 'R1', change: true, status: 'Confidante', reason: "Rangiku held Robin's hands to calm her.", shown: 'Both hands on it. Get warm before' }] });
    };
    cognition.cognitionSettings().fixPronouns = true;
    await scene({ pronouns: { Rangiku: 'she' }, events: [], moments: [moment('Rangiku', 'P', "Rangiku warms Robin's hands.")] });
    cognition.cognitionSettings().fixPronouns = false; host.ask = was;
    assert.equal(asked.length, 1);
    assert.ok(store().moments.some(m => m.text === "Rangiku held Robin's hands to calm Robin."));
    assert.doesNotMatch(JSON.stringify(store().moments), /calm Rangiku/);
});

test('sharing a room makes no view; what passed between two people does', async () => {
    shown = () => 'Both hands on it. Get warm before you start';
    await scene(REPORTED, { onList: ['Kisuke', 'Ikkaku'] });
    assert.deepEqual(views(), ['Ichigo > Rangiku', 'Ichigo > Robin', 'Rangiku > Ichigo', 'Rangiku > Robin'], 'Kisuke and Ikkaku only sit at one table');
});

test('a change with no words of the story behind it is refused, and stays refused on a swipe back', async () => {
    shown = (p) => (p.from === 'Rangiku' ? 'Rangiku told Robin all about the captain and his bad dreams' : 'For everybody. You walked into that thing');
    const id = await scene(REPORTED);
    assert.deepEqual(views(), ['Ichigo > Rangiku', 'Ichigo > Robin']);
    const before = asked.length;
    await extract.runCheck(id, { quiet: true });
    assert.equal(asked.length, before, 'put back from what was kept');
    assert.deepEqual(views(), ['Ichigo > Rangiku', 'Ichigo > Robin']);
});

test('the check is sent the whole newest reply', async () => {
    shown = () => '';
    await scene(REPORTED);
    assert.ok(BEFORE.length > 5000, 'the message before it is a long one');
    assert.match(asked[0].user, /Both hands on it/);
    assert.match(asked[0].user, /never once been that brave/);
    assert.ok(asked[0].user.indexOf('For everybody. You') > 0);
});

test('a change nobody gave a reason for is told once, not as a moment too', async () => {
    const { applyCheck } = await import('../src/cognition-extract-core.js');
    const { emptyStore, makeRoster, beginRead } = await import('../src/cognition-store-core.js');
    const s = emptyStore(); const roster = makeRoster(CAST, { id: 'player:r', name: 'Robin' });
    const read = beginRead(s, { key: '1:0', pass: 'check', messageId: 1 });
    const out = applyCheck(s, { pairs: [{ id: 'R1', change: true, status: 'Respected ally' }] }, { pairs: [{ from: 'id-ichigo', to: 'player:r' }], roster, read, source: { type: 'chat', key: '1:0' } });
    assert.equal(out.changed.length, 1);
    assert.equal(s.moments.length, 0);
});

test('feelings about someone absent are kept when the scene shows them', async () => {
    const line = '⟦Renji Abarai⟧ (Kenta should have been here. I sent him away, and I would take it back tonight.)';
    shown = () => 'Kenta should have been here. I sent him away';
    await scene({ events: [], memories: [], moments: [moment('Renji', 'Kenta', 'Renji regrets sending Kenta away.')] }, { reply: `${REPLY}\n\n${line}` });
    assert.deepEqual(views(), ['Renji > Kenta'], "Renji's side changes, and Kenta's own does not");
});

test('a view that was due when somebody left is judged once they are back', async () => {
    shown = () => 'Ichigo ruffles hair';
    await scene({ events: [], moments: [moment('Ichigo', 'P', 'Ichigo ruffles hair.')] });
    assert.deepEqual(views(), ['Ichigo > Robin']);
    cognition.changeCognition((s) => { s.relationships.length = 0; for (const m of s.moments) m.created_at -= 1e9; });
    reading = { events: [], moments: [] }; asked = [];
    const id = put('⟦Ichigo Kurosaki⟧ "I am back."');
    await extract.runCheck(id, { quiet: true });
    assert.deepEqual(asked[0].pairs, ['Ichigo > Robin']);
    await wait(50);
});

test('there, or only talked about', () => {
    const rows = CAST.map(c => ({ id: c.id, name: c.name, aliases: c.aliases.map(a => a.pattern) }));
    const read = (t, opts) => { const r = whoIsThere(t, rows, opts); const n = (set) => [...set].map(x => x.slice(3)).sort().join(' '); return [n(r.there), n(r.named)]; };
    assert.deepEqual(read(storyTextOf(REPLY, CAST)), ['byakuya ichigo ikkaku kisuke rangiku renji rukia tessai toshiro yumichika', 'byakuya hiro ichigo ikkaku kisuke rangiku renji rukia tessai toshiro yumichika']);
    assert.deepEqual(read('⟦Rukia⟧ "Kenta would laugh at us."'), ['rukia', 'kenta rukia'], 'named in speech');
    assert.deepEqual(read("⟦Rukia⟧ (Kenta would laugh.)\n\nThe lamp from Hiro's shop burned low."), ['rukia', 'hiro kenta rukia'], 'in a thought, and by something that is theirs');
    assert.deepEqual(read("⟦Rukia⟧ \"Hush.\"\n\nRenji's shoulders dropped, and Tessai poured."), ['renji rukia tessai', 'renji rukia tessai'], 'there without a word');
    assert.deepEqual(read('[ 10:09 AM | Sunday | Urahara Shop | Clear ]\n\n⟦Rukia⟧ "Hush."'), ['rukia', 'rukia'], 'a place in the header');
    assert.deepEqual(read('The Urahara Shop was dark. ⟦Rukia⟧ "Hush."')[0], 'rukia', 'a place named after somebody');
    assert.deepEqual(read('⟦Rukia⟧ "Ask Kurosaki, not a Kuchiki."'), ['rukia', 'ichigo rukia'], 'a surname only one of them has');
    assert.deepEqual(read('She laughed and pulled the door shut.', { before: 'Rukia waited. "Where is Kenta?"' }), ['rukia', 'rukia'], 'with no speaker tags, "she" is who was there a moment ago');
    assert.deepEqual(read('⟦Renji⟧ "Shut the door."', { before: 'Rukia waited.' }), ['renji', 'renji'], 'with them, everybody is named');
    assert.deepEqual([...whoIsThere('⟦RUKIA⟧ "Look." Smoke rose over the roofs.', [{ id: 'r', name: 'Rose' }, { id: 'k', name: 'Rukia' }]).named], ['k'], 'a name that is a word too, and a tag in capitals');
    assert.deepEqual(whoIsThere('⟦Blue Hair⟧ "Boo."', [{ id: 'g', name: 'Grimmjow', regexes: ['blue.hair'] }]).there, new Set(['g']), 'a pattern for a name');
});

test('what does not fit is cut from the oldest end, and copied words are told from made-up ones', () => {
    assert.equal(newestText(['a'.repeat(500), 'b'.repeat(500)], 600).includes('b'.repeat(500)), true);
    assert.equal(newestText(['a'.repeat(500), 'b'.repeat(500)], 600), 'b'.repeat(500), 'a scrap of the one before it is no use');
    assert.equal(newestText(['x', `${'c'.repeat(900)}END`], 300).endsWith('END'), true);
    assert.ok(copiedFrom('“You walked into that thing, for everybody!”', REPLY));
    assert.ok(copiedFrom('he said you walked into that thing for everybody', REPLY), 'a word too many at the ends is no lie');
    assert.ok(!copiedFrom('Kisuke interacts with Ikkaku as part of the group', REPLY));
    assert.ok(!copiedFrom('', REPLY));
});

test('a pronoun is not given to one person while another it names could be meant', () => {
    const all = CAST.map(c => c.name).concat('Robin');
    const said = "Rangiku held Robin's hands to calm her.";
    assert.equal(namedText(said, ['Rangiku', 'Robin'], all, { genderOf: (n) => (n === 'Rangiku' ? 'f' : '') }).ok, false);
    assert.equal(namedText(said, ['Rangiku', 'Robin'], all, { genderOf: (n) => (n === 'Rangiku' ? 'f' : 'm') }).text, "Rangiku held Robin's hands to calm Rangiku.");
});
