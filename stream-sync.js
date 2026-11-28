const providerId = /^[A-Z0-9]{4,32}$/;
const positive = value => Number.isInteger(value) && value > 0 && value <= 10000;

const normalTitle = title => String(title || '').toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function readCrunchyrollBatch(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 300).filter(row => row && typeof row.seriesId === 'string' && providerId.test(row.seriesId) &&
    typeof row.episodeId === 'string' && providerId.test(row.episodeId) &&
    typeof row.title === 'string' && row.title.length > 0 && row.title.length <= 250 &&
    (row.season === null || positive(row.season)) && positive(row.episode) &&
    (row.date === null || (typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date))));
}

export function matchCrunchyroll(watch, rows) {
  const shows = watch.filter(w => w.kind === 'anime' || w.kind === 'serie' || !w.kind);
  const groups = new Map();
  for (const row of rows) {
    const bound = shows.filter(w => w.crunchyroll?.seriesId === row.seriesId);
    const matches = bound.length ? bound : shows.filter(w =>
      !w.crunchyroll?.seriesId && normalTitle(w.title) === normalTitle(row.title));
    if (matches.length !== 1) continue;
    const show = matches[0];
    if (!groups.has(show.id)) groups.set(show.id, []);
    groups.get(show.id).push(row);
  }
  return [...groups].filter(([, entries]) => new Set(entries.map(row => row.seriesId)).size === 1);
}

export function crunchyrollPatch(show, rows) {
  const seriesId = rows[0]?.seriesId;
  if (!seriesId || (show.crunchyroll?.seriesId && show.crunchyroll.seriesId !== seriesId)) return null;
  const previous = show.crunchyroll?.watched || {};
  const watched = { ...previous };
  let changed = false;
  for (const { episodeId, episode, season, date } of rows) {
    if (Object.hasOwn(watched, episodeId)) continue;
    watched[episodeId] = { episode, season, date };
    changed = true;
  }
  if (!changed) return null;

  const season = positive(show.season) ? show.season : 1;
  const episodes = new Set(Object.values(watched)
    .filter(entry => entry && (entry.season ?? 1) === season && positive(entry.episode))
    .map(entry => entry.episode));
  let episode = Number.isInteger(show.ep) && show.ep >= 0 ? show.ep : 0;
  while (episodes.has(episode + 1)) episode++;
  const patch = { crunchyroll: { seriesId, watched } };
  if (show.status !== 'terminado' && episode > (show.ep || 0)) patch.ep = episode;
  if (!show.status || show.status === 'por-ver') patch.status = 'viendo';
  return patch;
}
