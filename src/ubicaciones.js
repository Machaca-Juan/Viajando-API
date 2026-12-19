const {rows}=require('./db');
const {T,endpoint,fail}=require('./http');

const ubigeoProvincia={...T.text(4,4),pattern:'^21[0-9]{2}$'};
const ubigeoDistrito={...T.text(6,6),pattern:'^21[0-9]{4}$'};

endpoint('get','/ubicaciones/provincias','Provincias y distritos de Puno',{},async()=>{
  const registros=await rows(`SELECT p.ubigeo,p.nombre,d.ubigeo AS distritoUbigeo,d.nombre AS distrito
    FROM provincias p JOIN distritos d ON d.provinciaUbigeo=p.ubigeo ORDER BY p.nombre,d.nombre`);
  const provincias=new Map();
  for(const r of registros){
    if(!provincias.has(r.ubigeo)) provincias.set(r.ubigeo,{ubigeo:r.ubigeo,nombre:r.nombre,distritos:[]});
    provincias.get(r.ubigeo).distritos.push({ubigeo:r.distritoUbigeo,nombre:r.distrito});
  }
  return [...provincias.values()];
});

async function ubicacionFicha(b,db,anterior) {
  const ubigeo=b.distritoUbigeo??anterior?.distritoUbigeo??null;
  const [distrito]=ubigeo?await rows('SELECT nombre FROM distritos WHERE ubigeo=?',[ubigeo],db):[];
  if(ubigeo && !distrito) fail(400,'Selecciona un distrito de Puno.');
  const zona=b.zona??distrito?.nombre;
  if(!zona) fail(400,'Indica una zona o selecciona un distrito.');
  return {distritoUbigeo:ubigeo,zona};
}

module.exports={ubigeoProvincia,ubigeoDistrito,ubicacionFicha};
