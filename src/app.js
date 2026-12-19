const express=require('express');
const swagger=require('swagger-ui-express');
const {pool,rows}=require('./db');
const {router,paths,endpoint,parsearJson}=require('./http');
require('./routes/cuentas');
require('./routes/lugares');
require('./routes/comunidad');
require('./routes/viajes');

if (Buffer.byteLength(process.env.JWT_SECRET||'')<32) throw Error('Configura JWT_SECRET con al menos 32 bytes aleatorios.');
const app=express();
app.disable('x-powered-by');
app.use(parsearJson);
app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('Cache-Control','no-store');next();});
// Protección básica de una instancia. En múltiples réplicas usar un limitador compartido.
const intentos=new Map();
const ventana=10*60*1000;
const timer=setInterval(()=>{for(const [k,v] of intentos) if(v.hasta<=Date.now()) intentos.delete(k);},ventana);
timer.unref();
if(process.env.TRUST_PROXY_HOPS) app.set('trust proxy',Number(process.env.TRUST_PROXY_HOPS));
app.use(['/api/v1/auth/login','/api/v1/auth/registro','/api/v1/auth/recuperar'],(req,res,next)=>{
  if(req.method!=='POST') return next();
  const key=req.ip;
  let contador=intentos.get(key);
  if(!contador || contador.hasta<=Date.now()){contador={n:0,hasta:Date.now()+ventana};intentos.set(key,contador);}
  if(++contador.n>40) return res.status(429).json({error:'Espera unos minutos antes de reintentar.'});
  next();
});
endpoint('get','/health','Servicio disponible',{},async()=>({servicio:'Viajando API',estado:'ok'}));
endpoint('get','/ready','Base conectada con migración aplicada',{},async()=>{
  try {
    const requeridas=['001_inicial.sql','002_motivo_rechazo.sql','003_catalogo_y_propuestas.sql','004_categorias_por_grupo.sql','005_tipos_ofertas_y_fotos.sql','006_ubigeo_puno.sql','007_guias_atractivos.sql','008_borradores_negocio.sql'];
    const datos=await rows('SELECT archivo FROM migraciones WHERE archivo IN ('+requeridas.map(()=>'?').join(',')+')',requeridas);
    if(datos.length!==requeridas.length) throw Error();
    return {estado:'listo'};
  } catch {throw Object.assign(new Error('Base de datos no disponible o sin migrar.'),{status:503});}
});
const spec={openapi:'3.0.3',info:{title:'Viajando API',version:'1.0.0',description:'Importes en céntimos de sol. JWT Bearer. Catálogo, viajes y cuentas.'},
 servers:[{url:'/api/v1'}],components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer',bearerFormat:'JWT'}}},paths};
require('./openapi').documentar(spec);
app.get('/openapi.json',(req,res)=>res.json(spec));
app.use('/docs',swagger.serve,swagger.setup(spec));
app.use('/api/v1',router);
app.use((req,res)=>res.status(404).json({error:'Ruta no encontrada.'}));
app.use((e,req,res,next)=>{
  let status=e.status||500,message=e.message;
  if(e.code==='ER_DUP_ENTRY'){status=409;message='El recurso ya existe.';}
  if(e.code==='ER_NO_REFERENCED_ROW_2'){status=400;message='Referencia inexistente.';}
  if(e.code==='ER_LOCK_DEADLOCK' || e.code==='ER_LOCK_WAIT_TIMEOUT'){status=409;message='La operación coincidió con otro cambio. Reintenta.';}
  if(status===500){console.error('Error interno:',e.code||e.name);message='Error interno.';}
  if(e.type==='entity.too.large') message='La solicitud supera el tamaño permitido.';
  if(e.type==='entity.parse.failed') message='JSON inválido.';
  res.status(status).json({error:message});
});
module.exports={app,spec,pool};
