/**
 * Contador de ações e reações dos turnos de equipe (SRD 5.1).
 *
 * Três saldos, cada um com a sua régua:
 *   ações    6 por rodada. Gastas nos turnos da própria equipe.
 *   reações  2, recarregadas no início de cada turno da própria equipe, e
 *            usadas em qualquer turno.
 *   turno    o que o ator gastou de ações neste turno de equipe. A soma da
 *            equipe não passa de 6 por turno.
 *
 * Ninguém zera os saldos. O ator guarda quanto gastou e com qual marca (a da
 * rodada, a da recarga, a do turno), e um gasto com marca velha não conta.
 * Assim o contador enche sozinho quando o turno anda, sem depender de um
 * mestre conectado para refazer a conta, e cada jogador só escreve na
 * própria ficha. A soma da equipe é lida das fichas dos colegas.
 *
 * Fora de combate nada é contado: não há turno para encher o contador de
 * novo, e cobrar ali só deixaria o personagem sem ações para sempre.
 */
import { PYRO } from "./config.mjs";
import { esc } from "./ui.mjs";
import { pilhasDe, efeitoDaCondicao } from "./condicoes.mjs";
import { flagsDe } from "./sistema.mjs";
import {
  combatenteDoAtor, equipeDoAtor, estadoDosTurnos, membrosDaEquipe
} from "./equipes.mjs";

const loc = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Quantas reações uma ação custa no turno da outra equipe (SRD 5.1). */
export const REACOES_POR_ACAO = 2;

/**
 * O combate em andamento em que o ator luta, ou null. O que a tela mostra
 * vem primeiro. Os outros entram porque o jogador pode estar olhando outra
 * cena enquanto o personagem luta, e ali tudo sairia de graça.
 */
export function combateDoAtor(actor) {
  if (!actor) return null;
  const candidatos = [game.combat, ...(game.combats ?? [])].filter(c => c?.started);
  return candidatos.find(c => combatenteDoAtor(c, actor)) ?? null;
}

/** Inteiro não negativo, para máximos que um efeito pode ter multiplicado. */
const inteiro = valor => Math.max(0, Math.floor(Number(valor) || 0));

/** As três marcas do ator neste momento do combate. */
export function marcasDoCombate(combate, estado, equipe) {
  return {
    acoes: `${combate.id}:r${combate.round}`,
    reacoes: `${combate.id}:e${equipe}:${estado.inicio[equipe] ?? 0}`,
    turno: `${combate.id}:t${estado.numero}`
  };
}

/** O que um ator gastou num saldo, se a marca guardada for a de agora. */
const gastoMarcado = (guardado, campo, marca) =>
  (guardado?.[campo]?.marca === marca ? inteiro(guardado[campo].gastas) : 0);

/**
 * O que a equipe já gastou neste turno, somado das fichas dos membros. Lido
 * de cada ficha porque cada jogador só pode escrever na sua.
 */
function gastoDaEquipe(combate, equipe, marcaDoTurno) {
  return membrosDaEquipe(combate, equipe)
    .reduce((soma, membro) => soma + gastoMarcado(membro.system?.economia, "turno", marcaDoTurno), 0);
}

/** O que a equipe já gastou no turno de equipe em andamento. */
export function gastoDaEquipeNoTurno(combate, equipe) {
  const estado = estadoDosTurnos(combate);
  return gastoDaEquipe(combate, equipe, marcasDoCombate(combate, estado, equipe).turno);
}

/**
 * Atordoado (SRD 6.3) no contador: qualquer nível tira as reações até a
 * rodada acabar. O nível 2 tira também as ações da rodada. O nível 1 tira
 * as ações só do turno da equipe marcado no efeito (o próximo turno dela
 * depois do golpe, ver tempo.mjs).
 */
function atordoamento(actor, estado) {
  const nivel = pilhasDe(actor, "atordoado");
  const turnoBloqueado = Number(flagsDe(efeitoDaCondicao(actor, "atordoado"))?.turnoBloqueado) || 0;
  return {
    nivel,
    bloqueado: nivel >= 2 || (nivel === 1 && turnoBloqueado === estado.numero)
  };
}

/**
 * O contador do ator agora.
 * @returns {object} rastreia, daVez (é o turno da equipe dele), equipe, e os
 *   saldos acoes, reacoes, turno e daEquipe, cada um com gastas e disponivel.
 */
export function economiaDoAtor(actor) {
  const sys = actor?.system ?? {};
  const acoesMax = inteiro(sys.acoesMax);
  const reacoesMax = inteiro(sys.reacoesMax);
  const combate = combateDoAtor(actor);
  if (!combate) return { rastreia: false, acoesMax, reacoesMax, combate: null };
  const estado = estadoDosTurnos(combate);
  const equipe = equipeDoAtor(combate, actor);
  const marcas = marcasDoCombate(combate, estado, equipe);
  const daVez = estado.daVez === equipe;
  const atordoado = atordoamento(actor, estado);
  return {
    ...estadoDoContador({
      acoesMax, reacoesMax, guardado: sys.economia, marcas, daVez,
      gastoDaEquipe: daVez ? gastoDaEquipe(combate, equipe, marcas.turno) : 0,
      atordoado: atordoado.nivel,
      bloqueado: atordoado.bloqueado
    }),
    equipe,
    combate
  };
}

/**
 * A conta do contador, separada do combate para ser testável.
 * @param {object} dados
 * @param {object} dados.guardado o system.economia do ator.
 * @param {object} dados.marcas as marcas de agora (marcasDoCombate).
 * @param {boolean} dados.daVez é o turno da equipe do ator.
 * @param {number} dados.gastoDaEquipe o que a equipe já gastou neste turno.
 * @param {number} [dados.atordoado] nível do Atordoado.
 * @param {boolean} [dados.bloqueado] o Atordoado tira as ações agora.
 */
export function estadoDoContador({
  acoesMax, reacoesMax, guardado, marcas, daVez, gastoDaEquipe = 0, atordoado = 0, bloqueado = false
}) {
  const acoesGastas = Math.min(acoesMax, gastoMarcado(guardado, "acoes", marcas.acoes));
  const reacoesGastas = Math.min(reacoesMax, gastoMarcado(guardado, "reacoes", marcas.reacoes));
  const limite = PYRO.ACOES_POR_TURNO_DE_EQUIPE;
  const restamNaRodada = atordoado >= 2 ? 0 : acoesMax - acoesGastas;
  return {
    rastreia: true,
    daVez,
    acoesMax,
    reacoesMax,
    acoes: {
      gastas: acoesGastas, max: acoesMax, marca: marcas.acoes,
      disponivel: bloqueado ? 0 : restamNaRodada,
      // O que ainda sobra na rodada, mesmo que não dê para usar agora: é o
      // que diz se a equipe ainda tem turno (ver documents/combat.mjs).
      restamNaRodada
    },
    reacoes: {
      gastas: reacoesGastas, max: reacoesMax, marca: marcas.reacoes,
      disponivel: atordoado > 0 ? 0 : reacoesMax - reacoesGastas
    },
    turno: { gastas: gastoMarcado(guardado, "turno", marcas.turno), marca: marcas.turno },
    daEquipe: {
      gastas: gastoDaEquipe, max: limite,
      disponivel: daVez ? Math.max(0, limite - gastoDaEquipe) : 0
    },
    atordoado
  };
}

/**
 * Como um custo sai do contador (SRD 5.1), ou ok: false quando não sai.
 *   No turno da equipe: a ação sai das ações, até o que a equipe ainda pode
 *   gastar no turno. A reação sai das reações, e o que faltar sai das ações,
 *   uma por uma.
 *   No turno da outra equipe: a reação sai das reações, e a ação sai por
 *   duas reações.
 * @returns {{ok: boolean, acoes: number, reacoes: number}}
 */
export function planoDoGasto(eco, n, tipo = "acao") {
  const q = inteiro(Math.round(Number(n) || 0));
  const nada = { ok: false, acoes: 0, reacoes: 0 };
  const acoesUsaveis = eco.daVez ? Math.min(eco.acoes.disponivel, eco.daEquipe.disponivel) : 0;
  if (tipo === "reacao") {
    const reacoes = Math.min(q, eco.reacoes.disponivel);
    const falta = q - reacoes;
    if (!falta) return { ok: true, acoes: 0, reacoes };
    return falta <= acoesUsaveis ? { ok: true, acoes: falta, reacoes } : nada;
  }
  if (eco.daVez) return q <= acoesUsaveis ? { ok: true, acoes: q, reacoes: 0 } : nada;
  const reacoes = q * REACOES_POR_ACAO;
  return reacoes <= eco.reacoes.disponivel ? { ok: true, acoes: 0, reacoes } : nada;
}

/** "1 ação", "3 ações", "1 reação", "4 reações". */
export function textoDeAcoes(n, tipo) {
  const q = inteiro(n);
  const chave = tipo === "reacao" ? "reacao" : "acao";
  return `${q} ${loc(q === 1 ? `PYRO.Custos.${chave}` : `PYRO.Custos.${chave}Plural`)}`;
}

/**
 * O que o card diz que foi pago. Quando o custo saiu convertido, o card
 * mostra as duas coisas: sem isso "4 reações" num ataque de 2 ações parece
 * conta errada.
 */
export function textoDoPlano(plano, n, tipo = "acao") {
  const partes = [
    plano.reacoes ? textoDeAcoes(plano.reacoes, "reacao") : null,
    plano.acoes ? textoDeAcoes(plano.acoes, "acao") : null
  ].filter(Boolean).join(" + ");
  const escrito = textoDeAcoes(n, tipo);
  const convertido = tipo === "reacao" ? plano.acoes > 0 : plano.reacoes > 0;
  return convertido ? loc("PYRO.Economia.Convertido", { pago: partes, custo: escrito }) : partes;
}

/** O que sobra agora, para o aviso de quando o custo não cabe. */
export function textoDoQueResta(eco) {
  const linhas = [loc("PYRO.Economia.RestamReacoes", { n: eco.reacoes.disponivel })];
  if (eco.daVez) {
    linhas.unshift(loc("PYRO.Economia.RestamAcoes", {
      n: eco.acoes.disponivel, equipe: eco.daEquipe.disponivel
    }));
  }
  return linhas.join(", ");
}

/**
 * Faz o que a linha do Guia descreve: cobra e anuncia. Os caminhos próprios
 * cuidam do gasto e do card deles.
 */
export async function fazerAcaoDoGuia(actor, chave) {
  const cfg = PYRO.acoesDoGuia[chave];
  if (!actor || !cfg) return;
  if (cfg.basica) return actor.usarTecnicaBasica(cfg.basica);
  if (cfg.metodo) return actor[cfg.metodo]?.();
  if (!actor.podeAgir()) return;

  const tipo = cfg.tipo ?? "acao";
  // Confere as duas coisas antes de cobrar qualquer uma: salto sem estamina
  // não pode levar as ações e parar no meio.
  if (!actor.podeGastarAcoes(cfg.acoes, { tipo })) return;
  let pagoEstamina = null;
  if (cfg.estamina) {
    pagoEstamina = await actor.pagarCustos({ estamina: cfg.estamina });
    if (!pagoEstamina) return;
  }
  const gasto = await actor.gastarAcoes(cfg.acoes, { tipo });
  if (!gasto.ok) return;

  const custos = [
    gasto.texto,
    pagoEstamina?.daEstamina ? loc("PYRO.Economia.Estamina", { valor: pagoEstamina.daEstamina }) : null,
    pagoEstamina?.dosPv ? loc("PYRO.Economia.Pv", { valor: pagoEstamina.dosPv }) : null
  ].filter(Boolean).join(" · ");
  return anunciarAcao(actor, loc(`PYRO.Guia.${chave}.Feito`), custos);
}

/**
 * "Fulano moveu-se · 1 ação": o aviso das ações que não têm card próprio.
 * Sem ele a mesa não teria como saber por que o contador de alguém desceu.
 */
export function anunciarAcao(actor, feito, custo) {
  const nome = esc(actor.name);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="pyro-acao-feita">${loc("PYRO.Economia.Fez", { nome, acao: feito })}${
      custo ? ` <span class="pyro-acao-custo">${custo}</span>` : ""}</p>`
  });
}

/**
 * Re-desenha as fichas de quem está no combate quando o turno anda: o
 * contador é calculado na hora, e sem isso a ficha aberta mostraria as
 * reações do turno anterior até alguém encostar nela. O gasto de um membro
 * também redesenha os colegas e o rastreador, porque o saldo da equipe no
 * turno é de todos.
 */
export function registrarEconomia() {
  // Só o que já está aberto: pedir actor.sheet criaria uma ficha para cada
  // combatente em cada cliente a cada turno.
  const redesenharAtor = actor => {
    for (const app of Object.values(actor?.apps ?? {})) if (app.rendered) app.render();
  };
  const redesenhar = combate => {
    for (const combatente of combate?.combatants ?? []) redesenharAtor(combatente.actor);
    for (const app of foundry.applications.instances?.values?.() ?? []) {
      if (app.options?.classes?.includes("guia-acoes") && app.rendered) app.render();
    }
  };
  Hooks.on("updateCombat", (combate, mudanca) => {
    if (["turn", "round", "active", "flags"].some(campo => campo in mudanca)) redesenhar(combate);
  });
  Hooks.on("updateActor", (actor, mudanca) => {
    if (!foundry.utils.hasProperty(mudanca, "system.economia")) return;
    const combate = combateDoAtor(actor);
    if (!combate) return;
    redesenhar(combate);
    ui.combat?.render();
  });
  Hooks.on("combatStart", redesenhar);
  Hooks.on("deleteCombat", redesenhar);
  for (const gancho of ["createCombatant", "deleteCombatant"]) {
    Hooks.on(gancho, combatente => redesenharAtor(combatente.actor));
  }
}
