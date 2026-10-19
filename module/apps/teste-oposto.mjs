/**
 * Janela do pedido de teste oposto, aberta pelo mestre na ficha do Grupo.
 * Cada lado escolhe o ator, o teste (atributo ou perícia) e o que a cena
 * impõe (bônus, vantagens, desvantagens). O mestre não rola nada: o card do
 * pedido leva um botão por lado, e quem controla cada ator rola o seu (ver
 * teste-oposto.mjs).
 *
 * A janela fica aberta depois de pedir: numa cena de furtividade ou de
 * disputa o mestre costuma pedir de novo com outro par de atores.
 */
import { PYRO } from "../config.mjs";
import { caminho } from "../sistema.mjs";
import { LADOS, testesDoAtor, pedirTesteOposto } from "../teste-oposto.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const loc = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

const ATRIBUTO_PADRAO = `atr:${Object.keys(PYRO.atributos)[0]}`;

/** Os campos de um lado que a janela guarda entre um redesenho e outro. */
const ladoVazio = uuid => ({ uuid, teste: ATRIBUTO_PADRAO, bonus: 0, vantagem: 0, desvantagem: 0 });

export class TesteOpostoApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} [options]
   * @param {Actor[]} [options.membros] os membros do grupo, que vêm primeiro
   *   na lista de atores.
   */
  constructor({ membros = [], ...options } = {}) {
    super(options);
    this.membros = membros;
    const atores = this.#atores();
    this.estado = {
      a: ladoVazio(atores[0]?.uuid ?? ""),
      b: ladoVazio(atores[1]?.uuid ?? atores[0]?.uuid ?? ""),
      defensor: "b",
      privado: false
    };
  }

  static DEFAULT_OPTIONS = {
    id: "pyro-teste-oposto",
    classes: ["pyro", "teste-oposto"],
    tag: "form",
    position: { width: 620, height: "auto" },
    window: { title: "PYRO.Oposto.Titulo", resizable: true },
    form: { handler: TesteOpostoApp.#aoPedir, closeOnSubmit: false }
  };

  static PARTS = {
    form: { template: caminho("templates/apps/teste-oposto.hbs") }
  };

  /**
   * Quem pode rolar: os membros do grupo, depois os tokens da cena (um token
   * sem vínculo é outro ator, com a ficha dele) e por fim os atores do
   * mundo. Sem repetição.
   */
  #atores() {
    const vistos = new Set();
    const lista = [];
    const pode = a => a instanceof Actor && ["personagem", "npc"].includes(a.type);
    const somar = a => {
      if (!pode(a) || vistos.has(a.uuid)) return;
      vistos.add(a.uuid);
      lista.push(a);
    };
    this.membros.forEach(somar);
    (canvas?.tokens?.placeables ?? []).map(t => t.actor).forEach(somar);
    [...game.actors].sort((x, y) => x.name.localeCompare(y.name)).forEach(somar);
    return lista;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const atores = this.#atores();
    const lados = LADOS.map(chave => {
      const estado = this.estado[chave];
      const actor = atores.find(a => a.uuid === estado.uuid) ?? atores[0] ?? null;
      estado.uuid = actor?.uuid ?? "";
      const testes = testesDoAtor(actor);
      // Uma perícia do ator anterior não existe neste: volta para o atributo.
      const validos = [...testes.atributos, ...testes.pericias].map(t => t.valor);
      if (!validos.includes(estado.teste)) estado.teste = ATRIBUTO_PADRAO;
      const marcar = lista => lista.map(t => ({ ...t, marcado: t.valor === estado.teste }));
      return {
        chave,
        titulo: loc(`PYRO.Oposto.Lado.${chave}`),
        atores: atores.map(a => ({ uuid: a.uuid, nome: a.name, marcado: a.uuid === estado.uuid })),
        testes: { atributos: marcar(testes.atributos), pericias: marcar(testes.pericias) },
        estado
      };
    });
    return Object.assign(context, {
      lados,
      semAtores: atores.length === 0,
      defensores: ["b", "a", ""].map(valor => ({
        valor, nome: loc(`PYRO.Oposto.Defensor.${valor || "nenhum"}`), marcado: valor === this.estado.defensor
      })),
      privado: this.estado.privado
    });
  }

  /** Guarda o que está nos campos, para sobreviver ao redesenho. */
  #lerFormulario() {
    if (!this.element) return;
    const dados = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object);
    for (const l of LADOS) {
      const lido = dados[l] ?? {};
      this.estado[l] = {
        ...this.estado[l],
        ...lido,
        bonus: Number(lido.bonus) || 0,
        vantagem: Math.max(0, Number(lido.vantagem) || 0),
        desvantagem: Math.max(0, Number(lido.desvantagem) || 0)
      };
    }
    this.estado.defensor = ["a", "b"].includes(dados.defensor) ? dados.defensor : "";
    this.estado.privado = !!dados.privado;
  }

  /*
   * No primeiro desenho só: o elemento da janela sobrevive aos redesenhos, e
   * um ouvinte por render empilharia leituras repetidas.
   */
  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    // Trocar o ator muda a lista de perícias; o resto só precisa ser guardado.
    this.element.addEventListener("change", evento => {
      this.#lerFormulario();
      if (evento.target.matches("[data-redesenha]")) this.render();
    });
  }

  static async #aoPedir() {
    if (!game.user.isGM) return;
    this.#lerFormulario();
    const lados = {};
    // Achado na mesma lista do select: o ator de um token sem vínculo vive
    // dentro da cena, e é ele que tem a ficha certa.
    const atores = this.#atores();
    for (const l of LADOS) {
      const { uuid, ...campos } = this.estado[l];
      const actor = atores.find(a => a.uuid === uuid);
      if (!actor) return ui.notifications.warn(loc("PYRO.Oposto.EscolhaAtores"));
      lados[l] = { actor, ...campos };
    }
    if (lados.a.actor === lados.b.actor) return ui.notifications.warn(loc("PYRO.Oposto.MesmoAtor"));
    return pedirTesteOposto(lados, { defensor: this.estado.defensor, privado: this.estado.privado });
  }
}
