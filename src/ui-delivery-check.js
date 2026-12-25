import { runRegexScript } from '../../../regex/engine.js';
import { getSettings, saveSettings } from './settings.js';
import { promptListAvailable } from './prompt-slot.js';
import { toneTable, toneInline } from './alltalk.js';
import { toneAt, speechFor, CHATTERBOX_TONES } from './tts-text.js';
import { engineOf, engineReadsAudioTags, engineTakesTone, engineActsOnTags, ENGINES } from './tts-engines.js';
import {
    DELIVERY_POSITIONS, DELIVERY_ROLES, normalizeDeliveryInject, describeDeliveryPlacement,
} from './delivery-core.js';
import { deliveryInject, deliveryStatus, applyDelivery, setDeliveryScriptOn } from './delivery.js';
import { DELIVERY_SCRIPT_IDS } from './delivery-core.js';
import { redrawWhenIdle } from './ui-edit-guard.js';

/**
 * Writing Rules, Delivery Tags (fork): where the instruction is injected, and a checker that shows
 * what the tags turn into at each step, so "is the regex doing anything" has an answer on screen.
 *
 * The checker runs the two regex scripts SillyTavern holds on a sample you can edit. A script that is
 * switched off in SillyTavern would pass the text through unchanged, so a copy with the switch on is
 * run, and the status line above says it is off.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const row = (labelText, control, hint) => {
    const wrap = el('div', 'sillynpc-setting-row');
    const label = el('label', '', labelText);
    if (hint) label.title = hint;
    wrap.append(label, control);
    return wrap;
};

function select(table, value, onChange) {
    const s = el('select', 'text_pole');
    for (const [k, v] of Object.entries(table)) s.append(new Option(v, k));
    s.value = value;
    s.addEventListener('change', () => onChange(s.value));
    return s;
}

function number(value, min, max, onChange) {
    const i = el('input', 'text_pole');
    i.type = 'number';
    i.min = String(min);
    i.max = String(max);
    i.value = String(value);
    i.addEventListener('change', () => onChange(Number(i.value)));
    return i;
}

/**
 * The injection controls: where, how far back, which role, order, or SillyTavern's prompt list.
 * @param {() => void} rerender when a choice changes which controls show
 * @param {() => void} [onChange] after any other change
 */
export function buildDeliveryPlacement(rerender, onChange) {
    const wrap = el('div', 'sillynpc-delivery-placement');
    const o = deliveryInject();
    const where = el('small', 'notes', describeDeliveryPlacement(o));
    const set = (patch, redraw = false) => {
        getSettings().deliveryInject = normalizeDeliveryInject({ ...deliveryInject(), ...patch });
        saveSettings();
        applyDelivery();
        where.textContent = describeDeliveryPlacement(deliveryInject());
        if (redraw) rerender(); else onChange?.();
    };

    if (promptListAvailable()) {
        const box = el('input');
        box.type = 'checkbox';
        box.checked = o.inList;
        box.addEventListener('change', () => set({ inList: box.checked }, true));
        const label = el('label', 'checkbox_label');
        label.append(box, el('span', '', "Manage In SillyTavern's Prompt List"));
        wrap.append(label);
    }
    if (!o.inList) {
        wrap.append(row('Where', select(DELIVERY_POSITIONS, o.position, v => set({ position: v }, true))));
        if (o.position === 'chat') wrap.append(row('Messages back', number(o.depth, 0, 100, v => set({ depth: v })), '0 is right after the newest message'));
        wrap.append(row('Role', select(DELIVERY_ROLES, o.role, v => set({ role: v }))));
    } else {
        wrap.append(row('Order', number(o.order, 0, 1000, v => set({ order: v })), 'Blocks at the same depth are sorted by this. The entry\'s position, depth and role are set in the prompt list.'));
    }
    wrap.append(where);
    return wrap;
}

/** Rebuilds regex output for display, keeping only text and the delivery <span>s. */
function safePreview(html) {
    const out = document.createDocumentFragment();
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
    const copy = (from, to) => {
        for (const node of from.childNodes) {
            if (node.nodeType === Node.TEXT_NODE) to.append(document.createTextNode(node.nodeValue));
            else if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'SPAN' && node.classList.contains('wk-tone')) {
                const span = el('span', 'wk-tone');
                span.dataset.tone = String(node.getAttribute('data-tone') || '').replace(/[^a-z0-9_-]/gi, '');
                copy(node, span);
                to.append(span);
            } else copy(node, to);
        }
    };
    copy(doc.body, out);
    return out;
}

const SAMPLE = 'She leaned in close. [whisper]"Stay quiet."[/whisper] Then, louder, [shout, urgent]"Run!"[/shout] He laughed. "Fine." Then, quietly: "I... [pause] don\'t know. [sighs] Really."';

/** What is on, what is installed and what is sent, with a button beside whatever can be switched here. */
function statusLines(again, onSaver) {
    const status = deliveryStatus();
    const lines = el('ul', 'sillynpc-delivery-status');
    const item = (ok, text) => { const li = el('li', '', `${ok ? 'Yes' : 'No'} - ${text}`); li.dataset.ok = ok ? '1' : '0'; lines.append(li); };
    item(status.enabled, status.enabled ? 'Delivery Tags is on, so the instruction is sent to the story model with each message' : 'Delivery Tags is off, so nothing is sent and the chat shows tags as written');
    const scriptSwitch = (id, entry) => {
        if (!entry.installed || entry.on || !status.enabled) return;   // off with the feature: its switch turns both on
        const toggle = el('button', 'menu_button', 'Turn on');
        toggle.type = 'button';
        toggle.style.marginLeft = '8px';
        toggle.addEventListener('click', () => {
            setDeliveryScriptOn(id, true);
            again();
        });
        lines.lastChild.append(toggle);
    };
    item(status.display.installed && status.display.on, status.display.installed
        ? `the display script is installed and ${status.display.on ? 'on' : 'switched off'} in the Regex list (it shows tagged lines styled)`
        : 'the display script is not installed yet (switching Delivery Tags on installs it)');
    scriptSwitch(DELIVERY_SCRIPT_IDS.display, status.display);
    item(status.inline.installed && status.inline.on, status.inline.installed
        ? `the standalone-tag script is installed and ${status.inline.on ? 'on' : 'switched off'} in the Regex list (it hides [pause], [sighs] and the like in the chat)`
        : 'the standalone-tag script is not installed yet (switching Delivery Tags on installs it)');
    scriptSwitch(DELIVERY_SCRIPT_IDS.inline, status.inline);
    item(status.saver.installed && status.saver.on, status.saver.installed
        ? `the context saver is ${status.saver.on ? 'on: tags (both kinds) and [sfx:] tags are hidden from older messages sent to the model' : 'off: older messages keep their tags when sent to the model'}`
        : 'the context saver is not installed yet');
    // The saver starts off; a button right on its line turns it on, so the answer is not elsewhere on the page.
    if (status.saver.installed) {
        const li = lines.lastChild;
        const toggle = el('button', 'menu_button', status.saver.on ? 'Turn off' : 'Turn on');
        toggle.type = 'button';
        toggle.style.marginLeft = '8px';
        toggle.addEventListener('click', () => {
            getSettings().deliverySaverOn = !status.saver.on;
            saveSettings();
            applyDelivery();
            again();
            onSaver?.();
        });
        li.append(toggle);
    }
    const engine = engineOf();
    item(engineActsOnTags(), `the voice engine (${ENGINES[engine]}) ${engineTakesTone() ? 'acts on the delivery tags it supports, and only those are offered to the story model' : engineReadsAudioTags() ? 'reads delivery tags' : 'does not read delivery tags: only the words are spoken'}`);
    return [lines, el('small', 'notes', status.enabled ? `The instruction is sent: ${describeDeliveryPlacement(status.inject)}` : 'The instruction is not sent while Delivery Tags is off.')];
}

/**
 * The checker: status, a sample, and what each step makes of it. `refresh` on the returned element reads the status again and
 * leaves the sample and its result alone.
 * @param {() => void} [onSaver] after the context saver was switched here
 */
export function buildDeliveryChecker(onSaver) {
    const wrap = el('div', 'sillynpc-delivery-check');
    const top = el('div');
    const refresh = () => top.replaceChildren(...statusLines(refresh, onSaver));
    refresh();
    wrap.refresh = () => redrawWhenIdle(top, refresh);
    wrap.append(top);

    const sample = el('textarea', 'text_pole');
    sample.rows = 3;
    sample.value = SAMPLE;
    sample.title = 'Edit this, or paste a reply, and press Check.';
    wrap.append(sample);

    const out = el('div', 'sillynpc-delivery-out');
    const engine = engineOf();
    const button = el('button', 'menu_button', 'Check');
    button.type = 'button';
    button.addEventListener('click', () => {
        out.replaceChildren();
        const text = sample.value;
        const s = deliveryStatus();
        const forced = (script) => (script ? { ...script, disabled: false } : null);

        const block = (title, content) => {
            const box = el('div', 'sillynpc-delivery-block');
            box.append(el('strong', '', title), content);
            out.append(box);
        };

        if (s.display.script) {
            // Both display scripts run in order: wrappers first, then the standalone tags.
            let html = runRegexScript(forced(s.display.script), text);
            if (s.inline.script) html = runRegexScript(forced(s.inline.script), html);
            const shown = el('div', 'sillynpc-delivery-shown');
            shown.append(safePreview(html));
            block(`In the chat${s.display.on ? '' : ' (the script is switched off, so the chat would show the tags as written)'}:`, shown);
            block('The page HTML those scripts make (a standalone tag becomes an empty wk-inline marker):', el('pre', 'snpc-hi-preview', html));
        } else {
            block('In the chat:', el('p', 'notes', 'Nothing yet: the display script is not installed.'));
        }
        if (s.saver.script) {
            const kept = runRegexScript(forced(s.saver.script), text);
            block(`Older messages sent to the model${s.saver.on ? '' : ' (the saver is off, so they are sent exactly as written)'}:`, el('pre', 'snpc-hi-preview', kept));
        }

        const table = toneTable();
        const inline = toneInline();
        const audio = engineReadsAudioTags() && getSettings().ttsToneTags !== false;
        const sent = [];
        for (const m of text.matchAll(/"([^"]+)"/g)) {
            const tone = toneAt(text, m.index, table, inline);
            const beside = engineTakesTone() && getSettings().ttsToneTags !== false && CHATTERBOX_TONES.includes(tone) ? `(${tone}) ` : '';
            sent.push(beside + speechFor(m[1], { tone, table, audioTags: audio, inline }));
        }
        block(`Sent to the voice (${ENGINES[engine]}${audio || (engineTakesTone() && getSettings().ttsToneTags !== false) ? ', tags on' : ', tags off'}):`, el('pre', 'snpc-hi-preview', sent.join('\n') || 'No quoted speech in the sample.'));
    });
    wrap.append(button, out);
    return wrap;
}
