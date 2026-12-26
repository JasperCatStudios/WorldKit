// The question "Which Kisuke is in this story?" on a small screen: SillyTavern's message box stays free to tap and type in, and every answer can be
// read and pressed, with WorldKit's phone out (as a phone, as floating texts) and put away, and with the on-screen keyboard open.
// W=390|360|1280 is the width of the screen.
import { open, ready, shot } from './open.mjs';
const W = Number(process.env.W || 390); const small = W < 700; const tall = small ? 780 : 850;
const { b, page } = await open({ width: W, height: tall, touch: small }); page.setDefaultTimeout(3000); await ready(page);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x).slice(0, 400)); };

await page.evaluate(async () => {
  const ctx = SillyTavern.getContext(); const q = s => document.querySelector(s); q('#rph-homebtn').click(); await wait(200); const X = ctx.extensionSettings.sillynpc_phone; const now = Date.now();
  Object.assign(X, { enabled: true, active: { Yoruichi: true }, saved: { Yoruichi: true }, threads: { Yoruichi: Array.from({ length: 20 }, (_, i) => ({ who: 'char', name: 'Yoruichi', text: `Race you to the roof? Round ${i + 1}`, ts: now - 9e6 + i })) } });
  globalThis.look = async (out, skin, chat) => { X.phoneMin = false; X.skin = skin; ctx.eventSource.emit('sillynpc-phone-refresh'); await wait(150); q('#rph-homebtn').click(); await wait(150);
    if (chat) { q('.rph-app[data-app=messages]').click(); await wait(150); q('.rph-conv[data-id=Yoruichi]').click(); await wait(150); }
    if (!out) q('#rph-btn').click(); await wait(400); };
  globalThis.ask = async () => { const s = (await import(WK + 'src/settings.js')).getSettings(); (await import(WK + 'src/who.js')).askWho('Kisuke', s.characters.filter(c => c.name === 'Kisuke'), { again: true }); await wait(300); };
  /** What lies over an element, looked at point by point; the edges, which are round, are left out. */
  globalThis.over = (sel) => { const e = q(sel); const r = e.getBoundingClientRect(); const o = new Set(); if (r.bottom > innerHeight + 1 || r.top < 0) o.add('off the screen');
    for (let i = 0.04; i < 1; i += 0.0765) for (let j = 0.12; j < 1; j += 0.19) { const h = document.elementFromPoint(r.x + r.width * i, r.y + r.height * j); if (!e.contains(h)) o.add(h ? h.closest('[id]')?.id || h.className : 'off the screen'); } return [...o]; };
});
for (const [name, out, skin, chat] of [['phone out', true, 'cute', false], ['phone out, a conversation', true, 'cute', true], ['no phone skin, home', true, 'arc', false], ['floating texts', true, 'arc', true], ['phone put away', false, 'cute', false]]) {
  for (const [h, lines] of small ? [[tall, 1], [tall, 6], [420, 1], [340, 1]] : [[tall, 1]]) {
    const n = `${name}, ${W}x${h}${lines > 1 ? `, ${lines} lines written` : ''}`;
    try {
      await page.setViewportSize({ width: W, height: h }); await page.evaluate(a => look(...a), [out, skin, chat]); const before = await page.evaluate(() => document.querySelector('#rph-layer').getBoundingClientRect().height);
      await page.evaluate(() => ask()); const ta = page.locator('#send_textarea'); await ta.fill(''); await ta.click(); await page.keyboard.type('still typing');
      for (let i = 1; i < lines; i++) { await page.keyboard.press('Shift+Enter'); await page.keyboard.type(`line ${i}`); } await page.waitForTimeout(300);
      const r = await page.evaluate(() => { const Q = document.querySelector('.worldkit-who'); return { form: over('#send_form').filter(x => x !== 'rpg-buttons-container' && !/-btn$/.test(x)), send: over('#rightSendForm'), q: over('.worldkit-who'), scrolls: Q.scrollHeight > Q.clientHeight + 1 }; });
      ok(`${n}: the message box is free`, (await ta.inputValue()).startsWith('still typing') && !r.form.length && !r.send.length, r); ok(`${n}: the question is whole`, !r.q.length && !r.scrolls, r); await shot(page, `ask-${W}x${h}-${skin}-${out ? 'out' : 'away'}${chat ? '-chat' : ''}${lines > 1 ? '-lines' : ''}`);
      await ta.fill(''); await page.locator('.worldkit-who-later').click(); await page.waitForTimeout(200); const after = await page.evaluate(() => [document.querySelector('.worldkit-who'), document.body.dataset.worldkitWho, document.querySelector('#rph-layer').getBoundingClientRect().height]);
      ok(`${n}: afterwards all is as it was`, !after[0] && after[1] === undefined && Math.abs(after[2] - before) < 1, [before, after]);
    } catch (e) { ok(`${n} (ran)`, false, e.message); await page.evaluate(() => document.querySelector('.worldkit-who-later')?.click()); }
  }
}
await page.setViewportSize({ width: W, height: tall }); await page.evaluate(() => ask()); await page.locator('.worldkit-who-pick').nth(1).click(); await page.waitForTimeout(400); ok('an answer closes it', !await page.locator('.worldkit-who').count());
// The words, and a very long name.
for (const [what, own] of [['the story', false], ['something else', true]]) {
  const r = await page.evaluate(async (own) => { const s = (await import(WK + 'src/settings.js')).getSettings(); const two = s.characters.filter(c => c.name === 'Kisuke'); const w = await import(WK + 'src/who.js'); const o = [];
    for (const name of ['Kisuke', 'Bartholomew Featherstonehaugh-Cholmondeley of Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch']) { w.askWho(name, two, { again: true, ...(own ? { text: 'Whose texts are the ones under "{name}"?', onPick() {} } : {}) }); await wait(300); const q = document.querySelector('.worldkit-who'); const b = q.getBoundingClientRect();
      o.push([q.querySelector('.worldkit-who-title').textContent, q.getAttribute('aria-label'), q.scrollWidth <= q.clientWidth && b.left >= 0 && b.right <= innerWidth, q.querySelector('.worldkit-who-text').textContent]); if (name === 'Kisuke') q.querySelector('.worldkit-who-later').click(); } return o; }, own);
  ok(`${what}: the title`, r[0][0] === (own ? 'Which Kisuke is this?' : 'Which Kisuke is in this story?') && r[0][1] === r[0][0], r); ok(`${what}: a long name wraps`, r[1][2], r); await shot(page, `ask-${W}-long-${own ? 'else' : 'story'}`); await page.locator('.worldkit-who-later').click();
}
console.log(bad ? `${bad} bad` : 'all ok'); await b.close(); process.exit(bad ? 1 : 0);
