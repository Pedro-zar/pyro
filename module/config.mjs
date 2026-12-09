/**
 * Dados de configuração do PYRO. Tudo que é tabela de regras vive aqui.
 * Raças, recursos e elementos podem ser editados pelo mestre nas
 * configurações do mundo (ver settings.mjs) — por isso são dados puros,
 * sem funções, e reconstruídos no init.
 */
import { caminho } from "./sistema.mjs";

export const PYRO = {};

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
 *   multCarga   capacidade de carga = FOR x mult.
 *   exato       [mínimo, máximo] de espaços quando o tamanho não é fechado.
 *               Grande e maiores pedem esse número na ficha; máximo null é
 *               ponta aberta. Nos tamanhos menores o campo não existe.
 *
 * Pequeno e Médio ocupam o mesmo grid, mas têm vida e carga diferentes.
 */
PYRO.tamanhos = {
  minusculo: { label: "PYRO.Tamanhos.minusculo", token: 0.25, dadosArma: 0.25, alcance: 0,  vidaPorVig: 0.25,  multCarga: 0.25 },
  pequenino: { label: "PYRO.Tamanhos.pequenino", token: 0.5,  dadosArma: 0.5,  alcance: 1,  vidaPorVig: 0.5,  multCarga: 0.5 },
  pequeno:   { label: "PYRO.Tamanhos.pequeno",   token: 1,    dadosArma: 1,    alcance: 1,  vidaPorVig: 1,  multCarga: 1 },
  medio:     { label: "PYRO.Tamanhos.medio",     token: 1,    dadosArma: 1,    alcance: 1,  vidaPorVig: 2,  multCarga: 2 },
  grande:    { label: "PYRO.Tamanhos.grande",    token: 2,    dadosArma: 2,    alcance: 2,  vidaPorVig: 4,  multCarga: 4, exato: [2, 3] },
  gigante:   { label: "PYRO.Tamanhos.gigante",   token: 4,    dadosArma: 4,    alcance: 4,  vidaPorVig: 8, multCarga: 8, exato: [4, 7] },
  massivo:   { label: "PYRO.Tamanhos.massivo",   token: 8,    dadosArma: 8,    alcance: 8,  vidaPorVig: 16, multCarga: 16, exato: [8, 15] },
  colossal:  { label: "PYRO.Tamanhos.colossal",  token: 16,   dadosArma: 16,   alcance: 16, vidaPorVig: 32, multCarga: 32, exato: [16, null] }
};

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

/* -------------------------------------------------------------------------- */
/*  Magia                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Elementos. O dano NÃO escala em dados: a base é o número fixo de dados, e a
 * Intenção multiplica o TOTAL rolado —
 *   dano = floor(base d faces x (1 + porIntencao x (Intenção - 1)))
 * Conferindo com a tabela: fogo 3d6 x N (por 1), água e vento 4d4 x N, mente
 * 1d6 x N, vida 2d8 x N, morte 2d12 x N; gelo 4d8 e terra 3d12 sobem meio
 * multiplicador por Intenção (por 0.5); raio 2d10 um quarto (por 0.25).
 * faces 0 = elemento sem dano padrão (Espaço).
 * grupo = afinidade que libera este elemento (Água e Gelo compartilham).
 */
PYRO.elementosPadrao = {
  fogo:   { label: "PYRO.Elementos.fogo",   grupo: "fogo",       tipoDano: "calor",   base: 3, porIntencao: 1,    faces: 6,  efeito: "PYRO.Elementos.Efeito.fogo" },
  agua:   { label: "PYRO.Elementos.agua",   grupo: "aguaGelo",   tipoDano: "impacto", base: 4, porIntencao: 1,    faces: 4,  efeito: "PYRO.Elementos.Efeito.agua",
            extras: [{ nome: "PYRO.Scaling.Molhado", base: 1, porIntencao: 1, faces: 0 }] },
  gelo:   { label: "PYRO.Elementos.gelo",   grupo: "aguaGelo",   tipoDano: "frio",    base: 4, porIntencao: 0.5,  faces: 8,  efeito: "PYRO.Elementos.Efeito.gelo",
            extras: [{ nome: "PYRO.Scaling.Friagem", base: 1, porIntencao: 1, faces: 0 }] },
  vento:  { label: "PYRO.Elementos.vento",  grupo: "arVento",    tipoDano: "impacto", base: 4, porIntencao: 1,    faces: 4,  efeito: "PYRO.Elementos.Efeito.vento",
            extras: [{ nome: "PYRO.Scaling.Empurrado", base: 1, porIntencao: 1, faces: 0 }] },
  terra:  { label: "PYRO.Elementos.terra",  grupo: "pedraTerra", tipoDano: "impacto", base: 3, porIntencao: 0.5,  faces: 12, efeito: "PYRO.Elementos.Efeito.terra",
            extras: [{ nome: "PYRO.Scaling.DefesaFisica", base: 1, porIntencao: 1, faces: 0 }] },
  raio:   { label: "PYRO.Elementos.raio",   grupo: "raio",       tipoDano: "energia", base: 2, porIntencao: 0.25, faces: 10, efeito: "PYRO.Elementos.Efeito.raio",
            extras: [{ nome: "PYRO.Scaling.Corrente", base: 0.5, porIntencao: 0.5, faces: 0 }] },
  vida:   { label: "PYRO.Elementos.vida",   grupo: "vida",       tipoDano: "cura",    base: 2, porIntencao: 1,    faces: 8,  efeito: "PYRO.Elementos.Efeito.vida" },
  mente:  { label: "PYRO.Elementos.mente",  grupo: "mente",      tipoDano: "mental",  base: 1, porIntencao: 1,    faces: 6,  efeito: "PYRO.Elementos.Efeito.mente",
            extras: [{ nome: "PYRO.Scaling.CondicoesMentais", base: 0, porIntencao: 1, faces: 0 }] },
  morte:  { label: "PYRO.Elementos.morte",  grupo: "morte",      tipoDano: "indefinido", base: 2, porIntencao: 1, faces: 12, efeito: "PYRO.Elementos.Efeito.morte", subjulgar: true },
  espaco: { label: "PYRO.Elementos.espaco", grupo: "espaco",     tipoDano: "",        base: 0, porIntencao: 0,   faces: 0,  efeito: "PYRO.Elementos.Efeito.espaco" }
};

PYRO.elementos = foundry.utils.deepClone(PYRO.elementosPadrao);

/**
 * Afinidades: derivadas dos elementos pelo campo grupo. Um grupo com mais de
 * um elemento vira uma afinidade só (Água/Gelo libera as duas runas).
 * "outro" é texto livre pra elementos customizados da mesa.
 */
PYRO.construirAfinidades = () => {
  const grupos = {};
  for (const [chave, cfg] of Object.entries(PYRO.elementos)) {
    const g = cfg.grupo || chave;
    grupos[g] ??= { rotulos: [], elementos: [] };
    grupos[g].rotulos.push(game.i18n.localize(cfg.label));
    grupos[g].elementos.push(chave);
  }
  const out = {};
  for (const [g, dados] of Object.entries(grupos)) {
    out[g] = { label: dados.rotulos.join("/"), elementos: dados.elementos };
  }
  out.outro = { label: game.i18n.localize("PYRO.Afinidade.outro"), elementos: [] };
  PYRO.afinidades = out;
  return out;
};

PYRO.afinidades = {};

/**
 * Formas da magia (SRD 8.7). Não precisam ser aprendidas: toda forma cujo
 * círculo base cabe no círculo máximo de quem conjura está disponível. Um
 * gesto de forma posto na ficha só personaliza os números da forma de mesma
 * chave, ou cria uma forma nova (ver formasDisponiveis em magia.mjs).
 *
 *   circulo    círculo base. Soma no círculo da magia e nas ações.
 *   scalings   o que a Intenção da forma rende, no formato das runas.
 *   area       a forma que o botão de área põe no mapa, com a medida tirada
 *              do escalonamento de mesmo nome.
 *   amplo      o que o modificador Amplo faz nela (SRD 8.8): raio em volta do
 *              alvo, grossura da linha, raio a mais ou abertura do cone.
 *   dividir    "alvos" soma alvos com dano cheio, "area" reparte a área em
 *              pedaços menores. Sem a chave a forma não se divide (a Aura).
 */
PYRO.formasMagia = {
  projetil: {
    label: "PYRO.Formas.projetil", circulo: 1, amplo: "raioAlvo", dividir: "alvos",
    scalings: [{ nome: "PYRO.Scaling.Alcance", base: 6, porIntencao: 4, faces: 0 }]
  },
  toque: {
    label: "PYRO.Formas.toque", circulo: 1, amplo: "raioAlvo", dividir: "alvos",
    scalings: [{ nome: "PYRO.Scaling.IntencaoExtra", base: 1, porIntencao: 1, faces: 0 }]
  },
  linha: {
    label: "PYRO.Formas.linha", circulo: 2, amplo: "grossura", dividir: "area",
    area: { tipo: "linha", medida: "comprimento" },
    scalings: [{ nome: "PYRO.Scaling.Comprimento", base: 6, porIntencao: 4, faces: 0 }]
  },
  anel: {
    label: "PYRO.Formas.anel", circulo: 2, dividir: "area",
    area: { tipo: "circulo", medida: "raioInterno", soma: "grossura" },
    scalings: [
      { nome: "PYRO.Scaling.RaioInterno", base: 0.5, porIntencao: 1, faces: 0, fracionado: true },
      { nome: "PYRO.Scaling.Grossura", base: 1, porIntencao: 0, faces: 0 }
    ]
  },
  cone: {
    label: "PYRO.Formas.cone", circulo: 3, amplo: "abertura", dividir: "area",
    area: { tipo: "cone", medida: "comprimento" },
    scalings: [{ nome: "PYRO.Scaling.Comprimento", base: 2, porIntencao: 1, faces: 0 }]
  },
  aura: {
    label: "PYRO.Formas.aura", circulo: 3, amplo: "raio",
    area: { tipo: "circulo", medida: "raio", presa: true },
    scalings: [{ nome: "PYRO.Scaling.Raio", base: 1, porIntencao: 1, faces: 0 }]
  },
  esfera: {
    label: "PYRO.Formas.esfera", circulo: 4, amplo: "raio", dividir: "area",
    area: { tipo: "circulo", medida: "raio" },
    scalings: [
      { nome: "PYRO.Scaling.Raio", base: 1, porIntencao: 1, faces: 0 },
      { nome: "PYRO.Scaling.Alcance", base: 6, porIntencao: 2, faces: 0 }
    ]
  },
  imbuir: {
    label: "PYRO.Formas.imbuir", circulo: 2,
    scalings: [{ nome: "PYRO.Scaling.DuracaoSegundos", base: 30, porIntencao: 30, faces: 0 }]
  },
  muro: {
    label: "PYRO.Formas.muro", circulo: 2, dividir: "area",
    area: { tipo: "linha", medida: "comprimento" },
    scalings: [
      { nome: "PYRO.Scaling.Comprimento", base: 3, porIntencao: 2, faces: 0 },
      { nome: "PYRO.Scaling.Alcance", base: 6, porIntencao: 0, faces: 0 }
    ]
  }
};

/**
 * Gestos modificadores (SRD 8.8). Não têm Intenção nem custo próprio: cada
 * uso soma 1 ao círculo da magia, e cada um afeta uma forma escolhida. A
 * regra de cada um mora em calcular (magia.mjs), pela chave.
 *
 * A lista é o padrão do sistema. Modificadores próprios do mestre entram
 * depois, pelas configurações. A regra "trocaTipo" já é entendida pelo
 * cálculo: um modificador com ela troca o dano físico da magia por outro
 * físico escolhido na conjuração (SRD 8.6).
 */
PYRO.modificadoresMagia = {
  dividir:     { label: "PYRO.Modificadores.dividir",     dica: "PYRO.Modificadores.Dica.dividir" },
  amplo:       { label: "PYRO.Modificadores.amplo",       dica: "PYRO.Modificadores.Dica.amplo" },
  persistente: { label: "PYRO.Modificadores.persistente", dica: "PYRO.Modificadores.Dica.persistente" },
  potente:     { label: "PYRO.Modificadores.potente",     dica: "PYRO.Modificadores.Dica.potente" },
  longo:       { label: "PYRO.Modificadores.longo",       dica: "PYRO.Modificadores.Dica.longo" },
  preciso:     { label: "PYRO.Modificadores.preciso",     dica: "PYRO.Modificadores.Dica.preciso" },
  aprimorado:  { label: "PYRO.Modificadores.aprimorado",  dica: "PYRO.Modificadores.Dica.aprimorado" }
};

/** O maior círculo de magia que existe (SRD 8.4). */
PYRO.CIRCULO_MAX = 9;

/** A cada tantos níveis de uma runa, o círculo máximo dela sobe 1 (SRD 8.4). */
PYRO.NIVEIS_POR_CIRCULO = 5;

/** Quanto o Aprimorado soma na DT da magia por uso (SRD 8.8). */
PYRO.ND_POR_APRIMORADO = 5;

/**
 * Intenções que o card entrega em um clique.
 *
 * A chave é o escalonamento (ver chaveVariavel em magia.mjs), e não a runa:
 * qualquer runa que tenha uma Intenção chamada "Molhado" molha o alvo, seja
 * ela do compêndio ou escrita pelo mestre numa runa nova. É o que faz a regra
 * ser da Intenção, e não do elemento.
 *
 *   regra          o que o clique faz (ver aplicarRegraElemental em chat.mjs).
 *   noConjurador   o efeito volta para quem conjurou, e não para o alvo.
 *
 * Intenção que não está aqui vira número no card e a mesa resolve o resto —
 * é o caso do Empurrado do vento e da Corrente do raio.
 */
PYRO.regrasDeIntencao = {
  molhado: { regra: "molhado" },
  friagem: { regra: "friagem" },
  // A terra defende quem a ergueu, e não quem estiver selecionado no clique.
  defesaFisica: { regra: "defesaTerra", noConjurador: true },
  condicoesMentais: { regra: "mental" }
};

/**
 * A única regra que não sai de uma Intenção: o Queimando do fogo conta os 6
 * rolados no dano, e por isso continua presa ao elemento.
 */
PYRO.regraDosSeis = { fogo: { regra: "queimando" } };

/**
 * Condições que um traço de técnica entrega ao alvo, pelo número que ele
 * rendeu. O traço marcado com uma destas regras deixa de ser só um número no
 * card e vira botão, no mesmo bloco que as regras das magias usam.
 *
 * Só regras que se resolvem com uma pilha e um alvo entram aqui: as que
 * pedem a DT da conjuração (a de Mente) precisariam de um número que a
 * técnica não tem.
 */
PYRO.condicoesDeTraco = {
  // O corte do traço é curto: 3 turnos, e não o minuto do Sangramento de
  // outras fontes (a Adaga Serrilhada).
  sangramento: { regra: "sangramento", turnos: 3 },
  // O número do traço é o do teste, e não o do efeito: o botão põe um nível
  // de Atordoado em quem falhou.
  atordoado: { regra: "atordoado", valorFixo: 1 }
};

/**
 * Ícone padrão de cada tipo de item, do conjunto do sistema (ver icons/).
 *
 * O Foundry dá a mesma sacola a tudo que nasce, e uma lista de vinte itens com
 * o mesmo desenho não diz nada.
 */
PYRO.iconePorTipo = {
  arma: "arma", equipamento: "equipamento", consumivel: "consumivel",
  habilidade: "habilidade", tecnica: "tecnica", pericia: "pericia",
  runa: "runa", caminho: "caminho", feitico: "feitico"
};

/**
 * Caminho de um ícone do sistema, pelo nome do arquivo sem extensão. Passa por
 * caminho() porque o Foundry resolve imagem a partir da raiz de dados, e o id
 * do sistema muda entre a mesa e a cópia de desenvolvimento.
 */
PYRO.icone = nome => caminho(`icons/${nome}.svg`);

/** Runas da ficha: elementos (verbais) e gestos de forma (ver PYRO.formasMagia). */
PYRO.tiposRuna = {
  elemento: "PYRO.Runas.elemento",
  forma:    "PYRO.Runas.forma"
};

/** Custo de mana de uma Intenção N: soma triangular N(N+1)/2. */
PYRO.custoIntencao = N => (N * (N + 1)) / 2;

/* -------------------------------------------------------------------------- */
/*  Caminhos e raças                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Os cinco recursos que toda ficha tem. O mestre reescreve as duas fórmulas de
 * cada um nas configurações, e estas são o ponto de partida:
 *
 *   formula      o máximo. [VIDAVIG] é a vida por VIG do tamanho (SRD 2.6),
 *                que é o que separa o PV de um Enorme do de um Médio.
 *   recuperacao  quanto volta a cada cena. [MAX] é o máximo do próprio
 *                recurso, e é assim que a estamina enche inteira.
 *
 * Os efeitos de "PV por VIG" e "Estamina por VIG" e o bônus de máximo somam
 * por fora da fórmula: um efeito não pode sumir porque a mesa reescreveu a
 * conta. Mana e energia ainda podem ser reescritas pelo Caminho que concede o
 * poder, e lá [NVL] é o nível da habilidade apontada (a Conjuração Divina, sem
 * escolha). Os números seguem o SRD 2.6 e 6.1. A energia ainda não tem regra
 * lá: soma a DET como a mana.
 */
PYRO.recursosBasePadrao = {
  pv:       { formula: "[VIG] * ([VIDAVIG] + [DET])", recuperacao: "[VIG]" },
  estamina: { formula: "[VIG] * (3 + [DET])",         recuperacao: "[MAX]" },
  mana:     { formula: "[SAB] * ([NVL] + [DET])",     recuperacao: "[INT] / 2" },
  energia:  { formula: "[PRE] * (4 + [DET])",         recuperacao: "[INT] / 2" },
  vontade:  { formula: "[DET] * 5",                   recuperacao: "" }
};

PYRO.recursosBase = foundry.utils.deepClone(PYRO.recursosBasePadrao);

/**
 * Recursos de raça ou classe, além dos cinco do sistema. As duas fórmulas têm
 * o mesmo sentido das deles, e a de máximo é o ponto de partida do Caminho que
 * concede o recurso, que pode reescrevê-la.
 *
 * A Energia Natural ainda não tem regra no SRD: soma a DET como a energia.
 */
PYRO.recursosCustomPadrao = {
  energiaNatural: {
    label: "PYRO.Recursos.energiaNatural",
    formula: "[SAB] * (4 + [DET])",
    recuperacao: "[INT] / 2"
  }
};

/**
 * De que o ar da região é feito para cada recurso, quando a densidade pesa na
 * recuperação dele. Mana e os recursos de raça respiram a mana do ar, e a
 * energia, a energia. Vida, estamina e vontade são do corpo e da cabeça: a
 * região não mexe nelas.
 */
PYRO.arDoRecurso = chave => {
  if (chave === "energia") return "energia";
  if (chave === "mana" || PYRO.recursosCustom?.[chave]) return "mana";
  return null;
};

PYRO.recursosCustom = foundry.utils.deepClone(PYRO.recursosCustomPadrao);

/** O recurso de raça que dá o selo e o tema natural à ficha (ver tema.mjs). */
PYRO.RECURSO_TEMA_NATURAL = "energiaNatural";

/*
 * Reforço de magia: quem tem o recurso pode gastá-lo junto da conjuração,
 * na mesma quantidade da mana, e os números da magia saem como se a
 * Intenção fosse multiplicada pelo fator.
 */
PYRO.reforcoDeMagia = { recurso: "energiaNatural", fator: 2 };

/* -------------------------------------------------------------------------- */
/*  Sentidos espirituais                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Sentidos que percebem o mundo pela mana ou pela energia no ar, e não pela
 * luz — o cego que sente onde estão as coisas porque o ar em volta delas
 * carrega mana.
 *
 * Por isso o sentido revela todo mundo dentro do alcance, e o que muda é a
 * leitura: quem carrega o recurso acende (`brilha` diz quem, olhando o system
 * derivado do ator), e quem não carrega aparece como um sólido — o sentido
 * nota o buraco que a pessoa faz na mana do ar, do mesmo jeito que nota uma
 * parede. Um humano comum não é invisível para quem sente mana: ele é um
 * vulto sem brilho, indistinguível de um móvel até se mexer.
 */
PYRO.sentidos = {
  mana: {
    label: "PYRO.Sentidos.mana",
    brilha: sys => !!sys?.temMagia,
    // Contorno de quem acende, no tom arcano da mana.
    cor: [0.35, 0.55, 1.0, 1.0]
  },
  energia: {
    label: "PYRO.Sentidos.energia",
    brilha: sys => !!sys?.temFeiticos,
    // O vermelho de sangue da ficha dos feiticeiros (--pyro-sangue, #c23b52).
    cor: [0.761, 0.231, 0.322, 1.0]
  }
};

/** Cor de quem não carrega o recurso: o vulto sólido, igual para todo sentido. */
PYRO.COR_DO_VAZIO = [0.25, 0.25, 0.3, 1.0];

/**
 * Densidades espirituais de uma região (o comportamento de região do sistema):
 * quanta mana ou energia há no ar dali. A densidade multiplica duas coisas —
 * a recuperação por cena do recurso e o alcance do sentido espiritual.
 *
 * `ordem` desempata regiões sobrepostas: vence a mais restritiva, que é a de
 * menor ordem. Numa cripta sem mana dentro de uma floresta abundante, quem
 * está na cripta está sem mana.
 */
PYRO.densidadesPadrao = {
  nenhuma:   { label: "PYRO.Densidade.nenhuma",   ordem: 0, multRecuperacao: 0,   multAlcance: 0 },
  escassa:   { label: "PYRO.Densidade.escassa",   ordem: 1, multRecuperacao: 0.5, multAlcance: 0.5 },
  normal:    { label: "PYRO.Densidade.normal",    ordem: 2, multRecuperacao: 1,   multAlcance: 1 },
  abundante: { label: "PYRO.Densidade.abundante", ordem: 3, multRecuperacao: 1.5,   multAlcance: 1.5 }
};

// As quatro densidades são fixas (a ordem é regra); o mestre edita os
// multiplicadores de cada uma em Configurações > Caminhos Raciais.
PYRO.densidades = foundry.utils.deepClone(PYRO.densidadesPadrao);

/** A que recurso a densidade de uma região se aplica. */
PYRO.recursosDeDensidade = {
  ambos: "PYRO.Densidade.ambos",
  mana: "PYRO.Recursos.mana",
  energia: "PYRO.Recursos.energia"
};

/**
 * Aparências do sentido espiritual — os modos de visão registrados no canvas.
 * Três por enquanto, de propósito: a mesa escolhe olhando a cena, e as que
 * sobrarem saem daqui.
 */
PYRO.aparenciasSentido = {
  azulEtereo: "PYRO.Aparencia.azulEtereo",
  brancoBrilho: "PYRO.Aparencia.brancoBrilho",
  ecoOnda: "PYRO.Aparencia.ecoOnda"
};

/**
 * Raças pré-definidas (editáveis nas configurações do mundo).
 * label: texto do dropdown.  nome: padrão do nome automático do caminho,
 * com {detalhe} opcional.  custom: raça aberta, em que o jogador decide
 * se usa magia/feitiçaria (nas demais, o preset manda e as checkboxes somem).
 */
PYRO.racasPadrao = {
  // Humano é uma entrada só: magia e feitiçaria ficam nas checkboxes.
  humano:           { label: "PYRO.Racas.humano",           nome: "PYRO.Racas.Nome.humano",           magia: false, feiticos: false, detalhe: false, custom: true,  tamanhoMin: "pequeno",   tamanhoMax: "medio" },
  elfo:             { label: "PYRO.Racas.elfo",             nome: "PYRO.Racas.Nome.elfo",             magia: true,  feiticos: false, detalhe: true,  custom: false, tamanhoMin: "medio",     tamanhoMax: "medio", recursos: ["energiaNatural"] },
  demiHumano:       { label: "PYRO.Racas.demiHumano",       nome: "PYRO.Racas.Nome.demiHumano",       magia: false, feiticos: false, detalhe: true,  custom: true,  tamanhoMin: "pequeno",   tamanhoMax: "grande" },
};

PYRO.racas = foundry.utils.deepClone(PYRO.racasPadrao);

/**
 * Nome de uma raça com o {detalhe} preenchido: elfo + "Corvo" => "Elfo (Corvo)".
 * A troca é feita à mão porque o padrão nem sempre é chave de tradução: a
 * configuração de raças do mundo salva o texto já resolvido, e
 * game.i18n.format só interpola chaves registradas no catálogo — num padrão
 * literal o "{detalhe}" ficaria por preencher. Detalhe vazio também não deixa
 * um "Elfo ()" para trás.
 */
PYRO.nomeDaRaca = (raca, detalhe) => {
  const preset = PYRO.racas?.[raca];
  if (!preset) return "";
  const modelo = game.i18n.localize(preset.nome ?? preset.label ?? "");
  return modelo
    .replace(/\{detalhe\}/g, (detalhe ?? "").trim())
    .replace(/\(\s*\)/g, "")
    .trim();
};

/**
 * Tamanhos que uma raça aceita, do mínimo ao máximo configurados. É o que
 * alimenta o dropdown na ficha do caminho racial: um humano não aparece com
 * a opção Gigante, então não dá para escolher por engano.
 *
 * Raça fora da tabela (criada pelo mestre sem faixa, ou apagada depois) libera
 * a lista inteira.
 */
PYRO.faixaTamanho = raca => {
  const ordem = Object.keys(PYRO.tamanhos);
  const preset = PYRO.racas?.[raca];
  if (!preset) return ordem;
  let min = ordem.indexOf(preset.tamanhoMin);
  let max = ordem.indexOf(preset.tamanhoMax);
  if (min < 0) min = 0;
  if (max < 0) max = ordem.length - 1;
  // Faixa configurada ao contrário ainda produz algo usável.
  if (min > max) [min, max] = [max, min];
  return ordem.slice(min, max + 1);
};

/**
 * Encaixa um tamanho na faixa da raça, puxando para a borda mais próxima.
 * Trocar um Demi-Humano gigante para Humano vira Médio, e não um valor
 * inválido gravado na ficha.
 */
PYRO.tamanhoNaFaixa = (raca, tamanho) => {
  const faixa = PYRO.faixaTamanho(raca);
  if (faixa.includes(tamanho)) return tamanho;
  const ordem = Object.keys(PYRO.tamanhos);
  const atual = ordem.indexOf(tamanho);
  return atual >= 0 && atual > ordem.indexOf(faixa[faixa.length - 1])
    ? faixa[faixa.length - 1]
    : faixa[0];
};

/* -------------------------------------------------------------------------- */
/*  Nível por uso                                                             */
/* -------------------------------------------------------------------------- */

/** Classes de rolagem contra um ND (SRD 3b). */
PYRO.classesDeRolagem = {
  rotineira: "PYRO.Rolagem.rotineira",
  dificil: "PYRO.Rolagem.dificil",
  muitoDificil: "PYRO.Rolagem.muitoDificil"
};

/**
 * Quanto cada nível exige de rolagens acumuladas para ser alcançado. O índice
 * 0 é o que custa chegar ao nível 1, e assim por diante. `modo` "ou" lê
 * "RR e (RD ou RMD)"; "e" lê "RR e RD e RMD". Perícias e magias/técnicas têm
 * tabelas separadas de propósito: o SRD ainda vai calibrar uma contra a outra.
 */
const linha = (rr, rd, rmd, modo = "ou") => ({ rr, rd, rmd, modo });

PYRO.avancoPorUsoPadrao = {
  // SRD 3b — perícias criadas no nível 0.
  pericia: [
    linha(1, 1, 1), linha(2, 1, 1), linha(3, 1, 1), linha(4, 2, 1), linha(5, 2, 1),
    linha(0, 3, 2, "e"), linha(0, 3, 2, "e"), linha(0, 4, 2, "e"), linha(0, 4, 2, "e"), linha(0, 5, 3, "e"),
    linha(0, 5, 3, "e"), linha(0, 6, 3, "e"), linha(0, 6, 3, "e"), linha(0, 7, 4, "e"), linha(0, 7, 4, "e"),
    linha(0, 8, 4, "e"), linha(0, 8, 4, "e"), linha(0, 9, 5, "e"), linha(0, 9, 5, "e"), linha(0, 10, 5, "e")
  ],
  // SRD Magia — magias e técnicas criadas no nível 1, então a primeira linha
  // não é consultada; fica para a tabela ter o mesmo formato.
  magiaTecnica: [
    linha(1, 1, 1), linha(2, 1, 1), linha(3, 1, 1), linha(4, 2, 1), linha(5, 2, 1),
    linha(0, 3, 2, "e"), linha(0, 3, 2, "e"), linha(0, 4, 2, "e"), linha(0, 4, 2, "e"), linha(0, 5, 3, "e"),
    linha(0, 5, 3, "e"), linha(0, 6, 3, "e"), linha(0, 6, 3, "e"), linha(0, 7, 4, "e"), linha(0, 7, 4, "e"),
    linha(0, 8, 4, "e"), linha(0, 8, 4, "e"), linha(0, 9, 5, "e"), linha(0, 9, 5, "e"), linha(0, 10, 5, "e")
  ]
};

PYRO.avancoPorUso = foundry.utils.deepClone(PYRO.avancoPorUsoPadrao);

/* -------------------------------------------------------------------------- */
/*  Progressão de XP                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Curva de custo das habilidades (SRD §4.3): custoBase x fator^(ranque - 1), o
 * que dá 4, 8, 16, 32, 64... A mesa muda os dois em Configurações > Progressão
 * para campanhas mais épicas ou mais aceleradas.
 */
PYRO.curvaXpPadrao = { custoBase: 4, fator: 2 };

PYRO.curvaXp = foundry.utils.deepClone(PYRO.curvaXpPadrao);

/**
 * Custo em XP de um ranque, já com o multiplicador do Caminho. Arredonda para
 * cima: o multiplicador de um Caminho pode cair numa fração.
 */
PYRO.custoDoRanque = (ranque, multiplicador = 1, curva = PYRO.curvaXp) => {
  const t = Math.max(1, Math.round(Number(ranque) || 1));
  const base = (Number(curva?.custoBase) || 0) * (Number(curva?.fator) || 1) ** (t - 1);
  return Math.max(0, Math.ceil(base * (Number(multiplicador) || 0)));
};

/** Ranques de habilidade (SRD §3), com a descrição de escopo de cada um. */
PYRO.ranques = Object.fromEntries(
  Array.from({ length: 9 }, (_, i) => [i + 1, `PYRO.Ranque.${i + 1}`])
);

/**
 * Custo de um Caminho novo (SRD §2): 10 x o número de caminhos que o
 * personagem já tem — o 4º custa 30, o 5º custa 40. Pode ser pago com a
 * Experiência de vários caminhos ao mesmo tempo.
 */
PYRO.custoDoCaminhoNovo = quantos => 10 * Math.max(0, Math.round(Number(quantos) || 0));

/** Caminho sem regra nenhuma paga o custo cheio do ranque. */
PYRO.progressaoPadrao = { chave: "", label: "", multiplicador: 1 };

/**
 * Regras que mudam o custo de um Caminho inteiro, disparadas pelo nome de uma
 * habilidade dele: a base "Aprendizado acelerado" do Humano dá multiplicador
 * 0,5. Assim a habilidade do compêndio carrega a regra junto, sem campo novo
 * na ficha. Nasce vazia; a mesa preenche em Configurações > Progressão.
 */
PYRO.progressoesPadrao = {};

PYRO.progressoes = foundry.utils.deepClone(PYRO.progressoesPadrao);

/** Texto comparável: sem acento, sem caixa, sem espaço sobrando. */
PYRO.normalizarTexto = texto => String(texto ?? "")
  .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/\s+/g, " ").trim();

/**
 * Índice nome -> regra, remontado sempre que as configurações são aplicadas.
 * Sem ele, cada habilidade preparada teria que reprocessar a lista inteira.
 * A ordem da lista é a prioridade: o primeiro dono de um nome fica com ele.
 */
PYRO.indexarProgressoes = () => {
  const indice = new Map();
  let posicao = 0;
  for (const [chave, regra] of Object.entries(PYRO.progressoes ?? {})) {
    for (const nome of String(regra.nomes ?? "").split(",")) {
      const limpo = PYRO.normalizarTexto(nome);
      if (!limpo || indice.has(limpo)) continue;
      indice.set(limpo, {
        chave,
        // Posição na lista: é o desempate quando o Caminho tem habilidades
        // que disparam mais de uma regra. A ordem dos itens na ficha seria
        // arbitrária demais para servir de critério.
        posicao,
        label: regra.label || chave,
        // Número ruim (setting editado à mão) vale 1: a regra não faz nada,
        // em vez de espalhar NaN pelo custo de tudo.
        multiplicador: Number.isFinite(Number(regra.multiplicador)) ? Number(regra.multiplicador) : 1,
        // Presa ao Caminho de origem, ou valendo para o personagem inteiro?
        // Regra escrita antes deste campo continua presa, que era o que ela fazia.
        soDoCaminho: regra.soDoCaminho !== false
      });
    }
    posicao += 1;
  }
  PYRO.progressaoPorNome = indice;
  return indice;
};

PYRO.progressaoPorNome = new Map();

/* -------------------------------------------------------------------------- */
/*  Regras opcionais                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Regras que o SRD marca como opcionais. Cada uma é um interruptor por mundo
 * (Configurações > Regras opcionais); o código pergunta PYRO.regraAtiva(chave).
 */
PYRO.regrasOpcionais = {
  despertar: { label: "PYRO.Regras.despertar.Nome", dica: "PYRO.Regras.despertar.Dica", srd: "SRD §3" },
  det0: { label: "PYRO.Regras.det0.Nome", dica: "PYRO.Regras.det0.Dica", srd: "SRD Atributos" }
};

PYRO.regrasAtivas = {};

PYRO.regraAtiva = chave => !!PYRO.regrasAtivas?.[chave];

/**
 * Recursos que o dano mental pode consumir (SRD §6): ele não tira Vida, e sim
 * "os recursos do alvo". Qual deles é escolha de quem ataca, declarada na arma
 * ou na conjuração — não de quem aplica o dano no chat.
 *
 * Os recursos próprios do mundo (Energia Natural e afins) entram junto, então
 * a lista é montada na hora e não fixada aqui.
 */
PYRO.recursosDrenaveis = () => ({
  mana: "PYRO.Recursos.mana",
  estamina: "PYRO.Recursos.estamina",
  energia: "PYRO.Recursos.energia",
  ...Object.fromEntries(
    Object.entries(PYRO.recursosCustom ?? {}).map(([chave, cfg]) => [chave, cfg.label])
  )
});

/* -------------------------------------------------------------------------- */
/*  Tempo de jogo                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Um turno de equipe vale 6 segundos (SRD 1.7). A rodada não tem tamanho
 * fixo: ela dura os turnos que as duas equipes levam para gastar as ações,
 * então pode ter dois turnos ou dez.
 *
 * É por isso que toda duração do sistema é contada em turnos, e não em
 * rodadas: um minuto são dez turnos, seja qual for o tamanho da luta.
 */
PYRO.SEGUNDOS_POR_TURNO = 6;

/** Ações que uma equipe pode gastar somadas num turno dela (SRD 5.1). */
PYRO.ACOES_POR_TURNO_DE_EQUIPE = 6;

/** Turnos que cabem num tempo em segundos: 1 minuto vira 10 turnos. */
PYRO.turnosDeSegundos = segundos =>
  Math.max(1, Math.round((Number(segundos) || 0) / PYRO.SEGUNDOS_POR_TURNO));

/**
 * Unidades em que um prazo pode ser escrito. Turno e segundo são a mesma
 * contagem (um vale seis do outro); a rodada é outra régua, porque ela cresce
 * com a quantidade de gente em cena, e por isso é contada à parte.
 */
PYRO.unidadesDeDuracao = {
  turnos: { label: "PYRO.Duracao.Turnos", curto: "PYRO.Duracao.TurnosCurto" },
  segundos: { label: "PYRO.Duracao.Segundos", curto: "PYRO.Duracao.SegundosCurto" },
  rodadas: { label: "PYRO.Duracao.Rodadas", curto: "PYRO.Duracao.RodadasCurto" }
};

/**
 * Unidades do intervalo da manutenção de uma transformação ("1 de estamina
 * a cada minuto"). A rodada fica de fora: ela estica com a quantidade de
 * gente em cena, e o preço de manter uma forma não pode depender de quantos
 * estão lutando. Cada unidade diz quantos turnos vale.
 */
PYRO.unidadesDeManutencao = {
  turnos: { label: "PYRO.Duracao.Turnos", um: "PYRO.Manutencao.turno", varios: "PYRO.Manutencao.turnos", turnos: 1 },
  minutos: { label: "PYRO.Duracao.Minutos", um: "PYRO.Manutencao.minuto", varios: "PYRO.Manutencao.minutos", turnos: PYRO.turnosDeSegundos(60) },
  horas: { label: "PYRO.Duracao.Horas", um: "PYRO.Manutencao.hora", varios: "PYRO.Manutencao.horas", turnos: PYRO.turnosDeSegundos(3600) }
};

/* -------------------------------------------------------------------------- */
/*  Condições mentais                                                         */
/* -------------------------------------------------------------------------- */

/**
 * As sete condições que o elemento Mente aplica, uma por atributo: cada
 * emoção pesa sobre o que ela atrapalha no corpo ou na cabeça.
 *
 * O `atributo` é o que a condição atrapalha: todo teste com ele sai com uma
 * desvantagem. As outras marcas são o que cada emoção faz além disso, e o
 * sistema as aplica sozinho (ver condicoes.mjs):
 *
 *   tomarArMetade     Tomar Ar recupera metade.
 *   semAjudar         não pode Ajudar um aliado.
 *   semReacoes        sem esquiva, bloqueio ou cobertura.
 *   semForNoDano      ataques e técnicas não somam FOR ao dano.
 *   acaoExtraAcima3   magia ou técnica de 3+ ações custa 1 ação a mais.
 *
 * O que não cabe em marca — o primeiro ataque do irritado, o passo que o
 * apavorado não dá, os instintos do insensato — vive no texto da condição, na
 * ficha, porque depende de quem é o alvo e de para onde se anda.
 */
PYRO.condicoesMentais = {
  irritado:  { atributo: "des" },
  apavorado: { atributo: "agi" },
  culpado:   { atributo: "vig", tomarArMetade: true },
  inseguro:  { atributo: "pre", semAjudar: true },
  insensato: { atributo: "sab", semReacoes: true },
  abatido:   { atributo: "for", semForNoDano: true },
  confuso:   { atributo: "int", acaoExtraAcima3: true }
};

/** Da onde veio a desvantagem: o atributo aponta a condição que o afeta. */
PYRO.mentalDoAtributo = Object.fromEntries(
  Object.entries(PYRO.condicoesMentais).map(([chave, cfg]) => [cfg.atributo, chave])
);

/** A partir de quantas ações a confusão cobra a ação extra. */
PYRO.ACOES_CONFUSO = 3;

/* -------------------------------------------------------------------------- */
/*  Força de Vontade                                                          */
/* -------------------------------------------------------------------------- */

/** Sorte: re-rola os dados escolhidos de uma rolagem recém feita. */
PYRO.CUSTO_SORTE = 1;
/** Vontade de Viver: a 0 PV, o personagem se agarra à vida e não cai. */
PYRO.CUSTO_VONTADE_DE_VIVER = 2;
/** Inspiração Divina: o atributo daquela rolagem vale o dobro. */
PYRO.CUSTO_INSPIRACAO = 5;

/** Como a habilidade se comporta na ficha. */
/*
 * Postura e transformação são categorias, e não marcas à parte: uma habilidade
 * é passiva, ativável, postura ou transformação, e as quatro se excluem.
 * Marcá-las num checkbox separado deixava a ficha aceitar "passiva e postura ao
 * mesmo tempo", que não existe.
 */
PYRO.categoriasHabilidade = {
  passiva: "PYRO.Item.Cat.passiva",
  ativavel: "PYRO.Item.Cat.ativavel",
  postura: "PYRO.Item.Cat.postura",
  transformacao: "PYRO.Item.Cat.transformacao"
};

/**
 * A habilidade cobra recurso ao ser usada? A ativável e a transformação.
 *
 * Passiva não é usada, e postura é trocada — quem entra em guarda não paga nada
 * por regra. Já entrar numa forma é um uso como outro qualquer: gasta a ação e
 * o recurso escritos na habilidade. É a mesma pergunta na ficha do item (o
 * bloco de Custos) e na linha do ator (o resumo de custos), senão a ficha
 * mostraria um custo que ninguém cobra.
 */
PYRO.cobraCustoDeUso = sys =>
  sys?.categoria === "ativavel" || sys?.categoria === "transformacao";

/**
 * O que o fim de uma transformação faz com um recurso: tirar um tanto dele ou
 * esvaziá-lo. "Zerar" existe separado porque o preço nesse caso é o que sobrou,
 * e não um número que quem escreve a habilidade poderia saber de antemão.
 */
PYRO.modosDeGasto = {
  gastar: "PYRO.Transformacao.Fim.gastar",
  zerar: "PYRO.Transformacao.Fim.zerar"
};

/**
 * Recursos que uma habilidade pode consumir: os fixos e os de raça que o mundo
 * definiu. PV não entra: o que tira vida é dano, e ele tem o caminho dele
 * (desmaio, estado de vida). Força de Vontade entra porque há habilidade que
 * se paga com ela — e é um preço caro de propósito, já que ela não volta com
 * o tempo (SRD Atributos).
 *
 * É função, e não tabela, porque os recursos de raça são configurados no mundo
 * e mudam depois que este arquivo é lido.
 */
PYRO.recursosDeGasto = () =>
  ["estamina", "mana", "energia", "vontade", ...Object.keys(PYRO.recursosCustom ?? {})];

/** Habilidades gastam ações ou reações. */
PYRO.tiposCusto = {
  acao: "PYRO.Item.Acao",
  reacao: "PYRO.Item.Reacao"
};

/* -------------------------------------------------------------------------- */
/*  Técnicas                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Ações base (SRD Técnicas): a ação em que a técnica foi construída, e de onde
 * ela herda os dados e o alcance. O custo em ações não sai daqui — quem dá a
 * base dele é a arma escolhida (ver PYRO.pontosDeAcoes).
 *
 *   ataca      a técnica rola um ataque da ficha (arma ou desarmado).
 *   reacao     é usada fora do próprio turno, gasta reação em vez de ação, e
 *              diz qual reação a técnica abre (a chave em PYRO.reacoes).
 *   acoes      custo próprio da ação (SRD 5.5 e 5.7): é com ele que a técnica
 *              se compara para dar ou cobrar pontos. Sem ele quem dá o custo
 *              é a arma (Atacar).
 *   estamina   o que a ação cobra por si, somado à estamina dos traços.
 */
PYRO.acoesBaseTecnica = {
  atacar:   { label: "PYRO.Tecnica.Base.atacar",   ataca: true },
  agarrar:  { label: "PYRO.Tecnica.Base.agarrar",  ataca: true, acoes: 3, estamina: 10 },
  mover:    { label: "PYRO.Tecnica.Base.mover",    acoes: 1 },
  saltar:   { label: "PYRO.Tecnica.Base.saltar",   acoes: 3, estamina: 15 },
  bloquear: { label: "PYRO.Tecnica.Base.bloquear", reacao: "bloqueio" },
  esquivar: { label: "PYRO.Tecnica.Base.esquivar", reacao: "esquiva" }
};

/**
 * Técnicas básicas (ver tecnicas-basicas.mjs): todo personagem e todo NPC tem
 * as três, e é só por elas que se ataca com arma, se esquiva e se bloqueia. A
 * chave é a ação base, e o traço é o único que a técnica tem e pode subir.
 */
PYRO.tecnicasBasicas = {
  atacar:   { nome: "PYRO.Tecnica.Basica.atacar",   traco: "potencia", img: "icons/svg/sword.svg" },
  esquivar: { nome: "PYRO.Tecnica.Basica.esquivar", traco: "evasao",   img: "icons/svg/wing.svg" },
  bloquear: { nome: "PYRO.Tecnica.Basica.bloquear", traco: "guarda",   img: "icons/svg/shield.svg" }
};

/**
 * Especificidade (SRD Técnicas): condições impostas ao ataque rendem pontos, e
 * a técnica não funciona fora delas. `filtro` diz qual lista de opções a ficha
 * oferece; a especificidade sem filtro ("nenhuma") aceita qualquer ataque, e
 * "ataque" aponta um ataque nomeado da própria ficha.
 */
PYRO.especificidades = {
  nenhuma:    { label: "PYRO.Tecnica.Espec.nenhuma",    pontos: 0, filtro: "" },
  alcance:    { label: "PYRO.Tecnica.Espec.alcance",    pontos: 1, filtro: "alcance" },
  familia:    { label: "PYRO.Tecnica.Espec.familia",    pontos: 2, filtro: "familia" },
  tipo:       { label: "PYRO.Tecnica.Espec.tipo",       pontos: 3, filtro: "tipo" },
  especifica: { label: "PYRO.Tecnica.Espec.especifica", pontos: 4, filtro: "ataque" }
};

/**
 * Quanto vale mexer no número de ações de uma técnica (SRD Técnicas).
 *
 * Não é um por ação: o que pesa é a fração do turno que a mudança representa.
 * Sair de 1 para 2 ações dobra o custo do golpe, e por isso devolve muito;
 * sair de 4 para 5 acrescenta um quarto, e devolve pouco. Descer é o caminho
 * inverso, e cobra na mesma proporção — uma técnica que faz em 1 ação o que a
 * arma faz em 2 é o que há de mais caro.
 *
 *   subir[n]   pontos que a técnica ganha ao ir de n para n+1 ações
 *   descer[n]  pontos que ela gasta ao ir de n para n-1
 *
 * De 5 para 6 vale o mesmo que de 4 para 5, e não menos: seis ações são o
 * turno inteiro, e abrir mão dele custa mais do que a fração sugere.
 */
PYRO.custoDeAcoes = {
  1: { subir: 5 },
  2: { subir: 3, descer: 5 },
  3: { subir: 2, descer: 3 },
  4: { subir: 1, descer: 2 },
  5: { subir: 1, descer: 1 },
  6: { descer: 1 }
};

/** Um turno tem seis ações: é o teto do que uma técnica pode custar. */
PYRO.ACOES_MAX_TECNICA = 6;

/**
 * Pontos que a diferença entre as ações da arma e as da técnica rende. Positivo
 * quando a técnica é mais lenta que a arma (sobra ponto), negativo quando é
 * mais rápida (custa ponto). Cada degrau é cobrado no seu próprio preço, então
 * ir de 3 para 1 ação custa o degrau 3→2 mais o degrau 2→1.
 */
PYRO.pontosDeAcoes = (base, alvo) => {
  const teto = PYRO.ACOES_MAX_TECNICA;
  const de = Math.min(teto, Math.max(1, Math.round(Number(base) || 0)));
  const para = Math.min(teto, Math.max(1, Math.round(Number(alvo) || 0)));
  let total = 0;
  for (let n = de; n < para; n++) total += PYRO.custoDeAcoes[n]?.subir ?? 0;
  for (let n = de; n > para; n--) total -= PYRO.custoDeAcoes[n]?.descer ?? 0;
  return total;
};

/**
 * Técnica de reação (Bloquear, Esquivar): não há arma com que comparar, e a
 * concessão é gastar mais de uma reação na mesma defesa. Os +3 da segunda
 * reação igualam a especificidade "tipo" e são provisórios, até o
 * balanceamento.
 *
 *   subir[n]   pontos que a técnica ganha ao ir de n para n+1 reações
 */
PYRO.custoDeReacoes = {
  1: { subir: 3 }
};

/** Teto do custo de uma técnica de reação. */
PYRO.REACOES_MAX_TECNICA = 2;

/** Pontos que as reações a mais rendem, contados a partir de uma. */
PYRO.pontosDeReacoes = alvo => {
  const para = Math.min(PYRO.REACOES_MAX_TECNICA, Math.max(1, Math.round(Number(alvo) || 0)));
  let total = 0;
  for (let n = 1; n < para; n++) total += PYRO.custoDeReacoes[n]?.subir ?? 0;
  return total;
};


/**
 * Opções de cada filtro automático (SRD 9.3). Alcance sai do alcance máximo
 * da arma, então o jogador escolhe a condição e o sistema separa as armas
 * sozinho. Família e Tipo são montados na hora (abaixo), porque dependem dos
 * tipos de dano e das classes de arma que o mestre configura.
 */
PYRO.filtrosEspecificidade = {
  alcance: {
    corpoACorpo: "PYRO.Tecnica.Filtro.corpoACorpo",
    distante: "PYRO.Tecnica.Filtro.distante"
  }
};

/**
 * Classes de arma (SRD 9.3): é o que a especificidade Tipo exige ("espadas",
 * "lanças"). A lista padrão é só o começo: o mestre edita nas configurações,
 * e cada arma escolhe a sua.
 */
PYRO.classesArmaPadrao = {
  espadas: "Espadas",
  adagas: "Adagas",
  machados: "Machados",
  lancas: "Lanças",
  macas: "Maças e martelos",
  haste: "Armas de haste",
  arcos: "Arcos",
  bestas: "Bestas",
  chicotes: "Chicotes",
  escudos: "Escudos"
};
PYRO.classesArma = { ...PYRO.classesArmaPadrao };

/** Ataque desarmado como opção do filtro de tipo, ao lado das classes de arma. */
PYRO.FILTRO_DESARMADO = "desarmado";

/** Família de arremesso: vale para a arma marcada como de arremesso. */
PYRO.FILTRO_ARREMESSO = "arremesso";

/** Opções do filtro de tipo: as classes de arma, mais o desarmado. */
PYRO.opcoesFiltroTipo = () => ({
  ...PYRO.classesArma,
  [PYRO.FILTRO_DESARMADO]: "PYRO.Tecnica.Filtro.desarmado"
});

/**
 * Opções do filtro de família: qualquer característica que agrupe armas de
 * classes diferentes. A velocidade (pelo custo em ações), o arremesso e o tipo
 * de dano. O prefixo diz de qual característica é cada valor.
 */
PYRO.opcoesFiltroFamilia = () => ({
  "vel:leve": "PYRO.Tecnica.Filtro.leve",
  "vel:media": "PYRO.Tecnica.Filtro.media",
  "vel:pesada": "PYRO.Tecnica.Filtro.pesada",
  [PYRO.FILTRO_ARREMESSO]: "PYRO.Tecnica.Filtro.arremesso",
  ...Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, v]) =>
    [`dano:${k}`, game.i18n.format("PYRO.Tecnica.Filtro.dano", { tipo: game.i18n.localize(v.label) })]))
});

/** A chave de uma classe de arma a partir do nome: "Maças e martelos" vira "macas-e-martelos". */
PYRO.chaveDaClasse = nome => PYRO.normalizarTexto(nome).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Traços (SRD Técnicas). Cada linha diz o que o traço rende e onde ele cabe:
 *
 *   grupo     agrupa a lista na ficha (ofensivo, mobilidade, defesa).
 *   bases     ações base compatíveis; vazio aceita qualquer uma.
 *   base      o que o grau 1 rende com Esforço 1.
 *   porGrau   quanto o grau seguinte acrescenta à base.
 *   unidade   texto do que o número é ("m", "dados", "x dados de dano").
 *   regra     comportamento que o código aplica além do número; sem `regra` o
 *             traço é só o número no card, que é o caso da maioria.
 *
 * O mestre edita tudo isso em Configurações > Traços de técnica: um traço novo
 * é uma linha a mais aqui, sem código novo — só os quatro com `regra` precisam
 * do sistema para valer.
 */
const traco = (grupo, base, porGrau, unidade, extra = {}) =>
  ({ grupo, base, porGrau, unidade, bases: [], ...extra });

const OFENSIVAS = ["atacar", "agarrar"];

PYRO.tracosTecnicaPadrao = {
  // Ofensivos (ação base Atacar ou Agarrar).
  // Um quarto de multiplicador por vez, aplicado ao TOTAL rolado do golpe:
  // floor(base x mult), junto com os multiplicadores de efeito.
  potencia:     traco("ofensivo", 0.25, 0.25, "PYRO.Tecnica.Un.multDano", { bases: OFENSIVAS, regra: "danoMult" }),
  area:         traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.raio", { bases: OFENSIVAS }),
  cone:         traco("ofensivo", 2, 1, "PYRO.Tecnica.Un.cone", { bases: OFENSIVAS }),
  linha:        traco("ofensivo", 3, 2, "PYRO.Tecnica.Un.linha", { bases: OFENSIVAS }),
  // O número é o alcance menor; o maior é o dobro, como numa arma de tiro.
  alcance:      traco("ofensivo", 5, 5, "PYRO.Tecnica.Un.alcanceMira", { bases: OFENSIVAS, regra: "mira" }),
  alvos:        traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.alvos", { bases: OFENSIVAS }),
  empurrao:     traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.metros", { bases: OFENSIVAS }),
  // O grau 1 é o teste em si; os dados extras começam no grau 2.
  derrubar:     traco("ofensivo", 0, 1, "PYRO.Tecnica.Un.dadosTeste", { bases: OFENSIVAS }),
  sangramento:  traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.sangramento", { bases: OFENSIVAS, regra: "sangramento" }),
  quebraGuarda: traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.bloqueioIgnorado", { bases: OFENSIVAS }),
  // Teste de FOR contra VIG do alvo: começa em 2 desvantagens, e cada grau
  // a mais é uma vantagem. O alvo que falha recebe o botão de Atordoado.
  atordoar:     traco("ofensivo", -2, 1, "PYRO.Tecnica.Un.vantagensAtordoar", { bases: OFENSIVAS, regra: "atordoado" }),
  // Começa em desvantagem: o grau 2 zera e o 3 já é vantagem.
  desarmar:     traco("ofensivo", -1, 1, "PYRO.Tecnica.Un.vantagens", { bases: OFENSIVAS }),

  // Mobilidade e utilidade (qualquer ação base).
  passo:        traco("mobilidade", 2, 2, "PYRO.Tecnica.Un.metros"),
  corrida:      traco("mobilidade", 3, 3, "PYRO.Tecnica.Un.metros", { bases: ["mover"] }),
  salto:        traco("mobilidade", 2, 1, "PYRO.Tecnica.Un.multSalto"),
  vertical:     traco("mobilidade", 2, 2, "PYRO.Tecnica.Un.metrosVertical"),
  queda:        traco("mobilidade", 1, 1, "PYRO.Tecnica.Un.dadosQueda"),
  arrombar:     traco("mobilidade", 1, 1, "PYRO.Tecnica.Un.multObjetos"),
  silencioso:   traco("mobilidade", 1, 1, "PYRO.Tecnica.Un.dadosFurtividade"),

  // Reação e defesa (ação base Bloquear ou Esquivar).
  // Guarda e Evasão fazem com a reação o que a Potência faz com o dano: um
  // décimo de multiplicador por vez sobre o TOTAL rolado, junto com o
  // multiplicador de resultado da própria ficha. A regra é a chave da reação
  // em PYRO.reacoes, que é como a execução acha o traço da reação que abriu.
  guarda:       traco("defesa", 0.25, 0.25, "PYRO.Tecnica.Un.dadosBloqueio", { bases: ["bloquear"], regra: "bloqueio" }),
  evasao:       traco("defesa", 0.25, 0.25, "PYRO.Tecnica.Un.dadosEsquiva", { bases: ["esquivar"], regra: "esquiva" }),
  firmeza:      traco("defesa", 1, 1, "PYRO.Tecnica.Un.dadosFirmeza", { bases: ["bloquear", "esquivar"] })
};

// O nome de cada traço segue a chave, então não vale repeti-lo linha a linha
// na tabela acima — o mestre pode reescrevê-lo na tela de configuração.
for (const [chave, cfg] of Object.entries(PYRO.tracosTecnicaPadrao)) {
  cfg.label = `PYRO.Tecnica.Traco.${chave}`;
}

PYRO.tracosTecnica = foundry.utils.deepClone(PYRO.tracosTecnicaPadrao);

/**
 * Pontos fracos (SRD Técnicas): limitações aceitas na criação que devolvem
 * pontos. Acumulam entre si.
 */
PYRO.onusTecnicaPadrao = {
  posturaUnica:  { label: "PYRO.Tecnica.Onus.posturaUnica",  pontos: 2, regra: "posturaUnica" },
  alvoNoChao:    { label: "PYRO.Tecnica.Onus.alvoNoChao",    pontos: 1 },
  custaPv:       { label: "PYRO.Tecnica.Onus.custaPv",       pontos: 3, regra: "custaPv" },
  umaVezPorCena: { label: "PYRO.Tecnica.Onus.umaVezPorCena", pontos: 3 }
};

PYRO.onusTecnica = foundry.utils.deepClone(PYRO.onusTecnicaPadrao);

/** Custo acumulado de um grau (SRD Técnicas): 1, 3, 6, 10, 15... */
PYRO.custoDoGrau = grau => {
  const g = Math.max(0, Math.round(Number(grau) || 0));
  return (g * (g + 1)) / 2;
};

/**
 * Estamina de um traço no Esforço N (SRD Técnicas): N x (N + 1), ou seja
 * 2, 6, 12, 20, 30 — o custo do nível anterior mais o nível atual duas vezes.
 */
PYRO.custoDoEsforco = esforco => {
  const e = Math.max(0, Math.round(Number(esforco) || 0));
  return e * (e + 1);
};

/**
 * Tabela de Subjulgar: o multiplicador sai da diferença de DET entre quem
 * conjura e quem recebe (usuário − alvo).
 *
 * A ordem é a das linhas no chat, do alvo mais forte para o mais fraco. As
 * duas pontas são abertas e por isso marcadas com `faixa`: contra alguém dois
 * pontos de DET acima ou mais a magia não faz nada, e a partir de cinco pontos
 * abaixo o multiplicador para de crescer.
 *
 * Multiplicador e linha moram juntos de propósito: em duas listas, mexer numa
 * e esquecer a outra seria um erro que ninguém veria na mesa.
 */
PYRO.faixasSubjulgar = [
  { dif: -2, mult: 0,    faixa: "acima" },
  { dif: -1, mult: 0.25 },
  { dif:  0, mult: 0.5 },
  { dif:  1, mult: 1 },
  { dif:  2, mult: 2 },
  { dif:  3, mult: 4 },
  { dif:  4, mult: 5 },
  { dif:  5, mult: 10,   faixa: "abaixo" }
];

/** Multiplicador de Subjulgar por diferença de DET (usuário − alvo). */
PYRO.multiplicadorSubjulgar = dif => {
  // Fora das pontas vale a ponta: a tabela não continua além delas.
  const primeira = PYRO.faixasSubjulgar[0];
  const ultima = PYRO.faixasSubjulgar[PYRO.faixasSubjulgar.length - 1];
  const d = Math.min(ultima.dif, Math.max(primeira.dif, Math.round(dif ?? 0)));
  return PYRO.faixasSubjulgar.find(f => f.dif === d)?.mult ?? 0;
};

/**
 * Condições do sistema (SRD §11; Desmaiado vem de Subjulgar). Registradas em
 * CONFIG.statusEffects no init: aparecem no HUD do token e o construtor de
 * efeitos as aplica via statuses. O comportamento mecânico de cada uma ainda
 * não existe — por ora são marcadores visíveis no token e na ficha.
 */
PYRO.condicoes = {
  queimando: { label: "PYRO.Condicoes.queimando", img: "icons/svg/fire.svg" },
  // Cada pilha tira 1 de PV por turno, direto, por um minuto (ver tempo.mjs).
  sangramento: { label: "PYRO.Condicoes.sangramento", img: "icons/svg/blood.svg" },
  molhado:   { label: "PYRO.Condicoes.molhado",   img: "icons/svg/acid.svg" },
  friagem:   { label: "PYRO.Condicoes.friagem",   img: "icons/svg/frozen.svg" },
  irritado:  { label: "PYRO.Condicoes.irritado",  img: "icons/svg/combat.svg" },
  inseguro:  { label: "PYRO.Condicoes.inseguro",  img: "icons/svg/downgrade.svg" },
  apavorado: { label: "PYRO.Condicoes.apavorado", img: "icons/svg/terror.svg" },
  culpado:   { label: "PYRO.Condicoes.culpado",   img: "icons/svg/degen.svg" },
  insensato: { label: "PYRO.Condicoes.insensato", img: "icons/svg/daze.svg" },
  abatido:   { label: "PYRO.Condicoes.abatido",   img: "icons/svg/unconscious.svg" },
  confuso:   { label: "PYRO.Condicoes.confuso",   img: "icons/svg/stoned.svg" },
  desmaiado: { label: "PYRO.Condicoes.desmaiado", img: "icons/svg/unconscious.svg" },
  // Limiares de vida (SRD Atributos): metade e um quarto. Não fazem nada por
  // si — são o gancho de habilidades que reagem a um aliado ferido.
  ensanguentado: { label: "PYRO.Condicoes.ensanguentado", img: "icons/svg/blood.svg" },
  machucado: { label: "PYRO.Condicoes.machucado", img: "icons/svg/bones.svg" },
  // Acumula em níveis: cada nível tira 1 de todos os testes (ver efeitos.mjs).
  exausto:   { label: "PYRO.Condicoes.exausto",   img: "icons/svg/sleep.svg" },
  // Nível 1 ou 2, até o fim da rodada (SRD 6.3, ver aplicarAtordoado).
  atordoado: { label: "PYRO.Condicoes.atordoado", img: "icons/svg/paralysis.svg" },
  // Vantagem em Furtividade e 2 desvantagens em quem mira nela (SRD 6.3).
  invisivel: { label: "PYRO.Condicoes.invisivel", img: "icons/svg/invisible.svg" },
  // Uma vantagem por Mirar no próximo tiro; qualquer outra ação desfaz (SRD 5.4).
  mirando:   { label: "PYRO.Condicoes.mirando",   img: "icons/svg/target.svg" },
  // Tomar cobertura: dados de Esquivar e Bloquear dobrados até a próxima
  // ação (SRD 5.6). Reagir não tira a cobertura.
  coberto:   { label: "PYRO.Condicoes.coberto",   img: "icons/svg/castle.svg" }
};

/**
 * Partes do corpo (SRD 5.4): a penalidade de mirar em cada uma, no lugar da
 * vantagem do Mirar, e as faces do 1d10 que acertam cada uma num golpe sem
 * mira.
 */
PYRO.partesDoGolpe = {
  cabeca:        { label: "PYRO.Golpe.cabeca",        mira: -6, faces: [1] },
  torso:         { label: "PYRO.Golpe.torso",         mira: -1, faces: [2, 3, 4] },
  bracoDireito:  { label: "PYRO.Golpe.bracoDireito",  mira: -3, faces: [5] },
  bracoEsquerdo: { label: "PYRO.Golpe.bracoEsquerdo", mira: -3, faces: [6] },
  pernaDireita:  { label: "PYRO.Golpe.pernaDireita",  mira: -2, faces: [7, 8] },
  pernaEsquerda: { label: "PYRO.Golpe.pernaEsquerda", mira: -2, faces: [9, 10] }
};

/** A parte que o 1d10 de localização acertou. */
PYRO.parteDoDado = face =>
  Object.keys(PYRO.partesDoGolpe).find(k => PYRO.partesDoGolpe[k].faces.includes(face)) ?? "torso";

/**
 * Alvos disponíveis no construtor de efeitos, por categoria.
 * Só campos base: Active Effects são aplicados antes de prepareDerivedData,
 * então mexer em derivados (PV máximo, velocidade, pool) não gruda — o jeito
 * é alterar o atributo ou o bônus correspondente.
 */
/**
 * As perícias que uma linha de efeito pode mirar: as da ficha de quem está
 * criando o efeito, ou as do diretório quando o efeito nasce num item solto.
 * A chave é o nome normalizado, porque é assim que o sistema acha perícias
 * (ver periciaPorNome) — o efeito copiado para outra ficha segue valendo.
 */
const alvosDePericia = ator => {
  const daFicha = ator?.items?.filter?.(i => i.type === "pericia") ?? [];
  const fonte = daFicha.length ? daFicha : (game.items?.filter(i => i.type === "pericia") ?? []);
  const saida = {};
  for (const p of [...fonte].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))) {
    saida[PYRO.normalizarTexto(p.name)] ??= p.name;
  }
  return saida;
};

PYRO.alvosEfeito = {
  atributos: {
    label: "PYRO.Efeitos.Cat.atributos",
    // O alvo é o bônus, não o valor digitado: o efeito vira +X ao lado da
    // base na ficha, em vez de sobrescrever o número do jogador.
    alvos: Object.fromEntries(Object.entries(PYRO.atributos)
      .map(([k, label]) => [`system.atributos.${k}.bonus`, label]))
  },
  /*
   * Função, como a de Custo: os recursos de raça são configuração do mundo e
   * entram aqui sozinhos, cada um com a linha de máximo dele, como os do
   * sistema. Uma lista congelada no carregamento perderia o recurso que a
   * mesa criou depois.
   */
  recursos: {
    label: "PYRO.Efeitos.Cat.recursos",
    alvos: () => ({
      "system.recursos.pv.bonus": "PYRO.Efeitos.Alvo.pvBonus",
      "system.pvPorVigBonus": "PYRO.Efeitos.Alvo.pvPorVigBonus",
      "system.recursos.estamina.bonus": "PYRO.Efeitos.Alvo.estaminaBonus",
      "system.estaminaPorVigBonus": "PYRO.Efeitos.Alvo.estaminaPorVigBonus",
      "system.recursos.mana.bonus": "PYRO.Efeitos.Alvo.manaBonus",
      "system.recursos.energia.bonus": "PYRO.Efeitos.Alvo.energiaBonus",
      "system.recursos.vontade.bonus": "PYRO.Efeitos.Alvo.vontadeBonus",
      ...Object.fromEntries(Object.entries(PYRO.recursosCustom ?? {}).map(([chave, cfg]) => [
        `system.recursos.${chave}.bonus`,
        game.i18n.format("PYRO.Efeitos.Alvo.recursoBonus", { nome: game.i18n.localize(cfg.label) })
      ])),
      "system.regeneracao": "PYRO.Efeitos.Alvo.regeneracao"
    })
  },
  defesasCategoria: {
    label: "PYRO.Efeitos.Cat.defesasCategoria",
    alvos: Object.fromEntries(Object.entries(PYRO.categoriasDano)
      .map(([k, label]) => [`system.defesas.categorias.${k}`, label]))
  },
  defesasTipo: {
    label: "PYRO.Efeitos.Cat.defesasTipo",
    alvos: Object.fromEntries(Object.entries(PYRO.tiposDano)
      .map(([k, cfg]) => [`system.defesas.tipos.${k}`, cfg.label]))
  },
  /*
   * Reação conta dado, não ponto. Na linha dos dados, somar põe dados a mais
   * (as faces são as do sistema, então "+2" no bloqueio é mais 2d4) e
   * multiplicar multiplica quantos dados rolam (2d4 ×1,5 vira 3d4). A linha
   * do resultado multiplica o total rolado.
   */
  reacoes: {
    label: "PYRO.Efeitos.Cat.reacoes",
    alvos: {
      "system.bloqueioBonus": "PYRO.Efeitos.Alvo.bloqueioBonus",
      "system.esquivaBonus": "PYRO.Efeitos.Alvo.esquivaBonus",
      "system.bloqueioMultResultado": "PYRO.Efeitos.Alvo.bloqueioResultado",
      "system.esquivaMultResultado": "PYRO.Efeitos.Alvo.esquivaResultado"
    }
  },
  /*
   * Perícias: um bônus fixo ou vantagens nos testes daquela perícia. Perícia
   * é item, não campo do ator, então a linha vai para as flags e cada teste
   * a lê na hora de rolar (ver ajustesDePericia). Valor negativo pesa
   * contra: -2 tira do total, e vantagem negativa vira desvantagem.
   */
  periciaBonus: {
    label: "PYRO.Efeitos.Cat.periciaBonus",
    alvos: alvosDePericia
  },
  periciaVantagem: {
    label: "PYRO.Efeitos.Cat.periciaVantagem",
    alvos: alvosDePericia
  },
  condicao: {
    label: "PYRO.Efeitos.Cat.condicao",
    alvos: Object.fromEntries(Object.entries(PYRO.condicoes)
      .map(([k, cfg]) => [k, cfg.label]))
  },
  /*
   * Dano não é uma alteração de campo do ator: é uma rolagem a mais que entra
   * no ataque ou na magia. Por isso a linha guarda uma fórmula ("2d6+2") no
   * lugar do valor, e o "alvo" é o tipo de dano. Fica na mesma lista para o
   * jogador não ter que aprender uma segunda tela.
   */
  dano: {
    label: "PYRO.Efeitos.Cat.dano",
    alvos: {
      "": "PYRO.Efeitos.DanoHerdado",
      ...Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, cfg]) => [k, cfg.label]))
    }
  },
  // Multiplica o TOTAL rolado, não os dados: o Pugilista de +25% por nível é
  // "1 + 0.25 * @nvl", e um efeito que corta dano pela metade é "0.5".
  multDano: {
    label: "PYRO.Efeitos.Cat.multDano",
    alvos: {
      "": "PYRO.Efeitos.MultDanoTodos",
      ...Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, cfg]) => [k, cfg.label]))
    }
  },
  /*
   * Alcance. Também não é campo do ator: ele mora na arma, no traço da
   * técnica e no escalonamento da magia, então a linha guarda a operação numa
   * flag e quem usa o item aplica na hora.
   *
   * A linha não escolhe alvo. O alcance mexido é o do que o efeito alcança —
   * sem restrição, o de tudo que o personagem usar; preso à Cauda, só o dela.
   * Um efeito preso a uma arma vale também na técnica que golpeia com ela,
   * porque o alcance daquele golpe é o da arma.
   */
  alcance: {
    label: "PYRO.Efeitos.Cat.alcance",
    alvos: {}
  },
  /*
   * Custo de usar alguma coisa: ações e os recursos que o sistema realmente
   * cobra hoje. PV fica de fora porque nada o cobra como custo — o que tira
   * vida é dano, e dano tem o caminho dele. A lista é função porque os
   * recursos de raça são configuração do mundo — um congelado no
   * carregamento perderia o que a mesa criou depois.
   */
  custo: {
    label: "PYRO.Efeitos.Cat.custo",
    alvos: () => ({
      acoes: "PYRO.Acoes",
      mana: "PYRO.Recursos.mana",
      estamina: "PYRO.Recursos.estamina",
      energia: "PYRO.Recursos.energia",
      vontade: "PYRO.Recursos.vontade",
      ...Object.fromEntries(Object.entries(PYRO.recursosCustom ?? {})
        .map(([chave, cfg]) => [chave, cfg.label]))
    })
  },
  movimento: {
    label: "PYRO.Efeitos.Cat.movimento",
    alvos: {
      "system.velocidadeBonus": "PYRO.Efeitos.Alvo.velocidadeBonus",
      "system.velocidadeMult": "PYRO.Efeitos.Alvo.velocidadeMult",
      // Voo e natação são deslocamentos próprios, fora do bônus terrestre
      // (ver actor-data): o efeito mexe direto no campo de cada um.
      "system.deslocamentoAereo": "PYRO.Efeitos.Alvo.deslocamentoAereo",
      "system.deslocamentoNatacao": "PYRO.Efeitos.Alvo.deslocamentoNatacao"
    }
  },
  /*
   * Luz que o personagem emite, em metros. O valor é o raio: "Normal" é a luz
   * em que se enxerga, "Penumbra" é até onde ela ainda chega fraca. Uma tocha
   * é normal 6 e penumbra 12; uma magia que só dá um brilho fraco tem só a
   * penumbra. Enquanto o efeito valer, o token acende (ver PyroTokenDocument).
   *
   * Os modos valem como em qualquer linha: somar acumula (duas tochas dobram
   * o raio), e quem quiser que a segunda fonte só valha se for maior escreve
   * a linha como mínimo.
   */
  luz: {
    label: "PYRO.Efeitos.Cat.luz",
    alvos: {
      "system.luz.normal": "PYRO.Efeitos.Alvo.luzNormal",
      "system.luz.penumbra": "PYRO.Efeitos.Alvo.luzPenumbra"
    }
  },
  /*
   * O tamanho do contador do turno: ações no próprio turno, reações no dos
   * outros. Um efeito de "+1 ação" soma aqui, um de "só 3 ações" substitui.
   */
  economia: {
    label: "PYRO.Efeitos.Cat.economia",
    alvos: {
      "system.acoesMax": "PYRO.Efeitos.Alvo.acoesMax",
      "system.reacoesMax": "PYRO.Efeitos.Alvo.reacoesMax"
    }
  },
  inventario: {
    label: "Inventário",
    alvos: {
      ...Object.fromEntries(Object.entries(PYRO.partesCorpo).map(([k, v]) => [`system.inventario.pontos.${k}`, v])),
      "system.inventario.linhas": "Inventário pessoal — linhas",
      "system.inventario.colunas": "Inventário pessoal — colunas",
      "system.inventario.maosDireitas": "Mãos direitas — ajuste de quantidade",
      "system.inventario.maosEsquerdas": "Mãos esquerdas — ajuste de quantidade",
      "system.maos": "Mãos — quantidade total"
    }
  },
  outros: {
    label: "PYRO.Efeitos.Cat.outros",
    alvos: {
      "system.det": "PYRO.DET",
      "system.dinheiro": "PYRO.Dinheiro",
      "system.tamanhoMod": "PYRO.Efeitos.Alvos.tamanhoMod",
      "system.tamanho": "PYRO.Efeitos.Alvos.tamanho",
      // Alcance do corpo, o que a criatura toca sem arma nenhuma. Entra em
      // todo ataque de arma (ver alcanceDaArma) e, multiplicado por quatro,
      // na zona em que se acerta sem teste de mira.
      "system.alcanceBonus": "PYRO.Efeitos.Alvos.alcanceBonus"
    }
  }
};

/**
 * Tipos de mudança dos efeitos; as chaves são as do núcleo (texto, não modo
 * numérico). "upgrade" é o piso ("no mínimo X") e "downgrade" o teto — os
 * rótulos traduzem isso, não o nome interno.
 */
PYRO.modosEfeito = {
  add: "PYRO.Efeitos.Modo.somar",
  multiply: "PYRO.Efeitos.Modo.multiplicar",
  override: "PYRO.Efeitos.Modo.substituir",
  upgrade: "PYRO.Efeitos.Modo.minimo",
  downgrade: "PYRO.Efeitos.Modo.maximo"
};

/**
 * Nomes (normalizados) das perícias que o sistema procura sozinho. A mesa cria
 * a perícia com esse nome e ela passa a valer: sobrecarga cobre o teste de
 * passar do limite na magia e na técnica, mirar cobre o tiro à distância.
 *
 * Sem a perícia o teste continua acontecendo, como qualquer teste sem treino
 * (SRD 3b): o ND dobra acima de 10.
 */
PYRO.NOME_PERICIA_SOBRECARGA = "sobrecarga";
PYRO.NOME_PERICIA_MIRA = "mirar";
/** Furtividade: a que a Invisibilidade dá vantagem. */
PYRO.NOME_PERICIA_FURTIVIDADE = "furtividade";
/** Ensino: o teste do professor em Aprender com professor. */
PYRO.NOME_PERICIA_ENSINO = "ensino";

/**
 * Aprender com professor (SRD 4.5): penalidades do ND do teste de Ensino pela
 * área do que se ensina e pela dificuldade do assunto.
 */
PYRO.aprendizado = {
  areas: {
    geral:    { label: "PYRO.Aprendizado.Areas.geral",    penalidade: 0 },
    arte:     { label: "PYRO.Aprendizado.Areas.arte",     penalidade: 2 },
    medicina: { label: "PYRO.Aprendizado.Areas.medicina", penalidade: 4 },
    magia:    { label: "PYRO.Aprendizado.Areas.magia",    penalidade: 6 }
  },
  dificuldades: {
    rotineira:    { label: "PYRO.Rolagem.rotineira",    penalidade: 0 },
    dificil:      { label: "PYRO.Rolagem.dificil",      penalidade: 4 },
    muitoDificil: { label: "PYRO.Rolagem.muitoDificil", penalidade: 6 }
  }
};

/**
 * Modos de uma linha de Custo: somar com sinal ("-2 mana") ou multiplicar
 * ("0.5" corta pela metade, "2" dobra). Substituir, mínimo e máximo ficam de
 * fora — o custo de um item é dele, e reescrevê-lo por efeito apagaria a
 * diferença entre uma magia barata e uma cara.
 */
PYRO.modosDeCusto = {
  add: "PYRO.Efeitos.Modo.somar",
  multiply: "PYRO.Efeitos.Modo.multiplicar"
};

/**
 * Modos de uma linha de Alcance. Os mesmos dois do custo, em tabela própria
 * porque as duas listas não respondem à mesma pergunta: somar metros e dobrar
 * metros são as operações que um alcance aceita, e o dia em que o alcance
 * precisar de um "mínimo" o custo não precisa ganhar um junto.
 */
PYRO.modosDeAlcance = {
  add: "PYRO.Efeitos.Modo.somar",
  multiply: "PYRO.Efeitos.Modo.multiplicar"
};

/** Altura, em metros, a partir da qual a queda causa dano (SRD 5.5). */
PYRO.QUEDA_MINIMA = 2;

/** Guia rápido de ações (SRD §5). */
PYRO.guiaAcoes = [
  "atacar", "mirar", "mover", "sacarArma", "tomarAr", "salto", "queda", "agarrar",
  "escalar", "furtividade", "bloquear", "esquivar", "cobertura",
  "ajudar", "foraDoTurno"
];

/**
 * Ações do Guia que o jogador pode clicar: o custo escrito, o tipo e o que
 * mais cobram. As que já têm um caminho próprio (mover, tomar ar) apontam
 * para ele, e as que viraram técnica básica (atacar, esquivar, bloquear)
 * abrem a técnica: o gasto sai de lá. As que não têm custo fixo
 * (furtividade, a conversão fora do turno) não são clicáveis.
 */
PYRO.acoesDoGuia = {
  atacar: { acoes: 2, basica: "atacar" },
  mirar: { acoes: 1, metodo: "mirar" },
  mover: { acoes: 1, metodo: "mover" },
  sacarArma: { acoes: 1 },
  tomarAr: { acoes: 1, metodo: "tomarAr" },
  salto: { acoes: 3, estamina: 15 },
  // Cair não é uma ação: a linha só abre a conta do dano.
  queda: { acoes: 0, metodo: "sofrerQueda" },
  agarrar: { acoes: 3, estamina: 10 },
  escalar: { acoes: 3, estamina: 20 },
  bloquear: { acoes: 1, tipo: "reacao", basica: "bloquear" },
  esquivar: { acoes: 1, tipo: "reacao", basica: "esquivar" },
  cobertura: { acoes: 1, tipo: "reacao", metodo: "tomarCobertura" },
  ajudar: { acoes: 1, tipo: "reacao" }
};
