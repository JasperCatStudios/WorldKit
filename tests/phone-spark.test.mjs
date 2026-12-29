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

test('an invitation is read however the model writes it, and ordinary brackets stay words', () => {
    const date = (line) => { const r = S.parseChat(`Well.\n${line}`, 'Mira'); return r.date ? { k: r.date.kind, p: r.date.place, w: r.date.when, t: r.texts } : r.texts; };
    const pier = { k: 'serious', p: 'The Pier', w: '6:00 PM', t: ['Well.'] };
    for (const line of ['[serious | The Pier | 6:00 PM]', '[DATE serious | The Pier | 6:00 PM]', '[Serious date | The Pier | 6:00 PM]', '[DATE | serious | The Pier | 6:00 PM]', '[Date: serious | The Pier | 6:00 PM]',
        '(serious | The Pier | 6:00 PM)', '【serious | The Pier | 6:00 PM】', '{DATE serious | The Pier | 6:00 PM}', '<serious | The Pier | 6:00 PM>', '**[serious | The Pier | 6:00 PM]**', 'serious | The Pier | 6:00 PM', 'Mira: DATE serious | The Pier | 6:00 PM',
        '[serious | The Pier | 6:00 PM', '[KIND: serious | place: The Pier | when: 6:00 PM]', '[KIND serious | The Pier | 6:00 PM]', '[serious | 6:00 PM | The Pier]', '[The Pier | 6:00 PM | serious]', '[DATE serious, The Pier, 6:00 PM]',
        '[Serious date · The Pier · 6:00 PM]', '(asks for a date: Serious date · The Pier · 6:00 PM; not answered yet)', '[DATE serious date at The Pier | 6:00 PM]']) assert.deepEqual(date(line), pier, line);
    assert.deepEqual(date('[casual fling | tonight]'), { k: 'fling', p: '', w: 'tonight', t: ['Well.'] });
    assert.deepEqual(date('[Just friends | Library]'), { k: 'friends', p: 'Library', w: '', t: ['Well.'] });
    assert.deepEqual(date('[DATE | The Pier | at dusk]'), { k: '', p: 'The Pier', w: 'at dusk', t: ['Well.'] }, 'the kind is missing');
    assert.deepEqual(date('[serious | The Pier | after the council, if it ends]'), { k: 'serious', p: 'The Pier', w: 'after the council, if it ends', t: ['Well.'] });
    assert.deepEqual(date('Come. [serious | The Pier | 6:00 PM]'), { ...pier, t: ['Well.', 'Come.'] });
    for (const line of ['[serious]', '[I am serious about this | mostly]', '[date night at home]', '(date: tomorrow, I think)', '(serious, for once)', '[laughs]', '[Mira | Dedue | friends]', '[photo | of the pier | 6:00 PM]', 'We should stay friends | or not', 'Up-to-date | always', '...', '[dates | figs]'])
        assert.deepEqual(date(line), ['Well.', line], line);
    assert.deepEqual(date('[DATE]'), ['Well.'], 'an empty tag is dropped, as before');
    assert.deepEqual(date('[DATE KIND | place | when]'), ['Well.'], 'and so is the form copied out');
});

const matched = () => { const { c } = fresh(); const p = S.personFor(c, 'Mira'); S.likeThem(p, { now: 1 }); S.theyDecide(p, { yes: true, kind: 'serious', now: 2 }); return { c, p }; };
const PLAN = { kind: 'serious', place: 'The Pier', when: '6:00 PM' };

test('an old raw invitation becomes a card in its place, once, and nobody\'s answer is guessed', () => {
    const { p } = matched();
    S.say(p, 'them', 'I have a table.', { now: 3 }); S.say(p, 'them', '[serious | The Pier | 6:00 PM]', { now: 4 }); S.say(p, 'me', 'Fine, I will come.', { now: 5 }); S.say(p, 'them', 'Be on time.', { now: 6 });
    assert.equal(S.mendDates(p), 1); assert.equal(S.mendDates(p), 0);
    assert.deepEqual(p.thread.map(m => m.text), ['I have a table.', '', 'Fine, I will come.', 'Be on time.']);
    const d = p.thread[1].date; assert.equal(d.state, 'asked'); assert.equal(d.late, true); assert.equal(S.dateWords(d), 'Serious date · The Pier · 6:00 PM');
    assert.deepEqual(S.normalizePerson(JSON.parse(JSON.stringify(p))), S.normalizePerson(p));
    // two of them, and a real card after them: only the newest is open
    const q = matched().p; S.say(q, 'them', '[fling | Tavern | noon]', { now: 3 }); S.say(q, 'them', '[friends | Library]', { now: 4 }); S.mendDates(q);
    assert.deepEqual(q.thread.map(m => m.date.state), ['no', 'asked']); assert.equal(S.openDate(q).date.late, undefined);
    const r = matched().p; S.say(r, 'them', '[fling | Tavern | noon]', { now: 3 }); S.askDate(r, 'me', PLAN, '', { now: 4 }); S.mendDates(r);
    assert.deepEqual(r.thread.map(m => m.date.state), ['no', 'asked']); assert.equal(S.openDate(r).who, 'me');
    // the player's own words are theirs, and before a match nothing is a date
    const u = matched().p; S.say(u, 'me', '[serious | The Pier | 6:00 PM]', { now: 3 }); assert.equal(S.mendDates(u), 0);
    const { c } = fresh(); const v = S.personFor(c, 'Bo'); S.theyLike(v, { text: '[serious | The Pier | 6:00 PM]', now: 3 }); assert.equal(S.mendDates(v), 0);
    S.acceptRequest(v, 4); assert.equal(S.openDate(v).date.place, 'The Pier');
});

test('the next reply is asked to judge the player\'s words, only when there are some', () => {
    const { p } = matched(); const ask = () => S.chatPrompt({ person: { name: 'Mira', card: '' }, me: { name: 'Ann' }, thread: p.thread, places: ['The Pier'] });
    assert.match(ask(), /word DATE first.*\[DATE serious \| The Pier \| tonight at nine\]/s);
    S.askDate(p, 'them', PLAN, '', { now: 3 }); assert.doesNotMatch(ask(), /PLAYER YES/); assert.match(ask(), /must not ask the same again/);
    S.say(p, 'me', 'What should I wear?', { now: 4 }); assert.match(ask(), /\[PLAYER YES\].*\[PLAYER NO\].*put neither/s);
    S.answerDate(p, 'me', true); assert.doesNotMatch(ask(), /PLAYER YES/); assert.match(ask(), /agreed on a date: Serious date · The Pier.*\[DATE OFF\]/s);
    const a = (t) => { const r = S.parseChat(t, 'Mira'); return [r.player, r.answer, r.off, r.texts.join()]; };
    assert.deepEqual(a('Good.\n[PLAYER YES]'), ['yes', '', false, 'Good.']); assert.deepEqual(a('Oh.\n[Player: no]'), ['no', '', false, 'Oh.']);
    assert.deepEqual(a('Fine.\n[YES]'), ['', 'yes', false, 'Fine.']); assert.deepEqual(a('Sorry.\n[DATE OFF]'), ['', '', true, 'Sorry.']);
});

test('the story hears of a date once, and of its end only if it had heard of it', () => {
    const { c, p } = matched(); const out = () => { const n = S.storyNews(c); const t = S.newsText(n, 'Ann'); S.newsTold(n); return t; };
    S.askDate(p, 'them', PLAN, '', { now: 3 }); assert.equal(out(), '');
    const m = S.answerDate(p, 'me', true, { toStory: true }); assert.equal(S.tellDate(m.date), false, 'the button does not send it again');
    assert.match(out(), /agreed to meet: a serious date, at The Pier, 6:00 PM/); assert.equal(out(), ''); assert.equal(S.tellDate(m.date), false);
    assert.equal(S.callOff(p, m), true); assert.match(out(), /Serious date · The Pier · 6:00 PM\) is called off/); assert.equal(out(), '');
    // called off before it went: the story hears nothing of it
    S.askDate(p, 'me', { ...PLAN, place: 'Library' }, '', { now: 5 }); const b = S.answerDate(p, 'them', true, { toStory: true }); S.callOff(p, b); assert.equal(out(), '');
    // the switch off: only with the button
    S.askDate(p, 'me', { ...PLAN, place: 'Tower', when: 'noon' }, '', { now: 6 }); const t = S.answerDate(p, 'them', true); assert.equal(out(), ''); assert.equal(S.tellDate(t.date), true); assert.match(out(), /at Tower/); assert.equal(out(), '');
});

test('a changed plan takes the place of the one before it, told in one line', () => {
    const { c, p } = matched(); const out = () => { const n = S.storyNews(c); const t = S.newsText(n, 'Ann'); S.newsTold(n); return t; };
    S.askDate(p, 'them', PLAN, '', { now: 3 }); const a = S.answerDate(p, 'me', true, { toStory: true }); out();
    S.askDate(p, 'them', { ...PLAN, when: '8:00 PM' }, '', { now: 4 }); assert.equal(a.date.state, 'yes', 'the first stands until the second is agreed');
    const b = S.answerDate(p, 'me', true, { toStory: true, words: true }); assert.equal(a.date.state, 'no'); assert.equal(a.date.moved, 4);
    // undone before the story heard: the first stands, and nothing has to be said
    const copy = structuredClone(c); const q = copy.people.Mira; assert.equal(S.undoWords(q, S.agreedDate(q), { toStory: true }), true);
    assert.equal(S.agreedDate(q).date.when, '6:00 PM'); assert.equal(S.openDate(q).date.when, '8:00 PM'); assert.equal(S.newsText(S.storyNews(copy), 'Ann'), '');
    // called off before the story heard of the change: the plan it knows is the one that is off
    const copy2 = structuredClone(c); const r = copy2.people.Mira; S.callOff(r, S.agreedDate(r)); assert.match(S.newsText(S.storyNews(copy2), 'Ann'), /6:00 PM\) is called off/);
    const said = out(); assert.match(said, /8:00 PM.*takes the place of their earlier plan \(Serious date · The Pier · 6:00 PM\)/); assert.doesNotMatch(said, /called off/);
    S.undoWords(p, b, { toStory: true }); assert.match(out(), /at The Pier, 6:00 PM[^]*8:00 PM\) is called off/);
    // another place and another time is another date
    S.askDate(p, 'me', { kind: 'friends', place: 'Library', when: 'noon' }, '', { now: 9 }); S.answerDate(p, 'them', true); assert.equal(a.date.state, 'yes');
});

test('words can be undone, a button cannot, and an unmatch ends a date the story knew of', () => {
    const { c, p } = matched(); S.askDate(p, 'them', PLAN, '', { now: 3 });
    const m = S.answerDate(p, 'me', false, { words: true }); assert.equal(S.canUndo(p, m), true); S.undoWords(p, m); assert.equal(S.openDate(p), m);
    S.answerDate(p, 'me', true, { toStory: true }); assert.equal(S.canUndo(p, m), false);
    assert.equal(S.isRepeat(p, { kind: '', place: 'the pier', when: '' }), true); assert.equal(S.isRepeat(p, { ...PLAN, when: 'noon' }), false);
    S.newsTold(S.storyNews(c)); S.callOff(p, m, { words: true }); assert.equal(S.canUndo(p, m), true); S.undoWords(p, m); assert.equal(S.storyNews(c).length, 0, 'off and on again before a reply: nothing to say');
    S.unmatch(p, 9); assert.equal(S.sparkLine(p, 'Mira', 'Ann'), ''); const news = S.storyNews(c);
    assert.match(S.newsText(news, 'Ann'), /no longer matched.*has not happened yet, it is off/); S.newsTold(news); assert.deepEqual(p.thread, []);
    const w = matched(); S.askDate(w.p, 'them', PLAN, '', { now: 3 }); S.answerDate(w.p, 'me', true, { toStory: true }); S.unmatch(w.p); assert.deepEqual(S.storyNews(w.c), [], 'it had never heard of it');
});
