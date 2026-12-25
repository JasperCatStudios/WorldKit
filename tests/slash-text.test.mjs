import test from 'node:test';
import assert from 'node:assert/strict';
import { slashPromptText, slashQuotedText } from '../src/slash-text.js';

test('a picture prompt cannot start a second slash command', () => {
    assert.equal(slashPromptText('masterpiece | best quality'), 'masterpiece, best quality');
    assert.equal(slashPromptText('a cat || /delchat'), 'a cat, /delchat');
    assert.ok(!slashPromptText('one\n/delchat|two').includes('|'));
    assert.ok(!slashPromptText('one\n/delchat').includes('\n'));
    assert.equal(slashPromptText('1girl, smiling, {{char}}'), '1girl, smiling, {{char}}');
});

test('a quoted value keeps its quotes and backslashes escaped', () => {
    assert.equal(slashQuotedText('say "hi" \\ | bye'), 'say \\"hi\\" \\\\, bye');
});
