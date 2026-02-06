const { initDb, run, end } = require('./db');

async function reset() {
  // Drop tables in correct order (foreign key constraints)
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL?.includes('render.com') ? { rejectUnauthorized: false } : false
  });

  await pool.query('DROP TABLE IF EXISTS current_books');
  await pool.query('DROP TABLE IF EXISTS shelf_books');
  await pool.query('DROP TABLE IF EXISTS readers');
  await pool.end();

  console.log('Dropped all tables.');

  // Re-create tables
  await initDb();
  console.log('Created blank database with empty tables.');
  await end();
}

reset().catch(console.error);
