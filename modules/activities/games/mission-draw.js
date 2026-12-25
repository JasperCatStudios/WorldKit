import { combatPrefs, enemyPortraitUrl } from '../../../src/combat-access.js';
import { andList } from '../../../src/combat-talk.js';
import { dbItemNamed, toInventoryItem } from '../../../src/item-database.js';
import { databaseItems } from '../../../src/inventory.js';
import { paintFace } from '../../../src/portrait-face.js';
import { rollLoot, difficultyOf, fallenStory } from '../../../src/mission-core.js';
import * as draw from '../../../src/mission-draw-core.js';
import { missionStory, askFallen, send, dropOrders } from './mission-story.js';
import { healerOf } from '../../../src/combat-healers.js';
import { giversFor, missionMinutes, ordersText } from '../../../src/mission-orders.js';
import { loadMapArt } from '../../../src/combat-map-art.js';
import { readWalkPictures, playWalk, calm } from '../../../src/mission-walk.js';
import { carryIn, carryOut } from '../../../src/mission-carry.js';
import { sheetGate } from '../../../src/ui-starter-sheet.js';
import { hasTypeData, getTypeData } from '../../../src/combat-store.js';
import { healthShare, keepHealth } from '../../../src/shared-health.js';
import { partnerList, cardOf, userName, settleActivity, logMission, missionDead, markDead, inventoryActive, activitySettings, missionOffer, saveMissionOffer } from '../activities-runtime.js';

/**
 * Drawn missions (fork): the screens of the quick way to play one. The rules are in src/mission-draw-core.js. The fight is in
 * the Combat window, or with dice. A drawn mission takes a few minutes and is not saved: closing the page drops it, with
 * nothing spent.
 */

/** The fight of a drawn mission that is going on, so it can be found again. */
let fighting = '';

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const button = (text, onClick, className = 'snpc-act-btn') => {
    const b = el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
};
const icon = (name) => { const i = el('i', `fa-solid ${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
const signed = (n) => (n >= 0 ? `+${n}` : String(n));

/** What a drawn mission needs to know of somebody. */
const seatOf = (w, kit, record, id = record?.id) => {
    const data = getTypeData(record, w.type.dataKey);
    return { id, name: id === 'player' ? userName() : record.name, level: kit.levelOf(record), heals: data ? healerOf(w.type, data, record.name).level : 0, sturdy: Number(kit.viewOf(w, record).pools.health?.max) || 0 };
};

/** Draws a mission and a squad out of whoever is there. */
function dealOne(w, kit) {
    const gone = new Set(missionDead().map(p => p.id));
    const people = partnerList().map(p => cardOf(p.name)).filter(c => c?.id && !gone.has(c.id) && hasTypeData(c, w.type.dataKey)).map(c => seatOf(w, kit, c));
    return draw.drawMission({ missions: w.missions, people, player: seatOf(w, kit, kit.recordOf('player'), 'player'), nameOf: (id) => w.classes.find(c => c.id === id)?.name || '' }, { id: `${Date.now()}` });
}

/** Whoever may hand out a mission here, best first. The dead give no orders. */
export function giversHere(w, kit) {
    const gone = new Set(missionDead().map(p => p.id));
    const people = partnerList().map(p => cardOf(p.name)).filter(c => c?.id && !gone.has(c.id)).map(c => ({ id: c.id, name: c.name, aliases: (c.aliases || []).map(a => (typeof a === 'string' ? a : a?.pattern)).filter(Boolean) }));
    return giversFor(w.type.id, people, String(kit.recordOf('player')?.category || ''));
}

/** Asks the story to hand out this mission in the next reply, and keeps it under Missions. False when no chat is open. */
function giveOrders(w, { mission, run }, giver) {
    const foes = [...new Set(run.foes.map(f => w.classes.find(c => c.id === f.classId)?.name).filter(Boolean))].join(', ');
    const minutes = missionMinutes(mission, { difficulty: run.difficulty, drawn: true, choice: activitySettings().missionTime });
    const text = ordersText({ user: userName(), giver, what: w.words.one, name: mission.name, blurb: mission.blurb, foes, hard: { easy: 'an easy one', hard: 'a dangerous one' }[run.difficulty] || '', squad: run.squad, minutes }).replace(/\|/g, '/').replace(/\{\{/g, '{ {').replace(/\}\}/g, '} }');
    // Not the old orders and the new ones at once.
    dropOrders();
    return saveMissionOffer({ typeId: w.type.id, missionId: mission.id, giver: giver?.name || '', run, at: Date.now() }) && send(text);
}

/** A mission by itself, for the setting that lets the story hand them out: { name, giver } or null. */
export function giveOne(w, kit) {
    if (!hasTypeData(kit.recordOf('player'), w.type.dataKey) || !w.missions.length) return null;
    const dealt = dealOne(w, kit);
    // Nobody hands out a mission to himself or to his own squad's leader: whoever comes along does not give it.
    const giver = giversHere(w, kit).find(g => !dealt.run.squad.some(p => p.id === g.id)) || null;
    return giveOrders(w, dealt, giver) ? { name: dealt.mission.name, giver: giver?.name || '' } : null;
}

/**
 * A mission somebody asks the player along on by text (src/phone-invites-core.js): drawn as for the story's orders, with
 * `giver` as who asks, and not kept yet. Null when there is no sheet or no mission. Kept with saveMissionOffer once accepted.
 */
export function dealRequest(w, kit, giver) {
    if (!hasTypeData(kit.recordOf('player'), w.type.dataKey) || !w.missions.length) return null;
    const { mission, run } = dealOne(w, kit);
    return { typeId: w.type.id, missionId: mission.id, giver: String(giver || ''), run, at: Date.now(), name: mission.name, blurb: mission.blurb || '', what: w.words.one || 'mission' };
}

/** Whether the fight of a drawn mission is still going on. It is shown again. */
export const drawnFightOpen = async (combat) => Boolean(fighting) && (await combat()).missionFightOpen(fighting, true);

/**
 * @param {object} win the activity window
 * @param {object} ctx as for runMissions; onSetup goes back to choosing
 * @param {object} w the world as missions see it: { type, classes, words, missions }
 * @param {{ recordOf: (id: string) => object, levelOf: (record: object) => number, combat: Function, showsWalk: Function, foeRecords: Function, scaleFor: Function, viewOf: Function, giants: Function }} kit
 * @param {{ mission, run, giver: string } | null} [offer] a mission given in the story, to be played as it was given
 */
export function runDrawn(win, ctx, w, kit, offer = null) {
    const nameOf = (id) => w.classes.find(c => c.id === id)?.name || '';
    // You need a sheet to be drawn, and only people who have one are drawn with you.
    const gate = sheetGate(w.type, [kit.recordOf('player')], { level: w.missions[0]?.level, onDone: () => runDrawn(win, ctx, w, kit, offer) });
    if (gate) {
        win.setView('hub');
        win.setTitle('Drawn mission', 'fa-dice-d20');
        const box = el('div', 'snpc-act-setup wk-draw');
        const row = el('div', 'snpc-act-row');
        row.append(button('Back', ctx.onAgain, 'snpc-act-btn is-quiet'));
        box.append(gate, row);
        win.main.replaceChildren(box);
        return;
    }
    const deal = () => { offer = null; return dealOne(w, kit); };
    let { mission, run } = offer || deal();
    const art = Promise.all([loadMapArt(), readWalkPictures()]).catch(() => {});
    win.setView('hub');
    win.setTitle('Drawn mission', 'fa-dice-d20');

    const hearts = (now, most) => {
        const h = el('span', 'wk-draw-hearts');
        h.setAttribute('role', 'img');
        h.setAttribute('aria-label', `${now} of ${most} left`);
        for (let i = 0; i < most; i++) h.append(el('i', i < now ? 'is-full' : ''));
        return h;
    };
    const person = (p) => {
        const c = el('div', `wk-mission-person${p.hearts > 0 ? '' : ' is-down'}`);
        const f = el('span', 'wk-mission-face');
        const url = kit.recordOf(p.id)?.imageUrl;
        paintFace(f, { portrait: typeof url === 'string' ? url : '', words: ' ' });
        c.append(f, el('b', '', p.name), el('small', '', `Tier ${p.tier}${p.role ? ` · ${draw.ROLES[p.role].label}` : ''}`), hearts(p.hearts, draw.HEARTS));
        return c;
    };
    const enemy = (f) => {
        const c = el('div', `wk-mission-person is-foe${f.hearts > 0 ? '' : ' is-down'}`);
        const face = el('span', 'wk-mission-face');
        const own = w.classes.find(x => x.id === f.classId);
        paintFace(face, { portrait: enemyPortraitUrl(w.type.id, f.classId), words: [own?.name, own?.like], side: 'foe' });
        c.append(face, el('b', '', f.name), el('small', '', f.boss ? w.words.boss : 'Enemy'), hearts(f.hearts, f.most));
        return c;
    };
    const group = (label, nodes) => { const g = el('div', 'wk-mission-party'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); g.append(...nodes); return g; };

    function briefing() {
        const box = el('div', 'snpc-act-setup wk-draw');
        const rules = draw.DRAW_RULES[run.difficulty];
        const waiting = draw.battleFoes(run, kit.giants(w, mission));
        // With Combat switched off there are only the dice.
        const fights = combatPrefs().enabled;
        const many = fights ? waiting.length : run.foes.length;
        box.append(el('h3', '', mission.name), el('p', '', mission.blurb));
        box.append(el('p', 'wk-mission-news', `${difficultyOf(run.difficulty).label}: ${many} ${many === 1 ? 'enemy' : 'enemies'}${rules.boss ? `, one of them ${nameOf(mission.boss.id)}` : ''}.`));
        box.append(el('h4', '', 'Your squad'), group('Your squad', run.squad.map(person)));
        if (offer) box.append(el('p', 'snpc-act-note', offer.giver ? `Given by ${offer.giver}.` : 'Given in the story.'));
        const lead = run.squad.find(p => p.commander);
        box.append(el('p', 'snpc-act-note', `${lead.id === 'player' ? 'You command' : `${lead.name} commands`}${run.squad.length > 1 ? '' : ' yourself'}. ${fights ? 'It comes down to one fight. Something may happen on the way.' : `It is settled with dice: ${signed(rules.roll)} on yours. Tiers count: S +4, A +2, B +1, C 0, D -1.`}`));
        if (run.squad.length > 1) {
            const list = el('ul', 'wk-draw-roles');
            for (const p of run.squad) if (p.role && (!fights || draw.ROLES[p.role].fight)) { const li = el('li'); li.append(icon(draw.ROLES[p.role].icon), el('b', '', `${draw.ROLES[p.role].label}: ${p.id === 'player' ? 'you' : p.name}.`), document.createTextNode(` ${fights ? draw.ROLES[p.role].fight : draw.ROLES[p.role].dice}`)); list.append(li); }
            if (list.childElementCount) box.append(list);
        }
        const row = el('div', 'snpc-act-row');
        row.append(button('Set out', fights ? setOut : () => round([])), button('Draw again', () => { ({ mission, run } = deal()); briefing(); win.main.querySelector('.wk-draw-again')?.focus({ preventScroll: true }); }, 'snpc-act-btn is-quiet wk-draw-again'), button('Back', ctx.onSetup, 'snpc-act-btn is-quiet'));
        box.append(row);
        if (fights) {
            const dice = el('div', 'snpc-act-row wk-draw-dice');
            dice.append(button('Settle it with dice', () => { if (!busy) round([]); }, 'snpc-act-btn is-quiet'), el('small', '', `No fight: a few quick rounds against ${run.foes.length}, with ${signed(rules.roll)} on your dice. Tiers count: S +4, A +2, B +1, C 0, D -1.`));
            box.append(dice);
        }
        if (!offer) box.append(ordersForm());
        win.main.replaceChildren(box);
    }

    /** Optional: the mission is handed out in the story first, by whoever has the authority, and played when the player is ready. */
    function ordersForm() {
        const all = giversHere(w, kit);
        const form = el('details', 'wk-draw-orders');
        const title = el('summary', '', 'Have it given in the story first');
        const select = el('select', 'snpc-act-select');
        select.setAttribute('aria-label', 'Who gives the mission');
        const known = new Set(all.map(g => g.id));
        select.append(new Option('Whoever has the authority', ''), ...all.map(g => new Option(`${g.name}, ${g.title}`, g.id)));
        const others = el('optgroup');
        others.label = 'Somebody else';
        others.append(...partnerList().filter(p => !known.has(p.id)).map(p => new Option(p.name, p.id)));
        if (others.childElementCount) select.append(others);
        // Not somebody who is sent along, if there is anybody else.
        select.value = (all.find(g => !run.squad.some(p => p.id === g.id)) || all[0])?.id || '';
        const row = el('div', 'snpc-act-row');
        row.append(select, button('Send to story', () => {
            const giver = all.find(g => g.id === select.value) || (select.value ? { name: partnerList().find(p => p.id === select.value)?.name, title: '' } : null);
            if (!giveOrders(w, { mission, run }, giver)) { toastr.warning('Open a chat first: the orders are given there.', 'Worldkit'); return; }
            toastr.success(`Your next reply brings the orders for ${mission.name}. It waits under Missions until you set out.`, 'Worldkit');
            win.close();
        }));
        form.append(title, el('p', 'snpc-act-note', 'In your next reply they hand you this mission, as part of the story. It waits under Missions until you set out.'), row);
        return form;
    }

    /* ---- the fight ---- */
    let busy = false;
    // What the battle-map fight left each of the squad with, by id (its result's people).
    let fought = {};
    const chatId = () => SillyTavern.getContext().chatId;
    async function setOut() {
        if (busy) return;
        busy = true;
        const chat = chatId();
        const isHere = () => win.isOpen() && chatId() === chat;
        try {
            const giants = kit.giants(w, mission);
            run.foes = draw.battleFoes(run, giants);
            const twist = draw.twistOnTheWay(mission, run, { nameOf, giants });
            run.twist = twist;
            const { beginMissionFight, missionFigures } = await kit.combat();
            const party = run.squad.map(p => ({ id: p.id, record: kit.recordOf(p.id), health: healthShare(kit.recordOf(p.id), w.type), front: p.role === 'vanguard', resource: kit.viewOf(w, kit.recordOf(p.id)).pools.resource?.max > 0 ? 1 : null }));
            const foes = kit.foeRecords(w, run.foes.map(f => f.classId), kit.scaleFor(w, mission, run.squad.map(p => p.id), run.difficulty), party.map(p => p.record.name));
            const token = `drawn:${run.id}`;
            const shows = kit.showsWalk() && !calm();
            let made = null;
            const prepare = () => { made ||= makeFight(); return made; };
            const fight = async () => {
                const out = await prepare();
                if (!out.ok) { toastr.warning(out.reason, 'Worldkit'); return false; }
                fighting = token;
                win.close();
                out.show();
                return true;
            };
            const makeFight = () => beginMissionFight({
                later: true, token, party, foes, level: difficultyOf(run.difficulty).level, ease: draw.battleTerms(run), edge: run.edge, maps: mission.fightMaps,
                onEnd: (result) => { if (chatId() === chat) { draw.takeBattle(run, result); fought = result.people || {}; } fighting = ''; },
                onBack: (figures) => {
                    const under = () => { win.open(); result(); return null; };
                    if (shows) carryOut(w.type.id, figures || [], under); else under();
                },
            });
            let scene = null;
            if (shows) {
                const frame = el('div', 'wk-mission-frame wk-draw-frame');
                if (twist) { const note = el('div', 'wk-mission-card-here is-plain'); note.setAttribute('role', 'status'); note.append(el('h4', '', twist.title), el('p', '', twist.text)); frame.append(note); }
                win.main.replaceChildren(frame);
                win.main.scrollTop = 0;
                await Promise.race([art, new Promise(r => setTimeout(r, 1500))]);
                if (!isHere()) return;
                scene = await playWalk(frame, {
                    mission, typeId: w.type.id, back: false, stay: true, meanwhile: prepare, ms: twist ? 3200 : 1900, ...missionFigures(party, foes),
                    arrive: { kind: rules().boss ? 'boss' : 'fight', word: rules().boss ? w.words.boss : 'Fight!', note: foes.map(r => r.name).join(', ') },
                });
            }
            if (!isHere()) { scene?.remove(); return; }
            const ok = scene ? await carryIn(scene, w.type.id, fight) : await fight();
            if (!ok && isHere()) briefing();
        } catch (err) {
            console.error('[Worldkit] a drawn mission could not begin', err);
            toastr.error('The fight could not begin.', 'Worldkit');
            if (isHere()) briefing();
        } finally { busy = false; }
    }
    const rules = () => draw.DRAW_RULES[run.difficulty];

    function round(lines) {
        const box = el('div', 'snpc-act-setup wk-draw');
        box.append(el('h3', '', run.round ? `${mission.name}, round ${run.round} of ${draw.ROUNDS_MAX}` : mission.name));
        box.append(group('Your squad', run.squad.map(person)), group('Enemies', run.foes.map(enemy)));
        const log = el('ol', 'wk-draw-log');
        log.setAttribute('aria-live', 'polite');
        for (const l of lines) {
            const li = el('li', `is-${l.kind}${l.roll?.kind ? ` is-${l.roll.kind}` : ''}`);
            if (l.title) li.append(el('b', '', `${l.title}. `));
            li.append(el('span', '', l.text));
            if (l.roll) { const r = el('small', '', `d20: ${l.roll.nat}${l.roll.total === l.roll.nat ? '' : `, with bonuses ${l.roll.total}`}`); li.append(r); }
            log.append(li);
        }
        if (lines.length) box.append(log);
        const row = el('div', 'snpc-act-row wk-draw-acts');
        if (run.over) row.append(button('See how it went', result));
        else if (run.squad[0].hearts > 0) {
            for (const a of draw.ACTIONS) {
                const b = button('', () => { if (row.isConnected) step(a.id); }, 'snpc-act-btn wk-draw-act');
                b.append(icon(a.icon), el('b', '', a.label), el('small', '', a.about));
                row.append(b);
            }
        } else row.append(button('The others fight on', () => { if (row.isConnected) step('strike'); }));
        if (!run.over) box.append(el('p', 'snpc-act-note', run.squad[0].hearts > 0 ? (run.round ? 'What do you do?' : 'They have seen you. What do you do?') : 'You are out of the fight.'));
        box.append(row);
        if (!run.over) { const out = el('div', 'snpc-act-row'); out.append(button('Fall back', () => { draw.fallBack(run); result(); }, 'snpc-act-btn is-quiet')); box.append(out); }
        win.main.replaceChildren(box);
        win.main.scrollTop = 0;
        row.querySelector('button')?.focus({ preventScroll: true });
    }
    const step = (action) => round(draw.playRound(mission, run, action, { nameOf }));

    let settled = false;
    function result() {
        const down = run.squad.filter(p => p.hearts <= 0);
        if (settled || !down.length) return show([]);
        askFallen(win, { title: mission.name, onDone: show, people: down.map(p => { const url = kit.recordOf(p.id)?.imageUrl; return { id: p.id, name: p.name, picture: typeof url === 'string' ? url : '' }; }) });
    }
    function show(ids) {
        if (settled) return;
        settled = true;
        const dead = run.squad.filter(p => ids.includes(p.id));
        const out = draw.settleDraw(run);
        const db = (() => { try { return databaseItems(); } catch { return []; } })();
        const found = Array.from({ length: out.finds }, () => rollLoot(mission, Math.random)).flat();
        const items = found.map((i) => { const known = dbItemNamed(db, i.name); return known ? toInventoryItem(known, i.qty) : i; });
        const mates = run.squad.slice(1).map(p => p.name);
        const roleWords = () => andList(run.squad.filter(p => p.role).map(p => `${p.name} ${{ commander: 'in command', vanguard: 'in front', healer: 'as the healer' }[p.role]}`));
        const how = { won: 'They did what they came for.', left: 'They pulled back before it was done.', fallen: dead.length ? 'The whole squad fell.' : 'The whole squad fell and had to be brought home.' }[run.over];
        const hurt = out.people.filter(p => p.hearts <= 1 && !ids.includes(p.id)).map(p => `${p.name} (${p.injury.toLowerCase()})`);
        const story = [
            `${andList(run.squad.map(p => p.name))} were drawn for a mission together${mates.length ? `, ${roleWords()}` : ''}: ${mission.name}.${offer?.giver ? ` ${offer.giver} had given them the orders.` : ''} ${mission.blurb} ${how}`,
            ...fallenStory(dead, ids, andList),
            hurt.length ? `Came back the worst for it: ${andList(hurt)}. They will recover.` : '',
            run.friends?.length ? `${andList(run.friends)} turned up to help.` : '',
            run.twist && run.twist.kind !== 'friend' ? run.twist.text : '',
            mates.length ? `Ranks: ${out.people.map(p => `${p.name} ${p.grade}`).join(', ')}.` : '',
        ].filter(Boolean);
        const about = [mission, { difficulty: run.difficulty, drawn: true, over: run.over }];
        // It has been played: it does not wait any longer, and is not handed out after the fact.
        if (offer) { saveMissionOffer(null); dropOrders(); }
        let report = '';
        const shown = settleActivity({
            onReport: (text) => { report = text; }, took: missionMinutes(about[0], { ...about[1], choice: activitySettings().missionTime }),
            activityId: ctx.activity.id, label: w.words.one, partner: mates[0] || '', partners: mates.slice(1), lost: dead.map(p => p.name), lines: [],
            summary: `${mission.name} (drawn, ${difficultyOf(run.difficulty).label}): ${w.words.ratings[out.grade]}.`,
            extra: story, rewards: { grade: { S: 'perfect', A: 'good', B: 'good', C: 'fair', D: 'poor' }[out.grade], levelXp: out.xp, partnerLevelXp: out.xp, items: inventoryActive() ? items : [] },
        });
        const foundText = items.map(i => (i.qty > 1 ? `${i.qty} x ${i.name}` : i.name)).join(', ');
        logMission({ name: mission.name, difficulty: run.difficulty, drawn: true, over: run.over, grade: out.grade, score: out.score, with: mates, ranks: out.people.map(p => `${p.name} ${p.grade}`).join(', '), died: dead.map(p => p.name).join(', '), loot: foundText, report });
        markDead(dead.map(p => (p.id === 'player' ? { ...p, name: userName() } : p)), mission.name);
        // Fought on the battle map: the health it left goes back to where health is kept (shared-health.js).
        // Settled with dice, there is no health, only hearts, so nobody's health changes, but the dead are dead.
        for (const p of run.squad) {
            const left = fought[p.id]?.health;
            const isDead = ids.includes(p.id);
            if (!isDead && !Number.isFinite(Number(left))) continue;
            try { keepHealth(kit.recordOf(p.id), w.type, isDead ? 0 : Math.max(0, Number(left)), { dead: isDead, why: 'mission', tolerance: 0.02 }); } catch (err) { console.warn('[Worldkit] could not keep the health of', p.name, err); }
        }
        const box = el('div', 'snpc-act-result wk-mission-result wk-draw');
        box.append(el('h3', '', { won: 'Mission complete', left: 'Pulled back', fallen: 'The squad has fallen' }[run.over]));
        const grade = el('p', 'wk-mission-grade');
        grade.append(el('b', '', w.words.ratings[out.grade]), el('small', '', ` ${out.score} of 100`));
        box.append(grade);
        const cards = out.people.map((p) => {
            const c = person(p);
            c.classList.remove('is-down');
            c.lastChild.remove();
            c.append(el('small', '', `Rank ${p.grade} · ${'★'.repeat(p.stars)}${'☆'.repeat(5 - p.stars)}`), el('small', '', `${run.fought ? (mates.length ? `${p.share}% of the damage` : `Beat ${run.beaten}`) : `Beat ${p.beaten}`} · ${ids.includes(p.id) ? 'Died' : p.injury}`));
            return c;
        });
        box.append(group('Ranks', cards));
        const list = el('ul');
        if (mates.length) list.append(el('li', '', `MVP: ${out.best}`));
        if (run.twist) list.append(el('li', '', `${run.twist.title}: ${run.twist.text}`));
        if (items.length && !inventoryActive()) list.append(el('li', '', `Found: ${foundText} (not kept: the Inventory${activitySettings().itemsOn ? '' : ' setting of Activities'} is off).`));
        if (run.over === 'fallen' && run.loot) list.append(el('li', '', 'What you picked up was lost on the way.'));
        for (const line of shown) list.append(el('li', '', line));
        box.append(list);
        const row = el('div', 'snpc-act-row');
        if (report) box.append(missionStory(report, about));
        row.append(button('Another mission', ctx.onAgain), button('Back to the hub', ctx.onLeave, 'snpc-act-btn is-quiet'));
        box.append(row);
        win.main.replaceChildren(box);
    }

    briefing();
}
