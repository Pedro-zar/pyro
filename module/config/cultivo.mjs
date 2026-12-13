/**
 * Feitiçaria: o cultivo de energia (Condensação de QI, Estabelecimento da
 * Fundação) e os níveis de sucesso de um teste.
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
 *   estamina   +N de estamina por VIG.
 *   dobra      daqui em diante a energia da condensação vale em dobro.
 */
const nivel = (energia, nd, extras = {}) => ({
  energia, nd, gargalo: false, perdido: false, atributo: false, vida: 0, estamina: 0, dobra: false, ...extras
});

const pilar = (estagio, extras = {}) => ({
  estagio, pinaculo: false, atributo: false, vida: 0, estamina: 0, ...extras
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
  // O talento vai até aqui, e o último ponto vale o dobro do anterior (54 = 106).
  talentoMaximo: 54,
  estagios: {
    condensacao: { label: "PYRO.Cultivo.Estagio.condensacao", ndCultivar: 12 },
    fundacao: { label: "PYRO.Cultivo.Estagio.fundacao", ndCultivar: 0 }
  },
  niveis: [
    nivel(60, 15),
    nivel(330, 17),
    nivel(700, 19, { atributo: true }),
    nivel(0, 21, { atributo: true }),
    nivel(0, 26, { gargalo: true, vida: 1 }),
    nivel(0, 28, { atributo: true }),
    nivel(0, 33, { gargalo: true, estamina: 1 }),
    nivel(0, 35, { atributo: true }),
    nivel(0, 40, { gargalo: true, vida: 1 }),
    nivel(0, 42, { perdido: true, vida: 1 }),
    nivel(0, 44, { perdido: true, dobra: true }),
    nivel(0, 46, { perdido: true }),
    nivel(0, 51, { perdido: true })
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
     */
    beneficios: [
      pilar("inicial", { estamina: 1 }),
      pilar("inicial"),
      pilar("inicial", { pinaculo: true, atributo: true }),
      pilar("intermediario", { vida: 1 }),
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
