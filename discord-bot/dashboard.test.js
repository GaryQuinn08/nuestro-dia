const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { ChannelType, Collection, PermissionsBitField } = require('discord.js');
const { createSession, dashboard, sessionUser } = require('./dashboard');
const { defaults } = require('./settings');

test('la sesión rechaza firmas manipuladas y sesiones vencidas', () => {
  const id = '123456789012345678';
  const key = 'test-session-key-with-enough-characters';
  const now = 1_800_000_000_000;
  const session = createSession(id, key, now);
  assert.equal(sessionUser(session, key, now), id);
  assert.equal(sessionUser(session + 'a', key, now), null);
  assert.equal(sessionUser(session, key, now + 8 * 60 * 60 * 1000), null);
});

test('el panel autoriza a un administrador de Discord y guarda ajustes validados', async (t) => {
  const id = '123456789012345678';
  const text = {
    id: '100000000000000001', name: 'jams', type: ChannelType.GuildText, position: 0,
    permissionsFor: () => new PermissionsBitField(['ViewChannel', 'SendMessages']),
  };
  const role = { id: '100000000000000003', name: 'Admin', editable: true,
    permissions: new PermissionsBitField(['Administrator']) };
  let admin = true;
  let saved;
  let updated = 0;
  const guild = {
    name: 'Nuestro Día', client: { user: { id }, isReady: () => true }, available: true,
    channels: { cache: new Collection([[text.id, text]]) },
    roles: { cache: new Collection([[role.id, role]]) },
    members: { me: {}, fetch: async () => ({ displayName: 'Admin',
      permissions: new PermissionsBitField(admin ? ['Administrator'] : []) }) },
  };
  const settings = { current: () => saved ?? defaults(text.id), save: async (input) => { saved = input; } };
  const env = {
    DASHBOARD_ORIGIN: 'http://localhost', DISCORD_CLIENT_SECRET: 'fake',
    DASHBOARD_SESSION_SECRET: 'test-session-key-with-enough-characters',
  };
  const server = dashboard({
    guild, settings, onSaved: () => { updated++; }, memberEvents: true,
    report: (error) => { throw error; },
    fetchDiscord: async (path) => path === '/users/@me' ? { id } : { access_token: 'fake' },
  }, env);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const api = `${url}/api/settings`;
  assert.equal(await fetch(api).then((response) => response.status), 401);

  const auth = await fetch(`${url}/auth/discord`, { redirect: 'manual' });
  const state = new URL(auth.headers.get('location')).searchParams.get('state');
  const stateCookie = auth.headers.getSetCookie()[0].split(';')[0];
  const callback = `${url}/auth/discord/callback?code=fake`;
  const badState = await fetch(`${callback}&state=no`, { redirect: 'manual', headers: { cookie: stateCookie } });
  assert.equal(badState.headers.get('location'), '/?login=expired');
  const login = await fetch(`${callback}&state=${state}`, { redirect: 'manual', headers: { cookie: stateCookie } });
  const cookie = login.headers.getSetCookie()[1].split(';')[0];
  const result = await fetch(api, { headers: { cookie } });
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.deepEqual(data.roles, []);

  const update = (input, origin) => fetch(api, {
    method: 'PUT', headers: { cookie, origin, 'content-type': 'application/json' }, body: JSON.stringify(input),
  });
  assert.equal((await update(data.settings, 'https://otro.example')).status, 403);
  assert.equal((await update({ ...data.settings, autoRoleId: role.id }, env.DASHBOARD_ORIGIN)).status, 400);
  const valid = { ...data.settings, levels: true, replies: [{ name: 'reglas', text: 'Hola' }] };
  assert.equal((await update(valid, env.DASHBOARD_ORIGIN)).status, 200);
  assert.deepEqual(saved, valid);
  assert.equal(updated, 1);

  admin = false;
  assert.equal((await fetch(api, { headers: { cookie } })).status, 403);
  assert.equal((await fetch(url)).status, 200);
});
