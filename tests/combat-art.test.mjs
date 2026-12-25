import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/combat-art-core.js';

const files = [
    'Seraphina.attack.webp',
    'Seraphina.attack.2.webp',
    'Seraphina.hurt.png',
    'Seraphina.Bolganone.gif',
    'Ichigo Kurosaki.crit.webp',
    'Dr. Mori.evade.webp',
    'any.Kidō Bolt.webp',
    'Brigand.attack.webp',
    'notes.txt',
    'portrait.webp',
];
const { index, files: found, ignored } = A.buildArtIndex(files);

const fighters = {
    player: { id: 'player', name: 'Seraphina', side: 'player', abilities: [{ label: 'Astra', kind: 'passive', trigger: 'attack' }] },
    ichigo: { id: 'ichigo', name: 'Ichigo Kurosaki', side: 'foe', abilities: [{ label: 'Pavise', kind: 'passive', trigger: 'defend' }] },
    b2: { id: 'b2', name: 'Brigand 2', side: 'foe', abilities: [] },
};

test('reads WHO.WHAT[.N].ext names and ignores the rest', () => {
    assert.deepEqual(A.parseArtFileName('Seraphina.attack.2.webp'), { who: 'seraphina', what: 'attack', whoName: 'Seraphina', whatName: 'attack', variant: 2, ext: 'webp' });
    assert.equal(A.parseArtFileName('Dr. Mori.evade.webp').who, 'dr_mori');
    assert.equal(A.parseArtFileName('any.Kidō Bolt.webp').what, 'kido_bolt');
    assert.equal(A.parseArtFileName('portrait.webp'), null);
    assert.equal(A.parseArtFileName('Seraphina.attack.mp3'), null);
    assert.deepEqual(ignored, ['notes.txt', 'portrait.webp']);
    assert.equal(found.length, 8);
    assert.deepEqual(index.get('seraphina|attack'), ['/user/images/worldkit-combat-art/Seraphina.attack.webp', '/user/images/worldkit-combat-art/Seraphina.attack.2.webp']);
});

test('slugs match the ability ids of a world type', () => {
    assert.equal(A.artSlug('Kidō Bolt'), 'kido_bolt');
    assert.equal(A.artSlug('Killing Edge'), 'killing_edge');
    assert.equal(A.artSlug('  Getsuga-Tenshō '), 'getsuga_tensho');
});

test('a strike makes an attack moment, then the target\'s hurt', () => {
    const cues = A.cuesForTurn({ events: [{ actor: 'player', target: 'ichigo', action: 'ability:bolganone', label: 'Bolganone', prof: 'anima', band: 'hit', damage: 9, taken: 9, passives: [] }] }, fighters);
    assert.deepEqual(cues.map(c => [c.kind, c.actor]), [['attack', 'player'], ['hurt', 'ichigo']]);
    assert.deepEqual(cues[0].keys, ['bolganone', 'anima']);
});

test('a crit, a dodge, a brace, a guard and a fired passive each get their moment', () => {
    const crit = A.cuesForTurn({ events: [{ actor: 'player', target: 'ichigo', action: 'weapon', label: 'Killing Edge', band: 'crit', damage: 20, taken: 20, passives: ['Astra'] }] }, fighters);
    assert.equal(crit[0].kind, 'crit');
    assert.deepEqual(crit[0].keys, ['astra', 'killing_edge']);
    const dodge = A.cuesForTurn({ events: [{ actor: 'ichigo', target: 'player', action: 'slash', label: 'Slash', band: 'hit', damage: 0, taken: 0, evaded: true, passives: ['evaded'] }] }, fighters);
    assert.deepEqual(dodge.map(c => c.kind), ['attack', 'evade']);
    const shield = A.cuesForTurn({ events: [{ actor: 'player', target: 'ichigo', action: 'weapon', label: 'Iron Sword', band: 'hit', damage: 4, taken: 4, blocked: 50, passives: ['Pavise'] }] }, fighters);
    assert.deepEqual(shield.map(c => c.kind), ['attack', 'defend', 'hurt']);
    assert.deepEqual(shield[1].keys, ['pavise']);
    assert.equal(shield[1].label, 'Pavise');
    const guarded = A.cuesForTurn({ events: [{ actor: 'ichigo', target: 'b2', guarded: 'player', action: 'slash', label: 'Slash', band: 'hit', damage: 3, taken: 3, passives: [] }] }, fighters);
    assert.deepEqual(guarded.map(c => [c.kind, c.actor]), [['attack', 'ichigo'], ['protect', 'b2'], ['hurt', 'b2']]);
    const guard = A.cuesForTurn({ events: [{ actor: 'player', target: 'b2', action: 'guard', guard: true, label: 'Guard' }] }, fighters);
    assert.deepEqual(guard.map(c => c.kind), ['protect']);
});

test('self actions: brace and dodge are defend and evade; a heal alone has none; a healing ability only its own picture', () => {
    const brace = A.cuesForTurn({ events: [{ actor: 'player', target: 'player', action: 'defend', label: 'Defend', ability: true, braced: 0.4 }] }, fighters);
    assert.deepEqual(brace.map(c => [c.kind, c.keys.length]), [['defend', 0]]);
    const dodge = A.cuesForTurn({ events: [{ actor: 'player', target: 'player', action: 'evade', label: 'Evade', ability: true, evading: 0.3 }] }, fighters);
    assert.equal(dodge[0].kind, 'evade');
    assert.deepEqual(A.cuesForTurn({ events: [{ actor: 'player', target: 'player', action: 'heal', label: 'Heal', ability: true, healed: 5 }] }, fighters), []);
    const renewal = A.cuesForTurn({ events: [{ actor: 'player', target: 'player', action: 'ability:renewal', label: 'Renewal', ability: true, healed: 5, braced: 0 }] }, fighters);
    assert.equal(renewal[0].keysOnly, true);
    assert.equal(A.resolveCue(A.buildArtIndex(['Seraphina.defend.webp']).index, renewal[0], ['Seraphina']), null);
    assert.ok(A.resolveCue(A.buildArtIndex(['Seraphina.renewal.webp']).index, renewal[0], ['Seraphina']));
});

test('skips, flights, tools and turn-start heals have no moment, and a turn is capped', () => {
    assert.deepEqual(A.cuesForTurn({ events: [{ skip: true }, { flee: true, actor: 'player' }, { tool: true, actor: 'player', target: 'ichigo' }, { passive: true, actor: 'player', target: 'player' }] }, fighters), []);
    const many = Array.from({ length: 10 }, () => ({ actor: 'player', target: 'ichigo', action: 'weapon', label: 'Sword', band: 'hit', damage: 1, taken: 1 }));
    assert.equal(A.cuesForTurn({ events: many }, fighters).length, A.MAX_CUES);
});

test('picture order: own ability, own moment (crit falls back to attack), anyone\'s ability, anyone\'s moment', () => {
    const one = () => 0;
    const bolg = { kind: 'attack', keys: ['bolganone'] };
    assert.match(A.resolveCue(index, bolg, ['Seraphina'], one).url, /Seraphina\.Bolganone\.gif$/);
    assert.match(A.resolveCue(index, { kind: 'attack', keys: ['iron_sword'] }, ['Seraphina'], one).url, /Seraphina\.attack\.webp$/);
    assert.match(A.resolveCue(index, { kind: 'attack', keys: ['iron_sword'] }, ['Seraphina'], () => 0.99).url, /Seraphina\.attack\.2\.webp$/);
    assert.match(A.resolveCue(index, { kind: 'crit', keys: [] }, ['Seraphina'], one).url, /Seraphina\.attack\.webp$/);
    assert.match(A.resolveCue(index, { kind: 'crit', keys: [] }, ['Ichigo Kurosaki'], one).url, /crit/);
    assert.match(A.resolveCue(index, { kind: 'attack', keys: ['kido_bolt'] }, ['Ichigo Kurosaki'], one).url, /any\.Kid/);
    // A generic enemy is found by its class name.
    assert.match(A.resolveCue(index, { kind: 'attack', keys: [] }, ['Brigand 2', 'Brigand'], one).url, /Brigand\.attack/);
});

test('no picture means nothing at all', () => {
    assert.equal(A.resolveCue(index, { kind: 'hurt', keys: [] }, ['Ichigo Kurosaki']), null);
    assert.equal(A.resolveCue(index, { kind: 'protect', keys: ['guard'] }, ['Seraphina']), null);
    assert.equal(A.resolveCue(new Map(), { kind: 'attack', keys: ['fire'] }, ['Seraphina']), null);
    assert.equal(A.soundForCue({ kind: 'attack' }, null, {}), '');
});

test('sound order: your pick, the ability for anyone, the moment, a fitting sound, the default', () => {
    const has = () => true;
    const match = { who: 'seraphina', what: 'bolganone' };
    const cue = { kind: 'attack', keys: ['bolganone', 'anima'] };
    assert.equal(A.soundForCue(cue, match, {}, has), 'fire_magic');
    assert.equal(A.soundForCue(cue, match, { picks: { 'Seraphina|Bolganone': 'dragon_roar' } }, has), 'dragon_roar');
    assert.equal(A.soundForCue(cue, match, { picks: { 'any|bolganone': 'war_horn' } }, has), 'war_horn');
    // A fitting sound beats the pick for every attack; a plain attack takes that pick.
    assert.equal(A.soundForCue(cue, match, { kindSounds: { attack: 'sword_clash' } }, has), 'fire_magic');
    assert.equal(A.soundForCue({ kind: 'attack', keys: ['slam'] }, { who: 'seraphina', what: 'attack' }, { kindSounds: { attack: 'sword_clash' } }, has), 'sword_clash');
    assert.equal(A.soundForCue({ kind: 'hurt', keys: [] }, { who: 'seraphina', what: 'hurt' }, { kindSounds: { hurt: 'none' } }, has), '');
    assert.equal(A.soundForCue(cue, match, { picks: { 'seraphina|bolganone': 'none' } }, has), '');
    assert.equal(A.soundForCue({ kind: 'attack', keys: ['iron_sword', 'sword'] }, { who: 'seraphina', what: 'attack' }, {}, has), 'sword_swing');
    assert.equal(A.soundForCue({ kind: 'hurt', keys: [] }, { who: 'seraphina', what: 'hurt' }, {}, has), 'punch_hit');
    assert.equal(A.soundForCue({ kind: 'crit', keys: [] }, { who: 'seraphina', what: 'attack' }, {}, has), 'critical_hit');
    // A sound the maps lack is passed over; sound off is silence.
    assert.equal(A.soundForCue(cue, match, { picks: { 'seraphina|bolganone': 'not_a_sound' } }, (n) => n !== 'not_a_sound'), 'fire_magic');
    assert.equal(A.soundForCue(cue, match, { sound: false }, has), '');
    assert.equal(A.soundForCue({ kind: 'evade', keys: [] }, { who: 'seraphina', what: 'evade' }, {}, () => false), '');
});

test('settings are repaired', () => {
    const s = A.normalizeArtSettings({ enabled: false, speed: 'warp', kindSounds: { attack: 'Sword Clash', hurt: '<b>' }, picks: { 'Seraphina|Bolganone': 'fire_magic', 'bad': 'x', 'a|b|c': 'y' } });
    assert.equal(s.enabled, false);
    assert.equal(s.sound, true);
    assert.equal(s.speed, 'normal');
    assert.deepEqual(s.kindSounds, { attack: 'sword_clash' });
    assert.deepEqual(s.picks, { 'seraphina|bolganone': 'fire_magic' });
    assert.equal(A.cueMs('crit', 'fast'), Math.round(A.KIND_MS.crit * 0.6));
});

test('file names for saving and the next variant', () => {
    assert.equal(A.artFileStem('Seraphina', 'Attack'), 'Seraphina.attack');
    assert.equal(A.artFileStem('Ichigo/Kurosaki', 'Getsuga Tenshō', 2), 'Ichigo Kurosaki.getsuga_tensho.2');
    assert.equal(A.artFileStem('', 'hurt'), 'any.hurt');
    assert.equal(A.nextVariant(index, 'Seraphina', 'attack'), 3);
    assert.equal(A.nextVariant(index, 'Seraphina', 'crit'), 1);
    // What is saved is read back as the same who and what.
    const p = A.parseArtFileName(`${A.artFileStem('Ichigo Kurosaki', 'Getsuga Tenshō', 2)}.webp`);
    assert.deepEqual([p.who, p.what, p.variant], ['ichigo_kurosaki', 'getsuga_tensho', 2]);
});

test('the summary groups by person, anyone last, moments first', () => {
    const sum = A.indexSummary(index);
    assert.equal(sum[sum.length - 1].who, 'any');
    assert.deepEqual(sum.find(x => x.who === 'seraphina').whats, ['attack', 'hurt', 'bolganone']);
});

test('a slot lists its pictures, variants in order', () => {
    assert.deepEqual(A.slotFiles(found, 'Seraphina', 'Attack').map(f => f.file), ['Seraphina.attack.webp', 'Seraphina.attack.2.webp']);
    assert.deepEqual(A.slotFiles(found, 'Seraphina', 'crit'), []);
});

test('a batch of files is planned before anything is saved', () => {
    const plan = A.planUploads(['attack.png', 'crit.webp', 'hurt 2.png', 'Bolganone.gif', 'Ichigo Kurosaki.evade.png', 'atack.png', 'notes.txt', 'crit.png'],
        'Seraphina', found, ['Bolganone', 'Killing Edge']);
    assert.deepEqual(plan.map(p => [p.whoName, p.what, p.status]), [
        ['Seraphina', 'attack', 'taken'],
        ['Seraphina', 'crit', 'new'],
        ['Seraphina', 'hurt', 'taken'],
        ['Seraphina', 'bolganone', 'taken'],
        ['Ichigo Kurosaki', 'evade', 'new'],
        ['Seraphina', 'atack', 'skip'],
        ['', '', 'skip'],
        ['Seraphina', 'crit', 'taken'],   // the second crit in one batch
    ]);
    assert.match(plan[5].reason, /not a moment/);
    // A file named after an ability with a dot in it is still the ability, not WHO.WHAT.
    assert.equal(A.planUploads(['Dr. Mori.attack.png'], 'any', [], [])[0].whoName, 'Dr. Mori');
});

/* What SillyTavern does with an upload, copied from its code: the browser's saveBase64AsFile turns every dot of the name
   into an underscore; the server takes the last extension off the name and puts the format on. */
const stClientName = (name) => String(name).replace(/\./g, '_');
const stServerName = (filename, format) => `${String(filename).replace(/\.[^.]+$/, '')}.${format}`;
const stUploadPath = (filename, format) => `user/images/${A.ART_FOLDER}/${stServerName(filename, format)}`;

test('the name an upload is saved under is the one the tile looks for', () => {
    for (const [who, what, variant] of [['Seraphina', 'attack', 1], ['Ichigo Kurosaki', 'Getsuga Tenshō', 2], ['Dr. Mori', 'crit', 1], ['any', 'hurt', 3]]) {
        const body = A.uploadRequest(who, what, variant, 'png');
        assert.equal(body.ch_name, A.ART_FOLDER);
        const saved = A.savedFileName(stUploadPath(body.filename, body.format));
        const tile = A.buildArtIndex([saved]).files[0];
        assert.ok(tile, `${saved} should be read`);
        assert.deepEqual([tile.who, tile.what, tile.variant], [A.artSlug(who), A.artSlug(what), variant]);
        // The address the tile and the fight load is the path the upload answered with.
        assert.equal(decodeURIComponent(tile.url), `/${stUploadPath(body.filename, body.format)}`);
    }
    assert.equal(A.savedFileName('user\\images\\worldkit-combat-art\\Seraphina.attack.png'), 'Seraphina.attack.png');
});

test('pictures saved through SillyTavern\'s own save (dots made underscores) are still found', () => {
    const known = ['Bolganone', 'Getsuga Tenshō'];
    const names = [
        stServerName(stClientName('Seraphina.attack'), 'png'),
        stServerName(stClientName('Seraphina.attack.2'), 'png'),
        stServerName(stClientName('Ichigo Kurosaki.getsuga_tensho'), 'webp'),
        stServerName(stClientName('Dr. Mori.crit'), 'png'),
        stServerName(stClientName('any.hurt'), 'png'),
    ];
    assert.deepEqual(names, ['Seraphina_attack.png', 'Seraphina_attack_2.png', 'Ichigo Kurosaki_getsuga_tensho.webp', 'Dr_ Mori_crit.png', 'any_hurt.png']);
    const { files: read, ignored: left } = A.buildArtIndex(names, A.ART_BASE, known);
    assert.deepEqual(left, []);
    assert.deepEqual(read.map(f => [f.who, f.what, f.variant, f.whoName]), [
        ['seraphina', 'attack', 1, 'Seraphina'], ['seraphina', 'attack', 2, 'Seraphina'], ['ichigo_kurosaki', 'getsuga_tensho', 1, 'Ichigo Kurosaki'],
        ['dr_mori', 'crit', 1, 'Dr. Mori'], ['any', 'hurt', 1, 'any'],
    ]);
    // Without the known names only the moments are read; a plain name with no moment stays unused.
    assert.equal(A.buildArtIndex(['Ichigo Kurosaki_getsuga_tensho.webp'], A.ART_BASE, []).files.length, 0);
    assert.equal(A.buildArtIndex(['portrait_final.png'], A.ART_BASE, known).files.length, 0);
    // A doubled extension counts once.
    assert.equal(A.parseArtFileName('Seraphina.attack.png.png').what, 'attack');
});

test('a special is named art that plays first on the moments or abilities picked, with its name', () => {
    const idx = A.buildArtIndex(['Ichigo Kurosaki.bankai.webp', 'Ichigo Kurosaki.attack.webp', 'Ichigo Kurosaki.senbonzakura.webp', 'any.final_getsuga.png']).index;
    const specials = A.normalizeArtSettings({ specials: [
        { whoName: 'Ichigo Kurosaki', name: 'Bankai' },                                      // its own name: the Bankai ability
        { whoName: 'Ichigo Kurosaki', name: 'Senbonzakura', on: ['crit', 'Getsuga Tenshō'] }, // a crit or Getsuga Tensho
        { whoName: 'any', name: 'Final Getsuga', on: ['final_getsuga_tensho'] },
        { name: 'attack' },                                                                   // a moment's name is not a special
        { name: '' },
    ] }).specials;
    assert.deepEqual(specials.map(s => [s.who, s.what, s.on]), [
        ['ichigo_kurosaki', 'bankai', ['bankai']],
        ['ichigo_kurosaki', 'senbonzakura', ['crit', 'getsuga_tensho']],
        ['any', 'final_getsuga', ['final_getsuga_tensho']],
    ]);
    const who = ['Ichigo Kurosaki'];
    const bankai = A.resolveCue(idx, { kind: 'attack', keys: ['bankai', 'zanjutsu'] }, who, () => 0, specials);
    assert.deepEqual([bankai.what, bankai.label], ['bankai', 'Bankai']);
    assert.equal(A.resolveCue(idx, { kind: 'crit', keys: ['slash'] }, who, () => 0, specials).label, 'Senbonzakura');
    assert.equal(A.resolveCue(idx, { kind: 'attack', keys: ['getsuga_tensho'] }, who, () => 0, specials).label, 'Senbonzakura');
    // Anyone's special works for someone else; a plain attack keeps the plain picture and no special label.
    assert.equal(A.resolveCue(idx, { kind: 'attack', keys: ['final_getsuga_tensho'] }, ['Rukia'], () => 0, specials).label, 'Final Getsuga');
    const plain = A.resolveCue(idx, { kind: 'attack', keys: ['slash'] }, who, () => 0, specials);
    assert.equal(plain.what, 'attack');
    assert.equal(plain.label, undefined);
    // A special with no picture shows nothing of its own: the normal order goes on.
    const none = A.resolveCue(A.buildArtIndex(['Ichigo Kurosaki.attack.webp']).index, { kind: 'attack', keys: ['bankai'] }, who, () => 0, specials);
    assert.equal(none.what, 'attack');
    // Its picture's sound pick is found like any other.
    assert.equal(A.soundForCue({ kind: 'attack', keys: ['bankai'] }, bankai, { picks: { 'ichigo_kurosaki|bankai': 'spiritual_pressure_surge' } }, () => true), 'spiritual_pressure_surge');
});

test('specials are saved in place by person and name, and removed', () => {
    let list = A.saveSpecial([], { whoName: 'Seraphina', name: 'Bolganone Burst', on: ['bolganone'] });
    list = A.saveSpecial(list, { whoName: 'Seraphina', name: 'bolganone burst', on: ['crit'] });
    assert.equal(list.length, 1);
    assert.deepEqual(list[0].on, ['crit']);
    list = A.saveSpecial(list, { whoName: 'any', name: 'Bolganone Burst' });
    assert.equal(list.length, 2);
    assert.deepEqual(A.removeSpecial(list, 'Seraphina', 'Bolganone Burst').map(s => s.who), ['any']);
});

test('the sounds of the battle map have a switch of their own', async () => {
    const { normalizeArtSettings: n } = await import('../src/combat-art-core.js');
    assert.deepEqual([n({}).mapSound, n({ sound: false }).mapSound], [true, false]);
    assert.deepEqual([n({ sound: true, mapSound: false }).sound, n({ sound: false, mapSound: true }).mapSound], [true, true]);
});

test('a world\'s own look comes before the shared pictures, and what it lacks uses them', () => {
    const { index: idx } = A.buildArtIndex(['Edelgard.attack.webp', 'Edelgard.crit.webp', 'Edelgard.hurt.webp', 'Edelgard (War).attack.webp', 'Edelgard.Raging Storm.webp', 'Edelgard (War).Raging Storm.webp', 'any.evade.webp', 'any (War).evade.webp', 'Edelgard.Flame Emperor.webp', 'Edelgard (War).Flame Emperor.webp']);
    const pick = (kind, look, keys = [], specials = []) => A.resolveCue(idx, { kind, keys }, ['Edelgard'], () => 0, specials, look);
    const file = (m) => decodeURIComponent(m.url.split('/').pop());
    assert.equal(file(pick('attack', 'War')), 'Edelgard (War).attack.webp');
    assert.equal(file(pick('attack', '')), 'Edelgard.attack.webp');
    assert.equal(file(pick('attack', 'Winter')), 'Edelgard.attack.webp');
    // A crit with no crit picture in this look keeps the look: its attack picture, not the other look's crit.
    assert.equal(file(pick('crit', 'War')), 'Edelgard (War).attack.webp');
    assert.equal(file(pick('hurt', 'war')), 'Edelgard.hurt.webp');
    assert.equal(file(pick('evade', 'War')), 'any (War).evade.webp');
    assert.equal(file(pick('attack', 'War', ['raging_storm'])), 'Edelgard (War).Raging Storm.webp');
    const special = pick('attack', 'War', ['axe'], [{ whoName: 'Edelgard', name: 'Flame Emperor', on: ['axe'] }]);
    assert.deepEqual([file(special), special.label], ['Edelgard (War).Flame Emperor.webp', 'Flame Emperor']);
    // The answer stays the person, so a sound picked for them holds in every look.
    assert.equal(pick('attack', 'War').who, 'edelgard');
});

test('a look is kept as a plain name, and a batch for it is saved under it', () => {
    assert.equal(A.normalizeArtSettings({}).look, '');
    assert.equal(A.normalizeArtSettings({ look: '  War (five/years)  ' }).look, 'War five years');
    assert.equal(A.lookWho('Edelgard', 'War'), 'Edelgard (War)');
    assert.equal(A.lookWho('Edelgard (war)', 'War'), 'Edelgard (war)');
    assert.equal(A.lookWho('Edelgard', ''), 'Edelgard');
    const { files: have } = A.buildArtIndex(['Edelgard.attack.webp', 'Edelgard (War).hurt.webp']);
    const plan = A.planUploads(['attack.png', 'hurt.png', 'Dimitri.crit.png'], 'Edelgard', have, [], 'War');
    assert.deepEqual(plan.map(p => [p.whoName, p.what, p.status]), [['Edelgard (War)', 'attack', 'new'], ['Edelgard (War)', 'hurt', 'taken'], ['Dimitri (War)', 'crit', 'new']]);
});
