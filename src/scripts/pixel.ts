// Tiny 16-bit isometric pixel engine. Everything is drawn at low resolution
// on a canvas and upscaled with nearest-neighbour, so motion stays "on the grid".

export type Pal = {
  o: string;  // outline
  c1: string; c2: string; c3: string;          // cloud / light plastic
  n1: string; n2: string; n3: string; n4: string; // navy metal
  a1: string; a2: string; a3: string;          // aqua / teal
  g1: string; g2: string;                      // pcb green
  w: string;  // amber
  r: string;  // red
  floor: string; grid: string; scr: string;    // floor, floor grid, screen bg
};

export const PAL_DARK: Pal = {
  o: '#030A17', c1: '#F0EEE9', c2: '#C7D2DC', c3: '#8CA1B6',
  n1: '#3A5A82', n2: '#27466C', n3: '#1A3356', n4: '#0F2443',
  a1: '#B5F1F2', a2: '#85CED1', a3: '#2E8F94',
  g1: '#1F7A63', g2: '#36B08A', w: '#F2B94B', r: '#F0545B',
  floor: '#0E2342', grid: '#173761', scr: '#061329',
};

export const PAL_LIGHT: Pal = {
  o: '#091B36', c1: '#FFFFFF', c2: '#E3EAF0', c3: '#AFC0CF',
  n1: '#5C7C9E', n2: '#3F5F84', n3: '#2A4A70', n4: '#1B3557',
  a1: '#B5F1F2', a2: '#85CED1', a3: '#1F8A8F',
  g1: '#1F7A63', g2: '#36B08A', w: '#E0A23A', r: '#D93F46',
  floor: '#E4EEF4', grid: '#C9DAE6', scr: '#091B36',
};

type Pt = [number, number];
export type Face = (u: number, v: number) => Pt;

// 3x5 font, rows top->bottom, 3 bits each.
const F: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111',
  '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001010010010',
  '8': '111101111101111', '9': '111101111001111', A: '010101111101101', B: '110101110101110',
  C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101',
  O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010',
  W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111',
  ' ': '000000000000000', $: '011110010011110', '>': '100010001010100', _: '000000000000111',
  '.': '000000000000010', ':': '000010000010000', '-': '000000111000000', '/': '001001010100100',
  '%': '101001010100101', '+': '000010111010000', '#': '101111101111101', '[': '110100100100110',
  ']': '011001001001011', '=': '000111000111000', '*': '000101010101000', '<': '001010100010001',
};

export class PX {
  ctx: CanvasRenderingContext2D;
  w: number; h: number;
  ox = 0; oy = 0;
  p: Pal = PAL_DARK;
  constructor(canvas: HTMLCanvasElement, w: number, h: number) {
    canvas.width = w; canvas.height = h;
    this.w = w; this.h = h;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }
  clear() { this.ctx.clearRect(0, 0, this.w, this.h); }

  // --- screen space ---------------------------------------------------------
  px(x: number, y: number, c: string) { this.ctx.fillStyle = c; this.ctx.fillRect(Math.round(x), Math.round(y), 1, 1); }
  rect(x: number, y: number, w: number, h: number, c: string) {
    this.ctx.fillStyle = c; this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  line(x0: number, y0: number, x1: number, y1: number, c: string, dash = 0) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, i = 0;
    this.ctx.fillStyle = c;
    for (;;) {
      if (!dash || (i++ % (dash * 2)) < dash) this.ctx.fillRect(x0, y0, 1, 1);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  // Scanline polygon fill. dither=1 → checkerboard (16-bit "transparency").
  poly(pts: Pt[], c: string, dither = 0, phase = 0) {
    let minY = Infinity, maxY = -Infinity;
    for (const [, y] of pts) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
    minY = Math.max(0, Math.floor(minY)); maxY = Math.min(this.h - 1, Math.ceil(maxY));
    this.ctx.fillStyle = c;
    const n = pts.length;
    for (let y = minY; y <= maxY; y++) {
      const sy = y + 0.5, xs: number[] = [];
      for (let i = 0; i < n; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = Math.round(xs[k]), x1 = Math.round(xs[k + 1]);
        if (x1 <= x0) continue;
        if (!dither) this.ctx.fillRect(x0, y, x1 - x0, 1);
        else for (let x = x0; x < x1; x++) if ((x + y + phase) % 2 === 0) this.ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  outline(pts: Pt[], c: string) {
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; this.line(a[0], a[1], b[0], b[1], c); }
  }
  text(x: number, y: number, s: string, c: string) {
    s = s.toUpperCase();
    for (let i = 0; i < s.length; i++) {
      const g = F[s[i]] || F[' '];
      for (let k = 0; k < 15; k++) if (g[k] === '1') this.rect(x + i * 4 + (k % 3), y + ((k / 3) | 0), 1, 1, c);
    }
  }

  // --- isometric space ------------------------------------------------------
  P(x: number, y: number, z: number): Pt { return [this.ox + (x - y), this.oy + (x + y) / 2 - z]; }

  box(x: number, y: number, z: number, w: number, d: number, h: number,
      top: string, left: string, right: string, line: string | null = this.p.o) {
    const P = this.P.bind(this);
    const tA = P(x, y, z + h), tB = P(x + w, y, z + h), tC = P(x + w, y + d, z + h), tD = P(x, y + d, z + h);
    const bB = P(x + w, y, z), bC = P(x + w, y + d, z), bD = P(x, y + d, z);
    this.poly([tD, tC, bC, bD], left);
    this.poly([tC, tB, bB, bC], right);
    this.poly([tA, tB, tC, tD], top);
    if (line) {
      this.outline([tA, tB, bB, bC, bD, tD], line);
      this.line(tC[0], tC[1], bC[0], bC[1], line);
      this.line(tD[0], tD[1], tC[0], tC[1], line);
      this.line(tC[0], tC[1], tB[0], tB[1], line);
    }
  }
  // face mappers: (u,v) in face-local units
  fL(x: number, y: number, z: number, _w: number, d: number): Face { return (u, v) => this.P(x + u, y + d, z + v); }
  fR(x: number, y: number, z: number, w: number, d: number): Face { return (u, v) => this.P(x + w, y + d - u, z + v); }
  fT(x: number, y: number, z: number, h = 0): Face { return (u, v) => this.P(x + u, y + v, z + h); }

  fq(f: Face, u: number, v: number, w: number, h: number, c: string, dither = 0) {
    this.poly([f(u, v + h), f(u + w, v + h), f(u + w, v), f(u, v)], c, dither);
  }
  fline(f: Face, u0: number, v0: number, u1: number, v1: number, c: string, dash = 0) {
    const a = f(u0, v0), b = f(u1, v1); this.line(a[0], a[1], b[0], b[1], c, dash);
  }
  fdisk(f: Face, cu: number, cv: number, r: number, c: string, seg = 20) {
    const pts: Pt[] = [];
    for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pts.push(f(cu + Math.cos(a) * r, cv + Math.sin(a) * r)); }
    this.poly(pts, c);
  }
  fring(f: Face, cu: number, cv: number, r: number, c: string, seg = 24) {
    const pts: Pt[] = [];
    for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pts.push(f(cu + Math.cos(a) * r, cv + Math.sin(a) * r)); }
    this.outline(pts, c);
  }
  // A spinning fan on any face.
  fan(f: Face, cu: number, cv: number, r: number, ang: number, blades = 5, ring?: string) {
    const p = this.p;
    this.fq(f, cu - r - 1, cv - r - 1, r * 2 + 2, r * 2 + 2, p.n4);
    this.fdisk(f, cu, cv, r, p.scr);
    for (let i = 0; i < blades; i++) {
      const a = ang + (i / blades) * Math.PI * 2, r1 = r * 0.3, r2 = r * 0.92;
      const pts: Pt[] = [
        f(cu + Math.cos(a) * r1, cv + Math.sin(a) * r1),
        f(cu + Math.cos(a + 0.15) * r2, cv + Math.sin(a + 0.15) * r2),
        f(cu + Math.cos(a + 0.75) * r2, cv + Math.sin(a + 0.75) * r2),
        f(cu + Math.cos(a + 0.55) * r1, cv + Math.sin(a + 0.55) * r1),
      ];
      this.poly(pts, i % 2 ? p.n1 : p.c3);
    }
    this.fdisk(f, cu, cv, r * 0.3, p.n2, 10);
    this.fdisk(f, cu, cv, r * 0.12 + 0.6, p.a2, 6);
    if (ring) this.fring(f, cu, cv, r, ring);
  }
  ftext(f: Face, u: number, v: number, s: string, c: string) {
    s = s.toUpperCase();
    for (let i = 0; i < s.length; i++) {
      const g = F[s[i]] || F[' '];
      for (let k = 0; k < 15; k++) if (g[k] === '1') { const [x, y] = f(u + i * 4 + (k % 3) + 0.5, v - ((k / 3) | 0) - 0.5); this.px(x, y, c); }
    }
  }
  // iso floor with grid
  floor(x: number, y: number, w: number, d: number, step = 10, z = 0) {
    const P = this.P.bind(this);
    this.poly([P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)], this.p.floor);
    for (let i = 0; i <= w; i += step) { const a = P(x + i, y, z), b = P(x + i, y + d, z); this.line(a[0], a[1], b[0], b[1], this.p.grid); }
    for (let j = 0; j <= d; j += step) { const a = P(x, y + j, z), b = P(x + w, y + j, z); this.line(a[0], a[1], b[0], b[1], this.p.grid); }
  }
  // iso ellipse ring on floor plane (pulses, wifi, radar)
  fellipse(cx: number, cy: number, z: number, r: number, c: string, dither = 0) {
    const pts: Pt[] = [];
    for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; pts.push(this.P(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z)); }
    if (dither) this.poly(pts, c, 1); else this.outline(pts, c);
  }
  // point along a polyline (iso path), t in 0..1
  along(path: [number, number, number][], t: number): Pt {
    let len = 0; const segs: number[] = [];
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i], path[i + 1]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); segs.push(l); len += l;
    }
    let d = (((t % 1) + 1) % 1) * len;
    for (let i = 0; i < segs.length; i++) {
      if (d <= segs[i]) {
        const k = d / segs[i], a = path[i], b = path[i + 1];
        return this.P(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
      }
      d -= segs[i];
    }
    const l = path[path.length - 1]; return this.P(l[0], l[1], l[2]);
  }
  path(path: [number, number, number][], c: string, dash = 0) {
    for (let i = 0; i + 1 < path.length; i++) {
      const a = this.P(...path[i]), b = this.P(...path[i + 1]); this.line(a[0], a[1], b[0], b[1], c, dash);
    }
  }
}

// deterministic hash → LED blink patterns that look random but are stable
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
