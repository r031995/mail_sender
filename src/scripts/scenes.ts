// Scene library. Each scene is a precise, schematic line drawing in its own
// logical coordinate space; motion explains the service instead of decorating it.
import { type Scene, type Frame, type Draw, clamp, lerp, ease, easeIO, win, hash, mix, alpha } from './engine';

const TAU = Math.PI * 2;
const n2 = (v: number) => String(Math.round(v)).padStart(2, '0');
const jitter = (t: number, seed: number, amp: number) => (Math.sin(t * 1.3 + seed) + Math.sin(t * 2.7 + seed * 2)) * 0.5 * amp;

/** scene title strip + frame marks shared by all scenes */
function chrome(f: Frame, code: string, title: string, status = 'LIVE') {
  const { d, W, H, c, t } = f;
  d.grid(W, H, 32);
  d.marks(14, 14, W - 28, H - 28, 12);
  d.text(code, 30, 32, c.dim, 10);
  d.text(title, 30 + code.length * 6.4 * d.fs + 14, 32, c.muted, 10);
  const blink = Math.sin(t * 4) > -0.2;
  d.dot(W - 72, 32, 3, blink ? c.acc : alpha(c.acc, 0.3), blink ? 8 : 0);
  d.text(status, W - 62, 32, c.muted, 10);
}


// ─── HERO: workstation cross-section, fans and airflow ──────────────────────
const hero: Scene = {
  w: 920, h: 700, still: 6,
  draw(f) {
    const { d, t, c, px, py } = f, g = d.g;
    chrome(f, 'FIG.00', 'WORKSTATION / AIRFLOW');
    g.translate(40, 0);
    const ox = px * 4, oy = py * 3;
    g.save(); g.translate(ox, oy);
    // case
    d.rect(110, 70, 560, 580, 16, c.line2, c.panel, 1);
    d.rect(124, 84, 532, 552, 10, c.line, null);
    // motherboard
    d.rect(170, 110, 300, 300, 6, c.line2, null);
    for (let i = 0; i < 6; i++) d.line(186 + i * 10, 124, 186 + i * 10, 150, c.line);
    // ram
    for (let i = 0; i < 4; i++) d.rect(400 + i * 14, 132, 7, 140, 2, c.line2, i === 1 ? alpha(c.acc, 0.12) : null);
    // m.2 + chipset
    d.rect(200, 300, 120, 14, 2, c.line2); d.text('NVMe', 260, 307, c.dim, 8, 'center');
    d.rect(370, 320, 46, 46, 4, c.line2); d.line(376, 343, 410, 343, c.line);
    // cpu cooler
    d.fan(296, 212, 62, t * 9.5, 1);
    // gpu
    d.rect(170, 434, 390, 74, 8, c.line2, c.bg);
    d.line(170, 446, 560, 446, c.line);
    d.fan(262, 474, 25, -t * 11, 1, false, 9); d.fan(354, 474, 25, -t * 11 + 0.4, 1, false, 9); d.fan(446, 474, 25, -t * 11 + 0.9, 1, false, 9);
    // psu shroud
    d.rect(138, 540, 504, 82, 8, c.line2, c.bg);
    d.fan(220, 581, 28, t * 7, 0.6, false, 9);
    d.text('PSU 850W · 80+ GOLD', 300, 581, c.dim, 9);
    for (let i = 0; i < 14; i++) d.line(470 + i * 10, 556, 470 + i * 10, 606, c.line);
    // front intake (right) + rear exhaust (left)
    const fy = [160, 290, 420];
    fy.forEach((y, i) => d.fan(604, y, 44, t * 8.4 + i, 1));
    d.fan(150, 150, 30, t * 8, 1);
    g.restore();

    // airflow streaks: in through the front, over the board, out the rear/top
    const paths = [
      [760, 160, 640, 160, 470, 190, 300, 150, 180, 150, 60, 150],
      [760, 290, 640, 290, 480, 250, 360, 200, 250, 120, 200, 40],
      [760, 420, 640, 420, 520, 470, 380, 410, 300, 330, 160, 170, 60, 160],
    ];
    g.save(); g.translate(ox * 1.6, oy * 1.6);
    paths.forEach((p, i) => {
      d.poly(p, alpha(c.acc, 0.14), 1, false, undefined, [3, 7], -t * 40);
      for (let k = 0; k < 5; k++) {
        const q = ((t * 0.16 + k / 5 + i * 0.13) % 1);
        const [x, y] = d.along(p, q); const [x2, y2] = d.along(p, Math.max(0, q - 0.035));
        const a = Math.sin(q * Math.PI);
        d.line(x2, y2, x, y, alpha(c.acc, 0.85 * a), 1.6);
      }
    });
    g.restore();

    // callouts
    const cpu = 41 + jitter(t, 1, 1.4), gpu = 56 + jitter(t, 2, 1.8), rpm = 1180 + jitter(t, 3, 40);
    d.callout(296, 212, 70, 250, 'CPU PACKAGE', `${cpu.toFixed(1)} °C`);
    d.callout(354, 474, 70, 520, 'GPU HOTSPOT', `${gpu.toFixed(1)} °C`);
    d.callout(604, 160, 700, 96, 'FRONT INTAKE ×3', `${Math.round(rpm)} RPM`);
    d.callout(150, 150, 70, 96, 'EXHAUST', `${Math.round(rpm * 0.92)} RPM`);

    // HUD panel
    const hx = 690, hy = 230;
    d.rect(hx, hy, 170, 250, 8, c.line2, alpha(c.bg, 0.9));
    d.text('STRESS TEST', hx + 14, hy + 20, c.muted, 9);
    d.text(`00:${n2((t * 3) % 60)}`, hx + 156, hy + 20, c.dim, 9, 'right');
    d.line(hx, hy + 34, hx + 170, hy + 34, c.line);
    d.graph(hx + 14, hy + 48, 142, 60, (k) => 0.42 + 0.18 * Math.sin((k * 6 + t * 0.9)) * 0.5 + 0.06 * Math.sin(k * 23 + t * 3), 1, c.acc, 1.2);
    d.line(hx + 14, hy + 62, hx + 156, hy + 62, alpha(c.warm, 0.5), 1, [3, 3]);
    d.text('LIMIT 85°', hx + 156, hy + 56, c.warm, 8, 'right');
    const bars: [string, number][] = [['CPU', 0.64 + jitter(t, 4, 0.06)], ['GPU', 0.78 + jitter(t, 5, 0.05)], ['RAM', 0.41], ['FAN', 0.55 + jitter(t, 6, 0.03)]];
    bars.forEach(([k, v], i) => {
      const y = hy + 130 + i * 26;
      d.text(k, hx + 14, y, c.muted, 9);
      d.rect(hx + 46, y - 3, 110, 6, 3, null, c.line);
      d.rect(hx + 46, y - 3, 110 * clamp(v), 6, 3, null, c.acc);
    });
    d.text('STATUS', hx + 14, hy + 232, c.dim, 9); d.text('STABLE', hx + 156, hy + 232, c.acc, 9, 'right', 600);
  },
};

// ─── PC: thermal service before / after ────────────────────────────────────
const pc: Scene = {
  w: 800, h: 600, still: 9,
  draw(f) {
    const { d, c } = f, T = 12, t = f.t % T;
    chrome(f, 'FIG.01', 'THERMAL SERVICE');
    const sweep = win(t, 4, 6.2);           // paste being replaced
    const cool = easeIO(win(t, 5, 8));       // temperatures settle
    const fade = 1 - win(t, 11.4, 12);
    // phase tabs
    const phases = ['01 ДО', '02 ОБСЛУЖИВАНИЕ', '03 ПОСЛЕ'];
    const active = t < 4 ? 0 : t < 6.2 ? 1 : 2;
    let px = 40;
    phases.forEach((p, i) => {
      const w = p.length * 7 + 24;
      d.rect(px, 66, w, 24, 12, i === active ? c.acc : c.line2, i === active ? alpha(c.acc, 0.12) : null);
      d.text(p, px + w / 2, 78, i === active ? c.fg : c.muted, 10, 'center');
      px += w + 8;
    });
    // die heat map
    const X = 50, Y = 130, S = 300, N = 10, cs = S / N;
    d.rect(X - 14, Y - 14, S + 28, S + 28, 8, c.line2, c.panel);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const cx = X + i * cs + cs / 2, cy = Y + j * cs + cs / 2;
      const hot = Math.exp(-(((i - 4.2) ** 2 + (j - 4.8) ** 2) / 9)) * 0.85 + 0.15 + hash(i * 13 + j) * 0.08 + Math.sin(f.t * 2 + i + j) * 0.03;
      const swept = (i + 0.5) / N < sweep ? 1 : 0;
      const level = hot * (1 - 0.62 * Math.max(cool, swept * 0.4));
      const col = level > 0.55 ? mix(c.warm, c.hot, (level - 0.55) / 0.35, 0.18 + level * 0.6) : mix(c.acc, c.warm, level / 0.55, 0.1 + level * 0.5);
      d.rect(X + i * cs + 1.5, Y + j * cs + 1.5, cs - 3, cs - 3, 3, null, col);
    }
    if (sweep > 0 && sweep < 1) {
      const sx = X + S * sweep;
      d.line(sx, Y - 20, sx, Y + S + 20, c.acc, 1.5);
      d.text('ТЕРМОПАСТА', sx, Y - 28, c.acc, 9, 'center');
    }
    d.text('CPU DIE / 10×10 SENSOR MAP', X - 14, Y + S + 36, c.dim, 9);

    // temperature graph
    const gx = 420, gy = 130, gw = 330, gh = 200;
    d.rect(gx - 14, gy - 14, gw + 28, gh + 58, 8, c.line2, alpha(c.bg, 0.6));
    const temp = (k: number) => { const tt = k * T; const c0 = easeIO(win(tt, 5, 8)); return lerp(0.86, 0.6, c0) + Math.sin(tt * 7) * 0.012; };
    d.line(gx, gy + gh - 0.9 * gh, gx + gw, gy + gh - 0.9 * gh, alpha(c.hot, 0.6), 1, [4, 4]);
    d.text('THROTTLE 95°', gx + gw, gy + gh - 0.9 * gh - 10, c.hot, 9, 'right');
    for (let i = 0; i <= 4; i++) d.line(gx, gy + i * gh / 4, gx + gw, gy + i * gh / 4, c.line);
    d.graph(gx, gy, gw, gh, temp, t / T, active === 2 ? c.acc : c.warm, 1.6);
    const now = temp(t / T) * 106;
    const [hx, hy] = [gx + gw * (t / T), gy + gh - temp(t / T) * gh];
    d.dot(hx, hy, 3.5, active === 2 ? c.acc : c.warm, 12);
    d.text(`${now.toFixed(0)}°C`, gx, gy + gh + 28, active === 2 ? c.fg : c.warm, 26, 'left', 500, false);
    d.text(active === 2 ? '−27° ПОСЛЕ ЗАМЕНЫ' : 'ПОД НАГРУЗКОЙ', gx + 90, gy + gh + 30, c.muted, 10);
    // fan + noise
    const rpmK = lerp(1, 0.62, cool);
    d.fan(500, 482, 56, f.t * 11 * rpmK, rpmK);
    d.text('ВЕНТИЛЯТОР', 590, 446, c.dim, 9);
    d.text(`${Math.round(lerp(2150, 1240, cool))} RPM`, 590, 466, c.fg, 14, 'left', 500);
    d.text(`ШУМ ${Math.round(lerp(41, 31, cool))} дБ`, 590, 490, c.muted, 11);
    // phase progress bar
    d.rect(40, 556, 720, 2, 1, null, c.line);
    d.rect(40, 556, 720 * (t / T), 2, 1, null, alpha(c.acc, fade));
  },
};

// ─── NET: coverage map, mesh nodes, VLAN-tagged traffic ─────────────────────
const net: Scene = {
  w: 800, h: 600, still: 3,
  draw(f) {
    const { d, t, c } = f;
    chrome(f, 'FIG.02', 'WI-FI COVERAGE / MESH');
    // floor plan
    d.poly([60, 70, 740, 70, 740, 520, 60, 520], c.line2, 1.5, true);
    d.poly([330, 70, 330, 230], c.line2, 1.5); d.poly([330, 290, 330, 520], c.line2, 1.5);
    d.poly([540, 300, 740, 300], c.line2, 1.5); d.poly([540, 300, 540, 380], c.line2, 1.5); d.poly([540, 440, 540, 520], c.line2, 1.5);
    const nodes = [[195, 170], [430, 220], [640, 420]];
    // coverage dot field
    for (let x = 76; x < 740; x += 18) for (let y = 86; y < 520; y += 18) {
      let s = 0; for (const [nx, ny] of nodes) s = Math.max(s, 1 - Math.hypot(x - nx, y - ny) / 290);
      let pulse = 0; nodes.forEach(([nx, ny], i) => { const r = ((t * 0.45 + i / 3) % 1) * 300; pulse = Math.max(pulse, 1 - Math.abs(Math.hypot(x - nx, y - ny) - r) / 18); });
      d.g.fillStyle = alpha(c.acc, clamp(0.06 + s * 0.5 + pulse * 0.4));
      d.g.fillRect(x - 1, y - 1, 2, 2);
    }
    // backhaul
    d.flow([195, 170, 430, 220], t, 0.45, 2, c.acc, alpha(c.acc, 0.4));
    d.flow([430, 220, 640, 420], t + 0.3, 0.45, 2, c.acc, alpha(c.acc, 0.4));
    // clients by VLAN
    const clients: [number, number, string, number][] = [
      [110, 120, 'POS', 0], [110, 460, 'POS', 0], [300, 470, 'CAM', 1], [700, 110, 'CAM', 1], [480, 470, 'CAM', 1],
      [260, 110, 'GUEST', 2], [600, 230, 'GUEST', 2], [700, 480, 'PC', 0], [400, 360, 'PC', 0],
    ];
    const dash = [[], [6, 4], [2, 3]];
    clients.forEach(([x, y, k, v], i) => {
      let best = nodes[0], bd = 1e9; for (const n of nodes) { const dd = Math.hypot(n[0] - x, n[1] - y); if (dd < bd) { bd = dd; best = n; } }
      d.poly([x, y, best[0], best[1]], alpha(c.fg, 0.22), 1, false, undefined, dash[v] as number[]);
      const q = (t * 0.5 + hash(i) ) % 1; const [qx, qy] = d.along([x, y, best[0], best[1]], i % 2 ? q : 1 - q);
      d.dot(qx, qy, 1.8, c.fg);
      d.rect(x - 15, y - 9, 30, 18, 4, c.line2, c.bg);
      d.text(k, x, y, c.muted, 8, 'center');
    });
    nodes.forEach(([x, y], i) => {
      d.circ(x, y, 15, c.acc, c.bg, 1.5);
      d.circ(x, y, 5, null, c.acc);
      d.text(i === 1 ? 'ROUTER' : `MESH-${i ? 2 : 1}`, x, y + 28, c.fg, 9, 'center', 500);
    });
    // legend
    const L: [string, number][] = [['VLAN 10 · касса и ПК', 0], ['VLAN 20 · камеры', 1], ['VLAN 30 · гости', 2]];
    L.forEach(([s, v], i) => { const y = 548 + (i % 3) * 0; const x = 60 + i * 220; d.poly([x, y, x + 26, y], c.fg, 1, false, undefined, dash[v] as number[]); d.text(s, x + 34, y, c.muted, 10); });
    d.text(`PING ${(4 + jitter(t, 1, 0.6)).toFixed(1)} ms · LOSS 0%`, 740, 32 + 24, c.dim, 9, 'right');
  },
};

// ─── POS: scan, total, receipt print and cut ────────────────────────────────
const pos: Scene = {
  w: 800, h: 600, still: 5.4,
  draw(f) {
    const { d, c } = f, T = 9, t = f.t % T;
    chrome(f, 'FIG.03', 'POS / CHECKOUT');
    const items: [string, number, number][] = [['Кабель USB-C', 12.5, 0.6], ['Мышь беспровод.', 38, 2.0], ['Термопаста 4г', 24, 3.2]];
    // product + scanner
    const scanK = items.findIndex(([, , at]) => t >= at && t < at + 0.9);
    const bx = 470, by = 420;
    d.rect(bx, by, 260, 90, 8, c.line2, c.panel);
    for (let i = 0; i < 34; i++) { const w = hash(i * 7) > 0.6 ? 3 : 1.4; d.rect(bx + 40 + i * 5.4, by + 22, w, 44, 0, null, alpha(c.fg, 0.75)); }
    d.text('4 810 268 031 995', bx + 130, by + 78, c.dim, 9, 'center');
    // scanner gun
    d.g.save(); d.g.translate(640, 270); d.g.rotate(-0.38);
    d.rect(-46, -22, 96, 40, 12, c.line2, c.bg, 1.2);
    d.rect(10, 14, 26, 62, 8, c.line2, c.bg, 1.2);
    d.rect(-40, -12, 6, 20, 2, null, alpha(c.hot, 0.6));
    d.line(16, 24, 16, 34, c.line2);
    d.g.restore();
    if (scanK >= 0) {
      const k = (t - items[scanK][2]) / 0.9, sx = bx + 36 + 190 * easeIO(k);
      d.poly([600, 284, sx - 30, by + 44, sx + 30, by + 44], null, 1, true, alpha(c.hot, 0.08));
      d.line(sx - 30, by + 44, sx + 30, by + 44, c.hot, 1.5);
      d.dot(600, 284, 3, c.hot, 10);
    }
    // POS screen list
    const sx0 = 430, sy0 = 80;
    d.rect(sx0, sy0, 330, 140, 8, c.line2, alpha(c.bg, 0.8));
    d.text('КАССА 01 · ЧЕК 0418', sx0 + 16, sy0 + 20, c.muted, 9);
    let sum = 0;
    items.forEach(([name, price, at], i) => {
      if (t < at + 0.8) return; const a = ease((t - at - 0.8) / 0.3);
      sum += price; const y = sy0 + 46 + i * 22;
      d.g.globalAlpha = a; d.text(name, sx0 + 16 + (1 - a) * 8, y, c.fg, 11); d.text(price.toFixed(2), sx0 + 314, y, c.fg, 11, 'right'); d.g.globalAlpha = 1;
    });
    d.line(sx0 + 16, sy0 + 116, sx0 + 314, sy0 + 116, c.line);
    d.text('ИТОГО', sx0 + 16, sy0 + 128, c.muted, 10); d.text(`${sum.toFixed(2)} BYN`, sx0 + 314, sy0 + 128, c.acc, 12, 'right', 600);
    // receipt printer
    const p0 = 4.4, pk = ease(win(t, p0, p0 + 2.4)), cutK = win(t, p0 + 2.8, T - 0.6);
    const px = 90, py = 380, pw = 260;
    const paperH = 250 * pk, lift = easeIO(cutK) * 70, pa = 1 - cutK;
    // paper
    if (pk > 0) {
      const top = py - paperH - lift;
      d.g.save(); d.g.globalAlpha = pa;
      d.g.beginPath(); d.g.rect(px + 30, top, pw - 60, paperH); d.g.clip();
      d.rect(px + 30, top, pw - 60, 250, 0, c.line2, alpha(c.fg, 0.06));
      const lines: [string, string][] = [['7LEVEL · МИНСК', ''], ['', ''], ['Кабель USB-C', '12.50'], ['Мышь беспровод.', '38.00'], ['Термопаста 4г', '24.00'], ['', ''], ['ИТОГО', '74.50'], ['КАРТА ****1995', '']];
      lines.forEach(([a, b], i) => {
        const y = top + 22 + i * 18; d.text(a, px + 44, y, i === 0 || i === 6 ? c.fg : c.muted, 10, 'left', i === 6 ? 600 : 400); if (b) d.text(b, px + pw - 44, y, c.fg, 10, 'right');
      });
      for (let i = 0; i < 22; i++) d.rect(px + 44 + i * 7.6, top + 176, hash(i * 3) > 0.5 ? 3 : 1.5, 30, 0, null, alpha(c.fg, 0.6));
      d.g.restore();
      if (cutK > 0 && cutK < 0.2) d.line(px + 20, py - lift * 0.1, px + pw - 20, py - lift * 0.1, c.acc, 1.5, [4, 3]);
    }
    d.rect(px, py, pw, 120, 12, c.line2, c.panel, 1);
    d.rect(px + 24, py - 4, pw - 48, 8, 4, c.line2, c.bg);
    d.dot(px + pw - 30, py + 94, 3, pk > 0 && pk < 1 ? c.acc : c.dim, pk > 0 && pk < 1 ? 8 : 0);
    d.text('THERMAL 80mm', px + 24, py + 94, c.dim, 9);
    // paid badge
    const paid = win(t, p0 + 2.6, p0 + 3);
    if (paid > 0) {
      d.g.globalAlpha = paid * (1 - win(t, T - 0.4, T));
      d.rect(430, 250, 140, 40, 20, c.acc, alpha(c.acc, 0.12), 1.2);
      d.poly([450, 270, 458, 278, 472, 262], c.acc, 2);
      d.text('ОПЛАЧЕНО', 520, 270, c.fg, 11, 'center', 600);
      d.g.globalAlpha = 1;
    }
  },
};

// ─── CCTV: field of view sweep, detection, timeline ─────────────────────────
const cctv: Scene = {
  w: 800, h: 600, still: 4,
  draw(f) {
    const { d, t, c } = f;
    chrome(f, 'FIG.04', 'CCTV / FIELD OF VIEW', 'REC');
    // shop plan
    d.rect(60, 70, 680, 400, 6, c.line2, null, 1.5);
    const shelves = [[170, 150, 200, 26], [170, 250, 200, 26], [170, 350, 200, 26], [470, 150, 26, 230], [600, 300, 100, 60]];
    shelves.forEach(([x, y, w, h]) => d.rect(x, y, w, h, 3, c.line2, c.panel));
    d.text('КАССА', 650, 330, c.dim, 9, 'center');
    // person path
    const path = [110, 440, 110, 210, 420, 210, 420, 310, 140, 310, 140, 420, 560, 420, 560, 240, 700, 240, 700, 420, 110, 440];
    const k = (t * 0.035) % 1, [mx, my] = d.along(path, k);
    for (let i = 1; i < 30; i++) { const [tx, ty] = d.along(path, (k - i * 0.004 + 1) % 1); d.dot(tx, ty, 1.2, alpha(c.fg, 0.4 * (1 - i / 30))); }
    // cameras
    const cams = [
      { x: 70, y: 80, a: 0.35 + Math.sin(t * 0.5) * 0.3, fov: 0.95, r: 560 },
      { x: 730, y: 460, a: Math.PI + 0.7 + Math.sin(t * 0.37 + 1) * 0.25, fov: 0.8, r: 430 },
    ];
    let seen = false;
    cams.forEach((cm, i) => {
      const a0 = cm.a - cm.fov / 2, a1 = cm.a + cm.fov / 2;
      d.g.beginPath(); d.g.moveTo(cm.x, cm.y); d.g.arc(cm.x, cm.y, cm.r, a0, a1); d.g.closePath();
      const gr = d.g.createRadialGradient(cm.x, cm.y, 0, cm.x, cm.y, cm.r); gr.addColorStop(0, alpha(c.acc, 0.16)); gr.addColorStop(1, alpha(c.acc, 0));
      d.g.fillStyle = gr; d.g.fill();
      d.line(cm.x, cm.y, cm.x + Math.cos(a0) * cm.r * 0.6, cm.y + Math.sin(a0) * cm.r * 0.6, alpha(c.acc, 0.4), 1, [3, 4]);
      d.line(cm.x, cm.y, cm.x + Math.cos(a1) * cm.r * 0.6, cm.y + Math.sin(a1) * cm.r * 0.6, alpha(c.acc, 0.4), 1, [3, 4]);
      d.circ(cm.x, cm.y, 9, c.acc, c.bg, 1.5); d.dot(cm.x, cm.y, 3, c.acc);
      d.text(`CAM-0${i + 1}`, cm.x + (i ? -16 : 16), cm.y + (i ? -16 : 16), c.fg, 9, i ? 'right' : 'left', 500);
      const ang = Math.atan2(my - cm.y, mx - cm.x), dist = Math.hypot(mx - cm.x, my - cm.y);
      let da = ang - cm.a; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
      if (Math.abs(da) < cm.fov / 2 && dist < cm.r) seen = true;
    });
    // person + detection box
    d.dot(mx, my, 5, seen ? c.fg : c.muted);
    if (seen) {
      const b = 22; const s = 7;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) d.poly([mx + sx * b, my + sy * (b - s), mx + sx * b, my + sy * b, mx + sx * (b - s), my + sy * b], c.acc, 1.5);
      d.rect(mx + b + 4, my - b, 92, 18, 3, null, alpha(c.acc, 0.16));
      d.text(`ЧЕЛОВЕК ${(0.94 + jitter(t, 2, 0.02)).toFixed(2)}`, mx + b + 10, my - b + 9, c.acc, 9);
    }
    // timeline
    const ty = 520; d.rect(60, ty, 680, 26, 4, c.line2, c.panel);
    for (let h = 0; h <= 24; h += 3) { const x = 60 + (h / 24) * 680; d.line(x, ty + 26, x, ty + 32, c.line2); d.text(n2(h), x, ty + 42, c.dim, 8, 'center'); }
    const head = ((t * 0.04) % 1);
    for (let i = 0; i < 40; i++) { const a = hash(i * 5.3), w = 4 + hash(i * 9.1) * 14; if (a < head) d.rect(60 + a * 680, ty + 6, w, 14, 2, null, alpha(c.acc, 0.5)); }
    d.line(60 + head * 680, ty - 4, 60 + head * 680, ty + 30, c.fg, 1.5);
    const rec = Math.sin(t * 5) > 0; d.dot(70, 500, 4, rec ? c.hot : alpha(c.hot, 0.25), rec ? 10 : 0);
    d.text('REC · АРХИВ 30 ДНЕЙ · ЗАПИСЬ ПО ДВИЖЕНИЮ', 82, 500, c.dim, 9);
  },
};

// ─── SERVER: rack + cluster dashboard ───────────────────────────────────────
const server: Scene = {
  w: 800, h: 600, still: 7,
  draw(f) {
    const { d, t, c } = f;
    chrome(f, 'FIG.05', 'PROXMOX CLUSTER');
    // rack
    const rx = 60, ry = 70, rw = 300;
    d.rect(rx, ry, rw, 480, 8, c.line2, c.panel, 1.5);
    for (let i = 0; i < 24; i++) d.circ(rx + 12, ry + 20 + i * 19, 1.6, c.line2);
    // switch
    let y = ry + 20;
    d.rect(rx + 26, y, rw - 52, 30, 4, c.line2, c.bg);
    for (let i = 0; i < 24; i++) { const on = hash(Math.floor(t * 8) + i * 3.1) > 0.45; d.rect(rx + 40 + i * 9.4, y + 8 + (i % 2) * 8, 6, 5, 1, null, on ? c.acc : c.line); }
    y += 44;
    ['pve-01', 'pve-02', 'pve-03'].forEach((name, s) => {
      d.rect(rx + 26, y, rw - 52, 64, 4, c.line2, c.bg);
      for (let b = 0; b < 8; b++) {
        d.rect(rx + 38 + b * 22, y + 10, 18, 44, 2, c.line2, null);
        const act = hash(Math.floor(t * 12) * 0.37 + b * 1.7 + s * 9) > 0.62;
        d.dot(rx + 47 + b * 22, y + 46, 1.8, act ? c.acc : c.line2, act ? 6 : 0);
      }
      d.text(name, rx + rw - 40, y + 20, c.fg, 9, 'right', 500);
      d.fan(rx + rw - 58, y + 42, 12, t * 14 + s, 1, false, 5);
      y += 76;
    });
    d.rect(rx + 26, y, rw - 52, 40, 4, c.line2, c.bg); d.text('NAS · BACKUP', rx + 40, y + 20, c.muted, 9);
    for (let b = 0; b < 4; b++) d.dot(rx + 180 + b * 20, y + 20, 2.2, (Math.floor(t * 2) + b) % 4 === 0 ? c.acc : c.line2);
    y += 54;
    d.rect(rx + 26, y, rw - 52, 50, 4, c.line2, c.bg); d.text('UPS', rx + 40, y + 25, c.muted, 9);
    d.rect(rx + 80, y + 19, 150, 12, 3, c.line2); d.rect(rx + 82, y + 21, 146 * 0.92, 8, 2, null, alpha(c.acc, 0.6)); d.text('92%', rx + 244, y + 25, c.fg, 9);

    // dashboard
    const px = 400, py = 70, pw = 360;
    d.rect(px, py, pw, 480, 8, c.line2, alpha(c.bg, 0.8));
    d.text('CLUSTER · 3 NODES', px + 18, py + 22, c.muted, 9); d.text('QUORUM OK', px + pw - 18, py + 22, c.acc, 9, 'right', 600);
    d.line(px, py + 38, px + pw, py + 38, c.line);
    ['pve-01', 'pve-02', 'pve-03'].forEach((nm, i) => {
      const yy = py + 62 + i * 26, v = 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(t * (0.7 + i * 0.3) + i * 2));
      d.text(nm, px + 18, yy, c.fg, 10); d.rect(px + 90, yy - 4, 200, 8, 4, null, c.line); d.rect(px + 90, yy - 4, 200 * v, 8, 4, null, c.acc);
      d.text(`${Math.round(v * 100)}%`, px + pw - 18, yy, c.muted, 9, 'right');
    });
    // containers
    d.text('CONTAINERS', px + 18, py + 158, c.muted, 9);
    const cs = ['n8n', 'zammad', 'postgres', 'grafana', 'prometheus', 'rabbitmq', 'airflow', 'zoraxy', 'immich', 'webui', 'ollama', 'site'];
    const restart = Math.floor(t / 3) % cs.length, rk = (t % 3) / 3;
    cs.forEach((nm, i) => {
      const cx = px + 18 + (i % 3) * 110, cy = py + 174 + Math.floor(i / 3) * 40;
      const r = i === restart && rk < 0.4;
      d.rect(cx, cy, 102, 30, 4, r ? c.warm : c.line2, r ? alpha(c.warm, 0.08) : null);
      d.dot(cx + 12, cy + 15, 2.6, r ? (Math.sin(t * 20) > 0 ? c.warm : c.line2) : c.acc);
      d.text(nm, cx + 22, cy + 15, r ? c.warm : c.fg, 9);
    });
    // backup
    const bk = (t % 8) / 8, bp = ease(win(bk, 0, 0.7));
    d.text('BACKUP · NIGHTLY', px + 18, py + 352, c.muted, 9);
    d.rect(px + 18, py + 366, pw - 36, 8, 4, null, c.line); d.rect(px + 18, py + 366, (pw - 36) * bp, 8, 4, null, c.acc);
    d.text(bk > 0.75 ? 'ВОССТАНОВЛЕНИЕ ПРОВЕРЕНО ✓' : `${Math.round(bp * 100)}% · 214 GB`, px + 18, py + 390, bk > 0.75 ? c.acc : c.fg, 10);
    // net throughput
    d.text('NET IN/OUT', px + 18, py + 420, c.muted, 9);
    d.graph(px + 18, py + 428, pw - 36, 40, (k) => 0.35 + 0.25 * Math.sin(k * 9 + t * 1.4) * Math.sin(k * 3 - t * 0.6) + 0.1 * Math.sin(k * 31 + t * 4), 1, c.acc, 1.2);
  },
};

// ─── AI: call → speech-to-text → LLM → action + operator hint ───────────────
const ai: Scene = {
  w: 800, h: 600, still: 7.5,
  draw(f) {
    const { d, c } = f, T = 11, t = f.t % T;
    chrome(f, 'FIG.06', 'AI SUPPORT PIPELINE');
    // incoming call waveform
    d.rect(40, 80, 250, 120, 8, c.line2, c.panel);
    d.text('ВХОДЯЩИЙ ЗВОНОК', 56, 100, c.muted, 9); d.text(`00:${n2(t)}`, 274, 100, c.dim, 9, 'right');
    const talking = t < 3.2;
    for (let i = 0; i < 44; i++) {
      const a = talking ? (0.25 + 0.75 * Math.abs(Math.sin(i * 0.7 + f.t * 9) * Math.sin(i * 0.23 + f.t * 3))) : 0.06;
      const h = 54 * a; d.rect(56 + i * 5, 150 - h / 2, 2.4, Math.max(2, h), 1, null, talking ? c.acc : c.line2);
    }
    // transcript
    const said = 'Где мой заказ 4821? Билеты не пришли.';
    const sk = clamp(t / 3.2); const shown = said.slice(0, Math.floor(said.length * sk));
    d.wrap(shown, 220, 10).forEach((l, i) => d.text(l, 56, 224 + i * 16, c.fg, 10));
    d.text('STT', 56, 266, c.dim, 9);
    // llm core
    const cx = 470, cy = 250, act = win(t, 2.8, 4.8) * (1 - win(t, 8, 9));
    d.flow([290, 140, 360, 140, 390, 200, cx - 86, cy], f.t, 0.5, 3, c.acc, alpha(c.acc, 0.3));
    for (let r = 0; r < 3; r++) {
      const R = 44 + r * 24, spin = (r % 2 ? -1 : 1) * f.t * (0.3 + r * 0.15) * (0.4 + act);
      d.circ(cx, cy, R, c.line2, null, 1, [2, 6], spin * 20);
      for (let k = 0; k < 5 + r * 2; k++) { const a = spin + (k / (5 + r * 2)) * TAU; d.dot(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 2.2, hash(k + r * 10 + Math.floor(f.t * 3)) > 0.5 - act * 0.3 ? c.acc : c.line2); }
    }
    // attention lines
    for (let k = 0; k < 8; k++) {
      const a1 = hash(k * 3 + Math.floor(f.t * 2)) * TAU, a2 = hash(k * 7 + Math.floor(f.t * 2)) * TAU;
      d.line(cx + Math.cos(a1) * 92, cy + Math.sin(a1) * 92, cx + Math.cos(a2) * 44, cy + Math.sin(a2) * 44, alpha(c.acc, 0.12 + act * 0.3), 1);
    }
    d.circ(cx, cy, 26, c.acc, c.bg, 1.5); d.text('LLM', cx, cy, c.fg, 11, 'center', 600);
    // action card
    const ak = ease(win(t, 4.6, 5.2));
    d.flow([cx + 92, cy - 20, 600, 150, 620, 150], f.t, 0.5, 2, ak > 0 ? c.acc : c.line2, alpha(c.acc, 0.3));
    d.g.globalAlpha = 0.25 + ak * 0.75;
    d.rect(600, 80, 170, 150, 8, ak > 0.9 ? c.acc : c.line2, alpha(c.bg, 0.9));
    d.text('ЗАКАЗ №4821', 616, 102, c.fg, 11, 'left', 600);
    d.text('статус: отправлен', 616, 126, c.muted, 10);
    const acts = ['найти заказ', 'проверить оплату', 'отправить билеты'];
    acts.forEach((a, i) => { const ok = t > 5 + i * 0.6; d.text((ok ? '✓ ' : '· ') + a, 616, 154 + i * 20, ok ? c.acc : c.dim, 10); });
    d.g.globalAlpha = 1;
    // operator hint
    const ok2 = win(t, 6.4, 6.8);
    d.flow([cx, cy + 92, cx, 400, 420, 420], f.t, 0.5, 2, ok2 > 0 ? c.acc : c.line2, alpha(c.acc, 0.3));
    d.rect(40, 330, 380, 200, 8, c.line2, c.panel);
    d.text('ZAMMAD · ПОДСКАЗКА ОПЕРАТОРУ', 56, 352, c.muted, 9);
    const reply = 'Здравствуйте! Билеты по заказу 4821 отправлены повторно на вашу почту. Проверьте папку «Спам». Хорошего дня!';
    const rk = clamp((t - 6.6) / 2.6);
    const rl = d.wrap(reply.slice(0, Math.floor(reply.length * rk)), 340, 10);
    rl.forEach((l, i) => d.text(l, 56, 384 + i * 18, c.fg, 10));
    if (rk > 0 && rk < 1 && Math.sin(f.t * 10) > 0 && rl.length) d.rect(58 + d.tw(rl[rl.length - 1], 10), 377 + (rl.length - 1) * 18, 6, 14, 0, null, c.acc);
    if (rk >= 1) { d.rect(56, 486, 110, 28, 6, c.acc, alpha(c.acc, 0.12)); d.text('Отправить', 111, 500, c.fg, 10, 'center', 600); }
    d.text('n8n · OpenRouter · Zammad', 760, 552, c.dim, 9, 'right');
  },
};

// ─── OFFICE: scheduled inspection sweep ─────────────────────────────────────
const office: Scene = {
  w: 800, h: 600, still: 6,
  draw(f) {
    const { d, c } = f, T = 9, t = f.t % T;
    chrome(f, 'FIG.07', 'OFFICE / SCHEDULED CHECK');
    d.rect(40, 70, 500, 470, 6, c.line2, null, 1.5);
    const sweep = easeIO(win(t, 0.4, 7));
    const devs: [number, number, string, string][] = [];
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) devs.push([110 + k * 150, 150 + r * 190, 'desk', `ПК-0${r * 3 + k + 1}`]);
    devs.push([480, 470, 'printer', 'МФУ'], [100, 480, 'router', 'Роутер'], [280, 480, 'cam', 'Камера']);
    const sx = 40 + 500 * sweep;
    devs.forEach(([x, y, kind, name], i) => {
      const done = sx > x + 10;
      if (kind === 'desk') {
        d.rect(x - 50, y - 20, 100, 70, 4, c.line2, c.panel);
        d.rect(x - 26, y - 12, 52, 30, 3, done ? c.acc : c.line2, c.bg, done ? 1.2 : 1);
        d.line(x, y + 18, x, y + 26, c.line2); d.line(x - 12, y + 26, x + 12, y + 26, c.line2);
        if (done) { d.text('>_', x - 14, y + 3, c.acc, 9); }
        d.circ(x - 8, y + 60, 10, c.line2, null);
      } else {
        d.rect(x - 26, y - 16, 52, 32, 4, done ? c.acc : c.line2, c.bg);
        d.text(kind === 'printer' ? 'MFP' : kind === 'router' ? 'RTR' : 'CAM', x, y, done ? c.acc : c.muted, 9, 'center');
      }
      const label = name; d.text(label, x, kind === 'desk' ? y - 32 : y - 26, c.dim, 9, 'center');
      if (done) { const pk = clamp((sx - x - 10) / 60); d.circ(x, y, 18 + pk * 28, alpha(c.acc, 0.6 * (1 - pk)), null, 1); }
    });
    // sweep beam
    if (sweep > 0 && sweep < 1) {
      const gr = d.g.createLinearGradient(sx - 60, 0, sx, 0); gr.addColorStop(0, alpha(c.acc, 0)); gr.addColorStop(1, alpha(c.acc, 0.14));
      d.g.fillStyle = gr; d.g.fillRect(sx - 60, 71, 60, 468);
      d.line(sx, 66, sx, 544, c.acc, 1.5);
    }
    // checklist
    d.rect(560, 70, 210, 470, 6, c.line2, alpha(c.bg, 0.8));
    d.text('ПЛАНОВЫЙ ОБХОД', 576, 92, c.muted, 9); d.text(`${Math.round(sweep * 100)}%`, 754, 92, c.fg, 9, 'right');
    d.line(560, 108, 770, 108, c.line);
    const tasks = ['Обновления Windows', 'Антивирус и лицензии', 'Резервные копии', 'Диски и SMART', 'Принтер · картридж', 'Wi-Fi и роутер', 'Архив камер', '1С · базы'];
    tasks.forEach((s, i) => {
      const y = 132 + i * 44, ok = sweep > (i + 1) / (tasks.length + 0.5);
      d.circ(586, y, 9, ok ? c.acc : c.line2, ok ? alpha(c.acc, 0.14) : null);
      if (ok) d.poly([581, y, 585, y + 4, 591, y - 4], c.acc, 1.5);
      d.text(s, 604, y, ok ? c.fg : c.muted, 10);
    });
    const done = win(t, 7.2, 7.6) * (1 - win(t, 8.6, 9));
    if (done > 0) { d.g.globalAlpha = done; d.text('ВСЁ РАБОТАЕТ', 665, 516, c.acc, 11, 'center', 600); d.g.globalAlpha = 1; }
  },
};

// ─── LEVELS: seven isometric layers, signal climbs from hardware to AI ──────
const levels: Scene = {
  w: 800, h: 600, still: 5,
  draw(f) {
    const { d, c } = f, T = 8.4, t = f.t % T;
    chrome(f, 'FIG.08', 'SEVEN LEVELS');
    const names = ['Железо', 'Сеть', 'Периферия', 'Серверы', 'Данные', 'Автоматизация', 'AI'];
    const cx = 300, w = 210, h = 64, step = 60, base = 500;
    const cur = t / T * 7.6;
    // vertical beam
    const top = base - Math.min(cur, 6) * step;
    d.line(cx, base, cx, top, alpha(c.acc, 0.7), 1.5);
    for (let i = 0; i < 7; i++) {
      const on = cur >= i, k = clamp(cur - i), lift = on ? -ease(Math.min(1, k * 2)) * 6 * (1 - clamp(k - 0.6)) : 0;
      const y = base - i * step + lift;
      const pts = [cx, y - h / 2, cx + w, y, cx, y + h / 2, cx - w, y];
      d.poly(pts, on ? c.acc : c.line2, on ? 1.4 : 1, true, on ? alpha(c.acc, 0.05 + 0.1 * (1 - clamp(k - 0.5))) : alpha(c.bg, 0.85));
      // inner pattern per layer
      for (let j = 1; j < 4; j++) { const q = j / 4; d.line(lerp(cx - w, cx, q), lerp(y, y - h / 2, q), lerp(cx, cx + w, q), lerp(y + h / 2, y, q), on ? alpha(c.acc, 0.2) : c.line); }
      // label
      const lx = cx + w + 40;
      d.line(cx + w, y, lx - 6, y, on ? alpha(c.acc, 0.6) : c.line, 1, [2, 3]);
      d.text(`L${i + 1}`, lx, y, on ? c.acc : c.dim, 11, 'left', 600);
      d.text(names[i], lx + 30, y, on ? c.fg : c.muted, 12, 'left', 400, false);
      if (on && k < 1) d.dot(cx, y, 4, c.acc, 14);
    }
    if (cur > 7) { const a = win(t, T * 0.92, T); d.g.globalAlpha = 1 - a; d.text('ОТ РОЗЕТКИ ДО AI', cx, 60 + 4, c.acc, 11, 'center', 600); d.g.globalAlpha = 1; }
  },
};

// ─── CONTACT: message travels to the phone, reply comes back ────────────────
const contact: Scene = {
  w: 800, h: 600, still: 7,
  draw(f) {
    const { d, c } = f, T = 10, t = f.t % T;
    chrome(f, 'FIG.09', 'CHANNEL / TELEGRAM');
    // studio node
    const sx = 160, sy = 300;
    d.rect(sx - 70, sy - 52, 140, 104, 10, c.acc, c.panel, 1.2);
    d.text('>_ 7level', sx, sy - 10, c.fg, 13, 'center', 600);
    d.text('Минск', sx, sy + 16, c.muted, 10, 'center');
    for (let i = 0; i < 3; i++) { const r = ((f.t * 0.6 + i / 3) % 1); d.circ(sx, sy, 80 + r * 90, alpha(c.acc, 0.25 * (1 - r)), null, 1); }
    // link
    const link = [sx + 70, sy, 360, sy, 420, 240, 520, 240];
    d.flow(link, f.t, 0.6, 3, c.acc, alpha(c.acc, 0.3));
    // phone
    const px = 520, py = 70, pw = 220, ph = 470;
    d.rect(px, py, pw, ph, 28, c.line2, c.panel, 1.5);
    d.rect(px + 80, py + 14, 60, 8, 4, null, c.line);
    d.text('7level', px + 24, py + 48, c.fg, 11, 'left', 600); d.text('в сети', px + 24, py + 64, c.acc, 9);
    d.line(px, py + 80, px + pw, py + 80, c.line);
    const msgs: [string, boolean, number][] = [
      ['Ноутбук греется и выключается', true, 0.6],
      ['Привезите сегодня до 19:00, диагностика 15 минут', false, 2.6],
      ['Отлично, еду', true, 5.2],
      ['Готово: чистка и термопаста, 64°C под нагрузкой', false, 7.0],
    ];
    let y = py + 100;
    const vis = msgs.filter(([, , at]) => t > at);
    const typingFor = msgs.find(([, me, at]) => !me && t > at - 1.1 && t <= at);
    const shift = Math.max(0, vis.length - 3) * 0;
    vis.forEach(([s, me, at]) => {
      const lines = d.wrap(s, 150, 10), bh = lines.length * 16 + 14, bw = Math.max(...lines.map((l) => d.tw(l, 10))) + 22;
      const a = ease((t - at) / 0.35);
      const bx = me ? px + pw - 14 - bw : px + 14;
      d.g.globalAlpha = a;
      d.rect(bx, y + (1 - a) * 8 - shift, bw, bh, 10, me ? null : c.line2, me ? alpha(c.acc, 0.18) : c.bg);
      lines.forEach((l, i) => d.text(l, bx + 11, y + 15 + i * 16 + (1 - a) * 8, c.fg, 10));
      d.g.globalAlpha = 1; y += bh + 10;
    });
    if (typingFor) { d.rect(px + 14, y, 58, 26, 13, c.line2, c.bg); for (let i = 0; i < 3; i++) d.dot(px + 30 + i * 13, y + 13, 2.6, alpha(c.fg, 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(f.t * 8 - i)))); }
    const out = win(t, T - 0.5, T); if (out > 0) { d.g.fillStyle = alpha(c.panel, out); d.g.fillRect(px + 2, py + 82, pw - 4, ph - 112); }
    d.rect(px + 14, py + ph - 46, pw - 28, 30, 15, c.line2, null); d.text('Сообщение', px + 30, py + ph - 31, c.dim, 10);
  },
};

export const scenes: Record<string, Scene> = { hero, pc, net, pos, cctv, server, ai, office, levels, contact };
export type { Draw };
