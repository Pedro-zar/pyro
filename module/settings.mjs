import { PYRO } from "./config.mjs";
import { ConfigElementosApp } from "./apps/config-magia.mjs";
import { ConfigFormasApp } from "./apps/config-formas.mjs";
import { ConfigCultivoApp } from "./apps/config-cultivo.mjs";
import { ConfigCaminhosApp } from "./apps/config-caminhos.mjs";
import { ConfigProgressaoApp } from "./apps/config-progressao.mjs";
import { ConfigRegrasApp } from "./apps/config-regras.mjs";
import { ConfigTracosApp } from "./apps/config-tracos.mjs";

import { ConfigClassesApp } from "./apps/config-classes.mjs";
import { SYSTEM_ID } from "./sistema.mjs";

/**
 * Configurações do mundo: as tabelas de regras que o mestre edita
 * (elementos, raças, recursos, progressões) e os menus que as abrem. Ficam em
 * settings pra cada mesa poder ajustar sem editar o código do sistema.
 */
export function registrarSettings() {
  game.settings.register(SYSTEM_ID, "elementos", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.elementosPadrao),
    requiresReload: true
  });

  // Os conjuntos de elementos e as combinações entre eles (ver config/magia.mjs).
  game.settings.register(SYSTEM_ID, "conjuntos", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.conjuntosPadrao),
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "combinacoes", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    requiresReload: true
  });

  // Cultivo do feiticeiro: energia e ND de cada nível, pilares e a
  // habilidade que libera os níveis perdidos (ver config/cultivo.mjs).
  game.settings.register(SYSTEM_ID, "cultivo", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    requiresReload: true
  });

  // Formas e modificadores da magia: só o que o mestre mudou ou criou.
  game.settings.register(SYSTEM_ID, "formasMagia", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "modificadoresMagia", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "racas", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.racasPadrao),
    requiresReload: true
  });

  // As duas fórmulas dos cinco recursos do sistema (ver PYRO.recursosBasePadrao).
  game.settings.register(SYSTEM_ID, "recursosBase", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.recursosBasePadrao),
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "recursosCustom", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.recursosCustomPadrao),
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "densidades", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.densidadesPadrao),
    requiresReload: true
  });

  /*
   * Regras de progressão: uma habilidade com o nome certo troca a curva de
   * custo do Caminho inteiro. Fica em setting próprio, e não junto das tabelas
   * de magia, porque não tem nada a ver com conjuração.
   */
  // Tabelas de nível por uso, uma por trilha (perícia; magia e técnica).
  game.settings.register(SYSTEM_ID, "avancoPorUso", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.avancoPorUsoPadrao),
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "curvaXp", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.curvaXpPadrao),
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "regrasOpcionais", {
    scope: "world",
    config: false,
    type: Object,
    default: Object.fromEntries(Object.keys(PYRO.regrasOpcionais).map(k => [k, false])),
    requiresReload: true
  });

  /*
   * Traços de técnica e o quanto cada ponto fraco devolve. Ficam em setting
   * porque são a tabela de regras que mais tende a ser calibrada na mesa.
   */
  game.settings.register(SYSTEM_ID, "tracosTecnica", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.tracosTecnicaPadrao),
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "onusTecnica", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.onusTecnicaPadrao),
    requiresReload: true
  });

  // Classes de arma da especificidade Tipo (SRD 9.3): { chave: nome }.
  game.settings.register(SYSTEM_ID, "classesArma", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.classesArmaPadrao),
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "progressoes", {
    scope: "world",
    config: false,
    type: Object,
    default: foundry.utils.deepClone(PYRO.progressoesPadrao),
    requiresReload: true
  });

  /*
   * Uma tela por assunto. Elementos é a tabela de dano da magia; Caminhos
   * Raciais junta raças e recursos, que se referenciam entre si;
   * Traços é a tabela das técnicas; Progressão é a curva de XP.
   */
  game.settings.registerMenu(SYSTEM_ID, "configMagia", {
    name: "PYRO.Config.Nome",
    label: "PYRO.Config.Botao",
    hint: "PYRO.Config.Dica",
    icon: "fa-solid fa-wand-sparkles",
    type: ConfigElementosApp,
    restricted: true
  });

  game.settings.registerMenu(SYSTEM_ID, "configCultivo", {
    name: "PYRO.ConfigCultivo.Nome",
    label: "PYRO.ConfigCultivo.Botao",
    hint: "PYRO.ConfigCultivo.Dica",
    icon: "fa-solid fa-yin-yang",
    type: ConfigCultivoApp,
    restricted: true
  });

  game.settings.registerMenu(SYSTEM_ID, "configFormas", {
    name: "PYRO.ConfigFormas.Nome",
    label: "PYRO.ConfigFormas.Botao",
    hint: "PYRO.ConfigFormas.Dica",
    icon: "fa-solid fa-shapes",
    type: ConfigFormasApp,
    restricted: true
  });

  game.settings.registerMenu(SYSTEM_ID, "configCaminhos", {
    name: "PYRO.ConfigCaminhos.Nome",
    label: "PYRO.ConfigCaminhos.Botao",
    hint: "PYRO.ConfigCaminhos.Dica",
    icon: "fa-solid fa-users",
    type: ConfigCaminhosApp,
    restricted: true
  });

  game.settings.registerMenu(SYSTEM_ID, "configRegras", {
    name: "PYRO.Regras.Nome",
    label: "PYRO.Regras.Botao",
    hint: "PYRO.Regras.Dica",
    icon: "fa-solid fa-toggle-on",
    type: ConfigRegrasApp,
    restricted: true
  });

  game.settings.registerMenu(SYSTEM_ID, "configTracos", {
    name: "PYRO.Tracos.Nome",
    label: "PYRO.Tracos.Botao",
    hint: "PYRO.Tracos.Dica",
    icon: "fa-solid fa-hand-fist",
    type: ConfigTracosApp,
    restricted: true
  });

  game.settings.registerMenu(SYSTEM_ID, "configClasses", {
    name: "PYRO.ClassesArma.Nome",
    label: "PYRO.ClassesArma.Botao",
    hint: "PYRO.ClassesArma.Dica",
    icon: "fa-solid fa-khanda",
    type: ConfigClassesApp,
    restricted: true
  });

  game.settings.registerMenu(SYSTEM_ID, "configProgressao", {
    name: "PYRO.Progressao.Nome",
    label: "PYRO.Progressao.Botao",
    hint: "PYRO.Progressao.Dica",
    icon: "fa-solid fa-route",
    type: ConfigProgressaoApp,
    restricted: true
  });
}

/**
 * Junta o que o mestre salvou com a tabela padrão do sistema.
 * O salvo manda nos campos que ele editou, mas campos novos que chegam numa
 * atualização (a corrente do raio, por exemplo) continuam valendo — senão uma
 * configuração salva congelaria as tabelas na versão em que foi salva.
 * Entradas que o mestre apagou seguem apagadas; as que ele criou entram como estão.
 */
function mesclar(padrao, salvo) {
  if (!salvo || !Object.keys(salvo).length) return foundry.utils.deepClone(padrao);
  const saida = {};
  for (const [chave, valor] of Object.entries(salvo)) {
    saida[chave] = padrao[chave]
      ? foundry.utils.mergeObject(foundry.utils.deepClone(padrao[chave]), valor, { inplace: false })
      : foundry.utils.deepClone(valor);
  }
  return saida;
}

/**
 * Recurso guardado antes de o máximo virar fórmula vale o que valia: os
 * campos antigos viram a fórmula equivalente, em vez de o personagem acordar
 * com o recurso zerado. Recurso que já tem fórmula passa intacto.
 */
function comFormula(recursos) {
  for (const cfg of Object.values(recursos)) {
    if (cfg.formula) continue;
    const atributo = String(cfg.atributo ?? "").toUpperCase();
    const porPonto = Number(cfg.porPonto) || 0;
    const base = Number(cfg.base) || 0;
    const partes = [
      atributo && porPonto ? `[${atributo}] * ${porPonto}` : null,
      base || !porPonto ? String(base) : null
    ].filter(Boolean);
    cfg.formula = partes.join(" + ");
  }
  return recursos;
}

/**
 * Os cinco recursos do sistema com o que o mestre salvou por cima. A lista é
 * sempre a do sistema: a ficha não tem onde guardar um sexto, e um dos cinco
 * não pode sumir porque a configuração salva veio sem ele.
 *
 * Máximo em branco volta à fórmula padrão, porque PV ou estamina zerados em
 * toda ficha não são uma escolha que alguém faz apagando um campo. Recuperação
 * em branco é escolha, e quer dizer "não recupera por cena".
 */
function recursosDoSistema(salvo) {
  return Object.fromEntries(Object.entries(PYRO.recursosBasePadrao).map(([chave, padrao]) => {
    const gravado = salvo?.[chave] ?? {};
    return [chave, {
      formula: String(gravado.formula ?? "").trim() || padrao.formula,
      recuperacao: String(gravado.recuperacao ?? padrao.recuperacao).trim()
    }];
  }));
}

/** Aplica o que estiver salvo por cima das tabelas padrão. */
export function aplicarSettings() {
  PYRO.elementos = mesclar(PYRO.elementosPadrao, game.settings.get(SYSTEM_ID, "elementos"));
  // Sem nenhum conjunto salvo valem os do sistema; salvos, valem só eles.
  const conjuntos = game.settings.get(SYSTEM_ID, "conjuntos") ?? {};
  PYRO.conjuntos = foundry.utils.deepClone(
    Object.keys(conjuntos).length ? conjuntos : PYRO.conjuntosPadrao);
  // O que o mestre escreveu entra por cima das combinações que já têm nome:
  // uma delas salva em branco continua em branco.
  PYRO.combinacoes = {
    ...foundry.utils.deepClone(PYRO.combinacoesPadrao),
    ...foundry.utils.deepClone(game.settings.get(SYSTEM_ID, "combinacoes") ?? {})
  };
  PYRO.construirCombinacoes();
  PYRO.cultivo = PYRO.montarCultivo(game.settings.get(SYSTEM_ID, "cultivo") ?? {});
  /*
   * Formas: as do sistema nunca somem (um gesto ou uma magia guardada pode
   * apontar para elas), o que o mestre editou entra por cima, e as criadas
   * por ele vêm depois. Modificadores: a lista salva vale inteira, porque
   * tirar um modificador é uma escolha da mesa.
   */
  const formas = game.settings.get(SYSTEM_ID, "formasMagia") ?? {};
  PYRO.formasMagia = foundry.utils.mergeObject(
    foundry.utils.deepClone(PYRO.formasMagiaPadrao), foundry.utils.deepClone(formas), { inplace: false });
  PYRO.modificadoresMagia = mesclar(
    PYRO.modificadoresMagiaPadrao, game.settings.get(SYSTEM_ID, "modificadoresMagia"));
  PYRO.racas = mesclar(PYRO.racasPadrao, game.settings.get(SYSTEM_ID, "racas"));
  PYRO.recursosCustom = comFormula(
    mesclar(PYRO.recursosCustomPadrao, game.settings.get(SYSTEM_ID, "recursosCustom")));
  PYRO.recursosBase = recursosDoSistema(game.settings.get(SYSTEM_ID, "recursosBase"));
  PYRO.densidades = mesclar(PYRO.densidadesPadrao, game.settings.get(SYSTEM_ID, "densidades"));
  // A lista de progressões nasce vazia, então vale o que o mestre salvou.
  PYRO.progressoes = foundry.utils.deepClone(game.settings.get(SYSTEM_ID, "progressoes") ?? {});
  PYRO.indexarProgressoes();
  PYRO.curvaXp = { ...PYRO.curvaXpPadrao, ...(game.settings.get(SYSTEM_ID, "curvaXp") ?? {}) };
  PYRO.regrasAtivas = { ...(game.settings.get(SYSTEM_ID, "regrasOpcionais") ?? {}) };
  PYRO.tracosTecnica = mesclar(PYRO.tracosTecnicaPadrao, game.settings.get(SYSTEM_ID, "tracosTecnica"));
  PYRO.onusTecnica = mesclar(PYRO.onusTecnicaPadrao, game.settings.get(SYSTEM_ID, "onusTecnica"));
  // A lista salva substitui a padrão inteira: o mestre que apagou uma classe
  // não quer vê-la voltar. Lista vazia volta para a padrão.
  const classes = game.settings.get(SYSTEM_ID, "classesArma") ?? {};
  PYRO.classesArma = Object.keys(classes).length
    ? foundry.utils.deepClone(classes) : { ...PYRO.classesArmaPadrao };
  // Cada trilha é substituída inteira: uma tabela é um array, e mesclar
  // linha a linha misturaria uma tabela editada com a padrão.
  const avanco = game.settings.get(SYSTEM_ID, "avancoPorUso") ?? {};
  PYRO.avancoPorUso = {
    ...foundry.utils.deepClone(PYRO.avancoPorUsoPadrao),
    ...Object.fromEntries(Object.entries(avanco).filter(([, tabela]) => Array.isArray(tabela) && tabela.length))
  };
}
