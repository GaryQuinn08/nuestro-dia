const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { FieldValue } = require('firebase-admin/firestore');
const { catalog } = require('./game-catalog');

const LEASE_MS = 120_000;

function isCatalogSession(session) {
  return session.data.type === 'viewedGame' ||
    (session.data.type === 'sharedGame' && session.data.catalogTracked !== false);
}

function activityStore(db, guildId) {
  const root = db.collection('discordActivity').doc(guildId);
  const live = root.collection('bot').doc('live');
  const totals = root.collection('stats').doc('totals');
  const owner = randomUUID();
  const games = catalog(db);

  function saveClosed(transaction, entries, at, jamEndedAt = null) {
    const counts = {};
    let plays = 0;
    for (const { id, data, startedAt } of entries) {
      const end = data.type === 'jam' && jamEndedAt !== null ? Math.min(at, jamEndedAt) : at;
      const endedAt = Math.max(end, startedAt);
      const durationMs = endedAt - startedAt;
      transaction.set(root.collection('sessions').doc(id), { ...data, startedAt, endedAt, durationMs });
      if (data.type === 'spotify') plays++;
      counts[data.type] = (counts[data.type] ?? 0) + durationMs;
    }
    if (entries.length) {
      const durations = Object.fromEntries(Object.entries(counts)
        .map(([type, duration]) => [type, FieldValue.increment(duration)]));
      transaction.set(totals, { durations, ...(plays ? { plays: FieldValue.increment(plays) } : {}) }, { merge: true });
    }
  }

  async function acquire() {
    await db.runTransaction(async (transaction) => {
      const prior = (await transaction.get(live)).data();
      const now = Date.now();
      if (prior?.owner && prior.leaseUntil > now) {
        throw new Error('Ya hay otra instancia del bot para este servidor. Intenta de nuevo en dos minutos.');
      }
      if (prior) {
        const closed = Object.values(prior.open);
        const entries = closed.filter(isCatalogSession);
        if (entries.length) {
          const rows = await games.entries(transaction);
          for (const session of entries) games.track(transaction, rows, session.data, session.startedAt, prior.lastSeenAt);
        }
        saveClosed(transaction, closed, prior.lastSeenAt);
      }
      transaction.set(live, { owner, open: {}, lastSeenAt: now, leaseUntil: now + LEASE_MS });
    });
  }

  async function sync(desired, at, { release = false, jamEndedAt = null, jamInvite, countMessage = true } = {}) {
    return db.runTransaction(async (transaction) => {
      const receipt = jamInvite && root.collection('jamInvites').doc(jamInvite.id);
      const messageReceipt = jamInvite && countMessage && root.collection('messages').doc(jamInvite.id);
      if (receipt && (await transaction.get(receipt)).exists) return false;
      const counted = messageReceipt && (await transaction.get(messageReceipt)).exists;
      const current = (await transaction.get(live)).data();
      if (current?.owner !== owner) {
        throw new Error('Este proceso perdió el control del registro.', { cause: 'lease-lost' });
      }

      const observedAt = Math.max(at, current.lastSeenAt);
      const closed = Object.entries(current.open)
        .filter(([key, session]) => !isDeepStrictEqual(session.data, desired[key]))
        .map(([, session]) => session);
      const open = Object.fromEntries(Object.entries(desired).map(([key, data]) => {
        const session = current.open[key];
        return [key, isDeepStrictEqual(session?.data, data)
          ? session : { id: randomUUID(), data, startedAt: observedAt }];
      }));
      const catalogClosed = closed.filter(isCatalogSession);
      const catalogOpened = Object.entries(open).filter(([key, session]) =>
        session.id !== current.open[key]?.id && isCatalogSession(session)).map(([, session]) => session);
      if (catalogClosed.length || catalogOpened.length) {
        const rows = await games.entries(transaction);
        for (const session of catalogClosed) games.track(transaction, rows, session.data, session.startedAt, observedAt);
        for (const session of catalogOpened) games.track(transaction, rows, session.data, observedAt, observedAt);
      }
      saveClosed(transaction, closed, observedAt, jamEndedAt);
      if (receipt) transaction.create(receipt, { at: jamInvite.at });
      if (messageReceipt && !counted) writeMessage(transaction, messageReceipt, jamInvite);

      transaction.set(live, {
        owner: release ? null : owner,
        open,
        lastSeenAt: observedAt,
        leaseUntil: release ? 0 : Date.now() + LEASE_MS,
      });
      return true;
    });
  }

  function writeMessage(transaction, receipt, { userId, channelId, at }) {
    transaction.create(receipt, { userId, channelId, at });
    transaction.set(totals, { messages: { [userId]: FieldValue.increment(1) } }, { merge: true });
  }

  async function recordMessage(message) {
    const receipt = root.collection('messages').doc(message.id);
    await db.runTransaction(async (transaction) => {
      if (!(await transaction.get(receipt)).exists) writeMessage(transaction, receipt, message);
    });
  }

  async function summary(at) {
    const [counts, activity] = await db.runTransaction((transaction) => transaction.getAll(totals, live), { readOnly: true });
    const { durations = {}, messages = {}, plays = 0 } = counts.data() ?? {};
    const state = activity.data();
    const through = state?.owner === owner ? at : state?.lastSeenAt;
    let totalPlays = plays;
    for (const { data, startedAt } of Object.values(state?.open ?? {})) {
      if (data.type === 'spotify') totalPlays++;
      durations[data.type] = (durations[data.type] ?? 0) + Math.max(0, through - startedAt);
    }
    return { durations, messages, plays: totalPlays };
  }

  return { acquire, sync, recordMessage, summary };
}

module.exports = { activityStore };
