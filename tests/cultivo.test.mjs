/**
 * Feitiçaria: níveis de sucesso, Condensação de QI, pilares, cultivar e romper.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { PYRO, dialogos, mensagens, dadosFixos } from "./ambiente.mjs";
import { criarAtor, reiniciarIds } from "./fabrica.mjs";
import { nivelDeSucesso } from "../module/sucesso.mjs";
import { resumoDoCultivo, talentoEfetivo, energiaDaCondensacao } from "../module/cultivo-regras.mjs";
import { cultivar, romperNivel } from "../module/cultivo.mjs";
import { bonusPorNivel } from "../module/progressao.mjs";
import { darItem } from "./fabrica.mjs";
import { PyroActorSheet } from "../module/sheets/actor-sheet.mjs";
import { PyroItemSheet } from "../module/sheets/item-sheet.mjs";

const atrib = (v = {}) => Object.fromEntries(
  ["for", "vig", "des", "agi", "int", "sab", "pre"].map(k => [k, { valor: v[k] ?? 10 }]));

/** Um cultivador com a perícia Cultivo no nível 1 (no nível 0 ela é sem treino, e o ND acima de 10 dobra). */
function cultivador(cultivo = {}, { itens = [], atributos = {} } = {}) {
  reiniciarIds();
  return criarAtor({
    system: { det: 1, atributos: atrib(atributos) },
    items: [
      { type: "caminho", name: "Caminho do Cultivo", system: { nomeCaminho: "Cultivo", usaFeiticaria: true,
        cultivo: { nivel: 0, acumulada: 0, talento: 10, atributos: {}, pilares: [], ...cultivo } } },
      { type: "pericia", name: "Cultivo", system: { atributos: ["sab"], progresso: { nivel: 1 } } },
      ...itens
    ]
  });
}
const cultivoDe = ator => ator.items.find(i => i.type === "caminho").system.cultivo;
const respostas = (extra = {}) => ({ bonus: 0, vantagem: 0, desvantagem: 0, ...extra });

test("níveis de sucesso pela margem", () => {
  const nivel = (total, nd) => nivelDeSucesso(total, nd).chave;
  assert.deepEqual([nivel(5, 15), nivel(4, 15), nivel(6, 15), nivel(12, 15)],
    ["catastrofica", "catastrofica", "falha", "falha"]);
  assert.deepEqual([nivel(13, 15), nivel(14, 15)], ["quase", "quase"]);
  assert.deepEqual([nivel(15, 15), nivel(19, 15)], ["sucesso", "sucesso"]);
  assert.deepEqual([nivel(20, 15), nivel(24, 15)], ["bom", "bom"]);
  assert.deepEqual([nivel(25, 15), nivel(60, 15)], ["extraordinario", "extraordinario"]);
  assert.equal(nivelDeSucesso(13, 15).passou, false, "quase sucesso ainda é falha");
  assert.equal(nivelDeSucesso(15, 15).passou, true);
  assert.equal(nivelDeSucesso(12, 15).margem, -3);
  // Falha automática (sem rolagem) conta como total zero.
  assert.equal(nivel(null, 12), "catastrofica");
});

test("talento inato: o 54 vale o dobro do 53", () => {
  assert.deepEqual([0, 10, 20, 21, 53, 54, 99].map(talentoEfetivo), [0, 10, 20, 21, 53, 106, 106]);
});

test("energia da condensação: 1 por nível, em dobro do 11 em diante", () => {
  assert.deepEqual([0, 1, 5, 9, 10, 11, 12, 13].map(energiaDaCondensacao), [0, 1, 5, 9, 10, 22, 24, 26]);
});

test("nível 0 não é feiticeiro; do 1 em diante tem energia, aba e tema", () => {
  const zero = cultivador();
  assert.equal(zero.system.cultivo.feiticeiro, false);
  assert.equal(zero.system.temFeiticos, false);
  assert.equal(zero.system.recursos.energia.max, 0);
  assert.deepEqual([zero.system.cultivo.proximo.nivel, zero.system.cultivo.proximo.energia, zero.system.cultivo.proximo.nd], [1, 60, 15]);
  const tres = cultivador({ nivel: 3 });
  assert.equal(tres.system.temFeiticos, true);
  assert.equal(tres.system.recursos.energia.max, 3);
  // Quem não tem Caminho de feitiçaria não tem cultivo nenhum.
  assert.equal(criarAtor({}).system.cultivo, null);
});

test("benefícios dos níveis: atributo, vida e estamina", () => {
  const base = cultivador({ nivel: 0 }, { atributos: { vig: 10, for: 10 } });
  const nove = cultivador({ nivel: 9, atributos: { 3: "for", 4: "for", 6: "vig" } }, { atributos: { vig: 10, for: 10 } });
  assert.deepEqual(nove.system.cultivo.atributos, { for: 2, vig: 1 });
  assert.deepEqual(nove.system.cultivo.pendentes, [8]);
  assert.equal(nove.system.atributos.for.total, 12);
  assert.equal(nove.system.atributos.vig.total, 11);
  // Vida nos níveis 5 e 9, estamina no 7: +1 por VIG cada.
  assert.deepEqual([nove.system.cultivo.bonusVida, nove.system.cultivo.bonusEstamina], [2, 1]);
  const porVig = (ator, rec, mult) => ator.system.recursos[rec].max - ator.system.atributos.vig.total * mult;
  const multPv = PYRO.vidaPorVigTamanho(base.system.tamanho, 0) + 1;
  assert.equal(base.system.recursos.pv.max, 10 * multPv);
  assert.equal(nove.system.recursos.pv.max, 11 * (multPv + 2));
  assert.equal(base.system.recursos.estamina.max, 10 * 4);
  assert.equal(nove.system.recursos.estamina.max, 11 * 5);
  void porVig;
});

test("pilares: o multiplicador começa em 1 e cada pilar soma o valor dele", () => {
  const com = pilares => cultivador({ nivel: 9, pilares: pilares.map(rachaduras => ({ rachaduras })) }).system;
  assert.equal(com([]).cultivo.energiaMax, 9);
  // Nove sem falhas: 1 + 9 x 1,5 = 14,5; 9 x 14,5 = 130,5, para baixo.
  assert.equal(com(Array(9).fill(1)).cultivo.multiplicador, 14.5);
  assert.equal(com(Array(9).fill(1)).recursos.energia.max, 130);
  assert.equal(com([3]).cultivo.multiplicador, 2.1);
  assert.equal(com([0, 1, 2, 3, 7]).cultivo.multiplicador, 1 + 2 + 1.5 + 1.25 + 1.1 + 1.1);
  // Antes do nível 9 o pilar não vale.
  assert.equal(cultivador({ nivel: 8, pilares: [{ rachaduras: 0 }] }).system.cultivo.multiplicador, 1);
  // Erguer um pilar fecha a condensação.
  assert.equal(com([1]).cultivo.proximo, null);
  assert.equal(com([1]).cultivo.estagio, "fundacao");
  // O décimo: só com nove perfeitos e condensação 10.
  const dez = Array(10).fill(0).map(rachaduras => ({ rachaduras }));
  assert.equal(cultivador({ nivel: 9, pilares: dez }).system.cultivo.multiplicador, 1 + 9 * 2);
  const antes = PYRO.cultivo.habilidadePerdida;
  PYRO.cultivo.habilidadePerdida = "Técnica Perdida";
  try {
    const perfeito = cultivador({ nivel: 10, pilares: dez }).system;
    assert.equal(perfeito.cultivo.multiplicador, 1 + 10 * 2);
    assert.equal(perfeito.cultivo.bonusVida, 3 + 2, "níveis 5, 9 e 10, mais os pilares 4 e 10");
    const comFalha = cultivador({ nivel: 10, pilares: [...dez.slice(0, 8), { rachaduras: 1 }, { rachaduras: 0 }] }).system;
    assert.equal(comFalha.cultivo.multiplicador, 1 + 8 * 2 + 1.5);
  } finally { PYRO.cultivo.habilidadePerdida = antes; }
});

test("níveis perdidos só existem para quem tem a habilidade", () => {
  const antes = PYRO.cultivo.habilidadePerdida;
  try {
    const sem = cultivador({ nivel: 9, acumulada: 9999 });
    assert.equal(sem.system.cultivo.proximo, null);
    assert.equal(sem.system.cultivo.niveisAbertos, 9);
    assert.equal(sem.system.cultivo.podeErguerPilar, true);
    PYRO.cultivo.habilidadePerdida = "Técnica Perdida";
    const semAHabilidade = cultivador({ nivel: 9 });
    assert.equal(semAHabilidade.system.cultivo.proximo, null);
    const com = cultivador({ nivel: 9 }, { itens: [{ type: "habilidade", name: "técnica perdida", system: {} }] });
    assert.deepEqual([com.system.cultivo.proximo.nivel, com.system.cultivo.proximo.nd], [10, 42]);
    // No 10 ele ainda escolhe: romper para o 11 ou erguer o pilar.
    assert.equal(com.system.cultivo.podeErguerPilar, true);
  } finally { PYRO.cultivo.habilidadePerdida = antes; }
});

test("o que o mestre salva entra só em energia, ND, pilares e habilidade", () => {
  const tabela = PYRO.montarCultivo({
    habilidadePerdida: "Herança", estagios: { fundacao: { ndCultivar: 18 } },
    niveis: [{ energia: 100 }, {}, {}, { energia: 1500, nd: 22, atributo: false }], pilares: { valores: [3] }
  });
  assert.deepEqual([tabela.niveis[0].energia, tabela.niveis[0].nd, tabela.niveis[1].energia], [100, 15, 330]);
  assert.deepEqual([tabela.niveis[3].energia, tabela.niveis[3].nd, tabela.niveis[3].atributo], [1500, 22, true]);
  assert.deepEqual(tabela.pilares.valores, [3, 1.5, 1.25, 1.1]);
  assert.deepEqual([tabela.estagios.condensacao.ndCultivar, tabela.estagios.fundacao.ndCultivar], [12, 18]);
  assert.equal(tabela.habilidadePerdida, "Herança");
  assert.deepEqual(PYRO.montarCultivo({}), PYRO.cultivoPadrao);
});

/**
 * O bônus a escrever na janela para o teste dar exatamente `alvo`, com todo
 * dado caindo em 3: desconta os dados da pool de SAB e o bônus do nível 1.
 */
const bonusPara = (ator, alvo) =>
  alvo - Number(/^(\d+)d/.exec(ator.system.atributos.sab.pool)[1]) * 3 - bonusPorNivel(1).bonus;

/** Roda uma ação com todo dado caindo em `face` e a janela respondida. */
async function comDado(face, resposta, acao) {
  dialogos.limpar(); mensagens.limpar();
  dadosFixos.valor = face;
  dialogos.responder(resposta);
  try { return await acao(); } finally { dadosFixos.valor = null; }
}

test("cultivar: o talento vezes o nível de sucesso, e a energia extra por fora", async () => {
  const casos = [
    // [margem do teste, energia extra, ganho esperado].
    [-20, 0, 0],    // catastrófica
    [-20, 20, 20],  // catastrófica, mas a extra entra
    [-5, 0, 10],    // falha
    [-1, 0, 10],    // quase sucesso vale como falha
    [0, 0, 20],     // sucesso
    [5, 0, 30],     // sucesso bom
    [10, 0, 40],    // extraordinário
    [10, 20, 60]    // 4x + 20, e não 20 x 4
  ];
  for (const [bonus, energiaExtra, esperado] of casos) {
    const ator = cultivador({ nivel: 1, acumulada: 5, talento: 10 });
    // O total cai exatamente em ND 12 mais a margem do caso.
    const ganho = await comDado(3, respostas({ bonus: bonusPara(ator, 12 + bonus), energiaExtra }), () => cultivar(ator));
    assert.equal(ganho, esperado, `bônus ${bonus}, extra ${energiaExtra}`);
    assert.equal(cultivoDe(ator).acumulada, 5 + esperado);
    assert.equal(mensagens.lista.length, 1);
  }
});

test("cultivar com talento 54 rende como 106", async () => {
  const ator = cultivador({ nivel: 1, talento: 54 });
  const ganho = await comDado(3, respostas({ bonus: bonusPara(ator, 12) }), () => cultivar(ator));
  assert.equal(ganho, 212);
});

test("romper: sobe e desconta só o necessário; falhando perde a diferença", async () => {
  const total = bonusPara;

  const sobe = cultivador({ nivel: 0, acumulada: 75 });
  assert.equal(await comDado(3, respostas({ bonus: total(sobe, 15) }), () => romperNivel(sobe)), true);
  assert.deepEqual([cultivoDe(sobe).nivel, cultivoDe(sobe).acumulada], [1, 15]);
  assert.equal(sobe.system.temFeiticos, true);
  assert.equal(sobe.system.recursos.energia.max, 1);

  // ND 15, tirou 12: perde 3.
  const falha = cultivador({ nivel: 0, acumulada: 75 });
  assert.equal(await comDado(3, respostas({ bonus: total(falha, 12) }), () => romperNivel(falha)), false);
  assert.deepEqual([cultivoDe(falha).nivel, cultivoDe(falha).acumulada], [0, 72]);

  // A perda não deixa a energia negativa.
  const antes = PYRO.cultivo.niveis[0].energia;
  PYRO.cultivo.niveis[0].energia = 2;
  try {
    const pouca = cultivador({ nivel: 0, acumulada: 2 });
    await comDado(3, respostas({ bonus: total(pouca, 5) }), () => romperNivel(pouca));
    assert.equal(cultivoDe(pouca).acumulada, 0);
  } finally { PYRO.cultivo.niveis[0].energia = antes; }

  // O nível 3 dá atributo, escolhido na janela.
  const tres = cultivador({ nivel: 2, acumulada: 700 }, { atributos: { agi: 10 } });
  await comDado(3, respostas({ bonus: total(tres, 19), atributoDoNivel: "agi" }), () => romperNivel(tres));
  assert.deepEqual([cultivoDe(tres).nivel, cultivoDe(tres).atributos[3], cultivoDe(tres).acumulada], [3, "agi", 0]);
  assert.equal(tres.system.atributos.agi.total, 11);
});

test("romper sem energia, com nível indefinido ou com a janela fechada não muda nada", async () => {
  const semEnergia = cultivador({ nivel: 0, acumulada: 59 });
  assert.equal(await comDado(3, respostas(), () => romperNivel(semEnergia)), null);
  assert.equal(dialogos.abertos.length, 0);
  // O nível 4 ainda não tem energia definida.
  const indefinido = cultivador({ nivel: 3, acumulada: 99999 });
  assert.equal(indefinido.system.cultivo.podeRomper, false);
  assert.equal(await comDado(3, respostas(), () => romperNivel(indefinido)), null);
  const fechou = cultivador({ nivel: 0, acumulada: 60 });
  assert.equal(await comDado(3, null, () => romperNivel(fechou)), null);
  assert.deepEqual([cultivoDe(fechou).nivel, cultivoDe(fechou).acumulada], [0, 60]);
});

test("Cultivo no nível 0 é perícia sem treino: o ND 12 de cultivar vira 14", async () => {
  reiniciarIds();
  const ator = criarAtor({ system: { det: 1, atributos: atrib() }, items: [
    { type: "caminho", name: "Caminho do Cultivo", system: { usaFeiticaria: true, cultivo: { nivel: 1, talento: 10 } } },
    { type: "pericia", name: "Cultivo", system: { atributos: ["sab"] } }] });
  const dados = Number(/^(\d+)d/.exec(ator.system.atributos.sab.pool)[1]);
  // Total 12: passaria no ND escrito, mas falha por 2 no ND dobrado.
  assert.equal(await comDado(3, respostas({ bonus: 12 - dados * 3 }), () => cultivar(ator)), 10);
  assert.match(mensagens.lista[0].flavor, /ND 12 → 14/);
});

test("energia que falta na barra só sai da acumulada com a confirmação de quem usa", async () => {
  const novo = () => {
    const ator = cultivador({ nivel: 3, acumulada: 50 });
    ator._dadosSystem.recursos.energia.value = 2;
    ator.preparar();
    return ator;
  };
  const pagar = async (ator, custos, resposta) => {
    dialogos.limpar();
    if (resposta !== undefined) dialogos.responder(resposta);
    return ator.pagarCustos(custos);
  };
  // Cabe na barra: não pergunta nada e a acumulada não é tocada.
  const cabe = novo();
  assert.deepEqual(await pagar(cabe, { energia: 2 }), { daEstamina: 0, dosPv: 0, energia: 2 });
  assert.equal(dialogos.abertos.length, 0);
  assert.deepEqual([cabe.system.recursos.energia.value, cultivoDe(cabe).acumulada], [0, 50]);
  // Passa da barra e ele confirma: a barra zera e o resto sai da acumulada.
  const sim = novo();
  assert.deepEqual(await pagar(sim, { energia: 12 }, true), { daEstamina: 0, dosPv: 0, energia: 2, daCondensacao: 10 });
  assert.equal(dialogos.abertos.length, 1);
  assert.deepEqual([sim.system.recursos.energia.value, cultivoDe(sim).acumulada], [0, 40]);
  // Recusou, ou fechou a janela: nada é cobrado, nem a barra.
  for (const resposta of [false, null]) {
    const nao = novo();
    assert.equal(await pagar(nao, { energia: 12, estamina: 3 }, resposta), null);
    assert.deepEqual([nao.system.recursos.energia.value, cultivoDe(nao).acumulada], [2, 50]);
    assert.equal(nao.system.recursos.estamina.value, novo().system.recursos.estamina.value);
  }
  // Nem as duas juntas pagam: avisa sem perguntar, e nada é cobrado.
  const falta = novo();
  assert.equal(await pagar(falta, { energia: 53 }), null);
  assert.equal(dialogos.abertos.length, 0);
  assert.deepEqual([falta.system.recursos.energia.value, cultivoDe(falta).acumulada], [2, 50]);
  // Só a energia tem essa reserva.
  assert.equal(await pagar(novo(), { mana: 500 }), null);
  // Quem não cultiva continua sem transbordo.
  assert.equal(await criarAtor({}).pagarCustos({ energia: 9999 }), null);
});

test("benefícios dos pilares: recurso no 1, 4 e 7, atributo no 3, 6, 8 e 9", () => {
  const com = (n, escolhas = {}) => cultivador({ nivel: 9,
    pilares: Array.from({ length: n }, (x, i) => ({ rachaduras: 1, atributo: escolhas[i + 1] ?? "" })) }).system;
  // [pilares, vida, estamina, estágio, pináculo]; a condensação 9 já dá 2 de vida e 1 de estamina.
  const casos = [
    [1, 2, 2, "inicial", false], [2, 2, 2, "inicial", false], [3, 2, 2, "inicial", true],
    [4, 3, 2, "intermediario", false], [6, 3, 2, "intermediario", true],
    [7, 3, 3, "avancado", false], [8, 3, 3, "avancado", true], [9, 3, 3, "pseudoNucleo", false]
  ];
  for (const [n, vida, estamina, estagio, pinaculo] of casos) {
    const c = com(n).cultivo;
    assert.deepEqual([c.bonusVida, c.bonusEstamina, c.fundacao.estagio, c.fundacao.pinaculo, c.pilaresValendo],
      [vida, estamina, estagio, pinaculo, n], `${n} pilares`);
  }
  assert.equal(com(0).cultivo.fundacao, null);
  // Atributo: físico ou Presença, escolhido no pilar; sem escolha fica pendente.
  const nove = com(9, { 3: "pre", 6: "for", 8: "pre", 9: "int" });
  assert.deepEqual(nove.cultivo.atributos, { pre: 2, for: 1 });
  assert.deepEqual(nove.cultivo.pilaresPendentes, [9], "Inteligência não é escolha de pilar");
  assert.equal(nove.atributos.pre.total, 12);
  assert.deepEqual(com(5).cultivo.pilaresPendentes, [3]);
  // Pilar que não vale não dá nada.
  const cedo = cultivador({ nivel: 8, pilares: [{ rachaduras: 1 }] }).system.cultivo;
  assert.deepEqual([cedo.bonusEstamina, cedo.fundacao], [1, null]);
});

test("afinidade de feitiço: 100 no tipo, 80 nos vizinhos, 60 nos seguintes, 40 no oposto", () => {
  assert.deepEqual(PYRO.afinidadesDeFeitico("emissao"),
    { emissao: 100, fortificacao: 80, transmutacao: 60, conjuracao: 40, especializacao: 0, manipulacao: 80 });
  assert.deepEqual(PYRO.afinidadesDeFeitico("transmutacao"),
    { emissao: 60, fortificacao: 80, transmutacao: 100, conjuracao: 80, especializacao: 0, manipulacao: 40 });
  // Só o especialista tem Especialização, e os outros tipos seguem o círculo.
  assert.deepEqual(PYRO.afinidadesDeFeitico("especializacao"),
    { emissao: 60, fortificacao: 40, transmutacao: 60, conjuracao: 80, especializacao: 100, manipulacao: 80 });
  assert.deepEqual(Object.values(PYRO.afinidadesDeFeitico("")), [0, 0, 0, 0, 0, 0]);
  assert.equal(cultivador({ nivel: 2, afinidade: "conjuracao" }).system.cultivo.afinidades.manipulacao, 60);
});

test("a lista de feitiços só abre na condensação 2", () => {
  const um = cultivador({ nivel: 1 }).system;
  assert.deepEqual([um.temFeiticos, um.temListaDeFeiticos, um.recursos.energia.max], [true, false, 1]);
  assert.equal(cultivador({ nivel: 2 }).system.temListaDeFeiticos, true);
  assert.equal(cultivador({ nivel: 0 }).system.temListaDeFeiticos, false);
});

test("feitiço é uma habilidade marcada: sempre ativa, com Intenção, energia e estamina", async () => {
  const ator = cultivador({ nivel: 2 });
  const hab = darItem(ator, "habilidade", { name: "Chama", system: { categoria: "passiva" } });
  assert.equal(hab.system.usaEscala, false);

  // Ao virar feitiço: deixa de ser passiva e ganha o custo padrão.
  const virou = { system: { ehFeitico: true } };
  await hab._preUpdate(virou, {}, game.user);
  assert.equal(virou.system.categoria, "ativavel");
  assert.deepEqual(virou.system.escala.custos, [{ recurso: "energia", base: 1 }, { recurso: "estamina", base: 1 }]);
  assert.equal(virou.system.escala.rotulo, "Intenção");
  await hab.update(virou);
  assert.equal(hab.system.usaEscala, true, "sem precisar ligar a escala");

  // Feitiço não volta a ser passiva nem vira postura; transformação pode.
  for (const [pedida, fica] of [["passiva", "ativavel"], ["postura", "ativavel"], ["transformacao", "transformacao"]]) {
    const mudanca = { system: { categoria: pedida } };
    await hab._preUpdate(mudanca, {}, game.user);
    assert.equal(mudanca.system.categoria, fica);
  }
  // Custo que a mesa já escreveu não é trocado pelo padrão.
  const proprio = darItem(ator, "habilidade", { name: "Outro", system: { escala: { custos: [{ recurso: "energia", base: 2 }] } } });
  const m = { system: { ehFeitico: true } };
  await proprio._preUpdate(m, {}, game.user);
  assert.equal(m.system.escala, undefined);
  // Habilidade comum não é tocada.
  const comum = { system: { categoria: "passiva" } };
  await darItem(ator, "habilidade", { name: "Comum", system: {} })._preUpdate(comum, {}, game.user);
  assert.deepEqual(comum, { system: { categoria: "passiva" } });
});

test("feitiços ficam na lista deles, fora das habilidades; a ficha do feitiço não oferece passiva", async () => {
  const ator = cultivador({ nivel: 2 }, { itens: [
    { type: "habilidade", name: "Chama", system: { ehFeitico: true, tipoFeitico: "emissao" } },
    { type: "habilidade", name: "Fôlego", system: { categoria: "passiva" } }] });
  const ctx = await new PyroActorSheet({ document: ator })._prepareContext({});
  assert.deepEqual(ctx.secoes.feiticos.itens.map(i => i.name), ["Chama"]);
  assert.deepEqual(ctx.secoes.habilidades.itens.map(i => i.name), ["Fôlego"]);
  assert.match(ctx.secoes.feiticos.itens[0].detalhes[0].texto, /Emissão/);
  assert.equal(ctx.tiposPoderes, "feitico");

  const feitico = ator.items.find(i => i.name === "Chama");
  const ficha = await new PyroItemSheet({ document: feitico })._prepareContext({});
  assert.deepEqual(Object.keys(ficha.categoriaOpts), ["ativavel", "transformacao"]);
  assert.equal(ficha.podeEscalar, false);
  const comum = await new PyroItemSheet({ document: ator.items.find(i => i.name === "Fôlego") })._prepareContext({});
  assert.deepEqual(Object.keys(comum.categoriaOpts), ["passiva", "ativavel", "postura", "transformacao"]);
});
