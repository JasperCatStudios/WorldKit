import { getRequestHeaders } from '../../../../../script.js';
import { requestOnConnection } from './connections.js';
import { debugLog } from './constants.js';
import {
    wikiFromInput, apiUrl, params, readCategoryMembers, readSearch, readParse, apiError, rosterTitles, cleanText,
    fullImageUrl, portraitDownloadUrl, looksLikeCharacter, pageNotes, pageUrl, rulesPrompt, parseRulesReply,
    assembleWorldType, characterPrompt, parseCharacterReply, recordFromAnswer, clip, WIKI_CAPS,
    gearPrompt, parseGearReply,
} from './wiki-read-core.js';
import { describeBadReply } from './cognition-extract-core.js';

/**
 * Reading a fandom wiki (fork): fetching, and reading a page's HTML. The pure rules are in wiki-read-core.js.
 *
 * Every request goes to the wiki's own API with origin=*, which MediaWiki answers for anyone without a
 * sign-in. If the browser still refuses it (a wiki that does not allow cross-site reading), the request is
 * tried once more through SillyTavern's own CORS proxy, which works only when enableCorsProxy is true in
 * SillyTavern's config.yaml. Requests go one at a time with a short pause, to stay light on the wiki.
 */

/** The connection setting the wiki reader uses (Connections tab). */
export const WIKI_PROFILE_KEY = 'wikiProfileId';
const PAUSE_MS = 300;
const pause = (ms = PAUSE_MS) => new Promise(r => setTimeout(r, ms));

export class WikiReachError extends Error {}

const PROXY_HELP = 'SillyTavern could not reach the wiki. Either the wiki does not allow reading from other sites, or your network blocks it. '
    + 'To read it through SillyTavern instead, set enableCorsProxy: true in SillyTavern\'s config.yaml and restart SillyTavern.';

/** A fetch straight from the browser, then through SillyTavern's proxy. */
async function fetchEither(url, init = {}) {
    try {
        const direct = await fetch(url, { ...init, mode: 'cors', credentials: 'omit' });
        if (direct.ok) return direct;
        debugLog('Wiki: direct request answered', direct.status, url);
        if (direct.status !== 0 && direct.status < 500 && direct.status !== 403) return direct;
    } catch (err) {
        debugLog('Wiki: direct request refused, trying the SillyTavern proxy', err);
    }
    let proxied;
    try {
        proxied = await fetch(`/proxy/${url}`, { ...init, headers: getRequestHeaders() });
    } catch {
        throw new WikiReachError(PROXY_HELP);
    }
    if (!proxied.ok) throw new WikiReachError(PROXY_HELP);
    return proxied;
}

async function getJson(url) {
    const res = await fetchEither(url);
    let data;
    try { data = await res.json(); } catch { throw new WikiReachError(`The wiki did not answer with data (HTTP ${res.status}). ${PROXY_HELP}`); }
    const err = apiError(data);
    if (err) throw new Error(`The wiki said: ${err}`);
    return data;
}

/**
 * Finds a wiki's API and its name.
 * @param {string} input what the person typed
 * @returns {Promise<{ origin: string, host: string, api: string, name: string, siteName: string }>}
 */
export async function connectWiki(input) {
    const wiki = wikiFromInput(input);
    if (!wiki) throw new Error('That does not look like a wiki address. Try something like dragonball.fandom.com.');
    let lastError = null;
    for (const api of wiki.apis) {
        try {
            const data = await getJson(apiUrl(api, params.siteInfo()));
            const siteName = clip(data?.query?.general?.sitename, 80) || wiki.name;
            return { ...wiki, api, siteName };
        } catch (err) {
            lastError = err;
        }
    }
    throw lastError || new Error('Could not find that wiki.');
}

/** Page titles for some words, in the main namespace. */
export async function searchPages(wiki, words) {
    return readSearch(await getJson(apiUrl(wiki.api, params.findPages(words))));
}

/** Category names for some words. */
export async function searchCategories(wiki, words) {
    return readSearch(await getJson(apiUrl(wiki.api, params.findCategories(words))))
        .map(s => s.title.replace(/^[^:]+:/, ''));
}

/** Every page in a category, without lists and subpages, up to the cap. */
export async function listCategory(wiki, category, { shouldStop = () => false } = {}) {
    const titles = [];
    let cont = '';
    for (let round = 0; round < 4; round++) {
        if (shouldStop()) break;
        const page = readCategoryMembers(await getJson(apiUrl(wiki.api, params.categoryMembers(category, cont))));
        titles.push(...page.titles);
        cont = page.cont;
        if (!cont || titles.length >= WIKI_CAPS.listed) break;
        await pause();
    }
    return rosterTitles(titles);
}

/* ─── A page's HTML, read ─────────────────────────────────────────────────── */

/** Text of an element with line breaks and list items kept apart. */
function textOf(el) {
    if (!el) return '';
    const copy = el.cloneNode(true);
    copy.querySelectorAll('br').forEach(br => br.replaceWith('; '));
    copy.querySelectorAll('li').forEach(li => li.append('; '));
    return cleanText(copy.textContent || '').replace(/(;\s*)+$/, '').replace(/;\s*;/g, ';');
}

function tableText(table) {
    const rows = [...table.querySelectorAll('tr')].slice(0, 80);
    return rows.map(tr => [...tr.querySelectorAll('th, td')].map(c => cleanText(c.textContent || '')).filter(Boolean).join(' | '))
        .filter(Boolean).join('\n');
}

/**
 * One page's HTML as { title, facts, sections, intro, image }.
 * Works on Fandom's portable infoboxes and on classic table infoboxes.
 */
export function readPageHtml(title, html) {
    const doc = new DOMParser().parseFromString(`<div id="wk-root">${html}</div>`, 'text/html');
    const root = doc.querySelector('.mw-parser-output') || doc.getElementById('wk-root');
    root.querySelectorAll('sup.reference, .mw-editsection, style, script, noscript, .navbox, .toc, #toc, .reflist, .references, .mw-references-wrap')
        .forEach(n => n.remove());

    const facts = [];
    let image = '';
    const aside = root.querySelector('aside.portable-infobox');
    if (aside) {
        const link = aside.querySelector('.pi-image a[href], figure a[href]');
        const img = aside.querySelector('img');
        image = fullImageUrl(link?.getAttribute('href') || img?.getAttribute('data-src') || img?.getAttribute('src'));
        aside.querySelectorAll('.pi-data').forEach((d) => {
            const label = cleanText(d.querySelector('.pi-data-label')?.textContent || '');
            const value = textOf(d.querySelector('.pi-data-value'));
            if (label && value) facts.push({ label, value });
        });
        aside.remove();
    } else {
        const box = root.querySelector('table.infobox, table.wikitable.infobox');
        if (box) {
            const img = box.querySelector('img');
            image = fullImageUrl(img?.getAttribute('data-src') || img?.getAttribute('src'));
            box.querySelectorAll('tr').forEach((tr) => {
                const th = tr.querySelector('th');
                const td = tr.querySelector('td');
                const label = cleanText(th?.textContent || '');
                const value = textOf(td);
                if (label && value) facts.push({ label, value });
            });
            box.remove();
        }
    }

    const sections = [];
    let intro = '';
    let current = null;
    const add = (text) => {
        const t = cleanText(text);
        if (!t) return;
        if (current) current.text += `${t}\n`;
        else intro += `${t}\n`;
    };
    for (const el of [...root.children]) {
        const tag = el.tagName;
        // Newer MediaWiki wraps each heading: <div class="mw-heading mw-heading2"><h2>..</h2><span>[edit]</span></div>.
        const wrapped = tag === 'DIV' && (el.classList?.contains('mw-heading') || /^H[23]$/.test(el.firstElementChild?.tagName || ''))
            ? el.querySelector(':scope > h2, :scope > h3') : null;
        if (tag === 'H2' || tag === 'H3' || wrapped) {
            current = { title: cleanText((wrapped || el).textContent || '').replace(/\[\s*edit\s*\]$/i, ''), text: '' };
            sections.push(current);
        } else if (tag === 'P' || tag === 'DL' || tag === 'BLOCKQUOTE') {
            add(el.textContent || '');
        } else if (tag === 'UL' || tag === 'OL') {
            add(textOf(el));
        } else if (tag === 'TABLE') {
            if (!el.matches('.navbox, .infobox, .cquote, .quote')) add(tableText(el));
        } else if (tag === 'DIV') {
            // Tabbers and other wrappers: their paragraphs and tables, not their buttons.
            for (const p of el.querySelectorAll('p, dl > dd, dl > dt')) add(p.textContent || '');
        }
    }
    return { title: clip(title, 200), facts, sections: sections.filter(s => s.text.trim()), intro: intro.trim(), image };
}

/** One page, read. */
export async function readPage(wiki, title) {
    const data = await getJson(apiUrl(wiki.api, params.parse(title)));
    const html = readParse(data);
    if (!html) throw new Error(`"${title}" has no text.`);
    return readPageHtml(clip(data?.parse?.title || title, 200), html);
}

/** A picture as a data URI, or '' when it cannot be had. */
export async function fetchPortrait(src) {
    const url = portraitDownloadUrl(src);
    if (!url) return '';
    try {
        const res = await fetchEither(url);
        const blob = await res.blob();
        if (!/^image\//.test(blob.type) || blob.size > 8 * 1024 * 1024) return '';
        return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    } catch (err) {
        debugLog('Wiki: portrait not fetched', err);
        return '';
    }
}

/* ─── The two steps ───────────────────────────────────────────────────────── */

/** Reads ticked pages as plain text for a prompt. Pages that fail are reported and left out. */
async function readPagesAsText(wiki, titles, { onProgress = () => {}, shouldStop = () => false } = {}) {
    const pages = [];
    for (const title of titles.slice(0, WIKI_CAPS.rulesPages)) {
        if (shouldStop()) throw new Error('Stopped.');
        onProgress(`Reading "${title}"`);
        try {
            const page = await readPage(wiki, title);
            pages.push({ title: page.title, text: [page.facts.map(f => `${f.label}: ${f.value}`).join('\n'), page.intro, ...page.sections.map(s => `${s.title}:\n${s.text}`)].filter(Boolean).join('\n\n') });
        } catch (err) {
            if (err instanceof WikiReachError) throw err;
            onProgress(`Could not read "${title}": ${err.message || err}`);
        }
        await pause();
    }
    if (!pages.length) throw new Error('None of the pages could be read.');
    return pages;
}

/**
 * Reads the ticked pages and asks the connection for a draft, then builds the world type.
 * @returns {Promise<{ type: object, draft: object, read: string[] }>}
 */
export async function readWorldRules(wiki, titles, opts = {}) {
    const pages = await readPagesAsText(wiki, titles, opts);
    (opts.onProgress || (() => {}))('Asking the connection to set out the world\'s rules');
    const { system, user } = rulesPrompt({ wikiName: wiki.siteName, pages });
    const raw = await requestOnConnection(WIKI_PROFILE_KEY, system, user, 3000);
    const draft = parseRulesReply(raw);
    if (!draft) throw new Error(`The connection's answer could not be used: ${describeBadReply(raw)}.`);
    const type = assembleWorldType(draft, { source: wiki.siteName });
    return { type, draft, read: pages.map(p => p.title) };
}

/**
 * Reads the ticked equipment and item pages and asks the connection for weapon kinds, named weapons,
 * fight tools and items. Nothing is assembled yet: the person ticks what to keep first.
 * @param {{ type?: object|null }} opts the world type the weapons are for, so their skills can be named
 * @returns {Promise<{ draft: object, read: string[] }>}
 */
export async function readGear(wiki, titles, opts = {}) {
    const pages = await readPagesAsText(wiki, titles, opts);
    (opts.onProgress || (() => {}))('Asking the connection to list the equipment and items');
    const { system, user } = gearPrompt({ wikiName: wiki.siteName, pages, type: opts.type || null });
    const raw = await requestOnConnection(WIKI_PROFILE_KEY, system, user, 3500);
    const draft = parseGearReply(raw);
    if (!draft) throw new Error(`The connection's answer could not be used: ${describeBadReply(raw)}.`);
    return { draft, read: pages.map(p => p.title) };
}

/**
 * Reads ticked characters one by one into records in the character file format.
 * @param {{ type?: object|null, portraits?: boolean, onItem?: (item: object) => void }} opts
 * @returns {Promise<object[]>} items: { title, status: 'ready'|'skipped'|'failed', why?, record?, answer? }
 */
export async function readCharacters(wiki, titles, { type = null, portraits = true, onItem = () => {}, shouldStop = () => false } = {}) {
    const items = [];
    for (const title of titles.slice(0, WIKI_CAPS.characters)) {
        if (shouldStop()) break;
        const item = { title, status: 'reading' };
        onItem(item);
        try {
            const page = await readPage(wiki, title);
            if (!looksLikeCharacter(page)) {
                Object.assign(item, { status: 'skipped', why: 'no character facts box on the page' });
            } else {
                const { system, user } = characterPrompt({ title: page.title, notes: pageNotes(page), type });
                const raw = await requestOnConnection(WIKI_PROFILE_KEY, system, user, 2000);
                const answer = parseCharacterReply(raw);
                if (!answer) {
                    Object.assign(item, { status: 'failed', why: describeBadReply(raw) });
                } else {
                    const imageDataUri = portraits && page.image ? await fetchPortrait(page.image) : '';
                    const source = { wiki: wiki.siteName, title: page.title, url: pageUrl(wiki, page.title) };
                    const record = recordFromAnswer(answer, { type, source, imageDataUri });
                    Object.assign(item, { status: 'ready', record, answer, portrait: Boolean(imageDataUri), hadImage: Boolean(page.image) });
                }
            }
        } catch (err) {
            if (err instanceof WikiReachError) { Object.assign(item, { status: 'failed', why: err.message }); onItem(item); items.push(item); break; }
            Object.assign(item, { status: 'failed', why: String(err.message || err) });
        }
        onItem(item);
        items.push(item);
        await pause();
    }
    return items;
}
