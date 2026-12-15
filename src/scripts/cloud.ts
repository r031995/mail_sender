// One engine for every point cloud on the site: canvas 2D, no WebGL, one requestAnimationFrame
// loop shared by all canvases. A cloud draws only while it is on screen and the tab is visible;
// under prefers-reduced-motion it draws one still frame with the sweep stopped mid-scene.
// Markup: <div data-cloud="pc"><canvas aria-hidden="true"></canvas></div>
//   data-cloud-tilt   the pointer tilts the view a few degrees (fine pointers only)
//   data-cloud-max    point cap for this canvas
//   data-cloud-zoom   fit multiplier for this canvas (small, wide frames want more)
// Layer switches: <input type="checkbox" data-layer="4" data-cloud-for="<id of the cloud element>">
import { scenes } from './cloud-scenes';
import type { Scene } from './cloud-build';

type Inst = {
  el: HTMLElement; cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D; sc: Scene;
  idx: Uint32Array; w: number; h: number; dpr: number;
  sx: Float32Array; sy: Float32Array; ss: Float32Array; bk: Uint8Array; order: Uint32Array;
  hidden: boolean[]; tilt: boolean; tx: number; ty: number; ttx: number; tty: number;
  max: number; zoom: number; seen: boolean; co: HTMLElement | null;
};

const NB = 28;            // steel buckets: paper to the brightest point
const NF = 4;             // lime buckets for found points
const CAM = 3.4;          // camera distance in scene radii
const cache = new Map<string, Scene>();
const insts: Inst[] = [];
const visible = new Set<Inst>();
let palette: string[] = [];
let raf = 0;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(pointer: fine)');

/** Resolve a token to rgb through a 1x1 canvas, so the page's oklch tokens stay the only source. */
function rgbOf(token: string): number[] {
  const v = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const c = document.createElement('canvas'); c.width = c.height = 1;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = v; x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}
function buildPalette() {
  const paper = rgbOf('--color-paper'), lo = rgbOf('--point-lo'), mid = rgbOf('--point-mid'), hi = rgbOf('--point-hi');
  const lime = rgbOf('--color-accent');
  const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
  const out: string[] = [];
  for (let i = 0; i < NB; i++) {
    const t = i / (NB - 1);
    out.push(t < 0.3 ? mix(paper, lo, t / 0.3) : t < 0.68 ? mix(lo, mid, (t - 0.3) / 0.38) : mix(mid, hi, (t - 0.68) / 0.32));
  }
  for (let i = 0; i < NF; i++) out.push(mix(paper, lime, 0.45 + (0.55 * i) / (NF - 1)));
  palette = out;
}

function sceneFor(key: string) {
  let s = cache.get(key);
  if (!s) { const make = scenes[key]; if (!make) return null; s = make(); cache.set(key, s); }
  return s;
}

/** Pick an evenly spread subset of the scene when the canvas is small: a phone never draws more than it needs. */
function subset(sc: Scene, cap: number) {
  if (sc.n <= cap) return Uint32Array.from({ length: sc.n }, (_, i) => i);
  // one point from each window of the set, at a golden-ratio offset, so regular grids do not alias into stripes
  const out = new Uint32Array(cap), step = sc.n / cap;
  for (let i = 0; i < cap; i++) out[i] = Math.min(sc.n - 1, Math.floor((i + ((i * 0.6180339887) % 1)) * step));
  return out;
}

function size(it: Inst) {
  const r = it.el.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (w === it.w && h === it.h && dpr === it.dpr) return false;
  it.w = w; it.h = h; it.dpr = dpr; it.cv.width = w; it.cv.height = h;
  // the cap follows the area in CSS pixels: about one point per 22 px², never past the canvas's own cap
  const cap = Math.max(900, Math.min(it.max, Math.round((r.width * r.height) / 22)));
  it.idx = subset(it.sc, cap);
  const n = it.idx.length;
  it.sx = new Float32Array(n); it.sy = new Float32Array(n); it.ss = new Float32Array(n); it.bk = new Uint8Array(n); it.order = new Uint32Array(n);
  return true;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function draw(it: Inst, t: number, still: boolean) {
  const { sc, ctx, w, h, idx } = it, cfg = sc.cfg, p = sc.p;
  if (sc.dyn) sc.dyn(still ? 5 : t, p);
  const yaw = (still ? cfg.yaw0 : cfg.spin ? cfg.yaw0 + (t / cfg.spin) * Math.PI * 2 : cfg.yaw0 + (cfg.swing || 0.5) * Math.sin((t / (cfg.period || 20)) * Math.PI * 2)) + it.tx;
  const pitch = cfg.elev + it.ty;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ce = Math.cos(pitch), se = Math.sin(pitch);
  const F = CAM * cfg.zoom * it.zoom * Math.min(w * 0.5, h * 0.5 * (cfg.fitH || 1));
  const ox = w / 2, oy = h / 2;
  // the sweep: crosses the object every seven seconds, eased, then rests
  const ph = (t % 7) / 7;
  const sweep = still ? 0 : ph < 0.78 ? -1.15 + 2.3 * ease(ph / 0.78) : 9;
  const ax = cfg.sweep === 'x' ? 0 : cfg.sweep === 'y' ? 1 : 2;
  const SW = 0.14;
  const invH = 1 / (sc.ymax - sc.ymin || 1);
  const base = (cfg.size || 1.4) * it.dpr;
  const hid = it.hidden, g = sc.g, f = sc.f, gain = cfg.gain || 1;
  const counts = new Uint32Array(NB + NF);
  let m = 0;
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    if (hid[g[i]]) continue;
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
    const y2 = y * ce - z1 * se, z2 = y * se + z1 * ce;
    const depth = CAM - z2;
    const s = F / depth;
    const px = ox + x1 * s, py = oy - y2 * s;
    if (px < -4 || py < -4 || px > w + 4 || py > h + 4) continue;
    const near = Math.min(1, Math.max(0, (CAM + 1 - depth) / 2));     // 0 far, 1 near
    const d = Math.abs(p[i * 3 + ax] - sweep);
    const lift = d < SW ? 1 - d / SW : 0;
    let b: number;
    if (f[i]) {
      b = NB + Math.min(NF - 1, Math.round((0.45 + 0.35 * near + 0.4 * lift) * (NF - 1)));
    } else {
      const hgt = (y - sc.ymin) * invH;
      let L = Math.min(0.92, (0.5 + 0.42 * hgt) * (0.62 + 0.38 * near) * gain);
      L += lift * lift * (1 - L);
      b = Math.min(NB - 1, Math.max(1, Math.round(L * (NB - 1))));
    }
    it.sx[m] = px; it.sy[m] = py; it.ss[m] = Math.max(0.7 * it.dpr, base * (CAM / depth)); it.bk[m] = b;
    counts[b]++; m++;
  }
  // the callout follows its anchor point
  if (it.co && sc.anchor) {
    const [x, y, z] = sc.anchor;
    const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
    const y2 = y * ce - z1 * se, z2 = y * se + z1 * ce;
    const s = F / (CAM - z2);
    it.co.style.transform = `translate(${(ox + x1 * s) / it.dpr}px, ${(oy - y2 * s) / it.dpr}px)`;
    it.co.classList.add('is-placed');
  }
  // counting sort by bucket: one fillStyle per bucket, dim first so bright points sit on top
  const starts = new Uint32Array(NB + NF);
  for (let b = 1; b < NB + NF; b++) starts[b] = starts[b - 1] + counts[b - 1];
  const pos = starts.slice();
  for (let k = 0; k < m; k++) it.order[pos[it.bk[k]]++] = k;
  ctx.clearRect(0, 0, w, h);
  for (let b = 0; b < NB + NF; b++) {
    if (!counts[b]) continue;
    ctx.fillStyle = palette[b];
    const end = starts[b] + counts[b];
    for (let o = starts[b]; o < end; o++) {
      const k = it.order[o], s = it.ss[k];
      ctx.fillRect(it.sx[k] - s / 2, it.sy[k] - s / 2, s, s);
    }
  }
}

function frame(now: number) {
  raf = 0;
  const t = now / 1000;
  for (const it of visible) {
    it.tx += (it.ttx - it.tx) * 0.06; it.ty += (it.tty - it.ty) * 0.06;
    draw(it, t, false);
  }
  schedule();
}
function schedule() {
  if (!raf && !reduce.matches && !document.hidden && visible.size) raf = requestAnimationFrame(frame);
}
function still(it: Inst) { if (it.seen) draw(it, 0, true); }
function redrawStill() { if (reduce.matches) for (const it of insts) still(it); }

export function clouds() {
  const els = Array.from(document.querySelectorAll<HTMLElement>('[data-cloud]'));
  if (!els.length) return;
  buildPalette();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const it = insts.find((x) => x.el === e.target);
      if (!it) continue;
      if (e.isIntersecting) {
        if (!it.seen) { it.seen = true; size(it); }
        visible.add(it);
        if (reduce.matches) still(it);
      } else visible.delete(it);
    }
    schedule();
  }, { rootMargin: '120px 0px' });
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const it = insts.find((x) => x.el === e.target);
      if (it?.seen && size(it) && (reduce.matches || !visible.has(it))) still(it);
    }
  });
  for (const el of els) {
    const cv = el.querySelector('canvas');
    const sc = sceneFor(el.dataset.cloud || '');
    if (!cv || !sc) continue;
    const ctx = cv.getContext('2d', { alpha: true });
    if (!ctx) continue;
    const it: Inst = {
      el, cv, ctx, sc, idx: new Uint32Array(0), w: 0, h: 0, dpr: 1,
      sx: new Float32Array(0), sy: new Float32Array(0), ss: new Float32Array(0), bk: new Uint8Array(0), order: new Uint32Array(0),
      hidden: new Array(8).fill(false), tilt: el.hasAttribute('data-cloud-tilt'), tx: 0, ty: 0, ttx: 0, tty: 0,
      max: Number(el.dataset.cloudMax) || 6000, zoom: Number(el.dataset.cloudZoom) || 1, seen: false, co: el.querySelector<HTMLElement>('[data-cloud-callout]'),
    };
    insts.push(it);
    el.classList.add('is-live');
    io.observe(el); ro.observe(el);
    if (it.tilt) {
      el.addEventListener('pointermove', (e) => {
        if (!fine.matches || reduce.matches) return;
        const r = el.getBoundingClientRect();
        it.ttx = ((e.clientX - r.left) / r.width - 0.5) * 0.12;
        it.tty = ((e.clientY - r.top) / r.height - 0.5) * 0.06;
      });
      el.addEventListener('pointerleave', () => { it.ttx = 0; it.tty = 0; });
    }
  }
  // layer switches recolour the cloud they name: off hides that group of points
  document.querySelectorAll<HTMLInputElement>('input[data-layer]').forEach((sw) => {
    const apply = () => {
      const it = insts.find((x) => x.el.id === sw.dataset.cloudFor);
      if (!it) return;
      it.hidden[Number(sw.dataset.layer)] = !sw.checked;
      if (reduce.matches || !visible.has(it)) still(it);
    };
    sw.addEventListener('change', apply); apply();
  });
  document.addEventListener('visibilitychange', schedule);
  reduce.addEventListener('change', () => { redrawStill(); schedule(); });
  schedule();
}
