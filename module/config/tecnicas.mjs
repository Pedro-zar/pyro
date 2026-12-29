/**
 * Técnicas: ações base, traços, ônus e técnicas básicas.
 * Parte do PYRO: todas as tabelas escrevem no mesmo objeto (ver config.mjs).
 */
import { PYRO } from "./base.mjs";

/* -------------------------------------------------------------------------- */
/*  Técnicas                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Ações base (SRD Técnicas): a ação em que a técnica foi construída, e de onde
 * ela herda os dados e o alcance. O custo em ações não sai daqui — quem dá a
 * base dele é a arma escolhida (ver PYRO.pontosDeAcoes).
 *
 *   ataca      a técnica rola um ataque da ficha (arma ou desarmado).
 *   reacao     é usada fora do próprio turno, gasta reação em vez de ação, e
 *              diz qual reação a técnica abre (a chave em PYRO.reacoes).
 *   acoes      custo próprio da ação (SRD 5.5 e 5.7): é com ele que a técnica
 *              se compara para dar ou cobrar pontos. Sem ele quem dá o custo
 *              é a arma (Atacar).
 *   estamina   o que a ação cobra por si, somado à estamina dos traços.
 */
PYRO.acoesBaseTecnica = {
  atacar:   { label: "PYRO.Tecnica.Base.atacar",   ataca: true },
  agarrar:  { label: "PYRO.Tecnica.Base.agarrar",  ataca: true, acoes: 3, estamina: 10 },
  mover:    { label: "PYRO.Tecnica.Base.mover",    acoes: 1 },
  saltar:   { label: "PYRO.Tecnica.Base.saltar",   acoes: 3, estamina: 15 },
  bloquear: { label: "PYRO.Tecnica.Base.bloquear", reacao: "bloqueio" },
  esquivar: { label: "PYRO.Tecnica.Base.esquivar", reacao: "esquiva" }
};

/**
 * Técnicas básicas (ver tecnicas-basicas.mjs): todo personagem e todo NPC tem
 * as três, e é só por elas que se ataca com arma, se esquiva e se bloqueia. A
 * chave é a ação base, e o traço é o único que a técnica tem e pode subir.
 */
PYRO.tecnicasBasicas = {
  atacar:   { nome: "PYRO.Tecnica.Basica.atacar",   traco: "potencia", img: "icons/svg/sword.svg" },
  esquivar: { nome: "PYRO.Tecnica.Basica.esquivar", traco: "evasao",   img: "icons/svg/wing.svg" },
  bloquear: { nome: "PYRO.Tecnica.Basica.bloquear", traco: "guarda",   img: "icons/svg/shield.svg" }
};

/**
 * Especificidade (SRD Técnicas): condições impostas ao ataque rendem pontos, e
 * a técnica não funciona fora delas. `filtro` diz qual lista de opções a ficha
 * oferece; a especificidade sem filtro ("nenhuma") aceita qualquer ataque, e
 * "ataque" aponta um ataque nomeado da própria ficha.
 */
PYRO.especificidades = {
  nenhuma:    { label: "PYRO.Tecnica.Espec.nenhuma",    pontos: 0, filtro: "" },
  alcance:    { label: "PYRO.Tecnica.Espec.alcance",    pontos: 1, filtro: "alcance" },
  familia:    { label: "PYRO.Tecnica.Espec.familia",    pontos: 2, filtro: "familia" },
  tipo:       { label: "PYRO.Tecnica.Espec.tipo",       pontos: 3, filtro: "tipo" },
  especifica: { label: "PYRO.Tecnica.Espec.especifica", pontos: 4, filtro: "ataque" }
};

/**
 * Quanto vale mexer no número de ações de uma técnica (SRD Técnicas).
 *
 * Não é um por ação: o que pesa é a fração do turno que a mudança representa.
 * Sair de 1 para 2 ações dobra o custo do golpe, e por isso devolve muito;
 * sair de 4 para 5 acrescenta um quarto, e devolve pouco. Descer é o caminho
 * inverso, e cobra na mesma proporção — uma técnica que faz em 1 ação o que a
 * arma faz em 2 é o que há de mais caro.
 *
 *   subir[n]   pontos que a técnica ganha ao ir de n para n+1 ações
 *   descer[n]  pontos que ela gasta ao ir de n para n-1
 *
 * De 5 para 6 vale o mesmo que de 4 para 5, e não menos: seis ações são o
 * turno inteiro, e abrir mão dele custa mais do que a fração sugere.
 */
PYRO.custoDeAcoes = {
  1: { subir: 5 },
  2: { subir: 3, descer: 5 },
  3: { subir: 2, descer: 3 },
  4: { subir: 1, descer: 2 },
  5: { subir: 1, descer: 1 },
  6: { descer: 1 }
};

/** Um turno tem seis ações: é o teto do que uma técnica pode custar. */
PYRO.ACOES_MAX_TECNICA = 6;

/**
 * Pontos que a diferença entre as ações da arma e as da técnica rende. Positivo
 * quando a técnica é mais lenta que a arma (sobra ponto), negativo quando é
 * mais rápida (custa ponto). Cada degrau é cobrado no seu próprio preço, então
 * ir de 3 para 1 ação custa o degrau 3→2 mais o degrau 2→1.
 */
PYRO.pontosDeAcoes = (base, alvo) => {
  const teto = PYRO.ACOES_MAX_TECNICA;
  const de = Math.min(teto, Math.max(1, Math.round(Number(base) || 0)));
  const para = Math.min(teto, Math.max(1, Math.round(Number(alvo) || 0)));
  let total = 0;
  for (let n = de; n < para; n++) total += PYRO.custoDeAcoes[n]?.subir ?? 0;
  for (let n = de; n > para; n--) total -= PYRO.custoDeAcoes[n]?.descer ?? 0;
  return total;
};

/**
 * Técnica de reação (Bloquear, Esquivar): não há arma com que comparar, e a
 * concessão é gastar mais de uma reação na mesma defesa. Os +3 da segunda
 * reação igualam a especificidade "tipo" e são provisórios, até o
 * balanceamento.
 *
 *   subir[n]   pontos que a técnica ganha ao ir de n para n+1 reações
 */
PYRO.custoDeReacoes = {
  1: { subir: 3 }
};

/** Teto do custo de uma técnica de reação. */
PYRO.REACOES_MAX_TECNICA = 2;

/** Pontos que as reações a mais rendem, contados a partir de uma. */
PYRO.pontosDeReacoes = alvo => {
  const para = Math.min(PYRO.REACOES_MAX_TECNICA, Math.max(1, Math.round(Number(alvo) || 0)));
  let total = 0;
  for (let n = 1; n < para; n++) total += PYRO.custoDeReacoes[n]?.subir ?? 0;
  return total;
};


/**
 * Opções de cada filtro automático (SRD 9.3). Alcance sai do alcance máximo
 * da arma, então o jogador escolhe a condição e o sistema separa as armas
 * sozinho. Família e Tipo são montados na hora (abaixo), porque dependem dos
 * tipos de dano e das classes de arma que o mestre configura.
 */
PYRO.filtrosEspecificidade = {
  alcance: {
    corpoACorpo: "PYRO.Tecnica.Filtro.corpoACorpo",
    distante: "PYRO.Tecnica.Filtro.distante"
  }
};

/**
 * Classes de arma (SRD 9.3): é o que a especificidade Tipo exige ("espadas",
 * "lanças"). A lista padrão é só o começo: o mestre edita nas configurações,
 * e cada arma escolhe a sua.
 */
PYRO.classesArmaPadrao = {
  adagas: "Facas e Adagas",
  espadas: "Espadas",
  machados: "Machados",
  macas: "Maças e Martelos",
  porretes: "Porretes e Bastões",
  lancas: "Lanças",
  haste: "Armas de Haste",
  chicotes: "Chicotes e Correntes",
  punho: "Armas de Punho",
  arcos: "Arcos",
  bestas: "Bestas",
  fundas: "Fundas",
  arremesso: "Armas de Arremesso",
  exoticas: "Exóticas",
  improvisadas: "Improvisadas",
  escudos: "Escudos"
};
PYRO.classesArma = { ...PYRO.classesArmaPadrao };

/** Ataque desarmado como opção do filtro de tipo, ao lado das classes de arma. */
PYRO.FILTRO_DESARMADO = "desarmado";

/** Família de arremesso: vale para a arma marcada como de arremesso. */
PYRO.FILTRO_ARREMESSO = "arremesso";

/** Opções do filtro de tipo: as classes de arma, mais o desarmado. */
PYRO.opcoesFiltroTipo = () => ({
  ...PYRO.classesArma,
  [PYRO.FILTRO_DESARMADO]: "PYRO.Tecnica.Filtro.desarmado"
});

/**
 * Opções do filtro de família: qualquer característica que agrupe armas de
 * classes diferentes. A velocidade (pelo custo em ações), o arremesso e o tipo
 * de dano. O prefixo diz de qual característica é cada valor.
 */
PYRO.opcoesFiltroFamilia = () => ({
  "vel:leve": "PYRO.Tecnica.Filtro.leve",
  "vel:media": "PYRO.Tecnica.Filtro.media",
  "vel:pesada": "PYRO.Tecnica.Filtro.pesada",
  [PYRO.FILTRO_ARREMESSO]: "PYRO.Tecnica.Filtro.arremesso",
  ...Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, v]) =>
    [`dano:${k}`, game.i18n.format("PYRO.Tecnica.Filtro.dano", { tipo: game.i18n.localize(v.label) })]))
});

/** A chave de uma classe de arma a partir do nome: "Maças e martelos" vira "macas-e-martelos". */
PYRO.chaveDaClasse = nome => PYRO.normalizarTexto(nome).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Traços (SRD Técnicas). Cada linha diz o que o traço rende e onde ele cabe:
 *
 *   grupo     agrupa a lista na ficha (ofensivo, mobilidade, defesa).
 *   bases     ações base compatíveis; vazio aceita qualquer uma.
 *   base      o que o grau 1 rende com Esforço 1.
 *   porGrau   quanto o grau seguinte acrescenta à base.
 *   unidade   texto do que o número é ("m", "dados", "x dados de dano").
 *   regra     comportamento que o código aplica além do número; sem `regra` o
 *             traço é só o número no card, que é o caso da maioria.
 *
 * O mestre edita tudo isso em Configurações > Traços de técnica: um traço novo
 * é uma linha a mais aqui, sem código novo — só os quatro com `regra` precisam
 * do sistema para valer.
 */
const traco = (grupo, base, porGrau, unidade, extra = {}) =>
  ({ grupo, base, porGrau, unidade, bases: [], ...extra });

const OFENSIVAS = ["atacar", "agarrar"];

PYRO.tracosTecnicaPadrao = {
  // Ofensivos (ação base Atacar ou Agarrar).
  // Um quarto de multiplicador por vez, aplicado ao TOTAL rolado do golpe:
  // floor(base x mult), junto com os multiplicadores de efeito.
  potencia:     traco("ofensivo", 0.25, 0.25, "PYRO.Tecnica.Un.multDano", { bases: OFENSIVAS, regra: "danoMult" }),
  area:         traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.raio", { bases: OFENSIVAS }),
  cone:         traco("ofensivo", 2, 1, "PYRO.Tecnica.Un.cone", { bases: OFENSIVAS }),
  linha:        traco("ofensivo", 3, 2, "PYRO.Tecnica.Un.linha", { bases: OFENSIVAS }),
  // O número é o alcance menor; o maior é o dobro, como numa arma de tiro.
  alcance:      traco("ofensivo", 5, 5, "PYRO.Tecnica.Un.alcanceMira", { bases: OFENSIVAS, regra: "mira" }),
  alvos:        traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.alvos", { bases: OFENSIVAS }),
  empurrao:     traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.metros", { bases: OFENSIVAS }),
  // O grau 1 é o teste em si; os dados extras começam no grau 2.
  derrubar:     traco("ofensivo", 0, 1, "PYRO.Tecnica.Un.dadosTeste", { bases: OFENSIVAS }),
  sangramento:  traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.sangramento", { bases: OFENSIVAS, regra: "sangramento" }),
  quebraGuarda: traco("ofensivo", 1, 1, "PYRO.Tecnica.Un.bloqueioIgnorado", { bases: OFENSIVAS }),
  // Teste de FOR contra VIG do alvo: começa em 2 desvantagens, e cada grau
  // a mais é uma vantagem. O alvo que falha recebe o botão de Atordoado.
  atordoar:     traco("ofensivo", -2, 1, "PYRO.Tecnica.Un.vantagensAtordoar", { bases: OFENSIVAS, regra: "atordoado" }),
  // Começa em desvantagem: o grau 2 zera e o 3 já é vantagem.
  desarmar:     traco("ofensivo", -1, 1, "PYRO.Tecnica.Un.vantagens", { bases: OFENSIVAS }),

  // Mobilidade e utilidade (qualquer ação base).
  passo:        traco("mobilidade", 2, 2, "PYRO.Tecnica.Un.metros"),
  corrida:      traco("mobilidade", 3, 3, "PYRO.Tecnica.Un.metros", { bases: ["mover"] }),
  salto:        traco("mobilidade", 2, 1, "PYRO.Tecnica.Un.multSalto"),
  vertical:     traco("mobilidade", 2, 2, "PYRO.Tecnica.Un.metrosVertical"),
  queda:        traco("mobilidade", 1, 1, "PYRO.Tecnica.Un.dadosQueda"),
  arrombar:     traco("mobilidade", 1, 1, "PYRO.Tecnica.Un.multObjetos"),
  silencioso:   traco("mobilidade", 1, 1, "PYRO.Tecnica.Un.dadosFurtividade"),

  // Reação e defesa (ação base Bloquear ou Esquivar).
  // Guarda e Evasão fazem com a reação o que a Potência faz com o dano: um
  // décimo de multiplicador por vez sobre o TOTAL rolado, junto com o
  // multiplicador de resultado da própria ficha. A regra é a chave da reação
  // em PYRO.reacoes, que é como a execução acha o traço da reação que abriu.
  guarda:       traco("defesa", 0.25, 0.25, "PYRO.Tecnica.Un.dadosBloqueio", { bases: ["bloquear"], regra: "bloqueio" }),
  evasao:       traco("defesa", 0.25, 0.25, "PYRO.Tecnica.Un.dadosEsquiva", { bases: ["esquivar"], regra: "esquiva" }),
  firmeza:      traco("defesa", 1, 1, "PYRO.Tecnica.Un.dadosFirmeza", { bases: ["bloquear", "esquivar"] })
};

// O nome de cada traço segue a chave, então não vale repeti-lo linha a linha
// na tabela acima — o mestre pode reescrevê-lo na tela de configuração.
for (const [chave, cfg] of Object.entries(PYRO.tracosTecnicaPadrao)) {
  cfg.label = `PYRO.Tecnica.Traco.${chave}`;
}

PYRO.tracosTecnica = foundry.utils.deepClone(PYRO.tracosTecnicaPadrao);

/**
 * Pontos fracos (SRD Técnicas): limitações aceitas na criação que devolvem
 * pontos. Acumulam entre si.
 */
PYRO.onusTecnicaPadrao = {
  posturaUnica:  { label: "PYRO.Tecnica.Onus.posturaUnica",  pontos: 2, regra: "posturaUnica" },
  alvoNoChao:    { label: "PYRO.Tecnica.Onus.alvoNoChao",    pontos: 1 },
  custaPv:       { label: "PYRO.Tecnica.Onus.custaPv",       pontos: 3, regra: "custaPv" },
  umaVezPorCena: { label: "PYRO.Tecnica.Onus.umaVezPorCena", pontos: 3 }
};

PYRO.onusTecnica = foundry.utils.deepClone(PYRO.onusTecnicaPadrao);

/** Custo acumulado de um grau (SRD Técnicas): 1, 3, 6, 10, 15... */
PYRO.custoDoGrau = grau => {
  const g = Math.max(0, Math.round(Number(grau) || 0));
  return (g * (g + 1)) / 2;
};

/**
 * Estamina de um traço no Esforço N (SRD Técnicas): N x (N + 1), ou seja
 * 2, 6, 12, 20, 30 — o custo do nível anterior mais o nível atual duas vezes.
 */
PYRO.custoDoEsforco = esforco => {
  const e = Math.max(0, Math.round(Number(esforco) || 0));
  return e * (e + 1);
};

/**
 * Tabela de Subjulgar: o multiplicador sai da diferença de DET entre quem
 * conjura e quem recebe (usuário − alvo).
 *
 * A ordem é a das linhas no chat, do alvo mais forte para o mais fraco. As
 * duas pontas são abertas e por isso marcadas com `faixa`: contra alguém dois
 * pontos de DET acima ou mais a magia não faz nada, e a partir de cinco pontos
 * abaixo o multiplicador para de crescer.
 *
 * Multiplicador e linha moram juntos de propósito: em duas listas, mexer numa
 * e esquecer a outra seria um erro que ninguém veria na mesa.
 */
PYRO.faixasSubjulgar = [
  { dif: -2, mult: 0,    faixa: "acima" },
  { dif: -1, mult: 0.25 },
  { dif:  0, mult: 0.5 },
  { dif:  1, mult: 1 },
  { dif:  2, mult: 2 },
  { dif:  3, mult: 4 },
  { dif:  4, mult: 5 },
  { dif:  5, mult: 10,   faixa: "abaixo" }
];

/** Multiplicador de Subjulgar por diferença de DET (usuário − alvo). */
PYRO.multiplicadorSubjulgar = dif => {
  // Fora das pontas vale a ponta: a tabela não continua além delas.
  const primeira = PYRO.faixasSubjulgar[0];
  const ultima = PYRO.faixasSubjulgar[PYRO.faixasSubjulgar.length - 1];
  const d = Math.min(ultima.dif, Math.max(primeira.dif, Math.round(dif ?? 0)));
  return PYRO.faixasSubjulgar.find(f => f.dif === d)?.mult ?? 0;
};

/**
 * Condições do sistema (SRD §11; Desmaiado vem de Subjulgar). Registradas em
 * CONFIG.statusEffects no init: aparecem no HUD do token e o construtor de
 * efeitos as aplica via statuses. O comportamento mecânico de cada uma ainda
 * não existe — por ora são marcadores visíveis no token e na ficha.
 */
PYRO.condicoes = {
  queimando: { label: "PYRO.Condicoes.queimando", img: "icons/svg/fire.svg" },
  // Cada pilha tira 1 de PV por turno, direto, por um minuto (ver tempo.mjs).
  sangramento: { label: "PYRO.Condicoes.sangramento", img: "icons/svg/blood.svg" },
  molhado:   { label: "PYRO.Condicoes.molhado",   img: "icons/svg/acid.svg" },
  friagem:   { label: "PYRO.Condicoes.friagem",   img: "icons/svg/frozen.svg" },
  irritado:  { label: "PYRO.Condicoes.irritado",  img: "icons/svg/combat.svg" },
  inseguro:  { label: "PYRO.Condicoes.inseguro",  img: "icons/svg/downgrade.svg" },
  apavorado: { label: "PYRO.Condicoes.apavorado", img: "icons/svg/terror.svg" },
  culpado:   { label: "PYRO.Condicoes.culpado",   img: "icons/svg/degen.svg" },
  insensato: { label: "PYRO.Condicoes.insensato", img: "icons/svg/daze.svg" },
  abatido:   { label: "PYRO.Condicoes.abatido",   img: "icons/svg/unconscious.svg" },
  confuso:   { label: "PYRO.Condicoes.confuso",   img: "icons/svg/stoned.svg" },
  desmaiado: { label: "PYRO.Condicoes.desmaiado", img: "icons/svg/unconscious.svg" },
  // Limiares de vida (SRD Atributos): metade e um quarto. Não fazem nada por
  // si — são o gancho de habilidades que reagem a um aliado ferido.
  ensanguentado: { label: "PYRO.Condicoes.ensanguentado", img: "icons/svg/blood.svg" },
  machucado: { label: "PYRO.Condicoes.machucado", img: "icons/svg/bones.svg" },
  // Acumula em níveis: cada nível tira 1 de todos os testes (ver efeitos.mjs).
  exausto:   { label: "PYRO.Condicoes.exausto",   img: "icons/svg/sleep.svg" },
  // Nível 1 ou 2, até o fim da rodada (SRD 6.3, ver aplicarAtordoado).
  atordoado: { label: "PYRO.Condicoes.atordoado", img: "icons/svg/paralysis.svg" },
  // Vantagem em Furtividade e 2 desvantagens em quem mira nela (SRD 6.3).
  invisivel: { label: "PYRO.Condicoes.invisivel", img: "icons/svg/invisible.svg" },
  // Uma vantagem por Mirar no próximo tiro; qualquer outra ação desfaz (SRD 5.4).
  mirando:   { label: "PYRO.Condicoes.mirando",   img: "icons/svg/target.svg" },
  // Tomar cobertura: dados de Esquivar e Bloquear dobrados até a próxima
  // ação (SRD 5.6). Reagir não tira a cobertura.
  coberto:   { label: "PYRO.Condicoes.coberto",   img: "icons/svg/castle.svg" }
};

/**
 * Partes do corpo (SRD 5.4): a penalidade de mirar em cada uma, no lugar da
 * vantagem do Mirar, e as faces do 1d10 que acertam cada uma num golpe sem
 * mira.
 */
PYRO.partesDoGolpe = {
  cabeca:        { label: "PYRO.Golpe.cabeca",        mira: -6, faces: [1] },
  torso:         { label: "PYRO.Golpe.torso",         mira: -1, faces: [2, 3, 4] },
  bracoDireito:  { label: "PYRO.Golpe.bracoDireito",  mira: -3, faces: [5] },
  bracoEsquerdo: { label: "PYRO.Golpe.bracoEsquerdo", mira: -3, faces: [6] },
  pernaDireita:  { label: "PYRO.Golpe.pernaDireita",  mira: -2, faces: [7, 8] },
  pernaEsquerda: { label: "PYRO.Golpe.pernaEsquerda", mira: -2, faces: [9, 10] }
};

/** A parte que o 1d10 de localização acertou. */
PYRO.parteDoDado = face =>
  Object.keys(PYRO.partesDoGolpe).find(k => PYRO.partesDoGolpe[k].faces.includes(face)) ?? "torso";

/**
 * Alvos disponíveis no construtor de efeitos, por categoria.
 * Só campos base: Active Effects são aplicados antes de prepareDerivedData,
 * então mexer em derivados (PV máximo, velocidade, pool) não gruda — o jeito
 * é alterar o atributo ou o bônus correspondente.
 */
/**
 * As perícias que uma linha de efeito pode mirar: as da ficha de quem está
 * criando o efeito, ou as do diretório quando o efeito nasce num item solto.
 * A chave é o nome normalizado, porque é assim que o sistema acha perícias
 * (ver periciaPorNome) — o efeito copiado para outra ficha segue valendo.
 */
const alvosDePericia = ator => {
  const daFicha = ator?.items?.filter?.(i => i.type === "pericia") ?? [];
  const fonte = daFicha.length ? daFicha : (game.items?.filter(i => i.type === "pericia") ?? []);
  const saida = {};
  for (const p of [...fonte].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))) {
    saida[PYRO.normalizarTexto(p.name)] ??= p.name;
  }
  return saida;
};

PYRO.alvosEfeito = {
  atributos: {
    label: "PYRO.Efeitos.Cat.atributos",
    // O alvo é o bônus, não o valor digitado: o efeito vira +X ao lado da
    // base na ficha, em vez de sobrescrever o número do jogador.
    alvos: Object.fromEntries(Object.entries(PYRO.atributos)
      .map(([k, label]) => [`system.atributos.${k}.bonus`, label]))
  },
  /*
   * Função, como a de Custo: os recursos de raça são configuração do mundo e
   * entram aqui sozinhos, cada um com a linha de máximo dele, como os do
   * sistema. Uma lista congelada no carregamento perderia o recurso que a
   * mesa criou depois.
   */
  recursos: {
    label: "PYRO.Efeitos.Cat.recursos",
    alvos: () => ({
      "system.recursos.pv.bonus": "PYRO.Efeitos.Alvo.pvBonus",
      "system.pvPorVigBonus": "PYRO.Efeitos.Alvo.pvPorVigBonus",
      "system.recursos.guarda.bonus": "PYRO.Efeitos.Alvo.guardaBonus",
      "system.guardaPorIntBonus": "PYRO.Efeitos.Alvo.guardaPorIntBonus",
      "system.guardaPorAgiBonus": "PYRO.Efeitos.Alvo.guardaPorAgiBonus",
      "system.recursos.estamina.bonus": "PYRO.Efeitos.Alvo.estaminaBonus",
      "system.estaminaPorVigBonus": "PYRO.Efeitos.Alvo.estaminaPorVigBonus",
      "system.recursos.mana.bonus": "PYRO.Efeitos.Alvo.manaBonus",
      "system.recursos.energia.bonus": "PYRO.Efeitos.Alvo.energiaBonus",
      "system.recursos.vontade.bonus": "PYRO.Efeitos.Alvo.vontadeBonus",
      ...Object.fromEntries(Object.entries(PYRO.recursosCustom ?? {}).map(([chave, cfg]) => [
        `system.recursos.${chave}.bonus`,
        game.i18n.format("PYRO.Efeitos.Alvo.recursoBonus", { nome: game.i18n.localize(cfg.label) })
      ])),
      "system.regeneracao": "PYRO.Efeitos.Alvo.regeneracao"
    })
  },
  defesasCategoria: {
    label: "PYRO.Efeitos.Cat.defesasCategoria",
    alvos: Object.fromEntries(Object.entries(PYRO.categoriasDano)
      .map(([k, label]) => [`system.defesas.categorias.${k}`, label]))
  },
  defesasTipo: {
    label: "PYRO.Efeitos.Cat.defesasTipo",
    alvos: Object.fromEntries(Object.entries(PYRO.tiposDano)
      .map(([k, cfg]) => [`system.defesas.tipos.${k}`, cfg.label]))
  },
  /*
   * Reação conta dado, não ponto. Na linha dos dados, somar põe dados a mais
   * (as faces são as do sistema, então "+2" no bloqueio é mais 2d4) e
   * multiplicar multiplica quantos dados rolam (2d4 ×1,5 vira 3d4). A linha
   * do resultado multiplica o total rolado.
   */
  reacoes: {
    label: "PYRO.Efeitos.Cat.reacoes",
    alvos: {
      "system.bloqueioBonus": "PYRO.Efeitos.Alvo.bloqueioBonus",
      "system.esquivaBonus": "PYRO.Efeitos.Alvo.esquivaBonus",
      "system.bloqueioMultResultado": "PYRO.Efeitos.Alvo.bloqueioResultado",
      "system.esquivaMultResultado": "PYRO.Efeitos.Alvo.esquivaResultado"
    }
  },
  /*
   * Perícias: um bônus fixo ou vantagens nos testes daquela perícia. Perícia
   * é item, não campo do ator, então a linha vai para as flags e cada teste
   * a lê na hora de rolar (ver ajustesDePericia). Valor negativo pesa
   * contra: -2 tira do total, e vantagem negativa vira desvantagem.
   */
  periciaBonus: {
    label: "PYRO.Efeitos.Cat.periciaBonus",
    alvos: alvosDePericia
  },
  periciaVantagem: {
    label: "PYRO.Efeitos.Cat.periciaVantagem",
    alvos: alvosDePericia
  },
  condicao: {
    label: "PYRO.Efeitos.Cat.condicao",
    alvos: Object.fromEntries(Object.entries(PYRO.condicoes)
      .map(([k, cfg]) => [k, cfg.label]))
  },
  /*
   * Dano não é uma alteração de campo do ator: é uma rolagem a mais que entra
   * no ataque ou na magia. Por isso a linha guarda uma fórmula ("2d6+2") no
   * lugar do valor, e o "alvo" é o tipo de dano. Fica na mesma lista para o
   * jogador não ter que aprender uma segunda tela.
   */
  dano: {
    label: "PYRO.Efeitos.Cat.dano",
    alvos: {
      "": "PYRO.Efeitos.DanoHerdado",
      ...Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, cfg]) => [k, cfg.label]))
    }
  },
  // Multiplica o TOTAL rolado, não os dados: o Pugilista de +25% por nível é
  // "1 + 0.25 * @nvl", e um efeito que corta dano pela metade é "0.5".
  multDano: {
    label: "PYRO.Efeitos.Cat.multDano",
    alvos: {
      "": "PYRO.Efeitos.MultDanoTodos",
      ...Object.fromEntries(Object.entries(PYRO.tiposDano).map(([k, cfg]) => [k, cfg.label]))
    }
  },
  /*
   * Alcance. Também não é campo do ator: ele mora na arma, no traço da
   * técnica e no escalonamento da magia, então a linha guarda a operação numa
   * flag e quem usa o item aplica na hora.
   *
   * A linha não escolhe alvo. O alcance mexido é o do que o efeito alcança —
   * sem restrição, o de tudo que o personagem usar; preso à Cauda, só o dela.
   * Um efeito preso a uma arma vale também na técnica que golpeia com ela,
   * porque o alcance daquele golpe é o da arma.
   */
  alcance: {
    label: "PYRO.Efeitos.Cat.alcance",
    alvos: {}
  },
  /*
   * Custo de usar alguma coisa: ações e os recursos que o sistema realmente
   * cobra hoje. PV fica de fora porque nada o cobra como custo — o que tira
   * vida é dano, e dano tem o caminho dele. A lista é função porque os
   * recursos de raça são configuração do mundo — um congelado no
   * carregamento perderia o que a mesa criou depois.
   */
  custo: {
    label: "PYRO.Efeitos.Cat.custo",
    alvos: () => ({
      acoes: "PYRO.Acoes",
      mana: "PYRO.Recursos.mana",
      estamina: "PYRO.Recursos.estamina",
      energia: "PYRO.Recursos.energia",
      vontade: "PYRO.Recursos.vontade",
      ...Object.fromEntries(Object.entries(PYRO.recursosCustom ?? {})
        .map(([chave, cfg]) => [chave, cfg.label]))
    })
  },
  movimento: {
    label: "PYRO.Efeitos.Cat.movimento",
    alvos: {
      "system.velocidadeBonus": "PYRO.Efeitos.Alvo.velocidadeBonus",
      "system.velocidadeMult": "PYRO.Efeitos.Alvo.velocidadeMult",
      // Voo e natação são deslocamentos próprios, fora do bônus terrestre
      // (ver actor-data): o efeito mexe direto no campo de cada um.
      "system.deslocamentoAereo": "PYRO.Efeitos.Alvo.deslocamentoAereo",
      "system.deslocamentoNatacao": "PYRO.Efeitos.Alvo.deslocamentoNatacao"
    }
  },
  /*
   * Luz que o personagem emite, em metros. O valor é o raio: "Normal" é a luz
   * em que se enxerga, "Penumbra" é até onde ela ainda chega fraca. Uma tocha
   * é normal 6 e penumbra 12; uma magia que só dá um brilho fraco tem só a
   * penumbra. Enquanto o efeito valer, o token acende (ver PyroTokenDocument).
   *
   * Os modos valem como em qualquer linha: somar acumula (duas tochas dobram
   * o raio), e quem quiser que a segunda fonte só valha se for maior escreve
   * a linha como mínimo.
   */
  luz: {
    label: "PYRO.Efeitos.Cat.luz",
    alvos: {
      "system.luz.normal": "PYRO.Efeitos.Alvo.luzNormal",
      "system.luz.penumbra": "PYRO.Efeitos.Alvo.luzPenumbra"
    }
  },
  /*
   * O tamanho do contador do turno: ações no próprio turno, reações no dos
   * outros. Um efeito de "+1 ação" soma aqui, um de "só 3 ações" substitui.
   */
  economia: {
    label: "PYRO.Efeitos.Cat.economia",
    alvos: {
      "system.acoesMax": "PYRO.Efeitos.Alvo.acoesMax",
      "system.reacoesMax": "PYRO.Efeitos.Alvo.reacoesMax"
    }
  },
  inventario: {
    label: "Inventário",
    alvos: {
      ...Object.fromEntries(Object.entries(PYRO.partesCorpo).map(([k, v]) => [`system.inventario.pontos.${k}`, v])),
      "system.inventario.linhas": "Inventário pessoal — linhas",
      "system.inventario.colunas": "Inventário pessoal — colunas",
      "system.inventario.maosDireitas": "Mãos direitas — ajuste de quantidade",
      "system.inventario.maosEsquerdas": "Mãos esquerdas — ajuste de quantidade",
      "system.maos": "Mãos — quantidade total"
    }
  },
  outros: {
    label: "PYRO.Efeitos.Cat.outros",
    alvos: {
      "system.det": "PYRO.DET",
      "system.dinheiro": "PYRO.Dinheiro",
      "system.tamanhoMod": "PYRO.Efeitos.Alvos.tamanhoMod",
      "system.tamanho": "PYRO.Efeitos.Alvos.tamanho",
      // Alcance do corpo, o que a criatura toca sem arma nenhuma. Entra em
      // todo ataque de arma (ver alcanceDaArma) e, multiplicado por quatro,
      // na zona em que se acerta sem teste de mira.
      "system.alcanceBonus": "PYRO.Efeitos.Alvos.alcanceBonus"
    }
  }
};

/**
 * Tipos de mudança dos efeitos; as chaves são as do núcleo (texto, não modo
 * numérico). "upgrade" é o piso ("no mínimo X") e "downgrade" o teto — os
 * rótulos traduzem isso, não o nome interno.
 */
PYRO.modosEfeito = {
  add: "PYRO.Efeitos.Modo.somar",
  multiply: "PYRO.Efeitos.Modo.multiplicar",
  override: "PYRO.Efeitos.Modo.substituir",
  upgrade: "PYRO.Efeitos.Modo.minimo",
  downgrade: "PYRO.Efeitos.Modo.maximo"
};

/**
 * Nomes (normalizados) das perícias que o sistema procura sozinho. A mesa cria
 * a perícia com esse nome e ela passa a valer: sobrecarga cobre o teste de
 * passar do limite na magia e na técnica, mirar cobre o tiro à distância.
 *
 * Sem a perícia o teste continua acontecendo, como qualquer teste sem treino
 * (SRD 3b): o ND dobra acima de 10.
 */
PYRO.NOME_PERICIA_SOBRECARGA = "sobrecarga";
PYRO.NOME_PERICIA_MIRA = "mirar";
/** Furtividade: a que a Invisibilidade dá vantagem. */
PYRO.NOME_PERICIA_FURTIVIDADE = "furtividade";
/**
 * A habilidade base do Humano (SRD 3.3): como aluno, quem a tem acelera o
 * aprendizado com professor sem dobrar as penalidades do teste de Ensino.
 */
PYRO.NOME_APRENDIZADO_RAPIDO = "aprendizado rapido";
/** Ensino: o teste do professor em Aprender com professor. */
PYRO.NOME_PERICIA_ENSINO = "ensino";

/**
 * Aprender com professor (SRD 4.5): penalidades do ND do teste de Ensino pela
 * área do que se ensina e pela dificuldade do assunto.
 */
PYRO.aprendizado = {
  areas: {
    geral:    { label: "PYRO.Aprendizado.Areas.geral",    penalidade: 0 },
    arte:     { label: "PYRO.Aprendizado.Areas.arte",     penalidade: 2 },
    medicina: { label: "PYRO.Aprendizado.Areas.medicina", penalidade: 4 },
    magia:    { label: "PYRO.Aprendizado.Areas.magia",    penalidade: 6 }
  },
  dificuldades: {
    rotineira:    { label: "PYRO.Rolagem.rotineira",    penalidade: 0 },
    dificil:      { label: "PYRO.Rolagem.dificil",      penalidade: 4 },
    muitoDificil: { label: "PYRO.Rolagem.muitoDificil", penalidade: 6 }
  }
};

/**
 * Modos de uma linha de Custo: somar com sinal ("-2 mana") ou multiplicar
 * ("0.5" corta pela metade, "2" dobra). Substituir, mínimo e máximo ficam de
 * fora — o custo de um item é dele, e reescrevê-lo por efeito apagaria a
 * diferença entre uma magia barata e uma cara.
 */
PYRO.modosDeCusto = {
  add: "PYRO.Efeitos.Modo.somar",
  multiply: "PYRO.Efeitos.Modo.multiplicar"
};

/**
 * Modos de uma linha de Alcance. Os mesmos dois do custo, em tabela própria
 * porque as duas listas não respondem à mesma pergunta: somar metros e dobrar
 * metros são as operações que um alcance aceita, e o dia em que o alcance
 * precisar de um "mínimo" o custo não precisa ganhar um junto.
 */
PYRO.modosDeAlcance = {
  add: "PYRO.Efeitos.Modo.somar",
  multiply: "PYRO.Efeitos.Modo.multiplicar"
};

/** Altura, em metros, a partir da qual a queda causa dano (SRD 5.5). */
PYRO.QUEDA_MINIMA = 2;

/** Guia rápido de ações (SRD §5). */
PYRO.guiaAcoes = [
  "atacar", "mirar", "mover", "sacarArma", "tomarAr", "salto", "queda", "agarrar",
  "escalar", "furtividade", "bloquear", "esquivar", "cobertura",
  "ajudar", "foraDoTurno"
];

/**
 * Ações do Guia que o jogador pode clicar: o custo escrito, o tipo e o que
 * mais cobram. As que já têm um caminho próprio (mover, tomar ar) apontam
 * para ele, e as que viraram técnica básica (atacar, esquivar, bloquear)
 * abrem a técnica: o gasto sai de lá. As que não têm custo fixo
 * (furtividade, a conversão fora do turno) não são clicáveis.
 */
PYRO.acoesDoGuia = {
  atacar: { acoes: 2, basica: "atacar" },
  mirar: { acoes: 1, metodo: "mirar" },
  mover: { acoes: 1, metodo: "mover" },
  sacarArma: { acoes: 1 },
  tomarAr: { acoes: 1, metodo: "tomarAr" },
  salto: { acoes: 3, estamina: 15 },
  // Cair não é uma ação: a linha só abre a conta do dano.
  queda: { acoes: 0, metodo: "sofrerQueda" },
  agarrar: { acoes: 3, estamina: 10 },
  escalar: { acoes: 3, estamina: 20 },
  bloquear: { acoes: 1, tipo: "reacao", basica: "bloquear" },
  esquivar: { acoes: 1, tipo: "reacao", basica: "esquivar" },
  cobertura: { acoes: 1, tipo: "reacao", metodo: "tomarCobertura" },
  ajudar: { acoes: 1, tipo: "reacao" }
};
