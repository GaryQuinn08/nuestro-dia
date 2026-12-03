const byId = (id) => document.getElementById(id);
const form = byId('settings');
const inputs = form.elements;
const fields = byId('settings-fields');
const save = byId('save');
const feedback = byId('feedback');
const replyList = byId('reply-list');
const addReply = byId('add-reply');
const activityKeys = ['jam', 'spotify', 'games', 'streams', 'calls', 'messages'];
let hasMemberEvents = false;

function status(message, type = '') {
  feedback.textContent = message;
  feedback.className = type;
}

function dirty() {
  save.disabled = false;
  status('Tienes cambios por guardar.');
}

function fillSelect(name, rows, selected, empty) {
  const el = inputs.namedItem(name);
  const options = rows.map(({ id, name: label }) => new Option(label, id));
  el.replaceChildren(new Option(empty, ''), ...options);
  el.value = rows.some(({ id }) => id === selected) ? selected : '';
}

function setReplyAvailability() {
  addReply.disabled = replyList.children.length >= 12;
  byId('empty-replies').hidden = replyList.children.length > 0;
}

function addReplyRow(entry = { name: '', text: '' }) {
  const row = byId('reply-template').content.firstElementChild.cloneNode(true);
  row.querySelector('input').value = entry.name;
  row.querySelector('textarea').value = entry.text;
  row.querySelector('button').addEventListener('click', () => {
    row.remove();
    setReplyAvailability();
    dirty();
  });
  replyList.append(row);
  setReplyAvailability();
}

function render(data) {
  const { settings, channels, roles, memberEvents, user, guild } = data;
  hasMemberEvents = memberEvents;
  byId('server-name').textContent = guild.name;
  byId('server-initial').textContent = Array.from(guild.name).at(0) ?? 'N';
  byId('server-state').textContent = guild.connected ? 'Nyappy conectado' : 'Nyappy reconectando';
  byId('server-state').classList.toggle('offline', !guild.connected);
  byId('account-name').textContent = user.name;

  for (const key of activityKeys) inputs.namedItem(key).checked = settings.activity[key];
  fillSelect('jamChannelId', channels, settings.jamChannelId, 'Selecciona un canal');
  fillSelect('welcomeChannelId', channels.filter(({ canWelcome }) => canWelcome), settings.welcome.channelId, 'Selecciona un canal');
  fillSelect('autoRoleId', roles, settings.autoRoleId, 'Sin rol automático');
  inputs.welcome.checked = settings.welcome.enabled;
  inputs.welcomeMessage.value = settings.welcome.message;
  inputs.levels.checked = settings.levels;
  inputs.fun.checked = settings.fun;
  for (const key of ['welcome', 'welcomeChannelId', 'welcomeMessage', 'autoRoleId']) inputs.namedItem(key).disabled = !memberEvents;
  byId('members-notice').hidden = memberEvents;

  replyList.replaceChildren();
  settings.replies.forEach(addReplyRow);
  setReplyAvailability();
  byId('login').hidden = true;
  for (const id of ['server-card', 'logout', 'navigation', 'settings']) byId(id).hidden = false;
  save.disabled = true;
}

async function load() {
  const login = byId('login-message');
  const reason = new URLSearchParams(location.search).get('login');
  try {
    const response = await fetch('/api/settings', { cache: 'no-store' });
    if (response.ok) {
      render(await response.json());
      return;
    }
    if (response.status === 401 || response.status === 403) {
      const messages = {
        denied: 'Solo los administradores del servidor de Nyappy pueden usar el panel.',
        expired: 'La autorización expiró. Vuelve a entrar con Discord.',
        failed: 'No pudimos conectar con Discord. Vuelve a intentarlo.',
      };
      login.textContent = messages[reason] ?? (response.status === 403
        ? 'Tu cuenta no tiene permisos de administrador en este servidor.'
        : 'Entra con una cuenta que tenga permisos de administrador en el servidor.');
    } else {
      login.textContent = 'El panel no está disponible en este momento.';
    }
  } catch {
    login.textContent = 'No hay conexión con Nyappy. Inténtalo de nuevo.';
  }
  byId('login-link').hidden = false;
}

form.addEventListener('input', dirty);
addReply.addEventListener('click', () => {
  addReplyRow();
  replyList.lastElementChild.querySelector('input').focus();
  dirty();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = {
    activity: Object.fromEntries(activityKeys.map((key) => [key, inputs.namedItem(key).checked])),
    jamChannelId: inputs.jamChannelId.value,
    welcome: { enabled: hasMemberEvents && inputs.welcome.checked, channelId: inputs.welcomeChannelId.value, message: inputs.welcomeMessage.value },
    autoRoleId: hasMemberEvents ? inputs.autoRoleId.value : '',
    levels: inputs.levels.checked,
    fun: inputs.fun.checked,
    replies: [...replyList.children].map((row) => ({
      name: row.querySelector('input').value,
      text: row.querySelector('textarea').value,
    })),
  };
  save.disabled = true;
  fields.disabled = true;
  status('Guardando…');
  try {
    const response = await fetch('/api/settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    render(data);
    status('Cambios guardados.', 'success');
  } catch (error) {
    save.disabled = false;
    status(error.message || 'No pudimos guardar los cambios.', 'error');
  } finally {
    fields.disabled = false;
  }
});

load();
