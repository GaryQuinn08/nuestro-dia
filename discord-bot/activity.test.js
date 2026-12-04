const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ActivityType } = require('discord.js');
const { collectActivity, containsSpotifyLink, mediaActivity, nextJam, presenceActivities, startJam } = require('./activity');

test('interpreta las presencias visibles y distingue coincidencia, cámara y transmisión', () => {
  const activity = presenceActivities({ activities: [
    { type: ActivityType.Listening, name: 'Otro servicio' },
    { type: ActivityType.Listening, name: 'Spotify', details: 'Tema', state: 'Artista', syncId: 'track',
      timestamps: { start: new Date(1000) } },
    { type: ActivityType.Playing, name: 'Partida', applicationId: 'game' },
  ] });
  assert.equal(activity.track.name, 'Tema');
  assert.equal(activity.track.playbackStartedAt, 1000);

  const first = { id: '1', ...activity, voice: { channelId: 'voz', streaming: true, selfVideo: false } };
  const second = { id: '2', ...activity, voice: { channelId: 'voz', streaming: false, selfVideo: true } };
  const { sessions, matchingTracks } = collectActivity([first, second]);

  assert.equal(matchingTracks, true);
  assert.deepEqual(sessions.call.participants, ['1', '2']);
  assert.equal(sessions.video.channelId, 'voz');
  assert.equal(sessions.sharedGame.name, 'Partida');
  assert.equal(sessions['streamedGame:1'].name, 'Partida');
  assert.equal(sessions['stream:2'], undefined);
  assert.equal(sessions.jam, undefined);

  second.voice = { ...second.voice, channelId: 'otro' };
  second.track = null;
  second.game = { ...second.game, name: 'Otro juego', applicationId: 'different' };
  const after = collectActivity([first, second]);
  assert.equal(after.matchingTracks, false);
  assert.equal(after.sessions.call, undefined);
  assert.equal(after.sessions.video, undefined);
  assert.equal(after.sessions.sharedGame, undefined);
  assert.equal(after.sessions['stream:1'].channelId, 'voz');
});

test('identifica enlaces de Spotify en mensajes de Discord', () => {
  assert.equal(containsSpotifyLink('Únete a la Jam <https://spotify.link/ABC123>'), true);
  assert.equal(containsSpotifyLink('[canción](https://open.spotify.com/track/ABC?si=123)'), true);
  assert.equal(containsSpotifyLink('https://spotify.link.ejemplo.com/jam'), false);
  assert.equal(containsSpotifyLink('https://open.spotify.com@ejemplo.com/track/ABC'), false);
  assert.equal(containsSpotifyLink('Spotify sin enlace'), false);
});

test('separa Netflix de los juegos y cuenta videos solo mientras comparten una transmisión', () => {
  const first = { id: '1', voice: { channelId: 'voz', streaming: true }, ...presenceActivities({
    activities: [{ type: ActivityType.Playing, name: 'Netflix', details: 'Una serie' }],
  }) };
  const second = { id: '2', voice: { channelId: 'voz' } };
  const people = ['1', '2'];
  const { sessions, sharedStreams } = collectActivity([first, second]);
  assert.equal(sessions['game:1'], undefined);
  assert.deepEqual(mediaActivity(sharedStreams, null, null, people), {
    type: 'viewedMedia', name: 'Una serie', service: 'Netflix', channelId: 'voz', streamerId: '1', participants: people,
  });
  const stream = { streamerId: '1', channelId: 'voz' };
  assert.equal(mediaActivity(sharedStreams, null, stream, people), null);
  const manual = { ...stream, name: 'Otro video', service: null };
  first.media = null;
  assert.equal(mediaActivity(collectActivity([first, second]).sharedStreams, manual, null, people).name, 'Otro video');
  first.voice.streaming = false;
  assert.equal(mediaActivity(collectActivity([first, second]).sharedStreams, manual, null, people), null);
  first.voice.streaming = true;
  second.voice.channelId = 'otra';
  assert.equal(mediaActivity(collectActivity([first, second]).sharedStreams, manual, null, people), null);
});

test('compara por ID de Spotify y usa título y artista cuando falta el ID', () => {
  const track = { name: 'Tema', artist: 'Artista', trackId: 'spotify1' };
  const first = { id: '1', track };
  const second = { id: '2', track: { ...track, name: 'Otro título' } };
  assert.equal(collectActivity([first, second]).matchingTracks, true);
  second.track = { ...track, trackId: 'spotify2' };
  assert.equal(collectActivity([first, second]).matchingTracks, false);
  second.track = { name: 'tema ', artist: 'ARTISTA' };
  assert.equal(collectActivity([first, second]).matchingTracks, true);
});

test('la Jam empieza con el enlace y conserva su reloj mientras las canciones coinciden', () => {
  assert.equal(nextJam(null, true, 1000), null);
  const waiting = startJam(1000, false);
  assert.equal(nextJam(waiting, false, 60_999), waiting);
  assert.deepEqual(nextJam(waiting, false, 61_000), { finished: true, endedAt: 61_000 });

  const matched = nextJam(waiting, true, 30_000);
  assert.equal(matched.joined, true);
  const switching = nextJam(matched, false, 40_000);
  assert.deepEqual(nextJam(switching, true, 45_999), matched);
  assert.deepEqual(nextJam(switching, false, 46_000), { finished: true, endedAt: 40_000 });
});
