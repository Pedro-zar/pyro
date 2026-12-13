/**
 * Caracterização do contexto das fichas: o que `_prepareContext` entrega ao
 * template. É a rede da fase que tira as seções mortas da ficha de ator e
 * leva os montadores de linha para fora dela: as linhas, os favoritos, as
 * seções e os números do cabeçalho não podem mudar.
 */
import test from "node:test";
import "./ambiente.mjs";
import { registro, nomeDoTeste } from "./registro.mjs";
import { criarAtor, criarItem, criarEfeito, reiniciarIds, SYSTEM_ID } from "./fabrica.mjs";
import { PERFIS } from "./perfis.mjs";
import { PyroActorSheet } from "../module/sheets/actor-sheet.mjs";
import { PyroItemSheet } from "../module/sheets/item-sheet.mjs";

const confere = registro(nomeDoTeste(import.meta.url));
const favorito = { flags: { [SYSTEM_ID]: { favorito: true } } };
const atrib = (v = {}) => Object.fromEntries(
  ["for", "vig", "des", "agi", "int", "sab", "pre"].map(k => [k, { valor: v[k] ?? 10 }]));

/** Uma ficha com um item de cada balde do inventário, todos favoritos. */
const ARSENAL = {
  system: { det: 2, atributos: atrib({ for: 13, int: 12 }) },
  items: [
    { type: "caminho", name: "Caminho do Andarilho", system: { nomeCaminho: "Andarilho", usaMagia: true, usaFeiticaria: true } },
    { type: "arma", name: "Arco", system: { peso: 2, acoes: 2, alcanceMenor: 10, alcanceMaximo: 40, usaMunicao: true,
      danos: [{ formula: "1d10", tipo: "perfurante" }] }, ...favorito },
    { type: "equipamento", name: "Elmo", system: { peso: 2, parte: "cabeca", defesas: { categorias: { fisico: 1 }, tipos: { cortante: 1 } } }, ...favorito },
    { type: "equipamento", name: "Amuleto", system: { categoria: "artefato", peso: 0.1 }, ...favorito },
    { type: "equipamento", name: "Cajado Arcano", system: { categoria: "arcano", reducaoMana: 2, peso: 2 }, ...favorito },
    { type: "equipamento", name: "Mochila", system: { categoria: "mochila", parte: "costas", peso: 1 }, ...favorito },
    { type: "consumivel", name: "Flechas", system: { municao: true, tipoDano: "perfurante", quantidade: 20, peso: 2, parte: "costas" }, ...favorito },
    { type: "consumivel", name: "Poção", system: { quantidade: 1, peso: 0.5, formula: "2d4", acoes: 1 }, ...favorito },
    { type: "habilidade", name: "Fôlego", system: { categoria: "ativavel", custoEstamina: 2, custoMana: 1, custoAcoes: 1, formula: "1d6" }, ...favorito },
    { type: "habilidade", name: "Trilha Própria", system: { categoria: "passiva", abaCaminho: true }, ...favorito },
    { type: "tecnica", name: "Tiro Duplo", system: { acaoBase: "atacar", ranque: 2 }, ...favorito },
    { type: "habilidade", name: "Maldição", system: { ehFeitico: true, tipoFeitico: "emissao", custoAcoes: 2,
        escala: { rotulo: "Intenção", custos: [{ recurso: "energia", base: 1 }, { recurso: "estamina", base: 1 }],
          escalamentos: [{ nome: "Dano", base: 3, porPonto: 1, faces: 6, tipoDano: "energia" }] } }, ...favorito },
    { type: "runa", name: "Brasa", system: { tipoRuna: "elemento", subtipo: "fogo", palavra: "Brasa" }, ...favorito },
    { type: "pericia", name: "Furtividade", system: { atributos: ["agi"], exigeFerramentas: true, contaSoSucesso: true }, ...favorito }
  ]
};

/** O contexto sem as referências grandes que o template recebe por inteiro. */
function retratoDoContexto(ctx) {
  const { actor, item, system, systemFields, config, document, source, fields, ...resto } = ctx;
  return resto;
}

test("contexto da ficha de ator", async () => {
  const perfis = { ...PERFIS, arsenal: ARSENAL };
  for (const [nome, dados] of Object.entries(perfis)) {
    if (["grupo", "recipiente"].includes(dados.type)) continue;
    reiniciarIds();
    const ator = criarAtor(structuredClone(dados));
    const ficha = new PyroActorSheet({ document: ator });
    let ctx;
    try { ctx = retratoDoContexto(await ficha._prepareContext({})); }
    catch (erro) { ctx = { $erro: erro.message }; }
    confere(nome, ctx);
  }
});

test("contexto da ficha de item", async () => {
  const tipos = ["arma", "equipamento", "consumivel", "habilidade", "tecnica", "runa", "caminho", "pericia"];
  for (const tipo of tipos) {
    for (const [onde, comAtor] of [["solto", false], ["noAtor", true]]) {
      reiniciarIds();
      const ator = comAtor ? criarAtor(structuredClone(ARSENAL)) : null;
      const modelo = ARSENAL.items.find(i => i.type === tipo) ?? { type: tipo, name: tipo, system: {} };
      const item = comAtor
        ? ator.items.find(i => i.type === tipo)
        : criarItem(tipo, structuredClone(modelo));
      const ficha = new PyroItemSheet({ document: item });
      let ctx;
      try { ctx = retratoDoContexto(await ficha._prepareContext({})); }
      catch (erro) { ctx = { $erro: erro.message }; }
      confere(`${tipo}.${onde}`, ctx);
    }
  }
});

/* ---------------------------------------------------------------------- */
/*  Ficha de item: o que o formulário grava e o que as ações de lista fazem */
/* ---------------------------------------------------------------------- */

/** Um item no ator do arsenal, com o update gravado para conferir. */
function itemComRegistro(tipo, sistema = {}) {
  reiniciarIds();
  const ator = criarAtor(structuredClone(ARSENAL));
  const item = ator.items.find(i => i.type === tipo);
  foundry.utils.mergeObject(item.system, sistema);
  foundry.utils.mergeObject(item._source.system, sistema);
  const updates = [];
  const original = item.update;
  item.update = async u => { updates.push(structuredClone(u)); return original(u); };
  return { item, updates, ficha: new PyroItemSheet({ document: item }) };
}

test("ficha de item: formulário", () => {
  const casos = {
    "arma.danos": ["arma", { "system.danos.0.formula": "2d6", "system.danos.1.tipo": "frio" }],
    "runa.resistencias": ["runa", { "system.resistencias.0.pericia": "Vontade", "system.resistencias.1.atributo": "int" }],
    "runa.scalings": ["runa", { "system.scalings.0.base": 3 }],
    "caminho.recursos": ["caminho", { "system.recursos.mana": true, "system.recursos.energia": false, "system.recursos.vontade": true }],
    "caminho.recursosConfig": ["caminho", { "system.recursosConfig.mana.formula": "[INT]*2" }],
    "caminho.afinidades": ["caminho", { "system.afinidades.0.tipo": "outro", "system.afinidades.0.outro": "Som", "system.afinidades.1.outro": "x" }],
    "habilidade.recursos": ["habilidade", { "system.recursos.mana": true, "system.recursos.energia": false }],
    "habilidade.fimDaForma": ["habilidade", { "system.fimDaForma.mana.modo": "zerar", "system.fimDaForma.estamina.valor": " 3 ", "system.fimDaForma.pv.valor": "" }],
    "habilidade.manutencao": ["habilidade", { "system.manutencao.custos.mana": "2", "system.manutencao.custos.estamina": "0", "system.manutencao.intervalo": "" }],
    "habilidade.escala": ["habilidade", { "system.escala.custos.1.base": 2, "system.escala.custos.0.recurso": "mana", "system.escala.escalamentos.0.nome": "Dano" }],
    "pericia.atributos": ["pericia", { "system.atributos.for": true, "system.atributos.agi": false, "system.atributos.des": true }],
    "tecnica.tracos": ["tecnica", { "system.tracos.0.chave": "potencia", "system.tracos.0.grau": "0", "system.tracos.1.chave": "" }],
    "tecnica.onus": ["tecnica", { "system.onus.lento": true, "system.onus.caro": false }],
    "tecnica.variacoes": ["tecnica", { "system.variacoes.abc.texto": "x", "system.variacoes.abc": "Mais forte", "system.variacoes.def": "  " }],
    "tecnica.especificidade": ["tecnica", { "system.especificidade": "alcance" }],
    "tecnica.area": ["tecnica", { "system.area.formas.1.raio": "3", "system.area.formas.0.tipo": "cone" }],
    "habilidade.feitico": ["habilidade", { "system.feitico.resistencias.0.pericia": "Vontade", "system.area.formas.0.tipo": "cone" }]
  };
  for (const [nome, [tipo, campos]] of Object.entries(casos)) {
    const { ficha } = itemComRegistro(tipo);
    let saida;
    try { saida = ficha._processFormData(null, null, { object: structuredClone(campos) }); }
    catch (erro) { saida = { $erro: erro.message }; }
    confere(`formulario.${nome}`, saida);
  }
});

test("ficha de item: ações de lista e de efeito", async () => {
  const acoes = PyroItemSheet.DEFAULT_OPTIONS.actions;
  const alvo = (dados = {}) => ({ dataset: dados, closest: () => ({ dataset: dados }) });
  const casos = [
    ["arma", "adicionarDano"], ["arma", "removerDano", { index: "0" }],
    ["arma", "removerDano", { index: "0" }, { danos: [] }],
    ["runa", "adicionarResistencia"], ["runa", "removerResistencia", { index: "0" }, { resistencias: [{ pericia: "a", atributo: "sab" }] }],
    ["runa", "adicionarScaling"], ["runa", "removerScaling", { index: "0" }], ["runa", "restaurarScalings"],
    ["caminho", "adicionarAfinidade"], ["caminho", "removerAfinidade", { index: "0" }],
    ["tecnica", "adicionarTraco"], ["tecnica", "removerTraco", { index: "0" }, { tracos: [{ chave: "potencia", grau: 2 }] }],
    ["habilidade", "adicionarCustoEscala"], ["habilidade", "removerCustoEscala", { index: "0" }, { escala: { custos: [{ recurso: "mana", base: 1 }] } }],
    ["habilidade", "adicionarEscalamento"], ["habilidade", "removerEscalamento", { index: "0" }, { escala: { escalamentos: [{ nome: "a" }] } }],
    ["tecnica", "adicionarFormaArea"], ["tecnica", "removerFormaArea", { index: "0" }]
  ];
  for (const [tipo, acao, dados = {}, sistema = {}] of casos) {
    const { item, updates, ficha } = itemComRegistro(tipo, sistema);
    let erro = null;
    try { await acoes[acao].call(ficha, {}, alvo(dados)); } catch (e) { erro = e.message; }
    confere(`acao.${tipo}.${acao}.${JSON.stringify(dados)}.${JSON.stringify(sistema)}`, { updates, erro });
    void item;
  }
});

test("fichas: excluir e alternar efeitos", async () => {
  const resultado = {};
  for (const [nome, montar] of Object.entries({
    item: () => {
      reiniciarIds();
      const ator = criarAtor(structuredClone(ARSENAL));
      const item = ator.items.find(i => i.type === "arma");
      const ef = criarEfeito({ name: "Afiada" }, item);
      item.effects.set(ef.id, ef);
      return { ficha: new PyroItemSheet({ document: item }), doc: item, ef, Ficha: PyroItemSheet };
    },
    ator: () => {
      reiniciarIds();
      const ator = criarAtor({ ...structuredClone(ARSENAL), effects: [{ name: "Bênção" }] });
      const ef = [...ator.effects.values()][0];
      return { ficha: new PyroActorSheet({ document: ator }), doc: ator, ef, Ficha: PyroActorSheet };
    }
  })) {
    for (const acao of ["alternarEfeito", "excluirEfeito"]) {
      const { ficha, doc, ef, Ficha } = montar();
      globalThis.fromUuidSync = uuid => (uuid === ef.uuid ? ef : null);
      const dados = { effectId: ef.id, effectUuid: ef.uuid };
      const alvo = { dataset: dados, closest: () => ({ dataset: dados }) };
      await Ficha.DEFAULT_OPTIONS.actions[acao].call(ficha, {}, alvo);
      resultado[`${nome}.${acao}`] = [...doc.effects.values()].map(e => ({ nome: e.name, disabled: !!e.disabled }));
    }
  }
  confere("efeitos", resultado);
});
