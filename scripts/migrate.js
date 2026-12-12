const fs = require('node:fs/promises');
const path = require('node:path');
const { pool } = require('../src/db');

async function migrate() {
  const db = await pool.getConnection();
  try {
    const [[lock]] = await db.query("SELECT GET_LOCK(CONCAT('viajando:', LEFT(SHA2(DATABASE(),256),40)),30) AS ok");
    if (lock.ok !== 1) throw new Error('Otra migración está en curso.');
    await db.query('CREATE TABLE IF NOT EXISTS migraciones (archivo VARCHAR(140) PRIMARY KEY, fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');
    const dir = path.join(__dirname,'../migrations');
    for (const file of (await fs.readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
      const [prev] = await db.execute('SELECT archivo FROM migraciones WHERE archivo=?',[file]);
      if (prev.length) continue;
      const sql = await fs.readFile(path.join(dir,file),'utf8');
      for (const stmt of sql.split(';').map(s=>s.trim()).filter(Boolean)) await db.query(stmt);
      await db.execute('INSERT INTO migraciones (archivo) VALUES (?)',[file]);
      console.log('Aplicada:',file);
    }
  } finally {
    db.destroy(); // Cierra la conexión y libera el bloqueo de MySQL.
  }
}

if (require.main === module) migrate().catch(e=>{ console.error(e.message); process.exitCode=1; }).finally(()=>pool.end());
module.exports = { migrate };
