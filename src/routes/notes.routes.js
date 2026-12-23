const express = require('express');
const notesController = require('../controllers/notes.controller');
const requireAuth = require('../middleware/requireAuth');
const validate = require('../middleware/validate');
const {
  noteIdParamSchema,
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
router.delete('/:id', validate(noteIdParamSchema, 'params'), notesController.remove);

module.exports = router;
