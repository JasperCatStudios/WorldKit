import { extension_settings } from '../../../../extensions.js';
import { getContext } from '../../../../st-context.js';
import { debugLog } from './constants.js';
import { getSettings } from './settings.js';
import { addGalleryPicture, galleryOf, saveGalleryEntry, removeGalleryPicture } from './gallery.js';
import { normalizeNsfwSwitches, describeRequest, cleanDescription, characterByName, drawnPictureOptions,
    normalizeGallerySending, pickSendable, withSent } from './gallery-core.js';
import { fitSize, VISION_SIDE, VISION_QUALITY } from './phone-vision.js';

/**
 * The gallery's links to the phone (fork): the NSFW switch for each character, which lives in
 * the phone's settings; Describe, which writes a picture's description through the phone's
 * connection profile; and keeping every picture the phone draws in its character's gallery.
 */

const PHONE_KEY = 'sillynpc_phone';
const DESCRIBE_TIMEOUT_MS = 90_000;
const DESCRIBE_TOKENS = 400;

/** The phone's settings as saved. Read only: the phone writes them. */
function phoneSettings() {
    return extension_settings[PHONE_KEY] || {};
}

/** Whether a character's NSFW switch is on in the phone settings. Off by default. */
export function isNsfwOn(id) {
    return normalizeNsfwSwitches(phoneSettings().nsfw)[String(id || '')] === true;
}

/** Whether the phone contact `name` is one WorldKit character with its NSFW switch on. */
export function nsfwOnForName(name) {
    const char = characterByName(name, getSettings().characters);
    return Boolean(char) && isNsfwOn(char.id);
}

/** Whether Describe can run, and if not, why, in plain words. */
export function describeReady() {
    const s = phoneSettings();
    if (!s.profileId) return { ok: false, why: 'Describe sends the picture through the phone\'s connection profile. Choose one in the phone settings first.' };
    if (!getContext()?.ConnectionManagerRequestService) return { ok: false, why: 'SillyTavern\'s Connection Manager is not available, so Describe cannot send the picture.' };
    return { ok: true, why: '' };
}

/** The picture as a JPEG data URL, its longest side fitted into the vision size. */
async function pictureForModel(file) {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('The picture file could not be read.'));
        img.src = file;
    });
    const { w, h } = fitSize(img.naturalWidth, img.naturalHeight, VISION_SIDE);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', VISION_QUALITY);
}

/**
 * Writes a description of a gallery picture through the phone's connection profile, with who is
 * where given as words. Nothing is saved here: the editor shows the answer to keep or drop.
 *
 * @returns {Promise<string>} the description
 * @throws {Error} with a plain reason
 */
export async function describePicture(entry, nameOf) {
    const ready = describeReady();
    if (!ready.ok) throw new Error(ready.why);
    const url = await pictureForModel(entry.file);
    const { system, user } = describeRequest(entry, nameOf);
    const messages = [
        { role: 'system', content: system },
        { role: 'user', content: [{ type: 'text', text: user }, { type: 'image_url', image_url: { url } }] },
    ];
    const work = getContext().ConnectionManagerRequestService.sendRequest(
        phoneSettings().profileId, messages, DESCRIBE_TOKENS, { extractData: true, includePreset: false }, {},
    );
    Promise.resolve(work).catch(() => { /* reported below, or abandoned after the time limit */ });
    let timer = null;
    const late = new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('The phone\'s model did not answer in time.')), DESCRIBE_TIMEOUT_MS);
    });
    let result;
    try {
        result = await Promise.race([work, late]);
    } catch (err) {
        debugLog('Gallery: Describe failed', err);
        throw new Error(String(err?.message || err) || 'The request failed. This model may not accept pictures.');
    } finally {
        clearTimeout(timer);
    }
    const text = cleanDescription(typeof result === 'string' ? result : result?.content);
    if (!text) throw new Error('The model wrote no description. It may not see pictures through this connection profile: Test vision in the phone\'s prompt viewer checks that.');
    return text;
}

/** A drawn picture as a data URL, whatever the drawing path handed back. */
async function asDataUrl(data) {
    if (typeof data === 'string' && data.startsWith('data:image/')) return data;
    const blob = data instanceof Blob ? data : await (await fetch(String(data))).blob();
    return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('The picture could not be read.'));
        reader.readAsDataURL(blob);
    });
}

/**
 * Saves a picture the phone drew to disk and to the gallery of the WorldKit character who sent it.
 * A contact with no single matching character is skipped. Never throws.
 *
 * @param {{ name: string, data: string|Blob, prompt?: string, mode?: string, api?: string, workflow?: string, nsfw?: boolean, at?: number }} drawn
 *   at: when it was drawn, for a picture kept later (the gallery's added date)
 * @returns {Promise<object|null>} the new gallery entry, or null
 */
export async function keepDrawnPicture({ name, data, prompt = '', mode = 'character', api = '', workflow = '', nsfw = false, at = 0 }) {
    try {
        const char = characterByName(name, getSettings().characters);
        if (!char) { debugLog(`Gallery: no single WorldKit character is named "${name}", so the drawn picture stays in the phone only.`); return null; }
        const url = await asDataUrl(data);
        const options = drawnPictureOptions(char.id, { mode, api, prompt, workflow, nsfw });
        return await addGalleryPicture(char, url, at > 0 ? { ...options, now: at } : options);
    } catch (err) {
        debugLog('Gallery: keeping a drawn picture failed', err);
        return null;
    }
}

/* ---- the phone sending gallery pictures ---------------------------------------------- */

/**
 * A gallery picture the phone contact `name` may send now, or null. Null too when the switch is off, the contact is
 * no single WorldKit character, or nothing is allowed. `category` limits the pick ('selfie' for "send me a selfie").
 *
 * @returns {{ char: object, entry: object } | null}
 */
export function pickGalleryPicture(name, { category = '', now = Date.now() } = {}) {
    const sending = normalizeGallerySending(phoneSettings().galleryPictures);
    if (!sending.enabled) return null;
    const char = characterByName(name, getSettings().characters);
    if (!char) return null;
    const entry = pickSendable(galleryOf(char), char.id, isNsfwOn, { now, category, notWithinDays: sending.notWithinDays });
    return entry ? { char, entry } : null;
}

/** Whether this unprompted text should carry a gallery picture: the switch is on and the chance comes up. */
export function rollGalleryPicture(rand = Math.random) {
    const sending = normalizeGallerySending(phoneSettings().galleryPictures);
    return sending.enabled && rand() * 100 < sending.chance;
}

/** Notes that the picture was sent, so it is not sent again for a few days. Never throws. */
export function markGallerySent(char, entry, now = Date.now()) {
    try {
        const live = galleryOf(char).find(e => e.id === entry.id);
        if (live) saveGalleryEntry(char, withSent(live, now));
    } catch (e) {
        debugLog('Gallery: could not note a sent picture', e);
    }
}

/* ---- moving the phone's older pictures ------------------------------------------------ */

/** The WorldKit character a phone contact name stands for, or null when none or more than one has that name. */
export function galleryCharacterFor(name) {
    return characterByName(name, getSettings().characters) || null;
}

/** Takes a just-kept picture back out (and its file) when it did not check out. */
export async function discardKeptPicture(name, file) {
    const char = galleryCharacterFor(name);
    const entry = char ? galleryOf(char).find(e => e.file === file) : null;
    if (entry) await removeGalleryPicture(char, entry.id, { deleteFile: true });
}

/** The character's gallery as stored, for checking what is already kept. */
export function galleryFor(char) {
    return char ? galleryOf(char) : [];
}
