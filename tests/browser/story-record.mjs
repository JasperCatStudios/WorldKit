// The Story record tab in a real SillyTavern: finding a scene, fixing a sentence, what else is offered, undo, an edited message, writing one
// again, short versions, typing through a redraw, and that all of it fits. W=1280|390|360 is the width. Needs mock-model.mjs.
import { open, ready, shot } from './open.mjs';
const W = Number(process.env.W || 1280); const phone = W < 700; const M = 'http://127.0.0.1:8198';
const { b, page, log: errs } = await open(phone ? { width: W, height: 780, touch: true } : {}); page.setDefaultTimeout(3000); await ready(page);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : String(x).slice(0, 700)); };
const press = async (l) => { await l.scrollIntoViewIfNeeded(); await (phone ? l.tap() : l.click()); await page.waitForTimeout(120); };
const say = (t) => fetch(`${M}/say`, { method: 'POST', body: t }); const asked = async () => (await (await fetch(`${M}/log`)).json()).filter(o => o.messages); await asked();

await page.evaluate(async () => {
  toastr.options.timeOut = 1500; const S = (await import(WK + 'src/settings.js')).getSettings(); globalThis.S = S;
  globalThis.C = await import(WK + 'src/cognition.js'); globalThis.F = await import(WK + 'src/cognition-sofar.js'); globalThis.K = await import(WK + 'src/cognition-sofar-core.js');
  const ctx = SillyTavern.getContext(); await ctx.executeSlashCommandsWithOptions('/newchat'); await wait(900);
  const cm = ctx.extensionSettings.connectionManager; cm.profiles = [...(cm.profiles || []).filter(p => p.id !== 'wk-mock'), { id: 'wk-mock', mode: 'cc', name: 'Mock', api: 'custom', 'api-url': 'http://127.0.0.1:8198/v1', model: 'mock', preset: 'Default' }];
  S.cognitionStoryProfileId = 'wk-mock'; Object.assign(C.cognitionSettings(), { enabled: true }); Object.assign(C.cognitionSettings().soFar, { on: true, leaveOut: true, keepTokens: 2000, partTokens: 1000, budgetTokens: 1000, detailTokens: 600 });
  const places = ['The Crooked Lantern - Common Room', 'The Old Mill', 'Ferrymoor Crossing', 'Chapel Cellar', 'Ferrymoor Market', 'The Long Road'];
  const c = SillyTavern.getContext(); c.chat.length = 0;
  for (let i = 0; i < 72; i++) { const p = Math.floor(i / 10); const user = i % 2 === 1; const mes = `${user || p >= 6 ? '' : `[ 🕰️ Time 09:10 AM | 🗓️ Monday, March 0${p + 2}, 1182 | 📍 ${places[p]} | 🌧️ Rain, 50 °F ]\n\n`}${i === 14 ? 'It was late. Yoruichi pressed the brass key into the hand of Kisuke at the mill. "Keep it hidden until the thaw."' : `Message number ${i} went by.`}${i >= 60 ? ' And the river ran on and on.'.repeat(24) : ''}`;
    c.chat.push({ name: user ? c.name1 : c.name2, is_user: user, mes, send_date: new Date(17e11 + i * 6e4).toISOString(), extra: {}, swipe_id: 0, swipes: [mes] }); }
  await c.saveChat(); const store = C.cognitionStore();
  const pad = (n) => Array.from({ length: 24 }, (_, k) => `On the way ${['Yoruichi', 'Shinji'][k % 2]} counted ${n * 40 + k} lanterns along the road.`).join(' ');
  const texts = ['Shinji took a room at the inn. Yoruichi paid for the first night.', 'Yoruichi mended the wheel. Yoruichi gave the brass key to Shinji at the mill, to be hidden until the thaw. Rain fell.', 'They crossed the river in a storm.', 'A guard cut Shinji on the arm in the cellar.', 'Shinji bought a rope.', 'They took the long road north.'];
  texts.forEach((t, p) => { const ids = Array.from({ length: 10 }, (_, k) => p * 10 + k); K.addPart(store.soFar, { ids, keys: ids.map(i => K.messageKey(c.chat[i])), prints: ids.map(i => K.messagePrint(c.chat[i])), date: `Monday, March 0${p + 2}, 1182`, text: `${t} ${p < 3 ? pad(p) : ''}`.trim() }); });
  globalThis.fold = K.addFold(store.soFar, store.soFar.parts.slice(0, 3), 'Shinji took a room, and Yoruichi gave Shinji a brass key to hide until the thaw. They crossed the river.').id;
  const src = (i) => ({ type: 'chat', messageId: i, swipeId: 0, sendDate: c.chat[i].send_date }); const st = await import(WK + 'src/cognition-store-core.js');
  const ev = st.addRecord(store, 'event', { summary: 'Yoruichi gave Shinji the brass key', participants: ['id-yoru-1111'], source: src(14) });
  st.addRecord(store, 'knowledge', { holder: 'id-yoru-1111', event_id: ev.id, source: src(14) });
  st.addRecord(store, 'knowledge', { holder: 'id-fill-1000', event_id: ev.id, believed_version: 'Shinji stole the brass key', source: src(14) });
  globalThis.mem = st.addRecord(store, 'memory', { holder: 'id-yoru-1111', title: 'The brass key', summary: 'Yoruichi trusted Shinji with the brass key', source: src(14) }).id;
  st.addRecord(store, 'relationship', { from: 'id-yoru-1111', to: 'id-shin-2222', status: 'ally', summary: 'Yoruichi trusts Shinji with the brass key', source: src(14) });
  C.saveCognitionStore(); await c.eventSource.emit('chat_id_changed', c.chatId); await wait(200);
  (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'cognition' }); await wait(1200);
});
await page.waitForTimeout(300);
const tabs = page.locator('.snpc-cog-tabs button'); const rec = page.locator('.snpc-rec'); const btn = (name) => rec.getByRole('button', { name, exact: true }).first();
await press(tabs.filter({ hasText: 'Story record' }));
const fits = () => rec.evaluate(r => { const w = r.getBoundingClientRect(); const o = [...r.querySelectorAll('*')].filter(e => e.getClientRects().length && (e.getBoundingClientRect().right > w.right + 1.5 || e.getBoundingClientRect().right > innerWidth)); return o.slice(0, 3).map(e => e.outerHTML.slice(0, 90)).join('; '); });
const small = () => rec.evaluate(r => [...r.querySelectorAll('button:not(.snpc-rec-sentence), select, input:not([type=checkbox])')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 32).map(e => e.outerHTML.slice(0, 90)).join('; '));
const text = () => rec.innerText(); const part = (n) => page.evaluate((n) => C.cognitionStore().soFar.parts.filter(p => !p.of.length)[n], n); const sent = () => page.evaluate(() => K.soFarText(C.cognitionStore().soFar));
ok('six scenes by place', await rec.locator('.snpc-rec-scene').count() === 6 && /The Old Mill/.test(await text()), await text()); ok('it fits', !(await fits()), await fits()); ok('nothing too small', !(await small()), await small());
await shot(page, `record-${W}-list`);
ok('how much is covered', /60 messages/.test(await text()) && /12 messages/.test(await text()), await text());
// Finding.
const q = rec.locator('input[type=search]'); await q.fill('35'); ok('a message number finds its scene', await rec.locator('.snpc-rec-scene').count() === 1); await q.fill('guard'); ok('a word does too', /Chapel Cellar/.test(await rec.locator('.snpc-rec-list').innerText()));
await q.pressSequentially(' cu'); await page.evaluate(() => C.saveCognitionStore()); await page.waitForTimeout(500); ok('a change elsewhere leaves the typing alone', await q.inputValue() === 'guard cu' && await q.evaluate(e => e === document.activeElement)); await q.fill('');
const jump = rec.locator('select'); await jump.selectOption({ index: 2 }); await page.waitForTimeout(300); ok('jumping opens the scene, in view', await rec.locator('.snpc-rec-scene.is-open').evaluate(e => { const r = e.getBoundingClientRect(); return /Old Mill/.test(e.innerText) && r.top < innerHeight && r.bottom > 0; }));
// Fixing.
const bad1 = rec.locator('.snpc-rec-sentence', { hasText: 'gave the brass key' }); await press(bad1); ok('the message it came from is shown, without its header', /Most likely from message 14/.test(await text()) && !/09:10 AM/.test(await rec.locator('.snpc-rec-box').innerText()), await text()); await shot(page, `record-${W}-fix`); ok('the fix box fits', !(await fits()), await fits());
const box = rec.locator('.snpc-rec-write'); await box.fill('Yoruichi gave the brass key to Kisuke at the mill, to be hidden until the thaw.'); await page.evaluate(() => C.saveCognitionStore()); await page.waitForTimeout(500); ok('typing outlives a redraw', /to Kisuke/.test(await box.inputValue()));
await press(btn('Save the fix')); let t = await text(); ok('saved, and more to check', /Also check these/.test(t) && /Memory: Yoruichi/.test(t) && /Belief/.test(t) && /Relationship/.test(t), t); await shot(page, `record-${W}-links`); ok('the list fits', !(await fits()), await fits());
ok('the old name is sent no more', /key to Kisuke/.test(await sent()) && !/Shinji a brass key/.test(await sent()), await sent());
ok('the memory did not change by itself', await page.evaluate(() => /Shinji/.test(C.cognitionStore().memories[0].summary)));
ok('the undo is in the box, and no bar lies over it', await btn('Undo the fix').count() === 1 && await rec.locator('.snpc-rec-undo').count() === 0);
ok('beliefs start unticked', !(await rec.locator('.snpc-rec-link', { hasText: 'Belief' }).locator('input').isChecked()));
ok('so does one kept under the wrong name', !(await rec.locator('.snpc-rec-link', { hasText: 'Relationship' }).locator('input').isChecked()) && /kept under/.test(t)); await press(rec.locator('.snpc-rec-apply')); await page.waitForTimeout(200);
let now = await page.evaluate(() => { const s = C.cognitionStore(); return [s.memories[0].summary, s.events[0].summary, s.relationships[0].summary, s.knowledge[1].believed_version]; });
ok('only the ticked ones changed', /Kisuke/.test(now[0]) && /Kisuke/.test(now[1]) && /Shinji/.test(now[2]) && /Shinji/.test(now[3]), JSON.stringify(now));
await press(btn('Undo')); ok('undo puts the records back first', await page.evaluate(() => /Shinji/.test(C.cognitionStore().memories[0].summary)) && /to Kisuke/.test((await part(1)).text));
await press(btn('Undo')); ok('and then the sentence, with its short version', /to Shinji/.test((await part(1)).text) && await page.evaluate(() => C.cognitionStore().soFar.parts.some(p => p.id === fold)) && await btn('Undo').count() === 0);
// Again for good; the new short version is asked for by itself.
await press(rec.locator('.snpc-rec-sentence', { hasText: 'gave the brass key' })); await rec.locator('.snpc-rec-write').fill('Yoruichi gave the brass key to Kisuke at the mill, to be hidden until the thaw.'); await asked(); await say('Shinji took a room at the inn. Yoruichi gave Kisuke the brass key at the mill, to hide until the thaw. They crossed the river in a storm.');
await press(btn('Save the fix')); await press(rec.locator('.snpc-rec-link', { hasText: 'Memory' }).getByRole('button', { name: 'Open it' }).first()); await page.waitForTimeout(300);
ok('Open it goes to the memory', /The brass key/.test(await page.locator('.snpc-cog-body').innerText()) && await tabs.filter({ hasText: 'Memories' }).evaluate(e => e.classList.contains('active')));
await press(tabs.filter({ hasText: 'Story record' })); ok('and the list is still there on the way back', /Also check these/.test(await text())); await press(btn('Leave them all'));
await page.waitForFunction(() => { const s = C.cognitionStore().soFar; return K.standing(s).some(p => p.of.length); }, null, { timeout: 30000 }).catch(() => {});
{ const a = await asked(); const body = a.map(o => JSON.stringify(o.messages)).join('\n'); ok('one request wrote the short version again, from the fix', a.length === 1 && /key to Kisuke/.test(body) && !/key to Shinji/.test(body) && /gave Kisuke the brass key/.test(await sent()), `${a.length} ${await sent()}`); }
const details = () => page.evaluate(() => F.soFarDetails({ words: ['Who has the brass key from the mill, and who mended the wheel?'] })); ok('no detail brings the old name back', !/key to Shinji/.test(await details()), await details());
// An edited message.
await page.evaluate(async () => { const c = SillyTavern.getContext(); c.chat[32].mes = c.chat[32].mes.replace(/Message number.*/, 'The blade of the guard caught Kisuke on the arm in the cellar.'); await c.eventSource.emit('message_edited', 32); await wait(900); });
ok('an edited message marks its scene, and the tab', /Message 32 was edited/.test(await text()) && /Story record \(1\)/.test(await tabs.first().innerText()), await text());
await press(rec.getByRole('button', { name: /Needs a look/ })); ok('one scene needs a look', await rec.locator('.snpc-rec-scene').count() === 1); if (!(await rec.locator('.snpc-rec-scene.is-open').count())) await press(rec.locator('.snpc-rec-head')); await shot(page, `record-${W}-edited`);
await say('A guard cut Kisuke on the arm in the cellar, and nobody learned the name of the guard before they got away.'); await press(btn('Write this again from the messages')); await page.waitForTimeout(1500);
ok('the new words stand next to the old', await rec.locator('.snpc-rec-box ins').count() > 0 && /to? ?Shinji/.test((await part(3)).text), await text()); await shot(page, `record-${W}-again`);
await press(btn('Keep the old one')); ok('kept: nothing changed', /cut Shinji/.test((await part(3)).text) && /Message 32 was edited/.test(await text()));
await press(btn('It is still right')); ok('still right: the mark goes', !/was edited/.test(await text())); await press(btn('Undo')); ok('and can come back', /Message 32 was edited/.test(await text()));
await press(btn('Write this again from the messages')); await page.waitForTimeout(1500); await press(btn('Use the new one')); await page.waitForTimeout(150); ok('taken: the scene is new and the mark is gone', /cut Kisuke/.test((await part(3)).text) && !/was edited after/.test(await text()), await text());
for (const n of ['Leave them all', 'Done']) if (await btn(n).count()) await press(btn(n)); await press(rec.getByRole('button', { name: /^All/ }));
// Short versions, and a fix to a scene whose short version was made by hand.
await jump.selectOption({ index: 1 }); await page.waitForTimeout(250); await press(btn('Show the short version')); await press(btn('Edit it')); await rec.locator('.snpc-rec-write').fill('My own short words about the inn, the brass key and the river.'); await press(btn('Save the fix')); for (const n of ['Leave them all', 'Done']) if (await btn(n).count()) await press(btn(n));
ok('a short version can be changed by hand', /My own short words/.test(await sent())); await press(rec.locator('.snpc-rec-sentence').first()); await rec.locator('.snpc-rec-write').fill('Shinji took a small room at the inn.'); await press(btn('Save the fix')); await page.waitForTimeout(400);
const ask = page.locator('dialog[open]').last(); ok('it asks before replacing it', /Replace your short version/.test(await ask.innerText())); await press(ask.getByText('Keep it', { exact: true })); await page.waitForTimeout(400);
ok('kept: still sent, and the scene is fixed underneath', /My own short words/.test(await sent()) && /small room/.test((await part(0)).text), await sent()); for (const n of ['Leave them all', 'Done']) if (await btn(n).count()) await press(btn(n));
// Reading the messages, taking a scene out, order, other tabs, settings.
await press(btn('Read the messages')); ok('the messages can be read', /Message 3,/.test(await text())); ok('they fit', !(await fits()), await fits()); await press(rec.getByRole('button', { name: 'Sort by newest message' })); ok('newest first, by number', /^Messages 50 to 59/.test(await rec.locator('.snpc-rec-scene').first().innerText())); await press(rec.getByRole('button', { name: 'Sort by scene' }));
await jump.selectOption({ index: 5 }); await page.waitForTimeout(250); await press(btn('Take this scene out')); await page.waitForTimeout(300); await press(page.locator('dialog[open]').last().locator('.popup-button-ok')); await page.waitForTimeout(400); ok('taken out, and offered to be written', await rec.locator('.snpc-rec-scene').count() === 5 && /Catch up: 1 scene to write/.test(await text()), await text());
await say('Shinji bought a rope at the market, and Yoruichi heard that the thaw would come early this year.'); await press(rec.getByRole('button', { name: /Catch up/ })); await page.waitForTimeout(2500); ok('caught up', await rec.locator('.snpc-rec-scene').count() === 6 && /Wrote 1 scene/.test(await text()), await text());
await press(btn('Settings')); ok('settings open', await page.locator('.snpc-cog-sofar-box').evaluate(e => e.open && e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().top < innerHeight)); await shot(page, `record-${W}-settings`);
await page.evaluate(async () => { await SillyTavern.getContext().executeSlashCommandsWithOptions('/newchat'); await wait(900); }); await page.waitForTimeout(700); ok('another chat: nothing of the last one', await rec.locator('.snpc-rec-scene').count() === 0 && !/Undo/.test(await text()), await text());
const e = [...new Set(errs.filter(l => /PAGEERROR|Worldkit|worldkit/i.test(l) && !/404|No API|not valid JSON/.test(l)))]; ok('no errors', !e.length, e.slice(0, 4).join('\n')); console.log(bad ? `${bad} bad` : 'all ok'); await b.close(); process.exit(bad ? 1 : 0);
