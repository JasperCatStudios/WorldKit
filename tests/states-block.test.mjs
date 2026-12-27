import test from 'node:test';
import assert from 'node:assert/strict';
import { extractBlock, isCutOff } from '../src/states-block-core.js';
import { host, chat, wait, reply, freshChat } from './helpers/swipe-host.mjs';

/** What Internal States does with the blocks models really write: the section tags miscounted, thinking in front, a block cut short. */
const SECTIONS = ['NPC AGENDAS', "CHEKHOV'S GUN", 'BODY SCALE', 'INTERNAL THOUGHTS', "GM'S NOTEBOOK", 'WORLD SIM', 'PHYSICS, ENGINE & WORLD'];
const section = (t, close = '</details>') => `<details><summary>${t}</summary>- told of ${t}${close}`;
const block = ({ sections = SECTIONS.map(t => section(t)), end = '</details>', after = '' } = {}) =>
    `<!-- GFX_START -->\n<internal_states>\n<details>\n  <summary>🎬 INTERNAL STATES (Turn: 7) </summary>\n\n${sections.join('\n\n')}\n\n${end}${after}\n</internal_states>\n<!-- GFX_END -->`;
const without = (i) => SECTIONS.map((t, n) => section(t, n === i ? '' : '</details>'));

/** One root, every section straight inside it, and each section's words in its own section. */
function assertWhole(html, name) {
    assert.ok(html, `${name}: refused`);
    const body = /<internal_states>\n([\s\S]*)\n<\/internal_states>/.exec(html)[1];
    let depth = 0; const opened = [];
    for (const tag of body.matchAll(/<(\/?)details\b[^>]*>/gi)) {
        if (tag[1]) depth--; else opened.push(++depth);
        assert.ok(depth > 0 || tag.index + tag[0].length === body.length, `${name}: closed early`);
    }
    assert.equal(depth, 0, name);
    assert.deepEqual(opened, [1, ...SECTIONS.map(() => 2)], name);
    for (const t of SECTIONS) assert.ok(new RegExp(`<summary>${t}</summary>- told of ${t}\\s*</details>`).test(body), `${name}: ${t}`);
}

const MISCOUNTED = {
    'the last </details> left out': block({ end: '' }),
    ...Object.fromEntries(SECTIONS.map((t, i) => [`${t} left open`, block({ sections: without(i) })])),
    'one </details> too many': block({ end: '</details>\n</details>' }),
    'one too many in the middle': block({ sections: SECTIONS.map((t, i) => section(t, i === 2 ? '</details></details>' : '</details>')) }),
    'closed before its last sections': block({ sections: SECTIONS.map((t, i) => section(t, i === 4 ? '</details></details>' : '</details>')), end: '' }),
    'the end marker inside': block({ after: '\n<!-- GFX_END -->' }),
};

test('a block that is already in order is kept as it is', () => {
    assert.equal(extractBlock(block()), block());
    assert.equal(extractBlock(`<think>Let me count.</think>\n\`\`\`html\n${block()}\n\`\`\``), block());
    const nested = '<internal_states>\n<details><summary>INTERNAL STATES</summary><details><summary>A</summary><details><summary>B</summary>b</details></details></details>\n</internal_states>';
    assert.ok(extractBlock(nested).includes('B</summary>b</details></details></details>'), 'a prompt of your own may nest deeper');
    assert.ok(extractBlock('<internal_states><div class="mine">INTERNAL STATES</div></internal_states>').includes('class="mine"'));
});

for (const [name, answer] of Object.entries(MISCOUNTED)) test(`mended: ${name}`, () => assertWhole(extractBlock(answer), name));

test('a line after the last </details> stays in the block', () => {
    const html = extractBlock(block({ after: '\nTurn over.' }));
    assertWhole(html.replace('Turn over.', ''), 'line after');
    assert.ok(html.includes('Turn over.'));
});

test('a block that was not finished, prose and an empty answer are still refused', () => {
    const cut = block().slice(0, block().indexOf('BODY SCALE') + 30);
    assert.equal(extractBlock(cut), ''); assert.equal(isCutOff(cut), true);
    for (const s of ['', 'Yoruichi laughed and ran.', '**INTERNAL STATES (Turn: 7)**\n- Agenda: none', '<internal_states>I cannot help with that.</internal_states>']) assert.equal(extractBlock(s), '', s);
    assert.equal(isCutOff('Yoruichi laughed and ran.'), false);
});

test('in the chat: a miscounted block is kept on its reply, and a cut off one says so', async (t) => {
    const settings = await import('../src/settings.js');
    settings.initSettings();
    Object.assign(settings.getSettings(), { enabled: true, internalStatesMode: 'after' });
    const states = await import('../src/internal-states.js');
    states.initInternalStates();
    // The stand-in connections say every failure is "no API", so the reason is read from the console, not from the message on the screen.
    const warned = []; const warn = console.warn;
    console.warn = (...a) => { const err = a.find(x => x instanceof Error); if (err) warned.push(err.message); };
    t.after(() => { console.warn = warn; });
    let answer = ''; host.ask = async () => answer;
    for (const [name, a] of Object.entries(MISCOUNTED)) {
        await freshChat(name); answer = a;
        const id = await reply('Yoruichi laughed.');
        await wait(6000);
        assertWhole(Object.values(chat[id].extra.sillynpc_internal_states || {})[0]?.html, name);
        assert.ok(states.statesTextOf(chat[id]).includes('told of WORLD SIM'), name);
    }
    assert.deepEqual(warned, []);
    await freshChat('cut'); answer = block().slice(0, 200);
    await reply('Yoruichi laughed.'); await wait(6000);
    assert.equal(warned.length, 1); assert.match(warned[0], /cut off/);
});
