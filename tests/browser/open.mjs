// Opens WorldKit in a real browser, inside a real SillyTavern. See README.md in this folder.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const URL_ = process.env.ST_URL || 'http://127.0.0.1:8123/';
if (process.env.WK_THROWAWAY !== 'yes') {
    console.error('These checks add made-up characters and press everything. Run them on a throwaway copy of SillyTavern only, and say so with WK_THROWAWAY=yes.');
    process.exit(2);
}
/** Where a picture of the screen goes when something fails (unset: no pictures). */
export const shot = async (page, name) => { if (process.env.WK_SHOTS) await page.screenshot({ path: `${process.env.WK_SHOTS}/${name}.png` }); };
/** Lines the browser prints that say nothing about WorldKit's screens: no API, no Ollama, missing pictures, the graphics driver. */
export const NOISE = /404|500 \(|Story String|stylesheet|No API|Internal S|Response length|REFUSED|AllTalk|Failed to load|not valid JSON|Ollama|GL Driver/;

export async function open({ width = 1280, height = 850, touch = false } = {}) {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox', '--disable-gpu', '--no-zygote'] });
  const ctx = await b.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }); const page = await ctx.newPage();
  const log = []; page.on('pageerror', e => log.push('PAGEERROR ' + e.message + ' ' + String(e.stack).split('\n').slice(1, 3).join(' '))); page.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push('CONSOLE ' + m.type() + ' ' + m.text().slice(0, 250)); });
  await page.goto(URL_); await page.waitForFunction(() => globalThis.SillyTavern?.getContext && !document.getElementById('preloader'), null, { timeout: 60000 });
  await page.waitForTimeout(2500); return { b, page, log };
}

/** Closes the welcome window, opens the first chat and puts two helpers on the page. */
export async function ready(page) {
  await page.evaluate(async () => {
    for (const d of document.querySelectorAll('dialog[open]')) { const b = d.querySelector('.popup-button-ok'); b?.click(); } await new Promise(r => setTimeout(r, 600));
    const c = SillyTavern.getContext(); if (c.characterId === undefined) { await c.selectCharacterById(0); await new Promise(r => setTimeout(r, 2500)); }
    globalThis.WK = '/scripts/extensions/third-party/worldkit/'; globalThis.wait = ms => new Promise(r => setTimeout(r, ms));
  });
}
