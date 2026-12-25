// A chest in a dungeon mission, opened the way a player does: what it says for keepsakes, one keepsake, nothing at all, and items.
// walk: the party walks into the room first; else the mission was opened again while standing by the chest. W=1280|390|360.
import { open, ready, shot } from './open.mjs';
const W = Number(process.env.W || 1280); const phone = W < 700; const { b, page, log } = await open(phone ? { width: W, height: 780, touch: true } : {}); page.setDefaultTimeout(8000); await ready(page);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
await page.evaluate(async () => {
  toastr.options.timeOut = 1; const A = await import(WK + 'src/combat-access.js'); A.setCombatEnabled(true); A.setActiveCombatType('bleach'); globalThis.type = A.activeCombatType(); if (!type) throw new Error('no world rules');
  globalThis.R = await import(WK + 'modules/activities/activities-runtime.js'); globalThis.core = await import(WK + 'src/mission-core.js'); const s = R.activitySettings(); s.enabled = true; s.missionWalk = true; s.energyOn = false;
  const G = await import(WK + 'src/combat-access.js'); const P = await import(WK + 'src/mission-packs.js'); const D = await import(WK + 'src/mission-data.js'); const classes = G.genericClasses(type.id); globalThis.missions = D.missionsFor(P.packFor(type.id, classes), classes, null);
  await SillyTavern.getContext().executeSlashCommandsWithOptions('/newchat'); await wait(1200);
  WorldkitActivities.openFromMap('missions'); await wait(700); [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Make the sheet')?.click(); await wait(900);
});
for (const [name, word, o] of [['keepsakes to choose from', 'Choose one', {}], ['a single keepsake', 'A keepsake', { only: 1 }], ['nothing at all', 'Empty', { only: 0 }], ['an item and keepsakes', null, { loot: [{ name: 'Healing Salve', qty: 2, kind: 'item', note: '' }] }], ['keepsakes behind a trap', 'Choose one', { trap: true }], ['four keepsakes behind a trap', 'Choose one', { trap: true, sight: true }], ['keepsakes, mission opened again', 'Choose one', { back: true }]]) {
  try {
    await page.evaluate(async (o) => {
      let m, run, spot; for (let i = 0; i < 60 && !spot; i++) { m = core.atDifficulty(missions[0], 'normal'); run = core.startRun(m, [{ id: 'player', name: 'User' }], {}); spot = core.onMap(m, run).spots.find(s => s.kind === 'treasure'); }
      const map = core.onMap(m, run); const from = map.spots.find(s => core.waysUp(map, s.id).includes(spot.id)); Object.assign(run, { typeId: type.id, log: [], at: o.back ? spot.id : from.id, from: '' }); run.seen = [...new Set([...run.seen, run.at])];
      Object.assign(run.holds[from.id], { foes: [] }); run.done[from.id] = { fight: true, loot: true, event: true, rest: 'rest', bargain: 'left', revive: true }; Object.assign(run.holds[spot.id], { foes: [], loot: o.loot || [], trap: Boolean(o.trap) });
      if (o.only === 0) run.deck = { common: [], rare: [], risky: [] }; if (o.only === 1) run.deck = { common: run.deck.common.slice(0, 1), rare: [], risky: [] };
      if (o.sight) { const K = await import(WK + 'src/mission-keepsakes.js'); const k = K.KEEPSAKES.find(x => x.does.sight).id; for (const t of ['common', 'rare', 'risky']) run.deck[t] = run.deck[t].filter(x => x !== k); run.keeps.push({ id: k }); }
      R.saveMissionRun(run); globalThis.spotId = spot.id; WorldkitActivities.openFromMap('missions'); await wait(500);
    }, o);
    if (!o.back) { await page.locator('.wk-mission-spot.is-treasure.is-open').first().click({ force: true }); }
    const go = page.getByRole('button', { name: 'Open it', exact: true }); await go.first().waitFor({ timeout: 6000 }); await page.waitForTimeout(400); await go.first().click({ force: true });
    await page.locator('.wk-arr-open').waitFor(); await page.waitForTimeout(o.trap ? 1500 : 1000); await shot(page, `chest${W}-${word || 'item'}${o.back ? '-back' : ''}${o.trap ? '-trap' : ''}`);
    const seen = await page.evaluate(() => { const r = document.querySelector('.wk-arr-open'); const w = [...r.querySelectorAll('.wk-arr-band')].filter(x => !x.closest('.wk-arr-trap')).map(x => x.querySelector('.wk-arr-word')); const R0 = r.getBoundingClientRect(); return { words: w.map(x => x.textContent), finds: [...r.querySelectorAll('.wk-arr-find')].map(x => x.textContent), fits: [...w, ...r.querySelectorAll('.wk-arr-find')].every(x => { const q = x.getBoundingClientRect(); return q.width > 5 && q.left >= R0.left - 1 && q.right <= R0.right + 1 && q.top >= R0.top - 1 && q.bottom <= R0.bottom + 1 && q.left >= 0 && q.right <= innerWidth; }), box: [R0.width, w[0]?.getBoundingClientRect().width].map(Math.round) }; });
    ok(`${name}: says ${word || 'the item'}`, word ? seen.words.join() === word : !seen.words.length && /Healing Salve/.test(seen.finds.join()), JSON.stringify(seen)); ok(`${name}: it fits`, seen.fits, JSON.stringify(seen));
    await page.locator('.wk-arr-open').waitFor({ state: 'detached' }); await page.waitForTimeout(300); const cards = await page.locator('.wk-mission-card-here .wk-keep-cards > *').count(); const offer = await page.evaluate(() => R.missionRun().offer?.length || 0);
    ok(`${name}: the choice follows`, cards === offer && (o.only === 0 ? cards === 0 : o.only === 1 ? cards === 1 : cards > 1), `${cards} of ${offer}`);
    const look = () => page.evaluate(() => [...document.querySelectorAll('.wk-mission-card-here .wk-keep-cards > *')].filter(x => x.checkVisibility() && x.getClientRects().length).map(x => { const a = x.getBoundingClientRect(), z = x.closest('.wk-mission-card-in').getBoundingClientRect(); return a.top >= z.top - 1 && a.bottom <= z.bottom + 1 && x.scrollWidth <= x.clientWidth + 1; }));
    if (cards) { const v = await look(); ok(`${name}: they show at once, none cut`, v.length > 0 && v.every(Boolean), JSON.stringify(v)); let all = v.length; const next = page.locator('.wk-mission-card-here [aria-label="Next page"]'); if (await next.isVisible()) { console.log(`       ${v.length} of ${cards} on the first page`); await next.click(); all += (await look()).length; await page.locator('.wk-mission-card-here [aria-label="Previous page"]').click(); } ok(`${name}: every one can be reached`, all === cards, `${all} of ${cards}`); }
    if (!o.back) await shot(page, `chest${W}-pick-${name.replace(/\W+/g, '-')}`);
    if (cards) { await page.locator('.wk-mission-card-here .wk-keep-cards > *').first().click(); await page.waitForTimeout(250); ok(`${name}: and can be taken`, await page.evaluate(() => !document.querySelector('.wk-mission-card-here .wk-keep-cards') && !R.missionRun().offer)); }
  } catch (e) { ok(name, false, e.message.slice(0, 500)); await shot(page, `chest${W}-fail`); }
}
console.log([...new Set(log.filter(l => /PAGEERROR/.test(l)))].slice(0, 4).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL OK'); await b.close();
