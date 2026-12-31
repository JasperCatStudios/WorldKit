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
globalThis.CSS ||= { escape: (x) => String(x).replace(/[^\w-]/g, '\\$&') };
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
const tabTo = async (name) => { if (phone().phoneApp !== 'chat') { await app('messages'); layer().querySelector('.rph-conv').click(); await settle(); } const tab = layer().querySelector(`.rph-tab[data-id="${name}"]`); assert.ok(tab, `a tab for ${name}`); tab.click(); await settle(); };
/** Opens the phone's home screen, then an app, by their buttons. */
const app = async (id) => { $id('rph-homebtn').click(); await settle(); const b = $id('rph-roster-body').querySelector(`.rph-app[data-app="${id}"]`); assert.ok(b, `${id} is on the home screen`); b.click(); await settle(); };
const back = async () => { $id('rph-contacts').click(); await settle(); };
const heading = () => layer().querySelector('.rph-top-name').textContent;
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
    await app('contacts');
    assert.match(heading(), /Contacts|Контакты/);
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
    await app('contacts');
    row('Mira').querySelector('.rph-prof-btn').click(); await settle();
    const prof = roster().querySelector('.rph-prof');
    assert.ok(prof, 'the profile opens'); assert.match(prof.textContent, /Mira/);
    assert.equal(prof.querySelector('.rph-prof-call').disabled, true, 'Call needs text to speech');
    assert.match(prof.textContent, /Calling needs text to speech/);
    prof.querySelector('.rph-prof-fav').click(); await settle();
    assert.equal(phone().fav.Mira, true, 'favourite');
    phone().tts = true;
    await back();
    row('Mira').querySelector('.rph-prof-btn').click(); await settle();
    assert.equal(roster().querySelector('.rph-prof-call').disabled, false, 'Call works with text to speech on');
    await back();
    assert.ok(row('Mira').querySelector('.rph-fav-mark'), 'a favourite is starred in the list');
    assert.deepEqual(errors, []);
});

test('the home screen opens Buzz; Make posts now, a reply, a profile, Home and Messages all work', async () => {
    t.setDevice('desktop');
    const roster = () => $id('rph-roster-body');
    const answers = [];
    globalThis.__ctx.generateRawData = async () => answers.shift() || '';
    globalThis.__ctx.extractMessageFromData = (r) => r;
    phone().onlineShare = 100;   // everybody online, so each name in the answer may post
    $id('rph-homebtn').click(); await settle();
    assert.equal(roster().dataset.app, 'home');
    const apps = [...roster().querySelectorAll('.rph-app')].map(b => b.dataset.app);
    assert.deepEqual(apps, ['messages', 'contacts', 'buzz', 'spark']);
    assert.ok(roster().querySelector('.rph-app[data-app="buzz"] svg'), 'the bee icon is drawn');
    roster().querySelector('.rph-app[data-app="buzz"]').click(); await settle();
    assert.equal(roster().dataset.app, 'buzz');
    assert.equal(heading(), 'Buzz');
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
    await back();
    roster().querySelector('.rph-buzz-person[data-name="Dedue"]').click(); await settle();
    assert.equal(heading(), 'Profile'); assert.match(roster().textContent, /Training at dawn/);
    const follow = roster().querySelector('.rph-buzz-follow'); const was = follow.getAttribute('aria-pressed') === 'true';
    follow.click(); await settle();
    assert.equal(phone().buzz.follow.Dedue, !was, 'follow toggles');
    roster().querySelector('.rph-buzz-mute').click(); await settle();
    assert.equal(phone().buzz.hidden.Dedue, true, 'mute hides their posts');
    await back();
    assert.ok(!/Training at dawn/.test(roster().textContent), 'hidden posts leave the feed');
    $id('rph-homebtn').click(); await settle();
    assert.equal(roster().dataset.app, 'home');
    roster().querySelector('.rph-app[data-app="messages"]').click(); await settle();
    assert.equal(heading(), 'Messages'); assert.equal(roster().querySelectorAll('.rph-conv').length, 3, 'Messages lists the conversations, Annette back after unmuting');
    assert.ok($id('rph-buzz-set').querySelector('#rph-buzz-when'), 'the Buzz settings box is drawn');
    assert.deepEqual(errors, []);
});

test('Buzz: your own post with a picture from your gallery, and the reply is asked to react to it', async () => {
    const roster = () => $id('rph-roster-body');
    const { getPlayerCard } = await t.load('src/status-logic.js');
    getSettings().statusTracker ||= { playerStats: [], collections: [] };
    getPlayerCard().gallery = [{ id: 'gi_me1', file: '/user/images/world-kit-gallery/player_1.png', category: 'location', description: 'The lake at dawn' }];
    const asked = [];
    const answers = ['> @Mira: That lake is beautiful at dawn!\n> @Dedue: The lake looks calm.\n> @Annette: I want to see that lake!'];
    globalThis.__ctx.generateRawData = async (o) => { asked.push(o.prompt); return answers.shift() || ''; };
    delete phone().buzz.hidden.Dedue;
    phone().buzz.follow.Mira = true;
    await app('buzz');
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
    const mira = phone().buzz.posts.find(p => p.by === 'Mira');
    mira.pic = '/user/images/world-kit-gallery/mira_1.png';
    mira.reactions = { Dedue: 'haha', Annette: 'love' };
    mira.mine = '';
    await app('buzz');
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

test('the phone opens on its home screen, however it was left, and lives in one place', async () => {
    await tabTo('Mira');
    const btn = $id('rph-btn');
    btn.click(); await settle(); assert.equal(layer().style.display, 'none', 'the corner button puts it away');
    btn.click(); await settle();
    assert.equal(layer().style.display, ''); assert.equal($id('rph-roster-body').dataset.app, 'home'); assert.equal(phone().phoneApp, 'home');
    assert.ok(layer().contains($id('rph-roster')), 'the apps are inside the phone');
    assert.equal(t.document.querySelectorAll('#rph-roster').length, 1);
    layer().querySelector('#rph-min').click(); await settle(); assert.equal(layer().style.display, 'none', 'Minimize too');
    btn.click(); await settle();
    assert.deepEqual(errors, []);
});

for (const skin of ['arc', 'modern']) {
    test(`${skin}: every screen has Home, and Back goes one step`, async () => {
        phone().skin = skin; await refresh();
        const at = () => (layer().classList.contains('rph-inapp') ? $id('rph-roster-body').dataset.app : 'chat');
        await app('messages'); assert.equal(at(), 'messages');
        layer().querySelector('.rph-conv[data-id="Mira"]').click(); await settle(); assert.equal(at(), 'chat'); assert.equal(phone().openChat, 'Mira');
        await back(); assert.equal(at(), 'messages'); await back(); assert.equal(at(), 'home');
        await app('contacts'); layer().querySelector('.rph-prof-btn[data-name="Mira"]').click(); await settle(); assert.equal(heading(), 'Profile');
        layer().querySelector('.rph-prof-msg').click(); await settle(); assert.equal(at(), 'chat');
        await back(); assert.equal(heading(), 'Profile', 'back to the profile the chat was opened from'); await back(); assert.match(heading(), /Contacts|Контакты/); await back(); assert.equal(at(), 'home');
        await app('buzz'); layer().querySelector('.rph-buzz-person[data-name="Mira"]').click(); await settle(); assert.equal(heading(), 'Profile');
        layer().querySelector('.rph-buzz-msg').click(); await settle(); assert.equal(at(), 'chat');
        await back(); assert.equal(heading(), 'Profile'); await back(); assert.equal(heading(), 'Buzz'); await back(); assert.equal(at(), 'home');
        for (const id of ['messages', 'contacts', 'buzz']) { await app(id); $id('rph-homebtn').click(); await settle(); assert.equal(at(), 'home', `${id}: Home`); }
        assert.deepEqual(errors, []);
    });
}

test('a text while you are on another screen counts as new, in the list and on the home screen, and reading it clears it', async () => {
    $id('rph-homebtn').click(); await settle();
    phone().unread.Mira = 1; phone().threads.Mira.push({ who: 'char', name: 'Mira', text: 'Are you there?', ts: Date.now() });
    await refresh();
    assert.equal(layer().querySelector('.rph-app[data-app="messages"] .rph-app-badge').textContent, '1');
    const news = layer().querySelector('.rph-news .rph-conv'); assert.match(news.textContent, /Are you there\?/);
    news.click(); await settle(); assert.match($id('rph-stack').textContent, /Are you there\?/); assert.equal(phone().unread.Mira, undefined);
    await back(); assert.equal($id('rph-roster-body').dataset.app, 'home'); assert.equal(layer().querySelector('.rph-app-badge'), null);
});

test('what is half typed stays when something else happens, and another chat starts clean', async () => {
    const body = () => $id('rph-roster-body');
    await app('contacts');
    const box = $id('rph-roster-search'); box.focus(); box.value = 'mi'; t.fire(box, 'input'); await settle();
    phone().muted.Annette = true; await refresh(); assert.equal($id('rph-roster-search').value, 'mi'); assert.equal(t.document.activeElement.id, 'rph-roster-search', 'the cursor stays in the search');
    delete phone().muted.Annette;
    body().querySelector('.rph-cast-btn[data-name="Mira"]').click(); await settle();
    const ed = body().querySelector('.rph-castrow[data-name="Mira"] .rph-cast-in'); ed.closest('.rph-castrow').style.display = ''; ed.value = 'half a prompt'; phone().fav.Mira = true; await refresh();
    assert.ok(ed.isConnected && ed.value === 'half a prompt', 'an open editor is not redrawn');
    delete phone().fav.Mira;
    await app('buzz'); body().querySelector('.rph-buzz-write').click(); await settle();
    const draft = body().querySelector('#rph-buzz-draft'); draft.value = 'half a post'; t.fire(draft, 'input'); draft.setSelectionRange(4, 4);
    phone().buzz.posts.unshift({ id: 'x1', by: 'Mira', text: 'Just now', pic: '', picText: '', ts: Date.now(), sc: null, chat: '', mine: '', reactions: {}, replies: [] });
    await refresh();
    assert.match(body().textContent, /Just now/); const again = body().querySelector('#rph-buzz-draft');
    assert.equal(again.value, 'half a post'); assert.equal(t.document.activeElement, again); assert.equal(again.selectionStart, 4);
    // the cursor is never pulled out of the story's own box
    const story = t.document.createElement('textarea'); t.document.body.append(story); story.focus(); phone().buzz.posts[0].text = 'Edited'; await refresh();
    assert.equal(t.document.activeElement, story); story.remove();
    await back(); assert.match(body().querySelector('.rph-buzz-write').textContent, /half a post/, 'closed, the words wait');
    [...body().querySelectorAll('.rph-buzz-open')].find(b => b.dataset.id === 'x1').click(); await settle();
    const reply = $id('rph-buzz-reply'); reply.value = 'half a reply'; t.fire(reply, 'input'); phone().buzz.posts[0].reactions = { Dedue: 'love' }; await refresh();
    assert.equal($id('rph-buzz-reply').value, 'half a reply');
    const was = globalThis.__ctx.chatId; const { eventSource } = await t.load('../../../events.js');
    globalThis.__ctx.chatId = 'another chat'; await eventSource.emit('CHAT_CHANGED'); await settle();
    assert.equal(heading(), 'Buzz', 'the post of the other chat is not left open'); assert.doesNotMatch(body().textContent, /half a post/);
    globalThis.__ctx.chatId = was; await eventSource.emit('CHAT_CHANGED'); await settle();
    assert.match(body().textContent, /half a post/, 'and it waits in its own chat');
    assert.deepEqual(errors, []);
});

test('Buzz: mute and block from a post and a reply, the list that undoes them, and older hidden and muted people', async () => {
    const body = () => $id('rph-roster-body'); const now2 = Date.now();
    const more = async (where) => { where.querySelector('.rph-buzz-more').click(); await settle(); };
    const kept = phone().buzz.posts; phone().buzz.hidden = { Dedue: true }; phone().muted = {}; phone().active.Annette = true;   // hidden by the version before
    phone().buzz.posts = [
        { id: 'm1', by: 'Mira', text: 'Tea at four', pic: '', picText: '', ts: now2, sc: null, chat: '', mine: '', reactions: { Dedue: 'love', Annette: 'wow' }, replies: [{ by: 'Dedue', text: 'I will come', ts: 5 }, { by: 'Annette', text: 'Not me', ts: 5 }] },
        { id: 'm2', by: 'Annette', text: 'Hm.', pic: '', picText: '', ts: now2 - 9, sc: null, chat: '', mine: '', reactions: {}, replies: [] }];
    await app('buzz');
    const post = () => [...body().querySelectorAll('.rph-buzz-post')].find(p => /Tea at four/.test(p.textContent));
    assert.doesNotMatch(post().textContent, /Dedue/, 'somebody hidden before is muted now: no reaction of theirs'); assert.match(post().querySelector('.rph-buzz-open').textContent, /1/, 'and their reply is not counted');
    post().querySelector('.rph-buzz-open').click(); await settle();
    assert.doesNotMatch(body().textContent, /I will come/); assert.match(body().textContent, /Not me/);
    // block from a reply: the post stays open, they are gone everywhere, and off Messages
    await more([...body().querySelectorAll('.rph-buzz-reply')].find(r => /Not me/.test(r.textContent)));
    assert.match(body().querySelector('.rph-buzz-menu').textContent, /Muted in Contacts/);
    body().querySelector('.rph-buzz-menu .rph-buzz-block').click(); await settle();
    assert.equal(phone().muted.Annette, true); assert.equal(heading(), 'Post'); assert.doesNotMatch(body().textContent, /Not me|Annette/);
    // mute the writer of the open post: back to the feed
    await more(post()); body().querySelector('.rph-buzz-menu .rph-buzz-mute').click(); await settle();
    assert.equal(heading(), 'Buzz'); assert.equal(body().querySelectorAll('.rph-buzz-post').length, 0); assert.equal(phone().muted.Mira, undefined, 'a mute on Buzz leaves the texts alone');
    body().querySelector('.rph-buzz-offlink').click(); await settle(); assert.equal(heading(), 'Muted and blocked');
    const rows = () => [...body().querySelectorAll('.rph-buzz-meetrow')].map(r => r.querySelector('.rph-buzz-meetname').textContent);
    assert.deepEqual(rows(), ['AnnetteBlocked', 'DedueMuted', 'MiraMuted']);
    for (const n of ['Annette', 'Dedue', 'Mira']) { body().querySelector(`.rph-buzz-undo[data-name="${n}"]`).click(); await settle(); }
    assert.match(body().textContent, /Nobody is muted or blocked/); assert.deepEqual(phone().buzz.hidden, {}); assert.deepEqual(phone().muted, {});
    await back(); assert.equal(body().querySelectorAll('.rph-buzz-post').length, 2, 'their posts are back'); assert.match(post().textContent, /Dedue/);
    await app('messages'); assert.ok(body().querySelector('.rph-conv[data-id="Annette"]'), 'and so is the conversation, in Messages'); assert.ok(phone().threads.Annette.length);
    // the person's page: muted, then blocked, then one press takes back both
    await app('buzz'); post().querySelector('.rph-buzz-person').click(); await settle();
    body().querySelector('.rph-buzz-mute').click(); await settle(); assert.match(body().textContent, /They can still text you/); assert.doesNotMatch(body().textContent, /Tea at four/);
    body().querySelector('.rph-buzz-block').click(); await settle(); assert.equal(phone().muted.Mira, true); assert.equal(phone().buzz.hidden.Mira, undefined); assert.equal(body().querySelector('.rph-buzz-msg'), null);
    body().querySelector('.rph-buzz-undo').click(); await settle(); assert.match(body().textContent, /Tea at four/);
    // a stranger, neither saved nor followed, is asked to answer your post
    const asked = []; globalThis.__ctx.generateRawData = async (o) => { asked.push(o.prompt); return '> @Mira: Lovely.\n> @Dedue: Yes.\n> @Annette: Fine.'; };
    const saved = phone().saved; phone().saved = {}; const follow = phone().buzz.follow; phone().buzz.follow = { Mira: false, Dedue: false, Annette: false };
    await app('buzz'); body().querySelector('.rph-buzz-write').click(); await settle(); assert.match(body().textContent, /Anyone who is online may reply/);
    const d = body().querySelector('#rph-buzz-draft'); d.value = 'Hello all'; t.fire(d, 'input'); body().querySelector('.rph-buzz-send').click();
    for (let i = 0; i < 6 && !phone().buzz.posts[0].replies.length; i++) await settle();
    assert.equal(phone().buzz.posts[0].text, 'Hello all'); assert.equal(phone().buzz.posts[0].replies.length, 2, 'two strangers answered');
    phone().saved = saved; phone().buzz.follow = follow; phone().buzz.posts = kept;
    $id('rph-homebtn').click(); await settle();
    assert.deepEqual(errors, []);
});

test('the Buzz home page before any post, with and without an AI: who is online, who to follow, and a way to post', async () => {
    const body = () => $id('rph-roster-body');
    const posts = phone().buzz.posts; const follow = phone().buzz.follow; phone().buzz.posts = []; phone().buzz.follow = { Mira: false, Dedue: false, Annette: true }; phone().buzz.hidden = {};
    globalThis.__ctx.onlineStatus = 'no_connection'; phone().profileId = '';
    await app('buzz');
    assert.equal(body().querySelectorAll('.rph-buzz-post').length, 0, 'no made-up posts');
    assert.equal(body().querySelectorAll('.rph-buzz-now').length, 3, 'everyone online');
    assert.equal(body().querySelectorAll('.rph-buzz-followone').length, 2);
    assert.match(body().textContent, /need an AI/); assert.equal(body().querySelector('.rph-buzz-make').disabled, true);
    body().querySelector('.rph-buzz-followone[data-name="Mira"]').click(); await settle(); assert.equal(phone().buzz.follow.Mira, true);
    assert.deepEqual([...body().querySelectorAll('.rph-buzz-followone')].map(b => b.textContent).sort(), ['Follow', 'Following'], 'the row stays where it was, marked');
    globalThis.__ctx.onlineStatus = 'Valid'; await refresh();
    assert.doesNotMatch(body().textContent, /need an AI/); assert.equal(body().querySelector('.rph-buzz-make').disabled, false);
    body().querySelector('.rph-buzz-prompt .rph-buzz-person').click(); await settle(); assert.equal(heading(), 'Your page');
    phone().buzz.posts = posts; phone().buzz.follow = follow;
    $id('rph-homebtn').click(); await settle();
    assert.deepEqual(errors, []);
});

test('Buzz: follow from a post, a reply, the ... box and the people page, and circles followed by themselves', async () => {
    const body = () => $id('rph-roster-body'); const now3 = Date.now(); const q = (s) => body().querySelector(s);
    const { getSettings: gs } = await t.load('src/settings.js');
    const { cognitionSettings } = await t.load('src/cognition.js');
    const kept = structuredClone({ buzz: phone().buzz, saved: phone().saved, muted: phone().muted }); const name = globalThis.__ctx.name1;
    const cog = cognitionSettings(); const was = { enabled: cog.enabled, circles: cog.circles }; Object.assign(cog, { enabled: true, circles: true });
    const member = (key, more = {}) => ({ key, role: '', ...more });
    const people = [{ key: 'n:you', name }, { key: 'c:c1', id: 'c1', name: 'Mira' }, { key: 'c:c2', id: 'c2', name: 'Dedue' }, { key: 'c:c3', id: 'c3', name: 'Annette' }];
    gs().worldKin = { '': { people, circles: [
        { id: 'k1', name: 'Rowing Club', members: [member('n:you'), member('c:c1'), member('c:c3', { secret: true })] },
        { id: 'k2', name: 'Night Hand', secret: true, members: [member('n:you'), member('c:c2')] }] } };
    phone().saved = {}; phone().muted = {};
    phone().buzz = { ...phone().buzz, follow: {}, hidden: {}, passed: {}, cfg: { ...phone().buzz.cfg, circles: true }, posts: [
        { id: 'f1', by: 'Dedue', text: 'New boots', pic: '', picText: '', ts: now3, sc: null, chat: '', mine: '', reactions: {}, replies: [{ by: 'Annette', text: 'Nice', ts: 5 }] },
        { id: 'f2', by: 'Mira', text: 'Early row', pic: '', picText: '', ts: now3 - 9, sc: null, chat: '', mine: '', reactions: {}, replies: [] }] };
    const postOf = (words) => [...body().querySelectorAll('.rph-buzz-post')].find(p => p.textContent.includes(words));
    await app('buzz');
    // a post: one press, undone by a second, and no button for somebody a circle follows
    assert.equal(postOf('Early row').querySelector('.rph-buzz-quick'), null, 'Mira is followed already');
    assert.doesNotMatch(body().textContent, /Night Hand/, 'a secret circle is never named');
    const quick = () => postOf('New boots').querySelector('.rph-buzz-quick');
    assert.equal(quick().textContent, 'Follow'); quick().click(); await settle();
    assert.equal(phone().buzz.follow.Dedue, true); assert.equal(quick().textContent, 'Following');
    quick().click(); await settle(); assert.equal('Dedue' in phone().buzz.follow, false, 'a second press leaves no trace');
    // the ... box says why, and unfollows for good
    postOf('Early row').querySelector('.rph-buzz-more').click(); await settle();
    assert.match(q('.rph-buzz-menu').textContent, /Unfollow Mira.*In Rowing Club with you/);
    // a reply
    postOf('New boots').querySelector('.rph-buzz-open').click(); await settle();
    q('.rph-buzz-reply .rph-buzz-quick[data-name="Annette"]').click(); await settle(); assert.equal(phone().buzz.follow.Annette, true);
    await back(); assert.equal(heading(), 'Buzz');
    assert.equal(body().querySelectorAll('.rph-buzz-folklink').length, 1, 'one button for the list'); assert.ok(q('.rph-buzz-folklink').compareDocumentPosition(q('.rph-buzz-post')) & 4, 'above the posts');
    // the people page: labels, search without drawing again, the switch
    q('.rph-buzz-folklink').click(); await settle(); assert.equal(heading(), 'People');
    const row = (n) => [...body().querySelectorAll('.rph-buzz-folkrow')].find(r => r.querySelector(`.rph-buzz-fol[data-name="${n}"]`));
    assert.equal(body().querySelectorAll('.rph-buzz-folkrow').length, 3, 'each person once');
    assert.match(row('Mira').textContent, /In Rowing Club with you.*Following/); assert.doesNotMatch(row('Annette').textContent, /Rowing Club/, 'a secret member is not given away');
    assert.match(row('Dedue').textContent, /Follow$/); assert.doesNotMatch(body().textContent, /Night Hand/);
    const box = $id('rph-buzz-find'); box.focus(); box.value = 'ded'; t.fire(box, 'input'); await refresh();
    assert.equal($id('rph-buzz-find'), box, 'the box being typed in is left alone'); assert.equal(row('Mira').hidden, true); assert.equal(row('Dedue').hidden, false);
    row('Dedue').querySelector('.rph-buzz-fol').click(); await settle();
    assert.equal($id('rph-buzz-find').value, 'ded'); assert.equal(row('Mira').hidden, true, 'the search stays'); assert.equal(phone().buzz.follow.Dedue, true);
    const box2 = $id('rph-buzz-find'); box2.value = 'zzz'; t.fire(box2, 'input'); assert.equal(q('.rph-buzz-nofolk').hidden, false); box2.value = ''; t.fire(box2, 'input');
    q('.rph-buzz-auto').click(); await settle();
    assert.equal(phone().buzz.cfg.circles, false); assert.equal($id('rph-buzz-circles').checked, false, 'the settings box follows'); assert.match(row('Mira').textContent, /Follow$/);
    change($id('rph-buzz-circles'), true); await settle(); assert.equal(q('.rph-buzz-auto').getAttribute('aria-checked'), 'true'); assert.match(row('Mira').textContent, /Following/);
    // leaving the circle ends it; a follow made by hand stays
    const club = () => gs().worldKin[''].circles.find(c => c.name === 'Rowing Club'); const all = club().members;
    club().members = all.filter(m => m.key !== 'c:c1'); await refresh(); assert.match(row('Mira').textContent, /Follow$/); assert.match(row('Dedue').textContent, /Following/);
    club().members = all; await refresh(); assert.match(row('Mira').textContent, /Following/);
    // Cognition's circles off
    cognitionSettings().circles = false; await refresh(); assert.match(row('Mira').textContent, /Follow$/); assert.match(q('.rph-buzz-auto').textContent, /Needs Cognition/); assert.match(row('Dedue').textContent, /Following/);
    cognitionSettings().circles = true; await refresh(); assert.match(row('Mira').textContent, /Following/);
    // muted in Contacts and let back: not followed again
    await app('contacts');
    const mute = () => q('.rph-toggle[data-name="Mira"]'); mute().click(); await settle(); mute().click(); await settle(); assert.equal(phone().muted.Mira, undefined);
    await app('buzz'); q('.rph-buzz-folklink').click(); await settle(); assert.match(row('Mira').textContent, /Follow$/);
    // a profile says why
    phone().buzz.passed = {}; await refresh(); row('Mira').querySelector('.rph-buzz-meetname').click(); await settle();
    assert.match(q('.rph-buzz-why').textContent, /Followed for you: In Rowing Club with you/);
    q('.rph-buzz-follow').click(); await settle(); assert.equal(phone().buzz.follow.Mira, false); assert.equal(q('.rph-buzz-why'), null);
    delete gs().worldKin; Object.assign(cognitionSettings(), was); Object.assign(phone(), kept);
    $id('rph-homebtn').click(); await settle();
    assert.deepEqual(errors, []);
});

test('the phone switched off and on draws one phone, and nothing it started keeps running once it is off', async () => {
    await settle(60000);   // the phone's own minute checks have all begun
    const before = await baseline(t);
    for (let i = 0; i < 3; i++) { change($id('rph-enabled'), false); await settle(); change($id('rph-enabled'), true); await settle(); }
    assert.equal(t.document.querySelectorAll('#rph-layer').length, 1);
    const left = await leftovers(t, before);
    // Fewer than before is fine (a timer that was waiting ran); more would be something left running.
    assert.ok(left.timers <= 0 && left.intervals <= 0 && left.frames <= 0 && left.listeners <= 0, JSON.stringify(left));
    assert.deepEqual(errors, []);
});

test.after(() => { console.warn = warn; console.error = fail; });

test('life photos: the settings, a post on Buzz with one, the daily limit, and a failure that leaves the words', async () => {
    const roster = () => $id('rph-roster-body');
    const calls = []; let works = true; const before = globalThis.fetch;
    globalThis.fetch = async (url, o) => {
        if (!/nanogpt\/generate|images\/upload/.test(String(url))) return before(url, o);
        const body = JSON.parse(o.body); calls.push([String(url), body]);
        if (/generate/.test(url)) return works ? { ok: true, status: 200, json: async () => ({ image: '/9j/4AAQ' }) } : { ok: false, status: 500, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => ({ path: `user/images/${body.ch_name}/${body.filename}` }) };
    };
    const quiet = console.info; console.info = () => {};
    try {
        const on = $id('rph-life-on'); assert.ok(on && !on.checked, 'off at first');
        assert.ok(!shown($id('rph-life-day').closest('.rph-row').parentElement), 'the rest is hidden while off');
        change(on, true); assert.equal(phone().lifePhotos.enabled, true); assert.ok(shown($id('rph-life-day').closest('.rph-row').parentElement));
        change($id('rph-life-day'), '500'); assert.equal(phone().lifePhotos.perDay, 100);
        change($id('rph-life-day'), '2');
        const answers = []; const asked = [];
        globalThis.__ctx.generateRawData = async (o) => { asked.push(JSON.stringify(o)); return answers.shift() || ''; };
        globalThis.__ctx.extractMessageFromData = (r) => r;
        phone().onlineShare = 100; delete phone().buzz.hidden.Dedue; delete phone().muted?.Dedue;
        const make = async (answer) => { answers.push(answer); await app('buzz'); $id('rph-buzz-make-now').click(); for (let i = 0; i < 4; i++) await settle(); };
        await make('@Dedue: The kettle gave up. [photo: a cracked kettle on an iron stove]');
        assert.match(asked.at(-1), /\[photo:/, 'the request offers photos');
        const p = phone().buzz.posts.find(x => /kettle gave up/.test(x.text));
        assert.ok(p, 'the post is up'); assert.ok(!/photo:/.test(p.text));
        assert.match(p.pic, /^\/user\/images\/worldkit-life\/life-.*\.jpg$/); assert.equal(p.picText, 'a cracked kettle on an iron stove');
        assert.equal(calls[0][1].model, 'z-image-turbo'); assert.match(calls[0][1].prompt, /No people/);
        const art = [...roster().querySelectorAll('.rph-buzz-post')].find(a => /kettle gave up/.test(a.textContent));
        assert.ok(art.querySelector('.rph-buzz-pic img'), 'the photo is on the post'); assert.equal(phone().lifeState.count, 1);

        works = false; await make('@Dedue: Rain again. [photo: rain on a yard]');
        const q = phone().buzz.posts.find(x => /Rain again/.test(x.text));
        assert.ok(q && !q.pic, 'the words stay without a photo'); assert.equal(phone().lifeState.count, 1, 'a failure is not counted');
        assert.ok(!/photo is loading/.test(roster().textContent)); assert.match($id('rph-life').textContent, /The last one failed/);
        const n = calls.length; works = true; await make('@Dedue: Still raining. [photo: a puddle]');
        assert.equal(calls.length, n, 'nothing is drawn by itself for an hour after a failure');
        assert.ok(!/\[photo:/.test(asked.at(-1)));
        assert.deepEqual(errors, []);
    } finally { globalThis.fetch = before; console.info = quiet; change($id('rph-life-on'), false); }
});

test('life photos: an unprompted text with one shows the photo, and can be taken again', async () => {
    const before = globalThis.fetch; let made = 0;
    globalThis.fetch = async (url, o) => {
        if (/nanogpt\/generate/.test(url)) return { ok: true, status: 200, json: async () => ({ image: '/9j/4AAQ' }) };
        if (/images\/upload/.test(url)) return { ok: true, status: 200, json: async () => ({ path: `user/images/worldkit-life/shot${++made}.jpg` }) };
        return before(url, o);
    };
    try {
        change($id('rph-life-on'), true); change($id('rph-life-day'), '30');
        phone().lifeState = {};
        phone().threads.Dedue.push({ who: 'char', name: 'Dedue', text: '[sent a photo: a pot of red flowers by a greenhouse door] They opened today.', ts: Date.now(), life: true, wkKept: true });
        await refresh(); await tabTo('Dedue');
        const hole = layer().querySelector('.rph-photo.can-gen'); assert.ok(hole, 'a photo not drawn yet can be drawn, with the phone\'s own pictures off');
        hole.click(); for (let i = 0; i < 3; i++) await settle();
        const m = phone().threads.Dedue.at(-1); assert.equal(m.gen, '/user/images/worldkit-life/shot1.jpg');
        assert.ok(layer().querySelector('img[src="/user/images/worldkit-life/shot1.jpg"]'), 'it shows');
        const again = layer().querySelector('.rph-photo-redo'); assert.ok(again); again.click(); for (let i = 0; i < 3; i++) await settle();
        assert.equal(phone().threads.Dedue.at(-1).gen, '/user/images/worldkit-life/shot2.jpg');
        assert.equal(phone().lifeState.count, 2); assert.deepEqual(errors, []);
    } finally { globalThis.fetch = before; change($id('rph-life-on'), false); }
});

test('life photos: the phone writes a text by itself, asks for a photo with it, and draws only a photo with nobody in it', async () => {
    const before = globalThis.fetch; let drawn = 0; const asked = [];
    globalThis.fetch = async (url, o) => {
        if (/nanogpt\/generate/.test(url)) { drawn++; return { ok: true, status: 200, json: async () => ({ image: '/9j/4AAQ' }) }; }
        if (/images\/upload/.test(url)) return { ok: true, status: 200, json: async () => ({ path: 'user/images/worldkit-life/own.jpg' }) };
        return before(url, o);
    };
    let answer = '';
    globalThis.__ctx.generateRawData = async (o) => { asked.push(JSON.stringify(o)); return answer; };
    globalThis.__ctx.extractMessageFromData = (r) => r;
    const s = phone(); const kept = { threads: s.threads, state: s.state };
    const run = async (said) => {
        answer = said; const old = Date.now() - 5 * 86400000;
        s.state = {}; s.lifeState = {}; s.threads = { Dedue: [{ who: 'user', name: 'You', text: 'See you.', ts: old }] };
        for (let i = 0; i < 4 && s.threads.Dedue.length < 2; i++) await settle(61000);
        for (let i = 0; i < 3; i++) await settle();
        return s.threads.Dedue.slice(1);
    };
    try {
        Object.assign(s, { initiative: true, quietFrom: 0, quietTo: 0, onlineShare: 100, rivalTexts: false }); s.muted = { Mira: true, Annette: true };
        s.randomPictures.enabled = false; s.galleryPictures.enabled = false;
        change($id('rph-life-on'), true); change($id('rph-life-chance'), '100');
        let got = await run('Dedue: [sent a photo: a pot of red flowers by a greenhouse door] They opened today.');
        assert.ok(got.length, 'the phone wrote by itself'); assert.match(asked.at(-1), /photo you just took/);
        assert.equal(got[0].life, true); assert.equal(got[0].gen, '/user/images/worldkit-life/own.jpg'); assert.equal(drawn, 1);
        got = await run('Dedue: [sent a photo: a selfie in the greenhouse] Here.');
        assert.ok(got.length); assert.ok(!got[0].life); assert.equal(drawn, 1, 'a selfie is not drawn by this');
        change($id('rph-life-chance'), '0'); asked.length = 0;
        got = await run('Dedue: Dinner is ready.');
        assert.ok(got.length); assert.ok(!/photo you just took/.test(asked.at(-1)));
        assert.deepEqual(errors, []);
    } finally { globalThis.fetch = before; Object.assign(s, kept); s.muted = {}; change($id('rph-life-on'), false); }
});

test('Spark: only ticked adults, a like answered, a chat, a date and a block', async () => {
    t.setDevice('desktop');
    const roster = () => $id('rph-roster-body');
    const answers = []; const asked = [];
    globalThis.__ctx.generateRawData = async (o) => { asked.push(JSON.stringify(o)); return answers.shift() || ''; };
    const until = async (re) => { for (let i = 0; i < 12 && !re.test(roster().textContent); i++) await settle(); assert.match(roster().textContent, re); };
    const press = async (what, name) => { const b = [...roster().querySelectorAll(`[data-do="${what}"]`)].find(x => !name || x.dataset.name === name); assert.ok(b, `${what} ${name || ''} is there: ${roster().textContent.slice(0, 300)}`); b.click(); await settle(); };
    await app('spark');
    assert.equal(roster().dataset.app, 'spark'); assert.match(roster().textContent, /is not ticked as an adult/);
    assert.equal(roster().querySelector('[data-do="join"]'), null, 'no join screen');
    change(roster().querySelector('[data-me-adult]'), true); await settle();
    assert.match(roster().textContent, /Nobody is on Spark yet/, 'nobody is there until ticked');
    await press('adults');
    const boxes = [...roster().querySelectorAll('[data-adult]')]; assert.ok(boxes.length >= 3); assert.ok(boxes.every(b => !b.checked));
    for (const n of ['Mira', 'Dedue']) change(boxes.find(b => b.dataset.adult === n), true);
    assert.equal(getSettings().characters.find(c => c.name === 'Mira').apps?.spark, true, 'the tick is the Spark switch in the Apps tab'); assert.equal(getSettings().characters.find(c => c.name === 'Annette').apps?.spark, undefined);
    answers.push('@Mira: fling, friends | I bake at midnight.\n@Dedue: friends | I garden.\n@Annette: fling | not here');
    [...roster().querySelectorAll('[data-tab="deck"]')][0].click(); await settle();
    await until(/bake at midnight|I garden/);
    assert.ok(!asked.some(a => /### Annette/.test(a)), 'somebody without the tick is never in a prompt');
    // like both, with a decision asked for by hand
    const first = roster().querySelector('.rph-spk-card').dataset.name; const other = first === 'Mira' ? 'Dedue' : 'Mira';
    await press('like', first); await press('pass', other);
    assert.match(roster().textContent, /everyone for now/);
    roster().querySelector('[data-tab="likes"]').click(); await settle();
    answers.push(`@${first}: yes | fling | Took you long enough.`);
    await press('decide'); for (let i = 0; i < 8 && !/You matched with/.test($id('rph-layer').textContent); i++) await settle();
    assert.match(layer().querySelector('.rph-notice').textContent, new RegExp(`You matched with ${first}`), 'a notification tells of the match');
    roster().querySelector('[data-tab="chats"]').click(); await settle(); await until(/Took you long enough/);
    await press('chat', first); assert.match(roster().textContent, /Took you long enough/);
    // a date the other way round: asked out in the chat, accepted, and on its way to the story
    answers.push('Then come out with me.\n[DATE fling | The Pier | at nine]');
    const box = roster().querySelector('#rph-spk-draft'); change(box, 'Hello you'); await press('send'); await until(/asked you out/);
    assert.match(roster().textContent, /Casual fling · The Pier · at nine/);
    answers.push('Good.'); await press('dateyes'); await until(/You have a date with/); await until(/Good\./);
    assert.match(roster().textContent, /hears of it with its next reply/); assert.equal(roster().querySelector('[data-do="tell"]'), null, 'it goes to the story by itself');
    // and the player asks
    await press('ask'); [...roster().querySelectorAll('.rph-spk-kind')].find(b => b.dataset.kind === 'serious').click(); await settle();
    change(roster().querySelector('#rph-spk-place'), 'Library'); answers.push('Not yet.\n[NO]'); await press('senddate'); await until(/This date is off/);
    await press('menu'); await press('block', first);
    assert.equal(phone().muted[first], true); assert.ok(!roster().textContent.includes(first), 'gone from the chats');
    delete phone().muted[first];
    $id('rph-homebtn').click(); await settle();
    assert.deepEqual(errors, []);
});

for (const device of ['desktop', 'phone']) {
    test(`${device}: Spark's date card: one from an old chat, drawn once, answered, undone and called off, and nothing typed is lost`, async () => {
        t.setDevice(device);
        const roster = () => $id('rph-roster-body'); const all = (q) => [...roster().querySelectorAll(q)];
        const waiting = []; let calls = 0;
        globalThis.__ctx.generateRawData = () => { calls++; return new Promise(r => waiting.push(r)); };
        const press = async (what) => { const b = roster().querySelector(`[data-do="${what}"]`); assert.ok(b, `${what} is there: ${roster().textContent.slice(0, 400)}`); b.click(); await settle(); };
        const answer = async (text) => { for (let i = 0; i < 12 && !waiting.length; i++) await settle(); assert.ok(waiting.length, 'somebody is asked'); waiting.shift()(text); for (let i = 0; i < 4; i++) await settle(); };
        const mira = getSettings().characters.find(c => c.name === 'Mira'); mira.adult = true;
        await app('spark'); const tick = roster().querySelector('[data-me-adult]'); if (tick) { change(tick, true); await settle(); }
        while (waiting.length) await answer('');
        const line = (who, text, i) => ({ who, text, ts: Date.now() - 9000 + i, sc: null });
        phone().spark.chats[String(globalThis.__ctx.chatId)] = { day: '', today: 0, lastAt: Date.now(), people: { Mira: { me: 'like', them: 'like', kind: 'serious', ask: false, req: false, match: 5, gone: false, unread: 0, ts: Date.now(),
            thread: [line('them', '[serious | The Pier | 6:00 PM]', 1), line('me', 'Fine, I will come.', 2), line('them', 'Be on time.', 3)] } } };
        const open = async () => { roster().querySelector('[data-tab="chats"]').click(); await settle(); await press('chat'); };
        await open(); for (let i = 0; i < 4; i++) await refresh();
        assert.equal(all('.rph-spk-date').length, 1, 'one card'); assert.equal(all('.rph-spk-open').length, 1, 'and one question by the message box'); assert.doesNotMatch(roster().textContent, /\[serious/);
        // a yes in words, while something else is being typed
        const box = () => roster().querySelector('#rph-spk-draft');
        change(box(), 'I said yes, did I not?'); await press('send'); change(box(), 'And another'); box().focus(); box().setSelectionRange(3, 3);
        await answer('So you did.\n[PLAYER YES]');
        assert.equal(calls >= 1, true); assert.match(roster().textContent, /You have a date with Mira/); assert.match(roster().textContent, /Counted as a yes/);
        assert.equal(box().value, 'And another', 'what is typed stays'); assert.equal(t.document.activeElement, box()); assert.equal(box().selectionStart, 3); change(box(), '');
        await press('undo'); assert.match(roster().textContent, /Mira asked you out/); assert.equal(all('.rph-spk-open').length, 1);
        // the button: once, however often the page was drawn and the app left
        await app('spark'); await open();
        const before = calls; await press('dateyes'); assert.equal(calls, before, 'an old invitation is settled without a request');
        assert.equal(all('.rph-spk-date').length, 1); assert.equal(all('.rph-spk-open').length, 0); assert.equal(all('[data-do="calloff"]').length, 1);
        // the story takes it, and the open card says so by itself
        const { eventSource } = await t.load('../../../events.js');
        if (device === 'desktop') { getSettings().enabled = true; (await t.load('src/result-runtime.js')).initResultInjection(); }
        globalThis.__ctx.chat.push({ name: 'Story', is_user: false, mes: `The story goes on (${device}).`, send_date: String(Date.now()) });   // another turn
        await eventSource.emit('GENERATION_STARTED', 'normal', {}, false); await settle();
        assert.match(roster().textContent, /The story knows about it/);
        const said = phone().spark.chats[String(globalThis.__ctx.chatId)].people.Mira.thread.length;
        await press('calloff'); assert.equal(calls, before + 1); await answer('A pity.');
        assert.equal(phone().spark.chats[String(globalThis.__ctx.chatId)].people.Mira.thread.length, said + 2, 'called off once');
        assert.match(roster().textContent, /This date is off/); assert.match(roster().textContent, /hears with its next reply that it is off/);
        $id('rph-homebtn').click(); await settle(); t.setDevice('desktop');
        assert.deepEqual(errors, []);
    });
}

test('Spark settings: a preset for how often, and own numbers', () => {
    const pace = $id('rph-spark-pace'); const row = $id('rph-spark-every').closest('.rph-row'); const cfg = () => phone().spark.cfg;
    assert.equal(pace.value, 'regular'); assert.equal(row.style.display, 'none');
    change(pace, 'often'); assert.equal(cfg().every, 20); assert.equal(cfg().dates, 'often'); assert.match($id('rph-spark-set').textContent, /every 20 minutes, at most 12 times a day/);
    change(pace, 'custom'); assert.equal(row.style.display, ''); assert.equal($id('rph-spark-every').value, '20');
    change($id('rph-spark-every'), '33'); change($id('rph-spark-dates'), 'rare'); assert.equal(cfg().every, 33); assert.equal(cfg().dates, 'rare');
    const story = $id('rph-spark-story'); assert.equal(story.checked, true, 'dates go to the story by themselves'); change(story, false); assert.equal(cfg().toStory, false); change(story, true); assert.equal(cfg().toStory, true);
    change($id('rph-spark-when'), 'manual'); assert.equal(pace.parentElement.style.display, 'none'); assert.equal(row.style.display, 'none');
    change($id('rph-spark-when'), 'random'); change(pace, 'regular'); assert.equal(cfg().every, 45);
    assert.deepEqual(errors, []);
});

test('Buzz: somebody with Buzz switched off in their Apps tab is not in Find people, and their posts are hidden', async () => {
    t.setDevice('phone');
    const { setAppOn } = await t.load('src/character-apps-core.js');
    const dedue = getSettings().characters.find(c => c.name === 'Dedue');
    phone().muted = {};
    phone().buzz = { ...phone().buzz, hidden: {}, posts: [
        { id: 'z1', by: 'Dedue', text: 'Weeding again', pic: '', picText: '', ts: Date.now(), sc: null, chat: '', mine: '', reactions: {}, replies: [] },
        { id: 'z2', by: 'Mira', text: 'Morning row', pic: '', picText: '', ts: Date.now() - 5, sc: null, chat: '', mine: '', reactions: {}, replies: [] }] };
    const body = () => $id('rph-roster-body');
    const names = () => [...body().querySelectorAll('.rph-buzz-folkrow .rph-buzz-fol')].map(b => b.dataset.name);
    await app('buzz');
    assert.match(body().textContent, /Weeding again/);
    body().querySelector('.rph-buzz-findtop').click(); await settle();
    assert.ok(names().includes('Dedue'), 'on Buzz until switched off');
    setAppOn(dedue, 'buzz', false); await refresh();
    assert.ok(!names().includes('Dedue'), 'not in Find people');
    assert.ok(names().includes('Mira'));
    await app('buzz');
    assert.doesNotMatch(body().textContent, /Weeding again/, 'their posts are hidden');
    assert.match(body().textContent, /Morning row/);
    setAppOn(dedue, 'buzz', true); await refresh();
    assert.match(body().textContent, /Weeding again/, 'back when switched on');
    t.setDevice('desktop');
    assert.deepEqual(errors, []);
});

test('Buzz: your own page shows your portrait, and lists your posts however busy the feed is', async () => {
    const body = () => $id('rph-roster-body');
    const { getPlayerCard } = await t.load('src/status-logic.js');
    getSettings().statusTracker ||= { playerStats: [], collections: [] };
    const card = getPlayerCard(); const wasUrl = card.imageUrl;
    const kept = phone().buzz;
    const npc = (i) => ({ id: `q${i}`, by: i % 2 ? 'Mira' : 'Dedue', text: `Chatter ${i}`, pic: '', picText: '', ts: Date.now() - 100 - i, sc: null, chat: 'chat-1', mine: '', reactions: {}, replies: [] });
    // your post from before this version (no persona on it), under 200 posts by other people
    phone().buzz = { ...kept, hidden: {}, posts: [...Array.from({ length: 200 }, (_, i) => npc(i)), { id: 'me1', by: 'You', text: 'My first post', pic: '', picText: '', ts: Date.now() - 99999, sc: null, chat: 'chat-1', mine: '', reactions: {}, replies: [] }] };
    phone().muted = {};
    card.imageUrl = '';
    await app('buzz');
    assert.ok(body().querySelector('.rph-buzz-prompt .rph-ava-npc'), 'no portrait yet: the first letter of your name');
    card.imageUrl = '/user/images/world-kit-gallery/reina.png'; await refresh();
    const myImg = (el) => el?.querySelector('img.rph-ava')?.getAttribute('src');
    assert.equal(myImg(body().querySelector('.rph-buzz-prompt')), '/user/images/world-kit-gallery/reina.png', 'your portrait beside "What\'s on your mind?"');
    assert.equal(phone().buzz.posts.find(p => p.id === 'me1').pk, 'default_user.png', 'your older post is marked as yours');
    // people post a lot: your post stays
    globalThis.__ctx.generateRawData = async () => '@Mira: Rowing at noon.\n@Dedue: Weeding again.';
    globalThis.__ctx.extractMessageFromData = (r) => r; phone().onlineShare = 100; globalThis.__ctx.onlineStatus = 'Valid';
    body().querySelector('.rph-buzz-make').click();
    for (let i = 0; i < 6 && !/Rowing at noon/.test(body().textContent); i++) await settle();
    assert.match(body().textContent, /Rowing at noon/);
    assert.ok(phone().buzz.posts.some(p => p.id === 'me1'), 'new posts by others did not push yours out');
    body().querySelector('.rph-buzz-prompt .rph-buzz-person').click(); await settle();
    assert.equal(heading(), 'Your page');
    assert.equal(myImg(body().querySelector('.rph-buzz-bigava')), '/user/images/world-kit-gallery/reina.png', 'your portrait on your page');
    assert.match(body().querySelector('.rph-buzz-who').textContent, /1 post\b/);
    const mine = [...body().querySelectorAll('.rph-buzz-post')];
    assert.equal(mine.length, 1); assert.match(mine[0].textContent, /My first post/);
    assert.equal(myImg(mine[0]), '/user/images/world-kit-gallery/reina.png', 'and on your post');
    // a new post of yours carries your persona and shows on your page at once
    await back(); body().querySelector('.rph-buzz-write').click(); await settle();
    const d = body().querySelector('#rph-buzz-draft'); d.value = 'Second one'; t.fire(d, 'input');
    globalThis.__ctx.generateRawData = async () => '> @Mira: Nice one.'; body().querySelector('.rph-buzz-send').click();
    for (let i = 0; i < 6 && !/Nice one/.test(body().textContent); i++) await settle();
    assert.equal(phone().buzz.posts[0].pk, 'default_user.png');
    body().querySelector('.rph-buzz-prompt .rph-buzz-person').click(); await settle();
    assert.match(body().querySelector('.rph-buzz-who').textContent, /2 posts/);
    card.imageUrl = wasUrl; phone().buzz = kept;
    $id('rph-homebtn').click(); await settle();
    assert.deepEqual(errors, []);
});

for (const device of ['desktop', 'phone']) {
    test(`${device}: New group in Messages: name it, tick people, Create opens the group chat`, async () => {
        t.setDevice(device);
        phone().skin = 'modern'; await refresh();
        const roster = () => $id('rph-roster-body');
        const at = () => (layer().classList.contains('rph-inapp') ? roster().dataset.app : 'chat');
        const create = () => roster().querySelector('.rph-ng-create');
        const tick = async (n) => { const box = roster().querySelector(`.rph-ng-tick[data-who="${n}"]`); assert.ok(box, `${n} can be ticked`); box.checked = !box.checked; t.fire(box, 'change'); await settle(); };
        const name = `Study ${device}`;
        await app('messages');
        assert.ok(roster().querySelector('.rph-newchat'), 'New message is still there');
        roster().querySelector('.rph-newgroup').click(); await settle();
        assert.equal(heading(), 'New group');
        assert.equal(roster().querySelectorAll('.rph-ng-person').length, 3, 'everyone on the phone can be picked');
        assert.equal(create().disabled, true, 'nothing to make yet');
        assert.match(roster().querySelector('.rph-ng-status').textContent, /name/);
        const box = $id('rph-ng-name'); box.value = name; t.fire(box, 'input'); await settle();
        assert.equal(create().disabled, true, 'a name alone is not a group');
        await tick('Mira');
        assert.match(roster().querySelector('.rph-ng-status').textContent, /at least 2/);
        await tick('Dedue');
        assert.equal(create().disabled, false, 'a name and two people');
        await refresh();
        assert.equal($id('rph-ng-name').value, name, 'a redraw keeps the name');
        assert.equal(roster().querySelectorAll('.rph-ng-tick:checked').length, 2, 'and the ticks');
        const s = $id('rph-ng-search'); s.value = 'ann'; t.fire(s, 'input'); await settle();
        assert.deepEqual([...roster().querySelectorAll('.rph-ng-tick')].map(x => x.dataset.who), ['Annette'], 'search narrows the list');
        assert.equal(roster().querySelectorAll('.rph-ng-picked .rph-grp-chip').length, 2, 'who is ticked still shows');
        roster().querySelector('.rph-ng-untick[data-who="Dedue"]').click(); await settle();
        assert.equal(create().disabled, true, 'taking one out leaves one');
        await tick('Annette');
        create().click(); await settle();
        const id = `#group:${name}`;
        assert.deepEqual(phone().groups[id]?.members, ['Mira', 'Annette'], 'the group is made with its people');
        assert.equal(at(), 'chat'); assert.equal(phone().openChat, id, 'its conversation opens');
        assert.equal(heading(), name);
        await back(); assert.equal(at(), 'messages');
        assert.ok(roster().querySelector(`.rph-conv[data-id="${id}"]`), 'and it is in Messages');
        // the same name again is refused, and Back makes nothing
        roster().querySelector('.rph-newgroup').click(); await settle();
        const again = $id('rph-ng-name'); again.value = name.toUpperCase(); t.fire(again, 'input'); await settle();
        await tick('Mira'); await tick('Dedue');
        toasts.length = 0; create().click(); await settle();
        assert.match(toasts.join(' '), /already a group/);
        await back(); assert.equal(at(), 'messages', 'Back goes to Messages');
        assert.equal(roster().querySelector('.rph-ng'), null);
        assert.equal(Object.keys(phone().groups).filter(k => k.toLowerCase() === id.toLowerCase()).length, 1, 'no second group');
        // from a profile: New group with them, already ticked; Back returns to the profile
        await app('contacts');
        roster().querySelector('.rph-prof-btn[data-name="Dedue"]').click(); await settle();
        roster().querySelector('.rph-prof-newgroup').click(); await settle();
        assert.equal(heading(), 'New group');
        assert.deepEqual([...roster().querySelectorAll('.rph-ng-tick:checked')].map(x => x.dataset.who), ['Dedue']);
        await back(); assert.equal(heading(), 'Profile');
        await back();
        // Contacts' Group chats has the same button, and Home lets the screen go
        roster().querySelector('.rph-grp-new.rph-newgroup').click(); await settle();
        assert.equal(heading(), 'New group');
        $id('rph-homebtn').click(); await settle();
        await app('messages'); assert.equal(heading(), 'Messages', 'Messages opens on its list again');
        assert.deepEqual(errors, []);
    });
}
