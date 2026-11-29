const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { logger } = require('firebase-functions');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { buildActivityNotice } = require('./messages');

initializeApp();

exports.activityPush = onDocumentCreated({
  document: 'activity/{id}',
  region: process.env.FN_REGION || 'us-central1',
  maxInstances: 3,
}, async (event) => {
  const item = event.data?.data();
  const message = buildActivityNotice(item, event.params.id);
  if (!message) return;

  const db = getFirestore();
  const config = await db.doc('settings/webPush').get();
  if (config.data()?.enabled !== true) return;
  const devices = await db.collection('settings').where('webPush', '==', true).get();
  const targets = [...new Map(devices.docs.flatMap((doc) => {
    const device = doc.data();
    return device.kind === 'device' && device.uid && device.uid !== item.actorUid && typeof device.token === 'string'
      ? [[device.token, doc]] : [];
  })).entries()];

  for (let offset = 0; offset < targets.length; offset += 500) {
    const chunk = targets.slice(offset, offset + 500);
    const response = await getMessaging().sendEachForMulticast({
      tokens: chunk.map(([token]) => token),
      data: message,
      webpush: { headers: { Urgency: 'high', TTL: '3600' } },
    });
    const cleanups = response.responses.flatMap((result, i) => {
      if (result.success) return [];
      const code = result.error?.code;
      const [token, doc] = chunk[i];
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
        return [db.runTransaction(async (transaction) => {
          const current = await transaction.get(doc.ref);
          if (current.data()?.token === token && current.updateTime?.isEqual(doc.updateTime)) transaction.delete(doc.ref);
        })];
      }
      logger.warn('No se pudo entregar el aviso', { activityId: event.params.id, code });
      return [];
    });
    await Promise.all(cleanups);
  }
});
