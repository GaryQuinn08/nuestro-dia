const { ChannelType, PermissionFlagsBits } = require('discord.js');

const activityTypes = {
  spotify: 'spotify', game: 'games', sharedGame: 'games', confirmedGame: 'games',
  stream: 'streams', streamedGame: 'streams', call: 'calls', video: 'calls',
};
const activityKeys = ['spotify', 'jam', 'games', 'streams', 'calls', 'messages'];
const forbiddenRolePermissions = [
  'Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageMessages',
  'ManageWebhooks', 'ModerateMembers', 'KickMembers', 'BanMembers', 'MentionEveryone',
].map((flag) => PermissionFlagsBits[flag]);

function defaults(jamChannelId) {
  return {
    activity: Object.fromEntries(activityKeys.map((key) => [key, true])),
    jamChannelId,
    welcome: { enabled: false, channelId: '', message: '¡Qué gusto verte, {usuario}! Bienvenido a {servidor}.' },
    autoRoleId: '',
    levels: false,
    fun: true,
    replies: [],
  };
}

function visibleTextChannel(channel, me) {
  return [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel?.type) &&
    Boolean(me && channel.permissionsFor(me)?.has(PermissionFlagsBits.ViewChannel));
}

function canWelcome(channel, me) {
  return visibleTextChannel(channel, me) && channel.permissionsFor(me).has(PermissionFlagsBits.SendMessages);
}

function canAssign(role) {
  return Boolean(role?.editable && !role.permissions.any(forbiddenRolePermissions));
}

function settingsError(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function validateSettings(input, guild) {
  if (!input || typeof input !== 'object' || typeof input.welcome?.enabled !== 'boolean' ||
      typeof input.levels !== 'boolean' || typeof input.fun !== 'boolean' ||
      activityKeys.some((key) => typeof input.activity?.[key] !== 'boolean')) {
    throw settingsError('Revisa los ajustes de los módulos.');
  }
  const { channels, roles, members } = guild;
  if (typeof input.jamChannelId !== 'string' ||
      ((input.activity.jam || input.jamChannelId) && !visibleTextChannel(channels.cache.get(input.jamChannelId), members.me))) {
    throw settingsError('Selecciona un canal de Jam que Nyappy pueda ver.');
  }
  const { enabled, channelId } = input.welcome;
  const message = typeof input.welcome.message === 'string' ? input.welcome.message.trim() : '';
  if (typeof channelId !== 'string' || message.length > 800 ||
      (enabled && (!message || !canWelcome(channels.cache.get(channelId), members.me)))) {
    throw settingsError('Elige un canal donde Nyappy pueda escribir y un saludo de hasta 800 caracteres.');
  }
  if (typeof input.autoRoleId !== 'string' || (input.autoRoleId && !canAssign(roles.cache.get(input.autoRoleId)))) {
    throw settingsError('Selecciona un rol que Nyappy pueda asignar.');
  }
  const used = new Set();
  if (!Array.isArray(input.replies) || input.replies.length > 12) throw settingsError('Puedes guardar hasta 12 respuestas.');
  const replies = input.replies.map((entry) => {
    const name = typeof entry?.name === 'string' ? entry.name.trim().toLowerCase() : '';
    const text = typeof entry?.text === 'string' ? entry.text.trim() : '';
    if (!/^[a-z0-9_-]{1,24}$/.test(name) || used.has(name) || !text || text.length > 500) {
      throw settingsError('Cada respuesta debe tener un nombre único y un texto de hasta 500 caracteres.');
    }
    used.add(name);
    return { name, text };
  });
  return {
    activity: Object.fromEntries(activityKeys.map((key) => [key, input.activity[key]])),
    jamChannelId: input.jamChannelId,
    welcome: { enabled, channelId, message },
    autoRoleId: input.autoRoleId,
    levels: input.levels,
    fun: input.fun,
    replies,
  };
}

function settingsStore(db, guildId, defaultChannel) {
  const doc = db.collection('discordActivity').doc(guildId).collection('bot').doc('settings');
  const base = defaults(defaultChannel);
  let current = base;
  let writes = Promise.resolve();
  function load(saved) {
    current = { ...base, ...saved, activity: { ...base.activity, ...saved?.activity },
      welcome: { ...base.welcome, ...saved?.welcome } };
  }
  return {
    current: () => current,
    async initialize() { load((await doc.get()).data()); },
    save(input) {
      const write = writes.then(async () => {
        await doc.set(input);
        load(input);
      });
      writes = write.catch(() => {});
      return write;
    },
  };
}

module.exports = { activityTypes, defaults, visibleTextChannel, canWelcome, canAssign, validateSettings, settingsStore };
