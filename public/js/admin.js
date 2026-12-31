{
  const $ = (s, r = document) => r.querySelector(s), app = $('#app'), cats = JSON.parse($('#cats').textContent);
  let S, tab = 'projects', cur = null, dirty = false, uploading = 0;
  // Малък помощник: текстът винаги минава през textContent, никога като HTML.
  const h = (tag, a = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(a)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? e[k] = v : v !== false && v != null && e.setAttribute(k, v); e.append(...kids.flat().filter(x => x != null && x !== false)); return e; };
  let tt; const toast = (t, bad) => { const e = $('#toast'); e.textContent = t; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', bad ? 6000 : 2600); };
  const api = async (method, url, body) => {
    const file = body instanceof Blob; let r;
    try { r = await fetch('/admin/api' + url, { method, headers: body === undefined ? {} : { 'Content-Type': file ? 'application/octet-stream' : 'application/json' }, body: file ? body : body === undefined ? undefined : JSON.stringify(body) }); } catch { throw new Error('Няма връзка със сървъра.'); }
    if (r.status === 401) { location.reload(); throw new Error('Влезте отново.'); }
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Възникна грешка.'); return j;
  };
  const attempt = async f => { try { return await f(); } catch (e) { toast(e.message, true); } };
  const ask = (t, yes = 'Изтрий') => new Promise(res => { const d = $('#confirm'); $('p', d).textContent = t; const [no, y] = d.querySelectorAll('button'); y.textContent = yes; no.onclick = () => d.close('no'); y.onclick = () => d.close('yes'); d.returnValue = 'no'; d.onclose = () => res(d.returnValue === 'yes'); d.showModal(); });
  const thumb = f => `/media/${f.id}-480.webp`;
  const leave = async () => { if (uploading) { toast('Изчакайте снимките да се качат.', true); return false; } if (dirty && !await ask('Има незапазени промени. Да се откажем ли от тях?', 'Откажи промените')) return false; if (dirty) { S = await api('GET', '/state'); dirty = false; } return true; };
  addEventListener('beforeunload', e => { if (dirty || uploading) e.preventDefault(); });

  const field = (label, name, val, o = {}) => { const id = 'i-' + name, el = o.area ? h('textarea', { id, name, rows: o.area, value: val ?? '', maxLength: o.max ?? 3000 }) : o.opts ? h('select', { id, name }, o.opts.map(c => h('option', { value: c, selected: c === val }, c))) : h('input', { id, name, value: val ?? '', type: o.type ?? 'text', maxLength: o.max ?? 200, placeholder: o.ph ?? '' }); el.addEventListener('input', () => dirty = true); return h('div', { className: 'f' }, h('label', { htmlFor: id }, label), el, o.hint && h('small', {}, o.hint)); };

  function projects() {
    const move = async (i, d) => { const p = S.projects, [x] = p.splice(i, 1); p.splice(i + d, 0, x); draw(); await attempt(() => api('POST', '/order', { ids: p.map(q => q.id) })); };
    const demos = S.projects.filter(p => p.demo);
    return [
      h('div', { className: 'bar' }, h('h1', {}, 'Обекти'), h('button', { className: 'primary', onclick: () => attempt(async () => { const p = await api('POST', '/projects', {}); S.projects.unshift(p); cur = p.id; draw(); $('#i-title').select(); }) }, 'Добавете обект')),
      demos.length ? h('p', { className: 'info' }, `${demos.length} от обектите са примерни визуализации. Махнете ги, когато качите ваши снимки. `, h('button', { className: 'text', onclick: async () => { if (await ask(`Да изтрием ли всички примерни обекти (${demos.length})?`)) await attempt(async () => { for (const p of demos) { await api('DELETE', '/projects/' + p.id); S.projects = S.projects.filter(q => q !== p); } draw(); toast('Примерните обекти са изтрити.'); }); } }, 'Изтрийте примерните')) : null,
      S.projects.length ? h('ul', { className: 'plist' }, S.projects.map((p, i) => h('li', {},
        h('button', { className: 'open', onclick: () => { cur = p.id; draw(); scrollTo(0, 0); } }, p.photos[0] ? h('img', { src: thumb(p.photos[0]), alt: '' }) : h('span', { className: 'noimg' }, 'Без снимка'), h('span', {}, h('strong', {}, p.title), h('small', {}, [p.category, p.place, `снимки: ${p.photos.length}`].filter(Boolean).join(', ')))),
        h('span', { className: 'state' + (p.published && p.photos.length ? ' on' : '') }, !p.published ? 'Чернова' : p.photos.length ? 'На сайта' : 'Чака снимка'),
        h('span', { className: 'mv' }, h('button', { disabled: !i, 'aria-label': 'Премести нагоре', onclick: () => move(i, -1) }, '↑'), h('button', { disabled: i === S.projects.length - 1, 'aria-label': 'Премести надолу', onclick: () => move(i, 1) }, '↓'))))) : h('p', { className: 'empty' }, 'Още няма обекти. Добавете първия и качете снимки.')
    ];
  }

  function editor(p) {
    const val = () => { const f = $('#pf').elements; return { title: f.title.value, category: f.category.value, place: f.place.value, year: f.year.value, text: f.text.value, published: f.published.checked, photos: p.photos.map(x => ({ id: x.id, tag: x.tag })) }; };
    const keep = q => { const v = $('#pf') ? val() : {}; Object.assign(p, v, { photos: q.photos }); };
    const save = () => attempt(async () => { Object.assign(p, await api('PUT', '/projects/' + p.id, val())); dirty = false; draw(); toast(p.published && !p.photos.length ? 'Запазено. Ще се покаже на сайта, щом качите снимка.' : 'Запазено.'); return true; });
    const upload = async files => {
      const list = [...files]; if (!list.length || uploading) return; const bar = $('#up'), errs = []; uploading = list.length;
      for (const [i, f] of list.entries()) { bar.textContent = `Качване на снимка ${i + 1} от ${list.length}`; bar.style.setProperty('--w', (i + .5) / list.length * 100 + '%'); try { keep(await api('POST', `/projects/${p.id}/photos`, f)); pics(); } catch (e) { errs.push(`${f.name}: ${e.message}`); } }
      uploading = 0; bar.textContent = ''; bar.style.setProperty('--w', '0%'); errs.length ? toast(errs.join(' '), true) : toast(list.length > 1 ? 'Снимките са качени.' : 'Снимката е качена.');
    };
    const shift = (i, d) => { const [x] = p.photos.splice(i, 1); p.photos.splice(i + d, 0, x); dirty = true; pics(); };
    const input = h('input', { type: 'file', id: 'files', multiple: true, accept: 'image/jpeg,image/png,image/webp', onchange: e => { upload(e.target.files); e.target.value = ''; } });
    const drop = h('label', { className: 'drop', htmlFor: 'files' }, h('strong', {}, 'Изберете снимки'), h('span', {}, 'или ги пуснете тук. JPG, PNG или WebP до 30 MB.'), input);
    for (const t of ['dragover', 'dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.toggle('over', t === 'dragover'); if (t === 'drop') upload(e.dataTransfer.files); });
    const box = h('ul', { className: 'pics' });
    const pics = () => box.replaceChildren(...p.photos.map((f, i) => h('li', {}, h('div', {}, h('img', { src: thumb(f), alt: `Снимка ${i + 1}` }), i === 0 && h('b', {}, 'Корица')),
      h('select', { 'aria-label': 'Вид снимка', onchange: e => { f.tag = e.target.value; dirty = true; } }, [['', 'Обикновена'], ['before', 'Преди'], ['after', 'След']].map(([v, t]) => h('option', { value: v, selected: f.tag === v }, t))),
      h('span', { className: 'mv' }, h('button', { type: 'button', disabled: !i, 'aria-label': 'По-напред', onclick: () => shift(i, -1) }, '←'), h('button', { type: 'button', disabled: i === p.photos.length - 1, 'aria-label': 'По-назад', onclick: () => shift(i, 1) }, '→'), h('button', { type: 'button', className: 'danger', onclick: async () => { if (await ask('Да изтрием ли снимката?')) await attempt(async () => { const v = p.photos.map(x => x.id); const q = await api('DELETE', `/projects/${p.id}/photos/${f.id}`); p.photos = p.photos.filter(x => x !== f && v.includes(x.id) && q.photos.some(y => y.id === x.id)); pics(); }); } }, 'Изтрий')))));
    pics();
    return [
      h('div', { className: 'bar' }, h('button', { className: 'text', onclick: async () => { if (await leave()) { cur = null; draw(); } } }, '← Всички обекти'), h('span', {}, p.published && p.photos.length ? h('a', { href: '/obekti/' + p.slug, target: '_blank' }, 'Вижте на сайта') : '')),
      h('form', { id: 'pf', onsubmit: e => { e.preventDefault(); save(); } }, h('h1', {}, p.title),
        h('section', {}, h('h2', {}, 'Снимки'), drop, h('p', { id: 'up', role: 'status' }), box, h('small', {}, 'Първата снимка е корица. Отбележете една снимка „Преди“ и една „След“, за да се появи сравнението на началната страница.')),
        h('section', { className: 'cols' }, field('Заглавие', 'title', p.title, { max: 120 }), field('Вид', 'category', p.category, { opts: cats }), field('Място (по желание)', 'place', p.place, { max: 80 }), field('Година (по желание)', 'year', p.year, { max: 10 })), field('Описание', 'text', p.text, { area: 5 }),
        h('label', { className: 'check' }, h('input', { type: 'checkbox', name: 'published', checked: p.published, onchange: () => dirty = true }), 'Показвай на сайта'),
        h('div', { className: 'actions' }, h('button', { className: 'primary' }, 'Запази'), h('button', { type: 'button', className: 'danger', onclick: async () => { if (!uploading && await ask(`Да изтрием ли „${p.title}“ и всички снимки в него?`)) await attempt(async () => { await api('DELETE', '/projects/' + p.id); S.projects = S.projects.filter(q => q.id !== p.id); cur = null; dirty = false; draw(); toast('Обектът е изтрит.'); }); } }, 'Изтрий обекта')))
    ];
  }

  function inquiries() {
    return [h('div', { className: 'bar' }, h('h1', {}, 'Запитвания')), S.inquiries.length ? h('ul', { className: 'inq' }, S.inquiries.map(q => h('li', { className: q.read ? '' : 'new' },
      h('div', {}, h('strong', {}, q.name), h('small', {}, new Date(q.at).toLocaleString('bg-BG', { dateStyle: 'long', timeStyle: 'short' }) + ', ' + q.topic)), h('p', {}, h('a', { href: 'tel:' + q.phone.replace(/[^\d+]/g, '') }, q.phone), q.email ? ' ' : '', q.email && h('a', { href: 'mailto:' + q.email }, q.email)), q.message && h('p', { className: 'msg' }, q.message),
      h('span', { className: 'mv' }, h('button', { onclick: () => attempt(async () => { await api('PUT', '/inquiries/' + q.id, { read: !q.read }); q.read = !q.read; draw(); }) }, q.read ? 'Отбележи като ново' : 'Отбележи като прегледано'), h('button', { className: 'danger', onclick: async () => { if (await ask('Да изтрием ли запитването?')) await attempt(async () => { await api('DELETE', '/inquiries/' + q.id); S.inquiries = S.inquiries.filter(x => x !== q); draw(); }); } }, 'Изтрий'))))) : h('p', { className: 'empty' }, 'Още няма запитвания. Изпратените от сайта ще се появят тук.')];
  }

  function settings() {
    const s = S.settings, list = 'По една услуга на ред: Заглавие | Описание';
    const logo = h('input', { type: 'file', id: 'logo', accept: 'image/png,image/webp,image/jpeg', onchange: e => attempt(async () => { const f = e.target.files[0]; if (!f) return; const r = await api('POST', '/logo', f); S.settings.logo = r.logo; lbox(); toast('Логото е качено.'); }) }), lb = h('div', { className: 'logo' });
    const lbox = () => lb.replaceChildren(...(S.settings.logo ? [h('img', { src: thumb(S.settings.logo), alt: 'Лого' }), h('button', { type: 'button', className: 'danger', onclick: () => attempt(async () => { await api('DELETE', '/logo'); S.settings.logo = null; lbox(); }) }, 'Махни логото')] : [h('small', {}, 'Без лого се показва името. Най-добре стои светло лого на прозрачен фон (PNG).')])); lbox();
    return [h('form', { id: 'sf', onsubmit: e => { e.preventDefault(); attempt(async () => { S.settings = await api('PUT', '/settings', Object.fromEntries(new FormData(e.target))); dirty = false; toast('Запазено.'); }); } }, h('div', { className: 'bar' }, h('h1', {}, 'Фирма и текстове')),
      h('section', {}, h('h2', {}, 'Фирма'), h('div', { className: 'cols' }, field('Име на фирмата', 'name', s.name, { max: 80 }), h('div', { className: 'f' }, h('label', { htmlFor: 'logo' }, 'Лого'), logo, lb))),
      h('section', {}, h('h2', {}, 'Контакти'), h('small', {}, 'Празните полета не се показват на сайта.'), h('div', { className: 'cols' }, field('Телефон', 'phone', s.phone, { type: 'tel', max: 40 }), field('Имейл', 'email', s.email, { type: 'email', max: 120 }), field('Адрес', 'address', s.address), field('Работно време', 'hours', s.hours, { max: 120 }), field('Работим в (градове)', 'area', s.area, { max: 120 }), field('Facebook', 'facebook', s.facebook, { ph: 'https://', max: 300 }), field('Instagram', 'instagram', s.instagram, { ph: 'https://', max: 300 }))),
      h('section', {}, h('h2', {}, 'Текстове'), field('Голямо заглавие', 'heroTitle', s.heroTitle, { max: 120 }), field('Текст под заглавието', 'heroText', s.heroText, { area: 2, max: 400 }), field('За нас', 'about', s.about, { area: 4, max: 1500 }), field('Дограма', 'windows', s.windows, { area: 7, hint: list }), field('Интериорни ремонти', 'interiors', s.interiors, { area: 7, hint: list }), field('Как работим', 'steps', s.steps, { area: 6, hint: 'По една стъпка на ред: Заглавие | Описание' })),
      h('div', { className: 'actions' }, h('button', { className: 'primary' }, 'Запази')))];
  }

  function draw() {
    const p = tab === 'projects' && S.projects.find(q => q.id === cur);
    app.replaceChildren(...(p ? editor(p) : { projects, inquiries, settings }[tab]()).filter(Boolean));
    const n = S.inquiries.filter(q => !q.read).length, b = $('#unread'); b.hidden = !n; b.textContent = n;
    document.querySelectorAll('[data-tab]').forEach(x => x.toggleAttribute('aria-current', x.dataset.tab === tab));
  }
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => attempt(async () => { if (!await leave()) return; S = await api('GET', '/state'); tab = b.dataset.tab; cur = null; draw(); scrollTo(0, 0); }));
  $('#logout').onclick = () => attempt(async () => { if (await leave()) { await api('POST', '/logout'); location.reload(); } });
  attempt(async () => { S = await api('GET', '/state'); draw(); });
}
