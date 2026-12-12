const {pool,rows}=require('../src/db');
const {encode,recovery,hashCode}=require('../src/credentials');
async function run() {
  const correo=(process.env.ADMIN_EMAIL||'').trim().toLowerCase();
  const password=process.env.ADMIN_PASSWORD||'';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)||password.length<10||password.length>128) throw Error('Configura ADMIN_EMAIL y ADMIN_PASSWORD (10–128 caracteres).');
  const code=recovery();
  await rows("INSERT INTO usuarios(nombre,correo,clave,recuperacion,rol) VALUES(?,?,?,?,'ADMINISTRADOR')",
    ['Administrador',correo,await encode(password),hashCode(code)]);
  console.log('Administrador creado. Guarda su código privado de recuperación:',code);
}
run().catch(e=>{console.error(e.code==='ER_DUP_ENTRY'?'Ese correo ya existe.':e.message);process.exitCode=1;}).finally(()=>pool.end());
