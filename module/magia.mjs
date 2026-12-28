/**
 * Regras de magia (SRD 8): escalonamentos das runas e das formas, o círculo,
 * o custo e a sobrecarga de uma magia, e a conjuração em si, com o card de
 * chat.
 *
 * Uma magia é feita na hora, a partir das runas da ficha: um ou mais
 * elementos, uma ou mais formas e os modificadores. O que muda numa
 * combinação (Fogo com Cone, Fogo + Vento com Linha) fica guardado como
 * ajuste na runa ou no ator (ver ajusteDaFrase), e não num item à parte.
 */
import { PYRO } from "./config.mjs";
import { esc, loc } from "./ui.mjs";
import { juntarDados, rolarFormula, chaveVariavel } from "./dados.mjs";
import {
  htmlEfeitosDeUso, htmlEfeitosDeRegra, bonusDeDano, multiplicadoresDeDano,
  aplicarMultDeDano, ajustesDeAtributo, ajustesDeCusto, custoAjustado,
  operacoesDeAlcance, alcanceAjustado
} from "./efeitos.mjs";
import { htmlBotaoSobrecarga, htmlBotaoMira, conferirMira, motivoDaMira } from "./teste.mjs";
import { htmlLinhaDeDT } from "./resistencia.mjs";
import { flagsDoSistema } from "./sistema.mjs";
import { htmlClasseDaRolagem, flagsDaClasse } from "./progressao.mjs";
import { acoesComConfusao } from "./condicoes.mjs";
import { htmlBotaoArea } from "./area.mjs";
import { rolarLocalDoGolpe } from "./armadura.mjs";
import { ndComEstresse } from "./estresse.mjs";


/** Tipo de dano que desliga a rolagem: a runa só produz efeito e números. */
export const SEM_DANO = "nenhum";

/**
 * Ícone do botão de uma regra que não é condição, e por isso não tem imagem em
 * PYRO.condicoes. É o mesmo ícone do efeito que o clique cria.
 */
const IMG_DE_REGRA = {
  defesaTerra: "icons/svg/shield.svg",
  mental: "icons/svg/daze.svg"
};

/**
 * A @variável que cada regra publica. Só as que não se chamam igual: o nome da
 * regra da terra é "defesaTerra", mas a Intenção que a alimenta é a Defesa
 * Física, e é esse nome que um efeito escreveria.
 */
const CHAVE_DA_REGRA = {
  defesaTerra: "defesaFisica",
  mental: "condicoesMentais"
};

/* -------------------------------------------------------------------------- */
/*  Escalonamentos                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Valor de um escalonamento na Intenção N:
 *   floor(base + porIntencao x (N - 1))
 * O arredondamento é do total, não só do incremento: com base 0,5 e aumento
 * 0,5 a corrente do raio sai 0 na Intenção 1, 1 na 2, 1 na 3 e 2 na 4.
 */
function valorScaling(scaling, intencao) {
  return arredondar(scaling, scaling.base + scaling.porIntencao * (intencao - 1));
}

/** Para baixo (SRD 1.6), em meios metros quando o escalonamento é fracionado. */
const arredondar = (scaling, valor) =>
  (scaling?.fracionado ? Math.floor(valor * 2) / 2 : Math.floor(valor));

/** As medidas que o Dividir reparte quando a forma é de área (SRD 8.8). */
const MEDIDAS_DIVISIVEIS = new Set(["raio", "comprimento", "raioInterno"]);

/**
 * O que os modificadores postos numa forma fazem com um número dela (SRD
 * 8.8). Longo dobra o alcance e Persistente a duração a cada uso; Amplo soma
 * raio na forma de raio; Dividir reparte a área entre os pedaços.
 */
function comModificadores(pr, chave, valor) {
  const mods = pr.mods ?? {};
  let v = valor;
  if (mods.longo && chave === "alcance") v *= 2 ** mods.longo;
  if (mods.persistente && chave === "duracao") v *= 2 ** mods.persistente;
  if (mods.amplo && pr.forma?.amplo === "raio" && chave === "raio") v += mods.amplo;
  if (mods.dividir && pr.forma?.dividir === "area" && MEDIDAS_DIVISIVEIS.has(chave)) {
    v = Math.floor((v / (1 + mods.dividir)) * 2) / 2;
  }
  return v;
}

/**
 * A Intenção com que os números da runa são calculados: a efetiva (já com o
 * que o Toque emprestou) vezes o multiplicador do reforço.
 *
 * O multiplicador conta como Intenção a mais, e não como fator sobre o
 * valor, como o Esforço das técnicas soma graus em vez de multiplicar o
 * traço: uma Linha de 6 com +4 por Intenção, reforçada (x2), vale 10 na
 * Intenção 1 e ganha 8 por Intenção, e não 12 com +8. A base não dobra.
 * Limite seguro, sobrecarga e custo continuam lendo a Intenção declarada,
 * e o dano também: nele o multiplicador dobra os dados (ver dadosDeDano).
 */
export function intencaoDosNumeros(pr, intencao = pr.intencaoEfetiva ?? pr.intencao) {
  return intencao * (pr.efeitoMult ?? 1);
}

/**
 * Valor de um escalonamento na conjuração: a Intenção dos números (ver
 * intencaoDosNumeros) e o que os modificadores fazem com ele.
 * @param {object} pr entrada de calc.porRuna.
 */
export function valorEfetivo(pr, scaling) {
  return comModificadores(pr, chaveVariavel(scaling.nome), valorScaling(scaling, intencaoDosNumeros(pr)));
}

/**
 * Multiplicador do dano de um escalonamento com dados: a Intenção não soma
 * dados, ela multiplica o total rolado, 1 + porIntencao x (Intenção - 1).
 * É a Intenção declarada: no dano o multiplicador já dobrou os dados.
 */
export function fatorDeDano(pr, scaling) {
  const intencao = pr.intencaoEfetiva ?? pr.intencao;
  return 1 + (Number(scaling.porIntencao) || 0) * (intencao - 1);
}

/**
 * Quantos dados o dano rola: a base mais os dados do Potente, vezes o
 * multiplicador do reforço (o Potente entra antes dos multiplicadores, SRD
 * 8.8). O Fogo reforçado rola 6d6 onde o comum rola 3d6.
 */
export function dadosDeDano(pr, scaling) {
  const base = (Number(scaling.base) || 0) + (Number(pr.dadosExtra) || 0);
  return Math.max(1, Math.round(base * (pr.efeitoMult ?? 1)));
}

/** O fator como texto pt-BR para a mesa ler ("2", "1,75"). */
export const fatorPtBR = fator =>
  fator.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Escalonamento de uma runa pela chave de variável ("alcance", "raio"). */
export function scalingPorChave(scalings, chave) {
  return (scalings ?? []).find(sc => chaveVariavel(sc.nome) === chave) ?? null;
}

/**
 * Chaves de escalonamento que o sistema lê como bônus fixo num teste, em vez
 * de número solto no card:
 *
 *   nd         soma na DT para resistir à magia.
 *   mira       soma no teste de mira, escrito de várias formas na mesa
 *              ("Bônus na Mira", "Bonus de mira", "Bônus Mira").
 *
 * Casar por nome de escalonamento, e não por nome de runa, é o que permite um
 * gesto novo entrar no compêndio já funcionando.
 */
export const CHAVE_ND = "nd";
const CHAVES_MIRA = /^bonus(Na|De|Da)?Mira$|^mira$/;

/** O escalonamento é um bônus de mira, em qualquer das grafias aceitas? */
export function ehBonusDeMira(nome) {
  return CHAVES_MIRA.test(chaveVariavel(nome));
}

/**
 * Bônus fixos que a frase soma aos testes: a DT da magia e o teste de mira.
 * Somam entre runas — dois gestos precisos somam os dois bônus.
 */
export function bonusDeTestes(porRuna) {
  let nd = 0;
  let mira = 0;
  for (const pr of porRuna) {
    for (const sc of pr.scalings ?? []) {
      const chave = chaveVariavel(sc.nome);
      if (chave === CHAVE_ND) nd += valorEfetivo(pr, sc);
      else if (ehBonusDeMira(sc.nome)) mira += valorEfetivo(pr, sc);
    }
  }
  return { nd, mira };
}

/**
 * A forma empresta Intenção a uma runa da magia? É o que o Toque faz, e o que
 * qualquer forma com um escalonamento "Intenção extra" passa a fazer: a
 * regra vive no número, então uma forma nova com esse escalonamento já
 * funciona sem o sistema conhecer o nome dela.
 * @param {object} pr entrada de calc.porRuna.
 */
export function emprestaIntencao(pr) {
  return !!pr?.ehForma && !!scalingPorChave(pr.scalings, "intencaoExtra");
}

/**
 * O que uma runa produz por Intenção quando ela nasce ou troca de elemento,
 * ou de forma. Os números do elemento são configuração do mundo; os da forma
 * vêm da tabela de formas (PYRO.formasMagia). Forma nova nasce sem
 * escalonamento, e a mesa escreve os números dela.
 * @param {string} chave o elemento (subtipo) ou a forma que o gesto personaliza.
 */
export function scalingsPadrao(tipoRuna, chave) {
  if (tipoRuna === "forma") {
    return (PYRO.formasMagia[chave]?.scalings ?? []).map(sc => ({ ...sc, nome: loc(sc.nome) }));
  }
  if (tipoRuna !== "elemento") return [];
  const cfg = PYRO.elementos[chave];
  if (!cfg) return [];
  return [
    ...(cfg.faces
      ? [{ nome: loc("PYRO.Scaling.Dano"), base: cfg.base, porIntencao: cfg.porIntencao, faces: cfg.faces }]
      : []),
    // Efeitos próprios do elemento que também escalam (corrente do raio).
    ...(cfg.extras ?? []).map(extra => ({ ...extra, nome: loc(extra.nome) }))
  ];
}

/* -------------------------------------------------------------------------- */
/*  Variáveis publicadas para os efeitos                                       */
/* -------------------------------------------------------------------------- */

// chaveVariavel mora em dados.mjs: quem lê efeitos também precisa dela.
export { chaveVariavel };

/** Variáveis que toda conjuração publica, independente das runas usadas. */
export const VARIAVEIS_CONJURACAO = [
  "intencao", "intencaoMax", "circulo", "mana", "acoes", "danoTotal", "cura"
];

/**
 * Chaves que este item vai publicar no card. O construtor de efeitos usa isso
 * para listar o que dá para referenciar sem o jogador ter que adivinhar.
 */
export function variaveisDoItem(item) {
  const chaves = new Set(VARIAVEIS_CONJURACAO);
  const juntar = lista => {
    for (const sc of lista ?? []) {
      const chave = chaveVariavel(sc.nome);
      if (chave) chaves.add(chave);
    }
  };

  if (item?.type === "runa") {
    juntar(item.system.scalings);
    // Os números das formas também entram: a runa sai sempre com uma.
    for (const forma of Object.values(PYRO.formasMagia)) {
      juntar(forma.scalings.map(sc => ({ nome: loc(sc.nome) })));
    }
  }
  return [...chaves];
}

/**
 * Os números de cada runa da conjuração, separados por runa: "@runas.cone.
 * comprimento" é o comprimento do Cone e "@runas.linha.comprimento" o da
 * Linha, cada um com a Intenção posta nele. As variáveis soltas do card
 * juntam os escalonamentos de mesmo nome e ficam com o maior, e numa frase
 * de Cone e Linha isso faria as duas formas crescerem juntas.
 *
 * A chave é o nome da runa; duas runas de mesmo nome viram "cone" e
 * "cone2". Escalonamento de dado vale a quantidade de dados.
 */
export function variaveisDasRunas(calc) {
  const runas = {};
  for (const { pr, chave } of chavesDasRunas(calc)) {
    const valores = { intencao: pr.intencaoEfetiva ?? pr.intencao };
    for (const sc of pr.scalings ?? []) {
      const nome = chaveVariavel(sc.nome);
      if (!nome) continue;
      valores[nome] = sc.faces > 0 ? dadosDeDano(pr, sc) : valorEfetivo(pr, sc);
    }
    runas[chave] = valores;
  }
  return runas;
}

/**
 * Cada runa da conjuração com a chave dela em @runas (ver variaveisDasRunas).
 * A forma do sistema usa a própria chave ("@runas.cone.comprimento"), que não
 * muda quando a mesa renomeia o gesto.
 */
function chavesDasRunas(calc) {
  const usadas = new Set();
  return (calc?.porRuna ?? []).map(pr => {
    const base = pr.chaveVar || chaveVariavel(pr.item.system.palavra || pr.item.name) || "runa";
    let chave = base;
    for (let n = 2; usadas.has(chave); n++) chave = `${base}${n}`;
    usadas.add(chave);
    return { pr, chave };
  });
}

/**
 * A duração que alguma runa ou forma da magia escreve, para a área durar o
 * mesmo: "Duração (segundos)" do Imbuir, "Duração (minutos)" de uma forma da
 * mesa. A unidade sai do parêntese do nome; sem ela, turnos. Segundos viram
 * turnos aqui, porque a área conta em turnos, minutos ou horas.
 * @returns {{valor: number, unidade: string}|null}
 */
export function duracaoDasRunas(calc) {
  for (const pr of calc?.porRuna ?? []) {
    const sc = (pr.scalings ?? []).find(s => chaveVariavel(s.nome) === "duracao");
    if (!sc) continue;
    const valor = valorEfetivo(pr, sc);
    const texto = PYRO.normalizarTexto(sc.nome);
    if (/seg/.test(texto)) return { valor: Math.floor(valor / PYRO.SEGUNDOS_POR_TURNO), unidade: "turnos" };
    const unidade = /hora/.test(texto) ? "horas" : /min/.test(texto) ? "minutos" : "turnos";
    return { valor, unidade };
  }
  return null;
}

/**
 * O que uma runa produz, em texto curto ("9d6 calor", "raio 2m"). Alimenta a
 * prévia do conjurador: o jogador vê o efeito antes de gastar mana, e não só
 * depois no card do chat. É a mesma conta da conjuração, sobre os mesmos
 * escalonamentos.
 * @param {object} pr entrada de calc.porRuna.
 */
export function previaRuna(pr) {
  const tipoChave = tipoDanoDaRuna(pr);
  const semDano = tipoChave === SEM_DANO;
  const tipo = tipoChave && !semDano
    ? loc(PYRO.tiposDano[tipoChave]?.label ?? `PYRO.Dano.${tipoChave}`) : "";
  // Runa sem dano não rola nada: só os escalonamentos numéricos aparecem.
  const texto = (pr.scalings ?? []).map(sc => {
    if (sc.faces > 0 && semDano) return null;
    if (sc.faces > 0) {
      const dados = dadosDeDano(pr, sc);
      const fator = fatorDeDano(pr, sc);
      const mult = fator === 1 ? "" : ` x${fatorPtBR(fator)}`;
      return `${dados}d${sc.faces}${mult}${tipo ? ` ${tipo}` : ""}`;
    }
    const valor = valorEfetivo(pr, sc);
    const nome = sc.nome?.trim();
    return nome ? `${nome} ${valor}` : String(valor);
  }).filter(Boolean).join(" · ");
  return texto || (semDano ? loc("PYRO.Dano.nenhum") : "");
}

/**
 * Os números que os modificadores dão a uma forma e que não são escalonamento
 * dela (SRD 8.8): o raio em volta do alvo, a grossura da linha e a abertura do
 * cone do Amplo; os alvos ou as áreas do Dividir; as aplicações do
 * Persistente numa forma instantânea. O que é escalonamento (alcance,
 * duração, raio) já mudou dentro de valorEfetivo.
 * @returns {{nome: string, valor: number}[]}
 */
export function linhasDosModificadores(pr) {
  const mods = pr.mods ?? {};
  const forma = pr.forma ?? {};
  const linhas = [];
  if (mods.amplo) {
    const amplo = {
      raioAlvo: { nome: "PYRO.Magia.Mod.RaioAlvo", valor: mods.amplo },
      grossura: { nome: "PYRO.Magia.Mod.Grossura", valor: 1 + mods.amplo },
      abertura: { nome: "PYRO.Magia.Mod.Abertura", valor: 60 + 60 * mods.amplo }
    }[forma.amplo];
    if (amplo) linhas.push(amplo);
  }
  if (mods.dividir && forma.dividir) {
    linhas.push({
      nome: forma.dividir === "alvos" ? "PYRO.Magia.Mod.Alvos" : "PYRO.Magia.Mod.Areas",
      valor: 1 + mods.dividir
    });
  }
  // Magia instantânea: cada uso dobra as aplicações, uma por turno.
  if (mods.persistente && !scalingPorChave(pr.scalings, "duracao")) {
    linhas.push({ nome: "PYRO.Magia.Mod.Aplicacoes", valor: 2 ** mods.persistente });
  }
  return linhas.map(l => ({ ...l, nome: loc(l.nome) }));
}

/**
 * O que a frase inteira produz, já juntado: dados de mesmo tipo numa fórmula
 * só, escalonamentos de mesmo nome numa linha só.
 *
 * É o que o card do chat publica e o que a prévia do Conjurador mostra — a
 * mesma conta, feita uma vez. Dois gestos que aumentam a Duração aparecem
 * somados nos dois lugares, e uma runa que teima em sair sozinha na prévia
 * também sai sozinha no card, que é onde o erro fica visível.
 *
 * @param {object} calc saída de calcular().
 * @param {object[]} [bonusDano] bônus de dano de efeitos, que entram nos grupos.
 * @param {object[]} [opsAlcance] o que os efeitos fazem com o alcance da
 *   frase, já na ordem (ver operacoesDeAlcance).
 * @returns {{danos: object[], numeros: object[], subjulgares: object[],
 *            efeitos: string[], publicados: object[], regras: object[]}}
 */
export function resumoDaFrase(calc, { bonusDano = [], opsAlcance = [] } = {}) {
  const gruposDeDano = new Map();
  const numeros = new Map();
  const efeitos = [];
  const subjulgares = [];
  const publicados = [];
  const regras = [];

  /*
   * O grupo junta parcelas do mesmo tipo E mesmo multiplicador: a rolagem é
   * uma só por grupo, e um fator diferente não teria como multiplicar só a
   * parte dele de um total já somado. Bônus de efeito entram com fator 1.
   */
  const somarDano = (tipo, parte, origem, nomeScaling = null, fator = 1) => {
    const chave = `${tipo}|${fator}`;
    const grupo = gruposDeDano.get(chave)
      ?? { tipo, fator, partes: [], origens: new Set(), scalings: new Set() };
    grupo.partes.push(parte);
    grupo.origens.add(origem);
    if (nomeScaling) grupo.scalings.add(nomeScaling);
    gruposDeDano.set(chave, grupo);
  };

  const somarNumero = (nome, valor, origem) => {
    const grupo = numeros.get(nome) ?? { valor: 0, origens: new Set() };
    grupo.valor += valor;
    grupo.origens.add(origem);
    numeros.set(nome, grupo);
  };

  /*
   * Mais de uma fonte de dano na mesma frase: cada uma rende 75% (SRD 8.6).
   * Fonte é a runa de elemento que rola dados de dano ou de cura. Duas runas
   * de Fogo são duas fontes; a de Morte não é, porque o Subjulgar não causa
   * dano direto, e a runa marcada como "não causa dano" também não.
   */
  const ehFonteDeDano = pr => pr.item.system.tipoRuna === "elemento" && !pr.subjulgar
    && pr.tipoDano !== SEM_DANO && (pr.scalings ?? []).some(sc => sc.faces > 0);
  const fatorDasFontes = calc.porRuna.filter(ehFonteDeDano).length > 1 ? PYRO.FATOR_VARIOS_ELEMENTOS : 1;

  for (const pr of calc.porRuna) {
    const sys = pr.item.system;
    const nomeRuna = sys.palavra || pr.item.name;
    // Tipo "Não causa dano": os dados não são rolados, o resto continua.
    const semDano = pr.tipoDano === SEM_DANO;
    const tipoDano = tipoDanoDaRuna(pr);
    const elCfg = sys.tipoRuna === "elemento" ? PYRO.elementos[sys.subtipo] : null;

    for (const sc of pr.scalings) {
      if (sc.faces > 0) {
        if (semDano) continue;
        /*
         * Dano não escala em dados: a base é fixa e a Intenção multiplica
         * o TOTAL. O floor mora na própria fórmula,
         * então o total da rolagem já sai certo para tudo que o lê — os
         * botões de aplicar, as @variáveis, os 6 do fogo.
         */
        const dados = dadosDeDano(pr, sc);
        // Só as fontes de dano perdem com a mistura; os dados de um gesto, não.
        const fator = fatorDeDano(pr, sc) * (ehFonteDeDano(pr) ? fatorDasFontes : 1);
        // A fórmula fica só com os dados (já com o reforço); o
        // fator da Intenção viaja ao lado e multiplica o total na hora de
        // rolar — o card mostra "6d6" e a linha do multiplicador embaixo.
        const formula = `${dados}d${sc.faces}`;
        // Subjulgar não causa dano direto: cada rolagem é comparada com a
        // vida do alvo por si, então fica fora do agrupamento.
        if (pr.subjulgar) subjulgares.push({ nomeRuna, formula, fator });
        else somarDano(tipoDano, formula, nomeRuna, sc.nome, fator);
        continue;
      }
      const valor = valorEfetivo(pr, sc);
      /*
       * Três Intenções não viram número solto no card, porque já apareceram
       * em outro lugar: ND e bônus de mira entraram nos testes, e a que
       * alimenta um botão de regra (o Molhado da água, a Friagem do gelo) já
       * está escrita no próprio botão. Todas continuam publicadas como
       * @variável para os efeitos.
       */
      const chave = chaveVariavel(sc.nome);
      // Intenção que alimenta um botão de regra já está escrita no botão —
      // mas só quando ela rendeu alguma coisa: valendo 0 não há botão, e
      // esconder o número deixaria a Intenção invisível no card.
      const daRegra = !!PYRO.regrasDeIntencao[chave] && valor > 0;
      if (chave === CHAVE_ND || ehBonusDeMira(sc.nome) || daRegra) {
        publicados.push({ nome: sc.nome, valor });
        // A regra vira botão no card e linha na prévia: sem isso o Molhado da
        // água só apareceria depois da mana gasta.
        if (daRegra) regras.push({ nome: sc.nome, valor, origem: nomeRuna });
        continue;
      }
      somarNumero(sc.nome || loc("PYRO.Scaling.Efeito"), valor, nomeRuna);
    }

    if (elCfg?.efeito) efeitos.push(loc(elCfg.efeito));

    // O que os modificadores rendem na forma além dos números dela.
    for (const linha of linhasDosModificadores(pr)) somarNumero(linha.nome, linha.valor, nomeRuna);
  }

  /*
   * Bônus de dano de efeitos ("Foco em Fogo: 2d6") entram no grupo do tipo
   * deles, e não como uma rolagem à parte: quem recebe o dano soma uma vez só.
   */
  for (const bonus of bonusDano) {
    somarDano(bonus.tipo || [...gruposDeDano.values()][0]?.tipo || "", bonus.formula, bonus.nome);
  }

  /*
   * Metros de efeito entram na linha de alcance que a frase já tem, e não
   * criam uma: um efeito de "+1 m" numa magia de toque não inventa um alcance
   * para ela — o que não chega longe continua não chegando.
   */
  if (opsAlcance.length) {
    for (const [nome, grupo] of numeros) {
      if (chaveVariavel(nome) !== "alcance") continue;
      const antes = grupo.valor;
      grupo.valor = alcanceAjustado([{ ordem: PYRO.ORDEM_BASE, valor: antes }], opsAlcance);
      if (grupo.valor === antes) continue;
      // O efeito entra como origem junto das runas: é dele que vêm os metros
      // a mais, e a linha do card já mostra de onde cada número saiu.
      for (const op of opsAlcance) grupo.origens.add(op.nome);
    }
  }

  return {
    danos: [...gruposDeDano.values()].map(grupo => ({
      tipo: grupo.tipo,
      fator: grupo.fator,
      rotulo: grupo.tipo
        ? loc(PYRO.tiposDano[grupo.tipo]?.label ?? `PYRO.Dano.${grupo.tipo}`)
        : loc("PYRO.Item.Dano"),
      origens: [...grupo.origens],
      scalings: [...grupo.scalings],
      formula: juntarDados(grupo.partes)
    })),
    numeros: [...numeros].map(([nome, grupo]) => ({
      nome,
      valor: grupo.valor,
      origens: [...grupo.origens]
    })),
    subjulgares,
    efeitos,
    publicados,
    regras
  };
}

/**
 * Tabela de Subjulgar: para cada DET de alvo, o multiplicador, o resultado já
 * multiplicado e até quanto de PV máximo o alvo pode ter para sofrer cada
 * patamar (25%, 50% e 100% da vida máxima dele).
 */
export function tabelaSubjulgar(det, total) {
  const linhas = [];
  for (const faixa of PYRO.faixasSubjulgar) {
    const alvo = det - faixa.dif;
    // DET mínimo é 1: faixas impossíveis não entram.
    if (!faixa.faixa && alvo < 1) continue;
    if (faixa.faixa === "abaixo" && alvo < 1) continue;

    const mult = faixa.mult ?? PYRO.multiplicadorSubjulgar(faixa.dif);
    const valor = Math.floor(total * mult);
    const rotuloAlvo = faixa.faixa === "acima" ? `≥ ${Math.max(1, alvo)}`
      : faixa.faixa === "abaixo" ? `≤ ${alvo}`
      : `${alvo}`;

    linhas.push({
      alvo: rotuloAlvo,
      mult,
      valor,
      // Efeito dispara quando o valor alcança X% da vida máxima do alvo,
      // ou seja, quando a vida máxima dele é no máximo valor / X%.
      apavorado: valor > 0 ? valor * 4 : 0,
      desmaiado: valor > 0 ? valor * 2 : 0,
      subjugado: valor
    });
  }

  // Linha compacta: a barra de chat é estreita demais para uma tabela de 6 colunas.
  const corpo = linhas.map(l => l.mult === 0
    ? `<li class="sub-nulo">${loc("PYRO.Subjulgar.DetAlvo")} ${l.alvo} — ${loc("PYRO.Subjulgar.SemEfeito")}</li>`
    : `<li>
        <div class="sub-topo">
          <span class="sub-det">${loc("PYRO.Subjulgar.DetAlvo")} ${l.alvo}</span>
          <span class="sub-mult">${l.mult}x</span>
          <strong class="sub-valor">${l.valor}</strong>
        </div>
        <div class="sub-limiares">
          ${loc("PYRO.Subjulgar.Apavora")} ${l.apavorado}
          · ${loc("PYRO.Subjulgar.Desmaia")} ${l.desmaiado}
          · ${loc("PYRO.Subjulgar.Subjuga")} ${l.subjugado}
        </div>
      </li>`
  ).join("");

  return `<div class="pyro-subjulgar">
    <p class="pyro-subjulgar-titulo">${loc("PYRO.Subjulgar.Titulo", { det, total })}</p>
    <ul class="sub-linhas">${corpo}</ul>
    <p class="sub-legenda">${loc("PYRO.Subjulgar.Legenda")}</p>
  </div>`;
}

/* -------------------------------------------------------------------------- */
/*  Formas, círculo e ajustes                                                 */
/* -------------------------------------------------------------------------- */

/**
 * As formas que a ficha pode usar: todas as do sistema (SRD 8.7), mais os
 * gestos de forma da ficha. Um gesto com a chave de uma forma do sistema
 * troca só os números e o nome dela; um gesto sem chave conhecida é uma
 * forma nova, com o círculo escrito nele.
 * @returns {Record<string, object>} { chave: { chave, label, circulo,
 *   scalings, maos, amplo, dividir, area, item } }
 */
export function formasDisponiveis(actor) {
  const formas = {};
  for (const [chave, cfg] of Object.entries(PYRO.formasMagia)) {
    formas[chave] = {
      ...cfg, chave, label: loc(cfg.label), maos: 1, item: null,
      scalings: scalingsPadrao("forma", chave)
    };
  }
  for (const item of actor?.items ?? []) {
    if (item.type !== "runa" || item.system.tipoRuna !== "forma") continue;
    /*
     * Gesto sem forma escolhida mas com o nome de uma do sistema (o Apertar
     * do compêndio, de antes de a forma entrar na tabela) personaliza essa
     * forma, em vez de aparecer como uma segunda de mesmo nome.
     */
    const peloNome = PYRO.normalizarTexto(item.system.palavra || item.name);
    const base = formas[item.system.forma] ?? (item.system.forma ? null
      : Object.values(formas).find(f => !f.item
        && (f.chave === peloNome || PYRO.normalizarTexto(f.label) === peloNome)) ?? null);
    const chave = base ? base.chave : `item-${item.id}`;
    formas[chave] = {
      ...(base ?? {}),
      chave,
      label: item.system.palavra || item.name,
      circulo: base ? base.circulo : (Number(item.system.circulo) || 1),
      maos: Number(item.system.maos ?? 1),
      scalings: foundry.utils.deepClone(item.system.scalings ?? []),
      item
    };
  }
  return formas;
}

/**
 * O maior círculo que a magia pode ter (SRD 8.4): a DET de quem conjura, mais
 * 1 a cada 5 níveis da runa, até 9. Com mais de uma runa vale o limite da
 * mais fraca, porque a magia inteira precisa caber em cada uma delas.
 * @param {Item[]} runas os elementos da magia.
 */
export function circuloMaximo(actor, runas = []) {
  const det = Number(actor?.system?.det) || 0;
  const limites = runas.filter(Boolean).map(runa => det
    + Math.floor((Number(runa.system?.progresso?.nivel) || 0) / PYRO.NIVEIS_POR_CIRCULO));
  const limite = limites.length ? Math.min(...limites) : det;
  return Math.min(PYRO.CIRCULO_MAX, Math.max(0, limite));
}

/** As runas da combinação são estas, em qualquer ordem? */
const mesmasRunas = (a, b) => a.length === b.length && a.every(id => b.includes(id));

/**
 * A combinação guardada no ator para estas runas com uma das formas da magia,
 * ou null. A primeira forma que tem combinação manda.
 * @param {string[]} runaIds
 * @param {string[]} formas chaves das formas da magia.
 */
export function combinacaoDe(actor, runaIds, formas) {
  const lista = actor?.system?.combinacoes ?? [];
  for (const gesto of formas) {
    const achada = lista.find(c => c.gesto === gesto && mesmasRunas(c.runas ?? [], runaIds));
    if (achada) return achada;
  }
  return null;
}

/**
 * O ajuste que vale para esta magia, já no formato do cálculo:
 *   { origem, gesto, combinacao, porRuna: { id: { scalings, tipoDano,
 *     subjulgar } }, formaScalings, usaDt, resistencias }
 *
 * Com duas runas ou mais, a combinação do ator. Com uma, o ajuste da runa
 * para a primeira forma que tiver um. Sem ajuste, origem null e tudo vem
 * das runas e das formas como estão.
 */
export function ajusteDaFrase(actor, runas, formas) {
  const vazio = { origem: null, gesto: null, combinacao: null, porRuna: {} };
  if (!runas.length || !formas.length) return vazio;
  if (runas.length > 1) {
    const combo = combinacaoDe(actor, runas.map(r => r.id), formas);
    if (!combo) return vazio;
    const a = combo.ajustes ?? {};
    return {
      ...vazio, ...a, origem: "combinacao", gesto: combo.gesto, combinacao: combo,
      porRuna: a.porRuna ?? {}
    };
  }
  const runa = runas[0];
  for (const gesto of formas) {
    const a = runa.system.gestos?.[gesto];
    if (!a) continue;
    return {
      ...vazio, origem: "gesto", gesto,
      formaScalings: a.formaScalings, usaDt: a.usaDt, resistencias: a.resistencias,
      porRuna: { [runa.id]: { scalings: a.scalings, tipoDano: a.tipoDano, subjulgar: a.subjulgar } }
    };
  }
  return vazio;
}

/** Lista de escalonamentos válida, ou null (o ajuste não mexe nela). */
const listaOuNada = lista => (Array.isArray(lista) ? lista : null);

/**
 * A magia montada a partir do estado do Conjurador, com os ajustes já
 * aplicados: é a entrada de calcular() e de conjurar().
 * @param {object} estado { runas: [{id, intencao}], formas: [{chave,
 *   intencao}], modificadores: [{chave, usos, forma, tipo}], alvoToque }
 */
export function montarFrase(actor, estado) {
  const disponiveis = formasDisponiveis(actor);
  const runas = (estado.runas ?? [])
    .map(r => ({ item: actor.items.get(r.id), intencao: Math.max(1, Number(r.intencao) || 1) }))
    .filter(r => r.item?.type === "runa" && r.item.system.tipoRuna === "elemento");
  const formas = (estado.formas ?? [])
    .map(f => ({ forma: disponiveis[f.chave], intencao: Math.max(1, Number(f.intencao) || 1) }))
    .filter(f => f.forma);
  const ajuste = ajusteDaFrase(actor, runas.map(r => r.item), formas.map(f => f.forma.chave));
  for (const r of runas) {
    const a = ajuste.porRuna?.[r.item.id] ?? {};
    r.scalings = listaOuNada(a.scalings);
    if (a.tipoDano !== undefined) r.tipoDano = a.tipoDano;
    if (a.subjulgar !== undefined) r.subjulgar = !!a.subjulgar;
  }
  for (const f of formas) {
    if (f.forma.chave === ajuste.gesto) f.scalings = listaOuNada(ajuste.formaScalings);
  }
  const daPrimeira = runas[0]?.item.system;
  return {
    runas, formas,
    modificadores: (estado.modificadores ?? []).filter(m => PYRO.modificadoresMagia[m.chave]),
    alvoToque: estado.alvoToque ?? null,
    ajuste,
    // Resistência: a do ajuste, ou a da primeira runa.
    usaDt: ajuste.usaDt ?? daPrimeira?.usaDt ?? true,
    resistencias: listaOuNada(ajuste.resistencias) ?? daPrimeira?.resistencias ?? []
  };
}

/* -------------------------------------------------------------------------- */
/*  Cálculo (compartilhado entre a prévia do Conjurador e a conjuração)       */
/* -------------------------------------------------------------------------- */

/**
 * Uma forma como entrada do cálculo. A forma do sistema não tem item: o
 * objeto tem o que o resto do código lê de uma runa (nome, palavra, tipo).
 */
function itemDaForma(forma) {
  if (forma.item) return forma.item;
  return {
    id: `forma:${forma.chave}`, name: forma.label, uuid: null, pseudo: true,
    system: { tipoRuna: "forma", palavra: forma.label, subtipo: "", maos: forma.maos ?? 1, scalings: forma.scalings }
  };
}

/**
 * Tudo que a magia custa e produz antes de rolar (SRD 8.3 a 8.8):
 *
 *   círculo   soma dos círculos das formas, +1 por uso de modificador.
 *   custo     cada runa e cada forma paga N(N+1)/2, com N = Intenção +
 *             círculo - 1. Mana e estamina no mesmo valor.
 *   ações     1 + soma dos círculos base das formas.
 *   sobrecarga  Intenção acima do limite seguro, por runa e por forma. O
 *             círculo não entra nela, e o teste é contra 10 + as Intenções.
 *
 * @param {object} frase saída de montarFrase.
 * @param {object} [opcoes]
 * @param {boolean} [opcoes.reforco] gastar o recurso de reforço junto.
 */
export function calcular(actor, frase, { reforco = false } = {}) {
  const fatorReforco = reforco ? (Number(PYRO.reforcoDeMagia?.fator) || 1) : 1;
  const limite = actor.system.sobrecargaLimite;
  const runas = frase.runas ?? [];
  const formas = frase.formas ?? [];
  const mods = (frase.modificadores ?? [])
    .map(m => ({ ...m, usos: Math.max(0, Math.floor(Number(m.usos) || 0)) }))
    .filter(m => m.usos > 0 && PYRO.modificadoresMagia[m.chave]);

  const circuloBase = formas.reduce((t, f) => t + (Number(f.forma.circulo) || 1), 0);
  const usosDeModificador = mods.reduce((t, m) => t + m.usos, 0);
  const circulo = circuloBase + usosDeModificador;
  const circuloMax = circuloMaximo(actor, runas.map(r => r.item));

  const porRuna = [];
  const entrar = (item, intencao, extra) => {
    const N = intencao + Math.max(1, circulo) - 1;
    const pr = {
      item, intencao, intencaoEfetiva: intencao, limite,
      custo: PYRO.custoIntencao(N), nCusto: N,
      excesso: Math.max(0, intencao - limite),
      efeitoMult: fatorReforco, mods: {}, dadosExtra: 0,
      ...extra
    };
    porRuna.push(pr);
    return pr;
  };
  for (const r of runas) {
    const sys = r.item.system;
    entrar(r.item, r.intencao, {
      scalings: r.scalings ?? sys.scalings ?? [],
      subjulgar: r.subjulgar ?? sys.subjulgar ?? false,
      tipoDano: r.tipoDano ?? sys.tipoDano ?? ""
    });
  }
  const entradasDeForma = formas.map(f => entrar(itemDaForma(f.forma), f.intencao, {
    ehForma: true, forma: f.forma, chaveVar: f.forma.item ? "" : f.forma.chave,
    scalings: f.scalings ?? f.forma.scalings ?? [], subjulgar: false, tipoDano: SEM_DANO
  }));

  /*
   * Cada modificador vale numa forma escolhida (SRD 8.8). Sem escolha, ou
   * com uma forma que saiu da magia, vale na primeira.
   */
  let divisorMira = 1;
  let aprimorado = 0;
  let tipoSobreposto = "";
  for (const m of mods) {
    const alvo = entradasDeForma.find(pr => pr.forma.chave === m.forma) ?? entradasDeForma[0];
    // O que o modificador faz é a regra dele: o nome e a chave são da mesa.
    const cfgMod = PYRO.modificadoresMagia[m.chave];
    const regra = cfgMod?.regra || m.chave;
    if (alvo) alvo.mods[regra] = (alvo.mods[regra] ?? 0) + m.usos;
    // Os de efeito na magia inteira: dados, mira e DT.
    if (regra === "potente") for (const pr of porRuna) if (!pr.ehForma) pr.dadosExtra += m.usos;
    if (regra === "preciso") divisorMira *= 2 ** m.usos;
    if (regra === "aprimorado") aprimorado += m.usos;
    if (regra === "trocaTipo") tipoSobreposto ||= cfgMod.tipo || m.tipo || "";
  }
  for (const pr of porRuna) pr.tipoSobreposto = tipoSobreposto;

  /*
   * Toque: cada Intenção acima da primeira dá +1 de Intenção a uma runa
   * escolhida (SRD 8.7). O aumento só vale para os efeitos: custo, limite e
   * sobrecarga leem a Intenção declarada.
   */
  for (const toque of porRuna.filter(emprestaIntencao)) {
    const extra = valorEfetivo(toque, scalingPorChave(toque.scalings, "intencaoExtra"));
    const alvo = porRuna.find(pr => !pr.ehForma && pr.item.id === frase.alvoToque)
      ?? porRuna.find(pr => !pr.ehForma);
    if (alvo && extra > 0) alvo.intencaoEfetiva += extra;
  }

  const bonus = bonusDeTestes(porRuna);
  const itens = itensDaFrase({ porRuna });
  const ajustes = ajustesDeCusto(actor, itens);
  const custoBase = porRuna.reduce((t, pr) => t + pr.custo, 0);
  const custoMana = custoAjustado(custoBase, ajustes.mana);
  // Cada forma ocupa as mãos do gesto dela, e cada modificador uma.
  const maos = entradasDeForma.reduce((t, pr) => t + (Number(pr.forma.maos) || 1), 0) + mods.length;
  const acoesBase = custoAjustado(1 + circuloBase, ajustes.acoes);

  return {
    porRuna,
    circulo,
    circuloMax,
    excedeCirculo: circulo > circuloMax,
    custoTotal: custoMana,
    custoBase,
    // Conjurar cansa o corpo na mesma medida: cada ponto de mana custa um de
    // estamina, já sobre o custo ajustado.
    custoEstamina: custoAjustado(custoMana, ajustes.estamina),
    reforco,
    custoReforco: reforco ? custoAjustado(custoMana, ajustes[PYRO.reforcoDeMagia.recurso]) : 0,
    sobrecarga: porRuna.reduce((t, pr) => t + pr.excesso, 0),
    somaIntencoes: porRuna.reduce((t, pr) => t + pr.intencao, 0),
    maos,
    modificadores: mods,
    divisorMira,
    bonusMira: bonus.mira,
    // A confusão cobra a ação extra por último, sobre o que já foi ajustado.
    acoes: acoesComConfusao(actor, acoesBase),
    acoesBase,
    nd: 10 + porRuna.reduce((t, pr) => t + pr.intencao, 0),
    // DT para resistir: a SAB de quem conjura (SRD 8.6), mais o Aprimorado e
    // os escalonamentos de ND.
    dt: actor.system.atributos.sab.total + bonus.nd + aprimorado * PYRO.ND_POR_APRIMORADO,
    temElemento: runas.length > 0,
    temForma: formas.length > 0
  };
}

/** Os itens de verdade da magia (runas e gestos da ficha), sem as formas do sistema. */
export function itensDaFrase(calc) {
  return (calc?.porRuna ?? []).map(pr => pr.item).filter(item => item && !item.pseudo);
}

/** Os elementos da magia: são eles que sobem de nível e que contam o uso. */
export const runasDaFrase = calc => (calc?.porRuna ?? []).filter(pr => !pr.ehForma).map(pr => pr.item);

/* -------------------------------------------------------------------------- */
/*  Conjuração                                                                */
/* -------------------------------------------------------------------------- */

/**
 * A magia impõe condições mentais? É o botão de Mente que as entrega, com o
 * teste e a aplicação dele, e é por isso que o card não repete a oferta de
 * resistir logo acima.
 */
export function temRegraMental(calc) {
  return (calc?.porRuna ?? []).some(pr => (pr.scalings ?? []).some(sc =>
    PYRO.regrasDeIntencao[chaveVariavel(sc.nome)]?.regra === "mental"
    && valorEfetivo(pr, sc) > 0));
}

/**
 * A magia causa dano mental? É o que decide se a conjuração precisa escolher
 * qual recurso do alvo o dano drena (SRD §6).
 */
export function temDanoMental(porRuna) {
  return porRuna.some(pr => tipoDanoDaRuna(pr) === "mental");
}

/**
 * O tipo do dano que uma runa da magia causa.
 *
 * Só elemento herda tipo de dano da tabela: a forma não causa dano. Um
 * modificador de troca de tipo (pr.tipoSobreposto, ver calcular) muda o dano
 * físico para outro físico; energia e mental ficam como estão (SRD 8.6).
 */
export function tipoDanoDaRuna(pr) {
  const sys = pr.item.system;
  const elemento = sys.tipoRuna === "elemento" ? PYRO.elementos[sys.subtipo] : null;
  const tipo = pr.tipoDano || elemento?.tipoDano || "";
  const novo = pr.tipoSobreposto;
  const fisico = chave => PYRO.tiposDano[chave]?.categoria === "fisico";
  return novo && fisico(tipo) && fisico(novo) ? novo : tipo;
}

/** Quantos 6 saíram na rolagem: é por 6 que o fogo aumenta o Queimando. */
function contarSeis(roll) {
  let total = 0;
  for (const dado of roll.dice) {
    for (const resultado of dado.results) {
      if (resultado.active !== false && resultado.result === 6) total++;
    }
  }
  return total;
}

/** O ator tem o recurso que reforça magias? Só quem o recebe de um caminho. */
export function podeReforcar(actor) {
  const chave = PYRO.reforcoDeMagia?.recurso;
  return !!chave && (actor?.system?.recursosConcedidos ?? []).includes(chave);
}

/** Nome do recurso de reforço como a mesa o configurou ("Energia Natural"). */
export function rotuloDoReforco() {
  const chave = PYRO.reforcoDeMagia?.recurso;
  return game.i18n.localize(PYRO.recursosCustom?.[chave]?.label ?? `PYRO.Recursos.${chave}`);
}

/**
 * A área que o botão do card põe no mapa, tirada das formas da magia: a
 * linha da Linha e do Muro, o cone do Cone, o círculo da Esfera, da Aura e do
 * Anel, já com o que os modificadores fizeram (Amplo, Dividir, Persistente).
 * Projétil e Toque só ganham área com o Amplo, que abre um raio em volta do
 * alvo. Null quando nenhuma forma tem área.
 */
export function areaDaFrase(calc, nome) {
  const formas = [];
  let presa = false;
  let alvos = 1;
  const medida = (pr, chave) => {
    const sc = scalingPorChave(pr.scalings, chave);
    return sc ? valorEfetivo(pr, sc) : 0;
  };
  const vazia = tipo => ({
    tipo, raio: 1, comprimento: 6, largura: 1, angulo: 60, divisoes: 1, x: 0, y: 0, rotacao: 0
  });
  for (const pr of calc.porRuna.filter(p => p.ehForma)) {
    const cfg = pr.forma.area;
    const mods = pr.mods ?? {};
    if (pr.forma.dividir === "area" && mods.dividir) alvos = Math.max(alvos, 1 + mods.dividir);
    if (!cfg) {
      if (mods.amplo && pr.forma.amplo === "raioAlvo") formas.push({ ...vazia("circulo"), raio: mods.amplo });
      continue;
    }
    const forma = vazia(cfg.tipo);
    const tamanho = medida(pr, cfg.medida) + (cfg.soma ? medida(pr, cfg.soma) : 0);
    if (cfg.tipo === "circulo") forma.raio = tamanho;
    else forma.comprimento = tamanho;
    if (cfg.tipo === "cone" && pr.forma.amplo === "abertura") forma.angulo = 60 + 60 * (mods.amplo ?? 0);
    if (cfg.tipo === "linha" && pr.forma.amplo === "grossura") forma.largura = 1 + (mods.amplo ?? 0);
    if (cfg.presa) presa = true;
    formas.push(forma);
  }
  if (!formas.length) return null;
  const duracao = duracaoDasRunas(calc) ?? { valor: 1, unidade: "turnos" };
  const valor = Math.max(1, Math.floor(duracao.valor));
  return {
    nome, formas, presa,
    duracao: { valor, unidade: duracao.unidade, turnos: valor * (PYRO.unidadesDeManutencao[duracao.unidade]?.turnos ?? 1) },
    alvos: presa ? 1 : alvos
  };
}

/**
 * Conjura a magia: confere, cobra ações, mana e estamina, rola os dados e
 * publica o card no chat.
 * @param {object} frase saída de montarFrase.
 * @param {object} [opcoes]
 * @param {string} [opcoes.nome] o nome que a mesa deu a esta magia.
 * @param {boolean} [opcoes.rolarDano] false só anuncia os dados.
 * @param {string} [opcoes.recursoMental] o recurso que o dano mental drena.
 * @param {boolean} [opcoes.usaDt] a magia impõe teste de resistência.
 * @param {boolean} [opcoes.reforco] gastar o recurso de reforço junto.
 * @returns {Promise<ChatMessage|false|undefined>} false quando nada saiu e a
 *   janela deve ficar aberta.
 */
export async function conjurar(actor, frase, {
  nome = null, rolarDano = true, recursoMental = "mana", usaDt = frase.usaDt ?? true, reforco = false
} = {}) {
  if (!actor.podeAgir()) return false;
  const calc = calcular(actor, frase, { reforco: reforco && podeReforcar(actor) });
  const recursos = actor.system.recursos;

  // Toda magia precisa de ao menos um Elemento e uma Forma (SRD 8.2).
  if (!calc.temElemento || !calc.temForma) {
    ui.notifications.warn(loc("PYRO.Avisos.ElementoEForma"));
    return false;
  }
  if (calc.excedeCirculo) {
    ui.notifications.warn(loc("PYRO.Avisos.CirculoAlto", { circulo: calc.circulo, max: calc.circuloMax }));
    return false;
  }
  if (calc.custoTotal > recursos.mana.value) {
    ui.notifications.warn(loc("PYRO.Avisos.SemMana", { custo: calc.custoTotal, mana: recursos.mana.value }));
    return false;
  }
  // Conferido antes das ações, como a mana: sem o reforço, nada é gasto.
  const chaveReforco = PYRO.reforcoDeMagia.recurso;
  const temReforco = recursos[chaveReforco]?.value ?? 0;
  if (calc.custoReforco > temReforco) {
    ui.notifications.warn(loc("PYRO.Avisos.SemRecurso", {
      recurso: rotuloDoReforco(), custo: calc.custoReforco, atual: temReforco
    }));
    return false;
  }
  const maosDisponiveis = actor.system.maosDisponiveis ?? actor.system.maos ?? 2;
  if (calc.maos > maosDisponiveis) {
    ui.notifications.warn(loc("PYRO.Avisos.SemMaos", { usadas: calc.maos, maos: maosDisponiveis }));
    return false;
  }

  /*
   * Sem teste de sobrecarga a conjuração é rotineira por regra (SRD 8.5).
   * Com ele, quem mede a dificuldade é o próprio teste, e a classe e o
   * "contar uso" vão para o card dele.
   */
  const classe = calc.sobrecarga > 0 ? null : "rotineira";
  const runas = runasDaFrase(calc);
  const itens = itensDaFrase(calc);

  /* --- Ações do turno, e depois a mana (a magia sai de qualquer jeito) ---- */
  const gasto = await actor.gastarAcoes(calc.acoes);
  if (!gasto.ok) return false;
  // Estamina que falta sai da vida, como em qualquer outro custo de estamina.
  const pago = await actor.pagarCustos({
    mana: calc.custoTotal, estamina: calc.custoEstamina, [chaveReforco]: calc.custoReforco
  });
  if (!pago) return false;

  /* --- Montagem do card e rolagens ---------------------------------------- */
  const rolls = [];
  const partes = [];
  // Totais separados: o menu do chat aplica dano ou cura sem somar o teste.
  const danos = [];
  let totalCura = 0;
  // A cura que a runa manda para a Vida, e não para a Guarda.
  let totalCuraVida = 0;

  /*
   * Variáveis desta conjuração, publicadas nas flags do card. Um efeito de uso
   * pode escrever "@alcance" ou "@intencao" no valor, e o número certo entra
   * quando alguém clica em aplicar.
   */
  const variaveis = {
    intencao: calc.somaIntencoes,
    intencaoMax: calc.porRuna.reduce((m, pr) => Math.max(m, pr.intencao), 0),
    circulo: calc.circulo,
    mana: calc.custoTotal,
    estamina: calc.custoEstamina,
    // Quanto do recurso de reforço foi gasto: zero quando a magia saiu sem ele.
    reforco: calc.custoReforco,
    acoes: calc.acoes,
    danoTotal: 0,
    cura: 0,
    // Os números de cada runa e forma, sem juntar os de mesmo nome.
    runas: variaveisDasRunas(calc)
  };
  // Duas runas com o mesmo escalonamento (dois alcances): vale o maior.
  const publicar = (nomeVar, valor) => {
    const chave = chaveVariavel(nomeVar);
    if (!chave || !Number.isFinite(valor)) return;
    variaveis[chave] = Math.max(variaveis[chave] ?? Number.NEGATIVE_INFINITY, valor);
  };

  const titulo = nome
    ? esc(nome)
    : calc.porRuna.map(pr => esc(pr.item.system.palavra || pr.item.name)).join(" ");
  partes.push(`<header class="pyro-magia-titulo">
    <h3>${titulo}</h3>
    <span class="pyro-magia-meta">${loc("PYRO.Magia.CirculoN", { n: calc.circulo })} · ${
      gasto.texto ? loc("PYRO.Chat.CustoMagia", { mana: calc.custoTotal, acoes: gasto.texto })
      : loc("PYRO.Chat.CustoMana", { mana: calc.custoTotal })}${
      pago.daEstamina > 0 ? ` · ${loc("PYRO.Chat.CustoMagiaEstamina", { valor: pago.daEstamina })}` : ""}${
      pago.dosPv > 0 ? ` · ${loc("PYRO.Chat.CustoMagiaPv", { valor: pago.dosPv })}` : ""}${
      calc.custoReforco > 0 ? ` · ${loc("PYRO.Chat.CustoMagiaReforco", {
        valor: calc.custoReforco, recurso: rotuloDoReforco(), fator: PYRO.reforcoDeMagia.fator
      })}` : ""}${
      calc.acoes > calc.acoesBase ? ` · ${loc("PYRO.Mental.ConfusaoAcao")}` : ""}</span>
  </header>`);

  const linhas = calc.porRuna.map(pr => {
    const sys = pr.item.system;
    const tipo = loc(PYRO.tiposRuna[sys.tipoRuna] ?? "");
    return `<li><strong>${esc(sys.palavra || pr.item.name)}</strong>
      <span class="pyro-runa-meta">${tipo} · ${loc("PYRO.Magia.Intencao")} ${pr.intencao}
      · ${pr.custo} ${loc("PYRO.Recursos.mana")}</span></li>`;
  }).join("");
  const textoMods = calc.modificadores.map(m => {
    const alvo = calc.porRuna.find(pr => pr.ehForma && pr.forma.chave === m.forma)
      ?? calc.porRuna.find(pr => pr.ehForma);
    return `${loc(PYRO.modificadoresMagia[m.chave].label)}${m.usos > 1 ? ` x${m.usos}` : ""}${
      alvo ? ` (${esc(alvo.item.system.palavra || alvo.item.name)})` : ""}`;
  }).join(", ");
  partes.push(`<ul class="pyro-runas-usadas">${linhas}</ul>`);
  if (textoMods) partes.push(`<p class="pyro-nota">${loc("PYRO.Magia.ModificadoresUsados", { lista: textoMods })}</p>`);

  /*
   * DT para resistir: a SAB de quem conjura (SRD 8.6), mais Aprimorado e
   * bônus. Nem toda magia impõe resistência, então a linha só sai quando esta
   * conjuração usa DT. Magia mental é resistida com SAB, no lugar da esquiva.
   */
  const resistencias = usaDt ? (frase.resistencias ?? []) : [];
  if (usaDt) {
    const ehMental = temDanoMental(calc.porRuna);
    // A magia de Mente tem o teste dela, com o botão que aplica as condições
    // (ver mente.mjs): um segundo botão de resistir seria um teste que não
    // resolve nada, ao lado de um que resolve.
    partes.push(htmlLinhaDeDT(calc.dt, temRegraMental(calc) ? [] : resistencias,
      ehMental ? ` ${loc("PYRO.Magia.DTMental")}` : ""));
  }

  // Bônus de mira que as runas somam: o teste é feito à parte.
  if (calc.bonusMira) {
    partes.push(`<p class="pyro-nota">${loc("PYRO.Magia.BonusMira", { valor: calc.bonusMira })}</p>`);
  }

  // Teste de sobrecarga: falhar custa exaustão, nunca a magia. O dado é
  // rolado pelo botão, quando o conjurador estiver pronto para encará-lo.
  if (calc.sobrecarga > 0) {
    partes.push(htmlBotaoSobrecarga({
      atorUuid: actor.uuid,
      // Todos os elementos da magia contam o uso no card do teste.
      itemUuid: runas.map(r => r.uuid).filter(Boolean).join(","),
      atributo: "sab",
      nd: calc.nd,
      estresse: calc.sobrecarga,
      // "+2 SAB nesta runa" vale no teste que ela obriga.
      bonusAtributo: ajustesDeAtributo(actor, itens).sab ?? 0,
      motivo: loc("PYRO.Sobrecarga.Pendente", { nivel: calc.sobrecarga, nd: ndComEstresse(actor, calc.nd) })
    }));
  }

  /* --- Números e dados da magia, já juntados ------------------------------ */
  const resumo = resumoDaFrase(calc, {
    bonusDano: rolarDano ? bonusDeDano(actor, itens) : [],
    opsAlcance: operacoesDeAlcance(actor, itens)
  });

  for (const { nome: nomeVar, valor } of resumo.publicados) publicar(nomeVar, valor);
  for (const numero of resumo.numeros) {
    publicar(numero.nome, numero.valor);
    const origens = numero.origens.map(esc).join(", ");
    partes.push(`<p class="pyro-forma"><strong>${esc(numero.nome)}</strong> — ${origens}: ${numero.valor}</p>`);
  }

  /*
   * Pontaria: a mesma regra de qualquer ataque. Com um alvo marcado além da
   * zona livre da criatura a magia pede o teste; sem alvo, só quando ela tem
   * alcance bastante para chegar lá. O Preciso divide o ND do teste (SRD
   * 8.8). O teste sai em nome do primeiro elemento.
   */
  const alcanceDaFrase = resumo.numeros
    .find(n => chaveVariavel(n.nome) === "alcance")?.valor ?? 0;
  const mira = conferirMira(actor, alcanceDaFrase);
  if (mira.pede && runas[0]) {
    partes.push(htmlBotaoMira({
      atorUuid: actor.uuid,
      itemUuid: runas[0].uuid,
      distancia: mira.distancia ?? "",
      limite: mira.limite,
      alcance: alcanceDaFrase,
      motivo: motivoDaMira(mira),
      divisor: calc.divisorMira
    }));
  }

  /* --- Dano, um bloco por tipo -------------------------------------------- */
  let seis = 0;
  // Os 6 contam por tipo de dano: o Queimando do fogo nasce dos dados de calor,
  // e não de um 6 rolado no gelo que veio junto na mesma magia.
  const seisPorTipo = new Map();
  const dadosDaRolagem = runas[0]?.getRollData?.() ?? actor.getRollData();
  for (const { tipo, fator, rotulo, formula, scalings, origens: nomes } of resumo.danos) {
    const origens = nomes.map(esc).join(", ");
    const multTexto = fator !== 1
      ? loc("PYRO.Magia.MultDanoLinha", { fator: fatorPtBR(fator) }) : "";
    if (!rolarDano) {
      partes.push(`<p class="pyro-forma"><strong>${rotulo}</strong> — ${origens}: ${formula}${multTexto ? ` · ${multTexto}` : ""} (${loc("PYRO.Chat.NaoRolado")})</p>`);
      continue;
    }
    const roll = await rolarFormula(formula, dadosDaRolagem);
    rolls.push(roll);
    // A Intenção multiplica o total rolado; o card mostra a rolagem crua e a
    // linha do multiplicador embaixo explica o número final.
    const total = fator === 1 ? roll.total : Math.floor(roll.total * fator);
    if (tipo === "cura") totalCura += total;
    else if (tipo === "curaVida") totalCuraVida += total;
    else {
      // A fórmula acompanha o total: é dela que o Molhado tira o dado a somar.
      danos.push({ tipo, total, formula });
      const doGrupo = contarSeis(roll);
      seis += doGrupo;
      seisPorTipo.set(tipo, (seisPorTipo.get(tipo) ?? 0) + doGrupo);
    }
    // O total do grupo vale para cada escalonamento que entrou nele.
    for (const nomeSc of scalings) publicar(nomeSc, total);
    partes.push(`<div class="pyro-dano dano-${tipo || "simples"}">
      <p><strong>${rotulo}</strong> — ${origens}: ${formula}</p>
      ${await roll.render()}
      ${fator !== 1 ? `<p class="pyro-nota">${loc("PYRO.Magia.MultDano", {
        fator: fatorPtBR(fator), antes: roll.total, depois: total
      })}</p>` : ""}
    </div>`);
  }

  // Multiplicadores de dano dos efeitos, sobre o total já rolado.
  for (const nota of aplicarMultDeDano(danos, multiplicadoresDeDano(actor, itens))) {
    partes.push(`<p class="pyro-nota">${nota}</p>`);
  }

  variaveis.danoTotal = danos.reduce((total, d) => total + d.total, 0);
  variaveis.cura = totalCura + totalCuraVida;
  // "Para cada 6 rolado" é regra do fogo: só conta os dados de dano.
  if (danos.length) variaveis.seis = seis;

  /* --- Subjulgar: a rolagem é comparada com a vida do alvo ---------------- */
  for (const sub of resumo.subjulgares) {
    if (!rolarDano) {
      partes.push(`<p class="pyro-forma"><strong>${esc(sub.nomeRuna)}:</strong> ${sub.formula} (${loc("PYRO.Chat.NaoRolado")})</p>`);
      continue;
    }
    const roll = await new Roll(sub.formula).evaluate();
    rolls.push(roll);
    const fator = sub.fator ?? 1;
    const total = fator === 1 ? roll.total : Math.floor(roll.total * fator);
    partes.push(`<div class="pyro-dano">
      <p><strong>${esc(sub.nomeRuna)}</strong>: ${sub.formula}</p>
      ${await roll.render()}
      ${fator !== 1 ? `<p class="pyro-nota">${loc("PYRO.Magia.MultDano", {
        fator: fatorPtBR(fator), antes: roll.total, depois: total
      })}</p>` : ""}
    </div>`);
    partes.push(tabelaSubjulgar(actor.system.det, total));
  }

  // Efeito de referência de cada elemento, depois dos números que ele rendeu.
  for (const texto of resumo.efeitos) partes.push(`<p class="pyro-efeito">${texto}</p>`);

  /* --- Efeitos que o card aplica em um clique ----------------------------- */
  /*
   * O número de cada efeito sai do escalonamento da própria runa: a Água diz
   * quanto Molhado dá, o Gelo quanta Friagem. Um botão por regra, e não por
   * runa: duas Águas na mesma magia molham o alvo uma vez só, com a soma.
   */
  const porRegra = new Map();
  const somarRegra = (cfg, valor, sys) => {
    if (valor <= 0) return;
    const atual = porRegra.get(cfg.regra);
    if (atual) {
      atual.valor += valor;
      return;
    }
    porRegra.set(cfg.regra, {
      regra: cfg.regra,
      valor,
      noConjurador: !!cfg.noConjurador,
      img: PYRO.condicoes[cfg.regra]?.img
        ?? PYRO.elementos[sys.subtipo]?.img ?? IMG_DE_REGRA[cfg.regra] ?? "icons/svg/aura.svg"
    });
  };

  /*
   * Queimando é a exceção: ele conta os 6 do dano, não uma Intenção, e cada
   * 6 vale a Intenção da runa em pilhas. Com duas runas do mesmo tipo os 6
   * são contados uma vez só, e vale a maior Intenção entre elas.
   */
  const regraDosSeis = new Map();
  for (const pr of calc.porRuna) {
    const sys = pr.item.system;
    for (const sc of pr.scalings ?? []) {
      const cfg = PYRO.regrasDeIntencao[chaveVariavel(sc.nome)];
      if (cfg) somarRegra(cfg, valorEfetivo(pr, sc), sys);
    }
    const seisCfg = sys.tipoRuna === "elemento" ? PYRO.regraDosSeis[sys.subtipo] : null;
    if (!seisCfg) continue;
    const tipo = tipoDanoDaRuna(pr);
    const intencao = pr.intencaoEfetiva ?? pr.intencao;
    const atual = regraDosSeis.get(tipo);
    if (!atual || intencao > atual.intencao) regraDosSeis.set(tipo, { seisCfg, sys, intencao });
  }
  for (const [tipo, { seisCfg, sys, intencao }] of regraDosSeis) {
    // Botão de zero só engana: fogo sem nenhum 6 não rendeu Queimando.
    somarRegra(seisCfg, (seisPorTipo.get(tipo) ?? 0) * Math.max(1, intencao), sys);
  }

  const efeitosRegra = [...porRegra.values()].map(e => ({
    ...e,
    dt: calc.dt,
    name: loc(`PYRO.Regra.${e.regra}`, { valor: e.valor })
  }));
  // A @variável da Intenção acompanha o botão.
  for (const e of efeitosRegra) publicar(CHAVE_DA_REGRA[e.regra] ?? e.regra, e.valor);
  if (efeitosRegra.length) partes.push(htmlEfeitosDeRegra(efeitosRegra));

  // A área que as formas desenham, com as medidas desta conjuração.
  const area = areaDaFrase(calc, nome || calc.porRuna.map(pr => pr.item.system.palavra || pr.item.name).join(" "));
  partes.push(htmlBotaoArea(area));

  // Onde a magia pega: 1d10, como todo ataque. Em área vale o torso, sem rolar.
  let parteDoGolpe = null;
  if (danos.length && !area) {
    const local = await rolarLocalDoGolpe();
    rolls.push(local.roll);
    parteDoGolpe = local.parte;
    partes.push(local.html);
  }

  // Botões dos efeitos de uso das runas e dos gestos da ficha.
  partes.push(htmlEfeitosDeUso(...itens));
  /*
   * Cada elemento da magia sobe de nível pelo uso (SRD 4.6). Com sobrecarga
   * a classe é null aqui: quem mede a dificuldade é o teste, e é no card
   * dele que os botões de contar aparecem.
   */
  partes.push(htmlClasseDaRolagem(classe, runas));

  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="pyro-chat">${partes.join("")}</div>`,
    rolls,
    flags: flagsDoSistema({
      danos, cura: totalCura, ...(totalCuraVida ? { curaVida: totalCuraVida } : {}), variaveis, efeitosRegra,
      ...(parteDoGolpe ? { parteDoGolpe } : {}),
      // Com o que o alvo resiste, para o botão do card saber o que rolar.
      ...(usaDt ? { resistencia: { nd: calc.dt, opcoes: resistencias } } : {}),
      // Qual recurso o dano mental drena é escolha da conjuração (SRD §6).
      recursoMental,
      ...(area ? { area } : {}),
      ...flagsDaClasse(classe, runas[0] ?? null)
    }),
    sound: CONFIG.sounds.dice
  });
}

/**
 * Abre o Conjurador já com uma runa ou uma forma escolhida. É o que o clique
 * na runa da ficha faz: a magia começa por ela.
 * @param {object} [inicio] { runaId, formaChave }
 */
export async function abrirConjurador(actor, { runaId = null, formaChave = null } = {}) {
  if (!actor) return;
  const { ConjuradorApp } = await import("./apps/conjurador.mjs");
  return new ConjuradorApp({
    actor,
    runas: runaId ? [{ id: runaId, intencao: 1 }] : [],
    formas: formaChave ? [{ chave: formaChave, intencao: 1 }] : []
  }).render(true);
}
