const {T,endpoint,fail,limit,pageFields}=require('../http');
const {rows,transaction}=require('../db');
const {proponer}=require('../planificador');
const {calcularRecorrido,MAXIMO_TRAMOS}=require('../recorrido');
const settings={fechaInicio:T.date,dias:T.int(1,30),presupuestoCentimos:T.int(0)};
const parada=T.obj({dia:T.int(1,30),lugarId:T.int()});
const plan=T.obj({nombre:T.text(140),...settings,paradas:T.arr(parada,90)});
const puntoRuta=T.obj({latitud:T.num(-85,85),longitud:T.num(-180,180),muellePuno:T.bool()});
const tramoRuta=T.obj({origen:puntoRuta,destino:puntoRuta});

endpoint('post','/itinerarios/recorrido','Trazar tramos por la red vial de Google Maps',{auth:true,
 body:T.obj({tramos:T.arr(tramoRuta,MAXIMO_TRAMOS)})},({body})=>calcularRecorrido(body.tramos));

async function detalle(id,usuarioId,db) {
  const [p]=await rows('SELECT id,nombre,fechaInicio,dias,presupuestoCentimos FROM itinerarios WHERE id=? AND usuarioId=?',[id,usuarioId],db);
  if(!p) fail(404,'Itinerario no encontrado.');
  p.paradas=await rows('SELECT dia,orden,lugarId,nombre,latitud,longitud,costoCentimos FROM paradas WHERE itinerarioId=? ORDER BY dia,orden',[id],db);
  p.totalConocidoCentimos=p.paradas.reduce((s,x)=>s+(x.costoCentimos??0),0);
  p.preciosPendientes=p.paradas.filter(x=>x.costoCentimos==null).length;
  return p;
}
async function guardar(b,usuarioId,id) {
  if(b.paradas.some(p=>p.dia>b.dias)) fail(400,'Una parada cae fuera del viaje.');
  return transaction(async db=>{
    if(id){
      const [prev]=await rows('SELECT id FROM itinerarios WHERE id=? AND usuarioId=? FOR UPDATE',[id,usuarioId],db);
      if(!prev) fail(404,'Itinerario no encontrado.');
      await rows('UPDATE itinerarios SET nombre=?,fechaInicio=?,dias=?,presupuestoCentimos=? WHERE id=?',
        [b.nombre,b.fechaInicio,b.dias,b.presupuestoCentimos,id],db);
      await rows('DELETE FROM paradas WHERE itinerarioId=?',[id],db);
    }else{
      const r=await rows('INSERT INTO itinerarios(usuarioId,nombre,fechaInicio,dias,presupuestoCentimos) VALUES(?,?,?,?,?)',
        [usuarioId,b.nombre,b.fechaInicio,b.dias,b.presupuestoCentimos],db);
      id=r.insertId;
    }
    const ids=[...new Set(b.paradas.map(p=>p.lugarId))].sort((a,c)=>a-c);
    const lugares=new Map();
    if(ids.length){
      const encontrados=await rows("SELECT id,nombre,latitud,longitud,precioCentimos FROM lugares WHERE estado='PUBLICADO' AND id IN ("+ids.map(()=>'?').join(',')+') FOR SHARE',ids,db);
      if(encontrados.length!==ids.length) fail(400,'Usa lugares publicados y existentes.');
      encontrados.forEach(l=>lugares.set(l.id,l));
    }
    const ordenes=new Map();
    for(const p of b.paradas){
      const orden=(ordenes.get(p.dia)||0)+1;
      ordenes.set(p.dia,orden);
      const l=lugares.get(p.lugarId);
      await rows('INSERT INTO paradas(itinerarioId,dia,orden,lugarId,costoCentimos,nombre,latitud,longitud) VALUES(?,?,?,?,?,?,?,?)',
        [id,p.dia,orden,l.id,l.precioCentimos,l.nombre,l.latitud,l.longitud],db);
    }
    return detalle(id,usuarioId,db);
  });
}
endpoint('post','/itinerarios/propuestas','Sugerir hasta dos planes sin guardarlos',{auth:true,
 body:T.obj({...settings,categorias:T.arr(T.int(),20)},Object.keys(settings))},async({body:b})=>{
  const lugares=await rows("SELECT id,nombre,categoriaId,latitud,longitud,precioCentimos FROM lugares WHERE estado='PUBLICADO' AND precioCentimos IS NOT NULL AND precioCentimos<=? ORDER BY id",[b.presupuestoCentimos]);
  return {fechaInicio:b.fechaInicio,dias:b.dias,presupuestoCentimos:b.presupuestoCentimos,opciones:proponer(lugares,b.dias,b.presupuestoCentimos,b.categorias)};
});
endpoint('get','/itinerarios','Mis itinerarios',{auth:true,query:pageFields},({user,filtros})=>
 rows('SELECT id,nombre,fechaInicio,dias,presupuestoCentimos FROM itinerarios WHERE usuarioId=? ORDER BY fechaInicio DESC,id DESC'+limit(filtros),[user.id]));
endpoint('post','/itinerarios','Guardar un itinerario y sus paradas',{auth:true,status:201,body:plan},({body,user})=>guardar(body,user.id,null));
endpoint('get','/itinerarios/:id','Agenda y coordenadas ordenadas por día',{auth:true},({params,user})=>
 transaction(db=>detalle(params.id,user.id,db)));
endpoint('put','/itinerarios/:id','Reemplazar el plan y reordenar paradas',{auth:true,body:plan},({params,body,user})=>guardar(body,user.id,params.id));
endpoint('delete','/itinerarios/:id','Eliminar mi itinerario',{auth:true,status:204},async({params,user})=>{
  const r=await rows('DELETE FROM itinerarios WHERE id=? AND usuarioId=?',[params.id,user.id]);
  if(!r.affectedRows) fail(404,'Itinerario no encontrado.');
});
