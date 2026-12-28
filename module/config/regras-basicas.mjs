/**
 * Atributos, dano e defesas, tamanho e carga, categorias de item.
 * Parte do PYRO: todas as tabelas escrevem no mesmo objeto (ver config.mjs).
 */
import { PYRO } from "./base.mjs";

/* -------------------------------------------------------------------------- */
/*  Atributos                                                                 */
/* -------------------------------------------------------------------------- */

PYRO.atributos = {
  for: "PYRO.Atributos.for",
  vig: "PYRO.Atributos.vig",
  des: "PYRO.Atributos.des",
  agi: "PYRO.Atributos.agi",
  int: "PYRO.Atributos.int",
  sab: "PYRO.Atributos.sab",
  pre: "PYRO.Atributos.pre"
};

/** Tabela de Dados (SRD): índice = valor do atributo (1–50). */
PYRO.tabelaDados = [null,
  "1",    "1d2",  "1d4",  "1d6",  "1d8",  "1d10", "1d12", "2d6",  "2d8",  "3d6",
  "2d10", "2d12", "3d8",  "4d6",  "3d10", "5d6",  "4d8",  "3d12", "6d6",  "4d10",
  "5d8",  "7d6",  "4d12", "6d8",  "5d10", "8d6",  "9d6",  "5d12", "6d10", "10d6",
  "8d8",  "7d10", "6d12", "9d8",  "12d6", "8d10", "10d8", "7d12", "14d6", "9d10",
  "8d12", "15d6", "12d8", "10d10","16d6", "9d12", "17d6", "11d10","18d6", "10d12"
];

/* -------------------------------------------------------------------------- */
/*  Dano e defesas                                                            */
/* -------------------------------------------------------------------------- */

PYRO.categoriasDano = {
  fisico: "PYRO.Dano.fisico",
  energetico: "PYRO.Dano.energetico",
  mental: "PYRO.Dano.mental"
};

PYRO.tiposDano = {
  impacto:    { label: "PYRO.Dano.impacto",    categoria: "fisico" },
  cortante:   { label: "PYRO.Dano.cortante",   categoria: "fisico" },
  perfurante: { label: "PYRO.Dano.perfurante", categoria: "fisico" },
  calor:      { label: "PYRO.Dano.calor",      categoria: "energetico" },
  frio:       { label: "PYRO.Dano.frio",       categoria: "energetico" },
  energia:    { label: "PYRO.Dano.energia",    categoria: "energetico" },
  mental:     { label: "PYRO.Dano.mentalTipo", categoria: "mental" }
};

/**
 * Dados base das reações (SRD §5). As faces são do sistema, não da ficha:
 * bloquear é sempre d4 e esquivar sempre d12, e o que muda de personagem para
 * personagem é a quantidade: base + DET, além de equipamento e efeitos.
 */
PYRO.reacoes = {
  bloqueio: { dados: 1, faces: 4 },
  esquiva:  { dados: 1, faces: 12 }
};

/* -------------------------------------------------------------------------- */
/*  Tamanho e carga                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Tamanhos (SRD). Cada linha carrega tudo que o tamanho decide:
 *
 *   token       lado do token em espaços do grid (o mapa usa 1m por espaço).
 *   dadosArma   multiplicador dos dados da arma. Está aqui só como referência:
 *               o sistema não aplica sozinho, quem aplica é quem monta a arma.
 *   alcance     até onde a criatura alcança, em metros, medido do centro do
 *               token. É a base da mira — o dobro disso não pede teste.
 *   vidaPorVig  PV por ponto de VIG antes da DET: PV = VIG x (vidaPorVig + DET).
 *   guardaPorAgi  Guarda por ponto de AGI: quanto menor, mais difícil de pegar.
 *               Guarda = INT + AGI x guardaPorAgi.
 *   multCarga   capacidade de carga = FOR x mult.
 *   exato       [mínimo, máximo] de espaços quando o tamanho não é fechado.
 *               Grande e maiores pedem esse número na ficha; máximo null é
 *               ponta aberta. Nos tamanhos menores o campo não existe.
 *
 * Pequeno e Médio ocupam o mesmo grid, mas têm vida e carga diferentes.
 */
PYRO.tamanhos = {
  minusculo: { label: "PYRO.Tamanhos.minusculo", token: 0.25, dadosArma: 0.25, alcance: 0,  vidaPorVig: 0.25, guardaPorAgi: 5,  multCarga: 0.25 },
  pequenino: { label: "PYRO.Tamanhos.pequenino", token: 0.5,  dadosArma: 0.5,  alcance: 1,  vidaPorVig: 0.5, guardaPorAgi: 3,  multCarga: 0.5 },
  pequeno:   { label: "PYRO.Tamanhos.pequeno",   token: 1,    dadosArma: 1,    alcance: 1,  vidaPorVig: 1, guardaPorAgi: 2,  multCarga: 1 },
  medio:     { label: "PYRO.Tamanhos.medio",     token: 1,    dadosArma: 1,    alcance: 1,  vidaPorVig: 2, guardaPorAgi: 1,  multCarga: 2 },
  grande:    { label: "PYRO.Tamanhos.grande",    token: 2,    dadosArma: 2,    alcance: 2,  vidaPorVig: 4, guardaPorAgi: 0.5,  multCarga: 4, exato: [2, 3] },
  gigante:   { label: "PYRO.Tamanhos.gigante",   token: 4,    dadosArma: 4,    alcance: 4,  vidaPorVig: 8, guardaPorAgi: 0.25, multCarga: 8, exato: [4, 7] },
  massivo:   { label: "PYRO.Tamanhos.massivo",   token: 8,    dadosArma: 8,    alcance: 8,  vidaPorVig: 16, guardaPorAgi: 0, multCarga: 16, exato: [8, 15] },
  colossal:  { label: "PYRO.Tamanhos.colossal",  token: 16,   dadosArma: 16,   alcance: 16, vidaPorVig: 32, guardaPorAgi: 0, multCarga: 32, exato: [16, null] }
};

/**
 * Vantagens que o tamanho dá a quem tenta se esconder, e desvantagens que ele
 * impõe a quem mira nessa criatura (SRD 7.2). Negativo inverte: a criatura
 * grande se esconde com desvantagens e é mais fácil de acertar.
 *
 * Os pequenos têm valor fixo. De Grande para cima vale o lado em espaços
 * menos 1: 2x2 é -1, 3x3 é -2, 4x4 é -3, 8x8 é -7, 16x16 é -15.
 */
PYRO.VANTAGENS_DOS_PEQUENOS = { minusculo: 8, pequenino: 4, pequeno: 2 };

PYRO.vantagensDoTamanho = (tamanho, exato = 0) => {
  if (tamanho in PYRO.VANTAGENS_DOS_PEQUENOS) return PYRO.VANTAGENS_DOS_PEQUENOS[tamanho];
  if (!PYRO.tamanhos[tamanho]?.exato) return 0;
  return -(PYRO.escalaTamanho(tamanho, exato) - 1);
};

/**
 * Degrau de tamanho para o peso de uma arma na mão: Pequeno e Médio usam as
 * mesmas armas (os dois têm dados x1), e cada degrau de diferença custa ou
 * poupa 1 ação (SRD 7.2).
 */
PYRO.DEGRAUS_DE_ARMA = ["minusculo", "pequenino", ["pequeno", "medio"], "grande", "gigante", "massivo", "colossal"];

PYRO.degrauDeArma = tamanho => {
  const i = PYRO.DEGRAUS_DE_ARMA.findIndex(d => (Array.isArray(d) ? d.includes(tamanho) : d === tamanho));
  // Tamanho desconhecido conta como Médio, que é o padrão de toda arma.
  return i < 0 ? PYRO.degrauDeArma("medio") : i;
};

/** Ações a mais (ou a menos) de uma arma pelo tamanho dela frente ao de quem a usa. */
PYRO.acoesPorTamanho = (daArma, doDono) => PYRO.degrauDeArma(daArma) - PYRO.degrauDeArma(doDono);

/** Grande e maiores pedem um lado exato dentro da faixa. */
PYRO.pedeTamanhoExato = tamanho => !!PYRO.tamanhos[tamanho]?.exato;

/** Encaixa o lado exato nos limites de Grande, Enorme, Massivo ou Colossal. */
PYRO.tamanhoExatoNaFaixa = (tamanho, valor) => {
  const faixa = PYRO.tamanhos[tamanho]?.exato;
  if (!faixa) return 0;
  const [min, max] = faixa;
  const n = Math.round(Number(valor)) || min;
  return max === null ? Math.max(min, n) : Math.min(max, Math.max(min, n));
};

/**
 * Espaços que a criatura ocupa no grid. Grande e maiores usam o número
 * exato da raça quando ela tem um; sem número, vale o mínimo do degrau.
 */
PYRO.escalaTamanho = (tamanho, exato = 0) => {
  const cfg = PYRO.tamanhos[tamanho];
  if (!cfg) return 1;
  return cfg.exato && exato ? PYRO.tamanhoExatoNaFaixa(tamanho, exato) : cfg.token;
};

/**
 * Alcance da criatura em metros. Do Grande para cima o alcance é o próprio
 * espaço ocupado, então um colossal de 24 espaços alcança 24m — a tabela
 * fecha assim, e o número exato continua valendo aqui.
 */
PYRO.alcanceTamanho = (tamanho, exato = 0) => {
  const cfg = PYRO.tamanhos[tamanho];
  if (!cfg) return 1;
  return cfg.exato ? PYRO.tamanhoExatoNaFaixa(tamanho, exato) : cfg.alcance;
};

/**
 * Até onde a criatura ataca sem teste de mira: quatro vezes o alcance dela.
 *
 * Um Médio ou Pequeno (alcance 1m) acerta de graça até 4m — adjacente e mais
 * três espaços de distância — e testa de 5m em diante. Um Grande (2m) vai até
 * 8m e testa a partir de 9m.
 *
 * O minúsculo é o caso que a conta explica sozinha: alcance 0 vezes quatro é
 * zero, então ele só bate no próprio quadrado e qualquer coisa a partir de 1m
 * já pede mira.
 */
PYRO.miraLivreDoAlcance = alcance => 4 * Math.max(0, alcance ?? 0);
PYRO.miraLivre = (tamanho, exato = 0) =>
  PYRO.miraLivreDoAlcance(PYRO.alcanceTamanho(tamanho, exato));

/**
 * Ordem padrão das operações de alcance.
 *
 * O alcance de um golpe é uma conta encadeada que começa em zero: cada linha
 * de efeito soma ou multiplica o que veio antes, na ordem escrita. O que o
 * próprio item vale (o alcance da arma, o traço da técnica, o escalonamento
 * da magia) também é uma parcela dessa conta, e entra na ordem 2 — sobra
 * espaço para uma linha somar antes dele (ordem 0 e 1) e para outra
 * multiplicar o total depois (3 em diante).
 *
 * O alcance do próprio corpo entra antes de tudo, na ordem 0: o braço já está
 * lá quando a arma chega.
 */
PYRO.ORDEM_CORPO = 0;
PYRO.ORDEM_BASE = 2;

/**
 * Quanto o PV precisa acompanhar quando o tamanho muda. Vida por VIG é o
 * único número da tabela que mexe num recurso, então trocar de médio para
 * enorme multiplica o PV atual na mesma razão do máximo: na DET 1, de 3 para
 * 9 por VIG, quem estava com 1 de 3 fica com 3 de 9.
 */
PYRO.razaoVida = (de, para, det = 1, exatoDe = 0, exatoPara = 0) => {
  const antes = PYRO.vidaPorVigTamanho(de, exatoDe);
  const depois = PYRO.vidaPorVigTamanho(para, exatoPara);
  if (!antes || !depois) return 1;
  const d = Number(det) || 0;
  return (depois + d) / (antes + d);
};

/** Escalas mecânicas usam o lado da ficha, nunca a largura visual do token. */
/** Guarda por ponto de AGI do tamanho: 1 no Médio, mais nos menores, menos nos maiores. */
PYRO.guardaPorAgiTamanho = tamanho => PYRO.tamanhos[tamanho]?.guardaPorAgi ?? 1;

PYRO.vidaPorVigTamanho = (tamanho, exato = 0) => {
  const cfg = PYRO.tamanhos[tamanho];
  return cfg?.exato ? 2 * PYRO.tamanhoExatoNaFaixa(tamanho, exato) : (cfg?.vidaPorVig ?? 2);
};
PYRO.dadosArmaTamanho = (tamanho, exato = 0) => {
  const cfg = PYRO.tamanhos[tamanho];
  return cfg?.exato ? PYRO.tamanhoExatoNaFaixa(tamanho, exato) : (cfg?.dadosArma ?? 1);
};

PYRO.partesCorpo = {
  cabeca: "PYRO.Partes.cabeca",
  peitoral: "PYRO.Partes.peitoral",
  costas: "PYRO.Partes.costas",
  cintura: "PYRO.Partes.cintura",
  pescoco: "PYRO.Partes.pescoco",
  aneis: "PYRO.Partes.aneis",
  maos: "PYRO.Partes.maos",
  pes: "PYRO.Partes.pes"
};

/**
 * Armaduras (SRD 7.5).
 *
 *   tipos       o peso de armadura de cada tipo de peça. A peça Bruta pesa
 *               sempre como a Leve.
 *   categorias  do conjunto, pela soma do peso das peças e dos escudos
 *               equipados. `ate` é o teto da faixa.
 *                 eficienciaAgi     quanto da Guarda AGI sobra (e da Guarda
 *                                   que o descanso devolve).
 *                 multiplicadorDef  por quanto a DEF das peças vira Guarda.
 *                 movimento         a conta do Mover (ver movimentoDoConjunto).
 *                 desvantagens      nos testes de AGI, de DES e de Furtividade.
 *   regiaoDaParte  a região que a peça de cada parte protege com a Defesa
 *               local. A Defesa geral vale no corpo todo.
 *   contaEscudoEmpunhado  o escudo equipado entra no peso e na DEF do
 *               conjunto (SRD 7.5). O de pulso é vestido nas mãos e entra
 *               como qualquer peça.
 */
PYRO.armadura = {
  tipos: {
    bruta:       { label: "PYRO.Armadura.Tipo.bruta",       peso: 3 },
    ultraleve:   { label: "PYRO.Armadura.Tipo.ultraleve",   peso: 2 },
    leve:        { label: "PYRO.Armadura.Tipo.leve",        peso: 3 },
    semileve:    { label: "PYRO.Armadura.Tipo.semileve",    peso: 4 },
    media:       { label: "PYRO.Armadura.Tipo.media",       peso: 5 },
    semipesada:  { label: "PYRO.Armadura.Tipo.semipesada",  peso: 6 },
    pesada:      { label: "PYRO.Armadura.Tipo.pesada",      peso: 7 },
    ultrapesada: { label: "PYRO.Armadura.Tipo.ultrapesada", peso: 9 }
  },
  // O peitoral pesa o dobro das outras peças do mesmo tipo.
  parteEmDobro: "peitoral",
  categorias: {
    leve:        { label: "PYRO.Armadura.Categoria.leve",        ate: 18, eficienciaAgi: 1,    multiplicadorDef: 0, movimento: "metade",         desvantagens: 0 },
    media:       { label: "PYRO.Armadura.Categoria.media",       ate: 30, eficienciaAgi: 0.75, multiplicadorDef: 1, movimento: "metade",         desvantagens: 1 },
    pesada:      { label: "PYRO.Armadura.Categoria.pesada",      ate: 42, eficienciaAgi: 0.5,  multiplicadorDef: 2, movimento: "tresOitavos",    desvantagens: 2 },
    ultrapesada: { label: "PYRO.Armadura.Categoria.ultrapesada", ate: Infinity, eficienciaAgi: 0,    multiplicadorDef: 5, movimento: "menorPorQuatro", desvantagens: 3 }
  },
  regioes: ["cabeca", "torso", "bracos", "pernas"],
  regiaoPadrao: "torso",
  regiaoDaParte: { cabeca: "cabeca", peitoral: "torso", maos: "bracos", pes: "pernas" },
  regiaoDoGolpe: {
    cabeca: "cabeca", torso: "torso", bracoDireito: "bracos", bracoEsquerdo: "bracos",
    pernaDireita: "pernas", pernaEsquerda: "pernas"
  },
  atributosPenalizados: ["agi", "des"],
  contaEscudoEmpunhado: true
};

/** Munição é presa ao corpo em poucos lugares. */
PYRO.partesMunicao = ["costas", "cintura"];

/* -------------------------------------------------------------------------- */
/*  Categorias de item                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Sabores de equipamento. Todos compartilham parte do corpo, defesas e peso;
 * o que muda é o que cada um faz além disso — mochila carrega mais, item
 * arcano barateia mana.
 */
PYRO.categoriasEquipamento = {
  equipamento: "PYRO.CatItem.equipamento",
  artefato:    "PYRO.CatItem.artefato",
  arcano:      "PYRO.CatItem.arcano",
  mochila:     "PYRO.CatItem.mochila"
};

/**
 * Baldes do inventário, na ordem em que aparecem na ficha.
 *
 * Cada balde sabe filtrar o que lhe pertence e criar um item novo já
 * classificado, então a aba, o botão de criar e as pastas do compêndio saem
 * todos daqui. Munição e consumível são o mesmo tipo de item separados por uma
 * marcação; artefato, arcano e mochila são equipamento com categoria própria.
 */
PYRO.categoriasItem = {
  equipamento: { rotulo: "PYRO.CatItem.equipamento", secao: "PYRO.Secao.equipamentos", tipo: "equipamento", categoria: "equipamento" },
  arma:        { rotulo: "PYRO.CatItem.arma",        secao: "PYRO.Secao.armas",        tipo: "arma" },
  municao:     { rotulo: "PYRO.CatItem.municao",     secao: "PYRO.Secao.municoes",     tipo: "consumivel", municao: true },
  artefato:    { rotulo: "PYRO.CatItem.artefato",    secao: "PYRO.Secao.artefatos",    tipo: "equipamento", categoria: "artefato" },
  arcano:      { rotulo: "PYRO.CatItem.arcano",      secao: "PYRO.Secao.arcanos",      tipo: "equipamento", categoria: "arcano" },
  mochila:     { rotulo: "PYRO.CatItem.mochila",     secao: "PYRO.Secao.mochilas",     tipo: "equipamento", categoria: "mochila" },
  consumivel:  { rotulo: "PYRO.CatItem.consumivel",  secao: "PYRO.Secao.consumiveis",  tipo: "consumivel", municao: false }
};

/** O item cai neste balde do inventário? */
PYRO.itemNaCategoria = (item, chave) => {
  const cfg = PYRO.categoriasItem[chave];
  if (!cfg || item.type !== cfg.tipo) return false;
  if (cfg.municao !== undefined) return !!item.system.municao === cfg.municao;
  if (cfg.categoria !== undefined) return item.system.categoria === cfg.categoria;
  return true;
};
