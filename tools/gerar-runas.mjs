/**
 * Gera os documentos de origem do compêndio de runas em packs/_source/runas/.
 *
 * Os elementos do SRD (nove mais o gelo) e os gestos de forma. As formas do
 * SRD 8.7 já existem no sistema sem item nenhum (PYRO.formasMagia): o gesto
 * do compêndio com a chave de uma delas só serve para a mesa arrastar e
 * personalizar os números. As formas fora do SRD (Apertar, Manifestar,
 * Barreira) são formas novas, com o círculo escrito aqui. Os modificadores
 * não são runas: vivem na configuração do sistema (SRD 8.8).
 *
 *   node tools/gerar-runas.mjs && node tools/compilar-packs.mjs
 */
import fs, { readFileSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const RAIZ = path.resolve(import.meta.dirname, "..");
const SAIDA = path.join(RAIZ, "packs", "_source", "runas");

/** Ícones do conjunto svg do núcleo, que existe em qualquer instalação. */
/*
 * Ícones do conjunto do sistema (ver tools/gerar-icones.mjs). O caminho é
 * absoluto porque o Foundry resolve imagem a partir da raiz de dados, e o id
 * sai do system.json: numa cópia de desenvolvimento ("pyro-dev") os packs
 * precisam apontar para ela, e é por isso que eles são regerados junto.
 */
const SISTEMA = JSON.parse(
  readFileSync(new URL("../system.json", import.meta.url), "utf8")
).id;
const icone = nome => `systems/${SISTEMA}/icons/${nome}.svg`;

const ICONES = Object.fromEntries([
  "fogo", "agua", "gelo", "vento", "terra", "raio", "vida", "mente", "morte", "espaco",
  "projetil", "explosao", "cone", "linha", "muro", "aura", "toque"
].map(chave => [chave, icone(chave)]));
// Gestos sem desenho próprio emprestam o de um gesto parecido.
ICONES.esfera = icone("explosao");
ICONES.anel = icone("aura");
ICONES.imbuir = icone("toque");
ICONES.apertar = icone("toque");
ICONES.manifestar = icone("explosao");

const escala = (nome, base, porIntencao, faces = 0) => ({ nome, base, porIntencao, faces });

/**
 * Elementos: o dado de dano e o que mais escala junto. Os números são os
 * mesmos da tabela de PYRO.elementosPadrao, que o mestre pode reajustar nas
 * configurações do mundo — aqui eles são o retrato de origem da runa.
 */
const ELEMENTOS = [
  { chave: "fogo", nome: "Fogo", dano: [3, 1, 6], tipoDano: "calor",
    desc: "Para cada 6 rolado, aumente em 1 o Queimando do alvo. Se a duração de Queimando for menor que 2, ela se torna 2." },
  { tipoDano: "impacto", chave: "agua", nome: "Água", dano: [4, 1, 4], extras: [escala("Molhado", 1, 1)],
    desc: "Adiciona dados ao próximo dano de Frio que o alvo receber, iguais ao Molhado acumulado." },
  { tipoDano: "frio", chave: "gelo", nome: "Gelo", dano: [4, 0.5, 8], extras: [escala("Friagem", 1, 1)],
    desc: "O alvo sofre Friagem X por 1 minuto: cada reação custa 2X de estamina a mais." },
  { tipoDano: "impacto", chave: "vento", nome: "Vento", dano: [4, 1, 4], extras: [escala("Empurrado (metros)", 1, 1)],
    desc: "Empurra o alvo. Contra uma parede, causa 1d4 adicional para cada metro que restar." },
  { tipoDano: "impacto", chave: "terra", nome: "Terra", dano: [3, 0.5, 12], extras: [escala("Defesa Física", 1, 1)],
    desc: "Quem conjura recebe Defesa de Terra até o fim do próximo turno, somando Defesa Física." },
  { tipoDano: "energia", chave: "raio", nome: "Raio", dano: [2, 0.25, 10], extras: [escala("Corrente", 0.5, 0.5)],
    desc: "A partir da Intenção 2 a corrente pula para alvos próximos, Intenção metros de um para outro." },
  { tipoDano: "cura", chave: "vida", nome: "Vida", dano: [2, 1, 8], desc: "Cura em vez de causar dano." },
  { tipoDano: "mental", chave: "mente", nome: "Mente", dano: [1, 1, 6], extras: [escala("Condições Mentais", 0, 1)],
    desc: "Pontos para escolher condições mentais e a duração de cada uma. Uma condição custa 1 ponto por turno de duração." },
  { tipoDano: "indefinido", chave: "morte", nome: "Morte", dano: [2, 1, 12], subjulgar: true,
    desc: "Não causa dano direto: o resultado é comparado com a vida máxima do alvo (ver Subjulgar)." },
  { chave: "espaco", nome: "Espaço", dano: null, tipoDano: "",
    desc: "Portais, teleporte e dimensões de bolso. Sem dano padrão: o efeito é combinado com o mestre." },
  /*
   * Palavras com efeito próprio sobre um elemento da tabela: o elemento dá o
   * tipo e a cor, e a palavra é o nome da runa na ficha.
   */
  { chave: "deslocarSe", elemento: "espaco", nome: "Deslocar-se", dano: null, tipoDano: "",
    extras: [escala("Teleportes", 1, 1)],
    desc: "Teleporta quem conjura. 1 teleporte, +1 por Intenção. Se divide em tantos trechos quantos forem os teleportes. Não causa dano." },
  { chave: "iluminar", elemento: "fogo", nome: "Iluminar", dano: null, tipoDano: "nenhum",
    extras: [escala("Raio (metros)", 3, 2)],
    desc: "Chamas que iluminam em vez de ferir: não causa dano. Ilumina normalmente num raio de 3 metros, +2 por Intenção, e em penumbra até o dobro dessa distância." }
];

/**
 * Formas: a Intenção define alcance, área e número de alvos (SRD 8.7). As
 * com forma: são as do sistema, e os números são os mesmos de
 * PYRO.formasMagia. As sem forma são formas novas, com o círculo delas.
 */
const FORMAS = [
  { chave: "projetil", forma: "projetil", nome: "Projétil", scalings: [escala("Alcance (metros)", 6, 4)],
    desc: "Círculo 1. 1 alvo a 6 metros, +4 metros por Intenção." },
  { chave: "toque", forma: "toque", nome: "Toque", scalings: [escala("Intenção extra", 0, 1)],
    desc: "Círculo 1. 1 alvo. Cada Intenção acima da primeira dá +1 de Intenção a uma runa da magia, escolhida na conjuração." },
  { chave: "linha", forma: "linha", nome: "Linha", scalings: [escala("Comprimento (metros)", 6, 4)],
    desc: "Círculo 2. Linha reta de 6 metros, +4 metros por Intenção." },
  { chave: "anel", forma: "anel", nome: "Anel",
    scalings: [{ ...escala("Raio interno (metros)", 0.5, 1), fracionado: true }, escala("Grossura (metros)", 1, 0)],
    desc: "Círculo 2. Anel de 0,5 metro com 1 metro de grossura, +1 metro de tamanho por Intenção." },
  { chave: "cone", forma: "cone", nome: "Cone", scalings: [escala("Comprimento (metros)", 2, 1)],
    desc: "Círculo 3. Cone de 2 metros e 60°, +1 metro por Intenção." },
  { chave: "aura", forma: "aura", nome: "Aura", scalings: [escala("Raio (metros)", 1, 1)],
    desc: "Círculo 3. Raio de 1 metro centrado em quem conjura, +1 metro por Intenção." },
  { chave: "esfera", forma: "esfera", nome: "Esfera/Cubo", scalings: [escala("Raio (metros)", 1, 1), escala("Alcance (metros)", 6, 2)],
    desc: "Círculo 4. Raio de 1 metro a até 6 metros, +1 metro de raio e +2 de alcance por Intenção." },
  { chave: "imbuir", forma: "imbuir", nome: "Imbuir", scalings: [escala("Duração (segundos)", 30, 30)],
    desc: "Círculo 2. Imbui o alvo com o efeito da magia por 30 segundos, +30 segundos por Intenção." },
  { chave: "muro", forma: "muro", nome: "Muro", scalings: [escala("Comprimento (metros)", 3, 2), escala("Alcance (metros)", 6, 0)],
    desc: "Círculo 2. Linha reta de 3 metros a até 6 metros, +2 metros por Intenção." },
  { chave: "apertar", circulo: 2, nome: "Apertar", scalings: [escala("Tamanho (metros)", 1, 1), escala("Alcance (metros)", 6, 0)],
    desc: "Condensa o efeito em uma área designada." },
  { chave: "manifestar", circulo: 2, nome: "Manifestar", scalings: [escala("Duração (minutos)", 1, 1)],
    desc: "Manifesta o efeito junto de quem conjura, como uma esfera de chamas na mão. Dura 1 minuto, +1 por Intenção." },
  { chave: "barreira", circulo: 2, nome: "Barreira", scalings: [escala("Duração (golpes)", 1, 1)],
    desc: "Envolve quem conjura numa barreira que aguenta 1 golpe, +1 golpe por Intenção." }
];

/** Id estável: regerar não troca o id, então a runa já usada não vira outra. */
function idEstavel(...partes) {
  const hash = crypto.createHash("sha1").update(partes.join("|")).digest("hex");
  return BigInt(`0x${hash}`).toString(36).padStart(16, "0").slice(0, 16);
}

function documento({
  tipoRuna, chave, elemento = chave, palavra = "", nome, scalings, desc,
  subjulgar = false, tipoDano = "", forma = "", circulo = 1, folder, sort
}) {
  const id = idEstavel("runa", tipoRuna, chave);
  return {
    _id: id,
    _key: `!items!${id}`,
    name: nome,
    type: "runa",
    img: ICONES[chave] ?? ICONES[elemento] ?? icone("aura"),
    folder,
    sort,
    system: {
      descricao: `<p>${desc}</p>`,
      tipoRuna,
      // Só o elemento tem subtipo: é a linha da tabela de dano. O gesto diz a
      // forma do sistema que ele personaliza, ou o círculo da forma nova.
      subtipo: tipoRuna === "elemento" ? elemento : "",
      forma,
      circulo,
      /*
       * A palavra é da mesa: "Chamas" para Fogo, "Sopro" para Vento. No
       * elemento ela fica vazia, porque o nome vem da tabela de elementos; no
       * gesto o nome é a própria palavra, e deixá-la vazia faria a ficha
       * mostrar um traço onde deveria estar "Toque".
       */
      palavra: tipoRuna === "elemento" ? palavra : nome,
      subjulgar,
      maos: tipoRuna === "elemento" ? 0 : 1,
      // Tipo concreto, e não herdado: é o que faz duas runas de calor somarem
      // o dano num bloco só no card.
      tipoDano,
      scalings
    },
    effects: [],
    flags: {},
    ownership: { default: 0 }
  };
}

const PASTAS = [
  { chave: "elemento", nome: "Elementos" },
  { chave: "forma", nome: "Formas" }
];

function main() {
  fs.rmSync(SAIDA, { recursive: true, force: true });
  fs.mkdirSync(SAIDA, { recursive: true });

  const arquivos = [];
  const escrever = (nomeArquivo, doc) => {
    arquivos.push(nomeArquivo);
    fs.writeFileSync(path.join(SAIDA, nomeArquivo), JSON.stringify(doc, null, 2) + "\n", "utf8");
  };

  const idPasta = {};
  PASTAS.forEach((pasta, i) => {
    const id = idEstavel("pasta", "runa", pasta.chave);
    idPasta[pasta.chave] = id;
    escrever(`_pasta-${pasta.chave}.json`, {
      _id: id, _key: `!folders!${id}`, name: pasta.nome, type: "Item",
      folder: null, sorting: "m", sort: (i + 1) * 100000, color: null
    });
  });

  /*
   * Cada elemento tem a sua pasta dentro de Elementos, com a runa da tabela e
   * as palavras de efeito próprio dele (Iluminar fica em Fogo). As pastas
   * seguem a ordem da tabela de elementos.
   */
  const pastaDoElemento = {};
  for (const el of ELEMENTOS) {
    const elemento = el.elemento ?? el.chave;
    if (pastaDoElemento[elemento]) continue;
    const base = ELEMENTOS.find(e => e.chave === elemento) ?? el;
    const id = idEstavel("pasta", "runa", "elemento", elemento);
    pastaDoElemento[elemento] = id;
    escrever(`_pasta-elemento-${elemento}.json`, {
      _id: id, _key: `!folders!${id}`, name: base.nome, type: "Item",
      folder: idPasta.elemento, sorting: "m",
      sort: (Object.keys(pastaDoElemento).length) * 100000, color: null
    });
  }

  ELEMENTOS.forEach((el, i) => {
    const scalings = [
      ...(el.dano ? [escala("Dano", el.dano[0], el.dano[1], el.dano[2])] : []),
      ...(el.extras ?? [])
    ];
    // Palavra própria (ver o fim de ELEMENTOS): o nome é a palavra, e é ela
    // que a ficha mostra.
    const palavra = el.elemento ? el.nome : "";
    escrever(`elemento-${el.chave}.json`, documento({
      tipoRuna: "elemento", chave: el.chave, elemento: el.elemento ?? el.chave, palavra,
      nome: el.nome, scalings, desc: el.desc,
      subjulgar: !!el.subjulgar, tipoDano: el.tipoDano ?? "",
      folder: pastaDoElemento[el.elemento ?? el.chave], sort: (i + 1) * 100000
    }));
  });

  FORMAS.forEach((gesto, i) => {
    escrever(`forma-${gesto.chave}.json`, documento({
      tipoRuna: "forma", chave: gesto.chave, nome: gesto.nome, scalings: gesto.scalings,
      desc: gesto.desc, forma: gesto.forma ?? "", circulo: gesto.circulo ?? 1,
      folder: idPasta.forma, sort: (i + 1) * 100000
    }));
  });

  const total = ELEMENTOS.length + FORMAS.length;
  console.log(`${total} runas em ${arquivos.length} arquivos:`);
  console.log(`  ${String(ELEMENTOS.length).padStart(3)}  Elementos`);
  console.log(`  ${String(FORMAS.length).padStart(3)}  Formas`);
}

main();
