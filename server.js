import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { FileStore, PgStore, newId } from './lib/store.js';
import { createAuth, limiter } from './lib/auth.js';
import { homePage, projectPage, adminPage, loginPage, notFound, privacyPage } from './lib/views.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const SETTING_LIMITS = { name: 80, heroTitle: 120, heroText: 400, about: 1500, phone: 40, email: 120, address: 200, hours: 120, area: 120, facebook: 300, instagram: 300, windows: 3000, interiors: 3000, steps: 3000 };
export const CATEGORIES = ['Дограма', 'Интериорен ремонт', 'Цялостен проект'];

export async function createApp({ dataDir, db, cacheDir, password, secret, secure = false, siteUrl = '' }) {
  const store = await (db ? new PgStore(db, path.join(root, 'seed'), cacheDir) : new FileStore(dataDir, path.join(root, 'seed'))).init();
  const auth = createAuth({ password, secret, secure });
  const logins = limiter(10, 15 * 60e3), asks = limiter(30, 60 * 60e3);
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    if (secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  const base = req => siteUrl || `${req.protocol}://${req.get('host')}`;

  app.get('/healthz', (req, res) => res.send('ok'));
  app.use('/assets', express.static(path.join(root, 'public'), { maxAge: '1h' }));
  app.get('/media/:file', async (req, res, next) => {
    const m = /^([a-z0-9]+)-(480|1000|2000)\.webp$/.exec(req.params.file), buf = m && await store.image(m[1], +m[2]);
    buf ? res.set('Cache-Control', 'public, max-age=31536000, immutable').type('webp').send(buf) : next();
  });

  app.get('/', (req, res) => res.send(homePage(store, base(req))));
  app.get('/obekti/:slug', (req, res, next) => {
    const p = store.published().find(p => p.slug === req.params.slug);
    p ? res.send(projectPage(store, p, base(req))) : next();
  });
  app.get('/poveritelnost', (req, res) => res.send(privacyPage(store, base(req))));
  app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /admin\nSitemap: ${base(req)}/sitemap.xml\n`));
  app.get('/sitemap.xml', (req, res) => {
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', ...store.published().map(p => `/obekti/${p.slug}`)].map(u => `<url><loc>${esc(base(req) + u)}</loc></url>`).join('')}</urlset>`);
  });

  // Заявки променят данни само от същия сайт.
  const sameOrigin = (req, res, next) => {
    const o = req.get('origin');
    let ok = false;
    try { ok = !!o && new URL(o).host === req.get('host'); } catch { /* невалиден Origin */ }
    ok ? next() : res.status(403).json({ error: 'Заявката е отказана.' });
  };
  const json = express.json({ limit: '200kb' });

  app.post('/api/zapitvane', sameOrigin, json, async (req, res) => {
    const b = req.body ?? {};
    if (b.website) return res.json({ ok: true }); // капан за ботове
    const q = { id: newId(), at: new Date().toISOString(), name: str(b.name, 100), phone: str(b.phone, 40), email: str(b.email, 120), topic: str(b.topic, 60), message: str(b.message, 3000), read: false };
    if (!q.name || q.phone.replace(/\D/g, '').length < 6) return res.status(400).json({ error: 'Попълнете име и телефон за връзка.' });
    if (asks.blocked(req.ip)) return res.status(429).json({ error: 'Твърде много запитвания. Опитайте по-късно.' });
    asks.hit(req.ip);
    store.data.inquiries.unshift(q);
    await store.save();
    res.json({ ok: true });
  });

  // ---- Админ ----
  app.use('/admin', (req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }); next(); });
  app.get('/admin', (req, res) => res.send(auth.valid(req) ? adminPage(CATEGORIES) : loginPage(auth.enabled)));
  app.post('/admin/login', sameOrigin, json, (req, res) => {
    if (logins.blocked(req.ip)) return res.status(429).json({ error: 'Твърде много опити. Изчакайте 15 минути.' });
    if (!auth.check(req.body?.password)) { logins.hit(req.ip); return res.status(401).json({ error: 'Грешна парола.' }); }
    logins.clear(req.ip); auth.login(res); res.json({ ok: true });
  });
  const api = express.Router();
  app.use('/admin/api', (req, res, next) => auth.valid(req) ? next() : res.status(401).json({ error: 'Влезте отново.' }), (req, res, next) => req.method === 'GET' ? next() : sameOrigin(req, res, next), api);
  const image = express.raw({ type: () => true, limit: '30mb' });
  const readImage = async (req, res) => {
    try { if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Error('empty'); return await store.processImage(req.body); }
    catch (e) {
      if (e.severity || e.code) throw e; // грешка от базата или диска, а не от самата снимка
      console.warn('image rejected:', e.message); res.status(415).json({ error: 'Файлът не може да се прочете. Използвайте JPG, PNG или WebP.' }); return null;
    }
  };
  const find = (req, res, next) => { req.project = store.project(req.params.id); req.project ? next() : res.status(404).json({ error: 'Обектът не е намерен.' }); };

  api.get('/state', (req, res) => res.json(store.data));
  api.post('/logout', (req, res) => { auth.logout(res); res.json({ ok: true }); });
  api.post('/projects', json, async (req, res) => {
    const title = str(req.body?.title, 120) || 'Нов обект', id = newId();
    const p = { id, slug: store.uniqueSlug(title), title, category: CATEGORIES[0], place: '', year: '', text: '', published: false, photos: [] };
    store.data.projects.unshift(p); await store.save(); res.json(p);
  });
  api.put('/projects/:id', json, find, async (req, res) => {
    const p = req.project, b = req.body ?? {};
    const title = str(b.title, 120);
    if (!title) return res.status(400).json({ error: 'Обектът трябва да има заглавие.' });
    // Адресът се мени само докато обектът е чернова, за да не се чупят споделени линкове.
    if (title !== p.title && !p.published) p.slug = store.uniqueSlug(title, p.id);
    p.title = title; p.category = CATEGORIES.includes(b.category) ? b.category : p.category;
    p.place = str(b.place, 80); p.year = str(b.year, 10); p.text = str(b.text, 3000); p.published = !!b.published;
    if (Array.isArray(b.photos)) {
      const next = [];
      for (const x of b.photos) { const o = p.photos.find(q => q.id === x?.id); if (o && !next.includes(o)) { o.tag = ['before', 'after'].includes(x.tag) ? x.tag : ''; next.push(o); } }
      p.photos = [...next, ...p.photos.filter(o => !next.includes(o))]; // качена междувременно снимка не се губи
    }
    await store.save(); res.json(p);
  });
  api.delete('/projects/:id', find, async (req, res) => {
    store.data.projects = store.data.projects.filter(p => p !== req.project); await store.save();
    for (const f of req.project.photos) await store.removeImage(f.id);
    res.json({ ok: true });
  });
  api.post('/projects/:id/photos', find, image, async (req, res) => {
    const f = await readImage(req, res); if (!f) return;
    if (!store.project(req.params.id)) { await store.removeImage(f.id); return res.status(404).json({ error: 'Обектът е изтрит.' }); }
    req.project.photos.push({ ...f, tag: '' }); await store.save(); res.json(req.project);
  });
  api.delete('/projects/:id/photos/:photo', find, async (req, res) => {
    const f = req.project.photos.find(x => x.id === req.params.photo);
    if (f) { req.project.photos = req.project.photos.filter(x => x !== f); await store.save(); await store.removeImage(f.id); }
    res.json(req.project);
  });
  api.post('/order', json, async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [], at = p => { const i = ids.indexOf(p.id); return i < 0 ? 1e9 : i; };
    store.data.projects.sort((a, b) => at(a) - at(b)); await store.save(); res.json({ ok: true });
  });
  api.put('/settings', json, async (req, res) => {
    const b = req.body ?? {}, s = store.data.settings;
    for (const k of ['facebook', 'instagram']) if (b[k] && !/^https:\/\//i.test(b[k])) return res.status(400).json({ error: 'Линковете към социалните мрежи трябва да започват с https://' });
    for (const [k, n] of Object.entries(SETTING_LIMITS)) if (k in b) s[k] = str(b[k], n);
    if (!s.name) s.name = 'Вашата фирма';
    await store.save(); res.json(s);
  });
  api.post('/logo', image, async (req, res) => {
    const f = await readImage(req, res); if (!f) return;
    const old = store.data.settings.logo; store.data.settings.logo = f; await store.save(); if (old) await store.removeImage(old.id); res.json(store.data.settings);
  });
  api.delete('/logo', async (req, res) => { const old = store.data.settings.logo; store.data.settings.logo = null; await store.save(); if (old) await store.removeImage(old.id); res.json(store.data.settings); });
  api.put('/inquiries/:id', json, async (req, res) => { const q = store.data.inquiries.find(q => q.id === req.params.id); if (q) { q.read = !!req.body?.read; await store.save(); } res.json({ ok: true }); });
  api.delete('/inquiries/:id', async (req, res) => { store.data.inquiries = store.data.inquiries.filter(q => q.id !== req.params.id); await store.save(); res.json({ ok: true }); });

  app.use((req, res) => req.path.startsWith('/admin/api') || req.path.startsWith('/api') ? res.status(404).json({ error: 'Няма такъв адрес.' }) : res.status(404).send(notFound(store, base(req))));
  app.use((err, req, res, next) => {
    if (err.code === 'STALE') return res.status(409).json({ error: 'Данните са променени междувременно. Презаредете страницата и опитайте отново.' });
    if (['53100', '53200', '53000', '53400'].includes(err.code)) { console.error(err.message); return res.status(507).json({ error: 'Безплатният лимит в Neon е достигнат. Изтрийте стари снимки или проверете акаунта в Neon.' }); }
    const status = err.status || 500; if (status >= 500) console.error(err);
    res.status(status).json({ error: status === 413 ? 'Файлът е по-голям от 30 MB.' : 'Възникна грешка. Опитайте отново.' });
  });
  return { app, store };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const prod = !!process.env.RENDER || process.env.NODE_ENV === 'production';
  const password = process.env.ADMIN_PASSWORD || '';
  if (!password) console.warn('ADMIN_PASSWORD липсва: админ панелът е изключен.');
  const url = process.env.DATABASE_URL;
  // Без постоянно място снимките биха изчезнали при първия рестарт, затова сайтът отказва да тръгне.
  if (prod && !url && !process.env.DATA_DIR) { console.error('Липсва DATABASE_URL. Добавете адреса на базата от Neon в Environment.'); process.exit(1); }
  let db;
  if (url) {
    const { default: pg } = await import('pg');
    db = new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10e3, connectionTimeoutMillis: 20e3 });
    db.on('error', e => console.warn('Прекъсната връзка с базата:', e.message)); // Neon заспива и затваря връзките
  }
  const { app } = await createApp({
    dataDir: process.env.DATA_DIR || path.join(root, '.data'), db, cacheDir: path.join(os.tmpdir(), 'dograma-media'), password,
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'), secure: prod,
    siteUrl: (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '')
  });
  const port = process.env.PORT || 3000;
  const server = app.listen(port, '0.0.0.0', () => console.log(`http://localhost:${port}`));
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
}
