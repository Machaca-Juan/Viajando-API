const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
require('dotenv').config();
test('flujo real: cuentas, permisos, publicación, mapa, reseñas y agenda',async()=>{
  if(!new URL(process.env.DATABASE_URL).pathname.endsWith('_test')) throw Error('Usa una base separada cuyo nombre termine en _test.');
  const {migrate}=require('../scripts/migrate');
  const {app,pool}=require('../src/app');
  const {rows}=require('../src/db');
  const {encode}=require('../src/credentials');
  await migrate();
  const srv=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>srv.once('listening',resolve));
  const base='http://127.0.0.1:'+srv.address().port+'/api/v1';
  const tag=crypto.randomUUID(), clave='Test-'+crypto.randomUUID();
  async function api(method,path,status,body,token){
    const r=await fetch(base+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
    const t=await r.text(), data=t?JSON.parse(t):null;
    assert.equal(r.status,status,method+' '+path+' '+(r.status===status?'':JSON.stringify(data)));
    return data;
  }
  const login=async(email)=> (await api('POST','/auth/login',200,{correo:email,contrasena:clave})).token;
  try{
    await api('GET','/ready',200);
    const provincias=await api('GET','/ubicaciones/provincias',200);
    assert.equal(provincias.length,13);
    assert.equal(provincias.flatMap(p=>p.distritos).length,110);
    assert.ok(provincias.every(p=>p.distritos.every(d=>d.ubigeo.startsWith(p.ubigeo))));
    assert.ok(provincias.find(p=>p.ubigeo==='2111').distritos.some(d=>d.ubigeo==='211105' && d.nombre==='San Miguel'));
    const adminEmail='ad-'+tag+'@example.com';
    await rows("INSERT INTO usuarios(nombre,correo,clave,rol) VALUES('Admin',?,?,'ADMINISTRADOR')",[adminEmail,await encode(clave)]);
    const admin=await login(adminEmail), cat=await api('POST','/admin/categorias',201,{nombre:tag},admin);
    const crearCuenta=(name)=>api('POST','/auth/registro',201,{nombre:name,correo:name+'-'+tag+'@example.com',contrasena:clave});
    const a=await crearCuenta('Ana'), b=await crearCuenta('Luis'), t1=await login(a.correo), t2=await login(b.correo);
    await api('GET','/health',200);
    await api('GET','/categorias',200);
    await api('PUT','/admin/categorias/'+cat.id,200,{nombre:tag+'-v2'},admin);
    assert.equal((await api('PATCH','/me',200,{nombre:'Ana María'},t1)).nombre,'Ana María');
    await api('GET','/me',200,null,t1);
    await api('GET','/admin/usuarios',200,null,admin);
    await api('PATCH','/admin/usuarios/'+a.id+'/rol',200,{rol:'USUARIO'},admin);
    await api('GET','/admin/usuarios',403,null,t1);
    const ficha={nombre:'Café',descripcion:'Café de prueba',categoriaId:cat.id,direccion:'Jr. Demo 12',zona:'Puno',latitud:-15.8,longitud:-70.1,precioCentimos:850,unidadPrecio:'CONSUMO',horario:'Lun–sáb 9–18',contacto:'contacto@example.com'};
    const categoriasLugares=await api('GET','/categorias?grupo=LUGARES',200);
    const categoriasOfertas=await api('GET','/categorias?grupo=OFERTAS',200);
    const comida=categoriasOfertas.find(c=>c.nombre==='Comida y bebidas');
    const hospedaje=categoriasOfertas.find(c=>c.nombre==='Hospedaje');
    const otra=categoriasOfertas.find(c=>c.permitePersonalizada===1);
    const productos=await api('GET','/categorias?grupo=OFERTAS&subtipo=BIEN',200);
    const servicios=await api('GET','/categorias?grupo=OFERTAS&subtipo=SERVICIO',200);
    const artesanias=productos.find(c=>c.nombre==='Compras y artesanías');
    assert.ok(artesanias && !productos.some(c=>c.id===hospedaje.id));
    assert.ok(servicios.some(c=>c.id===hospedaje.id) && !servicios.some(c=>c.id===artesanias.id));
    assert.ok(productos.some(c=>c.id===otra.id) && servicios.some(c=>c.id===otra.id));
    const fotoAdjunta=(await require('sharp')({
      create:{width:200,height:150,channels:3,background:'#ff5d8f'}
    }).png().toBuffer()).toString('base64');
    assert.ok(categoriasLugares.every(c=>c.grupo==='LUGARES' && c.id!==hospedaje.id));
    assert.ok(categoriasOfertas.every(c=>c.grupo==='OFERTAS'));
    const fiesta={
      ...ficha,nombre:'Fiesta de prueba',subtipo:'FESTIVIDAD',distritoUbigeo:'210104',zona:null,
      fechaInicio:'2027-02-02',fechaFin:'2027-02-10',mostrarCredito:true
    };
    await api('POST','/me/propuestas-lugares',401,fiesta);
    await api('POST','/me/propuestas-lugares',400,{...fiesta,fechaFin:'2027-01-31'},t1);
    await api('POST','/me/propuestas-lugares',400,{...fiesta,subtipo:'BIEN'},t1);
    await api('POST','/me/propuestas-lugares',400,{...fiesta,categoriaId:hospedaje.id},t1);
    await api('POST','/me/propuestas-lugares',400,{...fiesta,propuestoPorId:b.id},t1);
    const guiaPropuesta={
      altitudMetros:3820,temperaturaMinC:-4,temperaturaMaxC:15,
      actividades:[{titulo:'Visitar la plaza'},{titulo:'Recorrido guiado',duracionMinutos:40}],
      recomendaciones:['Revisar el horario.','Consultar el acceso.']
    };
    await api('POST','/me/propuestas-lugares',400,{
      ...fiesta,guia:{temperaturaMinC:18,temperaturaMaxC:5}
    },t1);
    assert.deepEqual(await api('GET','/me/propuestas-lugares',200,null,t1),[]);
    const propuesta=await api('POST','/me/propuestas-lugares',201,{...fiesta,fotoAdjunta,guia:guiaPropuesta},t1);
    const propuestaRuta='/me/propuestas-lugares/'+propuesta.id;
    assert.equal(propuesta.guia.altitudMetros,3820);
    assert.equal(propuesta.guia.temperaturaMinC,-4);
    assert.deepEqual(propuesta.guia.actividades.map(a=>a.titulo),['Visitar la plaza','Recorrido guiado']);
    await api('GET',propuestaRuta,401);
    await api('GET',propuestaRuta,404,null,t2);
    assert.deepEqual((await api('GET',propuestaRuta,200,null,t1)).guia,propuesta.guia);
    assert.equal(propuesta.tieneFotoAdjunta,1);
    await api('GET','/lugares/'+propuesta.id+'/foto',404);
    assert.equal(propuesta.propuestoPorId,a.id);
    assert.equal(propuesta.estado,'PENDIENTE');
    assert.equal(propuesta.fechaInicio,fiesta.fechaInicio);
    assert.equal(propuesta.grupo,'LUGARES');
    assert.equal(propuesta.provinciaUbigeo,'2101');
    assert.equal(propuesta.distrito,'Atuncolla');
    assert.equal(propuesta.zona,'Atuncolla');
    await api('POST','/me/propuestas-lugares',400,{...fiesta,distritoUbigeo:'219999'},t1);
    await api('GET','/lugares/'+propuesta.id,404);
    assert.deepEqual(await api('GET','/me/propuestas-lugares',200,null,t2),[]);
    await api('PUT','/me/propuestas-lugares/'+propuesta.id,404,fiesta,t2);
    const revisarPropuesta='/admin/lugares/'+propuesta.id+'/publicacion';
    const porRevisar=await api('GET','/admin/lugares?grupo=LUGARES&subtipo=FESTIVIDAD&estado=PENDIENTE',200,null,admin);
    assert.equal(porRevisar.find(l=>l.id===propuesta.id).nombreProponente,'Ana María');
    await api('PATCH',revisarPropuesta,403,{estado:'PUBLICADO'},t1);
    await api('PATCH',revisarPropuesta,200,{estado:'RECHAZADO',motivoRechazo:'Precisa la dirección.'},admin);
    const corregidaFiesta=await api('PUT','/me/propuestas-lugares/'+propuesta.id,200,{...fiesta,direccion:'Plaza central'},t1);
    assert.equal(corregidaFiesta.estado,'PENDIENTE');
    assert.equal(corregidaFiesta.motivoRechazo,null);
    assert.deepEqual(corregidaFiesta.guia,propuesta.guia);
    await api('PUT',propuestaRuta,400,{
      ...fiesta,nombre:'Este cambio se deshace',guia:{temperaturaMinC:22,temperaturaMaxC:5}
    },t1);
    assert.equal((await api('GET',propuestaRuta,200,null,t1)).nombre,fiesta.nombre);
    const conGuiaEditada=await api('PUT',propuestaRuta,200,{
      ...fiesta,direccion:'Plaza central',
      guia:{accesibilidad:'Entrada por la plaza.',actividades:[{titulo:'Visitar la plaza'}]}
    },t1);
    assert.equal(conGuiaEditada.guia.altitudMetros,null);
    assert.equal(conGuiaEditada.guia.temperaturaMinC,null);
    assert.equal(conGuiaEditada.guia.accesibilidad,'Entrada por la plaza.');
    assert.deepEqual(conGuiaEditada.guia.recomendaciones,[]);
    assert.deepEqual((await api('GET',propuestaRuta,200,null,t1)).guia,conGuiaEditada.guia);
    const privada=await api('POST','/me/propuestas-lugares',201,{
      ...ficha,nombre:'Exposición de prueba',subtipo:'EVENTO_CULTURAL',mostrarCredito:false,guia:{mejorEpoca:'De prueba.'}
    },t2);
    assert.equal(privada.subtipo,'FESTIVIDAD');
    const sinGuia=await api('PUT','/me/propuestas-lugares/'+privada.id,200,{
      ...ficha,nombre:privada.nombre,guia:{}
    },t2);
    assert.equal(sinGuia.guia,null);
    assert.equal((await api('GET','/me/propuestas-lugares/'+privada.id,200,null,t2)).guia,null);
    for(const id of [propuesta.id,privada.id]){
      await api('PATCH','/admin/lugares/'+id+'/publicacion',200,{estado:'PUBLICADO'},admin);
    }
    const fiestaPublicada=await api('GET','/lugares/'+propuesta.id,200);
    assert.equal(fiestaPublicada.propuestoPor,'Ana María');
    assert.deepEqual(fiestaPublicada.guia,conGuiaEditada.guia);
    const verFoto=await fetch(base+'/lugares/'+propuesta.id+'/foto');
    assert.equal(verFoto.status,200);
    assert.match(verFoto.headers.get('content-type'),/^image\/jpeg/);
    const jpg=await require('sharp')(Buffer.from(await verFoto.arrayBuffer())).metadata();
    assert.equal(jpg.format,'jpeg');
    assert.ok(!Object.hasOwn(fiestaPublicada,'propuestoPorId'));
    assert.ok(!Object.hasOwn(fiestaPublicada,'nombreProponente'));
    assert.equal((await api('GET','/lugares/'+privada.id,200)).propuestoPor,null);
    await api('PUT','/me/propuestas-lugares/'+propuesta.id,409,fiesta,t1);
    assert.ok((await api('GET','/me/propuestas-lugares',200,null,t1)).some(l=>l.id===propuesta.id));
    for(const token of [t1,t2]){
      const motivo=token===t1?'Negocio: Mi café anterior\nTipo: Cafetería\nDistrito: Juliaca\nContacto: contacto@example.com':'Administrar mi negocio';
      const s=await api('POST','/me/solicitudes',201,{motivo},token);
      await api('GET','/me/solicitudes',200,null,token);
      await api('GET','/admin/solicitudes',200,null,admin);
      await api('PATCH','/admin/solicitudes/'+s.id,200,{estado:'APROBADA'},admin);
      assert.equal((await api('GET','/me',200,null,token)).rol,'RESPONSABLE_NEGOCIO');
    }
    const anterior=(await api('GET','/me/borrador-negocio',200,null,t1)).borrador;
    assert.equal(anterior.nombre,'Mi café anterior');
    assert.equal(anterior.distritoAnterior,'Juliaca');
    const c=await crearCuenta('Comerciante');
    const t3=await login(c.correo);
    const datosNegocio={
      nombre:'Café de mi solicitud',subtipo:'SERVICIO',categoriaId:comida.id,
      distritoUbigeo:'211101',contacto:'negocio@example.com'
    };
    await api('POST','/me/solicitudes',400,{datosNegocio:{...datosNegocio,subtipo:'BIEN'}},t3);
    const solicitudNegocio=await api('POST','/me/solicitudes',201,{datosNegocio},t3);
    await api('GET','/me/borrador-negocio',403,null,t3);
    await api('PATCH','/admin/solicitudes/'+solicitudNegocio.id,200,{estado:'APROBADA'},admin);
    const {borrador}=await api('GET','/me/borrador-negocio',200,null,t3);
    assert.equal(borrador.solicitudId,solicitudNegocio.id);
    for(const [campo,valor] of Object.entries(datosNegocio)) assert.equal(borrador[campo],valor);
    assert.equal(borrador.provinciaUbigeo,'2111');
    assert.ok(!Object.hasOwn(borrador,'latitud'));
    assert.equal((await api('GET','/me/borrador-negocio',200,null,t2)).borrador,null);
    const fichaBorrador={...ficha,...datosNegocio,solicitudId:borrador.solicitudId};
    await api('POST','/me/negocios',404,fichaBorrador,t2);
    await api('POST','/me/negocios',400,{...fichaBorrador,latitud:undefined},t3);
    assert.equal((await api('GET','/me/borrador-negocio',200,null,t3)).borrador.solicitudId,borrador.solicitudId);
    const publicaciones=await Promise.all([
      api('POST','/me/negocios',201,fichaBorrador,t3),
      api('POST','/me/negocios',201,fichaBorrador,t3),
    ]);
    assert.equal(publicaciones[0].id,publicaciones[1].id);
    assert.equal(publicaciones[0].estado,'PENDIENTE');
    assert.equal((await api('GET','/me/borrador-negocio',200,null,t3)).borrador,null);
    await api('GET','/lugares/'+publicaciones[0].id,404);
    await api('POST','/me/negocios',400,ficha,t1);
    await api('POST','/me/negocios',400,{...ficha,categoriaId:comida.id,guia:guiaPropuesta},t1);
    await api('POST','/me/negocios',400,{...ficha,categoriaId:otra.id},t1);
    const fichaOferta={...ficha,categoriaId:comida.id,distritoUbigeo:'211101'};
    const n=await api('POST','/me/negocios',201,fichaOferta,t1);
    assert.equal((await api('GET','/me/borrador-negocio',200,null,t1)).borrador,null);
    assert.equal(n.subtipo,'SERVICIO');
    assert.equal(n.grupo,'OFERTAS');
    assert.equal(n.distrito,'Juliaca');
    assert.equal(n.provincia,'San Román');
    await api('POST','/me/negocios',400,{...fichaOferta,categoriaId:hospedaje.id,subtipo:'BIEN'},t2);
    const producto={...fichaOferta,categoriaId:artesanias.id,nombre:'Recuerdos',subtipo:'BIEN',
      unidadPrecio:'UNIDAD',modalidad:'ENVIO',horario:null};
    await api('POST','/me/negocios',400,{...producto,unidadPrecio:'NOCHE'},t2);
    await api('POST','/me/negocios',400,{...producto,modalidad:'CON_RESERVA'},t2);
    await api('POST','/me/negocios',400,{...producto,fotoAdjunta:'YWJjZA=='},t2);
    await api('POST','/me/negocios',400,{...producto,fotoAdjunta,fotoUrl:'https://example.com/foto.jpg'},t2);
    const bien=await api('POST','/me/negocios',201,{...producto,fotoAdjunta},t2);
    assert.equal(bien.subtipo,'BIEN');
    assert.equal(bien.horario,null);
    assert.equal(bien.modalidad,'ENVIO');
    assert.equal(bien.tieneFotoAdjunta,1);
    const corregido=await api('PUT','/me/negocios/'+bien.id,200,{
      ...producto,nombre:'Recuerdos de Puno',fotoUrl:'https://example.com/foto.jpg'
    },t2);
    assert.equal(corregido.tieneFotoAdjunta,0);
    assert.equal(corregido.fotoUrl,'https://example.com/foto.jpg');
    const servicioSimilar=await api('POST','/me/negocios',201,{...fichaOferta,nombre:'Otro café'},t2);
    await api('PATCH','/admin/lugares/'+servicioSimilar.id+'/publicacion',200,{estado:'PUBLICADO'},admin);
    const personalizada=await api('POST','/me/negocios',201,{
      ...fichaOferta,categoriaId:otra.id,nombre:'Apoyo de viaje',categoriaPersonalizada:'Guardado de equipaje'
    },t2);
    assert.equal(personalizada.categoria,'Guardado de equipaje');
    await api('PATCH','/admin/lugares/'+personalizada.id+'/publicacion',200,{estado:'PUBLICADO'},admin);
    assert.ok((await api('GET','/lugares?grupo=OFERTAS&q=equipaje',200)).some(l=>l.id===personalizada.id));
    const reclasificada=await api('PUT','/me/negocios/'+personalizada.id,200,fichaOferta,t2);
    assert.equal(reclasificada.categoriaPersonalizada,null);
    await api('PATCH','/admin/lugares/'+bien.id+'/publicacion',200,{estado:'PUBLICADO'},admin);
    const atr=await api('POST','/admin/atractivos',201,{...ficha,nombre:'Museo'},admin);
    const guiaAdmin='/admin/atractivos/'+atr.id+'/guia';
    const fichaPublica='/lugares/'+atr.id;
    const primeraGuia={
      altitudMetros:3820, temperaturaMinC:4, temperaturaMaxC:16,
      referenciaTemperatura:'Valores ficticios para la prueba', comoLlegar:'Entrada por la plaza.',
      duracionVisitaMinutos:90, actividades:[
        {titulo:'Recorrido guiado',duracionMinutos:40},
        {titulo:'Ver la exposición',descripcion:'Sala principal'}
      ], recomendaciones:['Consulta el horario.','Revisa la disponibilidad.']
    };
    assert.deepEqual(await api('GET',guiaAdmin,200,null,admin),{lugarId:atr.id,guia:null});
    await api('PATCH',guiaAdmin,401,primeraGuia);
    await api('PATCH',guiaAdmin,403,primeraGuia,t1);
    await api('PATCH','/admin/atractivos/'+n.id+'/guia',404,primeraGuia,admin);
    await api('PATCH',guiaAdmin,400,{},admin);
    const guardada=await api('PATCH',guiaAdmin,200,primeraGuia,admin);
    assert.equal(guardada.guia.altitudMetros,3820);
    assert.deepEqual(guardada.guia.actividades.map(a=>a.titulo),['Recorrido guiado','Ver la exposición']);
    assert.deepEqual(guardada.guia.recomendaciones,primeraGuia.recomendaciones);
    assert.ok(!Number.isNaN(Date.parse(guardada.guia.actualizadoEn)));
    await api('GET',fichaPublica,404);
    await api('PATCH',guiaAdmin,400,{temperaturaMinC:17,actividades:[]},admin);
    assert.deepEqual(await api('GET',guiaAdmin,200,null,admin),guardada);
    await Promise.all([
      api('PATCH',guiaAdmin,200,{accesibilidad:'Acceso por el patio.'},admin),
      api('PATCH',guiaAdmin,200,{reservasOPermisos:'Consultar cupos.'},admin)
    ]);
    const parcial=await api('PATCH',guiaAdmin,200,{
      temperaturaMinC:null,actividades:[{titulo:'Ver la exposición'}],recomendaciones:[]
    },admin);
    assert.equal(parcial.guia.temperaturaMinC,null);
    assert.equal(parcial.guia.temperaturaMaxC,16);
    assert.equal(parcial.guia.accesibilidad,'Acceso por el patio.');
    assert.equal(parcial.guia.reservasOPermisos,'Consultar cupos.');
    assert.deepEqual(parcial.guia.actividades,[{titulo:'Ver la exposición',descripcion:null,duracionMinutos:null}]);
    assert.deepEqual(parcial.guia.recomendaciones,[]);
    await api('PUT','/admin/atractivos/'+atr.id,200,{...ficha,nombre:'Museo local'},admin);
    await api('PATCH','/admin/lugares/'+atr.id+'/publicacion',200,{estado:'PUBLICADO'},admin);
    const museoPublicado=await api('GET',fichaPublica,200);
    assert.deepEqual(museoPublicado.guia,parcial.guia);
    await api('PATCH',guiaAdmin,200,{mejorEpoca:'Durante la temporada de actividades.'},admin);
    assert.equal((await api('GET',fichaPublica,200)).estado,'PUBLICADO');
    const museoEnLista=(await api('GET','/lugares?q=Museo',200)).find(l=>l.id===atr.id);
    assert.ok(museoEnLista && !Object.hasOwn(museoEnLista,'guia'));
    assert.ok((await api('GET','/admin/auditoria?limite=100',200,null,admin))
      .some(a=>a.accion==='ACTUALIZAR_GUIA_ATRACTIVO' && a.recursoId===atr.id));
    await api('GET','/admin/lugares?estado=PENDIENTE',200,null,admin);
    assert.equal(n.responsableId,a.id);
    await api('GET','/me/negocios/'+n.id,200,null,t1);
    await api('GET','/me/negocios/'+n.id,404,null,t2);
    await api('PATCH','/admin/usuarios/'+a.id+'/rol',409,{rol:'USUARIO'},admin);
    await api('GET','/lugares/'+n.id,404);
    assert.ok(!(await api('GET','/me/negocios',200,null,t2)).some(l=>l.id===n.id));
    await api('PUT','/me/negocios/'+n.id,404,{...ficha,nombre:'Ajeno'},t2);
    const revision='/admin/lugares/'+n.id+'/publicacion';
    await api('PATCH',revision,403,{estado:'RECHAZADO',motivoRechazo:'Falta indicar el acceso.'},t2);
    await api('PATCH',revision,400,{estado:'RECHAZADO'},admin);
    assert.equal((await api('GET','/me/negocios/'+n.id,200,null,t1)).estado,'PENDIENTE');
    const motivoRechazo='Aclara el horario de atención.';
    await api('PATCH',revision,200,{estado:'RECHAZADO',motivoRechazo},admin);
    const rechazada=await api('GET','/me/negocios/'+n.id,200,null,t1);
    assert.equal(rechazada.estado,'RECHAZADO');
    assert.equal(rechazada.motivoRechazo,motivoRechazo);
    await api('GET','/me/negocios/'+n.id,404,null,t2);
    await api('GET','/lugares/'+n.id,404);
    const corregida=await api('PUT','/me/negocios/'+n.id,200,{...fichaOferta,distritoUbigeo:undefined,nombre:'Mi café'},t1);
    assert.equal(corregida.distritoUbigeo,'211101');
    assert.equal(corregida.estado,'PENDIENTE');
    assert.equal(corregida.motivoRechazo,null);
    await api('PATCH','/admin/lugares/'+n.id+'/publicacion',200,{estado:'PUBLICADO'},admin);
    const negocioPublicado=await api('GET','/lugares/'+n.id,200);
    assert.ok(!Object.hasOwn(negocioPublicado,'motivoRechazo'));
    assert.equal(negocioPublicado.guia,null);
    assert.ok((await api('GET','/lugares?categoriaId='+comida.id,200)).some(l=>l.id===n.id));
    const lugaresFiltrados=await api('GET','/lugares?grupo=LUGARES&subtipo=FESTIVIDAD',200);
    assert.ok(lugaresFiltrados.some(l=>l.id===propuesta.id));
    assert.ok(lugaresFiltrados.every(l=>l.tipo==='ATRACTIVO' && l.subtipo==='FESTIVIDAD'));
    const ofertas=await api('GET','/lugares?grupo=OFERTAS',200);
    assert.ok(ofertas.some(l=>l.id===bien.id) && ofertas.some(l=>l.id===n.id));
    assert.ok(ofertas.every(l=>l.tipo==='NEGOCIO'));
    await api('PUT','/me/favoritos/'+n.id,204,null,t1);
    assert.ok((await api('GET','/me/favoritos',200,null,t1)).some(l=>l.id===n.id));
    assert.ok((await api('GET','/me/recomendaciones',200,null,t1)).some(l=>l.id===servicioSimilar.id));
    await api('DELETE','/me/favoritos/'+n.id,204,null,t1);
    await api('PUT','/lugares/'+n.id+'/mi-resena',400,{puntuacion:6,comentario:'Inválida'},t2);
    const r=await api('PUT','/lugares/'+n.id+'/mi-resena',200,{puntuacion:5,comentario:'Excelente'},t2);
    assert.equal((await api('GET','/lugares/'+n.id,200)).promedio,5);
    const avanzados=await api('GET','/lugares?grupo=OFERTAS&provinciaUbigeo=2111&distritoUbigeo=211101&precioMinCentimos=800&precioMaxCentimos=900&unidadPrecio=CONSUMO&puntuacionMinima=4',200);
    assert.deepEqual(avanzados.map(l=>l.id),[n.id]);
    assert.deepEqual(await api('GET','/lugares?grupo=OFERTAS&precioMaxCentimos=100',200),[]);
    assert.ok((await api('GET','/lugares?q=Juliaca',200)).some(l=>l.id===n.id));
    await api('GET','/lugares?grupo=LUGARES&precioMaxCentimos=100',400);
    await api('GET','/lugares?provinciaUbigeo=2101&distritoUbigeo=211101',400);
    const fiestas=await api('GET','/lugares?grupo=LUGARES&distritoUbigeo=210104&fechaDesde=2027-02-09&fechaHasta=2027-02-28',200);
    assert.deepEqual(fiestas.map(l=>l.id),[propuesta.id]);
    assert.deepEqual(await api('GET','/lugares?grupo=LUGARES&fechaDesde=2027-02-11',200),[]);
    assert.equal((await api('GET','/lugares/'+n.id+'/resenas',200)).length,1);
    await api('PATCH','/admin/resenas/'+r.id,200,{estado:'OCULTA'},admin);
    assert.equal((await api('GET','/lugares/'+n.id+'/resenas',200)).length,0);
    assert.equal((await api('GET','/lugares/'+n.id,200)).promedio,null);
    await api('GET','/admin/resenas',200,null,admin);
    await api('DELETE','/lugares/'+n.id+'/mi-resena',204,null,t2);
    await api('GET','/admin/auditoria',200,null,admin);
    const ajustes={fechaInicio:'2027-01-10',dias:2,presupuestoCentimos:10000};
    const prop=await api('POST','/itinerarios/propuestas',200,{...ajustes,categorias:[cat.id]},t1);
    assert.ok(prop.opciones.length>0);
    const payload={...ajustes,nombre:'Viaje de prueba',paradas:[{dia:1,lugarId:n.id}]};
    const viaje=await api('POST','/itinerarios',201,payload,t1);
    await api('GET','/itinerarios',200,null,t1);
    assert.equal(viaje.paradas[0].latitud,ficha.latitud);
    await api('GET','/itinerarios/'+viaje.id,404,null,t2);
    await api('PUT','/itinerarios/'+viaje.id,404,payload,t2);
    await api('PUT','/itinerarios/'+viaje.id,400,{...payload,paradas:[{dia:1,lugarId:2147483647}]},t1);
    assert.equal((await api('GET','/itinerarios/'+viaje.id,200,null,t1)).paradas.length,1);
    await api('PUT','/itinerarios/'+viaje.id,200,{...payload,paradas:[{dia:2,lugarId:n.id}]},t1);
    await api('DELETE','/itinerarios/'+viaje.id,204,null,t1);
    await api('POST','/auth/logout',204,null,t1);
    await api('GET','/me',401,null,t1);
    const rec=await api('POST','/auth/recuperar',200,{correo:b.correo,codigo:b.codigoRecuperacion,nuevaContrasena:clave+'x'});
    assert.notEqual(rec.codigoRecuperacion,b.codigoRecuperacion);
    await api('GET','/me',401,null,t2);
  } finally {
    await new Promise(resolve=>srv.close(resolve));
    await pool.end();
  }
});
