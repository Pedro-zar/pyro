import { campoInventarioAtor } from './inventario-data.mjs';
import { pesoTotal, capacidadeCarga, equipado, maosDisponiveis } from '../inventario-regras.mjs';
import { conjuntoDe, movimentoDoConjunto } from '../armadura.mjs';
/**
 * Data models dos atores (criatura, personagem, NPC): schema e valores
 * derivados — atributos em jogo, recursos, tamanho, carga, defesas e reações.
 */
import { PYRO } from "../config.mjs";
import { formulaPool, juntarDados, calcularFormula, multiplicarDados } from "../dados.mjs";
import { resumoDoCultivo } from "../cultivo-regras.mjs";
import { rotuloCurtoDoCaminho, configDoRecurso, nivelDoRecurso, afinidadesPermitidas } from "./item-data.mjs";
import { sentidosDoAtor } from "../percepcao.mjs";
import { num, dec, str } from "./campos.mjs";

const fields = foundry.data.fields;

/**
 * Recurso com value/max nos nomes que o Foundry entende, pra virar barra de
 * token. O max é recalculado em prepareDerivedData a cada preparação; o campo
 * existe no schema só pra aparecer na lista de atributos rastreáveis.
 */
const recurso = (initial) => new fields.SchemaField({
  value: dec(initial, { min: 0 }),
  max: dec(initial, { min: 0 }),
  // Ajuste manual do máximo (itens mágicos, bênçãos, etc).
  bonus: num(0)
});

/** Um saldo do contador de combate: quanto saiu, e com qual marca. */
const saldoMarcado = () => new fields.SchemaField({
  gastas: num(0, { min: 0 }),
  marca: str("")
});

/** "+3" ou "-2": o sinal deixa claro de que lado o bônus puxa. */
const comSinal = n => (n > 0 ? `+${n}` : String(n));

/** Aceita a chave interna ("grande") ou o rótulo traduzido ("Grande"). */
function chaveTamanho(valor) {
  if (!valor) return null;
  const limpo = PYRO.normalizarTexto(valor);
  if (limpo in PYRO.tamanhos) return limpo;
  for (const [chave, cfg] of Object.entries(PYRO.tamanhos)) {
    if (PYRO.normalizarTexto(game.i18n.localize(cfg.label)) === limpo) return chave;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  Criatura: base compartilhada por personagem e NPC                          */
/* -------------------------------------------------------------------------- */

export class CriaturaData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const atributos = {};
    for (const chave of Object.keys(PYRO.atributos)) {
      atributos[chave] = new fields.SchemaField({
        valor: num(8, { min: 1 }),
        /*
         * Alvo dos efeitos, e não o valor digitado. Assim uma bênção ou uma
         * condição aparece como +X ao lado da base, do mesmo jeito que o
         * aumento de ranque das habilidades, em vez de reescrever o número que
         * o jogador escolheu na criação.
         */
        bonus: num(0)
      });
    }

    return {
      /*
       * Determinação (SRD Atributos). Aceita 0 porque a regra opcional do
       * prólogo começa aí; tudo que a DET governa já cai sozinho no lugar
       * nessa ponta — PV e Estamina somam 0 por VIG, a Força de Vontade
       * máxima vira 0 e a Intenção e o Esforço seguros também.
       */
      inventario: campoInventarioAtor(),
      det: num(1, { min: 0 }),
      tamanho: new fields.StringField({
        required: true, initial: "medio", choices: Object.keys(PYRO.tamanhos)
      }),
      // Passos de tamanho na tabela de categorias: +1 sobe uma categoria,
      // -1 desce. É por aqui que efeitos de aumentar/reduzir devem agir.
      tamanhoMod: num(0),
      tamanhoExato: num(0, { min: 0 }),
      /*
       * Metros somados ao alcance que o tamanho dá. É o alcance do corpo —
       * o braço comprido, a cauda, o tentáculo —, e vale antes da arma em
       * todo ataque, além de esticar a zona em que se acerta sem mira.
       */
      alcanceBonus: num(0),
      /*
       * PV que a criatura recupera a cada turno que passa em combate. É campo
       * do ator para que qualquer fonte (a raça, a magia no alvo, o item
       * vestido) entre pelo mesmo efeito e duas fontes somem.
       */
      regeneracao: num(0, { min: 0 }),
      /*
       * Ações no próprio turno e reações no turno de cada outro combatente
       * (SRD §5). São os máximos, e é neles que os efeitos mexem: somar,
       * multiplicar, substituir, mínimo e máximo, como qualquer outro campo.
       */
      acoesMax: num(6, { min: 0 }),
      reacoesMax: num(2, { min: 0 }),
      /*
       * Quanto de cada saldo já saiu e com qual marca (ver economia.mjs):
       * ações da rodada, reações desde a última recarga, e ações gastas no
       * turno de equipe em andamento. Um gasto com marca velha não conta: é
       * assim que o contador enche quando o turno anda.
       */
      economia: new fields.SchemaField({
        acoes: saldoMarcado(),
        reacoes: saldoMarcado(),
        turno: saldoMarcado()
      }),
      // Quantas mãos a criatura tem para gestos e armas. Efeitos somam ou
      // tiram (membro extra, braço imobilizado).
      maos: num(2, { min: 0 }),
      /*
       * Combinações de runas (Fogo + Vento com Cone): os ajustes de quando
       * duas runas saem juntas com uma forma. Ficam no ator, e não numa das
       * runas, porque pertencem às duas e aparecem nas duas fichas.
       *   ajustes  { porRuna: { idDaRuna: { scalings, tipoDano, subjulgar } },
       *              formaScalings, usaDt, resistencias }
       * Ver ajusteDaFrase em magia.mjs.
       */
      combinacoes: new fields.ArrayField(new fields.SchemaField({
        id: str(""),
        runas: new fields.ArrayField(str("")),
        gesto: str(""),
        ajustes: new fields.ObjectField({ initial: {} })
      })),

      /*
       * Deslocamento: a base sai de AGI/2 em prepareDerivedData, que roda
       * depois dos efeitos — por isso o alvo dos efeitos são estes dois
       * campos, e não a velocidade final. Bônus soma metros (Pressa +3),
       * multiplicador escala (Friagem 0.5, Lentidão 0).
       */
      velocidadeBonus: num(0),
      velocidadeMult: dec(1, { min: 0 }),

      /*
       * Voar e nadar não têm base derivada de atributo: ou a criatura tem, ou
       * não tem. Zero é o normal, e é por isso que a ficha só mostra estes
       * dois quando são diferentes de zero — asas e guelras são exceção, não
       * uma linha vazia na ficha de todo mundo.
       */
      deslocamentoAereo: num(0, { min: 0 }),
      deslocamentoNatacao: num(0, { min: 0 }),

      /*
       * Luz que a própria criatura emite, em metros, para o token acender
       * junto (ver PyroTokenDocument). São dois raios, como os do Foundry:
       * "normal" é onde se enxerga de verdade e "penumbra" é até onde a luz
       * ainda chega, fraca. Ninguém brilha por natureza, então o normal é
       * zero — quem acende é um efeito (a tocha equipada, a magia de luz),
       * e é por isso que os dois são campos de ator e não do item: o efeito
       * some, a luz apaga junto.
       */
      luz: new fields.SchemaField({
        normal: num(0, { min: 0 }),
        penumbra: num(0, { min: 0 })
      }),

      /*
       * Dados a mais nas reações, em dados inteiros: +2 no bloqueio é "mais
       * dois d4". As faces são fixas pelo sistema (d4 bloqueia, d12 esquiva),
       * então o efeito só precisa dizer quantos. Mesmo motivo da velocidade:
       * a fórmula final é derivada, e efeito não alcança campo derivado.
       */
      bloqueioBonus: num(0),
      esquivaBonus: num(0),
      /*
       * Multiplicadores das reações. O dos dados multiplica quantos dados
       * rolam (2d4 ×1,5 vira 3d4); é para onde vai um "Multiplicar" na linha
       * dos dados (ver chaveDaMudanca). O do resultado multiplica o total
       * rolado, arredondado para baixo.
       */
      bloqueioMult: dec(1, { min: 0 }),
      esquivaMult: dec(1, { min: 0 }),
      bloqueioMultResultado: dec(1, { min: 0 }),
      esquivaMultResultado: dec(1, { min: 0 }),

      atributos: new fields.SchemaField(atributos),

      // Cada ponto soma a VIG total ao máximo de PV, após os efeitos de atributo.
      pvPorVigBonus: dec(0),
      estaminaPorVigBonus: dec(0),
      // O mesmo para a Guarda: cada ponto soma a INT ou a AGI total ao máximo.
      guardaPorIntBonus: dec(0),
      guardaPorAgiBonus: dec(0),
      // O que a sobrecarga cobra: de 0 a 10, e o que passa vira exaustão (ver estresse.mjs).
      estresse: num(0, { min: 0, max: 10 }),

      recursos: new fields.SchemaField({
        pv: recurso(56),        // VIG 8 x (6 + DET 1)
        /*
         * A Guarda nasce cheia: sem valor guardado (ficha nova, ou de antes
         * de a Guarda existir), ela vale o máximo que os atributos dão.
         */
        guarda: new fields.SchemaField({
          value: new fields.NumberField({ required: true, nullable: true, initial: null, min: 0 }),
          max: dec(16, { min: 0 }),   // INT 8 + AGI 8
          bonus: num(0)
        }),
        estamina: recurso(24),  // VIG 8 x (2 + DET 1)
        mana: recurso(8),       // SAB 8 x (nível 0 + DET 1)
        energia: recurso(40),   // PRE 8 x (4 + DET 1)
        // Todo personagem começa a jornada com 0 pontos (SRD Atributos): o
        // máximo é DET x 5, mas eles são conquistados em jogo, não dados.
        vontade: recurso(0),
        // Recursos personalizados definidos nas configurações do mundo.
        ...Object.fromEntries(
          Object.keys(PYRO.recursosCustom ?? {}).map(chave => [chave, recurso(0)])
        )
      }),

      // Valores base do personagem; equipamentos equipados somam por cima.
      defesas: new fields.SchemaField({
        categorias: new fields.SchemaField({
          fisico: num(0), energetico: num(0), mental: num(0)
        }),
        tipos: new fields.SchemaField(
          Object.keys(PYRO.tiposDano).reduce((acc, t) => {
            acc[t] = num(0);
            return acc;
          }, {})
        )
      }),

      dinheiro: num(0, { min: 0 }),

      /*
       * Crenças e instintos (SRD §11): três de cada, em campos fixos. São
       * traços de interpretação, e é deles que saem os pontos de Força de
       * Vontade — por isso moram na ficha, e não numa anotação solta.
       */
      crencas: new fields.ArrayField(new fields.StringField({ required: true, initial: "" }),
        { initial: ["", "", ""] }),
      instintos: new fields.ArrayField(new fields.StringField({ required: true, initial: "" }),
        { initial: ["", "", ""] }),

      biografia: new fields.HTMLField(),
      // Campos de mesa: dois fixos e dois de título livre.
      pessoas: new fields.HTMLField(),
      anotacoes: new fields.HTMLField(),
      livre1: new fields.SchemaField({
        titulo: new fields.StringField({ required: true, initial: "" }),
        texto: new fields.HTMLField()
      }),
      livre2: new fields.SchemaField({
        titulo: new fields.StringField({ required: true, initial: "" }),
        texto: new fields.HTMLField()
      })
    };
  }

  /* ---------------------------------------------------------------------- */

  prepareBaseData() {
    super.prepareBaseData();
    // A defesa natural parte de zero em todas as fichas, antes dos efeitos.
    for (const categoria of Object.keys(this.defesas.categorias)) this.defesas.categorias[categoria] = 0;
  }

  /**
   * Tudo o que a ficha calcula a partir da base, dos efeitos e dos itens, em
   * etapas. A ordem importa: o tamanho vem antes dos recursos (o PV por VIG
   * sai dele), os recursos antes dos caminhos (a fórmula dos sentidos usa os
   * mesmos dados), e a carga antes das defesas e das reações (o equipamento
   * vestido soma nas duas).
   */
  prepareDerivedData() {
    // O cultivo vem primeiro: ele soma em atributo, vida, estamina e energia.
    this.cultivo = resumoDoCultivo(this.parent);
    this._prepararAtributos();
    // A armadura vestida entra na Guarda, no movimento e nas defesas.
    this.conjunto = conjuntoDe(this.parent.items);
    const caminhos = this._prepararTamanho();
    const doRecurso = this._prepararRecursos(caminhos);
    this._prepararCaminhos(caminhos, doRecurso);
    this.sobrecargaLimite = this.det * 2; // Intenção segura base (por runa)
    const equipamento = this._prepararCarga();
    this._prepararDefesas(equipamento);
    this._prepararReacoes(equipamento);
  }

  /** Atributos: base mais o que os efeitos somaram. */
  _prepararAtributos() {
    for (const [chave, attr] of Object.entries(this.atributos)) {
      // O que o cultivo deu a este atributo entra junto do que os efeitos somam.
      const doCultivo = this.cultivo?.atributos[chave] ?? 0;
      attr.bonusTotal = (attr.bonus ?? 0) + doCultivo;
      // Piso 1: um efeito negativo forte não derruba o atributo abaixo da
      // primeira linha da Tabela de Dados.
      attr.total = Math.max(1, attr.valor + attr.bonusTotal);
      attr.bonusTexto = comSinal(attr.bonusTotal);
      attr.bonusNegativo = attr.bonusTotal < 0;
      attr.bonusDica = [
        game.i18n.format("PYRO.BonusOrigem.base", { valor: attr.valor }),
        attr.bonus ? game.i18n.format("PYRO.BonusOrigem.efeitos", { valor: comSinal(attr.bonus) }) : null,
        doCultivo ? game.i18n.format("PYRO.BonusOrigem.cultivo", { valor: comSinal(doCultivo) }) : null
      ].filter(Boolean).join(" · ");

      /*
       * A ficha em repouso mostra um número por atributo: o que vale em jogo.
       * O hover troca esse número pela conta que chegou nele, "14 +1", e o
       * clique cai no campo, que continua editando só a base. Sem bônus não
       * há conta a mostrar, e a célula não troca nada no hover.
       */
      attr.totalTexto = String(attr.total);
      attr.mostrarDetalhe = attr.bonusTotal !== 0;
      attr.detalheTexto = `${attr.valor} ${comSinal(attr.bonusTotal)}`;
      attr.classeTotal = attr.bonusNegativo ? "negativo" : attr.bonusTotal > 0 ? "somado" : "";
      attr.dicaTotal = attr.bonusDica;

      attr.pool = formulaPool(attr.total);
    }
  }

  /**
   * Caminhos e tamanho.
   * @returns {Item[]} os caminhos da ficha, na ordem da lista.
   */
  _prepararTamanho() {
    /*
     * O tamanho é resolvido antes dos recursos porque o PV por VIG sai dele:
     * um Enorme tem 14 por VIG onde um Médio tem 7.
     */
    const caminhos = this.parent.items
      .filter(i => i.type === "caminho")
      .sort((x, y) => (x.sort - y.sort) || x.id.localeCompare(y.id));
    // O racial "primeiro" é o criado primeiro, não o primeiro da lista:
    // itens novos nascem com sort 0 e furariam a fila, e adicionar outra raça
    // depois não pode roubar a definição de tamanho.
    const raciais = caminhos.filter(i => i.system.ehRacial)
      .sort((x, y) => (x._stats?.createdTime ?? 0) - (y._stats?.createdTime ?? 0));
    const racial = raciais[0];
    this.raca = racial?.system.raca ?? "humano";
    this.primeiroRacialId = racial?.id ?? null;

    // Efeitos rodam antes daqui, então comparo com o valor salvo: se mudou,
    // foi um efeito sobrepondo o tamanho e ele tem prioridade sobre a raça.
    const sobreposto = this.tamanho !== this._source.tamanho
      ? chaveTamanho(this.tamanho) : null;
    const base = sobreposto ?? racial?.system.tamanho ?? this._source.tamanho;
    const ordem = Object.keys(PYRO.tamanhos);
    let i = ordem.indexOf(base);
    if (i < 0) i = ordem.indexOf("medio");
    this.tamanho = ordem[Math.clamp(i + (this.tamanhoMod ?? 0), 0, ordem.length - 1)];

    /*
     * Número exato de espaços do massivo e do colossal. Só vale enquanto o
     * tamanho continua sendo o que a raça declarou: um efeito que empurra a
     * criatura para outro degrau descarta o número, porque ele descrevia o
     * degrau antigo.
     */
    this.tamanhoExato = (this.tamanho === racial?.system.tamanho)
      ? PYRO.tamanhoExatoNaFaixa(this.tamanho, racial?.system.tamanhoExato)
      : racial ? 0 : PYRO.tamanhoExatoNaFaixa(this.tamanho, this.tamanhoExato);
    this.escalaTamanho = PYRO.escalaTamanho(this.tamanho, this.tamanhoExato);
    // O alcance do corpo: o do tamanho mais o que um efeito acrescentar. A
    // zona de mira livre acompanha, porque ela é quatro vezes este número.
    this.alcanceTamanho = Math.max(0,
      PYRO.alcanceTamanho(this.tamanho, this.tamanhoExato) + (this.alcanceBonus ?? 0));
    this.miraLivre = PYRO.miraLivreDoAlcance(this.alcanceTamanho);
    return caminhos;
  }

  /**
   * Recursos: máximo e recuperação de cada barra, e o estado da vida.
   * @returns {object} o que os caminhos ainda leem: os dados das fórmulas,
   *   as habilidades e quem delas dá cada recurso.
   */
  _prepararRecursos(caminhos) {
    const recursos = this.recursos;
    /*
     * Todo recurso sai de duas fórmulas: o máximo e a recuperação por cena
     * (ver PYRO.recursosBasePadrao). Os dados são os de uma rolagem da ficha,
     * mais a vida por VIG do tamanho e o [NVL] de quem dá o recurso.
     *
     * O Caminho de magia (ou feitiçaria) ainda pode reescrever o máximo da
     * mana (ou da energia) e apontar a habilidade de [NVL], como um recurso de
     * raça. PV, estamina e vontade não têm dono, e vale a fórmula do mundo.
     */
    const daFormula = {
      ...this.parent.getRollData(),
      vidavig: PYRO.vidaPorVigTamanho(this.tamanho, this.tamanhoExato),
      guardaagi: PYRO.guardaPorAgiTamanho(this.tamanho)
    };
    const vig = this.atributos.vig.total;
    /*
     * Uma habilidade também concede recurso, e então é ela a dona: a fórmula
     * e a habilidade de nível saem da aba de recursos dela, como num Caminho
     * (ver configDoRecurso). Um Caminho que concede a mesma barra tem a
     * preferência. Com duas habilidades dando a mesma barra, manda a de nível
     * maior.
     */
    const habilidades = this.parent.items.filter(i => i.type === "habilidade");
    // A habilidade dá a barra como se desse a característica inteira: mana
    // é ser mago, energia é ser feiticeiro (ver temMagia mais abaixo).
    const daHabilidade = chave => habilidades.some(h => (h.system.recursos ?? []).includes(chave));
    const habilidadeDona = chave => habilidades
      .filter(h => (h.system.recursos ?? []).includes(chave))
      .sort((a, b) => (Number(b.system.nivel) || 0) - (Number(a.system.nivel) || 0))[0] ?? null;
    const prepararRecurso = (chave, caminhoDono, { recuperacao = "", porVig = 0, porFora = 0 } = {}) => {
      const rec = recursos[chave];
      const dono = caminhoDono ?? habilidadeDona(chave);
      const dados = { ...daFormula, nvl: nivelDoRecurso(this.parent, dono, chave) };
      /*
       * O "por VIG" dos efeitos e o bônus de máximo somam por fora: a mesa que
       * reescreve a conta do PV não apaga o anel que dá +1 de vida por VIG.
       */
      rec.max = Math.floor(calcularFormula(configDoRecurso(dono, chave).formula, dados))
        + vig * porVig + Math.floor(porFora) + rec.bonus;
      // A recuperação lê o máximo já pronto, para "[MAX]" encher o recurso.
      rec.recuperacao = Math.max(0,
        Math.floor(calcularFormula(recuperacao, { ...dados, max: rec.max })));
    };
    const doSistema = PYRO.recursosBase ?? {};
    // O cultivo fortalece o corpo: +1 de vida ou de estamina por VIG a cada bônus.
    prepararRecurso("pv", null, { recuperacao: doSistema.pv?.recuperacao,
      porVig: this.pvPorVigBonus + (this.cultivo?.bonusVida ?? 0) });
    this._prepararGuarda();
    prepararRecurso("estamina", null, { recuperacao: doSistema.estamina?.recuperacao,
      porVig: this.estaminaPorVigBonus + (this.cultivo?.bonusEstamina ?? 0) });
    prepararRecurso("mana", caminhos.find(c => c.system.usaMagia) ?? null,
      { recuperacao: doSistema.mana?.recuperacao });
    prepararRecurso("energia", caminhos.find(c => c.system.usaFeiticaria) ?? null,
      { recuperacao: doSistema.energia?.recuperacao });
    /*
     * A energia do feiticeiro não sai de fórmula: é 1 por nível de
     * condensação, vezes o que os pilares dão (ver cultivo-regras.mjs). A
     * recuperação continua a da fórmula do mundo.
     */
    if (this.cultivo) recursos.energia.max = this.cultivo.energiaMax + recursos.energia.bonus;
    prepararRecurso("vontade", null, { recuperacao: doSistema.vontade?.recuperacao });

    /*
     * Ensanguentado abaixo da metade da vida, Machucado abaixo de um quarto
     * (SRD Atributos). Por si não fazem nada — são o gancho de que habilidades
     * e a Vontade de Viver precisam, e o que a ficha mostra de estado.
     *
     * O limiar arredonda para cima porque a regra é "menos que": com 30 de
     * vida máxima, Machucado começa abaixo de 8, e não abaixo de 7.
     */
    this.limiaresPv = {
      ensanguentado: Math.ceil(recursos.pv.max / 2),
      machucado: Math.ceil(recursos.pv.max / 4)
    };
    this.ensanguentado = recursos.pv.value > 0 && recursos.pv.value < this.limiaresPv.ensanguentado;
    this.machucado = recursos.pv.value > 0 && recursos.pv.value < this.limiaresPv.machucado;
    this.caido = recursos.pv.value <= 0;

    /*
     * Recurso de raça: o máximo sai de uma fórmula, e quem manda nela é o
     * Caminho que concede o recurso — a configuração do mundo só dá o ponto de
     * partida. [NVL] na fórmula é o nível da habilidade apontada lá.
     */
    for (const [chave, cfg] of Object.entries(PYRO.recursosCustom ?? {})) {
      if (!recursos[chave]) continue;
      const dono = caminhos.find(c => (c.system.recursos ?? []).includes(chave));
      prepararRecurso(chave, dono ?? null, { recuperacao: cfg.recuperacao });
    }
    return { daFormula, habilidades, daHabilidade };
  }

  /** Caminhos: magia, feitiçaria, sentidos, afinidades e a aba própria. */
  _prepararCaminhos(caminhos, { daFormula, habilidades, daHabilidade }) {
    const magicos = caminhos.filter(i => i.system.usaMagia);

    /*
     * Abas condicionais, com fallback pra itens já existentes na ficha. Uma
     * habilidade que dá mana ou energia vale como o Caminho que daria: libera
     * a aba, o tema e tudo o que depende de ser mago ou feiticeiro.
     */
    this.temMagia = magicos.length > 0 || daHabilidade("mana")
      || this.parent.items.some(i => i.type === "runa");
    // Com Caminho de feitiçaria, quem decide é o cultivo: no nível 0 ele
    // ainda não é feiticeiro, e não tem energia, aba nem tema.
    this.temFeiticos = this.cultivo ? this.cultivo.feiticeiro
      : daHabilidade("energia");
    // A lista de feitiços abre depois da energia: o feiticeiro de nível 1 tem
    // a barra e o tema, mas ainda não aprende feitiço nenhum.
    this.temListaDeFeiticos = this.cultivo ? this.cultivo.aprendeFeiticos : this.temFeiticos;
    this.temTecnicas = this.parent.items.some(i =>
      i.type === "tecnica" || (i.type === "habilidade" && i.system.ehPostura)
    );
    // O selo de vocação física vem de técnica própria ou postura. As básicas
    // todo mundo tem, e com elas a ficha de um mago viraria ficha de lutador.
    this.vocacaoFisica = this.parent.items.some(i =>
      (i.type === "tecnica" && !i.system.basica) || (i.type === "habilidade" && i.system.ehPostura)
    );

    // Sentidos espirituais, um por tipo, das habilidades que os concedem
    // (a regra e os porquês vivem em sentidosDoAtor).
    this.sentidos = sentidosDoAtor(this.parent.items, daFormula);


    // Afinidades: união das listas de todos os caminhos mágicos. A lista
    // guarda também o elemento que dá a cor do rótulo na ficha (o primeiro
    // do grupo: Água/Gelo usa a cor de água).
    const els = new Set();
    const rotulos = [];
    const listaAfinidades = [];
    for (const c of magicos) {
      // As que passam das vagas do Caminho, ou que ele ainda não pode ter
      // (uma combinação sem os elementos dela), ficam escritas mas não valem.
      const escritas = c.system.afinidades ?? [];
      const valem = PYRO.afinidadesValidas(escritas, afinidadesPermitidas(this.parent, c));
      for (const af of escritas.filter((af, i) => valem[i])) {
        const cfg = PYRO.afinidades[af.tipo];
        if (af.tipo === "outro") {
          if (af.outro && !rotulos.includes(af.outro)) {
            rotulos.push(af.outro);
            listaAfinidades.push({ label: af.outro, cor: null });
          }
          continue;
        }
        if (!cfg) continue;
        cfg.elementos.forEach(e => els.add(e));
        if (!rotulos.includes(cfg.label)) {
          rotulos.push(cfg.label);
          // A combinação ainda não tem cor própria.
          listaAfinidades.push({ label: cfg.label, cor: cfg.componentes ? null : (cfg.elementos[0] ?? null) });
        }
      }
    }
    this.afinidadesLista = listaAfinidades;
    /*
     * Recursos de raça concedidos pelos caminhos e pelas habilidades
     * (aparecem na ficha e no token). Mana e energia não entram nesta lista:
     * quem as tem é temMagia e temFeiticos.
     */
    const concedidos = new Set();
    for (const fonte of [...caminhos, ...habilidades]) {
      for (const chave of fonte.system.recursos ?? []) {
        if (PYRO.recursosCustom?.[chave]) concedidos.add(chave);
      }
    }
    this.recursosConcedidos = [...concedidos];

    /*
     * Quem tem recurso próprio ganha uma aba dedicada às habilidades dele,
     * venha o recurso de um Caminho ou de uma habilidade. O nome da aba é o
     * de quem a justifica: o Caminho, quando é um só, ou o recurso, quando só
     * uma habilidade o deu.
     */
    const comRecurso = caminhos.filter(c =>
      (c.system.recursos ?? []).some(r => PYRO.recursosCustom?.[r])
    );
    const deHabilidade = [...concedidos].filter(chave => daHabilidade(chave));
    this.caminhosProprios = comRecurso.map(c => c.id);
    this.temAbaCaminho = concedidos.size > 0;
    this.abaCaminhoLabel = comRecurso.length === 1 && !deHabilidade.some(c =>
      !(comRecurso[0].system.recursos ?? []).includes(c))
      ? rotuloCurtoDoCaminho(comRecurso[0])
      : !comRecurso.length && concedidos.size === 1
        ? game.i18n.localize(PYRO.recursosCustom[[...concedidos][0]].label)
        : game.i18n.localize("PYRO.Tabs.caminhoProprio");

    this.afinidadesElementos = [...els];
    this.afinidadesTexto = rotulos.join(", ");
    this.semAfinidade = this.temMagia && magicos.length > 0 && !rotulos.length;
  }

  /**
   * Guarda (SRD 2.6 e 7.5): três parcelas numa barra só, arredondadas para
   * baixo apenas no fim.
   *
   *   INT   INT x (1 + bônus de Guarda por INT). Entra inteira.
   *   AGI   AGI x (guarda por AGI do tamanho + bônus), vezes a eficiência da
   *         categoria do conjunto vestido.
   *   DEF   a DEF das peças vezes o multiplicador da categoria.
   */
  _prepararGuarda() {
    const guarda = this.recursos.guarda;
    const conjunto = this.conjunto;
    const int = this.atributos.int.total * (1 + this.guardaPorIntBonus);
    const agiCheia = this.atributos.agi.total
      * (PYRO.guardaPorAgiTamanho(this.tamanho) + this.guardaPorAgiBonus + (this.cultivo?.bonusGuarda ?? 0));
    const agi = agiCheia * conjunto.eficienciaAgi;
    guarda.parcelas = { int, agi, agiCheia, def: conjunto.guardaDef };
    guarda.max = Math.max(0, Math.floor(int + agi + conjunto.guardaDef) + guarda.bonus);
    guarda.recuperacao = 0;
    // Guarda que ninguém escreveu ainda está cheia (ver o schema).
    if (guarda.value === null) guarda.value = guarda.max;
  }

  /**
   * Deslocamento, carga e o que o equipamento vestido soma.
   * @returns {object} as defesas e os dados de reação do equipamento.
   */
  _prepararCarga() {
    // Metros por ação de Mover, sem meio metro. Bônus entra antes do
    // multiplicador, então "+3m" e "metade" resultam em (base + 3) / 2.
    // A base sai da categoria do conjunto vestido (SRD 5.5).
    this.velocidadeBase = movimentoDoConjunto(this.conjunto.categoria,
      { agi: this.atributos.agi.total, forca: this.atributos.for.total });
    this.velocidade = Math.max(0, Math.floor(
      (this.velocidadeBase + (this.velocidadeBonus ?? 0)) * (this.velocidadeMult ?? 1)
    ));
    this.carga = { max: capacidadeCarga(this.atributos.for.total, this.tamanho, this.escalaTamanho), atual: pesoTotal([...this.parent.items]) };
    this.maosDisponiveis = maosDisponiveis(this.parent);

    /* --- Soma de itens carregados/equipados ------------------------------- */
    const equipBonus = { fisico: 0, energetico: 0, mental: 0 };
    const equipTipos = Object.keys(PYRO.tiposDano).reduce((acc, t) => {
      acc[t] = 0;
      return acc;
    }, {});
    let bloqueioExtra = [];
    let esquivaExtra = [];

    for (const item of this.parent.items) {
      const sys = item.system;
      // O artefato não se veste: não soma defesa nem dado de reação.
      if (item.type === "equipamento" && sys.categoria !== "artefato"
        && equipado(item, [...this.parent.items])) {
        for (const cat of Object.keys(equipBonus)) {
          equipBonus[cat] += sys.defesas?.categorias?.[cat] ?? 0;
        }
        for (const tipo of Object.keys(equipTipos)) {
          equipTipos[tipo] += sys.defesas?.tipos?.[tipo] ?? 0;
        }
        if (sys.bloqueio) bloqueioExtra.push(sys.bloqueio);
        if (sys.esquiva) esquivaExtra.push(sys.esquiva);
      }
    }

    this.carga.bonus = 0;
    // Mochilas oferecem espaço; não aumentam a capacidade física.
    this.sobrepeso = this.carga.atual > this.carga.max;
    /*
     * O dobro do limite é outro patamar. Passar do limite já custa 1 de
     * exaustão (ver sincronizarSobrepeso); daqui em diante o personagem
     * também não sai do lugar nem age — ele está de pé segurando o que
     * carrega, e é só isso que ele faz.
     *
     * O piso de capacidade zero fica de fora: uma ficha sem FOR calculada
     * carrega zero e não está esmagada por nada.
     */
    this.imobilizado = this.carga.max > 0 && this.carga.atual >= this.carga.max * 2;

    /*
     * Voo e natação não passam pelo bônus e pelo multiplicador da velocidade
     * terrestre: uma Lentidão que corta o passo pela metade não corta o voo,
     * que é outro deslocamento. Quem quiser mexer neles mexe no campo.
     *
     * Voo e natação são a exceção: sobrepeso deixa a criatura só em terra
     * (SRD 7.3), e por isso os dois são lidos depois da carga estar fechada.
     */
    this.voando = this.deslocamentoAereo > 0 && !this.sobrepeso;
    this.vooBloqueado = this.deslocamentoAereo > 0 && this.sobrepeso;
    this.temDeslocamentoExtra = this.deslocamentoAereo > 0 || this.deslocamentoNatacao > 0;

    /*
     * Imobilizado não anda nem nada. A velocidade zera porque ela é derivada e
     * renasce da AGI a cada preparo; natação e voo são campos gravados, e por
     * isso são BLOQUEADOS em vez de zerados — apagar o número faria a linha
     * sumir da ficha, e sumir não é a mesma coisa que estar impedido.
     */
    if (this.imobilizado) this.velocidade = 0;
    this.natacaoBloqueada = (this.imobilizado || this.sobrepeso) && this.deslocamentoNatacao > 0;

    /*
     * A penumbra é o raio de fora da luz, então ela nunca fica menor que o da
     * luz normal: quem escreveu só "normal 6" acendeu seis metros de luz, e
     * não seis metros sem borda nenhuma. Acertado aqui, num lugar só, porque
     * o token e a ficha leem daqui.
     */
    this.luz.penumbra = Math.max(this.luz.normal, this.luz.penumbra);
    this.temLuz = this.luz.penumbra > 0;
    return { equipBonus, equipTipos, bloqueioExtra, esquivaExtra };
  }

  /** Defesas totais: base + equipamento. */
  _prepararDefesas({ equipBonus, equipTipos }) {
    const defesas = this.defesas;
    defesas.categoriasTotais = {};
    // A defesa natural é a DET, nas três categorias (SRD 2.6).
    for (const cat of Object.keys(defesas.categorias)) {
      defesas.categoriasTotais[cat] = defesas.categorias[cat] + this.det + equipBonus[cat];
    }
    // Total por tipo = categoria correspondente + defesa do tipo + equipamento (SRD §6).
    defesas.totais = {};
    for (const [tipo, cfg] of Object.entries(PYRO.tiposDano)) {
      defesas.totais[tipo] = defesas.categoriasTotais[cfg.categoria]
        + defesas.tipos[tipo] + equipTipos[tipo];
    }
    /*
     * Por cima do que vale no corpo todo, a Defesa local das peças: só na
     * região que cada uma protege, e só Física e Energética.
     */
    defesas.locais = this.conjunto.locais;
  }

  /**
   * A defesa contra um tipo de dano numa região do corpo: a geral mais a
   * local da região. Sem região, vale a do torso; a Mental não tem região.
   */
  defesaContra(tipo, regiao = PYRO.armadura.regiaoPadrao) {
    const categoria = PYRO.tiposDano[tipo]?.categoria;
    const local = this.defesas.locais?.[regiao]?.[categoria] ?? 0;
    return (this.defesas.totais[tipo] ?? 0) + local;
  }

  /** As defesas de todos os tipos numa região, para quem desconta dano por tipo. */
  defesasNaRegiao(regiao = PYRO.armadura.regiaoPadrao) {
    return Object.fromEntries(Object.keys(PYRO.tiposDano).map(tipo => [tipo, this.defesaContra(tipo, regiao)]));
  }

  /** Fórmulas de reação. */
  _prepararReacoes({ bloqueioExtra, esquivaExtra }) {
    /*
     * Base do sistema + DET mais o que o efeito somar, e o equipamento entra por
     * fora com a fórmula que estiver escrita nele. Bônus negativo tira dados
     * mas para em zero: rolar dado nenhum já é o pior caso.
     */
    const reacao = (cfg, bonus, mult, extras) => multiplicarDados(juntarDados([
      `${Math.max(0, cfg.dados + this.det + (bonus ?? 0))}d${cfg.faces}`,
      ...extras
    ]), mult);
    this.bloqueio = reacao(PYRO.reacoes.bloqueio, this.bloqueioBonus, this.bloqueioMult, bloqueioExtra);
    this.esquiva = reacao(PYRO.reacoes.esquiva, this.esquivaBonus, this.esquivaMult, esquivaExtra);
    /*
     * O botão mostra o multiplicador do resultado junto da fórmula: "3d4
     * ×1,5". Sem ele o jogador veria 3d4 e estranharia o total do card.
     */
    const comFator = (formula, fator) => (Number(fator) === 1 || !Number.isFinite(Number(fator)) ? formula
      : `${formula} ×${Number(fator).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`);
    this.bloqueioTexto = comFator(this.bloqueio, this.bloqueioMultResultado);
    this.esquivaTexto = comFator(this.esquiva, this.esquivaMultResultado);
  }
}

/* -------------------------------------------------------------------------- */

export class PersonagemData extends CriaturaData {}

/**
 * NPC segue exatamente as mesmas regras do personagem: mana, energia e
 * recursos próprios só aparecem quando há um caminho que os conceda.
 */
export class NpcData extends CriaturaData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      // Anotações rápidas de mestre (táticas, gatilhos, tesouro).
      notas: new fields.HTMLField()
    };
  }

}

/**
 * O Grupo: um ator que junta a party numa tela só — peso, vida, exaustão,
 * vontade, DET e caminhos de cada membro, com os botões de passar tempo e de
 * recuperação da mesa. Ele não entra em cena nem rola nada: só guarda quem
 * são os membros, por uuid, e a ficha lê o resto direto de cada um.
 */
export class GrupoData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      membros: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
      notas: new fields.HTMLField()
    };
  }
}
