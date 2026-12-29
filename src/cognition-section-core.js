/**
 * The Cognition tracker as a plain block, like the other trackers': a <details> with one line per group and one per row.
 * The looks (tracker-themes.js, and regex/cognition/ for the default look) restyle these lines, so a look can be changed on
 * blocks already drawn, and the same block can be dressed by a person's own regexes.
 *
 *   <details><summary>COGNITION</summary>
 *   - COGGROUP: Settled this turn | KIND: closed | COUNT: 1
 *   - COGROW: Ichigo | called Orihime on speaker | REF: 0
 *   - COGNOTE: A line with no one in front | REF: 1
 *   - COGSTAND: Byleth with Blue Lions | MOOD: good | BAND: Liked | AT: 65 | Up a lot: pulled Dimitri out of the fire | REF: 2
 *   - COGACT: Ichigo called Orihime from the clinic | COUNT: 2 | REF: 3
 *   </details>
 *
 * COGACT is something that happened, as the heading of what came of it: the entry itself, so it has a REF and its own buttons.
 * COGSTAND is a standing or a reputation. MOOD (good, even or poor) picks the colour, and AT is the mark's place on the bar, 0 to
 * 100 with neutral in the middle: a regex cannot do sums, so the place is worked out here.
 *
 * REF is the row's place in the list handed in, so the drawn row can get its undo button back.
 */

export const COGNITION_SUMMARY = 'COGNITION';
/** The kinds a group line can carry. Looks colour closed and loop on their own, and the rest alike. */
export const COGNITION_GROUP_KINDS = Object.freeze(['death', 'closed', 'loop', 'memory', 'event', 'knowledge', 'views', 'moment', 'story', 'standing', 'reputation', 'now']);

const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** One line of text: no newlines, and no bar, which splits the fields. */
const field = (s) => escapeHtml(String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').trim());

const MOODS = Object.freeze({ close: 'good', warm: 'good', neutral: 'even', cold: 'poor', hostile: 'poor' });
/** What a COGSTAND line says of a score: { mood, band, at }. `band` is a standing's or a reputation's ({ id, label }). */
export const standMark = (score, band) => ({ mood: MOODS[band?.id] || 'even', band: band?.label || 'Neutral', at: Math.max(0, Math.min(100, Math.round((Number(score) + 100) / 2) || 0)) });

/**
 * @param {{ title: string, kind: string, count?: number, head?: { text: string }, rows: { who?: string, text: string, stand?: { mood: string, band: string, at: number } }[] }[]} groups
 * @returns {{ html: string, rows: object[] }} html is '' when there is nothing to show; rows are the rows kept, by REF.
 */
export function cognitionBlockHtml(groups) {
    const lines = [];
    const kept = [];
    for (const g of groups || []) {
        const rows = (g.rows || []).filter(r => field(r.text));
        if (g.head && field(g.head.text)) lines.push(`- COGACT: ${field(g.head.text)} | COUNT: ${rows.length} | REF: ${kept.push(g.head) - 1}`);
        else if (!rows.length) continue;
        const kind = COGNITION_GROUP_KINDS.includes(g.kind) ? g.kind : 'event';
        if (!g.head) lines.push(`- COGGROUP: ${field(g.title) || 'Kept'} | KIND: ${kind} | COUNT: ${g.count ?? rows.length}`);
        for (const r of rows) {
            const who = field(r.who);
            const ref = kept.push(r) - 1;
            if (who && r.stand) lines.push(`- COGSTAND: ${who} | MOOD: ${r.stand.mood} | BAND: ${field(r.stand.band)} | AT: ${r.stand.at} | ${field(r.text)} | REF: ${ref}`);
            else lines.push(who ? `- COGROW: ${who} | ${field(r.text)} | REF: ${ref}` : `- COGNOTE: ${field(r.text)} | REF: ${ref}`);
        }
    }
    if (!lines.length) return { html: '', rows: [] };
    return { html: `<details><summary>${COGNITION_SUMMARY}</summary>\n${lines.join('\n')}\n</details>`, rows: kept };
}
