/**
 * WorldKit's own weapons for a figure's hand: a few lines of drawing each, so nobody needs a weapon picture. Sizes and grips are
 * those of OWN_WEAPONS in own-moves.js; a real picture can take their place.
 */
const EDGE = '#1c1a26';
const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const line = (d, colour, width) => `<path d="${d}" fill="none" stroke="${EDGE}" stroke-width="${width + 5}"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}"/>`;
const shine = (d, colour = '#f4f7ff') => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="2"/>`;
const STEEL = '#b9c1d2';
const GOLD = '#d3a84c';
const GRIP = '#7a3a34';
const WOOD = '#8a5d3b';
const book = (cover) => path('M4 6 L48 4 L52 8 V54 L46 60 L8 60 L4 56Z', cover) + path('M8 6 L48 4 L51 8 L12 10Z', '#f3ead6') + shine('M16 16 H46 V52 H16Z', GOLD) + path('M31 24 L38 34 L31 44 L24 34Z', GOLD);

const DRAWN = {
    sw: [30, 145, path('M10 100 V18 L15 4 L20 18 V100Z', STEEL) + shine('M15 14 V96') + path('M3 98 H27 V105 H3Z', GOLD) + path('M12 105 H18 V128 H12Z', GRIP) + `<circle cx="15" cy="133" r="5" fill="${GOLD}"/>`],
    lc: [31, 192, line('M16 56 V186', WOOD, 5) + path('M8 48 L16 4 L24 48 L16 56Z', STEEL) + shine('M16 14 V48') + path('M9 54 H23 V61 H9Z', GOLD) + path('M12 180 H20 L16 189Z', GOLD)],
    ax: [75, 143, line('M28 20 V136', WOOD, 6) + path('M28 24 C44 24 54 14 68 12 C76 36 72 62 56 80 C52 62 44 56 28 58Z', STEEL) + shine('M66 18 C71 38 68 58 57 73') + path('M28 28 L12 34 V48 L28 54Z', STEEL) + path('M22 12 H34 V22 H22Z', GOLD) + path('M23 98 H33 V116 H23Z', GRIP)],
    bw: [64, 256, `<path d="M20 8 V248" stroke="#e9e6dc" stroke-width="1.6"/>` + line('M20 8 C26 40 57 80 57 128 C57 176 26 216 20 248', WOOD, 5) + path('M52 112 H61 V144 H52Z', GRIP)],
    ar: [32, 144, line('M16 14 V124', WOOD, 3) + path('M16 22 L7 14 V4 L16 10 L25 4 V14Z', '#c0504a') + path('M9 122 H23 L16 140Z', STEEL)],
    dg: [38, 90, path('M13 46 V16 L19 4 L25 16 V46Z', STEEL) + shine('M19 13 V43') + path('M7 45 H31 V51 H7Z', GOLD) + path('M15 51 H23 V74 H15Z', GRIP) + `<circle cx="19" cy="79" r="5" fill="${GOLD}"/>`],
    rd: [57, 189, line('M28 48 V182', '#d8d2c4', 5) + `<circle cx="28" cy="26" r="17" fill="none" stroke="${EDGE}" stroke-width="10"/><circle cx="28" cy="26" r="17" fill="none" stroke="${GOLD}" stroke-width="5"/><circle cx="28" cy="26" r="8" fill="#8fd6ff"/>` + path('M22 44 H34 V54 H22Z', GOLD)],
    mg: [128, 64, book('#5a3f97') + path('M60 14 C70 8 82 10 92 17 C102 10 114 8 124 14 V52 C114 47 102 49 92 56 C82 49 70 47 60 52Z', '#5a3f97')
        + path('M64 10 C74 5 84 8 92 15 V22 C84 16 74 14 64 18Z', '#f3ead6') + path('M120 10 C110 5 100 8 92 15 V22 C100 16 110 14 120 18Z', '#f3ead6') + shine('M68 26 L84 30 V44 L68 40Z M116 26 L100 30 V44 L116 40Z', GOLD)],
};

/** The weapon as { width, height, svg }, or null for a kind there is none of. */
export function ownWeapon(kind) {
    if (!Object.hasOwn(DRAWN, kind)) return null;
    const [width, height, body] = DRAWN[kind];
    return { width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g stroke="${EDGE}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>` };
}
