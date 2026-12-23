const pool = require('../db/pool');

const NOTE_SELECT_WITH_TAGS = `
  SELECT n.id, n.user_id, n.title, n.content, n.summary, n.created_at, n.updated_at,
         COALESCE(ARRAY_AGG(t.name ORDER BY t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags
  FROM notes n
  LEFT JOIN note_tags nt ON nt.note_id = n.id
  LEFT JOIN tags t ON t.id = nt.tag_id
`;

// Escape LIKE/ILIKE wildcards so searching for "100%" or "foo_bar" matches literally
function escapeLikePattern(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

function buildListFilters({ userId, search, tag }) {
  const conditions = ['n.user_id = $1'];
  const params = [userId];

  if (search) {
    params.push(`%${escapeLikePattern(search)}%`);
    const searchIdx = params.length;
    conditions.push(`(n.title ILIKE $${searchIdx} ESCAPE '\\' OR n.content ILIKE $${searchIdx} ESCAPE '\\')`);
  }

  if (tag) {
    params.push(tag);
    const tagIdx = params.length;
    // Use EXISTS instead of INNER JOIN so matched notes still return all of their tags
    conditions.push(`
      EXISTS (
        SELECT 1
        FROM note_tags filter_nt
        JOIN tags filter_t ON filter_t.id = filter_nt.tag_id
        WHERE filter_nt.note_id = n.id
          AND filter_t.user_id = $1
          AND filter_t.name = $${tagIdx}
      )
    `);
  }

  return { whereClause: conditions.join(' AND '), params };
}

async function replaceNoteTags(client, noteId, userId, tags) {
  await client.query('DELETE FROM note_tags WHERE note_id = $1', [noteId]);

  for (const name of tags) {
    // DO UPDATE returns the existing tag id on conflict; DO NOTHING would return no row
    const tagResult = await client.query(
      `INSERT INTO tags (user_id, name)
       VALUES ($1, $2)
       ON CONFLICT (user_id, name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [userId, name],
    );
    const tagId = tagResult.rows[0].id;

    await client.query(
      `INSERT INTO note_tags (note_id, tag_id)
       VALUES ($1, $2)
       ON CONFLICT (note_id, tag_id) DO NOTHING`,
      [noteId, tagId],
    );
  }
}

async function fetchNoteWithTags(client, id, userId) {
  const result = await client.query(
    `${NOTE_SELECT_WITH_TAGS}
     WHERE n.id = $1 AND n.user_id = $2
     GROUP BY n.id`,
    [id, userId],
  );
  return result.rows[0] || null;
}

async function findAllByUser({ userId, search, tag, page, limit }) {
  const { whereClause, params } = buildListFilters({ userId, search, tag });

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM notes n
     WHERE ${whereClause}`,
    params,
  );
  const total = countResult.rows[0].total;

  const offset = (page - 1) * limit;
  const listParams = [...params, limit, offset];
  const limitIdx = listParams.length - 1;
  const offsetIdx = listParams.length;

  const notesResult = await pool.query(
    `${NOTE_SELECT_WITH_TAGS}
     WHERE ${whereClause}
     GROUP BY n.id
     ORDER BY n.created_at DESC, n.id DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    listParams,
  );

  return { notes: notesResult.rows, total };
}

async function findByIdAndUser(id, userId) {
  return fetchNoteWithTags(pool, id, userId);
}

async function create({ userId, title, content, tags }) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const insertResult = await client.query(
      `INSERT INTO notes (user_id, title, content)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [userId, title, content],
    );
    const noteId = insertResult.rows[0].id;

    if (tags.length > 0) {
      await replaceNoteTags(client, noteId, userId, tags);
    }

    const note = await fetchNoteWithTags(client, noteId, userId);
    await client.query('COMMIT');
    return note;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function update({ id, userId, title, content, tags }) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // COALESCE keeps existing column values when a field is omitted (passed as null),
    // while still allowing content to be updated to an empty string ''
    const updateResult = await client.query(
      `UPDATE notes
       SET title = COALESCE($1, title),
           content = COALESCE($2, content),
           updated_at = now()
       WHERE id = $3 AND user_id = $4
       RETURNING id`,
      [title ?? null, content ?? null, id, userId],
    );

    if (updateResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    // Only touch tags when the client explicitly sent a tags array (including [])
    if (tags !== undefined) {
      await replaceNoteTags(client, id, userId, tags);
    }

    const note = await fetchNoteWithTags(client, id, userId);
    await client.query('COMMIT');
    return note;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function updateSummary(id, userId, summary) {
  const result = await pool.query(
    `UPDATE notes
     SET summary = $1,
         updated_at = now()
     WHERE id = $2 AND user_id = $3
     RETURNING id`,
    [summary, id, userId],
  );

  if (result.rowCount === 0) {
    return null;
  }

  return fetchNoteWithTags(pool, id, userId);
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
  updateSummary,
  remove,
};
