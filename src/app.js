const express = require('express');
const pool = require('./db/pool');
const apiRoutes = require('./routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Parse incoming JSON request bodies into req.body
app.use(express.json());

// Kept outside /api/v1 so hosting platforms and uptime monitors can probe it directly
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.status(200).json({ data: { status: 'ok', database: 'up' } });
  } catch (err) {
    console.error('Health check database error:', err.message || err.code || 'unknown error');
    return res.status(503).json({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database is unavailable',
      },
    });
  }
});

app.use('/api/v1', apiRoutes);

// Catch unmatched routes and centralize all error responses
app.use(notFound);
app.use(errorHandler);

// Exported separately from server.js so tests can call Supertest without opening a port
module.exports = app;
