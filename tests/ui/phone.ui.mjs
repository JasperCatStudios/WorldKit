import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setup, baseline, leftovers } from './harness.mjs';

/*
 * The phone, as SillyTavern shows it. The phone draws itself with jQuery, which SillyTavern gives every extension, so the real
 * jQuery runs here too. Covered: the phone's settings (every switch, box and list, the invites box in each of its modes, the
 * texts from people who dislike you, gallery pictures and random pictures), and the phone itself on a computer and a phone:
 * a thread with an invite (Accept and Not now, a map pin) and one with a mission request, drawn once however often it is
 * redrawn, and answered by its buttons.
 */
const require = createRequire(import.meta.url);
const t = await setup({ device: 'desktop' });
{ const m = require('jquery'); const jq = typeof m.fn === 'object' ? m : m(t.window); globalThis.$ = globalThis.jQuery = t.window.$ = t.window.jQuery = jq; }
globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => '', json: async () => ({}) });
const errors = [];
const keep = (...a) => { const s = a.map(String).join(' '); if (!/workflow files unavailable/.test(s)) errors.push(s); };
const warn = console.warn; const fail = console.error; console.warn = keep; console.error = keep;
t.window.confirm = () => true;
const toasts = []; globalThis.toastr = t.window.toastr = { info: (m) => toasts.push(m), success: (m) => toasts.push(m), warning: (m) => toasts.push(m), error: (m) => toasts.push(m), clear() {} };

const { getSettings } = await t.load('src/settings.js');
getSettings().characters = [{ id: 'c1', name: 'Mira', color: '#4a7bd0' }, { id: 'c2', name: 'Dedue', color: '#6b8f4e' }, { id: 'c3', name: 'Annette', color: '#d08a4a' }];
const now = Date.now();
globalThis.__extSettings.sillynpc_phone = {
    enabled: true, current: 'Mira', active: { Mira: true, Dedue: true, Annette: true },
    threads: {
        Mira: [
            { who: 'user', name: 'You', text: 'Hi!', ts: now - 9000 },
            { who: 'char', name: 'Mira', text: 'Tea in the courtyard this afternoon?', ts: now - 8000, invite: { kind: 'activity', id: 'tea', label: 'Tea Time', icon: 'fa-mug-hot', place: { id: 'courtyard', name: 'Courtyard' }, state: 'open' } },
        ],
        Dedue: [{ who: 'char', name: 'Dedue', text: 'There is a job by the river. Will you come?', ts: now - 7000, invite: { kind: 'mission', id: 'missions', label: 'Bandits by the river', icon: 'fa-dungeon', place: null, state: 'open', offer: { name: 'Bandits by the river' } } }],
        Annette: [{ who: 'char', name: 'Annette', text: 'I saw what you did. Do not think I will forget it.', ts: now - 6000 }],
    },
};
const settingsHost = t.document.createElement('div'); settingsHost.id = 'extensions_settings'; t.document.body.append(settingsHost);
await t.load('modules/phone/phone.js');
const settle = async (ms = 300) => { for (let i = 0; i < 6; i++) { t.advance(ms / 6); await new Promise(r => setImmediate(r)); } };
await settle(3000);

const phone = () => globalThis.__extSettings.sillynpc_phone;
const $id = (id) => t.document.getElementById(id);
const layer = () => $id('rph-layer');
const shown = (el) => el && !el.hidden && el.style.display !== 'none' && !el.closest('[hidden]');
const change = (el, value) => { if (el.type === 'checkbox') el.checked = value; else el.value = value; t.fire(el, 'input'); t.fire(el, 'change'); };
/** Opens a contact by its tab, as a person does. */
const tabTo = async (name) => { const tab = layer().querySelector(`.rph-tab[data-id="${name}"]`); assert.ok(tab, `a tab for ${name}`); tab.click(); await settle(); };
const refresh = async () => { const { eventSource } = await t.load('../../../events.js'); await eventSource.emit('sillynpc-phone-refresh'); await settle(); };

test('the settings are drawn once, with the invites, dislike, gallery and random pictures boxes', () => {
    assert.equal(t.document.querySelectorAll('#rph-invites').length, 1);
    for (const id of ['rph-invites', 'rph-gallery-send', 'rph-random-pics', 'rph-nsfw', 'rph-rivals']) assert.ok($id(id), `#${id} is there`);
    assert.match($id('rph-invites').textContent, /Invites and mission requests/);
    assert.match($id('rph-invites').textContent, /Send one now/);
    assert.deepEqual(errors, []);
});

test('the invites box: each way they come shows its own fields, numbers are kept in range, ticks are saved', () => {
    const box = $id('rph-invites');
    const mode = $id('rph-inv-mode');
    const want = { random: ['rph-inv-random', 'rph-inv-day'], every: ['rph-inv-every', 'rph-inv-day'], manual: [], off: [] };
    for (const [m, fields] of Object.entries(want)) {
        change(mode, m);
        assert.equal(phone().invites.mode, m, `${m} is saved`);
        for (const id of ['rph-inv-random', 'rph-inv-every', 'rph-inv-day']) assert.equal(shown($id(id).parentElement), fields.includes(id), `${m}: ${id}`);
        const send = [...box.querySelectorAll('.menu_button')].find(b => /Send one now/.test(b.textContent));
        assert.equal(shown(send), m !== 'off', `${m}: Send one now`);
        assert.ok(box.querySelector('small.notes:not(:empty)'), `${m} says what it does`);
    }
    change(mode, 'every');
    change($id('rph-inv-every'), '3'); assert.ok(phone().invites.everyMinutes >= 10, 'too few minutes are raised'); assert.equal($id('rph-inv-every').value, String(phone().invites.everyMinutes));
    change($id('rph-inv-day'), '99'); assert.ok(phone().invites.perDay <= 20, 'too many a day are lowered');
    for (const label of box.querySelectorAll('label.checkbox_label')) {
        const tick = label.querySelector('input'); const was = tick.checked;
        change(tick, !was); change(tick, was);
    }
    assert.equal(t.document.querySelectorAll('#rph-invites').length, 1, 'still drawn once');
    assert.deepEqual(errors, []);
});

test('Send one now answers in words, also when nobody can write', async () => {
    change($id('rph-inv-mode'), 'manual');
    const send = [...$id('rph-invites').querySelectorAll('.menu_button')].find(b => /Send one now/.test(b.textContent));
    send.click(); await settle(); await settle();
    const said = $id('rph-invites').querySelectorAll('small.notes');
    assert.ok([...said].some(n => n.textContent && !/Asking/.test(n.textContent) && n.textContent.length > 10), 'a reason or a name is shown');
    assert.ok(!send.classList.contains('disabled'), 'the button can be pressed again');
    assert.deepEqual(errors, []);
});

test('texts from people who dislike you: the switch shows and hides its fields and is saved', () => {
    const row = $id('rph-rivals-row');
    change($id('rph-rivals'), false); assert.equal(phone().rivalTexts, false); assert.equal(row.style.display, 'none');
    change($id('rph-rivals'), true); assert.equal(phone().rivalTexts, true); assert.notEqual(row.style.display, 'none');
    change($id('rph-rival-min'), '2'); assert.ok(phone().rivalMinutes >= 10);
    change($id('rph-rival-day'), '50'); assert.ok(phone().rivalPerDay <= 20);
    assert.deepEqual(errors, []);
});

test('every other switch, box and list in the phone settings can be changed both ways without an error', () => {
    const skip = new Set(['rph-enabled', 'rph-wall-file']);
    const fields = [...settingsHost.querySelectorAll('input, select, textarea')].filter(f => f.id && !skip.has(f.id) && f.type !== 'file' && f.type !== 'password');
    assert.ok(fields.length > 30, `${fields.length} fields`);
    for (const f of fields) {
        if (f.type === 'checkbox') { const was = f.checked; change(f, !was); change(f, was); }
        else if (f.tagName === 'SELECT') { const was = f.value; for (const o of [...f.options].slice(0, 4)) change(f, o.value); change(f, was); }
        else if (f.type === 'number' || f.type === 'range') { const was = f.value; change(f, f.min || '1'); change(f, f.max || '99'); change(f, was); }
    }
    assert.equal(t.document.querySelectorAll('#rph-invites').length, 1, 'the boxes are not drawn twice');
    assert.equal(t.document.querySelectorAll('#rph-gallery-send').length, 1);
    assert.deepEqual(errors, []);
});

for (const device of ['desktop', 'phone']) {
    test(`${device}: an invite is drawn once, with Accept, Not now and a map pin, however often the phone redraws`, async () => {
        t.setDevice(device);
        await tabTo('Mira');
        for (let i = 0; i < 4; i++) await refresh();
        assert.ok(shown(layer()), 'the phone is on screen');
        const cards = layer().querySelectorAll('.rph-invite');
        assert.equal(cards.length, 1, 'one invite card');
        const card = cards[0];
        assert.match(card.textContent, /Invite/); assert.match(card.textContent, /Tea Time/);
        assert.ok(card.querySelector('.rph-inv-yes'), 'Accept'); assert.ok(card.querySelector('.rph-inv-no'), 'Not now');
        const pin = card.querySelector('.rph-pin'); assert.ok(pin, 'a map pin'); assert.match(pin.textContent, /Courtyard/); assert.ok(pin.title);
        assert.deepEqual(errors, []);
    });
}

test('the map pin says how to see the place when Explore is off', async () => {
    toasts.length = 0;
    layer().querySelector('.rph-pin').click(); await settle(); await settle();
    assert.ok(toasts.some(x => /Courtyard/.test(x) && /Explore/.test(x)), toasts.join(' | '));
    assert.deepEqual(errors, []);
});

test('Accept with Activities off says so and leaves the invite open; Not now answers it and adds your reply', async () => {
    toasts.length = 0;
    layer().querySelector('.rph-inv-yes').click(); await settle();
    assert.ok(toasts.some(x => /Activities/.test(x)), 'it says Activities is needed');
    assert.equal(phone().threads.Mira[1].invite.state, 'open');
    layer().querySelector('.rph-inv-no').click(); await settle(); await refresh();
    assert.equal(phone().threads.Mira[1].invite.state, 'no');
    assert.equal(layer().querySelector('.rph-inv-yes'), null, 'no buttons once answered');
    assert.match(layer().querySelector('.rph-invite').textContent, /You said not now/);
    assert.ok(phone().threads.Mira.some(m => m.who === 'user' && /Another time/.test(m.text)), 'your reply is in the thread');
    assert.equal(layer().querySelectorAll('.rph-invite').length, 1, 'still one card');
    assert.deepEqual(errors, []);
});

test('a mission request and a text from somebody who dislikes you draw in their own threads', async () => {
    await tabTo('Dedue');
    const card = layer().querySelector('.rph-invite');
    assert.ok(card, 'the mission request has a card'); assert.match(card.textContent, /Mission request/); assert.match(card.textContent, /Bandits by the river/);
    assert.equal(card.querySelector('.rph-pin'), null, 'no pin without a place');
    await tabTo('Annette');
    assert.equal(layer().querySelector('.rph-invite'), null, 'no invite under a plain text');
    assert.match(layer().textContent, /Do not think I will forget it/);
    assert.deepEqual(errors, []);
});

test('Contacts: everyone listed, search, mute, save and the unknown-number bar, and a profile with Call tied to text to speech', async () => {
    t.setDevice('desktop');
    const roster = () => $id('rph-roster-body');
    const row = (n) => [...roster().querySelectorAll('.rph-row')].find(r => r.querySelector(`.rph-toggle[data-name="${n}"]`));
    $id('rph-contacts').click(); await settle();
    assert.equal(roster().dataset.app, 'home', 'the drawer opens on the home screen');
    roster().querySelector('.rph-app[data-app="contacts"]').click(); await settle();
    assert.match(roster().textContent, /Contacts|Контакты/);
    assert.match(roster().textContent, /Online now: \d+ of 3/);
    for (const n of ['Mira', 'Dedue', 'Annette']) assert.ok(row(n), `${n} is listed`);
    assert.deepEqual(Object.keys(phone().saved).sort(), ['Annette', 'Dedue', 'Mira'], 'who had a conversation is saved the first time');
    const box = $id('rph-roster-search'); box.value = 'ded'; t.fire(box, 'input'); await settle();
    assert.ok(row('Dedue')); assert.equal(row('Mira'), undefined, 'search narrows the list');
    const box2 = $id('rph-roster-search'); box2.value = ''; t.fire(box2, 'input'); await settle();
    row('Annette').querySelector('.rph-toggle').click(); await settle();
    assert.equal(phone().muted.Annette, true, 'the switch mutes');
    assert.match(row('Annette').textContent, /Muted/);
    row('Annette').querySelector('.rph-toggle').click(); await settle();
    assert.equal(phone().muted.Annette, undefined, 'and unmutes');
    row('Dedue').querySelector('.rph-save-btn').click(); await settle();
    assert.equal(phone().saved.Dedue, undefined, 'the star takes Dedue out of contacts');
    assert.match(roster().textContent, /New numbers/);
    assert.match(roster().textContent, /\(555\) \d{3}-\d{4}/);
    await tabTo('Dedue');
    const bar = layer().querySelector('.rph-unknown-bar');
    assert.ok(bar, 'an unsaved number has the bar'); assert.match(bar.textContent, /Not in your contacts/);
    bar.querySelector('.rph-unk-save').click(); await settle();
    assert.equal(phone().saved.Dedue, true, 'Save on the bar saves');
    assert.equal(layer().querySelector('.rph-unknown-bar'), null, 'and the bar goes');
    phone().tts = false;
    $id('rph-contacts').click(); await settle(); if (!$id('rph-roster').classList.contains('visible')) { $id('rph-contacts').click(); await settle(); }
    row('Mira').querySelector('.rph-prof-btn').click(); await settle();
    const prof = roster().querySelector('.rph-prof');
    assert.ok(prof, 'the profile opens'); assert.match(prof.textContent, /Mira/);
    assert.equal(prof.querySelector('.rph-prof-call').disabled, true, 'Call needs text to speech');
    assert.match(prof.textContent, /Calling needs text to speech/);
    prof.querySelector('.rph-prof-fav').click(); await settle();
    assert.equal(phone().fav.Mira, true, 'favourite');
    phone().tts = true;
    roster().querySelector('.rph-prof-back').click(); await settle();
    row('Mira').querySelector('.rph-prof-btn').click(); await settle();
    assert.equal(roster().querySelector('.rph-prof-call').disabled, false, 'Call works with text to speech on');
    roster().querySelector('.rph-prof-back').click(); await settle();
    assert.ok(row('Mira').querySelector('.rph-fav-mark'), 'a favourite is starred in the list');
    assert.deepEqual(errors, []);
});

test('the home screen opens Buzz; Make posts now, a reply, a profile, Home and Messages all work', async () => {
    t.setDevice('desktop');
    const roster = () => $id('rph-roster-body');
    const drawer = () => $id('rph-roster');
    const answers = [];
    globalThis.__ctx.generateRawData = async () => answers.shift() || '';
    globalThis.__ctx.extractMessageFromData = (r) => r;
    phone().phoneApp = 'home';
    phone().onlineShare = 100;   // everybody online, so each name in the answer may post
    drawer().classList.remove('visible');
    $id('rph-contacts').click(); await settle();
    assert.equal(roster().dataset.app, 'home');
    const apps = [...roster().querySelectorAll('.rph-app')].map(b => b.dataset.app);
    assert.deepEqual(apps, ['messages', 'contacts', 'buzz']);
    assert.ok(roster().querySelector('.rph-app[data-app="buzz"] svg'), 'the bee icon is drawn');
    roster().querySelector('.rph-app[data-app="buzz"]').click(); await settle();
    assert.equal(roster().dataset.app, 'buzz');
    assert.match(roster().textContent, /Buzz/);
    assert.match(roster().textContent, /Nobody has posted yet/);
    answers.push('@Mira: Tea in the courtyard was lovely today.\n> @Dedue: It was.\n@Dedue: Training at dawn. Do not be late.\n@Nobody: not on the phone');
    roster().querySelector('.rph-buzz-make').click();
    for (let i = 0; i < 6 && !roster().querySelector('.rph-buzz-post'); i++) await settle();
    const posts = roster().querySelectorAll('.rph-buzz-post');
    assert.equal(posts.length, 2, roster().textContent.slice(0, 400));
    assert.equal(phone().buzz.posts.length, 2);
    assert.ok(!/Nobody: not/.test(roster().textContent), 'a name not on the phone does not post');
    const mira = [...posts].find(p => /courtyard/.test(p.textContent));
    mira.querySelector('.rph-buzz-react').click(); await settle();
    const bar = roster().querySelector('.rph-buzz-reactbar');
    assert.ok(bar, 'React opens the bar'); assert.equal(bar.querySelectorAll('.rph-buzz-pickr').length, 6, 'six reactions');
    bar.querySelector('[data-r="love"]').click(); await settle();
    assert.equal(phone().buzz.posts.find(p => p.by === 'Mira').mine, 'love', 'your reaction is kept');
    assert.equal(roster().querySelector('.rph-buzz-reactbar'), null, 'the bar closes');
    [...roster().querySelectorAll('.rph-buzz-post')].find(p => /courtyard/.test(p.textContent)).querySelector('.rph-buzz-open').click(); await settle();
    assert.match(roster().textContent, /Replies/); assert.match(roster().textContent, /It was\./);
    answers.push('> @Mira: Come again tomorrow.');
    const box = roster().querySelector('#rph-buzz-reply'); box.value = 'I loved it';
    roster().querySelector('.rph-buzz-replysend').click();
    for (let i = 0; i < 6 && !/Come again tomorrow/.test(roster().textContent); i++) await settle();
    assert.match(roster().textContent, /I loved it/); assert.match(roster().textContent, /Come again tomorrow/);
    roster().querySelector('.rph-buzz-back').click(); await settle();
    roster().querySelector('.rph-buzz-person[data-name="Dedue"]').click(); await settle();
    assert.match(roster().textContent, /Profile/); assert.match(roster().textContent, /Training at dawn/);
    const follow = roster().querySelector('.rph-buzz-follow'); const was = follow.getAttribute('aria-pressed') === 'true';
    follow.click(); await settle();
    assert.equal(phone().buzz.follow.Dedue, !was, 'follow toggles');
    roster().querySelector('.rph-buzz-hide').click(); await settle();
    assert.equal(phone().buzz.hidden.Dedue, true, 'hide their posts');
    roster().querySelector('.rph-buzz-back').click(); await settle();
    assert.ok(!/Training at dawn/.test(roster().textContent), 'hidden posts leave the feed');
    roster().querySelector('.rph-app-home').click(); await settle();
    assert.equal(roster().dataset.app, 'home');
    roster().querySelector('.rph-app[data-app="messages"]').click(); await settle();
    assert.equal(drawer().classList.contains('visible'), false, 'Messages closes the drawer');
    assert.ok($id('rph-buzz-set').querySelector('#rph-buzz-when'), 'the Buzz settings box is drawn');
    assert.deepEqual(errors, []);
});

test('Buzz: your own post with a picture from your gallery, and the reply is asked to react to it', async () => {
    const roster = () => $id('rph-roster-body');
    const drawer = () => $id('rph-roster');
    const { getPlayerCard } = await t.load('src/status-logic.js');
    getSettings().statusTracker ||= { playerStats: [], collections: [] };
    getPlayerCard().gallery = [{ id: 'gi_me1', file: '/user/images/world-kit-gallery/player_1.png', category: 'location', description: 'The lake at dawn' }];
    const asked = [];
    const answers = ['> @Mira: That lake is beautiful at dawn!\n> @Dedue: The lake looks calm.\n> @Annette: I want to see that lake!'];
    globalThis.__ctx.generateRawData = async (o) => { asked.push(o.prompt); return answers.shift() || ''; };
    delete phone().buzz.hidden.Dedue;
    phone().buzz.follow.Mira = true;
    phone().phoneApp = 'buzz';
    drawer().classList.remove('visible');
    $id('rph-contacts').click(); await settle();
    assert.equal(roster().dataset.app, 'buzz');
    roster().querySelector('.rph-buzz-write').click(); await settle();
    roster().querySelector('.rph-buzz-picpick').click(); await settle();
    const pick = roster().querySelector('.rph-buzz-pickone');
    assert.ok(pick, 'your gallery is offered'); assert.match(pick.getAttribute('aria-label'), /lake at dawn/);
    pick.click(); await settle();
    assert.ok(roster().querySelector('.rph-buzz-draftpic img'), 'the picked picture shows in the draft');
    const box = roster().querySelector('#rph-buzz-draft'); box.value = 'Morning walk'; t.fire(box, 'input');
    roster().querySelector('.rph-buzz-send').click();
    for (let i = 0; i < 6 && !asked.length; i++) await settle();
    await settle();
    const mine = phone().buzz.posts.find(p => p.by === 'You');
    assert.ok(mine, 'your post is kept'); assert.equal(mine.text, 'Morning walk');
    assert.equal(mine.pic, '/user/images/world-kit-gallery/player_1.png');
    assert.match(mine.picText, /lake at dawn/);
    assert.ok(asked.some(q => /\[picture: .*lake at dawn/i.test(q) && /react to it/.test(q)), 'the reply request carries the picture');
    assert.ok(mine.replies.length >= 1 && mine.replies.every(r => r.by !== 'You' && /lake/.test(r.text)), 'people who know you react to the picture');
    const post = [...roster().querySelectorAll('.rph-buzz-post')].find(a => /Morning walk/.test(a.textContent));
    assert.ok(post && post.querySelector('.rph-buzz-pic img'), 'the picture is drawn on your post');
    assert.deepEqual(errors, []);
});

test('Buzz: who reacted under a post, and all six reactions on a picture on a person\'s page', async () => {
    const roster = () => $id('rph-roster-body');
    const drawer = () => $id('rph-roster');
    const mira = phone().buzz.posts.find(p => p.by === 'Mira');
    mira.pic = '/user/images/world-kit-gallery/mira_1.png';
    mira.reactions = { Dedue: 'haha', Annette: 'love' };
    mira.mine = '';
    phone().phoneApp = 'buzz';
    drawer().classList.remove('visible');
    $id('rph-contacts').click(); await settle();
    const post = [...roster().querySelectorAll('.rph-buzz-post')].find(a => /courtyard/.test(a.textContent));
    assert.match(post.querySelector('.rph-buzz-likedby').textContent, /😂 Dedue, ❤️ Annette/);
    assert.match(post.querySelector('.rph-buzz-react').textContent, /2/);
    post.querySelector('.rph-buzz-person').click(); await settle();
    const tile = roster().querySelector('.rph-buzz-tile .rph-buzz-react');
    assert.ok(tile, 'a React button on the picture');
    tile.click(); await settle();
    roster().querySelector('.rph-buzz-reactbar [data-r="wow"]').click(); await settle();
    assert.equal(phone().buzz.posts.find(p => p.by === 'Mira').mine, 'wow', 'reacting to the picture reacts to its post');
    assert.match(roster().querySelector('.rph-buzz-tile .rph-buzz-react').textContent, /3/);
    roster().querySelector('.rph-buzz-tile .rph-buzz-react').click(); await settle();
    roster().querySelector('.rph-buzz-reactbar [data-r="wow"]').click(); await settle();
    assert.equal(phone().buzz.posts.find(p => p.by === 'Mira').mine, '', 'the same reaction again takes it back');
    assert.ok($id('rph-buzz-likes'), 'the random reactions switch is in the settings');
    assert.equal($id('rph-buzz-quick'), null, 'no switch for replies without AI');
    assert.deepEqual(errors, []);
});

test('the phone switched off and on draws one phone, and nothing it started keeps running once it is off', async () => {
    const before = await baseline(t);
    for (let i = 0; i < 3; i++) { change($id('rph-enabled'), false); await settle(); change($id('rph-enabled'), true); await settle(); }
    assert.equal(t.document.querySelectorAll('#rph-layer').length, 1);
    const left = await leftovers(t, before);
    // Fewer than before is fine (a timer that was waiting ran); more would be something left running.
    assert.ok(left.timers <= 0 && left.intervals <= 0 && left.frames <= 0 && left.listeners <= 0, JSON.stringify(left));
    assert.deepEqual(errors, []);
});

test.after(() => { console.warn = warn; console.error = fail; });
