/**
 * Feitiçaria: níveis de sucesso, Condensação de QI, pilares, cultivar e romper.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { PYRO, dialogos, mensagens, dadosFixos } from "./ambiente.mjs";
import { criarAtor, reiniciarIds } from "./fabrica.mjs";
import { nivelDeSucesso } from "../module/sucesso.mjs";
import { resumoDoCultivo, talentoEfetivo, energiaDaCondensacao, afinidadesComAlmas } from "../module/cultivo-regras.mjs";
import { cultivar, romperNivel, tomarPilula, pilulasNoInventario } from "../module/cultivo.mjs";
import { qiDaPilula, qiDasPilulas, categoriasDePilula } from "../module/cultivo-regras.mjs";
import { bonusPorNivel } from "../module/progressao.mjs";
import { darItem } from "./fabrica.mjs";
import { PyroActorSheet } from "../module/sheets/actor-sheet.mjs";
import { PyroItemSheet } from "../module/sheets/item-sheet.mjs";
import { custoDaManutencao, intervaloDaManutencao, textoDaManutencao } from "../module/transformacao.mjs";
import { variaveisDeEfeito } from "../module/regras-efeito.mjs";
import { SYSTEM_ID } from "../module/sistema.mjs";
import { progridePorUso, registrarUso, descreverRequisito } from "../module/progressao.mjs";
import { praticaveis, descansar, QUALIDADES } from "../module/descanso.mjs";
import { somarEstresse, aplicarEstresse, ndComEstresse } from "../module/estresse.mjs";
import { nivelExaustao, aplicarExaustao } from "../module/efeitos.mjs";
import { usarEscala } from "../module/escala.mjs";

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

test("benefícios dos níveis: atributo, guarda e estamina", () => {
  const base = cultivador({ nivel: 0 }, { atributos: { vig: 10, for: 10 } });
  const nove = cultivador({ nivel: 9, atributos: { 3: "for", 4: "for", 6: "vig" } }, { atributos: { vig: 10, for: 10 } });
  assert.deepEqual(nove.system.cultivo.atributos, { for: 2, vig: 1 });
  assert.deepEqual(nove.system.cultivo.pendentes, [8]);
  assert.equal(nove.system.atributos.for.total, 12);
  assert.equal(nove.system.atributos.vig.total, 11);
  // Guarda por AGI nos níveis 5 e 9, estamina por VIG no 7. Vida só do 10 em diante.
  assert.deepEqual([nove.system.cultivo.bonusVida, nove.system.cultivo.bonusGuarda, nove.system.cultivo.bonusEstamina], [0, 2, 1]);
  assert.equal(base.system.recursos.guarda.max, 10 + 10);
  assert.equal(nove.system.recursos.guarda.max, 10 + 10 * 3);
  const porVig = (ator, rec, mult) => ator.system.recursos[rec].max - ator.system.atributos.vig.total * mult;
  const multPv = PYRO.vidaPorVigTamanho(base.system.tamanho, 0) + 1;
  assert.equal(base.system.recursos.pv.max, 10 * multPv);
  assert.equal(nove.system.recursos.pv.max, 11 * multPv);
  assert.equal(base.system.recursos.estamina.max, 10 * 3);
  assert.equal(nove.system.recursos.estamina.max, 11 * 4);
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
    assert.equal(perfeito.cultivo.bonusVida, 1 + 1, "o nível 10 e o pilar 10");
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
    assert.deepEqual([com.system.cultivo.proximo.nivel, com.system.cultivo.proximo.nd], [10, 45]);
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
  // Nível com energia 0 nas configurações está indefinido e não pode ser rompido.
  const energiaDoQuatro = PYRO.cultivo.niveis[3].energia;
  assert.equal(energiaDoQuatro, 900);
  PYRO.cultivo.niveis[3].energia = 0;
  try {
    const indefinido = cultivador({ nivel: 3, acumulada: 99999 });
    assert.equal(indefinido.system.cultivo.podeRomper, false);
    assert.equal(await comDado(3, respostas(), () => romperNivel(indefinido)), null);
  } finally {
    PYRO.cultivo.niveis[3].energia = energiaDoQuatro;
  }
  // Com a tabela cheia, o 4 pede 900 e o 13 pede 3500 com ND 60.
  assert.equal(cultivador({ nivel: 3, acumulada: 900 }).system.cultivo.podeRomper, true);
  assert.equal(cultivador({ nivel: 3, acumulada: 899 }).system.cultivo.podeRomper, false);
  assert.deepEqual(PYRO.cultivo.niveis.map(n => n.energia),
    [60, 330, 700, 900, 1350, 1400, 2100, 2200, 3300, 3350, 3400, 3450, 3500]);
  assert.deepEqual(PYRO.cultivo.niveis.map(n => n.nd),
    [15, 17, 19, 21, 26, 28, 33, 35, 40, 45, 50, 55, 60]);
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
  // [pilares, guarda, estamina, estágio, pináculo]; a condensação 9 já dá 2 de guarda e 1 de estamina.
  const casos = [
    [1, 2, 2, "inicial", false], [2, 2, 2, "inicial", false], [3, 2, 2, "inicial", true],
    [4, 3, 2, "intermediario", false], [6, 3, 2, "intermediario", true],
    [7, 3, 3, "avancado", false], [8, 3, 3, "avancado", true], [9, 3, 3, "pseudoNucleo", false]
  ];
  for (const [n, guarda, estamina, estagio, pinaculo] of casos) {
    const c = com(n).cultivo;
    assert.equal(c.bonusVida, 0, "na condensação 9 nenhum pilar dá vida: só o décimo");
    assert.deepEqual([c.bonusGuarda, c.bonusEstamina, c.fundacao.estagio, c.fundacao.pinaculo, c.pilaresValendo],
      [guarda, estamina, estagio, pinaculo, n], `${n} pilares`);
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

test("transformação com Intenção: os pontos pagam a entrada e valem enquanto a forma durar", async () => {
  const ator = cultivador({ nivel: 3, acumulada: 0 }, { itens: [
    { type: "habilidade", name: "Controle de Espadas", system: {
      ehFeitico: true, tipoFeitico: "manipulacao", categoria: "transformacao",
      // O custo escrito aqui é o de antes da Intenção: com ela ligada não vale mais.
      manutencao: { intervalo: 3, unidade: "turnos", custos: [{ recurso: "energia", valor: "9" }] },
      escala: { ativa: true, rotulo: "Intenção", manutencao: [{ recurso: "energia", base: 1 }],
        custos: [{ recurso: "energia", base: 1 }, { recurso: "estamina", base: 1 }],
        escalamentos: [{ nome: "Ferramentas", base: 1, porPonto: 1, faces: 0, tipoDano: "" }] } },
      effects: [{ name: "Lâminas no ar", changes: [] }] }] });
  ator._dadosSystem.recursos.energia.value = 20;
  ator._dadosSystem.recursos.estamina.value = 20;
  ator.preparar();
  const forma = ator.items.find(i => i.name === "Controle de Espadas");
  assert.equal(forma.system.transformaComIntencao, true);
  assert.equal(forma.system.usaEscala, false, "a janela de uso simples é só da ativável");
  assert.equal(forma.system.custoPelaEscala, true);
  // Fora da forma vale um ponto em cada escalamento.
  assert.equal(forma.getRollData().ferramentas, 1);
  assert.deepEqual(custoDaManutencao(forma), { energia: 1 });

  // Sem pontos nada é cobrado: o pedido abre a janela.
  mensagens.lista.length = 0;
  await ator.alternarTransformacao(forma);
  assert.equal(ator.emTransformacao(forma.id), false);
  assert.equal(ator.system.recursos.energia.value, 20);
  assert.equal(mensagens.lista.length, 0);

  // Intenção 3: 6 de energia e 6 de estamina (1 + 2 + 3), três ferramentas.
  const saiu = await ator.alternarTransformacao(forma, { pontos: { 0: 3 } });
  assert.ok(saiu);
  assert.equal(ator.emTransformacao(forma.id), true);
  assert.equal(ator.system.recursos.energia.value, 14);
  assert.equal(ator.system.recursos.estamina.value, 14);
  const marcador = ator.effects.find(e => e.flags?.[SYSTEM_ID]?.transformacao === forma.id);
  assert.deepEqual(marcador.flags[SYSTEM_ID].escala, {
    pontos: { 0: 3 }, variaveis: { intencao: 3, esforco: 3, ferramentas: 3 } });
  const card = mensagens.lista.at(-1);
  assert.match(card.content, /Ferramentas/);
  assert.match(card.content, /Intenção 3/);
  assert.deepEqual(card.flags[SYSTEM_ID].variaveis, { intencao: 3, esforco: 3, ferramentas: 3 });

  // Enquanto a forma dura, a manutenção e os efeitos leem o que ela rendeu.
  assert.equal(forma.getRollData().ferramentas, 3);
  // Intenção 3 na curva de base 1: 1 + 2 + 3.
  assert.deepEqual(custoDaManutencao(forma), { energia: 6 });
  assert.equal(variaveisDeEfeito(ator, forma, { naFicha: true }).ferramentas, 3);
  await ator.manterTransformacoes(3);
  assert.equal(ator.system.recursos.energia.value, 8);

  // Um segundo pedido vindo da janela não derruba a forma nem cobra de novo.
  assert.equal(await ator.alternarTransformacao(forma, { pontos: { 0: 1 } }), false);
  assert.equal(ator.emTransformacao(forma.id), true);
  assert.equal(ator.system.recursos.energia.value, 8);

  // O clique comum sai da forma, e os valores voltam ao mínimo.
  await ator.alternarTransformacao(forma);
  assert.equal(ator.emTransformacao(forma.id), false);
  assert.equal(forma.getRollData().ferramentas, 1);

  // Sem recurso para os pontos pedidos a forma não começa.
  ator._dadosSystem.recursos.energia.value = 2;
  ator.preparar();
  assert.equal(await ator.alternarTransformacao(forma, { pontos: { 0: 3 } }), false);
  assert.equal(ator.emTransformacao(forma.id), false);
  assert.equal(ator.system.recursos.energia.value, 2);
});

test("a caixa de Intenção aparece na transformação e some no feitiço ativável", async () => {
  const ator = cultivador({ nivel: 2 }, { itens: [
    { type: "habilidade", name: "Forma", system: { categoria: "transformacao" } },
    { type: "habilidade", name: "Forma Feitiço", system: { categoria: "transformacao", ehFeitico: true, escala: { ativa: true } } },
    { type: "habilidade", name: "Postura", system: { categoria: "postura", escala: { ativa: true } } }] });
  const ficha = nome => new PyroItemSheet({ document: ator.items.find(i => i.name === nome) })._prepareContext({});
  const comum = await ficha("Forma");
  assert.ok(comum.camposDaManutencao.length > 0, "sem Intenção o custo da manutenção fica onde estava");
  assert.equal(comum.podeEscalar, true);
  assert.equal(comum.escalaAtiva, false, "caixa desligada: o custo segue nos campos de sempre");
  const feitico = await ficha("Forma Feitiço");
  assert.equal(feitico.podeEscalar, true);
  assert.equal(feitico.escalaAtiva, true);
  assert.deepEqual(feitico.camposDaManutencao, [], "com Intenção ele vai para a aba Escala");
  assert.equal(feitico.escala.ehForma, true);
  const postura = await ficha("Postura");
  assert.equal(postura.podeEscalar, false);
  assert.equal(postura.escalaAtiva, false);
});

test("feitiço sobe de nível pelo uso, na tabela das magias; a habilidade comum não", async () => {
  const ator = cultivador({ nivel: 3 }, { itens: [
    { type: "habilidade", name: "Chama", system: { ehFeitico: true, tipoFeitico: "emissao", nivel: 1,
      escala: { limite: "2", custos: [{ recurso: "energia", base: 1 }],
        escalamentos: [{ nome: "Dano", base: 1, porPonto: 1, faces: 6, tipoDano: "fogo" }] } } },
    { type: "habilidade", name: "Forma", system: { ehFeitico: true, categoria: "transformacao", nivel: 1 } },
    { type: "habilidade", name: "Golpe", system: { categoria: "ativavel", nivel: 1, escala: { ativa: true,
      escalamentos: [{ nome: "Dano", base: 1, porPonto: 1, faces: 6, tipoDano: "" }] } } }] });
  ator._dadosSystem.recursos.energia.value = 30;
  ator.preparar();
  const chama = ator.items.find(i => i.name === "Chama");
  const golpe = ator.items.find(i => i.name === "Golpe");
  assert.equal(progridePorUso(chama), true);
  assert.equal(progridePorUso(golpe), false);
  assert.equal(golpe.system.progresso, undefined);
  assert.deepEqual(praticaveis(ator).map(p => p.nome), ["Cultivo (Perícia)", "Chama (Feitiço)", "Forma (Feitiço)"]);
  assert.match(descreverRequisito(chama).texto, /2 rotineiras/);

  // O uso comum sai rotineiro, com o botão de contar; a habilidade comum não ganha nada.
  mensagens.lista.length = 0;
  await usarEscala(ator, chama, {});
  let card = mensagens.lista.at(-1);
  assert.match(card.content, /pyro-contar-uso/);
  assert.match(card.content, /data-classe="rotineira"/);
  assert.equal(card.flags[SYSTEM_ID].classeRolagem, "rotineira");
  assert.equal(card.flags[SYSTEM_ID].usoDe, chama.uuid);
  await usarEscala(ator, golpe, {});
  assert.doesNotMatch(mensagens.lista.at(-1).content, /pyro-classe-rolagem/);

  // Além do limite quem mede é o teste de sobrecarga: o card do feitiço não conta.
  await usarEscala(ator, chama, { 0: 3 });
  card = mensagens.lista.at(-1);
  assert.match(card.content, /sobrecarga/i);
  assert.doesNotMatch(card.content, /pyro-contar-uso/);
  assert.equal(card.flags[SYSTEM_ID].classeRolagem, null);

  // Entrar na forma de um feitiço também é um uso.
  await ator.alternarTransformacao(ator.items.find(i => i.name === "Forma"));
  assert.match(mensagens.lista.at(-1).content, /data-classe="rotineira"/);

  // Nível 2 pede 2 rotineiras e 1 difícil ou muito difícil, em qualquer ordem.
  await registrarUso(chama, "rotineira");
  await registrarUso(chama, "rotineira");
  assert.deepEqual([chama.system.nivel, chama.system.contadores.rotineiras], [1, 2]);
  const subiu = await registrarUso(chama, "dificil");
  assert.equal(subiu.subiu, true);
  assert.equal(chama.system.nivel, 2);
  assert.deepEqual({ ...chama.system.contadores }, { rotineiras: 0, dificeis: 0, muitoDificeis: 0 });
  assert.equal(chama.getRollData().nvl, 2);
  // A ordem não importa: a rotineira que completa o requisito também sobe o nível.
  await registrarUso(chama, "dificil");
  await registrarUso(chama, "rotineira");
  await registrarUso(chama, "rotineira");
  assert.equal(chama.system.nivel, 2, "o nível 3 pede 3 rotineiras");
  assert.equal((await registrarUso(chama, "rotineira")).subiu, true);
  assert.equal(chama.system.nivel, 3);
  // A habilidade comum não conta uso.
  assert.equal(await registrarUso(golpe, "dificil"), null);
  assert.equal(golpe.system.nivel, 1);
});

test("o intervalo da manutenção aceita fórmula e nunca vale menos que 1", async () => {
  const ator = cultivador({ nivel: 3 }, { itens: [
    { type: "habilidade", name: "Forma", system: { categoria: "transformacao", nivel: 0,
      manutencao: { intervalo: "@nvl", unidade: "turnos", custos: [{ recurso: "estamina", valor: "1" }] } } }] });
  ator._dadosSystem.recursos.estamina.value = 20;
  ator.preparar();
  const forma = ator.items.find(i => i.name === "Forma");
  const noNivel = nivel => { forma._dadosSystem.nivel = nivel; ator.preparar(); return intervaloDaManutencao(forma); };
  assert.deepEqual([noNivel(0), noNivel(1), noNivel(2), noNivel(5)], [1, 1, 2, 5]);
  // Número de antes continua valendo; vazio, zero e fórmula quebrada cobram toda vez.
  const com = escrito => { forma._dadosSystem.manutencao.intervalo = escrito; ator.preparar(); return intervaloDaManutencao(forma); };
  assert.deepEqual([com(3), com("3"), com(""), com("0"), com("@nvl - 9"), com("abc")], [3, 3, 1, 1, 1, 1]);
  assert.equal(com("@nvl * 2"), 10);

  // Nível 2, a cada @nvl turnos: quatro turnos cobram duas vezes.
  com("@nvl"); noNivel(2);
  await ator.alternarTransformacao(forma);
  const antes = ator.system.recursos.estamina.value;
  await ator.manterTransformacoes(4);
  assert.equal(ator.system.recursos.estamina.value, antes - 2);
  assert.match(textoDaManutencao(forma), /2 turnos/);
});

test("estresse: vai até 10, e o que passa tira 10 e vira exaustão", async () => {
  assert.deepEqual(somarEstresse(0, 3), { estresse: 3, exaustao: 0 });
  assert.deepEqual(somarEstresse(7, 3), { estresse: 10, exaustao: 0 });
  assert.deepEqual(somarEstresse(10, 2), { estresse: 2, exaustao: 1 });
  assert.deepEqual(somarEstresse(8, 3), { estresse: 1, exaustao: 1 });
  assert.deepEqual(somarEstresse(10, 20), { estresse: 10, exaustao: 2 });

  const ator = cultivador();
  assert.equal(ator.system.estresse, 0);
  await aplicarEstresse(ator, 10);
  assert.deepEqual([ator.system.estresse, nivelExaustao(ator)], [10, 0]);
  const ficou = await aplicarEstresse(ator, 2);
  assert.deepEqual([ator.system.estresse, nivelExaustao(ator)], [2, 1]);
  assert.deepEqual(ficou, { estresse: 2, exaustao: 1, totalExaustao: 1, mudou: -8 });
  // Tirar não passa de zero nem mexe na exaustão.
  await aplicarEstresse(ator, -5);
  assert.deepEqual([ator.system.estresse, nivelExaustao(ator)], [0, 1]);
});

test("sobrecarga: a falha dá estresse, e o estresse que já existe soma no ND", async () => {
  const ator = cultivador({}, { atributos: { sab: 12 } });
  const rolar = (nd, estresse) => {
    dialogos.responder(respostas({ nd, estresse }));
    mensagens.lista.length = 0;
    return ator.rolarSobrecarga({ nd, estresse, atributo: "sab" });
  };
  // Falha (o dado fixo é 1): 3 de estresse, nenhuma exaustão.
  dadosFixos.valor = 1;
  await rolar(30, 3);
  assert.deepEqual([ator.system.estresse, nivelExaustao(ator)], [3, 0]);
  assert.match(mensagens.lista.at(-1).content ?? mensagens.lista.at(-1).flavor ?? "", /Estresse|estresse/);
  // Com 3 de estresse, o ND 11 do card chega à janela como 14, e o card do teste avisa.
  // As janelas e os cards anunciam o mesmo número.
  assert.equal(ndComEstresse(ator, 11), 14);
  assert.equal(ndComEstresse(ator, 0), 0);
  await rolar(11, 2);
  assert.ok(dialogos.abertos.at(-1).conteudo.includes('name="nd" value="14"'), dialogos.abertos.at(-1).conteudo);
  const texto = JSON.stringify(mensagens.lista.at(-1));
  assert.match(texto, /Estresse 3: \+3 no ND/);
  // Falhas seguidas: de 10 para cima sai 10 e entra 1 de exaustão.
  await ator.update({ "system.estresse": 10 });
  await rolar(40, 2);
  assert.deepEqual([ator.system.estresse, nivelExaustao(ator)], [2, 1]);
  dadosFixos.valor = null;
});

test("PV não volta por cena: só no descanso, DET + 1", async () => {
  const ferido = async pv => {
    const ator = cultivador();
    await ator.update({ "system.recursos.pv.value": pv, "system.recursos.estamina.value": 0 });
    return ator;
  };
  const cena = await ferido(5);
  await cena.recuperarCena({ aviso: false });
  assert.equal(cena.system.recursos.pv.value, 5);
  // A estamina segue enchendo por cena: 2 + DET por VIG.
  assert.deepEqual([cena.system.recursos.estamina.value, cena.system.recursos.estamina.max], [30, 30]);

  const det = cena.system.det;
  for (const qualidade of ["pessimo", "normal", "luxuoso"]) {
    const ator = await ferido(5);
    mensagens.limpar();
    await descansar(ator, { qualidade, mensagemId: `pv-${qualidade}` });
    assert.equal(ator.system.recursos.pv.value, 5 + det + 1, qualidade);
    assert.match(mensagens.lista.at(-1).content, new RegExp(`Recuperou ${det + 1} de PV`));
  }
  // Não passa do máximo, e quem está inteiro não ganha linha no card.
  const quase = await ferido(cena.system.recursos.pv.max - 1);
  await descansar(quase, { qualidade: "normal", mensagemId: "pv-quase" });
  assert.equal(quase.system.recursos.pv.value, quase.system.recursos.pv.max);
});

test("Guarda: INT + AGI x o tamanho, mais os efeitos por INT e por AGI", () => {
  const de = (system = {}) => {
    const ator = cultivador({}, { atributos: { int: 6, agi: 8 } });
    Object.assign(ator._dadosSystem, system);
    ator.preparar();
    return ator.system.recursos.guarda.max;
  };
  assert.equal(de(), 14);
  // Quanto menor, mais Guarda por AGI; quanto maior, menos. A INT não muda.
  assert.deepEqual(["minusculo", "pequenino", "pequeno", "medio", "grande", "gigante", "massivo", "colossal"]
    .map(tamanho => de({ tamanho })), [46, 30, 22, 14, 10, 8, 6, 6]);
  assert.equal(de({ guardaPorIntBonus: 1 }), 20);
  assert.equal(de({ guardaPorAgiBonus: 0.5 }), 18);
});

test("o dano bate primeiro na Guarda, e a cura vai para ela se não disser Vida", async () => {
  const ator = cultivador({}, { atributos: { int: 6, agi: 8 } });
  // Ficha que nunca teve a Guarda escrita começa com ela cheia.
  assert.deepEqual([ator.system.recursos.guarda.value, ator.system.recursos.guarda.max], [14, 14]);
  const barras = () => [ator.system.recursos.guarda.value, ator.system.recursos.pv.value];
  await ator.update({ "system.recursos.guarda.value": 10, "system.recursos.pv.value": 20 });
  assert.match(await ator.aplicarDano([{ tipo: "", total: 4 }]), /-4 de Guarda \(agora 6\)$|-4 de Guarda \(agora 6\) \(/);
  assert.deepEqual(barras(), [6, 20]);
  // O que passa da Guarda chega ao PV.
  const resumo = await ator.aplicarDano([{ tipo: "", total: 9 }]);
  assert.deepEqual(barras(), [0, 17]);
  assert.match(resumo, /-6 de Guarda \(agora 0\) · -3 PV \(agora 17\)/);
  await ator.aplicarDano([{ tipo: "", total: 5 }]);
  assert.deepEqual(barras(), [0, 12]);

  assert.match(await ator.aplicarCura(3), /\+3 de Guarda \(agora 3\)/);
  assert.deepEqual(barras(), [3, 12]);
  assert.match(await ator.aplicarCura(4, { em: "vida" }), /\+4 PV \(agora 16\)/);
  assert.deepEqual(barras(), [3, 16]);
  // Não passa do máximo.
  await ator.aplicarCura(999);
  assert.equal(ator.system.recursos.guarda.value, ator.system.recursos.guarda.max);
  // A estamina que falta também passa pela Guarda antes do PV.
  await ator.update({ "system.recursos.estamina.value": 0, "system.recursos.guarda.value": 1 });
  assert.equal(ator.vidaComGuarda, 17);
  assert.deepEqual(await ator.pagarEstamina(3), { daEstamina: 0, dosPv: 3 });
  assert.deepEqual(barras(), [0, 14]);
});

test("descanso: a Guarda volta pela AGI e pela qualidade, e Ajeitar equipamento solta o card", async () => {
  const descansa = async (qualidade, escolhas = {}) => {
    const ator = cultivador({}, { atributos: { int: 6, agi: 9 } });
    await ator.update({ "system.recursos.guarda.value": 0 });
    mensagens.limpar();
    await descansar(ator, { qualidade, mensagemId: `g-${qualidade}`, escolhas });
    return ator.system.recursos.guarda.value;
  };
  assert.deepEqual([await descansa("pessimo"), await descansa("ruim"), await descansa("normal")], [4, 4, 9]);
  // O máximo é 15 (INT 6 + AGI 9): o dobro da AGI já enche.
  assert.deepEqual([await descansa("confortavel"), await descansa("luxuoso")], [15, 15]);
  // Ajeitar equipamento não cura sozinho: solta um card com a INT, para quem clicar.
  assert.equal(await descansa("normal", { ajeitar: { vezes: 2 } }), 9);
  const cards = mensagens.lista.filter(m => /ajeita o equipamento/.test(m.content));
  assert.deepEqual(cards.map(m => [m.flags[SYSTEM_ID].cura, m.flags[SYSTEM_ID].curaVida]), [[6, undefined], [6, undefined]]);
});

test("consumível de cura: vai para a Guarda, ou para a Vida no item que diz isso", async () => {
  const usar = async system => {
    const ator = cultivador();
    const item = darItem(ator, "consumivel", { name: "Poção", system: { quantidade: 1, formula: "2d4", ...system } });
    mensagens.limpar();
    await item.usar();
    const card = mensagens.lista.at(-1);
    return [card.flags[SYSTEM_ID], card.rolls[0].total];
  };
  const [daGuarda, total] = await usar({});
  assert.deepEqual([daGuarda.cura, daGuarda.curaVida], [total, undefined]);
  const [daVida, totalVida] = await usar({ recupera: "vida" });
  assert.deepEqual([daVida.cura, daVida.curaVida], [0, totalVida]);
});

test("Vontade de Viver: volta com 1 de PV e a Guarda inteira", async () => {
  const ator = cultivador({}, { atributos: { int: 6, agi: 8 } });
  await ator.update({ "system.recursos.pv.value": 0, "system.recursos.guarda.value": 0,
    "system.recursos.vontade.value": 3 });
  mensagens.limpar();
  await ator.vontadeDeViver();
  const r = ator.system.recursos;
  assert.deepEqual([r.pv.value, r.guarda.value, r.vontade.value], [1, 14, 1]);
  assert.match(mensagens.lista.at(-1).content, /voltou com 1 PV e a Guarda inteira \(14\)/);
});

test("consumível que devolve estamina ou energia: o card leva o recurso, e a ficha recebe até o máximo", async () => {
  const ator = cultivador({ nivel: 3 }, { atributos: { int: 7 } });
  const usar = async (nome, system) => {
    const item = darItem(ator, "consumivel", { name: nome, system: { quantidade: 1, ...system } });
    mensagens.limpar();
    await item.usar();
    return mensagens.lista.at(-1).flags[SYSTEM_ID];
  };
  const energia = await usar("Refrescamento", { formula: "[INT]", recupera: "energia" });
  assert.deepEqual([energia.cura, energia.recupera], [0, { recurso: "energia", total: 7 }]);
  const estamina = await usar("Relaxamento", { formula: "4", recupera: "estamina" });
  assert.deepEqual(estamina.recupera, { recurso: "estamina", total: 4 });

  await ator.update({ "system.recursos.energia.value": 0, "system.recursos.estamina.value": 1 });
  const maxima = ator.system.recursos.energia.max;
  assert.match(await ator.aplicarRecurso("energia", 7), new RegExp(`\\+${maxima} de Energia \\(agora ${maxima}\\)`));
  assert.equal(ator.system.recursos.energia.value, maxima);
  await ator.aplicarRecurso("estamina", 4);
  assert.equal(ator.system.recursos.estamina.value, 5);
});

test("quantidade com fração: o artefato guarda meio e um quarto, o resto arredonda para inteiro", async () => {
  const ator = cultivador();
  const gravar = async (item, quantidade) => {
    const mudanca = { system: { quantidade } };
    await item._preUpdate(mudanca, {}, game.user);
    return mudanca.system.quantidade;
  };
  const pedra = darItem(ator, "equipamento", { name: "Pedra", system: { categoria: "artefato" } });
  assert.deepEqual([await gravar(pedra, 0.5), await gravar(pedra, 0.75), await gravar(pedra, 0.3)], [0.5, 0.75, 0.25]);
  const pocao = darItem(ator, "consumivel", { name: "Poção", system: { formula: "1d4" } });
  assert.deepEqual([await gravar(pocao, 0.5), await gravar(pocao, 0.25)], [1, 0]);
  const elmo = darItem(ator, "equipamento", { name: "Elmo", system: { categoria: "equipamento" } });
  assert.equal(await gravar(elmo, 0.75), 1);
});

test("Tratar ferimentos rola 1d4 de Vida, e o card cura a Vida", async () => {
  const ator = cultivador();
  mensagens.limpar();
  await descansar(ator, { qualidade: "normal", mensagemId: "tratar", escolhas: { tratar: { vezes: 1 } } });
  const card = mensagens.lista.at(-1);
  const flags = card.flags[SYSTEM_ID];
  assert.equal(card.rolls[0].formula, "1d4");
  assert.deepEqual([flags.cura, flags.curaVida], [0, card.rolls[0].total]);
});

test("descanso: tira estresse pela qualidade e por relaxar; exaustão só com repouso", async () => {
  const descansa = async (qualidade, escolhas = {}) => {
    const ator = cultivador();
    await aplicarExaustao(ator, 2);
    await ator.update({ "system.estresse": 10 });
    await descansar(ator, { qualidade, mensagemId: `m-${qualidade}`, escolhas });
    return [ator.system.estresse, nivelExaustao(ator)];
  };
  assert.deepEqual(await descansa("pessimo"), [10, 2]);
  assert.deepEqual(await descansa("ruim"), [10, 2]);
  assert.deepEqual(await descansa("normal"), [5, 2]);
  assert.deepEqual(await descansa("confortavel"), [0, 2]);
  assert.deepEqual(await descansa("luxuoso"), [0, 2]);
  // 1 ação tira mais 5; 2 ações tiram 1 de exaustão.
  assert.deepEqual(await descansa("normal", { relaxar: { vezes: 1 } }), [0, 2]);
  assert.deepEqual(await descansa("ruim", { relaxar: { vezes: 1 } }), [5, 2]);
  assert.deepEqual(await descansa("normal", { repousar: { vezes: 1 } }), [5, 1]);
  assert.equal(QUALIDADES.normal.acoes, 2);
});

test("pílula: X / (1 + log2(n)), cada uma arredondada sozinha", () => {
  const pct = n => Math.round(10000 / (1 + Math.log2(n))) / 100;
  assert.deepEqual([1, 2, 3, 4, 10, 20].map(pct), [100, 50, 38.69, 33.33, 23.14, 18.79]);
  assert.deepEqual([1, 2, 3, 4, 10, 20].map(n => qiDaPilula(100, n)), [100, 50, 38, 33, 23, 18]);
  // Já consumiu 10 e toma mais 2 de potência 100: 22 + 21.
  assert.deepEqual(qiDasPilulas(100, 10, 2), { parcelas: [{ n: 11, qi: 22 }, { n: 12, qi: 21 }], total: 43 });
  assert.deepEqual(qiDasPilulas(100, 0, 0), { parcelas: [], total: 0 });
});

test("pílula: contagem por categoria, Qi guardado e entregue no próximo cultivar", async () => {
  const ator = cultivador({ nivel: 1, acumulada: 5, talento: 10,
    pilulas: [{ nome: "Condensação de QI", consumidas: 10 }] }, { itens: [
    { type: "consumivel", name: "Pílula de Condensação", system: { quantidade: 3,
      pilula: { ativa: true, potencia: 100, categoria: "condensação de qi" } } },
    { type: "consumivel", name: "Pílula do Lótus", system: { quantidade: 1, pilula: { ativa: true, potencia: 80 } } },
    { type: "consumivel", name: "Poção", system: { quantidade: 1 } }] });
  const item = nome => ator.items.find(i => i.name === nome);
  assert.deepEqual(pilulasNoInventario(ator).map(i => i.name), ["Pílula de Condensação", "Pílula do Lótus"]);

  // Duas do inventário pela janela: 11ª e 12ª da categoria.
  mensagens.lista.length = 0;
  dialogos.responder({ origem: item("Pílula de Condensação").id, quantidade: 2 });
  assert.equal(await tomarPilula(ator), 43);
  assert.equal(item("Pílula de Condensação").system.quantidade, 1);
  assert.deepEqual(cultivoDe(ator).pilulas.map(p => ({ ...p })), [{ nome: "Condensação de QI", consumidas: 12 }]);
  assert.equal(cultivoDe(ator).qiDePilulas, 43);
  assert.equal(ator.system.cultivo.qiDePilulas, 43);
  assert.match(mensagens.lista.at(-1).content, /11ª pílula: \+22/);

  // Usar o item direto conta igual. Sem categoria, a pílula abre a dela pelo nome: é a 1ª.
  await item("Pílula do Lótus").usar();
  assert.equal(item("Pílula do Lótus").system.quantidade, 0);
  assert.deepEqual(cultivoDe(ator).pilulas.map(p => [p.nome, p.consumidas]),
    [["Condensação de QI", 12], ["Pílula do Lótus", 1]]);
  assert.equal(cultivoDe(ator).qiDePilulas, 43 + 80);

  // Avulsa, numa categoria que já existe e numa nova.
  dialogos.responder({ origem: "avulsa", quantidade: 1, categoria: "Estabelecimento da Fundação", potencia: 50 });
  assert.equal(await tomarPilula(ator), 50);
  dialogos.responder({ origem: "avulsa", quantidade: 1, categoria: "nova", categoriaNova: "Pílula do lótus", potencia: 80 });
  assert.equal(await tomarPilula(ator), 40, "a 2ª da mesma categoria, mesmo escrita com outra caixa");
  assert.equal(cultivoDe(ator).pilulas.length, 3);
  assert.equal(cultivoDe(ator).qiDePilulas, 213);

  // Mais do que tem, ou sem categoria: nada muda.
  dialogos.responder({ origem: item("Pílula de Condensação").id, quantidade: 5 });
  assert.equal(await tomarPilula(ator), null);
  dialogos.responder({ origem: "avulsa", quantidade: 1, categoria: "nova", categoriaNova: " ", potencia: 80 });
  assert.equal(await tomarPilula(ator), null);
  assert.equal(cultivoDe(ator).qiDePilulas, 213);

  // O cultivar seguinte falha feio (ganho 0) e mesmo assim entrega as pílulas, sem multiplicar.
  mensagens.lista.length = 0;
  const ganho = await comDado(1, respostas({ bonus: -50 }), () => cultivar(ator));
  assert.equal(ganho, 213);
  assert.deepEqual([cultivoDe(ator).acumulada, cultivoDe(ator).qiDePilulas], [218, 0]);
  assert.match(mensagens.lista.at(-1).content, /\+213 de Qi das pílulas/);
  // A contagem fica para sempre; o Qi guardado não entra duas vezes.
  assert.equal(await comDado(1, respostas({ bonus: -50 }), () => cultivar(ator)), 0);
  assert.equal(cultivoDe(ator).pilulas[0].consumidas, 12);
});

test("pílula: as categorias oferecidas e os campos da ficha do consumível", async () => {
  const ator = cultivador({ pilulas: [{ nome: "Lótus", consumidas: 2 }, { nome: "condensação de qi", consumidas: 1 }] },
    { itens: [{ type: "consumivel", name: "Pílula", system: { pilula: { ativa: true, potencia: 10, categoria: "Antiga" } } },
      { type: "consumivel", name: "Poção", system: {} }] });
  // Só as que o Caminho já conta: o sistema não traz categoria pronta.
  assert.deepEqual(categoriasDePilula(cultivoDe(ator)), ["Lótus", "condensação de qi"]);
  assert.deepEqual(categoriasDePilula({}), []);
  const ficha = nome => new PyroItemSheet({ document: ator.items.find(i => i.name === nome) })._prepareContext({});
  assert.deepEqual(Object.keys((await ficha("Pílula")).categoriasDaPilula),
    ["", "Lótus", "condensação de qi", "Antiga"]);
  assert.equal((await ficha("Poção")).categoriasDaPilula, null);
});

test("manutenção sem energia: o chat pergunta, e quem aceita segue pagando com a acumulada", async () => {
  const montar = () => {
    const ator = cultivador({ nivel: 3, acumulada: 100 }, { itens: [
      { type: "habilidade", name: "Forma", system: { categoria: "transformacao",
        manutencao: { intervalo: "1", unidade: "turnos", custos: [{ recurso: "energia", valor: "2" }] } } }] });
    ator._dadosSystem.recursos.energia.value = 3;
    ator.preparar();
    return { ator, forma: ator.items.find(i => i.name === "Forma") };
  };
  const marcadorDe = (ator, forma) => ator.effects.find(e => e.flags?.[SYSTEM_ID]?.transformacao === forma.id);
  const estado = ator => [ator.system.recursos.energia.value, cultivoDe(ator).acumulada];

  const { ator, forma } = montar();
  await ator.alternarTransformacao(forma);
  // Primeiro turno: a barra paga.
  assert.deepEqual((await ator.manterTransformacoes(1)).caidas, []);
  assert.deepEqual(estado(ator), [1, 100]);
  // Segundo turno: a barra não cobre. A forma não cai, a acumulada não é tocada e o chat pergunta.
  mensagens.limpar(); dialogos.limpar();
  assert.deepEqual((await ator.manterTransformacoes(1)).caidas, []);
  assert.deepEqual(estado(ator), [1, 100]);
  assert.equal(ator.emTransformacao(forma.id), true);
  assert.equal(mensagens.lista.length, 1);
  assert.match(mensagens.lista[0].content, /pyro-manter-forma/);
  assert.equal(dialogos.abertos.length, 0, "nada de janela: a pergunta é no chat");
  // Enquanto ninguém responde, a dívida cresce e o card não se repete.
  await ator.manterTransformacoes(2);
  assert.equal(mensagens.lista.length, 1);
  assert.equal(marcadorDe(ator, forma).flags[SYSTEM_ID].manutencaoDevida, 3);

  // Aceitou: paga as três cobranças que esperavam (6), 1 da barra e 5 da acumulada.
  assert.equal(await ator.resolverManutencao(forma.id, true), true);
  assert.deepEqual(estado(ator), [0, 95]);
  assert.equal(ator.emTransformacao(forma.id), true);
  // Dali em diante sai da acumulada sem perguntar de novo.
  mensagens.limpar();
  assert.deepEqual((await ator.manterTransformacoes(2)).caidas, []);
  assert.deepEqual(estado(ator), [0, 91]);
  assert.equal(mensagens.lista.length, 0);
  assert.equal(dialogos.abertos.length, 0);
  // Quando nem a acumulada cobre, a forma cai como sempre.
  ator.items.find(i => i.type === "caminho")._dadosSystem.cultivo.acumulada = 1;
  ator.preparar();
  assert.deepEqual((await ator.manterTransformacoes(1)).caidas, [forma.id]);

  // Recusou: sai da forma sem gastar a acumulada.
  const outro = montar();
  await outro.ator.alternarTransformacao(outro.forma);
  await outro.ator.manterTransformacoes(2);
  assert.equal(await outro.ator.resolverManutencao(outro.forma.id, false), true);
  assert.equal(outro.ator.emTransformacao(outro.forma.id), false);
  assert.deepEqual(estado(outro.ator), [1, 100]);
  assert.equal(await outro.ator.resolverManutencao(outro.forma.id, true), false, "fora da forma não há o que resolver");

  // Sem energia acumulada nenhuma não há pergunta: a forma cai.
  const seco = montar();
  seco.ator.items.find(i => i.type === "caminho")._dadosSystem.cultivo.acumulada = 0;
  seco.ator.preparar();
  await seco.ator.alternarTransformacao(seco.forma);
  assert.deepEqual((await seco.ator.manterTransformacoes(2)).caidas, [seco.forma.id]);
});

/* ------------------------- Depois da fundação ------------------------------ */

const perfeitos = n => Array.from({ length: n }, () => ({ rachaduras: 0 }));
// Cada estágio fechado, para chegar ao seguinte.
const NUCLEO_FECHADO = { nucleo: { cor: "carmesim", estagio: "grandeCirculo" } };
const ALMA_FECHADA = { ...NUCLEO_FECHADO, alma: { estagio: "grandeCirculo", almas: [{ tipo: "" }] } };
const separadas = (...categorias) => ({ ...ALMA_FECHADA, separacoes: categorias.map(categoria => ({ categoria })) });

test("pilares: só da condensação 9 em diante, e o décimo só com os nove perfeitos", () => {
  const de = cultivo => cultivador(cultivo).system.cultivo;
  assert.equal(de({ nivel: 8 }).podeErguerPilar, false);
  assert.equal(de({ nivel: 9 }).podeErguerPilar, true);
  // Nove comuns: a fundação fechou, e o que abre é o núcleo.
  const comuns = de({ nivel: 9, pilares: [...perfeitos(8), { rachaduras: 2 }] });
  assert.deepEqual([comuns.podeErguerPilar, comuns.reino.aberto.nucleo], [false, true]);
  assert.equal(de({ nivel: 9, pilares: perfeitos(8) }).reino.aberto.nucleo, false);
  // Nove perfeitos na condensação 10: o décimo vem antes do núcleo.
  const quaseDez = de({ nivel: 10, pilares: perfeitos(9) });
  assert.deepEqual([quaseDez.podeErguerPilar, quaseDez.reino.aberto.nucleo], [true, false]);
  const dez = de({ nivel: 10, pilares: perfeitos(10) });
  assert.deepEqual([dez.podeErguerPilar, dez.reino.aberto.nucleo, dez.reino.fundacaoPerfeita], [false, true, true]);
});

test("cada estágio só abre com o anterior fechado", () => {
  const de = cultivo => cultivador({ nivel: 9, pilares: perfeitos(9), ...cultivo }).system.cultivo;
  assert.equal(de({}).estagio, "fundacao");
  // Sem a fundação fechada, o núcleo escrito não vale.
  assert.equal(cultivador({ nivel: 9, pilares: perfeitos(5), ...NUCLEO_FECHADO }).system.cultivo.estagio, "fundacao");
  const nucleo = de({ nucleo: { cor: "carmesim", estagio: "avancado" }, alma: { estagio: "inicial", almas: [{ tipo: "" }] } });
  assert.deepEqual([nucleo.estagio, nucleo.reino.nucleo.cor, nucleo.reino.nucleo.estagio], ["nucleo", "carmesim", "avancado"]);
  // O núcleo ainda não está no Grande Círculo: a alma escrita não conta.
  assert.deepEqual([nucleo.reino.aberto.alma, nucleo.reino.alma.valendo], [false, 0]);
  // Com o núcleo formado, os pilares já derreteram.
  assert.equal(nucleo.podeErguerPilar, false);

  const alma = de({ ...NUCLEO_FECHADO, alma: { estagio: "avancado", almas: [{ tipo: "" }] }, separacoes: [{ categoria: "mortal" }] });
  assert.deepEqual([alma.estagio, alma.reino.aberto.separacao, alma.reino.feitas], ["alma", false, 0]);
  // Grande Círculo sem alma nenhuma também não abre a Separação.
  assert.equal(de({ ...NUCLEO_FECHADO, alma: { estagio: "grandeCirculo", almas: [] } }).reino.aberto.separacao, false);

  const sep = (...categorias) => de(separadas(...categorias));
  assert.deepEqual([sep().estagio, sep().reino.aberto.separacao], ["alma", true]);
  assert.deepEqual([sep("mortal").estagio, sep("mortal").reino.feitas], ["separacao", 1]);
  assert.deepEqual([sep("mortal", "celestial").estagio, sep("mortal", "celestial").reino.feitas], ["separacao", 2]);
  // A terceira que falha deixa a ficha na Separação; a que dá certo já sobe.
  const falha = sep("mortal", "celestial", "falha");
  assert.deepEqual([falha.estagio, falha.reino.feitas, falha.reino.falhou, falha.reino.aberto.dao], ["separacao", 3, true, false]);
  assert.equal(sep("mortal", "celestial", "nebuloso").estagio, "dao");
  // Falha só existe na terceira, e separação sem categoria ainda não foi feita.
  assert.equal(sep("falha").reino.feitas, 0);
  assert.equal(sep("mortal", "", "nebuloso").reino.feitas, 1);
});

test("Busca do Dao: Corpo e Espírito sobem separados até o Imortal", () => {
  const de = dao => cultivador({ nivel: 9, pilares: perfeitos(9), dao,
    ...separadas("mortal", "mortal", "mortal") }).system.cultivo;
  const inicio = de({});
  assert.deepEqual([inicio.estagio, inicio.reino.dao.corpo, inicio.reino.dao.espirito, inicio.reino.dao.meioPasso],
    ["dao", "inicial", "inicial", false]);
  assert.equal(de({ corpo: "pico", espirito: "avancado" }).reino.dao.meioPasso, true);
  assert.equal(de({ corpo: "inicial", espirito: "pico" }).reino.dao.meioPasso, true);
  const imortal = de({ corpo: "pico", espirito: "pico" });
  assert.deepEqual([imortal.estagio, imortal.reino.dao.meioPasso], ["imortal", false]);
});

test("fundação perfeita: núcleo dourado sem escolha, quinta alma, Fruto do Dao e Eterno", () => {
  const dados = { nucleo: { cor: "dourada", estagio: "grandeCirculo" },
    alma: { estagio: "grandeCirculo", almas: Array.from({ length: 5 }, () => ({ tipo: "" })) },
    separacoes: [{ categoria: "eterno" }] };
  const comum = cultivador({ nivel: 10, pilares: [...perfeitos(9), { rachaduras: 1 }], ...dados }).system.cultivo.reino;
  assert.equal(comum.fundacaoPerfeita, false);
  assert.equal(comum.nucleo.cor, "");
  assert.ok(!comum.nucleo.cores.includes("dourada"));
  assert.deepEqual(comum.alma.almas.map(a => a.vale), [true, true, true, true, false]);
  assert.equal(comum.feitas, 0);
  assert.ok(!comum.separacoes[0].opcoes.includes("frutoDoDao"));

  // Com os dez perfeitos o núcleo é dourado, mesmo com outra cor escrita.
  const perfeito = cultivador({ nivel: 10, pilares: perfeitos(10), ...dados,
    nucleo: { cor: "verde", estagio: "grandeCirculo" } }).system.cultivo.reino;
  assert.equal(perfeito.fundacaoPerfeita, true);
  assert.deepEqual([perfeito.nucleo.cor, perfeito.nucleo.cores], ["dourada", []]);
  assert.equal(perfeito.alma.valendo, 5);
  assert.equal(perfeito.feitas, 1);
});

test("almas nascentes: cada uma multiplica uma afinidade por 1,25, da maior para a menor", () => {
  const de = (afinidade, tipos) => afinidadesComAlmas(afinidade, tipos.map(tipo => ({ tipo })));
  // Fortificação: principal 100, Emissão e Transmutação 80, Conjuração e Manipulação 60.
  const uma = de("fortificacao", [""]);
  assert.equal(uma.afinidades.fortificacao, 125);
  assert.deepEqual([uma.almas[0].automatica, uma.almas[0].tipo], [true, "fortificacao"]);
  // A segunda escolhe entre as duas de 80%; sem escolha escrita vale a primeira da lista.
  const semEscolha = de("fortificacao", ["", ""]);
  assert.deepEqual([semEscolha.almas[1].tipo, semEscolha.almas[1].opcoes], ["emissao", ["emissao", "transmutacao"]]);
  assert.deepEqual([semEscolha.afinidades.emissao, semEscolha.afinidades.transmutacao], [100, 80]);
  // A terceira é automática: a outra de 80%. A quarta escolhe uma das de 60%.
  const quatro = de("fortificacao", ["", "transmutacao", "", "manipulacao"]);
  assert.deepEqual(quatro.almas.map(a => [a.tipo, a.automatica]),
    [["fortificacao", true], ["transmutacao", false], ["emissao", true], ["manipulacao", false]]);
  assert.deepEqual(quatro.afinidades, { emissao: 100, fortificacao: 125, transmutacao: 100, conjuracao: 60,
    especializacao: 0, manipulacao: 75 });
  // O especialista não fortalece a própria: começa nas duas de 80%.
  const especialista = de("especializacao", ["conjuracao", ""]);
  assert.deepEqual([especialista.afinidades.especializacao, especialista.afinidades.conjuracao,
    especialista.afinidades.manipulacao], [100, 100, 100]);
});

test("as almas nascentes entram nas afinidades do personagem", () => {
  const c = cultivador({ nivel: 9, pilares: perfeitos(9), afinidade: "fortificacao", ...NUCLEO_FECHADO,
    alma: { estagio: "inicial", almas: [{ tipo: "" }, { tipo: "emissao" }] } }).system.cultivo;
  assert.deepEqual([c.afinidades.fortificacao, c.afinidades.emissao, c.afinidades.transmutacao], [125, 100, 80]);
});

test("ficha do Caminho: só o estágio atual e a porta do seguinte", async () => {
  const montar = cultivo => cultivador({ nivel: 9, pilares: perfeitos(9), afinidade: "fortificacao", ...cultivo }, { itens: [
    { type: "consumivel", name: "Pílula", system: { pilula: { ativa: true, potencia: 100, nivel: "condensacao" } } }] });
  const doCaminho = async ator => (await new PyroItemSheet({ document: ator.items.find(i => i.type === "caminho") })
    ._prepareContext({})).cultivoDoCaminho;
  const barraDe = async ator => (await new PyroActorSheet({ document: ator })._prepareContext({})).cultivo.rotulo;
  const mostra = async cultivo => Object.entries((await doCaminho(montar(cultivo))).reino.mostra)
    .filter(([, sim]) => sim).map(([chave]) => chave);

  // Condensação: o nível só trava com o primeiro pilar, e o botão de pilar só vem no 9.
  const novato = await doCaminho(montar({ nivel: 8, pilares: [] }));
  assert.deepEqual([novato.podeTerPilar, novato.nivelTravado], [false, false]);
  const tres = await doCaminho(montar({ pilares: [{ rachaduras: 0 }, { rachaduras: 1 }, { rachaduras: 0, atributo: "for" }] }));
  assert.deepEqual([tres.podeTerPilar, tres.nivelTravado], [true, true]);
  // Só o último pilar se remove, e a lista do atributo some depois da escolha.
  assert.deepEqual(tres.pilares.map(p => p.ultimo), [false, false, true]);
  assert.deepEqual([tres.pilares[2].pedeAtributo, tres.pilares[2].atributoNome], [false, "FOR"]);
  assert.equal((await doCaminho(montar({ pilares: perfeitos(3) }))).pilares[2].pedeAtributo, true);

  // Fundação fechada: os pilares e a porta do núcleo. Formado o núcleo, os pilares somem.
  assert.deepEqual(await mostra({}), ["pilares", "nucleo"]);
  assert.deepEqual(await mostra({ pilares: perfeitos(5) }), ["pilares"]);
  const formado = (await doCaminho(montar({ nucleo: { estagio: "inicial" } }))).reino;
  assert.deepEqual([formado.mostra.pilares, formado.nucleoFormado, formado.rotulo],
    [false, true, "Formação do Núcleo · Inicial"]);
  assert.ok(!("" in formado.subestagiosDoNucleo), "o subestágio não tem a opção vazia");
  // Núcleo no Grande Círculo: a porta da alma, só com o Inicial até a primeira alma.
  assert.deepEqual(await mostra(NUCLEO_FECHADO), ["nucleo", "alma"]);
  assert.deepEqual(Object.keys((await doCaminho(montar(NUCLEO_FECHADO))).reino.subestagiosDaAlma), ["inicial"]);

  const ator = montar({ ...NUCLEO_FECHADO, alma: { estagio: "intermediario", almas: [{ tipo: "" }, { tipo: "" }] } });
  assert.equal(await barraDe(ator), "Alma Nascente · Intermediário (2 almas)");
  const reino = (await doCaminho(ator)).reino;
  assert.equal(reino.rotulo, "Alma Nascente · Intermediário");
  assert.deepEqual(Object.entries(reino.mostra).filter(([, sim]) => sim).map(([c]) => c), ["alma"]);
  assert.ok(!("dourada" in reino.cores), "sem a fundação perfeita não há núcleo dourado");
  // A primeira é automática; a segunda, a última, escolhe entre as de 80%, sem opção vazia.
  assert.deepEqual(reino.almas.map(a => [a.escolhe, a.ultima, a.fortalece]),
    [[false, false, "Fortificação 125%"], [true, true, "Emissão 100%"]]);
  assert.deepEqual(Object.keys(reino.almas[1].opcoes), ["emissao", "transmutacao"]);
  // Com a terceira alma a faixa se resolveu: a lista da segunda some.
  const tresAlmas = (await doCaminho(montar({ ...NUCLEO_FECHADO,
    alma: { almas: [{ tipo: "" }, { tipo: "transmutacao" }, { tipo: "" }] } }))).reino;
  assert.deepEqual(tresAlmas.almas.map(a => [a.escolhe, a.fortalece]),
    [[false, "Fortificação 125%"], [false, "Transmutação 100%"], [false, "Emissão 100%"]]);

  // Separações: a seguinte só depois de a anterior ter categoria, e as almas somem na primeira.
  assert.deepEqual(await mostra(separadas()), ["alma", "separacao"]);
  assert.deepEqual(await mostra(separadas("mortal")), ["separacao"]);
  assert.equal((await doCaminho(montar(separadas("mortal")))).reino.podeSeparar, true);
  assert.equal((await doCaminho(montar(separadas("mortal", "")))).reino.podeSeparar, false);

  // Busca do Dao: o maior entre Corpo e Espírito, e o Meio Passo com um deles no pico.
  const dao = async valores => {
    const a = montar({ ...separadas("mortal", "mortal", "mortal"), dao: valores });
    return [(await doCaminho(a)).reino.rotulo, await barraDe(a)];
  };
  assert.deepEqual(await dao({}), ["Busca do Dao · Inicial", "Busca do Dao · Inicial"]);
  assert.deepEqual((await dao({ corpo: "intermediario", espirito: "avancado" }))[0], "Busca do Dao · Avançado");
  assert.deepEqual((await dao({ corpo: "pico" }))[1], "Busca do Dao · Meio passo para a imortalidade");
  assert.deepEqual(await mostra({ ...separadas("mortal", "mortal", "mortal") }), ["dao"]);
  const noDao = (await doCaminho(montar(separadas("mortal", "mortal", "mortal")))).reino;
  assert.deepEqual([Object.keys(noDao.subestagiosDoDao)[0], noDao.dao.corpo, noDao.ultimaSeparacao], ["inicial", "inicial", 2]);

  // Fundação perfeita: a cor não se escolhe.
  const dourado = (await doCaminho(montar({ nivel: 10, pilares: perfeitos(10), nucleo: { estagio: "inicial" } }))).reino;
  assert.deepEqual([dourado.cores, dourado.cor], [null, "Dourada"]);

  const pilula = await new PyroItemSheet({ document: ator.items.find(i => i.name === "Pílula") })._prepareContext({});
  assert.deepEqual(Object.keys(pilula.niveisDaPilula), ["", "condensacao", "fundacao", "nucleo", "alma", "separacao", "dao"]);
});
