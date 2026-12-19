import { getRequestHeaders } from '../../../../../script.js';
import { saveBase64AsFile } from '../../../../utils.js';
import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { activeCombatType, genericClasses } from './combat-access.js';
import {
    artSettings, saveArtSettings, loadArtIndex, artIndex, artFiles, artIgnored, artStatus, availableSounds, previewArt, primeArt,
} from './combat-art.js';
import {
    ART_FOLDER, ART_KINDS, ART_KIND_LABELS, ANYONE, DEFAULT_KIND_SOUNDS, SPEEDS, artSlug, artFileStem, nextVariant, hintedSound,
} from './combat-art-core.js';

import { PRODUCT_NAME } from './constants.js';

/**
 * Modules, Combat, Art (fork): the combat art switches, adding a picture (saved under the right name, so no file has to
 * be renamed by hand), the pictures found, each with its sound and a Play button, and the sound of each moment.
 * The rules are in combat-art-core.js.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const check = (labelText, value, onChange, hint) => {
    const label = el('label', 'checkbox_label');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = value;
    box.addEventListener('change', () => onChange(box.checked));
    label.append(box, el('span', '', labelText));
    if (hint) label.title = hint;
    return label;
};

const field = (labelText, control, hint) => {
    const wrap = el('div', 'sillynpc-combat-field');
    const label = el('label', '', labelText);
    if (hint) label.title = hint;
    wrap.append(label, control);
    return wrap;
};

/** A sound list: the first option is the default (named), then silence, then every sound by group. */
function soundSelect(sounds, value, defaultName, onChange) {
    const select = el('select', 'text_pole');
    select.append(new Option(defaultName ? `Default (${defaultName.replace(/_/g, ' ')})` : 'Default (none)', ''));
    select.append(new Option('No sound', 'none'));
    const groups = new Map();
    for (const [name, info] of sounds) {
        const g = info.group || 'Sounds';
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(name);
    }
    for (const [g, names] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const og = el('optgroup');
        og.label = g;
        for (const n of names.sort()) og.append(new Option(n.replace(/_/g, ' '), n));
        select.append(og);
    }
    if (value && value !== 'none' && !sounds.has(value)) select.append(new Option(`${value.replace(/_/g, ' ')} (not in the sound maps)`, value));
    select.value = value || '';
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

/** Everyone a picture can be for: Anyone, the characters, the persona, and this world's generic enemy classes. */
function whoChoices() {
    const names = [];
    try { const me = getContext()?.name1; if (me) names.push(me); } catch { /* no persona */ }
    for (const c of getSettings().characters || []) if (c?.name) names.push(c.name);
    const type = activeCombatType();
    try { for (const g of genericClasses(type?.id) || []) if (g?.name) names.push(g.name); } catch { /* none */ }
    const seen = new Set();
    return names.filter(n => { const k = artSlug(n); if (!k || seen.has(k)) return false; seen.add(k); return true; })
        .sort((a, b) => a.localeCompare(b));
}

/** What a picture can be for: the six moments, then the world's abilities and actions, then its named weapons. */
function whatChoices() {
    const type = activeCombatType();
    const abilities = (type?.abilities || []).map(a => a.label).filter(Boolean);
    const actions = (type?.actions || []).map(a => a.label).filter(Boolean);
    return { abilities: [...new Set(abilities)].sort(), actions: [...new Set(actions)].sort() };
}

function readFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('Could not read the file.'));
        reader.readAsDataURL(file);
    });
}

async function savePicture(file, whoName, what) {
    const data = await readFile(file);
    const m = /^data:image\/([a-z0-9+.-]+);base64,(.+)$/i.exec(data);
    if (!m) throw new Error('That file is not a picture.');
    const raw = m[1].toLowerCase();
    const format = raw === 'jpeg' ? 'jpg' : raw.replace(/\+.*$/, '');
    if (!['webp', 'png', 'gif', 'jpg', 'avif'].includes(format)) throw new Error(`${format} pictures are not used; save it as webp, png, gif or jpg.`);
    await loadArtIndex(true);
    const stem = artFileStem(whoName, what, nextVariant(artIndex(), whoName, what));
    const saved = await saveBase64AsFile(m[2], ART_FOLDER, stem, format);
    if (!saved) throw new Error('SillyTavern did not save the picture.');
    return `${stem}.${format}`;
}

async function deletePicture(url) {
    const response = await fetch('/api/images/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ path: decodeURIComponent(url).replace(/^\//, '') }),
    });
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
}

/**
 * @param {HTMLElement} host
 * @param {() => void} rerender redraws the Combat tab
 */
export function renderCombatArt(host, rerender) {
    const cfg = artSettings();
    const set = (patch) => { Object.assign(artSettings(), patch); saveArtSettings(); };

    host.append(el('h4', 'sillynpc-combat-heading', 'Combat art'));
    host.append(el('p', 'notes',
        'A picture plays over the fight when someone attacks, lands a critical hit, is hurt, defends, evades or protects a friend, '
        + 'or uses an ability that has its own picture. Each one plays with a sound from the sound maps. A moment that has no picture '
        + 'shows nothing and plays nothing, so a fight without art is just as it was. Tap a picture to skip it.'));

    host.append(check('Show Combat Art In Fights', cfg.enabled, (v) => set({ enabled: v })));
    host.append(check('Play A Sound With Each Picture', cfg.sound, (v) => set({ sound: v }),
        'The sound effects volume (Writing Rules, Sound Effects) is used. The sounds work whether or not the [sfx] chips are on.'));
    host.append(check('Also In Fights You Watch', cfg.watched, (v) => set({ watched: v })));
    const speed = el('select', 'text_pole');
    for (const s of Object.keys(SPEEDS)) speed.append(new Option(s[0].toUpperCase() + s.slice(1), s));
    speed.value = cfg.speed;
    speed.addEventListener('change', () => set({ speed: speed.value }));
    host.append(field('Speed', speed));

    const where = el('div', 'sillynpc-combat-art-where');
    where.append(el('p', 'notes', `Pictures are kept in your SillyTavern data at data/<your user>/user/images/${ART_FOLDER}/. `
        + 'Add them here, or copy files there named WHO.WHAT.webp (png, gif and jpg work too):'));
    const examples = el('ul', 'notes sillynpc-combat-art-examples');
    for (const line of [
        'Reina.attack.webp, Reina.crit.webp, Reina.hurt.webp, Reina.defend.webp, Reina.evade.webp, Reina.protect.webp',
        'Reina.Bolganone.webp: shown instead of her attack picture whenever she uses Bolganone',
        'any.Bolganone.webp: anyone who uses Bolganone; any.hurt.webp: anyone who is hurt',
        'Reina.attack.2.webp: a second attack picture, one of the two is picked each time',
        'A generic enemy uses its class name: Brigand.attack.webp',
    ]) examples.append(el('li', '', line));
    where.append(examples);
    host.append(where);

    const status = el('p', 'notes', artStatus());
    const list = el('div', 'sillynpc-combat-art-list');
    const kinds = el('div', 'sillynpc-combat-art-kinds');

    // Adding a picture: who, what, the file. It is saved under the name the fight looks for.
    const add = el('div', 'sillynpc-combat-art-add');
    add.append(el('div', 'sillynpc-combat-heading', 'Add a picture'));
    const who = el('select', 'text_pole');
    who.append(new Option('Anyone', ANYONE));
    for (const n of whoChoices()) who.append(new Option(n, n));
    const what = el('select', 'text_pole');
    const moments = el('optgroup');
    moments.label = 'Moments';
    for (const k of ART_KINDS) moments.append(new Option(ART_KIND_LABELS[k], k));
    what.append(moments);
    const { abilities, actions } = whatChoices();
    for (const [label, names] of [['Abilities', abilities], ['Actions and weapons', actions]]) {
        if (!names.length) continue;
        const og = el('optgroup');
        og.label = label;
        for (const n of names) og.append(new Option(n, n));
        what.append(og);
    }
    what.append(new Option('Another name (type it)...', '__typed'));
    const typed = el('input', 'text_pole');
    typed.placeholder = 'An ability, weapon or action name, e.g. Killing Edge';
    typed.style.display = 'none';
    what.addEventListener('change', () => { typed.style.display = what.value === '__typed' ? '' : 'none'; });
    const fileIn = el('input');
    fileIn.type = 'file';
    fileIn.accept = 'image/webp,image/png,image/gif,image/jpeg,image/avif';
    const save = el('button', 'menu_button', 'Add the picture');
    save.type = 'button';
    save.addEventListener('click', async () => {
        const whatName = what.value === '__typed' ? typed.value.trim() : what.value;
        const file = fileIn.files?.[0];
        if (!whatName || !artSlug(whatName)) { toastr.warning('Pick or type what the picture is for.', PRODUCT_NAME); return; }
        if (!file) { toastr.warning('Pick a picture file first.', PRODUCT_NAME); return; }
        save.disabled = true;
        try {
            const name = await savePicture(file, who.value, whatName);
            toastr.success(`Saved as ${name}.`, PRODUCT_NAME);
            await loadArtIndex(true);
            rerender?.();
        } catch (err) {
            toastr.error(err.message || String(err), PRODUCT_NAME);
        } finally {
            save.disabled = false;
        }
    });
    add.append(field('For', who), field('When', what), typed, field('Picture', fileIn), save);
    host.append(add);

    const reload = el('button', 'menu_button', 'Read the folder again');
    reload.type = 'button';
    reload.addEventListener('click', async () => { await loadArtIndex(true); rerender?.(); });
    host.append(el('div', 'sillynpc-combat-heading', 'Pictures'), status, reload, list);
    host.append(el('div', 'sillynpc-combat-heading', 'Sound of each moment'), kinds);

    (async () => {
        await loadArtIndex(false);
        const sounds = await availableSounds();
        status.textContent = artStatus() + (sounds.size ? '' : ' No sound maps were found, so pictures will play without sound (install the Content Kit).');
        drawList(list, sounds, rerender);
        drawKinds(kinds, sounds);
        if (artIgnored().length) {
            list.append(el('p', 'notes', `Not used (not named WHO.WHAT.ext): ${artIgnored().slice(0, 12).join(', ')}${artIgnored().length > 12 ? '...' : ''}`));
        }
    })().catch(err => { status.textContent = `Could not read the pictures: ${err.message || err}`; });
}

function drawList(list, sounds, rerender) {
    list.replaceChildren();
    const files = artFiles();
    if (!files.length) {
        list.append(el('p', 'notes', 'No pictures yet. Until there are, fights show and play nothing extra.'));
        return;
    }
    const s = artSettings();
    const groups = new Map();
    for (const f of files) {
        const key = f.who;
        if (!groups.has(key)) groups.set(key, { name: f.who === ANYONE ? 'Anyone' : f.whoName, files: [] });
        groups.get(key).files.push(f);
    }
    const order = [...groups.entries()].sort((a, b) => (a[0] === ANYONE) - (b[0] === ANYONE) || a[1].name.localeCompare(b[1].name));
    for (const [, group] of order) {
        const box = el('div', 'sillynpc-combat-art-person');
        box.append(el('div', 'sillynpc-combat-art-name', group.name));
        const row = el('div', 'sillynpc-combat-art-row');
        for (const f of group.files.sort((a, b) => (ART_KINDS.indexOf(a.what) + 1 || 99) - (ART_KINDS.indexOf(b.what) + 1 || 99) || a.what.localeCompare(b.what) || a.variant - b.variant)) {
            const card = el('div', 'sillynpc-combat-art-card');
            const img = el('img');
            img.src = f.url;
            img.alt = f.file;
            img.loading = 'lazy';
            const isKind = ART_KINDS.includes(f.what);
            const label = `${isKind ? ART_KIND_LABELS[f.what] : f.whatName}${f.variant > 1 ? ` ${f.variant}` : ''}`;
            card.append(img, el('div', 'sillynpc-combat-art-what', label));
            card.title = f.file;
            const pickKey = `${f.who}|${f.what}`;
            const kind = isKind ? f.what : 'attack';
            const fallback = (!isKind && hintedSound([f.what], kind)) || s.kindSounds[kind] || DEFAULT_KIND_SOUNDS[kind];
            card.append(soundSelect(sounds, s.picks[pickKey] || '', sounds.has(fallback) ? fallback : '', (v) => {
                const picks = { ...artSettings().picks };
                if (v) picks[pickKey] = v; else delete picks[pickKey];
                Object.assign(artSettings(), { picks });
                saveArtSettings();
            }));
            const buttons = el('div', 'sillynpc-combat-art-buttons');
            const play = el('button', 'menu_button', 'Play');
            play.type = 'button';
            play.addEventListener('click', () => previewArt(f));
            const del = el('button', 'menu_button', 'Delete');
            del.type = 'button';
            del.addEventListener('click', async () => {
                if (!confirm(`Delete ${f.file} from user/images/${ART_FOLDER}/?`)) return;
                try {
                    await deletePicture(f.url);
                    await loadArtIndex(true);
                    rerender?.();
                } catch (err) {
                    toastr.error(`Could not delete it: ${err.message || err}`, PRODUCT_NAME);
                }
            });
            buttons.append(play, del);
            card.append(buttons);
            row.append(card);
        }
        box.append(row);
        list.append(box);
    }
    primeArt(order.map(([, g]) => g.name)).catch(() => {});
}

function drawKinds(host, sounds) {
    host.replaceChildren();
    host.append(el('p', 'notes', 'Used when a picture has no sound picked of its own. An ability whose name says what it is (fire, thunder, '
        + 'bow, lance, heal...) gets a sound that fits before these.'));
    const s = artSettings();
    for (const kind of ART_KINDS) {
        const def = DEFAULT_KIND_SOUNDS[kind];
        host.append(field(ART_KIND_LABELS[kind], soundSelect(sounds, s.kindSounds[kind] || '', sounds.has(def) ? def : '', (v) => {
            const kindSounds = { ...artSettings().kindSounds };
            if (v) kindSounds[kind] = v; else delete kindSounds[kind];
            Object.assign(artSettings(), { kindSounds });
            saveArtSettings();
        })));
    }
}
