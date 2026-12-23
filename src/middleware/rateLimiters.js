const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

function createLimiter({ max, message }) {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Skip in automated tests so repeated test registrations/logins do not flake with 429
    skip: () => env.nodeEnv === 'test',
    // Route 429 responses through the central errorHandler so every error shares one format
    handler: (req, res, next) => {
      next(new AppError(429, 'TOO_MANY_REQUESTS', message));
    },
  });
}

const generalLimiter = createLimiter({
  max: 100,
  message: 'Too many requests, please try again later',
});

// Stricter limit on auth endpoints to slow down credential stuffing and brute-force logins
const authLimiter = createLimiter({
  max: 10,
  message: 'Too many authentication attempts, please try again later',
});

module.exports = {
  generalLimiter,
  authLimiter,
};
