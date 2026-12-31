// Данните стоят в един JSON файл, снимките до него в media/. И двете са върху постоянния диск на Render.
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

export class Store {
  constructor(dir, seedDir) {
    this.dir = dir; this.seedDir = seedDir; this.file = path.join(dir, 'data.json'); this.media = path.join(dir, 'media'); this.queue = Promise.resolve();
  }
  async init() {
    await fs.mkdir(this.media, { recursive: true });
    const seed = JSON.parse(await fs.readFile(path.join(this.seedDir, 'seed.json'), 'utf8'));
    let raw = null;
    try { raw = await fs.readFile(this.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (raw === null) {
      await fs.cp(path.join(this.seedDir, 'media'), this.media, { recursive: true });
      this.data = seed;
      await this.save();
    } else {
      // Повреден файл спира старта, вместо да бъде презаписан с примерните данни.
      this.data = JSON.parse(raw);
      this.data.settings = { ...seed.settings, ...this.data.settings };
    }
    return this;
  }
  // Записите минават един по един и подменят файла наведнъж.
  save() {
    const job = this.queue.then(async () => {
      const tmp = this.file + '.tmp';
      await fs.writeFile(tmp, JSON.stringify(this.data, null, 1));
      await fs.rename(tmp, this.file);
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
      for (const w of SIZES) await sharp(base.data).resize(w, w, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(this.media, `${id}-${w}.webp`));
    } catch (e) { await this.removeImage(id); throw e; }
    return { id, w: base.info.width, h: base.info.height };
  }
  async removeImage(id) {
    if (!/^[a-z0-9]+$/.test(id)) return;
    await Promise.all(SIZES.map(w => fs.rm(path.join(this.media, `${id}-${w}.webp`), { force: true })));
  }
}
