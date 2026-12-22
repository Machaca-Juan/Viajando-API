// Contratos de salida para Swagger y la integración con Retrofit.
// Los esquemas de entrada se toman directamente de la validación de cada ruta.
function documentar(spec) {
  const entero={type:'integer'}, texto={type:'string'}, numero={type:'number'};
  const fecha={type:'string',format:'date'};
  const estrellas={type:'integer',minimum:1,maximum:5};
  const nulo=s=>({...s,nullable:true});
  const ref=name=>({$ref:'#/components/schemas/'+name});
  const list=name=>({type:'array',items:ref(name)});
  const obj=properties=>({type:'object',properties,required:Object.keys(properties)});
  const usuario={id:entero,nombre:texto,correo:texto,rol:texto};
  const lugar={id:entero,tipo:texto,nombre:texto,categoriaId:entero,descripcion:texto,direccion:texto,zona:texto,
    latitud:numero,longitud:numero,distritoUbigeo:nulo(texto),distrito:nulo(texto),
    provinciaUbigeo:nulo(texto),provincia:nulo(texto),precioCentimos:nulo(entero),unidadPrecio:nulo(texto),horario:nulo(texto),
    contacto:nulo(texto),fotoUrl:nulo(texto),fotoRuta:nulo(texto),tieneFotoAdjunta:entero,modalidad:nulo(texto),responsableId:nulo(entero),estado:texto,categoria:texto,
    grupo:{type:'string',enum:['LUGARES','OFERTAS']},
    subtipo:{type:'string',enum:['ATRACTIVO_TURISTICO','FESTIVIDAD','SERVICIO','BIEN']},
    categoriaPersonalizada:nulo(texto),
    fechaInicio:nulo(fecha),fechaFin:nulo(fecha),propuestoPor:nulo(texto),
    promedio:nulo(numero),totalResenas:entero};
  const lugarRevision={
    ...lugar,motivoRechazo:nulo(texto),propuestoPorId:nulo(entero),nombreProponente:nulo(texto),
    mostrarCredito:{type:'integer',enum:[0,1]}
  };
  const viaje={id:entero,nombre:texto,fechaInicio:fecha,dias:entero,presupuestoCentimos:entero};
  const solicitud={id:entero,motivo:texto,estado:texto,creado:texto};
  const resena={id:entero,lugarId:entero,puntuacion:estrellas,comentario:texto,visible:entero};
  spec.components.schemas={
    Error:obj({error:texto}), Salud:obj({servicio:texto,estado:texto}), Estado:obj({estado:texto}),
    Usuario:obj(usuario), Registro:obj({...usuario,codigoRecuperacion:texto}),
    Login:obj({token:texto,expiresIn:entero,usuario:ref('Usuario')}), Recuperacion:obj({codigoRecuperacion:texto}),
    Lugar:obj(lugar),
    LugarDetalle:obj({...lugar,guia:ref('GuiaAtractivo')}),
    ActividadAtractivo:obj({titulo:texto,descripcion:nulo(texto),duracionMinutos:nulo(entero)}),
    GuiaAtractivo:nulo(obj({
      altitudMetros:nulo(entero),temperaturaMinC:nulo(entero),temperaturaMaxC:nulo(entero),
      referenciaTemperatura:nulo(texto),mejorEpoca:nulo(texto),duracionVisitaMinutos:nulo(entero),
      comoLlegar:nulo(texto),accesibilidad:nulo(texto),reservasOPermisos:nulo(texto),fuenteUrl:nulo(texto),
      actualizadoEn:{type:'string',format:'date-time'},actividades:list('ActividadAtractivo'),
      recomendaciones:{type:'array',items:texto}
    })),
    GuiaAtractivoAdmin:obj({lugarId:entero,guia:ref('GuiaAtractivo')}),
    LugarRevision:obj(lugarRevision),
    LugarRevisionDetalle:obj({...lugarRevision,guia:ref('GuiaAtractivo')}),
    Distrito:obj({ubigeo:texto,nombre:texto}), Provincia:obj({ubigeo:texto,nombre:texto,distritos:list('Distrito')}),
    Categoria:obj({
      id:entero,nombre:texto,grupo:nulo({type:'string',enum:['LUGARES','OFERTAS']}),
      permitePersonalizada:{type:'integer',enum:[0,1]}
    }), Decision:obj({id:entero,estado:texto}),
    Publicacion:obj({id:entero,estado:texto,motivoRechazo:nulo(texto)}),
    Rol:obj({id:entero,rol:texto}), Solicitud:obj(solicitud), SolicitudAdmin:obj({...solicitud,usuarioId:entero,nombre:texto,correo:texto}),
    BorradorNegocio:obj({borrador:nulo({
      type:'object',required:['solicitudId','nombre','contacto'],
      properties:{
        solicitudId:entero,nombre:texto,contacto:texto,subtipo:{type:'string',enum:['BIEN','SERVICIO']},
        categoriaId:entero,categoriaNombre:texto,categoriaPersonalizada:texto,distritoUbigeo:texto,
        provinciaUbigeo:texto,distrito:texto,provincia:texto,tipoAnterior:texto,distritoAnterior:texto
      }
    })}),
    Auditoria:obj({id:entero,actorId:entero,accion:texto,recursoId:entero,fecha:texto}),
    Resena:obj(resena),ResenaAdmin:obj({...resena,usuarioId:entero}),
    ResenaPublica:obj({id:entero,autor:texto,puntuacion:estrellas,comentario:texto}),
    Itinerario:obj(viaje), Parada:obj({dia:entero,orden:entero,lugarId:entero,nombre:texto,latitud:numero,longitud:numero,costoCentimos:nulo(entero)}),
    Agenda:obj({...viaje,paradas:list('Parada'),totalConocidoCentimos:entero,preciosPendientes:entero}),
    TrazoRuta:{type:'object',required:['puntos'],properties:{
      puntos:{type:'array',items:{type:'array',minItems:2,maxItems:2,items:numero,description:'Latitud y longitud'}},
      noDisponible:{type:'boolean'}
    }},
    Subtotal:obj({dia:entero,costoCentimos:entero}),
    Opcion:obj({estrategia:texto,totalCentimos:entero,saldoCentimos:entero,paradas:list('Parada'),subtotales:list('Subtotal')}),
    Propuestas:obj({fechaInicio:viaje.fechaInicio,dias:entero,presupuestoCentimos:entero,opciones:list('Opcion')})
  };
  Object.assign(spec.components.schemas.Categoria.properties,{
    admiteBien:{type:'integer',enum:[0,1]}, admiteServicio:{type:'integer',enum:[0,1]}
  });
  const salidas={
    'GET /health':'Salud','GET /ready':'Estado',
    'POST /auth/registro':'Registro','POST /auth/login':'Login','POST /auth/recuperar':'Recuperacion',
    'GET /me':'Usuario','PATCH /me':'Usuario','GET /me/solicitudes':'Solicitud[]','POST /me/solicitudes':'Decision',
    'GET /ubicaciones/provincias':'Provincia[]','GET /categorias':'Categoria[]','GET /lugares':'Lugar[]','GET /lugares/{id}':'LugarDetalle',
    'GET /me/negocios':'LugarRevision[]','GET /me/negocios/{id}':'LugarRevision','POST /me/negocios':'LugarRevision','PUT /me/negocios/{id}':'LugarRevision',
    'GET /me/borrador-negocio':'BorradorNegocio',
    'GET /me/propuestas-lugares':'LugarRevision[]','POST /me/propuestas-lugares':'LugarRevisionDetalle',
    'GET /me/propuestas-lugares/{id}':'LugarRevisionDetalle','PUT /me/propuestas-lugares/{id}':'LugarRevisionDetalle',
    'GET /admin/usuarios':'Usuario[]','PATCH /admin/usuarios/{id}/rol':'Rol','GET /admin/solicitudes':'SolicitudAdmin[]',
    'PATCH /admin/solicitudes/{id}':'Decision','POST /admin/categorias':'Categoria','PUT /admin/categorias/{id}':'Categoria',
    'GET /admin/lugares':'LugarRevision[]','POST /admin/atractivos':'LugarRevisionDetalle','PUT /admin/atractivos/{id}':'LugarRevisionDetalle',
    'GET /admin/atractivos/{id}/guia':'GuiaAtractivoAdmin','PATCH /admin/atractivos/{id}/guia':'GuiaAtractivoAdmin',
    'PATCH /admin/lugares/{id}/publicacion':'Publicacion','GET /admin/auditoria':'Auditoria[]',
    'GET /me/favoritos':'Lugar[]','GET /me/recomendaciones':'Lugar[]','GET /lugares/{id}/resenas':'ResenaPublica[]',
    'PUT /lugares/{id}/mi-resena':'Resena','GET /admin/resenas':'ResenaAdmin[]','PATCH /admin/resenas/{id}':'Decision',
    'GET /itinerarios':'Itinerario[]','POST /itinerarios':'Agenda','GET /itinerarios/{id}':'Agenda',
    'PUT /itinerarios/{id}':'Agenda','POST /itinerarios/propuestas':'Propuestas','POST /itinerarios/recorrido':'TrazoRuta[]'
  };
  for(const [path,methods] of Object.entries(spec.paths)){
    for(const [method,op] of Object.entries(methods)){
      op.responses.default.content={'application/json':{schema:ref('Error')}};
      for(const status of Object.keys(op.responses)){
        if(status==='default'||status==='204') continue;
        const key=method.toUpperCase()+' '+path;
        if(key==='GET /lugares/{id}/foto'){
          op.responses[status]={description:'Foto JPEG',content:{'image/jpeg':{schema:{type:'string',format:'binary'}}}};
          continue;
        }
        const name=salidas[key];
        if(!name) throw Error('Documenta la respuesta de '+key);
        const schema=name.endsWith('[]')?list(name.slice(0,-2)):ref(name);
        op.responses[status].content={'application/json':{schema}};
      }
    }
  }
  return spec;
}
module.exports={documentar};
