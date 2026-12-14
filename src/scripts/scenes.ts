import { PX, hash } from './pixel';

export type Scene = { w: number; h: number; ox: number; oy: number; draw: (e: PX, t: number) => void };
type V3 = [number, number, number];

// ---- shared props ----------------------------------------------------------
function slab(e: PX, w: number, d: number, step = 12) {
  const p = e.p;
  e.box(0, 0, -6, w, d, 6, p.floor, p.n3, p.n4, p.o);
  const P = e.P.bind(e);
  for (let i = step; i < w; i += step) { const a = P(i, 0, 0), b = P(i, d, 0); e.line(a[0], a[1], b[0], b[1], p.grid); }
  for (let j = step; j < d; j += step) { const a = P(0, j, 0), b = P(w, j, 0); e.line(a[0], a[1], b[0], b[1], p.grid); }
}
function cable(e: PX, path: V3[], t: number, speed = 0.35, n = 2) {
  e.path(path, e.p.n1);
  for (let i = 0; i < n; i++) {
    const [x, y] = e.along(path, t * speed + i / n);
    e.rect(x - 1, y - 1, 3, 2, e.p.a2); e.px(x, y - 1, e.p.a1);
  }
}
function tag(e: PX, x: number, y: number, tx: number, ty: number, s: string) {
  const p = e.p;
  e.line(x, y, tx, ty + 3, p.a3, 1);
  const w = s.length * 4 + 3;
  e.rect(tx - 1, ty - 1, w, 8, p.scr); e.rect(tx - 1, ty + 6, w, 1, p.a3);
  e.text(tx + 1, ty, s, p.a2);
}
function rack(e: PX, x: number, y: number, z: number, w: number, d: number, h: number, t: number, seed = 0) {
  const p = e.p;
  e.box(x, y, z, w, d, h, p.n2, p.n3, p.n4);
  const f = e.fL(x, y, z, w, d);
  const units = Math.floor((h - 6) / 9);
  for (let i = 0; i < units; i++) {
    const v = 4 + i * 9;
    e.fq(f, 2, v, w - 4, 7, p.n4);
    e.fq(f, 3, v + 1, w - 13, 5, p.n3);
    for (let k = 0; k < 4; k++) e.fq(f, 4 + k * 3, v + 2, 2, 3, p.n2);
    const on = hash(i + seed + Math.floor(t * (3 + (i % 3)))) > 0.35;
    e.fq(f, w - 8, v + 3, 2, 2, on ? p.a2 : p.a3);
    e.fq(f, w - 5, v + 3, 2, 2, hash(i * 7 + seed + Math.floor(t * 2)) > 0.8 ? p.w : p.n2);
  }
  const r = e.fR(x, y, z, w, d);
  for (let v = 6; v < h - 4; v += 4) e.fline(r, 3, v, d - 3, v, p.n3);
}
function tower(e: PX, x: number, y: number, z: number, w: number, d: number, h: number, t: number) {
  const p = e.p;
  e.box(x, y, z, w, d, h, p.c2, p.c1, p.n3);
  const f = e.fL(x, y, z, w, d);
  const r = Math.min(5.5, (w - 4) / 2);
  const ang = t * 7;
  for (let i = 0; i < 3; i++) e.fan(f, w / 2, h - 8 - i * (r * 2 + 3), r, ang + i, 5, p.a2);
  e.fq(f, 2, 2, w - 4, 2, p.c3);
  e.fq(f, w - 4, h - 3, 2, 1, hash(Math.floor(t * 4)) > 0.5 ? p.a2 : p.a3);
  // glass side with GPU and CPU cooler
  const s = e.fR(x, y, z, w, d);
  e.fq(s, 2, 3, d - 4, h - 6, p.scr);
  e.fq(s, 4, 6, d - 8, h - 12, p.g1);
  e.fan(s, d - 10, h - 13, 4.5, -ang * 1.2, 5);
  e.fq(s, 4, 10, d - 8, 6, p.n2); // GPU
  e.fan(s, 9, 13, 2.5, ang * 1.4, 4); e.fan(s, d - 10, 13, 2.5, ang * 1.4 + 1, 4);
  const sweep = (t * 0.8) % 1;
  e.fq(s, 4 + sweep * (d - 12), 16, 4, 1, p.a1);
  e.fq(s, 6, h - 10, 2, 6, p.a3); e.fq(s, 9, h - 10, 2, 6, p.a3);
  e.fq(s, 2, 3, d - 4, h - 6, p.a2, 1); // dithered glass glare
  e.fq(s, 2, 3, d - 4, h - 6, p.scr, 0);
  // redraw interior over glare lightly — keeps glass readable
  e.fq(s, 4, 6, d - 8, h - 12, p.g1);
  e.fan(s, d - 10, h - 13, 4.5, -ang * 1.2, 5);
  e.fq(s, 4, 10, d - 8, 6, p.n2);
  e.fan(s, 9, 13, 2.5, ang * 1.4, 4); e.fan(s, d - 10, 13, 2.5, ang * 1.4 + 1, 4);
  e.fq(s, 4 + sweep * (d - 12), 16, 4, 1, p.a1);
  e.fq(s, 6, h - 10, 2, 6, hash(Math.floor(t * 3)) > .5 ? p.a2 : p.a3); e.fq(s, 9, h - 10, 2, 6, p.a3);
}
function monitor(e: PX, x: number, y: number, z: number, w: number, h: number, lines: string[], t: number, cps = 10) {
  const p = e.p;
  e.box(x + w / 2 - 3, y + 1, z, 6, 3, 4, p.c2, p.c1, p.c3);
  e.box(x, y, z + 4, w, 3, h, p.c2, p.c1, p.c3);
  const f = e.fL(x, y, z + 4, w, 3);
  e.fq(f, 2, 2, w - 4, h - 4, p.scr);
  // typing terminal
  const total = lines.reduce((s, l) => s + l.length, 0);
  let budget = Math.floor((t * cps) % (total + 20));
  const rows = Math.floor((h - 6) / 7);
  lines.slice(0, rows).forEach((l, i) => {
    const s = l.slice(0, Math.max(0, budget)); budget -= l.length;
    e.ftext(f, 4, h - 4 - i * 7, s, i === 0 || l.startsWith('>') ? p.a2 : p.c2);
    if (budget < 0 && budget > -l.length - 1 && Math.floor(t * 3) % 2) e.fq(f, 4 + s.length * 4, h - 9 - i * 7, 3, 5, p.a2);
  });
}
function router(e: PX, x: number, y: number, z: number, t: number) {
  const p = e.p;
  e.box(x, y, z, 18, 12, 4, p.c2, p.c1, p.c3);
  const f = e.fL(x, y, z, 18, 12);
  for (let i = 0; i < 4; i++) e.fq(f, 3 + i * 3, 1.5, 1, 1, hash(i + Math.floor(t * 6)) > 0.4 ? p.a2 : p.a3);
  for (const ax of [3, 15]) { const a = e.P(x + ax, y + 2, z + 4), b = e.P(x + ax, y + 2, z + 16); e.line(a[0], a[1], b[0], b[1], p.c3); e.px(b[0], b[1], p.c1); }
  // wifi rings on floor plane
  for (let k = 0; k < 3; k++) {
    const ph = ((t * 0.6 + k / 3) % 1);
    const r = 8 + ph * 34;
    if (ph < 0.85) e.fellipse(x + 9, y + 6, z + 1, r, ph < 0.5 ? p.a2 : p.a3);
  }
}

// ---- scenes ----------------------------------------------------------------
export const scenes: Record<string, Scene> = {
  hero: {
    w: 300, h: 232, ox: 150, oy: 82,
    draw(e, t) {
      const p = e.p;
      slab(e, 140, 140, 14);
      cable(e, [[56, 28, 0], [38, 28, 0]], t, 0.5, 1);
      cable(e, [[24, 32, 0], [24, 72, 0]], t + 0.4, 0.4, 2);
      cable(e, [[100, 92, 0], [66, 92, 0], [66, 44, 0]], t + 0.2, 0.3, 3);
      rack(e, 8, 8, 0, 30, 24, 86, t, 3);
      const rt = e.fT(8, 8, 0, 86);
      e.fan(rt, 8, 12, 5, t * 6, 5, p.a2); e.fan(rt, 21, 12, 5, t * 6 + 1, 5, p.a2);
      tower(e, 56, 10, 0, 18, 32, 52, t);
      // NUC on the floor next to the tower
      e.box(84, 46, 0, 12, 12, 5, p.n1, p.n2, p.n3);
      e.px(...e.P(88, 58, 3), hash(Math.floor(t * 5)) > 0.3 ? p.a2 : p.a3);
      // desk with monitor and keyboard
      e.box(8, 70, 0, 46, 36, 22, p.n2, p.n3, p.n4);
      monitor(e, 9, 78, 22, 44, 28, ['>SSH NUC', 'PVE OK', '>DOCKER', '12 UP'], t, 8);
      e.box(14, 92, 22, 30, 9, 1, p.c2, p.c1, p.c3);
      for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) e.fq(e.fT(14, 92, 22, 1), 2 + i * 4.6, 2 + r * 3.5, 3, 2, p.c3);
      router(e, 96, 86, 0, t);
      tag(e, ...e.P(8, 20, 86), 10, 4, 'PVE-01');
      tag(e, ...e.P(74, 10, 52), 214, 10, 'CPU 41C');
      tag(e, ...e.P(105, 92, 16), 232, 120, 'WIFI 6');
      tag(e, ...e.P(90, 52, 5), 236, 84, 'NUC');
    },
  },

  pc: {
    w: 260, h: 210, ox: 124, oy: 66,
    draw(e, t) {
      const p = e.p;
      slab(e, 110, 110);
      const ang = t * 7;
      // open case, side removed: big R face is the motherboard
      const x = 26, y = 14, z = 0, w = 30, d = 60, h = 78;
      e.box(x, y, z, w, d, h, p.c2, p.c1, p.n4);
      const s = e.fR(x, y, z, w, d);
      e.fq(s, 3, 3, d - 6, h - 6, p.scr);
      e.fq(s, 6, 20, d - 12, h - 26, p.g1);
      for (let i = 0; i < 6; i++) e.fline(s, 8, 24 + i * 7, d - 8, 24 + i * 7, p.g2, 2);
      // CPU cooler
      e.fq(s, d - 30, h - 32, 20, 20, p.n3);
      e.fan(s, d - 20, h - 22, 9, -ang, 7, p.a2);
      // RAM sticks with sweeping light
      for (let i = 0; i < 4; i++) {
        e.fq(s, d - 8 - i * 3, h - 34, 2, 22, p.n2);
        const k = (t * 1.2 + i * 0.15) % 1; e.fq(s, d - 8 - i * 3, h - 34 + k * 20, 2, 2, p.a1);
      }
      // GPU
      e.fq(s, 8, 26, d - 18, 9, p.n2);
      e.fan(s, 15, 30.5, 4, ang * 1.3, 5); e.fan(s, 27, 30.5, 4, ang * 1.3 + 0.6, 5);
      e.fq(s, 34, 28, 6, 1, p.a2);
      // PSU with fan
      e.fq(s, 6, 6, 22, 11, p.n3); e.fan(s, 17, 11.5, 4.5, ang * 0.9, 6);
      // front fans
      const f = e.fL(x, y, z, w, d);
      for (let i = 0; i < 3; i++) e.fan(f, w / 2, h - 13 - i * 22, 10, ang + i * 0.4, 7, p.a2);
      // thermal paste syringe + temp chart
      e.box(70, 64, 0, 26, 6, 2, p.c1, p.c2, p.c3);
      e.box(92, 65, 0, 8, 4, 3, p.a2, p.a3, p.a3);
      const gx = 160, gy = 120;
      e.rect(gx, gy, 88, 46, p.scr); e.rect(gx, gy + 45, 88, 1, p.a3);
      e.text(gx + 4, gy + 4, 'CPU TEMP', p.c2);
      const pts = 40;
      for (let i = 0; i < pts; i++) {
        const tt = i / pts;
        const v = 30 * Math.exp(-tt * 3) + 4 + Math.sin((i + t * 8) * 0.9) * 1.2;
        e.rect(gx + 4 + i * 2, gy + 40 - v, 2, 1, i < pts * ((t * 0.3) % 1.2) ? p.a2 : p.n2);
      }
      const temp = Math.round(41 + Math.sin(t * 2) * 1.5);
      e.text(gx + 56, gy + 4, temp + 'C', p.a2);
      tag(e, ...e.P(x + w, y + 40, 60), 170, 20, 'THERMAL OK');
    },
  },

  net: {
    w: 260, h: 200, ox: 130, oy: 62,
    draw(e, t) {
      const p = e.p;
      slab(e, 120, 120);
      const hub: V3 = [60, 60, 4];
      const nodes: { at: V3; kind: string }[] = [
        { at: [14, 18, 0], kind: 'pc' }, { at: [100, 16, 0], kind: 'srv' },
        { at: [16, 100, 0], kind: 'lap' }, { at: [98, 98, 0], kind: 'prn' },
      ];
      nodes.forEach((n, i) => cable(e, [[n.at[0] + 6, n.at[1] + 6, 0], [n.at[0] + 6, 66, 0], [60, 66, 0]], t + i * 0.25, 0.3 + i * 0.04, 2));
      for (const n of nodes) {
        const [x, y] = n.at;
        if (n.kind === 'pc') { e.box(x, y, 0, 10, 14, 20, p.c2, p.c1, p.n3); e.fan(e.fL(x, y, 0, 10, 14), 5, 14, 3.5, t * 7, 5, p.a2); }
        if (n.kind === 'srv') rack(e, x - 4, y, 0, 18, 14, 42, t, 9);
        if (n.kind === 'lap') {
          e.box(x, y, 0, 18, 12, 2, p.c2, p.c1, p.c3);
          e.box(x, y, 2, 18, 2, 12, p.c2, p.c1, p.c3);
          const f = e.fL(x, y, 2, 18, 2); e.fq(f, 2, 2, 14, 8, p.scr); e.ftext(f, 3, 8, 'OK', p.a2);
        }
        if (n.kind === 'prn') {
          e.box(x, y, 0, 16, 14, 9, p.c2, p.c1, p.c3);
          const ph = (t * 0.5) % 1; e.box(x + 3, y + 14, 6, 10, 1 + ph * 6, 0.5, p.c1, p.c1, p.c1, null);
        }
      }
      router(e, 51, 54, 0, t);
      tag(e, ...e.P(60, 60, 18), 6, 6, 'MESH');
      tag(e, ...e.P(104, 16, 42), 186, 14, 'VLAN 10');
    },
  },

  pos: {
    w: 260, h: 200, ox: 130, oy: 70,
    draw(e, t) {
      const p = e.p;
      slab(e, 120, 110);
      // counter
      e.box(10, 30, 0, 100, 40, 26, p.n2, p.n3, p.n4);
      const z = 26;
      // receipt printer with paper coming out
      const ph = (t * 0.35) % 1, len = ph * 30;
      e.box(18, 40, z, 22, 22, 12, p.c2, p.c1, p.c3);
      e.fq(e.fT(18, 40, z, 12), 4, 2, 14, 3, p.n4);
      const fp = e.fL(22, 42, z + 12 - 0.1, 14, 0);
      e.fq(fp, 0, 0, 14, len, p.c1);
      for (let i = 4; i < len - 2; i += 3) e.fline(fp, 2, len - i, i % 2 ? 11 : 8, len - i, p.c3);
      e.fq(e.fL(18, 40, z, 22, 22), 3, 3, 2, 2, hash(Math.floor(t * 4)) > 0.5 ? p.a2 : p.a3);
      // card terminal
      e.box(50, 48, z, 12, 16, 3, p.n1, p.n2, p.n3);
      const ct = e.fT(50, 48, z, 3); e.fq(ct, 2, 2, 8, 6, p.scr);
      e.fq(ct, 3, 3, 6 * ((t * 0.7) % 1), 1, p.a2);
      for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) e.fq(ct, 2 + i * 3, 10 + k * 3, 2, 2, p.c3);
      // barcode scanner + box with sweeping laser
      e.box(76, 44, z, 16, 16, 8, p.c2, p.c1, p.c3);
      const bt = e.fT(76, 44, z, 8);
      for (let i = 0; i < 10; i++) if (hash(i) > 0.35) e.fq(bt, 3 + i, 4, 1, 8, p.o);
      e.box(90, 34, z, 6, 6, 20, p.n1, p.n2, p.n3);
      const sweep = 4 + (Math.sin(t * 4) * 0.5 + 0.5) * 8;
      const a = e.P(92, 38, z + 18), b = e.P(76 + 3, 44 + sweep, z + 8), c = e.P(76 + 13, 44 + sweep, z + 8);
      e.line(a[0], a[1], b[0], b[1], p.r); e.line(b[0], b[1], c[0], c[1], p.r);
      // label printer
      e.box(10, 84, 0, 18, 14, 12, p.c2, p.c1, p.c3);
      const lp = (t * 0.6) % 1;
      e.box(13, 98, 3, 12, lp * 10, 0.5, p.c1, p.c1, p.c1, null);
      tag(e, ...e.P(28, 52, z + 12), 8, 10, 'RECEIPT');
      tag(e, ...e.P(84, 52, z + 8), 180, 22, 'SCAN OK');
    },
  },

  cctv: {
    w: 260, h: 210, ox: 120, oy: 56,
    draw(e, t) {
      const p = e.p;
      slab(e, 120, 120);
      // two walls (corner of a room)
      e.box(0, 0, 0, 120, 4, 70, p.n2, p.n3, p.n4);
      e.box(0, 4, 0, 4, 116, 70, p.n2, p.n3, p.n4);
      // camera cone on floor (dithered, sweeping)
      const cx = 10, cy = 10, ang = 0.78 + Math.sin(t * 0.6) * 0.5, spread = 0.3, R = 110;
      const pts: [number, number][] = [e.P(cx + 4, cy + 4, 0)];
      for (let i = 0; i <= 10; i++) { const a = ang - spread + (i / 10) * spread * 2; pts.push(e.P(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 0)); }
      e.poly(pts, p.a3, 1, Math.floor(t * 4) % 2);
      // person-like target that gets highlighted when inside cone
      const tx = 60 + Math.sin(t * 0.4) * 30, ty = 72 + Math.cos(t * 0.4) * 22;
      const ta = Math.atan2(ty - cy, tx - cx), inside = Math.abs(ta - ang) < spread;
      e.box(tx - 3, ty - 3, 0, 6, 6, 14, inside ? p.a2 : p.c3, inside ? p.a3 : p.n1, p.n2);
      if (inside) { const [bx, by] = e.P(tx, ty, 18); e.outline([[bx - 7, by - 6], [bx + 7, by - 6], [bx + 7, by + 18], [bx - 7, by + 18]], p.r); }
      // camera on the wall corner
      const [mx, my] = e.P(8, 8, 62);
      e.box(6, 6, 58, 8, 8, 6, p.c2, p.c1, p.c3);
      e.rect(mx + Math.cos(ang) * 4 - Math.sin(ang) * 4 - 1, my + 4, 3, 3, p.o);
      e.px(mx + Math.cos(ang) * 4 - Math.sin(ang) * 4, my + 5, Math.floor(t * 2) % 2 ? p.r : p.n2);
      // NVR + monitor wall
      e.box(80, 10, 0, 26, 16, 8, p.n1, p.n2, p.n3);
      for (let i = 0; i < 4; i++) e.fq(e.fL(80, 10, 0, 26, 16), 3 + i * 3, 3, 1, 2, hash(i + Math.floor(t * 5)) > 0.4 ? p.a2 : p.a3);
      const gx = 172, gy = 128;
      e.rect(gx, gy, 76, 54, p.o);
      for (let i = 0; i < 4; i++) {
        const x = gx + 2 + (i % 2) * 37, y = gy + 2 + Math.floor(i / 2) * 25;
        e.rect(x, y, 35, 23, p.scr);
        for (let k = 0; k < 6; k++) e.rect(x + 2 + k * 5, y + 18 - hash(i * 9 + k) * 10, 4, 1, p.n1);
        const sl = (t * 20 + i * 6) % 23; e.rect(x, y + sl, 35, 1, p.n2);
        e.text(x + 2, y + 2, 'CAM' + (i + 1), p.c3);
      }
      if (Math.floor(t * 2) % 2) e.rect(gx + 30, gy + 4, 3, 3, p.r);
      tag(e, mx, my, 150, 8, 'REC 4K');
    },
  },

  server: {
    w: 260, h: 210, ox: 130, oy: 70,
    draw(e, t) {
      const p = e.p;
      slab(e, 120, 120);
      rack(e, 8, 8, 0, 26, 22, 92, t, 1);
      rack(e, 40, 8, 0, 26, 22, 92, t, 5);
      // host platform where containers land
      e.box(40, 56, 0, 70, 54, 6, p.n2, p.n3, p.n4);
      const cycle = 9, k = (t % cycle) / cycle, count = Math.floor(k * 12);
      for (let i = 0; i < 9; i++) {
        const gx = 46 + (i % 3) * 20, gy = 62 + Math.floor(i / 3) * 15;
        if (i < count) e.box(gx, gy, 6, 14, 10, 8, i % 4 === 0 ? p.a2 : p.c2, i % 4 === 0 ? p.a3 : p.c1, p.c3);
        if (i === count && count < 9) {
          const fall = (k * 12 - count);
          const zz = 6 + (1 - fall * fall) * 40;
          e.box(gx, gy, zz, 14, 10, 8, p.a2, p.a3, p.a3);
        }
      }
      cable(e, [[36, 30, 0], [36, 50, 0], [56, 56, 0]], t, 0.4, 3);
      // uptime bar
      const bx = 10, by = 186;
      e.text(bx, by - 8, 'UPTIME', p.c3);
      for (let i = 0; i < 40; i++) e.rect(bx + i * 3, by, 2, 6, hash(i * 3) > 0.96 ? p.w : p.a3);
      e.rect(bx + ((t * 6) % 40 | 0) * 3, by, 2, 6, p.a1);
      tag(e, ...e.P(53, 8, 92), 160, 10, 'PROXMOX 9');
      tag(e, ...e.P(76, 82, 14), 180, 112, 'DOCKER');
    },
  },

  ai: {
    w: 280, h: 200, ox: 140, oy: 56,
    draw(e, t) {
      const p = e.p;
      slab(e, 130, 110);
      // phone with ringing waves
      e.box(10, 60, 0, 16, 22, 6, p.c2, p.c1, p.c3);
      e.box(12, 62, 6, 12, 18, 3, p.n1, p.n2, p.n3);
      for (let k = 0; k < 2; k++) { const ph = (t * 1.2 + k / 2) % 1; e.fellipse(18, 71, 10, 6 + ph * 12, ph < 0.6 ? p.a2 : p.a3); }
      // AI core: pulsing cube with spinning top pattern
      const pulse = Math.sin(t * 3) * 0.5 + 0.5;
      e.box(50, 40, 0, 30, 30, 26, p.n1, p.n3, p.n4);
      const top = e.fT(50, 40, 0, 26);
      e.fq(top, 4, 4, 22, 22, p.scr);
      for (let i = 0; i < 4; i++) {
        const a = t * 1.5 + (i * Math.PI) / 2;
        e.fq(top, 13 + Math.cos(a) * 7, 13 + Math.sin(a) * 7, 4, 4, p.a2);
      }
      e.fq(top, 13, 13, 4, 4, pulse > 0.5 ? p.a1 : p.a2);
      const lf = e.fL(50, 40, 0, 30, 30);
      e.ftext(lf, 5, 18, 'LLM', pulse > 0.5 ? p.a1 : p.a2);
      for (let i = 0; i < 5; i++) e.fq(lf, 5 + i * 4, 4, 2, 3 + hash(i + Math.floor(t * 6)) * 6, p.a3);
      // conveyor of tickets
      e.box(90, 20, 0, 18, 84, 4, p.n2, p.n3, p.n4);
      const ct = e.fT(90, 20, 0, 4);
      for (let i = 0; i < 12; i++) { const v = ((i * 7 + t * 14) % 84); e.fline(ct, 1, v, 17, v, p.n3); }
      for (let i = 0; i < 4; i++) {
        const v = ((i * 21 + t * 14) % 84);
        const done = v > 50;
        e.box(93, 20 + v, 4, 12, 8, 4, done ? p.a2 : p.c1, done ? p.a3 : p.c2, p.c3);
      }
      cable(e, [[26, 72, 0], [50, 72, 0], [50, 56, 0]], t, 0.6, 3);
      cable(e, [[80, 50, 0], [90, 50, 0]], t + 0.2, 0.8, 2);
      tag(e, ...e.P(18, 70, 18), 8, 128, 'CALL');
      tag(e, ...e.P(65, 45, 26), 150, 4, 'N8N + LLM');
      tag(e, ...e.P(99, 90, 8), 190, 150, 'ZAMMAD');
    },
  },

  office: {
    w: 280, h: 210, ox: 140, oy: 60,
    draw(e, t) {
      const p = e.p;
      slab(e, 130, 130);
      const desks: [number, number][] = [[14, 14], [70, 14], [14, 70], [70, 70]];
      desks.forEach(([x, y], i) => {
        e.box(x, y, 0, 40, 26, 18, p.n2, p.n3, p.n4);
        const okAt = (t * 0.5 + i * 0.25) % 1;
        const lines = okAt > 0.5 ? ['SCAN', 'OK'] : ['SCAN', '...'];
        monitor(e, x + 6, y + 8, 18, 26, 20, lines, t * 0 + 99, 10);
        const f = e.fL(x + 6, y + 8, 22, 26, 3);
        e.fq(f, 2, 2, 22, 16, p.scr);
        e.ftext(f, 4, 15, 'PC-0' + (i + 1), p.c3);
        e.ftext(f, 4, 8, okAt > 0.5 ? 'OK' : '...', okAt > 0.5 ? p.a2 : p.w);
        e.box(x + 28, y + 2, 18, 8, 10, 14, p.c2, p.c1, p.n3);
        e.fan(e.fL(x + 28, y + 2, 18, 8, 10), 4, 9, 2.8, t * 7 + i, 5);
      });
      // scanning beam across office
      const sx = (t * 30) % 140 - 5;
      e.path([[sx, 0, 0], [sx, 130, 0]], p.a2);
      e.path([[sx - 2, 0, 0], [sx - 2, 130, 0]], p.a3, 1);
      tag(e, ...e.P(34, 22, 40), 8, 8, '4/4 OK');
    },
  },

  levels: {
    w: 260, h: 220, ox: 120, oy: 118,
    draw(e, t) {
      const p = e.p;
      const n = 7, step = 13, sw = 16;
      const cycle = 9, k = (t % cycle) / cycle;
      const cur = Math.min(n - 1, Math.floor(k * (n + 1.5)));
      e.floor(-10, -6, n * sw + 26, 46, 12, -4);
      for (let i = 0; i < n; i++) {
        const x = (n - 1 - i) * sw, z = (i + 1) * step;
        const lit = i <= cur;
        e.box(x, 0, -4, sw, 34, z + 4, lit ? p.n1 : p.n2, p.n3, p.n4);
        const tp = e.fT(x, 0, z);
        e.fq(tp, 2, 3, sw - 4, 28, lit ? p.a3 : p.n3);
        if (lit) e.fq(tp, 2, 3, sw - 4, 28, p.a2, 1);
        e.ftext(e.fL(x, 0, -4, sw, 34), 3, z - 1, 'L' + (i + 1), lit ? p.a2 : p.n1);
      }
      const local = k * (n + 1.5) - cur;
      const jump = cur < n - 1 && local > 0.65 ? (local - 0.65) / 0.35 : 0;
      const bx = (n - 1 - cur) * sw + 4 - jump * sw, bz = (cur + 1) * step + Math.sin(jump * Math.PI) * 9 + jump * step;
      e.box(bx, 13, bz, 8, 8, 8, p.a1, p.a2, p.a3);
      tag(e, ...e.P(8, 4, 7 * step), 20, 6, '7LEVEL');
    },
  },

  contact: {
    w: 240, h: 180, ox: 120, oy: 56,
    draw(e, t) {
      const p = e.p;
      slab(e, 100, 100);
      // antenna mast
      e.box(20, 20, 0, 12, 12, 8, p.n1, p.n2, p.n3);
      const a = e.P(26, 26, 8), b = e.P(26, 26, 64);
      e.line(a[0], a[1], b[0], b[1], p.c3); e.line(a[0] + 1, a[1], b[0] + 1, b[1], p.n1);
      for (let z = 16; z < 64; z += 8) { const l = e.P(22, 26, z), r = e.P(30, 26, z); e.line(l[0], l[1], r[0], r[1], p.n1); }
      e.rect(b[0] - 1, b[1] - 2, 3, 3, Math.floor(t * 2) % 2 ? p.r : p.w);
      for (let k = 0; k < 3; k++) { const ph = (t * 0.5 + k / 3) % 1; e.fellipse(26, 26, 60, 4 + ph * 40, ph < 0.5 ? p.a2 : p.a3); }
      // phone on the floor
      e.box(64, 64, 0, 16, 26, 3, p.n1, p.n2, p.n3);
      const tp = e.fT(64, 64, 0, 3);
      e.fq(tp, 2, 2, 12, 22, p.scr);
      const msgs = Math.floor((t * 1.2) % 5);
      for (let i = 0; i < msgs; i++) e.fq(tp, i % 2 ? 6 : 3, 4 + i * 4, 7, 2, i % 2 ? p.a2 : p.c3);
      // packets flying from mast to phone
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.6 + i / 3) % 1;
        const [x, y] = e.P(26 + (72 - 26) * k, 26 + (76 - 26) * k, 60 * (1 - k) + Math.sin(k * Math.PI) * 14);
        e.rect(x - 1, y - 1, 3, 2, p.a2);
      }
      tag(e, ...e.P(72, 76, 4), 150, 120, 'TELEGRAM');
    },
  },
};
