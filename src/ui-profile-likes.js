import { eventSource } from '../../../../events.js';
import { saveSettings } from './settings.js';
import { INVENTORY_CHANGED_EVENT } from './inventory.js';
import { whenNotPressed } from './ui-edit-guard.js';
import { requestOnConnection } from './connections.js';
import { profileText } from './profile-text.js';
import {
    PREF_CATEGORIES, PREF_LABELS, PREF_NOTE_MAX, PREF_SIDES, normKey,
    normalizePrefs, addPref, removePref, setNote, setFavoriteMeal, FEEDBACK_KEYS, FEEDBACK_LABELS, FEEDBACK_STYLES, setFeedbackTaste, applyFeedbackStyle, feedbackStyleOf, hasPrefs, buildPrefsRequest, parsePrefSuggestion,
} from './likes-core.js';
import { activityNamed, choicesFor, isItemKind, isKnown, itemNamed } from './likes-pick-core.js';
import { likeSources } from './likes-sources.js';
import { likesPicker } from './ui-likes-pick.js';
import { buildLikesPlaces } from './ui-likes-settings.js';

/**
 * The Likes tab on a character's profile (fork): what they like and dislike (teas, foods, activities, gifts), their favourite
 * meal, how they take feedback and a free note. Activities such as Tea Time read it, and so do the story, the phone and Buzz.
 *
 * Teas, foods, gifts and the favourite meal are picked from the world's Item Database, activities from the world's activities
 * (ui-likes-pick.js). A name the database lacks is offered to it first. What was saved before stays, with a dashed edge and a +
 * that makes the same offer.
 *
 * Only the chips are ever drawn again: the search boxes, the "add it" form, the note and the feedback lists stay the same ones,
 * so nothing typed is lost. "Suggest from lore" asks the model (the Activities connection) and shows what it found as chips to
 * keep or drop: nothing is applied silently. A card is only given a `prefs` field once something is set.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const ONE = { tea: 'a tea', food: 'a food', activity: 'an activity', gift: 'a gift' };
const SIDE = { likes: { word: 'Likes', icon: 'fa-thumbs-up', verb: 'like' }, dislikes: { word: 'Dislikes', icon: 'fa-thumbs-down', verb: 'dislike' } };

function iconButton(icon, label, onClick) {
    const b = el('button', 'snpc-pref-btn');
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(el('i', `fa-solid ${icon}`));
    b.addEventListener('click', onClick);
    return b;
}

/**
 * @param {object} char the character card (the saved object)
 * @returns {HTMLElement}
 */
export function buildLikesCard(char) {
    const card = el('div', 'snpc-likes-card');
    card.append(el('p', 'notes', 'Pick from the item database and activities. Press a box to see the list, or type to search it.'));

    const status = el('small', 'notes');
    status.setAttribute('role', 'status');
    const say = (text) => { status.textContent = text; };

    const commit = (prefs) => {
        // The field is only written once there is something in it, and dropped again when emptied.
        if (hasPrefs(prefs)) char.prefs = prefs; else delete char.prefs;
        saveSettings();
    };
    const current = () => normalizePrefs(char.prefs);

    /** Suggestions waiting for a decision: { side, category, value }; category 'meal' is the favourite meal. Not saved. */
    let pending = [];
    const settled = (s) => { pending = pending.filter(p => p !== s); };

    const add = (side, category, value) => {
        const res = addPref(char.prefs, side, category, value);
        say(res.reason && !res.changed ? res.reason : '');
        if (res.changed) commit(res.prefs);
        draw();
    };
    const setMeal = (name) => { commit(setFavoriteMeal(char.prefs, name)); say(''); draw(); };

    /** One saved value. `rename(name)` puts the database's name in its place once it was added there. */
    const chip = (kind, value, src, { side = 'likes', remove, rename, picker }) => {
        const missing = isItemKind(kind) && !isKnown(kind, value, src);
        const c = el('span', `snpc-pref-chip is-${side}${missing ? ' is-missing' : ''}`);
        c.append(el('span', '', value));
        if (missing) {
            c.title = 'Not in the item database.';
            c.append(iconButton('fa-plus', `Add ${value} to the item database`, () => picker.offer(value, '', rename)));
        }
        c.append(iconButton('fa-xmark', `Remove ${value}`, remove));
        return c;
    };
    /** One suggestion: a tick keeps it (after the offer, when the database lacks it), a cross drops it. */
    const ghost = (s, picker, keep) => {
        const c = el('span', `snpc-pref-chip is-ghost is-${s.side || 'likes'}`);
        c.append(el('span', '', `${s.value}?`),
            iconButton('fa-check', `Keep ${s.value}`, () => {
                const src = likeSources();
                const known = isItemKind(s.category) ? itemNamed(src.items, s.value)?.name : activityNamed(src.activities, s.value);
                const take = (name) => { settled(s); keep(name); };
                if (known) take(known); else if (isItemKind(s.category)) picker.offer(s.value, '', take); else { settled(s); draw(); }
            }),
            iconButton('fa-xmark', `Drop ${s.value}`, () => { settled(s); draw(); }));
        return c;
    };

    /** Each part draws its own chips; the pickers are made once. */
    const parts = [];
    const missingNote = el('small', 'notes', 'A dashed edge means the item database does not have it. It still counts; press + to add it there.');

    const draw = () => {
        const prefs = current();
        const src = likeSources();
        for (const p of parts) p(prefs, src);
        missingNote.hidden = !card.querySelector('.snpc-pref-chip.is-missing');
    };

    const rowsHost = el('div', 'snpc-likes-rows');
    for (const category of PREF_CATEGORIES) {
        const row = el('section', 'snpc-likes-row');
        row.dataset.kind = category;
        row.append(el('strong', '', PREF_LABELS[category]));
        const sides = el('div', 'snpc-likes-sides');
        for (const side of PREF_SIDES) {
            const half = el('div', `snpc-likes-side is-${side}`);
            half.dataset.side = side;
            const head = el('div', 'snpc-likes-side-head');
            head.append(el('i', `fa-solid ${SIDE[side].icon}`), el('span', '', SIDE[side].word));
            const chips = el('div', 'snpc-likes-chips');
            const picker = likesPicker({
                kind: category, label: `${PREF_LABELS[category]} they ${SIDE[side].verb}`, placeholder: `Pick ${ONE[category]}`,
                picked: () => current()[side][category], onPick: (name) => add(side, category, name),
            });
            half.append(head, chips, picker.element);
            sides.append(half);
            parts.push((prefs, src) => {
                chips.replaceChildren(
                    ...prefs[side][category].map(value => chip(category, value, src, {
                        side, picker,
                        remove: () => { commit(removePref(char.prefs, side, category, value).prefs); draw(); },
                        rename: (name) => { if (normKey(name) !== normKey(value)) commit(addPref(removePref(char.prefs, side, category, value).prefs, side, category, name).prefs); draw(); },
                    })),
                    ...pending.filter(s => s.category === category && s.side === side).map(s => ghost(s, picker, (name) => add(side, category, name))));
            });
        }
        row.append(sides);
        rowsHost.append(row);
    }

    // The favourite meal: the dish the character loves most. A cooked dish with this name is noticed in the story.
    const favWrap = el('section', 'snpc-likes-row');
    favWrap.dataset.kind = 'meal';
    const favChips = el('div', 'snpc-likes-chips');
    const favPicker = likesPicker({
        kind: 'meal', label: 'Favourite meal', placeholder: 'Pick the dish they love most',
        picked: () => [current().favoriteMeal].filter(Boolean), onPick: setMeal,
    });
    favWrap.append(el('strong', '', 'Favourite meal'), favChips, favPicker.element);
    parts.push((prefs, src) => {
        favChips.replaceChildren(
            ...(prefs.favoriteMeal ? [chip('meal', prefs.favoriteMeal, src, { picker: favPicker, remove: () => setMeal(''), rename: setMeal })] : []),
            ...pending.filter(s => s.category === 'meal').map(s => ghost(s, favPicker, setMeal)));
    });

    // How they take feedback: used when they help with a craft and the player answers their work.
    const fbWrap = el('div');
    fbWrap.style.cssText = 'margin-top:10px;';
    fbWrap.append(el('strong', '', 'How they take feedback'));
    const fbHelp = el('small', 'notes', 'When they help you craft and you answer their work, this decides what lands. Pick a style to start, then adjust any answer. Example: a proud character wants critique or nothing and hates pity.');
    fbHelp.style.display = 'block';
    fbWrap.append(fbHelp);
    const styleSel = el('select', 'text_pole');
    styleSel.setAttribute('aria-label', 'Feedback style');
    const fbRows = el('div');
    fbRows.style.cssText = 'display:flex; flex-direction:column; gap:4px; margin-top:6px;';
    const selects = {};
    const drawFeedback = () => {
        const p = current();
        styleSel.value = feedbackStyleOf(p) || '__custom';
        for (const k of FEEDBACK_KEYS) selects[k].value = p.feedback[k] || '';
    };
    styleSel.append(Object.assign(el('option'), { value: '__custom', textContent: 'Custom' }));
    for (const [id, st] of Object.entries(FEEDBACK_STYLES)) styleSel.append(Object.assign(el('option'), { value: id, textContent: st.label }));
    styleSel.addEventListener('change', () => { if (styleSel.value !== '__custom') { commit(applyFeedbackStyle(char.prefs, styleSel.value)); drawFeedback(); } });
    for (const k of FEEDBACK_KEYS) {
        const row = el('div');
        row.style.cssText = 'display:flex; gap:8px; align-items:center; justify-content:space-between;';
        row.append(el('span', '', FEEDBACK_LABELS[k]));
        const sel = el('select', 'text_pole');
        sel.setAttribute('aria-label', FEEDBACK_LABELS[k]);
        for (const [v, t] of [['', 'Neutral'], ['like', 'Likes it'], ['dislike', 'Dislikes it']]) sel.append(Object.assign(el('option'), { value: v, textContent: t }));
        sel.addEventListener('change', () => { commit(setFeedbackTaste(char.prefs, k, sel.value)); drawFeedback(); });
        selects[k] = sel;
        row.append(sel);
        fbRows.append(row);
    }
    fbWrap.append(styleSel, fbRows);
    drawFeedback();

    // The free note.
    const noteWrap = el('div');
    noteWrap.append(el('strong', '', 'Note'));
    const note = el('textarea', 'text_pole');
    note.rows = 2;
    note.maxLength = PREF_NOTE_MAX;
    note.placeholder = 'Anything else about their tastes, in your own words.';
    note.value = current().note;
    // Saved as typed; nothing is redrawn from here.
    note.addEventListener('input', () => { commit(setNote(char.prefs, note.value)); });
    noteWrap.append(note);

    // Suggest from lore.
    const suggest = el('div', 'snpc-likes-suggest');
    const go = el('button', 'menu_button', 'Suggest from lore');
    go.type = 'button';
    go.title = 'Asks the model (the Activities connection) what this character might like, from their linked lorebook entry. You choose which to keep.';
    go.addEventListener('click', async () => {
        go.disabled = true;
        say('Asking...');
        try {
            const { system, user } = buildPrefsRequest({ name: char.name, profile: profileText(char), existing: char.prefs, choices: choicesFor(likeSources()) });
            const raw = await requestOnConnection('activitiesProfileId', system, user, 800);
            const found = parsePrefSuggestion(raw);
            if (!found) { say('The model gave nothing that could be read. Try again.'); return; }
            // Suggested feedback tastes fill only the answers you have not set.
            if (Object.keys(found.feedback || {}).length) { const before = JSON.stringify(current().feedback); commit({ ...current(), feedback: { ...found.feedback, ...current().feedback } }); if (JSON.stringify(current().feedback) !== before) drawFeedback(); }
            const have = current();
            const { activities } = likeSources();
            pending = [];
            for (const side of PREF_SIDES) {
                for (const category of PREF_CATEGORIES) {
                    for (const said of found[side][category]) {
                        // An activity this world does not have cannot be kept, so it is not shown.
                        const value = isItemKind(category) ? said : activityNamed(activities, said);
                        const known = have.likes[category].concat(have.dislikes[category]).some(v => normKey(v) === normKey(value));
                        if (value && !known) pending.push({ side, category, value });
                    }
                }
            }
            if (found.favoriteMeal && !have.favoriteMeal) pending.push({ side: '', category: 'meal', value: found.favoriteMeal });
            say(pending.length ? `${pending.length} suggestion${pending.length === 1 ? '' : 's'}: tick the ones to keep.` : 'Nothing new to suggest.');
            draw();
        } catch (err) {
            console.warn('[Worldkit] suggest likes failed', err);
            say('Could not get suggestions.');
            toastr.error(`Could not get suggestions: ${err?.message || err}`, 'Worldkit');
        } finally {
            go.disabled = false;
        }
    });
    const clear = el('button', 'menu_button', 'Clear all');
    clear.type = 'button';
    clear.addEventListener('click', () => {
        if (!hasPrefs(char.prefs) && !pending.length) return;
        commit(normalizePrefs(null));
        pending = [];
        note.value = '';
        drawFeedback();
        say('Cleared.');
        draw();
    });
    suggest.append(go, clear, status);

    const places = el('section', 'snpc-likes-where');
    places.append(el('strong', '', 'Who is told'),
        el('small', 'notes', 'For every character. Tea Time and other activities use likes either way. Somebody with nothing set adds nothing.'), buildLikesPlaces({ all: true }));

    // The Tea Time and Share a Meal portrait is chosen on the Gallery tab (ui-host-portrait.js).
    card.append(rowsHost, favWrap, missingNote, fbWrap, noteWrap, suggest, places);
    draw();

    // An item added, renamed or deleted elsewhere: which chips the database has changes. Nothing typed is in the way of that.
    const onItems = () => {
        if (!card.isConnected) { eventSource.removeListener(INVENTORY_CHANGED_EVENT, onItems); return; }
        whenNotPressed(draw);
    };
    eventSource.on(INVENTORY_CHANGED_EVENT, onItems);
    return card;
}
