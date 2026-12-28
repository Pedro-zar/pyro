import test from 'node:test';
import assert from 'node:assert/strict';
import { migrarInventario, dividirPilha, reconciliarPilha, moverItem, empunharItem } from '../module/inventario.mjs';
import { PONTOS, presetItem, pesoTotal } from '../module/inventario-regras.mjs';
import { SYSTEM_ID } from '../module/sistema.mjs';
let contador = 0;
const clone = structuredClone;
globalThis.foundry = { utils: { deepClone: clone, randomID: () => String(++contador).padStart(16, '0') } };
globalThis.game = { settings: { get: (_id, chave) => PONTOS[chave.replace('inventarioPonto_', '')] } };
function aplicar(obj, chave, valor) {
  const partes=chave.split('.'),final=partes.pop();let pai=obj;
  for(const p of partes) pai=pai[p]??={};
  pai[final]=clone(valor);
}
class ItemMock {
  constructor(d, actor) { Object.assign(this,clone(d));this.id=d._id;this.actor=actor;this._source=clone(d); }
  toObject(){const {_id,name,type,system,effects,flags}=this;return clone({_id,name,type,system,effects,flags});}
  getFlag(scope,k){return this.flags?.[scope]?.[k];}
  async update(u){if(this.actor.falharUpdate){this.actor.falharUpdate=false;throw Error('falha update');}for(const [k,v]of Object.entries(u)){aplicar(this,k,v);aplicar(this._source,k,v);}return this;}
}
class Itens extends Map { [Symbol.iterator](){return this.values();} }
class ActorMock {
  constructor(dados){this.uuid=`Actor.${++contador}`;this.type='personagem';this.isOwner=true;this.system={maos:2,inventario:{linhas:2,colunas:2,pontos:{}}};this.flags={};this.items=new Itens(dados.map(d=>[d._id,new ItemMock(d,this)]));}
  getFlag(scope,k){return this.flags[scope]?.[k];}
  async setFlag(scope,k,v){this.flags[scope]??={};this.flags[scope][k]=clone(v);}
  async unsetFlag(scope,k){delete this.flags[scope][k];}
  async createEmbeddedDocuments(_type,ds){const result=[];for(const d of ds){if(this.items.has(d._id))throw Error('ID duplicado');const i=new ItemMock(d,this);this.items.set(i.id,i);result.push(i);}return result;}
  async updateEmbeddedDocuments(_type,ds){for(const {_id,...u}of ds)await this.items.get(_id).update(u);}
  async deleteEmbeddedDocuments(_type,ids){if(this.falharDelete){this.falharDelete=false;throw Error('falha delete');}for(const id of ids)this.items.delete(id);}
}
const antigo=(id,nome,quantidade)=>({_id:id,name:nome,type:nome==='Flechas'?'consumivel':'arma',system:{quantidade,peso:1,equipado:true},effects:[{name:'efeito preservado'}],flags:{custom:{valor:42}}});

test('mover sobre pilha compatível respeita limite e preserva sobra na origem', async () => {
 const d=antigo('a','Flechas',15);d.system.inventario={...presetItem(d),identidade:'flechas',linhas:1,colunas:1};
 const e=clone(d);e._id='b';e.system.quantidade=30;
 e.system.inventario.local={tipo:'grade',recipiente:'pessoal',linha:0,coluna:0};
 const actor=new ActorMock([d,e]);
 await moverItem(actor,'a',{tipo:'grade',recipiente:'pessoal',linha:0,coluna:0});
 assert.equal(actor.items.get('a').system.quantidade,5);
 assert.equal(actor.items.get('b').system.quantidade,40);
 assert.equal(actor.items.get('a').system.inventario.local.tipo,'organizar');
 await assert.rejects(moverItem(actor,'a',{tipo:'grade',recipiente:'pessoal',linha:0,coluna:0}),/cheia/);
 assert.equal(actor.items.get('a').system.quantidade,5);
});
test('união completa apaga origem e retoma falha na exclusão sem duplicar quantidade',async()=>{
 const d=antigo('a','Flechas',10);d.system.inventario={...presetItem(d),identidade:'flechas',linhas:1,colunas:1};
 const e=clone(d);e._id='b';e.system.quantidade=20;
 e.system.inventario.local={tipo:'grade',recipiente:'pessoal',linha:0,coluna:0};
 const a=new ActorMock([d,e]);a.falharDelete=true;
 await assert.rejects(moverItem(a,'a',{tipo:'grade',recipiente:'pessoal',linha:0,coluna:0}),/falha delete/);
 assert.equal(a.items.get('b').system.quantidade,30);
 const op=clone(a.getFlag(SYSTEM_ID,'inventarioPilhaPendente'));
 await reconciliarPilha(a);
 assert.equal(a.items.has('a'),false);assert.equal(a.items.get('b').system.quantidade,30);
 await a.setFlag(SYSTEM_ID,'inventarioPilhaPendente',op);
 await reconciliarPilha(a);
 assert.equal(a.items.size,1);assert.equal(a.items.get('b').system.quantidade,30);
});

test('migração preserva 41 flechas em duas pilhas e 3 armas individuais',async()=>{
 const a=new ActorMock([antigo('f','Flechas',41),antigo('e','Espada curta',3)]);
 await migrarInventario(a);
 assert.equal(a.items.size,5);assert.equal(pesoTotal([...a.items]),44);
 assert.equal(a.items.get('f').system.quantidade,40);assert.equal(a.items.get('e').system.quantidade,1);
 for(const i of a.items){assert.equal(i.system.inventario.local.tipo,'organizar');assert.equal(i.effects[0].name,'efeito preservado');assert.equal(i.flags.custom.valor,42);}
 const ids=[...a.items.keys()];await migrarInventario(a);assert.deepEqual([...a.items.keys()],ids);
 assert.equal(a.getFlag(SYSTEM_ID,'inventarioBackupV1').itens[0].system.quantidade,41);
});
test('migração retoma após fragmentos criados sem duplicação',async()=>{
 const a=new ActorMock([antigo('e','Espada curta',3)]);a.falharUpdate=true;
 await assert.rejects(migrarInventario(a));assert.equal(a.items.size,3);
 await migrarInventario(a);assert.equal(a.items.size,3);assert.equal(pesoTotal([...a.items]),3);
});
test('novo item legado pode ser migrado depois de um backup anterior',async()=>{
 const a=new ActorMock([antigo('e','Espada curta',1)]);await migrarInventario(a);
 await a.createEmbeddedDocuments('Item',[antigo('f','Flechas',41)]);await migrarInventario(a);
 assert.equal(a.items.size,3);assert.equal(a.items.get('f').system.inventario.versao,1);
});
test('divisão interrompida é reconciliada conservando quantidade',async()=>{
 const d=antigo('f','Flechas',40);d.system.inventario=presetItem(d);const a=new ActorMock([d]);a.falharUpdate=true;
 await assert.rejects(dividirPilha(a,'f',12));assert.equal(a.items.size,2);
 await reconciliarPilha(a);assert.equal([...a.items].reduce((n,i)=>n+i.system.quantidade,0),40);
 await reconciliarPilha(a);assert.equal([...a.items].reduce((n,i)=>n+i.system.quantidade,0),40);
});
test('mover inválido mantém origem; empunhar não altera posição',async()=>{
 const d=antigo('e','Espada curta',1);d.system.inventario=presetItem(d);d.system.maos=1;
 const a=new ActorMock([d]);const antes=clone(a.items.get('e').system.inventario.local);
 await assert.rejects(moverItem(a,'e',{tipo:'grade',recipiente:'pessoal',linha:0,coluna:0,girado:false}),/ultrapassa/);
 assert.deepEqual(a.items.get('e').system.inventario.local,antes);
 await empunharItem(a,'e',[0]);assert.deepEqual(a.items.get('e').system.inventario.local,antes);
 await moverItem(a,'e',{tipo:'separado'});assert.deepEqual(a.items.get('e').system.inventario.empunhada,[]);
});
test('dividir pilha: meio e um quarto só no artefato; o resto é inteiro',async()=>{
 const pedra=antigo('p','Pedra Espiritual',2);pedra.type='equipamento';pedra.system.categoria='artefato';
 pedra.system.inventario={...presetItem(pedra),linhas:1,colunas:1,limitePilha:30};
 const flecha=antigo('f','Flechas',10);flecha.system.inventario=presetItem(flecha);
 const a=new ActorMock([pedra,flecha]);
 await dividirPilha(a,'p',0.5);
 assert.deepEqual([...a.items].filter(i=>i.name==='Pedra Espiritual').map(i=>i.system.quantidade).sort(),[0.5,1.5]);
 await assert.rejects(dividirPilha(a,'p',0.3));
 await assert.rejects(dividirPilha(a,'f',0.5));
 await dividirPilha(a,'f',4);
 assert.deepEqual([...a.items].filter(i=>i.name==='Flechas').map(i=>i.system.quantidade).sort(),[4,6]);
});
