// The calendar's bar, window and settings: what they do, and that they keep up when something else changes. PHONE=1: phone size.
import { open, ready, shot } from './open.mjs';
const M = 'http://127.0.0.1:8198'; const P = process.env.PHONE ? 'p' : 'd';
const { b, page, log: errs } = await open(process.env.PHONE ? { width: Number(process.env.W || 390), height: 780, touch: true } : {}); await ready(page); page.setDefaultTimeout(5000);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const step = async (n, f) => { try { await f(); } catch (e) { bad++; console.log('FAIL', n, String(e.message).slice(0, 400)); await shot(page, `${P}-fail`); } };
const H = (d, t) => `[ 🕰️ Time ${t} | 🗓️ ${d} | 📍 Harbour Inn - Common Room | 🌧️ Rain, 50 °F ]\n\n⟦Yoruichi⟧ "Fine."`;
await page.evaluate(async () => {
  globalThis.S = await import(WK + 'src/settings.js'); globalThis.C = await import(WK + 'src/calendar-state.js'); globalThis.I = await import(WK + 'src/calendar-inject.js'); globalThis.Core = await import(WK + 'src/calendar-core.js');
  const { setSceneEnabled } = await import(WK + 'src/scene-state.js'); setSceneEnabled(true); const c = SillyTavern.getContext(); await c.executeSlashCommandsWithOptions('/newchat'); await wait(900);
  for (const ch of S.getSettings().characters) delete ch.birthday; Object.assign(C.calendarSettings(), { events: [], months: {}, presets: [], play: { mode: 'off', rate: 1 }, links: {}, tell: true, away: { on: false, flow: { n: 1, unit: 'weeks' } } }); C.setCalendarEnabled(false);
  // Puts a line in the chat the way SillyTavern does, sent `ago` real ms before now.
  globalThis.put = async (mes, user, ago = 0) => { const c = SillyTavern.getContext(); const m = { name: user ? c.name1 : c.name2, is_user: user, mes, send_date: new Date(Date.now() - ago).toISOString(), extra: {}, swipe_id: 0, swipes: [mes] }; c.chat.push(m); const id = c.chat.length - 1; await c.eventSource.emit(user ? 'message_sent' : 'message_received', id, 'normal'); c.addOneMessage(m); await wait(80); return id; };
  globalThis.age = (ms) => { const c = SillyTavern.getContext(); for (const m of c.chat) m.send_date = new Date(Date.parse(m.send_date) - ms).toISOString(); const k = c.chatMetadata.worldkit_calendar?.mark; if (k) k.seen -= ms; };
  globalThis.back = async () => { window.dispatchEvent(new Event('focus')); await wait(250); };
  globalThis.now = () => { const t = C.calendarNow(); return t === null ? null : Core.fullText(t); };
});
const now = () => page.evaluate(() => now()); const bar = page.locator('#worldkit-calendar-bar');
const DAY = 864e5;
await step('off', async () => {
  await page.evaluate(async (h) => { await put(h, false); }, H('Monday, June 04, 1182', '09:10 AM'));
  ok('off: no entry, no bar, no stamp', await page.evaluate(() => !document.getElementById('worldkit_calendar_wand') && !document.getElementById('worldkit-calendar-bar') && !SillyTavern.getContext().chat.at(-1).extra.worldkit_time && !SillyTavern.getContext().chatMetadata.worldkit_calendar));
  await page.evaluate(async () => { C.setCalendarEnabled(true); await wait(200); });
  ok('on: the time comes from the header', await now() === 'Friday, June 4, 1182, 9:10 AM', await now());
});
await step('break', async () => {
  await page.evaluate(async (d) => { age(14 * d); await back(); }, DAY); ok('away off: the story waits', /June 4, 1182, 9:10/.test(await now()));
  ok('away off: no bar', await bar.count() === 0);
  await page.evaluate(async () => { C.calendarSettings().away.on = true; C.calendarSettings().away.flow = { n: 2, unit: 'weeks' }; C.startBreaks(); await back(); });
  ok('switched on now: the weeks before do not count', /June 4, 1182, 9:10/.test(await now()), await now());
  await page.evaluate(async (d) => { age(14 * d); await back(); }, DAY); ok('two weeks away: 4 weeks', /July 2, 1182, 9:10/.test(await now()), await now());
  await bar.waitFor(); ok('the bar says so', /4 weeks passed/.test(await bar.innerText()), await bar.innerText()); await shot(page, `${P}-bar`);
  ok('the bar is on the screen and over the chat box', await page.evaluate(() => { const r = document.getElementById('worldkit-calendar-bar').getBoundingClientRect(); const f = document.getElementById('send_form').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= f.top + 8 && r.top > 0; }));
  ok('the block for the reply', /4 weeks later/.test(await page.evaluate(() => I.calendarText())));
  await bar.getByText('Stay in the scene').click(); ok('taken back', /June 4/.test(await now())); ok('and the block with it', !/TIME HAS/.test(await page.evaluate(() => I.calendarText())));
  await bar.getByText('Until next morning').click(); ok('next morning', /June 5, 1182, 8:00 AM/.test(await now())); await bar.getByText('4 weeks', { exact: true }).click(); ok('and the weeks again', /July 2/.test(await now()));
  await bar.getByText('More').click(); const note = bar.locator('[aria-label="What you did in that time"]'); await note.fill('I was in Faerghus'); await page.evaluate(async () => { C.syncCalendar(); await wait(100); });
  ok('typing in the bar is kept when something redraws', await note.inputValue() === 'I was in Faerghus'); ok('and told', /I was in Faerghus/.test(await page.evaluate(() => I.calendarText())));
  await page.evaluate(async () => { await put('I take her hand.', true); }); ok('after you wrote, the bar stays', await bar.count() === 1);
  ok('the block is still there for this reply', /4 weeks later/.test(await page.evaluate(() => I.calendarText())));
  await page.evaluate(async (h) => { document.activeElement?.blur(); await wait(80); await put(h, false); await wait(80); }, H('Monday, June 04, 1182', '09:12 AM')); ok('the reply stayed in the moment', /June 4, 1182, 9:12/.test(await now()), await now()); ok('and the bar says so', /stayed in the same moment/.test(await bar.innerText()));
  await page.evaluate(async (h) => { const c = SillyTavern.getContext(); const i = c.chat.length - 1; const m = c.chat[i]; m.swipes.push(h); m.swipe_id = 1; m.mes = h; m.extra = {}; await c.eventSource.emit('message_received', i, 'swipe'); await wait(100); }, H('Monday, July 02, 1182', '09:20 AM'));
  ok('a swipe that goes ahead goes ahead', /July 2, 1182, 9:20/.test(await now()), await now()); ok('the swipe was told of the break', /4 weeks later/.test(await page.evaluate(() => I.calendarText('swipe'))));
  await bar.getByText('Stay in the scene').click(); ok('taken back after the reply', /June 4, 1182, 9:10/.test(await now()), await now());
  await bar.getByText('4 weeks', { exact: true }).click(); await page.evaluate(async () => { await put('And then?', true); }); ok('the next message: the bar is gone', await bar.count() === 0, await bar.count() ? await bar.innerText() : ''); ok('and one line again', /^\[Story time/.test(await page.evaluate(() => I.calendarText())));
});
await step('window', async () => {
  await page.evaluate(() => { S.getSettings().characters[1].birthday = { month: 7, day: 12, year: 1150, knows: 'all', who: [] }; WorldkitCalendar.open(); });
  const w = page.locator('.wkc-dialog'); await w.waitFor(); await page.waitForTimeout(200); await shot(page, `${P}-window`);
  ok('today is marked', await w.locator('.is-today .wkc-num').innerText() === '2'); ok('the birthday has a face', await w.locator('.wkc-face').count() === 1);
  ok('nothing is wider than the screen', await page.evaluate(() => { const d = document.querySelector('.wkc-dialog'); return d.scrollWidth <= d.clientWidth + 1 && [...d.querySelectorAll('*')].every(x => { const r = x.getBoundingClientRect(); return !r.width || (r.right <= innerWidth + 1 && r.left >= -1); }); }));
  await w.locator('.wkc-day:not(.is-out)').nth(8).click(); await w.getByText('Add', { exact: true }).click(); await w.locator('[aria-label="Name"], .wkc-form input').first().fill('Du');
  await page.evaluate(async (h) => { await put(h, false); }, H('Monday, July 02, 1182', '11:00 PM')); ok('a reply while you type: the words stay', await w.locator('.wkc-form input').first().inputValue() === 'Du'); ok('and the clock moved', /11:00 PM/.test(await w.locator('.wkc-now').innerText()));
  await w.locator('.wkc-form input').first().pressSequentially('el'); await shot(page, `${P}-form`); await w.getByText('Save', { exact: true }).click(); ok('saved in this chat only', await page.evaluate(() => SillyTavern.getContext().chatMetadata.worldkit_calendar.events?.[0]?.name === 'Duel' && !C.calendarSettings().events.length)); ok('and shown', /Duel/.test(await w.locator('.wkc-list').innerText()));
  await w.locator('[aria-label="Change Duel"]').click(); await w.getByText('Only in this chat').click(); await w.getByText('Save', { exact: true }).click(); ok('moved to every chat', await page.evaluate(() => C.calendarSettings().events.length === 1 && !SillyTavern.getContext().chatMetadata.worldkit_calendar.events.length)); ok('shown once', await w.locator('.wkc-item').count() === 1);
  await w.locator('[aria-label="Change Duel"]').click(); await w.getByText('Delete', { exact: true }).click(); await w.getByText('Tap again to delete').click(); ok('deleted', /Nothing on this day/.test(await w.locator('.wkc-list').innerText()));
  await w.locator('[aria-label="The next month"]').click(); ok('the next month', /August 1182/.test(await w.locator('.wkc-month-name').innerText())); await page.evaluate(async () => { C.syncCalendar(); await wait(50); }); ok('a redraw keeps the month you look at', /August 1182/.test(await w.locator('.wkc-month-name').innerText()));
  await w.getByText('Hold time').click(); ok('held', /Time is held/.test(await w.locator('.wkc-now').innerText())); ok('and told', /stands still/.test(await page.evaluate(() => I.calendarText()))); await w.getByText('Time is held').click();
  await w.getByText('Set the date').click(); await w.locator('.wkc-date select').selectOption('9'); await w.locator('.wkc-date input[aria-label=Day]').fill('1'); await w.locator('.wkc-date input[aria-label=Year]').fill('1182'); await w.getByText('Set', { exact: true }).click(); ok('set by hand', /September 1, 1182/.test(await now()) && /September 1182/.test(await w.locator('.wkc-month-name').innerText()), await now());
  await page.evaluate(async (h) => { await put(h, false); }, H('Monday, July 02, 1190', '11:00 PM')); ok('eight years ahead waits for you', /September 1, 1182/.test(await now())); ok('and offers it', /far ahead/.test(await w.locator('.wkc-now').innerText())); await w.getByText('Go there').click(); ok('gone there', /July 2, 1190/.test(await now()), await now());
  const chat = await page.evaluate(async () => { const c = SillyTavern.getContext(); const id = c.chatId; await c.executeSlashCommandsWithOptions('/newchat'); await wait(1200); return id !== SillyTavern.getContext().chatId; }); ok('another chat with the window open: no date yet', chat && /No date yet/.test(await w.locator('.wkc-now').innerText()), await w.locator('.wkc-now').innerText());
  await page.evaluate(async () => { C.setCalendarEnabled(false); await wait(100); }); ok('switched off with the window open: it closes', await w.count() === 0); ok('and the menu entry goes', await page.locator('#worldkit_calendar_wand').count() === 0);
});
console.log(errs.filter(l => /PAGEERROR|alendar/.test(l)).slice(0, 8).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL OK'); await b.close();
