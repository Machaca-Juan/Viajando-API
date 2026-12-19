const {rows,transaction}=require('./db');
const {T,fail,audit}=require('./http');

const campos={
  altitudMetros:T.nullable(T.int(0,9000)),
  temperaturaMinC:T.nullable(T.int(-80,60)),
  temperaturaMaxC:T.nullable(T.int(-80,60)),
  referenciaTemperatura:T.nullable(T.text(120)),
  mejorEpoca:T.nullable(T.text(150)),
  duracionVisitaMinutos:T.nullable(T.int(1,1440)),
  comoLlegar:T.nullable(T.text(1000)),
  accesibilidad:T.nullable(T.text(600)),
  reservasOPermisos:T.nullable(T.text(500)),
  fuenteUrl:T.nullable({type:'string',format:'uri',maxLength:800})
};
const columnas=Object.keys(campos);
const actividad=T.obj({titulo:T.text(100),descripcion:T.nullable(T.text(600)),
  duracionMinutos:T.nullable(T.int(1,1440))},['titulo']);
const bodyGuia=T.obj({
  ...campos,
  actividades:T.arr(actividad,20),
  recomendaciones:T.arr(T.text(500),20)
},[]);

async function datosGuia(lugarId,db) {
  const [guia]=await rows(`SELECT ${columnas.join(',')},
    DATE_FORMAT(actualizadoEn,'%Y-%m-%dT%H:%i:%sZ') AS actualizadoEn FROM guias_atractivos WHERE lugarId=?`,[lugarId],db);
  return guia;
}

async function leerGuia(lugarId,db) {
  const guia=await datosGuia(lugarId,db);
  if(!guia) return null;
  const actividades=await rows(`SELECT titulo,descripcion,duracionMinutos
    FROM actividades_atractivos WHERE lugarId=? ORDER BY orden`,[lugarId],db);
  const consejos=await rows('SELECT texto FROM recomendaciones_atractivos WHERE lugarId=? ORDER BY orden',[lugarId],db);
  return {...guia,actividades,recomendaciones:consejos.map(fila=>fila.texto)};
}

async function comprobarAtractivo(lugarId,db,bloquear=false) {
  const [lugar]=await rows("SELECT id FROM lugares WHERE id=? AND tipo='ATRACTIVO'"+(bloquear?' FOR UPDATE':''),[lugarId],db);
  if(!lugar) fail(404,'Atractivo turístico no encontrado.');
}

async function consultarGuiaAdmin(lugarId) {
  return transaction(async db=>{
    await comprobarAtractivo(lugarId,db);
    return {lugarId,guia:await leerGuia(lugarId,db)};
  });
}

async function sustituirLista(db,lugarId,tabla,columnasLista,elementos) {
  await rows('DELETE FROM '+tabla+' WHERE lugarId=?',[lugarId],db);
  if(elementos.length===0) return;
  const parametros=elementos.flatMap((elemento,indice)=>[lugarId,indice+1,...elemento]);
  const valores='('+Array(columnasLista.length+2).fill('?').join(',')+')';
  await rows(`INSERT INTO ${tabla}(lugarId,orden,${columnasLista.join(',')}) VALUES ${elementos.map(()=>valores).join(',')}`,
    parametros,db);
}

async function guardarGuia(lugarId,body,db,{reemplazar=false}={}) {
  const anterior=reemplazar?null:await datosGuia(lugarId,db);
  const datos={...anterior,...body};
  if(datos.temperaturaMinC!=null && datos.temperaturaMaxC!=null && datos.temperaturaMinC>datos.temperaturaMaxC)
    fail(400,'La temperatura mínima no puede superar a la máxima.');
  const valores=columnas.map(campo=>datos[campo]??null);
  const actividades=body.actividades??(reemplazar?[]:undefined);
  const recomendaciones=body.recomendaciones??(reemplazar?[]:undefined);
  if(reemplazar && valores.every(valor=>valor===null) && !actividades.length && !recomendaciones.length){
    await rows('DELETE FROM guias_atractivos WHERE lugarId=?',[lugarId],db);
    return;
  }
  await rows(`INSERT INTO guias_atractivos(lugarId,${columnas.join(',')},actualizadoEn)
    VALUES(?,${columnas.map(()=>'?').join(',')},UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE ${columnas.map(campo=>campo+'=?').join(',')},actualizadoEn=UTC_TIMESTAMP()`,
    [lugarId,...valores,...valores],db);
  if(actividades)
    await sustituirLista(db,lugarId,'actividades_atractivos',['titulo','descripcion','duracionMinutos'],
      actividades.map(a=>[a.titulo,a.descripcion??null,a.duracionMinutos??null]));
  if(recomendaciones)
    await sustituirLista(db,lugarId,'recomendaciones_atractivos',['texto'],recomendaciones.map(texto=>[texto]));
}

async function actualizarGuia(lugarId,actor,body) {
  if(Object.keys(body).length===0) fail(400,'Indica al menos un campo de la guía.');
  return transaction(async db=>{
    await comprobarAtractivo(lugarId,db,true);
    await guardarGuia(lugarId,body,db);
    await audit(db,actor,'ACTUALIZAR_GUIA_ATRACTIVO',lugarId);
    return {lugarId,guia:await leerGuia(lugarId,db)};
  });
}

module.exports={bodyGuia,leerGuia,guardarGuia,consultarGuiaAdmin,actualizarGuia};
