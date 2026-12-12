require('dotenv').config();
const mysql = require('mysql2/promise');

if (!process.env.DATABASE_URL) throw new Error('Configura DATABASE_URL.');
const url = new URL(process.env.DATABASE_URL);
if (url.protocol !== 'mysql:' || url.pathname.length < 2) throw new Error('DATABASE_URL debe indicar una base MySQL.');
const pool = mysql.createPool({
  host: url.hostname, port: Number(url.port || 3306),
  user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
  database: decodeURIComponent(url.pathname.slice(1)), connectionLimit: 8,
  charset: 'utf8mb4', timezone: 'Z', dateStrings: true, decimalNumbers: true
});

async function rows(sql, args = [], db = pool) {
  const [result] = await db.execute(sql, args);
  return result;
}

async function transaction(work) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const result = await work(db);
    await db.commit();
    return result;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

module.exports = { pool, rows, transaction };
