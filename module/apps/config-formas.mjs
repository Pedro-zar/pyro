import { PYRO } from "../config.mjs";
import { SYSTEM_ID, caminho } from "../sistema.mjs";
import { loc } from "../ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Formas e modificadores da magia (só para o mestre).
 *
 * Das formas do sistema dá para mudar o nome, o círculo e os números; o que
 * elas desenham no mapa e o que o Amplo e o Dividir fazem nelas é regra, e
 * fica no código. Forma criada aqui é uma forma sem área, como o Imbuir.
 *
 * Os modificadores são da mesa por inteiro: nome, texto e a regra que cada
 * um aplica, escolhida entre as que o cálculo conhece.
 */
export class ConfigFormasApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pyro-config-formas",
    classes: ["pyro", "config-magia"],
    tag: "form",
    position: { width: 760, height: 720 },
    window: { title: "PYRO.ConfigFormas.Nome", resizable: true },
    form: { handler: ConfigFormasApp.#salvar, closeOnSubmit: true },
    actions: {
      adicionarForma: ConfigFormasApp.#adicionarForma,
      removerForma: ConfigFormasApp.#removerForma,
      adicionarNumero: ConfigFormasApp.#adicionarNumero,
      removerNumero: ConfigFormasApp.#removerNumero,
      adicionarModificador: ConfigFormasApp.#adicionarModificador,
      removerModificador: ConfigFormasApp.#removerModificador,
      restaurar: ConfigFormasApp.#restaurar
    }
  };

  static PARTS = {
    form: { template: caminho("templates/apps/config-formas.hbs") }
  };

  /** Cópia de trabalho: só grava no submit. */
  #dados = null;

  #carregar() {
    this.#dados ??= {
      formas: foundry.utils.deepClone(PYRO.formasMagia),
      modificadores: foundry.utils.deepClone(PYRO.modificadoresMagia)
    };
    return this.#dados;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { formas, modificadores } = this.#carregar();

    context.formas = Object.entries(formas).map(([chave, f]) => {
      const doSistema = !!PYRO.formasMagiaPadrao[chave];
      return {
        chave, doSistema,
        label: loc(f.label),
        circulo: f.circulo,
        scalings: (f.scalings ?? []).map((sc, i) => ({ ...sc, i, nome: loc(sc.nome) }))
      };
    });
    context.modificadores = Object.entries(modificadores).map(([chave, m]) => ({
      chave,
      label: loc(m.label),
      dica: loc(m.dica ?? ""),
      regra: m.regra || chave,
      tipo: m.tipo ?? "",
      trocaTipo: (m.regra || chave) === "trocaTipo"
    }));
    context.regras = Object.fromEntries(
      Object.entries(PYRO.regrasDeModificador).map(([k, v]) => [k, loc(v)]));
    context.tiposFisicos = {
      "": loc("PYRO.ConfigFormas.TipoNaConjuracao"),
      ...Object.fromEntries(Object.entries(PYRO.tiposDano)
        .filter(([, v]) => v.categoria === "fisico").map(([k, v]) => [k, loc(v.label)]))
    };
    context.circuloMax = PYRO.CIRCULO_MAX;
    return context;
  }

  /* ---------------------------------------------------------------------- */

  /** Lê o formulário na cópia de trabalho antes de re-renderizar. */
  #capturar() {
    const lido = foundry.utils.flattenObject(
      new foundry.applications.ux.FormDataExtended(this.element).object
    );
    const dados = this.#carregar();
    const numero = (chave, atual) => {
      const n = Number(lido[chave] ?? atual);
      return Number.isFinite(n) ? n : 0;
    };

    for (const [chave, forma] of Object.entries(dados.formas)) {
      const p = `forma.${chave}`;
      if (lido[`${p}.label`] === undefined) continue;
      forma.label = this.#texto(lido[`${p}.label`], PYRO.formasMagiaPadrao[chave]?.label, forma.label);
      forma.circulo = Math.clamp(Math.round(numero(`${p}.circulo`, forma.circulo)) || 1, 1, PYRO.CIRCULO_MAX);
      forma.scalings = (forma.scalings ?? []).map((sc, i) => ({
        ...sc,
        // Nas formas do sistema o nome do número é o que liga a regra a ele
        // (alcance, raio): não se edita.
        nome: PYRO.formasMagiaPadrao[chave] ? sc.nome : String(lido[`${p}.scalings.${i}.nome`] ?? sc.nome),
        base: numero(`${p}.scalings.${i}.base`, sc.base),
        porIntencao: numero(`${p}.scalings.${i}.porIntencao`, sc.porIntencao),
        faces: Math.max(0, Math.round(numero(`${p}.scalings.${i}.faces`, sc.faces)))
      }));
    }
    for (const [chave, mod] of Object.entries(dados.modificadores)) {
      const p = `mod.${chave}`;
      if (lido[`${p}.label`] === undefined) continue;
      const padrao = PYRO.modificadoresMagiaPadrao[chave];
      mod.label = this.#texto(lido[`${p}.label`], padrao?.label, mod.label);
      mod.dica = this.#texto(lido[`${p}.dica`], padrao?.dica, mod.dica ?? "");
      mod.regra = PYRO.regrasDeModificador[lido[`${p}.regra`]] ? lido[`${p}.regra`] : (mod.regra || chave);
      if (mod.regra === "trocaTipo") mod.tipo = String(lido[`${p}.tipo`] ?? mod.tipo ?? "");
      else delete mod.tipo;
    }
    return dados;
  }

  /**
   * O texto de um campo: se continua igual ao do sistema, fica a chave de
   * tradução; só o que a mesa reescreveu é guardado como texto.
   */
  #texto(digitado, chavePadrao, atual) {
    if (digitado === undefined) return atual;
    const texto = String(digitado).trim();
    return chavePadrao && texto === loc(chavePadrao) ? chavePadrao : texto;
  }

  static #adicionarForma() {
    const { formas } = this.#capturar();
    let n = 1;
    while (formas[`forma${n}`]) n++;
    formas[`forma${n}`] = {
      label: loc("PYRO.ConfigFormas.FormaNova", { n }), circulo: 1,
      scalings: [{ nome: loc("PYRO.Scaling.Alcance"), base: 6, porIntencao: 0, faces: 0 }]
    };
    this.render();
  }

  static #removerForma(event, target) {
    const { formas } = this.#capturar();
    // As do sistema ficam: gestos e magias guardadas apontam para elas.
    if (!PYRO.formasMagiaPadrao[target.dataset.chave]) delete formas[target.dataset.chave];
    this.render();
  }

  static #adicionarNumero(event, target) {
    const { formas } = this.#capturar();
    formas[target.dataset.chave]?.scalings.push({ nome: "", base: 1, porIntencao: 1, faces: 0 });
    this.render();
  }

  static #removerNumero(event, target) {
    const { formas } = this.#capturar();
    formas[target.dataset.chave]?.scalings.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static #adicionarModificador() {
    const { modificadores } = this.#capturar();
    let n = 1;
    while (modificadores[`modificador${n}`]) n++;
    modificadores[`modificador${n}`] = {
      label: loc("PYRO.ConfigFormas.ModificadorNovo", { n }), dica: "", regra: "potente"
    };
    this.render();
  }

  static #removerModificador(event, target) {
    const { modificadores } = this.#capturar();
    delete modificadores[target.dataset.chave];
    this.render();
  }

  static async #restaurar() {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: loc("PYRO.Config.Restaurar") },
      content: `<p>${loc("PYRO.Config.RestaurarAviso")}</p>`
    });
    if (!ok) return;
    this.#dados = {
      formas: foundry.utils.deepClone(PYRO.formasMagiaPadrao),
      modificadores: foundry.utils.deepClone(PYRO.modificadoresMagiaPadrao)
    };
    this.render();
  }

  /**
   * Das formas do sistema grava só o que mudou (nome, círculo, números),
   * para o resto continuar acompanhando o sistema; das criadas, tudo.
   */
  static async #salvar() {
    const { formas, modificadores } = this.#capturar();
    const salvas = {};
    for (const [chave, forma] of Object.entries(formas)) {
      const padrao = PYRO.formasMagiaPadrao[chave];
      if (!padrao) {
        salvas[chave] = { label: forma.label, circulo: forma.circulo, scalings: forma.scalings };
        continue;
      }
      const mudou = {};
      if (forma.label !== padrao.label) mudou.label = forma.label;
      if (forma.circulo !== padrao.circulo) mudou.circulo = forma.circulo;
      const numeros = sc => (sc ?? []).map(s => [s.base, s.porIntencao, s.faces]);
      if (JSON.stringify(numeros(forma.scalings)) !== JSON.stringify(numeros(padrao.scalings))) {
        mudou.scalings = forma.scalings;
      }
      if (Object.keys(mudou).length) salvas[chave] = mudou;
    }
    await game.settings.set(SYSTEM_ID, "formasMagia", salvas);
    await game.settings.set(SYSTEM_ID, "modificadoresMagia", modificadores);
    ui.notifications.info(loc("PYRO.Config.Salvo"));
  }
}
