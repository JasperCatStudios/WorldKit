/**
 * One health for the story, fights and missions (fork): the rules.
 *
 * With the Vitals Tracker on (and tracking health), a person's health is their Vitals health in this
 * chat, 0 to 100. A fight or a mission starts from it and, when it is over, writes what is left back,
 * so a wound in the story is there in the next fight and a fight's wound is there in the story.
 * With Vitals off, the combat status grade on the card (E- to S+) does that job, as it always did.
 *
 * Fights and missions think in shares of full health (0 to 1); Vitals in points. These turn one
 * into the other. Pure: no DOM, no SillyTavern imports.
 */

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Whether Vitals holds health: the tracker is on and tracks health. */
export function vitalsOwnsHealth(settings) {
    return Boolean(settings?.enabled && settings?.track?.health !== false);
}

/** A Vitals health (0 to 100) as a share of full. Someone not tracked yet is healthy, as Vitals has them. */
export function shareFromVitals(health) {
    const n = Number(health);
    if (health === null || health === undefined || !Number.isFinite(n)) return 1;
    return clamp(n, 0, 100) / 100;
}

/**
 * A share of full health as Vitals health. 0 is dead in Vitals, so only the dead get it: anybody who
 * comes back alive, even knocked out, keeps at least 1. Only all of it is 100.
 */
export function vitalsFromShare(share, { dead = false } = {}) {
    if (dead) return 0;
    const f = Number(share);
    if (!Number.isFinite(f) || f >= 1) return 100;
    return clamp(Math.round(f * 100), 1, 99);
}

/**
 * Whether what is left differs enough from what they started with to be written down. A fight that
 * took nothing (a spar) leaves health as it was: turning health into a pool and back is not exact,
 * and writing it would make it creep a point or a rung after every such fight.
 */
export function healthMoved(from, to, { dead = false, tolerance = 0.005 } = {}) {
    if (dead) return true;
    const a = Number(from);
    const b = Number(to);
    if (!Number.isFinite(b)) return false;
    if (!Number.isFinite(a)) return true;
    return Math.abs(a - b) >= tolerance;
}
