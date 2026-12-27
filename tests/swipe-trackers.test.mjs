import test from 'node:test';
import assert from 'node:assert/strict';
import { host, chat, wait, put, reply, regenerate, carryOn, swipeNew, swipeTo, reload, freshChat } from './helpers/swipe-host.mjs';

/**
 * What a swipe does to the trackers and to Cognition: the real readers on a stand-in SillyTavern (helpers/swipe-host.mjs). Every reply
 * says one number, "HP70", and the stand-in model reads that number back, so what is kept shows which reply it was read from.
 */
const settings = await import('../src/settings.js');
settings.initSettings();
const S = settings.getSettings();
Object.assign(S, { enabled: true, categories: ['Town'], internalStatesMode: 'after' });
S.characters = [{ id: 'id-yoru', name: 'Yoruichi', category: 'Town', aliases: [], images: [], statusOverrides: {} }, { id: 'id-shin', name: 'Shinji', category: 'Town', aliases: [], images: [], statusOverrides: {} }];
const vitals = await import('../src/vitals.js');
const inventory = await import('../src/inventory.js');
const states = await import('../src/internal-states.js');
const cognition = await import('../src/cognition.js');
const extract = await import('../src/cognition-extract.js');
vitals.vitalsSettings().enabled = true;
Object.assign(inventory.inventorySettings(), { enabled: true, includeNpcs: true });
Object.assign(cognition.cognitionSettings(), { enabled: true, checkEvery: 0, sendStates: false, fixPronouns: false, emotions: false });
vitals.initVitals(); inventory.initInventory(); states.initInternalStates(); extract.initCognitionExtract();

const FEEDS = { vitalsProfileId: 'vitals', inventoryProfileId: 'inventory', internalStatesProfileId: 'states', cognitionProfileId: 'cognition' };
let slow = 500; let broken = new Set();
host.ask = async (key, system, user) => {
    const who = FEEDS[key] || key; const n = Number([...user.matchAll(/HP(\d+)/g)].pop()?.[1]);
    host.asked.push(`${who} ${n}`); host.log.push(`${who} ${n}`);
    await wait(slow);
    if (broken.has(who)) return '';
    if (who === 'vitals') return JSON.stringify({ people: [{ name: 'Yoruichi', health: n, reason: `hurt to ${n}` }] });
    if (who === 'inventory') return JSON.stringify({ people: [{ name: 'Yoruichi', add: [{ name: `Coin ${n}`, qty: 1 }], goldChange: 10 }] });
    if (who === 'states') return `<internal_states>\n<details><summary>INTERNAL STATES Turn: 1</summary>HP${n}</details>\n</internal_states>`;
    const ref = 'Yoruichi';
    return JSON.stringify({ events: [{ ref: 'e1', summary: `Yoruichi was hurt to ${n}`, participants: [ref] }], memories: [{ holder: ref, title: `Hurt ${n}`, summary: `Yoruichi was hurt to ${n}`, event: 'e1' }] });
};
const text = (n) => `Yoruichi was struck and Shinji ran. HP${n}`;
const settle = () => wait(9000);
/** What each reader shows for the reply on the screen, as numbers. */
const shown = () => {
    const id = chat.length - 1, m = chat[id], at = m.swipe_id;
    const v = vitals.vitalsStore(), i = inventory.inventoryStore(), c = cognition.cognitionStore();
    const inv = i.people.find(p => p.name === 'Yoruichi');
    return {
        health: v.people.find(p => p.name === 'Yoruichi')?.health ?? 100, vitalsHere: v.turns.some(t => t.key === String(id) && t.swipeId === at),
        coins: (inv?.items || []).map(x => `${x.name}x${x.qty}`), gold: inv?.gold ?? 0, inventoryHere: i.turns.some(t => t.key === String(id) && t.swipeId === at),
        states: Number(/HP(\d+)/.exec(states.statesTextOf(m))?.[1] ?? 0),
        memories: c.memories.map(x => x.title), cognitionHere: c.reads.some(r => r.messageId === id && r.swipeId === at && r.pass === 'light'),
    };
};
const all = (n) => ({ health: n, vitalsHere: true, coins: [`Coin ${n}x1`], gold: 10, inventoryHere: true, states: n, memories: [`Hurt ${n}`], cognitionHere: true });
const begin = async (name) => { slow = 500; broken = new Set(); await freshChat(name); put('Robin arrives.', { user: true }); await reply(text(90)); await settle(); assert.deepEqual(shown(), all(90), 'the first reply is read'); host.asked.length = 0; host.log.length = 0; };
let nth = 0;
const check = (name, fn) => test(name, async () => { await begin(`chat ${++nth}`); await fn(); });

for (const streaming of [false, true]) {
    const how = streaming ? 'streaming on' : 'streaming off';
    check(`a new swipe is read, by everything, from its own words (${how})`, async () => {
        await swipeNew(text(80), { streaming }); await settle();
        assert.deepEqual(shown(), all(80));
        assert.deepEqual([...host.asked].sort(), ['cognition 80', 'inventory 80', 'states 80', 'vitals 80'], 'each asks once, about the new reply');
    });
    check(`a long memory search before the swipe is written changes nothing (${how})`, async () => {
        await swipeNew(text(80), { streaming, search: 6000 }); await settle();
        assert.deepEqual(shown(), all(80));
        assert.ok(!host.asked.some(a => / 90$/.test(a)), `the old reply was read again: ${host.asked}`);
    });
    check(`a swipe that fails brings the reply before it back, with no new request (${how})`, async () => {
        await swipeNew(text(80), { streaming, fail: true }); await settle();
        assert.equal(chat.at(-1).swipe_id, 0);
        assert.deepEqual(shown(), all(90)); assert.deepEqual(host.asked, []);
    });
}

check('swiping back and on again brings each reply its own, with no new request', async () => {
    await swipeNew(text(80)); await settle(); await swipeNew(text(70)); await settle(); host.asked.length = 0;
    for (const [at, n] of [[1, 80], [0, 90], [2, 70], [0, 90], [1, 80]]) { await swipeTo(at); await settle(); assert.deepEqual(shown(), all(n), `swipe ${at}`); }
    assert.deepEqual(host.asked, []);
});

check('the same after the page is loaded again', async () => {
    await swipeNew(text(80)); await settle(); await reload(); await settle(); host.asked.length = 0;
    assert.deepEqual(shown(), all(80));
    await swipeTo(0); await settle(); assert.deepEqual(shown(), all(90));
    await swipeTo(1); await settle(); assert.deepEqual(shown(), all(80)); assert.deepEqual(host.asked, []);
});

check('swiping on while the reply before it is still being read keeps the two apart', async () => {
    slow = 5000; await reply(text(85)); await wait(1500); slow = 500;
    await swipeNew(text(75)); await settle(); await wait(6000);
    assert.equal(shown().health, 75); assert.equal(shown().states, 75);
    assert.deepEqual(shown().memories, ['Hurt 90', 'Hurt 75']); assert.deepEqual(shown().coins, ['Coin 90x1', 'Coin 75x1']); assert.equal(shown().gold, 20);
    await swipeTo(0); await settle();
    assert.equal(shown().health, 85); assert.equal(shown().states, 85); assert.deepEqual(shown().memories, ['Hurt 90', 'Hurt 85']); assert.equal(shown().gold, 20);
});

check('a reader that is slow finishes on a swipe that is already there without writing over it', async () => {
    await swipeNew(text(80)); await settle();
    slow = 4000; await swipeNew(text(70)); await wait(1200); await swipeTo(0); slow = 500; await settle(); await wait(4000);
    assert.deepEqual(shown(), all(90));
    await swipeTo(2); await settle(); assert.deepEqual(shown(), all(70));
});

for (const silent of [false, true]) check(`a swipe ${silent ? 'cut off by a lost connection' : 'you stop midway'} keeps what was written, and that is what is read`, async () => {
    await swipeNew(`${text(80)} And then the wall came down on them.`, { streaming: true, stopAt: text(80), silent }); await settle();
    assert.deepEqual(shown(), all(80));
    assert.deepEqual([...host.asked].sort(), ['cognition 80', 'inventory 80', 'states 80', 'vitals 80'], 'each asks once');
});

check('an empty answer leaves the swipe unread, and the replies around it right', async () => {
    broken = new Set(['vitals', 'inventory', 'states', 'cognition']); await swipeNew(text(80)); await settle(); broken = new Set();
    assert.equal(shown().states, 0); assert.deepEqual(shown().memories, []); assert.equal(shown().health, 100);
    await swipeTo(0); await settle(); assert.deepEqual(shown(), all(90));
    await swipeTo(1); await settle(); assert.equal(shown().states, 80); assert.deepEqual(shown().memories, ['Hurt 80'], 'read again on coming back');
});

check('a read asked for by hand comes back too, with reading by itself off', async () => {
    await swipeNew(text(80)); await settle();
    cognition.cognitionSettings().lightPass = false;
    try { await swipeTo(0); await settle(); assert.deepEqual(shown().memories, ['Hurt 90']); } finally { cognition.cognitionSettings().lightPass = true; }
});

check('stopped before a word came, the "..." that is left is not read', async () => {
    await swipeNew('...', { streaming: true, stopAt: '...', silent: true }); await settle();
    assert.deepEqual(host.asked, []); assert.deepEqual(shown().memories, []);
    await swipeTo(0); await settle(); assert.deepEqual(shown(), all(90)); assert.deepEqual(host.asked, []);
});

test('how people feel follows the swipe too, and comes back without asking again', async () => {
    const emotion = await import('../src/cognition-emotion.js'); emotion.initCognitionEmotion();
    host.settings.expressions = { api: 0 }; cognition.cognitionSettings().emotions = true;
    const asked = []; host.feeling = async (t) => { asked.push(t); return /HP90/.test(t) ? 'anger' : 'joy'; };
    const say = (n) => `\u27e6Yoruichi\u27e7 "It hurts, Shinji." HP${n}`; const feels = () => cognition.cognitionStore().feelings['id-yoru']?.label;
    await freshChat('feelings'); await reply(say(90)); await settle(); assert.equal(feels(), 'anger');
    await swipeNew(say(80)); await settle(); assert.equal(feels(), 'joy');
    await swipeNew(say(70), { fail: true }); await settle(); assert.equal(feels(), 'joy');
    await swipeTo(0); await settle(); assert.equal(feels(), 'anger'); assert.equal(asked.length, 2);
    cognition.cognitionSettings().emotions = false;
});

/** Requests sent while a reply was being written: between "asked" and "complete" (or "failed") in the log. */
const early = () => { let on = false; return host.log.filter(l => { if (l === 'asked') on = true; else if (l === 'complete' || l === 'failed') on = false; else return on; return false; }); };
const four = (n) => ['cognition', 'inventory', 'states', 'vitals'].map(w => `${w} ${n}`);
const WRITE = { 'a reply': (n, how) => reply(text(n), how), 'a swipe': (n, how) => swipeNew(text(n), how), 'a regenerate': (n, how) => regenerate(text(n), how), 'a continue': (n, how) => carryOn(` ${text(n)}`, how) };

for (const [what, write] of Object.entries(WRITE)) for (const streaming of [false, true]) {
    check(`${what} is complete before anything is asked about it, after a long search too (${streaming ? 'streaming' : 'not streaming'})`, async () => {
        await write(80, { streaming, search: 6000 }); await settle();
        assert.deepEqual(early(), [], host.log.join(', '));
        const after = host.log.slice(host.log.indexOf('complete') + 1).sort();
        // Vitals and Inventory read a reply once, so one that is carried on much later is left to their Update button.
        assert.deepEqual(after, what === 'a continue' ? four(80).filter(l => /^(cog|sta)/.test(l)) : four(80));
    });
}

check('a page that hides the Stop button does not make anything start early', async () => {
    host.hiddenStop = true;
    await swipeNew(text(80), { streaming: true, search: 3000, writing: 9000, first: 20 }); await settle();
    assert.deepEqual(early(), [], host.log.join(', ')); assert.deepEqual(shown(), all(80));
});

check('a reply not read yet when the next one is asked for waits until that one is there, however long it takes', async () => {
    await reply(text(80)); await wait(100);
    await reply(text(70), { writing: 130000 }); await settle();
    assert.deepEqual(early(), [], host.log.join(', '));
    assert.deepEqual([...host.asked].sort(), [...four(70), ...four(80)].sort());
});

check('Cognition waits again when the next reply was asked for while it waited for the Internal States', async () => {
    cognition.cognitionSettings().sendStates = true; slow = 5000;
    try { await reply(text(80)); await wait(3000); await reply(text(70), { search: 6000, writing: 8000 }); await settle(); await wait(20000); } finally { cognition.cognitionSettings().sendStates = false; }
    assert.deepEqual(early(), [], host.log.join(', ')); assert.ok(host.asked.includes('cognition 80') && host.asked.includes('cognition 70'), host.asked.join(', '));
});

check('a reply written in two goes (Auto-Continue) is read once, whole', async () => {
    await swipeNew(text(80), { streaming: true }); await carryOn(` ${text(75)}`, { streaming: true, search: 4000 }); await settle();
    assert.deepEqual(early(), [], host.log.join(', ')); assert.deepEqual([...host.asked].sort(), four(75)); assert.deepEqual(shown(), all(75));
});

check('a reply carried on while it is being read is read again, whole', async () => {
    slow = 8000; await swipeNew(text(80)); await wait(2000); await carryOn(` ${text(75)}`); slow = 500; await settle(); await wait(12000);
    assert.equal(shown().states, 75); assert.deepEqual(shown().memories, ['Hurt 75']);
});
