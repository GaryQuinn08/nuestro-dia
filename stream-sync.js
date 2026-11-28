const providerId = /^[A-Z0-9]{4,32}$/;
const positive = value => Number.isInteger(value) && value > 0 && value <= 10000;

const normalTitle = title => String(title || '').toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const validDate = value => value === null || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value));
const validEpisode = row => row && typeof row.title === 'string' && row.title.length > 0 && row.title.length <= 250 &&
  (row.season === null || positive(row.season)) && positive(row.episode) && validDate(row.date);

export function readCrunchyrollBatch(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 300).filter(row => validEpisode(row) &&
    typeof row.seriesId === 'string' && providerId.test(row.seriesId) &&
    typeof row.episodeId === 'string' && providerId.test(row.episodeId));
}

export function parseCrunchyrollHistory(text) {
  const lines = text.slice(0, 80000).split(/[\r\n\t]+/).map(line => line.trim()).filter(Boolean);
  const episodes = [];
  for (let i = 0; i < lines.length - 3 && episodes.length < 300; i++) {
    if (!/^(visto|watched)$/i.test(lines[i])) continue;
    const number = lines[i + 2].match(/^(?:S(\d+)\s+)?E(\d+)(?:\s|$)/i);
    const day = lines[i + 3].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!number || !day) continue;
    const [, first, second, year] = day;
    const [dateDay, month] = /^watched$/i.test(lines[i]) ? [second, first] : [first, second];
    const date = [year, month.padStart(2, '0'), dateDay.padStart(2, '0')].join('-');
    if (new Date(date + 'T00:00:00Z').toJSON()?.slice(0, 10) !== date) continue;
    const row = {
      seriesId: null, episodeId: null, title: lines[i + 1],
      season: number[1] ? Number(number[1]) : null, episode: Number(number[2]), date
    };
    if (validEpisode(row)) episodes.push(row);
  }
  return episodes;
}

export function matchCrunchyroll(watch, rows) {
  const shows = watch.filter(w => w.kind === 'anime' || w.kind === 'serie' || !w.kind);
  const groups = new Map();
  for (const row of rows) {
    const bound = row.seriesId ? shows.filter(w => w.crunchyroll?.seriesId === row.seriesId) : [];
    const matches = bound.length ? bound : shows.filter(w =>
      (!row.seriesId || !w.crunchyroll?.seriesId) && normalTitle(w.title) === normalTitle(row.title));
    if (matches.length !== 1) continue;
    const show = matches[0];
    if (!groups.has(show.id)) groups.set(show.id, []);
    groups.get(show.id).push(row);
  }
  return [...groups].filter(([, entries]) => new Set(entries.map(row => row.seriesId).filter(Boolean)).size <= 1);
}

const episodeNumber = row => (row.season ?? 1) + ':' + row.episode;

export function crunchyrollPatch(show, rows) {
  if (!rows.length) return null;
  const oldSeriesId = show.crunchyroll?.seriesId || null;
  const seriesId = rows.find(row => row.seriesId)?.seriesId || oldSeriesId;
  if (oldSeriesId && oldSeriesId !== seriesId) return null;
  const watched = { ...show.crunchyroll?.watched };
  const numbers = new Set(Object.values(watched).filter(Boolean).map(episodeNumber));
  let added = false;
  for (const { episodeId, episode, season, date } of rows) {
    const number = episodeNumber({ episode, season });
    if ((episodeId && Object.hasOwn(watched, episodeId)) || numbers.has(number)) continue;
    watched[episodeId || ('import:' + number)] = { episode, season, date };
    numbers.add(number);
    added = true;
  }
  if (!added && seriesId === oldSeriesId) return null;

  const season = positive(show.season) ? show.season : 1;
  let episode = Number.isInteger(show.ep) && show.ep >= 0 ? show.ep : 0;
  while (numbers.has(season + ':' + (episode + 1))) episode++;
  const patch = { crunchyroll: { seriesId, watched } };
  if (added && show.status !== 'terminado' && episode > (show.ep || 0)) patch.ep = episode;
  if (added && (!show.status || show.status === 'por-ver')) patch.status = 'viendo';
  return patch;
}
