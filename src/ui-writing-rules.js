import { getSettings, saveSettings } from './settings.js';
import { promptListAvailable } from './prompt-slot.js';
import { applyDialogueFormatPrompt } from './dialogue-format.js';
import { applyDelivery, syncDeliveryScripts } from './delivery.js';
import { applyTagFilter } from './tag-filter.js';
import { buildDeliveryPlacement, buildDeliveryChecker } from './ui-delivery-check.js';
import { buildIdentitySettings } from './ui-identity.js';
import { identitySettings } from './identity.js';
import { buildLikesSettings } from './ui-likes-settings.js';
import { likesSettings, saveLikesSettings } from './likes-inject.js';
import { buildSceneHeaderSettings, sceneHeaderOn, setSceneHeaderOn } from './ui-scene-header-prompt.js';
import { buildSoundSettings, soundOn, setSoundOn } from './ui-sound.js';
import { buildResultInjectionPanel } from './ui-result-injection.js';
import { buildSettingSelect, buildSettingToggle, buildSettingTextArea, buildSettingNumber } from './ui-shared.js';
import { buildPromptEditor } from './ui-prompts.js';
import { renderBanList } from './ui-banlist.js';
import { promptById } from './prompts.js';
import { renderImagePromptSettings } from './ui-character-extras.js';
import { sceneFold, makeSwitch, offLine } from './ui-scene-fold.js';
import { buildPromptPlacement } from './ui-prompt-placement.js';
import { redrawWhenIdle } from './ui-edit-guard.js';

/**
 * The Writing Rules page: what the story model is asked to write, and how its replies are read (fork).
 *
 * Headings, and under each the features as folding cards, the same cards as the Scene page: the feature's own switch first,
 * its name, and a line saying what it does. In a card, what the model is told and where that goes in the prompt are folds of
 * their own, always in that order.
 *
 * A change redraws only the card it was made in, so nothing else on the page moves, closes or loses what is being typed. The
 * settings of a feature that is off are still drawn (with a line saying so): they can be prepared, and the search finds them.
 */

/** What the switch in the card's header does, under the name it has in the guide. The search finds the switch by it. */
function aboutSwitch({ key = '', label, help }) {
    const wrap = document.createElement('div');
    wrap.className = 'sillynpc-setting';
    if (key) wrap.dataset.setting = key;
    const name = document.createElement('div');
    name.className = 'sillynpc-setting-label';
    name.textContent = label;
    const note = document.createElement('small');
    note.className = 'notes';
    note.textContent = help;
    wrap.append(name, note);
    return wrap;
}

const FOCUSABLE = 'input, select, textarea, button, summary';

/** Fills a card again in one go, and gives the focus back to the control that had it (keyboard users keep their place). */
function refill(body, fill) {
    const at = body.contains(document.activeElement) ? [...body.querySelectorAll(FOCUSABLE)].indexOf(document.activeElement) : -1;
    const was = at >= 0 ? document.activeElement : null;
    const fresh = document.createDocumentFragment();
    fill(fresh);
    body.replaceChildren(fresh);
    if (!was) return;
    const now = body.querySelectorAll(FOCUSABLE)[at];
    if (now && now.tagName === was.tagName && now.type === was.type) now.focus({ preventScroll: true });
}

/**
 * One card.
 * @param {HTMLElement} group
 * @param {{ key: string, title: string, line: string, on?: () => boolean, set?: (on: boolean) => void,
 *   fill: (body: DocumentFragment, redraw: () => void, say: (word: string) => void) => void }} spec
 * @returns {() => void} draws the inside of the card again
 */
function card(group, { key, title, line, on, set, fill }) {
    let redraw = () => {};
    const { box, body, say } = sceneFold(`writing/${key}`, title, {
        line,
        main: set ? { on: on(), makeSwitch, set: (v) => { set(v); redraw(); } } : null,
    });
    // The search names the card a setting is in, and opens it.
    box.dataset.searchSub = title;
    redraw = () => refill(body, (into) => {
        try { fill(into, redraw, say); } catch (err) {
            console.warn('[Worldkit]', `Writing Rules, ${title} failed to draw`, err);
            into.append(offLine(`This part failed to draw: ${err?.message || err}`));
        }
    });
    redraw();
    group.append(box);
    return redraw;
}

const inner = (key, title) => sceneFold(`writing/${key}`, title, { inner: true });

/** What the model is told, for a feature whose words are one of the prompts of the Prompts page. */
function promptFold(key, id) {
    const { box, body } = inner(key, 'What the model is told');
    body.append(buildPromptEditor(promptById(id)));
    return box;
}

/**
 * @param {HTMLElement} view
 * @param {() => void} onReprocessMessages draws the chat again
 */
export function renderWritingRulesView(view, onReprocessMessages) {
    if (!view) return;
    const s = getSettings();
    const reprocess = () => onReprocessMessages();
    /** A plain on/off setting as a card's switch. */
    const plain = (key, after) => ({ on: () => !!s[key], set: (v) => { s[key] = v; saveSettings(); after?.(); } });

    const title = document.createElement('h3');
    title.className = 'sillynpc-section-title';
    title.textContent = 'Writing Rules';
    const intro = document.createElement('p');
    intro.className = 'notes sillynpc-tab-intro';
    intro.textContent = 'What the story model is asked to write, and how its replies are read. The switch turns a feature on or off; tap its name for the settings.';
    const page = document.createElement('div');
    page.className = 'sillynpc-fold-page';
    const group = (name) => {
        const g = document.createElement('section');
        g.className = 'sillynpc-scene-group';
        const h = document.createElement('h4');
        h.className = 'sillynpc-combat-heading';
        h.textContent = name;
        g.append(h);
        page.append(g);
        return g;
    };

    /* ---- placement ---- */
    card(group('The prompt'), {
        key: 'placement',
        title: 'Prompt Placement',
        line: 'How far back in the chat the background goes, in one choice.',
        fill: (body) => { body.append(buildPromptPlacement()); },
    });

    /* ---- speakers ---- */
    const speakers = group('Speakers');
    // The prompt boxes stay the same ones when their card is drawn again: the words in them, and the token count under them
    // (which takes a moment), do not blink.
    let formatPrompt = null;
    let deliveryPrompt = null;
    const drawFormat = card(speakers, {
        key: 'format',
        title: 'Dialogue Format',
        line: 'Asks for a name before each line, so speakers get their portrait and colour.',
        ...plain('dialogueFormatEnabled'),
        fill: (body, redraw) => {
            body.append(aboutSwitch({
                key: 'dialogueFormatEnabled',
                label: 'Ask The Model To Format Dialogue',
                help: 'Sends the Dialogue Format prompt with every message, asking for a speaker '
                    + 'line - the name in brackets before each line, like \u27e6Name\u27e7 "Hello." - which is what avatars, speech '
                    + 'blocks and colours all read. Without it, whether your chat is decorated '
                    + 'depends on your persona or preset happening to ask for the same thing, and '
                    + 'switching either one silently stops all of it.',
            }));
            if (!s.dialogueFormatEnabled) body.append(offLine('Off: the model is not asked for speaker names. The settings below are used once you switch it on.'));
            body.append(formatPrompt ||= promptFold('format/told', 'dialogueFormat'));
            if (promptListAvailable()) {
                body.append(buildSettingToggle({
                    key: 'dialogueFormatInPromptList',
                    label: "Manage In SillyTavern's Prompt List",
                    help: "Puts the dialogue format into SillyTavern's own prompt list, under AI Response Configuration, where it can be dragged among the system prompts, given another depth, or switched off beside everything else. It goes in as In-Chat at depth 0, which is where it already sits, so switching this on moves nothing until you move it. The entry is kept in your chat completion preset: it is exported with that preset, and loading a different one drops it until Worldkit puts it back. The text stays here - the list owns only where it goes and whether it is sent. Chat Completion only: there is no such list on Text Completion.",
                    onChange: () => {
                        // At once rather than at the next message: the list entry is
                        // what makes the block appear there at all, and a setting whose
                        // effect waits for a send reads as a setting that did nothing.
                        applyDialogueFormatPrompt();
                        redraw();
                    },
                }));
            }
            // Hidden rather than disabled when the list owns the block. There is no extension
            // injection left to give a depth to then - the entry in the list is the injection,
            // and its own depth field is the one that means anything.
            if (!s.dialogueFormatInPromptList) body.append(buildSettingNumber({
                key: 'dialogueFormatDepth',
                advanced: true,
                label: 'Format Reminder Depth',
                suffix: 'messages back',
                help: 'How far back from the newest message the prompt above is inserted. 0 '
                    + 'puts it after the newest one, so it is the last thing the model reads '
                    + 'before answering - which is where a layout rule holds best, and why it '
                    + 'is the default. Raise it only if it crowds something you would rather '
                    + 'have last.',
            }));
        },
    });
    const drawReading = card(speakers, {
        key: 'reading',
        title: 'How Speakers Are Read',
        line: 'Which words in a reply count as somebody speaking.',
        fill: (body, redraw) => {
            body.append(buildSettingSelect({
                key: 'speakerDetection',
                label: 'Speaker Detection',
                help: 'Speaker Tag reads only the tag the model is asked to write at the start of a '
                    + 'line, so a name in prose, or bold text from another extension, is never '
                    + 'taken for somebody speaking. Tag And Legacy also keeps the bold-colon and '
                    + 'name-in-prose matching, which is what to pick for chats written before the '
                    + 'tag existed.',
                options: [
                    { value: 'marker', label: 'Speaker Tag only' },
                    { value: 'both', label: 'Tag and legacy styles' },
                    { value: 'legacy', label: 'Legacy styles only (upstream)' },
                ],
                onChange: () => { reprocess(); redraw(); },
            }));
            // The built-in Dialogue Format text names the pair, so its box is filled again too (once a press in progress has ended).
            body.append(buildMarkerPairControl(() => { reprocess(); redrawWhenIdle(page, () => { formatPrompt = null; drawFormat(); }); }, s.speakerDetection !== 'legacy'));
            body.append(buildSettingTextArea({
                key: 'speakerIgnoreList',
                label: 'Not Speakers',
                help: 'Words the narrator writes in bold before a colon that are not people - DC, '
                    + 'Cost, Damage, Roll. One per line or separated by commas. Everything you '
                    + 'named in System Builder is already excluded, so stats and collections need '
                    + 'no entry here. A character who has a card is never ignored.',
                onChange: reprocess,
            }));
            body.append(buildSettingToggle({
                key: 'caseInsensitive',
                label: 'Lenient Name Matching',
                help: 'Matches character names regardless of uppercase/lowercase letters.',
                onChange: reprocess,
            }));
        },
    });

    /* ---- scene ---- */
    const scene = group('Scene');
    // The Scene module reads the date, time, place and weather from it.
    card(scene, {
        key: 'sceneHeader',
        title: 'Scene Header',
        line: 'Asks for the date, time, place and weather at the top of every reply.',
        on: sceneHeaderOn,
        set: setSceneHeaderOn,
        fill: (body, redraw) => {
            body.append(aboutSwitch({
                label: 'Ask The Story Model To Start Every Reply With The Scene Header',
                help: 'The Scene module (Modules, Scene) gets the date, time, place and weather from the header the story model writes at the top '
                    + 'of every reply, so they come with the main API call and nothing is typed in. With this on, Worldkit '
                    + 'adds the instruction for you. If your preset already asks for that header, switch this off.',
            }), buildSceneHeaderSettings(redraw));
        },
    });
    card(scene, {
        key: 'imagePrompts',
        title: 'Character Image Prompts',
        line: 'Lets the model reuse each character\'s saved image tags.',
        ...plain('imagePromptInject', reprocess),
        fill: (body) => {
            body.append(aboutSwitch({
                key: 'imagePromptInject',
                label: 'Send Image Prompts To The Model',
                help: 'Lists the saved image prompt of every character who spoke or was named in the '
                    + 'last few messages, and asks the model to reuse those tags whenever it writes '
                    + 'an image prompt of its own.',
            }));
            if (!s.imagePromptInject) body.append(offLine('Off: no image prompts are sent.'));
            renderImagePromptSettings(body);
        },
    });

    /* ---- tags and sounds ---- */
    const tags = group('Tags and sounds');
    card(tags, {
        key: 'delivery',
        title: 'Delivery Tags',
        line: 'Marks how a line is said, like whispered or shouted.',
        ...plain('deliveryTagsEnabled', () => applyDelivery({ force: true })),
        fill: (body, redraw) => {
            body.append(aboutSwitch({
                key: 'deliveryTagsEnabled',
                label: 'Ask The Model To Mark How Lines Are Said',
                help: 'The model wraps a line in a delivery tag when it is said in a notable way, like [whisper]"I know."[/whisper]. '
                    + 'The saved message keeps the tags; two SillyTavern regex scripts (see the Regex list) show them styled and the look '
                    + 'of each is set under Appearance. A voice that understands them (Eleven v4, v4 Turbo, v3) is told the delivery with the '
                    + 'closing tag dropped; any other voice reads only the words. Smaller models sometimes forget a tag, and then the line shows plain.',
            }));
            const looks = document.createElement('small');
            looks.className = 'notes';
            looks.textContent = 'How tagged lines look (size, weight, spacing, font, underline, effects) is set in the Appearance tab, under Tonal Typography. '
                + 'The same place lets you hear each tag with an ElevenLabs voice. This page only decides whether the tags are used and what the model is told.';
            body.append(looks);
            if (!s.deliveryTagsEnabled) body.append(offLine('Off: the model is not asked for tags. Hiding them in older messages works by itself; the rest is used once you switch this on.'));
            const checker = buildDeliveryChecker(() => { const box = saver.querySelector('input'); if (box) box.checked = s.deliverySaverOn === true; });
            const place = inner('delivery/place', 'Where it goes in the prompt');
            place.body.append(buildDeliveryPlacement(redraw, checker.refresh));
            const saver = buildSettingToggle({
                key: 'deliverySaverOn',
                label: 'Hide Delivery Tags From The Model In Older Messages',
                help: 'Takes the tags out of what is sent back to the model, from the depth below. Saves a few tokens a turn; the model then sees '
                    + 'fewer examples of its own tags, so it may use them less.',
                onChange: () => { syncDeliveryScripts(); checker.refresh(); },
            });
            const depth = buildSettingNumber({
                key: 'deliverySaverDepth',
                advanced: true,
                label: 'Hide From This Many Messages Back',
                suffix: 'messages back',
                help: '2 keeps the tags on the newest reply and removes them from older ones.',
                onChange: () => { syncDeliveryScripts(); },
            });
            const check = inner('delivery/check', 'Check The Tags');
            check.body.append(checker);
            body.append(deliveryPrompt ||= promptFold('delivery/told', 'deliveryTags'), place.box, saver, depth, check.box);
        },
    });
    card(tags, {
        key: 'strayTags',
        title: 'Hide Tags That Are Not On Your Lists',
        line: 'Hides tags the model makes up, like [giggles nervously].',
        ...plain('strayTagFilter', applyTagFilter),
        fill: (body) => {
            body.append(aboutSwitch({
                key: 'strayTagFilter',
                label: 'Hide Tags That Are Not On Your Lists',
                help: 'Hides any [tag] the model makes up that is not a delivery tag on your Tonal Typography list or a sound in your sound map, '
                    + 'like [giggles nervously] or [sfx:thunder_far]. A tag that names a character (of this world, you or the card) is kept, '
                    + 'and so is anything that is not a tag, like [OOC: ...] or a time. While this is on, those tags are hidden in the chat and '
                    + 'taken out of every reply sent back to the model, older ones too, so it stops copying them. Your saved messages are not '
                    + 'changed: switch this off and the tags show again.',
            }));
        },
    });
    card(tags, {
        key: 'sounds',
        title: 'Sound Effects',
        line: 'Small chips in a reply that play a sound when tapped.',
        on: soundOn,
        set: setSoundOn,
        fill: (body, redraw) => {
            body.append(aboutSwitch({
                label: 'Show [sfx:name] As Tappable Chips And Tell The Story Model Which Sounds It May Use',
                help: 'The story model may write [sfx:name] where a sound happens. Each one shows as a small chip in the reply; tap it to hear the sound. '
                    + 'The sounds come from a sound map: the sound pack in the Content Kit (Modules, Content Kit, Sounds) has 99 of them.',
            }), buildSoundSettings(redraw));
        },
    });

    /* ---- characters ---- */
    card(group('Characters'), {
        key: 'likes',
        title: 'Likes and Dislikes',
        line: 'Tells the story, phone texts and Buzz what a character likes and dislikes.',
        on: () => likesSettings().enabled,
        set: (on) => saveLikesSettings({ enabled: on }),
        fill: (body, redraw) => { body.append(buildLikesSettings(redraw)); },
    });

    /* ---- secrets and twists ---- */
    const secrets = group('Secrets and twists');
    card(secrets, {
        key: 'identities',
        title: 'Hidden Identities',
        line: 'Keeps it secret that two linked characters are one person.',
        fill: (body, redraw, say) => {
            body.append(buildIdentitySettings(redraw));
            say({ off: 'Off', always: 'Always', random: 'Random' }[identitySettings().mode] || '');
        },
    });
    // Saved story twists kept on each character: when one is offered to the story. The twists themselves are on the profile.
    card(secrets, {
        key: 'knives',
        title: 'Knives',
        line: 'Offers the model a story twist you saved on a character.',
        fill: (body, redraw, say) => { body.append(buildResultInjectionPanel('knives', { fold: 'writing/knives', onMode: say })); },
    });

    /* ---- repetition ---- */
    card(group('Repetition'), {
        key: 'banList',
        title: 'Ban List',
        line: 'Stops the model repeating phrases you are tired of.',
        ...plain('banListEnabled'),
        fill: (body, redraw) => {
            body.append(aboutSwitch({
                key: 'banListEnabled',
                label: 'Stop The Model Repeating Itself',
                help: 'Phrases you have banned are sent to the sampler where your backend takes '
                    + 'them, which means the model cannot write them - not that it is asked not '
                    + 'to. On an API that has no such thing they are asked for in the prompt '
                    + 'instead, and the panel says which of the two you are getting.',
            }));
            if (!s.banListEnabled) body.append(offLine('Off: no phrase is banned. Your list is kept and used once you switch it on.'));
            const panel = document.createElement('div');
            body.append(panel);
            // A scan can add names to Not Speakers, which is a box in another card.
            renderBanList(panel, { onPageChange: () => { redraw(); drawReading(); } });
            body.append(buildSettingNumber({
                key: 'banScanDepth',
                advanced: true,
                label: 'Scan Depth',
                suffix: 'replies',
                help: 'How many of the model\'s own replies the scan reads. Your own messages '
                    + 'are skipped - your habits are not what this is for. 0 reads the whole '
                    + 'chat, which costs more and finds older habits.',
            }));
        },
    });

    view.replaceChildren(title, intro, page);
}

/**
 * The two strings the speaker tag is written between.
 *
 * Changing them does not rewrite the Dialogue Format prompt, because that text may be
 * yours - the button beside it does, on request. Rewriting it silently would throw away
 * edits, and leaving it silently would ask the model for one tag while reading another.
 *
 * @param {() => void} onChange Redraws the chat.
 * @param {boolean} used Whether the tag is read at all with the Speaker Detection chosen.
 * @returns {HTMLElement}
 */
function buildMarkerPairControl(onChange, used) {
    const wrap = document.createElement('div');
    wrap.className = 'sillynpc-setting';
    wrap.dataset.setting = 'speakerMarkerPair';

    const row = document.createElement('div');
    row.className = 'sillynpc-setting-row';
    const label = document.createElement('label');
    label.className = 'sillynpc-setting-label';
    label.textContent = 'Speaker Tag Brackets';
    row.append(label);

    const make = (key, placeholder) => {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'text_pole';
        input.style.width = '5em';
        input.maxLength = 8;
        input.placeholder = placeholder;
        input.value = getSettings()[key] ?? '';
        input.disabled = !used;
        input.setAttribute('aria-label', `Speaker tag, ${placeholder}`);
        input.addEventListener('change', () => {
            getSettings()[key] = input.value.trim();
            saveSettings();
            onChange();
        });
        return input;
    };
    row.append(make('speakerMarkerOpen', 'open'), make('speakerMarkerClose', 'close'));
    wrap.append(row);

    const help = document.createElement('small');
    help.className = 'notes';
    help.style.cssText = 'display:block; margin-top:4px;';
    help.textContent = used
        ? 'The pair the speaker name is written between. If you wrote your own Dialogue Format text, press '
            + 'Restore default there after changing this, so the model is asked for the same pair that is being read.'
        : 'Not used with Legacy styles only: choose another Speaker Detection above to read the speaker tag.';
    wrap.append(help);
    return wrap;
}
