/**
 * Testes de caracterização: guardam o que o código faz HOJE e acusam qualquer
 * diferença depois. Servem à refatoração, que não pode mudar comportamento.
 *
 * Cada arquivo de teste tem um registro em tests/registros/<nome>.json. Na
 * primeira execução (ou com PYRO_REGISTRAR=1) o valor é gravado; nas
 * seguintes, comparado. Uma diferença é um aviso: ou a refatoração mudou um
 * comportamento sem querer, ou a mudança foi de propósito e o registro deve
 * ser regravado com PYRO_REGISTRAR=1 (e o diff do JSON revisado no commit).
 */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const PASTA = new URL("./registros/", import.meta.url);
const regravar = process.env.PYRO_REGISTRAR === "1";
const abertos = new Map();

/** Converte o valor para algo que o JSON guarda sem perder informação útil. */
function normalizar(valor) {
  return JSON.parse(JSON.stringify(valor, (chave, v) => {
    if (v instanceof Set) return { $set: [...v] };
    if (v instanceof Map) return { $map: [...v.entries()] };
    if (typeof v === "function") return `[função ${v.name || "anônima"}]`;
    if (v === undefined) return "$undefined";
    if (typeof v === "number" && !Number.isFinite(v)) return `$${v}`;
    if (chave === "parent" || chave === "actor") return undefined; // ciclos
    return v;
  }));
}

function abrir(nome) {
  if (abertos.has(nome)) return abertos.get(nome);
  const arquivo = new URL(`${nome}.json`, PASTA);
  const dados = !regravar && fs.existsSync(arquivo)
    ? JSON.parse(fs.readFileSync(arquivo, "utf8")) : {};
  const registro = { arquivo, dados, mudou: false };
  abertos.set(nome, registro);
  return registro;
}

process.on("exit", () => {
  for (const r of abertos.values()) {
    if (!r.mudou) continue;
    fs.mkdirSync(PASTA, { recursive: true });
    const ordenado = Object.fromEntries(Object.entries(r.dados).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(r.arquivo, `${JSON.stringify(ordenado, null, 2)}\n`);
  }
});

/**
 * Compara `valor` com o registrado sob `chave` no registro `nome`.
 * Sem registro ainda, grava e passa.
 */
export function registro(nome) {
  return function confere(chave, valor) {
    const r = abrir(nome);
    const atual = normalizar(valor);
    if (!(chave in r.dados)) {
      r.dados[chave] = atual;
      r.mudou = true;
      return;
    }
    assert.deepStrictEqual(atual, r.dados[chave], `"${chave}" mudou em relação ao registrado`);
  };
}

/** Nome do registro a partir do arquivo de teste: "dados.test.mjs" -> "dados". */
export const nomeDoTeste = url => path.basename(new URL(url).pathname).replace(/\.test\.mjs$/, "");
