const multer = require('multer');
const AppError = require('../utils/AppError');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const upload = multer({
  // Keep uploads in memory so we can validate magic bytes and store them in PostgreSQL BYTEA
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new AppError(400, 'INVALID_FILE_TYPE', 'Only PNG, JPEG, WebP, and GIF images are allowed'));
    }
    return cb(null, true);
  },
});

function uploadSingleImage(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof AppError) {
      return next(err);
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError(413, 'PAYLOAD_TOO_LARGE', 'Image must be at most 5 MB'));
      }
      return next(new AppError(400, 'UPLOAD_ERROR', 'Invalid image upload'));
    }

    return next(err);
  });
}

module.exports = uploadSingleImage;
