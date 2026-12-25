/**
 * Recipe scripts (fork): a recipe is DATA, an ordered list of steps, each naming a mechanic with its parameters and words. Nothing here
 * names a world or a dish except the neutral built-in scripts below, which a preset can replace or extend.
 *
 * A step: { id, mech, weight, params, uses, words: { title, hint, done }, art, sounds, onRuin: 'cap' | 'fail', optional, partner }.
 * A script: { set, steps: [...] }. `set` picks the prop family ('kitchen', 'alchemy', 'forge', ...); the plain-shape views draw any set.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { mechanicOf } from './registry.js';

export const MAX_STEPS = 8;

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const slug = (v, max = 24) => text(v, max).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
const num = (v, d) => (Number.isFinite(Number(v)) && String(v ?? '').trim() !== '' ? Number(v) : d);

/**
 * A script repaired: unknown mechanics are dropped (and reported), ids are made unique, weights and words are cleaned.
 * @returns {{ script: { set: string, steps: object[] } | null, warnings: string[] }}
 */
export function normalizeScript(raw) {
    const r = obj(raw);
    const warnings = [];
    const steps = [];
    const seen = new Set();
    for (const item of Array.isArray(r.steps) ? r.steps : []) {
        const q = obj(item);
        const mech = slug(q.mech);
        if (!mechanicOf(mech)) { warnings.push(`unknown mechanic "${text(q.mech, 20)}"`); continue; }
        if (steps.length >= MAX_STEPS) { warnings.push(`more than ${MAX_STEPS} steps`); break; }
        let id = slug(q.id) || mech;
        for (let k = 2; seen.has(id); k++) id = `${slug(q.id) || mech}-${k}`;
        seen.add(id);
        steps.push({
            id, mech, weight: Math.max(0, num(q.weight, 1)), params: { ...obj(q.params) },
            uses: text(q.uses, 40), words: Object.fromEntries(['title', 'hint', 'done', 'action', 'hintButton'].map(k => [k, text(obj(q.words)[k], 120)]).filter(([, v]) => v)),
            art: Object.fromEntries(Object.entries(obj(q.art)).map(([k, v]) => [slug(k, 20), slug(v, 40)]).filter(([k, v]) => k && v)),
            sounds: Object.fromEntries(Object.entries(obj(q.sounds)).map(([k, v]) => [slug(k, 20), text(v, 60)]).filter(([k, v]) => k && v)),
            onRuin: q.onRuin === 'fail' ? 'fail' : 'cap', optional: q.optional === true, partner: ['offer', 'duet', 'never'].includes(q.partner) ? q.partner : 'never',
        });
    }
    for (let i = 1; i < steps.length; i++) if (steps[i].mech === steps[i - 1].mech) warnings.push(`"${steps[i].id}" repeats the mechanic of the step before it`);
    if (!steps.length) return { script: null, warnings: [...warnings, 'no usable steps'] };
    return { script: { set: slug(r.set) || 'kitchen', steps }, warnings };
}
