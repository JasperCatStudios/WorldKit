/**
 * How much of the screen SillyTavern's message box takes, kept on the page while something needs it (the "which one is this?"
 * question, the calendar's bar): the question stays above it, and on a small screen WorldKit's phone does too (style.css), so
 * writing can go on. Pure browser code, no SillyTavern imports.
 */
const wanted = new Set();
let watcher = null;

function measure() {
    const form = document.getElementById('form_sheld');
    if (!form) return;
    const taken = Math.max(0, Math.round(window.innerHeight - form.getBoundingClientRect().top));
    const thread = document.getElementById('rph-stack');
    const atEnd = thread && thread.scrollHeight - thread.scrollTop - thread.clientHeight < 4;
    document.body.style.setProperty('--worldkit-who-floor', `${taken}px`);
    document.body.toggleAttribute('data-worldkit-who', true);
    // The phone just got a little shorter: its newest text stays in view.
    if (atEnd) thread.scrollTop = thread.scrollHeight;
}

/** Keeps the phone clear of the message box for as long as any `reason` is on. */
export function keepClear(reason, on) {
    if (on) wanted.add(reason); else wanted.delete(reason);
    if (wanted.size && !watcher) {
        window.addEventListener('resize', measure);
        const form = document.getElementById('form_sheld');
        watcher = new ResizeObserver(measure);   // the message box grows with what is written in it
        if (form) watcher.observe(form);
        measure();
    } else if (!wanted.size && watcher) {
        window.removeEventListener('resize', measure);
        watcher.disconnect();
        watcher = null;
        document.body.removeAttribute('data-worldkit-who');
        document.body.style.removeProperty('--worldkit-who-floor');
    }
}
