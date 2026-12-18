import test from 'node:test';
import assert from 'node:assert/strict';
import { cognitionBlockHtml } from '../src/cognition-section-core.js';
import { applyThemeRegexes, applyDefaultRegexes, themeRegexes, THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL } from '../src/tracker-themes.js';

const groups = [
    { title: 'Settled this turn', kind: 'closed', rows: [{ text: 'Reina asked Ichigo to call Orihime: kept' }] },
    { title: 'Remembered', kind: 'memory', rows: [{ who: 'Ichigo', text: 'Orihime picked up <on speaker> | at once' }, { who: '', text: '' }] },
    { title: 'Views', kind: 'views', rows: [{ who: 'Rukia → Ichigo', text: 'trusts him' }] },
];

test('the Cognition block is plain lines, escaped, with a REF for each row kept', () => {
    const { html, rows } = cognitionBlockHtml(groups);
    assert.equal(rows.length, 3);
    assert.match(html, /^<details><summary>COGNITION<\/summary>\n/);
    assert.match(html, /- COGGROUP: Settled this turn \| KIND: closed \| COUNT: 1/);
    assert.match(html, /- COGNOTE: Reina asked Ichigo to call Orihime: kept \| REF: 0/);
    assert.match(html, /- COGROW: Ichigo \| Orihime picked up &lt;on speaker&gt; \/ at once \| REF: 1/);
    assert.match(html, /- COGGROUP: Remembered \| KIND: memory \| COUNT: 1/);
    assert.equal(cognitionBlockHtml([]).html, '');
});

test('every look restyles every Cognition line and keeps a slot for each undo', () => {
    const { html, rows } = cognitionBlockHtml(groups);
    const looks = [THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL].map(t => applyThemeRegexes(html, 'cognition', t));
    looks.push(applyDefaultRegexes(html, 'cognition'));
    for (const out of looks) {
        assert.doesNotMatch(out, /COGGROUP|COGROW|COGNOTE|REF:/);
        const refs = [...out.matchAll(/data-cog-ref="(\d+)"/g)].map(m => Number(m[1]));
        assert.deepEqual(refs, rows.map((_, i) => i));
        assert.match(out, /Settled this turn/);
        assert.match(out, /Rukia → Ichigo/);
        assert.match(out, /<details open/);
    }
});

test('each look has its Cognition regexes, named for the export', () => {
    for (const t of [THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL]) {
        const names = themeRegexes('cognition', t).map(r => r.name);
        assert.equal(names.length, 6);
        assert.ok(names.every(n => n.startsWith('Worldkit - Cognition ')));
    }
});
