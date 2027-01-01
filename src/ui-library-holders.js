import { getSettings, saveSettings } from './settings.js';
import { PRODUCT_NAME } from './constants.js';
import { goTo } from './ui-nav.js';
import { hasTypeData, getTypeData } from './combat-store.js';
import { detectLegacy } from './combat-migrate.js';
import { setAbilities, addItem, removeItem, ensureGear } from './combat-edit.js';
import { slotsFor } from './combat-gear-view.js';
import { gearRules } from './combat-gear.js';
import { hasAbility, carriedWeapon } from './library-core.js';

/**
 * "Who has it", under a technique or a weapon in the Library (fork): everyone with it, a press from their page, and a list to give it to
 * somebody else. It writes the same sheet the character's Combat and items tab does.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** Numbers still in the old keys are left alone: a new sheet beside them would hide them (the Roster copies them over first). */
const onlyOld = (record, type) => !hasTypeData(record, type.dataKey) && detectLegacy(record, type).matches.length >= 3;

/**
 * @param {{ holders: { id: string, name: string, note?: string }[], others: { id: string, name: string }[], give: (id: string) => object,
 *   take: (id: string) => object, redraw: () => void, none?: string, open?: (id: string) => void, focus: string }} options give and take
 *   answer { ok, reason }
 */
export function holdersBox({ holders, others, give, take, redraw, none = 'Nobody yet.', open = (id) => goTo('characters', id), focus }) {
    const box = el('div', 'snpc-lib-holders');
    box.append(el('b', '', 'Who has it'));
    const row = el('div', 'snpc-lib-chips');
    const act = (run) => {
        const out = run();
        if (out && out.ok === false) { toastr.info(out.reason || 'That did not work.', PRODUCT_NAME); return; }
        redraw();
    };
    for (const h of holders) {
        const chip = el('span', 'snpc-lib-chip');
        const name = el('button', 'snpc-lib-chip-name', h.note ? `${h.name} ${h.note}` : h.name);
        name.type = 'button';
        name.title = `Open ${h.name}'s page`;
        name.disabled = !open || h.page === false;
        name.addEventListener('click', () => open(h.id));
        const off = el('button', 'snpc-lib-chip-off', '×');
        off.type = 'button';
        off.title = `Take it from ${h.name}. It stays in the Library.`;
        off.setAttribute('aria-label', off.title);
        off.addEventListener('click', () => act(() => take(h.id)));
        chip.append(name, off);
        row.append(chip);
    }
    if (!holders.length) row.append(el('small', 'notes', none));
    box.append(row);
    if (others.length) {
        const pick = el('select', 'text_pole snpc-lib-give');
        pick.setAttribute('aria-label', 'Give it to');
        pick.dataset.focus = focus;
        pick.append(new Option('Give it to…', ''));
        for (const o of others) pick.append(new Option(o.name, o.id));
        pick.addEventListener('change', () => { const id = pick.value; if (id) act(() => give(id)); });
        box.append(pick);
    }
    return box;
}

const cast = (type) => (getSettings().characters || []).filter(c => c?.id && c.name && !onlyOld(c, type)).sort((a, b) => a.name.localeCompare(b.name));
/** Read whatever the sheet has: one with a weapon or a technique and no stats yet counts too. */
const sheet = (c, type) => getTypeData(c, type.dataKey);
const split = (type, has) => {
    const all = cast(type);
    const row = (c) => ({ id: c.id, name: c.name });
    return { byId: (id) => all.find(c => c.id === id), holders: all.filter(c => has(sheet(c, type))).map(row), others: all.filter(c => !has(sheet(c, type))).map(row) };
};
const kept = (out) => { if (out?.ok !== false) saveSettings(); return out; };

export function abilityHolders(type, ability, redraw) {
    const { byId, holders, others } = split(type, s => hasAbility(s, ability.id));
    return holdersBox({
        holders, others, redraw, focus: 'library give technique',
        give: (id) => kept(setAbilities(byId(id), type, [...(sheet(byId(id), type).abilities), ability.id])),
        take: (id) => kept(setAbilities(byId(id), type, sheet(byId(id), type).abilities.filter(x => x !== ability.id))),
    });
}

export function weaponHolders(type, weapon, redraw) {
    const { byId, holders, others } = split(type, s => Boolean(carriedWeapon(s, weapon.name)));
    return holdersBox({
        holders, others, redraw, focus: `library give ${weapon.id}`,
        give: (id) => {
            const { id: _, builtIn: __, ...copy } = weapon;
            const c = byId(id);
            const gear = ensureGear(c, type);
            const slot = slotsFor(gearRules(type), weapon).find(s => !gear.equipped[s]);
            return kept(addItem(c, type, copy, slot ? { equip: slot } : {}));
        },
        take: (id) => kept(removeItem(byId(id), type, carriedWeapon(sheet(byId(id), type), weapon.name).id)),
    });
}
