import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, undoMigration } from '../src/combat-plan.js';

test('undoing a migration puts back only the migrated world, not the others', () => {
    const record = {
        id: 'c1', name: 'Ann', statusOverrides: {},
        combat: { types: { a: { xp: 5, history: [] }, b: { xp: 10, history: [] } }, conditions: [] },
    };
    const type = { id: 'world-a', dataKey: 'a' };
    const backup = buildBackup([record], [{ recordId: 'c1' }], type, { migrationId: 'm1', at: 1 });
    assert.match(backup.format, /^worldkit-combat-/);

    // The migration ran, then play went on in another world.
    record.combat.types.a = { xp: 99, history: [{ kind: 'migrate', migrationId: 'm1' }] };
    record.combat.types.b.xp = 190;
    record.combat.conditions = ['tired'];

    const out = undoMigration([record], backup);
    assert.equal(out.restored, 1);
    assert.deepEqual(record.combat.types.a, { xp: 5, history: [] });
    assert.equal(record.combat.types.b.xp, 190);
    assert.deepEqual(record.combat.conditions, ['tired']);
});

test('undo removes a world the backup did not have', () => {
    const record = { id: 'c1', name: 'Ann', statusOverrides: {}, combat: { types: { b: { xp: 10 } } } };
    const backup = buildBackup([record], [{ recordId: 'c1' }], { id: 'w', dataKey: 'a' }, { migrationId: 'm2' });
    record.combat.types.a = { xp: 1, history: [{ kind: 'migrate', migrationId: 'm2' }] };
    undoMigration([record], backup);
    assert.equal(record.combat.types.a, undefined);
    assert.equal(record.combat.types.b.xp, 10);
});
