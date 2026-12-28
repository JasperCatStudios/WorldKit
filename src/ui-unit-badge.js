import { unitType, UNIT_LABELS, hasUnitTypes } from './combat-mov.js';

/**
 * The little hexagon beside somebody that says what kind of unit they are: on foot, in heavy armour, on horseback, in the
 * air. Drawn here, so it needs no pictures. Worlds that do not tell these apart (Bleach, Black Clover) show none.
 */
const GLYPHS = {
    infantry: '<path d="M9 4h6v9l4.2 2.1c1.2.6 1.8 1.5 1.8 2.9v1H9z"/><path d="M9 20h12v1.6H9z"/>',
    armor: '<path fill-rule="evenodd" d="M12 3l7.5 2.6v6c0 4.7-3 7.9-7.5 9.9-4.500-2-7.500-5.200-7.500-9.900v-6zM11 7.200v4H7.500v2H11v4.300h2v-4.300h3.500v-2H13v-4z"/>',
    cavalry: '<path fill-rule="evenodd" d="M12.200 2.500l1.300 2.300c4.300 1.100 6.300 4.500 6.300 9.200v7H8c0-4 2.800-5.300 3.600-8.200-1.500 1.200-2.900 1.500-4.200 1.700l-1.500 1.300-2-1.900L8 7.200l2.600-2.100zM10.600 7.400a1 1 0 100 2 1 1 0 000-2z"/>',
    flier: '<path d="M11 20.500C5.500 19 2.500 13.500 2.500 4c2.500 2.600 7.200 4 8.500 9zM13 20.500C18.500 19 21.500 13.500 21.500 4c-2.500 2.600-7.200 4-8.500 9z"/>',
};

/**
 * @param {object} type the world type
 * @param {{ tags?: Set<string>, meta?: object }} view a projected combatant
 * @returns {HTMLElement|null}
 */
export function unitBadge(type, view) {
    if (!view || !hasUnitTypes(type)) return null;
    const kind = unitType(view.tags);
    const badge = document.createElement('span');
    badge.className = `wk-unit-badge is-${kind}`;
    badge.setAttribute('role', 'img');
    const heavy = kind === 'cavalry' && view.tags?.has?.('armored') ? ', armoured' : '';
    badge.setAttribute('aria-label', UNIT_LABELS[kind] + heavy);
    badge.title = [UNIT_LABELS[kind] + heavy, view.meta?.class].filter(Boolean).join(': ');
    badge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[kind]}</svg>`;
    return badge;
}

/** The word that marks a boss, beside a name or on a figure. */
export function bossTag() {
    const tag = document.createElement('span');
    tag.className = 'wk-boss-tag';
    tag.textContent = 'Boss';
    return tag;
}
