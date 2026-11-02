import test from 'node:test';
import assert from 'node:assert/strict';
import { cabe, validarDestino, pesoTotal, capacidadeCarga, capacidades, equipado, carregado, grupoDe, planoJuntar, presetItem, PONTOS } from '../module/inventario-regras.mjs';
import { concluirTransferencia } from '../module/inventario-transferencia.mjs';
const item = (id, inv = {}, s = {}) => ({ id, _id: id, name: 'Flechas', type: 'consumivel', system: { peso: 1, quantidade: 1, inventario: { ...presetItem({ name: 'Flechas', type: 'consumivel' }), identidade: 'flechas', ...inv }, ...s } });
const grade = (recipiente = 'pessoal', linha = 0, coluna = 0, girado = false) => ({ tipo: 'grade', recipiente, linha, coluna, girado });
const bolsa = (id, inv = {}) => item(id, { recipiente: true, limitePilha: 1, internasLinhas: 3, internasColunas: 2, local: { tipo: 'equipado', ponto: 'cintura' }, pontos: ['cintura'], ...inv });

test('retângulos cabem somente por orientação e limites', () => {
  const espada = item('a', { linhas: 1, colunas: 3 });
  assert.match(cabe([], espada, grade(), { linhas: 3, colunas: 2 }), /ultrapassa/);
  assert.equal(cabe([], espada, grade('pessoal', 0, 0, true), { linhas: 3, colunas: 2 }), null);
  espada.system.inventario.colunas = 4;
  for (const girado of [false, true]) assert.match(cabe([], espada, grade('pessoal', 0, 0, girado), { linhas: 3, colunas: 3 }), /ultrapassa/);
});
test('sobreposição é rejeitada e rotação é sempre permitida', () => {
  const a = item('a', { local: grade() }), b = item('b');
  assert.match(cabe([a], b, grade(), { linhas: 3, colunas: 3 }), /ocupado/);
  assert.equal(cabe([a], b, grade('outro'), { linhas: 3, colunas: 3 }), null);
  b.system.inventario.rotacionavel = false;
  assert.equal(cabe([], b, grade('pessoal', 0, 0, true), { linhas: 3, colunas: 3 }), null);
});
test('formato zero usa mínimo 1×1; coordenadas fracionárias não entram em grades', () => {
  assert.equal(cabe([], item('a', { linhas: 0, colunas: 0 }), grade(), { linhas: 1, colunas: 1 }), null);
  assert.match(cabe([], item('a'), grade('pessoal', .5), { linhas: 3, colunas: 3 }), /ultrapassa/);
});
test('recipiente cheio não entra em outro; vazio não abre espaço interno guardado', () => {
  const a = bolsa('a'), b = bolsa('b'), c = item('c', { local: grade('a') });
  assert.match(validarDestino([a,b,c], a, grade('b')), /Esvazie/);
  assert.equal(validarDestino([a,b], a, grade('b')), null);
  a.system.inventario.local = grade('b');
  assert.match(validarDestino([a,b,c], c, grade('a')), /Equipe/);
});
test('ciclos são rejeitados', () => {
  const a = bolsa('a'), b = bolsa('b', { local: grade('a') });
  assert.match(validarDestino([a,b], a, grade('b')), /ciclo/);
  a.system.inventario.local = grade('b');
  assert.throws(() => grupoDe([a,b], 'a'), /circular/);
});
test('vagas de cintura respeitam capacidade e compatibilidade', () => {
  const a = bolsa('a'), b = bolsa('b'), c = bolsa('c');
  assert.match(validarDestino([a,b,c], c, { tipo:'equipado', ponto:'cintura' }), /espaços/);
  assert.match(validarDestino([c], c, { tipo:'equipado', ponto:'cabeca' }), /não pode/);
});
test('luvas direita, esquerda e pares ocupam mãos distintas das empunhadas', () => {
  const a = item('a', { pontos:['maos'], mao:'direita', local:{tipo:'equipado', ponto:'maos', maos:[0]}, limitePilha:1 });
  const b = item('b', { pontos:['maos'], mao:'direita', limitePilha:1 });
  assert.match(validarDestino([a,b], b, {tipo:'equipado',ponto:'maos',maos:[0]}), /já possui/);
  assert.match(validarDestino([b], b, {tipo:'equipado',ponto:'maos',maos:[1]}), /mão indicada/);
  b.system.inventario.mao='qualquer'; b.system.inventario.vagas=2;
  assert.equal(validarDestino([b], b, {tipo:'equipado',ponto:'maos',maos:[0,1]}),null);
});
test('capacidades somam mundo, ator e caminho racial', () => {
  assert.equal(capacidades({system:{inventario:{pontos:{cintura:1}}},items:[{type:'caminho',system:{ehRacial:true,pontosInventario:{cintura:2}}}]},PONTOS).cintura,5);
});
test('bainha aceita só arma vinculada e permanece ocupada ao empunhar', () => {
  const bainha=bolsa('b',{suporte:true,recipiente:false,arma:'a'});
  const a=item('a',{local:{tipo:'suporte',recipiente:'b'},empunhada:[0]});a.type='arma';
  assert.equal(validarDestino([a,bainha],a,local(a)),null);
  const c=item('c');c.type='arma';
  assert.match(validarDestino([a,bainha,c],c,{tipo:'suporte',recipiente:'b'}),/vinculada/);
  assert.equal(pesoTotal([a,bainha]),2);
  assert.match(validarDestino([a,bainha],bainha,grade()),/Esvazie/);
});
function local(i){return i.system.inventario.local;}
test('peso unitário, duas casas e multiplicadores só no conteúdo', () => {
  const b=bolsa('b',{multiplicadorPeso:.5});
  const f=item('f',{local:grade('b')},{peso:.05,quantidade:40});
  assert.equal(pesoTotal([b,f]),2);
  b.system.inventario.multiplicadorPeso=0;assert.equal(pesoTotal([b,f]),1);
  f.system.inventario.local={tipo:'organizar'};assert.equal(pesoTotal([b,f]),3);
});
test('separar recipiente exclui todo conteúdo e benefícios', () => {
  const b=bolsa('b',{local:{tipo:'separado'}}),f=item('f',{local:grade('b')},{municao:true});
  assert.equal(carregado(f,[b,f]),false);assert.equal(pesoTotal([b,f]),0);assert.equal(equipado(f,[b,f]),false);
  b.system.inventario.local={tipo:'equipado',ponto:'costas'};assert.equal(carregado(f,[b,f]),true);assert.equal(equipado(f,[b,f]),false);
});
test('carga usa tamanho exato e preserva frações', () => {
  for(const [t,l,m] of [['minusculo',.25,.25],['pequenino',.5,.5],['pequeno',1,1],['medio',1,2],['grande',3,6],['gigante',7,14],['massivo',9,18],['massivo',12,24],['colossal',32,64]]) assert.equal(capacidadeCarga(11,t,l),11*m);
});
test('pilhas compatíveis se juntam sem exceder limite nem perder sobra', () => {
  const a=item('a',{}, {quantidade:10}),b=item('b',{}, {quantidade:35});
  assert.deepEqual(planoJuntar(a,b),{origem:5,destino:40});
  assert.equal(a.system.quantidade,10);assert.equal(b.system.quantidade,35);
});
test('nome igual não funde identidades, venenos ou efeitos diferentes', () => {
  const a=item('a'),b=item('b',{identidade:'outras'});assert.throws(()=>planoJuntar(a,b),/compatíveis/);
  b.system.inventario.identidade='flechas';b.system.formula='1d6';assert.throws(()=>planoJuntar(a,b),/compatíveis/);
  delete b.system.formula;b.effects=[{name:'Veneno'}];assert.throws(()=>planoJuntar(a,b),/compatíveis/);
});
test('recipientes nunca se fundem',()=>assert.throws(()=>planoJuntar(bolsa('a'),bolsa('b')),/compatíveis/));
test('pilhas vazias não ocupam grade',()=>assert.equal(cabe([item('a',{local:grade()},{quantidade:0})],item('b'),grade(),{linhas:2,colunas:2}),null));

for(const etapa of ['criar','conferir','excluir','liberar']) test(`transferência recupera falha em ${etapa} sem perda nem duplicação`, async()=>{
  const op={estado:'preparada'},origem=new Set(['a','b']),destino=new Set();let falhar=true;
  const erro=k=>{if(falhar&&k===etapa){falhar=false;throw Error('Falha simulada');}};
  const api={bloquear:async()=>{},criarFaltantes:async()=>{destino.add('a');erro('criar');destino.add('b');},conferirDestino:async()=>{erro('conferir');assert.equal(destino.size,2);},salvar:async()=>{},excluirOrigem:async()=>{assert.equal(destino.size,2);origem.delete('a');erro('excluir');origem.delete('b');},liberarDestino:async()=>erro('liberar')};
  await assert.rejects(concluirTransferencia(op,api));
  assert.ok([...new Set([...origem,...destino])].length===2);
  await concluirTransferencia(op,api);assert.equal(origem.size,0);assert.equal(destino.size,2);assert.equal(op.estado,'concluida');
  await concluirTransferencia(op,api);assert.equal(destino.size,2);
});
