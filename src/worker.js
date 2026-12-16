/**
 * TAT Studio · Worker de Cloudflare
 * Sirve la web (carpeta /public) y una API pequeña para el panel:
 *   GET  /api/content        contenido editable (público)
 *   PUT  /api/content        guardar contenido            (requiere sesión)
 *   POST /api/login          iniciar sesión con contraseña
 *   POST /api/logout         cerrar sesión
 *   GET  /api/session        ¿hay sesión activa?
 *   POST /api/upload         subir imagen (máx. 5 MB)     (requiere sesión)
 *   GET  /media/<id>         servir imagen subida
 *   POST /api/messages       guardar mensaje del formulario (público)
 *   GET  /api/messages       listar mensajes               (requiere sesión)
 *   DELETE /api/messages/<id> borrar mensaje               (requiere sesión)
 *
 * Todo se guarda en un solo espacio KV llamado TAT.
 * Secretos necesarios: ADMIN_PASSWORD y SESSION_SECRET (wrangler secret put).
 */

const COOKIE = 'tat_s';
const SESSION_HOURS = 12;
const IMG_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const MAX_IMG = 5 * 1024 * 1024;
const MAX_CONTENT = 900 * 1024;

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

async function makeToken(env) {
  const exp = Date.now() + SESSION_HOURS * 3600e3;
  return `${exp}.${await hmac(env.SESSION_SECRET, String(exp))}`;
}

async function isAuthed(request, env) {
  const cookie = request.headers.get('cookie') || '';
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(env.SESSION_SECRET, exp));
}

/** Límite simple por IP usando KV (ventana fija). */
async function rateLimit(env, request, bucket, max, windowSec) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const key = `rl:${bucket}:${ip}:${Math.floor(Date.now() / (windowSec * 1000))}`;
  const n = Number((await env.TAT.get(key)) || 0);
  if (n >= max) return false;
  await env.TAT.put(key, String(n + 1), { expirationTtl: Math.max(60, windowSec + 5) });
  return true;
}

/** Las peticiones que cambian algo deben venir del mismo sitio. */
function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  return origin === new URL(request.url).origin;
}

const clean = (s, max = 4000) => String(s ?? '').slice(0, max);

async function handleApi(request, env, url) {
  const { pathname } = url;
  const method = request.method;
  if (method !== 'GET' && !sameOrigin(request)) return json({ error: 'origen no permitido' }, 403);

  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    if (pathname !== '/api/content' || method !== 'GET') return json({ error: 'Faltan los secretos ADMIN_PASSWORD y SESSION_SECRET' }, 500);
  }

  /* ---- contenido ---- */
  if (pathname === '/api/content' && method === 'GET') {
    const data = await env.TAT.get('content', 'json');
    return json(data || {}, 200, { 'cache-control': 'public, max-age=30' });
  }
  if (pathname === '/api/content' && method === 'PUT') {
    if (!(await isAuthed(request, env))) return json({ error: 'sesión requerida' }, 401);
    const text = await request.text();
    if (text.length > MAX_CONTENT) return json({ error: 'contenido demasiado grande' }, 413);
    let data;
    try { data = JSON.parse(text); } catch { return json({ error: 'JSON inválido' }, 400); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: 'formato inválido' }, 400);
    data.updatedAt = new Date().toISOString();
    const prev = await env.TAT.get('content');
    if (prev) await env.TAT.put('content:backup', prev);
    await env.TAT.put('content', JSON.stringify(data));
    return json({ ok: true, updatedAt: data.updatedAt });
  }

  /* ---- sesión ---- */
  if (pathname === '/api/login' && method === 'POST') {
    if (!(await rateLimit(env, request, 'login', 5, 600))) return json({ error: 'Demasiados intentos. Espera 10 minutos.' }, 429);
    let body = {};
    try { body = await request.json(); } catch {}
    if (!safeEqual(String(body.password || ''), env.ADMIN_PASSWORD)) return json({ error: 'Contraseña incorrecta' }, 401);
    const token = await makeToken(env);
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure}` });
  }
  if (pathname === '/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` });
  }
  if (pathname === '/api/session' && method === 'GET') {
    return json({ authed: await isAuthed(request, env) });
  }

  /* ---- imágenes ---- */
  if (pathname === '/api/upload' && method === 'POST') {
    if (!(await isAuthed(request, env))) return json({ error: 'sesión requerida' }, 401);
    const form = await request.formData().catch(() => null);
    const file = form && form.get('file');
    if (!file || typeof file === 'string') return json({ error: 'no llegó ninguna imagen' }, 400);
    const ext = IMG_TYPES[file.type];
    if (!ext) return json({ error: 'Formato no permitido. Usa JPG, PNG, WebP, GIF o AVIF.' }, 415);
    if (file.size > MAX_IMG) return json({ error: 'La imagen supera 5 MB.' }, 413);
    const id = `${crypto.randomUUID()}.${ext}`;
    await env.TAT.put(`img:${id}`, await file.arrayBuffer(), { metadata: { type: file.type, size: file.size } });
    return json({ ok: true, url: `/media/${id}` });
  }

  /* ---- mensajes del formulario ---- */
  if (pathname === '/api/messages' && method === 'POST') {
    if (!(await rateLimit(env, request, 'msg', 5, 600))) return json({ error: 'Demasiados mensajes, intenta más tarde.' }, 429);
    let b = {};
    try { b = await request.json(); } catch { return json({ error: 'JSON inválido' }, 400); }
    if (!clean(b.nombre, 120).trim() || !clean(b.contacto, 160).trim()) return json({ error: 'faltan datos' }, 400);
    const id = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const msg = { id, fecha: new Date().toISOString(), nombre: clean(b.nombre, 120), contacto: clean(b.contacto, 160), tipo: clean(b.tipo, 120), web: clean(b.web, 300), mensaje: clean(b.mensaje, 3000), origen: clean(b.origen, 40) };
    await env.TAT.put(`msg:${id}`, JSON.stringify(msg), { expirationTtl: 60 * 60 * 24 * 180 });
    return json({ ok: true });
  }
  if (pathname === '/api/messages' && method === 'GET') {
    if (!(await isAuthed(request, env))) return json({ error: 'sesión requerida' }, 401);
    const list = await env.TAT.list({ prefix: 'msg:', limit: 200 });
    const items = (await Promise.all(list.keys.map((k) => env.TAT.get(k.name, 'json')))).filter(Boolean);
    items.sort((a, b) => b.fecha.localeCompare(a.fecha));
    return json({ items });
  }
  if (pathname.startsWith('/api/messages/') && method === 'DELETE') {
    if (!(await isAuthed(request, env))) return json({ error: 'sesión requerida' }, 401);
    const id = pathname.split('/').pop();
    if (!/^[\w-]+$/.test(id)) return json({ error: 'id inválido' }, 400);
    await env.TAT.delete(`msg:${id}`);
    return json({ ok: true });
  }

  return json({ error: 'no encontrado' }, 404);
}

async function handleMedia(env, url) {
  const id = url.pathname.slice('/media/'.length);
  if (!/^[\w-]+\.(jpg|png|webp|gif|avif)$/.test(id)) return new Response('No encontrado', { status: 404 });
  const { value, metadata } = await env.TAT.getWithMetadata(`img:${id}`, 'arrayBuffer');
  if (!value) return new Response('No encontrado', { status: 404 });
  return new Response(value, {
    headers: {
      'content-type': (metadata && metadata.type) || 'application/octet-stream',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'SAMEORIGIN',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let res;
    try {
      if (url.pathname.startsWith('/api/')) res = await handleApi(request, env, url);
      else if (url.pathname.startsWith('/media/')) res = await handleMedia(env, url);
      else {
        res = await env.ASSETS.fetch(request);
        if (url.pathname.startsWith('/admin')) {
          res = new Response(res.body, res);
          res.headers.set('cache-control', 'no-store');
          res.headers.set('x-robots-tag', 'noindex, nofollow');
        }
      }
    } catch (err) {
      res = json({ error: 'error interno' }, 500);
    }
    res = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    return res;
  },
};
