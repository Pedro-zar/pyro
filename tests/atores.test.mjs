/**
 * Caracterização do derivado dos atores e itens: o system inteiro depois do
 * prepareDerivedData, para personagens de perfis diferentes. É a rede da
 * quebra do prepareDerivedData em etapas — a ordem das contas não pode mudar
 * nenhum número.
 */
import test from "node:test";
import "./ambiente.mjs";
import { registro, nomeDoTeste } from "./registro.mjs";
import { criarAtor } from "./fabrica.mjs";
import { PERFIS } from "./perfis.mjs";

const confere = registro(nomeDoTeste(import.meta.url));

/** O que vale comparar: o system derivado sem referências cíclicas. */
function retrato(ator) {
  const { parent, schema, toObject, ...resto } = ator.system;
  return {
    system: resto,
    itens: ator.items.map(i => {
      const { parent: p, schema: s, toObject: t, ...sys } = i.system;
      return { nome: i.name, tipo: i.type, system: sys };
    })
  };
}

for (const [nome, dados] of Object.entries(PERFIS)) {
  test(`derivado: ${nome}`, () => {
    const ator = criarAtor({ name: nome, ...dados });
    confere(nome, retrato(ator));
  });
}

test("getRollData do ator e dos itens", () => {
  const ator = criarAtor({ name: "humano", ...PERFIS.humanoGuerreiro });
  confere("rollData.ator", ator.getRollData());
  confere("rollData.itens", Object.fromEntries(ator.items.map(i => [i.name, i.getRollData()])));
});
