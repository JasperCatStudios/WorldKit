import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/** The real settings.js, with everything outside the extension (SillyTavern itself) replaced by do-nothing stand-ins. */
const root = new URL('../', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = ${JSON.stringify(root)}, wanted = {};
export async function resolve(s, c, next) {
    if (!s.startsWith('.') || !c.parentURL?.startsWith(root)) return next(s, c);
    const url = new URL(s, c.parentURL).href;
    if (url.startsWith(root)) return next(s, c);
    const names = wanted[url] ??= new Set();
    const src = readFileSync(fileURLToPath(c.parentURL), 'utf8');
    for (const m of src.matchAll(/import\\s*\\{([^}]*)\\}\\s*from\\s*['"]([^'"]+)['"]/g)) if (m[2] === s) m[1].split(',').map(n => n.trim().split(/\\s+as\\s+/)[0]).filter(Boolean).forEach(n => names.add(n));
    return { url: 'stand-in:' + [...names].join(',') + '#' + url, shortCircuit: true, format: 'module' };
}
export async function load(url, c, next) {
    if (!url.startsWith('stand-in:')) return next(url, c);
    const names = url.slice(9).split('#')[0].split(',').filter(Boolean);
    return { format: 'module', shortCircuit: true, source: names.map(n => n === 'extension_settings' ? 'export const extension_settings = globalThis.__ext;' : 'export const ' + n + ' = () => {};').join('\\n') + '\\nexport default {};' };
}`), import.meta.url);
globalThis.__ext = {};
const { initSettings } = await import('../src/settings.js');
const { normalizeSceneHeaderSettings, sceneHeaderText } = await import('../src/scene-header-prompt.js');
const after = (saved) => {
    if (saved) globalThis.__ext.sillynpc = saved; else delete globalThis.__ext.sillynpc;
    initSettings();
    return normalizeSceneHeaderSettings(globalThis.__ext.sillynpc.sceneHeader);
};

test('a new install asks for the scene header', () => {
    const s = after(null);
    assert.equal(s.enabled, true);
    assert.match(sceneHeaderText(s), /header format/);
});

test('an install that was there before is not switched on', () => {
    assert.equal(after({ version: '1.0.0' }).enabled, false);
    assert.equal(after({ version: '1.0.0', sceneHeader: { enabled: false } }).enabled, false);
});

test('switching it off on a new install stays off, and on stays on', () => {
    after(null);
    const kept = globalThis.__ext.sillynpc;
    kept.sceneHeader.enabled = false;
    assert.equal(after(JSON.parse(JSON.stringify(kept))).enabled, false);
    assert.equal(after({ version: '1.0.0', sceneHeader: { enabled: true, text: 'mine' } }).text, 'mine');
});
