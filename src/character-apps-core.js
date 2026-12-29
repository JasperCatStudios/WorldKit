/**
 * Which phone apps a character uses (fork): one switch per app on the card, kept in `card.apps`, shown on the
 * Apps tab of the character's page (ui-profile-apps.js). A new app adds one row to PHONE_APPS and reads appOn.
 *
 * Spark, the dating app, is off until switched on, and switching it on is the player's word that the character is an
 * adult, 18 or over, in this story. Cards saved before the Apps tab kept that as `adult: true`, which still counts.
 * Buzz, the social app, is on until switched off, as everybody on the phone was on Buzz before.
 *
 * No imports, so the tests and the screens share it.
 */

export const PHONE_APPS = Object.freeze([
    Object.freeze({ id: 'buzz', label: 'Buzz', icon: 'fa-hashtag', on: true, hint: 'Posts, replies and follows on the phone\'s social app.' }),
    Object.freeze({ id: 'spark', label: 'Spark', icon: 'fa-heart', on: false, adultsOnly: true, forPlayer: true, hint: 'Swipes, matches and dates on the phone\'s dating app. Only for characters who are adults, 18 or over, in this story. No age is shown.' }),
]);

const APP = new Map(PHONE_APPS.map(a => [a.id, a]));

/** Whether the card uses the app: its own switch, else (Spark) the old adult tick, else the app's default. */
export function appOn(card, id) {
    const app = APP.get(id);
    if (!card || !app) return false;
    const set = card.apps && typeof card.apps === 'object' ? card.apps[id] : undefined;
    if (typeof set === 'boolean') return set;
    if (id === 'spark' && card.adult === true) return true;
    return app.on;
}

/** Sets one app's switch on the card. The old adult tick goes with the first Spark switch, so there is one place for it. */
export function setAppOn(card, id, on) {
    if (!card || !APP.has(id)) return;
    const apps = card.apps && typeof card.apps === 'object' ? { ...card.apps } : {};
    apps[id] = Boolean(on);
    card.apps = apps;
    if (id === 'spark') delete card.adult;
}

/** What a character file carries: the switches once any is set, and the adult tick too so an older WorldKit still finds Spark. */
export function appsForFile(card) {
    if (!card || (!(card.apps && typeof card.apps === 'object') && card.adult !== true)) return {};
    const apps = {};
    for (const a of PHONE_APPS) apps[a.id] = appOn(card, a.id);
    return { apps, ...(apps.spark ? { adult: true } : {}) };
}

/** Reads a file's switches onto a card. A file without them leaves the card as it was; an old file's adult tick still counts. */
export function appsFromFile(card, record) {
    if (!card || !record) return;
    if (record.apps && typeof record.apps === 'object') {
        for (const a of PHONE_APPS) if (typeof record.apps[a.id] === 'boolean') setAppOn(card, a.id, record.apps[a.id]);
    } else if (typeof record.adult === 'boolean') setAppOn(card, 'spark', record.adult);
}
