/**
 * The tracker context savers, shipped with the extension so nothing has to be imported first. They are the same
 * scripts as regex/<tracker>/Worldkit-*-Context-Saver.json (and the Content Kit copies): same ids, names and patterns.
 * Each removes a tracker's block from messages older than minDepth, in the prompt only, never in the chat.
 */

const base = {
    replaceString: '',
    trimStrings: [],
    placement: [2],
    disabled: false,
    markdownOnly: false,
    promptOnly: true,
    runOnEdit: false,
    substituteRegex: 0,
    minDepth: 2,
    maxDepth: null,
};

/** A tracker block is a <details> whose summary names the tracker, optionally inside a code fence. */
const detailsBlock = (word) => `/(?:\`\`\`(?:html|xml|markdown)?\\s{0,8})?<details>\\s{0,8}<summary>[^<]{0,80}${word}[^<]{0,80}<\\/summary>[\\s\\S]{0,20000}?<\\/details>(?:\\s{0,8}\`\`\`)?/gi`;

/**
 * The Cognition block, and any of its lines left on their own: a copy whose <details> was lost (a line pasted into a reply, a block
 * cut off half way) would otherwise tell the story model who stands where, over and over.
 */
const COGNITION_FIND = detailsBlock('COGNITION').replace(/\/gi$/, '|^[ \\t]{0,8}(?:-[ \\t]{0,8})?COG(?:GROUP|ROW|NOTE|STAND):[^\\n]{0,1600}(?:\\n|$)/gim');

/** Patterns shipped before, by script id. A list that still has one is brought up to date; one the owner rewrote is not touched. */
const OLD_FINDS = Object.freeze({ 'd50c7a79-12b3-4491-a192-b74b4948fd90': [detailsBlock('COGNITION')] });

export const TRACKER_SAVER_SCRIPTS = Object.freeze([
    { ...base, id: '05b65ab4-d80f-46a3-a433-691f34f84030', scriptName: 'Worldkit - Internal States Context Saver', findRegex: '/<!-- GFX_START -->\\s*<internal_states>[\\s\\S]*?<!-- GFX_END -->/g' },
    { ...base, id: 'e5029501-9d13-456a-a9da-aec9b31594d8', scriptName: 'Worldkit - Vitals Context Saver', findRegex: detailsBlock('VITALS') },
    { ...base, id: 'b73860a6-376e-4e7f-a951-ea9ccce1b0b3', scriptName: 'Worldkit - Inventory Context Saver', findRegex: detailsBlock('INVENTORY') },
    { ...base, id: 'd50c7a79-12b3-4491-a192-b74b4948fd90', scriptName: 'Worldkit - Cognition Context Saver', findRegex: COGNITION_FIND },
]);

/** Old names that count as "already there" for a saver. None at present. */
const ALIASES = Object.freeze({});

/**
 * Adds any saver that is missing from a regex list. One that is there is left as the owner has it (on or off, any depth), except
 * that a pattern shipped before is brought up to date. Returns the new list, how many were added and how many brought up to date.
 */
export function withTrackerSavers(list) {
    const existing = Array.isArray(list) ? list.slice() : [];
    const names = new Set(existing.map(s => String(s?.scriptName ?? '').trim().toLowerCase()));
    const ids = new Set(existing.map(s => s?.id).filter(Boolean));
    let added = 0;
    let updated = 0;
    for (const [i, s] of existing.entries()) {
        const now = TRACKER_SAVER_SCRIPTS.find(x => x.id === s?.id || x.scriptName.toLowerCase() === String(s?.scriptName ?? '').trim().toLowerCase());
        if (!now || !OLD_FINDS[now.id]?.includes(s.findRegex)) continue;
        existing[i] = { ...s, findRegex: now.findRegex };
        updated++;
    }
    for (const script of TRACKER_SAVER_SCRIPTS) {
        const name = script.scriptName.toLowerCase();
        const there = names.has(name) || ids.has(script.id) || (ALIASES[name] || []).some(a => names.has(a));
        if (there) continue;
        existing.push({ ...script, placement: [...script.placement], trimStrings: [] });
        added++;
    }
    return { list: existing, added, updated };
}
