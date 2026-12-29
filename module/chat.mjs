/**
 * Chat do PYRO: menu de contexto das mensagens, o rodapé dos cards do sistema
 * — fichas de dano por tipo e botões de aplicar dano/cura direto no card — e
 * os botões que agem sobre a rolagem já feita (contar uso, Sorte).
 * Menu e rodapé aplicam a mesma coisa; o rodapé é o caminho principal.
 */

import { PYRO } from "./config.mjs";
import { dadosDoEfeitoAplicado, variaveisDaMensagem } from "./efeitos.mjs";
import { esc, loc } from "./ui.mjs";
import { SYSTEM_ID, flagsDe, flagsDoSistema } from "./sistema.mjs";
import { registrarUso } from "./progressao.mjs";
import { prepararBotaoDescanso } from "./descanso.mjs";
import { danosParaReagir } from "./reacao.mjs";
import { regiaoDoGolpe } from "./armadura.mjs";
import { prepararBotoesDeEnsino } from "./aprendizado.mjs";
import { prepararBotoesDoOposto, aoCriarMensagemOposto } from "./teste-oposto.mjs";

/** A janela de ações de descanso, importada na hora (ela importa este arquivo). */
async function abrirDescanso(dados) {
  const { DescansoApp } = await import("./apps/descanso.mjs");
  return new DescansoApp(dados).render(true);
}
import { combateDoAtor } from "./economia.mjs";
import {
  aplicarQueimando, aplicarSangramento, aplicarMolhado, aplicarFriagem, aplicarAtordoado,
  efeitoComPrazo, pilhasDe
} from "./condicoes.mjs";

/** Linha de sucesso ou falha contra um ND, nos cards de teste. */
export function htmlResultadoND(sucesso) {
  return `<p class="pyro-resultado ${sucesso ? "sucesso" : "falha"}">
    ${game.i18n.localize(sucesso ? "PYRO.Chat.Sucesso" : "PYRO.Chat.Falha")}</p>`;
}

/** Card de pool zerada por desvantagens. */
export function htmlFalhaAutomatica() {
  return `<p class="pyro-falha-auto">${game.i18n.localize("PYRO.Chat.FalhaAutomatica")}</p>`;
}

/**
 * Botão de Sorte (SRD Atributos): por 1 ponto de Força de Vontade, re-rola os
 * dados escolhidos de uma rolagem recém feita. Só entra em card que tenha
 * dados para re-rolar; quem não tem ponto vê o aviso ao clicar, e não um
 * botão que some — a regra existe mesmo quando o personagem não pode pagá-la.
 */
export function htmlBotaoSorte() {
  return `<div class="pyro-sorte-linha">
    <button type="button" class="pyro-sorte">
      <i class="fa-solid fa-clover"></i> ${game.i18n.localize("PYRO.Vontade.Sorte")}
    </button>
  </div>`;
}

/**
 * Atores alvo da aplicação: tokens selecionados, ou o personagem do usuário.
 * Dois tokens do mesmo ator vinculado são a mesma pessoa — sem tirar o repetido
 * o dano cairia duas vezes sobre ela.
 */
function alvos() {
  const selecionados = canvas.tokens?.controlled?.map(t => t.actor).filter(Boolean) ?? [];
  if (selecionados.length) {
    const vistos = new Set();
    return selecionados.filter(a => {
      if (vistos.has(a.uuid)) return false;
      vistos.add(a.uuid);
      return true;
    });
  }
  return game.user.character ? [game.user.character] : [];
}

/** Quem conjurou a magia daquele card, para os efeitos que voltam ao próprio. */
/**
 * Quem o clique atinge quando o card fala de um alvo marcado: os tokens
 * marcados, e só sem nenhum é que a seleção decide.
 */
function alvosMarcados() {
  const marcados = [...(game.user.targets ?? [])].map(t => t.actor).filter(Boolean);
  if (!marcados.length) return alvos();
  const vistos = new Set();
  return marcados.filter(a => {
    if (vistos.has(a.uuid)) return false;
    vistos.add(a.uuid);
    return true;
  });
}

function conjurador(message) {
  const speaker = message?.speaker;
  const token = speaker?.token ? canvas.tokens?.get(speaker.token)?.actor : null;
  return token ?? (speaker?.actor ? game.actors.get(speaker.actor) : null);
}

/** Mensagem a partir do elemento da lista (aceita HTMLElement ou jQuery). */
function mensagemDe(li) {
  const el = li instanceof HTMLElement ? li : li?.[0];
  const id = el?.dataset?.messageId ?? li?.data?.("messageId");
  return game.messages.get(id);
}

/**
 * Totais da mensagem. Cards do sistema gravam o dano separado por tipo (pra
 * defesa ser descontada parcela a parcela) e a cura à parte. Mensagens simples
 * caem na soma das rolagens, sem tipo — nesse caso não há defesa a aplicar.
 */
function totais(message) {
  const flags = flagsDe(message);
  if (flags?.danos || flags?.cura !== undefined) {
    return {
      danos: flags.danos ?? [],
      cura: flags.cura ?? 0,
      // A cura que vai para a Vida, e não para a Guarda.
      curaVida: flags.curaVida ?? 0,
      // Onde o golpe pegou, e se ele passa por cima de toda defesa (queda).
      regiao: regiaoDoGolpe(flags.parteDoGolpe),
      ignoraDefesa: flags.ignoraDefesa === true,
      // Arma que ignora a Guarda: o que passa vai direto para a Vida.
      ignoraGuarda: flags.ignoraGuarda === true,
      // Um recurso que o item devolve (estamina, energia): { recurso, total }.
      recupera: flags.recupera ?? null,
      // Qual recurso o dano mental drena foi decidido por quem atacou, e vem
      // no card (SRD §6). Sem declaração, a mana.
      recursoMental: flags.recursoMental ?? "mana"
    };
  }
  const soma = (message?.rolls ?? []).reduce((t, r) => t + (r.total ?? 0), 0);
  // Rolagem solta: o mesmo número serve para curar a Guarda ou a Vida.
  return { danos: [{ tipo: "", total: soma }], cura: soma, curaVida: soma, recursoMental: "mana",
    regiao: PYRO.armadura.regiaoPadrao, ignoraDefesa: false, ignoraGuarda: false };
}

function temRolagem(li) {
  const msg = mensagemDe(li);
  return !!msg && ((msg.rolls?.length > 0) || !!flagsDe(msg));
}

/** Aplica em todos os alvos e resume num único aviso. */
async function aplicarEm(msg, tipo, multiplicador = 1) {
  if (!msg) return;
  const { danos, cura, curaVida, recupera, recursoMental, regiao, ignoraDefesa, ignoraGuarda } = totais(msg);
  const destinos = alvos();

  if (!destinos.length) {
    return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemAlvoSelecionado"));
  }

  const resumos = [];
  for (const actor of destinos) {
    if (!actor.isOwner) {
      ui.notifications.warn(game.i18n.format("PYRO.Avisos.SemPermissao", { nome: actor.name }));
      continue;
    }
    const somaBruta = danos.reduce((soma, d) => soma + d.total, 0);
    if (tipo === "cura") resumos.push(await actor.aplicarCura(cura * multiplicador));
    else if (tipo === "curaVida") resumos.push(await actor.aplicarCura(curaVida * multiplicador, { em: "vida" }));
    else if (tipo === "recurso") {
      if (recupera) resumos.push(await actor.aplicarRecurso(recupera.recurso, recupera.total * multiplicador));
    }
    else if (tipo === "estamina") resumos.push(await actor.aplicarEstamina(somaBruta * multiplicador));
    else if (tipo === "mental") {
      resumos.push(await actor.aplicarDano(danos, { multiplicador, mental: true, recursoMental }));
    }
    else if (tipo === "cheio") {
      resumos.push(await actor.aplicarDano(danos, { multiplicador, ignorarDefesa: true, recursoMental, ignorarGuarda: ignoraGuarda }));
    }
    else resumos.push(await actor.aplicarDano(danos, { multiplicador, recursoMental, regiao, ignorarDefesa: ignoraDefesa, ignorarGuarda: ignoraGuarda }));
  }
  if (resumos.length) ui.notifications.info(resumos.join(" · "));
}

async function aplicar(li, tipo, multiplicador = 1) {
  return aplicarEm(mensagemDe(li), tipo, multiplicador);
}

/** Itens do menu, na ordem em que aparecem. */
function opcoes() {
  return [
    {
      name: "PYRO.Chat.AplicarDano",
      icon: '<i class="fa-solid fa-heart-crack"></i>',
      condition: temRolagem,
      callback: li => aplicar(li, "dano", 1)
    },
    {
      name: "PYRO.Chat.AplicarMetade",
      icon: '<i class="fa-solid fa-heart-crack"></i>',
      condition: temRolagem,
      callback: li => aplicar(li, "dano", 0.5)
    },
    {
      name: "PYRO.Chat.AplicarDobro",
      icon: '<i class="fa-solid fa-burst"></i>',
      condition: temRolagem,
      callback: li => aplicar(li, "dano", 2)
    },
    {
      name: "PYRO.Chat.AplicarCheio",
      icon: '<i class="fa-solid fa-shield-slash"></i>',
      condition: temRolagem,
      callback: li => aplicar(li, "cheio", 1)
    },
    {
      name: "PYRO.Chat.AplicarMental",
      icon: '<i class="fa-solid fa-brain"></i>',
      condition: temRolagem,
      callback: li => aplicar(li, "mental", 1)
    },
    {
      name: "PYRO.Chat.AplicarCura",
      icon: '<i class="fa-solid fa-heart"></i>',
      condition: temRolagem,
      callback: li => aplicar(li, "cura", 1)
    },
    {
      name: "PYRO.Chat.AplicarCuraVida",
      icon: '<i class="fa-solid fa-heart-pulse"></i>',
      condition: temRolagem,
      callback: li => aplicar(li, "curaVida", 1)
    },
    {
      name: "PYRO.Chat.AplicarEstamina",
      icon: '<i class="fa-solid fa-wind"></i>',
      condition: temRolagem,
      callback: li => aplicar(li, "estamina", 1)
    }
  ];
}

/* -------------------------------------------------------------------------- */
/*  Rodapé dos cards: fichas de dano por tipo + botões de aplicar             */
/* -------------------------------------------------------------------------- */

/**
 * Rodapé dos cards do sistema (mensagens com as flags do sistema): fichas
 * com o dano somado por tipo e botões que aplicam nos tokens selecionados,
 * igual ao menu de contexto.
 */
function injetarRodape(message, element) {
  const flags = flagsDe(message);
  if (!flags) return;
  const danos = flags.danos ?? [];
  const cura = flags.cura ?? 0;
  const curaVida = flags.curaVida ?? 0;
  const recupera = flags.recupera?.total ? flags.recupera : null;
  if (!danos.length && !cura && !curaVida && !recupera) return;


  // Rolagem genérica (habilidade/feitiço sem tipo): um valor só, que pode
  // virar dano, cura ou estamina — sem ficha duplicada.
  const generico = danos.length === 1 && !danos[0].tipo && cura === danos[0].total;

  /* --- Fichas por tipo --------------------------------------------------- */
  const porTipo = new Map();
  for (const d of danos) {
    const chave = d.tipo || "simples";
    porTipo.set(chave, (porTipo.get(chave) ?? 0) + d.total);
  }
  const fichas = [...porTipo.entries()].map(([tipo, total]) => {
    const label = tipo !== "simples"
      ? esc(loc(CONFIG.PYRO.tiposDano[tipo]?.label ?? tipo)) : "";
    return `<span class="ficha-dano dano-${tipo}"><strong>${total}</strong>${label ? ` ${label}` : ""}</span>`;
  });
  if (cura && !generico) {
    fichas.push(`<span class="ficha-dano dano-cura"><strong>${cura}</strong> ${loc("PYRO.Chat.CuraChip")}</span>`);
  }
  if (curaVida) {
    fichas.push(`<span class="ficha-dano dano-cura"><strong>${curaVida}</strong> ${loc("PYRO.Chat.CuraVidaChip")}</span>`);
  }
  const nomeDoRecuperado = recupera
    ? esc(loc(CONFIG.PYRO.recursosCustom?.[recupera.recurso]?.label ?? `PYRO.Recursos.${recupera.recurso}`)) : "";
  if (recupera) {
    fichas.push(`<span class="ficha-dano dano-cura"><strong>${recupera.total}</strong> ${nomeDoRecuperado}</span>`);
  }

  /* --- Botões ------------------------------------------------------------ */
  const montarBotao = (modo, mult, titulo, conteudo) =>
    `<button type="button" class="pyro-aplicar" data-modo="${modo}" data-mult="${mult}"
             title="${loc(titulo)}">${conteudo}</button>`;
  const botoes = [];
  if (danos.length) {
    botoes.push(montarBotao("dano", 1, "PYRO.Chat.AplicarDano",
      `<i class="fa-solid fa-heart-crack"></i> ${loc("PYRO.Chat.BotAplicar")}`));
    botoes.push(montarBotao("dano", 0.5, "PYRO.Chat.AplicarMetade", "&frac12;"));
    botoes.push(montarBotao("dano", 2, "PYRO.Chat.AplicarDobro", "2&times;"));
    if (!generico) {
      botoes.push(montarBotao("cheio", 1, "PYRO.Chat.AplicarCheio", '<i class="fa-solid fa-shield-slash"></i>'));
    }
  }
  if (cura) {
    botoes.push(montarBotao("cura", 1, "PYRO.Chat.AplicarCura",
      `<i class="fa-solid fa-shield-heart"></i> ${loc("PYRO.Chat.BotCurar")}`));
  }
  // Na rolagem solta o mesmo total pode ir para a Vida: o botão vem junto.
  if (curaVida || (generico && cura)) {
    botoes.push(montarBotao("curaVida", 1, "PYRO.Chat.AplicarCuraVida",
      `<i class="fa-solid fa-heart-pulse"></i> ${loc("PYRO.Chat.BotCurarVida")}`));
  }
  if (cura) {
    botoes.push(montarBotao("estamina", 1, "PYRO.Chat.AplicarEstamina", '<i class="fa-solid fa-wind"></i>'));
  }
  if (recupera) {
    botoes.push(montarBotao("recurso", 1, "PYRO.Chat.AplicarRecurso",
      `<i class="fa-solid fa-droplet"></i> ${nomeDoRecuperado}`));
  }

  /*
   * Reagir ao golpe: abre a esquiva ou o bloqueio de quem clicou, com o dano
   * do card já escrito. Qualquer um pode clicar, quantas vezes quiser: num
   * ataque em área cada alvo reage por si.
   */
  const golpe = generico ? [] : danosParaReagir(danos);
  // A região vai junto com o golpe: a janela da reação já abre nela.
  golpe.regiao = regiaoDoGolpe(flags.parteDoGolpe);
  golpe.ignoraGuarda = flags.ignoraGuarda === true;
  const reacoes = !golpe.length ? "" : `<div class="pyro-acoes-card pyro-reagir">
      <button type="button" class="pyro-reagir-botao" data-basica="esquivar">
        <i class="fa-solid fa-person-running"></i> ${loc("PYRO.Esquivar")}</button>
      <button type="button" class="pyro-reagir-botao" data-basica="bloquear">
        <i class="fa-solid fa-shield"></i> ${loc("PYRO.Bloquear")}</button>
    </div>`;

  const rodape = document.createElement("footer");
  rodape.className = "pyro-chat pyro-rodape-card";
  rodape.innerHTML = `
    <div class="pyro-fichas-dano">${fichas.join("")}</div>
    <div class="pyro-acoes-card">${botoes.join("")}</div>${reacoes}`;
  element.querySelector(".message-content")?.appendChild(rodape);

  rodape.querySelectorAll(".pyro-reagir-botao").forEach(b =>
    b.addEventListener("click", () => reagirAoCard(message, b.dataset.basica, golpe)));

  rodape.querySelectorAll(".pyro-aplicar").forEach(b =>
    b.addEventListener("click", () =>
      aplicarEm(message, b.dataset.modo, Number(b.dataset.mult) || 1)));
}

/**
 * Quem reage a um card de ataque: os tokens selecionados de quem clicou, ou
 * o personagem dele. Quem atacou fica de fora quando há mais alguém, para o
 * mestre poder deixar o atacante selecionado junto dos alvos.
 */
async function reagirAoCard(message, basica, golpe) {
  const meus = alvos().filter(a => a.isOwner);
  const atacante = conjurador(message);
  const outros = meus.filter(a => a.uuid !== atacante?.uuid);
  const reagem = outros.length ? outros : meus;
  if (!reagem.length) return ui.notifications.warn(game.i18n.localize("PYRO.Reacao.QuemReage"));
  for (const actor of reagem) await actor.usarTecnicaBasica(basica, { danos: golpe });
}

/**
 * "Aplicar dano" do card da reação: tira da ficha que reagiu o que passou.
 * A defesa de cada tipo e o resultado da reação já foram descontados na
 * conta do card, então o valor entra cheio, sem tipo.
 */
function prepararBotaoAplicarReacao(message, element) {
  for (const botao of element.querySelectorAll(".pyro-aplicar-reacao")) {
    if (flagsDe(message)?.danoDaReacaoAplicado) {
      marcarFeito(botao, "PYRO.Reacao.Aplicado");
      continue;
    }
    botao.addEventListener("click", async () => {
      const actor = await fromUuid(botao.dataset.atorUuid);
      if (!actor?.isOwner) {
        return ui.notifications.warn(game.i18n.localize("PYRO.Uso.SemPermissao"));
      }
      // Trava antes de aplicar: um segundo clique tiraria a vida duas vezes.
      botao.disabled = true;
      const resumo = await actor.aplicarDano([{ tipo: "", total: Number(botao.dataset.dano) || 0 }],
        { ignorarGuarda: botao.dataset.ignoraGuarda === "1" });
      if (resumo) ui.notifications.info(resumo);
      marcarFeito(botao, "PYRO.Reacao.Aplicado");
      await gravarMarca(message, "danoDaReacaoAplicado", true);
    });
  }
}

/**
 * Botão do lembrete de postura: entra na postura clicada, ou troca para ela.
 *
 * O card fica no chat depois de clicado, e o destaque dele é o de quando foi
 * criado. Por isso este botão só entra: se ele alternasse, clicar de novo na
 * postura já ativa tiraria o personagem dela sem ninguém pedir.
 */
async function entrarNaPostura({ atorUuid, itemId }) {
  const actor = await fromUuid(atorUuid);
  if (!actor?.isOwner) return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemPermissao"));
  const postura = actor.items.get(itemId);
  if (!postura) return ui.notifications.warn(game.i18n.localize("PYRO.Postura.Sumiu"));
  if (actor.posturaAtiva?.id === postura.id) {
    return ui.notifications.info(game.i18n.format("PYRO.Postura.JaEsta", { nome: postura.name }));
  }
  // Na primeira rodada da luta do personagem o lembrete ainda é o da
  // largada, e entrar sai de graça. Fora de combate não há o que cobrar.
  const combate = combateDoAtor(actor);
  return actor.alternarPostura(postura, { gratis: !!combate && combate.round <= 1 });
}

export function registrarMenuChat() {
  Hooks.on("getChatMessageContextOptions", (html, options) => options.push(...opcoes()));

  Hooks.on("renderChatMessageHTML", (message, element) => {
    // Botões de efeito de uso nos cards: quem clica escolhe em quem aplicar.
    for (const botao of element.querySelectorAll(".pyro-aplicar-efeito")) {
      botao.addEventListener("click", () => aplicarEfeito(botao.dataset.efeitoUuid, message));
    }
    // Efeitos que a regra do elemento oferece (a defesa da pedra, por exemplo).
    for (const botao of element.querySelectorAll(".pyro-efeito-regra")) {
      botao.addEventListener("click", () => aplicarEfeitoDeRegra(message, Number(botao.dataset.indice)));
    }
    // Lembrete de postura do começo do combate: um clique entra na postura.
    for (const botao of element.querySelectorAll(".pyro-entrar-postura")) {
      botao.addEventListener("click", () => entrarNaPostura(botao.dataset));
    }
    prepararBotaoContarUso(message, element);
    prepararBotaoSobrecarga(message, element);
    prepararBotoesDeManutencao(message, element);
    prepararBotaoAplicarReacao(message, element);
    prepararBotaoMira(message, element);
    prepararBotaoArea(message, element);
    prepararBotoesDeMente(message, element);
    prepararBotaoResistencia(message, element);
    prepararBotaoSorte(message, element);
    prepararBotaoDescanso(message, element, abrirDescanso);
    prepararBotoesDeEnsino(message, element);
    prepararBotoesDoOposto(message, element);
    injetarRodape(message, element);
  });

  // As rolagens dos lados de um teste oposto chegam ao pedido do mestre.
  Hooks.on("createChatMessage", message => aoCriarMensagemOposto(message));
}

/* -------------------------------------------------------------------------- */
/*  Sorte (Força de Vontade)                                                  */
/* -------------------------------------------------------------------------- */

/** Todos os dados ativos das rolagens de uma mensagem, achatados e numerados. */
function dadosDaMensagem(message) {
  const lista = [];
  (message?.rolls ?? []).forEach((roll, iRoll) => {
    roll.dice.forEach((termo, iTermo) => {
      termo.results.forEach((res, iRes) => {
        if (res.active === false) return;
        // O dado que explodiu já tirou o máximo, e trocá-lo deixaria no total
        // o dado extra que ele fez rolar.
        if (res.exploded) return;
        lista.push({
          id: `${iRoll}.${iTermo}.${iRes}`, faces: termo.faces, valor: res.result,
          explode: termo.modifiers?.some(m => /^x/i.test(m)) ?? false
        });
      });
    });
  });
  return lista;
}

/**
 * Sorte: re-rola os dados que o jogador escolher, por 1 ponto de Força de
 * Vontade. O card original fica como está e o resultado sai num card novo —
 * a rolagem antiga é parte do que aconteceu na mesa, e reescrevê-la apagaria
 * o motivo de alguém ter gastado o ponto.
 */
function prepararBotaoSorte(message, element) {
  const botao = element.querySelector(".pyro-sorte");
  if (!botao) return;
  if (flagsDe(message)?.sorteUsada) {
    marcarFeito(botao, "PYRO.Vontade.SorteUsada");
    return;
  }
  botao.addEventListener("click", () => usarSorte(message));
}

async function usarSorte(message) {
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor?.isOwner) {
    return ui.notifications.warn(game.i18n.localize("PYRO.Vontade.SemPermissao"));
  }
  if (actor.system.recursos.vontade.value < PYRO.CUSTO_SORTE) {
    return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemVontade"));
  }
  const dados = dadosDaMensagem(message);
  if (!dados.length) return ui.notifications.warn(game.i18n.localize("PYRO.Vontade.SemDados"));

  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("PYRO.Vontade.Sorte") },
    content: `<p class="hint">${game.i18n.localize("PYRO.Vontade.SorteDica")}</p>
      <div class="pyro-dados-sorte">${dados.map(d =>
        `<label class="dado-sorte"><input type="checkbox" name="${d.id}" />
          <span class="dado-valor numero">${d.valor}</span>
          <span class="dado-faces">d${d.faces}</span></label>`).join("")}</div>`,
    buttons: [
      { action: "ok", label: game.i18n.localize("PYRO.Vontade.ReRolar"), default: true,
        callback: (event, botao, dialogo) =>
          Array.from(dialogo.element.querySelectorAll("input:checked")).map(i => i.name) },
      { action: "cancelar", label: game.i18n.localize("PYRO.Cancelar") }
    ],
    rejectClose: false
  });
  if (!Array.isArray(escolha) || !escolha.length) return;

  const escolhidos = dados.filter(d => escolha.includes(d.id));
  // O dado de uma pool que explode continua explodindo quando é re-rolado.
  const formula = escolhidos.map(d => `1d${d.faces}${d.explode ? "x" : ""}`).join(" + ");
  const roll = await new Roll(formula).evaluate();
  const antes = escolhidos.reduce((t, d) => t + d.valor, 0);
  const totalAntigo = (message.rolls ?? []).reduce((t, r) => t + (r.total ?? 0), 0);

  /*
   * A Força de Vontade é relida agora, e não antes do diálogo: a janela fica
   * aberta o tempo que o jogador quiser, e ele pode ter gasto os pontos em
   * outro teste nesse meio. Cobrar sobre o número antigo devolveria pontos já
   * gastos.
   */
  const disponivel = actor.system.recursos.vontade.value;
  if (disponivel < PYRO.CUSTO_SORTE) {
    return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemVontade"));
  }
  await actor.update({ "system.recursos.vontade.value": disponivel - PYRO.CUSTO_SORTE });
  if (message.isAuthor || game.user.isGM) {
    await message.update({ [`flags.${SYSTEM_ID}.sorteUsada`]: true });
  }

  return ChatMessage.create({
    speaker: message.speaker,
    flavor: game.i18n.localize("PYRO.Vontade.Sorte"),
    content: `<div class="pyro-chat pyro-teste">
      <p class="pyro-nota">${game.i18n.format("PYRO.Vontade.SorteTrocou", {
        n: escolhidos.length, antes, depois: roll.total
      })}</p>
      ${await roll.render()}
      <p class="pyro-resultado">${game.i18n.format("PYRO.Vontade.SorteNovoTotal", {
        total: totalAntigo - antes + roll.total
      })}</p>
    </div>`,
    rolls: [roll],
    sound: CONFIG.sounds.dice
  });
}

/**
 * O botão de contar uso vale uma vez por card: depois de contado, a mensagem
 * guarda a marca e o botão fica travado em todos os clientes.
 */
/**
 * Grava no card que um botão já foi usado, relendo o estado da mensagem na
 * hora — dois cliques quase juntos gravariam listas montadas antes um do
 * outro, e a segunda apagaria a primeira.
 *
 * Só o autor e o mestre podem escrever numa mensagem: quando quem clicou não
 * é nenhum dos dois, a trava vale para a sessão dele e o card volta a
 * oferecer o botão depois de um F5. É o mesmo limite que o Foundry impõe a
 * qualquer marca em mensagem alheia.
 */
async function gravarMarca(message, campo, valor) {
  if (!(message.isAuthor || game.user.isGM)) return;
  if (valor === true) return message.update({ [`flags.${SYSTEM_ID}.${campo}`]: true });
  const atuais = new Set(flagsDe(message)?.[campo] ?? []);
  atuais.add(valor);
  return message.update({ [`flags.${SYSTEM_ID}.${campo}`]: [...atuais] });
}

function prepararBotaoContarUso(message, element) {
  // Uma rolagem pode contar para dois itens (a magia e a perícia de
  // sobrecarga), então cada botão se marca sozinho pelo uuid do seu item.
  const contados = new Set(flagsDe(message)?.usosContados ?? []);
  // Cards antigos guardavam só "já contou" sem dizer de quem; com um botão só
  // dá no mesmo.
  const tudoContado = !!flagsDe(message)?.usoContado;

  for (const botao of element.querySelectorAll(".pyro-contar-uso")) {
    const uuid = botao.dataset.itemUuid;
    if (tudoContado || contados.has(uuid)) {
      marcarFeito(botao, "PYRO.Uso.Contado");
      continue;
    }
    botao.addEventListener("click", async () => {
      const item = await fromUuid(uuid);
      if (!item?.isOwner) {
        return ui.notifications.warn(game.i18n.localize("PYRO.Uso.SemPermissao"));
      }
      // Trava antes de contar: contar uso é ida ao servidor, e um segundo
      // clique no meio dela contaria duas vezes o mesmo teste.
      botao.disabled = true;
      const resultado = await registrarUso(item, botao.dataset.classe);
      if (!resultado) {
        botao.disabled = false;
        return;
      }
      marcarFeito(botao, "PYRO.Uso.Contado");
      await gravarMarca(message, "usosContados", uuid);
    });
  }
}

/**
 * A forma ficou sem energia para a manutenção: quem controla o personagem
 * escolhe entre sair dela e continuar com a energia acumulada do cultivo.
 */
function prepararBotoesDeManutencao(message, element) {
  const card = element.querySelector(".pyro-manutencao");
  if (!card) return;
  const botoes = [...card.querySelectorAll(".pyro-manter-forma")];
  const feita = flagsDe(message)?.manutencaoResolvida;
  for (const botao of botoes) {
    if (feita) {
      botao.disabled = true;
      // O escolhido ganha a marca e continua dizendo o que foi escolhido.
      if (botao.dataset.escolha === feita) botao.insertAdjacentHTML("afterbegin", '<i class="fa-solid fa-check"></i> ');
      continue;
    }
    botao.addEventListener("click", async () => {
      const actor = await fromUuid(card.dataset.atorUuid);
      if (!actor?.isOwner) {
        return ui.notifications.warn(game.i18n.localize("PYRO.Uso.SemPermissao"));
      }
      for (const b of botoes) b.disabled = true;
      const resolveu = await actor.resolverManutencao(card.dataset.itemId, botao.dataset.escolha === "continuar");
      if (!resolveu) ui.notifications.warn(game.i18n.localize("PYRO.Transformacao.Manutencao.ForaDaForma"));
      await gravarMarca(message, "manutencaoResolvida", botao.dataset.escolha);
    });
  }
}

/**
 * Teste de sobrecarga a partir do card: quem passou do limite clica quando
 * estiver pronto, e o diálogo abre com o ND e a exaustão da falha já dentro.
 */
function prepararBotaoSobrecarga(message, element) {
  for (const botao of element.querySelectorAll(".pyro-teste-sobrecarga")) {
    if (flagsDe(message)?.sobrecargaFeita) {
      marcarFeito(botao, "PYRO.Sobrecarga.Feito");
      continue;
    }
    botao.addEventListener("click", async () => {
      const actor = await fromUuid(botao.dataset.atorUuid);
      if (!actor?.isOwner) {
        return ui.notifications.warn(game.i18n.localize("PYRO.Uso.SemPermissao"));
      }
      /*
       * Trava enquanto o diálogo está aberto: ele não é modal, e o card fica
       * clicável atrás dele — dois cliques virariam dois testes e estresse
       * cobrada em dobro. Cancelar devolve o botão.
       */
      botao.disabled = true;
      const feito = await actor.rolarSobrecarga({
        nd: Number(botao.dataset.nd) || 0,
        // Card de antes do estresse guardava o número com o nome antigo.
        estresse: Number(botao.dataset.estresse ?? botao.dataset.exaustao) || 0,
        atributo: botao.dataset.atributo,
        bonusAtributo: Number(botao.dataset.bonusAtributo) || 0,
        itemUuid: botao.dataset.itemUuid || null
      });
      if (!feito) {
        botao.disabled = false;
        return;
      }
      await gravarMarca(message, "sobrecargaFeita", true);
    });
  }
}

/**
 * "Posicionar área": põe no mapa a área que a conjuração ou a execução
 * mediu, ou a cola no token de quem conjurou quando a área é presa a ele. Quem pode é quem controla o personagem do card; o botão continua
 * valendo depois do primeiro uso, porque a mesma magia pode ser lançada de
 * novo no mesmo lugar ou a região pode ter sido apagada por engano.
 */
function prepararBotaoArea(message, element) {
  const dados = flagsDe(message)?.area;
  for (const botao of element.querySelectorAll(".pyro-posicionar-area")) {
    botao.addEventListener("click", async () => {
      const actor = ChatMessage.getSpeakerActor(message.speaker);
      if (actor && !actor.isOwner) {
        return ui.notifications.warn(game.i18n.localize("PYRO.Uso.SemPermissao"));
      }
      const { posicionarArea, prenderAoToken } = await import("./area.mjs");
      const falhou = erro => {
        console.error("PYRO | falha ao posicionar a área", erro);
        ui.notifications.error(game.i18n.localize("PYRO.Area.Falhou"));
      };
      if (!dados?.presa) return posicionarArea(dados).catch(falhou);
      /*
       * Presa ao conjurador: o token do card, se ele está na cena aberta; senão
       * o primeiro token do personagem nela.
       */
      const cena = canvas?.scene;
      const token = (message.speaker?.scene === cena?.id ? cena?.tokens.get(message.speaker?.token) : null)
        ?? actor?.getActiveTokens(false, true)?.[0] ?? null;
      if (!token) return ui.notifications.warn(game.i18n.localize("PYRO.Area.SemToken"));
      await prenderAoToken(dados, token).catch(falhou);
    });
  }
}

/**
 * Botão do teste de mira no card do ataque. Mesma trava do de sobrecarga: o
 * diálogo não é modal, e sem desabilitar o botão dois cliques virariam dois
 * testes para o mesmo tiro.
 */
function prepararBotaoMira(message, element) {
  for (const botao of element.querySelectorAll(".pyro-teste-mira")) {
    if (flagsDe(message)?.miraFeita) {
      marcarFeito(botao, "PYRO.Mira.Feito");
      continue;
    }
    botao.addEventListener("click", async () => {
      // A trava vem antes de qualquer espera: dois cliques rápidos abririam
      // dois diálogos para o mesmo tiro, cada um cobrando a Vontade dele.
      botao.disabled = true;
      const liberar = () => { botao.disabled = false; };
      // Pode ser a arma, a técnica ou a runa: o teste é o mesmo, e o item só
      // dá o nome do card e a ficha de quem atira.
      const item = await fromUuid(botao.dataset.itemUuid);
      const actor = await fromUuid(botao.dataset.atorUuid);
      if (!actor?.isOwner) {
        liberar();
        return ui.notifications.warn(game.i18n.localize("PYRO.Uso.SemPermissao"));
      }
      if (!item) {
        liberar();
        return ui.notifications.warn(game.i18n.localize("PYRO.Mira.ItemSumiu"));
      }
      const escrita = Number(botao.dataset.distancia);
      const limite = Number(botao.dataset.limite);
      const alcance = Number(botao.dataset.alcance);
      /*
       * Import tardio: mira.mjs monta o card com os helpers daqui, e as duas
       * pontas se importando no topo fariam um ciclo.
       */
      const { rolarMira } = await import("./mira.mjs");
      const feito = await rolarMira(actor, {
        item,
        distancia: Number.isFinite(escrita) && botao.dataset.distancia !== "" ? escrita : null,
        // Sem o dado no botão, quem decide é a criatura (ver rolarMira).
        limite: Number.isFinite(limite) ? limite : null,
        alcance: Number.isFinite(alcance) ? alcance : null,
        mirado: Number(botao.dataset.mirado) || 0,
        corpo: botao.dataset.corpo === "1",
        divisor: Number(botao.dataset.divisor) || 1
      }).catch(erro => {
        console.error("PYRO | falha no teste de mira", erro);
        return false;
      });
      if (!feito) {
        liberar();
        return;
      }
      await gravarMarca(message, "miraFeita", true);
      // Quem mirou numa parte e acertou pega nela, e não onde o 1d10 caiu.
      if (feito.parte) await gravarMarca(message, "parteDoGolpe", feito.parte);
    });
  }
}

/**
 * Botão de resistir do card da magia: quem clica rola pela própria ficha.
 *
 * O botão fica vivo depois de usado, e de propósito: uma magia acerta vários,
 * e cada alvo clica na vez dele no mesmo card.
 */
function prepararBotaoResistencia(message, element) {
  const resistencia = flagsDe(message)?.resistencia;
  if (!resistencia?.nd) return;

  for (const botao of element.querySelectorAll(".pyro-rolar-resistencia")) {
    botao.addEventListener("click", async () => {
      /*
       * Uma ficha por vez: o teste é de quem resiste, e duas janelas abertas
       * juntas pediriam Força de Vontade de dois personagens ao mesmo tempo.
       * Com mais de um token na mão o card não adivinha por quem rolar, e
       * pedir para escolher é melhor do que rolar pelo primeiro em silêncio.
       */
      const selecionados = alvos();
      if (!selecionados.length) {
        return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemAlvoSelecionado"));
      }
      if (selecionados.length > 1) {
        return ui.notifications.warn(game.i18n.localize("PYRO.Resistencia.UmPorVez"));
      }
      const [actor] = selecionados;
      botao.disabled = true;
      const { rolarResistencia } = await import("./resistencia.mjs");
      await rolarResistencia(actor, resistencia).catch(erro => {
        console.error("PYRO | falha no teste de resistência", erro);
      });
      botao.disabled = false;
    });
  }
}

/* -------------------------------------------------------------------------- */
/*  Mente: o alvo resiste, e só depois recebe                                 */
/* -------------------------------------------------------------------------- */

/**
 * Os dois botões da conjuração de Mente, nos dois cards dela.
 *
 * No card do conjurador há um "resistir" por alvo, e quem clica é o jogador
 * daquele alvo. No card do teste falhado há o "aplicar", que põe na ficha as
 * condições que o conjurador escolheu — o alvo recebe o que perdeu, e não o
 * que alguém apertou por ele.
 */
function prepararBotoesDeMente(message, element) {
  const mente = flagsDe(message)?.mente;
  if (!mente) return;
  const jaRolaram = new Set(flagsDe(message)?.resistiramMente ?? []);
  const jaAplicou = !!flagsDe(message)?.menteAplicada;

  for (const botao of element.querySelectorAll(".pyro-resistir-mente")) {
    const uuid = botao.dataset.atorUuid;
    if (jaRolaram.has(uuid)) {
      marcarFeito(botao, "PYRO.Mente.JaResistiu");
      continue;
    }
    botao.addEventListener("click", async () => {
      // A trava vem antes de qualquer espera: dois cliques rápidos abririam
      // dois diálogos para o mesmo teste, cada um cobrando a Vontade dele.
      botao.disabled = true;
      const actor = await fromUuid(uuid);
      if (!actor) {
        botao.disabled = false;
        return ui.notifications.warn(game.i18n.localize("PYRO.Mente.AlvoSumiu"));
      }
      const { resistirMente } = await import("./mente.mjs");
      const feito = await resistirMente(actor, mente).catch(erro => {
        console.error("PYRO | falha no teste de resistência mental", erro);
        return false;
      });
      if (!feito) {
        botao.disabled = false;
        return;
      }
      /*
       * O botão é marcado na tela de quem clicou, sempre; gravado na
       * mensagem, só quando dá. O card é do conjurador, e o Foundry não
       * deixa um jogador escrever na mensagem de outro — para o alvo, a
       * marca vale enquanto o chat não for recarregado.
       */
      marcarFeito(botao, "PYRO.Mente.JaResistiu");
      await gravarMarca(message, "resistiramMente", uuid);
    });
  }

  for (const botao of element.querySelectorAll(".pyro-aplicar-mente")) {
    if (jaAplicou) {
      marcarFeito(botao, "PYRO.Mente.JaAplicada");
      continue;
    }
    botao.addEventListener("click", async () => {
      botao.disabled = true;
      const actor = await fromUuid(botao.dataset.atorUuid);
      if (!actor?.isOwner) {
        botao.disabled = false;
        return ui.notifications.warn(game.i18n.format("PYRO.Avisos.SemPermissao",
          { nome: actor?.name ?? "" }));
      }
      const { aplicarMentaisEscolhidas } = await import("./mente.mjs");
      const linhas = await aplicarMentaisEscolhidas(actor, mente.condicoes ?? [])
        .catch(erro => {
          console.error("PYRO | falha ao aplicar as condições mentais", erro);
          return null;
        });
      // Lista vazia é nada aplicado: fechar o card ali apagaria um botão que
      // ainda tem o que fazer.
      if (!linhas?.length) {
        botao.disabled = false;
        return ui.notifications.warn(game.i18n.localize("PYRO.Mente.NadaAplicado"));
      }
      ui.notifications.info(game.i18n.format("PYRO.Efeitos.Aplicado", {
        efeito: linhas.join(", "), alvos: actor.name
      }));
      marcarFeito(botao, "PYRO.Mente.JaAplicada");
      await gravarMarca(message, "menteAplicada", true);
    });
  }
}

/** Botão que já cumpriu o papel dele: desligado, dizendo o que aconteceu. */
function marcarFeito(botao, chave) {
  botao.disabled = true;
  botao.innerHTML = `<i class="fa-solid fa-check"></i> ${game.i18n.localize(chave)}`;
}

/**
 * Aplica nos alvos um efeito que veio pronto nas flags do card. Diferente do
 * efeito de uso, aqui não existe documento de origem: a regra do elemento
 * montou os dados na hora da conjuração, já com a Intenção daquela vez.
 */
async function aplicarEfeitoDeRegra(message, indice) {
  const dados = flagsDe(message)?.efeitosRegra?.[indice];
  if (!dados) return;

  /*
   * A Defesa de Pedra é do próprio conjurador ("quem conjura recebe"), e não
   * de quem estiver selecionado no momento do clique — quem conjurou está no
   * card, então não há o que escolher.
   */
  const proprio = dados.noConjurador ? conjurador(message) : null;
  /*
   * A condição que sai de um traço de técnica procura o alvo marcado antes da
   * seleção: quem golpeia tem o PRÓPRIO token na mão (foi dele que o Executor
   * saiu) e o inimigo marcado com o alvo, então a seleção sozinha sangraria o
   * atacante. Nas regras de magia a seleção continua mandando, que é como a
   * mesa já usa os botões de lá.
   */
  const destinos = proprio ? [proprio]
    : (dados.noAlvoMarcado ? alvosMarcados() : alvos());
  if (!destinos.length) {
    return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemAlvoSelecionado"));
  }

  /*
   * Mente não aplica nada sozinha: o mago escolhe quais condições e por quanto
   * tempo, dentro do que a Intenção comprou. A janela manda a escolha num card,
   * e é lá que cada alvo rola para resistir.
   */
  if (dados.regra === "mental") {
    const { MenteApp } = await import("./apps/mente.mjs");
    return new MenteApp({
      actor: conjurador(message), alvos: destinos, pontos: dados.valor, dt: dados.dt,
      // Com o que se resiste é da magia, e o card já traz (ver RunaData.resistencias).
      resistencias: flagsDe(message)?.resistencia?.opcoes ?? []
    }).render(true);
  }

  const nomes = [];
  for (const actor of destinos) {
    if (!actor.isOwner) {
      ui.notifications.warn(game.i18n.format("PYRO.Avisos.SemPermissao", { nome: actor.name }));
      continue;
    }
    const feito = await aplicarRegraElemental(actor, dados);
    // Friagem 1 sobre uma Friagem 3 não muda nada: avisar que foi aplicada
    // faria a mesa acreditar num efeito que não existe.
    if (feito !== false) nomes.push(actor.name);
  }
  if (nomes.length) {
    ui.notifications.info(game.i18n.format("PYRO.Efeitos.Aplicado", {
      efeito: dados.name, alvos: nomes.join(", ")
    }));
  } else {
    ui.notifications.info(game.i18n.format("PYRO.Efeitos.SemMudanca", { efeito: dados.name }));
  }
}

/**
 * O que cada regra faz no alvo. Queimando, Sangramento, Molhado e Friagem são
 * condições que empilham; a defesa da pedra é um efeito comum, com prazo, e
 * por isso não passa pela contagem de pilhas.
 */
async function aplicarRegraElemental(actor, dados) {
  const valor = Math.max(0, Math.round(Number(dados.valor) || 0));
  switch (dados.regra) {
    case "queimando": return aplicarQueimando(actor, valor);
    case "sangramento": return aplicarSangramento(actor, valor, dados.turnos || undefined);
    case "atordoado": return aplicarAtordoado(actor);
    case "molhado": return aplicarMolhado(actor, valor);
    // Friagem não empilha: uma aplicação menor que a atual não muda nada, e
    // é isso que o false diz a quem chamou.
    case "friagem": {
      const antes = pilhasDe(actor, "friagem");
      const r = await aplicarFriagem(actor, valor);
      return !(r && !r.novo && r.pilhas === antes);
    }
    case "defesaTerra":
      /*
       * "Até o fim do próximo turno da sua equipe" (SRD 8.6): dois turnos da
       * equipe de quem conjurou, contados pelo relógio. O que acaba agora e o
       * seguinte dela. O prazo vai na flag porque a duração nativa do Foundry
       * só marca o efeito como vencido, e as mudanças continuariam somando.
       */
      return efeitoComPrazo(actor, {
        name: game.i18n.format("PYRO.Regra.defesaTerra", { valor }),
        img: "icons/svg/shield.svg",
        // A ficha lista este efeito no painel de combate pela chave.
        flags: flagsDoSistema({ regra: "defesaTerra", valor }),
        system: {
          changes: [{ key: "system.defesas.categorias.fisico", type: "add", value: String(valor) }]
        }
      }, 2, true);
  }
}

/**
 * Copia o efeito do item para os atores alvo. Sem token selecionado, cai no
 * personagem do usuário — muitos efeitos de uso são no próprio conjurador.
 * As @variáveis daquele card (alcance, intenção, dano rolado) são resolvidas
 * agora, então a mesma magia conjurada com Intenção 3 entrega um efeito
 * diferente do que ela entregou com Intenção 1.
 */
async function aplicarEfeito(uuid, message = null) {
  const efeito = await fromUuid(uuid);
  if (!efeito) return ui.notifications.warn(game.i18n.localize("PYRO.Efeitos.NaoEncontrado"));

  const destinos = alvos();
  if (!destinos.length) {
    return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemAlvoSelecionado"));
  }

  const vars = variaveisDaMensagem(message);
  const nomes = [];
  for (const actor of destinos) {
    if (!actor.isOwner) {
      ui.notifications.warn(game.i18n.format("PYRO.Avisos.SemPermissao", { nome: actor.name }));
      continue;
    }
    await ActiveEffect.implementation.create(
      dadosDoEfeitoAplicado(efeito, vars), { parent: actor }
    );
    nomes.push(actor.name);
  }

  if (nomes.length) {
    ui.notifications.info(game.i18n.format("PYRO.Efeitos.Aplicado", {
      efeito: efeito.name, alvos: nomes.join(", ")
    }));
  }
}
