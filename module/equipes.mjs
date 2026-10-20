/**
 * Turnos de equipe (SRD 5.1): o combate não tem turno individual. Uma equipe
 * é a dos jogadores (com os aliados), a outra a dos inimigos, e os turnos
 * alternam entre elas.
 *
 * O estado mora nas flags do combate, que só o mestre escreve:
 *   equipes  { idDoCombatente: "a" | "b" }, escolhido pelo mestre ao começar.
 *   turnos   { daVez, numero, inicio: { a, b }, primeira }
 *     numero  conta os turnos de equipe do combate inteiro, e é ele que marca
 *             o turno nos contadores dos atores (ver economia.mjs).
 *     inicio  o número do turno em que cada equipe começou o seu último turno.
 *             É a fase de recarga das reações daquela equipe.
 *
 * Aqui ficam só as leituras. Quem muda o estado é o PyroCombat
 * (documents/combat.mjs), e quem conta ações é economia.mjs.
 */
import { flagsDe } from "./sistema.mjs";

export const EQUIPES = ["a", "b"];

export const outraEquipe = equipe => (equipe === "a" ? "b" : "a");

/**
 * A equipe de quem entrou no combate sem o mestre ter escolhido: jogador ou
 * token amigável fica com os jogadores, o resto com os inimigos. É o palpite
 * que a janela do começo oferece, e o que vale para quem entra no meio.
 */
export function equipePadrao(combatente) {
  if (combatente?.hasPlayerOwner) return "a";
  const amigavel = CONST.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1;
  return combatente?.token?.disposition === amigavel ? "a" : "b";
}

export function equipeDoCombatente(combate, combatente) {
  const escolhida = flagsDe(combate)?.equipes?.[combatente?.id];
  return EQUIPES.includes(escolhida) ? escolhida : equipePadrao(combatente);
}

/** O estado dos turnos, com os valores de antes do primeiro turno quando falta algo. */
export function estadoDosTurnos(combate) {
  const t = flagsDe(combate)?.turnos ?? {};
  const primeira = EQUIPES.includes(t.primeira) ? t.primeira : "a";
  return {
    daVez: EQUIPES.includes(t.daVez) ? t.daVez : primeira,
    numero: Math.max(1, Number(t.numero) || 1),
    inicio: { a: Number(t.inicio?.a) || 0, b: Number(t.inicio?.b) || 0 },
    primeira
  };
}

/**
 * O combatente do ator, ou null. O de token não vinculado é aquele token, e
 * só ele. O ator do diretório com tokens não vinculados em cena não luta:
 * quem luta são as cópias, e um gasto na ficha do diretório passaria para
 * todas elas.
 */
export function combatenteDoAtor(combate, actor) {
  if (!combate || !actor) return null;
  if (actor.isToken) {
    const token = actor.token;
    return combate.combatants.find(c => c.tokenId === token?.id && c.sceneId === token?.parent?.id) ?? null;
  }
  return combate.combatants.find(c => c.actorId === actor.id && c.token?.actorLink !== false) ?? null;
}

export function equipeDoAtor(combate, actor) {
  const combatente = combatenteDoAtor(combate, actor);
  return combatente ? equipeDoCombatente(combate, combatente) : null;
}

/** Os atores de uma equipe, sem repetir quem tem dois combatentes, e sem os derrotados. */
export function membrosDaEquipe(combate, equipe) {
  const vistos = new Set();
  const lista = [];
  for (const c of combate?.combatants ?? []) {
    const actor = c.actor;
    if (!actor || c.isDefeated || vistos.has(actor.uuid)) continue;
    if (equipeDoCombatente(combate, c) !== equipe) continue;
    vistos.add(actor.uuid);
    lista.push(actor);
  }
  return lista;
}

/**
 * A iniciativa guarda a ordem das equipes: a que começa fica com 2, a outra
 * com 1. Assim o rastreador do Foundry agrupa cada equipe sem uma ordenação
 * própria, e o índice do turno aponta para o primeiro da equipe da vez.
 */
export const iniciativaDaEquipe = (equipe, primeira) => (equipe === primeira ? 2 : 1);

/** Índice no rastreador do primeiro combatente da equipe, ou 0. */
export function indiceDaEquipe(combate, equipe) {
  const i = (combate?.turns ?? []).findIndex(c => equipeDoCombatente(combate, c) === equipe);
  return Math.max(0, i);
}
