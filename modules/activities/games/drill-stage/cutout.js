/**
 * Cuts somebody out of the plain ground of their portrait (fork), for the drill where they stand close by. A portrait with a scene
 * behind the person cannot be cut, and is shown whole in a frame instead.
 */
const MAX = 480;
/** Which pixels are ground: a fill from the top and the sides over what looks like the corner. Pure, so it can be tested. */
export function groundOf(px, w, h) {
    const at = (x, y) => (y * w + x) * 4;
    const apart = (i, r, g, b) => Math.max(Math.abs(px[i] - r), Math.abs(px[i + 1] - g), Math.abs(px[i + 2] - b));
    const edge = [];
    for (let x = 0; x < w; x += 4) edge.push([x, 0]);
    for (let y = 0; y < h * 0.6; y += 4) edge.push([0, y], [w - 1, y]);
    const clear = edge.filter(([x, y]) => px[at(x, y) + 3] < 30).length;
    if (clear > edge.length * 0.5) return { plain: true, ground: null };
    const mid = [0, 1, 2].map(c => edge.map(([x, y]) => px[at(x, y) + c]).sort((a, b) => a - b)[edge.length >> 1]);
    const like = edge.filter(([x, y]) => apart(at(x, y), ...mid) < 22);
    if (like.length < edge.length * 0.72) return { plain: false, ground: null };
    const ground = new Uint8Array(w * h); const todo = like.map(([x, y]) => y * w + x);
    let n = 0;
    while (todo.length) {
        const i = todo.pop();
        if (ground[i] || apart(i * 4, ...mid) > 30) continue;
        ground[i] = 1; n++;
        const x = i % w;
        if (x) todo.push(i - 1); if (x < w - 1) todo.push(i + 1); if (i >= w) todo.push(i - w); if (i < w * (h - 1)) todo.push(i + w);
    }
    const share = n / (w * h);
    return share > 0.12 && share < 0.85 ? { plain: true, ground } : { plain: false, ground: null };
}
/** @returns {Promise<{ picture: CanvasImageSource & { width: number, height: number }, framed: boolean } | null>} */
export async function bustOf(url) {
    if (!url) return null;
    const img = new Image();
    const okay = await new Promise((done) => { img.onload = () => done(true); img.onerror = () => done(false); img.src = url; });
    if (!okay || !img.naturalWidth) return null;
    const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(img.naturalWidth * k)); canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    try {
        const data = g.getImageData(0, 0, canvas.width, canvas.height); const { width: w, height: h } = canvas;
        const { plain, ground } = groundOf(data.data, w, h);
        if (!plain) return { picture: canvas, framed: true };
        if (ground) {
            for (let i = 0; i < ground.length; i++) {
                // The line between person and ground is made soft, so no hard fringe shows.
                let near = ground[i] * 5; if (!ground[i]) { const x = i % w; near = (x ? ground[i - 1] : 0) + (x < w - 1 ? ground[i + 1] : 0) + (i >= w ? ground[i - w] : 0) + (i < w * (h - 1) ? ground[i + w] : 0); }
                data.data[i * 4 + 3] = near >= 5 ? 0 : Math.round(255 * (1 - near * 0.24));
            }
        }
        // The sides fade, where the portrait itself was cut.
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const f = Math.min(x, w - 1 - x) / (w * 0.09); if (f < 1) { const i = (y * w + x) * 4 + 3; data.data[i] = Math.round(data.data[i] * f); } }
        g.putImageData(data, 0, 0);
        return { picture: canvas, framed: false };
    } catch { return { picture: img, framed: true }; }
}
