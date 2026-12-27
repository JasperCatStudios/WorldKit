import { getContext } from '../../../../../extensions.js';
import { eventSource } from '../../../../../events.js';
import { saveChatDebounced, substituteParams } from '../../../../../../script.js';
import { getSettings } from '../../src/settings.js';
import { requestOnConnection, isNoApi } from '../../src/connections.js';
import { queueAfterReply, isCurrentReply } from '../../src/after-reply.js';
import { hasReadableText } from '../../src/message-content.js';
import { loadAllMaps, exploreSet, placesCalled } from '../../src/explore-store.js';
import { welcome, placeInWords } from '../../src/explore-core.js';
import { getActiveCharacters, findCharacter } from '../../src/characters.js';
import { partnerList, missionDead, cardOf } from '../activities/activities-runtime.js';
import { sceneNames } from '../shim.js';
import { getScene, sceneSettings } from '../../src/scene-state.js';
import { explorePlacesSystem, explorePlacesPrompt, locationLines, exploreTracksPlaces, PLACES_KEY, PLACES_READ_EVENT, placesOf, placesNote, readingPlaces } from '../../src/npc-locations-core.js';
import { startChoices, startsOf, currentPlaces, startLines, startsNote, withoutEchoes, speaksOf } from '../../src/start-place-core.js';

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
 * Who starts where on these maps (the profile's Starting place tab), by the names Explore knows people by; {} when nobody has one.
 * @param {object} set exploreSet's
 */
export function startsFor(set) {
    const people = partnerList().map(p => ({ name: p.name, card: findCharacter(p.id) || cardOf(p.name) }));
    if (!people.some(p => p.card?.startPlace)) return {};
    return startsOf(people, startChoices({ places: placesCalled(set), locations: set.locations, worldMap: set.worldMap, world: sceneSettings().matchWorld }));
}

/** Those still where they start, but for whoever is in the scene now or walks the map with the player: they are where the story is. */
function stillThere(starting) {
    let now = new Set(); try { now = sceneNames(); } catch { /* no scene yet */ }
    const company = getContext()?.chatMetadata?.worldkit_explore?.with;
    return starting.filter(n => n !== company && !now.has(n.toLowerCase()));
}

/**
 * What the story model is told with the starting places in it: the last known places, then who is still where they start (of the
 * characters of this chat only).
 * @param {number} end the message the reply is written for (not counted)
 */
export async function storyPlaces(end) {
    const context = getContext(); const chatId = context?.chatId;
    const set = exploreSet(await loadAllMaps());
    if (getContext()?.chatId !== chatId) return null;
    const starts = startsFor(set);
    const { text, starting } = currentPlaces(getContext()?.chat || [], end, explorePeople(set), starts);
    const here = new Set(getActiveCharacters().map(c => c.id));
    const ids = new Map(partnerList().map(p => [p.name, p.id]));
    return [placesNote(text), startsNote(stillThere(starting).filter(n => here.has(ids.get(n))), starts)].filter(Boolean).join('\n\n');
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
            const called = placesCalled(set); const starts = startsFor(set);
            const before = currentPlaces(chat, messageId, people, starts);
            const starting = stillThere(before.starting); const startText = startLines(starting, starts);
            const user = explorePlacesPrompt({
                places: called.map(p => ({ name: p.name, aliases: p.aliases })),
                people, present, scene,
                previous: before.text, starting: startText,
                recent, latest, speaker: message.name,
            });
            const own = Boolean(getSettings().exploreProfileId);
            const reply = await requestOnConnection(own ? 'exploreProfileId' : 'internalStatesProfileId', substituteParams(explorePlacesSystem(startText)), user, 800);
            if (!isCurrent() || message.mes !== latest) return;
            const read = locationLines(reply);
            // With starting places an empty list is an answer: nobody has been placed by the story yet.
            if (!read && !(startText && /NPC LOCATIONS/i.test(String(reply ?? '')))) throw new Error(`The reply had no locations (it began: "${String(reply ?? '').trim().slice(0, 80).replace(/\s+/g, ' ')}").`);
            const names = (n) => { const c = findCharacter(partnerList().find(p => p.name === n)?.id) || cardOf(n); return [c?.name || n, ...(c?.aliases || []).filter(a => a?.pattern && !a.isRegex).map(a => a.pattern)]; };
            const text = withoutEchoes(read, { people, starting, starts, findPlace: (words) => placeInWords(called, words), spokenOf: (n) => speaksOf(names(n), `${message.name}\n${latest}\n${recent}`) });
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
