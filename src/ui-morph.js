import { planChildren } from './morph-core.js';
import { isEditingIn } from './ui-edit-guard.js';

/**
 * WorldKit: puts a redraw on screen changing only what changed (fork). See morph-core.js.
 *
 * Mark a node with data-morph to have its children matched one by one; leave it off anything
 * with its own click or input handlers.
 */

const BUSY = '.snpc-cog-editing, .snpc-cog-settle';

function describe(node) {
    if (node.nodeType === 3) return { sig: `#t${node.data}`, shape: '#t' };
    if (node.nodeType !== 1) return { sig: `#${node.nodeType}${node.nodeValue || ''}`, shape: `#${node.nodeType}` };
    return {
        // Whether a fold is open is the reader's, so it never counts as a change.
        sig: node.outerHTML.replace(/\sopen(="[^"]*")?(?=[\s>/])/g, ''),
        shape: `${node.tagName}.${node.className}`,
        busy: node.matches(BUSY) || Boolean(node.querySelector(BUSY)) || isEditingIn(node),
        form: node.matches(BUSY) || Boolean(node.querySelector(BUSY)),
        container: node.hasAttribute('data-morph'),
    };
}

function syncAttributes(from, to) {
    for (const a of [...to.attributes]) if (a.name !== 'open' && !from.hasAttribute(a.name)) to.removeAttribute(a.name);
    for (const a of [...from.attributes]) if (a.name !== 'open' && to.getAttribute(a.name) !== a.value) to.setAttribute(a.name, a.value);
}

/**
 * Makes `target`'s children look like `next`'s, keeping every child that did not change.
 * @param {Element} target on screen
 * @param {Element} next drawn off screen; its children are used up
 */
export function morphChildren(target, next) {
    const olds = [...target.childNodes];
    const news = [...next.childNodes];
    const plan = planChildren(olds.map(describe), news.map(describe));
    const result = plan.map(step => ('fresh' in step ? news[step.fresh] : olds[step.old]));
    // Go into the containers that were matched by shape.
    plan.forEach((step, k) => {
        if (step.patch) { syncAttributes(news[step.at], result[k]); morphChildren(result[k], news[step.at]); }
    });
    const keep = new Set(result);
    for (const node of olds) if (!keep.has(node)) node.remove();
    // Put them in order, moving only what is out of place, so a kept node keeps its focus.
    result.forEach((node, k) => {
        const here = target.childNodes[k];
        if (here !== node) target.insertBefore(node, here || null);
    });
}
