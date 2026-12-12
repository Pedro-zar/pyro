import { PYRO } from "../config.mjs";
import { SYSTEM_ID, caminho } from "../sistema.mjs";
import { loc } from "../ui.mjs";
import { energiaDaCondensacao } from "../cultivo-regras.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Cultivo do feiticeiro (só para o mestre): a energia e o ND de cada nível
 * de Condensação de QI, o ND de cultivar em cada estágio, o que cada pilar
 * vale e a habilidade que libera os níveis perdidos.
 *
 * Os benefícios de cada nível são regra e ficam só à vista. Nível com
 * energia 0 ainda não foi definido: ninguém consegue rompê-lo.
 */
export class ConfigCultivoApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pyro-config-cultivo",
    classes: ["pyro", "config-magia"],
    tag: "form",
    position: { width: 720, height: 720 },
    window: { title: "PYRO.ConfigCultivo.Nome", resizable: true },
    form: { handler: ConfigCultivoApp.#salvar, closeOnSubmit: true },
    actions: { restaurar: ConfigCultivoApp.#restaurar }
  };

  static PARTS = {
    form: { template: caminho("templates/apps/config-cultivo.hbs") }
  };

  /** Cópia de trabalho: só grava no submit. */
  #dados = null;

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const tabela = this.#dados ??= foundry.utils.deepClone(PYRO.cultivo);
    // A energia total de cada nível sai da tabela que está na tela.
    const antes = PYRO.cultivo;
    PYRO.cultivo = tabela;
    try {
      context.niveis = tabela.niveis.map((n, i) => ({
        ...n, i, nivel: i + 1,
        energiaTotal: energiaDaCondensacao(i + 1),
        beneficio: loc(`PYRO.Cultivo.Beneficio.${i + 1}`)
      }));
    } finally { PYRO.cultivo = antes; }
    context.habilidadePerdida = tabela.habilidadePerdida;
    context.estagios = Object.entries(tabela.estagios)
      .map(([chave, e]) => ({ chave, label: loc(e.label), ndCultivar: e.ndCultivar }));
    context.pilares = tabela.pilares.valores
      .map((valor, i) => ({ i, valor, label: loc(`PYRO.Cultivo.Pilar.${i}`) }));
    return context;
  }

  #capturar() {
    const lido = new foundry.applications.ux.FormDataExtended(this.element).object;
    return PYRO.montarCultivo(foundry.utils.expandObject(lido));
  }

  static async #restaurar() {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: loc("PYRO.Config.Restaurar") },
      content: `<p>${loc("PYRO.Config.RestaurarAviso")}</p>`
    });
    if (!ok) return;
    this.#dados = foundry.utils.deepClone(PYRO.cultivoPadrao);
    this.render();
  }

  /** Grava só o que é da mesa: os benefícios dos níveis continuam do sistema. */
  static async #salvar() {
    const tabela = this.#capturar();
    await game.settings.set(SYSTEM_ID, "cultivo", {
      habilidadePerdida: tabela.habilidadePerdida.trim(),
      estagios: Object.fromEntries(Object.entries(tabela.estagios)
        .map(([chave, e]) => [chave, { ndCultivar: e.ndCultivar }])),
      niveis: tabela.niveis.map(n => ({ energia: n.energia, nd: n.nd })),
      pilares: { valores: tabela.pilares.valores }
    });
    ui.notifications.info(loc("PYRO.Config.Salvo"));
  }
}
