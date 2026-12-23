/**
 * The Busy Kitchen (fork): what there is to do in it, and which steps a dish is made of. A recipe may name its own steps
 * ("steps": [{ "do": "peel", "what": ["Potato"] }, ...]); any other recipe gets steps that fit its name and its ingredients, so every
 * dish of every world, and every dish a player makes up, can be cooked. The screen is modules/activities/games/kitchen-stage.js.
 *
 * Pure: no DOM, no SillyTavern imports.
 */
const text = (v, max) => String(v ?? '').replace(/[\r\n|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const MAX_STEPS = 7;

/** Everything that can be done: the name on the screen, what the player does (also told to the writer of recipes), and whether it wants a `what`. */
export const MECHANICS = Object.freeze({
    peel: { title: 'Peel', does: 'peel a root or fruit in long strokes, not too fast', what: true, group: 'prepare' },
    chop: { title: 'Chop', does: 'cut one to three things at the marks', what: true, group: 'prepare' },
    grate: { title: 'Grate', does: 'rub cheese, ginger or a root on the grater, and stop before your knuckles', what: true, group: 'prepare' },
    scale: { title: 'Clean the fish', does: 'scrape the scales off a fish, from the tail to the head', what: true, group: 'prepare' },
    crack: { title: 'Crack eggs', does: 'crack eggs without dropping shell in the bowl', group: 'prepare' },
    whisk: { title: 'Whisk', does: 'whisk eggs, cream or batter at a steady speed', group: 'prepare' },
    gather: { title: 'Gather', does: 'remember the list, then add the ingredients in that order', what: true, group: 'prepare' },
    squeeze: { title: 'Squeeze', does: 'press the juice out of a fruit, left and right, up to the line', what: true, group: 'prepare' },
    pour: { title: 'Measure', does: 'pour one to three things to their lines', what: true, group: 'prepare' },
    knead: { title: 'Knead', does: 'push the dough the way the arrow points, in time', group: 'dough' },
    roll: { title: 'Roll out', does: 'roll the dough to the shape of the outline', group: 'dough' },
    fold: { title: 'Fill and fold', does: 'fill dumplings or rolls, not too much, and fold them shut', what: true, group: 'dough' },
    pound: { title: 'Pound', does: 'pound rice or dough with a mallet while a helper turns it, and miss their hands', group: 'dough' },
    draw: { title: 'Sauce', does: 'draw sauce or icing along a line', group: 'finish' },
    score: { title: 'Score', does: 'slash a loaf or a crust along the lines before baking', group: 'dough' },
    toss: { title: 'Brown it', does: 'fry pieces in a pan, watch the heat and toss them until golden', group: 'cook' },
    flip: { title: 'Flip', does: 'flip a pancake or omelette in the air and catch it', group: 'cook' },
    fry: { title: 'Deep fry', does: 'drop pieces in hot oil and take each out when it is golden', what: true, group: 'cook' },
    stir: { title: 'Stir the pot', does: 'stir a pot at the right speed, both ways', group: 'cook' },
    skim: { title: 'Simmer', does: 'keep a pot from boiling over by skimming off the foam', group: 'cook' },
    drain: { title: 'Drain', does: 'tip the water off noodles, rice or potatoes and keep them in the pot', group: 'cook' },
    thread: { title: 'Skewer', does: 'thread the right pieces on a skewer from a moving belt', what: true, group: 'cook' },
    grill: { title: 'Grill', does: 'turn four pieces over one moving fire', what: true, group: 'cook' },
    bake: { title: 'Bake', does: 'keep an oven hot with bellows and take the food out in time', group: 'cook' },
    spread: { title: 'Glaze', does: 'brush glaze, butter, cream or jam over all of it', what: true, group: 'finish' },
    season: { title: 'Season', does: 'shake salt, herbs and spice to a taste: salty, herby, spicy, mild or sweet', group: 'finish' },
    stack: { title: 'Stack', does: 'drop layers on one another for a burger, sandwich or layer cake', what: true, group: 'finish' },
});
export const MECHANIC_IDS = Object.freeze(Object.keys(MECHANICS));
/** Other words a writer may use for the same thing. */
const ALIAS = {
    slice: 'chop', cut: 'chop', mince: 'chop', dice: 'chop', shred: 'grate', descale: 'scale', clean: 'scale', fillet: 'scale', egg: 'crack', eggs: 'crack', beat: 'whisk', whip: 'whisk', add: 'gather', combine: 'gather', memorize: 'gather',
    juice: 'squeeze', measure: 'pour', mix: 'stir', rollout: 'roll', wrap: 'fold', fill: 'fold', stuff: 'fold', mash: 'pound', sauce: 'draw', ice: 'draw', decorate: 'draw', drizzle: 'draw', slash: 'score',
    brown: 'toss', sear: 'toss', saute: 'toss', stirfry: 'toss', panfry: 'toss', deepfry: 'fry', simmer: 'skim', boil: 'skim', stew: 'stir', strain: 'drain', skewer: 'thread', roast: 'grill', broil: 'grill', oven: 'bake', glaze: 'spread',
    butter: 'spread', brush: 'spread', frost: 'spread', salt: 'season', taste: 'season', layer: 'stack', assemble: 'stack', plate: 'stack',
};
/** How the dish looks when it is done. */
export const DISHES = Object.freeze(['stew', 'noodles', 'rice', 'salad', 'pancake', 'skewers', 'bread', 'pie', 'cake', 'dumplings', 'fried', 'stack', 'sweets', 'plate']);
export const TASTES = Object.freeze({ salty: [0.8, 0.35, 0.25], herby: [0.45, 0.8, 0.25], spicy: [0.45, 0.35, 0.8], mild: [0.35, 0.4, 0.15], sweet: [0.8, 0.4, 0.3] });

/** One step as a recipe names it, or null when it is nothing the kitchen can do. A bare word is enough. */
export function readStep(raw) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : { do: raw };
    const word = text(r.do ?? r.step ?? r.mech ?? r.action, 40).toLowerCase().replace(/[^a-z]/g, '');
    const id = Object.hasOwn(MECHANICS, word) ? word : Object.hasOwn(ALIAS, word) ? ALIAS[word] : '';
    if (!id) return null;
    const what = (Array.isArray(r.what) ? r.what : r.what ? String(r.what).split(/,|\+|\band\b/) : []).map(w => text(typeof w === 'string' ? w : w?.name, 24)).filter(Boolean).slice(0, 5);
    const taste = Object.hasOwn(TASTES, String(r.taste || '').toLowerCase()) ? String(r.taste).toLowerCase() : '';
    const title = text(r.title, 22);
    return { do: id, ...(what.length ? { what } : {}), ...(taste ? { taste } : {}), ...(title ? { title } : {}) };
}
/** The steps a recipe names: the ones the kitchen knows, at most MAX_STEPS, never the same thing twice in a row. */
export function readSteps(list) {
    const out = [];
    for (const raw of Array.isArray(list) ? list : []) {
        const step = readStep(raw);
        if (!step || (out.length && out[out.length - 1].do === step.do)) continue;
        out.push(step);
        if (out.length >= MAX_STEPS) break;
    }
    return out;
}
/** Steps as one line to edit by hand: "peel potato > chop potato, carrot > season herby". */
export const stepsToText = (steps) => (steps || []).map(s => [s.do, s.taste || (s.what || []).join(', ')].filter(Boolean).join(' ')).join(' > ');
export function stepsFromText(line) {
    return readSteps(String(line || '').split('>').map(part => {
        const [, word = '', rest = ''] = /^\s*(\S+)\s*(.*)$/.exec(part) || [];
        return Object.hasOwn(TASTES, rest.trim().toLowerCase()) ? { do: word, taste: rest.trim() } : { do: word, what: rest };
    }));
}

/* ---- what food looks like ---- */

/** [words, outside, inside, shape, cuts]; shapes: loaf (a block), long, round, leaf, fish. */
const LOOKS = [
    [/tomato|pepper|chil|paprika|radish|beet/, '#c93a2c', '#f08a72', 'round', 4], [/carrot/, '#e8842c', '#f6a94e', 'long', 6], [/yam|sweet potato|pumpkin|squash|persimmon|orange/, '#d9772a', '#f8b355', 'round', 5],
    [/potato|turnip|ginger|root|daikon|parsnip|burdock/, '#b9945a', '#f0dca0', 'round', 5], [/onion|garlic|leek|shallot|chive/, '#c9a05c', '#f7efdc', 'round', 4], [/cabbage|lettuce|spinach|kale|salad|leaf|leaves|greens/, '#7db35c', '#dcebc0', 'round', 5],
    [/cucumber|zucchini|courgette|bean|pea|celery|asparagus|okra|spring onion/, '#4f9a4a', '#cfe6b4', 'long', 7], [/eggplant|aubergine|plum|grape|fig/, '#5b3a6b', '#e6d6c0', 'long', 6], [/mushroom|shiitake|truffle/, '#a67c58', '#f0e2cc', 'round', 4],
    [/herb|basil|mint|parsley|thyme|sage|rosemary|dill|seaweed|nori/, '#4c8a45', '#a8d08a', 'long', 7], [/cheese|butter/, '#e8b93c', '#fbe08a', 'loaf', 5], [/bread|bun|toast|dough|pastry|flour/, '#c98a3c', '#f6e3b8', 'loaf', 5],
    [/egg/, '#f0d3b0', '#f6b126', 'round', 4], [/rice|noodle|pasta|oat|wheat|barley|grain/, '#e9dfc6', '#fffaf0', 'round', 4], [/berry|berries|currant|cherry|strawberry/, '#b52a4a', '#f07a8c', 'round', 3], [/apple|peach|pear|fruit|mango/, '#d9573c', '#fbe9b8', 'round', 5],
    [/lemon|lime|yuzu|citrus/, '#f0cf3a', '#fbf0a0', 'round', 4], [/nut|almond|chestnut|acorn/, '#8a5a34', '#e6c89a', 'round', 3], [/chicken|poultry|duck|pheasant|turkey|bird|fowl/, '#d9a06a', '#f3d6b4', 'loaf', 5],
    [/tofu|miso|cream|milk|yogurt/, '#efe6cf', '#fffaf0', 'loaf', 5], [/shrimp|prawn|crab|lobster|crayfish|salmon|octopus|squid|shellfish|clam/, '#e0705a', '#f9c4b0', 'long', 5],
    [/meat|beef|venison|boar|pork|bacon|ham|sausage|steak|lamb|mutton|rabbit|game|liver/, '#8e3b32', '#c56a5c', 'loaf', 5],
];
const FISHY = /fish|trout|carp|perch|pike|loach|goby|herring|\beels?\b|minnow|\bgar\b|bullhead|\bbass\b|gudgeon|roach|sturgeon|\bkoi\b|\bayu\b|unagi|salmon|tuna|mackerel|sardine|\bcod\b|\bsole\b|snapper/;
export const isFishName = (name) => FISHY.test(String(name || '').toLowerCase()) && !/crayfish|shellfish/.test(String(name).toLowerCase());
const PLAIN = ['#8e6b4a', '#6f8f5a', '#a8683c', '#7a6a8a', '#b08a3c'];

/** How a food is drawn: { name, c, c2, shape, cuts, fish }. Anything unknown still gets a colour of its own, always the same one. */
export function foodLook(name) {
    const label = text(name, 24) || 'Food';
    const low = label.toLowerCase();
    if (isFishName(low)) return { name: label, c: '#7f9ba6', c2: '#f0c4b0', shape: 'fish', cuts: 5, fish: true };
    const hit = LOOKS.find(([words]) => words.test(low));
    if (hit) return { name: label, c: hit[1], c2: hit[2], shape: hit[3], cuts: hit[4], fish: false };
    const c = PLAIN[[...low].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % PLAIN.length];
    return { name: label, c, c2: '#ead9b8', shape: 'round', cuts: 5, fish: false };
}
/** Liquids and what goes in a measuring jug. */
const LIQUIDS = [[/wine|vinegar|berry/, '#7a2436'], [/broth|stock|soup|dashi|tea|beer|ale|soy|sauce/, '#b5793a'], [/milk|cream|yogurt/, '#fbf4e4'], [/flour|sugar|rice|salt|oat/, '#f2e8d2'], [/honey|oil|syrup|butter|egg/, '#e0a02c'], [/water|sake/, '#8ec4dc'], [/juice|lemon|orange/, '#f0b83a'], [/chocolate|cocoa|coffee/, '#5a3422'], [/tomato|chil/, '#c2412c']];
export const liquidColor = (name) => LIQUIDS.find(([w]) => w.test(String(name).toLowerCase()))?.[1] || '#c99a5a';

/* ---- the kind of dish ---- */

const KINDS = [
    ['stack', /sandwich|burger|\bblt\b|layer|parfait|club/], ['skewers', /skewer|kebab|kabob|yakitori|dango|satay|brochette|on a stick/], ['dumplings', /dumpling|gyoza|pierogi|ravioli|wonton|\bbao\b|pasty|roll/], ['fried', /tempura|fritter|croquette|fried|fries|katsu|karaage|doughnut|donut|schnitzel/],
    ['noodles', /noodle|ramen|udon|soba|pasta|spaghetti|macaroni|lasagn/], ['stew', /soup|stew|chowder|broth|curry|hotpot|hot pot|nabe|porridge|chili|gratin|goulash|simmer|bouillon|saut[eé] stew|potage/], ['salad', /salad|slaw|pickle|ceviche/],
    ['pie', /pie|tart|quiche|pizza|galette/], ['cake', /cake(?!s? of rice)|sponge|muffin|torte|pudding|custard|cheesecake/], ['sweets', /mochi|cookie|biscuit|sorbet|candy|sweet|chocolate|macaron|ice cream|baked apple|bun\b/],
    ['pancake', /pancake|omelet|okonomiyaki|crepe|tamago|egg|toast|flatbread|waffle/], ['bread', /bread|loaf|scone|roll|baguette|brioche/], ['rice', /rice|onigiri|risotto|paella|pilaf|sushi|donburi|bowl/],
];
/** What the finished dish is, from its name (or as the recipe says). */
export function dishKind(recipe) {
    const own = String(recipe?.dish || '').toLowerCase();
    if (DISHES.includes(own)) return own;
    const name = String(recipe?.name || '').toLowerCase().replace(/pan-?fried|stir-?fried/g, 'pan');
    const hit = KINDS.find(([, words]) => words.test(name)) || KINDS.find(([, words]) => words.test(String(recipe?.desc || '').toLowerCase()));
    return hit ? hit[0] : 'plate';
}

/* ---- the steps of a dish that names none ---- */

/** Each place in the list is one step, or a choice between some ('a|b'), so two stews are not cooked the same way. `prep` is what the main food asks for. */
const PLANS = {
    stew: ['prep', 'chop', 'toss|gather', 'pour|skim', 'stir', 'season'], noodles: ['prep', 'chop|grate', 'knead|toss', 'skim|stir', 'drain', 'season|spread'], rice: ['pour', 'skim|stir', 'drain|pound', 'prep', 'gather|season', 'fold|draw'],
    salad: ['prep', 'chop', 'grate|squeeze', 'gather', 'whisk|season'], pancake: ['crack', 'whisk', 'chop|pour', 'flip', 'draw|spread'], skewers: ['prep', 'chop', 'thread', 'grill', 'spread', 'season'], bread: ['pour', 'knead', 'score', 'bake', 'spread'],
    pie: ['prep', 'knead', 'roll', 'chop|gather', 'bake', 'draw|spread'], cake: ['crack', 'pour', 'whisk', 'bake', 'spread', 'stack|draw'], dumplings: ['prep', 'chop', 'knead|season', 'roll', 'fold', 'fry|skim'], fried: ['prep', 'chop', 'whisk|pour', 'fry', 'squeeze|season'],
    stack: ['prep', 'chop|grate', 'toss|grill', 'spread|season', 'stack'], sweets: ['pour', 'pound|knead', 'roll|whisk', 'fold|bake', 'spread|draw'], plate: ['prep', 'season', 'chop|squeeze', 'grill|toss', 'draw|spread'],
};
const PEELED = /potato|carrot|turnip|yam|daikon|apple|peach|pear|persimmon|pumpkin|onion|ginger|radish|parsnip|mango|orange|root/;
const GRATED = /cheese|ginger|radish|daikon|nut|chocolate/;
const seedOf = (name) => [...String(name)].reduce((n, ch) => (n * 33 + ch.charCodeAt(0)) >>> 0, 5381);
const title = (w) => { const t = text(w, 24).replace(/^(an?|some|the|fresh|\d+)\s+/i, ''); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
const VAGUE = /^(fish|vegetables?|fruits?|herbs?|ingredients?|meats?)$/i;
const STOCK = {
    stew: ['Onion', 'Carrot'], noodles: ['Spring onion', 'Mushroom'], rice: ['Rice', 'Seaweed'], salad: ['Lettuce', 'Cucumber', 'Tomato'], pancake: ['Spring onion', 'Cabbage'], skewers: ['Meat', 'Pepper', 'Onion'], bread: ['Bread'], pie: ['Apple', 'Berries'],
    cake: ['Berries', 'Cream'], dumplings: ['Cabbage', 'Meat'], fried: ['Potato', 'Onion'], stack: ['Bread', 'Tomato', 'Lettuce', 'Cheese'], sweets: ['Berries', 'Nuts'], plate: ['Potato', 'Herbs'],
};
const VAGUE_AS = { vegetable: ['Carrot', 'Cabbage'], fruit: ['Berries', 'Apple'], herb: ['Herbs', 'Basil'], meat: ['Meat', 'Onion'], ingredient: ['Mushroom', 'Onion'], fish: ['Fish', 'Leek'] };

/** The foods of a dish, the main one first: what is really used from the pack, else what the recipe asks for, else what such a dish has in it. */
export function foodsOf(recipe, used = []) {
    const kind = dishKind(recipe);
    const out = [];
    const add = (name) => { const t = title(name); if (t && !out.some(x => x.toLowerCase() === t.toLowerCase())) out.push(t); };
    for (const u of used) add(typeof u === 'string' ? u : u?.name);
    if (!out.length) {
        for (const step of recipe?.steps || []) if (!['pour', 'spread', 'draw'].includes(step.do)) for (const w of step.what || []) add(w);
        for (const need of recipe?.needs || []) {
            const t = title(need.label);
            if (VAGUE.test(t)) for (const w of VAGUE_AS[t.toLowerCase().replace(/s$/, '')] || ['Onion']) add(w); else add(t);
        }
        if (!out.length) for (const word of String(recipe?.name || '').split(/[^\p{L}]+/u)) if (LOOKS.some(([w]) => w.test(word.toLowerCase())) || isFishName(word)) add(word);
    }
    for (const s of STOCK[kind]) if (out.length < 3) add(s);
    return out.slice(0, 5);
}

/** The mechanics for a recipe that names none: four to six, never one twice. */
function planFor(recipe, kind, foods) {
    const seed = seedOf(recipe?.name || '');
    const main = foods[0] || '';
    const low = main.toLowerCase();
    const prep = isFishName(low) ? 'scale' : PEELED.test(low) ? 'peel' : GRATED.test(low) ? 'grate' : foods.some(f => PEELED.test(f.toLowerCase())) ? 'peel' : '';
    const out = [];
    PLANS[kind].forEach((slot, i) => {
        const options = slot === 'prep' ? [prep] : slot.split('|');
        const pick = options[(seed >>> (i * 2)) % options.length];
        if (pick && !out.includes(pick)) out.push(pick);
    });
    return out.map(id => ({ do: id }));
}

const POURS = { bread: ['Flour', 'Milk', 'Honey'], cake: ['Flour', 'Milk', 'Sugar'], sweets: ['Rice flour', 'Water', 'Sugar'], rice: ['Rice', 'Water'], fried: ['Flour', 'Cold water'], pancake: ['Flour', 'Milk'], stew: ['Broth', 'Red wine', 'Cream'] };
const COATS = { bread: 'Butter', pancake: 'Butter', cake: 'Cream', pie: 'Egg wash', sweets: 'Honey', skewers: 'Glaze', stack: 'Butter', noodles: 'Butter', plate: 'Butter' };
const SWEET = /cake|pie|tart|cookie|sweet|candy|dango|mochi|berry|chocolate|honey|baked apple|sorbet|custard/;

/**
 * The dish ready to be cooked: { name, kind, foods: looks, sweet, steps: [{ do, title, ...what the step needs }] }.
 * @param {object} recipe
 * @param {{ used?: (string | { name: string })[] }} [o] used: the items that really go in, so the fish you caught is the fish on the board
 */
export function kitchenPlan(recipe, { used = [] } = {}) {
    const kind = dishKind(recipe);
    const foods = foodsOf(recipe, used);
    const sweet = SWEET.test(`${recipe?.name} ${recipe?.desc || ''}`.toLowerCase()) && !foods.some(isFishName);
    const named = readSteps(recipe?.steps);
    // The caught fish stands in wherever the recipe only says "fish".
    const fish = used.map(u => (typeof u === 'string' ? u : u?.name)).find(isFishName);
    const steps = (named.length >= 2 ? named : planFor(recipe, kind, foods)).map((step) => {
        const id = step.do;
        const what = (step.what?.length ? step.what : []).map(w => (fish && isFishName(w) ? fish : w)).map(title).filter(Boolean);
        const some = (n, filter = () => true) => { const from = what.length ? what : foods.filter(filter); return (from.length ? from : foods).slice(0, n); };
        const out = { do: id, title: step.title || MECHANICS[id].title };
        if (id === 'chop') out.parts = some(3, f => !/bread|rice|cream/i.test(f)).slice(0, what.length ? 3 : 2).map(foodLook);
        else if (id === 'peel') out.food = foodLook(what[0] || foods.find(f => PEELED.test(f.toLowerCase())) || 'Potato');
        else if (id === 'grate') out.food = foodLook(what[0] || foods.find(f => GRATED.test(f.toLowerCase())) || (sweet ? 'Chocolate' : 'Cheese'));
        else if (id === 'scale') out.food = { ...foodLook(what[0] || foods.find(isFishName) || 'Fish'), shape: 'fish', fish: true };
        else if (id === 'squeeze') out.food = foodLook(what[0] || (sweet ? 'Orange' : 'Lemon'));
        else if (id === 'pour') { const list = (what.length ? what : POURS[kind] || ['Broth', 'Soy sauce']).slice(0, 3); const levels = { 1: [0.62], 2: [0.42, 0.72], 3: [0.42, 0.62, 0.8] }[list.length]; out.pours = list.map((name, i) => ({ name: title(name), c: liquidColor(name), to: levels[i] })); }
        else if (id === 'spread') { const name = what[0] || COATS[kind] || 'Glaze'; out.coat = title(name); out.color = /butter|egg/i.test(name) ? '#ffe27a' : /cream|icing|frost|cheese/i.test(name) ? '#fff6e6' : /jam|berry|tomato/i.test(name) ? '#b8283c' : /honey|syrup/i.test(name) ? '#e8a52c' : /choc/i.test(name) ? '#5a3422' : '#a8461a'; }
        else if (id === 'draw') { const name = what[0] || (sweet ? 'Icing' : 'Sauce'); out.sauce = title(name); out.color = /cream|icing|mayo|yogurt/i.test(name) ? ['#cdbd9c', '#fff8ea'] : /honey|syrup|mustard/i.test(name) ? ['#8a5a14', '#eeb23a'] : /berry|tomato|chil|ketchup|jam/i.test(name) ? ['#6a1420', '#d23a3a'] : ['#3a1c10', '#7a3a1c']; }
        else if (id === 'season') { const taste = step.taste || (sweet ? 'sweet' : ['salty', 'herby', 'spicy', 'mild'][seedOf(`${recipe?.name}!`) % 4]); out.taste = taste; out.want = [...TASTES[taste]]; out.sweet = taste === 'sweet'; }
        else if (id === 'crack') out.eggs = 3;
        else if (id === 'flip') out.bits = foods.map(foodLook).map(f => f.c);
        else if (id === 'gather' || id === 'thread' || id === 'grill' || id === 'fold' || id === 'fry' || id === 'stack') {
            const list = what.length ? [...what, ...foods] : foods;
            const looks = [...new Map(list.map(f => [f.toLowerCase(), f])).values()].map(foodLook);
            out.foods = looks.slice(0, id === 'fry' ? Math.max(1, what.length) : 5);
        }
        return out;
    });
    return { name: text(recipe?.name, 60) || 'Meal', kind, sweet, foods: foods.map(foodLook), steps };
}

/* ---- how it went ---- */

/** The grade of a whole dish from its steps (each 0 to 1). A step that went wrong is not the end of the dish, but five of them are. */
export function kitchenGrade(scores) {
    if (!scores?.length) return 'failed';
    const s = scores.reduce((a, b) => a + clamp(Number(b) || 0, 0, 1), 0) / scores.length;
    return s >= 0.88 ? 'perfect' : s >= 0.7 ? 'good' : s >= 0.48 ? 'fair' : s >= 0.2 ? 'poor' : 'failed';
}
/** Points for the high scores: up to 1,000 for each step's care, more on hard, more for a longer dish. */
export const KITCHEN_TOP = 1300;
export const kitchenPoints = (scores, difficulty = 'normal') => (scores?.length ? Math.round((scores.reduce((a, b) => a + clamp(Number(b) || 0, 0, 1), 0) / scores.length) * 1000 * ({ easy: 0.8, hard: 1.3 }[difficulty] || 1)) : 0);

/* ---- a recipe written by a model ---- */

/** What to tell a model so that it writes a recipe the kitchen can cook. The assistant card carries the same words. */
export function recipeRules() {
    const groups = { prepare: 'Preparing', dough: 'Dough', cook: 'Cooking', finish: 'Finishing' };
    const list = Object.entries(groups).map(([g, label]) => `${label}:\n${Object.entries(MECHANICS).filter(([, m]) => m.group === g).map(([id, m]) => `- ${id}: ${m.does}`).join('\n')}`).join('\n');
    return `The answer is one JSON object:
{
 "name": "the dish, up to 5 words",
 "desc": "one short sentence that makes somebody hungry",
 "dish": "stew",
 "restore": 30,
 "needs": [ { "label": "a fish", "any": ["fish"], "qty": 1 } ],
 "steps": [
  { "do": "scale", "what": ["Fish"] },
  { "do": "chop", "what": ["Leek", "Potato"] },
  { "do": "pour", "what": ["Broth", "Cream"] },
  { "do": "stir" },
  { "do": "season", "taste": "herby" }
 ]
}

"dish" is how it looks on the table: ${DISHES.join(', ')}. Nothing else.
"restore" is how filling it is, 5 to 60.
"needs" is what is used up from the inventory: 0 to 4 things. "label" is shown to the player, "any" are words the item's name may contain, in small letters. For any fish the player has caught, write exactly { "label": "a fish", "any": ["fish"], "qty": 1 }. Everyday things such as salt, flour, water or oil are never needs.
"steps" is what the player does with their hands: 4 to 6 steps in the order a cook would do them, never the same one twice. "do" is one of the words below, "what" the foods it is done to (1 to 3, short names, only where it makes sense). "season" has "taste" instead: ${Object.keys(TASTES).join(', ')}.

${list}

Rules for steps: every step must make sense for this dish. A fish is cleaned with "scale" before it is cut. Dough is kneaded before it is rolled. "drain" comes after "skim". Choose different kinds of steps, not only chopping. Valid JSON only: straight double quotes, no comments, no comma after the last item.`;
}
/** The request for one recipe, for the activity connection. */
export function buildRecipeRequest({ world = '', wish = '', taken = [], items = [], likes = '' } = {}) {
    return {
        system: `You write recipes for a cooking game. Answer with the JSON object only.\n\n${recipeRules()}`,
        user: [world && `World: ${world}`, items.length && `In the player's pack: ${items.slice(0, 40).join(', ')}. Use some of it when it fits.`, likes && `The guest: ${likes}`, taken.length && `Already in the recipe book, so write something else: ${taken.slice(0, 60).join(', ')}.`, `Wish: ${text(wish, 400) || 'surprise me with something that fits this world'}`].filter(Boolean).join('\n\n'),
    };
}
