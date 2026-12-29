// The Likes tab on a character's profile and what is sent of it: the lists fit the screen and are cut off by nothing, picking works by
// mouse, finger and keyboard, an item the database lacks is offered to it, a swapped database shows its own items, and the story, texts and
// Buzz are told once, or not at all. W=1280|390|360 is the width of the screen. Needs mock-model.mjs for the story part.
import { open, ready, shot } from './open.mjs';
const W = Number(process.env.W || 1280); const phone = W < 700;
const { b, page, log } = await open(phone ? { width: W, height: 780, touch: true } : {}); page.setDefaultTimeout(6000); await ready(page);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : String(x).slice(0, 700)); };
const press = (l) => (phone ? l.tap() : l.click());

await page.evaluate(async () => {
  toastr.options.timeOut = 1; const S = await import(WK + 'src/settings.js'); globalThis.S = S.getSettings(); globalThis.I = await import(WK + 'src/inventory.js'); globalThis.LK = await import(WK + 'src/likes-inject.js');
  const mk = (cat, list) => list.map((name, i) => ({ id: `t_${cat}_${i}`, name, category: cat }));
  globalThis.S.itemDatabase = { presets: [], items: [...mk('Tea', ['Tea of the Saints', 'Sweet-Apple Blend', 'Albinean Berry Blend', 'Southern Fruit Blend', 'Rose Petal Blend', 'Almond Blend', 'Angelica Tea', 'Bergamot', 'Chamomile', 'Cinnamon Blend', 'Crescent-Moon Tea', 'Four-Spice Blend', 'Ginger Tea', 'Honeyed-Fruit Blend', 'Hresvelg Blend', 'Lavender Blend', 'Mint Tea']),
    ...mk('Gift', Array.from({ length: 60 }, (_, i) => `Gift number ${i + 1}`)), ...mk('Fish', ['Carassius', 'Airmid Goby']), ...mk('Equipment', ['Iron Shield'])] };
  const c = globalThis.S.characters.find(x => x.id === 'id-yoru-1111'); c.prefs = { likes: { food: ['Milk'], topic: ['Cats'] }, dislikes: {} }; I.saveItemDatabase(); LK.saveLikesSettings({ enabled: true, story: true, phone: true, buzz: true });
  (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'characters', charId: 'id-yoru-1111' }); await wait(1200);
});
await press(page.locator('.sillynpc-cv-tab[data-tab="likes"]').first()); await page.waitForTimeout(300);
const card = page.locator('.snpc-likes-card'); const half = (k, s) => card.locator(`[data-kind=${k}]${s ? ` [data-side=${s}]` : ''}`); const box = (h) => h.locator('input[role=combobox]'); const list = (h) => h.locator('.snpc-likes-pick-list');
const saved = () => page.evaluate(() => structuredClone(S.characters.find(x => x.id === 'id-yoru-1111').prefs || null));
/** Whether the open list is on the screen, wide enough, and really the thing on top at its corners. */
const seen = (h) => list(h).evaluate((l) => { const r = l.getBoundingClientRect(); const o = []; if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) o.push('off the screen'); if (r.width < 200 || r.height < 60) o.push('too small');
  for (const [x, y] of [[r.left + 6, r.top + 6], [r.right - 20, r.top + 6], [r.left + 6, r.bottom - 6], [r.right - 20, r.bottom - 6]]) if (!l.contains(document.elementFromPoint(x, y))) o.push(`covered at ${Math.round(x)},${Math.round(y)}`); return `${o.join('; ')}${o.length ? ' ' + JSON.stringify(r) : ''}`; });

ok('nothing about topics', !/topic|cats/i.test(await card.innerText()));
ok('the tab fits', await card.evaluate(c => c.scrollWidth <= c.clientWidth + 1 && [...c.querySelectorAll('*')].every(e => !e.getClientRects().length || e.closest('.snpc-likes-pick-list') || e.getBoundingClientRect().right <= innerWidth + 1)));
if (phone) ok('nothing is too small for a thumb', !(await card.evaluate(c => [...c.querySelectorAll('button, input:not([type=checkbox]), select')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 30).map(e => e.outerHTML.slice(0, 80)).join('; '))));
for (const [k, s] of [['tea', 'likes'], ['tea', 'dislikes'], ['food', 'likes'], ['activity', 'dislikes'], ['gift', 'likes'], ['meal', '']]) {
  const h = half(k, s); await box(h).scrollIntoViewIfNeeded(); await press(box(h)); await page.waitForTimeout(80);
  ok(`${k} ${s}: the list is whole on the screen`, !(await seen(h)), await seen(h)); ok(`${k} ${s}: it has rows`, await list(h).locator('[role=option]').count() > 0);
  await page.keyboard.press('Escape'); ok(`${k} ${s}: Escape closes the list only`, await list(h).isHidden() && await card.isVisible());
}
// At the bottom of the menu, where a list used to be cut off.
{ const h = half('gift', 'likes'); await box(h).evaluate(e => e.scrollIntoView({ block: 'end' })); await press(box(h)); await page.waitForTimeout(80); ok('at the bottom edge it is still whole', !(await seen(h)), await seen(h));
  await list(h).evaluate(l => { l.scrollTop = 600; }); await page.waitForTimeout(60); ok('it scrolls inside', await list(h).evaluate(l => l.scrollTop > 100 && !l.hidden)); await page.keyboard.press('Escape'); }
// Picking.
{ const h = half('tea', 'likes'); await box(h).evaluate(e => e.scrollIntoView({ block: 'center' })); await press(box(h)); await press(list(h).getByText('Bergamot')); await page.waitForTimeout(60); ok('a press picks it', (await saved()).likes.tea?.[0] === 'Bergamot', JSON.stringify(await saved()));
  await box(h).focus(); await page.keyboard.type('rose'); await page.keyboard.press('Enter'); ok('typing and Enter pick it', (await saved()).likes.tea[1] === 'Rose Petal Blend', JSON.stringify(await saved()));
  await page.keyboard.type('blen'); await page.evaluate(() => I.saveItemDatabase()); await page.waitForTimeout(100); ok('a change elsewhere does not take what is typed, or the focus', await box(h).inputValue() === 'blen' && await box(h).evaluate(e => e === document.activeElement) && await list(h).isVisible()); await shot(page, `likes-${W}-search`);
  await box(h).fill('Moon Milk Tea'); ok('an unknown tea is offered to the database', /Add “Moon Milk Tea”/.test(await list(h).innerText())); await press(list(h).locator('.is-add')); await page.waitForTimeout(80); await shot(page, `likes-${W}-add`);
  ok('nothing was picked or added yet', !JSON.stringify(await saved()).includes('Moon') && !(await page.evaluate(() => I.databaseItems().some(i => /Moon Milk/.test(i.name)))));
  await press(h.getByText("Don't add it")); ok('no: nothing anywhere', !JSON.stringify(await saved()).includes('Moon') && await h.locator('.snpc-likes-add').count() === 0);
  await box(h).fill('Moon Milk Tea'); await press(list(h).locator('.is-add')); await press(h.getByText('Add and pick it')); await page.waitForTimeout(60);
  ok('yes: in the database as a Tea, and picked', await page.evaluate(() => I.databaseItems().find(i => i.name === 'Moon Milk Tea')?.category) === 'Tea' && (await saved()).likes.tea.includes('Moon Milk Tea')); }
{ const h = half('food', 'likes'); ok('a saved food the database lacks is dashed and still there', await h.locator('.is-missing').count() === 1); }
await half('meal', '').evaluate(c => c.scrollIntoView({ block: 'center' })); await press(box(half('meal', ''))); await page.waitForTimeout(150); await shot(page, `likes-${W}-meal`); await page.keyboard.press('Escape');
await card.locator('.snpc-likes-where').evaluate(c => c.scrollIntoView({ block: 'end' })); await page.waitForTimeout(100); await shot(page, `likes-${W}-where`); await card.evaluate(c => c.scrollIntoView({ block: 'start' })); await page.waitForTimeout(150); await shot(page, `likes-${W}`);
// Another character, and a database that was swapped.
{ await page.evaluate(async () => { S.itemDatabase = { items: [{ id: 'q', name: 'Black Tea', category: 'Tea' }], presets: [] }; I.saveItemDatabase(); }); const h = half('tea', 'likes'); await press(box(h)); await page.waitForTimeout(80); ok('a swapped database: only its items', (await list(h).innerText()).trim().split('\n').at(-1) === 'Black Tea', await list(h).innerText()); await page.keyboard.press('Escape');
  await page.evaluate(async () => { (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'characters', charId: 'id-shin-2222' }); await wait(1200); }); if (!(await page.locator('.snpc-likes-card').count())) await press(page.locator('.sillynpc-cv-tab[data-tab="likes"]').last()); await page.waitForTimeout(200);
  ok('another character shows their own', await page.locator('.snpc-likes-card').last().locator('.snpc-pref-chip').count() === 0); }
// The ticks, under Writing Rules too.
await page.evaluate(async () => { (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'writing' }); await wait(900); });

// What is sent.
const M = 'http://127.0.0.1:8198'; const up = await fetch(`${M}/log`).then(r => r.json()).then(() => true).catch(() => false);
if (up) {
  await page.evaluate(async () => { const c = SillyTavern.getContext(); $('#main_api').val('openai').trigger('change'); await wait(500); $('#chat_completion_source').val('custom').trigger('change'); await wait(300);
    $('#custom_api_url_text').val('http://127.0.0.1:8198/v1').trigger('input'); $('#custom_model_id').val('mock').trigger('input'); $('#stream_toggle').prop('checked', false).trigger('input'); $('#api_button_openai').trigger('click'); await wait(2500); { const P = SillyTavern.getContext().extensionSettings.sillynpc_phone; P.buzz = { ...P.buzz, cfg: { ...P.buzz?.cfg, when: 'manual' } }; } S.cognition.enabled = false; S.vitals.enabled = false; S.inventory.enabled = false; if (S.statusTracker) S.statusTracker.enabled = false; const IS = S.internalStates; if (IS) IS.enabled = false; await c.executeSlashCommandsWithOptions('/newchat'); await wait(1000); });
  const find = async (mark) => JSON.stringify((await (await fetch(`${M}/log`)).json()).filter(o => JSON.stringify(o.messages || '').includes(mark)).at(-1)?.messages || '');
  const say = (t) => fetch(`${M}/say`, { method: 'POST', body: t }); const send = async (text) => { await fetch(`${M}/log`); await page.evaluate(async (t) => { $('#send_textarea').val(t); await SillyTavern.getContext().generate('normal'); await wait(200); }, text); return find("Write Seraphina"); };
  const count = (s, x) => s.split(x).length - 1;
  await say('⟦Shinji⟧ "Hey."'); await send('Hello.'); let got = await send('And you?'); ok('somebody with nothing set: nothing is sent, no empty heading', got.includes('And you?') && !/Tastes of the characters|Likes:/.test(got), got.slice(-600));
  await say('⟦Yoruichi⟧ "Race you."'); await send('Where is Yoruichi?'); got = await send('Tea?'); ok('Yoruichi in the scene: told once', count(got, 'Likes: Bergamot') === 1 && count(got, 'Tastes of the characters here') === 1, got.slice(-900)); console.log('   ', /\[Tastes[^\]]*\]/.exec(got)?.[0]);
  await page.evaluate(() => LK.saveLikesSettings({ story: false })); got = await send('More?'); ok('switched off: not told', !/Bergamot/.test(got)); await page.evaluate(() => LK.saveLikesSettings({ story: true }));
  // A post on Buzz: only Yoruichi is left to write it (and none starts by itself: that one would be written by people not muted yet).
  await fetch(`${M}/log`); await page.evaluate(async () => { S.contextMemoryKeys = '3_vectfox, worldkit'; const X = SillyTavern.getContext().extensionSettings.sillynpc_phone; Object.assign(X, { enabled: true, profileId: '', initiative: false }); X.muted = Object.fromEntries(S.characters.filter(c => c.name !== 'Yoruichi').map(c => [c.name === 'Kisuke' ? `Kisuke (${c.category})` : c.name, true])); await SillyTavern.getContext().executeSlashCommandsWithOptions('/newchat'); await wait(900); document.querySelector('#rph-homebtn')?.click(); await wait(200); document.querySelector('.rph-app[data-app=buzz]')?.click(); await wait(300); document.querySelector('.rph-buzz-make')?.click(); await wait(2500); X.muted = {}; });
  let txt = await find('social app'); ok('a Buzz post: told once', count(txt, 'Likes: Bergamot') === 1, txt.slice(0, 1500) || 'no request');
  // A text from Yoruichi, in a chat where they are not beside you, with the story's block still among the memory a text copies.
  await page.evaluate(() => { S.contextMemoryKeys = '3_vectfox, worldkit'; const X = SillyTavern.getContext().extensionSettings.sillynpc_phone; Object.assign(X, { enabled: true, profileId: '', initiative: false, threads: {}, saved: { Yoruichi: true }, active: { Yoruichi: true } }); });
  await say('Yoruichi: On my way.'); await fetch(`${M}/log`);
  await page.evaluate(async () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); const X = SillyTavern.getContext().extensionSettings.sillynpc_phone; const q = s => document.querySelector(s); if (!q('#rph-layer')?.getClientRects().length) q('#rph-btn')?.click(); await wait(300); X.current = 'Yoruichi'; await SillyTavern.getContext().eventSource.emit('chat_id_changed'); await wait(700); SillyTavern.getContext().setExtensionPrompt('worldkit_likes', '- Yoruichi: Likes: Bergamot', 1, 4); q('#rph-input').value = 'You there?'; q('#rph-send').click(); await wait(2500); });
  txt = await find('CHARACTERS ON THIS PHONE'); ok('a text: told once, also when the story block is among the copied memory', count(txt, 'Likes: Bergamot') === 1, txt.slice(0, 300) || 'no request'); if (txt) console.log('   ', /Yoruichi's tastes[^\\]*/.exec(txt)?.[0]);
} else console.log('skip what is sent: mock-model.mjs is not running');
const errs = [...new Set(log.filter(l => /PAGEERROR|likes|\[Worldkit\]/i.test(l) && !/Internal States/.test(l) && !/not valid JSON|404|No API/.test(l)))]; ok('no errors', !errs.length, errs.slice(0, 4).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL OK'); await b.close();
