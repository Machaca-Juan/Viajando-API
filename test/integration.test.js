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
      ...ficha,nombre:'Fiesta de prueba',subtipo:'FESTIVIDAD',
      fechaInicio:'2027-02-02',fechaFin:'2027-02-10',mostrarCredito:true
    };
    await api('POST','/me/propuestas-lugares',401,fiesta);
    await api('POST','/me/propuestas-lugares',400,{...fiesta,fechaFin:'2027-01-31'},t1);
    await api('POST','/me/propuestas-lugares',400,{...fiesta,subtipo:'BIEN'},t1);
    await api('POST','/me/propuestas-lugares',400,{...fiesta,categoriaId:hospedaje.id},t1);
    await api('POST','/me/propuestas-lugares',400,{...fiesta,propuestoPorId:b.id},t1);
    const propuesta=await api('POST','/me/propuestas-lugares',201,{...fiesta,fotoAdjunta},t1);
    assert.equal(propuesta.tieneFotoAdjunta,1);
    await api('GET','/lugares/'+propuesta.id+'/foto',404);
    assert.equal(propuesta.propuestoPorId,a.id);
    assert.equal(propuesta.estado,'PENDIENTE');
    assert.equal(propuesta.fechaInicio,fiesta.fechaInicio);
    assert.equal(propuesta.grupo,'LUGARES');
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
    const privada=await api('POST','/me/propuestas-lugares',201,{
      ...ficha,nombre:'Exposición de prueba',subtipo:'EVENTO_CULTURAL',mostrarCredito:false
    },t2);
    assert.equal(privada.subtipo,'FESTIVIDAD');
    for(const id of [propuesta.id,privada.id]){
      await api('PATCH','/admin/lugares/'+id+'/publicacion',200,{estado:'PUBLICADO'},admin);
    }
    const fiestaPublicada=await api('GET','/lugares/'+propuesta.id,200);
    assert.equal(fiestaPublicada.propuestoPor,'Ana María');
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
      const s=await api('POST','/me/solicitudes',201,{motivo:'Administrar mi negocio'},token);
      await api('GET','/me/solicitudes',200,null,token);
      await api('GET','/admin/solicitudes',200,null,admin);
      await api('PATCH','/admin/solicitudes/'+s.id,200,{estado:'APROBADA'},admin);
      assert.equal((await api('GET','/me',200,null,token)).rol,'RESPONSABLE_NEGOCIO');
    }
    await api('POST','/me/negocios',400,ficha,t1);
    await api('POST','/me/negocios',400,{...ficha,categoriaId:otra.id},t1);
    const fichaOferta={...ficha,categoriaId:comida.id};
    const n=await api('POST','/me/negocios',201,fichaOferta,t1);
    assert.equal(n.subtipo,'SERVICIO');
    assert.equal(n.grupo,'OFERTAS');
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
    await api('PUT','/admin/atractivos/'+atr.id,200,{...ficha,nombre:'Museo local'},admin);
    await api('PATCH','/admin/lugares/'+atr.id+'/publicacion',200,{estado:'PUBLICADO'},admin);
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
    const corregida=await api('PUT','/me/negocios/'+n.id,200,{...fichaOferta,nombre:'Mi café'},t1);
    assert.equal(corregida.estado,'PENDIENTE');
    assert.equal(corregida.motivoRechazo,null);
    await api('PATCH','/admin/lugares/'+n.id+'/publicacion',200,{estado:'PUBLICADO'},admin);
    assert.ok(!Object.hasOwn(await api('GET','/lugares/'+n.id,200),'motivoRechazo'));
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
