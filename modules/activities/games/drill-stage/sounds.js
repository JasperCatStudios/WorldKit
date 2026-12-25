/** The sounds of the drill games (fork): short made-up tones, so they work with no sound files. */
let audio = null;
/** Called from a tap, because a browser keeps sound silent otherwise. */
export function wakeSound() {
    const Kind = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Kind) return;
    try { audio ||= new Kind(); if (audio.state === 'suspended') audio.resume()?.catch?.(() => {}); } catch { audio = null; }
}
const steel = (tone, up) => ({ guard: () => { tone(420, 0.25, 0.14, 'triangle', 260); tone(1300, 0.12, 0.05, 'square', 800); }, counter: () => { tone(120, 0.45, 0.22, 'sawtooth', 50); tone(700 * up, 0.3, 0.08); } });
/** How a world changes a sound; the rest are shared. */
const WORLDS = {
    fe: (tone, up) => ({ ...steel(tone, up), portal: () => tone(200, 0.2, 0.05, 'triangle', 300) }),
    bleach: (tone, up) => ({ ...steel(tone, up), portal: () => tone(130, 0.4, 0.07, 'sawtooth', 80), knot: () => tone(520 * up, 0.18, 0.06, 'triangle', 700) }),
    bc: () => ({}),
    devil: (tone, up) => ({
        portal: () => tone(90, 0.35, 0.07, 'sine', 160), clash: () => tone(240, 0.14, 0.12, 'square', 120),
        union: () => { tone(110, 0.8, 0.2, 'sawtooth', 880); tone(55, 0.9, 0.18, 'triangle', 220); },
        loose: () => { tone(90, 0.7, 0.2, 'sawtooth', 300); tone(700, 0.4, 0.08, 'square', 200); },
        curse: () => tone(620, 0.4, 0.05, 'sine', 240), part: () => tone(500, 0.35, 0.08, 'triangle', 130),
        lesson: () => { tone(392, 0.35, 0.08, 'triangle'); tone(523, 0.35, 0.08, 'triangle', 523, 0.13); },
        guard: () => { tone(300 * up, 0.2, 0.14, 'triangle'); tone(1200, 0.12, 0.05, 'square', 700); },
    }),
};
const shared = (tone, up) => ({
    mote: () => tone(660 * up, 0.18),
    strike: () => { tone(300, 0.16, 0.16, 'sawtooth', 90); tone(520 * up, 0.2, 0.08); },
    perfect: () => tone(780 * up, 0.25, 0.14, 'triangle'),
    guard: () => tone(330 * up, 0.16, 0.12, 'triangle'),
    counter: () => { tone(200, 0.5, 0.2, 'sawtooth', 900); tone(990, 0.6, 0.1); },
    hurt: () => tone(150, 0.3, 0.2, 'square', 60),
    oops: () => tone(190, 0.35, 0.16, 'square', 90),
    snap: () => tone(400, 0.4, 0.16, 'square', 70),
    friend: () => tone(880, 0.3, 0.09),
    made: () => [523, 659, 784].forEach((f, i) => tone(f, 0.4, 0.1, 'triangle', f, i * 0.09)),
    pulse: () => tone(110, 0.3, 0.07, 'sine', 70),
    jump: () => tone(260, 0.2, 0.08, 'triangle', 520),
    land: () => tone(110, 0.1, 0.12, 'triangle', 60),
    move: () => tone(440, 0.07, 0.06),
    knot: () => tone(600, 0.12, 0.1),
    scrape: () => tone(120, 0.12, 0.07, 'sawtooth'),
    miss: () => tone(170, 0.12, 0.06, 'triangle', 110),
    smear: () => tone(140, 0.12, 0.05, 'sawtooth'),
    smash: () => { tone(70, 0.5, 0.3, 'triangle', 34); tone(220, 0.18, 0.12, 'square', 60); }, clash: () => { tone(900, 0.2, 0.1, 'triangle', 500); tone(1700, 0.12, 0.05, 'square', 900); },
});
/** What plays for an event of a game. volume(): 0 to 1, asked each time, 0 for silence. */
export function drillSounds(world, volume) {
    const tone = (from, len, v = 0.12, type = 'sine', to = from, wait = 0) => {
        const loud = v * volume();
        if (!audio || audio.state !== 'running' || loud <= 0.0005) return;
        const o = audio.createOscillator(); const q = audio.createGain(); const t = audio.currentTime + wait;
        o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + len);
        q.gain.setValueAtTime(loud, t); q.gain.exponentialRampToValueAtTime(0.0004, t + len);
        o.connect(q).connect(audio.destination); o.start(t); o.stop(t + len);
    };
    return (e, s) => { const up = 2 ** (Math.min(12, s.combo) / 12); ({ ...shared(tone, up), ...WORLDS[world]?.(tone, up) })[e.type]?.(); };
}
