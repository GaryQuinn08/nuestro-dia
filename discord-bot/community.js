const { randomInt } = require('node:crypto');
const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { canAssign, canWelcome } = require('./settings');

const commands = [
  new SlashCommandBuilder().setName('nivel').setDescription('Consulta tu nivel en este servidor'),
  new SlashCommandBuilder().setName('ranking').setDescription('Consulta los cinco niveles más altos del servidor'),
  new SlashCommandBuilder().setName('abrazo').setDescription('Manda un abrazo')
    .addUserOption((option) => option.setName('persona').setDescription('A quién vas a abrazar').setRequired(true)),
  new SlashCommandBuilder().setName('dado').setDescription('Lanza un dado de seis caras'),
  new SlashCommandBuilder().setName('respuesta').setDescription('Muestra una respuesta creada en el panel de Nyappy')
    .addStringOption((option) => option.setName('nombre').setDescription('Nombre de la respuesta').setRequired(true).setAutocomplete(true)),
];

const xpCooldown = 60_000;
const xpPerMessage = 10;
const levelOf = (xp) => Math.floor(Math.sqrt(xp / 100));

function community(db, guildId, settings) {
  const scores = db.collection('discordActivity').doc(guildId).collection('levels');

  async function message(authorId, at) {
    if (!settings.current().levels) return;
    const score = scores.doc(authorId);
    await db.runTransaction(async (transaction) => {
      const row = (await transaction.get(score)).data();
      if (row && at - row.lastMessageAt < xpCooldown) return;
      transaction.set(score, { xp: (row?.xp ?? 0) + xpPerMessage, lastMessageAt: at });
    });
  }

  async function welcome(member, report) {
    if (member.user.bot) return;
    const { welcome: greeting, autoRoleId } = settings.current();
    const channel = member.guild.channels.cache.get(greeting.channelId);
    const role = member.guild.roles.cache.get(autoRoleId);
    const jobs = [];
    if (greeting.enabled && canWelcome(channel, member.guild.members.me)) {
      const values = { usuario: `<@${member.id}>`, servidor: member.guild.name };
      const content = greeting.message.replace(/\{(usuario|servidor)\}/g, (_, key) => values[key]);
      jobs.push(channel.send({ content, allowedMentions: { parse: [], users: [member.id] } }));
    }
    if (canAssign(role)) jobs.push(member.roles.add(role, 'Autorol configurado en Nyappy'));
    const results = await Promise.allSettled(jobs);
    for (const result of results) if (result.status === 'rejected') report(result.reason);
  }

  async function interaction(event) {
    const { levels, fun, replies } = settings.current();
    if (event.isAutocomplete()) {
      const search = event.options.getFocused().toLowerCase();
      return event.respond(replies.filter(({ name }) => name.includes(search)).map(({ name }) => ({ name, value: name })));
    }
    const name = event.commandName;
    const reply = (content) => event.reply({ content, allowedMentions: { parse: [] } });
    const privateReply = (content) => event.reply({ content, flags: MessageFlags.Ephemeral });
    if (name === 'respuesta') {
      const key = event.options.getString('nombre', true).toLowerCase();
      const response = replies.find(({ name }) => name === key);
      return response ? reply(response.text) : privateReply('No encontré esa respuesta.');
    }
    if (name === 'abrazo' || name === 'dado') {
      if (!fun) return privateReply('El módulo de diversión está desactivado.');
      if (name === 'dado') return reply(`🎲 ${event.user.displayName} sacó **${randomInt(1, 7)}**.`);
      const recipient = event.options.getUser('persona', true);
      return reply(`💗 <@${event.user.id}> le da un abrazo a <@${recipient.id}>.`);
    }
    if (!levels) return privateReply('Los niveles están desactivados.');
    await event.deferReply({ flags: name === 'nivel' ? MessageFlags.Ephemeral : undefined });
    if (name === 'nivel') {
      const xp = (await scores.doc(event.user.id).get()).data()?.xp ?? 0;
      return event.editReply(`**Nivel ${levelOf(xp)}** · ${xp} XP`);
    }
    const ranking = await scores.orderBy('xp', 'desc').limit(5).get();
    const rows = ranking.docs.map((doc, i) => `${i + 1}. <@${doc.id}> · nivel ${levelOf(doc.data().xp)} · ${doc.data().xp} XP`);
    return event.editReply({ content: rows.join('\n') || 'Todavía no hay niveles en este servidor.', allowedMentions: { parse: [] } });
  }

  return { message, welcome, interaction };
}

module.exports = { community, commands };
