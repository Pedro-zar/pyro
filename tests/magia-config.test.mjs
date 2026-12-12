/**
 * Conjuntos e combinações de elementos, formas e modificadores configuráveis.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { PYRO } from "./ambiente.mjs";
import { criarAtor, reiniciarIds } from "./fabrica.mjs";
import { calcular, montarFrase, formasDisponiveis, tipoDanoDaRuna } from "../module/magia.mjs";
import { ConfigElementosApp } from "../module/apps/config-magia.mjs";
import { ConfigFormasApp } from "../module/apps/config-formas.mjs";

/** Um mago com a habilidade base no nível 5, que é o que abre a segunda afinidade. */
function mago(afinidades, itens = []) {
  const ator = criarAtor({
    system: { det: 3 },
    items: [
      { type: "caminho", name: "Mago", system: { usaMagia: true, afinidades: afinidades.map(tipo => ({ tipo, outro: "" })) } },
      { type: "habilidade", name: "Base", system: { ehBase: true, nivel: 5 } },
      ...itens
    ]
  });
  const base = ator.items.find(i => i.name === "Base");
  base._dadosSystem.caminho = ator.items.find(i => i.type === "caminho").id;
  ator.preparar();
  return ator;
}

test("combinações que os conjuntos geram", () => {
  const chaves = PYRO.combinacoesDosConjuntos(PYRO.elementosBase(PYRO.elementosPadrao), PYRO.conjuntosPadrao);
  const pares = chaves.filter(c => c.split("+").length === 2);
  const trios = chaves.filter(c => c.split("+").length === 3);
  // Básico tem 5 afinidades (Água e Gelo contam como uma): 10 pares e 10
  // trios. Yin dá Mente + Morte, e o Yin Yang os outros dois pares e o trio.
  assert.equal(pares.length, 10 + 3);
  assert.equal(trios.length, 10 + 1);
  assert.ok(chaves.includes("fogo+vento"));
  assert.ok(chaves.includes("agua+vento"));
  assert.ok(chaves.includes("mente+morte+vida"));
  assert.ok(!chaves.some(c => c.includes("gelo")), "quem tem Água tem Gelo: ele não combina à parte");
  assert.ok(!chaves.some(c => c.includes("espaco")), "Espaço não é de nenhum conjunto");
  assert.ok(!chaves.includes("fogo+vida"), "conjuntos diferentes não se combinam");
  assert.equal(new Set(chaves).size, chaves.length, "sem repetir a que dois conjuntos geram");
  assert.equal(chaves.indexOf("agua+fogo") < chaves.indexOf("agua+fogo+vento"), true);
});

test("só combinação com nome vira elemento, e as restritas não viram afinidade", () => {
  assert.equal(game.i18n.localize(PYRO.elementos.fogo_vento.label), "Calor");
  assert.deepEqual(PYRO.elementos.fogo_vento.componentes, ["fogo", "vento"]);
  assert.equal(game.i18n.localize(PYRO.elementos.agua_fogo_raio_terra_vento.label), "Tempo");
  assert.equal(game.i18n.localize(PYRO.elementos.mente_morte_vida.label), "Sagrado");
  // Água + Vento existe na tabela, mas sem nome: não é elemento.
  assert.equal(PYRO.elementos.agua_vento, undefined);
  assert.equal(PYRO.elementos.morte_vida, undefined);
  PYRO.construirAfinidades();
  assert.deepEqual(PYRO.afinidades.fogo_vento, { label: "Calor", elementos: ["fogo_vento"], componentes: ["fogo", "vento"] });
  // Tempo e Sagrado são de magos específicos: não entram na escolha.
  assert.equal(PYRO.afinidades.agua_fogo_raio_terra_vento, undefined);
  assert.equal(PYRO.afinidades.mente_morte_vida, undefined);
});

test("cada vaga é um elemento novo ou uma combinação dos que o mago já tem", () => {
  const valem = (tipos, vagas) => PYRO.afinidadesValidas(tipos.map(tipo => ({ tipo, outro: "" })), vagas);
  // A combinação só vale depois dos elementos dela.
  assert.deepEqual(valem(["fogo", "arVento", "fogo_vento"], 3), [true, true, true]);
  assert.deepEqual(valem(["fogo", "fogo_vento", "arVento"], 3), [true, false, true]);
  // Fogo e Morte não combinam em nada: a terceira vaga é outro elemento.
  assert.deepEqual(valem(["fogo", "morte", "fogo_vento"], 3), [true, true, false]);
  assert.deepEqual(valem(["fogo", "morte", "raio", "fogo_raio"], 4), [true, true, true, true]);
  // Trio: precisa dos três.
  assert.deepEqual(valem(["aguaGelo", "fogo", "arVento", "agua_fogo_vento"], 4), [true, true, true, true]);
  assert.deepEqual(valem(["aguaGelo", "fogo", "agua_fogo_vento"], 4), [true, true, false]);
  // Passou das vagas do nível.
  assert.deepEqual(valem(["fogo", "arVento", "fogo_vento"], 2), [true, true, false]);
  // Espaço não é elemento inicial, mas vale do nível 5 em diante.
  assert.deepEqual(valem(["espaco", "fogo"], 2), [false, true]);
  assert.deepEqual(valem(["fogo", "espaco"], 2), [true, true]);
  // Texto livre da mesa vale sempre; restrita e desconhecida, nunca.
  assert.deepEqual(valem(["outro", "mente_morte_vida", "nada"], 9), [true, false, false]);
});

test("vagas pelo nível da conjuração, e o que a ficha libera", () => {
  reiniciarIds();
  const noNivel = (nivel, afinidades) => {
    const ator = mago(afinidades);
    ator.items.find(i => i.name === "Base")._dadosSystem.nivel = nivel;
    ator.preparar();
    return [...ator.system.afinidadesElementos].sort();
  };
  const lista = ["fogo", "arVento", "fogo_vento", "raio"];
  assert.deepEqual(noNivel(0, lista), ["fogo"]);
  assert.deepEqual(noNivel(5, lista), ["fogo", "vento"]);
  // Ter Fogo e Vento não dá Calor de graça: ele é a afinidade do nível 10.
  assert.deepEqual(noNivel(10, lista), ["fogo", "fogo_vento", "vento"]);
  assert.deepEqual(noNivel(15, lista), ["fogo", "fogo_vento", "raio", "vento"]);
  assert.deepEqual(noNivel(20, [...lista, "pedraTerra"]), ["fogo", "fogo_vento", "raio", "vento"]);
  assert.deepEqual(noNivel(5, ["espaco", "fogo"]), ["fogo"]);
  assert.deepEqual(noNivel(5, ["aguaGelo"]), ["agua", "gelo"]);
});

test("magia de Fogo + Vento continua sendo duas runas", () => {
  reiniciarIds();
  const ator = mago(["fogo", "arVento"], [
    { type: "runa", name: "Brasa", system: { tipoRuna: "elemento", subtipo: "fogo", palavra: "Brasa" } },
    { type: "runa", name: "Sopro", system: { tipoRuna: "elemento", subtipo: "vento", palavra: "Sopro" } }
  ]);
  const id = nome => ator.items.find(i => i.name === nome).id;
  const calc = calcular(ator, montarFrase(ator, {
    runas: [{ id: id("Brasa"), intencao: 1 }, { id: id("Sopro"), intencao: 1 }],
    formas: [{ chave: "linha", intencao: 1 }]
  }));
  assert.deepEqual(calc.porRuna.filter(pr => !pr.ehForma).map(tipoDanoDaRuna), ["calor", "impacto"]);
});

test("modificador criado pela mesa vale pela regra, e não pela chave", () => {
  reiniciarIds();
  const antes = PYRO.modificadoresMagia;
  PYRO.modificadoresMagia = { ...antes, furia: { label: "Fúria", regra: "potente" }, gume: { label: "Gume", regra: "trocaTipo", tipo: "cortante" } };
  try {
    const ator = mago(["aguaGelo"], [
      { type: "runa", name: "Onda", system: { tipoRuna: "elemento", subtipo: "agua", palavra: "Onda" } }]);
    const runa = ator.items.find(i => i.name === "Onda");
    const frase = mods => montarFrase(ator, { runas: [{ id: runa.id, intencao: 1 }],
      formas: [{ chave: "projetil", intencao: 1 }], modificadores: mods });
    const doSistema = calcular(ator, frase([{ chave: "potente", usos: 2, forma: "projetil" }]));
    const daMesa = calcular(ator, frase([{ chave: "furia", usos: 2, forma: "projetil" }]));
    const dados = c => c.porRuna.filter(pr => !pr.ehForma).map(pr => pr.dadosExtra);
    assert.deepEqual(dados(daMesa), dados(doSistema));
    assert.deepEqual(dados(daMesa), [2]);
    const cortante = calcular(ator, frase([{ chave: "gume", usos: 1, forma: "projetil" }]));
    assert.deepEqual(cortante.porRuna.filter(pr => !pr.ehForma).map(tipoDanoDaRuna), ["cortante"]);
  } finally { PYRO.modificadoresMagia = antes; }
});

test("gesto com o nome de uma forma do sistema personaliza essa forma", () => {
  reiniciarIds();
  const ator = mago(["fogo"], [
    { type: "runa", name: "Apertar", system: { tipoRuna: "forma", forma: "", circulo: 5,
      scalings: [{ nome: "Tamanho (metros)", base: 3, porIntencao: 1, faces: 0 }] } },
    { type: "runa", name: "Garra", system: { tipoRuna: "forma", forma: "", circulo: 3 } }
  ]);
  const formas = formasDisponiveis(ator);
  assert.equal(Object.values(formas).filter(f => f.label === "Apertar").length, 1);
  // O círculo é o da tabela; os números são os do gesto.
  assert.equal(formas.apertar.circulo, PYRO.formasMagia.apertar.circulo);
  assert.equal(formas.apertar.scalings[0].base, 3);
  assert.ok(formas.apertar.item);
  // Nome que não é de forma nenhuma continua sendo forma nova.
  const garra = Object.values(formas).find(f => f.label === "Garra");
  assert.equal(garra.circulo, 3);
  assert.ok(garra.chave.startsWith("item-"));
});

test("as telas de configuração montam o contexto", async () => {
  const elementos = await new ConfigElementosApp()._prepareContext({});
  assert.equal(elementos.conjuntos.length, 4);
  assert.equal(elementos.elementos.length, 10, "só os elementos escritos à mão");
  // 13 pares + 11 trios gerados, mais o Tempo criado à mão.
  assert.equal(elementos.combinacoes.length, 25);
  assert.deepEqual(elementos.combinacoes.filter(c => c.restrita).map(c => c.label).sort(), ["Sagrado", "Tempo"]);
  assert.equal(elementos.elementos.find(e => e.chave === "espaco").naoInicial, true);
  const linha = chave => elementos.combinacoes.find(c => c.chave === chave);
  assert.deepEqual([linha("fogo+vento").label, linha("fogo+vento").componentes, linha("fogo+vento").automatica],
    ["Calor", "Fogo + Ar/Vento", true]);
  assert.equal(linha("agua+vento").label, "");
  assert.equal(linha("agua+fogo+raio+terra+vento").automatica, false);
  assert.deepEqual(elementos.elementos.find(e => e.chave === "vida").conjuntos.filter(c => c.marcado).map(c => c.chave),
    ["yang", "yinYang"]);

  const formas = await new ConfigFormasApp()._prepareContext({});
  assert.equal(formas.formas.length, 12);
  assert.ok(formas.formas.every(f => f.doSistema));
  assert.deepEqual(formas.modificadores.filter(m => m.trocaTipo).map(m => [m.label, m.tipo]),
    [["Lâmina", "cortante"], ["Lança", "perfurante"], ["Martelo", "impacto"]]);
  assert.equal(formas.modificadores.find(m => m.chave === "potente").regra, "potente");
});
