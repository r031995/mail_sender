import { PX, PAL_DARK, PAL_LIGHT } from './pixel';
import { scenes } from './scenes';

const FPS = 24;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

type Live = { e: PX; s: (typeof scenes)[string]; visible: boolean; el: HTMLCanvasElement; t0: number };
const live: Live[] = [];

function palette() { return document.documentElement.dataset.theme === 'light' ? PAL_LIGHT : PAL_DARK; }

function fit(l: Live) {
  // integer upscale so every logical pixel stays square and crisp
  const box = l.el.parentElement!;
  const maxW = box.clientWidth, maxH = Number(l.el.dataset.maxh || 0) || Infinity;
  const dpr = window.devicePixelRatio || 1;
  let k = Math.floor((Math.min(maxW / l.s.w, maxH / l.s.h)) * dpr);
  if (k < 1) k = 1;
  const css = (l.s.w * k) / dpr;
  // when only a small integer scale fits, fill the column instead (slightly uneven pixels beat a tiny scene)
  if (css > maxW || css < maxW * 0.7) { l.el.style.width = '100%'; l.el.style.height = 'auto'; return; }
  l.el.style.width = css + 'px';
  l.el.style.height = (l.s.h * k) / dpr + 'px';
}

function render(l: Live, t: number) {
  l.e.p = palette();
  l.e.ox = l.s.ox; l.e.oy = l.s.oy;
  l.e.clear();
  l.s.draw(l.e, t);
}

export function mount() {
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) { const l = live.find((x) => x.el === en.target); if (l) l.visible = en.isIntersecting; }
  }, { rootMargin: '80px' });
  const ro = new ResizeObserver(() => live.forEach(fit));

  document.querySelectorAll<HTMLCanvasElement>('canvas[data-scene]').forEach((el) => {
    const s = scenes[el.dataset.scene!];
    if (!s) return;
    const l: Live = { e: new PX(el, s.w, s.h), s, visible: false, el, t0: Number(el.dataset.offset || 0) };
    live.push(l);
    fit(l); io.observe(el); ro.observe(el.parentElement!);
    render(l, 3 + l.t0);
  });

  let last = 0;
  const start = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (reduce.matches || document.hidden || now - last < 1000 / FPS) return;
    last = now;
    const t = (now - start) / 1000;
    for (const l of live) if (l.visible) render(l, t + l.t0);
  };
  requestAnimationFrame(loop);

  // theme switch → repaint immediately (also covers reduced-motion static frames)
  new MutationObserver(() => live.forEach((l) => render(l, 3 + l.t0)))
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
