/**
 * Tempo de jogo, condições mentais e Força de Vontade.
 * Parte do PYRO: todas as tabelas escrevem no mesmo objeto (ver config.mjs).
 */
import { PYRO } from "./base.mjs";

/* -------------------------------------------------------------------------- */
/*  Tempo de jogo                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Um turno de equipe vale 6 segundos (SRD 1.7). A rodada não tem tamanho
 * fixo: ela dura os turnos que as duas equipes levam para gastar as ações,
 * então pode ter dois turnos ou dez.
 *
 * É por isso que toda duração do sistema é contada em turnos, e não em
 * rodadas: um minuto são dez turnos, seja qual for o tamanho da luta.
 */
PYRO.SEGUNDOS_POR_TURNO = 6;

/** Ações que uma equipe pode gastar somadas num turno dela (SRD 5.1). */
PYRO.ACOES_POR_TURNO_DE_EQUIPE = 6;

/** Turnos que cabem num tempo em segundos: 1 minuto vira 10 turnos. */
PYRO.turnosDeSegundos = segundos =>
  Math.max(1, Math.round((Number(segundos) || 0) / PYRO.SEGUNDOS_POR_TURNO));

/**
 * Unidades em que um prazo pode ser escrito. Turno e segundo são a mesma
 * contagem (um vale seis do outro); a rodada é outra régua, porque ela cresce
 * com a quantidade de gente em cena, e por isso é contada à parte.
 */
PYRO.unidadesDeDuracao = {
  turnos: { label: "PYRO.Duracao.Turnos", curto: "PYRO.Duracao.TurnosCurto" },
  segundos: { label: "PYRO.Duracao.Segundos", curto: "PYRO.Duracao.SegundosCurto" },
  rodadas: { label: "PYRO.Duracao.Rodadas", curto: "PYRO.Duracao.RodadasCurto" }
};

/**
 * Unidades do intervalo da manutenção de uma transformação ("1 de estamina
 * a cada minuto"). A rodada fica de fora: ela estica com a quantidade de
 * gente em cena, e o preço de manter uma forma não pode depender de quantos
 * estão lutando. Cada unidade diz quantos turnos vale.
 */
PYRO.unidadesDeManutencao = {
  turnos: { label: "PYRO.Duracao.Turnos", um: "PYRO.Manutencao.turno", varios: "PYRO.Manutencao.turnos", turnos: 1 },
  minutos: { label: "PYRO.Duracao.Minutos", um: "PYRO.Manutencao.minuto", varios: "PYRO.Manutencao.minutos", turnos: PYRO.turnosDeSegundos(60) },
  horas: { label: "PYRO.Duracao.Horas", um: "PYRO.Manutencao.hora", varios: "PYRO.Manutencao.horas", turnos: PYRO.turnosDeSegundos(3600) }
};

/* -------------------------------------------------------------------------- */
/*  Condições mentais                                                         */
/* -------------------------------------------------------------------------- */

/**
 * As sete condições que o elemento Mente aplica, uma por atributo: cada
 * emoção pesa sobre o que ela atrapalha no corpo ou na cabeça.
 *
 * O `atributo` é o que a condição atrapalha: todo teste com ele sai com uma
 * desvantagem. As outras marcas são o que cada emoção faz além disso, e o
 * sistema as aplica sozinho (ver condicoes.mjs):
 *
 *   tomarArMetade     Tomar Ar recupera metade.
 *   semAjudar         não pode Ajudar um aliado.
 *   semReacoes        sem esquiva, bloqueio ou cobertura.
 *   semForNoDano      ataques e técnicas não somam FOR ao dano.
 *   acaoExtraAcima3   magia ou técnica de 3+ ações custa 1 ação a mais.
 *
 * O que não cabe em marca — o primeiro ataque do irritado, o passo que o
 * apavorado não dá, os instintos do insensato — vive no texto da condição, na
 * ficha, porque depende de quem é o alvo e de para onde se anda.
 */
PYRO.condicoesMentais = {
  irritado:  { atributo: "des" },
  apavorado: { atributo: "agi" },
  culpado:   { atributo: "vig", tomarArMetade: true },
  inseguro:  { atributo: "pre", semAjudar: true },
  insensato: { atributo: "sab", semReacoes: true },
  abatido:   { atributo: "for", semForNoDano: true },
  confuso:   { atributo: "int", acaoExtraAcima3: true }
};

/** Da onde veio a desvantagem: o atributo aponta a condição que o afeta. */
PYRO.mentalDoAtributo = Object.fromEntries(
  Object.entries(PYRO.condicoesMentais).map(([chave, cfg]) => [cfg.atributo, chave])
);

/** A partir de quantas ações a confusão cobra a ação extra. */
PYRO.ACOES_CONFUSO = 3;

/* -------------------------------------------------------------------------- */
/*  Força de Vontade                                                          */
/* -------------------------------------------------------------------------- */

/** Sorte: re-rola os dados escolhidos de uma rolagem recém feita. */
PYRO.CUSTO_SORTE = 1;
/** Vontade de Viver: a 0 PV, o personagem se agarra à vida e não cai. */
PYRO.CUSTO_VONTADE_DE_VIVER = 2;
/** Inspiração Divina: o atributo daquela rolagem vale o dobro. */
PYRO.CUSTO_INSPIRACAO = 5;

/** Como a habilidade se comporta na ficha. */
/*
 * Postura e transformação são categorias, e não marcas à parte: uma habilidade
 * é passiva, ativável, postura ou transformação, e as quatro se excluem.
 * Marcá-las num checkbox separado deixava a ficha aceitar "passiva e postura ao
 * mesmo tempo", que não existe.
 */
PYRO.categoriasHabilidade = {
  passiva: "PYRO.Item.Cat.passiva",
  ativavel: "PYRO.Item.Cat.ativavel",
  postura: "PYRO.Item.Cat.postura",
  transformacao: "PYRO.Item.Cat.transformacao"
};

/**
 * A habilidade cobra recurso ao ser usada? A ativável e a transformação.
 *
 * Passiva não é usada, e postura é trocada — quem entra em guarda não paga nada
 * por regra. Já entrar numa forma é um uso como outro qualquer: gasta a ação e
 * o recurso escritos na habilidade. É a mesma pergunta na ficha do item (o
 * bloco de Custos) e na linha do ator (o resumo de custos), senão a ficha
 * mostraria um custo que ninguém cobra.
 */
PYRO.cobraCustoDeUso = sys =>
  sys?.categoria === "ativavel" || sys?.categoria === "transformacao";

/**
 * O que o fim de uma transformação faz com um recurso: tirar um tanto dele ou
 * esvaziá-lo. "Zerar" existe separado porque o preço nesse caso é o que sobrou,
 * e não um número que quem escreve a habilidade poderia saber de antemão.
 */
PYRO.modosDeGasto = {
  gastar: "PYRO.Transformacao.Fim.gastar",
  zerar: "PYRO.Transformacao.Fim.zerar"
};

/**
 * Recursos que uma habilidade pode consumir: os fixos e os de raça que o mundo
 * definiu. PV não entra: o que tira vida é dano, e ele tem o caminho dele
 * (desmaio, estado de vida). Força de Vontade entra porque há habilidade que
 * se paga com ela — e é um preço caro de propósito, já que ela não volta com
 * o tempo (SRD Atributos).
 *
 * É função, e não tabela, porque os recursos de raça são configurados no mundo
 * e mudam depois que este arquivo é lido.
 */
PYRO.recursosDeGasto = () =>
  ["estamina", "mana", "energia", "vontade", ...Object.keys(PYRO.recursosCustom ?? {})];

/** Habilidades gastam ações ou reações. */
PYRO.tiposCusto = {
  acao: "PYRO.Item.Acao",
  reacao: "PYRO.Item.Reacao"
};
