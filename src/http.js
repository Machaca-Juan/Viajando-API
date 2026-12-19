const express = require('express');
const { rows } = require('./db');
const jwt = require('jsonwebtoken');

const router = express.Router();
const paths = {};
const parserNormal = express.json({limit:'100kb'});
const parserFoto = express.json({limit:'650kb'});
const rutasFoto = new Map();

function parsearJson(req,res,next) {
  if (rutasFoto.get(req.method)?.some(ruta=>ruta.test(req.path))) return next();
  return parserNormal(req,res,next);
}
const T = {
  text: (maxLength, minLength = 1) => ({type:'string', minLength, maxLength}),
  int: (minimum = 1, maximum = 2147483647) => ({type:'integer',minimum,maximum}),
  num: (minimum,maximum) => ({type:'number',minimum,maximum}),
  enum: (...values) => ({type:'string',enum:values}),
  bool: () => ({type:'boolean'}),
  arr: (items,maxItems) => ({type:'array',items,maxItems}),
  obj: (properties, required = Object.keys(properties)) => ({type:'object',properties,required,additionalProperties:false}),
  nullable: schema => ({...schema,nullable:true}),
  email: {type:'string',format:'email',maxLength:254},
  date: {type:'string',format:'date'},
  password: {type:'string',format:'password',minLength:10,maxLength:128}
};
const pageFields = {limite:T.int(1,100),offset:T.int(0,1000000)};
function fail(status,message) { throw Object.assign(new Error(message),{status}); }
function check(schema, value, label, query=false) {
  const bad = () => fail(400,'Valor inválido: '+label);
  if (schema.nullable && value === null) return null;
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return bad();
    const out = {};
    for (const k of schema.required) if (!Object.hasOwn(value,k)) fail(400,'Falta: '+label+'.'+k);
    for (const k of Object.keys(value)) {
      if (!Object.hasOwn(schema.properties,k)) fail(400,'Campo desconocido: '+k);
      out[k] = check(schema.properties[k],value[k],label+'.'+k,query);
    }
    return out;
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value) || value.length>schema.maxItems) return bad();
    return value.map((x,i)=>check(schema.items,x,label+'['+i+']'));
  }
  if (schema.type === 'boolean') {
    return typeof value==='boolean'?value:bad();
  }
  if (schema.type === 'integer' || schema.type === 'number') {
    if (query && typeof value==='string' && value.trim()!=='') value=Number(value);
    if (!Number.isFinite(value) || (schema.type==='integer' && !Number.isInteger(value)) ||
        value<schema.minimum || value>schema.maximum) return bad();
    return value;
  }
  if (typeof value!=='string') return bad();
  if (schema.format!=='password') value=value.trim();
  if (value.length<(schema.minLength||0) || value.length>(schema.maxLength||Infinity)) return bad();
  if (schema.enum && !schema.enum.includes(value)) return bad();
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) return bad();
  if (schema.format==='email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return bad();
  if (schema.format==='uri') {
    let url; try {url=new URL(value);} catch { return bad(); }
    if (url.protocol!=='https:' || url.username || url.password) return bad();
  }
  if (schema.format==='date') {
    const d=new Date(value+'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(d.valueOf()) ||
        d.toISOString().slice(0,10)!==value || value<'1000-01-01') return bad();
  }
  return schema.format==='email'?value.toLowerCase():value;
}

async function identity(req) {
  const token=(req.get('authorization')||'').match(/^Bearer (\S+)$/i)?.[1];
  let claims;
  try { claims=jwt.verify(token,process.env.JWT_SECRET,{algorithms:['HS256'],issuer:'viajando'}); }
  catch { fail(401,'Inicia sesión nuevamente.'); }
  const [u]=await rows(`SELECT u.id,u.nombre,u.correo,u.rol,s.id AS sesion
    FROM sesiones s JOIN usuarios u ON u.id=s.usuarioId
    WHERE s.id=? AND u.id=? AND s.expira>UTC_TIMESTAMP()`,[claims.jti,Number(claims.sub)]);
  if (!u) fail(401,'Sesión caducada.');
  return u;
}

function endpoint(method,path,summary,opts,fn) {
  const names=[...path.matchAll(/:(\w+)/g)].map(m=>m[1]);
  const docPath=path.replace(/:(\w+)/g,'{$1}');
  const status=opts.status||200;
  const query=opts.query||{};
  if(opts.foto){
    const rutas=rutasFoto.get(method.toUpperCase())??[];
    rutas.push(new RegExp('^/api/v1'+path.replace(/:\w+/g,'[^/]+')+'/?$','i'));
    rutasFoto.set(method.toUpperCase(),rutas);
  }
  paths[docPath] ||= {};
  paths[docPath][method]={
    summary, tags:[opts.tag || path.split('/')[1]],security:opts.auth?[{bearerAuth:[]}]:[],
    description: opts.auth && opts.auth!==true?'Rol requerido: '+opts.auth:undefined,
    parameters:[...names.map(name=>({name,in:'path',required:true,schema:T.int()})),
      ...Object.entries(query).map(([name,schema])=>({name,in:'query',required:false,schema}))],
    requestBody:opts.body?{required:true,content:{'application/json':{schema:opts.body}}}:undefined,
    responses:{[status]:{description:status===204?'Sin cuerpo':'Respuesta JSON'},default:{description:'Error JSON con campo error'}}
  };
  router[method](path,async(req,res,next)=>{
    try {
      if (opts.auth) {
        req.user=await identity(req);
        if (opts.auth!==true && req.user.rol!==opts.auth) fail(403,'Permiso insuficiente.');
      }
      for(const name of names) req.params[name]=check(T.int(),req.params[name],name,true);
      req.filtros=check(T.obj(query,[]),req.query,'query',true);
      if (opts.foto) await new Promise((resolve,reject)=>parserFoto(req,res,error=>error?reject(error):resolve()));
      if (opts.body) req.body=check(opts.body,req.body,'body');
      const result=await fn(req);
      if(status===204) res.status(204).end();
      else if(opts.media) res.status(status).type(opts.media).send(result);
      else res.status(status).json(result);
    } catch(e) {next(e);}
  });
}
const page = q => [q.limite??30,q.offset??0];
// Los límites ya son enteros acotados; no se interpolan datos libres.
const limit = q => {const [n,start]=page(q);return ' LIMIT '+n+' OFFSET '+start;};
async function audit(db,actor,accion,id) {
  await rows('INSERT INTO auditoria(actorId,accion,recursoId) VALUES(?,?,?)',[actor,accion,id],db);
}
module.exports={router,paths,T,check,endpoint,fail,pageFields,limit,audit,parsearJson};
