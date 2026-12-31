import { Popup, POPUP_TYPE } from '../../../../popup.js';
import { getContext } from '../../../../st-context.js';
import { cognitionSettings } from './cognition.js';
import { redrawWhenIdle } from './ui-edit-guard.js';
import { sentenceSpans, replaceSentence } from './cognition-sofar-core.js';
import { wordDiff, sceneFits, likelySource, excerpt, isChanged } from './cognition-record-core.js';
import {
    soFarStatus, soFarWriting, stopSoFar, writeSoFar, soFarScenes, soFarMessages, soFarOn, otherSummary, handMadeOver, fixSoFarPart, soFarStillRight,
    removeSoFarPart, dropSoFarShort, tellSoFarAgain, soFarLinks, changeSoFarLinks, undoSoFar, lastSoFarFix, soFarPreview,
} from './cognition-sofar.js';

/**
 * WorldKit Cognition: the Story record tab (fork). The story so far, scene by scene: find a scene, tap the sentence that
 * is wrong, put it right, then tick what else holds the same mistake. Every rule is in cognition-sofar-core.js and
 * cognition-record-core.js.
 *
 * What is open, typed and ticked is kept here and not in the page, so a redraw (a reply was read) takes nothing away.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function button(label, run, { icon = '', title = '', main = false, off = false } = {}) {
    const b = el('button', `menu_button snpc-cog-btn${main ? ' is-main' : ''}`);
    b.type = 'button';
    if (icon) { const i = el('i', `fa-solid ${icon}`); i.setAttribute('aria-hidden', 'true'); b.append(i); }
    b.append(el('span', '', label));
    if (title) b.title = title;
    b.disabled = off;
    b.addEventListener('click', (e) => { e.preventDefault(); run(); });
    return b;
}

const say = (kind, text) => { try { globalThis.toastr?.[kind]?.(text); } catch { /* no toasts in this page */ } };
const range = (a, b) => (a === b ? `message ${a}` : `messages ${a} to ${b}`);
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const titleOf = (s) => s.title || upper(range(s.from, s.to));

const fresh = (chatId) => ({ chatId, open: '', sort: 'story', only: 'all', q: '', short: false, messages: false, fix: null, run: '', anew: {}, scroll: 0 });
let st = fresh('');

/** The words that went in red and the new ones in green. */
function diffLine(before, after) {
    const p = el('p', 'snpc-rec-diff');
    for (const d of wordDiff(before, after)) {
        if (d.same) p.append(d.same, ' ');
        if (d.cut) p.append(el('del', '', d.cut), ' ');
        if (d.put) p.append(el('ins', '', d.put), ' ');
    }
    return p;
}

function area(value, label, onInput, rows = 3) {
    const t = el('textarea', 'text_pole');
    t.rows = rows;
    t.value = value;
    t.setAttribute('aria-label', label);
    t.addEventListener('input', () => onInput(t.value));
    return t;
}

/** A message without the scene header at its top, which the card says already. */
const withoutHeader = (text) => text.replace(/^\s*\[[^\]]*(?:\bTime\b|\u{1F4CD})[^\]]*\]\s*/u, '');

/* ---- the fix ----------------------------------------------------------------------------- */

/** `scene` is the card it opens in; `part` the part it changes (the short version has its own). index: a sentence, or -1 for all of it. */
function openFix(scene, { part = scene.id, text = scene.text, index = -1, again = '' } = {}) {
    const old = index < 0 ? text : sentenceSpans(text)[index]?.text || '';
    st.fix = { scene: scene.id, part, whole: text, index, old, value: again || old, again: Boolean(again), step: 'write', focus: true };
}

async function saveFix(ctx, value) {
    const f = st.fix;
    const text = f.index < 0 ? value : replaceSentence(f.whole, f.index, value);
    if (!text.trim()) { say('warning', 'That is all this scene says. Use Take this scene out to remove it.'); return; }
    if (text === f.whole && !f.again) { st.fix = null; ctx.redraw(); return; }
    let keepHand = false;
    if (f.part === f.scene && text !== f.whole && handMadeOver(f.part)) {
        keepHand = !(await Popup.show.confirm('Replace your short version?', 'You changed the short version that is sent for this scene by hand. Set it aside, and a new one is written from your fix. Keep it, and the story goes on reading your short version, whatever the full scene says.', { okButton: 'Set it aside', cancelButton: 'Keep it' }));
    }
    // The scene may have been written again, or taken out, while this was open.
    const now = soFarScenes().find(s => s.id === f.scene);
    const have = f.part === f.scene ? now?.text : now?.short?.id === f.part ? now.short.text : null;
    if (have !== f.whole) { say('warning', 'This scene changed while you were writing, so nothing was saved. Open it again.'); st.fix = null; ctx.redraw(); return; }
    if (!fixSoFarPart(f.part, text, { keepHand, again: f.again })) { st.fix = null; ctx.redraw(); return; }
    // A fix to the short version alone would come back from the full scenes, so they are looked through as closely.
    const own = f.part === f.scene ? [] : soFarScenes().filter(s => s.from >= now.short.from && s.to <= now.short.to).map(s => s.id);
    const { list, more } = soFarLinks(f.part, f.old, value, own);
    st.fix = { ...f, step: 'links', value, list: list.map(x => ({ ...x, fields: x.fields.map(y => ({ ...y })) })), more, keepHand: keepHand || f.part !== f.scene };
    ctx.redraw();
}

function writeBox(ctx, scene) {
    const f = st.fix;
    const box = el('div', 'snpc-rec-box');
    box.append(el('b', 'snpc-rec-box-title', f.again ? 'Written again from the messages' : f.part !== f.scene ? 'Edit the short version' : f.index < 0 ? 'Edit the whole scene' : 'Fix this sentence'));
    if (f.index >= 0) {
        const from = likelySource(f.old, soFarMessages(scene.ids));
        if (from) {
            const q = el('div', 'snpc-rec-quote');
            q.append(el('small', '', `Most likely from message ${from.id}, ${from.speaker}`), el('div', '', excerpt(withoutHeader(from.text), f.old)));
            box.append(q);
        }
    }
    if (f.again) box.append(diffLine(f.old, f.value));
    const label = f.again ? 'The new words. You can still change them.' : 'What the record should say';
    box.append(el('small', 'snpc-rec-label', label));
    const t = area(f.value, label, (v) => { f.value = v; }, f.index < 0 ? 8 : 3);
    t.classList.add('snpc-rec-write');
    const row = el('div', 'snpc-cog-actions');
    row.append(button(f.again ? 'Use the new one' : 'Save the fix', () => saveFix(ctx, f.value.trim()), { icon: 'fa-check', main: true }));
    if (f.index >= 0) row.append(button('Take it out', () => saveFix(ctx, ''), { icon: 'fa-scissors', title: 'Takes this sentence out of the record.' }));
    row.append(button(f.again ? 'Keep the old one' : 'Cancel', () => { st.fix = null; ctx.redraw(); }));
    box.append(t, row);
    return box;
}

function linkRow(ctx, x) {
    const row = el('div', 'snpc-rec-link');
    const tick = el('input');
    tick.type = 'checkbox';
    tick.checked = x.on;
    tick.disabled = !isChanged(x);
    const id = `snpc-rec-${x.kind}-${x.id}`;
    tick.id = id;
    tick.addEventListener('change', () => { x.on = tick.checked; count(row); });
    const main = el('div');
    const where = x.kind === 'record' ? soFarScenes().find(s => s.id === x.part) : null;
    const name = el('label', '', where ? `${x.label}: ${titleOf(where)}` : `${x.label}${x.who ? `: ${x.who}` : ''}`);
    name.htmlFor = id;
    main.append(name);
    if (x.edit) {
        for (const f of x.fields) main.append(area(f.to, `New words for ${x.label}`, (v) => { f.to = v; x.on = isChanged(x); tick.disabled = !x.on; tick.checked = x.on; count(row); }, 2));
    } else for (const f of x.fields) if (f.to !== f.text || !isChanged(x)) main.append(f.to === f.text ? el('p', 'snpc-rec-diff', f.text) : diffLine(f.text, f.to));
    const why = [
        x.kind === 'record' ? (x.near ? 'In the scenes you are fixing.' : 'In another scene.') : x.message !== null ? `Read from message ${x.message}, in this scene.` : 'Uses the same words.',
        x.misplaced ? `It is kept under ${x.who}. New words do not move it to someone else: open it to do that, or to delete it.` : '',
        x.kind === 'knowledge' ? 'Someone may be wrong on purpose, so this starts unticked.' : '',
        x.hand ? 'You wrote or changed this one yourself.' : '',
    ].filter(Boolean).join(' ');
    main.append(el('small', 'notes', why));
    const acts = el('div', 'snpc-cog-actions');
    if (!x.edit) acts.append(button('Change the wording', () => { x.edit = true; ctx.redraw(); }, { icon: 'fa-pen' }));
    if (x.kind !== 'record') acts.append(button('Open it', () => ctx.openRecord(x), { icon: 'fa-arrow-up-right-from-square', title: 'Goes to it on its own tab. Your fix is saved already.' }));
    main.append(acts);
    row.append(tick, main);
    return row;
}

function undoButton(ctx, label = 'Undo') {
    return button(label, () => {
        const r = undoSoFar();
        st.fix = null;
        if (!r.ok) say('warning', 'Some of it changed since, so that part was left as it is.');
        ctx.redraw();
    }, { icon: 'fa-rotate-left' });
}

const ticked = () => st.fix.list.filter(x => x.on && isChanged(x));
/** Brings the button's number in line, without drawing the rest again. */
function count(from) {
    const b = from.closest('.snpc-rec-box')?.querySelector('.snpc-rec-apply');
    if (!b) return;
    const n = ticked().length;
    b.disabled = !n;
    b.querySelector('span').textContent = n ? `Change the ${n} ticked` : 'Change the ticked ones';
}

function linksBox(ctx) {
    const f = st.fix;
    const box = el('div', 'snpc-rec-box');
    box.append(el('b', 'snpc-rec-box-title', f.list.length ? 'Saved. Also check these' : 'Saved'));
    if (!f.list.length) {
        box.append(el('p', 'notes', 'Nothing else in this chat seems to tell of it.'), el('div', 'snpc-cog-actions'));
        box.lastChild.append(button('Done', () => { st.fix = null; ctx.redraw(); }), undoButton(ctx, 'Undo the fix'));
        return box;
    }
    if (f.index >= 0) box.append(f.value ? diffLine(f.old, f.value) : diffLine(f.old, ''));
    box.append(el('p', 'notes', 'These are kept apart from the record and may hold the same mistake. Untick what should stay: nothing changes until you press the button below.'));
    const near = f.list.filter(x => x.near);
    const far = f.list.filter(x => !x.near);
    near.forEach(x => box.append(linkRow(ctx, x)));
    if (far.length) {
        const more = el('details', 'snpc-rec-more');
        more.open = !near.length || Boolean(f.far);
        more.addEventListener('toggle', () => { f.far = more.open; });
        more.append(el('summary', '', `From other scenes (${far.length}${f.more ? ` of ${far.length + f.more}` : ''})`), ...far.map(x => linkRow(ctx, x)));
        box.append(more);
    }
    const row = el('div', 'snpc-cog-actions');
    const apply = button('Change the ticked ones', () => {
        const want = ticked();
        const n = changeSoFarLinks(want, { keepHand: f.keepHand });
        if (n < want.length) say('warning', `${want.length - n} of them changed meanwhile and were left alone.`);
        st.fix = null;
        ctx.redraw();
    }, { icon: 'fa-check', main: true });
    apply.classList.add('snpc-rec-apply');
    row.append(apply, button('Leave them all', () => { st.fix = null; ctx.redraw(); }), undoButton(ctx, 'Undo the fix'));
    box.append(row);
    count(apply);
    return box;
}

const fixBox = (ctx, scene) => (st.fix.step === 'write' ? writeBox(ctx, scene) : linksBox(ctx));

/* ---- one scene --------------------------------------------------------------------------- */

async function again(ctx, scene) {
    st.run = 'Writing this scene again…';
    ctx.redraw();
    const chatId = st.chatId;
    const r = await tellSoFarAgain(scene.id);
    if (st.chatId !== chatId) return;
    st.run = r.text ? '' : `This scene was not written again: ${r.why}.`;
    if (r.text) {
        // Shown at once only where it was asked for: another scene may be open by now, with a fix being typed in it.
        if (st.open === scene.id && !st.fix) openFix(scene, { again: r.text });
        else { st.anew[scene.id] = r.text; st.run = `${titleOf(scene)} is written again. Open it to see the new words.`; }
    }
    later(ctx);
}

/** Draws again after work that ran by itself: whoever is typing goes on typing, and the drawing follows. */
const later = (ctx) => redrawWhenIdle(ctx.view, ctx.redraw);

function told(scene, text, part) {
    const p = el('p', 'snpc-rec-told');
    sentenceSpans(text).forEach((s, index) => {
        const on = st.fix?.part === part && st.fix.index === index && st.fix.step === 'write';
        const b = el('button', `snpc-rec-sentence${on ? ' is-on' : ''}`, s.text);
        b.type = 'button';
        b.title = 'Fix this sentence';
        b.dataset.index = String(index);
        p.append(b, ' ');
    });
    return p;
}

function shortBox(ctx, scene) {
    const s = scene.short;
    const box = el('div', 'snpc-rec-quote');
    if (s.line) {
        box.append(el('small', '', s.shared > 1 ? `What is sent for this scene and the ${s.shared - 1} next to it on the same day${s.hand ? ', changed by you' : ''}. The full scene is kept.` : `What is sent for this scene${s.hand ? ', changed by you' : ''}. The full scene is kept.`), el('p', 'snpc-rec-told', s.line));
        box.append(el('small', 'notes', `It is one line of the short version of ${range(s.from, s.to)}; Edit it changes that whole short version.`));
    } else box.append(el('small', '', `The short version of ${range(s.from, s.to)}${s.hand ? ', changed by you' : ''}. This is what is sent; the full scenes are kept.`), el('p', 'snpc-rec-told', s.text));
    const row = el('div', 'snpc-cog-actions');
    row.append(
        button('Write it again', () => { dropSoFarShort(s.id); st.fix = null; ctx.redraw(); }, { icon: 'fa-rotate', title: 'Sets it aside. The full scenes are sent until a new one is written from them, in a moment.' }),
        button('Edit it', () => { openFix(scene, { part: s.id, text: s.text }); ctx.redraw(); }, { icon: 'fa-pen', title: 'If the full scene is wrong as well, fix that one: a new short version is then written from it.' }),
    );
    box.append(row);
    return box;
}

function sceneCard(ctx, scene) {
    const open = st.open === scene.id;
    const card = el('div', `snpc-rec-scene${open ? ' is-open' : ''}`);
    card.dataset.scene = scene.id;
    const head = el('button', 'snpc-rec-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', String(open));
    const byNumber = st.sort === 'new' || !scene.title;
    head.append(el('b', '', byNumber ? upper(range(scene.from, scene.to)) : scene.title), el('small', '', [byNumber ? scene.title : '', scene.date, byNumber ? '' : range(scene.from, scene.to)].filter(Boolean).join(', ')));
    const tags = el('span', 'snpc-rec-tags');
    if (scene.edited.length) tags.append(el('span', 'snpc-rec-tag is-look', `${scene.edited.length === 1 ? `Message ${scene.edited[0]} was` : `Messages ${scene.edited.join(', ')} were`} edited after this was written`));
    if (scene.hand) tags.append(el('span', 'snpc-rec-tag is-fixed', 'Fixed by you'));
    if (scene.short) tags.append(el('span', 'snpc-rec-tag', 'Sent as a short version'));
    if (tags.childNodes.length) head.append(tags);
    head.addEventListener('click', () => { st.open = open ? '' : scene.id; st.fix = null; st.short = false; st.messages = false; st.scroll = 0; ctx.redraw(); });
    card.append(head);
    if (!open) return card;

    const body = el('div', 'snpc-rec-body');
    body.append(el('small', 'notes', 'Tap a sentence to fix it.'));
    const text = told(scene, scene.text, scene.id);
    text.addEventListener('click', (e) => {
        const b = e.target.closest('.snpc-rec-sentence');
        if (!b) return;
        openFix(scene, { index: Number(b.dataset.index) });
        ctx.redraw();
    });
    body.append(text);
    const busy = Boolean(soFarWriting());
    if (st.fix?.scene === scene.id) body.append(fixBox(ctx, scene));
    else {
        const row = el('div', 'snpc-cog-actions');
        const anew = st.anew[scene.id];
        if (anew) row.append(button('See the new words', () => { delete st.anew[scene.id]; st.run = ''; openFix(scene, { again: anew }); ctx.redraw(); }, { icon: 'fa-eye', main: true, title: 'This scene was written again. You see the new words next to the old ones before anything changes.' }));
        row.append(button('Write this again from the messages', () => again(ctx, scene), { icon: 'fa-rotate', main: scene.edited.length > 0 && !anew, off: busy, title: 'One request. You see the new words next to the old ones before anything changes.' }));
        if (scene.edited.length) row.append(button('It is still right', () => { soFarStillRight(scene.id); ctx.redraw(); }, { icon: 'fa-check', title: 'The edit changed nothing this scene tells.' }));
        row.append(button('Edit the whole scene', () => { openFix(scene); ctx.redraw(); }, { icon: 'fa-pen' }));
        if (scene.short) row.append(button(st.short ? 'Hide the short version' : 'Show the short version', () => { st.short = !st.short; ctx.redraw(); }, { icon: 'fa-compress' }));
        row.append(button(st.messages ? 'Hide the messages' : 'Read the messages', () => { st.messages = !st.messages; st.scroll = 0; ctx.redraw(); }, { icon: 'fa-comments' }));
        row.append(button('Take this scene out', async () => {
            const ok = await Popup.show.confirm('Take this scene out of the record?', 'Its messages are sent word for word again, until this scene is written anew. The chat itself stays as it is.');
            if (ok) { removeSoFarPart(scene.id); st.open = ''; ctx.redraw(); }
        }, { icon: 'fa-trash', off: busy }));
        body.append(row);
        if (st.short && scene.short) body.append(shortBox(ctx, scene));
        if (st.messages) {
            const list = el('div', 'snpc-rec-messages');
            for (const m of soFarMessages(scene.ids)) {
                const q = el('div', 'snpc-rec-quote');
                q.append(el('small', '', `Message ${m.id}, ${m.speaker}${scene.edited.includes(m.id) ? ', edited since' : ''}`), el('div', 'snpc-rec-message', m.text));
                list.append(q);
            }
            list.addEventListener('scroll', () => { st.scroll = list.scrollTop; });
            body.append(list);
        }
    }
    card.append(body);
    return card;
}

/* ---- the tab ----------------------------------------------------------------------------- */

const FILTERS = [
    ['all', () => 'All', () => true],
    ['look', (n) => `Needs a look (${n})`, s => s.edited.length > 0],
    ['fixed', (n) => `Fixed by you (${n})`, s => s.hand || s.short?.hand],
];

function drawList(ctx, list, scenes) {
    const fits = FILTERS.find(f => f[0] === st.only)?.[2] || (() => true);
    // The scene being fixed stays, whatever is filtered: its box holds what was typed.
    const left = scenes.filter(s => st.fix?.scene === s.id || (fits(s) && sceneFits({ ...s, title: titleOf(s) }, st.q)));
    if (st.sort === 'new') left.reverse();
    list.replaceChildren(...left.map(s => sceneCard(ctx, s)));
    if (!left.length && scenes.length) list.append(el('p', 'notes', st.q ? 'No scene fits that. Try another word, or a message number.' : 'No scene here.'));
}

function writeRow(ctx, s) {
    const row = el('div', 'snpc-cog-actions');
    const busy = soFarWriting();
    if (busy) row.append(button('Stop', () => { stopSoFar(); st.run = 'Stopping after this one…'; ctx.redraw(); }, { icon: 'fa-stop' }));
    else if (s.due || s.short) {
        row.append(button(s.due ? `Catch up: ${s.due === 1 ? '1 scene' : `about ${s.due} scenes`} to write` : 'Write the short version now', async () => {
            if (s.conn.ok && s.conn.remote && s.due > 5) {
                const ok = await Popup.show.confirm('Catch up on an online API?', `This writes about ${s.due} scenes on ${s.conn.name}, one request each, and some more to shorten the oldest. That can cost money and count toward its limits. Stop keeps what is written.`);
                if (!ok) return;
            }
            const chatId = st.chatId;
            const r = await writeSoFar({ onProgress: (done, total) => { if (st.chatId === chatId) st.run = `Writing: ${done} of about ${total} scenes.`; } });
            if (st.chatId !== chatId) return;
            const did = [r.written ? `Wrote ${r.written} ${r.written === 1 ? 'scene' : 'scenes'}` : '', r.folded ? `${r.written ? 'shortened' : 'Shortened'} the older ones` : ''].filter(Boolean).join(' and ');
            st.run = r.why === 'stopped' ? `${did || 'Nothing written'}. Stopped.` : r.why ? `${did ? `${did}. ` : ''}It stopped: ${r.why}.` : did ? `${did}.` : 'Nothing is due yet.';
            later(ctx);
        }, { icon: 'fa-pen-nib', main: Boolean(s.due), off: !soFarOn() || !s.conn.ok, title: 'Writes what is due, oldest first. Stop keeps what is written.' }));
    }
    row.append(button('Settings', ctx.openSettings, { icon: 'fa-gear', title: 'Opens Story record settings, further up this page.' }));
    return row;
}

const LAYER_NAMES = ['Full scenes', 'Scene lines', 'Days'];
const n = (x) => Number(x || 0).toLocaleString('en-US');

/** How the context is used: what the last reply sent, each layer of the record, and where it goes. */
function usageBox(s) {
    const box = el('div', 'snpc-rec-usage');
    box.setAttribute('role', 'status');
    const last = s.last;
    box.append(el('p', '', last
        ? `Last reply: ${n(last.whole)} ${last.whole === 1 ? 'message' : 'messages'} sent word for word (about ${n(last.tokens)} tokens)${last.leftOut ? `, ${n(last.leftOut)} older ones left out` : ''}${last.hidden ? `, ${n(last.hidden)} hidden in the chat` : ''}${last.record ? `, and the record took about ${n(last.record)} tokens` : ''}. SillyTavern may still cut the oldest of these to fit its context.`
        : 'After the next reply, this says how many messages went word for word, how many were left out, and how much the record took.'));
    if (s.layers?.length) {
        box.append(el('p', 'notes', s.layers.map(l => `${LAYER_NAMES[Math.min(l.level, 2)]}${l.level > 2 ? ` (layer ${l.level})` : ''}: ${n(l.entries)} ${l.entries === 1 ? 'entry' : 'entries'}, about ${n(l.tokens)} tokens`).join(' · ')));
    }
    if (s.where === 'macro') box.append(el('p', 'notes', 'It is sent only where {{cognition_record}} is in your prompt.'));
    const row = el('div', 'snpc-cog-actions');
    row.append(button('See what is sent', () => {
        const text = soFarPreview();
        const pre = el('pre', 'snpc-rec-preview', text || 'Nothing is sent yet.');
        new Popup(pre, POPUP_TYPE.TEXT, '', { okButton: 'Close', wide: true }).show();
    }, { icon: 'fa-eye', title: 'Shows the record exactly as {{cognition_record}} gives it, and as the next reply sends it.' }));
    box.append(row);
    return box;
}

/** Draws the tab. ctx: { redraw, openSettings, openRecord }. */
export function renderRecord(body, ctx) {
    const chatId = String(getContext()?.chatId || '');
    if (st.chatId !== chatId) st = fresh(chatId);
    const s = soFarStatus();
    if (!s) return;
    const scenes = soFarScenes();
    if (st.fix && !scenes.some(x => x.id === st.fix.scene)) st.fix = null;
    const box = el('div', 'snpc-rec');
    body.append(box);

    const on = soFarOn();
    if (!on) box.append(el('p', 'snpc-rec-note', scenes.length ? 'Story record is off, so none of this is sent. Switch on Write And Send It in its settings.' : 'Story record is off. Switch on Write And Send It in its settings, and a running account of the chat is written, scene by scene, and sent in place of the older messages.'));
    else {
        const other = otherSummary();
        if (other) box.append(el('p', 'snpc-rec-note', `${other} sends its own summary of this chat too, so the story goes twice. Switch one of them off.`));
        if (!s.conn.ok) box.append(el('p', 'snpc-rec-note', s.conn.why));
    }
    const left = s.messages - s.covered;
    if (scenes.length) {
        const cover = el('div', 'snpc-rec-cover');
        const a = el('div', '');
        a.style.flexGrow = String(Math.max(1, s.covered));
        a.append(el('b', '', `${s.covered} ${s.covered === 1 ? 'message' : 'messages'}`), el('span', '', on ? `In the record, about ${s.tokens} tokens` : 'In the record'));
        const b = el('div', '');
        b.style.flexGrow = String(Math.max(1, left));
        b.append(el('b', '', `${left} ${left === 1 ? 'message' : 'messages'}`), el('span', '', 'Sent word for word'));
        cover.append(a, b);
        box.append(cover);
        if (on) box.append(usageBox(s));
        if (!cognitionSettings().soFar.leaveOut && on) box.append(el('p', 'notes', 'Leave Out Older Messages is off, so the messages in the record are sent as well.'));
    } else if (on) box.append(el('p', 'notes', s.due ? 'Nothing is written for this chat yet.' : 'Nothing is written yet: the whole chat is still among the newest messages, which are sent word for word.'));
    const busy = Boolean(soFarWriting());
    const words = [
        on && s.short && !busy && !s.why ? 'The older scenes are over their room, so a short version is due. Until then the full scenes are sent.' : '',
        st.run || (busy ? 'Writing…' : s.why && on ? `The last time it stopped: ${s.why}.` : ''),
    ].filter(Boolean).join(' ');
    if (words) { const p = el('p', 'notes', words); p.setAttribute('role', 'status'); box.append(p); }
    box.append(writeRow(ctx, s));
    if (!busy && st.run === 'Stopping after this one…') st.run = '';

    if (scenes.length) {
        const find = el('div', 'snpc-rec-find');
        const jump = el('select', 'text_pole');
        jump.append(new Option('Pick a scene', ''));
        for (const x of scenes) jump.append(new Option(`${x.title ? `${x.title}, ` : ''}${x.title ? range(x.from, x.to) : upper(range(x.from, x.to))}${x.edited.length ? ' (needs a look)' : ''}`, x.id));
        jump.addEventListener('change', () => {
            if (!jump.value) return;
            Object.assign(st, { open: jump.value, only: 'all', q: '', fix: null, short: false, messages: false, scroll: 0 });
            ctx.redraw();
            show(ctx, `[data-scene="${CSS.escape(st.open)}"]`, 'start');
        });
        const q = el('input', 'text_pole');
        q.type = 'search';
        q.placeholder = 'A name, a thing, or 17';
        q.value = st.q;
        const list = el('div', 'snpc-rec-list');
        q.addEventListener('input', () => { st.q = q.value; drawList(ctx, list, scenes); });
        const field = (label, input) => { const l = el('label', 'snpc-rec-field'); l.append(el('span', '', label), input); return l; };
        find.append(field('Jump to a scene', jump), field('Find a word or a message number', q));
        const pills = el('div', 'snpc-cog-actions');
        for (const [id, label, test] of FILTERS) {
            const b = button(label(scenes.filter(test).length), () => { st.only = id; ctx.redraw(); });
            b.setAttribute('aria-pressed', String(st.only === id));
            pills.append(b);
        }
        pills.append(button(st.sort === 'new' ? 'Sort by scene' : 'Sort by newest message', () => { st.sort = st.sort === 'new' ? 'story' : 'new'; ctx.redraw(); }, { icon: 'fa-arrow-down-wide-short' }));
        box.append(find, pills, list);
        drawList(ctx, list, scenes);
    }

    // The messages being read stay where they were, once they are on the page.
    if (st.scroll) queueMicrotask(() => { const list = box.querySelector('.snpc-rec-messages'); if (list) list.scrollTop = st.scroll; });

    // While a fix is open its own box has the undo; a bar over it would only be in the way.
    const last = lastSoFarFix();
    if (last && !st.fix) {
        const bar = el('div', 'snpc-rec-undo');
        bar.setAttribute('role', 'status');
        bar.append(el('span', '', last), undoButton(ctx));
        box.append(bar);
    }
    if (st.fix?.focus) {
        st.fix.focus = false;
        show(ctx, '.snpc-rec-box', 'nearest', true);
    }
}

/** Brings something of the tab into view once it is on the page. */
function show(ctx, selector, block, focus = false) {
    setTimeout(() => {
        const node = ctx.view.querySelector(selector);
        node?.scrollIntoView({ block });
        // A finger would get the keyboard over what it has not read yet.
        if (focus && globalThis.matchMedia?.('(pointer: fine)').matches) node?.querySelector('.snpc-rec-write')?.focus({ preventScroll: true });
    }, 0);
}

/** How many scenes need a look, for the tab's label. */
export const scenesToLookAt = () => soFarScenes().filter(s => s.edited.length).length;

/** Opens the scene of the record that tells of these messages, the next time the tab is drawn. False when none does yet. */
export function openRecordAt(from, until = from) {
    const chatId = String(getContext()?.chatId || '');
    if (st.chatId !== chatId) st = fresh(chatId);
    const scenes = soFarScenes();
    const scene = scenes.find(s => s.from <= until && s.to >= until) || scenes.find(s => s.from <= until && s.to >= from);
    if (!scene || st.fix) return false;
    Object.assign(st, { open: scene.id, only: 'all', q: '', short: false, messages: false, scroll: 0 });
    return true;
}
