import { vitalsSettings, vitalsStore, setVitalFor } from './vitals.js';
import { findPerson } from './vitals-core.js';
import { getTypeData, hasTypeData } from './combat-store.js';
import { setStatus } from './combat-edit.js';
import { fractionFromStatus, statusFromFraction, STATUS_DEFAULT } from './combat-status.js';
import { saveSettings } from './settings.js';
import { vitalsOwnsHealth, shareFromVitals, vitalsFromShare, healthMoved } from './shared-health-core.js';

/**
 * One health for the story, fights and missions (fork): the SillyTavern side. The rules are in
 * shared-health-core.js.
 *
 * With the Vitals Tracker on, a fight or a mission starts from this chat's Vitals health and writes
 * what is left back to it; the status grade on the card is left alone, so another chat is not hurt by
 * this one's fight. With Vitals off, the grade is used as before.
 */

/** Whether this chat's Vitals health is the one fights and missions use. */
export function healthFromVitals() {
    try { return Boolean(vitalsStore()) && vitalsOwnsHealth(vitalsSettings()); } catch { return false; }
}

const nameOf = (record) => String(record?.name || '').trim();

/** The share of full health (0 to 1) somebody brings into a fight or a mission. */
export function healthShare(record, type) {
    if (healthFromVitals() && nameOf(record)) return shareFromVitals(findPerson(vitalsStore(), nameOf(record))?.health);
    return fractionFromStatus(record ? getTypeData(record, type.dataKey)?.status : null);
}

/** "62% health (Vitals)" or "C+ (about 61% health)": what Check status shows. */
export function healthText(record, type) {
    const share = healthShare(record, type);
    if (healthFromVitals() && nameOf(record)) return `${Math.round(share * 100)}% health (Vitals, this chat)`;
    const grade = getTypeData(record, type.dataKey)?.status || STATUS_DEFAULT;
    return `${grade} (about ${Math.round(share * 100)}% health)`;
}

/**
 * Keeps what a fight or a mission left somebody with. `to` is the share of full health left; `from`
 * what they started with (by default what is kept now). Returns true when something was written.
 */
export function keepHealth(record, type, to, { from, dead = false, why = 'fight', tolerance } = {}) {
    if (!record) return false;
    const start = from ?? healthShare(record, type);
    if (!healthMoved(start, to, { dead, tolerance })) return false;
    if (healthFromVitals() && nameOf(record)) {
        const next = vitalsFromShare(to, { dead });
        const now = findPerson(vitalsStore(), nameOf(record))?.health;
        if (now === next || (now === undefined && next === 100)) return false;
        return Boolean(setVitalFor(nameOf(record), 'health', next, { why }));
    }
    if (!hasTypeData(record, type.dataKey)) return false;
    const grade = statusFromFraction(dead ? 0 : to);
    if (grade === (getTypeData(record, type.dataKey).status || STATUS_DEFAULT)) return false;
    if (!setStatus(record, type, grade).ok) return false;
    saveSettings();
    return true;
}

/** Back to full health: Vitals 100 in this chat when Vitals has it, the grade S+ otherwise. */
export function restoreHealth(record, type) {
    if (!record) return false;
    if (healthFromVitals() && nameOf(record)) {
        const now = findPerson(vitalsStore(), nameOf(record))?.health;
        if (now === undefined || now === 100) return false;
        return Boolean(setVitalFor(nameOf(record), 'health', 100, { why: 'reset' }));
    }
    if (!hasTypeData(record, type.dataKey)) return false;
    return setStatus(record, type, STATUS_DEFAULT).ok;
}
