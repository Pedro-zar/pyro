/**
 * Dados de configuração do PYRO. Tudo que é tabela de regras vive aqui.
 * Raças, recursos e elementos podem ser editados pelo mestre nas
 * configurações do mundo (ver settings.mjs) — por isso são dados puros,
 * sem funções, e reconstruídos no init.
 *
 * As tabelas ficam em config/, uma por assunto, todas escrevendo no mesmo
 * PYRO. A ordem dos imports é a ordem em que elas são montadas: uma tabela
 * pode ler outra que veio antes dela.
 */
export { PYRO } from "./config/base.mjs";
import "./config/regras-basicas.mjs";
import "./config/magia.mjs";
import "./config/caminhos.mjs";
import "./config/progressao.mjs";
import "./config/tempo-e-mente.mjs";
import "./config/tecnicas.mjs";
import "./config/cultivo.mjs";
