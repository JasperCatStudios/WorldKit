/**
 * Cutting a long text for a prompt without leaving half a line (fork).
 *
 * A memory block is a list of whole lines, and a line cut in the middle reads to a small model as a wrong fact ("Mira does not
 * trust"). So a text that is too long ends at its last whole line, and a block in square brackets keeps its closing bracket.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/**
 * `text` at no more than `max` characters, ended at a line. When the part that fits is mostly one long line, it ends at a sentence
 * or a word instead, so that a text without line breaks is not thrown away.
 */
export function cutAtLine(text, max) {
    const all = String(text ?? '');
    const most = Math.max(0, Math.floor(Number(max) || 0));
    if (all.length <= most) return all;
    const part = all.slice(0, most);
    // The line that ends exactly at the limit is whole.
    if (all[most] === '\n') return part.trimEnd();
    const line = part.lastIndexOf('\n');
    if (line >= most / 2) return part.slice(0, line).trimEnd();
    const stop = Math.max(part.lastIndexOf('. '), part.lastIndexOf('! '), part.lastIndexOf('? '));
    if (stop >= most / 2) return part.slice(0, stop + 1);
    const space = part.lastIndexOf(' ');
    return (space > 0 ? part.slice(0, space) : part).trimEnd();
}

/** The same for a block written as "[HEADING: ... ]": the closing bracket stays, inside `max`. */
export function cutBlock(text, max) {
    const all = String(text ?? '').trim();
    if (all.length <= max) return all;
    if (!(all.startsWith('[') && all.endsWith(']'))) return cutAtLine(all, max);
    // A heading in brackets of its own ("[HEADING]" and then lines) is closed already.
    const cut = cutAtLine(all.slice(0, -1).trimEnd(), Math.max(0, max - 2));
    const open = (cut.match(/\[/g) || []).length - (cut.match(/\]/g) || []).length;
    return open > 0 ? `${cut}\n]` : cut;
}
