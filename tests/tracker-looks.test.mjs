/** Every look on a phone: folded sections, readable print, no stray bubbles. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { themeRegexes, applyThemeRegexes, applyDefaultRegexes, THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL } from '../src/tracker-themes.js';
import { DEFAULT_REGEXES } from '../src/default-regexes.js';

const LOOKS = [THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL];
const dress = (html, tracker) => [...LOOKS.map(t => applyThemeRegexes(html, tracker, t)), applyDefaultRegexes(html, tracker)];
const section = (name) => `<details>\n<summary>${name}</summary>\n- <b>Someone</b> | Agenda: waits\n</details>`;
const STATES = `<details>\n<summary>INTERNAL STATES (Turn: 3)</summary>\n${['NPC AGENDAS', "CHEKHOV'S GUN", 'WORLD SIM', 'BODY SCALE'].map(section).join('\n')}\n</details>`;

test('every look opens the Internal States card and folds its sections', () => {
    for (const out of dress(STATES, 'states')) {
        assert.equal((out.match(/<details open/g) || []).length, 1);
        assert.equal((out.match(/<details style=/g) || []).length, 4);
        assert.match(out, /--snpc-em:#/, 'names have a colour of the card');
    }
});

test('no look has print too small for a phone, and every card drops the theme\'s text shadow', () => {
    for (const tracker of ['states', 'vitals', 'inventory', 'cognition']) for (const set of [...LOOKS.map(t => themeRegexes(tracker, t)), DEFAULT_REGEXES[tracker]]) {
        for (const r of set) for (const m of r.replace.matchAll(/font-size:\s*(0?\.\d+)em/g)) assert.ok(Number(m[1]) >= 1, `${r.name}: ${m[0]}`);
        assert.ok(set.some(r => /<details[^>]*text-shadow:none/.test(r.replace)), tracker);
    }
});

test('a note is shown in its bubble, and nobody without one gets an empty bubble', () => {
    const line = (note) => `<details><summary>VITALS</summary>\n- <b>Ana</b> | HEALTH: 80 | HUNGER: 5 | MOOD: Calm | MOODLEVEL: 70 | ENERGY: 9${note}\n</details>`;
    for (const t of LOOKS) {
        assert.match(applyThemeRegexes(line(' | NOTE: tired'), 'vitals', t), /data-snpc-note="1"[^>]*>tired</);
        assert.doesNotMatch(applyThemeRegexes(line(''), 'vitals', t), /data-snpc-note/);
    }
});

test('a tracker clears a message text that the chat theme floats', () => {
    const css = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    const rule = /#chat \.mes_block > :is\(([^)]*)\) \{ clear: both; \}/.exec(css)?.[1] || '';
    for (const c of ['.sillynpc-internal-states', '.sillynpc-tracker-section']) assert.ok(rule.includes(c), c);
});
