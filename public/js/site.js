{
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const top = $('.top'), root = document.documentElement, burger = $('.burger');
  const solid = () => { const h = $('#hero'); top.classList.toggle('solid', !h || scrollY > innerHeight * .6); };
  addEventListener('scroll', solid, { passive: true }); solid();
  const menu = on => { root.classList.toggle('open', on); burger.setAttribute('aria-expanded', on); };
  burger.onclick = () => menu(!root.classList.contains('open'));
  $$('.top nav a').forEach(a => a.addEventListener('click', () => menu(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape') menu(false); });

  const cards = $$('.card');
  // Редува широки и двойни редове според броя видими обекти.
  const layout = () => {
    const v = cards.filter(c => !c.hidden); let i = 0, row = 0;
    while (i < v.length) {
      const left = v.length - i, kinds = left === 1 || (row === 0 && left !== 2) ? ['wide'] : row % 2 ? ['big', 'sml'] : ['sml', 'big'];
      for (const k of kinds) { v[i].className = 'card ' + k; i++; } row++;
    }
  };
  layout();
  $$('.filters button').forEach(b => b.onclick = () => { $$('.filters button').forEach(x => x.setAttribute('aria-pressed', x === b)); cards.forEach(c => c.hidden = !!b.dataset.cat && c.dataset.cat !== b.dataset.cat); layout(); });
  if (matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) cards.forEach(c => {
    c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5, k = r.width > 900 ? .5 : 1; c.style.cssText = `--rx:${-y * 7 * k}deg;--ry:${x * 9 * k}deg;--tx:${-x * 2.4}%;--ty:${-y * 2.4}%`; });
    c.addEventListener('pointerleave', () => c.style.cssText = '');
  });

  const cmp = $('#cmp'); if (cmp) cmp.oninput = () => cmp.parentElement.style.setProperty('--p', cmp.value + '%');

  const dlg = $('#viewer');
  if (dlg) {
    const data = JSON.parse($('#data').textContent), box = $('.slides', dlg), media = document.body.dataset.media || '/media/';
    const at = () => Math.round(box.scrollLeft / (box.clientWidth || 1)), go = n => box.scrollTo({ left: n * box.clientWidth, behavior: 'smooth' });
    const count = () => $('#vc').textContent = `${at() + 1} от ${box.children.length}`;
    const open = p => {
      box.replaceChildren(...p.photos.map((f, i) => {
        const fig = document.createElement('figure'), im = new Image(); im.alt = `${p.title}, снимка ${i + 1}`; im.loading = i ? 'lazy' : 'eager'; im.sizes = '100vw'; im.srcset = [1000, 2000].map(w => `${media}${f.id}-${w}.webp ${w}w`).join(','); im.src = `${media}${f.id}-1000.webp`; fig.append(im);
        if (f.tag) { const c = document.createElement('figcaption'); c.textContent = f.tag; fig.append(c); } return fig;
      }));
      $('#vt').textContent = p.title; $('#vm').textContent = p.meta + (p.demo ? ' (примерна визуализация)' : ''); $('#vx').textContent = p.text; $('.vnav', dlg).hidden = p.photos.length < 2; dlg.showModal(); box.scrollLeft = 0; count();
    };
    cards.forEach(c => c.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); open(data[+c.dataset.i]); }));
    box.addEventListener('scroll', count, { passive: true }); $('.close', dlg).onclick = () => dlg.close();
    $$('.vnav button', dlg).forEach(b => b.onclick = () => go(at() + +b.dataset.d));
    dlg.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); go(at() + d); } });
  }

  const form = $('#ask');
  if (form) form.onsubmit = async e => {
    e.preventDefault(); const msg = $('#askmsg'), btn = $('button', form), say = (t, ok) => { msg.textContent = t; msg.className = ok ? 'ok' : 'bad'; }, b = Object.fromEntries(new FormData(form));
    if (!b.name.trim()) { say('Попълнете името си.'); return form.elements.name.focus(); }
    if (b.phone.replace(/\D/g, '').length < 6) { say('Попълнете телефон, на който да ви потърсим.'); return form.elements.phone.focus(); }
    if (document.body.dataset.preview !== undefined) return say('Това е преглед. Формата ще работи, когато сайтът е качен.');
    btn.disabled = true;
    try {
      const r = await fetch('/api/zapitvane', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), j = await r.json();
      if (!r.ok) throw new Error(j.error); form.reset(); say('Получихме запитването. Ще се свържем с вас.', true);
    } catch (err) { say(err instanceof TypeError || err instanceof SyntaxError ? 'Няма връзка със сървъра. Опитайте отново.' : err.message); } finally { btn.disabled = false; }
  };
}
