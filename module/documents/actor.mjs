/**
 * Documento de ator: token inicial, testes de atributo e reação, pagamento
 * de recursos, dano/cura vindos do chat e recuperação por passagem de tempo.
 */
import { PYRO } from "../config.mjs";
import {
  formulaReacao, rolarFormula
} from "../dados.mjs";
import {
  htmlClasseDaRolagem, flagsDaClasse, bonusPorNivel, ndAjustado
} from "../progressao.mjs";
import {
  sincronizarSobrepeso, sincronizarDesmaio, sincronizarEstadoDeVida,
  dadosDoEfeitoAplicado
} from "../efeitos.mjs";
import { formularioDoAtor, esc, loc } from "../ui.mjs";
import {
  custoDeFriagem, dadosDeMolhado, reduzirCondicao, pilhasDe, empilharCondicao, efeitoDaCondicao,
  regraMental, barradoPorMental, dicaMental, dicaMentais, ajusteDeFurtividade
} from "../condicoes.mjs";
import {
  campoCheckbox, campoNumero, campoSelect, camposDeTeste, aplicarExaustaoNoTeste,
  aplicarVontadeNoTeste, classeDoTeste, formulaComVontade, htmlVontadeGasta, sufixoND,
  periciaDeSobrecarga, ajudaDaPericia, textoDoND, ehPericiaDeRegra, garantirPericia,
  nomeDaPericiaDeRegra, efeitosDaPericia, aplicarEfeitosDePericia
} from "../teste.mjs";
import { htmlFalhaAutomatica, htmlResultadoND, htmlBotaoSorte } from "../chat.mjs";
import { SYSTEM_ID, flagsDe, flagsDoSistema, formasAtivas, naFila, souMestreAtivo } from "../sistema.mjs";
import { dialogoDoAtor } from "../tema.mjs";
import { aplicarEstresse, estresseDe, ndComEstresse } from "../estresse.mjs";
import {
  aparenciaDasFormas, intervaloDaManutencao, custoDaManutencao, cobrancasDaManutencao,
  cobrancasPagaveis, textoDaManutencao, marcadorDeForma, duracaoDaForma, textosDoPagamento,
  textoDePrazo, gastoDoFim
} from "../transformacao.mjs";
import {
  dadosDePrazo, UNIDADE_PADRAO
} from "../duracao.mjs";
import {
  cobrarEscalaDaForma, htmlLinhasDaEscala, htmlSobrecargaDaEscala, rotuloDosPontos, classeDoFeitico
} from "../escala.mjs";
import { donosDe, temDonoJogador, executarTecnica } from "../tecnica.mjs";
import { basicasQueFaltam, dadosDaBasica, tecnicaBasica, dadosDoDesarmado, temDesarmado, TIPOS_COM_BASICAS } from "../tecnicas-basicas.mjs";
import { multRecuperacaoDoAtor, comDensidade } from "../regioes.mjs";
import {
  camposDaReacao, ligarCamposDeDano, lerDanoRecebido, regiaoDaResposta, htmlContaDoDano, htmlDanoRestante,
  danoQuePassa, htmlBotaoAplicarReacao
} from "../reacao.mjs";
import {
  economiaDoAtor, planoDoGasto, textoDeAcoes, textoDoPlano, textoDoQueResta, anunciarAcao
} from "../economia.mjs";

export class PyroActor extends Actor {
  /**
   * Personagens nascem com o token vinculado à ficha: arrastar a ficha pro
   * mapa já traz PV, mana e recursos calculados, e o dano aplicado no token
   * vale pra ficha inteira. NPCs seguem desvinculados, pra cada cópia do
   * mesmo inimigo ter a própria vida.
   */
  async _preCreate(data, options, user) {
    const permitido = await super._preCreate(data, options, user);
    if (permitido === false) return false;

    // As técnicas básicas entram já na criação, antes do retorno da ficha que
    // vem de um compêndio ou de uma cópia: essa também pode estar sem elas.
    const faltam = basicasQueFaltam(this.type, this._source.items ?? []);
    if (faltam.length) {
      this.updateSource({ items: [...(this._source.items ?? []), ...faltam.map(dadosDaBasica)] });
    }

    /*
     * Todo lutador nasce com um golpe de mãos vazias, pelo mesmo caminho das
     * básicas. Só na criação: ficha copiada ou vinda de compêndio que já tem
     * um desarmado não ganha outro, e quem apagou o seu de propósito não o
     * vê voltar — as fichas antigas criam o delas pela área de desarmados.
     */
    if (TIPOS_COM_BASICAS.includes(this.type) && !temDesarmado(this._source.items ?? [])) {
      this.updateSource({ items: [...(this._source.items ?? []), dadosDoDesarmado()] });
    }

    if (!["personagem", "npc"].includes(this.type) || data.prototypeToken?.actorLink !== undefined) return;

    const personagem = this.type === "personagem";
    const escala = PYRO.escalaTamanho(this.system.tamanho, this.system.tamanhoExato);
    this.updateSource({
      prototypeToken: {
        ...PyroActor.formaDoToken(escala),
        // Ficha nova já nasce assinada, então a primeira troca de tamanho
        // dela redesenha o token normalmente.
        flags: flagsDoSistema({ tamanho: this.system.tamanhoExato
          ? `${this.system.tamanho}:${this.system.tamanhoExato}` : this.system.tamanho }),
        actorLink: personagem,
        disposition: personagem
          ? CONST.TOKEN_DISPOSITIONS.FRIENDLY
          : CONST.TOKEN_DISPOSITIONS.HOSTILE,
        sight: { enabled: personagem }
      }
    });
  }

  /*
   * Sobrepeso e desmaio por exaustão são derivados — o primeiro da carga
   * contra a capacidade, o segundo da exaustão contra o VIG —, e quase
   * qualquer mudança pode virá-los: FOR ou VIG mudou, item entrou, saiu ou
   * foi equipado, um efeito mexeu na carga ou na exaustão. Depois de cada
   * mudança os dois são acertados, só no cliente de quem editou, senão cada
   * um repetiria a conta.
   *
   * O sobrepeso vem primeiro porque ele mesmo soma exaustão, e é essa
   * exaustão que o desmaio precisa enxergar.
   */
  async #acertarDerivados(userId) {
    if (!["personagem", "npc"].includes(this.type)) return;
    if (game.user.id !== userId) return;
    /*
     * Uma sincronização por vez, em fila. Os hooks que chamam esta função são
     * síncronos e ela cria efeitos, o que dispara os mesmos hooks antes do
     * `create` de fora terminar: sem a fila, duas execuções conferem "já
     * existe?" ao mesmo tempo, as duas veem que não, e o personagem fica com
     * dois Machucados. A fila é por ator, e o `catch` existe para um erro numa
     * passagem não travar todas as seguintes.
     */
    this.#filaDerivados = this.#filaDerivados
      .catch(() => {})
      .then(async () => {
        await sincronizarSobrepeso(this);
        await sincronizarDesmaio(this);
        await sincronizarEstadoDeVida(this);
      });
    return this.#filaDerivados;
  }

  #filaDerivados = Promise.resolve();

  /*
   * O tamanho é conferido aqui, depois do super, e não nos hooks de item e de
   * efeito. Um efeito que mora num item (o "Massivo" de uma habilidade) avisa
   * o hook antes de o Foundry preparar o ator de novo: ali o ator ainda tem o
   * tamanho antigo, a conta não vê mudança nenhuma e o PV só acerta na
   * próxima edição. O super destes métodos é que prepara o ator.
   *
   * Em fila própria: desligar um tamanho pode criar ou tirar o sobrepeso no
   * mesmo instante, e duas conferências que leem o tamanho antigo antes de a
   * primeira gravar aplicariam a proporção do PV duas vezes.
   */
  #conferirTamanho() {
    naFila({ uuid: `${this.uuid}#tamanho` }, () => this.aplicarMudancaDeTamanho())
      .catch(erro => console.error("PYRO | falha ao acertar o tamanho", erro));
  }

  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    this.#conferirTamanho();
    this.#acertarDerivados(userId);
  }

  _onCreateDescendantDocuments(parent, collection, documents, data, options, userId) {
    super._onCreateDescendantDocuments(parent, collection, documents, data, options, userId);
    this.#conferirTamanho();
    this.#acertarDerivados(userId);
  }

  _onUpdateDescendantDocuments(parent, collection, documents, changes, options, userId) {
    super._onUpdateDescendantDocuments(parent, collection, documents, changes, options, userId);
    this.#conferirTamanho();
    this.#acertarDerivados(userId);
  }

  _onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId) {
    super._onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId);
    this.#conferirTamanho();
    this.#acertarDerivados(userId);
  }

  /**
   * @for, @vig... = o atributo em jogo (base mais efeitos). @dados.for = fórmula da pool
   * (string, inline na Roll — é assim que a iniciativa "@dados.agi" funciona).
   */
  getRollData() {
    const data = { ...super.getRollData() };
    data.dados = {};
    for (const [chave, attr] of Object.entries(this.system.atributos ?? {})) {
      // Durante a aplicação dos efeitos o total ainda não existe: ali vale o
      // atributo sem efeitos, o mesmo que os valores de efeito enxergam.
      data[chave] = attr.total ?? Math.max(1, (attr.valor ?? 0) + (attr.bonus ?? 0));
      data.dados[chave] = attr.pool;
    }
    data.det = this.system.det;
    // [NVL] é nível de item. Numa rolagem do ator não há item nenhum, e sem
    // esta linha a fórmula copiada de uma habilidade quebraria em vez de
    // simplesmente não somar nada.
    data.nvl = 0;
    return data;
  }

  /**
   * Reage a uma mudança de tamanho da criatura: o token passa a ocupar o
   * espaço novo e o PV acompanha em proporção — quem estava com 3 de 7 vira
   * 6 de 14, e não 3 de 14. Roda pelos hooks de ator, item e efeito, porque
   * o tamanho pode vir de qualquer um dos três.
   *
   * Quem decide se há o que fazer é a marca gravada no prototypeToken, e não
   * a largura dele. A diferença importa: mudar a tabela de tamanhos não sai
   * redesenhando token que ninguém pediu para mudar — quem já estava Enorme
   * continua no desenho antigo até o tamanho mudar de verdade. Ficha que nunca
   * viu a marca adota o estado atual sem mexer em nada.
   */
  async aplicarMudancaDeTamanho() {
    if (!["personagem", "npc"].includes(this.type)) return;
    const marca = PyroActor.#marcaDeTamanho(this.system);
    const anterior = this.prototypeToken.getFlag(SYSTEM_ID, "tamanho");
    if (anterior === marca) return;
    // Um cliente só faz a atualização, senão todos disparam a mesma coisa.
    if (!souMestreAtivo()) return;

    const mudancas = { [`prototypeToken.flags.${SYSTEM_ID}.tamanho`]: marca };
    const escala = this.system.escalaTamanho;
    const larguraAntiga = this.prototypeToken.width;

    // Primeira vez: só assina o estado de hoje, sem redesenhar nem recalcular.
    if (anterior !== undefined) {
      if (escala !== larguraAntiga) {
        for (const [k, v] of Object.entries(PyroActor.formaDoToken(escala))) {
          mudancas[`prototypeToken.${k}`] = v;
        }
      }
      const razao = PYRO.razaoVida(PyroActor.#tamanhoDaMarca(anterior), this.system.tamanho, this.system.det, Number(String(anterior).split(":")[1]) || 0, this.system.tamanhoExato);
      if (razao !== 1) {
        const pv = this.system.recursos.pv;
        mudancas["system.recursos.pv.value"] = Math.max(0, Math.round(pv.value * razao * 100) / 100);
      }
    }

    await this.update(mudancas);
    if (anterior === undefined || escala === larguraAntiga) return;

    // Tokens já postos no mapa: só os que ainda estavam no tamanho anterior,
    // para não desfazer um ajuste manual do mestre.
    for (const cena of game.scenes) {
      const alvos = cena.tokens.filter(t =>
        t.actorId === this.id && t.width === larguraAntiga && t.height === larguraAntiga
      );
      if (alvos.length) {
        await cena.updateEmbeddedDocuments("Token",
          alvos.map(t => ({ _id: t.id, ...PyroActor.formaDoToken(escala) })));
      }
    }
  }

  /**
   * O que o token precisa para ocupar `escala` espaços.
   *
   * Em grid hexagonal o Foundry tem forma própria para token de 2, 3 e 4
   * espaços — a elipse variante 2 é a que esta mesa usa. Acima de 4 só existe
   * o bloco, que já é o padrão, e em grid quadrado a forma é ignorada.
   */
  static formaDoToken(escala) {
    // Representação visual mínima: Minúsculos usam tokens de 0,25×0,25.
    const lado = Math.max(0.25, escala);
    const dados = { width: lado, height: lado };
    const formas = CONST.TOKEN_HEXAGONAL_SHAPES;
    if (!formas) return dados;
    return { ...dados, hexagonalShape: [2, 3, 4].includes(escala) ? formas.ELLIPSE_2 : formas.ELLIPSE_1 };
  }

  /**
   * Assinatura do tamanho, na forma "gigante" ou "colossal:24". O número
   * exato entra porque mudar só ele (colossal 20 para 24) também redesenha
   * o token, sem trocar de degrau.
   */
  static #marcaDeTamanho(sys) {
    return sys.tamanhoExato ? `${sys.tamanho}:${sys.tamanhoExato}` : sys.tamanho;
  }

  /** O degrau de uma marca, ignorando o número exato. */
  static #tamanhoDaMarca(marca) {
    return String(marca ?? "").split(":")[0];
  }

  /* ---------------------------------------------------------------------- */
  /*  Testes de atributo                                                    */
  /* ---------------------------------------------------------------------- */

  /**
   * Teste de atributo com diálogo (bônus, vantagem/desvantagem, ND).
   * `rapido` pula o diálogo.
   */
  async rolarAtributo(chave, { rapido = false } = {}) {
    const attr = this.system.atributos?.[chave];
    if (!attr) return;
    const label = game.i18n.localize(PYRO.atributos[chave]);

    let opts = { bonus: 0, vantagem: 0, desvantagem: 0, nd: null };
    if (!rapido) {
      const res = await formularioDoAtor(this, {
        titulo: game.i18n.format("PYRO.Teste.Titulo", { atributo: label }),
        conteudo: camposDeTeste(this, { dica: dicaMental(this, chave) })
      });
      if (!res) return;
      opts = { ...opts, ...res, nd: res.nd || null };
    }
    aplicarExaustaoNoTeste(this, opts, chave);

    const classe = classeDoTeste(attr.total, opts, opts.nd);
    const { vontade, formula } = await formulaComVontade(this, attr.total, opts, opts);
    const flavor = game.i18n.format("PYRO.Chat.TesteDe", { atributo: label }) + sufixoND(opts.nd);
    const extra = htmlVontadeGasta(vontade);
    if (formula === null) return this.#falhaAutomatica(flavor, extra);

    const roll = await new Roll(formula).evaluate();
    let content = "";
    if (classe) {
      content = htmlResultadoND(roll.total >= Number(opts.nd)) + htmlClasseDaRolagem(classe);
    }
    content += extra;
    return this.#cardDeTeste(roll, { flavor, html: content, flags: classe ? flagsDaClasse(classe) : null });
  }


  /* ---------------------------------------------------------------------- */
  /*  Perícias                                                              */
  /* ---------------------------------------------------------------------- */

  /**
   * Teste de perícia (SRD 3b): o jogador escolhe o atributo entre os que a
   * perícia aceita; o nível soma +1 e +1 vantagem a cada 5; sem treino e sem
   * ferramentas o ND acima de 10 dobra. A classe da rolagem é medida contra o
   * ND original, com a pool já com os bônus da perícia.
   * @param {Item} pericia
   * @param {object} [opcoes]
   * @param {boolean} [opcoes.ajudar] só calcula a ajuda a um aliado, sem rolar.
   * @param {number} [opcoes.nd] ND que quem pediu o teste já sabe (o Ensino
   *   do professor); vem escrito e travado na janela.
   * @param {Function} [opcoes.aoResolver] chamada com { sucesso } depois da
   *   rolagem, para quem pediu o teste seguir com o resultado.
   */
  async rolarPericia(pericia, { ajudar = false, nd: ndPedido = null, aoResolver = null } = {}) {
    /*
     * Sobrecarga e Mirar são perícias com regra própria, e cada uma tem a
     * janela dela — com o preço da falha, com a distância do alvo. Abertas na
     * ficha elas caem na mesma janela do botão do chat, em vez do diálogo
     * genérico, que não teria onde pedir esses números.
     *
     * Ajudar continua sendo o diálogo comum: emprestar treino a um aliado é a
     * mesma coisa em qualquer perícia, e não rola nada.
     */
    if (!ajudar) {
      if (ehPericiaDeRegra(pericia, PYRO.NOME_PERICIA_SOBRECARGA)) {
        return this.rolarSobrecarga({ pericia });
      }
      if (ehPericiaDeRegra(pericia, PYRO.NOME_PERICIA_MIRA)) {
        const { rolarMira } = await import("../mira.mjs");
        return rolarMira(this, { pericia });
      }
    }

    const sys = pericia.system;
    const nivel = sys.progresso.nivel;
    const porNivel = bonusPorNivel(nivel);

    const aceitos = sys.atributos.length ? sys.atributos : Object.keys(PYRO.atributos);
    const atributoOpts = Object.fromEntries(aceitos.map(k => [k, loc(PYRO.atributos[k])]));
    const dicaNivel = nivel
      ? game.i18n.format("PYRO.Pericia.DicaNivel", { nivel, bonus: porNivel.bonus, vantagens: porNivel.vantagens })
      : loc("PYRO.Pericia.DicaSemTreino");
    const extras = sys.exigeFerramentas ? campoCheckbox("semFerramentas", "PYRO.Pericia.SemFerramentas") : "";
    // O que os efeitos dão a esta perícia, com a dica calculada antes da
    // janela: o jogador vê de onde vem o número antes de rolar.
    const dosEfeitos = efeitosDaPericia(this, pericia);

    const res = await formularioDoAtor(this, {
      titulo: game.i18n.format(ajudar ? "PYRO.Pericia.TituloAjuda" : "PYRO.Pericia.Titulo", { nome: pericia.name }),
      // Ajudar não rola nada: sem campos de Força de Vontade, que ali não
      // teriam onde ser gastos.
      /*
       * A dica lista TODAS as condições mentais em curso, e não a de um
       * atributo: aqui o atributo é escolhido dentro da janela, e o jogador
       * precisa ver qual escolha custa um dado antes de escolher.
       */
      conteudo: campoSelect("atributo", "PYRO.Pericia.Atributo", atributoOpts, aceitos[0])
        + camposDeTeste(this, {
          dica: [dicaNivel, dosEfeitos.dica, dicaMentais(this)].filter(Boolean).join(" "),
          extras, comVontade: !ajudar,
          ...(ndPedido !== null ? { nd: ndPedido, ndFixo: true } : {})
        }),
      rotuloOk: ajudar ? "PYRO.Pericia.Ajudar" : "PYRO.Rolar"
    });
    if (!res) return;

    const chave = atributoOpts[res.atributo] ? res.atributo : aceitos[0];
    const attr = this.system.atributos[chave];
    const opts = { bonus: res.bonus, vantagem: res.vantagem, desvantagem: res.desvantagem };
    // O atributo da perícia é escolhido no diálogo, então a condição mental só
    // pode ser consultada aqui — depois de saber em que atributo se rolou.
    aplicarExaustaoNoTeste(this, opts, chave);
    opts.bonus += porNivel.bonus;
    opts.vantagem += porNivel.vantagens;
    // Os efeitos entram antes da medida de classe, como o nível da perícia.
    aplicarEfeitosDePericia(opts, dosEfeitos);
    // Furtividade: o invisível e o pequeno se escondem melhor, o grande pior
    // (SRD 6.3 e 7.2).
    const furtiva = ehPericiaDeRegra(pericia, PYRO.NOME_PERICIA_FURTIVIDADE);
    const invisivel = furtiva && pilhasDe(this, "invisivel") > 0;
    if (furtiva) {
      const furtivo = ajusteDeFurtividade(this, chave);
      opts.vantagem += furtivo.vantagem;
      opts.desvantagem += furtivo.desvantagem;
    }

    const ndOriginal = Number(res.nd) || 0;
    const semFerramentas = sys.exigeFerramentas && !!res.semFerramentas;
    const nd = ndAjustado(ndOriginal, { semTreino: !sys.aprendida, semFerramentas });
    const classe = classeDoTeste(attr.total, opts, ndOriginal);
    const rotuloAtributo = loc(PYRO.atributos[chave]);
    const ajustes = [
      !sys.aprendida ? loc("PYRO.Pericia.SemTreinoTag") : null,
      semFerramentas ? loc("PYRO.Pericia.SemFerramentasTag") : null,
      invisivel ? loc("PYRO.Condicoes.invisivel") : null
    ].filter(Boolean).join(", ");
    const textoND = textoDoND(ndOriginal, nd, ajustes);

    // Ajudar não rola nada, então também não gasta Força de Vontade.
    if (ajudar) {
      // O inseguro não consegue emprestar confiança a ninguém.
      if (barradoPorMental(this, "semAjudar")) return;
      return this.#cardDeAjuda(pericia, rotuloAtributo, porNivel, classe, textoND);
    }

    const { vontade, formula } = await formulaComVontade(this, attr.total, opts, res,
      { explode: sys.contaSoSucesso });
    const flavor = game.i18n.format("PYRO.Pericia.TesteDe", { nome: pericia.name, atributo: rotuloAtributo }) + textoND;
    if (formula === null) {
      const card = await this.#falhaAutomatica(flavor, htmlVontadeGasta(vontade));
      await aoResolver?.({ sucesso: false });
      return card;
    }

    const roll = await new Roll(formula).evaluate();
    let content = "";
    const sucesso = !!ndOriginal && roll.total >= nd;
    if (ndOriginal) {
      // Percepção só progride com sucesso: sem ele, a classe aparece mas o botão não.
      const conta = !sys.contaSoSucesso || sucesso;
      content = htmlResultadoND(sucesso) + htmlClasseDaRolagem(classe, conta ? pericia : null);
    }
    content += htmlVontadeGasta(vontade);
    const card = await this.#cardDeTeste(roll, {
      flavor, html: content, flags: classe ? flagsDaClasse(classe, pericia) : null
    });
    // Quem pediu o teste segue depois do card, para o resultado vir antes.
    await aoResolver?.({ sucesso });
    return card;
  }

  /**
   * Teste de sobrecarga (SRD Magia e Técnicas), aberto pelo botão do card da
   * conjuração ou da execução: quem passou do limite escolhe quando encarar o
   * dado, e aqui ele ainda pode gastar Força de Vontade. A perícia Sobrecarga
   * clicada na ficha abre esta mesma janela — é dela que sai o preço da falha,
   * e o diálogo genérico de perícia não teria onde pedir esse número.
   *
   * É um teste de perícia como qualquer outro: se o personagem tiver a
   * perícia "Sobrecarga", ela entra com o bônus e as vantagens do nível dela;
   * se não tiver, vale a regra do sem treino e o ND dobra acima de 10. O
   * atributo é o da regra que chamou (SAB na magia, VIG na técnica), e só se
   * escolhe quando não houve regra nenhuma.
   *
   * @param {number} [opcoes.nd] dificuldade vinda do card.
   * @param {number} [opcoes.estresse] estresse que a falha custa. O estresse
   *   que o personagem já tem soma no ND (ver estresse.mjs).
   * @param {string} [opcoes.atributo] chave do atributo do teste. Sem ela —
   *   é o caso da perícia aberta na ficha, sem regra nenhuma por trás —, a
   *   janela pergunta, entre os atributos que a perícia aceita.
   * @param {Item} [opcoes.pericia] a perícia, quando quem abriu foi ela.
   * @param {number} [opcoes.bonusAtributo] o que um efeito preso ao item soma
   *   ao ATRIBUTO ("+2 VIG com a katana") — entra na pool, como em toda
   *   rolagem do sistema, e não como um somatório plano no total.
   * @param {string} [opcoes.itemUuid] as runas ou a técnica que geraram a sobrecarga (uuids
   *   separados por vírgula).
   * @returns {Promise<boolean>} false quando o diálogo foi cancelado.
   */
  async rolarSobrecarga({ nd = 0, estresse = 1, atributo = null, bonusAtributo = 0,
                          itemUuid = null, pericia: dePericia = null } = {}) {
    // A perícia clicada manda; só quando a chamada veio de um card é que ela
    // é procurada pelo nome.
    const { pericia: achada, aprendida, dica, bonus, vantagens } =
      ajudaDaPericia(dePericia ?? periciaDeSobrecarga(this));
    // Ainda sem a perícia na ficha, os efeitos valem pelo nome dela.
    const dosEfeitos = efeitosDaPericia(this, achada ?? PYRO.NOME_PERICIA_SOBRECARGA);
    /*
     * A regra que chamou manda no atributo (SAB na magia, VIG na técnica).
     * Aberta pela ficha não há regra, então a escolha passa a ser de quem
     * rola, entre os atributos que a própria perícia aceita.
     */
    /*
     * VIG e SAB entram sempre: são os que a regra usa (técnica e magia), e a
     * perícia criada à mão pela mesa nasce só com o atributo padrão do
     * esquema, que deixaria de fora justamente os dois que importam.
     */
    const aceitos = [...new Set([
      ...(dePericia?.system?.atributos ?? Object.keys(PYRO.atributos)), "vig", "sab"
    ])];
    const escolher = !PYRO.atributos[atributo];
    const opcoesAtributo = Object.fromEntries(aceitos.map(k => [k, loc(PYRO.atributos[k])]));
    const padrao = PYRO.atributos[atributo] ? atributo
      : (aceitos.includes("vig") ? "vig" : aceitos[0]);
    const delta = Math.round(Number(bonusAtributo) || 0);

    const acumulado = estresseDe(this);
    const dicas = [
      dica || loc("PYRO.Sobrecarga.SemPericia"),
      acumulado ? game.i18n.format("PYRO.Estresse.NoND", { n: acumulado }) : null,
      dosEfeitos.dica || null,
      // O ajuste de atributo só chega pela regra, junto do atributo fixo.
      delta ? game.i18n.format("PYRO.Sobrecarga.AtributoAjustado", {
        atributo: loc(PYRO.atributos[padrao]),
        valor: Math.max(1, this.system.atributos[padrao].total + delta),
        delta: delta > 0 ? `+${delta}` : delta
      }) : null,
      /*
       * Com o atributo escolhido dentro da janela, a dica lista TODAS as
       * condições mentais em curso: o jogador precisa ver qual escolha custa
       * um dado antes de escolher.
       */
      (escolher ? dicaMentais(this) : dicaMental(this, padrao)) || null
    ].filter(Boolean);

    const res = await formularioDoAtor(this, {
      titulo: loc("PYRO.Sobrecarga.Titulo"),
      conteudo: (escolher
        ? campoSelect("atributo", "PYRO.Pericia.Atributo", opcoesAtributo, padrao) : "")
        + camposDeTeste(this, {
          dica: dicas.join("<br>"),
          // Aberto pela ficha não há dificuldade nenhuma decidida: o campo
          // abre vazio, e um "0" escrito ali passaria por ND válido e faria o
          // teste sair sem sucesso, sem falha e sem exaustão.
          // O ND que veio do card já aparece com o estresse dentro, igual ao
          // que a janela e o card anunciaram.
          nd: ndComEstresse(this, nd) || null,
          // Só o teste de sobrecarga tem este campo: é o preço da falha, e ele
          // fica editável porque a mesa às vezes negocia o que o excesso custa.
          extras: campoNumero("estresse", "PYRO.Sobrecarga.EstresseAoFalhar",
            Math.max(0, Math.round(Number(estresse) || 0)), 0)
            + (achada?.system?.exigeFerramentas
              ? campoCheckbox("semFerramentas", "PYRO.Pericia.SemFerramentas") : "")
        }),
      rotuloOk: "PYRO.Rolar"
    });
    if (!res) return false;

    const chave = escolher && opcoesAtributo[res.atributo] ? res.atributo : padrao;
    const rotuloAtributo = loc(PYRO.atributos[chave]);
    // O primeiro teste de sobrecarga põe a perícia na ficha, para o card
    // contar o uso. VIG e SAB porque são os atributos que a regra usa.
    const pericia = achada ?? await garantirPericia(this,
      nomeDaPericiaDeRegra(PYRO.NOME_PERICIA_SOBRECARGA), { atributos: ["vig", "sab"] });
    const valorAtributo = Math.max(1, this.system.atributos[chave].total + delta);

    const opts = { bonus: res.bonus, vantagem: res.vantagem, desvantagem: res.desvantagem };
    aplicarExaustaoNoTeste(this, opts, chave);
    opts.bonus += bonus;
    opts.vantagem += vantagens;
    aplicarEfeitosDePericia(opts, dosEfeitos);

    // O estresse acumulado entra no ND antes de qualquer outro ajuste, e a
    // classe da rolagem é medida já com ele: o teste ficou mais difícil.
    // Vindo de um card o campo já trazia o estresse somado. Aberto pela ficha
    // ele nasce vazio, e o estresse entra por cima do que foi escrito.
    const ndEscrito = Number(res.nd) || 0;
    const ndOriginal = Number(nd) ? ndEscrito : ndComEstresse(this, ndEscrito);
    const semFerramentas = !!pericia?.system?.exigeFerramentas && !!res.semFerramentas;
    const ndFinal = ndAjustado(ndOriginal, { semTreino: !aprendida, semFerramentas });
    // Apagar o ND é rolar por rolar: sem dificuldade, sem classe e sem uso.
    const classe = classeDoTeste(valorAtributo, opts, ndOriginal);
    const textoND = textoDoND(ndOriginal, ndFinal);
    const { vontade, formula } = await formulaComVontade(this, valorAtributo, opts, res,
      { explode: !!pericia?.system?.contaSoSucesso });
    const flavor = game.i18n.format("PYRO.Sobrecarga.Flavor", { atributo: rotuloAtributo }) + textoND;
    const roll = formula === null ? null : await new Roll(formula).evaluate();
    const sucesso = !!roll && roll.total >= ndFinal;

    /*
     * O estresse é cobrado aqui, e não no card da magia: o card diz o que
     * está em jogo, este teste é que decide. Pool zerada é falha automática
     * (SRD Atributos) e custa igual.
     */
    const pontos = Math.max(0, Math.round(Number(res.estresse) || 0));
    // Sem rolagem o card já diz "falha automática": repetir "falhou" abaixo
    // seria a mesma notícia duas vezes.
    let html = roll && ndOriginal ? htmlResultadoND(sucesso) : "";
    if (ndOriginal && acumulado) {
      html += `<p class="pyro-nota">${game.i18n.format("PYRO.Estresse.NoND", { n: acumulado })}</p>`;
    }
    if (ndOriginal && !sucesso && pontos > 0) {
      const ficou = await aplicarEstresse(this, pontos);
      html += `<p>${game.i18n.format("PYRO.Sobrecarga.Estresse", { pontos, total: ficou.estresse })}</p>`;
      // Passou de 10: saem 10 de estresse e entra exaustão.
      if (ficou.exaustao) {
        html += `<p>${game.i18n.format("PYRO.Estresse.Transbordou",
          { niveis: ficou.exaustao, total: ficou.totalExaustao })}</p>`;
      }
    } else if (ndOriginal && sucesso) {
      html += `<p>${loc("PYRO.Sobrecarga.Resistiu")}</p>`;
    }
    /*
     * A mesma rolagem conta para dois: ela mede a dificuldade da magia ou da
     * técnica (SRD: "considere o teste de sobrecarga") e é um teste da
     * perícia que a fez.
     */
    // A magia manda todos os elementos dela, separados por vírgula.
    const itens = (await Promise.all(String(itemUuid ?? "").split(",").filter(Boolean)
      .map(uuid => fromUuid(uuid)))).filter(Boolean);
    const item = itens[0] ?? null;
    // Perícia que só progride com sucesso não conta o uso numa falha.
    const contaPericia = !pericia?.system?.contaSoSucesso || sucesso;
    html += htmlClasseDaRolagem(classe, [...itens, contaPericia ? pericia : null], {
      /*
       * A runa, técnica ou feitiço que passou do limite sobe um degrau (SRD 4.6): o
       * teste rotineiro conta como difícil, e o difícil ou muito difícil
       * conta como muito difícil. O teste mede a perícia de quem segurou o
       * excesso; o item que forçou a mão foi mais duro que isso.
       */
      classeDe: alvo => itens.includes(alvo)
        && (["runa", "tecnica"].includes(alvo?.type) || alvo?.system?.ehFeitico === true)
        ? (!classe ? classe : classe === "rotineira" ? "dificil" : "muitoDificil")
        : classe
    });
    html += htmlVontadeGasta(vontade);

    if (!roll) {
      await this.#falhaAutomatica(flavor, html);
      return true;
    }
    await this.#cardDeTeste(roll, { flavor, html, flags: flagsDaClasse(classe, item) });
    return true;
  }

  /**
   * Ajudar (SRD §5): 1 vantagem ao aliado, mais 1 a cada 5 níveis da perícia.
   * O ajudante progride como se tivesse rolado, então o card traz a classe
   * da pool dele contra o ND e o botão de contar.
   */
  #cardDeAjuda(pericia, rotuloAtributo, porNivel, classe, textoND) {
    const vantagens = 1 + porNivel.vantagens;
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor: game.i18n.format("PYRO.Pericia.AjudaCom", { nome: pericia.name, atributo: rotuloAtributo }) + textoND,
      content: `<div class="pyro-chat">
        <p class="pyro-ajuda">${game.i18n.format("PYRO.Pericia.AjudaTexto", { vantagens })}</p>
        ${htmlClasseDaRolagem(classe, pericia)}
      </div>`,
      ...(classe ? { flags: flagsDoSistema(flagsDaClasse(classe, pericia)) } : {})
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Reações                                                               */
  /* ---------------------------------------------------------------------- */

  /**
   * Abre a técnica básica `chave` (atacar, esquivar, bloquear). É o caminho do
   * Guia de ações e do clique na arma, que já chega com o ataque escolhido.
   *
   * @param {object} [opcoes.ataqueId] arma que o Atacar abre selecionada.
   */
  async usarTecnicaBasica(chave, { ataqueId = null, danos = [] } = {}) {
    const item = tecnicaBasica(this, chave);
    if (!item) {
      return ui.notifications.warn(game.i18n.format("PYRO.Tecnica.SemBasica", {
        nome: this.name, tecnica: game.i18n.localize(PYRO.tecnicasBasicas[chave]?.nome ?? chave)
      }));
    }
    return executarTecnica(this, item, { ataqueId, danos });
  }

  async rolarEsquiva(opcoes = {}) {
    return this.#rolarReacao("esquiva", opcoes);
  }

  async rolarBloqueio(opcoes = {}) {
    return this.#rolarReacao("bloqueio", opcoes);
  }

  /**
   * Esquiva e bloqueio são testes como os de atributo: mesma janela (bônus
   * fixo, vantagens, desvantagens, ND) e a mesma exaustão descontando. Quem
   * está Coberto rola os dados dobrados (SRD 5.6).
   * Vantagem e desvantagem mexem no dado da reação — d12 na esquiva, d4 no
   * bloqueio — e os dados que o equipamento soma ficam como estão.
   *
   * @param {object} [opcoes.tecnica] a técnica de reação que pediu a rolagem:
   *   { nome, fator }. Ela já cobrou a reação, e o fator dos traços (Guarda,
   *   Evasão) multiplica o resultado junto com o da ficha.
   * @param {object} [opcoes.respostas] os campos já preenchidos no Executor da
   *   técnica. Com eles a janela própria da reação não abre.
   * @param {Array} [opcoes.danos] o golpe de um card de ataque, para a janela
   *   própria abrir com o dano preenchido (ver danosParaReagir).
   */
  async #rolarReacao(tipo, { tecnica = null, respostas = null, danos = [] } = {}) {
    if (!this.podeAgir()) return;
    // Insensato não se protege: sem cobertura, sem esquiva e sem bloqueio.
    if (barradoPorMental(this, "semReacoes")) return;
    const cfg = PYRO.reacoes[tipo];
    const chaves = tipo === "esquiva"
      ? { titulo: "PYRO.Esquivar", flavor: "PYRO.Chat.Esquiva", flavorCobertura: "PYRO.Chat.EsquivaCobertura" }
      : { titulo: "PYRO.Bloquear", flavor: "PYRO.Chat.Bloqueio", flavorCobertura: "PYRO.Chat.BloqueioCobertura" };

    /*
     * Sem os campos do Executor, a janela abre sempre, mesmo com Shift: o
     * dano que chega é obrigatório, e sem ele não há ND nem como dizer se a
     * reação deu certo.
     */
    const titulo = game.i18n.localize(chaves.titulo);
    const res = respostas ?? await formularioDoAtor(this, {
      titulo: tecnica ? `${titulo}: ${tecnica.nome}` : titulo,
      conteudo: camposDaReacao(this, tipo, { danos }),
      aoRenderizar: ligarCamposDeDano
    });
    if (!res) return;
    const contaDoDano = lerDanoRecebido(res, this.system.defesasNaRegiao(regiaoDaResposta(res)));
    // O campo já é obrigatório no formulário; isto cobre o que passar dele.
    if (!contaDoDano) return ui.notifications.warn(game.i18n.localize("PYRO.Reacao.SemDano"));
    const opts = {
      bonus: 0, vantagem: 0, desvantagem: 0, ...res,
      nd: contaDoDano.total,
      // A cobertura é a condição de Tomar cobertura, não uma escolha da janela.
      cobertura: pilhasDe(this, "coberto") > 0
    };
    // Cobrado depois da janela: fechar o diálogo não pode levar a reação. A
    // técnica já cobrou as dela, e cobrar aqui seria pagar a defesa duas vezes.
    const gasto = tecnica ? { ok: true, texto: "" } : await this.gastarAcoes(1, { tipo: "reacao" });
    if (!gasto.ok) return;
    aplicarExaustaoNoTeste(this, opts);
    const vontade = await aplicarVontadeNoTeste(this, opts);
    opts.vantagem += vontade.beneficio;

    /*
     * Friagem cobra estamina de cada reação, 2 x as pilhas (SRD 6.3). É
     * cobrado aqui, e não lembrado ao jogador, porque uma reação
     * acontece no meio do turno de outra pessoa — é exatamente o momento em
     * que ninguém quer parar para conferir uma condição.
     */
    const friagem = custoDeFriagem(this);
    let pagoFriagem = null;
    if (friagem > 0) pagoFriagem = await this.pagarCustos({ estamina: friagem });

    const formula = formulaReacao(this.system[tipo], cfg.faces, opts);
    const flavor = game.i18n.localize(opts.cobertura ? chaves.flavorCobertura : chaves.flavor)
      + sufixoND(opts.nd) + (gasto.texto ? ` · ${gasto.texto}` : "")
      + (tecnica ? ` · ${esc(tecnica.nome)}` : "");
    // Montado antes da saída por falha automática: a estamina já foi cobrada,
    // e uma reação que falha sem dizer o que custou parece um bug na mesa.
    const avisoFriagem = friagem > 0
      ? `<p class="pyro-nota"><i class="fa-solid fa-snowflake"></i>
          ${game.i18n.format("PYRO.Condicoes.FriagemCobrou", {
            valor: friagem, pilhas: pilhasDe(this, "friagem")
          })}${pagoFriagem?.dosPv
            ? ` ${game.i18n.format("PYRO.Chat.CustoPv", { valor: pagoFriagem.dosPv })}` : ""}</p>`
      : "";

    const conta = htmlContaDoDano(contaDoDano);
    if (formula === null) {
      // Sem rolagem a reação não segurou nada: o golpe inteiro passa.
      return this.#falhaAutomatica(flavor, conta + htmlVontadeGasta(vontade) + avisoFriagem
        + htmlBotaoAplicarReacao(this, danoQuePassa(tipo, contaDoDano.total, 0), { ignoraGuarda: res.ignoraGuarda === "1" }));
    }

    const dados = this.getRollData();
    const roll = await rolarFormula(formula, dados);
    /*
     * O multiplicador do resultado entra depois do dado, arredondado para
     * baixo, e o card mostra a conta: o total da rolagem sozinho não bateria
     * com o que a reação segurou.
     */
    const daFicha = Number(this.system[`${tipo}MultResultado`]);
    const daTecnica = Number(tecnica?.fator);
    /*
     * Ficha e técnica são fatores próprios, como a Potência e os efeitos no
     * dano: floor(rolagem x ficha x técnica), um arredondamento só.
     */
    const fator = (Number.isFinite(daFicha) ? daFicha : 1) * (Number.isFinite(daTecnica) ? daTecnica : 1);
    const multiplica = fator !== 1;
    const total = multiplica ? Math.max(0, Math.floor(roll.total * fator)) : roll.total;
    const dadosDaNota = {
      fator: fator.toLocaleString("pt-BR", { maximumFractionDigits: 2 }),
      antes: roll.total, depois: total, nome: esc(tecnica?.nome ?? "")
    };
    const notaDoFator = multiplica
      ? `<p class="pyro-nota">${game.i18n.format(
        tecnica && daTecnica !== 1 ? "PYRO.Reacao.MultTecnica" : "PYRO.Reacao.MultResultado", dadosDaNota)}</p>`
      : "";
    /*
     * A esquiva escapa de tudo ou de nada, e o card diz qual. O bloqueio
     * reduz: além de dizer se segurou tudo, diz quanto ainda passa.
     */
    const resultado = htmlResultadoND(total >= contaDoDano.total)
      + (tipo === "bloqueio" ? htmlDanoRestante(contaDoDano.total, total) : "");
    return this.#cardDeTeste(roll, {
      flavor,
      html: conta + notaDoFator + resultado + avisoFriagem + htmlVontadeGasta(vontade)
        // O que passou sai da ficha num clique, já com defesa e reação descontadas.
        + htmlBotaoAplicarReacao(this, danoQuePassa(tipo, contaDoDano.total, total), { ignoraGuarda: res.ignoraGuarda === "1" })
    });
  }

  /**
   * Card de um teste: a rolagem renderizada e, abaixo dela, o resultado contra
   * o ND e a classe. Monta o conteúdo à mão porque `content` em toMessage
   * substituiria a rolagem em vez de acompanhá-la.
   */
  async #cardDeTeste(roll, { flavor, html = "", flags = null }) {
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor,
      // A Sorte age sobre esta rolagem, então o botão dela mora no card.
      content: `<div class="pyro-chat pyro-teste">${await roll.render()}${html}${htmlBotaoSorte()}</div>`,
      rolls: [roll],
      sound: CONFIG.sounds.dice,
      ...(flags ? { flags: flagsDoSistema(flags) } : {})
    });
  }

  /** Pool reduzida a zero dados por desvantagem: falha sem rolar (SRD §6). */
  #falhaAutomatica(flavor, html = "") {
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor,
      content: htmlFalhaAutomatica() + html
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Força de Vontade                                                      */
  /* ---------------------------------------------------------------------- */

  /**
   * Vontade de Viver: a 0 PV, por 2 pontos, o personagem se agarra à própria
   * vida e não cai. Volta com 1 de PV e a Guarda inteira: de pé e pronto
   * para se defender, mas com a ferida ainda aberta.
   */
  async vontadeDeViver() {
    const recursos = this.system.recursos;
    if (recursos.pv.value > 0) {
      return ui.notifications.warn(game.i18n.localize("PYRO.Vontade.ViverSoAZero"));
    }
    if (recursos.vontade.value < PYRO.CUSTO_VONTADE_DE_VIVER) {
      return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemVontade"));
    }
    const alvo = 1;
    const guarda = recursos.guarda.max;
    await this.update({
      "system.recursos.vontade.value": recursos.vontade.value - PYRO.CUSTO_VONTADE_DE_VIVER,
      "system.recursos.pv.value": alvo,
      "system.recursos.guarda.value": guarda
    });
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<div class="pyro-chat"><p class="pyro-vontade-viver">
        <strong>${game.i18n.localize("PYRO.Vontade.Viver")}</strong>
        ${game.i18n.format("PYRO.Vontade.ViverCard", { pv: alvo, guarda })}</p></div>`
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Estamina (com transbordo pra PV — SRD Recursos)                       */
  /* ---------------------------------------------------------------------- */

  /**
   * Quanto o personagem tem para perder antes de cair: a Guarda e o PV. É
   * o que um custo em vida pode gastar.
   */
  get vidaComGuarda() {
    const recursos = this.system.recursos;
    return Math.max(0, recursos.guarda?.value ?? 0) + Math.max(0, recursos.pv.value);
  }

  /**
   * As mudanças de quem perde `valor` de vida: sai primeiro da Guarda, e só
   * o resto chega ao PV. Vale para o golpe e para o custo pago com vida.
   * @returns {{update: object, naGuarda: number, noPv: number, guarda: number, pv: number}}
   */
  perdaDeVida(valor, { semGuarda = false } = {}) {
    const recursos = this.system.recursos;
    const perda = Math.max(0, Number(valor) || 0);
    const guardaAntes = Math.max(0, recursos.guarda?.value ?? 0);
    // O golpe que ignora a Guarda passa por ela sem gastá-la (SRD 7.6).
    const naGuarda = semGuarda ? 0 : Math.min(guardaAntes, perda);
    const noPv = perda - naGuarda;
    const pv = Math.max(0, recursos.pv.value - noPv);
    const update = { "system.recursos.pv.value": pv };
    if (naGuarda) update["system.recursos.guarda.value"] = guardaAntes - naGuarda;
    return { update, naGuarda, noPv, guarda: guardaAntes - naGuarda, pv };
  }

  /** Paga um custo de estamina; o que faltar sai da Guarda e depois dos PV. Retorna o que foi pago. */
  async pagarEstamina(custo) {
    const recursos = this.system.recursos;
    const daEstamina = Math.min(recursos.estamina.value, custo);
    const dosPv = custo - daEstamina;
    await this.update({
      "system.recursos.estamina.value": recursos.estamina.value - daEstamina,
      ...this.perdaDeVida(dosPv).update
    });
    return { daEstamina, dosPv };
  }

  /**
   * Paga estamina, mana e energia de uma vez (habilidades).
   * Mana e energia não têm transbordo: sem o total, a habilidade não sai.
   * Retorna null se faltar recurso.
   */
  /**
   * Cobra custos em recursos: { estamina, mana, energia, energiaNatural... }.
   * Estamina transborda para PV quando falta (SRD Recursos). A energia do
   * feiticeiro pode transbordar para a energia acumulada do cultivo: ele
   * gasta o que juntou para a Condensação de QI como uma barra a mais, ao
   * preço de demorar a subir. Isso nunca acontece sozinho: uma janela diz
   * quanto vai sair e quanto fica, e só com o sim dele a conta segue.
   * Qualquer outro recurso precisa existir na ficha e bastar, senão nada é
   * cobrado.
   *
   * Devolve o que saiu de cada um (`daCondensacao` é o que veio da energia
   * acumulada), ou null quando faltou.
   */
  async pagarCustos(cobra = {}, { condensacao = false } = {}) {
    const recursos = this.system.recursos;
    const { estamina = 0, ...resto } = cobra;

    const pagos = {};
    const update = {};
    for (const [chave, valor] of Object.entries(resto)) {
      if (!(valor > 0)) continue;
      const atual = recursos[chave]?.value ?? 0;
      // A barra vem primeiro; só o que faltar sai da energia acumulada.
      const reserva = chave === "energia" ? Math.max(0, Number(this.system.cultivo?.acumulada) || 0) : 0;
      if (valor > atual + reserva) {
        ui.notifications.warn(game.i18n.format("PYRO.Avisos.SemRecurso", {
          recurso: game.i18n.localize(
            PYRO.recursosCustom?.[chave]?.label ?? `PYRO.Recursos.${chave}`),
          custo: valor, atual: atual + reserva
        }));
        return null;
      }
      const daBarra = Math.min(atual, valor);
      /*
       * Gastar o cultivo é uma decisão, e não um efeito colateral: quem
       * recusa (ou fecha a janela) não paga nada, e o que ia usar não sai.
       */
      // `condensacao`: a decisão já foi tomada antes (a forma mantida com a
      // energia acumulada), e não é perguntada de novo a cada cobrança.
      if (valor > daBarra && !condensacao
        && !(await this.#confirmarUsoDaCondensacao(valor - daBarra, reserva))) return null;
      pagos[chave] = daBarra;
      if (valor > daBarra) pagos.daCondensacao = valor - daBarra;
      update[`system.recursos.${chave}.value`] = atual - daBarra;
    }

    const daEstamina = Math.min(recursos.estamina.value, estamina);
    const dosPv = estamina - daEstamina;
    update["system.recursos.estamina.value"] = recursos.estamina.value - daEstamina;
    Object.assign(update, this.perdaDeVida(dosPv).update);
    await this.update(update);
    if (pagos.daCondensacao) {
      const cultivo = this.system.cultivo;
      await this.items.get(cultivo.caminhoId)?.update({
        "system.cultivo.acumulada": Math.max(0, cultivo.acumulada - pagos.daCondensacao)
      });
    }
    return { daEstamina, dosPv, ...pagos };
  }

  /** Pergunta se a energia que falta pode sair da acumulada do cultivo. */
  #confirmarUsoDaCondensacao(falta, acumulada) {
    const cultivo = this.system.cultivo;
    const proximo = cultivo?.proximo;
    const dados = { falta, acumulada, resta: acumulada - falta };
    return foundry.applications.api.DialogV2.confirm({
      ...dialogoDoAtor(this),
      window: { title: game.i18n.localize("PYRO.Cultivo.UsarAcumuladaTitulo") },
      content: `<p>${game.i18n.format("PYRO.Cultivo.UsarAcumulada", dados)}</p>
        <p class="pyro-aviso">${proximo?.energia
          ? game.i18n.format("PYRO.Cultivo.UsarAcumuladaAtraso", { ...dados, nivel: proximo.nivel, necessaria: proximo.energia })
          : game.i18n.localize("PYRO.Cultivo.UsarAcumuladaAviso")}</p>`,
      yes: { label: game.i18n.localize("PYRO.Cultivo.UsarAcumuladaSim") },
      no: { label: game.i18n.localize("PYRO.Cultivo.UsarAcumuladaNao"), default: true },
      rejectClose: false
    });
  }

  /**
   * O personagem pode gastar ação ou reação agora?
   *
   * Carregando o dobro do que aguenta, não pode: a conta de ações e de reações
   * vira zero, e é isso que segura o ataque, a habilidade, a técnica, a magia,
   * o consumível e as duas reações. O aviso diz o motivo — sem ele o clique
   * pareceria um botão quebrado.
   *
   * Rolagem de perícia fica de fora: ela não é necessariamente uma ação de
   * combate, e travar um teste de Percepção porque a mochila está pesada seria
   * inventar regra.
   */
  podeAgir({ aviso = true } = {}) {
    if (!this.system?.imobilizado) return true;
    if (aviso) {
      ui.notifications.warn(game.i18n.format("PYRO.Alerta.SemAcoes", {
        atual: this.system.carga.atual, max: this.system.carga.max
      }));
    }
    return false;
  }

  /* ---------------------------------------------------------------------- */
  /*  Contador de ações e reações (SRD §5)                                  */
  /* ---------------------------------------------------------------------- */

  /** O contador do turno agora (ver economiaDoAtor). */
  get economia() {
    return economiaDoAtor(this);
  }

  /**
   * O contador comporta este custo? Avisa quando não. Fora de combate
   * sempre comporta, porque ali nada é contado.
   *
   * Com a estamina em 0 a única coisa que sai é Tomar ar (SRD 6.1), dentro
   * ou fora de combate: é aqui que toda ação e reação passa antes de cobrar.
   * @param {number} n o custo escrito.
   * @param {string} [opcoes.tipo] "acao" ou "reacao".
   * @param {boolean} [opcoes.tomarAr] o gasto é o próprio Tomar ar.
   * @param {boolean} [opcoes.jaPagou] os recursos deste uso já foram pagos.
   *   Quem pagou passou por aqui antes de pagar: a estamina em 0 agora é o
   *   preço do próprio uso (gastou exatamente o que tinha), e não um
   *   personagem sem fôlego. Só o contador volta a ser conferido.
   */
  podeGastarAcoes(n, { tipo = "acao", aviso = true, tomarAr = false, jaPagou = false } = {}) {
    if (!tomarAr && !jaPagou && (this.system.recursos?.estamina?.value ?? 1) <= 0 && Number(n) > 0) {
      if (aviso) ui.notifications.warn(game.i18n.localize("PYRO.Alerta.SoTomarAr"));
      return false;
    }
    const eco = economiaDoAtor(this);
    if (!eco.rastreia) return true;
    if (planoDoGasto(eco, n, tipo).ok) return true;
    if (aviso) {
      // O Atordoado explica o saldo zerado melhor que a conta (SRD 6.3).
      ui.notifications.warn(eco.atordoado > 0
        ? game.i18n.localize("PYRO.Alerta.Atordoado")
        : game.i18n.format("PYRO.Economia.Falta", {
          custo: textoDeAcoes(n, tipo), resta: textoDoQueResta(eco)
        }));
    }
    return false;
  }

  /**
   * Tira um custo do contador (ver planoDoGasto). No turno da outra equipe
   * uma ação sai como duas reações, e no turno da própria a reação que falta
   * sai como uma ação.
   *
   * Numa fila própria do contador, e não na do ator: quem cobra (a entrada
   * numa forma, por exemplo) muitas vezes já roda na fila do ator, e ali
   * esperaria a si mesmo. A fila própria ainda impede que dois cliques
   * seguidos leiam o mesmo saldo e descontem uma vez só.
   * @returns {Promise<{ok: boolean, texto: string}>} o texto é o que o card
   *   mostra como custo: o que saiu do contador em combate, o custo escrito
   *   fora dele.
   */
  async gastarAcoes(n, { tipo = "acao", aviso = true, tomarAr = false, mirar = false, jaPagou = false } = {}) {
    const q = Math.max(0, Math.round(Number(n) || 0));
    if (!q) return { ok: true, texto: "", mira: 0 };
    return naFila({ uuid: `${this.uuid}#economia` }, async () => {
      if (!this.podeGastarAcoes(q, { tipo, aviso, tomarAr, jaPagou })) return { ok: false, texto: "", mira: 0 };
      /*
       * Qualquer ação que não seja outro Mirar desfaz a mira (SRD 5.4). Quem
       * gastou leva as vantagens consigo: se a ação era o ataque, é dela que
       * o teste de mira tira o bônus.
       */
      let mira = 0;
      if (tipo === "acao" && !mirar) {
        mira = pilhasDe(this, "mirando");
        if (mira) await efeitoDaCondicao(this, "mirando")?.delete();
      }
      // A cobertura dura até a próxima ação (SRD 5.6); reações não a tiram.
      if (tipo === "acao") await efeitoDaCondicao(this, "coberto")?.delete();
      const eco = economiaDoAtor(this);
      if (!eco.rastreia) return { ok: true, texto: textoDeAcoes(q, tipo), mira };
      const plano = planoDoGasto(eco, q, tipo);
      await this.update({
        "system.economia.acoes": { gastas: eco.acoes.gastas + plano.acoes, marca: eco.acoes.marca },
        "system.economia.reacoes": { gastas: eco.reacoes.gastas + plano.reacoes, marca: eco.reacoes.marca },
        // As ações também contam no que a equipe gastou neste turno.
        "system.economia.turno": { gastas: eco.turno.gastas + plano.acoes, marca: eco.turno.marca }
      });
      return { ok: true, texto: textoDoPlano(plano, q, tipo), mira };
    });
  }

  /**
   * Acerto manual do contador pela ficha: devolve (+1) ou tira (-1) uma
   * ação ou uma reação, para corrigir o que a mesa resolveu fora do sistema.
   * A ação acertada no turno da equipe acerta junto o saldo da equipe.
   * @param {number} delta +1 devolve, -1 tira.
   * @param {"acoes"|"reacoes"} [saldo]
   */
  async ajustarEconomia(delta, saldo = "acoes") {
    const eco = economiaDoAtor(this);
    if (!eco.rastreia || !["acoes", "reacoes"].includes(saldo)) return;
    const atual = eco[saldo];
    const passo = -Math.sign(Number(delta) || 0);
    const gastas = Math.clamp(atual.gastas + passo, 0, atual.max);
    const mudou = gastas - atual.gastas;
    if (!mudou) return;
    const update = { [`system.economia.${saldo}`]: { gastas, marca: atual.marca } };
    if (saldo === "acoes" && eco.daVez) {
      update["system.economia.turno"] = {
        gastas: Math.max(0, eco.turno.gastas + mudou), marca: eco.turno.marca
      };
    }
    await this.update(update);
  }

  /**
   * Zera saldos do contador, como o Atordoado manda (SRD 6.3): as reações
   * que restam somem, e no nível 2 as ações da rodada também. Gravado como
   * gasto, para continuar valendo até a próxima recarga mesmo depois que o
   * efeito acabar com a rodada.
   */
  async zerarEconomia({ acoes = false, reacoes = false } = {}) {
    const eco = economiaDoAtor(this);
    if (!eco.rastreia) return;
    const update = {};
    if (reacoes) update["system.economia.reacoes"] = { gastas: eco.reacoes.max, marca: eco.reacoes.marca };
    if (acoes) update["system.economia.acoes"] = { gastas: eco.acoes.max, marca: eco.acoes.marca };
    if (Object.keys(update).length) await this.update(update);
  }

  /**
   * Mirar (SRD 5.4): 1 ação, e uma vantagem a mais no próximo teste de
   * acerto à distância. Mirar de novo acumula; qualquer outra ação desfaz.
   */
  async mirar() {
    if (!this.podeAgir()) return;
    const gasto = await this.gastarAcoes(PYRO.acoesDoGuia.mirar.acoes, { mirar: true });
    if (!gasto.ok) return;
    await empilharCondicao(this, "mirando", 1);
    return anunciarAcao(this, game.i18n.localize("PYRO.Guia.mirar.Feito"), gasto.texto);
  }

  /**
   * Tomar cobertura (SRD 5.6): 1 reação, e os dados de Esquivar e Bloquear
   * dobram até a próxima ação do personagem.
   */
  async tomarCobertura() {
    if (!this.podeAgir()) return;
    if (barradoPorMental(this, "semReacoes")) return;
    const cfg = PYRO.acoesDoGuia.cobertura;
    const gasto = await this.gastarAcoes(cfg.acoes, { tipo: cfg.tipo });
    if (!gasto.ok) return;
    await empilharCondicao(this, "coberto", 1, undefined, { pilhas: "fixa" });
    return anunciarAcao(this, game.i18n.localize("PYRO.Guia.cobertura.Feito"), gasto.texto);
  }

  /** Mover-se: até a velocidade em metros, por 1 ação (SRD §5). */
  async mover() {
    if (!this.podeAgir()) return;
    const gasto = await this.gastarAcoes(1);
    if (!gasto.ok) return;
    return anunciarAcao(this, game.i18n.format("PYRO.Economia.Moveu", {
      metros: this.system.velocidade ?? 0
    }), gasto.texto);
  }

  /**
   * Dano de queda (SRD 5.5): abaixo de 2 metros não há dano, e a partir daí
   * 1d10 de impacto por metro da queda inteira. Os dados ignorados vêm de
   * quem amorteceu a queda (o traço Queda de uma técnica, por exemplo), e a
   * janela só pergunta, porque quem decide se a técnica valeu é a mesa.
   * Não custa ação: cair acontece com o personagem.
   */
  async sofrerQueda() {
    if (!this.isOwner) return;
    const res = await formularioDoAtor(this, {
      titulo: game.i18n.localize("PYRO.Guia.queda.Nome"),
      rotuloOk: "PYRO.Queda.Rolar",
      conteudo: campoNumero("metros", "PYRO.Queda.Metros", 2, 0)
        + campoNumero("ignorados", "PYRO.Queda.Ignorados", 0, 0)
        + `<p class="pyro-nota">${game.i18n.localize("PYRO.Queda.Dica")}</p>`
    });
    if (!res) return;
    const metros = Math.max(0, Math.floor(Number(res.metros) || 0));
    const dados = metros < PYRO.QUEDA_MINIMA ? 0
      : Math.max(0, metros - Math.max(0, Math.floor(Number(res.ignorados) || 0)));
    const speaker = ChatMessage.getSpeaker({ actor: this });
    const titulo = game.i18n.format("PYRO.Queda.Caiu", { nome: esc(this.name), metros });
    if (!dados) {
      return ChatMessage.create({
        speaker,
        content: `<div class="pyro-chat pyro-queda"><p><strong>${titulo}</strong></p>
          <p class="pyro-nota">${game.i18n.localize(metros < PYRO.QUEDA_MINIMA
            ? "PYRO.Queda.SemDano" : "PYRO.Queda.Amortecida")}</p></div>`
      });
    }
    const formula = `${dados}d10`;
    const roll = await new Roll(formula).evaluate();
    const tipo = "impacto";
    return ChatMessage.create({
      speaker,
      content: `<div class="pyro-chat pyro-queda"><p><strong>${titulo}</strong></p>
        ${await roll.render()}
        <p class="pyro-nota">${game.i18n.localize(PYRO.tiposDano[tipo]?.label ?? "")}</p></div>`,
      rolls: [roll],
      // Gravado como o dano dos ataques, para o menu do chat descontar a
      // defesa contra impacto de quem caiu.
      // A queda não é golpe: nenhuma defesa desconta dela (ignoraDefesa).
      flags: flagsDoSistema({ danos: [{ tipo, total: roll.total, formula }], cura: 0, ignoraDefesa: true }),
      sound: CONFIG.sounds.dice
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Posturas (SRD Técnicas)                                               */
  /* ---------------------------------------------------------------------- */

  /**
   * Postura ativa, ou null. A escolha é uma flag do ator e não um campo da
   * habilidade: só uma vale por vez, e guardá-la no ator torna impossível
   * ficar com duas ligadas.
   */
  get posturaAtiva() {
    const id = this.getFlag(SYSTEM_ID, "postura");
    const item = id ? this.items.get(id) : null;
    return item?.system?.ehPostura ? item : null;
  }

  /**
   * Entra numa postura, ou sai dela ao repetir a que já está ativa. Custa 1
   * ação em combate (SRD Técnicas), tirada do contador do turno.
   * @param {boolean} [opcoes.gratis] entrada pelo lembrete do começo da luta,
   *   que não cobra: o preço de esquecer é a ação, não o de lembrar.
   */
  async alternarPostura(item, { gratis = false } = {}) {
    if (item && !item.system?.ehPostura) return;
    const saindo = !item || this.posturaAtiva?.id === item.id;
    // Entrar ou trocar custa 1 ação; sair também é a guarda caindo, e aí não
    // há o que segurar — quem está esmagado pelo peso larga a postura.
    if (!saindo && !this.podeAgir()) return;
    const gasto = saindo || gratis ? { ok: true, texto: "" } : await this.gastarAcoes(1);
    if (!gasto.ok) return;
    await this.setFlag(SYSTEM_ID, "postura", saindo ? "" : item.id);
    // Entrar é o mesmo card de qualquer habilidade: o que a postura rende e a
    // descrição dela, que é o que a mesa precisa reler enquanto ela durar.
    // Sair não tem o que mostrar além do aviso.
    /*
     * Postura de NPC não vai para o chat aberto: o card traz a fórmula e a
     * descrição inteira, e o mestre trocando de guarda no meio da luta não
     * precisa entregar o que o inimigo faz. Personagem de jogador continua
     * anunciando na mesa, que é onde a postura importa.
     */
    const sussurro = temDonoJogador(this) ? [] : donosDe(this);
    if (!saindo) {
      const meta = [game.i18n.localize("PYRO.Postura.EntrouMeta"), gasto.texto]
        .filter(Boolean).join(" · ");
      return item.cardDeHabilidade(meta, sussurro);
    }
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      whisper: sussurro,
      content: `<p class="pyro-postura">${game.i18n.localize("PYRO.Postura.Saiu")}</p>`
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Transformações                                                        */
  /* ---------------------------------------------------------------------- */

  /**
   * As formas em que o personagem está, na ordem em que entrou nelas. Várias
   * valem juntas: os efeitos de todas entram na conta, cada linha na ordem e
   * na prioridade dela, como qualquer outro efeito do ator. A ordem de
   * entrada só decide a aparência (ver aparenciaDasFormas).
   */
  get transformacoesAtivas() {
    return formasAtivas(this)
      .map(id => this.items.get(id))
      .filter(item => item?.system?.ehTransformacao);
  }

  /** O personagem está nesta forma? */
  emTransformacao(itemId) {
    return formasAtivas(this).includes(itemId);
  }

  /**
   * Entra numa transformação, ou sai dela ao repetir a que já está ativa.
   * Entrar numa forma não desliga as outras.
   *
   * Diferente da postura, entrar é um uso: os custos da habilidade são
   * cobrados antes, e uma forma que o personagem não pode pagar não começa.
   * O prazo vive num efeito marcador no ator (ver marcadorDeForma) porque é o
   * relógio de tempo.mjs que sabe descontar turno, e é a morte dele que acaba
   * a forma, inclusive quando o mestre o apaga à mão.
   */
  async alternarTransformacao(item, { pontos = null } = {}) {
    return naFila(this, () => this.#entrarOuSairDaForma(item, pontos));
  }

  /**
   * @param {Record<number, number>|null} pontos os pontos de cada escalamento,
   *   vindos da janela da transformação com Intenção. Sem eles a janela abre
   *   antes de qualquer cobrança.
   * @returns false quando a entrada com pontos não aconteceu, para a janela
   *   continuar aberta.
   */
  async #entrarOuSairDaForma(item, pontos = null) {
    if (!item?.system?.ehTransformacao) return;
    // Com pontos o pedido veio da janela, que só entra: se a forma já está
    // ligada (dois cliques, duas janelas), nada acontece em vez de ela cair.
    if (this.emTransformacao(item.id)) return pontos ? false : this.#acabarForma(item.id, {});
    // O botão da ficha entra direto na forma, sem passar por usar(): sem esta
    // linha uma habilidade comprada e ainda não recebida seria cobrada aqui.
    if (item.system.adormecidaAtiva) {
      return ui.notifications.warn(
        game.i18n.format("PYRO.Despertar.AdormecidaAviso", { nome: item.name }));
    }

    let custos;
    let escala = null;
    if (item.system.transformaComIntencao) {
      if (!pontos) {
        const { abrirEscala } = await import("../apps/escala.mjs");
        return abrirEscala(this, item);
      }
      escala = await cobrarEscalaDaForma(this, item, pontos);
      if (!escala) return false;
      custos = escala.texto;
    } else {
      custos = await item.cobrarUso();
      if (custos === null) return; // faltou recurso: a forma não começa
    }

    /*
     * Um marcador perdido desta forma (a lista foi limpa à mão) sai antes de
     * ela entrar na lista: apagado depois, o ouvinte de expiração entenderia
     * que a forma que acabou de começar terminou.
     */
    await this.#apagarMarcador(item.id);
    await this.setFlag(SYSTEM_ID, "transformacoes", [...formasAtivas(this), item.id]);

    const prazo = duracaoDaForma(item, escala?.variaveis);
    await ActiveEffect.implementation.create(foundry.utils.mergeObject(
      dadosDePrazo(prazo?.valor ?? 0, prazo?.unidade ?? UNIDADE_PADRAO, {
        // Turnos passados desde a última cobrança da manutenção.
        transformacao: item.id, rotulo: item.name, manutencao: 0,
        // O que a Intenção rendeu vale enquanto a forma durar (ver variaveisDaForma).
        ...(escala ? { escala: { pontos: { ...pontos }, variaveis: escala.variaveis } } : {})
      }),
      { name: item.name, img: item.img, origin: item.uuid }
    ), { parent: this });
    await this.#vestirAparencia();

    const meta = [
      game.i18n.localize("PYRO.Transformacao.EntrouMeta"),
      prazo ? textoDePrazo(prazo) : null,
      custos || null,
      textoDaManutencao(item) || null
    ].filter(Boolean).join(" · ");
    // NPC transformado não entrega a descrição inteira da forma à mesa, pelo
    // mesmo motivo da postura: o card traz tudo o que ela faz.
    const sussurro = temDonoJogador(this) ? [] : donosDe(this);
    // Entrar na forma de um feitiço é um uso dele, e conta para o nível.
    const ehFeitico = item.system.ehFeitico === true;
    const classe = classeDoFeitico(item, escala?.calc);
    if (!escala && !ehFeitico) return item.cardDeHabilidade(meta, sussurro);
    return item.cardDeHabilidade(meta, sussurro, {
      antes: escala ? [htmlLinhasDaEscala(escala.calc, rotuloDosPontos(item))] : [],
      depois: [
        // Ponto além do limite cobra o teste de sobrecarga, rolado no botão.
        ...(escala?.calc.excesso > 0 ? [htmlSobrecargaDaEscala(this, item, escala.calc)] : []),
        ...(ehFeitico ? [htmlClasseDaRolagem(classe, item)] : [])
      ],
      flags: {
        ...(escala ? { variaveis: escala.variaveis } : {}),
        ...(ehFeitico ? flagsDaClasse(classe, item) : {})
      }
    });
  }

  /**
   * Acaba uma forma: tira da lista, apaga o marcador de prazo, devolve a
   * aparência e avisa a mesa. As outras formas continuam. Forma que já não
   * está ligada não faz nada, porque a saída é chamada também pela morte do
   * marcador, que pode chegar depois de alguém já ter saído pela ficha.
   *
   * @param {string} itemId a habilidade da forma.
   * @param {boolean} [opcoes.aviso] false quando quem chamou já contou o que
   *   aconteceu. O card do turno anuncia o prazo vencido e a manutenção que
   *   faltou com todo o resto, e um segundo aviso só repetiria a mesma linha
   *   noutra caixa.
   */
  async sairDaTransformacao(itemId, opcoes = {}) {
    return naFila(this, () => this.#acabarForma(itemId, opcoes));
  }

  async #acabarForma(itemId, { aviso = true }) {
    if (!this.emTransformacao(itemId)) return;
    const item = this.items.get(itemId) ?? null;
    /*
     * A lista muda antes do marcador: apagar o marcador com a forma ainda
     * listada faria o ouvinte de expiração acabar a mesma forma de novo.
     */
    // Lidas antes de o marcador sumir: o preço da volta e os efeitos de "ao
    // acabar" ainda contam com a Intenção com que a forma começou.
    const variaveis = flagsDe(marcadorDeForma(this, itemId))?.escala?.variaveis ?? null;
    await this.setFlag(SYSTEM_ID, "transformacoes",
      formasAtivas(this).filter(id => id !== itemId));
    await this.#apagarMarcador(itemId);
    await this.#vestirAparencia();

    // O preço da volta é cobrado depois que a forma cai, e não antes: os
    // efeitos dela não devem valer sobre a própria conta do que ela custou.
    const notas = await this.#cobrarFimDaForma(item, variaveis);
    notas.push(...await this.#aplicarEfeitosDoFim(item, variaveis));

    /*
     * Mesmo com o relógio anunciando o vencimento, o aviso sai quando a forma
     * cobrou algo: o card do turno diz que o prazo acabou, não que o
     * personagem ficou sem mana e com dois de exaustão.
     */
    if (!aviso && !notas.length) return;
    const linhas = [
      game.i18n.format("PYRO.Transformacao.Saiu", {
        nome: esc(item?.name ?? game.i18n.localize("PYRO.Transformacao.Nome"))
      }),
      ...notas
    ];
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      whisper: temDonoJogador(this) ? [] : donosDe(this),
      content: `<div class="pyro-chat">${linhas.map(l => `<p>${l}</p>`).join("")}</div>`
    });
  }

  /**
   * Cobra a manutenção das formas ligadas pelo tempo que passou. Uma forma
   * de "1 de estamina por minuto" paga 1 depois do primeiro minuto inteiro,
   * mais 1 depois do segundo, e assim por diante. A entrada já pagou o custo
   * da habilidade, então o relógio da manutenção começa em zero.
   *
   * Quem não consegue pagar paga as cobranças que couberem e sai da forma.
   * A estamina que faltar sai dos PV, como em qualquer custo, então ela
   * nunca derruba a forma sozinha.
   *
   * A saída fica com quem chamou, e não acontece aqui: o relógio desconta os
   * prazos antes de acabar a forma, como faz com a que vence sozinha, e os
   * efeitos de "ao acabar" começam a contar do zero.
   * @param {number} turnos quantos turnos passaram.
   * @returns {Promise<{relatos: string[], caidas: string[]}>} linhas para o
   *   card do relógio e as formas que não se pagaram.
   */
  async manterTransformacoes(turnos = 1) {
    const relatos = [];
    const caidas = [];
    for (const item of this.transformacoesAtivas) {
      const intervalo = intervaloDaManutencao(item);
      const cobra = custoDaManutencao(item);
      if (!intervalo || !Object.keys(cobra).length) continue;
      const marcador = marcadorDeForma(this, item.id);
      if (!marcador) continue;
      const flags = flagsDe(marcador) ?? {};
      const { vezes, resto } = cobrancasDaManutencao({
        acumulado: flags.manutencao, turnos, intervalo,
        restam: flags.turnos ?? flags.rodadas ?? null
      });
      if (resto !== (Number(flags.manutencao) || 0)) {
        await marcador.update({ [`flags.${SYSTEM_ID}.manutencao`]: resto });
      }
      if (!vezes) continue;

      const forma = esc(item.name);
      const nome = esc(this.name);
      /*
       * A energia acumulada do cultivo paga a manutenção só para quem já
       * escolheu isso nesta forma (ver resolverManutencao). Antes da escolha
       * a conta é só com a barra.
       */
      const usaReserva = flags.usaCondensacao === true;
      const comReserva = this.#recursosComCondensacao();
      const pagaveis = cobrancasPagaveis(cobra, usaReserva ? comReserva : this.system.recursos, vezes);
      // O que daria para pagar entrando a reserva, medido antes de cobrar.
      const comAjuda = usaReserva ? pagaveis : cobrancasPagaveis(cobra, comReserva, vezes);
      if (pagaveis > 0) {
        const total = Object.fromEntries(
          Object.entries(cobra).map(([chave, valor]) => [chave, valor * pagaveis]));
        const pago = await this.pagarCustos(total, { condensacao: usaReserva });
        if (pago) {
          relatos.push(game.i18n.format("PYRO.Tempo.Manteve", {
            nome, forma, custos: textosDoPagamento(pago).join(" ")
          }));
        }
      }
      if (pagaveis >= vezes) continue;
      /*
       * Faltou energia na barra, mas a acumulada cobriria: a forma não cai.
       * A escolha vai para o chat, para quem controla o personagem, e as
       * cobranças que ficaram para trás esperam a resposta.
       */
      if (comAjuda > pagaveis) {
        const devidas = (Number(flags.manutencaoDevida) || 0) + (vezes - pagaveis);
        // Lido antes de gravar: o update mexe neste mesmo objeto de flags.
        const jaPerguntou = flags.perguntouCondensacao === true;
        await marcador.update({
          [`flags.${SYSTEM_ID}.manutencaoDevida`]: devidas,
          [`flags.${SYSTEM_ID}.perguntouCondensacao`]: true
        });
        if (!jaPerguntou) await this.#perguntarManutencao(item);
        continue;
      }
      relatos.push(game.i18n.format("PYRO.Tempo.FormaCaiu", { nome, forma }));
      caidas.push(item.id);
    }
    return { relatos, caidas };
  }

  /** Os recursos com a energia acumulada do cultivo somada à barra de energia. */
  #recursosComCondensacao() {
    const recursos = this.system.recursos ?? {};
    const reserva = Math.max(0, Number(this.system.cultivo?.acumulada) || 0);
    return { ...recursos, energia: { ...recursos.energia, value: (Number(recursos.energia?.value) || 0) + reserva } };
  }

  /** O card que pergunta se a forma continua às custas da energia acumulada. */
  #perguntarManutencao(item) {
    const dados = { nome: esc(this.name), forma: esc(item.name) };
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      whisper: temDonoJogador(this) ? [] : donosDe(this),
      content: `<div class="pyro-chat pyro-manutencao" data-ator-uuid="${this.uuid}" data-item-id="${item.id}">
        <p>${game.i18n.format("PYRO.Transformacao.Manutencao.SemEnergia", dados)}</p>
        <div class="pyro-contar-botoes">
          <button type="button" class="pyro-manter-forma" data-escolha="continuar">
            <i class="fa-solid fa-yin-yang"></i> ${game.i18n.localize("PYRO.Transformacao.Manutencao.Continuar")}</button>
          <button type="button" class="pyro-manter-forma" data-escolha="parar">
            <i class="fa-solid fa-stop"></i> ${game.i18n.localize("PYRO.Transformacao.Manutencao.Parar")}</button>
        </div>
      </div>`
    });
  }

  /**
   * A resposta ao card da manutenção. Continuar marca a forma para usar a
   * energia acumulada dali em diante, sem perguntar de novo, e paga as
   * cobranças que ficaram esperando. Parar sai da forma.
   * @param {string} itemId a transformação.
   * @param {boolean} continuar
   * @returns {Promise<boolean>} false quando não havia o que resolver.
   */
  async resolverManutencao(itemId, continuar) {
    const item = this.items.get(itemId);
    const marcador = marcadorDeForma(this, itemId);
    if (!item || !marcador || !this.emTransformacao(itemId)) return false;
    if (!continuar) {
      await this.sairDaTransformacao(itemId);
      return true;
    }
    const devidas = Math.max(0, Number(flagsDe(marcador)?.manutencaoDevida) || 0);
    await marcador.update({
      [`flags.${SYSTEM_ID}.usaCondensacao`]: true,
      [`flags.${SYSTEM_ID}.manutencaoDevida`]: 0,
      [`flags.${SYSTEM_ID}.perguntouCondensacao`]: false
    });
    const cobra = custoDaManutencao(item);
    const pagaveis = cobrancasPagaveis(cobra, this.#recursosComCondensacao(), devidas);
    const linhas = [];
    if (pagaveis > 0) {
      const total = Object.fromEntries(Object.entries(cobra).map(([chave, valor]) => [chave, valor * pagaveis]));
      const pago = await this.pagarCustos(total, { condensacao: true });
      if (pago) {
        linhas.push(game.i18n.format("PYRO.Tempo.Manteve", {
          nome: esc(this.name), forma: esc(item.name), custos: textosDoPagamento(pago).join(" ")
        }));
      }
    }
    // Nem a acumulada cobre o que ficou para trás: a forma cai agora.
    if (pagaveis < devidas) {
      linhas.push(game.i18n.format("PYRO.Tempo.FormaCaiu", { nome: esc(this.name), forma: esc(item.name) }));
      await this.sairDaTransformacao(itemId, { aviso: false });
    }
    if (linhas.length) {
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        whisper: temDonoJogador(this) ? [] : donosDe(this),
        content: `<div class="pyro-chat">${linhas.map(l => `<p>${l}</p>`).join("")}</div>`
      });
    }
    return true;
  }

  /**
   * Veste a aparência das formas ligadas, ou devolve a original quando
   * nenhuma delas troca a imagem.
   *
   * A original é guardada no ator na primeira troca, e não lida da ficha na
   * saída: com duas formas ligadas, a imagem da ficha já é a de uma delas.
   * Token não vinculado mexe só no próprio token. O vinculado mexe no token
   * padrão e em todos os tokens dele nas cenas, cada um voltando para a
   * imagem que tinha.
   */
  async #vestirAparencia() {
    const { retrato, token } = aparenciaDasFormas(this.transformacoesAtivas);
    let original = flagsDe(this)?.aparenciaOriginal ?? null;
    if (!retrato && !token && !original) return;

    const tokens = this.#tokensDoAtor();
    if (!original) {
      original = {
        retrato: this.img,
        prototipo: this.isToken ? null : (this.prototypeToken?.texture?.src ?? null),
        tokens: tokens.map(t => ({ uuid: t.uuid, src: t.texture?.src ?? "" }))
      };
      await this.setFlag(SYSTEM_ID, "aparenciaOriginal", original);
    }

    const update = {};
    const img = retrato ?? original.retrato;
    if (img && this.img !== img) update.img = img;
    if (!this.isToken && original.prototipo) {
      const src = token ?? original.prototipo;
      if (this.prototypeToken?.texture?.src !== src) update["prototypeToken.texture.src"] = src;
    }
    if (Object.keys(update).length) await this.update(update);

    for (const t of tokens) {
      // Token posto na cena depois da troca não tem original guardado: ele
      // nasceu do token padrão, e é para o padrão que ele volta.
      // Com imagem aleatória ("goblin*.webp") o padrão não é um arquivo, e o
      // token fica como está em vez de ganhar um caminho que não carrega.
      const src = token
        ?? original.tokens?.find(o => o.uuid === t.uuid)?.src
        ?? (original.prototipo?.includes("*") ? null : original.prototipo);
      if (src && t.texture?.src !== src) await t.update({ "texture.src": src });
    }

    if (!retrato && !token) await this.unsetFlag(SYSTEM_ID, "aparenciaOriginal");
  }

  /** Os tokens que mostram este ator, em todas as cenas. */
  #tokensDoAtor() {
    if (this.isToken) return this.token ? [this.token] : [];
    return (game.scenes?.contents ?? []).flatMap(cena =>
      cena.tokens.filter(t => t.actorLink && t.actorId === this.id));
  }

  /**
   * Cobra o que a forma leva embora ao cair (SRD não tem isto: é da mesa).
   * Cada linha é um recurso, tirando um tanto ou tudo o que houver. O que o
   * personagem não tem não vira dívida nem cai em PV — a forma já acabou, e
   * cobrar o que não existe mataria por engano.
   */
  async #cobrarFimDaForma(item, variaveis = null) {
    const linhas = (item?.system?.fimDaForma ?? []).map(linha => [linha.recurso, linha]);
    if (!linhas.length) return [];
    const recursos = this.system.recursos ?? {};
    const dados = { ...item.getRollData(), ...(variaveis ?? {}) };
    const update = {};
    const notas = [];
    for (const [chave, linha] of linhas) {
      /*
       * Só os recursos que a ficha oferece. PV fica de fora: tirar vida por
       * aqui passaria por cima do caminho do dano e do desmaio que ele
       * dispara. A Força de Vontade entra, e é o preço mais caro que uma
       * forma pode cobrar — ela não volta com descanso nenhum (SRD
       * Atributos), então cobrá-la aqui é tirar do personagem algo que só o
       * jogo devolve.
       */
      if (!PYRO.recursosDeGasto().includes(chave)) continue;
      const atual = Number(recursos[chave]?.value);
      const tirado = gastoDoFim(linha, atual, dados);
      if (tirado <= 0) continue;
      update[`system.recursos.${chave}.value`] = atual - tirado;
      notas.push(game.i18n.format("PYRO.Transformacao.Fim.Gastou", {
        valor: tirado,
        recurso: game.i18n.localize(
          PYRO.recursosCustom?.[chave]?.label ?? `PYRO.Recursos.${chave}`)
      }));
    }
    if (Object.keys(update).length) await this.update(update);
    return notas;
  }

  /**
   * Aplica os efeitos marcados como "ao acabar" na habilidade: é por eles que
   * a forma deixa exaustão, queimando ou qualquer outra condição de ressaca.
   * Vão como cópia, pelo mesmo caminho do efeito de uso, para o prazo começar
   * a contar agora e o @nvl congelar no nível de hoje.
   */
  async #aplicarEfeitosDoFim(item, variaveis = null) {
    const notas = [];
    for (const efeito of item?.effects ?? []) {
      if (!flagsDe(efeito)?.aoAcabar || efeito.disabled) continue;
      await ActiveEffect.implementation.create(
        dadosDoEfeitoAplicado(efeito, variaveis ?? {}), { parent: this });
      notas.push(game.i18n.format("PYRO.Transformacao.Fim.Efeito", { nome: esc(efeito.name) }));
    }
    return notas;
  }

  /** Apaga o marcador de prazo de uma forma, se houver. */
  async #apagarMarcador(itemId) {
    const ids = (this.effects ?? [])
      .filter(e => flagsDe(e)?.transformacao === itemId)
      .map(e => e.id);
    if (ids.length) await this.deleteEmbeddedDocuments("ActiveEffect", ids);
  }

  /** Tomar Ar: recupera VIG/2 de estamina, até o máximo. Custa uma ação. */
  async tomarAr() {
    if (!this.podeAgir()) return;
    const gasto = await this.gastarAcoes(1, { tomarAr: true });
    if (!gasto.ok) return;
    const estamina = this.system.recursos.estamina;
    // A culpa não deixa respirar direito: metade do fôlego de volta.
    const pelaMetade = regraMental(this, "tomarArMetade");
    const cheio = Math.floor(this.system.atributos.vig.total / 2);
    const rec = pelaMetade ? Math.floor(cheio / 2) : cheio;
    await this.update({
      "system.recursos.estamina.value": Math.min(estamina.max, estamina.value + rec)
    });
    const texto = game.i18n.format("PYRO.Chat.TomarAr", { valor: rec, custo: gasto.texto })
      + (pelaMetade ? ` ${game.i18n.localize("PYRO.Mental.TomarArMetade")}` : "");
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<p>${texto}</p>`
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Aplicação de dano e cura (menu do chat)                               */
  /* ---------------------------------------------------------------------- */

  /**
   * Aplica dano descontando a defesa de cada tipo separadamente:
   *   (dano1 - defesa1) + (dano2 - defesa2) ...
   * Cada parcela tem piso 0, então uma defesa alta nunca vira cura.
   * Dano de categoria mental consome Mana em vez de PV (SRD §6).
   *
   * @param {Array<{tipo: string, total: number}>} entradas
   * @param {object} [opcoes]
   * @param {number} [opcoes.multiplicador]  metade (0.5), dobro (2)...
   * @param {boolean} [opcoes.ignorarDefesa] força o valor cheio
   * @param {boolean} [opcoes.mental]        trata tudo como mental
   * @param {string} [opcoes.regiao]         cabeca, torso, bracos ou pernas
   * @param {boolean} [opcoes.ignorarGuarda] o que passar vai direto para a Vida
   * @returns {Promise<string>} resumo com a conta feita
   */
  async aplicarDano(entradas, {
    multiplicador = 1, ignorarDefesa = false, mental = false, recursoMental = "mana",
    regiao = PYRO.armadura.regiaoPadrao, ignorarGuarda = false
  } = {}) {
    const recursos = this.system.recursos;
    // A defesa é a da região atingida: a geral mais a local dela. Golpe sem
    // região declarada pega no torso.
    const totais = this.system.defesasNaRegiao(regiao);
    /*
     * O recurso vem declarado no golpe, e é nele que o dano mental entra. Um
     * recurso próprio de caminho (Energia Natural e afins) existe no schema de
     * todo ator, mas só vale para quem o caminho concedeu — por isso a
     * pergunta é essa, e não a existência do campo.
     *
     * Quem não tem o recurso não sofre o dano: um golpe que queima mana não
     * tem o que queimar num alvo sem magia. O card diz isso em vez de cobrar
     * de outra barra.
     */
    const proprio = PYRO.recursosCustom?.[recursoMental];
    const temRecurso = !!recursos[recursoMental]
      && (!proprio || (this.system.recursosConcedidos ?? []).includes(recursoMental));
    let emPv = 0;
    let emRecurso = 0;
    const contas = [];

    /*
     * Molhado espera o frio: a primeira instância de dano de frio que chegar
     * leva as pilhas como dados a mais, do mesmo dado do golpe, e consome a
     * condição inteira. Rolado aqui, e não na origem, porque quem molhou o
     * alvo raramente é quem congela.
     */
    // Dano mental não tem tipo elemental: ele drena recurso, não congela.
    const frias = mental ? [] : entradas.filter(e => e.tipo === "frio");
    // Todas as fórmulas de frio juntas: o Molhado acompanha o maior dado do
    // golpe, e não o da primeira parcela que apareceu na lista.
    const molhado = frias.length
      ? dadosDeMolhado(this, frias.map(e => e.formula ?? "").join(" "))
      : null;
    let extraMolhado = 0;
    if (molhado) {
      const roll = await new Roll(`${molhado.pilhas}d${molhado.faces}`).evaluate();
      extraMolhado = roll.total;
      await reduzirCondicao(this, "molhado");
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        flavor: game.i18n.format("PYRO.Condicoes.MolhadoConsumido", {
          nome: esc(this.name), pilhas: molhado.pilhas, faces: molhado.faces
        })
      });
    }

    for (const entrada of entradas) {
      const tipo = mental ? "mental" : entrada.tipo;
      // O extra do Molhado entra antes da defesa: é dano da mesma instância.
      const comMolhado = entrada.total + (tipo === "frio" ? extraMolhado : 0);
      const bruto = Math.floor(comMolhado * multiplicador);
      if (tipo === "frio") extraMolhado = 0;
      // Sem tipo conhecido (rolagem avulsa no chat) não há defesa a aplicar.
      const defesa = ignorarDefesa || !tipo ? 0 : (totais[tipo] ?? 0);
      const liquido = Math.max(0, bruto - defesa);

      if (PYRO.tiposDano[tipo]?.categoria === "mental") emRecurso += liquido;
      else emPv += liquido;

      const rotulo = tipo ? game.i18n.localize(PYRO.tiposDano[tipo]?.label ?? tipo) : "";
      contas.push(defesa
        ? `${rotulo} ${bruto}-${defesa}=${liquido}`
        : `${rotulo} ${liquido}`.trim());
    }

    // O golpe bate primeiro na Guarda; só o que passa dela chega ao PV.
    const { update, naGuarda, noPv, guarda: guardaNova, pv: pvNovo } = this.perdaDeVida(emPv, { semGuarda: ignorarGuarda });
    if (emRecurso && temRecurso) {
      update[`system.recursos.${recursoMental}.value`] =
        Math.max(0, recursos[recursoMental].value - emRecurso);
    }
    await this.update(update);

    const nomeRecurso = () =>
      game.i18n.localize(PYRO.recursosDrenaveis()[recursoMental] ?? recursoMental);
    const partes = [];
    if (naGuarda) {
      partes.push(game.i18n.format("PYRO.Chat.AplicouDanoGuarda", { valor: naGuarda, guarda: guardaNova }));
    }
    if (noPv) partes.push(game.i18n.format("PYRO.Chat.AplicouDano", { valor: noPv, pv: pvNovo }));
    if (emRecurso && temRecurso) {
      partes.push(game.i18n.format("PYRO.Chat.AplicouMental", {
        valor: emRecurso, recurso: nomeRecurso()
      }));
    }
    if (emRecurso && !temRecurso) {
      partes.push(game.i18n.format("PYRO.Chat.MentalSemRecurso", { recurso: nomeRecurso() }));
    }
    if (!partes.length) partes.push(game.i18n.localize("PYRO.Chat.DefesaAbsorveu"));

    // A região só interessa quando alguma defesa foi descontada.
    const onde = !ignorarDefesa && !mental && contas.some(c => c.includes("="))
      ? `${game.i18n.localize(`PYRO.Armadura.Regiao.${regiao}`)}: ` : "";
    return `${this.name}: ${partes.join(" · ")} (${onde}${contas.join(" + ")})`;
  }

  /**
   * Cura até o máximo. Sem dizer onde, a cura vai para a Guarda; `em: "vida"`
   * é a que fecha ferida de verdade.
   */
  async aplicarCura(valor, { em = "guarda" } = {}) {
    const chave = em === "vida" ? "pv" : "guarda";
    const rec = this.system.recursos[chave];
    const novo = Math.min(rec.max, rec.value + Math.max(0, Math.floor(valor)));
    await this.update({ [`system.recursos.${chave}.value`]: novo });
    const texto = chave === "pv"
      ? game.i18n.format("PYRO.Chat.AplicouCura", { valor: novo - rec.value, pv: novo })
      : game.i18n.format("PYRO.Chat.AplicouCuraGuarda", { valor: novo - rec.value, guarda: novo });
    return `${this.name}: ${texto}`;
  }

  /** Devolve um recurso qualquer da ficha (energia, mana), até o máximo dele. */
  async aplicarRecurso(chave, valor) {
    if (chave === "estamina") return this.aplicarEstamina(valor);
    const rec = this.system.recursos[chave];
    const nome = game.i18n.localize(PYRO.recursosCustom?.[chave]?.label ?? `PYRO.Recursos.${chave}`);
    if (!rec) return `${this.name}: ${game.i18n.format("PYRO.Chat.SemRecurso", { recurso: nome })}`;
    const novo = Math.clamp(rec.value + Math.floor(valor), 0, rec.max);
    await this.update({ [`system.recursos.${chave}.value`]: novo });
    return `${this.name}: ${game.i18n.format("PYRO.Chat.AplicouRecurso", { valor: novo - rec.value, recurso: nome, agora: novo })}`;
  }

  /** Devolve estamina (efeitos de fôlego, itens). */
  async aplicarEstamina(valor) {
    const estamina = this.system.recursos.estamina;
    const novo = Math.clamp(estamina.value + Math.floor(valor), 0, estamina.max);
    await this.update({ "system.recursos.estamina.value": novo });
    return `${this.name}: ${game.i18n.format("PYRO.Chat.AplicouEstamina", { valor: novo - estamina.value })}`;
  }

  /* ---------------------------------------------------------------------- */
  /*  Recuperação por passagem de tempo                                     */
  /* ---------------------------------------------------------------------- */

  /** Recursos personalizados que este personagem tem acesso. */
  #recursosExtras() {
    return (this.system.recursosConcedidos ?? []).filter(c => this.system.recursos[c]);
  }

  /**
   * Início de cena: cada recurso recupera o que a fórmula de recuperação dele
   * diz (ver PYRO.recursosBasePadrao). No padrão, estamina cheia, metade da
   * INT de mana e DET + 1 de energia. O PV só volta no descanso.
   * `aviso: false` deixa o card para quem chamou: o descanso conta a cena
   * junto com o resto num card só.
   */
  async recuperarCena({ aviso = true } = {}) {
    const recursos = this.system.recursos;
    /*
     * A densidade da região onde o token está multiplica a recuperação do que
     * vem do ar: em mana abundante recupera-se em dobro, sem mana nenhuma não
     * se recupera (ver PYRO.arDoRecurso). O que é do corpo não depende dela.
     */
    const fatores = {
      mana: multRecuperacaoDoAtor(this, "mana"),
      energia: multRecuperacaoDoAtor(this, "energia")
    };
    const mudancas = {};
    for (const chave of [...Object.keys(PYRO.recursosBase), ...this.#recursosExtras()]) {
      const rec = recursos[chave];
      if (!rec?.recuperacao) continue;
      const ar = PYRO.arDoRecurso(chave);
      const ganho = ar ? comDensidade(rec.recuperacao, fatores[ar]) : rec.recuperacao;
      if (ganho > 0) mudancas[`system.recursos.${chave}.value`] = Math.min(rec.max, rec.value + ganho);
    }
    if (Object.keys(mudancas).length) await this.update(mudancas);
    if (!aviso) return null;
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<p>${game.i18n.localize("PYRO.Chat.NovaCena")}</p>`
    });
  }

}
