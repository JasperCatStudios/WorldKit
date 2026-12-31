import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the Minds page keeps its back button to a phone, over SillyTavern\'s own button rule', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(css, /\.snpc-cognition \.snpc-cog-page > \.snpc-cog-back \{ display: none !important; \}/);
    assert.match(css, /@media \(max-width: 700px\)[\s\S]*\.snpc-cognition \.snpc-cog-page > \.snpc-cog-back \{ display: inline-flex !important;/);
});

/* Found in a real browser (WebKit) at phone width, Dec 31: these were cut off or ran past the edge. */
test('on a phone the delete box\'s buttons wrap, the faces are smaller and the four tabs fit', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(css, /\.snpc-cog-delete-scene \.snpc-cog-formbar \{ flex-wrap: wrap; \}/);
    assert.match(css, /@media \(max-width: 700px\) \{\n    \/\*[^\n]*\*\/\n    \.snpc-cog-here \.snpc-cog-wall \{ grid-template-columns: repeat\(auto-fill, minmax\(76px, 1fr\)\);/);
    assert.match(css, /\.snpc-cognition \.snpc-cog-top \.sillynpc-charview-tab \{ padding-left: 7px; padding-right: 7px; \}/);
});
