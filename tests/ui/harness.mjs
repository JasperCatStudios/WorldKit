/**
 * The test page for the Activities screens (desktop, phone and redraw tests).
 *
 * The screens import SillyTavern files that only exist inside SillyTavern, so this harness copies the extension into a scratch
 * SillyTavern-shaped folder, writes small stand-ins for every SillyTavern file the extension imports, and runs the real screens in a
 * simulated page (jsdom). Time is a fake clock: timers and animation frames only run when a test moves the clock on, so every test is
 * quick and gives the same answer every time.
 *
 * What it gives a test:
 *   const t = await setup({ device: 'phone' });     the page, the clock and the device (desktop or phone)
 *   await t.load('modules/activities/games/drill-ui.js')   imports a file of the extension
 *   t.advance(ms)                                  runs the clock on (timers, then a frame every 16 ms)
 *   t.pending()                                    timers and frames still waiting, to catch a screen that keeps running
 *   t.listeners()                                  key and mouse listeners on the page, to catch ones left behind
 *   t.setDevice('desktop' | 'phone', { width, height })   turns or swaps the device, with resize events
 *   t.tap(el, { x, y }), t.drag(el, points), t.key('Space'), t.hold('Space', ms)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');

/* ------------------------------------------------------------------ the scratch SillyTavern folder */

const SPECIAL = {
    // One event bus for every file that exports it (script.js and events.js), as in SillyTavern, where script.js passes on events.js's.
    eventSource: `(globalThis.__eventSource ||= (() => { const L = {}; return { on(e,f){(L[e]||=[]).push(f)}, once(e,f){(L[e]||=[]).push(f)}, makeLast(e,f){(L[e]||=[]).push(f)}, makeFirst(e,f){(L[e]||=[]).unshift(f)}, removeListener(e,f){L[e]=(L[e]||[]).filter(x=>x!==f)}, async emit(e,...a){ for (const f of [...(L[e]||[])]) await f(...a); }, _L: L }; })())`,
    event_types: 'new Proxy({}, { get: (t, k) => String(k) })',
    getContext: '() => globalThis.__ctx',
    extension_settings: '(globalThis.__extSettings ||= {})',
    saveSettingsDebounced: '() => {}',
    // What is put in the story's prompt, by key.
    setExtensionPrompt: '(key, value) => { (globalThis.__prompts ||= {})[key] = value; }',
    name1: "'You'", name2: "'Them'",
    POPUP_TYPE: '{ TEXT: 1, CONFIRM: 2, INPUT: 3, DISPLAY: 4 }', POPUP_RESULT: '{ AFFIRMATIVE: 1, NEGATIVE: 0, CANCELLED: null }',
    // A test that sets __popups gets each popup in it, on the page and open until it is completed, as SillyTavern's are.
    Popup: "class Popup { constructor(c, _type, _value, o){ this.content=c; this.options=o || {}; this.dlg=document.createElement('dialog'); } show(){ if (!globalThis.__popups) return Promise.resolve(null); this.dlg.append(this.content); document.body.append(this.dlg); globalThis.__popups.push(this); return new Promise(r => { this.end = (v) => { this.dlg.remove(); r(v); }; }); } async completeAffirmative(){ this.end?.(1) } async completeCancelled(){ this.end?.(null) } static show = { confirm: async () => true, input: async () => null, text: async () => null } }",
    callGenericPopup: 'async () => null',
    // The lorebooks, by name: a test that has any fills __books and adds the names to __bookNames.
    world_names: '(globalThis.__bookNames ||= [])', loadWorldInfo: 'async (name) => (globalThis.__openBook || ((n) => globalThis.__books?.[n] || null))(name)',
    characters: '[]', chat: '[]', chat_metadata: '{}', this_chid: 'undefined', power_user: '{}', main_api: "'openai'",
    generateRaw: "async () => ''", generateQuietPrompt: "async () => ''",
    user_avatar: "'default_user.png'",
    // The WorldKit menu's page: a test that opens the menu puts the HTML in __templates, by name.
    renderExtensionTemplateAsync: 'async (_extension, name) => globalThis.__templates?.[name] || ""',
    // The tracker blocks under a reply: SillyTavern cleans the HTML and runs its regexes over it. No regexes are set up here.
    DOMPurify: '{ sanitize: (h) => h }', getRegexedString: '(s) => s', regex_placement: '{ AI_OUTPUT: 2 }', getRegexScripts: '() => []',
};

const STUB_HEAD = "const stub = new Proxy(function(){}, { get: (t,k) => k === 'then' ? undefined : (k === Symbol.toPrimitive ? () => '' : stub), apply: () => stub, construct: () => stub });\n";

function scanImports(dir, root, found) {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        if (f.name === 'node_modules' || f.name.startsWith('.')) continue;
        const p = path.join(dir, f.name);
        if (f.isDirectory()) { scanImports(p, root, found); continue; }
        if (!p.endsWith('.js')) continue;
        const src = fs.readFileSync(p, 'utf8');
        const re = /import\s*(?:([\w$]+)\s*,?\s*)?(\{[^}]*\}|\*\s+as\s+\w+)?\s*(?:from\s*)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
        let m;
        while ((m = re.exec(src))) {
            const spec = m[3] || m[4];
            if (!spec || !spec.startsWith('.')) continue;
            const abs = path.resolve(path.dirname(p), spec);
            if (abs.startsWith(root + path.sep)) continue;
            if (!found.has(abs)) found.set(abs, new Set());
            const set = found.get(abs);
            if (m[1]) set.add('default');
            if (m[2] && m[2].startsWith('{')) for (const n of m[2].slice(1, -1).split(',')) { const name = n.trim().split(/\s+as\s+/)[0].trim(); if (name) set.add(name); }
            if (m[4]) set.add('*');
        }
    }
}

let built = null;

/** Copies the extension into a scratch SillyTavern folder and writes the stand-in files. Returns the extension's folder. */
export function buildTree() {
    if (built) return built;
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'worldkit-ui-'));
    const ext = path.join(base, 'public', 'scripts', 'extensions', 'third-party', 'worldkit');
    fs.mkdirSync(ext, { recursive: true });
    for (const part of ['src', 'modules', 'manifest.json']) fs.cpSync(path.join(repo, part), path.join(ext, part), { recursive: true });
    const found = new Map();
    scanImports(ext, ext, found);
    for (const [file, names] of found) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        let out = STUB_HEAD;
        for (const n of names) {
            if (n === '*') continue;
            if (n === 'default') out += 'export default stub;\n';
            else out += `export const ${n} = ${SPECIAL[n] || 'stub'};\n`;
        }
        fs.writeFileSync(file, out);
    }
    built = ext;
    return ext;
}

/* ------------------------------------------------------------------ the fake clock */

function makeClock() {
    let now = 1000;
    let seq = 0;
    const timers = new Map();      // id -> { at, fn, every }
    const frames = new Map();      // id -> fn
    let nextFrameAt = now + 16;
    const clock = {
        now: () => now,
        setTimeout(fn, ms = 0, ...args) { const id = ++seq; timers.set(id, { at: now + Math.max(0, Number(ms) || 0), fn: () => fn(...args), every: 0, seq: id }); return id; },
        setInterval(fn, ms = 0, ...args) { const id = ++seq; const every = Math.max(1, Number(ms) || 1); timers.set(id, { at: now + every, fn: () => fn(...args), every, seq: id }); return id; },
        clearTimeout(id) { timers.delete(id); },
        requestAnimationFrame(fn) { const id = ++seq; frames.set(id, fn); return id; },
        cancelAnimationFrame(id) { frames.delete(id); },
        pending() { return { timers: [...timers.values()].filter(t => !t.every).length, intervals: [...timers.values()].filter(t => t.every).length, frames: frames.size }; },
        /** Runs the clock on by `ms`: due timers in order, and a frame every 16 ms. */
        advance(ms) {
            const end = now + Math.max(0, ms);
            for (let guard = 0; guard < 100000; guard++) {
                const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[1].seq - b[1].seq)[0];
                const frameAt = frames.size ? nextFrameAt : Infinity;
                const timerAt = due ? due[1].at : Infinity;
                if (timerAt === Infinity && (frameAt > end)) break;
                if (timerAt <= frameAt) {
                    const [id, t] = due;
                    now = Math.max(now, t.at);
                    if (t.every) t.at += t.every; else timers.delete(id);
                    t.fn();
                } else {
                    now = Math.max(now, frameAt);
                    nextFrameAt = now + 16;
                    const list = [...frames.entries()];
                    frames.clear();
                    for (const [, fn] of list) fn(now);
                }
            }
            now = end;
            if (nextFrameAt < now) nextFrameAt = now + 16;
        },
    };
    clock.clearInterval = clock.clearTimeout;
    return clock;
}

/* ------------------------------------------------------------------ the page */

const DEVICES = {
    desktop: { width: 1280, height: 800, coarse: false },
    phone: { width: 390, height: 844, coarse: true },
};

/**
 * Starts the page. One page per test file (the extension's files are loaded once per process).
 * @param {{ device?: 'desktop' | 'phone', settings?: object }} [opts]
 */
export async function setup({ device = 'desktop', settings = {} } = {}) {
    const ext = buildTree();
    const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/' });
    const w = dom.window;
    const clock = makeClock();
    const state = { ...DEVICES[device], device };

    Object.defineProperty(w, 'innerWidth', { configurable: true, get: () => state.width });
    Object.defineProperty(w, 'innerHeight', { configurable: true, get: () => state.height });
    const mediaLists = new Set();
    const matches = (q) => {
        const s = String(q);
        if (s.includes('pointer: coarse') || s.includes('hover: none')) return state.coarse;
        if (s.includes('pointer: fine') || s.includes('hover: hover')) return !state.coarse;
        if (s.includes('prefers-reduced-motion')) return false;
        const max = s.match(/max-width:\s*(\d+)px/); if (max) return state.width <= Number(max[1]);
        const min = s.match(/min-width:\s*(\d+)px/); if (min) return state.width >= Number(min[1]);
        if (s.includes('orientation: portrait')) return state.height >= state.width;
        if (s.includes('orientation: landscape')) return state.width > state.height;
        return false;
    };
    w.matchMedia = (q) => {
        const listeners = new Set();
        const list = {
            media: q, get matches() { return matches(q); }, onchange: null,
            addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn),
            addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn),
            _fire() { for (const fn of listeners) fn({ matches: list.matches, media: q }); },
        };
        mediaLists.add(list);
        return list;
    };
    w.HTMLElement.prototype.scrollIntoView = function () {};
    w.Element.prototype.setPointerCapture = function () {};
    w.Element.prototype.releasePointerCapture = function () {};
    w.Element.prototype.hasPointerCapture = function () { return false; };
    // jsdom has no layout: an element reports the box a test gave it (el.__rect), else a box the size of a phone or desktop stage.
    w.Element.prototype.getBoundingClientRect = function () {
        const r = this.__rect || { left: 0, top: 0, width: Math.min(640, state.width - 20), height: Math.min(400, Math.round((state.width - 20) * 0.62)) };
        return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON() { return this; } };
    };
    // Every element "has" a parent box, so code that checks offsetParent to find what is on screen sees it.
    Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.isConnected && !this.closest('[hidden]') ? this.parentElement : null; } });
    if (!w.PointerEvent) {
        w.PointerEvent = class PointerEvent extends w.MouseEvent {
            constructor(type, init = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; this.pointerType = init.pointerType ?? 'mouse'; this.isPrimary = init.isPrimary ?? true; this.pressure = init.pressure ?? 0.5; }
        };
    }
    w.HTMLCanvasElement.prototype.getContext = function () { return null; };
    w.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
    w.HTMLMediaElement.prototype.pause = function () {};
    w.navigator.vibrate = function (p) { (w.__vibrations ||= []).push(p); return true; };

    // Timers and frames on the fake clock.
    for (const k of ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame']) {
        w[k] = clock[k];
        globalThis[k] = clock[k];
    }
    const perf = { now: () => clock.now(), mark() {}, measure() {}, getEntriesByName: () => [] };
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: perf });
    Object.defineProperty(w, 'performance', { configurable: true, value: perf });

    // Listeners on the page itself (the window and the document) are counted, to catch any a screen leaves behind.
    // Listeners on the page, counted to catch a screen that forgets its own. jsdom's selector engine adds a pair of its own once
    // (mouseover and mouseout); those are left out, since no screen of ours added them.
    const pageListeners = new Map();
    for (const target of [w, w.document]) {
        const add = target.addEventListener.bind(target);
        const remove = target.removeEventListener.bind(target);
        target.addEventListener = (type, fn, opts) => { if (/nwsapi/.test(new Error().stack || '')) { add(type, fn, opts); return; } const key = `${target === w ? 'window' : 'document'}:${type}`; if (!pageListeners.has(key)) pageListeners.set(key, new Set()); pageListeners.get(key).add(fn); add(type, fn, opts); };
        target.removeEventListener = (type, fn, opts) => { const key = `${target === w ? 'window' : 'document'}:${type}`; pageListeners.get(key)?.delete(fn); remove(type, fn, opts); };
    }

    for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'MutationObserver', 'Option', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'FocusEvent', 'InputEvent', 'DOMParser', 'localStorage', 'sessionStorage', 'matchMedia', 'getComputedStyle', 'Image', 'HTMLCanvasElement', 'HTMLImageElement', 'Audio', 'DocumentFragment', 'Text', 'NodeFilter', 'ResizeObserver', 'IntersectionObserver']) {
        try { Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: k === 'window' ? w : w[k] }); } catch { /* read only in this node */ }
    }
    if (!globalThis.ResizeObserver) globalThis.ResizeObserver = w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    if (!globalThis.IntersectionObserver) globalThis.IntersectionObserver = w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
    globalThis.CSS ||= { escape: (x) => String(x).replace(/[^\w-]/g, (c) => `\\${c}`) };
    globalThis.toastr = w.toastr = { info() {}, success() {}, warning() {}, error() {}, clear() {} };
    const jq = () => ({ on() { return this; }, off() { return this; }, find() { return this; }, append() { return this; }, remove() { return this; }, length: 0 });
    globalThis.$ = globalThis.jQuery = w.$ = w.jQuery = jq;
    const metadata = {};
    globalThis.__ctx = {
        chatId: 'chat-1', chatMetadata: metadata, characters: [], chat: [], characterId: 0, groupId: null,
        name1: 'You', name2: 'Mira', saveMetadataDebounced() {}, getCurrentChatId: () => 'chat-1',
        extensionSettings: globalThis.__extSettings ||= {},
    };
    globalThis.__extSettings.sillynpc = { ...(globalThis.__extSettings.sillynpc || {}), ...settings };

    const load = (rel) => import(pathToFileURL(path.join(ext, rel)).href);

    const fire = (el, type, init = {}) => {
        const ctor = type.startsWith('pointer') ? w.PointerEvent : type.startsWith('key') ? w.KeyboardEvent : type.startsWith('mouse') || type === 'click' || type === 'contextmenu' ? w.MouseEvent : w.Event;
        const e = new ctor(type, { bubbles: true, cancelable: true, ...init });
        el.dispatchEvent(e);
        return e;
    };
    const pointerType = () => (state.coarse ? 'touch' : 'mouse');
    const at = (el, x, y) => {
        const r = el.getBoundingClientRect();
        return { clientX: r.left + r.width * x, clientY: r.top + r.height * y };
    };

    const t = {
        window: w, document: w.document, clock, ext, load,
        get device() { return state.device; },
        advance: (ms) => clock.advance(ms),
        pending: () => clock.pending(),
        listeners() { let n = 0; const by = {}; for (const [k, s] of pageListeners) { if (s.size) { by[k] = s.size; n += s.size; } } return { total: n, by }; },
        setDevice(device, size = {}) {
            const d = DEVICES[device] || DEVICES.desktop;
            Object.assign(state, d, size, { device });
            w.dispatchEvent(new w.Event('resize'));
            w.dispatchEvent(new w.Event('orientationchange'));
            for (const list of mediaLists) list._fire();
        },
        fire,
        /** A press and release where (x, y) say where on the element, 0 to 1 across and down. Touch on a phone, a mouse on desktop. */
        tap(el, { x = 0.5, y = 0.5, hold = 30 } = {}) {
            const p = at(el, x, y);
            const init = { ...p, pointerId: 1, pointerType: pointerType(), button: 0, buttons: 1 };
            fire(el, 'pointerdown', init);
            if (!state.coarse) fire(el, 'mousedown', init);
            clock.advance(hold);
            fire(el, 'pointerup', { ...init, buttons: 0 });
            if (!state.coarse) fire(el, 'mouseup', { ...init, buttons: 0 });
            fire(el, 'click', { ...init, buttons: 0 });
        },
        /** Presses on el at the first point, moves through the rest (each [x, y] 0 to 1 on el), and lets go. `stepMs` between points. */
        drag(el, points, { stepMs = 16, release = true } = {}) {
            const [first, ...rest] = points;
            const init = (x, y, buttons = 1) => ({ ...at(el, x, y), pointerId: 1, pointerType: pointerType(), button: 0, buttons });
            fire(el, 'pointerdown', init(first[0], first[1]));
            for (const [x, y] of rest) { clock.advance(stepMs); fire(el, 'pointermove', init(x, y)); }
            if (release) { clock.advance(stepMs); const [lx, ly] = points[points.length - 1]; fire(el, 'pointerup', init(lx, ly, 0)); }
        },
        key(code, { target = w.document.activeElement || w.document.body, key } = {}) {
            const k = key || ({ Space: ' ', Enter: 'Enter', Escape: 'Escape', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown' }[code] || code.replace(/^Key|^Digit/, '').toLowerCase());
            fire(target, 'keydown', { code, key: k });
            fire(target, 'keyup', { code, key: k });
        },
        hold(code, ms, { target = w.document.activeElement || w.document.body } = {}) {
            const k = code === 'Space' ? ' ' : code;
            fire(target, 'keydown', { code, key: k });
            clock.advance(ms);
            fire(target, 'keyup', { code, key: k });
        },
        /** Buttons in `root` by their text. */
        button(root, text) { return [...root.querySelectorAll('button')].find(b => (typeof text === 'string' ? b.textContent.trim().includes(text) : text.test(b.textContent))); },
        buttons(root) { return [...root.querySelectorAll('button')].map(b => b.textContent.trim()); },
    };
    return t;
}

/** An activity window, open on the page, as the hub makes it. */
export async function openWindow(t) {
    const { createActivityWindow } = await t.load('modules/activities/activity-window.js');
    const win = createActivityWindow({});
    win.open();
    win.setView('play');
    return win;
}

/**
 * The checks every screen gets, for the redraw bugs seen before (a screen that keeps running or answering after it was left, or one
 * that draws itself twice):
 *   - after the window closes, no timer, frame or page listener of the screen is left running;
 *   - nothing is drawn twice in the main area.
 */
export async function leftovers(t, before = { timers: 0, intervals: 0, frames: 0, listeners: 0 }) {
    // Cleanups that wait for the page to report a screen gone (a MutationObserver) run as microtasks: let them run first.
    for (let i = 0; i < 5; i++) await new Promise(r => queueMicrotask(r));
    t.advance(3000);
    for (let i = 0; i < 5; i++) await new Promise(r => queueMicrotask(r));
    const p = t.pending();
    return { timers: p.timers - before.timers, intervals: p.intervals - before.intervals, frames: p.frames - before.frames, listeners: t.listeners().total - before.listeners, by: t.listeners().by };
}

/** A count of what is on the page now, to compare against after the screen is gone. */
export async function baseline(t) {
    for (let i = 0; i < 5; i++) await new Promise(r => queueMicrotask(r));
    t.advance(3000);
    const p = t.pending();
    return { ...p, listeners: t.listeners().total };
}
