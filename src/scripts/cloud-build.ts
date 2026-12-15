// Point-set builder: every scene is generated here from simple solids, sampled as points.
// Units are arbitrary (roughly centimetres); build() centres the set and scales it to radius 1.

export type Axis = 'x' | 'y' | 'z';
export type Dyn = (t: number, p: Float32Array) => void;
export type SceneCfg = {
  elev: number;        // camera pitch, radians (positive looks down)
  spin: number;        // seconds per revolution; 0 swings instead
  swing?: number;      // swing amplitude, radians
  period?: number;     // swing period, seconds
  yaw0: number;        // starting yaw
  sweep: Axis;         // axis the sweep plane travels along
  zoom: number;        // fit factor
  fitH?: number;       // how much taller than the canvas the set may fit (flat sets)
  size?: number;       // point size in CSS px at mid depth
  gain?: number;       // brightness multiplier for flat sets, where height alone leaves them dark
};
export type Scene = {
  p: Float32Array; g: Uint8Array; f: Uint8Array; n: number;
  ymin: number; ymax: number; cfg: SceneCfg; dyn?: Dyn;
  /** a point a callout leader is pinned to, in normalised scene space */
  anchor?: [number, number, number];
};

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class B {
  x: number[] = []; y: number[] = []; z: number[] = []; gs: number[] = []; fs: number[] = [];
  g = 0; f = 0; r: () => number;
  constructor(seed: number) { this.r = rng(seed); }
  /** current group and found flag for the points that follow */
  as(g: number, f = 0) { this.g = g; this.f = f; return this; }
  j(a: number) { return (this.r() - 0.5) * a; }
  pt(x: number, y: number, z: number) { this.x.push(x); this.y.push(y); this.z.push(z); this.gs.push(this.g); this.fs.push(this.f); }
  get n() { return this.x.length; }

  /** points along a segment, one every `step` units */
  seg(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, step = 0.6, jit = 0.06) {
    const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    const n = Math.max(2, Math.ceil(len / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.pt(x0 + (x1 - x0) * t + this.j(jit), y0 + (y1 - y0) * t + this.j(jit), z0 + (z1 - z0) * t + this.j(jit));
    }
  }
  /** the twelve edges of an axis-aligned box */
  edges(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, step = 0.6) {
    const s = (a: number[], b: number[]) => this.seg(a[0], a[1], a[2], b[0], b[1], b[2], step);
    s([x0, y0, z0], [x1, y0, z0]); s([x0, y1, z0], [x1, y1, z0]); s([x0, y0, z1], [x1, y0, z1]); s([x0, y1, z1], [x1, y1, z1]);
    s([x0, y0, z0], [x0, y1, z0]); s([x1, y0, z0], [x1, y1, z0]); s([x0, y0, z1], [x0, y1, z1]); s([x1, y0, z1], [x1, y1, z1]);
    s([x0, y0, z0], [x0, y0, z1]); s([x1, y0, z0], [x1, y0, z1]); s([x0, y1, z0], [x0, y1, z1]); s([x1, y1, z0], [x1, y1, z1]);
  }
  /** random points on a parallelogram o + s·u + t·v */
  quad(o: number[], u: number[], v: number[], n: number, jit = 0.05) {
    for (let i = 0; i < n; i++) {
      const s = this.r(), t = this.r();
      this.pt(o[0] + u[0] * s + v[0] * t + this.j(jit), o[1] + u[1] * s + v[1] * t + this.j(jit), o[2] + u[2] * s + v[2] * t + this.j(jit));
    }
  }
  /** a regular, slightly jittered grid on a parallelogram: reads as a scanned surface */
  grid(o: number[], u: number[], v: number[], nu: number, nv: number, jit = 0.25) {
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
      const s = (a + 0.5 + this.j(jit)) / nu, t = (b + 0.5 + this.j(jit)) / nv;
      this.pt(o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t);
    }
  }
  /** the six faces of a box, point count by area */
  shell(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dens: number, skip = '') {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const f = (k: string, o: number[], u: number[], v: number[], area: number) => { if (!skip.includes(k)) this.quad(o, u, v, Math.round(area * dens)); };
    f('b', [x0, y0, z0], [dx, 0, 0], [0, 0, dz], dx * dz); f('t', [x0, y1, z0], [dx, 0, 0], [0, 0, dz], dx * dz);
    f('l', [x0, y0, z0], [0, dy, 0], [0, 0, dz], dy * dz); f('r', [x1, y0, z0], [0, dy, 0], [0, 0, dz], dy * dz);
    f('k', [x0, y0, z0], [dx, 0, 0], [0, dy, 0], dx * dy); f('f', [x0, y0, z1], [dx, 0, 0], [0, dy, 0], dx * dy);
  }
  /** a box drawn as edges plus a light shell */
  solid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dens = 0.6, step = 0.6, skip = '') {
    this.edges(x0, y0, z0, x1, y1, z1, step);
    this.shell(x0, y0, z0, x1, y1, z1, dens, skip);
  }
  private orient(axis: Axis, a: number, b: number, c: number): [number, number, number] {
    // a, b span the plane, c runs along the axis
    return axis === 'x' ? [c, a, b] : axis === 'y' ? [a, c, b] : [a, b, c];
  }
  ring(cx: number, cy: number, cz: number, axis: Axis, r: number, n: number, jit = 0.05) {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const [dx, dy, dz] = this.orient(axis, Math.cos(t) * r, Math.sin(t) * r, 0);
      this.pt(cx + dx + this.j(jit), cy + dy + this.j(jit), cz + dz + this.j(jit));
    }
  }
  disc(cx: number, cy: number, cz: number, axis: Axis, r0: number, r1: number, n: number) {
    for (let i = 0; i < n; i++) {
      const t = this.r() * Math.PI * 2, rr = Math.sqrt(r0 * r0 + this.r() * (r1 * r1 - r0 * r0));
      const [dx, dy, dz] = this.orient(axis, Math.cos(t) * rr, Math.sin(t) * rr, 0);
      this.pt(cx + dx, cy + dy, cz + dz);
    }
  }
  /** a fan: rim, hub and curved blades */
  fan(cx: number, cy: number, cz: number, axis: Axis, r: number, blades = 7, dens = 1) {
    this.ring(cx, cy, cz, axis, r, Math.round(r * 9 * dens));
    this.disc(cx, cy, cz, axis, 0, r * 0.28, Math.round(r * 4 * dens));
    for (let b = 0; b < blades; b++) {
      const a0 = (b / blades) * Math.PI * 2;
      for (let i = 0; i < Math.round(r * 3 * dens); i++) {
        const s = 0.3 + 0.62 * this.r(), t = a0 + s * 0.9 + this.j(0.18);
        const [dx, dy, dz] = this.orient(axis, Math.cos(t) * r * s, Math.sin(t) * r * s, this.j(0.2));
        this.pt(cx + dx, cy + dy, cz + dz);
      }
    }
  }
  cyl(cx: number, cy: number, cz: number, axis: Axis, r: number, len: number, n: number) {
    for (let i = 0; i < n; i++) {
      const t = this.r() * Math.PI * 2;
      const [dx, dy, dz] = this.orient(axis, Math.cos(t) * r, Math.sin(t) * r, this.r() * len);
      this.pt(cx + dx, cy + dy, cz + dz);
    }
  }
  sphere(cx: number, cy: number, cz: number, r: number, n: number) {
    for (let i = 0; i < n; i++) {
      const u = this.r() * 2 - 1, t = this.r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      this.pt(cx + Math.cos(t) * s * r, cy + u * r, cz + Math.sin(t) * s * r);
    }
  }
  /** a cubic Bezier, for cables */
  bez(a: number[], b: number[], c: number[], d: number[], n: number, jit = 0.1) {
    for (let i = 0; i <= n; i++) {
      const t = i / n, m = 1 - t;
      const k0 = m * m * m, k1 = 3 * m * m * t, k2 = 3 * m * t * t, k3 = t * t * t;
      this.pt(a[0] * k0 + b[0] * k1 + c[0] * k2 + d[0] * k3 + this.j(jit), a[1] * k0 + b[1] * k1 + c[1] * k2 + d[1] * k3 + this.j(jit), a[2] * k0 + b[2] * k1 + c[2] * k2 + d[2] * k3 + this.j(jit));
    }
  }
  /** an arc in the floor plane, for door swings */
  arcY(cx: number, y: number, cz: number, r: number, a0: number, a1: number, step = 0.8) {
    const n = Math.ceil((Math.abs(a1 - a0) * r) / step);
    for (let i = 0; i <= n; i++) { const t = a0 + ((a1 - a0) * i) / n; this.pt(cx + Math.cos(t) * r, y, cz + Math.sin(t) * r); }
  }

  anchorAt?: [number, number, number];
  build(cfg: SceneCfg, dyn?: (scale: number, cx: number, cy: number, cz: number) => Dyn): Scene {
    const n = this.n;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      x0 = Math.min(x0, this.x[i]); x1 = Math.max(x1, this.x[i]);
      y0 = Math.min(y0, this.y[i]); y1 = Math.max(y1, this.y[i]);
      z0 = Math.min(z0, this.z[i]); z1 = Math.max(z1, this.z[i]);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const k = 1 / (Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 || 1);
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = (this.x[i] - cx) * k; p[i * 3 + 1] = (this.y[i] - cy) * k; p[i * 3 + 2] = (this.z[i] - cz) * k; }
    return {
      p, g: Uint8Array.from(this.gs), f: Uint8Array.from(this.fs), n,
      ymin: (y0 - cy) * k, ymax: (y1 - cy) * k, cfg, dyn: dyn?.(k, cx, cy, cz),
      anchor: this.anchorAt ? [(this.anchorAt[0] - cx) * k, (this.anchorAt[1] - cy) * k, (this.anchorAt[2] - cz) * k] : undefined,
    };
  }
}
