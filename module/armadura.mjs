/**
 * Armaduras (SRD 7.5): o peso de armadura de cada peça, a categoria do
 * conjunto vestido e o que ela muda na ficha — Guarda, movimento, defesa por
 * região e desvantagens.
 *
 * Tudo aqui é conta pura sobre os itens: a ficha (actor-data.mjs), os testes
 * e o descanso leem daqui.
 */
import { PYRO } from "./config.mjs";
import { equipado, escudo } from "./inventario-regras.mjs";

/** A região do corpo que a peça protege com a Defesa local dela, ou null. */
export const regiaoDaPeca = item => PYRO.armadura.regiaoDaParte[item?.system?.parte] ?? null;

/** A região de defesa de uma parte do golpe (braço direito > braços). */
export const regiaoDoGolpe = parte => PYRO.armadura.regiaoDoGolpe[parte] ?? PYRO.armadura.regiaoPadrao;

/**
 * O peso de armadura da peça. O número escrito à mão manda; sem ele, sai do
 * tipo, em dobro no peitoral. Peça sem tipo não é armadura e pesa 0.
 */
export function pesoDeArmadura(item) {
  const a = item?.system?.armadura ?? {};
  if (a.peso !== null && a.peso !== undefined && a.peso !== "") return Math.max(0, Number(a.peso) || 0);
  const base = PYRO.armadura.tipos[a.tipo]?.peso ?? 0;
  return base * (item.system.parte === PYRO.armadura.parteEmDobro ? 2 : 1);
}

/**
 * A DEF de uma peça: as Defesas Física e Energética, gerais e locais, cada
 * uma contada uma vez. Mental e defesa por tipo de dano ficam de fora.
 */
export function defDaPeca(item) {
  const sys = item?.system ?? {};
  const n = v => Number(v) || 0;
  return n(sys.defesas?.categorias?.fisico) + n(sys.defesas?.categorias?.energetico)
    + n(sys.defesaLocal?.fisico) + n(sys.defesaLocal?.energetico);
}

/** A categoria de um peso total de armadura: a primeira faixa em que ele cabe. */
export function categoriaDoPeso(peso) {
  const lista = Object.entries(PYRO.armadura.categorias);
  const [chave, cfg] = lista.find(([, c]) => peso <= c.ate) ?? lista.at(-1);
  return { chave, ...cfg };
}

/**
 * As peças que entram no conjunto: o que está vestido na cabeça, no
 * peitoral, nas mãos e nos pés, e o escudo empunhado. O escudo de pulso não
 * ocupa mão: é vestido nas mãos, e entra como peça.
 */
export function pecasDoConjunto(itens) {
  const lista = [...(itens ?? [])];
  return lista.filter(item => {
    if (item.type !== "equipamento" || item.system.categoria === "artefato") return false;
    if (!equipado(item, lista)) return false;
    if (escudo(item)) return PYRO.armadura.contaEscudoEmpunhado === true;
    return item.system.parte in PYRO.armadura.regiaoDaParte;
  });
}

/**
 * O conjunto vestido: peso de armadura, categoria, DEF e a Defesa local de
 * cada região.
 *
 * @returns {{peso: number, categoria: string, label: string, eficienciaAgi: number,
 *   multiplicadorDef: number, desvantagens: number, def: number, guardaDef: number,
 *   locais: Record<string, {fisico: number, energetico: number}>}}
 */
export function conjuntoDe(itens) {
  const pecas = pecasDoConjunto(itens);
  const peso = pecas.reduce((t, p) => t + pesoDeArmadura(p), 0);
  // A Defesa do escudo é geral, e soma na DEF como a das peças (SRD 7.5).
  const def = pecas.reduce((t, p) => t + defDaPeca(p), 0);
  // Região, só a peça de armadura tem: o escudo protege o corpo todo.
  const deArmadura = pecas.filter(p => !escudo(p));
  const locais = Object.fromEntries(PYRO.armadura.regioes.map(r => [r, { fisico: 0, energetico: 0 }]));
  for (const peca of deArmadura) {
    const regiao = regiaoDaPeca(peca);
    if (!regiao) continue;
    locais[regiao].fisico += Number(peca.system.defesaLocal?.fisico) || 0;
    locais[regiao].energetico += Number(peca.system.defesaLocal?.energetico) || 0;
  }
  const { chave, label, eficienciaAgi, multiplicadorDef, desvantagens } = categoriaDoPeso(peso);
  return {
    peso, categoria: chave, label, eficienciaAgi, multiplicadorDef, desvantagens,
    def, guardaDef: def * multiplicadorDef, locais
  };
}

/**
 * Metros por ação de Mover, antes dos bônus: metade da AGI no conjunto Leve
 * ou Médio, AGI x 0,375 no Pesado, e o menor entre FOR e AGI dividido por 4
 * no Ultrapesado. Arredonda para baixo no fim.
 */
export function movimentoDoConjunto(categoria, { agi = 0, forca = 0 } = {}) {
  const regra = PYRO.armadura.categorias[categoria]?.movimento ?? "metade";
  if (regra === "tresOitavos") return Math.floor(agi * 0.375);
  if (regra === "menorPorQuatro") return Math.floor(Math.min(forca, agi) / 4);
  return Math.floor(agi / 2);
}

/**
 * Quantas desvantagens o conjunto dá a um teste. Vale para todo teste de AGI
 * ou de DES, e para Furtividade com qualquer atributo — uma vez só: a
 * Furtividade com DES não paga duas vezes.
 *
 * @param {object} opcoes
 * @param {string} [opcoes.atributo]   o atributo do teste.
 * @param {boolean} [opcoes.furtividade] o teste é de Furtividade.
 */
export function desvantagensDoConjunto(actor, { atributo = null, furtividade = false } = {}) {
  const n = Number(actor?.system?.conjunto?.desvantagens) || 0;
  if (!n) return 0;
  return PYRO.armadura.atributosPenalizados.includes(atributo) || furtividade ? n : 0;
}

/** A linha que as janelas de teste mostram quando o conjunto pesa no teste. */
export function dicaDoConjunto(actor, { atributo = null, qualquer = false } = {}) {
  const conjunto = actor?.system?.conjunto;
  if (!conjunto?.desvantagens) return "";
  if (!qualquer && !PYRO.armadura.atributosPenalizados.includes(atributo)) return "";
  return game.i18n.format("PYRO.Armadura.DicaTeste", {
    categoria: game.i18n.localize(conjunto.label), n: conjunto.desvantagens
  });
}

/**
 * Onde o golpe pega (SRD 5.4): 1d10 de localização, para o card do ataque.
 * @returns {Promise<{parte: string, roll: Roll, html: string}>}
 */
export async function rolarLocalDoGolpe() {
  const roll = await new Roll("1d10").evaluate();
  const parte = PYRO.parteDoDado(roll.total);
  return {
    parte, roll,
    html: `<p class="pyro-nota pyro-local-golpe">${game.i18n.format("PYRO.Golpe.LocalDado", {
      parte: game.i18n.localize(PYRO.partesDoGolpe[parte].label), face: roll.total
    })}</p>`
  };
}
