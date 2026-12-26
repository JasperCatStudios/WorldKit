import { normalizeLife, normalizeLifeState, lifeLeft, lifeShot, lifeDrawPrompt, pictureFormat, LIFE_MODELS, LIFE_STYLE } from '../../src/phone-life-photos-core.js';

/**
 * Life photos (fork): draws them with the NanoGPT key saved in SillyTavern, through SillyTavern's own server, and keeps them as files in
 * user/images/worldkit-life. One at a time. The rules are in src/phone-life-photos-core.js.
 *
 * @param {{ settings: () => object, save: () => void, headers: () => object }} deps the phone's live settings (lifePhotos, lifeState)
 */
export const LIFE_FOLDER = 'worldkit-life';
const WAIT_MS = 120000;

export function createLifePhotos(deps) {
    const cfg = () => normalizeLife(deps.settings().lifePhotos);
    const state = () => normalizeLifeState(deps.settings().lifeState);
    const setState = (patch) => { deps.settings().lifeState = { ...state(), ...patch }; deps.save(); show(); };
    let show = () => {};
    let line = Promise.resolve();

    async function post(url, body) {
        const stop = new AbortController(); const timer = setTimeout(() => stop.abort(), WAIT_MS);
        try { return await fetch(url, { method: 'POST', headers: deps.headers(), body: JSON.stringify(body), signal: stop.signal }); } catch (e) {
            throw new Error(stop.signal.aborted ? 'NanoGPT took too long.' : 'SillyTavern could not be reached.');
        } finally { clearTimeout(timer); }
    }
    async function take(shot) {
        const c = cfg(); const s = state();
        if (!c.enabled) throw new Error('Life photos are off in the phone settings.');
        if (s.count >= c.perDay) throw new Error(`Today's ${c.perDay} life photos are used up.`);
        setState({ count: s.count + 1 });
        let used = true;   // a picture NanoGPT may have drawn counts, also when it was lost on the way
        try {
            const r = await post('/api/sd/nanogpt/generate', { model: c.model, prompt: lifeDrawPrompt(shot, c.style), width: 1024, height: 1024, resolution: '1024x1024', nImages: 1, showExplicitContent: false });
            used = r.ok;
            if (!r.ok) throw new Error(r.status === 400 ? 'SillyTavern has no NanoGPT key. Add one under API Connections, NanoGPT.' : 'NanoGPT drew nothing. Its pictures for today may be used up, or the service is busy.');
            const image = String((await r.json())?.image || ''); if (!image) throw new Error('NanoGPT sent no picture.');
            const format = pictureFormat(image);
            const kept = await post('/api/images/upload', { image, ch_name: LIFE_FOLDER, filename: `life-${Date.now().toString(36)}.${format}`, format });
            const name = kept.ok ? String((await kept.json())?.path || '').split(/[\\/]/).pop() : ''; if (!name) throw new Error('SillyTavern could not save the picture.');
            setState({ failAt: 0, why: '' });
            return `/user/images/${LIFE_FOLDER}/${encodeURIComponent(name)}`;
        } catch (e) { setState({ count: Math.max(0, state().count - (used ? 0 : 1)), failAt: Date.now(), why: e.message }); throw e; }
    }
    /** Draws what the words say and gives the file. Throws, in plain words, when it cannot. */
    function draw(words) {
        const shot = lifeShot(words); if (!shot) return Promise.reject(new Error('That is a picture of a person, which life photos do not draw.'));
        const next = line.then(() => take(shot)); line = next.catch(() => {}); return next;
    }

    function mountSettings(host) {
        if (!host) return;
        const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
        const put = (patch) => { deps.settings().lifePhotos = normalizeLife({ ...cfg(), ...patch }); deps.save(); show(); };
        const check = (id, text, key) => { const lab = el('label', 'checkbox_label'); const box = el('input'); box.type = 'checkbox'; box.id = id; box.checked = cfg()[key]; box.addEventListener('change', () => put({ [key]: box.checked })); lab.append(box, el('span', '', text)); return lab; };
        const field = (id, text, input) => { const wrap = el('div'); const lab = el('label', '', text); lab.htmlFor = input.id = id; input.classList.add('text_pole'); wrap.append(lab, input); return wrap; };
        const number = (id, text, min, max, key) => { const n = el('input'); n.type = 'number'; n.min = String(min); n.max = String(max); n.value = String(cfg()[key]); n.addEventListener('change', () => { put({ [key]: n.value }); n.value = String(cfg()[key]); }); return field(id, text, n); };
        const model = el('select'); for (const [id, name] of LIFE_MODELS) model.append(new Option(name, id)); model.value = cfg().model; model.addEventListener('change', () => put({ model: model.value }));
        const style = el('input'); style.type = 'text'; style.value = cfg().style; style.placeholder = LIFE_STYLE; style.addEventListener('change', () => put({ style: style.value }));
        const more = el('div'); const row = el('div', 'rph-row'); const row2 = el('div', 'rph-row'); const said = el('small', 'notes'); said.setAttribute('role', 'status');
        row.append(number('rph-life-day', 'At most a day', 1, 100, 'perDay'), number('rph-life-chance', 'Chance with each unprompted text, %', 0, 100, 'chance'));
        row2.append(field('rph-life-model', 'Picture model', model), field('rph-life-style', 'Look', style));
        const test = el('div', 'menu_button', 'Take a test photo'); const shown = el('div'); let busy = false; const buttons = el('div', 'rph-btnrow'); buttons.append(test);
        test.addEventListener('click', async () => {
            if (busy) return; busy = true; test.textContent = 'Drawing...';
            try { const file = await draw('a cup of tea and a half-eaten pastry on a windowsill, rain on the glass, a street with lamps behind it'); const img = el('img'); img.src = file; img.alt = 'The test photo'; img.style.cssText = 'max-width:220px;width:100%;border-radius:8px;margin-top:6px'; shown.replaceChildren(img); } catch { /* the line below says why */ }
            busy = false; test.textContent = 'Take a test photo';
        });
        more.append(check('rph-life-buzz', 'With posts on Buzz', 'buzz'), check('rph-life-texts', 'With texts they send by themselves', 'texts'), row, row2, buttons, said, shown);
        host.replaceChildren(el('div', 'rph-boxhead', 'Life photos'),
            el('small', 'notes', 'People share photos of what is around them: food, views, animals, things that broke. Never of people. NanoGPT draws them with your key, using only models its subscription includes (100 pictures a day at the time of writing). Without a subscription NanoGPT takes them from your balance.'),
            check('rph-life-on', 'Share life photos', 'enabled'), more);
        show = () => { const c = cfg(); const s = state(); more.style.display = c.enabled ? '' : 'none'; said.textContent = `${s.count} of ${c.perDay} taken today.${s.why ? ` The last one failed: ${s.why} The next one by itself comes within the hour at the earliest.` : ''}`; };
        show();
    }

    return {
        draw, mountSettings,
        /** How many may be taken now, with posts ('buzz') or texts. */
        left: (kind) => lifeLeft(deps.settings().lifePhotos, deps.settings().lifeState, kind),
        /** Whether this unprompted text comes with one. */
        roll: (rand = Math.random) => lifeLeft(deps.settings().lifePhotos, deps.settings().lifeState, 'texts') > 0 && rand() * 100 < cfg().chance,
    };
}
