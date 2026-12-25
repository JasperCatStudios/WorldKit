import { STAND_WORDS, meterShare } from './cognition-view-core.js';

/**
 * WorldKit Cognition: the small parts every card on the Cognition screen is drawn from (fork):
 * chips of people, meters, and a grid of labelled facts.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * A row of people, each a chip that says how they stand: "Ichigo · keeps it secret".
 * @param {string} label the words before the chips, or ''
 * @param {{ name: string, stand?: string, words?: string, title?: string }[]} people
 */
export function peopleChips(label, people) {
    const row = el('div', 'snpc-cog-chips');
    if (label) row.append(el('span', 'snpc-cog-chips-label', label));
    for (const p of people || []) {
        if (!p?.name) continue;
        const chip = el('span', `snpc-cog-chip${p.stand ? ` is-${p.stand}` : ''}`);
        chip.append(el('b', '', p.name));
        const words = p.words ?? (p.stand ? STAND_WORDS[p.stand] : '');
        if (words) chip.append(el('span', '', words));
        if (p.title) chip.title = p.title;
        row.append(chip);
    }
    return row;
}

/** Plain tags as chips: a memory's emotions, a side's feelings. */
export function tagChips(tags, kind = 'tag') {
    const row = el('div', 'snpc-cog-chips');
    for (const t of tags || []) if (t) row.append(el('span', `snpc-cog-chip is-${kind}`, t));
    return row;
}

/** A short bar for a number out of 100, with its label: Importance 70. */
export function meter(label, value, title = '') {
    const n = meterShare(value);
    const box = el('span', 'snpc-cog-meter');
    box.append(el('span', 'snpc-cog-meter-label', `${label} ${n}`));
    const bar = el('span', 'snpc-cog-meter-bar');
    const fill = el('span', 'snpc-cog-meter-fill');
    fill.style.width = `${n}%`;
    bar.append(fill);
    box.append(bar);
    if (title) box.title = title;
    return box;
}

/** Labelled facts in two columns; rows with no value are left out. Returns null when none is left. */
export function facts(rows) {
    const kept = (rows || []).filter(([, v]) => v !== undefined && v !== null && String(v).trim());
    if (!kept.length) return null;
    const grid = el('div', 'snpc-cog-facts');
    for (const [k, v] of kept) grid.append(el('span', 'snpc-cog-fact-label', k), el('span', 'snpc-cog-fact', String(v)));
    return grid;
}

/** A card: the outer box every record on the screen is drawn in. */
export function card(extra = '') {
    return el('div', `snpc-cog-row snpc-cog-card-row${extra ? ` ${extra}` : ''}`);
}
