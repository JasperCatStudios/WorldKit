// The Content Kit's Import, Update and Remove when worlds are switched: each world shows its own. GitHub is a stand-in with
// a made-up family, so nothing is downloaded. W=1280|390|360 is the width of the screen.
import { open, ready, shot } from './open.mjs';
const W = Number(process.env.W || 1280); const { b, page, log } = await open(W < 700 ? { width: W, height: 780, touch: true } : { width: W }); page.setDefaultTimeout(8000);
const family = (name, child) => ({ format: 'worldkit-families', version: 1, name, people: [{ name: 'Yoruichi' }, { name: child }], parents: [{ parent: 'Yoruichi', child }], partners: [], circles: [{ name: `${name} house`, members: [{ name: 'Yoruichi' }, { name: child }] }], conflicts: [], pairSecrets: [] });
const files = { 'families/a.families.json': family('Kit A', 'Ada Kit'), 'families/b.families.json': family('Kit B', 'Bo Kit') };
files['catalog.json'] = { version: 1, items: [['Kit A', 'a'], ['Kit B', 'b']].map(([name, f]) => ({ type: 'families', name, file: `families/${f}.families.json`, description: 'A made-up family.', size: 400 })) };
let slow = 0; const send = (r, o) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(o) });
await page.route('https://api.github.com/**', r => send(r, /git\/trees/.test(r.request().url()) ? { tree: [] } : { default_branch: 'main' }));
await page.route('https://raw.githubusercontent.com/**', async r => { const f = Object.keys(files).find(x => r.request().url().endsWith(x)); if (slow) await new Promise(x => setTimeout(x, slow)); return f ? send(r, files[f]) : r.fulfill({ status: 404, body: '' }); });
await ready(page); let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(x)); };
await page.evaluate(async () => {
  toastr.options.timeOut = 1; globalThis.S = (await import(WK + 'src/settings.js')).getSettings; globalThis.SL = await import(WK + 'src/status-logic.js'); const M = await import(WK + 'src/ui-manage.js'); const Kin = await import(WK + 'src/cognition-kin.js');
  globalThis.dlg = () => [...document.querySelectorAll('dialog[open]')].at(-1); globalThis.until = async (f) => { for (let i = 0; i < 80 && !f(); i++) await wait(50); return f(); };
  globalThis.tab = async (t) => { [...dlg().querySelectorAll('.sillynpc-tab')].find(x => x.dataset.tab === t).click(); await wait(500); if (t === 'content') { await until(() => row('Kit A')); await wait(500); } };
  globalThis.menu = async () => { M.openManagePopup({ tab: 'characters' }); await wait(600); await tab('content'); };
  globalThis.row = (name) => [...document.querySelectorAll('.snpc-content-kit .sillynpc-setting-row')].find(x => x.querySelector('b')?.textContent === name);
  globalThis.says = (name) => [...(row(name)?.querySelectorAll('button') || [])].map(x => x.textContent.trim()).join('+');
  globalThis.press = async (name, t) => { [...row(name).querySelectorAll('button')].find(x => x.textContent.trim() === t).click(); await wait(500); if (!dlg().querySelector('.snpc-content-kit')) { dlg().querySelector('.popup-button-ok').click(); await wait(700); } await wait(300); };
  globalThis.tree = () => { const w = Kin.canonWorld('*all*') || {}; const v = Object.values(S().worldKin || {})[0] || w; return [(v.parents || []).length, (v.circles || []).length]; };
  // Two empty worlds of its own, so whatever else is in this copy of SillyTavern does not matter.
  globalThis.home = SL.getActiveSystem(); for (const n of ['Kit test 1', 'Kit test 2']) { SL.setActiveSystem(home); SL.deleteSystemPreset(n); SL.createSystem(n); }
  S().kitImported = []; delete S().kitFamilies; SL.setActiveSystem('Kit test 1');
});
const go = (w) => page.evaluate(async (n) => { SL.setActiveSystem(n); await tab('systems'); await tab('content'); }, w); const says = (n) => page.evaluate(n => says(n), n); const press = (n, t) => page.evaluate(([n, t]) => press(n, t), [n, t]);
try {
  await page.evaluate(() => menu()); ok('a new world: both have Import', await says('Kit A') === 'Import' && await says('Kit B') === 'Import', [await says('Kit A'), await says('Kit B')]);
  const about = (n) => page.evaluate(async n => { row(n).scrollIntoView({ block: 'center' }); await until(() => !/Looking/.test(row(n).innerText)); return row(n).innerText.replace(/\s+/g, ' '); }, n); const note = () => page.evaluate(() => [...document.querySelectorAll('.snpc-content-kit p.notes')].find(x => /These go into/.test(x.textContent))?.textContent);
  ok('the note names the open world', /"Kit test 1", the world you have open/.test(await note()), await note()); ok('nobody is here: it asks for the characters', /None of its characters/.test(await about('Kit A')), await about('Kit A'));
  await page.evaluate(async () => { S().characters.push({ id: 'kit-yoru', name: 'Yoruichi', category: '', aliases: [], images: [], statusOverrides: {} }); await tab('systems'); await tab('content'); }); ok('one is here: it counts them, and asks for nothing', /1 of its 2 characters is in this world/.test(await about('Kit A')) && !/Import them|Import the char/.test(await about('Kit A')), await about('Kit A'));
  await press('Kit A', 'Import'); ok('imported: the link and the circle are there', String(await page.evaluate(() => tree())) === '1,1', await page.evaluate(() => tree())); ok('and it says Update and Remove', await says('Kit A') === 'Update+Remove', await says('Kit A')); await shot(page, `kit-${W}`);
  await go('Kit test 2'); ok('the other world has Import again', await says('Kit A') === 'Import', await says('Kit A'));
  ok('the note names the other world', /"Kit test 2"/.test(await note()), await note()); ok('and nobody is in it', /None of its characters/.test(await about('Kit A')), await about('Kit A'));
  ok('every Import can be pressed', await page.evaluate(() => ['Kit A', 'Kit B'].every(n => { const x = row(n).querySelector('button'); x.scrollIntoView({ block: 'center' }); const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })));
  await press('Kit A', 'Import'); ok('it can be imported there too', String(await page.evaluate(() => tree())) === '1,1' && await says('Kit A') === 'Update+Remove', await page.evaluate(() => tree()));
  await press('Kit B', 'Import'); await press('Kit A', 'Remove'); ok('Remove takes its own and leaves the other', String(await page.evaluate(() => tree())) === '1,1' && await says('Kit A') === 'Import' && await says('Kit B') === 'Update+Remove', [await page.evaluate(() => tree()), await says('Kit A'), await says('Kit B')]);
  await go('Kit test 1'); ok('the first world still has its own', await says('Kit A') === 'Update+Remove' && await says('Kit B') === 'Import', [await says('Kit A'), await says('Kit B')]);
  await page.evaluate(async () => { const k = await import(WK + 'src/cognition-kin.js'); k.removeKitFamilies('families/a.families.json'); await tab('cognition'); await tab('content'); }); ok('taken out on another page: Import is back', await says('Kit A') === 'Import', await says('Kit A'));
  // nothing is drawn again, and the page does not move, when there is nothing new to say
  ok('no second drawing when nothing changed', await page.evaluate(async () => { await tab('systems'); [...dlg().querySelectorAll('.sillynpc-tab')].find(x => x.dataset.tab === 'content').click(); await until(() => row('Kit B')); const r = row('Kit B'); await wait(900); return r.isConnected; }));
  slow = 700; await press('Kit A', 'Import'); await page.evaluate(async () => { dlg().querySelector('.popup-button-close, .popup-button-ok').click(); await wait(300); SL.setActiveSystem('Kit test 2'); await menu(); await wait(900); }); ok('closed, switched and opened again while it was looking', await says('Kit A') === 'Import' && await says('Kit B') === 'Update+Remove', [await says('Kit A'), await says('Kit B')]);
} finally { await page.evaluate(async () => { SL.setActiveSystem(home); for (const n of ['Kit test 1', 'Kit test 2']) SL.deleteSystemPreset(n); S().kitImported = []; SillyTavern.getContext().saveSettingsDebounced(); await wait(1500); }); }
const errs = log.filter(l => /PAGEERROR/.test(l) && !/not valid JSON/.test(l)); ok('no errors on the page', !errs.length, errs.slice(0, 3)); console.log(bad ? `${bad} failed` : 'all ok'); await b.close(); process.exit(bad ? 1 : 0);
