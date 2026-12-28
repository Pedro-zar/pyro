/**
 * Teste oposto (SRD 1.3 e 1.6): dois atores rolam, cada um o seu teste, e o
 * total de um é a dificuldade do outro.
 *
 * O mestre só pede: escolhe os dois lados na janela (apps/teste-oposto.mjs)
 * e posta um card com um botão para cada lado. Quem controla cada ator rola o
 * seu, com a própria Força de Vontade, e a rolagem sai num card próprio. O
 * cliente do mestre junta as duas no pedido e, quando os dois rolaram, posta
 * o resultado: o vencedor, o critério de desempate e a classe de cada lado
 * medida contra o total do outro, com o botão de contar uso.
 *
 * É o mestre que junta porque só ele pode escrever no card que ele postou, e
 * o resultado precisa olhar para os dois lados ao mesmo tempo.
 */
import { PYRO } from "./config.mjs";
import { formulaTeste, poolDoAtributo } from "./dados.mjs";
import { classificarRolagem, poolDoTeste, htmlClasseDaRolagem, bonusPorNivel } from "./progressao.mjs";
import {
  aplicarExaustaoNoTeste, aplicarVontadeNoTeste, valorComInspiracao, htmlVontadeGasta,
  ehPericiaDeRegra, camposDeTeste, campoSelect, efeitosDaPericia, aplicarEfeitosDePericia
} from "./teste.mjs";
import { dicaMentais, ajusteDeFurtividade } from "./condicoes.mjs";
import { htmlFalhaAutomatica } from "./chat.mjs";
import { temDonoJogador, donosDe } from "./tecnica.mjs";
import { esc, formularioDoAtor, loc } from "./ui.mjs";
import { SYSTEM_ID, flagsDe, flagsDoSistema, naFila, souMestreAtivo } from "./sistema.mjs";


export const LADOS = ["a", "b"];

/**
 * Os testes que o ator pode fazer, para o select da janela. O valor diz o
 * tipo e a chave ("atr:for", "per:<id>") porque um atributo e uma perícia
 * dividem o mesmo select.
 */
export function testesDoAtor(actor) {
  const atributos = Object.entries(PYRO.atributos)
    .map(([chave, label]) => ({ valor: `atr:${chave}`, nome: loc(label) }));
  const pericias = (actor?.items ?? []).filter(i => i.type === "pericia")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(i => ({ valor: `per:${i.id}`, nome: i.name }));
  return { atributos, pericias };
}

/**
 * A perícia escolhida, se for perícia, e os atributos que o teste aceita.
 * Teste de atributo aceita só o próprio atributo.
 */
export function resolverTeste(actor, teste) {
  const [tipo, id] = String(teste ?? "").split(":");
  if (tipo === "per") {
    const pericia = actor?.items?.get(id);
    if (pericia?.type === "pericia") {
      const aceitos = pericia.system.atributos?.length ? pericia.system.atributos : Object.keys(PYRO.atributos);
      return { pericia, aceitos };
    }
  }
  return { pericia: null, aceitos: [PYRO.atributos[id] ? id : Object.keys(PYRO.atributos)[0]] };
}

/** O nome do teste: "FOR", "Atletismo" ou "Atletismo (DES)" quando o atributo já é sabido. */
function rotuloDoTeste(actor, teste, atributo = null) {
  const { pericia, aceitos } = resolverTeste(actor, teste);
  const deAtributo = loc(PYRO.atributos[atributo ?? aceitos[0]] ?? "");
  if (!pericia) return deAtributo;
  return atributo ? `${esc(pericia.name)} (${deAtributo})` : esc(pericia.name);
}

/**
 * Um lado antes de rolar: o atributo, os ajustes do teste e a pool sem a
 * Força de Vontade. A pool fica guardada porque a classe de cada lado só sai
 * depois que o outro rolar, e a Vontade não entra nessa medida (SRD 3b).
 *
 * O modificador é o bônus fixo final, já com exaustão e nível da perícia: é
 * ele que o desempate compara quando ninguém está se defendendo.
 */
export function prepararLado(actor, escolha = {}) {
  const { pericia, aceitos } = resolverTeste(actor, escolha.teste);
  const atributo = aceitos.includes(escolha.atributo) ? escolha.atributo : aceitos[0];
  const opts = { bonus: escolha.bonus, vantagem: escolha.vantagem, desvantagem: escolha.desvantagem };
  aplicarExaustaoNoTeste(actor, opts, atributo);
  if (pericia) {
    const porNivel = bonusPorNivel(Number(pericia.system.progresso?.nivel) || 0);
    opts.bonus += porNivel.bonus;
    opts.vantagem += porNivel.vantagens;
    // A mesma vantagem que a Furtividade tem no teste comum (SRD 6.3).
    if (ehPericiaDeRegra(pericia, PYRO.NOME_PERICIA_FURTIVIDADE)) {
      const furtivo = ajusteDeFurtividade(actor, atributo);
      opts.vantagem += furtivo.vantagem;
      opts.desvantagem += furtivo.desvantagem;
    }
    /*
     * Os efeitos da perícia entram como o nível: antes da pool guardada, que
     * é a que mede a classe. O bônus deles também conta no desempate, porque
     * o desempate compara o bônus fixo final.
     */
    aplicarEfeitosDePericia(opts, efeitosDaPericia(actor, pericia));
  }
  const valor = Number(actor?.system?.atributos?.[atributo]?.total) || 0;
  return {
    actor,
    pericia,
    atributo,
    valor,
    opts,
    pool: poolDoTeste(poolDoAtributo(valor), opts),
    modificador: opts.bonus,
    det: Number(actor?.system?.det) || 0,
    jogador: temDonoJogador(actor)
  };
}

/**
 * Rola um lado já preparado. A Vontade é cobrada aqui, antes do dado, como
 * em todo teste: o ponto foi apostado e o resultado não o devolve.
 * @returns {Promise<object>} o lado com roll, total e falha (pool zerada ou
 *   atributo 1, que perde sem rolar).
 */
export async function rolarLado(lado, escolha = {}) {
  const vontade = await aplicarVontadeNoTeste(lado.actor, escolha);
  const formula = formulaTeste(valorComInspiracao(lado.valor, vontade), {
    ...lado.opts,
    vantagem: lado.opts.vantagem + vontade.beneficio,
    explode: !!lado.pericia?.system.contaSoSucesso
  });
  if (formula === null) return { ...lado, vontade, roll: null, total: null, falha: true };
  const roll = await new Roll(formula).evaluate();
  return { ...lado, vontade, roll, total: roll.total, falha: false };
}

/**
 * Quem vence (SRD 1.6). Maior total vence, e falha automática perde para
 * qualquer rolagem. No empate, nesta ordem: jogador vence não jogador; entre
 * iguais, vence quem se defende; sem defensor, o maior modificador; depois a
 * maior Determinação. Se nada separar, o critério é "sorteio" e o vencedor
 * fica null, para quem chama rolar o 1d2 à vista no card.
 * @param {"a"|"b"|""} defensor
 */
export function decidirVencedor(a, b, defensor = "b") {
  const valor = l => (l.falha ? -Infinity : l.total);
  if (valor(a) !== valor(b)) return { vencedor: valor(a) > valor(b) ? "a" : "b", criterio: "total" };
  if (a.jogador !== b.jogador) return { vencedor: a.jogador ? "a" : "b", criterio: "jogador" };
  if (defensor === "a" || defensor === "b") return { vencedor: defensor, criterio: "defensor" };
  if (a.modificador !== b.modificador) {
    return { vencedor: a.modificador > b.modificador ? "a" : "b", criterio: "modificador" };
  }
  if (a.det !== b.det) return { vencedor: a.det > b.det ? "a" : "b", criterio: "det" };
  return { vencedor: null, criterio: "sorteio" };
}

/**
 * A classe de cada lado, medida contra o total do outro. Quem falhou sem
 * rolar não tem classe, como no teste comum. Contra quem falhou sem rolar a
 * dificuldade é zero.
 */
export function classeDoLado(lado, outro) {
  if (lado.falha) return null;
  return classificarRolagem({ ...lado.pool, nd: outro.falha ? 0 : outro.total });
}

/* -------------------------------------------------------------------------- */
/*  O pedido do mestre                                                        */
/* -------------------------------------------------------------------------- */

/** Quem vê os cards de um teste privado: os mestres e quem mais for preciso. */
const mestres = () => game.users.filter(u => u.isGM).map(u => u.id);

/**
 * Posta o card do pedido. Cada lado leva o ator, o teste e o que o mestre
 * já impôs (bônus, vantagens, desvantagens da cena), que entram somados ao
 * que o jogador escrever na janela dele.
 * @param {{a: object, b: object}} lados { actor, teste, bonus, vantagem, desvantagem }.
 * @param {object} [opcoes]
 * @param {"a"|"b"|""} [opcoes.defensor] quem se defende, para o desempate.
 * @param {boolean} [opcoes.privado] só o mestre e os donos dos dois atores veem.
 */
export async function pedirTesteOposto(lados, { defensor = "b", privado = false } = {}) {
  const guardados = {};
  const linhas = [];
  for (const l of LADOS) {
    const { actor, teste, bonus = 0, vantagem = 0, desvantagem = 0 } = lados[l] ?? {};
    if (!actor) return null;
    guardados[l] = { actorUuid: actor.uuid, teste, bonus, vantagem, desvantagem };
    const ajustes = textoDosAjustes(guardados[l]);
    linhas.push(`<div class="pyro-oposto-lado" data-lado="${l}">
      <p class="pyro-oposto-nome"><strong>${esc(actor.name)}</strong> · ${rotuloDoTeste(actor, teste)}${
        ajustes ? ` <span class="pyro-nota">(${ajustes})</span>` : ""}</p>
      <button type="button" class="pyro-oposto-rolar" data-lado="${l}">
        <i class="fa-solid fa-dice"></i> ${loc("PYRO.Oposto.RolarLado", { nome: esc(actor.name) })}</button>
    </div>`);
  }
  const donos = privado
    ? [...new Set([...mestres(), ...LADOS.flatMap(l => donosDe(lados[l].actor))])] : null;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: loc("PYRO.Oposto.Titulo") }),
    content: `<div class="pyro-chat pyro-oposto">
      <p><strong>${loc("PYRO.Oposto.Pedido")}</strong></p>${linhas.join("")}</div>`,
    flags: flagsDoSistema({ oposto: { lados: guardados, defensor, privado, resultados: {} } }),
    ...(donos ? { whisper: donos } : {})
  });
}

/** "+1, 2 vant., 1 desv.": o que o mestre impôs a um lado. */
function textoDosAjustes({ bonus = 0, vantagem = 0, desvantagem = 0 }) {
  return [
    bonus ? loc("PYRO.Oposto.AjusteBonus", { n: bonus > 0 ? `+${bonus}` : bonus }) : null,
    vantagem ? loc("PYRO.Oposto.AjusteVantagem", { n: vantagem }) : null,
    desvantagem ? loc("PYRO.Oposto.AjusteDesvantagem", { n: desvantagem }) : null
  ].filter(Boolean).join(", ");
}

/**
 * Os botões do pedido: cada um rola o seu lado, e só para quem controla o
 * ator. O lado que já rolou mostra isso no lugar do botão.
 */
export function prepararBotoesDoOposto(message, element) {
  const oposto = flagsDe(message)?.oposto;
  if (!oposto) return;
  for (const botao of element.querySelectorAll(".pyro-oposto-rolar")) {
    const lado = botao.dataset.lado;
    if (oposto.resultados?.[lado]) {
      botao.disabled = true;
      botao.innerHTML = `<i class="fa-solid fa-check"></i> ${loc("PYRO.Oposto.Rolou")}`;
      continue;
    }
    botao.addEventListener("click", async () => {
      botao.disabled = true;
      const feito = await rolarMeuLado(message, lado).catch(erro => {
        console.error("PYRO | falha no teste oposto", erro);
        return false;
      });
      if (!feito) botao.disabled = false;
    });
  }
}

/**
 * A janela de quem rola um lado: o atributo (quando a perícia aceita mais de
 * um), os ajustes dele e a Força de Vontade. O que o mestre impôs já vem
 * somado, e a dica diz quanto.
 * @returns {Promise<boolean>} false quando não rolou.
 */
async function rolarMeuLado(message, lado) {
  const oposto = flagsDe(message)?.oposto;
  const pedido = oposto?.lados?.[lado];
  if (!pedido) return false;
  if (oposto.resultados?.[lado]) return false;
  const actor = await fromUuid(pedido.actorUuid);
  if (!actor?.isOwner) {
    ui.notifications.warn(loc("PYRO.Uso.SemPermissao"));
    return false;
  }
  const { pericia, aceitos } = resolverTeste(actor, pedido.teste);
  const atributoOpts = Object.fromEntries(aceitos.map(k => [k, loc(PYRO.atributos[k])]));
  const ajustes = textoDosAjustes(pedido);
  const res = await formularioDoAtor(actor, {
    titulo: loc("PYRO.Oposto.TituloLado", { teste: rotuloDoTeste(actor, pedido.teste) }),
    conteudo: (pericia && aceitos.length > 1
      ? campoSelect("atributo", "PYRO.Pericia.Atributo", atributoOpts, aceitos[0]) : "")
      + camposDeTeste(actor, {
        dica: [ajustes ? loc("PYRO.Oposto.DoMestre", { ajustes }) : null, dicaMentais(actor)]
          .filter(Boolean).join(" "),
        comND: false
      })
  });
  if (!res) return false;
  const escolha = {
    ...res,
    teste: pedido.teste,
    bonus: (Number(res.bonus) || 0) + (Number(pedido.bonus) || 0),
    vantagem: (Number(res.vantagem) || 0) + (Number(pedido.vantagem) || 0),
    desvantagem: (Number(res.desvantagem) || 0) + (Number(pedido.desvantagem) || 0)
  };
  const rolado = await rolarLado(prepararLado(actor, escolha), escolha);
  const resultado = {
    actorUuid: actor.uuid,
    nome: actor.name,
    teste: pedido.teste,
    atributo: rolado.atributo,
    total: rolado.total,
    falha: rolado.falha,
    pool: rolado.pool,
    modificador: rolado.modificador,
    det: rolado.det,
    jogador: rolado.jogador,
    periciaUuid: rolado.pericia?.uuid ?? null
  };
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: loc("PYRO.Oposto.RolagemDe", { teste: rotuloDoTeste(actor, pedido.teste, rolado.atributo) }),
    content: `<div class="pyro-chat pyro-teste">${rolado.roll ? await rolado.roll.render() : htmlFalhaAutomatica()}
      ${htmlVontadeGasta(rolado.vontade)}</div>`,
    rolls: rolado.roll ? [rolado.roll] : [],
    sound: rolado.roll ? CONFIG.sounds.dice : undefined,
    flags: flagsDoSistema({ opostoRolagem: { pedidoId: message.id, lado, resultado } }),
    ...(oposto.privado ? { whisper: [...new Set([...mestres(), game.user.id])] } : {})
  });
  return true;
}

/**
 * No cliente do mestre ativo: cada rolagem que chega entra no pedido, e
 * quando os dois lados rolaram sai o card do resultado. Em fila por pedido,
 * porque os dois lados podem rolar quase juntos.
 */
export function aoCriarMensagemOposto(message) {
  const rolagem = flagsDe(message)?.opostoRolagem;
  if (!rolagem || !souMestreAtivo()) return;
  const pedido = game.messages.get(rolagem.pedidoId);
  if (!pedido) return;
  return naFila(pedido, async () => {
    const oposto = flagsDe(game.messages.get(pedido.id))?.oposto;
    if (!oposto || oposto.resolvido || oposto.resultados?.[rolagem.lado]) return;
    const resultados = { ...oposto.resultados, [rolagem.lado]: rolagem.resultado };
    const completo = LADOS.every(l => resultados[l]);
    await pedido.update({
      [`flags.${SYSTEM_ID}.oposto.resultados.${rolagem.lado}`]: rolagem.resultado,
      ...(completo ? { [`flags.${SYSTEM_ID}.oposto.resolvido`]: true } : {})
    });
    if (completo) await cardDoResultado(oposto, resultados);
  });
}

/** O card final: os dois totais, quem venceu, por quê, e a classe de cada lado. */
async function cardDoResultado(oposto, resultados) {
  const { a, b } = resultados;
  const decisao = decidirVencedor(a, b, oposto.defensor);
  let sorteio = null;
  if (!decisao.vencedor) {
    sorteio = await new Roll("1d2").evaluate();
    decisao.vencedor = sorteio.total === 1 ? "a" : "b";
  }
  const partes = LADOS.map(l => {
    const lado = resultados[l];
    const outro = l === "a" ? b : a;
    const venceu = decisao.vencedor === l;
    const pericia = lado.periciaUuid ? fromUuidSync(lado.periciaUuid) : null;
    const actor = fromUuidSync(lado.actorUuid);
    // Percepção só progride com sucesso, então o botão só sai para quem venceu.
    const conta = pericia && (!pericia.system.contaSoSucesso || venceu);
    return `<div class="pyro-oposto-lado${venceu ? " vencedor" : ""}">
      <p class="pyro-oposto-nome"><strong>${esc(lado.nome)}</strong> · ${
        rotuloDoTeste(actor, lado.teste, lado.atributo)}: <strong class="numero">${
        lado.falha ? loc("PYRO.Chat.FalhaAutomatica") : lado.total}</strong></p>
      ${htmlClasseDaRolagem(classeDoLado(lado, outro), conta ? pericia : null)}
    </div>`;
  });
  const donos = oposto.privado
    ? [...new Set([...mestres(), ...LADOS.flatMap(l => {
      const actor = fromUuidSync(resultados[l].actorUuid);
      return actor ? donosDe(actor) : [];
    })])] : null;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: loc("PYRO.Oposto.Titulo") }),
    content: `<div class="pyro-chat pyro-oposto">${partes.join("")}
      <p class="pyro-resultado sucesso">${loc("PYRO.Oposto.Vence", { nome: esc(resultados[decisao.vencedor].nome) })}</p>
      ${decisao.criterio === "total" ? ""
        : `<p class="pyro-nota">${loc(`PYRO.Oposto.Criterio.${decisao.criterio}`,
          { valor: sorteio?.total ?? "" })}</p>`}
      ${sorteio ? await sorteio.render() : ""}
    </div>`,
    rolls: sorteio ? [sorteio] : [],
    ...(donos ? { whisper: donos } : {})
  });
}
