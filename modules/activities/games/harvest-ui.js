import { addStory } from './mission-story.js';
import { assistOn } from '../../../src/touch-ease.js';
import {
    zoneWidth, sweepMs, markerAt, hitQuality,
} from '../../../src/activity-harvest-core.js';
import { normalizeActionKey, actionKeyLabel } from '../../../src/activity-config-core.js';
import { whenGone } from './gone.js';
import { guideBox, pick } from './guide.js';
import {
    askPartner, settleActivity, sfx, inventoryActive, activitySettings, cardOf, packItems, talkAllowed,
} from '../activities-runtime.js';

/**
 * Cooking, fishing and gardening screens (fork). The rules are in src/activity-harvest-core.js; this file is the screens, the
 * sounds and what is kept at the end. Everything is tap-based and works on a phone: one big button, an assist setting for a wider
 * zone and a slower marker, a stepped marker when the system asks for reduced motion, and the keyboard (Space) for every tap.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const GRADE_TEXT = { perfect: 'Perfect', good: 'Good', fair: 'Fair', poor: 'Poor', failed: 'Failed' };
const QUALITY_TEXT = { perfect: 'Perfect!', good: 'Good', miss: 'Missed' };

/** Whether the system asks for less motion. */
const reducedMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/**
 * The timing bar: a zone somewhere along a bar and a marker that sweeps across and back. `pos()` is where the marker is right now.
 * With reduced motion the marker moves in steps instead of gliding.
 */
export function createMeter({ difficulty, assist, scale = 1 }) {
    const wrap = el('div', 'snpc-act-meter');
    wrap.setAttribute('role', 'img');
    const zone = el('div', 'snpc-act-meter-zone');
    const marker = el('div', 'snpc-act-meter-marker');
    wrap.append(zone, marker);
    // scale: 1 is normal; a craft passes a number above 1 for an easier zone and below 1 for a harder one.
    const width = Math.min(0.9, zoneWidth(difficulty, assist) * Math.min(1.6, Math.max(0.5, scale)));
    const sweep = sweepMs(difficulty, assist);
    const stepped = reducedMotion();
    let center = 0.5;
    let t0 = 0;
    let raf = 0;
    let running = false;
    let shown = 0;
    const now = () => {
        const p = markerAt(performance.now() - t0, sweep);
        return stepped ? Math.round(p * 8) / 8 : p;
    };
    const frame = () => {
        if (!running) return;
        // A meter whose screen is gone stops by itself (the window was closed or another screen took its place).
        if (!wrap.isConnected) { running = false; return; }
        shown = now();
        marker.style.left = `${shown * 100}%`;
        raf = requestAnimationFrame(frame);
    };
    const api = {
        el: wrap,
        setCenter(c) {
            center = c;
            zone.style.left = `${(center - width / 2) * 100}%`;
            zone.style.width = `${width * 100}%`;
            wrap.setAttribute('aria-label', 'A marker sweeps along the bar. Tap when it is inside the green zone.');
        },
        start() { running = true; t0 = performance.now(); raf = requestAnimationFrame(frame); },
        stop() { running = false; cancelAnimationFrame(raf); },
        pos: () => (running ? now() : shown),
        quality: () => hitQuality(api.pos(), center, width),
    };
    api.setCenter(0.5);
    return api;
}

/** The big tap button; it also answers the Space key while the activity window is open. Returns { button, destroy }. */
export function bigButton(win, label, onPress, onRelease) {
    const button = el('button', 'snpc-act-bigtap', label);
    button.type = 'button';
    const down = (e) => { e.preventDefault(); try { button.setPointerCapture(e.pointerId); } catch { /* no capture: a slide off lets go */ } onPress?.(); };
    const up = () => onRelease?.();
    button.addEventListener('pointerdown', down);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(ev, up);
    // A keyboard click (Enter) acts as a quick press and release.
    button.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onPress?.(); } });
    button.addEventListener('keyup', (e) => { if (e.key === 'Enter') onRelease?.(); });
    const bound = normalizeActionKey(activitySettings().actionKey);
    const isMouse = bound.startsWith('Mouse');
    // The keys are heard on the whole page while the window is open (not only when something inside it has focus, which a fresh
    // screen does not), except while typing in a text box. A listener whose button has left the screen removes itself, so an old
    // game can never answer a key meant for a new one.
    const typing = (t) => { const tag = (t?.tagName || '').toLowerCase(); return tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable === true; };
    const key = (e) => {
        if (!button.isConnected) { destroy(); return; }
        if ((e.code !== 'Space' && (isMouse || e.code !== bound)) || e.repeat || !win.isOpen() || typing(e.target)) return;
        e.preventDefault();
        if (e.type === 'keydown') onPress?.(); else onRelease?.();
    };
    // A bound mouse button works anywhere in the window except on other controls (the big button already answers its own clicks).
    const mouseKey = (e) => {
        if (!button.isConnected) { destroy(); return; }
        if (!isMouse || e.button !== Number(bound.slice(5)) || !win.isOpen() || !win.root.contains(e.target)) return;
        if (e.target?.closest?.('button, input, select, textarea, a')) return;
        e.preventDefault();
        if (e.type === 'mousedown') onPress?.(); else onRelease?.();
    };
    const noMenu = (e) => { if (bound === 'Mouse2' && win.isOpen() && win.root.contains(e.target)) e.preventDefault(); };
    function destroy() {
        document.removeEventListener('keydown', key); document.removeEventListener('keyup', key);
        document.removeEventListener('mousedown', mouseKey); document.removeEventListener('mouseup', mouseKey);
        document.removeEventListener('contextmenu', noMenu);
    }
    document.addEventListener('keydown', key);
    document.addEventListener('keyup', key);
    document.addEventListener('mousedown', mouseKey);
    document.addEventListener('mouseup', mouseKey);
    document.addEventListener('contextmenu', noMenu);
    // The listeners also go as soon as the button leaves the page, not only at the next key press.
    whenGone(button, destroy);
    return { button, destroy };
}

/** The partner says something short (never blocks). */
export function talker(win, partner, label, stateText) {
    return async (beat, playerText = '', outcome = '', event = '') => {
        if (!partner || !talkAllowed(beat)) return;
        const round = win.talkNo?.();
        win.addLine(partner, '...', 'typing');
        const out = await askPartner({ partner, label, beat, stateText: stateText(), playerText, talkSoFar: win.talk(), outcome, event });
        if (win.talkNo?.() !== round) return;   // a new round has begun: this belonged to the last one
        win.removeTyping();
        if (win.isOpen() && out.text) win.addLine(partner, out.text, 'bot');
    };
}

/** A result card with lines and two buttons. */
export function resultCard({ title, grade, extra, lines, again, onAgain, onLeave, win, share = null, note = '' }) {
    const box = el('div', 'snpc-act-result');
    box.append(el('h3', '', title));
    if (grade) box.append(el('p', 'snpc-act-grade', `${GRADE_TEXT[grade] || grade}${extra ? `: ${extra}` : ''}`));
    const list = el('ul');
    for (const l of lines || []) list.append(el('li', '', l));
    box.append(list);
    if (note) box.append(el('p', 'snpc-act-note is-small snpc-act-result-note', note));
    const row = el('div', 'snpc-act-row');
    if (share) {
        const b = el('button', 'snpc-act-btn', share.label);
        b.type = 'button';
        b.addEventListener('click', share.onClick);
        row.append(b);
    }
    if (onAgain) {
        const a = el('button', 'snpc-act-btn', again || 'Again');
        a.type = 'button';
        a.addEventListener('click', onAgain);
        row.append(a);
    }
    const leave = el('button', 'snpc-act-btn is-quiet', 'Back to the hub');
    leave.type = 'button';
    leave.addEventListener('click', onLeave);
    row.append(leave);
    box.append(row);
    addStory(box);
    win.main.replaceChildren(box);
    (row.firstChild)?.focus();
}

/* ------------------------------------------------------------------ cooking */

/** Why a cooked dish cannot be shared (Share a Meal follows cooking with a partner), or ''. */
export function shareNote(partner, failed) {
    if (!partner) return 'To share a meal, cook with someone: pick a partner at the top of the hub before you start cooking.';
    if (failed) return 'A burnt dish cannot be served. Cook it again to share a meal.';
    return '';
}

/* Gardening has its own screen: garden-ui.js. */

export { GRADE_TEXT };
