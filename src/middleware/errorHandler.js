const AppError = require('../utils/AppError');

// Express identifies error-handling middleware by its 4-parameter signature
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    const errorBody = {
      code: err.code,
      message: err.message,
    };

    if (err.details) {
      errorBody.details = err.details;
    }

    return res.status(err.statusCode).json({ error: errorBody });
  }

  // Body-parser throws SyntaxError when the client sends invalid JSON
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body contains invalid JSON',
      },
    });
  }

  // Log unexpected errors server-side without leaking internal details to clients
  console.error('Unhandled error:', err.stack || err.message);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  });
}

module.exports = errorHandler;
