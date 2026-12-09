import { PYRO } from "../config.mjs";
import { variaveisDoItem } from "../magia.mjs";
import { pintarTema } from "../tema.mjs";
import { caminho, flagsDe, flagsDoSistema, SYSTEM_ID } from "../sistema.mjs";
import { UNIDADE_PADRAO, dadosDePrazo, opcoesDeUnidade, inicioAgora } from "../duracao.mjs";
import { variaveisDeEfeito, nivelDoDono, chaveDaMudanca } from "../regras-efeito.mjs";
import { previaDaLinha, campoInteiro, formatarNumero } from "../previa-efeito.mjs";
import { degrau } from "../dados.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Os alvos de uma categoria; Custo e Perícias são função (ver config.mjs).
 * O ator entra porque a lista de perícias é a da ficha de quem recebe.
 */
const alvosDaCategoria = (categoria, ator = null) => {
  const alvos = PYRO.alvosEfeito[categoria]?.alvos;
  return (typeof alvos === "function" ? alvos(ator) : alvos) ?? {};
};

/**
 * Primeira linha de qualquer efeito novo: somar 1 ao bônus de Força. O alvo
 * sai da própria tabela de alvos, e não escrito à mão, para não apontar para
 * um campo que saiu da lista.
 */
const mudancaPadrao = () => ({
  categoria: "atributos",
  alvo: Object.keys(alvosDaCategoria("atributos"))[0],
  modo: "add",
  valor: "1",
  ordem: 0
});

/** Itens cujo efeito quase sempre é para o alvo, não para quem carrega. */
const TIPOS_DE_USO = ["runa", "feitico", "consumivel"];

/** Tipos que podem receber um efeito preso ("só vale com a katana"). */
const TIPOS_RESTRINGIVEIS = ["arma", "equipamento", "consumivel", "habilidade", "tecnica", "feitico", "runa"];

/**
 * Categorias que não viram change de Active Effect: o que elas descrevem não
 * é um campo do ator, e sim uma rolagem, um custo ou metros de alcance que o
 * sistema lê das flags na hora de usar o item (ver efeitos.mjs).
 */
const CATEGORIAS_EM_FLAG = ["condicao", "dano", "multDano", "custo", "alcance", "periciaBonus", "periciaVantagem"];

/**
 * Prioridade que o sistema sempre deu às mudanças de campo. A ordem escrita
 * na linha desloca a partir daqui, para um efeito antigo (sem ordem) seguir
 * se aplicando exatamente como se aplicava.
 */
const PRIORIDADE_BASE = 20;

/**
 * Ordem escrita na linha. O campo só existe nas categorias que ordenam, então
 * ausente (undefined) mantém a que estava guardada; presente e vazio é zero,
 * que é o que a dica do campo promete — o formulário entrega null no vazio, e
 * um `??` cairia de volta no número anterior.
 */
const ordemDaLinha = (escrita, guardada) =>
  Math.round(Number(escrita === undefined ? guardada : escrita)) || 0;

/** A linha é de perícia (bônus ou vantagem)? As duas guardam a mesma flag. */
const ehCategoriaDePericia = categoria =>
  categoria === "periciaBonus" || categoria === "periciaVantagem";

/** Modos que uma categoria aceita na coluna de modo. */
const modosDaCategoria = categoria => {
  if (categoria === "custo") return PYRO.modosDeCusto;
  if (categoria === "alcance") return PYRO.modosDeAlcance;
  // Perícia só soma: a linha nem mostra a coluna, e o modo fica "add".
  if (ehCategoriaDePericia(categoria)) return { add: PYRO.modosEfeito.add };
  return PYRO.modosEfeito;
};

/**
 * Um número, uma conta ("10 / 4 * 10") ou uma conta com @variáveis que vira
 * número na hora de usar.
 */
const ehMedida = valor => {
  const texto = String(valor ?? "").trim();
  return !!texto && (Number.isFinite(Number(texto)) || texto.includes("@")
    || /^[\d\s+\-*/().]+$/.test(texto));
};

/** "Infinity" é o que a ficha lê de uma duração indefinida: sem prazo. */
const ehInfinito = texto => /^[+-]?infinity$/i.test(String(texto ?? "").trim());

/**
 * Lê um efeito gravado de volta para o estado do construtor — é o caminho da
 * edição. Cada pedaço volta para a linha que o criou: status vira Condição,
 * flag de dano vira linha de Dano, flag de custo vira Custo, e as mudanças de
 * system.changes viram a linha da categoria cujo alvo bate com a chave.
 *
 * O que o construtor não sabe representar não é jogado fora: mudança com
 * chave fora das tabelas e status que não é condição do sistema ficam num
 * bolso à parte, e o gravar os devolve intactos. Assim editar um efeito que
 * alguém ajustou na ficha completa não apaga o ajuste.
 */
export function estadoDeEfeito(efeito) {
  const flags = flagsDe(efeito) ?? {};
  const mudancas = [];
  const avancadas = [];
  const statusPreservados = [];

  for (const status of efeito.statuses ?? []) {
    if (PYRO.condicoes[status]) {
      // Exaustão carrega os níveis na flag; eles voltam como o valor da linha.
      const valor = status === "exausto" ? (Number(flags.exaustao) > 0 ? Number(flags.exaustao) : 1) : "";
      mudancas.push({ categoria: "condicao", alvo: status, modo: "add", valor });
    } else {
      statusPreservados.push(status);
    }
  }
  for (const d of flags.danos ?? []) {
    mudancas.push({
      categoria: "dano", alvo: d.tipo ?? "", modo: "add", valor: d.formula ?? "",
      ordem: Math.round(Number(d.ordem)) || 0
    });
  }
  for (const m of flags.multsDano ?? []) {
    mudancas.push({
      categoria: "multDano", alvo: m.tipo ?? "", modo: "add", valor: m.formula ?? "",
      ordem: Math.round(Number(m.ordem)) || 0
    });
  }
  for (const a of flags.alcances ?? []) {
    mudancas.push({
      categoria: "alcance", alvo: "",
      modo: a.modo === "multiply" ? "multiply" : "add",
      valor: String(a.formula ?? ""),
      ordem: Math.round(Number(a.ordem)) || 0
    });
  }
  for (const c of flags.custos ?? []) {
    mudancas.push({
      categoria: "custo", alvo: c.chave,
      modo: c.modo === "multiply" ? "multiply" : "add", valor: String(c.valor ?? ""),
      ordem: Math.round(Number(c.ordem)) || 0
    });
  }
  for (const p of flags.pericias ?? []) {
    mudancas.push({
      categoria: p.tipo === "vantagem" ? "periciaVantagem" : "periciaBonus",
      alvo: p.nome ?? "", modo: "add", valor: String(p.valor ?? ""), ordem: 0
    });
  }
  for (const ch of efeito.system?.changes ?? []) {
    const chave = ch.key;
    // A lista de alvos pode ser função (Recursos), e `in` numa função não
    // acharia a chave: a linha cairia nas avançadas sem motivo.
    const categoria = Object.keys(PYRO.alvosEfeito).find(k =>
      !CATEGORIAS_EM_FLAG.includes(k) && chave in alvosDaCategoria(k, efeito?.parent?.actor ?? efeito?.parent));
    if (categoria) {
      mudancas.push({
        categoria, alvo: chave, modo: ch.type ?? "add", valor: String(ch.value ?? ""),
        ordem: Number.isFinite(Number(ch.priority))
          ? Math.round(Number(ch.priority) - PRIORIDADE_BASE) || 0 : 0
      });
    } else {
      avancadas.push({ ...ch });
    }
  }

  const prazo = prazoEscrito(efeito);
  const passivo = prazo.valor === "0" || ehInfinito(prazo.valor);

  return {
    nome: efeito.name,
    img: efeito.img,
    prazo: passivo ? "0" : prazo.valor,
    unidade: prazo.unidade,
    passivo,
    deUso: !!flags.deUso,
    aoAcabar: !!flags.aoAcabar,
    alvosItem: (flags.alvosItem ?? []).filter(a => a.id).map(a => a.id),
    alvosTipo: (flags.alvosItem ?? []).filter(a => a.tipo).map(a => a.tipo),
    mudancas,
    avancadas,
    statusPreservados,
    categoria: efeito.disabled ? "inativos" : passivo ? "passivos" : "temporarios"
  };
}

/**
 * Prazo do efeito como ele foi escrito, para reabrir a janela do jeito que ela
 * foi fechada. Efeito montado fora do construtor não tem a flag: aí o prazo é
 * lido da duração nativa, que é o que a ficha padrão do Foundry preenche.
 */
function prazoEscrito(efeito) {
  const flags = flagsDe(efeito) ?? {};
  const formula = flags.prazoFormula;
  if (formula?.formula) {
    return { valor: String(formula.formula), unidade: formula.unidade ?? UNIDADE_PADRAO };
  }
  if (flags.prazo?.valor) {
    return { valor: String(flags.prazo.valor), unidade: flags.prazo.unidade ?? UNIDADE_PADRAO };
  }
  /*
   * A duração do Foundry v14 é um valor e uma unidade. Sem valor ela é
   * indefinida, e a ficha a prepara como infinita: isso é "sem prazo", e não
   * um prazo de Infinity segundos.
   */
  const d = efeito.duration ?? {};
  if (Number.isFinite(d.value) && d.value > 0) {
    if (d.units === "rounds") return { valor: String(d.value), unidade: "rodadas" };
    if (d.units === "turns") return { valor: String(d.value), unidade: "turnos" };
    if (Number.isFinite(d.seconds) && d.seconds > 0) return { valor: String(d.seconds), unidade: "segundos" };
  }
  return { valor: "0", unidade: UNIDADE_PADRAO };
}

/**
 * Criação guiada de Active Effects: em vez de digitar caminhos como
 * "system.atributos.for.bonus", o jogador escolhe categoria e alvo em listas.
 * Depois de criado, o efeito continua editável pela ficha padrão do Foundry.
 */
export class ConstrutorEfeitoApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ documento, categoria = "passivos", efeito = null, ...options } = {}) {
    super(options);
    /** Efeito sendo editado; null quando a janela está criando um novo. */
    this.efeito = efeito;
    this.documento = efeito?.parent ?? documento;
    /*
     * Estado de trabalho do formulário. Fica aqui e não só no DOM porque a
     * janela se re-renderiza a cada linha adicionada ou categoria trocada, e
     * o que já tinha sido digitado precisa sobreviver a isso.
     */
    if (efeito) {
      const estado = estadoDeEfeito(efeito);
      this.categoria = estado.categoria;
      this.nome = estado.nome;
      this.img = estado.img;
      this.prazo = estado.prazo;
      this.unidade = estado.unidade;
      this.passivo = estado.passivo;
      this.deUso = estado.deUso;
      this.aoAcabar = estado.aoAcabar;
      this.alvosItem = estado.alvosItem;
      this.alvosTipo = estado.alvosTipo;
      // Editar um efeito sem linha nenhuma abre sem linha nenhuma: uma linha
      // padrão ali seria salva junto sem ninguém ter pedido.
      this.mudancas = estado.mudancas;
      /* O que veio da ficha completa e o construtor não desenha: volta como está. */
      this.avancadas = estado.avancadas;
      this.statusPreservados = estado.statusPreservados;
      return;
    }
    this.categoria = categoria;
    this.nome = game.i18n.localize("PYRO.Efeitos.Novo");
    this.img = null;
    this.prazo = categoria === "temporarios" ? "1" : "0";
    this.unidade = UNIDADE_PADRAO;
    this.passivo = categoria !== "temporarios";
    this.deUso = documento instanceof Item && TIPOS_DE_USO.includes(documento.type);
    /** Efeito que só acontece quando a transformação acaba (ver PyroActor). */
    this.aoAcabar = false;
    /** Ids dos itens a que o efeito fica preso. Vazio = vale sempre. */
    this.alvosItem = [];
    /** Tipos inteiros presos ("todas as runas"), pelo nome do tipo de item. */
    this.alvosTipo = [];
    this.mudancas = [mudancaPadrao()];
    this.avancadas = [];
    this.statusPreservados = [];
  }

  /** O título diz o que a janela está fazendo: criando ou editando. */
  get title() {
    return this.efeito
      ? game.i18n.format("PYRO.Efeitos.EditarTitulo", { nome: this.efeito.name })
      : game.i18n.localize("PYRO.Efeitos.Construtor");
  }

  static DEFAULT_OPTIONS = {
    id: "pyro-construtor-efeito-{id}",
    classes: ["pyro", "construtor-efeito"],
    tag: "form",
    position: { width: 700, height: "auto" },
    window: { title: "PYRO.Efeitos.Construtor", resizable: true },
    form: { handler: ConstrutorEfeitoApp.#criar, closeOnSubmit: true },
    actions: {
      adicionarMudanca: ConstrutorEfeitoApp.#adicionarMudanca,
      removerMudanca: ConstrutorEfeitoApp.#removerMudanca,
      inserirVariavel: ConstrutorEfeitoApp.#inserirVariavel,
      avancado: ConstrutorEfeitoApp.#avancado
    }
  };

  static PARTS = {
    form: { template: caminho("templates/apps/construtor-efeito.hbs") }
  };

  /* ---------------------------------------------------------------------- */

  /**
   * Variáveis que o card deste item vai publicar. Em magia e runa são os
   * escalonamentos (alcance, raio, dano rolado) mais a Intenção e o mana
   * gastos; nos demais itens, só o que o card já grava nas flags.
   */
  #variaveis() {
    const item = this.#item;
    if (!item) return [];
    if (item.type === "runa") return variaveisDoItem(item);
    return ["danoTotal", "cura"];
  }

  /** O ator dono, seja o efeito criado na ficha dele ou num item dele. */
  get #ator() {
    return this.documento instanceof Actor ? this.documento : this.documento?.actor ?? null;
  }

  /** O item onde o efeito mora, ou null num efeito do próprio ator. */
  get #item() {
    return this.documento instanceof Item ? this.documento : null;
  }

  /**
   * Um efeito de item que vale enquanto o item vale (nem de uso, nem de fim
   * de forma) não tem prazo: ninguém conta o tempo dele, só o do ator. A
   * postura e a transformação ligam e desligam os efeitos delas sozinhas.
   */
  #passivoTravado(deUso = this.deUso, aoAcabar = this.aoAcabar) {
    return !!this.#item && !deUso && !aoAcabar;
  }

  /**
   * As variáveis que as linhas enxergam, para a prévia. Um campo da ficha lê
   * os atributos sem efeitos, e o que o sistema lê na hora de usar (dano,
   * custo, alcance) lê os atributos em jogo: é a mesma conta da aplicação
   * (ver PyroActiveEffect#getReplacementData e efeitos.mjs).
   */
  #dadosDaPrevia() {
    const ator = this.#ator;
    const item = this.#item;
    const daFicha = ator?.getRollData?.() ?? {};
    const varsUso = { ...daFicha, ...variaveisDeEfeito(ator, item) };
    /*
     * O efeito de uso e o de fim de forma chegam como cópia, com os atributos
     * de quem usa já em jogo (ver dadosDoEfeitoAplicado): ali até o campo da
     * ficha lê o atributo com os efeitos.
     */
    const copia = !!item && (this.deUso || this.aoAcabar);
    return {
      varsCampo: copia ? varsUso : { ...daFicha, ...variaveisDeEfeito(ator, item, { naFicha: true }) },
      varsUso,
      doUso: this.#variaveis(),
      ator
    };
  }

  /** A prévia de uma linha, pronta para a coluna. */
  #previa(m, dados = this.#dadosDaPrevia()) {
    return previaDaLinha(m, { ...dados, inteiro: campoInteiro(dados.ator, chaveDaMudanca(m.alvo, m.modo)) });
  }

  /**
   * Os botões de @nvl e dos atributos, com o valor de agora no título. O
   * título mostra os dois números quando os efeitos mexem no atributo: num
   * campo da ficha vale o sem efeitos.
   */
  #variaveisDaFicha() {
    const ator = this.#ator;
    const item = this.#item;
    const lista = [];
    if (item) {
      const nivel = nivelDoDono(item);
      lista.push({ nome: "nvl", titulo: `@nvl = ${nivel}` });
      // Um exemplo do degrau: o número depois do @nvl é o nível que liga.
      lista.push({
        nome: "nvl5",
        titulo: game.i18n.format("PYRO.Efeitos.VariavelDegrau", { valor: degrau(nivel, 5) })
      });
    }
    if (!ator) return lista;
    const semEfeitos = variaveisDeEfeito(ator, null, { naFicha: true });
    const emJogo = variaveisDeEfeito(ator, null);
    for (const chave of Object.keys(PYRO.atributos)) {
      if (semEfeitos[chave] === undefined) continue;
      const titulo = semEfeitos[chave] === emJogo[chave]
        ? `@${chave} = ${formatarNumero(emJogo[chave])}`
        : game.i18n.format("PYRO.Efeitos.VariavelDois", {
          nome: `@${chave}`, emJogo: formatarNumero(emJogo[chave]), semEfeitos: formatarNumero(semEfeitos[chave])
        });
      lista.push({ nome: chave, titulo });
    }
    return lista;
  }

  /**
   * Por que o efeito que está sendo editado vale ou não vale agora. É a
   * primeira pergunta de quem vê um efeito que não soma na ficha.
   */
  #situacao() {
    const efeito = this.efeito;
    if (!efeito) return null;
    const flags = flagsDe(efeito) ?? {};
    const item = efeito.parent?.documentName === "Item" ? efeito.parent : null;
    if (item && flags.deUso) return { texto: game.i18n.localize("PYRO.Efeitos.Situacao.deUso"), classe: "" };
    if (item && flags.aoAcabar) return { texto: game.i18n.localize("PYRO.Efeitos.Situacao.aoAcabar"), classe: "" };
    const motivo = efeito.situacao ?? null;
    return {
      texto: game.i18n.format(`PYRO.Efeitos.Situacao.${motivo ?? "valendo"}`, { nome: item?.name ?? "" }),
      classe: motivo && motivo !== "presoAItem" ? "parado" : "valendo"
    };
  }

  /**
   * Itens que podem receber a restrição, agrupados por tipo. Cada grupo tem a
   * própria marcação: marcar "Runa" prende o efeito a todas as runas, sem
   * precisar caçar uma a uma e sem quebrar quando uma nova for criada.
   *
   * Sem ator não há lista: um item solto no mundo não sabe com o que ele
   * conviveria.
   */
  #itensAlvo() {
    const ator = this.#ator;
    if (!ator) return [];
    const grupos = new Map();
    for (const item of ator.items) {
      if (!TIPOS_RESTRINGIVEIS.includes(item.type)) continue;
      if (!grupos.has(item.type)) grupos.set(item.type, []);
      grupos.get(item.type).push({
        id: item.id,
        nome: item.name,
        marcado: this.alvosItem.includes(item.id)
      });
    }
    // Ordem dos tipos igual à da constante, para a lista não dançar.
    return TIPOS_RESTRINGIVEIS.filter(t => grupos.has(t)).map(tipo => ({
      tipo,
      label: game.i18n.localize(`TYPES.Item.${tipo}`),
      todos: this.alvosTipo.includes(tipo),
      itens: grupos.get(tipo).sort((a, b) => a.nome.localeCompare(b.nome))
    }));
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);

    const categorias = Object.fromEntries(
      Object.entries(PYRO.alvosEfeito).map(([k, v]) => [k, v.label])
    );

    context.categorias = categorias;
    context.modos = PYRO.modosEfeito;
    context.modosDeCusto = PYRO.modosDeCusto;
    context.modosDeAlcance = PYRO.modosDeAlcance;
    context.temporario = this.categoria === "temporarios";
    context.inativo = this.categoria === "inativos";
    // Só itens podem ter efeito de uso: num ator, todo efeito é dele próprio.
    context.podeSerDeUso = this.documento instanceof Item;
    context.deUso = this.deUso ?? false;
    // Só a transformação tem um "acabar": nos outros itens a pergunta não faz
    // sentido, e o efeito é passivo ou de uso como sempre.
    context.podeSerAoAcabar = this.documento?.system?.ehTransformacao === true;
    context.aoAcabar = this.aoAcabar ?? false;
    context.nome = this.nome;
    context.prazo = this.prazo;
    context.unidade = this.unidade;
    context.unidades = opcoesDeUnidade();
    context.passivoTravado = this.#passivoTravado();
    context.passivo = context.passivoTravado || !!this.passivo;
    context.situacao = this.#situacao();
    context.variaveisFicha = this.#variaveisDaFicha();
    context.variaveis = this.#variaveis();
    context.itensAlvo = this.#itensAlvo();
    context.editando = !!this.efeito;
    // Ajustes feitos na ficha completa que o construtor preserva sem desenhar.
    const avancadas = (this.avancadas?.length ?? 0) + (this.statusPreservados?.length ?? 0);
    context.notaAvancadas = avancadas
      ? game.i18n.format("PYRO.Efeitos.AvancadasPreservadas", { n: avancadas })
      : null;
    const dadosDaPrevia = this.#dadosDaPrevia();
    context.mudancas = this.mudancas.map((m, i) => ({
      ...m,
      index: i,
      previa: this.#previa(m, dadosDaPrevia),
      // Condição não tem modo nem valor: só marca o alvo com o status.
      ehCondicao: m.categoria === "condicao",
      // Exceto exaustão, que tem níveis: o valor é quantos.
      ehExausto: m.categoria === "condicao" && m.alvo === "exausto",
      // Dano troca o modo por uma fórmula, e o "alvo" vira o tipo do dano.
      ehDano: m.categoria === "dano",
      ehMultDano: m.categoria === "multDano",
      // Alcance é a categoria em que a ordem manda na conta: soma e
      // multiplicação convivem no mesmo número.
      ehAlcance: m.categoria === "alcance",
      ehAlcanceMult: m.categoria === "alcance" && m.modo === "multiply",
      // Custo tem modo próprio (somar ou multiplicar), e não os cinco das
      // mudanças de campo.
      ehCusto: m.categoria === "custo",
      ehCustoMult: m.categoria === "custo" && m.modo === "multiply",
      // Perícia não tem modo nem ordem: um número com sinal, e acabou.
      ehPericia: ehCategoriaDePericia(m.categoria),
      ehPericiaVantagem: m.categoria === "periciaVantagem",
      semOrdem: m.categoria === "condicao" || ehCategoriaDePericia(m.categoria),
      alvos: this.#alvosDaLinha(m)
    }));
    return context;
  }

  /*
   * O ouvinte de categoria fica aqui, e não em _onRender: a janela mantém o
   * mesmo elemento raiz entre renderizações, então registrar a cada uma delas
   * empilharia cópias e um clique dispararia vários re-renders.
   */
  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    // Trocar a categoria refaz a lista de alvos.
    this.element.addEventListener("change", event => {
      const alvo = event.target;
      if (alvo.matches("[data-campo=categoria]")) {
        const i = Number(alvo.closest("[data-index]").dataset.index);
        this.#capturar();
        this.mudancas[i].categoria = alvo.value;
        this.mudancas[i].alvo = Object.keys(alvosDaCategoria(alvo.value, this.#ator))[0] ?? "";
        /*
         * Custo e Alcance só aceitam somar e multiplicar. Uma linha que vinha
         * de "substituir" ficaria com um modo que a lista nova não tem, e a
         * dica do campo falaria de uma operação que o select não mostra.
         */
        if (!modosDaCategoria(alvo.value)[this.mudancas[i].modo]) {
          this.mudancas[i].modo = "add";
        }
        this.render();
        return;
      }
      /*
       * Trocar entre somar e multiplicar num Custo muda o que o campo espera
       * (um número com sinal ou um fator), então a linha é redesenhada para
       * o exemplo e a dica acompanharem.
       */
      if (alvo.matches("[data-campo=modo]")) {
        this.#capturar();
        this.render();
        return;
      }
      // Passivo esconde o prazo, e os dois checks de destino decidem se o
      // efeito de item pode ter prazo: os três redesenham a janela.
      if (alvo.matches("[name=passivo], [name=deUso], [name=aoAcabar]")) {
        this.#capturar();
        this.render();
        return;
      }
      // Numa condição, trocar o alvo para (ou de) Exausto mostra ou esconde
      // o campo de níveis, então precisa redesenhar a linha.
      if (alvo.matches("select[name$='.alvo']")) {
        const i = Number(alvo.closest("[data-index]").dataset.index);
        this.#capturar();
        const m = this.mudancas[i];
        if (m?.categoria === "condicao") {
          m.alvo = alvo.value;
          if (m.alvo === "exausto" && !(Number(m.valor) > 0)) m.valor = 1;
          this.render();
          return;
        }
        // Outro alvo pode ser um campo inteiro, e a dica da prévia muda.
        this.#atualizarPrevia(i);
      }
    });
    // A prévia acompanha o que se digita, sem redesenhar a janela e tirar o
    // cursor do campo.
    this.element.addEventListener("input", event => {
      const linha = event.target.closest?.(".mudanca-linha[data-index]");
      if (!linha || !event.target.matches("[name$='.valor']")) return;
      this.#capturar();
      this.#atualizarPrevia(Number(linha.dataset.index));
    });
  }

  /**
   * Os alvos da linha, com o que ela já guarda preservado: uma perícia que
   * saiu da ficha some do select, e sem esta rede o próximo salvar trocaria
   * o alvo da linha em silêncio pelo primeiro da lista.
   */
  #alvosDaLinha(m) {
    const alvos = alvosDaCategoria(m.categoria, this.#ator);
    if (m.alvo && !(m.alvo in alvos)) return { [m.alvo]: m.alvo, ...alvos };
    return alvos;
  }

  /** Reescreve a coluna de prévia de uma linha com o que está no formulário. */
  #atualizarPrevia(i) {
    const m = this.mudancas[i];
    const alvo = this.element.querySelector(`.mudanca-linha[data-index="${i}"] [data-previa]`);
    if (!m || !alvo) return;
    const previa = this.#previa(m);
    alvo.textContent = previa.texto;
    alvo.title = previa.dica;
    alvo.classList.toggle("erro", previa.classe === "erro");
    alvo.classList.toggle("espera", previa.classe === "espera");
  }

  _onRender(context, options) {
    super._onRender?.(context, options);

    // O construtor veste o tema do ator: direto, ou via item que ele carrega.
    const doc = this.documento;
    pintarTema(this.element, doc instanceof Actor ? doc : (doc?.actor ?? null));

    // Guarda o último campo de texto tocado, para o botão de variável saber
    // onde escrever (valor de uma mudança ou a duração).
    for (const campo of this.element.querySelectorAll("input[type=text]")) {
      campo.addEventListener("focus", () => { this._ultimoCampo = campo; });
    }
    // Cada render troca os campos: o guardado antes dele já não está na tela.
    if (!this._ultimoCampo?.isConnected) this._ultimoCampo = this.element.querySelector("[name$='.valor']");
  }

  /** Lê o formulário na lista de trabalho (sem gravar nada ainda). */
  #capturar() {
    const dados = foundry.utils.flattenObject(
      new foundry.applications.ux.FormDataExtended(this.element).object
    );
    this.nome = dados.nome ?? this.nome;
    this.prazo = String(dados.prazo ?? this.prazo ?? "0");
    this.unidade = String(dados.unidade ?? this.unidade ?? UNIDADE_PADRAO);
    this.deUso = dados.deUso ?? this.deUso;
    this.aoAcabar = dados.aoAcabar ?? this.aoAcabar;
    // Travado, o check vem desabilitado e não entra no formulário.
    if (dados.passivo !== undefined) this.passivo = !!dados.passivo;
    // Desmarcar o passivo pede um prazo: começa em 1, que é o menor que conta.
    if (!this.passivo && (this.prazo === "0" || this.prazo === "")) this.prazo = "1";
    // Marcações da árvore de alvos, item a item e por tipo inteiro.
    const marcados = (prefixo, chaves) =>
      chaves.filter(c => dados[`${prefixo}.${c}`]);
    const grupos = this.#itensAlvo();
    if (grupos.length) {
      this.alvosTipo = marcados("alvoTipo", grupos.map(g => g.tipo));
      this.alvosItem = marcados("alvoItem", grupos.flatMap(g => g.itens.map(i => i.id)));
    }
    this.mudancas = this.mudancas.map((m, i) => ({
      categoria: dados[`mudanca.${i}.categoria`] ?? m.categoria,
      alvo: dados[`mudanca.${i}.alvo`] ?? m.alvo,
      // O tipo da mudança é texto ("add"), não número.
      modo: String(dados[`mudanca.${i}.modo`] ?? m.modo),
      valor: dados[`mudanca.${i}.valor`] ?? m.valor,
      ordem: ordemDaLinha(dados[`mudanca.${i}.ordem`], m.ordem)
    }));
    return dados;
  }

  static #adicionarMudanca() {
    this.#capturar();
    this.mudancas.push(mudancaPadrao());
    this.render();
  }

  static #removerMudanca(event, target) {
    this.#capturar();
    this.mudancas.splice(Number(target.dataset.index), 1);
    this.render();
  }

  /** Escreve "@variavel" no último campo de texto em que o cursor esteve. */
  static #inserirVariavel(event, target) {
    const campo = this._ultimoCampo?.isConnected
      ? this._ultimoCampo : this.element.querySelector("[name$='.valor']");
    if (!campo) return;
    const texto = `@${target.dataset.variavel}`;
    const inicio = campo.selectionStart ?? campo.value.length;
    const fim = campo.selectionEnd ?? campo.value.length;
    campo.value = campo.value.slice(0, inicio) + texto + campo.value.slice(fim);
    campo.focus();
    campo.setSelectionRange(inicio + texto.length, inicio + texto.length);
    // Escrever pelo código não dispara o "input": sem ele a prévia ficaria
    // mostrando a conta de antes.
    campo.dispatchEvent(new globalThis.Event("input", { bubbles: true }));
    this.#capturar();
  }

  /** Cria o efeito e abre a ficha completa do Foundry pra ajustes finos. */
  static async #avancado() {
    const efeito = await this.#gravar();
    if (efeito) efeito.sheet.render(true);
    this.close();
  }

  static async #criar() {
    await this.#gravar();
  }

  async #gravar() {
    const dados = this.#capturar();
    /*
     * Nenhum dos dois transfere para quem carrega o item: o de uso espera o
     * card do chat, e o de fim de forma espera a forma acabar. Os dois marcados
     * é contradição — um efeito não pode ir para o alvo do card e para o dono
     * quando a transformação cai —, e o de acabar vence porque é o específico.
     */
    const aoAcabar = !!dados.aoAcabar && this.documento?.system?.ehTransformacao === true;
    const deUso = !aoAcabar && !!dados.deUso;

    /*
     * O prazo aceita fórmula ("@intencao * 2"). Número puro vira duração
     * direto; fórmula fica guardada e só é resolvida quando o efeito é
     * aplicado, com as variáveis daquela conjuração. A unidade vale para os
     * dois casos.
     */
    const passivo = this.#passivoTravado(deUso, aoAcabar) || !!this.passivo;
    const textoPrazo = passivo || ehInfinito(this.prazo) ? "" : String(this.prazo ?? "").trim();
    const unidade = PYRO.unidadesDeDuracao[this.unidade] ? this.unidade : UNIDADE_PADRAO;
    const prazoFixo = Number(textoPrazo);
    const prazoEhFormula = textoPrazo !== "" && !Number.isFinite(prazoFixo);

    /*
     * Três destinos diferentes: condição vira status (marcador no token),
     * dano vira uma fórmula guardada nas flags (é rolagem, não alteração de
     * campo) e o resto vira change de Active Effect como sempre.
     */
    const condicoes = this.mudancas.filter(m => m.categoria === "condicao" && m.alvo);
    const danos = this.mudancas
      .filter(m => m.categoria === "dano" && String(m.valor ?? "").trim())
      .map(m => ({
        formula: String(m.valor).trim(), tipo: m.alvo || "",
        ordem: Math.round(Number(m.ordem)) || 0
      }));
    const multsDano = this.mudancas
      .filter(m => m.categoria === "multDano" && String(m.valor ?? "").trim())
      .map(m => ({
        formula: String(m.valor).trim(), tipo: m.alvo || "",
        ordem: Math.round(Number(m.ordem)) || 0
      }));
    /*
     * Alcance é uma medida, não uma rolagem: metros ou uma conta com
     * @variáveis ("@nvl"). Uma fórmula de dado ("2d6") sobreviveria à
     * gravação e não somaria nada na hora de usar — o efeito pareceria salvo
     * e não faria coisa nenhuma, então ela não chega a ser gravada.
     */
    const alcances = this.mudancas
      .filter(m => m.categoria === "alcance" && ehMedida(m.valor))
      .map(m => ({
        formula: String(m.valor).trim(),
        modo: m.modo === "multiply" ? "multiply" : "add",
        ordem: Math.round(Number(m.ordem)) || 0
      }));
    // Custo aceita conta e @variável, como o alcance: resolve na hora de usar.
    const custos = this.mudancas
      .filter(m => m.categoria === "custo" && m.alvo && ehMedida(m.valor))
      .map(m => ({
        chave: m.alvo,
        valor: String(m.valor).trim(),
        modo: m.modo === "multiply" ? "multiply" : "add",
        ordem: Math.round(Number(m.ordem)) || 0
      }));
    /*
     * Perícia também é flag, não change: perícia é item, e quem soma o bônus
     * e as vantagens é cada teste, na hora de rolar (ver ajustesDePericia).
     * O alvo guarda o nome normalizado, que sobrevive à cópia entre fichas.
     */
    const pericias = this.mudancas
      .filter(m => ehCategoriaDePericia(m.categoria) && m.alvo && ehMedida(m.valor))
      .map(m => ({
        nome: m.alvo,
        tipo: m.categoria === "periciaVantagem" ? "vantagem" : "bonus",
        valor: String(m.valor).trim()
      }));
    const mudancas = this.mudancas
      .filter(m => !CATEGORIAS_EM_FLAG.includes(m.categoria) && m.alvo);
    // Níveis de exaustão: o campo numérico da linha Exausto vira a flag que a
    // ficha lê (e que a sobrecarga e o sobrepeso somam). Sem a linha, nada.
    const exausto = condicoes.find(m => m.alvo === "exausto");
    const exaustao = exausto ? Math.max(1, Math.round(Number(exausto.valor) || 1)) : null;

    /*
     * A restrição guarda id e nome no item específico (o id resolve nesta
     * ficha, o nome sobrevive ao efeito ser copiado) e só o tipo no grupo
     * inteiro. Item de um tipo já marcado por inteiro não precisa repetir.
     */
    const ator = this.#ator;
    const alvosItem = [
      ...this.alvosTipo.map(tipo => ({ tipo, nome: game.i18n.localize(`TYPES.Item.${tipo}`) })),
      ...this.alvosItem
        .filter(id => !this.alvosTipo.includes(ator?.items.get(id)?.type))
        .map(id => ({ id, nome: ator?.items.get(id)?.name ?? "" }))
        .filter(a => a.nome)
    ];

    // Sem nome digitado, a primeira condição batiza o efeito e dá o ícone.
    let nome = (dados.nome ?? "").trim();
    const primeira = condicoes.length ? PYRO.condicoes[condicoes[0].alvo] : null;
    if (primeira && (!nome || nome === game.i18n.localize("PYRO.Efeitos.Novo"))) {
      nome = game.i18n.localize(primeira.label);
    }
    if (!nome) nome = game.i18n.localize("PYRO.Efeitos.Novo");

    const efeito = {
      name: nome,
      // Na edição o ícone que o efeito já tem fica; ícone é coisa da ficha
      // completa, e o construtor não o desenha para não o perder.
      img: dados.img || this.img || primeira?.img || "icons/svg/aura.svg",
      /*
       * As flags do PYRO são escritas por inteiro, com vazio explícito: numa
       * edição que removeu o dano, um { danos: [] } de verdade apaga a flag
       * antiga — só espalhar o que existe deixaria o dano removido no ar.
       */
      flags: flagsDoSistema({
        deUso,
        aoAcabar,
        /*
         * Fórmula: o efeito nasce com prazo de 1 na unidade escolhida, só
         * para já ser temporário; o número real entra na cópia aplicada.
         */
        prazoFormula: prazoEhFormula ? { formula: textoPrazo, unidade } : null,
        ...dadosDePrazo(prazoEhFormula ? 1 : Math.max(0, prazoFixo || 0), unidade)
          .flags[SYSTEM_ID],
        danos,
        multsDano,
        custos,
        alcances,
        pericias,
        alvosItem,
        ...(exaustao !== null ? { exaustao } : {})
      }),
      // Status que não é condição do construtor (posto pela ficha completa
      // ou por outro módulo) sobrevive à edição.
      statuses: [...new Set([...condicoes.map(m => m.alvo), ...(this.statusPreservados ?? [])])],
      // As mudanças moram em system.changes do efeito, com o tipo em texto.
      // As avançadas — chaves fora das tabelas do construtor — voltam intactas.
      system: {
        changes: [
          /*
           * O Foundry aplica as mudanças em ordem de prioridade, e 20 é a
           * base que o sistema sempre usou. A ordem da linha desloca a partir
           * dela, mantendo a relação que o jogador escreveu: 0 antes de 1.
           */
          ...mudancas.map(m => ({
            key: m.alvo, type: m.modo, value: String(m.valor ?? ""),
            priority: PRIORIDADE_BASE + m.ordem
          })),
          ...(this.avancadas ?? [])
        ]
      },
      // A duração vai com todos os campos escritos, inclusive os nulos: uma
      // edição pode justamente ser a que tira a duração, e o update do Foundry
      // funde o que recebe em vez de trocar.
      duration: dadosDePrazo(
        prazoEhFormula ? 1 : Math.max(0, prazoFixo || 0), unidade
      ).duration
    };

    if (this.efeito) {
      /*
       * Edição: nem tudo é do construtor. disabled fica como está (a lista
       * da ficha liga e desliga), origin é de quem criou, e transfer só é
       * tocado onde o checkbox de uso existe — num efeito de ator não há
       * checkbox, e não se muda o que não se mostra.
       */
      if (this.documento instanceof Item) efeito.transfer = !deUso && !aoAcabar;
      // Prazo reescrito é prazo que começa agora; o de antes contava da
      // criação do efeito e faria o novo nascer vencido.
      if (this.documento instanceof Actor && efeito.duration.value) efeito.start = inicioAgora();
      await this.efeito.update(efeito);
      return this.efeito;
    }

    efeito.origin = this.documento.uuid;
    efeito.disabled = this.categoria === "inativos";
    efeito.transfer = !deUso && !aoAcabar;
    const criados = await ActiveEffect.implementation.create(efeito, { parent: this.documento });
    return Array.isArray(criados) ? criados[0] : criados;
  }
}
