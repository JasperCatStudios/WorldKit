import { getContext } from '../../../../../extensions.js';
import { renderRecipeCreator as render } from '../../src/ui-recipe-creator.js';
import { allRecipes } from '../../src/activity-recipe-creator-core.js';
import { buildRecipeRequest } from '../../src/activity-kitchen-core.js';
import { normalizeRecipe } from '../../src/activity-config-core.js';
import { parseJsonReply, describeBadReply } from '../../src/cognition-extract-core.js';
import { mendJson } from '../../src/mission-make.js';
import { requestOnConnection } from '../../src/connections.js';
import { normalizePrefs } from '../../src/likes-core.js';
import { getSettings } from '../../src/settings.js';
import { activitySettings, saveActivitySettings, creatorItems, inventoryActive, packItems, cardOf } from './activities-runtime.js';

/**
 * The recipe creator inside the Cooking activity (fork): the screen is src/ui-recipe-creator.js and the rules are in
 * src/activity-recipe-creator-core.js; this only connects them to the live settings, the item database and the model.
 */
const read = (text) => parseJsonReply(text) || mendJson(text);

function connectionName() {
    const id = getSettings().activitiesProfileId;
    const profile = id && (getContext()?.extensionSettings?.connectionManager?.profiles || []).find(p => p.id === id);
    return profile?.name ? `the Activities connection (${profile.name})` : 'your main API connection';
}
/** What the guest likes to eat, in a few words. */
function tastesOf(name) {
    try {
        const p = normalizePrefs(cardOf(name)?.prefs);
        const words = [p.favoriteMeal && `favourite meal ${p.favoriteMeal}`, p.likes?.food?.length && `likes ${p.likes.food.join(', ')}`, p.dislikes?.food?.length && `dislikes ${p.dislikes.food.join(', ')}`].filter(Boolean).join('; ');
        return words ? `${name}, ${words}` : '';
    } catch { return ''; }
}

export function renderRecipeCreator({ presetRecipes, partner = '', world = '', onChange }) {
    const settings = activitySettings();
    const ask = async (wish) => {
        const request = buildRecipeRequest({ world, wish, taken: allRecipes(presetRecipes, settings.myRecipes).map(r => r.name), items: inventoryActive() ? packItems().map(i => i.name) : [], likes: partner ? tastesOf(partner) : '' });
        const raw = await requestOnConnection('activitiesProfileId', request.system, request.user, 1500);
        const answer = read(raw);
        if (!answer) throw new Error(describeBadReply(raw));
        return answer;
    };
    return render({ presetRecipes, onChange, doc: document, settings, save: saveActivitySettings, getItems: creatorItems, ask, read, normalizeRecipe, connection: connectionName() });
}
