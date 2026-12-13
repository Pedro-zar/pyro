/**
 * Ambiente mínimo do Foundry para rodar os módulos do sistema no node.
 *
 * Importe este arquivo ANTES de qualquer módulo do sistema: ele monta os
 * globais (foundry, game, CONFIG, CONST, Hooks, Roll, Handlebars) que os
 * módulos leem já na carga. Os textos vêm do pt-BR.json de verdade, então o
 * que um teste vê é o que a mesa vê.
 *
 * O Roll é determinístico: cada dado cai no valor fixado por `dadosFixos`
 * (padrão: o maior valor do dado). Assim um card renderizado sai igual em
 * toda execução e dá para compará-lo com o registrado.
 */
import fs from "node:fs";

const RAIZ = new URL("..", import.meta.url);
const idioma = JSON.parse(fs.readFileSync(new URL("lang/pt-BR.json", RAIZ), "utf8"));

/* --- foundry.utils ------------------------------------------------------- */
const ehObjeto = v => v !== null && typeof v === "object" && !Array.isArray(v);
const deepClone = v => (v === undefined ? v : structuredClone(v));

function mergeObject(alvo, origem = {}, { inplace = true, insertKeys = true, overwrite = true } = {}) {
  const base = inplace ? alvo : deepClone(alvo);
  for (const [k, v] of Object.entries(origem ?? {})) {
    if (k.includes(".")) { setProperty(base, k, deepClone(v)); continue; }
    if (!(k in base) && !insertKeys) continue;
    if (ehObjeto(v) && ehObjeto(base[k])) mergeObject(base[k], v, { inplace: true, insertKeys, overwrite });
    else if (overwrite || !(k in base)) base[k] = deepClone(v);
  }
  return base;
}
function getProperty(obj, chave) {
  return String(chave).split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function setProperty(obj, chave, valor) {
  const partes = String(chave).split(".");
  const final = partes.pop();
  let alvo = obj;
  for (const p of partes) alvo = (alvo[p] ??= {});
  alvo[final] = valor;
  return true;
}
function flattenObject(obj, prefixo = "", saida = {}) {
  for (const [k, v] of Object.entries(obj ?? {})) {
    const chave = prefixo ? `${prefixo}.${k}` : k;
    if (ehObjeto(v) && Object.keys(v).length) flattenObject(v, chave, saida);
    else saida[chave] = v;
  }
  return saida;
}
function expandObject(obj) {
  const saida = {};
  for (const [k, v] of Object.entries(obj ?? {})) setProperty(saida, k, v);
  return saida;
}
let contadorId = 0;

/* --- campos de data model ---------------------------------------------------
 * Um campo guarda as opções e sabe dar o valor inicial: é o que os testes
 * usam para montar um system a partir do schema real (ver valoresIniciais).
 */
class Campo {
  constructor(a = {}, b = {}) {
    // ArrayField(elemento, opções); SchemaField(campos, opções); os demais (opções).
    if (a instanceof Campo) { this.elemento = a; this.opcoes = b; }
    else if (this.constructor.name === "SchemaField") { this.fields = a; this.opcoes = b; }
    else this.opcoes = a ?? {};
  }
  get initial() { return this.opcoes?.initial; }
  inicial() {
    const ini = this.opcoes?.initial;
    if (typeof ini === "function") return ini();
    if (this.fields) {
      return Object.fromEntries(Object.entries(this.fields).map(([k, c]) => [k, c.inicial()]));
    }
    if (ini !== undefined) return deepClone(ini);
    if (this.constructor.name === "ArrayField" || this.constructor.name === "SetField") return [];
    return this.opcoes?.nullable ? null : undefined;
  }
}
const nomesDeCampo = ["SchemaField", "ArrayField", "SetField", "NumberField", "StringField",
  "BooleanField", "HTMLField", "ObjectField", "TypedObjectField", "DocumentUUIDField",
  "FilePathField", "ColorField", "JSONField", "DataField", "EmbeddedDataField", "ForeignDocumentField"];
const fields = Object.fromEntries(nomesDeCampo.map(n => [n, { [n]: class extends Campo {} }[n]]));

/** Valores iniciais de um schema real: o system "de fábrica" de um ator ou item. */
export function valoresIniciais(Modelo) {
  const schema = Modelo.defineSchema();
  return Object.fromEntries(Object.entries(schema).map(([k, c]) => [k, c.inicial()]));
}

class TypeDataModel {
  static defineSchema() { return {}; }
  static migrateData(source) { return source; }
  prepareBaseData() {}
  prepareDerivedData() {}
}

/* --- Roll determinístico ---------------------------------------------------- */
export const dadosFixos = { valor: null }; // null = valor máximo de cada dado

class RollFalso {
  constructor(formula, dados = {}) {
    this.formula = String(formula);
    this.data = dados;
    this.dice = [];
    this.terms = [];
    this._evaluated = false;
  }
  static replaceFormulaData(formula, dados = {}) {
    return String(formula).replace(/@([\w.]+)/g, (m, c) => {
      const v = getProperty(dados, c);
      return v === undefined || v === null ? "0" : String(v);
    });
  }
  static safeEval(expr) {
    if (!/^[\d\s+\-*/().,%]*$/.test(String(expr))) throw new Error(`expressão inválida: ${expr}`);
    // eslint-disable-next-line no-new-func
    return Function(`"use strict"; return (${expr || 0});`)();
  }
  static validate(formula) { return !!String(formula ?? "").trim(); }
  async evaluate() {
    const texto = RollFalso.replaceFormulaData(this.formula, this.data);
    const expr = texto.replace(/(\d*)d(\d+)(x\d*)?/gi, (m, n, faces) => {
      const qtd = n === "" ? 1 : Number(n);
      const f = Number(faces);
      const cai = dadosFixos.valor === null ? f : Math.min(f, dadosFixos.valor);
      this.dice.push({ number: qtd, faces: f, results: Array.from({ length: qtd }, () => ({ result: cai, active: true })) });
      return `(${qtd * cai})`;
    }).replace(/floor\(/g, "Math.floor(").replace(/ceil\(/g, "Math.ceil(")
      .replace(/round\(/g, "Math.round(").replace(/max\(/g, "Math.max(").replace(/min\(/g, "Math.min(");
    // eslint-disable-next-line no-new-func
    this.total = Function(`"use strict"; return (${expr || 0});`)();
    this.terms = this.dice;
    this._evaluated = true;
    return this;
  }
  evaluateSync() { return this.evaluate(); }
  async render() { return `<div class="dice-roll" data-formula="${this.formula}">${this.total}</div>`; }
  async toMessage(dados = {}) { return mensagens.registrar({ ...dados, rolls: [this] }); }
}

/* --- Diálogos: o teste enfileira as respostas -------------------------------
 * Cada prompt/wait consome a próxima resposta da fila; fila vazia = o jogador
 * fechou a janela. O conteúdo de cada diálogo aberto fica guardado, para o
 * teste conferir o que a janela ofereceu.
 */
export const dialogos = {
  respostas: [],
  abertos: [],
  responder(...r) { this.respostas.push(...r); },
  limpar() { this.respostas.length = 0; this.abertos.length = 0; },
  proxima(cfg) {
    this.abertos.push({ titulo: cfg?.window?.title ?? "", conteudo: cfg?.content ?? "" });
    return this.respostas.length ? this.respostas.shift() : null;
  }
};

/* --- Mensagens de chat: ficam guardadas para o teste conferir ----------------- */
export const mensagens = {
  lista: [],
  registrar(dados) { const m = { ...deepClone({ ...dados, rolls: undefined }), rolls: dados.rolls ?? [] }; this.lista.push(m); return m; },
  limpar() { this.lista.length = 0; }
};

/* --- Configurações: registradas pelo próprio settings.mjs ------------------ */
const registradas = new Map();
const valores = new Map();
const settings = {
  register(escopo, chave, cfg) { registradas.set(`${escopo}.${chave}`, cfg); },
  registerMenu() {},
  get(escopo, chave) {
    const k = `${escopo}.${chave}`;
    if (valores.has(k)) return deepClone(valores.get(k));
    const cfg = registradas.get(k);
    return deepClone(typeof cfg?.default === "function" ? cfg.default() : cfg?.default);
  },
  async set(escopo, chave, valor) { valores.set(`${escopo}.${chave}`, deepClone(valor)); return valor; }
};
/** Volta todas as configurações ao padrão registrado. */
export function limparConfiguracoes() { valores.clear(); }

/* --- i18n com o idioma real ------------------------------------------------- */
const i18n = {
  lang: "pt-BR",
  translations: idioma,
  has: k => k in idioma,
  localize: k => idioma[k] ?? k,
  format: (k, dados = {}) => {
    const texto = idioma[k];
    if (texto === undefined) return k;
    return texto.replace(/\{(\w+)\}/g, (m, nome) => (nome in dados ? String(dados[nome]) : m));
  }
};

/* --- Globais ---------------------------------------------------------------- */
const ganchos = new Map();
globalThis.Hooks = {
  on(nome, fn) { (ganchos.get(nome) ?? ganchos.set(nome, []).get(nome)).push(fn); return fn; },
  once(nome, fn) { return this.on(nome, fn); },
  off(nome, fn) { ganchos.set(nome, (ganchos.get(nome) ?? []).filter(f => f !== fn)); },
  callAll(nome, ...args) { for (const fn of ganchos.get(nome) ?? []) fn(...args); return true; },
  call(nome, ...args) { for (const fn of ganchos.get(nome) ?? []) if (fn(...args) === false) return false; return true; }
};
class FichaBase {
  constructor(opcoes = {}) { this.options = opcoes; this.document = opcoes.document; }
  get actor() { return this.document; }
  get item() { return this.document; }
  get isEditable() { return true; }
  async _prepareContext() { return {}; }
  _processFormData(event, form, formData) { return foundry.utils.expandObject(formData.object); }
}

globalThis.foundry = {
  utils: {
    deepClone, mergeObject, getProperty, setProperty, flattenObject, expandObject,
    hasProperty: (o, k) => getProperty(o, k) !== undefined,
    isEmpty: v => v == null || (typeof v === "object" && Object.keys(v).length === 0),
    randomID: () => String(++contadorId).padStart(16, "0"),
    debounce: fn => fn,
    escapeHTML: s => String(s ?? "")
  },
  data: { fields, regionBehaviors: { RegionBehaviorType: class {} } },
  abstract: { TypeDataModel, DataModel: TypeDataModel },
  documents: { collections: {} },
  canvas: { placeables: { Token: class {} }, rendering: { shaders: {}, filters: {} }, perception: {}, geometry: {} },
  appv1: {},
  applications: {
    api: new Proxy({
      HandlebarsApplicationMixin: Base => class extends (Base ?? Object) {},
      ApplicationV2: class { constructor(opcoes = {}) { this.options = opcoes; } async _prepareContext() { return {}; } async render() { return this; } async close() {} },
      DialogV2: {
        prompt: async cfg => dialogos.proxima(cfg),
        wait: async cfg => dialogos.proxima(cfg),
        confirm: async cfg => dialogos.proxima(cfg) ?? false,
        input: async cfg => dialogos.proxima(cfg)
      }
    }, { get: (alvo, k) => alvo[k] ?? class {} }),
    // As fichas herdam daqui: o documento vem nas opções e o contexto base é vazio.
    sheets: new Proxy({}, { get: () => FichaBase }),
    ux: {
      TextEditor: { implementation: { enrichHTML: async t => t ?? "", getDragEventData: e => e?.dados ?? {} } },
      ContextMenu: class {},
      FormDataExtended: class { constructor() { this.object = {}; } }
    },
    handlebars: { loadTemplates: async () => {} },
    instances: new Map()
  }
};
globalThis.game = {
  i18n,
  settings,
  user: { id: "usuario", isGM: true, targets: Object.assign(new Set(), { first() { return this.values().next().value; } }) },
  users: Object.assign([], { activeGM: { isSelf: true }, get contents() { return []; } }),
  actors: [], items: [], scenes: [], messages: [], folders: [], combats: [],
  combat: null,
  time: { worldTime: 0 },
  socket: { on() {}, emit() {} },
  system: { id: "pyro-dev" },
  ready: true
};
globalThis.CONFIG = {
  sounds: { dice: "dice.wav" },
  fontDefinitions: {},
  Token: {}, Region: {}, Canvas: { visionModes: {}, detectionModes: {} },
  statusEffects: [], ActiveEffect: {}, Actor: { dataModels: {} }, Item: { dataModels: {} }
};
globalThis.CONST = {
  TOKEN_DISPOSITIONS: { HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 },
  TOKEN_HEXAGONAL_SHAPES: { ELLIPSE_1: 0, ELLIPSE_2: 1, TRAPEZOID_1: 2, TRAPEZOID_2: 3, RECTANGLE_1: 4, RECTANGLE_2: 5 },
  DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 },
  SORT_INTEGER_DENSITY: 100000,
  REGION_EVENTS: { TOKEN_ENTER: "tokenEnter", TOKEN_EXIT: "tokenExit" },
  REGION_VISIBILITY: { ALWAYS: 2 },
  GRID_SNAPPING_MODES: { CENTER: 1, VERTEX: 2 },
  CLIPPER_SCALING_FACTOR: 100,
  ACTIVE_EFFECT_MODES: { CUSTOM: 0, MULTIPLY: 1, ADD: 2, DOWNGRADE: 3, UPGRADE: 4, OVERRIDE: 5 }
};
globalThis.Handlebars = {
  escapeExpression: s => String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#x27;").replace(/`/g, "&#x60;").replace(/=/g, "&#x3D;"),
  registerHelper() {}, registerPartial() {}, SafeString: class { constructor(s) { this.s = s; } toString() { return this.s; } }
};
globalThis.Roll = RollFalso;
globalThis.ChatMessage = {
  create: async dados => mensagens.registrar(dados),
  getSpeaker: ({ actor } = {}) => ({ actor: actor?.id ?? null, alias: actor?.name ?? "" }),
  getSpeakerActor: () => null
};
/*
 * Bases dos documentos: só o que os métodos do sistema chamam no super. O
 * getRollData do Foundry devolve o próprio system.
 */
class DocumentoBase {
  getRollData() { return this.system; }
  async _preCreate() { return true; }
  async _preUpdate() { return true; }
  async _preDelete() { return true; }
  _onCreate() {}
  _onUpdate() {}
  _onDelete() {}
  _onCreateDescendantDocuments() {}
  _onUpdateDescendantDocuments() {}
  _onDeleteDescendantDocuments() {}
  prepareData() {}
  prepareBaseData() {}
  prepareDerivedData() {}
  updateSource(dados) { foundry.utils.mergeObject(this._source ??= {}, dados); foundry.utils.mergeObject(this, dados); }
}
globalThis.Actor = class Actor extends DocumentoBase {};
globalThis.Item = class Item extends DocumentoBase {};
globalThis.ActiveEffect = class ActiveEffect {
  static implementation = {
    create: async (dados, { parent } = {}) => (await parent?.createEmbeddedDocuments("ActiveEffect", [dados]))?.[0] ?? null,
    createDocuments: async (lista, { parent } = {}) => parent?.createEmbeddedDocuments("ActiveEffect", lista) ?? []
  };
};
globalThis.Item.implementation = {
  create: async (dados, { parent } = {}) => (await parent?.createEmbeddedDocuments("Item", [dados]))?.[0] ?? null
};
globalThis.TokenDocument = class {};
globalThis.Combat = class {};
globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
globalThis.fromUuid = async () => null;
globalThis.fromUuidSync = () => null;
Math.clamp ??= (v, min, max) => Math.min(max, Math.max(min, v));

/* --- Carga do PYRO com as configurações padrão -------------------------------
 * O settings.mjs registra os padrões e depois copia o salvo para o PYRO. Aqui
 * nada está salvo, então o PYRO fica com os valores de fábrica — como num
 * mundo novo.
 */
const { PYRO } = await import("../module/config.mjs");
const { registrarSettings, aplicarSettings } = await import("../module/settings.mjs");
CONFIG.PYRO = PYRO;
registrarSettings();
aplicarSettings();
PYRO.construirAfinidades?.();
export { PYRO };

/** Volta o PYRO e as configurações ao estado de um mundo novo. */
export function mundoNovo() {
  limparConfiguracoes();
  aplicarSettings();
  PYRO.construirAfinidades?.();
}
