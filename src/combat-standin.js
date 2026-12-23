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

/** What somebody is, by the words in their name and class: the first that fits. People are the rest. */
const KINDS = [
    ['', /\b(rider|knight|soldier|soldat|hunter|tamer|mage|reaper|scout|gunner|trainee|policeman|arrancar)\b/i],
    ['titan', /\btitan\b/i],
    ['hollow', /\b(hollow|gillian|adjuchas|menos|vasto lorde)\b/i],
    ['devil', /\b(devil|demon|imp|fiend)\b/i],
    ['flier', /\b(bat|bird|flier|crow|raven|harpy|griffin|pegasus)\b/i],
    ['dragon', /\b(dragon|drake|wyvern|wyrm)\b/i],
    ['golem', /\b(golem|guardian|construct|statue|gargoyle)\b/i],
    ['plant', /\b(vine|plant|treant|mushroom|thorns?)\b/i],
    ['ghost', /\b(ghost|wraith|spirit|phantom|specter|spectre|shade|skeleton|zombie|undead)\b/i],
    ['ooze', /\b(slime|ooze|jelly|blob)\b/i],
    ['beast', /\b(beast|wolf|boar|bear|hound|dog|cat|tiger|rat|lizard|toad|frog|spider|crab|serpent|snake|monster|fangs)\b/i],
];
export function creatureOf(words) {
    const said = [words].flat().filter(Boolean).join(' | ');
    return KINDS.find(([, test]) => test.test(said))?.[0] || '';
}

const eye = (x, y, r = 3, c = '#ffd23e') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="none"/>`;
/** Bodies of what is no person, looking to the right. `face` is the part of the drawing a portrait shows. */
const CREATURES = {
    beast: { face: '46 22 50 50', draw: (l, d) => shape('M14 58 C2 52 2 38 10 32 C10 44 18 48 24 50Z', d) + shape('M26 68 L22 96 H33 L38 74Z M58 70 L60 96 H71 L69 68Z', d) + shape('M18 60 C18 44 42 42 60 44 C74 46 78 58 72 70 C60 80 34 80 22 74Z', l) + shape('M56 34 L58 18 L68 28 L76 18 L80 32 L96 46 L92 56 L74 60 C62 58 56 48 56 34Z', l) + shape('M80 56 L83 63 L86 56Z M88 55 L90 61 L93 54Z', '#fff') + eye(77, 39) },
    flier: { face: '32 20 48 48', draw: (l, d) => shape('M46 48 C30 14 12 16 4 26 L14 34 L8 44 L20 46 L18 58 L42 62Z', d) + shape('M58 46 C66 12 84 10 96 18 L86 28 L94 38 L82 42 L84 54 L62 62Z', d) + shape('M40 44 C40 30 66 30 68 44 L82 50 L68 56 C68 78 58 86 52 88 C42 84 38 66 40 44Z', l) + shape('M46 86 L44 96 M58 86 L60 96', 'none') + eye(61, 44) },
    dragon: { face: '46 12 50 50', draw: (l, d) => shape('M40 54 C26 20 14 18 4 22 L12 36 L6 48 L20 52 L22 64Z', d) + shape('M22 70 C8 78 4 90 8 96 C16 92 26 88 34 84Z', l) + shape('M34 76 L32 97 H45 L47 80Z M56 78 L58 97 H70 L66 74Z', d) + shape('M26 70 C28 50 48 48 58 40 L56 26 L48 14 L66 20 L84 24 L96 36 L92 44 L74 46 C74 66 68 84 50 86 C36 86 26 80 26 70Z', l) + eye(74, 31) },
    golem: { face: '26 8 48 48', draw: (l, d) => shape('M30 72 H46 V97 H26Z M54 72 H70 L74 97 H54Z', d) + shape('M10 44 L26 40 L28 74 L20 84 L8 78Z M90 44 L74 40 L72 74 L80 84 L92 78Z', d) + shape('M22 40 L36 32 H64 L78 40 L72 76 H28Z', l) + shape('M36 14 H64 L68 34 H32Z', l) + `<path d="M34 50 L46 58 L42 70 M62 42 L56 54" fill="none"/>` + eye(46, 25, 3.5) + eye(60, 25, 3.5) },
    plant: { face: '24 8 52 52', draw: (l, d) => line('M50 56 C44 70 56 80 48 96', d, 7) + line('M48 80 C30 70 20 78 10 64', d, 4) + line('M50 74 C70 66 78 76 90 60', d, 4) + shape('M10 64 C2 56 8 48 18 56Z M90 60 C98 52 92 44 82 52Z', l) + shape('M50 58 C28 62 22 42 28 24 L40 34 L50 12 L60 34 L74 24 C80 42 72 62 50 58Z', l) + shape('M36 40 L42 46 L48 40 L54 46 L60 40 L66 46 L62 53 H40Z', '#3a1420') },
    ghost: { face: '24 10 52 52', draw: (l, d) => shape('M24 96 C28 70 20 60 26 36 C32 10 68 10 74 36 C80 60 72 74 78 96 L66 86 L58 97 L50 86 L41 97 L34 86Z', l) + shape('M26 58 L12 72 L30 72Z M74 58 L88 72 L70 72Z', d) + `<ellipse cx="42" cy="38" rx="6" ry="8" fill="${EDGE}"/><ellipse cx="60" cy="38" rx="6" ry="8" fill="${EDGE}"/><ellipse cx="51" cy="56" rx="5" ry="6" fill="${EDGE}"/>` },
    ooze: { face: '22 40 56 56', draw: (l, d) => shape('M8 96 C6 74 24 70 30 54 C36 38 66 38 72 56 C78 70 94 76 92 96Z', l) + shape('M36 60 C38 50 46 46 52 47 C46 52 42 58 42 64Z', '#fff') + eye(48, 74, 4, EDGE) + eye(66, 74, 4, EDGE) + `<path d="M50 84 Q58 90 66 84" fill="none"/>` },
    devil: { face: '24 6 52 52', draw: (l, d) => shape('M34 56 C14 30 6 40 2 54 L14 56 L12 68 L30 72Z M66 56 C86 30 94 40 98 54 L86 56 L88 68 L70 72Z', d) + shape('M36 82 L34 97 H47 L49 84 L53 97 H66 L64 82Z', d) + shape('M34 54 C44 48 58 48 66 54 L68 86 H32Z', l) + shape('M32 26 L22 4 L42 14Z M68 26 L78 4 L58 14Z', '#e9e4dc') + shape('M30 32 C30 6 70 6 70 32 C70 48 60 54 50 54 C40 54 30 48 30 32Z', l) + eye(42, 32) + eye(60, 32) + `<path d="M40 43 L46 47 L51 43 L56 47 L62 43" fill="none"/>` },
    hollow: { face: '26 6 50 50', draw: (l, d) => shape('M34 78 L28 97 H44 L48 82 L56 97 H72 L64 76Z', d) + shape('M28 48 C12 56 8 74 16 90 L22 82 L28 90 L32 66Z M70 48 C86 56 92 74 84 90 L78 82 L72 90 L68 66Z', d) + shape('M26 48 C36 40 64 40 74 48 L70 82 C58 90 42 90 30 82Z', l) + `<circle cx="50" cy="66" r="7" fill="${EDGE}"/>` + shape('M30 14 L42 20 L58 20 L72 12 L70 38 L62 54 H42 L33 38Z', '#f4f1ea') + shape('M38 28 L48 32 L46 37 L39 35Z M66 28 L56 32 L58 37 L65 35Z', EDGE) + `<path d="M42 45 H63 M46 41 V50 M52 41 V50 M58 41 V50" fill="none"/>` + eye(44, 33, 1.8) + eye(61, 33, 1.8) },
    titan: { face: '26 0 48 48', draw: () => shape('M36 66 L32 98 H45 L50 72 L56 98 H69 L64 66Z', '#d9a98a') + shape('M32 36 L18 68 L24 72 L36 52Z M68 36 L82 68 L76 72 L64 52Z', '#d9a98a') + shape('M32 34 C42 29 58 29 68 34 L65 70 H35Z', '#e8bd9e') + `<circle cx="50" cy="19" r="16" fill="#e8bd9e"/>` + shape('M33 18 C32 -2 68 -2 67 18 C60 9 42 9 33 18Z', '#5a4030') + shape('M39 23 H63 C62 33 40 33 39 23Z', '#fff') + `<path d="M43 23 V29 M48 23 V31 M53 23 V31 M58 23 V29" fill="none" stroke-width="1.2"/>` + eye(44, 17, 2, EDGE) + eye(57, 17, 2, EDGE) },
};

const asUrl = (inner, box) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"><g stroke="${EDGE}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${inner}</g></svg>`)}`;

/** The head alone, on a plain ground, for the round and square places a portrait goes. `words`: name, class, whatever says what they are. */
export function standInFace(words, side = 'player') {
    const [light, dark] = BODY[side] || BODY.player;
    const c = CREATURES[creatureOf(words)];
    const box = c?.face || '20 4 58 58';
    const ground = `<rect x="0" y="0" width="100" height="100" fill="#39404f" stroke="none"/>`;
    return asUrl(ground + (c ? c.draw(light, dark) : shape('M20 100 C22 60 36 52 49 52 C62 52 76 60 78 100Z', light) + `<circle cx="49" cy="33" r="21" fill="#e9e4dc"/>` + shape('M28 33 C26 6 72 6 70 33 C62 24 38 24 28 33Z', dark) + eye(42, 37, 2.4, EDGE) + eye(57, 37, 2.4, EDGE)), box);
}

/** The figure as an address a background can use. `words` (name, class) say when it is no person. */
export function standIn(style, side = 'player', words = '') {
    const [light, dark] = BODY[side] || BODY.player;
    const creature = CREATURES[creatureOf(words)] || (String(words).trim() ? CREATURES[{ beast: 'beast', breath: 'dragon' }[style]] : null);
    if (creature) return asUrl(creature.draw(light, dark), '0 0 100 100');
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
