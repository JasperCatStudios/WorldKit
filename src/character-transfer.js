import { cleanFolder } from './scene-sprites-core.js';
import { normalizeGradient, legacyGradient } from './gradient-style.js';
import { getSettings, saveSettings, normalizeSettings } from './settings.js';
import { createCharacter } from './characters.js';
import { adoptImageForCharacter, createLoreEntry, saveLoreContent } from './api.js';
import { setCurrentPortrait } from './portraits-core.js';
import { tryAutoSyncLorebook, getChatLorebookName } from './lorebook.js';
import { loadWorldInfo } from '../../../../world-info.js';
import { debugLog } from './constants.js';
import { portableCombat, normalizeCombatBlock } from './combat-store.js';
import { normalizeKnives } from './knives-core.js';
import { prefsForExport, prefsFromRecord } from './likes-core.js';
import { normalizeBirthday } from './calendar-core.js';
import { normalizeStartPlace, startPlaceForExport } from './start-place-core.js';
import { normalizeTies } from './cognition-relations-core.js';
import { backstoryForExport, normalizeBackstory } from './cognition-backstory-core.js';
import { kinForCharacterFile, kinFromCharacterFile } from './cognition-kin.js';

/**
 * Sending one character to somebody else, and taking one in.
 *
 * Separate from the whole-settings export in settings.js, which is a backup: it replaces
 * everything you have with everything in the file. This is the other job - one character
 * out of a collection, into somebody else's collection, alongside what is already there.
 *
 * The difference that shapes the format is that the file has to survive leaving this
 * machine. Two things a character record holds are meaningless anywhere else:
 *
 *   - the lorebook link is { world, uid } - an index into a book the recipient has no
 *     copy of. The entry's own words travel instead.
 *   - portraits are paths into /user/images, naming files the recipient does not have.
 *     They used to be inlined as data URIs and written back to disk on the way in, which
 *     worked and was unusable: a character's list is every picture ever generated for
 *     them, so twenty-eight characters carrying sixty-nine files made a hundred-megabyte
 *     JSON file before base64 added its third. The file is words now, and the picture is
 *     the recipient's to supply.
 *
 * A file written by an older version still carries its portraits, and still gets them
 * back. Nothing in the reader assumes they are absent.
 */

/** The starting place for a file: by the name the place has now, since it may have been renamed after it was picked. */
function startPlaceForFile(raw) {
    const s = normalizeStartPlace(raw);
    const now = s && (getSettings().scene?.locations || []).find(l => l?.id === s.id)?.name;
    return startPlaceForExport(now ? { ...s, name: now } : s);
}

/** The birthday for a file: who knows it goes by name, since ids are not the same on another install. */
function birthdayForExport(raw) {
    const b = normalizeBirthday(raw);
    if (!b) return {};
    return { birthday: { ...b, who: b.who.map(id => (getSettings().characters || []).find(c => c.id === id)?.name).filter(Boolean) } };
}

export const TRANSFER_FORMAT = 'worldkit-characters';
/** Files written before the rename. Still read. */
const LEGACY_TRANSFER_FORMATS = ['sillynpc-characters'];
export const TRANSFER_VERSION = 1;

/* ─── Out ─────────────────────────────────────────────────────────────────── */

/** A character's lore entry as words rather than as a pointer, or null. */
async function readLoreEntry(char) {
    if (!char?.lorebook?.world) return null;
    try {
        const worldData = await loadWorldInfo(char.lorebook.world);
        const entries = worldData?.entries;
        const entry = Array.isArray(entries)
            ? entries.find(e => Number(e.uid) === Number(char.lorebook.uid))
            : entries?.[char.lorebook.uid];
        if (!entry || !String(entry.content ?? '').trim()) return null;
        return {
            keys: Array.isArray(entry.key) ? entry.key.map(String) : [],
            content: String(entry.content),
        };
    } catch (err) {
        debugLog('Could not read the lore entry for export', err);
        return null;
    }
}

/**
 * One character, as something that can be sent: everything about them except their face.
 *
 * @param {object} char
 * @returns {Promise<object>} The record.
 */
export async function serialiseCharacter(char) {
    return {
        name: String(char.name || ''),
        color: String(char.color || ''),
        colorText: String(char.colorText || ''),
        colorBorder: String(char.colorBorder || ''),
        colorBg: String(char.colorBg || ''),
        gradient: normalizeGradient(char.gradient),
        category: String(char.category || ''),
        imageFit: String(char.imageFit || ''),
        aliases: Array.isArray(char.aliases) ? structuredClone(char.aliases) : [],
        imagePrompt: String(char.imagePrompt || ''),
        imageNegative: String(char.imageNegative || ''),
        // The SillyTavern sprite folder for the Scene module's expression sprites: a folder name, not a file, so it travels.
        ...(char.spriteFolder ? { spriteFolder: cleanFolder(char.spriteFolder) } : {}),
        // A secret identity travels by the other card's name (ids are not the same on another install).
        // Known ties travel by the other person's name too; a name that is no card here is the player.
        ties: normalizeTies(char.ties).map(t => ({ name: t.name, label: t.label, note: t.note })),
        identity: char.identity ? { withName: String(char.identity.withName || ''), prompt: String(char.identity.prompt || ''), knownBy: (Array.isArray(char.identity.knownBy) ? char.identity.knownBy : []).map(k => String(k?.name || '')).filter(Boolean) } : null,
        statusOverrides: char.statusOverrides && typeof char.statusOverrides === 'object'
            ? structuredClone(char.statusOverrides)
            : {},
        // No portraits. They used to be inlined as data URIs, which was the right instinct -
        // a stored portrait is a path into /user/images and names a file the recipient does
        // not have - and the wrong size by two orders of magnitude. A character's images list
        // is every picture ever generated for them, not the one in use, so a collection of
        // twenty-eight characters carrying sixty-nine files came to a hundred megabytes, and
        // base64 adds a third on top of that. A JSON file nobody can open or send is not a
        // transfer format.
        //
        // So the file is words, and the picture is the recipient's to supply. Anything
        // exported before this still imports with its portraits: see restoreImages.
        // Knives: plain story-twist text, with the used flags left behind (a pack starts fresh).
        knives: normalizeKnives(char.knives).map(k => ({ text: k.text, ...(k.theme ? { theme: k.theme } : {}) })),
        // Likes and dislikes, only when there are any (a card without them is sent without the field).
        ...prefsForExport(char.prefs),
        // What they remember from before the story, only when there is any.
        ...backstoryForExport(char.backstory),
        ...birthdayForExport(char.birthday),
        ...startPlaceForFile(char.startPlace),
        // Ticked as an adult for the phone's dating app (phone-spark.js).
        ...(char.adult === true ? { adult: true } : {}),
        // The combat sheets under every world type, so a shared cast can fight at once.
        combat: portableCombat(char.combat),
        lore: await readLoreEntry(char),
    };
}

/**
 * The file, for one character or a selection of them.
 *
 * @param {object[]} chars
 * @returns {Promise<object>} The payload.
 */
export async function exportCharacters(chars) {
    const records = [];
    for (const char of chars) records.push(await serialiseCharacter(char));

    return {
        format: TRANSFER_FORMAT,
        version: TRANSFER_VERSION,
        exported: new Date().toISOString(),
        characters: records,
        // Family trees and circles go by name, for each world, only where they touch these characters.
        ...((families) => (Object.keys(families).length ? { families } : {}))(safeKin(() => kinForCharacterFile(chars), {})),
    };
}

function safeKin(fn, fallback) {
    try { return fn(); } catch (err) { debugLog('Transfer: families failed', err); return fallback; }
}

/* ─── In ──────────────────────────────────────────────────────────────────── */

/**
 * Reads a transfer file, refusing anything that is not one.
 *
 * Told apart from a whole-settings backup on purpose, and by name rather than by shape:
 * a backup also has a `characters` array, and importing one here would take a person's
 * whole collection and file it as a single character.
 *
 * @param {string} text
 * @returns {object} The payload.
 */
export function parseTransferFile(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('That file is not JSON.');
    }

    if (!data || typeof data !== 'object') throw new Error('That file is empty.');

    if (data.format !== TRANSFER_FORMAT && !LEGACY_TRANSFER_FORMATS.includes(data.format)) {
        throw new Error(Array.isArray(data.characters)
            ? 'That looks like a full settings backup rather than a character file. '
              + 'Import it from Advanced, which replaces everything rather than adding to it.'
            : 'That is not a Worldkit character file.');
    }
    if (!Array.isArray(data.characters) || data.characters.length === 0) {
        throw new Error('That character file has nobody in it.');
    }
    if (Number(data.version) > TRANSFER_VERSION) {
        throw new Error(`That file was written by a newer version of Worldkit (${data.version}).`);
    }

    return data;
}

/** A name nobody is using yet: "Vesper", then "Vesper (2)", "Vesper (3)". */
function freeName(wanted) {
    const taken = new Set((getSettings().characters || [])
        .map(c => String(c.name || '').toLowerCase()));
    if (!taken.has(wanted.toLowerCase())) return wanted;
    for (let n = 2; ; n++) {
        const candidate = `${wanted} (${n})`;
        if (!taken.has(candidate.toLowerCase())) return candidate;
    }
}

/** Writes the record's fields onto a card, leaving its id and its place alone. */
function applyRecord(char, record, name) {
    char.name = name;
    char.color = String(record.color || char.color || '');
    char.colorText = String(record.colorText || '');
    char.colorBorder = String(record.colorBorder || '');
    char.colorBg = String(record.colorBg || '');
    char.gradient = normalizeGradient(record.gradient) || legacyGradient(record);
    char.imageFit = String(record.imageFit || '');
    char.imagePrompt = String(record.imagePrompt || '');
    char.imageNegative = String(record.imageNegative || '');
    // A sprite folder only when the file names one; a file without it leaves the card's own alone.
    if (typeof record.spriteFolder === 'string') {
        const folder = cleanFolder(record.spriteFolder);
        if (folder) char.spriteFolder = folder; else delete char.spriteFolder;
    }
    char.identity = record.identity && typeof record.identity === 'object'
        ? { withId: '', withName: String(record.identity.withName || ''), prompt: String(record.identity.prompt || ''), knownBy: (Array.isArray(record.identity.knownBy) ? record.identity.knownBy : []).map(n => ({ id: '', name: String(n || '') })).filter(k => k.name) }
        : null;
    if (Array.isArray(record.ties)) char.ties = normalizeTies(record.ties.map(t => ({ to: '', name: t?.name, label: t?.label, note: t?.note })));
    char.aliases = Array.isArray(record.aliases) ? structuredClone(record.aliases) : [];
    char.statusOverrides = record.statusOverrides && typeof record.statusOverrides === 'object'
        ? structuredClone(record.statusOverrides)
        : {};

    // The category name comes along; registering it is normalizeSettings' job, which the
    // import runs at the end. It already adopts any category a card names but the register
    // does not list, so creating it here would be the same work done twice.
    char.category = String(record.category || '');

    // Knives, when the file has them (an overwrite replaces the card's list; a file without them leaves it alone).
    if (Array.isArray(record.knives)) char.knives = normalizeKnives(record.knives.map(k => ({ text: k?.text, theme: k?.theme, used: false })));
    else if (!Array.isArray(char.knives)) char.knives = [];

    // Likes and dislikes, when the file has them. A file without them leaves the card's own alone.
    const likes = prefsFromRecord(record);
    if (likes.action === 'set') char.prefs = likes.prefs;
    else if (likes.action === 'clear') delete char.prefs;

    // Backstory, when the file has any. A file without it leaves the card's own alone.
    if (Array.isArray(record.backstory)) char.backstory = normalizeBackstory(record.backstory);

    // A birthday, when the file has one. Who knows it comes back from names; a name that is no card here is left out.
    const birthday = normalizeBirthday(record.birthday);
    if (birthday) {
        const cards = getSettings().characters || [];
        char.birthday = { ...birthday, who: birthday.who.map(n => cards.find(c => c.name === n)?.id).filter(Boolean) };
    }

    // Where they start, when the file says so: by name, looked up among the places here each time it is used.
    const start = normalizeStartPlace(record.startPlace);
    if (start) char.startPlace = { ...start, id: '' };
    if (typeof record.adult === 'boolean') { if (record.adult) char.adult = true; else delete char.adult; }

    // Combat sheets, when the file has them. A file without them leaves the card as it was.
    if (record.combat && typeof record.combat === 'object') char.combat = normalizeCombatBlock(record.combat);
}

/**
 * Writes the inlined portraits back to disk and points the card at the right one.
 *
 * Added to what the card already has, never in place of it. Files written by this version carry no portraits at all,
 * and overwriting a character from one used to empty its portrait list: every portrait it had fell off the card.
 */
async function restoreImages(char, record) {
    const wanted = Number(record.portrait);
    const stored = [];
    for (const dataUri of Array.isArray(record.images) ? record.images : []) {
        if (typeof dataUri !== 'string' || !dataUri.startsWith('data:')) continue;
        // Writes the file (named after this card's id) and lists it - the same path a portrait chosen from disk
        // takes, so an imported one behaves like any other.
        stored.push(await adoptImageForCharacter(char, dataUri, { use: false }));
    }

    if (stored.length) {
        setCurrentPortrait(char, stored[wanted >= 0 && wanted < stored.length ? wanted : 0]);
    }
}

/**
 * Gives the imported card its lore.
 *
 * An entry the recipient already keeps for this name wins, and the file's words are
 * dropped - the same rule fillLore follows, and for the same reason: a lorebook curated
 * by hand is better than anything arriving in a file, and writing a second entry for one
 * person is how a lorebook fills with duplicates.
 *
 * @returns {Promise<string>} What happened, for the report.
 */
async function restoreLore(char, record) {
    if (!record.lore || !String(record.lore.content || '').trim()) return '';

    if (await tryAutoSyncLorebook(char, { silent: true })) {
        return 'kept your existing lore entry';
    }

    const world = getSettings().defaultLorebook || getChatLorebookName();
    if (!world) return 'no lorebook to write the lore into';

    try {
        const { uid } = await createLoreEntry(char, world, char.name);
        await saveLoreContent(char, world, uid, (record.lore.keys || []).join(', '), record.lore.content);
        return `wrote its lore into "${world}"`;
    } catch (err) {
        debugLog('Could not write the imported lore entry', err);
        return 'could not write its lore entry';
    }
}

/**
 * Brings the characters in a file into the collection, alongside what is there.
 *
 * `onCollision` is asked what to do about a name already in use and answers 'rename',
 * 'overwrite' or 'skip'. With no handler the answer is rename: an import must not destroy
 * anything without being told to, and a duplicate can be deleted afterwards while an
 * overwritten character cannot be brought back.
 *
 * @param {object} payload From parseTransferFile.
 * @param {{ onCollision?: (name: string) => Promise<string> }} [options]
 * @returns {Promise<{ added: string[], overwritten: string[], skipped: string[], notes: string[] }>}
 */
export async function importCharacters(payload, { onCollision } = {}) {
    const result = { added: [], overwritten: [], skipped: [], notes: [] };
    let renamed = false;

    for (const record of payload.characters) {
        const wanted = String(record?.name || '').trim();
        if (!wanted) { result.skipped.push('(unnamed)'); continue; }

        // The faction tells people with one name apart: the same faction is the same person. One card of the name in another
        // faction is still asked about; of several, one that fits none of them is another version and comes in beside them.
        const named = (getSettings().characters || []).filter(c => String(c.name || '').toLowerCase() === wanted.toLowerCase());
        const faction = (v) => String(v || '').trim().toLowerCase();
        const twin = named.find(c => faction(c.category) === faction(record.category));
        const existing = twin || (named.length === 1 ? named[0] : null);

        let choice = 'rename';
        if (existing) choice = onCollision ? await onCollision(wanted) : 'rename';
        if (existing && choice === 'skip') { result.skipped.push(wanted); continue; }

        const overwriting = Boolean(existing) && choice === 'overwrite';

        // Named before the card exists, not after. createCharacter adds one under this
        // name straight away, so asking afterwards what names are free finds the card it
        // is about to name and renames around it - every import arrived as "(2)".
        const name = overwriting || (named.length && !twin) ? wanted : freeName(wanted);

        // Overwriting keeps the card that is already there - its id and its position -
        // and replaces what is on it. A fresh card would take the name while cast
        // decisions and anything else pointing at the old id kept pointing at a ghost.
        const char = overwriting ? existing : createCharacter(name);

        applyRecord(char, record, name);
        await restoreImages(char, record);
        const loreNote = await restoreLore(char, record);
        if (loreNote) result.notes.push(`${name}: ${loreNote}`);

        (overwriting ? result.overwritten : result.added).push(name);
        if (name !== wanted) renamed = true;
    }

    // Families go by name, so they come in only when every character kept its name.
    if (payload.families && typeof payload.families === 'object') {
        if (renamed) result.notes.push('Family trees and circles were not brought in, because a character was renamed.');
        else {
            const n = safeKin(() => kinFromCharacterFile(payload.families), 0);
            if (n) result.notes.push(`Added ${n} family ${n === 1 ? 'link' : 'links'}.`);
        }
    }

    // The same repair pass settings loaded at startup go through, for the same reason:
    // a file written by an older version is missing whatever has been added since.
    normalizeSettings(getSettings());
    saveSettings();
    return result;
}
