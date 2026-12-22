/**
 * A drawn figure for somebody with neither a figure nor a portrait: a plain body holding the kind of weapon they fight
 * with. It is a few lines of drawing and no picture file, so the battle map is readable with nothing downloaded.
 */
const STEEL = '#cfd6e4';
const WOOD = '#8a5a3a';
const EDGE = '#1d2230';
const shape = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const line = (d, colour, width) => `<path d="${d}" fill="none" stroke="${EDGE}" stroke-width="${width + 3}"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}"/>`;
const blade = (w, top) => shape(`M${72 - w} 62 L${72 - w} ${top + 8} L72 ${top} L${72 + w} ${top + 8} L${72 + w} 62Z`, STEEL) + line('M65 63 H79', '#b08d4a', 3) + line('M72 65 V73', WOOD, 3);
const book = shape('M62 54 L72 58 L84 53 V70 L72 75 L62 71Z', '#7c4bb0') + line('M72 58 V74', '#e8dcff', 1);

/** What is held, by weapon style (WEAPON_STYLES in combat-map-core.js). The hand is at 72, 68. */
const HELD = {
    sword: blade(3, 24), greatsword: blade(6, 12), dagger: blade(3, 44),
    lance: line('M72 90 V22', WOOD, 3) + shape('M66 24 L72 6 L78 24 L72 29Z', STEEL),
    axe: line('M72 88 V26', WOOD, 3) + shape('M72 26 C84 20 92 28 91 42 C84 38 78 40 72 44Z', STEEL),
    bow: line('M74 36 C94 50 94 84 74 98', WOOD, 3) + `<path d="M74 36 V98" stroke="#fff" stroke-width="1"/>`,
    tome: book, staff: line('M72 94 V30', WOOD, 3) + '<circle cx="72" cy="24" r="8" fill="#ffd977"/>',
    gun: shape('M64 60 H92 V66 H76 V76 H68 V66 H64Z', '#6b7384'),
    whip: line('M72 68 C96 60 74 40 92 34 C100 30 98 20 90 20', '#a9aebb', 3),
    gadget: `<circle cx="75" cy="64" r="8" fill="#39404f"/>` + line('M79 57 C82 50 88 52 88 46', '#ff9d3c', 2),
    fists: '', beast: line('M69 62 L82 54 M71 68 L86 64 M70 74 L83 75', '#f3ead6', 3), breath: shape('M76 40 C94 34 98 50 88 58 C92 48 82 50 76 46Z', '#ff8a3c'),
};
const BODY = {
    player: ['#5b86c9', '#3f63a0'], foe: ['#c0605c', '#8f3f3f'],
};

/** The figure as an address a background can use. */
export function standIn(style, side = 'player') {
    const [light, dark] = BODY[side] || BODY.player;
    const held = Object.hasOwn(HELD, style) ? HELD[style] : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g stroke="${EDGE}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">`
        + shape('M36 84 L35 97 H47 L49 86 L53 97 H65 L62 84Z', dark)
        + shape('M34 58 C26 62 25 74 29 78 L36 74Z', dark)
        + shape('M35 55 C44 50 56 50 63 55 L66 87 H32Z', light)
        + `<circle cx="49" cy="33" r="21" fill="#e9e4dc"/>`
        + shape('M28 33 C26 6 72 6 70 33 C62 24 38 24 28 33Z', dark)
        + `${held}${shape('M61 57 C68 58 74 62 76 68 C74 73 70 73 67 71 L60 66Z', light)}</g></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
