/**
 * WorldKit Cognition: which secrets there are, and whose (fork). An event is a secret when it has `secret.owners`, the people who keep it.
 * Plain data in and out.
 */

/** Every secret of a chat: [{ ev, keepers, knowers, about }], people by the one ID the roster gives them. */
export function secretsIn(store, canon = (id) => id) {
    const one = (ids) => [...new Set((ids || []).filter(Boolean).map(canon))];
    const knows = new Map();
    for (const k of store?.knowledge || []) {
        if (k.status && k.status !== 'current') continue;
        // Believing the cover story, or only having heard talk of it, is not knowing the secret.
        if (k.believed_version) continue;
        if (!knows.has(k.event_id)) knows.set(k.event_id, []);
        knows.get(k.event_id).push(k.holder);
    }
    return (store?.events || []).filter(ev => ev.secret).map((ev) => {
        const keepers = one(ev.secret.owners);
        const knowers = one(knows.get(ev.id)).filter(id => !keepers.includes(id));
        return { ev, keepers, knowers, about: one(ev.participants).filter(id => !keepers.includes(id) && !knowers.includes(id)) };
    });
}

/** One person's: the ones they keep, the ones of others they know, and the ones they had a part in without knowing. Each once. */
export function secretsOfPerson(all, who) {
    return {
        keeps: all.filter(s => s.keepers.includes(who)),
        knows: all.filter(s => s.knowers.includes(who)),
        about: all.filter(s => s.about.includes(who)),
    };
}
