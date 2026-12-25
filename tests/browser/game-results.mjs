// Table games: what the screen says when a game ends, and that nothing of the last game or the last opponent stays behind. W=1280|390|360.
import { open, ready, shot } from './open.mjs';
const W = Number(process.env.W || 1280); const phone = W < 700; const { b, page, log } = await open(phone ? { width: W, height: 740, touch: true } : {}); page.setDefaultTimeout(8000);
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : String(JSON.stringify(x)).slice(0, 400)); };
await page.route(/\/api\/(settings|chats)\/save/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"path":"x"}' }));
// The games file with a way in at its end, so a check can lay out the cards. The screens and the rules are the real ones.
await page.route(/modules\/games\/games\.js/, async r => { const res = await r.fetch(); await r.fulfill({ response: res, body: await res.text() + '\n;globalThis.inGames = (code) => eval(code);' }); });
await page.reload(); await page.waitForFunction(() => globalThis.SillyTavern?.getContext && !document.getElementById('preloader') && globalThis.inGames, null, { timeout: 60000 }); await page.waitForTimeout(2500); await ready(page);
await page.evaluate(async () => {
  const st = document.createElement('style'); st.textContent = '#toast-container{display:none!important}'; document.head.append(st);
  SillyTavern.getContext().extensionSettings.sillynpc_games.enabled = true; const cb = document.querySelector('#rpg-game-enabled'); if (cb && !cb.checked) cb.click(); await wait(300);
  globalThis.asked = []; inGames('callApi = () => new Promise(r => asked.push(r))');
  document.querySelector('#rpg-game-btn').click(); await wait(600);
});
const G = (code) => page.evaluate(c => inGames(c), code);
const area = () => page.locator('#rpg-game-canvas').innerText(); const said = () => page.locator('#rpg-game-chat-log').evaluate(e => [...e.children].map(x => x.textContent).join('\n'));
const wait = (ms) => page.waitForTimeout(ms);
const T = async (n, f) => { try { await f(); } catch (e) { ok(`${n} (ran)`, false, e.message.slice(0, 300)); } await shot(page, `games${W}-${n}`); };
/** Starts a game against one opponent, or a table with these names. */
const start = async (type, table = null) => { await page.evaluate(async ([type, table]) => {
  inGames('gameSession++; gameState.active = true; gameState.settingUp = false; gameState.winner = null; gameState.winners = null; gameState.dispositions = {}; clearGameLog();'); globalThis.wkType = type; globalThis.wkTable = table;
  inGames("gameState.gameType = wkType; gameState.table = wkTable; $('#rpg-replay-btn, #rpg-game-summary-btn').hide(); wkTable ? initTableGame() : startClassic(wkType);"); await wait(250); }, [type, table]); };
const names = { engine: true, names: ['Mira', 'Tobin'], dealer: 'Mira' };

await T('21-dealer', async () => {
  await start('bj', names);
  await G("{ const c = (rank, val) => ({ rank, suit: '♠', val }); const s = gameState.bjT; s.dealer.cards = [c('10', 10), c('10', 10)]; s.players[0].cards = [c('10', 10), c('8', 8)]; s.players[1].cards = [c('10', 10), c('K', 10)]; s.phase = 'dealer'; s.players.forEach(p => { p.status = 'stand'; }); renderGameArea(); bjDealerT(); }");
  await wait(500); const s = await said(); const st = await G('({ w: gameState.winner, all: gameState.winners })');
  ok('21, you lose while another ties: the game counts as lost', st.w === 'bot' && !st.all.length, st);
  ok('21, you lose while another ties: the screen says the dealer won, not a draw', /Mira/.test(s) && !/draw/i.test(s), s);
  const rep = await G('gameReportText()'); ok('and so does the story', /Mira, the dealer, won/.test(rep) && !/draw/i.test(rep), rep);
  ok('no Surrender on a finished game', !(await page.locator('#rpg-surrender-btn').isVisible()));
});
await T('replay', async () => {
  const before = await said(); await page.locator('#rpg-replay-btn').click(); await wait(300); const s = await said();
  ok('Play again: the old result is gone from the talk', before.length > 0 && !/won|win/i.test(s) && (s.match(/deals twenty-one/g) || []).length === 1, s);
  ok('Surrender is back', await page.locator('#rpg-surrender-btn').isVisible());
});
await T('whist-pause', async () => {
  await start('whist'); await G("{ const c = (rank, suit) => ({ rank, suit, val: 5 }); const w = gameState.whist; w.trump = '♠'; w.playerHand = ['A', 'K', 'Q'].map(r => c(r, '♥')); w.botHand = ['2', '3', '4'].map(r => c(r, '♥')); renderGameArea(); }");
  await page.locator('.rpg-whist-hand .rpg-card').first().click(); await wait(850); // the trick lies there for a second
  const during = await area(); ok('whist, trick on the table: no card can be played', await page.locator('.rpg-whist-hand .selectable').count() === 0); await shot(page, `games${W}-whist-trick`);
  await page.locator('.rpg-whist-hand .rpg-card').first().click(); await wait(1200);
  const w = await G('({ p: gameState.whist.playerTricks, b: gameState.whist.botTricks, hand: gameState.whist.playerHand.length })'); ok('whist: one trick is counted once', w.p === 1 && w.b === 0 && w.hand === 2, w); ok('whist: it says who took it', /Trick goes to you/i.test(during), during); ok('whist: then it is your turn', /your turn/i.test(await area()));
});
await T('surrender', async () => {
  await G("addGameChatMessage('bot', 'An old remark', 'Mira')"); await page.locator('#rpg-surrender-btn').click(); await wait(300); const s = await said();
  ok('Surrender: only that is left in the talk', !/old remark/i.test(s) && s.trim().length > 0, s);
});
await T('late-word', async () => {
  await start('whist'); await page.evaluate(() => { asked.length = 0; inGames("generateAiCommentary('x', true)"); }); await wait(200); const n = await page.evaluate(() => asked.length);
  await page.locator('#rpg-back-btn').click(); await wait(200); await start('ttt'); await page.evaluate(() => asked.forEach(r => r('"A word about the last game."'))); await wait(400); const s = await said();
  ok('a word asked for in the last game does not land in this one', n === 1 && !/last game/.test(s), [n, s]);
});
await T('whist-table', async () => {
  await start('whist', { engine: true, names: ['Mira', 'Tobin', 'Sela'], partner: 'Tobin' }); await G("gameState.tableMsg = 'Tobin takes the trick.'; renderGameArea()"); const msg = page.locator('.rpg-whist-msg');
  ok('whist table: after a trick it still says that it is your turn', /takes the trick.*your turn/i.test(await msg.innerText()), await msg.innerText()); const r = await page.locator('.rpg-whist-wrap').evaluate(e => e.scrollWidth <= e.clientWidth + 1); ok('whist table: it fits', r);
});
await T('poker-fold', async () => {
  const hand = () => page.evaluate(() => { const sides = [...document.querySelectorAll('.rpg-poker-side')]; return { backs: sides[0].querySelectorAll('.rpg-card.back').length, cards: sides[0].querySelectorAll('.rpg-card').length, label: sides[0].querySelector('.rpg-poker-label').textContent, mine: sides[1].querySelector('.rpg-poker-label').textContent, mineBacks: sides[1].querySelectorAll('.rpg-card.back').length }; });
  for (const [who, how] of [['you', "pokerRespond('fold')"], ['they', "gameState.disposition = { mode: 'throw', skill: 1 }; pokerAiVsBet(5)"]]) {
    await start('poker'); await G(`gameState.poker.phase = 'p_respond'; gameState.poker.callAmount = 5; ${how}`); await wait(300); const h = await hand(); await shot(page, `games${W}-fold-${who}`);
    ok(`poker, ${who} fold: their cards stay face down and unnamed`, h.cards === 5 && h.backs === 5 && (h.label.match(/·/g) || []).length === 1, h); ok(`poker, ${who} fold: you still see your own hand`, h.mineBacks === 0 && (h.mine.match(/·/g) || []).length === 2, h);
  }
  await start('poker'); await G("pokerShowdown()"); await wait(300); const h = await hand(); ok('poker, a showdown: their cards are turned over and named', h.backs === 0 && (h.label.match(/·/g) || []).length === 2, h);
});
await T('send-button', async () => {
  for (const [w, h] of phone ? [[W, 740], [740, W]] : [[1280, 850], [1920, 1000], [1024, 768], [900, 700]]) {
    await page.setViewportSize({ width: w, height: h }); await wait(400); const send = page.locator('#rpg-game-send-btn'); let opened = false; if (!await send.isVisible()) { await page.getByText('Open chat').first().click(); opened = true; await wait(400); }
    const r = await page.evaluate(() => { const box = (q) => document.querySelector(q).getBoundingClientRect(); const s = box('#rpg-game-send-btn'), i = box('#rpg-game-input-field'), c = box('.rpg-game-sidebar'); return { s: [s.left, s.right, s.width].map(Math.round), input: Math.round(i.width), side: Math.round(c.right), ok: s.width > 25 && s.right <= c.right && s.right <= innerWidth && s.left >= i.right && s.bottom <= c.bottom + 1 && i.width > 80 }; });
    ok(`the chat's Send button is whole at ${w}x${h}`, r.ok, r); await shot(page, `games-send-${w}`); if (opened) { await page.locator('.rpg-game-opponent').click(); await wait(300); }
  }
});
console.log([...new Set(log.filter(l => /PAGEERROR/.test(l)))].slice(0, 4).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL OK'); await b.close();
