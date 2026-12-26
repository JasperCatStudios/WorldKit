import { buildSettingToggle, buildSettingNumber, buildSettingSelect } from './ui-shared.js';
import { cognitionSettings, saveCognitionSettings, castCharacters, currentPlayerId } from './cognition.js';
import { COGNITION_DEFAULTS, INJECT_POSITIONS, INJECT_ROLES, INJECT_WHO, DEFAULT_WEIGHTS, VOICE_PLACES } from './cognition-settings-core.js';
import { buildCurrentCognition } from './cognition-inject.js';
import { voiceBlock, voiceOn } from './cognition-voice.js';
import { moduleInUse } from './vectors.js';
import { readNewestReply, checkNow } from './cognition-extract.js';
import { recallAgentReady } from './cognition-agent.js';
import { vectfoxSide } from './vectfox-compare.js';
import { compareSummary } from './vectfox-compare-core.js';
import { cognitionRoster } from './cognition.js';
import { buildThemePicker } from './ui-tracker-theme.js';

/**
 * WorldKit Cognition: the settings box on the Cognition screen (fork). What goes to the story,
 * where, and how much; the weights sit under Advanced; and a preview shows the block exactly as
 * the next reply would get it.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const STORE = { get: () => cognitionSettings(), save: () => saveCognitionSettings(), defaults: COGNITION_DEFAULTS };
const opts = (map) => Object.entries(map).map(([value, label]) => ({ value, label }));

const WEIGHT_HELP = {
    importance: 'How much the memory matters to the person who holds it.',
    similarity: 'How close it is in meaning to the last messages. Used only with Cognition vectors on; otherwise its share goes to the rest.',
    triggers: 'One of its trigger words is in the last messages.',
    recency: 'Newer memories count a little more.',
    emotion: 'How strongly it is felt.',
};

function preview(box) {
    const out = el('div', 'snpc-cog-preview');
    const btn = el('button', 'menu_button snpc-cog-btn');
    btn.type = 'button';
    btn.append(el('i', 'fa-solid fa-eye'), el('span', '', 'Preview what is sent'));
    btn.title = 'Builds the block the next reply would get, from who is in the scene now and the last messages.';
    btn.addEventListener('click', async (e) => {
        e.preventDefault();
        btn.disabled = true;
        out.replaceChildren(el('p', 'notes', 'Building…'));
        try {
            const r = await buildCurrentCognition({ type: 'normal' });
            out.replaceChildren();
            if (!r.text) {
                out.append(el('p', 'notes', r.scene.length
                    ? 'Nothing to send: nobody in the scene has a view of the others or a memory that fits yet.'
                    : 'Nothing to send: nobody WorldKit knows is in the scene.'));
                return;
            }
            const how = r.searched ? 'picked with Cognition vectors' : (moduleInUse('cognition') ? 'vectors had nothing yet, picked without them' : 'picked without vectors');
            out.append(el('p', 'notes', `About ${r.tokens} tokens, ${how}. `
                + r.people.map(p => `${p.name}: ${p.kept.length} ${p.kept.length === 1 ? 'memory' : 'memories'}${p.left ? `, ${p.left} left out` : ''}`).join('; ') + '.'));
            if (r.error) out.append(el('p', 'notes', `The search failed: ${r.error}`));
            agentNotes(out, r);
            out.append(el('pre', 'snpc-cog-preview-text', r.text));
        } catch (err) {
            out.replaceChildren(el('p', 'notes', `Could not build it: ${err?.message || err}`));
        } finally {
            btn.disabled = false;
        }
    });
    box.append(btn, out);
}

/**
 * The compare view (phase R3 of the VectFox plan): what Cognition would send beside what VectFox sends, for the same
 * message. Reads only: nothing is put in the prompt.
 */
function compare(box) {
    const wrap = el('div', 'snpc-cog-compare');
    wrap.append(el('div', 'snpc-cog-compare-head', 'Compare with VectFox'));
    wrap.append(el('p', 'notes', 'Type a message as if you were sending it, or leave it empty to use the chat as it stands. Cognition and VectFox each show what they would send with it. Nothing is sent and nothing goes in the prompt. VectFox runs its usual steps for this, its Agent Mode included.'));
    const input = el('textarea', 'text_pole');
    input.rows = 2;
    input.placeholder = 'A message to test (empty: the chat as it stands)';
    const btn = el('button', 'menu_button snpc-cog-btn');
    btn.type = 'button';
    btn.append(el('i', 'fa-solid fa-scale-balanced'), el('span', '', 'Compare'));
    const summary = el('p', 'notes');
    const cols = el('div', 'snpc-cog-compare-cols');
    const side = (title) => {
        const col = el('div', 'snpc-cog-compare-col');
        const head = el('b', '', title);
        const note = el('p', 'notes');
        const pre = el('pre', 'snpc-cog-preview-text');
        col.append(head, note, pre);
        cols.append(col);
        return { note, pre };
    };
    const cog = side('Cognition');
    const vf = side('VectFox');
    btn.addEventListener('click', async (e) => {
        e.preventDefault();
        btn.disabled = true;
        const message = input.value.trim();
        summary.textContent = 'Comparing…';
        for (const s of [cog, vf]) { s.note.textContent = ''; s.pre.textContent = ''; }
        try {
            const [c, v] = await Promise.all([
                buildCurrentCognition({ type: 'normal', testMessage: message }).catch(err => ({ failed: err?.message || String(err) })),
                vectfoxSide(message).catch(err => ({ source: 'none', text: '', events: 0, why: `VectFox failed: ${err?.message || err}` })),
            ]);
            if (c.failed) cog.note.textContent = `Could not build it: ${c.failed}`;
            else {
                cog.note.textContent = c.text
                    ? `${c.people.reduce((n, p) => n + p.kept.length, 0)} memories${c.agent?.ran ? `, ${c.agent.added.length} of them from the recall agent` : ''}.${c.error ? ` The search failed: ${c.error}` : ''}`
                    : 'Nothing to send for this message.';
                cog.pre.textContent = c.text || '';
            }
            vf.note.textContent = v.source === 'search' ? `${v.events} events, from VectFox's search for this message.`
                : v.source === 'last' ? `${v.why} This is what VectFox sent with the last reply, so it only compares when the box is empty.`
                    : v.why;
            vf.pre.textContent = v.text || '';
            let names = [];
            try { names = (c.scene || []).map(id => cognitionRoster().nameOf(id)); } catch { names = []; }
            summary.textContent = v.text
                ? compareSummary({ cognition: c.text || '', vectfox: v.text, names })
                : `VectFox gave nothing to compare, so only Cognition's side is shown. You can still judge it on its own: does it name the right people and bring back the right moments?`;
        } catch (err) {
            summary.textContent = `Could not compare: ${err?.message || err}`;
        } finally {
            btn.disabled = false;
        }
    });
    wrap.append(input, btn, summary, cols);
    box.append(wrap);
}

/** What the recall agent did for the preview: its searches, its reason, and what each search added. */
function agentNotes(out, r) {
    const a = r.agent;
    if (!a) {
        const ready = recallAgentReady();
        if (!ready.ok) out.append(el('p', 'notes', `Recall agent: ${ready.why}`));
        return;
    }
    if (!a.ran) {
        out.append(el('p', 'notes', `Recall agent: ${a.error ? `it failed, so the normal search was used alone. ${a.error}` : a.why}`));
        return;
    }
    const nameOf = new Map(r.people.flatMap(p => p.agent.map(id => [id, p.name])));
    const box = el('div', 'notes snpc-cog-agent');
    box.append(el('div', '', `Recall agent, ${(a.ms / 1000).toFixed(1)} s${a.reason ? `: ${a.reason}` : ''}`));
    const list = el('ol', 'snpc-cog-agent-list');
    a.searches.forEach((q, i) => {
        const added = a.added.filter(x => x.search === i).map(x => nameOf.get(x.id)).filter(Boolean);
        const found = a.lists[i]?.length || 0;
        list.append(el('li', '', `${q} (${found} found, ${added.length ? `${added.length} added: ${added.join(', ')}` : 'none added'})`));
    });
    box.append(list);
    out.append(box);
}

function actionButton(icon, text, title, run) {
    const btn = el('button', 'menu_button snpc-cog-btn');
    btn.type = 'button';
    btn.title = title;
    btn.append(el('i', `fa-solid ${icon}`), el('span', '', text));
    btn.addEventListener('click', async (e) => {
        e.preventDefault();
        btn.disabled = true;
        try { await run(); } finally { btn.disabled = false; }
    });
    return btn;
}

/** The tracker's Look: the same choice as in Internal States, Vitals and Inventory, so changing it here changes them all. */
function lookPicker() {
    const picker = buildThemePicker('cognition', { onChange: () => picker.replaceWith(lookPicker()) });
    return picker;
}

/* ---- the phone, the activities and the fights ------------------------------------------- */

const PLACE_WORDS = {
    phone: { on: 'The contact you text gets their own.', group: 'For a group chat on the phone, all its members together.' },
    activities: { on: 'Your partner in an activity and your guest at tea get their own.', group: 'For several people answering at once, all together.' },
    combat: { on: 'Whoever speaks during a fight, or before it, gets their own: fighters and those watching.', group: 'For everyone answering at once, all together.' },
};

/** Several of the chat's cast at once, in the preview's list of people, and how many at most. */
const ALL = '*';
const ALL_MOST = 8;

/** Builds the block one place would send for one person, or for the whole cast, and shows it. */
function placePreview(box) {
    const row = el('div', 'snpc-cog-actions');
    const place = el('select', 'text_pole snpc-cog-place-pick');
    place.setAttribute('aria-label', 'Place');
    place.append(...Object.entries(VOICE_PLACES).map(([v, l]) => new Option(l, v)));
    const person = el('select', 'text_pole snpc-cog-place-pick');
    person.setAttribute('aria-label', 'Who speaks');
    const out = el('div', 'snpc-cog-preview');
    // The cast can change while the box is open, so the list is filled again each time it is opened or used.
    const fill = () => {
        // Never the player's own card: nobody in these places speaks for the player.
        const roster = cognitionRoster();
        const cast = castCharacters().filter(c => (roster.get(String(c.id))?.id ?? roster.idOf(c.name)) !== currentPlayerId());
        const had = person.value;
        const want = [...(cast.length > 1 ? [[ALL, cast.length > ALL_MOST ? `The first ${ALL_MOST} at once` : 'Everyone at once']] : []), ...cast.map(c => [String(c.id), c.name])];
        if (want.length === person.options.length && want.every(([v, l], i) => person.options[i].value === v && person.options[i].text === l)) return cast;
        person.replaceChildren(...want.map(([v, l]) => new Option(l, v)));
        person.value = want.some(([v]) => v === had) ? had : String(cast[0]?.id ?? '');
        return cast;
    };
    person.addEventListener('pointerdown', fill);
    person.addEventListener('focus', fill);
    row.append(place, person, actionButton('fa-eye', 'Preview', 'Builds the block this person would get in this place now. Nothing is sent.', async () => {
        const cast = fill();
        const where = VOICE_PLACES[place.value];
        if (!cast.length) { out.replaceChildren(el('p', 'notes', 'This chat has no cast yet.')); return; }
        if (!voiceOn(place.value)) { out.replaceChildren(el('p', 'notes', `${where} is switched off above, or Use Cognition is.`)); return; }
        out.replaceChildren(el('p', 'notes', 'Building…'));
        const all = person.value === ALL;
        const r = await voiceBlock(place.value, { voices: all ? cast.slice(0, ALL_MOST).map(c => String(c.id)) : [person.value], group: all });
        const who = all ? 'them' : cast.find(c => String(c.id) === person.value)?.name || 'this person';
        out.replaceChildren(el('p', 'notes', r.text ? `${where}: about ${r.tokens} tokens${r.searched ? ', picked with Cognition vectors' : ''}.`
            : `Nothing to send for ${who} yet: no view of you, no memory and nothing they know.`));
        if (r.error) out.append(el('p', 'notes', `Something failed: ${r.error}`));
        if (r.text) out.append(el('pre', 'snpc-cog-preview-text', r.text));
    }));
    fill();
    box.append(row, out);
}

/** The box for what the phone, the activities and the fights get. */
export function buildCognitionPlacesBox() {
    const box = el('details', 'snpc-cog-settings');
    box.append(el('summary', 'snpc-cog-settings-summary', 'Phone, activities and combat'));
    const body = el('div', 'snpc-cog-settings-body');
    body.append(el('p', 'notes', 'These write their own requests. Each gets a small block about whoever speaks there: what they remember, how they see you, and what they know. One person speaking gets their own secrets; when several answer in one request, secrets are left out. Needs Use Cognition on.'));
    for (const [id, label] of Object.entries(VOICE_PLACES)) {
        const words = PLACE_WORDS[id];
        body.append(
            buildSettingToggle({ store: STORE, key: `places.${id}.on`, label: `Use In ${label}`, help: `${words.on} Off: it gets a copy of the story's block instead, as before, which is about whoever was in the last scene.` }),
            buildSettingNumber({ store: STORE, key: `places.${id}.budget`, label: `${label}: Room`, suffix: 'tokens', help: 'About this many tokens for one person speaking. What does not fit is left out whole. 100 to 8000.' }),
            buildSettingNumber({ store: STORE, key: `places.${id}.groupBudget`, label: `${label}: Room For A Group`, suffix: 'tokens', help: `${words.group} 100 to 8000.` }),
            buildSettingToggle({ store: STORE, key: `places.${id}.search`, label: `${label}: Search By Meaning`, help: `Finds the memories closest to what is being said, with the Cognition vectors on. Each request waits for the search.${id === 'combat' ? ' Fights ask several times a turn, so it starts off here.' : ''} Off: picked by trigger words, importance and how recent they are.` }),
        );
    }
    placePreview(body);
    box.append(body);
    return box;
}

/** The box for reading the story: the light pass after each reply and the relationship check. */
export function buildCognitionReadingBox() {
    const box = el('details', 'snpc-cog-settings');
    box.append(el('summary', 'snpc-cog-settings-summary', 'Reading the story'));
    const body = el('div', 'snpc-cog-settings-body');
    body.append(
        el('p', 'notes', 'WorldKit reads each reply on its own connection (Connections, Cognition), so nothing waits on the story model. What it keeps shows under the reply, each line with its own undo, and a swipe, a regenerate or a delete takes it back. Needs Use Cognition on.'),
        buildSettingToggle({ store: STORE, key: 'lightPass', label: 'Read Each Reply', help: 'After each reply: what happened, who saw or heard it, each character\'s own memories of it, and moments between two people. The player keeps no memories.' }),
        buildSettingToggle({ store: STORE, key: 'fixPronouns', label: 'Fix He And She', help: 'A note that says he, she or they where WorldKit cannot tell who is meant goes back to the model in one short extra request, to be written with names. Off: no extra request.' }),
        buildSettingToggle({ store: STORE, key: 'sendStates', label: 'Send Internal States', help: 'When a reply is read, its Internal States block (thoughts, moods, agendas, whereabouts) goes with it, so the reader knows who feels what and who is where. It is context only: nothing is kept from it on its own. WorldKit waits a short while for a block still being written. Off: the reply alone.' }),
        buildSettingToggle({ store: STORE, key: 'emotions', label: 'Check Emotions', help: 'After each reply, each character who speaks in it gets an emotion label from SillyTavern\'s Expressions classifier, using whatever Expressions is set to (Local, Extras, LLM or WebLLM). The recall agent is told how the people in the scene feel now, and a memory that felt the same way ranks a little higher. With Expressions set to LLM, at most 3 speakers are labelled per reply, since each label is one more request. Expressions off or set to None: nothing is checked.' }),
        buildSettingToggle({ store: STORE, key: 'dropPronouns', label: 'Drop Unclear Pronouns', help: 'Off (the default): a note whose he or she WorldKit still cannot place is kept as written, since who it is about is in its own fields. On: such a note is dropped.' }),
        buildSettingNumber({ store: STORE, key: 'checkEvery', label: 'Check Relationships Every', suffix: 'replies', help: 'How each character sees the others is judged again after this many replies read. 0: only when you press Check relationships now. Your own side is never changed.' }),
        buildSettingNumber({ store: STORE, key: 'checkPairs', label: 'Pairs Per Check', suffix: 'pairs', help: 'At most this many one-way views in one check. Pairs who shared a moment since the last check go first, then pairs together now with no view yet. 1 to 30.' }),
        buildSettingNumber({ store: STORE, key: 'contextMessages', label: 'Earlier Messages Sent', suffix: 'messages', help: 'Messages before the one being read, sent as context. 0 to 20.' }),
        buildSettingNumber({ store: STORE, key: 'maxTokens', label: 'Reply Budget', suffix: 'tokens', help: 'The most the Cognition connection may write for one pass. A scene with more than six people gets 150 more for each. Raise it for a thinking model. 200 to 32000.' }),
        buildSettingNumber({ store: STORE, key: 'rereadContext', label: 'Re-read Context Size', suffix: 'tokens', help: 'Catch up and Whole chat put as many messages in one request as this holds. 0 uses the re-read profile\'s own context size, from its preset.' }),
        buildSettingNumber({ store: STORE, key: 'rereadPerBatch', label: 'Re-read Messages per Request', suffix: 'messages', help: 'At most this many messages in one re-read request, however big the context. A small model keeps track better with fewer. 1 to 40.' }),
        buildSettingToggle({ store: STORE, key: 'showSection', label: 'Show Under Each Reply', help: 'A tracker under each message, like the other trackers, of what was kept from it, grouped, with what closed that turn first. The newest one is open; press its title to fold or open any. Each line has its own undo. It is drawn in the Look below, the same one as the other trackers.' }),
        lookPicker(),
        buildSettingToggle({ store: STORE, key: 'readButton', label: 'Read Button', help: 'A brain button in each message\'s menu, to read any message, yours too.' }),
    );
    const row = el('div', 'snpc-cog-actions');
    row.append(
        actionButton('fa-brain', 'Read the newest reply now', 'Reads the newest reply again and replaces what it kept.', readNewestReply),
        actionButton('fa-people-arrows', 'Check relationships now', 'Judges how the people in the scene see each other now.', checkNow),
    );
    body.append(row);
    box.append(body);
    return box;
}

/** The settings box, closed by default. */
export function buildCognitionSettingsBox() {
    const box = el('details', 'snpc-cog-settings');
    box.append(el('summary', 'snpc-cog-settings-summary', 'Sending Cognition to the story'));
    const body = el('div', 'snpc-cog-settings-body');
    body.append(
        buildSettingToggle({ store: STORE, key: 'enabled', label: 'Use Cognition', help: 'Off: nothing of Cognition reaches the story. What is recorded stays.' }),
        buildSettingToggle({ store: STORE, key: 'inject.enabled', label: 'Send To The Story', help: 'Before each reply, each person in the scene gets their own section: how they see the others there, and the memories of theirs that fit. Whole memories only, with their quotes.' }),
        buildSettingSelect({ store: STORE, key: 'inject.who', label: 'Who Gets A Section', options: opts(INJECT_WHO), help: 'Who is in the scene by the scene tracker (or, with nobody there, who was named lately, then this chat\'s cast), or only who was named lately.' }),
        buildSettingNumber({ store: STORE, key: 'inject.scanDepth', label: 'Messages Read', suffix: 'messages', help: 'The last few messages, for trigger words and for who was named. 1 to 50.' }),
        buildSettingNumber({ store: STORE, key: 'inject.budgetTokens', label: 'Room For The Block', suffix: 'tokens', help: 'About this many tokens for the whole block. A memory that does not fit is left out whole, never cut. 100 to 20000.' }),
        buildSettingNumber({ store: STORE, key: 'inject.storyTokens', label: 'Room For What Happened', suffix: 'tokens', help: 'A record of earlier events, beside the room above: the ones that fit your newest message first, then the latest, in story order, each saying who here knows it. Raise it to use Cognition in place of a summary. 0 sends none. 0 to 20000.' }),
        buildSettingToggle({ store: STORE, key: 'inject.named', label: 'People You Name', help: 'Someone your newest message names gets a section too, even when the scene tracker has not heard them lately. Their secrets stay out.' }),
        buildSettingNumber({ store: STORE, key: 'inject.reserveTokens', label: 'Room Kept For Each Person', suffix: 'tokens', help: 'Each person\'s memories get this much first, so nobody is crowded out; the rest of the room goes to the best matches of anyone. 0 to 4000.' }),
        buildSettingNumber({ store: STORE, key: 'inject.mostMemories', label: 'Most Memories', suffix: 'memories', help: 'At most this many memories in the whole block, as VectFox caps its events. A memory several people share counts once. 0: no cap.' }),
        buildSettingNumber({ store: STORE, key: 'inject.perCharacter', label: 'Memories Per Person', suffix: 'memories', help: 'At most this many memories for one person. 0 sends relationships only.' }),
        buildSettingNumber({ store: STORE, key: 'inject.knowledgePerCharacter', label: 'Secrets and Knowledge Per Person', suffix: 'lines', help: 'At most this many lines about secrets and what one person knows that others may not. 0 sends none.' }),
        buildSettingToggle({ store: STORE, key: 'loops', label: 'Unfinished Business', help: 'Promises, threats, debts, deadlines, plans and open questions: the reader catches each one with the words it was made in and settles it when the story does. Each person gets only the ones they know of. Off: none are caught or sent; what is kept stays.' }),
        buildSettingNumber({ store: STORE, key: 'inject.loopsPerCharacter', label: 'Unfinished Per Person', suffix: 'items', help: 'At most this many unfinished items for one person, and the same again for the ones everyone knows of, the most pressing first. 0 sends none. 0 to 20.' }),
        buildSettingToggle({ store: STORE, key: 'deaths', label: 'Who Died', help: 'Keeps who died in this chat, how, and the story\'s date, time and place: read from the replies, and asked after a real fight or a mission when somebody went down. The story is told, so nobody comes back by mistake. While everyone is alive nothing is shown or sent. Off: nothing is kept.' }),
        buildSettingToggle({ store: STORE, key: 'familyTrees', label: 'Family Trees', help: 'Family links from each world\'s trees (a profile\'s Family tab) start relationships and reach the story as plain lines when they matter: the people are together, one is named, or the talk is close in meaning. Off: no family lines, and characters with no tree are never affected.' }),
        buildSettingToggle({ store: STORE, key: 'circles', label: 'Circles', help: 'Groups a character belongs to (a profile\'s Circles tab), which can sit inside bigger groups. They reach the story the same way as family. Off: no circle lines.' }),
        buildSettingToggle({ store: STORE, key: 'standing.reputation', label: 'Reputation', help: 'What each circle thinks of a person, you included: the reader notes when someone wins or loses a circle\'s respect, and its members know it. See and change it in the circle\'s panel. Off: nothing is read or sent; what is kept stays.' }),
        buildSettingToggle({ store: STORE, key: 'standing.now', label: 'Show Where Things Stand', help: 'The Cognition tracker under the newest reply also lists the strongest reputations and standings of this chat, yours first.' }),
        buildSettingToggle({ store: STORE, key: 'standing.fights', label: 'Fights Change Standing', help: 'A fight between members of two circles makes the circles get on a little worse in this chat. Spars and mission fights do not count. Removing the fight\'s record takes it back.' }),
        buildSettingToggle({ store: STORE, key: 'standing.truces', label: 'Truces Change Standing', help: 'When the story has two circles make peace, they get on a lot better in this chat.' }),
        buildSettingToggle({ store: STORE, key: 'standing.wars', label: 'Wars Change Standing', help: 'When the story has two circles go to war, they get on hugely worse in this chat.' }),
        buildSettingNumber({ store: STORE, key: 'inject.kinPerCharacter', label: 'Family and Circles Per Person', suffix: 'lines', help: 'At most this many family and circle lines for one person, the people in the scene first. 0 sends none. 0 to 20.' }),
        buildSettingToggle({ store: STORE, key: 'inject.causes', label: 'Cause And Result', help: 'Adds what led to each memory and what came of it ("Because:", "Then:"), when the reader wrote them. About 15 tokens a memory.' }),
        buildSettingToggle({ store: STORE, key: 'inject.boundaries', label: 'Say Who Knows What', help: 'Adds a line telling the story that each person knows only what is under their own name.' }),
        buildSettingToggle({ store: STORE, key: 'recall.enabled', label: 'Recall Agent', help: 'Before each reply a second model, on its own connection profile (Connections, Cognition recall), reads your message and the last few turns and writes a few searches of the memories. What they find is added on top of the normal pick, under the same rules. It runs only once a profile is chosen there, and only with the Cognition vectors on. If it fails or runs out of time, the normal search is used alone.' }),
        buildSettingNumber({ store: STORE, key: 'recall.searches', label: 'Agent Searches', suffix: 'searches', help: 'At most this many searches the agent may write for one reply. 1 to 6.' }),
        buildSettingNumber({ store: STORE, key: 'recall.extra', label: 'Agent Memories Added', suffix: 'memories', help: 'At most this many memories the agent adds, one per search in turn, on top of Memories Per Person. 0 to 10.' }),
    );

    const adv = el('details', 'snpc-vec-advanced');
    adv.append(el('summary', 'snpc-vec-advanced-summary', 'Advanced'));
    const inner = el('div', 'snpc-vec-advanced-body');
    inner.append(
        buildSettingSelect({ store: STORE, key: 'inject.position', label: 'Where', options: opts(INJECT_POSITIONS), help: 'In the chat goes the given number of messages back.' }),
        buildSettingNumber({ store: STORE, key: 'inject.depth', label: 'Messages Back', suffix: 'messages', help: 'For "In the chat": 0 is right after the newest message. 0 to 100.' }),
        buildSettingSelect({ store: STORE, key: 'inject.role', label: 'Role', options: opts(INJECT_ROLES), help: 'Who the block is said by.' }),
        buildSettingNumber({ store: STORE, key: 'loopsOpenMax', label: 'Unfinished Business Kept', suffix: 'items', help: 'Past this many unfinished items in a chat, the least pressing goes. Pinned ones and ones you wrote never do. 1 to 200.' }),
        buildSettingNumber({ store: STORE, key: 'loopsStaleAfter', label: 'Maybe Stale After', suffix: 'messages', help: 'An unfinished item nobody has talked about for this many messages is marked as maybe stale in the Unfinished business tab, with a button to close it. It stays open until you do. A loop that runs out on a story day, and a pinned one, never is. 0 never marks one. 0 to 5000.' }),
        buildSettingNumber({ store: STORE, key: 'loopsClosedKeep', label: 'Settled Business Kept', suffix: 'items', help: 'How many settled items stay, so you can see how each ended. 0 to 200.' }),
        buildSettingNumber({ store: STORE, key: 'inject.halfLife', label: 'Recency Half-Life', suffix: 'steps', help: 'A memory counts half as recent after this many steps of story order. 1 to 1000.' }),
        el('p', 'notes', 'How memories are ranked. Each is a share of 100; only the shares in use count.'),
        ...Object.keys(DEFAULT_WEIGHTS).map(k => buildSettingNumber({
            store: STORE, key: `inject.weights.${k}`, label: `Weight: ${k[0].toUpperCase()}${k.slice(1)}`, help: `${WEIGHT_HELP[k]} 0 to 100.`,
        })),
        buildSettingNumber({ store: STORE, key: 'recall.turns', label: 'Agent Reads', suffix: 'messages', help: 'The recall agent reads your newest message and this many before it. 1 to 12.' }),
        buildSettingNumber({ store: STORE, key: 'recall.timeoutMs', label: 'Agent Time Limit', suffix: 'ms', help: 'All of the recall agent\'s work for one reply, planning and searching. Past it, the reply goes on without it. 2000 to 60000.' }),
        buildSettingNumber({ store: STORE, key: 'recall.searchTimeoutMs', label: 'Agent Search Time Limit', suffix: 'ms', help: 'One of the agent\'s searches. 500 to 20000.' }),
        buildSettingNumber({ store: STORE, key: 'recall.maxTokens', label: 'Agent Reply Budget', suffix: 'tokens', help: 'The most the agent\'s model may write. Raise it for a thinking model. 100 to 8000.' }),
        el('p', 'notes', 'With Vectors on and the Cognition module switched on (Vectors menu), each memory is searched by its summary and trigger words, by meaning and by its words. Never by its quotes. A picked memory is still sent whole, quotes included.'),
    );
    adv.append(inner);
    body.append(adv);
    preview(body);
    compare(body);
    box.append(body);
    return box;
}
