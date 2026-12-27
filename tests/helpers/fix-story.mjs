/** Four made-up people and one small scene, for the tests of entries put right under their reply. */
import { makeRoster, playerId } from '../../src/cognition-store-core.js';

const ids = { Osric: 'c-osric', Tessa: 'c-tessa', Wren: 'c-wren' };
const player = playerId('robin');
const roster = makeRoster(Object.entries(ids).map(([name, id]) => ({ id, name })), { id: player, name: 'Robin' });
export const setIn = { ids, player, roster };

/** The reading of "Osric found the brass key", with people named by `ref`. */
export const retell = (ref, { memory = 'Osric found the brass key under the stair.' } = {}) => ({
    events: [{ ref: 'e1', summary: 'Osric found the brass key.', participants: [ref(ids.Osric)] }],
    memories: [{ holder: ref(ids.Osric), title: 'The key', summary: memory, event: 'e1' }],
});
