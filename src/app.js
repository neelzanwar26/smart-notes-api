const express = require('express');

const app = express();

// Parse incoming JSON request bodies into req.body
app.use(express.json());

// Kept outside /api/v1 so hosting platforms and uptime monitors can probe it directly.
// Phase 1 will replace this stub with a live PostgreSQL connectivity check.
app.get('/health', (req, res) => {
  res.status(200).json({ data: { status: 'ok' } });
});

// Exported separately from server.js so tests can call Supertest without opening a port
module.exports = app;
