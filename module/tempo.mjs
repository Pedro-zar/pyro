/**
 * Relógio do combate: cada turno de equipe que passa vale 6 segundos para
 * todo mundo em cena (SRD 1.7), então é o turno, e não a rodada, que faz as
 * condições queimarem e expirarem. Os turnos das duas equipes contam.
 *
 * A rodada não serve de unidade porque ela estica: dura os turnos que as
 * equipes levam para gastar as ações. Um minuto são sempre dez turnos, e é
 * assim que a Friagem dura o que a regra diz em qualquer luta.
 *
 * Tudo que acontece num turno sai num card só. Um aviso por condição encheria
 * o chat de linhas soltas justamente no momento em que a mesa quer ler rápido
 * o que mudou.
 */
import { PYRO } from "./config.mjs";
import { esc, loc } from "./ui.mjs";
import { SYSTEM_ID, flagsDe, flagsDoSistema, naFila, souMestreAtivo } from "./sistema.mjs";
import { pilhasDe, efeitoDaCondicao } from "./condicoes.mjs";
import { equipeDoAtor, estadoDosTurnos } from "./equipes.mjs";
import { lembrarPosturas } from "./tecnica.mjs";


/**
 * Atores em cena no combate, sem repetir quem tem mais de um token.
 *
 * A conta é por uuid, e não por id: três goblins não vinculados saem do mesmo
 * ator base e compartilham o id, mas cada um tem o seu próprio corpo — pelo id
 * só o primeiro da lista queimaria.
 */
function atoresDoCombate(combate) {
  const vistos = new Set();
  const lista = [];
  for (const combatente of combate?.combatants ?? []) {
    const actor = combatente.actor;
    if (!actor || vistos.has(actor.uuid)) continue;
    vistos.add(actor.uuid);
    lista.push(actor);
  }
  return lista;
}

/**
 * Queima quem está Queimando: 1d6 de calor por pilha, num rolamento só.
 * Queimando 7 rola 7d6 de uma vez, que é a mesma conta e uma linha só no card.
 */
async function queimar(actor, relatos, rolagens) {
  const pilhas = pilhasDe(actor, "queimando");
  if (!pilhas) return;
  const roll = await new Roll(`${pilhas}d6`).evaluate();
  rolagens.push(roll);
  await actor.aplicarDano([{ tipo: "calor", total: roll.total }]);
  relatos.push(loc("PYRO.Tempo.Queimou", {
    nome: esc(actor.name), pilhas, dano: roll.total
  }));
}

/**
 * Sangra quem está sangrando: 1 de PV por pilha, sem dado e sem defesa.
 *
 * O corte já passou pela armadura quando foi aberto — descontar a defesa de
 * novo a cada turno faria o Sangramento não existir para quem veste qualquer
 * coisa, que é justamente quem mais leva golpe.
 */
async function sangrar(actor, relatos) {
  const pilhas = pilhasDe(actor, "sangramento");
  if (!pilhas) return;
  const pvAntes = actor.system.recursos?.pv?.value ?? 0;
  await actor.aplicarDano([{ tipo: "cortante", total: pilhas }], { ignorarDefesa: true });
  /*
   * O relato conta o PV que saiu, e não as pilhas: quem estava com 1 de vida
   * perde 1, e anunciar os 3 do Sangramento faria a mesa procurar dois pontos
   * que nunca existiram.
   */
  const perdeu = Math.max(0, pvAntes - (actor.system.recursos?.pv?.value ?? 0));
  relatos.push(loc("PYRO.Tempo.Sangrou", { nome: esc(actor.name), pilhas, dano: perdeu }));
}

/**
 * Quanto a Regeneração do ator devolve por turno. Um efeito que multiplica o
 * campo pode deixar fração, e PV é contado inteiro.
 */
export const pvDaRegeneracao = actor =>
  Math.max(0, Math.floor(Number(actor.system?.regeneracao) || 0));

/**
 * Regenera: o valor inteiro volta a cada turno, até o máximo.
 *
 * Vem depois do Queimando e do Sangramento, para o card contar o que a
 * Regeneração devolveu do que acabou de sair. Quem está caído também
 * regenera, porque fechar a ferida sozinho é justamente o que o efeito faz.
 */
async function regenerar(actor, relatos) {
  const valor = pvDaRegeneracao(actor);
  if (!valor) return;
  // Como toda cura que não diz outra coisa, a Regeneração repõe a Guarda.
  const guarda = actor.system.recursos?.guarda;
  // Guarda cheia não rende linha no card: seria um relato por turno de algo
  // que não mudou nada.
  if (!guarda || guarda.value >= guarda.max) return;
  const antes = guarda.value;
  await actor.aplicarCura(valor);
  const cura = Math.max(0, (actor.system.recursos?.guarda?.value ?? antes) - antes);
  relatos.push(loc("PYRO.Tempo.Regenerou", { nome: esc(actor.name), valor, cura }));
}

/**
 * Passa um turno para um ator: as condições com prazo perdem um turno, e as
 * que chegam a zero saem.
 *
 * Fora da fila de propósito. Queimar aplica dano, e aplicar dano pode consumir
 * o Molhado, que entra na fila deste mesmo ator — enfileirar aqui faria a
 * chamada de dentro esperar a de fora e o turno travaria sem erro nenhum.
 */
async function passarTurnoDoAtor(actor, relatos, rolagens, ehSeuTurno, virouRodada, turnoQueAcabou = null) {
  await queimar(actor, relatos, rolagens);
  await sangrar(actor, relatos);
  await regenerar(actor, relatos);
  const { relatos: manutencao, caidas } = await actor.manterTransformacoes(1);
  relatos.push(...manutencao);
  await naFila(actor, () => vencerPrazos(actor, relatos, ehSeuTurno, virouRodada, turnoQueAcabou));
  await derrubarFormas(actor, caidas);
}

/**
 * Acaba as formas que não pagaram a manutenção. Vem depois dos prazos, como
 * a forma que vence sozinha: os efeitos de "ao acabar" nascem agora e não
 * perdem logo de saída o tempo que acabou de passar. O card do relógio já
 * disse que a forma caiu, então a saída só avisa se cobrar algo na volta.
 */
async function derrubarFormas(actor, caidas) {
  for (const id of caidas ?? []) await actor.sairDaTransformacao(id, { aviso: false });
}

/** Nome do efeito no relato de expiração. */
function nomeDoEfeito(efeito, flags) {
  const chave = flags.condicao;
  return esc(chave ? loc(PYRO.condicoes[chave]?.label ?? chave)
                   : (flags.rotulo ?? efeito.name));
}

/**
 * Desconta o que passou dos efeitos com prazo e remove os que acabaram.
 *
 * Duas contagens, porque são duas réguas: turno (e segundo, que é a mesma
 * régua) anda a cada turno; rodada anda só quando a rodada vira, já que ela
 * cresce com a quantidade de gente em cena.
 */
async function vencerPrazos(actor, relatos, ehSeuTurno, virouRodada, turnoQueAcabou = null) {
  for (const efeito of [...(actor.effects ?? [])]) {
    const flags = flagsDe(efeito);
    if (!flags) continue;

    const emTurnos = flags.turnos !== null && flags.turnos !== undefined;
    const emRodadas = !emTurnos && virouRodada
      && flags.rodadas !== null && flags.rodadas !== undefined;
    // Sem prazo (Molhado), ou prazo em rodadas num turno que não virou rodada.
    if (!emTurnos && !emRodadas) continue;
    // Efeito que dura "até o fim do próximo turno da sua equipe" só conta os
    // turnos da equipe de quem o carrega. Nos da outra ele não anda.
    if (emTurnos && flags.porTurnoProprio && !ehSeuTurno) continue;

    /*
     * Atordoado recebido no último turno da rodada atravessa a virada dela:
     * sem isso ele sumiria antes de tirar um turno de quem o recebeu. Passa
     * uma vez só, e acaba na virada seguinte.
     */
    if (emRodadas && flags.condicao === "atordoado" && !flags.poupado
      && turnoQueAcabou !== null && Number(flags.turnoRecebido) === turnoQueAcabou) {
      await efeito.update({ [`flags.${SYSTEM_ID}.poupado`]: true });
      continue;
    }

    const campo = emTurnos ? "turnos" : "rodadas";
    const restam = (Number(flags[campo]) || 0) - 1;
    if (restam > 0) {
      await efeito.update({ [`flags.${SYSTEM_ID}.${campo}`]: restam });
      continue;
    }
    // A marca diz a quem escuta a remoção que o card deste relógio já vai
    // contar o que aconteceu (ver a transformação em pyro.mjs): sem ela o
    // mesmo vencimento seria anunciado duas vezes, em duas caixas.
    await efeito.delete({ pyroRelatado: true });
    relatos.push(loc("PYRO.Tempo.Expirou", {
      nome: esc(actor.name), condicao: nomeDoEfeito(efeito, flags)
    }));
  }
}

/**
 * Tempo corrido fora do combate: avança o relógio do mundo e desconta o que
 * passou dos efeitos com prazo dos atores dados, num card só.
 *
 * Diferente do turno de combate, aqui ninguém queima nem regenera: o
 * Queimando e a Regeneração são ritmo de luta, e uma hora de estrada
 * queimando seria uma sentença de morte por aritmética. A manutenção das
 * transformações corre, porque ficar transformado uma hora custa uma hora. E a rodada, que em combate estica com a quantidade de gente,
 * fora dele vale um turno — não há fila esticando nada.
 * @param {Actor[]} atores quem sente o tempo passar.
 * @param {number} segundos quanto tempo corre.
 * @param {string} rotulo o que o card anuncia ("1 hora").
 */
export async function passarTempo(atores, segundos, rotulo) {
  if (game.user.isGM) await game.time.advance(segundos);
  const turnos = PYRO.turnosDeSegundos(segundos);
  const relatos = [];
  for (const actor of atores) {
    if (!actor?.isOwner) continue;
    // A manutenção vem antes dos prazos: a forma que vence nesta passagem
    // ainda paga pelo tempo em que esteve ligada.
    const { relatos: manutencao, caidas } = await actor.manterTransformacoes(turnos);
    relatos.push(...manutencao);
    await naFila(actor, () => vencerTempoCorrido(actor, turnos, relatos));
    await derrubarFormas(actor, caidas);
  }
  // O tempo corrido fora de combate passa para as áreas de todas as cenas.
  await vencerAreas(game.scenes ?? [], turnos);
  return ChatMessage.create({
    content: `<div class="pyro-chat pyro-turno">
      <header class="pyro-turno-topo">
        <h3>${loc("PYRO.Tempo.TituloTempo")}</h3>
        <span class="pyro-item-meta">${esc(rotulo)}</span>
      </header>
      ${relatos.length
        ? `<ul class="pyro-turno-lista">${relatos.map(r => `<li>${r}</li>`).join("")}</ul>`
        : `<p class="pyro-nota">${loc("PYRO.Tempo.NadaExpirou")}</p>`}
    </div>`
  });
}

/**
 * Desconta o tempo das áreas postas no mapa (ver posicionarArea) e apaga as
 * que venceram. A de 1 turno é a instantânea: some no primeiro turno que
 * passa. Só quem é dono da região mexe nela; as outras ficam para o cliente
 * do mestre, que passa o turno do combate. Sem card: uma explosão que some
 * no turno seguinte não é notícia.
 *
 * @param {Scene[]} cenas onde o tempo passou.
 * @param {number} turnos quantos turnos passaram.
 */
async function vencerAreas(cenas, turnos) {
  for (const cena of cenas) {
    for (const regiao of cena?.regions ?? []) {
      const restam = Number(flagsDe(regiao)?.prazoArea);
      if (!Number.isFinite(restam) || !regiao.isOwner) continue;
      const novo = restam - turnos;
      if (novo > 0) await regiao.setFlag(SYSTEM_ID, "prazoArea", novo);
      else await regiao.delete();
    }
  }
}

/** Desconta os turnos corridos dos prazos de um ator e recolhe o que venceu. */
async function vencerTempoCorrido(actor, turnos, relatos) {
  for (const efeito of [...(actor.effects ?? [])]) {
    const flags = flagsDe(efeito);
    const emTurnos = flags && flags.turnos !== null && flags.turnos !== undefined;
    const emRodadas = flags && !emTurnos
      && flags.rodadas !== null && flags.rodadas !== undefined;
    if (emTurnos || emRodadas) {
      const campo = emTurnos ? "turnos" : "rodadas";
      const restam = (Number(flags[campo]) || 0) - turnos;
      if (restam > 0) {
        await efeito.update({ [`flags.${SYSTEM_ID}.${campo}`]: restam });
        continue;
      }
      await efeito.delete({ pyroRelatado: true });
      relatos.push(loc("PYRO.Tempo.Expirou", {
        nome: esc(actor.name), condicao: nomeDoEfeito(efeito, flags)
      }));
      continue;
    }
    /*
     * Efeito de fora do sistema com duração nativa em segundos: o relógio
     * avançado já o venceu (ele deixou de valer sozinho), aqui só se recolhe
     * o cadáver para a ficha não acumular efeitos mortos.
     */
    const d = efeito.duration;
    if (Number.isFinite(d?.value) && Number(d.remaining) <= 0) {
      await efeito.delete({ pyroRelatado: true });
      relatos.push(loc("PYRO.Tempo.Expirou", {
        nome: esc(actor.name), condicao: esc(efeito.name)
      }));
    }
  }
}

/**
 * Um turno de equipe passou: 6 segundos correm para todos os que estão em
 * cena. Publica um card só com tudo que aconteceu, e nada quando nada
 * aconteceu.
 * @param {string|null} equipeDoTurno a equipe do turno que acabou.
 */
export async function passarTurno(combate, equipeDoTurno = null, virouRodada = false) {
  const relatos = [];
  const rolagens = [];
  // O contador já é o do turno que começa: o que acabou é o anterior.
  const turnoQueAcabou = estadoDosTurnos(combate).numero - 1;
  for (const actor of atoresDoCombate(combate)) {
    if (!actor.isOwner) continue;
    await passarTurnoDoAtor(
      actor, relatos, rolagens, equipeDoAtor(combate, actor) === equipeDoTurno, virouRodada,
      turnoQueAcabou
    );
  }
  await marcarAtordoados(combate);
  // Um turno do combate passa para as áreas da cena em que ele acontece.
  await vencerAreas([combate.scene ?? game.scenes?.viewed].filter(Boolean), 1);
  return publicarTurno(relatos, rolagens);
}

/**
 * Atordoado nível 1 (SRD 6.3): sem ações no próximo turno da equipe depois do
 * golpe. Quando a equipe da vez começa um turno, quem dela está atordoado e
 * ainda não perdeu um turno fica marcado para perder este.
 */
async function marcarAtordoados(combate) {
  const { daVez, numero } = estadoDosTurnos(combate);
  for (const actor of atoresDoCombate(combate)) {
    if (!actor.isOwner || equipeDoAtor(combate, actor) !== daVez) continue;
    const efeito = efeitoDaCondicao(actor, "atordoado");
    if (!efeito || pilhasDe(actor, "atordoado") !== 1) continue;
    if (flagsDe(efeito)?.turnoBloqueado) continue;
    await efeito.setFlag(SYSTEM_ID, "turnoBloqueado", numero);
  }
}

/** Card único do que o tempo fez; nada quando nada aconteceu. */
function publicarTurno(relatos, rolagens) {
  if (!relatos.length) return null;

  return ChatMessage.create({
    content: `<div class="pyro-chat pyro-turno">
      <header class="pyro-turno-topo">
        <h3>${loc("PYRO.Tempo.Titulo")}</h3>
        <span class="pyro-item-meta">${loc("PYRO.Tempo.Passaram", {
          s: PYRO.SEGUNDOS_POR_TURNO
        })}</span>
      </header>
      <ul class="pyro-turno-lista">${relatos.map(r => `<li>${r}</li>`).join("")}</ul>
    </div>`,
    rolls: rolagens,
    flags: flagsDoSistema({ relogio: true }),
    sound: rolagens.length ? CONFIG.sounds.dice : undefined
  });
}

/*
 * Onde cada combate estava antes desta atualização.
 *
 * O turno de equipe é contado pelo número guardado nas flags do combate (ver
 * equipes.mjs), e não pelo índice do rastreador: a mesma equipe pode ter dois
 * turnos seguidos sem o índice mudar, e trocar alguém de equipe mexe no
 * índice sem tempo nenhum passar. Voltar um turno diminui o número, e também
 * não gasta tempo.
 */
const posicoes = new Map();

const posicaoDe = combate => {
  const estado = estadoDosTurnos(combate);
  return {
    round: Number(combate.round) || 0,
    iniciado: !!combate.started,
    numero: estado.numero,
    daVez: estado.daVez
  };
};

/**
 * Este update foi um turno passando? Devolve também a equipe do turno que
 * acabou, que é o que os efeitos "até o fim do próximo turno da sua equipe"
 * precisam saber.
 */
export function avancouUmTurno(combate) {
  const agora = posicaoDe(combate);
  const antes = posicoes.get(combate.id);
  posicoes.set(combate.id, agora);

  const parado = { passou: false, equipe: null, virouRodada: false };
  if (!combate.started) return parado;
  // Sem estado anterior (recarga de página) ou combate que acabou de começar:
  // este update é o retrato inicial, e não um turno gasto.
  if (!antes?.iniciado) return parado;
  if (agora.numero <= antes.numero) return parado;
  return { passou: true, equipe: antes.daVez, virouRodada: agora.round > antes.round };
}

/**
 * Liga o relógio ao rastreador de combate.
 *
 * Um cliente só faz a conta, senão cada jogador na mesa aplicaria o mesmo
 * dano de Queimando. O escolhido é o mestre ativo, que é quem enxerga todos
 * os atores da cena.
 */
export function registrarRelogio() {
  // Retrato inicial dos combates em andamento: sem ele, o primeiro avanço de
  // turno depois de uma recarga de página não teria com o que ser comparado e
  // seria descartado, deixando de queimar quem estava queimando.
  Hooks.once("ready", () => {
    for (const combate of game.combats ?? []) posicoes.set(combate.id, posicaoDe(combate));
  });

  /*
   * Começo do combate: cada ficha com posturas recebe o lembrete para entrar
   * numa. Sai do mesmo cliente que roda o relógio, senão a mesa inteira
   * criaria o mesmo card.
   */
  Hooks.on("combatStart", async combate => {
    if (!souMestreAtivo()) return;
    // Zerar e recomeçar o mesmo combate dispararia o lembrete de novo; a marca
    // no próprio combate diz que essa luta já foi lembrada.
    if (combate.getFlag(SYSTEM_ID, "lembrouPosturas")) return;
    await combate.setFlag(SYSTEM_ID, "lembrouPosturas", true);
    await lembrarPosturas(combate);
  });

  Hooks.on("updateCombat", async combate => {
    const { passou, equipe, virouRodada } = avancouUmTurno(combate);
    if (!passou) return;
    if (!souMestreAtivo()) return;
    await passarTurno(combate, equipe, virouRodada);
  });

  /*
   * Acabar o combate não apaga condição nenhuma: o que está pendurado no
   * personagem continua lá, e quem decide quanto tempo passou depois da luta é
   * a mesa, na mão.
   */
  Hooks.on("deleteCombat", combate => posicoes.delete(combate.id));
}
