/**
 * Builds the default look: the regex files in regex/<tracker>/ and src/default-regexes.js, which holds the same scripts so the
 * extension can apply them itself, with nothing imported into SillyTavern's Regex menu.
 *
 *   node tools/build-default-regexes.mjs
 *
 * The vitals and inventory line scripts are kept as the JSON files they already are. The frames (the card around a block),
 * the Internal States menus and the context savers are written here, so there is one place to change how the default look is drawn.
 * Only display scripts go into default-regexes.js; context savers are SillyTavern regexes and stay files.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { STATES_TIDY_RULES } from '../src/internal-states-format.js';
import { COG_ACT_FIND, COG_STAND_FIND, cardBase, readable } from '../src/tracker-themes.js';
import { TRACKER_SAVER_SCRIPTS } from '../src/saver-scripts.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const regexDir = path.join(root, 'regex');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(regexDir, rel), 'utf8'));
const idFor = (name) => { const h = crypto.createHash('sha1').update(`worldkit-default:${name}`).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };

const display = (name, find, replace) => ({
    id: idFor(name), scriptName: name, findRegex: find, replaceString: readable(replace), trimStrings: [], placement: [2],
    disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null,
});

/** A collapsed menu row: a tinted bar with the name in the accent colour, and the block's text inside when opened. */
const menu = (name, words, accent, rgb) => display(
    name,
    `/<details>\\s{0,100}<summary>([^<]{0,200}?)(${words})([^<]{0,200}?)<\\/summary>((?:(?!<\\/details>)[\\s\\S])*)<\\/details>/g`,
    `<details style="${cardBase('#f5e0dc')}background:rgba(24,24,37,0.6);border:1px solid #313244;border-left:4px solid ${accent};border-radius:4px;margin:3px 0;"><summary style="background:linear-gradient(90deg, rgba(${rgb},0.25), rgba(${rgb},0.04));padding:10px 14px;font-weight:bold;color:${accent};cursor:pointer;text-transform:uppercase;letter-spacing:0.5px;list-style:none;">$1$2$3</summary><div style="padding:8px 14px 10px;font-size:0.9em;line-height:1.5;color:#cdd6f4;">$4</div></details>`);

const TEAL = ['#94e2d5', '148,226,213'];
const PURPLE = ['#cba6f7', '203,166,247'];
const ORANGE = ['#fab387', '250,179,135'];
const PINK = ['#f5c2e7', '245,194,231'];
const ROSE = ['#f38ba8', '243,139,168'];

const vitalsFrame = menu('Worldkit - Vitals Frame', 'VITALS', ...ROSE);

const states = [
    // each entry ("- <b>Name</b> ...") on its own line: a newline is not a line break in HTML
    display('Worldkit - Internal States Entry Breaks', '/([^>\\n])[ \\t]*\\n[ \\t]*(-[ \\t]*<b)/g', '$1<br>$2'),
    // the header: a navy bar with a blue rule under it
    display('Worldkit - Internal States Frame',
        '/<details>\\s{0,100}<summary>([^<]{0,200}?INTERNAL STATES[^<]{0,200}?)<\\/summary>/g',
        `<details open style="${cardBase('#f5e0dc')}margin:8px 0;">`
        + '<summary style="background:linear-gradient(90deg,#2b2b40,#1e1e2e);border-radius:8px 8px 0 0;padding:14px 16px;border-bottom:2px solid #89b4fa;margin-bottom:6px;cursor:pointer;font-weight:bold;color:#cdd6f4;text-transform:uppercase;letter-spacing:1px;list-style:none;">$1</summary>'),
    menu('Worldkit - Internal States Menu Agendas and Locations', 'NPC AGENDAS|NPC LOCATIONS|FACTIONS|BONDS', ...TEAL),
    menu('Worldkit - Internal States Menu Chekhov and Thoughts', "QUESTS|CHEKHOV'S GUN|CHEKHOV SEEDS|INTERNAL THOUGHTS|GM'S NOTEBOOK", ...PURPLE),
    menu('Worldkit - Internal States Menu Notebook World Sim and Physics', 'WORLD SIM|PLOT MOMENTUM|DND TASK SIM|PHYSICS, ENGINE &(?:amp;)? WORLD', ...ORANGE),
    menu('Worldkit - Internal States Menu Body Scale', 'BODY SCALE', ...PINK),
    display('Worldkit - Internal States Collapse Spacing', '/<\\/details>(?:\\s|<br\\s?\\/?>|<p>|<\\/p>|[\\r\\n]){1,100}<details/g', '</details><details'),
    // every agenda field, Chekhov bullet and thought field on its own line (src/internal-states-format.js holds the rules)
    ...STATES_TIDY_RULES.map(r => display(r.name, r.find, r.replace)),
];

// Cognition: a navy card, a coloured line per group (green for what closed, gold for what opened, teal for standings, blue for the rest) and a row per item.
// The row's last part is an empty slot the extension fills with the row's undo button.
const COG_GROUP = (kinds) => `/-?[ \\t]{0,8}COGGROUP:\\s{0,8}([^|\\n<]{1,60}?)\\s{0,8}\\|\\s{0,8}KIND:\\s{0,8}(${kinds})\\s{0,8}\\|\\s{0,8}COUNT:\\s{0,8}(\\d{1,4})\\s{0,8}(?=\\n|$|<)/gi`;
const cogGroup = (accent, rgb) => `<div style="display:flex;align-items:center;gap:8px;margin:8px 0 4px;padding:4px 10px;background:linear-gradient(90deg, rgba(${rgb},0.22), rgba(${rgb},0.02));border-left:3px solid ${accent};border-radius:3px;font-weight:bold;font-size:0.85em;color:${accent};text-transform:uppercase;letter-spacing:0.5px;"><span>$1</span><span style="font-size:0.85em;color:#a6adc8;background:rgba(24,24,37,0.8);border:1px solid #45475a;border-radius:8px;padding:0 6px;">$3</span></div>`;
const cogRowStyle = 'display:flex;align-items:flex-start;gap:8px;background:rgba(24,24,37,0.8);border:1px solid #45475a;border-radius:4px;padding:5px 12px;margin-bottom:4px;font-size:0.9em;line-height:1.45;color:#bac2de;';
const cogSlot = (ref) => `<span class="snpc-cog-undo" data-cog-ref="${ref}"></span>`;
const cognition = [
    display('Worldkit - Cognition Frame',
        '/<details>\\s{0,8}<summary>([^<]{0,20}COGNITION[^<]{0,40})<\\/summary>/gi',
        `<details open style="${cardBase('#f5e0dc')}`
        + 'background:rgba(24,24,37,0.6);border:1px solid #313244;border-left:4px solid #cba6f7;border-radius:4px;margin:3px 0;padding:0 8px 6px;"><summary style="background:linear-gradient(90deg, rgba(203,166,247,0.25), rgba(203,166,247,0.04));margin:0 -8px 4px;padding:10px 14px;font-weight:bold;color:#cba6f7;cursor:pointer;text-transform:uppercase;letter-spacing:0.5px;list-style:none;">$1</summary>'),
    display('Worldkit - Cognition Deaths', COG_GROUP('death'), cogGroup('#f38ba8', '243,139,168')),
    display('Worldkit - Cognition Closed', COG_GROUP('closed'), cogGroup('#a6e3a1', '166,227,161')),
    display('Worldkit - Cognition Opened', COG_GROUP('loop'), cogGroup('#f9e2af', '249,226,175')),
    display('Worldkit - Cognition Groups', COG_GROUP('memory|event|knowledge|views|moment|story'), cogGroup('#89b4fa', '137,180,250')),
    display('Worldkit - Cognition Standings', COG_GROUP('standing|reputation|now'), cogGroup('#94e2d5', '148,226,213')),
    // Something that happened, over what came of it: a whole sentence, so not in capitals.
    display('Worldkit - Cognition Activity', COG_ACT_FIND,
        `<div style="display:flex;align-items:flex-start;gap:8px;margin:10px 0 4px;padding:5px 12px 5px 10px;background:linear-gradient(90deg, rgba(137,180,250,0.22), rgba(137,180,250,0.04));border-left:3px solid #89b4fa;border-radius:3px;font-weight:bold;font-size:0.9em;line-height:1.45;color:#89b4fa;"><span style="flex:1;min-width:0;overflow-wrap:anywhere;">$1</span>${cogSlot('$3')}</div>`),
    display('Worldkit - Cognition Row',
        '/-?[ \\t]{0,8}COGROW:\\s{0,8}([^|\\n<]{1,120}?)\\s{0,8}\\|\\s{0,8}([^\\n<]{1,800}?)\\s{0,8}\\|\\s{0,8}REF:\\s{0,8}(\\d{1,4})\\s{0,8}(?=\\n|$|<)/gi',
        `<div style="${cogRowStyle}"><span style="flex:1;min-width:0;overflow-wrap:anywhere;"><b style="color:#cdd6f4;">$1</b> $2</span>${cogSlot('$3')}</div>`),
    display('Worldkit - Cognition Note',
        '/-?[ \\t]{0,8}COGNOTE:\\s{0,8}([^\\n<]{1,800}?)\\s{0,8}\\|\\s{0,8}REF:\\s{0,8}(\\d{1,4})\\s{0,8}(?=\\n|$|<)/gi',
        `<div style="${cogRowStyle}"><span style="flex:1;min-width:0;overflow-wrap:anywhere;">$1</span>${cogSlot('$2')}</div>`),
    // A standing or a reputation: a pill with its band and a bar with a mark, green when good, rose when poor.
    ...[['good', '#a6e3a1'], ['even', '#a6adc8'], ['poor', '#f38ba8']].map(([mood, accent]) => display(`Worldkit - Cognition Standing ${mood[0].toUpperCase()}${mood.slice(1)}`, COG_STAND_FIND(mood),
        `<div style="${cogRowStyle}"><span style="flex:1;min-width:0;overflow-wrap:anywhere;"><b style="color:#cdd6f4;">$1</b> <span style="display:inline-block;color:${accent};border:1px solid ${accent};border-radius:999px;padding:0 8px;margin-left:3px;font-size:0.82em;font-weight:bold;">$3</span><span style="display:block;position:relative;height:5px;margin:7px 6px 6px;border-radius:999px;background:linear-gradient(90deg,#f38ba8,#45475a 50%,#a6e3a1);"><span style="position:absolute;top:-3px;left:$4%;width:11px;height:11px;margin-left:-6px;box-sizing:border-box;border-radius:999px;background:${accent};border:2px solid #181825;"></span></span>$5</span>${cogSlot('$6')}</div>`)),
];

// The context saver that takes old Cognition blocks out of prompts: the same script the extension adds by itself.
const { id: saverId, scriptName: saverName, findRegex: saverFind, ...saverRest } = TRACKER_SAVER_SCRIPTS.find(s => s.scriptName === 'Worldkit - Cognition Context Saver');
fs.writeFileSync(path.join(regexDir, 'cognition/Worldkit-Cognition-Context-Saver.json'), `${JSON.stringify({ id: saverId, scriptName: saverName, findRegex: saverFind, ...saverRest }, null, 2)}\n`);

const files = {
    'vitals/Worldkit-Vitals-Frame.json': vitalsFrame,
};
for (const s of cognition) files[`cognition/${s.scriptName.replace(/^Worldkit - /, 'Worldkit-').replace(/[^A-Za-z0-9-]+/g, '-')}.json`] = s;
for (const s of states) files[`internal-states/${s.scriptName.replace(/^Worldkit - /, 'Worldkit-').replace(/[^A-Za-z0-9-]+/g, '-')}.json`] = s;
// the notebook menu moved into the purple group, so its old file goes
const stale = ['internal-states/Worldkit-Internal-States-Menu-Notebook-World-Sim-and-Physics.json'];
for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(regexDir, rel)), { recursive: true });
    fs.writeFileSync(path.join(regexDir, rel), `${JSON.stringify(data, null, 2)}\n`);
}
// the notebook menu file keeps its name, now holding the orange group
for (const rel of stale) if (!files[rel]) fs.rmSync(path.join(regexDir, rel), { force: true });

// the order each tracker's display scripts run in
const order = {
    vitals: ['vitals/Worldkit-Vitals-Frame.json', 'vitals/Worldkit-Vitals-Bars.json'],
    inventory: ['inventory/Worldkit-Inventory-Frame.json', 'inventory/Worldkit-Inventory-Person.json', 'inventory/Worldkit-Inventory-Item.json'],
    states: Object.keys(files).filter(f => f.startsWith('internal-states/') && !f.includes('Context-Saver')),
    cognition: Object.keys(files).filter(f => f.startsWith('cognition/')),
};
const out = {};
for (const [tracker, list] of Object.entries(order)) {
    out[tracker] = list.map(rel => {
        const s = read(rel);
        if (!s.markdownOnly) throw new Error(`${rel} is not a display script`);
        return { name: s.scriptName, find: s.findRegex, replace: s.replaceString };
    });
}
const header = `// Generated by tools/build-default-regexes.mjs from regex/<tracker>/*.json. Do not edit by hand.
// The default look: display scripts per tracker, in the order they run. Applied by the extension itself (see tracker-themes.js),
// so nothing has to be imported into SillyTavern's Regex menu.
`;
fs.writeFileSync(path.join(root, 'src', 'default-regexes.js'), `${header}export const DEFAULT_REGEXES = Object.freeze(${JSON.stringify(out, null, 4)});\n`);
console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.length} scripts`).join('\n'));
