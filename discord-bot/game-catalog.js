const { createHash } = require('node:crypto');
const { FieldValue } = require('firebase-admin/firestore');

const multiplayer = new Map([
  ['fortnite', 'Fortnite'], ['overwatch', 'Overwatch'], ['overwatch 2', 'Overwatch'],
  ['marvel rivals', 'Marvel Rivals'], ['valorant', 'VALORANT'], ['apex legends', 'Apex Legends'],
  ['rocket league', 'Rocket League'], ['league of legends', 'League of Legends'],
  ['counter strike 2', 'Counter-Strike 2'], ['dead by daylight', 'Dead by Daylight'],
]);
const campaignTitles = new Map([['gears of war e day', 'Gears of War: E-Day']]);
const yearFormat = new Intl.DateTimeFormat('en', { timeZone: 'America/Mexico_City', year: 'numeric' });

function gameKey(name) {
  const key = String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const alias = multiplayer.get(key);
  return alias ? alias.toLowerCase().replace(/-/g, ' ') : key;
}

function classifyGame(name) {
  const key = gameKey(name);
  const title = multiplayer.get(key);
  return { key, title: title ?? campaignTitles.get(key) ?? name, multiplayerOnly: Boolean(title) };
}

function displayedMode(activity, game) {
  if (game.multiplayerOnly) return 'multiplayer';
  const label = [activity.details, activity.state].filter((value) => typeof value === 'string').join(' ');
  const campaign = /\b(?:campaign|campaña|story mode|modo historia)\b/i.test(label);
  const multi = /\b(?:multiplayer|multijugador|pvp|versus|ranked|competitive|competitivo|horde|horda)\b/i.test(label);
  return campaign === multi ? 'unknown' : campaign ? 'campaign' : 'multiplayer';
}

function combinedMode(first, second) {
  return first.mode === second.mode ? first.mode ?? 'unknown' : 'unknown';
}

function byYear(start, end) {
  const durations = {};
  while (start < end) {
    const year = yearFormat.format(start);
    let boundary = end;
    if (yearFormat.format(end - 1) !== year) {
      let low = start;
      let high = end;
      while (high - low > 1) {
        const middle = low + Math.floor((high - low) / 2);
        if (yearFormat.format(middle) === year) low = middle;
        else high = middle;
      }
      boundary = high;
    }
    durations[year] = boundary - start;
    start = boundary;
  }
  return durations;
}

function catalog(db) {
  const watch = db.collection('watch');

  async function entries(transaction) {
    const snapshot = await transaction.get(watch.where('kind', '==', 'juego'));
    return snapshot.docs.slice().sort((first, second) => {
      return (first.data().createdAt ?? 0) - (second.data().createdAt ?? 0) || first.id.localeCompare(second.id);
    });
  }

  function entry(rows, game) {
    const info = classifyGame(game.name);
    const linked = rows.find((row) => row.data().discordGameKey === info.key);
    const byName = rows.find((row) => gameKey(row.data().title) === info.key);
    const byApp = game.applicationId && rows.find((row) => row.data().discordApplicationId === game.applicationId &&
      (!row.data().discordGameKey || row.data().discordGameKey === info.key));
    const found = linked ?? byName ?? byApp;
    const keyHash = createHash('sha256').update(info.key).digest('hex').slice(0, 32);
    return { ref: found?.ref ?? watch.doc('nyappy-' + keyHash), existing: found?.data(), info };
  }

  function track(transaction, rows, game, start, end) {
    const { ref, existing, info } = entry(rows, game);
    const mode = info.multiplayerOnly ? 'multiplayer' : game.mode ?? 'unknown';
    const patch = {};
    if (!existing) Object.assign(patch, { title: info.title, kind: 'juego', createdAt: start, cover: '', platform: '' });
    if (!existing?.status || existing.status === 'por-ver' ||
        (info.multiplayerOnly && existing.status !== 'viendo')) patch.status = 'viendo';
    if (existing?.discordGameKey !== info.key) patch.discordGameKey = info.key;
    if (game.applicationId && existing?.discordApplicationId !== game.applicationId) {
      patch.discordApplicationId = game.applicationId;
    }
    const increments = Object.fromEntries(Object.entries(byYear(start, end)).map(([year, ms]) => [
      year, { [mode]: FieldValue.increment(ms) },
    ]));
    if (Object.keys(increments).length) {
      const field = game.type === 'viewedGame' ? 'discordWatchtime' : 'discordPlaytime';
      patch[field] = increments;
    }
    if (Object.keys(patch).length) transaction.set(ref, patch, { merge: true });
  }

  async function finish(game, at = Date.now(), allowCreate = false) {
    return db.runTransaction(async (transaction) => {
      const rows = await entries(transaction);
      const { ref, existing, info } = entry(rows, game);
      if (info.multiplayerOnly) return { multiplayerOnly: true };
      if (!existing && !allowCreate) return { notFound: true };
      if (existing?.status === 'terminado') return { alreadyDone: true };
      transaction.set(ref, {
        ...(existing ? {} : { kind: 'juego', title: info.title, createdAt: at, cover: '', platform: '' }),
        status: 'terminado', finishedAt: at, discordGameKey: info.key,
        ...(game.applicationId ? { discordApplicationId: game.applicationId } : {}),
      }, { merge: true });
      transaction.create(db.collection('activity').doc(), {
        actorUid: 'nyappy', actorName: 'Nyappy', section: 'watch', action: 'rate',
        at: FieldValue.serverTimestamp(), watchId: ref.id, title: existing?.title ?? info.title,
      });
      return { id: ref.id, title: existing?.title ?? info.title };
    });
  }

  return { entries, track, finish };
}

module.exports = { catalog, gameKey, classifyGame, displayedMode, combinedMode, byYear };
