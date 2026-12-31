import crypto from 'node:crypto';
const DAY = 864e5, NAME = 'sid';
const hash = s => crypto.createHash('sha256').update(s).digest();

export function createAuth({ password, secret, secure }) {
  // Смяната на паролата прекратява всички стари сесии.
  const key = crypto.createHmac('sha256', secret).update(password || '').digest();
  const sign = v => crypto.createHmac('sha256', key).update(v).digest('base64url');
  const cookie = (v, age) => `${NAME}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`;
  return {
    enabled: !!password,
    check: p => !!password && typeof p === 'string' && crypto.timingSafeEqual(hash(p), hash(password)),
    login(res) { const exp = String(Date.now() + 14 * DAY); res.setHeader('Set-Cookie', cookie(`${exp}.${sign(exp)}`, 14 * 86400)); },
    logout(res) { res.setHeader('Set-Cookie', cookie('', 0)); },
    valid(req) {
      const m = /(?:^|;\s*)sid=(\d+)\.([\w-]+)/.exec(req.headers.cookie || '');
      if (!password || !m || +m[1] < Date.now()) return false;
      const a = Buffer.from(m[2]), b = Buffer.from(sign(m[1]));
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
  };
}

export function limiter(max, windowMs) {
  const hits = new Map();
  setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (v.until < t) hits.delete(k); }, windowMs).unref();
  return {
    blocked: k => { const h = hits.get(k); return !!h && h.until > Date.now() && h.n >= max; },
    hit(k) { const h = hits.get(k); if (!h || h.until < Date.now()) hits.set(k, { n: 1, until: Date.now() + windowMs }); else h.n++; },
    clear: k => hits.delete(k)
  };
}
