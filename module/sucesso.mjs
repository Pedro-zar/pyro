/**
 * Níveis de sucesso: quanto um teste passou ou falhou, e não só se passou.
 *
 *   falhou por 10 ou mais   falha catastrófica
 *   falhou por 3 a 9        falha
 *   falhou por 1 ou 2       quase sucesso (ainda é uma falha)
 *   passou por 0 a 4        sucesso
 *   passou por 5 a 9        sucesso bom
 *   passou por 10 ou mais   sucesso extraordinário
 *
 * A tabela mora em PYRO.niveisDeSucesso. É de todo o sistema; quem a usa
 * decide o que cada nível rende.
 */
import { PYRO } from "./config.mjs";
import { loc } from "./ui.mjs";

/**
 * @param {number|null} total o total da rolagem; null é falha automática
 *   (pool zerada), que conta como um total de zero.
 * @param {number} nd a dificuldade que valeu, já com os ajustes do teste.
 * @returns {{chave: string, passou: boolean, margem: number, label: string}}
 */
export function nivelDeSucesso(total, nd) {
  const margem = (Number(total) || 0) - (Number(nd) || 0);
  let achado = PYRO.niveisDeSucesso[0];
  for (const nivel of PYRO.niveisDeSucesso) if (margem >= nivel.de) achado = nivel;
  return { chave: achado.chave, passou: achado.passou, margem, label: achado.label };
}

/** A linha do card com o nível de sucesso. */
export function htmlNivelDeSucesso(nivel) {
  return `<p class="pyro-resultado ${nivel.passou ? "sucesso" : "falha"} pyro-nivel-${nivel.chave}">${loc(nivel.label)}</p>`;
}
