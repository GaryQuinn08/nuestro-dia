const SITE = 'https://garyquinn08.github.io';
const PROJECT = 'citas-e16ea';
const FIRESTORE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const UTF8 = new TextEncoder();
const ID = /^[A-Za-z0-9]{20}$/;
const allowedPush = /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)$/i;
const sections = {
  events: ['una actividad', 'hoy'],
  watch: ['un título del catálogo', 'ver'],
  plans: ['un plan', 'planes'],
  todos: ['un pendiente', 'pendientes'],
  memories: ['un recuerdo', 'nosotros', 'recuerdos'],
  countdowns: ['una cuenta regresiva', 'nosotros', 'cuenta'],
  polls: ['una votación', 'nosotros', 'votos'],
  letters: ['una cartita', 'nosotros', 'cartas'],
};
const verbs = { created: 'agregó', updated: 'actualizó', deleted: 'eliminó', completed: 'completó', reopened: 'reabrió' };

function bytes(...parts) {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function decode64(text) {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

function encode64(data) {
  return btoa(String.fromCharCode(...data)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function encodeJSON(value) { return encode64(UTF8.encode(JSON.stringify(value))); }

async function derive(ikm, salt, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

async function seal(payload, deviceKey, auth, salt = crypto.getRandomValues(new Uint8Array(16)), serverKeys) {
  const algorithm = { name: 'ECDH', namedCurve: 'P-256' };
  const keys = serverKeys || await crypto.subtle.generateKey(algorithm, true, ['deriveBits']);
  const serverKey = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  const peer = await crypto.subtle.importKey('raw', deviceKey, algorithm, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, keys.privateKey, 256));
  const ikm = await derive(secret, auth, bytes(UTF8.encode('WebPush: info\0'), deviceKey, serverKey), 32);
  const [cek, nonce] = await Promise.all([
    derive(ikm, salt, UTF8.encode('Content-Encoding: aes128gcm\0'), 16),
    derive(ikm, salt, UTF8.encode('Content-Encoding: nonce\0'), 12),
  ]);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce },
    aes, bytes(UTF8.encode(payload), Uint8Array.of(2))));
  return bytes(salt, Uint8Array.of(0, 0, 16, 0, serverKey.length), serverKey, encrypted);
}

async function vapid(origin, jwk, publicKey) {
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const jwt = encodeJSON({ typ: 'JWT', alg: 'ES256' }) + '.' +
    encodeJSON({ aud: origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: SITE + '/nuestro-dia/' });
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, UTF8.encode(jwt));
  return `vapid t=${jwt}.${encode64(new Uint8Array(signature))}, k=${publicKey}`;
}

function response(status, body) {
  return new Response(body == null ? null : JSON.stringify(body), {
    status,
    headers: {
      'Access-Control-Allow-Origin': SITE,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization',
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json',
    },
  });
}

function userFor(token) {
  try {
    const payload = JSON.parse(new TextDecoder().decode(decode64(token.split('.')[1])));
    return payload.aud === PROJECT && payload.iss === 'https://securetoken.google.com/' + PROJECT &&
      typeof payload.sub === 'string' && payload.sub && payload.exp > Date.now() / 1000 ? payload.sub : null;
  } catch (_) { return null; }
}

const field = (doc, name) => doc.fields?.[name]?.stringValue;

function deviceFor(doc, sender) {
  const uid = field(doc, 'uid');
  if (!uid || uid === sender) return null;
  const endpoint = field(doc, 'endpoint');
  const p256dh = field(doc, 'p256dh');
  const auth = field(doc, 'auth');
  if (!endpoint || endpoint.length > 1500 || !/^[\w-]{87}$/.test(p256dh || '') || !/^[\w-]{22}$/.test(auth || '')) return null;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !allowedPush.test(url.hostname)) return null;
    return { endpoint: url.href, origin: url.origin, p256dh, auth };
  } catch (_) { return null; }
}

function noticeFor(doc, id) {
  const section = field(doc, 'section'), action = field(doc, 'action');
  if (!Object.hasOwn(sections, section) || !Object.hasOwn(verbs, action)) return null;
  const [item, tab, sub = ''] = sections[section];
  const sender = field(doc, 'actorName')?.replace(/[\s\p{Cc}\u202A-\u202E\u2066-\u2069]+/gu, ' ').trim().slice(0, 24).trimEnd() || 'Tu pareja';
  const verb = section === 'letters' && action === 'created' ? 'envió' : verbs[action];
  return { data: { title: 'Nuestro Día', body: `${sender} ${verb} ${item}.`, tab, sub, tag: 'actividad-' + id } };
}

async function notify(token, id, jwk, publicKey) {
  const uid = userFor(token);
  if (!uid) return response(401);
  const url = FIRESTORE + '/activity/' + id;
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const found = await fetch(url, { headers, redirect: 'error' });
  if (!found.ok) return response(403);
  // Firestore verified the Firebase ID token and the project's rules authorized this request.
  const activity = await found.json();
  if (field(activity, 'actorUid') !== uid) return response(403);
  if (!activity.createTime || Date.now() - Date.parse(activity.createTime) > 10 * 60_000 ||
      activity.fields?.pushAttempted?.booleanValue === true) return response(204);
  const notice = noticeFor(activity, id);
  if (!notice) return response(400);

  const subscriptions = await fetch(FIRESTORE + ':runQuery', {
    method: 'POST', headers, redirect: 'error',
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'settings' }],
      where: { fieldFilter: { field: { fieldPath: 'kind' }, op: 'EQUAL', value: { stringValue: 'browser-push' } } },
      limit: 24,
    } }),
  });
  if (!subscriptions.ok) return response(502);
  const targets = new Map((await subscriptions.json()).filter(item => item.document)
    .map(item => deviceFor(item.document, uid)).filter(Boolean).map(device => [device.endpoint, device]));
  if (!targets.size) return response(204);

  const claimUrl = new URL(url);
  claimUrl.searchParams.set('updateMask.fieldPaths', 'pushAttempted');
  claimUrl.searchParams.set('currentDocument.updateTime', activity.updateTime);
  const claim = await fetch(claimUrl, {
    method: 'PATCH', headers, redirect: 'error',
    body: JSON.stringify({ fields: { pushAttempted: { booleanValue: true } } }),
  });
  if (claim.status === 409 || claim.status === 412) return response(204);
  if (!claim.ok) return response(502);

  const results = await Promise.allSettled([...targets.values()].map(async (device) => {
    const [body, authorization] = await Promise.all([
      seal(JSON.stringify(notice), decode64(device.p256dh), decode64(device.auth)),
      vapid(device.origin, jwk, publicKey),
    ]);
    return fetch(device.endpoint, {
      method: 'POST', body, redirect: 'error',
      headers: { Authorization: authorization, 'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high' },
    });
  }));
  const delivered = results.filter(result => result.status === 'fulfilled' && result.value.ok).length;
  return response(200, { delivered });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (request.method === 'OPTIONS') return response(204);
    if (request.headers.get('Origin') !== SITE) return response(403);
    const match = path.match(/^\/notify\/([^/]+)$/);
    if (!(request.method === 'GET' && path === '/config') &&
        !(request.method === 'POST' && match && ID.test(match[1]))) return response(404);
    try {
      if (!env.VAPID_PRIVATE_JWK) return response(503);
      const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
      const key = encode64(bytes(Uint8Array.of(4), decode64(jwk.x), decode64(jwk.y)));
      if (path === '/config') return response(200, { vapidKey: key });
      const bearer = request.headers.get('Authorization') || '';
      if (!bearer.startsWith('Bearer ') || bearer.length > 6000) return response(401);
      return await notify(bearer.slice(7), match[1], jwk, key);
    } catch (_) { return response(502); }
  },
};
