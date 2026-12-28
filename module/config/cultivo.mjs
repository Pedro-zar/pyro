/**
 * Feitiçaria: o cultivo de energia (da Condensação de QI à Busca do Dao) e
 * os níveis de sucesso de um teste.
 * Parte do PYRO: todas as tabelas escrevem no mesmo objeto (ver config.mjs).
 */
import { PYRO } from "./base.mjs";

/** A perícia de regra do cultivo: cultivar e romper o nível rolam com ela. */
PYRO.NOME_PERICIA_CULTIVO = "cultivo";
PYRO.ATRIBUTO_DO_CULTIVO = "sab";

/** Os atributos que o cultivo fortalece ("+1 em um atributo físico"). */
PYRO.ATRIBUTOS_FISICOS = ["for", "vig", "des", "agi"];
/** Os que um pilar da fundação fortalece: os físicos ou a Presença. */
PYRO.ATRIBUTOS_DO_PILAR = [...PYRO.ATRIBUTOS_FISICOS, "pre"];

/**
 * Os tipos de feitiço, em círculo: cada um é vizinho do anterior e do
 * seguinte, e o último do primeiro. O feiticeiro tem afinidade com um deles
 * (ver PYRO.afinidadesDeFeitico).
 */
PYRO.tiposDeFeitico = {
  emissao: "PYRO.Feitico.Tipo.emissao",
  fortificacao: "PYRO.Feitico.Tipo.fortificacao",
  transmutacao: "PYRO.Feitico.Tipo.transmutacao",
  conjuracao: "PYRO.Feitico.Tipo.conjuracao",
  especializacao: "PYRO.Feitico.Tipo.especializacao",
  manipulacao: "PYRO.Feitico.Tipo.manipulacao"
};

/** As categorias de habilidade que um feitiço pode ter: sempre algo ativo. */
PYRO.CATEGORIAS_DE_FEITICO = ["ativavel", "transformacao"];

/** O custo de um feitiço por Intenção: energia e estamina, na curva da mana (1, 3, 6, 10…). */
PYRO.custosDoFeitico = () => [{ recurso: "energia", base: 1 }, { recurso: "estamina", base: 1 }];

/** O tipo que só o especialista alcança: para os outros vale sempre 0. */
PYRO.TIPO_ESPECIALISTA = "especializacao";

/** A afinidade pela distância no círculo: o próprio tipo, o vizinho, o seguinte e o oposto. */
PYRO.AFINIDADE_POR_DISTANCIA = [100, 80, 60, 40];

/**
 * Quanto o feiticeiro tem de afinidade com cada tipo de feitiço, em %, pela
 * distância até o tipo dele no círculo. Especialização é 0 para todos menos
 * o especialista, que a tem em 100.
 * @param {string} tipo a afinidade do feiticeiro; sem ela, tudo é 0.
 * @returns {Record<string, number>}
 */
PYRO.afinidadesDeFeitico = tipo => {
  const circulo = Object.keys(PYRO.tiposDeFeitico);
  const meu = circulo.indexOf(tipo);
  return Object.fromEntries(circulo.map((chave, i) => {
    if (meu < 0) return [chave, 0];
    if (chave === PYRO.TIPO_ESPECIALISTA && tipo !== PYRO.TIPO_ESPECIALISTA) return [chave, 0];
    const passos = Math.abs(i - meu);
    return [chave, PYRO.AFINIDADE_POR_DISTANCIA[Math.min(passos, circulo.length - passos)] ?? 0];
  }));
};

/**
 * Níveis de sucesso, pela margem do teste (total - ND). A lista vai do pior
 * para o melhor, e cada nível vale da margem `de` para cima. É uma tabela do
 * sistema inteiro: o cultivo é só o primeiro a usá-la (ver sucesso.mjs).
 */
PYRO.niveisDeSucesso = [
  { chave: "catastrofica",   de: -Infinity, passou: false, label: "PYRO.Sucesso.catastrofica" },
  { chave: "falha",          de: -9,        passou: false, label: "PYRO.Sucesso.falha" },
  { chave: "quase",          de: -2,        passou: false, label: "PYRO.Sucesso.quase" },
  { chave: "sucesso",        de: 0,         passou: true,  label: "PYRO.Sucesso.sucesso" },
  { chave: "bom",            de: 5,         passou: true,  label: "PYRO.Sucesso.bom" },
  { chave: "extraordinario", de: 10,        passou: true,  label: "PYRO.Sucesso.extraordinario" }
];

/*
 * Um nível da Condensação de QI:
 *   energia    quanto se acumula para tentar chegar a ele (0 = a definir:
 *              o nível ainda não pode ser rompido).
 *   nd         a dificuldade do teste de Cultivo para romper.
 *   gargalo    marca de tabela: o ND salta mais que o comum.
 *   perdido    só com as técnicas perdidas (ver cultivo.habilidadePerdida).
 *   atributo   +1 num atributo físico, à escolha.
 *   vida       +N de vida por VIG.
 *   guarda     +N de guarda por AGI.
 *   estamina   +N de estamina por VIG.
 *   dobra      daqui em diante a energia da condensação vale em dobro.
 *   cultivoAte a perícia Cultivo passa a poder subir até este nível.
 */
const nivel = (energia, nd, extras = {}) => ({
  energia, nd, gargalo: false, perdido: false, atributo: false, vida: 0, guarda: 0, estamina: 0, dobra: false, ...extras
});

const pilar = (estagio, extras = {}) => ({
  estagio, pinaculo: false, atributo: false, vida: 0, guarda: 0, estamina: 0, ...extras
});

/**
 * O cultivo do feiticeiro. A energia máxima é 1 por nível de condensação
 * (em dobro do 11 em diante), vezes o que os pilares da fundação dão.
 *
 * Os estágios seguem todos a mesma linha: acumular energia com a ação de
 * cultivar (1 teste de Cultivo contra `ndCultivar`) e gastá-la para avançar.
 * A fundação e os seguintes ainda não têm os números; ND 0 é "a definir", e
 * vale o do estágio anterior.
 */
PYRO.cultivoPadrao = {
  /*
   * O nome da habilidade que libera os níveis perdidos (10 em diante). Em
   * branco, ninguém os alcança e eles nem aparecem: o único caminho depois
   * do 9 são os pilares.
   */
  habilidadePerdida: "",
  // Quantas vezes o talento inato entra na energia ganha, por nível de sucesso.
  ganho: { catastrofica: 0, falha: 1, quase: 1, sucesso: 2, bom: 3, extraordinario: 4 },
  // A partir de que nível de condensação se aprendem feitiços: é o que abre
  // a lista deles na ficha. Antes disso há energia, mas não o que fazer com ela.
  nivelDosFeiticos: 2,
  // O talento vai até aqui, e o último ponto vale o dobro do anterior (54 = 106).
  talentoMaximo: 54,
  /*
   * Os estágios do Reino Espiritual, na ordem. `imortal` é o que vem depois
   * dele (o Reino Imortal): está aqui só para ter nome, e não é nível de
   * pílula.
   */
  estagios: {
    condensacao: { label: "PYRO.Cultivo.Estagio.condensacao", ndCultivar: 12 },
    fundacao: { label: "PYRO.Cultivo.Estagio.fundacao", ndCultivar: 0 },
    nucleo: { label: "PYRO.Cultivo.Estagio.nucleo", ndCultivar: 0 },
    alma: { label: "PYRO.Cultivo.Estagio.alma", ndCultivar: 0 },
    separacao: { label: "PYRO.Cultivo.Estagio.separacao", ndCultivar: 0 },
    dao: { label: "PYRO.Cultivo.Estagio.dao", ndCultivar: 0 },
    imortal: { label: "PYRO.Cultivo.Estagio.imortal", ndCultivar: 0, alem: true }
  },
  /*
   * Formação do Núcleo: os pilares derretem num núcleo, que tem uma cor. A
   * dourada é a perfeita, só de quem teve a fundação perfeita (os dez
   * pilares sem rachadura).
   */
  nucleo: {
    subestagios: ["inicial", "intermediario", "avancado", "grandeCirculo"],
    cores: ["misturada", "carmesim", "verde", "laranja", "violeta", "dourada"],
    corPerfeita: "dourada"
  },
  /*
   * Alma Nascente: de 1 a 4 almas em volta do núcleo (5 com a fundação
   * perfeita). Cada uma multiplica uma afinidade de feitiço por `fator`,
   * da maior para a menor (ver afinidadesComAlmas em cultivo-regras.mjs).
   */
  alma: {
    subestagios: ["inicial", "intermediario", "avancado", "grandeCirculo"],
    minimo: 1,
    maximo: 4,
    maximoPerfeito: 5,
    fator: 1.25
  },
  /*
   * Separação Espiritual: três separações, uma por nível, cada uma com uma
   * categoria. As `perfeitas` pedem a fundação perfeita. `falha` só existe
   * na terceira: quem falha fica na Separação em vez de subir.
   */
  separacao: {
    quantidade: 3,
    categorias: ["mortal", "celestial", "nebuloso", "frutoDoDao", "eterno"],
    perfeitas: ["frutoDoDao", "eterno"],
    falha: "falha"
  },
  /*
   * Busca do Dao: o Corpo e o Espírito sobem separados. Um no pico e o outro
   * não é o Meio Passo; os dois no pico, Imortal.
   */
  dao: {
    subestagios: ["inicial", "intermediario", "avancado", "pico"],
    pico: "pico"
  },
  niveis: [
    nivel(60, 15),
    nivel(330, 17),
    nivel(700, 19, { atributo: true }),
    nivel(900, 21, { atributo: true }),
    nivel(1350, 26, { gargalo: true, guarda: 1 }),
    nivel(1400, 28, { atributo: true }),
    nivel(2100, 33, { gargalo: true, estamina: 1 }),
    nivel(2200, 35, { atributo: true }),
    nivel(3300, 40, { gargalo: true, guarda: 1 }),
    nivel(3350, 45, { perdido: true, vida: 1 }),
    nivel(3400, 50, { perdido: true, dobra: true }),
    nivel(3450, 55, { perdido: true, cultivoAte: 20 }),
    nivel(3500, 60, { perdido: true })
  ],
  pilares: {
    // A partir de que nível de condensação se pode erguer o primeiro pilar.
    nivelMinimo: 9,
    maximo: 9,
    // Quanto cada pilar soma ao multiplicador, pelo número de rachaduras:
    // 0 perfeito, 1 sem falhas, 2 fraturado, 3 ou mais estilhaçado.
    valores: [2, 1.5, 1.25, 1.1],
    // O décimo pilar: só com os nove perfeitos e este nível de condensação.
    decimo: { nivel: 10 },
    /*
     * O que cada pilar dá além da energia, na ordem em que são erguidos, e
     * em que estágio da fundação ele deixa o feiticeiro. `pinaculo` é o
     * último pilar do estágio. Com nove é o Pseudo-Núcleo, a porta da
     * Formação do Núcleo.
     *   atributo  +1 num atributo físico ou em Presença, à escolha.
     *   vida, estamina  +N por VIG.
     *   guarda    +N de guarda por AGI.
     */
    beneficios: [
      pilar("inicial", { estamina: 1 }),
      pilar("inicial"),
      pilar("inicial", { pinaculo: true, atributo: true }),
      pilar("intermediario", { guarda: 1 }),
      pilar("intermediario"),
      pilar("intermediario", { pinaculo: true, atributo: true }),
      pilar("avancado", { estamina: 1 }),
      pilar("avancado", { pinaculo: true, atributo: true }),
      pilar("pseudoNucleo", { atributo: true }),
      pilar("pseudoNucleoPerfeito", { vida: 1 })
    ]
  }
};

PYRO.cultivo = foundry.utils.deepClone(PYRO.cultivoPadrao);

/**
 * A tabela valendo: a do sistema com o que o mestre escreveu por cima. Dos
 * níveis só a energia e o ND são da mesa; os benefícios são regra.
 */
PYRO.montarCultivo = (salvo = {}) => {
  const padrao = PYRO.cultivoPadrao;
  const numero = (valor, reserva) => (Number.isFinite(Number(valor)) && valor !== null && valor !== ""
    ? Number(valor) : reserva);
  return {
    ...foundry.utils.deepClone(padrao),
    habilidadePerdida: String(salvo.habilidadePerdida ?? padrao.habilidadePerdida),
    estagios: Object.fromEntries(Object.entries(padrao.estagios).map(([chave, e]) => [chave, {
      ...e, ndCultivar: Math.max(0, numero(salvo.estagios?.[chave]?.ndCultivar, e.ndCultivar))
    }])),
    niveis: padrao.niveis.map((n, i) => ({
      ...n,
      energia: Math.max(0, numero(salvo.niveis?.[i]?.energia, n.energia)),
      nd: Math.max(0, numero(salvo.niveis?.[i]?.nd, n.nd))
    })),
    pilares: {
      ...foundry.utils.deepClone(padrao.pilares),
      valores: padrao.pilares.valores.map((v, i) => Math.max(0, numero(salvo.pilares?.valores?.[i], v)))
    }
  };
};

