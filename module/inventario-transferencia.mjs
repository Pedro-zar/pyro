import { SYSTEM_ID, souMestreAtivo } from './sistema.mjs';
import { fisico, grupoDe, validarDestino } from './inventario-regras.mjs';
import { contextoRegras } from './inventario.mjs';

// O Foundry pode acrescentar defaults e metadados. Todos os dados enviados,
// porém, devem existir na cópia antes que se remova qualquer item de origem.
function diferencaDados(esperado, recebido, caminho = 'item') {
  if (Array.isArray(esperado)) {
    if (!Array.isArray(recebido) || esperado.length !== recebido.length) return caminho;
    for (let n = 0; n < esperado.length; n++) {
      const diferenca = diferencaDados(esperado[n], recebido[n], `${caminho}[${n}]`);
      if (diferenca) return diferenca;
    }
    return null;
  }
  if (esperado && typeof esperado === 'object') {
    if (recebido == null) return caminho;
    for (const [k, v] of Object.entries(esperado)) {
      if (k === '_stats') continue;
      const diferenca = diferencaDados(v, recebido[k], `${caminho}.${k}`);
      if (diferenca) return diferenca;
    }
    return null;
  }
  return esperado === recebido ? null : caminho;
}
function dadosConferiveis(d) {
  const system = foundry.utils.deepClone(d.system);
  // ArmaData não possui este campo legado. O Foundry o descarta na criação;
  // o equipamento de armas é definido por inventario.local/empunhada.
  if (d.type === 'arma') delete system.equipado;
  return { name: d.name, type: d.type, img: d.img, system, flags: d.flags ?? {}, effects: (d.effects ?? []).map(({ _id, _stats, ...e }) => e) };
}
function dadosTransferidos(original, op, destino) {
  const remapear = valor => {
    if (typeof valor === 'string') {
      if (op.mapa[valor]) return op.mapa[valor];
      for (const [id, novo] of Object.entries(op.mapa)) {
        const uuid = `${op.origem}.Item.${id}`;
        if (valor === uuid || valor.startsWith(`${uuid}.`)) return `${destino.uuid}.Item.${novo}${valor.slice(uuid.length)}`;
      }
      return valor;
    }
    if (Array.isArray(valor)) return valor.map(remapear);
    if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, remapear(v)]));
    return valor;
  };
  const d = remapear(foundry.utils.deepClone(original));
  d._id = op.mapa[original._id];
  d.flags ??= {}; d.flags[SYSTEM_ID] ??= {};
  d.flags[SYSTEM_ID].inventarioTransacao = op.id; d.flags[SYSTEM_ID].inventarioRecebendo = true;
  const inv = d.system.inventario;
  inv.empunhada = [];
  if (original._id === op.raiz) inv.local = { tipo: destino.type === 'recipiente' ? 'equipado' : 'organizar', recipiente: '', ponto: 'costas', linha: 0, coluna: 0, girado: false, maos: [], ...op.local };
  if (original.system.inventario.arma && !op.mapa[original.system.inventario.arma]) inv.arma = '';
  inv.armas = (original.system.inventario.armas ?? []).filter(id => op.mapa[id]).map(id => op.mapa[id]);
  if (d.type === 'arma') delete d.system.equipado;
  else d.system.equipado = inv.local.tipo === 'equipado';
  return d;
}
function conferirEncaixe(destino, op) {
  if (!op.local) return; // Recolher sem posição escolhida vai para Organizar.
  const copias = op.originais.map(d => dadosTransferidos(d, op, destino));
  const ids = new Set(Object.values(op.mapa));
  const lista = [...destino.items].filter(i => !ids.has(i.id)).concat(copias);
  const raiz = copias.find(i => i._id === op.mapa[op.raiz]);
  const erro = validarDestino(lista, raiz, raiz.system.inventario.local, contextoRegras(destino));
  if (erro) throw Error(erro);
}

/** Etapas persistentes e idempotentes; adaptador permite simular falhas nos testes. */
export async function concluirTransferencia(op, api) {
  if (op.estado === 'concluida') return op;
  if (op.estado !== 'removida') {
    await api.bloquear(op);
    await api.criarFaltantes(op);
    await api.conferirDestino(op);
    op.estado = 'copiada'; await api.salvar(op);
    await api.excluirOrigem(op);
    op.estado = 'removida'; await api.salvar(op);
  }
  await api.liberarDestino(op);
  op.estado = 'concluida'; await api.salvar(op);
  return op;
}

const canal = `system.${SYSTEM_ID}`;
const aguardando = new Map();
let fila = Promise.resolve();
const mestre = () => game.users.activeGM;
const pode = (actor, user, nivel = 'OWNER') => actor?.testUserPermission(user, nivel);
async function pastaItensDeCena() {
  return game.folders.find(f => f.type === 'Actor' && f.name === 'Itens de cena')
    ?? await Folder.create({ name: 'Itens de cena', type: 'Actor', sorting: 'a' });
}
function operacoesDoMundo() {
  const atores = [...game.actors, ...[...game.scenes].flatMap(s => [...s.tokens].filter(t => !t.actorLink).map(t => t.actor).filter(Boolean))];
  return atores.flatMap(a => Object.values(a.getFlag(SYSTEM_ID, 'inventarioTransferencias') ?? {}));
}
async function organizarRecipientesDeCena() {
  if (!souMestreAtivo()) return;
  const operacoes = operacoesDoMundo();
  const recipientes = game.actors.filter(a => a.type === 'recipiente' && (
    a.getFlag(SYSTEM_ID, 'inventarioItemDeCena') || operacoes.some(op => op.destino === a.uuid || op.origem === a.uuid)
  ));
  if (!recipientes.length) return;
  const pasta = await pastaItensDeCena();
  for (const actor of recipientes) {
    if (actor.folder?.id !== pasta.id) await actor.update({ folder: pasta.id });
    if (!actor.getFlag(SYSTEM_ID, 'inventarioItemDeCena')) await actor.setFlag(SYSTEM_ID, 'inventarioItemDeCena', true);
    // Inclui documentos com quantidade zero: continuam sendo itens de reposição.
    // Nunca limpar o token no intervalo entre copiar e concluir a transferência.
    if (actor.items.size || actor.getFlag(SYSTEM_ID, 'inventarioPilhaPendente') || operacoes.some(op => op.estado !== 'concluida' && (op.origem === actor.uuid || op.destino === actor.uuid))) continue;
    for (const cena of game.scenes) {
      const ids = cena.tokens.filter(t => t.actorLink && t.actorId === actor.id).map(t => t.id);
      if (!ids.length) continue;
      if (actor.items.size || !souMestreAtivo()) break;
      await cena.deleteEmbeddedDocuments('Token', ids);
    }
  }
}
function agendarLimpezaDeCena() {
  if (!souMestreAtivo()) return;
  fila = fila.catch(() => {}).then(organizarRecipientesDeCena).catch(e => {
    console.error('PYRO | Limpeza de itens de cena', e);
    ui.notifications.warn('Os itens foram preservados, mas não foi possível limpar os tokens vazios. A limpeza será tentada novamente ao recarregar.');
  });
}
const recuperacoes = new Map();
function recuperarAutomaticamente(origem, op) {
  if (!souMestreAtivo()) return;
  const chave = `${origem.uuid}:${op.id}`;
  const estado = recuperacoes.get(chave) ?? { tentativas: 0, timer: null };
  if (estado.timer || estado.tentativas >= 2) return;
  estado.tentativas++;
  estado.timer = setTimeout(() => {
    estado.timer = null;
    if (!souMestreAtivo()) return;
    fila = fila.catch(() => {}).then(async () => {
      const atual = origem.getFlag(SYSTEM_ID, 'inventarioTransferencias')?.[op.id];
      if (!atual || atual.estado === 'concluida') { recuperacoes.delete(chave); return; }
      try { await retomarTransferencia(origem, atual); recuperacoes.delete(chave); }
      catch (e) { if (estado.tentativas >= 2) ui.notifications.warn(`Não foi possível recuperar a transferência automaticamente: ${e.message}`); }
    });
  }, estado.tentativas === 1 ? 1500 : 5000);
  recuperacoes.set(chave, estado);
}
export function recuperarInventariosPendentes() {
  if (!souMestreAtivo()) return;
  agendarLimpezaDeCena();
  const atores = [...game.actors, ...[...game.scenes].flatMap(s => [...s.tokens].filter(t => !t.actorLink).map(t => t.actor).filter(Boolean))];
  for (const actor of atores) for (const op of Object.values(actor.getFlag(SYSTEM_ID, 'inventarioTransferencias') ?? {})) if (op.estado !== 'concluida') recuperarAutomaticamente(actor, op);
}

export async function executarPedidoTransferencia(pedido) {
  if (!souMestreAtivo()) throw Error('Somente o mestre ativo coordena transferências.');
  const user = game.users.get(pedido.usuario);
  if (!user?.active) throw Error('Usuário não conectado.');
  const origem = await fromUuid(pedido.origem);
  if (origem?.documentName !== 'Actor') throw Error('Origem inválida.');
  if (!pode(origem, user) && !(origem.type === 'recipiente' && pode(origem, user, 'OBSERVER'))) throw Error('Sem permissão sobre o recipiente de origem.');
  const anteriores = origem.getFlag(SYSTEM_ID, 'inventarioTransferencias') ?? {};
  if (anteriores[pedido.id]) {
    if (anteriores[pedido.id].usuario !== user.id) throw Error('Esta operação pertence a outro usuário.');
    return retomarTransferencia(origem, anteriores[pedido.id]);
  }
  const item = origem.items.get(pedido.item);
  if (!item || !fisico(item)) throw Error('Este item já foi transferido ou não existe.');
  if (origem.getFlag(SYSTEM_ID, 'inventarioPilhaPendente')) throw Error('Reconcilie a operação de pilha antes de transferir.');
  const grupo = grupoDe([...origem.items], item.id);
  if (grupo.some(i => i.getFlag(SYSTEM_ID, 'inventarioTransacao'))) throw Error('Há uma transferência pendente neste conjunto.');
  let destino;
  if (pedido.cena) {
    if (!pode(origem, user)) throw Error('Somente o dono pode colocar seus itens na cena.');
    const cena = game.scenes.get(pedido.cena);
    if (!cena) throw Error('Cena não encontrada.');
    const pasta = await pastaItensDeCena();
    destino = await Actor.create({ name: item.name, type: 'recipiente', img: item.img,
      folder: pasta.id, flags: { [SYSTEM_ID]: { inventarioItemDeCena: true } },
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
      prototypeToken: { name: item.name, actorLink: true, texture: { src: item.img }, width: 1, height: 1 }
    });
    const token = await destino.getTokenDocument({ x: Math.max(0, Number(pedido.x) || 0), y: Math.max(0, Number(pedido.y) || 0) });
    try { await cena.createEmbeddedDocuments('Token', [token.toObject()]); }
    catch (e) { await destino.delete(); throw e; }
  } else {
    destino = await fromUuid(pedido.destino);
    if (destino?.documentName !== 'Actor' || !['personagem', 'npc', 'recipiente'].includes(destino.type) || !pode(destino, user)) throw Error('Sem permissão sobre o destino.');
  }
  if (origem.uuid === destino.uuid) throw Error('Use Mover para reorganizar no mesmo inventário.');
  if (destino.getFlag(SYSTEM_ID, 'inventarioPilhaPendente')) throw Error('Reconcilie a operação de pilha no destino.');
  const mapa = Object.fromEntries(grupo.map(i => [i.id, foundry.utils.randomID()]));
  const op = { id: pedido.id, usuario: user.id, origem: origem.uuid, destino: destino.uuid, estado: 'preparada', originais: grupo.map(i => i.toObject()), mapa, raiz: item.id };
  if (pedido.local && !pedido.cena) op.local = foundry.utils.deepClone(pedido.local);
  conferirEncaixe(destino, op);
  await origem.setFlag(SYSTEM_ID, `inventarioTransferencias.${op.id}`, op);
  return retomarTransferencia(origem, op);
}

export async function retomarTransferencia(origem, op) {
  if (op.estado === 'concluida') return op;
  const destino = await fromUuid(op.destino);
  if (!destino) throw Error('Destino ausente. O diário e a cópia original foram preservados.');
  const dados = original => dadosTransferidos(original, op, destino);
  const conferirOrigem = () => {
    for (const original of op.originais) {
      const atual = origem.items.get(original._id);
      if (!atual && op.estado === 'preparada') throw Error('Um item da origem não está mais disponível.');
      const diferenca = atual && diferencaDados(dadosConferiveis(original), dadosConferiveis(atual.toObject()));
      if (diferenca) throw Error(`O item ${original.name} mudou durante a transferência (${diferenca}). Origem preservada para reconciliação.`);
    }
  };
  try {
    return await concluirTransferencia(op, {
      bloquear: async () => {
        conferirOrigem();
        const ids = op.originais.map(i => i._id).filter(id => origem.items.has(id));
        await origem.updateEmbeddedDocuments('Item', ids.map(_id => ({ _id, [`flags.${SYSTEM_ID}.inventarioTransacao`]: op.id })), { inventarioOperacao: true });
      },
      criarFaltantes: async () => {
        conferirEncaixe(destino, op);
        const faltantes = op.originais.filter(i => !destino.items.has(op.mapa[i._id])).map(dados);
        if (faltantes.length) await destino.createEmbeddedDocuments('Item', faltantes, { keepId: true, inventarioOperacao: true });
      },
      conferirDestino: async () => {
        for (const original of op.originais) {
          const copia = destino.items.get(op.mapa[original._id]);
          const diferenca = copia ? diferencaDados(dadosConferiveis(dados(original)), dadosConferiveis(copia.toObject())) : 'documento ausente';
          if (diferenca) throw Error(`A cópia de ${original.name} não confere (${diferenca}). Origem preservada.`);
        }
      },
      salvar: async atual => {
        await origem.setFlag(SYSTEM_ID, `inventarioTransferencias.${op.id}`, atual);
        if (atual.estado === 'concluida') agendarLimpezaDeCena();
      },
      excluirOrigem: async () => {
        conferirEncaixe(destino, op);
        conferirOrigem();
        const ids = op.originais.map(i => i._id).filter(id => origem.items.has(id));
        if (ids.length) await origem.deleteEmbeddedDocuments('Item', ids, { inventarioOperacao: true });
        const vinculos = [...origem.items].filter(i => op.mapa[i.system.inventario?.arma] || i.system.inventario?.armas?.some(id => op.mapa[id]));
        if (vinculos.length) await origem.updateEmbeddedDocuments('Item', vinculos.map(i => ({ _id: i.id, 'system.inventario.arma': op.mapa[i.system.inventario.arma] ? '' : i.system.inventario.arma, 'system.inventario.armas': (i.system.inventario.armas ?? []).filter(id => !op.mapa[id]) })), { inventarioOperacao: true });
      },
      liberarDestino: async () => {
        await destino.updateEmbeddedDocuments('Item', Object.values(op.mapa).filter(id => destino.items.has(id)).map(_id => ({ _id, [`flags.${SYSTEM_ID}.-=inventarioTransacao`]: null, [`flags.${SYSTEM_ID}.-=inventarioRecebendo`]: null })), { inventarioOperacao: true });
      }
    });
  } catch (e) {
    op.erro = e.message;
    await origem.setFlag(SYSTEM_ID, `inventarioTransferencias.${op.id}`, op);
    recuperarAutomaticamente(origem, op);
    throw Error(`Transferência pendente: ${e.message} A recuperação automática fará até duas tentativas.`);
  }
}

async function reconciliarPendentes() {
  if (!souMestreAtivo()) throw Error('O mestre ativo deve reconciliar as transferências.');
  // DocumentCollection é iterável, mas não implementa Array.flatMap.
  const atores = [...game.actors, ...[...game.scenes].flatMap(s => [...s.tokens].filter(t => !t.actorLink).map(t => t.actor).filter(Boolean))];
  for (const actor of atores) for (const op of Object.values(actor.getFlag(SYSTEM_ID, 'inventarioTransferencias') ?? {})) {
    if (op.estado !== 'concluida') await retomarTransferencia(actor, op);
  }
}
export function reconciliarTransferencias() {
  const p = fila.catch(() => {}).then(reconciliarPendentes); fila = p; return p;
}
export function pedirTransferencia(origem, item, { destino, cena, x, y, local } = {}) {
  if (!mestre()) return Promise.reject(Error('É necessário um mestre conectado para transferir itens.'));
  const pedido = { id: foundry.utils.randomID(), usuario: game.user.id, origem: origem.uuid, item, destino: destino?.uuid, cena: cena?.id, x, y, local };
  if (souMestreAtivo()) {
    const p = fila.catch(() => {}).then(() => executarPedidoTransferencia(pedido)); fila = p; return p;
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { aguardando.delete(pedido.id); reject(Error('Sem resposta do mestre. Confira o inventário antes de tentar novamente.')); }, 30000);
    aguardando.set(pedido.id, { resolve, reject, timer });
    game.socket.emit(canal, { tipo: 'inventarioPedido', pedido });
  });
}
export function registrarTransferencias() {
  Hooks.on('userConnected', () => setTimeout(recuperarInventariosPendentes, 1000));
  Hooks.on('deleteItem', item => { if (item.parent?.type === 'recipiente') agendarLimpezaDeCena(); });
  game.socket.on(canal, mensagem => {
    if (mensagem?.tipo === 'inventarioResposta' && mensagem.usuario === game.user.id) {
      const a = aguardando.get(mensagem.id); if (!a) return;
      clearTimeout(a.timer); aguardando.delete(mensagem.id);
      mensagem.erro ? a.reject(Error(mensagem.erro)) : a.resolve();
    }
    if (mensagem?.tipo !== 'inventarioPedido' || !souMestreAtivo()) return;
    const pedido = mensagem.pedido;
    if (!pedido || typeof pedido.id !== 'string' || !/^[A-Za-z0-9]{16}$/.test(pedido.id)) return;
    fila = fila.catch(() => {}).then(async () => {
      let erro;
      try { await executarPedidoTransferencia(pedido); } catch (e) { erro = e.message; }
      game.socket.emit(canal, { tipo: 'inventarioResposta', id: pedido.id, usuario: pedido.usuario, erro });
    });
  });
}
