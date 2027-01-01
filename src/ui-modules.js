import { makeSwitch } from './ui-scene-fold.js';
import { redrawWhenIdle } from './ui-edit-guard.js';
import { buildResultInjectionPanel } from './ui-result-injection.js';
import { buildLevelingPanel } from './ui-leveling.js';
import { renderVoiceSettings } from './ui-character-extras.js';
import { refreshSpeakButtons } from './tts.js';
import { applyDeliveryPrompt } from './delivery.js';
import { getSettings, saveSettings } from './settings.js';
import { moduleSends, setModuleSends } from './context-blocks.js';
import { getModulePane, moduleLoadState, onModuleLoad, missingModuleText } from './module-panes.js';

/**
 * The pages of everything that rides along with WorldKit (fork): Phone, Games, Combat, Activities and Scene, a page each, and Voices.
 *
 * The phone and the games build their own settings panel and park it in SillyTavern's Extensions
 * list. Here those panels are moved into their page instead, so there is one menu rather than one
 * per extension, and the Extensions list keeps only Worldkit. The panels are the modules' own
 * and keep working as they were; a page only gives them a header, a switch and a place to be.
 *
 * Moving a panel is borrowing it: it is put back in a hidden holder when its page goes away,
 * because a panel left inside a closed popup is a panel destroyed.
 */

/** What the manager knows about each module. */
export const MODULES = [
    {
        id: 'phone',
        name: 'Phone',
        icon: 'fa-mobile-screen-button',
        blurb: 'A messenger where your characters text you, and start conversations on their own.',
        drawer: '.rph-settings',
        enableBox: '#rph-enabled',
        content: '#rph-drawer',
    },
    {
        id: 'games',
        name: 'Games',
        icon: 'fa-gamepad',
        blurb: 'Chess, cards, dice and more, played against your characters, in character.',
        drawer: '.rpg-game-settings',
        enableBox: '#rpg-game-enabled',
        content: '.inline-drawer-content',
    },
    {
        id: 'combat',
        name: 'Combat',
        icon: 'fa-khanda',
        blurb: 'Duels and sparring by a world\'s rules: Fire Emblem, Bleach, Black Clover, or your own (made under World rules).',
        // Drawn by modules/combat/combat.js through registerModulePane, not borrowed from a drawer.
        render: true,
    },
    {
        id: 'activities',
        name: 'Activities',
        icon: 'fa-seedling',
        blurb: 'Things to do with a character: tea, meals, cooking, fishing, crafting, study, drills, games, missions and maps to explore.',
        // Drawn by modules/activities/activities.js through registerModulePane.
        render: true,
    },
    {
        id: 'scene',
        name: 'Scene',
        icon: 'fa-map-location-dot',
        blurb: 'Where and when the story is, read from the scene header: a map of places with other names, and a background for each.',
        // Drawn by modules/scene/scene.js. It sends nothing to a model, so there is nothing to choose to send.
        render: true,
        noContext: true,
    },
];

/** Combat and Games send their result to the story like the phone sends its texts; the settings sit on their page. */
function addResultPanel(pane, mod) {
    if (mod.id !== 'combat' && mod.id !== 'games' && mod.id !== 'activities') return;
    try { pane.append(buildResultInjectionPanel(mod.id)); } catch (err) { console.warn('[Worldkit] result injection settings failed', err); }
    if (mod.id === 'combat') {
        try { pane.append(buildLevelingPanel(), buildResultInjectionPanel('levelup')); } catch (err) { console.warn('[Worldkit] leveling settings failed', err); }
    }
}

/** Where borrowed panels wait while their page is not open. */
function holder() {
    let el = document.getElementById('sillynpc-module-holder');
    if (!el) {
        el = document.createElement('div');
        el.id = 'sillynpc-module-holder';
        el.style.display = 'none';
        document.body.append(el);
    }
    return el;
}

/** Gives every borrowed panel back when the tab is no longer on screen. */
const returnWatchers = new WeakMap();
function returnWhenGone(view, borrowed) {
    // One watcher per view: each redraw of the tab added another, all watching the whole page
    // until the menu closed.
    returnWatchers.get(view)?.disconnect();
    const observer = new MutationObserver(() => {
        if (view.isConnected) return;
        observer.disconnect();
        for (const panel of borrowed) if (!panel.isConnected) holder().append(panel);
        // And any panel a module drew again in place while it was here.
        reclaimBorrowed(view);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    returnWatchers.set(view, observer);
}

/**
 * Takes back the panel a previous drawing of this view borrowed. Without this, redrawing the
 * page (every switch back to it does) cleared the view with the panels still in it: they
 * left the page, the lookup for them found nothing, and the pane said the module had not loaded.
 */
function reclaimBorrowed(view) {
    for (const mod of MODULES) {
        if (!mod.drawer) continue;
        for (const panel of view.querySelectorAll(mod.drawer)) holder().append(panel);
    }
}

const watchers = new WeakMap();

/**
 * While a module's pane is missing, watches for it: a load that finishes or fails, or its
 * drawer appearing (the Phone builds its drawer a moment after it loads). Then draws again.
 */
function watchForMissing(view, mod) {
    watchers.get(view)?.();
    let timer = 0;
    let tries = 0;
    const stop = () => { clearInterval(timer); off(); if (watchers.get(view) === stop) watchers.delete(view); };
    const redraw = () => { stop(); if (view.isConnected) redrawWhenIdle(view, () => renderModulePage(view, mod.id)); };
    const off = onModuleLoad((id) => { if (id === mod.id) redraw(); });
    timer = setInterval(() => {
        if (!view.isConnected || ++tries > 120) { stop(); return; }
        if (mod.render ? getModulePane(mod.id) : document.querySelector(mod.drawer)) redraw();
    }, 500);
    watchers.set(view, stop);
}

/** A page's title, its line of explanation and its switch. */
function pageHead(name, words) {
    const title = document.createElement('h3');
    title.className = 'sillynpc-section-title';
    title.textContent = name;
    const head = document.createElement('div');
    head.className = 'sillynpc-pane-head';
    const text = document.createElement('small');
    text.className = 'notes';
    text.textContent = words;
    head.append(text);
    return { title, head };
}

/** The Voices page: characters read aloud. It belongs to WorldKit itself rather than to a module. */
export function renderVoicesView(view) {
    view.replaceChildren();
    const { title, head } = pageHead('Voices', 'Characters read aloud through AllTalk, Chatterbox or ElevenLabs, a voice each. Off, nothing is read and the voice engine is never contacted.');
    // Drawn again on a change, so the voice lists below fill in (they ask the voice server only while voices are on).
    head.append(makeSwitch(getSettings().ttsEnabled, (on) => { getSettings().ttsEnabled = on; saveSettings(); refreshSpeakButtons(); applyDeliveryPrompt(); redrawWhenIdle(view, () => renderVoicesView(view)); }));
    view.append(title, head);
    renderVoiceSettings(view);
}

/** What the phone, games, combat and activities send along with a request, and the limits on it (on Connections). */
export function buildSharedContext() {
    const pane = document.createElement('details');
    pane.className = 'sillynpc-prompt-group';
    const summary = document.createElement('summary');
    summary.textContent = 'Shared context';
    const intro = document.createElement('p');
    intro.className = 'notes';
    intro.textContent = 'Phone, Games, Combat and Activities can send your persona and what other extensions remember (VectFox, '
        + 'Summaryception, WorldKit Cognition) with their requests. Which of them do is chosen on their own pages; the limits are here. '
        + 'The memory is what those extensions put in the story prompt at the last main-chat reply.';
    pane.append(summary, intro);

    const row = (labelText, input) => {
        const wrap = document.createElement('div');
        wrap.className = 'sillynpc-setting-row';
        const label = document.createElement('label');
        label.textContent = labelText;
        wrap.append(label, input);
        return wrap;
    };
    const settings = getSettings();
    const number = (key, min, step) => {
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'text_pole';
        input.min = String(min);
        input.step = String(step);
        input.style.width = '8em';
        input.value = settings[key];
        input.addEventListener('change', () => {
            const value = Number(input.value);
            if (Number.isFinite(value) && value >= min) { settings[key] = value; saveSettings(); }
        });
        return input;
    };
    const keys = document.createElement('input');
    keys.type = 'text';
    keys.className = 'text_pole';
    keys.style.flex = '1';
    keys.value = settings.contextMemoryKeys || '';
    keys.addEventListener('change', () => { settings.contextMemoryKeys = keys.value.trim(); saveSettings(); });
    pane.append(
        row('Persona, at most (characters)', number('contextPersonaMaxChars', 200, 100)),
        row('Memory, at most (characters)', number('contextMemoryMaxChars', 500, 500)),
        row('Memory slots (names start with, comma separated)', keys),
    );
    return pane;
}

/**
 * One module's page.
 * @param {HTMLElement} view
 * @param {string} id one of MODULES
 */
export function renderModulePage(view, id) {
    const mod = MODULES.find(m => m.id === id);
    reclaimBorrowed(view);
    watchers.get(view)?.();
    view.replaceChildren();
    const { title, head } = pageHead(mod.name, mod.blurb);
    const pane = document.createElement('div');
    pane.className = 'sillynpc-subpane';
    view.append(title, pane);
    pane.append(head);

    // The search index draws every tab offscreen once. Borrowing a panel there would take it
    // away from the real one, so offscreen only the headings are drawn.
    const live = view.isConnected;
    const missingNote = () => {
        const missing = document.createElement('p');
        const load = moduleLoadState(mod.id);
        missing.className = `notes${load?.state === 'failed' ? ' sillynpc-module-error' : ''}`;
        missing.textContent = missingModuleText(mod.name, load);
        pane.append(missing);
        // A module that fails for good stays as it is: its error is the note, nothing to wait for.
        if (load?.state !== 'failed') watchForMissing(view, mod);
    };

    // What this module sends along with its requests.
    if (!mod.noContext) {
        const options = document.createElement('div');
        options.className = 'sillynpc-pane-opts';
        for (const [kind, label] of [['persona', 'Send my persona'], ['memory', 'Send other extensions\' memory']]) {
            const item = document.createElement('label');
            item.className = 'sillynpc-pane-opt';
            item.append(makeSwitch(moduleSends(mod.id, kind), (on) => { setModuleSends(mod.id, kind, on); saveSettings(); }));
            const span = document.createElement('span');
            span.textContent = label;
            item.append(span);
            options.append(item);
        }
        pane.append(options);
    }

    if (mod.render) {
        const draw = getModulePane(mod.id);
        if (draw) {
            try {
                draw(pane, { live, head, makeSwitch });
            } catch (err) {
                console.error('[Worldkit]', `The ${mod.name} pane failed to draw`, err);
                const note = document.createElement('p');
                note.className = 'notes sillynpc-module-error';
                note.textContent = `${mod.name} loaded, but its pane failed to draw: ${err?.message || err}. Details are in the browser console.`;
                pane.append(note);
            }
        } else if (live) {
            missingNote();
        }
        addResultPanel(pane, mod);
        return;
    }

    const panel = live ? document.querySelector(mod.drawer) : null;
    if (panel) {
        pane.append(panel);
        panel.classList.add('sillynpc-module-panel');
        const box = panel.querySelector(mod.enableBox);
        if (box) {
            head.append(makeSwitch(box.checked, (on) => {
                // The module may have drawn its panel again since (the Phone does on a
                // language change): the box on the page now, not the one found then.
                const now = document.querySelector(`${mod.drawer} ${mod.enableBox}`) || box;
                now.checked = on;
                // jQuery handlers hear a native event, so one dispatch reaches them.
                now.dispatchEvent(new Event('change', { bubbles: true }));
            }));
            // The page's switch is that checkbox, so the second copy is hidden.
            (box.closest('label') || box).classList.add('sillynpc-hidden');
        }
        returnWhenGone(view, [panel]);
    } else if (live) {
        missingNote();
    }
    addResultPanel(pane, mod);
}
