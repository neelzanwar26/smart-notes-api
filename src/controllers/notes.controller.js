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

module.exports = {
  list,
  getOne,
  create,
  update,
  summarize,
  remove,
};
