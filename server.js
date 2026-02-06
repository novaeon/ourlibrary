const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const { initDb, all, get, run } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Cookie options
const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  maxAge: 365 * 24 * 60 * 60 * 1000 // 1 year
};

// ============ Identity Endpoints ============

// GET /api/me - Check who is logged in
app.get('/api/me', async (req, res) => {
  const readerId = req.cookies.reader_id;
  if (!readerId) {
    return res.json(null);
  }

  const reader = await get('SELECT id, name, avatar FROM readers WHERE id = $1', [readerId]);
  res.json(reader || null);
});

// POST /api/login - Set reader cookie
app.post('/api/login', async (req, res) => {
  const { name } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Name required' });
  }

  const reader = await get('SELECT id, name, avatar FROM readers WHERE name = $1', [name]);
  if (!reader) {
    return res.status(404).json({ error: 'Reader not found' });
  }

  res.cookie('reader_id', reader.id, COOKIE_OPTIONS);
  res.json(reader);
});

// POST /api/logout - Clear reader cookie
app.post('/api/logout', (req, res) => {
  res.clearCookie('reader_id');
  res.json({ success: true });
});

// ============ Data Endpoints ============

// POST /api/readers - Create a new reader
app.post('/api/readers', async (req, res) => {
  const { name, avatar } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Name required' });
  }

  // Check if reader already exists
  const existing = await get('SELECT id FROM readers WHERE name = $1', [name.trim()]);
  if (existing) {
    return res.status(409).json({ error: 'Reader already exists' });
  }

  const result = await run('INSERT INTO readers (name, avatar) VALUES ($1, $2) RETURNING id', [name.trim(), avatar || 'red']);
  const reader = await get('SELECT id, name, avatar FROM readers WHERE id = $1', [result.lastInsertRowid]);
  res.json(reader);
});

// DELETE /api/readers/:id - Delete a reader and their data
app.delete('/api/readers/:id', async (req, res) => {
  const readerId = parseInt(req.params.id);

  // Delete reader's current book
  await run('DELETE FROM current_books WHERE reader_id = $1', [readerId]);

  // Delete reader's shelf books
  await run('DELETE FROM shelf_books WHERE reader_id = $1', [readerId]);

  // Delete reader
  await run('DELETE FROM readers WHERE id = $1', [readerId]);

  // Clear cookie if deleting self
  if (req.cookies.reader_id == readerId) {
    res.clearCookie('reader_id');
  }

  res.json({ success: true });
});

// GET /api/readers - All readers with their current book
app.get('/api/readers', async (req, res) => {
  const readers = await all('SELECT id, name, avatar FROM readers');

  const result = [];
  for (const reader of readers) {
    const currentBook = await get(`
      SELECT id, title, author, current_page as "currentPage", total_pages as "totalPages", color, cover_id as "coverId", use_cover as "useCover"
      FROM current_books WHERE reader_id = $1
    `, [reader.id]);

    result.push({
      ...reader,
      current: currentBook || null
    });
  }

  res.json(result);
});

// PUT /api/readers/:id/current - Start/change current book
app.put('/api/readers/:id/current', async (req, res) => {
  const readerId = parseInt(req.params.id);
  const currentUserId = parseInt(req.cookies.reader_id);

  if (currentUserId !== readerId) {
    return res.status(403).json({ error: 'You can only modify your own books' });
  }

  const { title, author, totalPages, color, coverId, useCover } = req.body;

  if (!title) {
    return res.status(400).json({ error: 'Title required' });
  }

  // Delete existing current book if any
  await run('DELETE FROM current_books WHERE reader_id = $1', [readerId]);

  // Insert new current book
  const result = await run(`
    INSERT INTO current_books (reader_id, title, author, current_page, total_pages, color, cover_id, use_cover)
    VALUES ($1, $2, $3, 0, $4, $5, $6, $7) RETURNING id
  `, [readerId, title, author || '', totalPages || 300, color || '#722f37', coverId || null, useCover ? 1 : 0]);

  const book = await get(`
    SELECT id, title, author, current_page as "currentPage", total_pages as "totalPages", color, cover_id as "coverId", use_cover as "useCover"
    FROM current_books WHERE id = $1
  `, [result.lastInsertRowid]);

  res.json(book);
});

// PATCH /api/readers/:id/current - Update page progress
app.patch('/api/readers/:id/current', async (req, res) => {
  const readerId = parseInt(req.params.id);
  const currentUserId = parseInt(req.cookies.reader_id);

  if (currentUserId !== readerId) {
    return res.status(403).json({ error: 'You can only modify your own books' });
  }

  const { currentPage } = req.body;

  if (currentPage === undefined) {
    return res.status(400).json({ error: 'currentPage required' });
  }

  await run('UPDATE current_books SET current_page = $1 WHERE reader_id = $2', [currentPage, readerId]);

  const book = await get(`
    SELECT id, title, author, current_page as "currentPage", total_pages as "totalPages", color, cover_id as "coverId", use_cover as "useCover"
    FROM current_books WHERE reader_id = $1
  `, [readerId]);

  res.json(book);
});

// DELETE /api/readers/:id/current - Put down book
app.delete('/api/readers/:id/current', async (req, res) => {
  const readerId = parseInt(req.params.id);
  const currentUserId = parseInt(req.cookies.reader_id);

  if (currentUserId !== readerId) {
    return res.status(403).json({ error: 'You can only modify your own books' });
  }

  await run('DELETE FROM current_books WHERE reader_id = $1', [readerId]);
  res.json({ success: true });
});

// POST /api/readers/:id/finish - Finish book and move to shelf
app.post('/api/readers/:id/finish', async (req, res) => {
  const readerId = parseInt(req.params.id);
  const currentUserId = parseInt(req.cookies.reader_id);

  if (currentUserId !== readerId) {
    return res.status(403).json({ error: 'You can only modify your own books' });
  }

  const { rating, finished } = req.body;

  // Get current book
  const currentBook = await get(`
    SELECT title, author, color, cover_id as "cover_id" FROM current_books WHERE reader_id = $1
  `, [readerId]);

  if (!currentBook) {
    return res.status(404).json({ error: 'No current book' });
  }

  // Add to shelf with random height
  const height = 140 + Math.round(Math.random() * 55);
  const result = await run(`
    INSERT INTO shelf_books (title, author, reader_id, color, height, rating, finished, cover_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id
  `, [
    currentBook.title,
    currentBook.author,
    readerId,
    currentBook.color,
    height,
    rating || 4,
    finished || '',
    currentBook.cover_id
  ]);

  // Delete current book
  await run('DELETE FROM current_books WHERE reader_id = $1', [readerId]);

  const shelfBook = await get(`
    SELECT sb.id, sb.title, sb.author, sb.color, sb.height, sb.rating, sb.finished, sb.notes,
           r.name as reader, sb.reader_id as "readerId", sb.cover_id as "coverId"
    FROM shelf_books sb
    JOIN readers r ON sb.reader_id = r.id
    WHERE sb.id = $1
  `, [result.lastInsertRowid]);

  res.json(shelfBook);
});

// GET /api/shelf - All shelf books (optional reader filter)
app.get('/api/shelf', async (req, res) => {
  const { reader } = req.query;

  let books;
  if (reader) {
    books = await all(`
      SELECT sb.id, sb.title, sb.author, sb.color, sb.height, sb.rating, sb.finished, sb.notes,
             r.name as reader, sb.reader_id as "readerId", sb.cover_id as "coverId"
      FROM shelf_books sb
      JOIN readers r ON sb.reader_id = r.id
      WHERE r.name = $1
    `, [reader]);
  } else {
    books = await all(`
      SELECT sb.id, sb.title, sb.author, sb.color, sb.height, sb.rating, sb.finished, sb.notes,
             r.name as reader, sb.reader_id as "readerId", sb.cover_id as "coverId"
      FROM shelf_books sb
      JOIN readers r ON sb.reader_id = r.id
    `);
  }

  res.json(books);
});

// POST /api/shelf - Add a past read directly to shelf
app.post('/api/shelf', async (req, res) => {
  const { title, author, readerId, color, height, rating, finished, coverId } = req.body;

  if (!title || !readerId) {
    return res.status(400).json({ error: 'Title and readerId required' });
  }

  const result = await run(`
    INSERT INTO shelf_books (title, author, reader_id, color, height, rating, finished, cover_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id
  `, [
    title,
    author || '',
    readerId,
    color || '#722f37',
    height || (140 + Math.round(Math.random() * 55)),
    rating || 4,
    finished || '',
    coverId || null
  ]);

  const book = await get(`
    SELECT sb.id, sb.title, sb.author, sb.color, sb.height, sb.rating, sb.finished, sb.notes,
           r.name as reader, sb.reader_id as "readerId", sb.cover_id as "coverId"
    FROM shelf_books sb
    JOIN readers r ON sb.reader_id = r.id
    WHERE sb.id = $1
  `, [result.lastInsertRowid]);

  res.json(book);
});

// PATCH /api/shelf/:id - Update shelf book (rating, finished date, color, notes)
app.patch('/api/shelf/:id', async (req, res) => {
  const bookId = parseInt(req.params.id);
  const { rating, finished, color, notes } = req.body;

  if (rating !== undefined) {
    await run('UPDATE shelf_books SET rating = $1 WHERE id = $2', [rating, bookId]);
  }
  if (finished !== undefined) {
    await run('UPDATE shelf_books SET finished = $1 WHERE id = $2', [finished, bookId]);
  }
  if (color !== undefined) {
    await run('UPDATE shelf_books SET color = $1 WHERE id = $2', [color, bookId]);
  }
  if (notes !== undefined) {
    await run('UPDATE shelf_books SET notes = $1 WHERE id = $2', [notes, bookId]);
  }

  const book = await get(`
    SELECT sb.id, sb.title, sb.author, sb.color, sb.height, sb.rating, sb.finished, sb.notes,
           r.name as reader, sb.reader_id as "readerId", sb.cover_id as "coverId"
    FROM shelf_books sb
    JOIN readers r ON sb.reader_id = r.id
    WHERE sb.id = $1
  `, [bookId]);

  res.json(book);
});

// DELETE /api/shelf/:id - Remove book from shelf
app.delete('/api/shelf/:id', async (req, res) => {
  const bookId = parseInt(req.params.id);
  await run('DELETE FROM shelf_books WHERE id = $1', [bookId]);
  res.json({ success: true });
});

// Start server after initializing database
initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
