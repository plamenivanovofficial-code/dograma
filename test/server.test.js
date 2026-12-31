import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp } from '../server.js';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dograma-'));
const opts = { dataDir: dir, password: 'правилна-парола', secret: 'x' };
const start = async () => { const { app } = await createApp(opts); return new Promise(r => { const s = app.listen(0, () => r({ s, u: `http://localhost:${s.address().port}` })); }); };
let { s: srv, u } = await start(), cookie = '';
const call = (m, p, body, h = {}) => fetch(u + p, { method: m, headers: { origin: u, cookie, ...(body && !Buffer.isBuffer(body) ? { 'content-type': 'application/json' } : {}), ...h }, body: Buffer.isBuffer(body) ? body : body && JSON.stringify(body) });
test.after(async () => { srv.close(); await fs.rm(dir, { recursive: true }); });

test('публичните страници се отварят', async () => {
  for (const p of ['/', '/obekti/primerna-kashta', '/poveritelnost', '/sitemap.xml', '/robots.txt', '/healthz', '/media/house-480.webp']) assert.equal((await fetch(u + p)).status, 200, p);
  assert.equal((await fetch(u + '/obekti/nyama')).status, 404);
  assert.notEqual((await fetch(u + '/media/..%2fdata.json')).status, 200);
});

test('админ API е затворен без парола и от чужд сайт', async () => {
  assert.equal((await call('GET', '/admin/api/state')).status, 401);
  assert.equal((await call('POST', '/admin/login', { password: 'грешна' })).status, 401);
  assert.equal((await call('POST', '/admin/login', { password: opts.password }, { origin: 'https://evil.example' })).status, 403);
  const r = await call('POST', '/admin/login', { password: opts.password }); assert.equal(r.status, 200);
  const c = r.headers.get('set-cookie'); assert.match(c, /HttpOnly; SameSite=Strict/); cookie = c.split(';')[0];
  assert.equal((await call('GET', '/admin/api/state')).status, 200);
  assert.equal((await call('POST', '/admin/api/projects', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('GET', '/admin/api/state', undefined, { cookie: cookie.replace(/.$/, c => c === 'A' ? 'B' : 'A').replace(/sid=\d/, 'sid=9') })).status, 401);
});

test('качената снимка оцелява след рестарт', async () => {
  const p = await (await call('POST', '/admin/api/projects', { title: 'Къща в Бояна <b>' })).json(); assert.equal(p.slug, 'kashta-v-boyana-b');
  const jpg = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#456' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const [a, b] = await Promise.all([1, 2].map(async () => (await call('POST', `/admin/api/projects/${p.id}/photos`, jpg)).json()));
  const q = a.photos.length > b.photos.length ? a : b; assert.equal(q.photos.length, 2); assert.ok(q.photos[0].h > q.photos[0].w, 'завъртяна по EXIF');
  assert.equal((await call('POST', `/admin/api/projects/${p.id}/photos`, Buffer.from('<svg/>'))).status, 415);
  assert.equal((await call('PUT', `/admin/api/projects/${p.id}`, { ...q, published: true, photos: q.photos.toReversed() })).status, 200);
  srv.close(); srv.closeAllConnections(); ({ s: srv, u } = await start());
  const html = await (await fetch(`${u}/obekti/${p.slug}`)).text(); assert.match(html, /Къща в Бояна &lt;b&gt;/); assert.ok(html.indexOf(q.photos[1].id) < html.indexOf(q.photos[0].id));
  assert.equal((await fetch(`${u}/media/${q.photos[0].id}-1000.webp`)).status, 200);
  assert.equal((await sharp(path.join(dir, 'media', `${q.photos[0].id}-2000.webp`)).metadata()).exif, undefined);
  assert.equal((await call('DELETE', `/admin/api/projects/${p.id}`)).status, 200);
  assert.equal((await fetch(`${u}/media/${q.photos[0].id}-1000.webp`)).status, 404);
});

test('запитванията се записват', async () => {
  assert.equal((await call('POST', '/api/zapitvane', { name: 'Иван' })).status, 400);
  assert.equal((await call('POST', '/api/zapitvane', { name: 'Бот', phone: '0888000000', website: 'x' })).status, 200);
  assert.equal((await call('POST', '/api/zapitvane', { name: 'Иван', phone: '0888 000 000', message: 'Три прозореца' })).status, 200);
  const st = await (await call('GET', '/admin/api/state')).json(); assert.equal(st.inquiries.length, 1); assert.equal(st.inquiries[0].name, 'Иван');
});

test('настройките стигат до сайта', async () => {
  assert.equal((await call('PUT', '/admin/api/settings', { facebook: 'javascript:alert(1)' })).status, 400);
  assert.equal((await call('PUT', '/admin/api/settings', { name: 'Тест & Ко', phone: '+359 888 000 000' })).status, 200);
  const html = await (await fetch(u)).text(); assert.match(html, /Тест &amp; Ко/); assert.match(html, /tel:\+359888000000/);
});

test('паролата се заключва след много опити', async () => {
  let last; for (let i = 0; i < 11; i++) last = await call('POST', '/admin/login', { password: 'x' }); assert.equal(last.status, 429);
});
