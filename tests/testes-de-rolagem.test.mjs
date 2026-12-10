/**
 * Caracterização dos fluxos de teste: atributo, perícia, sobrecarga, reação
 * (esquiva e bloqueio), mira, resistência e teste oposto. É a rede da fase
 * que junta os sete numa sequência só: para cada cenário, o que o jogador viu
 * na janela, o card que saiu no chat e o que mudou na ficha (Vontade, PV,
 * exaustão) têm de continuar iguais.
 *
 * Os dados caem sempre no valor máximo (ver ambiente.mjs), e há cenários
 * com dados no mínimo para cobrir as falhas.
 */
import test from "node:test";
import { dialogos, mensagens, dadosFixos, PYRO } from "./ambiente.mjs";
import { registro, nomeDoTeste } from "./registro.mjs";
import { criarAtor, darItem, reiniciarIds } from "./fabrica.mjs";
import { aplicarExaustao } from "../module/efeitos.mjs";
import { rolarMira } from "../module/mira.mjs";
import { rolarResistencia } from "../module/resistencia.mjs";
import { prepararLado, rolarLado, decidirVencedor, classeDoLado } from "../module/teste-oposto.mjs";

const confere = registro(nomeDoTeste(import.meta.url));
const atrib = (v = {}) => Object.fromEntries(
  ["for", "vig", "des", "agi", "int", "sab", "pre"].map(k => [k, { valor: v[k] ?? 10 }]));

/** Personagem padrão dos cenários, com Vontade para gastar. */
function heroi(extra = {}) {
  return criarAtor({
    name: "Herói",
    system: {
      det: 2,
      atributos: atrib({ for: 14, des: 13, sab: 12, vig: 11 }),
      recursos: { vontade: { value: 6 }, pv: { value: 40 }, estamina: { value: 40 }, mana: { value: 20 } },
      ...extra.system
    },
    items: extra.items ?? []
  });
}

/** O que um cenário produziu: janelas, mensagens e o estado da ficha. */
function resultado(ator, retorno) {
  return {
    retorno: retorno === undefined ? "$undefined" : (typeof retorno === "object" ? "[objeto]" : retorno),
    janelas: dialogos.abertos.map(d => ({ titulo: d.titulo, conteudo: d.conteudo.replace(/\s+/g, " ").trim() })),
    mensagens: mensagens.lista.map(m => ({
      flavor: m.flavor ?? "",
      content: String(m.content ?? "").replace(/\s+/g, " ").trim(),
      rolls: (m.rolls ?? []).map(r => ({ formula: r.formula, total: r.total })),
      flags: m.flags ?? null
    })),
    ficha: ator ? {
      vontade: ator.system.recursos.vontade.value,
      pv: ator.system.recursos.pv.value,
      estamina: ator.system.recursos.estamina.value,
      exaustao: ator.effects.map(e => ({ nome: e.name, statuses: [...e.statuses] }))
    } : null
  };
}

/** Roda um cenário limpo: fila de respostas, dados e chat zerados. */
async function cenario(nome, { respostas = [], dado = null }, montar) {
  dialogos.limpar();
  mensagens.limpar();
  reiniciarIds();
  dadosFixos.valor = dado;
  dialogos.responder(...respostas);
  const { ator, rodar } = await montar();
  let retorno;
  try { retorno = await rodar(); } catch (erro) { retorno = `erro: ${erro.message}`; }
  confere(nome, resultado(ator, retorno));
  dadosFixos.valor = null;
}

const RESPOSTA = (extra = {}) => ({ bonus: 0, vantagem: 0, desvantagem: 0, nd: "", ...extra });

test("teste de atributo", async () => {
  await cenario("atributo.rapido", {}, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarAtributo("for", { rapido: true }) };
  });
  await cenario("atributo.comND.sucesso", { respostas: [RESPOSTA({ nd: 12, bonus: 2 })] }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarAtributo("for") };
  });
  await cenario("atributo.comND.falha", { respostas: [RESPOSTA({ nd: 30 })], dado: 1 }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarAtributo("des") };
  });
  await cenario("atributo.vontade", { respostas: [RESPOSTA({ nd: 15, vontadeBeneficio: 2, vontadeInspiracao: true })] }, () => {
    const ator = heroi({ system: { recursos: { vontade: { value: 9 } } } });
    return { ator, rodar: () => ator.rolarAtributo("sab") };
  });
  await cenario("atributo.poolZerada", { respostas: [RESPOSTA({ nd: 10, desvantagem: 9 })] }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarAtributo("vig") };
  });
  await cenario("atributo.exausto", { respostas: [RESPOSTA({ nd: 10 })] }, async () => {
    const ator = heroi();
    await aplicarExaustao(ator, 3);
    return { ator, rodar: () => ator.rolarAtributo("for") };
  });
  await cenario("atributo.cancelado", {}, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarAtributo("for") };
  });
});

test("teste de perícia", async () => {
  const comPericia = (sys = {}) => {
    const ator = heroi();
    const pericia = darItem(ator, "pericia", { name: "Atletismo",
      system: { atributos: ["for", "vig"], progresso: { nivel: 6 }, aprendida: true, ...sys } });
    return { ator, pericia };
  };
  await cenario("pericia.treinada", { respostas: [RESPOSTA({ atributo: "vig", nd: 15 })] }, () => {
    const { ator, pericia } = comPericia();
    return { ator, rodar: () => ator.rolarPericia(pericia) };
  });
  await cenario("pericia.semTreino", { respostas: [RESPOSTA({ atributo: "for", nd: 14 })] }, () => {
    const { ator, pericia } = comPericia({ aprendida: false, progresso: { nivel: 0 } });
    return { ator, rodar: () => ator.rolarPericia(pericia) };
  });
  await cenario("pericia.semFerramentas", { respostas: [RESPOSTA({ atributo: "for", nd: 14, semFerramentas: true })] }, () => {
    const { ator, pericia } = comPericia({ exigeFerramentas: true });
    return { ator, rodar: () => ator.rolarPericia(pericia) };
  });
  await cenario("pericia.contaSoSucesso.falha", { respostas: [RESPOSTA({ atributo: "for", nd: 25 })], dado: 1 }, () => {
    const { ator, pericia } = comPericia({ contaSoSucesso: true });
    return { ator, rodar: () => ator.rolarPericia(pericia) };
  });
  await cenario("pericia.ajudar", { respostas: [RESPOSTA({ atributo: "for", nd: 12 })] }, () => {
    const { ator, pericia } = comPericia();
    return { ator, rodar: () => ator.rolarPericia(pericia, { ajudar: true }) };
  });
  await cenario("pericia.ndPedido", { respostas: [RESPOSTA({ atributo: "for", nd: 18 })] }, () => {
    const { ator, pericia } = comPericia();
    return { ator, rodar: () => ator.rolarPericia(pericia, { nd: 18 }) };
  });
});

test("teste de sobrecarga", async () => {
  await cenario("sobrecarga.sucesso", { respostas: [RESPOSTA({ nd: 14, exaustao: 2 })] }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarSobrecarga({ nd: 14, exaustao: 2, atributo: "sab" }) };
  });
  await cenario("sobrecarga.falha", { respostas: [RESPOSTA({ nd: 20, exaustao: 3 })], dado: 1 }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarSobrecarga({ nd: 20, exaustao: 3, atributo: "vig", bonusAtributo: 2 }) };
  });
  await cenario("sobrecarga.pelaFicha", { respostas: [RESPOSTA({ atributo: "sab", nd: 12, exaustao: 1 })] }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarSobrecarga({}) };
  });
  await cenario("sobrecarga.cancelada", {}, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarSobrecarga({ nd: 12, exaustao: 1, atributo: "sab" }) };
  });
});

test("reações", async () => {
  const dano = (valor, tipo = "cortante") => ({ "danoRecebido.0.valor": String(valor), "danoRecebido.0.tipo": tipo });
  await cenario("esquiva.sucesso", { respostas: [RESPOSTA(dano(12))] }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarEsquiva() };
  });
  await cenario("esquiva.falha", { respostas: [RESPOSTA(dano(30))], dado: 1 }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarEsquiva() };
  });
  await cenario("bloqueio.vantagem", { respostas: [RESPOSTA({ ...dano(9, "impacto"), vantagem: 1, vontadeBeneficio: 1 })] }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarBloqueio() };
  });
  await cenario("bloqueio.semDano", { respostas: [RESPOSTA()] }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarBloqueio() };
  });
  await cenario("esquiva.doisTipos", {
    respostas: [RESPOSTA({ ...dano(8), "danoRecebido.1.valor": "5", "danoRecebido.1.tipo": "calor" })]
  }, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.rolarEsquiva() };
  });
});

test("mira", async () => {
  await cenario("mira.perto", { respostas: [RESPOSTA({ nd: 6, distancia: 6 })] }, () => {
    const ator = heroi();
    return { ator, rodar: () => rolarMira(ator, { distancia: 6, limite: 2, alcance: 10 }) };
  });
  await cenario("mira.longe.erra", { respostas: [RESPOSTA({ nd: 40, distancia: 40 })], dado: 1 }, () => {
    const ator = heroi();
    return { ator, rodar: () => rolarMira(ator, { distancia: 40, limite: 2, alcance: 10 }) };
  });
  await cenario("mira.pericia", { respostas: [RESPOSTA({ nd: 12, distancia: 12 })] }, () => {
    const ator = heroi();
    const pericia = darItem(ator, "pericia", { name: "Mirar",
      system: { atributos: ["des"], progresso: { nivel: 5 }, aprendida: true } });
    return { ator, rodar: () => rolarMira(ator, { pericia, distancia: 12 }) };
  });
});

test("resistência", async () => {
  await cenario("resistencia.atributo", { respostas: [RESPOSTA({ nd: 14 })] }, () => {
    const ator = heroi();
    return { ator, rodar: () => rolarResistencia(ator, { nd: 14 }) };
  });
  await cenario("resistencia.escolha", { respostas: [RESPOSTA({ nd: 14, resistencia: "1" })] }, () => {
    const ator = heroi();
    darItem(ator, "pericia", { name: "Vontade de Ferro", system: { atributos: ["sab"], progresso: { nivel: 4 }, aprendida: true } });
    return { ator, rodar: () => rolarResistencia(ator, { nd: 14,
      opcoes: [{ pericia: "", atributo: "vig" }, { pericia: "Vontade de Ferro", atributo: "sab" }],
      naFalha: "<p>falhou</p>", noSucesso: "<p>resistiu</p>" }) };
  });
  await cenario("resistencia.falha", { respostas: [RESPOSTA({ nd: 25 })], dado: 1 }, () => {
    const ator = heroi();
    return { ator, rodar: () => rolarResistencia(ator, { nd: 25, naFalha: "<p>falhou</p>" }) };
  });
  await cenario("resistencia.semDt", {}, () => {
    const ator = heroi();
    return { ator, rodar: () => rolarResistencia(ator, { nd: 0 }) };
  });
});

test("teste oposto", async () => {
  const a = heroi();
  const b = criarAtor({ name: "Rival", type: "npc", hasPlayerOwner: false,
    system: { det: 3, atributos: atrib({ for: 12, des: 16 }) } });
  darItem(b, "pericia", { name: "Furtividade", system: { atributos: ["des"], progresso: { nivel: 8 }, aprendida: true } });
  const ladoA = prepararLado(a, { atributo: "for", bonus: 1, vantagem: 0, desvantagem: 0 });
  const ladoB = prepararLado(b, { teste: "Furtividade", atributo: "des", bonus: 0, vantagem: 1, desvantagem: 0 });
  const tirar = l => ({ atributo: l.atributo, valor: l.valor, opts: l.opts, pool: l.pool,
    modificador: l.modificador, det: l.det, jogador: l.jogador, pericia: l.pericia?.name ?? null });
  confere("oposto.lados", { a: tirar(ladoA), b: tirar(ladoB) });
  dadosFixos.valor = null;
  const ra = await rolarLado(ladoA, {});
  dadosFixos.valor = 2;
  const rb = await rolarLado(ladoB, {});
  dadosFixos.valor = null;
  const vencedor = decidirVencedor(ra, rb, "b");
  confere("oposto.resultado", {
    totais: [ra.total, rb.total], falhas: [ra.falha, rb.falha], vencedor,
    classes: [classeDoLado(ra, rb), classeDoLado(rb, ra)]
  });
  const empate = (x, y) => decidirVencedor({ ...ra, ...x }, { ...rb, ...y }, "b");
  confere("oposto.desempates", {
    maior: empate({ total: 10 }, { total: 8 }),
    falhaPerde: empate({ falha: true, total: null }, { total: 3 }),
    jogadorVence: empate({ total: 9, jogador: true }, { total: 9, jogador: false }),
    defensorVence: empate({ total: 9, jogador: false }, { total: 9, jogador: false }),
    semDefensor: decidirVencedor({ ...ra, total: 9, jogador: false, modificador: 3 }, { ...rb, total: 9, jogador: false, modificador: 1 }, ""),
    sorteio: decidirVencedor({ ...ra, total: 9, jogador: false, modificador: 1, det: 2 }, { ...rb, total: 9, jogador: false, modificador: 1, det: 2 }, "")
  });
});

test("Vontade de Viver, Tomar ar e cura", async () => {
  await cenario("tomarAr", {}, () => {
    const ator = heroi({ system: { recursos: { estamina: { value: 5 } } } });
    return { ator, rodar: () => ator.tomarAr() };
  });
  await cenario("aplicarCura", {}, () => {
    const ator = heroi({ system: { recursos: { pv: { value: 10 } } } });
    return { ator, rodar: () => ator.aplicarCura(7) };
  });
  await cenario("aplicarEstamina", {}, () => {
    const ator = heroi({ system: { recursos: { estamina: { value: 10 } } } });
    return { ator, rodar: () => ator.aplicarEstamina(9) };
  });
  await cenario("aplicarDano", {}, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.aplicarDano([{ tipo: "cortante", total: 9 }, { tipo: "calor", total: 4 }]) };
  });
  await cenario("aplicarDano.mental", {}, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.aplicarDano([{ tipo: "mental", total: 6 }], { mental: true }) };
  });
  await cenario("aplicarDano.cheio.dobro", {}, () => {
    const ator = heroi();
    return { ator, rodar: () => ator.aplicarDano([{ tipo: "impacto", total: 5 }], { multiplicador: 2, ignorarDefesa: true }) };
  });
});

void PYRO;
