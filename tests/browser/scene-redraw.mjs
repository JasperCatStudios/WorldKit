// Redraw and fit test of the Scene page and the calendar window: opens every part alone, sends every update there is, types,
// closes, opens again, switches off and on. W=1280|390|360 is the width of the screen.
import { open, ready, shot } from './open.mjs';
const W = Number(process.env.W || 1280); const phone = W < 700; const P = `r${W}`;
const { b, page, log } = await open(phone ? { width: W, height: 780, touch: true } : {}); page.setDefaultTimeout(6000); await ready(page);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
await page.evaluate(async () => {
  toastr.options.timeOut = 1; const { getSettings } = await import(WK + 'src/settings.js'); const s = getSettings(); (await import(WK + 'src/combat-access.js')).setCombatEnabled(true); s.statusTracker && (s.statusTracker.enabled = true);
  const St = await import(WK + 'src/scene-state.js'); St.setSceneEnabled(true); const c = s.scene; c.backgrounds = c.weather.enabled = c.sprites.enabled = c.explore.enabled = true;
  c.locations = ['Harbour Inn', 'Seireitei Library with a very long name indeed'].map((name, i) => ({ id: 'p' + i, name, world: 'Bleach', parentId: '', aliases: [], background: '' })); St.sceneSettings();
  globalThis.C = await import(WK + 'src/calendar-state.js'); C.setCalendarEnabled(true); const q = C.calendarSettings(); q.away.on = q.tell = true;
  const { eventSource } = await import('/scripts/events.js'); globalThis.L = []; new PerformanceObserver(l => { for (const e of l.getEntries()) L.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
  globalThis.fire = async () => { const id = SillyTavern.getContext().chat.length - 1; for (const [e, ...a] of [['worldkit-cognition-changed'], ['sillynpc-vitals-changed'], ['sillynpc-inventory-changed'], ['sillynpc-vectors-changed'], ['worldkit-scene-changed'], ['sillynpc-status-updated'], ['sillynpc-profile-updated'], ['sillynpc-tracker-look-changed'], ['worldkit-who-chosen', { name: 'Kisuke', id: '' }], ['sillynpc-phone-changed'], ['sillynpc-phone-refresh'], ['sillynpc-player-portrait-changed'], ['character_message_rendered', id], ['chat_id_changed', SillyTavern.getContext().chatId], ['connection_profile_loaded', '']]) await Promise.race([eventSource.emit(e, ...a), wait(1200)]); C.syncCalendar(); await wait(150); };
  globalThis.vis = e => e.isConnected && e.getClientRects().length > 0 && e.checkVisibility({ checkVisibilityCSS: true });
  globalThis.words = e => (e.innerText || e.getAttribute('aria-label') || e.title || e.className || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  globalThis.menu = async () => { (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'characters' }); await wait(700); [...document.querySelectorAll('dialog[open] .sillynpc-tab')].find(x => x.dataset.tab === 'modules').click(); await wait(250); [...document.querySelectorAll('dialog[open] button')].find(x => x.textContent.trim() === 'Scene').click(); await wait(500); };
  globalThis.parts = () => document.querySelector('dialog[open] .sillynpc-scene-parts'); globalThis.sc = () => { let e = parts(); while (e && !(e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e; };
  globalThis.state = (root) => JSON.stringify([...root.querySelectorAll('button, input, select, textarea, summary, h4, h3')].filter(vis).map(e => `${e.tagName}|${words(e)}|${e.type === 'checkbox' ? e.checked : e.value ?? ''}`));
  // Nothing wider than its box, no text cut, and on a phone nothing too small to tap.
  globalThis.fit = (root, phone) => { const o = []; const R = root.getBoundingClientRect(); const rolls = (e) => { for (let p = e.parentElement; p && p !== root; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return true; return false; };
    if (root.scrollWidth > root.clientWidth + 1) o.push(`scrolls sideways ${root.scrollWidth}>${root.clientWidth}`);
    for (const e of root.querySelectorAll('*')) { if (!vis(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 2 || rolls(e)) continue; if (r.right > Math.min(R.right, innerWidth) + 1 || r.left < Math.max(R.left, 0) - 1) o.push(`off the edge: ${words(e)}`);
      if (e.matches('button, .menu_button, summary, label, h4') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible') o.push(`cut: ${words(e)}`);
      if (phone && e.matches('button, .menu_button, summary, select, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]), .sillynpc-switch') && !e.disabled && (r.height < 34 && !(e.matches('.sillynpc-switch') && r.height >= 22) || r.width < 28)) o.push(`small: ${words(e)} ${Math.round(r.width)}x${Math.round(r.height)}`); }
    return [...new Set(o)].slice(0, 14); };
});
await page.evaluate(() => menu());
ok('the menu: search box, fold and close buttons clear of each other', await page.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')].at(-1); const r = ['.sillynpc-settings-search-input', '.sillynpc-fold-btn', '.popup-button-close'].map(q => [...d.querySelectorAll(q)].find(vis).getBoundingClientRect()); return !r.some((a, i) => r.slice(i + 1).some(c => a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom)); }));
const res = await page.evaluate(async (phone) => {
  const out = []; const say = (n, v, x = '') => out.push([n, v, String(x).slice(0, 900)]); const keys = [...parts().querySelectorAll(':scope > section > .sillynpc-scene-fold')].map(f => f.dataset.fold);
  const at = (k) => parts().querySelector(`[data-fold="${k}"]`); say('the page itself fits', !fit(parts().parentElement, phone).length, fit(parts().parentElement, phone).join('; '));
  for (const k of keys) {
    const title = at(k).querySelector('.sillynpc-scene-fold-title').textContent; for (const f of parts().querySelectorAll('.sillynpc-scene-fold[open]')) f.querySelector(':scope > summary').click(); await wait(60);
    at(k).querySelector(':scope > summary .sillynpc-scene-fold-title').click(); await wait(250);
    // two rounds: a part can hold parts that only appear once it is open
    for (let i = 0; i < 2; i++) { for (const d of at(k).querySelectorAll('details:not([open])')) if (vis(d)) { d.querySelector('summary').click(); await wait(70); } await wait(350); }
    await fire(); L.length = 0; const S = sc(); const was = state(parts()); if (S) S.scrollTop = at(k).offsetTop + Math.min(200, at(k).offsetHeight / 2); await wait(60); const B = (S || document.body).getBoundingClientRect(); const eye = document.elementFromPoint(B.left + B.width / 2, B.top + B.height / 2); const top = eye.getBoundingClientRect().top; const y0 = S?.scrollTop ?? 0; const id = (e) => `${e.tagName}|${e.className}|${words(e)}`; const eyeId = id(eye); const nth = [...at(k).querySelectorAll('*')].filter(e => id(e) === eyeId).indexOf(eye); const again = () => eye.isConnected ? eye : [...at(k).querySelectorAll('*')].filter(e => id(e) === eyeId)[Math.max(0, nth)] || at(k); const shut = () => [...at(k).querySelectorAll('details:not([open])')].filter(vis).map(d => words(d.querySelector('summary')));
    await fire(); say(`${title}: stays open after an update`, at(k).open && !shut().length, shut().join()); const now = state(parts()); let d = ''; if (now !== was) { const a = JSON.parse(was), z = JSON.parse(now); d = `${a.length}>${z.length} ${z.filter(x => !a.includes(x)).slice(0, 3)} / ${a.filter(x => !z.includes(x)).slice(0, 3)}`; }
    say(`${title}: same things, nothing twice`, now === was, d); say(`${title}: the page does not jump`, Math.abs(again().getBoundingClientRect().top - top) < 3, `${words(eye)} ${top}>${again().getBoundingClientRect().top} scrolled ${y0}>${S?.scrollTop}`); say(`${title}: quick`, !L.some(x => x > 400), L.join());
    const f = fit(at(k), phone); say(`${title}: fits`, !f.length, f.join('; '));
    const box = [...at(k).querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), textarea')].filter(e => vis(e) && !e.readOnly && !e.disabled)[0];
    if (box) { const v0 = box.value; box.focus({ preventScroll: true }); const v = box.type === 'number' ? '4' : 'typed'; box.value = v; await fire(); say(`${title}: a box you type in is left alone`, box.isConnected && box.value === v && document.activeElement === box, words(box)); box.value = v0; box.blur(); await wait(60); }
    const sw = at(k).querySelector(':scope > summary .sillynpc-switch'); if (sw) { sw.click(); await wait(120); const off = at(k).open; sw.click(); await wait(400); say(`${title}: off folds it, on brings it back`, !off && at(k).open, `${off} ${at(k).open}`); }
  }
  // left, and opened again: one page, the same parts
  const heads = () => [...document.querySelectorAll('dialog[open] .sillynpc-scene-parts > section > h4, dialog[open] .sillynpc-scene-parts .sillynpc-scene-fold-title')].map(x => x.textContent).join('|'); const h0 = heads(); const o0 = [...parts().querySelectorAll('.sillynpc-scene-fold[open]')].map(x => x.dataset.fold).join();
  for (let i = 0; i < 3; i++) { [...document.querySelectorAll('dialog[open]')].at(-1).querySelector('.popup-button-close, .popup-button-ok').click(); await wait(600); await menu(); } const o1 = [...parts().querySelectorAll('.sillynpc-scene-fold[open]')].map(x => x.dataset.fold).join();
  say('closed and opened 3 times: the same page once', heads() === h0 && document.querySelectorAll('.sillynpc-scene-parts').length === 1, heads()); say('and the same part open', o0 === o1, `${o0} / ${o1}`);
  // the maps are drawn once when the page comes back with them open
  if (!at('explore').open) { at('explore').querySelector('.sillynpc-scene-fold-title').click(); await wait(100); } const m = at('explore/maps'); if (!m.open) { m.querySelector('summary').click(); await wait(400); }
  [...document.querySelectorAll('dialog[open] button')].find(x => x.textContent.trim() === 'Combat').click(); await wait(300); [...document.querySelectorAll('dialog[open] button')].find(x => x.textContent.trim() === 'Scene').click(); let seen = 0; const mo = new MutationObserver(l => { for (const r of l) for (const n of r.addedNodes) if (n.classList?.contains('wk-exped-world')) seen++; }); mo.observe(parts(), { childList: true, subtree: true }); await wait(900); mo.disconnect(); say('coming back with the maps open draws them once', seen <= 1 && !!at('explore').querySelector('.wk-exped-world'), seen);
  // the main switch, first at the top
  const pane = parts().parentElement; const main = [...document.querySelectorAll('dialog[open] .sillynpc-switch')].filter(vis)[0]; say('the first switch on the page is Scene itself', main.compareDocumentPosition(parts()) & 4 && !parts().contains(main)); if (sc()) sc().scrollTop = 0;
  main.click(); await wait(200); await fire(); const left = [...pane.querySelectorAll('button, input, select, summary, h4')].filter(e => vis(e) && !e.closest('.sillynpc-switch')); say('Scene off: only the switch and one line', !vis(parts()) && !left.length, left.map(words).join()); main.click(); await wait(300); say('and on again brings it all back', vis(parts()) && heads() === h0, heads());
  return out;
}, phone);
for (const [n, v, x] of res) ok(n, v, x);
await page.evaluate(() => { for (const f of parts().querySelectorAll('.sillynpc-scene-fold[open]')) f.open = false; if (sc()) sc().scrollTop = 0; }); await page.waitForTimeout(300); await shot(page, `${P}-page`);
// the calendar's own window and bar
await page.evaluate(async () => { [...document.querySelectorAll('dialog[open]')].at(-1).querySelector('.popup-button-close, .popup-button-ok').click(); await wait(600); });
const win = await page.evaluate(async (phone) => {
  const out = []; const say = (n, v, x = '') => out.push([n, v, String(x).slice(0, 500)]); const D = () => document.querySelector('.wkc-dialog'); const by = (t) => [...D().querySelectorAll('button')].filter(vis).find(x => x.textContent.trim() === t || x.getAttribute('aria-label') === t);
  for (let i = 0; i < 3; i++) { WorldkitCalendar.open(); await wait(150); D().close(); await wait(120); } say('calendar: opened and closed 3 times leaves nothing behind', !D()); WorldkitCalendar.open(); WorldkitCalendar.open(); await wait(250); say('calendar: only ever one window', document.querySelectorAll('.wkc-dialog').length === 1);
  for (const [name, t] of [['month', ''], ['new event', 'Add'], ['set the date', 'Set the date']]) { if (t) { const x = by(t); if (!x) { say(`calendar, ${name}: there`, false, [...D().querySelectorAll('button')].map(words).join()); continue; } x.click(); await wait(150); } const was = state(D()); await fire(); say(`calendar, ${name}: same after an update`, state(D()) === was, `${was}\n${state(D())}`); const f = fit(D(), phone); say(`calendar, ${name}: fits`, !f.length, f.join('; ')); const c = by('Cancel'); if (c) { c.click(); await wait(120); } }
  D().close(); await wait(150); return out;
}, phone);
for (const [n, v, x] of win) ok(n, v, x);
await page.evaluate(async () => { const s = C.calendarSettings(); s.enabled = true; }); console.log([...new Set(log.filter(l => /PAGEERROR/.test(l)))].slice(0, 5).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL OK'); await b.close();
