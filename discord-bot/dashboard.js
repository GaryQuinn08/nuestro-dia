const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { PermissionFlagsBits } = require('discord.js');
const { validateSettings, visibleTextChannel, canWelcome, canAssign } = require('./settings');

const SESSION_SECONDS = 8 * 60 * 60;
const DISCORD = 'https://discord.com/api/v10';
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/panel.css', ['panel.css', 'text/css']],
  ['/panel.js', ['panel.js', 'text/javascript']],
]);

function sign(value, key) {
  return createHmac('sha256', key).update(value).digest('base64url');
}

function sameSecret(first, second) {
  if (!first || !second || first.length !== second.length) return false;
  const left = Buffer.from(first);
  const right = Buffer.from(second);
  return left.length === right.length && timingSafeEqual(left, right);
}

function createSession(userId, key, now = Date.now()) {
  const value = `${userId}.${now + SESSION_SECONDS * 1000}`;
  return `${value}.${sign(value, key)}`;
}

function sessionUser(session, key, now = Date.now()) {
  const [id, expiration, signature, extra] = (session ?? '').split('.');
  if (extra !== undefined || !/^\d{17,20}$/.test(id) ||
      !/^\d{13}$/.test(expiration) || Number(expiration) <= now ||
      !sameSecret(signature, sign(`${id}.${expiration}`, key))) return null;
  return id;
}

function cookies(request) {
  return Object.fromEntries((request.headers.cookie ?? '').split(';').filter((pair) => pair.includes('='))
    .map((pair) => pair.trim().split('=', 2)));
}

function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
    throw invalid('El contenido debe estar en formato JSON.', 415);
  }
  let size = 0;
  const parts = [];
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    size += part.length;
    if (size > 24_000) {
      request.resume();
      throw invalid('La configuración es demasiado grande.', 413);
    }
    parts.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(parts));
  } catch {
    throw invalid('El contenido JSON no es válido.');
  }
}

async function discordJson(path, options) {
  const response = await fetch(DISCORD + path, { ...options, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw invalid('Discord no pudo completar el inicio de sesión.', 502);
  return response.json();
}

function dashboard({ guild, settings, onSaved, memberEvents, report, fetchDiscord = discordJson }, env = process.env) {
  if (!env.DASHBOARD_ORIGIN) return null;
  const base = new URL(env.DASHBOARD_ORIGIN);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if (base.username || base.password || base.href !== `${base.origin}/` ||
      (base.protocol !== 'https:' && !(local && base.protocol === 'http:'))) {
    throw new Error('DASHBOARD_ORIGIN debe ser la dirección HTTPS del panel, sin rutas.');
  }
  const origin = base.origin;
  const redirectUri = `${origin}/auth/discord/callback`;
  const key = env.DASHBOARD_SESSION_SECRET;
  const clientSecret = env.DISCORD_CLIENT_SECRET;
  if (!key || key.length < 32 || !clientSecret) {
    throw new Error('Configura DISCORD_CLIENT_SECRET y DASHBOARD_SESSION_SECRET (32 caracteres o más).');
  }

  const cookieName = (name) => base.protocol === 'https:' ? `__Host-nyappy_${name}` : `nyappy_${name}`;

  function cookie(name, value, seconds) {
    name = cookieName(name);
    return `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${base.protocol === 'https:' ? '; Secure' : ''}`;
  }

  async function admin(id) {
    const member = await guild.members.fetch({ user: id, force: true }).catch((error) => {
      if (Number(error.code) === 10007) return null;
      throw error;
    });
    return member?.permissions.has(PermissionFlagsBits.Administrator) ? member : null;
  }

  function json(response, status, value) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(value));
  }

  function redirect(response, target, values = []) {
    response.writeHead(303, { Location: target, ...(values.length && { 'Set-Cookie': values }) });
    response.end();
  }

  async function route(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const url = new URL(request.url, origin);
    const path = url.pathname;
    const method = request.method;
    const jar = cookies(request);

    if (method === 'GET' && files.has(path)) {
      const [file, type] = files.get(path);
      const text = await readFile(join(__dirname, 'dashboard', file));
      response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
      return response.end(text);
    }
    if (method === 'GET' && path === '/auth/discord') {
      const state = randomBytes(32).toString('base64url');
      const authorize = new URL('https://discord.com/oauth2/authorize');
      authorize.search = new URLSearchParams({
        client_id: guild.client.user.id, response_type: 'code', redirect_uri: redirectUri, scope: 'identify', state,
      });
      return redirect(response, authorize.href, [cookie('state', state, 600)]);
    }
    if (method === 'GET' && path === '/auth/discord/callback') {
      const clear = cookie('state', '', 0);
      const code = url.searchParams.get('code');
      if (!code || !sameSecret(url.searchParams.get('state'), jar[cookieName('state')])) {
        return redirect(response, '/?login=expired', [clear]);
      }
      try {
        const { access_token: token } = await fetchDiscord('/oauth2/token', {
          method: 'POST',
          body: new URLSearchParams({
            client_id: guild.client.user.id, client_secret: clientSecret,
            grant_type: 'authorization_code', code, redirect_uri: redirectUri,
          }),
        });
        const { id } = await fetchDiscord('/users/@me', { headers: { Authorization: `Bearer ${token}` } });
        if (!await admin(id)) return redirect(response, '/?login=denied', [clear]);
        return redirect(response, '/', [clear, cookie('session', createSession(id, key), SESSION_SECONDS)]);
      } catch (error) {
        report(error);
        return redirect(response, '/?login=failed', [clear]);
      }
    }
    if (path === '/auth/logout' && method === 'POST') {
      if (request.headers.origin !== origin) throw invalid('Solicitud de otro sitio.', 403);
      return redirect(response, '/', [cookie('session', '', 0)]);
    }
    if (path !== '/api/settings' || !['GET', 'PUT'].includes(method)) return json(response, 404, { error: 'Página no encontrada.' });
    if (method === 'PUT' && request.headers.origin !== origin) throw invalid('Solicitud de otro sitio.', 403);
    const id = sessionUser(jar[cookieName('session')], key);
    if (!id) throw invalid('Inicia sesión con Discord.', 401);
    const member = await admin(id);
    if (!member) throw invalid('Necesitas permisos de administrador en este servidor.', 403);

    if (method === 'PUT') {
      const submitted = await readJson(request);
      const membersDisabled = { welcome: { enabled: false, channelId: '', message: '' }, autoRoleId: '' };
      const input = validateSettings(memberEvents ? submitted : { ...submitted, ...membersDisabled }, guild);
      if (!memberEvents) {
        const current = settings.current();
        input.welcome = current.welcome;
        input.autoRoleId = current.autoRoleId;
      }
      await settings.save(input);
      onSaved();
    }
    const me = guild.members.me;
    const channels = guild.channels.cache.filter((channel) => visibleTextChannel(channel, me))
      .sort((a, b) => a.position - b.position)
      .map((channel) => ({ id: channel.id, name: channel.name, canWelcome: canWelcome(channel, me) }));
    const roles = guild.roles.cache.filter(canAssign).sort((a, b) => b.position - a.position)
      .map((role) => ({ id: role.id, name: role.name }));
    return json(response, 200, { settings: settings.current(), channels, roles, memberEvents,
      guild: { name: guild.name, connected: guild.available && guild.client.isReady() },
      user: { name: member.displayName } });
  }

  return createServer((request, response) => {
    route(request, response).catch((error) => {
      if (!error.status) report(error);
      json(response, error.status ?? 500, { error: error.status ? error.message : 'Nyappy no pudo completar la solicitud.' });
    });
  });
}

module.exports = { dashboard, createSession, sessionUser };
