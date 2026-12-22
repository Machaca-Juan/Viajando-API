const test=require('node:test');
const assert=require('node:assert/strict');
const {proponer}=require('../src/planificador');
const {calcularRecorrido}=require('../src/recorrido');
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

test('devuelve la geometría vial en latitud y longitud y consulta una sola vez por tramo repetido', async () => {
  const origen = { latitud: -15.84, longitud: -70.02, muellePuno: false };
  const destino = { latitud: -15.82, longitud: -69.97, muellePuno: true };
  const tramo = { origen, destino };
  const coordenadas = [[-70.02, -15.84], [-70.015, -15.842], [-70.012, -15.835]];
  let consultas = 0;
  const consultar = async (url, opciones) => {
    consultas++;
    const solicitud = JSON.parse(opciones.body);
    assert.match(url, /^https:\/\/routes\.googleapis\.com\//);
    assert.equal(solicitud.travelMode, 'DRIVE');
    assert.equal(solicitud.destination.address, 'Puerto de Puno, Puno, Perú');
    return { ok: true, json: async () => ({
      routes: [{ polyline: { geoJsonLinestring: { type: 'LineString', coordinates: coordenadas } } }],
    }) };
  };
  const resultado = await calcularRecorrido([tramo, tramo], 'clave-de-prueba', consultar);
  const esperado = { puntos: coordenadas.map(([lon, lat]) => [lat, lon]) };
  assert.deepEqual(resultado, [esperado, esperado]);
  assert.equal(consultas, 1);
});

test('deja un corte si no hay ruta o si Google ajusta una parada a una orilla lejana', async () => {
  const origen = { latitud: -15.84, longitud: -70.02, muellePuno: false };
  const destino = { latitud: -15.82, longitud: -69.97, muellePuno: false };
  const tramo = { origen, destino };
  const sinRuta = async () => ({ ok: true, json: async () => ({}) });
  const ajusteLejano = async () => ({ ok: true, json: async () => ({
    routes: [{ polyline: { geoJsonLinestring: { type: 'LineString', coordinates: [[-70.02, -15.84], [-70.01, -15.83]] } } }],
  }) });
  assert.deepEqual(await calcularRecorrido([tramo], 'clave-de-prueba', sinRuta), [{ puntos: [] }]);
  assert.deepEqual(await calcularRecorrido([tramo], 'clave-de-prueba', ajusteLejano), [{ puntos: [] }]);
  await assert.rejects(calcularRecorrido([tramo], '', sinRuta), { status: 503 });
});
