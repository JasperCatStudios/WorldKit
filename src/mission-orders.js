import { timeWords } from './activity-record.js';

/**
 * Missions and the story (fork): who may give one, how long one takes, and the line that asks the story to hand one out.
 * Pure: no DOM, no SillyTavern imports.
 */

/**
 * Who has the authority to send people out, by world: [name, what they are, the group they speak for]. The first that is there
 * and speaks for the player's own group is suggested, then the first without a group. Anybody else can be picked instead.
 */
const AUTHORITY = Object.freeze({
    fe: [['Edelgard', 'emperor', /adrestia/i], ['Dimitri', 'king', /faerghus/i], ['Claude', 'leader of the Alliance', /leicester/i], ['Rhea', 'archbishop'], ['Seteth', "the archbishop's right hand"], ['Jeralt', 'captain of the knights'], ['Byleth', 'professor'], ['Manuela', 'professor'], ['Hanneman', 'professor'], ['Gilbert', 'knight of Seiros']],
    bc: [['Yami', 'captain of the Black Bulls', /black bull/i], ['William', 'captain of the Golden Dawn', /golden dawn/i], ['Fuegoleon', 'captain of the Crimson Lion Kings', /crimson lion/i], ['Mereoleona', 'captain of the Crimson Lion Kings', /crimson lion/i], ['Nozel', 'captain of the Silver Eagles', /silver eagle/i], ['Charlotte', 'captain of the Blue Rose Knights', /blue rose/i], ['Jack', 'captain of the Green Mantis', /green (praying )?mantis/i], ['Dorothy', 'captain of the Coral Peacocks', /coral peacock/i], ['Rill', 'captain of the Azure Deer', /a[zq]u(re|a) deer/i], ['Kaiser', 'captain of the Purple Orcas', /purple orca/i], ['Lolopechka', 'princess of the Heart Kingdom', /heart kingdom/i], ['Julius', 'Wizard King'], ['Marx', 'adviser to the Wizard King']],
    bleach: [['Aizen', 'lord of Las Noches', /arrancar|espada|fracci|hollow/i], ['Yhwach', 'emperor of the Quincies', /quincy|wandenreich/i], ['Shinji', 'leader of the Vizards', /vizard/i], ['Ginjo', 'leader of Xcution', /xcution/i], ['Kisuke', 'shopkeeper', /karakura|human/i], ['Yamamoto', 'head captain'], ['Kyoraku', 'captain'], ['Kisuke', 'shopkeeper']],
    aot: [['Magath', 'commander of the Warriors', /marley|warrior/i], ['Pixis', 'commander of the Garrison', /garrison/i], ['Kenny', 'captain of the interior squad', /kenny|interior/i], ['Erwin', 'commander of the Survey Corps'], ['Hange', 'section commander'], ['Levi', 'captain'], ['Shadis', 'instructor']],
});

const named = (person, name) => [person.name, ...(person.aliases || [])].some(n => new RegExp(`(^|[^\\p{L}])${name}([^\\p{L}]|$)`, 'iu').test(String(n || '')));

/**
 * Who could give a mission, best first: { id, name, title }.
 * @param {string} typeId the world's rules (fe, bc, bleach, aot); in any other world nobody stands out
 * @param {{ id, name, aliases?: string[] }[]} people everybody who is there
 * @param {string} group the player's own group
 */
export function giversFor(typeId, people, group = '') {
    const list = Object.hasOwn(AUTHORITY, typeId) ? AUTHORITY[typeId] : [];
    const own = list.filter(([, , of]) => of && of.test(group));
    const out = [];
    for (const [name, title] of [...own, ...list.filter(([, , of]) => !of), ...list]) {
        const p = people.find(x => named(x, name));
        if (p && !out.some(x => x.id === p.id)) out.push({ id: String(p.id), name: String(p.name), title });
    }
    return out;
}

/* ------------------------------------------------------------------ time */

const HOUR = 60;
const DAY = 24 * HOUR;
/** What can be chosen in place of "as long as it takes", in story minutes. 0 says nothing about time. */
export const TIME_CHOICES = Object.freeze([0, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY, 7 * DAY]);
const ROUND = [30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, DAY, 1.5 * DAY, 2 * DAY, 3 * DAY, 4 * DAY, 5 * DAY, 7 * DAY, 10 * DAY, 14 * DAY, 21 * DAY, 30 * DAY];
/** How long a mission takes when it does not say (`hours`), at Normal, there and back. */
export const MISSION_HOURS = 12;

/**
 * The story minutes a mission takes. A harder one is longer, a drawn one a third of a climb, and whoever turns back is home sooner.
 * @param {number | 'auto'} choice what the player chose
 */
export function missionMinutes(mission, { difficulty = 'normal', drawn = false, over = 'won', choice = 'auto' } = {}) {
    if (TIME_CHOICES.includes(choice)) return choice;
    const long = (Number(mission?.hours) || MISSION_HOURS) * HOUR * ({ easy: 0.5, hard: 2 }[difficulty] || 1) * (drawn ? 1 / 3 : 1) * (over === 'left' ? 0.6 : 1);
    return ROUND.reduce((a, b) => (Math.abs(b - long) < Math.abs(a - long) ? b : a));
}
export const readTimeChoice = (v) => (v !== null && v !== '' && v !== 'auto' && TIME_CHOICES.includes(Number(v)) ? Number(v) : 'auto');

/* ------------------------------------------------------------------ orders */

/**
 * What the story is asked: somebody with the authority hands out this mission, in the next reply. One line, because that is how
 * result-injection.js knows it from the report of something that was played.
 */
export function ordersText({ user, giver = null, what = 'mission', name, blurb = '', foes = '', hard = '', squad = [], minutes = 0 }) {
    const who = giver?.name || '';
    const roles = squad.filter(p => p.role).map(p => `${p.name} ${{ commander: 'is in command', vanguard: 'goes in front', healer: 'comes as the healer' }[p.role]}`);
    const mates = squad.filter(p => p.id !== 'player').map(p => p.name);
    return [
        `[Mission orders] In this reply ${user} is given ${/^[aeiou]/i.test(what) ? 'an' : 'a'} ${what.toLowerCase()} by ${who ? `${who}${giver.title ? ` (${giver.title})` : ''}, who has the authority to give it` : 'whoever in this world and place has the authority to give one'}: in person, by messenger or by letter, whatever fits where everybody is now.`,
        `The ${what.toLowerCase()} is "${name}". ${blurb}`, foes ? `Expected there: ${foes}.` : '', hard ? `It is said to be ${hard}.` : '',
        mates.length ? `Sent with ${user}: ${mates.join(', ')}.${roles.length ? ` ${roles.join('; ')}.` : ''}` : `${user} is to go alone.`,
        minutes > 0 ? `They are expected back in about ${timeWords(minutes)}.` : '',
        `Have the orders given in ${who ? `${who}'s` : 'their'} own voice, with the reason they matter, as a scene. Stop once they are given: nobody sets out yet, and nothing of the mission itself is told. ${user} plays it outside this chat, and how it went is told to you afterwards.`,
    ].filter(Boolean).join(' ').replace(/\s+/g, ' ');
}
