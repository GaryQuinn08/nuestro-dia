const assert = require('node:assert/strict');
const { test } = require('node:test');
const { viewingPrompts, isViewingButton } = require('./view-prompts');

const streams = [{ id: 'transmisor', channelId: 'voz', game: { name: 'Gears of War: E-Day' } }];

function fixture() {
  const sent = [];
  const edited = [];
  const prompts = viewingPrompts({
    async send(channel, payload) {
      const [yes, no] = payload.components[0].toJSON().components;
      sent.push({ channel, title: payload.content, yes: yes.custom_id, no: no.custom_id });
      return { edit: async (change) => edited.push(change) };
    },
    report(error) { throw error; },
  });
  return { prompts, sent, edited };
}

test('Sí confirma una sola vez y No evita otra pregunta durante la misma transmisión', async () => {
  const { prompts, sent, edited } = fixture();
  await prompts.update(streams, 'chat', false, 1000);
  await prompts.update(streams, 'chat', false, 2000);
  assert.equal(sent.length, 1);
  assert.match(sent[0].title, /Gears of War: E-Day/);
  assert.equal(isViewingButton(sent[0].yes), true);

  const starts = [];
  const start = async (selection) => starts.push(selection);
  await prompts.respond(sent[0].no, streams, 'chat', false, start, 2500);
  await prompts.update(streams, 'chat', false, 3000);
  assert.equal(sent.length, 1);
  assert.deepEqual(starts, []);
  assert.deepEqual(edited[0].components, []);

  await prompts.update([], 'chat', false, 3500);
  await prompts.update(streams, 'chat', false, 4000);
  await prompts.respond(sent[1].yes, streams, 'chat', false, start, 4500);
  await prompts.respond(sent[1].yes, streams, 'chat', false, start, 4600);
  assert.equal(starts.length, 1);
  assert.equal(starts[0].name, 'Gears of War: E-Day');
});

test('no acepta botones caducados o de una transmisión que cambió', async () => {
  const { prompts, sent } = fixture();
  const neverStart = async () => assert.fail('El botón no debería iniciar la sesión.');
  await prompts.update(streams, 'chat', false, 1000);
  const changed = [{ ...streams[0], channelId: 'otro' }];
  await prompts.respond(sent[0].yes, changed, 'chat', false, neverStart, 2000);
  await prompts.update(changed, 'chat', false, 3000);
  await prompts.respond(sent[1].yes, changed, 'chat', false, neverStart, 303_000);
  await prompts.update([{ ...changed[0], game: null }], 'chat', false, 304_000);
  assert.equal(sent.length, 2);
});
