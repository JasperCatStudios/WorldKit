import test from 'node:test';
import assert from 'node:assert/strict';
import { context, bus, chat } from './helpers/swipe-host.mjs';

/**
 * The one-time repairs Cognition runs when a chat opens (dates read late, entries moved along when the calendar was set forward, places
 * from the scene header) mark the store once they have run. That mark is saved also when they found nothing to put right, or they ran
 * again on every open.
 */
globalThis.window ||= { addEventListener() {}, removeEventListener() {} };
const settings = await import('../src/settings.js');
settings.initSettings();
Object.assign(settings.getSettings(), { enabled: true });
const cognition = await import('../src/cognition.js');
const { STORE_KEY } = await import('../src/cognition-store-core.js');
const { normalizeStore } = await import('../src/cognition-store-core.js');
cognition.initCognition();

const H = (date) => `[ 🕰️ Time 09:00 PM | 🗓️ ${date} | 📍 Street | ☀️ Clear ]\n\nThey walk.`;

test('a chat with nothing to put right still keeps the marks, and saves them once', async () => {
    chat.length = 0;
    chat.push({ name: 'Story', is_user: false, is_system: false, mes: H('Wednesday, September 20, 2012'), send_date: '2026-11-24T13:00:00.000Z', extra: {} });
    const store = normalizeStore({});
    delete store.datesFixed; delete store.redatesChecked; delete store.placesFilled; delete store.quotesSpoken;
    context.chatMetadata = { [STORE_KEY]: store, worldkit_calendar: { days: [{ was: Date.UTC(2012, 8, 20), now: 'Sunday, September 30, 2012', at: Date.UTC(2026, 11, 29) }] } };
    let saves = 0;
    context.saveMetadataDebounced = () => { saves++; };
    await bus.emit('CHAT_CHANGED');
    const kept = context.chatMetadata[STORE_KEY];
    assert.equal(kept.datesFixed, true); assert.equal(kept.redatesChecked, true); assert.equal(kept.placesFilled, true); assert.equal(kept.quotesSpoken, true);
    assert.ok(saves >= 1, 'the marks are saved though nothing changed');
    const after = saves;
    await bus.emit('CHAT_CHANGED');
    assert.equal(saves, after, 'opening the chat again runs nothing and saves nothing more');
    // The marks are kept when the store is read back, as a saved chat would be.
    assert.equal(normalizeStore(JSON.parse(JSON.stringify(kept))).redatesChecked, true);
});
