import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

sharp.concurrency(1);
sharp.cache(false);

export const SIZES = [480, 1000, 2000];
const translit = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sht',ъ:'a',ь:'y',ю:'yu',я:'ya' };
export const slugify = s => s.toLowerCase().replace(/[а-я]/g, c => translit[c] ?? '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'obekt';
export const newId = () => crypto.randomBytes(8).toString('hex');

// Общата част. Къде точно се пише решават FileStore (диск) и PgStore (Neon).
class Store {
  constructor(seedDir) { this.seedDir = seedDir; this.queue = Promise.resolve(); this.epoch = 0; this.quality = 80; }
  async init() {
    const seed = JSON.parse(await fs.readFile(path.join(this.seedDir, 'seed.json'), 'utf8'));
    await this.open();
    this.data = await this.load();
    if (this.data) this.data.settings = { ...seed.settings, ...this.data.settings };
    else { await this.seed(); this.data = seed; await this.save(); }
    this.saved = JSON.stringify(this.data);
    return this;
  }
  // Записите минават един по един. Ако запис не успее, паметта се връща към последното записано,
  // а чакащите зад него записи също отказват, за да не се отчете като записано нещо изгубено.
  save() {
    const epoch = this.epoch;
    const job = this.queue.then(async () => {
      if (epoch !== this.epoch) throw new Error('предишен запис не успя');
      const text = JSON.stringify(this.data);
      try { await this.write(text); this.saved = text; }
      catch (e) {
        this.epoch++;
        const fresh = e.code === 'STALE' ? await this.load().catch(() => null) : null;
        if (fresh) this.saved = JSON.stringify(fresh);
        if (this.saved) this.data = JSON.parse(this.saved);
        throw e;
      }
    });
    this.queue = job.catch(() => {});
    return job;
  }
  project(id) { return this.data.projects.find(p => p.id === id); }
  published() { return this.data.projects.filter(p => p.published && p.photos.length); }
  uniqueSlug(title, id) {
    const base = slugify(title); let s = base, n = 2;
    while (this.data.projects.some(p => p.slug === s && p.id !== id)) s = `${base}-${n++}`;
    return s;
  }
  // rotate() оправя ориентацията от телефона; метаданните (и GPS) не се пазят.
  processImage(buf) {
    const job = (this.imageQueue ?? Promise.resolve()).then(() => this.#process(buf));
    this.imageQueue = job.catch(() => {});
    return job;
  }
  async #process(buf) {
    const meta = await sharp(buf, { limitInputPixels: 120e6 }).metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format)) throw new Error('format');
    const id = newId(), base = await sharp(buf, { limitInputPixels: 120e6 }).rotate().resize(2000, 2000, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
    try {
      for (const w of SIZES) await sharp(base.data).resize(w, w, { fit: 'inside', withoutEnlargement: true }).webp({ quality: this.quality }).toBuffer().then(b => this.put(id, w, b));
    } catch (e) { await this.removeImage(id); throw e; }
    return { id, w: base.info.width, h: base.info.height };
  }
}

export class FileStore extends Store {
  constructor(dir, seedDir) { super(seedDir); this.file = path.join(dir, 'data.json'); this.media = path.join(dir, 'media'); }
  open() { return fs.mkdir(this.media, { recursive: true }); }
  // Повреден файл спира старта, вместо да бъде презаписан с примерните данни.
  async load() { try { return JSON.parse(await fs.readFile(this.file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
  seed() { return fs.cp(path.join(this.seedDir, 'media'), this.media, { recursive: true }); }
  async write(text) { const tmp = this.file + '.tmp'; await fs.writeFile(tmp, text); await fs.rename(tmp, this.file); }
  put(id, w, buf) { return fs.writeFile(path.join(this.media, `${id}-${w}.webp`), buf); }
  async image(id, w) { try { return await fs.readFile(path.join(this.media, `${id}-${w}.webp`)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
  async removeImage(id) { await Promise.all(SIZES.map(w => fs.rm(path.join(this.media, `${id}-${w}.webp`), { force: true }))); }
}

// Всичко стои в Neon. Дискът е само временен кеш, за да не се тегли една снимка от базата при всяко отваряне.
export class PgStore extends Store {
  constructor(db, seedDir, cacheDir) { super(seedDir); this.db = db; this.cache = cacheDir; this.version = 0; this.quality = 76; }
  async open() {
    await fs.mkdir(this.cache, { recursive: true });
    await this.db.query('CREATE TABLE IF NOT EXISTS site_data (id int PRIMARY KEY, version int NOT NULL, data jsonb NOT NULL)');
    await this.db.query('CREATE TABLE IF NOT EXISTS site_photos (id text NOT NULL, size int NOT NULL, bytes bytea NOT NULL, PRIMARY KEY (id, size))');
  }
  async load() {
    const { rows: [r] } = await this.db.query('SELECT version, data FROM site_data WHERE id = 1');
    if (!r) return null;
    this.version = r.version; return r.data;
  }
  async seed() { /* примерните снимки се четат направо от кода */ }
  // Номерът на версията пази от две копия на сайта, които се презаписват взаимно при ново качване.
  async write(text) {
    const { rows } = this.version
      ? await this.db.query('UPDATE site_data SET data = $1::jsonb, version = version + 1 WHERE id = 1 AND version = $2 RETURNING version', [text, this.version])
      : await this.db.query('INSERT INTO site_data (id, version, data) VALUES (1, 1, $1::jsonb) ON CONFLICT DO NOTHING RETURNING version', [text]);
    if (!rows.length) throw Object.assign(new Error('данните са променени другаде'), { code: 'STALE' });
    this.version = rows[0].version;
  }
  async put(id, w, buf) { await this.db.query('INSERT INTO site_photos (id, size, bytes) VALUES ($1, $2, $3)', [id, w, buf]); }
  async image(id, w) {
    const name = `${id}-${w}.webp`;
    for (const dir of [path.join(this.seedDir, 'media'), this.cache]) try { return await fs.readFile(path.join(dir, name)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const { rows: [r] } = await this.db.query('SELECT bytes FROM site_photos WHERE id = $1 AND size = $2', [id, w]);
    if (!r) return null;
    const buf = Buffer.from(r.bytes), tmp = path.join(this.cache, `${name}.${newId()}`);
    await fs.writeFile(tmp, buf).then(() => fs.rename(tmp, path.join(this.cache, name))).catch(() => {});
    return buf;
  }
  async removeImage(id) {
    await this.db.query('DELETE FROM site_photos WHERE id = $1', [id]);
    await Promise.all(SIZES.map(w => fs.rm(path.join(this.cache, `${id}-${w}.webp`), { force: true })));
  }
}
