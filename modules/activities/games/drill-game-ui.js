import { DRILLS, gameText, gameOptions, resultsOf, topOfGame, worldOfGame, LEVEL_OF } from '../../../src/drill-games/index.js';
import { clamp, stars } from '../../../src/drill-games/kit.js';
import { drillRewards } from '../../../src/activity-drill-core.js';
import { calm } from '../../../src/mission-walk.js';
import { soundSettings } from '../../../src/sound-runtime.js';
import { touchDevice } from '../../../src/touch-ease.js';
import { settleActivity, saveDrillBest, scoreNews, stopMusic } from '../activities-runtime.js';
import { bigButton, talker, resultCard } from './harvest-ui.js';
import { guideBox, pick } from './guide.js';
import { whenGone } from './gone.js';
import { boardCard, chaseLine } from './board.js';
import { castGame, crestLines } from './drill-cast.js';
import { openDrillStage } from './drill-stage/index.js';
import { drillSounds, wakeSound } from './drill-stage/sounds.js';

/** A drill game in the Activities window (fork): the words, one game of it, and what it was worth. The rules are in src/drill-games. */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const LAST_LOOK_MS = 900;

/** How to play a game, for the device in hand. */
export const gameHow = (id) => { const t = gameText(id); return pick(`${cap(t.finger || t.point)}. Or use the button under the picture: ${t.key.replace('; the arrow keys work too', '')}.`, `Mouse: ${t.point}. Space: ${t.key}.${t.more || ''}`); };

/**
 * @param {object} win the activity window
 * @param {{ partner: string, teacher?: string, activityId?: string, label: string, drill: object, game?: string, difficulty: string, subject?: string, subjectLabel?: string, bestKey?: string, data?: object,
 *           keepTalk?: boolean, onLeave: () => void, onAgain: () => void, onFinish?: (run: object) => void, rng?: () => number }} ctx
 *   teacher: who trains, when they are not also a partner who learns (an examiner); data: the player's combat sheet; onFinish: an exam judges the run
 */
export function runDrillGame(win, ctx) {
    const { partner, label, drill, onLeave, onAgain } = ctx;
    const id = ctx.game || drill.game; const teacher = ctx.teacher || partner; const text = gameText(id, teacher); const rng = ctx.rng || Math.random;
    const run = { results: [], points: 0, bestCombo: 0, difficulty: ctx.difficulty, drill: { rounds: 10 }, over: false, state: null };
    let stage = null; let button = null; let done = false; let begun = false; let spoke = false; let cast = null;
    const board = { board: ctx.bestKey || drill.id, label, profs: [drill.prof || ctx.subject].filter(Boolean), taste: ctx.taste || label, top: topOfGame(id), partner };
    stopMusic();
    if (!ctx.keepTalk) win.resetTalk();
    win.setView('play');
    win.setTitle(label, 'fa-dumbbell');
    win.setHelp([
        { title: 'The goal', text: text.aim },
        { title: 'Controls', text: gameHow(id) },
        { title: 'Hearts', text: ctx.difficulty === 'easy' ? 'On Easy there are none: take all the time you need.' : `You have ${ctx.difficulty === 'hard' ? 'three' : 'five'}. When the last one is gone, the drill ends.` },
        { title: 'What it trains', text: `${ctx.subjectLabel ? `It trains ${ctx.subjectLabel}. ` : ''}The better the drill goes, the more it is worth: three stars is a perfect one.` },
        { title: 'Pause', text: 'The drill waits while you type or read the chat.' },
    ]);
    const told = () => { const s = run.state; return s ? `the drill "${text.name}": ${run.over ? (s.over === 'lost' ? 'it went wrong before the end' : `finished, ${stars(s)} of 3 stars`) : `${Math.round(DRILLS[id].progress(s) * 100)}% done`}, ${s.score} points, longest streak ${s.best}` : `about to begin the drill "${text.name}"`; };
    const speak = ctx.onFinish ? () => {} : talker(win, partner, label, told);
    if (!ctx.onFinish) win.onSay((words) => { speak('chat', words); });

    const wrap = el('div', 'snpc-act-flight snpc-dgame'); const guide = guideBox(); const place = el('div', 'snpc-fly-place');
    guide.set(text.name, { how: gameHow(id) });
    const view = el('div', 'snpc-dgame-view'); view.setAttribute('role', 'group'); view.setAttribute('aria-label', `${text.name}. ${gameHow(id)}`);
    const says = el('p', 'snpc-dgame-says'); says.setAttribute('role', 'status'); const foot = el('div', 'snpc-dgame-foot');
    const card = el('div', 'snpc-dgame-card'); const box = el('div', '');
    const go = el('button', 'snpc-act-btn', text.start); go.type = 'button'; go.disabled = true;
    box.append(el('strong', '', text.name), el('p', '', text.aim), go); card.append(box); view.append(card);
    place.append(view, says, foot);
    wrap.append(guide.el, ...(ctx.onFinish ? [] : [chaseLine(board, () => run.state?.score || 0)]), place);
    win.main.replaceChildren(wrap);

    /* ---- the keys that are not the action button, and the pause while somebody types */
    const onKey = (e) => {
        if (!stage || !begun || done || !win.isOpen() || typing(e.target)) return;
        const side = { ArrowLeft: -1, ArrowRight: 1 }[e.code]; const up = { ArrowUp: -1, ArrowDown: 1 }[e.code];
        if (!side && !up) return;
        if (e.type === 'keyup') { if (side) stage.turn(0); return; }
        e.preventDefault();
        if (side) stage.turn(side); else if (!e.repeat) stage.nudge(up);
    };
    const letGo = () => { stage?.release(); stage?.turn(0); };
    const away = () => !win.isOpen() || document.hidden || typing(document.activeElement) || Boolean(win.root?.classList.contains('is-chat-big'));
    const watch = setInterval(() => {
        if (!stage || !begun || done) return;
        if (away()) { if (stage.running) { stage.halt(); view.classList.add('is-waiting'); } } else if (!stage.running && !run.state.over) { view.classList.remove('is-waiting'); stage.run(); }
    }, 200);
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKey); window.addEventListener('blur', letGo);
    function stop() {
        clearInterval(watch); stage?.stop(); button?.destroy();
        document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKey); window.removeEventListener('blur', letGo);
    }
    whenGone(wrap, () => { done = true; stop(); });

    const hear = drillSounds(worldOfGame(id), () => { try { return soundSettings().volume ?? 1; } catch { return 1; } });
    const buzz = (e) => { try { if (touchDevice() && /^(hurt|perfect|strike|counter|made)$/.test(e.type)) navigator.vibrate?.(e.type === 'hurt' ? 40 : 14); } catch { /* fine */ } };
    function build() {
        const at = view.getBoundingClientRect(); const wide = at.width && at.height ? at.width / at.height : 16 / 9;
        const s = DRILLS[id].make({ W: clamp(Math.round(540 * wide), 520, 1000), level: LEVEL_OF[ctx.difficulty] || 'normal', seed: Math.floor(rng() * 2 ** 31) + 1, ...gameOptions(id, ctx.data, ctx.card), lines: cast.lines, ...(id === 'squad' ? { mates: [1, 2, 3].map(n => cast.art.name[`mate${n}`]) } : {}) });
        s.teacher = 'teacher'; run.state = s;
        stage = openDrillStage({
            host: view, art: cast.art, drill: s, calm: calm(), onOver: finish,
            onSay: (line) => { says.textContent = String(line || '').replaceAll('{teacher}', teacher || 'Your teacher'); },
            onSound: (e, now) => { hear(e, now); buzz(e); if (!spoke && now.combo >= 10) { spoke = true; speak('moment', '', '', `the player is doing very well: ${now.combo} in a row`); } },
        });
    }
    go.addEventListener('click', () => {
        if (begun || done || !stage) return;
        begun = true;
        wakeSound();
        card.remove();
        button = bigButton(win, text.big, () => stage.press(), () => stage.release());
        foot.append(button.button);
        if (!touchDevice()) button.button.focus({ preventScroll: true });
        stage.run();
        speak('start');
    });

    function finish(s) {
        if (done) return;
        done = true; run.over = true;
        Object.assign(run, { results: resultsOf(s), points: s.score, bestCombo: s.best });
        letGo();
        setTimeout(() => { if (win.isOpen() && wrap.isConnected) settle(s); }, LAST_LOOK_MS);
    }
    function settle(s) {
        stop();
        if (ctx.onFinish) { ctx.onFinish(run); return; }
        const n = stars(s); const rewards = drillRewards(run);
        speak('end', '', rewards.grade);
        const record = saveDrillBest(board.board, run);
        const lines = settleActivity({
            activityId: ctx.activityId || drill.id, label, partner, subject: ctx.subject || '', lines: win.talk(), winners: [], extra: scoreNews(board, record, run.points),
            summary: `${label}${partner ? ` with ${partner}` : ' alone'} (${text.name}): ${s.over === 'lost' ? 'not finished' : `${n} of 3 stars`}, ${run.points} points.`,
            rewards: { grade: rewards.grade, levelXp: rewards.levelXp, profXp: rewards.profXp, partnerProfXp: rewards.partnerProfXp },
        });
        const top = [s.over === 'lost' ? 'That was one hit too many. Easy lets you go on as long as you like.' : n ? text.won[3 - n] : 'A first try. It gets easier.', `${run.points} points, longest streak ${run.bestCombo}.`];
        if (record.isBest) top.push(record.previous ? `A new best! Your old best was ${record.previous.points}.` : 'Your first score here, and your best so far.');
        else if (record.previous) top.push(`Your best here is ${record.previous.points}.`);
        resultCard({ title: `${'★'.repeat(n)}${'☆'.repeat(3 - n)} ${text.name}`, grade: rewards.grade, extra: record.isBest ? 'new best' : '', lines: [...top, ...lines], again: 'Drill again', onAgain, onLeave, win });
        const standing = boardCard(board);
        if (standing) win.main.querySelector('.snpc-act-result')?.append(standing);
    }

    castGame({ id, me: win.userName || 'You', teacher, rng }).catch((err) => { console.warn('[Worldkit] the drill goes on without pictures', err); return { art: { name: teacher ? { teacher } : {} }, mates: [] }; }).then(async (found) => {
        // The real sign of the player's Crest, when their art folder has its picture.
        if (id === 'relic') found.lines = await crestLines(gameOptions(id, ctx.data, ctx.card).crest).catch(() => null);
        if (done || !wrap.isConnected) return;
        cast = found; build();
        go.disabled = false; go.focus({ preventScroll: true });
    });
    return { run, stop: () => { done = true; stop(); }, get stage() { return stage; } };
}
