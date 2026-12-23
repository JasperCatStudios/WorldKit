/**
 * Drawn scenery for a mission's walks (fork): the stand-ins until there are pictures (mission-walk.js). Each scene is
 * three or four layers, each a tile that repeats sideways: back (far away), mid, floor, front (between you and them).
 * Our own simple drawing, one set of colours for each world.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const WALK_LAYERS = Object.freeze(['back', 'mid', 'floor', 'front']);
const W = 1200;
const H = 450;
/** Where the floor begins, and where feet stand, as shares of the height. A picture somebody makes follows the same. */
export const FLOOR_AT = 0.74;
const FLOOR = H * FLOOR_AT;

const rect = (x, y, w, h, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`;
const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const circle = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
const each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i, (i * W) / n)).join('');
/** A number that looks thrown, the same every time. */
const some = (i, lo, hi) => lo + (((Math.sin(i * 127.1 + 11.7) * 43758.5453) % 1 + 1) % 1) * (hi - lo);
const fade = (id, a, b) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>`;
const sky = (a, b) => fade('s', a, b) + rect(0, 0, W, H, 'url(#s)');
/** Hills that meet themselves at the edges. */
const hills = (y, high, fill, waves = 2, shift = 0) => {
    const pts = Array.from({ length: 61 }, (_, i) => { const t = (i / 60) * Math.PI * 2; return `${(i * W) / 60},${(y - high * (0.5 + 0.35 * Math.sin(t * waves + shift) + 0.15 * Math.sin(t * (waves + 3) + shift * 2))).toFixed(1)}`; });
    return path(`M0,${H}L${pts.join('L')}L${W},${H}Z`, fill);
};
const cloud = (x, y, s, fill) => [[0, 0, 26], [28, -12, 32], [62, -4, 28], [88, 4, 18]].map(([a, b, r]) => circle(x + a * s, y + b * s, r * s, fill)).join('') + rect(x - 10 * s, y, 108 * s, 24 * s, fill, `rx="${12 * s}"`);

const paving = (base, line, edge, n = 12) => rect(0, FLOOR, W, H - FLOOR, base) + rect(0, FLOOR, W, 7, edge)
    + each(n, (i, x) => path(`M${x + 40},${FLOOR + 7}L${x},${H}`, 'none', `stroke="${line}" stroke-width="2.5"`)) + [28, 62].map(y => rect(0, FLOOR + y, W, 2.5, line)).join('');
const ground = (base, tuft, edge) => rect(0, FLOOR, W, H - FLOOR, base) + rect(0, FLOOR, W, 8, edge)
    + each(26, (i, x) => path(`M${x},${FLOOR + some(i, 25, 100)}q4,-13 7,0q4,-10 8,0z`, tuft));

const tree = (x, s, trunk, leaf, light) => rect(x - 9 * s, FLOOR - 120 * s, 18 * s, 122 * s, trunk) + circle(x, FLOOR - 165 * s, 62 * s, leaf) + circle(x - 42 * s, FLOOR - 125 * s, 42 * s, leaf) + circle(x + 42 * s, FLOOR - 125 * s, 44 * s, leaf) + circle(x - 14 * s, FLOOR - 185 * s, 28 * s, light);
const bush = (x, s, fill) => circle(x, H, 46 * s, fill) + circle(x + 48 * s, H + 6, 38 * s, fill) + circle(x - 44 * s, H + 8, 34 * s, fill);

function hall({ wall, dark, light, door, glow, floor, line, crystal }) {

    return {
        mid: rect(0, 0, W, FLOOR, wall) + each(9, (r) => rect(0, r * 38 + 20, W, 2, dark, 'opacity=".45"') + each(12, (i, x) => rect(x + (r % 2) * 50, r * 38 + 20, 2, 38, dark, 'opacity=".35"')))
            + each(4, (i, x) => path(`M${x + 45},${FLOOR}V170a75,75 0 0 1 150,0V${FLOOR}z`, light) + path(`M${x + 60},${FLOOR}V172a60,60 0 0 1 120,0V${FLOOR}z`, door)
                + (crystal ? path(`M${x + 248},235l14,-60l12,24l10,-14l8,50z`, glow) + circle(x + 268, 200, 75, glow, 'opacity=".16"')
                    : circle(x + 262, 165, 85, glow, 'opacity=".15"') + circle(x + 262, 165, 45, glow, 'opacity=".2"') + path(`M${x + 262},128q22,30 8,48h-18q-14,-16 10,-48z`, glow) + path(`M${x + 262},150q10,14 4,26h-9q-6,-9 5,-26z`, '#fff3c0') + path(`M${x + 244},176h36l-8,14h-20z`, dark) + rect(x + 258, 188, 8, 26, dark)))
            + rect(0, FLOOR - 16, W, 16, light),
        floor: paving(floor, line, dark, 10) + each(4, (i, x) => path(`M${x + 225},${H}l20,${-(H - FLOOR) + 14}h36l20,${H - FLOOR - 14}z`, glow, 'opacity=".12"')),
        front: each(2, (i, x) => rect(x + 330, 0, 74, H, dark) + rect(x + 340, 0, 10, H, wall) + rect(x + 372, 0, 6, H, wall)),

    };
}

/** A modern Japanese street: houses, shops, wires, a vending machine. */
function street({ top, low, far, houses, roof, window, wire, road, walk, line }) {
    return {
        back: sky(top, low) + circle(930, 90, 34, '#fff6d8', 'opacity=".9"') + each(12, (i, x) => { const h = some(i, 90, 210); return rect(x, FLOOR - h, 92, h, far) + each(4, (k) => rect(x + 14 + (k % 2) * 36, FLOOR - h + 18 + Math.floor(k / 2) * 34, 16, 14, window, 'opacity=".35"')); }),
        mid: each(5, (i, x) => {
            const h = some(i + 3, 130, 190); const c = houses[i % houses.length]; const y = FLOOR - h;
            const shop = i % 5 === 2;
            return rect(x + 8, y, 200, h, c) + (shop ? rect(x + 8, y - 26, 200, 30, roof) + rect(x + 22, y + 14, 172, 26, '#c8483f') + each(4, (k) => rect(x + 34 + k * 40, y + 20, 24, 14, '#fff4dc', 'rx="3"')) : path(`M${x - 6},${y + 4}L${x + 34},${y - 44}H${x + 182}L${x + 222},${y + 4}z`, roof))
                + rect(x + 28, FLOOR - 76, 46, 76, shop ? '#3b4650' : '#6b4b38') + rect(x + 96, FLOOR - 82, 88, 48, window) + rect(x + 138, FLOOR - 82, 4, 48, c) + (shop ? '' : rect(x + 30, y + 22, 50, 34, window) + rect(x + 120, y + 22, 50, 34, window))
                + rect(x + 208, FLOOR - 44, 32, 44, '#a9a59b') + rect(x + 206, FLOOR - 50, 36, 7, '#8b877e');
        }) + rect(494, FLOOR - 74, 36, 74, '#d9e6ee') + rect(498, FLOOR - 68, 28, 36, '#3d6b9a') + each(6, (k) => (k < 6 ? circle(504 + (k % 3) * 8, FLOOR - 60 + Math.floor(k / 3) * 14, 3, ['#ffd45e', '#f2705d', '#7fd0a0'][k % 3]) : '')),
        floor: rect(0, FLOOR, W, 34, walk) + each(24, (i, x) => rect(x, FLOOR, 2, 34, line)) + rect(0, FLOOR + 34, W, 7, '#e9e6dc') + rect(0, FLOOR + 41, W, H, road) + each(6, (i, x) => rect(x + 40, FLOOR + 88, 110, 7, '#e9e6dc', 'opacity=".8"')),
        front: each(2, (i, x) => rect(x + 180, 0, 16, H, wire) + rect(x + 130, 34, 116, 8, wire) + rect(x + 146, 62, 84, 7, wire) + rect(x + 198, 84, 26, 44, wire, 'rx="4"'))
            + each(2, (i, x) => [36, 64].map(y => path(`M${x + 188},${y}q300,64 600,0`, 'none', `stroke="${wire}" stroke-width="3"`) + path(`M${x - 412},${y}q300,64 600,0`, 'none', `stroke="${wire}" stroke-width="3"`)).join('')),
    };
}

/** Old houses with timber frames, and a great wall behind them. */
const oldTown = ({ top, low, wall, houses, beam, roof, floor, line }) => ({
    back: sky(top, low) + cloud(160, 70, 1.1, '#fff') + cloud(760, 50, 0.9, '#fff') + rect(0, 130, W, H, wall) + rect(0, 122, W, 14, '#8a8474') + each(8, (i, x) => rect(x, 136, 3, H, '#8a8474', 'opacity=".6"')),
    mid: each(5, (i, x) => {
        const h = some(i, 130, 185); const y = FLOOR - h;
        return rect(x + 6, y, 216, h, houses[i % houses.length]) + path(`M${x - 8},${y + 4}L${x + 114},${y - 74}L${x + 236},${y + 4}z`, roof[i % roof.length])
            + [6, 72, 146, 214].map(b => rect(x + b, y, 8, h, beam)).join('') + rect(x + 6, y + 56, 216, 8, beam) + path(`M${x + 14},${y + 56}L${x + 72},${y + 4}M${x + 214},${y + 56}L${x + 154},${y + 4}`, 'none', `stroke="${beam}" stroke-width="7"`)
            + rect(x + 92, y + 14, 42, 34, '#51606a') + rect(x + 92, FLOOR - 66, 40, 66, beam) + rect(x + 168, FLOOR - 52, 32, 28, '#51606a');
    }),
    floor: paving(floor, line, '#5d5648', 20),
    front: each(2, (i, x) => circle(x + 210, H - 6, 34, '#5b4028') + rect(x + 176, H - 40, 68, 8, '#2f2115') + rect(x + 330, H - 52, 84, 60, '#6b4d30') + path(`M${x + 330},${H - 52}l84,60`, 'none', 'stroke="#2f2115" stroke-width="6"')),
});

const wood = ({ top, low, far, trunk, leaf, light, grass, tuft, edge, bushes, extra = '' }) => ({
    back: sky(top, low) + cloud(200, 80, 1.2, '#ffffff') + cloud(820, 60, 0.9, '#ffffff') + hills(FLOOR - 40, 110, far[0], 2) + hills(FLOOR, 80, far[1], 3, 1),
    mid: each(6, (i, x) => tree(x + some(i, 40, 130), some(i + 9, 0.85, 1.35), trunk, leaf[i % leaf.length], light)) + extra,
    floor: ground(grass, tuft, edge),
    front: each(3, (i, x) => bush(x + some(i, 60, 280), some(i + 4, 0.7, 1.05), bushes)),
});

const giantWood = ({ top, low }) => ({
    back: sky(top, low) + each(9, (i, x) => rect(x + 20, 0, some(i, 24, 48), H, '#7f9a78')),
    mid: each(4, (i, x) => path(`M${x + 60},${FLOOR + 4}q26,-50 26,-150V0h${88}V180q0,100 32,${FLOOR - 176}z`, '#5a4632') + rect(x + 104, 0, 7, FLOOR - 40, '#473625') + rect(x + 142, 0, 5, FLOOR - 70, '#473625') + path(`M${x + 170},120q60,-10 90,-60q-20,70 -90,80z`, '#5a4632') + circle(x + 262, 52, 36, '#4d7a46') + circle(x + 292, 70, 26, '#5f8e54')),
    floor: ground('#64763f', '#86995a', '#46552c'),
    front: each(3, (i, x) => bush(x + some(i, 60, 280), some(i + 4, 0.7, 1.05), '#263d24')),
});

const cavern = ({ far, near, drip, floor, line, glow }) => ({
    back: rect(0, 0, W, H, far) + each(7, (i, x) => path(`M${x},0h110l${-some(i, 40, 60)},${some(i, 80, 170)}z`, near, 'opacity=".55"')) + hills(FLOOR, 130, near, 3, 2),
    mid: each(9, (i, x) => path(`M${x},0h84l-42,${some(i + 5, 50, 130)}z`, drip)) + each(6, (i, x) => path(`M${x + 20},${FLOOR + 4}l34,${-some(i, 40, 110)}l34,${some(i, 40, 110)}z`, drip))
        + each(4, (i, x) => circle(x + 130, FLOOR - 12, 60, glow, 'opacity=".14"') + rect(x + 126, FLOOR - 20, 8, 22, '#e8dcc0') + path(`M${x + 106},${FLOOR - 18}a24,22 0 0 1 48,0z`, glow)),
    floor: rect(0, FLOOR, W, H, floor) + rect(0, FLOOR, W, 7, line) + each(18, (i, x) => path(`M${x},${FLOOR + some(i, 25, 100)}l12,-9l16,3l8,8z`, line)),
    front: each(3, (i, x) => path(`M${x + 90},${H}l50,${-some(i, 50, 100)}l46,${some(i, 50, 100)}z`, '#0d0b10')),
});

const dunes = ({ top, low, moon, far, near, dead, floor, line }) => ({
    back: sky(top, low) + (moon ? path('M900,60a46,46 0 1 0 40,70a38,38 0 1 1 -40,-70z', moon) : '') + hills(FLOOR - 40, 90, far, 2, 1),
    mid: hills(FLOOR + 10, 60, near, 3) + each(4, (i, x) => path(`M${x + 120},${FLOOR + 4}v${-some(i, 90, 160)}m0,40l36,-34m-36,60l-32,-30`, 'none', `stroke="${dead}" stroke-width="9" stroke-linecap="round"`)),
    floor: rect(0, FLOOR, W, H, floor) + each(14, (i, x) => path(`M${x},${FLOOR + some(i, 20, 100)}q30,-9 60,0`, 'none', `stroke="${line}" stroke-width="3"`)),
    front: '',
});

const ruins = ({ top, low, stone, dark, mist, floor, line }) => ({
    back: sky(top, low) + hills(FLOOR - 20, 120, mist, 2, 1),
    mid: each(5, (i, x) => { const h = some(i, 90, 230); return rect(x + 60, FLOOR - h, 46, h, stone) + rect(x + 52, FLOOR - 14, 62, 14, dark) + (i % 2 ? path(`M${x + 60},${FLOOR - h}l14,-14l12,10l20,-18v24z`, stone) : rect(x + 50, FLOOR - h - 14, 66, 16, dark)) + rect(x + 74, FLOOR - h, 6, h, dark, 'opacity=".5"'); }) + rect(0, FLOOR - 60, W, 60, mist, 'opacity=".45"'),
    floor: paving(floor, line, dark, 14),
    front: rect(0, H - 40, W, 40, mist, 'opacity=".35"') + each(2, (i, x) => rect(x + 260, 0, 64, H, dark)),
});

const corridor = {
    mid: rect(0, 0, W, FLOOR, '#7d938f') + rect(0, FLOOR - 120, W, 120, '#5d7672') + rect(0, FLOOR - 124, W, 6, '#a9bdb6')
        + each(4, (i, x) => rect(x + 40, FLOOR - 200, 104, 200, '#40524f') + rect(x + 48, FLOOR - 192, 88, 192, i % 2 ? '#93a59e' : '#1c2524') + (i % 2 ? rect(x + 62, FLOOR - 176, 26, 50, '#2c3a3a') : '') + rect(x + 190, 90, 80, 70, '#22303a') + rect(x + 228, 90, 4, 70, '#a9bdb6') + rect(x + 60, 18, 90, 9, i === 2 ? '#4f5f5c' : '#eafff4') + (i === 2 ? '' : circle(x + 105, 24, 80, '#eafff4', 'opacity=".12"'))),
    floor: paving('#8f9c94', '#6f7d76', '#43524e', 14),
    front: each(1, () => path(`M300,${H}v-70h130v70M300,${H - 40}h130`, 'none', 'stroke="#1a2220" stroke-width="9"')),
};

/** What sticks out on one side comes in on the other, so a layer repeats without a cut. */
const around = (inner) => `<defs><g id="r">${inner}</g></defs>${[-W, 0, W].map(x => `<use href="#r" x="${x}"/>`).join('')}`;

/** Old wooden houses with paper windows, and lanterns, on a road of earth. */
const district = {
    back: sky('#3d3a63', '#f0a36c') + circle(260, 130, 42, '#ffe1a8', 'opacity=".9"') + hills(FLOOR - 30, 120, '#8a6078', 2) + each(10, (i, x) => path(`M${x},${FLOOR}v${-some(i, 40, 70)}l60,-26l60,26v90z`, '#5f465f')),
    mid: around(each(4, (i, x) => {
        const h = some(i + 2, 120, 150); const y = FLOOR - h;
        return rect(x + 14, y, 250, h, ['#7a5a42', '#6b4e3b'][i % 2]) + path(`M${x - 10},${y + 8}L${x + 40},${y - 52}H${x + 238}L${x + 288},${y + 8}z`, '#3f3a46') + each(9, (k) => rect(x + 26 + k * 26, y - 46, 3, 48, '#2f2b35'))
            + rect(x + 34, FLOOR - 92, 96, 78, '#ffe3ae') + [66, 98].map(k => rect(x + k, FLOOR - 92, 4, 78, '#4a3427')).join('') + [40, 66].map(k => rect(x + 34, FLOOR - 92 + k - 14, 96, 4, '#4a3427')).join('')
            + rect(x + 156, FLOOR - 92, 76, 92, '#4a3427') + rect(x + 160, FLOOR - 88, 68, 34, '#8c3f3a') + rect(x + 14, FLOOR - 12, 250, 12, '#4a3427')
            + rect(x + 142, y + 8, 3, 18, '#2f2b35') + circle(x + 144, y + 40, 34, '#ffb55c', 'opacity=".25"') + rect(x + 132, y + 26, 24, 32, '#e4573d', 'rx="9"') + rect(x + 270, FLOOR - 58, 30, 58, '#59412f');
    })),
    floor: rect(0, FLOOR, W, H, '#b08d68') + rect(0, FLOOR, W, 8, '#7d6148') + each(22, (i, x) => path(`M${x},${FLOOR + some(i, 24, 100)}q20,-6 40,0`, 'none', 'stroke="#97764f" stroke-width="3"')),
    front: each(2, (i, x) => rect(x + 250, 0, 26, H, '#241c22') + rect(x + 170, 40, 186, 14, '#241c22')),
};

/** Tall dark cedars with mist between them, and stone lanterns along the path. */
const cedars = {
    back: sky('#6f8a94', '#d5e0d6') + each(16, (i, x) => rect(x + some(i, 0, 40), 0, some(i, 12, 26), H, '#8fa5a2')) + rect(0, FLOOR - 90, W, 120, '#dfe8de', 'opacity=".6"'),
    mid: around(each(6, (i, x) => { const w = some(i, 34, 58); const at = x + some(i + 5, 20, 100); return path(`M${at},${FLOOR + 4}q10,-30 12,-90V0h${w}V${FLOOR - 90}q2,60 14,94z`, '#4a3a38') + rect(at + 20, 0, 5, FLOOR - 40, '#382b2b') + path(`M${at - 60},0h${w + 140}l-40,70h-24l-14,34h-30l-20,-30h-20z`, '#2f5147'); })
        + each(3, (i, x) => rect(x + 306, FLOOR - 62, 16, 62, '#8d948d') + rect(x + 294, FLOOR - 92, 40, 30, '#7c837d') + rect(x + 303, FLOOR - 86, 22, 18, '#ffd98c') + path(`M${x + 284},${FLOOR - 92}l30,-22l30,22z`, '#6b726d') + rect(x + 298, FLOOR - 8, 32, 8, '#7c837d'))),
    floor: ground('#5d6b52', '#7f9468', '#3f4c3b') + each(10, (i, x) => rect(x + 10, FLOOR + 44, 84, 16, '#8d948d', 'rx="7"')),
    front: each(3, (i, x) => bush(x + some(i, 60, 280), some(i + 4, 0.6, 0.95), '#1f332e')),
};

const TORCH = { wall: '#4b443c', dark: '#1e1a17', light: '#6b6154', door: '#332c24', glow: '#ffa53a', floor: '#4d4a47', line: '#2e2b29' };
const SCENES = {
    stone: () => hall(TORCH),
    forest: () => wood({ top: '#5fb0ea', low: '#d8f1fb', far: ['#9cc5b4', '#7fb08c'], trunk: '#6d4c33', leaf: ['#4f8f4a', '#5d9e50'], light: '#86bf66', grass: '#c2a878', tuft: '#8fa858', edge: '#7a9a4a', bushes: '#2d5a34' }),
    cave: () => cavern({ far: '#241f2b', near: '#3a3344', drip: '#51485c', floor: '#5c5360', line: '#3a3344', glow: '#7fe0c8' }),
    sand: () => dunes({ top: '#f2b872', low: '#fbe6bd', moon: '', far: '#dba768', near: '#c98f50', dead: '#6f4b2c', floor: '#e3bd7f', line: '#c79a5b' }),
    town: () => oldTown({ top: '#79b7e4', low: '#e2f2fa', wall: '#a8a290', houses: ['#eadfc4', '#dccba6', '#e6d3b3'], beam: '#6a4a30', roof: ['#a5523a', '#8d4a38'], floor: '#a89c86', line: '#837863' }),
    'bleach/town': () => street({ top: '#2b3567', low: '#e79a7c', far: '#57507c', houses: ['#d8cdb8', '#b7c0c4', '#cbb59b', '#c9c4b6'], roof: '#46506a', window: '#ffe3a0', wire: '#1b1d2c', road: '#4a4c58', walk: '#9d9a94', line: '#84817b' }),
    'bleach/stone': () => corridor,
    'bleach/forest': () => cedars,
    'rukongai-lanterns': () => district,
    'bleach/sand': () => dunes({ top: '#05060d', low: '#23283a', moon: '#f4f3ea', far: '#8d92a0', near: '#b9bdc8', dead: '#e9ebf0', floor: '#dcdfe6', line: '#b4b9c5' }),
    'bc/stone': () => hall({ wall: '#35405c', dark: '#151a2b', light: '#55648a', door: '#1d2438', glow: '#78e6ff', floor: '#3f4a66', line: '#252d44', crystal: true }),
    'bc/forest': () => wood({ top: '#7a8fe0', low: '#f3dcf2', far: ['#a9a3d6', '#7f9cb4'], trunk: '#5b4560', leaf: ['#3f8f80', '#5a7fb0'], light: '#9be0c0', grass: '#8f9a68', tuft: '#c7d98a', edge: '#5f7f52', bushes: '#2c4a5a', extra: each(5, (i, x) => rect(x + 150, FLOOR - 34, 12, 36, '#f0e4d0') + path(`M${x + 120},${FLOOR - 30}a36,32 0 0 1 72,0z`, '#d8607c') + circle(x + 145, FLOOR - 44, 5, '#fff')) }),
    'bc/sand': () => ruins({ top: '#5d5a78', low: '#cfc6d2', stone: '#8d879a', dark: '#4b465c', mist: '#d9d2df', floor: '#8f8998', line: '#6b6578' }),
    'aot/forest': () => giantWood({ top: '#cfe6d2', low: '#eef6df' }),
};

const wrap = (inner) => (inner ? `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${inner}</svg>`)}` : '');

/** The drawn layers of a place in a world (or of one mission that has a scene of its own): { back, mid, floor, front }, each a picture's address or ''. */
export function drawnScene(typeId, look, id = '') {
    const make = SCENES[id] || SCENES[`${typeId}/${look}`] || SCENES[look] || SCENES.cave;
    const made = make();
    return Object.fromEntries(WALK_LAYERS.map(l => [l, wrap(made[l])]));
}

/** The names a picture for this walk may have, best first: the mission's own, the world and the kind of place, the world, the kind of place. */
export const sceneNames = (mission, typeId) => [mission.id, `${typeId}-${mission.look}`, typeId, mission.look];

/**
 * How fast each layer goes by, as shares of the walkers' pace. The nearest one that has ground goes at theirs: a single
 * picture with wall and floor in it (only a back) is walked along, not slid over.
 */
export function layerPace(layers) {
    const ground = ['floor', 'mid', 'back'].find(l => layers[l]);
    return { back: 0.12, mid: 0.45, floor: 1, front: 1.6, ...(ground ? { [ground]: 1 } : {}) };
}
