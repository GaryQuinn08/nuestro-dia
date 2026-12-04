const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { ActivityType } = require('discord.js');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { activityStore } = require('./store');
const { catalog, classifyGame, byYear } = require('./game-catalog');
const { collectActivity, presenceActivities } = require('./activity');
const { buildActivityNotice } = require('../functions/messages');

function game(name, details, applicationId = 'game') {
  return presenceActivities({ activities: [{ name, details, applicationId, type: ActivityType.Playing }] }).game;
}

test('distingue títulos y modos sin inferir que una campaña terminó', () => {
  assert.deepEqual(classifyGame('Overwatch 2'), { key: 'overwatch', title: 'Overwatch', multiplayerOnly: true });
  assert.equal(game('Fortnite').mode, 'multiplayer');
  assert.equal(game('Gears of War: E-Day', 'Campaign · Act III').mode, 'campaign');
  assert.equal(game('Gears of War: E-Day', 'Horde').mode, 'multiplayer');
  assert.equal(game('Gears of War: E-Day', 'Act III').mode, 'unknown');
  assert.equal(game('Gears of War: E-Day', 'Story mode or multiplayer').mode, 'unknown');

  const players = [{ id: 'a', game: game('Overwatch 2') }, { id: 'b', game: game('Overwatch', null, 'other') }];
  assert.equal(collectActivity(players).sessions.sharedGame.mode, 'multiplayer');
  players[1].game = game('Otro juego');
  assert.equal(collectActivity(players).sessions.sharedGame, undefined);
});

test('atribuye al año correcto las horas que cruzan la medianoche de Ciudad de México', () => {
  const midnight = Date.parse('2027-01-01T06:00:00Z');
  assert.deepEqual(byYear(midnight - 30_000, midnight + 90_000), { 2026: 30_000, 2027: 90_000 });
  assert.deepEqual(byYear(midnight, midnight), {});
});

test('actualiza el catálogo sin duplicar partidas, conserva notas y genera un único aviso',
  { skip: !process.env.FIRESTORE_EMULATOR_HOST, timeout: 30_000 }, async (t) => {
    const app = initializeApp({ projectId: 'demo-nyappy-catalog' }, 'catalog-test');
    t.after(() => deleteApp(app));
    const db = getFirestore(app);
    const store = activityStore(db, randomUUID());
    const games = catalog(db);
    const base = Date.now();
    const year = new Intl.DateTimeFormat('en', { timeZone: 'America/Mexico_City', year: 'numeric' }).format(base);
    const campaign = { name: 'Gears of War: E-Day', applicationId: 'gears' };
    const sharedGame = { ...campaign, type: 'sharedGame', participants: ['a', 'b'], mode: 'campaign' };
    const existing = db.collection('watch').doc(randomUUID());
    await existing.set({ kind: 'juego', title: 'Gears of War E-Day', status: 'por-ver', scoreA: 88, cover: 'cover' });
    const unrelated = db.collection('watch').doc(randomUUID());
    await unrelated.set({ kind: 'serie', title: campaign.name, status: 'por-ver' });

    await store.acquire();
    const start = Math.max(base, Date.now());
    await store.sync({ sharedGame }, start);
    assert.equal((await existing.get()).data().status, 'viendo');
    await store.sync({ sharedGame: { ...sharedGame, mode: 'multiplayer' } }, start + 2000);
    await store.sync({ sharedGame: { ...sharedGame, mode: 'multiplayer' } }, start + 3000);
    await store.sync({}, start + 5000);
    const finished = await games.finish(campaign, start + 5300);
    assert.equal(finished.id, existing.id);
    assert.deepEqual(await games.finish(campaign, start + 6000), { alreadyDone: true });
    assert.deepEqual(await games.finish({ name: 'Fortnite' }, start + 6000), { multiplayerOnly: true });
    const notices = (await db.collection('activity').where('watchId', '==', existing.id).get()).docs;
    assert.equal(notices.length, 1);
    assert.equal(buildActivityNotice(notices[0].data(), notices[0].id).game, existing.id);
    const record = (await existing.get()).data();
    assert.equal(record.status, 'terminado');
    assert.equal(record.scoreA, 88);
    assert.equal(record.cover, 'cover');
    assert.deepEqual(record.discordPlaytime[year], { campaign: 2000, multiplayer: 3000 });
    assert.equal((await unrelated.get()).data().status, 'por-ver');

    await store.sync({ sharedGame: { ...sharedGame, name: 'Marvel Rivals', applicationId: 'rivals', mode: 'unknown' } }, start + 6000);
    await store.sync({}, start + 8000, { release: true });
    const rivals = (await db.collection('watch').where('discordGameKey', '==', 'marvel rivals').get()).docs;
    assert.equal(rivals.length, 1);
    assert.equal(rivals[0].data().status, 'viendo');
    assert.deepEqual(rivals[0].data().discordPlaytime[year], { multiplayer: 2000 });
  });
