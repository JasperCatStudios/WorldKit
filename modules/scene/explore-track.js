import { getContext } from '../../../../../extensions.js';
import { eventSource } from '../../../../../events.js';
import { saveChatDebounced, substituteParams } from '../../../../../../script.js';
import { getSettings } from '../../src/settings.js';
import { requestOnConnection, isNoApi } from '../../src/connections.js';
import { queueAfterReply, isCurrentReply } from '../../src/after-reply.js';
import { hasReadableText } from '../../src/message-content.js';
import { loadAllMaps, exploreSet, placesCalled } from '../../src/explore-store.js';
import { welcome } from '../../src/explore-core.js';
import { partnerList, missionDead } from '../activities/activities-runtime.js';
import { sceneNames } from '../shim.js';
import { getScene } from '../../src/scene-state.js';
import { EXPLORE_PLACES_SYSTEM, explorePlacesPrompt, locationLines, exploreTracksPlaces, PLACES_KEY, PLACES_READ_EVENT, placesOf, lastPlaces, readingPlaces } from '../../src/npc-locations-core.js';

/**
 * Where people are, for Explore (fork, Scene module): after each story reply a short request on its own connection (else the
 * Internal States one) reads where every named person is, with the NPC location rule of Internal States and the places of
 * Explore's maps to choose from. Somewhere no map shows is "Off this map". What it reads is kept on the reply's metadata, so a
 * swipe has its own and going back in the chat goes back in where people were. Loaded the first time it is needed.
 */

const inFlight = new Set();

function store(message, record) {
    message.extra = message.extra || {};
    message.extra[PLACES_KEY] = message.extra[PLACES_KEY] || {};
    message.extra[PLACES_KEY][String(message.swipe_id ?? 0)] = record;
    saveChatDebounced();
}

/** The people Explore may place: the characters of this world, but the dead and those kept away from these maps. */
export function explorePeople(set) {
    const dead = new Set(missionDead().map(d => String(d?.name || '').toLowerCase()));
    return welcome(set, partnerList().map(p => p.name).filter(n => !dead.has(n.toLowerCase())));
}

/**
 * Reads where people are after one reply. `force` reads it again over what is kept (a continued reply).
 * @returns {Promise<string|undefined>} the lines read
 */
export async function trackPlaces(messageId, { force = false } = {}) {
    if (!exploreTracksPlaces(getSettings())) return;
    const context = getContext();
    const chat = context.chat;
    const message = chat?.[messageId];
    if (!message || message.is_user || message.is_system || !hasReadableText(message)) return;
    if (!force && placesOf(message)) return;
    const swipeId = message.swipe_id ?? 0;
    const chatId = context.chatId;
    const key = `${chatId}:${messageId}:${swipeId}`;
    if (inFlight.has(key)) return;
    inFlight.add(key); readingPlaces.add(key);
    const isCurrent = () => isCurrentReply(getContext(), chatId, messageId, message, swipeId);
    try {
        return await queueAfterReply(async () => {
            if (!exploreTracksPlaces(getSettings()) || (!force && placesOf(message))) return;
            const set = exploreSet(await loadAllMaps());
            if (!set.all.length) return;
            const latest = String(message.mes);
            const depth = Math.max(0, Number(getSettings().internalStatesContextMessages ?? 2));
            const recent = chat.slice(Math.max(0, messageId - depth), messageId).map(m => `${m.name}: ${String(m.mes)}`).join('\n\n');
            const people = explorePeople(set);
            // The Scene's own word on who is here and where: its header, read from the same reply.
            let present = []; let scene = '';
            try { const now = sceneNames(); present = people.filter(n => now.has(n.toLowerCase())); const sc = getScene(); scene = sc?.location?.name || sc?.place || ''; } catch { /* no scene yet */ }
            const user = explorePlacesPrompt({
                places: placesCalled(set).map(p => ({ name: p.name, aliases: p.aliases })),
                people, present, scene,
                previous: lastPlaces(chat, messageId),
                recent, latest, speaker: message.name,
            });
            const own = Boolean(getSettings().exploreProfileId);
            const reply = await requestOnConnection(own ? 'exploreProfileId' : 'internalStatesProfileId', substituteParams(EXPLORE_PLACES_SYSTEM), user, 800);
            if (!isCurrent() || message.mes !== latest) return;
            const text = locationLines(reply);
            if (!text) throw new Error(`The reply had no locations (it began: "${String(reply ?? '').trim().slice(0, 80).replace(/\s+/g, ' ')}").`);
            store(message, { text, at: Date.now() });
            void eventSource.emit(PLACES_READ_EVENT, messageId);
            return text;
        }, isCurrent);
    } catch (err) {
        console.warn('[Worldkit] Explore could not read where people are', err);
        if (isCurrent() && !isNoApi(err)) try { toastr.warning(`Explore could not read where people are: ${err?.message || err}`, 'Worldkit'); } catch { /* no toastr */ }
    } finally {
        inFlight.delete(key); readingPlaces.delete(key);
    }
}
