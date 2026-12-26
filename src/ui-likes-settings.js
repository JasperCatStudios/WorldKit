import { LIKES_POSITIONS, LIKES_ROLES, PROMPT_PER_KIND } from './likes-core.js';
import { currentLikesText, likesSettings, saveLikesSettings } from './likes-inject.js';
import { sceneFold, offLine } from './ui-scene-fold.js';

/** Where likes and dislikes are sent (fork): the ticks, on every Likes tab and under Writing Rules, and there also the place in the prompt. */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const PLACES = [['story', 'The main story', 'Whoever is in the scene.'], ['phone', 'Phone texts', 'Whoever is texting you.'], ['buzz', 'Buzz', 'Whoever posts or replies.']];

/** The three ticks. `all` adds the main switch in front (the Writing Rules card has that one in its header). */
export function buildLikesPlaces({ all = false } = {}) {
    const wrap = el('div', 'snpc-likes-places');
    const boxes = [];
    const tick = (key, label, title) => {
        const l = el('label', 'checkbox_label');
        const box = el('input');
        box.type = 'checkbox';
        box.checked = likesSettings()[key];
        box.dataset.likes = key;
        box.addEventListener('change', () => { saveLikesSettings({ [key]: box.checked }); dim(); });
        l.title = title;
        l.append(box, el('span', '', label));
        wrap.append(l);
        return box;
    };
    const dim = () => { for (const b of boxes) b.disabled = !likesSettings().enabled; };
    if (all) tick('enabled', 'Send likes to the AI', 'Off: nothing is sent to the story, texts or Buzz. Activities use them either way.');
    for (const p of PLACES) boxes.push(tick(...p));
    dim();
    return wrap;
}

/** The inside of the Writing Rules card. */
export function buildLikesSettings(redraw) {
    const wrap = el('div');
    const s = likesSettings();
    wrap.append(el('p', 'notes', 'What a character likes and dislikes, their favourite meal, how they take feedback and the note, all from the Likes tab of their profile. '
        + `Up to ${PROMPT_PER_KIND} of each kind are sent for each person. Somebody with nothing set adds nothing. Activities use them either way.`));
    if (!s.enabled) wrap.append(offLine('Off: likes go to no story, text or Buzz post. The settings are used once you switch this on.'));
    wrap.append(el('div', 'sillynpc-setting-label', 'Send them to'), buildLikesPlaces());

    const row = (label, control) => { const r = el('div', 'sillynpc-setting-row'); const l = el('label', 'sillynpc-setting-label', label); control.setAttribute('aria-label', label); r.append(l, control); return r; };
    const pick = (table, value, onChange) => {
        const c = el('select', 'text_pole');
        for (const [k, v] of Object.entries(table)) c.append(new Option(v, k));
        c.value = value;
        c.addEventListener('change', () => onChange(c.value));
        return c;
    };
    const place = sceneFold('writing/likes/place', 'Where it goes in the prompt', { inner: true });
    place.body.append(row('Where', pick(LIKES_POSITIONS, s.position, (v) => { saveLikesSettings({ position: v }); redraw?.(); })));
    if (s.position === 'chat') {
        const depth = el('input', 'text_pole');
        depth.type = 'number'; depth.min = '0'; depth.max = '50'; depth.style.width = '6em';
        depth.value = String(s.depth);
        depth.addEventListener('change', () => { saveLikesSettings({ depth: depth.value === '' ? undefined : Number(depth.value) }); depth.value = String(likesSettings().depth); });
        place.body.append(row('Messages back', depth));
    }
    place.body.append(row('Role', pick(LIKES_ROLES, s.role, (v) => saveLikesSettings({ role: v }))));
    wrap.append(place.box);

    const preview = el('button', 'menu_button', 'Preview what the story would be sent now');
    preview.type = 'button';
    const out = el('pre', 'snpc-likes-preview');
    out.hidden = true;
    preview.addEventListener('click', () => { out.textContent = currentLikesText() || 'Nothing: nobody in the scene right now has likes or dislikes set.'; out.hidden = false; });
    wrap.append(preview, out);
    return wrap;
}
