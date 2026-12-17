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
 *   /api/passkey/*           entrar con Face ID, huella o bloqueo del dispositivo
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


/* =====================================================================
 * Llaves de acceso (passkeys): Face ID, huella o bloqueo del dispositivo.
 * WebAuthn verificado aquí mismo, sin librerías externas.
 * ===================================================================== */
const fromB64url = (s) => {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const sha256 = async (buf) => new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
const eqBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const randomB64 = (n = 32) => { const b = new Uint8Array(n); crypto.getRandomValues(b); return b64url(b); };

/** Lector CBOR mínimo (lo que usa WebAuthn). Devuelve [valor, siguientePosición]. */
function cbor(buf, pos = 0) {
  const ib = buf[pos++], major = ib >> 5, info = ib & 31;
  let len = info;
  if (info === 24) len = buf[pos++];
  else if (info === 25) { len = (buf[pos] << 8) | buf[pos + 1]; pos += 2; }
  else if (info === 26) { len = ((buf[pos] << 24) >>> 0) + (buf[pos + 1] << 16) + (buf[pos + 2] << 8) + buf[pos + 3]; pos += 4; }
  else if (info > 26 && major !== 7) throw new Error('CBOR no soportado');
  switch (major) {
    case 0: return [len, pos];
    case 1: return [-1 - len, pos];
    case 2: return [buf.slice(pos, pos + len), pos + len];
    case 3: return [new TextDecoder().decode(buf.slice(pos, pos + len)), pos + len];
    case 4: { const a = []; for (let i = 0; i < len; i++) { const [v, p] = cbor(buf, pos); a.push(v); pos = p; } return [a, pos]; }
    case 5: { const m = new Map(); for (let i = 0; i < len; i++) { const [k, p1] = cbor(buf, pos); const [v, p2] = cbor(buf, p1); m.set(k, v); pos = p2; } return [m, pos]; }
    case 7: return [info === 20 ? false : info === 21 ? true : null, pos];
    default: throw new Error('CBOR no soportado');
  }
}

function parseAuthData(ad) {
  const flags = ad[32];
  const out = { rpIdHash: ad.slice(0, 32), flags, up: !!(flags & 1), uv: !!(flags & 4), signCount: ((ad[33] << 24) >>> 0) + (ad[34] << 16) + (ad[35] << 8) + ad[36] };
  if (flags & 0x40) {
    let p = 37 + 16;
    const idLen = (ad[p] << 8) | ad[p + 1]; p += 2;
    out.credId = ad.slice(p, p + idLen); p += idLen;
    out.coseKey = cbor(ad, p)[0];
  }
  return out;
}

function coseToJwk(m) {
  const kty = m.get(1), alg = m.get(3);
  if (kty === 2 && alg === -7) return { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64url(m.get(-2)), y: b64url(m.get(-3)), ext: true } };
  if (kty === 3 && alg === -257) return { alg: -257, jwk: { kty: 'RSA', n: b64url(m.get(-1)), e: b64url(m.get(-2)), alg: 'RS256', ext: true } };
  throw new Error('Tipo de llave no soportado');
}

/** Firma ECDSA en formato DER → formato r|s que entiende WebCrypto. */
function derToRaw(der) {
  let p = 2; if (der[1] & 0x80) p += der[1] & 0x7f;
  const int = () => { p++; const l = der[p++]; let v = der.slice(p, p + l); p += l; while (v.length > 32 && v[0] === 0) v = v.slice(1); const o = new Uint8Array(32); o.set(v, 32 - v.length); return o; };
  const r = int(), s = int(); const raw = new Uint8Array(64); raw.set(r); raw.set(s, 32); return raw;
}

async function verifySig(cred, data, sig) {
  if (cred.alg === -7) {
    const key = await crypto.subtle.importKey('jwk', cred.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(sig), data);
  }
  const key = await crypto.subtle.importKey('jwk', cred.jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, data);
}

async function checkClientData(env, url, b64, type, challengeId) {
  const raw = fromB64url(b64);
  const cd = JSON.parse(new TextDecoder().decode(raw));
  const expected = await env.TAT.get(`chal:${challengeId}`);
  await env.TAT.delete(`chal:${challengeId}`);
  if (!expected) throw new Error('El intento venció. Vuelve a intentarlo.');
  if (cd.type !== type) throw new Error('tipo inválido');
  if (cd.challenge !== expected) throw new Error('desafío inválido');
  if (cd.origin !== url.origin) throw new Error('origen inválido');
  return raw;
}

async function newChallenge(env) {
  const id = randomB64(12), challenge = randomB64(32);
  await env.TAT.put(`chal:${id}`, challenge, { expirationTtl: 300 });
  return { id, challenge };
}

const getKeys = async (env) => (await env.TAT.get('pk:list', 'json')) || [];
const putKeys = (env, list) => env.TAT.put('pk:list', JSON.stringify(list));

async function sessionHeaders(env, url) {
  const token = await makeToken(env);
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return { 'set-cookie': `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure}` };
}

async function handlePasskey(request, env, url) {
  const { pathname } = url, method = request.method, rpId = url.hostname;
  const body = method === 'POST' ? await request.json().catch(() => ({})) : {};

  if (pathname === '/api/passkey/available' && method === 'GET') return json({ available: (await getKeys(env)).length > 0 });

  if (pathname === '/api/passkey/register-options' && method === 'POST') {
    if (!(await isAuthed(request, env))) return json({ error: 'sesión requerida' }, 401);
    const keys = await getKeys(env), { id, challenge } = await newChallenge(env);
    return json({ challengeId: id, publicKey: {
      challenge, rp: { name: 'TAT Studio · Panel', id: rpId },
      user: { id: b64url(enc.encode('tat-admin')), name: 'admin@tatstudio', displayName: 'Administrador TAT Studio' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      excludeCredentials: keys.map((k) => ({ type: 'public-key', id: k.id })), attestation: 'none', timeout: 60000 } });
  }

  if (pathname === '/api/passkey/register' && method === 'POST') {
    if (!(await isAuthed(request, env))) return json({ error: 'sesión requerida' }, 401);
    try {
      const c = body.credential || {};
      await checkClientData(env, url, c.response?.clientDataJSON, 'webauthn.create', body.challengeId);
      const att = cbor(fromB64url(c.response?.attestationObject))[0];
      const ad = parseAuthData(att.get('authData'));
      if (!eqBytes(ad.rpIdHash, await sha256(enc.encode(rpId)))) throw new Error('dominio inválido');
      if (!ad.up || !ad.uv) throw new Error('El dispositivo no confirmó tu identidad');
      if (!ad.credId || b64url(ad.credId) !== c.id) throw new Error('credencial inválida');
      const { alg, jwk } = coseToJwk(ad.coseKey);
      const keys = await getKeys(env);
      if (keys.length >= 10) throw new Error('Máximo 10 dispositivos. Borra uno primero.');
      keys.push({ id: c.id, alg, jwk, counter: ad.signCount, name: clean(body.name || 'Mi dispositivo', 60), created: new Date().toISOString(), lastUsed: null });
      await putKeys(env, keys);
      return json({ ok: true });
    } catch (e) { return json({ error: e.message || 'No se pudo registrar' }, 400); }
  }

  if (pathname === '/api/passkey/login-options' && method === 'POST') {
    if (!(await rateLimit(env, request, 'pklogin', 10, 600))) return json({ error: 'Demasiados intentos. Espera 10 minutos.' }, 429);
    const keys = await getKeys(env);
    if (!keys.length) return json({ error: 'Aún no hay dispositivos registrados' }, 404);
    const { id, challenge } = await newChallenge(env);
    return json({ challengeId: id, publicKey: { challenge, rpId, userVerification: 'required', timeout: 60000, allowCredentials: keys.map((k) => ({ type: 'public-key', id: k.id })) } });
  }

  if (pathname === '/api/passkey/login' && method === 'POST') {
    try {
      const c = body.credential || {};
      const keys = await getKeys(env), cred = keys.find((k) => k.id === c.id);
      if (!cred) throw new Error('Este dispositivo no está registrado');
      const cdRaw = await checkClientData(env, url, c.response?.clientDataJSON, 'webauthn.get', body.challengeId);
      const adRaw = fromB64url(c.response?.authenticatorData);
      const ad = parseAuthData(adRaw);
      if (!eqBytes(ad.rpIdHash, await sha256(enc.encode(rpId)))) throw new Error('dominio inválido');
      if (!ad.up || !ad.uv) throw new Error('El dispositivo no confirmó tu identidad');
      const data = new Uint8Array(adRaw.length + 32); data.set(adRaw); data.set(await sha256(cdRaw), adRaw.length);
      if (!(await verifySig(cred, data, fromB64url(c.response?.signature)))) throw new Error('firma inválida');
      if (ad.signCount && cred.counter && ad.signCount <= cred.counter) throw new Error('Llave posiblemente clonada; bórrala y regístrala de nuevo');
      cred.counter = ad.signCount; cred.lastUsed = new Date().toISOString();
      await putKeys(env, keys);
      return json({ ok: true }, 200, await sessionHeaders(env, url));
    } catch (e) { return json({ error: e.message || 'No se pudo verificar' }, 401); }
  }

  if (pathname === '/api/passkey/list' && method === 'GET') {
    if (!(await isAuthed(request, env))) return json({ error: 'sesión requerida' }, 401);
    return json({ items: (await getKeys(env)).map(({ id, name, created, lastUsed }) => ({ id, name, created, lastUsed })) });
  }
  if (pathname.startsWith('/api/passkey/') && method === 'DELETE') {
    if (!(await isAuthed(request, env))) return json({ error: 'sesión requerida' }, 401);
    const id = decodeURIComponent(pathname.slice('/api/passkey/'.length));
    await putKeys(env, (await getKeys(env)).filter((k) => k.id !== id));
    return json({ ok: true });
  }
  return json({ error: 'no encontrado' }, 404);
}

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

  if (pathname.startsWith('/api/passkey/')) return handlePasskey(request, env, url);

  /* ---- sesión ---- */
  if (pathname === '/api/login' && method === 'POST') {
    if (!(await rateLimit(env, request, 'login', 5, 600))) return json({ error: 'Demasiados intentos. Espera 10 minutos.' }, 429);
    let body = {};
    try { body = await request.json(); } catch {}
    if (!safeEqual(String(body.password || ''), env.ADMIN_PASSWORD)) return json({ error: 'Contraseña incorrecta' }, 401);
    return json({ ok: true }, 200, await sessionHeaders(env, url));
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
