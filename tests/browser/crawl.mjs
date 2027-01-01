// Every page of the WorldKit menu: types while updates arrive, scrolls, flips switches, leaves and comes back, closes and opens again.
// node crawl.mjs characters person library combat appearance ... (person: one character's own pages; PHONE=1: phone size)
import { open, ready, NOISE } from './open.mjs';
const phone = process.env.PHONE === '1'; const tabs = process.argv.slice(2);
const { b, page, log } = await open(phone ? { width: 390, height: 780, touch: true } : {});
await page.route(/\/api\/(settings|chats)\/save/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"result":"ok"}' }));
await ready(page);
await page.evaluate(async () => {
  const { getSettings } = await import(WK + 'src/settings.js'); const s = getSettings();
  const ca = await import(WK + 'src/combat-access.js'); ca.setCombatEnabled(true); s.scene && (s.scene.enabled = true); s.statusTracker && (s.statusTracker.enabled = true); s.sound && (s.sound.enabled = true);
  const { eventSource } = await import('/scripts/events.js'); const cog = await import(WK + 'src/cognition.js'); const mind = cog.cognitionRoster();
  try { for (let i = 0; i < 30; i++) cog.addByHand('memory', { holder: 'id-yoru-1111', title: 'Memory number ' + i, summary: 'Something happened '.repeat(6) }); } catch (e) { console.warn('seed ' + e.message); }
  const rev = await import(WK + 'src/cognition-rev.js');
  const { openManagePopup } = await import(WK + 'src/ui-manage.js'); globalThis.openM = openManagePopup;
  globalThis.F = []; globalThis.note = (where, kind, what) => { const k = `${where} :: ${kind} :: ${what}`; if (!F.includes(k)) F.push(k); };
  globalThis.longest = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) { longest = Math.max(longest, e.duration); if (e.duration > 700) note(globalThis.at || '', 'SLOW', Math.round(e.duration / 500) * 500 + 'ms ' + (globalThis.step || '')); } }).observe({ entryTypes: ['longtask'] });
  // everything that tells a screen to draw itself again while the menu is open
  globalThis.fire = async () => {
    const id = SillyTavern.getContext().chat.length - 1; rev.bumpCognitionRevision?.();
    for (const [e, ...a] of [['worldkit-cognition-changed'], ['sillynpc-vitals-changed'], ['sillynpc-inventory-changed'], ['sillynpc-vectors-changed'], ['worldkit-scene-changed'], ['sillynpc-status-updated'], ['sillynpc-profile-updated'], ['sillynpc-tracker-look-changed'], ['worldkit-who-chosen', { name: 'Kisuke', id: '' }], ['sillynpc-rivalry-changed'], ['sillynpc-talk-changed'], ['sillynpc-phone-changed'], ['sillynpc-phone-refresh'], ['worldkit-sound-map-changed'], ['sillynpc-player-portrait-changed'], ['character_message_rendered', id], ['sillynpc-message-rendered', document.querySelector(`.mes[mesid="${id}"]`), id], ['connection_profile_loaded', '']]) { try { await Promise.race([eventSource.emit(e, ...a), wait(1500)]); } catch (err) { note(at, 'ERROR', e + ' ' + err.message); } }
    for (const e of ['worldkit-activities-changed', 'worldkit-workflows-changed']) window.dispatchEvent(new CustomEvent(e)); await wait(350);
  };
  globalThis.dlg = () => [...document.querySelectorAll('dialog[open]')].find(d => d.querySelector('.sillynpc-manage'));
  globalThis.vis = e => e && e.isConnected && e.getClientRects().length > 0 && e.checkVisibility({ checkVisibilityCSS: true });
  globalThis.panel = () => [...dlg().querySelectorAll('.sillynpc-tab-panel')].find(vis);
  globalThis.words = e => (e?.innerText || e?.getAttribute?.('aria-label') || e?.title || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  globalThis.nameOf = e => (e.getAttribute('aria-label') || e.placeholder || e.title || words(e.closest('label')) || words(e.closest('.sillynpc-setting, .sillynpc-setting-row')) || e.id || e.className || '').replace(/\s+/g, ' ').slice(0, 60);
  globalThis.TABSEL = '.sillynpc-charview-tab, .sillynpc-combat-view, [role=tab], [class*="-tabs"] > button, .snpc-cog-tab';
  globalThis.subtabs = () => [...panel().querySelectorAll(TABSEL)].filter(vis);
  globalThis.count = () => { const m = {}; for (const e of panel().querySelectorAll('button, .menu_button, input, select, textarea, h3, h4, summary')) if (vis(e)) { const k = e.tagName + '|' + (e.matches('input,select,textarea') ? nameOf(e) : words(e)); m[k] = (m[k] || 0) + 1; } return m; };
  globalThis.diff = (a, z) => { const o = []; for (const k of new Set([...Object.keys(a), ...Object.keys(z)])) if ((a[k] || 0) !== (z[k] || 0)) o.push(`${k.slice(0, 60)} ${a[k] || 0}>${z[k] || 0}`); return o; };
  globalThis.scroller = () => { let best = null; for (const e of [panel(), ...panel().querySelectorAll('*')]) if (vis(e) && e.scrollHeight - e.clientHeight > 60 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.tagName !== 'TEXTAREA' && (!best || e.clientHeight > best.clientHeight)) best = e; return best; };
  globalThis.clear = async (w) => { for (let i = 0; i < 6; i++) { const l = [...document.querySelectorAll('dialog[open]')].filter(d => d !== dlg()); if (!l.length) return; note(at, 'POPUP LEFT OPEN ' + (w || ''), words(l.at(-1))); (l.at(-1).querySelector('.popup-button-cancel') || l.at(-1).querySelector('.popup-button-ok, .popup-button-close'))?.click(); await wait(500); } };
  globalThis.goPath = async (tab, path) => { await clear(step); dlg().querySelector(`.sillynpc-tab[data-tab="${tab}"]`).click(); await wait(180); if (globalThis.CHAR && tab === 'characters') { openM({ tab, charId: CHAR }); await wait(250); } for (const p of path) { const t = subtabs().find(x => words(x) === p); if (!t) return false; t.click(); await wait(200); } for (const d of panel().querySelectorAll('details')) d.open = true; await wait(120); return true; };
});
const run = (tab) => page.evaluate(async (tab) => { globalThis.CHAR = ''; if (tab === 'person') { tab = 'characters'; globalThis.CHAR = 'id-yoru-1111'; }
  const seen = new Set(), queue = [[]], pages = [];
  if (!dlg()) { openM({ tab }); await wait(900); }
  while (queue.length && pages.length < 45) {
    const path = queue.shift(); at = (CHAR ? 'person' : tab) + (path.length ? ' > ' + path.join(' > ') : ''); step = 'open';
    if (!await goPath(tab, path)) continue; pages.push(at); const stat = globalThis.stat ||= {};
    const subs = subtabs(); if (path.length < (globalThis.CHAR ? 1 : 3)) for (const t of subs) { const w = words(t); if (w && !path.includes(w)) { const key = w + '|' + (path.length ? path[0] : ''); const active = subs.filter(x => x.parentElement === t.parentElement).map(words); const base = path.filter(p => !active.includes(p)); const k = [...base, w].join('>'); if (!seen.has(k)) { seen.add(k); queue.push([...base, w]); } } }
    const cut = () => { const W = panel().getBoundingClientRect(); const o = []; for (const e of panel().querySelectorAll('button, .menu_button, input, select')) { if (!vis(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 4) continue; let sc = false; for (let p = e.parentElement; p && p !== panel().parentElement; p = p.parentElement) { const c = getComputedStyle(p); if (/auto|scroll/.test(c.overflowX) && p.scrollWidth > p.clientWidth + 2 && r.left >= p.getBoundingClientRect().left - p.scrollLeft - 2) sc = true; } if (!sc && (r.left < W.left - 6 || r.right > W.right + 6)) o.push(`${words(e) || nameOf(e)} (${Math.round(r.left - W.left)}..${Math.round(r.right - W.right)})`); } return o; };
    { const o = cut(); if (o.length) note(at, 'OFF THE EDGE', o.slice(0, 5).join('; ')); }
    // 1. an update arrives and nothing doubles
    const c0 = count(); const sc = scroller(); let top = 0; if (sc) { sc.scrollTop = Math.floor((sc.scrollHeight - sc.clientHeight) / 2); top = sc.scrollTop; }
    const folds = [...panel().querySelectorAll('details')].filter(vis); const texts = folds.map(d => words(d.querySelector('summary'))); step = 'update'; let muts = 0; const mo = new MutationObserver(l => { muts += l.length; }); mo.observe(panel(), { childList: true, subtree: true }); await fire(); mo.disconnect(); if (texts.length && [...panel().querySelectorAll('details')].filter(vis).some(d => !d.open && texts.includes(words(d.querySelector('summary'))))) note(at, 'SECTION FOLDED SHUT by an update', [...panel().querySelectorAll('details')].filter(d => vis(d) && !d.open).map(d => words(d.querySelector('summary'))).slice(0, 5).join(', ')); for (const d of panel().querySelectorAll('details')) d.open = true; const c1 = count(); const d1 = diff(c0, c1); if (d1.length) note(at, 'CHANGED BY AN UPDATE', d1.slice(0, 6).join('; '));
    if (sc) { const now = sc.isConnected ? sc : scroller(); if (!now || Math.abs(now.scrollTop - top) > 40) note(at, 'SCROLL JUMP on update', `${top}>${now?.scrollTop}`); }
    // 2. typing survives an update
    step = 'typing'; const fields = [...panel().querySelectorAll('input:not([type]), input[type=text], input[type=search], input[type=number], textarea')].filter(e => vis(e) && !e.disabled && !e.readOnly); let n = 0; const kinds = new Set();
    for (const f of fields) { const k = nameOf(f); if (kinds.has(k) || n >= 14) continue; kinds.add(k); n += 1; if (!f.isConnected) continue; const was = f.value; f.focus(); const v = f.type === 'number' ? '3' : was + ' zq'; f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); await wait(60);
      if (document.activeElement !== f) { note(at, 'FOCUS LOST while typing', k); continue; } await fire();
      if (!f.isConnected) note(at, 'BOX REPLACED while typing', k); else if (f.value !== v) note(at, 'TEXT LOST while typing', `${k}: ${v.slice(-12)}>${f.value.slice(-12)}`); else if (document.activeElement !== f) note(at, 'FOCUS LOST on update', k);
      if (f.isConnected) { f.value = was; f.dispatchEvent(new Event('input', { bubbles: true })); f.blur(); await wait(60); } if (!dlg()) { note(at, 'MENU CLOSED', k); openM({ tab }); await wait(700); await goPath(tab, path); } }
    // 3. a switch shows what was picked, and the page stays where it was
    step = 'switches'; await goPath(tab, path); const boxes = () => [...panel().querySelectorAll('input[type=checkbox]')].filter(vis); const N = Math.min(boxes().length, 30); stat[at] = `${muts} redraw changes, ${n} boxes typed in, ${N} switches`;
    for (let i = 0; i < N; i++) { const x = boxes()[i]; if (!x || x.disabled) continue; const k = nameOf(x); if (/delete|reset|remove|select/i.test(k)) continue; const s2 = scroller(); x.scrollIntoView({ block: 'center' }); const t0 = s2?.scrollTop ?? 0; const was = x.checked, L = boxes().length; x.click(); await wait(250); if ([...document.querySelectorAll('dialog[open]')].length > 1) note(at, 'popup from switch', k); if ([...document.querySelectorAll('dialog[open]')].at(-1) !== dlg()) { [...document.querySelectorAll('dialog[open]')].at(-1)?.querySelector('.popup-button-cancel, .popup-button-ok')?.click(); await wait(300); continue; }
      const y = x.isConnected ? x : boxes().find(z => nameOf(z) === k); if (y && y.checked === was) note(at, 'SWITCH DID NOT TAKE', k); const s3 = s2?.isConnected ? s2 : scroller(); if (s3 && Math.abs(s3.scrollTop - t0) > 60 && Math.abs(boxes().length - L) < 3) note(at, 'SCROLL JUMP on a switch', `${k} ${Math.round(t0)}>${Math.round(s3.scrollTop)}`); if (y && vis(y)) { y.click(); await wait(160); } }
    // 4. leaving and coming back draws it once
    step = 'back'; await goPath(tab, path); const c2 = count(); dlg().querySelector(`.sillynpc-tab[data-tab="${tab === 'advanced' ? 'writing' : 'advanced'}"]`).click(); await wait(150); await goPath(tab, path); await wait(150); const d2 = diff(c2, count()); if (d2.length) note(at, 'DIFFERENT AFTER COMING BACK', d2.slice(0, 6).join('; '));
  }
  // 5. close, open again
  step = 'reopen'; at = tab; await goPath(tab, []); const c4 = count(); const close = dlg().querySelector('.popup-button-close, .popup-button-ok'); close?.click(); await wait(700); if (dlg()) { note(tab, 'WILL NOT CLOSE', ''); } else { openM({ tab }); await wait(900); if (document.querySelectorAll('dialog[open] .sillynpc-manage').length !== 1) note(tab, 'MENUS OPEN', String(document.querySelectorAll('dialog[open] .sillynpc-manage').length)); await goPath(tab, []); const d4 = diff(c4, count()); if (d4.length) note(tab, 'DIFFERENT AFTER REOPENING', d4.slice(0, 6).join('; ')); }
  return pages;
}, tab);
for (const t of tabs) { try { const p = await Promise.race([run(t), new Promise((_, r) => setTimeout(() => r(new Error('FROZE, last at ')), 240000))]); console.log(`## ${t}: ${p.length} pages: ${p.map(x => x.replace(t, '').replace(' > ', '')).join(', ')}`); } catch (e) { console.log('## ' + t + ' FAILED ' + e.message.slice(0, 300)); try { console.log(await page.evaluate(() => at + ' ' + step)); } catch { } } }
console.log(await page.evaluate(() => stat)); console.log((await page.evaluate(() => F)).join('\n')); console.log([...new Set(log.filter(l => !NOISE.test(l)))].slice(0, 25).join('\n'));
await b.close();
