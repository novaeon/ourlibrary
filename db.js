const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('render.com') ? { rejectUnauthorized: false } : false
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS readers (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      avatar TEXT NOT NULL DEFAULT 'red'
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS current_books (
      id SERIAL PRIMARY KEY,
      reader_id INTEGER NOT NULL UNIQUE,
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      current_page INTEGER NOT NULL DEFAULT 0,
      total_pages INTEGER NOT NULL DEFAULT 300,
      color TEXT NOT NULL DEFAULT '#722f37',
      cover_id TEXT DEFAULT NULL,
      use_cover INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (reader_id) REFERENCES readers(id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS shelf_books (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      reader_id INTEGER NOT NULL,
      color TEXT NOT NULL DEFAULT '#722f37',
      height INTEGER NOT NULL DEFAULT 165,
      rating INTEGER NOT NULL DEFAULT 4,
      finished TEXT NOT NULL DEFAULT '',
      cover_id TEXT DEFAULT NULL,
      notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (reader_id) REFERENCES readers(id)
    )
  `);
}

async function all(sql, params = []) {
  const result = await pool.query(sql, params);
  return result.rows;
}

async function get(sql, params = []) {
  const result = await pool.query(sql, params);
  return result.rows[0] || null;
}

async function run(sql, params = []) {
  const result = await pool.query(sql, params);
  return {
    lastInsertRowid: result.rows?.[0]?.id || 0,
    changes: result.rowCount
  };
}

async function end() {
  await pool.end();
}

module.exports = {
  initDb,
  all,
  get,
  run,
  end
};
