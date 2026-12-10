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

const confere = registro(nomeDoTeste(import.meta.url));
const atrib = (v = {}) => Object.fromEntries(
  ["for", "vig", "des", "agi", "int", "sab", "pre"].map(k => [k, { valor: v[k] ?? 8 }]));

/** Perfis cobrindo os ramos do derivado: raça, magia, recursos próprios, peso, tamanho. */
export const PERFIS = {
  vazio: {},
  humanoGuerreiro: {
    system: { det: 2, atributos: atrib({ for: 14, vig: 12, agi: 10 }) },
    items: [
      { type: "caminho", name: "Caminho do Humano", system: { ehRacial: true, raca: "humano", tamanho: "medio" } },
      { type: "caminho", name: "Caminho do Soldado", system: { nomeCaminho: "Soldado", xp: 5 } },
      { type: "arma", name: "Espada Longa", system: { peso: 3, danos: [{ formula: "2d8", tipo: "cortante" }] } },
      { type: "equipamento", name: "Cota de Malha", system: { peso: 8, parte: "peitoral", equipado: true,
        defesas: { categorias: { fisico: 2 } } } },
      { type: "consumivel", name: "Poção", system: { quantidade: 3, peso: 1, formula: "2d4" } },
      { type: "habilidade", name: "Golpe Firme", system: { categoria: "ativavel", custoEstamina: 3, custoAcoes: 1 } },
      { type: "pericia", name: "Atletismo", system: { atributos: ["for"], progresso: { nivel: 3 } } }
    ]
  },
  elfaMaga: {
    system: { det: 3, atributos: atrib({ int: 15, sab: 14, pre: 10, vig: 7 }) },
    items: [
      { type: "caminho", name: "Caminho do Elfo", system: { ehRacial: true, raca: "elfo", racaDetalhe: "Corvo",
        usaMagia: true, afinidades: [{ tipo: "raio", outro: "" }] } },
      { type: "runa", name: "Choque", system: { tipoRuna: "elemento", subtipo: "raio", palavra: "Choque" } },
      { type: "runa", name: "Linha", system: { tipoRuna: "forma", palavra: "Linha" } },
      { type: "habilidade", name: "Sentido Espiritual", system: { categoria: "passiva",
        sentido: { tipo: "energiaNatural", alcance: "[SAB]" } } }
    ]
  },
  gigantePesado: {
    system: { det: 1, atributos: atrib({ for: 6, vig: 20 }) },
    items: [
      { type: "caminho", name: "Caminho do Gigante", system: { ehRacial: true, raca: "demiHumano",
        racaDetalhe: "Gigante", tamanho: "grande" } },
      { type: "equipamento", name: "Bigorna", system: { peso: 60 } },
      { type: "arma", name: "Martelo", system: { peso: 20, equipado: true } }
    ]
  },
  feiticeiroNpc: {
    type: "npc",
    system: { det: 4, atributos: atrib({ pre: 16, int: 9 }), tamanhoMod: 1 },
    items: [
      { type: "caminho", name: "Caminho do Pacto", system: { nomeCaminho: "Pacto", usaFeiticaria: true } },
      { type: "feitico", name: "Toque Sombrio", system: { formula: "3d6", custoAcoes: 2 } },
      { type: "tecnica", name: "Investida", system: { acaoBase: "ataque", ranque: 2 } }
    ]
  },
  caido: {
    system: { det: 1, atributos: atrib({ vig: 10 }), recursos: { pv: { value: 0 }, estamina: { value: 0 } } }
  },
  grupo: { type: "grupo" },
  recipiente: { type: "recipiente" }
};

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
