import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/cognition-names-core.js';

test('finds pronouns outside quotes only', () => {
    assert.deepEqual(N.findPronouns('Jeralt warned Byleth. "Don\'t tell her," Jeralt said.'), []);
    assert.deepEqual(N.findPronouns('He warned Byleth about her mother.'), ['he', 'her']);
    assert.deepEqual(N.findPronouns("I think they're lying to you."), ['i', 'they', 'you']);
    assert.deepEqual(N.findPronouns('Henry I met the Archbishop.'), ['i']);
    assert.deepEqual(N.findPronouns('The council of the US met.'), []);
});

test('rewrites he and she when only one person is meant', () => {
    assert.equal(N.fixPronouns('Rhea smiled. She did not hear the warning.', ['Rhea']).text, 'Rhea smiled. Rhea did not hear the warning.');
    assert.equal(N.fixPronouns('Claude saw his hand move.', ['Hubert']).text, "Claude saw Hubert's hand move.");
    assert.equal(N.fixPronouns('Jeralt told her the truth.', ['Byleth']).text, 'Jeralt told Byleth the truth.');
    assert.equal(N.fixPronouns('Jeralt hid her mother\'s fate.', ['Byleth']).text, "Jeralt hid Byleth's mother's fate.");
    assert.equal(N.fixPronouns("Seteth worries; he's protective.", ['Seteth']).text, 'Seteth worries; Seteth is protective.');
});

test('leaves ambiguous and first or second person pronouns unresolved', () => {
    const two = N.fixPronouns('Jeralt warned Byleth because he feared Rhea.', ['Jeralt', 'Byleth', 'Rhea']);
    assert.equal(two.changed, false);
    assert.deepEqual(two.unresolved, ['he']);
    const first = N.fixPronouns('I warned Byleth.', ['Jeralt']);
    assert.deepEqual(first.unresolved, ['i']);
});

test('namesIn finds whole names, any case', () => {
    assert.deepEqual(N.namesIn('jeralt and BYLETH met Rhea', ['Jeralt', 'Byleth', 'Seteth', 'Rhe']), ['Jeralt', 'Byleth']);
});
