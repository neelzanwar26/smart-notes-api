const pool = require('../db/pool');

// Use correlated subqueries for checklist and images so joining tags never multiplies rows.
// Never select note_images.data (BYTEA) in list or detail JSON responses.
const NOTE_SELECT_WITH_RELATIONS = `
  SELECT n.id, n.user_id, n.title, n.content, n.summary,
         n.is_pinned, n.color, n.created_at, n.updated_at,
         COALESCE(ARRAY_AGG(t.name ORDER BY t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags,
         COALESCE(
           (
             SELECT json_agg(
               json_build_object(
                 'id', c.id,
                 'text', c.text,
                 'is_checked', c.is_checked,
                 'position', c.position
               ) ORDER BY c.position, c.id
             )
             FROM checklist_items c
             WHERE c.note_id = n.id
           ),
           '[]'::json
         ) AS checklist,
         COALESCE(
           (
             SELECT json_agg(
               json_build_object(
                 'id', img.id,
                 'filename', img.filename,
                 'mime_type', img.mime_type,
                 'size_bytes', img.size_bytes,
                 'created_at', img.created_at
               ) ORDER BY img.created_at, img.id
             )
             FROM note_images img
             WHERE img.note_id = n.id
           ),
           '[]'::json
         ) AS images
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

async function replaceChecklistItems(client, noteId, checklist) {
  await client.query('DELETE FROM checklist_items WHERE note_id = $1', [noteId]);

  for (let index = 0; index < checklist.length; index += 1) {
    const item = checklist[index];
    await client.query(
      `INSERT INTO checklist_items (note_id, text, is_checked, position)
       VALUES ($1, $2, $3, $4)`,
      [noteId, item.text, Boolean(item.is_checked), index],
    );
  }
}

async function fetchNoteWithRelations(client, id, userId) {
  const result = await client.query(
    `${NOTE_SELECT_WITH_RELATIONS}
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
    `${NOTE_SELECT_WITH_RELATIONS}
     WHERE ${whereClause}
     GROUP BY n.id
     ORDER BY n.is_pinned DESC, n.created_at DESC, n.id DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    listParams,
  );

  return { notes: notesResult.rows, total };
}

async function findByIdAndUser(id, userId) {
  return fetchNoteWithRelations(pool, id, userId);
}

async function create({ userId, title, content, tags, isPinned, color, checklist }) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const insertResult = await client.query(
      `INSERT INTO notes (user_id, title, content, is_pinned, color)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [userId, title, content, isPinned, color],
    );
    const noteId = insertResult.rows[0].id;

    if (tags.length > 0) {
      await replaceNoteTags(client, noteId, userId, tags);
    }

    if (checklist.length > 0) {
      await replaceChecklistItems(client, noteId, checklist);
    }

    const note = await fetchNoteWithRelations(client, noteId, userId);
    await client.query('COMMIT');
    return note;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function update({ id, userId, title, content, tags, isPinned, color, checklist }) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // COALESCE keeps existing column values when a field is omitted (passed as null),
    // while still allowing content to be updated to an empty string ''
    const updateResult = await client.query(
      `UPDATE notes
       SET title = COALESCE($1, title),
           content = COALESCE($2, content),
           is_pinned = COALESCE($3, is_pinned),
           color = COALESCE($4, color),
           updated_at = now()
       WHERE id = $5 AND user_id = $6
       RETURNING id`,
      [title ?? null, content ?? null, isPinned ?? null, color ?? null, id, userId],
    );

    if (updateResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    // Only replace tags or checklist when the client explicitly sent them (including [])
    if (tags !== undefined) {
      await replaceNoteTags(client, id, userId, tags);
    }

    if (checklist !== undefined) {
      await replaceChecklistItems(client, id, checklist);
    }

    const note = await fetchNoteWithRelations(client, id, userId);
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

  return fetchNoteWithRelations(pool, id, userId);
}

async function remove(id, userId) {
  const result = await pool.query(
    'DELETE FROM notes WHERE id = $1 AND user_id = $2 RETURNING id',
    [id, userId],
  );
  return result.rowCount > 0;
}

async function countImagesByNote(noteId, userId) {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM note_images
     WHERE note_id = $1 AND user_id = $2`,
    [noteId, userId],
  );
  return result.rows[0].total;
}

async function addImage({ noteId, userId, filename, mimeType, sizeBytes, data }) {
  const result = await pool.query(
    `INSERT INTO note_images (note_id, user_id, filename, mime_type, size_bytes, data)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, filename, mime_type, size_bytes, created_at`,
    [noteId, userId, filename, mimeType, sizeBytes, data],
  );
  return result.rows[0];
}

async function findImageByIdAndUser(noteId, imageId, userId) {
  const result = await pool.query(
    `SELECT id, filename, mime_type, size_bytes, data, created_at
     FROM note_images
     WHERE note_id = $1 AND id = $2 AND user_id = $3`,
    [noteId, imageId, userId],
  );
  return result.rows[0] || null;
}

async function findImagesWithDataByNote(noteId, userId) {
  const result = await pool.query(
    `SELECT id, filename, mime_type, size_bytes, data, created_at
     FROM note_images
     WHERE note_id = $1 AND user_id = $2
     ORDER BY created_at, id`,
    [noteId, userId],
  );
  return result.rows;
}

async function removeImage(noteId, imageId, userId) {
  const result = await pool.query(
    'DELETE FROM note_images WHERE note_id = $1 AND id = $2 AND user_id = $3 RETURNING id',
    [noteId, imageId, userId],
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
  countImagesByNote,
  addImage,
  findImageByIdAndUser,
  findImagesWithDataByNote,
  removeImage,
};
