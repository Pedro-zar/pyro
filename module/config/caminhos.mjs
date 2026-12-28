/**
 * Caminhos, raças e sentidos espirituais.
 * Parte do PYRO: todas as tabelas escrevem no mesmo objeto (ver config.mjs).
 */
import { PYRO } from "./base.mjs";

/* -------------------------------------------------------------------------- */
/*  Caminhos e raças                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Os seis recursos que toda ficha tem. O mestre reescreve as duas fórmulas de
 * cada um nas configurações, e estas são o ponto de partida:
 *
 *   formula      o máximo. [VIDAVIG] é a vida por VIG do tamanho (SRD 2.6),
 *                que é o que separa o PV de um Enorme do de um Médio, e
 *                [GUARDAAGI] a guarda por AGI, que faz o caminho contrário.
 *   recuperacao  quanto volta a cada cena. [MAX] é o máximo do próprio
 *                recurso, e é assim que a estamina enche inteira.
 *
 * Os efeitos de "PV por VIG" e "Estamina por VIG" e o bônus de máximo somam
 * por fora da fórmula: um efeito não pode sumir porque a mesa reescreveu a
 * conta. Mana e energia ainda podem ser reescritas pelo Caminho que concede o
 * poder, e lá [NVL] é o nível da habilidade apontada (a Conjuração Divina, sem
 * escolha). Os números seguem o SRD 2.6 e 6.1. A energia ainda não tem regra
 * lá: soma a DET como a mana.
 */
PYRO.recursosBasePadrao = {
  // O PV não volta por cena: só no descanso (ver PYRO.pvNoDescanso).
  pv:       { formula: "[VIG] * ([VIDAVIG] + [DET])", recuperacao: "" },
  // A Guarda apanha antes do PV. Também só volta no descanso (ver descanso.mjs).
  guarda:   { formula: "[INT] + [AGI] * [GUARDAAGI]",  recuperacao: "" },
  estamina: { formula: "[VIG] * (2 + [DET])",         recuperacao: "[MAX]" },
  mana:     { formula: "[SAB] * ([NVL] + [DET])",     recuperacao: "[INT] / 2" },
  // A energia é do cultivo (ver config/cultivo.mjs): sem ele, não há energia.
  energia:  { formula: "0",                           recuperacao: "[DET] + 1" },
  vontade:  { formula: "[DET] * 5",                   recuperacao: "" }
};

/**
 * O que a fórmula de um consumível pode devolver, e em que barra entra. A
 * Guarda e a Vida são cura; estamina e energia são recurso que volta.
 */
PYRO.RECUPERA_DO_CONSUMIVEL = { guarda: "guarda", vida: "pv", estamina: "estamina", energia: "energia" };

/** Quanto de PV um descanso devolve, de qualquer qualidade: DET + 1. */
PYRO.pvNoDescanso = det => Math.max(0, (Number(det) || 0) + 1);

PYRO.recursosBase = foundry.utils.deepClone(PYRO.recursosBasePadrao);

/**
 * Recursos de raça ou classe, além dos cinco do sistema. As duas fórmulas têm
 * o mesmo sentido das deles, e a de máximo é o ponto de partida do Caminho que
 * concede o recurso, que pode reescrevê-la.
 *
 * A Energia Natural ainda não tem regra no SRD: soma a DET como a energia.
 */
PYRO.recursosCustomPadrao = {
  energiaNatural: {
    label: "PYRO.Recursos.energiaNatural",
    formula: "[SAB] * (4 + [DET])",
    recuperacao: "[INT] / 2"
  }
};

/**
 * De que o ar da região é feito para cada recurso, quando a densidade pesa na
 * recuperação dele. Mana e os recursos de raça respiram a mana do ar, e a
 * energia, a energia. Vida, estamina e vontade são do corpo e da cabeça: a
 * região não mexe nelas.
 */
PYRO.arDoRecurso = chave => {
  if (chave === "energia") return "energia";
  if (chave === "mana" || PYRO.recursosCustom?.[chave]) return "mana";
  return null;
};

PYRO.recursosCustom = foundry.utils.deepClone(PYRO.recursosCustomPadrao);

/** O recurso de raça que dá o selo e o tema natural à ficha (ver tema.mjs). */
PYRO.RECURSO_TEMA_NATURAL = "energiaNatural";

/*
 * Reforço de magia: quem tem o recurso pode gastá-lo junto da conjuração,
 * na mesma quantidade da mana, e os números da magia saem como se a
 * Intenção fosse multiplicada pelo fator.
 */
PYRO.reforcoDeMagia = { recurso: "energiaNatural", fator: 2 };

/* -------------------------------------------------------------------------- */
/*  Sentidos espirituais                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Sentidos que percebem o mundo pela mana ou pela energia no ar, e não pela
 * luz — o cego que sente onde estão as coisas porque o ar em volta delas
 * carrega mana.
 *
 * Por isso o sentido revela todo mundo dentro do alcance, e o que muda é a
 * leitura: quem carrega o recurso acende (`brilha` diz quem, olhando o system
 * derivado do ator), e quem não carrega aparece como um sólido — o sentido
 * nota o buraco que a pessoa faz na mana do ar, do mesmo jeito que nota uma
 * parede. Um humano comum não é invisível para quem sente mana: ele é um
 * vulto sem brilho, indistinguível de um móvel até se mexer.
 */
PYRO.sentidos = {
  mana: {
    label: "PYRO.Sentidos.mana",
    brilha: sys => !!sys?.temMagia,
    // Contorno de quem acende, no tom arcano da mana.
    cor: [0.35, 0.55, 1.0, 1.0]
  },
  energia: {
    label: "PYRO.Sentidos.energia",
    brilha: sys => !!sys?.temFeiticos,
    // O vermelho de sangue da ficha dos feiticeiros (--pyro-sangue, #c23b52).
    cor: [0.761, 0.231, 0.322, 1.0]
  }
};

/** Cor de quem não carrega o recurso: o vulto sólido, igual para todo sentido. */
PYRO.COR_DO_VAZIO = [0.25, 0.25, 0.3, 1.0];

/**
 * Densidades espirituais de uma região (o comportamento de região do sistema):
 * quanta mana ou energia há no ar dali. A densidade multiplica duas coisas —
 * a recuperação por cena do recurso e o alcance do sentido espiritual.
 *
 * `ordem` desempata regiões sobrepostas: vence a mais restritiva, que é a de
 * menor ordem. Numa cripta sem mana dentro de uma floresta abundante, quem
 * está na cripta está sem mana.
 */
PYRO.densidadesPadrao = {
  nenhuma:   { label: "PYRO.Densidade.nenhuma",   ordem: 0, multRecuperacao: 0,   multAlcance: 0 },
  escassa:   { label: "PYRO.Densidade.escassa",   ordem: 1, multRecuperacao: 0.5, multAlcance: 0.5 },
  normal:    { label: "PYRO.Densidade.normal",    ordem: 2, multRecuperacao: 1,   multAlcance: 1 },
  abundante: { label: "PYRO.Densidade.abundante", ordem: 3, multRecuperacao: 1.5,   multAlcance: 1.5 }
};

// As quatro densidades são fixas (a ordem é regra); o mestre edita os
// multiplicadores de cada uma em Configurações > Caminhos Raciais.
PYRO.densidades = foundry.utils.deepClone(PYRO.densidadesPadrao);

/** A que recurso a densidade de uma região se aplica. */
PYRO.recursosDeDensidade = {
  ambos: "PYRO.Densidade.ambos",
  mana: "PYRO.Recursos.mana",
  energia: "PYRO.Recursos.energia"
};

/**
 * Aparências do sentido espiritual — os modos de visão registrados no canvas.
 * Três por enquanto, de propósito: a mesa escolhe olhando a cena, e as que
 * sobrarem saem daqui.
 */
PYRO.aparenciasSentido = {
  azulEtereo: "PYRO.Aparencia.azulEtereo",
  brancoBrilho: "PYRO.Aparencia.brancoBrilho",
  ecoOnda: "PYRO.Aparencia.ecoOnda"
};

/**
 * Raças pré-definidas (editáveis nas configurações do mundo).
 * label: texto do dropdown.  nome: padrão do nome automático do caminho,
 * com {detalhe} opcional.  custom: raça aberta, em que o jogador decide
 * se usa magia/feitiçaria (nas demais, o preset manda e as checkboxes somem).
 */
PYRO.racasPadrao = {
  // Humano é uma entrada só: magia e feitiçaria ficam nas checkboxes.
  humano:           { label: "PYRO.Racas.humano",           nome: "PYRO.Racas.Nome.humano",           magia: false, feiticos: false, detalhe: false, custom: true,  tamanhoMin: "pequeno",   tamanhoMax: "medio" },
  elfo:             { label: "PYRO.Racas.elfo",             nome: "PYRO.Racas.Nome.elfo",             magia: true,  feiticos: false, detalhe: true,  custom: false, tamanhoMin: "medio",     tamanhoMax: "medio", recursos: ["energiaNatural"] },
  demiHumano:       { label: "PYRO.Racas.demiHumano",       nome: "PYRO.Racas.Nome.demiHumano",       magia: false, feiticos: false, detalhe: true,  custom: true,  tamanhoMin: "pequeno",   tamanhoMax: "grande" },
};

PYRO.racas = foundry.utils.deepClone(PYRO.racasPadrao);

/**
 * Nome de uma raça com o {detalhe} preenchido: elfo + "Corvo" => "Elfo (Corvo)".
 * A troca é feita à mão porque o padrão nem sempre é chave de tradução: a
 * configuração de raças do mundo salva o texto já resolvido, e
 * game.i18n.format só interpola chaves registradas no catálogo — num padrão
 * literal o "{detalhe}" ficaria por preencher. Detalhe vazio também não deixa
 * um "Elfo ()" para trás.
 */
PYRO.nomeDaRaca = (raca, detalhe) => {
  const preset = PYRO.racas?.[raca];
  if (!preset) return "";
  const modelo = game.i18n.localize(preset.nome ?? preset.label ?? "");
  return modelo
    .replace(/\{detalhe\}/g, (detalhe ?? "").trim())
    .replace(/\(\s*\)/g, "")
    .trim();
};

/**
 * Tamanhos que uma raça aceita, do mínimo ao máximo configurados. É o que
 * alimenta o dropdown na ficha do caminho racial: um humano não aparece com
 * a opção Gigante, então não dá para escolher por engano.
 *
 * Raça fora da tabela (criada pelo mestre sem faixa, ou apagada depois) libera
 * a lista inteira.
 */
PYRO.faixaTamanho = raca => {
  const ordem = Object.keys(PYRO.tamanhos);
  const preset = PYRO.racas?.[raca];
  if (!preset) return ordem;
  let min = ordem.indexOf(preset.tamanhoMin);
  let max = ordem.indexOf(preset.tamanhoMax);
  if (min < 0) min = 0;
  if (max < 0) max = ordem.length - 1;
  // Faixa configurada ao contrário ainda produz algo usável.
  if (min > max) [min, max] = [max, min];
  return ordem.slice(min, max + 1);
};

/**
 * Encaixa um tamanho na faixa da raça, puxando para a borda mais próxima.
 * Trocar um Demi-Humano gigante para Humano vira Médio, e não um valor
 * inválido gravado na ficha.
 */
PYRO.tamanhoNaFaixa = (raca, tamanho) => {
  const faixa = PYRO.faixaTamanho(raca);
  if (faixa.includes(tamanho)) return tamanho;
  const ordem = Object.keys(PYRO.tamanhos);
  const atual = ordem.indexOf(tamanho);
  return atual >= 0 && atual > ordem.indexOf(faixa[faixa.length - 1])
    ? faixa[faixa.length - 1]
    : faixa[0];
};
