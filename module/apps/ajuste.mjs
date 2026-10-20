/**
 * Ajuste de combinação: o que muda numa runa quando ela sai com uma forma
 * (Fogo com Cone), ou em duas runas que saem juntas (Fogo + Vento com Linha).
 * É assim que a mesa escreve "esta magia" sem criar um item para ela: os
 * números ficam guardados na runa, ou no ator quando são de duas, e o
 * Conjurador aplica sozinho (ver ajusteDaFrase em magia.mjs).
 *
 * A janela abre pela ficha da runa ou pelo Conjurador, e mostra a prévia da
 * combinação nas primeiras Intenções enquanto os números mudam.
 */
import { PYRO } from "../config.mjs";
import { formasDisponiveis, calcular, previaRuna, combinacaoDe } from "../magia.mjs";
import { caminho } from "../sistema.mjs";
import { pintarTema } from "../tema.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const loc = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

const clonar = valor => foundry.utils.deepClone(valor);
const novaLinha = () => ({ nome: "", base: 0, porIntencao: 0, faces: 0 });

/**
 * O par que apaga uma chave de um ObjectField no update. O operador de
 * apagar mudou de forma entre versões do Foundry; sem o novo, vale o "-=".
 */
function apagarChave(caminhoDoCampo, chave) {
  const Apagar = foundry.data?.operators?.ForcedDeletion;
  return Apagar ? { [`${caminhoDoCampo}.${chave}`]: new Apagar() } : { [`${caminhoDoCampo}.-=${chave}`]: null };
}

/**
 * Abre a janela de ajuste.
 * @param {object} opcoes
 * @param {Item[]} opcoes.runas os elementos da combinação; o primeiro é a base.
 * @param {string} [opcoes.gesto] a forma da combinação.
 * @param {Function} [opcoes.aoSalvar] chamada depois de salvar ou apagar.
 */
export function abrirAjuste(actor, { runas, gesto = null, aoSalvar = null } = {}) {
  if (!actor || !runas?.length) return null;
  return new AjusteApp({ actor, runas, gesto, aoSalvar }).render(true);
}

/** Os ajustes de uma runa como linhas da ficha dela: os por gesto e as combinações. */
export function ajustesDaRuna(actor, runa) {
  const formas = formasDisponiveis(actor);
  const porGesto = Object.keys(runa.system.gestos ?? {}).map(gesto => ({
    tipo: "gesto", gesto, nome: loc("PYRO.Ajuste.ComForma", { forma: formas[gesto]?.label ?? gesto })
  }));
  const combinacoes = (actor?.system?.combinacoes ?? [])
    .filter(c => (c.runas ?? []).includes(runa.id))
    .map(c => ({
      tipo: "combinacao", id: c.id, gesto: c.gesto, runas: c.runas,
      nome: loc("PYRO.Ajuste.Combinacao", {
        runas: c.runas.map(id => actor.items.get(id)).filter(Boolean)
          .map(r => r.system.palavra || r.name).join(" + "),
        forma: formas[c.gesto]?.label ?? c.gesto
      })
    }));
  return [...porGesto, ...combinacoes];
}

export class AjusteApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ actor, runas, gesto, aoSalvar, ...options } = {}) {
    super(options);
    this.actor = actor;
    this.base = runas[0];
    /** Os outros elementos da combinação, além da base. */
    this.outras = runas.slice(1).map(r => r.id);
    const formas = formasDisponiveis(actor);
    this.gesto = formas[gesto] ? gesto : Object.keys(formas)[0];
    this.aoSalvar = aoSalvar;
    this.#carregar();
  }

  static DEFAULT_OPTIONS = {
    id: "pyro-ajuste-{id}",
    classes: ["pyro", "ajuste-magia"],
    tag: "form",
    position: { width: 760, height: "auto" },
    window: { title: "PYRO.Ajuste.Titulo", resizable: true },
    form: { handler: AjusteApp.#salvar, closeOnSubmit: true },
    actions: {
      maisLinha: AjusteApp.#maisLinha,
      menosLinha: AjusteApp.#menosLinha,
      maisResistencia: AjusteApp.#maisResistencia,
      menosResistencia: AjusteApp.#menosResistencia,
      restaurar: AjusteApp.#restaurar
    }
  };

  static PARTS = {
    form: { template: caminho("templates/apps/ajuste.hbs") }
  };

  /** Os elementos da combinação, na ordem: a base primeiro. */
  get runas() {
    return [this.base, ...this.outras.map(id => this.actor.items.get(id)).filter(Boolean)];
  }

  get ehCombinacao() {
    return this.runas.length > 1;
  }

  /**
   * O rascunho começa no ajuste guardado, ou nos números da runa e da forma
   * quando ainda não há ajuste: o jogador parte do que a magia já faz.
   */
  #carregar() {
    const formas = formasDisponiveis(this.actor);
    const forma = formas[this.gesto];
    const guardado = this.ehCombinacao
      ? combinacaoDe(this.actor, this.runas.map(r => r.id), [this.gesto])?.ajustes
      : this.base.system.gestos?.[this.gesto];
    this.existe = !!guardado;
    const porRuna = {};
    for (const runa of this.runas) {
      const dela = this.ehCombinacao ? guardado?.porRuna?.[runa.id] : guardado;
      porRuna[runa.id] = {
        scalings: clonar(dela?.scalings ?? runa.system.scalings ?? []),
        tipoDano: dela?.tipoDano ?? runa.system.tipoDano ?? "",
        subjulgar: dela?.subjulgar ?? runa.system.subjulgar ?? false
      };
    }
    this.rascunho = {
      porRuna,
      formaScalings: clonar(guardado?.formaScalings ?? forma?.scalings ?? []),
      usaDt: guardado?.usaDt ?? this.base.system.usaDt ?? true,
      resistencias: clonar(guardado?.resistencias ?? this.base.system.resistencias ?? [])
    };
  }

  get title() {
    return loc("PYRO.Ajuste.TituloDe", { runas: this.runas.map(r => r.system.palavra || r.name).join(" + ") });
  }

  /** A prévia nas Intenções 1 a 3, com tudo na mesma Intenção. */
  #previa(forma) {
    if (!forma) return [];
    return [1, 2, 3].map(n => {
      const frase = {
        runas: this.runas.map(runa => ({ item: runa, intencao: n, ...this.rascunho.porRuna[runa.id] })),
        formas: [{ forma, intencao: n, scalings: this.rascunho.formaScalings }],
        modificadores: []
      };
      const calc = calcular(this.actor, frase);
      return {
        intencao: n,
        custo: loc("PYRO.Ajuste.Custo", { mana: calc.custoTotal, circulo: calc.circulo }),
        linhas: calc.porRuna.map(pr => ({
          nome: pr.item.system.palavra || pr.item.name, texto: previaRuna(pr)
        }))
      };
    });
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const formas = formasDisponiveis(this.actor);
    const forma = formas[this.gesto];
    const tipos = Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, v]) => [k, loc(v.label)]));
    const outrasRunas = this.actor.items
      .filter(i => i.type === "runa" && i.system.tipoRuna === "elemento" && i.id !== this.base.id);
    return Object.assign(context, {
      base: this.base.system.palavra || this.base.name,
      // A troca de forma e de runa só vale no par; uma combinação de três,
      // aberta pelo Conjurador, fica como veio.
      escolheOutra: this.runas.length <= 2,
      outras: [{ id: "", nome: loc("PYRO.Ajuste.SoEsta"), ativo: !this.outras.length },
        ...outrasRunas.map(r => ({ id: r.id, nome: r.system.palavra || r.name, ativo: this.outras[0] === r.id }))],
      formas: Object.values(formas).map(f => ({ chave: f.chave, nome: f.label, ativo: f.chave === this.gesto })),
      runas: this.runas.map(runa => {
        const r = this.rascunho.porRuna[runa.id];
        return {
          id: runa.id,
          nome: runa.system.palavra || runa.name,
          scalings: r.scalings,
          rola: r.scalings.some(sc => Number(sc.faces) > 0),
          tipos: [{ chave: "", nome: loc("PYRO.Ajuste.TipoDoElemento") },
            ...Object.entries(tipos).map(([k, v]) => ({ chave: k, nome: v }))]
            .map(t => ({ ...t, ativo: t.chave === r.tipoDano })),
          subjulgar: r.subjulgar,
          podeSubjulgar: r.subjulgar || !!PYRO.elementos[runa.system.subtipo]?.subjulgar
        };
      }),
      formaNome: forma?.label ?? "",
      formaScalings: this.rascunho.formaScalings,
      usaDt: this.rascunho.usaDt,
      resistencias: this.rascunho.resistencias.map((r, i) => ({
        i, pericia: r.pericia,
        atributos: Object.entries(PYRO.atributos).map(([k, v]) => ({ chave: k, nome: loc(v), ativo: k === r.atributo }))
      })),
      previa: this.#previa(forma),
      existe: this.existe,
      ondeFica: loc(this.ehCombinacao ? "PYRO.Ajuste.FicaNoAtor" : "PYRO.Ajuste.FicaNaRuna")
    });
  }

  /** Os campos da janela de volta ao rascunho, antes de cada redesenho. */
  #ler() {
    if (!this.element) return;
    const dados = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    const linhas = (bruto, atual) => Object.values(bruto ?? {}).map((l, i) => ({
      nome: String(l.nome ?? atual[i]?.nome ?? ""),
      base: Number(l.base) || 0,
      porIntencao: Number(l.porIntencao) || 0,
      faces: Math.max(0, Math.floor(Number(l.faces) || 0)),
      ...(atual[i]?.fracionado ? { fracionado: true } : {})
    }));
    for (const [id, r] of Object.entries(this.rascunho.porRuna)) {
      const lido = dados.r?.[id] ?? {};
      if (lido.sc) r.scalings = linhas(lido.sc, r.scalings);
      if (lido.tipoDano !== undefined) r.tipoDano = lido.tipoDano;
      r.subjulgar = !!lido.subjulgar;
    }
    if (dados.f?.sc) this.rascunho.formaScalings = linhas(dados.f.sc, this.rascunho.formaScalings);
    this.rascunho.usaDt = !!dados.usaDt;
    this.rascunho.resistencias = Object.values(dados.res ?? {}).map(r => ({
      pericia: String(r.pericia ?? "").trim(),
      atributo: PYRO.atributos[r.atributo] ? r.atributo : "sab"
    }));
    return dados;
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    pintarTema(this.element, this.actor);
    // Trocar a forma ou a outra runa troca o ajuste inteiro que está aberto.
    for (const campo of this.element.querySelectorAll("[data-troca]")) {
      campo.addEventListener("change", () => {
        if (campo.name === "gesto") this.gesto = campo.value;
        if (campo.name === "outra") this.outras = campo.value ? [campo.value] : [];
        this.#carregar();
        this.render();
      });
    }
    // Os números mudam a prévia: redesenha ao sair do campo.
    for (const campo of this.element.querySelectorAll("[data-previa]")) {
      campo.addEventListener("change", () => {
        this.#ler();
        this.render();
      });
    }
  }

  /** A tabela de escalonamentos de uma runa, ou a da forma. */
  #tabela(alvo) {
    return alvo === "forma" ? this.rascunho.formaScalings : this.rascunho.porRuna[alvo]?.scalings;
  }

  static #maisLinha(event, target) {
    this.#ler();
    this.#tabela(target.dataset.alvo)?.push(novaLinha());
    this.render();
  }

  static #menosLinha(event, target) {
    this.#ler();
    this.#tabela(target.dataset.alvo)?.splice(Number(target.dataset.indice), 1);
    this.render();
  }

  static #maisResistencia() {
    this.#ler();
    this.rascunho.resistencias.push({ pericia: "", atributo: "sab" });
    this.render();
  }

  static #menosResistencia(event, target) {
    this.#ler();
    this.rascunho.resistencias.splice(Number(target.dataset.indice), 1);
    this.render();
  }

  /** Apaga o ajuste guardado: a combinação volta aos números da runa e da forma. */
  static async #restaurar() {
    if (this.ehCombinacao) {
      const ids = this.runas.map(r => r.id);
      const lista = (this.actor.system.toObject().combinacoes ?? [])
        .filter(c => !(c.gesto === this.gesto && c.runas.length === ids.length && c.runas.every(id => ids.includes(id))));
      await this.actor.update({ "system.combinacoes": lista });
    } else if (this.base.system.gestos?.[this.gesto]) {
      await this.base.update(apagarChave("system.gestos", this.gesto));
    }
    this.aoSalvar?.();
    return this.close();
  }

  static async #salvar() {
    this.#ler();
    const r = this.rascunho;
    if (this.ehCombinacao) {
      const ids = this.runas.map(runa => runa.id);
      const lista = this.actor.system.toObject().combinacoes ?? [];
      const ajustes = {
        porRuna: r.porRuna, formaScalings: r.formaScalings, usaDt: r.usaDt, resistencias: r.resistencias
      };
      const existente = lista.find(c => c.gesto === this.gesto
        && c.runas.length === ids.length && c.runas.every(id => ids.includes(id)));
      if (existente) existente.ajustes = ajustes;
      else lista.push({ id: foundry.utils.randomID(), runas: ids, gesto: this.gesto, ajustes });
      await this.actor.update({ "system.combinacoes": lista });
    } else {
      const dela = r.porRuna[this.base.id];
      await this.base.update({
        [`system.gestos.${this.gesto}`]: {
          scalings: dela.scalings, tipoDano: dela.tipoDano, subjulgar: dela.subjulgar,
          formaScalings: r.formaScalings, usaDt: r.usaDt, resistencias: r.resistencias
        }
      });
    }
    this.aoSalvar?.();
  }
}
