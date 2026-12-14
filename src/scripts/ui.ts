// Small UI behaviours: theme, menu, header state, reveal on scroll, counters, sub-nav spy.
export function ui() {
  const root = document.documentElement;
  const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s) as T | null;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // theme + logo variant
  const logos = () => document.querySelectorAll<HTMLImageElement>('.logo img, .foot-logo').forEach((img) => {
    img.src = root.dataset.theme === 'light' ? '/brand/horizontal-color.svg' : '/brand/horizontal-dark.svg';
  });
  const icons = () => document.querySelectorAll<HTMLImageElement>('img[data-icon]').forEach((img) => {
    img.src = `/brand/${img.dataset.icon}-${root.dataset.theme === 'light' ? 'light' : 'dark'}.svg`;
  });
  logos(); icons();
  $('#theme')?.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('7level-theme', root.dataset.theme); } catch {}
    logos(); icons();
  });

  // mobile menu
  const menu = $('#menu'), nav = $('#nav');
  menu?.addEventListener('click', () => menu.setAttribute('aria-expanded', String(nav!.classList.toggle('open'))));

  // header border once scrolled
  const hdr = $('#hdr');
  const onScroll = () => hdr?.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // reveal on scroll with small stagger inside groups
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll<HTMLElement>('[data-stagger]').forEach((g) =>
    Array.from(g.children).forEach((c, i) => { c.classList.add('reveal'); (c as HTMLElement).style.setProperty('--d', `${Math.min(i, 8) * 60}ms`); }));
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  // count-up numbers (once)
  const cio = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    cio.unobserve(e.target);
    const el = e.target as HTMLElement, to = Number(el.dataset.count), pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    if (reduce) { el.textContent = pre + to + suf; return; }
    const t0 = performance.now(), dur = 1100;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), v = 1 - Math.pow(1 - k, 4);
      el.textContent = pre + Math.round(to * v) + suf;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), { threshold: 0.6 });
  document.querySelectorAll('[data-count]').forEach((el) => cio.observe(el));

  // services sub-nav: highlight current section
  const links = document.querySelectorAll<HTMLAnchorElement>('.subnav a');
  if (links.length) {
    const sio = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.classList.toggle('on', a.hash === '#' + e.target.id));
      const on = document.querySelector<HTMLElement>('.subnav a.on');
      on?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }), { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('.svc').forEach((s) => sio.observe(s));
  }
}
