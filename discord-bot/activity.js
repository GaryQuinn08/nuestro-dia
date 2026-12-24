const { ActivityType } = require('discord.js');
const { classifyGame, gameKey, displayedMode, combinedMode } = require('./game-catalog');

const JAM_JOIN_MS = 60_000;
const JAM_SWITCH_MS = 6000;
const spotifyHosts = new Set(['open.spotify.com', 'play.spotify.com', 'spotify.com', 'www.spotify.com', 'spotify.link', 'spoti.fi']);

function presenceActivities(presence) {
  const activities = presence?.activities ?? [];
  const spotify = activities.find((activity) =>
    activity.type === ActivityType.Listening && activity.name === 'Spotify');
  const netflix = activities.find((activity) => /^(?:netflix|watching netflix)$/i.test(activity.name?.trim()) &&
    [ActivityType.Watching, ActivityType.Playing].includes(activity.type));
  const game = activities.find((activity) => activity.type === ActivityType.Playing && activity !== netflix);
  return {
    track: spotify ? {
      name: spotify.details || null,
      artist: spotify.state || null,
      trackId: spotify.syncId || null,
      playbackStartedAt: spotify.timestamps?.start?.getTime() ?? null,
    } : null,
    game: game ? { name: game.name, applicationId: game.applicationId || null, mode: displayedMode(game, classifyGame(game.name)) } : null,
    media: netflix ? { service: 'Netflix', name: netflix.details?.trim().slice(0, 120) || 'Netflix' } : null,
  };
}

function collectActivity(people) {
  const [first, second] = people;
  const sessions = {};
  const participants = people.map((person) => person.id);
  const sharedChannel = first.voice?.channelId && first.voice.channelId === second.voice?.channelId
    ? first.voice.channelId : null;
  if (sharedChannel) {
    sessions.call = { type: 'call', channelId: sharedChannel, participants };
    if (people.some((person) => person.voice.selfVideo)) {
      sessions.video = { type: 'video', channelId: sharedChannel, participants };
    }
  }

  for (const { id, voice, track, game } of people) {
    if (track) sessions[`spotify:${id}`] = { type: 'spotify', participants: [id], ...track };
    if (game) sessions[`game:${id}`] = { type: 'game', participants: [id], ...game };
    if (voice?.channelId && voice.streaming) {
      sessions[`stream:${id}`] = {
        type: 'stream', participants: [id], channelId: voice.channelId,
      };
      if (game) {
        sessions[`streamedGame:${id}`] = {
          type: 'streamedGame', participants: [id], channelId: voice.channelId, ...game,
        };
      }
    }
  }

  // Matching Discord game activities are evidence of overlap, not a shared game lobby.
  if (first.game && second.game) {
    const firstKey = classifyGame(first.game.name).key;
    const secondKey = classifyGame(second.game.name).key;
    const sameGame = Boolean(firstKey && firstKey === secondKey);
    if (sameGame) {
      sessions.sharedGame = { type: 'sharedGame', participants, ...first.game, mode: combinedMode(first.game, second.game) };
    }
  }
  const sharedStreams = sharedChannel ? people.filter((person) => person.voice.streaming)
    .map(({ id, game, media }) => ({ id, game, media, channelId: sharedChannel })) : [];
  return { sessions, sharedStreams, sharedChannel, matchingTracks: sameTrack(first.track, second.track) };
}

function matchesStream(stream, selection) {
  return Boolean(selection && stream.id === selection.streamerId && stream.channelId === selection.channelId);
}

function mediaActivity(streams, selection, ignored, participants) {
  const manual = streams.find((stream) => matchesStream(stream, selection));
  const stream = manual ?? streams.find((candidate) => candidate.media && !matchesStream(candidate, ignored));
  if (!stream) return null;
  const { name, service } = manual ? selection : stream.media;
  return { type: 'viewedMedia', name, service, participants, channelId: stream.channelId, streamerId: stream.id };
}

function viewingActivity(streams, selection, participants) {
  if (!selection) return null;
  const stream = streams.find(({ id, channelId }) => id === selection.streamerId && channelId === selection.channelId);
  if (!stream) return null;
  const matching = gameKey(stream.game?.name) === gameKey(selection.name);
  if (!matching && selection.automaticTitle) return null;
  const info = classifyGame(selection.name);
  return {
    type: 'viewedGame', name: info.title, channelId: stream.channelId, streamerId: stream.id, participants,
    applicationId: matching ? stream.game.applicationId : null,
    mode: info.multiplayerOnly ? 'multiplayer' : selection.mode ?? (matching ? stream.game.mode : null) ?? 'unknown',
  };
}

function sameTrack(first, second) {
  if (!first || !second) return false;
  if (first.trackId && second.trackId) return first.trackId === second.trackId;
  return Boolean(first.name && second.name && first.artist && second.artist &&
    first.name.trim().toLowerCase() === second.name.trim().toLowerCase() &&
    first.artist.trim().toLowerCase() === second.artist.trim().toLowerCase());
}

function containsSpotifyLink(content) {
  for (const candidate of content.matchAll(/https?:\/\/[^\s<>")\]]+/gi)) {
    const url = URL.parse(candidate[0]);
    if (url && !url.username && !url.password &&
        spotifyHosts.has(url.hostname) && url.pathname.length > 1) return true;
  }
  return false;
}

function startJam(at, matchingTracks) {
  return { joined: matchingTracks, endsOn: matchingTracks ? null : at + JAM_JOIN_MS, endedAt: null };
}

function nextJam(jam, matchingTracks, at) {
  if (!jam) return null;
  if (jam.endsOn !== null && at >= jam.endsOn) {
    return { finished: true, endedAt: jam.endedAt ?? jam.endsOn };
  }
  if (matchingTracks) return { joined: true, endsOn: null, endedAt: null };
  if (jam.joined && jam.endsOn === null) {
    return { joined: true, endsOn: at + JAM_SWITCH_MS, endedAt: at };
  }
  return jam;
}

module.exports = { collectActivity, presenceActivities, viewingActivity, mediaActivity, matchesStream, containsSpotifyLink, startJam, nextJam };
