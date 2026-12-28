import { SYSTEM_ID, naFila } from './sistema.mjs';
import { PONTOS, ROTULOS, fisico, invDe, localDe, formato, quantidade, passoDaQuantidade, filhos, grupoDe, carregado, capacidades, validarDestino, limitePilha, planoJuntar, presetItem, maosDoAtor, escudo, VERSAO_INVENTARIO } from './inventario-regras.mjs';

export const itensDe = actor => [...actor.items];
export const pontosDoAtor = actor => capacidades(actor, Object.fromEntries(Object.keys(PONTOS).map(k => [k, game.settings.get(SYSTEM_ID, `inventarioPonto_${k}`)])));
export const contextoRegras = actor => ({ maos: maosDoAtor(actor), pontos: pontosDoAtor(actor), pessoal: { linhas: actor.system.inventario?.linhas ?? 2, colunas: actor.system.inventario?.colunas ?? 2 } });
function dono(actor) { if (!actor?.isOwner) throw Error('Você não tem permissão para modificar este inventário.'); }
const localLimpo = local => ({ tipo: 'organizar', recipiente: '', linha: 0, coluna: 0, girado: false, ponto: '', maos: [], ...local });
function itemDe(actor, id) { const i = actor.items.get(id); if (!i) throw Error('O item não está mais neste inventário.'); return i; }
function disponivel(item) {
  if (item.getFlag(SYSTEM_ID, 'inventarioTransacao')) throw Error('Este item participa de uma transferência pendente. Reconcilie a operação primeiro.');
  if (item.actor?.getFlag(SYSTEM_ID, 'inventarioPilhaPendente')) throw Error('Reconcilie a operação de pilha pendente antes de continuar.');
}

export async function moverItem(actor, id, local) {
  dono(actor);
  return naFila(actor, async () => {
    const item = itemDe(actor, id); disponivel(item);
    if (local.tipo === 'grade') {
      const destino = itensDe(actor).find(i => {
        const l = localDe(i), f = formato(i);
        return i.id !== id && quantidade(i) > 0 && l.tipo === 'grade' && l.recipiente === local.recipiente
          && local.linha >= l.linha && local.linha < l.linha + f.linhas
          && local.coluna >= l.coluna && local.coluna < l.coluna + f.colunas;
      });
      if (destino && limitePilha(item) > 1) return juntarNaFila(actor, item, destino);
    }
    const erro = validarDestino(itensDe(actor), item, local, contextoRegras(actor));
    if (erro) throw Error(erro);
    const updates = [{ _id: id, 'system.inventario.local': localLimpo(local), 'system.equipado': local.tipo === 'equipado' }];
    if (local.tipo === 'separado') for (const i of grupoDe(itensDe(actor), id)) updates.push({ _id: i.id, 'system.inventario.empunhada': [] });
    // Um único update por documento, inclusive para a raiz separada.
    const porId = new Map();
    for (const u of updates) porId.set(u._id, { ...porId.get(u._id), ...u });
    return actor.updateEmbeddedDocuments('Item', [...porId.values()], { inventarioOperacao: true });
  });
}
export async function empunharItem(actor, id, maos) {
  dono(actor);
  return naFila(actor, async () => {
    const item = itemDe(actor, id); disponivel(item);
    if (!fisico(item) || !carregado(item, itensDe(actor))) throw Error('O item deve estar sendo carregado.');
    if (maos.length) {
      if (!quantidade(item)) throw Error('Não é possível empunhar uma pilha vazia.');
      const requer = item.system.maos ?? 1;
      const ocupadas = new Set(itensDe(actor).filter(i => i.id !== id).flatMap(i => invDe(i).empunhada ?? []));
      if (maos.length !== requer || new Set(maos).size !== maos.length || maos.some(m => !Number.isInteger(m) || !maosDoAtor(actor).some(h => h.id === m) || ocupadas.has(m))) throw Error('Não há mãos livres suficientes.');
    }
    return item.update({ 'system.inventario.empunhada': maos }, { inventarioOperacao: true });
  });
}
export async function dividirPilha(actor, id, n) {
  dono(actor);
  return naFila(actor, async () => {
    const item = itemDe(actor, id); disponivel(item);
    const passo = passoDaQuantidade(item);
    if (limitePilha(item) <= 1 || !Number.isInteger(n / passo) || n < passo || n >= quantidade(item)) throw Error('Escolha uma quantidade menor que a pilha e maior que zero.');
    const dados = item.toObject(); delete dados._id;
    dados.system.quantidade = n; dados.system.equipado = false;
    dados.system.inventario.local = localLimpo({}); dados.system.inventario.empunhada = [];
    // Diário local: permite restaurar a quantidade se a criação falhar.
    const op = { tipo: 'dividir', origem: id, antes: quantidade(item), n, novo: foundry.utils.randomID() };
    await actor.setFlag(SYSTEM_ID, 'inventarioPilhaPendente', op);
    dados._id = op.novo;
    await actor.createEmbeddedDocuments('Item', [dados], { keepId: true, inventarioOperacao: true });
    await item.update({ 'system.quantidade': op.antes - n }, { inventarioOperacao: true });
    await actor.unsetFlag(SYSTEM_ID, 'inventarioPilhaPendente');
  });
}
export async function juntarPilhas(actor, origemId, destinoId) {
  dono(actor);
  return naFila(actor, () => juntarNaFila(actor, itemDe(actor, origemId), itemDe(actor, destinoId)));
}
async function juntarNaFila(actor, origem, destino) {
    const origemId = origem.id, destinoId = destino.id;
    disponivel(origem); disponivel(destino);
    const plano = planoJuntar(origem, destino);
    await actor.setFlag(SYSTEM_ID, 'inventarioPilhaPendente', { tipo: 'juntar', origem: origemId, destino: destinoId, plano });
    await reconciliarPilha(actor);
}
export async function reconciliarPilha(actor) {
  const op = actor.getFlag(SYSTEM_ID, 'inventarioPilhaPendente');
  if (!op) return;
  if (op.tipo === 'dividir') {
    if (actor.items.has(op.novo)) await actor.items.get(op.origem)?.update({ 'system.quantidade': op.antes - op.n }, { inventarioOperacao: true });
  } else {
    itemDe(actor, op.destino);
    if (op.plano.origem > 0) itemDe(actor, op.origem);
    const origemExiste = actor.items.has(op.origem);
    await actor.updateEmbeddedDocuments('Item', [
      ...(origemExiste ? [{ _id: op.origem, 'system.quantidade': op.plano.origem }] : []),
      { _id: op.destino, 'system.quantidade': op.plano.destino }
    ], { inventarioOperacao: true });
    // Só apaga após confirmar as quantidades; a recuperação também suporta
    // uma interrupção entre a exclusão e a remoção do registro pendente.
    if (op.plano.origem === 0 && origemExiste) await actor.deleteEmbeddedDocuments('Item', [op.origem], { inventarioOperacao: true });
  }
  await actor.unsetFlag(SYSTEM_ID, 'inventarioPilhaPendente');
}

/** Cópia anterior à conversão; IDs dos fragmentos persistem antes da criação. */
export async function migrarInventario(actor) {
  if (!actor.isOwner || !['personagem', 'npc', 'recipiente'].includes(actor.type)) return;
  return naFila(actor, async () => {
    await reconciliarPilha(actor);
    // Escudos antigos ocupavam vestuário. Não escolher uma mão nem eliminar
    // a posição anterior: o jogador decide onde guardar ou como empunhar.
    const escudos = itensDe(actor).filter(i => invDe(i).versao && escudo(i) && !i.getFlag(SYSTEM_ID, 'inventarioTransacao') && (!invDe(i).escudo || invDe(i).pontos?.length || localDe(i).tipo === 'equipado'));
    for (const item of escudos) {
      const mudancas = { 'system.inventario.escudo': true, 'system.inventario.pontos': [], 'system.equipado': false };
      if (localDe(item).tipo === 'equipado') {
        mudancas['system.inventario.legado.localEscudo'] = foundry.utils.deepClone(localDe(item));
        mudancas['system.inventario.local'] = localLimpo({});
      }
      await item.update(mudancas, { inventarioOperacao: true });
    }
    const antigos = itensDe(actor).filter(i => fisico(i) && !invDe(i).versao);
    if (!antigos.length) return;
    let backup = actor.getFlag(SYSTEM_ID, 'inventarioBackupV1');
    const novos = antigos.filter(i => !backup?.itens.some(b => b._id === i.id));
    if (novos.length) {
      backup = foundry.utils.deepClone(backup ?? { data: new Date().toISOString(), itens: [], fragmentos: {} });
      backup.itens.push(...novos.map(i => i.toObject()));
      for (const i of novos) {
        const limite = i._source.system.inventario?.identidade ? limitePilha(i) : presetItem(i).limitePilha;
        backup.fragmentos[i.id] = Array.from({ length: Math.max(0, Math.ceil(quantidade(i) / limite) - 1) }, () => foundry.utils.randomID());
      }
      await actor.setFlag(SYSTEM_ID, 'inventarioBackupV1', backup);
    }
    for (const original of backup.itens) {
      const item = actor.items.get(original._id);
      if (!item || invDe(item).versao) continue;
      const cfg = original.system.inventario?.identidade ? foundry.utils.deepClone(original.system.inventario) : presetItem(original);
      cfg.versao = VERSAO_INVENTARIO;
      cfg.identidade = original._stats?.compendiumSource ?? original.flags?.core?.sourceId ?? `${actor.uuid}.Item.${item.id}`;
      cfg.legado = { equipado: original.system.equipado ?? false, parte: original.system.parte ?? '', cargaBonus: original.system.cargaBonus ?? 0, pilha: original.system.pilha ?? false };
      const max = cfg.limitePilha;
      let restante = quantidade(original) - max;
      for (const id of backup.fragmentos[item.id] ?? []) {
        if (!actor.items.has(id)) {
          const copia = foundry.utils.deepClone(original);
          copia._id = id; copia.system.inventario = cfg; copia.system.quantidade = Math.min(max, restante); copia.system.equipado = false;
          await actor.createEmbeddedDocuments('Item', [copia], { keepId: true, inventarioOperacao: true });
        }
        restante -= max;
      }
      await item.update({ 'system.inventario': cfg, 'system.quantidade': Math.min(max, quantidade(original)), 'system.equipado': false }, { inventarioOperacao: true });
    }
  });
}

export function registrarInventarioSettings() {
  for (const [k, valor] of Object.entries(PONTOS)) game.settings.register(SYSTEM_ID, `inventarioPonto_${k}`, {
    name: `Inventário: espaços em ${ROTULOS[k]}`, scope: 'world', config: true, type: Number, default: valor,
    range: { min: 0, max: 100, step: 1 }, requiresReload: true
  });
}

export function prepararItemNovo(item, data, options) {
  if (!fisico(item) || options.inventarioOperacao) return;
  const cfg = data.system?.inventario?.versao ? foundry.utils.deepClone(data.system.inventario) : presetItem(item);
  cfg.local = localLimpo({}); cfg.empunhada = [];
  cfg.identidade ||= data._stats?.compendiumSource ?? data.flags?.core?.sourceId ?? foundry.utils.randomID();
  if ((data.system?.quantidade ?? 1) > (cfg.limitePilha ?? 1)) cfg.versao = 0;
  item.updateSource({ 'system.inventario': cfg, 'system.equipado': false });
}
export function validarEdicaoInventario(item, changed, options) {
  if (!fisico(item) || options.inventarioOperacao) return;
  disponivel(item);
  if (item.getFlag(SYSTEM_ID, 'inventarioTransacao')) throw Error('Item bloqueado por transferência pendente.');
  const s = changed.system;
  if (!s) return;
  if ('peso' in s) s.peso = Math.round(Number(s.peso) * 100) / 100;
  if (s.quantidade === 0) {
    s.inventario = foundry.utils.mergeObject(s.inventario ?? {}, { local: localLimpo({ tipo: 'separado' }), empunhada: [] }, { inplace: false });
    s.equipado = false;
  }
  const projetado = { id: item.id, type: item.type, system: foundry.utils.mergeObject(item.system.toObject(), s, { inplace: false }) };
  if (quantidade(projetado) > limitePilha(projetado)) throw Error('A quantidade ultrapassa o limite da pilha. Divida ou crie outra pilha.');
  if (!item.actor) return;
  const lista = itensDe(item.actor).map(i => i.id === item.id ? projetado : i);
  if (s.inventario) {
    const erro = validarDestino(lista, projetado, localDe(projetado), contextoRegras(item.actor));
    if (erro) throw Error(erro);
    for (const filho of filhos(lista, item.id)) {
      // Guardado ou separado, o recipiente ainda precisa comportar o conteúdo.
      // Só a verificação de acesso é suspensa para inspecionar seu encaixe.
      const inspecionado = { ...projetado, system: { ...projetado.system, inventario: { ...invDe(projetado), local: { tipo: 'equipado' } } } };
      const erroFilho = validarDestino(lista.map(i => i.id === item.id ? inspecionado : i), filho, localDe(filho), contextoRegras(item.actor));
      if (erroFilho) throw Error(`O conteúdo deixaria de caber: ${erroFilho}`);
    }
  }
  s.equipado = localDe(projetado).tipo === 'equipado';
}
export function validarExclusaoInventario(item, options) {
  if (!fisico(item) || !item.actor || options.inventarioOperacao) return;
  disponivel(item);
  if (filhos(itensDe(item.actor), item.id).length) throw Error('Esvazie o recipiente ou mova o conteúdo para Organizar antes de excluir.');
}
