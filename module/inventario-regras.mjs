/** Regras puras do inventário: também executadas pelos testes fora do Foundry. */
export const VERSAO_INVENTARIO = 1;
export const PONTOS = { cabeca: 1, peitoral: 1, costas: 1, cintura: 2, pescoco: 1, aneis: 10, maos: 2, pes: 1 };
export const ROTULOS = { cabeca: 'Cabeça', peitoral: 'Peitoral', costas: 'Costas', cintura: 'Cintura', pescoco: 'Pescoço', aneis: 'Anéis', maos: 'Mãos (vestuário)', pes: 'Pés' };
export const PRESETS = {
  bolsa: { nome: 'Bolsa de cintura', linhas: 2, colunas: 3, pontos: ['cintura'] },
  saco: { nome: 'Saco de viagem', linhas: 3, colunas: 3, pontos: ['cintura', 'costas'] },
  mochila: { nome: 'Mochila comum', linhas: 4, colunas: 5, pontos: ['costas'] },
  carga: { nome: 'Mochila de carga', linhas: 4, colunas: 8, pontos: ['costas'] },
  dimensional: { nome: 'Bolsa dimensional', linhas: 4, colunas: 5, pontos: ['cintura', 'costas'] },
  aljava: { nome: 'Aljava', linhas: 4, colunas: 2, pontos: ['cintura', 'costas'], forneceMunicao: true },
  bainha: { nome: 'Bainha', linhas: 0, colunas: 0, pontos: ['cintura', 'costas'], suporte: true }
};
export const idDe = i => i.id ?? i._id;
export const fisico = i => ['arma', 'equipamento', 'consumivel'].includes(i.type) && !i.system?.desarmado;
export const invDe = i => i.system?.inventario ?? {};
export const escudo = i => i.type === 'equipamento' && (invDe(i).escudo || /^escudo\b/i.test(i.name?.trim() ?? ''));
export const aceitaBainha = i => fisico(i) && (i.type === 'arma' || escudo(i));
export const localDe = i => invDe(i).local ?? { tipo: 'organizar' };
export const quantidade = i => Math.max(0, Number(i.system?.quantidade ?? 1));
/**
 * O item pode ter meia unidade ou um quarto? Só o artefato, que é coisa de
 * guardar e trocar (uma pedra espiritual partida). O que se usa, se veste ou
 * se empunha é contado inteiro.
 */
export const aceitaFracao = i => i?.type === 'equipamento' && i.system?.categoria === 'artefato';
/** De quanto em quanto a quantidade do item anda. */
export const passoDaQuantidade = i => (aceitaFracao(i) ? 0.25 : 1);
export const filhos = (itens, id) => itens.filter(i => ['grade', 'suporte'].includes(localDe(i).tipo) && localDe(i).recipiente === id);
export function grupoDe(itens, id, vistos = new Set()) {
  if (vistos.has(id)) throw Error('Vínculo circular entre recipientes.');
  vistos.add(id);
  const raiz = itens.find(i => idDe(i) === id);
  if (!raiz) throw Error('Item não encontrado.');
  return [raiz, ...filhos(itens, id).flatMap(i => grupoDe(itens, idDe(i), vistos))];
}
export function carregado(i, itens, vistos = new Set()) {
  if (Object.values(i.flags ?? {}).some(f => f?.inventarioRecebendo)) return false;
  const id = idDe(i);
  if (vistos.has(id)) return false;
  vistos.add(id);
  const l = localDe(i);
  if (l.tipo === 'separado') return false;
  if (['grade', 'suporte'].includes(l.tipo) && l.recipiente && l.recipiente !== 'pessoal') {
    const pai = itens.find(x => idDe(x) === l.recipiente);
    return pai ? carregado(pai, itens, vistos) : true;
  }
  return true;
}
export function equipado(i, itens = []) {
  if (!fisico(i)) return !!i.system?.equipado;
  if (!carregado(i, itens) || !quantidade(i)) return false;
  if (localDe(i).tipo === 'equipado' && !escudo(i)) return true;
  const empunhada = invDe(i).empunhada ?? [];
  return empunhada.length > 0 && (!i.actor || empunhada.every(id => maosDoAtor(i.actor).some(m => m.id === id)));
}
/** Acesso à munição não ativa os efeitos passivos de um item guardado. */
export function municaoDisponivel(i, itens) {
  if (!i.system?.municao || !quantidade(i) || !carregado(i, itens)) return false;
  if (equipado(i, itens)) return true;
  const l = localDe(i);
  if (l.tipo !== 'grade') return false;
  const pai = itens.find(x => idDe(x) === l.recipiente);
  return !!pai && localDe(pai).tipo === 'equipado' && invDe(pai).forneceMunicao === true;
}
export const armasDaBainha = i => [...new Set([...(invDe(i).armas ?? []), invDe(i).arma].filter(Boolean))];
export function maosDoAtor(ator) {
  const total = Math.max(0, Math.floor(Number(ator.system.maos ?? 2)));
  const cfg = ator.system.inventario ?? {};
  const lados = [['direita', Math.ceil(total / 2) + (cfg.maosDireitas ?? 0), 0], ['esquerda', Math.floor(total / 2) + (cfg.maosEsquerdas ?? 0), 1]];
  return lados.flatMap(([lado, n, offset]) => Array.from({length: Math.max(0, Math.floor(n))}, (_, k) => ({id: k * 2 + offset, lado, nome: 'Mão ' + lado + (k ? ' ' + (k + 1) : '')}))).sort((a,b) => a.id-b.id);
}
export function maosDisponiveis(ator) {
  const itens = [...ator.items];
  const maos = maosDoAtor(ator);
  const ocupadas = new Set(itens.filter(i => fisico(i) && quantidade(i) && carregado(i, itens)).flatMap(i => invDe(i).empunhada ?? []));
  return maos.filter(m => !ocupadas.has(m.id)).length;
}
export function formato(i, girado = localDe(i).girado) {
  const cfg = invDe(i);
  const linhas = Math.max(1, Number(cfg.linhas) || 1);
  const colunas = Math.max(1, Number(cfg.colunas) || 1);
  return girado ? { linhas: colunas, colunas: linhas } : { linhas, colunas };
}
export function cabe(itens, item, local, grade) {
  const f = formato(item, local.girado);
  if (!Number.isInteger(f.linhas) || !Number.isInteger(f.colunas) || f.linhas < 1 || f.colunas < 1) return 'Configure o formato do item primeiro.';
  const { linha, coluna } = local;
  if (![linha, coluna].every(n => Number.isInteger(n) && n >= 0) || linha + f.linhas > grade.linhas || coluna + f.colunas > grade.colunas) return 'O item ultrapassa a grade.';
  for (const outro of itens) {
    if (idDe(outro) === idDe(item) || !quantidade(outro)) continue;
    const l = localDe(outro);
    if (l.tipo !== 'grade' || l.recipiente !== local.recipiente) continue;
    const b = formato(outro);
    if (linha < l.linha + b.linhas && linha + f.linhas > l.linha && coluna < l.coluna + b.colunas && coluna + f.colunas > l.coluna) return 'O espaço já está ocupado.';
  }
  return null;
}
export function capacidades(ator, padrao = PONTOS) {
  const bonus = ator.system?.inventario?.pontos ?? {};
  const racial = [...(ator.items?.contents ?? ator.items ?? [])].filter(i => i.type === 'caminho' && (i.system.ehRacial || i.system.categoria === 'racial'));
  return Object.fromEntries(Object.keys(PONTOS).map(k => [k, Math.max(0, Math.floor((padrao[k] ?? PONTOS[k]) + (k === 'maos' ? maosDoAtor(ator).length - 2 : 0) + (bonus[k] ?? 0) + racial.reduce((n, i) => n + (i.system.pontosInventario?.[k] ?? 0), 0)))]));
}
export function validarDestino(itens, item, local, { pontos = PONTOS, pessoal = { linhas: 2, colunas: 2 }, maos = [{id:0,lado:"direita"},{id:1,lado:"esquerda"}] } = {}) {
  if (!fisico(item)) return 'Este item não usa o inventário físico.';
  if (!['organizar', 'separado', 'grade', 'equipado', 'suporte'].includes(local.tipo)) return 'Destino inválido.';
  if (['organizar', 'separado'].includes(local.tipo)) return null;
  if (!quantidade(item)) return 'Uma pilha vazia deve ficar em Organizar ou Fora da carga.';
  if (local.tipo === 'equipado') {
    if (escudo(item)) return 'Escudos usam empunhadura. Escolha Empunhar e uma mão livre.';
    const cfg = invDe(item);
    if (!(cfg.pontos ?? []).includes(local.ponto)) return 'O item não pode ser equipado nesse ponto.';
    const vagas = cfg.vagas ?? 1;
    const usadas = itens.filter(i => idDe(i) !== idDe(item) && localDe(i).tipo === 'equipado' && localDe(i).ponto === local.ponto);
    if (usadas.reduce((n, i) => n + (invDe(i).vagas ?? 1), vagas) > (pontos[local.ponto] ?? 0)) return 'Não há espaços suficientes nesse ponto.';
    if (local.ponto === 'maos') {
      const pos = local.maos ?? [];
      if (pos.length !== vagas || new Set(pos).size !== pos.length || pos.some(n => !Number.isInteger(n) || !maos.some(m => m.id === n))) return 'Escolha as mãos de vestuário necessárias.';
      if (vagas === 1 && cfg.mao !== 'qualquer' && cfg.mao && !pos.some(id => maos.some(m => m.id === id && m.lado === cfg.mao))) return 'O item exige a mão indicada na configuração.';
      if (vagas === 2 && !['direita','esquerda'].every(lado => pos.some(id => maos.some(m => m.id === id && m.lado === lado)))) return 'Escolha uma mão esquerda e uma direita.';
      if (usadas.some(i => (localDe(i).maos ?? []).some(n => pos.includes(n)))) return 'Essa mão já possui um equipamento.';
    }
    return null;
  }
  if (local.recipiente === idDe(item)) return 'Um item não pode conter a si mesmo.';
  if (grupoDe(itens, idDe(item)).some(i => idDe(i) === local.recipiente)) return 'Não é possível criar um ciclo de recipientes.';
  if (local.tipo === 'grade' && filhos(itens, idDe(item)).length) return 'Esvazie o recipiente antes de guardá-lo em uma grade.';
  if (local.tipo === 'grade' && local.recipiente === 'pessoal') return cabe(itens, item, local, pessoal);
  const pai = itens.find(i => idDe(i) === local.recipiente);
  if (!pai) return 'Recipiente não encontrado.';
  if (Object.values(pai.flags ?? {}).some(f => f?.inventarioTransacao)) return 'O recipiente participa de uma transferência pendente.';
  if (localDe(pai).tipo !== 'equipado') return 'Equipe o recipiente ou suporte para usar seu espaço.';
  const cfg = invDe(pai);
  if (local.tipo === 'suporte') {
    if (!cfg.suporte || !aceitaBainha(item) || !armasDaBainha(pai).includes(idDe(item))) return 'A bainha deve estar vinculada a esta arma ou escudo.';
    if (filhos(itens, idDe(pai)).filter(i => idDe(i) !== idDe(item)).length >= (cfg.limiteArmas ?? 1)) return 'A bainha atingiu seu limite de armas e escudos.';
    return null;
  }
  if (!cfg.recipiente) return 'Este item não possui grade interna.';
  return cabe(itens, item, local, { linhas: cfg.internasLinhas, colunas: cfg.internasColunas });
}
export function pesoTotal(itens) {
  let centesimos = 0;
  for (const item of itens.filter(fisico)) {
    if (!carregado(item, itens)) continue;
    let peso = Math.round(Number(item.system.peso ?? 0) * 100) * quantidade(item);
    let atual = item;
    const vistos = new Set([idDe(item)]);
    while (['grade', 'suporte'].includes(localDe(atual).tipo)) {
      const pai = itens.find(i => idDe(i) === localDe(atual).recipiente);
      if (!pai || vistos.has(idDe(pai))) break;
      vistos.add(idDe(pai));
      peso *= (invDe(pai).multiplicadorPeso ?? 1);
      atual = pai;
    }
    centesimos += peso;
  }
  return Math.round(centesimos) / 100;
}
export function capacidadeCarga(forca, tamanho, lado) {
  const base = { minusculo: .25, pequenino: .5, pequeno: 1, medio: 2 };
  return Math.round(forca * (base[tamanho] ?? (2 * lado)) * 100) / 100;
}
export function limitePilha(item) {
  const cfg = invDe(item);
  return cfg.recipiente || cfg.suporte || cfg.arma ? 1 : Math.max(1, cfg.limitePilha ?? 1);
}
const canonico = v => Array.isArray(v) ? v.map(canonico) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonico(x)])) : v;
export function assinaturaPilha(item) {
  const d = item.toObject ? item.toObject() : structuredClone(item);
  const s = d.system;
  delete s.quantidade; delete s.equipado;
  if (s.inventario) {
    delete s.inventario.local; delete s.inventario.empunhada; delete s.inventario.legado;
  }
  const efeitos = (d.effects ?? []).map(e => { const c = { ...e }; delete c._id; delete c._stats; return c; });
  return JSON.stringify(canonico({ type: d.type, name: d.name, img: d.img, system: s, effects: efeitos }));
}
export function planoJuntar(origem, destino) {
  if (idDe(origem) === idDe(destino) || limitePilha(origem) <= 1 || assinaturaPilha(origem) !== assinaturaPilha(destino)) throw Error('As pilhas não são compatíveis.');
  const movidos = Math.min(quantidade(origem), limitePilha(destino) - quantidade(destino));
  if (movidos <= 0) throw Error('A pilha de destino está cheia.');
  return { origem: quantidade(origem) - movidos, destino: quantidade(destino) + movidos };
}
export function presetItem(item) {
  const nome = item.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const cfg = { versao: VERSAO_INVENTARIO, linhas: 0, colunas: 0, rotacionavel: true, limitePilha: 1, identidade: '', pontos: [], vagas: 1, mao: 'qualquer', recipiente: false, suporte: false, arma: '', internasLinhas: 0, internasColunas: 0, multiplicadorPeso: 1, local: { tipo: 'organizar', recipiente: '', linha: 0, coluna: 0, girado: false, ponto: '', maos: [] }, empunhada: [] };
  const formas = [['adaga', 1, 2], ['espada curta', 1, 3], ['espada longa', 1, 4], ['claymore', 2, 4], ['capacete', 2, 2], ['botas', 2, 2], ['flecha', 2, 1]];
  const forma = formas.find(([n]) => nome.includes(n));
  if (forma) { cfg.linhas = forma[1]; cfg.colunas = forma[2]; }
  if (nome.includes('flecha')) cfg.limitePilha = 40;
  if (item.system?.parte && ['equipamento', 'consumivel'].includes(item.type) && item.system?.categoria !== 'artefato') cfg.pontos = [item.system.parte];
  if (item.type === 'equipamento' && item.system?.categoria === 'mochila') Object.assign(cfg, { recipiente: true, internasLinhas: 4, internasColunas: 5, pontos: ['costas'] });
  if (nome.includes('aljava')) Object.assign(cfg, { recipiente: true, forneceMunicao: true, internasLinhas: 4, internasColunas: 2, pontos: ['cintura', 'costas'] });
  if (escudo(item)) Object.assign(cfg, { escudo: true, pontos: [] });
  return cfg;
}
