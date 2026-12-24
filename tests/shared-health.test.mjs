import test from 'node:test';
import assert from 'node:assert/strict';
import { vitalsOwnsHealth, shareFromVitals, vitalsFromShare, healthMoved } from '../src/shared-health-core.js';
import { normalizeVitalsSettings } from '../src/vitals-core.js';
import { fractionFromStatus, statusFromFraction } from '../src/combat-status.js';

test('Vitals holds health only when it is on and tracks health', () => {
    assert.equal(vitalsOwnsHealth(normalizeVitalsSettings({})), false);
    assert.equal(vitalsOwnsHealth(normalizeVitalsSettings({ enabled: true })), true);
    assert.equal(vitalsOwnsHealth(normalizeVitalsSettings({ enabled: true, track: { health: false } })), false);
    assert.equal(vitalsOwnsHealth(null), false);
});

test('Vitals health reads as a share of full; somebody not tracked yet is healthy', () => {
    assert.equal(shareFromVitals(62), 0.62);
    assert.equal(shareFromVitals(0), 0);
    assert.equal(shareFromVitals(140), 1);
    assert.equal(shareFromVitals(undefined), 1);
    assert.equal(shareFromVitals(null), 1);
});

test('a share goes back as Vitals health: 0 only for the dead, 100 only for all of it', () => {
    assert.equal(vitalsFromShare(0.4), 40);
    assert.equal(vitalsFromShare(0), 1, 'knocked out is alive');
    assert.equal(vitalsFromShare(0.001), 1);
    assert.equal(vitalsFromShare(0.999), 99, 'never 100 while hurt');
    assert.equal(vitalsFromShare(1), 100);
    assert.equal(vitalsFromShare(0.7, { dead: true }), 0);
});

test('a story wound carries into a fight and the fight wound comes back', () => {
    // Story: Vitals says 55. The fight's health pool is 30, so they start on 17 of 30.
    const max = 30;
    const start = Math.max(1, Math.round(max * shareFromVitals(55)));
    assert.equal(start, 17);
    // They take 8 and come out on 9 of 30: Vitals 30.
    assert.ok(healthMoved(start / max, 9 / max));
    assert.equal(vitalsFromShare(9 / max), 30);
    // A spar that took nothing writes nothing (17 of 30 would read back as 57).
    assert.equal(healthMoved(start / max, start / max), false);
});

test('small changes inside the tolerance are left out; the dead always count', () => {
    assert.equal(healthMoved(0.55, 0.5667, { tolerance: 0.02 }), false);
    assert.equal(healthMoved(0.55, 0.5, { tolerance: 0.02 }), true);
    assert.equal(healthMoved(0.55, 0.55, { dead: true }), true);
    assert.equal(healthMoved(0.5, NaN), false);
});

test('with Vitals off the grade still round-trips the way fights used it', () => {
    assert.equal(statusFromFraction(fractionFromStatus('C')), 'C');
    assert.equal(statusFromFraction(0), 'E-');
});
