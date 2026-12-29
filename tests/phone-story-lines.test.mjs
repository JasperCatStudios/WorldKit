import test from 'node:test';
import assert from 'node:assert/strict';
import { El, fill, makeElement, makeText } from './helpers/tiny-page.mjs';
import { chat, context, put, freshChat } from './helpers/swipe-host.mjs';

/* What a reply shows in the place of a text that went to the phone, on a very small page (helpers/tiny-page.mjs). */

Object.assign(globalThis.document, { createElement: makeElement, createTextNode: makeText });
const settings = await import('../src/settings.js');
settings.initSettings();
settings.getSettings().enabled = true;
settings.getSettings().characters = ['Mira', 'Renji'].map(name => ({ id: `id-${name}`, name, category: '', aliases: [], images: [] }));
const { connectStoryTexts, drawStoryTexts, moveStoryText } = await import('../src/phone-story-texts.js');
const phone = { threads: {}, unread: {}, storyTaken: {} };
let opened = '';
connectStoryTexts({ on: () => true, guess: () => true, settings: () => phone, reachable: () => true, chatWith: (n) => n, groups: () => [{ id: '#group:Squad', members: ['Mira'] }], shownAs: (n) => n, changed() {}, forget() {}, open: (id) => { opened = id; },
    arrive: (list) => { for (const t of list) (phone.threads[t.thread] ||= []).push({ who: 'char', name: t.name, text: t.text, ts: 1, story: t.story }); } });

let html = '';
/** Draws a reply whose words are `mes` and which SillyTavern shows as `shown`. */
async function draw(mes, shown) {
    await freshChat(`lines ${Math.random()}`); put('Hi.', { user: true });
    const id = put(mes); html = shown;
    const mesEl = new El('div'); mesEl.top = true; mesEl.setAttribute('mesid', String(id));
    const text = new El('div'); text.className = 'mes_text'; mesEl.append(text); fill(text, shown);
    context.updateMessageBlock = () => fill(text, html);
    drawStoryTexts(mesEl);
    return { id, mesEl, text, blocks: () => text.childNodes.map(c => c.textContent.trim()) };
}

for (const [what, mes, shown, want] of [
    ['a text on its own line', 'Rain.\n\n[TEXT Mira > Robin: Late]\n\nMore rain.', '<p>Rain.</p><p>[TEXT Mira &gt; Robin: Late]</p><p>More rain.</p>', ['Rain.', 'Mira texted you', 'More rain.']],
    ['in the middle of a paragraph', 'It buzzes. [TEXT Mira > Robin: Late] You look.', '<p>It buzzes. [TEXT Mira &gt; Robin: Late] You look.</p>', ['It buzzes. Mira texted you You look.']],
    ['in bold, with emphasis inside', '**[TEXT Mira > Robin: *So* late]**', '<p><strong>[TEXT Mira &gt; Robin: <em>So</em> late]</strong></p>', ['Mira texted you']],
    ['two in a row are one line', '[TEXT Mira > Robin: Late]\n[TEXT Mira > Robin: Sorry]', '<p>[TEXT Mira &gt; Robin: Late]<br>[TEXT Mira &gt; Robin: Sorry]</p>', ['Mira sent you 2 texts']],
    ['the same words twice, apart', '[TEXT Mira > Robin: Late]\n\nRain.\n\n[TEXT Mira > Robin: Late]', '<p>[TEXT Mira &gt; Robin: Late]</p><p>Rain.</p><p>[TEXT Mira &gt; Robin: Late]</p>', ['Mira texted you', 'Rain.', 'Mira texted you']],
    ['to a group', '[TEXT Mira > Squad: Movie?]', '<p>[TEXT Mira &gt; Squad: Movie?]</p>', ['Mira sent a text to Squad']],
    ['without the format, with a quote under it', '**Text from Mira:**\n> Late\n> "Sorry"\n\nRain.', '<p><strong>Text from Mira:</strong></p><blockquote><p>Late<br><q>"Sorry"</q></p></blockquote><p>Rain.</p>', ['Mira sent you 2 texts', 'Rain.']],
    ['between two others: the words stay', 'Rain.\n\n[TEXT Renji > Mira: Psst]', '<p>Rain.</p><p>[TEXT Renji &gt; Mira: Psst]</p>', ['Rain.', 'Renji to MiraPsst']],
    ['in your name: the words stay', '[TEXT Robin > Mira: Omw]', '<p>[TEXT Robin &gt; Mira: Omw]</p>', ['Robin to MiraOmw']],
    ['a speaker line is left alone', '⟦Mira⟧ "Hey."', '<p>⟦Mira⟧ <q>"Hey."</q></p>', ['⟦Mira⟧ "Hey."']],
    ['a page that a regex changed is left as it is', '[TEXT Mira > Robin: Late]', '<p>Something else</p>', ['Something else']],
]) test(`the line for a text, ${what}`, async () => {
    const d = await draw(mes, shown);
    assert.deepEqual(d.blocks(), want);
    const once = d.text.html; drawStoryTexts(d.mesEl); assert.equal(d.text.html, once, 'drawn again, it is the same');
    assert.ok(!/<(p|strong|em|q|blockquote)>\s*<\/\1>/.test(once), `nothing empty is left: ${once}`);
});

test('the line opens the chat, and the arrow puts the words back in the story', async () => {
    const d = await draw('**Text from Mira:** Late', '<p><strong>Text from Mira:</strong> Late</p>');
    d.text.querySelector('.wk-ptext-open').click(); assert.equal(opened, 'Mira');
    d.text.querySelector('.wk-ptext-btn').click(); drawStoryTexts(d.mesEl);
    assert.deepEqual(d.blocks(), ['Text from Mira: Late']);
    const back = d.text.querySelector('.wk-ptext-btn'); assert.match(back.getAttribute('title') || back.attrs.title, /phone/);
    back.click(); drawStoryTexts(d.mesEl);
    assert.deepEqual(d.blocks(), ['Mira texted you']); assert.equal(phone.threads.Mira.at(-1).text, 'Late');
});

test('a chat that never had the format is not touched', async () => {
    const d = await draw('Rain.', '<p>Rain.</p>');
    assert.equal(d.text.html, '<div><p>Rain.</p></div>'); assert.equal(chat.at(-1).extra.wk_phone_texts, undefined);
    assert.equal(typeof moveStoryText, 'function');
});
