const pool = require('../db/pool');

const NOTE_COLUMNS = 'id, user_id, title, content, summary, created_at, updated_at';

async function findAllByUser(userId) {
  const result = await pool.query(
    `SELECT ${NOTE_COLUMNS}
     FROM notes
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return result.rows;
}

async function findByIdAndUser(id, userId) {
  // Scope every lookup by user_id so ownership is enforced at the SQL layer
  const result = await pool.query(
    `SELECT ${NOTE_COLUMNS}
     FROM notes
     WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
  return result.rows[0] || null;
}

async function create({ userId, title, content }) {
  const result = await pool.query(
    `INSERT INTO notes (user_id, title, content)
     VALUES ($1, $2, $3)
     RETURNING ${NOTE_COLUMNS}`,
    [userId, title, content],
  );
  return result.rows[0];
}

async function update({ id, userId, title, content }) {
  // COALESCE keeps existing column values when a field is omitted (passed as null),
  // while still allowing content to be updated to an empty string ''
  const result = await pool.query(
    `UPDATE notes
     SET title = COALESCE($1, title),
         content = COALESCE($2, content),
         updated_at = now()
     WHERE id = $3 AND user_id = $4
     RETURNING ${NOTE_COLUMNS}`,
    [title ?? null, content ?? null, id, userId],
  );
  return result.rows[0] || null;
}

async function remove(id, userId) {
  const result = await pool.query(
    'DELETE FROM notes WHERE id = $1 AND user_id = $2 RETURNING id',
    [id, userId],
  );
  return result.rowCount > 0;
}

module.exports = {
  findAllByUser,
  findByIdAndUser,
  create,
  update,
  remove,
};
