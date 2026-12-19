const {rows}=require('./db');
const {T,fail}=require('./http');
const {ubigeoDistrito}=require('./ubicaciones');

const bodyDatosNegocio=T.obj({
  nombre:T.text(140),
  subtipo:T.enum('BIEN','SERVICIO'),
  categoriaId:T.int(),
  categoriaPersonalizada:T.text(80),
  distritoUbigeo:ubigeoDistrito,
  contacto:T.text(150)
},['nombre','subtipo','categoriaId','distritoUbigeo','contacto']);

async function prepararSolicitudNegocio(datos,db) {
  const [categoria]=await rows(`SELECT c.nombre,c.permitePersonalizada
    FROM categorias_ofertas c
    JOIN tipos_categorias_ofertas t ON t.categoriaId=c.categoriaId
    WHERE c.categoriaId=? AND t.subtipo=?`,[datos.categoriaId,datos.subtipo],db);
  if(!categoria) fail(400,'Selecciona una categoría que corresponda a tu oferta.');
  if(Boolean(categoria.permitePersonalizada)!==Boolean(datos.categoriaPersonalizada))
    fail(400,'La categoría personalizada solo se usa al seleccionar Otro.');
  const [ubicacion]=await rows(`SELECT d.nombre AS distrito,p.nombre AS provincia,p.ubigeo AS provinciaUbigeo
    FROM distritos d JOIN provincias p ON p.ubigeo=d.provinciaUbigeo WHERE d.ubigeo=?`,[datos.distritoUbigeo],db);
  if(!ubicacion) fail(400,'Selecciona un distrito de Puno.');
  const categoriaNombre=datos.categoriaPersonalizada??categoria.nombre;
  const tipo=datos.subtipo==='BIEN'?'Producto':'Servicio';
  return {
    datos:{...datos,...ubicacion,categoriaNombre},
    motivo:[
      'Negocio: '+datos.nombre,
      tipo+': '+categoriaNombre,
      'Ubicación: '+ubicacion.distrito+' · '+ubicacion.provincia,
      'Contacto: '+datos.contacto
    ].join('\n')
  };
}

function recuperarSolicitudAnterior(motivo) {
  const partes=/^Negocio: ([^\n]+)\nTipo: ([^\n]+)\nDistrito: ([^\n]+)\nContacto: ([^\n]+)$/.exec(motivo);
  if(!partes) return null;
  const [,nombre,tipoAnterior,distritoAnterior,contacto]=partes;
  return {nombre,tipoAnterior,distritoAnterior,contacto};
}

async function borradorAprobado(usuarioId,db) {
  const [solicitud]=await rows(`SELECT s.id,s.motivo,b.datos,b.negocioId
    FROM solicitudes s LEFT JOIN borradores_negocio b ON b.solicitudId=s.id
    WHERE s.usuarioId=? AND s.estado='APROBADA' ORDER BY s.id DESC LIMIT 1`,[usuarioId],db);
  if(!solicitud || solicitud.negocioId!=null) return null;
  if(solicitud.datos){
    const datos=typeof solicitud.datos==='string'?JSON.parse(solicitud.datos):solicitud.datos;
    return {solicitudId:solicitud.id,...datos};
  }
  const datos=recuperarSolicitudAnterior(solicitud.motivo);
  if(!datos) return null;
  // Una solicitud anterior al registro de borradores puede corresponder a una ficha ya creada.
  const [existente]=await rows("SELECT id FROM lugares WHERE tipo='NEGOCIO' AND responsableId=? LIMIT 1",[usuarioId],db);
  return existente?null:{solicitudId:solicitud.id,...datos};
}

module.exports={bodyDatosNegocio,prepararSolicitudNegocio,borradorAprobado,recuperarSolicitudAnterior};
