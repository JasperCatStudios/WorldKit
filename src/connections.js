import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { textFromRaw } from './raw-text.js';
import { buildConnectionProfilePicker } from './ui-connection-profiles.js';

/** What a request says when SillyTavern is not connected: its own error there is about unreadable JSON. */
export const NO_API = 'No API is connected. Connect one under API Connections (the plug at the top), or pick a connection profile in WorldKit.';
export const isNoApi = (err) => Boolean(err?.noApi);

/**
 * Which connection profile each part of Worldkit runs on (fork).
 *
 * One list for the whole extension, drawn as the Connections tab. Most rows are ordinary
 * settings that already existed (combat, internal states, vitals, inventory) and are simply gathered here;
 * Phone and Games keep their own settings objects, so those rows drive the picker each of them
 * already has rather than writing behind their backs.
 */

/** @type {{ id: string, label: string, help: string, key?: string, dom?: string }[]} */
/** The connections that belong to the Trackers group. */
const TRACKER_CONNECTIONS = ['internal', 'explore', 'vitals', 'inventory'];
/** The connections that belong to the Modules group: the three windows with a connection of their own. */
const MODULE_CONNECTIONS = ['combat', 'phone', 'games', 'knives', 'activities'];

export const CONNECTION_USES = [
    { id: 'combat', label: 'Combat', scope: 'root', key: 'combatProfileId',
      help: 'Generating combat stats from lore, and the table talk during a fight.' },
    { id: 'internal', label: 'Internal states', scope: 'root', key: 'internalStatesProfileId',
      help: 'What characters think and feel.' },
    { id: 'explore', label: 'Explore: where people are', scope: 'root', key: 'exploreProfileId', fallback: 'Same as Internal states',
      unavailable: 'Connection Manager is not available, so the main API is used.',
      help: 'Reading each reply for where people are on the Explore maps (Scene module, Explore). Empty uses the Internal states connection.' },
    { id: 'vitals', label: 'Vitals', scope: 'root', key: 'vitalsProfileId',
      help: 'Reading each reply to update health, hunger and mood (Vitals Tracker).' },
    { id: 'inventory', label: 'Inventory', scope: 'root', key: 'inventoryProfileId',
      help: 'Reading each reply to update items and money (Inventory Tracker).' },
    { id: 'cognition', label: 'Cognition', scope: 'root', key: 'cognitionProfileId',
      help: 'Reading each reply for what each character will remember, what is left open, and the relationship check. A small, fast model is enough. Empty means your main API.' },
    { id: 'cognitionReread', label: 'Cognition re-read', scope: 'root', key: 'cognitionRereadProfileId', fallback: 'Same as Cognition',
      unavailable: 'Connection Manager is not available, so chats cannot be re-read.',
      help: 'Re-reading the messages of a chat that already exists (Catch up and Whole chat under Read & export on the Timeline), several messages a request, as many as this profile\'s context size holds. It runs only on a profile, never on your main API.' },
    { id: 'cognitionStory', label: 'Cognition story so far', scope: 'root', key: 'cognitionStoryProfileId', fallback: 'Same as Cognition re-read',
      unavailable: 'Connection Manager is not available, so the story so far cannot be written.',
      help: 'Writing the running account of the story (Cognition, Story record): one request every several messages. A bigger model than the one that reads each reply is worth it here. It runs only on a profile, never on your main API.' },
    { id: 'cognitionRecall', label: 'Cognition recall', scope: 'root', key: 'cognitionRecallProfileId', fallback: 'None (the recall agent is off)',
      help: 'The recall agent: before each story reply it writes a few searches of the Cognition memories and adds what they find. It runs only on a profile chosen here, never on your main API, so it does not slow the story model. A small fast model is enough.' },
    { id: 'banscan', label: 'Ban scan', scope: 'root', key: 'banScanProfileId',
      help: 'Reading the chat for phrases to ban (Writing Rules, Ban List). Empty means your main API.' },
    { id: 'knives', label: 'Knives', scope: 'root', key: 'knivesProfileId',
      help: 'Suggesting story twists for a character (Knives tab on their profile). Empty means your main API.' },
    { id: 'activities', label: 'Activities', scope: 'root', key: 'activitiesProfileId',
      help: 'The talk during tea time, study, training and the class exam. Empty means your main API.' },
    { id: 'wiki', label: 'Wiki reader', scope: 'root', key: 'wikiProfileId',
      help: 'Reading fan wiki pages into world rules and characters (World Management, Read from a wiki). Empty means your main API.' },
    { id: 'phone', label: 'Phone', dom: '#rph-drawer .rph-profile-row select',
      help: 'The messages your characters text you.' },
    { id: 'games', label: 'Games', dom: '#rpg-game-profile',
      help: 'Chess, cards, dice and the table talk.' },
];

function supportedProfiles() {
    try {
        return getContext().ConnectionManagerRequestService.getSupportedProfiles() || null;
    } catch {
        return null;
    }
}

/** A picker for a module that keeps its own setting: it moves that module's own dropdown. */
function domPicker(use) {
    const wrap = document.createElement('div');
    wrap.className = 'sillynpc-setting';
    const row = document.createElement('div');
    row.className = 'sillynpc-setting-row';
    const label = document.createElement('label');
    label.className = 'sillynpc-setting-label';
    label.textContent = use.label;
    const note = document.createElement('small');
    note.className = 'notes';
    note.style.cssText = 'margin-top:4px; display:block;';
    note.textContent = use.help;

    const theirs = document.querySelector(use.dom);
    const profiles = supportedProfiles();
    if (!theirs || !profiles) {
        note.textContent = `${use.help} ${!profiles ? 'Connection Manager is not available.' : 'Turn this module on first.'}`;
        row.append(label);
        wrap.append(row, note);
        return wrap;
    }
    const select = document.createElement('select');
    select.className = 'text_pole';
    select.append(new Option('Main API (same as chat)', ''));
    for (const p of profiles) select.append(new Option(p.name || p.id, p.id));
    select.value = theirs.value || '';
    select.addEventListener('change', () => {
        theirs.value = select.value;
        theirs.dispatchEvent(new Event('change', { bubbles: true }));
        if (window.jQuery) window.jQuery(theirs).trigger('change');
    });
    row.append(label, select);
    wrap.append(row, note);
    return wrap;
}

/** The Connections tab. */
export function renderConnectionsView(view) {
    if (!view) return;
    view.replaceChildren();

    const title = document.createElement('h3');
    title.className = 'sillynpc-section-title';
    title.textContent = 'Connections';
    view.append(title);

    const intro = document.createElement('p');
    intro.className = 'notes sillynpc-tab-intro';
    intro.textContent = 'Choose which connection profile each part of Worldkit uses. Anything left on '
        + '"Main API" uses the connection you are chatting with. Needs the Connection Manager extension.';
    view.append(intro);

    // The trackers' connections sit together in a collapsible group.
    const trackers = document.createElement('details');
    trackers.className = 'sillynpc-prompt-group';
    trackers.open = true;
    const trackersTitle = document.createElement('summary');
    trackersTitle.textContent = 'Trackers';
    trackers.append(trackersTitle);
    view.append(trackers);

    const modules = document.createElement('details');
    modules.className = 'sillynpc-prompt-group';
    modules.open = true;
    const modulesTitle = document.createElement('summary');
    modulesTitle.textContent = 'Modules';
    modules.append(modulesTitle);
    view.append(modules);

    const groupFor = (use) => (TRACKER_CONNECTIONS.includes(use.id) ? trackers : MODULE_CONNECTIONS.includes(use.id) ? modules : view);

    for (const use of CONNECTION_USES) {
        if (use.dom) { groupFor(use).append(domPicker(use)); continue; }
        groupFor(use).append(buildConnectionProfilePicker(null, {
            key: use.key,
            labelText: use.label,
            fallbackLabel: use.fallback || 'Main API (same as chat)',
            noteText: use.help,
            unavailableText: use.unavailable ? `${use.help} ${use.unavailable}` : use.fallback ? `${use.help} Connection Manager is not available, so the recall agent is off.` : `${use.help} Connection Manager is not available, so the main API is used.`,
        }));
    }
}

/**
 * One plain request on the connection chosen for a use, falling back to the main API.
 * @param {string} settingKey Root setting holding the profile id, e.g. 'combatProfileId'.
 * @returns {Promise<string>}
 */
/**
 * One request on one profile, with no fallback: an error means it did not run. For work that must
 * not move to the main API without asking, such as re-reading a whole chat.
 */
export async function requestOnProfile(profileId, system, user, maxTokens = 1200, signal = null) {
    const context = getContext();
    if (!profileId) throw new Error('No connection profile is chosen.');
    if (!context?.ConnectionManagerRequestService) throw new Error('Connection Manager is not available.');
    const result = await context.ConnectionManagerRequestService.sendRequest(
        profileId,
        [{ role: 'system', content: system }, { role: 'user', content: user }],
        maxTokens,
        { extractData: true, includePreset: false, signal },
    );
    return (typeof result === 'string' ? result : (result?.content ?? '')) || '';
}

/**
 * What WorldKit can tell of a profile: its name, its API and address, and its preset (where the
 * context size is). Null when there is no such profile or no Connection Manager.
 */
export function profileDetails(profileId) {
    const context = getContext();
    let profile = null;
    try { profile = context?.ConnectionManagerRequestService?.getProfile?.(profileId) || null; } catch { profile = null; }
    if (!profile) return null;
    let preset = null;
    try {
        const manager = context.getPresetManager?.(profile.mode === 'tc' ? 'textgenerationwebui' : 'openai');
        preset = profile.preset ? manager?.getCompletionPresetByName?.(profile.preset) || null : null;
    } catch { preset = null; }
    return { id: profile.id, name: String(profile.name || profile.id), api: String(profile.api || ''), 'api-url': String(profile['api-url'] || ''), preset };
}

export async function requestOnConnection(settingKey, system, user, maxTokens = 1200) {
    const context = getContext();
    const profileId = getSettings()[settingKey];
    if (profileId) {
        try {
            const result = await context.ConnectionManagerRequestService.sendRequest(
                profileId,
                [{ role: 'system', content: system }, { role: 'user', content: user }],
                maxTokens,
                { extractData: true, includePreset: false },
            );
            return (typeof result === 'string' ? result : (result?.content ?? '')) || '';
        } catch (err) {
            console.warn('[Worldkit] Connection unavailable, using the main API:', err);
        }
    }
    let raw;
    try {
        raw = await context.generateRawData({ prompt: user, systemPrompt: system, responseLength: maxTokens });
    } catch (err) {
        if (context.onlineStatus === 'no_connection') throw Object.assign(new Error(NO_API), { noApi: true, cause: err });
        throw err;
    }
    return textFromRaw(context, raw) || '';
}
