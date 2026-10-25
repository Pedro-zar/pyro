import { SYSTEM_ID, caminho, flagsDe, flagsDoSistema } from './sistema.mjs';

/** Atualização do catálogo padrão, sem tocar em itens de atores ou do mundo. */
const REVISAO = '2026-10-24-catalogo-1';

export async function atualizarCatalogoInventario() {
  if (game.users.activeGM?.id !== game.user.id) return;
  const pack = game.packs.get(`${SYSTEM_ID}.itens`);
  if (!pack) return;
  const resposta = await fetch(`${caminho('tools/catalogo-inventario.json')}?v=${REVISAO}`);
  if (!resposta.ok) throw new Error('Não foi possível carregar o catálogo de inventário.');
  const catalogo = await resposta.json();
  const existentes = await pack.getDocuments();
  const porId = new Map(existentes.map(d => [d.id, d]));
  const novos = [], updates = [];
  for (const fonte of catalogo.filter(d => d.system)) {
    const anterior = porId.get(fonte._id);
    if (flagsDe(anterior)?.catalogoInventario === REVISAO) continue;
    if (!anterior) {
      const doc = foundry.utils.deepClone(fonte);
      delete doc._key;
      // Não depende das pastas da exportação existirem neste mundo.
      doc.folder = null;
      doc.flags ??= {};
      Object.assign(doc.flags, flagsDoSistema({ ...flagsDe(doc), catalogoInventario: REVISAO }));
      novos.push(doc);
      continue;
    }
    const update = {
      _id: anterior.id,
      'system.peso': fonte.system.peso,
      'system.inventario': fonte.system.inventario,
      [`flags.${SYSTEM_ID}.catalogoInventario`]: REVISAO,
      [`flags.${SYSTEM_ID}.catalogoInventarioAnterior`]: flagsDe(anterior)?.catalogoInventarioAnterior ?? {
        peso: anterior.system.peso, inventario: anterior.toObject().system.inventario ?? null,
        descricao: anterior.system.descricao, cargaBonus: anterior.system.cargaBonus ?? 0
      }
    };
    if (fonte.type === 'equipamento') update['system.maos'] = fonte.system.maos ?? 1;
    if (fonte.system.categoria === 'mochila') {
      update['system.cargaBonus'] = 0;
      update['system.descricao'] = fonte.system.descricao ?? '';
    }
    updates.push(update);
  }
  if (!novos.length && !updates.length) return;
  const locked = pack.locked;
  try {
    if (locked) await pack.configure({ locked: false });
    if (updates.length) await Item.updateDocuments(updates, { pack: pack.collection });
    if (novos.length) await Item.createDocuments(novos, { pack: pack.collection, keepId: true });
    ui.notifications.info('Catálogo de itens atualizado para o inventário por grades. As fichas foram preservadas.');
  } finally {
    if (locked) await pack.configure({ locked: true });
  }
}
