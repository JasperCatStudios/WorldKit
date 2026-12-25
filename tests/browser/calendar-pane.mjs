// The Scene page: its order, the switches in the headers, the flow settings, the ready lists, the Birthday tab. PHONE=1.
import { open, ready, shot } from './open.mjs';
const P = process.env.PHONE ? 'p' : 'd';
const { b, page, log: errs } = await open(process.env.PHONE ? { width: Number(process.env.W || 390), height: 780, touch: true } : {}); await ready(page); page.setDefaultTimeout(5000);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const step = async (n, f) => { try { await f(); } catch (e) { bad++; console.log('FAIL', n, String(e.message).slice(0, 500)); await shot(page, `${P}-pane-fail`); } };
const before = await page.evaluate(async () => {
  globalThis.S = await import(WK + 'src/settings.js'); globalThis.C = await import(WK + 'src/calendar-state.js'); globalThis.St = await import(WK + 'src/scene-state.js');
  const s = S.getSettings(); for (const ch of s.characters) delete ch.birthday; St.setSceneEnabled(true); s.scene.backgrounds = true; s.scene.weather.enabled = false; s.scene.sprites.enabled = false; s.scene.explore.enabled = false; s.scene.calendar = {}; C.syncCalendar();
  s.scene.locations = [{ id: 'inn', name: 'Harbour Inn', world: 'Bleach', parentId: '', aliases: [], background: '' }]; St.sceneSettings(); C.calendarSettings();
  const c = SillyTavern.getContext(); await c.executeSlashCommandsWithOptions('/newchat'); await wait(900);
  const snap = JSON.stringify(s.scene); (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'characters' }); await wait(900); return snap;
});
const pane = page.locator('.sillynpc-module-pane, .sillynpc-pane').filter({ has: page.locator('.sillynpc-scene-parts') }).first();
await step('open', async () => {
  await page.evaluate(async () => { [...document.querySelectorAll('dialog[open] button, dialog[open] .sillynpc-nav *')].find(x => x.textContent.trim() === 'Modules')?.click(); await wait(500); [...document.querySelectorAll('dialog[open] button')].find(x => x.textContent.trim() === 'Scene')?.click(); await wait(500); });
  const heads = await page.locator('.sillynpc-scene-parts > section > h4').allInnerTexts(); ok('in order', heads.map(h => h.toLowerCase()).join() === 'time,places,looks,help', heads.join());
  const folds = await page.locator('.sillynpc-scene-parts > section > .sillynpc-scene-fold').evaluateAll(x => x.map(f => f.dataset.fold)); ok('the parts', folds.join() === 'calendar,places,explore,weather,sprites,about', folds.join());
  ok('drawing the page changed no setting', await page.evaluate(() => JSON.stringify(S.getSettings().scene)) === before, await page.evaluate(() => JSON.stringify(S.getSettings().scene)) + '\n' + before); await shot(page, `${P}-pane`);
});
const f = (k) => page.locator(`[data-fold="${k}"]`); const flip = (k) => f(k).locator('> summary .sillynpc-switch').click();
await step('switches', async () => {
  for (const [k, read] of [['places', 's.backgrounds'], ['explore', 's.explore.enabled'], ['weather', 's.weather.enabled'], ['sprites', 's.sprites.enabled'], ['calendar', 's.calendar.enabled']]) {
    const val = () => page.evaluate((r) => { const s = S.getSettings().scene; return r.split('.').slice(1).reduce((o, x) => o[x], s); }, read); // eslint-disable-line
    const was = await val(); await flip(k); await page.waitForTimeout(80); ok(`${k}: its switch works`, await val() === !was); ok(`${k}: on opens, off folds`, await f(k).evaluate(x => x.open) === !was);
    if (k !== 'calendar') await flip(k); await page.waitForTimeout(40);
  }
  if (process.env.PHONE) { await f('places').locator('> summary .sillynpc-scene-fold-title').click(); await page.waitForTimeout(100); ok('phone: one part open at a time', !(await f('calendar').evaluate(x => x.open))); await f('calendar').locator('> summary .sillynpc-scene-fold-title').click(); await page.waitForTimeout(100); }
});
const cal = f('calendar');
await step('flow', async () => {
  const flow = cal.locator('.wkc-flow'); await flow.locator('.sillynpc-switch').first().click(); await page.waitForTimeout(100);
  await flow.getByText('Long', { exact: true }).first().click(); ok('a preset fills the week in', await flow.locator('[aria-label="How much story time one real week is"]').inputValue() === '4');
  const n = flow.locator('[aria-label="How much story time one real week is"]'); await n.click(); await n.fill('3'); await page.evaluate(() => C.syncCalendar()); await page.waitForTimeout(80); await n.pressSequentially('0'); ok('typing survives a redraw', await n.inputValue() === '30' && await page.evaluate(() => C.calendarSettings().away.flow.n === 30), await n.inputValue()); await n.fill('5');
  await flow.locator('[aria-label="Unit"]').selectOption('days'); await flow.locator('[aria-label="A name for your preset"]').fill('Mine'); await flow.getByText('Save as preset').click(); ok('saved as a preset', await page.evaluate(() => C.calendarSettings().presets[0]?.name === 'Mine' && C.calendarSettings().presets[0].flow.n === 5)); ok('and lit', await flow.locator('.wkc-pair .is-on').innerText() === 'Mine');
  await flow.locator('[aria-label="While I play"]').selectOption('custom'); await flow.locator('[aria-label="Story minutes for one real minute"]').fill('3'); ok('its own playing rate', await page.evaluate(() => C.calendarSettings().play.rate === 3)); await shot(page, `${P}-flow`);
  await flow.locator('[aria-label="Delete the preset Mine"]').click(); ok('and gone', await page.evaluate(() => !C.calendarSettings().presets.length));
});
await step('words and links', async () => {
  await cal.getByText('Tell the story model').click(); ok('told', await page.evaluate(() => C.calendarSettings().tell)); await cal.getByText('The words it gets').click(); const box = cal.locator('[aria-label="While you write on"]'); await box.fill('Now: {{now}}.'); ok('own words', await page.evaluate(() => C.calendarSettings().texts.line === 'Now: {{now}}.')); await cal.getByText('Restore the original').first().click(); ok('the original again', await page.evaluate(() => !C.calendarSettings().texts.line) && /Story time/.test(await box.inputValue()));
  await cal.getByText('Use it in other modules').click(); await cal.locator('[data-fold="calendar/links"] .sillynpc-switch').first().click(); ok('one link alone', await page.evaluate(() => JSON.stringify(C.calendarSettings().links) === '{"phone":true,"activities":false,"cognition":false,"explore":false}'));
});
await step('lists', async () => {
  await cal.getByText('Birthdays and events', { exact: true }).click(); await cal.locator('[aria-label="Ready lists"]').selectOption('bleach'); ok('nothing is added by looking', await page.evaluate(() => !C.calendarSettings().events.length));
  const add = cal.locator('[data-fold="calendar/events"] button').filter({ hasText: /^Add \d/ }); const t = await add.innerText(); await shot(page, `${P}-list`); await add.click(); await page.waitForTimeout(100);
  const got = await page.evaluate(() => ({ n: C.calendarSettings().events.length, w: C.calendarSettings().events[0]?.world, b: S.getSettings().characters.filter(c => c.birthday).map(c => c.id).sort() })); ok('the ticked ones are in, for this world', got.n === 16 && got.w === 'Bleach', JSON.stringify(got) + t);
  ok('both Kisukes and Yoruichi and Shinji got theirs', got.b.join() === 'id-evil-0000,id-good-5858,id-shin-2222,id-yoru-1111', got.b.join()); ok('not twice', await add.isDisabled()); 
});
await step('the window over the menu', async () => {
  await cal.getByText('Open the calendar').click(); const w = page.locator('.wkc-dialog'); await w.waitFor(); ok('it opens in front of the menu', await page.evaluate(() => { const r = document.querySelector('.wkc-dialog').getBoundingClientRect(); return Boolean(document.elementFromPoint(r.left + r.width / 2, r.top + 30)?.closest('.wkc-dialog')); })); await shot(page, `${P}-over`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(150); ok('Escape closes only it', await w.count() === 0 && await cal.isVisible());
});
ok('nothing sticks out sideways', await page.evaluate(() => { const d = document.querySelector('.sillynpc-scene-parts'); const w = d.getBoundingClientRect().right + 2; const out = [...d.querySelectorAll('*')].filter(x => { const r = x.getBoundingClientRect(); return r.width && r.right > w && !x.closest('[hidden]'); }); globalThis.OUT = out.slice(0, 3).map(x => x.className + ' ' + x.textContent.slice(0, 40)); return !out.length; }), JSON.stringify(await page.evaluate(() => globalThis.OUT)));
await step('head switch', async () => {
  const head = page.locator('.sillynpc-pane-head .sillynpc-switch').last(); await head.click(); await page.waitForTimeout(120); ok('Scene off: only its header and a line', !(await page.locator('.sillynpc-scene-parts').isVisible())); ok('and the calendar with it', await page.evaluate(() => !C.calendarOn() && C.calendarSettings().enabled)); await shot(page, `${P}-off`); await head.click(); await page.waitForTimeout(120); ok('on again: all there', await page.locator('.sillynpc-scene-parts').isVisible() && await page.evaluate(() => C.calendarOn() && C.calendarSettings().events.length === 16));
});
await step('birthday tab', async () => {
  await page.evaluate(async () => { (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'characters', charId: 'id-yoru-1111' }); await wait(1200); }); const tab = page.locator('.sillynpc-cv-tab[data-tab="birthday"]').first(); await tab.scrollIntoViewIfNeeded(); await tab.click(); const card = page.locator('[data-pane="birthday"]'); ok('the list\'s day is there', await card.locator('[aria-label="Day"]').inputValue() === '1');
  await card.locator('[aria-label="Month"]').selectOption('2'); await card.locator('[aria-label="Day"]').fill('31'); ok('February 31 is said to be none', /no day 31/.test(await card.innerText())); await card.locator('[aria-label="Day"]').fill('9'); await card.locator('[aria-label="Who knows it"]').selectOption('some'); await card.locator('[aria-label="Add somebody who knows"]').selectOption('id-good-5858'); await shot(page, `${P}-birthday`);
  ok('saved on the card', await page.evaluate(() => { const b = S.getSettings().characters.find(c => c.id === 'id-yoru-1111').birthday; return b.month === 2 && b.day === 9 && b.knows === 'some' && b.who[0] === 'id-good-5858'; }));
});
console.log(errs.filter(l => /PAGEERROR|alendar/.test(l)).slice(0, 8).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL OK'); await b.close();
