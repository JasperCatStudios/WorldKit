import { touchDevice } from '../../../src/touch-ease.js';
import { withAction } from '../../../src/action-button.js';

/**
 * The "what to do now" box (fork): one highlighted line at the top of an activity that always says the next thing to do, in plain words,
 * and changes as the activity moves on. Feedback ("Perfect!", "Missed") goes in the activity's own status line, so this box never
 * loses the instruction. `steps` (optional) is a short numbered strip, such as Plant, Tend, Harvest, with the current one lit.
 *
 * set(text, { how, step }) changes the line; `how` is a second, smaller line for the controls (use pick() to choose the phone or the
 * desktop wording). Nothing here runs on a clock or listens to the page, so there is nothing to clean up.
 */
export function guideBox({ steps = [], label = 'What to do' } = {}) {
    const el = document.createElement('div');
    el.className = 'snpc-act-guide';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    let strip = null;
    const stepEls = [];
    if (steps.length) {
        strip = document.createElement('ol');
        strip.className = 'snpc-act-guide-steps';
        for (const s of steps) {
            const li = document.createElement('li'); li.dataset.n = String(strip.children.length + 1);
            li.textContent = s;
            strip.append(li);
            stepEls.push(li);
        }
        el.append(strip);
    }
    const head = document.createElement('div');
    head.className = 'snpc-act-guide-line';
    const tag = document.createElement('span');
    tag.className = 'snpc-act-guide-tag';
    tag.textContent = label;
    const text = document.createElement('span');
    text.className = 'snpc-act-guide-text';
    head.append(tag, text);
    const how = document.createElement('small');
    how.className = 'snpc-act-guide-how';
    how.hidden = true;
    el.append(head, how);
    let lastText = null;
    let lastHow = null;
    return {
        el,
        set(line, { how: howLine = '', step = -1 } = {}) {
            if (line !== lastText) { text.textContent = line; lastText = line; }
            if (howLine !== lastHow) { how.textContent = howLine; how.hidden = !howLine; lastHow = howLine; }
            stepEls.forEach((li, i) => { li.classList.toggle('is-now', i === step); li.classList.toggle('is-done', step >= 0 && i < step); });
        },
        get text() { return lastText || ''; },
    };
}

/**
 * The wording for the device in hand: a finger on a phone or tablet, a mouse and keys on a computer. Where the desktop wording says Space,
 * the player's own action button is named with it; `steer` are letters the game steers with (see action-button.js).
 */
export const pick = (phone, desktop, steer = '') => (touchDevice() ? phone : withAction(desktop, steer));
