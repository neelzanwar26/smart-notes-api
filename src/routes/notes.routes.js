const express = require('express');
const notesController = require('../controllers/notes.controller');
const requireAuth = require('../middleware/requireAuth');
const validate = require('../middleware/validate');
const uploadSingleImage = require('../middleware/uploadImage');
const {
  noteIdParamSchema,
  imageIdParamSchema,
  exportQuerySchema,
  listNotesQuerySchema,
  createNoteSchema,
  updateNoteSchema,
} = require('../validators/notes.schemas');

const router = express.Router();

// Every notes route requires a valid JWT
router.use(requireAuth);

router.get('/', validate(listNotesQuerySchema, 'query'), notesController.list);
router.post('/', validate(createNoteSchema), notesController.create);
router.get('/:id', validate(noteIdParamSchema, 'params'), notesController.getOne);
router.patch(
  '/:id',
  validate(noteIdParamSchema, 'params'),
  validate(updateNoteSchema),
  notesController.update,
);
router.post('/:id/summarize', validate(noteIdParamSchema, 'params'), notesController.summarize);
router.get(
  '/:id/export',
  validate(noteIdParamSchema, 'params'),
  validate(exportQuerySchema, 'query'),
  notesController.exportNote,
);
router.post(
  '/:id/images',
  validate(noteIdParamSchema, 'params'),
  uploadSingleImage,
  notesController.uploadImage,
);
router.get('/:id/images/:imageId', validate(imageIdParamSchema, 'params'), notesController.getImage);
router.delete('/:id/images/:imageId', validate(imageIdParamSchema, 'params'), notesController.deleteImage);
router.delete('/:id', validate(noteIdParamSchema, 'params'), notesController.remove);

module.exports = router;
