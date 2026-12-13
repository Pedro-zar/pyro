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
  const estagio = pilares.length ? "fundacao" : "condensacao";
  const maximoDePilares = tabela.pilares.maximo
    + (valendo.length >= tabela.pilares.maximo && valendo.every(p => p.rachaduras === 0)
      && nivel >= tabela.pilares.decimo.nivel ? 1 : 0);

  return {
    caminhoId: caminho.id,
    nivel,
    acumulada,
    talento: Number(dados.talento) || 0,
    talentoEfetivo: talentoEfetivo(dados.talento),
    feiticeiro: nivel >= 1,
    // Energia ele tem do nível 1; feitiços, só do nível em que os aprende.
    aprendeFeiticos: nivel >= tabela.nivelDosFeiticos,
    afinidade: PYRO.tiposDeFeitico[dados.afinidade] ? dados.afinidade : "",
    afinidades: PYRO.afinidadesDeFeitico(dados.afinidade),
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
    bonusEstamina: alcancados.reduce((t, cfg) => t + cfg.estamina, 0) + doPilar("estamina"),
    atributos,
    pendentes,
    pilaresPendentes,
    pilaresValendo: valendo.length,
    fundacao: fundacao ? { estagio: fundacao.estagio, pinaculo: fundacao.pinaculo } : null,
    pilares,
    podeErguerPilar: nivel >= tabela.pilares.nivelMinimo && pilares.length < maximoDePilares
  };
}
