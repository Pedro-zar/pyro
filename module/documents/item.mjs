import { prepararItemNovo, validarEdicaoInventario, validarExclusaoInventario, migrarInventario } from '../inventario.mjs';
/**
 * Documento de item: nomes derivados, consistência de caminho/habilidade/runa
 * nos hooks de criação e edição, e o "usar" de cada tipo (cards do chat).
 */
import { PYRO } from "../config.mjs";
import { scalingsPadrao, abrirConjurador } from "../magia.mjs";
import { executarTecnica } from "../tecnica.mjs";
import { ehBasica, tecnicaBasica } from "../tecnicas-basicas.mjs";
import { formulaPool, rolarFormula, comUnidade } from "../dados.mjs";
import { aceitaFracao } from "../inventario-regras.mjs";
import {
  htmlEfeitosDeUso, ajustesDeAtributo, ajustesDeCusto, custoAjustado
} from "../efeitos.mjs";
import { esc, enriquecer } from "../ui.mjs";
import { flagsDoSistema } from "../sistema.mjs";
import { variaveisDaForma } from "../regras-efeito.mjs";

/** Nome automático de um caminho: "Caminho do <raça ou profissão>". */
export function nomeDoCaminho(sys) {
  let base;
  if (sys.ehRacial) {
    base = PYRO.racas[sys.raca]
      ? PYRO.nomeDaRaca(sys.raca, sys.racaDetalhe || game.i18n.localize("PYRO.Item.SemDetalhe"))
      : (sys.racaDetalhe || "");
  } else {
    base = sys.nomeCaminho || "";
  }
  base = base.trim();
  if (!base) base = game.i18n.localize("PYRO.Item.SemDetalhe");
  return game.i18n.format("PYRO.CaminhoNome", { nome: base });
}

/** Nome automático de uma runa: a palavra/gesto, o elemento ou a forma, ou o tipo como reserva. */
export function nomeDaRuna(sys) {
  const palavra = (sys.palavra ?? "").trim();
  if (palavra) return palavra;
  const cfg = sys.tipoRuna === "elemento" ? PYRO.elementos[sys.subtipo] : PYRO.formasMagia[sys.forma];
  if (cfg) return game.i18n.localize(cfg.label);
  return game.i18n.localize(PYRO.tiposRuna[sys.tipoRuna] ?? "TYPES.Item.runa");
}

/** A chave da tabela que dá os números padrão da runa: o elemento ou a forma. */
const chaveDaRuna = sys => (sys.tipoRuna === "forma" ? sys.forma : sys.subtipo);

export class PyroItem extends Item {
  /** Cabeçalho padrão dos cards do chat: ícone, nome e linha de contexto. */
  #topoHTML(meta) {
    return `<header class="pyro-item-topo">
      <img src="${this.img}" alt="" />
      <div>
        <h3>${esc(this.name)}</h3>
        ${meta ? `<span class="pyro-item-meta">${meta}</span>` : ""}
      </div>
    </header>`;
  }

  /** Runas criadas num ator nascem num elemento que ele tem afinidade. */
  async _preCreate(data, options, user) {
    const permitido = await super._preCreate(data, options, user);
    prepararItemNovo(this, data, options);
    if (permitido === false) return false;

    // Cada básica é uma por ficha: a segunda cópia (duplicar, arrastar de
    // outra ficha) dividiria o nível e os traços em dois itens.
    if (ehBasica(this) && this.actor && tecnicaBasica(this.actor, this.system.basica)) {
      ui.notifications.warn(game.i18n.format("PYRO.Tecnica.BasicaRepetida", { nome: this.name }));
      return false;
    }

    /*
     * Ícone do tipo, quando ninguém escolheu um. O Foundry dá a mesma sacola a
     * tudo que nasce, e uma lista de vinte itens com o mesmo desenho não diz
     * nada. Item vindo de compêndio ou duplicado já traz o seu e passa direto.
     */
    // Feitiço criado pela ficha já nasce com o custo e o rótulo dele.
    if (this.type === "habilidade" && this.system.ehFeitico) {
      const fonte = {};
      if (!PYRO.CATEGORIAS_DE_FEITICO.includes(this.system.categoria)) fonte["system.categoria"] = PYRO.CATEGORIAS_DE_FEITICO[0];
      if (!(this.system.escala?.custos ?? []).length) fonte["system.escala.custos"] = PYRO.custosDoFeitico();
      if (!this.system.escala?.rotulo) fonte["system.escala.rotulo"] = game.i18n.localize("PYRO.Feitico.Intencao");
      if (!foundry.utils.isEmpty(fonte)) this.updateSource(fonte);
    }
    const padraoDoTipo = this.type === "habilidade" && this.system.ehFeitico
      ? PYRO.iconePorTipo.feitico : PYRO.iconePorTipo[this.type];
    if (padraoDoTipo && (!data.img || data.img === this.constructor.DEFAULT_ICON)) {
      this.updateSource({ img: PYRO.icone(padraoDoTipo) });
    }
    if (this.type === "runa" && this.actor) {
      const alteracoes = {};
      // Elemento nasce num que o personagem tem afinidade, não no fogo fixo.
      const afinidades = this.actor.system.afinidadesElementos ?? [];
      if (this.system.tipoRuna === "elemento" && !data.system?.subtipo
        && afinidades.length && !afinidades.includes(this.system.subtipo)) {
        alteracoes["system.subtipo"] = afinidades[0];
      }
      if (!foundry.utils.isEmpty(alteracoes)) this.updateSource(alteracoes);
      /*
       * Runa criada em branco pela ficha chega com o nome genérico do tipo, e
       * aí vira o nome do elemento ("Raio"). Runa vinda do compêndio ou de
       * outra ficha mantém o nome que já tem.
       */
      if (!data.name || data.name === game.i18n.localize("TYPES.Item.runa")) {
        this.updateSource({ name: nomeDaRuna(this.system) });
      }
      // Já nasce com o que as regras dão para aquele elemento ou forma.
      if (!data.system?.scalings?.length) {
        const sys = this.system;
        this.updateSource({ "system.scalings": scalingsPadrao(sys.tipoRuna, chaveDaRuna(sys)) });
      }
      // Elementos de Subjulgar (Morte) nascem com o modo ligado.
      if (data.system?.subjulgar === undefined && this.system.tipoRuna === "elemento"
        && PYRO.elementos[this.system.subtipo]?.subjulgar) {
        this.updateSource({ "system.subjulgar": true });
      }
    }
    if (this.type === "caminho") {
      if (!data.name?.trim()) this.updateSource({ name: nomeDoCaminho(this.system) });
      // Caminho vindo de compêndio ou duplicado pode trazer tamanho fora da
      // faixa da raça: encaixa já na criação.
      if (this.system.ehRacial) {
        const ajustado = PYRO.tamanhoNaFaixa(this.system.raca, this.system.tamanho);
        if (ajustado !== this.system.tamanho) this.updateSource({ "system.tamanho": ajustado });
        const exato = PYRO.tamanhoExatoNaFaixa(ajustado, this.system.tamanhoExato);
        if (exato !== this.system.tamanhoExato) this.updateSource({ "system.tamanhoExato": exato });
      }
    }
    if (this.type === "runa" && data.system?.palavra) {
      this.updateSource({ name: nomeDaRuna(this.system) });
    }
  }

  /** Caminho novo num ator já nasce com a habilidade base dele. */
  async _onCreate(data, options, userId) {
    super._onCreate(data, options, userId);
    // Só o cliente que criou mexe nos outros itens, senão duplica.
    if (userId !== game.user.id || !this.actor) return;
    if (!options.inventarioOperacao && this.system.inventario && !this.system.inventario.versao) await migrarInventario(this.actor);
    if (this.type !== "caminho") return;
    await Item.implementation.create({
      name: game.i18n.localize("PYRO.Item.HabilidadeBase"),
      type: "habilidade",
      system: { caminho: this.id, ranque: 1, ehBase: true }
    }, { parent: this.actor });
  }

  /**
   * Correções antes de gravar, uma etapa por tipo de item. Cada etapa mexe em
   * `sys` (o system que chegou) e devolve o resultado em `changed`.
   */
  async _preUpdate(changed, options, user) {
    const permitido = await super._preUpdate(changed, options, user);
    validarEdicaoInventario(this, changed, options);
    if (permitido === false) return false;

    const sys = changed.system ?? {};
    // Meia unidade só no item que aceita fração; nos outros a conta é inteira.
    if (typeof sys.quantidade === "number" && !Number.isInteger(sys.quantidade)) {
      const depois = { type: this.type, system: { categoria: sys.categoria ?? this.system.categoria } };
      sys.quantidade = aceitaFracao(depois)
        ? Math.round(sys.quantidade * 4) / 4 : Math.round(sys.quantidade);
    }
    const etapa = {
      runa: this.#antesDeGravarRuna,
      arma: this.#antesDeGravarArma,
      habilidade: this.#antesDeGravarHabilidade,
      tecnica: this.#antesDeGravarTecnica,
      caminho: this.#antesDeGravarCaminho
    }[this.type];
    etapa?.call(this, changed, sys);
  }

  /**
   * Habilidade que é feitiço: nunca passiva nem postura, e ao virar feitiço
   * ganha o custo padrão (energia e estamina por Intenção) se ainda não tem
   * custo nenhum escrito na escala.
   */
  #antesDeGravarHabilidade(changed, sys) {
    const ehFeitico = sys.ehFeitico ?? this.system.ehFeitico;
    if (!ehFeitico) return;
    const categoria = sys.categoria ?? this.system.categoria;
    if (!PYRO.CATEGORIAS_DE_FEITICO.includes(categoria)) sys.categoria = PYRO.CATEGORIAS_DE_FEITICO[0];
    const virou = sys.ehFeitico === true && !this.system.ehFeitico;
    const custos = sys.escala?.custos ?? this.system.escala?.custos ?? [];
    if (virou && !custos.length) {
      sys.escala = { ...(sys.escala ?? {}), custos: PYRO.custosDoFeitico() };
      if (!this.system.escala?.rotulo && !sys.escala.rotulo) sys.escala.rotulo = game.i18n.localize("PYRO.Feitico.Intencao");
    }
    changed.system = sys;
  }

  /** Runa: o nome acompanha a palavra, o elemento ou a forma. */
  #antesDeGravarRuna(changed, sys) {
    if (!["palavra", "tipoRuna", "subtipo", "forma"].some(campo => campo in sys)) return;
    const projecao = foundry.utils.mergeObject(this.system.toObject(), sys, { inplace: false });
    changed.name = nomeDaRuna(projecao);
    /*
     * Trocar o elemento não mexe nas Intenções que já estão escritas. Elas
     * são trabalho de quem montou a runa, e apagá-las por causa de uma troca
     * de elemento já custou perder ajustes feitos à mão — quem quiser os
     * números do elemento novo usa o botão de restaurar o padrão.
     *
     * Runa que ainda não tem Intenção nenhuma ganha as do elemento novo: aí
     * não há o que perder, e é o que faz uma runa em branco ser útil.
     */
    const mudouNatureza = ["tipoRuna", "subtipo", "forma"]
      .some(campo => campo in sys && sys[campo] !== this.system[campo]);
    if (mudouNatureza && !(this.system.scalings ?? []).length) {
      sys.scalings = scalingsPadrao(projecao.tipoRuna, chaveDaRuna(projecao));
      changed.system = sys;
    }
  }

  /*
   * Arma à distância: o alcance máximo nunca fica abaixo do menor. Máximo
   * zero é corpo a corpo, e aí o menor é o alcance da arma (um bastão chega
   * a 1m) — a correção não vale para esse caso, senão toda arma de mão
   * viraria arma de arremesso ao ser editada.
   */
  #antesDeGravarArma(changed, sys) {
    if ("alcanceMenor" in sys || "alcanceMaximo" in sys) {
      const menor = sys.alcanceMenor ?? this.system.alcanceMenor;
      const maximo = sys.alcanceMaximo ?? this.system.alcanceMaximo;
      if (maximo > 0 && menor > maximo) sys.alcanceMaximo = menor + 1;
      changed.system = sys;
    }
  }

  /** Técnica: as regras da básica, da postura, do custo e da arma escolhida. */
  #antesDeGravarTecnica(changed, sys) {
    /*
     * Técnica presa a uma postura: o nome acompanha o id escolhido, e é ele
     * que segura a regra quando a técnica é copiada para outro personagem,
     * onde o id da postura é outro. Escolher "nenhuma" limpa os dois.
     *
     * Id que não resolve numa postura desta ficha mantém o nome guardado, em
     * vez de apagá-lo: é o caso da técnica que veio de outro personagem, e é
     * justamente o nome que faz a regra continuar valendo lá.
     */
    if (sys.postura?.id !== undefined) {
      const id = sys.postura.id;
      const item = id ? this.actor?.items?.get(id) : null;
      const daFicha = item?.type === "habilidade" && item.system?.ehPostura ? item : null;
      sys.postura = {
        id,
        nome: !id ? "" : (daFicha?.name ?? sys.postura.nome ?? this.system.postura.nome ?? "")
      };
      changed.system = sys;
    }

    /*
     * Técnica básica: nada nela é editável. O grau do traço sai do nível
     * (ver TecnicaData), e o resto é a régua comum de todo mundo. A mudança
     * que chegar por fora da ficha (macro, arrastar dados) é descartada aqui,
     * onde todo caminho passa.
     */
    if (this.system.basica) {
      for (const campo of ["basica", "acaoBase", "acoes", "especificidade", "filtro", "ataque",
        "onus", "ranque", "postura", "area", "tracos"]) delete sys[campo];
      changed.system = sys;
    }

    /*
     * Técnica de reação custa uma ou duas reações. Quem troca a base para
     * Bloquear ou Esquivar vem de um custo em ações (duas, no Atacar), e
     * herdar esse número daria a segunda reação e os pontos dela sem ninguém
     * ter pedido: a troca volta para uma, a não ser que venha junto um número.
     *
     * Trocar a ação base leva o custo para o da ação nova: uma reação nas de
     * reação, o custo próprio no Mover, no Saltar e no Agarrar. Herdar o
     * número da base anterior daria ou cobraria pontos sem ninguém pedir. A
     * técnica de reação custa no máximo duas.
     */
    if ("acaoBase" in sys || "acoes" in sys) {
      const base = sys.acaoBase ?? this.system.acaoBase;
      const cfg = PYRO.acoesBaseTecnica[base];
      const trocouBase = "acaoBase" in sys && sys.acaoBase !== this.system.acaoBase;
      if (cfg?.reacao) {
        const pedidas = "acoes" in sys ? sys.acoes : (trocouBase ? 1 : this.system.acoes);
        sys.acoes = Math.min(PYRO.REACOES_MAX_TECNICA, Math.max(1, Math.round(Number(pedidas) || 1)));
        changed.system = sys;
      } else if (trocouBase && !("acoes" in sys) && cfg?.acoes) {
        sys.acoes = cfg.acoes;
        changed.system = sys;
      }
    }

    /*
     * Técnica: a arma escolhida traz junto o custo em ações dela, que é a base
     * da conta de pontos. Guardar o número aqui, e não ler a arma toda vez,
     * mantém a técnica fechando a conta depois que a arma sai da ficha, e numa
     * técnica que vive fora de um personagem.
     *
     * Por isso o retrato só é refeito quando há uma arma para retratar: apagar
     * a arma, arrastar a técnica para o diretório ou abri-la num compêndio não
     * pode apagar pontos que já estavam contados. Quem zera é escolher "sem
     * arma" no seletor, que é uma decisão de quem edita.
     */
    if ("ataque" in sys) {
      const id = sys.ataque.id ?? this.system.ataque.id;
      const arma = id ? this.actor?.items?.get(id) : null;
      if (!id) sys.ataque = { ...sys.ataque, nome: "", acoes: 0 };
      else if (arma?.type === "arma") {
        sys.ataque = { ...sys.ataque, nome: arma.name, acoes: Math.max(1, arma.system.acoes ?? 2) };
      }
      changed.system = sys;
    }
  }

  /**
   * Caminho: ao trocar de raça herda os recursos e as marcações de magia e
   * feitiçaria do preset; o tamanho fica na faixa da raça; o nome é derivado.
   */
  #antesDeGravarCaminho(changed, sys) {
    if (sys.raca && sys.raca !== this.system.raca) {
      const preset = PYRO.racas[sys.raca];
      if (preset) {
        sys.recursos = [...(preset.recursos ?? [])];
        if (preset.custom) {
          // Raça aberta: o jogador decide nas checkboxes.
          sys.usaMagia ??= preset.magia;
          sys.usaFeiticaria ??= preset.feiticos;
        } else {
          // Raça fechada: o preset manda (as checkboxes ficam ocultas).
          sys.usaMagia = preset.magia;
          sys.usaFeiticaria = preset.feiticos;
        }
        changed.system = sys;
      }
    }

    /*
     * O tamanho fica dentro da faixa da raça. Trocar um Demi-Humano gigante
     * para Humano puxa o valor para Médio, em vez de deixar gravado um tamanho
     * que o dropdown nem oferece mais. Vale também para ficha antiga, que se
     * corrige na primeira edição.
     */
    const ehRacial = sys.ehRacial ?? this.system.ehRacial;
    if (ehRacial) {
      const raca = sys.raca ?? this.system.raca;
      const tamanho = sys.tamanho ?? this.system.tamanho;
      const ajustado = PYRO.tamanhoNaFaixa(raca, tamanho);
      if (ajustado !== tamanho) {
        sys.tamanho = ajustado;
        changed.system = sys;
      }
      /*
       * O número exato acompanha o tamanho: entrando em massivo ou colossal
       * ele nasce no mínimo do degrau e fica preso à faixa; saindo para um
       * tamanho fechado ele zera, senão sobraria um 24 escondido descrevendo
       * um colossal que a criatura não é mais.
       */
      const exato = PYRO.tamanhoExatoNaFaixa(ajustado, sys.tamanhoExato ?? this.system.tamanhoExato);
      if (exato !== (sys.tamanhoExato ?? this.system.tamanhoExato)) {
        sys.tamanhoExato = exato;
        changed.system = sys;
      }
    }

    // Recalcula sempre: assim o nome também se corrige quando o mestre muda
    // o padrão da raça nas configurações do mundo.
    if (changed.name === undefined) {
      const projecao = foundry.utils.mergeObject(this.system.toObject(), sys, { inplace: false });
      changed.name = nomeDoCaminho(projecao);
    }
  }

  /**
   * Dados de rolagem deste item. Sobre o que o ator já oferece, entram os
   * aumentos de atributo dos efeitos presos a este item — eles ficam de fora
   * da ficha justamente para valerem só aqui.
   */
  getRollData({ semForma = false } = {}) {
    const dados = this.actor?.getRollData() ?? {};
    // Transformação com Intenção: o que os pontos renderam ao entrar na forma
    // (@intencao e os escalamentos), para a manutenção e a fórmula lerem.
    if (!semForma) {
      for (const [chave, valor] of Object.entries(variaveisDaForma(this.actor, this))) {
        if (dados[chave] === undefined) dados[chave] = valor;
      }
    }
    /*
     * [NVL]: o nível deste item. Técnica, perícia e magia guardam o nível em
     * progresso (ele sobe pelo uso); a habilidade tem o dela em system.nivel,
     * editado à mão. Item sem nenhum dos dois (uma arma) vale 0.
     */
    dados.nvl = Number(this.system?.progresso?.nivel ?? this.system?.nivel) || 0;
    for (const [chave, delta] of Object.entries(ajustesDeAtributo(this.actor, this))) {
      if (typeof dados[chave] !== "number") continue;
      dados[chave] += delta;
      // A pool acompanha, senão "@dados.for" continuaria na linha antiga.
      if (dados.dados) dados.dados[chave] = formulaPool(dados[chave]);
    }
    return dados;
  }

  /** Técnica básica não sai da ficha: sem ela não há como atacar nem reagir. */
  async _preDelete(options, user) {
    const permitido = await super._preDelete(options, user);
    validarExclusaoInventario(this, options);
    if (permitido === false) return false;
    if (ehBasica(this) && this.actor) {
      ui.notifications.warn(game.i18n.format("PYRO.Tecnica.BasicaNaoExclui", { nome: this.name }));
      return false;
    }
  }

  /** Ponto de entrada único de "usar" um item — a ficha chama isso. */
  async usar() {
    // Despertar (regra opcional): comprada mas ainda não recebida.
    if (this.type === "habilidade" && this.system.adormecidaAtiva) {
      return ui.notifications.warn(game.i18n.format("PYRO.Despertar.AdormecidaAviso", { nome: this.name }));
    }
    switch (this.type) {
      // Arma não golpeia sozinha: o clique abre o Atacar já com ela escolhida.
      case "arma": return this.actor
        ? this.actor.usarTecnicaBasica("atacar", { ataqueId: this.id })
        : this.mostrarNoChat();
      case "consumivel": return this.#consumir();
      case "habilidade":
        if (this.system.ehPostura) return this.actor?.alternarPostura(this);
        if (this.system.ehTransformacao) return this.actor?.alternarTransformacao(this);
        // A habilidade escalável pergunta os pontos antes de cobrar qualquer coisa.
        if (this.system.usaEscala && this.actor) {
          const { abrirEscala } = await import("../apps/escala.mjs");
          return abrirEscala(this.actor, this);
        }
        return this.#usarHabilidade();
      case "tecnica": return executarTecnica(this.actor, this);
      case "pericia": return this.actor?.rolarPericia(this);
      // A magia começa pela runa: o Conjurador abre com ela já escolhida.
      case "runa": return this.system.tipoRuna === "forma"
        ? abrirConjurador(this.actor, { formaChave: this.system.forma || `item-${this.id}` })
        : abrirConjurador(this.actor, { runaId: this.id });
      default: return this.#postar();
    }
  }

  /* ---------------------------------------------------------------------- */

  async #consumir() {
    if (this.actor && !this.actor.podeAgir()) return;
    const sys = this.system;
    // Pílula de cultivo não é um uso de cena: entra na conta do cultivo.
    if (sys.pilula?.ativa && this.actor) {
      const { consumirPilulas } = await import("../cultivo.mjs");
      return consumirPilulas(this.actor, { item: this, quantidade: 1 });
    }
    if (sys.quantidade < 1) {
      return ui.notifications.warn(game.i18n.localize("PYRO.Avisos.SemQuantidade"));
    }
    const acoes = custoAjustado(sys.acoes, ajustesDeCusto(this.actor, this).acoes);
    const gasto = this.actor
      ? await this.actor.gastarAcoes(acoes)
      : { ok: true, texto: game.i18n.format("PYRO.Chat.CustoAcoes", { acoes }) };
    if (!gasto.ok) return;
    await this.update({ "system.quantidade": sys.quantidade - 1 });

    const speaker = ChatMessage.getSpeaker({ actor: this.actor });
    if (!sys.formula) return this.#postar();
    const dados = this.getRollData();
    const roll = await rolarFormula(sys.formula, dados);
    return ChatMessage.create({
      speaker,
      content: `<div class="pyro-chat">
        ${this.#topoHTML(gasto.texto)}
        ${await roll.render()}
        ${htmlEfeitosDeUso(this)}
      </div>`,
      rolls: [roll],
      // O rodapé do card decide: o valor pode virar cura ou estamina. A cura
      // vai para a Guarda, ou para a Vida no item que diz isso.
      flags: flagsDoSistema(sys.recupera === "vida" ? { danos: [], cura: 0, curaVida: roll.total }
        : ["estamina", "energia"].includes(sys.recupera)
          ? { danos: [], cura: 0, recupera: { recurso: sys.recupera, total: roll.total } }
          : { danos: [], cura: roll.total }),
      sound: CONFIG.sounds.dice
    });
  }

  /**
   * Cobra um uso desta habilidade — recursos e ações, já com os descontos dos
   * efeitos — e devolve a linha que o card mostra no cabeçalho.
   *
   * Fica público porque entrar numa transformação é um uso como outro
   * qualquer, e quem conduz a entrada é o ator (ver alternarTransformacao):
   * sem isto a forma teria uma segunda cópia da mesma cobrança, que ia
   * divergir da primeira no dia em que uma das duas mudasse.
   *
   * @returns {Promise<string|null>} a linha de custos (vazia quando nada foi
   *   cobrado), ou null quando faltou recurso e nada foi gasto.
   */
  async cobrarUso() {
    const sys = this.system;
    if (this.actor && !this.actor.podeAgir()) return null;

    /*
     * Custos já ajustados pelos efeitos: um "Conjuração Econômica: -2 mana"
     * desconta antes de cobrar, e não só no texto do card. Descontos
     * acumulam, mas o piso é 1 quando havia custo: nada fica de graça.
     */
    const ajustes = ajustesDeCusto(this.actor, this);
    const cobra = {
      estamina: custoAjustado(sys.custoEstamina, ajustes.estamina),
      mana: custoAjustado(sys.custoMana, ajustes.mana),
      energia: custoAjustado(sys.custoEnergia, ajustes.energia),
      vontade: custoAjustado(sys.custoVontade, ajustes.vontade)
    };
    // Recursos de raça (energia natural etc.): os efeitos de desconto usam a
    // mesma chave do recurso, então o ajuste entra igual ao dos fixos.
    for (const [chave, valor] of Object.entries(sys.custosCustom ?? {})) {
      if (PYRO.recursosCustom?.[chave] && Number(valor) > 0) {
        cobra[chave] = custoAjustado(Number(valor), ajustes[chave]);
      }
    }
    const custoAcoes = custoAjustado(sys.custoAcoes, ajustes.acoes);
    const tipo = sys.tipoCusto === "reacao" ? "reacao" : "acao";
    // O contador é conferido antes e cobrado depois dos recursos: faltando
    // mana, as ações ficam onde estavam.
    if (this.actor && !this.actor.podeGastarAcoes(custoAcoes, { tipo })) return null;

    const custos = [];
    if (this.actor && Object.values(cobra).some(v => v > 0)) {
      const pago = await this.actor.pagarCustos(cobra);
      if (!pago) return null; // faltou algum recurso
      if (pago.daEstamina) custos.push(game.i18n.format("PYRO.Chat.CustoEstamina", { valor: pago.daEstamina }));
      // Sem estamina suficiente, o resto sai dos PV (SRD Recursos).
      if (pago.dosPv) custos.push(game.i18n.format("PYRO.Chat.CustoPv", { valor: pago.dosPv }));
      if (pago.mana) custos.push(game.i18n.format("PYRO.Chat.CustoManaHab", { valor: pago.mana }));
      if (pago.energia) custos.push(game.i18n.format("PYRO.Chat.CustoEnergia", { valor: pago.energia }));
      // Faltou energia na barra: o resto saiu do que ele juntou para o cultivo.
      if (pago.daCondensacao) custos.push(game.i18n.format("PYRO.Chat.CustoCondensacao", { valor: pago.daCondensacao }));
      if (pago.vontade) custos.push(game.i18n.format("PYRO.Chat.CustoVontade", { valor: pago.vontade }));
      for (const chave of Object.keys(PYRO.recursosCustom ?? {})) {
        if (!pago[chave]) continue;
        custos.push(game.i18n.format("PYRO.Chat.CustoRecurso", {
          valor: pago[chave],
          recurso: game.i18n.localize(PYRO.recursosCustom[chave].label)
        }));
      }
    }

    const chaveCusto = tipo === "reacao" ? "PYRO.Chat.CustoReacoes" : "PYRO.Chat.CustoAcoes";
    const gasto = this.actor
      ? await this.actor.gastarAcoes(custoAcoes, { tipo, jaPagou: true })
      : { ok: true, texto: custoAcoes ? game.i18n.format(chaveCusto, { acoes: custoAcoes }) : "" };
    return [gasto.texto || null, ...custos].filter(Boolean).join(" · ");
  }

  async #usarHabilidade() {
    const cab = await this.cobrarUso();
    if (cab === null) return;
    return this.cardDeHabilidade(cab);
  }

  /**
   * Card de habilidade: o resultado da fórmula em uma linha de texto e a
   * descrição embaixo.
   *
   * Usar, mostrar no chat e entrar numa postura produzem o mesmo card de
   * propósito — o que muda entre eles é o que acontece antes (o custo cobrado,
   * a postura que passa a valer), não o que a mesa lê depois. Fica sem os
   * botões de aplicar dano ou cura: a habilidade diz "1 minuto antes de ser
   * percebido", e isso não é dano de ninguém.
   * @param {string} meta linha de contexto no cabeçalho do card.
   * @param {string[]} [sussurro] ids de quem recebe; vazio publica na mesa.
   */
  async cardDeHabilidade(meta, sussurro = [], { antes = [], depois = [], flags = null } = {}) {
    const sys = this.system;
    const partes = [this.#topoHTML(meta), ...antes];
    const rolls = [];

    if (sys.formula) {
      const dados = this.getRollData();
      const roll = await rolarFormula(sys.formula, dados);
      rolls.push(roll);
      // A fórmula não aparece: o que interessa é o número com o que ele é
      // ("1 minuto antes de ser percebido"). Ela fica na dica, para quem
      // quiser conferir de onde saiu.
      partes.push(`<p class="pyro-total-unidade" title="${esc(`${roll.formula} = ${roll.total}`)}">
        ${esc(comUnidade(roll.total, sys.unidadeFormula))}</p>`);
    }

    const descricao = await enriquecer(sys.descricao, this);
    partes.push(descricao || `<p class="pyro-nota">${game.i18n.localize("PYRO.SemDescricao")}</p>`);
    partes.push(...depois, htmlEfeitosDeUso(this));

    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      whisper: sussurro,
      content: `<div class="pyro-chat pyro-item-card">${partes.join("")}</div>`,
      rolls,
      // As variáveis da Intenção, para os efeitos de uso, e a classe do uso.
      ...(flags ? { flags: flagsDoSistema(flags) } : {}),
      sound: rolls.length ? CONFIG.sounds.dice : undefined
    });
  }

  /** Ajudar um aliado com esta perícia (SRD §5). */
  async ajudar() {
    if (this.type !== "pericia" || !this.actor) return;
    return this.actor.rolarPericia(this, { ajudar: true });
  }

  /** Despertar (regra opcional, SRD §3): a habilidade adormecida floresce. */
  async despertar() {
    if (this.type !== "habilidade" || !this.system.adormecida) return;
    await this.update({ "system.adormecida": false });
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="pyro-chat">${this.#topoHTML(game.i18n.localize("PYRO.Despertar.Nome"))}
        <p class="pyro-despertou">${game.i18n.format("PYRO.Despertar.Despertou", { nome: esc(this.name) })}</p>
      </div>`
    });
  }

  /** Card de consulta no chat: nome, resumo mecânico e descrição. */
  async mostrarNoChat() {
    // Habilidade tem card próprio, e mostrar é o mesmo que usar sem cobrar.
    if (this.type === "habilidade") {
      return this.cardDeHabilidade(game.i18n.localize("TYPES.Item.habilidade"));
    }
    const descricao = await enriquecer(this.system.descricao, this);

    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="pyro-chat pyro-item-card">
        <header class="pyro-item-topo">
          <img src="${this.img}" alt="" />
          <div>
            <h3>${esc(this.name)}</h3>
            <span class="pyro-item-tipo">${game.i18n.localize(`TYPES.Item.${this.type}`)}</span>
          </div>
        </header>
        ${descricao || `<p class="pyro-nota">${game.i18n.localize("PYRO.SemDescricao")}</p>`}
        ${htmlEfeitosDeUso(this)}
      </div>`
    });
  }

  async #postar() {
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="pyro-chat">
        ${this.#topoHTML(game.i18n.localize(`TYPES.Item.${this.type}`))}
        ${this.system.descricao || ""}
      </div>`
    });
  }
}
