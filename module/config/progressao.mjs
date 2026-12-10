/**
 * Nível por uso, progressão de XP e regras opcionais.
 * Parte do PYRO: todas as tabelas escrevem no mesmo objeto (ver config.mjs).
 */
import { PYRO } from "./base.mjs";

/* -------------------------------------------------------------------------- */
/*  Nível por uso                                                             */
/* -------------------------------------------------------------------------- */

/** Classes de rolagem contra um ND (SRD 3b). */
PYRO.classesDeRolagem = {
  rotineira: "PYRO.Rolagem.rotineira",
  dificil: "PYRO.Rolagem.dificil",
  muitoDificil: "PYRO.Rolagem.muitoDificil"
};

/**
 * Quanto cada nível exige de rolagens acumuladas para ser alcançado. O índice
 * 0 é o que custa chegar ao nível 1, e assim por diante. `modo` "ou" lê
 * "RR e (RD ou RMD)"; "e" lê "RR e RD e RMD". Perícias e magias/técnicas têm
 * tabelas separadas de propósito: o SRD ainda vai calibrar uma contra a outra.
 */
const linha = (rr, rd, rmd, modo = "ou") => ({ rr, rd, rmd, modo });

PYRO.avancoPorUsoPadrao = {
  // SRD 3b — perícias criadas no nível 0.
  pericia: [
    linha(1, 1, 1), linha(2, 1, 1), linha(3, 1, 1), linha(4, 2, 1), linha(5, 2, 1),
    linha(0, 3, 2, "e"), linha(0, 3, 2, "e"), linha(0, 4, 2, "e"), linha(0, 4, 2, "e"), linha(0, 5, 3, "e"),
    linha(0, 5, 3, "e"), linha(0, 6, 3, "e"), linha(0, 6, 3, "e"), linha(0, 7, 4, "e"), linha(0, 7, 4, "e"),
    linha(0, 8, 4, "e"), linha(0, 8, 4, "e"), linha(0, 9, 5, "e"), linha(0, 9, 5, "e"), linha(0, 10, 5, "e")
  ],
  // SRD Magia — magias e técnicas criadas no nível 1, então a primeira linha
  // não é consultada; fica para a tabela ter o mesmo formato.
  magiaTecnica: [
    linha(1, 1, 1), linha(2, 1, 1), linha(3, 1, 1), linha(4, 2, 1), linha(5, 2, 1),
    linha(0, 3, 2, "e"), linha(0, 3, 2, "e"), linha(0, 4, 2, "e"), linha(0, 4, 2, "e"), linha(0, 5, 3, "e"),
    linha(0, 5, 3, "e"), linha(0, 6, 3, "e"), linha(0, 6, 3, "e"), linha(0, 7, 4, "e"), linha(0, 7, 4, "e"),
    linha(0, 8, 4, "e"), linha(0, 8, 4, "e"), linha(0, 9, 5, "e"), linha(0, 9, 5, "e"), linha(0, 10, 5, "e")
  ]
};

PYRO.avancoPorUso = foundry.utils.deepClone(PYRO.avancoPorUsoPadrao);

/* -------------------------------------------------------------------------- */
/*  Progressão de XP                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Curva de custo das habilidades (SRD §4.3): custoBase x fator^(ranque - 1), o
 * que dá 4, 8, 16, 32, 64... A mesa muda os dois em Configurações > Progressão
 * para campanhas mais épicas ou mais aceleradas.
 */
PYRO.curvaXpPadrao = { custoBase: 4, fator: 2 };

PYRO.curvaXp = foundry.utils.deepClone(PYRO.curvaXpPadrao);

/**
 * Custo em XP de um ranque, já com o multiplicador do Caminho. Arredonda para
 * cima: o multiplicador de um Caminho pode cair numa fração.
 */
PYRO.custoDoRanque = (ranque, multiplicador = 1, curva = PYRO.curvaXp) => {
  const t = Math.max(1, Math.round(Number(ranque) || 1));
  const base = (Number(curva?.custoBase) || 0) * (Number(curva?.fator) || 1) ** (t - 1);
  return Math.max(0, Math.ceil(base * (Number(multiplicador) || 0)));
};

/** Ranques de habilidade (SRD §3), com a descrição de escopo de cada um. */
PYRO.ranques = Object.fromEntries(
  Array.from({ length: 9 }, (_, i) => [i + 1, `PYRO.Ranque.${i + 1}`])
);

/**
 * Custo de um Caminho novo (SRD §2): 10 x o número de caminhos que o
 * personagem já tem — o 4º custa 30, o 5º custa 40. Pode ser pago com a
 * Experiência de vários caminhos ao mesmo tempo.
 */
PYRO.custoDoCaminhoNovo = quantos => 10 * Math.max(0, Math.round(Number(quantos) || 0));

/** Caminho sem regra nenhuma paga o custo cheio do ranque. */
PYRO.progressaoPadrao = { chave: "", label: "", multiplicador: 1 };

/**
 * Regras que mudam o custo de um Caminho inteiro, disparadas pelo nome de uma
 * habilidade dele: a base "Aprendizado acelerado" do Humano dá multiplicador
 * 0,5. Assim a habilidade do compêndio carrega a regra junto, sem campo novo
 * na ficha. Nasce vazia; a mesa preenche em Configurações > Progressão.
 */
PYRO.progressoesPadrao = {};

PYRO.progressoes = foundry.utils.deepClone(PYRO.progressoesPadrao);

/** Texto comparável: sem acento, sem caixa, sem espaço sobrando. */
PYRO.normalizarTexto = texto => String(texto ?? "")
  .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/\s+/g, " ").trim();

/**
 * Índice nome -> regra, remontado sempre que as configurações são aplicadas.
 * Sem ele, cada habilidade preparada teria que reprocessar a lista inteira.
 * A ordem da lista é a prioridade: o primeiro dono de um nome fica com ele.
 */
PYRO.indexarProgressoes = () => {
  const indice = new Map();
  let posicao = 0;
  for (const [chave, regra] of Object.entries(PYRO.progressoes ?? {})) {
    for (const nome of String(regra.nomes ?? "").split(",")) {
      const limpo = PYRO.normalizarTexto(nome);
      if (!limpo || indice.has(limpo)) continue;
      indice.set(limpo, {
        chave,
        // Posição na lista: é o desempate quando o Caminho tem habilidades
        // que disparam mais de uma regra. A ordem dos itens na ficha seria
        // arbitrária demais para servir de critério.
        posicao,
        label: regra.label || chave,
        // Número ruim (setting editado à mão) vale 1: a regra não faz nada,
        // em vez de espalhar NaN pelo custo de tudo.
        multiplicador: Number.isFinite(Number(regra.multiplicador)) ? Number(regra.multiplicador) : 1,
        // Presa ao Caminho de origem, ou valendo para o personagem inteiro?
        // Regra escrita antes deste campo continua presa, que era o que ela fazia.
        soDoCaminho: regra.soDoCaminho !== false
      });
    }
    posicao += 1;
  }
  PYRO.progressaoPorNome = indice;
  return indice;
};

PYRO.progressaoPorNome = new Map();

/* -------------------------------------------------------------------------- */
/*  Regras opcionais                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Regras que o SRD marca como opcionais. Cada uma é um interruptor por mundo
 * (Configurações > Regras opcionais); o código pergunta PYRO.regraAtiva(chave).
 */
PYRO.regrasOpcionais = {
  despertar: { label: "PYRO.Regras.despertar.Nome", dica: "PYRO.Regras.despertar.Dica", srd: "SRD §3" },
  det0: { label: "PYRO.Regras.det0.Nome", dica: "PYRO.Regras.det0.Dica", srd: "SRD Atributos" }
};

PYRO.regrasAtivas = {};

PYRO.regraAtiva = chave => !!PYRO.regrasAtivas?.[chave];

/**
 * Recursos que o dano mental pode consumir (SRD §6): ele não tira Vida, e sim
 * "os recursos do alvo". Qual deles é escolha de quem ataca, declarada na arma
 * ou na conjuração — não de quem aplica o dano no chat.
 *
 * Os recursos próprios do mundo (Energia Natural e afins) entram junto, então
 * a lista é montada na hora e não fixada aqui.
 */
PYRO.recursosDrenaveis = () => ({
  mana: "PYRO.Recursos.mana",
  estamina: "PYRO.Recursos.estamina",
  energia: "PYRO.Recursos.energia",
  ...Object.fromEntries(
    Object.entries(PYRO.recursosCustom ?? {}).map(([chave, cfg]) => [chave, cfg.label])
  )
});
