/**
 * Armaduras (SRD 7.5): peso de armadura, categoria do conjunto, Guarda por
 * DEF, defesa por região, movimento e desvantagens.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { PYRO, mensagens } from "./ambiente.mjs";
import { criarAtor, darItem, reiniciarIds } from "./fabrica.mjs";
import {
  pesoDeArmadura, defDaPeca, categoriaDoPeso, conjuntoDe, movimentoDoConjunto, desvantagensDoConjunto,
  regiaoDoGolpe
} from "../module/armadura.mjs";
import { ajusteDeFurtividade, dicaMental } from "../module/condicoes.mjs";
import { aplicarExaustaoNoTeste } from "../module/teste.mjs";
import { descansar } from "../module/descanso.mjs";
import { regiaoDaResposta, camposDeDanoRecebido, htmlBotaoAplicarReacao } from "../module/reacao.mjs";

const atrib = v => Object.fromEntries(
  ["for", "vig", "des", "agi", "int", "sab", "pre"].map(k => [k, { valor: v[k] ?? 10 }]));

/** Uma peça vestida: tipo de armadura, parte e as defesas. */
const peca = (name, parte, tipo, { geral = {}, local = {}, peso = null, extra = {} } = {}) => ({
  type: "equipamento", name,
  system: { parte, inventario: { local: { tipo: "equipado", ponto: parte } }, armadura: { tipo, peso },
    defesas: { categorias: { fisico: 0, energetico: 0, mental: 0, ...geral } },
    defesaLocal: { fisico: 0, energetico: 0, ...local }, ...extra }
});

function vestido(pecas, { atributos = {}, det = 1, tamanho = "medio" } = {}) {
  reiniciarIds();
  return criarAtor({ system: { det, tamanho, atributos: atrib(atributos) }, items: pecas });
}

const BRUTAS = [
  peca("Roupas", "peitoral", "bruta", { geral: { fisico: 1 }, local: { fisico: 1, energetico: 1 } }),
  peca("Touca", "cabeca", "bruta", { geral: { mental: 1 } }),
  peca("Luvas", "maos", "bruta", { local: { energetico: 1 } }),
  peca("Botas", "pes", "bruta", { local: { energetico: 1 } })
];
// Quatro peças do mesmo tipo: peitoral em dobro, então 5 x o peso do tipo.
const conjunto = (tipo, defesa = 0) => [
  peca("Peitoral", "peitoral", tipo, { geral: { fisico: defesa } }),
  peca("Elmo", "cabeca", tipo), peca("Manoplas", "maos", tipo), peca("Grevas", "pes", tipo)
];

test("peso de armadura: do tipo, em dobro no peitoral, e o número escrito manda", () => {
  const de = (parte, tipo, peso = null) => pesoDeArmadura({ system: { parte, armadura: { tipo, peso } } });
  assert.deepEqual(["ultraleve", "leve", "semileve", "media", "semipesada", "pesada", "ultrapesada"]
    .map(t => [de("cabeca", t), de("peitoral", t)]),
  [[2, 4], [3, 6], [4, 8], [5, 10], [6, 12], [7, 14], [9, 18]]);
  // A peça Bruta pesa sempre como a Leve.
  assert.deepEqual([de("maos", "bruta"), de("peitoral", "bruta")], [3, 6]);
  assert.equal(de("cabeca", ""), 0);
  assert.equal(de("peitoral", "leve", 9), 9);
  assert.equal(de("peitoral", "leve", 0), 0);
});

test("categoria do conjunto pelas faixas de peso: 0–18, 19–30, 31–42 e 43 em diante", () => {
  assert.deepEqual([0, 18, 19, 30, 31, 42, 43, 60].map(p => categoriaDoPeso(p).chave),
    ["leve", "leve", "media", "media", "pesada", "pesada", "ultrapesada", "ultrapesada"]);
});

test("as quatro peças Brutas: peso 15, conjunto Leve, DEF 5 e Guarda DEF 0", () => {
  const ator = vestido(BRUTAS);
  const c = ator.system.conjunto;
  assert.deepEqual([c.peso, c.categoria, c.def, c.guardaDef, c.desvantagens], [15, "leve", 5, 0, 0]);
  assert.deepEqual(BRUTAS.map(p => defDaPeca(p)), [3, 0, 1, 1]);
  // Peça que não está vestida não entra.
  const guardada = vestido(BRUTAS.map(p => ({ ...p, system: { ...p.system, inventario: { local: { tipo: "organizar" } } } })));
  assert.deepEqual([guardada.system.conjunto.peso, guardada.system.conjunto.def], [0, 0]);
});

test("Guarda: INT inteira, AGI pela eficiência e DEF pelo multiplicador, arredondando só no fim", () => {
  const guarda = (pecas, atributos = { int: 10, agi: 12 }) => vestido(pecas, { atributos }).system.recursos.guarda;
  assert.equal(guarda([]).max, 22);
  assert.equal(guarda(BRUTAS).max, 22);
  // Média (peso 25): 10 + 12 x 0,75 + 3 x 1 = 22.
  assert.equal(guarda(conjunto("media", 3)).max, 22);
  // Pesada (peso 35): 10 + 12 x 0,5 + 3 x 2 = 22; com AGI 11, 10 + 5,5 + 6 = 21,5 > 21.
  const pesada = guarda(conjunto("pesada", 3));
  assert.deepEqual([pesada.max, pesada.parcelas], [22, { int: 10, agi: 6, agiCheia: 12, def: 6 }]);
  assert.equal(guarda(conjunto("pesada", 3), { int: 10, agi: 11 }).max, 21);
  // Ultrapesada (peso 45): a AGI não conta, e a DEF vale 5 vezes.
  assert.equal(guarda(conjunto("ultrapesada", 3)).max, 10 + 15);
  // O exemplo do SRD: 20 de Guarda INT, 24 de Guarda AGI, Pesado com DEF 6 = 44.
  const srd = vestido(conjunto("pesada", 6), { atributos: { int: 10, agi: 12 } });
  Object.assign(srd._dadosSystem, { guardaPorIntBonus: 1, guardaPorAgiBonus: 1 });
  srd.preparar();
  assert.equal(srd.system.recursos.guarda.max, 44);
});

test("defesa natural é a DET, e a local só vale na região da peça", () => {
  const nu = vestido([], { det: 2 });
  assert.deepEqual(nu.system.defesas.categoriasTotais, { fisico: 2, energetico: 2, mental: 2 });
  // O exemplo do SRD: DET 2 com Roupas e Luvas Brutas.
  const ator = vestido([BRUTAS[0], BRUTAS[2]], { det: 2 });
  const contra = (tipo, regiao) => ator.system.defesaContra(tipo, regiao);
  assert.equal(contra("impacto", "torso"), 4, "2 naturais + 1 geral + 1 local das Roupas");
  assert.equal(contra("impacto", "bracos"), 3, "a local das Luvas é só energética");
  assert.equal(contra("calor", "bracos"), 3, "2 naturais + 1 local das Luvas");
  assert.equal(contra("calor", "torso"), 3);
  assert.equal(contra("calor", "cabeca"), 2);
  // A Mental não tem região, e sem região vale o torso.
  assert.equal(contra("mental", "cabeca"), 2);
  assert.equal(contra("impacto"), 4);
  assert.deepEqual(["cabeca", "torso", "bracoDireito", "pernaEsquerda", undefined].map(regiaoDoGolpe),
    ["cabeca", "torso", "bracos", "pernas", "torso"]);
});

test("aplicar dano usa a defesa da região atingida; sem região, o torso", async () => {
  const ator = vestido([BRUTAS[0]], { det: 2, atributos: { int: 1, agi: 1 } });
  const levou = async opcoes => {
    await ator.update({ "system.recursos.guarda.value": 0, "system.recursos.pv.value": 30 });
    const resumo = await ator.aplicarDano([{ tipo: "impacto", total: 10 }], opcoes);
    return [30 - ator.system.recursos.pv.value, resumo];
  };
  const [noTorso, resumo] = await levou({});
  assert.equal(noTorso, 6);
  assert.match(resumo, /Torso: Impacto 10-4=6/);
  assert.equal((await levou({ regiao: "pernas" }))[0], 7);
  assert.equal((await levou({ regiao: "torso", ignorarDefesa: true }))[0], 10);
});

test("movimento pela categoria do conjunto", () => {
  // O exemplo do SRD: FOR 8 e AGI 16.
  const atributos = { agi: 16, forca: 8 };
  assert.deepEqual(["leve", "media", "pesada", "ultrapesada"].map(c => movimentoDoConjunto(c, atributos)), [8, 8, 6, 2]);
  const ator = vestido(conjunto("pesada"), { atributos: { for: 8, agi: 16 } });
  assert.deepEqual([ator.system.conjunto.categoria, ator.system.velocidade], ["pesada", 6]);
});

test("desvantagens do conjunto: AGI, DES e Furtividade, uma vez por teste", () => {
  const ator = vestido(conjunto("pesada"));
  assert.equal(ator.system.conjunto.desvantagens, 2);
  const noTeste = atributo => {
    const opts = { bonus: 0, vantagem: 0, desvantagem: 0 };
    aplicarExaustaoNoTeste(ator, opts, atributo);
    return opts.desvantagem;
  };
  assert.deepEqual(["agi", "des", "for", "sab", null].map(noTeste), [2, 2, 0, 0, 0]);
  // Furtividade com DES já pagou pelo atributo; com outro atributo paga aqui.
  assert.equal(ajusteDeFurtividade(ator, "des").desvantagem, 0);
  assert.equal(ajusteDeFurtividade(ator, "sab").desvantagem, 2);
  assert.equal(desvantagensDoConjunto(ator, { atributo: "for" }), 0);
  assert.match(dicaMental(ator, "agi"), /Conjunto Pesado: 2 desvantagem/);
  assert.equal(dicaMental(ator, "for"), "");
  assert.equal(desvantagensDoConjunto(vestido(BRUTAS), { atributo: "agi" }), 0);
});

test("descanso: a Guarda que volta passa pela eficiência do conjunto", async () => {
  const descansa = async pecas => {
    const ator = vestido(pecas, { atributos: { int: 10, agi: 12 } });
    await ator.update({ "system.recursos.guarda.value": 0 });
    mensagens.limpar();
    await descansar(ator, { qualidade: "normal", mensagemId: "armadura" });
    return ator.system.recursos.guarda.value;
  };
  assert.equal(await descansa([]), 12);
  // O exemplo do SRD: AGI 12 num conjunto Pesado recupera 6.
  assert.equal(await descansa(conjunto("pesada", 3)), 6);
  assert.equal(await descansa(conjunto("ultrapesada", 3)), 0);
});

const MEDIO = [
  peca("Cota de Malha", "peitoral", "media", { geral: { fisico: 2 }, local: { fisico: 2, energetico: 2 } }),
  peca("Capacete de Ferro", "cabeca", "media", { geral: { mental: 1 }, local: { fisico: 2 } }),
  peca("Luvas de Malha", "maos", "media", { local: { fisico: 2, energetico: 1 } }),
  peca("Botas de Malha", "pes", "media", { local: { fisico: 2, energetico: 1 } })
];
/** Escudo empunhado: não tem região, e a Defesa dele é geral. */
const escudoNaMao = (name, tipo, geral = {}) => ({ type: "equipamento", name,
  system: { parte: "maos", inventario: { escudo: true, empunhada: [0] }, armadura: { tipo, peso: null },
    defesas: { categorias: { fisico: 0, energetico: 0, mental: 0, ...geral } }, bloqueio: "1d4" } });

test("escudo equipado entra no peso e na DEF do conjunto (o exemplo do SRD)", () => {
  const de = extras => {
    const c = conjuntoDe([...MEDIO, ...extras]);
    return [c.peso, c.categoria, c.def, c.guardaDef, c.eficienciaAgi];
  };
  assert.deepEqual(de([]), [25, "media", 14, 14, 0.75]);
  // Com o Escudo de Pipa o peso chega a 30 e a categoria continua Média.
  assert.deepEqual(de([escudoNaMao("Escudo de Pipa", "media")]), [30, "media", 14, 14, 0.75]);
  // O Castelo passa para Pesada, e a Defesa geral dele soma na DEF: 16 x 2 = 32.
  assert.deepEqual(de([escudoNaMao("Escudo Castelo", "pesada", { fisico: 2 })]), [32, "pesada", 16, 32, 0.5]);
  // Escudo guardado não conta.
  const guardado = escudoNaMao("Escudo Castelo", "pesada", { fisico: 2 });
  guardado.system.inventario = { escudo: true, empunhada: [] };
  assert.deepEqual(de([guardado]), [25, "media", 14, 14, 0.75]);
  // O de pulso não ocupa mão: é vestido nas mãos, junto das luvas, e pesa 3.
  assert.deepEqual(de([peca("Broquel de Pulso", "maos", "leve")]).slice(0, 2), [28, "media"]);
});

test("a Defesa geral do escudo protege qualquer região", () => {
  // DET 2 com Roupas, Luvas Brutas e o Escudo Castelo: 6 no torso e 5 no braço.
  const ator = vestido([BRUTAS[0], BRUTAS[2], escudoNaMao("Escudo Castelo", "pesada", { fisico: 2 })], { det: 2 });
  assert.deepEqual([ator.system.defesaContra("impacto", "torso"), ator.system.defesaContra("impacto", "bracos")], [6, 5]);
});

test("janela de reação: a região vem do golpe e escolhe a defesa", () => {
  const golpe = [{ valor: 10, tipo: "impacto" }];
  golpe.regiao = "pernas";
  assert.match(camposDeDanoRecebido(golpe), /value="pernas" selected/);
  assert.match(camposDeDanoRecebido([]), /value="torso" selected/);
  assert.equal(regiaoDaResposta({ regiaoDoGolpe: "cabeca" }), "cabeca");
  assert.equal(regiaoDaResposta({}), "torso");
});

test("Ignora Guarda: o que passa das defesas vai direto para a Vida, e a Guarda fica", async () => {
  const ator = vestido([BRUTAS[0]], { det: 2, atributos: { int: 5, agi: 5 } });
  await ator.update({ "system.recursos.guarda.value": 10, "system.recursos.pv.value": 30 });
  const resumo = await ator.aplicarDano([{ tipo: "impacto", total: 10 }], { ignorarGuarda: true });
  // A defesa do torso (4) ainda desconta; os 6 que passam não tocam a Guarda.
  assert.deepEqual([ator.system.recursos.guarda.value, ator.system.recursos.pv.value], [10, 24]);
  assert.doesNotMatch(resumo, /de Guarda/);
  // O golpe comum gasta a Guarda antes.
  await ator.aplicarDano([{ tipo: "impacto", total: 10 }]);
  assert.deepEqual([ator.system.recursos.guarda.value, ator.system.recursos.pv.value], [4, 24]);
  // Na reação: o golpe leva a marca até o botão de aplicar o dano.
  const golpe = [{ valor: 10, tipo: "impacto" }];
  golpe.ignoraGuarda = true;
  assert.match(camposDeDanoRecebido(golpe), /name="ignoraGuarda" value="1"/);
  assert.doesNotMatch(camposDeDanoRecebido([{ valor: 10, tipo: "impacto" }]), /ignoraGuarda/);
  assert.match(htmlBotaoAplicarReacao(ator, 6, { ignoraGuarda: true }), /data-ignora-guarda="1"/);
  assert.doesNotMatch(htmlBotaoAplicarReacao(ator, 6), /ignora-guarda/);
});
