const crypto=require('node:crypto');
const jwt=require('jsonwebtoken');
const {T,endpoint,fail}=require('../http');
const {rows,transaction}=require('../db');
const {encode,matches,hashCode,recovery}=require('../credentials');
const {bodyDatosNegocio,prepararSolicitudNegocio}=require('../borradoresNegocio');

const login=T.obj({correo:T.email,contrasena:T.password});
endpoint('post','/auth/registro','Registrar una cuenta de usuario',{status:201,
  body:T.obj({nombre:T.text(100),...login.properties})},async({body:b})=>{
  const codigoRecuperacion=recovery();
  const r=await rows('INSERT INTO usuarios(nombre,correo,clave,recuperacion) VALUES(?,?,?,?)',
    [b.nombre,b.correo,await encode(b.contrasena),hashCode(codigoRecuperacion)]);
  return {id:r.insertId,nombre:b.nombre,correo:b.correo,rol:'USUARIO',codigoRecuperacion};
});
endpoint('post','/auth/login','Abrir una sesión de siete días',{body:login},async({body:b})=>{
  const [u]=await rows('SELECT id,nombre,correo,rol,clave FROM usuarios WHERE correo=?',[b.correo]);
  if(!u || !await matches(b.contrasena,u.clave)) fail(401,'Credenciales incorrectas.');
  const id=crypto.randomUUID();
  await transaction(async db=>{
    const [actual]=await rows('SELECT clave FROM usuarios WHERE id=? FOR UPDATE',[u.id],db);
    if(actual.clave!==u.clave) fail(401,'Credenciales incorrectas.');
    await rows('INSERT INTO sesiones(id,usuarioId,expira) VALUES(?,?,UTC_TIMESTAMP()+INTERVAL 7 DAY)',[id,u.id],db);
  });
  const token=jwt.sign({},process.env.JWT_SECRET,{subject:String(u.id),issuer:'viajando',jwtid:id,algorithm:'HS256',expiresIn:'7d'});
  delete u.clave;
  return {token,expiresIn:604800,usuario:u};
});
endpoint('post','/auth/logout','Cerrar esta sesión',{auth:true,status:204},async({user})=>{
  await rows('DELETE FROM sesiones WHERE id=?',[user.sesion]);
});
endpoint('post','/auth/recuperar','Recuperar acceso y renovar código de respaldo',{
  body:T.obj({correo:T.email,codigo:T.text(100),nuevaContrasena:T.password})},async({body:b})=>{
  const nuevo=recovery();
  await transaction(async db=>{
    const [u]=await rows('SELECT id FROM usuarios WHERE correo=? AND recuperacion=? FOR UPDATE',[b.correo,hashCode(b.codigo)],db);
    if(!u) fail(400,'Datos de recuperación inválidos.');
    await rows('UPDATE usuarios SET clave=?,recuperacion=? WHERE id=?',[await encode(b.nuevaContrasena),hashCode(nuevo),u.id],db);
    await rows('DELETE FROM sesiones WHERE usuarioId=?',[u.id],db);
  });
  return {codigoRecuperacion:nuevo};
});
endpoint('get','/me','Mi perfil',{auth:true},async({user:{id,nombre,correo,rol}})=>({id,nombre,correo,rol}));
endpoint('patch','/me','Cambiar mi nombre',{auth:true,body:T.obj({nombre:T.text(100)})},async({user,body})=>{
  await rows('UPDATE usuarios SET nombre=? WHERE id=?',[body.nombre,user.id]);
  return {id:user.id,nombre:body.nombre,correo:user.correo,rol:user.rol};
});
endpoint('post','/me/solicitudes','Solicitar el rol de responsable',{auth:'USUARIO',status:201,
  body:T.obj({motivo:T.text(600,5),datosNegocio:bodyDatosNegocio},[])},
 async({user,body})=>transaction(async db=>{
  const [u]=await rows('SELECT rol FROM usuarios WHERE id=? FOR UPDATE',[user.id],db);
  if(u.rol!=='USUARIO') fail(409,'La cuenta ya tiene otro rol.');
  const prev=await rows("SELECT id FROM solicitudes WHERE usuarioId=? AND estado='PENDIENTE'",[user.id],db);
  if(prev.length) fail(409,'Ya hay una solicitud pendiente.');
  if(!body.datosNegocio && !body.motivo) fail(400,'Completa los datos del negocio.');
  const preparada=body.datosNegocio?await prepararSolicitudNegocio(body.datosNegocio,db):null;
  const r=await rows('INSERT INTO solicitudes(usuarioId,motivo) VALUES(?,?)',[user.id,preparada?.motivo??body.motivo],db);
  if(preparada) await rows('INSERT INTO borradores_negocio(solicitudId,datos) VALUES(?,?)',[r.insertId,JSON.stringify(preparada.datos)],db);
  return {id:r.insertId,estado:'PENDIENTE'};
}));
endpoint('get','/me/solicitudes','Ver mis solicitudes',{auth:true},({user})=>
  rows('SELECT id,motivo,estado,creado FROM solicitudes WHERE usuarioId=? ORDER BY id DESC',[user.id]));
