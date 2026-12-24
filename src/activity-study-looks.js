/**
 * What the Study tiles look like in a world that has no letters of its own (fork). Attack on Titan studies the Corps' field manual: flare
 * signals, gear and ground, drawn in ink, each with what it means. A world's own symbols (Customize, Study, Tile symbols) always win.
 *
 * The drawings are lines in a 48 by 48 box; no picture files are needed. Every flare has its own mark beside its colour, so colour is never
 * the only difference. Pure: no DOM, no SillyTavern imports.
 */
const INK = '#2b2117';
const line = (d, extra = '') => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const solid = (d, fill) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
/** A flare climbing on its trail of smoke, with its mark at the foot. */
const flare = (color, mark) => `<path d="M12 44C13 32 18 24 27 16" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" opacity=".45"/>${solid('M33 3l2.6 6.6 7 .4-5.4 4.5 1.8 6.8-6-3.8-6 3.8 1.8-6.8-5.4-4.5 7-.4z', color)}${mark}`;

export const FIELD_SIGNS = Object.freeze({
    redflare: { word: 'Titan sighted', name: 'red flare', svg: flare('#c8322b', line('M32 32a5 5 0 1 0 .1 0M32 36.900v.2')) },
    greenflare: { word: 'Change heading', name: 'green flare', svg: flare('#3f8f46', line('M24 38h17M35 32l6 6-6 6')) },
    yellowflare: { word: 'Mission done', name: 'yellow flare', svg: flare('#d9a62e', line('M25 37l5 6 11-12')) },
    purpleflare: { word: 'Emergency', name: 'purple flare', svg: flare('#7a4aa8', line('M33 28v9M33 43v.2')) },
    blades: { word: 'Change blades', name: 'crossed blades', svg: `${solid('M8 5l4 1 24 27-4 3.500L7 9z', '#cfd3d2')}${solid('M40 5l-4 1-24 27 4 3.500L41 9z', '#e6e8e6')}${line('M8 34l9 8M40 34l-9 8M12 38l-5 6M36 38l5 6')}` },
    gas: { word: 'Refill the gas', name: 'gas canister', svg: `${solid('M15 16c0-5 18-5 18 0v24c0 5-18 5-18 0z', '#a9b0ad')}${line('M20 11V6h8v5M28 7h7M15 23h18M15 33h18')}` },
    anchor: { word: 'Hook and swing', name: 'wire anchor', svg: `${solid('M29 5l13-1-1 13-4-3-7 7-5-5 7-7z', '#a9b0ad')}${line('M27 19C18 24 28 32 18 34S10 38 7 44')}` },
    wall: { word: 'The Wall', name: 'wall', svg: `${solid('M4 16h6v-5h7v5h7v-5h7v5h7v-5h6v31H4z', '#c9b48c')}${line('M4 24h40M4 33h40M16 16v8M31 16v8M10 24v9M24 24v9M37 24v9M17 33v9M31 33v9')}` },
    horseshoe: { word: 'Mount up', name: 'horseshoe', svg: `${solid('M13 43c-7-9-9-20-5-28C11 8 17 5 24 5s13 3 16 10c4 8 2 19-5 28l-6-3c5-8 6-14 4-20-1-5-5-7-9-7s-8 2-9 7c-2 6-1 12 4 20z', '#8f8a80')}${line('M12.500 19v.2M14 30v.2M18 11v.2M30 11v.2M35.500 19v.2M34 30v.2')}` },
    lantern: { word: 'Night watch', name: 'lantern', svg: `${solid('M14 19h20l2 20H12z', '#f0d27a')}${line('M17 19l3-7h8l3 7M20 12c0-9 8-9 8 0M10 42h28')}${solid('M24 24c5 5 4 11 0 11s-5-6 0-11z', '#d9762e')}` },
    wagon: { word: 'Guard supplies', name: 'supply wagon', svg: `${solid('M7 25C6 8 40 8 39 25z', '#e7dcc0')}${solid('M5 25h37v8H5z', '#a87b4a')}${solid('M14 31a6 6 0 1 0 .1 0z', '#cbb48a')}${solid('M33 31a6 6 0 1 0 .1 0z', '#cbb48a')}${line('M18 13v11M29 13v11')}` },
    forest: { word: 'Take to the trees', name: 'giant trees', svg: `${solid('M20 44V24h7v20z', '#8a6240')}${solid('M23.500 3C14 8 9 15 9 21c0 7 29 7 29 0 0-6-5-13-14.500-18z', '#5f8a4d')}${line('M6 44h36M37 44V31M41 28c-1-4-3-6-5-7M10 44V32')}` },
});

export const STUDY_LOOKS = Object.freeze({
    aot: Object.freeze({ id: 'manual', signs: FIELD_SIGNS, words: Object.freeze({ tile: 'field sign', cursedTile: 'torn page' }), curseMark: '✗', blurb: 'Learn the signs of the field manual: flares, gear and ground.' }),
});

/** The look for this world, or null: the world has none, or has symbols of its own. */
export function studyLook(world, runes = []) {
    return (runes || []).length ? null : STUDY_LOOKS[world] || null;
}
/** A word of the preset, or the look's when the preset has only the neutral one. */
export const lookWord = (look, key, word, neutral) => (look && word === neutral ? look.words[key] || word : word);
/** What the signs mean, by id, for pairs of a sign and its meaning. */
export const lookMeanings = (look) => Object.fromEntries(Object.entries(look?.signs || {}).map(([id, s]) => [id, s.word]));
