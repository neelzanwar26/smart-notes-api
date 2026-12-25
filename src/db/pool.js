const { Pool } = require('pg');
const env = require('../config/env');

const poolConfig = {
  connectionString: env.databaseUrl,
};

// Managed cloud Postgres hosts (like Neon/Render) require TLS; set DB_SSL=false for internal Docker Postgres (Coolify)
if (env.dbSsl) {
  poolConfig.ssl = { rejectUnauthorized: false };
}

const pool = new Pool(poolConfig);

// Log errors on idle clients instead of crashing silently or printing connection strings
pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message || err.code || 'unknown error');
});

module.exports = pool;
