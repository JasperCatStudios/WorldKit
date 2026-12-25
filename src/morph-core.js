/**
 * WorldKit: which nodes of a redraw to keep (fork).
 *
 * A screen that redraws on its own (Cognition, while a chat is read) should change only what
 * changed. The new drawing is made off screen; then, child by child, a node that is exactly the
 * same as before is kept as it is, with its open folds, its scroll and its buttons. A node someone
 * is using (a form open on it, the focus in a text box) is kept too, in place of what the redraw
 * has there. Only a node marked as a container is gone into, so a button never keeps an old click
 * handler under a new label: anything else that changed is swapped whole.
 *
 * Pure: plans over plain descriptions, so node can test it. ui-morph.js does the DOM side.
 */

/**
 * @typedef {{ sig: string, shape: string, busy?: boolean, form?: boolean, container?: boolean }} Desc
 *   sig: the whole node as text (the same sig, the same node); shape: its tag and class;
 *   busy: someone is using it; form: it is an open form (only a form may stand in for another
 *   row, or stay with nothing drawn for it); container: it may be gone into and its children matched in turn
 * @typedef {{ old: number, at: number|null, patch?: boolean } | { fresh: number, at: number }} Step
 *   at: which new child the step stands for (null: a busy old node kept with nothing drawn for it)
 */

/**
 * The new children, in order, as old ones kept (patch: go into it and match its children) or
 * new ones put in. Old children not in the plan go.
 * @param {Desc[]} olds
 * @param {Desc[]} news
 * @returns {Step[]}
 */
export function planChildren(olds, news) {
    // 1. Exactly the same nodes, in order.
    const pairOf = new Array(news.length).fill(-1);
    const used = new Set();
    let p = 0;
    for (let j = 0; j < news.length; j++) {
        for (let i = p; i < olds.length; i++) {
            if (!used.has(i) && olds[i].sig === news[j].sig) { pairOf[j] = i; used.add(i); p = i + 1; break; }
        }
    }
    // 2. Between two kept nodes, what changed: a busy old node stays where the redraw puts its own
    //    node; a container of the same shape is gone into; anything else is the new node.
    const out = [];
    let lastOld = -1;
    let j = 0;
    while (j <= news.length) {
        let k = j;
        while (k < news.length && pairOf[k] === -1) k++;
        const nextOld = k < news.length ? pairOf[k] : olds.length;
        const gapOlds = [];
        for (let i = lastOld + 1; i < nextOld; i++) if (!used.has(i)) gapOlds.push(i);
        const busy = gapOlds.filter(i => olds[i].busy);
        const free = gapOlds.filter(i => !olds[i].busy);
        const take = (list, test) => { const f = list.findIndex(test); return f === -1 ? -1 : list.splice(f, 1)[0]; };
        // A busy node goes first to a new node of its own shape anywhere in the gap, so a row with
        // the focus in it (Whose mind) is never pushed into another row's place and drawn twice.
        const sameShape = new Map();
        for (let n = j; n < k; n++) {
            const i = take(busy, x => olds[x].shape === news[n].shape);
            if (i !== -1) sameShape.set(n, i);
        }
        for (let n = j; n < k; n++) {
            const nw = news[n];
            // A busy node of the same shape: gone into when it is a container, else kept.
            let i = sameShape.has(n) ? sameShape.get(n) : -1;
            if (i !== -1) { out.push(olds[i].container && nw.container ? { old: i, at: n, patch: true } : { old: i, at: n }); continue; }
            i = take(free, x => olds[x].container && nw.container && olds[x].shape === nw.shape);
            if (i !== -1) { out.push({ old: i, at: n, patch: true }); continue; }
            // A form open in a row's place stays in place of that row.
            i = nw.container ? -1 : take(busy, x => !olds[x].container && olds[x].form !== false);
            if (i !== -1) { out.push({ old: i, at: n }); continue; }
            out.push({ fresh: n, at: n });
        }
        // A form left open with nothing drawn in its place still stays.
        for (const i of busy) if (olds[i].form !== false) out.push({ old: i, at: null });
        if (k < news.length) { out.push({ old: pairOf[k], at: k }); lastOld = pairOf[k]; }
        j = k + 1;
    }
    return out;
}
