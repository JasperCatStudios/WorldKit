import {
    soundSettings, saveSoundSettings, applySfxPrompt, loadSoundMap, loadedMap, mapStatus, effectiveMapUrl, playSound, SOUND_MAP_EVENT,
} from './sound-runtime.js';
import { sceneFold, offLine } from './ui-scene-fold.js';
import { SOUND_ROLES, DEFAULT_SFX_PROMPT, sfxPromptText, roughTokens } from './sound-core.js';

/** The switch in the header of the card. */
export const soundOn = () => soundSettings().enabled;
export function setSoundOn(on) {
    soundSettings().enabled = on;
    saveSoundSettings();
    applySfxPrompt();
    if (on) loadSoundMap(true);
}

/**
 * Writing Rules, Sound Effects (fork): a switch that lets the story model write [sfx:name] and shows each as a tappable chip,
 * where the sound map comes from, the volume, and the words the model is told. Text boxes save as typed and nothing
 * redraws while typing.
 *
 * @param {() => void} rerender redraws the Writing Rules tab (used when a choice changes which controls show)
 * @returns {HTMLElement}
 */
export function buildSoundSettings(rerender) {
    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const row = (labelText, control, hint) => {
        const wrap = el('div', 'sillynpc-setting-row');
        const label = el('label', 'sillynpc-setting-label', hint ? `${labelText} ⓘ` : labelText);
        if (hint) { label.title = hint; control.title = hint; }
        wrap.append(label, control);
        return wrap;
    };
    const check = (labelText, value, onChange) => {
        const label = el('label', 'checkbox_label');
        const box = el('input');
        box.type = 'checkbox';
        box.checked = value;
        box.addEventListener('change', () => onChange(box.checked));
        label.append(box, el('span', '', labelText));
        return label;
    };

    const wrap = el('div', 'sillynpc-sound-settings');
    const cfg = soundSettings();
    const set = (patch, redraw = false) => {
        Object.assign(soundSettings(), patch);
        saveSoundSettings();
        applySfxPrompt();
        if (redraw) rerender?.();
    };

    if (!cfg.enabled) wrap.append(offLine('Off: no chips are shown and the model is told nothing about sounds. The settings below are used once you switch it on.'));

    const status = el('p', 'notes', mapStatus());
    const cost = el('small', 'notes');
    const showCost = () => {
        const sent = sfxPromptText(soundSettings(), loadedMap());
        cost.textContent = sent ? `About ${roughTokens(sent)} tokens are sent with every reply (the instruction and the sound list).` : 'Nothing is sent until a sound map is loaded.';
    };
    const refreshStatus = () => { status.textContent = mapStatus(); showCost(); };
    // Every time a map loads, for as long as this card is on the page.
    const onMap = () => { if (status.isConnected) refreshStatus(); else document.removeEventListener(SOUND_MAP_EVENT, onMap); };
    if (cfg.enabled) {
        document.addEventListener(SOUND_MAP_EVENT, onMap);
        loadSoundMap().then(refreshStatus, refreshStatus);
        wrap.append(status);
    }
    const chosen = cfg.packs.flatMap(p => p.groups);
    if (chosen.length) wrap.append(el('p', 'notes', `Added from the sound library: ${chosen.join(', ')}. Change them with Update on it in the Content Kit.`));

    const url = el('input', 'text_pole');
    url.type = 'text';
    url.placeholder = effectiveMapUrl();
    url.value = cfg.mapUrl;
    url.addEventListener('change', () => { set({ mapUrl: url.value.trim() }); if (soundSettings().enabled) loadSoundMap(true).then(refreshStatus, refreshStatus); });
    wrap.append(row('Sound map address', url, 'Leave empty to use the Content Kit sound pack. A path on this server (for example /user/files/mysounds/map.json) or a full address; the audio files sit beside the map.'));

    const volume = el('input', 'text_pole');
    volume.type = 'number'; volume.min = '0'; volume.max = '100'; volume.step = '5'; volume.style.width = '6em';
    volume.value = String(Math.round(cfg.volume * 100));
    volume.addEventListener('change', () => set({ volume: Math.min(100, Math.max(0, Number(volume.value) || 0)) / 100 }));
    wrap.append(row('Volume (%)', volume));

    wrap.append(check('Play A New Reply\'s Sounds By Themselves (Your Browser May Wait For A Tap On The Page First)', cfg.auto, v => set({ auto: v })));

    const test = el('button', 'menu_button', 'Play a sound');
    test.type = 'button';
    test.addEventListener('click', async () => {
        const map = loadedMap();
        const names = map ? [...map.sounds.values()].filter(s => !s.loop).map(s => s.key) : [];
        if (!names.length) { toastr.info('No sounds are loaded yet.', 'Worldkit'); return; }
        if (!await playSound(names[Math.floor(Math.random() * names.length)])) toastr.info('The browser would not play it. Tap the page and try again.', 'Worldkit');
    });
    if (cfg.enabled) wrap.append(test);

    wrap.append(check('Tell The Story Model The Sound Names', cfg.promptOn, v => set({ promptOn: v }, true)));

    const place = sceneFold('writing/sounds/place', 'Where it goes in the prompt', { inner: true });
    place.body.append(row('Messages back', (() => {
        const i = el('input', 'text_pole');
        i.type = 'number'; i.min = '0'; i.max = '100'; i.style.width = '6em'; i.value = String(cfg.depth);
        i.addEventListener('change', () => set({ depth: Number(i.value) }));
        return i;
    })(), '0 is right after the newest message'));
    const role = el('select', 'text_pole');
    for (const [k, v] of Object.entries(SOUND_ROLES)) role.append(new Option(v, k));
    role.value = cfg.role;
    role.addEventListener('change', () => set({ role: role.value }));
    place.body.append(row('Role', role));

    const text = el('textarea', 'text_pole');
    text.rows = 6;
    text.maxLength = 4000;
    text.value = cfg.text || DEFAULT_SFX_PROMPT;
    showCost();
    text.addEventListener('input', () => {
        const v = text.value.trim();
        set({ text: v && v !== DEFAULT_SFX_PROMPT ? text.value : '' });
        showCost();
    });
    const reset = el('button', 'menu_button', 'Restore default');
    reset.type = 'button';
    reset.addEventListener('click', () => { text.value = DEFAULT_SFX_PROMPT; set({ text: '' }); showCost(); });
    const told = sceneFold('writing/sounds/told', 'What the model is told', { inner: true });
    if (cfg.enabled && !cfg.promptOn) told.body.append(offLine('Not sent while Tell The Story Model The Sound Names is off.'));
    told.body.append(el('label', 'sillynpc-setting-label', 'The instruction'), text,
        el('small', 'notes', '{{sounds}} is replaced with the list of sound names (loops are left out; they are for ambience).'), cost, reset);
    wrap.append(told.box, place.box);
    return wrap;
}
