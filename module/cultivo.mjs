/**
 * As duas ações do cultivo: cultivar (juntar energia) e romper o nível
 * (gastá-la para subir a Condensação de QI). As duas são testes da perícia
 * Cultivo, e o que rendem sai do nível de sucesso (sucesso.mjs).
 *
 * As contas de nível e de energia ficam em cultivo-regras.mjs. Os estágios
 * seguintes (fundação, núcleo) seguem a mesma linha: outro ND de cultivar e
 * outra coisa em que gastar a energia.
 */
import { PYRO } from "./config.mjs";
import { htmlClasseDaRolagem, flagsDaClasse, ndAjustado } from "./progressao.mjs";
import { formularioDoAtor, loc } from "./ui.mjs";
import { dicaMental } from "./condicoes.mjs";
import {
  campoNumero, campoCheckbox, campoSelect, camposDeTeste, aplicarExaustaoNoTeste, formulaComVontade,
  classeDoTeste, htmlVontadeGasta, textoDoND, periciaPorNome, ajudaDaPericia, garantirPericia,
  nomeDaPericiaDeRegra, efeitosDaPericia, aplicarEfeitosDePericia
} from "./teste.mjs";
import { htmlFalhaAutomatica } from "./chat.mjs";
import { flagsDoSistema } from "./sistema.mjs";
import { nivelDeSucesso, htmlNivelDeSucesso } from "./sucesso.mjs";
import { resumoDoCultivo } from "./cultivo-regras.mjs";

/**
 * Um teste de Cultivo contra um ND fixo: a janela comum de perícia (bônus,
 * vantagens, Vontade) com os campos próprios de quem chamou.
 *
 * @returns {Promise<object|null>} null quando a janela foi fechada. Senão
 *   { res, nivel, partes, rolls, flags, textoND }: a resposta do formulário,
 *   o nível de sucesso e o que o card de quem chamou precisa.
 */
async function testeDeCultivo(actor, { titulo, nd, dica = "", extras = "" }) {
  const atributo = PYRO.ATRIBUTO_DO_CULTIVO;
  const achada = periciaPorNome(actor, PYRO.NOME_PERICIA_CULTIVO);
  const daPericia = ajudaDaPericia(achada);
  // Ainda sem a perícia na ficha, os efeitos valem pelo nome dela.
  const dosEfeitos = efeitosDaPericia(actor, achada ?? PYRO.NOME_PERICIA_CULTIVO);

  const res = await formularioDoAtor(actor, {
    titulo,
    conteudo: camposDeTeste(actor, {
      dica: [dica, daPericia.dica || loc("PYRO.Cultivo.SemPericia"), dosEfeitos.dica, dicaMental(actor, atributo)]
        .filter(Boolean).join("<br>"),
      // O ND é da regra: quem rola não mexe nele.
      nd, ndFixo: true,
      extras: extras + (achada?.system?.exigeFerramentas
        ? campoCheckbox("semFerramentas", "PYRO.Pericia.SemFerramentas") : "")
    }),
    rotuloOk: "PYRO.Rolar"
  });
  if (!res) return null;

  // O primeiro teste põe a perícia na ficha, para o card contar o uso.
  const pericia = achada ?? await garantirPericia(actor,
    nomeDaPericiaDeRegra(PYRO.NOME_PERICIA_CULTIVO), { atributos: [atributo] });
  const valor = actor.system.atributos[atributo].total;

  const opts = { bonus: res.bonus, vantagem: res.vantagem, desvantagem: res.desvantagem };
  aplicarExaustaoNoTeste(actor, opts, atributo);
  opts.bonus += daPericia.bonus;
  opts.vantagem += daPericia.vantagens;
  aplicarEfeitosDePericia(opts, dosEfeitos);

  const ndFinal = ndAjustado(nd, {
    semTreino: !daPericia.aprendida,
    semFerramentas: !!pericia?.system?.exigeFerramentas && !!res.semFerramentas
  });
  const classe = classeDoTeste(valor, opts, nd);
  const { vontade, formula } = await formulaComVontade(actor, valor, opts, res,
    { explode: !!pericia?.system?.contaSoSucesso });
  // Pool zerada por desvantagens: falha sem rolar, como em todo teste.
  const roll = formula === null ? null : await new Roll(formula).evaluate();
  const nivel = nivelDeSucesso(roll?.total ?? null, ndFinal);
  const contaUso = !pericia?.system?.contaSoSucesso || nivel.passou;

  return {
    res, nivel,
    textoND: textoDoND(nd, ndFinal),
    rolls: roll ? [roll] : [],
    flags: flagsDaClasse(classe, contaUso ? pericia : null),
    // O card: o nível de sucesso, a rolagem, e no fim o uso e a Vontade.
    cabeca: [htmlNivelDeSucesso(nivel), roll ? await roll.render() : htmlFalhaAutomatica()],
    rodape: [htmlClasseDaRolagem(classe, contaUso ? pericia : null), htmlVontadeGasta(vontade)]
  };
}

function publicar(actor, teste, flavor, linhas) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: flavor + teste.textoND,
    content: `<div class="pyro-chat pyro-teste">${
      [...teste.cabeca, ...linhas.map(l => `<p>${l}</p>`), ...teste.rodape].filter(Boolean).join("")}</div>`,
    rolls: teste.rolls,
    flags: flagsDoSistema(teste.flags),
    ...(teste.rolls.length ? { sound: CONFIG.sounds.dice } : {})
  });
}

/** O estado do cultivo e o Caminho dele, ou um aviso para quem não cultiva. */
function cultivoDe(actor) {
  const resumo = resumoDoCultivo(actor);
  const caminho = resumo ? actor.items.get(resumo.caminhoId) : null;
  if (!caminho) {
    ui.notifications.warn(loc("PYRO.Cultivo.SemCaminho"));
    return null;
  }
  return { resumo, caminho };
}

/**
 * Cultivar: um teste de Cultivo contra o ND do estágio. A energia ganha é o
 * talento inato vezes o que o nível de sucesso rende (PYRO.cultivo.ganho),
 * mais a energia extra escrita na janela — que entra depois de tudo, e vale
 * até na falha catastrófica.
 *
 * A regra é uma vez por mês, e quem conta os meses é o mestre.
 * @returns {Promise<number|null>} a energia ganha; null se a janela fechou.
 */
export async function cultivar(actor) {
  const achado = cultivoDe(actor);
  if (!achado) return null;
  const { resumo, caminho } = achado;

  const teste = await testeDeCultivo(actor, {
    titulo: loc("PYRO.Cultivo.Cultivar"),
    nd: resumo.ndCultivar,
    dica: loc("PYRO.Cultivo.CultivarDica", { talento: resumo.talentoEfetivo }),
    extras: campoNumero("energiaExtra", "PYRO.Cultivo.EnergiaExtra", 0)
  });
  if (!teste) return null;

  const vezes = PYRO.cultivo.ganho[teste.nivel.chave] ?? 0;
  const extra = Math.round(Number(teste.res.energiaExtra) || 0);
  const ganho = Math.max(0, resumo.talentoEfetivo * vezes + extra);
  const total = resumo.acumulada + ganho;
  await caminho.update({ "system.cultivo.acumulada": total });

  await publicar(actor, teste, loc("PYRO.Cultivo.CultivarFlavor"), [
    loc(extra ? "PYRO.Cultivo.GanhouComExtra" : "PYRO.Cultivo.Ganhou",
      { ganho, talento: resumo.talentoEfetivo, vezes, extra: extra > 0 ? `+${extra}` : extra }),
    loc("PYRO.Cultivo.Acumulada", { total, necessaria: resumo.proximo?.energia || "—" })
  ]);
  return ganho;
}

/**
 * Romper o nível: um teste de Cultivo contra o ND do próximo nível. Passou,
 * sobe e desconta só a energia que o nível pedia. Falhou, perde em energia
 * acumulada a diferença para o ND (ND 15, tirou 12: perde 3).
 *
 * @returns {Promise<boolean|null>} se subiu; null quando não havia o que
 *   romper ou a janela fechou.
 */
export async function romperNivel(actor) {
  const achado = cultivoDe(actor);
  if (!achado) return null;
  const { resumo, caminho } = achado;
  if (!resumo.podeRomper) {
    ui.notifications.warn(loc(!resumo.proximo ? "PYRO.Cultivo.SemProximo"
      : !resumo.proximo.energia ? "PYRO.Cultivo.NivelIndefinido" : "PYRO.Cultivo.FaltaEnergia"));
    return null;
  }
  const { proximo } = resumo;

  /*
   * O nível que dá atributo pergunta qual já na janela: a escolha sobe junto
   * com o nível, em vez de ficar pendente na ficha.
   */
  const opcoes = Object.fromEntries(PYRO.ATRIBUTOS_FISICOS.map(k => [k, loc(PYRO.atributos[k])]));
  const teste = await testeDeCultivo(actor, {
    titulo: loc("PYRO.Cultivo.RomperTitulo", { nivel: proximo.nivel }),
    nd: proximo.nd,
    dica: loc("PYRO.Cultivo.RomperDica", { energia: proximo.energia }),
    extras: proximo.atributo
      ? campoSelect("atributoDoNivel", "PYRO.Cultivo.AtributoDoNivel", opcoes, PYRO.ATRIBUTOS_FISICOS[0]) : ""
  });
  if (!teste) return null;

  const flavor = loc("PYRO.Cultivo.RomperFlavor", { nivel: proximo.nivel });
  if (!teste.nivel.passou) {
    const perdida = Math.min(resumo.acumulada, Math.max(0, -teste.nivel.margem));
    const total = resumo.acumulada - perdida;
    await caminho.update({ "system.cultivo.acumulada": total });
    await publicar(actor, teste, flavor, [
      loc("PYRO.Cultivo.RomperFalhou", { perdida }),
      loc("PYRO.Cultivo.Acumulada", { total, necessaria: proximo.energia })
    ]);
    return false;
  }

  const total = resumo.acumulada - proximo.energia;
  const escolhido = opcoes[teste.res.atributoDoNivel] ? teste.res.atributoDoNivel : PYRO.ATRIBUTOS_FISICOS[0];
  await caminho.update({
    "system.cultivo.nivel": proximo.nivel,
    "system.cultivo.acumulada": total,
    ...(proximo.atributo ? { [`system.cultivo.atributos.${proximo.nivel}`]: escolhido } : {})
  });
  await publicar(actor, teste, flavor, [
    loc("PYRO.Cultivo.RomperPassou", { nivel: proximo.nivel, energia: proximo.energia }),
    loc(`PYRO.Cultivo.Beneficio.${proximo.nivel}`),
    proximo.atributo ? loc("PYRO.Cultivo.AtributoEscolhido", { atributo: opcoes[escolhido] }) : null
  ].filter(Boolean));
  return true;
}
