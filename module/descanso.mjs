/**
 * Descanso do grupo: o mestre pede, cada jogador escolhe o que o personagem
 * faz enquanto descansa, e o descanso recupera como uma cena, mais o que as
 * ações escolhidas dão.
 *
 * O pedido sai da ficha do Grupo como um card por membro, só para quem é dono
 * dele. É do card que o jogador abre as ações (ver DescansoApp), e o
 * personagem guarda a mensagem em que já descansou: o mesmo card não
 * descansa duas vezes.
 */
import { PYRO } from "./config.mjs";
import { esc, loc } from "./ui.mjs";
import { flagsDe, flagsDoSistema, SYSTEM_ID } from "./sistema.mjs";
import { aplicarExaustao, nivelExaustao } from "./efeitos.mjs";
import { aplicarEstresse } from "./estresse.mjs";
import { registrarUso, progridePorUso, tipoPraticado } from "./progressao.mjs";
import { aprendizadosDe, avancarAprendizado } from "./aprendizado.mjs";


/**
 * Qualidades do descanso, da pior para a melhor. `acoes` é quanto cabe de
 * ações no descanso (o normal dá 2, e cada degrau soma ou tira 1).
 * `estresse` é quanto ele tira sozinho, e `guarda` por quanto a AGI é
 * multiplicada na Guarda que ele devolve. Exaustão nenhum descanso tira por
 * conta própria: ela só sai com a ação de repousar.
 */
export const QUALIDADES = {
  pessimo: { label: "PYRO.Descanso.Qualidade.pessimo", acoes: 0, estresse: 0, guarda: 0.5 },
  ruim: { label: "PYRO.Descanso.Qualidade.ruim", acoes: 1, estresse: 0, guarda: 0.5 },
  normal: { label: "PYRO.Descanso.Qualidade.normal", acoes: 2, estresse: 5, guarda: 1 },
  confortavel: { label: "PYRO.Descanso.Qualidade.confortavel", acoes: 3, estresse: 10, guarda: 2 },
  luxuoso: { label: "PYRO.Descanso.Qualidade.luxuoso", acoes: 4, estresse: 10, guarda: 2 }
};

/** Quanto de Vida um Tratar ferimentos devolve. */
export const FORMULA_DE_TRATAR = "1d4";

/** Quanto de estresse cada ação de relaxar tira. */
export const ESTRESSE_POR_RELAXAR = 5;

/**
 * O que dá para fazer durante o descanso, e quantas ações cada vez custa.
 * Uma ação pode ser feita mais de uma vez: dois Meditar recuperam o dobro,
 * dois Praticar treinam duas perícias. `escolhe` diz o que a ação pede a
 * quem a faz (uma perícia, um recurso), e `quantas` se é uma escolha por vez
 * ("porVez") ou uma só para todas ("uma"). As que ainda não têm mecânica só
 * aparecem no card do descanso.
 */
export const ACOES = {
  meditar: { custo: 1, escolhe: "recurso", quantas: "porVez" },
  praticar: { custo: 1, escolhe: "praticavel", quantas: "porVez" },
  aprender: { custo: 1, escolhe: "aprendizado", quantas: "uma", variavel: true },
  tratar: { custo: 1 },
  ajeitar: { custo: 1 },
  relaxar: { custo: 1 },
  repousar: { custo: 2 },
  fabricar: { custo: 1 },
  pesquisar: { custo: 1 },
  preparar: { custo: 1 },
  cuidar: { custo: 1 }
};

/** Quantas ações as escolhas ocupam: { chave: { vezes } }. */
export function acoesGastas(escolhas = {}) {
  return Object.entries(escolhas).reduce((soma, [chave, e]) =>
    soma + (ACOES[chave]?.custo ?? 0) * Math.max(0, Math.floor(Number(e?.vezes) || 0)), 0);
}

/**
 * Os recursos que o personagem pode meditar: os que a ficha dele mostra,
 * menos vida, estamina e vontade. Mana só de quem tem magia, energia só de
 * quem tem feitiçaria e os de raça só de quem tem o caminho que os concede.
 */
export function recursosMeditaveis(actor) {
  const sys = actor?.system ?? {};
  return Object.keys(sys.recursos ?? {}).filter(chave => {
    if (["pv", "guarda", "estamina", "vontade"].includes(chave)) return false;
    if (chave === "mana") return !!sys.temMagia;
    if (chave === "energia") return !!sys.temFeiticos;
    return (sys.recursosConcedidos ?? []).includes(chave);
  }).map(chave => ({
    id: chave,
    nome: loc(PYRO.recursosCustom?.[chave]?.label ?? `PYRO.Recursos.${chave}`)
  }));
}

/**
 * O que dá para praticar: tudo que sobe de nível pelo uso (perícia, runa,
 * técnica, feitiço). A habilidade comum fica de fora enquanto o nível dela
 * for editado à mão, porque não há contador para o uso cair; a que é
 * feitiço tem (ver progridePorUso).
 */
export function praticaveis(actor) {
  const ordem = ["pericia", "tecnica", "runa", "habilidade"];
  return actor.items.filter(i => progridePorUso(i) && ordem.includes(i.type))
    .sort((a, b) => ordem.indexOf(a.type) - ordem.indexOf(b.type) || a.name.localeCompare(b.name))
    .map(i => ({ id: i.id, nome: `${i.name} (${tipoPraticado(i)})` }));
}

/** O que cada ação deixa escolher nesta ficha: [{ id, nome }] por tipo. */
export function opcoesDeEscolha(actor) {
  return {
    recurso: recursosMeditaveis(actor),
    praticavel: praticaveis(actor),
    // Aprendizados em andamento, com as ações feitas e as que faltam.
    aprendizado: aprendizadosDe(actor).map(a => ({
      id: a.id, nome: `${a.nome} (${a.feitas ?? 0}/${a.conta.acoes})`
    })),
    pericia: actor.items.filter(i => i.type === "pericia")
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(i => ({ id: i.id, nome: i.name }))
  };
}

/** O texto do estresse que a qualidade tira sozinha, ou "" quando não tira. */
export function textoDoEstresse(qualidade) {
  const valor = QUALIDADES[qualidade]?.estresse ?? 0;
  return valor ? loc("PYRO.Descanso.TiraEstresse", { n: valor }) : "";
}

/** "1 ação", "3 ações". */
export const textoDeAcoes = n => (n === 1 ? loc("PYRO.Descanso.UmaAcao") : loc("PYRO.Descanso.NAcoes", { n }));

/** Quem recebe o card de um ator: os donos dele e o mestre. */
function destinatarios(actor) {
  return game.users
    .filter(u => u.isGM || actor.testUserPermission(u, "OWNER"))
    .map(u => u.id);
}

/**
 * Pergunta a qualidade e manda um card de descanso para cada membro. Não
 * recupera ninguém: quem recupera é o jogador, ao escolher as ações.
 */
export async function pedirDescanso(membros) {
  if (!game.user.isGM || !membros.length) return;
  const qualidade = await foundry.applications.api.DialogV2.wait({
    window: { title: loc("PYRO.Descanso.Pedir") },
    content: `<p class="hint">${loc("PYRO.Descanso.PedirDica")}</p>`,
    buttons: Object.entries(QUALIDADES).reverse().map(([chave, q]) => ({
      action: chave, label: loc(q.label)
    })),
    rejectClose: false
  });
  if (!QUALIDADES[qualidade]) return;

  for (const actor of membros) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      whisper: destinatarios(actor),
      content: `<div class="pyro-chat pyro-descanso-card">
        <p><strong>${loc("PYRO.Descanso.Realizado", { qualidade: loc(QUALIDADES[qualidade].label) })}</strong></p>
        <button type="button" class="pyro-escolher-descanso">
          <i class="fa-solid fa-campground"></i> ${loc("PYRO.Descanso.Escolher")}</button>
      </div>`,
      flags: flagsDoSistema({ descanso: { qualidade, atorUuid: actor.uuid } })
    });
  }
}

/** Botão do card: abre as ações para o dono do personagem. */
export function prepararBotaoDescanso(message, element, abrir) {
  const dados = flagsDe(message)?.descanso;
  const botao = element.querySelector(".pyro-escolher-descanso");
  if (!dados || !botao) return;
  const actor = fromUuidSync(dados.atorUuid);
  if (flagsDe(actor)?.descansoFeito === message.id) {
    botao.disabled = true;
    botao.innerHTML = `<i class="fa-solid fa-check"></i> ${loc("PYRO.Descanso.Feito")}`;
    return;
  }
  botao.addEventListener("click", () => {
    if (!actor?.isOwner) return ui.notifications.warn(loc("PYRO.Descanso.SemPermissao"));
    abrir({ actor, qualidade: dados.qualidade, mensagemId: message.id });
  });
}

/**
 * Descansa: a cena passa, o estresse cai e cada ação escolhida faz o dela,
 * uma vez para cada vez que foi escolhida.
 *
 * @param {Actor} actor
 * @param {object} opts
 * @param {string} opts.qualidade chave de QUALIDADES.
 * @param {string} opts.mensagemId o card de onde o descanso saiu.
 * @param {object} opts.escolhas { meditar: { vezes: 2, alvos: ["mana",
 *   "energiaNatural"] }, praticar: { vezes, alvos: [id, id] }, aprender:
 *   { vezes, alvos: [id] }, repousar: { vezes }, ... }.
 */
export async function descansar(actor, { qualidade, mensagemId, escolhas = {} }) {
  const q = QUALIDADES[qualidade];
  if (!q || !actor?.isOwner) return false;
  if (flagsDe(actor)?.descansoFeito === mensagemId) {
    ui.notifications.warn(loc("PYRO.Descanso.JaDescansou"));
    return false;
  }
  if (acoesGastas(escolhas) > q.acoes) {
    ui.notifications.warn(loc("PYRO.Descanso.AcoesDemais", { max: q.acoes }));
    return false;
  }
  const vezes = chave => Math.max(0, Math.floor(Number(escolhas[chave]?.vezes) || 0));
  // Marca antes de recuperar: um segundo clique no meio das idas ao
  // servidor descansaria duas vezes.
  await actor.setFlag(SYSTEM_ID, "descansoFeito", mensagemId);

  await actor.recuperarCena({ aviso: false });
  const linhas = [];
  const recursos = actor.system.recursos;

  /* --- Vida: não volta por cena, só aqui (DET + 1) ----------------------- */
  const pv = recursos.pv;
  const cura = Math.min(PYRO.pvNoDescanso(actor.system.det), Math.max(0, pv.max - pv.value));
  if (cura > 0) {
    await actor.update({ "system.recursos.pv.value": pv.value + cura });
    linhas.push(loc("PYRO.Descanso.Vida", { valor: cura }));
  }

  /*
   * --- Guarda: AGI no descanso normal, metade nos piores e o dobro nos
   * melhores. Ajeitar o equipamento vem depois, num card próprio.
   */
  const guarda = actor.system.recursos.guarda;
  // A armadura segura também o que o descanso devolve: a eficiência da categoria.
  const daQualidade = Math.floor(actor.system.atributos.agi.total * q.guarda
    * (actor.system.conjunto?.eficienciaAgi ?? 1));
  const voltou = Math.min(daQualidade, Math.max(0, guarda.max - guarda.value));
  if (voltou > 0) {
    await actor.update({ "system.recursos.guarda.value": guarda.value + voltou });
    linhas.push(loc("PYRO.Descanso.Guarda", { valor: voltou }));
  }

  /*
   * --- Meditar: INT a mais, além da cena, no recurso escolhido em cada vez.
   * Duas meditações podem ir para o mesmo recurso ou para dois.
   */
  if (vezes("meditar")) {
    const int = actor.system.atributos.int.total;
    const meditaveis = recursosMeditaveis(actor);
    const ganho = new Map();
    for (let i = 0; i < vezes("meditar"); i++) {
      const alvo = meditaveis.find(r => r.id === escolhas.meditar.alvos?.[i]) ?? meditaveis[0];
      if (alvo) ganho.set(alvo, (ganho.get(alvo) ?? 0) + int);
    }
    const update = {};
    for (const [alvo, valor] of ganho) {
      const rec = recursos[alvo.id];
      update[`system.recursos.${alvo.id}.value`] = Math.min(rec.max, rec.value + valor);
      linhas.push(loc("PYRO.Descanso.Meditou", { valor, recurso: esc(alvo.nome) }));
    }
    if (ganho.size) await actor.update(update);
  }

  /* --- Estresse: o do descanso e 5 por vez que relaxou ------------------ */
  const tiraEstresse = q.estresse + vezes("relaxar") * ESTRESSE_POR_RELAXAR;
  if (tiraEstresse > 0) {
    const ficou = await aplicarEstresse(actor, -tiraEstresse);
    // Quem não tinha estresse não perde nada, e o card não diz que perdeu.
    if (ficou.mudou < 0) linhas.push(loc("PYRO.Descanso.Estresse", { valor: -ficou.mudou }));
  }

  /* --- Exaustão: só sai com repouso profundo, 1 por vez ------------------ */
  const tiraExaustao = vezes("repousar");
  if (tiraExaustao > 0) {
    const antes = nivelExaustao(actor);
    const depois = await aplicarExaustao(actor, -tiraExaustao);
    // Quem não tinha exaustão não perde nada, e o card não diz que perdeu.
    if (antes > depois) linhas.push(loc("PYRO.Descanso.Exaustao", { valor: antes - depois }));
  }

  /* --- Praticar: um uso rotineiro em cada coisa escolhida ---------------- */
  const praticadas = (escolhas.praticar?.alvos ?? []).slice(0, vezes("praticar"))
    .map(id => actor.items.get(id)).filter(Boolean);
  for (const item of praticadas) {
    await registrarUso(item, "rotineira");
    linhas.push(loc("PYRO.Descanso.Praticou", { pericia: esc(item.name) }));
  }

  /* --- Aprender com professor: as ações vão para o aprendizado escolhido - */
  if (vezes("aprender")) {
    const linha = await avancarAprendizado(actor, escolhas.aprender?.alvos?.[0], vezes("aprender"));
    if (linha) linhas.push(linha);
  }

  /* --- As que ainda não têm mecânica: só ficam registradas -------------- */
  for (const chave of ["fabricar", "pesquisar", "preparar", "cuidar"]) {
    if (vezes(chave)) {
      linhas.push(loc(`PYRO.Descanso.Acao.${chave}`, { acoes: textoDeAcoes(vezes(chave) * ACOES[chave].custo) }));
    }
  }

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="pyro-chat pyro-descanso-card">
      <p><strong>${loc("PYRO.Descanso.Descansou", {
        nome: esc(actor.name), qualidade: loc(q.label)
      })}</strong></p>
      <p class="pyro-nota">${loc("PYRO.Chat.NovaCena")}</p>
      ${linhas.length ? `<ul>${linhas.map(l => `<li>${l}</li>`).join("")}</ul>` : ""}
    </div>`
  });

  /*
   * Tratar ferimentos cura 1d4 de Vida, em si ou num companheiro: um card
   * por vez, cada um com a rolagem, e o botão de curar do rodapé aplica em
   * quem estiver selecionado (ver injetarRodape). Dois tratamentos podem ir
   * para duas pessoas.
   */
  for (let i = 0; i < vezes("tratar"); i++) {
    const roll = await new Roll(FORMULA_DE_TRATAR).evaluate();
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="pyro-chat pyro-descanso-card">
        <p>${loc("PYRO.Descanso.Tratou", { nome: esc(actor.name) })}</p>
        ${await roll.render()}
        <p>${loc("PYRO.Descanso.Cura", { valor: roll.total })}</p>
      </div>`,
      rolls: [roll],
      flags: flagsDoSistema({ cura: 0, curaVida: roll.total })
    });
  }

  /*
   * Ajeitar equipamento devolve INT de Guarda, em si ou num companheiro: o
   * mesmo card com botão do Tratar ferimentos, só que para a Guarda.
   */
  const int = actor.system.atributos.int.total;
  for (let i = 0; i < vezes("ajeitar"); i++) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="pyro-chat pyro-descanso-card">
        <p>${loc("PYRO.Descanso.Ajeitou", { nome: esc(actor.name) })}</p>
        <p>${loc("PYRO.Descanso.CuraDeGuarda", { valor: int })}</p>
      </div>`,
      flags: flagsDoSistema({ cura: int })
    });
  }
  return true;
}

/** As ações com o rótulo, o custo e o benefício, para a janela. */
export function acoesParaEscolher() {
  return Object.entries(ACOES).map(([chave, a]) => ({
    chave,
    nome: loc(`PYRO.Descanso.Opcao.${chave}.nome`),
    beneficio: loc(`PYRO.Descanso.Opcao.${chave}.beneficio`),
    duracao: a.variavel ? loc("PYRO.Descanso.Variavel") : textoDeAcoes(a.custo),
    custo: a.custo,
    escolhe: a.escolhe ?? null,
    quantas: a.quantas ?? null
  }));
}
