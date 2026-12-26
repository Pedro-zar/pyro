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
 * conjuntos = os conjuntos a que o elemento pertence: dentro de cada um, os
 * elementos se combinam entre si (ver PYRO.combinacoes). Espaço não entra
 * em nenhum.
 * naoInicial = não pode ser a primeira afinidade do mago: o Espaço só se
 * aprende do nível 5 da conjuração em diante.
 */
PYRO.elementosPadrao = {
  fogo:   { label: "PYRO.Elementos.fogo",   conjuntos: ["basico"], grupo: "fogo",       tipoDano: "calor",   base: 3, porIntencao: 1,    faces: 6,  efeito: "PYRO.Elementos.Efeito.fogo" },
  agua:   { label: "PYRO.Elementos.agua",   conjuntos: ["basico"], grupo: "aguaGelo",   tipoDano: "impacto", base: 4, porIntencao: 1,    faces: 4,  efeito: "PYRO.Elementos.Efeito.agua",
            extras: [{ nome: "PYRO.Scaling.Molhado", base: 1, porIntencao: 1, faces: 0 }] },
  gelo:   { label: "PYRO.Elementos.gelo",   conjuntos: ["basico"], grupo: "aguaGelo",   tipoDano: "frio",    base: 4, porIntencao: 0.5,  faces: 8,  efeito: "PYRO.Elementos.Efeito.gelo",
            extras: [{ nome: "PYRO.Scaling.Friagem", base: 1, porIntencao: 1, faces: 0 }] },
  vento:  { label: "PYRO.Elementos.vento",  conjuntos: ["basico"], grupo: "arVento",    tipoDano: "impacto", base: 4, porIntencao: 1,    faces: 4,  efeito: "PYRO.Elementos.Efeito.vento",
            extras: [{ nome: "PYRO.Scaling.Empurrado", base: 1, porIntencao: 1, faces: 0 }] },
  terra:  { label: "PYRO.Elementos.terra",  conjuntos: ["basico"], grupo: "pedraTerra", tipoDano: "impacto", base: 3, porIntencao: 0.5,  faces: 12, efeito: "PYRO.Elementos.Efeito.terra",
            extras: [{ nome: "PYRO.Scaling.DefesaFisica", base: 1, porIntencao: 1, faces: 0 }] },
  raio:   { label: "PYRO.Elementos.raio",   conjuntos: ["basico"], grupo: "raio",       tipoDano: "energia", base: 2, porIntencao: 0.25, faces: 10, efeito: "PYRO.Elementos.Efeito.raio",
            extras: [{ nome: "PYRO.Scaling.Corrente", base: 0.5, porIntencao: 0.5, faces: 0 }] },
  vida:   { label: "PYRO.Elementos.vida",   conjuntos: ["yang", "yinYang"], grupo: "vida",       tipoDano: "cura",    base: 2, porIntencao: 1,    faces: 8,  efeito: "PYRO.Elementos.Efeito.vida" },
  mente:  { label: "PYRO.Elementos.mente",  conjuntos: ["yin", "yinYang"], grupo: "mente",      tipoDano: "mental",  base: 1, porIntencao: 1,    faces: 6,  efeito: "PYRO.Elementos.Efeito.mente",
            extras: [{ nome: "PYRO.Scaling.CondicoesMentais", base: 0, porIntencao: 1, faces: 0 }] },
  morte:  { label: "PYRO.Elementos.morte",  conjuntos: ["yin", "yinYang"], grupo: "morte",      tipoDano: "indefinido", base: 2, porIntencao: 1, faces: 12, efeito: "PYRO.Elementos.Efeito.morte", subjulgar: true },
  espaco: { label: "PYRO.Elementos.espaco", naoInicial: true, conjuntos: [], grupo: "espaco",     tipoDano: "",        base: 0, porIntencao: 0,   faces: 0,  efeito: "PYRO.Elementos.Efeito.espaco" }
};

PYRO.elementos = foundry.utils.deepClone(PYRO.elementosPadrao);

/**
 * Conjuntos de elementos. Um elemento pode estar em mais de um, e combina
 * com os colegas de cada conjunto em que está.
 */
PYRO.conjuntosPadrao = {
  basico:  { label: "PYRO.Conjuntos.basico" },
  yin:     { label: "PYRO.Conjuntos.yin" },
  yang:    { label: "PYRO.Conjuntos.yang" },
  yinYang: { label: "PYRO.Conjuntos.yinYang" }
};

PYRO.conjuntos = foundry.utils.deepClone(PYRO.conjuntosPadrao);

/** A chave de uma combinação: os elementos dela em ordem, "agua+fogo". */
PYRO.chaveDaCombinacao = componentes => [...new Set(componentes)].sort().join("+");

/** Os elementos de uma combinação, a partir da chave dela. */
PYRO.componentesDaCombinacao = chave => String(chave ?? "").split("+").filter(Boolean);

/**
 * Combinações de elementos. Uma combinação é um elemento próprio, com os
 * dados, o tipo de dano e o efeito dela, e é aprendida como afinidade: quem
 * tem Fogo e Vento pode gastar uma afinidade nova em Calor (ver
 * PYRO.afinidadesValidas). Uma magia de Fogo + Vento continua sendo duas
 * runas, e não uma magia de Calor.
 *
 * `restrita` tira a combinação dessa escolha: Tempo e Sagrado são de magos
 * específicos, e ainda não há como aprendê-los.
 *
 * A tabela das configurações mostra todas as combinações de 2 e de 3
 * elementos de cada conjunto (ver combinacoesDosConjuntos), mesmo as que
 * ainda não têm nome. Só as com nome viram elemento. As de 4 ou mais
 * elementos são criadas à mão; aqui ficam as que já nascem com nome.
 */
PYRO.combinacoesPadrao = {
  "agua+fogo":       { label: "PYRO.Combinacoes.vapor" },
  "agua+raio":       { label: "PYRO.Combinacoes.tempestade" },
  "agua+terra":      { label: "PYRO.Combinacoes.madeira" },
  "fogo+vento":      { label: "PYRO.Combinacoes.calor" },
  "fogo+raio":       { label: "PYRO.Combinacoes.plasma" },
  "fogo+terra":      { label: "PYRO.Combinacoes.magma" },
  "raio+vento":      { label: "PYRO.Combinacoes.vendaval" },
  "terra+vento":     { label: "PYRO.Combinacoes.magnetismo" },
  "raio+terra":      { label: "PYRO.Combinacoes.explosao" },
  "agua+fogo+vento": { label: "PYRO.Combinacoes.arcoIris" },
  "agua+terra+vento": { label: "PYRO.Combinacoes.acido" },
  "fogo+terra+vento": { label: "PYRO.Combinacoes.poeira" },
  "agua+fogo+raio+terra+vento": { label: "PYRO.Combinacoes.tempo", restrita: true },
  "mente+morte+vida": { label: "PYRO.Combinacoes.sagrado", restrita: true }
};

PYRO.combinacoes = foundry.utils.deepClone(PYRO.combinacoesPadrao);

/** Os campos de uma combinação que ainda não foi escrita. */
PYRO.combinacaoVazia = () => ({
  label: "", tipoDano: "", base: 0, porIntencao: 0, faces: 0, efeito: "", restrita: false
});

/** Os elementos que não são combinação: os que a mesa escreve à mão. */
PYRO.elementosBase = (elementos = PYRO.elementos) =>
  Object.fromEntries(Object.entries(elementos).filter(([, cfg]) => !cfg.componentes));

/**
 * As chaves de todas as combinações de 2 e de 3 elementos dentro de cada
 * conjunto, sem repetir a que dois conjuntos geram (Morte + Mente sai do Yin
 * e do Yin Yang, e é uma só).
 *
 * Elementos da mesma afinidade (o mesmo `grupo`) contam como um só, o
 * primeiro da tabela: quem tem Água tem Gelo, então Gelo + Vento não existe
 * separado de Água + Vento.
 */
PYRO.combinacoesDosConjuntos = (elementos = PYRO.elementosBase(), conjuntos = PYRO.conjuntos) => {
  const chaves = new Set();
  for (const conjunto of Object.keys(conjuntos)) {
    const grupos = new Set();
    const membros = Object.entries(elementos)
      .filter(([, cfg]) => (cfg.conjuntos ?? []).includes(conjunto))
      .filter(([chave, cfg]) => {
        const grupo = cfg.grupo || chave;
        return grupos.has(grupo) ? false : !!grupos.add(grupo);
      })
      .map(([chave]) => chave).sort();
    for (let a = 0; a < membros.length; a++) {
      for (let b = a + 1; b < membros.length; b++) {
        chaves.add(PYRO.chaveDaCombinacao([membros[a], membros[b]]));
        for (let c = b + 1; c < membros.length; c++) {
          chaves.add(PYRO.chaveDaCombinacao([membros[a], membros[b], membros[c]]));
        }
      }
    }
  }
  // Pares antes dos trios, e cada grupo em ordem alfabética.
  return [...chaves].sort((x, y) =>
    (x.split("+").length - y.split("+").length) || x.localeCompare(y));
};

/** A chave de elemento de uma combinação: "agua+fogo" vira "agua_fogo". */
PYRO.elementoDaCombinacao = chave => String(chave).replaceAll("+", "_");

/**
 * Põe em PYRO.elementos as combinações que têm nome e cujos elementos
 * existem. Elas levam `componentes`, que é o que as separa dos elementos
 * escritos à mão.
 */
PYRO.construirCombinacoes = () => {
  const base = PYRO.elementosBase();
  const saida = { ...base };
  for (const [chave, cfg] of Object.entries(PYRO.combinacoes ?? {})) {
    const componentes = PYRO.componentesDaCombinacao(chave);
    if (componentes.length < 2 || !componentes.every(c => base[c])) continue;
    if (!String(cfg?.label ?? "").trim()) continue;
    saida[PYRO.elementoDaCombinacao(chave)] = { ...PYRO.combinacaoVazia(), ...cfg, componentes };
  }
  PYRO.elementos = saida;
  return saida;
};

/**
 * As afinidades que valem, de uma lista escrita na ordem em que o mago as
 * aprendeu (SRD 3.3). Cada vaga é um elemento novo, e a regra é a mesma em
 * todas: um elemento de afinidade, ou uma combinação dos que ele já tem.
 *
 *   - passou do número de vagas: não vale;
 *   - elemento `naoInicial` (Espaço) na primeira vaga: não vale;
 *   - combinação cujos elementos não vieram todos antes dela: não vale
 *     (Fogo e depois Morte não combinam em nada);
 *   - combinação restrita ou sem nome: não vale.
 *
 * @param {object[]} lista as afinidades do Caminho: [{ tipo, outro }].
 * @param {number} [vagas] quantas o nível libera (ver afinidadesPermitidas).
 * @returns {boolean[]} para cada linha da lista, se ela vale.
 */
PYRO.afinidadesValidas = (lista, vagas = Infinity) => {
  const tem = new Set();
  return (lista ?? []).map((af, i) => {
    if (i >= vagas) return false;
    if (af?.tipo === "outro") return true;
    const cfg = PYRO.afinidades[af?.tipo];
    if (!cfg) return false;
    if (cfg.componentes) return cfg.componentes.every(c => tem.has(c));
    if (i === 0 && cfg.elementos.every(e => PYRO.elementos[e]?.naoInicial)) return false;
    cfg.elementos.forEach(e => tem.add(e));
    return true;
  });
};

/**
 * Afinidades: derivadas dos elementos pelo campo grupo. Um grupo com mais de
 * um elemento vira uma afinidade só (Água/Gelo libera as duas runas).
 * "outro" é texto livre pra elementos customizados da mesa.
 */
PYRO.construirAfinidades = () => {
  const grupos = {};
  for (const [chave, cfg] of Object.entries(PYRO.elementosBase())) {
    const g = cfg.grupo || chave;
    grupos[g] ??= { rotulos: [], elementos: [] };
    grupos[g].rotulos.push(game.i18n.localize(cfg.label));
    grupos[g].elementos.push(chave);
  }
  const out = {};
  for (const [g, dados] of Object.entries(grupos)) {
    out[g] = { label: dados.rotulos.join("/"), elementos: dados.elementos };
  }
  /*
   * Cada combinação que se pode aprender é uma afinidade própria, de um
   * elemento só. `componentes` diz o que o mago precisa ter antes.
   */
  for (const [chave, cfg] of Object.entries(PYRO.elementos)) {
    if (!cfg.componentes || cfg.restrita) continue;
    out[chave] = { label: game.i18n.localize(cfg.label), elementos: [chave], componentes: [...cfg.componentes] };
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
PYRO.formasMagiaPadrao = {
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
  },
  // Fora do SRD: os círculos são provisórios, e a mesa acerta nas configurações.
  apertar: {
    label: "PYRO.Formas.apertar", circulo: 2,
    scalings: [
      { nome: "PYRO.Scaling.Tamanho", base: 1, porIntencao: 1, faces: 0 },
      { nome: "PYRO.Scaling.Alcance", base: 6, porIntencao: 0, faces: 0 }
    ]
  },
  manifestar: {
    label: "PYRO.Formas.manifestar", circulo: 2,
    scalings: [{ nome: "PYRO.Scaling.DuracaoMinutos", base: 1, porIntencao: 1, faces: 0 }]
  },
  barreira: {
    label: "PYRO.Formas.barreira", circulo: 2,
    scalings: [{ nome: "PYRO.Scaling.DuracaoGolpes", base: 1, porIntencao: 1, faces: 0 }]
  }
};

/** As formas valendo: as do sistema com o que o mestre editou, mais as dele. */
PYRO.formasMagia = foundry.utils.deepClone(PYRO.formasMagiaPadrao);

/**
 * Gestos modificadores (SRD 8.8). Não têm Intenção nem custo próprio: cada
 * uso soma 1 ao círculo da magia, e cada um afeta uma forma escolhida. A
 * regra de cada um mora em calcular (magia.mjs), pelo campo `regra`.
 *
 * A lista é o padrão do sistema; a mesa edita, tira e cria nas
 * configurações. A regra "trocaTipo" troca o dano físico da
 * magia por outro físico (SRD 8.6): o `tipo` escrito no modificador, ou,
 * sem ele, o escolhido na conjuração.
 */
PYRO.modificadoresMagiaPadrao = {
  dividir:     { regra: "dividir", label: "PYRO.Modificadores.dividir",     dica: "PYRO.Modificadores.Dica.dividir" },
  amplo:       { regra: "amplo", label: "PYRO.Modificadores.amplo",       dica: "PYRO.Modificadores.Dica.amplo" },
  persistente: { regra: "persistente", label: "PYRO.Modificadores.persistente", dica: "PYRO.Modificadores.Dica.persistente" },
  potente:     { regra: "potente", label: "PYRO.Modificadores.potente",     dica: "PYRO.Modificadores.Dica.potente" },
  longo:       { regra: "longo", label: "PYRO.Modificadores.longo",       dica: "PYRO.Modificadores.Dica.longo" },
  preciso:     { regra: "preciso", label: "PYRO.Modificadores.preciso",     dica: "PYRO.Modificadores.Dica.preciso" },
  aprimorado:  { regra: "aprimorado", label: "PYRO.Modificadores.aprimorado",  dica: "PYRO.Modificadores.Dica.aprimorado" },
  // Trocam o dano físico da magia pelo tipo de cada um (SRD 8.6).
  lamina:      { label: "PYRO.Modificadores.lamina",      dica: "PYRO.Modificadores.Dica.lamina",  regra: "trocaTipo", tipo: "cortante" },
  lanca:       { label: "PYRO.Modificadores.lanca",       dica: "PYRO.Modificadores.Dica.lanca",   regra: "trocaTipo", tipo: "perfurante" },
  martelo:     { label: "PYRO.Modificadores.martelo",     dica: "PYRO.Modificadores.Dica.martelo", regra: "trocaTipo", tipo: "impacto" }
};

PYRO.modificadoresMagia = foundry.utils.deepClone(PYRO.modificadoresMagiaPadrao);

/**
 * O que um modificador pode fazer. A conta de cada regra mora em calcular
 * (magia.mjs); um modificador criado pela mesa escolhe uma destas.
 */
PYRO.regrasDeModificador = {
  dividir: "PYRO.Modificadores.dividir",
  amplo: "PYRO.Modificadores.amplo",
  persistente: "PYRO.Modificadores.persistente",
  potente: "PYRO.Modificadores.potente",
  longo: "PYRO.Modificadores.longo",
  preciso: "PYRO.Modificadores.preciso",
  aprimorado: "PYRO.Modificadores.aprimorado",
  trocaTipo: "PYRO.Modificadores.trocaTipo"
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

/**
 * Magia com mais de uma fonte de dano rola 75% de cada uma (SRD 8.6). Fonte
 * é cada runa de elemento que rola dano ou cura: Fogo + Vento, Fogo + Vida e
 * duas runas de Fogo são duas fontes. Morte não conta, porque não causa dano
 * direto, e uma combinação aprendida como afinidade (Calor) é uma runa só.
 * Os gestos e os modificadores não entram na conta.
 */
PYRO.FATOR_VARIOS_ELEMENTOS = 0.75;
