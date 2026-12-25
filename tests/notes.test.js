const { prepareDatabase, resetDatabase, closeDatabase } = require('./setup');
const request = require('supertest');
const app = require('../src/app');

async function registerAndLogin(email, password = 'password123') {
  await request(app).post('/api/v1/auth/register').send({ email, password });
  const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
  return loginRes.body.data.token;
}

describe('Notes API', () => {
  let tokenA;
  let tokenB;

  beforeAll(async () => {
    await prepareDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
    tokenA = await registerAndLogin('alice@example.com');
    tokenB = await registerAndLogin('bob@example.com');
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('returns 401 when accessing notes without a token', async () => {
    const res = await request(app).get('/api/v1/notes');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('creates, reads, updates, and deletes a note with normalized tags', async () => {
    const createRes = await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Postgres Guide',
        content: 'Use parameterized SQL queries. Always use transactions for tags.',
        tags: [' Backend ', 'postgres', 'BACKEND'],
      });

    expect(createRes.status).toBe(201);
    const noteId = createRes.body.data.id;
    expect(createRes.body.data.title).toBe('Postgres Guide');
    expect(createRes.body.data.tags).toEqual(['backend', 'postgres']);
    expect(createRes.body.data.summary).toBeNull();

    const getRes = await request(app)
      .get(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.id).toBe(noteId);
    expect(getRes.body.data.tags).toEqual(['backend', 'postgres']);

    // Partial update without tags leaves existing tags untouched
    const patchContentRes = await request(app)
      .patch(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ content: 'Updated content.' });

    expect(patchContentRes.status).toBe(200);
    expect(patchContentRes.body.data.title).toBe('Postgres Guide');
    expect(patchContentRes.body.data.content).toBe('Updated content.');
    expect(patchContentRes.body.data.tags).toEqual(['backend', 'postgres']);

    // Replacing tags updates the full tag set in a transaction
    const patchTagsRes = await request(app)
      .patch(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ tags: ['Interview'] });

    expect(patchTagsRes.status).toBe(200);
    expect(patchTagsRes.body.data.tags).toEqual(['interview']);

    // Passing [] clears all tags
    const clearTagsRes = await request(app)
      .patch(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ tags: [] });

    expect(clearTagsRes.status).toBe(200);
    expect(clearTagsRes.body.data.tags).toEqual([]);

    const deleteRes = await request(app)
      .delete(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(deleteRes.status).toBe(204);

    const afterDeleteRes = await request(app)
      .get(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(afterDeleteRes.status).toBe(404);
  });

  it('returns 404 (not 403) when another user tries to read, update, delete, or summarize a note', async () => {
    const createRes = await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Private Note', content: 'Top secret.' });

    const noteId = createRes.body.data.id;

    const getRes = await request(app)
      .get(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    const patchRes = await request(app)
      .patch(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ title: 'Hijacked' });
    const deleteRes = await request(app)
      .delete(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    const summarizeRes = await request(app)
      .post(`/api/v1/notes/${noteId}/summarize`)
      .set('Authorization', `Bearer ${tokenB}`);
    const listRes = await request(app)
      .get('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(getRes.status).toBe(404);
    expect(patchRes.status).toBe(404);
    expect(deleteRes.status).toBe(404);
    expect(summarizeRes.status).toBe(404);
    expect(listRes.body.data).toEqual([]);
    expect(listRes.body.meta.total).toBe(0);
  });

  it('validates body, params, and query parameters', async () => {
    const missingTitleRes = await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ content: 'No title here' });

    const badIdRes = await request(app)
      .get('/api/v1/notes/not-a-number')
      .set('Authorization', `Bearer ${tokenA}`);

    const badLimitRes = await request(app)
      .get('/api/v1/notes?limit=100')
      .set('Authorization', `Bearer ${tokenA}`);

    const emptyPatchRes = await request(app)
      .patch('/api/v1/notes/1')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});

    expect(missingTitleRes.status).toBe(400);
    expect(badIdRes.status).toBe(400);
    expect(badLimitRes.status).toBe(400);
    expect(emptyPatchRes.status).toBe(400);
  });

  it('supports pagination, case-insensitive search, and tag filtering', async () => {
    const notesToCreate = [
      { title: 'Node Basics', content: 'Event loop overview', tags: ['node', 'backend'] },
      { title: 'SQL Joins', content: 'PostgreSQL 100% coverage', tags: ['sql', 'backend'] },
      { title: 'Docker Intro', content: 'Containers and images', tags: ['devops'] },
    ];

    for (const note of notesToCreate) {
      await request(app)
        .post('/api/v1/notes')
        .set('Authorization', `Bearer ${tokenA}`)
        .send(note);
    }

    const page1Res = await request(app)
      .get('/api/v1/notes?page=1&limit=2')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(page1Res.status).toBe(200);
    expect(page1Res.body.data).toHaveLength(2);
    expect(page1Res.body.meta).toEqual({ page: 1, limit: 2, total: 3 });

    const page2Res = await request(app)
      .get('/api/v1/notes?page=2&limit=2')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(page2Res.status).toBe(200);
    expect(page2Res.body.data).toHaveLength(1);
    expect(page2Res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });

    // Search matches content case-insensitively and escapes literal '%'
    const searchRes = await request(app)
      .get('/api/v1/notes?search=100%25')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].title).toBe('SQL Joins');

    // Filtering by tag still returns every tag belonging to each matched note
    const tagRes = await request(app)
      .get('/api/v1/notes?tag=SQL')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(tagRes.status).toBe(200);
    expect(tagRes.body.data).toHaveLength(1);
    expect(tagRes.body.data[0].tags).toEqual(['backend', 'sql']);
    expect(tagRes.body.meta.total).toBe(1);
  });

  it('generates and stores a summary using the mock provider', async () => {
    const createRes = await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Summary Test',
        content: 'Express 5 forwards async errors automatically. That removes boilerplate try/catch blocks.',
      });

    const noteId = createRes.body.data.id;

    const summarizeRes = await request(app)
      .post(`/api/v1/notes/${noteId}/summarize`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(summarizeRes.status).toBe(200);
    expect(summarizeRes.body.data.summary).toBe('Express 5 forwards async errors automatically.');

    const getRes = await request(app)
      .get(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(getRes.body.data.summary).toBe('Express 5 forwards async errors automatically.');
  });

  it('supports checklists, pinning, and color accents with pinned-first sorting', async () => {
    const olderRes = await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Checklist Note',
        content: 'Sprint tasks',
        color: 'emerald',
        is_pinned: true,
        checklist: [
          { text: 'Write migration', is_checked: true },
          { text: 'Add tests', is_checked: false },
        ],
      });

    await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Newer Unpinned', content: 'Regular note' });

    expect(olderRes.status).toBe(201);
    expect(olderRes.body.data.is_pinned).toBe(true);
    expect(olderRes.body.data.color).toBe('emerald');
    expect(olderRes.body.data.checklist).toHaveLength(2);
    expect(olderRes.body.data.checklist[0]).toMatchObject({ text: 'Write migration', is_checked: true, position: 0 });
    expect(olderRes.body.data.checklist[1]).toMatchObject({ text: 'Add tests', is_checked: false, position: 1 });

    // Pinned note stays first even though a newer unpinned note was created after it
    const listRes = await request(app)
      .get('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(listRes.body.data[0].title).toBe('Checklist Note');
    expect(listRes.body.data[1].title).toBe('Newer Unpinned');

    // Updating checklist replaces it atomically
    const noteId = olderRes.body.data.id;
    const patchRes = await request(app)
      .patch(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        checklist: [{ text: 'Add tests', is_checked: true }],
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.checklist).toHaveLength(1);
    expect(patchRes.body.data.checklist[0]).toMatchObject({ text: 'Add tests', is_checked: true });
  });

  it('uploads, fetches, protects, and deletes images in PostgreSQL BYTEA', async () => {
    const createRes = await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Image Note', content: 'Has a PNG attachment' });

    const noteId = createRes.body.data.id;

    // Minimal valid 1x1 PNG buffer
    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );

    // Reject spoofed file claiming to be image/png with non-PNG bytes
    const fakeRes = await request(app)
      .post(`/api/v1/notes/${noteId}/images`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', Buffer.from('not really a png file at all'), {
        filename: 'fake.png',
        contentType: 'image/png',
      });

    expect(fakeRes.status).toBe(400);
    expect(fakeRes.body.error.code).toBe('INVALID_IMAGE');

    // Upload valid PNG
    const uploadRes = await request(app)
      .post(`/api/v1/notes/${noteId}/images`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', validPng, {
        filename: 'dot.png',
        contentType: 'image/png',
      });

    expect(uploadRes.status).toBe(201);
    const imageId = uploadRes.body.data.id;
    expect(uploadRes.body.data.filename).toBe('dot.png');
    expect(uploadRes.body.data.mime_type).toBe('image/png');
    expect(uploadRes.body.data.data).toBeUndefined();

    // User A can fetch raw binary image
    const fetchRes = await request(app)
      .get(`/api/v1/notes/${noteId}/images/${imageId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(fetchRes.status).toBe(200);
    expect(fetchRes.headers['content-type']).toBe('image/png');

    // User B gets 404 on User A's image
    const otherFetchRes = await request(app)
      .get(`/api/v1/notes/${noteId}/images/${imageId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(otherFetchRes.status).toBe(404);

    // Delete image
    const delRes = await request(app)
      .delete(`/api/v1/notes/${noteId}/images/${imageId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delRes.status).toBe(204);
  });

  it('exports notes to PDF, DOCX, Markdown, and plain text and blocks other users', async () => {
    const createRes = await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Release Checklist',
        content: 'Ship the Smart Notes v2 release.',
        tags: ['release', 'docs'],
        color: 'indigo',
        checklist: [
          { text: 'Verify tests', is_checked: true },
          { text: 'Deploy app', is_checked: false },
        ],
      });

    const noteId = createRes.body.data.id;

    // Upload a PNG so binary embedding in PDF and DOCX is also exercised
    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    await request(app)
      .post(`/api/v1/notes/${noteId}/images`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', validPng, { filename: 'pixel.png', contentType: 'image/png' });

    const parseBinary = (res, callback) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    };

    const pdfRes = await request(app)
      .get(`/api/v1/notes/${noteId}/export?format=pdf`)
      .set('Authorization', `Bearer ${tokenA}`)
      .buffer(true)
      .parse(parseBinary);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect(pdfRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const docxRes = await request(app)
      .get(`/api/v1/notes/${noteId}/export?format=docx`)
      .set('Authorization', `Bearer ${tokenA}`)
      .buffer(true)
      .parse(parseBinary);
    expect(docxRes.status).toBe(200);
    expect(docxRes.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    // OOXML .docx files are ZIP archives beginning with "PK"
    expect(docxRes.body.subarray(0, 2).toString('ascii')).toBe('PK');

    const mdRes = await request(app)
      .get(`/api/v1/notes/${noteId}/export?format=md`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(mdRes.status).toBe(200);
    expect(mdRes.text).toContain('# Release Checklist');
    expect(mdRes.text).toContain('- [x] Verify tests');

    const txtRes = await request(app)
      .get(`/api/v1/notes/${noteId}/export?format=txt`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(txtRes.status).toBe(200);
    expect(txtRes.text).toContain('Release Checklist');

    const badFormatRes = await request(app)
      .get(`/api/v1/notes/${noteId}/export?format=exe`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(badFormatRes.status).toBe(400);

    const otherUserExportRes = await request(app)
      .get(`/api/v1/notes/${noteId}/export?format=pdf`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(otherUserExportRes.status).toBe(404);
  });
});
