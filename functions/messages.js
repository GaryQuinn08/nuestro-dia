const sections = {
  events: { item: 'una actividad', tab: 'hoy' },
  watch: { item: 'un título del catálogo', tab: 'ver' },
  plans: { item: 'un plan', tab: 'planes' },
  todos: { item: 'un pendiente', tab: 'pendientes' },
  memories: { item: 'un recuerdo', tab: 'nosotros', sub: 'recuerdos' },
  countdowns: { item: 'una cuenta regresiva', tab: 'nosotros', sub: 'cuenta' },
  polls: { item: 'una votación', tab: 'nosotros', sub: 'votos' },
  letters: { item: 'una cartita', tab: 'nosotros', sub: 'cartas' },
};

const verbs = { created: 'agregó', updated: 'actualizó', deleted: 'eliminó', completed: 'completó', reopened: 'reabrió' };

function buildActivityNotice(item, id) {
  if (item?.actorUid === 'nyappy' && item.section === 'watch' && item.action === 'rate' &&
      typeof id === 'string' && id && typeof item.watchId === 'string' && item.watchId) {
    return {
      title: 'Nuestro Día',
      body: typeof item.title === 'string' && item.title
        ? `Nyappy marcó «${item.title}» como terminado. Ya pueden puntuarlo.`
        : 'Una campaña está lista para puntuar.',
      tab: 'ver',
      sub: '',
      game: item.watchId,
      tag: `actividad-${id}`,
    };
  }
  if (!item || typeof item.actorUid !== 'string' || !item.actorUid || typeof id !== 'string' || !id ||
      !Object.hasOwn(sections, item.section) || !Object.hasOwn(verbs, item.action)) return null;
  const section = sections[item.section];
  return {
    title: 'Nuestro Día',
    body: `Tu pareja ${verbs[item.action]} ${section.item}.`,
    tab: section.tab,
    sub: section.sub || '',
    tag: `actividad-${id}`,
  };
}

module.exports = { buildActivityNotice };
