/**
 * The fish journal (fork): which kinds have been landed, how often, and the heaviest of each. The fishing itself is in
 * activity-tension-core.js. Pure: no DOM, no SillyTavern imports.
 */

/**
 * Notes the landed fish of a session in the journal: { [name]: { count, best, first } }. Returns { journal, newKinds, records }:
 * the kinds caught for the first time, and the kinds whose heaviest catch went up (with the new weight).
 */
export function noteCatches(journal, results, day = '') {
    const out = { ...(journal || {}) };
    const newKinds = [];
    const records = [];
    for (const r of results || []) {
        if (!r?.caught || !r.fish?.name) continue;
        const name = String(r.fish.name).slice(0, 60);
        const weight = Math.max(0.1, Math.round((Number(r.kg) || 0) * 10) / 10);
        const had = out[name];
        if (!had) { out[name] = { count: 1, best: weight, first: String(day).slice(0, 80) }; if (!newKinds.includes(name)) newKinds.push(name); continue; }
        const best = Math.max(had.best || 0, weight);
        if (best > (had.best || 0) && !newKinds.includes(name)) records.push({ name, weight: best });
        out[name] = { ...had, count: (had.count || 0) + 1, best };
    }
    return { journal: out, newKinds, records };
}

/** The journal as lines for the screen: every kind in the table, caught or not ("???" for one not caught yet). */
export function journalRows(journal, table) {
    const names = [...new Set([...(table || []).map(f => f.name), ...Object.keys(journal || {})])];
    return names.map(name => {
        const j = (journal || {})[name];
        return j ? { name, caught: true, count: j.count, best: j.best } : { name: '???', real: name, caught: false, count: 0, best: 0 };
    });
}
