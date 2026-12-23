/**
 * Every picture and sound an activity can show, by file name (fork). One list, used by the resolver (activity-assets.js), the
 * generated README (docs/ASSETS-README.md) and the tests, so what the README promises is what the code looks for.
 *
 * An entry:
 *   key       what the code asks for (e.g. 'tea.cup')
 *   group     the folder it lives in, and the README heading
 *   file      the canonical name, a pattern relative to art/activities/ ({placeholders} are filled from `values`)
 *   legacy    older names of the same picture that still work (files already in a folder, the current Content Kit)
 *   values    the names each placeholder takes (so the README can list every file)
 *   size / transparent / desc   what to make
 *   used      true when the program looks for it now, false while it is only reserved for a coming step
 *
 * Add the entries for a new activity here in the same change that adds the activity. Pure data; no imports.
 */

const SPRITES_TEA = ['apple', 'berry', 'black', 'citrus', 'flower', 'herb', 'leaf', 'spice'];
const SPRITES_FOOD = ['cheese', 'cookies', 'honeycake', 'macarons', 'pastry', 'sandwiches', 'scone', 'shortcake', 'skewer', 'tart'];
const ITEMS = ['bread', 'cabbage', 'cake', 'carp', 'carrot', 'cheese', 'dumplings', 'herbs', 'lavender', 'lily', 'pastry', 'pie', 'pumpkin', 'roast-fish', 'rose', 'salad', 'sandwich', 'soup', 'stew', 'sunflower', 'tea', 'tomato', 'trout', 'turnip'];
const NN = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

const img = (key, group, file, desc, size, transparent, extra = {}) => ({ kind: 'image', key, group, file, desc, size, transparent, used: false, legacy: [], ...extra });

export const ASSET_MANIFEST = Object.freeze([
    // ---- Tea Time (used now)
    img('tea.table', 'Tea Time', 'tea/table.webp', 'A whole Tea Time table scene (older layout, no longer drawn by the screen; kept so existing pictures are not lost).', '1024x768', false, { used: false }),
    img('tea.tabletop', 'Tea Time', 'tea/tabletop.webp', 'A plain tabletop, top-down, used behind the tea and snack pickers.', '1024x768', false, { used: true }),
    img('tea.cup', 'Tea Time', 'tea/cups/{sprite}.webp', 'A cup of tea, cut out on a transparent background. One per kind of drink.', '256x256', true, {
        used: true, legacy: ['tea/teas/{sprite}.webp'], values: { sprite: SPRITES_TEA },
    }),
    img('tea.food', 'Tea Time', 'tea/food/{sprite}.webp', 'A snack or small dish, cut out on a transparent background.', '256x256', true, {
        used: true, legacy: ['tea/snacks/{sprite}.webp'], values: { sprite: SPRITES_FOOD },
    }),

    img('tea.tin', 'Tea Time', 'tea/tins/{sprite}.webp', 'A tea tin on the table, cut out on a transparent background, seen from slightly above. One per kind of tea; a tea with no tin of its own picks the closest kind.', '257x256', true, {
        used: true, values: { sprite: SPRITES_TEA },
    }),
    img('tea.set', 'Tea Time', 'tea/set/{part}.webp', 'The tea set: the "tray" (a pot and cups on a tray) is what you click to make the tea. The others are spare pieces: a teapot, an empty cup on a saucer, a scoop of loose leaves.', '257x256', true, {
        used: true, values: { part: ['tray', 'teapot', 'cup', 'scoop'] },
    }),
    img('mech.table', 'Share a Meal', 'props/table/{part}.webp', 'A thing laid on the meal table: a mug, a glass of water, cutlery, a napkin, a candle, a basket of bread, a serving platter, a slice of cake.', '257x256', true, {
        used: true, values: { part: ['mug', 'water', 'cutlery', 'napkin', 'candle', 'breadbasket', 'platter', 'cake'] },
    }),

    // ---- Crafting steps (used now). Every piece has a plain-shape fallback, so the steps play with no art. The kitchen draws itself.
    img('mech.prop', 'Crafting', 'props/{set}/{part}.webp', 'A prop of the crafting steps, cut out on a transparent background, seen from slightly above. The plate is also under the Tea Time snacks. The set is the prop family (kitchen).', '320x290', true, {
        used: true, values: { set: ['kitchen'], part: ['board', 'knife', 'saucepan', 'spoon', 'shaker', 'plate', 'jug', 'glass'] },
    }),
    img('mech.item', 'Crafting', 'items/{item}.webp', 'A picture of a material or item in a crafting step, named by its Item Database id (so a fish called "trout" is items/trout.webp). A step may also ask for the same name with -cut or -cooked.', '320x290', true, {
        used: true, values: { item: ['trout', 'carrot', 'iron-ore'] },
    }),

    // ---- Reserved for the coming steps (the Content Kit already holds art under the older names)
    img('hub.bg', 'Hub', 'hub/bg.webp', 'The background behind the Activities hub.', '1024x1536', false, { legacy: ['hub-bg.webp'] }),
    img('hub.tile', 'Hub', 'tiles/{activity}.webp', 'The picture on an activity tile. The name is the activity id (study, potion, tea, cook, fish, garden, training).', '512x512', false, {
        legacy: ['tile-{activity}.webp'], values: { activity: ['study', 'potion', 'tea', 'cook', 'fish', 'garden', 'training'] },
    }),
    img('study.back', 'Study', 'study/back.webp', 'The back of a face-down Study tile.', '256x256', false, { legacy: ['runes/back.webp'] }),
    img('study.tile', 'Study', 'study/tile-{nn}.webp', 'The face of a Study tile. Twelve of them, numbered 01 to 12.', '256x256', true, { legacy: ['runes/rune-{nn}.webp'], values: { nn: NN } }),
    img('brewing.material', 'Brewing', 'craft/brewing/material-{nn}.webp', 'One ingredient of the Brewing puzzle. Eight of them, numbered 01 to 08.', '256x256', true, {
        legacy: ['potions/p-{nn}.webp'], values: { nn: NN.slice(0, 8) },
    }),
    img('items.item', 'Items', 'items/{item}.webp', 'An item or dish. The name is the item name in lower case with dashes (Roast Fish is roast-fish).', '128x128', true, { values: { item: ITEMS } }),
    img('drill.bg', 'Drills', 'drills/{drill}/bg.webp', 'The background of a skill drill.', '1536x864', false, {
        legacy: ['drill-bg-{drill}.webp'], values: { drill: ['archery', 'infirmary', 'march', 'sky', 'trail'] },
    }),
    img('drill.archery', 'Drills', 'drills/archery/{part}.webp', 'Parts of the archery drill.', '256x256', true, {
        legacy: ['archery/{part}.webp'], values: { part: ['apple-stand', 'arrow', 'bow', 'dummy', 'quiver', 'rail-target', 'target', 'windsock'] },
    }),
    img('drill.sky', 'Drills', 'drills/sky/{part}.webp', 'Parts of the flying drill.', '256x256', true, {
        legacy: ['sky/{part}.webp'], values: { part: ['balloon', 'bird', 'cloud-storm', 'cloud-white', 'feather', 'flyer-dragon', 'flyer-pegasus', 'lightning', 'ring-gold', 'ring-silver', 'sparkle', 'wind-swirl'] },
    }),
    img('drill.trail', 'Drills', 'drills/trail/{part}.webp', 'Parts of the riding drill.', '256x256', true, {
        legacy: ['trail/{part}.webp'], values: { part: ['apple', 'fence', 'gate', 'hay-bale', 'horse', 'log', 'mud', 'rock'] },
    }),
    img('drill.element', 'Drills', 'drills/elements/{part}.webp', 'An element symbol for the spell-chain drill.', '256x256', true, {
        legacy: ['elements/{part}.webp'], values: { part: ['dark', 'earth', 'fire', 'light', 'water', 'wind'] },
    }),
    img('drill.status', 'Drills', 'drills/status/{part}.webp', 'A condition or supply for the triage drill.', '256x256', true, {
        legacy: ['status/{part}.webp'], values: { part: ['bandage', 'blanket', 'heart', 'herb', 'mana', 'poison', 'prayer', 'stun'] },
    }),
]);

/** The sound tags the activities play now. A tag is also the file name: activity_tea_pour is activity-tea-pour.mp3. */
export const SOUND_TAGS = Object.freeze([
    'activity_study_flip', 'activity_study_match', 'activity_study_miss', 'activity_study_curse', 'activity_study_clear',
    'activity_potion_pour', 'activity_potion_hint', 'activity_potion_success', 'activity_potion_fail',
    'activity_tea_pour', 'activity_tea_cup', 'activity_tea_good', 'activity_tea_bad', 'activity_tea_music',
    'activity_cook_chop', 'activity_cook_sizzle', 'activity_cook_bubble', 'activity_cook_done',
    'activity_fish_cast', 'activity_fish_bite', 'activity_fish_reel', 'activity_fish_catch', 'activity_fish_lost',
    'activity_bow_loose', 'activity_bow_hit', 'activity_bow_miss', 'activity_cast_fire', 'activity_armor_strain',
    'activity_lance_thrust', 'activity_axe_swing', 'activity_punch_combo', 'activity_parry_clash', 'activity_order_bell', 'activity_drill_whistle',
    'activity_garden_dig', 'activity_garden_water', 'activity_garden_harvest',
    'activity_mech_perfect', 'activity_mech_good', 'activity_mech_miss', 'activity_mech_streak', 'activity_mech_flow_up', 'activity_mech_step_done', 'activity_mech_serve', 'activity_mech_ruin_comic',
    'activity_mech_slice_cut', 'activity_mech_slice_guard', 'activity_mech_stir_loop', 'activity_mech_stir_splash', 'activity_mech_sear_sizzle', 'activity_mech_sear_flip', 'activity_mech_sear_land', 'activity_mech_sear_warn', 'activity_mech_sprinkle_shake',
    'activity_mech_pour_loop', 'activity_mech_pour_spill', 'activity_mech_plate_pick', 'activity_mech_plate_place', 'activity_mech_plate_present',
]);

/** The file name a sound tag is stored under. */
export const soundFileOf = (tag) => `${String(tag).replace(/_/g, '-')}.mp3`;
