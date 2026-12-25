import { judgeTest, judgeExam, examRewards, examScorecard, isPerfectTest } from '../../../src/activity-exam-core.js';
import { TWIST_TEXT } from '../../../src/activity-drill-moves-core.js';
import { settleActivity, activitySettings, credentialItem, sfx } from '../activities-runtime.js';
import { runDrill } from './drill-ui.js';
import { runDrillGame } from './drill-game-ui.js';
import { runArchery } from './archery-ui.js';
import { gameText } from '../../../src/drill-games/index.js';
import { resultCard } from './harvest-ui.js';

/**
 * The exam screen (fork): a gauntlet of drills, one after another, each a different move, with a twist from the examiner after the
 * first. The plan (which drills, which moves, how hard, what share of the points each needs, which twist) is worked out in
 * src/activity-exam-core.js; this file runs it. It has no world words: the exam, the examiner and the credential are named by the
 * caller from the preset's terms.
 *
 * A live scorecard shows every test: waiting, now, or stamped passed or failed with its score. A perfect test (90% of the points or
 * more) earns a second chance, held until a test is failed: then that test can be sat once more. Without a second chance, the first
 * test failed ends the exam. A pass raises the skill by one rank and pays the credential (both done by settleActivity).
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const percent = (n) => `${Math.round(n * 100)}%`;
const MOVE_NAME = { popup: 'pop-up targets', swipe: 'strikes', sigil: 'a sigil', beat: 'the beat', track: 'a moving target' };
/** What a test is, in a few words: a game of its own, the range, or a move. */
const testName = (test) => (test.game ? gameText(test.game).name : test.range ? 'ten shots at the range' : MOVE_NAME[test.mechanic] || '');
const TWIST_NAME = { feint: 'Feints', fast: 'Faster', small: 'Smaller window' };

/**
 * @param {object} win
 * @param {{ examiner: string, label: string, activityId?: string, subject: string, subjectLabel: string, fromRung: string|null, toRung: string,
 *           credentialName: string, plan: { drill: string, difficulty: string, need: number, mechanic?: string, twist?: string }[],
 *           drills: Record<string, object>, words: { exam: string, examiner: string, credential: string }, onLeave: () => void,
 *           onAgain: () => void, rng?: () => number }} ctx
 */
export function runExam(win, ctx) {
    const { plan, drills, words } = ctx;
    const verdicts = [];
    const retried = [];
    let chance = false;
    let current = 0;
    let stampAt = -1;         // the row whose stamp is new on this card (it animates once)
    let alive = true;
    let drillNow = null;
    const examiner = ctx.examiner || words.examiner;

    win.resetTalk();
    win.setView('play');
    win.setTitle(ctx.label, 'fa-certificate');
    win.setHelp([
        { title: 'The goal', text: `Pass every test to raise ${ctx.subjectLabel} from ${ctx.fromRung || 'no rank'} to ${ctx.toRung}. Passing earns a ${ctx.credentialName}.` },
        { title: 'The tests', text: `${plan.length} drill${plan.length === 1 ? '' : 's'} in a row${plan.some(t => t.mechanic) ? ', each a different move' : ', each harder than the last'}. Each one needs a share of the points, shown before it starts.${plan.some(t => t.twist) ? ` After the first, the ${words.examiner.toLowerCase()} adds a twist: feints, a faster pace or a smaller window.` : ''}` },
        { title: 'The scorecard', text: 'The card shows every test: the one you are on, and a stamp on each one you have sat, with its score.' },
        { title: 'A second chance', text: `A perfect test (90% of the points or more) earns a second chance. You can hold one at a time. If you then fail a test, you can sit that test once more. Without one, the first test you fail ends the ${words.exam.toLowerCase()}.` },
        { title: 'Retrying', text: 'You can sit the exam again later. A failed attempt gives a little XP, and no rank or credential.' },
    ]);

    /** The scorecard: a row per test with its move, twist, the share needed and its stamp. */
    function scorecard() {
        const sc = examScorecard(plan, verdicts, { current, chance, retried });
        const box = el('ol', 'snpc-exam-card');
        box.setAttribute('aria-label', 'Scorecard');
        for (const row of sc.rows) {
            const drill = drills[row.drill];
            const li = el('li', `snpc-exam-row is-${row.state}`);
            const what = el('span', 'snpc-exam-what');
            what.append(el('strong', '', drill?.label || row.drill), el('small', '', ` ${testName(row)}${row.twist ? ` · ${TWIST_NAME[row.twist]}` : ''} · ${row.difficulty} · needs ${percent(row.need)}`));
            li.append(what);
            if (row.state === 'passed' || row.state === 'failed') {
                const stamp = el('span', `snpc-exam-stamp is-${row.state}${row.index === stampAt ? ' is-new' : ''}`, `${row.state === 'passed' ? (row.perfect ? 'Perfect' : 'Passed') : 'Failed'} ${percent(row.score)}`);
                if (row.retried) stamp.title = 'Sat a second time';
                li.append(stamp);
            } else if (row.state === 'now') li.append(el('span', 'snpc-exam-now', 'Next'));
            box.append(li);
        }
        const foot = el('p', `snpc-exam-chance${sc.chance ? ' is-held' : ''}`, sc.chance ? 'Second chance held: if you fail a test, you can sit it again.' : 'A perfect test earns a second chance.');
        const wrap = el('div', 'snpc-exam-sheet');
        wrap.append(box, foot);
        return wrap;
    }

    /** A plain card with the scorecard, a few lines and buttons. */
    function card(title, lines, buttons) {
        if (!alive || !win.isOpen()) return;
        const box = el('div', 'snpc-act-result snpc-exam');
        box.append(el('h3', '', title), scorecard());
        const list = el('ul');
        for (const l of lines) list.append(el('li', '', l));
        box.append(list);
        const row = el('div', 'snpc-act-row');
        for (const [text, onClick, quiet] of buttons) {
            const b = el('button', `snpc-act-btn${quiet ? ' is-quiet' : ''}`, text);
            b.type = 'button';
            b.addEventListener('click', onClick, { once: true });
            row.append(b);
        }
        box.append(row);
        win.main.replaceChildren(box);
        stampAt = -1;
        row.firstChild?.focus();
    }

    function intro(i) {
        current = i;
        const test = plan[i];
        const drill = drills[test.drill];
        card(`Test ${i + 1} of ${plan.length}: ${drill.label}`, [
            test.mechanic ? `This one is ${testName(test) || 'the drill'}, ${drill.rounds} rounds, ${test.difficulty} setting.` : `This one is ${testName(test)}, on the ${test.difficulty} setting.`,
            ...(test.twist ? [`${examiner}'s twist: ${TWIST_TEXT[test.twist]}`] : []),
            `You need ${percent(test.need)} of the points to pass.`,
            'Press Begin when you are ready. The box above the drill says what to do and which keys to use.',
        ], [['Begin', () => begin(i)], ['Give up', () => conclude(), true]]);
    }

    function begin(i) {
        const test = plan[i];
        sfx('activity_exam_begin');
        const common = { label: ctx.label, drill: drills[test.drill], difficulty: test.difficulty, keepTalk: true, rng: ctx.rng, data: ctx.data, card: ctx.card, onLeave: ctx.onLeave, onAgain: ctx.onAgain, onFinish: (run) => verdictOf(i, run) };
        if (test.game) { drillNow = runDrillGame(win, { ...common, partner: '', teacher: ctx.examiner, game: test.game }); return; }
        if (test.range) { drillNow = runArchery(win, { ...common, partner: '', weapon: test.range, aim: ctx.aim || 'point', help: test.difficulty !== 'hard', me: ctx.me, bestKey: '' }); return; }
        drillNow = runDrill(win, {
            partner: '', label: ctx.label, drill: drills[test.drill], difficulty: test.difficulty, keepTalk: true,
            mechanic: test.mechanic || '', twist: test.twist || '', rng: ctx.rng,
            onLeave: ctx.onLeave, onAgain: ctx.onAgain,
            onFinish: (run) => verdictOf(i, run),
        });
    }

    function verdictOf(i, run) {
        const test = plan[i];
        const v = judgeTest(run.results, test.need);
        const second = verdicts[i] !== undefined;
        verdicts[i] = v;
        stampAt = i;
        const line = `You scored ${percent(v.score)}; ${percent(test.need)} was needed.`;
        sfx(v.passed ? 'activity_mech_stamp_thud' : 'activity_exam_fail');
        let earned = false;
        if (v.passed && isPerfectTest(v) && !chance) { chance = true; earned = true; }
        const extra = earned ? ['A perfect test: you earned a second chance.'] : [];
        if (v.passed && i + 1 < plan.length) {
            current = i + 1;
            card(`Test ${i + 1} passed`, [line, ...extra], [['Next test', () => intro(i + 1)], ['Stop here', () => conclude(), true]]);
        } else if (v.passed) {
            current = -1;
            card('Last test passed', [line, ...extra], [[`See the ${words.exam.toLowerCase()} result`, () => conclude()]]);
        } else if (chance && !second) {
            current = i;
            card(`Test ${i + 1} not passed`, [line, 'You hold a second chance. Use it to sit this test once more?'], [
                ['Use the second chance', () => { chance = false; retried.push(i); intro(i); }],
                [`End the ${words.exam.toLowerCase()}`, () => conclude(), true],
            ]);
        } else {
            current = -1;
            card(`Test ${i + 1} not passed`, [line], [[`See the ${words.exam.toLowerCase()} result`, () => conclude()]]);
        }
    }

    function conclude() {
        if (!alive || !win.isOpen()) return;
        alive = false;
        const verdict = judgeExam(verdicts, plan.length);
        const sat = verdicts.filter(Boolean);
        const rewards = examRewards({ passed: verdict.passed, average: verdict.average, tests: Math.max(1, sat.length), credential: ctx.credentialName });
        const items = rewards.credential ? [credentialItem(rewards.credential)] : [];
        const lines = settleActivity({
            activityId: ctx.activityId || 'exam', label: ctx.label, partner: ctx.examiner,
            // A pass moves the rank up by itself, so the skill gets no extra XP on top of it.
            subject: verdict.passed ? '' : ctx.subject, lines: win.talk(),
            summary: `${ctx.label} (${ctx.subjectLabel}, to ${ctx.toRung}) with ${ctx.examiner}: ${verdict.passed ? 'passed' : 'not passed'}, ${percent(verdict.average)} on average${retried.length ? ', with a second chance used' : ''}.`,
            rewards: { grade: rewards.grade, levelXp: rewards.levelXp, profXp: rewards.profXp, items, ...(rewards.promote ? { promote: { prof: ctx.subject } } : {}) },
        });
        if (rewards.credential && !activitySettings().itemsOn) lines.push(`Turn the Inventory on in the Activities settings to keep the ${rewards.credential}.`);
        const early = !verdict.passed && sat.length < plan.length && sat.every(v => v.passed);
        sfx(verdict.passed ? 'activity_exam_pass' : 'activity_exam_fail');
        const title = verdict.passed ? `${words.exam}: passed` : early ? `${words.exam}: stopped early` : `${words.exam}: not passed`;
        current = -1;
        resultCard({
            title, grade: rewards.grade, extra: `${percent(verdict.average)} on average`,
            lines: [verdict.passed ? `${ctx.subjectLabel} is now ${ctx.toRung}.` : early ? `${sat.length} of ${plan.length} tests passed. Finish all of them to rise a rank.` : 'No rank or credential this time.', ...lines],
            again: verdict.passed ? '' : 'Sit it again', onAgain: verdict.passed ? null : ctx.onAgain, onLeave: ctx.onLeave, win,
        });
        // The scorecard stays on the result, so the stamps can be seen at the end.
        const box = win.main.querySelector('.snpc-act-result');
        box?.querySelector('h3')?.after(scorecard());
    }

    if (!plan.length) conclude();
    else intro(0);
    /** The drill being sat now (its run), for the screen's own tests. */
    return { drill: () => drillNow };
}
