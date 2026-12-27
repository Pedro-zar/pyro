import { PYRO } from "./config.mjs";

/**
 * Converte um valor de atributo na pool da Tabela de Dados (SRD Atributos).
 * A tabela termina em 50; acima disso vale a última linha.
 * @returns {{n: number, faces: number}} faces 0 é o valor fixo "1" do atributo 1.
 */
export function poolDoAtributo(valor) {
  const v = Math.clamp(Math.round(valor), 1, 50);
  const formula = PYRO.tabelaDados[v];
  if (formula === "1") return { n: 1, faces: 0 };
  const [n, faces] = formula.split("d").map(Number);
  return { n, faces };
}

/**
 * Monta a fórmula final de um teste de atributo.
 * Vantagem soma dados na pool, desvantagem remove (SRD §6).
 * Retorna null quando o teste falha sem rolar: atributo 1 (SRD 1.4) ou pool
 * reduzida a 0 dados.
 *
 * `explode` é o dado das perícias que só progridem com sucesso: cada dado
 * no máximo rola mais um, e o dado extra no máximo rola outro. Quem só
 * aprende acertando precisa de um jeito de acertar o que a pool sozinha não
 * alcança. A classe da rolagem continua medida pela pool sem explosão (ver
 * classificarRolagem), porque sorte no dado não torna a tarefa mais fácil.
 */
export function formulaTeste(valor, { vantagem = 0, desvantagem = 0, bonus = 0, explode = false } = {}) {
  // "+ -2" rola, mas ninguém escreve assim: o sinal entra no operador.
  const comBonus = base => (!bonus ? base
    : bonus > 0 ? `${base} + ${bonus}` : `${base} - ${-bonus}`);
  const pool = poolDoAtributo(valor);
  // Atributo 1 não tem dado: nem vantagem nem bônus tiram o teste da falha.
  if (pool.faces === 0) return null;
  const n = pool.n + vantagem - desvantagem;
  if (n <= 0) return null;
  return comBonus(`${n}d${pool.faces}${explode ? "x" : ""}`);
}

/**
 * Fórmula final de uma reação (esquiva ou bloqueio) a partir da fórmula da
 * ficha ("4d12 + 2d4"). Vantagem soma dados do dado da reação (d12 na
 * esquiva, d4 no bloqueio) e desvantagem tira; a cobertura dobra todos os
 * dados; o bônus fixo entra no fim. Sem dado nenhum sobrando, null: falha
 * automática, a mesma regra da pool zerada nos testes de atributo.
 */
export function formulaReacao(formula, faces, { vantagem = 0, desvantagem = 0, bonus = 0, cobertura = false } = {}) {
  const termo = new RegExp(`(^|\\s)(\\d+)d${faces}(?!\\d)`);
  let f = juntarDados([formula]);
  const m = termo.exec(f);
  const atual = m ? Number(m[2]) : 0;
  const novo = atual + vantagem - desvantagem;
  if (m) f = f.replace(termo, novo > 0 ? `$1${novo}d${faces}` : "$1").trim();
  else if (novo > 0) f = juntarDados([`${novo}d${faces}`, f]);
  // Tirar o termo do meio pode deixar "+ 2d4" ou "2d12 + " para trás.
  f = juntarDados([f]);
  if (!/\dd\d/.test(f)) return null;
  if (cobertura) f = f.replace(/(\d+)d(\d+)/g, (x, n, fc) => `${Number(n) * 2}d${fc}`);
  bonus = Number(bonus) || 0;
  return !bonus ? f : bonus > 0 ? `${f} + ${bonus}` : `${f} - ${-bonus}`;
}

/**
 * Multiplica a quantidade de cada dado da fórmula, arredondando para baixo:
 * 2d4 ×1,5 vira 3d4, e 3d4 ×1,5 vira 4d4. Número fixo não é dado e fica
 * como está. Um dado que cai a zero sai da fórmula.
 */
export function multiplicarDados(formula, fator) {
  const f = Number(fator);
  if (!Number.isFinite(f) || f === 1 || f < 0) return formula;
  const multiplicada = String(formula ?? "")
    .replace(/(\d+)d(\d+)/g, (x, n, faces) => `${Math.floor(Number(n) * f)}d${faces}`);
  return juntarDados([multiplicada]);
}

/**
 * Até que nível as variáveis de degrau existem como dado (@nvl1 ... @nvl100).
 * O núcleo do Foundry resolve as @variáveis de um efeito procurando cada nome
 * nos dados, então cada degrau precisa estar lá com o nome dele. Nas
 * fórmulas que passam por prepararFormula o degrau vale para qualquer número.
 */
export const MAIOR_DEGRAU = 100;

/**
 * @nvl5 vale 1 do nível 5 em diante e 0 antes dele; o mesmo para qualquer
 * número. É o degrau escrito como número, para entrar numa conta:
 * "@nvl * (1 + @nvl5 + @nvl10)" dobra no 5 e triplica no 10.
 */
export const degrau = (nivel, alvo) => ((Number(nivel) || 0) >= Number(alvo) ? 1 : 0);

/** Os degraus de um nível como dados, prontos para as @variáveis. */
export function degrausDeNivel(nivel) {
  const dados = {};
  for (let n = 1; n <= MAIOR_DEGRAU; n++) dados[`nvl${n}`] = degrau(nivel, n);
  return dados;
}

/** Troca cada @nvlN do texto pelo 0 ou 1 do nível dado. */
export const trocarDegraus = (texto, nivel) =>
  String(texto ?? "").replace(/@nvl(\d+)(?![\w.])/gi, (m, alvo) => String(degrau(nivel, alvo)));

/*
 * Um ramo de degrau vai até o ";" ou até o "]" que fecha o degrau — mas um
 * atalho escrito dentro dele ("[NVL10=2d6 + [FOR];1d6]") traz o próprio par de
 * colchetes, que não pode encerrar nada.
 */
const RAMO = String.raw`(?:\[[A-Za-z]+\]|[^;\]])*`;
const DEGRAU_DE_NIVEL = new RegExp(String.raw`\[NVL(\d+)\s*=\s*(${RAMO});(${RAMO})\]`, "gi");

/**
 * Prepara a fórmula escrita na ficha para o Roll do Foundry.
 *
 * Atalhos de atributo: [VIG], [FOR]... viram @vig, @for — o atributo em jogo
 * (com os efeitos somados) entra na conta via getRollData. [DET] é a
 * Determinação de quem usa. [NVL] é o nível do
 * próprio item (a magia, a habilidade, a técnica que está sendo usada), e não
 * um atributo de quem usa: é o que faz "1d6 + [NVL]" crescer com o uso, sem o
 * jogador reescrever a fórmula a cada nível.
 *
 * [MAX], [VIDAVIG] e [GUARDAAGI] só têm valor nas fórmulas de recurso, que são as únicas
 * que os recebem nos dados (ver actor-data): o máximo do próprio recurso e a
 * vida por VIG do tamanho. Em qualquer outra fórmula eles valem 0.
 *
 * @nvl5 vale 1 do nível 5 em diante e 0 antes (ver degrau), para qualquer
 * número depois do @nvl.
 *
 * Degraus de nível: [NVL5=X;Y] vale X do nível 5 em diante e Y antes dele —
 * assim uma habilidade que dobra nos níveis 5, 10, 15 e 20 se escreve
 * "[NVL] * [NVL5=2;1] * [NVL10=2;1] * [NVL15=2;1] * [NVL20=2;1]". Os dois
 * lados podem ser qualquer expressão ("[NVL10=2d6;1d6]"), e por isso entram
 * entre parênteses; lado vazio vale 0.
 *
 * O degrau é resolvido aqui, e não pelo Roll, porque o Foundry não tem "se"
 * nas fórmulas — o que chega nele já é o ramo escolhido.
 *
 * @param {object} [dados] os mesmos dados da rolagem (getRollData), de onde
 *   sai o nível. Sem eles, todo degrau cai no ramo de antes.
 */
export function prepararFormula(formula, dados = null) {
  const nivel = Number(dados?.nvl) || 0;
  const texto = String(formula ?? "")
    .replace(DEGRAU_DE_NIVEL, (m, alvo, sim, nao) => {
      const ramo = (nivel >= Number(alvo) ? sim : nao).trim();
      return `(${ramo || 0})`;
    })
    .replace(/\[(FOR|VIG|DES|AGI|INT|SAB|PRE|NVL|DET|MAX|VIDAVIG|GUARDAAGI)\]/gi, (m, sigla) => `@${sigla.toLowerCase()}`)
    .replace(/\[NVL(\d+)\]/gi, (m, alvo) => `@nvl${alvo}`);
  // Sem o nível nos dados o @nvlN fica escrito: é uma fórmula sendo mostrada,
  // e não resolvida.
  return dados?.nvl === undefined ? texto : trocarDegraus(texto, nivel);
}

/**
 * Rola uma fórmula escrita pela mesa: os atalhos viram @variáveis
 * (prepararFormula) e os mesmos dados resolvem as variáveis no Roll.
 * @returns {Promise<Roll>} a rolagem já avaliada.
 */
export function rolarFormula(formula, dados) {
  return new Roll(prepararFormula(formula, dados), dados).evaluate();
}

/*
 * Depois dos atalhos e das @variáveis, uma conta só tem número, operador e as
 * funções de arredondamento e de limite que o Roll do Foundry já entende: é o
 * que deixa uma fórmula de recurso dizer "no mínimo 3" ou "metade, para cima".
 */
const SO_ARITMETICA = /^[\d\s+\-*/().,]+$/;
const FUNCOES_DE_CONTA = /\b(?:floor|ceil|round|min|max|abs)\b/gi;

/**
 * Valor de uma fórmula que precisa sair pronta na hora: o máximo de um recurso
 * é calculado na preparação da ficha, onde não dá para esperar uma rolagem.
 *
 * Por isso ela é só aritmética — atalhos, números e contas. Dado escrito aqui
 * não rola: a fórmula inteira vira 0, porque um recurso máximo sorteado a cada
 * preparação da ficha seria pior do que um recurso zerado à vista.
 *
 * A conta é conferida antes de ser avaliada. O avaliador do Foundry só exige
 * que o resultado seja um número, e esta fórmula é escrita num campo de ficha
 * que roda no cliente de todo mundo que a abre: o que não for aritmética pura
 * não chega lá.
 */
export function calcularFormula(formula, dados = null) {
  const texto = prepararFormula(formula, dados).trim();
  if (!texto) return 0;
  const conta = Roll.replaceFormulaData(texto, dados ?? {}, { missing: "0" });
  if (!SO_ARITMETICA.test(conta.replace(FUNCOES_DE_CONTA, ""))) return 0;
  try {
    const valor = Roll.safeEval(conta);
    return Number.isFinite(valor) ? valor : 0;
  } catch {
    return 0;
  }
}

/**
 * Cola a unidade no número, sem espaço nenhum: quem escreveu "% de chance"
 * quer "10% de chance", e quem escreveu " de dano" já pôs o espaço.
 * Serve tanto para o resultado rolado quanto para a fórmula na ficha.
 */
export function comUnidade(valor, unidade) {
  const texto = String(valor ?? "").trim();
  return texto ? `${texto}${unidade ?? ""}` : "";
}

/** Fórmula "crua" da pool (sem ajustes) — usada em @dados.* e na iniciativa. */
export function formulaPool(valor) {
  const pool = poolDoAtributo(valor);
  return pool.faces === 0 ? "1" : `${pool.n}d${pool.faces}`;
}

/**
 * Junta várias fórmulas numa só, somando os dados de mesmas faces.
 *
 * Um bloqueio com escudo e brincos seria "2d4 + 2d4 + 2d4" no botão, que não
 * cabe na ficha; a rolagem é a mesma, então o que aparece é o total: "6d4".
 * Dados de faces diferentes continuam separados, porque 1d4 e 1d12 não viram
 * um dado só, e o que não for dado nem número ([FOR], @sab) passa intacto
 * para o Roll resolver.
 */
export function juntarDados(partes) {
  const porFaces = new Map();
  const soltos = [];
  let fixo = 0;

  for (const parte of partes) {
    if (!parte) continue;
    const termos = String(parte).replace(/([+-])/g, " $1 ").split(/\s+/).filter(Boolean);
    let sinal = 1;
    for (const termo of termos) {
      if (termo === "+" || termo === "-") { sinal = termo === "+" ? 1 : -1; continue; }
      const dado = /^(\d*)d(\d+)$/i.exec(termo);
      if (dado) {
        const faces = Number(dado[2]);
        const n = dado[1] === "" ? 1 : Number(dado[1]);
        porFaces.set(faces, (porFaces.get(faces) ?? 0) + sinal * n);
      }
      else if (/^\d+$/.test(termo)) fixo += sinal * Number(termo);
      else soltos.push(sinal < 0 ? `-${termo}` : termo);
      sinal = 1;
    }
  }

  // Dados maiores primeiro: "2d12 + 1d4" lê melhor que o contrário.
  const pedacos = [...porFaces.entries()]
    .sort(([a], [b]) => b - a)
    .filter(([, n]) => n !== 0)
    .map(([faces, n]) => (n > 0 ? `${n}d${faces}` : `-${-n}d${faces}`));
  pedacos.push(...soltos);
  if (fixo) pedacos.push(String(fixo));

  return pedacos.reduce((texto, p) => {
    if (!texto) return p;
    return p.startsWith("-") ? `${texto} - ${p.slice(1)}` : `${texto} + ${p}`;
  }, "");
}

/**
 * Chave de variável a partir do nome de um escalonamento:
 * "Alcance (m)" -> alcance, "PV do muro" -> pvDoMuro.
 * O trecho entre parênteses é unidade, não faz parte do nome.
 */
export function chaveVariavel(nome) {
  const limpo = String(nome ?? "")
    .replace(/\(.*?\)/g, " ")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim();
  if (!limpo) return "";
  const [primeira, ...resto] = limpo.split(" ");
  return primeira.toLowerCase()
    + resto.map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join("");
}

/**
 * Custo de uma linha de recurso num escalamento com N pontos: cada ponto
 * custa a base vezes o número dele, somado aos anteriores. É a curva da
 * mana (base 1: 1, 3, 6, 10, 15) e do Esforço (base 2: 2, 6, 12, 20, 30).
 */
export function custoDaLinha(linha, pontos) {
  const n = Math.round((Number(pontos) || 0));
  if (n < 1) return 0;
  return Math.max(0, Math.round((Number(linha?.base) || 0) * (n * (n + 1)) / 2));
}
