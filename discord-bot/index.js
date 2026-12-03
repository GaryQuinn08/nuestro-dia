const { isDeepStrictEqual } = require('node:util');
const {
  Client, Events, GatewayIntentBits,
  MessageFlags, SlashCommandBuilder,
} = require('discord.js');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { collectActivity, presenceActivities, containsSpotifyLink, startJam, nextJam } = require('./activity');
const { activityStore } = require('./store');
const { activityTypes, settingsStore } = require('./settings');
const { community, commands: communityCommands } = require('./community');
const { dashboard } = require('./dashboard');

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta ${name}. Revisa el archivo .env.`);
  return value;
}

const token = required('DISCORD_BOT_TOKEN');
const guildId = required('DISCORD_GUILD_ID');
const channelId = required('DISCORD_CHAT_CHANNEL_ID');
const userIds = required('DISCORD_USER_IDS').split(',').map((id) => id.trim());
if (userIds.length !== 2 || new Set(userIds).size !== 2 ||
    ![guildId, channelId, ...userIds].every((id) => /^\d{17,20}$/.test(id))) {
  throw new Error('Configura el ID del servidor, el ID del chat y dos IDs de usuario distintos.');
}

const app = initializeApp({
  credential: applicationDefault(),
  projectId: required('FIREBASE_PROJECT_ID'),
});
const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim();
const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
const store = activityStore(db, guildId);
const settings = settingsStore(db, guildId, channelId);
const extras = community(db, guildId, settings);
const memberEvents = process.env.NYAPPY_MEMBER_EVENTS === 'true';
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent,
    ...(memberEvents ? [GatewayIntentBits.GuildMembers] : []),
  ],
});

const commands = [
  new SlashCommandBuilder().setName('resumen').setDescription('Consulta su actividad registrada en Nuestro Día'),
  new SlashCommandBuilder().setName('jam').setDescription('Administra la Jam en curso')
    .addSubcommand((command) => command.setName('terminar').setDescription('Termina el registro de la Jam')),
  new SlashCommandBuilder().setName('juego').setDescription('Confirma que están jugando juntos')
    .addSubcommand((command) => command.setName('confirmar').setDescription('Empieza a contar el juego compartido'))
    .addSubcommand((command) => command.setName('terminar').setDescription('Termina el juego compartido')),
];
const heartbeatMs = 30_000;
let jam = null;
let confirmedGame;
let jamTimer;
let guild;
let connected = false;
let tracking = false;
let shuttingDown = false;
let heartbeat;
let panel;
let queue = Promise.resolve();

function report(error) {
  console.error('Error en Nyappy:', error.message);
  if (error.cause === 'lease-lost') {
    client.destroy();
    process.exit(1);
  }
}

function enqueue(work) {
  const result = queue.then(work);
  queue = result.catch(report);
  return result;
}

function snapshot() {
  if (!connected || !guild?.available) return { sessions: {}, matchingTracks: false, available: false };
  const activity = collectActivity(userIds.map((id) => ({
    id,
    voice: guild.voiceStates.cache.get(id),
    ...presenceActivities(guild.presences.cache.get(id)),
  })));
  const enabled = settings.current().activity;
  const sessions = Object.fromEntries(Object.entries(activity.sessions)
    .filter(([, session]) => enabled[activityTypes[session.type]]));
  return { ...activity, sessions, available: true, jamEnabled: enabled.jam };
}

function withSharedSessions(sessions, jamActive, game) {
  const result = { ...sessions };
  if (jamActive) result.jam = { type: 'jam', participants: userIds };
  if (game) result.confirmedGame = { ...game, type: 'confirmedGame' };
  return result;
}

function currentGame(sessions) {
  return isDeepStrictEqual(sessions.sharedGame, confirmedGame) ? confirmedGame : undefined;
}

function scheduleJamCheck() {
  clearTimeout(jamTimer);
  if (jam?.endsOn != null && !shuttingDown) {
    jamTimer = setTimeout(observeSoon, Math.max(0, jam.endsOn - Date.now()));
  }
}

async function observe({ sessions, matchingTracks, jamEnabled }, at) {
  const next = jamEnabled ? nextJam(jam, matchingTracks, at) : null;
  const activeJam = next?.finished ? null : next;
  const game = currentGame(sessions);
  const jamEndedAt = next?.finished ? next.endedAt : null;
  await store.sync(withSharedSessions(sessions, activeJam, game), at, { jamEndedAt });
  jam = activeJam;
  confirmedGame = game;
  scheduleJamCheck();
}

function observeSoon() {
  if (!tracking || shuttingDown) return;
  const current = snapshot();
  const at = Date.now();
  enqueue(() => observe(current, at));
}

function duration(ms = 0) {
  const minutes = Math.floor(ms / 60_000);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

async function handleInteraction(interaction) {
  if (interaction.commandName === 'resumen') {
    const { durations, messages, plays } = await store.summary(Date.now());
    const counts = userIds.map((id) => `<@${id}>: ${messages[id] ?? 0}`).join(' · ');
    await interaction.editReply({
      allowedMentions: { parse: [] },
      content: [
        '**Nyappy · actividad registrada**',
        `Spotify: ${plays} reproducciones observadas · ${duration(durations.spotify)} acumuladas`,
        `Jams: ${duration(durations.jam)}${jam ? " · una en curso" : ""}`,
        `Juego (tiempo acumulado de ambos): ${duration(durations.game)}`,
        `Coincidencia en el mismo juego: ${duration(durations.sharedGame)}`,
        `Jugando juntos (confirmado): ${duration(durations.confirmedGame)}`,
        `Transmisiones (tiempo acumulado de ambos): ${duration(durations.stream)}`,
        `Transmitiendo con un juego activo: ${duration(durations.streamedGame)}`,
        `Llamadas juntos: ${duration(durations.call)}`,
        `Con cámara, dentro del tiempo de llamada: ${duration(durations.video)}`,
        `Mensajes: ${counts}`,
      ].join('\n'),
    });
    return;
  }

  const at = Date.now();
  const { sessions } = snapshot();
  if (interaction.commandName === 'jam') {
    if (!jam) return interaction.editReply('Ahora mismo no hay una Jam en registro.');
    await store.sync(withSharedSessions(sessions, false, currentGame(sessions)), at);
    jam = null;
    scheduleJamCheck();
    return interaction.editReply('Terminé de contar el tiempo de la Jam.');
  }

  const confirming = interaction.options.getSubcommand() === 'confirmar';
  const game = confirming ? sessions.sharedGame : undefined;
  if (confirming && !game) return interaction.editReply('Discord todavía no muestra el mismo juego para ambos.');
  if (!confirming && !confirmedGame) return interaction.editReply('Ahora mismo no hay un juego confirmado.');
  await store.sync(withSharedSessions(sessions, jam, game), at);
  confirmedGame = game;
  return interaction.editReply(confirming ? 'Empecé a contar el tiempo de juego juntos.' : 'Terminé de contar el juego juntos.');
}

client.on(Events.PresenceUpdate, (before, after) => {
  if (after.guild?.id === guildId && userIds.includes(after.userId) &&
      !isDeepStrictEqual(presenceActivities(before), presenceActivities(after))) observeSoon();
});
client.on(Events.VoiceStateUpdate, (before, after) => {
  if (after.guild.id === guildId && userIds.includes(after.id) &&
      (before.channelId !== after.channelId || before.selfVideo !== after.selfVideo ||
       before.streaming !== after.streaming)) observeSoon();
});
client.on(Events.GuildMemberAdd, (member) => {
  if (tracking && !shuttingDown && member.guild.id === guildId) void extras.welcome(member, report).catch(report);
});
client.on(Events.MessageCreate, (message) => {
  if (!tracking || shuttingDown || message.guildId !== guildId || message.author.bot || message.system || message.webhookId) return;
  void extras.message(message.author.id, message.createdTimestamp).catch(report);
  if (!userIds.includes(message.author.id)) return;

  const { activity, jamChannelId } = settings.current();
  const startsJam = activity.jam && message.channelId === jamChannelId && containsSpotifyLink(message.content);
  if (!activity.messages && !startsJam) return;
  const metadata = { id: message.id, userId: message.author.id, channelId: message.channelId, at: message.createdTimestamp };
  const current = startsJam ? snapshot() : null;
  const at = Date.now();
  enqueue(async () => {
    if (!current?.available || jam) {
      if (activity.messages) await store.recordMessage(metadata);
      return;
    }
    const sessions = withSharedSessions(current.sessions, true, currentGame(current.sessions));
    if (!await store.sync(sessions, at, { jamInvite: metadata, countMessage: activity.messages })) return;
    jam = startJam(at, current.matchingTracks);
    scheduleJamCheck();
  });
});
client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.guildId !== guildId) return;
  const extra = (interaction.isChatInputCommand() || interaction.isAutocomplete()) &&
    communityCommands.some(({ name }) => name === interaction.commandName);
  if (extra && tracking && !shuttingDown) {
    try {
      await extras.interaction(interaction);
    } catch (error) {
      report(error);
      if (interaction.deferred) await interaction.editReply('Nyappy no pudo completar el comando.').catch(report);
      else if (interaction.isChatInputCommand() && !interaction.replied) {
        await interaction.reply({ content: 'Nyappy no pudo completar el comando.', flags: MessageFlags.Ephemeral }).catch(report);
      }
    }
    return;
  }
  if (!interaction.isChatInputCommand() || !commands.some(({ name }) => name === interaction.commandName)) return;
  try {
    if (!userIds.includes(interaction.user.id)) {
      await interaction.reply({ content: 'Este registro es para los dos participantes configurados.', flags: MessageFlags.Ephemeral });
      return;
    }
    if (!tracking || shuttingDown) {
      await interaction.reply({ content: 'El registro no está disponible en este momento.', flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await enqueue(() => handleInteraction(interaction));
  } catch (error) {
    if (interaction.deferred) {
      await interaction.editReply('No pude completar la operación. Inténtalo de nuevo.').catch(report);
    } else {
      report(error);
    }
  }
});

function connectionChanged(available) {
  connected = available;
  observeSoon();
}

client.on(Events.ShardDisconnect, () => connectionChanged(false));
client.on(Events.ShardReconnecting, () => connectionChanged(false));
client.on(Events.ShardResume, () => connectionChanged(true));
client.on(Events.ShardReady, () => connectionChanged(true));
client.on(Events.GuildUnavailable, (current) => {
  if (current.id === guildId) connectionChanged(false);
});
client.on(Events.GuildAvailable, (current) => {
  if (current.id === guildId) connectionChanged(true);
});
client.on(Events.Error, report);

async function stop(at) {
  if (shuttingDown) return;
  shuttingDown = true;
  panel?.close();
  clearInterval(heartbeat);
  clearTimeout(jamTimer);
  await enqueue(async () => {
    await store.sync({}, at, { release: true });
  }).catch(() => { process.exitCode = 1; });
  client.destroy();
}

async function main() {
  // Waiting for the client-ready event ensures that Discord has populated the guild's initial state.
  const ready = new Promise((resolve) => client.once(Events.ClientReady, resolve));
  await client.login(token);
  await ready;
  guild = client.guilds.cache.get(guildId);
  if (!guild?.available) throw new Error('El bot no encuentra el servidor configurado.');
  await settings.initialize();
  await store.acquire();
  heartbeat = setInterval(observeSoon, heartbeatMs);
  process.once('SIGTERM', () => void stop(Date.now()));
  process.once('SIGINT', () => void stop(Date.now()));
  try {
    for (const command of [...commands, ...communityCommands]) await guild.commands.create(command.toJSON());
    connected = client.isReady() && guild.available;
    tracking = true;
    const initial = snapshot();
    await enqueue(() => observe(initial, Date.now()));
    panel = dashboard({ guild, settings, onSaved: observeSoon, memberEvents, report });
    if (panel) {
      const port = Number(process.env.PORT || 3000);
      const host = process.env.DASHBOARD_HOST || '127.0.0.1';
      await new Promise((resolve, reject) => {
        panel.once('error', reject);
        panel.listen(port, host, resolve);
      });
      console.log('El panel de Nyappy está activo.');
    }
    console.log('Nyappy está conectado.');
  } catch (error) {
    await stop(Date.now());
    throw error;
  }
}

main().catch((error) => {
  report(error);
  client.destroy();
  process.exitCode = 1;
});
