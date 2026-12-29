/**
 * Looks for the tracker blocks: Cozy Parchment and Persona HUD.
 *
 * Pure, so node can test it and a script can write the same regexes out as SillyTavern regex
 * files (tools/export-theme-regexes.mjs). One definition feeds both: the extension applies these
 * itself when a theme is chosen in a tracker's menu, and the exported files give the identical
 * look to anyone who prefers to import regexes.
 *
 * The visual style comes from the owner's two HTML mock-ups; the structure of each block is
 * ours (a vitals line is Health / Hunger / Mood / Energy, an inventory line is one item), so only
 * colours, fonts, borders and bars were taken.
 *
 * A block is a <details> whose <summary> names it. One regex restyles the opening tag and
 * summary (so the details itself becomes the card), and the line regexes turn each line into a
 * row. Lines that match nothing are left alone, so a block that does not fit still reads.
 */

import { DEFAULT_REGEXES } from './default-regexes.js';
import { STATES_TIDY_RULES } from './internal-states-format.js';

export const THEME_PLAIN = 'plain';
export const THEME_PARCHMENT = 'parchment';
export const THEME_PERSONA = 'persona';
export const THEME_TACTICAL = 'tactical';
export const THEME_CUSTOM = 'custom';
export const TRACKER_THEMES = Object.freeze({
    [THEME_PLAIN]: 'Default - Freaky Frankenstein',
    [THEME_PARCHMENT]: 'Cozy Parchment',
    [THEME_PERSONA]: 'Persona HUD',
    [THEME_TACTICAL]: 'Tactical Glass Telemetry',
    [THEME_CUSTOM]: 'Custom (my own regexes)',
});
/** The trackers that have a look. `states` is the Internal States template, the rest are regex-dressed. */
export const THEMED_TRACKERS = Object.freeze(['states', 'vitals', 'inventory', 'cognition']);

export const THEME_FONTS_URL = 'https://fonts.googleapis.com/css2?family=Anton&family=Crimson+Pro:ital,wght@0,500;0,700;1,500&family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700&display=swap';

/* ------------------------------------------------------------------------ palettes */

const PA = { // parchment
    paper: '#f4ebd8', row: '#ece0c8', ink: '#2c1d11', edge: '#7a5c3c', track: '#d8c6a5', soft: '#694e32',
    red: '#8c2d19', green: '#2f5d3a', gold: '#7a5000', plum: '#6b3f7a', serif: "'Crimson Pro','Georgia',serif", mono: "'JetBrains Mono',monospace",
};
const PE = { // persona
    ink: '#0d0d10', row: '#17171c', edge: '#3f3f46', track: '#52525b', red: '#e60012', hot: '#ff4d5e', yellow: '#ffea00', white: '#ffffff',
    rose: '#fb7185', sky: '#38bdf8', violet: '#a855f7', mute: '#a1a1aa', sans: "'Inter',sans-serif", head: "'Anton',sans-serif",
};

const TG = { // tactical glass
    from: '#0f172a', to: '#1e293b', edge: '#334155', text: '#f8fafc', mute: '#94a3b8', dim: '#94a3b8',
    rose: '#fb7185', sky: '#38bdf8', green: '#10b981', amber: '#f59e0b', mono: "'JetBrains Mono',monospace", sans: "'Inter',sans-serif",
};
const hexRgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(',');

const skew = (inner, style) => `<span style="${style}transform:skewX(-8deg);display:inline-block;"><span style="display:inline-block;transform:skewX(8deg);">${inner}</span></span>`;

/* -------------------------------------------------------------------------- parts */

/**
 * What every card starts with. A chat theme's text shadow would smear its small letters; a theme that lets words break anywhere would
 * split names and numbers in a narrow row; and `em` is the colour of names in bold (style.css), so they are readable on this card
 * whatever colour the chat theme gives them.
 */
export const cardBase = (em) => `text-shadow:none;overflow-wrap:break-word;word-break:normal;--snpc-em:${em};`;

/** Small print never gets smaller than can be read on a phone, however many sizes are nested in each other. */
export const readable = (replace) => replace.replace(/font-size:\s*(0?\.\d+)em/g, (all, n) => (Number(n) < 1 ? `font-size:max(11px,${n}em)` : all));

/** The card: the <details> itself. `accent` colours the title. */
function card(theme, accent) {
    if (theme === THEME_PARCHMENT) {
        return {
            open: `<details open style="${cardBase(PA.red)}font-family:${PA.serif};background:${PA.paper};color:${PA.ink};border:2px solid ${PA.edge};border-radius:10px;padding:12px;margin:8px 0;max-width:440px;box-shadow:0 8px 20px rgba(0,0,0,.45),inset 0 0 28px rgba(122,92,60,.22);">`,
            summary: (t) => `<summary style="cursor:pointer;font-weight:700;font-size:1.05em;color:${accent};border-bottom:2px double ${PA.edge};padding-bottom:4px;margin-bottom:8px;">${t}</summary>`,
        };
    }
    if (theme === THEME_TACTICAL) {
        return {
            open: `<details open style="${cardBase(TG.sky)}font-family:${TG.sans};background:linear-gradient(165deg,${TG.from} 0%,${TG.to} 100%);color:${TG.text};border:1px solid ${TG.edge};border-radius:12px;padding:12px;margin:8px 0;max-width:440px;box-shadow:0 10px 25px rgba(0,0,0,.45);">`,
            summary: (t) => `<summary style="cursor:pointer;font-weight:700;font-size:.92em;letter-spacing:.06em;color:${accent};border-bottom:1px solid ${TG.edge};padding-bottom:5px;margin-bottom:8px;">${t}</summary>`,
        };
    }
    return {
        open: `<details open style="${cardBase(PE.yellow)}font-family:${PE.sans};background:${PE.ink};color:${PE.white};border:3px solid ${PE.red};padding:12px;margin:8px 0;max-width:440px;box-shadow:5px 5px 0 ${PE.red};">`,
        summary: (t) => `<summary style="cursor:pointer;font-family:${PE.head};font-size:1.1em;letter-spacing:1px;background:${accent.bg};color:${accent.fg};padding:3px 12px;transform:skewX(-8deg);list-style:none;margin-bottom:8px;border-left:6px solid ${accent.edge};"><span style="display:inline-block;transform:skewX(8deg);">${t}</span></summary>`,
    };
}

function headerRegex(word) {
    return `/<details>\\s{0,8}<summary>([^<]{0,20}${word}[^<]{0,40})<\\/summary>/gi`;
}

/** A labelled bar. `label` and `value` may hold $n references. */
function bar(theme, { label, value, color, width, thin = false }) {
    if (theme === THEME_PARCHMENT) {
        return `<div style="margin-bottom:5px;"><div style="display:flex;justify-content:space-between;font-family:${PA.mono};font-size:.74em;font-weight:700;color:${color};margin-bottom:2px;"><span>${label}</span><span>${value}</span></div><div style="background:${PA.track};height:${thin ? 5 : 6}px;border-radius:3px;border:1px solid ${PA.edge};overflow:hidden;"><div style="background:${color};width:min(${width}%,100%);height:100%;"></div></div></div>`;
    }
    if (theme === THEME_TACTICAL) {
        return `<div style="margin-bottom:5px;"><div style="display:flex;justify-content:space-between;font-family:${TG.mono};font-size:.71em;color:${color};margin-bottom:2px;"><span>${label}</span><strong>${value}</strong></div><div style="background:${TG.from};height:5px;border-radius:999px;overflow:hidden;"><div style="background:${color};width:min(${width}%,100%);height:100%;border-radius:999px;"></div></div></div>`;
    }
    return `<div style="margin-bottom:6px;"><div style="display:flex;justify-content:space-between;font-size:.72em;font-weight:900;color:${PE.white};margin-bottom:2px;"><span style="color:${color};">${label}</span><span>${value}</span></div><div style="background:${PE.ink};height:${thin ? 5 : 7}px;border:1px solid ${PE.track};transform:skewX(-8deg);overflow:hidden;"><div style="background:${color};width:min(${width}%,100%);height:100%;"></div></div></div>`;
}

const rowBox = (theme, edge, body) => (theme === THEME_TACTICAL
    ? `<div style="background:rgba(30,41,59,.65);border:1px solid rgba(${hexRgb(edge)},.24);border-left:3px solid ${edge};border-radius:8px;padding:7px 10px;margin-bottom:7px;font-family:${TG.sans};color:${TG.text};">${body}</div>`
    : theme === THEME_PARCHMENT
    ? `<div style="background:${PA.row};border:1px solid ${PA.edge};border-left:4px solid ${edge};border-radius:6px;padding:7px 10px;margin-bottom:7px;font-family:${PA.serif};color:${PA.ink};">${body}</div>`
    : `<div style="background:${PE.row};border:1px solid ${PE.edge};border-left:5px solid ${edge};padding:7px 10px;margin-bottom:7px;font-family:${PE.sans};color:${PE.white};">${body}</div>`);

const nameTag = (theme, text) => (theme === THEME_TACTICAL
    ? `<span style="font-weight:700;font-size:.9em;color:${TG.text};">${text}</span>`
    : theme === THEME_PARCHMENT
    ? `<span style="font-weight:700;font-size:1.02em;color:${PA.ink};">${text}</span>`
    : skew(text, `font-family:${PE.head};font-size:1.02em;letter-spacing:.8px;background:${PE.white};color:${PE.ink};padding:0 9px;`));

const pill = (theme, text, color) => (theme === THEME_TACTICAL
    ? `<span style="font-family:${TG.mono};font-size:.69em;color:${color || '#fda4af'};background:rgba(${hexRgb(color || TG.rose)},.12);border:1px solid rgba(${hexRgb(color || TG.rose)},.3);padding:1px 7px;border-radius:999px;">${text}</span>`
    : theme === THEME_PARCHMENT
    ? `<span style="font-style:italic;font-size:.78em;color:${PA.soft};background:${PA.paper};border:1px solid #bfa47c;padding:1px 7px;border-radius:999px;">${text}</span>`
    : `<span style="background:#27272a;border:1px solid ${PE.track};color:${color || PE.yellow};font-size:.7em;font-weight:800;padding:1px 7px;text-transform:uppercase;letter-spacing:.4px;">${text}</span>`);

const topLine = (left, right) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">${left}${right}</div>`;

/* ---------------------------------------------------------------------- the lines */

const NAME = '(?:<b[^>]{0,120}>)?\\s{0,8}([^<|\\u2192\\n]{1,80}?)\\s{0,8}(?:<\\/b>)?';
const sp = '\\s{0,8}';

const VITALS_FIND = '/-?[ \\t]{0,8}(?:<b[^>]{0,120}>)?\\s{0,8}([^<|\\n]{1,80}?)\\s{0,8}(?:<\\/b>)?\\s{0,8}\\|\\s{0,8}HEALTH:\\s{0,8}(\\d{1,3}|--)\\s{0,8}\\|\\s{0,8}HUNGER:\\s{0,8}(\\d{1,3}|--)\\s{0,8}\\|\\s{0,8}MOOD:\\s{0,8}([^|\\n<]{1,40}?)\\s{0,8}\\|\\s{0,8}MOODLEVEL:\\s{0,8}(\\d{1,3})\\s{0,8}\\|\\s{0,8}ENERGY:\\s{0,8}(\\d{1,3}|--)(?:\\s{0,8}\\|\\s{0,8}NOTE:\\s{0,8}([^\\n<]{0,160}?))?\\s{0,8}(?=\\n|$|<)/gi';

/** Somebody with no note gets no empty bubble. */
const NO_NOTE_FIND = '/<span data-snpc-note="1"[^>]{0,400}><\\/span>/g';

function vitalsRow(theme) {
    const P = theme === THEME_PARCHMENT;
    const T = theme === THEME_TACTICAL;
    const head = topLine(nameTag(theme, '$1'), pill(theme, '$7').replace('<span ', '<span data-snpc-note="1" '));
    const grid = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;">`
        + bar(theme, { label: 'HEALTH', value: '$2', color: P ? PA.red : T ? TG.rose : PE.hot, width: '$2' })
        + bar(theme, { label: 'ENERGY', value: '$6', color: P ? PA.green : T ? TG.sky : PE.yellow, width: '$6' })
        + bar(theme, { label: 'HUNGER', value: '$3', color: P ? PA.gold : T ? TG.amber : PE.sky, width: '$3' })
        + bar(theme, { label: 'MOOD $4', value: '$5', color: P ? PA.plum : T ? '#c084fc' : PE.violet, width: '$5' })
        + '</div>';
    return rowBox(theme, P ? PA.red : T ? TG.rose : PE.red, head + grid);
}

// Inventory: one header line per person, then one line per item underneath it.
const INV_HEAD_FIND = '/-?[ \\t]{0,8}(?:<b[^>]{0,120}>)?\\s{0,8}([^<|\\n]{1,80}?)\\s{0,8}(?:<\\/b>)?\\s{0,8}\\|\\s{0,8}MONEY:\\s{0,8}(\\d{1,9}|--)\\s{0,8}\\|\\s{0,8}UNIT:\\s{0,8}([^|\\n<]{0,30}?)\\s{0,8}\\|\\s{0,8}ITEMS:\\s{0,8}(\\d{1,4})(?:\\s{0,8}\\|\\s{0,8}NOTE:\\s{0,8}([^\\n<]{0,160}?))?\\s{0,8}(?=\\n|$|<)/gi';
const INV_ITEM_FIND = '/-?[ \\t]{0,8}ITEM:\\s{0,8}([^|\\n<]{1,80}?)\\s{0,8}\\|\\s{0,8}QTY:\\s{0,8}(\\d{1,6})\\s{0,8}\\|\\s{0,8}KIND:\\s{0,8}([^|\\n<]{0,40}?)\\s{0,8}\\|\\s{0,8}NOTE:\\s{0,8}([^\\n<]{0,160}?)\\s{0,8}(?=\\n|$|<)/gi';

function invHead(theme) {
    const P = theme === THEME_PARCHMENT;
    if (theme === THEME_TACTICAL) {
        return `<div style="background:rgba(30,41,59,.65);border:1px solid rgba(56,189,248,.22);border-left:3px solid ${TG.sky};border-radius:8px 8px 0 0;padding:7px 10px;margin-top:7px;font-family:${TG.sans};color:${TG.text};display:flex;justify-content:space-between;align-items:center;gap:6px;"><span style="font-weight:700;font-size:.9em;">$1 <span style="font-size:.78em;font-weight:400;color:${TG.dim};">$5</span></span><span style="font-family:${TG.mono};font-size:.72em;display:flex;gap:8px;"><span style="color:${TG.mute};">ITEMS <strong style="color:#e2e8f0;">$4</strong></span><span style="color:${TG.amber};font-weight:700;">$2 <span style="text-transform:uppercase;">$3</span></span></span></div>`;
    }
    if (P) {
        return `<div style="background:${PA.row};border:1px solid ${PA.edge};border-left:4px solid ${PA.gold};border-radius:6px 6px 0 0;padding:7px 10px;margin-top:7px;font-family:${PA.serif};color:${PA.ink};display:flex;justify-content:space-between;align-items:center;gap:6px;border-bottom:1px solid ${PA.edge};"><span style="font-weight:700;">$1 <span style="font-style:italic;font-size:.78em;color:${PA.soft};">$5</span></span><span style="font-family:${PA.mono};font-size:.74em;color:#5c4328;">ITEMS <strong>$4</strong> &bull; <span style="color:${PA.gold};font-weight:700;">$2 <span style="text-transform:uppercase;">$3</span></span></span></div>`;
    }
    return `<div style="background:${PE.row};border:1px solid ${PE.edge};border-left:5px solid ${PE.white};padding:7px 10px;margin-top:7px;font-family:${PE.sans};color:${PE.white};display:flex;justify-content:space-between;align-items:center;gap:6px;"><span style="font-family:${PE.head};letter-spacing:.8px;">$1 <span style="font-family:${PE.sans};font-size:.7em;color:${PE.mute};">$5</span></span><span style="display:flex;gap:6px;font-size:.7em;font-weight:900;">${skew('ITEMS $4', `background:#27272a;color:${PE.white};padding:1px 7px;`)}${skew('<span style="text-transform:uppercase;">$2 $3</span>', `background:${PE.yellow};color:${PE.ink};padding:1px 7px;`)}</span></div>`;
}

function invItem(theme) {
    if (theme === THEME_TACTICAL) {
        return `<div style="background:rgba(15,23,42,.75);border:1px solid rgba(56,189,248,.14);border-top:none;border-radius:0 0 5px 5px;padding:3px 8px;display:flex;justify-content:space-between;align-items:center;gap:6px;font-family:${TG.sans};font-size:.76em;color:${TG.text};"><span style="display:flex;align-items:center;gap:5px;"><span style="font-weight:600;">$1</span><span style="font-family:${TG.mono};color:${TG.sky};font-size:.9em;">&times;$2</span><span style="font-family:${TG.mono};font-size:.78em;color:${TG.mute};background:${TG.to};padding:0 5px;border-radius:4px;">$3</span></span><span style="color:${TG.mute};font-size:.85em;font-style:italic;text-align:right;">$4</span></div>`;
    }
    if (theme === THEME_PARCHMENT) {
        return `<div style="background:${PA.row};border:1px solid ${PA.edge};border-top:none;border-left:4px solid ${PA.gold};padding:3px 10px;display:flex;justify-content:space-between;align-items:baseline;gap:6px;font-family:${PA.serif};font-size:.84em;color:${PA.ink};"><span><strong>$1</strong> <span style="font-family:${PA.mono};font-size:.85em;color:${PA.edge};">&times;$2</span> <span style="font-size:.82em;color:${PA.red};font-weight:700;">[$3]</span></span><span style="font-style:italic;font-size:.82em;color:${PA.soft};text-align:right;">$4</span></div>`;
    }
    return `<div style="background:${PE.ink};border:1px solid ${PE.edge};border-top:none;border-left:5px solid ${PE.edge};padding:3px 8px;display:flex;justify-content:space-between;align-items:center;gap:6px;font-family:${PE.sans};font-size:.78em;color:${PE.white};"><span><strong>$1</strong> <span style="color:${PE.yellow};font-weight:800;font-size:.9em;">x$2</span> <span style="background:${PE.red};color:${PE.white};font-size:.74em;font-weight:800;padding:0 5px;margin-left:3px;text-transform:uppercase;">$3</span></span><span style="color:${PE.mute};font-style:italic;font-size:.85em;text-align:right;">$4</span></div>`;
}

// Cognition: a line per group (what closed, what opened, what was remembered...), then a line per row underneath it.
// The row's REF goes into an empty slot the extension fills with that row's undo button.
const COG_OTHER = 'memory|event|knowledge|views|moment|story';
export const COG_GROUP_FIND = (kinds) => `/-?[ \\t]{0,8}COGGROUP:\\s{0,8}([^|\\n<]{1,60}?)\\s{0,8}\\|\\s{0,8}KIND:\\s{0,8}(${kinds})\\s{0,8}\\|\\s{0,8}COUNT:\\s{0,8}(\\d{1,4})\\s{0,8}(?=\\n|$|<)/gi`;
export const COG_ROW_FIND = '/-?[ \\t]{0,8}COGROW:\\s{0,8}([^|\\n<]{1,120}?)\\s{0,8}\\|\\s{0,8}([^\\n<]{1,800}?)\\s{0,8}\\|\\s{0,8}REF:\\s{0,8}(\\d{1,4})\\s{0,8}(?=\\n|$|<)/gi';
export const COG_NOTE_FIND = '/-?[ \\t]{0,8}COGNOTE:\\s{0,8}([^\\n<]{1,800}?)\\s{0,8}\\|\\s{0,8}REF:\\s{0,8}(\\d{1,4})\\s{0,8}(?=\\n|$|<)/gi';
/** Something that happened, as the heading of what came of it: its words, how many came of it, and its own buttons. */
export const COG_ACT_FIND = '/-?[ \\t]{0,8}COGACT:\\s{0,8}([^\\n<]{1,800}?)\\s{0,8}\\|\\s{0,8}COUNT:\\s{0,8}(\\d{1,4})\\s{0,8}\\|\\s{0,8}REF:\\s{0,8}(\\d{1,4})\\s{0,8}(?=\\n|$|<)/gi';
/** A standing or a reputation: who, its colour (MOOD), its band, its place on the bar and what happened. */
export const COG_STAND_FIND = (mood) => `/-?[ \\t]{0,8}COGSTAND:\\s{0,8}([^|\\n<]{1,200}?)\\s{0,8}\\|\\s{0,8}MOOD:\\s{0,8}(${mood})\\s{0,8}\\|\\s{0,8}BAND:\\s{0,8}([^|\\n<]{1,30}?)\\s{0,8}\\|\\s{0,8}AT:\\s{0,8}(\\d{1,3})\\s{0,8}\\|\\s{0,8}([^\\n<]{1,800}?)\\s{0,8}\\|\\s{0,8}REF:\\s{0,8}(\\d{1,4})\\s{0,8}(?=\\n|$|<)/gi`;
const COG_STANDS = 'standing|reputation|now';
export const cogUndoSlot = (ref) => `<span class="snpc-cog-undo" data-cog-ref="${ref}"></span>`;

const cogColors = {
    [THEME_PARCHMENT]: { closed: PA.green, loop: PA.gold, other: PA.plum, stands: PA.red, good: PA.green, even: PA.soft, poor: PA.red },
    [THEME_TACTICAL]: { closed: TG.green, loop: TG.amber, other: TG.sky, stands: '#c084fc', good: TG.green, even: TG.mute, poor: TG.rose },
    [THEME_PERSONA]: { closed: '#4ade80', loop: PE.yellow, other: PE.sky, stands: PE.violet, good: '#4ade80', even: PE.mute, poor: PE.rose },
};

function cogGroup(theme, color) {
    if (theme === THEME_TACTICAL) {
        return `<div style="display:flex;align-items:center;gap:6px;margin:8px 0 4px;font-family:${TG.mono};font-size:.72em;letter-spacing:.08em;text-transform:uppercase;color:${color};"><span>$1</span><span style="background:rgba(${hexRgb(color)},.14);border:1px solid rgba(${hexRgb(color)},.35);border-radius:999px;padding:0 7px;">$3</span></div>`;
    }
    if (theme === THEME_PARCHMENT) {
        return `<div style="display:flex;align-items:baseline;gap:6px;margin:8px 0 4px;font-family:${PA.serif};font-weight:700;font-size:.95em;color:${color};border-bottom:1px dashed ${PA.edge};padding-bottom:2px;"><span>$1</span><span style="font-family:${PA.mono};font-size:.72em;color:${PA.soft};">($3)</span></div>`;
    }
    return `<div style="margin:8px 0 4px;">${skew('$1 <span style="opacity:.7;">$3</span>', `font-family:${PE.head};letter-spacing:.8px;font-size:.9em;background:${color};color:${PE.ink};padding:1px 10px;`)}</div>`;
}

/** The bar of a standing, poor on the left and good on the right, with a mark where it is. */
function cogBar(theme, c) {
    const line = theme === THEME_PARCHMENT ? PA.edge : theme === THEME_TACTICAL ? TG.edge : PE.white;
    const round = theme === THEME_PERSONA ? '0' : '999px';
    const base = theme === THEME_PARCHMENT ? PA.track : theme === THEME_TACTICAL ? TG.edge : PE.track;
    return `<span style="display:block;position:relative;height:5px;margin:7px 6px 6px;border-radius:${round};background:linear-gradient(90deg,${c.poor},${base} 50%,${c.good});"><span style="position:absolute;top:-3px;left:$4%;width:11px;height:11px;margin-left:-6px;box-sizing:border-box;border-radius:${round};background:COLOR;border:2px solid ${line};"></span></span>`;
}

/** kind: 'who' (COGROW), 'note' (COGNOTE), or a mood (COGSTAND). */
function cogRow(theme, kind) {
    const withWho = kind !== 'note';
    const mood = withWho && kind !== 'who' ? cogColors[theme][kind] : '';
    const pill = mood ? `<span style="display:inline-block;color:${mood};border:1px solid ${mood};border-radius:${theme === THEME_PERSONA ? '0' : '999px'};padding:0 7px;margin-left:3px;font-size:.85em;font-weight:700;">$3</span>${cogBar(theme, cogColors[theme]).replace('COLOR', mood)}` : '';
    const text = mood ? '$5' : withWho ? '$2' : '$1';
    const ref = mood ? '$6' : withWho ? '$3' : '$2';
    const T = theme === THEME_TACTICAL;
    const P = theme === THEME_PARCHMENT;
    const whoStyle = T ? `color:${TG.sky};font-weight:700;` : P ? `color:${PA.red};font-weight:700;` : `color:${PE.yellow};font-weight:800;`;
    const inner = `<span style="flex:1;min-width:0;overflow-wrap:anywhere;">${withWho ? `<span style="${whoStyle}">$1</span> ` : ''}${pill}${text}</span>${cogUndoSlot(ref)}`;
    if (T) return `<div style="display:flex;align-items:flex-start;gap:6px;background:rgba(30,41,59,.65);border:1px solid rgba(148,163,184,.18);border-radius:6px;padding:4px 8px;margin-bottom:4px;font-family:${TG.sans};font-size:.82em;line-height:1.4;color:${TG.text};">${inner}</div>`;
    if (P) return `<div style="display:flex;align-items:flex-start;gap:6px;background:${PA.row};border:1px solid ${PA.edge};border-left:3px solid ${PA.edge};border-radius:4px;padding:4px 8px;margin-bottom:4px;font-family:${PA.serif};font-size:.92em;line-height:1.4;color:${PA.ink};">${inner}</div>`;
    return `<div style="display:flex;align-items:flex-start;gap:6px;background:${PE.row};border:1px solid ${PE.edge};border-left:4px solid ${PE.white};padding:4px 8px;margin-bottom:4px;font-family:${PE.sans};font-size:.8em;line-height:1.45;color:${PE.white};">${inner}</div>`;
}

/** An activity's heading is a whole sentence, so it is set as one: no capitals, and room to wrap. */
function cogAct(theme, color) {
    const [font, size, back] = {
        [THEME_TACTICAL]: [TG.sans, '.85em', `rgba(${hexRgb(color)},.14)`],
        [THEME_PARCHMENT]: [PA.serif, '.95em', 'transparent'],
        [THEME_PERSONA]: [PE.sans, '.85em', PE.row],
    }[theme];
    return `<div style="display:flex;align-items:flex-start;gap:6px;margin:10px 0 4px;padding:4px 8px;font-family:${font};font-size:${size};font-weight:700;line-height:1.4;color:${color};background:${back};border-left:3px solid ${color};"><span style="flex:1;min-width:0;overflow-wrap:anywhere;">$1</span>${cogUndoSlot('$3')}</div>`;
}

function cognitionThemeRegexes(theme, label) {
    const colors = cogColors[theme];
    const c = card(theme, theme === THEME_PERSONA ? { bg: '#9333ea', fg: PE.white, edge: PE.yellow } : theme === THEME_TACTICAL ? '#c084fc' : PA.plum);
    return [
        { name: `Worldkit - Cognition ${label} Frame`, find: headerRegex('COGNITION'), replace: `${c.open}${c.summary('$1')}` },
        { name: `Worldkit - Cognition ${label} Deaths`, find: COG_GROUP_FIND('death'), replace: cogGroup(theme, colors.poor) },
        { name: `Worldkit - Cognition ${label} Closed`, find: COG_GROUP_FIND('closed'), replace: cogGroup(theme, colors.closed) },
        { name: `Worldkit - Cognition ${label} Opened`, find: COG_GROUP_FIND('loop'), replace: cogGroup(theme, colors.loop) },
        { name: `Worldkit - Cognition ${label} Groups`, find: COG_GROUP_FIND(COG_OTHER), replace: cogGroup(theme, colors.other) },
        { name: `Worldkit - Cognition ${label} Standings`, find: COG_GROUP_FIND(COG_STANDS), replace: cogGroup(theme, colors.stands) },
        { name: `Worldkit - Cognition ${label} Activity`, find: COG_ACT_FIND, replace: cogAct(theme, colors.other) },
        { name: `Worldkit - Cognition ${label} Row`, find: COG_ROW_FIND, replace: cogRow(theme, 'who') },
        { name: `Worldkit - Cognition ${label} Note`, find: COG_NOTE_FIND, replace: cogRow(theme, 'note') },
        ...['good', 'even', 'poor'].map(m => ({ name: `Worldkit - Cognition ${label} Standing ${m[0].toUpperCase()}${m.slice(1)}`, find: COG_STAND_FIND(m), replace: cogRow(theme, m) })),
    ];
}

/* --------------------------------------------------------------------- the registry */

const accents = {
    vitals: { [THEME_PARCHMENT]: PA.red, [THEME_TACTICAL]: TG.rose, [THEME_PERSONA]: { bg: PE.red, fg: PE.white, edge: PE.yellow } },
    inventory: { [THEME_PARCHMENT]: PA.gold, [THEME_TACTICAL]: TG.sky, [THEME_PERSONA]: { bg: PE.white, fg: PE.ink, edge: PE.red } },
};
const WORD = { vitals: 'VITALS', inventory: 'INVENTORY' };

/**
 * The regexes of one tracker in one theme, in the order they must run:
 * [{ name, find: '/pattern/flags', replace }]. Empty for the plain theme or an unknown one.
 */
export function themeRegexes(tracker, theme) {
    return themeScripts(tracker, theme).map(r => ({ ...r, replace: readable(r.replace) }));
}

function themeScripts(tracker, theme) {
    if (theme !== THEME_PARCHMENT && theme !== THEME_PERSONA && theme !== THEME_TACTICAL) return [];
    if (tracker === 'states') return statesThemeRegexes(theme);
    const label = { [THEME_PARCHMENT]: 'Parchment', [THEME_PERSONA]: 'Persona', [THEME_TACTICAL]: 'Tactical' }[theme];
    if (tracker === 'cognition') return cognitionThemeRegexes(theme, label);
    const c = card(theme, accents[tracker]?.[theme]);
    const nice = { vitals: 'Vitals', inventory: 'Inventory' }[tracker];
    if (!nice) return [];
    const frame = { name: `Worldkit - ${nice} ${label} Frame`, find: headerRegex(WORD[tracker]), replace: `${c.open}${c.summary('$1')}` };
    if (tracker === 'vitals') return [frame, { name: `Worldkit - ${nice} ${label}`, find: VITALS_FIND, replace: vitalsRow(theme) },
        { name: `Worldkit - ${nice} ${label} No Note`, find: NO_NOTE_FIND, replace: '' }];
    return [
        frame,
        { name: `Worldkit - ${nice} ${label} Person`, find: INV_HEAD_FIND, replace: invHead(theme) },
        { name: `Worldkit - ${nice} ${label} Item`, find: INV_ITEM_FIND, replace: invItem(theme) },
    ];
}

/** Turns '/pattern/flags' into a RegExp. */
export function toRegExp(find) {
    const cut = find.lastIndexOf('/');
    return new RegExp(find.slice(1, cut), find.slice(cut + 1));
}

/**
 * Dresses a tracker block in a theme. The plain theme returns the html untouched (the extension
 * hands that one to SillyTavern's own regexes).
 */
export function applyThemeRegexes(html, tracker, theme) {
    let out = String(html ?? '');
    for (const r of themeRegexes(tracker, theme)) {
        try { out = out.replace(toRegExp(r.find), r.replace); } catch { /* a bad pattern leaves the block as it was */ }
    }
    return out;
}

/**
 * The default look (Default - Freaky Frankenstein): the scripts in regex/<tracker>/, applied by the extension itself. Used when no
 * look is chosen and SillyTavern's own regexes left the block untouched, so a person who has imported a set of their own keeps
 * exactly that, and a person who has imported nothing still sees a styled block.
 *
 * @param {string} html
 * @param {'states'|'vitals'|'inventory'|'cognition'} tracker
 */
export function applyDefaultRegexes(html, tracker) {
    let out = String(html ?? '');
    for (const r of DEFAULT_REGEXES[tracker] || []) {
        try { out = out.replace(toRegExp(r.find), r.replace); } catch { /* a bad pattern leaves the block as it was */ }
    }
    return out;
}

/**
 * The Custom look: the person's own regex scripts, and nothing else. Worldkit runs only the scripts in SillyTavern's regex list
 * whose name starts with a prefix (default "Custom - "), whether or not they are switched on there. So a custom look can be kept
 * switched OFF in the Regex menu, where it cannot touch the Default look or any chat, and still be used here. Every script runs on
 * every tracker's block in list order; each regex only matches the block it was written for.
 */
export const CUSTOM_REGEX_PREFIX_DEFAULT = 'Custom - ';

/** The scripts a custom look runs: named with the prefix, a regex that is set, and meant for AI output (not prompt-only). */
export function customScripts(all, prefix = CUSTOM_REGEX_PREFIX_DEFAULT) {
    const want = String(prefix || CUSTOM_REGEX_PREFIX_DEFAULT).trim().toLowerCase();
    return (Array.isArray(all) ? all : []).filter(s => s && typeof s.findRegex === 'string' && s.findRegex
        && String(s.scriptName ?? '').trim().toLowerCase().startsWith(want)
        && !s.promptOnly
        && (!Array.isArray(s.placement) || !s.placement.length || s.placement.includes(2)));
}

/** Runs those scripts over a block, in order. `run(script, text)` is SillyTavern's runRegexScript, passed in so this stays testable. */
export function applyCustomScripts(html, scripts, run) {
    let out = String(html ?? '');
    for (const script of scripts) {
        try { out = run({ ...script, disabled: false }, out); } catch { /* a broken script leaves the block as it was */ }
    }
    return out;
}

/**
 * The default look as it is really used: SillyTavern's own regexes first (`stRegexes` runs them), then the built-in scripts on
 * whatever is left. The built-in frames and rows only match a block that is still plain (a bare <details><summary>, a raw line),
 * so anything a regex of yours already styled is left exactly as it is. It does not matter whether yours changed a little, a lot
 * or nothing: only the parts still plain get the built-in look.
 */
export function dressDefault(html, tracker, stRegexes) {
    return applyDefaultRegexes(stRegexes(html), tracker);
}

/**
 * A Custom look made before the Cognition tracker had standings, reputations, deaths and activities knows nothing of their lines, and would show them
 * raw. When a person's own scripts dress the rest of the Cognition block, the default look's draw what they left of these.
 */
export function dressNewLines(html, before, tracker) {
    if (tracker !== 'cognition' || html === before || !/COGSTAND:|COGACT:|KIND:\s{0,8}(?:standing|reputation|now|death)\b/i.test(html)) return html;
    let out = html;
    for (const r of DEFAULT_REGEXES.cognition) if (/ (?:Standing|Deaths|Activity)/.test(r.name)) out = out.replace(toRegExp(r.find), r.replace);
    return out;
}

/* ---------------------------------------------------------------- Internal States */

/**
 * Internal States looks, as regexes like every other tracker's. The writing model always writes the same plain block (see
 * INTERNAL_STATES_SYSTEM): it is never asked for inline-styled HTML, so a look costs it nothing and can be changed on blocks
 * already written. The block is a <details> per section; one script restyles the header, and one per colour group restyles
 * the section rows. A script that matches nothing leaves the block as it is.
 */
export const STATE_SECTION_GROUPS = Object.freeze({
    a: 'NPC AGENDAS|NPC LOCATIONS|FACTIONS|BONDS',
    b: "QUESTS|CHEKHOV'S GUN|CHEKHOV SEEDS|INTERNAL THOUGHTS|GM'S NOTEBOOK",
    c: 'WORLD SIM|PLOT MOMENTUM|DND TASK SIM|PHYSICS, ENGINE &(?:amp;)? WORLD',
    d: 'BODY SCALE',
});
const statesFrameFind = '/<details>\\s{0,100}<summary>([^<]{0,200}?INTERNAL STATES[^<]{0,200}?)<\\/summary>/g';
const statesSectionFind = (words) => `/<details>\\s{0,100}<summary>([^<]{0,200}?)(${words})([^<]{0,200}?)<\\/summary>((?:(?!<\\/details>)[\\s\\S])*)<\\/details>/g`;
/** Entries are lines starting "- <b>"; in HTML a newline is not a line break, so each entry gets one. */
export const STATES_ENTRY_BREAKS = Object.freeze({ find: '/([^>\\n])[ \\t]*\\n[ \\t]*(-[ \\t]*<b)/g', replace: '$1<br>$2' });

/* The card is open and its sections are folded, as in the default look: a long story's block is many phone screens tall. */
const statesLooks = {
    [THEME_PARCHMENT]: {
        frame: `<details open style="${cardBase(PA.red)}font-family:${PA.serif};background:#f5ebd6;color:#3b2818;border:2px solid #b89f7d;border-radius:10px;padding:18px;max-width:580px;margin:8px 0;box-shadow:0 8px 24px rgba(0,0,0,.45),inset 0 0 40px rgba(184,159,125,.35);"><summary style="cursor:pointer;font-weight:700;font-size:1.15em;color:#5c3a21;border-bottom:2px double #b89f7d;padding-bottom:5px;margin-bottom:12px;">$1</summary>`,
        section: () => `<details style="background:#ede0c4;border:1px solid #cbb38f;border-radius:8px;padding:8px 12px;margin:6px 0;font-family:${PA.serif};"><summary style="cursor:pointer;font-weight:700;color:#5c3a21;font-size:.98em;">$1$2$3</summary><div style="margin-top:8px;padding-top:8px;border-top:1px dashed #b89f7d;font-size:.9em;line-height:1.45;color:#3b2818;">$4</div></details>`,
    },
    [THEME_PERSONA]: {
        frame: `<details open style="${cardBase(PE.yellow)}font-family:${PE.sans};background:#09090b;color:#ffffff;border:3px solid #e11d48;padding:16px;max-width:580px;margin:8px 0;box-shadow:6px 6px 0 #e11d48;"><summary style="cursor:pointer;font-family:${PE.head};font-size:1.25em;letter-spacing:1px;color:#09090b;background:#ffffff;padding:4px 14px;transform:skewX(-8deg);list-style:none;margin-bottom:12px;border-left:6px solid #e11d48;">$1</summary>`,
        section: (accent) => `<details style="background:#18181b;border:1px solid #3f3f46;border-left:5px solid ${accent};padding:8px 12px;margin:6px 0;font-family:${PE.sans};"><summary style="cursor:pointer;font-family:${PE.head};letter-spacing:.8px;color:${accent};">$1$2$3</summary><div style="margin-top:8px;padding-top:8px;border-top:1px solid #27272a;font-size:.82em;line-height:1.5;color:#e4e4e7;">$4</div></details>`,
        accents: { a: '#ff4d6d', b: '#facc15', c: '#38bdf8', d: '#ffffff' },
    },
    [THEME_TACTICAL]: {
        frame: `<details open style="${cardBase(TG.sky)}font-family:${TG.sans};background:linear-gradient(165deg,${TG.from} 0%,${TG.to} 100%);color:${TG.text};border:1px solid ${TG.edge};border-radius:12px;padding:16px;max-width:580px;margin:8px 0;box-shadow:0 10px 25px rgba(0,0,0,.45);"><summary style="cursor:pointer;font-weight:700;font-size:1.05em;letter-spacing:.06em;color:#f43f5e;border-bottom:1px solid ${TG.edge};padding-bottom:5px;margin-bottom:10px;">$1</summary>`,
        section: (accent) => `<details style="background:rgba(30,41,59,.65);border:1px solid rgba(${hexRgb(accent)},.24);border-left:3px solid ${accent};border-radius:8px;padding:8px 12px;margin:6px 0;font-family:${TG.sans};"><summary style="cursor:pointer;font-weight:700;font-size:.92em;letter-spacing:.06em;color:${accent};">$1$2$3</summary><div style="margin-top:6px;padding-top:6px;border-top:1px solid ${TG.edge};font-size:.8em;line-height:1.5;color:#e2e8f0;">$4</div></details>`,
        accents: { a: TG.rose, b: '#c084fc', c: TG.sky, d: TG.green },
    },
};

/** The Internal States scripts of a look, in the order they run: [{ name, find, replace }]. */
function statesThemeRegexes(theme) {
    const look = statesLooks[theme];
    if (!look) return [];
    const label = { [THEME_PARCHMENT]: 'Parchment', [THEME_PERSONA]: 'Persona', [THEME_TACTICAL]: 'Tactical' }[theme];
    const out = [
        { name: `Worldkit - Internal States ${label} Entry Breaks`, find: STATES_ENTRY_BREAKS.find, replace: STATES_ENTRY_BREAKS.replace },
        { name: `Worldkit - Internal States ${label} Frame`, find: statesFrameFind, replace: look.frame },
    ];
    // Parchment is one colour, so one script covers every section; the others colour each group.
    if (!look.accents) out.push({ name: `Worldkit - Internal States ${label} Sections`, find: statesSectionFind(Object.values(STATE_SECTION_GROUPS).join('|')), replace: look.section() });
    else for (const [key, words] of Object.entries(STATE_SECTION_GROUPS)) out.push({ name: `Worldkit - Internal States ${label} Sections ${key.toUpperCase()}`, find: statesSectionFind(words), replace: look.section(look.accents[key]) });
    // Last, so a look's sections are drawn first: every agenda field, Chekhov bullet and thought field on its own line.
    for (const r of STATES_TIDY_RULES) out.push({ name: r.name.replace('Internal States', `Internal States ${label}`), find: r.find, replace: r.replace });
    return out;
}
