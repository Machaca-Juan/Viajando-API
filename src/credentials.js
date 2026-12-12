const crypto=require('node:crypto');
const scrypt=require('node:util').promisify(crypto.scrypt);
let derivacionesActivas=0;
async function derive(password,salt) {
  if(derivacionesActivas>=2) throw Object.assign(Error('Servicio ocupado. Inténtalo de nuevo.'),{status:503});
  derivacionesActivas++;
  try {
    return await scrypt(password,salt,32,{N:131072,r:8,p:1,maxmem:192*1024*1024});
  } finally {
    derivacionesActivas--;
  }
}
async function encode(password) {
  const salt=crypto.randomBytes(16).toString('hex');
  return salt+':'+(await derive(password,salt)).toString('hex');
}
async function matches(password,stored) {
  const [salt,hex]=stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hex,'hex'),await derive(password,salt));
}
const hashCode=code=>crypto.createHash('sha256').update(code).digest('hex');
const recovery=()=>crypto.randomBytes(24).toString('base64url');
module.exports={encode,matches,hashCode,recovery};
