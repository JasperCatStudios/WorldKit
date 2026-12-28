import { getSettings, saveSettings } from './settings.js';
import { cardNamed } from './who.js';
import { getPlayerCard } from './status-logic.js';
import { pickAndProcessImages } from './utils.js';
import { galleryOf, addGalleryPicture, saveGalleryEntry } from './gallery.js';
import { galleryNameOf } from './ui-gallery.js';
import { datingPhotos, describeForAI, isShownImagePath, withDating } from './gallery-core.js';
import { queueResult, armResult } from './result-runtime.js';

/**
 * Spark, the phone's dating app (fork): what it reads and writes of the rest of WorldKit. The rules are in
 * phone-spark-core.js, the screens in modules/phone/spark.js.
 *
 * `adult: true` on a character's card is the player's word that they are 18 or over. Without it they are never on Spark.
 */

/** The card's adult tick. A name two cards share, that cannot be told apart, counts as not ticked. */
export const isSparkAdult = (name) => cardNamed(name)?.adult === true;

export function setSparkAdult(name, on, card = cardNamed(name)) {
    if (!card) return;
    if (on) card.adult = true; else delete card.adult;
    saveSettings();
}

const myCard = () => { try { return getPlayerCard() || null; } catch { return null; } };
/** The tick on the player's own profile, or on a character's card of the same name: true or false, or null when they have no card. */
export const isMeAdult = () => { const c = myCard(); return c ? c.adult === true || isSparkAdult(c.name) : null; };
/** False when there is no card to keep it on. */
export function setMeAdult(on) { const c = myCard(); if (!c) return false; setSparkAdult(c.name, on, c); return true; }

const shown = (e) => ({ file: e.file, text: describeForAI(e, galleryNameOf) });

export const sparkPhotos = (name) => datingPhotos(galleryOf(cardNamed(name))).filter(e => isShownImagePath(e.file)).map(shown);

/** The portrait on the card, for somebody without dating photos. */
export function sparkPortrait(name) {
    const c = cardNamed(name);
    return [c?.imageUrl, c?.defaultPortrait, ...(c?.images || [])].find(p => isShownImagePath(p)) || '';
}

/** Where they usually are: the starting place on their card. */
export const sparkHome = (name) => String(cardNamed(name)?.startPlace?.name || '');

/** The player's own gallery for the profile page: no NSFW pictures, newest first. */
export function sparkMyGallery() {
    try {
        return galleryOf(getPlayerCard()).filter(e => e?.file && !e.nsfw && isShownImagePath(e.file)).slice().reverse().map(e => ({ id: e.id, ...shown(e), dating: e.dating === true }));
    } catch { return []; }
}

export function markSparkPhoto(id, on) {
    const card = getPlayerCard();
    const entry = galleryOf(card).find(e => e.id === id);
    if (entry) saveGalleryEntry(card, withDating(entry, on));
}

/** Asks for a picture and keeps it in the player's gallery, marked. False when none was picked. */
export async function uploadSparkPhoto() {
    const picked = await pickAndProcessImages({ fullSize: true, multiple: false });
    if (!picked.length) return false;
    await addGalleryPicture(getPlayerCard(), picked[0], { dating: true });
    return true;
}

/** Tells the story model of an agreed date with its next reply. A result already waiting goes along with it. */
export function tellSparkDate(text) {
    if (!getSettings() || !queueResult('activities', text, { force: true, append: true })) return false;
    armResult('activities', true);
    return true;
}
