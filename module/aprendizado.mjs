/**
 * Aprender com professor (SRD 4.5): uma ação de descanso com dois lados. O
 * aluno investe ações de descanso num aprendizado, que pode atravessar
 * vários descansos, e quando as ações necessárias fecham o professor rola
 * Ensino contra o ND do que está sendo ensinado.
 *
 * Os aprendizados em andamento moram numa flag do aluno, porque é ele que
 * investe o tempo e é na ficha dele que o desconto da falha fica guardado.
 */
import { PYRO } from "./config.mjs";
import { esc, formularioDoAtor, loc } from "./ui.mjs";
import { SYSTEM_ID, flagsDe, flagsDoSistema } from "./sistema.mjs";
import { registrarUso, progridePorUso, tipoPraticado } from "./progressao.mjs";
import { campoSelect, campoCheckbox, garantirPericia } from "./teste.mjs";


/** Os aprendizados em andamento do aluno: { id: dados }. */
const guardados = aluno => foundry.utils.deepClone(flagsDe(aluno)?.aprendizados ?? {});

/**
 * ND do teste de Ensino e ações que o aprendizado pede (SRD 4.5).
 *
 * ND = 10 + a penalidade da dificuldade + a da área. Ações = 10 menos a DET
 * do aluno e a do professor, mais 1 a cada 2 de ND acima de 10. Acelerar
 * dobra as penalidades e depois corta as ações pela metade, para baixo como
 * todo arredondamento (SRD 1.6). As penalidades dobradas também pesam nas
 * ações, porque elas sobem o ND. A falha anterior desconta 2 de cada, e o
 * desconto entra por último.
 *
 * O aluno com Aprendizado Rápido (Humano, SRD 3.3) acelera sem dobrar as
 * penalidades: só as ações caem pela metade.
 */
/** O aluno tem a habilidade Aprendizado Rápido? */
export const aprendeRapido = aluno => (aluno?.items ?? []).some(i => i.type === "habilidade"
  && PYRO.normalizarTexto(i.name) === PYRO.normalizarTexto(PYRO.NOME_APRENDIZADO_RAPIDO));

export function contaDoAprendizado(dados, aluno, professor) {
  const pen = (PYRO.aprendizado.areas[dados.area]?.penalidade ?? 0)
    + (PYRO.aprendizado.dificuldades[dados.dificuldade]?.penalidade ?? 0);
  const dets = (Number(aluno?.system?.det) || 0) + (Number(professor?.system?.det) || 0);
  const penalidade = dados.acelerar && !aprendeRapido(aluno) ? pen * 2 : pen;
  const nd = 10 + penalidade;
  let acoes = 10 - dets + Math.floor(penalidade / 2);
  if (dados.acelerar) acoes = Math.floor(acoes / 2);
  return {
    acoes: Math.max(1, acoes - (Number(dados.desconto?.acoes) || 0)),
    nd: Math.max(0, nd - (Number(dados.desconto?.nd) || 0))
  };
}

/** Os aprendizados do aluno, já com o professor e a conta de cada um. */
export function aprendizadosDe(aluno) {
  return Object.entries(guardados(aluno)).map(([id, dados]) => {
    const professor = fromUuidSync(dados.professorUuid);
    return { id, ...dados, professor, conta: contaDoAprendizado(dados, aluno, professor) };
  });
}

/** Quem pode ensinar: personagens e NPCs do mundo, menos o próprio aluno. */
function professoresPossiveis(aluno) {
  return game.actors.filter(a => ["personagem", "npc"].includes(a.type) && a.uuid !== aluno.uuid)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Janela de um aprendizado novo: o que se aprende, a área, a dificuldade,
 * quem ensina e se vai acelerar. O item ligado é opcional, e é nele que a
 * falha conta como prática.
 */
export async function novoAprendizado(aluno) {
  if (!aluno?.isOwner) return null;
  const professores = professoresPossiveis(aluno);
  if (!professores.length) return ui.notifications.warn(loc("PYRO.Aprendizado.SemProfessor"));
  const opcoes = (tabela) => Object.fromEntries(Object.entries(tabela)
    .map(([k, v]) => [k, `${loc(v.label)} (+${v.penalidade})`]));
  const itens = {
    "": loc("PYRO.Aprendizado.SemItem"),
    ...Object.fromEntries(aluno.items.filter(progridePorUso)
      .map(i => [i.id, `${i.name} (${tipoPraticado(i)})`]))
  };
  const res = await formularioDoAtor(aluno, {
    titulo: loc("PYRO.Aprendizado.Novo"),
    rotuloOk: "PYRO.Aprendizado.Criar",
    conteudo: `<div class="form-group"><label>${loc("PYRO.Aprendizado.Nome")}</label>
        <input type="text" name="nome" required></div>`
      + campoSelect("professorUuid", "PYRO.Aprendizado.Professor",
        Object.fromEntries(professores.map(p => [p.uuid, esc(p.name)])), professores[0].uuid)
      + campoSelect("area", "PYRO.Aprendizado.Area", opcoes(PYRO.aprendizado.areas), "geral")
      + campoSelect("dificuldade", "PYRO.Aprendizado.Dificuldade",
        opcoes(PYRO.aprendizado.dificuldades), "rotineira")
      + campoSelect("itemId", "PYRO.Aprendizado.Item", itens, "")
      + campoCheckbox("acelerar", "PYRO.Aprendizado.Acelerar")
  });
  if (!res) return null;
  const id = foundry.utils.randomID();
  await aluno.setFlag(SYSTEM_ID, `aprendizados.${id}`, {
    nome: String(res.nome ?? "").trim() || loc("PYRO.Aprendizado.SemNome"),
    professorUuid: res.professorUuid,
    area: res.area,
    dificuldade: res.dificuldade,
    itemId: res.itemId ?? "",
    acelerar: !!res.acelerar,
    feitas: 0,
    desconto: { acoes: 0, nd: 0 }
  });
  return id;
}

/**
 * Investe ações de descanso num aprendizado. Quando fecham as ações
 * necessárias, sai o card com o botão do teste de Ensino para o professor.
 * @returns {Promise<string|null>} a linha do card do descanso.
 */
export async function avancarAprendizado(aluno, id, acoes) {
  const todos = guardados(aluno);
  const dados = todos[id];
  if (!dados || acoes <= 0) return null;
  const professor = fromUuidSync(dados.professorUuid);
  const conta = contaDoAprendizado(dados, aluno, professor);
  const feitas = Math.min(conta.acoes, (Number(dados.feitas) || 0) + acoes);
  await aluno.setFlag(SYSTEM_ID, `aprendizados.${id}.feitas`, feitas);

  if (feitas >= conta.acoes) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: aluno }),
      content: `<div class="pyro-chat pyro-aprendizado">
        <p><strong>${loc("PYRO.Aprendizado.Pronto", { nome: esc(dados.nome) })}</strong></p>
        <p class="pyro-nota">${loc("PYRO.Aprendizado.TesteDe", {
          professor: esc(professor?.name ?? "?"), nd: conta.nd
        })}</p>
        <button type="button" class="pyro-teste-ensino">
          <i class="fa-solid fa-chalkboard-user"></i> ${loc("PYRO.Aprendizado.RolarEnsino")}</button>
      </div>`,
      flags: flagsDoSistema({ ensino: { alunoUuid: aluno.uuid, id, nd: conta.nd } })
    });
  }
  return loc("PYRO.Aprendizado.Avancou", { nome: esc(dados.nome), feitas, total: conta.acoes });
}

/**
 * O resultado do Ensino no aluno. Sucesso fecha o aprendizado; a falha conta
 * como prática rotineira no item ligado e deixa a próxima tentativa 2 ações
 * mais curta e 2 de ND mais fácil.
 */
export async function resolverAprendizado(aluno, id, sucesso) {
  const dados = guardados(aluno)[id];
  if (!dados) return;
  const item = dados.itemId ? aluno.items.get(dados.itemId) : null;
  if (sucesso) {
    await aluno.unsetFlag(SYSTEM_ID, `aprendizados.${id}`);
  } else {
    await aluno.setFlag(SYSTEM_ID, `aprendizados.${id}`, {
      ...dados,
      feitas: 0,
      desconto: {
        acoes: (Number(dados.desconto?.acoes) || 0) + 2,
        nd: (Number(dados.desconto?.nd) || 0) + 2
      }
    });
    if (progridePorUso(item)) await registrarUso(item, "rotineira");
  }
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: aluno }),
    content: `<p>${loc(sucesso ? "PYRO.Aprendizado.Aprendeu" : "PYRO.Aprendizado.Falhou", {
      aluno: esc(aluno.name), nome: esc(dados.nome)
    })}</p>`
  });
}

/**
 * Botões dos cards de aprendizado: o teste de Ensino, rolado por quem é dono
 * do professor, e o registro do resultado, clicado por quem é dono do aluno
 * quando os dois não são a mesma pessoa.
 */
export function prepararBotoesDeEnsino(message, element) {
  const ensino = flagsDe(message)?.ensino;
  const botao = element.querySelector(".pyro-teste-ensino");
  if (ensino && botao) {
    if (flagsDe(message)?.ensinoFeito) {
      botao.disabled = true;
    } else {
      botao.addEventListener("click", () => rolarEnsino(message, ensino));
    }
  }
  const resultado = flagsDe(message)?.resultadoEnsino;
  const registrar = element.querySelector(".pyro-registrar-ensino");
  if (resultado && registrar) {
    if (flagsDe(message)?.ensinoRegistrado) {
      registrar.disabled = true;
      return;
    }
    registrar.addEventListener("click", async () => {
      const aluno = await fromUuid(resultado.alunoUuid);
      if (!aluno?.isOwner) return ui.notifications.warn(loc("PYRO.Aprendizado.SoDonoAluno"));
      registrar.disabled = true;
      await resolverAprendizado(aluno, resultado.id, resultado.sucesso);
      if (message.isOwner) await message.setFlag(SYSTEM_ID, "ensinoRegistrado", true);
    });
  }
}

async function rolarEnsino(message, { alunoUuid, id, nd }) {
  const aluno = await fromUuid(alunoUuid);
  const dados = aluno ? guardados(aluno)[id] : null;
  if (!dados) return ui.notifications.warn(loc("PYRO.Aprendizado.Sumiu"));
  const professor = await fromUuid(dados.professorUuid);
  if (!professor?.isOwner) return ui.notifications.warn(loc("PYRO.Aprendizado.SoDonoProfessor"));
  // Ensino é uma perícia como outra: quem nunca ensinou rola sem treino.
  const pericia = await garantirPericia(professor, PYRO.NOME_PERICIA_ENSINO, { atributos: ["int", "sab"] });
  if (!pericia) return;
  await professor.rolarPericia(pericia, {
    nd,
    aoResolver: async ({ sucesso }) => {
      if (message.isOwner) await message.setFlag(SYSTEM_ID, "ensinoFeito", true);
      if (aluno.isOwner) return resolverAprendizado(aluno, id, sucesso);
      // Outro jogador é dono do aluno: ele confirma pelo card.
      return ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: professor }),
        content: `<div class="pyro-chat pyro-aprendizado">
          <p>${loc(sucesso ? "PYRO.Aprendizado.EnsinoSucesso" : "PYRO.Aprendizado.EnsinoFalha", {
            nome: esc(dados.nome) })}</p>
          <button type="button" class="pyro-registrar-ensino">
            <i class="fa-solid fa-check"></i> ${loc("PYRO.Aprendizado.Registrar")}</button>
        </div>`,
        flags: flagsDoSistema({ resultadoEnsino: { alunoUuid, id, sucesso } })
      });
    }
  });
}
