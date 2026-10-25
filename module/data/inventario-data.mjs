import { num, dec, str } from './campos.mjs';
import { PONTOS } from '../inventario-regras.mjs';
const f = foundry.data.fields;
export const camposPontos = () => new f.SchemaField(Object.fromEntries(Object.keys(PONTOS).map(k => [k, num(0)])));
export function campoInventario() {
  return new f.SchemaField({
    versao: num(0), linhas: num(0, { min: 0 }), colunas: num(0, { min: 0 }),
    rotacionavel: new f.BooleanField({ initial: true }), limitePilha: num(1, { min: 1 }), identidade: str(),
    pontos: new f.ArrayField(str()), vagas: num(1, { min: 1 }), mao: str('qualquer'),
    recipiente: new f.BooleanField(), suporte: new f.BooleanField(), arma: str(), armas: new f.ArrayField(str()), limiteArmas: num(1, { min: 1 }),
    forneceMunicao: new f.BooleanField(),
    escudo: new f.BooleanField(),
    internasLinhas: num(0, { min: 0 }), internasColunas: num(0, { min: 0 }), multiplicadorPeso: dec(1, { min: 0 }),
    local: new f.SchemaField({ tipo: str('organizar'), recipiente: str(), linha: num(0, { min: 0 }), coluna: num(0, { min: 0 }), girado: new f.BooleanField(), ponto: str(), maos: new f.ArrayField(num(0, { min: 0 })) }),
    empunhada: new f.ArrayField(num(0, { min: 0 })), legado: new f.ObjectField()
  });
}
export function campoInventarioAtor() {
  return new f.SchemaField({ linhas: num(2, { min: 1 }), colunas: num(2, { min: 1 }), pontos: camposPontos(), maosDireitas: num(0), maosEsquerdas: num(0) });
}
export class RecipienteData extends foundry.abstract.TypeDataModel {
  static defineSchema() { return { inventario: campoInventarioAtor(), notas: new f.HTMLField() }; }
}
