import { getSettings, saveSettings } from '../../src/settings.js';
import { getPlayerCard } from '../../src/status-logic.js';
import { STAT_ROLES, POOL_ROLES, project, roleLabel, capabilities, ladderOf } from '../../src/combat-roles.js';
import { setStat, setMeta, setRank, setStatus } from '../../src/combat-edit.js';
import { STATUS_RUNGS, STATUS_DEFAULT } from '../../src/combat-status.js';
import { getTypeData, hasTypeData, emptyTypeData } from '../../src/combat-store.js';
import { detectLegacy, legacyPreviewData } from '../../src/combat-migrate.js';
import {
    combatPrefs, activeCombatType, setCombatEnabled,
    personaRecordFor, isCombatDisabled, isCombatHidden,
} from '../../src/combat-access.js';
import { renderMigrationList, openLegacyMigration } from './migration-ui.js';
import { renderHistoryView } from '../../src/ui-history-inject.js';
import { renderCombatArt } from '../../src/ui-combat-art.js';
import { renderMapFigures } from './map-figures.js';
import { renderMapEditor } from './map-editor.js';
import { renderCombatButton } from './combat-window.js';
import { goTo } from '../../src/ui-nav.js';
import { redrawWhenIdle } from '../../src/ui-edit-guard.js';

import { PRODUCT_NAME } from '../../src/constants.js';
import { isMov } from '../../src/combat-mov.js';
import { unitBadge } from '../../src/ui-unit-badge.js';
import { buildPersonaWarning } from '../../src/ui-persona-warning.js';
/**
 * The Combat tab (fork), base module: the world rules in use (picked under World rules), the fight defaults, how the
 * rules map roles to their own stats, and read every character's numbers under it. Read-only: nothing here writes to a
 * character. Numbers found in the old places (the flat statusOverrides keys) are shown in
 * italics and marked legacy until a later step migrates them.
 *
 * Reads roles and the type's own labels; it never names a stat.
 */

/** How many old keys must match before a record is shown as having legacy combat data. */
const LEGACY_MIN_MATCHES = 3;

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * Makes a roster cell editable on click: a number box, a text box, or a rank list, by what the
 * cell holds. Enter or leaving the box saves; Escape cancels. Rows still read from the old keys
 * cannot be edited until they are copied over, since the edit would have nowhere to go.
 */
function makeEditable(td, { record, type, kind, id, legacy, rerender }) {
    td.classList.add('is-editable');
    td.addEventListener('click', () => {
        if (td.querySelector('input, select')) return;
        if (legacy) { toastr.info('Copy this character over first, then the cells can be edited.', PRODUCT_NAME); return; }

        const data = getTypeData(record, type.dataKey);
        let input;
        if (kind === 'status') {
            input = el('select', 'text_pole');
            for (const g of [...STATUS_RUNGS].reverse()) input.append(new Option(g, g));
            input.value = data.status || STATUS_DEFAULT;
        } else if (kind === 'rank') {
            const prof = type.proficiencies.find(p => p.id === id);
            input = el('select', 'text_pole');
            input.append(new Option('-', ''));
            for (const rung of ladderOf(type, prof.ladder).rungs) input.append(new Option(rung, rung));
            input.value = data.profs[id]?.rank ?? '';
        } else {
            const metaDef = kind === 'meta' ? type.meta.find(m => m.id === id) : null;
            if (metaDef?.type === 'choice') {
                input = el('select', 'text_pole');
                input.append(new Option('-', ''));
                for (const o of metaDef.options || []) input.append(new Option(o, o));
                input.value = data.meta[id] ?? '';
            } else {
                input = el('input', 'text_pole');
                input.type = kind === 'stat' || metaDef?.type === 'number' ? 'number' : 'text';
                input.value = (kind === 'stat' ? data.stats[id] : data.meta[id]) ?? '';
            }
        }
        input.classList.add('sillynpc-combat-cell-input');
        td.replaceChildren(input);
        input.focus();

        let done = false;
        const finish = (save, left = false) => {
            if (done) return;
            done = true;
            if (save) {
                const result = kind === 'status' ? setStatus(record, type, input.value)
                    : kind === 'stat' ? setStat(record, type, id, input.value)
                    : kind === 'meta' ? setMeta(record, type, id, input.value)
                        : setRank(record, type, id, input.value);
                if (!result.ok) toastr.warning(result.reason, PRODUCT_NAME);
                else saveSettings();
            }
            if (!left) { rerender(); return; }
            // Left by pressing somewhere else, often the next cell: redrawn at once, that press
            // landed on a table that was gone and the next cell never opened. So this cell shows
            // what it now holds, and the table is drawn again once nobody is editing in it.
            td.textContent = input.tagName === 'SELECT' ? (input.selectedOptions[0]?.textContent ?? '') : input.value;
            const scroller = td.closest('.sillynpc-combat-scroll');
            if (scroller) redrawWhenIdle(scroller, rerender); else rerender();
        };
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') finish(true);
            else if (e.key === 'Escape') finish(false);
        });
        input.addEventListener('blur', () => finish(true, true));
    });
}

function badge(text, kind) {
    return el('span', `sillynpc-combat-badge is-${kind}`, text);
}

/* --------------------------------------------------------------- overview */

/** The fight levels a world offers: its own difficulty table, or one even level. */
function difficultyRows(type) {
    const rows = type?.resolution?.difficulty;
    return Array.isArray(rows) && rows.length ? rows : [{ level: 2, mod: 0 }];
}

/**
 * Overview: which world rules this world uses (picked and changed under World rules), the fight defaults, the old
 * numbers to copy over, and how the rules fill each role. Every other Combat tab follows the rules in use.
 */
function renderOverview(host, rerender) {
    const prefs = combatPrefs();
    const type = activeCombatType();
    const toRules = () => { if (!goTo('rules')) toastr.info('Open World rules in the WorldKit menu.', PRODUCT_NAME); };

    const top = el('div', 'snpc-combat-overview');
    const rules = el('div', 'snpc-idb-card');
    rules.append(el('b', '', 'World rules in use'));
    if (type) {
        rules.append(el('div', 'snpc-combat-inuse', type.name));
        rules.append(el('small', 'notes', `${type.stats.length} stats, ${type.proficiencies.length} skills, ${(type.abilities || []).length} techniques. Each world remembers its own rules.`));
    } else if (prefs.activeType) {
        rules.append(el('small', 'sillynpc-combat-problem', 'The rules this world used are missing or have a problem, so nothing is shown.'));
    } else {
        rules.append(el('small', 'notes', 'This world has no rules picked yet. Pick some, or make your own, under World rules.'));
    }
    const change = el('button', 'menu_button', type ? 'Open World rules' : 'Pick world rules');
    change.type = 'button';
    change.addEventListener('click', toRules);
    rules.append(change);
    top.append(rules);

    if (type) {
        const lib = el('div', 'snpc-idb-card');
        lib.append(el('b', '', 'Techniques, weapons and enemies'), el('small', 'notes', 'They are in the Library, with who has each one.'));
        const row = el('div', 'snpc-combat-tolib');
        for (const [list, label] of [['techniques', 'Techniques'], ['weapons', 'Weapons'], ['enemies', 'Enemies']]) {
            const b = el('button', 'menu_button', label);
            b.type = 'button';
            b.addEventListener('click', () => goTo('library', list));
            row.append(b);
        }
        lib.append(row);
        top.append(lib);
    }

    if (type) {
        const defaults = el('div', 'snpc-idb-card');
        defaults.append(el('b', '', 'Fight defaults'));
        defaults.append(el('small', 'notes', 'What a new fight starts with. You can still change both when you set one up.'));
        const stakes = el('select', 'text_pole');
        stakes.append(new Option('Spar: guard first, then yield', 'spar'), new Option('Fight: straight to health', 'fight'));
        const hasGuard = type.pools.some(p => p.role === 'guard');
        if (!hasGuard) stakes.options[0].disabled = true;
        stakes.value = prefs.playStakes && (hasGuard || prefs.playStakes === 'fight') ? prefs.playStakes : (hasGuard ? 'spar' : 'fight');
        stakes.addEventListener('change', () => { combatPrefs().playStakes = stakes.value; saveSettings(); });
        const level = el('select', 'text_pole');
        for (const row of difficultyRows(type)) {
            const mod = Number(row.mod) || 0;
            const option = new Option(`Level ${row.level}${mod ? ` (${mod > 0 ? '+' : ''}${mod})` : ' (even)'}`, String(row.level));
            option.dataset.mod = String(mod);
            level.append(option);
        }
        const even = [...level.options].find(o => o.dataset.mod === '0');
        if (even) level.value = even.value;
        if (prefs.playDifficulty && [...level.options].some(o => o.value === prefs.playDifficulty)) level.value = prefs.playDifficulty;
        level.addEventListener('change', () => { combatPrefs().playDifficulty = level.value; saveSettings(); });
        for (const [label, control] of [['Stakes', stakes], ['Difficulty', level]]) {
            const f = el('label', 'snpc-idb-field');
            f.append(el('span', '', label), control);
            defaults.append(f);
        }
        top.append(defaults);
    }
    host.append(top);

    if (type) {
        renderMigrationList(host, type, rerender);
        host.append(renderRoleTable(type));
    }
}

/** Which stat or formula fills each role, in the world's own words. */
function renderRoleTable(type) {
    const wrap = el('div', 'sillynpc-combat-roles');
    wrap.append(el('h4', 'sillynpc-combat-heading', `How ${type.name} fills each role`));

    const table = el('table', 'sillynpc-combat-table');
    const head = el('tr');
    for (const text of ['Role', 'Called here', 'Comes from']) head.append(el('th', '', text));
    table.append(head);

    const add = (role, called, source) => {
        const tr = el('tr');
        tr.append(el('td', '', role), el('td', '', called), el('td', 'sillynpc-combat-formula', source));
        table.append(tr);
    };

    for (const pool of type.pools) {
        add(POOL_ROLES[pool.role]?.label || pool.role, pool.label, pool.max);
    }
    for (const [id, def] of Object.entries(STAT_ROLES)) {
        const binding = type.roles[id];
        if (!binding) continue;
        if (def.channeled) {
            for (const channel of type.channels) {
                if (binding[channel.id]) {
                    add(`${def.label} (${channel.label})`, roleLabel(type, id, channel.id), binding[channel.id]);
                }
            }
        } else {
            add(def.label, roleLabel(type, id), binding);
        }
    }
    wrap.append(table);

    const caps = capabilities(type);
    const missing = [];
    if (!caps.followUps) missing.push('no Speed: initiative is a plain roll and there are no follow-ups');
    if (!caps.guardPool) missing.push('no guard pool: sparring damages health');
    if (!caps.resourcePool) missing.push('no resource pool: techniques cost nothing');
    if (missing.length) wrap.append(el('small', 'notes', `Not bound in this type: ${missing.join('; ')}.`));
    return wrap;
}

/* ----------------------------------------------------------------- roster view */

/** The data to show for a record: stored combat data, else legacy values, else nothing. */
function dataFor(record, type) {
    if (hasTypeData(record, type.dataKey)) return { data: getTypeData(record, type.dataKey), legacy: false };
    const found = detectLegacy(record, type);
    if (found.matches.length >= LEGACY_MIN_MATCHES) {
        return { data: legacyPreviewData(record, type), legacy: true };
    }
    return { data: null, legacy: false };
}

let showHidden = false;

function rosterRecords() {
    const list = [];
    let playerRecord = null;
    try {
        const card = getPlayerCard();
        if (card?.name) {
            // A persona character with the player's name stands in for the card: same stats.
            playerRecord = personaRecordFor(card.name) || card;
            list.push({ record: playerRecord, player: true });
        }
    } catch { /* no persona yet */ }
    for (const record of getSettings().characters || []) {
        if (!record?.name || record === playerRecord) continue;
        if (isCombatHidden(record) && !showHidden) continue;
        list.push({ record, player: false });
    }
    return list;
}

/** How far the roster table is scrolled sideways, kept across its redraws. */
let rosterScroll = 0;

function renderRoster(host, rerender) {
    const type = activeCombatType();
    if (!type) {
        host.append(el('p', 'notes', 'Pick world rules for this world under World rules to see the roster.'));
        return;
    }

    const rows = rosterRecords().map(item => ({ ...item, ...dataFor(item.record, type) }));
    if (!rows.length) {
        host.append(el('p', 'notes', 'There are no characters yet.'));
        return;
    }

    const channel = type.channels[0]?.id;
    const caps = capabilities(type);
    const pinned = [
        { label: roleLabel(type, 'health'), value: c => c.pools.health?.max },
        { label: roleLabel(type, 'attack', channel), value: c => Math.round(c.role('attack', channel)) },
        { label: roleLabel(type, 'defense', channel), value: c => Math.round(c.role('defense', channel)) },
    ];
    if (caps.initiative) pinned.push({ label: roleLabel(type, 'speed'), value: c => Math.round(c.role('speed')) });

    // Only proficiencies somebody actually holds, so a type with thirty of them stays readable.
    const held = new Set();
    for (const row of rows) {
        for (const [id, p] of Object.entries(row.data?.profs || {})) if (p?.rank) held.add(id);
    }
    const profs = type.proficiencies.filter(p => held.has(p.id));

    const scroller = el('div', 'sillynpc-combat-scroll');
    const table = el('table', 'sillynpc-combat-table sillynpc-combat-roster');

    const head = el('tr');
    head.append(el('th', '', 'Name'));
    head.append(el('th', '', 'On'));
    for (const col of pinned) head.append(el('th', 'is-pinned', col.label));
    for (const s of type.stats) {
        const th = el('th', '', s.abbr || s.label);
        th.title = s.label;
        head.append(th);
    }
    head.append(el('th', '', 'Status'));
    for (const m of type.meta) head.append(el('th', '', m.label));
    for (const p of profs) {
        const th = el('th', 'is-prof', p.abbr || p.label);
        th.title = p.label;
        head.append(th);
    }
    table.append(head);

    for (const { record, player, data: rowData, legacy } of rows) {
        const tr = el('tr', legacy ? 'is-legacy' : '');
        const name = el('td', 'sillynpc-combat-name', record.name);
        if (player) name.append(badge('you', 'info'));
        if (legacy) name.append(badge('legacy, not migrated', 'muted'));
        tr.append(name);
        if (isCombatDisabled(record)) tr.classList.add('is-disabled');
        if (isCombatHidden(record)) name.append(badge('hidden', 'muted'));

        const ctl = el('td', 'sillynpc-combat-ctl');
        if (!player) {
            const box = el('input');
            box.type = 'checkbox';
            box.checked = !isCombatDisabled(record);
            box.title = 'Off: not offered as an opponent';
            box.addEventListener('change', () => { record.combatDisabled = !box.checked; saveSettings(); rerender(); });
            ctl.append(box);
            const hide = el('button', 'menu_button', isCombatHidden(record) ? 'Restore' : '✕');
            hide.type = 'button';
            hide.title = isCombatHidden(record) ? 'Show in the roster again' : 'Remove from the roster (the character is kept)';
            hide.addEventListener('click', () => { record.combatHidden = !isCombatHidden(record); saveSettings(); rerender(); });
            ctl.append(hide);
        }
        tr.insertBefore(ctl, tr.children[1] || null);

        // No data yet: show blank, editable cells. The first edit creates the block.
        const data = rowData || emptyTypeData();

        const c = project(data, type);
        const kind = unitBadge(type, c);
        if (kind) name.prepend(kind);
        for (const col of pinned) tr.append(el('td', 'is-pinned', String(col.value(c) ?? '-')));
        for (const s of type.stats) {
            const has = data.stats[s.id] !== undefined;
            const td = el('td', has ? '' : 'is-blank', has ? String(data.stats[s.id]) : isMov(s) ? String(c.mov) : '-');
            if (isMov(s)) td.title = has ? 'Steps in one turn on the battle map' : 'Steps in one turn on the battle map, from the class. Click to write your own.';
            makeEditable(td, { record, type, kind: 'stat', id: s.id, legacy, rerender });
            tr.append(td);
        }
        {
            const td = el('td', '', data.status || STATUS_DEFAULT);
            makeEditable(td, { record, type, kind: 'status', id: 'status', legacy, rerender });
            tr.append(td);
        }
        for (const m of type.meta) {
            const v = m.id === 'class' && data.meta.classCustom ? data.meta.classCustom : data.meta[m.id];
            const td = el('td', v === undefined ? 'is-blank' : '', v === undefined ? '-' : String(v));
            makeEditable(td, { record, type, kind: 'meta', id: m.id, legacy, rerender });
            tr.append(td);
        }
        for (const p of profs) {
            const rank = data.profs[p.id]?.rank;
            const td = el('td', rank ? '' : 'is-blank', rank || '-');
            makeEditable(td, { record, type, kind: 'rank', id: p.id, legacy, rerender });
            tr.append(td);
        }
        table.append(tr);
    }
    scroller.append(table);
    host.append(scroller);
    // A wide roster scrolled to the right stays there after an edit, instead of jumping back.
    scroller.addEventListener('scroll', () => { rosterScroll = scroller.scrollLeft; }, { passive: true });
    if (rosterScroll) requestAnimationFrame(() => { if (scroller.isConnected) scroller.scrollLeft = rosterScroll; });

    const hiddenCount = (getSettings().characters || []).filter(isCombatHidden).length;
    if (hiddenCount) {
        const toggle = el('button', 'menu_button', showHidden ? 'Hide removed characters' : `Show ${hiddenCount} removed`);
        toggle.type = 'button';
        toggle.addEventListener('click', () => { showHidden = !showHidden; rerender(); });
        host.append(toggle);
    }

    const legacyCount = rows.filter(r => r.legacy).length;
    if (legacyCount) {
        const note = el('div', 'sillynpc-combat-banner');
        note.append(el('span', '', `${legacyCount} character${legacyCount === 1 ? ' has' : 's have'} combat data in the old keys (italic rows). `
            + 'Nothing has been moved yet.'));
        const button = el('button', 'menu_button', 'Copy it over...');
        button.type = 'button';
        button.addEventListener('click', () => openLegacyMigration(type, rerender));
        note.append(button);
        host.prepend(note);
    }
}

/* ------------------------------------------------------------------------ pane */

const VIEWS = [
    { id: 'overview', label: 'Overview', render: renderOverview },
    { id: 'roster', label: 'Roster', render: renderRoster },
    { id: 'art', label: 'Combat art', render: renderCombatArt },
    { id: 'figures', label: 'Map figures', render: renderMapFigures },
    { id: 'maps', label: 'Battle maps', render: renderMapEditor },
    { id: 'history', label: 'Story results', render: renderHistoryView },
];
let activeView = 'overview';

/**
 * @param {HTMLElement} pane
 * @param {{ live: boolean, head: HTMLElement, makeSwitch: Function }} ctx
 *   live is false while the search index draws every tab offscreen; only headings then.
 */
export function renderCombatPane(pane, { live, head, makeSwitch }) {
    if (typeof makeSwitch === 'function') {
        head.append(makeSwitch(combatPrefs().enabled, (on) => { setCombatEnabled(on); renderCombatButton(); }));
    }

    const bar = el('div', 'sillynpc-combat-views');
    const body = el('div', 'sillynpc-combat-body');
    { const warn = buildPersonaWarning(); if (warn) pane.append(warn); }
    pane.append(bar, body);

    if (!live) {
        for (const view of VIEWS) bar.append(el('span', 'sillynpc-combat-view', view.label));
        return;
    }

    const draw = () => {
        bar.replaceChildren();
        body.replaceChildren();
        for (const view of VIEWS) {
            const button = el('button', `menu_button sillynpc-combat-view${view.id === activeView ? ' is-active' : ''}`, view.label);
            button.type = 'button';
            button.addEventListener('click', () => { activeView = view.id; draw(); });
            bar.append(button);
        }
        VIEWS.find(v => v.id === activeView).render(body, draw);
    };
    draw();
}
