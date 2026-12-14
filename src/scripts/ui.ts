// Page behaviours: menu, header state, reveal on scroll, counters, sub-nav spy, card spotlight.
export function ui() {
  const $ = (s: string) => document.querySelector<HTMLElement>(s);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const menu = $('#menu'), nav = $('#nav');
  menu?.addEventListener('click', () => menu.setAttribute('aria-expanded', String(nav!.classList.toggle('open'))));

  const hdr = $('#hdr');
  const onScroll = () => hdr?.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll<HTMLElement>('[data-stagger]').forEach((g) =>
    Array.from(g.children).forEach((c, i) => { c.classList.add('reveal'); (c as HTMLElement).style.setProperty('--d', `${Math.min(i, 8) * 50}ms`); }));
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  const cio = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    cio.unobserve(e.target);
    const el = e.target as HTMLElement, to = Number(el.dataset.count), pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    if (reduce) { el.textContent = pre + to + suf; return; }
    const t0 = performance.now(), dur = 1200;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), v = 1 - Math.pow(1 - k, 4);
      el.textContent = pre + Math.round(to * v) + suf;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), { threshold: 0.6 });
  document.querySelectorAll('[data-count]').forEach((el) => cio.observe(el));

  // cursor-following light inside service cards
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll<HTMLElement>('.card').forEach((card) => card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`); card.style.setProperty('--my', `${e.clientY - r.top}px`);
    }));
  }

  const links = document.querySelectorAll<HTMLAnchorElement>('.subnav a');
  if (links.length) {
    const sio = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.classList.toggle('on', a.hash === '#' + e.target.id));
      document.querySelector<HTMLElement>('.subnav a.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }), { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('.svc').forEach((s) => sio.observe(s));
  }
}
