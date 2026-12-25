import { normalizeEvent } from './calendar-core.js';

/**
 * Ready lists for the calendar (fork): birthdays and holidays of a few worlds. Shown with tick boxes; nothing is added
 * without you. Dates were read at fan wikis and guides in December 2026 and compared: a "?" marks a date that only one of them
 * had, or that two gave differently, and it starts unticked. Japan's holidays are from the National Astronomical
 * Observatory of Japan's page on them.
 *
 * A birthday is "Name, other names a card may have: month/day".
 */
const people = (text) => text.trim().split('\n').map((line) => {
    const m = /^\s*(.+?):\s*(\d+)\/(\d+)(\?)?\s*$/.exec(line);
    const names = m[1].split(',').map(s => s.trim());
    return { name: names[0], names, month: Number(m[2]), day: Number(m[3]), sure: !m[4] };
});
/** [name, month, day or rule, what, { kind, days, sure }] */
const day = (name, month, at, what = '', more = {}) => ({ name, month, ...(typeof at === 'number' ? { day: at } : { day: 1, rule: at }), what, kind: 'holiday', ...more });

export const LIST_NOTE = 'Dates marked "not certain" were found at one source only, or two sources disagreed.';

export const CALENDAR_LISTS = [
    {
        id: 'fire-emblem', name: 'Fire Emblem: Three Houses', world: 'Fire Emblem',
        about: 'The moons of Fodlan as month names, the students\' and staff\'s birthdays, and the days the monastery keeps.',
        months: ['Guardian Moon', 'Pegasus Moon', 'Lone Moon', 'Great Tree Moon', 'Harpstring Moon', 'Garland Moon', 'Blue Sea Moon', 'Verdant Rain Moon', 'Horsebow Moon', 'Wyvern Moon', 'Red Wolf Moon', 'Ethereal Moon'],
        days: [
            day('Saint Seiros Day', 1, 11, 'A day in honor of Saint Seiros.', { sure: false }),
            day('Saint Macuil Day', 5, 21, 'A day in honor of Saint Macuil.', { sure: false }),
            day('Saint Cethleann Day', 7, 12, 'A day in honor of Saint Cethleann.'),
            day('The Goddess\'s Rite of Rebirth', 7, 26, 'The great rite at Garreg Mach, when pilgrims fill the monastery.', { kind: 'festival' }),
            day('Founding of the Alliance', 9, 28, 'The Leicester Alliance celebrates its founding.', { sure: false }),
            day('Harvest Festival', 10, 5, '', { kind: 'festival', sure: false }),
            day('Founding of the Kingdom', 11, 23, 'The Holy Kingdom of Faerghus celebrates its founding.', { sure: false }),
            day('Millennium Festival', 12, 25, '', { kind: 'festival', sure: false }),
            day('Saint Cichol Day', 12, 27, 'A day in honor of Saint Cichol.', { sure: false }),
        ],
        birthdays: people(`
            Ingrid: 1/4
            Rhea: 1/11
            Hapi: 1/15
            Gilbert: 1/26
            Hilda: 2/3
            Hanneman: 2/8
            Felix: 2/20
            Lysithea: 2/28
            Jeritza: 3/4?
            Ignatz: 3/14
            Constance: 3/20
            Shamir: 3/27
            Hubert: 4/17
            Ferdinand: 4/30
            Annette: 5/9
            Raphael: 5/18
            Mercedes: 5/27
            Sylvain: 6/5
            Anna: 6/9?
            Lorenz: 6/13
            Edelgard: 6/22
            Caspar: 7/1
            Balthus: 7/9
            Flayn: 7/12
            Claude: 7/24
            Manuela: 8/3
            Yuri: 8/12
            Leonie: 8/21
            Dedue: 8/31
            Petra: 9/7
            Catherine: 9/15
            Dorothea: 9/29
            Ashe: 10/17
            Cyril: 10/25
            Linhardt: 11/7
            Marianne: 11/23
            Alois: 12/1
            Bernadetta: 12/12
            Dimitri: 12/20
            Seteth: 12/27`),
    },
    {
        id: 'bleach', name: 'Bleach, with Japan\'s holidays', world: 'Bleach',
        about: 'Japan\'s national holidays as they are now, and birthdays. A holiday that falls on a Sunday also gives the Monday off; that extra day is not in the list.',
        days: [
            day('New Year\'s Day', 1, 1, 'The first shrine visit of the year, and family meals.', { days: 3 }),
            day('Coming of Age Day', 1, { nth: 2, weekday: 1 }, 'New adults dress up and celebrate.'),
            day('National Foundation Day', 2, 11), day('Emperor\'s Birthday', 2, 23), day('Vernal Equinox Day', 3, { equinox: 'spring' }, 'Families visit graves.'),
            day('Showa Day', 4, 29), day('Constitution Day', 5, 3), day('Greenery Day', 5, 4), day('Children\'s Day', 5, 5, 'Carp streamers fly over the houses.'),
            day('Marine Day', 7, { nth: 3, weekday: 1 }), day('Mountain Day', 8, 11), day('Respect for the Aged Day', 9, { nth: 3, weekday: 1 }),
            day('Autumnal Equinox Day', 9, { equinox: 'autumn' }, 'Families visit graves.'), day('Sports Day', 10, { nth: 2, weekday: 1 }), day('Culture Day', 11, 3), day('Labor Thanksgiving Day', 11, 23),
        ],
        birthdays: people(`
            Yoruichi Shihoin: 1/1
            Rukia Kuchiki: 1/14
            Coyote Starrk, Starrk: 1/19
            Genryusai Yamamoto, Yamamoto: 1/21?
            Loly Aivirrne: 1/27?
            Byakuya Kuchiki: 1/31
            Lisa Yadomaru: 2/3?
            Shukuro Tsukishima, Tsukishima: 2/4?
            Baraggan Louisenbairn: 2/9?
            Soi Fon, Sui-Feng: 2/11
            Yachiru Kusajishi: 2/12
            Cyan Sung-Sun, Sung-Sun: 2/17?
            Ryuken Ishida: 3/14?
            Don Kanonji: 3/23?
            Izuru Kira: 3/27
            Rojuro Otoribashi, Rose: 3/27?
            Mayuri Kurotsuchi: 3/30
            Nemu Kurotsuchi: 3/30?
            Keigo Asano: 4/1
            Mashiro Kuna: 4/1
            Hanataro Yamada: 4/1?
            Yammy Llargo: 4/3?
            Jinta Hanakari: 4/4?
            Yasutora Sado, Chad: 4/7
            Chizuru Honsho: 4/13?
            Riruka Dokugamine: 4/14?
            Retsu Unohana, Unohana: 4/21
            Aaroniero Arruruerie: 4/23?
            Marechiyo Omaeda, Omaeda: 5/5?
            Karin Kurosaki: 5/6?
            Yuzu Kurosaki: 5/6?
            Ggio Vega: 5/7?
            Shinji Hirako: 5/10
            Tessai Tsukabishi: 5/12?
            Tesla Lindocruz: 5/13?
            Emilou Apacci: 5/17?
            Mizuiro Kojima: 5/23?
            Sosuke Aizen, Aizen: 5/29
            Momo Hinamori: 6/3?
            Luppi Antenor: 6/5
            Szayelaporro Granz: 6/22?
            Findorr Calius: 6/27?
            Nanao Ise: 7/7?
            Shunsui Kyoraku, Kyoraku: 7/11
            Bazz-B: 7/14?
            Ichigo Kurosaki: 7/15
            Tatsuki Arisawa: 7/17?
            Tetsuzaemon Iba, Iba: 7/18?
            Tier Harribel, Harribel, Tia Harribel: 7/25?
            Grimmjow Jaegerjaquez: 7/31
            Hiyori Sarugaki: 8/1?
            Isane Kotetsu: 8/2
            Bambietta Basterbine: 8/6?
            Shuhei Hisagi: 8/14
            Sajin Komamura: 8/23
            Renji Abarai: 8/31
            Orihime Inoue: 9/3
            Ururu Tsumugiya: 9/9?
            Gin Ichimaru: 9/10
            Yumichika Ayasegawa: 9/19
            Kiyone Kotetsu: 9/22?
            Rangiku Matsumoto: 9/29
            Uryu Ishida: 11/6
            Ikkaku Madarame: 11/9
            Nnoitra Gilga: 11/11?
            Kaname Tosen, Tosen: 11/13?
            Kugo Ginjo, Ginjo: 11/15?
            Kenpachi Zaraki: 11/19
            Ulquiorra Cifer: 12/1
            Isshin Kurosaki: 12/10?
            Toshiro Hitsugaya: 12/20
            Jushiro Ukitake: 12/21
            Giselle Gewelle: 12/24?
            As Nodt: 12/29?
            Kon: 12/30?
            Kisuke Urahara: 12/31`),
    },
    {
        id: 'black-clover', name: 'Black Clover', world: 'Black Clover',
        about: 'Birthdays. The festivals of the Clover Kingdom have no date in the sources read, so none are listed: add yours by tapping a day.',
        days: [],
        birthdays: people(`
            Alecdora Sandler: 1/3?
            Mars: 1/8?
            Gordon Agrippa: 1/13
            Finral Roulacase: 2/6
            Grey: 2/20
            Henry Legolant: 2/26?
            Solid Silva: 2/26?
            Rill Boismortier: 3/16?
            Magna Swing: 4/7?
            Klaus Lunettes: 4/19?
            Sekke Bronzazza: 4/22?
            Nacht Faust: 4/30?
            Sol Marron: 5/13?
            Vanessa Enoteca: 5/16
            Jack the Ripper: 6/1?
            Charmy Pappitson: 6/3
            Secre Swallowtail: 6/18?
            Gauche Adlai: 6/27
            Mereoleona Vermillion: 7/26?
            Fuegoleon Vermillion: 8/5?
            Leopold Vermillion: 8/13?
            Mimosa Vermillion: 8/26?
            Yami Sukehiro: 9/17
            Charlotte Roselei: 9/18?
            Asta: 10/4
            Yuno: 10/4
            Luck Voltia: 10/11
            Julius Novachrono: 10/15?
            Noelle Silva: 11/15
            Zora Ideale: 12/19
            William Vangeance: 12/24
            Nozel Silva: 12/30?`),
    },
    {
        id: 'attack-on-titan', name: 'Attack on Titan', world: 'Attack on Titan',
        about: 'Birthdays. The story gives its great days by year only, so no day of remembrance is listed: add yours by tapping a day.',
        days: [],
        birthdays: people(`
            Oluo Bozado: 1/6
            Historia Reiss, Krista Lenz, Christa: 1/15
            Hannes: 1/18
            Yelena: 1/21?
            Grisha Yeager, Grisha Jaeger: 1/26
            Carla Yeager, Carla Jaeger: 1/29
            Eld Jinn: 1/30
            Frieda Reiss: 2/2
            Kenny Ackerman: 2/4?
            Mikasa Ackerman: 2/10
            Falco Grice: 2/10?
            Ymir: 2/17
            Marlowe Freudenberg: 2/28
            Annie Leonhart: 3/22
            Kiyomi Azumabito: 3/22?
            Mina Carolina: 3/24
            Eren Yeager, Eren Jaeger: 3/30
            Eren Kruger: 4/5?
            Jean Kirstein, Jean Kirschtein: 4/7
            Gabi Braun: 4/14
            Darius Zackly: 4/15
            Moblit Berner: 4/24
            Nifa: 4/28?
            Connie Springer: 5/2
            Hitch Dreyse: 5/10
            Marco Bott, Marco Bodt: 6/16
            Nanaba: 6/30
            Sasha Blouse, Sasha Braus: 7/26
            Niccolo: 7/23?
            Gunther Schultz: 7/30
            Reiner Braun: 8/1
            Zeke Yeager, Zeke Jaeger: 8/1
            Onyankopon: 8/2?
            Pieck Finger: 8/5?
            Marcel Galliard: 8/10?
            Colt Grice: 8/12?
            Keith Shadis: 8/18
            Hange Zoe, Zoe Hange: 9/5
            Dot Pixis: 9/13
            Dita Ness: 9/20
            Floch Forster: 10/8?
            Erwin Smith: 10/14
            Mike Zacharias: 11/1
            Nile Dok: 11/1
            Armin Arlert: 11/3
            Porco Galliard: 11/11?
            Petra Ral: 12/6
            Rico Brzenska: 12/7
            Theo Magath: 12/21?
            Levi Ackerman: 12/25
            Bertholdt Hoover: 12/30`),
    },
];

/** A list as events (each with from: "list:name", so it is not added twice) and birthdays. */
export function listEvents(list) {
    return {
        events: list.days.map(d => normalizeEvent({ ...d, id: `ready:${list.id}:${d.name}`, repeat: 'year', from: `${list.id}:${d.name}`.slice(0, 80) })),
        birthdays: list.birthdays,
    };
}

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 -]+/g, '').replace(/\s+/g, ' ').trim();

/**
 * The cards a birthday of a list is meant for: the whole name or one of its other names, as the card's name or an alias;
 * or a card that goes by the first name alone, when only one person of the list has that first name.
 */
export function cardsForBirthday(b, cards, list) {
    const whole = new Set(b.names.map(fold));
    const first = fold(b.name).split(' ')[0];
    const only = list.filter(x => fold(x.name).split(' ')[0] === first).length === 1;
    return cards.filter((c) => {
        const name = fold(c.name);
        const names = [name, ...(Array.isArray(c.aliases) ? c.aliases.filter(a => a && !a.isRegex).map(a => fold(a.pattern)) : [])];
        return names.some(n => whole.has(n)) || (only && name === first);
    });
}
