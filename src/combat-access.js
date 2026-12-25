import { starterEnemies } from './combat-enemies.js';
import { getSettings, saveSettings } from './settings.js';
import { getType, listTypes, normalizeCombatPrefs, validateType } from './combat-types.js';
import { normalizePendingDraft, pendingDraftRecord } from './combat-type-draft.js';
import { normalizeOverlay, mergeAbilities, saveInOverlay, removeFromOverlay, resetInOverlay } from './combat-ability-overlay.js';
import {
    normalizeGearOverlay, isGearOverlayEmpty, mergeGear, setLadder, resetLadder, saveKind, removeKind, resetKind,
    saveTool, removeTool, resetTool, saveCatalogueItem, removeCatalogueItem,
} from './combat-gear-overlay.js';
import { normalizeGear } from './combat-gear.js';
import { normalizeGenericList, saveGenericClass, addGenericClass, removeGenericClass } from './combat-generic.js';
import { enemyPortraitKey } from './portraits-core.js';

/**
 * The combat module's view of the shared settings (fork).
 *
 * Preferences follow each System; the library of custom types is global. This is the only
 * combat file that touches settings, so the rest can be tested without them.
 */

export function combatPrefs() {
    const settings = getSettings();
    settings.combat = normalizeCombatPrefs(settings.combat);
    return settings.combat;
}

export function combatLibrary() {
    const settings = getSettings();
    if (!settings.combatTypes || typeof settings.combatTypes !== 'object') settings.combatTypes = {};
    return settings.combatTypes;
}

/**
 * The world type you are making or editing and have not saved yet. Kept in the settings on every change, so leaving the
 * editor, switching tabs, closing the window or reloading SillyTavern never loses it. Only Save or Discard clears it.
 */
export function pendingTypeDraft() {
    return normalizePendingDraft(getSettings().combatTypeDraft);
}

export function keepTypeDraft(draft, editing) {
    getSettings().combatTypeDraft = pendingDraftRecord(draft, editing);
    saveSettings();
}

export function dropTypeDraft() {
    const settings = getSettings();
    if (settings.combatTypeDraft == null) return;
    settings.combatTypeDraft = null;
    saveSettings();
}

/** Your abilities and edits, per type id. */
function abilityStore() {
    const settings = getSettings();
    if (!settings.combatAbilities || typeof settings.combatAbilities !== 'object') settings.combatAbilities = {};
    return settings.combatAbilities;
}

/** The overlay for one world type. */
export function userOverlay(typeId) {
    return normalizeOverlay(abilityStore()[typeId]);
}

/** The abilities the type itself came with, before any of your changes. */
export function baseAbilities(typeId) {
    return getType(combatLibrary(), typeId)?.abilities || [];
}

/** A type with your abilities and edits applied. The same object when you have made none. */
export function withUserAbilities(type) {
    if (!type) return type;
    const ov = userOverlay(type.id);
    if (!ov.added.length && !Object.keys(ov.edited).length && !ov.removed.length) return type;
    return { ...type, abilities: mergeAbilities(type.abilities || [], ov) };
}

export function saveUserAbility(typeId, ability) {
    abilityStore()[typeId] = saveInOverlay(baseAbilities(typeId), userOverlay(typeId), ability);
    saveSettings();
}

export function deleteUserAbility(typeId, id) {
    abilityStore()[typeId] = removeFromOverlay(baseAbilities(typeId), userOverlay(typeId), id);
    saveSettings();
}

export function resetUserAbility(typeId, id) {
    abilityStore()[typeId] = resetInOverlay(userOverlay(typeId), id);
    saveSettings();
}

/**
 * Your changes to a world's weapon and tool rules, and your Armoury of named weapons, per type id.
 * A root setting of its own, so it travels with each System.
 */
function gearStore() {
    const settings = getSettings();
    if (!settings.combatGear || typeof settings.combatGear !== 'object') settings.combatGear = {};
    return settings.combatGear;
}

export function userGearOverlay(typeId) {
    return normalizeGearOverlay(gearStore()[typeId]);
}

/** The gear rules the type itself came with, before any of your changes. */
export function baseGear(typeId) {
    return getType(combatLibrary(), typeId)?.gear;
}

/** A type with your gear changes applied. The same object when you have made none. */
export function withUserGear(type) {
    if (!type) return type;
    const ov = userGearOverlay(type.id);
    if (isGearOverlayEmpty(ov)) return type;
    return { ...type, gear: mergeGear(type.gear, ov) };
}

function saveGearOverlay(typeId, overlay) {
    const store = gearStore();
    if (isGearOverlayEmpty(overlay)) delete store[typeId]; else store[typeId] = overlay;
    saveSettings();
}

export function saveUserLadder(typeId, ladderId, ladder) { saveGearOverlay(typeId, setLadder(userGearOverlay(typeId), ladderId, ladder)); }
export function resetUserLadder(typeId, ladderId) { saveGearOverlay(typeId, resetLadder(userGearOverlay(typeId), ladderId)); }
export function saveUserKind(typeId, kind) { saveGearOverlay(typeId, saveKind(baseGear(typeId), userGearOverlay(typeId), kind)); }
export function deleteUserKind(typeId, id) { saveGearOverlay(typeId, removeKind(baseGear(typeId), userGearOverlay(typeId), id)); }
export function resetUserKind(typeId, id) { saveGearOverlay(typeId, resetKind(userGearOverlay(typeId), id)); }
export function saveUserTool(typeId, tool) { saveGearOverlay(typeId, saveTool(baseGear(typeId), userGearOverlay(typeId), tool)); }
export function deleteUserTool(typeId, id) { saveGearOverlay(typeId, removeTool(baseGear(typeId), userGearOverlay(typeId), id)); }
export function resetUserTool(typeId, id) { saveGearOverlay(typeId, resetTool(userGearOverlay(typeId), id)); }

/** The world's Armoury: named weapons anyone can be given. */
export function armoury(typeId) {
    const builtIn = (normalizeGear(baseGear(typeId)).catalogue || []).map(i => ({ ...i, builtIn: true }));
    return [...builtIn, ...userGearOverlay(typeId).catalogue];
}
export function saveArmouryItem(typeId, item) { saveGearOverlay(typeId, saveCatalogueItem(userGearOverlay(typeId), item)); }
export function deleteArmouryItem(typeId, id) { saveGearOverlay(typeId, removeCatalogueItem(userGearOverlay(typeId), id)); }

/** The gear rules a type is actually fought with (overlay applied, complete). */
export function gearFor(type) {
    return normalizeGear(withUserGear(type)?.gear);
}

/** Every type, with its validation result: [{ type, errors, warnings }]. */
export function allTypes() {
    return listTypes(combatLibrary()).map(raw => {
        const type = withUserGear(withUserAbilities(raw));
        return { type, ...validateType(type) };
    });
}

/** The type picked for this System, or null if none is picked, it is gone, or it is invalid. */
export function activeCombatType() {
    const id = combatPrefs().activeType;
    if (!id) return null;
    const type = withUserGear(withUserAbilities(getType(combatLibrary(), id)));
    if (!type || validateType(type).errors.length) return null;
    return type;
}

export function setActiveCombatType(id) {
    combatPrefs().activeType = String(id || '');
    saveSettings();
}

export function setCombatEnabled(on) {
    combatPrefs().enabled = Boolean(on);
    saveSettings();
}

/**
 * Persona characters (fork). A character is a persona if it was marked so in its profile, or,
 * when never marked either way, if it sits in the "OC" category. A persona whose name matches
 * the active persona IS the player in combat, so the two share one set of stats.
 */
export function isPersonaChar(char) {
    if (!char || char.isPlayer) return false;
    if (typeof char.isPersona === 'boolean') return char.isPersona;
    return String(char.category || '').trim().toLowerCase() === 'oc';
}

/** Whether the persona box on the card was ticked by hand: somebody only the player plays, so nobody to invite or to rank against. */
export const isMarkedPersona = (char) => Boolean(char) && !char.isPlayer && char.isPersona === true;

export function setPersonaChar(char, on) {
    char.isPersona = Boolean(on);
    saveSettings();
}

/** The persona character that stands in for the player called `name`, or null. */
export function personaRecordFor(name) {
    const want = String(name || '').trim().toLowerCase();
    if (!want) return null;
    return (getSettings().characters || []).find(c => c?.name && isPersonaChar(c)
        && String(c.name).trim().toLowerCase() === want) || null;
}

/** Roster flags: disabled characters are not offered as opponents; hidden ones are not listed. */
export const isCombatDisabled = (char) => Boolean(char?.combatDisabled);
export const isCombatHidden = (char) => Boolean(char?.combatHidden);

/* ------------------------------------------------------------- generic enemies (fork) */

function enemyStore() {
    const settings = getSettings();
    if (!settings.combatEnemies || typeof settings.combatEnemies !== 'object' || Array.isArray(settings.combatEnemies)) settings.combatEnemies = {};
    return settings.combatEnemies;
}

/** The generic enemy classes of a world type (no character card): the ones it comes with, until the list is changed. */
export function genericClasses(typeId) {
    return normalizeGenericList(enemyStore()[typeId] || starterEnemies(typeId));
}

export function saveGenericClassFor(typeId, cls) {
    enemyStore()[typeId] = saveGenericClass(genericClasses(typeId), cls);
    saveSettings();
}

/** Adds a new class and returns it as saved (with its own id). */
export function addGenericClassFor(typeId, cls) {
    enemyStore()[typeId] = addGenericClass(genericClasses(typeId), cls);
    saveSettings();
    return enemyStore()[typeId].at(-1);
}

/**
 * The record a generic enemy class keeps its portraits in, shaped like a character card (id, name, imageUrl,
 * images), so the portrait block, the writer and every protection characters have work on it unchanged. Made on
 * first use; the class's current name is written onto it, so Find lost can suggest files by name.
 */
export function enemyPortraitHolder(typeId, cls) {
    const settings = getSettings();
    if (!settings.enemyPortraits || typeof settings.enemyPortraits !== 'object' || Array.isArray(settings.enemyPortraits)) settings.enemyPortraits = {};
    const key = enemyPortraitKey(typeId, cls?.id);
    if (!settings.enemyPortraits[key]) settings.enemyPortraits[key] = { id: key, name: '', imageUrl: '', images: [] };
    const holder = settings.enemyPortraits[key];
    holder.id = key;
    if (cls?.name) holder.name = String(cls.name);
    return holder;
}

/** The portrait a generic enemy class fights with, or '' when it has none. */
export function enemyPortraitUrl(typeId, classId) {
    return getSettings().enemyPortraits?.[enemyPortraitKey(typeId, classId)]?.imageUrl || '';
}

/** Taking a class away keeps its portraits: making it again under the same name gets them back. */
export function removeGenericClassFor(typeId, id) {
    // An empty list stays: somebody who wants none of them does not get them back.
    enemyStore()[typeId] = removeGenericClass(genericClasses(typeId), id);
    saveSettings();
}
