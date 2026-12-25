import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankDraft, draftFromType, buildType, normalizePendingDraft, pendingDraftRecord } from '../src/combat-type-draft.js';
import { BUILTIN_IDS, BUILTIN_TYPES } from '../src/combat-builtins.js';
import { normalizeTypeLibrary, getType, validateType } from '../src/combat-types.js';

test('a kept draft comes back as it was, and is a copy', () => {
    const draft = blankDraft();
    draft.name = 'Lantern Coast';
    const record = pendingDraftRecord(draft, false, 5);
    draft.name = 'changed after keeping';
    const back = normalizePendingDraft(JSON.parse(JSON.stringify(record)));
    assert.equal(back.draft.name, 'Lantern Coast');
    assert.equal(back.editing, false);
    assert.equal(back.at, 5);
});

test('nothing usable kept means no draft', () => {
    for (const raw of [null, undefined, 3, 'x', [], {}, { draft: null }, { draft: { name: 'x' } }, { draft: [] }]) {
        assert.equal(normalizePendingDraft(raw), null);
    }
});

test('editing needs an id, else the draft is a new world', () => {
    const draft = blankDraft();
    draft.name = 'No id yet';
    assert.equal(normalizePendingDraft(pendingDraftRecord(draft, true)).editing, false);
    draft.id = 'mine';
    const back = normalizePendingDraft(pendingDraftRecord(draft, true));
    assert.equal(back.editing, true);
    assert.equal(back.editingId, 'mine');
});

test('a draft kept from a copy of a built-in still builds and saves as a world of its own', () => {
    const source = BUILTIN_TYPES[BUILTIN_IDS[0]];
    const kept = normalizePendingDraft(JSON.parse(JSON.stringify(pendingDraftRecord(draftFromType(source), false))));
    const out = buildType(kept.draft, { takenIds: BUILTIN_IDS, builtinIds: BUILTIN_IDS, editingId: '' });
    assert.deepEqual(out.errors, []);
    assert.notEqual(out.type.id, source.id);
    const library = normalizeTypeLibrary({ [out.type.id]: out.type });
    const saved = getType(library, out.type.id);
    assert.ok(saved, 'the saved world is found in the library');
    assert.deepEqual(validateType(saved).errors, []);
});

test('a new blank world says what stops it saving', () => {
    const out = buildType(blankDraft(), { takenIds: [], builtinIds: BUILTIN_IDS, editingId: '' });
    assert.ok(out.errors.includes('Give the world a name.'));
    const named = blankDraft();
    named.name = 'Mine';
    assert.deepEqual(buildType(named, { takenIds: [], builtinIds: BUILTIN_IDS, editingId: '' }).errors, []);
});

import { worldsUsingTypes } from '../src/combat-types.js';

test('which worlds use which rules, the world in use read live', () => {
    const presets = {
        'Soul Society': { config: { combat: { activeType: 'old_saved' } } },
        Hueco: { config: { combat: { activeType: 'bleach' } } },
        Empty: { config: {} },
    };
    assert.deepEqual(worldsUsingTypes(presets, 'Soul Society', 'bleach'), { bleach: ['Soul Society', 'Hueco'] });
    assert.deepEqual(worldsUsingTypes({}, '', ''), {});
});
