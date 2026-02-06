const { initDb, all, run, end } = require('./db');

// Default data to seed
const DEFAULT_DATA = {
  readers: [
    { name: 'David', current: { title: 'The Wind-Up Bird Chronicle', author: 'Haruki Murakami', currentPage: 224, totalPages: 607, color: '#2c3e50' } },
    { name: 'Emma', current: { title: 'Piranesi', author: 'Susanna Clarke', currentPage: 95, totalPages: 272, color: '#7a8b6f' } }
  ],
  shelf: [
    { title: 'Norwegian Wood', author: 'Haruki Murakami', reader: 'David', color: '#722f37', height: 168, rating: 4, finished: '2025-01' },
    { title: 'Dune', author: 'Frank Herbert', reader: 'David', color: '#c4703f', height: 182, rating: 5, finished: '2025-02' },
    { title: 'Circe', author: 'Madeline Miller', reader: 'Emma', color: '#2d4a3e', height: 155, rating: 5, finished: '2025-02' },
    { title: 'Project Hail Mary', author: 'Andy Weir', reader: 'David', color: '#6b8fa3', height: 175, rating: 5, finished: '2025-03' },
    { title: 'The Secret History', author: 'Donna Tartt', reader: 'Emma', color: '#5b3256', height: 185, rating: 4, finished: '2025-03' },
    { title: 'Klara and the Sun', author: 'Kazuo Ishiguro', reader: 'Emma', color: '#c9a84c', height: 152, rating: 3, finished: '2025-04' },
    { title: 'Sapiens', author: 'Yuval Noah Harari', reader: 'David', color: '#4a6741', height: 178, rating: 4, finished: '2025-04' },
    { title: 'Station Eleven', author: 'Emily St. John Mandel', reader: 'Emma', color: '#8b4f6a', height: 160, rating: 4, finished: '2025-05' },
    { title: 'The Overstory', author: 'Richard Powers', reader: 'David', color: '#3d6b5e', height: 190, rating: 5, finished: '2025-06' },
    { title: 'Educated', author: 'Tara Westover', reader: 'Emma', color: '#b4532a', height: 164, rating: 4, finished: '2025-07' },
    { title: 'Exhalation', author: 'Ted Chiang', reader: 'David', color: '#5a6e8a', height: 148, rating: 5, finished: '2025-08' },
    { title: 'Hamnet', author: "Maggie O'Farrell", reader: 'Emma', color: '#8b7040', height: 158, rating: 4, finished: '2025-08' },
    { title: 'Pachinko', author: 'Min Jin Lee', reader: 'David', color: '#9c5a3c', height: 180, rating: 5, finished: '2025-09' },
    { title: 'The Midnight Library', author: 'Matt Haig', reader: 'Emma', color: '#2c3e6b', height: 156, rating: 3, finished: '2025-10' },
    { title: 'The Name of the Wind', author: 'Patrick Rothfuss', reader: 'David', color: '#2a4a3a', height: 192, rating: 5, finished: '2025-11' },
    { title: 'Beloved', author: 'Toni Morrison', reader: 'Emma', color: '#5c2a2a', height: 162, rating: 5, finished: '2025-12' },
  ]
};

async function seed() {
  await initDb();

  // Check if data already exists
  const existingReaders = await all('SELECT COUNT(*) as count FROM readers');
  if (existingReaders[0]?.count > 0) {
    console.log('Database already seeded. Skipping...');
    await end();
    process.exit(0);
  }

  console.log('Seeding database...');

  // Insert readers and their current books
  for (const reader of DEFAULT_DATA.readers) {
    const result = await run('INSERT INTO readers (name) VALUES ($1) RETURNING id', [reader.name]);
    const readerId = result.lastInsertRowid;

    if (reader.current) {
      await run(`
        INSERT INTO current_books (reader_id, title, author, current_page, total_pages, color)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        readerId,
        reader.current.title,
        reader.current.author,
        reader.current.currentPage,
        reader.current.totalPages,
        reader.current.color
      ]);
    }
  }

  // Insert shelf books
  for (const book of DEFAULT_DATA.shelf) {
    const reader = await all('SELECT id FROM readers WHERE name = $1', [book.reader]);
    if (reader[0]) {
      await run(`
        INSERT INTO shelf_books (title, author, reader_id, color, height, rating, finished)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `, [
        book.title,
        book.author,
        reader[0].id,
        book.color,
        book.height,
        book.rating,
        book.finished
      ]);
    }
  }

  console.log('Database seeded successfully!');
  console.log(`  - ${DEFAULT_DATA.readers.length} readers`);
  console.log(`  - ${DEFAULT_DATA.shelf.length} shelf books`);
  await end();
}

seed().catch(console.error);
