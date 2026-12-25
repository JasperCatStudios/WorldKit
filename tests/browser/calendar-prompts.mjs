// What the model is sent, with the calendar never on, on, and switched off again. OUT=file writes the plain ones.
import fs from 'node:fs'; import { open, ready } from './open.mjs';
const M = 'http://127.0.0.1:8198'; const say = (t) => fetch(`${M}/say`, { method: 'POST', body: t }); const log = async () => (await fetch(`${M}/log`)).json();
const { b, page, log: errs } = await open(); await ready(page);
const NEW = process.env.OLD !== '1'; let bad = 0;
const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
await page.evaluate(async () => {
  const c = SillyTavern.getContext(); $('#main_api').val('openai').trigger('change'); await wait(500);
  $('#chat_completion_source').val('custom').trigger('change'); await wait(300);
  $('#custom_api_url_text').val('http://127.0.0.1:8198/v1').trigger('input'); $('#custom_model_id').val('mock').trigger('input'); $('#stream_toggle').prop('checked', false).trigger('input'); $('#api_button_openai').trigger('click'); await wait(2500);
  const S = await import(WK + 'src/settings.js'); const s = S.getSettings(); s.cognition.enabled = false; s.vitals.enabled = false; s.inventory.enabled = false; s.scene.enabled = false; if (s.statusTracker) s.statusTracker.enabled = false; S.saveSettings();
});
const H = (d, t) => `[ 🕰️ Time ${t} | 🗓️ ${d} | 📍 Harbour Inn - Common Room | 🌧️ Rain, 50 °F ]\n\n⟦Yoruichi⟧ "Fine."`;
const send = async (text) => { await page.evaluate(async (t) => { const c = SillyTavern.getContext(); $('#send_textarea').val(t); await c.generate('normal'); await wait(120); }, text); const l = (await log()).filter(o => o.messages?.[0]?.content?.startsWith('Write Seraphina')); return JSON.stringify(l.at(-1)?.messages); };
const fresh = () => page.evaluate(async () => { const c = SillyTavern.getContext(); await c.executeSlashCommandsWithOptions('/newchat'); await wait(1000); });
const flags = (scene, header) => page.evaluate(async ([scene, header]) => { const S = await import(WK + 'src/scene-state.js'); const H = await import(WK + 'src/scene-header-inject.js'); H.sceneHeaderSettings().enabled = header; H.saveSceneHeaderSettings(); H.applySceneHeaderPrompt(); S.setSceneEnabled(scene); await wait(200); }, [scene, header]);
const cal = (o) => page.evaluate(async (o) => { const C = await import(WK + 'src/calendar-state.js'); Object.assign(C.calendarSettings(), o); C.setCalendarEnabled(o.enabled); await wait(200); }, o);
const run = async () => { await fresh(); await log(); const out = []; for (const [t, r] of [['Hello there.', H('Monday, June 04, 1182', '09:10 AM')], ['I sit down.', H('Monday, June 04, 1182', '09:15 AM')], ['And I wait.', 'No header here.'], ['What time is it?', H('Monday, June 04, 1182', '09:30 AM')]]) { await say(r); out.push(await send(t)); } return out; };
const plain = {};
for (const [k, sc, hd] of [['scene off, header on', false, true], ['scene on, header on', true, true], ['scene on, header off', true, false]]) { await flags(sc, hd); plain[k] = await run(); ok(`sent: ${k}`, plain[k].every(Boolean)); }
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(plain));
if (NEW) {
  const old = process.env.BASE ? JSON.parse(fs.readFileSync(process.env.BASE, 'utf8')) : null;
  if (old) for (const k of Object.keys(plain)) ok(`same as before the calendar was made: ${k}`, JSON.stringify(old[k]) === JSON.stringify(plain[k]));
  const on = { enabled: true, tell: true, play: { mode: 'medium', rate: 1 }, away: { on: true, flow: { n: 2, unit: 'weeks' }, ask: false, after: 30, maxDays: 92 }, links: { phone: true, activities: true, cognition: true, explore: true } };
  for (const [k, sc, hd] of [['scene on, header on', true, true], ['scene on, header off', true, false]]) {
    await flags(sc, hd); await cal(on); const got = await run();
    ok(`calendar on, ${k}: the block is there`, got.slice(1).every(x => /Story time: /.test(x)), got[1]);
const flat = (c) => String(c).replace(/\[Story time:[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim(); const tidy = (list) => list.map(x => JSON.parse(x).map(m => ({ ...m, content: flat(m.content) })).filter(m => m.content)); const rest = tidy(got); const was = tidy(plain[k]);
    let first = ''; rest.forEach((r, i) => r.forEach((m, j) => { if (!first && JSON.stringify(m) !== JSON.stringify(was[i][j])) first = `turn ${i} message ${j}\n${JSON.stringify(m)}\n${JSON.stringify(was[i][j])}`; }));
    ok(`calendar on, ${k}: the rest is untouched`, JSON.stringify(rest) === JSON.stringify(was), first.slice(0, 1500));
    ok(`calendar on, ${k}: header asked for only when there is one`, /Write this date and time in the scene header/.test(got[1]));
    console.log('   ', /\[Story time[^\]]*\]/.exec(got[3])?.[0]);
    // Tell off, all else on: nothing sent.
    await cal({ ...on, tell: false }); ok(`tell off, ${k}`, JSON.stringify(await run()) === JSON.stringify(plain[k]));
    // Switched off halfway: from the next message on it is as if it had never been.
    await cal(on); await fresh(); await log(); const half = [];
    for (const [i, [t, r]] of [['Hello there.', H('Monday, June 04, 1182', '09:10 AM')], ['I sit down.', H('Monday, June 04, 1182', '09:15 AM')], ['And I wait.', 'No header here.'], ['What time is it?', 'x']].entries()) { if (i === 2) await cal({ ...on, enabled: false }); await say(r); half.push(await send(t)); }
    ok(`off halfway, ${k}`, half[2] === plain[k][2] && half[3] === plain[k][3], half[2]);
  }
  const text = await page.evaluate(() => SillyTavern.getContext().chat.map(m => m.mes).join('|')); ok('no message text was changed', !/Story time|TIME HAS/.test(text));
  await flags(true, true); await cal({ ...on, enabled: false });
}
console.log(errs.filter(l => !/Stream stats|404|500 \(|Story String|stylesheet|No API|Internal S|Response length|REFUSED|AllTalk|Failed to load|not valid JSON|Ollama|GL Driver/.test(l)).slice(0, 12).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL OK'); await b.close();
