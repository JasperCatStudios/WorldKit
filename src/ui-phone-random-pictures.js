import { normalizeRandomPictures, randomReady, POOL_MAX } from './phone-random-pictures-core.js';

/**
 * "Send generated pictures", in the phone settings (fork). Off by default. With it on, an unprompted text
 * may come with a picture the phone draws just then, after the picture connection has passed a check.
 * On ComfyUI the picture is drawn by one workflow picked at random from the ticked pool; a workflow
 * marked NSFW is only picked for a character whose NSFW switch is on.
 *
 * The phone owns its settings object and its save, so both are handed in.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * @param {HTMLElement} host an empty box in the phone settings
 * @param {object} phone the phone's live settings object
 * @param {() => void} save the phone's saveSettings
 * @param {{ mode: () => string, drawing: () => boolean, ready: () => boolean, listWorkflows: () => Promise<string[]> }} hooks
 */
export function mountRandomPictures(host, phone, save, hooks) {
    if (!host) return;
    phone.randomPictures = normalizeRandomPictures(phone.randomPictures);
    const cfg = () => phone.randomPictures;
    const put = (patch) => { phone.randomPictures = normalizeRandomPictures({ ...cfg(), ...patch }); save(); };

    host.replaceChildren();
    host.append(el('div', 'rph-boxhead', 'Generated pictures'));

    const label = el('label', 'checkbox_label');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = cfg().enabled;
    label.append(box, el('span', '', 'Send generated pictures'));
    host.append(label);
    host.append(el('small', 'notes', 'Characters can send a picture drawn just then with an unprompted text. It starts only after the picture connection passed a check, and a picture that fails to draw turns it off until the next passed check. Every picture is kept in the character\'s WorldKit gallery.'));

    const status = el('small', 'notes wk-random-status');
    host.append(status);

    const row = el('div', 'rph-row');
    const field = (id, text, min, max, key) => {
        const wrap = el('div');
        const lab = el('label', '', text);
        lab.htmlFor = id;
        const input = el('input', 'text_pole');
        input.type = 'number';
        input.id = id;
        input.min = String(min);
        input.max = String(max);
        input.value = String(cfg()[key]);
        input.addEventListener('change', () => { put({ [key]: input.value }); input.value = String(cfg()[key]); });
        wrap.append(lab, input);
        return { wrap, input };
    };
    const chance = field('rph-rnd-chance', 'Chance with each unprompted text, %', 0, 100, 'chance');
    const perDay = field('rph-rnd-day', 'At most, per character each day', 1, 20, 'perDay');
    row.append(chance.wrap, perDay.wrap);
    host.append(row);

    const poolBox = el('div', 'wk-random-pool');
    host.append(poolBox);

    let drawing = 0;
    const drawPool = async () => {
        const mine = ++drawing;
        poolBox.replaceChildren();
        if (hooks.mode() !== 'comfy') return;
        let files = [];
        try { files = (await hooks.listWorkflows()).filter(f => /\.json$/i.test(f)); } catch { files = []; }
        // Two draws close together (the drawer opening and closing) listed every workflow twice.
        if (mine !== drawing) return;
        poolBox.append(el('div', 'rph-boxhead', 'ComfyUI workflows to pick from'));
        poolBox.append(el('small', 'notes', 'One ticked workflow is picked at random for each picture. Tick NSFW on a workflow that draws NSFW pictures: it is only picked for characters whose NSFW switch is on, and its pictures are marked NSFW in the gallery. With none ticked, the phone\'s own workflows are used and the pictures are marked SFW. A workflow with no prompt input is not used.'));
        const inPool = new Map(cfg().pool.map(w => [w.file, w]));
        // a ticked workflow that is no longer on disk still shows, so it can be unticked
        for (const f of inPool.keys()) if (!files.includes(f)) files.push(f);
        if (!files.length) { poolBox.append(el('small', 'notes', 'No saved workflows found in SillyTavern\'s workflow folder.')); return; }
        const list = el('div', 'wk-random-list');
        for (const file of files.sort((a, b) => a.localeCompare(b))) {
            const line = el('div', 'rph-row');
            const use = el('input');
            use.type = 'checkbox';
            use.checked = inPool.has(file);
            const nsfw = el('input');
            nsfw.type = 'checkbox';
            nsfw.checked = inPool.get(file)?.nsfw === true;
            nsfw.disabled = !use.checked;
            const useLab = el('label', 'checkbox_label');
            useLab.append(use, el('span', '', file.replace(/\.json$/i, '')));
            const nsfwLab = el('label', 'checkbox_label');
            nsfwLab.append(nsfw, el('span', '', 'NSFW'));
            const change = () => {
                const rest = cfg().pool.filter(w => w.file !== file);
                if (use.checked && rest.length >= POOL_MAX) { use.checked = false; toastr?.warning?.(`The pool holds at most ${POOL_MAX} workflows.`); return; }
                put({ pool: use.checked ? [...rest, { file, nsfw: nsfw.checked }] : rest });
                nsfw.disabled = !use.checked;
                if (!use.checked) nsfw.checked = false;
            };
            use.addEventListener('change', change);
            nsfw.addEventListener('change', change);
            line.append(useLab, nsfwLab);
            list.append(line);
        }
        poolBox.append(list);
    };

    const sync = () => {
        chance.input.disabled = perDay.input.disabled = !cfg().enabled;
        const r = randomReady({ cfg: cfg(), check: phone.imageCheck, mode: hooks.mode(), drawing: hooks.drawing(), ready: hooks.ready() });
        status.textContent = r.ok ? 'Ready: the picture connection passed its last check.' : r.why;
    };
    box.addEventListener('change', () => { put({ enabled: box.checked }); sync(); });
    // the box is drawn once; the status and the workflow list are brought up to date when the settings open
    host.wkStatus = sync;
    host.wkRefresh = () => { sync(); drawPool(); };
    sync();
    drawPool();
}
