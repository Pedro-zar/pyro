import { equipado, passoDaQuantidade, escudo } from '../inventario-regras.mjs';
import { regiaoDaPeca, defDaPeca } from '../armadura.mjs';
import { botaoConfigItem } from '../inventario-ui.mjs';
/*
 * Ficha de item: contexto de cada tipo (runa, caminho, habilidade…) e
 * a reconstrução dos arrays do formulário antes do update.
 */
import { PYRO } from "../config.mjs";
import { ConstrutorEfeitoApp } from "./../apps/construtor-efeito.mjs";
import { scalingsPadrao, chaveVariavel, SEM_DANO } from "../magia.mjs";
import { abrirAjuste, ajustesDaRuna } from "../apps/ajuste.mjs";
import {
  TIPOS_DE_FORMA, formaNova, resolverArea, svgDaArea, opcoesDeTipo,
  sugestaoDosTracos, textoDaForma, duracaoDaArea, textoDaDuracao, alvosDaArea, alvosSugeridos
} from "../area.mjs";
import { pintarTema } from "../tema.mjs";
import { caminho, flagsDe } from "../sistema.mjs";
import { enriquecer, loc } from "../ui.mjs";
import { calcularFormula } from "../dados.mjs";
import { opcoesDeUnidade } from "../duracao.mjs";
import { descreverRequisito } from "../progressao.mjs";
import {
  custoDaLinha, textosDoCustoDaEscala, limiteDaEscala, calcularEscala, variaveisDaEscala
} from "../escala.mjs";
import { nomeDoRecurso } from "../transformacao.mjs";
import { rotuloCurtoDoCaminho, configDoRecurso, nivelDoRecurso, afinidadesPermitidas } from "../data/item-data.mjs";
import {
  tracosCompativeis, valorDoTraco, textoDoValor, ataquesDoAtor, posturasDoAtor, opcoesDoFiltro,
  exigePostura, temEspecificidade,
  acoesBaseDaArma, tracosDaTecnica, calcularEsforco, acoesVariam
} from "../tecnica.mjs";
import { adicionarNaLista, removerDaLista, acoesDeEfeito } from "./acoes.mjs";
import {
  talentoEfetivo, energiaDaCondensacao, pilaresDoCultivo, categoriasDePilula, categoriaDaPilula,
  reinoDoCultivo, fundacaoDoCultivo, subestagioDoDao
} from "../cultivo-regras.mjs";

/**
 * Opções de tipo de dano de um elemento. A primeira herda o tipo do próprio
 * elemento; "Não causa dano" desliga a rolagem, para runas e magias que só
 * produzem efeito (uma barreira, um teleporte, um alcance).
 */
function opcoesTipoDano() {
  return {
    [SEM_DANO]: game.i18n.localize("PYRO.Dano.nenhum"),
    ...Object.fromEntries(Object.entries(PYRO.tiposDano)
      .map(([k, v]) => [k, game.i18n.localize(v.label)])),
    cura: game.i18n.localize("PYRO.Dano.cura"),
    curaVida: game.i18n.localize("PYRO.Dano.curaVida")
  };
}

/**
 * O tipo de dano que a lista deve mostrar como escolhido.
 *
 * A opção "padrão do elemento" saiu: em vez de uma entrada extra que só diz
 * "o que o elemento mandar", a lista já vem no tipo concreto. É o que faz
 * duas runas de calor somarem o dano no card — comparar tipos herdados de
 * origens diferentes nunca ia bater.
 */
function tipoDanoEscolhido(sys) {
  if (sys.tipoDano) return sys.tipoDano;
  const cfg = sys.tipoRuna === "elemento" ? PYRO.elementos[sys.subtipo] : null;
  return cfg?.tipoDano || "impacto";
}

/**
 * A runa produz dano? É o que decide se a escolha do tipo aparece na ficha.
 *
 * Só a Intenção chamada "Dano" conta. Rolar dados não basta: o muro rola PV e
 * o raio rola corrente, e nenhum dos dois pede tipo de dano — perguntar ali
 * seria oferecer uma escolha que não muda nada.
 */
export function produzDano(sys, scalings = sys?.scalings) {
  return (scalings ?? []).some(sc => chaveVariavel(sc?.nome) === "dano");
}

/** A linha de dano de uma arma nova (e a que volta quando a última sai). */
const danoNovo = () => ({ formula: "1d6", tipo: "impacto" });

/** Checkboxes chegam como { chave: true/false }: ficam as chaves marcadas. */
const marcadas = caixas => Object.entries(caixas).filter(([, v]) => v).map(([k]) => k);

/**
 * Linhas que o formulário manda indexadas ({ 0: …, 1: … }), em lista, na
 * ordem do índice e cada uma por cima da guardada na mesma posição: um campo
 * que a ficha não desenhou não some ao salvar.
 * @param {Function} [nova] a base de uma linha que ainda não foi guardada.
 */
const linhasPorCima = (enviadas, guardadas, nova = () => ({})) => Object.entries(enviadas)
  .sort(([a], [b]) => Number(a) - Number(b))
  .map(([i, linha]) => ({ ...(guardadas?.[Number(i)] ?? nova()), ...linha }));

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

export class PyroItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["pyro", "item"],
    position: { width: 620, height: 620 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      // Toda arma tem pelo menos um dano: tirar o último repõe um novo.
      adicionarDano: adicionarNaLista("danos", danoNovo),
      removerDano: removerDaLista("danos", { repor: danoNovo }),
      /*
       * Resistência sem linha nenhuma é runa que só anuncia a DT, e isso é um
       * estado legítimo: tirar a última linha não repõe uma vazia, ao
       * contrário do dano, que toda arma precisa ter.
       */
      adicionarResistencia: adicionarNaLista("resistencias", () => ({ pericia: "", atributo: "sab" })),
      removerResistencia: removerDaLista("resistencias"),
      adicionarScaling: adicionarNaLista("scalings", () => ({ nome: "", base: 0, porIntencao: 0, faces: 0 })),
      restaurarScalings: PyroItemSheet.#restaurarScalings,
      removerScaling: removerDaLista("scalings"),
      novoAjuste: PyroItemSheet.#novoAjuste,
      editarAjuste: PyroItemSheet.#editarAjuste,
      adicionarAfinidade: adicionarNaLista("afinidades", () => ({ tipo: "fogo", outro: "" })),
      removerAfinidade: removerDaLista("afinidades"),
      adicionarResistenciaDoFeitico: adicionarNaLista("feitico.resistencias", () => ({ pericia: "", atributo: "sab" })),
      removerResistenciaDoFeitico: removerDaLista("feitico.resistencias"),
      // Pilar novo nasce sem falhas (1 rachadura); o mestre acerta depois.
      adicionarPilar: adicionarNaLista("cultivo.pilares", () => ({ rachaduras: 1 })),
      removerPilar: removerDaLista("cultivo.pilares"),
      adicionarPilula: adicionarNaLista("cultivo.pilulas", () => ({ nome: "", consumidas: 0 })),
      removerPilula: removerDaLista("cultivo.pilulas"),
      formarNucleo: PyroItemSheet.#formarNucleo,
      desfazerNucleo: PyroItemSheet.#desfazerNucleo,
      adicionarAlma: adicionarNaLista("cultivo.alma.almas", () => ({ tipo: "" })),
      removerAlma: removerDaLista("cultivo.alma.almas"),
      adicionarSeparacao: adicionarNaLista("cultivo.separacoes", function (lista) {
        return lista.length < PYRO.cultivo.separacao.quantidade ? { categoria: "" } : null;
      }),
      removerSeparacao: removerDaLista("cultivo.separacoes"),
      // Um traço que a ação base aceita e a técnica ainda não tem; sem
      // nenhum livre, nada muda.
      adicionarTraco: adicionarNaLista("tracos", function (lista) {
        const usados = new Set(lista.map(t => t.chave));
        const livre = tracosCompativeis(this.item.system.acaoBase).find(c => !usados.has(c.chave));
        return livre ? { chave: livre.chave, grau: 1 } : null;
      }),
      removerTraco: removerDaLista("tracos"),
      // Um recurso que ainda não está na lista, para a linha nova não repetir.
      adicionarCustoEscala: adicionarNaLista("escala.custos", lista => {
        const usados = new Set(lista.map(l => l.recurso));
        return { recurso: PYRO.recursosDeGasto().find(c => !usados.has(c)) ?? "mana", base: 1 };
      }),
      removerCustoEscala: removerDaLista("escala.custos"),
      adicionarManutencaoEscala: adicionarNaLista("escala.manutencao", lista => {
        const usados = new Set(lista.map(l => l.recurso));
        return { recurso: PYRO.recursosDeGasto().find(c => !usados.has(c)) ?? "mana", base: 1 };
      }),
      removerManutencaoEscala: removerDaLista("escala.manutencao"),
      adicionarEscalamento: adicionarNaLista("escala.escalamentos",
        () => ({ nome: "", base: 1, porPonto: 1, faces: 0, tipoDano: "" })),
      removerEscalamento: removerDaLista("escala.escalamentos"),
      adicionarFormaArea: adicionarNaLista("area.formas", () => formaNova()),
      removerFormaArea: removerDaLista("area.formas"),
      sugerirArea: PyroItemSheet.#sugerirArea,
      inserirVariavelArea: PyroItemSheet.#inserirVariavelArea,
      criarEfeito: PyroItemSheet.#criarEfeito,
      // Os efeitos do item transferem para o ator dono; a linha diz o id.
      ...acoesDeEfeito((ficha, alvo) =>
        ficha.item.effects.get(alvo.closest("[data-effect-id]")?.dataset.effectId))
    }
  };

  /*
   * Três abas: Descrição abre por padrão porque na maior parte do tempo se
   * quer ler o item, não editá-lo. Funcionamento reúne os campos agrupados
   * por bloco, e Efeitos é a lista de Active Effects.
   */
  static PARTS = {
    cabecalho: { template: caminho("templates/item/cabecalho.hbs") },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    descricao: { template: caminho("templates/item/tab-descricao.hbs") },
    funcionamento: { template: caminho("templates/item/tab-funcionamento.hbs") },
    efeitos: { template: caminho("templates/item/tab-efeitos.hbs") },
    recursos: { template: caminho("templates/item/tab-recursos.hbs") },
    escala: { template: caminho("templates/item/tab-escala.hbs") },
    area: { template: caminho("templates/item/tab-area.hbs") }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "descricao", icon: "fa-solid fa-align-left" },
        { id: "funcionamento", icon: "fa-solid fa-sliders" },
        { id: "efeitos", icon: "fa-solid fa-bolt" },
        // Só nasce em Caminho ou habilidade que concede recurso; ver #recursosDoItem.
        { id: "recursos", icon: "fa-solid fa-droplet" },
        // Só nasce em habilidade com a escala ligada; ver _prepareTabs.
        { id: "escala", icon: "fa-solid fa-chart-line" },
        // Só nasce na técnica com a área ligada.
        { id: "area", icon: "fa-solid fa-draw-polygon" }
      ],
      initial: "descricao",
      labelPrefix: "PYRO.ItemTabs"
    }
  };

  /**
   * Recursos que este Caminho ou esta habilidade concede, com a fórmula e a
   * habilidade de nível de cada um. Vazio em qualquer outro item — é o que
   * decide se a aba existe.
   */
  #recursosDoItem() {
    const item = this.item;
    if (!["caminho", "habilidade"].includes(item.type)) return [];
    const actor = item.actor;
    const ehHabilidade = item.type === "habilidade";
    // No Caminho, as habilidades dele. Na habilidade, qualquer uma da ficha:
    // ela não tem Caminho próprio que diga quais servem.
    const daFicha = actor?.items.filter(i => i.type === "habilidade"
      && (ehHabilidade || i.system.caminho === item.id)) ?? [];

    /*
     * Mana e energia entram junto dos recursos de raça: o Caminho que usa
     * magia configura a fórmula do máximo de mana (e o de feitiçaria, a de
     * energia) do mesmo jeito que o do elfo configura a Energia Natural. Na
     * habilidade, são os recursos marcados em "Concede recurso".
     */
    const chaves = ehHabilidade
      ? (item.system.recursos ?? []).filter(chave =>
        ["mana", "energia"].includes(chave) || PYRO.recursosCustom?.[chave])
      : [
        ...(item.system.usaMagia ? ["mana"] : []),
        ...(item.system.usaFeiticaria ? ["energia"] : []),
        ...(item.system.recursos ?? []).filter(chave => PYRO.recursosCustom?.[chave])
      ];
    /*
     * Um Caminho da ficha que concede a mesma barra manda nela (ver
     * actor-data), e a aba da habilidade avisa: a fórmula escrita aqui não
     * vale enquanto ele existir.
     */
    const caminhoManda = chave => ehHabilidade && !!actor?.items.some(c => c.type === "caminho" && (
      chave === "mana" ? c.system.usaMagia
        : chave === "energia" ? c.system.usaFeiticaria
          : (c.system.recursos ?? []).includes(chave)));
    return chaves
      .map(chave => {
        const cfg = PYRO.recursosCustom?.[chave];
        const conf = configDoRecurso(item, chave);
        const dados = actor ? { ...actor.getRollData(), nvl: nivelDoRecurso(actor, item, chave) } : null;
        // A habilidade gravada entra na lista mesmo que ela tenha trocado de
        // Caminho: sumir da lista faria o select gravar "nenhuma" sozinho.
        const escolhida = actor?.items.get(conf.habilidadeId);
        const lista = escolhida && !daFicha.includes(escolhida) ? [...daFicha, escolhida] : daFicha;
        return {
          chave,
          nome: game.i18n.localize(cfg?.label ?? `PYRO.Recursos.${chave}`),
          formula: conf.propria ? conf.formula : "",
          padrao: cfg?.formula ?? PYRO.recursosBase?.[chave]?.formula ?? "",
          habilidadeId: conf.habilidadeId,
          // Sem escolha, o Caminho usa a habilidade base dele, e a habilidade
          // usa o próprio nível (ver nivelDoRecurso).
          semHabilidade: game.i18n.localize(ehHabilidade
            ? "PYRO.Recurso.EstaHabilidade" : "PYRO.Recurso.SemHabilidade"),
          caminhoManda: caminhoManda(chave),
          // Fora de uma ficha não há habilidade nenhuma para apontar, e o
          // select nem aparece (ver o template).
          temHabilidades: !!actor,
          habilidades: Object.fromEntries(lista.map(h => [h.id, h.name])),
          // O número que a fórmula dá nesta ficha: confere na hora de escrever.
          // Item fora de ficha não tem em quem calcular, e a linha não sai.
          temValor: !!dados,
          valor: dados
            ? Math.floor(calcularFormula(conf.formula, dados))
              + (actor.system.recursos?.[chave]?.bonus ?? 0)
            : 0
        };
      });
  }

  /**
   * A aba de recursos só existe no Caminho ou na habilidade que concede algum.
   *
   * A parte continua sendo renderizada mesmo sem recurso nenhum: tirá-la da
   * lista de partes não a apaga do DOM, e a seção velha continuaria mandando
   * os campos dela no próximo salvamento. Sem recurso, o template não desenha
   * campo algum.
   */
  _prepareTabs(group) {
    const tabs = super._prepareTabs(group);
    if (group !== "primary") return tabs;

    // A aba da escala só existe na habilidade que a ligou; mesmo motivo da
    // de recursos para a parte continuar sendo desenhada, só que vazia.
    if (!this.#temEscala()) {
      delete tabs.escala;
      if (this.tabGroups.primary === "escala" && tabs.funcionamento) {
        this.tabGroups.primary = "funcionamento";
        tabs.funcionamento.active = true;
        tabs.funcionamento.cssClass = "active";
      }
    }

    if (!this.#temArea()) {
      delete tabs.area;
      if (this.tabGroups.primary === "area" && tabs.funcionamento) {
        this.tabGroups.primary = "funcionamento";
        tabs.funcionamento.active = true;
        tabs.funcionamento.cssClass = "active";
      }
    }

    const recursos = this.#recursosDoItem();
    if (!recursos.length) {
      delete tabs.recursos;
      // Aba ativa que deixou de existir (o recurso saiu da raça) deixaria a
      // ficha em branco: a Descrição é o lugar de sempre.
      if (this.tabGroups.primary === "recursos" && tabs.descricao) {
        this.tabGroups.primary = "descricao";
        tabs.descricao.active = true;
        tabs.descricao.cssClass = "active";
      }
      return tabs;
    }
    /*
     * Com um recurso só, a aba leva o nome dele ("Energia Natural"): é assim
     * que a mesa chama a coisa, e "Recursos" seria um rótulo a mais para ler.
     */
    if (recursos.length === 1) tabs.recursos.label = recursos[0].nome;
    return tabs;
  }

  async _preparePartContext(partId, context) {
    if (partId in (context.tabs ?? {})) context.tab = context.tabs[partId];
    return context;
  }

  /* ---------------------------------------------------------------------- */

  /** A ficha do item veste o tema do ator dono; item solto fica na brasa. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    botaoConfigItem(this);
    pintarTema(this.element, this.item.actor ?? null);

    /*
     * A Intenção (ou o Esforço) da prévia da área é da janela, e não do
     * item: mudar o número só redesenha. O campo não tem nome, para não ir
     * junto no salvamento.
     */
    const previa = this.element.querySelector("[data-previa-area]");
    previa?.addEventListener("change", () => {
      this.#previaArea = Math.max(1, Math.round(Number(previa.value) || 1));
      this.render();
    });
    // O último campo de medida tocado, para o botão de variável saber onde
    // escrever.
    for (const campo of this.element.querySelectorAll("[data-medida]")) {
      campo.addEventListener("focus", () => { this.#ultimaMedida = campo.name; });
    }
  }

  /** Esforço com que a aba Área da técnica desenha. */
  #previaArea = 1;

  /** Nome do último campo de medida da aba Área em que o cursor esteve. */
  #ultimaMedida = null;

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.item;
    const actor = item.actor;
    const sys = item.system;

    /*
     * Elemento tem subtipo, que é a linha da tabela de dano; gesto não tem, e
     * o que o sistema reconhece nele é o nome (um gesto chamado Toque empresta
     * Intenção, venha ele do compêndio ou da mão do jogador).
     */
    const ehElemento = item.type === "runa" && sys.tipoRuna === "elemento";
    let subtipos = null;
    if (ehElemento) {
      subtipos = Object.fromEntries(Object.entries(PYRO.elementos).map(([k, v]) => [k, v.label]));
      // O mago só escreve runas dos elementos com que tem afinidade.
      const permitidos = new Set(actor?.system.afinidadesElementos ?? []);
      if (permitidos.size) {
        permitidos.add(sys.subtipo); // mantém o valor atual visível
        subtipos = Object.fromEntries(
          Object.entries(subtipos).filter(([chave]) => permitidos.has(chave))
        );
      }
    }

    /* --- Caminho: dropdown com os caminhos do ator (valor = id) ----------- */
    let caminhoOpts = null;
    if (item.type === "habilidade" && actor) {
      caminhoOpts = { geral: game.i18n.localize("PYRO.CaminhoGeral") };
      for (const c of actor.items.filter(i => i.type === "caminho")) {
        caminhoOpts[c.id] = c.name;
      }
    }

    // Habilidade de caminho com recurso próprio pode morar na aba dele.
    let rotuloAbaCaminho = null;
    if (item.type === "habilidade" && actor) {
      const dono = actor.items.get(sys.caminho);
      const temRecurso = (dono?.system.recursos ?? []).some(r => PYRO.recursosCustom?.[r]);
      if (temRecurso) rotuloAbaCaminho = rotuloCurtoDoCaminho(dono);
      // O recurso que veio de uma habilidade não tem Caminho dono: a aba é a
      // do personagem, e qualquer habilidade dele pode morar lá.
      else if (actor.system.temAbaCaminho) rotuloAbaCaminho = actor.system.abaCaminhoLabel;
    }

    /* --- Caminho racial: só o primeiro define o tamanho ------------------- */
    const ehRacial = item.type === "caminho" && sys.ehRacial;
    // null em caminho de profissão/classe: lá o tamanho não vem de raça.
    const faixaTamanho = ehRacial ? PYRO.faixaTamanho(sys.raca) : null;
    const ehPrimeiroRacial = ehRacial
      && (!actor || actor.system.primeiroRacialId === item.id || actor.system.primeiroRacialId === null);

    Object.assign(context, {
      item,
      system: sys,
      systemFields: sys.schema.fields,
      config: PYRO,
      subtipos,
      caminhoOpts,
      tiposDano: Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, v]) => [k, v.label])),
      racaOpts: Object.fromEntries(Object.entries(PYRO.racas).map(([k, v]) => [k, game.i18n.localize(v.label)])),
      // Checkboxes de magia/feitiçaria só em caminhos de profissão/classe e
      // em raças abertas — nas raças fechadas o preset já define.
      mostrarChecksMagia: item.type === "caminho"
        && (!sys.ehRacial || (PYRO.racas[sys.raca]?.custom ?? true)),
      /*
       * Em caminho racial o dropdown mostra só a faixa da raça, então não dá
       * para gravar um humano gigante sem querer. Um valor já salvo fora da
       * faixa (o mestre estreitou depois) continua na lista, senão o select
       * mostraria uma coisa e a ficha teria outra.
       */
      // Classe de arma: a lista do mestre, com a vazia primeiro. Uma classe
      // que saiu da lista e ainda está gravada continua aparecendo.
      classeArmaOpts: {
        "": game.i18n.localize("PYRO.Item.SemClasse"),
        ...(sys.classe && !PYRO.classesArma[sys.classe] ? { [sys.classe]: sys.classe } : {}),
        ...PYRO.classesArma
      },
      tamanhoOpts: Object.fromEntries(
        Object.entries(PYRO.tamanhos)
          .filter(([k]) => !faixaTamanho || k === sys.tamanho || faixaTamanho.includes(k))
          .map(([k, v]) => [k, v.label])
      ),
      ehRacial,
      ehPrimeiroRacial,
      ehElemento,
      /*
       * Massivo e colossal são faixas, não um tamanho só, então pedem o número
       * de espaços — e é ele que vira o alcance da criatura.
       */
      pedeTamanhoExato: PYRO.pedeTamanhoExato(sys.tamanho),
      tamanhoExatoMin: PYRO.tamanhos[sys.tamanho]?.exato?.[0] ?? 0,
      tamanhoExatoMax: PYRO.tamanhos[sys.tamanho]?.exato?.[1] ?? null,
      /*
       * O lembrete só aparece quando há o que lembrar. Arma média e arma
       * pequena multiplicam por 1, e um aviso de "multiplique por 1" é ruído
       * permanente em quase toda arma do jogo.
       */
      dadosArmaDica: (() => {
        if (item.type !== "arma") return null;
        const cfg = PYRO.tamanhos[sys.tamanho];
        const mult = PYRO.dadosArmaTamanho(sys.tamanho, sys.tamanhoExato);
        if (!cfg || mult === 1) return null;
        return game.i18n.format("PYRO.Item.DadosArmaDica", {
          tamanho: game.i18n.localize(cfg.label), mult
        });
      })(),
      // O modo Subjulgar é coisa do elemento Morte (ou de runa já marcada).
      // Elemento e forma do sistema têm tabela para repor; a forma nova não.
      podeRestaurarScalings: ehElemento || (item.type === "runa" && !!PYRO.formasMagia[sys.forma]),
      mostrarSubjulgar: ehElemento
        && !!(PYRO.elementos[sys.subtipo]?.subjulgar || sys.subjulgar),
      // A lista de tipos aparece no elemento que rola dano.
      mostrarTipoDano: ehElemento && produzDano(sys),
      tipoDanoSelecionado: item.type === "runa" ? tipoDanoEscolhido(sys) : "",
      tipoDanoOpts: opcoesTipoDano(),
      // O gesto de forma personaliza uma forma do sistema, ou cria uma nova.
      formaOpts: {
        "": game.i18n.localize("PYRO.Item.FormaNova"),
        ...Object.fromEntries(Object.entries(PYRO.formasMagia)
          .map(([k, v]) => [k, `${game.i18n.localize(v.label)} (${v.circulo})`]))
      },
      // Os ajustes por forma e as combinações moram na ficha de um ator.
      podeAjustar: ehElemento && !!actor,
      ajustesDaRuna: ehElemento && actor ? ajustesDaRuna(actor, item) : [],
      rotuloPalavra: ehElemento || item.type !== "runa" ? "PYRO.Item.Palavra" : "PYRO.Item.Gesto",
      ...this.#afinidadesDoCaminho(),
      cultivoDoCaminho: this.#cultivoDoCaminho(),
      niveisDaPilula: this.item.type === "consumivel" ? PyroItemSheet.#niveisDaPilula() : null,
      passoDaQuantidade: passoDaQuantidade(this.item),
      armaduraDoItem: this.#armaduraDoItem(),
      recuperaOpts: Object.fromEntries(Object.entries(PYRO.RECUPERA_DO_CONSUMIVEL)
        .map(([chave, recurso]) => [chave, loc(`PYRO.Recursos.${recurso}`)])),
      categoriasDaPilula: this.#categoriasDaPilula(),
      // A segunda afinidade só chega no nível 5 da habilidade base (SRD 3.3).
      podeAdicionarAfinidade: (sys.afinidades?.length ?? 0) < afinidadesPermitidas(item.actor, item),
      rotuloAbaCaminho,
      // Em raças fechadas o preset define os recursos: nada de checkbox.
      mostrarChecksRecursos: item.type === "caminho"
        && (!sys.ehRacial || (PYRO.racas[sys.raca]?.custom ?? true)),
      recursosOpts: Object.entries(PYRO.recursosCustom ?? {}).map(([chave, cfg]) => ({
        chave,
        label: game.i18n.localize(cfg.label),
        marcado: (sys.recursos ?? []).includes(chave)
      })),
      /*
       * As barras que uma habilidade pode dar: mana, energia e as de raça.
       * PV, estamina e vontade todo personagem já tem.
       */
      recursosHabilidadeOpts: item.type !== "habilidade" ? [] : [
        ["mana", "PYRO.Recursos.mana"], ["energia", "PYRO.Recursos.energia"],
        ...Object.entries(PYRO.recursosCustom ?? {}).map(([chave, cfg]) => [chave, cfg.label])
      ].map(([chave, label]) => ({
        chave,
        label: game.i18n.localize(label),
        marcado: (sys.recursos ?? []).includes(chave)
      })),
      tipoCustoOpts: PYRO.tiposCusto,
      // Unidades do prazo da transformação; as mesmas do construtor de efeito,
      // porque é o mesmo relógio que conta as duas coisas.
      unidadesDuracao: opcoesDeUnidade(),
      // Passiva, postura e perícia não gastam ação nem recurso ao serem
      // usadas: sem bloco de Custos.
      temCustos: item.type === "habilidade" && PYRO.cobraCustoDeUso(sys),
      camposDeCusto: this.#camposDeCusto(),
      // Ranque com a descrição de escopo do SRD como dica de cada opção.
      ranqueOpts: Object.fromEntries(Object.entries(PYRO.ranques)
        .map(([t, label]) => [t, `${t} — ${game.i18n.localize(label)}`])),
      // Despertar é regra opcional: sem ela ligada, o campo nem aparece.
      mostrarAdormecida: item.type === "habilidade" && PYRO.regraAtiva("despertar"),
      // Caminhos e runas têm nome derivado: só leitura no formulário.
      nomeAutomatico: item.type === "caminho" || item.type === "runa",
      // Mochila e item arcano ganham um campo próprio; os demais sabores de
      // equipamento não têm o que mostrar além do que já é comum a todos.
      ehMochila: item.type === "equipamento" && sys.categoria === "mochila",
      ehArcano: item.type === "equipamento" && sys.categoria === "arcano",
      // Artefato não se veste: sem parte do corpo, defesa, bloqueio ou esquiva.
      ehArtefato: item.type === "equipamento" && sys.categoria === "artefato",
      /*
       * Pilha (peso uma vez só) é de equipamento e de consumível. A munição
       * fica de fora porque nela a regra já vale sozinha, com peso fixo 1 —
       * a caixa ali não mudaria nada.
       */
      mostrarPilha: item.type === "equipamento"
        || (item.type === "consumivel" && !sys.municao),
      // Munição só pode ser presa nas costas ou na cintura.
      parteMunicaoOpts: Object.fromEntries(
        PYRO.partesMunicao.map(k => [k, PYRO.partesCorpo[k]])
      ),
      /*
       * Fora de uma transformação a seção "ao acabar" não existe, e um efeito
       * marcado assim ficaria invisível — sem como editar nem apagar. Ele cai
       * na lista de passivos, que é onde dá para mexer nele.
       */
      efeitos: item.effects.filter(e => !flagsDe(e)?.deUso
        && !(flagsDe(e)?.aoAcabar && sys.ehTransformacao)),
      efeitosDeUso: item.effects.filter(e => flagsDe(e)?.deUso && !flagsDe(e)?.aoAcabar),
      // Fim da forma: os efeitos que esperam a transformação cair e o que ela
      // cobra em recurso na volta.
      ehTransformacao: sys.ehTransformacao === true,
      efeitosAoAcabar: sys.ehTransformacao
        ? item.effects.filter(e => flagsDe(e)?.aoAcabar) : [],
      camposDoFim: this.#camposDoFim(),
      camposDaManutencao: this.#camposDaManutencao(),
      // Token em vídeo não cabe num <img>: a prévia mostra só o retrato.
      previaToken: /\.(webm|mp4|m4v|ogv)$/i.test(sys.aparencia?.token ?? "")
        ? "" : (sys.aparencia?.token ?? ""),
      unidadesManutencao: Object.fromEntries(Object.entries(PYRO.unidadesDeManutencao)
        .map(([chave, cfg]) => [chave, cfg.label])),
      modosDeGasto: PYRO.modosDeGasto,
      subtitulo: this.#subtitulo(),
      // Perícia: uma caixa por atributo que ela aceita.
      atributosPericia: item.type === "pericia"
        ? Object.entries(PYRO.atributos).map(([chave, label]) => ({
            chave, label: game.i18n.localize(label), marcado: sys.atributos.includes(chave)
          }))
        : null,
      // Atributo com que se resiste à magia desta runa (ver RunaData.resistencias).
      atributosResistencia: ehElemento ? PYRO.atributos : null,
      recursosDoItem: this.#recursosDoItem(),
      escalaAtiva: this.#temEscala(),
      // Só a habilidade ativável é usada, e é nela que a escala faz sentido.
      // No feitiço a Intenção vem sempre ligada: a caixa não tem o que decidir.
      // O feitiço ativável já sai com Intenção; a transformação liga na caixa.
      podeEscalar: item.type === "habilidade"
        && ((sys.categoria === "ativavel" && !sys.ehFeitico) || sys.categoria === "transformacao"),
      ...this.#feiticoDaHabilidade(),
      escala: this.#contextoDaEscala(),
      area: this.#contextoDaArea(),
      sentidoTipoOpts: Object.fromEntries(
        Object.entries(PYRO.sentidos).map(([k, cfg]) => [k, cfg.label])),
      // O bloco do sentido é da habilidade única "Sentido Espiritual" do
      // cenário; nas outras habilidades ele só confundia a ficha.
      mostrarSentido: item.type === "habilidade"
        && PYRO.normalizarTexto(item.name) === "sentido espiritual",
      // O alcance que a fórmula dá nesta ficha, para conferir na hora de
      // escrever. Item solto não tem em quem calcular, e a linha não sai.
      temSentidoAlcance: item.type === "habilidade" && !!sys.sentido?.tipo && !!actor,
      sentidoAlcance: item.type === "habilidade" && sys.sentido?.tipo && actor
        ? calcularFormula(sys.sentido.alcance,
            { ...actor.getRollData(), nvl: Number(sys.nivel) || 0 })
        : 0,
      ...this.#contextoTecnica(),
      requisito: descreverRequisito(item),
      valoresRapidos: this.#valoresRapidos(),
      temPropriedadesFisicas: ["arma", "equipamento", "consumivel"].includes(item.type),
      // O bloco final junta peso/custo/quantidade com as marcas de cada tipo.
      // Técnica e runa não têm nem uma coisa nem outra, e o bloco vazio só
      // ocuparia espaço no fim da aba.
      mostrarPropriedades: !["tecnica", "runa"].includes(item.type),
      /*
       * Dano mental consome recurso, não Vida (SRD §6). O campo só aparece na
       * arma que de fato tem uma parcela mental — nas outras seria uma escolha
       * sem efeito nenhum.
       */
      mostrarRecursoMental: item.type === "arma"
        && (sys.danos ?? []).some(d => PYRO.tiposDano[d.tipo]?.categoria === "mental"),
      recursosMentaisOpts: Object.fromEntries(Object.entries(PYRO.recursosDrenaveis())
        .map(([k, label]) => [k, game.i18n.localize(label)])),
      // Prévia do que a runa produz nas primeiras Intenções, sem reforço (a
      // mesma conta da conjuração).
      previaIntencoes: [1, 2, 3, 4, 5],
      previaScalings: item.type === "runa"
        // Marcada como "não causa dano", a runa não rola: some da prévia.
        ? (sys.scalings ?? []).filter(sc => !(sc.faces > 0 && sys.tipoDano === SEM_DANO)).map(sc => {
            return {
              nome: sc.nome || game.i18n.localize("PYRO.Scaling.Efeito"),
              valores: [1, 2, 3, 4, 5].map(n => {
                // No dano a Intenção multiplica o total rolado (ver dadosDeDano).
                if (sc.faces > 0) {
                  const dados = Math.max(1, Math.round(sc.base));
                  const fator = 1 + (Number(sc.porIntencao) || 0) * (n - 1);
                  const x = fator === 1 ? "" :
                    ` x${fator.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`;
                  return `${dados}d${sc.faces}${x}`;
                }
                return Math.floor(sc.base + sc.porIntencao * (n - 1));
              })
            };
          })
        : [],
      tipoLabel: game.i18n.localize(`TYPES.Item.${item.type}`),
      pedeDetalhe: item.type === "caminho" && (PYRO.racas[sys.raca]?.detalhe ?? false),
      ["is" + item.type.charAt(0).toUpperCase() + item.type.slice(1)]: true,
      descricaoHTML: await enriquecer(sys.descricao, item)
    });
    return context;
  }

  /* ---------------------------------------------------------------------- */
  /*  Técnica                                                               */
  /* ---------------------------------------------------------------------- */

  /**
   * Campos da técnica: pontos de criação, traços comprados, filtro da
   * especificidade e uma linha de variação por postura que o dono conhece.
   * Devolve um objeto vazio nos outros tipos, para o Object.assign do contexto
   * não carregar chaves que ninguém vai ler.
   */
  #contextoTecnica() {
    const item = this.item;
    if (item.type !== "tecnica") return {};
    const sys = item.system;
    const actor = item.actor;

    const espec = PYRO.especificidades[sys.especificidade];
    const compativeis = tracosCompativeis(sys.acaoBase);
    // Um traço entra uma vez só: repetir a linha não soma nada, quem sobe é o grau.
    const jaUsados = new Set((sys.tracos ?? []).map(t => t.chave));

    // Sem ataque não há o que restringir: o bloco inteiro sai da ficha.
    const comEspecificidade = temEspecificidade(sys);
    const opcoesFiltro = comEspecificidade ? opcoesDoFiltro(sys.especificidade) : null;

    // O custo em ações vem junto: é ele que vira a base da conta de pontos, e
    // o seletor mostra o número ao lado do nome para a escolha ser informada.
    const ataques = comEspecificidade && espec?.filtro === "ataque" && actor
      ? ataquesDoAtor(actor).map(a => ({ id: a.id, nome: a.nome, acoes: a.acoes }))
      : null;

    // Técnica básica: a ficha mostra só o que pode mudar nela, o grau do traço.
    const basica = !!sys.basica;
    const tracoFixo = basica ? PYRO.tracosTecnica[PYRO.tecnicasBasicas[sys.basica]?.traco] : null;

    return {
      basica,
      basicaTexto: basica
        ? game.i18n.format("PYRO.Tecnica.BasicaDica", { traco: loc(tracoFixo?.label ?? "") })
        : "",
      temEspecificidade: comEspecificidade && !basica,
      pontos: sys.pontos,
      // O aviso é só aviso: a técnica com pontos sobrando ainda está sendo
      // montada, e a que passou do teto é uma conversa com o mestre.
      pontosSobrando: sys.pontos.restantes > 0,
      pontosExcedidos: sys.pontos.restantes < 0,
      /*
       * Total negativo é outra coisa que gastar demais: a técnica é mais rápida
       * do que a arma aguenta, e nem sem traço nenhum ela fecha. O aviso diz
       * isso, senão o jogador procuraria o erro nos traços.
       */
      pontosImpossiveis: sys.pontos.disponiveis < 0,
      acoesBaseOpts: Object.fromEntries(
        Object.entries(PYRO.acoesBaseTecnica).map(([k, v]) => [k, v.label])),
      /*
       * A base da conta de ações é o custo da ação (Mover, Saltar, Agarrar)
       * ou a arma escolhida na especificidade "arma específica" (ver
       * acoesBaseDaArma em tecnica.mjs). Sem nenhuma das duas o campo mostra
       * o porquê, em vez de um número que não vale.
       */
      acoesDaBase: acoesBaseDaArma(sys),
      rotuloAcoesDaBase: PYRO.acoesBaseTecnica[sys.acaoBase]?.acoes
        ? "PYRO.Tecnica.AcoesDaAcaoBase" : "PYRO.Tecnica.AcoesDaArma",
      // A técnica de reação conta reações, com teto e pontos próprios.
      ehReacao: !!PYRO.acoesBaseTecnica[sys.acaoBase]?.reacao,
      acoesMax: PYRO.acoesBaseTecnica[sys.acaoBase]?.reacao
        ? PYRO.REACOES_MAX_TECNICA : PYRO.ACOES_MAX_TECNICA,
      // Com sinal: o número diz sozinho se a diferença dá ou custa ponto.
      pontosDeAcoes: sys.pontos?.dasAcoes
        ? `${sys.pontos.dasAcoes > 0 ? "+" : ""}${sys.pontos.dasAcoes}`
        : "",
      especificidadeOpts: Object.fromEntries(Object.entries(PYRO.especificidades)
        .map(([k, v]) => [k, `${loc(v.label)} (+${v.pontos})`])),
      filtroOpts: opcoesFiltro
        ? Object.fromEntries(Object.entries(opcoesFiltro).map(([k, v]) => [k, loc(v)]))
        : null,
      /*
       * A opção vazia é o estado inicial de verdade: sem ela o seletor mostra
       * a primeira arma da ficha enquanto o dado gravado é "", e escolher
       * justamente essa arma não dispara mudança nenhuma — a técnica ficaria
       * sem arma para sempre, e o Executor abriria sem ataque disponível.
       */
      ataquesOpts: ataques
        ? { "": loc("PYRO.Tecnica.EscolherArma"),
            ...Object.fromEntries(ataques.map(a => [a.id, `${a.nome} (${a.acoes})`])) }
        : null,
      tracosDaTecnica: (sys.tracos ?? []).map((t, indice) => {
        const cfg = PYRO.tracosTecnica[t.chave];
        return {
          indice,
          chave: t.chave,
          nome: cfg ? loc(cfg.label) : t.chave,
          grau: t.grau,
          custo: PYRO.custoDoGrau(t.grau),
          desconhecido: !cfg,
          // O que o grau comprado rende com Esforço 1, que é a leitura útil
          // na hora de montar: o Esforço é escolha da execução.
          efeito: cfg ? textoDoValor(cfg, valorDoTraco(cfg, t.grau, 1)) : "",
          // A lista de cada linha traz os traços livres mais o próprio, senão
          // o select mostraria vazio no traço já escolhido.
          opcoes: Object.fromEntries(compativeis
            .filter(c => c.chave === t.chave || !jaUsados.has(c.chave))
            .map(c => [c.chave, loc(c.label)]))
        };
      }),
      podeAdicionarTraco: !basica && compativeis.some(c => !jaUsados.has(c.chave)),
      onusOpts: Object.entries(PYRO.onusTecnica).map(([chave, cfg]) => ({
        chave,
        label: `${loc(cfg.label)} (+${cfg.pontos})`,
        marcado: (sys.onus ?? []).includes(chave)
      })),
      /*
       * Uma variação por postura conhecida, montada a partir das posturas do
       * ator: a lista não é editada à mão porque ela é consequência de quais
       * posturas o personagem tem, e some junto com elas.
       */
      variacoesPostura: (posturasDoAtor(actor) ?? []).map(p => ({
        id: p.id,
        nome: p.name,
        texto: (sys.variacoes ?? []).find(v => v.posturaId === p.id)?.texto ?? ""
      })),
      /*
       * Com o ônus que prende a técnica a uma postura, a pergunta deixa de
       * ser "o que muda em cada guarda" e passa a ser "em qual guarda ela
       * funciona" — uma escolha, e não sete caixas de texto.
       */
      exigePostura: item.type === "tecnica" && exigePostura(sys),
      posturasOpcoes: this.#posturasParaEscolher(),
      // Ônus marcado e nenhuma postura apontada: os pontos que ele devolve
      // não estão pagando limitação nenhuma.
      posturaVazia: item.type === "tecnica" && exigePostura(sys) && !sys.postura?.id
    };
  }

  /**
   * Posturas que o select oferece, ou null quando não há nenhuma.
   *
   * A postura já gravada entra na lista mesmo quando não está nesta ficha —
   * técnica vinda de outro personagem, postura apagada depois de escolhida.
   * Sem a opção, o navegador marcaria "Nenhuma" e o primeiro salvamento
   * apagaria a escolha junto com o nome que a resolve do outro lado.
   */
  #posturasParaEscolher() {
    if (this.item.type !== "tecnica") return null;
    const opcoes = Object.fromEntries(
      (posturasDoAtor(this.item.actor) ?? []).map(p => [p.id, p.name]));
    const guardada = this.item.system.postura ?? {};
    if (guardada.id && !opcoes[guardada.id]) {
      opcoes[guardada.id] = guardada.nome || guardada.id;
    }
    return Object.keys(opcoes).length ? opcoes : null;
  }

  /* ---------------------------------------------------------------------- */
  /*  Resumo mecânico do item                                              */
  /* ---------------------------------------------------------------------- */

  /** Linha sob o nome: o essencial do item numa frase ("2d8 cortante · 15/30m"). */
  /**
   * Os campos de custo em recurso da habilidade, só com o que a ficha do dono
   * tem: mana para magos, energia para feiticeiros e os recursos de raça
   * concedidos (energia natural do elfo, etc.). Item sem dono mostra tudo —
   * não há ficha para filtrar, e um item de compêndio precisa dos campos.
   */
  /**
   * Recursos que a ficha oferece nesta habilidade: os fixos que o dono tem
   * (mana só para quem conjura, energia só para quem tem feitiços) e os de
   * raça concedidos. Item solto no mundo mostra todos, porque ali não há dono
   * para dizer quais existem.
   */
  #recursosDaHabilidade() {
    const ator = this.item.actor?.system ?? null;
    const lista = [];
    const fixo = (chave, tem) => {
      if (ator && !tem) return;
      lista.push({ chave, label: loc(`PYRO.Recursos.${chave}`) });
    };
    fixo("estamina", true);
    fixo("mana", !!ator?.temMagia);
    fixo("energia", !!ator?.temFeiticos);
    // Vontade é de todo mundo: não depende de caminho nem de raça.
    fixo("vontade", true);
    for (const [chave, cfg] of Object.entries(PYRO.recursosCustom ?? {})) {
      if (ator && !(ator.recursosConcedidos ?? []).includes(chave)) continue;
      lista.push({ chave, label: loc(cfg.label) });
    }
    return lista;
  }

  #camposDeCusto() {
    const item = this.item;
    if (item.type !== "habilidade") return [];
    const sys = item.system;
    const FIXOS = {
      estamina: "custoEstamina", mana: "custoMana",
      energia: "custoEnergia", vontade: "custoVontade"
    };
    return this.#recursosDaHabilidade().map(({ chave, label }) => {
      const campo = FIXOS[chave];
      return campo
        ? { name: `system.${campo}`, label, valor: sys[campo] }
        : { name: `system.custosCustom.${chave}`, label,
            valor: Number(sys.custosCustom?.[chave]) || 0 };
    });
  }

  /**
   * Linhas do "ao acabar" da transformação: o mesmo conjunto de recursos dos
   * custos, cada um com quanto sai e se sai um tanto ou tudo. O valor é texto
   * porque aceita fórmula (@nvl), como a duração da forma.
   */
  #camposDoFim() {
    if (!this.item.system?.ehTransformacao) return [];
    const fim = Object.fromEntries(
      (this.item.system.fimDaForma ?? []).map(linha => [linha.recurso, linha]));
    return this.#recursosDaHabilidade().map(({ chave, label }) => ({
      label,
      nomeValor: `system.fimDaForma.${chave}.valor`,
      nomeModo: `system.fimDaForma.${chave}.modo`,
      valor: fim[chave]?.valor ?? "",
      modo: fim[chave]?.modo === "zerar" ? "zerar" : "gastar"
    }));
  }

  /**
   * Linhas da manutenção da transformação: um campo por recurso, com quanto
   * sai a cada intervalo. Texto, porque aceita fórmula (@nvl).
   */
  #camposDaManutencao() {
    if (!this.item.system?.ehTransformacao) return [];
    // Com Intenção o custo da manutenção é o da aba Escala, que cresce com os pontos.
    if (this.item.system.transformaComIntencao) return [];
    const custos = Object.fromEntries(
      (this.item.system.manutencao?.custos ?? []).map(linha => [linha.recurso, linha.valor]));
    return this.#recursosDaHabilidade().map(({ chave, label }) => ({
      label,
      name: `system.manutencao.custos.${chave}`,
      valor: custos[chave] ?? ""
    }));
  }

  #subtitulo() {
    const sys = this.item.system;
    const partes = [];

    switch (this.item.type) {
      case "arma": {
        const danos = (sys.danos ?? []).filter(d => d.formula?.trim())
          .map(d => `${d.formula} ${loc(PYRO.tiposDano[d.tipo]?.label ?? d.tipo)}`);
        partes.push(...danos);
        partes.push(sys.alcanceMaximo > 0
          ? `${sys.alcanceMenor}/${sys.alcanceMaximo}m` : `${sys.alcanceMenor}m`);
        partes.push(`${sys.acoes} ${loc("PYRO.AcoesAbrev")}`);
        break;
      }
      case "equipamento": {
        // O sabor vem primeiro quando não é equipamento comum: é o que
        // distingue uma mochila de uma armadura no cabeçalho.
        if (sys.categoria && sys.categoria !== "equipamento") {
          partes.push(loc(PYRO.categoriasEquipamento[sys.categoria] ?? ""));
        }
        // O artefato não se veste: o cabeçalho para no nome da categoria.
        if (sys.categoria === "artefato") break;
        partes.push(loc(PYRO.partesCorpo[sys.parte] ?? ""));
        if (sys.categoria === "arcano" && sys.reducaoMana) {
          partes.push(`${loc("PYRO.Item.ReducaoMana")} -${sys.reducaoMana}`);
        }
        for (const [cat, val] of Object.entries(sys.defesas?.categorias ?? {})) {
          if (val) partes.push(`${loc(PYRO.categoriasDano[cat])} +${val}`);
        }
        for (const [tipo, val] of Object.entries(sys.defesas?.tipos ?? {})) {
          if (val) partes.push(`${loc(PYRO.tiposDano[tipo].label)} +${val}`);
        }
        break;
      }
      case "consumivel": {
        if (sys.municao) partes.push(loc("PYRO.Item.MunicaoTag"));
        if (sys.pilula?.ativa) {
          partes.push(`${loc("PYRO.Pilula.Nome")}: ${categoriaDaPilula(this.item)}`,
            `${loc("PYRO.Pilula.Potencia")} ${sys.pilula.potencia}`);
          const estagio = PYRO.cultivo.estagios[sys.pilula.nivel];
          if (estagio) partes.push(loc(estagio.label));
        }
        if (sys.formula) {
          partes.push(sys.municao
            ? `${sys.formula} ${loc(PYRO.tiposDano[sys.tipoDano]?.label ?? "")}`
            : sys.formula);
        }
        break;
      }
      case "habilidade": {
        partes.push(loc(PYRO.categoriasHabilidade[sys.categoria] ?? ""));
        partes.push(`${loc("PYRO.Item.Ranque")} ${sys.ranque}`);
        partes.push(`${loc("PYRO.Uso.Nivel")} ${sys.nivel}`);
        // Só quem cobra anuncia preço: a passiva não é usada e a postura é
        // trocada de graça (ver PYRO.cobraCustoDeUso).
        if (PYRO.cobraCustoDeUso(sys)) {
          if (sys.custoAcoes) {
            partes.push(`${sys.custoAcoes} ${loc(`PYRO.Item.Abrev.${sys.tipoCusto}`)}`);
          }
          // A escalável cobra pela aba Escala: os campos antigos não valem.
          if (sys.custoPelaEscala) partes.push(...textosDoCustoDaEscala(sys));
          else {
            if (sys.custoEstamina) partes.push(`${sys.custoEstamina} ${loc("PYRO.Abrev.estamina")}`);
            if (sys.custoMana) partes.push(`${sys.custoMana} ${loc("PYRO.Abrev.mana")}`);
            if (sys.custoEnergia) partes.push(`${sys.custoEnergia} ${loc("PYRO.Abrev.energia")}`);
            if (sys.custoVontade) partes.push(`${sys.custoVontade} ${loc("PYRO.Abrev.vontade")}`);
            for (const [chave, valor] of Object.entries(sys.custosCustom ?? {})) {
              const cfg = PYRO.recursosCustom?.[chave];
              if (cfg && Number(valor) > 0) partes.push(`${Number(valor)} ${loc(cfg.label)}`);
            }
          }
        }
        if (sys.adormecidaAtiva) partes.push(loc("PYRO.Despertar.Tag"));
        break;
      }
      case "tecnica": {
        partes.push(loc(PYRO.acoesBaseTecnica[sys.acaoBase]?.label ?? ""));
        partes.push(`${loc("PYRO.Item.Ranque")} ${sys.ranque}`);
        partes.push(`${loc("PYRO.Uso.Nivel")} ${sys.progresso.nivel}`);
        const reacao = PYRO.acoesBaseTecnica[sys.acaoBase]?.reacao;
        const unidade = !reacao ? "PYRO.AcoesAbrev"
          : sys.acoes === 1 ? "PYRO.Custos.reacao" : "PYRO.Custos.reacaoPlural";
        // A que aceita várias armas cobra o da arma escolhida na hora.
        partes.push(acoesVariam(sys) ? loc("PYRO.Tecnica.AcoesDaArmaCurto") : `${sys.acoes} ${loc(unidade)}`);
        break;
      }
      case "pericia": {
        partes.push(sys.atributos.map(k => loc(PYRO.atributos[k])).join("/"));
        partes.push(`${loc("PYRO.Uso.Nivel")} ${sys.progresso.nivel}`);
        if (!sys.aprendida) partes.push(loc("PYRO.Pericia.SemTreinoTag"));
        break;
      }
      case "runa": {
        partes.push(loc(PYRO.tiposRuna[sys.tipoRuna] ?? ""));
        if (sys.tipoRuna === "elemento") {
          partes.push(loc(PYRO.elementos[sys.subtipo]?.label ?? ""));
          if (sys.tipoDano === SEM_DANO) partes.push(loc("PYRO.Dano.nenhum"));
          if (sys.subjulgar) partes.push(loc("PYRO.Item.SubjulgarCurto"));
        }
        break;
      }
      case "caminho": {
        partes.push(loc(sys.ehRacial ? "PYRO.Item.EhRacial" : "PYRO.Caminhos.profissaoClasse"));
        // No resumo o rótulo é a vocação, não a pergunta do checkbox.
        if (sys.usaMagia) partes.push(loc("PYRO.Item.Mago"));
        if (sys.usaFeiticaria) partes.push(loc("PYRO.Item.Feiticeiro"));
        break;
      }
    }
    return partes.filter(Boolean).join(" · ");
  }

  /**
   * As linhas de afinidade do Caminho, cada uma com as opções que cabem
   * naquela vaga: os elementos de afinidade (o Espaço não na primeira) e as
   * combinações dos elementos escolhidos nas vagas de antes. O valor já
   * escrito aparece sempre, para uma linha que deixou de valer não sumir.
   */
  #afinidadesDoCaminho() {
    if (this.item.type !== "caminho") return {};
    const escritas = this.item.system.afinidades ?? [];
    const valem = PYRO.afinidadesValidas(escritas, afinidadesPermitidas(this.item.actor, this.item));
    const tem = new Set();
    const linhas = escritas.map((af, i) => {
      const opcoes = Object.entries(PYRO.afinidades).filter(([chave, cfg]) => {
        if (chave === af.tipo || chave === "outro") return true;
        if (cfg.componentes) return cfg.componentes.every(c => tem.has(c));
        return !(i === 0 && cfg.elementos.every(e => PYRO.elementos[e]?.naoInicial));
      });
      const cfg = PYRO.afinidades[af.tipo];
      if (valem[i] && cfg && !cfg.componentes) cfg.elementos.forEach(e => tem.add(e));
      return { opcoes: Object.fromEntries(opcoes.map(([k, v]) => [k, v.label])), naoVale: !valem[i] };
    });
    return { afinidadesLinhas: linhas };
  }

  /**
   * O que a ficha da habilidade precisa para o feitiço: as categorias que
   * ele pode ter (nada de passiva nem postura) e os tipos.
   */
  #feiticoDaHabilidade() {
    if (this.item.type !== "habilidade") return {};
    const ehFeitico = !!this.item.system.ehFeitico;
    const categorias = Object.entries(PYRO.categoriasHabilidade)
      .filter(([chave]) => !ehFeitico || PYRO.CATEGORIAS_DE_FEITICO.includes(chave));
    return {
      categoriaOpts: Object.fromEntries(categorias),
      tipoFeiticoOpts: Object.fromEntries([["", "—"],
        ...Object.entries(PYRO.tiposDeFeitico).map(([k, v]) => [k, loc(v)])]),
      atributosDoFeitico: PYRO.atributos
    };
  }

  /**
   * O cultivo do Caminho de feitiçaria, para a ficha dele: os atributos de
   * cada nível que dá um, e os pilares com o que cada um vale.
   */
  /**
   * As categorias que a pílula pode escolher: as que o dono já conta no
   * Caminho dele e a que ela já tinha. Vazio é categoria nova,
   * com o nome da própria pílula.
   */
  #categoriasDaPilula() {
    if (this.item.type !== "consumivel" || !this.item.system.pilula?.ativa) return null;
    const caminho = (this.item.actor?.items ?? []).find(i => i.type === "caminho" && i.system.usaFeiticaria);
    const nomes = categoriasDePilula(caminho?.system?.cultivo);
    const atual = String(this.item.system.pilula.categoria ?? "").trim();
    if (atual && !nomes.includes(atual)) nomes.push(atual);
    return { "": loc("PYRO.Pilula.CategoriaPeloNome"), ...Object.fromEntries(nomes.map(n => [n, n])) };
  }

  /**
   * O bloco Armadura da peça: o tipo e o peso só para o que entra no peso do
   * conjunto (as quatro partes e o escudo), e a Defesa local só para a peça
   * que protege uma região.
   */
  #armaduraDoItem() {
    if (this.item.type !== "equipamento") return null;
    const regiao = regiaoDaPeca(this.item);
    const ehEscudo = escudo(this.item);
    const sys = this.item.system;
    return {
      pesa: !!regiao || ehEscudo,
      tipos: Object.fromEntries([["", loc("PYRO.Armadura.Tipo.nenhum")],
        ...Object.entries(PYRO.armadura.tipos).map(([chave, t]) => [chave, loc(t.label)])]),
      // O que o tipo dá, para o campo vazio mostrar o número que vale.
      pesoDoTipo: (PYRO.armadura.tipos[sys.armadura?.tipo]?.peso ?? 0)
        * (sys.parte === PYRO.armadura.parteEmDobro ? 2 : 1),
      regiao: regiao && !ehEscudo ? loc(`PYRO.Armadura.Regiao.${regiao}`) : "",
      def: defDaPeca(this.item)
    };
  }

  /** Os níveis que uma pílula pode ter: os estágios do Reino Espiritual. */
  static #niveisDaPilula() {
    return Object.fromEntries([["", "—"], ...Object.entries(PYRO.cultivo.estagios)
      .filter(([, e]) => !e.alem).map(([chave, e]) => [chave, loc(e.label)])]);
  }

  /**
   * Os estágios depois da fundação, para a ficha do Caminho: as listas de
   * cada escolha, já só com o que este feiticeiro pode ter.
   */
  #reinoDoCaminho(dados, fundacao) {
    const cfg = PYRO.cultivo;
    const pilares = fundacao.pilares;
    const reino = reinoDoCultivo(dados, fundacao);
    // `vazio` põe o "—" no começo: só onde ainda há o que escolher.
    const opcoes = (chaves, prefixo, { vazio = false } = {}) => Object.fromEntries([
      ...(vazio ? [["", "—"]] : []), ...chaves.map(c => [c, loc(`${prefixo}.${c}`)])]);
    const subestagios = lista => opcoes(lista, "PYRO.Cultivo.Subestagio");
    const sub = chave => loc(`PYRO.Cultivo.Subestagio.${chave}`);
    const estagio = reino.estagio ?? (pilares.length ? "fundacao" : "condensacao");
    const em = (...chaves) => chaves.includes(estagio);
    const almas = reino.alma.almas;
    return {
      rotulo: loc(cfg.estagios[estagio].label) + ({
        nucleo: () => ` · ${sub(reino.nucleo.estagio)}`,
        alma: () => ` · ${sub(reino.alma.estagio)}`,
        dao: () => ` · ${sub(subestagioDoDao(reino.dao))}`
      }[estagio]?.() ?? ""),
      /*
       * O que a ficha mostra: só o estágio em que ele está e a porta do
       * seguinte. O que já ficou para trás some, e volta ao desfazer o
       * primeiro passo do estágio atual.
       */
      mostra: {
        pilares: em("condensacao", "fundacao"),
        nucleo: reino.aberto.nucleo && em("fundacao", "nucleo"),
        alma: reino.aberto.alma && em("nucleo", "alma"),
        separacao: reino.aberto.separacao && em("alma", "separacao"),
        dao: reino.aberto.dao
      },
      nucleoFormado: estagio === "nucleo",
      nucleo: reino.nucleo,
      alma: reino.alma,
      dao: reino.dao,
      // Sem lista, a cor não se escolhe: é a do núcleo perfeito.
      cores: reino.nucleo.cores.length ? opcoes(reino.nucleo.cores, "PYRO.Cultivo.Cor", { vazio: true }) : null,
      cor: reino.nucleo.cor ? loc(`PYRO.Cultivo.Cor.${reino.nucleo.cor}`) : "",
      subestagiosDoNucleo: subestagios(cfg.nucleo.subestagios),
      // Antes da primeira alma só existe o Inicial.
      subestagiosDaAlma: subestagios(almas.length ? cfg.alma.subestagios : cfg.alma.subestagios.slice(0, 1)),
      subestagiosDoDao: subestagios(cfg.dao.subestagios),
      podeTerAlma: reino.aberto.alma && almas.length < reino.alma.maximo,
      almas: almas.map((a, i) => {
        const ultima = i === almas.length - 1;
        return {
          ...a, i, numero: i + 1, ultima,
          // A afinidade que a alma fortalece, com o quanto ela ficou.
          fortalece: a.tipo ? `${loc(PYRO.tiposDeFeitico[a.tipo])} ${reino.afinidades[a.tipo]}%` : "",
          // Só a última alma ainda escolhe: com a seguinte, a faixa já se resolveu.
          escolhe: ultima && !a.automatica && a.opcoes.length > 0,
          opcoes: opcoes(a.opcoes, "PYRO.Feitico.Tipo")
        };
      }),
      // A próxima separação só depois de a anterior ter categoria.
      podeSeparar: reino.aberto.separacao && reino.separacoes.length < cfg.separacao.quantidade
        && reino.feitas === reino.separacoes.length,
      separacoes: reino.separacoes.map((s, i) => ({
        ...s, i, numero: i + 1, ultima: i === reino.separacoes.length - 1,
        opcoes: opcoes(s.opcoes, "PYRO.Cultivo.Separacao", { vazio: true })
      })),
      ultimaSeparacao: reino.separacoes.length - 1,
      afinidades: reino.afinidades
    };
  }

  #cultivoDoCaminho() {
    if (this.item.type !== "caminho" || !this.item.system.usaFeiticaria) return null;
    const dados = this.item.system.cultivo ?? {};
    const nivel = Number(dados.nivel) || 0;
    const fundacao = fundacaoDoCultivo(dados);
    const reino = this.#reinoDoCaminho(dados, fundacao);
    const fisicos = Object.fromEntries([["", "—"],
      ...PYRO.ATRIBUTOS_FISICOS.map(k => [k, loc(PYRO.atributos[k])])]);
    return {
      niveisMax: PYRO.cultivo.niveis.length,
      tiposDeFeitico: Object.fromEntries([["", "—"],
        ...Object.entries(PYRO.tiposDeFeitico).map(([k, v]) => [k, loc(v)])]),
      // A afinidade com cada tipo, em %, para quem já escolheu a dele.
      afinidades: dados.afinidade ? Object.entries(reino.afinidades)
        .map(([k, pct]) => ({ nome: loc(PYRO.tiposDeFeitico[k]), pct })) : [],
      reino,
      talentoMax: PYRO.cultivo.talentoMaximo,
      talentoEfetivo: talentoEfetivo(dados.talento),
      energiaBase: energiaDaCondensacao(nivel),
      atributos: PYRO.cultivo.niveis.slice(0, nivel)
        .map((cfg, i) => (cfg.atributo ? { nivel: i + 1, escolhido: dados.atributos?.[i + 1] ?? "" } : null))
        .filter(Boolean),
      fisicos,
      doPilar: Object.fromEntries([["", "—"],
        ...PYRO.ATRIBUTOS_DO_PILAR.map(k => [k, loc(PYRO.atributos[k])])]),
      // Com um pilar erguido a condensação fechou: só muda tirando o pilar.
      nivelTravado: fundacao.pilares.length > 0,
      pilares: fundacao.pilares.map((p, i) => ({
        ...p, i, numero: i + 1, ultimo: i === fundacao.pilares.length - 1,
        atributoNome: p.atributo ? loc(PYRO.atributos[p.atributo]) : "",
        estado: loc(`PYRO.Cultivo.Pilar.${Math.min(p.rachaduras, 3)}`),
        estagio: p.beneficio ? loc(`PYRO.Cultivo.Fundacao.${p.beneficio.estagio}`)
          + (p.beneficio.pinaculo ? ` (${loc("PYRO.Cultivo.Pinaculo")})` : "") : "",
        // O que o pilar dá além da energia, em poucas palavras.
        bonus: [
          p.beneficio?.vida ? loc("PYRO.Cultivo.PilarBonus.vida", { n: p.beneficio.vida }) : null,
          p.beneficio?.guarda ? loc("PYRO.Cultivo.PilarBonus.guarda", { n: p.beneficio.guarda }) : null,
          p.beneficio?.estamina ? loc("PYRO.Cultivo.PilarBonus.estamina", { n: p.beneficio.estamina }) : null
        ].filter(Boolean).join(", "),
        // A lista do atributo só enquanto ele não foi escolhido.
        pedeAtributo: !!p.beneficio?.atributo && !p.atributo
      })),
      // Pilar novo só com a condensação no nível deles, vaga sobrando e o núcleo por formar.
      podeTerPilar: fundacao.podeErguer && reino.mostra.pilares
    };
  }

  /** Coluna estreita ao lado da descrição: o que se consulta sem editar. */
  #valoresRapidos() {
    const sys = this.item.system;
    const linhas = [];
    const add = (label, valor) => linhas.push({ label: loc(label), valor });

    if ("quantidade" in sys) add("PYRO.Quantidade", sys.quantidade);
    if ("peso" in sys) {
      add("PYRO.Peso", `${sys.peso} kg/un.`);
    }
    if ("custo" in sys) add("PYRO.Item.Custo", sys.custo);
    if ("equipado" in sys && sys.categoria !== "artefato") {
      add("PYRO.Item.Equipado", loc(equipado(this.item, [...(this.item.actor?.items ?? [])]) ? "PYRO.Sim" : "PYRO.Nao"));
    }
    if (this.item.type === "arma") {
      add("PYRO.Item.Maos", sys.maos);
      add("PYRO.Item.UsaMunicao", loc(sys.usaMunicao ? "PYRO.Sim" : "PYRO.Nao"));
    }
    if (this.item.type === "habilidade") {
      add("PYRO.Item.CustoXp", sys.ehBase ? loc("PYRO.Item.BaseTag") : sys.custoXp);
      add("PYRO.Uso.Nivel", `${sys.nivel} / ${sys.nivelMax}`);
    }
    if (this.item.type === "tecnica") {
      add("PYRO.Tecnica.Pontos", `${sys.pontos.gastos} / ${sys.pontos.disponiveis}`);
      add("PYRO.Uso.Nivel", `${sys.progresso.nivel} / ${sys.progresso.nivelMax}`);
    }
    if (this.item.type === "caminho") {
      add("PYRO.Item.Xp", `${sys.xpDisponivel} / ${sys.xp}`);
      add("PYRO.Item.XpGasta", sys.xpGasta);
    }
    return linhas;
  }

  /* ---------------------------------------------------------------------- */

  /**
   * expandObject transforma inputs indexados (system.tiposDano.0,
   * system.scalings.0.base) em objetos com chaves numéricas.
   * Reconstitui os arrays antes do update, senão os ArrayFields quebram.
   */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const sys = data.system ?? {};

    if (this.item.type === "arma" && sys.danos && !Array.isArray(sys.danos)) {
      sys.danos = Object.values(sys.danos).map(d => ({
        formula: d.formula ?? "", tipo: d.tipo ?? "impacto"
      }));
    }

    if (this.item.type === "runa" && sys.resistencias && !Array.isArray(sys.resistencias)) {
      sys.resistencias = Object.values(sys.resistencias).map(r => ({
        pericia: r.pericia ?? "", atributo: r.atributo ?? "sab"
      }));
    }

    if (["caminho", "habilidade"].includes(this.item.type) && sys.recursos && !Array.isArray(sys.recursos)) {
      sys.recursos = marcadas(sys.recursos);
    }

    if (this.item.type === "pericia" && sys.atributos && !Array.isArray(sys.atributos)) {
      sys.atributos = marcadas(sys.atributos);
    }

    if (["caminho", "habilidade"].includes(this.item.type) && sys.recursosConfig && !Array.isArray(sys.recursosConfig)) {
      /*
       * Os campos vêm indexados pela chave do recurso; o schema guarda lista.
       * O que já estava gravado e não apareceu na tela — recurso que o mestre
       * tirou do mundo, ou o select de habilidade que não existe fora de uma
       * ficha — é mantido, senão salvar qualquer outro campo apagaria isso.
       */
      const gravado = new Map(
        (this.item.system.recursosConfig ?? []).map(r => [r.chave, r]));
      for (const [chave, r] of Object.entries(sys.recursosConfig)) {
        gravado.set(chave, { ...gravado.get(chave), chave, ...r });
      }
      sys.recursosConfig = [...gravado.values()].map(r => ({
        chave: r.chave,
        formula: r.formula ?? "",
        habilidadeId: r.habilidadeId ?? ""
      }));
    }

    if (this.item.type === "caminho" && sys.afinidades && !Array.isArray(sys.afinidades)) {
      sys.afinidades = Object.values(sys.afinidades).map(a => ({
        tipo: a.tipo ?? "fogo",
        outro: a.outro ?? ""
      }));
    }

    if (this.item.type === "tecnica") {
      if (sys.tracos && !Array.isArray(sys.tracos)) {
        sys.tracos = Object.values(sys.tracos)
          .map(t => ({ chave: t.chave ?? "", grau: Math.max(1, Number(t.grau) || 1) }))
          .filter(t => t.chave);
      }
      if (sys.onus && !Array.isArray(sys.onus)) sys.onus = marcadas(sys.onus);
      /*
       * As variações chegam indexadas pelo id da postura, e não por posição:
       * a lista da ficha é montada das posturas do ator, então a ordem dela
       * muda quando o personagem aprende outra. Só as escritas são guardadas.
       */
      if (sys.variacoes && !Array.isArray(sys.variacoes)) {
        sys.variacoes = Object.entries(sys.variacoes)
          .map(([posturaId, texto]) => ({ posturaId, texto: String(texto ?? "") }))
          .filter(v => v.texto.trim());
      }
      // A condição imposta pertence à especificidade escolhida: trocar de
      // especificidade sem limpar deixaria um "cortante" preso num filtro de
      // alcance, que nenhum ataque atenderia.
      if (sys.especificidade && sys.especificidade !== this.item.system.especificidade) {
        // O filtro nasce na primeira opção da condição nova, e não vazio: uma
        // técnica de "armas médias" com filtro em branco não aceitaria arma
        // nenhuma, e o select mostraria uma opção que não é a gravada.
        sys.filtro = Object.keys(opcoesDoFiltro(sys.especificidade) ?? {})[0] ?? "";
        sys.ataque = { id: "", nome: "" };
      }
      if (sys.ataque?.id && this.item.actor) {
        const escolhido = ataquesDoAtor(this.item.actor).find(a => a.id === sys.ataque.id);
        sys.ataque = { id: sys.ataque.id, nome: escolhido?.nome ?? "" };
      }
    }

    /*
     * Fim da forma e manutenção: o formulário manda uma linha por recurso que
     * a ficha desenhou, quase todas vazias, e o campo guarda uma lista que é
     * trocada inteira. As linhas do formulário entram por cima das guardadas:
     * um item escrito com energia natural não perde a linha ao ser aberto
     * numa ficha que não tem esse recurso. Depois ficam só as que cobram algo.
     */
    const porCima = (guardadas, enviadas) => ({
      ...Object.fromEntries((guardadas ?? []).map(linha => [linha.recurso, linha])),
      ...enviadas
    });
    if (this.item.type === "habilidade" && sys.fimDaForma && !Array.isArray(sys.fimDaForma)) {
      const linhas = porCima(this.item.system.toObject().fimDaForma, sys.fimDaForma);
      sys.fimDaForma = Object.entries(linhas)
        .map(([recurso, linha]) => ({
          recurso,
          modo: linha?.modo === "zerar" ? "zerar" : "gastar",
          valor: String(linha?.valor ?? "").trim()
        }))
        .filter(linha => linha.modo === "zerar" || linha.valor);
    }
    if (this.item.type === "habilidade" && sys.manutencao) {
      if (sys.manutencao.custos && !Array.isArray(sys.manutencao.custos)) {
        const guardadas = this.item.system.toObject().manutencao?.custos;
        const enviadas = Object.fromEntries(Object.entries(sys.manutencao.custos)
          .map(([recurso, valor]) => [recurso, { recurso, valor }]));
        sys.manutencao.custos = Object.values(porCima(guardadas, enviadas))
          .map(linha => ({ recurso: linha.recurso, valor: String(linha.valor ?? "").trim() }))
          .filter(linha => linha.valor && linha.valor !== "0");
      }
      // Campo apagado volta a 1. Fórmula ("@nvl") fica como foi escrita: o
      // piso de 1 é aplicado na conta (ver vezesDoIntervalo).
      if ("intervalo" in sys.manutencao) {
        sys.manutencao.intervalo = String(sys.manutencao.intervalo ?? "").trim() || "1";
      }
    }

    /*
     * As linhas da escala chegam indexadas pelo formulário; a lista guardada
     * é a base de cada uma, para um campo que a ficha não desenhou não sumir.
     */
    if (this.item.type === "habilidade" && sys.escala) {
      const guardada = this.item.system.toObject().escala ?? {};
      for (const campo of ["custos", "manutencao", "escalamentos"]) {
        const enviado = sys.escala[campo];
        if (!enviado || Array.isArray(enviado)) continue;
        sys.escala[campo] = linhasPorCima(enviado, guardada[campo]);
      }
    }

    if (this.item.type === "habilidade" && sys.feitico?.resistencias && !Array.isArray(sys.feitico.resistencias)) {
      sys.feitico.resistencias = Object.values(sys.feitico.resistencias).map(r => ({
        pericia: r.pericia ?? "", atributo: r.atributo ?? "sab"
      }));
    }

    // Os pilares do cultivo chegam indexados, como toda lista do formulário.
    if (this.item.type === "caminho" && sys.cultivo?.pilares && !Array.isArray(sys.cultivo.pilares)) {
      sys.cultivo.pilares = linhasPorCima(sys.cultivo.pilares, this.item.system.toObject().cultivo?.pilares);
    }
    if (this.item.type === "caminho" && sys.cultivo?.pilulas && !Array.isArray(sys.cultivo.pilulas)) {
      sys.cultivo.pilulas = linhasPorCima(sys.cultivo.pilulas, this.item.system.toObject().cultivo?.pilulas);
    }
    if (this.item.type === "caminho" && sys.cultivo?.separacoes && !Array.isArray(sys.cultivo.separacoes)) {
      sys.cultivo.separacoes = linhasPorCima(sys.cultivo.separacoes, this.item.system.toObject().cultivo?.separacoes);
    }
    if (this.item.type === "caminho" && sys.cultivo?.alma?.almas && !Array.isArray(sys.cultivo.alma.almas)) {
      sys.cultivo.alma.almas = linhasPorCima(sys.cultivo.alma.almas, this.item.system.toObject().cultivo?.alma?.almas);
    }

    // As formas da área chegam indexadas; a guardada é a base de cada linha.
    if (["tecnica", "habilidade"].includes(this.item.type) && sys.area?.formas
        && !Array.isArray(sys.area.formas)) {
      sys.area.formas = linhasPorCima(sys.area.formas,
        this.item.system.toObject().area?.formas, formaNova);
    }

    if (this.item.type === "runa" && sys.scalings && !Array.isArray(sys.scalings)) {
      const atuais = this.item.system.toObject().scalings;
      sys.scalings = Object.values(sys.scalings)
        .map((sc, i) => ({ ...(atuais[i] ?? {}), ...sc }));
    }

    return data;
  }

  /* ---------------------------------------------------------------------- */
  /*  Actions de arrays                                                     */
  /* ---------------------------------------------------------------------- */

  /**
   * Repõe o que as regras dão para este elemento ou forma. Serve quando o
   * jogador mexeu demais nos números ou quando o mestre editou as tabelas.
   */
  /** Derrete os pilares no núcleo: a Formação do Núcleo começa no Inicial. */
  static async #formarNucleo() {
    await this.item.update({ "system.cultivo.nucleo.estagio": PYRO.cultivo.nucleo.subestagios[0] });
  }

  /** Volta à fundação: o núcleo deixa de existir, e os pilares reaparecem. */
  static async #desfazerNucleo() {
    await this.item.update({ "system.cultivo.nucleo.estagio": "" });
  }

  static async #restaurarScalings() {
    const { tipoRuna, subtipo, forma } = this.item.system;
    const chave = tipoRuna === "forma" ? forma : subtipo;
    await this.item.update({ "system.scalings": scalingsPadrao(tipoRuna, chave) });
  }

  /** Ajuste novo desta runa: a janela abre na primeira forma, sem outra runa. */
  static #novoAjuste() {
    return abrirAjuste(this.item.actor, { runas: [this.item], aoSalvar: () => this.render() });
  }

  /** Abre o ajuste da linha: o da forma, ou a combinação com as outras runas. */
  static #editarAjuste(event, target) {
    const actor = this.item.actor;
    const { tipo, gesto, id } = target.dataset;
    const combo = tipo === "combinacao" ? actor?.system.combinacoes?.find(c => c.id === id) : null;
    const outras = (combo?.runas ?? []).filter(r => r !== this.item.id)
      .map(r => actor.items.get(r)).filter(Boolean);
    return abrirAjuste(actor, { runas: [this.item, ...outras], gesto, aoSalvar: () => this.render() });
  }

  /**
   * A técnica ligou a área? É o que decide a aba. A magia não tem aba: a
   * área dela sai das formas usadas (ver areaDaFrase em magia.mjs).
   */
  #temArea() {
    const sys = this.item.system;
    if (sys.area?.ativa !== true) return false;
    return this.item.type === "tecnica" || this.#ehFeiticoComIntencao();
  }

  /** O feitiço ativável: o que se usa com Intenção, e pode mirar e cobrir área. */
  #ehFeiticoComIntencao() {
    return this.item.type === "habilidade" && this.item.system.ehFeitico === true && this.item.system.usaEscala;
  }

  /** As variáveis próprias do item que as medidas da área podem ler. */
  #chavesDaArea(vars) {
    if (this.item.type === "tecnica") return ["esforco", ...tracosDaTecnica(this.item.system).map(t => t.chave)];
    const doItem = new Set(Object.keys(this.item.getRollData()));
    return Object.keys(vars).filter(chave => !doItem.has(chave));
  }

  /**
   * As variáveis com que a aba Área desenha: as mesmas que a execução
   * publica, num Esforço escolhido na aba.
   */
  #variaveisDaArea() {
    const item = this.item;
    const actor = item.actor;
    const n = this.#previaArea;
    const vars = { ...item.getRollData() };
    // No feitiço as variáveis são os efeitos dele, com a Intenção da prévia em cada um.
    if (item.type === "habilidade") {
      const pontos = Object.fromEntries((item.system.escala?.escalamentos ?? []).map((e, i) => [i, n]));
      return { ...vars, ...variaveisDaEscala(calcularEscala(item, pontos), chaveVariavel, new Set(Object.keys(vars))) };
    }
    const usados = tracosDaTecnica(item.system).map(t => ({ ...t, esforco: n }));
    const calc = calcularEsforco(actor, usados, [item]);
    vars.esforco = calc.somaEsforcos;
    for (const linha of calc.linhas) vars[linha.chave] = linha.valor;
    return vars;
  }

  /**
   * A aba Área: as formas com os campos de cada tipo, o desenho na Intenção
   * da prévia e as variáveis que as medidas podem ler, com o valor de agora.
   */
  #contextoDaArea() {
    if (!this.#temArea()) return null;
    const vars = this.#variaveisDaArea();
    const formas = this.item.system.area.formas ?? [];
    const resolvidas = resolverArea({ formas }, vars);
    const numero = n => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

    const variaveis = [];
    const soltas = this.#chavesDaArea(vars);
    for (const chave of [...soltas, "nvl"]) {
      if (typeof vars[chave] === "number") variaveis.push({ nome: chave, valor: numero(vars[chave]) });
    }

    const duracao = duracaoDaArea(this.item.system.area, vars);
    const alvos = alvosDaArea(this.item.system.area, vars);
    return {
      presa: !!this.item.system.area.presa,
      alvos: {
        valor: this.item.system.area.alvos,
        resultado: alvos.valor === 1 ? loc("PYRO.Area.Alvo") : game.i18n.format("PYRO.Area.Alvos", { n: alvos.valor }),
        faltando: alvos.faltando.length
          ? game.i18n.format("PYRO.Area.Faltando", { nomes: alvos.faltando.map(n => `@${n}`).join(", ") })
          : ""
      },
      duracao: {
        valor: this.item.system.area.duracao,
        unidade: this.item.system.area.unidade,
        unidadeOpts: Object.fromEntries(Object.entries(PYRO.unidadesDeManutencao)
          .map(([chave, cfg]) => [chave, cfg.label])),
        resultado: textoDaDuracao(duracao),
        faltando: duracao.faltando.length
          ? game.i18n.format("PYRO.Area.Faltando", { nomes: duracao.faltando.map(n => `@${n}`).join(", ") })
          : ""
      },
      rotuloPrevia: loc(this.item.type === "tecnica" ? "PYRO.Area.PreviaEsforco" : "PYRO.Area.PreviaIntencao"),
      // Só a técnica tem traços de onde sugerir as formas.
      podeSugerir: this.item.type === "tecnica",
      previa: this.#previaArea,
      tipoOpts: opcoesDeTipo(),
      svg: resolvidas.length ? svgDaArea(resolvidas) : "",
      variaveis,
      formas: formas.map((f, i) => {
        const r = resolvidas[i];
        return {
          indice: i,
          tipo: f.tipo,
          x: f.x, y: f.y, rotacao: f.rotacao,
          medidas: (TIPOS_DE_FORMA[f.tipo]?.medidas ?? []).map(({ campo, unidade }) => ({
            campo, unidade,
            rotulo: loc(`PYRO.Area.Medida.${campo}`),
            valor: f[campo],
            resultado: r ? `${numero(r[campo])} ${unidade}`.trim() : ""
          })),
          texto: r ? textoDaForma(r) : "",
          faltando: r?.faltando?.length
            ? game.i18n.format("PYRO.Area.Faltando", { nomes: r.faltando.map(n => `@${n}`).join(", ") })
            : ""
        };
      })
    };
  }

  /**
   * Formas prontas a partir dos traços de área da técnica. Elas entram depois
   * das que já existem, para não apagar um desenho feito à mão. O traço
   * Alvos vira os alvos da área.
   */
  static async #sugerirArea() {
    if (this.item.type !== "tecnica") return;
    const chaves = tracosDaTecnica(this.item.system).map(t => t.chave);
    const novas = sugestaoDosTracos(chaves);
    const alvos = alvosSugeridos({ tracos: chaves });
    if (!novas.length && !alvos) {
      return ui.notifications.info(game.i18n.localize("PYRO.Area.SemSugestao"));
    }
    const arr = this.item.system.toObject().area.formas;
    await this.item.update({
      "system.area.formas": [...arr, ...novas],
      ...(alvos ? { "system.area.alvos": alvos } : {})
    });
  }

  /** Escreve "@variavel" no último campo de medida tocado e salva. */
  static #inserirVariavelArea(event, target) {
    const campo = (this.#ultimaMedida && this.element.querySelector(`[name="${this.#ultimaMedida}"]`))
      ?? this.element.querySelector("[data-medida]");
    if (!campo) return;
    const texto = `@${target.dataset.variavel}`;
    const inicio = campo.selectionStart ?? campo.value.length;
    const fim = campo.selectionEnd ?? campo.value.length;
    campo.value = campo.value.slice(0, inicio) + texto + campo.value.slice(fim);
    campo.dispatchEvent(new globalThis.Event("change", { bubbles: true }));
  }

  /** A habilidade ligou a escala? É o que decide a aba e os campos de custo. */
  #temEscala() {
    return this.item.type === "habilidade" && this.item.system.custoPelaEscala === true;
  }

  /**
   * A aba da escala: as linhas de custo e de escalamento e as opções dos
   * selects.
   */
  #contextoDaEscala() {
    if (!this.#temEscala()) return null;
    const escala = this.item.system.escala;
    /*
     * Os mesmos recursos do bloco de custos: numa ficha, só os que o dono
     * tem. Um recurso já escolhido continua na lista, senão o select
     * mostraria outro e gravaria a troca sozinho no próximo salvamento.
     */
    const recursoOpts = Object.fromEntries(this.#recursosDaHabilidade().map(r => [r.chave, r.label]));
    for (const linha of [...(escala.custos ?? []), ...(escala.manutencao ?? [])]) {
      if (!(linha.recurso in recursoOpts)) recursoOpts[linha.recurso] = nomeDoRecurso(linha.recurso);
    }
    const limite = this.item.actor ? limiteDaEscala(this.item) : undefined;
    return {
      recursoOpts,
      // O limite como ele sai na ficha do dono: uma fórmula com erro vira 0,
      // e é aqui que isso aparece antes de todo uso pedir teste.
      limiteNaFicha: limite === undefined ? null
        : limite === null ? loc("PYRO.Escala.SemLimiteCurto") : String(limite),
      atributoOpts: Object.fromEntries(Object.entries(PYRO.atributos)
        .map(([k, v]) => [k, loc(v.label ?? v)])),
      tipoDanoOpts: {
        "": loc("PYRO.Escala.SemTipo"),
        ...Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, v]) => [k, loc(v.label)]))
      },
      // A curva de cada recurso, para quem escreve a base ver o que ela dá.
      custos: (escala.custos ?? []).map(linha => ({
        sequencia: [1, 2, 3, 4, 5].map(n => custoDaLinha(linha, n)).join(", ")
      })),
      // Só a transformação tem manutenção: o bloco nem aparece na ativável.
      ehForma: this.item.system.transformaComIntencao === true,
      manutencao: (escala.manutencao ?? []).map(linha => ({
        sequencia: [1, 2, 3, 4, 5].map(n => custoDaLinha(linha, n)).join(", ")
      }))
    };
  }

  /* --- Active Effects no item (transferem pro ator dono) ----------------- */

  static #criarEfeito() {
    new ConstrutorEfeitoApp({ documento: this.item }).render(true);
  }
}
