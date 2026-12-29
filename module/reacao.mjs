/**
 * O dano que chega numa esquiva ou num bloqueio, escrito no diálogo da
 * reação.
 *
 * Em vez de um ND digitado à mão, quem reage escreve o golpe que vem: um
 * valor por tipo de dano, cada um aceitando conta (12 + 4, 30 / 2). A
 * defesa do personagem sai de cada tipo separadamente, como na aplicação de
 * dano do chat, e o que sobra é o ND real do teste. Assim a esquiva diz na
 * hora se escapou, e o bloqueio diz quanto ainda passa.
 */
import { PYRO } from "./config.mjs";
import { calcularFormula } from "./dados.mjs";
import { esc, loc } from "./ui.mjs";
import { camposDeTeste } from "./teste.mjs";
import { pilhasDe } from "./condicoes.mjs";


/** Dano mental não se esquiva nem se bloqueia (SRD 5.2). */
const reagivel = tipo => PYRO.tiposDano[tipo]?.categoria !== "mental";

/**
 * Opções do tipo de dano: sem tipo primeiro, porque sem tipo não há defesa.
 * O dano mental fica fora da lista, porque a reação não vale contra ele.
 */
function opcoesDeTipo(selecionado = "") {
  const opcoes = {
    "": loc("PYRO.Reacao.SemTipo"),
    ...Object.fromEntries(Object.entries(PYRO.tiposDano)
      .filter(([k]) => reagivel(k))
      .map(([k, v]) => [k, loc(v.label)]))
  };
  return Object.entries(opcoes).map(([valor, rotulo]) =>
    `<option value="${valor}"${valor === selecionado ? " selected" : ""}>${esc(rotulo)}</option>`).join("");
}

/** Uma linha do dano: o valor (aceita conta) e o tipo dele. */
function linhaDeDano(indice, { valor = "", tipo = "" } = {}) {
  return `<div class="pyro-dano-recebido-linha">
    <input type="text" name="danoRecebido.${indice}.valor" value="${esc(String(valor ?? ""))}" placeholder="0" inputmode="decimal" />
    <select name="danoRecebido.${indice}.tipo">${opcoesDeTipo(tipo)}</select>
    <button type="button" class="icone" data-pyro-remover-dano title="${esc(loc("PYRO.Excluir"))}">
      <i class="fa-solid fa-xmark"></i></button>
  </div>`;
}

/** O bloco do diálogo: o campo Dano, com uma linha por tipo e o botão de mais. */
/**
 * @param {Array<{valor: number|string, tipo: string}>} [danos] o golpe que
 *   veio de um card de ataque: as linhas já nascem preenchidas.
 */
export function camposDeDanoRecebido(danos = []) {
  const iniciais = danos.length ? danos : [{}];
  // A região vem do card do ataque; à mão, parte do torso.
  const regiao = PYRO.armadura.regioes.includes(danos.regiao) ? danos.regiao : PYRO.armadura.regiaoPadrao;
  const regioes = PYRO.armadura.regioes.map(r =>
    `<option value="${r}" ${r === regiao ? "selected" : ""}>${esc(loc(`PYRO.Armadura.Regiao.${r}`))}</option>`).join("");
  return `<fieldset class="pyro-dano-recebido">
    <legend>${loc("PYRO.Reacao.Dano")}
      <button type="button" class="icone" data-pyro-adicionar-dano title="${esc(loc("PYRO.Reacao.AdicionarTipo"))}">
        <i class="fa-solid fa-plus"></i></button>
    </legend>
    <div class="pyro-dano-recebido-linhas">${iniciais.map((d, i) => linhaDeDano(i, d)).join("")}</div>
    ${danos.ignoraGuarda ? `<input type="hidden" name="ignoraGuarda" value="1" />
    <p class="pyro-nota">${esc(loc("PYRO.Item.IgnoraGuardaAviso"))}</p>` : ""}
    <label class="pyro-regiao-do-golpe">${esc(loc("PYRO.Armadura.RegiaoDoGolpe"))}
      <select name="regiaoDoGolpe">${regioes}</select></label>
    <p class="pyro-dano-aviso" hidden>${esc(loc("PYRO.Reacao.SemDano"))}</p>
  </fieldset>`;
}

/**
 * Todos os campos de uma reação: os dados base, bônus e vantagens, o dano que
 * chega e a Força de Vontade. A cobertura não é campo: vem da condição
 * Coberto (Tomar cobertura), e a janela só avisa que os dados vão dobrar. A janela própria da reação e o
 * Executor da técnica de reação mostram os mesmos, e a rolagem lê os dois do
 * mesmo jeito.
 *
 * Sem Inspiração Divina: a pool da reação é fixa pelo sistema (d4 no
 * bloqueio, d12 na esquiva) e não sai de atributo nenhum, então não há
 * atributo para dobrar. No lugar do ND vem o dano, por tipo: o ND real é o
 * que sobra depois da defesa de cada tipo.
 */
export function camposDaReacao(actor, tipo, { danos = [] } = {}) {
  const coberto = pilhasDe(actor, "coberto") > 0;
  return camposDeTeste(actor, {
    dica: [
      loc("PYRO.Reacao.Base", { formula: actor.system[`${tipo}Texto`] || "0" }),
      coberto ? loc("PYRO.Reacao.ComCobertura") : null
    ].filter(Boolean).join(" "),
    extras: camposDeDanoRecebido(danos),
    comInspiracao: false,
    comND: false
  });
}

/**
 * O dano de um card de ataque, pronto para as linhas da reação: um valor por
 * tipo, sem o dano mental (a que não se reage) e sem parcela zerada.
 * @param {Array<{tipo: string, total: number}>} danos as flags do card.
 * @returns {Array<{valor: number, tipo: string}>}
 */
/** A região escolhida na janela da reação; sem ela, o torso. */
export const regiaoDaResposta = resposta => (PYRO.armadura.regioes.includes(resposta?.regiaoDoGolpe)
  ? resposta.regiaoDoGolpe : PYRO.armadura.regiaoPadrao);

export function danosParaReagir(danos) {
  const porTipo = new Map();
  for (const d of danos ?? []) {
    const tipo = d?.tipo ?? "";
    const total = Math.max(0, Math.floor(Number(d?.total) || 0));
    if (!total || !reagivel(tipo)) continue;
    porTipo.set(tipo, (porTipo.get(tipo) ?? 0) + total);
  }
  return [...porTipo].map(([tipo, valor]) => ({ valor, tipo }));
}

/**
 * Quanto de dano ainda chega depois da reação. O `nd` já é o golpe com a
 * defesa de cada tipo descontada, e daí em diante o tipo não importa: a
 * esquiva escapa de tudo ou de nada, e o bloqueio tira o que segurou.
 */
export function danoQuePassa(tipo, nd, resultado) {
  const golpe = Math.max(0, Number(nd) || 0);
  const obtido = Math.max(0, Number(resultado) || 0);
  if (tipo === "esquiva") return obtido >= golpe ? 0 : golpe;
  return Math.max(0, golpe - obtido);
}

/**
 * O botão do card da reação que tira da ficha o dano que passou. Sem dano
 * passando não há botão. Os dados moram no próprio botão, como no teste de
 * sobrecarga: o card de falha automática também o carrega.
 */
export function htmlBotaoAplicarReacao(actor, dano, { ignoraGuarda = false } = {}) {
  if (!(dano > 0)) return "";
  return `<div class="pyro-contar-botoes">
    <button type="button" class="pyro-aplicar-reacao" data-ator-uuid="${actor.uuid}" data-dano="${dano}"
            ${ignoraGuarda ? 'data-ignora-guarda="1"' : ""}>
      <i class="fa-solid fa-heart-crack"></i> ${loc("PYRO.Reacao.Aplicar", { dano })}</button>
  </div>`;
}

/**
 * Liga os botões de mais e de tirar do bloco. Os índices só crescem: um
 * índice reaproveitado depois de tirar uma linha do meio juntaria duas
 * linhas no mesmo nome do formulário.
 *
 * O dano é obrigatório. Confirmar sem nenhum valor não fecha a janela: o
 * clique é barrado antes de chegar ao diálogo, e o aviso aparece embaixo
 * das linhas. Linha vazia a mais, junto de uma preenchida, só é ignorada.
 */
export function ligarCamposDeDano(elemento) {
  const bloco = elemento?.querySelector(".pyro-dano-recebido");
  if (!bloco) return;
  const linhas = bloco.querySelector(".pyro-dano-recebido-linhas");
  const aviso = bloco.querySelector(".pyro-dano-aviso");
  let proximo = linhas.children.length;

  const temDano = () => [...linhas.querySelectorAll("input")].some(i => i.value.trim());
  const barrarSemDano = evento => {
    if (temDano()) return;
    evento.preventDefault();
    evento.stopImmediatePropagation();
    bloco.classList.add("invalido");
    if (aviso) aviso.hidden = false;
    linhas.querySelector("input")?.focus();
  };
  // Em captura, no botão e no formulário: o clique no confirmar e o Enter
  // num campo param aqui, antes do diálogo fechar.
  for (const botao of elemento.querySelectorAll('button[type="submit"], button[data-action="ok"]')) {
    botao.addEventListener("click", barrarSemDano, { capture: true });
  }
  elemento.addEventListener("submit", barrarSemDano, { capture: true });
  linhas.addEventListener("input", () => {
    if (!temDano()) return;
    bloco.classList.remove("invalido");
    if (aviso) aviso.hidden = true;
  });
  bloco.addEventListener("click", evento => {
    if (evento.target.closest("[data-pyro-adicionar-dano]")) {
      evento.preventDefault();
      linhas.insertAdjacentHTML("beforeend", linhaDeDano(proximo++));
      linhas.lastElementChild?.querySelector("input")?.focus();
      return;
    }
    const remover = evento.target.closest("[data-pyro-remover-dano]");
    if (remover) {
      evento.preventDefault();
      // A última linha fica: o campo Dano não some do diálogo.
      if (linhas.children.length > 1) remover.closest(".pyro-dano-recebido-linha")?.remove();
      else remover.closest(".pyro-dano-recebido-linha")?.querySelector("input")?.select();
    }
  });
}

/**
 * Lê as linhas do formulário e desconta a defesa de cada tipo.
 *
 * @param {object} resposta o objeto do formulário (chaves "danoRecebido.0.valor").
 * @param {Record<string, number>} defesas as defesas totais do personagem, por tipo.
 * @returns {{linhas: object[], total: number}|null} null quando nenhuma linha
 *   tem valor, e aí a reação não sai.
 */
export function lerDanoRecebido(resposta, defesas = {}) {
  const bruto = foundry.utils.expandObject(resposta ?? {}).danoRecebido ?? {};
  const linhas = [];
  for (const indice of Object.keys(bruto).sort((a, b) => Number(a) - Number(b))) {
    const { valor, tipo = "" } = bruto[indice] ?? {};
    const texto = String(valor ?? "").trim();
    if (!texto || !reagivel(tipo)) continue;
    const dano = Math.max(0, Math.floor(calcularFormula(texto)));
    const defesa = tipo ? Math.max(0, Number(defesas?.[tipo]) || 0) : 0;
    linhas.push({ tipo, texto, dano, defesa, liquido: Math.max(0, dano - defesa) });
  }
  if (!linhas.length) return null;
  return { linhas, total: linhas.reduce((soma, l) => soma + l.liquido, 0) };
}

/**
 * A conta no card: cada tipo com a defesa descontada e o total que virou o
 * ND. "Cortante 12 - 3 = 9 · Calor 8 - 2 = 6 · ND 15".
 */
export function htmlContaDoDano(conta) {
  const partes = conta.linhas.map(l => {
    const rotulo = l.tipo ? loc(PYRO.tiposDano[l.tipo]?.label ?? l.tipo) : loc("PYRO.Reacao.SemTipo");
    return l.defesa
      ? `${esc(rotulo)} ${l.dano} − ${l.defesa} = ${l.liquido}`
      : `${esc(rotulo)} ${l.dano}`;
  });
  return `<p class="pyro-nota pyro-conta-dano">${partes.join(" · ")} · ${
    loc("PYRO.Reacao.DanoTotal", { total: conta.total })}</p>`;
}

/** O que ainda passa depois do bloqueio, e se ele segurou tudo. */
export function htmlDanoRestante(total, bloqueado) {
  const restante = Math.max(0, total - Math.max(0, Number(bloqueado) || 0));
  return `<p class="pyro-dano-restante ${restante ? "passa" : "segurou"}">${
    restante ? loc("PYRO.Reacao.Passa", { dano: restante }) : loc("PYRO.Reacao.Segurou")}</p>`;
}
