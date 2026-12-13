/**
 * Contas das transformações que não dependem do documento: a aparência que
 * as formas ligadas pedem e a manutenção que elas cobram com o tempo.
 *
 * Quem entra, sai e cobra é o ator (ver PyroActor). Aqui fica só o que dá
 * para decidir olhando os dados, para a regra ser a mesma na ficha, no card
 * e no relógio: quais formas o ator tem, o prazo, o que o fim cobra e as
 * frases do que foi pago.
 */
import { PYRO } from "./config.mjs";
import { calcularFormula, custoDaLinha } from "./dados.mjs";
import { loc } from "./ui.mjs";
import { flagsDe } from "./sistema.mjs";
import { UNIDADE_PADRAO, contaEmTurnos, daUnidade, turnosDe } from "./duracao.mjs";


/**
 * A imagem e o token que as formas ligadas pedem, na ordem em que o
 * personagem entrou nelas. Cada campo é decidido sozinho: a última forma que
 * troca o retrato manda no retrato, e a última que troca o token manda no
 * token. Null quando nenhuma forma mexe naquilo, que é o sinal para voltar
 * ao original.
 */
export function aparenciaDasFormas(formas) {
  const ultima = campo => (formas ?? [])
    .map(forma => String(forma?.system?.aparencia?.[campo] ?? "").trim())
    .filter(Boolean)
    .at(-1) ?? null;
  return { retrato: ultima("retrato"), token: ultima("token") };
}

/**
 * O "a cada" da manutenção, na unidade escolhida. Aceita fórmula ("@nvl":
 * todo turno no nível 1, a cada 2 no nível 2), e nunca vale menos que 1:
 * conta que dá zero, campo vazio ou fórmula que não fecha cobram toda vez.
 */
export function vezesDoIntervalo(item) {
  const escrito = String(item?.system?.manutencao?.intervalo ?? "").trim();
  return Math.max(1, Math.floor(calcularFormula(escrito, item?.getRollData?.() ?? {})));
}

/** De quantos em quantos turnos a forma cobra a manutenção. Zero é nunca. */
export function intervaloDaManutencao(item) {
  const unidade = PYRO.unidadesDeManutencao[item?.system?.manutencao?.unidade];
  return unidade ? vezesDoIntervalo(item) * unidade.turnos : 0;
}

/**
 * O que a forma cobra a cada intervalo, por recurso, já com a fórmula
 * resolvida no nível atual da habilidade. Só os recursos que um custo pode
 * tirar: PV fica de fora, como no fim da forma, porque o que tira vida é
 * dano. A estamina que faltar sai dos PV na hora de pagar, como em qualquer
 * custo (ver pagarCustos).
 */
export function custoDaManutencao(item) {
  if (item?.system?.transformaComIntencao) return manutencaoDaEscala(item);
  const dados = item?.getRollData?.() ?? {};
  const cobra = {};
  for (const { recurso, valor: formula } of item?.system?.manutencao?.custos ?? []) {
    if (!PYRO.recursosDeGasto().includes(recurso)) continue;
    const valor = Math.max(0, Math.round(calcularFormula(String(formula ?? ""), dados)));
    if (valor > 0) cobra[recurso] = (cobra[recurso] ?? 0) + valor;
  }
  return cobra;
}

/**
 * Quantas cobranças cabem no tempo que passou, e o que sobra para a próxima.
 *
 * O tempo só conta enquanto a forma estava ligada: fora de combate uma hora
 * passa de uma vez, e uma forma de um minuto não pode ser cobrada pelos
 * outros cinquenta e nove. `restam` é o que faltava do prazo quando o tempo
 * começou a correr, ou null numa forma sem prazo.
 *
 * A manutenção é o preço de continuar. O intervalo que fecha no mesmo
 * instante em que o prazo acaba não é cobrado, porque ali a forma não
 * continua: uma forma de três minutos a 1 por minuto paga 2.
 */
export function cobrancasDaManutencao({ acumulado = 0, turnos = 1, restam = null, intervalo = 0 }) {
  if (!(intervalo > 0)) return { vezes: 0, resto: 0 };
  const semPrazo = restam === null || restam === undefined;
  const falta = semPrazo ? Infinity : Math.max(0, Number(restam) || 0);
  const ligada = Math.max(0, Math.min(turnos, falta));
  const total = (Number(acumulado) || 0) + ligada;
  const acaba = ligada >= falta;
  const vezes = Math.floor((acaba ? total - 1 : total) / intervalo);
  return { vezes: Math.max(0, vezes), resto: total - Math.max(0, vezes) * intervalo };
}

/**
 * Quantas das cobranças devidas o personagem consegue pagar. Recurso que
 * falta limita a conta. Estamina não limita, porque o que falta dela sai dos
 * PV (ver pagarCustos). Numa hora de estrada com mana para vinte minutos, a
 * forma paga os vinte e cai, em vez de cair sem pagar nada.
 */
export function cobrancasPagaveis(cobra, recursos, vezes) {
  let pagaveis = vezes;
  for (const [chave, valor] of Object.entries(cobra ?? {})) {
    if (chave === "estamina" || !(valor > 0)) continue;
    const atual = Math.max(0, Number(recursos?.[chave]?.value) || 0);
    pagaveis = Math.min(pagaveis, Math.floor(atual / valor));
  }
  return Math.max(0, pagaveis);
}

/** Nome do recurso como o card escreve. */
export const nomeDoRecurso = chave =>
  loc(PYRO.recursosCustom?.[chave]?.label ?? `PYRO.Recursos.${chave}`);

/**
 * A manutenção da transformação com Intenção: cada linha da aba Escala cobra
 * pela mesma curva do custo de entrada (base 1: 1, 3, 6, 10), com os pontos
 * que cada escalamento recebeu quando a forma começou. Fora da forma vale um
 * ponto em cada, que é o que a ficha anuncia.
 */
function manutencaoDaEscala(item) {
  const escala = item.system.escala ?? {};
  const pontos = flagsDe(marcadorDeForma(item.actor, item.id))?.escala?.pontos ?? {};
  const cobra = {};
  (escala.escalamentos ?? []).forEach((_, indice) => {
    const n = Math.max(1, Math.round(Number(pontos[indice]) || 1));
    for (const linha of escala.manutencao ?? []) {
      if (!PYRO.recursosDeGasto().includes(linha.recurso)) continue;
      const valor = custoDaLinha(linha, n);
      if (valor > 0) cobra[linha.recurso] = (cobra[linha.recurso] ?? 0) + valor;
    }
  });
  return cobra;
}

/**
 * "1 de estamina a cada 1 minuto". Vazio quando a forma não cobra nada com o
 * tempo, para o card e a ficha não anunciarem uma manutenção que não existe.
 */
export function textoDaManutencao(item) {
  const intervalo = vezesDoIntervalo(item);
  const unidade = PYRO.unidadesDeManutencao[item?.system?.manutencao?.unidade];
  const cobra = custoDaManutencao(item);
  if (!intervaloDaManutencao(item) || !Object.keys(cobra).length) return "";
  const custos = Object.entries(cobra)
    .map(([chave, valor]) => loc("PYRO.Transformacao.Manutencao.Parcela",
      { valor, recurso: nomeDoRecurso(chave) }))
    .join(", ");
  return loc("PYRO.Transformacao.Manutencao.Texto", {
    custos, n: intervalo, unidade: loc(intervalo === 1 ? unidade.um : unidade.varios)
  });
}

/* -------------------------------------------------------------------------- */
/*  Transformações: seleção e prazo                                           */
/* -------------------------------------------------------------------------- */

/** Habilidades marcadas como transformação, na ordem da ficha. */
export function transformacoesDoAtor(actor) {
  return actor?.items
    .filter(i => i.type === "habilidade" && i.system.ehTransformacao)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)) ?? [];
}

/** O efeito que conta o prazo de uma forma, se ela estiver ligada. */
export function marcadorDeForma(actor, itemId) {
  return (actor?.effects ?? []).find(e => flagsDe(e)?.transformacao === itemId) ?? null;
}

/**
 * Quanto a forma dura, com a fórmula já resolvida no nível atual da
 * habilidade. Null quando a forma não tem prazo — ela fica até o jogador sair.
 */
export function duracaoDaForma(item, variaveis = null) {
  const escrito = String(item?.system?.duracao?.valor ?? "").trim();
  if (!escrito) return null;
  // As variáveis da Intenção chegam por fora: o marcador que as guarda ainda
  // não existe quando o prazo dele é calculado.
  const dados = variaveis ? { ...item.getRollData(), ...variaveis } : item.getRollData();
  const bruto = Math.floor(calcularFormula(escrito, dados));
  if (!(bruto > 0)) return null;
  const unidade = item.system.duracao.unidade || UNIDADE_PADRAO;
  /*
   * Em segundos o prazo é arredondado para os turnos que o relógio vai contar
   * (10s cabem em 2 turnos, ou seja 12s), que é o número guardado no
   * marcador. Anunciar o escrito faria o card dizer 10 e a ficha mostrar 12
   * no instante seguinte.
   */
  const valor = contaEmTurnos(unidade) ? daUnidade(turnosDe(bruto, unidade), unidade) : bruto;
  return { valor, unidade };
}

/**
 * O que pagarCustos devolveu, em frases de card: a estamina, os PV que
 * cobriram a estamina que faltou e cada recurso gasto.
 */
export function textosDoPagamento(pago) {
  const frases = [];
  for (const [chave, valor] of Object.entries(pago ?? {})) {
    if (!(valor > 0)) continue;
    if (chave === "daEstamina") frases.push(game.i18n.format("PYRO.Chat.CustoEstamina", { valor }));
    else if (chave === "dosPv") frases.push(game.i18n.format("PYRO.Chat.CustoPv", { valor }));
    else if (chave === "daCondensacao") frases.push(game.i18n.format("PYRO.Chat.CustoCondensacao", { valor }));
    else frases.push(game.i18n.format("PYRO.Chat.CustoRecurso", { valor, recurso: nomeDoRecurso(chave) }));
  }
  return frases;
}

/** "12 turnos", na unidade em que o prazo foi escrito. */
export function textoDePrazo({ valor, unidade }) {
  return `${valor} ${game.i18n.localize(
    PYRO.unidadesDeDuracao[unidade]?.curto ?? unidade)}`;
}

/**
 * Quanto sai de um recurso quando a forma acaba: o que a linha pede, limitado
 * ao que o personagem tem. "Zerar" leva tudo o que sobrou; "gastar" resolve a
 * fórmula escrita (aceita @nvl, como a duração) e arredonda.
 *
 * O limite é do lado do personagem de propósito: a forma já caiu, e cobrar
 * mais do que existe viraria dívida ou dano que ninguém pediu.
 */
export function gastoDoFim(linha, atual, dados = null) {
  const valor = Number(atual);
  if (!Number.isFinite(valor) || valor <= 0) return 0;
  if (linha?.modo === "zerar") return valor;
  const pedido = Math.max(0, Math.round(calcularFormula(String(linha?.valor ?? ""), dados)));
  return Math.min(valor, pedido);
}
