const { prepareDatabase, resetDatabase, closeDatabase } = require('./setup');
const request = require('supertest');
const app = require('../src/app');

describe('Auth API', () => {
  beforeAll(async () => {
    await prepareDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('GET /health', () => {
    it('returns 200 with database status up', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        data: { status: 'ok', database: 'up' },
      });
    });
  });

  describe('POST /api/v1/auth/register', () => {
    it('registers a new user and normalizes email without returning password_hash', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: '  Alice@Example.COM ', password: 'password123' });

      expect(res.status).toBe(201);
      expect(res.body.data).toEqual({
        id: expect.any(Number),
        email: 'alice@example.com',
      });
      expect(res.body.data.password_hash).toBeUndefined();
    });

    it('returns 409 for duplicate email regardless of casing', async () => {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'alice@example.com', password: 'password123' });

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'ALICE@example.com', password: 'anotherpassword' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_EXISTS');
    });

    it('returns 400 with validation details for a short password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'alice@example.com', password: 'short' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(res.body.error.details)).toBe(true);
    });

    it('returns 400 for an invalid email', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'not-an-email', password: 'password123' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    beforeEach(async () => {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'alice@example.com', password: 'password123' });
    });

    it('returns a JWT token for valid credentials', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'alice@example.com', password: 'password123' });

      expect(res.status).toBe(200);
      expect(typeof res.body.data.token).toBe('string');
      expect(res.body.data.token.split('.')).toHaveLength(3);
    });

    it('returns the exact same 401 message for wrong email and wrong password', async () => {
      const wrongPasswordRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'alice@example.com', password: 'wrongpassword' });

      const wrongEmailRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@example.com', password: 'password123' });

      expect(wrongPasswordRes.status).toBe(401);
      expect(wrongEmailRes.status).toBe(401);
      expect(wrongPasswordRes.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(wrongEmailRes.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(wrongPasswordRes.body.error.message).toBe(wrongEmailRes.body.error.message);
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('returns 401 when no token is provided', async () => {
      const res = await request(app).get('/api/v1/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('returns 401 when token is invalid', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer invalid-token');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('returns the current user without password_hash when authenticated', async () => {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'alice@example.com', password: 'password123' });

      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'alice@example.com', password: 'password123' });

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.data.token}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.email).toBe('alice@example.com');
      expect(meRes.body.data.id).toEqual(expect.any(Number));
      expect(meRes.body.data.password_hash).toBeUndefined();
    });
  });
});
