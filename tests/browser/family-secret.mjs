// The Family tree tab: a secret relationship for any two people with a few presses and nothing typed, changing and removing one, what the
// story is told, and that the tree makes room for itself: no line over a card, names whole, no jump on a redraw. W=1280|390|360 is the
// width of the screen. MODE=look only takes pictures of the tree (for a before and after).
import { open, ready, shot, NOISE } from './open.mjs';
const W = Number(process.env.W || 1280); const phone = W < 700; const tag = process.env.TAG || 'family';
const { b, page, log } = await open(phone ? { width: W, height: 800, touch: true } : { width: W, height: 950 }); page.setDefaultTimeout(6000); await ready(page);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : String(x).slice(0, 700)); };
const press = (l) => (phone ? l.tap() : l.click());

await page.evaluate(async () => {
  toastr.options.timeOut = 1; const S = (await import(WK + 'src/settings.js')).getSettings(); globalThis.S = S;
  const pic = (c) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80'><rect width='80' height='80' fill='${c}'/></svg>`)}`;
  S.characters = S.characters.filter(c => !String(c.id).startsWith('id-fam-'));
  ['Rolf', 'Uri', 'Rhea', 'Ivo', 'Karin', 'Yula', 'Isaac', 'Tamsin', 'Bram Oakhollow'].forEach((name, i) => S.characters.push({ id: `id-fam-${name}`, name, category: '', color: '#88aacc', aliases: [], images: [], imageUrl: pic(`hsl(${i * 40} 50% 50%)`), statusOverrides: {} }));
  const p = (child, ...of) => of.map(parent => ({ parent, child, kind: 'birth' })); const U = (what, of, k = '') => `Unknown ${what} ${of}${k}`;
  const [u1, u2, u3, u4, u5] = [U('parent', "in Mara's family"), U('parent', "in Mara's family (2)"), U('sibling', "in Mara's family (3)"), U('aunt or uncle', 'of Mara'), U('parent', 'of Mara')];
  const kin = await import(WK + 'src/cognition-kin-core.js'); globalThis.K = await import(WK + 'src/cognition-kin.js');
  globalThis.F = () => K.canonWorld(''); globalThis.KC = kin; globalThis.start = kin.worldFromFile({
    people: [...[u1, u2, u3, u4, u5].map(name => ({ name, unknown: true })), { name: 'Old Soren', died: true }, { name: 'Kestrel Kaye', died: true }, { name: 'Saskia Vale', died: true }, { name: 'Mara', died: true }],
    parents: [...p('Rolf', 'Old Soren'), { parent: 'Old Soren', child: 'Mara', kind: 'birth', secret: { on: true, knownBy: ['Old Soren', 'Rolf'] } }, ...p('Uri', 'Rolf', 'Kestrel Kaye'), ...p(u2, u1), ...p(u3, u1), ...p(u4, u2), ...p(u5, u2), ...p('Saskia Vale', u4), ...p('Mara', u5),
      ...p('Rhea', 'Emil Vale', 'Saskia Vale'), ...['Ivo', 'Karin', 'Yula'].flatMap(c => p(c, 'Mara', 'Isaac'))],
    partners: [{ a: 'Rolf', b: 'Kestrel Kaye', kind: 'widowed' }, { a: 'Emil Vale', b: 'Saskia Vale', kind: 'widowed' }, { a: 'Mara', b: 'Isaac', kind: 'widowed' }],
  }, K.cardsOf(''));
  K.saveDefaultWorld(structuredClone(start));
  (await import(WK + 'src/ui-manage.js')).openManagePopup({ tab: 'cognition' }); await wait(1200);
});
const tab = page.locator('.snpc-cog-live button', { hasText: 'Family tree' }).first();
await tab.scrollIntoViewIfNeeded(); await press(tab); await page.waitForTimeout(700);
const view = page.locator('.snpc-ft-viewport'); const side = page.locator('.snpc-ft-side'); const card = (n) => page.locator('.snpc-ft-card', { hasText: n }).first();
if (process.env.MODE === 'look') {
  await view.evaluate(v => v.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await shot(page, `${tag}-${W}`);
  await press(page.locator('.snpc-ft-tools button', { hasText: 'Fit all' })); await page.waitForTimeout(300); await view.screenshot({ path: `${process.env.WK_SHOTS}/${tag}-${W}-tree.png` }); await page.evaluate(async () => { K.saveDefaultWorld(KC.normalizeWorld({})); await wait(1500); }); await b.close(); process.exit(0);
}
let taps = 0; const tap = async (l) => { taps++; await l.scrollIntoViewIfNeeded(); await press(l); await page.waitForTimeout(150); };
const choice = (t) => side.locator('.snpc-ft-choice', { hasText: new RegExp(`^${t}$`) }).first();
/** What the open tree and each side of a pair can tell. */
const told = (a, b) => page.evaluate(([a, b]) => { const w = F(); const { nameOf, keyOf } = KC.kinNames(w, K.cardsOf('')); const line = (v) => KC.familyLines(w, keyOf(a), nameOf, { viewer: v ? keyOf(v) : null }).find(f => f.key === keyOf(b))?.line || ''; return { all: line(''), a: line(a), b: line(b) }; }, [a, b]);
/** Lines that run over a card, cards over cards, and names cut off, as drawn. */
const faults = () => page.evaluate(() => {
  const out = []; const cards = [...document.querySelectorAll('.snpc-ft-card')].map(c => ({ n: c.textContent, x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight }));
  for (const c of document.querySelectorAll('.snpc-ft-card')) { const t = c.querySelector('.snpc-ft-card-text'); const m = c.querySelector('.snpc-ft-card-name'); if (m.scrollHeight > m.clientHeight + 2 || t.scrollWidth > t.clientWidth + 1 || t.offsetHeight > c.clientHeight + 1) out.push(`cut off: ${c.textContent}`); }
  for (const p of document.querySelectorAll('.snpc-ft-lines path')) { const at = p.getAttribute('d').slice(1).split(/ ?L/).map(s => s.trim().split(' ').map(Number)); at.slice(1).forEach((q, i) => { const o = at[i]; for (const c of cards) if (Math.max(o[0], q[0]) > c.x + 1 && Math.min(o[0], q[0]) < c.x + c.w - 1 && Math.max(o[1], q[1]) > c.y + 1 && Math.min(o[1], q[1]) < c.y + c.h - 1) out.push(`line over ${c.n}`); }); }
  return [...new Set(out)].join('; ');
});
ok('the tree: no line over a card, no name cut off', !(await faults()), await faults());
ok('everyone is drawn', await page.locator('.snpc-ft-card').count() === 17, await page.locator('.snpc-ft-card').count());
await view.evaluate(v => v.scrollIntoView({ block: 'center' })); await shot(page, `${tag}-${W}-new`);

// Two people nothing links yet, from the tree.
await tap(card('Isaac')); await tap(side.getByText('Secret relationship')); 
ok('the panel is on the screen', await side.evaluate(s => { const r = s.getBoundingClientRect(); return r.top < innerHeight - 120 && r.bottom > 0; }));
await shot(page, `${tag}-${W}-who`);
await tap(card('Rhea')); await tap(choice('partner')); await shot(page, `${tag}-${W}-secret`);
ok('it says what everyone else is told', /Everyone else knows nothing of it/.test(await side.innerText()), await side.innerText());
await tap(side.getByText('Keep it secret')); await page.waitForTimeout(500);
let t = await told('Isaac', 'Rhea'); console.log(`presses for two people nothing links: ${taps}`);
ok('5 presses, nothing typed', taps === 5); ok('the two know, nobody else does', t.a && t.b && !t.all, JSON.stringify(t));
ok('it says so', /Only Isaac and Rhea know/.test(await side.innerText()), await side.innerText()); ok('the tree made room', !(await faults()), await faults());
await page.waitForTimeout(600); await view.evaluate(v => v.scrollIntoView({ block: 'center' })); await shot(page, `${tag}-${W}-after`);

// Two who are cousins to everyone and siblings in truth, by the button above the tree, somebody else knowing.
taps = 0; await tap(side.locator('.snpc-ft-side-head button')); await tap(page.locator('.snpc-ft-secret-open')); await tap(card('Saskia')); await tap(card('Mara'));
ok('what they are now is picked', await choice('cousin').getAttribute('aria-pressed') === 'true'); await tap(choice('brother or sister')); await tap(choice('Isaac'));
ok('the cousins stay cousins to everyone else', /still knows: .*cousin/.test(await side.innerText()), await side.innerText()); await tap(side.getByText('Keep it secret')); await page.waitForTimeout(400);
t = await told('Saskia Vale', 'Mara'); ok('cousins in the open, siblings in truth', /cousin/.test(t.all) && /sibling/.test(t.a), JSON.stringify(t)); ok('and the tree is still clear', !(await faults()), await faults());

// Changing one: everything is filled in. Then making it known, and removing one.
await tap(card('Rhea')); const row = side.locator('.snpc-ft-rel-line', { hasText: 'Isaac' }); taps = 1; await tap(row.locator('.snpc-ft-pair-lock'));
ok('it opens filled in', await choice('partner').getAttribute('aria-pressed') === 'true' && await choice('Isaac').getAttribute('aria-pressed') === 'true', await side.innerText());
await tap(choice('Rhea').nth(0).and(side.locator('[aria-pressed]'))); await tap(side.getByText('Save', { exact: true })); await page.waitForTimeout(300);
t = await told('Isaac', 'Rhea'); console.log(`presses to change one: ${taps}`); ok('only Isaac knows now', t.a && !t.b && !t.all, JSON.stringify(t));
await tap(side.locator('.snpc-ft-side-head button')); ok('the secrets are listed', await side.locator('.snpc-ft-rel.is-secret').count() === 3, await side.innerText()); await shot(page, `${tag}-${W}-list`);
await tap(side.locator('.snpc-ft-rel.is-secret', { hasText: 'Saskia' })); await tap(side.getByText('No longer a secret')); await page.waitForTimeout(300); t = await told('Saskia Vale', 'Mara'); 
ok('making it known', /sibling/.test(t.all) || /two birth parents/.test(await side.innerText()), JSON.stringify(t) + await side.innerText());
if (await side.locator('.snpc-ft-secret-panel').count()) await tap(side.locator('.snpc-ft-side-head button').first());
await tap(card('Isaac')); await tap(side.locator('.snpc-ft-rel-line', { hasText: 'Rhea' }).locator('.snpc-ft-pair-lock')); await tap(side.getByText('Remove', { exact: true })); await tap(page.locator('dialog[open] .popup-button-ok').last()); await page.waitForTimeout(400);
t = await told('Isaac', 'Rhea'); ok('removed', !t.a && !t.b, JSON.stringify(t));

// The box for one link has the same picked names.
await tap(side.locator('.snpc-ft-rel', { hasText: 'Yula' })); const link = side.locator('.snpc-kin-secret'); await tap(link.locator('input[type=checkbox]')); await page.waitForTimeout(700);
ok('a link made secret there: the two know', await side.locator('.snpc-kin-secret .snpc-cog-chip').count() === 2, await side.innerText()); await press(link.locator('input[type=search]')); await link.locator('input[type=search]').fill('tams'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
ok('someone outside the tree can know, and stays', await page.evaluate(() => { const w = F(); const n = KC.kinNames(w, K.cardsOf('')); return w.parents.find(l => l.child === n.keyOf('Yula') && l.secret.on)?.secret.knownBy.map(n.nameOf).includes('Tamsin'); }));
await link.locator('input[type=search]').blur(); await page.waitForTimeout(400); await tap(side.locator('.snpc-kin-secret input[type=checkbox]')); await page.waitForTimeout(400);

// Someone outside the tree, picked by search; a redraw in between loses nothing.
await tap(side.locator('.snpc-ft-side-head button')); await tap(page.locator('.snpc-ft-secret-open'));
const find = side.locator('input[type=search]').first(); await press(find); await find.fill('bram'); await page.keyboard.press('Enter'); await page.waitForTimeout(200); await tap(card('Karin')); await tap(choice('parent'));
await side.getByLabel('Cover story').fill('Karin is Bram Oakhollow\'s pupil.'); 
await page.evaluate(async () => { K.saveDefaultWorld(structuredClone(F())); await wait(500); }); ok('a change elsewhere keeps what is typed', await side.getByLabel('Cover story').inputValue() === "Karin is Bram Oakhollow's pupil.");
await side.getByLabel('Cover story').blur(); await page.waitForTimeout(500); ok('and what is picked', await choice('parent').getAttribute('aria-pressed') === 'true' && await side.getByLabel('Cover story').inputValue() !== '');
await tap(side.getByText('Keep it secret')); await page.waitForTimeout(400); t = await told('Bram Oakhollow', 'Karin'); ok('someone new to the tree', t.a && t.b && !t.all, JSON.stringify(t));
ok('nothing sticks out sideways', await side.evaluate(s => s.scrollWidth <= s.clientWidth + 1 && s.getBoundingClientRect().right <= innerWidth + 1));

// What the story is told: the block's secrets, for those who know and those who do not.
const story = await page.evaluate(async () => {
  const kc = await import(WK + 'src/cognition-knowledge-core.js'); const sc = await import(WK + 'src/cognition-store-core.js'); const ks = await import(WK + 'src/cognition-kin-story-core.js');
  const w = F(); const cards = K.cardsOf('').filter(c => ['Bram Oakhollow', 'Karin', 'Ivo'].includes(c.name)); const roster = sc.makeRoster(cards); const store = sc.normalizeStore({}); const { nameOf } = KC.kinNames(w, K.cardsOf(''));
  ks.syncKinSecrets(store, [{ name: '', world: w, nameOf }], roster, { cast: new Set(cards.map(c => c.id)) });
  return Object.fromEntries(cards.map(c => { const k = kc.knowledgeFor(store, roster, c.id, { scene: cards.map(x => x.id) }); return [c.name, [...k.secrets, ...k.known].join(' | ')]; }));
});
console.log(JSON.stringify(story)); ok('Bram and Karin are told the truth, Ivo the cover', /child/.test(story['Bram Oakhollow']) && /child/.test(story.Karin) && !/child/.test(story.Ivo) && /pupil/.test(story.Ivo));

// The tree sets itself out again: a wider or narrower screen, and by hand it stays put.
const was = await page.evaluate(() => document.querySelector('.snpc-ft-inner').style.width); await page.setViewportSize({ width: phone ? 700 : 900, height: 800 }); await page.waitForTimeout(500);
ok('it is still clear at another width', !(await faults()), await faults()); await page.setViewportSize({ width: W, height: phone ? 800 : 950 }); await page.waitForTimeout(500); ok('and comes back the same', await page.evaluate(() => document.querySelector('.snpc-ft-inner').style.width) === was);
await tap(page.locator('.snpc-ft-tools .fa-plus').locator('..')); const z = await page.locator('.snpc-ft-zoom').innerText(); await view.evaluate(v => { v.scrollLeft = 60; v.scrollTop = 40; }); await page.waitForTimeout(100); const at = await view.evaluate(v => [v.scrollLeft, v.scrollTop].join());
await page.evaluate(async () => { K.saveDefaultWorld(structuredClone(F())); await wait(700); }); ok('a redraw keeps the zoom and the place', await page.locator('.snpc-ft-zoom').innerText() === z && await view.evaluate(v => [v.scrollLeft, v.scrollTop].join()) === at, `${at} ${await view.evaluate(v => [v.scrollLeft, v.scrollTop].join())}`);
await tap(page.locator('.snpc-ft-tools button', { hasText: 'Fit all' })); ok('Fit all shows everyone', await view.evaluate(v => v.scrollWidth <= v.clientWidth + 2 && v.scrollHeight <= v.clientHeight + 2));
await page.evaluate(() => K.saveDefaultWorld(KC.normalizeWorld({})));
await page.waitForTimeout(100); const errors = log.filter(l => !NOISE.test(l)); ok('no errors on the page', !errors.length, errors.join('\n')); console.log(bad ? `${bad} FAILED` : 'all fine'); await b.close(); process.exit(bad ? 1 : 0);
