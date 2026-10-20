/**
 * Combate por turnos de equipe (SRD 5.1). O rastreador do Foundry continua
 * sendo o mesmo, mas o "turno" passa a ser da equipe inteira:
 *
 *   Começar o combate abre a janela em que o mestre separa as equipes e diz
 *   quem começa. A iniciativa vira só a ordem das equipes (ver equipes.mjs).
 *   Próximo turno passa a vez para a outra equipe, ou fica com a mesma quando
 *   a outra já gastou todas as ações da rodada. Quando nenhuma das duas tem
 *   ação, a rodada vira.
 *   Próxima rodada vira a rodada na hora, para o mestre encerrar uma rodada em
 *   que ninguém quer gastar o que sobrou.
 *
 * Só o mestre passa o turno: as flags do combate são dele, e o turno de
 * equipe não pertence a nenhum jogador sozinho.
 */
import { PYRO } from "../config.mjs";
import { esc } from "../ui.mjs";
import { SYSTEM_ID, flagsDe } from "../sistema.mjs";
import {
  EQUIPES, outraEquipe, equipePadrao, equipeDoCombatente, estadoDosTurnos, membrosDaEquipe,
  iniciativaDaEquipe, indiceDaEquipe
} from "../equipes.mjs";
import { economiaDoAtor, gastoDaEquipeNoTurno } from "../economia.mjs";

const loc = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Alguém da equipe ainda tem ação nesta rodada? */
export function equipeTemAcoes(combate, equipe) {
  return membrosDaEquipe(combate, equipe)
    .some(actor => (economiaDoAtor(actor).acoes?.restamNaRodada ?? 0) > 0);
}

/**
 * Janela do começo do combate: a equipe de cada combatente e quem começa.
 * Os jogadores começam, a não ser que estejam surpreendidos (SRD 5.1).
 * @returns {Promise<{equipes: object, primeira: string}|null>}
 */
async function janelaDeEquipes(combate) {
  const opcoes = valor => EQUIPES.map(e =>
    `<option value="${e}"${e === valor ? " selected" : ""}>${loc(`PYRO.Equipes.${e}`)}</option>`).join("");
  const linhas = combate.combatants.contents
    .sort((x, y) => (x.name ?? "").localeCompare(y.name ?? ""))
    .map(c => `<div class="form-group"><label>${esc(c.name)}</label>
      <select name="equipe.${c.id}">${opcoes(equipeDoCombatente(combate, c))}</select></div>`)
    .join("");
  const resposta = await foundry.applications.api.DialogV2.prompt({
    window: { title: loc("PYRO.Equipes.Titulo") },
    content: `<p class="hint">${loc("PYRO.Equipes.Dica")}</p>${linhas}
      <div class="form-group"><label>${loc("PYRO.Equipes.Surpresa")}</label>
        <input type="checkbox" name="surpresa"></div>`,
    ok: {
      label: loc("PYRO.Equipes.Comecar"),
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    },
    rejectClose: false
  });
  if (!resposta) return null;
  const dados = foundry.utils.expandObject(resposta);
  const equipes = {};
  for (const c of combate.combatants) {
    const escolhida = dados.equipe?.[c.id];
    equipes[c.id] = EQUIPES.includes(escolhida) ? escolhida : equipePadrao(c);
  }
  return { equipes, primeira: dados.surpresa ? "b" : "a" };
}

export class PyroCombat extends Combat {
  /** @override */
  async startCombat() {
    if (!game.user.isGM) return this;
    const escolha = await janelaDeEquipes(this);
    if (!escolha) return this;
    const { equipes, primeira } = escolha;
    await this.update({
      [`flags.${SYSTEM_ID}.equipes`]: equipes,
      [`flags.${SYSTEM_ID}.turnos`]: {
        daVez: primeira, numero: 1, primeira,
        inicio: { a: primeira === "a" ? 1 : 0, b: primeira === "b" ? 1 : 0 }
      }
    });
    // A equipe que começa fica no topo, e o turno 0 do Foundry é dela.
    await this.#ordenarEquipes();
    return super.startCombat();
  }

  /** A iniciativa de cada combatente volta a ser a ordem da equipe dele. */
  async #ordenarEquipes() {
    const { primeira } = estadoDosTurnos(this);
    const mudancas = this.combatants.contents
      .map(c => ({ _id: c.id, initiative: iniciativaDaEquipe(equipeDoCombatente(this, c), primeira) }))
      .filter(m => this.combatants.get(m._id)?.initiative !== m.initiative);
    if (mudancas.length) await this.updateEmbeddedDocuments("Combatant", mudancas);
  }

  /** Iniciativa não se rola com turnos de equipe: o botão só reordena as equipes. */
  async rollInitiative() {
    if (game.user.isGM) await this.#ordenarEquipes();
    return this;
  }

  async rollAll() {
    return this.rollInitiative();
  }

  async rollNPC() {
    return this.rollInitiative();
  }

  /**
   * A próxima equipe a agir: a outra, se ela ainda tem ação na rodada; a
   * mesma, se só ela tem; null quando as duas zeraram e a rodada vira.
   */
  proximaEquipe() {
    const { daVez } = estadoDosTurnos(this);
    const outra = outraEquipe(daVez);
    if (equipeTemAcoes(this, outra)) return outra;
    if (equipeTemAcoes(this, daVez)) return daVez;
    return null;
  }

  /** Os dados de um turno de equipe novo começando, para o update. */
  #comecarTurno(equipe, extra = {}) {
    const estado = estadoDosTurnos(this);
    const numero = estado.numero + 1;
    return {
      ...extra,
      turn: indiceDaEquipe(this, equipe),
      [`flags.${SYSTEM_ID}.turnos`]: {
        ...estado, daVez: equipe, numero,
        // O início do turno é a fase de recarga das reações da equipe.
        inicio: { ...estado.inicio, [equipe]: numero }
      }
    };
  }

  /** @override */
  async nextTurn() {
    if (!game.user.isGM) {
      ui.notifications.warn(loc("PYRO.Equipes.SoMestre"));
      return this;
    }
    const proxima = this.proximaEquipe();
    if (!proxima) return this.nextRound();
    const updateData = this.#comecarTurno(proxima, { round: this.round });
    const updateOptions = { direction: 1, worldTime: { delta: PYRO.SEGUNDOS_POR_TURNO } };
    Hooks.callAll("combatTurn", this, updateData, updateOptions);
    await this.update(updateData, updateOptions);
    return this;
  }

  /**
   * A rodada nova continua a alternância: começa a equipe que não agiu no
   * último turno, a não ser que ela não tenha ninguém.
   * @override
   */
  async nextRound() {
    if (!game.user.isGM) {
      ui.notifications.warn(loc("PYRO.Equipes.SoMestre"));
      return this;
    }
    const { daVez } = estadoDosTurnos(this);
    const outra = outraEquipe(daVez);
    const comeca = membrosDaEquipe(this, outra).length ? outra : daVez;
    const updateData = this.#comecarTurno(comeca, { round: this.round + 1 });
    const updateOptions = { direction: 1, worldTime: { delta: PYRO.SEGUNDOS_POR_TURNO } };
    Hooks.callAll("combatRound", this, updateData, updateOptions);
    await this.update(updateData, updateOptions);
    return this;
  }

  /**
   * Volta a vez para a outra equipe sem devolver tempo nem ações: é a
   * correção de um clique a mais. O número do turno desce, e o relógio não
   * conta isso como turno passando.
   * @override
   */
  async previousTurn() {
    if (!game.user.isGM) return this;
    const estado = estadoDosTurnos(this);
    if (estado.numero <= 1) return this;
    const anterior = outraEquipe(estado.daVez);
    await this.update({
      turn: indiceDaEquipe(this, anterior),
      [`flags.${SYSTEM_ID}.turnos`]: { ...estado, daVez: anterior, numero: estado.numero - 1 }
    }, { direction: -1 });
    return this;
  }

  /** Troca um combatente de equipe no meio da luta, e mantém a vez onde estava. */
  async trocarEquipe(combatenteId) {
    if (!game.user.isGM) return;
    const combatente = this.combatants.get(combatenteId);
    if (!combatente) return;
    const nova = outraEquipe(equipeDoCombatente(this, combatente));
    await this.update({ [`flags.${SYSTEM_ID}.equipes.${combatenteId}`]: nova });
    await this.#ordenarEquipes();
    if (this.started) await this.update({ turn: indiceDaEquipe(this, estadoDosTurnos(this).daVez) });
  }
}

/**
 * O rastreador mostra a equipe da vez, o que ela já gastou no turno e a
 * equipe de cada combatente. Para o mestre, a etiqueta da equipe troca o
 * combatente de lado.
 */
function marcarRastreador(app, html) {
  const raiz = html instanceof HTMLElement ? html : html?.[0];
  const combate = app?.viewed ?? game.combat;
  if (!raiz || !(combate instanceof PyroCombat) || !combate.started) return;
  const { daVez, numero } = estadoDosTurnos(combate);
  const gasto = gastoDaEquipeNoTurno(combate, daVez);
  const semAcoes = !equipeTemAcoes(combate, daVez);

  for (const linha of raiz.querySelectorAll("[data-combatant-id]")) {
    const combatente = combate.combatants.get(linha.dataset.combatantId);
    if (!combatente) continue;
    const equipe = equipeDoCombatente(combate, combatente);
    linha.classList.add("pyro-rastreador", `pyro-equipe-${equipe}`);
    if (equipe === daVez) linha.classList.add("pyro-equipe-da-vez");
    const nome = linha.querySelector(".token-name, .name, h4") ?? linha;
    if (nome.querySelector(".pyro-etiqueta-equipe")) continue;
    const etiqueta = document.createElement(game.user.isGM ? "button" : "span");
    etiqueta.className = "pyro-rastreador pyro-etiqueta-equipe";
    etiqueta.textContent = loc(`PYRO.Equipes.Curta.${equipe}`);
    if (game.user.isGM) {
      etiqueta.type = "button";
      etiqueta.title = loc("PYRO.Equipes.Trocar");
      etiqueta.addEventListener("click", evento => {
        evento.stopPropagation();
        combate.trocarEquipe(combatente.id);
      });
    }
    nome.append(etiqueta);
  }

  const lista = raiz.querySelector("ol.combat-tracker, .combat-tracker, ol");
  if (!lista || raiz.querySelector(".pyro-equipe-vez")) return;
  const faixa = document.createElement("div");
  faixa.className = `pyro-rastreador pyro-equipe-vez pyro-equipe-${daVez}`;
  faixa.innerHTML = `<strong>${loc("PYRO.Equipes.Vez", { equipe: loc(`PYRO.Equipes.${daVez}`), n: numero })}</strong>
    <span class="numero">${loc("PYRO.Equipes.Gasto", { n: gasto, max: PYRO.ACOES_POR_TURNO_DE_EQUIPE })}</span>
    ${semAcoes ? `<span class="pyro-nota">${loc("PYRO.Equipes.SemAcoes")}</span>` : ""}`;
  lista.before(faixa);
}

/**
 * Liga o combate por equipes. Quem entra no combate já começado ganha a
 * iniciativa da equipe dele, senão ficaria no fim da lista sem grupo.
 */
export function registrarCombate() {
  CONFIG.Combat.documentClass = PyroCombat;
  Hooks.on("renderCombatTracker", marcarRastreador);
  Hooks.on("createCombatant", async combatente => {
    const combate = combatente.parent;
    if (!game.user.isGM || !(combate instanceof PyroCombat) || !combate.started) return;
    const { primeira } = estadoDosTurnos(combate);
    const equipe = equipeDoCombatente(combate, combatente);
    await combatente.update({ initiative: iniciativaDaEquipe(equipe, primeira) });
    if (!flagsDe(combate)?.equipes?.[combatente.id]) {
      await combate.update({ [`flags.${SYSTEM_ID}.equipes.${combatente.id}`]: equipe });
    }
  });
}
