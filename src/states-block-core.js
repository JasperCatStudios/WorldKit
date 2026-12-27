/**
 * Finds the Internal States block in what a model answered (fork), and puts its section tags right when it miscounted them.
 *
 * The block is one <details> with a <details> for each section in it. Models lose count: one </details> too few or too many, or the
 * whole closed before its last sections. Everything asked for is there all the same, so such a block is mended, not refused. A block
 * that was never finished is still refused: nothing says where it ends, and a half block must not replace the last whole one.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

export const GFX_START = '<!-- GFX_START -->';
export const GFX_END = '<!-- GFX_END -->';

const DETAILS_TAG = /<\/?details\b[^>]*>/gi;
const TITLED = /<details\b[^>]*>\s*<summary\b[^>]*>(?:(?!<\/summary>)[\s\S])*?INTERNAL STATES/i;
const isClose = (tag) => tag[1] === '/';

/** Whether the tags are in order: one root around everything, and as many closed as opened. */
function wellFormed(body) {
    const root = /^<(details|div)\b/i.exec(body)?.[1]?.toLowerCase();
    if (!root || !body.toLowerCase().endsWith(`</${root}>`)) return false;
    let depth = 0;
    for (const tag of body.matchAll(DETAILS_TAG)) {
        depth += isClose(tag[0]) ? -1 : 1;
        if (depth < 0 || (root === 'details' && depth === 0 && tag.index + tag[0].length !== body.length)) return false;
    }
    return depth === 0;
}

/** The same block with its <details> put in order: the first one around everything, each other one a section beside the last. */
function mended(body) {
    let out = ''; let at = 0; let depth = 0;
    for (const tag of body.matchAll(DETAILS_TAG)) {
        out += body.slice(at, tag.index);
        at = tag.index + tag[0].length;
        if (!isClose(tag[0])) {
            if (depth === 2) { out += '</details>\n'; depth = 1; }   // the section before was left open
            out += tag[0]; depth++;
        } else if (depth === 2) { out += tag[0]; depth = 1; }        // a close with only the root open is one too many, or too early
    }
    return `${(out + body.slice(at)).trimEnd()}\n${'</details>\n'.repeat(depth)}`.trimEnd();
}

/**
 * Pulls the block out of an answer that may carry thinking, prose or a code fence around it.
 * @param {string} raw
 * @returns {string} the block between its markers, '' when there is none or it was not finished
 */
export function extractBlock(raw) {
    const text = String(raw ?? '')
        .replace(/<(think|thinking|thought|reasoning)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/^[ \t]*```(?:html|xml|markdown)?[ \t]*$/gim, '')
        .trim();
    const wrapped = /<internal_states\b[^>]*>\s*([\s\S]*?)\s*<\/internal_states>/i.exec(text)?.[1];
    const start = text.search(TITLED);
    const end = text.toLowerCase().lastIndexOf('</details>');
    const written = wrapped ?? (start >= 0 && end > start ? text.slice(start, end + '</details>'.length) : '');
    // Markers that ended up inside the wrapper are not part of the block.
    let body = written.replace(/<!--\s*GFX_(?:START|END)\s*-->/gi, '').trim();
    if (!wellFormed(body)) {
        // Only what the model itself marked as finished, and only from the block's own title on.
        const from = body.search(TITLED);
        if (wrapped === undefined || from < 0) return '';
        body = mended(body.slice(from));
    }
    return `${GFX_START}\n<internal_states>\n${body}\n</internal_states>\n${GFX_END}`;
}

/** Whether an answer began a block and never came to its end. */
export function isCutOff(raw) {
    const text = String(raw ?? '');
    return /<internal_states\b|INTERNAL STATES/i.test(text) && !/<\/internal_states>/i.test(text);
}
