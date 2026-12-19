const {pool,rows,transaction}=require('../src/db');
async function seed(){
  await transaction(async db=>{
    const categorias=['Naturaleza','Cultura','Gastronomía','Alojamiento'];
    for(const nombre of categorias){
      await rows('INSERT INTO categorias(nombre) VALUES(?) ON DUPLICATE KEY UPDATE nombre=VALUES(nombre)',[nombre],db);
    }
    const muestras=[
      ['Mirador de muestra','Naturaleza',-15.835,-70.025,0],
      ['Centro cultural de muestra','Cultura',-15.840,-70.029,1200],
      ['Paseo de muestra','Naturaleza',-15.832,-70.021,500]
    ];
    for(const [nombre,categoria,latitud,longitud,precio] of muestras){
      const [c]=await rows('SELECT id FROM categorias WHERE nombre=?',[categoria],db);
      const prev=await rows("SELECT id FROM lugares WHERE nombre=? AND tipo='ATRACTIVO'",[nombre],db);
      if(prev.length) continue;
      await rows(`INSERT INTO lugares(tipo,nombre,categoriaId,descripcion,direccion,zona,distritoUbigeo,latitud,longitud,precioCentimos,unidadPrecio,estado)
        VALUES('ATRACTIVO',?,?,'Ficha ficticia para la demostración del curso.','Dirección de muestra','Puno','210101',?,?,?,'ENTRADA','PUBLICADO')`,
        [nombre,c.id,latitud,longitud,precio],db);
    }
  });
}
seed().then(()=>console.log('Catálogo de muestra preparado.')).catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());
