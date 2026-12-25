import { DRILLS, worldOfGame } from '../../../../src/drill-games/index.js';
import { createStage } from './stage.js';
import * as fe from './fe-pictures.js';
import * as bleach from './bleach-pictures.js';
import * as bc from './bc-pictures.js';
import * as devil from './devil-pictures.js';

/** The picture of a drill game (fork): the stage with the painters of its world. o: host, art, drill (the made game), calm, onSound, onOver, onSay. */
const PAINTERS = { fe, bleach, bc, devil };
export function openDrillStage(o) {
    const { PICTURES, CLOAKS } = PAINTERS[worldOfGame(o.drill.id)];
    return createStage({ ...o, drills: DRILLS, pictures: PICTURES, cloaks: CLOAKS });
}
