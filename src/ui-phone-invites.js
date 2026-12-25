import { normalizeInvites } from './phone-invites-core.js';

/**
 * The phone settings box for invites by text (fork): how they come (off, only when asked, every so often, at random), what
 * they may ask for, and a button that asks for one now. The rules are in phone-invites-core.js.
 *
 * The phone owns its settings object and its save, so both are handed in, as for the gallery boxes.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const MODE_WORDS = [
    ['random', 'At random'],
    ['every', 'Every so often'],
    ['manual', 'Only when I ask'],
    ['off', 'Off'],
];

/**
 * @param {HTMLElement} host an empty box in the phone settings
 * @param {object} phone the phone's live settings object
 * @param {() => void} save the phone's saveSettings
 * @param {{ sendNow: () => Promise<{ ok: boolean, why?: string, name?: string }> }} actions
 */
export function mountInvites(host, phone, save, { sendNow }) {
    if (!host) return;
    phone.invites = normalizeInvites(phone.invites);
    const cfg = () => phone.invites;
    const set = (patch) => { phone.invites = normalizeInvites({ ...cfg(), ...patch }); save(); sync(); };
    host.replaceChildren();
    host.append(el('div', 'rph-boxhead', 'Invites and mission requests'));
    host.append(el('small', 'notes', 'People text you to do an activity together, or ask you along on a mission, with Accept and Not now under the text. They are people you texted, did an activity with or saw in the story lately, and, with Cognition\'s circles on, people in a circle with you who think well of you. Needs Activities on and a chat open. With Explore on, a text can carry a pin of the place to meet.'));

    const modeLabel = el('label', '', 'How they come');
    modeLabel.htmlFor = 'rph-inv-mode';
    const mode = el('select', 'text_pole');
    mode.id = 'rph-inv-mode';
    for (const [value, text] of MODE_WORDS) { const o = el('option', '', text); o.value = value; mode.append(o); }
    mode.value = cfg().mode;
    mode.addEventListener('change', () => set({ mode: mode.value }));
    host.append(modeLabel, mode);
    const modeNote = el('small', 'notes');
    host.append(modeNote);

    const number = (id, text, min, max, key) => {
        const wrap = el('div');
        const lab = el('label', '', text);
        lab.htmlFor = id;
        const input = el('input', 'text_pole');
        input.type = 'number'; input.id = id; input.min = String(min); input.max = String(max);
        input.value = String(cfg()[key]);
        input.addEventListener('change', () => { set({ [key]: input.value }); input.value = String(cfg()[key]); });
        wrap.append(lab, input);
        return { wrap, input };
    };
    const every = number('rph-inv-every', 'One every, minutes', 10, 10080, 'everyMinutes');
    const random = number('rph-inv-random', 'About one every, minutes on average', 10, 10080, 'randomMinutes');
    const perDay = number('rph-inv-day', 'At most a day', 1, 20, 'perDay');
    const days = number('rph-inv-days', 'Lately means the last, days', 1, 60, 'recentDays');
    const row1 = el('div', 'rph-row'); row1.append(every.wrap, random.wrap, perDay.wrap);
    const row2 = el('div', 'rph-row'); row2.append(days.wrap);
    host.append(row1, row2);

    const tick = (key, text) => {
        const label = el('label', 'checkbox_label');
        const box = el('input'); box.type = 'checkbox'; box.checked = cfg()[key];
        box.addEventListener('change', () => set({ [key]: box.checked }));
        label.append(box, el('span', '', text));
        host.append(label);
        return box;
    };
    tick('activities', 'Invites to activities');
    tick('missions', 'Mission requests (needs a world with missions and your sheet)');
    tick('pins', 'A map pin of where to meet, when Explore is on');
    tick('circles', 'People in a circle with you, when Cognition\'s circles are on');

    const row = el('div', 'rph-btnrow');
    const now = el('div', 'menu_button', 'Send one now');
    now.setAttribute('role', 'button'); now.tabIndex = 0;
    const result = el('small', 'notes');
    const go = async () => {
        if (now.classList.contains('disabled')) return;
        now.classList.add('disabled');
        result.textContent = 'Asking...';
        try {
            const r = await sendNow();
            result.textContent = r.ok ? `${r.name} texted you.` : (r.why || 'Nobody could write just now.');
        } catch (err) { result.textContent = String(err?.message || err); } finally { now.classList.remove('disabled'); }
    };
    now.addEventListener('click', go);
    now.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void go(); } });
    row.append(now);
    host.append(row, result);

    function sync() {
        const m = cfg().mode;
        every.wrap.hidden = m !== 'every';
        random.wrap.hidden = m !== 'random';
        perDay.wrap.hidden = m === 'off' || m === 'manual';
        modeNote.textContent = {
            random: 'They come at random, about as often as set here on average. Quiet hours count.',
            every: 'One comes each time this many minutes have passed: minutes of the story when it keeps a clock, else real ones. Quiet hours count.',
            manual: 'None come by themselves. Ask for one with "Ask for plans" in the phone\'s magic wand menu (the open contact writes), the button below, or /phone-invite.',
            off: 'None come, and none can be asked for.',
        }[m];
        now.hidden = m === 'off';
    }
    sync();
}
