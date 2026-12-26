/**
 * Regras acertadas com o SRD 0.05: tamanho em mira e furtividade, tamanho da
 * arma nas ações, Aprendizado Rápido, 75% de dano com vários elementos e o
 * limite da perícia Cultivo na Condensação 12.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { PYRO } from "./ambiente.mjs";
import { criarAtor, darItem, reiniciarIds } from "./fabrica.mjs";
import { ajusteDeFurtividade, empilharCondicao } from "../module/condicoes.mjs";
import { acoesDaArma, ataquesDoAtor, familiaDoAtaque } from "../module/tecnica.mjs";
import { contaDoAprendizado, aprendeRapido } from "../module/aprendizado.mjs";
import { calcular, montarFrase, resumoDaFrase, scalingsPadrao, SEM_DANO } from "../module/magia.mjs";

const atrib = (v = {}) => Object.fromEntries(
  ["for", "vig", "des", "agi", "int", "sab", "pre"].map(k => [k, { valor: v[k] ?? 10 }]));
const criatura = (system = {}, items = []) => {
  reiniciarIds();
  return criarAtor({ system: { det: 1, atributos: atrib(), ...system }, items });
};

test("tamanho: vantagens de quem se esconde e desvantagens de quem mira", () => {
  const v = PYRO.vantagensDoTamanho;
  assert.deepEqual([v("minusculo"), v("pequenino"), v("pequeno"), v("medio")], [8, 4, 2, 0]);
  // De Grande para cima vale o lado em espaços menos 1.
  assert.deepEqual([v("grande", 2), v("grande", 3), v("gigante", 4), v("gigante", 7)], [-1, -2, -3, -6]);
  assert.deepEqual([v("massivo", 8), v("massivo", 15), v("colossal", 16), v("colossal", 20)], [-7, -14, -15, -19]);
  // Sem o lado exato vale o mínimo da faixa.
  assert.deepEqual([v("grande"), v("gigante"), v("inexistente")], [-1, -3, 0]);
});

test("furtividade: o tamanho e a invisibilidade de quem se esconde", async () => {
  assert.deepEqual(ajusteDeFurtividade(criatura()), { vantagem: 0, desvantagem: 0 });
  assert.deepEqual(ajusteDeFurtividade(criatura({ tamanho: "pequenino" })), { vantagem: 4, desvantagem: 0 });
  assert.deepEqual(ajusteDeFurtividade(criatura({ tamanho: "grande", tamanhoExato: 3 })), { vantagem: 0, desvantagem: 2 });
  const invisivel = criatura({ tamanho: "grande", tamanhoExato: 2 });
  await empilharCondicao(invisivel, "invisivel", 1);
  assert.deepEqual(ajusteDeFurtividade(invisivel), { vantagem: 1, desvantagem: 1 });
});

test("arma de outro tamanho: 1 ação a mais ou a menos por degrau, nunca menos que 1", () => {
  const p = PYRO.acoesPorTamanho;
  assert.deepEqual([p("grande", "medio"), p("grande", "pequeno"), p("pequenino", "medio"), p("medio", "pequeno")], [1, 1, -1, 0]);
  assert.deepEqual([p("grande", "grande"), p("gigante", "medio"), p("medio", "grande"), p("colossal", "minusculo")], [0, 2, -1, 6]);

  const medio = criatura();
  const arma = (ator, nome, system) => darItem(ator, "arma", { name: nome, system });
  assert.equal(acoesDaArma(medio, arma(medio, "Espada", { acoes: 2 })), 2);
  assert.equal(acoesDaArma(medio, arma(medio, "Clava de ogro", { acoes: 3, tamanho: "grande" })), 4);
  assert.equal(acoesDaArma(medio, arma(medio, "Montante de gigante", { acoes: 3, tamanho: "gigante" })), 5);
  assert.equal(acoesDaArma(medio, arma(medio, "Faca de fada", { acoes: 1, tamanho: "pequenino" })), 1, "o piso é 1 ação");
  assert.equal(acoesDaArma(medio, arma(medio, "Punho", { acoes: 2, desarmado: true, tamanho: "pequenino" })), 2, "o desarmado é o corpo");

  const ogro = criatura({ tamanho: "grande", tamanhoExato: 2 });
  assert.equal(acoesDaArma(ogro, arma(ogro, "Clava de ogro", { acoes: 3, tamanho: "grande" })), 3);
  assert.equal(acoesDaArma(ogro, arma(ogro, "Espada humana", { acoes: 2 })), 1);

  // O ataque oferecido já sai com as ações ajustadas, e a família continua a da arma.
  const ataque = ataquesDoAtor(medio).find(a => a.nome === "Clava de ogro");
  assert.deepEqual([ataque.acoes, ataque.acoesBase, familiaDoAtaque(ataque)], [4, 3, "pesada"]);
  const adaga = { acoes: 3, acoesBase: 1 };
  assert.equal(familiaDoAtaque(adaga), "leve");
});

test("Aprendizado Rápido: o aluno acelera sem dobrar as penalidades", () => {
  const professor = criatura({ det: 2 });
  const comum = criatura({ det: 1 });
  const humano = criatura({ det: 1 }, [{ type: "habilidade", name: "Aprendizado Rápido", system: { ehBase: true } }]);
  assert.deepEqual([aprendeRapido(comum), aprendeRapido(humano)], [false, true]);
  const dados = { area: "magia", dificuldade: "dificil" };
  // Penalidade 6 + 4: ND 20, 10 - 3 + 5 = 12 ações.
  assert.deepEqual(contaDoAprendizado(dados, comum, professor), { acoes: 12, nd: 20 });
  assert.deepEqual(contaDoAprendizado(dados, humano, professor), { acoes: 12, nd: 20 });
  // Acelerando: o comum dobra a penalidade (ND 30, 17 ações, metade 8); o humano só corta as ações.
  const acelerado = { ...dados, acelerar: true };
  assert.deepEqual(contaDoAprendizado(acelerado, comum, professor), { acoes: 8, nd: 30 });
  assert.deepEqual(contaDoAprendizado(acelerado, humano, professor), { acoes: 6, nd: 20 });
  // A habilidade é do aluno: no professor ela não muda nada.
  assert.deepEqual(contaDoAprendizado(acelerado, comum, humano), contaDoAprendizado(acelerado, comum, comum));
});

test("magia com mais de uma fonte de dano rola 75% de cada uma", () => {
  // A runa de Morte nasce com o Subjulgar marcado, como ao ser criada na ficha.
  const runa = (nome, subtipo) => ({ type: "runa", name: nome,
    system: { tipoRuna: "elemento", subtipo, palavra: nome, scalings: scalingsPadrao("elemento", subtipo),
      subjulgar: !!PYRO.elementos[subtipo]?.subjulgar } });
  const ator = criatura({ det: 3, atributos: atrib({ sab: 14 }) }, [
    { type: "caminho", name: "Caminho", system: { nomeCaminho: "Maga", usaMagia: true,
      afinidades: [{ tipo: "fogo", outro: "" }, { tipo: "vento", outro: "" }] } },
    runa("Brasa", "fogo"), runa("Fagulha", "fogo"), runa("Sopro", "vento"),
    runa("Seiva", "vida"), runa("Lâmina", "morte"),
    { type: "runa", name: "Clarão", system: { tipoRuna: "elemento", subtipo: "fogo", palavra: "Clarão",
      tipoDano: SEM_DANO, scalings: scalingsPadrao("elemento", "fogo") } }]);
  const id = nome => ator.items.find(i => i.name === nome).id;
  const fatores = runas => {
    const frase = montarFrase(ator, { runas: runas.map(([nome, intencao]) => ({ id: id(nome), intencao })),
      formas: [{ chave: "projetil", intencao: 1 }] });
    return resumoDaFrase(calcular(ator, frase)).danos.map(d => [d.tipo, d.fator]);
  };
  // Um elemento só: dano inteiro, e a Intenção 2 do fogo dobra.
  assert.deepEqual(fatores([["Brasa", 1]]), [["calor", 1]]);
  assert.deepEqual(fatores([["Brasa", 2]]), [["calor", 2]]);
  // Fogo + Vento: 75% de cada um, sobre o que a Intenção já rendia.
  assert.deepEqual(fatores([["Brasa", 1], ["Sopro", 1]]), [["calor", 0.75], ["impacto", 0.75]]);
  assert.deepEqual(fatores([["Brasa", 2], ["Sopro", 1]]), [["calor", 1.5], ["impacto", 0.75]]);
  // Duas runas de dano do mesmo elemento são duas fontes: 75% também.
  assert.deepEqual(fatores([["Brasa", 1], ["Fagulha", 1]]), [["calor", 0.75]]);
  // A cura conta como dano: Fogo + Vida rende 75% de cada.
  assert.deepEqual(fatores([["Brasa", 1], ["Seiva", 1]]), [["calor", 0.75], ["cura", 0.75]]);
  // Morte não causa dano direto: o Fogo fica inteiro, e o Subjulgar também.
  const comMorte = resumoDaFrase(calcular(ator, montarFrase(ator, {
    runas: [{ id: id("Brasa"), intencao: 1 }, { id: id("Lâmina"), intencao: 1 }], formas: [{ chave: "projetil", intencao: 1 }] })));
  assert.deepEqual(comMorte.danos.map(d => [d.tipo, d.fator]), [["calor", 1]]);
  assert.deepEqual(comMorte.subjulgares.map(s => s.fator), [1]);
  // Runa marcada como "não causa dano" não é fonte.
  assert.deepEqual(fatores([["Brasa", 1], ["Clarão", 1]]), [["calor", 1]]);
});

test("Condensação 12 abre a perícia Cultivo até o nível 20", () => {
  const cultivador = nivel => criatura({}, [
    { type: "caminho", name: "Caminho do Cultivo", system: { nomeCaminho: "Cultivo", usaFeiticaria: true, cultivo: { nivel } } },
    { type: "pericia", name: "Cultivo", system: { atributos: ["sab"], progresso: { nivel: 3 } } },
    { type: "pericia", name: "Furtividade", system: { atributos: ["des"] } }]);
  const maximo = (ator, nome) => ator.items.find(i => i.name === nome).system.progresso.nivelMax;
  assert.equal(maximo(cultivador(11), "Cultivo"), 15);
  assert.equal(maximo(cultivador(12), "Cultivo"), 20);
  assert.equal(maximo(cultivador(13), "Cultivo"), 20);
  assert.equal(maximo(cultivador(13), "Furtividade"), 15, "só a perícia Cultivo");
  // Quem não cultiva não ganha nada pelo nome da perícia.
  const leigo = criatura({}, [{ type: "pericia", name: "Cultivo", system: { atributos: ["sab"] } }]);
  assert.equal(maximo(leigo, "Cultivo"), 15);
});
