import { createNoticeQueue, noticeWords } from '../../src/phone-notify-core.js';

/**
 * The notification itself (fork, Dec 29 2026): one small card, for Messages, Buzz and Spark alike. What it says, which are put
 * together and which goes first is in src/phone-notify-core.js.
 *
 * With the phone out it lies on the phone's own screen, under the header, so Back and Minimize stay free. With the phone
 * put away, or with the floating bubbles, it is at the top of the page. It never takes the focus and is never laid over
 * the message box: with no room above that box it does not come up, and the marks on the apps tell of it.
 *
 * @param {{ icon: (app: string) => string, screen: () => HTMLElement|null, press: (n: object) => void }} deps
 *   screen   the phone's screen when it is out and drawn as a phone or a card, else null
 */
export function createNotices({ icon, screen, press }) {
    let card = null; let said = null;
    const focused = () => document.visibilityState !== 'hidden' && document.hasFocus();

    const queue = createNoticeQueue({
        now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (id) => clearTimeout(id),
        show(n, isNew) {
            draw(n); if (isNew) { card.classList.remove('rph-notice-in'); void card.offsetWidth; card.classList.add('rph-notice-in'); }
            place(); tell(n);
        },
        hide() { if (card) card.hidden = true; },
    });

    const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
    function build() {
        card = el('div', 'rph-notice'); card.hidden = true;
        const main = el('button', 'rph-notice-main'); main.type = 'button';
        const ico = el('span', 'rph-notice-ico'); const words = el('span', 'rph-notice-words');
        words.append(el('small', 'rph-notice-app'), el('b', 'rph-notice-title'), el('span', 'rph-notice-text'));
        main.append(ico, words);
        const x = el('button', 'rph-notice-x'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss this notification'); x.title = 'Dismiss';
        x.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
        card.append(main, x);
        main.addEventListener('click', (e) => { e.stopPropagation(); const n = queue.current(); if (!n) return; queue.close(); press(n); });
        x.addEventListener('click', (e) => { e.stopPropagation(); queue.close(); });
        // read at leisure: it stays while the mouse or the keyboard is on it, or while the page is not being looked at
        let mouse = false;
        const hold = () => queue.hold(!focused() || mouse || card.contains(document.activeElement));
        // moved onto it: one that comes up under a resting pointer still goes by itself
        card.addEventListener('pointermove', (e) => { if (!mouse && e.pointerType === 'mouse' && (e.movementX || e.movementY)) { mouse = true; hold(); } });
        card.addEventListener('pointerleave', () => { mouse = false; hold(); });
        card.addEventListener('focusin', hold);
        card.addEventListener('focusout', () => setTimeout(hold, 0));
        window.addEventListener('focus', hold); window.addEventListener('blur', () => setTimeout(hold, 0)); document.addEventListener('visibilitychange', hold);
        // a phone's screen drags by its header, and the page's own keys and presses are not for this card
        card.addEventListener('pointerdown', (e) => e.stopPropagation());
        said = el('div', 'rph-sr'); said.setAttribute('role', 'status'); said.setAttribute('aria-live', 'polite');
        document.body.append(said);
    }
    function draw(n) {
        if (!card) build();
        const w = noticeWords(n); const at = (c) => card.querySelector(`.rph-notice-${c}`);
        if (card.dataset.app !== n.app) { card.dataset.app = n.app; at('ico').innerHTML = icon(n.app); }
        at('app').textContent = w.app; at('title').textContent = w.title; at('text').textContent = w.text; at('text').hidden = !w.text;
        card.hidden = false;
        if (!focused()) queue.hold(true);
    }
    /** Read out once, by a line that is always on the page: the card itself comes and goes. */
    function tell(n) { const w = noticeWords(n); const line = [w.app, w.title, w.text].filter(Boolean).join('. '); said.textContent = said.textContent === line ? `${line}\u00a0` : line; }
    /** On the phone's screen when it is out, else on the page. */
    function place() {
        if (!card || card.hidden) return;
        const on = screen(); const home = on || document.body;
        if (card.parentElement !== home) home.append(card);
        card.classList.toggle('on-page', !on);
        if (on) { const top = on.querySelector('.rph-top'); card.style.top = `${(top ? top.offsetTop + top.offsetHeight : 0) + 6}px`; return; }
        card.style.top = '';
        const box = document.getElementById('form_sheld')?.getBoundingClientRect(); const r = card.getBoundingClientRect();
        if (box && box.height && r.bottom > box.top - 4 && r.right > box.left && r.left < box.right) card.hidden = true;
    }
    return {
        add: (n) => queue.add(n), check: () => { queue.check(); place(); }, clear: () => queue.clear(),
    };
}
