import { spriteFor } from '../../../src/combat-map-core.js';
import { figureSize } from '../../../src/combat-art-core.js';
import { loadMapArt, figureIndex } from '../../../src/combat-map-art.js';
import { readWalkPictures, scenePicture } from '../../../src/mission-walk.js';
import { normalizeGradient } from '../../../src/gradient-style.js';
import { playerRecord } from '../../../src/ui-starter-sheet.js';
import { cardOf, partnerList, worldId } from '../activities-runtime.js';
import { bustOf } from './drill-stage/cutout.js';
import { pictureUrls } from '../../../src/ui-faction.js';
import { crestPicture } from '../../../src/faction-theme.js';
import { linesOf } from '../../../src/drill-games/crest-lines.js';

/**
 * Who is in a drill game (fork): the player, whoever trains them, and the others of the world as patients and squad mates. Somebody with
 * figures for the battle map plays in them; anybody else is there with their portrait, in the colours of their profile.
 */
const HEX = /^#[0-9a-f]{6}$/i;
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
/** The colours of a card: its own first, then the ones of its gradient. */
export function accentOf(card) {
    const stops = (normalizeGradient(card?.gradient)?.stops || []).map(s => s.color);
    const own = [card?.color, card?.colorBorder, card?.colorText, ...stops].find(c => HEX.test(c || ''));
    return own ? [own, ...(stops.length ? stops : [own])].map(c => c.slice(0, 7)) : null;
}
const POSES = ['idle', 'ready', 'attack', 'hurt'];
/** The pictures for these names, by pose, or null when there is none to stand in. */
function posesOf(names) {
    const out = {};
    for (const pose of POSES) { const url = spriteFor(figureIndex(), names, pose)[0]; if (url) out[pose] = { url, size: figureSize(url) }; }
    const first = out.idle || out.ready || out.attack;
    return first ? { ...out, idle: out.idle || first } : null;
}
/** Others for the game: from the teacher's or the player's own people first, and those with a picture. */
function others(count, teacher, me, rng) {
    const groups = [cardOf(teacher)?.category, me?.category].filter(Boolean);
    return partnerList().filter(p => !same(p.name, teacher)).map((p) => {
        const card = cardOf(p.name);
        return { name: p.name, at: (groups.includes(card?.category) ? 2 : 0) + (posesOf([p.name, card?.name].filter(Boolean)) ? 2 : 0) + (p.avatar ? 1 : 0) + rng() };
    }).sort((a, b) => b.at - a.at).slice(0, count).map(p => p.name);
}

/** The lines of a Crest from its picture in the user's own art folder, to trace the real sign; null without one, and the game draws its own. */
export async function crestLines(crest) {
    for (const url of pictureUrls(crestPicture(worldId(), crest))) {
        try {
            const img = new Image(); img.src = url; await img.decode();
            const k = Math.min(1, 128 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
            const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
            const px = g.getImageData(0, 0, w, h).data, lines = linesOf(Uint8Array.from({ length: w * h }, (_, i) => px[i * 4 + 3]), w, h);
            if (lines.length) return lines;
        } catch { /* no such picture: the next place, or the drawn sign */ }
    }
    return null;
}

/**
 * @param {{ id: string, me: string, teacher: string, rng?: () => number }} o id: the game; teacher: '' when training alone
 * @returns {Promise<{ art: object, mates: string[] }>} art as createStage takes it
 */
export async function castGame({ id, me, teacher, rng = Math.random }) {
    const world = worldId();
    await Promise.all([loadMapArt(), readWalkPictures()]).catch(() => {});
    const record = playerRecord();
    const mates = others(/faith|healing/.test(id) ? 6 : 3, teacher, record, rng);
    const people = { hero: me, ...(teacher ? { teacher } : {}), ...Object.fromEntries(mates.map((n, i) => [`mate${i + 1}`, n])) };
    let looks = {};
    try { const { folkFigures } = await import('../../combat/combat-window.js'); looks = folkFigures(me, Object.values(people).filter(n => n !== me)); } catch (err) { console.warn('[Worldkit] no figures for the drill', err); }
    const art = { name: { ...people }, face: {}, accent: {}, bust: {} };
    for (const [role, name] of Object.entries(people)) {
        const card = role === 'hero' ? record : cardOf(name);
        if (card?.imageUrl) art.face[role] = card.imageUrl;
        const colours = accentOf(card);
        if (colours) art.accent[role] = colours;
    }
    if (id === 'squad') ['Your fire mage', 'Your water mage', 'Your lightning mage'].forEach((n, i) => { art.name[`mate${i + 1}`] ||= n; });
    art.figure = (n) => posesOf(people[n] ? looks[people[n]]?.names || [people[n], cardOf(people[n])?.name].filter(Boolean) : [n]);
    art.back = (n) => scenePicture([`${world}-${n}`, n]);
    if (/brawling|hakuda/.test(id) && teacher) art.bust.teacher = await bustOf(art.face.teacher).catch(() => null);
    return { art, mates };
}
