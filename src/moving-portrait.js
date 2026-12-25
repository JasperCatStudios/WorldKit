import { framePortrait, readMovingPack } from './moving-portrait-core.js';

/**
 * Draws a moving portrait (fork): it breathes, blinks, sways, its hair follows, its mouth moves while it talks, and its face changes.
 *
 * There are two kinds of file (see moving-portrait-core.js): layers cut by hand, where the hair swings by itself, and whole pictures,
 * which breathe, sway a little and change from one to the next. Each picture lies on a net of small squares, and every movement is a small push on the points of that net (WebGL). The drawing
 * stops by itself when the canvas leaves the page. The file and its checks are in moving-portrait-core.js.
 */

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
const wave = (t, ...f) => f.reduce((s, [speed, size, shift]) => s + Math.sin(t * speed + shift) * size, 0);

/** url -> its checked file, the one used last at the end. A whole scene stands beside the chat, so a few are kept. */
const kept = new Map();
const KEPT_MAX = 8;

/** Fetches and checks a moving portrait file. The last few are kept, so opening the table again does not fetch them again. */
export async function loadMovingPack(url) {
    if (kept.has(url)) {
        const pack = kept.get(url);
        kept.delete(url);
        kept.set(url, pack);
        return pack;
    }
    // Only this SillyTavern's own files.
    const at = new URL(url, location.href);
    if (at.origin !== location.origin) throw new Error('A moving portrait must be a file on this SillyTavern.');
    const response = await fetch(at);
    if (!response.ok) throw new Error(`The moving portrait could not be read (HTTP ${response.status}).`);
    const pack = readMovingPack(await response.json());
    kept.set(url, pack);
    if (kept.size > KEPT_MAX) kept.delete(kept.keys().next().value);
    return pack;
}

/**
 * @param {{ rig: object, img: Record<string,string> }} pack from loadMovingPack or readMovingPack
 * @param {{ label?: string, still?: boolean, uncut?: boolean }} [options] still: hold it still except for the mouth and the faces
 *   (reduced motion); uncut: show the whole picture, for a place that has its shape, instead of framing the head
 * @returns {Promise<{ el: HTMLCanvasElement, names: string[], face: (name: string) => void, talk: (on: boolean) => void, start: () => void, stop: () => void }>}
 */
export async function createMovingPortrait(pack, { label = '', still = matchMedia('(prefers-reduced-motion: reduce)').matches, uncut = false } = {}) {
    const { rig, img } = pack;
    const whole = pack.kind === 'pictures';
    const M = rig.motion;
    const W = whole ? rig.width : rig.size;
    const H = whole ? rig.height : rig.size;
    const pictures = await Promise.all(Object.entries(img).map(async ([name, src]) => { const i = new Image(); i.src = src; await i.decode(); return [name, i]; }));

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true });
    if (!gl) throw new Error('This browser cannot draw a moving portrait.');

    const shader = (type, source) => {
        const o = gl.createShader(type);
        gl.shaderSource(o, source);
        gl.compileShader(o);
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader');
        return o;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec2 p,u;uniform vec4 w;varying vec2 v;void main(){v=u;gl_Position=vec4((p.x-w.x)/w.z*2.-1.,1.-(p.y-w.y)/w.w*2.,0.,1.);}'));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v;uniform sampler2D t;uniform float a;void main(){gl_FragColor=texture2D(t,v)*a;}'));
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // The part of the picture that is shown.
    const look = ({ x, y, w, h }) => gl.uniform4f(gl.getUniformLocation(program, 'w'), x, y, w, h);
    look({ x: 0, y: 0, w: W, h: H });
    const alphaAt = gl.getUniformLocation(program, 'a');
    const pointAt = gl.getAttribLocation(program, 'p');
    const uvAt = gl.getAttribLocation(program, 'u');
    gl.enableVertexAttribArray(pointAt);
    gl.enableVertexAttribArray(uvAt);

    /** A picture on a net of small squares, so it can bend. */
    const sheet = (image, [x0, y0, x1, y1], step) => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        const nx = Math.ceil((x1 - x0) / step), ny = Math.ceil((y1 - y0) / step), at = [], uv = [], ix = [];
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { at.push(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny); uv.push(i / nx, j / ny); }
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
        const buffer = (kind, data) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };
        return { tex, at, now: new Float32Array(at.length), p: gl.createBuffer(), u: buffer(gl.ARRAY_BUFFER, new Float32Array(uv)), i: buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix)), n: ix.length };
    };
    // The net is kept under 65536 points whatever the size of the picture.
    const full = [0, 0, W, H];
    const sheets = {};
    for (const [name, image] of pictures) {
        const [part, face] = name.split('-');
        const box = whole ? (part === 'face' ? full : rig.faces[face][part]) : name.startsWith('face') ? rig.face : name.startsWith('eyes') ? rig.eyes : name.startsWith('mouth') ? rig.mouth : full;
        sheets[name] = sheet(image, box, Math.max(W, H) / (box === full ? 60 : 90));
    }
    const draw = (s, bend, alpha = 1) => {
        if (alpha <= 0) return;
        for (let k = 0; k < s.at.length; k += 2) { const q = bend(s.at[k], s.at[k + 1]); s.now[k] = q[0]; s.now[k + 1] = q[1]; }
        gl.bindTexture(gl.TEXTURE_2D, s.tex);
        gl.uniform1f(alphaAt, alpha);
        gl.bindBuffer(gl.ARRAY_BUFFER, s.p);
        gl.bufferData(gl.ARRAY_BUFFER, s.now, gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(pointAt, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, s.u);
        gl.vertexAttribPointer(uvAt, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.i);
        gl.drawElements(gl.TRIANGLES, s.n, gl.UNSIGNED_SHORT, 0);
    };

    /* ---- how it moves: everything is a small push on a point of the picture ---- */
    const pose = { breath: 0, lean: 0, turn: 0, nod: 0, tilt: 0, hair: 0, wisp: 0 };
    /** Breathing lifts the shoulders and widens the chest; a lean carries everything above the waist. */
    const body = (x, y) => {
        const up = ease((W - y) / M.rise), chest = Math.exp(-(((y - M.chest[1]) / M.chest[2]) ** 2));
        return [x + pose.lean * 7 * up + (x - M.chest[0]) * 0.007 * pose.breath * chest, y - pose.breath * 5 * up];
    };
    /** The head tips about the neck. The nose is nearer than the ears, so a turn moves it further. */
    const head = (x, y) => {
        const near = Math.max(0, 1 - ((x - M.nose[0]) / M.nose[2]) ** 2 - ((y - M.nose[1]) / M.nose[3]) ** 2);
        const far = Math.max(0, 1 - Math.hypot(x - M.back[0], y - M.back[1]) / M.back[2]);
        const wisp = M.wisps.reduce((s, [wx, ww, wy, wh]) => s + ease((x - wx) / ww) * ease((y - wy) / wh), 0);
        x += pose.turn * (3 + 7 * near - 4 * far) + pose.wisp * 9 * wisp;
        y += pose.nod * (2 + 6 * near - 3 * far);
        const a = pose.tilt * 0.03, dx = x - M.neck[0], dy = y - M.neck[1];
        return body(M.neck[0] + dx * Math.cos(a) - dy * Math.sin(a), M.neck[1] + dx * Math.sin(a) + dy * Math.cos(a));
    };
    /** Loose hair hangs from the hairline: the further down, the more it swings. */
    const hair = (x, y) => {
        const w = clamp((y - M.hair[0]) / M.hair[1]) ** 1.7, q = head(x, y);
        return [q[0] + pose.hair * 11 * w, q[1] - Math.abs(pose.hair) * 1.5 * w];
    };

    /* ---- the same for whole pictures: gentler, since nothing can come loose from anything else ---- */
    const unit = whole ? rig.head[2] / 300 : 1;
    const figure = (x, y) => {
        const up = ease((M.still - y) / Math.max(M.still - M.neck[1], 1));
        const chest = Math.exp(-(((y - M.chest[1]) / M.chest[2]) ** 2) - ((x - M.chest[0]) / (M.chest[2] * 2.2)) ** 2);
        const headed = 1 - ease((y - M.neck[1]) / (M.neck[2] - M.neck[1]));
        const a = pose.tilt * 0.016 * headed, dx = x - M.neck[0], dy = y - M.neck[2];
        return [
            M.neck[0] + dx * Math.cos(a) - dy * Math.sin(a) + pose.lean * 5 * unit * up + pose.turn * 3 * unit * headed + dx * 0.012 * pose.breath * chest,
            M.neck[2] + dx * Math.sin(a) + dy * Math.cos(a) - pose.breath * 5 * unit * up + pose.nod * 3 * unit * headed,
        ];
    };

    const first = rig.names.includes('Neutral') ? 'Neutral' : rig.names[0];
    const show = { face: first, from: first, at: -9, talk: false, blinkAt: 1.6, twice: false, mouth: 0, mouthAt: 0, hairV: 0, wispV: 0, was: 0 };
    const on = still ? 0 : 1;
    let clock = 0;
    const step = (t, dt) => {
        const talk = show.talk ? 1 : 0, k = 1 - Math.exp(-dt * 5);
        const want = {
            breath: on * (0.5 + 0.5 * Math.sin(t * 1.55 - 1.2)),
            lean: on * wave(t, [0.37, 0.6, 0], [0.61, 0.4, 2]),
            turn: on * wave(t, [0.43, 0.55, 1], [0.79, 0.3, 4]),
            nod: on * (wave(t, [0.53, 0.4, 3], [1.55, 0.15, 0]) + talk * wave(t, [3.1, 0.3, 0], [4.7, 0.2, 1])),
            tilt: on * (wave(t, [0.31, 0.6, 2], [0.71, 0.3, 5]) + talk * wave(t, [1.9, 0.25, 0])),
        };
        for (const n in want) pose[n] += (want[n] - pose[n]) * k;
        // Hair is a soft spring: it lags behind the head and overshoots a little, with a light draught.
        const sway = pose.turn + pose.tilt * 1.6 + pose.lean;
        const drag = clamp(-(sway - show.was) / Math.max(dt, 0.008) * 0.5, -1, 1);
        show.was = sway;
        const air = on * wave(t, [0.9, 0.35, 0], [1.7, 0.2, 2], [2.9, 0.08, 1]);
        for (const [n, v, stiff, gust] of [['hair', 'hairV', 26, 0], ['wisp', 'wispV', 34, on * 0.2 * Math.sin(t * 1.3 + 0.4)]]) {
            show[v] += ((drag + air + gust - pose[n]) * stiff - show[v] * 5) * dt;
            pose[n] += show[v] * dt;
        }
    };
    const eyes = (t) => {
        if (!on) return 0;
        const b = t - show.blinkAt;
        if (b < 0) return 0;
        if (b < 0.045) return 1;
        if (b < 0.125) return 2;
        if (b < 0.19) return 1;
        show.twice = !show.twice && Math.random() < 0.18;
        show.blinkAt = t + (show.twice ? 0.12 : 1.8 + Math.random() * 3.6);
        return 0;
    };
    const mouth = (t) => {
        if (!show.talk) return 0;
        if (t > show.mouthAt) {
            const rest = Math.random() < 0.09;
            const next = [0, 1, 2, 1].filter(n => n !== show.mouth);
            show.mouth = rest ? 0 : next[Math.floor(Math.random() * next.length)];
            show.mouthAt = t + (rest ? 0.35 : 0.075 + Math.random() * 0.075);
        }
        return show.mouth;
    };
    const frame = (dt) => {
        dt = Math.min(dt, 0.05);
        clock += dt;
        for (let i = 0; i < 2; i++) step(clock, dt / 2);
        const e = eyes(clock), m = mouth(clock), mix = ease((clock - show.at) / 0.22), now = show.face;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (whole) {
            if (mix < 1) {
                // Added together, so the change is even and an arm that moved fades instead of vanishing.
                gl.blendFunc(gl.ONE, gl.ONE);
                draw(sheets[`face-${show.from}`], figure, 1 - mix);
                draw(sheets[`face-${now}`], figure, mix);
                gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                return;
            }
            draw(sheets[`face-${now}`], figure);
            if (e && rig.faces[now].eyes) draw(sheets[`eyes-${now}-${e}`], figure);
            if (m && rig.faces[now].mouth) draw(sheets[`mouth-${now}-${m}`], figure);
            return;
        }
        draw(sheets.body, body);
        draw(sheets.head, head);
        if (mix < 1) draw(sheets[`face-${show.from}`], head);
        draw(sheets[`face-${now}`], head, mix);
        if (e) draw(sheets[`eyes-${now}-${e}`], head);
        if (m) draw(sheets[`mouth-${now}-${m}`], head);
        draw(sheets.strands, hair);
    };

    let running = false;
    let gone = false;
    const stop = () => {
        running = false;
        if (gone) return;
        gone = true;
        // A phone allows only a few of these at once, so it is given back rather than left for later.
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
    canvas.addEventListener('webglcontextlost', () => { running = false; });
    return {
        el: canvas,
        names: rig.names,
        face(name) {
            if (name === show.face || !rig.names.includes(name)) return;
            show.from = show.face;
            show.face = name;
            show.at = clock;
            // A blink hides the change. Whole pictures fade instead.
            if (on && whole) show.blinkAt = Math.max(show.blinkAt, clock + 0.8);
            else if (on) { show.blinkAt = clock; show.twice = true; }
        },
        talk(speaking) { show.talk = Boolean(speaking); },
        /** Draws from now on, until it is stopped or taken off the page. Put it on the page first. */
        start() {
            if (running || gone) return;
            running = true;
            // No sharper than it is shown, for the phone's sake. Whole pictures are framed for the space they have, again when it changes.
            let had = '';
            const fit = () => {
                const width = canvas.clientWidth, height = canvas.clientHeight, size = `${width}x${height}`;
                if (size === had || !width || !height) return;
                had = size;
                const sharp = Math.min(2, window.devicePixelRatio || 1);
                if (whole) {
                    const k = Math.min(sharp, 1600 / Math.max(width, height));
                    canvas.width = Math.max(1, Math.round(width * k));
                    canvas.height = Math.max(1, Math.round(height * k));
                    if (!uncut) look(framePortrait(rig, width, height));
                } else canvas.width = canvas.height = clamp(Math.round(Math.max(width, height) * sharp), 256, W);
            };
            fit();
            frame(0);
            let last = performance.now();
            const tick = (now) => {
                if (!running) return;
                if (!canvas.isConnected) { stop(); return; }
                // A blink looks the same at sixty: on a 120 Hz phone every other frame is left out.
                if (now - last < 10) { requestAnimationFrame(tick); return; }
                if (canvas.offsetParent) { fit(); frame((now - last) / 1000 || 0); }
                last = now;
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        },
        stop,
    };
}
