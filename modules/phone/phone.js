import { initiativeReason } from '../../src/phone-gap-core.js';
import { calendarClock, calendarDays, calendarSeen } from '../../src/calendar-link.js';
import { gapWords, dayWords, occasionFor, lastContact } from '../../src/phone-calendar-core.js';
import { clockText, spanText } from '../../src/calendar-core.js';
import { getRequestHeaders, eventSource, event_types, saveSettingsDebounced, name1, substituteParams, setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../../script.js';
import { placeWritingPrompt, promptListAvailable } from '../../src/prompt-slot.js';
import { ensureButtonRow } from '../../src/floating-buttons.js';
import { SlashCommand } from '../../../../../slash-commands/SlashCommand.js';
import { ARGUMENT_TYPE, SlashCommandArgument } from '../../../../../slash-commands/SlashCommandArgument.js';
import { SlashCommandParser } from '../../../../../slash-commands/SlashCommandParser.js';
import { extension_settings, getContext } from '../../../../../extensions.js';
// Fork: the phone's people are Worldkit's characters, not SillyTavern's cards.
import { phoneCharacters as characters, isInChat, factionOf, factionOrder, isUserName, sceneNames, messageInvolves, recordOf, save as saveChars, primeLore, sceneClock } from '../shim.js';
import { buildMarkerRegex, getMarkerPair } from '../../src/speaker-marker.js';
import { Popup, POPUP_TYPE, POPUP_RESULT } from '../../../../../popup.js';
import { speakNamed } from '../../src/tts.js';
import { toneForCaption, phoneToneRuleText } from '../../src/spoken-line.js';
import { getSettings as getWorldkitSettings } from '../../src/settings.js';
import { listWorkflowFiles as wfList, readWorkflowFile as wfRead, saveWorkflowFile as wfSave, deleteWorkflowFile as wfDelete, WORKFLOWS_CHANGED } from '../../src/comfy-workflow-files.js';
import { bindWorkflow, substituteValue, hasPromptHelper } from '../../src/comfy-workflow-bind.js';
import { fixModelNames } from '../../src/comfy-model-names.js';
import { personaBlock as corePersona, extensionMemoryBlock as coreMemory } from '../../src/context-blocks.js';
import { voiceBlock, voiceSkips } from '../../src/cognition-voice.js';
import { mountVectorPanel } from '../../src/ui-vectors.js';
import { buzzMemories, sparkMemories, phoneTextsSent } from '../../src/vectors.js';
import { pickVisionImages, buildVisionContent, fitSize, visionKeysOf, shouldRetryWithoutImages, visionReport, newestPlayerPhoto, MAX_VISION_IMAGES, VISION_SIDE, VISION_QUALITY } from '../../src/phone-vision.js';
import { BRIDGE_MODES, BRIDGE_ROLES, DEFAULT_BRIDGE_INSTRUCTION, normalizeBridge, chooseBridge, bridgeText, markShown, agoText } from '../../src/phone-bridge.js';
import { ARRIVAL_MODES, DEFAULT_ARRIVAL_INSTRUCTION, normalizeArrival, chooseArrival, arrivalText } from '../../src/phone-bridge.js';
import { normalizeNsfwSwitches, normalizeGallerySending, isShownImagePath, galleryPhotoText, galleryPhotoPrompt } from '../../src/gallery-core.js';
import { mountNsfwSwitches, mountGallerySending } from '../../src/ui-phone-nsfw.js';
import { keepDrawnPicture, discardKeptPicture, pickGalleryPicture, rollGalleryPicture, markGallerySent, nsfwOnForName, galleryCharacterFor, galleryFor } from '../../src/gallery-phone.js';
import { movablePictures, movePictures, moveOfferText, elsewhereText } from '../../src/phone-picture-move-core.js';
import { normalizeRandomPictures, normalizeImageCheck, randomReady, underDailyCap, countRandom, pickWorkflow, RANDOM_PICTURE_PROMPT } from '../../src/phone-random-pictures-core.js';
import { mountRandomPictures } from '../../src/ui-phone-random-pictures.js';
import { mountGalleryForName, galleryNameOf } from '../../src/ui-gallery.js';
import { detectImageRequest, needsContextResolution, llmResolveMessages, parseLlmResolution, buildImageRequest, promptsForRequest } from '../../src/phone-image-requests.js';
import { followNames, forStory, cardNamed } from '../../src/who.js';
import { appOn } from '../../src/character-apps-core.js';
import { likesLineFor } from '../../src/likes-inject.js';
import { createGroupWith, groupReady, addMember, removeMember, membersOf, addable, groupLabel, normalizeGroups, MIN_GROUP_MEMBERS, MAX_GROUP_MEMBERS, MAX_GROUP_NAME } from '../../src/phone-groups.js';

import { normalizeInvites, normalizeInviteState, countInvite, inviteDue, recentPeople, pickSender, pickInvite, pickPin, inviteReason, answerText, normalizeInvite, inviteStatus, STORY_LOOKBACK } from '../../src/phone-invites-core.js';
import { circlePeopleNow } from '../../src/phone-circles.js';
import { inviteKit, recentActivities, circleMatesNow, dislikersNow, deadNames, exploreReady, meetingPlaces, openMeeting } from '../../src/phone-invites.js';
import { rivalSettings, pickRival, rivalReason, dislikeNote } from '../../src/phone-rivals-core.js';
import { createBuzz } from './buzz.js';
import { createSpark } from './spark.js';
import { createNotices } from './notices.js';
import { NOTICE_APPS, noticeApps, noticeWords, soundsNow, levelOf, shorten, ANSWER_MS } from '../../src/phone-notify-core.js';
import { renameInSpark } from '../../src/phone-spark-core.js';
import { sparkPhotos, sparkMyGallery, markSparkPhoto, uploadSparkPhoto, sparkPortrait, sparkHome, isSparkAdult, setSparkAdult, isMeAdult, setMeAdult, feedSparkDates } from '../../src/phone-spark.js';
import { createLifePhotos } from './life-photos.js';
import { normalizeLife, normalizeLifeState, lifeShot, LIFE_TEXT_PROMPT } from '../../src/phone-life-photos-core.js';
import { BUZZ_ICON, SPARK_ICON, CONTACTS_ICON, MESSAGES_ICON } from './phone-icons.js';
import { sendablePictures, describeForAI } from '../../src/gallery-core.js';
import { isNsfwOn } from '../../src/gallery-phone.js';
import { addGalleryPicture } from '../../src/gallery.js';
import { getPlayerCard, getPlayerImageUrl, resolvePersonaAvatarAndName } from '../../src/status-logic.js';
import { getUserAvatar } from '../../../../../personas.js';
import { pickAndProcessImages } from '../../src/utils.js';
import { nameSet, onlineShare, firstSaved, onlineSeed, isOnline, seenHoursAgo, unknownNumber, statusLine, mayTextFirst, sortContacts, CONTACT_SORTS, ONLINE_DEFAULT } from '../../src/phone-contacts-core.js';
import { mountInvites } from '../../src/ui-phone-invites.js';
import { waitsForPress } from '../../src/ui-edit-guard.js';
import { connectStoryTexts, inStoryNow, storyWithoutTexts, redrawStoryTexts } from '../../src/phone-story-texts.js';
import { normalizeStoryTexts, STORY_TEXT_DEFAULTS } from '../../src/phone-story-texts-core.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import { buildPersonaWarning } from '../../src/ui-persona-warning.js';
const MODULE_NAME = 'sillynpc_phone';

/* ============================================================
   RPG PHONE
   A side messenger, separate from the main chat: characters text
   the player about what is happening in the story, and — the point
   of the whole thing — they START conversations on their own, driven
   by a pressure model (idle time, unanswered lines, story stalling,
   time of day), not by a coin flip.
   ============================================================ */

import { slashPromptText, slashQuotedText } from '../../src/slash-text.js';
import { phonePromptHost, DEFAULT_PROMPT_BASE, PROMPT_SHORT_BASE, DEFAULT_PROMPT, PROMPT_SHORT } from '../../src/phone-prompts.js';

const PROMPT_PRESETS = [
    { id: 'main', text: DEFAULT_PROMPT },
    { id: 'short', text: PROMPT_SHORT },
];

/* PHOTO GENERATION — the same engine as the Rabbit Hole's portraits (cloud or ComfyUI),
   with phone-sized defaults. */
const IMG_DEF = {
    enabled: false,
    auto: false,                  // draw as soon as a photo arrives, without a click
    mode: 'auto',                 // 'auto' | 'openai' | 'openrouter' | 'comfy'
    apiUrl: '', apiKey: '', model: '',
    size: '768x1024',
    style: '',
    plain: true,                  // a picture asked for in plain words ("send me a selfie") is drawn as asked
    tpl: 'A photo {NAME} took on their phone and sent in a chat: {CAPTION}. {LOOK} {STYLE} Candid phone photo, natural composition, no text, no watermark.'
};
const COMFY_DEF = {
    ckpt: '', lora: '', loraStrength: 0.8,
    steps: 26, cfg: 6, sampler: 'euler_ancestral', scheduler: 'normal',
    hires: false,
    negative: 'lowres, worst quality, bad anatomy, bad hands, extra fingers, missing fingers, deformed face, asymmetric eyes, blurry, jpeg artifacts, watermark, signature, text, logo, child',
    workflow: '',
    selfieWorkflow: ''            // a ComfyUI workflow just for selfies: the character sheet in, the picture out
};

const defaults = {
    profileId: '',
    maxReplyMessages: 3,                  // most separate messages one reply may hold
    cardMaxChars: 3000,                   // longest profile sent per contact (their lorebook entry, or profile fields)
    mainChatTokens: 50000,                // token budget for the whole main-chat section (messages are sent whole)
    contactAccent: true,     // tint a contact's thread with their Worldkit colour
    enabled: false,
    language: 'en',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey: '',
    model: 'google/gemma-4-31b-it',
    temperature: 0.8,
    contextTokens: 64000,
    maxTokens: 900,         // reply budget; some providers cut hard at their own default
    mainChatMessages: 10,
    prompt: DEFAULT_PROMPT,

    // initiative engine
    threadMemory: 24,       // how much of THIS phone conversation they re-read each time
    initiative: true,
    minGapMinutes: 25,      // no unprompted texts sooner than this
    maxPerDay: 8,           // per character
    quietFrom: 1,           // quiet hours (local), no texts 01:00–07:00
    quietTo: 7,
    notify: true,           // notifications: on the phone, and the browser's own while another window is in front
    noticeApps: null,       // fork: which apps notify, { messages, buzz, spark } (src/phone-notify-core.js, filled in loadSettings)
    sound: true,            // a sound with each

    // ui
    fade: 35,               // how much older messages dim (%)
    uiV2: false,            // one-time nudge of the old right-edge default
    arcDepth: 26,           // how far the column bulges into a semicircle
    bubbleWidth: 260,
    visibleCount: 7,
    offsetRight: 70,
    offsetTop: 90,
    skin: 'arc',            // 'arc' = the floating bubbles; the rest draw a real phone
    phoneSize: 100,         // % — phone skins only
    phoneMin: false,        // tucked away, the corner button brings it back
    poweredOff: false,      // fork: switched off with its own power button; the corner button stays, dimmed
    wallKey: '',            // phone skins: wallpaper, kept in the browser's own storage (only the key is here)
    wallDim: 25,            // % veil over the wallpaper, so the bubbles stay readable
    lite: false,            // arc: drop the glass blur — cheaper on slow machines

    images: null,           // photo generation, see IMG_DEF (filled in loadSettings)
    tts: true,              // ▶ on a voice note speaks it through Tavern's TTS, when it is set up
    ttsAuto: false,
    vision: true,           // the photos you send go to a vision model as pictures, not only as a name
    promptPreset: '',       // which template the prompt came from; 'custom' = your own text
    promptCustom: '',       // your own prompt, kept while a template is in use

    chats: {},              // extra chats with a character: chatId -> { name, label, n }
    mainLabels: {},         // label of a character's first chat: name -> text
    groups: {},             // group chats you made: id (#group:<name>) -> { members: [character names] }
    bridge: {},             // the phone in the story: normalized by normalizeBridge in loadSettings
    bridgeShown: {},        // thread id -> time of the last text already given to the story
    bridgeArmed: false,     // "on request" mode: the next reply carries the texts
    phoneApp: 'home',       // fork: the screen the phone is on: 'home', 'messages' (the list), 'chat' (one conversation), 'contacts', 'buzz' or 'spark'
    openChat: '',           // fork: the conversation the 'chat' screen shows
    rosterSort: 'online',   // Contacts: 'online' (online first), 'faction' (by the Characters menu factions) or 'az'
    arrival: {},            // phone contacts enter the scene: normalized by normalizeArrival in loadSettings (separate from the texts)
    arrivalArmed: false,    // its "on request" mode: the next reply brings them
    threads: {},            // contactId -> [{who:'user'|'char', name, text, ts}]
    active: {},             // contactId -> true (who is on the phone)
    state: {},              // contactId -> {lastInitiative, todayCount, dayStamp, ignored}
    unread: {},             // contactId -> unread counter
    cast: {},               // card name -> "Sam Lee, Mark, Анна": people who live inside one RP card
    aliases: {},            // card name -> "Алекс, Ал": other ways the model writes that name (2.0.1)
    looks: {},              // person -> { useAvatar, refKey, desc }: who they look like on photos
    nsfw: {},               // fork: WorldKit character id -> true when NSFW gallery pictures may be sent or used (off by default)
    galleryPictures: { enabled: false, chance: 20, notWithinDays: 3 },   // fork: unprompted texts may carry a WorldKit gallery picture
    randomPictures: { enabled: false, chance: 10, perDay: 3, pool: [] },  // fork: unprompted texts may come with a picture drawn just now
    lifePhotos: {},         // fork: photos of things and places with posts and texts (src/phone-life-photos-core.js)
    lifeState: {},          // fork: how many of them today, and the last failure
    imageCheck: { mode: '', ok: false, at: 0 },                          // fork: the last check of the picture connection
    invites: {},            // fork: invites to activities and mission requests by text (src/phone-invites-core.js)
    inviteState: {},        // fork: when the last invite came, and how many today
    rivalTexts: true,       // fork: people who dislike you text too, but invite you to nothing (src/phone-rivals-core.js)
    rivalMinutes: 240,      // about one such text every so many real minutes, on average
    rivalPerDay: 2,         // at most so many a day
    rivalState: {},         // when the last one came, and how many today
    storyTexts: { ...STORY_TEXT_DEFAULTS },   // fork: texts the story model writes go to the phone (src/phone-story-texts-core.js)
    storyTaken: {},         // texts of replies that were swiped away, kept in case the reply comes back: reply id -> { at, list }
    muted: {},              // fork (Contacts): name -> true, never texts first (src/phone-contacts-core.js)
    saved: {},              // name -> true, a contact: shown by name; anybody else who writes shows as a number
    fav: {},                // name -> true, a favourite: first in Contacts
    onlineShare: ONLINE_DEFAULT,   // about this many percent are online at once; only people online text first
    contactsV2: false,      // whoever had a conversation was saved once, when Contacts came
    current: ''             // the conversation currently open
};

/* SKINS. 'arc' is the original look — bubbles floating over the page, untouched.
   The other three draw a phone: same contacts, same thread, same bar, inside a case. */
const SKINS = ['arc', 'cute', 'goth', 'lace', 'modern'];
const PHONE_APPS = ['home', 'messages', 'chat', 'contacts', 'buzz', 'spark'];
function isPhoneSkin() { return settings.skin && settings.skin !== 'arc'; }

/* PER-CONTACT ACCENT (fork). A contact's thread is tinted with their Worldkit accent colour.
   The skin itself is global: one phone theme, chosen in the phone settings. */
function contactCard() { const n = currentContact(); return n ? characters.find(c => c.name === n) : null; }
function effectiveSkin() { return settings.skin; }
function contactAccent() {
    const color = String(contactCard()?.color || '').trim();
    return settings.contactAccent !== false && /^#[0-9a-f]{6}$/i.test(color) ? color : '';
}
function applyContactAccent(layer, inChat = true) {
    const color = inChat ? contactAccent() : '';   // the other screens are nobody's: they keep the skin's own colour
    const vars = ['--ph-accent', '--ph-accent-soft', '--ph-dot', '--ph-hover'];
    if (!color || !isPhoneSkin()) { vars.forEach(v => layer.style.removeProperty(v)); return; }
    const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)).join(', ');
    layer.style.setProperty('--ph-accent', color);
    layer.style.setProperty('--ph-accent-soft', `rgba(${rgb}, .3)`);
    layer.style.setProperty('--ph-dot', color);
    layer.style.setProperty('--ph-hover', `rgba(${rgb}, .12)`);
}
const PHONE_PAGE = 30;      // phone skins: messages drawn at once; scrolling up loads 30 more

let settings = {};
let scrollOffset = 0;       // wheel scrolling through history
let phoneWindow = PHONE_PAGE;
let busyFor = null;         // which conversation the running request belongs to
let busy = false;
// Rebuilding innerHTML replays the entry animation on EVERY bubble — that was the
// "chat blinks" the user saw, once a minute when the time labels refresh (and on any
// unrelated re-render). Now a signature decides whether a rebuild is needed at all,
// and already-shown bubbles never animate again.
let lastSig = '';
let lastTabSig = '';
const seenKeys = new Set();
let msgNodes = new Map();    // bubble key -> its element, reused across renders

function loadSettings() {
    if (!extension_settings[MODULE_NAME]) extension_settings[MODULE_NAME] = {};
    settings = Object.assign({}, defaults, extension_settings[MODULE_NAME]);
    // Fork: the speaker tag is for the model, never for the screen - take it out of what was stored.
    try {
        for (const thread of Object.values(settings.threads || {})) {
            for (const m of Array.isArray(thread) ? thread : []) {
                if (m && typeof m.text === 'string') m.text = m.text.replace(buildMarkerRegex(), '').trim();
            }
        }
    } catch (e) { /* damaged settings are handled below */ }
    for (const k of ['threads', 'active', 'state', 'unread', 'diaries', 'cast', 'looks', 'aliases', 'chats', 'mainLabels', 'groups', 'gallery']) if (!settings[k] || typeof settings[k] !== 'object') settings[k] = {};
    settings.groups = normalizeGroups(settings.groups);
    settings.nsfw = normalizeNsfwSwitches(settings.nsfw);
    settings.galleryPictures = normalizeGallerySending(settings.galleryPictures);
    settings.randomPictures = normalizeRandomPictures(settings.randomPictures);
    settings.imageCheck = normalizeImageCheck(settings.imageCheck);
    settings.noticeApps = noticeApps(settings.noticeApps);
    settings.lifePhotos = normalizeLife(settings.lifePhotos);
    settings.lifeState = normalizeLifeState(settings.lifeState);
    settings.invites = normalizeInvites(settings.invites);
    settings.inviteState = normalizeInviteState(settings.inviteState);
    Object.assign(settings, rivalSettings(settings));
    settings.rivalState = normalizeInviteState(settings.rivalState);
    settings.storyTexts = normalizeStoryTexts(settings.storyTexts);
    settings.storyTaken = Object.fromEntries(Object.entries(settings.storyTaken && typeof settings.storyTaken === 'object' ? settings.storyTaken : {}).filter(([, v]) => Array.isArray(v?.list)));
    for (const k of ['muted', 'saved', 'fav']) settings[k] = nameSet(settings[k]);
    settings.onlineShare = onlineShare(settings.onlineShare);
    // The first time Contacts run, nobody the player knows turns into a number.
    if (!settings.contactsV2) {
        settings.saved = firstSaved(settings, id => !String(id).startsWith('#'));
        settings.contactsV2 = true;
    }
    if (!CONTACT_SORTS.includes(settings.rosterSort)) settings.rosterSort = 'online';
    settings.phoneApp = 'home';   // the phone always starts on its home screen
    if (typeof settings.openChat !== 'string') settings.openChat = '';
    // The old "also bring them to the player" tick on the texts setting became its own setting: whoever had it on
    // keeps arrivals in the same mode as their texts.
    if (settings.bridge && settings.bridge.arrive === true && (!settings.arrival || !settings.arrival.mode)) {
        settings.arrival = { mode: BRIDGE_MODES.includes(settings.bridge.mode) ? settings.bridge.mode : 'off' };
    }
    if (settings.bridge) settings.bridge.arrive = false;
    settings.arrival = normalizeArrival(settings.arrival);
    settings.arrivalArmed = settings.arrivalArmed === true;
    settings.bridge = normalizeBridge(settings.bridge);
    if (!settings.bridgeShown || typeof settings.bridgeShown !== 'object' || Array.isArray(settings.bridgeShown)) settings.bridgeShown = {};
    settings.bridgeArmed = settings.bridgeArmed === true;
    for (const k of ['temperature', 'contextTokens', 'mainChatTokens', 'mainChatMessages', 'minGapMinutes', 'maxPerDay', 'quietFrom', 'quietTo', 'arcDepth', 'bubbleWidth', 'visibleCount', 'offsetRight', 'offsetTop', 'fade', 'threadMemory', 'maxTokens', 'phoneSize', 'wallDim']) {
        if (!Number.isFinite(settings[k])) settings[k] = defaults[k];
    }
    // the first build hugged the very right edge and dimmed old messages far too hard —
    // nudge those two once, without touching values the user has since chosen herself
    if (!settings.uiV2) {
        if (settings.offsetRight === 16) settings.offsetRight = 70;
        settings.fade = 35;
        settings.uiV2 = true;
    }
    if (settings.prompt === DEFAULT_PROMPT_BASE) settings.prompt = DEFAULT_PROMPT;
    else if (settings.prompt === PROMPT_SHORT_BASE) settings.prompt = PROMPT_SHORT;
    if (typeof settings.prompt !== 'string' || !settings.prompt.trim()) { settings.prompt = DEFAULT_PROMPT; if (settings.promptPreset === 'custom') settings.promptPreset = 'main'; }
    if (!SKINS.includes(settings.skin)) settings.skin = 'arc';
    // (2.0.2) a hand-edited or damaged settings file: a thread that is not a list, an empty slot
    // or a message whose text is not text no longer stops the whole phone from drawing
    for (const id of Object.keys(settings.threads)) {
        const th = settings.threads[id];
        if (!Array.isArray(th)) { settings.threads[id] = []; continue; }
        settings.threads[id] = th.filter(m => m && typeof m === 'object' && (m.text !== undefined && m.text !== null))
            .map(m => { if (typeof m.text !== 'string') m.text = String(m.text); if (typeof m.name !== 'string') m.name = m.who === 'user' ? (name1 || 'You') : String(m.name ?? id); return m; });
    }
    for (const k of ['cast', 'aliases']) for (const id of Object.keys(settings[k])) if (typeof settings[k][id] !== 'string') delete settings[k][id];
    settings.phoneSize = Math.max(80, Math.min(130, settings.phoneSize));
    settings.wallDim = Math.max(0, Math.min(80, settings.wallDim));
    // photo generation: same shape as the Rabbit Hole's, merged so new fields get defaults
    if (!settings.images || typeof settings.images !== 'object') settings.images = { ...IMG_DEF };
    for (const k in IMG_DEF) if (settings.images[k] === undefined) settings.images[k] = IMG_DEF[k];
    comfyCfg();
    // prompt templates: an existing prompt that is not the stock one is YOUR prompt — keep it as such
    if (!PROMPT_PRESETS.some(p => p.id === settings.promptPreset) && settings.promptPreset !== 'custom') {
        settings.promptPreset = settings.prompt === DEFAULT_PROMPT ? 'main' : 'custom';
    }
    if (settings.promptPreset === 'custom' && !settings.promptCustom) settings.promptCustom = settings.prompt;
    // The saved object is this one from the start: what other screens change in it before the phone's first save is not lost.
    extension_settings[MODULE_NAME] = settings;
}
// The Prompts tab reads and writes the system prompt through this.
phonePromptHost.get = () => ({ prompt: settings.prompt, preset: settings.promptPreset, custom: settings.promptCustom });
phonePromptHost.set = (v) => { if (v.prompt !== undefined) settings.prompt = v.prompt; if (v.preset !== undefined) settings.promptPreset = v.preset; if (v.custom !== undefined) settings.promptCustom = v.custom; saveSettings(); };
function saveSettings() {
    extension_settings[MODULE_NAME] = settings;
    if (typeof saveSettingsDebounced === 'function') saveSettingsDebounced();
}

const L = {
    ru: {
        set_img: 'Фото от персонажей', img_on: 'Рисовать фото, которые они присылают', img_auto: 'Сразу, как пришло',
        img_type: 'Тип API', img_t_auto: 'Определить автоматически', img_t_openai: 'OpenAI — картинки (/images/generations · NavyAI, SD-прокси)',
        img_t_or: 'OpenRouter / картинка из чата (nano-banana, grok)', img_t_comfy: 'ComfyUI — локально, на своей видеокарте',
        img_url: 'URL API картинок', img_key: 'Ключ API картинок', img_model: 'Модель', img_model_ph: 'например flux-schnell или google/gemini-2.5-flash-image',
        img_size: 'Размер', img_style: 'Стиль', img_style_ph: 'например: аниме, мягкий свет', img_tpl: 'Промпт фото · {CAPTION} {NAME} {LOOK} {STYLE}',
        img_borrowed: 'Подключение взято из Кроличьей норы.', img_develop: 'Проявить', img_drawing: 'Рисую…', img_retry: 'Не вышло — нажми, чтобы повторить',
        img_off: 'Включи «Фото от персонажей» в настройках телефона.', img_retrying: 'Фото: попытка {a} из {b}…', img_cancel: 'Остановить', img_redo: 'Перерисовать',
        comfy_state0: 'ещё не проверяли', comfy_test: '🔌 Проверить', comfy_ckpt: 'Модель (чекпойнт)', comfy_first: 'первая по списку',
        comfy_lora: 'Лора', comfy_nolora: 'без лоры', comfy_lstr: 'Сила', comfy_sampler: 'Сэмплер', comfy_sched: 'Планировщик', comfy_steps: 'Шаги',
        comfy_hires: 'Второй проход — чётче, но дольше', comfy_neg: 'Негативный промпт', comfy_wf: 'Свой воркфлоу (необязательно)',
        comfy_ok: '✓ на связи · моделей {c} · лор {l}', comfy_from_lens: ' · адрес из Линзы', comfy_wait: 'проверяю…',
        e_noaddr: 'Впиши адрес ComfyUI в «URL API картинок», например http://127.0.0.1:8188',
        e_net: 'Не достучаться до ComfyUI: {base}. Он запущен с флагом --enable-cors-header?',
        e_nockpt: 'В ComfyUI нет ни одной модели — положи чекпойнт в models/checkpoints.',
        e_node: 'ComfyUI отказался: {m}', e_exec: 'ComfyUI упал во время рисования: {m}', e_ctime: 'ComfyUI не закончил за {s} с — задача снята с очереди.',
        e_badjson: 'Свой воркфлоу — не JSON. В ComfyUI нужно «Save (API Format)».', e_noprompt: 'В своём воркфлоу нет %prompt% — все фото вышли бы одинаковыми.',
        e_nocfg: 'Заполни URL и модель в настройках фото.', e_time: 'Не дождались картинки за {s} с.', e_key: 'Ключ не подошёл — проверь ключ для фото.',
        e_404: 'Провайдер не знает такой модели — проверь название.', e_429: 'Провайдер ограничил частоту запросов. Подожди минуту.',
        e_5xx: 'Провайдер отвечает ошибкой {n} — повторяли, не помогло. Попробуй позже или смени модель.', e_other: 'Не вышло нарисовать: {m}',
        e_empty: 'в ответе нет картинки',
        set_voice: 'Голосовые', tts_on: 'Озвучивать голосом Таверны (TTS)', tts_auto: 'Сразу проговаривать новые',
        tts_none: 'TTS в Таверне не настроен — включи его в расширении «TTS».',
        tts_novoice: 'У {name} нет голоса — назначь его в TTS (Voice Map) или задай [Default Voice].',
        set_wall: 'Обои', wall_pick: 'Выбрать картинку', wall_clear: 'Убрать', wall_dim: 'Вуаль', wall_nostore: 'Хранилище браузера недоступно — обои не сохранить.',
        set_lite: 'Без размытия под облачками (быстрее)',
        look_title: 'Внешность для фото', look_upload: 'Своя картинка', look_clear: 'Убрать', look_ava: 'Использовать аватарку',
        look_ph: 'Внешность: глаза, волосы — длина и цвет, телосложение, одежда…', look_scan: '👁 Распознать по картинке', look_scanning: 'Смотрю…',
        look_noref: 'Нет картинки — загрузи свою или включи аватарку.', look_err: 'Не вышло распознать: {m}. Нужна модель, которая видит картинки (например Gemini).',
        look_src_own: 'своя картинка', look_src_lens: 'из Линзы', look_src_ava: 'аватарка', look_src_none: 'без картинки — только описание',
        cast_title: 'Персонажи внутри этой карточки', cast_ph: 'Кто в карточке: имя, имя', alias_ph: 'Другие имена: прозвище, …', cast_tip: 'Имена персонажей карточки, через запятую', alias_tip: 'Как ещё модель пишет это имя: прозвища, сокращения. Для персонажа внутри карточки: Другое имя = Персонаж',
        msg_edit: 'Изменить', msg_del: 'Удалить', msg_del_sure: 'Нажмите ещё раз, чтобы удалить', msg_save: 'Сохранить (Enter)', msg_cancel: 'Отмена (Esc)', set_preset: 'Шаблон', pr_main: 'Основной', pr_short: 'Короткие ответы', pr_custom: 'Свой',
        set_quiet_to: 'до', set_memory: 'Память', set_test: 'Проверить связь', api_hint: 'Пусто — возьмётся ключ Tavern RPG Engine.',
        api_borrowed: 'Ключ взят из {src}', api_nokey: 'Ключа нет — впиши свой или включи Tavern RPG Engine.',
        api_wait: 'проверяю…', api_badkey: 'Ключ не подошёл.', api_http: 'Провайдер ответил {n}.', api_ok: '✓ на связи',
        api_nomodel: 'модели {m} у провайдера нет', api_unreach: 'Не достучаться до {url}',
        title: 'Телефон', hdr: 'RPG Телефон',
        ph: 'Написать…', caption_ph: 'Подпись к фото…', pend_remove: 'Убрать', roster: 'Контакты', no_chars: 'Нет доступных персонажей.',
        power_off: 'Выключить', power_on: 'Включить', power_is_off: 'Телефон выключен', set_power: 'Питание',
        power_hint: 'Пока телефон выключен, никто не пишет и не публикует посты, а история о нём не знает. Переписка сохраняется.',
        set_enable: 'Включить телефон', set_lang: 'Язык', set_api: 'API',
        set_url: 'URL — https://openrouter.ai/api/v1', set_key: 'API-ключ', set_model: 'Модель — например google/gemma-4-31b-it', set_temp: 'Температура',
        set_ctx: 'Контекст, токены', set_msgs: 'Из основного чата',
        set_maxtok: 'Длина ответа, токены', truncated: 'Ответ обрезан провайдером — увеличь «Длину ответа».',
        set_prompt: 'Системный промпт', set_reset: 'Вернуть стандартный',
        set_init: 'Инициатива', set_init_on: 'Пишут первыми',
        set_gap: 'Пауза, мин', set_max: 'В день, не больше',
        set_quiet: 'Тихие часы, с', set_notices: 'Уведомления', set_notify: 'Показывать уведомления', set_sound: 'Звук уведомлений', set_notice_messages: 'Сообщения: новые сообщения', set_notice_buzz: 'Buzz: ответы вам, упоминания и реакции на ваши посты', set_notice_spark: 'Spark: лайки, пары и сообщения',
        set_notices_note: 'Приложение, выключенное здесь, молчит, но значок с числом новых остаётся. В тихие часы уведомления приходят без звука, кроме ответов на то, что вы только что написали.', set_arc: 'Изгиб', set_width: 'Ширина', set_vis: 'Видно',
        set_fade: 'Затухание, %', regen_title: 'Перегенерировать ответ',
        group_chat: 'Групповой чат', cancel_title: 'Отменить', cancelled: 'Отменено.',
        set_thmem: 'Из переписки',
        timeout: 'Модель не ответила вовремя — попробуй ещё раз.', open_chat: 'Открыть переписку',
        set_right: 'Справа, px', set_top: 'Сверху, px',
        nokey: 'Сначала укажи API-ключ в настройках телефона.',
        noactive: 'Пока некому писать: открой «Контакты» и выбери имя.',
        err: 'Телефон не отвечает (ошибка ИИ).',
        clear: 'Очистить переписку', cleared: 'Переписка очищена.', clear_confirm: 'Точно стереть: {name}?',
        ask_photo: 'Попросить прислать фото', ask_photo_off: 'Попросить фото: включи генерацию фото в настройках телефона',
        set_vision: 'Пусть персонажи видят фото, которые я отправляю',
        br_hdr: 'Отправлять сообщения из телефона в основной чат', br_mode: 'Режим', br_off: 'Выключено', br_manual: 'Вручную (кнопка)', br_random: 'Случайно (шанс на каждый ответ)', br_always: 'Всегда (каждый ответ)',
        br_msgs_hint: 'Сколько последних сообщений из каждой переписки попадает в один ответ. Если их больше, уходят только последние.',
        br_max_hint: 'Сколько недавних переписок отправляется вместе (сначала самые свежие). При 3 и четырёх активных переписках уйдут 3 самые свежие.',
        ar_hdr: 'Контакты из телефона приходят в следующую сцену', ar_always: 'Всегда (каждый ответ, для проверки)', ar_random: 'Случайно (шанс на каждый ответ)',
        ar_mode_hint: 'Отдельно от настройки выше, и сообщения НЕ отправляет. Только сообщает модели истории, что персонажи, которым вы писали, приходят в следующую сцену, если их там ещё нет.',
        ar_chance: 'Шанс для каждого, %', ar_chance_hint: 'Каждая активная переписка бросает этот шанс на каждом ответе. 100% — приходят все, с кем есть активная переписка: при четырёх переписках придут все четыре персонажа.',
        ar_cooldown_hint: 'Минимум столько ответов между двумя приходами. При 100% не используется.',
        ar_max: 'Сколько переписок могут прийти (1-8)', ar_max_hint: 'Сколько персонажей может прийти одновременно, сначала те, кому писали недавно. Приходят только те, с кем есть активная переписка и кого ещё нет в сцене.',
        ar_placement_note: 'Попадает в промпт там же, где и сообщения выше (те же глубина, роль и порядок), сразу после них.',
        ar_ask: 'Привести их в следующую сцену', ar_cancel: 'Отмена', ar_asked: 'В следующем ответе контакты из телефона придут в сцену.', ar_preview: 'Показать, кто пришёл бы сейчас', ar_notice: 'Приходят в историю: {names}', ar_prev_title: 'Контакты приходят в сцену: проверка (ничего не отправлено)',
        br_arrive: 'Если персонажа нет в сцене, пусть история приведёт его к игроку',
        br_mode_hint: 'Иногда последние сообщения из телефона попадают к модели истории, и персонаж может о них вспомнить. В чате они не показываются.',
        br_test: 'проверка', br_default: 'по умолчанию', br_chance_where: 'Работает в случайном режиме.', br_chance_set: 'Шанс: {n}%.',
        br_chance: 'Шанс, %', br_chance_hint: '5 — редко. 100 = в каждом ответе, для проверки (пауза не учитывается)',
        br_cooldown: 'Пауза (ответов между разами)', br_msgs: 'Сколько последних сообщений', br_max: 'Переписок сразу (1-4)',
        br_onlynew: 'Только сообщения, которых ещё не давали', br_onlyscene: 'Только те, кто в сцене (случайный режим)', br_notify: 'Показывать небольшое уведомление, когда это случается',
        br_inlist: 'Показать в списке промптов SillyTavern (Chat Completion)', br_inlist_hint: 'Блок становится записью списка: глубина 0, система, порядок 500 — потом его можно переставить там. Роль ниже действует, только если список выключен.', br_order: 'Порядок вставки',
        br_depth: 'Глубина', br_role: 'Роль', br_role_system: 'Система', br_role_user: 'Пользователь', br_role_assistant: 'Ассистент',
        br_instr: 'Инструкция', br_instr_hint: '<<contact>> и <<user>> заменяются именами.', br_instr_reset: 'Сбросить',
        br_ask: 'Передать сообщения в следующий ответ', br_cancel: 'Отмена', br_asked: 'Следующий ответ получит сообщения из телефона.', br_cancelled: 'Отменено.',
        br_preview: 'Показать, что отправилось бы сейчас', br_notice: 'Сообщения из телефона переданы в историю: {names}',
        br_prev_title: 'Телефон в истории: проверка (ничего не отправлено)', br_prev_fire: 'Сработало бы: да', br_prev_nofire: 'Сработало бы: нет', br_prev_reason: 'Причина', br_prev_none: '(нечего отправлять)',
        vision_failed: 'Эта модель не смогла посмотреть фото, поэтому они увидели только его название.',
        attach: 'Прикрепить фото или файлы', attach_limit: 'За раз — не больше 8 вложений; лишние пропущены.',
        just_now: 'только что', min_ago: '{n} мин назад', hr_ago: '{n} ч назад', day_ago: '{n} дн назад',
        online: 'на связи', typing: 'печатает…', typing_who: '{name} печатает…', earlier: 'Раньше', minimize: 'Свернуть', contacts: 'Контакты',
        set_skin: 'Скин', skin_arc: 'Облачка', skin_cute: 'Милый', skin_goth: 'Готика', skin_lace: 'Кружево', skin_modern: 'Обычный',
        set_size: 'Размер', phone_back: 'Телефон свёрнут — нажми, чтобы открыть'
    },
    en: {
        set_img: 'Photos from characters', img_on: 'Draw the photos they send', img_auto: 'As soon as they arrive',
        img_type: 'API type', img_t_auto: 'Detect automatically', img_t_openai: 'OpenAI images (/images/generations · NavyAI, SD proxies)',
        img_t_or: 'OpenRouter / chat image (nano-banana, grok)', img_t_comfy: 'ComfyUI — local, on your own GPU',
        img_url: 'Image API URL', img_key: 'Image API key', img_model: 'Model', img_model_ph: 'e.g. flux-schnell or google/gemini-2.5-flash-image',
        img_size: 'Size', img_style: 'Style', img_style_ph: 'e.g. anime, soft light', img_tpl: 'Photo prompt · {CAPTION} {NAME} {LOOK} {STYLE}',
        img_borrowed: 'Connection borrowed from the main connection.', img_develop: 'Develop', img_drawing: 'Drawing…', img_retry: 'Failed — click to retry',
        img_off: 'Turn on "Photos from characters" in the phone settings.', img_retrying: 'Photo: attempt {a} of {b}…', img_cancel: 'Stop', img_redo: 'Redraw',
        comfy_state0: 'not checked yet', comfy_test: '🔌 Check', comfy_ckpt: 'Model (checkpoint)', comfy_first: 'first in the list',
        comfy_lora: 'LoRA', comfy_nolora: 'no LoRA', comfy_lstr: 'Strength', comfy_sampler: 'Sampler', comfy_sched: 'Scheduler', comfy_steps: 'Steps',
        comfy_hires: 'Second pass — sharper, but slower', comfy_neg: 'Negative prompt', comfy_wf: 'Your own workflow (optional)',
        comfy_ok: '✓ connected · models {c} · LoRAs {l}', comfy_from_lens: ' · address from Lens', comfy_wait: 'checking…',
        e_noaddr: 'Enter the ComfyUI address in "Image API URL", e.g. http://127.0.0.1:8188',
        e_net: 'Cannot reach ComfyUI at {base}. Is it running with --enable-cors-header?',
        e_nockpt: 'ComfyUI has no models — put a checkpoint into models/checkpoints.',
        e_node: 'ComfyUI refused: {m}', e_exec: 'ComfyUI failed while drawing: {m}', e_ctime: 'ComfyUI did not finish in {s} s — the job was removed from the queue.',
        e_badjson: 'Your workflow is not JSON. In ComfyUI use "Save (API Format)".', e_noprompt: 'Your workflow has no %prompt% — every photo would come out the same.',
        e_nocfg: 'Fill in the URL and model in the photo settings.', e_time: 'No picture arrived within {s} s.', e_key: 'The picture API rejected the key. Check the Image API key in the photo settings: it is separate from your text connection, and ComfyUI needs none.',
        e_404: 'The provider does not know this model — check the name.', e_429: 'The provider is rate-limiting. Wait a minute.',
        e_5xx: 'The provider answers with error {n} — retried, no luck. Try later or switch models.', e_other: 'Could not draw: {m}',
        e_empty: 'no picture in the answer',
        set_voice: 'Voice notes', tts_on: 'Speak them in the contact\'s voice', tts_auto: 'Speak new ones right away',
        tts_none: 'The voice engine is not answering — check it in the Worldkit voice settings.',
        tts_novoice: '{name} has no voice — pick one on their Worldkit page.',
        set_wall: 'Wallpaper', wall_pick: 'Choose image', wall_clear: 'Remove', wall_dim: 'Veil', wall_nostore: 'Browser storage is unavailable — the wallpaper cannot be saved.',
        set_lite: 'No blur behind the bubbles (faster)',
        look_title: 'Looks for photos', look_upload: 'Own picture', look_clear: 'Remove', look_ava: 'Use the avatar',
        look_ph: 'Looks: eyes, hair length and colour, build, outfit…', look_scan: '👁 Read from the picture', look_scanning: 'Looking…',
        look_noref: 'No picture — upload one or enable the avatar.', look_err: 'Could not read it: {m}. This needs a model that can see images (e.g. Gemini).',
        look_src_own: 'own picture', look_src_lens: 'from Lens', look_src_ava: 'avatar', look_src_none: 'no picture — description only',
        cast_title: 'Characters inside this card', cast_ph: 'In this card: name, name', alias_ph: 'Other names: nickname, …', cast_tip: 'Names of the characters in this card, comma-separated', alias_tip: 'Other ways the model writes this name: nicknames, short names. For someone inside the card: Other name = Character',
        msg_edit: 'Edit', msg_del: 'Delete', msg_del_sure: 'Click again to delete', msg_save: 'Save (Enter)', msg_cancel: 'Cancel (Esc)', set_preset: 'Template', pr_main: 'Main', pr_short: 'Short replies', pr_custom: 'My own',
        set_quiet_to: 'to', set_memory: 'Memory', set_test: 'Test connection', api_hint: 'Empty — the Tavern RPG Engine key is used.',
        api_borrowed: 'Key borrowed from {src}', api_nokey: 'No key — enter one or enable Tavern RPG Engine.',
        api_wait: 'checking…', api_badkey: 'The key was rejected.', api_http: 'The provider answered {n}.', api_ok: '✓ connected',
        api_nomodel: 'the provider has no model {m}', api_unreach: 'Cannot reach {url}',
        title: 'Phone', hdr: 'RPG Phone',
        ph: 'Type a message…', caption_ph: 'Add a caption…', pend_remove: 'Remove', roster: 'Contacts', no_chars: 'No characters available.',
        power_off: 'Power off', power_on: 'Power on', power_is_off: 'The phone is off', set_power: 'Phone is powered on in the story',
        power_hint: 'While the phone is off, nobody texts or posts, and nothing from it is added to the story. Your chats are kept.',
        set_enable: 'Enable the phone', set_lang: 'Language', set_api: 'API',
        set_url: 'URL — https://openrouter.ai/api/v1', set_key: 'API key', set_model: 'Model — e.g. google/gemma-4-31b-it', set_temp: 'Temperature',
        set_ctx: 'Context, tokens', set_msgs: 'From the main chat',
        set_maxtok: 'Reply length, tokens', truncated: 'The provider cut the reply — raise "Reply length".',
        set_prompt: 'System prompt', set_reset: 'Restore default',
        set_init: 'Initiative', set_init_on: 'They text first',
        set_gap: 'Pause, min', set_max: 'Per day, at most',
        set_quiet: 'Quiet hours, from', set_notices: 'Notifications', set_notify: 'Show notifications', set_sound: 'Play a sound with them', set_notice_messages: 'Messages: new texts', set_notice_buzz: 'Buzz: replies to you, mentions and reactions to your posts', set_notice_spark: 'Spark: likes, matches and messages',
        set_notices_note: 'An app switched off here shows and plays nothing, and still counts what is new on its icon. In quiet hours they come without a sound, except an answer to what you just wrote.', set_arc: 'Arc', set_width: 'Width', set_vis: 'Shown',
        set_fade: 'Fade, %', regen_title: 'Regenerate the reply',
        group_chat: 'Group chat', cancel_title: 'Cancel', cancelled: 'Cancelled.',
        set_thmem: 'From this thread',
        timeout: 'The model did not answer in time — try again.', open_chat: 'Open conversation',
        set_right: 'Right, px', set_top: 'Top, px',
        nokey: 'Set the API key in the phone settings first.',
        noactive: 'Nobody to text yet: open Contacts and tap a name.',
        err: 'The phone stays silent (AI error).',
        clear: 'Clear thread', cleared: 'Thread cleared.', clear_confirm: 'Really erase: {name}?',
        ask_photo: 'Ask for a photo', ask_photo_off: 'Ask for a photo: turn on photo generation in the phone settings',
        set_vision: 'Let characters see the photos I send',
        br_hdr: 'Send phone texts to the main chat', br_mode: 'Mode', br_off: 'Off', br_manual: 'Manual (button)', br_random: 'Random (a chance each reply)', br_always: 'Always (every reply)',
        br_msgs_hint: 'The most texts that go into one reply, per conversation. If a conversation has more than this, only its latest texts are sent.',
        br_max_hint: 'How many of your recent conversations are sent together (the most recently texted first). With 3 here and 4 active conversations, the 3 newest go.',
        ar_hdr: 'Phone contacts enter the next scene', ar_always: 'Always (every reply, for testing)', ar_random: 'Random (a chance each reply)',
        ar_mode_hint: 'Separate from the setting above, and it sends NO texts. It only tells the story model that characters you have been texting arrive in the next scene, if they are not already in it. Use it to have people turn up after you text them.',
        ar_chance: 'Chance each, %', ar_chance_hint: 'Each active conversation rolls this chance on every reply. 100% means everyone you have an active conversation with arrives: with four active conversations, all four characters arrive in the next scene.',
        ar_cooldown_hint: 'At least this many replies between two arrivals. Not used at 100%.',
        ar_max: 'Conversations that can arrive (1-8)', ar_max_hint: 'The most characters who can arrive at once, the most recently texted first. Only people with an active conversation who are not in the scene already can arrive.',
        ar_placement_note: 'It goes in the prompt in the same place as the texts above (same depth, role and order settings), right after them.',
        ar_ask: 'Bring them into the next scene', ar_cancel: 'Cancel', ar_asked: 'The next reply will have your phone contacts arrive.', ar_preview: 'Preview who would arrive now', ar_notice: 'Arriving in the story: {names}', ar_prev_title: 'Phone contacts enter the scene: preview (nothing was sent)',
        br_arrive: 'If the person is not in the scene, tell the story to bring them to the player',
        br_mode_hint: 'Sends the actual text messages from your recent phone conversations to the story model with the next reply, so characters can bring them up or react. The texts are never shown in the chat. Separate from the setting below, which only brings characters into the scene.',
        br_test: 'testing', br_default: 'default', br_chance_where: 'Used in Random mode.', br_chance_set: 'Chance set to {n}%.',
        br_chance: 'Chance, %', br_chance_hint: '5 is rare. 100 = every reply, for testing (ignores the cooldown)',
        br_cooldown: 'Cooldown (replies between two times)', br_msgs: 'Texts given (latest)', br_max: 'Conversations at once (1-4)',
        br_onlynew: 'Only texts not given before (not used in Always mode)', br_onlyscene: 'Only people who are in the scene (random mode)', br_notify: 'Show a small notice when it happens',
        br_inlist: "Show in SillyTavern's prompt list (Chat Completion)", br_inlist_hint: 'The block becomes a prompt-list entry: depth 0, system, order 500 to start with, and you can move it there afterwards. The role below only applies when the list is switched off.', br_order: 'Injection order',
        br_depth: 'Depth', br_role: 'Role', br_role_system: 'System', br_role_user: 'User', br_role_assistant: 'Assistant',
        br_instr: 'Instruction', br_instr_hint: '<<contact>> and <<user>> are replaced by the names.', br_instr_reset: 'Reset',
        br_ask: 'Bring the texts into the next reply', br_cancel: 'Cancel', br_asked: 'The next reply will carry the phone texts.', br_cancelled: 'Cancelled.',
        br_preview: 'Preview what would be sent now', br_notice: 'Phone texts sent to the story: {names}',
        br_prev_title: 'Phone in the story: preview (nothing was sent)', br_prev_fire: 'Would fire: yes', br_prev_nofire: 'Would fire: no', br_prev_reason: 'Reason', br_prev_none: '(nothing to send)',
        vision_failed: 'This model could not look at the photo, so they only saw its name.',
        attach: 'Attach photos or files', attach_limit: 'Up to 8 attachments at once; the rest were skipped.',
        just_now: 'just now', min_ago: '{n} min ago', hr_ago: '{n} h ago', day_ago: '{n} d ago',
        online: 'online', typing: 'typing…', typing_who: '{name} is typing…', earlier: 'Earlier', minimize: 'Minimize', contacts: 'Contacts',
        set_skin: 'Skin', skin_arc: 'Bubbles', skin_cute: 'Cute', skin_goth: 'Gothic', skin_lace: 'Lace', skin_modern: 'Classic',
        set_size: 'Size', phone_back: 'The phone is tucked away — click to open'
    }
};
function t(k, v) {
    const lang = settings.language === 'en' ? 'en' : 'ru';
    let s = (L[lang] && L[lang][k] !== undefined) ? L[lang][k] : (L.ru[k] !== undefined ? L.ru[k] : k);
    if (v) for (const key in v) s = s.split('{' + key + '}').join(v[key]);
    return s;
}
function genLang() { return settings.language === 'en' ? 'English' : 'Russian'; }

// only our own thumbnails (data:image/…) may become an <img src>; anything else in
// the stored thread — a hand-edited settings file, an import — is dropped
function safeImg(src) {
    const s = String(src || '');
    return /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(s) ? escapeHtml(s) : '';
}
function escapeHtml(x) {
    return String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function cleanLine(x, max = 400) {
    const s = String(x ?? '').trim();
    if (s.length < 1 || !/\p{L}|\[/u.test(s)) return null;
    if (/^(null|undefined|n\/?a|none|нет|-?\d+)$/i.test(s)) return null;
    return s.slice(0, max);
}

/* ============================================================
   MEDIA + NAME PREFIX
   The model writes "Name: ..." on every line (the prompt asks for
   it) — the name already sits in the bubble header, so repeating it
   inside the text is noise. It also sends media as bracket tags,
   which deserve to LOOK like media instead of raw brackets.
   ============================================================ */
function stripNamePrefix(text, names) {
    // BUG FIX (2.0.1): any leading "Word:" was cut off — "Note: buy milk" came out as
    // "buy milk", "Слушай: я тут подумала" as "я тут подумала", the player's own texts
    // included. Only a NAME is taken off now: the sender's own (passed in), written
    // "Name:", "**Name:**" or "[Name]:" — anything else is part of the message.
    // (2.0.0: a bracket never starts a name, so "[фото: закат]" keeps its head.)
    const s = String(text || '');
    const list = (Array.isArray(names) ? names : [names]).map(n => String(n || '').trim().toLowerCase()).filter(Boolean);
    if (!list.length) return s;
    if (/^\s*\[/.test(s) && !/^\s*\[[^\]]*\]\s*[:：]/.test(s)) return s;   // "[Alex: печатает…]" is a remark
    const m = RE_NAME_HEAD.exec(s);
    return m && list.includes(m[1].trim().toLowerCase()) ? s.slice(m[0].length) : s;
}
// "Name:", "**Name:**", "**Name**:", "*Name:*", "__Name__:", "[Name]:", "Name：" — a name of
// up to 40 characters at the very start of a line, its colon, and whatever wraps them
// (2.0.2) the name starts and ends on a character, so the spaces around it can be read
// only one way — "   Alex   :" with thousands of spaces used to take seconds
const RE_NAME_HEAD = /^\s*(?:(?:\*\*|__|\*|_)\s*)?\[?([^:：\[\]*_\s](?:[^:：\[\]*_\n]{0,38}[^:：\[\]*_\s])?)\]?\s*(?:(?:\*\*|__|\*|_)\s*)?[:：](?:\s*(?:\*\*|__|\*|_)(?=\s))?\s*(?=\S)/u;

// NOTE on \p{L}: JavaScript's \w is ASCII-only, so "голосов\w*" matched just "голосов"
// and the leftover "ое сообщение:" ended up inside the caption ("ое сообщение: холодный
// смешок"). Every Cyrillic stem below uses \p{L} with the /u flag instead.
// The tag may also be a PREFIX with real text after it —
// "[voice message: soft tone] Don't try to catch up all at once" — so each pattern
// captures the caption AND whatever follows the closing bracket.
// BUG FIX (2.0.1): the keyword had no end — "[фотография: закат]" became a photo of
// "графия: закат", "[фотограф пришёл]" a photo of "граф пришёл", "[голоса за дверью]" a
// voice note "а за дверью", "[voicemail: …]" one of "mail: …". Every keyword now ends on
// a word boundary and lists its own forms (фотка, фотографию, голосовуха…). Also taken:
// a verb in front ("[скинула фотку: …]", "[отправил голосовое: …]"), an emoji in or
// before the tag ("📷 [фото: …]", "[🎤 голосовое: …]"), round brackets "(фото: …)".
function mediaRe(words) {
    const EMO = '(?:[\\p{Extended_Pictographic}\\u{FE0F}\\u{200D}]\\s*)*';
    const VERB = '(?:(?:sent|sends|sending|shares?|sharing|attach(?:es|ed)?|отправил[аи]?|отправляю|скинул[аи]?|скидываю|прислал[аи]?|присылаю|записал[аи]?)\\s+)?(?:a\\s+|an\\s+)?';
    const KW = `${VERB}(?:${words})(?![\\p{L}\\p{N}])(?:\\s+of(?![\\p{L}]))?`;
    // [ … ] with anything but "]" inside; ( … ) only with a colon or a dash, or bare —
    // "(картинка висит на стене)" is a stage direction, "(фото: закат)" is a photo.
    // OPTIMIZATION (2.0.2): the caption used to be "\s*(.*?)\s*" — three ways to read every
    // run of spaces, so "[фото:" and two thousand spaces with no "]" froze the page for
    // seconds (in 2.0.0 too). A caption now starts and ends on a character and takes each
    // run of spaces whole: one way to read it, linear time.
    const cap = close => `((?:[^\\${close}\\s](?:[^\\${close}\\s]|\\s+(?=[^\\${close}\\s]))*)?)`;
    return new RegExp(`^${EMO}(?:\\[\\s*${EMO}${KW}\\s*(?:[:\\-–—]\\s*)?${cap(']')}\\s*\\]|\\(\\s*${EMO}${KW}(?:\\s*[:\\-–—]\\s*${cap(')')})?\\s*\\))\\s*([\\s\\S]*)$`, 'iu');
}
const RE_PHOTO = mediaRe('photo(?:graph)?s?|pics?|picture|image|selfie|snapshot|фото(?:графи\\p{L}*|чк\\p{L}*)?|фотк\\p{L}*|изображени\\p{L}*|селфи|картинк\\p{L}*|снимок|снимк\\p{L}*');
const RE_VOICE = mediaRe('voice(?:\\s*(?:message|note|memo))?|voicemail|audio(?:\\s*(?:message|note))?|голосов\\p{L}*(?:\\s*сообщени\\p{L}*)?|голос|аудио(?:\\s*сообщени\\p{L}*)?|аудиосообщени\\p{L}*');
const RE_SYSTEM = mediaRe('SYSTEM(?:\\s+message)?|СИСТЕМА|системное(?:\\s+сообщение)?');
const RE_FILE = mediaRe('file|document|attachment|файл|документ|вложени\\p{L}*');
// a whole tag in emphasis — "*[фото: закат]*", "_(photo: tea)_" — is still the tag
function unwrapEmphasis(s) {
    const m = /^(\*\*|__|\*|_)\s*([\[(][\s\S]*)$/u.exec(s);
    if (!m) return s;
    const inner = m[2].trimEnd();
    return inner.endsWith(m[1]) ? inner.slice(0, -m[1].length).trimEnd() : s;
}
function mediaMatch(re, s) {
    // a tag is short: no closing bracket in the first 1200 characters — not a tag (and no
    // regex ever walks a huge unclosed line)
    const close = s.search(/[\])]/);
    if (close < 0 || close > 1200) return null;
    const m = re.exec(s);
    return m ? { caption: (m[1] ?? m[2] ?? '').trim(), rest: (m[3] || '').trim() } : null;
}

// "Sam Lee: [voice message: …]" — a sender name of one to three capitalised words
// (spaces allowed) in front of the line. Used to recognise a speaker the card does not
// name (an NPC of a world card) and to see the media tag behind such a prefix.
// BUG FIX (2.0.1): "[Фото: закат]" on a line of its own was read as a sender called
// "Фото" saying "закат]" — a bracket in front of a name now needs its pair ("[Sam]:").
// A full-width colon "Sam：" counts as a colon.
const RE_SENDER_NAME = "\\p{Lu}[\\p{L}\\p{M}'’.\\-]*(?:\\s\\p{Lu}[\\p{L}\\p{M}'’.\\-]*){0,2}";
const RE_SENDER = new RegExp(`^(?:\\[(${RE_SENDER_NAME})\\]|(${RE_SENDER_NAME}))\\s*[:：]\\s*(.+)$`, 'u');
function splitSender(line) {
    const m = RE_SENDER.exec(String(line || '').trim());
    const name = m && (m[1] || m[2]);
    if (!name || name.length > 32 || /^(?:system|система)$/i.test(name)) return null;
    return { name, rest: m[3].trim() };
}

// A world card writes "Академия…: Sam Lee: text" — a second name behind the card's.
// Taken as the real sender when it is a known character or a two-to-three-word name
// ("Sam Lee"); a single capitalised word ("Note: …") is too risky to read as a name.
function nestedSender(text, extra) {
    const sp = splitSender(text);
    if (!sp || sp.rest.length < 1) return null;
    const hit = (extra || []).find(n => n.toLowerCase() === sp.name.toLowerCase());
    if (hit) return { name: hit, rest: sp.rest };
    const known = characters.some(c => c && c.name === sp.name);
    return (known || /\s/.test(sp.name)) ? sp : null;
}

/* ONE CARD, MANY PEOPLE (2.0.0). An RP card can hold a whole cast. Who lives in it comes
   from the names you list for that card in «Кто на связи». Those names are
   always read as senders, single-word ones too ("Mark: …"). */
function castList(name) {
    const out = [];
    const add = n => { n = String(n || '').trim().slice(0, 32); if (n && n !== name && !out.some(x => x.toLowerCase() === n.toLowerCase())) out.push(n); };
    String(settings.cast?.[name] || '').split(/[,;\n]/).forEach(add);
    return out.slice(0, 30);
}
/* (2.0.2) Other ways the model writes a name, kept per card in «Ещё зовут»:
   "Алекс, Ал" are the card itself; "Марк = Mark" is someone living inside it. */
function aliasPairs(card) {
    return String(settings.aliases?.[card] || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean).map(x => {
        const i = x.indexOf('=');
        if (i < 0) return { alias: x, to: card };
        const a = x.slice(0, i).trim(), b = x.slice(i + 1).trim();
        return a && b ? { alias: a, to: b } : null;
    }).filter(Boolean);
}
// every other name of one person, whichever card's field it was written in
function aliasesOf(name) {
    const k = String(name || '').trim().toLowerCase();
    const out = [];
    if (!k) return out;
    for (const card of Object.keys(settings.aliases || {})) for (const p of aliasPairs(card)) if (p.to.toLowerCase() === k) out.push(p.alias);
    return out;
}
// the person an alias stands for, looked up in the fields of these cards
function byAlias(cand, cards) {
    const k = String(cand || '').trim().toLowerCase();
    if (!k) return null;
    for (const card of cards || []) for (const p of aliasPairs(card)) if (p.alias.toLowerCase() === k) return p.to;
    return null;
}
function castOfContact(id) {
    const out = [];
    for (const n of contactMembers(id)) for (const c of castList(n)) if (!out.includes(c)) out.push(c);
    return out;
}

// classify a line into a bubble kind; media keeps its caption AND any spoken text
function classify(text) {
    let s = String(text || '').trim();
    // BUG FIX (2.0.0): a media tag behind a sender name ("Sam Lee: [sent a photo: …]")
    // was shown as plain text — the tag must start the line to be recognised
    if (s && s[0] !== '[') { const sp = splitSender(s); if (sp && /^[\[(*_]/.test(sp.rest)) s = sp.rest; }
    const t = unwrapEmphasis(s);
    let m = mediaMatch(RE_PHOTO, t);
    if (m) return { type: 'image', text: m.rest, caption: m.caption };
    m = mediaMatch(RE_VOICE, t);
    if (m) return { type: 'voice', text: m.rest, caption: m.caption };
    m = mediaMatch(RE_FILE, t);
    if (m) return { type: 'file', text: m.rest, caption: m.caption };
    m = mediaMatch(RE_SYSTEM, t);
    if (m) return { type: 'system', text: [m.caption, m.rest].filter(Boolean).join(' '), caption: '' };
    // (2.0.1) "[Alex печатает… с мягкой, глубокой нежностью]" — a remark, not words:
    // on its own it is a status line, in front of words it heads the bubble in italics
    const n = t[0] === '[' ? /^\[([^\]]*)\]([\s\S]*)$/.exec(t) : null;
    if (n && /\p{L}/u.test(n[1])) return { type: 'note', text: n[2].trim(), caption: n[1].trim() };
    return { type: 'text', text: s, caption: '' };
}

// a stable pseudo-duration and waveform, derived from the caption
function voiceMeta(caption) {
    let h = 0;
    for (const c of String(caption || 'v')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const secs = 8 + (h % 68);                      // 0:08 … 1:15
    const bars = [];
    let x = h || 1;
    for (let i = 0; i < 26; i++) { x = (x * 1103515245 + 12345) >>> 0; bars.push(22 + (x % 78)); }
    return { dur: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, bars };
}

/* ============================================================
   SOUND + NOTIFICATION (self-contained: the main-chat push
   extension never fires for phone messages)
   ============================================================ */
/* The words of a voice note. The model writes them two ways: after the tag, `[voice message: soft] "I missed you."`,
   or inside it, `[voice message: "I missed you."]`. Inside, they land in the caption, which used to leave
   nothing to read aloud. A caption that is only a tone ("a quiet laugh") is not speech and is not read. */
function voiceWords(kind, speaker) {
    const quoted = (x) => /^["“«]/.test(String(x || '').trim());
    const raw = String(kind.text || '').trim() || (quoted(kind.caption) ? String(kind.caption).trim() : '');
    const clean = raw.replace(/^["“«]+|["”»]+$/g, '').trim();
    return clean ? stripNamePrefix(clean, speaker) : '';
}

let speakNextVoice = false;   // set while a voice message that was asked for arrives
let audioCtx = null;
function actx() {
    if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => { });
    return audioCtx;
}
/** Two notes for words, one soft one for a like. Until the page has been pressed once, browsers allow no sound: then there is none. */
function chime(soft = false) {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const ac = actx(); if (!ac) return;
    const play = () => {
        const master = ac.createGain(); master.gain.value = soft ? 0.2 : 0.45; master.connect(ac.destination);
        const beep = (f, at, dur) => {
            const o = ac.createOscillator(), g = ac.createGain();
            o.type = 'sine'; o.frequency.setValueAtTime(f, at);
            g.gain.setValueAtTime(0.0001, at);
            g.gain.exponentialRampToValueAtTime(0.5, at + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
            o.connect(g); g.connect(master); o.start(at); o.stop(at + dur + 0.02);
        };
        const t0 = ac.currentTime + 0.02;
        if (soft) beep(990, t0, 0.14); else { beep(880, t0, 0.12); beep(1320, t0 + 0.11, 0.16); }
    };
    if (ac.state === 'running') { play(); return; }
    // asleep: it may wake now, but a sound kept for later would be a surprise
    const asked = Date.now(); ac.resume().then(() => { if (Date.now() - asked < 1000) play(); }).catch(() => { });
}

/* NOTIFICATIONS (fork, Dec 29 2026). notifyPlayer is the one way in for every app on the phone: it looks at the settings,
   shows the notification (modules/phone/notices.js), and sounds. Texts come to it by themselves, from pushRaw. */
let soundAt = 0;
const notices = createNotices({
    icon: (app) => ({ buzz: BUZZ_ICON, spark: SPARK_ICON })[app] || MESSAGES_ICON,
    screen: () => { const l = document.getElementById('rph-layer'); return l && l.style.display !== 'none' && l.classList.contains('rph-phone') ? l.querySelector('.rph-screen') : null; },
    press: (n) => n.open(),
});
/**
 * @param {object} n an Event of src/phone-notify-core.js, with open() where a press leads, done() once it is in front of the
 *   player, and answer: true when the player just asked for it. `seen`: only the sound, it is being read already.
 */
function notifyPlayer(n, { seen = false } = {}) {
    if (!phoneOn() || !settings.noticeApps[n.app]) return;
    if (!seen && n.done?.()) return;
    // likes kept for later make no sound either
    const up = settings.notify && !seen ? notices.add(n) : seen || levelOf(n.kind) > 1;
    if (!up) return;
    const now = Date.now();
    if (soundsNow({ on: settings.sound, quiet: quietNow(sceneClock(undefined, 'phone')), answer: n.answer, last: soundAt, now })) { soundAt = now; chime(levelOf(n.kind) < 2); }
    if (settings.notify) browserNotice(n);
}
/** The browser's own, while another window is in front. */
function browserNotice(n) {
    if (document.hasFocus()) return;
    try {
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
        const w = noticeWords(n);
        const ch = characters.find(c => c.name === n.face);
        const icon = ch?.avatar ? (ch.avatar.startsWith('data:') ? ch.avatar : `${location.origin}${ch.avatar}`) : undefined;
        const b = new Notification(w.title, { body: shorten(n.text || w.app, 160), icon, silent: true, tag: `worldkit-${n.key}` });
        b.onclick = () => { window.focus(); if (!n.done?.()) n.open(); };
        setTimeout(b.close.bind(b), 12000);
    } catch (e) { console.debug('[Phone] notification error', e); }
}
/** The texts that came in one go, by conversation: { msgs, seen }. */
const freshTexts = new Map();
/** A text from somebody has just been put in its thread. It counts as new unless it is being read, and is told of with the others of its reply. */
function textArrived(id, msg) {
    if (isMuted(id)) return;
    if (isPerson(id)) settings.active[id] = true;   // whoever texts is on the phone
    const seen = isReading(id);
    if (!seen) settings.unread[id] = (settings.unread[id] || 0) + 1;
    if (!freshTexts.size) setTimeout(tellTexts, 0);
    const f = freshTexts.get(id) || { msgs: [], seen };
    if (!isMuted(msg.name)) f.msgs.push(msg);
    freshTexts.set(id, f);
}
function tellTexts() {
    const list = [...freshTexts]; freshTexts.clear();
    for (const [id, { msgs, seen }] of list) {
        if (!msgs.length || !contactList().includes(id)) continue;
        const yours = (settings.threads[id] || []).findLast(m => m.who === 'user');
        notifyPlayer({
            app: 'messages', kind: 'text', key: `messages|${id}`, names: [contactLabel(id)], count: msgs.length, text: msgs.map(m => messageWords(id, m)).join(' '),
            face: isPerson(id) && isSaved(id) ? id : '', answer: Boolean(yours) && Date.now() - yours.ts < ANSWER_MS,
            open: () => { openPhone(); openContact(id, 'messages'); },
            // read, muted, or taken back with the story reply it came in
            done: () => isReading(id) || isMuted(id) || !contactList().includes(id) || !msgs.some(m => settings.threads[id]?.includes(m)),
        }, { seen });
    }
    renderButton(); renderBubbles();
}
/** What Buzz and Spark tell of. `at(e)` is whether it is being looked at, `go(e)` opens it once the app is on the screen. */
function appNotice(app, at, go) {
    return (e) => {
        const names = e.names.filter(n => !isMuted(n)); if (!names.length) return;
        const chat = String(getContext().chatId || '');
        notifyPlayer({
            ...e, app, names, key: `${app}|${e.key}`, face: names[0],
            open: () => { openPhone(); if (appNow() !== app) { ({ buzz, spark })[app].start(); goApp(app); } go(e); },
            done: () => String(getContext().chatId || '') !== chat || names.every(isMuted) || at(e),
        });
    };
}

/* WHOSE CARD A CONTACT IS (fork). Everything here is kept under the contact's name. settings.who remembers the card
   behind each name ({ name, id }), so a renamed card, a renamed faction or a second character of the same name never
   parts anybody from their texts. A thread from before that fits several characters asks whose it is, and keeps a copy
   in settings.beforeIds first. */
const BY_CONTACT = ['threads', 'active', 'state', 'unread', 'diaries', 'cast', 'looks', 'aliases', 'mainLabels', 'gallery', 'bridgeShown', 'muted', 'saved', 'fav'];
function contactNames() {
    const names = new Set();
    for (const k of BY_CONTACT) for (const n of Object.keys(settings[k] || {})) if (!isGroup(n) && !chatInfo(n) && !String(n).startsWith(CHAT_PREFIX)) names.add(n);
    for (const c of Object.values(settings.chats || {})) if (c?.name) names.add(c.name);
    for (const g of Object.values(settings.groups || {})) for (const m of g?.members || []) names.add(m);
    return [...names];
}
function moveContact(from, to) {
    cancelRequestFor(from);
    for (const k of BY_CONTACT) {
        if (settings[k]?.[from] === undefined) continue;
        const empty = Array.isArray(settings[k][to]) && !settings[k][to].length;
        if (settings[k][to] === undefined || empty) { settings[k][to] = settings[k][from]; delete settings[k][from]; }
    }
    for (const id of [to, ...chatsOf(from)]) for (const m of settings.threads[id] || []) if (m.who === 'char' && m.name === from) m.name = to;
    for (const c of Object.values(settings.chats || {})) if (c?.name === from) c.name = to;
    for (const g of Object.values(settings.groups || {})) if (g?.members) g.members = g.members.map(m => (m === from ? to : m));
    if (settings.current === from) settings.current = to;
    if (settings.openChat === from) settings.openChat = to;
    for (const k of ['follow', 'hidden', 'passed']) { const m = settings.buzz?.[k]; if (m && m[from] !== undefined) { if (m[to] === undefined) m[to] = m[from]; delete m[from]; } }
    if (settings.spark) renameInSpark(settings.spark, from, to);
    saveSettings();
    phoneChanged(from);
    phoneChanged(to);
    lastSig = '';
    setTimeout(() => { renderBubbles(true); }, 0);
}
function followContacts() {
    if (!Array.isArray(settings.who)) settings.who = [];
    const changed = followNames(settings.who, contactNames(), {
        chat: false,
        ask: 'Several characters go by "{name}". Whose texts, pictures and settings are the ones on the phone under that name?',
        copy: (name) => {
            const was = Object.fromEntries(BY_CONTACT.filter(k => settings[k]?.[name] !== undefined).map(k => [k, settings[k][name]]));
            settings.beforeIds = [...(settings.beforeIds || []), structuredClone({ name, at: Date.now(), was })].slice(-20);
        },
        move: moveContact,
    });
    if (changed) saveSettings();
}

/* ============================================================
   THREADS  (keyed by character, NOT by chat — so the phone keeps
   working when a chat is closed or the player is elsewhere)
   ============================================================ */
function threadOf(name) {
    if (!Array.isArray(settings.threads[name])) {
        settings.threads[name] = [];
        // Whose it is, is noted right away: a second card with this name may come before the next chat is opened.
        queueMicrotask(followContacts);
    }
    return settings.threads[name];
}
/** `quiet`: an old text put back, which is no news. */
function pushRaw(id, msg, { quiet = false } = {}) {
    const th = threadOf(id);
    // several bubbles of one reply used to share the same millisecond; a unique time
    // per message is what regenerate and the photo queue use to find it again
    const prev = th.length ? th[th.length - 1].ts : 0;
    if (!(msg.ts > prev)) msg.ts = prev + 1;
    // Fork: the story's clock when it was sent, so "two hours ago" means two hours in the story.
    if (msg.sc === undefined) { const c = sceneClock(undefined, 'phone'); msg.sc = c ? c.ms : null; if (c?.chat) msg.scChat = c.chat; }
    th.push(msg);
    if (th.length > 200) forgetMessages(th.splice(0, th.length - 200));   // keep the store bounded
    if (msg.who === 'char' && !quiet) textArrived(id, msg);
    saveSettings();
    // Fork: lets Worldkit's vectors follow the thread. Not awaited; it only schedules work.
    eventSource.emit('sillynpc-phone-changed', id);
    if (msg.who === 'char') {
        const kind = classify(msg.text);
        if (kind.type === 'image' && !msg.life && imgCfg().enabled && imgCfg().auto) setTimeout(() => queuePhoto(id, msg, false), 0);
        if (kind.type === 'voice' && settings.tts && (settings.ttsAuto || speakNextVoice)) { const w = voiceWords(kind, msg.name); if (w) setTimeout(() => speakVoice(msg.name, w, id, toneForCaption(kind.caption)), 0); }
    }
}
function pushMsg(name, who, text, from) {
    pushRaw(name, { who, name: from || name, text, ts: Date.now() });
}
// fork: a photo message the phone draws now, from a pool workflow when there is one
function pushRandomPhoto(id, rnd, words, from) {
    const isPhoto = classify(words).type === 'image';
    const text = isPhoto ? words : `[sent a photo: ${String(words).replace(/[\[\]]/g, '').slice(0, 300)}]`;
    const msg = { who: 'char', name: from || id, text, ts: Date.now(), rnd };
    const st = stateOf(id);
    Object.assign(st, countRandom(st, st.dayStamp || new Date().toDateString()));
    pushRaw(id, msg);
    setTimeout(() => queuePhoto(id, msg, false), 0);
}
// fork: a photo of a thing or a place, drawn by the life photos. wkKept: it is a file already, nothing to move
function pushLifePhoto(id, text, from) {
    const msg = { who: 'char', name: from || id, text, ts: Date.now(), life: true, wkKept: true };
    pushRaw(id, msg);
    void drawLifePhoto(id, msg);
}
async function drawLifePhoto(contactId, m, manual = false) {
    const id = photoId(contactId, m); if (genState.get(id) === 'busy') return;
    genState.set(id, 'busy'); genRev++; renderBubbles();
    try {
        const kind = classify(m.text); const file = await lifePhotos.draw(kind.caption || kind.text);
        const live = findMsg(contactId, m.ts, m.text); if (live) { live.gen = file; saveSettings(); }
        genState.delete(id);
    } catch (e) {
        if (m.gen) genState.delete(id); else genState.set(id, { err: e.message });   // an older picture stays
        if (manual) toastr.warning(e.message, PRODUCT_NAME); else console.info('[Phone] no life photo:', e.message);
    }
    genRev++; renderBubbles();
}
// fork: a photo message whose picture is a WorldKit gallery file. The tag carries what the AI reads of it,
// so the main chat gets the description; the gallery notes when it was sent.
function pushGalleryPhoto(id, pic, words, from) {
    const text = galleryPhotoText(pic.entry, galleryNameOf, classify(words).type === 'image' ? classify(words).text : words);
    pushRaw(id, { who: 'char', name: from || id, text, ts: Date.now(), gen: pic.entry.file, gal: { char: pic.char.id, id: pic.entry.id } });
    markGallerySent(pic.char, pic.entry);
}
function stateOf(name) {
    if (!settings.state[name]) settings.state[name] = { lastInitiative: 0, todayCount: 0, dayStamp: '', ignored: 0 };
    return settings.state[name];
}
function activeNames() {
    return Object.keys(settings.active).filter(n => settings.active[n]);
}

/* ============================================================
   CONTACTS
   Every character is a SEPARATE conversation (its own history,
   its own initiative), plus one optional group thread where the
   whole party of the open group chat texts together.
   ============================================================ */
const GROUP_PREFIX = '#group:';
function isGroup(id) { return String(id || '').startsWith(GROUP_PREFIX); }
function groupContactId() {
    try {
        const ctx = getContext();
        if (!ctx.groupId) return null;
        const g = (ctx.groups || []).find(x => String(x.id) === String(ctx.groupId));
        return g ? GROUP_PREFIX + (g.name || ctx.groupId) : null;
    } catch (e) { return null; }
}
function groupMemberNames(id) {
    // A group you made: its own members, the ones that still exist.
    const own = membersOf(settings.groups, id, characters.map(c => c?.name).filter(Boolean));
    if (own) return own;
    try {
        const ctx = getContext();
        const wanted = String(id).slice(GROUP_PREFIX.length);
        // BUG FIX (1.9.0): no fallback to "whatever group is open" — a renamed or
        // deleted group used to text as the members of a DIFFERENT group.
        const g = (ctx.groups || []).find(x => String(x.name || x.id) === wanted);
        const out = [];
        (g?.members || []).forEach(m => {
            const ch = characters.find(c => c.avatar === m) || characters.find(c => c.name === m);
            if (ch?.name) out.push(ch.name);
        });
        return out.slice(0, 6);
    } catch (e) { return []; }
}
/* Fork: more than one chat with the same character. The first chat is the character's own name;
   every further one is "#chat:<name>:<n>" with its own thread, labels and unread count. */
const CHAT_PREFIX = '#chat:';
function chatInfo(id) { return (settings.chats && settings.chats[id]) || null; }
function baseName(id) { const c = chatInfo(id); return c ? c.name : id; }
function labelOf(id) {
    const c = chatInfo(id);
    return String((c ? c.label : (settings.mainLabels || {})[id]) || '').trim();
}
function chatsOf(name) {
    const extra = Object.keys(settings.chats || {}).filter(id => settings.chats[id].name === name)
        .sort((a, b) => settings.chats[a].n - settings.chats[b].n);
    return [name, ...extra];
}
function contactLabel(id) {
    if (isGroup(id)) return String(id).slice(GROUP_PREFIX.length);
    const c = chatInfo(id);
    const label = labelOf(id);
    if (c) return `${shownAs(c.name)} · ${label || `chat ${c.n}`}`;
    return label ? `${shownAs(id)} · ${label}` : shownAs(id);
}

/* CONTACTS (fork, src/phone-contacts-core.js): everyone may text unless muted, people go on and off line through the story
   day, and somebody not saved shows as a number. */
function isPerson(id) { return !isGroup(id) && !chatInfo(id) && !String(id || '').startsWith(CHAT_PREFIX); }
const isMuted = (name) => settings.muted?.[baseName(name)] === true;
const isSaved = (name) => settings.saved?.[baseName(name)] === true;
const isFav = (name) => settings.fav?.[baseName(name)] === true;
/** How the phone shows somebody: their name once saved, else a number. The model always knows who they are. */
function shownAs(name) { const n = baseName(name); return !n || isSaved(n) || isUserName(n) || !characters.some(c => c.name === n) ? n : unknownNumber(n); }
/** Which part of the story day it is, for who is online: the story's clock, else the computer's. */
function onlineSeedNow() {
    const c = sceneClock(undefined, 'phone');
    const d = new Date();
    return onlineSeed(c ? { dateText: c.dateText, hour: c.hour } : { dateText: d.toDateString(), hour: d.getHours() });
}
const onlineNow = (name, seed = onlineSeedNow()) => !isMuted(name) && isOnline(baseName(name), seed, settings.onlineShare);
function setSaved(name, on) { const n = baseName(name); if (on) settings.saved[n] = true; else delete settings.saved[n]; saveSettings(); lastSig = ''; lastTabSig = ''; }
function setMuted(name, on) {
    const n = baseName(name);
    buzz.passOver(n);   // muted once, Buzz does not follow them for a circle again
    if (on) { settings.muted[n] = true; delete settings.active[n]; if (settings.current === n) settings.current = ''; }
    // unmuted, their conversation is back in Messages
    else { delete settings.muted[n]; if (Array.isArray(settings.threads[n]) && settings.threads[n].length) settings.active[n] = true; }
    saveSettings(); lastSig = ''; lastTabSig = '';
}
/** Who is dead in this chat, lower-case: the dead send no texts. */
function deadSet() { return new Set([...(inviteKit()?.dead?.() || []).map(n => String(n).toLowerCase()), ...deadNames()]); }
/** Everybody who could be on the phone: characters of this chat (a faction switched off for it stays off), not the player. */
function phonePeople() { return [...new Set(characters.map(c => c?.name).filter(Boolean))].filter(n => !isUserName(n) && isInChat(n)); }
function contactMembers(id) { return isGroup(id) ? groupMemberNames(id) : [baseName(id)]; }
function newChatWith(name) {
    const used = chatsOf(name).map(id => (chatInfo(id) ? chatInfo(id).n : 1));
    const n = Math.max(1, ...used) + 1;
    const id = `${CHAT_PREFIX}${name}:${n}`;
    settings.chats[id] = { name, label: '', n };
    settings.active[id] = true;
    settings.threads[id] = [];
    saveSettings();
    return id;
}
function renameChat(id, label) {
    const clean = String(label || '').trim().slice(0, 40);
    if (chatInfo(id)) settings.chats[id].label = clean;
    else if (clean) settings.mainLabels[id] = clean;
    else delete settings.mainLabels[id];
    saveSettings();
}
/** Tells the vectors (and anything else listening) that a conversation's texts changed. */
function phoneChanged(id) {
    try { eventSource.emit('sillynpc-phone-changed', id); } catch (e) { /* nobody listening */ }
}

/** A reply being written for one of these conversations is stopped: it would land in a thread that moved or went. */
function cancelRequestFor(...ids) {
    if (busy && ids.includes(busyFor)) cancelRequest();
}

function deleteChat(id) {
    if (!chatInfo(id)) return;
    const name = baseName(id);
    cancelRequestFor(id);
    forgetMessages(settings.threads[id]);
    delete settings.threads[id]; delete settings.state[id]; delete settings.unread[id]; if (settings.diaries) delete settings.diaries[id];
    delete settings.active[id]; delete settings.chats[id];
    if (settings.current === id) settings.current = name;
    saveSettings();
    phoneChanged(id);   // its remembered texts go too
}
/** Swaps what is in an extra chat with the character's first chat: the messages, the labels, all of it. */
function swapWithMain(id) {
    const c = chatInfo(id);
    if (!c) return;
    const main = c.name;
    cancelRequestFor(id, main);
    for (const k of ['threads', 'state', 'unread', 'diaries']) {
        const a = settings[k][main]; const b = settings[k][id];
        if (b === undefined) delete settings[k][main]; else settings[k][main] = b;
        if (a === undefined) delete settings[k][id]; else settings[k][id] = a;
    }
    const mainLabel = settings.mainLabels[main];
    if (c.label) settings.mainLabels[main] = c.label; else delete settings.mainLabels[main];
    c.label = mainLabel || '';
    saveSettings();
}
/* WHO IS ONLINE (fork): anyone who is not in the current scene, and never the player.
   Returns a test, built once per call so the scene is read once. */
function awayFromScene() {
    const here = sceneNames();
    return (name) => !isUserName(name) && !here.has(String(name || '').trim().toLowerCase());
}
function contactList() {
    // A character switched off for this chat (or their whole faction) is not on the phone, whatever was switched on before.
    const list = activeNames().filter(id => isGroup(id) || isInChat(baseName(id)));
    const gid = groupContactId();
    if (gid && !list.includes(gid) && settings.active[gid]) list.unshift(gid);
    return list;
}
// BUG FIX: the corner counter could show 2 while the phone had no messages: it added up what
// was left over for contacts since switched off and for messages since deleted. Now only the
// contacts in the phone count, and never more than the messages from them that are really there.
function unreadOf(id) {
    const n = Number(settings.unread[id]) || 0;
    if (!n) return 0;
    const th = Array.isArray(settings.threads[id]) ? settings.threads[id] : [];
    let theirs = 0;
    for (const m of th) if (m && m.who !== 'user') theirs++;
    return Math.min(n, theirs);
}
function currentContact() {
    const list = contactList();
    if (!list.length) return null;
    if (settings.current && list.includes(settings.current)) return settings.current;
    settings.current = list[0];
    return settings.current;
}
/** Opens a conversation on the phone's screen. `from` is the screen Back returns to (left out: as it was). */
function openContact(id, from = '') {
    if (from) chatFrom = from;
    keepAppScroll();
    if (!settings.active[id]) settings.active[id] = true;
    settings.phoneApp = 'chat';
    settings.openChat = id;
    lastSig = '';
    phoneWindow = PHONE_PAGE;
    settings.current = id;
    delete settings.unread[id];
    scrollOffset = 0;
    saveSettings();
    renderBubbles();
}
/** Whether the player has this conversation in front of them: a text that lands there is not a new one. */
function isReading(id) { return !phoneTucked() && appNow() === 'chat' && currentContact() === id; }

/* ============================================================
   TIME — they must feel the clock and the calendar
   ============================================================ */
/** With the calendar linked: the card ids of a thread, and how long ago (story ms) one of them was last in the story. */
const idsOf = (names) => names.map(n => recordOf(n)?.id).filter(Boolean);
const lastMet = (names) => calendarSeen('phone', (m) => names.some(n => m.name === n || messageInvolves(n, m.mes)));

function timeContext(lastTs, lastSc, names = [], th = []) {
    // Fork: the time is the story's, read from the header of the latest message. The real
    // clock is only the fallback for a chat that has no header at all.
    const clock = sceneClock(undefined, 'phone');
    if (!clock) return realTimeContext(lastTs);
    const h = clock.hour;
    const partOfDay = h < 5 ? 'deep night' : h < 11 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night';
    let gap = '';
    if (lastTs) {
        const mins = lastSc != null ? Math.max(0, Math.floor((clock.ms - lastSc) / 60000)) : null;
        if (mins === null) gap = '';
        else if (mins < 2) gap = 'They wrote to you moments ago.';
        else if (mins < 60) gap = `${mins} minutes have passed in the story since the last message.`;
        else if (mins < 60 * 24) gap = `${Math.floor(mins / 60)} hours have passed in the story since the last message.`;
        else gap = `${Math.floor(mins / 1440)} days have passed in the story since the last message.`;
    } else gap = 'This is the first message in this thread.';
    if (calendarClock('phone')) {
        // The calendar knows the real gap: it is said outright, or that there is none, so nobody makes one up.
        // The text just written is not the gap: what came before it is.
        const before = lastContact(th, clock.ms);
        const at = storyTimeOf(before.last, clock);
        gap = [gapWords({ player: name1, first: !before.last, justNow: before.justNow, gapMs: at != null ? Math.max(0, clock.ms - at) : null, metMs: lastMet(names), span: spanText }), dayWords(calendarDays('phone'), idsOf(names), name1)].filter(Boolean).join(' ');
    }
    const where = clock.place ? ` ${clock.place} is where ${name1 || 'the player'} is.` : '';
    const weather = clock.weather ? ` Weather there: ${clock.weather}.` : '';
    return `[STORY TIME: ${clock.dateText}, ${clock.timeText} - ${partOfDay}.${where}${weather} ${gap}]`;
}
function realTimeContext(lastTs) {
    const now = new Date();
    const days = settings.language === 'en'
        ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
        : ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
    const partOfDay = now.getHours() < 5 ? 'deep night' : now.getHours() < 11 ? 'morning'
        : now.getHours() < 17 ? 'afternoon' : now.getHours() < 22 ? 'evening' : 'night';
    let gap = '';
    if (lastTs) {
        const mins = Math.floor((Date.now() - lastTs) / 60000);
        if (mins < 2) gap = 'They wrote to you moments ago.';
        else if (mins < 60) gap = `${mins} minutes have passed since the last message.`;
        else if (mins < 60 * 24) gap = `${Math.floor(mins / 60)} hours have passed since the last message.`;
        else gap = `${Math.floor(mins / 1440)} days have passed since the last message.`;
    } else gap = 'This is the first message in this thread.';
    return `[REAL TIME: ${now.toLocaleDateString()} (${days[now.getDay()]}), ${clockText(now.getHours(), now.getMinutes())} — ${partOfDay}. ${gap}]`;
}
/** A message's story time, when it can be set against this chat's clock (sent in this chat); null otherwise. */
function storyTimeOf(msg, clock) {
    if (!msg || msg.sc == null || !clock) return null;
    if (msg.scChat && clock.chat && msg.scChat !== clock.chat) return null;
    return clock.ms >= msg.sc ? msg.sc : null;   // a story time ahead of now (a branch back) is not trusted
}
function agoLabel(ts, sc, scChat) {
    // Fork: in story minutes when the message knows its story time, real ones otherwise.
    const clock = sc != null ? sceneClock(undefined, 'phone') : null;
    const at = storyTimeOf({ sc, scChat }, clock);
    const m = at != null ? Math.max(0, Math.floor((clock.ms - at) / 60000)) : Math.floor((Date.now() - ts) / 60000);
    if (m < 2) return t('just_now');
    if (m < 60) return t('min_ago', { n: m });
    if (m < 1440) return t('hr_ago', { n: Math.floor(m / 60) });
    return t('day_ago', { n: Math.floor(m / 1440) });
}

/* ============================================================
   RPG DIARY BRIDGE
   The phone only carries the last few main-chat messages; the Diary
   holds the whole shared history — long-term memory, the character's
   own private entries, the bond, NPC dossiers. Reading it makes them
   text like people who actually remember you.
   ============================================================ */
function diaryStates() {
    try { return extension_settings['rpg_diary']?.chatStates || {}; } catch (e) { return {}; }
}
// Is this character actually part of the chat that is open right now? (Only the OPEN
// chat's membership is knowable from here.)
function openChatHas(name) {
    return isInChat(name);
}

// The diary that genuinely belongs to THIS character — and nothing else. An earlier
// build fell back to "whatever chat is open", which could feed one character another
// story's memory entirely. Now: no match → no diary block at all.
function diaryStateFor(name) {
    const all = diaryStates();
    const keys = Object.keys(all);
    if (!keys.length || !name) return null;
    let curId = null;
    try { curId = getContext().chatId; } catch (e) { }

    // 1) the open chat — only if this character is really in it (most up to date)
    if (curId && all[curId] && openChatHas(name)) return all[curId];

    // 2) a diary written BY this character (richest one wins)
    const byAuthor = keys.filter(k => all[k] && all[k].author === name);
    if (byAuthor.length) {
        byAuthor.sort((a, b) => (all[b].entries?.length || 0) - (all[a].entries?.length || 0));
        return all[byAuthor[0]];
    }

    // 3) a diary whose NPC dossier lists them (they are a side character there)
    const mention = keys.filter(k => (all[k]?.npcs || []).some(n => n && n.name === name));
    if (mention.length) {
        mention.sort((a, b) => (all[b].entries?.length || 0) - (all[a].entries?.length || 0));
        return all[mention[0]];
    }

    return null;   // deliberately nothing: better no memory than someone else's
}
function clip(x, n) { return String(x || '').replace(/\s+/g, ' ').trim().slice(0, n); }

// a phone contact with no character card can still have a Diary dossier
function diaryPersonaOf(name) {
    const st = diaryStateFor(name);
    const n = (st?.npcs || []).find(x => x && x.name === name);
    if (!n) return null;
    return [n.role, n.note, n.look].filter(Boolean).join('; ').replace(/\s+/g, ' ').slice(0, 300);
}

/* ============================================================
   CONTEXT from the main chat + the character card
   ============================================================ */
// BUG FIX (1.9.0). The open chat's tail went to EVERY contact: text Alex while
// Nina's chat is open, and Alex got Nina's story as "what is happening right
// now". The story is now passed only to characters who are really in the open chat —
// the same check the diary already used (openChatHas).
/** The story's last messages that involve these people, at most `count`: { m, i } with the place in the chat. */
function involvedStory(names, count) {
    const chat = getContext().chat || [];
    const n = Math.max(0, count);
    if (!n || !Array.isArray(names) || !names.length) return [];
    const from = Math.max(0, chat.length - Math.max(40, n * 6));
    return chat.slice(from).map((m, i) => ({ m, i: from + i }))
        .filter(({ m }) => !m.is_system && names.some(nm => messageInvolves(nm, m.mes))).slice(-n);
}
/* The main story as a contact sees it (fork).

   Not the tail of the chat handed to everybody, and not only to people standing in the
   scene: the recent lines of the main story where THIS person is involved - they spoke, or
   somebody spoke of them. Somebody who has been away still knows what was said to them or
   about them, and somebody who was never mentioned is told nothing. Speaker tags are left as written. */
function mainChatContext(names, count) {
    try {
        if (!Array.isArray(names) || !names.length) return '';
        const chat = getContext().chat || [];
        if (!chat.length) return '';
        const n = Math.max(0, count === undefined ? settings.mainChatMessages : count);
        if (!n) return '';
        // Messages go in whole. The story section as a whole has a token budget instead:
        // the newest involved messages are kept until it is full, older ones are dropped.
        const budget = Math.max(500, settings.mainChatTokens || 50000);
        const lines = [];
        let used = 0;
        for (const { m } of involvedStory(names, n).reverse()) {
            const line = `${m.name}: ${storyWithoutTexts(m, names).replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim()}`;
            const cost = estTokens(line);
            if (lines.length && used + cost > budget) break;
            lines.unshift(line); used += cost;
        }
        const tail = lines.join('\n');
        return tail ? `[WHAT HAS HAPPENED IN THE STORY THAT INVOLVES YOU (the main roleplay, for context - the phone chat is separate):\n${tail}\n]` : '';
    } catch (e) { console.warn('[Phone] story context left out', e); return ''; }
}
// rough and deliberately pessimistic: ~3 characters per token (Cyrillic is denser)
function estTokens(x) { return Math.ceil(String(x || '').length / 3); }
function cardOf(name) {
    const ch = characters.find(c => c.name === name);
    if (!ch) {
        const dp = diaryPersonaOf(name);   // no card, but the Diary knows them
        return dp ? `${name}: ${dp}` : `${name}: a character of this story.`;
    }
    const parts = [ch.description, ch.personality, ch.scenario].filter(Boolean).join('\n').replace(/\s+/g, ' ');
    return `${name}: ${parts.slice(0, Math.max(200, settings.cardMaxChars || 3000))}`;
}
function threadContext(name, limit = Math.max(2, settings.threadMemory || 24)) {
    const th = threadOf(name).slice(-limit);
    if (!th.length) return '';
    const you = name1 || 'You';
    // Fork: each text says how long ago it was sent, by the story's clock first, so the replies know
    // whether a message is from a minute or a week ago: "Mira (22 minutes ago): ...".
    const time = bridgeTime();
    return th.map(m => {
        const ago = agoText(m, time);
        return `${m.who === 'user' ? you : m.name}${ago ? ` (${ago})` : ''}: ${m.text}`;
    }).join('\n');
}

/* ============================================================
   API
   ============================================================ */
// A hung request used to leave "typing…" forever with no way out: no timeout, no
// abort, and `busy` stayed true so nothing could be sent or regenerated again.
let currentAbort = null;
let watchdog = null;
const REQUEST_TIMEOUT_MS = 90000;

// BUG FIX (1.9.0). Cancel freed `busy` at once, but the aborted request still ended
// later with its own finishRequest() — and if a new message had been sent meanwhile,
// that late call switched off the NEW request (no "typing…", no way to cancel it, a
// third request could start on top). Every request now carries a number; only the
// one that owns `busy` may release it, and a cancelled one never writes its answer.
let reqSeq = 0;
function beginRequest(contactId) { busy = true; busyFor = contactId || null; return ++reqSeq; }
function isCurrent(rq) { return rq === reqSeq; }
function finishRequest(rq) {
    if (rq !== undefined && rq !== reqSeq) return;
    busy = false;
    busyFor = null;
    currentAbort = null;
    if (watchdog) { clearTimeout(watchdog); watchdog = null; }
}
function cancelRequest() {
    if (currentAbort) { try { currentAbort.abort(); } catch (e) { } }
    reqSeq++;                      // whatever is in flight is stale from now on
    finishRequest();
    renderBubbles();
}
// BUG FIX (1.9.0): the watchdog's abort looked exactly like a press on ✕, so a hung
// model was reported as «Отменено». It now aborts with its own reason.
function requestFailed(e, rq, tag) {
    if (!isCurrent(rq)) return;    // cancelled — already reported by cancelRequest
    if (e && e.name === 'TimeoutError') toastr.warning(t('timeout'));
    else if (e && e.name === 'AbortError') { /* cancelled on purpose: nothing to report */ }
    else {
        console.error('[Phone] ' + tag + ' error', e);
        // Fork: say what actually went wrong, not just that something did.
        const why = String((e && (e.message || e.name)) || e || '').slice(0, 200);
        toastr.warning(why ? `${t('err')} (${why})` : t('err'));
    }
}

/* ------------------------------------------------------------
   ENDPOINT HANDLING — reaching the server only. Nothing about messages,
   contacts, initiative or any prompt changes here.
   1. An empty key falls back to Tavern RPG Engine's. An address YOU typed always
      wins: borrowing takes only what is missing, never the URL. A local backend
      needs no key, so a placeholder is used rather than a borrowed one.
   2. OpenAI-style backends live under /v1; without it LM Studio and KoboldCpp
      reject the path outright.
   There is no response_format anywhere in this module, so nothing needs gating
   for local backends — that is why the usual third helper is absent.
   ------------------------------------------------------------ */
function normalizeBase(url) {
    let u = String(url || '').trim().replace(/\s+/g, '');
    if (!u) return u;
    u = u.replace(/\/+$/, '');
    u = u.replace(/\/(chat\/completions|completions|images|images\/generations|embeddings)$/i, '');
    if (!/\/v\d+($|\/)/i.test(u)) u += '/v1';
    return u;
}
function isLocalEndpoint(url) {
    const u = String(url || '').toLowerCase();
    if (!u) return false;
    return /(^|\/\/)(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|host\.docker\.internal)([:/]|$)/.test(u)
        || /:(5001|5000|8080|8000|1234|11434|5002)(\/|$)/.test(u)
        || /192\.168\.|10\.\d+\.|172\.(1[6-9]|2\d|3[01])\./.test(u);
}
// Fork: no key, URL or model of the phone's own - see callAI.
function apiKey() { return 'profile'; }   // a connection profile or the main API answers, so there is always something to ask


/* ============================================================
   PICTURES LIVE OUTSIDE THE SETTINGS (2.0.0)
   Photo thumbnails used to sit in settings.json as base64 — up to 220 KB each, up to
   200 messages per contact — and SillyTavern rewrites and uploads the whole settings
   object on every save, i.e. on every single message. That was a real source of lag.
   The bytes now go to IndexedDB (localforage, already part of Tavern); the message
   keeps only a key. The key is written only AFTER the picture, so a reload in between
   can never leave a message pointing at nothing. No storage → the old way, unchanged.
   ============================================================ */
const IMG_PREFIX = 'rph_img:';
function imgStore() {
    try { return globalThis.SillyTavern?.libs?.localforage ?? globalThis.localforage ?? null; }
    catch (e) { return null; }
}
function newImgKey() { return IMG_PREFIX + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function dataUrlToBlob(d) {
    const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(d || ''));
    if (!m) return null;
    const type = m[1] || 'application/octet-stream';
    if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type });
    const bin = atob(m[3].replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
}
// key → object URL; one decode per picture per session, and a short string in the DOM
const imgUrlCache = new Map();
async function putImage(key, data) {
    const store = imgStore();
    if (!store) return false;
    let v = data;
    if (typeof data === 'string' && data.startsWith('data:')) v = dataUrlToBlob(data) || data;
    else if (typeof data === 'string' && /^https?:\/\//i.test(data)) {
        // a provider's link expires — keep the bytes when the provider lets us read them
        try { const r = await fetch(data); if (r.ok) v = await r.blob(); } catch (e) { /* keep the link */ }
    }
    await store.setItem(key, v);
    imgUrlCache.delete(key);
    return true;
}
async function imageUrl(key) {
    if (imgUrlCache.has(key)) return imgUrlCache.get(key);
    const store = imgStore();
    if (!store) return '';
    let v = null;
    try { v = await store.getItem(key); } catch (e) { return ''; }
    let url = '';
    if (v instanceof Blob) url = URL.createObjectURL(v);
    else if (typeof v === 'string' && (/^data:image\//i.test(v) || /^https?:\/\//i.test(v))) url = v;
    if (url) imgUrlCache.set(key, url);
    return url;
}
function dropImages(keys) {
    galleryForget(keys);
    const store = imgStore();
    for (const k of keys) {
        if (typeof k !== 'string' || !k.startsWith(IMG_PREFIX)) continue;
        const u = imgUrlCache.get(k);
        if (u && u.startsWith('blob:')) { try { URL.revokeObjectURL(u); } catch (e) { } }
        imgUrlCache.delete(k);
        if (store) store.removeItem(k).catch(() => { });
    }
}
// messages leaving a thread (trimmed, cleared, regenerated) take their pictures along
function forgetMessages(list) {
    const keys = [];
    for (const m of list || []) { if (m && m.imgKey) keys.push(m.imgKey); if (m && m.gen) keys.push(m.gen); }
    keys.push(...visionKeysOf(list));   // the larger copy kept for the model
    if (keys.length) dropImages(keys);
}
// one-time move of the old base64 thumbnails out of settings.json
async function migratePhotos() {
    if (!imgStore()) return 0;
    let moved = 0;
    for (const id of Object.keys(settings.threads || {})) {
        for (const m of settings.threads[id] || []) {
            if (!m || typeof m.img !== 'string' || !m.img.startsWith('data:image/')) continue;
            const key = newImgKey();
            try {
                if (await putImage(key, m.img)) { m.imgKey = key; delete m.img; moved++; }
            } catch (e) { /* stays where it was — nothing is lost */ }
        }
    }
    if (moved) { saveSettings(); lastSig = ''; renderBubbles(); }
    return moved;
}
/* Fork: pictures the phone drew before WorldKit galleries existed live only in the browser's storage. With a yes,
   each moves to disk, into the gallery of the character who sent it (phone-picture-move-core.js). */
function movableNow() {
    return movablePictures(settings.threads, settings.gallery, IMG_PREFIX)
        .map(p => ({ ...p, char: galleryCharacterFor(p.name || baseName(p.contactId)) }))
        .filter(p => p.char);
}
/** Splits the list into pictures whose bytes are in this browser's storage and those kept in another browser. */
async function splitByBrowser(list) {
    const store = imgStore();
    const here = [], elsewhere = [];
    for (const p of list) {
        let v = null;
        try { v = store ? await store.getItem(p.key) : null; } catch (e) { v = null; }
        (v ? here : elsewhere).push(p);
    }
    return { here, elsewhere };
}
async function moveOldPictures(list) {
    const store = imgStore();
    return movePictures(list, {
        read: async (key) => (store ? store.getItem(key) : null),
        save: async (p, data) => (await keepDrawnPicture({ name: p.char.name, data, prompt: p.prompt, mode: p.mode, at: Number(p.msg.ts) || 0 }))?.file || '',
        // the browser's copy goes only once the gallery lists the file and the file loads as a picture
        verify: async (p, file) => {
            const char = galleryCharacterFor(p.char.name) || p.char;
            if (!galleryFor(char).some(e => e.file === file)) return false;
            const r = await fetch(file, { cache: 'no-store' });
            return r.ok && /^image\//i.test(r.headers.get('content-type') || '') && (await r.blob()).size > 0;
        },
        point: (p, file) => { p.msg.gen = file; p.msg.wkKept = true; saveSettings(); },
        drop: (keys) => { dropImages(keys); lastSig = ''; renderBubbles(); },
        discard: (p, file) => discardKeptPicture(p.char.name, file),
    });
}
// the once-only offer is remembered per browser, because each browser keeps the pictures it drew
const MOVE_OFFER_KEY = 'worldkit_phone_picture_move_offer';
function moveOfferAnswered() { try { return !!localStorage.getItem(MOVE_OFFER_KEY); } catch (e) { return false; } }
function answerMoveOffer(v) { try { localStorage.setItem(MOVE_OFFER_KEY, v); } catch (e) { /* private mode: it may ask again */ } }
/** Asks once per browser, after load; `manual` is the button in the settings, which asks every time. Nothing moves without a yes. */
async function offerPictureMove(manual) {
    if (!manual && moveOfferAnswered()) return;
    const { here, elsewhere } = await splitByBrowser(movableNow());
    if (!here.length) {
        if (manual) toastr.info(elsewhere.length ? elsewhereText(elsewhere.length) : 'No older phone pictures are left to move.');
        refreshMoveBox();
        return;
    }
    const names = [...new Set(here.map(p => p.char.name))];
    const answer = await new Popup(moveOfferText(here.length, names), POPUP_TYPE.CONFIRM, '', { okButton: 'Move them', cancelButton: 'Not now' }).show();
    if (answer !== POPUP_RESULT.AFFIRMATIVE) {
        if (!manual) { answerMoveOffer('declined'); toastr.info('You can move them later from the phone settings, under Gallery pictures.'); }
        return;
    }
    answerMoveOffer('done');
    const r = await moveOldPictures(here);
    const pics = (n) => (n === 1 ? '1 picture' : `${n} pictures`);
    if (r.failed || r.elsewhere) toastr.warning(`Moved ${pics(r.moved)}. ${pics(r.failed + r.elsewhere)} could not be moved and stay where they were, in the browser's storage.`);
    else toastr.success(`Moved ${pics(r.moved)} into the WorldKit galleries.`);
    refreshMoveBox();
}
async function refreshMoveBox() {
    const host = document.getElementById('rph-gallery-move');
    if (!host) return;
    const { here, elsewhere } = await splitByBrowser(movableNow());
    host.style.display = here.length || elsewhere.length ? '' : 'none';
    host.replaceChildren();
    if (here.length) {
        const note = document.createElement('small');
        note.className = 'notes';
        note.textContent = `${here.length === 1 ? '1 picture' : `${here.length} pictures`} the phone drew before WorldKit galleries existed are still only in this browser's storage.`;
        const btn = document.createElement('div');
        btn.className = 'menu_button';
        btn.textContent = 'Move them to the gallery';
        btn.addEventListener('click', () => { offerPictureMove(true).catch(e => console.warn('[Phone] picture move failed', e)); });
        host.append(note, btn);
    }
    if (elsewhere.length) {
        const note = document.createElement('small');
        note.className = 'notes';
        note.textContent = elsewhereText(elsewhere.length);
        host.append(note);
    }
}

/* ============================================================
   PHOTO GENERATION — the Rabbit Hole's engine, carried over
   openai:     POST /images/generations (NavyAI, OpenAI, SD proxies)
   openrouter: POST /images (nano-banana, grok)
   comfy:      a core-nodes graph, or your own API-format workflow
   ============================================================ */
const IMG_TIMEOUT_S = 180;
function imgCfg() { if (!settings.images || typeof settings.images !== 'object') settings.images = { ...IMG_DEF }; return settings.images; }
// own connection first; empty → the Rabbit Hole's, so nothing is typed twice
function imgBorrowed() {
    try {
        const d = extension_settings.rpg_dungeons?.images;
        if (d && String(d.apiUrl || '').trim()) return d;
    } catch (e) { }
    return null;
}
function imgConn() {
    const own = imgCfg();
    if (String(own.apiUrl || '').trim() || own.mode === 'comfy') return { mode: own.mode, apiUrl: own.apiUrl, apiKey: own.apiKey, model: own.model, comfy: comfyCfg(), from: null };
    const b = imgBorrowed();
    if (b) return { mode: b.mode || 'auto', apiUrl: b.apiUrl, apiKey: b.apiKey, model: b.model, comfy: Object.assign({}, COMFY_DEF, b.comfy || {}), from: 'rpg_dungeons' };
    return { mode: own.mode, apiUrl: own.apiUrl, apiKey: own.apiKey, model: own.model, comfy: comfyCfg(), from: null };
}
/* Picture sizes to choose from (all multiples of 16, which image models and size nodes like). */
const SIZE_CHOICES = [
    ['768x1024', 'Portrait 3:4 (768 x 1024)'], ['832x1216', 'Tall 2:3 (832 x 1216)'], ['896x1152', 'Poster 7:9 (896 x 1152)'],
    ['1024x1024', 'Square (1024 x 1024)'], ['1152x896', 'Landscape 9:7 (1152 x 896)'], ['1216x832', 'Wide 3:2 (1216 x 832)'],
    ['1024x768', 'Landscape 4:3 (1024 x 768)'], ['1344x768', 'Cinematic 16:9 (1344 x 768)'], ['1920x1088', 'Large 16:9 (1920 x 1088)'],
    ['1536x1536', 'Large square (1536 x 1536)'],
];
function sizeOptions(current) {
    const cur = String(current || '').trim().replace(/\s+/g, '').replace('×', 'x') || '768x1024';
    const list = SIZE_CHOICES.some(([v]) => v === cur) ? SIZE_CHOICES : [[cur, `Your size (${cur.replace('x', ' x ')})`], ...SIZE_CHOICES];
    return list.map(([v, label]) => `<option value="${escapeHtml(v)}"${v === cur ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
}
/* Saved ComfyUI workflows are files in SillyTavern's own workflow folder (data/<profile>/user/workflows), the same ones its
   Image Generation extension lists, so they are kept on disk, shared with the phone, and not in the settings. */
/** A name typed or taken from a file, as a safe .json file name. */
function wfFileName(name) {
    const base = String(name || '').replace(/\.json$/i, '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
    return base ? `${base}.json` : '';
}
function aspectFromSize(size) {
    const m = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(size || '').trim());
    if (!m) return null;
    const w = +m[1], h = +m[2];
    const g = (a, b) => b ? g(b, a % b) : a;
    const d = g(w, h);
    return `${w / d}:${h / d}`;
}
function detectImageMode() {
    if (imgCfg().mode === 'sd') return 'sd';
    const c = imgConn();
    if (c.mode === 'openai' || c.mode === 'openrouter' || c.mode === 'comfy') return c.mode;
    const url = String(c.apiUrl || '').toLowerCase();
    if (/:8188(\/|$)/.test(url) || url.includes('comfyui')) return 'comfy';
    if (!url && comfyBorrowed()) return 'comfy';
    return url.includes('openrouter') ? 'openrouter' : 'openai';
}
function imgReady() {
    const c = imgConn();
    if (detectImageMode() === 'sd') return true;
    if (detectImageMode() === 'comfy') return !!comfyBaseUrl();
    return !!(c.apiUrl && c.model);
}
let imgAbort = null;
let imgCancelled = false;
function imgFetch(url, opts) {
    const ctrl = new AbortController();
    imgAbort = ctrl;
    const timer = setTimeout(() => {
        try { ctrl.abort(new DOMException('timeout', 'TimeoutError')); } catch (e) { try { ctrl.abort(); } catch (e2) { } }
    }, IMG_TIMEOUT_S * 1000);
    return fetch(url, Object.assign({}, opts, { signal: ctrl.signal }))
        .finally(() => { clearTimeout(timer); if (imgAbort === ctrl) imgAbort = null; });
}
function comfyCfg() {
    const c = imgCfg();
    if (!c.comfy || typeof c.comfy !== 'object') c.comfy = { ...COMFY_DEF };
    for (const k in COMFY_DEF) if (c.comfy[k] === undefined) c.comfy[k] = COMFY_DEF[k];
    return c.comfy;
}
// ComfyUI address of Character Lens, when ours is empty — a peek, not a dependency
function comfyBorrowed() {
    try {
        const l = extension_settings.character_lens;
        const u = String(l?.img?.apiUrl || '').trim().replace(/\/+$/, '');
        if (!u) return '';
        if (l.img.mode === 'comfy' || /:8188(\/|$)/.test(u.toLowerCase()) || u.toLowerCase().includes('comfyui')) return u;
    } catch (e) { }
    return '';
}
function comfyBaseUrl() {
    const own = String(imgConn().apiUrl || '').trim().replace(/\/+$/, '');
    return own || comfyBorrowed();
}
function comfySize() {
    const m = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(imgCfg().size || '').trim());
    const fit = n => Math.max(256, Math.min(2048, Math.round(n / 8) * 8));
    return m ? { w: fit(+m[1]), h: fit(+m[2]) } : { w: 768, h: 1024 };
}
function comfyErr(code, msg, extra) { const e = new Error(msg); e.code = code; Object.assign(e, extra || {}); return e; }
// a character's own LoRA (from Character Lens) wins over the general one for their photo
function comfyLora(v, c) {
    if (v && v.lora) return { lora: v.lora, strength: Number.isFinite(+v.loraStrength) ? +v.loraStrength : 1 };
    return { lora: c.lora, strength: +c.loraStrength || 0.8 };
}
function comfyBuildGraph(v) {
    const c = imgConn().comfy;
    const g = {};
    g['4'] = { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: v.ckpt } };
    let model = ['4', 0], clip = ['4', 1];
    const L = comfyLora(v, c);
    if (L.lora) {
        const st = Number.isFinite(+L.strength) ? Math.max(-2, Math.min(2, +L.strength)) : 0.8;
        g['10'] = { class_type: 'LoraLoader', inputs: { lora_name: L.lora, strength_model: st, strength_clip: st, model, clip } };
        model = ['10', 0]; clip = ['10', 1];
    }
    g['6'] = { class_type: 'CLIPTextEncode', inputs: { text: v.prompt, clip } };
    g['7'] = { class_type: 'CLIPTextEncode', inputs: { text: v.negative, clip } };
    g['5'] = { class_type: 'EmptyLatentImage', inputs: { width: v.w, height: v.h, batch_size: 1 } };
    const steps = Math.max(1, Math.min(150, Math.round(+c.steps) || 26));
    const cfgv = Math.max(1, Math.min(30, +c.cfg || 6));
    const ks = (latent, denoise, nSteps) => ({
        class_type: 'KSampler',
        inputs: {
            seed: v.seed, steps: nSteps, cfg: cfgv, sampler_name: c.sampler || 'euler_ancestral',
            scheduler: c.scheduler || 'normal', denoise, model, positive: ['6', 0], negative: ['7', 0], latent_image: latent
        }
    });
    g['3'] = ks(['5', 0], 1, steps);
    let last = ['3', 0];
    if (c.hires) {
        g['11'] = { class_type: 'LatentUpscaleBy', inputs: { upscale_method: 'nearest-exact', scale_by: 1.5, samples: last } };
        g['12'] = ks(['11', 0], 0.45, Math.max(8, Math.round(steps * 0.6)));
        last = ['12', 0];
    }
    g['8'] = { class_type: 'VAEDecode', inputs: { samples: last, vae: ['4', 2] } };
    g['9'] = { class_type: 'SaveImage', inputs: { filename_prefix: 'rpg_phone', images: ['8', 0] } };
    return g;
}
const COMFY_PH = ['%prompt%', '%negative%', '%seed%', '%width%', '%height%', '%ckpt%', '%lora%', '%lora_strength%', '%image%', '%sheet%', '%negative_prompt%', '%model%'];
function comfyFillCustom(text, v) {
    let g;
    try { g = JSON.parse(text); } catch (e) { throw comfyErr('comfy-badjson', 'bad json'); }
    if (!g || typeof g !== 'object' || Array.isArray(g)) throw comfyErr('comfy-badjson', 'bad json');
    if (!JSON.stringify(g).includes('%prompt%')) throw comfyErr('comfy-noprompt', 'no %prompt%');
    const c = imgConn().comfy;
    const L = comfyLora(v, c);
    const map = {
        '%prompt%': v.prompt, '%negative%': v.negative, '%seed%': v.seed, '%width%': v.w, '%height%': v.h,
        '%ckpt%': v.ckpt, '%lora%': L.lora, '%lora_strength%': L.strength, '%image%': v.image || '', '%sheet%': v.sheet || v.image || '',
        '%negative_prompt%': v.negative, '%model%': v.ckpt
    };
    if (!L.lora) {
        for (const [id, n] of Object.entries(g)) {
            if (!n || n.class_type !== 'LoraLoader' || n.inputs?.lora_name !== '%lora%') continue;
            const src = [n.inputs.model, n.inputs.clip];
            for (const m of Object.values(g)) {
                for (const [k, val] of Object.entries(m?.inputs || {})) {
                    if (Array.isArray(val) && String(val[0]) === id) m.inputs[k] = src[val[1]] ?? val;
                }
            }
            delete g[id];
        }
    }
    // a value that is one placeholder keeps its type; a prompt inside a node's JSON state stays valid JSON
    const sub = (val) => substituteValue(val, map, COMFY_PH);
    for (const n of Object.values(g)) {
        if (!n || !n.inputs) continue;
        for (const k of Object.keys(n.inputs)) n.inputs[k] = sub(n.inputs[k]);
    }
    return g;
}
let comfyInfoCache = null;
async function comfyInfo(force) {
    if (comfyInfoCache && !force) return comfyInfoCache;
    const base = comfyBaseUrl();
    if (!base) throw comfyErr('comfy-noaddr', 'no address');
    const pick = async (node, field) => {
        try {
            const r = await fetch(`${base}/object_info/${node}`);
            if (!r.ok) return [];
            const j = await r.json();
            const opt = j?.[node]?.input?.required?.[field];
            return Array.isArray(opt?.[0]) ? opt[0].map(String) : [];
        } catch (e) { if (e instanceof TypeError) throw comfyErr('comfy-net', 'unreachable', { base }); return []; }
    };
    const [ckpts, loras, samplers, schedulers] = await Promise.all([
        pick('CheckpointLoaderSimple', 'ckpt_name'), pick('LoraLoader', 'lora_name'),
        pick('KSampler', 'sampler_name'), pick('KSampler', 'scheduler')
    ]);
    comfyInfoCache = { ckpts, loras, samplers, schedulers, base, at: Date.now() };
    return comfyInfoCache;
}
// the reference goes into ComfyUI's input folder, for a LoadImage node with %image% (IPAdapter)
async function comfyUploadReference(base, dataUrl, filename = 'rpg-phone-reference.png') {
    const blob = await (await fetch(dataUrl)).blob();
    const form = new FormData();
    form.append('image', blob, filename);
    form.append('type', 'input');
    form.append('overwrite', 'true');   // one slot, reused, instead of littering input/
    const resp = await fetch(`${base}/upload/image`, { method: 'POST', body: form });
    if (!resp.ok) throw comfyErr('comfy-node', `reference upload HTTP ${resp.status}`, { status: resp.status });
    const data = await resp.json();
    if (!data?.name) throw comfyErr('comfy-node', 'reference upload: no name', { status: 500 });
    return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
}
const comfyOptionCache = new Map();
/** For a node type, the file lists ComfyUI offers for its inputs ({ unet_name: [...] }); read once and kept. */
async function comfyNodeOptions(base, classType) {
    const key = `${base}|${classType}`;
    if (comfyOptionCache.has(key)) return comfyOptionCache.get(key);
    let out = {};
    try {
        const r = await fetch(`${base}/object_info/${encodeURIComponent(classType)}`);
        if (r.ok) {
            const info = (await r.json())?.[classType]?.input || {};
            for (const group of [info.required, info.optional]) {
                for (const [name, spec] of Object.entries(group || {})) if (Array.isArray(spec?.[0])) out[name] = spec[0].map(String);
            }
        }
    } catch (e) { out = {}; }
    comfyOptionCache.set(key, out);
    return out;
}
async function callComfy(prompt, ref, extras = {}) {
    const base = comfyBaseUrl();
    if (!base) throw comfyErr('comfy-noaddr', 'no address');
    const c = imgConn().comfy;
    const { w, h } = comfySize();
    const seed = Math.floor(Math.random() * 2 ** 32);
    const ctrl = new AbortController();
    imgAbort = ctrl;
    const sig = ctrl.signal;
    let promptId = null;
    const giveUp = async () => {
        try { if (promptId) await fetch(`${base}/queue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ delete: [promptId] }) }); } catch (e) { }
        try { await fetch(`${base}/interrupt`, { method: 'POST' }); } catch (e) { }
    };
    try {
        let ckpt = c.ckpt;
        // a selfie goes through the selfie workflow when there is one; everything else through the general one
        // fork: a random picture brings the workflow picked from the pool
        const wfText = String(extras.workflowText || '').trim() ? extras.workflowText
            : extras.selfie && String(c.selfieWorkflow || '').trim() ? c.selfieWorkflow : c.workflow;
        if (!String(wfText || '').trim() && !ckpt) {
            const info = await comfyInfo();
            ckpt = info.ckpts[0] || '';
            if (!ckpt) throw comfyErr('comfy-nockpt', 'no checkpoints');
        }
        const v = { prompt, negative: c.negative || '', seed, w, h, ckpt, lora: extras.lora || '', loraStrength: extras.loraStrength };
        const custom = String(wfText || '').trim();
        // a workflow that edits a picture needs one: say so, rather than let ComfyUI fail on an empty file name
        if (custom && custom.includes('%image%') && !ref) throw comfyErr('comfy-noimage', 'no picture');
        if (custom && ref && custom.includes('%image%')) v.image = await comfyUploadReference(base, ref);
        // the character sheet: their own, else the reference picture
        const sheetPic = extras.sheet || ref;
        if (custom && sheetPic && custom.includes('%sheet%')) v.sheet = await comfyUploadReference(base, sheetPic, 'rpg-phone-sheet.png');
        const graph = custom ? comfyFillCustom(wfText, v) : comfyBuildGraph(v);
        // a workflow from another computer names its model files by that computer's folders; this ComfyUI's own names are used
        if (custom) {
            const { fixed } = await fixModelNames(graph, (ct) => comfyNodeOptions(base, ct));
            for (const f of fixed) console.info(`[Phone] ComfyUI model name corrected (node ${f.node}, ${f.input}): ${f.from} -> ${f.to}`);
        }
        let r;
        try {
            r = await fetch(`${base}/prompt`, {
                method: 'POST', signal: sig, headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: graph, client_id: 'rpg_phone' })
            });
        } catch (e) {
            if (e.name === 'AbortError') throw e;
            throw comfyErr('comfy-net', 'unreachable', { base });
        }
        if (!r.ok) {
            let j = null; try { j = await r.json(); } catch (e) { }
            const ne = j?.node_errors && Object.values(j.node_errors)[0];
            const first = ne?.errors?.[0];
            const msg = first ? `${ne.class_type || ''}: ${first.message}${first.details ? ' — ' + first.details : ''}` : (j?.error?.message || `HTTP ${r.status}`);
            throw comfyErr('comfy-node', msg.slice(0, 220), { status: r.status });
        }
        promptId = (await r.json())?.prompt_id;
        if (!promptId) throw comfyErr('comfy-node', 'no prompt_id', { status: 500 });
        // local generation: the first checkpoint load alone can take half a minute
        const limit = Math.max(IMG_TIMEOUT_S, 300) * 1000;
        const t0 = Date.now();
        let entry = null;
        while (Date.now() - t0 < limit) {
            await new Promise((res, rej) => {
                const tm = setTimeout(res, 300);
                sig.addEventListener('abort', () => { clearTimeout(tm); rej(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
            });
            let hr;
            try { hr = await fetch(`${base}/history/${encodeURIComponent(promptId)}`, { signal: sig }); }
            catch (e) { if (e.name === 'AbortError') throw e; continue; }
            if (!hr.ok) continue;
            const hj = await hr.json();
            entry = hj?.[promptId];
            if (!entry) continue;
            const st = entry.status;
            if (st?.status_str === 'error') {
                const m = (st.messages || []).find(x => x?.[0] === 'execution_error')?.[1];
                throw comfyErr('comfy-exec', `${m?.node_type || ''}: ${m?.exception_message || 'execution error'}`.trim().slice(0, 220), { status: 400 });
            }
            if (st?.completed || Object.keys(entry.outputs || {}).length) break;
        }
        if (!entry || !Object.keys(entry.outputs || {}).length) {
            await giveUp();
            throw comfyErr('comfy-timeout', 'timeout', { secs: Math.round(limit / 1000), status: 400 });
        }
        const outs = entry.outputs;
        const img = (outs['9']?.images || []).concat(...Object.values(outs).map(o => o?.images || []))[0];
        if (!img) throw comfyErr('comfy-exec', t('e_empty'), { status: 400 });
        const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder || '', type: img.type || 'output' });
        const vr = await fetch(`${base}/view?${q}`, { signal: sig });
        if (!vr.ok) throw comfyErr('comfy-exec', `view HTTP ${vr.status}`, { status: vr.status });
        return await vr.blob();
    } catch (e) {
        if (e.name === 'AbortError') await giveUp();
        throw e;
    } finally {
        if (imgAbort === ctrl) imgAbort = null;
    }
}
/* SillyTavern's own image generation (fork). The character's saved Worldkit image prompt
   goes first, so the picture looks like them; the phone's own photo text follows. */
async function callSdImage(prompt, who) {
    const card = who ? characters.find(c => c.name === who) : null;
    const tags = String(card?.imagePrompt || '').trim();
    const negative = String(card?.imageNegative || '').trim();
    // Through slash-text.js: a "|" in the card's tags or the photo text would start another command.
    const command = `/sd quiet=true${negative ? ` negative="${slashQuotedText(negative)}"` : ''} ${slashPromptText(`${tags ? `${tags}, ` : ''}${prompt}`)}`;
    const result = await getContext().executeSlashCommandsWithOptions(command, { displayCommand: false, showOutput: false });
    const url = String(result?.pipe || '').trim();
    if (!url) throw new Error('SillyTavern returned no image. Is the Image Generation extension set up?');
    if (url.startsWith('data:')) return url;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not load the generated image.');
    return blobToDataUrl(await response.blob());
}
async function callImageAI(prompt, ref, extras) {
    if (detectImageMode() === 'sd') return callSdImage(prompt, extras?.who);
    if (detectImageMode() === 'comfy') return callComfy(prompt, ref, extras);
    const cfg = imgConn();
    if (!cfg.apiUrl || !cfg.model) throw new Error('no-img-cfg');
    const base = String(cfg.apiUrl).replace(/\/$/, '');
    const size = imgCfg().size;
    const mode = detectImageMode();
    /* With a reference picture, OpenRouter is asked the way Character Lens asks it:
       chat/completions with the picture in the message and image output switched on —
       the model then SEES the face instead of guessing it from words. */
    if (mode === 'openrouter' && ref) {
        const resp = await imgFetch(`${base}/chat/completions`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${(cfg.apiKey || '').trim()}`, 'Content-Type': 'application/json',
                'HTTP-Referer': (typeof location !== 'undefined' ? location.origin : 'https://sillytavern.app'),
                'X-Title': 'SillyTavern RPG Phone'
            },
            body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: ref } }] }], modalities: ['image', 'text'] })
        });
        if (!resp.ok) {
            let d = ''; try { d = (await resp.json())?.error?.message || ''; } catch (e) { }
            const err = new Error(`Image API ${resp.status} ${d}`.trim());
            err.status = resp.status;
            throw err;
        }
        const data = await resp.json();
        const imgs = data?.choices?.[0]?.message?.images;
        const found = Array.isArray(imgs) ? imgs[0] : null;
        const u = found?.image_url?.url || found?.url;
        if (typeof u === 'string' && u) return u;
        throw new Error(t('e_empty'));
    }
    if (mode === 'openrouter') {
        const body = { model: cfg.model, prompt, n: 1 };
        const ar = aspectFromSize(size);
        if (ar) body.aspect_ratio = ar;
        const resp = await imgFetch(base + '/images', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${(cfg.apiKey || '').trim()}`, 'Content-Type': 'application/json',
                'HTTP-Referer': (typeof location !== 'undefined' ? location.origin : 'https://sillytavern.app'),
                'X-Title': 'SillyTavern RPG Phone'
            },
            body: JSON.stringify(body)
        });
        if (!resp.ok) {
            let d = ''; try { d = (await resp.json())?.error?.message || ''; } catch (e) { }
            const err = new Error(`Image API ${resp.status} ${d}`.trim());
            err.status = resp.status;
            throw err;
        }
        const data = await resp.json();
        const item = data?.data?.[0] || {};
        if (item.b64_json) return `data:${item.media_type || 'image/png'};base64,${item.b64_json}`;
        if (item.url) return item.url;
        throw new Error(t('e_empty'));
    }
    // the reference rides along as image_url, as Character Lens sends it (NavyAI and
    // others read it); a provider that does not take it is asked again without it
    const doPost = (withSize, withRef) => imgFetch(base + '/images/generations', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${(cfg.apiKey || '').trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ model: cfg.model, prompt, n: 1 }, withSize && size ? { size } : {}, withRef && ref ? { image_url: ref } : {}))
    });
    let resp = await doPost(true, true);
    if (!resp.ok && ref && (resp.status === 400 || resp.status === 422)) resp = await doPost(true, false);
    if (!resp.ok && (resp.status === 400 || resp.status === 422)) {
        let txt = ''; try { txt = JSON.stringify(await resp.clone().json()); } catch (e) { }
        if (/size|dimension|resolution/i.test(txt)) resp = await doPost(false, false);
    }
    if (!resp.ok) {
        let d = '';
        try { const j = await resp.json(); d = j?.error?.message || j?.message || JSON.stringify(j).slice(0, 160); }
        catch (e) { try { d = (await resp.text()).slice(0, 160); } catch (_) { } }
        const err = new Error(`Image API ${resp.status} ${d}`.trim());
        err.status = resp.status;
        throw err;
    }
    const data = await resp.json();
    const item = (Array.isArray(data?.data) && data.data[0]) || (Array.isArray(data?.images) && data.images[0]) ||
        (Array.isArray(data?.output) && data.output[0]) || {};
    const b64 = item.b64_json || item.b64 || (typeof item === 'string' && item.startsWith('data:') ? item : null);
    const url = item.url || (item.image_url && (item.image_url.url || item.image_url)) || data.url ||
        (typeof item === 'string' && /^https?:\/\//.test(item) ? item : null);
    if (b64) return String(b64).startsWith('data:') ? b64 : 'data:image/png;base64,' + b64;
    if (url) return url;
    throw new Error(t('e_empty'));
}
async function blobToDataUrl(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return `data:${blob.type || 'image/png'};base64,${btoa(bin)}`;
}
function isTransient(status) {
    return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// transient provider errors are retried with pauses; a wrong key or model is not
async function drawWithRetry(prompt, onRetry, ref, extras) {
    const tries = 3;
    let lastErr = null;
    for (let attempt = 0; attempt < tries; attempt++) {
        try {
            return await callImageAI(prompt, ref, extras);
        } catch (e) {
            lastErr = e;
            if (imgCancelled) { const c = new Error('cancelled'); c.name = 'AbortError'; throw c; }
            const permanent = e.name === 'AbortError' || e.name === 'TimeoutError' || e.message === 'no-img-cfg'
                || String(e.code || '').startsWith('comfy-')
                || (e.status !== undefined && !isTransient(e.status));
            if (permanent || attempt === tries - 1) break;
            const wait = [1500, 4000, 10000][Math.min(attempt, 2)];
            if (typeof onRetry === 'function') onRetry(attempt + 1, tries - 1, wait);
            console.warn(`[Phone] photo: attempt ${attempt + 1}/${tries} failed (${e.message}) — retrying in ${wait}ms`);
            await sleep(wait);
            if (imgCancelled) { const c = new Error('cancelled'); c.name = 'AbortError'; throw c; }
        }
    }
    throw lastErr || new Error('failed');
}
function drawErrText(e) {
    if (!e) return t('err');
    switch (e.code) {
        case 'comfy-noaddr': return t('e_noaddr');
        case 'comfy-net': return t('e_net', { base: e.base || '' });
        case 'comfy-nockpt': return t('e_nockpt');
        case 'comfy-node': return t('e_node', { m: e.message });
        case 'comfy-exec':
            if (/clip input is invalid/i.test(e.message || '')) return 'The model chosen for the built-in graph has no text encoder, so it cannot read a prompt (it is not a full checkpoint). Pick another model in the ComfyUI settings, or set a workflow for pictures: a selfie workflow draws pictures of the contact.';
            return t('e_exec', { m: e.message });
        case 'comfy-timeout': return t('e_ctime', { s: e.secs });
        case 'comfy-badjson': return t('e_badjson');
        case 'comfy-noprompt': return t('e_noprompt');
        case 'comfy-noimage': return 'This workflow edits a picture of the character, and there is none for them. Upload a character sheet on their Gallery page, or give them a portrait.';
    }
    if (e.message === 'no-img-cfg') return t('e_nocfg');
    if (e.name === 'TimeoutError' || e.name === 'AbortError') return t('e_time', { s: IMG_TIMEOUT_S });
    const st = e.status;
    if (st === 401 || st === 403) return t('e_key');
    if (st === 404) return t('e_404');
    if (st === 429) return t('e_429');
    if (st >= 500) return t('e_5xx', { n: st });
    return t('e_other', { m: e.message || '' });
}

/* What the sender looks like, for photos they might be in: the card's own appearance
   section (plain "Appearance: …" or W++ "Appearance(…)"), else the RPG Diary dossier.
   Nothing found → nothing said; the template drops the sentence. */
function lookOf(name) {
    const ch = characters.find(c => c.name === name);
    const src = ch ? [ch.description, ch.personality].filter(Boolean).join('\n') : '';
    let look = '';
    if (src) {
        const KW = '(?:appearance|looks?|features|внешность|облик|внешний вид)';
        let m = new RegExp(KW + '\\s*[:=(]\\s*([^\\n)]{8,400})', 'i').exec(src);
        if (!m) m = new RegExp(KW + '\\s*:?\\s*\\n((?:.+\\n?){1,6})', 'i').exec(src);
        if (m) look = m[1];
    }
    if (!look) {
        const st = diaryStateFor(name);
        const n = (st?.npcs || []).find(x => x && x.name === name);
        if (n && n.look) look = n.look;
    }
    look = String(look).replace(/["+\[\]{}()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
    return look;
}

/* ============================================================
   WHO THEY LOOK LIKE (2.0.0)
   For each person — a card or someone living inside it — the photo gets:
     picture:      your own reference → Character Lens's reference → the card's avatar
                   (only while «Использовать аватарку» is on; people inside a card have none)
     description:  what you wrote → Character Lens's identity tags → the card's own
                   Appearance section / RPG Diary dossier
   Picture and description go together; without a picture, the description alone.
   Character Lens is only peeked at — nothing of it is required, nothing of it changes.
   ============================================================ */
function lookCfg(name) { const l = settings.looks?.[name]; return l && typeof l === 'object' ? l : {}; }
function lookEdit(name) {
    if (!settings.looks || typeof settings.looks !== 'object') settings.looks = {};
    if (!settings.looks[name] || typeof settings.looks[name] !== 'object') settings.looks[name] = { useAvatar: true, refKey: '', desc: '' };
    return settings.looks[name];
}
/* Outfits per contact: named, one of them the default ("work clothes", "pajamas"). Saying one in a picture request uses it. */
function outfitsOf(name) {
    const list = lookCfg(name).outfits;
    return Array.isArray(list) ? list.filter(o => o && typeof o === 'object' && String(o.name || '').trim()).map(o => ({ id: String(o.id || ''), name: String(o.name).trim(), desc: String(o.desc || '').trim() })) : [];
}
function defaultOutfitOf(name) {
    const list = outfitsOf(name);
    const id = lookCfg(name).outfitDefault;
    const found = list.find(o => o.id === id) || list[0];
    return found ? found.desc : '';
}
/* Styles: named looks for every picture ("Clean anime", "Watercolor"), one of them the default. Saying one in a request uses it. */
function stylesOf() {
    const list = imgCfg().styles;
    return Array.isArray(list) ? list.filter(s => s && typeof s === 'object' && String(s.name || '').trim()).map(s => ({ id: String(s.id || ''), name: String(s.name).trim(), desc: String(s.desc || '').trim() })) : [];
}
/** The style words every picture gets when none is named: the default saved style, else the Prompts tab's picture style. */
function defaultStyleText() {
    const list = stylesOf();
    const found = list.find(s => s.id === imgCfg().styleDefault) || list[0];
    return found ? found.desc : String(getWorldkitSettings().phonePictureStyle || '').trim();
}
function cardChar(name) { return characters.find(c => c && c.name === name) || null; }
function lensProfile(name) {
    try {
        const ch = cardChar(name);
        const p = ch && extension_settings.character_lens?.cgProfiles?.[ch.avatar];
        return p && typeof p === 'object' ? p : null;
    } catch (e) { return null; }
}
async function lensSprite(name) {
    const p = lensProfile(name);
    if (!p) return null;
    if (typeof p.sprite === 'string' && p.sprite.startsWith('data:image/')) return p.sprite;
    if (!p.spriteKey || !imgStore()) return null;
    try { const v = await imgStore().getItem(p.spriteKey); return typeof v === 'string' && v.startsWith('data:image/') ? v : null; }
    catch (e) { return null; }
}
// a picture squeezed to 640px JPEG — what Character Lens sends, small enough for any API
function shrinkToDataUrl(src, maxDim = 640) {
    return new Promise(resolve => {
        const im = new Image();
        im.onerror = () => resolve(null);
        im.onload = () => {
            try {
                const k = Math.min(1, maxDim / Math.max(im.width, im.height));
                const cv = document.createElement('canvas');
                cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
                cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
                resolve(cv.toDataURL('image/jpeg', 0.85));
            } catch (e) { resolve(null); }
        };
        im.src = src;
    });
}
/** A picture cropped (never stretched) to a shape. When it has to lose height it keeps the upper part, where faces are. */
function cropToAspect(src, aw, ah) {
    return new Promise(resolve => {
        const im = new Image();
        im.onerror = () => resolve(src);
        im.onload = () => {
            try {
                const want = aw / ah;
                const have = im.width / im.height;
                let sw = im.width, sh = im.height, sx = 0, sy = 0;
                if (have > want) { sw = Math.round(im.height * want); sx = Math.round((im.width - sw) / 2); }
                else if (have < want) { sh = Math.round(im.width / want); sy = Math.round((im.height - sh) * 0.25); }
                if (sw === im.width && sh === im.height) { resolve(src); return; }
                const cv = document.createElement('canvas');
                cv.width = sw; cv.height = sh;
                cv.getContext('2d').drawImage(im, sx, sy, sw, sh, 0, 0, sw, sh);
                resolve(cv.toDataURL('image/png'));
            } catch (e) { resolve(src); }
        };
        im.src = src;
    });
}
const avatarRefCache = new Map();
async function avatarRef(name) {
    const ch = cardChar(name);
    if (!ch || !ch.avatar || ch.avatar === 'none') return null;
    if (avatarRefCache.has(ch.avatar)) return avatarRefCache.get(ch.avatar);
    let out = null;
    try {
        const r = await fetch(ch.avatar);
        if (r.ok) {
            const u = URL.createObjectURL(await r.blob());
            out = await shrinkToDataUrl(u);
            URL.revokeObjectURL(u);
        }
    } catch (e) { out = null; }
    avatarRefCache.set(ch.avatar, out);
    return out;
}
async function sheetFor(name) {
    const k = lookCfg(name).sheetKey;
    if (!k || !imgStore()) return null;
    try {
        const v = await imgStore().getItem(k);
        if (typeof v === 'string' && v.startsWith('data:image/')) return v;
        if (v instanceof Blob) return await blobToDataUrl(v);
    } catch (e) { }
    return null;
}
/** A picture of the contact, with a selfie workflow set up: that workflow draws it, from the character sheet. */
/** The workflow text that will draw this picture: the selfie workflow, the general one, or '' for the built-in graph. */
function activeWorkflowText(m) {
    const c = imgConn().comfy || {};
    return usesSelfieWorkflow(m) ? String(c.selfieWorkflow || '') : String(c.workflow || '');
}
function usesSelfieWorkflow(m) {
    if (detectImageMode() !== 'comfy' || !m) return false;
    const c = imgConn().comfy || {};
    if (!String(c.selfieWorkflow || '').trim()) return false;
    if (m.req && typeof m.req === 'object') return m.req.mode === 'character';
    // A photo the contact sent on their own is drawn the same way when it is of themselves (the caption says a selfie, or
    // "of me"), and also when there is no general workflow, since the built-in graph needs a full checkpoint.
    const k = classify(m.text);
    if (/\b(selfie|photo of (me|myself)|pic of (me|myself)|picture of (me|myself))\b/i.test(`${k.caption} ${k.text}`)) return true;
    return !String(c.workflow || '').trim();
}
/** Did the player's last message before this picture say selfie? (For a picture that has no request of its own.) */
function selfieAskedBefore(contactId, m) {
    const th = threadOf(contactId);
    const at = th.indexOf(m);
    for (let i = (at < 0 ? th.length : at) - 1, n = 0; i >= 0 && n < 4; i--, n++) {
        if (th[i].who === 'user') return /\bselfies?\b/i.test(String(th[i].text || ''));
    }
    return false;
}
/** Why a selfie that was asked for is not drawn by the selfie workflow, in words ('' when it is). */
function selfieNotUsedBecause(m) {
    const c = imgConn().comfy || {};
    if (detectImageMode() !== 'comfy') return 'ComfyUI is not the active picture mode, so the selfie workflow is not used.';
    if (!String(c.selfieWorkflow || '').trim()) return 'No selfie workflow is set in the ComfyUI settings (the selfie drop-down shows none).';
    if (m.req && typeof m.req === 'object' && m.req.mode !== 'character') return `The request was read as a ${m.req.mode} picture, not a selfie.`;
    return '';
}
async function ownRef(name) {
    const k = lookCfg(name).refKey;
    if (!k || !imgStore()) return null;
    try {
        const v = await imgStore().getItem(k);
        if (typeof v === 'string' && v.startsWith('data:image/')) return v;
        if (v instanceof Blob) return await blobToDataUrl(v);
    } catch (e) { }
    return null;
}
// which picture is used, and where it came from — for the photo and for the panel
async function referenceInfo(name) {
    const own = await ownRef(name);
    if (own) return { ref: own, src: 'own' };
    const lens = await lensSprite(name);
    if (lens) return { ref: lens, src: 'lens' };
    if (lookCfg(name).useAvatar !== false) {
        const a = await avatarRef(name);
        if (a) return { ref: a, src: 'ava' };
    }
    return { ref: null, src: 'none' };
}
async function referenceFor(name) { return (await referenceInfo(name)).ref; }
function descFor(name) {
    const own = String(lookCfg(name).desc || '').trim();
    if (own) return own.slice(0, 600);
    // the character's image prompt from Worldkit is what they look like
    const saved = String(cardChar(name)?.imagePrompt || '').trim();
    if (saved) return saved.slice(0, 600);
    const lp = lensProfile(name);
    const lens = String(lp?.tags || lp?.desc || '').trim();
    if (lens) return lens.slice(0, 600);
    return lookOf(name);
}
// Character Lens's per-character LoRA, used for ComfyUI when its identity source allows it
function lensExtras(name) {
    const p = lensProfile(name);
    if (!p || !p.lora || !['auto', 'lora'].includes(p.identity || 'auto')) return { who: name };
    return { who: name, lora: p.lora, loraStrength: Number.isFinite(+p.loraStrength) ? +p.loraStrength : 1 };
}

// the vision prompt is Character Lens's own, word for word — the same tags it writes
const VISION_TAGGER_SYS = `Look at this character reference image and describe ONLY the character's permanent appearance as danbooru-style tags, for an anime image model.

Include, when visible: how many characters and their sex (1girl, 1boy, solo), hair colour, hair length and hairstyle, eye colour, distinctive features (hair ornaments, glasses, scars, animal ears), and their usual outfit piece by piece with its colours.

Do NOT include: the pose, the expression, the emotion, the background, the lighting, the framing, the art style, or any quality words like "masterpiece". Those are added separately and would fight with the scene.

Output one line of comma-separated lowercase tags and nothing else. No sentences, no explanation, no numbering.`;
function cleanTags(text) {
    const seen = new Set();
    return String(text ?? '')
        .replace(/[\r\n]+/g, ',')
        .split(',')
        .map(x => x.trim().replace(/^[-*•]\s*/, ''))
        .filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()))
        .join(', ');
}
// a model that can see reads the picture; it goes through the phone's own text API
async function recognizeLook(dataUrl) {
    if (!settings.profileId) throw new Error('Pick a connection profile that can look at pictures.');
    const result = await getContext().ConnectionManagerRequestService.sendRequest(
        settings.profileId,
        [{ role: 'user', content: [{ type: 'text', text: VISION_TAGGER_SYS }, { type: 'image_url', image_url: { url: dataUrl } }] }],
        300,
        { extractData: true, includePreset: false },
        {},
    );
    const c = typeof result === 'string' ? result : (result?.content ?? '');
    const text = typeof c === 'string' ? c : (Array.isArray(c) ? c.map(x => x?.text ?? '').join(' ') : '');
    // (2.0.1) a reasoning model's leaked <think> block is not the tags
    const tags = cleanTags(cleanReplyText(text).replace(/```/g, '').replace(/^\s*tags\s*:/i, ''));
    if (!tags) throw new Error(t('e_empty'));
    return tags;
}

/* A picture asked for in plain words carries its request on the message (m.req). Pictures of the contact
   are anchored on their look; a drawing or a photo of a thing never is. Under /sd the contact's saved image
   prompt is added by the call itself, so only their own look override is written here. */
/* Under /sd the call already adds the Worldkit image prompt, so a copy of it kept as the look is not written twice. */
function sdLook(name) {
    const own = String(lookCfg(name).desc || '').trim().slice(0, 600);
    return own && own === String(cardChar(name)?.imagePrompt || '').trim().slice(0, 600) ? '' : own;
}
function requestedPrompt(m) {
    const cfg = imgCfg();
    const mode = detectImageMode();
    // a workflow with its own %negative% is a tag-style one; any other workflow (an image-edit model, MOSS) takes a sentence
    const idea = mode === 'comfy' && hasPromptHelper(activeWorkflowText(m));
    const flow = String(activeWorkflowText(m));
    const tags = mode === 'sd' || (mode === 'comfy' && !idea && (flow.includes('%negative%') || !flow.trim()));
    const look = m.req.mode !== 'character' ? '' : (mode === 'sd' ? sdLook(m.name) : descFor(m.name));
    const wk = getWorldkitSettings();
    const templates = { character: wk.phonePromptSelfie, creative: wk.phonePromptDrawing, object: wk.phonePromptObject };
    const timeTexts = { dawn: wk.phoneTimeDawn, morning: wk.phoneTimeMorning, midday: wk.phoneTimeMidday, afternoon: wk.phoneTimeAfternoon, evening: wk.phoneTimeEvening, night: wk.phoneTimeNight };
    const p = promptsForRequest(m.req, { charName: m.name || 'them', look, templates, ideaOnly: detectImageMode() === 'comfy' && hasPromptHelper(activeWorkflowText(m)), timeTexts, outfits: outfitsOf(m.name), defaultOutfit: defaultOutfitOf(m.name), styles: stylesOf(), defaultStyle: defaultStyleText(), extraStyle: cfg.style ? String(cfg.style).trim() : '' });
    return tags ? p.sdPrompt : p.contextPrompt;
}
function photoPrompt(m) {
    // a workflow with a prompt helper is given the short idea (what the photo shows), not a finished prompt
    if (!(m && m.req && typeof m.req === 'object') && detectImageMode() === 'comfy' && hasPromptHelper(activeWorkflowText(m))) {
        const k = classify(m.text);
        return [String(k.caption || stripNamePrefix(k.text, m.name) || 'a photo').slice(0, 400), defaultStyleText()].filter(Boolean).join(', ');
    }
    if (m && m.req && typeof m.req === 'object') return requestedPrompt(m);
    const cfg = imgCfg();
    const kind = classify(m.text);
    const look = descFor(m.name);
    const map = {
        CAPTION: kind.caption || stripNamePrefix(kind.text, m.name) || 'a photo',
        NAME: m.name || '',
        LOOK: look ? `If ${m.name} is in the picture, they look like this: ${look}.` : '',
        STYLE: [defaultStyleText(), String(cfg.style || '').trim()].filter(Boolean).length ? `Style: ${[defaultStyleText(), String(cfg.style || '').trim()].filter(Boolean).join(', ')}.` : ''
    };
    return String(cfg.tpl || IMG_DEF.tpl).replace(/\{(\w+)\}/g, (x, k) => map[k] !== undefined ? map[k] : x)
        .replace(/\s+/g, ' ').replace(/\s+([.,])/g, '$1').trim();
}

/* Queue: one photo at a time, never in parallel with itself (the text side has its own
   lock and is not held up). A photo is identified by contact + time + text. */
const genQueue = [];
const genState = new Map();     // photoId -> 'queued' | 'busy' | { err }
let genRunning = false;
let genRev = 0;                 // bumps the bubble signature when a photo's state changes
function photoId(contactId, m) { return contactId + '\u0001' + m.ts + '\u0001' + m.text; }
function findMsg(contactId, ts, text) { return threadOf(contactId).find(m => m.ts === ts && m.text === text) || null; }
// fork: the last check of the picture connection, for random pictures (phone-random-pictures-core.js)
function markImageCheck(ok) {
    settings.imageCheck = { mode: detectImageMode(), ok: !!ok, at: Date.now() };
    saveSettings();
    try { document.getElementById('rph-random-pics')?.wkStatus?.(); } catch { /* the settings may not be open */ }
}
/** Fork: a random picture to send with this unprompted text, or null. It counts against the day's cap once sent. */
function planRandomPicture(contactId, name) {
    const cfg = normalizeRandomPictures(settings.randomPictures);
    const mode = detectImageMode();
    if (!randomReady({ cfg, check: settings.imageCheck, mode, drawing: !!imgCfg().enabled, ready: imgReady() }).ok) return null;
    if (Math.random() * 100 >= cfg.chance) return null;
    const st = stateOf(contactId);
    const day = st.dayStamp || new Date().toDateString();
    if (!underDailyCap(st, day, cfg.perDay)) return null;
    let plan = { wf: '', nsfw: false };
    if (mode === 'comfy' && cfg.pool.length) {
        const wf = pickWorkflow(cfg.pool, nsfwOnForName(name));
        if (!wf) return null;
        plan = { wf: wf.file, nsfw: wf.nsfw };
    }
    return plan;
}
function queuePhoto(contactId, m, manual, redo) {
    if (m?.life && m.who === 'char') { void drawLifePhoto(contactId, m, manual); return; }
    const cfg = imgCfg();
    if (!cfg.enabled) { if (manual) toastr.info(t('img_off')); return; }
    if (!imgReady()) { if (manual) toastr.warning(drawErrText(detectImageMode() === 'comfy' ? comfyErr('comfy-noaddr', '') : new Error('no-img-cfg'))); return; }
    if (!m || m.who === 'user' || m.gal || (m.gen && !redo)) return;   // fork: a gallery picture is never drawn over
    const id = photoId(contactId, m);
    const st = genState.get(id);
    if (st === 'queued' || st === 'busy') return;
    genState.set(id, 'queued');
    genQueue.push({ contactId, ts: m.ts, text: m.text, redo: !!redo });
    genRev++; renderBubbles();
    runGenQueue();
}
async function runGenQueue() {
    if (genRunning) return;
    genRunning = true;
    try {
        while (genQueue.length) {
            const job = genQueue.shift();
            // A cancel is for the picture it was pressed on: each picture starts uncancelled, and the
            // tries inside one picture keep it (fetches no longer reset it between tries).
            imgCancelled = false;
            const id = photoId(job.contactId, job);
            const m = findMsg(job.contactId, job.ts, job.text);
            if (!m || (m.gen && !job.redo)) { genState.delete(id); continue; }
            genState.set(id, 'busy'); genRev++; renderBubbles();
            try {
                // who they look like: reference picture + description, or the description alone
                // a drawing or a photo of a thing is not of them: no reference picture, no LoRA, no saved image prompt
                // A picture after a message that said selfie, with no request attached, gets the selfie request it should have had.
                if (!m.req && m.who === 'char' && selfieAskedBefore(job.contactId, m)) {
                    m.req = buildImageRequest('send me a selfie', [], { charName: m.name || '' });
                    saveSettings();
                }
                const ofThem = !m.req || m.req.mode === 'character';
                let ref = null;
                if (ofThem) { try { ref = await referenceFor(m.name); } catch (e) { ref = null; } }
                const promptUsed = photoPrompt(m);
                const extras = ofThem ? lensExtras(m.name) : {};
                if (ofThem) {
                    // the character sheet: their own, else the reference; a selfie workflow works from it
                    let sheet = null;
                    try { sheet = await sheetFor(m.name); } catch (e) { sheet = null; }
                    extras.sheet = sheet || ref || null;
                    if (usesSelfieWorkflow(m)) {
                        extras.selfie = true; ref = sheet || ref;
                        // the selfie has the shape of the picture it is made from, so the shape is chosen by cropping that picture
                        const dims = /^(\d+)x(\d+)$/.exec(String(imgCfg().selfieShape || ''));
                        if (ref && dims) ref = await cropToAspect(ref, +dims[1], +dims[2]);
                    }
                }
                if ((/\bselfie/i.test(String(m.req?.ask || '')) || selfieAskedBefore(job.contactId, m)) && !extras.selfie) {
                    const why = selfieNotUsedBecause(m);
                    if (why) toastr.warning(`A selfie was asked for, but ${why.charAt(0).toLowerCase()}${why.slice(1)}`, '', { preventDuplicates: true });
                }
                if (extras.selfie) {
                    const sw = String(imgConn().comfy?.selfieWorkflow || '');
                    if (!sw.includes('%image%') && !sw.includes('%sheet%')) toastr.warning("The selfie workflow in use has no image input, so the character's picture is not sent to it. Pick your selfie workflow in the Selfie drop-down.", '', { preventDuplicates: true });
                }
                // fork: a random picture drawn by a workflow from the pool, read from SillyTavern's workflow folder
                const poolWf = m.rnd && m.rnd.wf && detectImageMode() === 'comfy' ? m.rnd.wf : '';
                if (poolWf) {
                    const r = bindWorkflow(await wfRead(poolWf));
                    if (!r.ok) throw new Error(`The workflow "${poolWf.replace(/\.json$/i, '')}" in the random pictures pool has no prompt input, so it cannot draw.`);
                    extras.workflowText = r.json;
                }
                console.info('[Phone] picture drawn by', poolWf ? `the pool workflow ${poolWf}` : extras.selfie ? 'the selfie workflow' : (String(imgConn().comfy?.workflow || '').trim() ? 'the general workflow' : 'the built-in graph'), '| request:', m.req ? m.req.mode : 'none');
                const data = await drawWithRetry(promptUsed, null, ref, extras);
                markImageCheck(true);
                const key = newImgKey();
                let stored = false;
                try { stored = await putImage(key, data); } catch (e) { stored = false; }
                const live = findMsg(job.contactId, job.ts, job.text);   // the thread may have changed meanwhile
                if (live) {
                    const old = live.gen;                 // a redraw replaces the photo only once the new one is here
                    if (stored) { live.gen = key; galleryAdd(job.contactId, { key, prompt: promptUsed, mode: live.req?.mode || 'character', title: photoTitle(live) }); }
                    else live.gen = typeof data === 'string' ? data : await blobToDataUrl(data);  // no storage: the old way
                    // Fork: every drawn picture is also kept on disk, in the WorldKit gallery of whoever sent it.
                    keepDrawnPicture({ name: live.name, data, prompt: promptUsed, mode: live.req?.mode || 'character', api: detectImageMode(), nsfw: !!(poolWf && live.rnd?.nsfw) || /\b(nsfw|explicit|hentai|ecchi|lewd)\b/i.test(String(promptUsed || '')), workflow: detectImageMode() !== 'comfy' ? '' : (poolWf ? poolWf.replace(/\.json$/i, '') : extras.selfie ? 'selfie workflow' : (String(imgConn().comfy?.workflow || '').trim() ? 'general workflow' : 'built-in graph')) })
                        .then(entry => { if (entry) { live.wkKept = true; saveSettings(); } });
                    saveSettings();
                    if (old && old !== live.gen) dropImages([old]);
                } else if (stored) dropImages([key]);
                genState.delete(id);
            } catch (e) {
                // fork: a random picture that fails turns random pictures off until the next passed check
                if (m.rnd && !imgCancelled) markImageCheck(false);
                if (imgCancelled || (e && e.name === 'AbortError' && imgCancelled)) genState.delete(id);
                else if (job.redo) { genState.delete(id); toastr.warning(drawErrText(e)); console.warn('[Phone] redraw failed', e); }   // the old photo stays
                else { genState.set(id, { err: drawErrText(e) }); console.warn('[Phone] photo failed', e); toastr.warning(drawErrText(e), '', { preventDuplicates: true }); }
            }
            genRev++; renderBubbles();
        }
    } finally {
        genRunning = false;
    }
}
function cancelPhotos() {
    imgCancelled = true;
    for (const j of genQueue.splice(0)) genState.delete(photoId(j.contactId, j));
    if (imgAbort) { try { imgAbort.abort(); } catch (e) { } }
    genRev++; renderBubbles();
}

/* ============================================================
   GALLERY (fork) - every picture a contact has sent, kept per contact.
   An entry only points at the picture in the phone's image store (the same key the message
   holds), so no picture is kept twice. It is removed when its picture is dropped for any reason.
   ============================================================ */
function galleryOf(id) {
    if (!settings.gallery || typeof settings.gallery !== 'object' || Array.isArray(settings.gallery)) settings.gallery = {};
    if (!Array.isArray(settings.gallery[id])) settings.gallery[id] = [];
    return settings.gallery[id];
}
function photoTitle(m) {
    const k = classify(m.text);
    const words = String(k.caption || k.text || '').replace(/\s+/g, ' ').trim();
    return (words || 'Photo').slice(0, 60);
}
function galleryAdd(id, { key, prompt, mode, title }) {
    const list = galleryOf(id);
    if (!key || list.some(e => e.key === key)) return;
    list.push({ id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), key, prompt: String(prompt || ''), mode: mode || 'character', title: title || 'Photo', ts: Date.now() });
    if (list.length > 400) list.splice(0, list.length - 400);
    saveSettings();
}
/** A dropped picture leaves every gallery. */
function galleryForget(keys) {
    if (!settings || !settings.gallery) return;
    const gone = new Set(keys);
    let changed = false;
    for (const id of Object.keys(settings.gallery)) {
        const list = settings.gallery[id];
        if (!Array.isArray(list)) continue;
        const kept = list.filter(e => !gone.has(e.key));
        if (kept.length !== list.length) { settings.gallery[id] = kept; changed = true; }
    }
    if (changed) saveSettings();
}
/** Pictures sent before the gallery existed are found in the thread and listed. */
function galleryBackfill(id) {
    const list = galleryOf(id);
    for (const m of threadOf(id)) {
        if (m && m.who === 'char' && typeof m.gen === 'string' && m.gen.startsWith(IMG_PREFIX) && !list.some(e => e.key === m.gen)) {
            list.push({ id: 'g' + Number(m.ts).toString(36) + Math.random().toString(36).slice(2, 5), key: m.gen, prompt: '', mode: m.req?.mode || 'character', title: photoTitle(m), ts: m.ts });
        }
    }
}
function galleryDelete(id, entry) {
    for (const m of threadOf(id)) if (m && m.gen === entry.key) delete m.gen;   // the message goes back to "develop it"
    settings.gallery[id] = galleryOf(id).filter(e => e.key !== entry.key);
    dropImages([entry.key]);
    saveSettings();
    lastSig = ''; renderBubbles();
}

function openGallery(id) {
    id = id || currentContact();
    if (!id) { toastr.info(t('noactive')); return; }
    document.getElementById('rph-gal')?.remove();
    galleryBackfill(id);
    const who = isGroup(id) ? contactLabel(id) : baseName(id);
    const root = document.createElement('div');
    root.id = 'rph-gal';
    root.className = 'rph-gal';
    root.innerHTML = `<div class="rph-gal-panel">
        <div class="rph-gal-head"><b class="rph-gal-title"></b><span class="rph-gal-count"></span>
            <button type="button" class="rph-gal-btn rph-gal-x" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>
        <div class="rph-gal-bar">
            <label class="rph-gal-sortlbl">Sort <select class="rph-gal-sort"><option value="new">Newest</option><option value="old">Oldest</option><option value="title">Title</option></select></label>
        </div>
        <details class="rph-gal-look"><summary>How they look in pictures</summary>
            <textarea class="rph-gal-desc" rows="3" placeholder="Hair, eyes, build, usual clothes. Empty: their Worldkit image prompt is used."></textarea>
            <small>Used for pictures of them. Drawings and photos of things never use it.</small>
            <div class="rph-gal-sheet">
                <b>Character sheet</b>
                <small>A picture of them for ComfyUI workflows that edit an image: the selfie workflow, or any workflow with %sheet%. Without one, their reference picture is used.</small>
                <div class="rph-gal-sheetrow">
                    <span class="rph-gal-sheetthumb"><i class="fa-solid fa-image-portrait"></i></span>
                    <button type="button" class="rph-gal-btn rph-gal-sheetup"><i class="fa-solid fa-upload"></i> Upload</button>
                    <button type="button" class="rph-gal-btn rph-gal-sheetdel" hidden><i class="fa-solid fa-trash"></i> Remove</button>
                    <input type="file" class="rph-gal-sheetfile" accept="image/*" hidden>
                </div>
            </div>
            <div class="rph-gal-outfits">
                <b>Outfits</b>
                <small>Name them. Say "in your work clothes" and that one is worn. The marked one is worn when none is named.</small>
                <div class="rph-gal-olist"></div>
                <button type="button" class="rph-gal-btn rph-gal-oadd"><i class="fa-solid fa-plus"></i> Add outfit</button>
            </div></details>
        <div class="rph-gal-wk"></div>
        <div class="rph-gal-oldhead" hidden><b>Older phone pictures</b><small>Kept only in this browser. Pictures drawn from now on are in the gallery above.</small></div>
        <div class="rph-gal-grid"></div>
        <div class="rph-gal-empty" hidden>No pictures yet. Ask for one with the camera.</div>
    </div>
    <div class="rph-gal-lb" hidden>
        <div class="rph-gal-lbbox">
            <div class="rph-gal-lbtop"><input type="text" class="rph-gal-name" maxlength="80" aria-label="Title"><button type="button" class="rph-gal-btn rph-gal-lbx" aria-label="Close picture"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="rph-gal-imgwrap"><img class="rph-gal-big" alt=""></div>
            <details class="rph-gal-promptbox"><summary>Prompt</summary><pre class="rph-gal-prompt"></pre></details>
            <div class="rph-gal-acts">
                <button type="button" class="rph-gal-btn rph-gal-prev" aria-label="Previous"><i class="fa-solid fa-chevron-left"></i></button>
                <button type="button" class="rph-gal-btn rph-gal-copy"><i class="fa-solid fa-copy"></i> Copy prompt</button>
                <button type="button" class="rph-gal-btn rph-gal-del"><i class="fa-solid fa-trash"></i> Delete</button>
                <button type="button" class="rph-gal-btn rph-gal-next" aria-label="Next"><i class="fa-solid fa-chevron-right"></i></button>
            </div>
        </div></div>`;
    document.body.appendChild(root);
    const q = (sel) => root.querySelector(sel);
    q('.rph-gal-title').textContent = `Gallery · ${who}`;
    // Fork: the character's WorldKit gallery is this page's gallery; the phone's own list stays below it.
    let wkGallery = null;
    if (!isGroup(id)) { try { wkGallery = mountGalleryForName(q('.rph-gal-wk'), who); } catch (e) { console.warn('[Phone] the WorldKit gallery could not be shown', e); } }
    let sort = 'new';
    let shown = [];
    let at = -1;

    const desc = q('.rph-gal-desc');
    if (isGroup(id)) q('.rph-gal-look').hidden = true;
    else {
        // Their look is the profile's visual (Worldkit image) prompt, copied here to read and tune; requests only add poses and outfits on top.
        const own = String(lookCfg(who).desc || '').trim();
        const saved = String(cardChar(who)?.imagePrompt || '').trim().slice(0, 600);
        if (!own && saved) { lookEdit(who).desc = saved; saveSettings(); }
        desc.value = own || saved;
        desc.addEventListener('change', () => { lookEdit(who).desc = desc.value.trim().slice(0, 600); saveSettings(); });
        const sheetThumb = q('.rph-gal-sheetthumb');
        const sheetDel = q('.rph-gal-sheetdel');
        const showSheet = async () => {
            const pic = await sheetFor(who);
            sheetThumb.innerHTML = pic ? `<img src="${pic}" alt="">` : '<i class="fa-solid fa-image-portrait"></i>';
            sheetDel.hidden = !pic;
        };
        q('.rph-gal-sheetup').addEventListener('click', () => q('.rph-gal-sheetfile').click());
        q('.rph-gal-sheetfile').addEventListener('change', async function () {
            const f = this.files && this.files[0];
            this.value = '';
            if (!f || !/^image\//.test(f.type || '')) return;
            if (!imgStore()) { toastr.warning(t('wall_nostore')); return; }
            const u = URL.createObjectURL(f);
            const data = await shrinkToDataUrl(u, 1536);
            URL.revokeObjectURL(u);
            if (!data) { toastr.warning(t('err')); return; }
            const L = lookEdit(who);
            const key = newImgKey();
            try { await imgStore().setItem(key, data); } catch (e) { toastr.warning(t('wall_nostore')); return; }
            if (L.sheetKey) dropImages([L.sheetKey]);
            L.sheetKey = key;
            saveSettings();
            showSheet();
        });
        sheetDel.addEventListener('click', () => {
            const L = lookEdit(who);
            if (L.sheetKey) dropImages([L.sheetKey]);
            L.sheetKey = '';
            saveSettings();
            showSheet();
        });
        showSheet();
        const olist = q('.rph-gal-olist');
        const drawOutfits = () => {
            olist.replaceChildren();
            const look = lookEdit(who);
            if (!Array.isArray(look.outfits)) look.outfits = [];
            if (look.outfits.length && !look.outfits.some(o => o.id === look.outfitDefault)) look.outfitDefault = look.outfits[0].id;
            for (const o of look.outfits) {
                const row = document.createElement('div');
                row.className = 'rph-gal-orow';
                const def = document.createElement('input');
                def.type = 'radio'; def.name = 'rph-gal-odef'; def.checked = o.id === look.outfitDefault; def.title = 'Worn when no outfit is named';
                def.addEventListener('change', () => { look.outfitDefault = o.id; saveSettings(); });
                const nm = document.createElement('input');
                nm.type = 'text'; nm.maxLength = 40; nm.placeholder = 'Name (work, pajamas...)'; nm.value = o.name || '';
                nm.addEventListener('change', () => { o.name = nm.value.trim().slice(0, 40); saveSettings(); });
                const ds = document.createElement('textarea');
                ds.rows = 2; ds.placeholder = 'What it looks like: clothes, colours, accessories'; ds.value = o.desc || '';
                ds.addEventListener('change', () => { o.desc = ds.value.trim().slice(0, 400); saveSettings(); });
                const rm = document.createElement('button');
                rm.type = 'button'; rm.className = 'rph-gal-btn'; rm.setAttribute('aria-label', 'Delete outfit'); rm.innerHTML = '<i class="fa-solid fa-trash"></i>';
                rm.addEventListener('click', () => { look.outfits = look.outfits.filter(x => x.id !== o.id); saveSettings(); drawOutfits(); });
                row.append(def, nm, ds, rm);
                olist.append(row);
            }
        };
        q('.rph-gal-oadd').addEventListener('click', () => {
            const look = lookEdit(who);
            if (!Array.isArray(look.outfits)) look.outfits = [];
            if (look.outfits.length >= 12) { toastr.info('That is as many outfits as one contact can have.'); return; }
            look.outfits.push({ id: 'o' + Date.now().toString(36), name: '', desc: '' });
            saveSettings(); drawOutfits();
        });
        drawOutfits();
    }

    const sorted = () => {
        const list = galleryOf(id).slice();
        if (sort === 'old') list.sort((a, b) => a.ts - b.ts);
        else if (sort === 'title') list.sort((a, b) => String(a.title).localeCompare(String(b.title)) || b.ts - a.ts);
        else list.sort((a, b) => b.ts - a.ts);
        return list;
    };
    const fmt = (ts) => { try { return new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return ''; } };

    const draw = () => {
        shown = sorted();
        const grid = q('.rph-gal-grid');
        grid.replaceChildren();
        q('.rph-gal-count').textContent = shown.length && !wkGallery ? String(shown.length) : '';
        q('.rph-gal-empty').hidden = shown.length > 0 || !!wkGallery;
        q('.rph-gal-oldhead').hidden = !wkGallery || !shown.length;
        shown.forEach((entry, i) => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'rph-gal-card';
            const img = document.createElement('img');
            img.alt = '';
            img.loading = 'lazy';
            const cap = document.createElement('span');
            cap.className = 'rph-gal-cap';
            cap.textContent = entry.title || 'Photo';
            const kind = document.createElement('small');
            kind.textContent = `${entry.mode === 'creative' ? 'Drawing' : entry.mode === 'object' ? 'Photo of a thing' : 'Photo'} · ${fmt(entry.ts)}`;
            card.append(img, cap, kind);
            card.addEventListener('click', () => openBig(i));
            grid.append(card);
            imageUrl(entry.key).then(u => { if (u) img.src = u; else { card.classList.add('is-lost'); card.title = 'This picture is kept in the storage of another browser, the one that drew it.'; } });
        });
    };

    const lb = q('.rph-gal-lb');
    const openBig = (i) => {
        if (!shown.length) { lb.hidden = true; return; }
        at = (i + shown.length) % shown.length;
        const entry = shown[at];
        lb.hidden = false;
        q('.rph-gal-name').value = entry.title || '';
        q('.rph-gal-prompt').textContent = entry.prompt || '(no prompt was kept for this picture)';
        const big = q('.rph-gal-big');
        big.removeAttribute('src');
        imageUrl(entry.key).then(u => { if (shown[at] === entry && u) big.src = u; });
        const many = shown.length > 1;
        q('.rph-gal-prev').disabled = !many;
        q('.rph-gal-next').disabled = !many;
    };
    const closeBig = () => { lb.hidden = true; at = -1; };

    q('.rph-gal-sort').addEventListener('change', (e) => { sort = e.target.value; draw(); });
    q('.rph-gal-x').addEventListener('click', () => root.remove());
    q('.rph-gal-lbx').addEventListener('click', closeBig);
    q('.rph-gal-prev').addEventListener('click', () => openBig(at - 1));
    q('.rph-gal-next').addEventListener('click', () => openBig(at + 1));
    q('.rph-gal-name').addEventListener('change', (e) => {
        const entry = shown[at];
        if (!entry) return;
        entry.title = e.target.value.trim().slice(0, 80) || 'Photo';
        saveSettings();
        draw();
    });
    q('.rph-gal-copy').addEventListener('click', async () => {
        const entry = shown[at];
        if (!entry || !entry.prompt) { toastr.info('No prompt was kept for this one.'); return; }
        try { await navigator.clipboard.writeText(entry.prompt); toastr.success('Copied.'); } catch (e) { toastr.error('Could not copy.'); }
    });
    q('.rph-gal-del').addEventListener('click', async () => {
        const entry = shown[at];
        if (!entry) return;
        const ok = await Popup.show.confirm('Delete this picture?', 'It leaves the gallery and the chat.');
        if (!ok) return;
        galleryDelete(id, entry);
        draw();
        if (shown.length) openBig(Math.min(at, shown.length - 1)); else closeBig();
    });
    root.addEventListener('click', (e) => { if (e.target === root) root.remove(); else if (e.target === lb) closeBig(); });
    root.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { if (!lb.hidden) closeBig(); else root.remove(); }
        else if (!lb.hidden && e.target.tagName !== 'INPUT') { if (e.key === 'ArrowLeft') openBig(at - 1); else if (e.key === 'ArrowRight') openBig(at + 1); }
    });
    draw();
    root.tabIndex = -1;
    root.focus({ preventScroll: true });
}


/* ============================================================
   VOICE NOTES THROUGH TAVERN'S TTS
   The TTS extension registers /speak; its callback is called directly, so the text
   never goes through the slash-command parser (no | or {{…}} surprises). The voice
   is chosen by the character's name, exactly as Tavern's own voice map does it.
   ============================================================ */
/* Fork: voice notes are read through Worldkit's own voices, in the voice chosen on the
   contact's Worldkit page. Nothing of SillyTavern's TTS is involved. */
async function speakVoice(name, text, _thread, tone = '') {
    const words = String(text || '').trim();
    if (!words) return false;
    // The voice note's tone caption is read as a delivery tag when delivery tags are on (see tone-line.js).
    try { return await speakNamed(name, words, { tone }); }
    catch (e) { console.warn('[Phone] voice failed', e); return false; }
}

let lastFinish = '';
async function callAI(system, user, imageUrls) {
    // Fork: no URL, key or model of its own. The chosen connection profile writes the texts;
    // with none chosen, SillyTavern's main API does.
    const maxTokens = Math.max(120, settings.maxTokens || 900);
    const context = getContext();
    const ctrl = new AbortController();
    currentAbort = ctrl;
    if (watchdog) clearTimeout(watchdog);
    watchdog = setTimeout(() => { try { ctrl.abort(new DOMException('The model did not answer in time', 'TimeoutError')); } catch (e) { try { ctrl.abort(); } catch (e2) { } } }, REQUEST_TIMEOUT_MS);
    // Neither the connection manager nor the main API takes our abort signal, so the request
    // is raced against it: the cancel button and the time limit both end the wait, and `busy`
    // cannot be left on by a request that never answers.
    const aborted = new Promise((_resolve, reject) => {
        ctrl.signal.addEventListener('abort', () => {
            const why = ctrl.signal.reason;
            reject(why && why.name === 'TimeoutError' ? why : Object.assign(new Error('aborted'), { name: 'AbortError' }));
        }, { once: true });
    });
    aborted.catch(() => { /* reported where it is awaited */ });
    try {
        let work;
        if (settings.profileId) {
            work = context.ConnectionManagerRequestService.sendRequest(
                settings.profileId,
                // with photos the user turn is an OpenAI-style content array; without, it is the plain string it always was
                [{ role: 'system', content: system }, { role: 'user', content: buildVisionContent(user, imageUrls) }],
                maxTokens,
                { extractData: true, includePreset: false },
                {},
            );
        } else {
            work = context.generateRawData({ prompt: user, systemPrompt: system, responseLength: maxTokens });
        }
        Promise.resolve(work).catch(() => { /* a request abandoned by cancel may still fail later */ });
        const result = await Promise.race([work, aborted]);
        // The connection manager (extractData) answers { content, reasoning }; generateRawData
        // answers the provider's raw JSON, whose text sits in choices[0].message.content (or a
        // content ARRAY for Claude), so reading `.content` off it gave '' or "[object Object]".
        const out = typeof result === 'string' ? result
            : settings.profileId ? (result?.content ?? '')
                : context.extractMessageFromData(result);
        // Why the model stopped, where the answer says (the raw provider answer does; the connection
        // manager's extracted one does not): a reply cut at the length limit is continued once.
        const finish = String(result?.choices?.[0]?.finish_reason ?? result?.stop_reason ?? result?.candidates?.[0]?.finishReason ?? '');
        lastFinish = /^(length|max_tokens)$/i.test(finish) ? 'length' : '';
        const text = String(out || '').trim();
        if (!text) {
            // An empty answer used to end as the bare "phone stays silent" toast with nothing in
            // the console. Say why, so a reply budget eaten by reasoning can be told from a refusal.
            console.warn('[Phone] the model returned no text', result);
            const thought = String(result?.reasoning || '').trim();
            throw new Error(thought
                ? 'The model spent the whole reply budget thinking and wrote no text. Raise "Reply length".'
                : 'The model returned an empty reply.');
        }
        return text;
    } finally {
        if (watchdog && currentAbort === ctrl) { clearTimeout(watchdog); watchdog = null; }
    }
}

// A reply cut off mid-sentence (finish_reason "length") is asked to continue ONCE,
// then stitched back together — providers differ wildly in how much they allow, and
// reasoning models spend part of the same budget invisibly.
async function callAIComplete(system, user, imageUrls) {
    const pics = settings.profileId && Array.isArray(imageUrls) ? imageUrls.filter(Boolean) : [];
    let out;
    if (pics.length) {
        try {
            out = await callAI(system, user, pics);
        } catch (e) {
            if (!shouldRetryWithoutImages(e, pics.length)) throw e;
            // most likely a model without vision: ask again with the names only, and say so once
            console.warn('[Phone] the request with photos failed, retrying without them', e);
            if (lastVision) { lastVision.retried = true; lastVision.error = String(e?.message || e).slice(0, 200); }
            toastr.info(t('vision_failed'));
            out = await callAI(system, user);
        }
    } else {
        out = await callAI(system, user);
    }
    if (lastFinish !== 'length' || !out) return out;
    try {
        const tail = out.slice(-400);
        const cont = await callAI(system,
            `${user}\n\n[Your previous reply was cut off. It ended with: "${tail}"\nContinue EXACTLY from where it stopped and output ONLY the continuation — no repetition, no preamble.]`);
        if (cont) {
            const glue = /[\s\n]$/.test(out) || /^[\s\n]/.test(cont) ? '' : (/[.!?…»"]$/.test(out) ? '\n' : '');
            out += glue + cont;
        }
        if (lastFinish === 'length') toastr.info(t('truncated'));
    } catch (e) {
        if (e && e.name === 'AbortError') throw e;   // ✕ pressed: not a truncation
    }
    return out;
}

/* BUG FIX (2.0.1) — what models really wrap their lines in:
   • reasoning that leaked into the answer: <think>…</think> (also <thinking>, <reasoning>),
     a closing tag whose opening the provider ate, or one that never closed — each of its
     lines used to arrive as a text from the character;
   • code fences ``` / ```text around the whole reply;
   • "- Name: …", "> Name: …", "1. Name: …" — a list or quote marker before the name. */
function cleanReplyText(raw) {
    let s = String(raw ?? '').replace(/\r/g, '');
    if (/<\/(?:think|thinking|reasoning|reflection)\s*>/i.test(s)) s = s.replace(/<(think|thinking|reasoning|reflection)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
    const close = s.search(/<\/(?:think|thinking|reasoning|reflection)\s*>/i);
    if (close >= 0) s = s.slice(s.indexOf('>', close) + 1);
    const open = s.search(/<(?:think|thinking|reasoning|reflection)\b[^>]*>/i);
    if (open >= 0) s = s.slice(0, open);
    // Fork: every speaker tag starts a line of its own, so two messages written on one line
    // become two messages, and no tag is left in the middle of a text.
    s = s.replace(buildMarkerRegex(), '\n$&');
    return s.replace(/^[ \t]*```[\w-]*[ \t]*$/gm, '');
}
const LIST_MARK = /^(?:[-•–—>]|\*(?=\s)|\d{1,2}[.)])\s+/;
// a whole message in quotes — "…" «…» “…” — is just the message
function unquote(x) {
    const m = /^(["“„«])([^"“”„«»]+)(["”“»])$/.exec(x);
    return m ? m[2].trim() : x;
}

// the model answers in "Name: line" form — split it into separate bubbles
// Fork: "<open>Name<close> text" is read as "Name: text", which everything below understands.
function tagToLine(line) {
    const m = buildMarkerRegex().exec(line.replace(/^(?:[-•>]|\*(?=\s)|\d{1,2}[.)])\s+/, ''));
    if (!m || m.index !== 0) return line;
    const rest = line.replace(/^(?:[-•>]|\*(?=\s)|\d{1,2}[.)])\s+/, '').slice(m[0].length).trim();
    return rest ? `${String(m[1] ?? m[2]).trim()}: ${rest}` : line;
}
function parseReply(raw, allowed, extra = []) {
    const out = [];
    const you = String(name1 || '').trim().toLowerCase();
    const known = n => { const k = String(n || '').trim().toLowerCase(); return !!k && (k === you || /^(?:system|система)$/.test(k) || allowed.some(x => x.toLowerCase() === k) || extra.some(x => x.toLowerCase() === k) || !!byAlias(k, allowed)); };
    let last = null;        // who spoke the line before: a line without a name goes on in their voice
    for (const line of cleanReplyText(raw).split('\n')) {
        // Fork: tagToLine was defined but never called, so "⟦Mark⟧ hi" never named Mark: every
        // tagged line went to the first contact, and a line tagged with the player was kept.
        let s = tagToLine(line.trim());
        if (!s) continue;
        // "- Mark: …", "> Mark: …" — the marker goes, the line is Mark's
        if (LIST_MARK.test(s)) {
            const bare = s.replace(LIST_MARK, '');
            const h = RE_NAME_HEAD.exec(bare), sp = splitSender(bare);
            if ((h && known(h[1])) || (sp && /\s/.test(sp.name))) s = bare;
        }
        // (2.0.1) "[Alex: печатает…]" is a remark in brackets, not Alex saying "печатает…]" —
        // a name in front of a bracket needs its pair ("[Alex]: …"); "[SYSTEM: …]" stays an event
        const m = s[0] === '[' && !/^\[[^\]]*\]\s*[:：]/.test(s) && !/^\[\s*(?:system|система)(?!\p{L})/iu.test(s) ? null : RE_NAME_HEAD.exec(s);
        let who = null, text = s;
        if (m) {
            const cand = m[1].trim();
            const rest = s.slice(m[0].length).replace(/^(?:\*\*|__|\*|_)\s*(?=\S)/, '').trim();
            const via = byAlias(cand, allowed);      // «Ещё зовут»: the card, or someone inside it
            const same = x => n => n.toLowerCase() === String(x || '').toLowerCase();
            const hit = allowed.find(same(cand)) || (via && allowed.find(same(via)));
            // BUG FIX (2.0.0): "[SYSTEM: Sam went offline]" lost its opening bracket here and
            // showed up as an ordinary bubble ending in a stray "]" — the event is kept whole
            // (2.0.1: "СИСТЕМА:" too)
            if (/^(?:system|система)$/i.test(cand)) { who = 'SYSTEM'; text = s.startsWith('[') ? s : `[SYSTEM: ${rest}]`; }
            // BUG FIX (2.0.1): the model sometimes writes a line FOR the player ("Ari: hey!") —
            // it came out as a text from someone called Ari. It is not theirs to send.
            // A line after it with no name is not dropped — there is no telling whose it is,
            // and losing a real line of theirs would be worse; it goes to the card as before.
            else if (you && cand.toLowerCase() === you) { last = null; continue; }
            else if (hit) {
                who = hit; text = rest;
                // BUG FIX (2.0.0): "Академия…: Sam Lee: …" — the speaker's name stayed in the text
                const ns = nestedSender(text, extra);
                if (ns) { who = ns.name; text = ns.rest; }
            } else {
                // someone who lives inside the card ("Mark: …")
                const inCast = extra.find(same(cand)) || (via && (extra.find(same(via)) || via));
                if (inCast) { who = inCast; text = rest; }
            }
        }
        // BUG FIX (2.0.0): a world/group card speaks as people the card itself does not
        // name ("Sam Lee" inside "Академия …"). Their name stayed inside the text, so the
        // line showed "Sam Lee: [voice message …]" raw. A capitalised name of up to three
        // words is now taken as the sender.
        if (!who) { const sp = splitSender(s); if (sp) { who = sp.name; text = sp.rest; } }
        if (!who) {
            // BUG FIX (2.0.1): a second line of Mark's went to the card's owner — a line with
            // no name now goes on in the voice of whoever spoke just before it
            who = last || allowed[0];
        }
        if (who !== 'SYSTEM') last = who;
        // BUG FIX (2.0.0): a bubble was silently cut at 400 characters and everything after
        // the 6th line was dropped — long replies and group threads lost their ending
        // (2.0.1: only the sender's own name repeated inside is taken off — "Note: …" stays)
        // cleanLine answers null for a line with no letter ("...", "---", "😊", "5"); calling
        // .replace on that threw, and the whole reply was lost as an error.
        const clean = (cleanLine(who === 'SYSTEM' ? text : unquote(stripNamePrefix(text, [who].concat(aliasesOf(who)))), 1500) || '')
            .replace(buildMarkerRegex(), '').trim();
        if (clean) out.push({ name: who, text: clean });
        if (out.length >= Math.max(1, settings.maxReplyMessages || 3)) break;
    }
    return out;
}

function castLine(names) {
    const c = [];
    for (const n of names) for (const x of castList(n)) if (!c.includes(x)) c.push(x);
    return c.length ? `People who live in this story and may text too, each under their own name: ${c.join(', ')}.\n` : '';
}
function buildSystem(names, reasonLine) {
    const cards = names.map(n => [cardOf(n), likesLineFor(n, 'phone'), spark.line(baseName(n))].filter(Boolean).join('\n')).join('\n\n');
    const you = name1 || 'the player';
    // Fork: the prompt carries its own placeholders (<<contact>>, <<user>>, <<open>>, <<close>>)
    // and none of SillyTavern's macros, so nothing else that handles {{char}} or {{user}} can
    // touch it. {{char}} and {{user}} typed into an older saved prompt are still honoured.
    const { open, close } = getMarkerPair();
    const base = String(String(settings.prompt || '').trim() ? settings.prompt : DEFAULT_PROMPT)
        .replace(/<<contact>>|\{\{char\}\}/gi, names.join(', ') || 'the character')
        .replace(/<<user>>|\{\{user\}\}/gi, you)
        .replace(/<<open>>/gi, open)
        .replace(/<<close>>/gi, close)
        + `\n\nSend at most ${Math.max(1, settings.maxReplyMessages || 3)} separate messages in one reply, usually one or two.`
        + (phoneToneRuleText() ? `\n\n${phoneToneRuleText()}` : '');
    return `${base}

CHARACTERS ON THIS PHONE (write only as these):
${cards}
${castLine(names)}
Language of every message: ${genLang()}.
${reasonLine || ''}`;
}

/* THE PROMPT VIEWER (fork). Shows exactly what is sent: the next request for a contact, built
   now without sending it, or the last one that went out. */
/** Asks the model, with no character and no story, what is in the player's newest photo. Says what it can and cannot do. */
async function testVision(contactId) {
    if (!settings.vision) return 'Vision is OFF. Tick "Let characters see the photos I send" in the phone settings first.';
    if (!settings.profileId) return 'No connection profile is chosen for the phone. Pictures only go to the model through a connection profile: choose one in the phone settings.';
    if (!contactId) return 'No contact is open.';
    // The test shares the reply's request lock and timer, so it waits for a reply in progress.
    if (busy) return 'A reply is being written. Try the test again once it has arrived.';
    const photo = newestPlayerPhoto(threadOf(contactId));
    if (!photo) return 'You have not sent a photo in this conversation yet. Send one, then test again.';
    let url = await storedDataUrl(photo.key);
    if (!url) url = await storedDataUrl(photo.fallbackKey);
    if (!url) url = photo.inline;
    if (!url) return 'The photo is in the thread but its picture is no longer in the browser store (it may have been cleared), so it cannot be sent. Send it again.';
    try {
        const answer = await callAI(
            'You describe pictures. Do not roleplay and do not use a character voice.',
            'Describe what is in the attached picture in one or two plain sentences. If you cannot see any attached picture, answer exactly: NO IMAGE VISIBLE.',
            [url],
        );
        const blind = /NO IMAGE VISIBLE/i.test(answer);
        return `Sent 1 picture (about ${dataKb(url)} KB).\n\nThe model answered:\n${answer}\n\n` + (blind
            ? 'RESULT: the model says it cannot see the picture. This model or connection profile has no vision, or the connection drops images.'
            : 'RESULT: the model can see pictures through this connection profile. If a character still does not describe a photo, the character is simply answering in character: ask them directly, for example "What is in this photo? Describe it."');
    } catch (e) {
        return `The request failed:\n${String(e?.message || e)}\n\nThat usually means this model does not accept pictures.`;
    }
}

function openPromptViewer(contactId) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'text-align:left';
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px; align-items:center';
    const info = document.createElement('small');
    info.style.display = 'block';
    const pre = document.createElement('pre');
    pre.style.cssText = 'white-space:pre-wrap; word-break:break-word; max-height:60vh; overflow:auto; font-size:.85em; user-select:text';
    const show = (req, label) => {
        if (!req) { info.textContent = label; pre.textContent = 'Nothing to show yet.'; return; }
        info.textContent = `${label} - about ${estTokens(req.sys) + estTokens(req.user)} tokens (${estTokens(req.sys)} system, ${estTokens(req.user)} message)`;
        // The text below only ever shows the [photo: name] tag. Whether a picture was really handed
        // to the model is said here: the settings, the photos found, and what was sent.
        const vision = visionReport(req.vision !== undefined ? req.vision : null);
        pre.textContent = `===== VISION =====\n${vision.lines.join('\n')}\n\n===== SYSTEM =====\n${req.sys}\n\n===== MESSAGE =====\n${req.user}`;
    };
    const mk = (text, fn) => { const b = document.createElement('div'); b.className = 'menu_button'; b.textContent = text; b.addEventListener('click', fn); bar.append(b); };
    const target = (contactId && !isGroup(contactId)) ? contactId : currentContact();
    // Building takes a moment (Cognition is searched), so a later press of another button wins.
    let asked = 0;
    const preview = async () => {
        const mine = ++asked;
        if (!target) { show(null, 'No contact is open.'); return; }
        info.textContent = 'Building the next request...';
        const req = await buildRequest(contactMembers(target), '', false, target);
        if (mine !== asked) return;
        const would = { enabled: Boolean(settings.vision), hasProfile: Boolean(settings.profileId), found: 0, sent: 0, retried: false, error: '', items: [] };
        const picks = pickVisionImages(threadOf(target), { max: MAX_VISION_IMAGES });
        would.found = picks.length;
        would.sent = would.enabled && would.hasProfile ? picks.length : 0;
        req.vision = would;
        show(req, `Next request for ${target} (not sent)`);
    };
    mk('Next request', preview);
    mk('Test vision', async () => {
        asked++;
        info.textContent = 'Vision test: the model is asked plainly what is in your latest photo, with no character and no story.';
        pre.textContent = 'Asking...';
        pre.textContent = await testVision(target);
    });
    mk('Last sent', () => { asked++; show(lastSent, lastSent ? `Last sent: ${lastSent.kind} for ${lastSent.contact}, ${new Date(lastSent.at).toLocaleTimeString()}` : 'Nothing has been sent yet.'); });
    mk('Copy', async () => { try { await navigator.clipboard.writeText(pre.textContent); toastr.success('Copied.'); } catch (e) { toastr.error('Could not copy.'); } });
    wrap.append(bar, info, pre);
    preview();
    new Popup(wrap, POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Close' }).show();
}

/* THE PHONE IN THE STORY (fork) ---------------------------------------------------------------
   Now and then the latest texts of someone who is in the main chat go to the story model, so the
   character can bring them up. The decision and the wording live in src/phone-bridge.js; this is
   the wiring: the contacts, the prompt slot, the per-turn cache and the settings drawer. */
const BRIDGE_KEY = 'sillynpc_phone_bridge';
let bridgeSince = Infinity;     // replies since it last happened (random mode's cooldown); not saved
let bridgeTurn = null;          // { key, text, names } the decision made for the current turn, reused by a swipe or regenerate

function bridgeBox() { return settings.bridge || (settings.bridge = normalizeBridge({})); }

/**
 * One conversation per character: the chat open with them when it is theirs, otherwise their first.
 * Their other chats, and group threads, are never brought into the story.
 */
function bridgeContacts() {
    const out = [];
    const seen = new Set();
    const here = sceneNames();
    const open = settings.current;
    for (const id of activeNames()) {
        if (isGroup(id)) continue;
        const name = baseName(id);
        if (!isInChat(name)) continue;   // a faction switched off for this chat is off the phone
        if (seen.has(name)) continue;
        seen.add(name);
        const useId = open && open !== name && chatInfo(open) && baseName(open) === name ? open : name;
        const thread = settings.threads[useId];
        if (!Array.isArray(thread) || !thread.length) continue;
        // In the SCENE (who has appeared in the story lately), not on the chat's roster: with every character allowed in the chat,
        // the roster holds everybody, which made every contact "in the scene" and left nobody to arrive or to be told to come.
        let inScene = false;
        try { inScene = contactMembers(useId).some(n => here.has(String(n || '').trim().toLowerCase())); } catch (e) { inScene = false; }
        // A text the story model wrote is in its own reply already, so it is not told twice.
        out.push({ id: useId, name, inScene, messages: threadOf(useId).map(m => (inStoryNow(m) ? { ...m, inStory: true } : m)) });
    }
    return out;
}

// One turn = one chat, one length, one last message. A swipe or regenerate sees the chat WITH the
// reply it throws away, so that reply is left out; the same turn then gets the same key.
function bridgeTurnKey(type) {
    try {
        const ctx = getContext();
        const chat = Array.isArray(ctx.chat) ? ctx.chat.slice() : [];
        if ((type === 'regenerate' || type === 'swipe') && chat.length && !chat[chat.length - 1]?.is_user) chat.pop();
        // Your own new message is left out too: whether it is in the chat yet when this runs differs
        // between a send and a swipe, and the turn must key the same for both.
        while (chat.length && chat[chat.length - 1]?.is_user) chat.pop();
        const last = chat[chat.length - 1];
        return [ctx.chatId ?? '', chat.length, last?.send_date ?? '', String(last?.mes ?? '').length].join('|');
    } catch (e) { return ''; }
}

const BRIDGE_NAME = 'Worldkit - Phone Texts';

/** The time words in the block are the story's clock first, the real one as the fallback (never shown in the phone). */
function bridgeTime() {
    let clock = null;
    try { clock = sceneClock(undefined, 'phone'); } catch (e) { clock = null; }
    return { clock, nowMs: Date.now() };
}

/** Asks for the phone texts to go with the next reply (or takes the request back). */
function setBridgeArmed(on) {
    settings.bridgeArmed = Boolean(on);
    saveSettings();
    try { $('#rph-br-ask').text(settings.bridgeArmed ? t('br_cancel') : t('br_ask')); } catch (e) { /* drawer not open */ }
}

/** /phone-send-texts: force the texts of your recent phone conversations into the next reply; "cancel" takes it back; "status" says where it stands. */
function phoneTextsCommand(_args, value) {
    const word = String(value || '').trim().toLowerCase();
    const b = bridgeBox();
    if (word === 'status') {
        return `Send phone texts to the main chat: ${b.mode}${b.mode === 'random' ? `, ${b.chance}% a reply` : ''}${settings.bridgeArmed ? ', forced on the next reply' : ''}.`;
    }
    if (word === 'cancel' || word === 'off' || word === 'no') {
        setBridgeArmed(false);
        return '';
    }
    if (b.mode !== 'manual') {
        toastr.warning('This command only works when Send phone texts to the main chat is set to Manual (button). Change the mode in the phone settings first.');
        return '';
    }
    setBridgeArmed(true);
    return '';
}

/** /phone-bring-contacts: force the people you have been texting to arrive in the next scene; "cancel" takes it back; "status" says where it stands. */
function phoneArrivalCommand(_args, value) {
    const word = String(value || '').trim().toLowerCase();
    const a = arrivalBox();
    if (word === 'status') {
        return `Phone contacts enter the next scene: ${a.mode}${a.mode === 'random' ? `, ${a.chance}% each` : ''}${settings.arrivalArmed ? ', forced on the next reply' : ''}.`;
    }
    if (word === 'cancel' || word === 'off' || word === 'no') {
        setArrivalArmed(false);
        return '';
    }
    if (a.mode !== 'manual') {
        toastr.warning('This command only works when Phone contacts enter the next scene is set to Manual (button). Change the mode in the phone settings first.');
        return '';
    }
    setArrivalArmed(true);
    return '';
}

function registerPhoneTextsCommand() {
    const arg = (description) => [SlashCommandArgument.fromProps({
        description, typeList: [ARGUMENT_TYPE.STRING], isRequired: false,
    })];
    try {
        SlashCommandParser.addCommandObject(SlashCommand.fromProps({
            name: 'phone-send-texts',
            aliases: ['phone-texts', 'phonetexts'],
            callback: phoneTextsCommand,
            returns: 'a short status when asked for, otherwise nothing',
            unnamedArgumentList: arg('cancel (take the request back) or status (say where it stands); leave empty to send the recent phone texts with the next reply'),
            helpString: 'Manual only. Forces the texts of your recent phone conversations into the next story reply, once (Send phone texts to the main chat). Works only when that setting is Manual (button). /phone-send-texts cancel takes it back; /phone-send-texts status says where it stands. This is separate from /phone-bring-contacts, which sends no texts.',
        }));
        SlashCommandParser.addCommandObject(SlashCommand.fromProps({
            name: 'phone-bring-contacts',
            aliases: ['phone-arrive', 'phone-arrival'],
            callback: phoneArrivalCommand,
            returns: 'a short status when asked for, otherwise nothing',
            unnamedArgumentList: arg('cancel (take the request back) or status (say where it stands); leave empty to have your phone contacts arrive in the next scene'),
            helpString: 'Manual only. Forces the people you have been texting to arrive in the next scene, once (Phone contacts enter the next scene). Works only when that setting is Manual (button). /phone-bring-contacts cancel takes it back; /phone-bring-contacts status says where it stands. This is separate from /phone-send-texts, which sends the texts themselves.',
        }));
        SlashCommandParser.addCommandObject(SlashCommand.fromProps({
            name: 'phone-invite',
            aliases: ['phone-plans'],
            callback: phoneInviteCommand,
            returns: 'nothing',
            unnamedArgumentList: arg('a contact\'s name (they write), or activity or mission (that kind only); leave empty for somebody picked as the setting picks them'),
            helpString: 'Has somebody text you an invite to an activity or a mission request now (Invites and mission requests in the phone settings). Works in every mode but Off, and needs the Activities module on.',
        }));
    } catch (e) { console.warn('[Phone] could not register the phone slash commands', e); }
}
/**
 * Puts the block in the prompt, or takes it out (empty text). On Chat Completion it goes through
 * SillyTavern's prompt list (depth 0, system, order 500 to start with; after that the list is the
 * player's to move). Elsewhere, or with the list switched off, it is an ordinary in-chat prompt
 * with the chosen depth and role.
 */
function bridgeApply(text, key = BRIDGE_KEY, name = BRIDGE_NAME, orderOffset = 0) {
    const b = bridgeBox();
    if (b.inList && promptListAvailable()) {
        placeWritingPrompt(key, forStory(text), { inList: true, depth: b.depth, order: b.order + orderOffset, name });
        return;
    }
    // not in the list: make sure no list entry is left holding old text, then use the extension slot
    placeWritingPrompt(key, '', { inList: false });
    const role = extension_prompt_roles[String(b.role).toUpperCase()] ?? extension_prompt_roles.SYSTEM;
    setExtensionPrompt(key, forStory(text), extension_prompt_types.IN_CHAT, b.depth, false, role);
}

function onBridgeGeneration(type, _options, dryRun) {
    if (dryRun) return;
    // A placed block stays until replaced: a background request or an impersonation gets none.
    if (type === 'quiet' || type === 'impersonate') { try { bridgeApply(''); } catch (e) { /* not ready */ } return; }
    try {
        // always empty first: nothing stale stays in the prompt (and when it is off, the list entry goes too)
        const b = bridgeBox();
        if (!settings.enabled || b.mode === 'off') {
            placeWritingPrompt(BRIDGE_KEY, '', { inList: false });
            setExtensionPrompt(BRIDGE_KEY, '', extension_prompt_types.IN_CHAT, 0, false);
            return;
        }
        bridgeApply('');
        if (!phoneOn()) return;   // powered off: emptied, and its place in the prompt list is kept
        const key = bridgeTurnKey(type);
        // a swipe or regenerate of the same turn: the same text, nothing marked or spent twice
        if (key && bridgeTurn && bridgeTurn.key === key) {
            if (bridgeTurn.text) { bridgeApply(bridgeTurn.text); phoneTextsSent(bridgeTurn.picks); }
            return;
        }
        const armed = settings.bridgeArmed === true;
        const res = chooseBridge({ bridge: b, contacts: bridgeContacts(), shown: settings.bridgeShown, armed, since: bridgeSince });
        if (!res.fire) {
            bridgeSince += 1;
            bridgeTurn = key ? { key, text: '', names: [] } : null;
            return;
        }
        const text = bridgeText({ picks: res.picks, user: name1 || 'the player', instruction: b.instruction, time: bridgeTime() });
        const names = res.picks.map(p => p.name);
        bridgeApply(text);
        phoneTextsSent(res.picks);   // Vectors may have brought some of them back too
        markShown(settings.bridgeShown, res.picks);
        bridgeSince = 0;
        if (armed) settings.bridgeArmed = false;
        bridgeTurn = key ? { key, text, names, picks: res.picks } : null;
        saveSettings();
        try { $('#rph-br-ask').text(t('br_ask')); } catch (e) { /* drawer not open */ }
    } catch (e) {
        console.warn('[Phone] story bridge failed', e);
    }
}

/** What would be sent now, without marking anything or touching the request flag. */
function bridgePreview() {
    const b = bridgeBox();
    let res;
    if (b.mode === 'off') res = { fire: false, reason: 'off', picks: [] };
    else res = chooseBridge({ bridge: { ...b, chance: 100 }, contacts: bridgeContacts(), shown: settings.bridgeShown, armed: true, since: Infinity });
    const text = res.fire ? bridgeText({ picks: res.picks, user: name1 || 'the player', instruction: b.instruction, time: bridgeTime() }) : '';
    return { res, text };
}

function openBridgePreview() {
    const { res, text } = bridgePreview();
    const wrap = document.createElement('div');
    wrap.style.cssText = 'text-align:left';
    const head = document.createElement('b');
    head.textContent = t('br_prev_title');
    const info = document.createElement('small');
    info.style.display = 'block';
    info.textContent = `${res.fire ? t('br_prev_fire') : t('br_prev_nofire')} - ${t('br_prev_reason')}: ${res.reason}`;
    const pre = document.createElement('pre');
    pre.style.cssText = 'white-space:pre-wrap; word-break:break-word; max-height:60vh; overflow:auto; font-size:.85em; user-select:text';
    pre.textContent = text || t('br_prev_none');
    wrap.append(head, info, pre);
    new Popup(wrap, POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Close' }).show();
}

/* PHONE CONTACTS ENTER THE SCENE (fork) ---------------------------------------------------------
   A second setting, separate from sending texts: it sends no text. It tells the story model that the
   people you have been texting arrive in the next scene. The decision and the wording live in
   src/phone-bridge.js (chooseArrival, arrivalText). Same slot rules as the texts. */
const ARRIVAL_KEY = 'sillynpc_phone_arrival';
const ARRIVAL_NAME = 'Worldkit - Phone Contacts Arriving';
let arrivalSince = Infinity;    // replies since people last arrived (random mode's cooldown); not saved
let arrivalTurn = null;         // { key, text, names } the decision made for the current turn, reused by a swipe or regenerate

function arrivalBox() { return settings.arrival || (settings.arrival = normalizeArrival({})); }

function setArrivalArmed(on) {
    settings.arrivalArmed = Boolean(on);
    saveSettings();
    try { $('#rph-ar-ask').text(settings.arrivalArmed ? t('ar_cancel') : t('ar_ask')); } catch (e) { /* drawer not open */ }
}

function onArrivalGeneration(type, _options, dryRun) {
    if (dryRun) return;
    if (type === 'quiet' || type === 'impersonate') { try { bridgeApply('', ARRIVAL_KEY, ARRIVAL_NAME, 1); } catch (e) { /* not ready */ } return; }
    try {
        const a = arrivalBox();
        if (!settings.enabled || a.mode === 'off') {
            placeWritingPrompt(ARRIVAL_KEY, '', { inList: false });
            setExtensionPrompt(ARRIVAL_KEY, '', extension_prompt_types.IN_CHAT, 0, false);
            return;
        }
        bridgeApply('', ARRIVAL_KEY, ARRIVAL_NAME, 1);
        if (!phoneOn()) return;
        const key = bridgeTurnKey(type);
        // a swipe or regenerate of the same turn: the same people arrive, nothing spent twice
        if (key && arrivalTurn && arrivalTurn.key === key) {
            if (arrivalTurn.text) bridgeApply(arrivalTurn.text, ARRIVAL_KEY, ARRIVAL_NAME, 1);
            return;
        }
        const armed = settings.arrivalArmed === true;
        const res = chooseArrival({ arrival: a, contacts: bridgeContacts(), armed, since: arrivalSince });
        if (!res.fire) {
            arrivalSince += 1;
            arrivalTurn = key ? { key, text: '', names: [] } : null;
            return;
        }
        const text = arrivalText({ picks: res.picks, user: name1 || 'the player', instruction: a.instruction });
        const names = res.picks.map(p => p.name);
        bridgeApply(text, ARRIVAL_KEY, ARRIVAL_NAME, 1);
        arrivalSince = 0;
        if (armed) settings.arrivalArmed = false;
        arrivalTurn = key ? { key, text, names } : null;
        saveSettings();
        try { $('#rph-ar-ask').text(t('ar_ask')); } catch (e) { /* drawer not open */ }
    } catch (e) {
        console.warn('[Phone] arrival failed', e);
    }
}

/** What would arrive now, without spending the cooldown or the request flag. */
function arrivalPreview() {
    const a = arrivalBox();
    const res = a.mode === 'off'
        ? { fire: false, reason: 'off', picks: [] }
        : chooseArrival({ arrival: { ...a, chance: 100 }, contacts: bridgeContacts(), armed: true, since: Infinity });
    const text = res.fire ? arrivalText({ picks: res.picks, user: name1 || 'the player', instruction: a.instruction }) : '';
    return { res, text };
}

function openArrivalPreview() {
    const { res, text } = arrivalPreview();
    const wrap = document.createElement('div');
    wrap.style.cssText = 'text-align:left';
    const head = document.createElement('b');
    head.textContent = t('ar_prev_title');
    const info = document.createElement('small');
    info.style.display = 'block';
    info.textContent = `${res.fire ? t('br_prev_fire') : t('br_prev_nofire')} - ${t('br_prev_reason')}: ${res.reason}`;
    const pre = document.createElement('pre');
    pre.style.cssText = 'white-space:pre-wrap; word-break:break-word; max-height:60vh; overflow:auto; font-size:.85em; user-select:text';
    pre.textContent = text || t('br_prev_none');
    wrap.append(head, info, pre);
    new Popup(wrap, POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Close' }).show();
}

function setupArrivalUI() {
    const a = arrivalBox();
    const save = () => saveSettings();
    const showFor = () => {
        $('#rph-arrival .rph-ar-random').toggle(a.mode === 'random');
        $('#rph-arrival .rph-ar-manual').toggle(a.mode === 'manual');
        $('#rph-ar-preview').toggle(a.mode !== 'off');
    };
    const askLabel = () => $('#rph-ar-ask').text(settings.arrivalArmed ? t('ar_cancel') : t('ar_ask'));
    const anum = (sel, key, min, max) => $(sel).val(a[key]).on('change input', function (e) {
        const n = Number(this.value);
        if (e.type === 'input') {
            if (this.value !== '' && Number.isFinite(n)) { a[key] = Math.max(min, Math.min(max, Math.round(n))); save(); }
            return;
        }
        a[key] = Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : normalizeArrival({})[key];
        $(this).val(a[key]); save();
    });
    const setArChance = (v) => { a.chance = v; $('#rph-ar-chance').val(v); save(); };
    $('#rph-ar-chance-100').on('click', () => { setArChance(100); });
    $('#rph-ar-chance-25').on('click', () => { setArChance(25); });
    $('#rph-ar-mode').val(ARRIVAL_MODES.includes(a.mode) ? a.mode : 'off').on('change', function () {
        a.mode = ARRIVAL_MODES.includes(this.value) ? this.value : 'off';
        if (a.mode !== 'manual') settings.arrivalArmed = false;
        save(); showFor(); askLabel();
    });
    anum('#rph-ar-chance', 'chance', 0, 100);
    anum('#rph-ar-cooldown', 'cooldown', 0, 50);
    anum('#rph-ar-max', 'maxContacts', 1, 8);
    $('#rph-ar-instr').val(a.instruction).on('change', function () {
        a.instruction = String(this.value).trim() ? String(this.value).slice(0, 600) : DEFAULT_ARRIVAL_INSTRUCTION;
        $(this).val(a.instruction); save();
    });
    $('#rph-ar-instr-reset').on('click', () => { a.instruction = DEFAULT_ARRIVAL_INSTRUCTION; $('#rph-ar-instr').val(a.instruction); save(); });
    $('#rph-ar-ask').on('click', () => {
        setArrivalArmed(!settings.arrivalArmed);
        askLabel();
    });
    $('#rph-ar-preview').on('click', () => openArrivalPreview());
    showFor(); askLabel();
}

function setupBridgeUI() {
    const b = bridgeBox();
    const save = () => saveSettings();
    const showFor = () => {
        $('#rph-bridge .rph-br-random').toggle(b.mode === 'random');
        $('#rph-bridge .rph-br-manual').toggle(b.mode === 'manual');
        $('#rph-br-preview').toggle(b.mode !== 'off');
    };
    const askLabel = () => $('#rph-br-ask').text(settings.bridgeArmed ? t('br_cancel') : t('br_ask'));
    const bnum = (sel, key, min, max) => $(sel).val(b[key]).on('change input', function (e) {
        const n = Number(this.value);
        // typing saves a valid number at once (without rewriting the box); leaving the box tidies it
        if (e.type === 'input') {
            if (this.value !== '' && Number.isFinite(n)) { b[key] = Math.max(min, Math.min(max, Math.round(n))); save(); }
            return;
        }
        b[key] = Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : normalizeBridge({})[key];
        $(this).val(b[key]); save();
    });
    const setChance = (v) => { b.chance = v; $('#rph-br-chance').val(v); save(); };
    $('#rph-br-chance-100').on('click', () => { setChance(100); });
    $('#rph-br-chance-5').on('click', () => { setChance(5); });
    const bcheck = (sel, key) => $(sel).prop('checked', !!b[key]).on('change', function () { b[key] = this.checked; save(); });
    $('#rph-br-mode').val(BRIDGE_MODES.includes(b.mode) ? b.mode : 'off').on('change', function () {
        b.mode = BRIDGE_MODES.includes(this.value) ? this.value : 'off';
        if (b.mode !== 'manual') settings.bridgeArmed = false;
        save(); showFor(); askLabel();
    });
    bnum('#rph-br-chance', 'chance', 0, 100);
    bnum('#rph-br-cooldown', 'cooldown', 0, 50);
    bnum('#rph-br-msgs', 'messages', 1, 30);
    bnum('#rph-br-max', 'maxContacts', 1, 4);
    bnum('#rph-br-depth', 'depth', 0, 20);
    bnum('#rph-br-order', 'order', 0, 1000);
    bcheck('#rph-br-inlist', 'inList');
    bcheck('#rph-br-onlynew', 'onlyNew');
    bcheck('#rph-br-onlyscene', 'onlyScene');
    $('#rph-br-role').val(b.role).on('change', function () { b.role = BRIDGE_ROLES.includes(this.value) ? this.value : 'system'; save(); });
    $('#rph-br-instr').val(b.instruction).on('change', function () {
        b.instruction = String(this.value).trim() ? String(this.value).slice(0, 800) : DEFAULT_BRIDGE_INSTRUCTION;
        $(this).val(b.instruction); save();
    });
    $('#rph-br-instr-reset').on('click', () => { b.instruction = DEFAULT_BRIDGE_INSTRUCTION; $('#rph-br-instr').val(b.instruction); save(); });
    $('#rph-br-ask').on('click', () => {
        setBridgeArmed(!settings.bridgeArmed);
        askLabel();
    });
    $('#rph-br-preview').on('click', () => openBridgePreview());
    showFor(); askLabel();
}

/* WHAT ELSE GOES WITH A REQUEST (fork) --------------------------------------------------- */
// Fork: who the player is, and what other extensions remember. Shared with every module and
// switched per module in the Modules tab - see src/context-blocks.js.
function personaBlock() { return corePersona('phone'); }
// The story's Cognition block stays out while the phone has its own (src/cognition-voice.js): that one is for the last scene's people.
function extensionMemoryBlock() { return coreMemory('phone', { skip: voiceSkips('phone') }); }
/** What the people in this thread remember, how they see the player and what they know, from Cognition. */
function cognitionFor(names, contactId) {
    return voiceBlock('phone', {
        voices: names, said: threadOf(contactId).slice(-6).map(m => `${m.who === 'user' ? (name1 || 'You') : m.name}: ${m.text}`).join('\n'),
        shown: involvedStory(names, settings.mainChatMessages).map(x => x.i), group: isGroup(contactId) || names.length > 1,
    });
}

// the last request actually sent, for the viewer
let lastSent = null;

/** Builds the request for a reply, without sending it. */
async function buildRequest(names, reasonLine, isInitiative, contactId) {
    const primary = contactId || names[0];
    const th = threadOf(primary);
    const lastTs = th.length ? th[th.length - 1].ts : 0;
    const sys = buildSystem(names, reasonLine);
    const lastSc = th.length ? storyTimeOf(th[th.length - 1], sceneClock(undefined, 'phone')) : null;
    const cognition = await cognitionFor(names, primary);
    // Their Spark chat is private, so older words of it come only into a conversation with them alone.
    let old = names.length === 1 && !isGroup(primary) ? await spark.earlier(baseName(names[0]), th.slice(-6).map(m => `${m.who === 'user' ? (name1 || 'You') : m.name}: ${m.text}`).join('\n')) : '';
    const head = (know) => [personaBlock(), know, old, extensionMemoryBlock(), timeContext(lastTs, lastSc, names, th)];
    // Photos from the player waiting for an answer, which the model is shown when vision is on: say so,
    // so a custom prompt without the photo rule still reacts to what is in them.
    const seeing = settings.vision && settings.profileId ? pickVisionImages(th, { max: MAX_VISION_IMAGES }).length : 0;
    const tail = [
        seeing ? `[${name1 || 'The player'} just sent you ${seeing === 1 ? 'a photo' : `${seeing} photos`} with this message, attached to this request, and you can see ${seeing === 1 ? 'it' : 'them'}. Look at ${seeing === 1 ? 'it' : 'them'} and react to what is actually in the picture, with specific details, in character. Do not just answer the file name.]` : '',
        isGroup(primary) ? '[This is a GROUP thread: several of you are in the same conversation and may talk to each other.]' : '',
        isInitiative
            ? '[Write the next message(s) NOW, on your own initiative. Do not greet formally; continue naturally from everything above.]'
            : '[Write your reply now.]'
    ];
    const build = (mainN, thN, know) => {
        const th = threadContext(primary, thN);
        return head(know).concat([mainChatContext(names, mainN), th ?`[YOUR TEXT CONVERSATION SO FAR. The time in brackets after a name is how long ago that text was sent; it is not part of the text, so never write it in your reply.]\n${th}` : ''], tail)
            .filter(Boolean).join('\n\n');
    };
    // BUG FIX (1.9.0): «Контекст (токенов)» was in the panel but used nowhere. It is now
    // the ceiling for the whole request: when prompt + reply would not fit, the oldest
    // story lines go first, then the oldest texts (the last few always stay).
    let mainN = Math.max(0, settings.mainChatMessages);
    let thN = Math.max(2, settings.threadMemory || 24);
    let know = cognition.text;
    let user = build(mainN, thN, know);
    const budget = Math.max(1000, settings.contextTokens) - Math.max(120, settings.maxTokens || 900);
    // What they remember gives way first: the Spark chat, then Cognition to half its size; then the story, then the texts.
    if (old && estTokens(sys) + estTokens(user) > budget) { old = ''; user = build(mainN, thN, know); }
    if (estTokens(sys) + estTokens(user) > budget && cognition.small !== know) {
        know = cognition.small;
        user = build(mainN, thN, know);
    }
    while (estTokens(sys) + estTokens(user) > budget && (mainN > 0 || thN > 4)) {
        if (mainN > 0) mainN--; else thN--;
        user = build(mainN, thN, know);
    }
    return { sys, user, primary };
}

/* Vision: the player's photos from the unanswered tail of the thread, as data: URLs for the model.
   The larger copy (visKey) when it exists, the thumbnail otherwise. Needs a connection profile
   (the main-API path is left exactly as it was). Empty when the setting is off or nothing was sent. */
async function storedDataUrl(key) {
    const store = imgStore();
    if (!key || !store) return '';
    try {
        const v = await store.getItem(key);
        if (v instanceof Blob) { const d = await blobToDataUrl(v); return /^data:image\//i.test(d) ? d : ''; }
        if (typeof v === 'string' && /^data:image\//i.test(v)) return v;
    } catch (e) { /* falls back to the thumbnail */ }
    return '';
}
// What the last request did about pictures, for the prompt viewer's Vision section.
let lastVision = null;
const dataKb = (url) => Math.max(1, Math.round(String(url).length * 0.75 / 1024));
async function visionUrlsFor(contactId) {
    const v = { at: Date.now(), contact: contactId, enabled: Boolean(settings.vision), hasProfile: Boolean(settings.profileId), found: 0, sent: 0, retried: false, error: '', items: [] };
    lastVision = v;
    if (!v.enabled || !v.hasProfile) return [];
    try {
        const out = [];
        const picks = pickVisionImages(threadOf(contactId), { max: MAX_VISION_IMAGES });
        v.found = picks.length;
        for (const p of picks) {
            let source = '';
            let url = await storedDataUrl(p.key);
            if (url) source = p.fallbackKey ? 'large copy' : 'stored thumbnail';
            if (!url) { url = await storedDataUrl(p.fallbackKey); if (url) source = 'stored thumbnail'; }
            if (!url && p.inline) { url = p.inline; source = 'inline thumbnail'; }
            if (url) { out.push(url); v.items.push({ source, kb: dataKb(url) }); }
        }
        v.sent = out.length;
        return out;
    } catch (e) { console.warn('[Phone] could not prepare photos for the model', e); v.error = String(e?.message || e); return []; }
}

async function generateReply(names, reasonLine, isInitiative, contactId) {
    // Fork: the phone's own request never carries remembered texts. Worldkit's vectors bring old
    // texts back to the MAIN story only (src/vectors.js); older words of a Spark chat may come here, see buildRequest.
    const { sys, user, primary } = await buildRequest(names, reasonLine, isInitiative, contactId);
    lastSent = { at: Date.now(), contact: primary, kind: isInitiative ? 'initiative' : 'reply', sys, user };
    const pics = await visionUrlsFor(primary);
    lastSent.vision = lastVision;
    const raw = await callAIComplete(sys, user, pics);
    const msgs = parseReply(raw, names.concat(['SYSTEM']), castOfContact(primary));
    // text came back but nothing in it could be shown: keep it where it can be read
    if (!msgs.length) console.warn('[Phone] the reply had no message that could be shown', { raw });
    return msgs;
}

/* ============================================================
   ATTACHMENTS
   The player can send several photos and files at once. Images are
   stored as SMALL thumbnails (threads live in settings.json — full
   base64 photos would bloat it); other files keep only name + size.
   The AI sees them as the same [photo: …] / [file: …] tags it uses
   itself, so they flow through context, diary and replies naturally.
   ============================================================ */
const MAX_ATTACH = 8;
function fmtSize(n) {
    if (!Number.isFinite(n)) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
}
function thumbOf(file) {
    return new Promise(resolve => {
        const fr = new FileReader();
        fr.onerror = () => resolve(null);
        fr.onload = () => {
            const im = new Image();
            im.onerror = () => resolve(null);
            im.onload = () => {
                try {
                    const MAX = 320;
                    const k = Math.min(1, MAX / Math.max(im.width, im.height));
                    const w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k));
                    const cv = document.createElement('canvas');
                    cv.width = w; cv.height = h;
                    cv.getContext('2d').drawImage(im, 0, 0, w, h);
                    let out = cv.toDataURL('image/jpeg', 0.72);
                    if (out.length > 160000) out = cv.toDataURL('image/jpeg', 0.5);
                    resolve(out.length > 220000 ? null : out);   // pathological case: fall back to a file bubble
                } catch (e) { resolve(null); }
            };
            im.src = fr.result;
        };
        fr.readAsDataURL(file);
    });
}
// a bigger copy (longest side 1024px, JPEG 0.8) for the model; the 320px thumbnail is too small to read
function visionCopyOf(file) {
    return new Promise(resolve => {
        const fr = new FileReader();
        fr.onerror = () => resolve(null);
        fr.onload = () => {
            const im = new Image();
            im.onerror = () => resolve(null);
            im.onload = () => {
                try {
                    const { w, h } = fitSize(im.width, im.height, VISION_SIDE);
                    const cv = document.createElement('canvas');
                    cv.width = w; cv.height = h;
                    cv.getContext('2d').drawImage(im, 0, 0, w, h);
                    resolve(cv.toDataURL('image/jpeg', VISION_QUALITY));
                } catch (e) { resolve(null); }
            };
            im.src = fr.result;
        };
        fr.readAsDataURL(file);
    });
}
async function sendAttachments(fileList, onAccepted) {
    const cur = currentContact();
    if (!cur) { toastr.info(t('noactive')); return; }
    if (!apiKey()) { toastr.warning(t('nokey')); return; }
    if (busy) return;
    const all = Array.from(fileList || []);
    const files = all.slice(0, MAX_ATTACH);
    if (!files.length) return;
    if (all.length > MAX_ATTACH) toastr.info(t('attach_limit'));

    const names = contactMembers(cur);
    if (!names.length) { toastr.info(t('noactive')); return; }
    if (onAccepted) onAccepted();   // every check passed: the waiting tray can let them go

    const rq = beginRequest(cur); renderBubbles();
    const you = name1 || 'You';
    const isRu = settings.language !== 'en';
    for (const f of files) {
        try {
            let img = null;
            if (/^image\//.test(f.type || '')) img = await thumbOf(f);
            if (img) {
                const text = (isRu ? '[фото: ' : '[photo: ') + f.name + ']';
                // the picture goes to the browser's storage FIRST; only then does a message
                // with its key appear. No storage → the thumbnail stays inline, as before.
                const key = newImgKey();
                let stored = false;
                try { stored = await putImage(key, img); } catch (e) { stored = false; }
                const msg = stored ? { who: 'user', name: you, text, ts: Date.now(), imgKey: key } : { who: 'user', name: you, text, ts: Date.now(), img };
                // the larger copy for the model lives in the same store under its own key
                if (stored && settings.vision) {
                    try {
                        const big = await visionCopyOf(f);
                        const vkey = big ? newImgKey() : '';
                        if (vkey && await putImage(vkey, big)) msg.visKey = vkey;
                    } catch (e) { /* the thumbnail will do */ }
                }
                pushRaw(cur, msg);
            } else {
                const size = fmtSize(f.size);
                pushRaw(cur, { who: 'user', name: you, text: (isRu ? '[файл: ' : '[file: ') + f.name + (size ? ' (' + size + ')' : '') + ']', ts: Date.now(), file: { name: f.name, size: f.size } });
            }
            renderBubbles();
        } catch (e) { console.error('[Phone] attach error', e); }
    }
    // whatever is typed in the input goes along as the caption message
    const inp = document.getElementById('rph-input');
    const cap = inp ? String(inp.value).trim().slice(0, 800) : '';
    if (cap) { inp.value = ''; pushRaw(cur, { who: 'user', name: you, text: cap, ts: Date.now() }); }

    stateOf(cur).ignored = 0;
    scrollOffset = 0;
    if (!isCurrent(rq)) { renderBubbles(true); return; }   // ✕ pressed while photos were being prepared
    renderBubbles(true);
    try {
        const msgs = await generateReply(names, '', false, cur);
        if (isCurrent(rq)) {
            if (!msgs.length) toastr.info(t('err'));
            msgs.forEach(m => pushMsg(cur, 'char', m.text, m.name));
        }
    } catch (e) {
        requestFailed(e, rq, 'reply');
    }
    if (!isCurrent(rq)) return;
    finishRequest(rq);
    scrollOffset = 0;
    renderBubbles();
}

/* Picked photos and files wait above the input (2.0.3): write a caption, then send — the
   way a messenger does. ✕ takes one back. Sending goes through sendAttachments as before;
   what is typed in the input still goes along as the caption. */
let pendingFiles = [];   // [{ file, url }] — url: a local preview of a picture, revoked when it leaves
function renderPending() {
    const box = document.getElementById('rph-pend');
    if (!box) return;
    box.textContent = '';
    box.hidden = !pendingFiles.length;
    pendingFiles.forEach((p, i) => {
        const it = document.createElement('div');
        it.className = 'rph-pend-item' + (p.url ? '' : ' file');
        it.title = p.file.name;
        if (p.url) { const im = document.createElement('img'); im.src = p.url; im.alt = ''; im.draggable = false; it.appendChild(im); }
        else { const ic = document.createElement('i'); ic.className = 'fa-solid fa-file-lines'; const nm = document.createElement('span'); nm.textContent = p.file.name; it.append(ic, nm); }
        const x = document.createElement('button');
        x.type = 'button'; x.className = 'rph-pend-x'; x.textContent = '✕';
        x.title = t('pend_remove'); x.setAttribute('aria-label', t('pend_remove'));
        x.addEventListener('click', e => { e.stopPropagation(); dropPending(i); });
        it.appendChild(x);
        box.appendChild(it);
    });
    $('#rph-input').attr('placeholder', t(pendingFiles.length ? 'caption_ph' : 'ph'));
}
function addPending(list) {
    const all = Array.from(list || []);
    const room = Math.max(0, MAX_ATTACH - pendingFiles.length);
    if (all.length > room) toastr.info(t('attach_limit'));
    for (const f of all.slice(0, room)) pendingFiles.push({ file: f, url: /^image\//.test(f.type || '') ? URL.createObjectURL(f) : '' });
    renderPending();
    const inp = document.getElementById('rph-input');
    if (inp) inp.focus();
}
function dropPending(i) {
    const p = pendingFiles.splice(i, 1)[0];
    if (p && p.url) URL.revokeObjectURL(p.url);
    renderPending();
}
function clearPending() {
    for (const p of pendingFiles) if (p.url) URL.revokeObjectURL(p.url);
    pendingFiles = [];
    renderPending();
}
// the send button and Enter: the waiting attachments with the caption, or just the text
function sendFromBar() {
    if (pendingFiles.length) { sendAttachments(pendingFiles.map(p => p.file), clearPending); return; }
    sendUserText($('#rph-input').val());
}

/* ============================================================
   SENDING / RECEIVING
   ============================================================ */
async function sendUserText(text) {
    const cur = currentContact();
    if (!cur) { toastr.info(t('noactive')); return; }
    if (!apiKey()) { toastr.warning(t('nokey')); return; }
    // User text is taken as-is: cleanLine() is a junk filter for AI lines and used to
    // swallow perfectly human messages like "нет" or "5".
    const clean = String(text || '').trim().slice(0, 800);
    console.debug('[Phone] send', { contact: cur, busy, busyFor, length: clean.length });
    if (!clean) return;   // nothing typed: nothing to say about it
    if (busy) { toastr.info(`Still writing a reply${busyFor ? ` (${contactLabel(busyFor)})` : ''}. Press the cross on the typing bubble to cancel it first.`); return; }

    const names = contactMembers(cur);
    if (!names.length) { toastr.info(t('noactive')); return; }

    // clear the input only NOW, when the message is truly accepted — clearing it in the
    // click/keydown handler destroyed the text whenever a check above bailed out
    const inp = document.getElementById('rph-input');
    if (inp) inp.value = '';

    pushMsg(cur, 'user', clean, name1 || 'You');
    stateOf(cur).ignored = 0;          // answering resets the back-off
    scrollOffset = 0;
    renderBubbles();

    const rq = beginRequest(cur); renderBubbles();
    try {
        const askedPic = detectImageRequest(clean, pictureHistory(cur)).triggered;
        // fork: with drawing off, a picture request is answered from the character's WorldKit gallery
        const galPic = askedPic && !imgCfg().enabled && !isGroup(cur) ? pickGalleryPicture(names[0], { category: 'selfie' }) : null;
        if (galPic) {
            await galleryAnswer(cur, names, clean, galPic, rq);
        } else if (plainPictures() && askedPic) {
            await photoAnswer(cur, names, clean, rq);
        } else {
        const msgs = await generateReply(names, '', false, cur);
        if (isCurrent(rq)) {
            if (!msgs.length) toastr.info(t('err'));
            msgs.forEach(m => pushMsg(cur, 'char', m.text, m.name));
        }
        }
    } catch (e) {
        console.debug('[Phone] send failed', { rq, current: isCurrent(rq), error: e });
        requestFailed(e, rq, 'reply');
    }
    if (!isCurrent(rq)) return;
    finishRequest(rq);
    scrollOffset = 0;
    renderBubbles();
}

/* Fork: the microphone button. Sends what is typed (if anything) and asks the contact to answer
   with one voice message, which is then read aloud in their voice. */
async function askForVoiceMessage() {
    const cur = currentContact();
    if (!cur) { toastr.info(t('noactive')); return; }
    if (!apiKey()) { toastr.warning(t('nokey')); return; }
    if (busy) { toastr.info(`Still writing a reply${busyFor ? ` (${contactLabel(busyFor)})` : ''}. Press the cross on the typing bubble to cancel it first.`); return; }
    const names = contactMembers(cur);
    if (!names.length) { toastr.info(t('noactive')); return; }

    const inp = document.getElementById('rph-input');
    const typed = String((inp && inp.value) || '').trim().slice(0, 800);
    if (inp) inp.value = '';
    if (typed) pushMsg(cur, 'user', typed, name1 || 'You');
    stateOf(cur).ignored = 0;
    scrollOffset = 0;
    renderBubbles();

    const { open, close } = getMarkerPair();
    const ask = `${name1 || 'The player'} asked for a voice message. Answer with exactly ONE message, and it must be a voice message: `
        + `${open}${names[0]}${close} [voice message: the tone in a few words] "what they say out loud". The spoken words go in quotes AFTER the tag, and nothing else.${phoneToneRuleText() ? ` ${phoneToneRuleText()}` : ''}`;
    const rq = beginRequest(cur); renderBubbles();
    try {
        const msgs = await generateReply(names, ask, false, cur);
        if (isCurrent(rq)) {
            if (!msgs.length) toastr.info(t('err'));
            speakNextVoice = true;
            let sent = 0;
            for (const m of msgs) {
                if (sent) break;   // one voice message, as asked
                const isVoice = classify(m.text).type === 'voice';
                const text = isVoice ? m.text : `[voice message: their voice] "${String(m.text).replace(/"/g, "'")}"`;
                pushMsg(cur, 'char', text, m.name);
                sent++;
            }
            setTimeout(() => { speakNextVoice = false; }, 1500);
        }
    } catch (e) {
        speakNextVoice = false;
        requestFailed(e, rq, 'reply');
    }
    if (!isCurrent(rq)) return;
    finishRequest(rq);
    scrollOffset = 0;
    renderBubbles();
}

/* The camera button: like the microphone, but the answer is ONE photo message in the phone's own
   photo format, which the photo generation then picks up (pushRaw -> queuePhoto). In a group thread
   the picture comes from one member only. Hidden while photo generation is off. */
function refreshPhotoBtn() {
    const el = document.getElementById('rph-photo');
    if (!el) return;
    const on = !!imgCfg().enabled;
    el.style.display = on ? '' : 'none';
    el.title = t(on ? 'ask_photo' : 'ask_photo_off');
    const gal = document.getElementById('rph-gallery');
    if (gal) gal.style.display = on ? '' : 'none';
}
async function askForPhoto() {
    const cur = currentContact();
    if (!cur) { toastr.info(t('noactive')); return; }
    if (!imgCfg().enabled) { toastr.info(t('ask_photo_off')); return; }
    if (!apiKey()) { toastr.warning(t('nokey')); return; }
    if (busy) { toastr.info(`Still writing a reply${busyFor ? ` (${contactLabel(busyFor)})` : ''}. Press the cross on the typing bubble to cancel it first.`); return; }
    const names = contactMembers(cur);
    if (!names.length) { toastr.info(t('noactive')); return; }

    const inp = document.getElementById('rph-input');
    const typed = String((inp && inp.value) || '').trim().slice(0, 800);
    if (inp) inp.value = '';
    if (typed) pushMsg(cur, 'user', typed, name1 || 'You');
    stateOf(cur).ignored = 0;
    scrollOffset = 0;
    renderBubbles();

    const rq = beginRequest(cur); renderBubbles();
    try {
        // fork: with drawing off, the camera button sends a selfie from the character's WorldKit gallery when there is one
        const galPic = !imgCfg().enabled && !isGroup(cur) ? pickGalleryPicture(names[0], { category: 'selfie' }) : null;
        if (galPic) await galleryAnswer(cur, names, typed, galPic, rq);
        else await photoAnswer(cur, names, typed, rq);
    } catch (e) {
        requestFailed(e, rq, 'reply');
    }
    if (!isCurrent(rq)) return;
    finishRequest(rq);
    scrollOffset = 0;
    renderBubbles();
}

/* PICTURES ASKED FOR IN PLAIN WORDS (fork) ------------------------------------------------------
   "send me a selfie in that dress", "draw me a cartoon cat". The contact still answers with the phone's own
   photo message; what changes is what that photo is drawn as (src/phone-image-requests.js). */
function plainPictures() { return !!imgCfg().enabled && imgCfg().plain !== false; }
/** The thread as the request reader wants it: who said what, a photo as its caption. */
function pictureHistory(id) {
    return threadOf(id).slice(-14).map(m => {
        const k = classify(m.text);
        return { who: m.who === 'user' ? 'user' : 'char', text: k.type === 'image' ? (k.caption || k.text || 'a photo') : (k.type === 'text' ? k.text : (k.caption || k.text || '')) };
    });
}
/** Reads a request. A vague one ("wearing that") asks the text model; any failure falls back to the plain reading. */
async function readPictureRequest(cur, asked, charName) {
    const hist = pictureHistory(cur);
    let resolved = null;
    if (needsContextResolution(asked, charName) && apiKey()) {
        try {
            const q = llmResolveMessages(asked, hist, charName, name1 || 'User');
            resolved = parseLlmResolution(await callAI(q.system, q.user));
        } catch (e) {
            if (e && (e.name === 'AbortError' || e.name === 'TimeoutError')) throw e;   // cancelled: stop here
            console.warn('[Phone] reading the picture request failed, using the plain reading', e);
            // said out loud: the picture still comes, but the model did not get to read the request, and why matters
            toastr.warning(`The model could not read the picture request (${String((e && e.message) || e).slice(0, 160)}). Using the plain reading.`, '', { preventDuplicates: true });
        }
    }
    let clock = null;
    try { clock = sceneClock(undefined, 'phone'); } catch (e) { clock = null; }
    return buildImageRequest(asked, hist, {
        charName, resolved, outfits: outfitsOf(charName), styles: stylesOf(),
        hour: clock ? clock.hour : new Date().getHours(), weather: clock?.weather || '', place: clock?.place || '',
    });
}
/** Fork: the answer to a picture request when a gallery picture is sent instead of a drawn one. */
async function galleryAnswer(cur, names, asked, pic, rq) {
    const said = asked ? ` They said: "${String(asked).replace(/"/g, "'").slice(0, 200)}".` : '';
    const ask = `${name1 || 'The player'} asked for a picture.${said} Answer with exactly ONE message. ${galleryPhotoPrompt(pic.entry, galleryNameOf)}`;
    const msgs = await generateReply(names, ask, false, cur);
    if (!isCurrent(rq)) return;
    pushGalleryPhoto(cur, pic, msgs[0]?.text || '', msgs[0]?.name);
}
/** One photo message from one contact; with a request typed, it carries how to draw it. */
async function photoAnswer(cur, names, asked, rq) {
    const { open, close } = getMarkerPair();
    // a group thread: one member answers, not everybody at once
    const asker = isGroup(cur) ? (names.find(n => !isUserName(n)) || names[0]) : names[0];
    const who = isGroup(cur) ? `Only ${asker} answers, with exactly ONE message from them alone. ` : 'Answer with exactly ONE message. ';
    // the camera button with nothing typed asks the contact for a picture of themselves
    const req = plainPictures() ? await readPictureRequest(cur, asked || 'a selfie', asker) : null;
    if (!isCurrent(rq)) return;
    const said = req && asked ? ` They said: "${String(asked).replace(/"/g, "'").slice(0, 200)}".` : '';
    const ask = `${name1 || 'The player'} asked for a picture.${said} ${who}It must be a photo message: `
        + `${open}${asker}${close} [sent a photo: a vivid description of what the picture shows]. The tag, and at most a few words after it.`;
    const msgs = await generateReply(names, ask, false, cur);
    if (!isCurrent(rq)) return;
    if (!msgs.length) toastr.info(t('err'));
    const first = msgs.find(m => classify(m.text).type === 'image') || msgs[0];
    if (first) {
        const isPhoto = classify(first.text).type === 'image';
        const text = isPhoto ? first.text : `[sent a photo: ${String(first.text).replace(/[\[\]]/g, '').slice(0, 300)}]`;
        const from = isGroup(cur) ? asker : first.name;
        const msg = { who: 'char', name: from || cur, text, ts: Date.now() };
        if (req) msg.req = req;
        pushRaw(cur, msg);
    }
}

// re-ask for a reply to one of YOUR messages: everything they said after it is
// dropped and generated again (also the way out when nothing arrived at all)
// BUG FIX (1.9.0): the message is found by its timestamp, not by the index the bubble
// had when it was drawn — the thread is trimmed at 200 and grows while you look, so a
// stale index could cut the wrong place.
async function regenerateAfter(ts) {
    const cur = currentContact();
    console.debug('[Phone] regenerate', { contact: cur, ts, busy, busyFor });
    if (!cur) { toastr.info(t('noactive')); return; }
    if (busy) { toastr.info('Still writing a reply. Press the cross on the typing bubble to cancel it first.'); return; }
    if (!apiKey()) { toastr.warning(t('nokey')); return; }
    const names = contactMembers(cur);
    if (!names.length) { toastr.info(t('noactive')); return; }
    const th = threadOf(cur);
    let index = -1;
    for (let i = th.length - 1; i >= 0; i--) if (th[i].ts === ts && th[i].who === 'user') { index = i; break; }
    if (index < 0) { toastr.info('That message is not in the thread any more.'); return; }
    // An older message of yours: everything after it goes, your own later texts too, so ask first.
    const later = th.slice(index + 1).filter(m => m.who === 'user').length;
    if (later) {
        const ok = await Popup.show.confirm('Write the reply again from here?', `The ${later} message${later === 1 ? '' : 's'} you sent after this one, and every reply after it, will be deleted.`);
        if (!ok) return;
        if (busy || th[index]?.ts !== ts) return;
    }
    forgetMessages(th.splice(index + 1));            // cut their previous answer
    saveSettings();
    phoneChanged(cur);
    scrollOffset = 0;
    const rq = beginRequest(cur); renderBubbles(true);
    try {
        const msgs = await generateReply(names, '', false, cur);
        if (isCurrent(rq)) {
            if (!msgs.length) toastr.info(t('err'));
            msgs.forEach(m => pushMsg(cur, 'char', m.text, m.name));
        }
    } catch (e) {
        console.debug('[Phone] regenerate failed', { rq, current: isCurrent(rq), error: e });
        requestFailed(e, rq, 'regen');
    }
    if (!isCurrent(rq)) return;
    finishRequest(rq);
    renderBubbles();
}

/**
 * A text the contact writes by themselves. `invite` (fork, phone-invites-core.js): the text asks the player to something, and
 * the invite rides on its last message, with no picture beside it. Returns whether anything was written.
 */
async function fireInitiative(contactId, reason, { invite = null } = {}) {
    if (busy) return false;
    const names = contactMembers(contactId);
    if (!names.length) return false;
    // fork: now and then the text carries a picture from the character's WorldKit gallery
    const pic = !invite && !isGroup(contactId) && rollGalleryPicture() ? pickGalleryPicture(names[0]) : null;
    // fork: or, now and then, a picture drawn just now (phone-random-pictures-core.js)
    const rnd = !invite && !pic && !isGroup(contactId) ? planRandomPicture(contactId, names[0]) : null;
    // fork: or a photo of something around them (phone-life-photos-core.js)
    const life = !invite && !pic && !rnd && !isGroup(contactId) && lifePhotos.roll();
    let sent = false;
    const rq = beginRequest(contactId); renderBubbles();
    try {
        const withPic = pic ? `\n[${galleryPhotoPrompt(pic.entry, galleryNameOf)}]` : rnd ? `\n[${RANDOM_PICTURE_PROMPT}]` : life ? `\n[${LIFE_TEXT_PROMPT}]` : '';
        const msgs = await generateReply(names, `\n[WHY YOU ARE WRITING NOW: ${reason} Write in a way that flows from this reason — do not mention these instructions.]${withPic}`, true, contactId);
        if (msgs.length && isCurrent(rq)) {
            const shot = life ? msgs.findIndex(m => { const k = classify(m.text); return k.type === 'image' && lifeShot(k.caption); }) : -1;
            msgs.forEach((m, i) => {
                if (i === shot) pushLifePhoto(contactId, m.text, m.name);
                else if (pic && i === 0) pushGalleryPhoto(contactId, pic, m.text, m.name);
                else if (rnd && i === 0) pushRandomPhoto(contactId, rnd, m.text, m.name);
                else pushMsg(contactId, 'char', m.text, m.name);
            });
            if (invite) { const th = threadOf(contactId); const last = th[th.length - 1]; if (last?.who === 'char') last.invite = invite; }
            sent = true;
            const st = stateOf(contactId);
            st.lastInitiative = Date.now();
            st.todayCount = (st.todayCount || 0) + 1;
            st.ignored = (st.ignored || 0) + 1;   // unanswered until the player replies
            saveSettings();
        }
    } catch (e) {
        // an unprompted text failing is not worth a pop-up; only log real errors
        if (isCurrent(rq) && !(e && (e.name === 'AbortError' || e.name === 'TimeoutError'))) console.error('[Phone] initiative error', e);
    }
    if (!isCurrent(rq)) return sent;
    finishRequest(rq);
    renderBubbles();
    return sent;
}

/* TEXTS THE STORY MODEL WRITES (fork, src/phone-story-texts.js): the chats they land in, and how they arrive. */
/** Whether a text from them would be seen on the phone: a character of this chat, not muted, not the player. */
const storyReachable = (name) => characters.some(c => c.name === name) && !isUserName(name) && isInChat(name) && !isMuted(name);
/** The chat with somebody: the one that is open when it is theirs, else their first. */
function storyChatWith(name) {
    const open = settings.current;
    return open && chatInfo(open) && baseName(open) === name ? open : name;
}
function storyGroups() {
    const gid = groupContactId();
    const ids = new Set([...Object.keys(settings.groups || {}), ...activeNames().filter(isGroup), ...(gid ? [gid] : [])]);
    return [...ids].map(id => ({ id, members: groupMemberNames(id) })).filter(g => g.members.length);
}
/** @param {{ thread: string, name: string, text: string, story: object }[]} texts @param {object[]|null} chat the story up to their reply, for an older one */
function storyTextsArrive(texts, chat = null, { quiet = false } = {}) {
    const clock = chat ? sceneClock(chat, 'phone') : null;
    for (const x of texts) {
        pushRaw(x.thread, { who: 'char', name: x.name, text: x.text, ts: Date.now(), story: x.story, ...(chat ? { sc: clock?.ms ?? null, scChat: clock?.chat } : {}) }, { quiet });
        settings.active[x.thread] = true;   // whoever texts is on the phone
        stateOf(x.thread).lastInitiative = Date.now();   // they just wrote: no text of their own on top of it
    }
    saveSettings();
    lastSig = ''; renderButton(); renderBubbles();
}
function connectPhoneToStory() {
    connectStoryTexts({
        on: () => phoneOn() && settings.storyTexts.on,
        guess: () => settings.storyTexts.guess,
        settings: () => settings,
        reachable: storyReachable, chatWith: storyChatWith, groups: storyGroups, shownAs,
        arrive: storyTextsArrive,
        changed: (ids) => { saveSettings(); ids.forEach(phoneChanged); editRev++; lastSig = ''; lastTabSig = ''; renderButton(); renderBubbles(); },
        forget: forgetMessages,
        open: (id) => { openPhone(); openContact(id, 'messages'); },
    });
}

/* ============================================================
   INITIATIVE ENGINE
   Pressure builds from real signals instead of a coin flip:
   silence in the thread, the story stalling, an unanswered line,
   days of absence — and it backs off when the player ignores.
   ============================================================ */
let lastUserActivity = Date.now();
function markActivity() { lastUserActivity = Date.now(); }

/**
 * Who may text first now (fork, Contacts): the group threads that are on, and everybody of this chat who is online, not
 * muted, not in the scene, and has a conversation with the player, is saved, or was with the player lately or shares a
 * circle with them (src/phone-contacts-core.js). In a shuffled order, so nobody is always first.
 */
function textableNames() {
    const away = awayFromScene();
    const seed = onlineSeedNow();
    const dead = deadSet();
    const hasThread = (n) => Array.isArray(settings.threads[n]) && settings.threads[n].length > 0;
    const pool = phonePeople().filter(n => away(n) && !dead.has(n.toLowerCase()) && onlineNow(n, seed));
    const strangers = pool.filter(n => !hasThread(n) && !isSaved(n));
    const known = strangers.length ? latelyOrCircle(strangers) : new Set();
    const people = pool.filter(n => mayTextFirst({ online: true, hasThread: hasThread(n), saved: isSaved(n), known: known.has(n) }));
    for (let i = people.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [people[i], people[j]] = [people[j], people[i]]; }
    return [...contactList().filter(id => isGroup(id)), ...people];
}

/** First texts (from somebody with no conversation yet) are spaced out: at most 3 a story day, two pauses apart. */
function firstTextAllowed(dayKey) {
    const f = settings.firstTexts && typeof settings.firstTexts === 'object' ? settings.firstTexts : {};
    if (f.day === dayKey && (f.today || 0) >= 3) return false;
    return !f.at || (Date.now() - f.at) / 60000 >= settings.minGapMinutes * 2;
}
function countFirstText(dayKey) {
    const f = settings.firstTexts && typeof settings.firstTexts === 'object' ? settings.firstTexts : {};
    settings.firstTexts = { day: dayKey, today: (f.day === dayKey ? f.today || 0 : 0) + 1, at: Date.now() };
}

function initiativeTick() {
    if (!phoneOn() || !settings.initiative || !apiKey() || busy || inviting) return;
    const now = new Date();
    const clock = sceneClock(undefined, 'phone');
    if (quietNow(clock)) return;
    const names = textableNames();
    if (!names.length) return;

    const dayKey = clock ? clock.dateText : now.toDateString();

    for (const name of names) {
        // Looked at without being written: 200 people must not each get a record just for being looked at.
        const st = settings.state[name] || { lastInitiative: 0, todayCount: 0, dayStamp: '', ignored: 0 };
        if (st.dayStamp !== dayKey) { st.dayStamp = dayKey; st.todayCount = 0; }
        if (st.todayCount >= settings.maxPerDay) continue;

        const th = Array.isArray(settings.threads[name]) ? settings.threads[name] : [];
        if (!th.length && !firstTextAllowed(dayKey)) continue;
        const last = th.length ? th[th.length - 1] : null;
        const lastTs = last ? last.ts : 0;
        const sinceMsgMin = !lastTs ? 9999
            : storyTimeOf(last, clock) != null ? Math.max(0, (clock.ms - last.sc) / 60000)
                : (Date.now() - lastTs) / 60000;
        const sinceInitMin = st.lastInitiative ? (Date.now() - st.lastInitiative) / 60000 : 9999;

        // being ignored → wait progressively longer (2 unanswered = 3x the gap)
        const backoff = 1 + Math.min(3, st.ignored || 0);
        const gap = settings.minGapMinutes * backoff;
        if (sinceMsgMin < gap || sinceInitMin < gap) continue;

        // --- pressure ---
        let pressure = sinceMsgMin / gap;                       // 1.0 exactly at the threshold
        const idleMin = (Date.now() - lastUserActivity) / 60000;
        if (idleMin > 20) pressure += 0.35;                     // the player stepped away
        if (idleMin > 120) pressure += 0.35;
        if (last && last.who === 'user') pressure += 0.5;       // the player spoke last: answer-ish urge
        if (last && last.who === 'char' && /[?？]\s*$/.test(last.text)) pressure -= 0.3; // they already asked; don't nag
        if (sinceMsgMin > 60 * 24) pressure += 0.6;             // a whole day of silence
        if (sinceMsgMin > 60 * 72) pressure += 0.6;

        // the main story stalling is a strong reason to poke ("where are you, let's continue")
        // BUG FIX (1.9.0): only for characters who are IN the open chat — a stranger
        // from another universe was told "the story you two share has paused".
        let storyIdle = 0;
        if (contactMembers(name).some(openChatHas)) try {
            const chat = getContext().chat || [];
            const lastMes = chat.length ? chat[chat.length - 1] : null;
            if (lastMes && lastMes.send_date) storyIdle = (Date.now() - new Date(lastMes.send_date).getTime()) / 60000;
        } catch (e) { }
        if (storyIdle > 45) pressure += 0.4;

        pressure += (Math.random() - 0.5) * 0.25;               // a little life, not a metronome

        // A birthday or a festival of the calendar (linked to the phone): a reason of its own, once each.
        const members = contactMembers(name);
        const occasion = occasionFor(calendarDays('phone'), idsOf(members), name1);
        const newDay = occasion && st.occasion !== `${dayKey}|${occasion.key}` ? occasion : null;
        if (newDay) pressure += 0.6;

        if (pressure < 1.35) continue;

        // --- a concrete reason, so the message is logical and continues something ---
        if (newDay) st.occasion = `${dayKey}|${newDay.key}`;
        const reason = newDay?.reason || initiativeReason({
            name: name1 || 'The player', first: !last, userLast: last?.who === 'user', minutes: sinceMsgMin, storyIdle, idleMin,
            // With a story clock, only a text sent in this story can be measured; without one, the real clock counts.
            known: !clock || storyTimeOf(last, clock) != null,
        });

        // fork: somebody who dislikes the player says so in how they write (phone-rivals-core.js)
        const foe = isGroup(name) || chatInfo(name) ? null : dislikersNow([baseName(name)]).get(baseName(name));
        if (!th.length) countFirstText(dayKey);
        fireInitiative(name, reason + dislikeNote(foe, name1));
        break;   // one initiative per tick — never a pile-up
    }
}

/* ============================================================
   INVITES BY TEXT (fork)
   Somebody the player was with lately, or in a circle with them,
   texts to do an activity together or asks them along on a mission:
   Accept / Not now under the text, a map pin of where to meet with
   Explore on. Rules: src/phone-invites-core.js. Nothing of it runs
   with the phone or Activities off.
   ============================================================ */
function quietNow(clock) {
    const hour = clock ? clock.hour : new Date().getHours();
    const qf = settings.quietFrom, qt = settings.quietTo;
    return qf === qt ? false : (qf < qt ? (hour >= qf && hour < qt) : (hour >= qf || hour < qt));
}

/** Who may write an invite now: { name, recent, circle } for each, nobody in the scene with the player. */
/** Who of `names` the player was with lately (recent) or shares a circle with (circles), by name, for invites and first texts. */
function lately(names) {
    const texts = names.map(n => { const th = settings.threads[n]; const last = Array.isArray(th) && th.length ? th[th.length - 1] : null; return last ? { name: n, ts: last.ts } : null; }).filter(Boolean);
    let story = [];
    try {
        const lines = (getContext().chat || []).slice(-STORY_LOOKBACK).filter(m => m && !m.is_system).map(m => `${m.name || ''}: ${m.mes || ''}`);
        story = names.filter(n => lines.some(l => messageInvolves(n, l)));
    } catch { /* no chat */ }
    const recent = recentPeople({ texts, activities: recentActivities(), story, now: Date.now(), days: settings.invites.recentDays });
    const circles = settings.invites.circles ? circleMatesNow(names) : new Map();
    return { recent, circles };
}
/** The same as one set of names. */
function latelyOrCircle(names) { const { recent, circles } = lately(names); return new Set(names.filter(n => recent.has(n) || circles.has(n))); }

function inviteCandidates() {
    const away = awayFromScene();
    const dead = deadSet();
    const seed = onlineSeedNow();
    // Only people of this chat who are online and not muted write (Contacts).
    const all = phonePeople().filter(n => away(n) && !dead.has(n.toLowerCase()) && onlineNow(n, seed));
    // People who dislike the player text them other things (rivalTick), never an invite.
    const foes = dislikersNow(all);
    const names = all.filter(n => !foes.has(n));
    if (!names.length) return [];
    const { recent, circles } = lately(names);
    return names.filter(n => recent.has(n) || circles.has(n)).map(n => ({ name: n, recent: recent.get(n) || '', circle: circles.get(n) || '' }));
}

let inviting = false;
/**
 * Has somebody text an invite now. `name`: who writes (a contact asked by hand), else one is picked. `want`: 'activity' or
 * 'mission' to ask for one kind. Returns { ok, name } or { ok: false, why } in plain words.
 */
async function sendInvite({ name = '', want = '' } = {}) {
    if (!phoneOn()) return { ok: false, why: 'The phone is off.' };
    if (settings.invites.mode === 'off') return { ok: false, why: 'Invites are off in the phone settings.' };
    const kit = inviteKit();
    if (!kit) return { ok: false, why: 'Invites need the Activities module on and a chat open.' };
    if (busy || inviting) return { ok: false, why: 'The phone is busy writing another text.' };
    inviting = true;
    try {
        const sender = name ? { name } : pickSender(inviteCandidates(), { last: settings.inviteState.from });
        if (!sender) return { ok: false, why: 'Nobody can write: nobody you texted, did an activity with or saw in the story lately is away from you now, and nobody is in a group with you.' };
        // The mission is drawn first, so the text can name it.
        const offer = want !== 'activity' && settings.invites.missions ? kit.missionRequest(sender.name) : null;
        const choice = pickInvite({ activities: kit.list(), missionOk: Boolean(offer), cfg: settings.invites, want });
        if (!choice) return { ok: false, why: want === 'mission' ? 'No mission can be given now: it needs a world with missions, your sheet, and no mission under way.' : 'There is nothing to invite you to: the activities are switched off here.' };
        const activity = choice.kind === 'activity' ? choice.activity : null;
        const place = settings.invites.pins && await exploreReady() ? pickPin(await meetingPlaces(), activity) : null;
        const invite = normalizeInvite({
            kind: choice.kind, id: activity ? activity.id : kit.missionTile(), label: activity ? activity.label : offer.name,
            icon: activity ? activity.icon : 'fa-dungeon', place, offer: activity ? null : offer, state: 'open',
        });
        if (busy) return { ok: false, why: 'The phone is busy writing another text.' };
        const ok = await fireInitiative(sender.name, inviteReason({ user: name1, invite: choice, place, mission: offer }), { invite });
        if (!ok) return { ok: false, why: `${sender.name}'s text could not be written. The phone's connection may be down.` };
        settings.active[sender.name] = true;   // whoever texts is on the phone
        const clock = sceneClock(undefined, 'phone');
        settings.inviteState = countInvite(settings.inviteState, { now: Date.now(), sc: clock ? clock.ms : null, day: clock ? clock.dateText : new Date().toDateString(), from: sender.name });
        saveSettings();
        renderButton();
        renderBubbles(true);
        return { ok: true, name: sender.name };
    } finally { inviting = false; }
}

/** Once a real minute: an invite by itself, when the settings say one is due. */
function inviteTick() {
    if (!phoneOn() || busy || inviting || !apiKey()) return;
    if (!['every', 'random'].includes(settings.invites.mode) || !inviteKit()) return;
    const clock = sceneClock(undefined, 'phone');
    if (quietNow(clock)) return;
    const day = clock ? clock.dateText : new Date().toDateString();
    if (!inviteDue(settings.invites, settings.inviteState, { now: Date.now(), day, storyMs: clock ? clock.ms : null })) return;
    sendInvite().then(r => { if (!r.ok) console.debug('[Phone] no invite this time:', r.why); }).catch(e => console.warn('[Phone] invite failed', e));
}

/**
 * Once a real minute: now and then somebody who dislikes the player texts them anyway, with something to say and no invite
 * (src/phone-rivals-core.js). It rides on the unprompted texts: their switch, quiet hours and the most a day for each person.
 * Cognition says who dislikes the player; with it off, nobody is known to.
 */
let rivalling = false;
function rivalTick() {
    if (!phoneOn() || !settings.initiative || !settings.rivalTexts || busy || inviting || rivalling || !apiKey()) return;
    const clock = sceneClock(undefined, 'phone');
    if (quietNow(clock)) return;
    const day = clock ? clock.dateText : new Date().toDateString();
    if (!inviteDue({ mode: 'random', randomMinutes: settings.rivalMinutes, perDay: settings.rivalPerDay }, settings.rivalState, { now: Date.now(), day })) return;
    const away = awayFromScene();
    const dead = deadSet();
    const seed = onlineSeedNow();
    const names = phonePeople().filter(n => away(n) && !dead.has(n.toLowerCase()) && onlineNow(n, seed));
    const foes = dislikersNow(names);
    // Each person keeps to the unprompted texts' own pause and most a day.
    const free = [...foes.keys()].filter(n => {
        const st = settings.state[n] || { lastInitiative: 0, todayCount: 0, dayStamp: '' };
        const today = st.dayStamp === day ? st.todayCount || 0 : 0;
        const since = st.lastInitiative ? (Date.now() - st.lastInitiative) / 60000 : Infinity;
        return today < settings.maxPerDay && since >= settings.minGapMinutes;
    });
    const name = pickRival(free, { last: settings.rivalState.from });
    if (!name) return;
    rivalling = true;
    fireInitiative(name, rivalReason({ user: name1, ...foes.get(name) })).then((ok) => {
        if (!ok) return;
        settings.active[name] = true;   // whoever texts is on the phone
        settings.rivalState = countInvite(settings.rivalState, { now: Date.now(), day, from: name });
        saveSettings();
        renderButton();
        renderBubbles(true);
    }).catch(e => console.warn('[Phone] a text from somebody who dislikes you failed', e)).finally(() => { rivalling = false; });
}

/** The card under a text that invites: what to, a pin of where, and the answer buttons (or how it was answered). */
function inviteHtml(m) {
    const inv = normalizeInvite(m.invite);
    if (!inv) return '';
    const ts = escapeHtml(m.ts);
    const icon = inv.icon || (inv.kind === 'mission' ? 'fa-dungeon' : 'fa-calendar-check');
    const what = inv.kind === 'mission' ? 'Mission request' : 'Invite';
    const pin = inv.place ? `<button type="button" class="rph-pin" data-ts="${ts}" title="Show it on the map"><i class="fa-solid fa-location-dot"></i><span>${escapeHtml(inv.place.name)}</span></button>` : '';
    const end = inv.state === 'open'
        ? `<div class="rph-inv-acts"><button type="button" class="rph-inv-yes" data-ts="${ts}">Accept</button><button type="button" class="rph-inv-no" data-ts="${ts}">Not now</button></div>`
        : `<div class="rph-inv-done">${escapeHtml(inviteStatus(inv))}</div>`;
    return `<div class="rph-invite"><div class="rph-inv-head"><i class="fa-solid ${icon}"></i><span><small>${what}</small><b>${escapeHtml(inv.label)}</b></span></div>${pin}${end}</div>`;
}

/** The player answers an invite with its button: the activity opens with them, or the mission waits under Missions. */
function answerInvite(cur, ts, yes) {
    const hit = msgAt(cur, ts);
    const inv = hit && normalizeInvite(hit.m.invite);
    if (!inv || inv.state !== 'open') return;
    const sender = hit.m.name || baseName(cur);
    if (yes) {
        const kit = inviteKit();
        if (!kit) { toastr.info('Switch the Activities module on and open a chat to accept.', PRODUCT_NAME); return; }
        if (inv.kind === 'mission') {
            if (kit.waiting() && !window.confirm('Another mission is waiting under Missions. Take this one in its place?')) return;
            if (!kit.takeMission(inv.offer)) { toastr.warning('This mission cannot be given any more: the world or its missions have changed.', PRODUCT_NAME); return; }
            const tile = kit.missionTile();
            if (tile) kit.open(tile, sender);
        } else if (!kit.open(inv.id, sender)) { toastr.warning(`${inv.label} is not there any more.`, PRODUCT_NAME); return; }
    }
    hit.m.invite = { ...hit.m.invite, state: yes ? 'yes' : 'no' };
    pushMsg(cur, 'user', answerText(inv, yes), name1 || 'You');
    stateOf(cur).ignored = 0;
    saveSettings();
    renderBubbles(true);
}

/** A pin in a text: the map opens on that place, with the way there. */
async function showInvitePin(cur, ts) {
    const hit = msgAt(cur, ts);
    const inv = hit && normalizeInvite(hit.m.invite);
    if (!inv?.place) return;
    if (!(await openMeeting(inv.place.id, hit.m.name || baseName(cur)))) toastr.info(`${inv.place.name}: switch Explore on in the Scene module to see it on the map.`, PRODUCT_NAME);
}

/** "Ask for plans" in the wand menu: the open contact writes one, or somebody is picked when a group is open. */
async function askForPlans() {
    const cur = currentContact();
    const one = cur && !isGroup(cur) && !chatInfo(cur) ? baseName(cur) : '';
    const r = await sendInvite({ name: one });
    if (!r.ok) toastr.info(r.why, PRODUCT_NAME);
}

function phoneInviteCommand(_args, value) {
    const v = String(value ?? '').trim();
    const want = /^missions?$/i.test(v) ? 'mission' : /^activit(y|ies)$/i.test(v) ? 'activity' : '';
    const who = want ? '' : v;
    if (who && !characters.some(c => c?.name === who)) { toastr.info(`Nobody called "${who}" is on the phone.`, PRODUCT_NAME); return ''; }
    sendInvite({ name: who, want }).then(r => { if (!r.ok) toastr.info(r.why, PRODUCT_NAME); });
    return '';
}

/* ============================================================
   UI — a floating arc of bubbles on the right, wheel-scrolled,
   older ones fading out
   ============================================================ */
// BUG FIX: right after a page reload the phone could draw before SillyTavern had loaded the
// cards, and the pictures stayed initials until another contact was opened. The picture each
// contact has now counts in the "did anything change" checks, so it shows once the cards load.
function avaKey(name) {
    name = baseName(name);
    const ch = characters.find(c => c.name === name);
    return ch && ch.avatar ? ch.avatar : '';
}
function avatarHtml(name, { real = false } = {}) {
    name = baseName(name);
    if (!real && shownAs(name) !== name) return '<span class="rph-ava rph-ava-npc rph-ava-unknown" style="background:#636366">#</span>';
    const ch = characters.find(c => c.name === name);
    if (ch && ch.avatar) return `<img class="rph-ava" src="${escapeHtml(ch.avatar)}" draggable="false">`;
    let hue = 0; for (const c of String(name)) hue = (hue * 31 + c.charCodeAt(0)) % 360;
    const ini = escapeHtml(String(name).trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase());
    return `<span class="rph-ava rph-ava-npc" style="background:hsl(${hue},45%,40%)">${ini}</span>`;
}

function ensureLayer() {
    if (!document.getElementById('rph-layer')) {
        const d = document.createElement('div');
        d.id = 'rph-layer';
        // .rph-screen is display:contents under the 'arc' skin's bubbles, so that layout is what it was; the status bar
        // and header exist only for phones. The home screen, the message list, Contacts and Buzz are drawn in
        // #rph-roster (fork): it stands in for the conversation, and the arc shows it as a plain card.
        d.innerHTML = `
            <div class="rph-screen">
                <div class="rph-status">
                    <span class="rph-clock"></span><span class="rph-island"></span>
                    <span class="rph-sicons"><i class="fa-solid fa-signal"></i><i class="fa-solid fa-wifi"></i><i class="fa-solid fa-battery-three-quarters"></i></span>
                </div>
                <div class="rph-top">
                    <button type="button" class="rph-tbtn" id="rph-contacts"><i class="fa-solid fa-chevron-left"></i></button>
                    <span class="rph-top-ava"></span>
                    <div class="rph-top-who"><b class="rph-top-name"></b><small class="rph-top-sub"></small></div>
                    <button type="button" class="rph-tbtn" id="rph-min"><i class="fa-solid fa-minus"></i></button>
                </div>
                <div id="rph-tabs"></div>
                <div id="rph-stack"></div>
                <div id="rph-bar">
                    <div id="rph-pend" hidden></div>
                    <i class="fa-solid fa-wand-magic-sparkles" id="rph-wand" title="More"></i>
                    <div id="rph-wandmenu" hidden>
                        <div class="rph-wi" id="rph-view-btn"><i class="fa-solid fa-eye"></i><span>View the prompt</span></div>
                        <div class="rph-wi" id="rph-attach"><i class="fa-solid fa-paperclip"></i><span>Attach</span></div>
                        <div class="rph-wi" id="rph-voice"><i class="fa-solid fa-microphone"></i><span>Voice message</span></div>
                        <div class="rph-wi" id="rph-photo"><i class="fa-solid fa-camera"></i><span>Ask for a photo</span></div>
                        <div class="rph-wi" id="rph-gallery"><i class="fa-solid fa-images"></i><span>Pictures</span></div>
                        <div class="rph-wi" id="rph-plans"><i class="fa-solid fa-calendar-check"></i><span>Ask for plans</span></div>
                    </div>
                    <input type="file" id="rph-file" multiple style="display:none">
                    <input type="text" id="rph-input" placeholder="" maxlength="800">
                    <i class="fa-solid fa-paper-plane" id="rph-send"></i>
                </div>
                <div id="rph-roster"><div id="rph-roster-body"></div></div>
                <div class="rph-home">
                    <button type="button" class="rph-navbtn rph-nav-back" aria-label="Back"><i class="fa-solid fa-chevron-left"></i></button>
                    <button type="button" class="rph-navbtn" id="rph-homebtn"><i class="fa-solid fa-house"></i><span>Home</span></button>
                    <button type="button" class="rph-navbtn rph-nav-min"><i class="fa-solid fa-minus"></i></button>
                </div>
                <div id="rph-offscreen">
                    <button type="button" id="rph-off-on"><i class="fa-solid fa-power-off"></i><span></span></button>
                    <small></small>
                    <button type="button" id="rph-off-away"></button>
                </div>
            </div>`;
        document.body.appendChild(d);

        d.addEventListener('wheel', (e) => {
            // over the contact strip: scroll the contacts sideways, not the history
            const tabs = e.target.closest && e.target.closest('#rph-tabs');
            if (tabs) { tabs.scrollLeft += (e.deltaY || e.deltaX); e.preventDefault(); return; }
            if (isPhoneSkin() || appNow() !== 'chat') return;   // a phone screen scrolls natively
            const th = currentThread();
            const max = Math.max(0, th.length - settings.visibleCount);
            scrollOffset = Math.max(0, Math.min(max, scrollOffset + (e.deltaY > 0 ? -1 : 1)));
            e.preventDefault();
            renderBubbles();
        }, { passive: false });

        // one wand button holds the extras, so the bar keeps its room for typing
        const wandMenu = document.getElementById('rph-wandmenu');
        $('#rph-wand').on('click', (e) => {
            e.stopPropagation();
            wandMenu.hidden = !wandMenu.hidden;
            if (wandMenu.hidden) return;
            // opens upward by default; when the bar sits too near the top of the screen for that, it opens downward instead
            wandMenu.classList.remove('rph-wand-down');
            const barTop = document.getElementById('rph-bar').getBoundingClientRect().top;
            if (barTop < wandMenu.offsetHeight + 12) wandMenu.classList.add('rph-wand-down');
        });
        wandMenu.addEventListener('click', () => { wandMenu.hidden = true; });
        d.addEventListener('click', (e) => { if (!wandMenu.hidden && !e.target.closest('#rph-wand')) wandMenu.hidden = true; });
        $('#rph-view-btn').on('click', () => openPromptViewer(currentContact()));
        $('#rph-attach').on('click', () => { const f = document.getElementById('rph-file'); if (f && !busy) f.click(); });
        $('#rph-file').on('change', function () {
            const files = this.files;
            if (files && files.length) addPending(files);
            this.value = '';   // the same files can be picked again next time
        });
        // the input is cleared by sendUserText itself, only after every check has passed —
        // clearing it here used to silently destroy the text when sending was not possible
        $('#rph-send').on('click', () => sendFromBar());
        $('#rph-voice').on('click', () => askForVoiceMessage());
        $('#rph-photo').on('click', () => askForPhoto());
        $('#rph-gallery').on('click', () => openGallery());
        $('#rph-plans').on('click', () => { void askForPlans(); });
        refreshPhotoBtn();
        $('#rph-input').on('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && !e.isComposing) sendFromBar();
        });
        $(d).find('#rph-contacts, .rph-nav-back').on('click', goBack);
        $('#rph-homebtn').on('click', () => goApp('home'));
        $(d).find('#rph-min, .rph-nav-min, #rph-off-away').on('click', tuckPhone);
        $('#rph-off-on').on('click', () => setPower(true));
        // SillyTavern's own keys stay out of what is typed on the phone
        document.getElementById('rph-roster').addEventListener('keydown', (e) => { if (e.target.closest('input, textarea, select')) e.stopPropagation(); });
        setupPhoneDrag(d);
        document.getElementById('rph-stack').addEventListener('click', onStackClick);
        document.getElementById('rph-stack').addEventListener('scroll', onStackScroll, { passive: true });
    }
    $('#rph-input').attr('placeholder', t(pendingFiles.length ? 'caption_ph' : 'ph'));
    $('#rph-attach').attr('title', t('attach'));
    $('#rph-off-on span').text(t('power_on')); $('#rph-offscreen small').text(t('power_hint')); $('#rph-off-away').text(t('minimize'));
    $('#rph-min, #rph-layer .rph-nav-min').attr({ title: t('minimize'), 'aria-label': t('minimize') });
}

function phoneTucked() { return !!settings.phoneMin; }
/** The phone is enabled and switched on. Off: nobody texts, invites or posts by themselves, and the story is told nothing of it. */
function phoneOn() { return !!settings.enabled && !settings.poweredOff; }
/** The power button. Off stops a text being written too; every chat and setting stays as it is. */
function setPower(on) {
    if (!on && busy) cancelRequest();
    settings.poweredOff = !on;
    $('#rph-power-set').prop('checked', on);
    goApp('home');   // saves and draws
    renderButton();
    if (!phoneTucked()) document.querySelector(on ? '#rph-homebtn' : '#rph-off-on')?.focus({ preventScroll: true });
}
function tuckPhone() { keepAppScroll(); settings.phoneMin = true; saveSettings(); renderBubbles(); renderButton(); }

/* ============================================================
   THE PHONE'S SCREENS (fork, Dec 26 2026)
   settings.phoneApp is the screen the phone is on. Home holds the apps; Messages is the list of conversations and
   'chat' is one of them (the bubbles and the bar below); Contacts and Buzz are drawn by renderRoster. Every screen
   has Home in the strip at the bottom, and Back in the header goes one step.
   ============================================================ */
let profileFrom = 0;         // where the contact list was when a profile was opened over it
let chatFrom = 'messages';   // the screen a conversation was opened from: Back returns to it
const appScroll = {};        // how far each screen was scrolled, so Back lands where it was left
let shownScreen = '';        // the screen, chat and way in that #rph-roster holds now

/** The screen to draw. A conversation whose contact is not on the phone here (another chat, muted, deleted) shows the list. */
function appNow() {
    if (settings.phoneApp !== 'chat') return PHONE_APPS.includes(settings.phoneApp) ? settings.phoneApp : 'home';
    if (!settings.openChat || !contactList().includes(settings.openChat)) return 'messages';
    settings.current = settings.openChat;
    return 'chat';
}
function keepAppScroll() {
    const el = document.getElementById('rph-roster');
    const app = shownScreen.split('|')[0];
    if (el && app) appScroll[app] = el.scrollTop;
}
/** Goes to a screen. `keep` lands where it was left; otherwise it starts at the top. */
function goApp(app, { keep = false } = {}) {
    keepAppScroll();
    if (!keep) appScroll[app] = 0;
    settings.phoneApp = app;
    shownScreen = '';
    saveSettings();
    if (app === 'chat' && appNow() === 'chat') delete settings.unread[settings.openChat];
    renderBubbles(true);
}
function goBack() {
    const app = appNow();
    if (app === 'chat') { goApp(chatFrom, { keep: true }); return; }
    if (app === 'buzz' && buzz.back()) return;
    if (app === 'spark' && spark.back()) return;
    if (app === 'contacts' && rosterProfile) { rosterProfile = ''; shownScreen = ''; appScroll.contacts = profileFrom; goApp('contacts', { keep: true }); return; }
    if (app === 'messages' && groupDraft) { const to = groupDraft.from; groupDraft = null; goApp(to, { keep: true }); return; }
    goApp('home', { keep: true });
}
/** What Back says it does, for its tooltip and for screen readers. */
function backLabel(app) {
    const to = app === 'chat' ? chatFrom : app === 'buzz' && buzz.deep() ? 'buzz' : app === 'spark' && spark.deep() ? 'spark' : app === 'contacts' && rosterProfile ? 'contacts' : app === 'messages' && groupDraft ? groupDraft.from : 'home';
    return `Back to ${{ messages: 'Messages', contacts: t('roster'), buzz: 'Buzz', spark: 'Spark' }[to] || 'Home'}`;
}

// Phone skins: drag the phone by its status bar / header. The position is the same
// offsetRight / offsetTop the panel already has, so both stay in sync.
function setupPhoneDrag(layer) {
    /* OPTIMIZATION (2.0.0), by the suite's own rules for dragging:
       – the phone's box is read ONCE, on press — never inside the move;
       – the position is written at most once per frame (requestAnimationFrame);
       – `transform` is not touched: the phone's entrance animation owns it, and
         borrowing it made the phone replay that animation every time it was let go. */
    let drag = null, raf = 0;
    const paint = () => {
        raf = 0;
        if (!drag) return;
        layer.style.right = drag.right + 'px';
        layer.style.top = drag.top + 'px';
    };
    layer.addEventListener('pointerdown', (e) => {
        if (!layer.classList.contains('rph-phone') || e.button !== 0 || window.innerWidth <= 600) return;
        const grip = e.target.closest && e.target.closest('.rph-status, .rph-top');
        if (!grip || e.target.closest('.rph-tbtn, button, input, select, textarea, [data-nodrag]')) return;
        const r = layer.getBoundingClientRect();              // the only read
        const vw = window.innerWidth, vh = window.innerHeight;
        drag = {
            id: e.pointerId,
            // distance from the cursor to the phone's right and top edges, kept while moving
            shiftR: (vw - e.clientX) - (vw - r.right), shiftT: e.clientY - r.top,
            maxR: Math.max(0, vw - r.width), maxT: Math.max(0, vh - r.height), vw,
            right: vw - r.right, top: r.top
        };
        try { layer.setPointerCapture(e.pointerId); } catch (err) { }
        layer.classList.add('dragging');
        e.preventDefault();
    });
    layer.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        drag.right = Math.max(0, Math.min(drag.maxR, (drag.vw - e.clientX) - drag.shiftR));
        drag.top = Math.max(0, Math.min(drag.maxT, e.clientY - drag.shiftT));
        if (!raf) raf = requestAnimationFrame(paint);
    });
    const end = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        paint();                                              // land exactly where it was let go
        settings.offsetRight = Math.round(drag.right);
        settings.offsetTop = Math.round(drag.top);
        drag = null;
        try { layer.releasePointerCapture(e.pointerId); } catch (err) { }
        layer.classList.remove('dragging');
        saveSettings();
        $('#rph-right').val(settings.offsetRight); $('#rph-top').val(settings.offsetTop);
    };
    layer.addEventListener('pointerup', end);
    layer.addEventListener('pointercancel', end);
}

// wallpaper: the picture lives in the browser's storage; only its key is in the settings
function applyWallpaper(layer) {
    layer.style.setProperty('--ph-dim', String(Math.max(0, Math.min(80, settings.wallDim)) / 100));
    if (layer.dataset.wall === settings.wallKey) return;
    layer.dataset.wall = settings.wallKey;
    imageUrl(settings.wallKey).then(u => {
        if (layer.dataset.wall !== settings.wallKey) return;
        if (u) layer.style.setProperty('--ph-wall', `url("${u.replace(/["\\]/g, '')}")`);
        else layer.style.removeProperty('--ph-wall');
    });
}
async function setWallpaper(file) {
    if (!imgStore()) { toastr.warning(t('wall_nostore')); return; }
    const data = await new Promise(resolve => {
        const fr = new FileReader();
        fr.onerror = () => resolve(null);
        fr.onload = () => {
            const im = new Image();
            im.onerror = () => resolve(null);
            im.onload = () => {
                try {
                    // a phone screen never needs more than this; keeps the store small
                    const k = Math.min(1, 1280 / Math.max(im.width, im.height));
                    const cv = document.createElement('canvas');
                    cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
                    cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
                    cv.toBlob(b => resolve(b), 'image/jpeg', 0.86);
                } catch (e) { resolve(null); }
            };
            im.src = fr.result;
        };
        fr.readAsDataURL(file);
    });
    if (!data) { toastr.warning(t('err')); return; }
    const key = newImgKey();
    try { await putImage(key, data); } catch (e) { toastr.warning(t('wall_nostore')); return; }
    const old = settings.wallKey;
    settings.wallKey = key;
    saveSettings();
    if (old) dropImages([old]);
    renderBubbles(true);
}
function clearWallpaper() {
    if (settings.wallKey) dropImages([settings.wallKey]);
    settings.wallKey = '';
    saveSettings();
    const l = document.getElementById('rph-layer');
    if (l) { delete l.dataset.wall; l.style.removeProperty('--ph-wall'); }
    renderBubbles(true);
}

// header of the phone skins: who this conversation is with, and whether they are typing
function renderPhoneTop(cur, app = appNow()) {
    const ava = document.querySelector('#rph-layer .rph-top-ava');
    if (!ava) return;
    const back = backLabel(app);
    $('#rph-layer').find('#rph-contacts, .rph-nav-back').attr({ title: back, 'aria-label': back });
    if (app !== 'chat') {
        const [name, sub] = app === 'buzz' ? buzz.title() : app === 'spark' ? spark.title() : app === 'contacts' ? [rosterProfile ? 'Profile' : t('roster'), ''] : [app === 'messages' ? (groupDraft ? 'New group' : 'Messages') : '', ''];
        $('#rph-layer .rph-top-name').text(name);
        $('#rph-layer .rph-top-sub').text(sub).removeClass('typing');
        return;
    }
    const label = cur ? contactLabel(cur) : t('title');
    const avaHtml = !cur ? '<span class="rph-ava rph-ava-npc"><i class="fa-solid fa-mobile-screen-button"></i></span>'
        : isGroup(cur) ? `<span class="rph-ava rph-ava-npc" style="background:#3c5a8a"><i class="fa-solid fa-users"></i></span>` : avatarHtml(cur);
    const who = String(cur || '') + '|' + (cur && !isGroup(cur) ? avaKey(cur) : '');
    if (ava.dataset.who !== who) { ava.innerHTML = avaHtml; ava.dataset.who = who; }
    $('#rph-layer .rph-top-name').text(label);
    const typing = busy && cur && busyFor === cur;
    $('#rph-layer .rph-top-sub').text(typing ? t('typing') : (cur ? t('online') : '')).toggleClass('typing', !!typing);
}
function renderPhoneClock() {
    const el = document.querySelector('#rph-layer .rph-clock');
    if (!el) return;
    // Fork: the story's time, not the computer's.
    const clock = sceneClock(undefined, 'phone');
    const d = clock ? new Date(clock.ms) : new Date();
    el.textContent = clockText(d.getHours(), d.getMinutes());
}
// size and on-screen position of the phone; the corner buttons stay clear below it
function placePhone(layer) {
    const k = Math.max(80, Math.min(130, settings.phoneSize)) / 100;
    const mobile = window.innerWidth <= 600;
    if (mobile) { layer.style.width = ''; layer.style.height = ''; layer.style.right = ''; layer.style.top = ''; return; }
    const w = Math.round(330 * k);
    const want = Math.round(660 * k);
    const avail = window.innerHeight - 88;                    // the corner buttons live below this line
    const h = Math.min(want, Math.max(300, avail - 8));
    const top = Math.max(0, Math.min(settings.offsetTop, avail - h));
    layer.style.width = w + 'px';
    layer.style.height = h + 'px';
    layer.style.top = top + 'px';
    layer.style.right = Math.max(0, Math.min(settings.offsetRight, window.innerWidth - w)) + 'px';
}

function currentThread() {
    const cur = currentContact();
    return cur ? threadOf(cur) : [];
}

// contact strip: one avatar per conversation, unread dot, click switches
function renderTabs() {
    const box = document.getElementById('rph-tabs');
    if (!box) return;
    const list = contactList();
    const cur = currentContact();
    if (list.length < 2) { if (box.innerHTML) { box.innerHTML = ''; lastTabSig = ''; } box.style.display = 'none'; return; }
    box.style.display = '';
    const tabSig = list.join('|') + '::' + cur + '::' + list.map(id => unreadOf(id)).join(',') + '::' + list.map(id => isGroup(id) ? '' : avaKey(id)).join(',');
    if (tabSig === lastTabSig) return;   // nothing changed — don't touch the DOM
    lastTabSig = tabSig;
    box.innerHTML = list.map(id => {
        const un = unreadOf(id);
        const label = contactLabel(id);
        const ava = isGroup(id) ? `<span class="rph-ava rph-ava-npc" style="background:#3c5a8a"><i class="fa-solid fa-users"></i></span>` : avatarHtml(id);
        return `<div class="rph-tab ${id === cur ? 'on' : ''}" data-id="${escapeHtml(id)}" title="${escapeHtml(label)}">
            ${ava}${un ? `<span class="rph-badge">${un > 9 ? '9+' : un}</span>` : ''}
        </div>`;
    }).join('');
    box.querySelectorAll('.rph-tab').forEach(el => el.onclick = () => openContact(el.dataset.id));
    // a long contact list scrolls: make sure the open one is in view
    const on = box.querySelector('.rph-tab.on');
    if (on && box.scrollWidth > box.clientWidth) {
        const left = on.offsetLeft - (box.clientWidth / 2) + (on.offsetWidth / 2);
        box.scrollLeft = Math.max(0, left);
    }
}

let cardsKey = null;
/** A card added, renamed or moved to another faction while the phone is open: its thread goes along at the next draw, not at the next chat. */
function followNewCards() {
    const key = [...characters].map(c => c.name).join('\n');
    if (key === cardsKey) return;
    const first = cardsKey === null;
    cardsKey = key;
    if (!first) followContacts();
}
function renderBubbles(force) {
    followNewCards();
    if (force) lastSig = '';
    ensureLayer();
    const layer = document.getElementById('rph-layer');
    const stack = document.getElementById('rph-stack');
    if (!layer || !stack) return;

    const app = appNow();
    const inApp = app !== 'chat';
    const phone = isPhoneSkin();
    const wall = phone && !!settings.wallKey;
    const skin = effectiveSkin();
    // the arc has no phone around it: its other screens use the phone's layout as a plain card (rph-frameless)
    const framed = phone || inApp;
    const skinCls = 'rph-skin-' + (skin || 'arc') + (framed ? ' rph-phone' : '') + (framed && !phone ? ' rph-frameless' : '') + (inApp ? ` rph-inapp rph-at-${app}` : '') + (settings.poweredOff ? ' rph-off' : '') + (!phone && settings.lite ? ' rph-lite' : '') + (wall ? ' has-wall' : '');
    if (layer.className.replace(/\s*dragging/, '') !== skinCls) layer.className = skinCls + (layer.classList.contains('dragging') ? ' dragging' : '');
    if (wall) applyWallpaper(layer);
    applyContactAccent(layer, !inApp);
    if (document.body.dataset.rphSkin !== skin) document.body.dataset.rphSkin = skin || 'arc';   // roster/diary follow the skin
    const out = settings.enabled && !phoneTucked();
    layer.style.display = out ? '' : 'none';
    // on a small screen the phone fills it: the corner buttons would lie over its lists and switches
    document.body.toggleAttribute('data-rph-cover', out && framed);
    if (framed) { if (!layer.classList.contains('dragging')) placePhone(layer); }
    else {
        layer.style.width = ''; layer.style.height = '';
        layer.style.right = settings.offsetRight + 'px';
        layer.style.top = settings.offsetTop + 'px';
        layer.style.setProperty('--rph-top', settings.offsetTop + 'px');   // for the question box (style.css)
    }
    if (!phoneOn()) { notices.clear(); return; }   // off: the dark screen lies over everything (rph-off)
    setTimeout(notices.check, 0);   // once the screen is drawn: what is on it now needs no notification
    if (inApp) {
        // the conversation waits as it is, half-written edits and all; coming back draws it anew
        lastSig = '';
        renderPhoneClock();
        renderRoster({ passive: true });
        renderPhoneTop('', app);
        return;
    }
    shownScreen = '';

    renderTabs();
    const th = currentThread();
    const vis = Math.max(2, settings.visibleCount);
    /* LAZY LOADING (2.0.0). A phone shows the last 30 messages; scrolling to the top loads
       30 more. Back at the bottom, the extra ones are let go again, so a long thread never
       keeps 100+ bubbles in the page. */
    if (phone && phoneWindow > PHONE_PAGE && !loadingEarlier && stack.childElementCount
        && stack.scrollHeight - stack.scrollTop - stack.clientHeight < 90) phoneWindow = PHONE_PAGE;
    const end = phone ? th.length : Math.max(0, th.length - scrollOffset);
    const start = phone ? Math.max(0, end - phoneWindow) : Math.max(0, end - vis);
    const slice = th.slice(start, end);

    const cur = currentContact() || '';
    if (phone) renderPhoneClock();
    renderPhoneTop(cur, app);
    const lastTs = th.length ? th[th.length - 1].ts : 0;
    const sig = [cur, th.length, lastTs, busy, scrollOffset, settings.bubbleWidth, settings.arcDepth,
        settings.visibleCount, settings.fade, settings.offsetRight, settings.offsetTop, settings.language,
        settings.skin, effectiveSkin(), contactAccent(), settings.phoneSize, phoneWindow, genRev, !!imgCfg().enabled, busyFor, editRev, characters.length].join('|');
    if (sig === lastSig) {
        // same content: only the "5 min ago" labels age — update them in place
        const labels = stack.querySelectorAll('.rph-time');
        slice.forEach((m, i) => { if (labels[i]) labels[i].textContent = agoLabel(m.ts, m.sc, m.scChat); });
        hydrateImages(stack);
        return;
    }
    if (stack.dataset.who === cur && !loadingEarlier && waitsForPress(stack, () => renderBubbles())) return;
    lastSig = sig;

    // phone skins: stay pinned to the newest message unless the reader scrolled up
    const lastMsg = th.length ? th[th.length - 1] : null;
    const sentNow = !!lastMsg && lastMsg.who === 'user' && stack.dataset.last !== String(lastMsg.ts);   // you just wrote
    const pinBottom = !phone ? false
        : (stack.dataset.who !== cur || force || sentNow || atEnd || stack.scrollHeight - stack.scrollTop - stack.clientHeight < 90);
    stack.dataset.who = cur;
    stack.dataset.last = lastMsg ? String(lastMsg.ts) : '';
    // a group thread, or one card with several people in it: bubbles show who is speaking
    const castNow = cur ? castOfContact(cur) : [];
    const grp = isGroup(cur) || castNow.length > 0;
    // the dots used to appear in whatever thread was open, even when SOMEONE ELSE was
    // writing (an initiative in the background) — now it says who
    const typingWho = busy && busyFor && busyFor !== cur ? `<div class="rph-typing-who">${escapeHtml(t('typing_who', { name: contactLabel(busyFor) }))}</div>` : '';
    const fade = Math.max(0, Math.min(90, settings.fade)) / 100;
    /* OPTIMIZATION (2.0.0). The whole column used to be rebuilt with innerHTML on every
       change — every wheel tick in the arc, every new message — re-parsing every bubble
       and re-decoding every photo. Bubbles are now kept by key: one whose content did not
       change is moved, not rebuilt; only its position style (the arc) is updated. */
    const imgOn = !!imgCfg().enabled;
    const nextNodes = new Map();
    const nodes = slice.map((m, i) => {
        const total = slice.length;
        // subtle semicircle: bulge strongest in the middle of the column
        const norm = total > 1 ? i / (total - 1) : 0.5;
        const bulge = Math.sin(norm * Math.PI) * settings.arcDepth;
        // older = higher up = dimmer, but never unreadable
        const age = total > 1 ? 1 - (i / (total - 1)) : 0;
        const opacity = (1 - age * fade).toFixed(2);
        const mine = m.who === 'user';
        const ns = !mine ? nestedSender(m.text, castNow) : null;     // "Sam Lee: …" saved under the card's name
        const shownName = ns ? ns.name : m.name;
        const kind = classify(ns ? ns.rest : m.text);

        let inner;
        if (m.img || m.imgKey) {
            // a real photo the player attached — the thumbnail itself is the bubble
            inner = `<div class="rph-imgwrap">${m.imgKey ? imgTag(m.imgKey) : `<img class="rph-img" src="${safeImg(m.img)}" draggable="false">`}</div>` +
                (kind.caption ? `<div class="rph-caption">${escapeHtml(kind.caption)}</div>` : '');
        } else if (m.file || kind.type === 'file') {
            const label = m.file ? m.file.name : (kind.caption || 'file');
            const size = m.file ? fmtSize(m.file.size) : '';
            inner = `<div class="rph-filebox"><i class="fa-solid fa-file-lines"></i><span class="rph-filename">${escapeHtml(label)}</span>${size ? `<span class="rph-filesize">${escapeHtml(size)}</span>` : ''}</div>` +
                (!m.file && kind.text ? `<div class="rph-text">${escapeHtml(stripNamePrefix(kind.text, mine ? null : shownName))}</div>` : '');
        } else if (kind.type === 'image') {
            const words = (kind.caption ? `<div class="rph-caption">${escapeHtml(kind.caption)}</div>` : '') +
                (kind.text ? `<div class="rph-text">${escapeHtml(stripNamePrefix(kind.text, mine ? null : shownName))}</div>` : '');
            if (m.gen) {
                // a drawn photo can be drawn again; while it redraws, the old one stays under a veil
                const st = !mine && (imgOn || m.life) ? genState.get(photoId(cur, m)) : null;
                const redoing = st === 'queued' || st === 'busy';
                inner = `<div class="rph-imgwrap gen${redoing ? ' redoing' : ''}" data-ts="${escapeHtml(m.ts)}">${imgTag(m.gen, true)}` +
                    (redoing ? `<span class="rph-redo-veil"><i class="fa-solid fa-spinner fa-spin"></i>${m.life ? '' : `<i class="fa-solid fa-xmark rph-photo-stop" title="${escapeHtml(t('img_cancel'))}"></i>`}</span>`
                        : ((imgOn || m.life) && !mine && !m.gal ? `<i class="fa-solid fa-rotate rph-photo-redo" title="${escapeHtml(t('img_redo'))}"></i>` : '')) +
                    `</div>` + words;
            }
            else inner = photoPlaceholder(cur, m, mine, imgOn) + words;
        } else if (kind.type === 'voice') {
            const vm = voiceMeta(kind.caption + kind.text);
            inner = `<div class="rph-voice" data-ts="${escapeHtml(m.ts)}"><i class="fa-solid fa-play rph-play"></i>` +
                `<span class="rph-wave">${vm.bars.map(b => `<i style="height:${b}%"></i>`).join('')}</span>` +
                `<span class="rph-dur">${vm.dur}</span></div>` +
                // the spoken words go in quotes under the player; the tag itself is the tone
                (kind.text ? `<div class="rph-spoken">«${escapeHtml(stripNamePrefix(kind.text, mine ? null : shownName))}»</div>` : '') +
                (kind.caption ? `<div class="rph-caption">${escapeHtml(kind.caption)}</div>` : '');
        } else if (kind.type === 'system') {
            inner = `<div class="rph-sys">${escapeHtml(kind.text)}</div>`;
        } else if (kind.type === 'note') {
            // a remark on its own is a status line; with words after it, it heads the bubble
            const said = String(kind.caption).toLowerCase();
            // the arc already shows the name above the line; a phone hides it, so it goes in front
            const named = mine || !phone || [shownName].concat(aliasesOf(shownName)).some(n => n && said.includes(String(n).toLowerCase()));
            inner = kind.text
                ? `<div class="rph-note-in">${escapeHtml(kind.caption)}</div><div class="rph-text">${escapeHtml(stripNamePrefix(kind.text, mine ? null : shownName))}</div>`
                : `<div class="rph-sys rph-note">${named ? '' : `<b>${escapeHtml(shownName)}</b> · `}${escapeHtml(kind.caption)}</div>`;
        } else {
            inner = `<div class="rph-text">${escapeHtml(stripNamePrefix(kind.text, mine ? null : shownName))}</div>`;
        }

        // fork: a text that invites carries its card (phone-invites-core.js)
        if (!mine && m.invite) inner += inviteHtml(m);
        // a status line: a system event, or a remark in brackets with nothing after it
        const status = kind.type === 'system' || (kind.type === 'note' && !kind.text);
        // (2.0.1) every message can be edited or deleted — the same small icons as ↻
        const acts = `<span class="rph-acts"><i class="fa-solid fa-pen rph-edit-btn" data-ts="${escapeHtml(m.ts)}" title="${escapeHtml(t('msg_edit'))}"></i><i class="fa-solid fa-trash-can rph-del-btn" data-ts="${escapeHtml(m.ts)}" title="${escapeHtml(t('msg_del'))}"></i></span>`;
        const body = `
            ${mine || status ? '' : avatarHtml(shownName)}
            <div class="rph-body">
                <div class="rph-head">
                    <span class="rph-name">${escapeHtml(mine ? (name1 || 'You') : shownAs(shownName))}</span>
                    <span class="rph-time"></span>
                    ${mine ? `<i class="fa-solid fa-rotate rph-regen" data-ts="${escapeHtml(m.ts)}" title="${escapeHtml(t('regen_title'))}"></i>` : ''}
                    ${status ? '' : acts}
                </div>
                ${inner}${status ? acts : ''}
            </div>
        `;
        const key = msgKey(cur, m);
        let el = msgNodes.get(key);
        // animate a bubble only the first time it appears
        const seenKey = `${cur}|${m.ts}`;
        const fresh = !seenKeys.has(seenKey);
        if (fresh) {
            seenKeys.add(seenKey);
            if (seenKeys.size > 600) { const it = seenKeys.values(); for (let k = 0; k < 200; k++) seenKeys.delete(it.next().value); }
        }
        if (!el || el.__body !== body) {
            el = document.createElement('div');
            el.innerHTML = body;
            el.__body = body;
        }
        el.className = `rph-msg ${mine ? 'mine' : ''} ${status ? 'sysmsg' : ''} ${kind.type === 'note' ? 'notemsg' : ''} ${grp ? 'grp' : ''} ${fresh ? '' : 'noanim'}${el.querySelector(':scope > .rph-body > .rph-edit') ? ' editing' : ''}`;
        // the arc's bulge, fade and bubble width belong to the arc; a phone lays out by itself
        if (phone) el.removeAttribute('style');
        else el.setAttribute('style', `opacity:${opacity}; transform:translateX(${-bulge.toFixed(1)}px); max-width:${settings.bubbleWidth}px;`);
        const tl = el.querySelector('.rph-time');
        if (tl) tl.textContent = agoLabel(m.ts, m.sc, m.scChat);
        nextNodes.set(key, el);
        return el;
    });
    msgNodes = nextNodes;
    const extra = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };
    const all = [];
    if (phone && start > 0) all.push(extra(`<div class="rph-more"><span>${escapeHtml(t('earlier'))}</span></div>`));
    // fork (Contacts): somebody not saved shows as a number; the bar saves or mutes them
    if (cur && isPerson(cur) && !isSaved(cur) && characters.some(c => c.name === baseName(cur))) {
        all.push(extra(`<div class="rph-unknown-bar"><span>Not in your contacts</span><button type="button" class="rph-unk-save">Save</button><button type="button" class="rph-unk-mute">${isMuted(cur) ? 'Unmute' : 'Mute'}</button></div>`));
    }
    all.push(...nodes);
    if (busy) all.push(extra(`<div class="rph-msg typing"><div class="rph-body">${typingWho}<div class="rph-text">•••</div></div><i class="fa-solid fa-xmark rph-cancel" title="${escapeHtml(t('cancel_title'))}"></i></div>`));
    // Putting the bubbles back takes the focus out of a message being edited (a text arriving
    // mid-sentence moved the caret away, and the next keys went to the page): it is put back.
    const editing = document.activeElement?.matches?.('.rph-edit-in') && stack.contains(document.activeElement) ? document.activeElement : null;
    const caret = editing ? [editing.selectionStart, editing.selectionEnd, editing.scrollTop] : null;
    stack.replaceChildren(...all);
    if (editing?.isConnected && document.activeElement !== editing) {
        editing.focus({ preventScroll: true });
        try { editing.setSelectionRange(caret[0], caret[1]); editing.scrollTop = caret[2]; } catch { /* not a text box any more */ }
    }

    hydrateImages(stack);
    followEnd(stack, phone && pinBottom);
}

/* The newest message stays in view while the bubbles still grow: a picture that loads, a skin's lettering that arrives after
   the words were laid out (goth and lace opened in the middle of the thread). Scrolling up lets go of it. */
let endWatch = null;
let atEnd = false;
let endTop = 0;
function toEnd(stack) { stack.scrollTop = stack.scrollHeight; endTop = stack.scrollTop; }
function followEnd(stack, on) {
    atEnd = on;
    endWatch?.disconnect();
    if (!on) return;
    toEnd(stack);
    if (typeof ResizeObserver === 'undefined') return;
    endWatch ||= new ResizeObserver(() => { const el = document.getElementById('rph-stack'); if (el && atEnd) toEnd(el); });
    endWatch.observe(stack);
    for (const el of stack.children) endWatch.observe(el);
}

/* Pictures from the browser's storage arrive a moment later.
   BUG FIX (2.0.0): when the storage was not ready yet (right after Tavern starts), a photo
   stayed blank until something forced a full redraw — opening the contact again. A blank
   one is now asked for again on every redraw and on a short timer. */
let hydrateRetry = 0;
function hydrateImages(stack) {
    let missing = 0;
    stack.querySelectorAll('img[data-key]:not([src])').forEach(im => {
        if (im._loading) return;
        im._loading = true;
        imageUrl(im.dataset.key).then(u => {
            im._loading = false;
            if (!im.isConnected) return;
            if (!u) { scheduleHydrate(); return; }
            im.src = u;
        }, () => { im._loading = false; scheduleHydrate(); });
        missing++;
    });
    if (!missing) hydrateRetry = 0;
}
function scheduleHydrate() {
    if (hydrateRetry >= 8) return;                       // a picture that is really gone stays gone
    hydrateRetry++;
    setTimeout(() => { const st = document.getElementById('rph-stack'); if (st) hydrateImages(st); }, 1200);
}

// a picture by storage key (loaded lazily), or an inline one from older data
function imgTag(ref, allowLink) {
    if (typeof ref === 'string' && ref.startsWith(IMG_PREFIX)) {
        const u = imgUrlCache.get(ref) || '';
        return `<img class="rph-img" data-key="${escapeHtml(ref)}"${u ? ` src="${escapeHtml(u)}"` : ''} alt="" draggable="false" decoding="async">`;
    }
    // fork: a WorldKit gallery picture is a file in SillyTavern's own images folder
    const src = isShownImagePath(ref) ? escapeHtml(ref)
        : allowLink && /^https:\/\/[^\s"'<>]+$/i.test(String(ref || '')) ? escapeHtml(ref) : safeImg(ref);
    return `<img class="rph-img" src="${src}" draggable="false" decoding="async">`;
}
// a photo the character only described: an icon — and, with generation on, a way to develop it
function photoPlaceholder(cur, m, mine, imgOn) {
    if (!(imgOn || m.life) || mine) return `<div class="rph-photo"><i class="fa-regular fa-image"></i></div>`;
    const st = genState.get(photoId(cur, m));
    if (st === 'queued' || st === 'busy') {
        return `<div class="rph-photo busy" data-ts="${escapeHtml(m.ts)}"><i class="fa-solid fa-spinner fa-spin"></i><span class="rph-develop">${escapeHtml(t('img_drawing'))}</span>` +
            `${m.life ? '' : `<i class="fa-solid fa-xmark rph-photo-stop" title="${escapeHtml(t('img_cancel'))}"></i>`}</div>`;
    }
    if (st && st.err) {
        return `<div class="rph-photo err" data-ts="${escapeHtml(m.ts)}" title="${escapeHtml(st.err)}"><i class="fa-solid fa-rotate-right"></i><span class="rph-develop">${escapeHtml(t('img_retry'))}</span></div>`;
    }
    return `<div class="rph-photo can-gen" data-ts="${escapeHtml(m.ts)}"><i class="fa-regular fa-image"></i><span class="rph-develop"><i class="fa-solid fa-camera"></i> ${escapeHtml(t('img_develop'))}</span></div>`;
}
function msgKey(cur, m) { return cur + '\u0001' + m.ts + '\u0001' + m.who + '\u0001' + m.text + '\u0001' + (m.imgKey || '') + (m.gen ? '\u0001g' + (String(m.gen).startsWith('data:') ? '' : m.gen) : ''); }
function msgByTs(cur, ts, type) {
    return threadOf(cur).find(x => x.ts === ts && (!type || classify(x.text).type === type)) || null;
}
// 30 older messages above, with the same message kept under the reader's eye
let loadingEarlier = false;
function loadEarlier(stack) {
    if (loadingEarlier || !isPhoneSkin()) return;
    const th = currentThread();
    if (phoneWindow >= th.length) return;
    loadingEarlier = true;
    try {
        const before = stack.scrollHeight - stack.scrollTop;
        phoneWindow = Math.min(th.length, phoneWindow + PHONE_PAGE);
        renderBubbles();
        stack.scrollTop = stack.scrollHeight - before;
        atEnd = false;
    } finally { loadingEarlier = false; }
}
let earlierRaf = 0;
function onStackScroll() {
    const now = document.getElementById('rph-stack');
    if (now) {
        if (now.scrollTop < endTop - 2) atEnd = false;   // the reader went up
        if (now.scrollHeight - now.scrollTop - now.clientHeight < 4) atEnd = isPhoneSkin();
        endTop = now.scrollTop;
    }
    if (earlierRaf || !isPhoneSkin()) return;
    earlierRaf = requestAnimationFrame(() => {
        earlierRaf = 0;
        const stack = document.getElementById('rph-stack');
        if (stack && stack.scrollTop < 60 && stack.querySelector('.rph-more')) loadEarlier(stack);
    });
}

/* ============================================================
   EDIT / DELETE A MESSAGE (2.0.1)
   ✎ opens the message's own text (tags included: "[фото: …]") right in the bubble —
   Enter saves, Shift+Enter is a new line, Esc cancels. 🗑 asks once more, then removes the
   message and the pictures that belong to it. The model, the diary and the story see the
   thread as it now is.
   ============================================================ */
let editRev = 0;
function msgAt(cur, ts) { const th = threadOf(cur); const i = th.findIndex(x => x.ts === ts); return i < 0 ? null : { th, i, m: th[i] }; }
function startEdit(cur, el, ts) {
    const f = msgAt(cur, ts);
    if (!f || !el) return;
    const body = el.querySelector(':scope > .rph-body');
    if (!body || body.querySelector('.rph-edit')) return;
    const box = document.createElement('div');
    box.className = 'rph-edit';
    box.innerHTML = `<textarea class="rph-edit-in" rows="1" maxlength="${f.m.who === 'user' ? 800 : 1500}"></textarea>
        <span class="rph-edit-bar"><i class="fa-solid fa-xmark rph-edit-no" title="${escapeHtml(t('msg_cancel'))}"></i><i class="fa-solid fa-check rph-edit-ok" title="${escapeHtml(t('msg_save'))}"></i></span>`;
    body.appendChild(box);
    el.classList.add('editing');
    const ta = box.querySelector('textarea');
    ta.value = f.m.text;
    const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight + 2) + 'px'; };
    const close = () => { box.remove(); el.classList.remove('editing'); };
    const save = () => {
        const g = msgAt(cur, ts);
        const v = ta.value.replace(/\r/g, '').trim().slice(0, g && g.m.who === 'user' ? 800 : 1500);
        if (!g || !v || v === g.m.text) { close(); return; }
        g.m.text = v;
        saveSettings();
        phoneChanged(cur);   // the remembered texts follow the edit
        editRev++;
        close();
        renderBubbles();
    };
    ta.addEventListener('input', fit);
    ta.addEventListener('keydown', ev => {
        ev.stopPropagation();                   // Tavern's own hotkeys stay out of it
        if (ev.key === 'Escape') { ev.preventDefault(); close(); }
        else if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); save(); }
    });
    box.querySelector('.rph-edit-ok').addEventListener('click', ev => { ev.stopPropagation(); save(); });
    box.querySelector('.rph-edit-no').addEventListener('click', ev => { ev.stopPropagation(); close(); });
    fit();
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
}
function askDelete(cur, btn, ts) {
    if (!btn.classList.contains('sure')) {
        btn.classList.add('sure');
        btn.title = t('msg_del_sure');
        clearTimeout(btn._sure);
        btn._sure = setTimeout(() => { btn.classList.remove('sure'); btn.title = t('msg_del'); }, 3000);
        return;
    }
    clearTimeout(btn._sure);
    const f = msgAt(cur, ts);
    if (!f) return;
    forgetMessages(f.th.splice(f.i, 1));        // a photo goes with its message
    saveSettings();
    phoneChanged(cur);
    editRev++;
    renderBubbles();
}

// one click handler for the whole column — bubbles are reused, so no per-render binding
function onStackClick(e) {
    const tgt = e.target;
    const cur = currentContact();
    const stack = document.getElementById('rph-stack');
    const cx = tgt.closest('.rph-cancel');
    if (cx) { e.stopPropagation(); cancelRequest(); return; }
    const rg = tgt.closest('.rph-regen');
    if (rg) { e.stopPropagation(); regenerateAfter(Number(rg.dataset.ts)); return; }
    const ed = tgt.closest('.rph-edit-btn');
    if (ed && cur) { e.stopPropagation(); startEdit(cur, ed.closest('.rph-msg'), Number(ed.dataset.ts)); return; }
    const dl = tgt.closest('.rph-del-btn');
    if (dl && cur) { e.stopPropagation(); askDelete(cur, dl, Number(dl.dataset.ts)); return; }
    if (tgt.closest('.rph-edit')) return;      // typing in the editor is not a click on the bubble
    const unk = tgt.closest('.rph-unk-save, .rph-unk-mute');
    if (unk && cur) { e.stopPropagation(); if (unk.classList.contains('rph-unk-save')) setSaved(cur, true); else setMuted(cur, !isMuted(cur)); renderBubbles(true); renderRoster(); return; }
    const iv = tgt.closest('.rph-inv-yes, .rph-inv-no');
    if (iv && cur) { e.stopPropagation(); answerInvite(cur, Number(iv.dataset.ts), iv.classList.contains('rph-inv-yes')); return; }
    const pin = tgt.closest('.rph-pin');
    if (pin && cur) { e.stopPropagation(); void showInvitePin(cur, Number(pin.dataset.ts)); return; }
    const stop = tgt.closest('.rph-photo-stop');
    if (stop) { e.stopPropagation(); cancelPhotos(); return; }
    const redo = tgt.closest('.rph-photo-redo');
    if (redo && cur) {
        e.stopPropagation();
        const w = redo.closest('.rph-imgwrap');
        const m = msgByTs(cur, Number(w.dataset.ts), 'image');
        if (m) { genState.delete(photoId(cur, m)); queuePhoto(cur, m, true, true); }
        return;
    }
    const ph = tgt.closest('.rph-photo.can-gen, .rph-photo.err');
    if (ph && cur) {
        const m = msgByTs(cur, Number(ph.dataset.ts), 'image');
        if (m) { genState.delete(photoId(cur, m)); queuePhoto(cur, m, true); }
        return;
    }
    const more = tgt.closest('.rph-more');
    if (more && stack) { loadEarlier(stack); return; }
    const vo = tgt.closest('.rph-voice');
    if (vo) {
        vo.classList.toggle('playing');
        clearTimeout(vo._stop);
        if (!vo.classList.contains('playing') || !settings.tts || !cur) return;
        const m = msgByTs(cur, Number(vo.dataset.ts), 'voice');
        const ns = m ? nestedSender(m.text, castOfContact(cur)) : null;   // the same speaker the bubble shows
        const voiceKind = m ? classify(m.text) : null;
        const words = voiceKind ? voiceWords(voiceKind, ns ? ns.name : m.name) : '';
        if (!words) {
            vo.classList.remove('playing');
            toastr.info('This voice note has no words to read aloud, only a sound.', PRODUCT_NAME);
            return;
        }
        speakVoice(ns ? ns.name : m.name, words, cur, toneForCaption(voiceKind?.caption)).then(ok => {
            // the wave plays about as long as the words take to say; nothing said → it stops at once
            // (a bubble is reused between redraws, so a stuck "playing" made the next press a stop)
            if (ok) vo._stop = setTimeout(() => vo.classList.remove('playing'), Math.min(60000, 1500 + words.length * 70));
            else vo.classList.remove('playing');
        });
    }
}

/* ============================================================
   ROSTER + BUTTON
   ============================================================ */
function openPhone() { followContacts(); settings.enabled = true; settings.poweredOff = false; $('#rph-power-set').prop('checked', true); settings.phoneMin = false; saveSettings(); renderBubbles(); renderButton(); }

function renderButton() {
    const container = $(ensureButtonRow());
    let btn = $('#rph-btn');
    if (btn.length === 0) {
        btn = $(`<div class="rpg-floating-btn" id="rph-btn" title="${escapeHtml(t('hdr'))}" style="position:static; margin:0;"><i class="fa-solid fa-mobile-screen-button"></i></div>`);
        container.prepend(btn);
        // the button brings the phone out, always on its home screen, and puts it away again
        btn.on('click', () => {
            if (!phoneTucked()) { tuckPhone(); return; }
            settings.phoneMin = false;
            goApp('home');
            renderButton();
        });
    }
    btn.toggle(!!settings.enabled);
    // unread counter on the corner button while the phone is tucked away
    const unread = phoneOn() && phoneTucked() ? contactList().reduce((a, id) => a + unreadOf(id), 0) : 0;
    let badge = btn.find('.rph-btn-badge');
    if (unread) {
        if (!badge.length) badge = $('<span class="rph-btn-badge"></span>').appendTo(btn);
        badge.text(unread > 9 ? '9+' : unread);
    } else badge.remove();
    btn.toggleClass('tucked', phoneTucked()).toggleClass('off', !!settings.poweredOff);
    btn.attr('title', settings.poweredOff ? t('power_is_off') : phoneTucked() ? t('phone_back') : t('minimize'));
}

// the small editor under a card in «Кто на связи»
function renderLookEditor(row, card, who) {
    if (!row) return;
    const people = [card].concat(castList(card));
    if (!people.includes(who)) who = card;
    row.dataset.who = who;
    const L = lookCfg(who);
    const hasCard = !!cardChar(who)?.avatar;
    row.innerHTML = `
        ${people.length > 1 ? `<select class="text_pole rph-look-who">${people.map(p => `<option value="${escapeHtml(p)}"${p === who ? ' selected' : ''}>${escapeHtml(p)}</option>`).join('')}</select>` : ''}
        <div class="rph-look-ref">
            <span class="rph-look-thumb"><i class="fa-solid fa-user"></i></span>
            <div class="rph-look-side">
                <small class="rph-look-src"></small>
                <div class="rph-look-btns">
                    <span class="menu_button rph-look-up">${escapeHtml(t('look_upload'))}</span>
                    ${L.refKey ? `<span class="menu_button rph-look-clear">${escapeHtml(t('look_clear'))}</span>` : ''}
                </div>
                <input type="file" class="rph-look-file" accept="image/*" style="display:none">
            </div>
        </div>
        ${hasCard ? `<label class="checkbox_label rph-look-avalabel"><input type="checkbox" class="rph-look-ava"${L.useAvatar !== false ? ' checked' : ''}><span>${escapeHtml(t('look_ava'))}</span></label>` : ''}
        <textarea class="text_pole rph-look-desc" rows="3" maxlength="600" placeholder="${escapeHtml(t('look_ph'))}">${escapeHtml(L.desc || '')}</textarea>
        <span class="menu_button rph-look-scan">${escapeHtml(t('look_scan'))}</span>`;
    // the picture that will actually be used, and where it came from
    referenceInfo(who).then(({ ref, src }) => {
        if (row.dataset.who !== who || !row.isConnected) return;
        const th = row.querySelector('.rph-look-thumb');
        if (ref && th) th.innerHTML = `<img src="${escapeHtml(ref)}" alt="">`;
        const s = row.querySelector('.rph-look-src');
        if (s) s.textContent = t('look_src_' + src);
    });
}

/* THE CONTACT EDITOR (fork). Everything here is written to the character's Worldkit record,
   so the character page and the phone are two views of the same thing. */
function renderContactEditor(row, name) {
    const rec = recordOf(name);
    if (!row) return;
    if (!rec) { row.innerHTML = '<div class="rph-hint">This contact has no Worldkit character.</div>'; return; }
    row.innerHTML = `
        <small class="rph-ed-note">${rec.lorebook?.world ? `Their lorebook entry ("${escapeHtml(rec.lorebook.world)}") is their profile.` : 'No lorebook entry yet. Link one on their Worldkit character page, in the Lorebook section.'}</small>
        <label>Image prompt (photos and /sd)</label>
        <textarea class="text_pole rph-ed-img" rows="3" placeholder="1girl, silver hair, green eyes...">${escapeHtml(rec.imagePrompt || '')}</textarea>
        <textarea class="text_pole rph-ed-neg" rows="2" placeholder="Negative prompt (optional)">${escapeHtml(rec.imageNegative || '')}</textarea>`;
    const $row = $(row);
    const refresh = () => { lastSig = ''; renderBubbles(); };
    $row.find('.rph-ed-img').on('change', function () { rec.imagePrompt = String(this.value); saveChars(); refresh(); });
    $row.find('.rph-ed-neg').on('change', function () { rec.imageNegative = String(this.value); saveChars(); });
}

function chatManagerHtml(name) {
    const rows = chatsOf(name).map((id, i) => {
        const main = !chatInfo(id);
        const label = labelOf(id) || (main ? 'First chat' : `Chat ${chatInfo(id).n}`);
        const unread = unreadOf(id);
        const on = currentContact() === id;
        return `<div class="rph-chatrow ${on ? 'on' : ''}" data-id="${escapeHtml(id)}">
            <span class="rph-chat-name rph-open-chat" data-id="${escapeHtml(id)}" title="Open">${escapeHtml(label)}${unread ? ' <b class="rph-unread">•</b>' : ''}</span>
            <i class="fa-solid fa-pen rph-chat-rename" data-id="${escapeHtml(id)}" title="Label this chat"></i>
            ${main ? '' : `<i class="fa-solid fa-right-left rph-chat-swap" data-id="${escapeHtml(id)}" title="Swap with the first chat"></i>
            <i class="fa-solid fa-trash rph-chat-del" data-id="${escapeHtml(id)}" title="Delete this chat"></i>`}
        </div>`;
    }).join('');
    return `<div class="rph-chatmgr" data-name="${escapeHtml(name)}">${rows}
        <div class="rph-chatrow rph-chat-new" data-name="${escapeHtml(name)}"><i class="fa-solid fa-plus"></i> New chat with ${escapeHtml(name)}</div></div>`;
}

/* YOUR OWN GROUP CHATS (fork) -------------------------------------------------------------
   Groups you make from any characters. The thread id is `#group:<name>`; messages go through the
   phone's normal group path, so everyone in it can answer in the same conversation. */
let openGroupEdits = new Set();   // groups whose people list is open in the roster

/** Everyone who can be put in a group: the characters, never the player. */
function groupCandidates() {
    return characters.map(c => c?.name).filter(n => n && !isUserName(n));
}

function ownGroupsHtml() {
    const ids = Object.keys(settings.groups || {});
    let html = `<div class="rph-roster-title"><i class="fa-solid fa-users"></i> Group chats</div>`;
    if (!ids.length) html += `<div class="rph-hint">Make a group, add people to it, and text them all at once.</div>`;
    for (const id of ids) {
        const members = membersOf(settings.groups, id, groupCandidates()) || [];
        const open = openGroupEdits.has(id);
        const pick = addable(settings.groups, id, groupCandidates());
        html += `<div class="rph-row group">
            <span class="rph-ava rph-ava-npc" style="background:#3c5a8a"><i class="fa-solid fa-users"></i></span>
            <span class="rph-row-name rph-open" data-open="${escapeHtml(id)}" title="${escapeHtml(t('open_chat'))}">${escapeHtml(groupLabel(id))} (${members.length})${settings.active[id] && unreadOf(id) ? ` <b class="rph-unread">•</b>` : ''}</span>
            <i class="fa-solid fa-user-plus rph-grp-edit" data-gid="${escapeHtml(id)}" title="Add or remove people"></i>
            <i class="fa-solid fa-trash rph-grp-del" data-gid="${escapeHtml(id)}" title="Delete this group and its messages"></i>
            <div class="rph-toggle ${settings.active[id] ? 'on' : ''}" data-name="${escapeHtml(id)}"><div class="rph-knob"></div></div>
        </div>
        <div class="rph-grp-editrow" data-gid="${escapeHtml(id)}" style="display:${open ? 'block' : 'none'}">
            <div class="rph-grp-chips">${members.length ? members.map(n => `<span class="rph-grp-chip">${escapeHtml(n)} <i class="fa-solid fa-xmark rph-grp-remove" data-gid="${escapeHtml(id)}" data-who="${escapeHtml(n)}" title="Take them out"></i></span>`).join('') : '<span class="rph-hint">Nobody yet.</span>'}</div>
            ${members.length < MAX_GROUP_MEMBERS && pick.length ? `<div class="rph-grp-addrow">
                <select class="text_pole rph-grp-pick" data-gid="${escapeHtml(id)}">${pick.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('')}</select>
                <button class="menu_button rph-grp-add" data-gid="${escapeHtml(id)}">Add person</button>
            </div>` : (members.length >= MAX_GROUP_MEMBERS ? `<div class="rph-hint">A group holds ${MAX_GROUP_MEMBERS} people at most.</div>` : '')}
        </div>`;
    }
    html += `<button type="button" class="menu_button rph-newgroup rph-grp-new"><i class="fa-solid fa-users"></i> New group</button>`;
    return html;
}

/** Wires the group controls inside the roster body (delegated, like the rest of the roster). */
function bindOwnGroups(body) {
    body.on('click.rph', '.rph-newgroup', () => startNewGroup([], 'contacts'));
    body.on('click.rph', '.rph-grp-edit', function (e) {
        e.stopPropagation();
        const id = String($(this).attr('data-gid'));
        if (openGroupEdits.has(id)) openGroupEdits.delete(id); else openGroupEdits.add(id);
        renderRoster();
    });
    body.on('click.rph', '.rph-grp-add', function () {
        const id = String($(this).attr('data-gid'));
        const who = body.find('.rph-grp-pick').filter((_, el) => el.dataset.gid === id).val();
        const out = addMember(settings.groups, id, who, groupCandidates());
        if (!out.ok) { toastr.info(out.reason); return; }
        saveSettings(); lastSig = ''; renderRoster(); renderBubbles(true);
    });
    body.on('click.rph', '.rph-grp-remove', function (e) {
        e.stopPropagation();
        const out = removeMember(settings.groups, String($(this).attr('data-gid')), String($(this).attr('data-who')));
        if (!out.ok) { toastr.info(out.reason); return; }
        saveSettings(); lastSig = ''; renderRoster(); renderBubbles(true);
    });
    body.on('click.rph', '.rph-grp-del', async function (e) {
        e.stopPropagation();
        const id = String($(this).attr('data-gid'));
        const ok = await Popup.show.confirm('Delete group chat', `"${groupLabel(id)}" and every message in it will be deleted. This cannot be undone.`);
        if (!ok) return;
        cancelRequestFor(id);
        forgetMessages(settings.threads[id]);
        for (const k of ['threads', 'state', 'unread', 'diaries', 'active', 'groups']) delete settings[k][id];
        phoneChanged(id);
        openGroupEdits.delete(id);
        if (settings.current === id) settings.current = '';
        saveSettings(); lastSig = ''; renderRoster(); renderBubbles(true);
    });
}

/* The roster's search text (fork). Kept across redraws, so switching somebody on does not clear it. */
let rosterFilter = '';
/**
 * One contact's profile, in place of the list (fork, Contacts): favourite, message, call, mute, groups, the pictures they
 * sent, and saving them. A call is a voice message they answer out loud, so it needs the phone's text to speech.
 */
function renderProfile(body, n, passive = false) {
    const away = awayFromScene();
    const seed = onlineSeedNow();
    const muted = isMuted(n); const saved = isSaved(n); const fav = isFav(n);
    const status = statusLine({ muted, inScene: !away(n), online: away(n) && onlineNow(n, seed), seen: seenHoursAgo(n, seed), saved });
    const groups = Object.keys(settings.groups || {});
    const inGroups = groups.filter(id => (settings.groups[id]?.members || []).some(m => m.toLowerCase() === n.toLowerCase()));
    const canJoin = groups.filter(id => !inGroups.includes(id));
    const pics = (Array.isArray(settings.threads[n]) ? settings.threads[n] : []).filter(m => m && m.who === 'char' && (m.gen || m.imgKey)).slice(-9).reverse();
    const tts = !!settings.tts;
    const html = `<div class="rph-prof">
        <div class="rph-prof-top">
            <span class="rph-prof-ava">${avatarHtml(n, { real: true })}</span>
            <b class="rph-prof-name">${escapeHtml(n)}</b>
            <small>${escapeHtml([factionOf(n), status].filter(Boolean).join(' · '))}</small>
            <button type="button" class="menu_button rph-prof-fav${fav ? ' on' : ''}" aria-pressed="${fav}"><i class="fa-${fav ? 'solid' : 'regular'} fa-star"></i> ${fav ? 'Favourite' : 'Add to favourites'}</button>
        </div>
        <div class="rph-prof-acts">
            <button type="button" class="menu_button rph-prof-msg"><i class="fa-solid fa-comment"></i> Message</button>
            <button type="button" class="menu_button rph-prof-call"${tts ? '' : ' disabled aria-describedby="rph-prof-callwhy"'}><i class="fa-solid fa-phone"></i> Call</button>
            <button type="button" class="menu_button rph-prof-mute" aria-pressed="${muted}"><i class="fa-solid fa-bell${muted ? '' : '-slash'}"></i> ${muted ? 'Unmute' : 'Mute'}</button>
        </div>
        <small class="rph-prof-note" id="rph-prof-callwhy">${tts ? `A call: ${escapeHtml(n)} answers out loud, in their text to speech voice.` : 'Calling needs text to speech: switch on "Speak them in the contact\'s voice" under Voice notes in the phone settings.'}</small>
        <div class="rph-roster-letter">Groups</div>
        <div class="rph-prof-groups">${inGroups.map(id => `<span class="rph-chip">${escapeHtml(groupLabel(id))}</span>`).join('') || '<small>In none of your groups.</small>'}</div>
        ${canJoin.length ? `<select class="text_pole rph-prof-join" aria-label="Add to a group"><option value="">Add to a group…</option>${canJoin.map(id => `<option value="${escapeHtml(id)}">${escapeHtml(groupLabel(id))}</option>`).join('')}</select>` : (groups.length ? '<small>They are in all your groups.</small>' : '')}
        <button type="button" class="menu_button rph-prof-newgroup" data-name="${escapeHtml(n)}"><i class="fa-solid fa-users"></i> New group with them</button>
        <div class="rph-roster-letter">Pictures they sent</div>
        <div class="rph-prof-pics">${pics.map(m => `<span class="rph-prof-pic">${m.imgKey ? imgTag(m.imgKey) : imgTag(m.gen, true)}</span>`).join('') || '<small>No pictures yet.</small>'}</div>
        ${pics.length ? '<button type="button" class="menu_button rph-prof-gallery"><i class="fa-solid fa-images"></i> All their pictures</button>' : ''}
        <button type="button" class="menu_button rph-prof-save">${saved ? 'Remove from contacts' : 'Save as a contact'}</button>
    </div>`;
    if (passive && body[0].__html === html) return;
    putScreen(body, html);
    body.off('.rph');
    hydrateImages(body[0]);
    body.on('click.rph', '.rph-prof-fav', () => { if (isFav(n)) delete settings.fav[n]; else settings.fav[n] = true; saveSettings(); renderRoster(); });
    body.on('click.rph', '.rph-prof-mute', () => { setMuted(n, !isMuted(n)); renderRoster(); renderBubbles(true); });
    body.on('click.rph', '.rph-prof-save', () => { setSaved(n, !isSaved(n)); renderRoster(); renderBubbles(true); });
    body.on('click.rph', '.rph-prof-gallery', () => openGallery(n));
    body.on('click.rph', '.rph-prof-newgroup', function () { startNewGroup([String($(this).attr('data-name') ?? '')], 'contacts'); });
    body.on('change.rph', '.rph-prof-join', function () {
        const id = String(this.value || '');
        if (!id) return;
        const out = addMember(settings.groups, id, n, phonePeople());
        if (!out.ok) toastr.info(out.reason, PRODUCT_NAME);
        saveSettings(); renderRoster();
    });
    const talk = () => { settings.active[n] = true; openContact(n, 'contacts'); };
    body.on('click.rph', '.rph-prof-msg', talk);
    body.on('click.rph', '.rph-prof-call', () => { if (!settings.tts) return; talk(); void askForVoiceMessage(); });
}

/* ============================================================
   HOME SCREEN AND BUZZ (fork, Dec 25 2026)
   The home screen has Messages, Contacts and Buzz (modules/phone/buzz.js), the story's clock, and who has texted. The icons are the ones picked on the design canvas (modules/phone/phone-icons.js).
   ============================================================ */
const lifePhotos = createLifePhotos({ settings: () => settings, save: saveSettings, headers: getRequestHeaders });
const social = {
    settings: () => settings,
    life: lifePhotos,
    // the vectors follow what is written there (src/vectors.js)
    save: () => { saveSettings(); try { eventSource.emit('sillynpc-social-changed'); } catch (e) { /* nobody listening */ } },
    people: phonePeople,
    online: (n) => awayFromScene()(n) && onlineNow(n),
    muted: isMuted, setMuted, mutedNames: () => Object.keys(settings.muted), saved: isSaved, faction: factionOf,
    // Buzz cuts a card at 1500 characters: the likes keep their place at its end.
    card: (n) => { const likes = likesLineFor(n, 'buzz').slice(0, 700); return [cardOf(n).slice(0, 1500 - (likes ? likes.length + 1 : 0)), likes].filter(Boolean).join('\n'); },
    avatar: (n) => avatarHtml(n, { real: true }),
    // what this person knows of the story lately: the main chat lines that involve them, the newest kept
    story: (n) => {
        const s = mainChatContext([n], settings.mainChatMessages);
        return s ? s.replace(/^\[[^\n]*\n/, '').replace(/\n\]$/, '').slice(-4000) : '';
    },
    storyAll: () => (getContext().chat || []).filter(m => !m.is_system).slice(-Math.max(1, settings.mainChatMessages || 8))
        .map(m => `${m.name}: ${String(m.mes || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim()}`).join('\n').slice(-6000),
    knows: async (n, { said = '', several = false } = {}) => {
        try { const b = await voiceBlock('phone', { voices: [n], said, shown: involvedStory([n], settings.mainChatMessages).map(x => x.i), group: false }); return String((several ? b?.small : b?.text) || ''); } catch (e) { return ''; }
    },
    pictures: (n) => {
        const char = galleryCharacterFor(n);
        if (!char) return [];
        return sendablePictures(galleryFor(char), char.id, isNsfwOn, { notWithinDays: 0 }).map(e => ({ file: e.file, text: describeForAI(e, galleryNameOf) }));
    },
    imgTag: (file) => imgTag(file), hydrate: (el) => hydrateImages(el),
    callAI: (system, user, images) => callAIComplete(system, user, images),
    phoneBusy: () => busy,
    player: () => name1 || '', chatId: () => String(getContext().chatId || ''),
    chatLen: () => (getContext().chat || []).filter(m => !m.is_system).length,
    storyMs: () => sceneClock(undefined, 'phone')?.ms ?? null,
    lang: genLang, persona: personaBlock,
    ago: (ts, sc) => agoLabel(ts, sc, ''),
    message: (n) => openContact(n, 'buzz'),
    // the phone is out and on Buzz: what is drawn is being looked at
    on: () => phoneOn(),
    looking: () => phoneOn() && !phoneTucked() && appNow() === 'buzz',
    changed: () => renderPhoneTop('', appNow()),
    news: () => { if (appNow() === 'home') renderRoster({ passive: true }); },
    // whether there is an AI to write with: the phone's own connection, or SillyTavern's
    aiReady: () => !!settings.profileId || getContext().onlineStatus !== 'no_connection',
    esc: escapeHtml,
    toast: (kind, text) => (toastr[kind] || toastr.info)(text, PRODUCT_NAME),
    // the player's own picture: their WorldKit portrait, or the avatar of their SillyTavern persona, as Minds shows them
    myPortrait: () => {
        try { const own = getPlayerImageUrl(); if (own) return own; const file = resolvePersonaAvatarAndName().avatar; return file ? String(getUserAvatar(file) || '') : ''; } catch (e) { return ''; }
    },
    // their persona, kept on what they write on Buzz, so their posts stay theirs when the persona is renamed
    personaKey: () => { try { return String(resolvePersonaAvatarAndName().avatar || ''); } catch (e) { return ''; } },
    // the player's own pictures: their persona's WorldKit gallery (the Gallery tab on their profile)
    myPictures: () => {
        try { return galleryFor(getPlayerCard()).filter(e => e && e.file).slice().reverse().map(e => ({ id: e.id, file: e.file, text: describeForAI(e, galleryNameOf) })); } catch (e) { return []; }
    },
    uploadPicture: async () => {
        const picked = await pickAndProcessImages({ fullSize: true, multiple: false });
        if (!picked.length) return null;
        const entry = await addGalleryPicture(getPlayerCard(), picked[0]);
        return { file: entry.file, text: describeForAI(entry, galleryNameOf) };
    },
    // with vision on (and a connection profile), the people replying see the picture itself
    friends: (names) => { try { return new Set(circleMatesNow(names).keys()); } catch (e) { return new Set(); } },
    // the circles anyone may know of, for following by itself
    circles: circlePeopleNow,
    foes: (names) => { try { return new Set(dislikersNow(names).keys()); } catch (e) { return new Set(); } },
    seePicture: async (file) => {
        if (!settings.vision || !settings.profileId || !isShownImagePath(file)) return '';
        try { const r = await fetch(file); if (!r.ok) return ''; const d = await blobToDataUrl(await r.blob()); return /^data:image\//i.test(d) ? d : ''; } catch (e) { return ''; }
    },
};
/** Buzz switched on in their Apps tab. Somebody with no card, or two cards of one name, is on it, as everybody was before. */
const usesBuzz = (n) => { const c = cardNamed(n); return c ? appOn(c, 'buzz') : true; };
const buzz = createBuzz({ ...social, people: () => phonePeople().filter(usesBuzz), earlier: buzzMemories, notify: appNotice('buzz', (e) => buzz.at(e.place), (e) => buzz.open(e.place)) });
/* Spark, the dating app (modules/phone/spark.js): what Buzz is handed, and its own. */
const spark = createSpark({
    ...social,
    remember: sparkMemories,
    notify: appNotice('spark', (e) => spark.at(e), (e) => spark.open(e)),
    message: (n) => openContact(n, 'spark'),
    looking: () => phoneOn() && !phoneTucked() && appNow() === 'spark',
    dead: deadSet,
    adult: isSparkAdult, setAdult: setSparkAdult, meAdult: isMeAdult, setMeAdult, photos: sparkPhotos, portrait: sparkPortrait, home: sparkHome,
    myGallery: sparkMyGallery, markMine: markSparkPhoto, uploadMine: uploadSparkPhoto,
    places: async () => (await exploreReady() ? meetingPlaces() : []),
    openMap: openMeeting, feedStory: feedSparkDates,
});

/** Puts a screen's html in place, remembering it, so a look that finds nothing new can leave the page alone. */
function putScreen(body, html) { body.html(html); body[0].__html = html; }

/** The last thing said in a conversation, in a few words, for the list and the home screen. */
function previewOf(id) {
    const th = Array.isArray(settings.threads[id]) ? settings.threads[id] : [];
    const m = th[th.length - 1];
    if (!m) return { m: null, words: 'No messages yet' };
    return { m, words: messageWords(id, m).slice(0, 160) };
}
/** One message in a few words: who said it where that is not plain, and what, a photo by its name. */
function messageWords(id, m) {
    const kind = classify(m.text);
    const said = kind.type === 'note' && !kind.text ? kind.caption : stripNamePrefix(kind.text, m.who === 'user' ? null : m.name);
    const what = m.img || m.imgKey || kind.type === 'image' ? 'Photo' : kind.type === 'voice' ? 'Voice message' : m.file || kind.type === 'file' ? 'File' : '';
    const words = [what, said].filter(Boolean).join(': ').replace(/\s+/g, ' ').trim().slice(0, 120);
    const who = m.who === 'user' ? 'You: ' : isGroup(id) && m.name ? `${shownAs(m.name)}: ` : '';
    return who + words;
}
/** The conversations on the phone here, the newest first. */
function conversations() {
    return contactList().map(id => ({ id, ...previewOf(id) })).sort((a, b) => (b.m?.ts || 0) - (a.m?.ts || 0));
}
function convHtml({ id, m, words }) {
    const un = unreadOf(id);
    const ava = isGroup(id) ? '<span class="rph-ava rph-ava-npc" style="background:#3c5a8a"><i class="fa-solid fa-users"></i></span>' : avatarHtml(id);
    const label = contactLabel(id);
    const typing = busy && busyFor === id;
    return `<button type="button" class="rph-conv${un ? ' is-new' : ''}" data-id="${escapeHtml(id)}" aria-label="${escapeHtml(label)}${un ? `, ${un} new` : ''}">
        ${ava}<span class="rph-conv-main"><span class="rph-conv-top"><b>${escapeHtml(label)}</b>${m ? `<small>${escapeHtml(agoLabel(m.ts, m.sc, m.scChat))}</small>` : ''}</span><span class="rph-conv-last">${escapeHtml(typing ? t('typing') : words)}</span></span>${un ? `<b class="rph-conv-new">${un > 99 ? '99+' : un}</b>` : ''}</button>`;
}
function bindConversations(body, from) {
    body.on('click.rph', '.rph-conv', function () { openContact(String($(this).attr('data-id') ?? ''), from); });
}

function renderHome(body, passive) {
    const all = conversations();
    const unread = all.reduce((a, c) => a + unreadOf(c.id), 0);
    const badge = (n) => (n ? `<b class="rph-app-badge">${n > 99 ? '99+' : n}</b>` : '');
    const app = (id, icon, label, count) => `<button type="button" class="rph-app" data-app="${id}" aria-label="${escapeHtml(label)}${count ? `, ${count} new` : ''}"><span class="rph-app-ico">${icon}${badge(count)}</span><span class="rph-app-name">${escapeHtml(label)}</span></button>`;
    const clock = sceneClock(undefined, 'phone');
    const d = clock ? new Date(clock.ms) : new Date();
    const date = clock ? String(clock.dateText || '') : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const fresh = all.filter(c => unreadOf(c.id)).slice(0, 3);
    const html = `<div class="rph-bigclock">${clockText(d.getHours(), d.getMinutes())}</div>
        <div class="rph-bigdate">${escapeHtml(date)}</div>
        <div class="rph-apps">${app('messages', MESSAGES_ICON, 'Messages', unread)}${app('contacts', CONTACTS_ICON, t('roster'), 0)}${app('buzz', BUZZ_ICON, 'Buzz', buzz.unseen())}${spark.on() ? app('spark', SPARK_ICON, 'Spark', spark.unseen()) : ''}</div>
        ${fresh.length ? `<div class="rph-news">${fresh.map(convHtml).join('')}</div>` : ''}
        <button type="button" class="rph-power"><i class="fa-solid fa-power-off"></i> ${escapeHtml(t('power_off'))}</button>`;
    if (passive && body[0].__html === html) return;
    putScreen(body, html);
    body.off('.rph');
    bindConversations(body, 'home');
    body.on('click.rph', '.rph-power', () => setPower(false));
    body.on('click.rph', '.rph-app', function () {
        const id = String($(this).attr('data-app') || '');
        if (!PHONE_APPS.includes(id)) return;
        if (id === 'contacts') rosterProfile = '';
        if (id === 'buzz') buzz.start();
        if (id === 'spark') spark.start();
        goApp(id);
    });
}

function renderMessages(body, passive) {
    if (groupDraft) { if (!passive) renderNewGroup(body); return; }
    const all = conversations();
    const html = `<div class="rph-newrow"><button type="button" class="menu_button rph-newchat"><i class="fa-solid fa-pen-to-square"></i> New message</button><button type="button" class="menu_button rph-newgroup"><i class="fa-solid fa-users"></i> New group</button></div>
        ${all.length ? all.map(convHtml).join('') : `<div class="rph-hint">${phonePeople().length ? 'No conversations yet. Press New message and pick somebody to write to.' : t('no_chars')}</div>`}`;
    if (passive && body[0].__html === html) return;
    // somebody texting while a finger or the Tab key is on a row: the same row keeps the focus
    const held = body[0].contains(document.activeElement) ? document.activeElement.getAttribute('data-id') : null;
    putScreen(body, html);
    if (held !== null) [...body[0].querySelectorAll('.rph-conv')].find(r => r.dataset.id === held)?.focus({ preventScroll: true });
    body.off('.rph');
    bindConversations(body, 'messages');
    body.on('click.rph', '.rph-newchat', () => { rosterProfile = ''; goApp('contacts'); });
    body.on('click.rph', '.rph-newgroup', () => startNewGroup([], 'messages'));
}

/* NEW GROUP (fork): name a group and tick its people on one screen, then its conversation opens.
   It is a screen of Messages; Back goes to where it was opened from. */
let groupDraft = null;      // { name, picked: [names], q, from } while the New group screen is open

/** Opens the New group screen, with these people already ticked. `from` is where Back returns to. */
function startNewGroup(picked = [], from = 'messages') {
    groupDraft = { name: '', picked: [...new Set(picked.filter(Boolean))].slice(0, MAX_GROUP_MEMBERS), q: '', from };
    goApp('messages');
}

function newGroupHtml() {
    const d = groupDraft;
    const people = [...phonePeople()].sort((a, b) => a.localeCompare(b));
    d.picked = d.picked.filter(n => people.includes(n));
    const q = d.q.trim().toLowerCase();
    const shown = q ? people.filter(n => n.toLowerCase().includes(q) || factionOf(n).toLowerCase().includes(q)) : people;
    const full = d.picked.length >= MAX_GROUP_MEMBERS;
    const ready = groupReady(d.name, d.picked);
    const row = (n) => {
        const on = d.picked.includes(n);
        return `<label class="rph-ng-person${on ? ' on' : ''}${!on && full ? ' is-full' : ''}">
            <input type="checkbox" class="rph-ng-tick" data-who="${escapeHtml(n)}"${on ? ' checked' : ''}${!on && full ? ' disabled' : ''}>
            ${avatarHtml(n, { real: true })}<span class="rph-ng-who"><span class="rph-rn">${escapeHtml(n)}</span>${factionOf(n) ? `<small class="rph-seen">${escapeHtml(factionOf(n))}</small>` : ''}</span>
        </label>`;
    };
    if (people.length < MIN_GROUP_MEMBERS) return `<div class="rph-hint">A group needs at least ${MIN_GROUP_MEMBERS} people on the phone in this chat.</div>`;
    return `<div class="rph-ng">
        <label class="rph-ng-label" for="rph-ng-name">Group name</label>
        <div class="rph-ng-namerow"><input type="text" id="rph-ng-name" class="text_pole" maxlength="${MAX_GROUP_NAME}" placeholder="Name the group" value="${escapeHtml(d.name)}" autocomplete="off"><button type="button" class="menu_button rph-ng-create"${ready.ok ? '' : ' disabled'}>Create</button></div>
        <div class="rph-ng-status" aria-live="polite">${escapeHtml(ready.ok ? `${d.picked.length} people. Press Create to start the chat.` : ready.reason)}</div>
        <div class="rph-ng-picked">${d.picked.map(n => `<span class="rph-grp-chip">${escapeHtml(n)} <i class="fa-solid fa-xmark rph-ng-untick" data-who="${escapeHtml(n)}" role="button" tabindex="0" aria-label="Take ${escapeHtml(n)} out" title="Take them out"></i></span>`).join('')}</div>
        <div class="rph-roster-searchrow"><input type="search" id="rph-ng-search" class="text_pole" placeholder="Search ${people.length} people by name or faction" value="${escapeHtml(d.q)}" autocomplete="off"><span class="rph-roster-count">${d.picked.length} of ${MAX_GROUP_MEMBERS} at most</span></div>
        <div class="rph-ng-list" role="group" aria-label="People in the group">${shown.length ? shown.map(row).join('') : `<div class="rph-hint">Nobody matches "${escapeHtml(d.q.trim())}".</div>`}</div>
    </div>`;
}

function renderNewGroup(body) {
    const scroller = document.getElementById('rph-roster');
    const keepTop = scroller ? scroller.scrollTop : 0;
    const at = document.activeElement;
    const focusId = at && body[0].contains(at) ? at.id : '';
    const caret = focusId ? at.selectionStart : null;
    putScreen(body, newGroupHtml());
    if (scroller) scroller.scrollTop = keepTop;
    if (focusId) { const box = document.getElementById(focusId); box?.focus({ preventScroll: true }); try { box?.setSelectionRange(caret, caret); } catch { /* search inputs may refuse a selection */ } }
    body.off('.rph');
    body.on('keydown.rph', '#rph-ng-name, #rph-ng-search', e => {
        e.stopPropagation();
        if (e.key === 'Enter' && e.target.id === 'rph-ng-name') { e.preventDefault(); makeDraftGroup(); }
    });
    body.on('input.rph', '#rph-ng-name', function () {
        groupDraft.name = String(this.value);
        const ready = groupReady(groupDraft.name, groupDraft.picked);
        body.find('.rph-ng-create').prop('disabled', !ready.ok);
        body.find('.rph-ng-status').text(ready.ok ? `${groupDraft.picked.length} people. Press Create to start the chat.` : ready.reason);
    });
    body.on('input.rph', '#rph-ng-search', function () { groupDraft.q = String(this.value); renderNewGroup(body); });
    body.on('change.rph', '.rph-ng-tick', function () {
        const who = String($(this).attr('data-who') ?? '');
        groupDraft.picked = this.checked ? [...new Set([...groupDraft.picked, who])].slice(0, MAX_GROUP_MEMBERS) : groupDraft.picked.filter(n => n !== who);
        renderNewGroup(body);
    });
    const untick = function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        const who = String($(this).attr('data-who') ?? '');
        groupDraft.picked = groupDraft.picked.filter(n => n !== who);
        renderNewGroup(body);
    };
    body.on('click.rph keydown.rph', '.rph-ng-untick', untick);
    body.on('click.rph', '.rph-ng-create', makeDraftGroup);
}

/** Makes the group from the New group screen and opens its conversation. */
function makeDraftGroup() {
    if (!groupDraft) return;
    const out = createGroupWith(settings.groups, groupDraft.name, groupDraft.picked, { taken: [groupContactId()].filter(Boolean), known: groupCandidates() });
    if (!out.ok) { toastr.info(out.reason); return; }
    settings.active[out.id] = true;
    threadOf(out.id);
    groupDraft = null;
    saveSettings();
    openContact(out.id, 'messages');
}

/** Something in Contacts is half done (an editor is open, a field is being filled in, a delete is armed): only the person's own press redraws it. */
function contactsInUse(body) {
    const el = body[0];
    if ([...el.querySelectorAll('.rph-editrow, .rph-lookrow, .rph-castrow')].some(r => r.style.display !== 'none')) return true;
    if (el.querySelector('#rph-clear.armed')) return true;
    const at = document.activeElement;
    return Boolean(at && el.contains(at) && at.id !== 'rph-roster-search' && at.matches('input, textarea, select'));
}

let rosterProfile = '';
let rosterChat = null;       // the chat the screens were last drawn for
/**
 * Draws the open screen (home, Messages, Contacts or Buzz; a conversation is renderBubbles' own). `passive` is a look
 * for news, after a text or once a minute: a screen with nothing new, or with something half typed on it, stays as it is.
 * Going to another screen or another chat always draws.
 */
function renderRoster({ passive = false } = {}) {
    const body = $('#rph-roster-body');
    const app = appNow();
    if (!body.length || app === 'chat') return;
    const chat = String(getContext().chatId || '');
    if (rosterChat !== chat) {
        // another chat, other people: nothing typed or opened for the last one stays
        if (rosterChat !== null) { rosterProfile = ''; rosterFilter = ''; groupDraft = null; for (const k of Object.keys(appScroll)) delete appScroll[k]; buzz.chatChanged(rosterChat, chat); spark.chatChanged(); shownScreen = ''; }
        rosterChat = chat;
    }
    const screen = `${app}|${chat}`;
    const moved = screen !== shownScreen;
    const scroller = document.getElementById('rph-roster');
    if (moved) {
        if (app !== 'messages') groupDraft = null;   // a New group screen left for another app is let go
        if (body[0].contains(document.activeElement)) document.activeElement.blur();   // a field left this way saves itself
        body.off('.rph');
        body[0].dataset.app = app;
        shownScreen = screen;
    }
    const look = passive && !moved;
    // news that comes while a finger is on a button here waits, or the press would land on nothing
    if (look && waitsForPress(body[0], () => renderRoster({ passive: true }))) return;
    if (app === 'home') renderHome(body, look);
    else if (app === 'messages') renderMessages(body, look);
    else if (app === 'buzz') buzz.render(body[0]);
    else if (app === 'spark') spark.render(body[0]);
    else if (!look || !contactsInUse(body)) renderContacts(body, look);
    if (moved && scroller) scroller.scrollTop = appScroll[app] || 0;
    if (!passive) renderPhoneTop('', app);
}
function renderContacts(body, passive) {
    followContacts();
    // Contacts (fork, src/phone-contacts-core.js): everybody of this chat is listed, and can text unless muted. Characters
    // (or whole factions) switched off for this chat are not: the Characters menu is where they come back. Only the player
    // is left out; whoever is in the scene is listed, marked so.
    const away = awayFromScene();
    const seed = onlineSeedNow();
    const list = phonePeople();
    if (rosterProfile && !list.includes(rosterProfile)) rosterProfile = '';
    if (rosterProfile) { renderProfile(body, rosterProfile, passive); return; }
    const on = (n) => away(n) && onlineNow(n, seed);
    const sortMode = CONTACT_SORTS.includes(settings.rosterSort) ? settings.rosterSort : 'online';
    const order = factionOrder();
    const rank = (n) => { const i = order.indexOf(factionOf(n)); return i === -1 ? order.length : i; };
    const q = rosterFilter.trim().toLowerCase();
    const shown = q ? list.filter(n => n.toLowerCase().includes(q) || factionOf(n).toLowerCase().includes(q)) : list;
    const ordered = sortContacts(shown, { sort: sortMode, online: on, fav: isFav, factionOf, factionRank: rank });
    // Somebody not saved who has texted: the number shows on the phone, so it is listed first, to be saved or muted.
    const numbers = list.filter(n => !isSaved(n) && Array.isArray(settings.threads[n]) && settings.threads[n].length);

    let html = '';
    const gid = groupContactId();
    html += `<div class="rph-roster-searchrow"><input type="search" id="rph-roster-search" class="text_pole" placeholder="Search ${list.length} people by name or faction" value="${escapeHtml(rosterFilter)}" autocomplete="off"><span class="rph-roster-count">${q ? `${shown.length} of ${list.length}` : `<i class="rph-dot on"></i> Online now: ${list.filter(on).length} of ${list.length}`}</span><select id="rph-roster-sort" class="text_pole" title="How Contacts are sorted" aria-label="Sort"><option value="online"${sortMode === 'online' ? ' selected' : ''}>Online first</option><option value="faction"${sortMode === 'faction' ? ' selected' : ''}>By faction</option><option value="az"${sortMode === 'az' ? ' selected' : ''}>A to Z</option></select></div>`;
    html += '<div class="rph-hint rph-contacts-hint">Everyone here can text you while online. The switch mutes them. The star saves them, so they show by name, not as a number.</div>';
    if (!q && numbers.length) {
        html += '<div class="rph-roster-letter">New numbers</div>';
        html += numbers.map(n => `<div class="rph-row rph-number">
            <span class="rph-ava rph-ava-npc rph-ava-unknown" style="background:#636366">#</span>
            <span class="rph-row-name rph-open" data-open="${escapeHtml(n)}" title="${escapeHtml(t('open_chat'))}"><span class="rph-rn">${escapeHtml(unknownNumber(n))}</span><small class="rph-seen">Texted you · not saved</small></span>
            <button type="button" class="menu_button rph-save-btn" data-name="${escapeHtml(n)}">Save</button>
            <button type="button" class="menu_button rph-mute-btn" data-name="${escapeHtml(n)}">${isMuted(n) ? 'Unmute' : 'Mute'}</button>
        </div>`).join('');
    }
    if (!list.length) html += `<div class="rph-hint">${t('no_chars')}</div>`;
    else if (!shown.length) html += `<div class="rph-hint">No contact matches "${escapeHtml(rosterFilter.trim())}".</div>`;
    html += ordered.map(({ name: n, head }) => {
        const headHtml = head && !q ? `<div class="rph-roster-letter">${escapeHtml(head)}</div>` : '';
        const castTxt = String(settings.cast[n] || '');
        const castN = castTxt.split(/[,;\n]/).filter(x => x.trim()).length;
        const muted = isMuted(n); const saved = isSaved(n);
        const status = statusLine({ muted, inScene: !away(n), online: on(n), seen: seenHoursAgo(n, seed), saved });
        return `${headHtml}
        <div class="rph-row${muted ? ' is-muted' : ''}">
            <span class="rph-ava-wrap">${avatarHtml(n, { real: true })}<i class="rph-dot${on(n) ? ' on' : ''}"></i></span>
            <span class="rph-row-name rph-open" data-open="${escapeHtml(n)}" title="${escapeHtml(t('open_chat'))}"><span class="rph-rn">${escapeHtml(n)}${isFav(n) ? ' <i class="fa-solid fa-star rph-fav-mark" title="Favourite"></i>' : ''}${settings.active[n] && unreadOf(n) ? ` <b class="rph-unread">•</b>` : ''}</span><small class="rph-seen">${escapeHtml(status)}</small></span>
            <i class="fa-regular fa-id-card rph-prof-btn" data-name="${escapeHtml(n)}" title="Profile" role="button" tabindex="0" aria-label="${escapeHtml(n)}: profile"></i>
            <i class="fa-${saved ? 'solid' : 'regular'} fa-star rph-save-btn${saved ? ' on' : ''}" data-name="${escapeHtml(n)}" title="${saved ? 'Saved as a contact: shows by name. Press to remove.' : 'Not saved: texts show as a number. Press to save.'}" role="button" tabindex="0" aria-pressed="${saved}"></i>
            ${settings.active[n] ? `<i class="fa-solid fa-image-portrait rph-look-btn" data-name="${escapeHtml(n)}" title="${escapeHtml(t('look_title'))}"></i>` : ''}
            <i class="fa-solid fa-pen rph-edit-btn" data-name="${escapeHtml(n)}" title="Edit this contact"></i>
            ${settings.active[n] ? `<i class="fa-solid fa-user-group rph-cast-btn ${castN ? 'has' : ''}" data-name="${escapeHtml(n)}" title="${escapeHtml(t('cast_title'))}">${castN ? `<b>${castN}</b>` : ''}</i>` : ''}
            <div class="rph-toggle ${muted ? '' : 'on'}" data-name="${escapeHtml(n)}" role="switch" tabindex="0" aria-checked="${!muted}" title="${muted ? 'Muted: never texts you first. Press to unmute.' : 'Can text you. Press to mute.'}"><div class="rph-knob"></div></div>
        </div>
        <div class="rph-editrow" data-name="${escapeHtml(n)}" style="display:none"></div>
        ${settings.active[n] ? chatManagerHtml(n) : ''}
        ${settings.active[n] ? `<div class="rph-lookrow" data-name="${escapeHtml(n)}" style="display:none"></div>` : ''}
        ${settings.active[n] ? `<div class="rph-castrow" data-name="${escapeHtml(n)}" style="display:none">
            <input type="text" class="text_pole rph-cast-in" maxlength="400" placeholder="${escapeHtml(t('cast_ph'))}" title="${escapeHtml(t('cast_tip'))}" value="${escapeHtml(castTxt)}">
            <input type="text" class="text_pole rph-cast-in rph-alias-in" maxlength="600" placeholder="${escapeHtml(t('alias_ph'))}" title="${escapeHtml(t('alias_tip'))}" value="${escapeHtml(String(settings.aliases[n] || ''))}">
        </div>` : ''}`;
    }).join('');
    // the group thread comes last (fork)
    if (gid) {
        html += `<div class="rph-row group">
            <span class="rph-ava rph-ava-npc" style="background:#3c5a8a"><i class="fa-solid fa-users"></i></span>
            <span class="rph-row-name rph-open" data-open="${escapeHtml(gid)}" title="${escapeHtml(t('open_chat'))}">${escapeHtml(t('group_chat'))}: ${escapeHtml(contactLabel(gid))}</span>
            <div class="rph-toggle ${settings.active[gid] ? 'on' : ''}" data-name="${escapeHtml(gid)}"><div class="rph-knob"></div></div>
        </div>`;
    }
    html += ownGroupsHtml();
    html += `<div class="rph-roster-actions"><button class="menu_button" id="rph-clear">${t('clear')}</button></div>`;
    // OPTIMIZATION (2.0.0): switching someone on at the bottom of a long list threw the list
    // back to the top — the scroll is kept now. Handlers are delegated: one per action for
    // the whole list instead of one per row on every redraw.
    const scroller = document.getElementById('rph-roster');
    const keepTop = scroller ? scroller.scrollTop : 0;
    if (passive && body[0].__html === html) return;
    const search = document.activeElement?.id === 'rph-roster-search' ? document.activeElement.selectionStart : null;
    putScreen(body, html);
    { const warn = buildPersonaWarning(); if (warn) body.prepend(warn); }
    if (scroller) scroller.scrollTop = keepTop;
    if (search !== null) { const box = document.getElementById('rph-roster-search'); box?.focus({ preventScroll: true }); try { box?.setSelectionRange(search, search); } catch { /* search inputs may refuse a selection */ } }
    body.off('.rph');
    bindOwnGroups(body);

    body.on('keydown.rph', '#rph-roster-search', e => e.stopPropagation());
    body.on('change.rph', '#rph-roster-sort', function () {
        settings.rosterSort = CONTACT_SORTS.includes(this.value) ? this.value : 'online';
        saveSettings();
        renderRoster();
    });
    body.on('input.rph', '#rph-roster-search', function () {
        rosterFilter = String(this.value);
        const at = this.selectionStart ?? rosterFilter.length;
        renderRoster();
        const box = document.getElementById('rph-roster-search');
        if (box) { box.focus(); try { box.setSelectionRange(at, at); } catch { /* search inputs may refuse a selection */ } }
    });

    body.on('keydown.rph', '.rph-toggle, .rph-save-btn, .rph-prof-btn', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $(this).trigger('click'); } });
    body.on('click.rph', '.rph-save-btn', function (e) {
        e.stopPropagation();
        const n = String($(this).attr('data-name') ?? '');
        setSaved(n, !isSaved(n));
        renderRoster(); renderBubbles(true);
    });
    body.on('click.rph', '.rph-mute-btn', function (e) {
        e.stopPropagation();
        const n = String($(this).attr('data-name') ?? '');
        setMuted(n, !isMuted(n));
        renderRoster(); renderBubbles(true);
    });
    body.on('click.rph', '.rph-prof-btn', function (e) {
        e.stopPropagation();
        keepAppScroll();
        const list = appScroll.contacts;
        rosterProfile = String($(this).attr('data-name') ?? '');
        renderRoster();
        document.getElementById('rph-roster').scrollTop = 0;
        profileFrom = list;
    });
    body.on('click.rph', '.rph-toggle', function () {
        const n = String($(this).attr('data-name') ?? '');
        // A person: the switch is "can text you"; off mutes them (Contacts). A group thread keeps its on and off.
        if (isPerson(n)) { setMuted(n, !isMuted(n)); scrollOffset = 0; renderRoster(); renderBubbles(true); return; }
        settings.active[n] = !settings.active[n];
        if (!settings.active[n]) { delete settings.active[n]; if (settings.current === n) settings.current = ''; }
        else settings.current = n;      // switching someone on opens their thread
        saveSettings();
        scrollOffset = 0;
        renderRoster(); renderBubbles();
    });
    body.on('click.rph', '.rph-edit-btn', function (e) {
        e.stopPropagation();
        const name = String($(this).attr('data-name') ?? '');
        const row = body.find(`.rph-editrow[data-name="${CSS.escape(name)}"]`);
        if (row.is(':visible')) { row.hide(); return; }
        renderContactEditor(row[0], name);
        row.show();
    });
    body.on('keydown.rph', '.rph-editrow textarea, .rph-editrow input', e => e.stopPropagation());
    body.on('click.rph', '.rph-cast-btn', function (e) {
        e.stopPropagation();
        const row = body.find(`.rph-castrow[data-name="${CSS.escape(String($(this).attr('data-name') ?? ''))}"]`);
        row.toggle();
        if (row.is(':visible')) row.find('input').trigger('focus');
    });
    body.on('keydown.rph', '.rph-cast-in', e => e.stopPropagation());
    body.on('change.rph', '.rph-alias-in', function (e) {
        e.stopImmediatePropagation();           // not the cast list
        const n = String($(this).closest('.rph-castrow').data('name'));
        // "Алекс, Ал, Марк = Mark" — tidied; the card's own name is not an alias of itself
        const v = String($(this).val()).split(/[,;\n]/).map(x => {
            const i = x.indexOf('=');
            if (i < 0) return x.trim().slice(0, 32);
            const a = x.slice(0, i).trim().slice(0, 32), b = x.slice(i + 1).trim().slice(0, 32);
            return a && b ? `${a} = ${b}` : '';
        }).filter(x => x && x.split(' = ')[0].toLowerCase() !== n.toLowerCase()).slice(0, 20).join(', ');
        if (v) settings.aliases[n] = v; else delete settings.aliases[n];
        $(this).val(v);
        saveSettings();
        lastSig = ''; renderBubbles();
    });
    body.on('change.rph', '.rph-cast-in:not(.rph-alias-in)', function () {
        const n = String($(this).closest('.rph-castrow').data('name'));
        const v = String($(this).val()).split(/[,;\n]/).map(x => x.trim().slice(0, 32)).filter(Boolean).slice(0, 20).join(', ');
        if (v) settings.cast[n] = v; else delete settings.cast[n];
        $(this).val(v);
        saveSettings();
        const b = body.find(`.rph-cast-btn[data-name="${CSS.escape(n)}"]`);
        const k = v ? v.split(', ').length : 0;
        b.toggleClass('has', !!k).html(k ? `<b>${k}</b>` : '');
        lastSig = ''; renderBubbles();
    });
    /* «Внешность для фото»: one card, and the people living inside it */
    body.on('click.rph', '.rph-look-btn', function (e) {
        e.stopPropagation();
        const card = String($(this).attr('data-name') ?? '');
        const row = body.find(`.rph-lookrow[data-name="${CSS.escape(card)}"]`);
        if (row.is(':visible')) { row.hide(); return; }
        renderLookEditor(row[0], card, card);
        row.show();
    });
    body.on('change.rph', '.rph-look-who', function () {
        const row = this.closest('.rph-lookrow');
        renderLookEditor(row, row.dataset.name, String(this.value));
    });
    body.on('keydown.rph', '.rph-look-desc', e => e.stopPropagation());
    body.on('change.rph', '.rph-look-desc', function () {
        const who = this.closest('.rph-lookrow').dataset.who;
        lookEdit(who).desc = String(this.value).slice(0, 600);
        saveSettings();
    });
    body.on('change.rph', '.rph-look-ava', function () {
        const row = this.closest('.rph-lookrow');
        lookEdit(row.dataset.who).useAvatar = this.checked;
        saveSettings();
        renderLookEditor(row, row.dataset.name, row.dataset.who);
    });
    body.on('click.rph', '.rph-look-up', function () { this.closest('.rph-lookrow').querySelector('.rph-look-file').click(); });
    body.on('change.rph', '.rph-look-file', async function () {
        const row = this.closest('.rph-lookrow');
        const f = this.files && this.files[0];
        this.value = '';
        if (!f || !/^image\//.test(f.type || '')) return;
        if (!imgStore()) { toastr.warning(t('wall_nostore')); return; }
        const u = URL.createObjectURL(f);
        const data = await shrinkToDataUrl(u);
        URL.revokeObjectURL(u);
        if (!data) { toastr.warning(t('err')); return; }
        const L = lookEdit(row.dataset.who);
        const key = newImgKey();
        try { await imgStore().setItem(key, data); } catch (e) { toastr.warning(t('wall_nostore')); return; }
        if (L.refKey) dropImages([L.refKey]);
        L.refKey = key;
        saveSettings();
        renderLookEditor(row, row.dataset.name, row.dataset.who);
    });
    body.on('click.rph', '.rph-look-clear', function () {
        const row = this.closest('.rph-lookrow');
        const L = lookEdit(row.dataset.who);
        if (L.refKey) dropImages([L.refKey]);
        L.refKey = '';
        saveSettings();
        renderLookEditor(row, row.dataset.name, row.dataset.who);
    });
    body.on('click.rph', '.rph-look-scan', async function () {
        const btn = this, row = this.closest('.rph-lookrow');
        if (btn.classList.contains('busy')) return;
        const { ref } = await referenceInfo(row.dataset.who);
        if (!ref) { toastr.info(t('look_noref')); return; }
        btn.classList.add('busy'); btn.textContent = t('look_scanning');
        try {
            const tags = await recognizeLook(ref);
            lookEdit(row.dataset.who).desc = tags.slice(0, 600);
            saveSettings();
        } catch (e) { toastr.warning(t('look_err', { m: e.message || '' })); }
        if (row.isConnected) renderLookEditor(row, row.dataset.name, row.dataset.who);
    });
    body.on('click.rph', '.rph-open-chat', function () { openContact(String($(this).attr('data-id') ?? ''), 'contacts'); });
    body.on('click.rph', '.rph-chat-new', function () {
        const id = newChatWith(String($(this).attr('data-name') ?? ''));
        openContact(id, 'contacts');
    });
    body.on('click.rph', '.rph-chat-rename', function () {
        const id = String($(this).attr('data-id') ?? '');
        const next = window.prompt('Label for this chat (empty to clear):', labelOf(id));
        if (next === null) return;
        renameChat(id, next);
        lastTabSig = '';
        renderRoster(); renderBubbles(true);
    });
    body.on('click.rph', '.rph-chat-swap', function () {
        const id = String($(this).attr('data-id') ?? '');
        if (!window.confirm('Swap this chat with the first chat? Their messages and labels trade places.')) return;
        swapWithMain(id);
        lastTabSig = '';
        renderRoster(); renderBubbles(true);
    });
    body.on('click.rph', '.rph-chat-del', function () {
        const id = String($(this).attr('data-id') ?? '');
        if (!window.confirm(`Delete "${contactLabel(id)}" and all of its messages?`)) return;
        deleteChat(id);
        lastTabSig = '';
        renderRoster(); renderBubbles(true);
    });
    body.on('click.rph', '.rph-open', function () {
        const id = String($(this).attr('data-open') ?? '');
        openContact(id, 'contacts');
    });
    // two presses: the first arms the button for 3 s, the second wipes — one stray
    // click used to erase a whole conversation with no way back
    body.on('click.rph', '#rph-clear', function () {
        const cur = currentContact();
        if (!cur) return;
        if (!this.classList.contains('armed')) {
            this.classList.add('armed');
            this.textContent = t('clear_confirm', { name: contactLabel(cur) });
            clearTimeout(this._disarm);
            this._disarm = setTimeout(() => { this.classList.remove('armed'); this.textContent = t('clear'); }, 3000);
            return;
        }
        clearTimeout(this._disarm);
        this.classList.remove('armed'); this.textContent = t('clear');
        cancelRequestFor(cur);
        forgetMessages(settings.threads[cur]);
        settings.threads[cur] = [];
        settings.state[cur] = { lastInitiative: 0, todayCount: 0, dayStamp: '', ignored: 0 };
        delete settings.unread[cur];
        saveSettings(); phoneChanged(cur); scrollOffset = 0; renderBubbles(true);
    });
}

/* ============================================================
   SETTINGS DRAWER
   ============================================================ */
function settingsHtml() {
    /* Laid out like the Character Lens panel: short sections — icon, title, fields —
       placeholders instead of captions, related numbers side by side, the long prompt
       folded away. Every id is the one setupUI() always bound, so no setting changed
       meaning; only the look and the wording did. */
    const tile = (k, cls) => `<button type="button" class="rph-skintile ${cls}" data-skin="${k}"><span class="rph-skinart"><i></i></span><span>${escapeHtml(t('skin_' + k))}</span></button>`;
    return `
<div class="rph-settings">
    <div class="inline-drawer">
        <div class="rph-drawer-toggle inline-drawer-header" style="cursor:pointer;">
            <b><i class="fa-solid fa-mobile-screen-button"></i> ${t('hdr')}</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content" id="rph-drawer" style="display:none;">
            <div class="rph-top">
                <label class="checkbox_label"><input type="checkbox" id="rph-enabled"><span>${t('set_enable')}</span></label>
                <label class="checkbox_label" title="${escapeHtml(t('power_hint'))}"><input type="checkbox" id="rph-power-set"><span>${t('set_power')}</span></label>
                <select id="rph-lang" class="text_pole" title="${escapeHtml(t('set_lang'))}" aria-label="${escapeHtml(t('set_lang'))}"><option value="ru">Русский</option><option value="en">English</option></select>
            </div>

            <div class="rph-box"><div class="rph-boxhead">📱 ${t('set_skin')}</div>
            <div class="rph-skins">${tile('arc', 'arc')}${tile('cute', 'cute')}${tile('goth', 'goth')}${tile('lace', 'lace')}${tile('modern', 'modern')}</div>
            <div class="rph-slider rph-phoneonly">
                <label for="rph-size">${t('set_size')}</label>
                <input type="range" id="rph-size" min="80" max="130" step="5">
                <span id="rph-sizeval"></span>
            </div>
            <div class="rph-phoneonly">
                <label>${t('set_wall')}</label>
                <div class="rph-btnrow">
                    <div class="menu_button" id="rph-wall-pick"><i class="fa-solid fa-image"></i> ${t('wall_pick')}</div>
                    <div class="menu_button" id="rph-wall-clear">${t('wall_clear')}</div>
                    <input type="file" id="rph-wall-file" accept="image/*" style="display:none">
                </div>
                <div class="rph-slider" id="rph-walldim-row">
                    <label for="rph-walldim">${t('wall_dim')}</label>
                    <input type="range" id="rph-walldim" min="0" max="80" step="5">
                    <span id="rph-walldimval"></span>
                </div>
            </div>
            <label class="checkbox_label rph-arconly"><input type="checkbox" id="rph-lite"><span>${t('set_lite')}</span></label>
            <div class="rph-row rph-arconly">
                <div><label for="rph-arc">${t('set_arc')}</label><input type="number" min="0" max="120" id="rph-arc" class="text_pole"></div>
                <div><label for="rph-width">${t('set_width')}</label><input type="number" min="150" max="480" id="rph-width" class="text_pole"></div>
                <div><label for="rph-vis">${t('set_vis')}</label><input type="number" min="2" max="20" id="rph-vis" class="text_pole"></div>
                <div><label for="rph-fade">${t('set_fade')}</label><input type="number" min="0" max="90" id="rph-fade" class="text_pole"></div>
            </div>
            <div class="rph-row">
                <div><label for="rph-right">${t('set_right')}</label><input type="number" min="0" max="600" id="rph-right" class="text_pole"></div>
                <div><label for="rph-top">${t('set_top')}</label><input type="number" min="0" max="600" id="rph-top" class="text_pole"></div>
            </div>
            </div>

            <div class="rph-box"><div class="rph-boxhead">⚙️ Generation</div>
            <div class="rph-slider">
                <label for="rph-temp">${t('set_temp')}</label>
                <input type="range" id="rph-temp" min="0" max="2" step="0.1">
                <span id="rph-tempval"></span>
            </div>
            <div class="rph-row">
                <div><label for="rph-maxtok">${t('set_maxtok')}</label><input type="number" min="120" max="8000" step="50" id="rph-maxtok" class="text_pole"></div>
                <div><label for="rph-ctx">${t('set_ctx')}</label><input type="number" min="1000" max="1000000" step="1000" id="rph-ctx" class="text_pole"></div>
            </div>
            <div class="rph-row">
                <div><label for="rph-maxlines">Most messages per reply</label><input type="number" min="1" max="12" id="rph-maxlines" class="text_pole"></div>
            </div>
            </div>

            <div class="rph-box"><div class="rph-boxhead">🧠 ${t('set_memory')}</div>
            <div class="rph-row">
                <div><label for="rph-max-card">Each contact's profile, characters</label><input type="number" min="200" max="50000" step="100" id="rph-max-card" class="text_pole"></div>
                <div><label for="rph-max-line">Main-chat context budget, tokens</label><input type="number" min="500" max="500000" step="1000" id="rph-max-line" class="text_pole"></div>
            </div>
            <div class="rph-btnrow"><div id="rph-view-prompt" class="menu_button">View the prompt</div></div>
            <div class="rph-row">
                <div><label for="rph-msgs">${t('set_msgs')}</label><input type="number" min="0" max="50" id="rph-msgs" class="text_pole"></div>
                <div><label for="rph-thmem">${t('set_thmem')}</label><input type="number" min="2" max="120" id="rph-thmem" class="text_pole"></div>
            </div>
            </div>

            <div class="rph-box"><div class="rph-boxhead">⏰ ${t('set_init')}</div>
            <label class="checkbox_label"><input type="checkbox" id="rph-init"><span>${t('set_init_on')}</span></label>
            <div class="rph-row">
                <div><label for="rph-gap">${t('set_gap')}</label><input type="number" min="1" max="1440" id="rph-gap" class="text_pole"></div>
                <div><label for="rph-max">${t('set_max')}</label><input type="number" min="1" max="50" id="rph-max" class="text_pole"></div>
            </div>
            <div class="rph-row">
                <div><label for="rph-qf">${t('set_quiet')}</label><select id="rph-qf" class="text_pole">${Array.from({ length: 24 }, (_, h) => `<option value="${h}">${clockText(h, 0)}</option>`).join('')}</select></div>
                <div><label for="rph-qt">${t('set_quiet_to')}</label><select id="rph-qt" class="text_pole">${Array.from({ length: 24 }, (_, h) => `<option value="${h}">${clockText(h, 0)}</option>`).join('')}</select></div>
            </div>
            <div class="rph-row"><div><label for="rph-online">About how many are online at once, %</label><input type="number" min="5" max="100" id="rph-online" class="text_pole"></div></div>
            <small class="notes">People come online at random a few times each story day, and only people online text you first. Mute someone in Contacts so they never do.</small>
            <label class="checkbox_label"><input type="checkbox" id="rph-rivals"><span>People who dislike you text too</span></label>
            <small class="notes">With Cognition on: people in a group that sees you as Disliked or Hated, or who see you as an enemy, text you now and then with something to say. They never invite you to anything.</small>
            <div class="rph-row" id="rph-rivals-row">
                <div><label for="rph-rival-min">About one every, minutes</label><input type="number" min="10" max="10080" id="rph-rival-min" class="text_pole"></div>
                <div><label for="rph-rival-day">At most a day</label><input type="number" min="1" max="20" id="rph-rival-day" class="text_pole"></div>
            </div>
            <label class="checkbox_label"><input type="checkbox" id="rph-vision"><span>${t('set_vision')}</span></label>
            </div>

            <div class="rph-box" id="rph-notices"><div class="rph-boxhead">${t('set_notices')}</div>
            <label class="checkbox_label"><input type="checkbox" id="rph-notify"><span>${t('set_notify')}</span></label>
            <label class="checkbox_label"><input type="checkbox" id="rph-sound"><span>${t('set_sound')}</span></label>
            <label class="checkbox_label"><input type="checkbox" id="rph-notice-messages"><span>${t('set_notice_messages')}</span></label>
            <label class="checkbox_label"><input type="checkbox" id="rph-notice-buzz"><span>${t('set_notice_buzz')}</span></label>
            <label class="checkbox_label"><input type="checkbox" id="rph-notice-spark"><span>${t('set_notice_spark')}</span></label>
            <small class="notes">${t('set_notices_note')}</small>
            </div>

            <div class="rph-box" id="rph-invites"></div>
            <div class="rph-box" id="rph-buzz-set"></div>
            <div class="rph-box" id="rph-spark-set"></div>
            <div class="rph-box" id="rph-life"></div>
            <div class="rph-box" id="rph-gallery-send"></div>
            <div class="rph-box" id="rph-gallery-move" style="display:none"></div>
            <div class="rph-box" id="rph-random-pics"></div>
            <div class="rph-box" id="rph-nsfw"></div>

            <div class="rph-box" id="rph-story-texts"><div class="rph-boxhead">✉️ Texts from the story</div>
            <label class="checkbox_label"><input type="checkbox" id="rph-st-on"><span>Put texts the story writes on the phone</span></label>
            <small class="notes">When the story model has somebody text you in a reply, the text arrives in their chat, and the story shows a small line that opens it. Adds a short instruction to the story prompt.</small>
            <label class="checkbox_label"><input type="checkbox" id="rph-st-guess"><span>Also texts written another way</span></label>
            <small class="notes">Only when the whole line is clearly a text, such as "Text from Mira: ...". The turn-back arrow beside the line in the story puts it back.</small>
            </div>

            <div class="rph-box" id="rph-bridge"><div class="rph-boxhead">📲 ${t('br_hdr')}</div>
            <small>${t('br_mode_hint')}</small>
            <label for="rph-br-mode">${t('br_mode')}</label>
            <select id="rph-br-mode" class="text_pole">
                <option value="off">${t('br_off')}</option>
                <option value="always">${t('br_always')}</option>
                <option value="random">${t('br_random')}</option>
                <option value="manual">${t('br_manual')}</option>
            </select>
            <div>
                <div class="rph-row">
                    <div><label for="rph-br-chance">${t('br_chance')}</label><input type="number" min="0" max="100" step="1" id="rph-br-chance" class="text_pole"></div>
                    <div><label for="rph-br-cooldown">${t('br_cooldown')}</label><input type="number" min="0" max="50" id="rph-br-cooldown" class="text_pole"></div>
                </div>
                <div class="rph-btnrow">
                    <button class="menu_button" id="rph-br-chance-100" title="${escapeHtml(t('br_chance_hint'))}">100% (${t('br_test')})</button>
                    <button class="menu_button" id="rph-br-chance-5">5% (${t('br_default')})</button>
                </div>
                <small>${t('br_chance_hint')} ${t('br_chance_where')}</small>
            </div>
            <div class="rph-row">
                <div><label for="rph-br-msgs" title="${escapeHtml(t('br_msgs_hint'))}">${t('br_msgs')} ⓘ</label><input type="number" min="1" max="30" id="rph-br-msgs" class="text_pole" title="${escapeHtml(t('br_msgs_hint'))}"></div>
                <div><label for="rph-br-max" title="${escapeHtml(t('br_max_hint'))}">${t('br_max')} ⓘ</label><input type="number" min="1" max="4" id="rph-br-max" class="text_pole" title="${escapeHtml(t('br_max_hint'))}"></div>
            </div>
            <label class="checkbox_label"><input type="checkbox" id="rph-br-onlynew"><span>${t('br_onlynew')}</span></label>
            <label class="checkbox_label rph-br-random"><input type="checkbox" id="rph-br-onlyscene"><span>${t('br_onlyscene')}</span></label>
            <label class="checkbox_label"><input type="checkbox" id="rph-br-inlist"><span>${t('br_inlist')}</span></label>
            <small>${t('br_inlist_hint')}</small>
            <div class="rph-row">
                <div><label for="rph-br-order">${t('br_order')}</label><input type="number" min="0" max="1000" id="rph-br-order" class="text_pole"></div>
            </div>
            <div class="rph-row">
                <div><label for="rph-br-depth">${t('br_depth')}</label><input type="number" min="0" max="20" id="rph-br-depth" class="text_pole"></div>
                <div><label for="rph-br-role">${t('br_role')}</label>
                    <select id="rph-br-role" class="text_pole">${BRIDGE_ROLES.map(r => `<option value="${r}">${escapeHtml(t('br_role_' + r))}</option>`).join('')}</select></div>
            </div>
            <label for="rph-br-instr">${t('br_instr')}</label>
            <textarea id="rph-br-instr" class="text_pole" rows="4" maxlength="800"></textarea>
            <small>${t('br_instr_hint')}</small>
            <div class="rph-btnrow"><button class="menu_button" id="rph-br-instr-reset">${t('br_instr_reset')}</button></div>
            <div class="rph-btnrow">
                <div class="menu_button rph-br-manual" id="rph-br-ask">${t('br_ask')}</div>
                <div class="menu_button" id="rph-br-preview">${t('br_preview')}</div>
            </div>
            </div>

            <div class="rph-box" id="rph-arrival"><div class="rph-boxhead">🚶 ${t('ar_hdr')}</div>
            <small>${t('ar_mode_hint')}</small>
            <label for="rph-ar-mode">${t('br_mode')}</label>
            <select id="rph-ar-mode" class="text_pole">
                <option value="off">${t('br_off')}</option>
                <option value="always">${t('ar_always')}</option>
                <option value="random">${t('ar_random')}</option>
                <option value="manual">${t('br_manual')}</option>
            </select>
            <div class="rph-ar-random">
                <div class="rph-row">
                    <div><label for="rph-ar-chance" title="${escapeHtml(t('ar_chance_hint'))}">${t('ar_chance')} ⓘ</label><input type="number" min="0" max="100" step="1" id="rph-ar-chance" class="text_pole" title="${escapeHtml(t('ar_chance_hint'))}"></div>
                    <div><label for="rph-ar-cooldown" title="${escapeHtml(t('ar_cooldown_hint'))}">${t('br_cooldown')} ⓘ</label><input type="number" min="0" max="50" id="rph-ar-cooldown" class="text_pole" title="${escapeHtml(t('ar_cooldown_hint'))}"></div>
                </div>
                <div class="rph-btnrow">
                    <button class="menu_button" id="rph-ar-chance-100" title="${escapeHtml(t('ar_chance_hint'))}">100% (${t('br_test')})</button>
                    <button class="menu_button" id="rph-ar-chance-25">25% (${t('br_default')})</button>
                </div>
                <small>${t('ar_chance_hint')}</small>
            </div>
            <div class="rph-row">
                <div><label for="rph-ar-max" title="${escapeHtml(t('ar_max_hint'))}">${t('ar_max')} ⓘ</label><input type="number" min="1" max="8" id="rph-ar-max" class="text_pole" title="${escapeHtml(t('ar_max_hint'))}"></div>
            </div>
            <small>${t('ar_placement_note')}</small>
            <label for="rph-ar-instr">${t('br_instr')}</label>
            <textarea id="rph-ar-instr" class="text_pole" rows="3" maxlength="600"></textarea>
            <small>${t('br_instr_hint')}</small>
            <div class="rph-btnrow"><button class="menu_button" id="rph-ar-instr-reset">${t('br_instr_reset')}</button></div>
            <div class="rph-btnrow">
                <div class="menu_button rph-ar-manual" id="rph-ar-ask">${t('ar_ask')}</div>
                <div class="menu_button" id="rph-ar-preview">${t('ar_preview')}</div>
            </div>
            </div>

            <div class="rph-box"><div class="rph-boxhead">🔊 ${t('set_voice')}</div>
            <label class="checkbox_label"><input type="checkbox" id="rph-tts"><span>${t('tts_on')}</span></label>
            <label class="checkbox_label"><input type="checkbox" id="rph-tts-auto"><span>${t('tts_auto')}</span></label>
            </div>

            <div class="inline-drawer rph-sub">
                <div class="rph-subtoggle inline-drawer-header" style="cursor:pointer;">
                    <b>📷 ${t('set_img')}</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
                <div class="inline-drawer-content" style="display:none;">
                    <label class="checkbox_label"><input type="checkbox" id="rph-img-on"><span>${t('img_on')}</span></label>
                    <label class="checkbox_label"><input type="checkbox" id="rph-img-auto"><span>${t('img_auto')}</span></label>
                    <label class="checkbox_label"><input type="checkbox" id="rph-img-plain"><span>Answer picture requests in plain words</span></label>
                    <small>When what you type asks for a picture ("send me a selfie in that dress", "draw me a cartoon cat"), they answer with a photo, and it is drawn as you asked: a selfie looks like them, a drawing or a photo of a thing never does. Off: pictures are drawn only when they send one on their own.</small>
                    <label for="rph-img-mode">${t('img_type')}</label>
                    <select id="rph-img-mode" class="text_pole">
                        <option value="auto">${t('img_t_auto')}</option>
                        <option value="openai">${escapeHtml(t('img_t_openai'))}</option>
                        <option value="openrouter">${escapeHtml(t('img_t_or'))}</option>
                        <option value="comfy">${escapeHtml(t('img_t_comfy'))}</option>
                        <option value="sd">SillyTavern image generation (/sd) - uses each character’s image prompt</option>
                    </select>
                    <label for="rph-img-url">${t('img_url')}</label>
                    <input id="rph-img-url" class="text_pole" placeholder="https://api.navy/v1">
                    <small id="rph-img-note"></small>
                    <div class="rph-cloudonly">
                        <label for="rph-img-key">${t('img_key')}</label>
                        <input id="rph-img-key" class="text_pole" type="password" placeholder="sk-..." autocomplete="off">
                        <label for="rph-img-model">${t('img_model')}</label>
                        <input id="rph-img-model" class="text_pole" placeholder="${escapeHtml(t('img_model_ph'))}">
                    </div>
                    <div id="rph-comfy" class="rph-comfybox" style="display:none">
                        <div class="rph-comfyhead">
                            <span id="rph-comfy-state" class="rph-comfystate">${t('comfy_state0')}</span>
                            <button class="menu_button" id="rph-comfy-test">${t('comfy_test')}</button>
                        </div>
                        <small class="notes" id="rph-comfy-selfienote" style="display:none">Selfies are drawn by your selfie workflow below, with its own settings. The settings here are used for every other picture, until you set a workflow of your own for those too.</small>
                        <div id="rph-comfy-builtin">
                        <label for="rph-comfy-ckpt">${t('comfy_ckpt')}</label>
                        <select id="rph-comfy-ckpt" class="text_pole"></select>
                        <div class="rph-row">
                            <div><label for="rph-comfy-lora">${t('comfy_lora')}</label><select id="rph-comfy-lora" class="text_pole"></select></div>
                            <div class="rph-num"><label for="rph-comfy-lstr">${t('comfy_lstr')}</label><input id="rph-comfy-lstr" type="number" class="text_pole" step="0.05" min="-2" max="2"></div>
                        </div>
                        <div class="rph-row">
                            <div><label for="rph-comfy-sampler">${t('comfy_sampler')}</label><select id="rph-comfy-sampler" class="text_pole"></select></div>
                            <div><label for="rph-comfy-sched">${t('comfy_sched')}</label><select id="rph-comfy-sched" class="text_pole"></select></div>
                        </div>
                        <div class="rph-row">
                            <div><label for="rph-comfy-steps">${t('comfy_steps')}</label><input id="rph-comfy-steps" type="number" class="text_pole" min="1" max="150" step="1"></div>
                            <div><label for="rph-comfy-cfg">CFG</label><input id="rph-comfy-cfg" type="number" class="text_pole" min="1" max="30" step="0.5"></div>
                        </div>
                        <label class="checkbox_label"><input type="checkbox" id="rph-comfy-hires"><span>${t('comfy_hires')}</span></label>
                        <label for="rph-comfy-neg">${t('comfy_neg')}</label>
                        <textarea id="rph-comfy-neg" class="text_pole" rows="2"></textarea>
                        </div>
                        <small class="notes" id="rph-comfy-own" style="display:none">Your workflow keeps its own model, LoRA, steps, sampler, size and negative prompt. Only the prompt, the picture and the seed are filled in, so the settings above are not used while a workflow is set (they are for the built-in graph).</small>
                        <label for="rph-comfy-wf-pick">${t('comfy_wf')}</label>
                        <div class="rph-wfpick"><select id="rph-comfy-wf-pick" class="text_pole"></select><span class="menu_button" id="rph-comfy-wf-save"><i class="fa-solid fa-floppy-disk"></i> Save as…</span><span class="menu_button" id="rph-comfy-wf-del" aria-label="Delete the saved workflow"><i class="fa-solid fa-trash"></i></span></div>
                        <textarea id="rph-comfy-wf" class="text_pole" rows="3" placeholder="Save (API Format) · %prompt% %negative% %seed% %width% %height% %ckpt% %lora% %lora_strength% %image% %sheet%"></textarea>
                        <div class="rph-comfy-selfiebar"><span class="menu_button" id="rph-comfy-wf-load"><i class="fa-solid fa-file-import"></i> Load a workflow file</span>
                        <input type="file" id="rph-comfy-wf-file" accept=".json,application/json" style="display:none"></div>
                        <small class="notes" id="rph-comfy-wf-note"></small>
                        <label for="rph-comfy-selfie-pick">Selfie workflow (character sheet in, selfie out)</label>
                        <div class="rph-wfpick"><select id="rph-comfy-selfie-pick" class="text_pole"></select><span class="menu_button" id="rph-comfy-selfie-save"><i class="fa-solid fa-floppy-disk"></i> Save as…</span><span class="menu_button" id="rph-comfy-selfie-del" aria-label="Delete the saved workflow"><i class="fa-solid fa-trash"></i></span></div>
                        <textarea id="rph-comfy-selfie" class="text_pole" rows="3" placeholder="Paste a workflow saved with Save (API Format), or load the file. The placeholders are added for you."></textarea>
                        <div class="rph-comfy-selfiebar"><span class="menu_button" id="rph-comfy-selfie-load"><i class="fa-solid fa-file-import"></i> Load a workflow file</span>
                        <input type="file" id="rph-comfy-selfie-file" accept=".json,application/json" style="display:none"></div>
                        <small class="notes" id="rph-comfy-selfie-note"></small>
                    </div>
                    <div class="rph-row">
                        <div class="rph-narrow"><label for="rph-img-size">${t('img_size')}</label><select id="rph-img-size" class="text_pole">${sizeOptions(imgCfg().size)}</select></div>
                        <div><label for="rph-img-selfieshape" title="The selfie workflow draws the shape of the picture it starts from, at about one megapixel. This crops that picture to the shape you choose.">Selfie shape</label><select id="rph-img-selfieshape" class="text_pole"><option value="">As the character picture</option>${SIZE_CHOICES.map(([v, label]) => `<option value="${escapeHtml(v)}">${escapeHtml(label)}</option>`).join('')}</select></div>
                        <div><label for="rph-img-style">${t('img_style')}</label><input id="rph-img-style" class="text_pole" placeholder="${escapeHtml(t('img_style_ph'))}"></div>
                    </div>
                    <div class="rph-styles">
                        <label>Styles</label>
                        <small class="notes">Name a look and write its words, for example "Clean anime: clean anime art style, sharp linework, warm lighting". The marked one is used for every picture unless a request names another ("in watercolor").</small>
                        <div class="rph-styles-list"></div>
                        <span class="menu_button" id="rph-style-add"><i class="fa-solid fa-plus"></i> Add style</span>
                    </div>
                    <label for="rph-img-tpl">${escapeHtml(t('img_tpl'))}</label>
                    <textarea id="rph-img-tpl" class="text_pole" rows="3"></textarea>
                </div>
            </div>
        </div>
    </div>
</div>`;
}

// Fork: which SillyTavern connection profile writes the phone's messages.
function addProfilePicker() {
    const wrap = $('<div class="rph-profile-row" style="margin:6px 0"><label>Connection profile (replaces the API settings)</label><select class="text_pole"></select></div>');
    const sel = wrap.find('select');
    sel.append(new Option('Use the API settings below', ''));
    try {
        getContext().ConnectionManagerRequestService.getSupportedProfiles()
            .forEach(profile => sel.append(new Option(profile.name, profile.id)));
    } catch (e) { /* Connection Manager is off: only the API settings are on offer */ }
    sel.val(settings.profileId || '').on('change', function () { settings.profileId = this.value; saveSettings(); });
    wrap.hide(); // chosen on the Connections tab
    $('#rph-drawer').prepend(wrap);
}

function setupUI() {
    // Drawn again where it was: WorldKit's Modules tab shows this panel inside its Phone pane, and
    // putting the new one back in SillyTavern's drawer (after a language change) left that pane blank.
    const old = $('.rph-settings').first();
    const away = old.length && old.parent().length && !old.parent().is('#extensions_settings');
    if (away) {
        const keep = old.hasClass('sillynpc-module-panel');
        old.siblings('.rph-settings').remove();
        old.replaceWith(settingsHtml());
        if (keep) $('.rph-settings').first().addClass('sillynpc-module-panel');
    } else {
        $('.rph-settings').remove();
        $('#extensions_settings').append(settingsHtml());
    }
    addProfilePicker();
    // Fork: Worldkit's vectors for the phone's threads, per contact. Drawn by the shared panel.
    try {
        const vectorHost = document.createElement('div');
        vectorHost.className = 'rph-vectors';
        $('#rph-drawer').append(vectorHost);
        mountVectorPanel(vectorHost, 'phone');
        for (const id of ['buzz', 'spark']) {
            const host = document.createElement('div');
            host.className = 'rph-vectors';
            $('#rph-drawer').append(host);
            mountVectorPanel(host, id);
        }
    } catch (e) { console.warn('[Phone] vector panel unavailable', e); }
    $('.rph-settings .rph-drawer-toggle').on('click', function () {
        $('#rph-drawer').slideToggle();
        $(this).find('.inline-drawer-icon').toggleClass('down up');
        try { document.getElementById('rph-random-pics')?.wkRefresh?.(); refreshMoveBox().catch(() => {}); } catch { /* fork: random pictures and moving older pictures */ }
    });
    $('.rph-settings .rph-subtoggle').on('click', function () {
        $(this).next('.inline-drawer-content').slideToggle();
        $(this).find('.inline-drawer-icon').toggleClass('down up');
    });

    const num = (sel, key, min, max, dflt) => $(sel).val(settings[key]).on('change', function () {
        let v = parseFloat($(this).val());
        if (!isFinite(v)) v = dflt;
        v = Math.max(min, Math.min(max, v));
        settings[key] = v; $(this).val(v); saveSettings(); renderBubbles();
    });
    // a range slider: the number beside it follows while dragging, the value is saved on release
    const range = (sel, out, key, min, max, dflt, fmt) => {
        const show = v => $(out).text(fmt(v));
        $(sel).val(settings[key]); show(settings[key]);
        $(sel).on('input', function () { show(parseFloat($(this).val())); })
            .on('change', function () {
                let v = parseFloat($(this).val());
                if (!isFinite(v)) v = dflt;
                settings[key] = Math.max(min, Math.min(max, v)); show(settings[key]);
                saveSettings(); renderBubbles();
            });
    };

    $('#rph-enabled').prop('checked', settings.enabled).on('change', function () {
        settings.enabled = this.checked; settings.phoneApp = 'home';
        if (this.checked) { settings.poweredOff = false; $('#rph-power-set').prop('checked', true); }
        saveSettings(); renderButton(); renderBubbles();
        if (this.checked && typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission();
    });
    $('#rph-power-set').prop('checked', !settings.poweredOff).on('change', function () { setPower(this.checked); });
    $('#rph-lang').val(settings.language).on('change', function () {
        settings.language = $(this).val(); saveSettings();
        setupUI(); $('#rph-drawer').show(); renderBubbles(); renderRoster();
    });

    const showSkin = () => {
        $('.rph-skintile').removeClass('on').attr('aria-pressed', 'false')
            .filter(`[data-skin="${settings.skin}"]`).addClass('on').attr('aria-pressed', 'true');
        $('.rph-settings .rph-phoneonly').toggle(isPhoneSkin());
        $('.rph-settings .rph-arconly').toggle(!isPhoneSkin());
    };
    showSkin();
    $('.rph-skintile').on('click', function () {
        const k = String($(this).attr('data-skin') ?? '');
        if (!SKINS.includes(k) || k === settings.skin) return;
        settings.skin = k;
        settings.phoneMin = false;      // switching skins should show the result
        saveSettings(); showSkin(); renderBubbles(true); renderButton();
    });
    range('#rph-size', '#rph-sizeval', 'phoneSize', 80, 130, 100, v => Math.round(v) + '%');

    range('#rph-temp', '#rph-tempval', 'temperature', 0, 2, 0.8, v => Number(v).toFixed(1));
    num('#rph-ctx', 'contextTokens', 1000, 1000000, 64000);
    num('#rph-maxlines', 'maxReplyMessages', 1, 12, 3);
    num('#rph-maxtok', 'maxTokens', 120, 8000, 900);   // thinking models need room for hidden reasoning

    num('#rph-max-card', 'cardMaxChars', 200, 50000, 3000);
    num('#rph-max-line', 'mainChatTokens', 500, 500000, 50000);
    $('#rph-view-prompt').on('click', () => openPromptViewer());
    num('#rph-msgs', 'mainChatMessages', 0, 50, 10);
    num('#rph-thmem', 'threadMemory', 2, 120, 24);
    $('#rph-init').prop('checked', settings.initiative).on('change', function () { settings.initiative = this.checked; saveSettings(); });
    num('#rph-gap', 'minGapMinutes', 1, 1440, 25);
    num('#rph-max', 'maxPerDay', 1, 50, 8);
    num('#rph-qf', 'quietFrom', 0, 23, 1);
    num('#rph-qt', 'quietTo', 0, 23, 7);
    const showRivals = () => $('#rph-rivals-row').toggle(!!settings.rivalTexts);
    $('#rph-st-on').prop('checked', settings.storyTexts.on).on('change', function () { settings.storyTexts.on = this.checked; $('#rph-st-guess').prop('disabled', !this.checked); saveSettings(); redrawStoryTexts(); });
    $('#rph-st-guess').prop('checked', settings.storyTexts.guess).prop('disabled', !settings.storyTexts.on).on('change', function () { settings.storyTexts.guess = this.checked; saveSettings(); });
    $('#rph-rivals').prop('checked', !!settings.rivalTexts).on('change', function () { settings.rivalTexts = this.checked; saveSettings(); showRivals(); });
    showRivals();
    num('#rph-rival-min', 'rivalMinutes', 10, 10080, 240);
    num('#rph-online', 'onlineShare', 5, 100, ONLINE_DEFAULT);
    num('#rph-rival-day', 'rivalPerDay', 1, 20, 2);
    $('#rph-notify').prop('checked', settings.notify).on('change', function () { settings.notify = this.checked; saveSettings(); });
    $('#rph-sound').prop('checked', settings.sound).on('change', function () { settings.sound = this.checked; saveSettings(); });
    for (const app of NOTICE_APPS) $(`#rph-notice-${app}`).prop('checked', settings.noticeApps[app]).on('change', function () { settings.noticeApps[app] = this.checked; saveSettings(); });
    num('#rph-arc', 'arcDepth', 0, 120, 26);
    num('#rph-width', 'bubbleWidth', 150, 480, 260);
    num('#rph-vis', 'visibleCount', 2, 20, 7);
    num('#rph-fade', 'fade', 0, 90, 35);
    num('#rph-right', 'offsetRight', 0, 600, 70);
    num('#rph-top', 'offsetTop', 0, 600, 90);
    // The system prompt and its templates are edited in the Prompts tab (Phone prompts, first entry).

    /* wallpaper, lighter arc */
    const showWall = () => { $('#rph-wall-clear').toggle(!!settings.wallKey); $('#rph-walldim-row').toggle(!!settings.wallKey); };
    showWall();
    $('#rph-wall-pick').on('click', () => document.getElementById('rph-wall-file')?.click());
    $('#rph-wall-file').on('change', async function () {
        const f = this.files && this.files[0];
        this.value = '';
        if (f && /^image\//.test(f.type || '')) { await setWallpaper(f); showWall(); }
    });
    $('#rph-wall-clear').on('click', () => { clearWallpaper(); showWall(); });
    range('#rph-walldim', '#rph-walldimval', 'wallDim', 0, 80, 25, v => Math.round(v) + '%');
    $('#rph-walldim').on('input', function () {
        const l = document.getElementById('rph-layer');
        if (l) l.style.setProperty('--ph-dim', String(Number(this.value) / 100));   // live preview while dragging
    });
    $('#rph-lite').prop('checked', !!settings.lite).on('change', function () { settings.lite = this.checked; saveSettings(); renderBubbles(true); });

    $('#rph-vision').prop('checked', settings.vision !== false).on('change', function () { settings.vision = this.checked; saveSettings(); });
    // Fork: the NSFW switch for each character, read by the WorldKit galleries (src/ui-phone-nsfw.js).
    try { mountNsfwSwitches(document.getElementById('rph-nsfw'), settings, saveSettings); } catch (e) { console.warn('[Phone] NSFW switches failed', e); }
    try { mountInvites(document.getElementById('rph-invites'), settings, saveSettings, { sendNow: () => sendInvite() }); } catch (e) { console.warn('[Phone] invite settings failed', e); }
    try { buzz.mountSettings(document.getElementById('rph-buzz-set')); } catch (e) { console.warn('[Phone] Buzz settings failed', e); }
    try { spark.mountSettings(document.getElementById('rph-spark-set')); } catch (e) { console.warn('[Phone] Spark settings failed', e); }
    try { lifePhotos.mountSettings(document.getElementById('rph-life')); } catch (e) { console.warn('[Phone] life photo settings failed', e); }
    try { mountGallerySending(document.getElementById('rph-gallery-send'), settings, saveSettings); } catch (e) { console.warn('[Phone] gallery sending settings failed', e); }
    try { mountRandomPictures(document.getElementById('rph-random-pics'), settings, saveSettings, { mode: detectImageMode, drawing: () => !!imgCfg().enabled, ready: imgReady, listWorkflows: wfList }); } catch (e) { console.warn('[Phone] random picture settings failed', e); }

    /* voice notes */
    $('#rph-tts').prop('checked', !!settings.tts).on('change', function () { settings.tts = this.checked; saveSettings(); });
    $('#rph-tts-auto').prop('checked', !!settings.ttsAuto).on('change', function () { settings.ttsAuto = this.checked; saveSettings(); });

    setupBridgeUI();
    setupArrivalUI();
    setupImageUI();
}

// the photo block — the Rabbit Hole's portrait settings, same behaviour
function setupImageUI() {
    const ic = imgCfg();
    const bindImg = (sel, key, kind) => {
        const $e = $(sel);
        if (!$e.length) return;
        if (kind === 'check') $e.prop('checked', !!ic[key]).on('change', function () { imgCfg()[key] = !!this.checked; saveSettings(); lastSig = ''; refreshPhotoBtn(); renderBubbles(); });
        else $e.val(ic[key] || '').on('input change', function () { imgCfg()[key] = this.value; saveSettings(); });
    };
    bindImg('#rph-img-on', 'enabled', 'check');
    bindImg('#rph-img-auto', 'auto', 'check');
    bindImg('#rph-img-plain', 'plain', 'check');
    bindImg('#rph-img-mode', 'mode');
    bindImg('#rph-img-url', 'apiUrl');
    bindImg('#rph-img-key', 'apiKey');
    bindImg('#rph-img-model', 'model');
    bindImg('#rph-img-size', 'size');
    bindImg('#rph-img-selfieshape', 'selfieShape');
    bindImg('#rph-img-style', 'style');
    bindImg('#rph-img-tpl', 'tpl');
    const drawStyles = () => {
        const host = $('.rph-styles-list').empty();
        if (!Array.isArray(ic.styles)) ic.styles = [];
        if (ic.styles.length && !ic.styles.some(s => s.id === ic.styleDefault)) ic.styleDefault = ic.styles[0].id;
        for (const s of ic.styles) {
            const row = $('<div class="rph-style-row"></div>');
            const def = $('<input type="radio" name="rph-style-def" title="Used when no style is named">').prop('checked', s.id === ic.styleDefault)
                .on('change', () => { ic.styleDefault = s.id; saveSettings(); });
            const nm = $('<input type="text" class="text_pole" maxlength="40" placeholder="Name (anime, watercolor...)">').val(s.name || '')
                .on('change', function () { s.name = this.value.trim().slice(0, 40); saveSettings(); });
            const ds = $('<textarea class="text_pole" rows="2" placeholder="The words: art style, linework, lighting, colours"></textarea>').val(s.desc || '')
                .on('change', function () { s.desc = this.value.trim().slice(0, 400); saveSettings(); });
            const rm = $('<span class="menu_button" role="button" aria-label="Delete style"><i class="fa-solid fa-trash"></i></span>')
                .on('click', () => { ic.styles = ic.styles.filter(x => x.id !== s.id); saveSettings(); drawStyles(); });
            row.append(def, nm, ds, rm);
            host.append(row);
        }
    };
    $('#rph-style-add').on('click', () => {
        if (!Array.isArray(ic.styles)) ic.styles = [];
        if (ic.styles.length >= 16) { toastr.info('That is as many styles as you can keep.'); return; }
        ic.styles.push({ id: 's' + Date.now().toString(36), name: '', desc: '' });
        saveSettings(); drawStyles();
    });
    drawStyles();
    if (!ic.tpl) $('#rph-img-tpl').val(IMG_DEF.tpl);

    const cc = comfyCfg();
    // a workflow loaded before is brought up to date once: a prompt helper's saved idea is emptied, a sizes node gets %width%/%height%
    for (const key of ['workflow', 'selfieWorkflow']) {
        const raw = String(cc[key] || '').trim();
        if (!raw) continue;
        const r = bindWorkflow(raw);
        if (r.ok && r.changed) { cc[key] = r.json.slice(0, 120000); saveSettings(); }
    }
    const fillSel = (sel, list, cur, emptyLabel) => {
        const items = Array.isArray(list) && list.length ? list.slice() : [];
        if (cur && !items.includes(cur)) items.unshift(cur);
        const head = emptyLabel !== undefined ? `<option value="">${escapeHtml(emptyLabel)}</option>` : '';
        $(sel).html(head + items.map(x => `<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join('')).val(cur || '');
    };
    const fillComfyLists = () => {
        const i = comfyInfoCache || {};
        fillSel('#rph-comfy-ckpt', i.ckpts, cc.ckpt, t('comfy_first'));
        fillSel('#rph-comfy-lora', i.loras, cc.lora, t('comfy_nolora'));
        fillSel('#rph-comfy-sampler', i.samplers, cc.sampler);
        fillSel('#rph-comfy-sched', i.schedulers, cc.scheduler);
    };
    const comfyState = (txt, kind) => $('#rph-comfy-state').text(txt).attr('data-kind', kind || '');
    /* Is ComfyUI reachable, and does it let this page talk to it? A page on another address can only reach ComfyUI
       when it was started with --enable-cors-header; without it the browser blocks every answer. The tell: a
       request that skips the CORS check gets through, one that does not is blocked. */
    const corsProbe = async (base) => {
        let same = false;
        try { same = new URL(base).origin === location.origin; } catch (e) { }
        if (same) return { reachable: true, cors: true, preflight: true, same: true };
        let reachable = true;
        try { await fetch(`${base}/system_stats`, { mode: 'no-cors', cache: 'no-store' }); } catch (e) { reachable = false; }
        if (!reachable) return { reachable: false, cors: false, preflight: false };
        let cors = true;
        try { await fetch(`${base}/system_stats`, { cache: 'no-store' }); } catch (e) { cors = false; }
        // drawing sends JSON, which the browser first asks permission for; an empty body is refused by ComfyUI and does nothing
        let preflight = true;
        if (cors) { try { await fetch(`${base}/prompt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch (e) { preflight = false; } }
        return { reachable, cors, preflight };
    };
    const comfyTest = async (quiet) => {
        comfyState(t('comfy_wait'), 'wait');
        const base = comfyBaseUrl();
        if (base) {
            const p = await corsProbe(base);
            const mixed = location.protocol === 'https:' && /^http:\/\//i.test(base) && !/^http:\/\/(localhost|127\.)/i.test(base);
            let bad = '';
            if (!p.reachable) bad = mixed
                ? `Cannot reach ComfyUI at ${base}: this page is on https and ComfyUI is on http, which the browser blocks. Use an https address for ComfyUI, or open SillyTavern over http.`
                : `Cannot reach ComfyUI at ${base}. Is it running, and is the address right? On a phone use your computer's address, not localhost.`;
            else if (!p.cors) bad = 'ComfyUI answers, but the browser blocks it: CORS is not enabled. Start ComfyUI with --enable-cors-header "*" (add it to the launcher line, for example python main.py --enable-cors-header "*"), then restart ComfyUI and check again.';
            else if (!p.preflight) bad = 'CORS is on for reading, but not for sending a picture to draw. Start ComfyUI with --enable-cors-header "*" (with the quotes and the star, so every address is allowed), then restart it and check again.';
            if (bad) {
                comfyState(bad, 'bad');
                if (!quiet) toastr.warning(bad);
                return;
            }
        }
        try {
            const i = await comfyInfo(true);
            fillComfyLists();
            const from = !String(imgConn().apiUrl || '').trim() && comfyBorrowed() ? t('comfy_from_lens') : '';
            comfyState(t('comfy_ok', { c: i.ckpts.length, l: i.loras.length }) + from + ' · CORS ok', 'ok');
            markImageCheck(true);
            if (!quiet && !i.ckpts.length) toastr.warning(drawErrText(comfyErr('comfy-nockpt', '')));
        } catch (e) {
            comfyState(drawErrText(e), 'bad');
            if (!quiet) toastr.warning(drawErrText(e));
        }
    };
    const refresh = () => {
        const on = detectImageMode() === 'comfy';
        $('#rph-comfy').toggle(on);
        const own = !!String(comfyCfg().workflow || '').trim();
        $('#rph-comfy-builtin').toggle(!own);
        $('#rph-comfy-own').toggle(own);
        $('#rph-comfy-selfienote').toggle(!own && !!String(comfyCfg().selfieWorkflow || '').trim());
        $('.rph-settings .rph-cloudonly').toggle(!on);
        $('#rph-img-url').attr('placeholder', on ? (comfyBorrowed() || 'http://127.0.0.1:8188') : 'https://api.navy/v1');
        $('#rph-img-note').text(imgConn().from ? t('img_borrowed') : '');
        return on;
    };
    fillComfyLists();
    $('#rph-comfy-lstr').val(cc.loraStrength);
    $('#rph-comfy-steps').val(cc.steps);
    $('#rph-comfy-cfg').val(cc.cfg);
    $('#rph-comfy-hires').prop('checked', !!cc.hires);
    $('#rph-comfy-neg').val(cc.negative);
    $('#rph-comfy-wf').val(cc.workflow);
    $('#rph-comfy-selfie').val(cc.selfieWorkflow);
    if (cc.selfieWorkflow) $('#rph-comfy-selfie-note').text('A selfie asked for in plain words is drawn by this workflow, from the contact\'s character sheet.');
    const clampNum = (lo, hi, dflt) => el => { const n = Number(el.value); return Number.isFinite(n) && el.value !== '' ? Math.max(lo, Math.min(hi, n)) : dflt; };
    const bindC = (sel, key, conv) => $(sel).on('change', function () {
        const v = conv ? conv(this) : this.value;
        comfyCfg()[key] = v;
        if (conv && this.type === 'number') this.value = v;
        saveSettings();
    });
    bindC('#rph-comfy-ckpt', 'ckpt');
    bindC('#rph-comfy-lora', 'lora');
    bindC('#rph-comfy-sampler', 'sampler');
    bindC('#rph-comfy-sched', 'scheduler');
    bindC('#rph-comfy-lstr', 'loraStrength', clampNum(-2, 2, 0.8));
    bindC('#rph-comfy-steps', 'steps', clampNum(1, 150, 26));
    bindC('#rph-comfy-cfg', 'cfg', clampNum(1, 30, 6));
    bindC('#rph-comfy-hires', 'hires', el => !!el.checked);
    bindC('#rph-comfy-neg', 'negative', el => String(el.value).slice(0, 2000));
    /* A workflow with no placeholders is read and given them: the character sheet, the prompt and the seed. */
    const adoptWorkflow = (raw, key, noteSel) => {
        let txt = String(raw || '').trim();
        const note = $(noteSel);
        if (txt) {
            const r = bindWorkflow(txt);
            if (r.error === 'badjson') { toastr.warning(drawErrText(comfyErr('comfy-badjson', ''))); return null; }
            if (r.error === 'uiformat') { toastr.warning('That workflow is in the editor format. In ComfyUI use "Save (API Format)" (turn on Dev mode options in ComfyUI settings if you do not see it).'); return null; }
            if (!r.ok) { toastr.warning(r.notes[0] || 'No prompt input was found in this workflow.'); return null; }
            if (!r.changed) { note.text('Placeholders found.'); comfyCfg()[key] = txt.slice(0, 120000); saveSettings(); return txt; }
            txt = r.json;
            const bits = [];
            if (r.found.image.length) bits.push(`character sheet (node ${r.found.image[0]})`);
            if (r.found.prompt.length) bits.push(`prompt (node ${r.found.prompt[0]})`);
            if (r.found.seed.length) bits.push(`seed (node ${r.found.seed[0]})`);
            if (r.found.size.length) bits.push(`size (node ${r.found.size[0]})`);
            if (r.found.helper.length) bits.push(`prompt helper cleared (node ${r.found.helper[0]}), so it writes from the idea it is sent`);
            // a general workflow (drawings, places) takes no picture, so a missing image loader is not news there
            const notes = key === 'workflow' ? r.notes.filter(x => !/image loader/i.test(x)) : r.notes;
            note.text(`Placeholders added: ${bits.join(', ')}.${notes.length ? ' ' + notes.join(' ') : ''}`);
        } else if (txt) note.text('Placeholders found.');
        else note.text('');
        comfyCfg()[key] = txt.slice(0, 120000);
        saveSettings();
        return txt;
    };
    $('#rph-comfy-selfie').on('change', function () {
        const out = adoptWorkflow(this.value, 'selfieWorkflow', '#rph-comfy-selfie-note');
        if (out !== null) this.value = out;
        refresh();
    });
    $('#rph-comfy-wf-load').on('click', () => document.getElementById('rph-comfy-wf-file').click());
    $('#rph-comfy-wf-file').on('change', async function () {
        const f = this.files && this.files[0];
        this.value = '';
        if (!f) return;
        let txt = '';
        try { txt = await f.text(); } catch (e) { toastr.warning('Could not read that file.'); return; }
        const out = adoptWorkflow(txt, 'workflow', '#rph-comfy-wf-note');
        if (out !== null) { $('#rph-comfy-wf').val(out); keepLoaded('workflow', f.name); }
        refresh();
    });
    $('#rph-comfy-selfie-load').on('click', () => document.getElementById('rph-comfy-selfie-file').click());
    $('#rph-comfy-selfie-file').on('change', async function () {
        const f = this.files && this.files[0];
        this.value = '';
        if (!f) return;
        let txt = '';
        try { txt = await f.text(); } catch (e) { toastr.warning('Could not read that file.'); return; }
        const out = adoptWorkflow(txt, 'selfieWorkflow', '#rph-comfy-selfie-note');
        if (out !== null) { $('#rph-comfy-selfie').val(out); keepLoaded('selfieWorkflow', f.name); }
        refresh();
    });
    $('#rph-comfy-wf').on('change', function () {
        // a workflow pasted without placeholders is given them first
        if (String(this.value || '').trim()) {
            const r = bindWorkflow(this.value);
            if (r.ok && r.changed) this.value = r.json;
        }
        const txt = String(this.value || '').trim();
        // checked right away: the error is easier to understand while the field is in front of you
        if (txt) { try { comfyFillCustom(txt, { prompt: '', negative: '', seed: 1, w: 8, h: 8, ckpt: '' }); } catch (e) { toastr.warning(drawErrText(e)); } }
        comfyCfg().workflow = txt.slice(0, 120000);
        saveSettings();
        refresh();
    });
    /* The saved workflows: a drop-down of the files in SillyTavern's workflow folder for each slot. Picking one loads it,
       Save as writes the one in the box, a loaded file is kept there under its own name. */
    let wfFiles = [];
    const SLOTS = [
        { key: 'workflow', fileKey: 'workflowFile', pick: '#rph-comfy-wf-pick', save: '#rph-comfy-wf-save', del: '#rph-comfy-wf-del', area: '#rph-comfy-wf', note: '#rph-comfy-wf-note', none: 'Built-in graph (no workflow)' },
        { key: 'selfieWorkflow', fileKey: 'selfieWorkflowFile', pick: '#rph-comfy-selfie-pick', save: '#rph-comfy-selfie-save', del: '#rph-comfy-selfie-del', area: '#rph-comfy-selfie', note: '#rph-comfy-selfie-note', none: 'No selfie workflow' },
    ];
    const fillPicks = () => {
        for (const s of SLOTS) {
            const cur = String(cc[s.fileKey] || '');
            let html = `<option value="">${escapeHtml(s.none)}</option>` + wfFiles.map(f => `<option value="${escapeHtml(f)}">${escapeHtml(f.replace(/\.json$/i, ''))}</option>`).join('');
            if (cur && !wfFiles.includes(cur)) html += `<option value="${escapeHtml(cur)}">${escapeHtml(cur.replace(/\.json$/i, ''))} (file missing)</option>`;
            else if (!cur && String(cc[s.key] || '').trim()) html += `<option value="__unsaved" selected>(loaded, not saved yet)</option>`;
            $(s.pick).html(html).val(cur || (String(cc[s.key] || '').trim() ? '__unsaved' : ''));
        }
        const same = String(cc.workflow || '').trim() && String(cc.workflow || '').trim() === String(cc.selfieWorkflow || '').trim();
        if (same) $('#rph-comfy-selfie-note').text('The selfie workflow is the same as the general workflow, so selfies do not get their own. Pick your selfie workflow in this drop-down.');
    };
    const loadFiles = async () => {
        try { wfFiles = await wfList(); } catch (e) { wfFiles = []; console.warn('[Phone] workflow files unavailable', e); }
        fillPicks();
    };
    /** Writes the slot's workflow to the folder under a name and makes it the slot's file. */
    const keepAs = async (s, fileName) => {
        const text = String(cc[s.key] || '').trim();
        if (!fileName || !text) return false;
        try { await wfSave(fileName, text); } catch (e) { toastr.warning('Could not save the workflow file.'); return false; }
        cc[s.fileKey] = fileName; saveSettings();
        await loadFiles();
        return true;
    };
    for (const s of SLOTS) {
        $(s.pick).on('change', async function () {
            const v = this.value;
            if (v === '__unsaved') return;
            if (!v) { cc[s.key] = ''; cc[s.fileKey] = ''; $(s.area).val(''); $(s.note).text(''); saveSettings(); refresh(); fillPicks(); return; }
            let text = '';
            try { text = await wfRead(v); } catch (e) { toastr.warning('Could not read that workflow file.'); fillPicks(); return; }
            const out = adoptWorkflow(text, s.key, s.note);
            if (out === null) { fillPicks(); return; }
            cc[s.fileKey] = v; saveSettings();
            $(s.area).val(out);
            refresh(); fillPicks();
        });
        $(s.save).on('click', async () => {
            if (!String(cc[s.key] || '').trim()) { toastr.info('Load or paste a workflow first.'); return; }
            const name = window.prompt('Save this workflow as:', String(cc[s.fileKey] || '').replace(/\.json$/i, ''));
            const file = wfFileName(name);
            if (!file) return;
            if (wfFiles.includes(file) && file !== cc[s.fileKey] && !window.confirm(`"${file}" already exists. Replace it?`)) return;
            await keepAs(s, file);
        });
        $(s.del).on('click', async () => {
            const v = $(s.pick).val();
            if (!v || v === '__unsaved') { toastr.info('Pick a saved workflow to delete.'); return; }
            if (!window.confirm(`Delete "${v.replace(/\.json$/i, '')}" from SillyTavern's workflow folder? It is also removed from its own Image Generation list.`)) return;
            try { await wfDelete(v); } catch (e) { toastr.warning('Could not delete the workflow file.'); return; }
            for (const o of SLOTS) if (cc[o.fileKey] === v) cc[o.fileKey] = '';
            saveSettings();
            await loadFiles();
        });
        // a pasted or edited workflow is no longer the saved file until it is saved again
        $(s.area).on('change', () => { fillPicks(); });
    }
    /** A file loaded from disk is kept in the folder under its own name. */
    const keepLoaded = async (slotKey, fileName) => {
        const s = SLOTS.find(x => x.key === slotKey);
        const file = wfFileName(fileName);
        if (s && file) await keepAs(s, file);
    };
    // at start, and when a workflow is imported or removed elsewhere: the folder's list; a slot's file read again (so an edit made elsewhere, or on the computer, is picked up);
    // and a workflow loaded before the folder was used is kept there under a name
    const syncFiles = async () => {
        await loadFiles();
        for (const s of SLOTS) {
            try {
                const file = String(cc[s.fileKey] || '');
                if (file && wfFiles.includes(file)) {
                    const raw = await wfRead(file);
                    const r = bindWorkflow(raw);
                    const next = r.ok && r.changed ? r.json : raw;
                    if (next.trim() && next.trim() !== String(cc[s.key] || '').trim()) {
                        cc[s.key] = next.slice(0, 120000); saveSettings();
                        $(s.area).val(cc[s.key]);
                        refresh();
                    }
                } else if (!file && String(cc[s.key] || '').trim()) {
                    const mine = s.key === 'selfieWorkflow' ? 'Selfie workflow.json' : 'General workflow.json';
                    if (!wfFiles.includes(mine)) await keepAs(s, mine);
                }
            } catch (e) { console.warn('[Phone] workflow file sync failed', e); }
        }
        fillPicks();
    };
    syncFiles();
    window.addEventListener(WORKFLOWS_CHANGED, syncFiles);
    $('#rph-comfy-test').on('click', () => comfyTest(false));
    $('#rph-img-mode, #rph-img-url').on('change', () => { if (refresh() && !comfyInfoCache) comfyTest(true); });
    if (refresh() && comfyBaseUrl()) comfyTest(true);
}

/* ============================================================
   INIT
   ============================================================ */
jQuery(() => {
    loadSettings();
    followContacts();
    let tries = 0;
    const mount = () => { if ($('#extensions_settings').length) { setupUI(); return; } if (tries++ < 40) setTimeout(mount, 250); };
    mount();

    renderButton();
    renderBubbles();
    // the lorebook entries linked to characters become their profile on the phone
    eventSource.on('sillynpc-profile-updated', () => { lastSig = ''; renderBubbles(); });
    // photos from older versions leave settings.json for the browser's own storage
    setTimeout(() => {
        migratePhotos().catch(e => console.warn('[Phone] photo move failed', e))
            // fork: then, once, the offer to move the phone's older pictures into the WorldKit galleries
            .then(() => offerPictureMove(false)).catch(e => console.warn('[Phone] picture move offer failed', e));
    }, 1500);

    const unlock = () => { actx(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, markActivity, { passive: true }));
    eventSource.on(event_types.MESSAGE_SENT, markActivity);
    eventSource.on(event_types.CHAT_CHANGED, () => { followContacts(); scrollOffset = 0; renderButton(); renderBubbles(); });
    // Fork: the phone in the story
    eventSource.on(event_types.GENERATION_STARTED, onBridgeGeneration);
    eventSource.on(event_types.GENERATION_STARTED, onArrivalGeneration);
    connectPhoneToStory();
    registerPhoneTextsCommand();
    eventSource.on('sillynpc-phone-refresh', () => renderBubbles(true));
    // the cards' pictures: SillyTavern may finish loading the cards after the phone first drew
    // (a page reload); one more look then, cheap — nothing is redrawn unless a picture changed
    for (const ev of [event_types.APP_READY, event_types.CHARACTER_PAGE_LOADED]) if (ev) eventSource.on(ev, () => renderBubbles());
    let resizeT = null;
    window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (isPhoneSkin() || appNow() !== 'chat') renderBubbles(); }, 120); });

    // the initiative engine keeps ticking regardless of which chat is open — or none at all
    setInterval(initiativeTick, 60000);
    setTimeout(initiativeTick, 15000);
    // fork: invites by text, half a minute apart from the texts, so the two never ask at the same moment
    setTimeout(() => { inviteTick(); setInterval(inviteTick, 60000); }, 45000);
    // fork: texts from people who dislike you, a quarter minute off the others
    setTimeout(() => { rivalTick(); setInterval(rivalTick, 60000); }, 30000);
    setTimeout(() => { void buzz.tick(); setInterval(() => { void buzz.tick(); }, 60000); }, 50000);
    setTimeout(() => { void spark.tick(); setInterval(() => { void spark.tick(); }, 60000); }, 20000);
    setInterval(renderBubbles, 60000);   // refresh the "5 min ago" labels
});
