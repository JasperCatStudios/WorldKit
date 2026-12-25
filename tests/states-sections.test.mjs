import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { STATES_PARTS, partOn, partsOff, nothingKept, keptElsewhere, doubled, promptWithoutParts, blockWithoutParts, groundTruth } from '../src/states-sections-core.js';
import { LOCATIONS_RULE, LOCATIONS_SECTION } from '../src/npc-locations-core.js';

// The template as it is written in internal-states.js, which needs SillyTavern to load.
const source = fs.readFileSync(new URL('../src/internal-states.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const list = source.slice(source.indexOf('const LEGACY_STATES_SYSTEM = [') + 'const LEGACY_STATES_SYSTEM = '.length, source.indexOf("].join('\\n');") + 1);
const prompt = new Function('LOCATIONS_RULE', 'LOCATIONS_SECTION', 'GFX_START', 'GFX_END', `return ${list}`)(LOCATIONS_RULE, LOCATIONS_SECTION, '<!-- GFX_START -->', '<!-- GFX_END -->').join('\n');
// The rules speak of <details> blocks too: only the block itself is counted.
const body = (s) => s.slice(Math.max(0, s.indexOf('TEMPLATE')));
const balanced = (s) => (body(s).match(/<details/g) || []).length === (body(s).match(/<\/details>/g) || []).length;

test('each part can be left out of the prompt by itself, and nothing else goes with it', () => {
    for (const part of STATES_PARTS) {
        const out = promptWithoutParts(prompt, [part]);
        const has = (p, text) => new RegExp(`<summary>[^<]*${p.title}`).test(text);
        for (const p of STATES_PARTS) assert.equal(has(p, out), p !== part, `${part.id} off: ${p.id}`);
        if (part.rule) assert.ok(new RegExp(`^- ${part.rule}`, 'm').test(prompt) && !new RegExp(`^- ${part.rule}`, 'm').test(out), `${part.id}: its rule`);
        assert.ok(balanced(out) && out.includes('INTERNAL STATES (Turn') && out.trimEnd().endsWith('<!-- GFX_END -->'), part.id);
        assert.ok(/^- Turn:/m.test(out) && !/\n{3,}/.test(out), part.id);
    }
    const none = promptWithoutParts(prompt, STATES_PARTS);
    assert.ok(balanced(none) && (body(none).match(/<details/g) || []).length === 1);
    assert.equal(promptWithoutParts(prompt, []), prompt);
});

test('a written block loses the same parts before it is sent', () => {
    const block = "<details><summary>🎬 INTERNAL STATES (Turn: 4)</summary>\n<details><summary>👤 NPC AGENDAS</summary>- <b>Mira</b> | Agenda: bread</details>\n\n<details><summary>📓 GM’S NOTEBOOK</summary>- [T] the letter</details>\n\n<details><summary>🧍 BODY SCALE</summary>tall</details>\n</details>";
    const off = STATES_PARTS.filter(p => ['notebook', 'body'].includes(p.id));
    const out = blockWithoutParts(block, off);
    assert.ok(/bread/.test(out) && !/letter|tall/.test(out) && balanced(out));
});

test('all parts are kept unless switched off, and Explore still takes the locations over', () => {
    assert.deepEqual(partsOff({}), []);
    assert.deepEqual(partsOff({ internalStatesBody: false }).map(p => p.id), ['body']);
    assert.deepEqual(partsOff({ scene: { enabled: true, explore: { enabled: true } } }).map(p => p.id), ['locations']);
    assert.equal(nothingKept(Object.fromEntries(STATES_PARTS.map(p => [p.key, false]))), true);
    assert.equal(nothingKept({}), false);
    assert.equal(partOn(null, STATES_PARTS[0]), true);
});

test('what is kept twice, and what the story model is told to go by', () => {
    const s = { cognition: { enabled: true }, sceneHeader: { enabled: true } };
    assert.deepEqual(doubled(s).map(p => p.id), ['thoughts', 'notebook', 'physics']);
    assert.deepEqual(doubled({ ...s, internalStatesThoughts: false }).map(p => p.id), ['notebook', 'physics']);
    assert.deepEqual(doubled({ cognition: { enabled: false } }), []);
    assert.equal(keptElsewhere(s, STATES_PARTS[0]), null);
    assert.equal(groundTruth({}), 'agendas, locations, planted details, moods and secrets');
    assert.equal(groundTruth(Object.fromEntries(STATES_PARTS.map(p => [p.key, p.id === 'gun']))), 'planted details');
    assert.equal(groundTruth(Object.fromEntries(STATES_PARTS.map(p => [p.key, p.id === 'world']))), 'the state of the scene');
});
