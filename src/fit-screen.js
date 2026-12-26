/**
 * No scrolling in games and activities (fork): a screen that is taller than its window is first drawn a little tighter, and then turned
 * into pages with a bar under it. Only the chat and How to play scroll.
 *
 * Three kinds of content:
 *   - a picture or a board that is played live fills the window by itself (FILL below; the styles do it), and nothing here touches it;
 *   - a setup, a list or a result is paged (attachPages);
 *   - a table game is drawn as large as fits (attachZoom).
 *
 * Fitting runs before the browser paints, so a screen that redraws itself never shows the wrong page or a flash of the long version.
 */

/** Screens whose picture takes the room that is left, by their styles. */
export const FILL = '.snpc-act-flight, .snpc-act-drill, .snpc-act-host, .snpc-act-study, .wk-mission';
/** Always on the screen, whichever page is open. */
const KEEP = '[data-fit-keep], .snpc-act-setup > .snpc-act-row, .snpc-act-craft > .snpc-act-stickyrow, .snpc-act-result > .snpc-act-row, .snpc-act-who, .snpc-act-hubtabs, .snpc-act-guide, .rpg-menu-title, .snpc-find, #rpg-tb-start, #rpg-bt-start, #rpg-tb-roles, .rpg-back-btn';
const OFF = 'wk-offpage';
const SPLITS = new Set(['DIV', 'SECTION', 'UL', 'OL', 'DETAILS', 'FIELDSET', 'FORM', 'DL']);
const TITLE = 'h2, h3, h4, h5, summary, .snpc-act-label, .rpg-bt-hint, .rpg-menu-who-label';

const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
};
/** Text of its own, beside its elements: such a block is never taken apart. */
const ownText = (n) => [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim());
const elementsIn = (records) => records.some(r => r.type !== 'childList' || [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType === 1));

/**
 * Puts things on pages in order: what fits beside the last one stays with it, what fits a page of its own is kept whole, and only what is
 * larger than a page is taken apart (or what is `loose`: a list of choices, which fills the page it begins on). Pure but for `fits`, so it can be tried without a browser.
 * @param {any[]} list the parts, in order
 * @param {{ fits: (page: any[]) => boolean, parts: (one: any) => any[], isTitle?: (one: any) => boolean, loose?: (one: any) => boolean }} how
 * @returns {any[][]} pages of parts that are shown whole
 */
export function packPages(list, { fits, parts, isTitle = () => false, loose = () => false }) {
    const pages = [[]];
    const last = () => pages[pages.length - 1];
    const turn = () => {
        // A heading at the foot of a page goes with what it is the heading of.
        const taken = [];
        while (last().length > 1 && isTitle(last()[last().length - 1])) taken.unshift(last().pop());
        pages.push(taken);
    };
    // As many of these as still fit are found by halving, so a list of a hundred names costs a handful of tries and not a hundred.
    const addAll = (some) => {
        let rest = some;
        while (rest.length) {
            let low = 0;
            let high = rest.length;
            if (fits([...last(), ...rest])) low = high;
            while (high - low > 1) {
                const mid = (low + high) >> 1;
                if (fits([...last(), ...rest.slice(0, mid)])) low = mid; else high = mid;
            }
            last().push(...rest.slice(0, low));
            rest = rest.slice(low);
            if (rest.length) { add(rest[0]); rest = rest.slice(1); }
        }
    };
    const add = (one) => {
        if (fits([...last(), one])) { last().push(one); return; }
        const inside = parts(one);
        if (inside.length < 2 || (!loose(one) && fits([one]))) {
            if (last().length && !last().every(isTitle)) turn();
            if (fits([...last(), one]) || inside.length < 2) { last().push(one); return; }
        }
        addAll(inside);
    };
    addAll(list);
    return pages.filter(p => p.length);
}

/**
 * Turns what is in `host` into pages whenever it is taller than host. The bar with the page buttons goes after host, so host must be
 * a flexible child of a column.
 * @param {HTMLElement} host
 * @param {{ key?: () => string, start?: () => Element | null, when?: () => boolean, loose?: string }} [opts] key: what screen this is (a new one starts at its first page);
 *   start: the part a new screen opens at; when: whether what is there now is paged at all; loose: a selector of lists that may begin on one page and go on on the next.
 * @returns {{ fit: () => void, stop: () => void }}
 */
export function attachPages(host, { key = () => '', start = () => null, when = () => true, loose = '' } = {}) {
    const bar = make('div', 'wk-pages');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Pages');
    bar.hidden = true;
    const turnButton = (icon, label, by) => {
        const b = make('button', 'wk-pages-turn');
        b.type = 'button';
        b.setAttribute('aria-label', label);
        b.append(make('i', `fa-solid ${icon}`));
        b.addEventListener('click', () => show(page + by));
        return b;
    };
    const back = turnButton('fa-chevron-left', 'Previous page', -1);
    const on = turnButton('fa-chevron-right', 'Next page', 1);
    const word = make('span', 'wk-pages-word');
    word.setAttribute('aria-live', 'polite');
    bar.append(back, word, on);
    host.after(bar);

    let pages = [];
    let page = 0;
    let shownKey = null;
    let wheelAt = 0;

    const over = () => host.scrollHeight > host.clientHeight + 1;
    const shown = (n) => n.checkVisibility?.() ?? true;
    const floats = (n) => ['absolute', 'fixed'].includes(getComputedStyle(n).position);
    const clear = () => host.querySelectorAll(`.${OFF}`).forEach(n => n.classList.remove(OFF));
    // What the screen itself hides, and what is always kept: looked up once for each fitting.
    let hidden = new Set();
    let keeps = new Map();
    const kept = (n) => { if (!keeps.has(n)) keeps.set(n, n.matches(KEEP) || floats(n)); return keeps.get(n); };
    const parts = (n) => {
        if (!SPLITS.has(n.tagName) || ownText(n)) return [];
        const inside = [...n.children].filter(c => !hidden.has(c) && !kept(c));
        // A box with one box in it is no choice of parts: what is in that one is.
        return inside.length === 1 ? parts(inside[0]) : inside;
    };

    /** Only these parts (and what is always kept) stay; a block with nothing left in it goes too. */
    function only(list, all) {
        clear();
        const want = new Set(list);
        const around = new Set();
        for (const w of [...list, ...host.querySelectorAll(KEEP)]) for (let n = w.parentElement; n && n !== host && !around.has(n); n = n.parentElement) around.add(n);
        const visit = (n) => {
            if (want.has(n) || kept(n)) return;
            if (!around.has(n)) n.classList.add(OFF); else for (const c of n.children) visit(c);
        };
        for (const n of all) visit(n);
    }
    const tops = () => [...host.children].filter(n => shown(n));

    function show(n) {
        page = Math.max(0, Math.min(pages.length - 1, n));
        only(pages[page], tops0);
        back.disabled = page === 0;
        on.disabled = page === pages.length - 1;
        word.textContent = `Page ${page + 1} of ${pages.length}`;
        // Nothing is ever out of reach: one thing larger than a whole page can still be moved.
        host.classList.toggle('is-over', over());
        host.scrollTop = 0;
        watch?.takeRecords();
    }
    let tops0 = [];

    function fit() {
        if (!host.isConnected || !host.clientHeight) return;
        const now = key();
        const fresh = now !== shownKey;
        shownKey = now;
        const opened = document.activeElement?.tagName === 'SUMMARY' && host.contains(document.activeElement) ? document.activeElement : null;
        clear();
        host.classList.remove('is-tight', 'is-over');
        bar.hidden = true;
        pages = [];
        host.scrollTop = 0;
        if (!when()) { page = 0; watch?.takeRecords(); return; }
        if (over()) host.classList.add('is-tight');
        if (host.firstElementChild?.matches(FILL)) { watch?.takeRecords(); return; }
        if (over()) {
            bar.hidden = false;
            tops0 = tops();
            hidden = new Set([...host.querySelectorAll('*')].filter(n => !shown(n)));
            keeps = new Map();
            const list = tops0.filter(n => !kept(n));
            pages = packPages(list, { parts, isTitle: n => n.matches(TITLE), loose: n => Boolean(loose) && n.matches(loose), fits: (some) => { only(some, tops0); return !over(); } });
            if (pages.length < 2) { clear(); bar.hidden = true; host.classList.toggle('is-over', over()); pages = []; page = 0; }
            else {
                const at = (el) => (el ? pages.findIndex(p => p.some(n => n === el || n.contains(el) || el.contains(n))) : -1);
                const where = opened ? at(opened) : fresh ? at(start()) : -1;
                show(where >= 0 ? where : fresh ? 0 : page);
            }
        } else page = 0;
        watch?.takeRecords();
    }

    // A changed word needs no new pages while the page still fits.
    const changed = (records) => { if (elementsIn(records) || (when() && over())) fit(); };
    const watch = typeof MutationObserver === 'function' ? new MutationObserver(changed) : null;
    watch?.observe(host, { childList: true, subtree: true });
    // The room is measured on the box around it, which the bar does not change.
    let had = '';
    const size = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
        const s = `${host.parentElement?.clientWidth}x${host.parentElement?.clientHeight}`;
        if (s !== had) { had = s; fit(); }
    }) : null;
    if (host.parentElement) size?.observe(host.parentElement);
    // A picture that arrives late, and a part that is folded out.
    const late = () => fit();
    host.addEventListener('load', late, true);
    host.addEventListener('toggle', late, true);
    host.addEventListener('wheel', (e) => {
        if (pages.length < 2 || host.classList.contains('is-over') || Math.abs(e.deltaY) < 8 || e.ctrlKey) return;
        const t = Date.now();
        if (t - wheelAt < 350) return;
        wheelAt = t;
        show(page + Math.sign(e.deltaY));
    }, { passive: true });

    return { fit, stop() { watch?.disconnect(); size?.disconnect(); bar.remove(); } };
}

/** The largest size from min to max that fits, to within a hundredth. Pure but for `fits`. */
export function largestFit(fits, min, max) {
    if (fits(max)) return max;
    let low = min;
    let high = max;
    while (high - low > 0.01) {
        const mid = (low + high) / 2;
        if (fits(mid)) low = mid; else high = mid;
    }
    // Not rounded: a hair larger can put a name on a second line.
    return low;
}

/**
 * Draws a table game as large as its table allows. A table is redrawn at every move, so the size is kept from move to move and only
 * becomes smaller when something no longer fits: the board does not jump.
 * @param {HTMLElement} host
 * @param {{ playing: () => string }} opts playing: which game is on the table ('' for none, which is not resized)
 */
export function attachZoom(host, { playing, min = 0.4, max = 1.8 }) {
    let kept = { id: '', size: '', zoom: 0 };
    const set = (z) => host.style.setProperty('--wk-zoom', String(z));
    const things = () => [...host.children].filter(n => (n.checkVisibility?.() ?? true) && getComputedStyle(n).position !== 'absolute');
    function fits(z) {
        set(z);
        const s = getComputedStyle(host);
        const r = host.getBoundingClientRect();
        const top = r.top + parseFloat(s.paddingTop); const bottom = r.bottom - parseFloat(s.paddingBottom);
        const left = r.left + parseFloat(s.paddingLeft); const right = r.right - parseFloat(s.paddingRight);
        let high = 0; let from = Infinity;
        for (const n of things()) {
            const b = n.getBoundingClientRect();
            if (b.left < left - 1.5 || b.right > right + 1.5 || n.scrollWidth > n.clientWidth + 12) return false; // a label set at a slant sticks out a little
            from = Math.min(from, b.top); high = Math.max(high, b.bottom);
        }
        return high - from <= bottom - top + 1;
    }
    function fit() {
        if (!host.isConnected || !host.clientHeight) return;
        const id = playing();
        host.classList.toggle('is-play', Boolean(id));
        if (!id) { kept = { id: '', size: '', zoom: 0 }; host.style.removeProperty('--wk-zoom'); watch?.takeRecords(); return; }
        const size = `${host.clientWidth}x${host.clientHeight}`;
        const same = kept.id === id && kept.size === size && kept.zoom;
        if (!same || !fits(kept.zoom)) kept = { id, size, zoom: largestFit(fits, min, same ? kept.zoom : max) };
        set(kept.zoom);
        watch?.takeRecords();
    }
    const watch = typeof MutationObserver === 'function' ? new MutationObserver(fit) : null;
    watch?.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    const size = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    size?.observe(host);
    return { fit, stop() { watch?.disconnect(); size?.disconnect(); } };
}
