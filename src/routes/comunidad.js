const {T,endpoint,fail,limit,pageFields,audit}=require('../http');
const {rows,transaction}=require('../db');
const {uno,selectLugar,ADMIN}=require('./lugares');

endpoint('get','/me/favoritos','Listar favoritos disponibles',{auth:true,query:pageFields},({user,filtros})=>
 rows(selectLugar+" JOIN favoritos f ON f.lugarId=l.id WHERE f.usuarioId=? AND l.estado='PUBLICADO' ORDER BY l.nombre,l.id"+limit(filtros),[user.id]));
endpoint('put','/me/favoritos/:id','Guardar favorito por ID de lugar',{auth:true,status:204},async({user,params})=>{
  await uno(params.id);
  await rows('INSERT INTO favoritos(usuarioId,lugarId) VALUES(?,?) ON DUPLICATE KEY UPDATE lugarId=VALUES(lugarId)',[user.id,params.id]);
});
endpoint('delete','/me/favoritos/:id','Quitar favorito',{auth:true,status:204},({user,params})=>
 rows('DELETE FROM favoritos WHERE usuarioId=? AND lugarId=?',[user.id,params.id]));
endpoint('get','/me/recomendaciones','Lugares publicados de categorías favoritas',{auth:true,query:pageFields},({user,filtros})=>
 rows(selectLugar+` WHERE l.estado='PUBLICADO' AND l.categoriaId IN (
 SELECT p.categoriaId FROM favoritos f JOIN lugares p ON p.id=f.lugarId WHERE f.usuarioId=? AND p.estado='PUBLICADO')
 AND NOT EXISTS(SELECT 1 FROM favoritos f WHERE f.usuarioId=? AND f.lugarId=l.id)
 ORDER BY l.nombre,l.id`+limit(filtros),[user.id,user.id]));
endpoint('get','/lugares/:id/resenas','Reseñas visibles del lugar',{query:pageFields},async({params,filtros})=>{
  await uno(params.id);
  return rows('SELECT r.id,u.nombre AS autor,r.puntuacion,r.comentario FROM resenas r JOIN usuarios u ON u.id=r.usuarioId WHERE r.lugarId=? AND r.visible=1 ORDER BY r.id DESC'+limit(filtros),[params.id]);
});
endpoint('put','/lugares/:id/mi-resena','Crear o editar mi reseña',{auth:true,body:T.obj({puntuacion:T.int(1,5),comentario:T.text(1000)})},
 async({params,user,body})=>{
  await uno(params.id);
  await rows(`INSERT INTO resenas(usuarioId,lugarId,puntuacion,comentario) VALUES(?,?,?,?)
    ON DUPLICATE KEY UPDATE puntuacion=VALUES(puntuacion),comentario=VALUES(comentario)`,
    [user.id,params.id,body.puntuacion,body.comentario]);
  const [r]=await rows('SELECT id,lugarId,puntuacion,comentario,visible FROM resenas WHERE usuarioId=? AND lugarId=?',[user.id,params.id]);
  return r;
});
endpoint('delete','/lugares/:id/mi-resena','Eliminar mi reseña',{auth:true,status:204},({user,params})=>
  rows('DELETE FROM resenas WHERE usuarioId=? AND lugarId=?',[user.id,params.id]));
endpoint('get','/admin/resenas','Revisar reseñas',{auth:ADMIN,query:pageFields},({filtros})=>
 rows('SELECT * FROM resenas ORDER BY id DESC'+limit(filtros)));
endpoint('patch','/admin/resenas/:id','Moderar visibilidad',{auth:ADMIN,body:T.obj({estado:T.enum('VISIBLE','OCULTA')})},
 async({user,params,body})=>transaction(async db=>{
  const r=await rows('UPDATE resenas SET visible=? WHERE id=?',[body.estado==='VISIBLE',params.id],db);
  if(!r.affectedRows) fail(404,'Reseña no encontrada.');
  await audit(db,user.id,'RESENA_'+body.estado,params.id);
  return {id:params.id,estado:body.estado};
}));
