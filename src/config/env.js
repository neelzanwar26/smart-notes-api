const dotenv = require('dotenv');

// Load .env without overriding values already set by the host environment (e.g. Render, CI)
dotenv.config();

const VALID_NODE_ENVS = ['development', 'test', 'production'];
const VALID_AI_PROVIDERS = ['mock', 'openai'];

function requireEnv(name) {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function parsePort(rawPort) {
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: "${rawPort}". Expected an integer between 1 and 65535.`);
  }
  return port;
}

function parseOptionalBoolean(rawValue, fallback) {
  if (rawValue === undefined || rawValue.trim() === '') {
    return fallback;
  }
  const normalized = rawValue.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new Error(`Invalid DB_SSL value: "${rawValue}". Expected "true" or "false".`);
}

const nodeEnv = (process.env.NODE_ENV || 'development').trim();
if (!VALID_NODE_ENVS.includes(nodeEnv)) {
  throw new Error(`Invalid NODE_ENV: "${nodeEnv}". Expected one of: ${VALID_NODE_ENVS.join(', ')}.`);
}

const aiProvider = (process.env.AI_PROVIDER || 'mock').trim().toLowerCase();
if (!VALID_AI_PROVIDERS.includes(aiProvider)) {
  throw new Error(`Invalid AI_PROVIDER: "${aiProvider}". Expected one of: ${VALID_AI_PROVIDERS.join(', ')}.`);
}

// Require only the database URL for the active environment so production does not need TEST_DATABASE_URL
const databaseUrl = nodeEnv === 'test'
  ? requireEnv('TEST_DATABASE_URL')
  : requireEnv('DATABASE_URL');

const aiApiKey = aiProvider === 'mock'
  ? (process.env.AI_API_KEY || '').trim()
  : requireEnv('AI_API_KEY');

const aiModel = aiProvider === 'mock'
  ? (process.env.AI_MODEL || '').trim()
  : requireEnv('AI_MODEL');

const env = {
  nodeEnv,
  port: parsePort(process.env.PORT || '3000'),
  databaseUrl,
  // Default to SSL in production for managed hosts (Neon/Render); set DB_SSL=false for internal Docker Postgres (e.g. Coolify)
  dbSsl: parseOptionalBoolean(process.env.DB_SSL, nodeEnv === 'production'),
  jwtSecret: requireEnv('JWT_SECRET'),
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN || '1h').trim(),
  corsOrigin: (process.env.CORS_ORIGIN || '*').trim(),
  aiProvider,
  aiApiKey,
  aiModel,
};

module.exports = env;
