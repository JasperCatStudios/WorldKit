/**
 * Gradients for character profiles (fork).
 *
 * The model (linear, radial and conic gradients with 2 to 5 stops, optional drifting animation) and the
 * preset gradients are adapted from the "Dialogue Colors" SillyTavern extension (sillytavern-character-colors,
 * MIT licence). Here they colour a character's profile page: the banner, the name, the section labels and the
 * frame around the portrait. Chat dialogue has its own, simpler two-colour gradient and does not use this.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

export const GRADIENT_TYPES = Object.freeze(['linear', 'radial', 'conic']);
export const MIN_GRADIENT_STOPS = 2;
export const MAX_GRADIENT_STOPS = 5;
export const DEFAULT_GRADIENT_DURATION = 8;

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v, d, lo, hi) => {
    if (v === null || v === undefined || v === '') return d;
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};

/**
 * A gradient, repaired, or null when there is nothing usable in it.
 * @returns {{ type: string, angle: number, x: number, y: number, stops: { color: string, position: number }[],
 *   animation: { enabled: boolean, duration: number, reverse: boolean } } | null}
 */
export function normalizeGradient(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (!GRADIENT_TYPES.includes(value.type)) return null;
    const stops = (Array.isArray(value.stops) ? value.stops : [])
        .filter(s => s && typeof s === 'object' && HEX.test(String(s.color ?? '').trim()))
        .map(s => ({ color: String(s.color).trim().toLowerCase(), position: num(s.position, 50, 0, 100) }))
        .slice(0, MAX_GRADIENT_STOPS);
    if (stops.length < MIN_GRADIENT_STOPS) return null;
    stops.sort((a, b) => a.position - b.position);
    const animation = value.animation && typeof value.animation === 'object' ? value.animation : {};
    return {
        type: value.type,
        angle: num(value.angle, 90, 0, 360),
        x: num(value.x, 50, 0, 100),
        y: num(value.y, 50, 0, 100),
        stops,
        animation: {
            enabled: animation.enabled === true,
            duration: num(animation.duration, DEFAULT_GRADIENT_DURATION, 0.5, 120),
            reverse: animation.reverse === true,
        },
    };
}

const fmt = (n) => String(Math.round(n * 100) / 100);

/** The CSS image for a gradient, or an empty string when there is none. */
export function gradientCss(value) {
    const g = normalizeGradient(value);
    if (!g) return '';
    const stops = g.stops.map(s => `${s.color} ${fmt(s.position)}%`).join(', ');
    if (g.type === 'radial') return `radial-gradient(circle at ${fmt(g.x)}% ${fmt(g.y)}%, ${stops})`;
    if (g.type === 'conic') return `conic-gradient(from ${fmt(g.angle)}deg at ${fmt(g.x)}% ${fmt(g.y)}%, ${stops})`;
    return `linear-gradient(${fmt(g.angle)}deg, ${stops})`;
}

/** A solid colour to fall back on: the first stop. */
export function gradientFallback(value) {
    return normalizeGradient(value)?.stops[0]?.color || '';
}

/* ---- readable text ---- */

/** The contrast painted chat text is brought up to (WCAG's figure for normal text). */
export const TEXT_CONTRAST = 4.5;
const channels = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const light = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = (rgb) => 0.2126 * light(rgb[0]) + 0.7152 * light(rgb[1]) + 0.0722 * light(rgb[2]);

/** How well two #rrggbb colours stand apart, 1 to 21. */
export function contrastOf(a, b) {
    const [hi, lo] = [luminance(channels(a)), luminance(channels(b))].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** [hue 0-360, saturation 0-1, lightness 0-1] of r, g, b. */
function toHsl(rgb) {
    const [r, g, b] = rgb.map(c => c / 255);
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
    if (!d) return [0, 0, l];
    const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    return `#${[0, 8, 4].map(n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('')}`;
}

/** The colour made lighter (darker on a light background), hue and strength kept, only as far as it takes to be read on `bg`. */
export function readableColor(hex, bg = '#1e1e1e', min = TEXT_CONTRAST) {
    if (!HEX.test(String(hex)) || !HEX.test(String(bg)) || contrastOf(hex, bg) >= min) return hex;
    const end = contrastOf('#ffffff', bg) >= contrastOf('#000000', bg) ? 1 : 0;
    const [h, s, l] = toHsl(channels(hex));
    for (let step = 1; step < 100; step++) {
        const lit = fromHsl(h, s, l + (end - l) * step / 100);
        if (contrastOf(lit, bg) >= min) return lit;
    }
    return end ? '#ffffff' : '#000000';
}

const RGB = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/;
const hexOf = (m) => `#${[m[1], m[2], m[3]].map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}`;

/**
 * What a theme puts behind the chat's words, as a colour. On a theme so see-through that its colours say nothing, the
 * wallpaper shows; then its text colour tells: light words are meant for a dark picture, dark words for a light one.
 * @param {(name: string) => string} read a theme variable's value
 */
export function backdropFrom(read) {
    for (const name of ['--SmartThemeBotMesBlurTintColor', '--SmartThemeChatTintColor', '--SmartThemeBlurTintColor']) {
        const m = String(read(name) || '').match(RGB);
        if (m && Number(m[4] ?? 1) >= 0.3) return hexOf(m);
    }
    const words = String(read('--SmartThemeBodyColor') || '').match(RGB);
    return words && contrastOf(hexOf(words), '#ffffff') > contrastOf(hexOf(words), '#000000') ? '#e6e6e6' : '#1e1e1e';
}

/** `over` laid on `under`, `share` (0 to 1) of it showing. Anything that is no #rrggbb leaves `under` as it is. */
export function mixColors(under, over, share) {
    if (!/^#[0-9a-f]{6}$/i.test(String(under)) || !/^#[0-9a-f]{6}$/i.test(String(over))) return under;
    const at = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return `#${[0, 1, 2].map(i => Math.round(at(under, i) * (1 - share) + at(over, i) * share).toString(16).padStart(2, '0')).join('')}`;
}

/** A gradient for painting words with: the stops too close to the background are moved until they can be read. The saved one is not touched. */
export function readableGradient(value, bg = '#1e1e1e', min = TEXT_CONTRAST) {
    const g = normalizeGradient(value);
    return g ? { ...g, stops: g.stops.map(s => ({ ...s, color: readableColor(s.color, bg, min) })) } : null;
}

// name: [type, angle, x, y, [[colour, position], ...], [animated, seconds, reverse]]
const PRESET_TABLE = {
    'sunset-ribbon': ['linear', 112, 50, 50, [['#ff6b6b', 0], ['#ff9f43', 34], ['#feca57', 67], ['#ee5a6f', 100]], [false, 8, false]],
    'aurora-drift': ['linear', 137.5, 50, 50, [['#5ee7df', 0], ['#7b61ff', 24], ['#b56cff', 50], ['#ff6ec7', 76], ['#5ee7df', 100]], [true, 10, true]],
    'moonlit-focus': ['radial', 90, 38, 30, [['#dbeafe', 0], ['#818cf8', 55], ['#312e81', 100]], [false, 8, false]],
    'ember-halo': ['radial', 90, 50, 55, [['#fde68a', 0], ['#fb923c', 42], ['#dc2626', 72], ['#450a0a', 100]], [true, 14, false]],
    'ocean-current': ['linear', 125, 50, 50, [['#67e8f9', 0], ['#22d3ee', 28], ['#2563eb', 66], ['#1e3a8a', 100]], [true, 12, true]],
    'forest-canopy': ['radial', 90, 42, 28, [['#d9f99d', 0], ['#4ade80', 38], ['#15803d', 70], ['#14532d', 100]], [false, 8, false]],
    'rose-gold': ['linear', 102, 50, 50, [['#fdf2f8', 0], ['#f9a8d4', 32], ['#d4a373', 68], ['#9f1239', 100]], [false, 8, false]],
    'cyber-pulse': ['linear', 145, 50, 50, [['#00f5d4', 0], ['#00bbf9', 24], ['#9b5de5', 50], ['#f15bb5', 76], ['#fee440', 100]], [true, 7, false]],
    'lavender-dusk': ['linear', 118, 50, 50, [['#ede9fe', 0], ['#c4b5fd', 34], ['#8b5cf6', 68], ['#4c1d95', 100]], [false, 8, false]],
    'citrus-bloom': ['radial', 90, 36, 34, [['#fef08a', 0], ['#facc15', 32], ['#f97316', 68], ['#ef4444', 100]], [true, 9, true]],
    'glacier-prism': ['linear', 72, 50, 50, [['#ecfeff', 0], ['#a5f3fc', 24], ['#67e8f9', 48], ['#38bdf8', 74], ['#6366f1', 100]], [false, 8, false]],
    'royal-velvet': ['radial', 90, 46, 35, [['#f5d0fe', 0], ['#d946ef', 40], ['#7e22ce', 72], ['#3b0764', 100]], [false, 8, false]],
    'cherry-cola': ['linear', 155, 50, 50, [['#fecdd3', 0], ['#fb7185', 35], ['#be123c', 70], ['#4c0519', 100]], [false, 8, false]],
    'desert-sky': ['linear', 128, 50, 50, [['#fde68a', 0], ['#fb923c', 34], ['#e879f9', 66], ['#7c3aed', 100]], [true, 16, false]],
    'mint-shadow': ['radial', 90, 32, 30, [['#d1fae5', 0], ['#6ee7b7', 36], ['#0f766e', 70], ['#134e4a', 100]], [true, 13, true]],
};

/** The shipped gradients, by name. */
export const GRADIENT_PRESETS = Object.freeze(Object.fromEntries(Object.entries(PRESET_TABLE).map(([name, row]) => {
    const [type, angle, x, y, stops, [enabled, duration, reverse]] = row;
    return [name, Object.freeze(normalizeGradient({
        type, angle, x, y,
        stops: stops.map(([color, position]) => ({ color, position })),
        animation: { enabled, duration, reverse },
    }))];
})));

export const GRADIENT_PRESET_NAMES = Object.freeze(Object.keys(GRADIENT_PRESETS));

/** A copy of a named preset the caller can edit, or null. */
export function presetGradient(name) {
    const preset = GRADIENT_PRESETS[name];
    return preset ? structuredClone(preset) : null;
}

/**
 * The old two-colour "Gradient dialogue text" setting (colorGradient with a text colour and a second colour) as a
 * gradient, so a character who had it keeps the same look. Null when it was not on or has no usable colours.
 */
export function legacyGradient(char) {
    if (!char || char.colorGradient !== true) return null;
    const from = HEX.test(String(char.colorText || '')) ? char.colorText : (HEX.test(String(char.color || '')) ? char.color : '');
    const to = HEX.test(String(char.colorText2 || '')) ? char.colorText2 : from;
    if (!from) return null;
    return normalizeGradient({ type: 'linear', angle: 90, stops: [{ color: from, position: 0 }, { color: to, position: 100 }] });
}

/** A plain two-colour gradient to start from. */
export function defaultGradient(color = '#d9b45a') {
    return normalizeGradient({
        type: 'linear', angle: 90,
        stops: [{ color: HEX.test(color) ? color : '#d9b45a', position: 0 }, { color: '#ffffff', position: 100 }],
    });
}
