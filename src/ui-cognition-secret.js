import { Popup } from '../../../../popup.js';
import { getContext } from '../../../../st-context.js';
import { ensurePerson, personKey, personOf, kinLabel, kinNames, relativesOf } from './cognition-kin-core.js';
import { canonWorld, cardsOf, chatCopyState } from './cognition-kin.js';
import { changeCanon } from './ui-cognition-kin.js';
import { personPicker } from './ui-cognition-pick.js';
import { isUnlisted } from './cognition-pick-core.js';
import { SECRET_RELS, secretRelLabel, secretRelId, secretSides, secretBetween, setSecret, openSecret, removeSecret, canUnmake, allSecrets, openLine, truthLine } from './cognition-kin-secret-core.js';

/**
 * WorldKit Cognition: the Secret relationship panel on the Family tree tab (fork). One short
 * panel for any two people: who, what they really are to each other, who knows. Everyone is
 * picked, from chips, the tree or a search. It opens filled in when the two already have a secret,
 * so changing one is the same as making one.
 *
 * What is picked is kept in `draft`, outside the page, so a redraw never loses it. The rules are
 * in cognition-kin-secret-core.js.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function press(icon, text, title, run, extra = '') {
    const b = el('button', `menu_button snpc-cog-btn${extra ? ` ${extra}` : ''}`);
    b.type = 'button';
    if (title) b.title = title;
    if (icon) b.append(el('i', `fa-solid ${icon}`));
    if (text) b.append(el('span', '', text));
    b.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try { await run(); } catch (err) { globalThis.toastr?.error(String(err?.message || err), 'WorldKit'); }
    });
    return b;
}

/** The panel's picks while it is open: { a, b, is, through, knownBy, cover, names, more, said, typed, tree }.
 *  typed: a name half typed in a search; tree: which tree it is about. */
let draft = null;

/** Which tree is open: a chat can have one of its own, and then what is picked in it says nothing about another. */
const treeOpen = () => (chatCopyState().state === 'on' ? String(getContext()?.chatId ?? '') : '');

/** Another tree is open now: the same two people, as far as it has them, with what they are to each other there. */
function followTree() {
    if (!draft || draft.tree === treeOpen()) return;
    const here = (key) => (key && (personOf(canonWorld(''), key) || draft.names[key] || cardsOf('').some(c => personKey(c.id, c.name) === key)) ? key : '');
    openSecretPanel(here(draft.a), here(draft.b));
}

/** Whether the panel on the screen was drawn for another tree; then nothing is changed, and it is drawn again for this one. */
function outOfDate(on) {
    if (draft?.tree === treeOpen()) return false;
    if (draft) globalThis.toastr?.warning('Another chat with a tree of its own was opened meanwhile, so nothing was changed.', 'WorldKit');
    on.redraw();
    return true;
}

export const secretOpen = () => Boolean(draft);
export const secretPeople = () => (draft ? [draft.a, draft.b].filter(Boolean) : []);
export function closeSecret() { draft = null; }

/** Opens the panel for one person, two, or nobody yet. */
export function openSecretPanel(a = '', b = '') {
    draft = { a: '', b: '', is: null, through: '', knownBy: null, cover: '', names: draft?.names || {}, more: false, said: '', typed: null, tree: treeOpen() };
    setPerson('a', a);
    setPerson('b', b);
}

const nameless = (key) => Boolean(personOf(canonWorld(''), key)?.unknown);

/** Someone pressed in the tree while the panel is open. */
export function pickForSecret(key) {
    if (!draft || draft.a === key || draft.b === key) return;
    if (nameless(key)) { draft.said = 'Nobody knows who that is yet. Close this and press them to say who it is first.'; return; }
    setPerson(draft.a ? 'b' : 'a', key);
}

function setPerson(side, value) {
    let key = value || '';
    if (isUnlisted(key)) {
        const name = key.slice(key.indexOf(':') + 1).trim();
        key = kinNames(canonWorld(''), cardsOf('')).keyOf(name) || personKey('', name);
        draft.names[key] = name;
    }
    if (key && nameless(key)) key = '';
    if (key && key === draft[side === 'a' ? 'b' : 'a']) { draft.said = 'Pick two different people.'; return; }
    draft[side] = key;
    draft.said = '';
    draft.typed = null;
    // The two they are now decide the rest: what is there already, or the two of them knowing.
    const had = draft.a && draft.b ? secretBetween(canonWorld(''), draft.a, draft.b) : null;
    draft.is = had?.r ? 'now' : null;
    draft.through = '';
    draft.knownBy = had?.secret ? [...had.secret.knownBy] : null;
    draft.cover = had?.secret?.cover || '';
}

/** Puts someone picked into a world record, if they are not in it. Their key there. */
function into(r, key) {
    if (personOf(r, key)) return key;
    const card = cardsOf('').find(c => personKey(c.id, c.name) === key);
    const p = card ? ensurePerson(r, { id: card.id, name: card.name }) : draft.names[key] ? ensurePerson(r, { name: draft.names[key] }) : null;
    return p?.key || '';
}

const knowers = () => draft.knownBy || [draft.a, draft.b];

/** Applies what is picked to `r`. { ok, said }. */
function apply(r) {
    const [a, b] = [into(r, draft.a), into(r, draft.b)];
    const knownBy = knowers().map(k => into(r, k)).filter(Boolean);
    return setSecret(r, { a, b, is: draft.is === 'now' ? '' : draft.is, through: draft.through, knownBy, cover: draft.cover }, kinNames(r, cardsOf('')).nameOf);
}

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/**
 * The panel.
 * @param {{ people: object[], first: string[], nameOf: Function }} source Who can be picked, by person key.
 * @param {{ redraw: () => void, done: (key: string, said: string) => void, face: (key: string) => Element }} on
 */
export function secretPanel(source, on) {
    const box = el('div', 'snpc-ft-secret-panel');
    followTree();
    const world = canonWorld('');
    const cards = cardsOf('');
    const names = kinNames(world, cards);
    const nameOf = (k) => names.nameOf(k) || cards.find(c => personKey(c.id, c.name) === k)?.name || draft?.names[k] || '';
    const from = { ...source, people: source.people.filter(p => !personOf(world, p.id)?.unknown), nameOf };

    const chip = (text, picked, run, face = null) => {
        const c = el('button', `snpc-ft-choice${picked ? ' is-on' : ''}`);
        c.type = 'button';
        c.setAttribute('aria-pressed', String(Boolean(picked)));
        if (face) c.append(face);
        c.append(el('span', '', text));
        c.addEventListener('click', (e) => { e.preventDefault(); run(); draw(); });
        return c;
    };
    /** A name half typed in a search stays through a redraw. */
    const keepTyped = (picker, where) => {
        const input = picker.querySelector('input[type=search]');
        if (input && draft.typed?.where === where) input.value = draft.typed.text;
        input?.addEventListener('input', () => { if (draft) draft.typed = input.value ? { where, text: input.value } : null; });
        return picker;
    };
    const near = (key) => (personOf(world, key) ? relativesOf(world, key).sort((x, y) => Number(y.rel === 'partner') - Number(x.rel === 'partner')).map(r => r.key) : []).filter(k => !personOf(world, k)?.unknown);

    const draw = () => {
        if (!draft) return;
        box.replaceChildren();
        const { a, b } = draft;
        const now = a && b ? secretBetween(world, a, b) : { r: null, secret: null };
        const head = el('div', 'snpc-ft-side-head');
        head.append(el('h4', 'snpc-ft-side-title', now.secret ? 'Change this secret' : 'Secret relationship'),
            press('fa-xmark', '', 'Close without saving', () => { draft = null; on.redraw(); }));
        box.append(head);

        // Who.
        const pair = el('div', 'snpc-ft-secret-pair');
        for (const side of ['a', 'b']) {
            const key = draft[side];
            if (key) {
                const c = el('button', 'snpc-ft-choice is-on');
                c.type = 'button';
                c.title = `Pick someone other than ${nameOf(key)}`;
                c.append(on.face(key), el('span', '', nameOf(key)), el('i', 'fa-solid fa-xmark'));
                c.addEventListener('click', () => { setPerson(side, ''); on.redraw(); });
                pair.append(c);
            }
        }
        if (a || b) box.append(pair);
        if (!a || !b) {
            const side = a ? 'b' : 'a';
            const other = a || b;
            box.append(el('p', 'notes', other ? `Who has a secret with ${nameOf(other)}? Press them in the tree, or pick here.` : 'Whose secret is it? Press them in the tree, or pick here.'));
            const quick = [...new Set([...(from.first || []), ...(other ? near(other) : world.people.filter(p => !p.unknown).map(p => p.key))])].filter(k => k !== other && nameOf(k)).slice(0, 8);
            const row = el('div', 'snpc-ft-choices');
            for (const k of quick) {
                const c = chip(nameOf(k), false, () => {}, on.face(k));
                c.addEventListener('click', () => { setPerson(side, k); on.redraw(); });
                row.append(c);
            }
            if (quick.length) box.append(row);
            box.append(keepTyped(personPicker({ ...from, people: from.people.filter(p => p.id !== other) }, '', {
                allowUnlisted: true, blank: '', placeholder: 'Someone else: type a name…', onChange: (v) => { if (v) { setPerson(side, v); on.redraw(); } },
            }), 'who'));
            if (draft.said) box.append(el('p', 'notes snpc-ft-secret-said', draft.said));
            return;
        }

        // What they really are.
        const words = personOf(world, b)?.words || 'n';
        box.append(el('div', 'snpc-kin-gen-title', `What is ${nameOf(b)} to ${nameOf(a)}, really?`));
        const rels = el('div', 'snpc-ft-choices');
        const have = secretRelId(now.r);
        if (now.r) rels.append(chip(have ? secretRelLabel(have, words) : kinLabel(now.r, words), draft.is === 'now', () => { draft.is = 'now'; }));
        for (const x of SECRET_RELS) {
            if (x.id === have || !(x.first || draft.more || draft.is === x.id)) continue;
            rels.append(chip(secretRelLabel(x.id, words), draft.is === x.id, () => { draft.is = x.id; draft.through = ''; }));
        }
        if (!draft.more) rels.append(chip('More…', false, () => { draft.more = true; }));
        box.append(rels);
        const sides = draft.is && draft.is !== 'now' ? secretSides(world, a, b, draft.is) : [];
        if (sides.length > 1) {
            const row = el('div', 'snpc-ft-choices');
            row.append(el('span', 'notes', 'Through'));
            const at = draft.through || sides[0].key;
            for (const s of sides) row.append(chip(personOf(world, s.key)?.unknown ? 'someone unknown' : nameOf(s.key), at === s.key, () => { draft.through = s.key; }));
            box.append(row);
        }

        // Who knows.
        box.append(el('div', 'snpc-kin-gen-title', 'Who knows?'));
        const who = el('div', 'snpc-ft-choices');
        const known = knowers();
        // The closest of each, turn about: partners come first, then parents and children.
        const [kinA, kinB] = [near(a), near(b)];
        const offer = [...new Set([a, b, ...known, ...Array.from({ length: Math.max(kinA.length, kinB.length) }, (_, i) => [kinA[i], kinB[i]]).flat()])].filter(k => k && nameOf(k));
        const shown = offer.filter((k, i) => i < 7 || known.includes(k));
        for (const k of shown) {
            who.append(chip(nameOf(k), known.includes(k), () => { draft.knownBy = known.includes(k) ? known.filter(x => x !== k) : [...known, k]; }));
        }
        box.append(who, keepTyped(personPicker({ ...from, people: from.people.filter(p => !known.includes(p.id)) }, '', {
            allowUnlisted: true, blank: '', placeholder: 'Someone else who knows: type a name…',
            onChange: (v) => {
                if (!v) return;
                let k = v;
                if (isUnlisted(v)) { const n = v.slice(v.indexOf(':') + 1).trim(); k = names.keyOf(n) || personKey('', n); draft.names[k] = n; }
                draft.knownBy = [...new Set([...knowers(), k])];
                draft.typed = null;
                draw();
            },
        }), 'knows'));

        // What everyone else believes.
        const cover = el('input', 'text_pole');
        cover.placeholder = 'Cover story: what everyone else believes (optional)';
        cover.setAttribute('aria-label', 'Cover story');
        cover.value = draft.cover;
        const outcome = el('p', 'notes snpc-ft-secret-said');
        const save = press('fa-user-secret', now.secret ? 'Save' : 'Keep it secret', '', () => {
            if (outOfDate(on)) return;
            let said = '';
            const ok = changeCanon('', (r) => {
                const res = apply(r);
                if (!res.ok) { draft.said = res.said; return false; }
                const { nameOf: n } = kinNames(r, cardsOf(''));
                const all = knowers().map(n).filter(Boolean);
                said = `Secret: ${truthLine(r, a, b, n)} ${all.length ? `Only ${listed(all)} ${all.length === 1 ? 'knows' : 'know'}.` : 'Nobody knows.'}`;
                return true;
            });
            if (ok === false) { draw(); return; }
            const back = a;
            draft = null;
            on.done(back, said);
        }, 'is-primary');
        const preview = () => {
            const r = structuredClone(world);
            const res = draft.is === null ? { ok: false, said: '' } : apply(r);
            save.disabled = !res.ok;
            const { nameOf: n } = kinNames(r, cards);
            const s = res.ok ? secretBetween(r, a, b) : null;
            const open = res.ok ? openLine(r, a, b, n) : '';
            outcome.textContent = !res.ok ? (res.said || draft.said)
                : [s.secret.cover ? `Everyone else believes: ${s.secret.cover}` : open ? `Everyone else still knows: ${open}` : 'Everyone else knows nothing of it.', res.said].filter(Boolean).join(' ');
        };
        cover.addEventListener('input', () => { draft.cover = cover.value; preview(); });
        box.append(cover, outcome);
        preview();
        const bar = el('div', 'snpc-cog-bar');
        bar.append(save);
        if (now.secret) {
            bar.append(press('fa-lock-open', 'No longer a secret', 'The relationship stays in the tree and everyone may know it', () => {
                if (outOfDate(on)) return;
                const ok = changeCanon('', (r) => { const why = openSecret(r, a, b); if (why) draft.said = why; return !why; });
                if (ok === false) { outcome.textContent = draft.said; return; }
                draft = null;
                on.done(a, `Everyone may know now: ${truthLine(canonWorld(''), a, b, nameOf)}`);
            }));
            if (canUnmake(world, a, b)) {
                bar.append(press('fa-trash', 'Remove', 'Takes this secret relationship out of the tree', async () => {
                    const yes = await Popup.show.confirm('Remove this secret relationship?', `${truthLine(world, a, b, nameOf)} That goes out of the tree. What everyone else knows about the two stays.`);
                    if (!yes || outOfDate(on)) return;
                    changeCanon('', (r) => { removeSecret(r, a, b); return true; });
                    draft = null;
                    on.done(personOf(canonWorld(''), a) ? a : '', 'The secret relationship is out of the tree.');
                }, 'is-danger'));
            }
        }
        box.append(bar);
    };
    draw();
    return box;
}

/** Every secret in the tree, to open with a press. Null when there is none. */
export function secretList(nameOf, open) {
    const world = canonWorld('');
    const all = allSecrets(world).filter(s => ![s.a, s.b].some(k => personOf(world, k)?.unknown));
    if (!all.length) return null;
    const box = el('div', 'snpc-ft-rels');
    box.append(el('div', 'snpc-kin-gen-title', 'Secrets in the tree'));
    for (const s of all) {
        const row = el('button', 'snpc-ft-rel is-secret');
        row.type = 'button';
        const known = s.knownBy.map(nameOf).filter(Boolean);
        row.title = `Press to change it. ${known.length ? `Known by ${listed(known)}` : 'Nobody knows'}.`;
        const { r } = secretBetween(world, s.a, s.b);
        row.append(el('i', 'fa-solid fa-lock'), el('span', 'snpc-ft-rel-name', `${nameOf(s.a)} and ${nameOf(s.b)}`),
            el('span', 'snpc-ft-rel-label notes', r ? kinLabel(r, personOf(world, s.b)?.words || 'n') : ''));
        row.addEventListener('click', () => open(s.a, s.b));
        box.append(row);
    }
    return box;
}
