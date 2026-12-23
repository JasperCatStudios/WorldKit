import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLightPrompt, storyTextOf } from '../src/cognition-extract-core.js';
import { TRACKER_SAVER_SCRIPTS } from '../src/saver-scripts.js';
import { cognitionBlockHtml } from '../src/cognition-section-core.js';
import { toRegExp } from '../src/tracker-themes.js';

const table = { lines: () => ['P1 Ichigo', 'P2 Seraphina'] };

test('a message\'s Internal States go with it as context, and an inline block is not read as story', () => {
    const { user } = buildLightPrompt({ table, message: 'Ichigo calls Orihime.', states: 'Ichigo: Body/Mood tense' });
    assert.match(user, /### INTERNAL STATES AFTER THE NEW MESSAGE \(context only\)[\s\S]*Ichigo: Body\/Mood tense/);
    assert.ok(user.indexOf('INTERNAL STATES') > user.indexOf('### NEW MESSAGE'));
    assert.doesNotMatch(buildLightPrompt({ table, message: 'x' }).user, /INTERNAL STATES/);
    const text = storyTextOf('He waved.\n\n<!-- GFX_START -->\n<internal_states>x</internal_states>\n<!-- GFX_END -->');
    assert.equal(text, 'He waved.');
});

test('the Cognition context saver removes a Cognition block and leaves the rest', () => {
    const saver = TRACKER_SAVER_SCRIPTS.find(s => s.scriptName === 'Worldkit - Cognition Context Saver');
    assert.ok(saver?.promptOnly);
    const { html } = cognitionBlockHtml([{ title: 'Remembered', kind: 'memory', rows: [{ who: 'Ichigo', text: 'the call' }] }]);
    assert.equal(`Story.\n${html}`.replace(toRegExp(saver.findRegex), '').trim(), 'Story.');
});
