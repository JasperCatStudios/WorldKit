import { hostPortraitOf } from '../../../src/host-portrait-core.js';
import { faceForReaction } from '../../../src/moving-portrait-core.js';
import { createMovingPortrait, loadMovingPack } from '../../../src/moving-portrait.js';
import { activitySettings, cardOf } from '../activities-runtime.js';

/**
 * The partner watching a game (fork): a small portrait in the corner that reacts to how it goes. Their moving portrait when they
 * have one, else their picture, else their initial; the border takes the colour of the reaction, so it reads without any art. Short
 * built-in words go beside it, unless the talk or the built-in lines are off in the Activities settings.
 */
const MOOD = { delighted: '#ffd65a', pleased: '#6fd6ae', neutral: '#a4947d', uneasy: '#6fa8dc', displeased: '#e0604c' };

export function createCheer(partner) {
    const root = document.createElement('div');
    root.className = 'snpc-cheer';
    const face = document.createElement('div');
    face.className = 'snpc-cheer-face';
    face.setAttribute('role', 'img');
    face.setAttribute('aria-label', partner);
    face.textContent = [...partner][0]?.toUpperCase() || '?';
    const says = document.createElement('span');
    says.className = 'snpc-cheer-says';
    says.setAttribute('aria-live', 'polite');
    root.append(face, says);
    const card = cardOf(partner);
    const url = hostPortraitOf(card);
    if (url) {
        const img = new Image();
        img.alt = '';
        img.draggable = false;
        img.addEventListener('load', () => { if (!moving) face.replaceChildren(img); });
        let spare = card?.imageUrl === url ? '' : card?.imageUrl || '';
        img.addEventListener('error', () => { if (spare) { img.src = spare; spare = ''; } });
        img.src = url;
    }
    let moving = null;
    let gone = false;
    let mood = 'neutral';
    if (card?.teaMoving) {
        loadMovingPack(card.teaMoving).then(pack => createMovingPortrait(pack, { label: partner })).then((made) => {
            if (gone) { made.stop(); return; }
            moving = made;
            face.replaceChildren(made.el);
            made.face(faceForReaction(mood, made.names));
            made.start();
        }).catch(err => console.warn('[Worldkit] The moving portrait could not be shown, so the picture is used', err));
    }
    const show = (word) => { mood = word; face.style.borderColor = MOOD[word] || MOOD.neutral; moving?.face(faceForReaction(word, moving.names)); };
    let timer = 0;
    return {
        el: root,
        /** Shows a reaction ('delighted', 'pleased', 'neutral', 'uneasy', 'displeased') and one of the lines, for a moment. */
        react(word, lines = []) {
            show(word);
            const s = activitySettings();
            says.textContent = s.showTalk && s.cannedLines && lines.length ? lines[Math.floor(Math.random() * lines.length)] : '';
            clearTimeout(timer);
            timer = setTimeout(() => { says.textContent = ''; show('neutral'); }, 1700);
        },
        stop() { gone = true; clearTimeout(timer); moving?.stop(); },
    };
}
