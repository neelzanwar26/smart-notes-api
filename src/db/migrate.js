const fs = require('fs');
const path = require('path');
const pool = require('./pool');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

async function getAppliedMigrations(client) {
  const result = await client.query('SELECT filename FROM schema_migrations');
  return new Set(result.rows.map((row) => row.filename));
}

function listMigrationFiles() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

async function runMigrations() {
  const client = await pool.connect();
  const appliedNow = [];

  try {
    await ensureMigrationsTable(client);
    const applied = await getAppliedMigrations(client);
    const files = listMigrationFiles();

    for (const filename of files) {
      if (applied.has(filename)) {
        continue;
      }

      const filePath = path.join(MIGRATIONS_DIR, filename);
      const sql = fs.readFileSync(filePath, 'utf8');

      // Wrap each migration in a transaction so a failure leaves the database unchanged
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
        await client.query('COMMIT');
        appliedNow.push(filename);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return appliedNow;
  } finally {
    // Always return the client to the pool so the process does not leak connections
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then((applied) => {
      if (applied.length === 0) {
        console.log('No pending migrations.');
      } else {
        console.log(`Applied migrations: ${applied.join(', ')}`);
      }
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}

module.exports = { runMigrations };
