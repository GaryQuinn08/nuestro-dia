const { randomUUID } = require('node:crypto');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { classifyGame, gameKey } = require('./game-catalog');

const prefix = 'nyappy:view:';
const lifetime = 5 * 60_000;

function suggestion(streams, channelId) {
  if (!channelId || streams.length !== 1) return null;
  const [{ id, channelId: voiceId, game }] = streams;
  if (!game || !gameKey(game.name)) return null;
  const { key, title } = classifyGame(game.name);
  return {
    key: JSON.stringify([channelId, id, voiceId, key]),
    title, channelId,
    selection: { streamerId: id, channelId: voiceId, name: game.name, automaticTitle: true, mode: null },
  };
}

function viewingPrompts({ send, report }) {
  let offered;
  let pending;

  async function close(content) {
    const current = pending;
    pending = undefined;
    if (current) {
      await current.message.edit({ content, components: [], allowedMentions: { parse: [] } }).catch(report);
    }
  }

  async function update(streams, channelId, viewing, at = Date.now()) {
    const candidate = suggestion(streams, channelId);
    if (pending && (candidate?.key !== pending.key || pending.expiresAt <= at || viewing)) {
      await close('La sugerencia para registrar la transmisión ya está cerrada.');
    }
    if (!candidate) {
      offered = undefined;
      return;
    }
    if (offered === candidate.key) return;
    offered = candidate.key;
    if (viewing) return;

    const id = randomUUID();
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(prefix + 'yes:' + id).setLabel('Sí').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(prefix + 'no:' + id).setLabel('No').setStyle(ButtonStyle.Secondary),
    );
    try {
      const message = await send(channelId, {
        content: `Discord muestra «${candidate.title}» mientras uno de ustedes está transmitiendo. ¿Lo están viendo juntos?`,
        components: [row], allowedMentions: { parse: [] },
      });
      if (message) pending = { ...candidate, id, message, expiresAt: at + lifetime };
    } catch (error) {
      report(error);
    }
  }

  async function respond(customId, streams, channelId, viewing, start, at = Date.now()) {
    const [answer, id] = customId.slice(prefix.length).split(':');
    const current = pending;
    if (!current || current.id !== id || !['yes', 'no'].includes(answer)) {
      return 'Esta sugerencia ya está cerrada.';
    }
    const candidate = suggestion(streams, channelId);
    if (candidate?.key !== current.key || current.expiresAt <= at || viewing) {
      await close('La sugerencia para registrar la transmisión ya está cerrada.');
      return 'La transmisión cambió o la sugerencia expiró.';
    }
    if (answer === 'no') {
      await close('Se descartó esta sugerencia de transmisión.');
      return 'De acuerdo. No registraré esta transmisión.';
    }

    await start(current.selection);
    await close(`Empecé a registrar «${current.title}» como visto juntos por Discord.`);
    return `Empecé a registrar «${current.title}» como visto juntos por Discord.`;
  }

  return { update, respond, close };
}

function isViewingButton(id) {
  return typeof id === 'string' && id.startsWith(prefix);
}

module.exports = { viewingPrompts, isViewingButton };
