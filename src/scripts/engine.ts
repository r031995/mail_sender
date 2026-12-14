// Vector scene engine: crisp canvas line-art at device pixel ratio.
// One shared rAF loop, only scenes on screen are drawn, paused in background tabs,
// a single still frame under prefers-reduced-motion.

export type Pal = {
  bg: string; panel: string; line: string; line2: string; grid: string;
  fg: string; muted: string; dim: string; acc: string; accSoft: string; warm: string; hot: string;
};

export type Frame = {
  d: Draw; t: number; dt: number; W: number; H: number; c: Pal;
  px: number; py: number; // pointer, -1..1 eased, 0 when away
};

export type Scene = { w: number; h: number; still?: number; draw(f: Frame): void };

const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
export const easeIO = (k: number) => { k = clamp(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
/** 0..1 window of t inside [a,b] */
export const win = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** deterministic noise 0..1 */
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export class Draw {
  fs = 1;
  constructor(public g: CanvasRenderingContext2D, public c: Pal) {}
  set(stroke?: string | null, fill?: string | null, w = 1) {
    const g = this.g; if (stroke) g.strokeStyle = stroke; if (fill) g.fillStyle = fill; g.lineWidth = w; return this;
  }
  line(x1: number, y1: number, x2: number, y2: number, col = this.c.line2, w = 1, dash?: number[], off = 0) {
    const g = this.g; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
    g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.lineDashOffset = off; g.stroke(); g.setLineDash([]);
  }
  poly(pts: number[], col: string | null = this.c.line2, w = 1, close = false, fill?: string, dash?: number[], off = 0) {
    const g = this.g; g.beginPath(); g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    if (close) g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (col) { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.lineDashOffset = off; g.stroke(); g.setLineDash([]); }
  }
  rect(x: number, y: number, w: number, h: number, r = 0, col: string | null = this.c.line2, fill?: string | null, lw = 1, dash?: number[]) {
    const g = this.g; g.beginPath(); g.roundRect(x, y, w, h, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (col) { g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); }
  }
  circ(x: number, y: number, r: number, col: string | null = this.c.line2, fill?: string | null, lw = 1, dash?: number[], off = 0) {
    const g = this.g; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (col) { g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []); g.lineDashOffset = off; g.stroke(); g.setLineDash([]); }
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, col = this.c.acc, lw = 1.5, cap: CanvasLineCap = 'round') {
    const g = this.g; g.beginPath(); g.arc(x, y, r, a0, a1); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = cap; g.stroke(); g.lineCap = 'butt';
  }
  dot(x: number, y: number, r = 2.5, col = this.c.acc, glow = 0) {
    const g = this.g; if (glow) { g.shadowColor = col; g.shadowBlur = glow; }
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = col; g.fill(); g.shadowBlur = 0;
  }
  text(s: string, x: number, y: number, col = this.c.muted, size = 11, align: CanvasTextAlign = 'left', weight = 400, mono = true) {
    const g = this.g;
    size *= this.fs;
    g.font = `${weight} ${size}px ${mono ? '"Geist Mono Variable", ui-monospace, monospace' : '"Geist Variable", system-ui, sans-serif'}`;
    g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
  }
  font(size = 11, weight = 400, mono = true) {
    this.g.font = `${weight} ${size * this.fs}px ${mono ? '"Geist Mono Variable", ui-monospace, monospace' : '"Geist Variable", system-ui, sans-serif'}`;
  }
  tw(s: string, size = 11, weight = 400) { this.font(size, weight); return this.g.measureText(s).width; }
  /** wrap text to a pixel width using real glyph metrics */
  wrap(s: string, maxW: number, size = 11) {
    this.font(size); const out: string[] = []; let line = '';
    for (const w of s.split(' ')) { const next = line ? line + ' ' + w : w; if (line && this.g.measureText(next).width > maxW) { out.push(line); line = w; } else line = next; }
    if (line) out.push(line); return out;
  }
  /** label with a leader line, like a technical drawing callout */
  callout(x: number, y: number, tx: number, ty: number, label: string, value?: string, col = this.c.muted, vcol = this.c.fg) {
    this.dot(x, y, 2, this.c.acc);
    const elbow = tx > x ? tx - 14 : tx + 14;
    this.poly([x, y, elbow, ty, tx, ty], this.c.line2, 1);
    const al: CanvasTextAlign = tx > x ? 'left' : 'right', o = tx > x ? 6 : -6;
    this.text(label, tx + o, ty - 7, col, 10, al);
    if (value) this.text(value, tx + o, ty + 7, vcol, 12, al, 500);
  }
  /** blueprint grid with fine dots at intersections */
  grid(W: number, H: number, step = 40) {
    const g = this.g; g.fillStyle = this.c.grid;
    for (let x = step; x < W; x += step) for (let y = step; y < H; y += step) g.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
  }
  /** corner crop marks for a frame */
  marks(x: number, y: number, w: number, h: number, s = 10, col = this.c.line2) {
    const p = [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const;
    for (const [a, b, sx, sy] of p) this.poly([a + s * sx, b, a, b, a, b + s * sy], col, 1);
  }
  /** axial fan: frame, spinning blades with motion trail, hub */
  fan(x: number, y: number, r: number, ang: number, rpmK = 1, frame = true, blades = 7) {
    const g = this.g, c = this.c;
    if (frame) {
      this.rect(x - r * 1.12, y - r * 1.12, r * 2.24, r * 2.24, r * 0.16, c.line2, c.panel);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.circ(x + sx * r * 0.94, y + sy * r * 0.94, r * 0.06, c.line2);
    }
    this.circ(x, y, r, c.line2, c.bg);
    g.save(); g.translate(x, y);
    const trails = rpmK > 0.4 ? 3 : 1;
    for (let k = trails - 1; k >= 0; k--) {
      g.save(); g.rotate(ang - k * 0.09 * rpmK);
      g.globalAlpha = k === 0 ? 1 : 0.18 / k;
      for (let i = 0; i < blades; i++) {
        g.save(); g.rotate((i / blades) * TAU);
        g.beginPath();
        g.moveTo(r * 0.28, -r * 0.08);
        g.bezierCurveTo(r * 0.55, -r * 0.34, r * 0.86, -r * 0.3, r * 0.93, -r * 0.06);
        g.bezierCurveTo(r * 0.8, r * 0.1, r * 0.5, r * 0.14, r * 0.28, r * 0.1);
        g.closePath();
        g.fillStyle = c.accSoft; g.fill();
        if (k === 0) { g.strokeStyle = c.acc; g.lineWidth = 1; g.stroke(); }
        g.restore();
      }
      g.restore();
    }
    g.restore(); g.globalAlpha = 1;
    this.circ(x, y, r * 0.3, c.acc, c.panel, 1);
    this.circ(x, y, r * 0.12, c.line2, null, 1);
  }
  /** a sparkline/graph from a function */
  graph(x: number, y: number, w: number, h: number, fn: (k: number) => number, upto = 1, col = this.c.acc, lw = 1.5, fill = true) {
    const g = this.g, n = Math.max(2, Math.floor(80 * upto));
    g.beginPath();
    for (let i = 0; i <= n; i++) { const k = (i / n) * upto; const v = fn(k); const px = x + k * w, py = y + h - v * h; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke();
    if (fill) {
      g.lineTo(x + upto * w, y + h); g.lineTo(x, y + h); g.closePath();
      const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, this.c.accSoft); gr.addColorStop(1, 'transparent');
      g.fillStyle = gr; g.fill();
    }
  }
  /** position along a polyline, k 0..1 */
  along(pts: number[], k: number): [number, number] {
    const seg: number[] = []; let total = 0;
    for (let i = 2; i < pts.length; i += 2) { const l = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]); seg.push(l); total += l; }
    let d = clamp(k) * total;
    for (let i = 0; i < seg.length; i++) {
      if (d <= seg[i] || i === seg.length - 1) { const q = seg[i] ? d / seg[i] : 0; return [lerp(pts[i * 2], pts[i * 2 + 2], q), lerp(pts[i * 2 + 1], pts[i * 2 + 3], q)]; }
      d -= seg[i];
    }
    return [pts[0], pts[1]];
  }
  /** animated flow along a polyline: dashed base + travelling packets */
  flow(pts: number[], t: number, speed = 0.25, n = 3, col = this.c.acc, base = this.c.line, size = 2.2) {
    this.poly(pts, base, 1, false, undefined, [2, 4]);
    for (let i = 0; i < n; i++) { const k = (t * speed + i / n) % 1; const [px, py] = this.along(pts, k); this.dot(px, py, size, col, 8); }
  }
}

function palette(): Pal {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return {
    bg: v('--bg'), panel: v('--panel'), line: v('--c-line'), line2: v('--c-line-2'), grid: v('--c-grid'),
    fg: v('--fg'), muted: v('--muted'), dim: v('--dim'), acc: v('--accent'), accSoft: v('--accent-soft'), warm: v('--warm'), hot: v('--hot'),
  };
}

type Live = { fs: number; el: HTMLCanvasElement; scene: Scene; g: CanvasRenderingContext2D; visible: boolean; W: number; H: number; px: number; py: number; tx: number; ty: number; t0: number };

export function mount(registry: Record<string, Scene>) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const c = palette();
  const live: Live[] = [];
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    const l = live.find((x) => x.el === e.target); if (l) l.visible = e.isIntersecting;
  }), { rootMargin: '80px' });

  const size = (l: Live) => {
    const r = l.el.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    l.el.width = Math.round(r.width * dpr); l.el.height = Math.round(r.height * dpr);
    const k = l.el.width / l.scene.w; l.W = l.scene.w; l.H = l.scene.h;
    l.fs = clamp((l.scene.w / Math.max(1, r.width)) * 0.92, 1, 1.3);
    l.g.setTransform(k, 0, 0, k, 0, 0);
  };
  const ro = new ResizeObserver((es) => es.forEach((e) => { const l = live.find((x) => x.el === e.target); if (l) { size(l); if (reduce.matches) paint(l, l.scene.still ?? 4); } }));

  document.querySelectorAll<HTMLCanvasElement>('canvas[data-scene]').forEach((el) => {
    const scene = registry[el.dataset.scene!]; if (!scene) return;
    el.style.aspectRatio = `${scene.w} / ${scene.h}`;
    const g = el.getContext('2d'); if (!g) return;
    const l: Live = { fs: 1, el, scene, g, visible: false, W: scene.w, H: scene.h, px: 0, py: 0, tx: 0, ty: 0, t0: performance.now() / 1000 - Number(el.dataset.offset || 0) };
    live.push(l); io.observe(el); ro.observe(el);
    // subtle pointer response, only for fine pointers
    if (matchMedia('(pointer: fine)').matches) {
      el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(); l.tx = ((e.clientX - r.left) / r.width) * 2 - 1; l.ty = ((e.clientY - r.top) / r.height) * 2 - 1; });
      el.addEventListener('pointerleave', () => { l.tx = 0; l.ty = 0; });
    }
  });

  const paint = (l: Live, t: number, dt = 1 / 60) => {
    const d = new Draw(l.g, c); d.fs = l.fs;
    l.g.save(); l.g.clearRect(0, 0, l.W, l.H);
    l.scene.draw({ d, t, dt, W: l.W, H: l.H, c, px: l.px, py: l.py });
    l.g.restore();
  };

  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!document.hidden && !reduce.matches) for (const l of live) {
      if (!l.visible) continue;
      l.px += (l.tx - l.px) * Math.min(1, dt * 6); l.py += (l.ty - l.py) * Math.min(1, dt * 6);
      paint(l, now / 1000 - l.t0, dt);
    }
    requestAnimationFrame(tick);
  };
  const start = () => {
    live.forEach((l) => { size(l); paint(l, l.scene.still ?? 4); });
    requestAnimationFrame(tick);
  };
  (document.fonts?.ready ?? Promise.resolve()).then(start);
  reduce.addEventListener('change', () => live.forEach((l) => paint(l, l.scene.still ?? 4)));
}

/** hex helpers for interpolated colours */
const hx = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const mix = (a: string, b: string, k: number, al = 1) => {
  const A = hx(a), B = hx(b); k = clamp(k);
  return `rgba(${Math.round(lerp(A[0], B[0], k))},${Math.round(lerp(A[1], B[1], k))},${Math.round(lerp(A[2], B[2], k))},${al})`;
};
export const alpha = (h: string, al: number) => { const A = hx(h); return `rgba(${A[0]},${A[1]},${A[2]},${al})`; };
