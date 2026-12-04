const { isDeepStrictEqual } = require('node:util');
const {
  Client, Events, GatewayIntentBits,
  MessageFlags, SlashCommandBuilder,
} = require('discord.js');
const { initializeApp, applicationDefault, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { collectActivity, presenceActivities, viewingActivity, containsSpotifyLink, startJam, nextJam } = require('./activity');
const { activityStore } = require('./store');
const { activityTypes, settingsStore } = require('./settings');
const { community, commands: communityCommands } = require('./community');
const { dashboard } = require('./dashboard');
const { catalog, gameKey, classifyGame } = require('./game-catalog');
const { viewingPrompts, isViewingButton } = require('./view-prompts');

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta ${name}. Revisa el archivo .env.`);
  return value;
}

function firebaseCredential(projectId) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return applicationDefault();
  let account;
  try {
    account = JSON.parse(raw);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON debe contener un archivo JSON de cuenta de servicio.');
  }
  if (account?.type !== 'service_account' || account.project_id !== projectId) {
    throw new Error('La cuenta de servicio de Firebase debe pertenecer a FIREBASE_PROJECT_ID.');
  }
  try {
    return cert(account);
  } catch {
    throw new Error('La clave de la cuenta de servicio de Firebase no es válida.');
  }
}

const token = required('DISCORD_BOT_TOKEN');
const guildId = required('DISCORD_GUILD_ID');
const channelId = required('DISCORD_CHAT_CHANNEL_ID');
const userIds = required('DISCORD_USER_IDS').split(',').map((id) => id.trim());
if (userIds.length !== 2 || new Set(userIds).size !== 2 ||
    ![guildId, channelId, ...userIds].every((id) => /^\d{17,20}$/.test(id))) {
  throw new Error('Configura el ID del servidor, el ID del chat y dos IDs de usuario distintos.');
}

const projectId = required('FIREBASE_PROJECT_ID');
const app = initializeApp({ credential: firebaseCredential(projectId), projectId });
const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim();
const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
const store = activityStore(db, guildId);
const games = catalog(db);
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
  new SlashCommandBuilder().setName('juego').setDescription('Registra los juegos compartidos en Nuestro Día')
    .addSubcommand((command) => command.setName('confirmar').setDescription('Empieza a contar el juego compartido'))
    .addSubcommand((command) => command.setName('terminar').setDescription('Termina el juego compartido'))
    .addSubcommand((command) => command.setName('modo').setDescription('Indica el modo del juego actual')
      .addStringOption((option) => option.setName('tipo').setDescription('Modo que están jugando').setRequired(true)
        .addChoices({ name: 'Campaña', value: 'campaign' }, { name: 'Multijugador', value: 'multiplayer' }, { name: 'Detectar automáticamente', value: 'auto' })))
    .addSubcommand((command) => command.setName('ver').setDescription('Registra el juego que uno transmite al otro')
      .addStringOption((option) => option.setName('titulo').setDescription('Título si Discord no lo muestra o muestra otra aplicación').setMaxLength(120))
      .addStringOption((option) => option.setName('modo').setDescription('Modo mostrado en la transmisión')
        .addChoices({ name: 'Campaña', value: 'campaign' }, { name: 'Multijugador', value: 'multiplayer' }))
      .addUserOption((option) => option.setName('transmite').setDescription('Quién transmite si ambos tienen Go Live activo')))
    .addSubcommand((command) => command.setName('dejar-de-ver').setDescription('Termina el registro de una transmisión compartida'))
    .addSubcommand((command) => command.setName('completar').setDescription('Marca la campaña como terminada y avisa para puntuar')
      .addStringOption((option) => option.setName('titulo').setDescription('Título si ya cerraron el juego').setMaxLength(120))),
];
const heartbeatMs = 30_000;
let jam = null;
let confirmedGame;
let gameMode;
let viewing;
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

const prompts = viewingPrompts({
  report,
  async send(id, message) {
    const channel = await guild.channels.fetch(id);
    if (channel?.isSendable()) return channel.send(message);
  },
});

function enqueue(work) {
  const result = queue.then(work);
  queue = result.catch(report);
  return result;
}

function snapshot() {
  if (!connected || !guild?.available) return { sessions: {}, sharedStreams: [], matchingTracks: false, available: false };
  const activity = collectActivity(userIds.map((id) => ({
    id,
    voice: guild.voiceStates.cache.get(id),
    ...presenceActivities(guild.presences.cache.get(id)),
  })));
  const enabled = settings.current().activity;
  const sessions = Object.fromEntries(Object.entries(activity.sessions)
    .filter(([, session]) => enabled[activityTypes[session.type]]));
  return { ...activity, sessions, available: true, jamEnabled: enabled.jam,
    sharedStreams: enabled.games && enabled.streams ? activity.sharedStreams : [] };
}

function withSharedSessions(sessions, jamActive, game, mode, view) {
  const result = { ...sessions };
  if (mode && result.sharedGame && gameKey(result.sharedGame.name) === mode.key) {
    result.sharedGame = { ...result.sharedGame, mode: mode.value };
  }
  if (view) {
    result.viewedGame = view;
    if (result.sharedGame) result.sharedGame = { ...result.sharedGame, catalogTracked: false };
  }
  if (jamActive) result.jam = { type: 'jam', participants: userIds };
  if (game) result.confirmedGame = { ...(result.sharedGame ?? game), type: 'confirmedGame' };
  return result;
}

function currentGame(sessions) {
  const shared = sessions.sharedGame;
  return shared && confirmedGame && gameKey(shared.name) === gameKey(confirmedGame.name) ? shared : undefined;
}

function scheduleJamCheck() {
  clearTimeout(jamTimer);
  if (jam?.endsOn != null && !shuttingDown) {
    jamTimer = setTimeout(observeSoon, Math.max(0, jam.endsOn - Date.now()));
  }
}

async function observe({ sessions, sharedStreams, matchingTracks, jamEnabled }, at) {
  const next = jamEnabled ? nextJam(jam, matchingTracks, at) : null;
  const activeJam = next?.finished ? null : next;
  const game = currentGame(sessions);
  const jamEndedAt = next?.finished ? next.endedAt : null;
  const view = viewingActivity(sharedStreams, viewing, userIds);
  await store.sync(withSharedSessions(sessions, activeJam, game, gameMode, view), at, { jamEndedAt });
  if (!view) viewing = undefined;
  jam = activeJam;
  confirmedGame = game;
  if (gameMode && gameKey(sessions.sharedGame?.name) !== gameMode.key) gameMode = undefined;
  scheduleJamCheck();
  await prompts.update(sharedStreams, settings.current().jamChannelId, Boolean(view), at);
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

async function startViewing(sessions, streams, selection, at) {
  const view = viewingActivity(streams, selection, userIds);
  await store.sync(withSharedSessions(sessions, jam, currentGame(sessions), gameMode, view), at);
  viewing = selection;
  return view;
}

async function handleViewButton(interaction) {
  const at = Date.now();
  const { sessions, sharedStreams } = snapshot();
  const view = viewingActivity(sharedStreams, viewing, userIds);
  const reply = await prompts.respond(interaction.customId, sharedStreams, settings.current().jamChannelId,
    Boolean(view), (selection) => startViewing(sessions, sharedStreams, selection, at), at);
  return interaction.editReply(reply);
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
        `Juegos vistos juntos por transmisión: ${duration(durations.viewedGame)}`,
        `Llamadas juntos: ${duration(durations.call)}`,
        `Con cámara, dentro del tiempo de llamada: ${duration(durations.video)}`,
        `Mensajes: ${counts}`,
      ].join('\n'),
    });
    return;
  }

  const at = Date.now();
  const { sessions, sharedStreams } = snapshot();
  const view = viewingActivity(sharedStreams, viewing, userIds);
  if (interaction.commandName === 'jam') {
    if (!jam) return interaction.editReply('Ahora mismo no hay una Jam en registro.');
    await store.sync(withSharedSessions(sessions, false, currentGame(sessions), gameMode, view), at);
    jam = null;
    scheduleJamCheck();
    return interaction.editReply('Terminé de contar el tiempo de la Jam.');
  }

  const subcommand = interaction.options.getSubcommand();
  const sharedGame = sessions.sharedGame;
  if (subcommand === 'modo') {
    if (!sharedGame) return interaction.editReply('Discord todavía no muestra el mismo juego para ambos.');
    const game = classifyGame(sharedGame.name);
    if (game.multiplayerOnly) return interaction.editReply('Este juego se registra como multijugador.');
    const value = interaction.options.getString('tipo', true);
    const mode = value === 'auto' ? null : { key: game.key, value };
    await store.sync(withSharedSessions(sessions, jam, currentGame(sessions), mode, view), at);
    gameMode = mode;
    return interaction.editReply(value === 'auto' ? 'Volví a detectar el modo desde Discord.'
      : `Desde ahora registraré este juego como ${value === 'campaign' ? 'campaña' : 'multijugador'}.`);
  }

  if (subcommand === 'ver') {
    const selected = interaction.options.getUser('transmite')?.id;
    const chosen = selected ? sharedStreams.find(({ id }) => id === selected)
      : sharedStreams.length === 1 ? sharedStreams[0] : undefined;
    if (!chosen) return interaction.editReply(sharedStreams.length > 1 && !selected
      ? 'Indica en transmite a cuál de los dos están viendo.'
      : 'Entren al mismo canal de voz y enciendan la transmisión de Discord. Los módulos de juegos y transmisiones deben estar activos.');
    const title = interaction.options.getString('titulo')?.trim();
    const name = title || chosen.game?.name;
    if (!gameKey(name)) return interaction.editReply('Discord no muestra el título. Escribe el nombre del juego en titulo.');
    const selection = { streamerId: chosen.id, channelId: chosen.channelId, name,
      automaticTitle: !title, mode: interaction.options.getString('modo') };
    const next = await startViewing(sessions, sharedStreams, selection, at);
    await prompts.update(sharedStreams, settings.current().jamChannelId, true, at);
    return interaction.editReply(`Empecé a registrar «${next.name}» como visto juntos por transmisión.`);
  }

  if (subcommand === 'dejar-de-ver') {
    if (!view) return interaction.editReply('Ahora mismo no hay un juego en registro por transmisión.');
    await store.sync(withSharedSessions(sessions, jam, currentGame(sessions), gameMode, null), at);
    viewing = undefined;
    return interaction.editReply('Terminé el registro del juego visto por transmisión.');
  }

  if (subcommand === 'completar') {
    const title = interaction.options.getString('titulo')?.trim();
    const current = view ?? sharedGame;
    if (!current && !title) return interaction.editReply('Indica el título de la campaña en la opción titulo.');
    if (title && !gameKey(title)) return interaction.editReply('Escribe el nombre del juego.');
    const target = title ? { name: title } : current;
    const isCurrent = Boolean(current && gameKey(target.name) === gameKey(current.name));
    const result = await games.finish(isCurrent ? current : target, at, isCurrent);
    if (result.multiplayerOnly) return interaction.editReply('Este juego se queda En curso porque es multijugador.');
    if (result.alreadyDone) return interaction.editReply('Este juego ya está marcado como Terminado.');
    if (result.notFound) return interaction.editReply('No encontré ese título en el catálogo. Escribe su nombre tal como aparece ahí.');
    const link = new URL('https://garyquinn08.github.io/nuestro-dia/');
    link.searchParams.set('juego', result.id);
    // The in-app notice is already saved, even if a recipient has direct messages disabled.
    void Promise.allSettled(userIds.map(async (id) => {
      // A configured participant might not have joined the server yet.
      await guild.members.fetch(id);
      await client.users.send(id, {
        content: `Marqué «${result.title}» como terminado en Nuestro Día. Ya pueden puntuarlo.
${link.href}`,
        allowedMentions: { parse: [] },
      });
    }));
    return interaction.editReply(`Marqué «${result.title}» como terminado y guardé el aviso para puntuar.
${link.href}`);
  }

  const confirming = subcommand === 'confirmar';
  const game = confirming ? sessions.sharedGame : undefined;
  if (confirming && !game) return interaction.editReply('Discord todavía no muestra el mismo juego para ambos.');
  if (!confirming && !confirmedGame) return interaction.editReply('Ahora mismo no hay un juego confirmado.');
  await store.sync(withSharedSessions(sessions, jam, game, gameMode, view), at);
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
    const view = viewingActivity(current.sharedStreams, viewing, userIds);
    const sessions = withSharedSessions(current.sessions, true, currentGame(current.sessions), gameMode, view);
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
  const viewButton = interaction.isButton() && isViewingButton(interaction.customId);
  if (!viewButton && (!interaction.isChatInputCommand() || !commands.some(({ name }) => name === interaction.commandName))) return;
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
    await enqueue(() => viewButton ? handleViewButton(interaction) : handleInteraction(interaction));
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
    await prompts.close('Nyappy se desconectó.');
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
    const registered = await guild.commands.fetch();
    for (const command of [...commands, ...communityCommands]) {
      const data = command.toJSON();
      if (!registered.find((existing) => existing.name === data.name && existing.equals(data))) {
        await guild.commands.create(data);
      }
    }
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
