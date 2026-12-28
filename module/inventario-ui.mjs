import { SYSTEM_ID } from './sistema.mjs';
import { PONTOS, ROTULOS, fisico, invDe, localDe, formato, quantidade, passoDaQuantidade, filhos, pesoTotal, validarDestino, limitePilha, planoJuntar, grupoDe, maosDoAtor, armasDaBainha, carregado, escudo, aceitaBainha, VERSAO_INVENTARIO } from './inventario-regras.mjs';
import { pontosDoAtor, contextoRegras, moverItem, empunharItem, dividirPilha, juntarPilhas, reconciliarPilha } from './inventario.mjs';
import { pedirTransferencia, reconciliarTransferencias } from './inventario-transferencia.mjs';
import { dadosDoDesarmado } from './tecnicas-basicas.mjs';
import { esc } from './ui.mjs';

const numero = n => Number(n ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const opcoes = (lista, atual) => lista.map(([k, v]) => `<option value="${esc(k)}" ${String(k) === String(atual) ? 'selected' : ''}>${esc(v)}</option>`).join('');
const campo = (nome, label, valor, { min = 0, step = 1 } = {}) => `<label>${esc(label)}<input type="number" name="${esc(nome)}" value="${Number(valor ?? 0)}" min="${min}" step="${step}"></label>`;
const check = (nome, label, ligado) => `<label class="inv-check"><input type="checkbox" name="${nome}" ${ligado ? 'checked' : ''}> ${esc(label)}</label>`;
/**
 * Diálogo de formulário do inventário. `ligar` recebe o elemento da janela a
 * cada renderização, para os campos que dependem uns dos outros.
 * @returns {Promise<FormData|null>} null quando cancelado ou fechado.
 */
export async function formulario(titulo, html, botoes = [], ligar = null) {
  const resultado = await foundry.applications.api.DialogV2.wait({
    window: { title: titulo }, position: { width: 520 }, content: `<div class="inv-form">${html}</div>`,
    ...(ligar ? { render: (event, dialog) => ligar(dialog.element) } : {}),
    buttons: [
      { action: 'salvar', label: 'Confirmar', default: true, callback: (event, button) => new FormData(button.form) },
      ...botoes, { action: 'cancelar', label: 'Cancelar', callback: () => null }
    ],
    rejectClose: false
  });
  // DialogV2 pode devolver o identificador do botão quando seu callback
  // retorna null (Cancelar/fechar); somente FormData é uma confirmação.
  return resultado && typeof resultado.get === 'function' ? resultado : null;
}
function ligarArmazenamento(root) {
  const recipiente = root.querySelector('[name="recipiente"]'), bainha = root.querySelector('[name="suporte"]');
  let aba = 'geral';
  const atualizar = () => {
    bainha.disabled = recipiente.checked; recipiente.disabled = bainha.checked;
    const visiveis = ['geral', ...(recipiente.checked ? ['recipiente'] : []), ...(bainha.checked ? ['bainha'] : [])];
    if (!visiveis.includes(aba)) aba = 'geral';
    root.querySelectorAll('[data-storage-tab]').forEach(b => { b.hidden = !visiveis.includes(b.dataset.storageTab); b.classList.toggle('active', b.dataset.storageTab === aba); });
    root.querySelectorAll('[data-storage-panel]').forEach(p => p.hidden = p.dataset.storagePanel !== aba);
    root.querySelector('[data-hand-clothing]').hidden = !root.querySelector('[name="ponto_maos"]').checked || Number(root.querySelector('[name="vagas"]').value) !== 1;
  };
  root.addEventListener('change', atualizar);
  root.querySelectorAll('[data-storage-tab]').forEach(b => b.addEventListener('click', () => { aba = b.dataset.storageTab; atualizar(); }));
  atualizar();
}
function seletorMaos(actor, item, roupa) {
  const cfg = invDe(item), n = roupa ? cfg.vagas ?? 1 : item.system.maos ?? 1;
  const usados = [...actor.items].filter(i => i.id !== item.id && (roupa ? localDe(i).tipo === 'equipado' && localDe(i).ponto === 'maos' : carregado(i,[...actor.items]))).flatMap(i => roupa ? localDe(i).maos ?? [] : invDe(i).empunhada ?? []);
  const disponiveis = maosDoAtor(actor).filter(m => !usados.includes(m.id) && (!roupa || n !== 1 || !cfg.mao || cfg.mao === 'qualquer' || cfg.mao === m.lado));
  if (roupa && n === 2) return ['direita','esquerda'].map(lado => `<label>Mão ${lado}<select name="maos">${opcoes(disponiveis.filter(m=>m.lado===lado).map(m=>[m.id,m.nome]), '')}</select></label>`).join('');
  return `<fieldset><legend>${roupa ? 'Mãos de vestuário' : 'Empunhar'} — escolha ${n}</legend>${disponiveis.map((m,k)=>`<label><input type="${n===1?'radio':'checkbox'}" name="maos" value="${m.id}" ${k<n?'checked':''}>${m.nome}</label>`).join('') || '<p>Nenhuma mão compatível livre.</p>'}</fieldset>`;
}
let fecharMenuInventario = null;
function destinosEquipar(actor, item) {
  if (escudo(item) || localDe(item).tipo === 'equipado' || item.system?.categoria === 'artefato') return [];
  const itens = [...actor.items], cfg = invDe(item);
  return (cfg.pontos ?? []).flatMap(ponto => {
    let maos = [];
    if (ponto === 'maos') {
      const ocupadas = itens.filter(i => i.id !== item.id && localDe(i).tipo === 'equipado' && localDe(i).ponto === 'maos').flatMap(i => localDe(i).maos ?? []);
      const livres = maosDoAtor(actor).filter(m => !ocupadas.includes(m.id));
      maos = cfg.vagas === 2 ? ['direita','esquerda'].map(lado => livres.find(m => m.lado === lado)?.id).filter(id => id !== undefined)
        : livres.filter(m => !cfg.mao || cfg.mao === 'qualquer' || cfg.mao === m.lado).slice(0,cfg.vagas ?? 1).map(m => m.id);
    }
    const local = { tipo: 'equipado', ponto, maos };
    return validarDestino(itens, item, local, contextoRegras(actor)) ? [] : [local];
  });
}
function carregarEstilosInventario() {
  // A folha do manifesto pode estar em cache numa sessão já aberta.
  // Versionar a revisão visual também cobre recargas sem reiniciar o mundo.
  const href = new URL('../styles/inventario.css?v=20261217-fonte', import.meta.url).href;
  const existente = document.getElementById('pyro-inventario-estilos');
  if (existente) { if (existente.href !== href) existente.href = href; return; }
  const link = document.createElement('link');
  link.id = 'pyro-inventario-estilos'; link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}
function abrirMenuItem(sheet, item, evento) {
  if (!item) return;
  fecharMenuInventario?.();
  const menu = document.createElement('div'); menu.className = 'inv-context'; menu.setAttribute('role','menu');
  // Nunca participar do layout flex do body do Foundry (que contém o chat).
  Object.assign(menu.style, { position: 'fixed', zIndex: '100000', margin: '0', width: '230px', maxHeight: '80vh', overflowY: 'auto' });
  // Desarmado é parte do corpo: não se guarda, não se equipa, não se
  // transfere. O menu dele fica só com o que faz sentido.
  const desarmado = item.type === 'arma' && item.system?.desarmado;
  const destinos = desarmado ? [] : destinosEquipar(sheet.actor, item);
  const acoes = sheet.actor.isOwner ? (desarmado ? [['usar','Usar / Atacar'],['editar','Abrir ficha'],
    ['favorito',item.getFlag(SYSTEM_ID,'favorito')?'Desfavoritar':'Favoritar']] : [['usar','Usar / Atacar'],['editar','Abrir ficha'],
    ...destinos.map(l => [`equipar:${l.ponto}`, destinos.length === 1 ? 'Equipar' : `Equipar (${ROTULOS[l.ponto]})`]),
    ['empunhar',invDe(item).empunhada?.length?'Liberar mãos':'Empunhar'],['favorito',item.getFlag(SYSTEM_ID,'favorito')?'Desfavoritar':'Favoritar'],
    ...(quantidade(item) > passoDaQuantidade(item) && limitePilha(item) > 1 ? [['dividir','Dividir pilha']] : []),
    ['separar','Separar da carga'],['transferir','Transferir'],['cena','Colocar na cena']]) : [];
  if (sheet.actor.isOwner) acoes.push(['apagar', 'Apagar']);
  menu.innerHTML = acoes.map(([k,n])=>`<button type="button" role="menuitem" data-menu-action="${k}">${n}</button>`).join('');
  document.body.append(menu);
  menu.style.left = Math.max(4,Math.min(evento.clientX,innerWidth-menu.offsetWidth-8))+'px';
  menu.style.top = Math.max(4,Math.min(evento.clientY,innerHeight-menu.offsetHeight-8))+'px';
  const ac = new AbortController();
  const fechar = () => { menu.remove(); ac.abort(); fecharMenuInventario = null; };
  fecharMenuInventario = fechar;
  menu.addEventListener('click', e => { const b=e.target.closest('[data-menu-action]'); if(!b)return; fechar(); (sheet.actor.isOwner ? menuItem(sheet.actor,item,b.dataset.menuAction) : acaoGeral(sheet,'item',item.id)).catch(err=>ui.notifications.warn(err.message)); });
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))fechar();},{capture:true,signal:ac.signal});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')fechar();},{signal:ac.signal});
  menu.querySelector('button')?.focus();
}
export async function configurarItem(item) {
  if (!item.isOwner) return;
  const cfg = invDe(item);
  if (item.type === 'caminho') {
    const f = await formulario('Espaços concedidas pelo caminho racial', `<p>Ajustes somados às capacidades do mundo e aos efeitos do personagem.</p>${Object.keys(PONTOS).map(k => campo(k, ROTULOS[k], item.system.pontosInventario?.[k], { min: -100 })).join('')}`);
    if (f) await item.update({ 'system.pontosInventario': Object.fromEntries(Object.keys(PONTOS).map(k => [k, Number(f.get(k))])) });
    return;
  }
  const armas = item.actor?.items.filter(i => i.id !== item.id && aceitaBainha(i)) ?? [];
  const f = await formulario(`Armazenamento — ${item.name}`, `
    <div class="inv-kind">${check('recipiente', 'Recipiente', cfg.recipiente)}${check('suporte', 'Bainha', cfg.suporte)}</div>
    <nav class="inv-config-tabs"><button type="button" data-storage-tab="geral">Geral</button><button type="button" data-storage-tab="recipiente">Recipiente</button><button type="button" data-storage-tab="bainha">Bainha</button></nav>
    <section data-storage-panel="geral"><p>Dimensões em linhas × colunas. Formato mínimo: 1×1.</p>
    ${campo('linhas', 'Linhas externas', formato(item, false).linhas, { min: 1 })}${campo('colunas', 'Colunas externas', formato(item, false).colunas, { min: 1 })}

    ${campo('peso', 'Peso de uma unidade (kg)', item.system.peso, { step: .01 })}${campo('limitePilha', 'Limite por pilha', cfg.limitePilha ?? 1, { min: 1 })}
    ${escudo(item) ? '<p>Escudo: usa uma mão livre por empunhadura; não ocupa espaço de vestuário.</p><input type="checkbox" name="ponto_maos" hidden disabled>' : `<fieldset><legend>Locais compatíveis</legend>${Object.keys(PONTOS).map(k => check(`ponto_${k}`, ROTULOS[k], cfg.pontos?.includes(k))).join('')}</fieldset>`}
    ${campo('vagas', 'Espaços ocupados', cfg.vagas ?? 1, { min: 0 })}
    <label data-hand-clothing>Mão de vestuário<select name="mao">${opcoes([['qualquer', 'Qualquer'], ['direita', 'Direita'], ['esquerda', 'Esquerda']], cfg.mao)}</select></label>
    </section><section data-storage-panel="recipiente">
    ${check('forneceMunicao', 'Disponibilizar munição guardada (aljava)', cfg.forneceMunicao)}${campo('internasLinhas', 'Linhas internas', cfg.internasLinhas)}${campo('internasColunas', 'Colunas internas', cfg.internasColunas)}
    ${campo('multiplicadorPeso', 'Peso do conteúdo (%)', (cfg.multiplicadorPeso ?? 1) * 100, { step: .01 })}</section>
    <section data-storage-panel="bainha">
    ${campo('limiteArmas', 'Limite de armas e escudos', cfg.limiteArmas ?? 1, { min: 1 })}<fieldset><legend>Armas e escudos aceitos</legend>${armas.map(a => check(`arma_${a.id}`, a.name, armasDaBainha(item).includes(a.id))).join('') || '<p>Adicione armas ou escudos ao personagem para vinculá-los.</p>'}</fieldset>
    <p>Selecione as armas e os escudos que podem ocupar esta bainha. O limite é compartilhado entre eles. Equipe a bainha nas costas para usá-la como apoio de escudo. Empunhar mantém a posição reservada.</p></section>
    ${cfg.legado ? `<details><summary>Configuração anterior à migração</summary><pre>${esc(JSON.stringify(cfg.legado, null, 2))}</pre></details>` : ''}`, [], ligarArmazenamento);
  if (!f) return;
  const novo = { rotacionavel: true };
  for (const k of ['linhas', 'colunas', 'limitePilha', 'vagas', 'internasLinhas', 'internasColunas', 'limiteArmas']) novo[k] = Number(f.get(k));
  for (const k of ['recipiente', 'suporte', 'forneceMunicao']) novo[k] = f.has(k);
  if (novo.recipiente && novo.suporte) throw Error('Escolha grade interna ou bainha, não ambos.');
  novo.mao = Number(f.get('vagas')) === 1 && f.has('ponto_maos') ? f.get('mao') : 'qualquer'; novo.arma = ''; novo.armas = armas.filter(a => f.has(`arma_${a.id}`)).map(a => a.id); novo.multiplicadorPeso = Number(f.get('multiplicadorPeso')) / 100;
  novo.pontos = Object.keys(PONTOS).filter(k => f.has(`ponto_${k}`));
  if (novo.recipiente && (!novo.internasLinhas || !novo.internasColunas)) throw Error('Defina as duas dimensões internas.');
  if (novo.recipiente || novo.suporte) novo.limitePilha = 1;
  novo.versao = VERSAO_INVENTARIO;
  await item.update({ 'system.inventario': novo, 'system.peso': Number(f.get('peso')) });
}
export function botaoConfigItem(sheet) {
  if (!fisico(sheet.item)) return;
  if (sheet.element.querySelector('[data-inv-config]')) return;
  const host = sheet.element.querySelector('section[data-tab="funcionamento"]');
  if (!host) return;
  const b = document.createElement('button'); b.type = 'button'; b.dataset.invConfig = 'true';
  b.textContent = 'Configurar armazenamento';
  b.addEventListener('click', () => configurarItem(sheet.item).catch(e => ui.notifications.warn(e.message)));
  host.append(b);
}

function tile(i, estilo = '') {
  const f = formato(i);
  return `<button type="button" class="inv-item" draggable="true" data-inv-item="${i.id}" data-inv-action="item" data-inv-id="${i.id}" style="${estilo}" title="${esc(`${i.name} — ${f.linhas}×${f.colunas} — ${numero((i.system.peso ?? 0) * quantidade(i))} kg`)}">
    <img src="${esc(i.img)}" alt=""><span>${esc(i.name)}</span>${limitePilha(i) > 1 ? `<small>${quantidade(i)}/${limitePilha(i)}</small>` : ''}</button>`;
}
function tileDesarmado(i) {
  const danos = (i.system.danos ?? []).filter(d => d.formula?.trim()).map(d => d.formula).join(' + ');
  const detalhe = [danos || null, `${i.system.acoes ?? 2} ações`, `alcance ${i.system.alcanceMenor ?? 0}m`].filter(Boolean).join(' — ');
  return `<button type="button" class="inv-item inv-desarmado" data-inv-item="${i.id}" data-inv-action="item" data-inv-id="${i.id}" title="${esc(`${i.name} — ${detalhe}`)}">
    <img src="${esc(i.img)}" alt=""><span>${esc(i.name)}</span><small>${esc(detalhe)}</small></button>`;
}
function gradeHTML(actor, id, nome, linhas, colunas) {
  if (!linhas || !colunas) return `<p>${esc(nome)}: configure as dimensões internas.</p>`;
  const lista = [...actor.items].filter(i => fisico(i) && localDe(i).tipo === 'grade' && localDe(i).recipiente === id && quantidade(i));
  return `<section class="inv-container"><h3>${esc(nome)} <small>${linhas}×${colunas}</small></h3><div class="inv-grid-scroll"><div class="inv-grid" data-inv-grid="${esc(id)}" data-rows="${linhas}" data-cols="${colunas}" style="--inv-cols:${colunas};--inv-rows:${linhas}">
    ${Array.from({ length: linhas * colunas }, (_, n) => `<span class="inv-cell" style="grid-row:${Math.floor(n / colunas) + 1};grid-column:${n % colunas + 1}"></span>`).join('')}
    ${lista.map(i => { const l = localDe(i), f = formato(i); return tile(i, `grid-row:${l.linha + 1}/span ${f.linhas};grid-column:${l.coluna + 1}/span ${f.colunas}`); }).join('')}
    <div class="inv-preview" hidden></div></div></div></section>`;
}
export function htmlInventario(actor, organizar = false) {
  const lista = [...actor.items].filter(fisico), pontos = pontosDoAtor(actor);
  const livres = lista.filter(i => localDe(i).tipo === 'organizar');
  organizar = organizar || livres.length > 0;
  const separados = lista.filter(i => localDe(i).tipo === 'separado');
  const pessoal = actor.system.inventario ?? { linhas: 2, colunas: 2 };
  const pontosHTML = Object.entries(pontos).map(([k, total]) => {
    const equip = lista.filter(i => localDe(i).tipo === 'equipado' && localDe(i).ponto === k);
    const usados = equip.reduce((n,i) => n + (invDe(i).vagas ?? 1), 0);
    const conflitos = equip.map(i => ({item:i, erro:validarDestino(lista,i,localDe(i),contextoRegras(actor))})).filter(x=>x.erro);
    return `<section class="inv-body-slot inv-body-${k} ${conflitos.length ? 'inv-excesso' : ''}" data-inv-slot="${k}"><strong>${ROTULOS[k]}</strong><div class="inv-slot-items">${equip.map(i=>tile(i)).join('')}${Array.from({length:Math.max(0,total-usados)},()=>'<span class="inv-empty" aria-label="Espaço livre"></span>').join('')}</div>${conflitos.map(x=>`<small>${esc(x.item.name)}: ${esc(x.erro)}</small>`).join('')}</section>`;
  }).join('');
  const maos = maosDoAtor(actor);
  const maosHTML = maos.map(m => {
    const emp = lista.filter(i=>carregado(i,lista) && invDe(i).empunhada?.includes(m.id));
    return `<span class="inv-hand-state"><strong>${m.nome}:</strong> ${emp.length ? emp.map(i=>esc(i.name)).join(', ') : 'livre'}</span>`;
  }).join('');
  const semMao = lista.filter(i => invDe(i).empunhada?.some(id => !maos.some(m => m.id === id)));
  const recipientes = lista.filter(i => localDe(i).tipo === 'equipado' && invDe(i).recipiente);
  const suportes = lista.filter(i => localDe(i).tipo === 'equipado' && invDe(i).suporte);
  const pendentes = Object.values(actor.getFlag(SYSTEM_ID, 'inventarioTransferencias') ?? {}).filter(op => op.estado !== 'concluida');
  return `<div class="inv-root" data-inventario>
    <div class="inv-toolbar">${actor.type !== 'recipiente' ? `<label class="inv-money">Dinheiro <input type="number" name="system.dinheiro" min="0" value="${Number(actor.system.dinheiro ?? 0)}"></label>` : ''}
      <label class="inv-toggle" title="${livres.length ? 'Retire todos os itens de Organizar para poder fechar esta área.' : 'Mostrar área de organização'}">Organizar <input type="checkbox" role="switch" data-inv-organize-toggle ${organizar ? 'checked' : ''} ${livres.length ? 'disabled' : ''}><span class="inv-toggle-track"></span></label><button type="button" class="inv-add" data-inv-action="adicionar" title="Adicionar item ou recipiente" aria-label="Adicionar item ou recipiente">+</button><strong class="inv-load">Carga ${numero(pesoTotal(lista))}${actor.system.carga ? ` / ${numero(actor.system.carga.max)}` : ''} kg</strong></div>
    ${semMao.length ? `<p class="inv-excesso">Empunhadura sem mão disponível: ${semMao.map(i => esc(i.name)).join(', ')}. Use o botão direito para liberar ou escolher outras mãos.</p>` : ''}
    ${pendentes.length ? `<details class="inv-excesso"><summary>${pendentes.length} transferência(s) pendente(s)</summary><p>A recuperação automática faz até duas tentativas. Os itens permanecem protegidos enquanto houver divergências.</p>${pendentes.map(op => `<p>${esc(op.erro ?? 'Aguardando recuperação.')}</p>`).join('')}</details>` : ''}
    ${actor.type === 'recipiente' ? `<section><h3>Conjuntos neste recipiente</h3><div class="inv-list">${lista.filter(i => localDe(i).tipo === 'equipado').map(i => tile(i)).join('')}</div></section>` : `<div class="inv-hands">${maosHTML}${conjuntoHTML(actor)}</div><div class="inv-paperdoll"><div class="inv-avatar" aria-hidden="true"><svg class="inv-silhouette" width="160" height="360" style="fill:var(--pyro-texto,#e5dccb)" viewBox="0 0 160 360" aria-hidden="true"><circle cx="80" cy="34" r="23"/><path d="M64 59h32l9 17 26 15 22 106-17 5-28-83-9 92 15 134H89l-9-109-9 109H46l15-134-9-92-28 83-17-5L29 91l26-15z"/></svg></div>${pontosHTML}</div>`}
    ${organizar ? `<section class="inv-organizar" data-inv-organizar><h3>Organizar</h3><p>Área temporária para organização fora de combate. Estes itens continuam pesando.</p><div class="inv-list">${livres.map(i => tile(i)).join('') || '<p>Arraste itens para cá.</p>'}</div></section>` : ''}
    <div class="inv-storage-layout">
    ${suportes.map(i => `<section class="inv-container" data-inv-suporte="${i.id}"><h3>${esc(i.name)}</h3><div class="inv-list">${filhos(lista, i.id).map(x => tile(x)).join('')}${Array.from({length:Math.max(0,(invDe(i).limiteArmas??1)-filhos(lista,i.id).length)},()=>'<span class="inv-sheath-empty" title="Arraste uma arma ou escudo compatível para este espaço" aria-label="Espaço de arma ou escudo livre"></span>').join('')}</div></section>`).join('')}
    ${actor.type === 'recipiente' ? '' : gradeHTML(actor, 'pessoal', 'Inventário pessoal', pessoal.linhas, pessoal.colunas)}
    ${recipientes.map(i => gradeHTML(actor, i.id, i.name, invDe(i).internasLinhas, invDe(i).internasColunas)).join('')}
    </div>${separados.length ? `<section class="inv-container"><h3>Fora da carga</h3><div class="inv-list">${separados.map(i => tile(i)).join('')}</div><p>Conteúdo preservado. Use Mover no menu do item.</p></section>` : ''}
    ${actor.type === 'recipiente' ? '' : `<section class="inv-container inv-desarmados"><h3>Ataques desarmados</h3><div class="inv-list">${[...actor.items].filter(i => i.type === 'arma' && i.system?.desarmado).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map(tileDesarmado).join('')}<button type="button" class="inv-add" data-inv-action="novoDesarmado" title="Criar ataque desarmado" aria-label="Criar ataque desarmado">+</button></div><p>Soco, chute, mordida. Não ocupam espaço nem pesam, e aparecem no Atacar como qualquer arma. Clique para editar.</p></section>`}
    <p class="inv-help">Botão direito para mover, equipar ou dividir. Configurar armazenamento fica em Detalhes da ficha do item. Durante o arraste: R ou roda do mouse gira o item.</p>
  </div>`;
}

/** A categoria do conjunto vestido, com a conta inteira na dica. */
function conjuntoHTML(actor) {
  const c = actor.system?.conjunto;
  if (!c) return '';
  const dica = game.i18n.format('PYRO.Armadura.ConjuntoDica', {
    peso: c.peso, eficiencia: Math.round(c.eficienciaAgi * 100), def: c.def, mult: c.multiplicadorDef,
    guardaDef: c.guardaDef, movimento: actor.system.velocidade ?? 0, desvantagens: c.desvantagens
  });
  return `<span class="inv-hand-state inv-conjunto inv-conjunto-${c.categoria}" title="${esc(dica)}"><strong>${esc(game.i18n.format('PYRO.Armadura.Conjunto', { categoria: game.i18n.localize(c.label) }))}</strong> · ${c.peso}</span>`;
}

export async function moverPeloDialogo(actor, item) {
  const lista = [...actor.items];
  const dest = [['organizar', 'Organizar'], ['grade:pessoal', 'Inventário pessoal'], ['separado', 'Fora da carga']];
  for (const k of escudo(item) ? [] : invDe(item).pontos ?? []) dest.push([`equipado:${k}`, `Equipar: ${ROTULOS[k]}`]);
  for (const i of lista.filter(i => i.id !== item.id && localDe(i).tipo === 'equipado')) {
    if (invDe(i).recipiente) dest.push([`grade:${i.id}`, i.name]);
    if (invDe(i).suporte && armasDaBainha(i).includes(item.id)) dest.push([`suporte:${i.id}`, i.name]);
  }
  const f = await formulario(`Mover ${item.name}`, `<label>Destino<select name="destino">${opcoes(dest, 'organizar')}</select></label>
    ${campo('linha', 'Linha (grades, começa em 1)', 1, { min: 1 })}${campo('coluna', 'Coluna (grades, começa em 1)', 1, { min: 1 })}
    ${seletorMaos(actor, item, true)}`);
  if (!f) return;
  const [tipo, id] = f.get('destino').split(':');
  return moverItem(actor, item.id, { tipo, recipiente: ['grade', 'suporte'].includes(tipo) ? id : '', ponto: tipo === 'equipado' ? id : '', linha: Number(f.get('linha')) - 1, coluna: Number(f.get('coluna')) - 1, girado: !!localDe(item).girado, maos: tipo === 'equipado' && id === 'maos' ? f.getAll('maos').map(Number) : [] });
}
async function menuItem(actor, item, acao) {
  if (!item) return;
  if (acao?.startsWith('equipar:')) {
    const local = destinosEquipar(actor, item).find(l => l.ponto === acao.slice(8));
    if (!local) throw Error('Não há espaço livre compatível para equipar este item.');
    return moverItem(actor, item.id, local);
  }
  switch (acao) {
    case 'apagar': {
      if (filhos([...actor.items], item.id).length) throw Error('Mova o conteúdo para Organizar antes de apagar o recipiente.');
      const confirmar = await formulario(`Apagar ${item.name}`, `<p>Apagar <strong>${esc(item.name)}</strong> deste inventário?</p>`);
      if (confirmar) return item.delete();
      return;
    }
    case 'usar': return item.usar();
    case 'favorito': return item.setFlag(SYSTEM_ID, 'favorito', !item.getFlag(SYSTEM_ID, 'favorito'));
    case 'editar': return item.sheet.render(true);
    case 'config': return configurarItem(item);
    case 'mover': return moverPeloDialogo(actor, item);
    case 'girar': return moverItem(actor, item.id, { ...localDe(item), girado: !localDe(item).girado });
    case 'esvaziar': {
      for (const filho of filhos([...actor.items], item.id)) await moverItem(actor, filho.id, { tipo: 'organizar' });
      return;
    }
    case 'separar': return moverItem(actor, item.id, { tipo: 'separado' });
    case 'recolher': return moverItem(actor, item.id, { tipo: 'organizar' });
    case 'empunhar': {
      if (invDe(item).empunhada?.length) return empunharItem(actor, item.id, []);
      const m = await formulario('Empunhar', `<p>Não altera a localização do item.</p>${seletorMaos(actor, item, false)}`, [], root => {
        const atualizar = () => {
          const confirmar = root.querySelector('[data-action="salvar"]');
          if (confirmar) confirmar.disabled = root.querySelectorAll('[name="maos"]:checked').length !== (item.system.maos ?? 1);
        };
        root.addEventListener('change', atualizar);
        atualizar();
      });
      if (m) return empunharItem(actor, item.id, m.getAll('maos').map(Number));
      return;
    }
    case 'dividir': {
      const q = await formulario('Dividir pilha', campo('n', 'Quantidade a separar', passoDaQuantidade(item), { min: passoDaQuantidade(item), step: passoDaQuantidade(item) }));
      if (q) return dividirPilha(actor, item.id, Number(q.get('n'))); return;
    }
    case 'juntar': {
      const q = await formulario('Juntar pilhas', `<label>Pilha de destino<select name="id">${opcoes([...actor.items].filter(i => i.id !== item.id && fisico(i) && limitePilha(i) > 1).map(i => [i.id, `${i.name} (×${quantidade(i)})`]), '')}</select></label>`);
      if (q) return juntarPilhas(actor, item.id, q.get('id')); return;
    }
    case 'transferir': {
      const q = await formulario('Transferir conjunto', `<label>Destino<select name="id">${opcoes(game.actors.filter(a => a.id !== actor.id && a.isOwner && ['personagem', 'npc', 'recipiente'].includes(a.type)).map(a => [a.id, a.name]), '')}</select></label>`);
      if (q) return pedirTransferencia(actor, item.id, { destino: game.actors.get(q.get('id')) }); return;
    }
    case 'cena': {
      if (!canvas.scene) throw Error('Abra uma cena primeiro.');
      const token = actor.getActiveTokens()?.[0];
      return pedirTransferencia(actor, item.id, { cena: canvas.scene, x: token?.x ?? canvas.scene.dimensions.sceneX, y: token?.y ?? canvas.scene.dimensions.sceneY });
    }
  }
}

async function acaoGeral(sheet, acao, id) {
  const actor = sheet.actor;
  if (acao === 'organizar') { sheet.inventarioOrganizar = !sheet.inventarioOrganizar; return sheet.render(); }
  if (acao === 'item') {
    // Observadores de recipientes podem recolher, mas não editar seu conteúdo.
    if (!actor.isOwner) {
      const f = await formulario('Recolher', `<label>Destino<select name="id">${opcoes(game.actors.filter(a => a.isOwner && ['personagem', 'npc'].includes(a.type)).map(a => [a.id, a.name]), '')}</select></label>`);
      if (f) return pedirTransferencia(actor, id, { destino: game.actors.get(f.get('id')) });
      return;
    }
    return menuItem(actor, actor.items.get(id));
  }
  if (!actor.isOwner) throw Error('Você não pode editar este inventário.');
  if (acao === 'adicionar') {
    return acaoGeral(sheet, 'novo');
  }
  if (acao === 'novoDesarmado') {
    // Nasce com o padrão (1d8 de impacto, 2 ações, alcance 0) e já abre
    // para o jogador renomear: um segundo golpe quase sempre é outra coisa.
    const [novo] = await actor.createEmbeddedDocuments('Item', [dadosDoDesarmado()]);
    novo?.sheet.render(true);
    return;
  }
  if (acao === 'novo') {
    const f = await formulario('Novo item', `<label>Nome<input name="nome" required></label><label>Tipo<select name="tipo">${opcoes([['equipamento', 'Equipamento'], ['arma', 'Arma'], ['consumivel', 'Consumível'], ['artefato', 'Artefato'], ['recipiente', 'Recipiente']], '')}</select></label>`);
    if (f) {
      const tipo = f.get('tipo'), recipiente = tipo === 'recipiente';
      await actor.createEmbeddedDocuments('Item', [{ name: f.get('nome') || 'Novo item',
        type: recipiente || tipo === 'artefato' ? 'equipamento' : tipo,
        system: { ...(recipiente ? { categoria: 'mochila' } : tipo === 'artefato' ? { categoria: 'artefato' } : {}),
          inventario: { versao: VERSAO_INVENTARIO, linhas: 1, colunas: 1, recipiente, internasLinhas: recipiente ? 2 : 0, internasColunas: recipiente ? 2 : 0,
            pontos: recipiente ? ['costas','cintura'] : [], local: { tipo: 'organizar' } } } }]);
    }
  }
  if (acao === 'reconciliar') { await reconciliarPilha(actor); await reconciliarTransferencias(); ui.notifications.info('Inventário reconciliado.'); }
}

// Um arraste pode atravessar fichas; o documento é resolvido novamente no drop.
let arraste = null;
const superficies = new WeakMap();
export function ativarInventario(sheet) {
  carregarEstilosInventario();
  // Depois de esvaziar, permanece aberta até o jogador desligar o switch.
  if ([...sheet.actor.items].some(i => fisico(i) && localDe(i).tipo === 'organizar')) sheet.inventarioOrganizar = true;
  const root = sheet.element.querySelector('[data-inventario]'); if (!root || root.dataset.ativo) return;
  root.dataset.ativo = 'true';
  sheet._inventarioResize?.disconnect();
  sheet._inventarioResize = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const img = target.querySelector('img');
      const transborda = () => target.scrollHeight > target.clientHeight || target.scrollWidth > target.clientWidth;
      // Volta ao normal antes de medir: o quadrado pode ter crescido.
      target.style.removeProperty('--inv-fonte');
      if (img) img.hidden = false;
      if (img && transborda()) img.hidden = true;
      // Ainda pediria rolagem: a fonte desce um ponto por vez até caber, e para no 8.
      for (let fonte = 11; fonte >= 8 && transborda(); fonte--) target.style.setProperty('--inv-fonte', `${fonte}px`);
    }
  });
  root.querySelectorAll('.inv-item').forEach(el => sheet._inventarioResize.observe(el));
  let suprimirClique = false;
  root.addEventListener('change', e => { if(e.target.matches('[data-inv-organize-toggle]')) { sheet.inventarioOrganizar = [...sheet.actor.items].some(i => fisico(i) && localDe(i).tipo === 'organizar') || e.target.checked; sheet.render(); } });
  root.addEventListener('contextmenu', e => { const tile=e.target.closest('[data-inv-item]'); if(!tile)return; e.preventDefault(); e.stopImmediatePropagation(); abrirMenuItem(sheet,sheet.actor.items.get(tile.dataset.invItem),e); }, { capture: true });
  root.addEventListener('keydown', e => { if(e.key !== 'ContextMenu' && !(e.shiftKey && e.key==='F10'))return; const tile=e.target.closest('[data-inv-item]'); if(!tile)return; e.preventDefault(); const r=tile.getBoundingClientRect(); abrirMenuItem(sheet,sheet.actor.items.get(tile.dataset.invItem),{clientX:r.left,clientY:r.bottom}); });
  root.addEventListener('click', e => {
    if (suprimirClique) { suprimirClique = false; e.preventDefault(); e.stopPropagation(); return; }
    const b = e.target.closest('[data-inv-action]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.invAction === 'item') return sheet.actor.items.get(b.dataset.invId)?.sheet.render(true);
    acaoGeral(sheet, b.dataset.invAction, b.dataset.invId).catch(err => ui.notifications.warn(err.message));
  });
  const limpar = () => root.querySelectorAll('.inv-preview').forEach(p => { p.hidden = true; });
  const alvo = e => {
    const grid = e.target.closest('[data-inv-grid]');
    if (grid) {
      const r = grid.getBoundingClientRect(), celula = grid.clientWidth / Number(grid.dataset.cols);
      return { tipo: 'grade', recipiente: grid.dataset.invGrid, linha: Math.floor((e.clientY - r.top - grid.clientTop) / celula), coluna: Math.floor((e.clientX - r.left - grid.clientLeft) / celula), girado: arraste?.girado ?? false };
    }
    const slot = e.target.closest('[data-inv-slot]');
    if (slot) {
      const cfg = arraste ? invDe(arraste.item) : {};
      const ocupadas = [...sheet.actor.items].filter(i => i.id !== arraste?.item.id && localDe(i).tipo === 'equipado' && localDe(i).ponto === 'maos').flatMap(i => localDe(i).maos ?? []);
      const livres = maosDoAtor(sheet.actor).filter(m => !ocupadas.includes(m.id));
      const maos = cfg.vagas === 2 ? ['direita','esquerda'].map(lado=>livres.find(m=>m.lado===lado)?.id).filter(id=>id!==undefined) : livres.filter(m=>!cfg.mao || cfg.mao==='qualquer' || m.lado===cfg.mao).slice(0,cfg.vagas??1).map(m=>m.id);
      return { tipo: 'equipado', ponto: slot.dataset.invSlot, maos: slot.dataset.invSlot === 'maos' ? maos : [] };
    }
    const sup = e.target.closest('[data-inv-suporte]'); if (sup) return { tipo: 'suporte', recipiente: sup.dataset.invSuporte };
    return { tipo: 'organizar' };
  };
  const previa = e => {
    limpar(); if (!arraste) return;
    const dest = alvo(e), grid = e.target.closest('[data-inv-grid]'); if (!grid) return;
    const p = grid.querySelector('.inv-preview'), f = formato(arraste.item, arraste.girado);
    p.hidden = false; p.style.gridRow = `${dest.linha + 1}/span ${Math.max(1, f.linhas)}`; p.style.gridColumn = `${dest.coluna + 1}/span ${Math.max(1, f.colunas)}`;
    const erro = validarDestino([...sheet.actor.items, ...(arraste.item.actor?.uuid === sheet.actor.uuid ? [] : arraste.item.actor ? grupoDe([...arraste.item.actor.items], arraste.item.id) : [arraste.item])], arraste.item, dest, contextoRegras(sheet.actor));
    const sobre = e.target.closest('[data-inv-item]');
    let junta = false;
    if (sobre && arraste.item.actor?.uuid === sheet.actor.uuid) {
      try { planoJuntar(arraste.item, sheet.actor.items.get(sobre.dataset.invItem)); junta = true; } catch {}
    }
    p.classList.toggle('invalida', !!erro && !junta);
  };
  root.addEventListener('dragover', e => { e.preventDefault(); previa(e); });
  superficies.set(root, { sheet, alvo, previa, limpar });
  // Arraste por ponteiro: HTML5 bloqueia teclado/roda durante drag nativo em
  // alguns navegadores. Assim R e roda continuam disponíveis e a prévia pode
  // atravessar duas fichas abertas. O drop nativo abaixo atende compêndios.
  root.addEventListener('pointerdown', inicio => {
    const tile = inicio.target.closest('[data-inv-item]');
    if (!tile || inicio.button !== 0) return;
    const item = sheet.actor.items.get(tile.dataset.invItem);
    if (!item) return;
    let ativo = false, destino = null, eventoAlvo = null;
    const inicioClique = performance.now();
    const ac = new AbortController(), sinal = { signal: ac.signal };
    const atualizar = event => {
      if (!ativo && Math.hypot(event.clientX - inicio.clientX, event.clientY - inicio.clientY) < 5) return;
      if (!ativo) { ativo = true; arraste = { item, girado: !!localDe(item).girado }; tile.classList.add('inv-arrastando'); }
      const el = document.elementFromPoint(event.clientX, event.clientY);
      const superficie = el?.closest('[data-inventario]');
      const proxima = superficie ? superficies.get(superficie) : null;
      if (destino !== proxima) destino?.limpar();
      destino = proxima;
      eventoAlvo = { target: el, clientX: event.clientX, clientY: event.clientY };
      destino?.previa(eventoAlvo);
      event.preventDefault();
    };
    const girarPonteiro = event => {
      if (!ativo) return;
      if (event.type === 'keydown' && event.key === 'Escape') { event.preventDefault(); terminar(event); return; }
      if (event.type === 'keydown' && event.key.toLowerCase() !== 'r') return;
      event.preventDefault(); event.stopImmediatePropagation();
      arraste.girado = !arraste.girado;
      if (eventoAlvo) destino?.previa(eventoAlvo);
    };
    const terminar = event => {
      ac.abort(); tile.classList.remove('inv-arrastando'); destino?.limpar();
      if (!ativo) {
        if (event.type !== 'pointerup' || performance.now() - inicioClique >= 350) {
          suprimirClique = true; setTimeout(() => { suprimirClique = false; }, 0);
        }
        return;
      }
      suprimirClique = true; setTimeout(() => { suprimirClique = false; }, 0);
      if (event.type === 'pointerup' && destino && eventoAlvo) {
        const local = destino.alvo(eventoAlvo);
        const sobreId = eventoAlvo.target.closest('[data-inv-item]')?.dataset.invItem;
        const p = destino.sheet.actor.uuid === sheet.actor.uuid
          ? sobreId && sobreId !== item.id && limitePilha(item) > 1
            ? juntarPilhas(sheet.actor, item.id, sobreId)
            : moverItem(sheet.actor, item.id, local)
          : pedirTransferencia(sheet.actor, item.id, { destino: destino.sheet.actor, local });
        p.catch(err => ui.notifications.warn(err.message));
      }
      arraste = null;
    };
    document.addEventListener('pointermove', atualizar, { ...sinal, passive: false });
    document.addEventListener('pointerup', terminar, sinal);
    document.addEventListener('pointercancel', terminar, sinal);
    window.addEventListener('blur', terminar, sinal);
    document.addEventListener('keydown', girarPonteiro, { ...sinal, capture: true });
    document.addEventListener('wheel', girarPonteiro, { ...sinal, capture: true, passive: false });
  });
  root.addEventListener('dragstart', event => {
    if (event.target.closest('[data-inv-item]')) event.preventDefault();
  });
  root.addEventListener('drop', e => {
    e.preventDefault(); e.stopImmediatePropagation();
    const dest = alvo(e); limpar();
    let dados; try { dados = JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
    const executar = async () => {
      const item = dados.uuid ? await fromUuid(dados.uuid) : null;
      if (!item || item.documentName !== 'Item' || !fisico(item)) throw Error('Arraste um item físico.');
      if (item.actor?.uuid === sheet.actor.uuid) return moverItem(sheet.actor, item.id, dest);
      if (item.actor) return pedirTransferencia(item.actor, item.id, { destino: sheet.actor, local: dest });
      if (!sheet.actor.isOwner) throw Error('Sem permissão para adicionar itens.');
      const d = item.toObject(); delete d._id;
      const [novo] = await sheet.actor.createEmbeddedDocuments('Item', [d]);
      if (dest.tipo !== 'organizar') {
        try { await moverItem(sheet.actor, novo.id, dest); }
        catch (err) { ui.notifications.warn(`${err.message} Item preservado em Organizar.`); }
      }
    };
    executar().catch(err => ui.notifications.warn(err.message));
    arraste = null;
  }, { capture: true });
}
