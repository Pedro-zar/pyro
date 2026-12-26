/**
 * Caracterização dos cards de ação: conjuração de magia, técnicas (ataque,
 * reação, movimento) e o uso de itens (consumível, habilidade, feitiço). É a
 * rede da fase que junta o fechamento dos cards e a rolagem de dano: o HTML,
 * as rolagens, as flags e o que foi cobrado da ficha não podem mudar.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { dialogos, mensagens, dadosFixos } from "./ambiente.mjs";
import { registro, nomeDoTeste } from "./registro.mjs";
import { criarAtor, darItem, reiniciarIds } from "./fabrica.mjs";
import { calcular, montarFrase, resumoDaFrase, conjurar, itensDaFrase } from "../module/magia.mjs";
import { usarTecnica } from "../module/tecnica.mjs";
import { completarBasicas } from "../module/tecnicas-basicas.mjs";
import { usarEscala } from "../module/escala.mjs";

const confere = registro(nomeDoTeste(import.meta.url));
const atrib = (v = {}) => Object.fromEntries(
  ["for", "vig", "des", "agi", "int", "sab", "pre"].map(k => [k, { valor: v[k] ?? 10 }]));

function mago() {
  return criarAtor({
    name: "Maga",
    system: {
      det: 3,
      atributos: atrib({ int: 14, sab: 14, vig: 10 }),
      recursos: { mana: { value: 200 }, estamina: { value: 80 }, pv: { value: 60 }, vontade: { value: 5 } }
    },
    items: [
      { type: "caminho", name: "Caminho da Maga", system: { nomeCaminho: "Maga", usaMagia: true,
        afinidades: [{ tipo: "fogo", outro: "" }, { tipo: "raio", outro: "" }] } },
      { type: "runa", name: "Brasa", system: { tipoRuna: "elemento", subtipo: "fogo", palavra: "Brasa" } },
      { type: "runa", name: "Choque", system: { tipoRuna: "elemento", subtipo: "raio", palavra: "Choque" } },
      { type: "runa", name: "Lâmina", system: { tipoRuna: "elemento", subtipo: "morte", palavra: "Lâmina" } }
    ]
  });
}

function lutador() {
  return criarAtor({
    name: "Lutador",
    system: {
      det: 2,
      atributos: atrib({ for: 15, vig: 13, des: 12, agi: 12 }),
      recursos: { estamina: { value: 80 }, pv: { value: 50 }, vontade: { value: 3 } }
    },
    items: [
      { type: "arma", name: "Espada", system: { peso: 3, equipado: true, acoes: 2,
        danos: [{ formula: "2d8", tipo: "cortante" }] } },
      { type: "arma", name: "Arco", system: { peso: 2, equipado: true, acoes: 2, alcanceMenor: 10, alcanceMaximo: 40,
        danos: [{ formula: "1d10", tipo: "perfurante" }] } }
    ]
  });
}

/** O que um card produziu e o que ele cobrou. */
function retrato(ator, retorno) {
  return {
    retorno: retorno === undefined ? "$undefined" : (retorno && typeof retorno === "object" ? "[objeto]" : retorno),
    janelas: dialogos.abertos.map(d => d.titulo),
    mensagens: mensagens.lista.map(m => ({
      flavor: m.flavor ?? "",
      content: String(m.content ?? "").replace(/\s+/g, " ").trim(),
      rolls: (m.rolls ?? []).map(r => ({ formula: r.formula, total: r.total })),
      flags: m.flags ?? null
    })),
    ficha: {
      recursos: Object.fromEntries(Object.entries(ator.system.recursos).map(([k, r]) => [k, r.value])),
      economia: ator.system.economia ?? null,
      efeitos: ator.effects.map(e => ({ nome: e.name, statuses: [...e.statuses], flags: e.flags }))
    }
  };
}

async function cenario(nome, { respostas = [], dado = null } = {}, montar) {
  dialogos.limpar();
  mensagens.limpar();
  reiniciarIds();
  dadosFixos.valor = dado;
  dialogos.responder(...respostas);
  const { ator, rodar } = await montar();
  let retorno;
  try { retorno = await rodar(); } catch (erro) { retorno = `erro: ${erro.message}`; }
  confere(nome, retrato(ator, retorno));
  dadosFixos.valor = null;
}

const idDe = (ator, nome) => ator.items.find(i => i.name === nome).id;

test("magia: cálculo e prévia", () => {
  reiniciarIds();
  const ator = mago();
  const frases = {
    simples: { runas: [{ id: idDe(ator, "Brasa"), intencao: 1 }], formas: [{ chave: "projetil", intencao: 1 }] },
    intensa: { runas: [{ id: idDe(ator, "Brasa"), intencao: 4 }], formas: [{ chave: "projetil", intencao: 2 }] },
    duasRunas: { runas: [{ id: idDe(ator, "Brasa"), intencao: 2 }, { id: idDe(ator, "Choque"), intencao: 2 }],
      formas: [{ chave: "linha", intencao: 1 }] },
    modificada: { runas: [{ id: idDe(ator, "Choque"), intencao: 2 }], formas: [{ chave: "projetil", intencao: 1 }],
      modificadores: [{ chave: "amplo", usos: 1, forma: "projetil" }, { chave: "dividir", usos: 2, forma: "projetil" }] },
    subjulgar: { runas: [{ id: idDe(ator, "Lâmina"), intencao: 2 }], formas: [{ chave: "toque", intencao: 1 }] },
    semForma: { runas: [{ id: idDe(ator, "Brasa"), intencao: 1 }], formas: [] }
  };
  for (const [nome, estado] of Object.entries(frases)) {
    const frase = montarFrase(ator, estado);
    const calc = calcular(ator, frase);
    const semItens = ({ porRuna, ...resto }) => ({
      ...resto,
      porRuna: porRuna.map(({ item, forma, ...pr }) => ({ ...pr, item: item?.name, forma: forma?.chave }))
    });
    confere(`calcular.${nome}`, semItens(calc));
    confere(`calcular.${nome}.reforco`, semItens(calcular(ator, frase, { reforco: true })));
    confere(`resumo.${nome}`, resumoDaFrase(calc));
    confere(`itens.${nome}`, itensDaFrase(calc).map(i => i.name));
  }
});

test("magia: conjuração", async () => {
  const conjurarFrase = (estado, opcoes = {}) => () => {
    const ator = mago();
    const frase = montarFrase(ator, typeof estado === "function" ? estado(ator) : estado);
    return { ator, rodar: () => conjurar(ator, frase, opcoes) };
  };
  await cenario("conjurar.simples", {}, conjurarFrase(a => ({
    runas: [{ id: idDe(a, "Brasa"), intencao: 1 }], formas: [{ chave: "projetil", intencao: 1 }] })));
  await cenario("conjurar.sobrecarga", {}, conjurarFrase(a => ({
    runas: [{ id: idDe(a, "Brasa"), intencao: 8 }], formas: [{ chave: "projetil", intencao: 1 }] })));
  await cenario("conjurar.duasRunas.semRolar", {}, conjurarFrase(a => ({
    runas: [{ id: idDe(a, "Brasa"), intencao: 2 }, { id: idDe(a, "Choque"), intencao: 3 }],
    formas: [{ chave: "linha", intencao: 1 }] }), { rolarDano: false, nome: "Tempestade" }));
  await cenario("conjurar.subjulgar", {}, conjurarFrase(a => ({
    runas: [{ id: idDe(a, "Lâmina"), intencao: 2 }], formas: [{ chave: "toque", intencao: 1 }] })));
  await cenario("conjurar.semForma", {}, conjurarFrase(a => ({
    runas: [{ id: idDe(a, "Brasa"), intencao: 1 }], formas: [] })));
  await cenario("conjurar.semDt.reforco", {}, conjurarFrase(a => ({
    runas: [{ id: idDe(a, "Choque"), intencao: 2 }], formas: [{ chave: "projetil", intencao: 1 }],
    modificadores: [{ chave: "dividir", usos: 1, forma: "projetil" }] }), { usaDt: false, reforco: true }));
});

test("técnicas", async () => {
  const comBasicas = ator => { completarBasicas?.(ator); return ator; };
  const tecnica = (ator, dados) => darItem(ator, "tecnica", dados);

  await cenario("tecnica.ataque", {}, () => {
    const ator = comBasicas(lutador());
    const t = tecnica(ator, { name: "Golpe Pesado", system: { acaoBase: "atacar", ranque: 2,
      tracos: [{ chave: "potencia", grau: 1 }] } });
    const ataque = ator.items.find(i => i.name === "Espada");
    return { ator, rodar: () => usarTecnica(ator, t, { ataqueId: ataque.id, esforcos: { potencia: 1 } }) };
  });
  await cenario("tecnica.ataque.distancia", {}, () => {
    const ator = comBasicas(lutador());
    const t = tecnica(ator, { name: "Tiro", system: { acaoBase: "atacar" } });
    const arco = ator.items.find(i => i.name === "Arco");
    return { ator, rodar: () => usarTecnica(ator, t, { ataqueId: arco.id }) };
  });
  await cenario("tecnica.mover", {}, () => {
    const ator = comBasicas(lutador());
    const t = tecnica(ator, { name: "Avanço", system: { acaoBase: "mover" } });
    return { ator, rodar: () => usarTecnica(ator, t) };
  });
  await cenario("tecnica.esquiva", {}, () => {
    const ator = comBasicas(lutador());
    const t = tecnica(ator, { name: "Rolamento", system: { acaoBase: "esquivar" } });
    return { ator, rodar: () => usarTecnica(ator, t, {
      respostas: { bonus: 0, vantagem: 0, desvantagem: 0, "danoRecebido.0.valor": "10", "danoRecebido.0.tipo": "cortante" } }) };
  });
  await cenario("tecnica.esquiva.semDano", {}, () => {
    const ator = comBasicas(lutador());
    const t = tecnica(ator, { name: "Rolamento", system: { acaoBase: "esquivar" } });
    return { ator, rodar: () => usarTecnica(ator, t, { respostas: { bonus: 0 } }) };
  });
});

test("uso de itens", async () => {
  await cenario("consumivel", {}, () => {
    const ator = lutador();
    const pocao = darItem(ator, "consumivel", { name: "Poção", system: { quantidade: 2, formula: "2d4+2", acoes: 1 } });
    return { ator, rodar: () => pocao.usar() };
  });
  await cenario("consumivel.acabou", {}, () => {
    const ator = lutador();
    const pocao = darItem(ator, "consumivel", { name: "Poção", system: { quantidade: 0, formula: "2d4" } });
    return { ator, rodar: () => pocao.usar() };
  });
  await cenario("habilidade.ativavel", {}, () => {
    const ator = lutador();
    const h = darItem(ator, "habilidade", { name: "Fúria", system: { categoria: "ativavel",
      custoEstamina: 5, custoAcoes: 1, formula: "1d6 + [FOR]" } });
    return { ator, rodar: () => h.usar() };
  });
  await cenario("habilidade.semRecurso", {}, () => {
    const ator = lutador();
    const h = darItem(ator, "habilidade", { name: "Explosão", system: { categoria: "ativavel", custoMana: 500 } });
    return { ator, rodar: () => h.usar() };
  });
  await cenario("habilidade.passiva", {}, () => {
    const ator = lutador();
    const h = darItem(ator, "habilidade", { name: "Pele Dura", system: { categoria: "passiva", formula: "2" } });
    return { ator, rodar: () => h.usar() };
  });
  // O feitiço é uma habilidade usada com Intenção: energia e estamina na curva da mana.
  const feiticeiro = () => {
    const ator = criarAtor({
      name: "Feiticeira",
      system: { det: 2, atributos: atrib({ sab: 13, vig: 12 }), recursos: { energia: { value: 3 }, estamina: { value: 40 }, pv: { value: 30 } } },
      items: [{ type: "caminho", name: "Caminho do Cultivo", system: { usaFeiticaria: true, cultivo: { nivel: 3, acumulada: 100 } } }]
    });
    const feitico = darItem(ator, "habilidade", { name: "Lança de Energia", system: {
      ehFeitico: true, tipoFeitico: "emissao", custoAcoes: 1,
      feitico: { usaMira: true, usaDt: true, resistencias: [{ pericia: "Vontade", atributo: "sab" }] },
      area: { ativa: true, formas: [{ tipo: "circulo", raio: "@raio" }] },
      escala: { rotulo: "Intenção", custos: [{ recurso: "energia", base: 1 }, { recurso: "estamina", base: 1 }],
        escalamentos: [
          { nome: "Dano", base: 2, porPonto: 1, faces: 8, tipoDano: "energia" },
          { nome: "Alcance (metros)", base: 6, porPonto: 3, faces: 0, tipoDano: "" },
          { nome: "Raio (metros)", base: 1, porPonto: 1, faces: 0, tipoDano: "" }
        ] } } });
    return { ator, feitico };
  };
  await cenario("feitico.intencao1", {}, () => {
    const { ator, feitico } = feiticeiro();
    return { ator, rodar: () => usarEscala(ator, feitico, {}) };
  });
  await cenario("feitico.semEnergia", {}, () => {
    const { ator, feitico } = feiticeiro();
    ator._dadosSystem.recursos.energia.value = 0;
    ator.items.find(i => i.type === "caminho")._dadosSystem.cultivo.acumulada = 0;
    ator.preparar();
    return { ator, rodar: () => usarEscala(ator, feitico, {}) };
  });
  await cenario("feitico.sobrecarga", {}, () => {
    const { ator, feitico } = feiticeiro();
    ator._dadosSystem.recursos.energia.value = 30;
    ator.preparar();
    return { ator, rodar: () => usarEscala(ator, feitico, { 0: 6 }) };
  });
  await cenario("mostrarNoChat", {}, () => {
    const ator = lutador();
    const e = darItem(ator, "equipamento", { name: "Capa", system: { descricao: "<p>Uma capa.</p>" } });
    return { ator, rodar: () => e.mostrarNoChat() };
  });
});

test("gastar exatamente a estamina que tem: o uso sai, e só o seguinte é barrado", async () => {
  const estaminaEm = (ator, valor) => { ator._dadosSystem.recursos.estamina.value = valor; ator.preparar(); };
  const limpar = () => { mensagens.limpar(); dialogos.limpar(); ui.notifications.avisos = []; };
  const avisos = [];
  const avisoOriginal = ui.notifications.warn;
  ui.notifications.warn = texto => { avisos.push(texto); };
  try {
    /* --- Técnica de ataque ------------------------------------------------ */
    const montar = () => {
      const ator = lutador();
      completarBasicas?.(ator);
      const t = darItem(ator, "tecnica", { name: "Golpe Pesado", system: { acaoBase: "atacar", ranque: 2,
        tracos: [{ chave: "potencia", grau: 1 }] } });
      const ataque = ator.items.find(i => i.name === "Espada");
      return { ator, golpear: () => usarTecnica(ator, t, { ataqueId: ataque.id, esforcos: { potencia: 1 } }) };
    };
    // O custo sai de uma execução com estamina de sobra.
    const medida = montar();
    await medida.golpear();
    const custo = 80 - medida.ator.system.recursos.estamina.value;
    assert.ok(custo > 0, "a técnica do teste precisa custar estamina");

    const { ator, golpear } = montar();
    estaminaEm(ator, custo);
    limpar(); avisos.length = 0;
    await golpear();
    assert.equal(ator.system.recursos.estamina.value, 0);
    assert.equal(mensagens.lista.length, 1, "o ataque saiu");
    assert.match(mensagens.lista[0].content, /ações/, "com as ações no card");
    assert.deepEqual(avisos, []);
    // Agora sim ele está sem fôlego: o golpe seguinte não sai e nada é cobrado.
    limpar();
    await golpear();
    assert.equal(mensagens.lista.length, 0);
    assert.equal(ator.system.recursos.pv.value, 50);
    assert.deepEqual(avisos, ["PYRO.Alerta.SoTomarAr"].map(c => game.i18n.localize(c)));

    /* --- Feitiço (habilidade com Intenção) ------------------------------- */
    avisos.length = 0;
    reiniciarIds();
    const feiticeiro = criarAtor({
      system: { det: 2, atributos: atrib({ sab: 13, vig: 12 }), recursos: { energia: { value: 3 }, estamina: { value: 1 }, pv: { value: 30 } } },
      items: [{ type: "caminho", name: "Caminho do Cultivo", system: { usaFeiticaria: true, cultivo: { nivel: 3, acumulada: 0 } } }]
    });
    const feitico = darItem(feiticeiro, "habilidade", { name: "Lança", system: { ehFeitico: true, custoAcoes: 1,
      escala: { custos: [{ recurso: "energia", base: 1 }, { recurso: "estamina", base: 1 }],
        escalamentos: [{ nome: "Dano", base: 2, porPonto: 1, faces: 8, tipoDano: "energia" }] } } });
    limpar();
    assert.ok(await usarEscala(feiticeiro, feitico, {}));
    assert.equal(feiticeiro.system.recursos.estamina.value, 0);
    assert.match(mensagens.lista[0].content, /1 ação/, "a ação entra no card, e não sai de graça");
    assert.deepEqual(avisos, []);
    limpar();
    assert.equal(await usarEscala(feiticeiro, feitico, {}), false);
    assert.equal(mensagens.lista.length, 0);
    assert.equal(feiticeiro.system.recursos.energia.value, 2);

    /* --- Habilidade comum -------------------------------------------------- */
    avisos.length = 0;
    const comum = lutador();
    const hab = darItem(comum, "habilidade", { name: "Investida", system: { categoria: "ativavel", custoAcoes: 2, custoEstamina: 3 } });
    estaminaEm(comum, 3);
    limpar();
    await hab.usar();
    assert.equal(comum.system.recursos.estamina.value, 0);
    assert.match(mensagens.lista[0].content, /2 ações/);
    assert.deepEqual(avisos, []);
    limpar();
    await hab.usar();
    assert.equal(mensagens.lista.length, 0);
    assert.equal(comum.system.recursos.pv.value, 50, "sem estamina a habilidade não sai nem cobra dos PV");
  } finally {
    ui.notifications.warn = avisoOriginal;
  }
});
