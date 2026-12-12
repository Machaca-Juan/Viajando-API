const test=require('node:test');
const assert=require('node:assert/strict');
const {proponer}=require('../src/planificador');
test('omite precios desconocidos, respeta días y presupuesto y no repite paradas',()=>{
  const sitios=[null,0,200,300,900].map((precioCentimos,id)=>({id,categoriaId:id%2,precioCentimos}));
  const propuestas=proponer(sitios,2,450,[1]);
  assert.ok(propuestas.length);
  for(const p of propuestas){
    assert.ok(p.totalCentimos<=450);
    assert.equal(p.totalCentimos+p.saldoCentimos,450);
    assert.equal(new Set(p.paradas.map(x=>x.lugarId)).size,p.paradas.length);
    assert.ok(p.paradas.every(x=>x.dia>=1&&x.dia<=2&&x.lugarId!==0));
    assert.equal(p.subtotales.reduce((s,d)=>s+d.costoCentimos,0),p.totalCentimos);
  }
});
test('sin candidatos devuelve una lista vacía',()=>assert.deepEqual(proponer([],3,0),[]));
