import { standInFace } from './combat-standin.js';

/**
 * A face in a box (fork): the portrait, or a drawn one when there is none or its file is gone. A generic enemy gets the
 * kind of creature its name says.
 */

const broken = new Set();
const good = new Set();

/** Calls `lost` when a picture cannot be loaded. Each address is tried once a page. */
export function whenLost(url, lost) {
    if (!url || good.has(url)) return;
    if (broken.has(url)) { lost(); return; }
    const img = new Image();
    img.onload = () => good.add(url);
    img.onerror = () => { broken.add(url); lost(); };
    img.src = url;
}

/** @param {HTMLElement} box @param {{ portrait?: string, words: string|string[], side?: string }} who */
export function paintFace(box, { portrait = '', words, side = 'player' }) {
    const set = (url) => { box.style.backgroundImage = `url("${url.replace(/"/g, '%22')}")`; };
    const drawn = () => { box.textContent = ''; box.classList.add('is-drawn'); set(standInFace(words, side)); };
    if (!portrait) { drawn(); return; }
    set(portrait);
    whenLost(portrait, drawn);
}
