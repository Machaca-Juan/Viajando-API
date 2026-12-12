const {T,endpoint,fail,limit,pageFields,audit}=require('../http');
const {rows,transaction}=require('../db');
const ADMIN='ADMINISTRADOR', RESPONSABLE='RESPONSABLE_NEGOCIO';
const tipos=T.enum('ATRACTIVO','NEGOCIO');
const estados=T.enum('PENDIENTE','PUBLICADO','RECHAZADO');
const base={
  nombre:T.text(140),categoriaId:T.int(),descripcion:T.text(2000),
  direccion:T.text(200),zona:T.text(100),latitud:T.num(-90,90),longitud:T.num(-180,180),
  precioCentimos:T.nullable(T.int(0)),unidadPrecio:T.nullable(T.enum('PERSONA','NOCHE','CONSUMO','ENTRADA')),
  horario:T.nullable(T.text(200)),contacto:T.nullable(T.text(150)),fotoUrl:T.nullable({type:'string',format:'uri',maxLength:800})
};
const requeridos=['nombre','categoriaId','descripcion','direccion','zona','latitud','longitud'];
const bodyLugar=T.obj(base,requeridos);
const bodyNegocio=T.obj({...base,horario:T.text(200),contacto:T.text(150)},[...requeridos,'horario','contacto']);
function datos(b) {
  if ((b.precioCentimos!=null)!==(b.unidadPrecio!=null)) fail(400,'Precio y unidad deben ir juntos.');
  return Object.keys(base).map(k=>b[k]??null);
}
const campos=Object.keys(base);
const selectLugar=`SELECT l.*, c.nombre AS categoria,
  (SELECT ROUND(AVG(r.puntuacion),1) FROM resenas r WHERE r.lugarId=l.id AND r.visible=1) AS promedio,
  (SELECT COUNT(*) FROM resenas r WHERE r.lugarId=l.id AND r.visible=1) AS totalResenas
  FROM lugares l JOIN categorias c ON c.id=l.categoriaId`;
async function uno(id,soloPublicado=true,db) {
  const [l]=await rows(selectLugar+' WHERE l.id=?'+(soloPublicado?" AND l.estado='PUBLICADO'":''),[id],db);
  if(!l) fail(404,'Lugar no encontrado.');
  return l;
}
async function crear(tipo,b,dueno,actor) {
  return transaction(async db=>{
    if(dueno!=null){
      const [actual]=await rows('SELECT rol FROM usuarios WHERE id=? FOR UPDATE',[dueno],db);
      if(actual?.rol!==RESPONSABLE) fail(403,'La cuenta requiere el rol de responsable.');
    }
    const result=await rows('INSERT INTO lugares(tipo,responsableId,'+campos.join(',')+') VALUES(?,?,'+campos.map(()=>'?').join(',')+')',
      [tipo,dueno,...datos(b)],db);
    await audit(db,actor,'CREAR_'+tipo,result.insertId);
    return uno(result.insertId,false,db);
  });
}
async function editar(tipo,id,b,actor,propio) {
  return transaction(async db=>{
    const [l]=await rows('SELECT id,responsableId,tipo FROM lugares WHERE id=? FOR UPDATE',[id],db);
    if(!l || l.tipo!==tipo || (propio && l.responsableId!==actor)) fail(404,'Lugar no disponible para esta cuenta.');
    await rows('UPDATE lugares SET '+campos.map(k=>k+'=?').join(',')+",estado='PENDIENTE' WHERE id=?",[...datos(b),id],db);
    await audit(db,actor,'EDITAR_'+tipo,id);
    return uno(id,false,db);
  });
}

endpoint('get','/categorias','Listar categorías',{},()=>rows('SELECT id,nombre FROM categorias ORDER BY nombre'));
endpoint('get','/lugares','Buscar catálogo y marcadores publicados',{query:{...pageFields,q:T.text(140),tipo:tipos,
  categoriaId:T.int(),zona:T.text(100),sur:T.num(-90,90),norte:T.num(-90,90),oeste:T.num(-180,180),este:T.num(-180,180)}},({filtros:q})=>{
  const cond=["l.estado='PUBLICADO'"],args=[];
  for(const k of ['tipo','categoriaId','zona']) if(q[k]!==undefined){cond.push('l.'+k+'=?');args.push(q[k]);}
  if(q.q){cond.push('LOCATE(?,l.nombre)>0');args.push(q.q);}
  const box=[q.sur,q.norte,q.oeste,q.este];
  if(box.some(v=>v!==undefined)){
    if(box.some(v=>v===undefined)||q.sur>q.norte||q.oeste>q.este) fail(400,'Indica un rectángulo válido (sur,norte,oeste,este).');
    cond.push('l.latitud BETWEEN ? AND ? AND l.longitud BETWEEN ? AND ?');args.push(...box);
  }
  return rows(selectLugar+' WHERE '+cond.join(' AND ')+' ORDER BY l.nombre,l.id'+limit(q),args);
});
endpoint('get','/lugares/:id','Ficha pública del lugar',{},({params})=>uno(params.id));
endpoint('get','/me/negocios','Mis negocios y su estado',{auth:RESPONSABLE,query:pageFields},({user,filtros})=>
  rows(selectLugar+" WHERE l.tipo='NEGOCIO' AND l.responsableId=? ORDER BY l.nombre,l.id"+limit(filtros),[user.id]));
endpoint('get','/me/negocios/:id','Leer ficha propia para editar',{auth:RESPONSABLE},async({user,params})=>{
  const [negocio]=await rows(selectLugar+" WHERE l.tipo='NEGOCIO' AND l.id=? AND l.responsableId=?",[params.id,user.id]);
  if(!negocio) fail(404,'Negocio no disponible para esta cuenta.');
  return negocio;
});
endpoint('post','/me/negocios','Crear negocio propio pendiente de publicación',{auth:RESPONSABLE,body:bodyNegocio,status:201},
 ({user,body})=>crear('NEGOCIO',body,user.id,user.id));
endpoint('put','/me/negocios/:id','Reemplazar ficha propia y enviarla a revisión',{auth:RESPONSABLE,body:bodyNegocio},
 ({user,body,params})=>editar('NEGOCIO',params.id,body,user.id,true));

endpoint('get','/admin/usuarios','Consultar usuarios y roles',{auth:ADMIN,query:pageFields},({filtros})=>
 rows('SELECT id,nombre,correo,rol FROM usuarios ORDER BY nombre,id'+limit(filtros)));
endpoint('patch','/admin/usuarios/:id/rol','Asignar o retirar responsabilidad',{auth:ADMIN,body:T.obj({rol:T.enum('USUARIO','RESPONSABLE_NEGOCIO')})},
 async({user,params,body})=>transaction(async db=>{
  const [u]=await rows('SELECT id,rol FROM usuarios WHERE id=? FOR UPDATE',[params.id],db);
  if(!u) fail(404,'Usuario no encontrado.');
  if(u.rol===ADMIN) fail(409,'La cuenta administrativa se gestiona mediante el comando admin.');
  if(body.rol==='USUARIO'){
    const propios=await rows('SELECT id FROM lugares WHERE responsableId=? LIMIT 1',[params.id],db);
    if(propios.length) fail(409,'El responsable todavía tiene negocios asignados.');
  }
  await rows('UPDATE usuarios SET rol=? WHERE id=?',[body.rol,params.id],db);
  await audit(db,user.id,'ROL_'+body.rol,params.id);
  return {id:params.id,rol:body.rol};
}));
endpoint('get','/admin/solicitudes','Consultar solicitudes',{auth:ADMIN,query:pageFields},({filtros})=>
 rows('SELECT s.*,u.nombre,u.correo FROM solicitudes s JOIN usuarios u ON u.id=s.usuarioId ORDER BY s.id DESC'+limit(filtros)));
endpoint('patch','/admin/solicitudes/:id','Resolver solicitud y asignar rol',{auth:ADMIN,body:T.obj({estado:T.enum('APROBADA','RECHAZADA')})},
 async({params,user,body})=>transaction(async db=>{
  const [s]=await rows('SELECT * FROM solicitudes WHERE id=? FOR UPDATE',[params.id],db);
  if(!s) fail(404,'Solicitud no encontrada.');
  if(s.estado!=='PENDIENTE') fail(409,'La solicitud ya fue resuelta.');
  if(body.estado==='APROBADA'){
    const result=await rows("UPDATE usuarios SET rol='RESPONSABLE_NEGOCIO' WHERE id=? AND rol='USUARIO'",[s.usuarioId],db);
    if(!result.affectedRows) fail(409,'La cuenta ya cambió de rol.');
  }
  await rows('UPDATE solicitudes SET estado=? WHERE id=?',[body.estado,params.id],db);
  await audit(db,user.id,'SOLICITUD_'+body.estado,params.id);
  return {id:params.id,estado:body.estado};
}));
endpoint('post','/admin/categorias','Crear categoría',{auth:ADMIN,status:201,body:T.obj({nombre:T.text(80)})},
 async({user,body})=>transaction(async db=>{
  const r=await rows('INSERT INTO categorias(nombre) VALUES(?)',[body.nombre],db);
  await audit(db,user.id,'CREAR_CATEGORIA',r.insertId);return {id:r.insertId,...body};
}));
endpoint('put','/admin/categorias/:id','Renombrar categoría',{auth:ADMIN,body:T.obj({nombre:T.text(80)})},
 async({user,body,params})=>transaction(async db=>{
  const r=await rows('UPDATE categorias SET nombre=? WHERE id=?',[body.nombre,params.id],db);
  if(!r.affectedRows) fail(404,'Categoría no encontrada.');
  await audit(db,user.id,'EDITAR_CATEGORIA',params.id);return {id:params.id,...body};
}));
endpoint('get','/admin/lugares','Catálogo para revisión',{auth:ADMIN,query:{...pageFields,estado:estados}},({filtros:q})=>
 rows(selectLugar+(q.estado?' WHERE l.estado=?':'')+' ORDER BY l.id DESC'+limit(q),q.estado?[q.estado]:[]));
endpoint('post','/admin/atractivos','Crear ficha de atractivo',{auth:ADMIN,status:201,body:bodyLugar},
 ({user,body})=>crear('ATRACTIVO',body,null,user.id));
endpoint('put','/admin/atractivos/:id','Editar atractivo',{auth:ADMIN,body:bodyLugar},
 ({user,body,params})=>editar('ATRACTIVO',params.id,body,user.id,false));
endpoint('patch','/admin/lugares/:id/publicacion','Publicar, retirar o rechazar ficha',{auth:ADMIN,body:T.obj({estado:estados})},
 async({user,body,params})=>transaction(async db=>{
  const r=await rows('UPDATE lugares SET estado=? WHERE id=?',[body.estado,params.id],db);
  if(!r.affectedRows) fail(404,'Lugar no encontrado.');
  await audit(db,user.id,'LUGAR_'+body.estado,params.id);return {id:params.id,estado:body.estado};
}));
endpoint('get','/admin/auditoria','Cambios administrativos y de fichas',{auth:ADMIN,query:pageFields},({filtros})=>
 rows('SELECT * FROM auditoria ORDER BY id DESC'+limit(filtros)));
module.exports={uno,selectLugar,ADMIN};
