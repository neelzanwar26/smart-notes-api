const AppError = require('../utils/AppError');

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const input = req[source] ?? {};
    const result = schema.safeParse(input);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details));
    }

    // Store parsed data on req.validated because req.query is read-only in Express 5
    req.validated = req.validated || {};
    req.validated[source] = result.data;
    return next();
  };
}

module.exports = validate;
