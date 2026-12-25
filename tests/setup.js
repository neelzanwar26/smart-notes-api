// Force test mode and mock AI before importing env/pool so tests never touch prod DB or real AI APIs
process.env.NODE_ENV = 'test';
process.env.AI_PROVIDER = 'mock';

const pool = require('../src/db/pool');
const { runMigrations } = require('../src/db/migrate');

async function prepareDatabase() {
  await runMigrations();
}

async function resetDatabase() {
  // TRUNCATE ... RESTART IDENTITY CASCADE clears all rows and resets IDs between tests cleanly
  await pool.query('TRUNCATE TABLE note_images, checklist_items, note_tags, notes, tags, users RESTART IDENTITY CASCADE');
}

async function closeDatabase() {
  await pool.end();
}

module.exports = {
  prepareDatabase,
  resetDatabase,
  closeDatabase,
};
