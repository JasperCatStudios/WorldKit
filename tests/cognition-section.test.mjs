import test from 'node:test';
import assert from 'node:assert/strict';
import { cognitionBlockHtml, standMark } from '../src/cognition-section-core.js';
import { applyThemeRegexes, applyDefaultRegexes, dressNewLines, themeRegexes, THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL } from '../src/tracker-themes.js';

const groups = [
    { title: 'Settled this turn', kind: 'closed', rows: [{ text: 'Seraphina asked Ichigo to call Orihime: kept' }] },
    { title: 'Remembered', kind: 'memory', rows: [{ who: 'Ichigo', text: 'Orihime picked up <on speaker> | at once' }, { who: '', text: '' }] },
    { title: 'Views', kind: 'views', rows: [{ who: 'Rukia → Ichigo', text: 'trusts him' }] },
];

test('the Cognition block is plain lines, escaped, with a REF for each row kept', () => {
    const { html, rows } = cognitionBlockHtml(groups);
    assert.equal(rows.length, 3);
    assert.match(html, /^<details><summary>COGNITION<\/summary>\n/);
    assert.match(html, /- COGGROUP: Settled this turn \| KIND: closed \| COUNT: 1/);
    assert.match(html, /- COGNOTE: Seraphina asked Ichigo to call Orihime: kept \| REF: 0/);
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
        assert.equal(names.length, 11);
        assert.ok(names.every(n => n.startsWith('Worldkit - Cognition ')));
    }
});

const stands = [
    { title: 'Reputation', kind: 'reputation', rows: [{ who: 'Byleth with Blue Lions', text: 'Up a lot: <pulled> Dimitri | out', stand: standMark(30, { id: 'warm', label: 'Liked' }) }] },
    { title: 'How circles stand', kind: 'standing', rows: [{ who: 'Blue Lions and Black Eagles', text: 'Down hugely', stand: standMark(-100, { id: 'hostile', label: 'Hostile' }) }] },
    { title: 'Where things stand', kind: 'now', rows: [{ who: 'Hilda with Golden Deer', text: 'Steady', stand: standMark(0, { id: 'neutral', label: 'Neutral' }) }] },
];

test('a standing says who, its mood, its band and its place on the bar, and every look draws it with a slot', () => {
    const { html } = cognitionBlockHtml(stands);
    assert.match(html, /- COGGROUP: Reputation \| KIND: reputation \| COUNT: 1/);
    assert.match(html, /- COGSTAND: Byleth with Blue Lions \| MOOD: good \| BAND: Liked \| AT: 65 \| Up a lot: &lt;pulled&gt; Dimitri \/ out \| REF: 0/);
    assert.match(html, /MOOD: poor \| BAND: Hostile \| AT: 0 \|/);
    assert.equal(standMark(100, { id: 'close', label: 'Close' }).at, 100);
    for (const out of [...[THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL].map(t => applyThemeRegexes(html, 'cognition', t)), applyDefaultRegexes(html, 'cognition')]) {
        assert.doesNotMatch(out, /COGGROUP|COGSTAND|MOOD:|REF:|COLOR|\$\d/);
        assert.deepEqual([...out.matchAll(/data-cog-ref="(\d+)"/g)].map(m => m[1]), ['0', '1', '2']);
        for (const at of ['65', '0', '50']) assert.ok(out.includes(`left:${at}%`), at);
        for (const word of ['Liked', 'Hostile', 'Neutral', 'Where things stand']) assert.ok(out.includes(word));
    }
});

test('a Custom look from before standings gets them drawn; one that dresses nothing is left alone', () => {
    const { html } = cognitionBlockHtml([...groups, ...stands]);
    const theirs = html.replace('<details>', '<details class="mine">');
    const out = dressNewLines(theirs, html, 'cognition');
    assert.doesNotMatch(out, /COGSTAND|KIND: (standing|reputation|now)/);
    assert.match(out, /COGROW: Ichigo/, 'their own lines stay theirs');
    assert.equal(dressNewLines(html, html, 'cognition'), html);
});
