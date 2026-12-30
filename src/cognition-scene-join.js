import { getContext } from '../../../../st-context.js';
import { requestOnConnection } from './connections.js';
import { hasReadableText, isAppNote } from './message-content.js';
import { cognitionRoster, cognitionSettings, keepSceneSide } from './cognition.js';
import { storyText } from './cognition-extract.js';
import { parseJsonReply, describeBadReply } from './cognition-extract-core.js';
import { buildJoinPrompt } from './cognition-scene-join-core.js';

/**
 * WorldKit Cognition: one person's side of a scene, read by Cognition (the SillyTavern side of cognition-scene-join-core.js). The scene's
 * messages go to Cognition's connection in one request, and what comes back is kept as that person's memories and beliefs.
 */

/**
 * @param {string} id who
 * @param {{ name: string, day: string, from: number, until: number, events: object[] }} scene as layOut gives it
 * @param {{ how?: string, part?: string, from?: string }} [stand] how they were there
 * @returns {Promise<{ memories: string[], beliefs: number }>} throws with a reason in a line when nothing could be read
 */
export async function readSceneFor(id, scene, { how = 'took_part', part = '', from = '' } = {}) {
    const context = getContext();
    const chatId = context?.chatId;
    const chat = context?.chat || [];
    const roster = cognitionRoster();
    const story = [];
    for (let i = scene.from; i <= scene.until && i < chat.length; i++) {
        const m = chat[i];
        if (!m || isAppNote(m) || !hasReadableText(m)) continue;
        story.push(`${m.name}: ${storyText(String(m.mes), i)}`);
    }
    if (!story.length) throw new Error('the scene\'s messages are gone');
    const events = [...scene.events].sort((a, b) => (a.story_order || 0) - (b.story_order || 0));
    const refs = new Map(events.map((e, i) => [`E${i + 1}`, e.id]));
    const place = events.find(e => e.place)?.place || '';
    const { system, user } = buildJoinPrompt({
        name: roster.nameOf(id), how, part, from: from ? roster.nameOf(roster.canon(from)) : '',
        scene: { name: scene.name, day: scene.day, place }, events: events.map((e, i) => ({ ref: `E${i + 1}`, summary: e.summary })), story: story.join('\n\n'),
    });
    const raw = await requestOnConnection('cognitionProfileId', system, user, cognitionSettings().maxTokens);
    // Another chat by now: nothing of this one goes into it.
    if (getContext()?.chatId !== chatId) throw new Error('another chat was opened');
    const answer = parseJsonReply(raw);
    if (!answer) throw new Error(describeBadReply(raw));
    return keepSceneSide(answer, { holder: roster.canon(id), refs, how, place, date: scene.day });
}
