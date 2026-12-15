// Page behaviours: the menu on small screens and the service finder on /uslugi/. Nothing moves but state.
export function ui() {
  const menu = document.getElementById('menu'), nav = document.getElementById('nav');
  menu?.addEventListener('click', () => {
    const open = nav!.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(open));
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav?.classList.contains('open')) { nav.classList.remove('open'); menu?.setAttribute('aria-expanded', 'false'); menu?.focus(); }
  });

  // The bar retracts while you read down and comes back the moment you scroll up.
  const hdr = document.getElementById('hdr');
  if (hdr) {
    let last = scrollY, ticking = false;
    const update = () => {
      ticking = false;
      const y = scrollY, keep = nav?.classList.contains('open') || hdr.contains(document.activeElement);
      if (Math.abs(y - last) < 6) return;
      if (y > last && y > 240 && !keep) hdr.classList.add('is-away');
      else if (y < last || y < 240) hdr.classList.remove('is-away');
      last = y;
    };
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    hdr.addEventListener('focusin', () => hdr.classList.remove('is-away'));
  }

  // Service finder: narrows the service sections as you type; ?q= from the nav search pre-fills it.
  const field = document.getElementById('q') as HTMLInputElement | null;
  if (!field) return;
  const items = Array.from(document.querySelectorAll<HTMLElement>('[data-find]'));
  const jumps = Array.from(document.querySelectorAll<HTMLAnchorElement>('.jumps a'));
  const empty = document.getElementById('find-empty'), status = document.getElementById('find-status');
  const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
  const apply = () => {
    const words = norm(field.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    items.forEach((el) => {
      const hay = norm(el.dataset.find || '');
      const hit = words.every((w) => hay.includes(w.slice(0, Math.max(3, w.length - 2))));
      el.hidden = !hit; if (hit) shown++;
      jumps.find((a) => a.hash === '#' + el.id)?.toggleAttribute('hidden', !hit);
    });
    if (empty) empty.hidden = shown > 0;
    if (status) status.textContent = words.length ? `Найдено направлений: ${shown}` : '';
  };
  const q = new URLSearchParams(location.search).get('q');
  if (q) { field.value = q; apply(); }
  field.addEventListener('input', apply);
  field.form?.addEventListener('submit', (e) => { e.preventDefault(); apply(); items.find((el) => !el.hidden)?.scrollIntoView(); });
}
