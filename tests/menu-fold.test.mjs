import test from 'node:test';
import assert from 'node:assert/strict';
import { registerMenuFold, foldMenu, unfoldMenu, isMenuFolded, forgetFold, onMenuOpened, menuOpened } from '../src/menu-fold.js';

// The menu side, as ui-manage.js does it: open or not, folded or not, and what the bar says.
function fakeMenu() {
    const m = { open: true, folded: false, bar: null, folds: 0, unfolds: 0 };
    registerMenuFold({
        fold: (bar) => { if (!m.open) return false; if (!m.folded) m.folds++; m.folded = true; m.bar = bar; return true; },
        unfold: () => { m.folded = false; m.unfolds++; },
    });
    return m;
}

test('no menu open: nothing folds, and an unfold does nothing', () => {
    const m = fakeMenu();
    m.open = false;
    assert.equal(foldMenu({ text: 'x' }), 0);
    assert.equal(isMenuFolded(), false);
    unfoldMenu();
    assert.equal(m.unfolds, 0);
});

test('a fold ends only by its own id, or by the menu opening for any reason', () => {
    const m = fakeMenu();
    const art = foldMenu({ text: 'Playing the picture' });
    assert.ok(art);
    const placing = foldMenu({ text: 'Placing sprites', actions: [{ label: 'Done placing', run() {} }] });
    assert.equal(m.folds, 1, 'asking again while folded folds nothing more');
    assert.equal(m.bar.text, 'Placing sprites', 'only what the bar says changes');
    unfoldMenu(art);
    assert.equal(isMenuFolded(), true, 'the picture ending does not open the menu in the middle of placing');
    unfoldMenu(placing);
    assert.equal(isMenuFolded(), false);
    assert.equal(m.unfolds, 1);
    foldMenu({ text: 'again' });
    unfoldMenu();
    assert.equal(isMenuFolded(), false, 'Open the menu (no id) always opens it');
});

test('a closed menu forgets its fold, so an old id cannot open the next menu', () => {
    const m = fakeMenu();
    const old = foldMenu({ text: 'x' });
    forgetFold();
    assert.equal(isMenuFolded(), false);
    const fresh = foldMenu({ text: 'y' });
    unfoldMenu(old);
    assert.equal(isMenuFolded(), true, 'the old id is not the fold showing now');
    unfoldMenu(fresh);
    assert.equal(m.unfolds, 1);
});

test('asked with an id, folded means that very fold', () => {
    fakeMenu();
    const first = foldMenu({ text: 'a' });
    assert.equal(isMenuFolded(first), true);
    const second = foldMenu({ text: 'b' });
    assert.deepEqual([isMenuFolded(first), isMenuFolded(second), isMenuFolded(0), isMenuFolded()], [false, true, false, true]);
    forgetFold();
    assert.deepEqual([isMenuFolded(second), isMenuFolded(0)], [false, false]);
});

test('the menu opening tells whoever asked, until they stop', () => {
    let n = 0;
    const stop = onMenuOpened(() => { n++; });
    menuOpened();
    stop();
    menuOpened();
    assert.equal(n, 1);
});
