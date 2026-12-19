const {T,endpoint,fail,limit,pageFields,audit}=require('../http');
const {rows,transaction}=require('../db');
const {camposFoto,procesarFoto,guardarFoto}=require('../fotos');
const {ubigeoProvincia,ubigeoDistrito,ubicacionFicha}=require('../ubicaciones');
const {bodyGuia,leerGuia,guardarGuia,consultarGuiaAdmin,actualizarGuia}=require('../guiasAtractivos');
const {borradorAprobado}=require('../borradoresNegocio');
const ADMIN='ADMINISTRADOR', RESPONSABLE='RESPONSABLE_NEGOCIO';
const tipos=T.enum('ATRACTIVO','NEGOCIO');
const grupos={LUGARES:'ATRACTIVO',OFERTAS:'NEGOCIO'};
const grupoCategoria=T.enum(...Object.keys(grupos));
const tablasCategorias={LUGARES:'categorias_lugares',OFERTAS:'categorias_ofertas'};
const subtiposLugar=['ATRACTIVO_TURISTICO','FESTIVIDAD','EVENTO_CULTURAL'];
const subtiposOferta=['SERVICIO','BIEN'];
const filtrosCatalogo={grupo:grupoCategoria,subtipo:T.enum(...subtiposLugar,...subtiposOferta)};
const unidades={BIEN:['UNIDAD','PAQUETE','KILO'],SERVICIO:['PERSONA','NOCHE','CONSUMO','ENTRADA','HORA','VIAJE','SERVICIO']};
const modalidades={BIEN:['RECOJO','ENVIO','RECOJO_Y_ENVIO'],SERVICIO:['CON_RESERVA','SIN_RESERVA']};
const estados=T.enum('PENDIENTE','PUBLICADO','RECHAZADO');
const base={
  nombre:T.text(140),categoriaId:T.int(),descripcion:T.text(2000),
  direccion:T.text(200),zona:T.nullable(T.text(100)),latitud:T.num(-90,90),longitud:T.num(-180,180),
  precioCentimos:T.nullable(T.int(0)),unidadPrecio:T.nullable(T.enum(...unidades.SERVICIO,...unidades.BIEN)),
  horario:T.nullable(T.text(200)),contacto:T.nullable(T.text(150)),fotoUrl:T.nullable({type:'string',format:'uri',maxLength:800})
};
const requeridos=['nombre','categoriaId','descripcion','direccion','latitud','longitud'];
const camposLugar={
  ...base,...camposFoto,distritoUbigeo:ubigeoDistrito,subtipo:T.enum(...subtiposLugar),fechaInicio:T.nullable(T.date),fechaFin:T.nullable(T.date),
  guia:{...bodyGuia,description:"Si se incluye, reemplaza la guía completa. Un objeto vacío la retira."}
};
const bodyLugar=T.obj(camposLugar,requeridos);
const bodyPropuesta=T.obj({...camposLugar,mostrarCredito:T.bool()},requeridos);
const bodyNegocio=T.obj({
  ...base,...camposFoto,distritoUbigeo:ubigeoDistrito,subtipo:T.enum(...subtiposOferta),contacto:T.text(150),
  modalidad:T.nullable(T.enum(...modalidades.BIEN,...modalidades.SERVICIO)),
  categoriaPersonalizada:T.nullable(T.text(80))
},[...requeridos,'contacto']);
const bodyPublicacion=T.obj({estado:estados,motivoRechazo:T.text(500,5)},['estado']);
function datos(b) {
  if ((b.precioCentimos!=null)!==(b.unidadPrecio!=null)) fail(400,'Precio y unidad deben ir juntos.');
  return campos.map(k=>b[k]??null);
}
const campos=[...Object.keys(base),'distritoUbigeo'];
const promedioSQL="(SELECT ROUND(AVG(r.puntuacion),1) FROM resenas r WHERE r.lugarId=l.id AND r.visible=1)";
const filtrosAvanzados={
  provinciaUbigeo:ubigeoProvincia,distritoUbigeo:ubigeoDistrito,
  precioMinCentimos:T.int(0),precioMaxCentimos:T.int(0),unidadPrecio:base.unidadPrecio,
  puntuacionMinima:T.int(1,5),fechaDesde:T.date,fechaHasta:T.date,
};
const subtipoLugarSQL="CASE WHEN l.subtipo='EVENTO_CULTURAL' THEN 'FESTIVIDAD' WHEN l.subtipo IS NOT NULL THEN l.subtipo WHEN l.tipo='NEGOCIO' THEN 'SERVICIO' ELSE 'ATRACTIVO_TURISTICO' END";
function seleccionLugar(incluirMotivo = false) {
  return `SELECT l.id,l.tipo,l.responsableId,l.estado,${campos.map(campo=>`l.${campo}`).join(',')},
  CASE l.tipo WHEN 'NEGOCIO' THEN 'OFERTAS' ELSE 'LUGARES' END AS grupo,
  ${subtipoLugarSQL} AS subtipo,l.fechaInicio,l.fechaFin,l.modalidad,
  d.nombre AS distrito,p.ubigeo AS provinciaUbigeo,p.nombre AS provincia,
  (foto.lugarId IS NOT NULL) AS tieneFotoAdjunta,
  CASE WHEN foto.lugarId IS NOT NULL AND l.estado='PUBLICADO' THEN CONCAT('/api/v1/lugares/',l.id,'/foto') END AS fotoRuta,
  CASE WHEN l.tipo='ATRACTIVO' AND l.propuestoPorId IS NULL THEN 'Equipo Viajando'
       WHEN l.mostrarCredito=1 THEN proponente.nombre END AS propuestoPor,
  ${incluirMotivo ? 'l.motivoRechazo,l.propuestoPorId,proponente.nombre AS nombreProponente,l.mostrarCredito,' : ''}
  COALESCE(l.categoriaPersonalizada,cl.nombre,co.nombre,c.nombre) AS categoria,l.categoriaPersonalizada,
  ${promedioSQL} AS promedio,
  (SELECT COUNT(*) FROM resenas r WHERE r.lugarId=l.id AND r.visible=1) AS totalResenas
  FROM lugares l JOIN categorias c ON c.id=l.categoriaId
  LEFT JOIN categorias_lugares cl ON l.tipo='ATRACTIVO' AND cl.categoriaId=c.id
  LEFT JOIN categorias_ofertas co ON l.tipo='NEGOCIO' AND co.categoriaId=c.id
  LEFT JOIN distritos d ON d.ubigeo=l.distritoUbigeo
  LEFT JOIN provincias p ON p.ubigeo=d.provinciaUbigeo
  LEFT JOIN fotos_lugares foto ON foto.lugarId=l.id
  LEFT JOIN usuarios proponente ON proponente.id=l.propuestoPorId`;
}
const selectLugar=seleccionLugar();
const selectLugarRevision=seleccionLugar(true);
async function uno(id,soloPublicado=true,db) {
  const seleccion=soloPublicado?selectLugar:selectLugarRevision;
  const [l]=await rows(seleccion+' WHERE l.id=?'+(soloPublicado?" AND l.estado='PUBLICADO'":''),[id],db);
  if(!l) fail(404,'Lugar no encontrado.');
  return l;
}
async function detalleConGuia(lugar,db) {
  return {...lugar,guia:lugar.tipo==='ATRACTIVO'?await leerGuia(lugar.id,db):null};
}
function datosCatalogo(tipo,b,anterior={}) {
  const subtipo=b.subtipo ?? anterior.subtipo ?? (tipo==='NEGOCIO'?'SERVICIO':'ATRACTIVO_TURISTICO');
  if(subtipo==='FESTIVIDAD' || subtipo==='EVENTO_CULTURAL'){
    const inicio=Object.hasOwn(b,'fechaInicio')?b.fechaInicio:(anterior.fechaInicio??null);
    const fin=Object.hasOwn(b,'fechaFin')?b.fechaFin:(anterior.fechaFin??null);
    if(fin && (!inicio || fin<inicio)) fail(400,'La fecha final requiere una fecha inicial y no puede ser anterior.');
    return ['FESTIVIDAD',inicio,fin];
  }
  if(b.fechaInicio || b.fechaFin) fail(400,'Las fechas se aplican a festividades y eventos culturales.');
  return [subtipo,null,null];
}
function datosOferta(tipo,b,subtipo,anterior) {
  if(tipo!=='NEGOCIO') return null;
  if(subtipo==='SERVICIO' && !b.horario) fail(400,'Indica el horario de atención.');
  const subtipoAnterior=anterior?.subtipo??'SERVICIO';
  if(b.unidadPrecio && !unidades[subtipo].includes(b.unidadPrecio) &&
      !(anterior?.unidadPrecio===b.unidadPrecio && subtipoAnterior===subtipo))
    fail(400,'La unidad del precio no corresponde al tipo de oferta.');
  const modalidad=Object.hasOwn(b,'modalidad')?b.modalidad:subtipoAnterior===subtipo?anterior?.modalidad:null;
  if(modalidad && !modalidades[subtipo].includes(modalidad))
    fail(400,'La modalidad no corresponde al tipo de oferta.');
  return modalidad??null;
}
async function categoriaPersonalizada(tipo,b,subtipo,db,anterior) {
  const oferta=tipo==='NEGOCIO';
  const tabla=oferta?tablasCategorias.OFERTAS:tablasCategorias.LUGARES;
  const [categoria]=await rows(
    'SELECT '+(oferta?'permitePersonalizada':'0 AS permitePersonalizada')+' FROM '+tabla+' WHERE categoriaId=?',
    [b.categoriaId],db
  );
  if(!categoria) fail(400,oferta?'Elige una categoría de bienes y servicios.':'Elige una categoría de lugares turísticos.');
  if(oferta && !(anterior?.categoriaId===b.categoriaId && (anterior.subtipo??'SERVICIO')===subtipo)){
    const [admitida]=await rows('SELECT 1 FROM tipos_categorias_ofertas WHERE categoriaId=? AND subtipo=?',
      [b.categoriaId,subtipo],db);
    if(!admitida) fail(400,'La categoría no corresponde al tipo de oferta.');
  }
  const personalizada=b.categoriaPersonalizada ??
    (anterior?.categoriaId===b.categoriaId ? anterior.categoriaPersonalizada : null);
  if(categoria.permitePersonalizada && !personalizada) fail(400,'Describe qué bien o servicio ofreces.');
  if(!categoria.permitePersonalizada && personalizada) fail(400,'La categoría escrita se usa al seleccionar Otro.');
  return personalizada??null;
}
async function crear(tipo,b,dueno,actor,propuestoPorId=null) {
  const foto=await procesarFoto(b);
  return transaction(async db=>{
    if(dueno!=null){
      const [actual]=await rows('SELECT rol FROM usuarios WHERE id=? FOR UPDATE',[dueno],db);
      if(actual?.rol!==RESPONSABLE) fail(403,'La cuenta requiere el rol de responsable.');
    }
    let borrador;
    if(b.solicitudId!=null){
      const [anterior]=await rows(`SELECT b.negocioId FROM borradores_negocio b JOIN solicitudes s ON s.id=b.solicitudId
        WHERE s.id=? AND s.usuarioId=? AND s.estado='APROBADA'`,[b.solicitudId,dueno],db);
      if(anterior?.negocioId!=null) return uno(anterior.negocioId,false,db);
      borrador=await borradorAprobado(dueno,db);
      if(borrador?.solicitudId!==b.solicitudId) fail(404,'Borrador no disponible para esta cuenta.');
    }
    const catalogo=datosCatalogo(tipo,b);
    const personalizada=await categoriaPersonalizada(tipo,b,catalogo[0],db);
    const ubicacion=await ubicacionFicha(b,db);
    const columnas=['tipo','responsableId','propuestoPorId','mostrarCredito','subtipo','fechaInicio','fechaFin','categoriaPersonalizada','modalidad',...campos];
    const result=await rows('INSERT INTO lugares('+columnas.join(',')+') VALUES('+columnas.map(()=>'?').join(',')+')',
      [tipo,dueno,propuestoPorId,b.mostrarCredito===true,...catalogo,personalizada,datosOferta(tipo,b,catalogo[0]),...datos({...b,...ubicacion})],db);
    if(borrador) await rows(`INSERT INTO borradores_negocio(solicitudId,datos,negocioId) VALUES(?,?,?)
      ON DUPLICATE KEY UPDATE negocioId=?`,[b.solicitudId,JSON.stringify(borrador),result.insertId,result.insertId],db);
    await guardarFoto(db,result.insertId,foto,b);
    if(b.guia) await guardarGuia(result.insertId,b.guia,db,{reemplazar:true});
    await audit(db,actor,propuestoPorId===null?'CREAR_'+tipo:'PROPONER_LUGAR',result.insertId);
    const lugar=await uno(result.insertId,false,db);
    return tipo==='ATRACTIVO'?detalleConGuia(lugar,db):lugar;
  });
}
async function editar(tipo,id,b,actor,propietario) {
  const foto=await procesarFoto(b);
  return transaction(async db=>{
    const [l]=await rows('SELECT responsableId,propuestoPorId,mostrarCredito,tipo,estado,subtipo,fechaInicio,fechaFin,categoriaId,categoriaPersonalizada,unidadPrecio,modalidad,distritoUbigeo FROM lugares WHERE id=? FOR UPDATE',[id],db);
    if(!l || l.tipo!==tipo || (propietario && l[propietario]!==actor)) fail(404,'Lugar no disponible para esta cuenta.');
    if(propietario==='propuestoPorId' && l.estado==='PUBLICADO') fail(409,'La propuesta ya fue publicada.');
    const ubicacion=await ubicacionFicha(b,db,l);
    const credito=b.mostrarCredito??l.mostrarCredito;
    const catalogo=datosCatalogo(tipo,b,l);
    const personalizada=await categoriaPersonalizada(tipo,b,catalogo[0],db,l);
    await rows('UPDATE lugares SET '+campos.map(k=>k+'=?').join(',')+
      ",subtipo=?,fechaInicio=?,fechaFin=?,categoriaPersonalizada=?,modalidad=?,mostrarCredito=?,estado='PENDIENTE',motivoRechazo=NULL WHERE id=?",
      [...datos({...b,...ubicacion}),...catalogo,personalizada,datosOferta(tipo,b,catalogo[0],l),credito,id],db);
    await guardarFoto(db,id,foto,b);
    if(b.guia) await guardarGuia(id,b.guia,db,{reemplazar:true});
    await audit(db,actor,'EDITAR_'+tipo,id);
    const lugar=await uno(id,false,db);
    return tipo==='ATRACTIVO'?detalleConGuia(lugar,db):lugar;
  });
}

function filtrarCatalogo(q,cond,args) {
  if(q.grupo!==undefined){cond.push('l.tipo=?');args.push(grupos[q.grupo]);}
  if(q.subtipo!==undefined){cond.push(subtipoLugarSQL+'=?');args.push(q.subtipo==='EVENTO_CULTURAL'?'FESTIVIDAD':q.subtipo);}
}

function aplicarFiltrosAvanzados(q,cond,args) {
  if(q.provinciaUbigeo && q.distritoUbigeo && !q.distritoUbigeo.startsWith(q.provinciaUbigeo))
    fail(400,'El distrito no pertenece a la provincia indicada.');
  if(q.provinciaUbigeo){cond.push('d.provinciaUbigeo=?');args.push(q.provinciaUbigeo);}
  if(q.distritoUbigeo){cond.push('l.distritoUbigeo=?');args.push(q.distritoUbigeo);}
  if(q.puntuacionMinima){cond.push(promedioSQL+'>=?');args.push(q.puntuacionMinima);}
  const precio=q.precioMinCentimos!==undefined || q.precioMaxCentimos!==undefined || q.unidadPrecio!==undefined;
  const fecha=q.fechaDesde!==undefined || q.fechaHasta!==undefined;
  if(precio && (fecha || q.grupo==='LUGARES' || q.tipo==='ATRACTIVO' || subtiposLugar.includes(q.subtipo)))
    fail(400,'El filtro de precio se aplica a bienes y servicios.');
  if(fecha && (q.grupo==='OFERTAS' || q.tipo==='NEGOCIO' || (q.subtipo && !['FESTIVIDAD','EVENTO_CULTURAL'].includes(q.subtipo))))
    fail(400,'El filtro de fechas se aplica a fiestas y eventos.');
  if(q.precioMinCentimos>q.precioMaxCentimos) fail(400,'El precio mínimo supera al máximo.');
  if(q.fechaDesde && q.fechaHasta && q.fechaDesde>q.fechaHasta) fail(400,'La fecha inicial supera a la final.');
  if(precio) cond.push("l.tipo='NEGOCIO'");
  if(fecha) cond.push("l.tipo='ATRACTIVO'","l.subtipo IN ('FESTIVIDAD','EVENTO_CULTURAL')","l.fechaInicio IS NOT NULL");
  const condiciones=[
    ['precioMinCentimos','l.precioCentimos>=?'],['precioMaxCentimos','l.precioCentimos<=?'],
    ['unidadPrecio','l.unidadPrecio=?'],['fechaDesde','COALESCE(l.fechaFin,l.fechaInicio)>=?'],['fechaHasta','l.fechaInicio<=?']
  ];
  for(const [filtro,sql] of condiciones) if(q[filtro]!==undefined){cond.push(sql);args.push(q[filtro]);}
}

endpoint('get','/categorias','Listar categorías por grupo',{query:{grupo:grupoCategoria,subtipo:T.enum(...subtiposOferta)}},({filtros:{grupo,subtipo}})=>{
  if(subtipo && grupo!=='OFERTAS') fail(400,'El subtipo se filtra en el grupo OFERTAS.');
  if(grupo==='LUGARES') return rows("SELECT categoriaId AS id,nombre,'LUGARES' AS grupo,0 AS permitePersonalizada FROM categorias_lugares ORDER BY orden,nombre");
  if(grupo==='OFERTAS') return rows(`SELECT c.categoriaId AS id,c.nombre,'OFERTAS' AS grupo,c.permitePersonalizada,
    MAX(t.subtipo='BIEN') AS admiteBien,MAX(t.subtipo='SERVICIO') AS admiteServicio
    FROM categorias_ofertas c JOIN tipos_categorias_ofertas t ON t.categoriaId=c.categoriaId
    GROUP BY c.categoriaId,c.nombre,c.permitePersonalizada,c.orden
    ${subtipo?"HAVING "+(subtipo==='BIEN'?'admiteBien':'admiteServicio')+"=1":''}
    ORDER BY c.orden,c.nombre`);
  return rows(`SELECT c.id,COALESCE(cl.nombre,co.nombre,c.nombre) AS nombre,
    CASE WHEN cl.categoriaId IS NOT NULL THEN 'LUGARES' WHEN co.categoriaId IS NOT NULL THEN 'OFERTAS' END AS grupo,
    0 AS permitePersonalizada
    FROM categorias c LEFT JOIN categorias_lugares cl ON cl.categoriaId=c.id
    LEFT JOIN categorias_ofertas co ON co.categoriaId=c.id
    WHERE COALESCE(co.permitePersonalizada,0)=0 ORDER BY nombre`);
});
endpoint('get','/lugares','Buscar catálogo y marcadores publicados',{query:{...pageFields,...filtrosCatalogo,...filtrosAvanzados,q:T.text(140),tipo:tipos,
  categoriaId:T.int(),zona:T.text(100),sur:T.num(-90,90),norte:T.num(-90,90),oeste:T.num(-180,180),este:T.num(-180,180)}},({filtros:q})=>{
  const cond=["l.estado='PUBLICADO'"],args=[];
  filtrarCatalogo(q,cond,args);
  aplicarFiltrosAvanzados(q,cond,args);
  for(const k of ['tipo','categoriaId','zona']) if(q[k]!==undefined){cond.push('l.'+k+'=?');args.push(q[k]);}
  if(q.q){
    const columnas=['l.nombre','COALESCE(l.categoriaPersonalizada,cl.nombre,co.nombre,c.nombre)','l.zona','d.nombre','p.nombre'];
    cond.push('('+columnas.map(columna=>'LOCATE(?,'+columna+')>0').join(' OR ')+')');
    args.push(...columnas.map(()=>q.q));
  }
  const box=[q.sur,q.norte,q.oeste,q.este];
  if(box.some(v=>v!==undefined)){
    if(box.some(v=>v===undefined)||q.sur>q.norte||q.oeste>q.este) fail(400,'Indica un rectángulo válido (sur,norte,oeste,este).');
    cond.push('l.latitud BETWEEN ? AND ? AND l.longitud BETWEEN ? AND ?');args.push(...box);
  }
  return rows(selectLugar+' WHERE '+cond.join(' AND ')+' ORDER BY l.nombre,l.id'+limit(q),args);
});
endpoint('get','/lugares/:id','Ficha pública del lugar y su guía',{},({params})=>transaction(async db=>{
  const lugar=await uno(params.id,true,db);
  return detalleConGuia(lugar,db);
}));
endpoint('get','/lugares/:id/foto','Foto del lugar publicado',{media:'image/jpeg'},async({params})=>{
  const [foto]=await rows("SELECT f.contenido FROM fotos_lugares f JOIN lugares l ON l.id=f.lugarId WHERE l.id=? AND l.estado='PUBLICADO'",[params.id]);
  if(!foto) fail(404,'Foto no disponible.');
  return foto.contenido;
});
endpoint('get','/me/negocios','Mis negocios y su estado',{auth:RESPONSABLE,query:pageFields},({user,filtros})=>
  rows(selectLugarRevision+" WHERE l.tipo='NEGOCIO' AND l.responsableId=? ORDER BY l.nombre,l.id"+limit(filtros),[user.id]));
endpoint('get','/me/borrador-negocio','Consultar el borrador de mi solicitud aprobada',{auth:RESPONSABLE},
 async({user})=>({borrador:await borradorAprobado(user.id)}));
endpoint('get','/me/negocios/:id','Leer ficha propia para editar',{auth:RESPONSABLE},async({user,params})=>{
  const [negocio]=await rows(selectLugarRevision+" WHERE l.tipo='NEGOCIO' AND l.id=? AND l.responsableId=?",[params.id,user.id]);
  if(!negocio) fail(404,'Negocio no disponible para esta cuenta.');
  return negocio;
});
endpoint('post','/me/negocios','Crear negocio propio pendiente de publicación',{auth:RESPONSABLE,
  body:T.obj({...bodyNegocio.properties,solicitudId:T.int()},bodyNegocio.required),foto:true,status:201},
 ({user,body})=>crear('NEGOCIO',body,user.id,user.id));
endpoint('put','/me/negocios/:id','Reemplazar ficha propia y enviarla a revisión',{auth:RESPONSABLE,body:bodyNegocio,foto:true},
 ({user,body,params})=>editar('NEGOCIO',params.id,body,user.id,'responsableId'));

endpoint('get','/me/propuestas-lugares','Consultar mis propuestas de lugares',{auth:true,query:pageFields},({user,filtros})=>
  rows(selectLugarRevision+" WHERE l.tipo='ATRACTIVO' AND l.propuestoPorId=? ORDER BY l.id DESC"+limit(filtros),[user.id]));
endpoint('get','/me/propuestas-lugares/:id','Detalle de mi propuesta con la guía',{auth:true},({user,params})=>transaction(async db=>{
  const [propuesta]=await rows(selectLugarRevision+" WHERE l.tipo='ATRACTIVO' AND l.id=? AND l.propuestoPorId=?",
    [params.id,user.id],db);
  if(!propuesta) fail(404,'Propuesta no disponible para esta cuenta.');
  return detalleConGuia(propuesta,db);
}));
endpoint('post','/me/propuestas-lugares','Proponer un lugar para revisión',{auth:true,body:bodyPropuesta,foto:true,status:201},
  ({user,body})=>crear('ATRACTIVO',body,null,user.id,user.id));
endpoint('put','/me/propuestas-lugares/:id','Corregir mi propuesta pendiente o rechazada',{auth:true,body:bodyPropuesta,foto:true},
  ({user,body,params})=>editar('ATRACTIVO',params.id,body,user.id,'propuestoPorId'));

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
endpoint('post','/admin/categorias','Crear categoría',{auth:ADMIN,status:201,body:T.obj({nombre:T.text(80),grupo:grupoCategoria,subtipo:T.enum(...subtiposOferta)},['nombre'])},
 async({user,body})=>transaction(async db=>{
  const grupo=body.grupo??'LUGARES';
  if(body.subtipo && grupo!=='OFERTAS') fail(400,'Solo las categorías de ofertas tienen un subtipo.');
  const r=await rows('INSERT INTO categorias(nombre) VALUES(?)',[body.nombre],db);
  await rows('INSERT INTO '+tablasCategorias[grupo]+'(categoriaId,nombre) VALUES(?,?)',[r.insertId,body.nombre],db);
  if(grupo==='OFERTAS') await rows('INSERT INTO tipos_categorias_ofertas(categoriaId,subtipo) VALUES(?,?)',[r.insertId,body.subtipo??'SERVICIO'],db);
  await audit(db,user.id,'CREAR_CATEGORIA',r.insertId);
  return {id:r.insertId,nombre:body.nombre,grupo,permitePersonalizada:0};
}));
endpoint('put','/admin/categorias/:id','Renombrar categoría',{auth:ADMIN,body:T.obj({nombre:T.text(80)})},
 async({user,body,params})=>transaction(async db=>{
  const r=await rows('UPDATE categorias SET nombre=? WHERE id=?',[body.nombre,params.id],db);
  if(!r.affectedRows) fail(404,'Categoría no encontrada.');
  const [oferta]=await rows('SELECT permitePersonalizada FROM categorias_ofertas WHERE categoriaId=?',[params.id],db);
  const lugar=await rows('UPDATE categorias_lugares SET nombre=? WHERE categoriaId=?',[body.nombre,params.id],db);
  if(oferta) await rows('UPDATE categorias_ofertas SET nombre=? WHERE categoriaId=?',[body.nombre,params.id],db);
  await audit(db,user.id,'EDITAR_CATEGORIA',params.id);
  return {id:params.id,nombre:body.nombre,grupo:oferta?'OFERTAS':lugar.affectedRows?'LUGARES':null,permitePersonalizada:oferta?.permitePersonalizada??0};
}));
endpoint('get','/admin/lugares','Catálogo para revisión',{auth:ADMIN,query:{...pageFields,...filtrosCatalogo,estado:estados}},({filtros:q})=>{
  const cond=[],args=[];
  filtrarCatalogo(q,cond,args);
  if(q.estado!==undefined){cond.push('l.estado=?');args.push(q.estado);}
  return rows(selectLugarRevision+(cond.length?' WHERE '+cond.join(' AND '):'')+' ORDER BY l.id DESC'+limit(q),args);
});
endpoint('post','/admin/atractivos','Crear ficha de atractivo',{auth:ADMIN,status:201,body:bodyLugar,foto:true},
 ({user,body})=>crear('ATRACTIVO',body,null,user.id));
endpoint('put','/admin/atractivos/:id','Editar atractivo',{auth:ADMIN,body:bodyLugar,foto:true},
 ({user,body,params})=>editar('ATRACTIVO',params.id,body,user.id));
endpoint('get','/admin/atractivos/:id/guia','Consultar la guía de un atractivo',{auth:ADMIN},
 ({params})=>consultarGuiaAdmin(params.id));
endpoint('patch','/admin/atractivos/:id/guia','Actualizar datos y listas de una guía',{auth:ADMIN,body:bodyGuia},
 ({user,params,body})=>actualizarGuia(params.id,user.id,body));
endpoint('patch','/admin/lugares/:id/publicacion','Publicar, retirar o rechazar una ficha con motivo',{auth:ADMIN,body:bodyPublicacion},
 async({user,body,params})=>transaction(async db=>{
  const {estado,motivoRechazo}=body;
  if(estado==='RECHAZADO' && !motivoRechazo) fail(400,'Indica qué debe corregirse para rechazar la ficha.');
  if(estado!=='RECHAZADO' && motivoRechazo) fail(400,'El motivo solo se admite al rechazar la ficha.');
  const motivo=motivoRechazo??null;
  const [ficha]=await rows('SELECT estado,motivoRechazo FROM lugares WHERE id=? FOR UPDATE',[params.id],db);
  if(!ficha) fail(404,'Lugar no encontrado.');
  if(ficha.estado!==estado || ficha.motivoRechazo!==motivo){
    await rows('UPDATE lugares SET estado=?,motivoRechazo=? WHERE id=?',[estado,motivo,params.id],db);
    await audit(db,user.id,'LUGAR_'+estado,params.id);
  }
  return {id:params.id,estado,motivoRechazo:motivo};
}));
endpoint('get','/admin/auditoria','Cambios administrativos y de fichas',{auth:ADMIN,query:pageFields},({filtros})=>
 rows('SELECT * FROM auditoria ORDER BY id DESC'+limit(filtros)));
module.exports={uno,selectLugar,ADMIN};
