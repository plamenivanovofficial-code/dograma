const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const V = '4'; // сменя се при промяна на CSS/JS
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');
const lines = t => String(t ?? '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf('|'); return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
const tel = p => 'tel:' + p.replace(/[^\d+]/g, '');
const paras = t => esc(t).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
const photo = (f, alt, sizes, extra = '') => `<img src="/media/${f.id}-1000.webp" srcset="/media/${f.id}-480.webp 480w, /media/${f.id}-1000.webp 1000w, /media/${f.id}-2000.webp 2000w" sizes="${sizes}" width="${f.w}" height="${f.h}" alt="${esc(alt)}" ${extra}>`;

const head = (title, desc, url, img, extra = '') => `<!doctype html>
<html lang="bg"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="theme-color" content="#050505">
<link rel="canonical" href="${esc(url)}"><meta property="og:type" content="website"><meta property="og:locale" content="bg_BG"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(img)}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/img/icon.svg" type="image/svg+xml"><link rel="preload" href="/assets/fonts/geologica-cyrillic-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css?v=${V}">${extra}</head>`;

const brand = s => s.logo ? `<img class="logo" src="/media/${s.logo.id}-480.webp" alt="${esc(s.name)}">` : esc(s.name);
const nav = s => `<a class="skip" href="#main">Към съдържанието</a><header class="top"><a class="brand" href="/">${brand(s)}</a>
<nav id="nav" aria-label="Основно меню"><a href="/#uslugi">Услуги</a><a href="/#profil">Профилът</a><a href="/#obekti">Обекти</a><a href="/#proces">Как работим</a></nav>
<a class="btn small" href="/#kontakt">Поискайте оферта</a><button class="burger" aria-label="Меню" aria-expanded="false" aria-controls="nav"><i></i><i></i></button></header>`;

const contacts = s => [
  s.phone && ['Телефон', `<a href="${esc(tel(s.phone))}">${esc(s.phone)}</a>`], s.email && ['Имейл', `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`],
  s.address && ['Адрес', esc(s.address)], s.hours && ['Работно време', esc(s.hours)], s.area && ['Работим в', esc(s.area)]
].filter(Boolean);
const footer = s => `<footer class="foot"><div><a class="brand" href="/">${brand(s)}</a><p>Дограма и интериорни ремонти</p></div>
<nav aria-label="Долно меню"><a href="/#uslugi">Услуги</a><a href="/#obekti">Обекти</a><a href="/#proces">Как работим</a><a href="/#kontakt">Контакти</a><a href="/poveritelnost">Поверителност</a></nav>
<div class="soc">${s.facebook ? `<a href="${esc(s.facebook)}" rel="noopener">Facebook</a>` : ''}${s.instagram ? `<a href="${esc(s.instagram)}" rel="noopener">Instagram</a>` : ''}<span>© ${new Date().getFullYear()} ${esc(s.name)}</span></div></footer>`;
const meta = p => [p.category, p.place, p.year].filter(Boolean).map(esc).join(', ');
const tagName = { before: 'Преди', after: 'След' };

export function homePage(store, base) {
  const s = store.data.settings, ps = store.published(), cats = [...new Set(ps.map(p => p.category))];
  const pair = ps.map(p => ({ p, a: p.photos.find(f => f.tag === 'before'), b: p.photos.find(f => f.tag === 'after') })).find(x => x.a && x.b);
  const demo = ps.some(p => p.demo), list = (id, t) => `<ul id="${id}">${lines(t).map(([a, b]) => `<li><h4>${esc(a)}</h4>${b ? `<p>${esc(b)}</p>` : ''}</li>`).join('')}</ul>`;
  const c = contacts(s), cover = ps[0]?.photos[0];
  const ld = s.phone || s.address ? `<script type="application/ld+json">${json({ '@context': 'https://schema.org', '@type': 'HomeAndConstructionBusiness', name: s.name, url: base, telephone: s.phone || undefined, email: s.email || undefined, address: s.address || undefined, sameAs: [s.facebook, s.instagram].filter(Boolean) })}</script>` : '';
  const data = ps.map(p => ({ slug: p.slug, title: p.title, meta: [p.category, p.place, p.year].filter(Boolean).join(', '), text: p.text, demo: !!p.demo, photos: p.photos.map(f => ({ id: f.id, w: f.w, h: f.h, tag: tagName[f.tag] || '' })) }));
  return `${head(`${s.name} | Дограма и интериорни ремонти`, s.heroText, base + '/', cover ? `${base}/media/${cover.id}-1000.webp` : `${base}/assets/img/view.jpg`, ld)}
<body>${nav(s)}<main id="main">
<section class="hero" id="hero"><div class="pin"><canvas id="hero3d" aria-hidden="true"></canvas>
<div class="herotext"><h1>${esc(s.heroTitle)}</h1><p>${esc(s.heroText)}</p><div class="row"><a class="btn" href="#kontakt">Поискайте оферта</a><a class="link" href="#obekti">Вижте обектите</a></div></div>
<p class="scrollhint" aria-hidden="true">Превъртете, за да отворите прозореца</p>
</div></section>

<section class="about wrap"><p class="lead">${esc(s.about)}</p></section>

<section class="services wrap" id="uslugi"><h2>Какво правим</h2><div class="two"><div><h3>Дограма</h3>${list('windows', s.windows)}</div><div><h3>Интериорни ремонти</h3>${list('interiors', s.interiors)}</div></div></section>

<section class="profile" id="profil"><div class="pin"><canvas id="profile3d" aria-hidden="true"></canvas><div class="ptext"><h2>Какво има в един прозорец</h2>
<ol id="parts"><li class="on"><h3>Профил с камери</h3><p>Кухините в рамката задържат въздух и забавят преминаването на студа.</p></li><li><h3>Термомост</h3><p>Изолационна вложка разделя външния от вътрешния алуминий.</p></li><li><h3>Троен стъклопакет</h3><p>Три стъкла с две камери между тях пазят топлината и намаляват шума.</p></li><li><h3>Уплътнения</h3><p>Гъвкави гарнитури затварят пътя на вода, прах и течение.</p></li></ol>
<div class="colors" role="group" aria-label="Цвят на профила"><span>Цвят на профила: <b id="cname">Антрацит</b></span><div id="swatches"></div></div></div></div></section>

<section class="works wrap" id="obekti"><div class="hrow"><h2>Обекти</h2>${cats.length > 1 ? `<div class="filters" role="group" aria-label="Филтър по вид"><button aria-pressed="true" data-cat="">Всички</button>${cats.map(k => `<button aria-pressed="false" data-cat="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : ''}</div>
${ps.length ? `<div class="grid">${ps.map((p, i) => `<a class="card" href="/obekti/${esc(p.slug)}" data-i="${i}" data-cat="${esc(p.category)}"><span class="pic">${photo(p.photos[0], p.title, '(max-width:760px) 92vw, 60vw', 'loading="lazy" decoding="async"')}</span><span class="cap"><strong>${esc(p.title)}</strong><span>${meta(p)}</span></span></a>`).join('')}</div>` : '<p class="muted">Скоро ще покажем първите обекти тук.</p>'}
${demo ? '<p class="note">Изображенията са примерни 3D визуализации, а не изпълнени обекти.</p>' : ''}</section>

${pair ? `<section class="ba" aria-labelledby="bah"><div class="wrap hrow"><h2 id="bah">Преди и след</h2><p>${esc(pair.p.title)}. Плъзнете, за да сравните.</p></div><div class="cmp" style="--p:50%">${photo(pair.b, 'След ремонта', '100vw', 'loading="lazy"')}<div class="old">${photo(pair.a, 'Преди ремонта', '100vw', 'loading="lazy"')}</div><span class="t l">Преди</span><span class="t r">След</span><i class="bar"></i><input type="range" id="cmp" min="0" max="100" value="50" aria-label="Сравнение преди и след"></div></section>` : ''}

<section class="steps wrap" id="proces"><h2>Как работим</h2><ol>${lines(s.steps).map(([a, b]) => `<li><h3>${esc(a)}</h3><p>${esc(b)}</p></li>`).join('')}</ol></section>

<section class="contact" id="kontakt"><div class="wrap two"><div><h2>Разкажете ни за обекта</h2><p class="muted">Напишете какво искате да смените или ремонтирате. Ще се свържем с вас, за да уговорим оглед.</p>${c.length ? `<dl>${c.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}</div>
<form id="ask" novalidate><label for="f-name">Име</label><input id="f-name" name="name" autocomplete="name" required maxlength="100">
<div class="pair"><div><label for="f-phone">Телефон</label><input id="f-phone" name="phone" type="tel" autocomplete="tel" required maxlength="40"></div><div><label for="f-email">Имейл (по желание)</label><input id="f-email" name="email" type="email" autocomplete="email" maxlength="120"></div></div>
<label for="f-topic">Какво ви интересува</label><select id="f-topic" name="topic"><option>Дограма</option><option>Интериорен ремонт</option><option>Дограма и ремонт</option><option>Друго</option></select>
<label for="f-message">Съобщение</label><textarea id="f-message" name="message" rows="4" maxlength="3000"></textarea>
<div class="hp" aria-hidden="true"><label for="f-website">Уебсайт</label><input id="f-website" name="website" tabindex="-1" autocomplete="off"></div>
<button class="btn">Изпратете запитване</button><p class="fine">Данните се ползват само за отговор на запитването. <a href="/poveritelnost">Поверителност</a></p><p id="askmsg" role="status"></p></form></div></section>
</main>${footer(s)}
<dialog id="viewer" aria-labelledby="vt"><button class="close" aria-label="Затворете">Затвори</button><div class="slides" tabindex="0"></div><div class="vinfo"><div><h2 id="vt"></h2><p id="vm"></p></div><p id="vx"></p><div class="vnav"><button data-d="-1">Предишна</button><span id="vc"></span><button data-d="1">Следваща</button></div></div></dialog>
<script type="application/json" id="data">${json(data)}</script><script src="/assets/js/site.js?v=${V}" defer></script><script type="module" src="/assets/js/scenes.js?v=${V}"></script></body></html>`;
}

export function projectPage(store, p, base) {
  const s = store.data.settings, all = store.published(), next = all[(all.indexOf(p) + 1) % all.length];
  return `${head(`${p.title} | ${s.name}`, p.text.slice(0, 160) || `${p.title}: ${p.category}`, `${base}/obekti/${p.slug}`, `${base}/media/${p.photos[0].id}-1000.webp`)}
<body class="inner">${nav(s)}<main id="main"><article class="wrap proj"><a class="link" href="/#obekti">Всички обекти</a><h1>${esc(p.title)}</h1><p class="muted">${meta(p)}</p>${p.text ? `<div class="lead">${paras(p.text)}</div>` : ''}
<div class="shots">${p.photos.map((f, i) => `<figure>${photo(f, `${p.title}, снимка ${i + 1}`, '92vw', i ? 'loading="lazy"' : '')}${f.tag ? `<figcaption>${tagName[f.tag]}</figcaption>` : ''}</figure>`).join('')}</div>${p.demo ? '<p class="note">Изображенията са примерни 3D визуализации, а не изпълнен обект.</p>' : ''}
<div class="row end"><a class="btn" href="/#kontakt">Поискайте оферта</a>${next !== p ? `<a class="link" href="/obekti/${esc(next.slug)}">Следващ обект: ${esc(next.title)}</a>` : ''}</div></article></main>${footer(s)}<script src="/assets/js/site.js?v=${V}" defer></script></body></html>`;
}

export function privacyPage(store, base) {
  const s = store.data.settings;
  return `${head(`Поверителност | ${s.name}`, 'Как се използват данните от формата за запитване.', base + '/poveritelnost', `${base}/assets/img/view.jpg`)}<body class="inner">${nav(s)}<main id="main"><article class="wrap proj text"><h1>Поверителност</h1>
<p>Когато изпратите запитване, ${esc(s.name)} получава името, телефона, имейла и съобщението, които сте въвели. Използваме ги само за да ви отговорим и да подготвим оферта.</p><p>Данните се пазят на сървъра на сайта и не се предават за реклама. Сайтът не използва рекламни или проследяващи бисквитки.</p><p>Можете да поискате достъп до данните си, поправка или изтриване${s.email ? ` на <a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ' през формата за контакт'}. Имате право и на жалба до Комисията за защита на личните данни.</p></article></main>${footer(s)}<script src="/assets/js/site.js?v=${V}" defer></script></body></html>`;
}

export function notFound(store, base) {
  const s = store.data.settings;
  return `${head(`Няма такава страница | ${s.name}`, '', base + '/', `${base}/assets/img/view.jpg`, '<meta name="robots" content="noindex">')}<body class="inner">${nav(s)}<main id="main"><article class="wrap proj"><h1>Няма такава страница</h1><p class="muted">Адресът е сменен или обектът вече не е публикуван.</p><a class="btn" href="/">Към началото</a></article></main>${footer(s)}<script src="/assets/js/site.js?v=${V}" defer></script></body></html>`;
}

const adminHead = t => `<!doctype html><html lang="bg"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${t}</title><link rel="icon" href="/assets/img/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/css/admin.css?v=${V}"></head>`;
export const loginPage = on => `${adminHead('Вход')}<body class="login"><form id="login"><h1>Управление на сайта</h1>${on ? '<label for="pw">Парола</label><input id="pw" name="password" type="password" autocomplete="current-password" required autofocus><button class="primary">Вход</button><p id="msg" role="alert"></p>' : '<p>Панелът е изключен, защото няма зададена парола. Добавете ADMIN_PASSWORD в настройките на Render.</p>'}</form><script src="/assets/js/login.js?v=${V}" defer></script></body></html>`;
export const adminPage = cats => `${adminHead('Управление на сайта')}<body><header><strong>Управление на сайта</strong><nav><button data-tab="projects" aria-current="true">Обекти</button><button data-tab="inquiries">Запитвания <b id="unread" hidden></b></button><button data-tab="settings">Фирма и текстове</button></nav><a href="/" target="_blank">Вижте сайта</a><button id="logout">Изход</button></header>
<main id="app"></main><div id="toast" role="status"></div><dialog id="confirm"><p></p><div><button value="no">Отказ</button><button value="yes" class="danger">Изтрий</button></div></dialog><script type="application/json" id="cats">${json(cats)}</script><script src="/assets/js/admin.js?v=${V}" defer></script></body></html>`;
