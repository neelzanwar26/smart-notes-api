const notesRepository = require('../repositories/notes.repository');
const summarizerService = require('./summarizer.service');
const AppError = require('../utils/AppError');

async function listNotes(userId, query) {
  const { search, tag, page, limit } = query;
  const { notes, total } = await notesRepository.findAllByUser({
    userId,
    search,
    tag,
    page,
    limit,
  });

  return {
    notes,
    meta: { page, limit, total },
  };
}

async function getNote(userId, noteId) {
  const note = await notesRepository.findByIdAndUser(noteId, userId);
  if (!note) {
    // Return 404 (not 403) so we do not leak whether another user's note exists
    throw new AppError(404, 'NOT_FOUND', 'Note not found');
  }
  return note;
}

async function createNote(userId, { title, content, tags }) {
  return notesRepository.create({ userId, title, content, tags });
}

async function updateNote(userId, noteId, { title, content, tags }) {
  const updatedNote = await notesRepository.update({
    id: noteId,
    userId,
    title,
    content,
    tags,
  });
  if (!updatedNote) {
    throw new AppError(404, 'NOT_FOUND', 'Note not found');
  }
  return updatedNote;
}

async function summarizeNote(userId, noteId) {
  const note = await notesRepository.findByIdAndUser(noteId, userId);
  if (!note) {
    throw new AppError(404, 'NOT_FOUND', 'Note not found');
  }

  const sourceText = note.content.trim() || note.title.trim();
  const summary = await summarizerService.summarize(sourceText);

  const updatedNote = await notesRepository.updateSummary(noteId, userId, summary);
  if (!updatedNote) {
    throw new AppError(404, 'NOT_FOUND', 'Note not found');
  }

  return updatedNote;
}

async function deleteNote(userId, noteId) {
  const deleted = await notesRepository.remove(noteId, userId);
  if (!deleted) {
    throw new AppError(404, 'NOT_FOUND', 'Note not found');
  }
}

module.exports = {
  listNotes,
  getNote,
  createNote,
  updateNote,
  summarizeNote,
  deleteNote,
};
