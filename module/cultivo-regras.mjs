/**
 * As contas do cultivo que não dependem de rolar nada: em que nível o
 * feiticeiro está, quanta energia isso dá, o que ele ganhou no caminho e o
 * que pode fazer agora. A ficha, o derivado do ator e as ações de cultivar e
 * romper (cultivo.mjs) leem todos daqui.
 *
 * O cultivo mora no Caminho de feitiçaria (system.cultivo): nível 0 é quem
 * ainda não é feiticeiro, e só tem a barra de condensação.
 */
import { PYRO } from "./config.mjs";

/** O Caminho de feitiçaria do ator: o primeiro da ficha, ou null. */
export function caminhoDeCultivo(actor) {
  return [...(actor?.items ?? [])]
    .filter(i => i.type === "caminho" && i.system.usaFeiticaria)
    .sort((a, b) => ((a.sort ?? 0) - (b.sort ?? 0)) || String(a.id).localeCompare(String(b.id)))[0] ?? null;
}

/** O ator tem a habilidade que libera os níveis perdidos? */
export function temTecnicasPerdidas(actor) {
  const nome = PYRO.normalizarTexto(PYRO.cultivo.habilidadePerdida);
  if (!nome) return false;
  return [...(actor?.items ?? [])]
    .some(i => i.type === "habilidade" && PYRO.normalizarTexto(i.name) === nome);
}

/**
 * O talento inato como ele conta na energia: o número escrito, e no máximo
 * (54) o dobro do ponto anterior (106).
 */
export function talentoEfetivo(talento) {
  const maximo = PYRO.cultivo.talentoMaximo;
  const t = Math.clamp(Math.round(Number(talento) || 0), 0, maximo);
  return t >= maximo ? (maximo - 1) * 2 : t;
}

/** Energia que a condensação dá no nível: 1 por nível, em dobro depois do nível que dobra. */
export function energiaDaCondensacao(nivel) {
  const n = Math.max(0, Math.round(Number(nivel) || 0));
  const dobra = PYRO.cultivo.niveis.slice(0, n).some(cfg => cfg.dobra);
  return n * (dobra ? 2 : 1);
}

/** Quanto um pilar soma ao multiplicador da energia, pelas rachaduras dele. */
export function valorDoPilar(rachaduras) {
  const valores = PYRO.cultivo.pilares.valores;
  const r = Math.max(0, Math.round(Number(rachaduras) || 0));
  return valores[Math.min(r, valores.length - 1)];
}

/**
 * Os pilares escritos, cada um com o que vale. Passou do máximo, não vale; o
 * décimo só vale com os nove primeiros perfeitos e a condensação no nível
 * dele.
 */
export function pilaresDoCultivo(cultivo) {
  const cfg = PYRO.cultivo.pilares;
  const escritos = cultivo?.pilares ?? [];
  const nivel = Number(cultivo?.nivel) || 0;
  const novePerfeitos = escritos.length >= cfg.maximo
    && escritos.slice(0, cfg.maximo).every(p => (Number(p.rachaduras) || 0) === 0);
  return escritos.map((p, i) => {
    const decimo = i === cfg.maximo;
    const vale = nivel >= cfg.nivelMinimo
      && (i < cfg.maximo || (decimo && novePerfeitos && nivel >= cfg.decimo.nivel));
    return {
      rachaduras: Math.max(0, Number(p.rachaduras) || 0), valor: valorDoPilar(p.rachaduras), vale, decimo,
      // O que este pilar dá além da energia (ver PYRO.cultivo.pilares.beneficios).
      beneficio: cfg.beneficios[i] ?? null,
      atributo: PYRO.ATRIBUTOS_DO_PILAR.includes(p.atributo) ? p.atributo : ""
    };
  });
}

/**
 * Em que pé está a fundação, pelos pilares escritos:
 *
 *   perfeita     os dez pilares valendo, todos sem rachadura.
 *   podeErguer   a condensação chegou ao nível dos pilares e ainda cabe um:
 *                nove para todos, e o décimo só com os nove perfeitos e a
 *                condensação no nível dele.
 *   fechada      os nove valendo e nenhum a erguer: é o que abre a Formação
 *                do Núcleo. Com os nove perfeitos, o décimo vem antes dela.
 */
export function fundacaoDoCultivo(cultivo) {
  const cfg = PYRO.cultivo.pilares;
  const nivel = Number(cultivo?.nivel) || 0;
  const pilares = pilaresDoCultivo(cultivo);
  const valendo = pilares.filter(p => p.vale);
  const semRachadura = valendo.every(p => p.rachaduras === 0);
  const cabeODecimo = valendo.length >= cfg.maximo && semRachadura && nivel >= cfg.decimo.nivel;
  const maximo = cfg.maximo + (cabeODecimo ? 1 : 0);
  return {
    pilares, valendo, maximo,
    perfeita: valendo.length > cfg.maximo && semRachadura,
    podeErguer: nivel >= cfg.nivelMinimo && pilares.length < maximo,
    fechada: valendo.length >= cfg.maximo && pilares.length >= maximo
  };
}

/**
 * As afinidades de feitiço com as almas nascentes. Cada alma multiplica uma
 * afinidade por PYRO.cultivo.alma.fator (100 > 125, 80 > 100, 60 > 75), da
 * faixa maior para a menor: a principal, depois as de 80%, as de 60% e a de
 * 40%. Especialização nunca recebe: o especialista começa nas de 80%.
 *
 * Numa faixa com duas afinidades sobrando, a alma escolhe (`tipo`); sem
 * escolha escrita, vale a primeira. Com uma só sobrando, é automática.
 *
 * @param {string} tipo a afinidade do feiticeiro
 * @param {Array<{tipo: string}>} almas as almas que valem, na ordem
 * @returns {{afinidades: Record<string, number>,
 *            almas: Array<{tipo: string, automatica: boolean, pendente: boolean, opcoes: string[]}>}}
 */
export function afinidadesComAlmas(tipo, almas = []) {
  const base = PYRO.afinidadesDeFeitico(tipo);
  const afinidades = { ...base };
  const fator = PYRO.cultivo.alma.fator;
  const faixas = PYRO.AFINIDADE_POR_DISTANCIA.map(pct => Object.keys(base)
    .filter(chave => base[chave] === pct && chave !== PYRO.TIPO_ESPECIALISTA));
  const fortalecidas = new Set();
  const resolvidas = almas.map(alma => {
    const livres = faixas.map(f => f.filter(c => !fortalecidas.has(c))).find(f => f.length) ?? [];
    const automatica = livres.length === 1;
    // Sem escolha escrita vale a primeira da faixa, que é a que a lista mostra.
    const escolhida = livres.includes(alma?.tipo) && !automatica ? alma.tipo : (livres[0] ?? "");
    if (escolhida) {
      fortalecidas.add(escolhida);
      afinidades[escolhida] = Math.round(base[escolhida] * fator);
    }
    return { tipo: escolhida, automatica, pendente: !escolhida, opcoes: automatica ? [] : livres };
  });
  return { afinidades, almas: resolvidas };
}

/**
 * Os estágios depois da fundação, lidos do Caminho. Cada um só abre com o
 * anterior fechado, e o que está escrito num estágio fechado não vale:
 *
 *   nucleo      abre com a fundação fechada; começa ao escolher o subestágio.
 *   alma        abre com o núcleo no Grande Círculo; começa na primeira alma.
 *   separacao   abre com a alma no Grande Círculo e pelo menos uma alma;
 *               começa na primeira separação com categoria.
 *   dao         três separações feitas, a terceira sem falha. `meioPasso`
 *               quando só o Corpo ou só o Espírito está no pico.
 *   imortal     Corpo e Espírito no pico.
 *   null        ainda está na condensação ou na fundação.
 *
 * Com a fundação perfeita o núcleo é dourado, sem escolha. Sem ela, não há
 * núcleo dourado, quinta alma, Fruto do Dao nem Eterno.
 *
 * @param {object} cultivo system.cultivo do Caminho
 * @param {{perfeita: boolean, fechada: boolean}} fundacao ver fundacaoDoCultivo
 */
export function reinoDoCultivo(cultivo, fundacao = fundacaoDoCultivo(cultivo)) {
  const cfg = PYRO.cultivo;
  const fundacaoPerfeita = !!fundacao.perfeita;
  const dentre = (lista, valor, reserva = "") => (lista.includes(valor) ? valor : reserva);
  const ultimo = lista => lista.at(-1);

  const nucleoAberto = !!fundacao.fechada;
  const coresComuns = cfg.nucleo.cores.filter(c => c !== cfg.nucleo.corPerfeita);
  const cor = !nucleoAberto ? "" : fundacaoPerfeita ? cfg.nucleo.corPerfeita : dentre(coresComuns, cultivo?.nucleo?.cor);
  const nucleoEstagio = nucleoAberto ? dentre(cfg.nucleo.subestagios, cultivo?.nucleo?.estagio) : "";
  const almaAberta = nucleoEstagio === ultimo(cfg.nucleo.subestagios);

  const maximoDeAlmas = fundacaoPerfeita ? cfg.alma.maximoPerfeito : cfg.alma.maximo;
  const almasEscritas = almaAberta ? (cultivo?.alma?.almas ?? []) : [];
  const resolvidas = afinidadesComAlmas(cultivo?.afinidade, almasEscritas.slice(0, maximoDeAlmas));
  const almas = almasEscritas.map((a, i) => (i < maximoDeAlmas
    ? { ...resolvidas.almas[i], vale: true }
    : { tipo: "", automatica: false, pendente: false, opcoes: [], vale: false }));
  // A Alma Nascente começa na primeira alma; antes dela, só o Inicial.
  const almaEstagio = !almasEscritas.length ? ""
    : dentre(cfg.alma.subestagios, cultivo?.alma?.estagio, cfg.alma.subestagios[0]);
  const separacaoAberta = almaEstagio === ultimo(cfg.alma.subestagios) && almasEscritas.length >= cfg.alma.minimo;

  // Uma separação conta quando tem categoria que ela pode ter; a contagem
  // para na primeira que não tem.
  const categoriasDa = i => [
    ...cfg.separacao.categorias.filter(c => fundacaoPerfeita || !cfg.separacao.perfeitas.includes(c)),
    ...(i === cfg.separacao.quantidade - 1 ? [cfg.separacao.falha] : [])
  ];
  const separacoes = (separacaoAberta ? (cultivo?.separacoes ?? []) : []).slice(0, cfg.separacao.quantidade)
    .map((s, i) => ({ categoria: dentre(categoriasDa(i), s?.categoria), opcoes: categoriasDa(i) }));
  const semCategoria = separacoes.findIndex(s => !s.categoria);
  const feitas = semCategoria < 0 ? separacoes.length : semCategoria;
  const falhou = feitas === cfg.separacao.quantidade && separacoes.at(-1).categoria === cfg.separacao.falha;
  const passou = feitas === cfg.separacao.quantidade && !falhou;

  const primeiro = cfg.dao.subestagios[0];
  const corpo = dentre(cfg.dao.subestagios, cultivo?.dao?.corpo, primeiro);
  const espirito = dentre(cfg.dao.subestagios, cultivo?.dao?.espirito, primeiro);
  const picos = [corpo, espirito].filter(s => s === cfg.dao.pico).length;

  const estagio = passou ? (picos === 2 ? "imortal" : "dao")
    : feitas > 0 ? "separacao"
      : almasEscritas.length ? "alma"
        : nucleoEstagio ? "nucleo"
          : null;

  return {
    estagio,
    fundacaoPerfeita,
    // O que já pode ser preenchido: cada estágio com o anterior fechado.
    aberto: { nucleo: nucleoAberto, alma: almaAberta, separacao: separacaoAberta, dao: passou },
    nucleo: { cor, estagio: nucleoEstagio || cfg.nucleo.subestagios[0],
      // Com a fundação perfeita não há o que escolher: o núcleo é dourado.
      cores: fundacaoPerfeita ? [] : coresComuns },
    alma: { estagio: almaEstagio || cfg.alma.subestagios[0], almas, maximo: maximoDeAlmas,
      valendo: Math.min(almasEscritas.length, maximoDeAlmas) },
    afinidades: resolvidas.afinidades,
    separacoes, feitas, falhou,
    dao: { corpo, espirito, meioPasso: passou && picos === 1 }
  };
}

/**
 * O subestágio que a Busca do Dao mostra: o mais alto entre o Corpo e o
 * Espírito, ou "meioPasso" quando só um deles chegou ao pico.
 */
export function subestagioDoDao(dao) {
  if (dao?.meioPasso) return "meioPasso";
  const ordem = PYRO.cultivo.dao.subestagios;
  return ordem[Math.max(0, ordem.indexOf(dao?.corpo), ordem.indexOf(dao?.espirito))];
}

/**
 * O estado do cultivo do ator, ou null para quem não tem Caminho de
 * feitiçaria.
 *
 *   feiticeiro   nível 1 ou mais: é o que libera a energia, a aba e o tema.
 *   energiaMax   floor(energia da condensação x (1 + soma dos pilares)).
 *   proximo      o nível que dá para tentar agora, ou null: não há mais
 *                níveis, o seguinte é perdido e o ator não tem as técnicas,
 *                ou ele já ergueu um pilar (erguer fecha a condensação).
 *   podeRomper   há próximo, a energia dele já foi definida e a acumulada
 *                chega.
 *   atributos    { for: 2, ... } do que foi escolhido nos níveis alcançados
 *                e nos pilares que dão atributo.
 *   pendentes    níveis alcançados que dão atributo e ainda não têm escolha.
 *   pilaresPendentes  o mesmo, para os pilares (pelo número do pilar).
 *   fundacao     { estagio, pinaculo } do último pilar que vale, ou null.
 *   estagio      a chave do estágio em PYRO.cultivo.estagios.
 *   reino        os estágios depois da fundação (ver reinoDoCultivo).
 *   afinidades   as de feitiço, já com as almas nascentes.
 */
export function resumoDoCultivo(actor) {
  const caminho = caminhoDeCultivo(actor);
  if (!caminho) return null;
  const dados = caminho.system.cultivo ?? {};
  const tabela = PYRO.cultivo;
  const perdidas = temTecnicasPerdidas(actor);
  const niveisAbertos = tabela.niveis.filter(n => perdidas || !n.perdido).length;
  const nivel = Math.clamp(Math.round(Number(dados.nivel) || 0), 0, tabela.niveis.length);
  const acumulada = Math.max(0, Number(dados.acumulada) || 0);
  const alcancados = tabela.niveis.slice(0, nivel);

  const pilares = pilaresDoCultivo({ ...dados, nivel });
  const valendo = pilares.filter(p => p.vale);
  const multiplicador = 1 + valendo.reduce((t, p) => t + p.valor, 0);
  const energiaBase = energiaDaCondensacao(nivel);

  const escolhas = dados.atributos ?? {};
  const atributos = {};
  const pendentes = [];
  alcancados.forEach((cfg, i) => {
    if (!cfg.atributo) return;
    const escolhido = escolhas[i + 1];
    if (PYRO.ATRIBUTOS_FISICOS.includes(escolhido)) atributos[escolhido] = (atributos[escolhido] ?? 0) + 1;
    else pendentes.push(i + 1);
  });

  // Os pilares que valem também fortalecem: recurso em uns, atributo em outros.
  const pilaresPendentes = [];
  valendo.forEach(p => {
    if (!p.beneficio?.atributo) return;
    if (p.atributo) atributos[p.atributo] = (atributos[p.atributo] ?? 0) + 1;
    else pilaresPendentes.push(pilares.indexOf(p) + 1);
  });
  const doPilar = campo => valendo.reduce((t, p) => t + (p.beneficio?.[campo] ?? 0), 0);
  // O estágio da fundação é o do último pilar que vale.
  const fundacao = valendo.at(-1)?.beneficio ?? null;

  const cfgProximo = !pilares.length && nivel < niveisAbertos ? tabela.niveis[nivel] : null;
  const estadoDaFundacao = fundacaoDoCultivo({ ...dados, nivel });
  const reino = reinoDoCultivo(dados, estadoDaFundacao);
  const estagio = reino.estagio ?? (pilares.length ? "fundacao" : "condensacao");

  return {
    caminhoId: caminho.id,
    nivel,
    acumulada,
    // Qi de pílulas já tomadas, que entra no próximo cultivar.
    qiDePilulas: Math.max(0, Math.floor(Number(dados.qiDePilulas) || 0)),
    talento: Number(dados.talento) || 0,
    talentoEfetivo: talentoEfetivo(dados.talento),
    feiticeiro: nivel >= 1,
    // Energia ele tem do nível 1; feitiços, só do nível em que os aprende.
    aprendeFeiticos: nivel >= tabela.nivelDosFeiticos,
    afinidade: PYRO.tiposDeFeitico[dados.afinidade] ? dados.afinidade : "",
    afinidades: reino.afinidades,
    reino,
    perdidas,
    niveisAbertos,
    estagio,
    // ND 0 é "a definir": vale o da condensação.
    ndCultivar: tabela.estagios[estagio].ndCultivar || tabela.estagios.condensacao.ndCultivar,
    proximo: cfgProximo ? { nivel: nivel + 1, ...cfgProximo } : null,
    podeRomper: !!cfgProximo && cfgProximo.energia > 0 && acumulada >= cfgProximo.energia,
    energiaBase,
    multiplicador,
    energiaMax: Math.floor(energiaBase * multiplicador),
    bonusVida: alcancados.reduce((t, cfg) => t + cfg.vida, 0) + doPilar("vida"),
    bonusGuarda: alcancados.reduce((t, cfg) => t + (cfg.guarda ?? 0), 0) + doPilar("guarda"),
    bonusEstamina: alcancados.reduce((t, cfg) => t + cfg.estamina, 0) + doPilar("estamina"),
    atributos,
    pendentes,
    pilaresPendentes,
    pilaresValendo: valendo.length,
    fundacao: fundacao ? { estagio: fundacao.estagio, pinaculo: fundacao.pinaculo } : null,
    pilares,
    // Depois de formar o núcleo, os pilares já derreteram: não se ergue mais nenhum.
    podeErguerPilar: !reino.estagio && estadoDaFundacao.podeErguer
  };
}

/* -------------------------------------------------------------------------- */
/*  Pílulas                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * O Qi que a n-ésima pílula de uma categoria rende: X / (1 + log2(n)), para
 * baixo. A primeira rende tudo, a segunda metade, a décima 23%.
 */
export function qiDaPilula(potencia, n) {
  const x = Math.max(0, Number(potencia) || 0);
  const posicao = Math.max(1, Math.floor(Number(n) || 1));
  return Math.floor(x / (1 + Math.log2(posicao)));
}

/**
 * Várias pílulas de uma vez: cada uma na sua posição da contagem, arredondada
 * sozinha antes de somar.
 * @returns {{parcelas: Array<{n: number, qi: number}>, total: number}}
 */
export function qiDasPilulas(potencia, jaConsumidas, quantidade) {
  const antes = Math.max(0, Math.floor(Number(jaConsumidas) || 0));
  const vezes = Math.max(0, Math.floor(Number(quantidade) || 0));
  const parcelas = Array.from({ length: vezes }, (_, i) => {
    const n = antes + i + 1;
    return { n, qi: qiDaPilula(potencia, n) };
  });
  return { parcelas, total: parcelas.reduce((soma, p) => soma + p.qi, 0) };
}

/** Duas categorias são a mesma quando o nome bate sem acento nem caixa. */
const mesmaCategoria = (a, b) => PYRO.normalizarTexto(a) === PYRO.normalizarTexto(b);

/** A categoria de uma pílula do inventário: a escolhida, ou o nome dela. */
export const categoriaDaPilula = item =>
  String(item?.system?.pilula?.categoria ?? "").trim() || String(item?.name ?? "").trim();

/** Quantas pílulas desta categoria o Caminho já consumiu. */
export function pilulasConsumidas(cultivo, categoria) {
  const linha = (cultivo?.pilulas ?? []).find(l => mesmaCategoria(l.nome, categoria));
  return Math.max(0, Math.floor(Number(linha?.consumidas) || 0));
}

/** A lista de contagens com mais `quantidade` na categoria, criando a linha se ela é nova. */
export function contarPilulas(cultivo, categoria, quantidade) {
  const lista = (cultivo?.pilulas ?? []).map(l => ({ nome: l.nome, consumidas: Number(l.consumidas) || 0 }));
  const linha = lista.find(l => mesmaCategoria(l.nome, categoria));
  if (linha) linha.consumidas += quantidade;
  else lista.push({ nome: categoria, consumidas: quantidade });
  return lista;
}

/**
 * As categorias que uma ficha oferece: as que o Caminho já conta, sem
 * repetir. O sistema não traz nenhuma pronta; cada uma nasce da primeira
 * pílula dela, ou da mão do mestre no Caminho.
 */
export function categoriasDePilula(cultivo) {
  const nomes = [];
  for (const nome of (cultivo?.pilulas ?? []).map(l => l.nome)) {
    const limpo = String(nome ?? "").trim();
    if (limpo && !nomes.some(n => mesmaCategoria(n, limpo))) nomes.push(limpo);
  }
  return nomes;
}
