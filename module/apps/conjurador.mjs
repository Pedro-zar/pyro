/**
 * Conjurador: a magia é montada aqui, na hora, a partir das runas da ficha
 * (SRD 8). Elementos e formas entram com a Intenção de cada um, e os
 * modificadores com quantos usos e em qual forma. Os medidores de círculo,
 * mana, estamina e sobrecarga respondem a cada mudança: o custo e o risco
 * aparecem antes de conjurar, não depois.
 *
 * O ajuste da combinação (a runa com aquela forma, ou duas runas juntas) é
 * aplicado sozinho, e o botão de editar abre a janela dele (ver ajuste.mjs).
 */
import { PYRO } from "../config.mjs";
import {
  calcular, conjurar, previaRuna, emprestaIntencao, temDanoMental, resumoDaFrase, fatorPtBR,
  podeReforcar, rotuloDoReforco, formasDisponiveis, montarFrase, circuloMaximo, itensDaFrase, tipoDanoDaRuna
} from "../magia.mjs";
import { bonusDeDano, operacoesDeAlcance } from "../efeitos.mjs";
import { juntarDados } from "../dados.mjs";
import { pintarTema } from "../tema.mjs";
import { caminho } from "../sistema.mjs";
import { loc } from "../ui.mjs";
import { ndComEstresse } from "../estresse.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class ConjuradorApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} opcoes
   * @param {Actor} opcoes.actor
   * @param {object[]} [opcoes.runas] [{ id, intencao }] já escolhidas.
   * @param {object[]} [opcoes.formas] [{ chave, intencao }] já escolhidas.
   */
  constructor({ actor, runas = [], formas = [], ...options } = {}) {
    super(options);
    this.actor = actor;
    this.estado = { runas, formas, modificadores: [], alvoToque: null };
    /** Recurso que o dano mental desta conjuração drena (SRD §6). */
    this.recursoMental = "mana";
    /** A magia pede resistência? null segue o ajuste ou a runa. */
    this.usaDt = null;
    /** Gastar o recurso de reforço junto da mana (ver PYRO.reforcoDeMagia). */
    this.reforco = false;
    this.rolarDano = true;
    this.nome = "";
  }

  static DEFAULT_OPTIONS = {
    id: "pyro-conjurador-{id}",
    classes: ["pyro", "conjurador"],
    tag: "form",
    position: { width: 900, height: "auto" },
    window: { title: "PYRO.Conjurador.Titulo", resizable: true },
    form: { handler: ConjuradorApp.#aoConjurar, closeOnSubmit: false },
    actions: {
      adicionarRuna: ConjuradorApp.#adicionarRuna,
      adicionarForma: ConjuradorApp.#adicionarForma,
      adicionarModificador: ConjuradorApp.#adicionarModificador,
      remover: ConjuradorApp.#remover,
      subir: ConjuradorApp.#subir,
      descer: ConjuradorApp.#descer,
      limparFrase: ConjuradorApp.#limparFrase,
      editarAjuste: ConjuradorApp.#editarAjuste
    }
  };

  static PARTS = {
    form: { template: caminho("templates/apps/conjurador.hbs") }
  };

  /* ---------------------------------------------------------------------- */

  #frase() {
    return montarFrase(this.actor, this.estado);
  }

  /**
   * A coluna da direita: o que a magia vai produzir, com dados de mesmo tipo
   * numa fórmula só e escalonamentos de mesmo nome numa linha só. É o mesmo
   * resumo que o card do chat publica.
   */
  #previa(calc, usaDt) {
    const vazia = {
      titulo: loc("PYRO.Previa.Magia"), dano: [], linhas: [],
      temAlgo: false, vazio: loc("PYRO.Previa.VaziaMagia")
    };
    if (!calc.porRuna.length) return vazia;
    const itens = itensDaFrase(calc);
    const resumo = resumoDaFrase(calc, {
      bonusDano: this.rolarDano ? bonusDeDano(this.actor, itens) : [],
      opsAlcance: operacoesDeAlcance(this.actor, itens)
    });
    const linhas = resumo.numeros.map(n => ({
      nome: n.nome, texto: String(n.valor), origens: n.origens.join(", ")
    }));
    // Intenção que vira botão de regra no card (Molhado, Friagem, Defesa
    // Física, Condições Mentais): é efeito da magia como qualquer outro.
    for (const regra of resumo.regras) {
      linhas.push({ nome: regra.nome, texto: String(regra.valor), origens: regra.origem });
    }
    if (usaDt) linhas.push({ nome: loc("PYRO.Previa.Dt"), texto: String(calc.dt), origens: "" });
    if (calc.bonusMira) linhas.push({ nome: loc("PYRO.Previa.Mira"), texto: `+${calc.bonusMira}`, origens: "" });
    if (calc.divisorMira > 1) {
      linhas.push({ nome: loc("PYRO.Previa.MiraDividida"), texto: `÷${calc.divisorMira}`, origens: "" });
    }

    /*
     * O dano do mesmo tipo sai numa linha só, mesmo quando os multiplicadores
     * diferem: aí cada fator vira a própria linha de multiplicador.
     */
    const dano = [];
    const porTipo = new Map();
    for (const d of resumo.danos) {
      const g = porTipo.get(d.rotulo) ?? { formulas: [], origens: new Set(), mults: [] };
      g.formulas.push(d.formula);
      for (const o of d.origens) g.origens.add(o);
      if ((d.fator ?? 1) !== 1) g.mults.push({ fator: d.fator, origens: d.origens.join(", ") });
      porTipo.set(d.rotulo, g);
    }
    for (const [rotulo, g] of porTipo) {
      dano.push({ rotulo, texto: juntarDados(g.formulas), origens: [...g.origens].join(", ") });
      for (const m of g.mults) {
        dano.push({ rotulo: loc("PYRO.Previa.MultDano"), texto: `x${fatorPtBR(m.fator)}`, origens: m.origens });
      }
    }
    // Subjulgar não soma no dano: a rolagem dele é comparada com a vida do alvo.
    for (const sub of resumo.subjulgares) {
      dano.push({ rotulo: loc("PYRO.Previa.Subjulgar"), texto: sub.formula, origens: sub.nomeRuna });
      if ((sub.fator ?? 1) !== 1) {
        dano.push({ rotulo: loc("PYRO.Previa.MultDano"), texto: `x${fatorPtBR(sub.fator)}`, origens: sub.nomeRuna });
      }
    }
    return {
      titulo: loc("PYRO.Previa.Magia"), dano, linhas,
      temAlgo: dano.length > 0 || linhas.length > 0, vazio: loc("PYRO.Previa.VaziaMagia")
    };
  }

  /** O texto do ajuste que está valendo, para o jogador saber de onde vêm os números. */
  #textoDoAjuste(frase) {
    const { ajuste } = frase;
    const nomes = frase.runas.map(r => r.item.system.palavra || r.item.name);
    const forma = frase.formas.find(f => f.forma.chave === ajuste.gesto)?.forma.label
      ?? frase.formas[0]?.forma.label ?? "";
    if (!frase.runas.length || !frase.formas.length) return "";
    const combinacao = loc("PYRO.Conjurador.AjusteCom", { runas: nomes.join(" + "), forma });
    return ajuste.origem ? loc("PYRO.Conjurador.AjusteValendo", { combinacao })
      : loc("PYRO.Conjurador.AjustePadrao", { combinacao });
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const mana = actor.system.recursos.mana;
    const estamina = actor.system.recursos.estamina;

    const frase = this.#frase();
    const temReforco = podeReforcar(actor);
    const reforco = temReforco && this.reforco;
    const calc = calcular(actor, frase, { reforco });
    const usaDt = this.usaDt ?? frase.usaDt;
    const disponiveis = formasDisponiveis(actor);
    const maosDisponiveis = actor.system.maosDisponiveis ?? actor.system.maos ?? 2;

    /* --- Fichas da magia montada ----------------------------------------- */
    const fichas = calc.porRuna.map((pr, indice) => {
      const sys = pr.item.system;
      const ehToque = emprestaIntencao(pr);
      const lista = pr.ehForma ? "formas" : "runas";
      const posicao = pr.ehForma
        ? this.estado.formas.findIndex(f => f.chave === pr.forma.chave)
        : this.estado.runas.findIndex(r => r.id === pr.item.id);
      return {
        indice, lista, posicao,
        nome: sys.palavra || pr.item.name,
        tipo: pr.ehForma
          ? loc("PYRO.Conjurador.FormaCirculo", { n: pr.forma.circulo })
          : loc(PYRO.tiposRuna[sys.tipoRuna] ?? ""),
        cor: !pr.ehForma && PYRO.elementos[sys.subtipo] ? sys.subtipo : null,
        intencao: pr.intencao,
        // O Toque empresta Intenção: a runa reforçada produz como se tivesse mais.
        emprestada: pr.intencaoEfetiva - pr.intencao,
        custo: pr.custo,
        nCusto: pr.nCusto,
        excesso: pr.excesso,
        limiteTexto: loc("PYRO.Conjurador.LimiteRuna", { n: pr.limite }),
        previa: previaRuna(pr),
        ehToque,
        alvosToque: !ehToque ? null : calc.porRuna
          .filter(outra => !outra.ehForma)
          .map(outra => ({
            id: outra.item.id,
            nome: outra.item.system.palavra || outra.item.name,
            ativo: outra.item.id === this.estado.alvoToque
          }))
      };
    });

    /* --- Modificadores escolhidos ---------------------------------------- */
    const formasNaFrase = frase.formas.map(f => ({ chave: f.forma.chave, nome: f.forma.label }));
    const tiposFisicos = Object.fromEntries(Object.entries(PYRO.tiposDano)
      .filter(([, v]) => v.categoria === "fisico").map(([k, v]) => [k, loc(v.label)]));
    const modificadores = this.estado.modificadores.map((m, posicao) => {
      const cfg = PYRO.modificadoresMagia[m.chave];
      return {
        posicao,
        nome: loc(cfg?.label ?? m.chave),
        dica: cfg?.dica ? loc(cfg.dica) : "",
        usos: m.usos,
        formas: formasNaFrase.map(f => ({ ...f, ativo: f.chave === (m.forma || formasNaFrase[0]?.chave) })),
        // Só pergunta o tipo quando o modificador não traz o dele.
        trocaTipo: cfg?.regra === "trocaTipo" && !cfg.tipo,
        tipos: Object.entries(tiposFisicos).map(([k, v]) => ({ chave: k, nome: v, ativo: k === m.tipo }))
      };
    });

    /* --- O que ainda dá para pôr na magia -------------------------------- */
    const naFrase = new Set(this.estado.runas.map(r => r.id));
    const formasUsadas = new Set(this.estado.formas.map(f => f.chave));
    // O máximo de quem já está na magia, ou o da DET quando ainda não há runa.
    const max = circuloMaximo(actor, frase.runas.map(r => r.item));
    const elementos = actor.items
      .filter(i => i.type === "runa" && i.system.tipoRuna === "elemento")
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
      .map(runa => ({
        id: runa.id,
        nome: runa.system.palavra || runa.name,
        cor: PYRO.elementos[runa.system.subtipo] ? runa.system.subtipo : null,
        usada: naFrase.has(runa.id),
        nivel: runa.system.progresso?.nivel ?? 0
      }));
    const formas = Object.values(disponiveis)
      .sort((a, b) => a.circulo - b.circulo || a.label.localeCompare(b.label))
      .map(f => ({
        chave: f.chave,
        nome: f.label,
        circulo: f.circulo,
        usada: formasUsadas.has(f.chave),
        // Forma que estoura o círculo ou as mãos não entra: o título diz por quê.
        alta: calc.circulo + f.circulo > max,
        semMaos: calc.maos + (f.maos ?? 1) > maosDisponiveis
      }));
    /*
     * Modificador de troca de tipo só aparece quando troca alguma coisa: a
     * magia precisa ter um elemento de dano físico diferente do tipo dele, e
     * nenhuma outra troca já posta (só a primeira vale). Oferecer Lâmina
     * numa magia de fogo seria cobrar um círculo por nada.
     */
    const fisicos = calc.porRuna.filter(pr => !pr.ehForma)
      .map(pr => tipoDanoDaRuna({ ...pr, tipoSobreposto: "" }))
      .filter(tipo => PYRO.tiposDano[tipo]?.categoria === "fisico");
    const jaTroca = this.estado.modificadores
      .some(m => PYRO.modificadoresMagia[m.chave]?.regra === "trocaTipo");
    const trocaAlgo = cfg => cfg.regra !== "trocaTipo"
      || (!jaTroca && (cfg.tipo ? fisicos.some(t => t !== cfg.tipo) : fisicos.length > 0));
    const listaDeModificadores = Object.entries(PYRO.modificadoresMagia)
      .filter(([, cfg]) => trocaAlgo(cfg)).map(([chave, cfg]) => ({
      chave,
      nome: loc(cfg.label),
      dica: cfg.dica ? loc(cfg.dica) : "",
      alto: calc.circulo + 1 > max,
      semForma: !formasNaFrase.length
    }));

    /* --- Medidores -------------------------------------------------------- */
    const faltaMana = calc.custoTotal > mana.value;
    const excedeMaos = calc.maos > maosDisponiveis;
    const recursoReforco = actor.system.recursos[PYRO.reforcoDeMagia.recurso] ?? { value: 0, max: 0 };
    const faltaReforco = calc.custoReforco > recursoReforco.value;
    const podeConjurar = calc.temElemento && calc.temForma && !calc.excedeCirculo
      && !faltaMana && !excedeMaos && !faltaReforco;
    this._podeConjurar = podeConjurar;
    const pct = (valor, maximo) => (maximo > 0 ? Math.clamp((valor / maximo) * 100, 0, 100) : 0);

    Object.assign(context, {
      actor,
      previa: this.#previa(calc, usaDt),
      fichas,
      modificadores,
      temFrase: fichas.length > 0 || modificadores.length > 0,
      elementos,
      formas,
      listaDeModificadores,
      semRunas: !elementos.length,

      circulo: calc.circulo,
      circuloMax: calc.circuloMax,
      excedeCirculo: calc.excedeCirculo,
      circuloTexto: loc("PYRO.Conjurador.Circulo", { n: calc.circulo, max: calc.circuloMax }),

      ajusteTexto: this.#textoDoAjuste(frase),
      podeAjustar: frase.runas.length > 0 && frase.formas.length > 0,

      custoTotal: calc.custoTotal,
      manaAtual: mana.value,
      pctUsada: pct(mana.value, mana.max),
      pctCusto: pct(calc.custoTotal, mana.max),
      faltaMana,
      acoesTexto: loc("PYRO.Conjurador.Acoes", { n: calc.acoes }),
      restanteTexto: loc("PYRO.Conjurador.Restante", { n: mana.value - calc.custoTotal }),
      // Faltar estamina não impede a magia: o resto sai da vida, e o aviso diz quanto.
      custoEstamina: calc.custoEstamina,
      estaminaAtual: estamina.value,
      pctEstaminaUsada: pct(estamina.value, estamina.max),
      pctEstaminaCusto: pct(calc.custoEstamina, estamina.max),
      faltaEstamina: calc.custoEstamina > estamina.value,
      estaminaTexto: calc.custoEstamina > estamina.value
        ? loc("PYRO.Conjurador.EstaminaEVida",
          { n: calc.custoEstamina, pv: calc.custoEstamina - Math.max(0, estamina.value) })
        : loc("PYRO.Conjurador.RestaEstamina", { n: estamina.value - calc.custoEstamina }),

      temReforco,
      reforco,
      reforcoRotulo: loc("PYRO.Conjurador.Reforco", { recurso: rotuloDoReforco(), fator: PYRO.reforcoDeMagia.fator }),
      reforcoNome: rotuloDoReforco(),
      reforcoGastoRotulo: loc("PYRO.Conjurador.GastoReforco", { recurso: rotuloDoReforco() }),
      custoReforco: calc.custoReforco,
      reforcoAtual: recursoReforco.value,
      pctReforcoUsado: pct(recursoReforco.value, recursoReforco.max),
      pctReforcoCusto: pct(calc.custoReforco, recursoReforco.max),
      faltaReforco,
      faltaReforcoTexto: loc("PYRO.Conjurador.ReforcoInsuficiente", { recurso: rotuloDoReforco() }),

      sobrecarga: calc.sobrecarga,
      sobrecargaTexto: calc.sobrecarga > 0
        ? loc("PYRO.Conjurador.SobrecargaN", { nivel: calc.sobrecarga, nd: ndComEstresse(this.actor, calc.nd) }) : "",
      dtTexto: usaDt ? loc("PYRO.Magia.DT", { valor: calc.dt }) : "",
      limiteBase: actor.system.sobrecargaLimite,

      faltaElemento: calc.porRuna.length > 0 && !calc.temElemento,
      faltaForma: calc.porRuna.length > 0 && !calc.temForma,
      excedeMaos,
      maosTexto: calc.maos > 0 ? loc("PYRO.Conjurador.Maos", { usadas: calc.maos, total: maosDisponiveis }) : "",
      podeConjurar,
      // Dano mental não tira Vida: quem conjura escolhe de qual recurso ele sai.
      pedeRecursoMental: temDanoMental(calc.porRuna),
      usaDt,
      recursosMentais: Object.fromEntries(Object.entries(PYRO.recursosDrenaveis())
        .map(([k, label]) => [k, loc(label)])),
      recursoMental: this.recursoMental,
      rolarDano: this.rolarDano,
      nome: this.nome
    });
    return context;
  }

  /* ---------------------------------------------------------------------- */
  /*  Montagem da magia                                                     */
  /* ---------------------------------------------------------------------- */

  /** Guarda o que está nos campos antes de redesenhar. */
  #capturarCampos() {
    const form = this.element;
    if (!form) return;
    this.nome = form.querySelector("[name=nome]")?.value ?? this.nome;
    const toque = form.querySelector("[name=alvoToque]");
    if (toque) this.estado.alvoToque = toque.value;
    for (const select of form.querySelectorAll("[name^='modForma.']")) {
      const m = this.estado.modificadores[Number(select.name.split(".")[1])];
      if (m) m.forma = select.value;
    }
    for (const select of form.querySelectorAll("[name^='modTipo.']")) {
      const m = this.estado.modificadores[Number(select.name.split(".")[1])];
      if (m) m.tipo = select.value;
    }
    this.recursoMental = form.querySelector("[name=recursoMental]")?.value ?? this.recursoMental;
    const dt = form.querySelector("[name=usaDt]");
    if (dt) this.usaDt = dt.checked;
    this.reforco = form.querySelector("[name=reforco]")?.checked ?? this.reforco;
    this.rolarDano = form.querySelector("[name=rolarDano]")?.checked ?? this.rolarDano;
  }

  static #adicionarRuna(event, target) {
    this.#capturarCampos();
    const id = target.dataset.id;
    if (this.estado.runas.some(r => r.id === id)) return;
    this.estado.runas.push({ id, intencao: 1 });
    this.render();
  }

  static #adicionarForma(event, target) {
    this.#capturarCampos();
    const chave = target.dataset.chave;
    if (this.estado.formas.some(f => f.chave === chave)) return;
    this.estado.formas.push({ chave, intencao: 1 });
    this.render();
  }

  /**
   * Um modificador entra na primeira forma da magia. Clicar de novo soma um
   * uso, e o select da linha muda a forma em que ele vale.
   */
  static #adicionarModificador(event, target) {
    this.#capturarCampos();
    const chave = target.dataset.chave;
    const forma = this.estado.formas[0]?.chave;
    if (!forma) return;
    const existente = this.estado.modificadores.find(m => m.chave === chave && (m.forma || forma) === forma);
    if (existente) existente.usos += 1;
    else this.estado.modificadores.push({ chave, usos: 1, forma, tipo: "" });
    this.render();
  }

  static #remover(event, target) {
    this.#capturarCampos();
    const lista = this.estado[target.dataset.lista];
    lista?.splice(Number(target.dataset.posicao), 1);
    // Modificador de uma forma que saiu passa para a primeira que sobrou.
    const formas = this.estado.formas.map(f => f.chave);
    for (const m of this.estado.modificadores) if (!formas.includes(m.forma)) m.forma = formas[0] ?? "";
    if (!formas.length) this.estado.modificadores = [];
    this.render();
  }

  /** Intenção da runa ou da forma, ou usos do modificador. */
  static #subir(event, target) {
    this.#capturarCampos();
    const item = this.estado[target.dataset.lista]?.[Number(target.dataset.posicao)];
    if (!item) return;
    if (target.dataset.lista === "modificadores") item.usos += 1;
    else item.intencao += 1;
    this.render();
  }

  static #descer(event, target) {
    this.#capturarCampos();
    const lista = target.dataset.lista;
    const item = this.estado[lista]?.[Number(target.dataset.posicao)];
    if (!item) return;
    if (lista === "modificadores") {
      item.usos -= 1;
      if (item.usos <= 0) this.estado.modificadores.splice(Number(target.dataset.posicao), 1);
    } else if (item.intencao > 1) item.intencao -= 1;
    this.render();
  }

  static #limparFrase() {
    this.#capturarCampos();
    this.estado = { runas: [], formas: [], modificadores: [], alvoToque: null };
    this.render();
  }

  /**
   * Abre o ajuste da combinação montada: a runa com a primeira forma, ou a
   * combinação das runas no ator. Fechar a janela de ajuste redesenha esta.
   */
  static async #editarAjuste() {
    this.#capturarCampos();
    const frase = this.#frase();
    if (!frase.runas.length || !frase.formas.length) return;
    const { abrirAjuste } = await import("./ajuste.mjs");
    const gesto = frase.ajuste.gesto ?? frase.formas[0].forma.chave;
    return abrirAjuste(this.actor, {
      runas: frase.runas.map(r => r.item),
      gesto,
      aoSalvar: () => this.render()
    });
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    pintarTema(this.element, this.actor ?? null);
    const form = this.element;
    if (form.querySelector("[name=nome]") && this.nome) form.querySelector("[name=nome]").value = this.nome;
    // Selects e caixas que mudam a conta redesenham na hora.
    for (const campo of form.querySelectorAll("[data-redesenha]")) {
      campo.addEventListener("change", () => {
        this.#capturarCampos();
        this.render();
      });
    }
  }

  static async #aoConjurar() {
    this.#capturarCampos();
    const frase = this.#frase();
    const saiu = await conjurar(this.actor, frase, {
      nome: this.nome?.trim() || null,
      rolarDano: this.rolarDano,
      recursoMental: this.recursoMental,
      usaDt: this.usaDt ?? frase.usaDt,
      reforco: this.reforco
    });
    // Faltou algo: a janela fica com a magia montada.
    if (saiu === false || !saiu) return;
    return this.close();
  }
}
