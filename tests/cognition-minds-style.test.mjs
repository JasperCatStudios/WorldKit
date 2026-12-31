import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the Minds page keeps its back button to a phone, over SillyTavern\'s own button rule', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(css, /\.snpc-cognition \.snpc-cog-page > \.snpc-cog-back \{ display: none !important; \}/);
    assert.match(css, /@media \(max-width: 700px\)[\s\S]*\.snpc-cognition \.snpc-cog-page > \.snpc-cog-back \{ display: inline-flex !important;/);
});
