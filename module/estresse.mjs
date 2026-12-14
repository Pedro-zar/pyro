/**
 * Estresse: o que a sobrecarga cobra de quem falha. Vai de 0 a 10, soma no
 * ND dos testes de sobrecarga seguintes e, quando passa de 10, vira
 * exaustão: saem 10 pontos, entra 1 nível, e o que sobrou continua contado.
 */
import { aplicarExaustao, nivelExaustao } from "./efeitos.mjs";

/** O teto do estresse. Receber qualquer ponto além dele custa exaustão. */
export const ESTRESSE_MAX = 10;

/** O estresse do personagem, sempre dentro de 0 a 10. */
export const estresseDe = actor =>
  Math.min(ESTRESSE_MAX, Math.max(0, Math.round(Number(actor?.system?.estresse) || 0)));

/**
 * O ND de um teste de sobrecarga com o estresse de agora somado: é o número
 * que as janelas e os cards anunciam. Sem ND não há teste, e fica zero.
 */
export const ndComEstresse = (actor, nd) => {
  const base = Number(nd) || 0;
  return base ? base + estresseDe(actor) : 0;
};

/**
 * A conta de receber estresse. Com 10 e recebendo 2, fica com 2 e ganha 1 de
 * exaustão; com 8 e recebendo 3, fica com 1 e ganha 1 de exaustão.
 * @returns {{estresse: number, exaustao: number}}
 */
export function somarEstresse(atual, ganho) {
  let estresse = Math.max(0, Math.round(Number(atual) || 0)) + Math.max(0, Math.round(Number(ganho) || 0));
  let exaustao = 0;
  while (estresse > ESTRESSE_MAX) {
    estresse -= ESTRESSE_MAX;
    exaustao += 1;
  }
  return { estresse, exaustao };
}

/**
 * Dá ou tira estresse do personagem. O que transborda vira exaustão na
 * mesma hora; tirar nunca passa de zero e não mexe na exaustão.
 * @returns {Promise<{estresse: number, exaustao: number, totalExaustao: number, mudou: number}>}
 *   o estresse que ficou, a exaustão ganha agora, a exaustão total e quanto
 *   o estresse mudou de fato.
 */
export async function aplicarEstresse(actor, delta) {
  const antes = estresseDe(actor);
  const pontos = Math.round(Number(delta) || 0);
  const conta = pontos >= 0
    ? somarEstresse(antes, pontos)
    : { estresse: Math.max(0, antes + pontos), exaustao: 0 };
  if (conta.estresse !== antes) await actor.update({ "system.estresse": conta.estresse });
  const totalExaustao = conta.exaustao
    ? await aplicarExaustao(actor, conta.exaustao) : nivelExaustao(actor);
  return { ...conta, totalExaustao, mudou: conta.estresse - antes };
}
