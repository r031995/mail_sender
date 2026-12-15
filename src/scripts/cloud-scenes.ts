// The objects, generated as points. One per service, plus the office the hero shows.
// Groups in the office match the six rows of the audit register: 1 computers, 2 network,
// 3 printers and tills, 4 cameras, 5 backups, 6 software (the screens); 0 is the room.
import { B, type Scene } from './cloud-build';

/** The office, oblique from above: desks, the rack, the MFU, the till, cameras, the NAS. */
function office(found: number[] = [4, 5], lone = false): Scene {
  // lone: one lime zone only (the first camera's view), with a callout pinned to it, for the heroes
  const b = new B(7);
  let camNo = 0;
  const F = (g: number) => b.as(g, found.includes(g) && (!lone || (g === 4 && camNo === 0)) ? 1 : 0);
  const W = 160, D = 100, H = 30;
  // floor as a scanned grid, walls on two sides with windows
  F(0); b.grid([0, 0, 0], [W, 0, 0], [0, 0, D], 150, 94, 0.5);
  b.edges(0, 0, 0, W, H, D, 0.9);
  for (let x = 0; x < W; x += 1.6) for (let y = 0; y < H; y += 1.6) {
    const win = y > 10 && y < 24 && ((x > 20 && x < 52) || (x > 70 && x < 102) || (x > 120 && x < 150));
    if (!win || b.r() < 0.08) b.pt(x + b.j(0.4), y + b.j(0.4), 0);
  }
  for (let z = 0; z < D; z += 1.6) for (let y = 0; y < H; y += 1.6) {
    const door = z > 64 && z < 80 && y < 22;
    if (!door) b.pt(0, y + b.j(0.4), z + b.j(0.4));
  }
  // a glass partition for the meeting room
  b.seg(110, 0, 60, 110, 22, 60, 0.8); b.seg(110, 0, 60, 160, 0, 60, 0.8); b.seg(110, 22, 60, 160, 22, 60, 1.4);
  b.arcY(110, 0.2, 76, 14, -Math.PI / 2, 0);
  // desks: two rows of four, each with a monitor, a tower and a chair
  const desk = (x: number, z: number, face: number) => {
    F(0); b.solid(x, 7, z, x + 16, 7.6, z + 8, 1.2, 0.7);
    b.seg(x + 0.5, 0, z + 0.5, x + 0.5, 7, z + 0.5); b.seg(x + 15.5, 0, z + 0.5, x + 15.5, 7, z + 0.5);
    b.seg(x + 0.5, 0, z + 7.5, x + 0.5, 7, z + 7.5); b.seg(x + 15.5, 0, z + 7.5, x + 15.5, 7, z + 7.5);
    b.disc(x + 8, 4.4, z + 8 + face * 5, 'y', 0, 2.6, 26); b.seg(x + 8, 0, z + 8 + face * 5, x + 8, 4.4, z + 8 + face * 5, 0.6);
    const mz = face > 0 ? z + 1.5 : z + 6.5;
    F(1); b.edges(x + 4, 8.4, mz, x + 12, 13.4, mz + 0.4, 0.45); b.seg(x + 8, 7.6, mz, x + 8, 8.4, mz, 0.4);
    b.solid(x + 12.5, 0, z + 1, x + 15, 5.5, z + 6, 1.2, 0.5);
    F(6); b.quad([x + 4.3, 8.7, mz + 0.2], [7.4, 0, 0], [0, 4.4, 0], 60, 0.05);
  };
  for (let i = 0; i < 4; i++) { desk(14 + i * 22, 14, 1); desk(14 + i * 22, 30, -1); }
  // laptops on the second row
  F(1); b.edges(30, 7.6, 32, 36, 8, 36, 0.4);
  // meeting table
  F(0); b.solid(122, 7, 72, 150, 7.6, 88, 0.7, 0.8);
  // the rack in the corner, with a switch, cables and an access point
  F(2); b.solid(2, 0, 84, 12, 26, 96, 0.35, 0.6);
  for (let u = 4; u < 24; u += 2.2) b.seg(2.4, u, 96, 11.6, u, 96, 0.35);
  for (let i = 0; i < 10; i++) { const x = 3.4 + i * 0.85; b.bez([x, 20, 96], [x, 18, 99], [x + 3, 14, 99], [x + 2, 12, 96], 12, 0.15); }
  b.seg(12, 25, 90, 60, 29, 1, 1.1); // cable tray to the desks
  b.disc(80, 29.6, 50, 'y', 0, 2.4, 40); b.ring(80, 29.6, 50, 'y', 2.6, 24);
  // the NAS with the backups, in the rack
  F(5); b.solid(3, 4, 88, 11, 10, 95.5, 6, 0.3);
  // the MFU and the till at the reception
  F(3); b.solid(60, 0, 82, 72, 11, 94, 0.9, 0.5); b.solid(61, 11, 83, 71, 12.5, 93, 1.4, 0.5);
  F(0); b.solid(84, 0, 70, 104, 10, 78, 0.5, 0.8);
  F(3); b.solid(88, 10, 72, 93, 13, 76, 2, 0.35); b.quad([88.3, 13, 71.4], [4.4, 0, 0], [0, 4, -1.8], 30, 0.05);
  b.solid(96, 10, 73, 99, 11, 77, 2.5, 0.3);
  // cameras on the walls, each with its field of view: dotted rays, and the floor it covers
  const cam = (x: number, y: number, z: number, tx: number, tz: number) => {
    F(4); b.cyl(x, y, z, 'y', 1.4, 2.4, 90); b.disc(x, y, z, 'y', 0, 1.4, 30);
    const corners = [[tx - 14, tz - 10], [tx + 14, tz - 10], [tx + 14, tz + 10], [tx - 14, tz + 10]];
    b.as(4, 0);
    for (const [cx, cz] of corners) b.seg(x, y, z, cx, 0.3, cz, 1.8, 0.15);
    F(4); b.grid([tx - 14, 0.35, tz - 10], [28, 0, 0], [0, 0, 20], 30, 22, 0.6);
    if (camNo === 0) b.anchorAt = [tx, 0.4, tz];
    camNo++;
  };
  cam(3, 27, 3, 40, 50); cam(157, 27, 3, 128, 30);
  return b.build({ elev: 0.62, spin: 120, yaw0: -0.55, sweep: 'x', zoom: 1.04, fitH: 2.2, size: 1.7 });
}

/** A PC tower with the side panel off: board, tower cooler, GPU, PSU, fans. */
function pc(): Scene {
  const b = new B(11);
  b.as(0);
  b.edges(0, 0, 0, 21, 45, 45, 0.35);
  b.shell(0, 0, 0, 21, 45, 45, 0.25, 'r');
  // motherboard on the tray, with RAM slots and the socket
  b.grid([1.2, 13, 4], [0, 30, 0], [0, 0, 30], 46, 46, 0.4);
  for (let i = 0; i < 4; i++) b.solid(1.4, 24, 26 + i * 1.3, 4.2, 37, 26.6 + i * 1.3, 2, 0.3);
  // tower cooler: horizontal fins stacked up, a fan on its front
  for (let y = 27; y <= 40; y += 0.9) b.quad([3, y, 13], [12, 0, 0], [0, 0, 9], 42, 0.03);
  b.edges(3, 27, 13, 15, 40.4, 22, 0.3);
  b.fan(9, 33.5, 12.4, 'z', 6.2, 7, 1.4);
  // GPU across the board, two fans underneath
  b.solid(3, 15, 3, 14.5, 19, 33, 0.7, 0.35);
  b.fan(8.75, 14.8, 11, 'y', 4.6, 9, 1.2); b.fan(8.75, 14.8, 23, 'y', 4.6, 9, 1.2);
  // PSU at the bottom, front intake fans, rear exhaust
  b.solid(1, 1, 28, 20, 9, 44, 0.8, 0.4);
  b.fan(10.5, 20, 0.4, 'z', 6.5, 7, 1.1); b.fan(10.5, 34, 0.4, 'z', 6.5, 7, 1.1);
  b.fan(10.5, 37, 44.6, 'z', 5.2, 7, 1);
  // an NVMe drive on the board
  b.solid(1.6, 21.5, 8, 2.2, 22.4, 18, 3, 0.25);
  // found: the thermal interface under the cooler
  b.as(0, 1); b.grid([2.6, 31, 15.5], [0, 4, 0], [0, 0, 4], 12, 12, 0.2);
  return b.build({ elev: 0.32, spin: 70, yaw0: 0.9, sweep: 'y', zoom: 0.95, size: 1.3 });
}

/** A wall rack: patch panel, switch, router, a Wi-Fi router on the shelf, cables between ports. */
function net(): Scene {
  const b = new B(23);
  b.as(0);
  const W = 60, H = 100, Dp = 50;
  for (const [x, z] of [[0, 0], [W, 0], [0, Dp], [W, Dp]]) b.seg(x, 0, z, x, H, z, 0.35);
  b.edges(0, 0, 0, W, H, Dp, 0.45);
  b.grid([0, 0, 0], [0, H, 0], [0, 0, Dp], 30, 16, 0.4); b.grid([W, 0, 0], [0, H, 0], [0, 0, Dp], 30, 16, 0.4);
  for (let y = 4; y < H; y += 1.8) { b.pt(3, y, Dp); b.pt(W - 3, y, Dp); }
  const unit = (y: number, h: number, ports: number, dens = 1.2) => {
    b.solid(4, y, 6, W - 4, y + h, Dp - 0.5, 0.06, 0.4);
    b.quad([4, y, Dp - 0.5], [W - 8, 0, 0], [0, h, 0], Math.round((W - 8) * h * dens), 0.03);
    for (let i = 0; i < ports; i++) { const px = 10 + i * ((W - 22) / ports); b.edges(px, y + h * 0.3, Dp - 0.6, px + 1.3, y + h * 0.7, Dp - 0.2, 0.25); }
  };
  unit(84, 4.4, 24);  // patch panel
  unit(74, 4.4, 24);  // switch
  unit(60, 4.4, 4);   // router
  unit(6, 12, 0, 0.5); // UPS
  // shelf with a Wi-Fi router and its antennas
  b.grid([4, 40, 8], [W - 8, 0, 0], [0, 0, Dp - 10], 26, 16, 0.3);
  b.solid(16, 40.5, 20, 44, 44, 38, 0.8, 0.4);
  for (const x of [19, 26, 34, 41]) b.seg(x, 44, 22, x + b.j(3), 55, 22 - 3, 0.35);
  // patch cords from panel to switch, sagging out of the rack
  for (let i = 0; i < 24; i++) {
    const px = 10.6 + i * ((W - 22) / 24), sx = 10.6 + ((i * 7) % 24) * ((W - 22) / 24);
    b.bez([px, 86.2, Dp], [px, 84, Dp + 9 + (i % 4)], [sx, 80, Dp + 9 + (i % 3)], [sx, 76.2, Dp], 26, 0.12);
  }
  // uplink bundle down the side into the floor
  for (let i = 0; i < 5; i++) b.bez([W - 6, 76, Dp], [W + 4 + i * 0.6, 70, Dp + 2], [W + 4 + i * 0.6, 20, Dp - 10], [W + 2, 0, Dp - 14 - i], 60, 0.15);
  // found: live port lights on the switch
  b.as(0, 1);
  for (let i = 0; i < 24; i += 1) if (i % 3 !== 1) b.disc(10.6 + i * ((W - 22) / 24), 77.4, Dp - 0.1, 'z', 0, 0.35, 6);
  return b.build({ elev: 0.18, spin: 0, swing: 0.62, period: 22, yaw0: 0.35, sweep: 'y', zoom: 1.0, size: 1.3 });
}

/** A receipt printer with its paper curling out, a card terminal and a barcode scanner. */
function pos(): Scene {
  const b = new B(31);
  b.as(0);
  b.grid([-30, 0, -24], [70, 0, 0], [0, 0, 48], 60, 40, 0.5); // the counter
  // receipt printer: body, rounded front, lid line
  b.solid(-8, 0, -8, 8, 12, 10, 1.3, 0.35);
  b.cyl(0, 12, 0, 'x', 3, 0, 0);
  for (let i = 0; i < 60; i++) { const t = (i / 60) * Math.PI; b.seg(-8, 12 + Math.sin(t) * 2, 10 - (1 - Math.cos(t)) * 9, 8, 12 + Math.sin(t) * 2, 10 - (1 - Math.cos(t)) * 9, 0.6, 0.05); }
  b.seg(-6, 13.5, 2, 6, 13.5, 2, 0.25);
  // the receipt curling up and over, printed lines on it
  for (let k = 0; k <= 140; k++) {
    const s = k / 140, ang = s * Math.PI * 1.05, r = 9 - s * 3;
    const y = 14 + Math.sin(ang) * r * 1.4, z = 2 + (1 - Math.cos(ang)) * r * 0.9;
    for (let x = -5.5; x <= 5.5; x += 0.8) b.pt(x + b.j(0.1), y, z);
    if (k % 6 === 0 && k > 10) for (let x = -4.5; x <= 4.5 - (k % 4) * 1.5; x += 0.35) b.pt(x, y + 0.15, z + 0.15);
  }
  // card terminal: body, screen, keypad
  b.solid(16, 0, -4, 25, 3.2, 14, 1.1, 0.35);
  b.quad([16.8, 3.3, 5], [7.4, 0, 0], [0, 0, 7], 70, 0.04);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) b.disc(17.8 + c * 2.7, 3.35, -2.3 + r * 1.7, 'y', 0, 0.55, 8);
  // barcode scanner: head and handle
  b.solid(-26, 0, 6, -18, 2, 14, 0.8, 0.5);
  b.solid(-25, 2, 8, -20, 15, 12, 0.6, 0.4);
  b.solid(-27, 15, 4, -18, 19, 14, 0.9, 0.35);
  // found: the scan line on the counter
  b.as(0, 1); b.seg(-27, 0.2, -6, -15, 0.2, -6, 0.15, 0.05); b.seg(-24, 18, 4.2, -21, 0.2, -6, 0.5, 0.08);
  return b.build({ elev: 0.5, spin: 70, yaw0: -0.4, sweep: 'x', zoom: 1.05, size: 1.3 });
}

/** A bullet camera on a bracket high on a wall, its field of view on the floor. */
function cctv(): Scene {
  const b = new B(43);
  b.as(0);
  // wall and floor
  for (let x = -40; x <= 40; x += 1.8) for (let y = 0; y <= 70; y += 1.8) b.pt(x + b.j(0.6), y + b.j(0.6), -1 + b.j(0.3));
  b.grid([-40, 0, -1], [80, 0, 0], [0, 0, 90], 46, 50, 0.5);
  // bracket and camera body pointing down and out
  b.solid(-3, 56, -1, 3, 62, 0, 2, 0.3);
  b.seg(0, 59, 0, 0, 59, 5, 0.2); b.sphere(0, 59, 5, 1.2, 40);
  const tilt = 0.45;
  const at = (s: number, rx: number, ry: number) => [rx, 59 + 1.4 + ry * Math.cos(tilt) - s * Math.sin(tilt), 5 + s * Math.cos(tilt) + ry * Math.sin(tilt)];
  for (let i = 0; i < 520; i++) { const t = b.r() * Math.PI * 2, s = b.r() * 16; const p = at(s, Math.cos(t) * 2.6, Math.sin(t) * 2.6); b.pt(p[0], p[1], p[2]); }
  for (let i = 0; i < 220; i++) { const t = b.r() * Math.PI, s = -1 + b.r() * 19; const p = at(s, Math.cos(t) * 3.4, Math.abs(Math.sin(t)) * 3.4 + 0.4); b.pt(p[0], p[1], p[2]); }
  const lens = at(16, 0, 0);
  for (let i = 0; i < 60; i++) { const t = (i / 60) * Math.PI * 2; const p = at(16, Math.cos(t) * 2.6, Math.sin(t) * 2.6); b.pt(p[0], p[1], p[2]); }
  b.disc(lens[0], lens[1], lens[2], 'z', 0, 1.2, 16);
  // field of view: four dotted edges to the floor
  const foot = [[-24, 34], [24, 34], [34, 84], [-34, 84]];
  for (const [x, z] of foot) b.seg(lens[0], lens[1], lens[2], x, 0.2, z, 1.2, 0.15);
  // a dome camera further along the wall
  b.sphere(30, 64, 2, 2.6, 120); b.disc(30, 66.5, 1, 'y', 0, 3.4, 40);
  // found: the area the camera sees, measured on the floor
  b.as(0, 1);
  for (let i = 0; i < 4; i++) { const [ax, az] = foot[i], [bx, bz] = foot[(i + 1) % 4]; b.seg(ax, 0.3, az, bx, 0.3, bz, 0.7, 0.1); }
  b.quad([-24, 0.25, 34], [48, 0, 0], [-10, 0, 50], 0, 0);
  for (let i = 0; i < 420; i++) { const s = b.r(), t = b.r(); const x0 = -24 - 10 * t, x1 = 24 + 10 * t; b.pt(x0 + (x1 - x0) * s, 0.25, 34 + 50 * t); }
  return b.build({ elev: 0.42, spin: 0, swing: 0.7, period: 24, yaw0: 0.55, sweep: 'z', zoom: 1.08, size: 1.3 });
}

/** A rack server pulled out on its rails, lid off: drive bays, fan wall, two CPUs, memory. */
function server(): Scene {
  const b = new B(59);
  b.as(0);
  const W = 44, H = 9, L = 70;
  b.edges(0, 0, 0, W, H, L, 0.3);
  b.grid([0, 0, 0], [W, 0, 0], [0, 0, L], 44, 70, 0.4);
  b.shell(0, 0, 0, W, H, L, 0.5, 'tbf');
  // rails, and a closed server under it in the rack
  b.seg(-1.5, 3, -16, -1.5, 3, L, 0.4); b.seg(W + 1.5, 3, -16, W + 1.5, 3, L, 0.4);
  b.seg(-1.5, 1, -16, -1.5, 1, L, 0.4); b.seg(W + 1.5, 1, -16, W + 1.5, 1, L, 0.4);
  // twelve drive caddies at the front
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.solid(2 + i * 10.4, 0.4 + j * 2.8, 58, 11.6 + i * 10.4, 2.6 + j * 2.8, L, 0.25, 0.4, 'tb');
  // fan wall
  for (let i = 0; i < 6; i++) b.fan(4 + i * 7.2, 4.5, 50, 'z', 3.2, 5, 1.6);
  // two CPU heatsinks with fins, memory on both sides
  for (const cx of [11, 33]) {
    for (let x = cx - 5; x <= cx + 5; x += 0.8) b.quad([x, 1, 30], [0, 6.5, 0], [0, 0, 11], 26, 0.03);
    b.edges(cx - 5, 1, 30, cx + 5, 7.5, 41, 0.3);
    for (let k = 0; k < 6; k++) { const x = cx - 9 + (k < 3 ? k : k + 12) * 0.85; b.quad([x, 0.5, 27], [0, 4.4, 0], [0, 0, 17], 50, 0.02); }
  }
  // two PSUs at the back
  b.solid(30, 0.5, 0.5, 43.5, 4.2, 22, 0.4, 0.4); b.solid(30, 4.6, 0.5, 43.5, 8.3, 22, 0.4, 0.4);
  // found: the one drive that failed its check
  b.as(0, 1); b.solid(12.4, 0.4 + 2.8, 58, 22, 2.6 + 2.8, L, 0.9, 0.25, 'tb');
  return b.build({ elev: 0.58, spin: 70, yaw0: 2.5, sweep: 'z', zoom: 1.02, size: 1.25 });
}

/** Documents and messages flowing into one node and leaving as answers. */
function ai(): Scene {
  const b = new B(71);
  b.as(0);
  // the node: a shell with an equator and two meridians
  b.sphere(0, 0, 0, 9, 700);
  b.ring(0, 0, 0, 'y', 12.5, 140); b.ring(0, 0, 0, 'x', 12.5, 140, 0.08);
  // the track, dotted, in and out
  const path = (s: number): [number, number, number] => {
    // s in [-1, 1]: -1 far left, 0 the node, 1 far right; a gentle S on the way
    const x = s * 44, y = Math.sin(s * 2.2) * 5 * (1 - Math.abs(s) * 0.4), z = Math.cos(s * 1.7) * 9 - 9;
    return [x, y, z];
  };
  for (let s = -1; s <= 1; s += 0.008) { if (Math.abs(s) < 0.22) continue; const [x, y, z] = path(s); b.pt(x, y - 10, z); }
  // moving items: sheets coming in, smaller answers going out
  type Item = { from: number; count: number; shape: number[]; phase: number; out: boolean };
  const items: Item[] = [];
  const sheet = (w: number, h: number, lines: boolean) => {
    const sh: number[] = [];
    for (let i = 0; i < 70; i++) { const u = b.r(), v = b.r(); sh.push((u - 0.5) * w, (v - 0.5) * h, 0); }
    const step = w / 10;
    for (let x = -w / 2; x <= w / 2; x += step) { sh.push(x, -h / 2, 0, x, h / 2, 0); }
    for (let y = -h / 2; y <= h / 2; y += step) { sh.push(-w / 2, y, 0, w / 2, y, 0); }
    if (lines) for (let r = 0; r < 6; r++) { const yy = h / 2 - 2 - r * (h - 4) / 6, len = w * (r % 3 === 2 ? 0.45 : 0.75); for (let x = -w / 2 + 1.2; x < -w / 2 + 1.2 + len; x += 0.5) sh.push(x, yy, 0.05); }
    return sh;
  };
  const bubble = (w: number, h: number) => {
    const sh: number[] = [];
    for (let i = 0; i < 90; i++) { const t = (i / 90) * Math.PI * 2; sh.push(Math.cos(t) * w / 2, Math.sin(t) * h / 2, 0); }
    for (let i = 0; i < 40; i++) { const u = b.r() * 2 - 1, v = b.r() * 2 - 1; if (u * u + v * v < 1) sh.push(u * w * 0.45, v * h * 0.4, 0); }
    for (let i = 0; i < 10; i++) sh.push(-w * 0.3 - i * 0.3, -h / 2 - i * 0.25, 0);
    return sh;
  };
  const N_IN = 7, N_OUT = 3;
  for (let i = 0; i < N_IN; i++) {
    const shape = i % 3 === 1 ? bubble(13, 9) : sheet(11, 15, true);
    items.push({ from: b.n, count: shape.length / 3, shape, phase: i / N_IN, out: false });
    for (let k = 0; k < shape.length / 3; k++) b.pt(0, 0, 0);
  }
  b.as(0, 1);
  for (let i = 0; i < N_OUT; i++) {
    const shape = i % 2 ? bubble(10, 6.5) : sheet(8, 11, true);
    items.push({ from: b.n, count: shape.length / 3, shape, phase: i / N_OUT + 0.08, out: true });
    for (let k = 0; k < shape.length / 3; k++) b.pt(0, 0, 0);
  }
  return b.build({ elev: 0.34, spin: 0, swing: 0.5, period: 26, yaw0: 0.2, sweep: 'x', zoom: 1.0, size: 1.3 }, (k, cx, cy, cz) => (t, p) => {
    for (const it of items) {
      const cyc = (t / 14 + it.phase) % 1;
      const s = it.out ? 0.16 + cyc * 0.84 : -1 + cyc * 0.84;
      const [x, y, z] = path(s);
      const near = Math.max(0, 1 - Math.abs(s) / 0.3); // shrink into the node, grow out of it
      const sc = it.out ? Math.min(1, 0.3 + (s - 0.16) * 4) : 1 - near * 0.75;
      const yaw = s * 0.6;
      const c = Math.cos(yaw), si = Math.sin(yaw);
      for (let q = 0; q < it.count; q++) {
        const lx = it.shape[q * 3] * sc, ly = it.shape[q * 3 + 1] * sc, lz = it.shape[q * 3 + 2] * sc;
        const i = (it.from + q) * 3;
        p[i] = (x + lx * c + lz * si - cx) * k; p[i + 1] = (y + 5 + ly - cy) * k; p[i + 2] = (z - lx * si + lz * c - cz) * k;
      }
    }
  });
}

/** The office from above: walls cut at desk height, workstations, the meeting room, the server closet. */
function plan(): Scene {
  const b = new B(83);
  b.as(0);
  const W = 120, D = 80, h = 7;
  b.grid([0, 0, 0], [W, 0, 0], [0, 0, D], 72, 48, 0.5);
  const wall = (x0: number, z0: number, x1: number, z1: number) => { for (let y = 0; y <= h; y += 0.8) b.seg(x0, y, z0, x1, y, z1, 0.5, 0.06); };
  wall(0, 0, W, 0); wall(0, D, W, D); wall(0, 0, 0, 36); wall(0, 46, 0, D); wall(W, 0, W, D);
  wall(80, 0, 80, 30); wall(80, 40, 80, D); wall(80, 30, 80, 30.5);
  wall(0, 62, 18, 62); wall(18, 62, 18, 68); wall(18, 76, 18, D);
  b.arcY(0, 0.3, 36, 10, 0, Math.PI / 2); b.arcY(80, 0.3, 30, 10, Math.PI / 2, Math.PI); b.arcY(18, 0.3, 68, 8, -Math.PI / 2, 0);
  // workstations in two benches
  const ws = (x: number, z: number, flip: boolean) => {
    b.solid(x, 4.5, z, x + 14, 5, z + 7, 1.2, 0.6);
    const mz = flip ? z + 5.8 : z + 1.2;
    b.edges(x + 4, 5, mz, x + 10, 9, mz + 0.3, 0.4);
    b.disc(x + 7, 2.6, flip ? z - 3.5 : z + 10.5, 'y', 0, 2.3, 22);
  };
  for (let i = 0; i < 4; i++) { ws(10 + i * 16, 14, true); ws(10 + i * 16, 21, false); }
  for (let i = 0; i < 3; i++) { ws(26 + i * 16, 46, true); ws(26 + i * 16, 53, false); }
  // meeting room table and chairs
  b.solid(88, 4.5, 46, 112, 5, 64, 0.8, 0.7);
  for (let i = 0; i < 4; i++) { b.disc(91 + i * 6.5, 2.6, 42, 'y', 0, 2, 16); b.disc(91 + i * 6.5, 2.6, 68, 'y', 0, 2, 16); }
  // printer by the door
  b.solid(86, 0, 4, 96, 9, 12, 0.8, 0.5);
  // found: the server closet with the rack
  b.as(0, 1); b.solid(4, 0, 66, 12, 18, 76, 0.7, 0.45);
  return b.build({ elev: 0.9, spin: 110, yaw0: 0.3, sweep: 'x', zoom: 0.98, fitH: 1.25, size: 1.35, gain: 1.3 });
}

export const scenes: Record<string, () => Scene> = {
  office: () => office(),
  'office-hero': () => office([4], true),
  // the same office for /biznes, seen from the other corner and a little lower
  'office-b': () => { const s = office([4], true); s.cfg = { ...s.cfg, yaw0: 0.75, elev: 0.5, zoom: 1.05, fitH: 1.3 }; return s; },
  pc, net, pos, cctv, server, ai,
  plan,
};
