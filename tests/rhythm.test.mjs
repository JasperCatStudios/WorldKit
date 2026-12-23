import test from 'node:test';
import assert from 'node:assert/strict';
import { STANDARD, TOP, STYLES, stylesOf, analyze, atSpeed, chartStandard, chartFromMusic, newBout, judge, passed, scoreOf, lastAt, rhythmRewards, cleanFolder, isSong, songName } from '../src/activity-rhythm-core.js';
import { normalizeActivitySettings, GENERIC_ACTIVITIES, normalizePreset } from '../src/activity-config-core.js';
import { seeded } from '../src/activity-harvest-core.js';

/** A made-up song: a click on every beat over a soft hum, after some silence. */
function click(bpm, seconds, start = 0.8, rate = 22050) {
    const data = new Float32Array(rate * seconds); const rng = seeded(2);
    for (let i = 0; i < data.length; i++) data[i] = 0.02 * Math.sin(i * 0.05);
    for (let t = start; t < seconds; t += 60 / bpm) for (let i = 0; i < 900; i++) { const at = Math.round(t * rate) + i; if (at < data.length) data[at] += (rng() * 2 - 1) * 0.8 * Math.exp(-i / 200); }
    return { sampleRate: rate, length: data.length, numberOfChannels: 1, duration: seconds, getChannelData: () => data };
}
/** Plays a bout, each strike off by so much. */
function play(b, off = 0, { feints = false } = {}) {
    for (const q of [...b.cues]) { passed(b, q.at - 200 * b.wide); if (!q.feint || feints) judge(b, q.dir, q.at + off); }
    passed(b, lastAt(b) + 2000);
    return b;
}

test('the beat of a song is found, and the strikes land on it', () => {
    for (const bpm of [84, 120, 150]) {
        const song = analyze(click(bpm, 40));
        const same = [0.5, 1, 2].some(k => Math.abs(song.bpm - bpm * k) < 1.5);
        assert.ok(same, `${bpm}: found ${song.bpm}`);
        const chart = chartFromMusic(song, { rng: seeded(1) });
        assert.ok(chart.cues.length > 20);
        const off = chart.cues.map(q => { const k = (q.at / 1000 - 0.8) / (30 / bpm); return Math.abs(k - Math.round(k)) * 30000 / bpm; });
        assert.ok(off.filter(o => o < 45).length > off.length * 0.95, `${bpm}: ${off.map(Math.round).join(' ')}`);
        assert.ok(chart.cues.every((q, i) => !i || q.at - chart.cues[i - 1].at >= 340));
    }
});

test('a song can be cut short, played at half or double speed, and a silent one gives no chart', () => {
    const song = analyze(click(120, 40));
    assert.ok(lastAt(chartFromMusic(song, { rng: seeded(1), seconds: 15 })) < 16500);
    assert.ok(Math.abs(atSpeed(song, 'half').beats.length * 2 - song.beats.length) <= 1);
    assert.equal(atSpeed(song, 'double').beats.length, song.beats.length * 2 - 1);
    assert.equal(atSpeed(song, 'normal'), song);
    assert.equal(chartFromMusic({ bpm: 120, beats: [], duration: 3 }), null);
});

test('scoring: a faultless bout is about the top of the board, a sloppy one far below, feints cost', () => {
    const bout = (seed, opts = {}) => newBout({ chart: chartStandard({ rng: seeded(seed) }), ...opts });
    const best = play(bout(3));
    assert.equal(best.miss, 0);
    assert.ok(best.points > TOP * 0.88 && best.points < TOP * 1.12, String(best.points));
    assert.equal(rhythmRewards(best).grade, 'perfect');
    assert.ok(best.over);
    const late = play(bout(3), 130);
    assert.ok(late.points < best.points * 0.6 && late.points > 0);
    const none = newBout({ chart: chartStandard({ rng: seeded(3) }) }); passed(none, 1e9);
    assert.equal(rhythmRewards(none).grade, 'poor');
    assert.equal(none.points, none.read * 50);
    assert.ok(play(bout(3), 0, { feints: true }).points < best.points);
    assert.equal(judge(bout(3), 'up', 0).type, 'air');
    const song = analyze(click(120, 100)); const long = play(newBout({ chart: chartFromMusic(song, { rng: seeded(1) }) }));
    assert.ok(Math.abs(long.points - best.points) < TOP * 0.45, `a song scores like a bout without one: ${long.points}`);
    assert.equal(scoreOf(long), Math.round(long.raw * STANDARD / long.cues.length));
});

test('a quick, trained person has longer to press; hard is tighter than easy', () => {
    const chart = chartStandard({ rng: seeded(1) });
    assert.ok(newBout({ chart, me: { speed: 1, skill: 1 } }).wide > newBout({ chart, me: { speed: 0, skill: 0 } }).wide);
    assert.ok(newBout({ chart, difficulty: 'hard' }).wide < newBout({ chart, difficulty: 'easy' }).wide);
});

test('every world has its styles; the settings, the tile and the folder name hold up', () => {
    for (const [w, list] of Object.entries(STYLES)) { assert.ok(list.length && list.every(x => x.profs.length && x.sound && x.strike && x.feint), w); assert.equal(stylesOf(w), list); }
    assert.equal(stylesOf('elsewhere').length, 1);
    assert.ok(GENERIC_ACTIVITIES.some(a => a.kind === 'rhythm'));
    assert.equal(normalizePreset({ id: 'x', name: 'X', activities: [{ id: 'r', kind: 'rhythm', label: 'R' }] }, 'x').activities[0].tab, 'training');
    const s = normalizeActivitySettings({ musicFolder: '../../a b<>', rhythmSpeed: 'half', rhythmSeconds: 0, rhythmSong: 'A song.mp3' });
    assert.deepEqual([s.musicFolder, s.rhythmSpeed, s.rhythmSeconds, s.rhythmSong], ['a b', 'half', 0, 'A song.mp3']);
    assert.equal(normalizeActivitySettings({ musicFolder: '...' }).musicFolder, 'activity-music');
    assert.equal(cleanFolder('Música épica'), 'Música épica');
    assert.ok(isSong('a.MP3') && !isSong('a.png') && !isSong(''));
    assert.equal(songName('Main_Theme.mp3'), 'Main Theme');
});
