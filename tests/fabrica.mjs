/**
 * Fábrica de atores e itens para os testes, montados a partir dos data
 * models reais: o system nasce dos valores iniciais do schema, recebe o que
 * o teste sobrescrever e passa pelo prepareDerivedData de verdade.
 *
 * Os documentos são instâncias das classes do sistema (PyroActor, PyroItem)
 * sem o construtor do Foundry: os métodos são os reais, e só o que é
 * persistência (update, createEmbeddedDocuments, flags) é simulado aqui.
 */
import { valoresIniciais, PYRO } from "./ambiente.mjs";
import { SYSTEM_ID } from "../module/sistema.mjs";
import { PersonagemData, NpcData, GrupoData } from "../module/data/actor-data.mjs";
import { RecipienteData } from "../module/data/inventario-data.mjs";
import {
  ArmaData, EquipamentoData, ConsumivelData, HabilidadeData, TecnicaData,
  FeiticoData, PericiaData, RunaData, CaminhoData
} from "../module/data/item-data.mjs";
import { PyroActor } from "../module/documents/actor.mjs";
import { PyroItem } from "../module/documents/item.mjs";

const modelosAtor = { personagem: PersonagemData, npc: NpcData, grupo: GrupoData, recipiente: RecipienteData };
const modelosItem = {
  arma: ArmaData, equipamento: EquipamentoData, consumivel: ConsumivelData,
  habilidade: HabilidadeData, tecnica: TecnicaData, feitico: FeiticoData,
  pericia: PericiaData, runa: RunaData, caminho: CaminhoData
};

const clone = v => structuredClone(v);
const { mergeObject, setProperty } = foundry.utils;
let proximoId = 0;
const novoId = () => `id${String(++proximoId).padStart(14, "0")}`;
/** Recomeça a numeração dos ids, para cada cenário gerar os mesmos uuids. */
export function reiniciarIds() { proximoId = 0; }

/** Coleção como a do Foundry: Map com os métodos de array que o código usa. */
export class Colecao extends Map {
  [Symbol.iterator]() { return this.values(); }
  get contents() { return [...this.values()]; }
  get size() { return super.size; }
  filter(fn) { return this.contents.filter(fn); }
  find(fn) { return this.contents.find(fn); }
  some(fn) { return this.contents.some(fn); }
  every(fn) { return this.contents.every(fn); }
  map(fn) { return this.contents.map(fn); }
  reduce(fn, ini) { return this.contents.reduce(fn, ini); }
  getName(nome) { return this.find(d => d.name === nome); }
}

/** Mistura de flags e persistência simulada comum a ator, item e efeito. */
function comFlags(doc) {
  doc.flags ??= {};
  doc.getFlag = (escopo, chave) => foundry.utils.getProperty(doc.flags?.[escopo] ?? {}, chave);
  doc.setFlag = async (escopo, chave, valor) => { doc.flags[escopo] ??= {}; setProperty(doc.flags[escopo], chave, clone(valor)); return doc; };
  doc.unsetFlag = async (escopo, chave) => { if (doc.flags[escopo]) delete doc.flags[escopo][chave]; return doc; };
  return doc;
}

/** Aplica um update no formato do Foundry ("system.x.y": v ou objetos aninhados). */
function aplicarUpdate(doc, dados) {
  for (const [k, v] of Object.entries(dados ?? {})) {
    if (k === "_id") continue;
    if (k.includes(".")) setProperty(doc, k, clone(v));
    else if (v && typeof v === "object" && !Array.isArray(v) && doc[k] && typeof doc[k] === "object") mergeObject(doc[k], clone(v));
    else doc[k] = clone(v);
  }
}

/** Efeito ativo simplificado: o que os módulos leem de um ActiveEffect. */
export function criarEfeito(dados = {}, pai = null) {
  const efeito = comFlags({
    id: dados._id ?? novoId(),
    name: dados.name ?? "Efeito",
    img: dados.img ?? "icons/svg/aura.svg",
    disabled: !!dados.disabled,
    transfer: dados.transfer ?? false,
    origin: dados.origin ?? null,
    statuses: new Set(dados.statuses ?? []),
    duration: dados.duration ?? {},
    system: { changes: dados.system?.changes ?? dados.changes ?? [] },
    description: dados.description ?? "",
    flags: clone(dados.flags ?? {}),
    parent: pai,
    get isSuppressed() { return false; },
    get active() { return !this.disabled; },
    get isTemporary() { return !!(this.duration?.rounds || this.duration?.turns || this.duration?.seconds); }
  });
  efeito.uuid = `${pai?.uuid ?? "Efeito"}.ActiveEffect.${efeito.id}`;
  efeito.update = async u => { aplicarUpdate(efeito, u); pai?.preparar?.(); return efeito; };
  efeito.delete = async () => { pai?.effects?.delete(efeito.id); pai?.preparar?.(); return efeito; };
  return efeito;
}

/**
 * Item de um tipo, com o system do schema real.
 * @param {string} tipo
 * @param {object} [dados] name, system (sobrescreve o inicial), flags, effects.
 * @param {PyroActor} [ator]
 */
export function criarItem(tipo, dados = {}, ator = null) {
  const Modelo = modelosItem[tipo];
  if (!Modelo) throw new Error(`tipo de item desconhecido: ${tipo}`);
  // new, e não Object.create: os métodos privados (#) exigem a instância de verdade.
  const item = new PyroItem();
  const id = dados._id ?? novoId();
  const base = mergeObject(valoresIniciais(Modelo), Modelo.migrateData?.(clone(dados.system ?? {})) ?? {}, { inplace: false });
  Object.assign(item, {
    id, _id: id, type: tipo,
    name: dados.name ?? tipo,
    img: dados.img ?? "icons/svg/item-bag.svg",
    sort: dados.sort ?? 0,
    isOwner: true,
    actor: ator,
    parent: ator,
    folder: null
  });
  comFlags(item);
  item.flags = clone(dados.flags ?? {});
  item.uuid = ator ? `${ator.uuid}.Item.${id}` : `Item.${id}`;
  item.effects = new Colecao((dados.effects ?? []).map(e => {
    const ef = criarEfeito(e, item);
    return [ef.id, ef];
  }));
  item._dadosSystem = base;
  item.preparar = () => {
    const sistema = Object.assign(Object.create(Modelo.prototype), clone(item._dadosSystem));
    sistema.parent = item;
    sistema._source = clone(item._dadosSystem);
    item._source = { ...item.toObject(), system: clone(item._dadosSystem) };
    sistema.toObject = () => clone(item._dadosSystem);
    sistema.schema = { fields: Modelo.defineSchema() };
    item.system = sistema;
    sistema.prepareBaseData?.();
    sistema.prepareDerivedData?.();
    return item;
  };
  item.update = async u => {
    const sys = {};
    for (const [k, v] of Object.entries(u ?? {})) {
      if (k === "system") mergeObject(item._dadosSystem, clone(v));
      else if (k.startsWith("system.")) setProperty(item._dadosSystem, k.slice(7), clone(v));
      else sys[k] = v;
    }
    aplicarUpdate(item, sys);
    (ator ?? item).preparar();
    return item;
  };
  item.delete = async () => { ator?.items.delete(item.id); ator?.preparar(); return item; };
  item.toObject = () => ({
    _id: item.id, name: item.name, type: item.type, img: item.img, sort: item.sort,
    system: clone(item._dadosSystem), flags: clone(item.flags),
    effects: item.effects.map(e => ({ _id: e.id, name: e.name, statuses: [...e.statuses], flags: clone(e.flags), system: clone(e.system) }))
  });
  item.toDragData = () => ({ type: "Item", uuid: item.uuid });
  item.preparar();
  return item;
}

/**
 * Ator com itens e efeitos, preparado como no Foundry: primeiro os itens,
 * depois o derivado do ator.
 * @param {object} [dados] type, name, system, items [{type, name, system}], effects, flags.
 */
export function criarAtor(dados = {}) {
  const tipo = dados.type ?? "personagem";
  const Modelo = modelosAtor[tipo];
  const ator = new PyroActor();
  const id = dados._id ?? novoId();
  Object.assign(ator, {
    id, _id: id, type: tipo,
    name: dados.name ?? "Ator",
    img: dados.img ?? "icons/svg/mystery-man.svg",
    uuid: `Actor.${id}`,
    isOwner: true,
    hasPlayerOwner: dados.hasPlayerOwner ?? true,
    ownership: { default: 0 },
    folder: null,
    prototypeToken: comFlags({ width: 1, height: 1, flags: {} }),
    _source: { items: [] }
  });
  comFlags(ator);
  ator.flags = clone(dados.flags ?? {});
  ator._dadosSystem = mergeObject(valoresIniciais(Modelo), clone(dados.system ?? {}), { inplace: false });
  ator.items = new Colecao();
  ator.effects = new Colecao();
  for (const d of dados.items ?? []) {
    const item = criarItem(d.type, d, ator);
    ator.items.set(item.id, item);
  }
  for (const e of dados.effects ?? []) {
    const ef = criarEfeito(e, ator);
    ator.effects.set(ef.id, ef);
  }
  ator.allApplicableEffects = function* () {
    yield* ator.effects.values();
    for (const item of ator.items) for (const e of item.effects) if (e.transfer !== false) yield e;
  };
  ator.getActiveTokens = () => [];
  ator.preparar = () => {
    for (const item of ator.items) item.preparar();
    const sistema = Object.assign(Object.create(Modelo.prototype), clone(ator._dadosSystem));
    sistema.parent = ator;
    sistema._source = clone(ator._dadosSystem);
    ator._source = { system: clone(ator._dadosSystem), items: ator.items.map(i => i.toObject()), flags: clone(ator.flags) };
    sistema.toObject = () => clone(ator._dadosSystem);
    sistema.schema = { fields: Modelo.defineSchema() };
    ator.system = sistema;
    sistema.prepareBaseData?.();
    sistema.prepareDerivedData?.();
    return ator;
  };
  ator.update = async u => {
    const resto = {};
    for (const [k, v] of Object.entries(u ?? {})) {
      if (k === "system") mergeObject(ator._dadosSystem, clone(v));
      else if (k.startsWith("system.")) setProperty(ator._dadosSystem, k.slice(7), clone(v));
      else resto[k] = v;
    }
    aplicarUpdate(ator, resto);
    ator.preparar();
    return ator;
  };
  ator.createEmbeddedDocuments = async (tipoDoc, lista) => {
    const criados = [];
    for (const d of lista) {
      if (tipoDoc === "Item") {
        const item = criarItem(d.type, d, ator);
        ator.items.set(item.id, item);
        criados.push(item);
      } else {
        const ef = criarEfeito(d, ator);
        ator.effects.set(ef.id, ef);
        criados.push(ef);
      }
    }
    ator.preparar();
    return criados;
  };
  ator.updateEmbeddedDocuments = async (tipoDoc, lista) => {
    const colecao = tipoDoc === "Item" ? ator.items : ator.effects;
    for (const { _id, ...u } of lista) await colecao.get(_id)?.update(u);
    ator.preparar();
    return lista;
  };
  ator.deleteEmbeddedDocuments = async (tipoDoc, ids) => {
    const colecao = tipoDoc === "Item" ? ator.items : ator.effects;
    for (const id of ids) colecao.delete(id);
    ator.preparar();
    return ids;
  };
  ator.toObject = () => ({ _id: id, name: ator.name, type: tipo, system: clone(ator._dadosSystem), flags: clone(ator.flags) });
  ator.preparar();
  return ator;
}

/** Item avulso já dentro de um ator (atalho para os testes de uso). */
export function darItem(ator, tipo, dados = {}) {
  const item = criarItem(tipo, dados, ator);
  ator.items.set(item.id, item);
  ator.preparar();
  return item;
}

export { SYSTEM_ID, PYRO };
