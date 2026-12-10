/**
 * Caracterização das funções puras de regra: dados, progressão, duração,
 * escala de habilidade, efeitos e as funções do PYRO no config. Cada caso
 * varre uma grade de entradas e compara a saída com a registrada.
 */
import test from "node:test";
import { PYRO } from "./ambiente.mjs";
import { registro, nomeDoTeste } from "./registro.mjs";
import * as dados from "../module/dados.mjs";
import * as progressao from "../module/progressao.mjs";
import * as duracao from "../module/duracao.mjs";
import * as regrasEfeito from "../module/regras-efeito.mjs";
import * as previa from "../module/previa-efeito.mjs";
import * as efeitos from "../module/efeitos.mjs";
import * as transformacao from "../module/transformacao.mjs";
import * as equipes from "../module/equipes.mjs";

const confere = registro(nomeDoTeste(import.meta.url));
const tabela = (fn, entradas) => Object.fromEntries(entradas.map(e => {
  const args = Array.isArray(e) ? e : [e];
  let saida;
  try { saida = fn(...args); } catch (erro) { saida = { $erro: String(erro.message) }; }
  return [JSON.stringify(args), saida];
}));

const VALORES = [-3, 0, 1, 2, 5, 8, 10, 13, 14, 20, 27, 35, 50, 51, 80, 2.6];

test("dados: pool, teste e reação", () => {
  confere("poolDoAtributo", tabela(dados.poolDoAtributo, VALORES));
  const opcoes = [{}, { vantagem: 2 }, { desvantagem: 1 }, { desvantagem: 9 }, { bonus: 3 },
    { bonus: -4 }, { explode: true }, { vantagem: 1, desvantagem: 1, bonus: -2, explode: true }];
  confere("formulaTeste", tabela(dados.formulaTeste,
    VALORES.flatMap(v => opcoes.map(o => [v, o]))));
  const reacoes = ["2d12", "2d12 + 2d4", "2d4 + 1d12", "", "2d12+2d12", "2d12 + @sab", "3d4 - 1"];
  const opR = [{}, { vantagem: 1 }, { desvantagem: 2 }, { desvantagem: 9 }, { cobertura: true },
    { bonus: 3 }, { bonus: -2, vantagem: 1, cobertura: true }];
  confere("formulaReacao", tabela(dados.formulaReacao,
    reacoes.flatMap(f => [12, 4].flatMap(faces => opR.map(o => [f, faces, o])))));
});

test("dados: fórmulas, degraus e junção", () => {
  const formulas = ["2d6", "2d6+3", "1d8 + 2d8", "[FOR]d6", "[VIG] * 2", "@nvl + 1", "[NVL]",
    "2d6 [NVL5:+1d6]", "floor(@sab/2)", "", null, "1d4 + [SAB]", "3d6x", "texto"];
  const rolagem = { for: 3, vig: 4, sab: 5, nvl: 7, dados: { for: "2d6" } };
  confere("multiplicarDados", tabela(dados.multiplicarDados,
    ["2d6", "1d8 + 2d8", "2d6+3", "", "1d4"].flatMap(f => [0, 0.5, 1, 1.5, 2, 3].map(x => [f, x]))));
  confere("degrausDeNivel", tabela(dados.degrausDeNivel, [0, 1, 4, 5, 9, 10, 15, 20, 101]));
  confere("degrau", tabela(dados.degrau, [[0, 5], [5, 5], [6, 5], ["7", "5"], [null, 1]]));
  confere("trocarDegraus", tabela(dados.trocarDegraus,
    ["[NVL5:+1]", "2d6 [NVL5:+1d6] [NVL10:+2d6]", "sem degrau", ""].flatMap(t => [0, 5, 10].map(n => [t, n]))));
  confere("prepararFormula", tabela(f => dados.prepararFormula(f, rolagem), formulas));
  confere("prepararFormulaSemDados", tabela(f => dados.prepararFormula(f), formulas));
  confere("calcularFormula", tabela(f => dados.calcularFormula(f, rolagem), formulas));
  confere("comUnidade", tabela(dados.comUnidade, [["3", "m"], ["", "m"], ["2d6", ""], [5, null]]));
  confere("formulaPool", tabela(dados.formulaPool, VALORES));
  confere("juntarDados", tabela(p => dados.juntarDados(p), [
    ["2d4", "2d4", "2d4"], ["2d12", "1d4"], ["2d6-1", "1d6+2"], ["[FOR]", "1d6"],
    ["-1d4", "2d4"], [], ["", null, "3"], ["1d12 + 2d4", "@sab"]
  ].map(a => [a])));
});

test("progressão por uso", () => {
  const pools = [{ n: 2, faces: 6 }, { n: 4, faces: 6 }, { n: 1, faces: 0 }, { n: 3, faces: 10 }];
  const listas = [[{ n: 1, faces: 6 }], [{ n: 2, faces: 4 }], [{ n: 3, faces: 6 }], [{ n: 2, faces: 6 }, { n: 1, faces: 4 }], []];
  confere("distribuicaoDaPool", tabela(l => progressao.distribuicaoDaPool(l), listas.map(l => [l])));
  confere("chanceDeSucesso", tabela(progressao.chanceDeSucesso,
    listas.flatMap(l => [[0, 5], [2, 10], [-1, 15], [0, 30]].map(([b, nd]) => [l, b, nd]))));
  confere("classificarRolagem", tabela(progressao.classificarRolagem,
    listas.flatMap(l => [1, 5, 10, 15, 20, 30].map(nd => ({ dados: l, bonus: 1, nd })))));
  confere("poolDoTeste", tabela(progressao.poolDoTeste,
    pools.flatMap(p => [{}, { vantagem: 2 }, { desvantagem: 3, bonus: -1 }].map(o => [p, o]))));
  confere("bonusPorNivel", tabela(progressao.bonusPorNivel, [0, 1, 4, 5, 9, 10, 15, 20]));
  confere("ndAjustado", tabela(progressao.ndAjustado, [5, 10, 11, 15, 20].flatMap(nd =>
    [{}, { semTreino: true }, { semFerramentas: true }, { semTreino: true, semFerramentas: true }].map(o => [nd, o]))));
  confere("classeMaisDificil", tabela(progressao.classeMaisDificil,
    [null, ...progressao.CLASSES].flatMap(a => [null, ...progressao.CLASSES].map(b => [a, b]))));
  confere("rotuloDaClasse", tabela(progressao.rotuloDaClasse, [...progressao.CLASSES, null, "x"]));
  confere("htmlClasseDaRolagem", tabela(c => progressao.htmlClasseDaRolagem(c), [...progressao.CLASSES, null]));
  confere("flagsDaClasse", tabela(c => progressao.flagsDaClasse(c), [...progressao.CLASSES, null]));
  for (const [nome, tab] of Object.entries(PYRO.avancoPorUso ?? {})) {
    confere(`requisitoDoNivel.${nome}`, tabela(n => progressao.requisitoDoNivel(tab, n), [1, 2, 5, 10, 15, 16]));
  }
  const tab = Object.values(PYRO.avancoPorUso ?? {})[0];
  if (tab) {
    const req = progressao.requisitoDoNivel(tab, 3);
    confere("requisitoCumprido", tabela(c => progressao.requisitoCumprido(req, c), [
      { rotineiras: 0, dificeis: 0, muitoDificeis: 0 },
      { rotineiras: 50, dificeis: 0, muitoDificeis: 0 },
      { rotineiras: 0, dificeis: 50, muitoDificeis: 50 }
    ]));
    confere("avancar", tabela(c => progressao.avancar(
      { nivel: 2, nivelMax: 15, contadores: { rotineiras: 3, dificeis: 1, muitoDificeis: 0 } }, c, tab),
      [...progressao.CLASSES]));
  }
});

test("duração", () => {
  confere("turnosDe", tabela(duracao.turnosDe,
    [0, 1, 3, 10].flatMap(v => [undefined, ...Object.keys(PYRO.unidadesDeDuracao ?? {})].map(u => [v, u]))));
  confere("daUnidade", tabela(duracao.daUnidade,
    [0, 1, 7, 60].flatMap(v => [undefined, ...Object.keys(PYRO.unidadesDeDuracao ?? {})].map(u => [v, u]))));
  confere("contaEmTurnos", tabela(duracao.contaEmTurnos, ["turnos", "rodadas", "minutos"]));
  confere("opcoesDeUnidade", duracao.opcoesDeUnidade());
});

test("regras de efeito e prévia", () => {
  confere("valorInteiroDaMudanca", tabela(regrasEfeito.valorInteiroDaMudanca,
    ["add", "multiply", "override", "upgrade", "downgrade", "subtract", "custom"]
      .flatMap(t => [[t, 10, 3], [t, 10, -4], [t, 7, 0.5], [t, 0, "2"]])));
  confere("avaliarConta", tabela(regrasEfeito.avaliarConta,
    ["2+3", "10/4", "floor(7/2)", "2*(3+1)", "abc", "", "3-", "-5"]));
  confere("chaveDaMudanca", tabela(regrasEfeito.chaveDaMudanca,
    [["system.atributos.for.bonus", "add"], ["system.velocidadeBonus", "multiply"], ["x", "override"]]));
  confere("formatarNumero", tabela(previa.formatarNumero, [0, 1, 1.5, 2.25, -3, 1000, 1 / 3]));
  confere("trocarVariaveis", tabela(previa.trocarVariaveis, [
    ["@intencao + 1", { intencao: 3 }], ["@alcance / 2", { alcance: 9 }], ["@nada", {}],
    ["2 * @dano", { dano: 4 }, ["dano"]], ["sem variável", { x: 1 }]
  ]));
  confere("previaDaLinha", tabela(previa.previaDaLinha, [
    [{ valor: "@intencao * 2", modo: "add" }, { varsCampo: { intencao: 2 } }],
    [{ valor: "3", modo: "multiply" }, {}],
    [{ valor: "@dano", modo: "add" }, { varsUso: { dano: 7 }, doUso: ["dano"] }],
    [{ valor: "1.5", modo: "add" }, { inteiro: true }]
  ]));
});

test("efeitos: custos, alcance e dano", () => {
  confere("custoAjustado", tabela(efeitos.custoAjustado, [
    [10, -2], [1, -5], [6, -6], [6, -5], [0, -3], [0, 2], [6, undefined], [6, 2], [2, -3],
    [10, { soma: -2, mult: 1 }], [10, { soma: 0, mult: 0.5 }], [1, { soma: 0, mult: 0.1 }],
    [7, { soma: 1, mult: 2 }], [0, { soma: 0, mult: 0.5 }], [null, null]
  ]));
  confere("alcanceAjustado", tabela(efeitos.alcanceAjustado, [
    [[{ valor: 1, ordem: 0 }], []],
    [[{ valor: 1, ordem: 0 }, { valor: 2, ordem: 1 }], [{ valor: 2, ordem: 2, multiplica: true }]],
    [[{ valor: 6, ordem: 0 }], [{ valor: 0.5, ordem: 0, multiplica: true }, { valor: 3, ordem: 5 }]],
    [[{ valor: 2.7, ordem: 0 }], [{ valor: -5, ordem: 1 }]]
  ]));
  confere("textoDeAlcance", tabela(efeitos.textoDeAlcance, [
    { menor: 1, maximo: 0 }, { menor: 6, maximo: 30 }, { menor: 0, maximo: 0 }
  ]));
  confere("aplicarMultDeDano", tabela(efeitos.aplicarMultDeDano, [
    [[{ tipo: "corte", total: 10 }], []],
    [[{ tipo: "cortante", total: 10 }, { tipo: "calor", total: 5 }], [{ fator: 2, tipo: "" }]],
    [[{ tipo: "cortante", total: 7 }], [{ fator: 0.5, tipo: "cortante" }, { fator: 3, tipo: "calor" }]]
  ]));
  confere("resolverValorEfeito", tabela(efeitos.resolverValorEfeito, [
    ["@intencao", { intencao: 3 }], ["@intencao * 2", { intencao: 3 }], ["5", {}], ["@nada", {}], ["2d6", {}]
  ]));
});

test("transformação e equipes", () => {
  confere("cobrancasDaManutencao", tabela(transformacao.cobrancasDaManutencao, [
    {}, { acumulado: 1, turnos: 1, intervalo: 2 }, { acumulado: 0, turnos: 5, intervalo: 2 },
    { acumulado: 1, turnos: 3, restam: 1, intervalo: 1 }, { turnos: 4, intervalo: 0 }
  ]));
  confere("cobrancasPagaveis", tabela(transformacao.cobrancasPagaveis, [
    [{ mana: 2 }, { mana: { value: 5 } }, 3], [{ mana: 2, estamina: 1 }, { mana: { value: 1 }, estamina: { value: 9 } }, 2],
    [{}, {}, 4]
  ]));
  confere("outraEquipe", tabela(equipes.outraEquipe, ["a", "b", "x"]));
  confere("iniciativaDaEquipe", tabela(equipes.iniciativaDaEquipe, [["a", "a"], ["b", "a"], ["a", "b"]]));
});

test("funções do PYRO no config", () => {
  const tamanhos = Object.keys(PYRO.tamanhos);
  const comExato = tamanhos.flatMap(t => [0, 8, 12, 16, 24].map(e => [t, e]));
  confere("pedeTamanhoExato", tabela(PYRO.pedeTamanhoExato, tamanhos));
  confere("tamanhoExatoNaFaixa", tabela(PYRO.tamanhoExatoNaFaixa, comExato));
  confere("escalaTamanho", tabela(PYRO.escalaTamanho, comExato));
  confere("alcanceTamanho", tabela(PYRO.alcanceTamanho, comExato));
  confere("miraLivreDoAlcance", tabela(PYRO.miraLivreDoAlcance, [0, 1, 2, 4, -1, null]));
  confere("miraLivre", tabela(PYRO.miraLivre, comExato));
  confere("razaoVida", tabela(PYRO.razaoVida,
    tamanhos.flatMap(a => ["medio", "gigante", "colossal"].flatMap(b => [1, 3].map(det => [a, b, det])))));
  confere("vidaPorVigTamanho", tabela(PYRO.vidaPorVigTamanho, comExato));
  confere("dadosArmaTamanho", tabela(PYRO.dadosArmaTamanho, comExato));
  confere("itemNaCategoria", tabela(PYRO.itemNaCategoria, [
    { type: "arma", system: {} }, { type: "equipamento", system: { categoria: "mochila" } },
    { type: "consumivel", system: { municao: true } }, { type: "consumivel", system: {} },
    { type: "equipamento", system: {} }
  ].flatMap(i => Object.keys(PYRO.categoriasItem ?? {}).map(c => [i, c]))));
  confere("afinidades", PYRO.afinidades);
  confere("custoIntencao", tabela(PYRO.custoIntencao, [0, 1, 2, 3, 5, 9]));
  confere("nomeDaRaca", tabela(PYRO.nomeDaRaca,
    Object.keys(PYRO.racas).flatMap(r => [[r, "Corvo"], [r, ""], [r, "  "]]).concat([["sumida", "X"]])));
  confere("faixaTamanho", tabela(PYRO.faixaTamanho, [...Object.keys(PYRO.racas), "sumida"]));
  confere("tamanhoNaFaixa", tabela(PYRO.tamanhoNaFaixa,
    Object.keys(PYRO.racas).flatMap(r => ["minusculo", "medio", "colossal"].map(t => [r, t]))));
  confere("custoDoRanque", tabela(PYRO.custoDoRanque, [1, 2, 3, 5, 9, 10].flatMap(r => [[r], [r, 2], [r, 0.5]])));
  confere("custoDoCaminhoNovo", tabela(PYRO.custoDoCaminhoNovo, [0, 1, 2, 3.4, -1, "2"]));
  confere("normalizarTexto", tabela(PYRO.normalizarTexto, ["Água/Gelo", "  Sobrecarga ", "ÇÃO", null]));
  confere("regraAtiva", tabela(PYRO.regraAtiva, Object.keys(PYRO.regrasOpcionais ?? {}).concat(["inexistente"])));
  confere("recursosDrenaveis", PYRO.recursosDrenaveis());
  confere("turnosDeSegundos", tabela(PYRO.turnosDeSegundos, [0, 6, 7, 60, 600, 3600]));
  confere("cobraCustoDeUso", tabela(PYRO.cobraCustoDeUso,
    Object.keys(PYRO.categoriasHabilidade).map(c => ({ categoria: c }))));
  confere("recursosDeGasto", PYRO.recursosDeGasto());
  confere("pontosDeAcoes", tabela(PYRO.pontosDeAcoes, [1, 2, 3].flatMap(b => [0, 1, 2, 3, 4, 6].map(a => [b, a]))));
  confere("pontosDeReacoes", tabela(PYRO.pontosDeReacoes, [0, 1, 2, 3, 4]));
  confere("opcoesFiltroTipo", PYRO.opcoesFiltroTipo());
  confere("opcoesFiltroFamilia", PYRO.opcoesFiltroFamilia());
  confere("chaveDaClasse", tabela(PYRO.chaveDaClasse, ["Espada Longa", "Arco-Curto", " Machado de Guerra! "]));
  confere("custoDoGrau", tabela(PYRO.custoDoGrau, [0, 1, 2, 3, 4, 5]));
  confere("custoDoEsforco", tabela(PYRO.custoDoEsforco, [0, 1, 2, 3, 4, 5, 6]));
  confere("multiplicadorSubjulgar", tabela(PYRO.multiplicadorSubjulgar, [-5, -2, -1, 0, 1, 2, 3, 4, 5, 9]));
  confere("parteDoDado", tabela(PYRO.parteDoDado, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]));
  confere("arDoRecurso", tabela(PYRO.arDoRecurso, ["estamina", "mana", "energia", "pv", "x"]));
});

test("tabelas do PYRO (estado de um mundo novo)", () => {
  // Uma refatoração do config não pode mudar nenhuma tabela: o PYRO inteiro,
  // menos as funções, é comparado com o registrado.
  const semFuncoes = Object.fromEntries(Object.entries(PYRO).filter(([, v]) => typeof v !== "function"));
  confere("PYRO", semFuncoes);
  confere("funcoesDoPYRO", Object.keys(PYRO).filter(k => typeof PYRO[k] === "function").sort());
});
