import { PYRO } from "../config.mjs";
import { SYSTEM_ID, caminho } from "../sistema.mjs";
import { loc } from "../ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Tabela de elementos (só para o mestre): dados de dano, tipo, grupo de
 * afinidade, conjuntos e o texto de efeito de cada um, e as combinações que
 * os conjuntos geram.
 *
 * O arquivo se chama config-magia (e não config-elementos) porque atualizar
 * o sistema não apaga arquivos: um `config-magia.mjs` órfão no disco seria
 * pior que um nome menos preciso.
 */
export class ConfigElementosApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pyro-config-elementos",
    classes: ["pyro", "config-magia"],
    tag: "form",
    position: { width: 760, height: 720 },
    window: { title: "PYRO.Config.Nome", resizable: true },
    form: { handler: ConfigElementosApp.#salvar, closeOnSubmit: true },
    actions: {
      adicionarElemento: ConfigElementosApp.#adicionarElemento,
      removerElemento: ConfigElementosApp.#removerElemento,
      adicionarConjunto: ConfigElementosApp.#adicionarConjunto,
      removerConjunto: ConfigElementosApp.#removerConjunto,
      adicionarCombinacao: ConfigElementosApp.#adicionarCombinacao,
      removerCombinacao: ConfigElementosApp.#removerCombinacao,
      restaurar: ConfigElementosApp.#restaurar
    }
  };

  static PARTS = {
    form: { template: caminho("templates/apps/config-magia.hbs") }
  };

  /** Cópia de trabalho: só grava no submit. */
  #dados = null;

  #carregar() {
    this.#dados ??= {
      // Só os escritos à mão: as combinações que viraram elemento são
      // editadas na tabela delas.
      elementos: foundry.utils.deepClone(PYRO.elementosBase()),
      conjuntos: foundry.utils.deepClone(PYRO.conjuntos),
      combinacoes: foundry.utils.deepClone(PYRO.combinacoes)
    };
    return this.#dados;
  }

  /**
   * As linhas da tabela de combinações: as que os conjuntos geram, mais as
   * criadas à mão, só as que têm todos os elementos ainda existindo.
   */
  #linhasDeCombinacao({ elementos, conjuntos, combinacoes }) {
    const automaticas = new Set(PYRO.combinacoesDosConjuntos(elementos, conjuntos));
    const manuais = Object.keys(combinacoes).filter(chave => !automaticas.has(chave)
      && PYRO.componentesDaCombinacao(chave).length >= 2
      && PYRO.componentesDaCombinacao(chave).every(c => elementos[c]));
    return [...automaticas, ...manuais.sort()].map(chave => ({
      chave,
      automatica: automaticas.has(chave),
      ...PYRO.combinacaoVazia(),
      ...(combinacoes[chave] ?? {})
    }));
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const dados = this.#carregar();

    context.conjuntos = Object.entries(dados.conjuntos).map(([chave, v]) => ({ chave, label: loc(v.label) }));
    context.elementos = Object.entries(dados.elementos).map(([chave, v]) => ({
      chave, ...v,
      label: loc(v.label),
      efeito: loc(v.efeito ?? ""),
      conjuntos: context.conjuntos.map(c => ({ ...c, marcado: (v.conjuntos ?? []).includes(c.chave) }))
    }));
    context.combinacoes = this.#linhasDeCombinacao(dados).map(linha => ({
      ...linha,
      label: loc(linha.label ?? ""),
      efeito: loc(linha.efeito ?? ""),
      componentes: PYRO.componentesDaCombinacao(linha.chave)
        .map(c => loc(dados.elementos[c].label)).join(" + ")
    }));
    context.tiposDano = {
      "": loc("PYRO.Config.SemDano"),
      ...Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, v]) => [k, loc(v.label)])),
      cura: loc("PYRO.Dano.cura"),
      curaVida: loc("PYRO.Dano.curaVida"),
      indefinido: loc("PYRO.Dano.indefinido")
    };
    return context;
  }

  /* ---------------------------------------------------------------------- */

  /** Lê o formulário na cópia de trabalho antes de re-renderizar. */
  #capturar() {
    // FormDataExtended.object já vem expandido em objetos aninhados; achatar
    // devolve as chaves "elemento.fogo.base" usadas abaixo.
    const lido = foundry.utils.flattenObject(
      new foundry.applications.ux.FormDataExtended(this.element).object
    );
    const dados = this.#carregar();
    const numero = (chave, atual) => Number(lido[chave] ?? atual) || 0;

    for (const [chave, conjunto] of Object.entries(dados.conjuntos)) {
      conjunto.label = lido[`conjunto.${chave}.label`] ?? conjunto.label;
    }
    for (const [chave, elemento] of Object.entries(dados.elementos)) {
      const p = `elemento.${chave}`;
      elemento.label = lido[`${p}.label`] ?? elemento.label;
      elemento.grupo = lido[`${p}.grupo`] ?? elemento.grupo;
      elemento.tipoDano = lido[`${p}.tipoDano`] ?? elemento.tipoDano;
      elemento.base = numero(`${p}.base`, elemento.base);
      elemento.porIntencao = numero(`${p}.porIntencao`, elemento.porIntencao);
      elemento.faces = numero(`${p}.faces`, elemento.faces);
      elemento.efeito = lido[`${p}.efeito`] ?? elemento.efeito;
      elemento.subjulgar = !!lido[`${p}.subjulgar`];
      elemento.naoInicial = !!lido[`${p}.naoInicial`];
      elemento.conjuntos = Object.keys(dados.conjuntos).filter(c => !!lido[`${p}.conjuntos.${c}`]);
    }
    // Só as linhas que estavam na tela: as outras ficam como estavam.
    for (const linha of this.#linhasNaTela ?? []) {
      const p = `combinacao.${linha}`;
      if (lido[`${p}.label`] === undefined) continue;
      const atual = { ...PYRO.combinacaoVazia(), ...(dados.combinacoes[linha] ?? {}) };
      dados.combinacoes[linha] = {
        label: String(lido[`${p}.label`] ?? "").trim(),
        tipoDano: lido[`${p}.tipoDano`] ?? atual.tipoDano,
        base: numero(`${p}.base`, atual.base),
        porIntencao: numero(`${p}.porIntencao`, atual.porIntencao),
        faces: numero(`${p}.faces`, atual.faces),
        efeito: lido[`${p}.efeito`] ?? atual.efeito,
        restrita: !!lido[`${p}.restrita`]
      };
    }
    return dados;
  }

  /** As chaves das combinações desenhadas no último render. */
  #linhasNaTela = null;

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.#linhasNaTela = (context.combinacoes ?? []).map(c => c.chave);
  }

  static #adicionarElemento() {
    const { elementos } = this.#capturar();
    let n = Object.keys(elementos).length + 1;
    while (elementos[`elemento${n}`]) n++;
    elementos[`elemento${n}`] = {
      label: `elemento${n}`, grupo: `elemento${n}`, conjuntos: [], tipoDano: "impacto",
      base: 1, porIntencao: 1, faces: 6, efeito: "", subjulgar: false
    };
    this.render();
  }

  static #removerElemento(event, target) {
    const { elementos } = this.#capturar();
    delete elementos[target.dataset.chave];
    this.render();
  }

  static #adicionarConjunto() {
    const { conjuntos } = this.#capturar();
    let n = Object.keys(conjuntos).length + 1;
    while (conjuntos[`conjunto${n}`]) n++;
    conjuntos[`conjunto${n}`] = { label: loc("PYRO.Config.ConjuntoNovo", { n }) };
    this.render();
  }

  static #removerConjunto(event, target) {
    const { conjuntos } = this.#capturar();
    delete conjuntos[target.dataset.chave];
    this.render();
  }

  /** Combinação à mão, para as de 4 elementos ou mais (ou fora de conjunto). */
  static #adicionarCombinacao() {
    const dados = this.#capturar();
    const marcados = [...this.element.querySelectorAll("[data-nova-combinacao]:checked")]
      .map(caixa => caixa.value).filter(chave => dados.elementos[chave]);
    if (marcados.length < 2) return ui.notifications.warn(loc("PYRO.Config.CombinacaoMinimo"));
    const chave = PYRO.chaveDaCombinacao(marcados);
    dados.combinacoes[chave] ??= PYRO.combinacaoVazia();
    this.render();
  }

  static #removerCombinacao(event, target) {
    const { combinacoes } = this.#capturar();
    delete combinacoes[target.dataset.chave];
    this.render();
  }

  static async #restaurar() {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: loc("PYRO.Config.Restaurar") },
      content: `<p>${loc("PYRO.Config.RestaurarAviso")}</p>`
    });
    if (!ok) return;
    this.#dados = {
      elementos: foundry.utils.deepClone(PYRO.elementosPadrao),
      conjuntos: foundry.utils.deepClone(PYRO.conjuntosPadrao),
      combinacoes: foundry.utils.deepClone(PYRO.combinacoesPadrao)
    };
    this.render();
  }

  static async #salvar() {
    const dados = this.#capturar();
    const linhas = this.#linhasDeCombinacao(dados);
    /*
     * Das combinações ficam as escritas, as criadas à mão e as que o sistema
     * já traz com nome — estas mesmo em branco, senão o nome apagado
     * voltaria no próximo carregamento.
     */
    const escrita = c => !!(c.label || c.tipoDano || c.base || c.porIntencao || c.faces || c.efeito || c.restrita);
    const combinacoes = Object.fromEntries(linhas
      .filter(l => escrita(l) || !l.automatica || PYRO.combinacoesPadrao[l.chave])
      .map(({ chave, automatica, ...campos }) => [chave, campos]));
    await game.settings.set(SYSTEM_ID, "elementos", dados.elementos);
    await game.settings.set(SYSTEM_ID, "conjuntos", dados.conjuntos);
    await game.settings.set(SYSTEM_ID, "combinacoes", combinacoes);
    ui.notifications.info(loc("PYRO.Config.Salvo"));
  }
}
