import { finder } from './who.js';
import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import { MESSAGE_RENDERED_EVENT } from './beats.js';
import { toneTable } from './alltalk.js';
import { soundsOn, loadedMap } from './sound-runtime.js';
import { buildTagFilter, findStrayTags, filterPromptChat } from './tag-filter-core.js';

/**
 * The stray tag filter at run time (fork). See tag-filter-core.js for what is kept and what is hidden.
 *
 * On screen: a stray tag is wrapped in <span class="wk-stray-tag">, which the stylesheet hides while the body carries
 * wk-tag-filter-on. Turning the switch off takes the class away, so every tag shows again at once, and the saved
 * message never changes.
 * In the prompt: the manifest's generate_interceptor hands us SillyTavern's prompt chat (its own copies of the messages),
 * and every reply in it, old and new, gets a copy with the stray tags taken out.
 */

const BODY_CLASS = 'wk-tag-filter-on';
const SPAN_CLASS = 'wk-stray-tag';

export const tagFilterOn = () => getSettings().enabled !== false && getSettings().strayTagFilter === true;

/** Every name that counts as a character: the world's characters and their aliases, the user, the card and the group. */
function characterNames() {
    const names = [];
    const patterns = [];
    for (const c of getSettings().characters || []) {
        if (c?.name) names.push(c.name);
        for (const a of Array.isArray(c?.aliases) ? c.aliases : []) {
            const p = String(a?.pattern ?? '').trim();
            if (!p) continue;
            if (a.isRegex) {
                try {
                    const m = /^\/(.+)\/([a-z]*)$/.exec(p);
                    patterns.push(m ? new RegExp(m[1], m[2].replace(/[gy]/g, '')) : new RegExp(p, 'i'));
                } catch { /* a broken alias pattern is skipped */ }
            } else names.push(p);
        }
    }
    // Same-named characters are written with their faction.
    const f = finder();
    for (const g of f.groups) for (const c of g) names.push(...f.formsOf(c));
    const ctx = getContext() || {};
    if (ctx.name1) names.push(ctx.name1);
    if (ctx.name2) names.push(ctx.name2);
    if (ctx.groupId && Array.isArray(ctx.groups) && Array.isArray(ctx.characters)) {
        const group = ctx.groups.find(g => g?.id === ctx.groupId);
        for (const avatar of group?.members || []) {
            const ch = ctx.characters.find(x => x?.avatar === avatar);
            if (ch?.name) names.push(ch.name);
        }
    }
    return { names, patterns };
}

/** The filter for this moment: the delivery list in force, the sound map, and the characters. */
export function currentTagFilter() {
    let sounds = [];
    try {
        if (soundsOn()) {
            const map = loadedMap();
            sounds = map?.sounds ? [...map.sounds.keys()] : null;
        }
    } catch { sounds = null; }
    const { names, patterns } = characterNames();
    return buildTagFilter({ tags: Object.keys(toneTable() || {}), sounds, names, patterns });
}

/* ---- on screen ---------------------------------------------------------------------- */

function unwrap(root) {
    // The children are moved out, not the text, so a sound chip made inside the span survives.
    for (const span of root.querySelectorAll(`span.${SPAN_CLASS}`)) span.replaceWith(...span.childNodes);
    root.normalize?.();
}

/** Wraps the stray tags of one message. Run again on the same message, it first puts the text back, so it never doubles up. */
export function markStrayTags(mesEl, filter = currentTagFilter()) {
    const root = mesEl?.querySelector?.('.mes_text');
    if (!root) return 0;
    unwrap(root);
    if (!tagFilterOn() || mesEl.getAttribute?.('is_user') === 'true') return 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => (node.parentElement?.closest('code, pre') || !String(node.nodeValue).includes('[')
            ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let count = 0;
    for (const node of nodes) {
        const text = String(node.nodeValue);
        const tags = findStrayTags(text, filter);
        if (!tags.length) continue;
        const frag = document.createDocumentFragment();
        let at = 0;
        for (const t of tags) {
            if (t.start > at) frag.append(document.createTextNode(text.slice(at, t.start)));
            const span = document.createElement('span');
            span.className = SPAN_CLASS;
            span.title = 'A tag that is not on your lists (hidden by Writing Rules > Hide Tags That Are Not On Your Lists)';
            span.textContent = text.slice(t.start, t.end);
            frag.append(span);
            at = t.end;
            count += 1;
        }
        if (at < text.length) frag.append(document.createTextNode(text.slice(at)));
        node.replaceWith(frag);
    }
    return count;
}

/** Puts the body class in step with the switch, and marks or unmarks every message on screen. */
export function applyTagFilter() {
    try {
        document.body?.classList?.toggle(BODY_CLASS, tagFilterOn());
        const filter = currentTagFilter();
        for (const mesEl of document.querySelectorAll('#chat .mes')) markStrayTags(mesEl, filter);
    } catch (err) {
        console.warn(LOG_PREFIX, 'Stray tag filter failed', err);
    }
}

/* ---- in the prompt ------------------------------------------------------------------ */

/** Other parts of WorldKit that work on the prompt's copy of the chat: the manifest can name only one function. Run first, in order. */
export const promptSteps = [];

/** SillyTavern's generation interceptor (named in manifest.json). Takes stray tags out of every reply in the prompt. */
export function tagFilterInterceptor(chat) {
    for (const step of promptSteps) {
        try { step(chat); } catch (err) { console.warn(LOG_PREFIX, 'A prompt step failed', err); }
    }
    if (!tagFilterOn()) return;
    try {
        const changed = filterPromptChat(chat, currentTagFilter());
        if (changed) debugLog(`Stray tags taken out of ${changed} message(s) in the prompt`);
    } catch (err) {
        console.warn(LOG_PREFIX, 'Stray tag filter (prompt) failed', err);
    }
}

let started = false;

/** Wires the events. Called once at start-up. */
export function initTagFilter() {
    if (started) return;
    started = true;
    globalThis.worldkitTagFilterInterceptor = tagFilterInterceptor;
    document.body?.classList?.toggle(BODY_CLASS, tagFilterOn());
    // After the other decorations of the message (the sound chips are made from the same text, so a stray sound tag
    // becomes a hidden dead chip either way).
    eventSource.on(MESSAGE_RENDERED_EVENT, (mesEl) => {
        if (!tagFilterOn() && !mesEl?.querySelector?.(`span.${SPAN_CLASS}`)) return;
        try { markStrayTags(mesEl); } catch (err) { console.warn(LOG_PREFIX, 'Stray tag filter failed', err); }
    });
    eventSource.on(event_types.CHAT_CHANGED, () => document.body?.classList?.toggle(BODY_CLASS, tagFilterOn()));
}
