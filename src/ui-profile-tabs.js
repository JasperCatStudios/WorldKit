import { redrawWhenIdle } from './ui-edit-guard.js';
import { renderCombatSection } from './ui-combat-section.js';
import { renderCharacterExtras } from './ui-character-extras.js';
import { pickLorebookInto } from './ui-lorebook-section.js';
import { buildInventoryCard, inventoryAvailable, NO_CHAT_HINT } from './ui-inventory-card.js';
import { buildIdentityCard } from './ui-identity.js';
import { buildTiesCard } from './ui-cognition-ties.js';
import { buildFamilyCard, buildCirclesCard } from './ui-cognition-kin.js';
import { buildKnivesCard } from './ui-knives.js';
import { buildLikesCard } from './ui-profile-likes.js';
import { buildGalleryCard } from './ui-gallery.js';
import { buildBirthdayCard } from './ui-birthday.js';
import { buildStartPlaceCard } from './ui-start-place.js';
import { buildAppsCard } from './ui-profile-apps.js';

/**
 * The rows of small tabs on a character's page (fork): what they fight with and carry under "Combat and items", and the rest of what is
 * on their card under "Details" (PROFILE_TABS says which), and the lorebook link for the Overview. One tab shows at a time, and every tab edits in place, so the profile no
 * longer needs a trip to the Edit tab for the things people change most.
 *
 * Each tab draws with the same builders the editor uses, so what is saved is identical:
 *   Combat         the sheet: details, level, condition, abilities, stats and ranks
 *   Equipment      weapons and tools
 *   Voice          the character's voice and phone skin
 *   Gallery        pictures that are not portraits (ui-gallery.js)
 *   Visual Prompt  the positive and negative picture prompts
 *   Starting place where Explore has them until the story places them (ui-start-place.js)
 *   Apps           which phone apps they use, Spark and Buzz, switched on and off in one place (ui-profile-apps.js)
 */

export const PROFILE_TABS = Object.freeze([
    ['combat', 'Combat', 'fa-khanda', 'Stats, ranks, abilities and condition.'],
    ['equipment', 'Equipment', 'fa-shield-halved', 'Weapons and tools.'],
    ['knives', 'Knives', 'sillynpc-icon-dagger', 'Story twists this character can bring into the story.'],
    ['inventory', 'Inventory', 'fa-bag-shopping', 'What they carry, and their money.'],
    ['likes', 'Likes', 'fa-mug-hot', 'What they like and dislike: teas, foods, activities and gifts.'],
    ['birthday', 'Birthday', 'fa-cake-candles', 'Their birthday, and who knows it. The calendar of the Scene module shows it.'],
    ['start', 'Starting place', 'fa-location-dot', 'Where they are on the Explore map until the story puts them somewhere.'],
    ['identity', 'Identity', 'fa-mask', 'A secret identity: link this card to another one they secretly are.'],
    ['ties', 'Ties', 'fa-people-arrows', 'Who they already are to others when the story starts: a son, a sister, an old friend.'],
    ['family', 'Family', 'fa-sitemap', 'Their family tree: parents, partners, siblings and children, shared across their world.'],
    ['circles', 'Groups', 'fa-people-group', 'The groups they belong to, which can sit inside bigger groups.'],
    ['apps', 'Apps', 'fa-mobile-screen', 'Which phone apps they use: Spark and Buzz, on or off.'],
    ['gallery', 'Gallery', 'fa-images', 'Pictures of this character that are not portraits, with who is in each and where.'],
    ['visual', 'Visual Prompt', 'fa-image', 'Picture prompts for this character.'],
]);

/** Which of them stand under which tab of a character's page. Ties, family and groups are its Relationships tab; your own window has them here. */
export const COMBAT_PARTS = Object.freeze(['combat', 'equipment', 'inventory', 'knives']);
export const DETAIL_PARTS = Object.freeze(['likes', 'birthday', 'start', 'identity', 'apps', 'gallery']);

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** Which tab each character was last on, for the session. */
const lastTab = new Map();

/**
 * The lorebook link as one line: where it points, and a button to pick or change it. The picker
 * opens right under the line.
 */
export function buildLoreLinkBar(char, { onChange } = {}) {
    const wrap = el('div', 'sillynpc-cv-lorelink');
    const line = el('div', 'sillynpc-cv-lorelink-line');
    line.append(el('span', 'sillynpc-cv-label', 'Lore link'));
    const where = char.lorebook?.world;
    line.append(el('span', 'sillynpc-cv-lorelink-where', where ? `${where}${char.lorebook.uid !== undefined && char.lorebook.uid !== null ? ` · entry ${char.lorebook.uid}` : ''}` : 'Not linked'));
    const host = el('div', 'sillynpc-combat-linkpicker');
    const button = el('button', 'menu_button', where ? 'Change' : 'Link a lorebook entry');
    button.type = 'button';
    button.title = 'Choose a lorebook, then the entry in it that describes this character.';
    button.addEventListener('click', async () => {
        button.disabled = true;
        try {
            await pickLorebookInto(host, char, () => { onChange?.(); });
        } catch (err) {
            console.error('[Worldkit] could not open the lorebook picker', err);
            toastr.error('Could not open the lorebook picker.', 'Worldkit');
            button.disabled = false;
        }
    });
    line.append(button);
    wrap.append(line, host);
    return wrap;
}

/** The character's voice, as a line of its own under the lorebook link (it used to be a tab). */
export function buildVoiceLine(char) {
    const wrap = el('div', 'sillynpc-cv-voiceline');
    renderCharacterExtras(char, wrap, { part: 'voice' });
    return wrap;
}

/**
 * The tab row and the open tab's contents.
 * @param {object} char
 * @param {{ onChange?: () => void }} [options] called after something that other parts of the
 *   page show changes (the lorebook link, the combat sheet)
 * @returns {HTMLElement}
 */
export function buildProfileTabs(char, options = {}) {
    const list = PROFILE_TABS.filter(([id]) => !options.only || options.only.includes(id));
    const root = el('div', 'sillynpc-cv-tabs');
    const bar = el('div', 'sillynpc-cv-tabrow');
    const body = el('div', 'sillynpc-cv-tabbody');
    root.append(bar, body);

    const key = `${char.id || char.name || 'player'}|${options.only ? options.only[0] : ''}`;
    let current = lastTab.get(key) || list[0][0];
    if (current === 'inventory' && !inventoryAvailable()) current = list[0][0];

    const draw = () => {
        bar.replaceChildren();
        for (const [id, label, icon, hint] of list) {
            const tab = el('button', `sillynpc-charview-tab sillynpc-cv-tab${id === current ? ' active' : ''}`);
            tab.type = 'button';
            tab.dataset.tab = id;
            tab.title = hint;
            tab.append(el('i', `fa-solid ${icon}`), document.createTextNode(` ${label}`));
            if (id === 'inventory' && !inventoryAvailable()) {
                // An inventory belongs to a chat: with none open the tab is greyed out and says why on hover.
                tab.disabled = true;
                tab.title = NO_CHAT_HINT;
                tab.style.opacity = '0.5';
                tab.style.cursor = 'not-allowed';
            }
            tab.addEventListener('click', () => { if (tab.disabled) return; current = id; lastTab.set(key, id); draw(); });
            bar.append(tab);
        }
        body.replaceChildren();
        const host = el('div', 'sillynpc-cv-tabpane');
        host.dataset.pane = current;
        body.append(host);
        // A stat is saved when its box is left, often for the next box: that one must keep the focus and what is typed.
        const redraw = () => redrawWhenIdle(body, () => { draw(); options.onChange?.(); });
        try {
            if (current === 'combat') renderCombatSection(char, host, { parts: 'sheet', noPersona: true, onChange: redraw });
            else if (current === 'equipment') renderCombatSection(char, host, { parts: 'gear', onChange: redraw });
            else if (current === 'inventory') host.append(buildInventoryCard(char));
            else if (current === 'knives') host.append(buildKnivesCard(char));
            else if (current === 'likes') host.append(buildLikesCard(char));
            else if (current === 'birthday') host.append(buildBirthdayCard(char));
            else if (current === 'start') host.append(buildStartPlaceCard(char));
            else if (current === 'identity') host.append(buildIdentityCard(char));
            else if (current === 'ties') host.append(buildTiesCard(char));
            else if (current === 'family') host.append(buildFamilyCard(char));
            else if (current === 'circles') host.append(buildCirclesCard(char));
            else if (current === 'gallery') host.append(buildGalleryCard(char));
            else if (current === 'apps') host.append(buildAppsCard(char));
            else renderCharacterExtras(char, host, { part: 'visual' });
        } catch (err) {
            console.error('[Worldkit] profile tab failed', current, err);
            host.append(el('p', 'notes', 'This tab could not be drawn. Close the menu and open it again.'));
        }
    };
    draw();
    return root;
}
