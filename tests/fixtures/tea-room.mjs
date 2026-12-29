/**
 * A crowded room, after a scene somebody reported: ten people around a table, everyone tagged, one line each. Kenta is a card of the
 * same chat and is NOT in the room: an earlier message only asks after him. Hiro is named in the reply, by his hallway, and is not
 * there either. The words are this file's own.
 */
export const CAST = [
    ['Rangiku', 'Rangiku Matsumoto'], ['Ichigo', 'Ichigo Kurosaki'], ['Ikkaku', 'Ikkaku Madarame'], ['Yumichika', 'Yumichika Ayasegawa'],
    ['Toshiro', 'Toshiro Hitsugaya'], ['Kisuke', 'Kisuke Urahara'], ['Byakuya', 'Byakuya Kuchiki'], ['Rukia', 'Rukia Kuchiki'],
    ['Renji', 'Renji Abarai'], ['Tessai', 'Tessai Tsukabishi'], ['Kenta', 'Kenta Morioka'], ['Hiro', 'Hiro Asano'],
].map(([name, full]) => ({ id: `id-${name.toLowerCase()}`, name, category: name === 'Kenta' ? 'OC' : 'Bleach', aliases: [{ pattern: full, isRegex: false }], images: [], statusOverrides: {} }));

/** The player's name in the scene. */
export const PLAYER = 'Robin';

/** Two messages back: Kenta is asked after, no more. */
export const BEFORE = [
    '⟦Toshiro Hitsugaya⟧ "Who else has seen the gate? Did anyone send word to Kenta?"',
    '⟦Kisuke Urahara⟧ "Kenta is three towns away. We begin without him."',
    ...Array.from({ length: 24 }, (_, i) => `The kettle was filled for the ${i + 2}th time and the shop settled around it, floorboards ticking, shutters half open, the street outside slow to wake and slower to speak, and nobody at the long table wanted to be the first to ask what the gate had looked like from the inside.`),
].join('\n\n');

/** The player's own message. */
export const USER = [
    "Robin put the cup down and took Ichigo by both shoulders, and the table went quiet.",
    '⟦Robin⟧ "You have it backwards. I ran to Hiro because he was alone, yes. But I walked into the gate for everybody in this town."',
    'The grin came back up, stubborn as ever.',
    '⟦Robin⟧ "So take that face off, and hand me the tea."',
].join('\n\n');

export const REPLY = [
    "Rangiku Matsumoto reached over the table and closed both her hands around the cup in Robin's grip.",
    '⟦Rangiku Matsumoto⟧ [warm]"Both hands on it. Get warm before you start being brave again."[/warm]',
    "Ichigo Kurosaki stayed on his knees by the cushion. His hand came down on Robin's head and ruffled hair that still held plaster dust from Hiro Asano's hallway.",
    '⟦Ichigo Kurosaki⟧ [tired]"For everybody. You walked into that thing for everybody."[/tired]',
    'Ikkaku Madarame pointed his cup across the table like a man giving evidence.',
    '⟦Ikkaku Madarame⟧ "I dropped thirty-one of them before breakfast, and her whole report on the enemy was his stomach."',
    '⟦Yumichika Ayasegawa⟧ [amused]"Nobody is listening, Ikkaku. You are only getting louder."[/amused]',
    'Toshiro Hitsugaya waited for the noise to die down, small hands flat on the wood.',
    '⟦Toshiro Hitsugaya⟧ [steady]"The man on the sand. You felt you knew him. Tell me what that was like, as you would tell me the weather."[/steady]',
    'Across the room, Kisuke Urahara laid his fan down.',
    '⟦Kisuke Urahara⟧ [curious]"One thing first. When he stepped toward you, did his foot leave a print?"[/curious]',
    '⟦Byakuya Kuchiki⟧ (One step toward her. The order I wrote this morning covers a house. By tonight it has to cover a war.)',
    "Rukia's violet eyes held her brother's face a moment longer than was polite.",
    '⟦Rukia Kuchiki⟧ [hushed]"Brother."[/hushed]',
    'Renji Abarai stood at the far shelf with his arms crossed.',
    '⟦Renji Abarai⟧ (She went in there for everybody, and said it like it was nothing. I have never once been that brave.)',
    'Tessai Tsukabishi went round with the second pot, and the question sat on the table among the cups.',
].join('\n\n');
