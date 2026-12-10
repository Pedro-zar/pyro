/*
 * Ações de ficha que se repetem de um formulário para outro: as listas que
 * ganham e perdem linhas e os botões dos efeitos ativos.
 *
 * Cada ação é chamada pelo ApplicationV2 com `this` sendo a ficha, como os
 * métodos estáticos que ela substitui; por isso são `function`, e não arrow.
 */
import { ConstrutorEfeitoApp } from "../apps/construtor-efeito.mjs";

/**
 * Lê a lista gravada (toObject: a fonte, sem o derivado), deixa `mexer`
 * alterar a cópia e grava a lista inteira — o Foundry não atualiza um item
 * de array sozinho. `mexer` devolvendo false cancela a gravação.
 * @param {string} campo caminho dentro de system ("danos", "escala.custos").
 */
export function acaoDeLista(campo, mexer) {
  return async function (event, target) {
    const lista = foundry.utils.getProperty(this.item.system.toObject(), campo);
    if (mexer.call(this, lista, target) === false) return;
    await this.item.update({ [`system.${campo}`]: lista });
  };
}

/**
 * Acrescenta a linha que `nova` devolve (chamada com a ficha e a lista).
 * Sem linha (null), não grava nada.
 */
export const adicionarNaLista = (campo, nova) => acaoDeLista(campo, function (lista) {
  const linha = nova.call(this, lista);
  if (linha === null) return false;
  lista.push(linha);
});

/**
 * Tira a linha do `data-index` clicado. Com `repor`, a lista nunca fica
 * vazia: a última linha removida volta como uma nova.
 */
export const removerDaLista = (campo, { repor = null } = {}) => acaoDeLista(campo, (lista, target) => {
  lista.splice(Number(target.dataset.index), 1);
  if (repor && !lista.length) lista.push(repor());
});

/**
 * Editar, excluir e ligar/desligar um efeito da lista da ficha.
 *
 * Editar reabre o construtor do PYRO carregado com o efeito, e não a ficha
 * padrão do Foundry: é lá que dano, custo e restrição por item fazem sentido.
 * A ficha completa continua a um clique, no botão "abrir edição completa" do
 * próprio construtor.
 *
 * @param {Function} acharEfeito (ficha, alvo) => o efeito da linha clicada.
 */
export function acoesDeEfeito(acharEfeito) {
  return {
    editarEfeito(event, target) {
      const efeito = acharEfeito(this, target);
      if (efeito) new ConstrutorEfeitoApp({ efeito }).render(true);
    },
    async excluirEfeito(event, target) {
      await acharEfeito(this, target)?.delete();
    },
    async alternarEfeito(event, target) {
      const efeito = acharEfeito(this, target);
      if (efeito) await efeito.update({ disabled: !efeito.disabled });
    }
  };
}
