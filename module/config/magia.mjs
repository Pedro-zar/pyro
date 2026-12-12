/**
 * Magia: elementos, formas, modificadores e as regras da Intenção.
 * Parte do PYRO: todas as tabelas escrevem no mesmo objeto (ver config.mjs).
 */
import { PYRO } from "./base.mjs";
import { caminho } from "../sistema.mjs";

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
 * depois, pelas configurações. A regra "trocaTipo" troca o dano físico da
 * magia por outro físico (SRD 8.6): o `tipo` escrito no modificador, ou,
 * sem ele, o escolhido na conjuração.
 */
PYRO.modificadoresMagia = {
  dividir:     { label: "PYRO.Modificadores.dividir",     dica: "PYRO.Modificadores.Dica.dividir" },
  amplo:       { label: "PYRO.Modificadores.amplo",       dica: "PYRO.Modificadores.Dica.amplo" },
  persistente: { label: "PYRO.Modificadores.persistente", dica: "PYRO.Modificadores.Dica.persistente" },
  potente:     { label: "PYRO.Modificadores.potente",     dica: "PYRO.Modificadores.Dica.potente" },
  longo:       { label: "PYRO.Modificadores.longo",       dica: "PYRO.Modificadores.Dica.longo" },
  preciso:     { label: "PYRO.Modificadores.preciso",     dica: "PYRO.Modificadores.Dica.preciso" },
  aprimorado:  { label: "PYRO.Modificadores.aprimorado",  dica: "PYRO.Modificadores.Dica.aprimorado" },
  // Trocam o dano físico da magia pelo tipo de cada um (SRD 8.6).
  lamina:      { label: "PYRO.Modificadores.lamina",      dica: "PYRO.Modificadores.Dica.lamina",  regra: "trocaTipo", tipo: "cortante" },
  lanca:       { label: "PYRO.Modificadores.lanca",       dica: "PYRO.Modificadores.Dica.lanca",   regra: "trocaTipo", tipo: "perfurante" },
  martelo:     { label: "PYRO.Modificadores.martelo",     dica: "PYRO.Modificadores.Dica.martelo", regra: "trocaTipo", tipo: "impacto" }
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
