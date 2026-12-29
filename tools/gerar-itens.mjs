import { presetItem, PRESETS, escudo } from '../module/inventario-regras.mjs';
/**
 * Gera os documentos de origem do compêndio de itens a partir de tools/itens.md.
 *
 * O markdown é a fonte da verdade: você edita as tabelas lá, roda este script e
 * depois o compilar-packs.mjs. O que sai daqui é um JSON por item em
 * packs/_source/itens/, no formato que o empacotador do Foundry espera.
 *
 * O que o script NÃO faz é inventar mecânica. Texto de efeito que não cabe em
 * nenhum campo do sistema continua inteiro na descrição do item, e no fim da
 * execução sai um relatório do que ficou só como texto — para essa lista virar
 * a fila do que ainda falta modelar, em vez de sumir em silêncio.
 *
 *   node tools/gerar-itens.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { RAIZ, SISTEMA, idEstavel } from "./compendios.mjs";

const ENTRADA = path.join(RAIZ, "tools", "itens.md");
const SAIDA = path.join(RAIZ, "packs", "_source", "itens");

/* -------------------------------------------------------------------------- */
/*  Tabelas de tradução                                                       */
/* -------------------------------------------------------------------------- */

/** Ordem das pastas de categoria, igual à do inventário da ficha. */
const CATEGORIAS = [
  { chave: "equipamento", titulo: "Equipamentos",  pasta: "Equipamentos" },
  { chave: "arma",        titulo: "Armas",         pasta: "Armas" },
  { chave: "municao",     titulo: "Munições",      pasta: "Munições" },
  { chave: "artefato",    titulo: "Artefatos",     pasta: "Artefatos" },
  { chave: "arcano",      titulo: "Itens Arcanos", pasta: "Itens Arcanos" },
  { chave: "mochila",     titulo: "Mochilas",      pasta: "Mochilas" },
  { chave: "consumivel",  titulo: "Consumíveis",   pasta: "Consumíveis" },
  // Fica dentro de Consumíveis, numa pasta só, sem divisão por raridade.
  { chave: "pilula",      titulo: "Pílulas de Cultivo", pasta: "Pílulas de Cultivo", dentroDe: "consumivel" },
  { chave: "nucleo",      titulo: "Núcleos de Condensação de QI", pasta: "Núcleos de Condensação de QI", dentroDe: "consumivel" }
];

/** Raridades canônicas, da mais comum para a mais rara. */
const RARIDADES = [
  { chave: "bruto",    pasta: "Bruto" },
  { chave: "comum",    pasta: "Comum" },
  { chave: "incomum",  pasta: "Incomum" },
  { chave: "raro",     pasta: "Raro" },
  { chave: "lendario", pasta: "Lendário" },
  { chave: "mitico",   pasta: "Mítico" }
];

/** Aceita singular, plural e as duas flexões de gênero dos títulos. */
const RARIDADE_POR_TEXTO = {
  bruto: "bruto", brutos: "bruto", bruta: "bruto", brutas: "bruto",
  comum: "comum", comuns: "comum",
  incomum: "incomum", incomuns: "incomum",
  raro: "raro", raros: "raro", rara: "raro", raras: "raro",
  lendario: "lendario", lendarios: "lendario", lendaria: "lendario",
  mitico: "mitico", miticos: "mitico", mitica: "mitico"
};

const PARTES = {
  cabeca: "cabeca", peitoral: "peitoral", costas: "costas", cintura: "cintura",
  pescoco: "pescoco", anel: "aneis", aneis: "aneis", aneis2: "aneis",
  mao: "maos", maos: "maos", pes: "pes", pe: "pes",
  // Escudo é empunhado: o sistema já trata escudo como equipamento de mão.
  escudo: "maos"
};

const TIPOS_DANO = {
  cortante: "cortante", impacto: "impacto", perfurante: "perfurante",
  energia: "energia", calor: "calor", frio: "frio", mental: "mental"
};

const ATRIBUTOS = {
  forca: "for", vigor: "vig", destreza: "des", agilidade: "agi",
  intelecto: "int", sabedoria: "sab", presenca: "pre"
};

/*
 * Ícones do conjunto do sistema (ver tools/gerar-icones.mjs). Caminho absoluto
 * com o id do system.json: o Foundry resolve imagem a partir da raiz de dados,
 * e a cópia de desenvolvimento tem id próprio.
 */
const icone = nome => `systems/${SISTEMA}/icons/${nome}.svg`;

const ICONES = {
  arma: icone("arma"),
  // Arma de alcance leva a lança arremessada, a mesma marca da forma Projétil.
  armaDistancia: icone("projetil"),
  equipamento: icone("equipamento"),
  municao: icone("projetil"),
  // Artefato e item arcano são mágicos: levam a marca da magia.
  artefato: icone("magia"),
  arcano: icone("magia"),
  // Mochila continua na sacola do próprio Foundry: não há marca nossa para ela.
  mochila: "icons/svg/item-bag.svg",
  consumivel: icone("consumivel")
};

/* -------------------------------------------------------------------------- */
/*  Utilidades                                                                */
/* -------------------------------------------------------------------------- */

const semAcento = t => String(t ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const numero = t => {
  const n = Number(String(t ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** Markdown simples da célula vira HTML de parágrafo. */
function paragrafos(...textos) {
  return textos
    .map(t => String(t ?? "").trim())
    .filter(t => t && t !== "—" && t !== "-")
    .map(t => t.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"))
    .map(t => `<p>${t}</p>`)
    .join("");
}

/** Linhas de dados de uma tabela markdown, já sem cabeçalho e separador. */
function lerTabela(linhas) {
  const celulas = l => l.split("|").slice(1, -1).map(c => c.trim());
  const cabecalho = celulas(linhas[0]);
  const dados = linhas.slice(2)
    .filter(l => l.trim().startsWith("|"))
    .map(celulas)
    .filter(c => c.some(v => v && v !== "—" && v !== "-"));
  return { cabecalho, dados };
}

/* -------------------------------------------------------------------------- */
/*  Leitura do markdown                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Quebra o arquivo em blocos { categoria, raridade, tabela }. A raridade vem
 * do subtítulo quando existe; nas tabelas que têm coluna de Raridade, ela vem
 * de cada linha e o subtítulo é ignorado.
 */
function lerBlocos(texto) {
  const blocos = [];
  let categoria = null;
  let raridade = null;
  let buffer = [];

  const fechar = () => {
    if (buffer.length >= 2 && categoria) {
      blocos.push({ categoria, raridade, ...lerTabela(buffer) });
    }
    buffer = [];
  };

  for (const linha of texto.split(/\r?\n/)) {
    if (linha.startsWith("## ")) {
      fechar();
      const titulo = semAcento(linha.slice(3));
      categoria = CATEGORIAS.find(c => semAcento(c.titulo) === titulo) ?? null;
      raridade = null;
      continue;
    }
    if (linha.startsWith("### ")) {
      fechar();
      raridade = RARIDADE_POR_TEXTO[semAcento(linha.slice(4))] ?? null;
      continue;
    }
    if (linha.trim().startsWith("|")) buffer.push(linha);
    else fechar();
  }
  fechar();
  return blocos;
}

/* -------------------------------------------------------------------------- */
/*  Conversores por categoria                                                 */
/* -------------------------------------------------------------------------- */

const naoMapeado = [];
const anotar = (nome, texto) => { if (texto) naoMapeado.push({ nome, texto }); };

/** Coluna da tabela pelo nome do cabeçalho, tolerante a acento e caixa. */
function coluna(cabecalho, ...nomes) {
  const alvos = nomes.map(semAcento);
  return cabecalho.findIndex(c => alvos.includes(semAcento(c)));
}

/**
 * Lê defesas, bloqueio e esquiva de um texto de efeito.
 *
 * Cuidado com duas formas parecidas: "Defesa Energética" é a categoria
 * inteira (calor, frio e energia), enquanto "Defesa de Energia" é só o tipo
 * energia. Trocar uma pela outra muda bastante a conta de dano.
 */
function lerEfeitoDefensivo(texto) {
  const saida = {
    categorias: { fisico: 0, energetico: 0, mental: 0 },
    tipos: {}, bloqueio: "", esquiva: "", sobrou: []
  };
  if (!texto) return saida;

  for (const trecho of texto.split(/[.;]\s*/)) {
    const t = trecho.trim();
    if (!t) continue;
    let casou = false;

    // Os dados podem vir somados: "+1d12+1d4 de Esquiva".
    const bloq = t.match(/\+\s*(\d+d\d+(?:\s*\+\s*\d+d\d+)*)\s*de\s*bloqueio/i);
    if (bloq) { saida.bloqueio = bloq[1].replace(/\s*\+\s*/g, " + "); casou = true; }
    const esq = t.match(/\+\s*(\d+d\d+(?:\s*\+\s*\d+d\d+)*)\s*de\s*esquiva/i);
    if (esq) { saida.esquiva = esq[1].replace(/\s*\+\s*/g, " + "); casou = true; }

    // Categoria: "Defesa Física", "Defesa Energética", "Defesa Mental".
    for (const [rotulo, chave] of [["fisica", "fisico"], ["energetica", "energetico"], ["mental", "mental"]]) {
      const re = new RegExp(`\\+\\s*(\\d+)\\s*defesa\\s+${rotulo}`, "i");
      const m = semAcento(t).match(re);
      if (m) { saida.categorias[chave] += Number(m[1]); casou = true; }
    }
    // Tipo: "Defesa de Energia", "Defesa de Calor"...
    const tipo = semAcento(t).match(/\+\s*(\d+)\s*defesa\s+de\s+(\w+)/i);
    if (tipo && TIPOS_DANO[tipo[2]]) {
      const chave = TIPOS_DANO[tipo[2]];
      saida.tipos[chave] = (saida.tipos[chave] ?? 0) + Number(tipo[1]);
      casou = true;
    }

    if (!casou) saida.sobrou.push(t);
  }
  return saida;
}

/** Efeitos ativos gerados a partir do texto ("o vigor do usuário aumenta em 4"). */
function efeitosDoTexto(nome, texto, idBase) {
  const efeitos = [];
  const re = /o\s+(\w+)\s+do\s+usu[aá]rio\s+aumenta\s+em\s+(\d+)/gi;
  for (const m of String(texto ?? "").matchAll(re)) {
    const attr = ATRIBUTOS[semAcento(m[1])];
    if (!attr) continue;
    const idEfeito = idEstavel(idBase, "efeito", attr);
    efeitos.push({
      _id: idEfeito,
      // Documento embutido também tem chave própria no pack, no formato
      // "!<coleção>.<subcoleção>!<id do dono>.<id dele>".
      _key: `!items.effects!${idBase}.${idEfeito}`,
      name: nome,
      img: "icons/svg/upgrade.svg",
      // v14: mudanças em system.changes, com o tipo em texto.
      system: {
        changes: [{ key: `system.atributos.${attr}.bonus`, type: "add", value: m[2], priority: 20 }]
      },
      disabled: false,
      transfer: true
    });
  }
  return efeitos;
}

/** O nome da pasta de cada tipo de armadura, na ordem em que aparecem. */
const PASTA_DO_TIPO = {
  ultraleve: "Ultraleve", leve: "Leve", semileve: "Semileve", media: "Médio",
  semipesada: "Semipesado", pesada: "Pesado", ultrapesada: "Ultrapesado"
};

/** A coluna Armadura do markdown, para a chave do tipo (PYRO.armadura.tipos). */
const TIPO_DE_ARMADURA = {
  bruta: "bruta", ultraleve: "ultraleve", leve: "leve", semileve: "semileve", media: "media",
  semipesada: "semipesada", pesada: "pesada", ultrapesada: "ultrapesada"
};

function converterEquipamento(cab, linha, categoria, raridade) {
  const nome = linha[coluna(cab, "Equipamento", "Peça", "Item")];
  const parteTexto = linha[coluna(cab, "Parte do Corpo")];
  const efeitoTexto = linha[coluna(cab, "Efeito", "Efeito individual")] ?? "";
  const notas = linha[coluna(cab, "Notas")] ?? "";
  const def = lerEfeitoDefensivo(efeitoTexto);
  const id = idEstavel(categoria.chave, nome);

  const system = {
    descricao: paragrafos(efeitoTexto, notas),
    categoria: categoria.chave === "equipamento" ? "equipamento" : categoria.chave,
    parte: PARTES[semAcento(parteTexto)] ?? "peitoral",
    equipado: false,
    defesas: { categorias: def.categorias, tipos: def.tipos },
    bloqueio: def.bloqueio,
    esquiva: def.esquiva,
    defesaLocal: { fisico: 0, energetico: 0 },
    armadura: { tipo: "", peso: null },
    peso: numero(linha[coluna(cab, "Peso")]),
    custo: numero(linha[coluna(cab, "Custo")]),
    quantidade: 1,
    cargaBonus: 0,
    reducaoMana: 0
  };

  /*
   * Armadura: com a coluna preenchida, as defesas saem das colunas próprias
   * (geral e local) e não do texto do efeito, que agora fala das duas.
   */
  const tipoDeArmadura = TIPO_DE_ARMADURA[semAcento(linha[coluna(cab, "Armadura")] ?? "")] ?? "";
  if (tipoDeArmadura) {
    const col = nomeDaColuna => numero(linha[coluna(cab, nomeDaColuna)]);
    system.armadura.tipo = tipoDeArmadura;
    system.defesas = {
      categorias: { fisico: col("Física geral"), energetico: col("Energética geral"), mental: col("Mental") },
      tipos: {}
    };
    system.defesaLocal = { fisico: col("Física local"), energetico: col("Energética local") };
  }

  // Mochila: "aumenta a capacidade de carga do usuário em 18".
  const carga = efeitoTexto.match(/capacidade de carga.*?em\s+(\d+)/i);
  if (carga) system.cargaBonus = Number(carga[1]);

  /*
   * Item arcano: só o desconto incondicional vira campo. A peça de conjunto
   * diz "caso as N peças estejam equipadas", e o sistema ainda não sabe olhar
   * conjunto — dar o desconto a ela sozinha seria mentir na ficha.
   */
  const mana = efeitoTexto.match(/custam\s+(\d+)\s+de\s+mana\s+a\s+menos/i);
  if (mana && !/conjunto|caso as/i.test(efeitoTexto)) system.reducaoMana = Number(mana[1]);

  const sobrou = def.sobrou.filter(t => !/capacidade de carga|de mana a menos/i.test(t));
  // Na peça de armadura o texto é só a descrição das colunas: nada a anotar.
  if (!tipoDeArmadura) anotar(nome, sobrou.join(" · "));

  const icone = categoria.chave === "equipamento"
    ? ICONES.equipamento : ICONES[categoria.chave];
  return {
    doc: { _id: id, name: nome, type: "equipamento", img: icone, system },
    efeitos: efeitosDoTexto(nome, efeitoTexto, id),
    raridade
  };
}

/**
 * As categorias de arma do SRD 7.6, na ordem em que aparecem: a pasta do
 * compêndio e a classe da arma (PYRO.classesArma), que é o que as técnicas
 * exigem na especificidade Tipo.
 */
const CATEGORIAS_DE_ARMA = {
  "facas e adagas": { pasta: "Facas e Adagas", classe: "adagas" },
  "espadas": { pasta: "Espadas", classe: "espadas" },
  "machados": { pasta: "Machados", classe: "machados" },
  "macas e martelos": { pasta: "Maças e Martelos", classe: "macas" },
  "porretes e bastoes": { pasta: "Porretes e Bastões", classe: "porretes" },
  "lancas": { pasta: "Lanças", classe: "lancas" },
  "armas de haste": { pasta: "Armas de Haste", classe: "haste" },
  "chicotes e correntes": { pasta: "Chicotes e Correntes", classe: "chicotes" },
  "armas de punho": { pasta: "Armas de Punho", classe: "punho" },
  "arcos": { pasta: "Arcos", classe: "arcos" },
  "bestas": { pasta: "Bestas", classe: "bestas" },
  "fundas": { pasta: "Fundas", classe: "fundas" },
  "armas de arremesso": { pasta: "Armas de Arremesso", classe: "arremesso" },
  "exoticas": { pasta: "Exóticas", classe: "exoticas" },
  "improvisadas": { pasta: "Improvisadas", classe: "improvisadas" },
  // Fora do SRD 7.6 por enquanto: ficam numa pasta própria, sem classe.
  "rifles": { pasta: "Rifles", classe: "" }
};

function converterArma(cab, linha, raridadeDoBloco) {
  const nome = linha[coluna(cab, "Arma")];
  const notas = linha[coluna(cab, "Notas")] ?? "";
  const categoria = CATEGORIAS_DE_ARMA[semAcento(linha[coluna(cab, "Categoria")] ?? "")] ?? null;
  const propriedade = semAcento(linha[coluna(cab, "Propriedade")] ?? "");
  // A raridade vem da coluna; a do subtítulo vale para a tabela antiga.
  const raridade = RARIDADE_POR_TEXTO[semAcento(linha[coluna(cab, "Raridade")] ?? "")] ?? raridadeDoBloco ?? "bruto";
  // "2d8 + DES" vira "2d8 + [DES]", que é a sintaxe que o sistema expande.
  const dano = String(linha[coluna(cab, "Dano")] ?? "")
    .replace(/\b(FOR|VIG|DES|AGI|INT|SAB|PRE)\b/g, "[$1]");
  const alcance = String(linha[coluna(cab, "Alcance")] ?? "0m").match(/\d+/g)?.map(Number) ?? [0];
  const tipos = semAcento(linha[coluna(cab, "Tipo")]).split("+").map(t => t.trim());
  const tipoBase = TIPOS_DANO[tipos[0]] ?? "impacto";
  // Componentes com tipo explícito são danos separados, não texto na fórmula.
  // Ex.: 1d4 + 1d10 de Energia → cortante 1d4 e energia 1d10.
  const danos = [];
  for (const termo of dano.split(/\s*\+\s*/)) {
    const marcado = termo.match(/^(.*?)\s+de\s+(\p{L}+)$/u);
    const tipo = marcado ? TIPOS_DANO[semAcento(marcado[2])] : tipoBase;
    if (marcado && !tipo) throw new Error(`Tipo de dano desconhecido em ${nome}: ${marcado[2]}`);
    const formula = marcado ? marcado[1].trim() : termo.trim();
    const componente = danos.find(d => d.tipo === tipo);
    if (componente) componente.formula += ` + ${formula}`;
    else danos.push({ formula, tipo });
  }

  const system = {
    descricao: paragrafos(notas),
    danos,
    // Só as armas que gastam projétil do inventário; a que fabrica a própria
    // munição fica de fora de propósito.
    usaMunicao: /consome\s+\d+\s+(flecha|virote)/i.test(notas),
    classe: categoria?.classe ?? "",
    // A arma que é lançada: as de arremesso e as que dizem isso na nota.
    arremesso: categoria?.classe === "arremesso" || /arremessad/i.test(notas),
    ignoraGuarda: propriedade === "ignora guarda",
    recarga: numero(linha[coluna(cab, "Recarga")]),
    acoes: numero(linha[coluna(cab, "Ações")]),
    maos: numero(linha[coluna(cab, "Mãos")]) || 1,
    alcanceMenor: alcance[0] ?? 0,
    // Sem segundo número o alcance máximo é 0: é arma de corpo a corpo, e o
    // primeiro número é o alcance dela.
    alcanceMaximo: alcance[1] ?? 0,
    peso: numero(linha[coluna(cab, "Peso")]),
    custo: numero(linha[coluna(cab, "Custo")]),
    quantidade: 1
  };

  // Munição própria e conversões para magia continuam só no texto. As notas
  // de categoria (flecha, virote, recarga, arremesso) já viraram campo.
  if (notas && !categoria) anotar(nome, notas);
  if (system.ignoraGuarda) system.descricao = paragrafos(notas, "Ignora Guarda.");

  const id = idEstavel("arma", nome);
  return {
    doc: {
      _id: id, name: nome, type: "arma",
      img: system.alcanceMaximo >= 3 ? ICONES.armaDistancia : ICONES.arma,
      system
    },
    efeitos: [],
    raridade,
    // A arma mora na pasta da categoria dela, e dentro dela na da raridade.
    pastaDaArma: categoria?.pasta ?? null
  };
}

function converterMunicao(cab, linha) {
  const nome = linha[coluna(cab, "Item")];
  const efeito = linha[coluna(cab, "Efeito")] ?? "";
  const extra = efeito.match(/\+?\s*\*{0,2}(\d+d\d+)\s+de\s+(\w+)/i);

  const system = {
    descricao: paragrafos(efeito),
    acoes: 0,
    formula: extra ? extra[1] : "",
    municao: true,
    tipoDano: extra ? (TIPOS_DANO[semAcento(extra[2])] ?? "perfurante") : "perfurante",
    equipado: false,
    parte: "cintura",
    peso: numero(linha[coluna(cab, "Peso")]),
    custo: numero(linha[coluna(cab, "Custo")]),
    quantidade: numero(linha[coluna(cab, "Quantidade")]) || 1
  };

  return {
    doc: { _id: idEstavel("municao", nome), name: nome, type: "consumivel", img: ICONES.municao, system },
    efeitos: [],
    raridade: RARIDADE_POR_TEXTO[semAcento(linha[coluna(cab, "Raridade")])] ?? "bruto"
  };
}

/** A coluna Recupera do markdown, para a chave que o item guarda. */
const RECUPERA_POR_TEXTO = { guarda: "guarda", pv: "vida", vida: "vida", estamina: "estamina", energia: "energia" };

function converterConsumivel(cab, linha) {
  const nome = linha[coluna(cab, "Item")];
  const efeito = linha[coluna(cab, "Efeito")] ?? "";
  const acoesTexto = String(linha[coluna(cab, "Ações para uso", "Ações para ativação")] ?? "");
  // "1 hora" não é custo de ação: vira 0 e o texto explica na descrição.
  const acoes = /hora|minuto/i.test(acoesTexto) ? 0 : numero(acoesTexto);

  // Só a recuperação clara vira fórmula; dano de duas naturezas e efeitos
  // narrativos ficam no texto, senão a ficha rolaria a coisa errada.
  const cura = efeito.match(/recupera\s+\*{0,2}([\dd\s+]+?)(?:\s*\+\s*(VIG|FOR|DES|AGI|INT|SAB|PRE))?\s*(?:de\s+)?(?:PV|Estamina)/i);
  // As colunas Fórmula e Recupera, quando preenchidas, valem mais que o texto.
  const formulaEscrita = String(linha[coluna(cab, "Fórmula")] ?? "").trim();
  const recupera = RECUPERA_POR_TEXTO[semAcento(linha[coluna(cab, "Recupera")] ?? "")] ?? "guarda";
  let formula = "";
  if (formulaEscrita) formula = formulaEscrita;
  else if (cura) {
    formula = cura[1].trim().replace(/\s*\+\s*$/, "");
    if (cura[2]) formula += ` + [${cura[2]}]`;
  } else anotar(nome, efeito);
  if (/hora|minuto/i.test(acoesTexto)) anotar(nome, `Tempo de uso: ${acoesTexto}`);

  const system = {
    descricao: paragrafos(efeito),
    acoes,
    formula,
    recupera,
    municao: false,
    tipoDano: "perfurante",
    equipado: false,
    parte: "cintura",
    peso: numero(linha[coluna(cab, "Peso")]),
    custo: numero(linha[coluna(cab, "Custo")]),
    quantidade: 1
  };

  return {
    doc: { _id: idEstavel("consumivel", nome), name: nome, type: "consumivel", img: ICONES.consumivel, system },
    efeitos: [],
    raridade: RARIDADE_POR_TEXTO[semAcento(linha[coluna(cab, "Raridade")])] ?? "bruto"
  };
}

/** O nível de uma pílula, do nome do estágio para a chave dele no sistema. */
const NIVEL_DA_PILULA = {
  "condensacao de qi": "condensacao",
  "estabelecimento da fundacao": "fundacao",
  "formacao do nucleo": "nucleo",
  "alma nascente": "alma",
  "separacao espiritual": "separacao",
  "busca do dao": "dao"
};

/** Pílula de cultivo: um consumível que só dá Qi (ver cultivo-regras.mjs). */
function converterPilula(cab, linha, categoria = "pilula") {
  const nome = linha[coluna(cab, "Item")];
  const efeito = linha[coluna(cab, "Efeito")] ?? "";
  const nivelTexto = semAcento(linha[coluna(cab, "Nível")] ?? "");
  if (nivelTexto && !NIVEL_DA_PILULA[nivelTexto]) anotar(nome, `Nível desconhecido: ${nivelTexto}`);
  const system = {
    descricao: paragrafos(efeito),
    acoes: 0,
    formula: "",
    municao: false,
    tipoDano: "perfurante",
    equipado: false,
    parte: "cintura",
    pilula: {
      ativa: true,
      potencia: numero(linha[coluna(cab, "Potência")]),
      categoria: "",
      nivel: NIVEL_DA_PILULA[nivelTexto] ?? ""
    },
    peso: numero(linha[coluna(cab, "Peso")]),
    custo: numero(linha[coluna(cab, "Custo")]),
    quantidade: 1
  };
  return {
    doc: { _id: idEstavel("pilula", nome), name: nome, type: "consumivel", img: ICONES.consumivel, system },
    efeitos: [],
    raridade: null,
    categoria
  };
}

/* -------------------------------------------------------------------------- */
/*  Montagem                                                                  */
/* -------------------------------------------------------------------------- */

function converter(bloco) {
  const { cabecalho: cab, dados, categoria, raridade } = bloco;
  return dados.map(linha => {
    switch (categoria.chave) {
      case "arma": return converterArma(cab, linha, raridade);
      case "municao": return converterMunicao(cab, linha);
      case "consumivel": return converterConsumivel(cab, linha);
      case "pilula": return converterPilula(cab, linha);
      case "nucleo": return converterPilula(cab, linha, "nucleo");
      default: {
        const item = converterEquipamento(cab, linha, categoria, raridade);
        // Mochila e consumível trazem a raridade em coluna, não em subtítulo.
        const daColuna = coluna(cab, "Raridade");
        if (daColuna >= 0) {
          item.raridade = RARIDADE_POR_TEXTO[semAcento(linha[daColuna])] ?? "bruto";
        }
        return item;
      }
    }
  });
}

function main() {
  const blocos = lerBlocos(fs.readFileSync(ENTRADA, "utf8"));
  const itens = blocos.flatMap(converter).filter(i => i.doc.name);

  for (const [chave, p] of Object.entries(PRESETS)) {
    if (!p.suporte) continue;
    if (itens.some(i => i.doc.name.toLocaleLowerCase() === p.nome.toLocaleLowerCase())) continue;
    itens.push({ doc: { _id: idEstavel('inventario', chave), name: p.nome, type: 'equipamento', img: 'icons/containers/bags/pack-leather-brown.webp', system: { categoria: 'mochila', quantidade: 1, peso: 0, inventario: { ...presetItem({ name: p.nome, type: 'equipamento', system: {} }), recipiente: !p.suporte, suporte: !!p.suporte, forneceMunicao: !!p.forneceMunicao, internasLinhas: p.linhas, internasColunas: p.colunas, pontos: p.pontos } } }, efeitos: [], raridade: 'bruto' });
  }
  if (path.resolve(SAIDA) !== path.join(RAIZ, 'packs', '_source', 'itens')) throw new Error('Destino de geração inválido');
  /*
   * Os arquivos "preservado-*" são itens e pastas feitos à mão, que não saem
   * do itens.md (os itens arcanos, o ataque desarmado). A pasta é refeita do
   * zero, então eles são lidos antes e devolvidos depois.
   */
  const preservados = !fs.existsSync(SAIDA) ? [] : fs.readdirSync(SAIDA)
    .filter(nome => nome.startsWith("preservado-") && nome.endsWith(".json"))
    .map(nome => [nome, fs.readFileSync(path.join(SAIDA, nome))]);
  fs.rmSync(SAIDA, { recursive: true, force: true });
  fs.mkdirSync(SAIDA, { recursive: true });
  for (const [nome, conteudo] of preservados) fs.writeFileSync(path.join(SAIDA, nome), conteudo);

  const ajustesPath = path.join(RAIZ, 'tools', 'inventario-itens.json');
  const ajustes = fs.existsSync(ajustesPath) ? JSON.parse(fs.readFileSync(ajustesPath, 'utf8')) : {};
  const arquivos = [];
  const escrever = (nomeArquivo, doc) => {
    arquivos.push(nomeArquivo);
    fs.writeFileSync(path.join(SAIDA, nomeArquivo),
      JSON.stringify(doc, null, 2) + "\n", "utf8");
  };

  /* --- Pastas: categoria e, dentro dela, as raridades que têm item -------- */
  const usadas = new Map();
  for (const item of itens) {
    const cat = CATEGORIAS.find(c => c.chave === chaveDaCategoria(item));
    if (!usadas.has(cat.chave)) usadas.set(cat.chave, new Set());
    // A arma com categoria não usa a pasta de raridade solta em Armas.
    if (!item.pastaDaArma) usadas.get(cat.chave).add(item.raridade ?? "bruto");
  }

  const idPasta = {};
  CATEGORIAS.forEach((cat, i) => {
    const id = idEstavel("pasta", cat.chave);
    idPasta[cat.chave] = id;
    escrever(`_pasta-${cat.chave}.json`, {
      _id: id, _key: `!folders!${id}`, name: cat.pasta, type: "Item",
      folder: cat.dentroDe ? idPasta[cat.dentroDe] : null, sorting: cat.dentroDe ? "a" : "m",
      sort: (i + 1) * 100000, color: null
    });
    // Pasta que mora dentro de outra não se divide por raridade.
    if (cat.dentroDe) return;
    // Raridade sem item nenhum não vira pasta: ela aparece sozinha quando o
    // primeiro item daquele degrau for escrito no markdown.
    RARIDADES.filter(r => usadas.get(cat.chave)?.has(r.chave)).forEach((r, j) => {
      const sub = idEstavel("pasta", cat.chave, r.chave);
      idPasta[`${cat.chave}/${r.chave}`] = sub;
      escrever(`_pasta-${cat.chave}-${r.chave}.json`, {
        _id: sub, _key: `!folders!${sub}`, name: r.pasta, type: "Item",
        folder: id, sorting: "m", sort: (j + 1) * 100000, color: null
      });
    });
  });

  /*
   * Armas: a categoria primeiro (Espadas, Machados...), na ordem do SRD, e
   * dentro dela as raridades que têm arma.
   */
  const ordemDasArmas = Object.values(CATEGORIAS_DE_ARMA).map(c => c.pasta);
  const slugDe = texto => semAcento(texto).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  for (const item of itens) {
    if (!item.pastaDaArma) continue;
    const slug = slugDe(item.pastaDaArma);
    const raridade = item.raridade ?? "bruto";
    if (!idPasta[`arma:${slug}`]) {
      const id = idEstavel("pasta", "arma", slug);
      idPasta[`arma:${slug}`] = id;
      escrever(`_pasta-arma-${slug}.json`, {
        _id: id, _key: `!folders!${id}`, name: item.pastaDaArma, type: "Item",
        folder: idPasta.arma, sorting: "m",
        sort: (ordemDasArmas.indexOf(item.pastaDaArma) + 1) * 100000, color: null
      });
    }
    if (!idPasta[`arma:${slug}/${raridade}`]) {
      const sub = idEstavel("pasta", "arma", slug, raridade);
      idPasta[`arma:${slug}/${raridade}`] = sub;
      const r = RARIDADES.find(x => x.chave === raridade);
      escrever(`_pasta-arma-${slug}-${raridade}.json`, {
        _id: sub, _key: `!folders!${sub}`, name: r.pasta, type: "Item",
        folder: idPasta[`arma:${slug}`], sorting: "a",
        sort: (RARIDADES.indexOf(r) + 1) * 100000, color: null
      });
    }
  }

  /*
   * Dentro da raridade, as armaduras e os escudos se separam pelo tipo
   * (Leve, Médio, Pesado...). As peças Brutas não têm tipo próprio e ficam
   * soltas na pasta da raridade.
   */
  const tipoDaPasta = item => {
    const tipo = item.doc.system.armadura?.tipo;
    return item.doc.type === "equipamento" && tipo && tipo !== "bruta" ? tipo : null;
  };
  const ordemDosTipos = Object.keys(PASTA_DO_TIPO);
  for (const item of itens) {
    const tipo = tipoDaPasta(item);
    if (!tipo) continue;
    const cat = chaveDaCategoria(item);
    const raridade = item.raridade ?? "bruto";
    const chave = `${cat}/${raridade}/${tipo}`;
    if (idPasta[chave]) continue;
    const id = idEstavel("pasta", cat, raridade, tipo);
    idPasta[chave] = id;
    escrever(`_pasta-${cat}-${raridade}-${tipo}.json`, {
      _id: id, _key: `!folders!${id}`, name: PASTA_DO_TIPO[tipo], type: "Item",
      folder: idPasta[`${cat}/${raridade}`], sorting: "a",
      sort: (ordemDosTipos.indexOf(tipo) + 1) * 100000, color: null
    });
  }

  /* --- Itens -------------------------------------------------------------- */
  for (const item of itens) {
    const cat = chaveDaCategoria(item);
    const doc = {
      ...item.doc,
      _key: `!items!${item.doc._id}`,
      folder: (item.pastaDaArma
        ? idPasta[`arma:${slugDe(item.pastaDaArma)}/${item.raridade ?? "bruto"}`] : null)
        ?? idPasta[`${cat}/${item.raridade ?? "bruto"}/${tipoDaPasta(item)}`]
        ?? idPasta[`${cat}/${item.raridade ?? "bruto"}`] ?? idPasta[cat],
      effects: item.efeitos,
      flags: {},
      ownership: { default: 0 }
    };
    doc.system.inventario = { ...presetItem(doc), identidade: doc._id, ...doc.system.inventario, ...((ajustes[doc._id] ?? ajustes[doc.name])?.inventario ?? ajustes[doc._id] ?? ajustes[doc.name] ?? {}) };
    const ajuste = ajustes[doc._id] ?? ajustes[doc.name];
    if (ajuste?.inventario) {
      if (ajuste.img) doc.img = ajuste.img;
      doc.system.peso = ajuste.peso;
      if (doc.type === 'equipamento') doc.system.maos = ajuste.maos ?? 1;
      if (doc.system.categoria === 'mochila') doc.system.cargaBonus = 0;
    }
    if (escudo(doc)) Object.assign(doc.system.inventario, { escudo: true, pontos: [] });
    const slug = semAcento(item.doc.name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    escrever(`${cat}-${slug}.json`, doc);
  }

  /* --- Relatório ---------------------------------------------------------- */
  const porCategoria = {};
  for (const item of itens) {
    const c = chaveDaCategoria(item);
    porCategoria[c] = (porCategoria[c] ?? 0) + 1;
  }
  console.log(`${itens.length} itens em ${arquivos.length} arquivos:`);
  for (const cat of CATEGORIAS) {
    console.log(`  ${String(porCategoria[cat.chave] ?? 0).padStart(3)}  ${cat.pasta}`);
  }
  const ids = new Set(itens.map(i => i.doc._id));
  if (ids.size !== itens.length) throw new Error("Dois itens receberam o mesmo id.");

  if (naoMapeado.length) {
    console.log(`\n${naoMapeado.length} efeito(s) ficaram só como texto na descrição:`);
    for (const { nome, texto } of naoMapeado) console.log(`  ${nome}: ${texto}`);
  }
}

/** Categoria de um item já convertido, deduzida do tipo e da classificação. */
function chaveDaCategoria(item) {
  // A seção do markdown manda quando o conversor a anotou (pílulas e núcleos).
  if (item.categoria) return item.categoria;
  const { type, system } = item.doc;
  if (type === "arma") return "arma";
  if (type === "consumivel") return system.pilula?.ativa ? "pilula" : system.municao ? "municao" : "consumivel";
  return system.categoria ?? "equipamento";
}

main();
