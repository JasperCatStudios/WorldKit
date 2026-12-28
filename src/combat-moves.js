/**
 * Moving a friend about the battlefield (fork): Shove, Smite, Swap, Reposition and Draw Back, as in the Fire Emblem games.
 * An ability has `effect.move` with one of these ids; any world can name its own after them. The mover stands beside the
 * friend, and it takes the turn, but the friend keeps theirs.
 *
 * Pure: no DOM, no SillyTavern imports, and nothing of the board: combat-map-core.js says who can stand where.
 */

export const MOVES = Object.freeze({
    shove: { label: 'Shove', where: 'Pushes a friend beside you 1 tile away from you.' },
    smite: { label: 'Smite', where: 'Pushes a friend beside you 2 tiles away from you, or 1 when the second is not free.' },
    swap: { label: 'Swap', where: 'You and a friend beside you trade places.' },
    reposition: { label: 'Reposition', where: 'Puts a friend beside you down on your other side.' },
    drawBack: { label: 'Draw Back', where: 'You step back 1 tile, and a friend beside you comes along into yours.' },
});

export const isMove = (id) => Object.hasOwn(MOVES, String(id ?? ''));

/**
 * Where both end up, or null when it cannot be done there.
 * @param {string} kind one of MOVES
 * @param {{ x: number, y: number }} me
 * @param {{ x: number, y: number }} friend
 * @param {(who: 'me'|'friend', x: number, y: number) => boolean} stands whether they could stand there, these two aside
 * @returns {{ me: { x: number, y: number }, friend: { x: number, y: number } } | null}
 */
export function moveSpots(kind, me, friend, stands) {
    const [dx, dy] = [friend.x - me.x, friend.y - me.y];
    if (!isMove(kind) || Math.abs(dx) + Math.abs(dy) !== 1) return null;
    const at = (from, n) => ({ x: from.x + dx * n, y: from.y + dy * n });
    const ok = (who, p) => stands(who, p.x, p.y);
    const stay = { x: me.x, y: me.y };
    if (kind === 'shove' || kind === 'smite') {
        const one = at(friend, 1);
        if (!ok('friend', one)) return null;
        const two = at(friend, 2);
        return { me: stay, friend: kind === 'smite' && ok('friend', two) ? two : one };
    }
    if (kind === 'swap') {
        const there = { x: friend.x, y: friend.y };
        return ok('me', there) && ok('friend', stay) ? { me: there, friend: stay } : null;
    }
    const behind = at(me, -1);
    if (kind === 'reposition') return ok('friend', behind) ? { me: stay, friend: behind } : null;
    return ok('me', behind) && ok('friend', stay) ? { me: behind, friend: stay } : null;
}

const COUNT = ['no tiles', 'one tile', 'two tiles', 'three tiles'];
/** Which way a step goes for a side: the player's people start at the bottom and go up, the others come down. */
function wayOf(side, from, to) {
    const dy = to.y - from.y;
    if (!dy) return 'sideways';
    return (dy < 0) === (side === 'player') ? 'towards the enemy' : 'away from the enemy';
}

/** What a move did (or would do), after the mover's name: "pushes Ana two tiles towards the enemy". */
export function moveWords(kind, side, friendName, moved) {
    const f = moved.find(m => m.friend) || moved[0];
    const far = COUNT[Math.abs(f.to.x - f.from.x) + Math.abs(f.to.y - f.from.y)] || 'some way';
    const way = wayOf(side, f.from, f.to);
    if (kind === 'swap') return `trades places with ${friendName}, who is now one step ${way}`.replace('step sideways', 'step to the side');
    if (kind === 'reposition') return `brings ${friendName} round to the other side, ${far} ${way}`;
    if (kind === 'drawBack') return `steps back and draws ${friendName} along, ${far} ${way}`;
    return `pushes ${friendName} ${far} ${way}`;
}
