const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { activityStore } = require('./store');

test('Firestore conserva sesiones y totales, evita duplicados y recupera una interrupción',
  { skip: !process.env.FIRESTORE_EMULATOR_HOST, timeout: 20_000 }, async (t) => {
    const app = initializeApp({ projectId: 'demo-nuestro-dia' });
    t.after(() => deleteApp(app));
    const db = getFirestore(app);
    const guildId = randomUUID();
    const store = activityStore(db, guildId);
    const replacement = activityStore(db, guildId);
    const root = db.collection('discordActivity').doc(guildId);
    const spotify = { type: 'spotify', participants: ['1'], name: 'Tema' };

    await store.acquire();
    await assert.rejects(replacement.acquire(), /otra instancia/);
    const start = Date.now();
    await store.sync({ 'spotify:1': spotify }, start);
    await store.sync({ 'spotify:1': spotify }, start + 1000);
    assert.deepEqual(await store.summary(start + 1000), {
      durations: { spotify: 1000 }, messages: {}, plays: 1,
    });

    const message = { id: 'message', userId: '1', channelId: 'texto', at: start };
    await store.recordMessage(message);
    await store.recordMessage(message);
    await store.sync({ 'spotify:1': { ...spotify, name: 'Siguiente tema' } }, start + 2000);
    await store.sync({ 'spotify:1': { ...spotify, name: 'Siguiente tema' } }, start + 3000);

    await root.collection('bot').doc('live').update({ leaseUntil: 0 });
    await replacement.acquire();
    await assert.rejects(store.sync({}, Date.now()), { cause: 'lease-lost' });
    assert.deepEqual(await replacement.summary(Date.now()), {
      durations: { spotify: 3000 }, messages: { '1': 1 }, plays: 2,
    });
    const saved = (await root.collection('sessions').orderBy('startedAt').get()).docs.map((doc) => doc.data());
    assert.deepEqual(saved.map(({ name, durationMs }) => [name, durationMs]), [['Tema', 2000], ['Siguiente tema', 1000]]);
    assert.deepEqual((await root.collection('messages').doc(message.id).get()).data(), {
      userId: '1', channelId: 'texto', at: start,
    });

    const jamStart = Math.max(Date.now(), start + 3000);
    const jam = { type: 'jam', participants: ['1', '2'] };
    const invite = { ...message, id: 'invite', at: jamStart };
    assert.equal(await replacement.sync({ jam }, jamStart, { jamInvite: invite }), true);
    await replacement.sync({}, jamStart + 12_000, { jamEndedAt: jamStart + 6000 });
    assert.equal(await replacement.sync({ jam }, jamStart + 13_000, { jamInvite: invite }), false);
    assert.deepEqual(await replacement.summary(jamStart + 14_000), {
      durations: { spotify: 3000, jam: 6000 }, messages: { '1': 2 }, plays: 2,
    });
    await replacement.sync({}, jamStart + 14_000, { release: true });
  });

test('Firestore guarda la configuración del panel y limita el XP a un premio por minuto',
  { skip: !process.env.FIRESTORE_EMULATOR_HOST, timeout: 20_000 }, async (t) => {
    const { settingsStore } = require('./settings');
    const { community } = require('./community');
    const app = initializeApp({ projectId: 'demo-nuestro-dia' }, 'community-test');
    t.after(() => deleteApp(app));
    const db = getFirestore(app);
    const guildId = randomUUID();
    const settings = settingsStore(db, guildId, 'primero');
    await settings.initialize();
    const communityFeatures = community(db, guildId, settings);
    const score = db.collection('discordActivity').doc(guildId).collection('levels').doc('persona');
    await communityFeatures.message('persona', 1000);
    assert.equal((await score.get()).exists, false);

    await settings.save({ ...settings.current(), levels: true, jamChannelId: 'nuevo' });
    const loaded = settingsStore(db, guildId, 'primero');
    await loaded.initialize();
    assert.equal(loaded.current().jamChannelId, 'nuevo');
    await communityFeatures.message('persona', 2000);
    await communityFeatures.message('persona', 61_999);
    await communityFeatures.message('persona', 62_000);
    assert.deepEqual((await score.get()).data(), { xp: 20, lastMessageAt: 62_000 });
  });
