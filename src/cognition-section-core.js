/**
 * The Cognition tracker as a plain block, like the other trackers': a <details> with one line per group and one per row.
 * The looks (tracker-themes.js, and regex/cognition/ for the default look) restyle these lines, so a look can be changed on
 * blocks already drawn, and the same block can be dressed by a person's own regexes.
 *
 *   <details><summary>COGNITION</summary>
 *   - COGGROUP: Settled this turn | KIND: closed | COUNT: 1
 *   - COGROW: Ichigo | called Orihime on speaker | REF: 0
 *   - COGNOTE: A line with no one in front | REF: 1
 *   </details>
 *
 * REF is the row's place in the list handed in, so the drawn row can get its undo button back.
 */

export const COGNITION_SUMMARY = 'COGNITION';
/** The kinds a group line can carry. Looks colour closed and loop on their own, and the rest alike. */
export const COGNITION_GROUP_KINDS = Object.freeze(['closed', 'loop', 'memory', 'event', 'knowledge', 'views', 'moment', 'story']);

const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** One line of text: no newlines, and no bar, which splits the fields. */
const field = (s) => escapeHtml(String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').trim());

/**
 * @param {{ title: string, kind: string, rows: { who?: string, text: string }[] }[]} groups
 * @returns {{ html: string, rows: object[] }} html is '' when there is nothing to show; rows are the rows kept, by REF.
 */
export function cognitionBlockHtml(groups) {
    const lines = [];
    const kept = [];
    for (const g of groups || []) {
        const rows = (g.rows || []).filter(r => field(r.text));
        if (!rows.length) continue;
        const kind = COGNITION_GROUP_KINDS.includes(g.kind) ? g.kind : 'event';
        lines.push(`- COGGROUP: ${field(g.title) || 'Kept'} | KIND: ${kind} | COUNT: ${rows.length}`);
        for (const r of rows) {
            const who = field(r.who);
            const ref = kept.push(r) - 1;
            lines.push(who ? `- COGROW: ${who} | ${field(r.text)} | REF: ${ref}` : `- COGNOTE: ${field(r.text)} | REF: ${ref}`);
        }
    }
    if (!lines.length) return { html: '', rows: [] };
    return { html: `<details><summary>${COGNITION_SUMMARY}</summary>\n${lines.join('\n')}\n</details>`, rows: kept };
}
