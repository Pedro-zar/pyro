import { caminho } from '../sistema.mjs';
import { htmlInventario, ativarInventario } from '../inventario-ui.mjs';
const { HandlebarsApplicationMixin } = foundry.applications.api;
export class RecipienteSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2) {
  static DEFAULT_OPTIONS = { classes: ['pyro', 'actor', 'recipiente'], position: { width: 760, height: 760 }, window: { resizable: true } };
  static PARTS = { inventario: { template: caminho('templates/actor/recipiente.hbs') } };
  async _prepareContext(options) { return { ...await super._prepareContext(options), inventarioHTML: htmlInventario(this.actor, this.inventarioOrganizar) }; }
  _onRender(context, options) { super._onRender(context, options); ativarInventario(this); }
}
