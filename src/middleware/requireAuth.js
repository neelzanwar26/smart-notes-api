const jwt = require('jsonwebtoken');
const env = require('../config/env');
const AppError = require('../utils/AppError');

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (!Number.isInteger(payload.userId)) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token'));
    }

    req.user = { id: payload.userId };
    return next();
  } catch {
    // Do not expose raw JWT error details (or log the token itself)
    return next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token'));
  }
}

module.exports = requireAuth;
