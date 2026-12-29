import { campoInventario, camposPontos } from './inventario-data.mjs';
/**
 * Data models dos itens (arma, equipamento, consumível, habilidade, técnica,
 * feitiço, runa, magia, caminho) e a contabilidade de XP das habilidades por
 * Caminho.
 */
import { PYRO } from "../config.mjs";
import { pontosDaTecnica } from "../tecnica.mjs";
import { num, dec, str, nivelPorUso } from "./campos.mjs";

const fields = foundry.data.fields;

class BaseItemData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return { descricao: new fields.HTMLField() };
  }
}

/* ---------------------- Vínculo habilidade <-> caminho --------------------- */

/**
 * A regra de progressão que vale, entre as habilidades do personagem que o
 * filtro aceita.
 *
 * Quando mais de uma habilidade dispara regras diferentes, vale a que vem
 * antes na lista de configuração, e não a que estiver antes na ficha: a ordem
 * dos itens muda com arraste e criação, a da lista o mestre controla.
 */
function melhorProgressao(actor, aceita) {
  const indice = PYRO.progressaoPorNome;
  if (!actor || !indice?.size) return null;

  let escolhida = null;
  for (const item of actor.items) {
    if (item.type !== "habilidade") continue;
    const regra = indice.get(PYRO.normalizarTexto(item.name));
    if (!regra || !aceita(regra, item)) continue;
    if (regra.posicao === 0) return regra;
    if (!escolhida || regra.posicao < escolhida.posicao) escolhida = regra;
  }
  return escolhida;
}

/**
 * Curva de um Caminho: qual regra de progressão ele está usando.
 *
 * A regra é disparada pelo nome de uma habilidade, e a varredura inclui a
 * habilidade base de propósito: é ela que costuma carregar o traço do Caminho.
 * Regra presa ao Caminho só vale para o Caminho da própria habilidade; regra
 * solta vale para todos os Caminhos do personagem, venha ela de onde vier.
 *
 * Quando nada bate, vale o custo cheio do ranque.
 */
export function progressaoDoCaminho(actor, caminho) {
  return melhorProgressao(actor, (regra, item) =>
    !regra.soDoCaminho || (!!caminho && item.system.caminho === caminho))
    ?? PYRO.progressaoPadrao;
}

/**
 * A regra solta que o personagem carrega — a que não está presa ao Caminho de
 * origem. É ela que barateia um Caminho novo, que não pertence a Caminho
 * nenhum e por isso não teria regra de onde puxar.
 */
export function progressaoGlobal(actor) {
  return melhorProgressao(actor, regra => !regra.soDoCaminho) ?? PYRO.progressaoPadrao;
}

/**
 * Custo de um Caminho novo já com a regra solta do personagem (SRD §2).
 * @param {number} quantos Caminhos que ele já tem.
 */
export function custoDeCaminhoNovo(actor, quantos) {
  const base = PYRO.custoDoCaminhoNovo(quantos);
  const mult = Number(progressaoGlobal(actor).multiplicador);
  return Math.ceil(base * (Number.isFinite(mult) ? mult : 1));
}

/**
 * Como um Caminho (ou uma habilidade) calcula um recurso que concede: a
 * fórmula escrita nele, ou a padrão do mundo enquanto ninguém a reescreveu, e
 * a habilidade que dá o nível para a fórmula.
 */
export function configDoRecurso(caminho, chave) {
  const gravado = (caminho?.system?.recursosConfig ?? []).find(r => r.chave === chave);
  const padrao = PYRO.recursosCustom?.[chave]?.formula
    ?? PYRO.recursosBase?.[chave]?.formula ?? "";
  return {
    formula: gravado?.formula?.trim() || padrao,
    habilidadeId: gravado?.habilidadeId ?? "",
    // A fórmula é a do mundo, ou esta ficha reescreveu a dela?
    propria: !!gravado?.formula?.trim()
  };
}

/**
 * Nível que alimenta [NVL] na fórmula de um recurso: o da habilidade
 * escolhida, ou, quando ninguém escolheu, o da habilidade base do Caminho (a
 * mana do SRD sobe com a Conjuração Divina, base do Caminho mágico). Quando
 * quem concede é uma habilidade, sem escolha vale o nível dela mesma.
 */
export function nivelDoRecurso(actor, caminho, chave) {
  const { habilidadeId } = configDoRecurso(caminho, chave);
  const habilidade = habilidadeId ? actor?.items?.get(habilidadeId)
    : caminho?.type === "habilidade" ? caminho : habilidadeBase(actor, caminho);
  return Number(habilidade?.system?.nivel) || 0;
}

/** A habilidade base do Caminho na ficha (a Conjuração Divina do mago). */
export function habilidadeBase(actor, caminho) {
  if (!caminho) return null;
  return actor?.items?.find(i => i.type === "habilidade" && i.system.ehBase
    && i.system.caminho === caminho.id) ?? null;
}

/**
 * Quantas afinidades o Caminho mágico tem (SRD 3.3): uma, e mais uma nos
 * níveis 5, 10 e 15 da habilidade base. Cada vaga é um elemento novo ou uma
 * combinação dos que o mago já tem (ver PYRO.afinidadesValidas). Fora de uma
 * ficha não há nível para ler, e a lista fica livre.
 */
export function afinidadesPermitidas(actor, caminho) {
  if (!actor) return Infinity;
  const nivel = Number(habilidadeBase(actor, caminho)?.system?.nivel) || 0;
  return 1 + Math.floor(Math.min(15, Math.max(0, nivel)) / 5);
}

/**
 * Custo em XP de uma habilidade (SRD §3): o custo do ranque na curva do mundo,
 * vezes o multiplicador da regra do Caminho. A habilidade base vem junto do
 * Caminho e não custa nada.
 */
export function custoDaHabilidade(sys, progressao = null) {
  if (sys?.ehBase) return 0;
  return PYRO.custoDoRanque(sys?.ranque ?? 1, progressao?.multiplicador ?? 1);
}

/* ---------------------------- Arma ---------------------------------------- */

export class ArmaData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      // Cada entrada é uma rolagem de dano com seu tipo. Aceita atributos
      // como bônus: "2d8 + @des" (ver Actor#getRollData).
      danos: new fields.ArrayField(new fields.SchemaField({
        formula: str("2d6"),
        tipo: str("impacto")
      }), { initial: [{ formula: "2d6", tipo: "impacto" }] }),
      usaMunicao: new fields.BooleanField({ initial: false }),
      /*
       * Classe da arma (espadas, lanças), da lista que o mestre configura
       * (PYRO.classesArma). É o que a especificidade Tipo das técnicas exige.
       * Sem choices: vazio é arma sem classe, e uma classe apagada da lista
       * não pode invalidar a arma que já a tinha.
       */
      classe: str(""),
      // Arma de arremesso: é uma família da especificidade (SRD 9.3).
      arremesso: new fields.BooleanField({ initial: false }),
      /*
       * Ignora Guarda (SRD 7.6): o dano que sobra das defesas e da reação vai
       * direto para a Vida do alvo, e a Guarda dele fica como estava.
       */
      ignoraGuarda: new fields.BooleanField({ initial: false }),
      // Ações de recarga depois de cada disparo (bestas). Só anotado: a
      // recarga é paga à parte, pelo jogador.
      recarga: num(0, { min: 0 }),
      /*
       * Ataque desarmado: soco, chute, mordida. É uma arma como as outras na
       * ficha — a marca existe para as técnicas poderem exigir "só desarmado"
       * na especificidade, sem o sistema ter que adivinhar pelo nome.
       */
      desarmado: new fields.BooleanField({ initial: false }),
      /*
       * Qual recurso o dano mental desta arma drena (SRD §6). Fica aqui, e não
       * na hora de aplicar no chat, porque é característica do golpe: uma lâmina
       * que suga fôlego suga fôlego de quem quer que ela acerte.
       * Sem choices: os recursos próprios do mundo são configuráveis.
       */
      recursoMental: str("mana"),
      /*
       * Tamanho da arma, não de quem a empunha: uma clava de gigante continua
       * sendo de gigante na mão de quem a roubou. Médio é o padrão e vale ×1,
       * então arma antiga e item de compêndio nascem sem multiplicador — é
       * característica a mais, não regra nova para todo mundo.
       */
      tamanho: str("medio", { choices: Object.keys(PYRO.tamanhos) }),
      tamanhoExato: num(0, { min: 0 }),
      acoes: num(2, { min: 1 }),
      maos: num(1, { min: 1, max: 2 }),
      // Alcance menor: até aqui o tiro é normal. Além dele, e até o máximo,
      // o teste de mira recebe desvantagem (SRD §5). 0 = corpo a corpo.
      alcanceMenor: num(0, { min: 0 }),
      alcanceMaximo: num(0, { min: 0 }),
      inventario: campoInventario(),
      peso: dec(0, { min: 0 }),
      custo: num(0, { min: 0 }),
      quantidade: num(1, { min: 0 })
    };
  }
}

/* ---------------------------- Equipamento ---------------------------------- */

export class EquipamentoData extends BaseItemData {
  static defineSchema() {
    const tipos = Object.keys(PYRO.tiposDano).reduce((acc, t) => {
      acc[t] = num(0);
      return acc;
    }, {});
    return {
      ...super.defineSchema(),
      // Sabor do equipamento: separa a lista do inventário e libera os campos
      // próprios de mochila e de item arcano.
      categoria: str("equipamento", { choices: Object.keys(PYRO.categoriasEquipamento) }),
      parte: str("peitoral", { choices: Object.keys(PYRO.partesCorpo) }),
      equipado: new fields.BooleanField({ initial: false }),
      maos: num(1, { min: 1, max: 2 }),
      // Campo legado: não concede capacidade no inventário por grades.
      cargaBonus: num(0, { min: 0 }),
      // Item arcano: abate mana de tudo que gasta mana, enquanto equipado.
      reducaoMana: num(0, { min: 0 }),
      // Bônus de defesa por categoria E por tipo específico.
      defesas: new fields.SchemaField({
        categorias: new fields.SchemaField({
          fisico: num(0), energetico: num(0), mental: num(0)
        }),
        tipos: new fields.SchemaField(tipos)
      }),
      /*
       * Armadura (ver armadura.mjs). As defesas de cima são a Defesa geral,
       * que vale no corpo todo; a local só vale na região da peça.
       */
      defesaLocal: new fields.SchemaField({ fisico: num(0), energetico: num(0) }),
      armadura: new fields.SchemaField({
        // Chave de PYRO.armadura.tipos; vazio é peça que não é armadura.
        tipo: str(""),
        // Peso de armadura escrito à mão. Vazio, sai do tipo.
        peso: new fields.NumberField({ required: true, nullable: true, initial: null, min: 0 })
      }),
      // Dados extras somados às reações: "1d4" no bloqueio, "1d12" na esquiva.
      bloqueio: str(""),
      esquiva: str(""),
      /*
       * Pilha: o peso escrito vale uma vez só, seja qual for a quantidade —
       * um molho de chaves, um cinto de frascos, uma aljava. É a mesma ideia
       * da munição, aberta para qualquer item que a mesa queira tratar como
       * um volume só.
       */
      pilha: new fields.BooleanField({ initial: false }),
      inventario: campoInventario(),
      peso: dec(0, { min: 0 }),
      custo: num(0, { min: 0 }),
      // Só o artefato aceita meio e um quarto (ver aceitaFracao).
      quantidade: dec(1, { min: 0 })
    };
  }
}

/* ---------------------------- Consumível ----------------------------------- */

export class ConsumivelData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      acoes: num(2, { min: 0 }),
      formula: str(""), // ex: "2d8" (cura) ou dano da munição ("2d10")
      // O que a fórmula devolve: "guarda", "vida", "estamina" ou "energia".
      recupera: str("guarda"),
      municao: new fields.BooleanField({ initial: false }),
      tipoDano: str("perfurante"), // usado quando é munição
      // Munição pode ser presa nas costas ou na cintura.
      equipado: new fields.BooleanField({ initial: false }),
      parte: str("cintura"),
      /*
       * Pilha: o peso escrito vale uma vez só, seja qual for a quantidade —
       * um molho de chaves, um cinto de frascos, uma aljava. É a mesma ideia
       * da munição, aberta para qualquer item que a mesa queira tratar como
       * um volume só.
       */
      pilha: new fields.BooleanField({ initial: false }),
      /*
       * Pílula de cultivo: dá Qi no próximo cultivar. A potência é o X da
       * conta, e a categoria diz em qual contagem ela entra; vazia, a
       * categoria é o nome da própria pílula (ver cultivo-regras.mjs).
       */
      pilula: new fields.SchemaField({
        ativa: new fields.BooleanField({ initial: false }),
        potencia: num(0, { min: 0 }),
        categoria: str(""),
        // O estágio de cultivo da pílula (chave de PYRO.cultivo.estagios).
        nivel: str("")
      }),
      inventario: campoInventario(),
      peso: dec(0, { min: 0 }),
      custo: num(0, { min: 0 }),
      quantidade: num(1, { min: 0 })
    };
  }
}

/* ---------------------------- Habilidade ----------------------------------- */

/** Habilidades de Caminho, gerais e técnicas marciais. */
export class HabilidadeData extends BaseItemData {
  /**
   * Postura (SRD Técnicas): a habilidade base de um caminho marcial. Os
   * efeitos dela só valem enquanto ela é a postura ativa, e cada técnica pode
   * escrever uma variação para ela. É a categoria que diz, e não um campo à
   * parte — uma habilidade não é passiva e postura ao mesmo tempo.
   */
  get ehPostura() {
    return this.categoria === "postura";
  }

  /**
   * Transformação: uma forma em que o personagem entra por vontade própria e
   * que acaba sozinha quando o prazo vence. Como a postura, os efeitos dela só
   * valem enquanto ela está ativa; diferente da postura, ela é cobrada como um
   * uso, tem duração e não é lembrada no começo do combate — quem transforma
   * escolhe a hora.
   */
  get ehTransformacao() {
    return this.categoria === "transformacao";
  }

  static defineSchema() {
    return {
      ...super.defineSchema(),
      caminho: str(""), // id do Caminho de origem ("geral" para habilidades gerais)
      /*
       * Barras de recurso que a habilidade dá a quem a tem: mana, energia ou
       * um recurso de raça. É como a Conjuração Divina dá mana a quem não tem
       * Caminho de magia, ou uma Fúria dá a barra dela a um guerreiro. Chave
       * apagada do mundo continua guardada e só deixa de valer.
       */
      recursos: new fields.ArrayField(new fields.StringField({ required: true }), { initial: [] }),
      // A fórmula e a habilidade de nível de cada recurso concedido, como no
      // Caminho (ver configDoRecurso).
      recursosConfig: new fields.ArrayField(new fields.SchemaField({
        chave: str(""),
        formula: str(""),
        habilidadeId: str("")
      })),
      // Passiva, ativável, postura ou transformação — organiza a lista da ficha
      // e, nas duas últimas, decide quando os efeitos da habilidade valem.
      categoria: str("ativavel", { choices: Object.keys(PYRO.categoriasHabilidade) }),
      /*
       * Feitiço: uma habilidade do feiticeiro, sempre ativa (ativável ou
       * transformação, nunca passiva). O ativável é usado com Intenção, pela
       * aba Escala, e custa energia e estamina. Mira, DT e área são de cada
       * feitiço: uns miram, outros são de toque, outros cobrem o chão.
       */
      ehFeitico: new fields.BooleanField({ initial: false }),
      // O tipo do feitiço (PYRO.tiposDeFeitico); a afinidade do feiticeiro é com um deles.
      tipoFeitico: str(""),
      feitico: new fields.SchemaField({
        usaMira: new fields.BooleanField({ initial: false }),
        usaDt: new fields.BooleanField({ initial: false }),
        resistencias: campoDeResistencias()
      }),
      area: campoDeArea(),
      /*
       * Quanto tempo a transformação dura. O valor é texto porque aceita
       * fórmula ("@nvl", "@nvl * 2"): a forma costuma esticar conforme a
       * habilidade sobe, e um número fixo obrigaria a reescrever a cada nível.
       * Vazio ou zero é forma sem prazo — ela só acaba quando o jogador sai.
       */
      duracao: new fields.SchemaField({
        valor: str(""),
        unidade: str("turnos", { choices: Object.keys(PYRO.unidadesDeDuracao) })
      }),
      /*
       * O preço de voltar ao normal, um recurso por linha:
       * [{ recurso: "mana", modo: "zerar", valor: "" }, { recurso: "estamina", modo: "gastar", valor: "@nvl" }].
       * O que o personagem não tiver não vira dívida — cobra-se o que há.
       *
       * Lista, e não objeto por recurso: o Foundry funde o objeto guardado com
       * o que chega no update, e uma linha apagada na ficha continuaria
       * cobrando. A lista é trocada inteira.
       *
       * A exaustão e as outras marcas do fim não moram aqui: elas são efeitos
       * marcados como "ao acabar" na aba de Efeitos, escritos no mesmo
       * construtor de todos os outros.
       */
      fimDaForma: new fields.ArrayField(new fields.SchemaField({
        recurso: str(""),
        modo: str("gastar", { choices: ["gastar", "zerar"] }),
        valor: str("")
      })),
      /*
       * A cara da forma: o retrato e a imagem do token enquanto ela estiver
       * ligada. Vazio é não mexer. Ao sair, volta o que o ator tinha antes da
       * primeira forma que trocou a imagem.
       */
      aparencia: new fields.SchemaField({
        retrato: str(""),
        token: str("")
      }),
      /*
       * O preço de continuar na forma: a cada `intervalo` na unidade escolhida,
       * cobra os recursos de `custos` ([{ recurso: "estamina", valor: "1" }]),
       * lista pelo mesmo motivo do fim da forma. A entrada já pagou o custo da
       * habilidade, então a primeira cobrança vem depois do primeiro
       * intervalo inteiro.
       */
      manutencao: new fields.SchemaField({
        // Texto porque aceita fórmula ("@nvl"): número guardado antes vira "3".
        intervalo: str("1"),
        unidade: str("minutos", { choices: Object.keys(PYRO.unidadesDeManutencao) }),
        custos: new fields.ArrayField(new fields.SchemaField({
          recurso: str(""),
          valor: str("")
        }))
      }),
      // A habilidade base vem junto do caminho e não custa XP.
      ehBase: new fields.BooleanField({ initial: false }),
      // Habilidades de caminhos que concedem recurso próprio (Energia Natural)
      // podem morar na aba daquele caminho.
      abaCaminho: new fields.BooleanField({ initial: false }),
      // Ranque (SRD §3): escopo do que a habilidade faz, e o que fixa o custo.
      ranque: num(1, { min: 1, max: 9 }),
      /*
       * Nível (SRD §3): quão bem o personagem faz aquilo. Nasce no 0, como
       * tudo que sobe de nível (SRD 2.4), e por enquanto é editado à mão;
       * escalaPorNivel é o texto do que muda a cada nível ("+25% de dano
       * desarmado").
       */
      nivel: num(0, { min: 0 }),
      nivelMax: num(15, { min: 1 }),
      // Só o feitiço usa: os usos contados desde a última subida (ver progresso).
      contadores: new fields.SchemaField({
        rotineiras: num(0, { min: 0 }),
        dificeis: num(0, { min: 0 }),
        muitoDificeis: num(0, { min: 0 })
      }),
      escalaPorNivel: str(""),
      /*
       * Despertar (regra opcional, SRD §3): comprada mas ainda não recebida.
       * Só tem efeito com a regra ligada no mundo.
       */
      adormecida: new fields.BooleanField({ initial: false }),
      custoEstamina: num(0, { min: 0 }),
      custoMana: num(0, { min: 0 }),
      custoEnergia: num(0, { min: 0 }),
      /*
       * Força de Vontade como preço de ativar (SRD Atributos): ela não volta
       * com o tempo, e por isso uma habilidade que a cobra é uma habilidade
       * que se usa poucas vezes. Zero na imensa maioria delas.
       */
      custoVontade: num(0, { min: 0 }),
      // Custos em recursos de raça ({ energiaNatural: 5, ... }): as chaves
      // vêm de PYRO.recursosCustom, e a ficha só oferece as que o dono tem.
      custosCustom: new fields.ObjectField(),
      custoAcoes: num(0, { min: 0 }),
      // A habilidade gasta ações do próprio turno ou reações fora dele.
      tipoCusto: str("acao", { choices: Object.keys(PYRO.tiposCusto) }),
      formula: str(""),
      /*
       * O que o resultado da fórmula é, colado nele sem espaço nenhum: "% de
       * chance" vira "10% de chance" e " de dano" vira "10 de dano". O espaço
       * da frente é do texto, porque só quem escreve sabe se ele cabe ali — e
       * por isso o campo não apara, ao contrário do padrão do StringField.
       */
      unidadeFormula: str("", { trim: false }),
      /*
       * Sentido espiritual (perceber o mundo pela mana ou pela energia no
       * ar): a habilidade que o concede diz o tipo, o alcance por fórmula
       * ([SAB] / 2, [NVL]...) e a aparência no canvas. Tipo vazio é o caso
       * comum — habilidade nenhuma vira sentido sem pedir.
       */
      sentido: new fields.SchemaField({
        tipo: str(""),
        alcance: str(""),
        aparencia: str("azulEtereo")
      }),
      /*
       * Habilidade que escala como magia e técnica: cada escalamento recebe
       * pontos na hora de usar (a Intenção de uma runa, o Esforço de um
       * traço), e o custo sai de `custos` em vez dos campos de custo acima.
       *
       * Custo de um recurso num escalamento com N pontos, a mesma curva da
       * mana e da estamina: cada ponto custa base x o número dele, somado
       * aos anteriores. Base 1 dá 1, 3, 6, 10 (a mana), base 2 dá 2, 6, 12,
       * 20 (o Esforço). O total soma todos os escalamentos. O que o escalamento rende com N:
       *   floor(base + porPonto x (N - 1)), em dados de `faces` lados quando
       *   faces > 0 (dano do tipo escolhido) e em número plano quando é 0.
       *
       * Ponto acima do limite seguro obriga o teste de sobrecarga, com ND 10
       * mais a soma dos pontos, como nas magias e técnicas.
       */
      escala: new fields.SchemaField({
        ativa: new fields.BooleanField({ initial: false }),
        rotulo: str(""),
        limite: str("@det * 2"),
        atributo: str("sab", { choices: Object.keys(PYRO.atributos) }),
        custos: new fields.ArrayField(new fields.SchemaField({
          recurso: str("mana"),
          base: dec(1)
        })),
        // Transformação com Intenção: o que a forma cobra a cada intervalo,
        // na mesma curva do custo, pelos pontos com que ela começou.
        manutencao: new fields.ArrayField(new fields.SchemaField({
          recurso: str("mana"),
          base: dec(1)
        })),
        escalamentos: new fields.ArrayField(new fields.SchemaField({
          nome: str(""),
          base: dec(1),
          porPonto: dec(1),
          faces: num(0, { min: 0 }),
          tipoDano: str("")
        }))
      })
    };
  }

  /** A habilidade usa a janela de pontos, e não o uso simples? */
  get usaEscala() {
    // O feitiço ativável sai sempre com Intenção: não há o que ligar.
    return (this.escala?.ativa === true || this.ehFeitico === true) && this.categoria === "ativavel";
  }

  /**
   * O feitiço sobe de nível pelo uso, na mesma tabela das magias e técnicas.
   * A habilidade comum continua com o nível editado à mão, e por isso não
   * tem trilha (ver tabelaDoItem).
   */
  get trilhaDeAvanco() {
    return this.ehFeitico === true ? "magiaTecnica" : null;
  }

  /**
   * O progresso do feitiço no formato dos outros itens que sobem pelo uso.
   * O nível continua sendo o da habilidade (system.nivel), que é o que o
   * resto do sistema já lê; aqui ele só ganha os contadores ao lado. Fora do
   * feitiço não existe, e quem lê "progresso?.nivel ?? nivel" cai no nível.
   */
  get progresso() {
    if (this.ehFeitico !== true) return undefined;
    return { nivel: this.nivel, nivelMax: this.nivelMax, contadores: this.contadores };
  }

  /**
   * Transformação que recebe pontos ao entrar na forma: a janela é a mesma da
   * escalável, e o que cada escalamento rendeu fica guardado enquanto a forma
   * durar, para os efeitos e a manutenção lerem (@intencao, @ferramentas).
   */
  get transformaComIntencao() {
    return this.escala?.ativa === true && this.categoria === "transformacao";
  }

  /** O custo em recursos sai da aba Escala, e não dos campos de custo? */
  get custoPelaEscala() {
    return this.usaEscala || this.transformaComIntencao;
  }

  prepareDerivedData() {
    // A curva é lida aqui, e não herdada do item de Caminho, porque os itens
    // são preparados em ordem e o Caminho pode vir depois.
    this.progressao = progressaoDoCaminho(this.parent?.actor, this.caminho);
    this.custoXp = custoDaHabilidade(this, this.progressao);
    this.adormecidaAtiva = this.adormecida && PYRO.regraAtiva("despertar");
  }
}

/* ---------------------------- Área ------------------------------------------- */

/**
 * A área de uma magia ou técnica (ver area.mjs): as formas que o card põe no
 * mapa e quanto tempo elas ficam lá. As medidas são texto porque aceitam fórmula, que lê as variáveis da
 * conjuração ("@runas.cone.comprimento", "@linha"). A posição e o giro de
 * cada forma são em relação ao ponto de origem da área, em metros e graus.
 */
const campoDeArea = () => new fields.SchemaField({
  ativa: new fields.BooleanField({ initial: false }),
  /*
   * Quanto a região fica no mapa. 1 turno é o instantâneo: some assim que o
   * turno passa. Aceita fórmula, como as medidas ("@runas.persistente.duracao").
   */
  duracao: str("1"),
  unidade: str("turnos", { choices: Object.keys(PYRO.unidadesDeManutencao) }),
  // Quantas vezes a área inteira sai, cada uma posicionada no seu lugar.
  alvos: str("1"),
  // Presa ao conjurador: cola no token dele e anda junto, sem posicionar.
  presa: new fields.BooleanField({ initial: false }),
  formas: new fields.ArrayField(new fields.SchemaField({
    tipo: str("circulo", { choices: ["circulo", "cone", "linha"] }),
    raio: str("1"),
    comprimento: str("6"),
    largura: str("1"),
    angulo: str("60"),
    // Em quantas partes a linha se divide; cada parte vira na hora de posicionar.
    divisoes: str("1"),
    x: dec(0),
    y: dec(0),
    rotacao: dec(0)
  }), { initial: [] })
});

/* ---------------------------- Técnica ---------------------------------------- */

/**
 * Técnica (SRD Técnicas): o equivalente marcial da magia. O que ela faz sai de
 * uma ação base, de traços comprados em graus e do Esforço posto em cada traço
 * na hora de usar — nada disso é fórmula escrita à mão.
 */
export class TecnicaData extends BaseItemData {
  /** Técnicas sobem de nível pelo uso, na mesma tabela das magias. */
  static TRILHA_AVANCO = "magiaTecnica";

  static defineSchema() {
    return {
      ...super.defineSchema(),
      ranque: num(1, { min: 1, max: 9 }),
      acaoBase: str("atacar", { choices: Object.keys(PYRO.acoesBaseTecnica) }),
      /*
       * Qual técnica básica esta é (ver PYRO.tecnicasBasicas), ou vazio na
       * técnica montada pelo jogador. É o campo que trava a técnica na ficha:
       * sem exclusão, sem traço novo, sem trocar a base.
       *
       * Sem `choices`: com elas o Foundry passa a recusar o texto vazio, e
       * toda técnica que não é básica ficava inválida e sumia da ficha.
       */
      basica: str(""),
      /*
       * Custo próprio em ações. O que diferir das ações da arma escolhida vira
       * ponto de criação (ver PYRO.pontosDeAcoes); o teto é o turno inteiro,
       * senão uma técnica de oito ações mostraria pontos que a tabela não dá.
       */
      acoes: num(2, { min: 1, max: PYRO.ACOES_MAX_TECNICA }),
      especificidade: str("nenhuma", { choices: Object.keys(PYRO.especificidades) }),
      /*
       * Valor do filtro automático da especificidade: "distante", "media",
       * "cortante". Sem choices porque o conjunto muda com a especificidade
       * escolhida — e com os tipos de dano que o mestre configurou.
       */
      filtro: str(""),
      /*
       * Especificidade "específica": um ataque nomeado da ficha (katana, chute).
       * O nome acompanha o id como rede de segurança, igual aos alvos de efeito,
       * e as ações são o retrato de quando a arma foi escolhida — é delas que
       * sai a base da conta de pontos (ver acoesBaseDaArma em tecnica.mjs), e
       * gravá-las aqui mantém a conta fechando com a arma fora da ficha.
       */
      ataque: new fields.SchemaField({ id: str(""), nome: str(""), acoes: num(0, { min: 0 }) }),
      tracos: new fields.ArrayField(new fields.SchemaField({
        chave: str(""),
        grau: num(1, { min: 1 })
      }), { initial: [] }),
      // Pontos fracos aceitos na criação; devolvem pontos e acumulam.
      onus: new fields.ArrayField(new fields.StringField({ required: true }), { initial: [] }),
      // A forma que a técnica toma em cada postura que o usuário conhece.
      variacoes: new fields.ArrayField(new fields.SchemaField({
        posturaId: str(""),
        texto: str("")
      }), { initial: [] }),
      /*
       * A postura exigida pelo ônus "só funciona numa postura" (ver
       * PYRO.onusTecnica). Guarda id e nome, como o ataque: o id resolve na
       * ficha em que a técnica foi montada, e o nome sobrevive à técnica ser
       * copiada para outro personagem. Sem o ônus, o campo não vale nada.
       */
      postura: new fields.SchemaField({ id: str(""), nome: str("") }),
      progresso: nivelPorUso(0),
      area: campoDeArea()
    };
  }

  prepareDerivedData() {
    /*
     * Técnica básica: os pontos do nível vão todos para o grau do traço fixo
     * (SRD 9.1). O grau é o maior que os pontos pagam, e nunca menos que o 1
     * com que ela nasce.
     */
    if (this.basica) {
      const disponiveis = pontosDaTecnica(this).disponiveis;
      let grau = 1;
      while (PYRO.custoDoGrau(grau + 1) <= disponiveis) grau++;
      for (const traco of this.tracos) traco.grau = grau;
    }
    this.pontos = pontosDaTecnica(this);
  }
}

/* ---------------------------- Perícia ---------------------------------------- */

/**
 * Até que nível a perícia Cultivo pode subir pelo que a Condensação de QI do
 * dono já abriu (o `cultivoAte` dos níveis). Zero para qualquer outra perícia.
 *
 * O nível de condensação é lido do dado guardado do Caminho, e não do
 * derivado: a perícia pode ser preparada antes dele.
 */
function tetoDoCultivo(item) {
  const actor = item?.actor;
  if (!actor || PYRO.normalizarTexto(item.name) !== PYRO.normalizarTexto(PYRO.NOME_PERICIA_CULTIVO)) return 0;
  const caminho = actor.items?.find?.(i => i.type === "caminho"
    && (i._source?.system?.usaFeiticaria ?? i.system?.usaFeiticaria));
  const nivel = Number(caminho?._source?.system?.cultivo?.nivel ?? caminho?.system?.cultivo?.nivel) || 0;
  return Math.max(0, ...(PYRO.cultivo?.niveis ?? []).slice(0, nivel).map(n => Number(n.cultivoAte) || 0));
}

/**
 * Perícia (SRD 3b): trilha separada das habilidades, treinada pelos testes.
 * Nasce no nível 0, sem bônus, e passa a valer +1 por nível (+1 vantagem a
 * cada 5) a partir do primeiro avanço.
 */
export class PericiaData extends BaseItemData {
  static TRILHA_AVANCO = "pericia";

  static defineSchema() {
    return {
      ...super.defineSchema(),
      // Atributos que a perícia aceita; o jogador escolhe um a cada teste.
      atributos: new fields.ArrayField(
        new fields.StringField({ required: true, choices: Object.keys(PYRO.atributos) }),
        { initial: ["des"] }
      ),
      // Sem as ferramentas, o ND acima de 10 dobra (acumula com o de não treinada).
      exigeFerramentas: new fields.BooleanField({ initial: false }),
      // Percepção: só rolagem bem-sucedida conta para o avanço.
      contaSoSucesso: new fields.BooleanField({ initial: false }),
      progresso: nivelPorUso(0)
    };
  }

  prepareDerivedData() {
    this.aprendida = this.progresso.nivel > 0;
    // A Condensação 12 abre a perícia Cultivo até o nível 20 (SRD 10.6).
    const teto = tetoDoCultivo(this.parent);
    if (teto > this.progresso.nivelMax) this.progresso.nivelMax = teto;
  }
}

/* ---------------------------- Runa ------------------------------------------ */

/**
 * Escalonamento de runa ou forma:
 *   valor = floor(base + porIntencao x (Intenção - 1))
 * faces > 0 rola (valor)d(faces); faces 0 é um número plano (metros, alvos,
 * rodadas). Fracionado arredonda em meios metros, para a medida que começa
 * em 0,5 (o Anel) não sumir no arredondamento.
 */
export const campoDeScalings = () => new fields.ArrayField(new fields.SchemaField({
  nome: new fields.StringField({ required: true, initial: "" }),
  base: dec(0),
  porIntencao: dec(0),
  faces: num(0, { min: 0 }),
  fracionado: new fields.BooleanField({ initial: false })
}), { initial: [] });

/**
 * Com o que o alvo resiste à magia. A perícia é guardada pelo NOME, e não por
 * id: quem rola é o alvo, e a perícia é da ficha dele. Quem não a tem rola
 * sem treino. Mais de uma entrada é escolha de quem resiste. Lista vazia é
 * magia que só anuncia a DT.
 */
export const campoDeResistencias = () => new fields.ArrayField(new fields.SchemaField({
  pericia: str(""),
  atributo: str("sab", { choices: Object.keys(PYRO.atributos) })
}));

/**
 * Runa da ficha: um elemento (a palavra, verbal) ou um gesto de forma.
 *
 * O elemento sobe de nível pelo uso (SRD 4.6), e o nível dele abre círculos
 * acima da DET (SRD 8.4). A forma não precisa ser aprendida: a da ficha só
 * personaliza os números de uma forma do sistema, ou cria uma nova.
 *
 * Os ajustes por gesto ficam aqui, no elemento: o que muda quando ele é
 * conjurado com o Cone, com o Toque. Assim a combinação não vira um item
 * novo. A combinação de duas runas é da ficha do ator (ver
 * CriaturaData.combinacoes), porque pertence às duas.
 */
export class RunaData extends BaseItemData {
  /** O elemento sobe de nível pelas conjurações, na tabela de magia e técnica. */
  static TRILHA_AVANCO = "magiaTecnica";

  static defineSchema() {
    return {
      ...super.defineSchema(),
      tipoRuna: str("elemento", { choices: Object.keys(PYRO.tiposRuna) }),
      // O elemento da tabela (PYRO.elementos). As afinidades do mago limitam
      // os que ele pode escrever.
      subtipo: str("fogo"),
      // A palavra em si ("Chamas", "Brasa").
      palavra: str(""),
      // Subjulgar: a rolagem compara com a vida do alvo, sem dano direto.
      // Nasce ligado no elemento Morte; magias de morte utilitárias desligam.
      subjulgar: new fields.BooleanField({ initial: false }),
      // Gestos ocupam mãos. A magia inteira não pode passar das mãos livres.
      maos: num(1, { min: 0 }),
      // Tipo de dano próprio: vazio usa o padrão do elemento.
      tipoDano: str(""),
      scalings: campoDeScalings(),
      progresso: nivelPorUso(0),
      /*
       * A magia desta runa impõe um teste de resistência? Nem toda magia pede
       * (um muro de pedra não pede teste de ninguém), e a DT no card de uma
       * que não pede só confunde a mesa.
       */
      usaDt: new fields.BooleanField({ initial: true }),
      resistencias: campoDeResistencias(),
      /*
       * Ajustes por gesto: { chaveDaForma: ajuste }. O ajuste guarda o que
       * muda nesta runa quando ela sai com aquela forma, e só os campos que
       * mudam: scalings (os da runa), formaScalings (os da forma), tipoDano,
       * subjulgar, usaDt, resistencias. Ver ajusteDaFrase em magia.mjs.
       */
      gestos: new fields.ObjectField({ initial: {} }),
      // Gesto de forma: a forma do sistema que ele personaliza ("" cria uma
      // forma nova) e o círculo base da forma nova.
      forma: str(""),
      circulo: num(1, { min: 1, max: PYRO.CIRCULO_MAX })
    };
  }

  /** Elementos são verbais; formas são gestos (somáticos). */
  get somatica() {
    return this.tipoRuna !== "elemento";
  }
}

/* ---------------------------- Caminho ---------------------------------------- */

/**
 * Rótulo curto de um caminho, para abas e cabeçalhos: a variação (raciais)
 * ou o nome da profissão/classe, nunca o nome completo "Caminho do X".
 */
export function rotuloCurtoDoCaminho(caminho) {
  const s = caminho.system;
  const base = (s.ehRacial ? s.racaDetalhe : s.nomeCaminho)?.trim();
  return base ? game.i18n.format("PYRO.CaminhoNome", { nome: base }) : caminho.name;
}

export class CaminhoData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      pontosInventario: camposPontos(),
      // Caminho racial (raça) ou de profissão/classe.
      ehRacial: new fields.BooleanField({ initial: false }),
      // Nome livre da profissão/classe; vira "Caminho do <nome>".
      nomeCaminho: str(""),
      // Só relevantes em caminhos raciais:
      raca: str("humano"), // lista de raças é configurável pelo mestre
      racaDetalhe: str(""), // especialização escrita ("elfo (...)", "Outro"...)
      // Qualquer caminho (racial ou de classe) pode conceder magia/feitiçaria.
      usaMagia: new fields.BooleanField({ initial: false }),
      usaFeiticaria: new fields.BooleanField({ initial: false }),
      /*
       * O cultivo do feiticeiro (ver cultivo-regras.mjs). Nível 0 é quem
       * ainda não condensou energia nenhuma: não é feiticeiro, só acumula.
       */
      cultivo: new fields.SchemaField({
        // Nível de Condensação de QI.
        nivel: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, initial: 0 }),
        // Energia acumulada para romper o próximo nível (ou erguer um pilar).
        acumulada: new fields.NumberField({ required: true, nullable: false, min: 0, initial: 0 }),
        // O tipo de feitiço com que ele tem afinidade (PYRO.tiposDeFeitico).
        afinidade: str(""),
        // Talento inato: quanto cada cultivo rende. Sai da criação do personagem.
        talento: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, initial: 10 }),
        // O atributo físico escolhido em cada nível que dá um: { "3": "for" }.
        atributos: new fields.ObjectField(),
        // Pílulas já consumidas, por categoria. A contagem é para sempre.
        pilulas: new fields.ArrayField(new fields.SchemaField({
          nome: str(""),
          consumidas: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, initial: 0 })
        })),
        // Qi das pílulas já tomadas, esperando o próximo cultivar.
        qiDePilulas: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, initial: 0 }),
        // Pilares da fundação, na ordem em que foram erguidos.
        pilares: new fields.ArrayField(new fields.SchemaField({
          rachaduras: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, initial: 1 }),
          // O atributo escolhido, nos pilares que dão um (físico ou Presença).
          atributo: str("")
        })),
        /*
         * Os estágios depois da fundação (ver reinoDoCultivo em
         * cultivo-regras.mjs). O estágio em que o feiticeiro está sai do que
         * já foi preenchido aqui, do mais alto para o mais baixo.
         */
        // Formação do Núcleo: a cor do núcleo e o subestágio.
        nucleo: new fields.SchemaField({ cor: str(""), estagio: str("") }),
        // Alma Nascente: o subestágio e as almas, na ordem em que nasceram.
        // `tipo` é a afinidade que a alma fortalece, quando há escolha.
        alma: new fields.SchemaField({
          estagio: str(""),
          almas: new fields.ArrayField(new fields.SchemaField({ tipo: str("") }))
        }),
        // Separação Espiritual: a categoria de cada separação feita.
        separacoes: new fields.ArrayField(new fields.SchemaField({ categoria: str("") })),
        // Busca do Dao: o subestágio do Corpo e o do Espírito.
        dao: new fields.SchemaField({ corpo: str(""), espirito: str("") })
      }),
      // Recursos personalizados concedidos por este caminho (Energia Natural etc).
      recursos: new fields.ArrayField(new fields.StringField({ required: true }), { initial: [] }),
      /*
       * Como cada recurso concedido é calculado nesta ficha: a fórmula do
       * máximo (herdada da configuração do mundo enquanto ninguém a reescreve)
       * e a habilidade de onde sai o [NVL] dela — é assim que a Energia Natural
       * de um elfo cresce junto com a habilidade que a usa.
       */
      recursosConfig: new fields.ArrayField(new fields.SchemaField({
        chave: str(""),
        formula: str(""),
        habilidadeId: str("")
      }), { initial: [] }),
      // Afinidades elementais do mago: lista de opções, "outro" com texto livre.
      afinidades: new fields.ArrayField(new fields.SchemaField({
        // Sem choices: as afinidades derivam dos elementos, que o mestre edita
        // nas configurações do mundo (validar aqui travaria chaves novas).
        tipo: new fields.StringField({ required: true, initial: "fogo" }),
        outro: new fields.StringField({ required: true, initial: "" })
      }), { initial: [] }),
      // O tamanho vem da raça; só o primeiro caminho racial do ator define.
      tamanho: str("medio", { choices: Object.keys(PYRO.tamanhos) }),
      /*
       * Massivo e colossal não são um tamanho só: são faixas. O número diz
       * quantos espaços a criatura ocupa de fato (massivo 8–15, colossal 16+),
       * e é ele que vira o alcance dela. Zero nos outros tamanhos, que são
       * fechados e não têm o que perguntar.
       */
      tamanhoExato: num(0, { min: 0 }),
      xp: num(0, { min: 0 })
    };
  }

  prepareDerivedData() {
    /*
     * Em raça fechada o preset manda nos recursos, como já manda em magia e
     * feitiçaria: não há checkbox para o jogador decidir. Raça aberta e
     * caminho de classe seguem com o que está gravado.
     */
    if (this.ehRacial) {
      const preset = PYRO.racas?.[this.raca];
      if (preset && !preset.custom) this.recursos = [...(preset.recursos ?? [])];
    }

    const actor = this.parent?.actor;
    const habilidades = actor?.items.filter(i =>
      i.type === "habilidade" && i.system.caminho === this.parent.id
    ) ?? [];
    /*
     * XP gasta recalcula o custo de cada habilidade em vez de ler o custoXp
     * derivado dela: os itens são preparados em ordem, e um caminho preparado
     * antes das habilidades dele veria o custo ainda não calculado.
     */
    this.progressao = progressaoDoCaminho(actor, this.parent.id);
    this.xpGasta = habilidades.reduce(
      (t, i) => t + custoDaHabilidade(i.system, this.progressao), 0);
    this.xpDisponivel = this.xp - this.xpGasta;
    // Quanto custa cada ranque neste Caminho, para a ficha mostrar a curva.
    this.custosPorRanque = Object.keys(PYRO.ranques).map(ranque => ({
      ranque: Number(ranque),
      custo: PYRO.custoDoRanque(ranque, this.progressao.multiplicador)
    }));
  }
}
