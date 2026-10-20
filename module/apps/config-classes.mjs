/**
 * Classes de arma (só para o mestre): a lista que a especificidade Tipo das
 * técnicas usa (SRD 9.3). Uma classe por linha. A chave de cada uma sai do
 * nome, então renomear "Lanças" para "Lanças e piques" cria outra classe, e
 * as armas que tinham a antiga precisam ser marcadas de novo.
 */
import { PYRO } from "../config.mjs";
import { SYSTEM_ID, caminho } from "../sistema.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class ConfigClassesApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pyro-config-classes",
    classes: ["pyro", "config-magia", "config-classes"],
    tag: "form",
    position: { width: 420, height: "auto" },
    window: { title: "PYRO.ClassesArma.Nome", resizable: true },
    form: { handler: ConfigClassesApp.#salvar, closeOnSubmit: true },
    actions: { restaurar: ConfigClassesApp.#restaurar }
  };

  static PARTS = {
    form: { template: caminho("templates/apps/config-classes.hbs") }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.texto = Object.values(PYRO.classesArma).join("\n");
    return context;
  }

  /** As linhas do texto viram { chave: nome }, sem linha vazia nem repetida. */
  static lerLista(texto) {
    const lista = {};
    for (const linha of String(texto ?? "").split(/\r?\n/)) {
      const nome = linha.trim();
      const chave = PYRO.chaveDaClasse(nome);
      if (nome && chave && !lista[chave]) lista[chave] = nome;
    }
    return lista;
  }

  static async #salvar(event, form, formData) {
    await game.settings.set(SYSTEM_ID, "classesArma", ConfigClassesApp.lerLista(formData.object.classes));
    ui.notifications.info(game.i18n.localize("PYRO.Config.Salvo"));
  }

  static #restaurar() {
    const campo = this.element.querySelector("[name=classes]");
    if (campo) campo.value = Object.values(PYRO.classesArmaPadrao).join("\n");
  }
}
