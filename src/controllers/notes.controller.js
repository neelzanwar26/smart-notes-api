const notesService = require('../services/notes.service');

async function list(req, res) {
  const { notes, meta } = await notesService.listNotes(req.user.id, req.validated.query);
  return res.status(200).json({ data: notes, meta });
}

async function getOne(req, res) {
  const note = await notesService.getNote(req.user.id, req.validated.params.id);
  return res.status(200).json({ data: note });
}

async function create(req, res) {
  const note = await notesService.createNote(req.user.id, req.validated.body);
  return res.status(201).json({ data: note });
}

async function update(req, res) {
  const note = await notesService.updateNote(
    req.user.id,
    req.validated.params.id,
    req.validated.body,
  );
  return res.status(200).json({ data: note });
}

async function summarize(req, res) {
  const note = await notesService.summarizeNote(req.user.id, req.validated.params.id);
  return res.status(200).json({ data: note });
}

async function remove(req, res) {
  await notesService.deleteNote(req.user.id, req.validated.params.id);
  return res.status(204).send();
}

async function uploadImage(req, res) {
  const image = await notesService.uploadNoteImage(req.user.id, req.validated.params.id, req.file);
  return res.status(201).json({ data: image });
}

async function getImage(req, res) {
  const { id, imageId } = req.validated.params;
  const image = await notesService.getNoteImage(req.user.id, id, imageId);
  res.set('Content-Type', image.mime_type);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, max-age=3600');
  return res.status(200).send(image.data);
}

async function deleteImage(req, res) {
  const { id, imageId } = req.validated.params;
  await notesService.deleteNoteImage(req.user.id, id, imageId);
  return res.status(204).send();
}

async function exportNote(req, res) {
  const { buffer, contentType, filename } = await notesService.exportNote(
    req.user.id,
    req.validated.params.id,
    req.validated.query.format,
  );
  res.set('Content-Type', contentType);
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send(buffer);
}

module.exports = {
  list,
  getOne,
  create,
  update,
  summarize,
  remove,
  uploadImage,
  getImage,
  deleteImage,
  exportNote,
};
