/**
 * Tidies an Internal States block so every entry and every field sits on its own line (fork).
 *
 * The writer is asked for one entry per line, but HTML ignores line breaks and models often run
 * entries together, so NPC agendas, Chekhov bullets and internal thoughts can come out as one wall
 * of text. These rules put the breaks back:
 *
 *   - <b>Mira</b> | Agenda: buy bread | (Step 1/3) | Aware: x | Fibs: y | Circle: z
 *     becomes the name, then "• Agenda: buy bread (Step 1/3)", "• Aware: x" and so on, one per line;
 *   - <b>Active:</b> [BULLET: a] (...) [BULLET: b] (...)
 *     becomes one indented "• [BULLET: ...]" line per bullet;
 *   - <b>Mira</b> (Friction) — <b>Body/Mood:</b> ... — <b>Thought: </b> "..." — <b>Stance Lock:</b> ...
 *     becomes the name, then one indented line per field;
 *   - entries ("- <b>Name</b>", "- [R] note") that share a line are split onto their own lines.
 *
 * Every rule is a plain find/replace, so the same rules ship as SillyTavern regex scripts for the
 * inline mode (regex/internal-states/), and each is safe to run twice: a block that is already tidy
 * comes back unchanged. Only what is drawn and what is sent to the models is tidied; the stored
 * block is left as the writer wrote it.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const SUB = '<br>&nbsp;&nbsp;• ';
/** Text right before a position that already starts a line, so no break is added there. */
const LINE_START = String.raw`<br\s*\/?>|<\/summary>|<details\b[^>]*>|<div\b[^>]*>|<\/div>|<\/?p>|<\/?li>|<ul>|<\/ul>`;

/**
 * The rules, in the order they run. find is written the way SillyTavern's regex scripts store it
 * ("/pattern/flags"), so these strings go into the regex files unchanged.
 */
export const STATES_TIDY_RULES = Object.freeze([
    {
        // Internal thoughts: each field after the name on its own indented line.
        name: 'Worldkit - Internal States Tidy Thoughts',
        find: String.raw`/(?<!(?:•|` + LINE_START + String.raw`)\s*)(?<=\S)[ \t]*(?:—|–|-{1,2}|\|)?[ \t]*\n?[ \t]*(?=<b>\s*(?:Body\s*\/\s*Mood|Thought|Stance\s*Lock)\s*:?\s*<\/b>)/gi`,
        replace: SUB,
    },
    {
        // Chekhov's Gun: one indented line per bullet.
        name: 'Worldkit - Internal States Tidy Chekhov Bullets',
        find: String.raw`/(?<!•\s*|` + LINE_START + String.raw`)(?<=\S)[ \t]*(?:[,;]|-(?=[ \t]*\[))?[ \t]*\n?[ \t]*(?=\[(?:BULLET|SEED)\b)/gi`,
        replace: SUB,
    },
    {
        // NPC agendas: the step count stays with the agenda it counts.
        name: 'Worldkit - Internal States Tidy Agenda Step',
        find: String.raw`/[ \t]*\|[ \t]*(\(\s*Step\b[^)]*\))/gi`,
        replace: ' $1',
    },
    {
        // NPC agendas: each field after the name on its own indented line.
        name: 'Worldkit - Internal States Tidy Agenda Fields',
        find: String.raw`/[ \t]*\|[ \t]*(?=(?:Agenda|Aware|Fibs|Circle|Goal|Plan)\s*:)/gi`,
        replace: SUB,
    },
    {
        // Sub-lines a writer put on their own text lines ("\n  • Aware: x"): a newline is not a break in HTML.
        name: 'Worldkit - Internal States Tidy Sub Lines',
        find: String.raw`/(?<=\S)(?<!` + LINE_START + String.raw`|&nbsp;)[ \t]*\n[ \t]*(?=•)/g`,
        replace: '<br>&nbsp;&nbsp;',
    },
    {
        // Entries that share a line: "... - <b>Next</b>" or "... - [R] note" starts a new line.
        name: 'Worldkit - Internal States Tidy Entry Lines',
        find: String.raw`/(?<=\S)(?<!` + LINE_START + String.raw`)([ \t]*\n?[ \t]*)(?=-[ \t]*(?:<b>|\[[RTD]\]))/g`,
        replace: '<br>$1',
    },
]);

/** "/pattern/flags" to a RegExp, the way SillyTavern reads a script's find. */
export function regexFromString(text) {
    const m = /^\/([\s\S]*)\/([a-z]*)$/.exec(String(text ?? ''));
    return m ? new RegExp(m[1], m[2]) : new RegExp(String(text ?? ''), 'g');
}

const COMPILED = STATES_TIDY_RULES.map(r => ({ re: regexFromString(r.find), replace: r.replace }));

/** The block with every entry and field on its own line. Safe on anything, and on a block already tidy. */
export function tidyStatesHtml(html) {
    let out = String(html ?? '');
    for (const { re, replace } of COMPILED) {
        re.lastIndex = 0;
        out = out.replace(re, replace);
    }
    return out;
}
