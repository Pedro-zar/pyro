/*
 * Linhas das listas da ficha de ator: o que cada tipo de item mostra na
 * lista (detalhes por extenso, colunas da cauda, resumo aberto pelo clique).
 *
 * Funções puras sobre o ator e o item, fora da classe da ficha: o mesmo
 * item sai igual na lista de origem e nos Favoritos, e cada formato pode ser
 * lido e testado sem abrir a ficha.
 */
import { PYRO } from "../config.mjs";
import { equipado } from "../inventario-regras.mjs";
import { textosDoCustoDaEscala } from "../escala.mjs";
import { alcanceDaArma, textoDeAlcance } from "../efeitos.mjs";
import { regraMental } from "../condicoes.mjs";
import { SYSTEM_ID } from "../sistema.mjs";
import { enriquecer, loc } from "../ui.mjs";
import { comUnidade, calcularFormula } from "../dados.mjs";
import { descreverRequisito } from "../progressao.mjs";
import {
  tracosDaTecnica, valorDoTraco, textoDoValor, textoDaCondicao,
  posturaExigida, posturaAtivaVale, acoesVariam, acoesDaArma
} from "../tecnica.mjs";

/** "1 ação" ou "2 ações": a chave do singular ou do plural pelo número. */
const umOuVarios = (n, um, varios) => loc(Number(n) === 1 ? um : varios);

/** Linha padrão das listas: nome + uma coluna só de detalhes por extenso. */
const detalheUnico = texto =>
  [{ texto, classe: "col-detalhes", dica: texto }];

/**
 * Monta as linhas de uma lista. `montar` devolve o que muda por tipo:
 * detalhes (colunas), linha2, resumo (pares label/valor) e flags de equipar.
 */
export async function linhasDaLista(itens, montar) {
  const usaveis = ["arma", "consumivel", "habilidade", "tecnica", "runa", "pericia"];
  return Promise.all(itens.map(async item => ({
    id: item.id,
    img: item.img,
    name: item.name,
    detalhes: [],
    cauda: [],
    // Ícone de d20 que aparece no hover e dispara o mesmo "usar" do menu.
    usavel: usaveis.includes(item.type),
    // Favoritável = o que se usa ou equipa em combate. A runa entra porque
    // é por ela que a magia começa; o caminho não.
    favoritavel: ["arma", "equipamento", "consumivel", "habilidade", "tecnica", "runa", "pericia"]
      .includes(item.type),
    favorito: !!item.getFlag(SYSTEM_ID, "favorito"),
    descricaoHTML: await enriquecer(item.system.descricao, item),
    ...montar(item)
  })));
}

/** Arma: dano, ações, alcance de agora e peso. */
export function linhaArma(actor, item) {
  const sys = item.system;
  const danos = (sys.danos ?? []).filter(d => d.formula?.trim());
  const resumoDano = danos
    .map(d => `${d.formula} ${loc(PYRO.tiposDano[d.tipo]?.label ?? d.tipo).toLocaleLowerCase()}`)
    .join(" + ");
  // O alcance da lista é o que a arma tem AGORA: um efeito que estica o
  // golpe muda o número aqui, e não só no card do ataque.
  const alcance = textoDeAlcance(alcanceDaArma(actor, item));
  // As ações já com o tamanho da arma frente ao de quem a segura (SRD 7.2).
  const acoes = acoesDaArma(actor, item);
  // "6d6 cortante, 2 ações, alcance 1m, peso 9"
  const detalheTexto = [
    resumoDano || null,
    acoes ? `${acoes} ${umOuVarios(acoes, "PYRO.Custos.acao", "PYRO.Custos.acaoPlural")}` : null,
    `${loc("PYRO.Item.Alcance").toLocaleLowerCase()} ${alcance}`,
    `${loc("PYRO.PesoAbrev")} ${sys.peso}`
  ].filter(Boolean).join(", ");
  return {
    detalhes: detalheUnico(detalheTexto),
    cauda: [],
    resumo: [
      { label: loc("PYRO.Item.Dano"), valor: resumoDano || "—" },
      { label: loc("PYRO.Acoes"), valor: sys.acoes },
      { label: loc("PYRO.Item.Maos"), valor: sys.maos },
      { label: loc("PYRO.Item.Alcance"), valor: alcance },
      { label: loc("PYRO.Item.UsaMunicao"), valor: loc(sys.usaMunicao ? "PYRO.Sim" : "PYRO.Nao") },
      { label: loc("PYRO.Peso"),
        valor: sys.pilha ? `${sys.peso} kg/un.` : sys.peso },
      { label: loc("PYRO.Item.Custo"), valor: sys.custo },
      { label: loc("PYRO.Quantidade"), valor: sys.quantidade }
    ]
  };
}

/**
 * Equipamento (e artefato, item arcano, mochila): parte do corpo, defesas,
 * peso. O artefato não se veste: não tem parte, defesa nem botão de equipar.
 */
export function linhaEquipamento(actor, item) {
  const sys = item.system;
  const artefato = sys.categoria === "artefato";
  const defesas = [];
  for (const [cat, val] of Object.entries(sys.defesas.categorias)) {
    if (val) defesas.push(`${loc(PYRO.categoriasDano[cat])} +${val}`);
  }
  for (const [tipo, val] of Object.entries(sys.defesas.tipos)) {
    if (val) defesas.push(`${loc(PYRO.tiposDano[tipo].label)} +${val}`);
  }
  // Mochila e item arcano carregam um número que só eles têm: ele vai
  // junto na linha, senão a lista deles não diria nada de útil.
  const extra = [];
  if (sys.categoria === "arcano" && sys.reducaoMana) {
    extra.push({ chave: "PYRO.Item.ReducaoMana", texto: `-${sys.reducaoMana}` });
  }
  // "Costas, carga extra +54, peso 1"
  const detalheTexto = [
    artefato ? null : (loc(PYRO.partesCorpo[sys.parte] ?? "") || null),
    ...extra.map(e => `${loc(e.chave).toLocaleLowerCase()} ${e.texto}`),
    `${loc("PYRO.PesoAbrev")} ${sys.peso} kg/un.`
  ].filter(Boolean).join(", ");
  return {
    equipavel: !artefato,
    // Sem botão de equipar, reserva o espaço dele: as linhas alinham igual.
    espacoEquipar: artefato,
    equipado: !artefato && equipado(item, [...actor.items]),
    detalhes: detalheUnico(detalheTexto),
    cauda: [],
    resumo: [
      ...(artefato ? [] : [{ label: loc("PYRO.Item.Parte"), valor: loc(PYRO.partesCorpo[sys.parte] ?? "") }]),
      ...extra.map(e => ({ label: loc(e.chave), valor: e.texto })),
      ...(artefato ? [] : [
        { label: loc("PYRO.Defesas"), valor: defesas.join(" · ") || "—" },
        { label: loc("PYRO.Bloquear"), valor: sys.bloqueio || "—" },
        { label: loc("PYRO.Esquivar"), valor: sys.esquiva || "—" }
      ]),
      { label: loc("PYRO.Peso"), valor: sys.peso },
      { label: loc("PYRO.Item.Custo"), valor: sys.custo },
      { label: loc("PYRO.Quantidade"), valor: sys.quantidade }
    ]
  };
}

/** Consumível e munição: fórmula ou tipo de dano, quantidade, peso. */
export function linhaConsumivel(actor, item) {
  const sys = item.system;
  const tipoDano = loc(PYRO.tiposDano[sys.tipoDano]?.label ?? "");
  /*
   * "munição, perfurante, Costas, 20 unidades, peso 2 (lote)" ou
   * "2d4, 1 ação, 3 unidades, peso 2". O lote pesa o que está escrito,
   * uma vez só, não importa a quantidade; o custo fica no resumo.
   */
  const detalheTexto = [
    sys.municao ? loc("PYRO.Item.MunicaoTag") : null,
    sys.municao ? (tipoDano.toLocaleLowerCase() || null) : null,
    sys.formula || null,
    sys.municao
      ? (loc(PYRO.partesCorpo[sys.parte] ?? "") || null)
      : (sys.acoes ? `${sys.acoes} ${umOuVarios(sys.acoes, "PYRO.Custos.acao", "PYRO.Custos.acaoPlural")}` : null),
    sys.quantidade
      ? `${sys.quantidade} ${umOuVarios(sys.quantidade, "PYRO.Item.Unidade", "PYRO.Item.UnidadePlural")}`
      : null,
    `${loc("PYRO.PesoAbrev")} ${sys.peso} kg/un.`
  ].filter(Boolean).join(", ");
  return {
    equipavel: sys.municao,
    // Sem botão de equipar, reserva o espaço dele: as linhas com e sem
    // munição alinham igual.
    espacoEquipar: !sys.municao,
    equipado: equipado(item, [...actor.items]),
    detalhes: detalheUnico(detalheTexto),
    cauda: [],
    resumo: [
      { label: loc("PYRO.Item.Formula"), valor: sys.formula || "—" },
      ...(sys.municao ? [{ label: loc("PYRO.Item.TipoDano"), valor: tipoDano }] : []),
      { label: loc("PYRO.Quantidade"), valor: sys.quantidade },
      { label: loc("PYRO.Peso"),
        valor: `${sys.peso} kg/un.` },
      { label: loc("PYRO.Item.Custo"), valor: sys.custo }
    ]
  };
}

/** Habilidade. `agrupada`: dentro do grupo do caminho, que já diz de onde ela vem. */
export function linhaHabilidade(actor, item, agrupada = false) {
  const sys = item.system;
  const caminhoNome = actor.items.get(sys.caminho)?.name
    ?? loc(sys.caminho === "geral" ? "PYRO.CaminhoGeral" : "PYRO.CaminhoRemovido");
  // Só a ativável cobra: mostrar o custo de uma postura seria anunciar
  // uma cobrança que não acontece (ver PYRO.cobraCustoDeUso).
  const custosPartes = !PYRO.cobraCustoDeUso(sys) ? [] : sys.custoPelaEscala ? [
    // A escalável cobra pela aba Escala: os campos antigos não valem.
    ...textosDoCustoDaEscala(sys),
    sys.custoAcoes
      ? `${sys.custoAcoes} ${umOuVarios(sys.custoAcoes, `PYRO.Custos.${sys.tipoCusto}`, `PYRO.Custos.${sys.tipoCusto}Plural`)}`
      : null
  ].filter(Boolean) : [
    sys.custoEstamina ? `${sys.custoEstamina} ${loc("PYRO.Recursos.estamina").toLocaleLowerCase()}` : null,
    sys.custoMana ? `${sys.custoMana} ${loc("PYRO.Recursos.mana").toLocaleLowerCase()}` : null,
    sys.custoEnergia ? `${sys.custoEnergia} ${loc("PYRO.Recursos.energia").toLocaleLowerCase()}` : null,
    sys.custoVontade ? `${sys.custoVontade} ${loc("PYRO.Recursos.vontade").toLocaleLowerCase()}` : null,
    ...Object.entries(sys.custosCustom ?? {}).map(([chave, valor]) =>
      PYRO.recursosCustom?.[chave] && Number(valor) > 0
        ? `${Number(valor)} ${loc(PYRO.recursosCustom[chave].label).toLocaleLowerCase()}` : null),
    sys.custoAcoes
      ? `${sys.custoAcoes} ${umOuVarios(sys.custoAcoes, `PYRO.Custos.${sys.tipoCusto}`, `PYRO.Custos.${sys.tipoCusto}Plural`)}`
      : null
  ].filter(Boolean);
  const custos = custosPartes.join(", ");
  /*
   * "Passiva, ranque 1", "Ativável, 3 estamina, 1 ação, ranque 1". Nos grupos
   * por caminho o cabeçalho do grupo já diz de onde a habilidade vem; fora
   * deles (técnicas, aba do caminho próprio, favoritos) o caminho abre a
   * lista.
   */
  /*
   * O alcance do sentido, calculado para ESTA habilidade nesta ficha —
   * é a resposta de "até onde eu sinto?" sem abrir item nenhum. A
   * densidade da região não entra aqui: a ficha mostra o sentido do
   * personagem, e a região é circunstância do mapa.
   */
  const sentido = sys.sentido?.tipo && PYRO.sentidos[sys.sentido.tipo]
    ? game.i18n.format("PYRO.Sentidos.LinhaFicha", {
        tipo: loc(`PYRO.Recursos.${sys.sentido.tipo}`).toLocaleLowerCase(),
        alcance: calcularFormula(sys.sentido.alcance,
          { ...actor.getRollData(), nvl: Number(sys.nivel) || 0 })
      })
    : null;
  const detalheTexto = [
    agrupada ? null : caminhoNome,
    // O tipo do feitiço, que é o que a afinidade do feiticeiro olha.
    sys.ehFeitico && PYRO.tiposDeFeitico[sys.tipoFeitico] ? loc(PYRO.tiposDeFeitico[sys.tipoFeitico]) : null,
    sys.adormecidaAtiva ? loc("PYRO.Despertar.Tag") : null,
    loc(PYRO.categoriasHabilidade[sys.categoria] ?? ""),
    sentido,
    ...custosPartes,
    `${loc("PYRO.Item.Ranque").toLocaleLowerCase()} ${sys.ranque}`,
    `${loc("PYRO.Uso.NivelAbrev")} ${sys.nivel}`
  ].filter(Boolean).join(", ");
  const requisito = descreverRequisito(item);
  return {
    adormecida: sys.adormecidaAtiva,
    detalhes: detalheUnico(detalheTexto),
    cauda: [],
    resumo: [
      { label: loc("TYPES.Item.caminho"), valor: caminhoNome },
      { label: loc("PYRO.Item.Categoria"), valor: loc(PYRO.categoriasHabilidade[sys.categoria] ?? "") },
      { label: loc("PYRO.Item.Ranque"), valor: sys.ranque },
      { label: loc("PYRO.Item.CustoXp"), valor: sys.ehBase ? loc("PYRO.Item.BaseTag") : sys.custoXp },
      { label: loc("PYRO.Uso.Nivel"), valor: `${sys.nivel} / ${sys.nivelMax}` },
      // O feitiço sobe pelo uso: o que já contou e o que falta para o próximo.
      ...(requisito ? [
        { label: loc("PYRO.Pericia.Progresso"), valor: textoDosContadores(sys.contadores) },
        {
          label: requisito.noMaximo ? "" : game.i18n.format("PYRO.Uso.ParaONivel", { nivel: requisito.nivel }),
          valor: requisito.texto
        }
      ] : []),
      ...(sys.escalaPorNivel ? [{ label: loc("PYRO.Item.EscalaPorNivel"), valor: sys.escalaPorNivel }] : []),
      { label: loc("PYRO.Item.Custos"), valor: custos || "—" },
      { label: loc("PYRO.Item.Formula"), valor: comUnidade(sys.formula, sys.unidadeFormula) || "—" },
      ...(sentido ? [{ label: loc("PYRO.Sentidos.Bloco"), valor: sentido }] : [])
    ]
  };
}

/**
 * Técnica: a linha resume a ação base, a condição imposta e o que cada traço
 * rende no grau comprado, que é o que se consulta antes de escolher o Esforço.
 */
export function linhaTecnica(actor, item) {
  const sys = item.system;
  const base = loc(PYRO.acoesBaseTecnica[sys.acaoBase]?.label ?? "");
  const condicao = textoDaCondicao(sys);
  // Técnica presa a uma postura: a linha diz qual, e marca quando a
  // guarda exigida não é a que está montada agora.
  const exigida = posturaExigida(actor, sys);
  const naPostura = posturaAtivaVale(actor, sys);
  const efeitos = tracosDaTecnica(sys).map(t =>
    `${loc(t.cfg.label)} ${textoDoValor(t.cfg, valorDoTraco(t.cfg, t.grau, 1))}`);
  // A que aceita várias armas não tem custo fixo: o número guardado
  // não é o que vai ser cobrado.
  const acoes = acoesVariam(sys) ? loc("PYRO.Tecnica.AcoesDaArmaCurto") : `${sys.acoes} ${umOuVarios(sys.acoes,
    PYRO.acoesBaseTecnica[sys.acaoBase]?.reacao ? "PYRO.Custos.reacao" : "PYRO.Custos.acao",
    PYRO.acoesBaseTecnica[sys.acaoBase]?.reacao ? "PYRO.Custos.reacaoPlural" : "PYRO.Custos.acaoPlural")}`;
  const detalheTexto = [
    base, acoes, condicao,
    `${loc("PYRO.Item.Ranque").toLocaleLowerCase()} ${sys.ranque}`,
    `${loc("PYRO.Uso.NivelAbrev")} ${sys.progresso.nivel}`
  ].filter(Boolean).join(", ");
  const requisito = descreverRequisito(item);
  /*
   * A postura exigida é uma marca à parte, e não mais uma vírgula no
   * meio dos detalhes: fora dela a técnica não sai, e isso precisa
   * saltar aos olhos antes do clique.
   */
  const marcaPostura = exigida ? [{
    texto: loc("PYRO.Tecnica.NaPostura", { nome: exigida.name ?? "" }),
    classe: naPostura ? "" : "perigo",
    dica: naPostura ? loc("PYRO.Tecnica.PosturaOk")
      : exigida.ausente
        ? game.i18n.format("PYRO.Tecnica.PosturaSumiu", { nome: exigida.name ?? "" })
        : loc("PYRO.Tecnica.PosturaFalta")
  }] : [];
  return {
    detalhes: [...detalheUnico(detalheTexto), ...marcaPostura],
    cauda: [],
    resumo: [
      { label: loc("PYRO.Tecnica.AcaoBase"), valor: base },
      { label: loc("PYRO.Acoes"), valor: sys.acoes },
      ...(condicao ? [{ label: loc("PYRO.Tecnica.Condicao"), valor: condicao }] : []),
    ...(exigida
      ? [{ label: loc("PYRO.Tecnica.PosturaExigida"), valor: exigida.name ?? "—" }] : []),
      { label: loc("PYRO.Item.Ranque"), valor: sys.ranque },
      { label: loc("PYRO.Tecnica.Pontos"), valor: `${sys.pontos.gastos} / ${sys.pontos.disponiveis}` },
      { label: loc("PYRO.Tecnica.Tracos"), valor: efeitos.join(" · ") || "—" },
      { label: loc("PYRO.Uso.Nivel"), valor: `${sys.progresso.nivel} / ${sys.progresso.nivelMax}` },
      ...(requisito ? [{
        label: requisito.noMaximo ? "" : game.i18n.format("PYRO.Uso.ParaONivel", { nivel: requisito.nivel }),
        valor: requisito.texto
      }] : [])
    ]
  };
}

/** "2 rotineiras, 1 difíceis, 0 muito difíceis": os usos contados desde a última subida. */
const textoDosContadores = c => [
  `${c?.rotineiras ?? 0} ${loc("PYRO.Rolagem.rotineiras").toLocaleLowerCase()}`,
  `${c?.dificeis ?? 0} ${loc("PYRO.Rolagem.dificeis").toLocaleLowerCase()}`,
  `${c?.muitoDificeis ?? 0} ${loc("PYRO.Rolagem.muitoDificeis").toLocaleLowerCase()}`
].join(", ");

/** Perícia: atributos, marcas, nível e o que falta para o próximo. */
export function linhaPericia(actor, item) {
  const sys = item.system;
  const atributos = sys.atributos.map(k => loc(PYRO.atributos[k])).join("/");
  const acumulado = textoDosContadores(sys.progresso.contadores);
  const requisito = descreverRequisito(item);
  const marcas = [
    sys.exigeFerramentas ? loc("PYRO.Pericia.FerramentasTag") : null,
    sys.contaSoSucesso ? loc("PYRO.Pericia.SoSucessoTag") : null
  ].filter(Boolean);
  return {
    ajudavel: true,
    // Inseguro não empresta confiança: o botão fica apagado, como os de
    // reação quando o peso prega o personagem no chão.
    semAjudar: regraMental(actor, "semAjudar"),
    detalhes: detalheUnico([atributos, ...marcas].join(", ")),
    cauda: [
      { texto: `${loc("PYRO.Uso.NivelAbrev")} ${sys.progresso.nivel}`, classe: "col-curto", dica: loc("PYRO.Uso.Nivel") }
    ],
    resumo: [
      { label: loc("PYRO.Pericia.Atributos"), valor: atributos || "—" },
      { label: loc("PYRO.Uso.Nivel"), valor: `${sys.progresso.nivel} / ${sys.progresso.nivelMax}` },
      { label: loc("PYRO.Pericia.Progresso"), valor: acumulado },
      ...(requisito ? [{
        label: requisito.noMaximo ? "" : game.i18n.format("PYRO.Uso.ParaONivel", { nivel: requisito.nivel }),
        valor: requisito.texto
      }] : []),
      ...(marcas.length ? [{ label: "", valor: marcas.join(", ") }] : [])
    ]
  };
}

/** Runa: elemento (com a cor) ou forma e círculo. */
export function linhaRuna(item) {
  const sys = item.system;
  const ehElemento = sys.tipoRuna === "elemento";
  const subtipo = ehElemento ? loc(PYRO.elementos[sys.subtipo]?.label ?? "") : "";
  // "Elemento: raio" quando há elemento; o gesto diz o círculo da forma.
  const tipo = loc(PYRO.tiposRuna[sys.tipoRuna] ?? "");
  const circulo = PYRO.formasMagia[sys.forma]?.circulo ?? sys.circulo;
  const detalheTexto = subtipo ? `${tipo}: ${subtipo.toLocaleLowerCase()}`
    : `${tipo} · ${game.i18n.format("PYRO.Magia.CirculoN", { n: circulo })}`;
  return {
    // Marcador lateral com a cor do elemento: ajuda a varrer a lista.
    cor: ehElemento && PYRO.elementos[sys.subtipo] ? sys.subtipo : null,
    detalhes: detalheUnico(detalheTexto),
    // O elemento sobe de nível pelo uso, e o nível abre círculos (SRD 8.4).
    cauda: ehElemento ? [{
      texto: `${loc("PYRO.Uso.NivelAbrev")} ${sys.progresso.nivel}`,
      classe: "col-curto", dica: loc("PYRO.Uso.Nivel")
    }] : [],
    resumo: [
      { label: loc("PYRO.Item.TipoRuna"), valor: loc(PYRO.tiposRuna[sys.tipoRuna] ?? "") },
      ...(subtipo ? [{ label: loc("PYRO.Item.Subtipo"), valor: subtipo }] : []),
      { label: loc("PYRO.Item.Palavra"), valor: sys.palavra || "—" }
    ]
  };
}

/** Caminho: XP disponível e gasta. */
export function linhaCaminho(item) {
  const sys = item.system;
  const afinidades = (sys.afinidades ?? [])
    .map(a => a.tipo === "outro" ? a.outro : PYRO.afinidades[a.tipo]?.label)
    .filter(Boolean).join(", ");
  const recursos = (sys.recursos ?? [])
    .map(r => loc(PYRO.recursosCustom[r]?.label ?? r)).join(", ");
  return {
    detalhes: [],
    cauda: [
      {
        texto: `${loc("PYRO.Abrev.xp")} ${sys.xpDisponivel}`,
        classe: "col-xp", dica: loc("PYRO.XpDisponivel")
      },
      {
        texto: `${loc("PYRO.Abrev.gasta")} ${sys.xpGasta}`,
        classe: "col-xp", dica: loc("PYRO.Item.XpGasta")
      }
    ],
    /*
     * Só o que não dá para ler em outro lugar da linha. Raça e detalhe já
     * estão no nome do caminho, logo acima; a curva de progressão é
     * configuração do mundo, não característica do
     * personagem. Sobra o que muda de ficha para ficha.
     */
    resumo: [
      ...(sys.ehRacial ? [{ label: "", valor: loc("PYRO.Item.EhRacial") }] : []),
      { label: loc("PYRO.Item.Xp"), valor: `${sys.xpDisponivel} / ${sys.xp}` },
      ...(sys.usaMagia
        ? [{ label: loc("PYRO.Item.Afinidades"), valor: afinidades || "—" }]
        : []),
      ...(recursos ? [{ label: loc("PYRO.Item.Concede"), valor: recursos }] : [])
    ]
  };
}
