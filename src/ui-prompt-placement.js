import { applyLayout, currentLayout, placementDepths } from './prompt-placement.js';
import { OWN_LAYOUT, PLACED_BLOCKS, PLACEMENT_LAYOUTS, depthWords } from './prompt-placement-core.js';

/** Writing Rules, Prompt Placement (fork): one choice for how far back the background blocks go, and where each one is now. */
export function buildPromptPlacement() {
    const wrap = document.createElement('div');
    wrap.className = 'sillynpc-setting';
    wrap.dataset.setting = 'promptPlacement';

    const row = document.createElement('div');
    row.className = 'sillynpc-setting-row';
    const label = document.createElement('label');
    label.className = 'sillynpc-setting-label';
    label.textContent = 'Background Blocks';
    const pick = document.createElement('select');
    pick.className = 'text_pole';
    pick.setAttribute('aria-label', 'Background Blocks');
    for (const l of PLACEMENT_LAYOUTS) pick.append(new Option(l.label, l.id));
    const own = new Option('My own', OWN_LAYOUT);
    own.disabled = true;
    pick.append(own);
    row.append(label, pick);

    const list = document.createElement('small');
    list.className = 'notes';
    list.style.display = 'block';
    const show = () => {
        const at = placementDepths();
        pick.value = currentLayout();
        list.replaceChildren(...PLACED_BLOCKS.map(b => {
            const line = document.createElement('div');
            line.textContent = `${b.label}: ${depthWords(at[b.id])}`;
            return line;
        }));
    };
    pick.addEventListener('change', () => { applyLayout(pick.value); show(); });
    show();

    const help = document.createElement('small');
    help.className = 'notes';
    help.style.display = 'block';
    help.textContent = 'Close is where every block starts. Balanced puts them all four messages back. What the model only has to know can stand further back, so your own message is not buried. Balanced helps smaller and free models '
        + 'most. What the next reply must follow (formats, results, phone texts) stays with your newest message, and your SillyTavern preset is not changed. '
        + 'Picking one replaces the depths you set block by block.';
    wrap.append(row, list, help);
    return wrap;
}
