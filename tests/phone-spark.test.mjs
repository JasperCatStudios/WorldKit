import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/phone-spark-core.js';
import { normalizeGalleryEntry, withDating, withNsfw, withCategory, datingPhotos } from '../src/gallery-core.js';

const fresh = () => { const s = S.normalizeSpark(null); return { s, c: S.chatState(s, 'chat', 1000) }; };

test('a like waits, a yes is a match with their first words, and a no is never told', () => {
    const { c } = fresh(); const a = S.personFor(c, 'Mira'); const b = S.personFor(c, 'Dedue');
    assert.equal(S.likeThem(a, { now: 5 }), 'waiting'); S.likeThem(b, { now: 5 });
    assert.deepEqual(S.waitingOf(['Mira', 'Dedue'], c).map(x => x.name).sort(), ['Dedue', 'Mira']);
    assert.equal(S.theyDecide(a, { yes: true, kind: 'fling', text: 'Bold.', now: 9 }), true);
    S.theyDecide(b, { yes: false, now: 9 });
    assert.deepEqual(S.matchesOf(['Mira', 'Dedue'], c).map(x => x.name), ['Mira']);
    assert.equal(a.thread[0].text, 'Bold.'); assert.equal(a.unread, 1);
    assert.equal(S.newsOf(['Mira', 'Dedue'], c), 1, 'the no counts as nothing');
    assert.equal(S.theyLike(b, { kind: 'fling' }), '', 'and they do not change their mind by themselves');
});

test('they like you, write first, and you answer', () => {
    const { c } = fresh(); const a = S.personFor(c, 'Mira'); const b = S.personFor(c, 'Dedue'); const all = ['Mira', 'Dedue'];
    assert.equal(S.theyLike(a, { kind: 'serious', now: 5 }), 'like'); assert.equal(S.likesOf(all, c).length, 1);
    assert.equal(S.likeThem(a, { now: 6 }), 'match');
    assert.equal(S.theyLike(b, { kind: 'friends', text: 'Hello.', now: 5 }), 'request'); assert.equal(S.requestsOf(all, c).length, 1);
    assert.equal(S.deckOf(all, c).length, 0, 'a request is answered under Likes, not swiped');
    assert.equal(S.acceptRequest(b, 8), true); assert.equal(b.match, 8); assert.equal(b.unread, 0);
});

test('passing hides them until brought back, and unmatching is for good', () => {
    const { c } = fresh(); const a = S.personFor(c, 'Mira');
    S.passThem(a); assert.deepEqual(S.deckOf(['Mira'], c), []); assert.equal(S.theyLike(a, { text: 'Hi' }), '');
    assert.equal(S.bringBack(c), 1); assert.deepEqual(S.deckOf(['Mira'], c), ['Mira']);
    S.likeThem(a); S.theyDecide(a, { yes: true, text: 'Hi' }); S.unmatch(a);
    assert.equal(a.thread.length, 0); assert.deepEqual(S.deckOf(['Mira'], c), []); assert.equal(S.bringBack(c), 0); assert.equal(S.theyLike(a, { text: 'Hi' }), '');
});

test('a date is answered only by the one who was asked, and one is open at a time', () => {
    const { c } = fresh(); const a = S.personFor(c, 'Mira');
    assert.equal(S.askDate(a, 'me', { kind: 'fling' }), null, 'not before a match');
    S.likeThem(a); S.theyDecide(a, { yes: true });
    S.askDate(a, 'me', { kind: 'fling', place: 'Tavern', when: 'tonight' }, 'Drinks?');
    assert.equal(S.answerDate(a, 'me', true), null, 'you cannot say yes for them');
    S.askDate(a, 'them', { kind: 'friends', place: 'Library', when: 'noon' });
    assert.equal(a.thread[0].date.state, 'no', 'the older question closes');
    assert.equal(S.answerDate(a, 'me', true).date.place, 'Library'); assert.equal(a.kind, 'friends');
    assert.match(S.sparkLine(a, 'Mira', 'Ann'), /Just friends · Library · noon/);
    assert.match(S.dateReport('Mira', 'Ann', S.agreedDate(a).date), /as friends.*at Library, noon.*not happened yet/s);
});

test('the answers of the model are read, and anything else is left out', () => {
    const names = ['Mira', 'Mira Vale', 'Dedue'];
    const d = S.parseDecisions('**@Mira Vale**: yes | casual fling | "You again."\n- Mira: no\n@Nobody: yes | fling | hi\nDedue: maybe', names);
    assert.deepEqual([...d], [['Mira Vale', { yes: true, kind: 'fling', text: 'You again.' }], ['Mira', { yes: false, kind: '', text: '' }]]);
    assert.deepEqual([...S.parseAdmirers('@Mira: pass\n@Dedue: message | friends | Do you cook?\n@Mira Vale: like | serious', names)], [['Dedue', { kind: 'friends', text: 'Do you cook?' }], ['Mira Vale', { kind: 'serious', text: '' }]]);
    assert.deepEqual(S.parseBios('@Mira: fling, friends | I bite.', names), { Mira: { bio: 'I bite.', kinds: ['fling', 'friends'] } });
    const c = S.parseChat('Mira: Fine.\nWear something warm.\n[DATE serious | The Pier | at dusk]', 'Mira');
    assert.deepEqual(c.texts, ['Fine.', 'Wear something warm.']); assert.deepEqual(c.date, { kind: 'serious', place: 'The Pier', placeId: '', when: 'at dusk' });
    assert.equal(S.parseChat('No thanks.\n[NO]', 'Mira').answer, 'no'); assert.equal(S.parseChat('[UNMATCH]', 'Mira').unmatch, true);
});

test('prompts say everybody is an adult, keep to words, and give no ages', () => {
    assert.match(S.SPARK_SYSTEM, /Everyone on Spark is an adult/); assert.match(S.SPARK_SYSTEM, /nothing sexually explicit/);
    assert.match(S.bioPrompt({ people: [{ name: 'Mira', card: 'x' }] }), /never says how old they are/);
    const p = S.chatPrompt({ person: { name: 'Mira', card: '' }, me: { name: 'Ann', kinds: [] }, thread: [{ who: 'me', text: 'Out?', date: { kind: 'fling', place: 'Pier', when: '', state: 'asked' } }] });
    assert.match(p, /\[YES\] or \[NO\]/); assert.doesNotMatch(p, /\[DATE/);
});

test('moves by themselves: the wait, the most a day, and enemies rarely', () => {
    const cfg = S.sparkSettings({ pace: 'custom', every: 10, perDay: 2 }); const st = { day: 'd', today: 0, lastAt: 1 };
    assert.equal(S.sparkDue(cfg, st, { now: 1 + 4 * 60000, day: 'd' }), false); assert.equal(S.sparkDue(cfg, st, { now: 1 + 16 * 60000, day: 'd' }), true);
    st.today = 2; assert.equal(S.sparkDue(cfg, st, { now: 1e9, day: 'd' }), false); assert.equal(S.sparkDue(cfg, st, { now: 1e9, day: 'e' }), true);
    assert.equal(S.sparkDue({ ...cfg, when: 'manual' }, st, { now: 1e9, day: 'e' }), false);
    let foe = 0; for (let i = 0; i < 400; i++) if (S.pickAdmirers([{ name: 'F', foe: true }, { name: 'A', friend: true }], { many: 1 })[0] === 'F') foe++;
    assert.ok(foe < 60, `${foe}`);
});

test('the store survives nonsense, a round trip and a rename', () => {
    assert.deepEqual(S.normalizeSpark('x').chats, {});
    const { s, c } = fresh(); S.theyLike(S.personFor(c, 'constructor'), { text: 'Hi', now: 5 }); s.bios.Mira = { bio: 'x', kinds: ['fling'] };
    assert.deepEqual(S.normalizeSpark(JSON.parse(JSON.stringify(s))), S.normalizeSpark(s));
    S.renameInSpark(s, 'constructor', 'Bo'); assert.equal(S.personIn(c, 'Bo').req, true); assert.equal(S.personIn(c, 'constructor'), null);
});

test('dating app photos: a mark on a gallery picture, never on an NSFW one', () => {
    const e = normalizeGalleryEntry({ file: '/user/images/a/b.png', category: 'selfie' });
    assert.equal('dating' in e, false, 'an unmarked picture is stored as before');
    const d = withDating(e, true); assert.equal(normalizeGalleryEntry(d).dating, true);
    assert.equal(withNsfw(d, true).dating, undefined, 'NSFW takes it off'); assert.equal(withDating(withNsfw(e, true), true).dating, undefined);
    assert.equal(withCategory(d, 'object').dating, true);
    assert.deepEqual(datingPhotos([e, d, { ...d, nsfw: true }]).length, 1);
});

test('presets set the pace; own numbers and older settings are kept', () => {
    assert.equal(S.sparkSettings(null).pace, 'regular');
    assert.equal(S.sparkSettings({ every: 200, perDay: 2 }).pace, 'custom', 'numbers changed before presets stay');
    const o = S.sparkSettings({ pace: 'often', every: 999, perDay: 1 }); assert.equal(o.every, S.SPARK_PACES.often.every); assert.equal(o.dates, 'often');
    assert.deepEqual(S.sparkSettings({ ...o, pace: 'custom' }), { ...o, pace: 'custom' }, 'own numbers start from the preset');
    const all = Object.values(S.SPARK_PACES); for (let i = 1; i < all.length; i++) assert.ok(all[i].every < all[i - 1].every && all[i].perDay > all[i - 1].perDay);
    const ask = (dates) => S.chatPrompt({ person: { name: 'Mira', card: '' }, me: { name: 'Ann' }, thread: [], dates });
    assert.match(ask('rare'), /Rarely, and only/); assert.match(ask('often'), /As soon as/); assert.match(ask('some'), /Only when it fits/);
});
