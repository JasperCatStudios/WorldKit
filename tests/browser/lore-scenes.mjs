// The Lore & Scenes page in a real SillyTavern: pasting a text, picking from a lorebook, typing and scrolling through a redraw, Try it,
// another chat, that it fits, and (with mock-model.mjs) that the message you are sending is the one looked up. W=1280|390|360 is the width.
// Ollama is not needed: without it texts are found by their words, and the page says so.
import { open, ready, shot, NOISE } from './open.mjs';
const W = Number(process.env.W || 1280); const phone = W < 700; const M = 'http://127.0.0.1:8198';
const { b, page, log } = await open(phone ? { width: W, height: 780, touch: true } : {}); page.setDefaultTimeout(6000); await ready(page);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : String(x).slice(0, 700)); };
const press = async (l) => { await l.scrollIntoViewIfNeeded(); await (phone ? l.tap() : l.click()); await page.waitForTimeout(150); };

const BOOK = 'WorldKit test harbour';
await page.evaluate(async (BOOK) => {
  toastr.options.timeOut = 1; globalThis.S = (await import(WK + 'src/settings.js')).getSettings(); globalThis.V = await import(WK + 'src/vector-service.js'); globalThis.L = await import(WK + 'src/lore-entries.js'); globalThis.LS = await import(WK + 'src/lore-entries-store.js');
  globalThis.vectorsWere = V.vectorSettings().enabled; S.loreEntries = {}; V.vectorSettings().enabled = true; V.vectorSettings().modules.lore.enabled = true;
  const c = SillyTavern.getContext(); await c.executeSlashCommandsWithOptions('/newchat'); await wait(900);
  const entries = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i, { uid: i, key: [`pier ${i}`], keysecondary: [], comment: `Pier ${i}`, content: i === 31 ? 'The harbour master Aldous hides a pearl under the bench of the thirty-first pier.' : `Pier number ${i} is mended every spring.`, constant: false, selective: true, order: 100, position: 0, disable: true }]));
  await c.saveWorldInfo(BOOK, { entries }, true); await c.updateWorldInfoList?.(); await wait(600);
  (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'lore' }); await wait(1200);
}, BOOK);
const view = page.locator('dialog[open] #sillynpc-lore-view'); const btn = (name) => view.getByRole('button', { name, exact: true }).first(); const row = (name) => view.locator('.snpc-lore-row', { hasText: name }).first();
const elsewhere = () => page.evaluate(async () => { await SillyTavern.getContext().eventSource.emit(L.LORE_CHANGED_EVENT); await wait(300); });
const fits = () => view.evaluate(v => { const r = v.getBoundingClientRect(); return [...v.querySelectorAll('*')].filter(e => e.getClientRects().length && !e.closest('.snpc-lore-read, option') && e.getBoundingClientRect().right > Math.min(r.right, innerWidth) + 1).map(e => e.outerHTML.slice(0, 90)).slice(0, 4).join('; '); });
const panelTop = () => view.evaluate(v => v.closest('.sillynpc-tab-panel').scrollTop);
ok('the page is there, and fits', await btn('Paste a text').isVisible() && !(await fits()), await fits()); await shot(page, `lore-${W}`);

// Pasting.
const SCENE = `# The Salt Mill\n${Array.from({ length: 60 }, (_, i) => `- Line ${i} of the night the mill burned.`).join('\n')}\n- A pressed violet lay in the heel of the boot.`;
await press(btn('Paste a text')); const text = view.locator('.snpc-lore-text'); await text.fill(SCENE); await text.evaluate(e => { e.focus(); e.setSelectionRange(12, 12); e.scrollTop = 200; });
await elsewhere(); ok('a redraw leaves the box you are in alone', await text.evaluate(e => e === document.activeElement && e.selectionStart === 12 && e.scrollTop > 150));
await text.evaluate(e => { e.scrollTop = 200; e.blur(); }); await elsewhere(); ok('left: words and place stay', await text.inputValue() === SCENE && await text.evaluate(e => e.scrollTop) > 150, await text.evaluate(e => e.scrollTop)); ok('the form fits', !(await fits()), await fits()); await shot(page, `lore-${W}-paste`);
await press(btn('Add')); await page.waitForTimeout(1500); ok('added, whole', await page.evaluate(() => LS.loreList('chat')[0]?.text) === SCENE && await row('The Salt Mill').count() === 1);

// From a lorebook.
await press(btn('Pick from a lorebook')); await view.locator('.snpc-lore-form select').first().selectOption(BOOK); await page.waitForTimeout(700);
const picks = view.locator('.snpc-lore-picks'); ok('its entries are listed', await picks.locator('.snpc-lore-pick').count() === 40, await view.locator('.snpc-lore-form').innerText());
await press(picks.locator('.snpc-lore-pick', { hasText: 'Pier 31' })); const at = await picks.evaluate(e => e.scrollTop); await elsewhere();
ok('a redraw keeps the tick, and the list where it was', at > 100 && Math.abs(await picks.evaluate(e => e.scrollTop) - at) < 3 && await picks.locator('.snpc-lore-pick', { hasText: 'Pier 31' }).locator('input').isChecked(), `${at} ${await picks.evaluate(e => e.scrollTop)}`); await shot(page, `lore-${W}-book`);
await press(btn('Add 1')); await page.waitForTimeout(1500); ok('added from the lorebook', await row('Pier 31').count() === 1);

// Reading, and the page's own place.
await press(row('The Salt Mill').getByRole('button', { name: 'Read' })); const pre = row('The Salt Mill').locator('.snpc-lore-read'); await pre.evaluate(e => { e.scrollTop = 120; }); await view.evaluate(v => { v.closest('.sillynpc-tab-panel').scrollTop = 260; }); const top = await panelTop(); await elsewhere();
ok('a text being read stays where it was', Math.abs(await pre.evaluate(e => e.scrollTop) - 120) < 3); ok('and so does the page', Math.abs(await panelTop() - top) < 3, `${top} ${await panelTop()}`); await press(row('The Salt Mill').getByRole('button', { name: 'Hide' }));
ok('every row once', await view.locator('.snpc-lore-row').count() === 2);

// Try it.
const words = view.getByLabel('Try it', { exact: true }); await words.fill('Was a pressed violet in the heel of the boot?'); await press(btn('Try it')); await page.waitForTimeout(1200); const said = () => view.locator('.snpc-lore-try-out').innerText();
ok('it says what would be sent', /Would be sent whole: The Salt Mill/.test(await said()), await said()); await shot(page, `lore-${W}-try`); ok('it still fits', !(await fits()), await fits());

// What is sent: the words are only in the message being sent.
if (await fetch(`${M}/log`).then(() => true).catch(() => false)) {
  await page.evaluate(async () => { $('#main_api').val('openai').trigger('change'); await wait(500); $('#chat_completion_source').val('custom').trigger('change'); await wait(300);
    $('#custom_api_url_text').val('http://127.0.0.1:8198/v1').trigger('input'); $('#custom_model_id').val('mock').trigger('input'); $('#stream_toggle').prop('checked', false).trigger('input'); $('#api_button_openai').trigger('click'); await wait(2500); S.cognition.enabled = false; S.vitals.enabled = false; S.inventory.enabled = false; if (S.internalStatesMode) S.internalStatesMode = 'off'; });
  const send = async (t) => { await fetch(`${M}/log`); await page.evaluate(async (t) => { $('#send_textarea').val(t); await SillyTavern.getContext().generate('normal'); await wait(300); }, t); return (await (await fetch(`${M}/log`)).json()).map(o => (o.messages || []).map(m => m.content).join('\n')).filter(x => x.includes(t)).at(-1) || ''; };
  await fetch(`${M}/say`, { method: 'POST', body: 'The rain goes on.' });
  let got = await send('Good morning.'); ok('a message that touches on nothing brings nothing', got && !got.includes('pressed violet'), got.slice(-500));
  got = await send('Was a pressed violet in the heel of the boot?'); ok('the message being sent brings its text, whole and once', got.split('Line 59 of the night').length === 2 && got.includes('Line 0 of the night'), got.slice(-900));
  await page.waitForTimeout(400); ok('and the page says so', /Last reply was given, whole: The Salt Mill/.test(await view.innerText()), await view.locator('.snpc-lore-last').innerText().catch(() => 'nothing'));
} else console.log('skip what is sent: mock-model.mjs is not running');

// Another chat.
await words.fill('Was a pressed violet in the heel of the boot?'); await press(btn('Try it')); await page.waitForTimeout(1000); await page.evaluate(async () => { await SillyTavern.getContext().executeSlashCommandsWithOptions('/newchat'); await wait(1200); });
ok('another chat: no row, and no answer, of the last one', await view.locator('.snpc-lore-row').count() === 0 && !/Salt Mill/.test(await view.innerText()), await view.innerText());

await page.evaluate(async (BOOK) => { S.loreEntries = {}; V.vectorSettings().enabled = vectorsWere; await SillyTavern.getContext().executeSlashCommandsWithOptions('/newchat'); await fetch('/api/worldinfo/delete', { method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ name: BOOK }) }); await SillyTavern.getContext().updateWorldInfoList?.(); }, BOOK);
const errors = [...new Set(log.filter(l => !NOISE.test(l) && /PAGEERROR|worldkit/i.test(l)))]; ok('no errors', !errors.length, errors.slice(0, 4).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL OK'); await b.close(); process.exit(bad ? 1 : 0);
