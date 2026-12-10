/**
 * Caracterização das correções que o item faz antes de gravar: o que
 * `_preUpdate` acrescenta ou corta em `changed` para cada tipo. É a rede da
 * quebra do `_preUpdate` em uma etapa por tipo de item.
 */
import test from "node:test";
import "./ambiente.mjs";
import { registro, nomeDoTeste } from "./registro.mjs";
import { criarAtor, reiniciarIds } from "./fabrica.mjs";

const confere = registro(nomeDoTeste(import.meta.url));

const FICHA = {
  system: {},
  items: [
    { type: "arma", name: "Espada", system: { acoes: 3, alcanceMenor: 1 } },
    { type: "arma", name: "Arco", system: { acoes: 2, alcanceMenor: 10, alcanceMaximo: 40 } },
    { type: "habilidade", name: "Guarda Alta", system: { categoria: "postura" } },
    { type: "runa", name: "Brasa", system: { tipoRuna: "elemento", subtipo: "fogo", palavra: "Brasa" } },
    { type: "runa", name: "Vazia", system: { tipoRuna: "elemento", subtipo: "fogo", palavra: "", scalings: [] } },
    { type: "tecnica", name: "Golpe", system: { acaoBase: "atacar", acoes: 2 } },
    { type: "tecnica", name: "Defesa", system: { acaoBase: "bloquear", acoes: 1 } },
    { type: "tecnica", name: "Básica", system: { acaoBase: "atacar", basica: "atacar" } },
    { type: "caminho", name: "Caminho do Humano", system: { ehRacial: true, raca: "humano", tamanho: "medio" } },
    { type: "caminho", name: "Caminho do Gigante", system: { ehRacial: true, raca: "demiHumano", racaDetalhe: "Gigante", tamanho: "colossal", tamanhoExato: 24 } },
    { type: "caminho", name: "Caminho do Soldado", system: { nomeCaminho: "Soldado" } }
  ]
};

test("_preUpdate do item", async () => {
  const casos = [
    ["Brasa", { system: { palavra: "Chama" } }],
    ["Brasa", { system: { subtipo: "raio" } }],
    ["Vazia", { system: { subtipo: "raio" } }],
    ["Brasa", { system: { descricao: "x" } }],
    ["Espada", { system: { alcanceMenor: 5 } }],
    ["Arco", { system: { alcanceMenor: 50 } }],
    ["Arco", { system: { alcanceMaximo: 5 } }],
    ["Espada", { name: "Sabre" }],
    ["Golpe", { system: { postura: { id: "$Guarda Alta" } } }],
    ["Golpe", { system: { postura: { id: "naoExiste", nome: "Antiga" } } }],
    ["Golpe", { system: { postura: { id: "" } } }],
    ["Golpe", { system: { acaoBase: "esquivar" } }],
    ["Golpe", { system: { acaoBase: "mover" } }],
    ["Golpe", { system: { acaoBase: "esquivar", acoes: 5 } }],
    ["Defesa", { system: { acoes: 0 } }],
    ["Golpe", { system: { ataque: { id: "$Espada" } } }],
    ["Golpe", { system: { ataque: { id: "" } } }],
    ["Básica", { system: { acoes: 4, ranque: 3, tracos: [], descricao: "ok" } }],
    ["Caminho do Humano", { system: { raca: "elfo" } }],
    ["Caminho do Humano", { system: { raca: "demiHumano", tamanho: "colossal" } }],
    ["Caminho do Gigante", { system: { raca: "humano" } }],
    ["Caminho do Gigante", { system: { tamanhoExato: 99 } }],
    ["Caminho do Soldado", { system: { nomeCaminho: "Mercenário" } }],
    ["Caminho do Soldado", { name: "Meu nome", system: { xp: 3 } }]
  ];
  for (const [nome, mudanca] of casos) {
    reiniciarIds();
    const ator = criarAtor(structuredClone(FICHA));
    const item = ator.items.find(i => i.name === nome);
    // "$Nome" vira o id do item com esse nome nesta ficha.
    const changed = JSON.parse(JSON.stringify(mudanca), (k, v) =>
      typeof v === "string" && v.startsWith("$") ? ator.items.find(i => i.name === v.slice(1))?.id : v);
    let retorno;
    try { retorno = await item._preUpdate(changed, {}, game.user); }
    catch (erro) { retorno = { $erro: erro.message }; }
    confere(`${nome} ${JSON.stringify(mudanca)}`, { retorno: retorno ?? "$undefined", changed });
  }
});
