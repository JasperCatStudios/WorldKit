import test from 'node:test';
import assert from 'node:assert/strict';
import { contrastOf, readableColor, readableGradient, GRADIENT_PRESETS, TEXT_CONTRAST } from '../src/gradient-style.js';

const between = (a, b, t) => `#${[1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;

test('contrast is the WCAG figure', () => {
    assert.equal(Math.round(contrastOf('#ffffff', '#000000')), 21);
    assert.equal(contrastOf('#123456', '#123456'), 1);
});

test('a colour that can be read is left alone, a dark one is lifted only as far as needed', () => {
    assert.equal(readableColor('#f0c0e0'), '#f0c0e0');
    const c = readableColor('#0b0b10');
    assert.ok(contrastOf(c, '#1e1e1e') >= TEXT_CONTRAST && contrastOf(c, '#1e1e1e') < TEXT_CONTRAST + 0.6, c);
});

test('on a light chat the pale stops are darkened instead', () => {
    assert.ok(contrastOf(readableColor('#ffe9a8', '#f4f4f4'), '#f4f4f4') >= TEXT_CONTRAST);
});

test('every shipped gradient can be read along its whole length, and the saved one is not changed', () => {
    for (const [name, g] of Object.entries(GRADIENT_PRESETS)) {
        const before = JSON.stringify(g);
        const r = readableGradient(g);
        for (let i = 1; i < r.stops.length; i++) for (let t = 0; t <= 1; t += 0.1) {
            assert.ok(contrastOf(between(r.stops[i - 1].color, r.stops[i].color, t), '#1e1e1e') >= 4, `${name} ${i} ${t}`);
        }
        assert.equal(JSON.stringify(g), before);
    }
    assert.equal(readableGradient(null), null);
});

test('a lifted colour keeps its hue: a dark red stays red, a dark blue blue', () => {
    const rgb = (c) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    const [r, g, b] = rgb(readableColor('#840f1b'));
    assert.ok(r > 200 && r - g > 90 && r - b > 80, `${r},${g},${b}`);
    const [r2, , b2] = rgb(readableColor('#0c1d31'));
    assert.ok(b2 - r2 > 60, `${r2},${b2}`);
});

test('the backdrop is the theme colour, or told by the words on a see-through theme', async () => {
    const { backdropFrom, mixColors } = await import('../src/gradient-style.js');
    const theme = (o) => (n) => o[n] || '';
    assert.equal(backdropFrom(theme({ '--SmartThemeBotMesBlurTintColor': 'rgba(250, 240, 230, 0.9)' })), '#faf0e6');
    assert.equal(backdropFrom(theme({ '--SmartThemeBotMesBlurTintColor': 'rgba(0, 0, 0, 0.1)', '--SmartThemeBodyColor': 'rgba(20, 20, 20, 1)' })), '#e6e6e6');
    assert.equal(backdropFrom(theme({ '--SmartThemeBodyColor': 'rgba(220, 220, 210, 1)' })), '#1e1e1e');
    assert.equal(backdropFrom(theme({})), '#1e1e1e');
    assert.equal(mixColors('#000000', '#ffffff', 0.5), '#808080');
    assert.equal(mixColors('#102030', '', 0.65), '#102030');
});
