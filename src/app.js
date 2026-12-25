const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const env = require('./config/env');
const pool = require('./db/pool');
const apiRoutes = require('./routes');
const { generalLimiter } = require('./middleware/rateLimiters');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

function parseCorsOrigin(rawOrigin) {
  if (rawOrigin === '*') {
    return '*';
  }
  return rawOrigin.split(',').map((origin) => origin.trim()).filter(Boolean);
}

const app = express();

// Behind Render's proxy, trust the first hop so rate limiters see the real client IP
if (env.nodeEnv === 'production') {
  app.set('trust proxy', 1);
}

// Allow blob: URLs in img-src so authenticated image previews fetched via Bearer token can render safely
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", 'data:', 'blob:'],
      },
    },
  }),
);
app.use(cors({ origin: parseCorsOrigin(env.corsOrigin) }));

// Skip HTTP request logs during automated tests to keep Jest output clean.
// Morgan logs method/path/status/time only — never bodies or Authorization headers.
if (env.nodeEnv !== 'test') {
  app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
}

// Cap JSON body size to protect memory from oversized payloads
app.use(express.json({ limit: '100kb' }));

// Kept outside /api/v1 and before rate limiting so uptime probes are never throttled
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

// Serve the interactive web UI before API rate limiters so static assets never burn API quota
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api/v1', generalLimiter, apiRoutes);

// Catch unmatched routes and centralize all error responses
app.use(notFound);
app.use(errorHandler);

// Exported separately from server.js so tests can call Supertest without opening a port
module.exports = app;
