// Puts a made-up cast (two Kisukes among them) and three replies in the throwaway copy. Run once, first.
import { open, ready } from './open.mjs';

const { b, page, log } = await open(); await ready(page);
console.log(await page.evaluate(async () => {
  const out = []; const E = WK; const tryDo = async (n, f) => { try { const r = await f(); if (r !== undefined) out.push([n, r]); } catch (e) { out.push([n, 'ERR ' + e.message]); } };
  const { getSettings, saveSettings } = await import(E + 'src/settings.js'); const s = getSettings(); s.enabled = true; s.devMode = true;
  const pic = (c) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80'><rect width='80' height='80' fill='${c}'/></svg>`)}`;
  const C = (id, name, category, color, x = {}) => ({ id, name, category, color, aliases: [], images: [], imageUrl: pic(color), statusOverrides: {}, ...x });
  s.categories = ['Timeline 0', 'Timeline 58']; s.characters = [C('id-good-5858', 'Kisuke', 'Timeline 58', '#00aa00'), C('id-yoru-1111', 'Yoruichi', 'Timeline 58', '#8800aa'), C('id-evil-0000', 'Kisuke', 'Timeline 0', '#aa0000'), C('id-shin-2222', 'Shinji', 'Timeline 0', '#aaaa00')];
  for (let i = 0; i < 24; i++) s.characters.push(C(`id-fill-${1000 + i}`, `Person ${String.fromCharCode(65 + i)}`, i % 2 ? 'Timeline 0' : 'Timeline 58', '#4477aa'));
  await tryDo('vitals', async () => { const v = await import(E + 'src/vitals.js'); v.vitalsSettings().enabled = true; v.saveVitalsSettings(); for (const n of ['Yoruichi', 'Shinji']) v.setVitalFor(n, 'health', 60); });
  await tryDo('inventory', async () => { const v = await import(E + 'src/inventory.js'); v.inventorySettings().enabled = true; v.saveInventorySettings(); for (let i = 0; i < 12; i++) v.giveItemFor('Yoruichi', { name: `Item ${i}`, qty: 1 }); v.giveItemFor('Shinji', { name: 'Hat', qty: 1 }); });
  await tryDo('cognition', async () => { const v = await import(E + 'src/cognition.js'); (v.cognitionSettings?.() || {}).enabled = true; });
  await tryDo('activities', async () => { const v = await import(E + 'modules/activities/activities-runtime.js'); const a = v.activitySettings(); a.enabled = true; a.buttonShown = true; v.saveActivitySettings(); });
  const ctx = SillyTavern.getContext(); const x = ctx.extensionSettings; if (x.sillynpc_phone) { x.sillynpc_phone.enabled = true; }
  for (const t of ['⟦Yoruichi⟧ "Morning."', '⟦Shinji⟧ "Hey."', '⟦Kisuke (Timeline 0)⟧ "Hello, me."\n\n⟦Kisuke (Timeline 58)⟧ "No."']) { ctx.chat.push({ name: ctx.name2, is_user: false, mes: t, send_date: new Date().toISOString(), extra: {}, swipe_id: 0, swipes: [t] }); ctx.addOneMessage(ctx.chat.at(-1)); }
  await ctx.saveChat(); saveSettings(); ctx.saveSettingsDebounced(); await wait(3000);
  return { out, keys: Object.entries(s).filter(([, v]) => v && typeof v === 'object' && 'enabled' in v).map(([k, v]) => [k, v.enabled]), ext: Object.keys(x).filter(k => /npc|rp|world/i.test(k)).map(k => [k, x[k]?.enabled]), types: Object.keys(s).filter(k => /type|system|world/i.test(k)) };
}).then(o => JSON.stringify(o)));
 await b.close();
