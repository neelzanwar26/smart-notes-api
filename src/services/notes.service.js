const notesRepository = require('../repositories/notes.repository');
const AppError = require('../utils/AppError');

async function listNotes(userId) {
  return notesRepository.findAllByUser(userId);
}

async function getNote(userId, noteId) {
  const note = await notesRepository.findByIdAndUser(noteId, userId);
  if (!note) {
    // Return 404 (not 403) so we do not leak whether another user's note exists
    throw new AppError(404, 'NOT_FOUND', 'Note not found');
  }
  return note;
}

async function createNote(userId, { title, content }) {
  return notesRepository.create({ userId, title, content });
}

async function updateNote(userId, noteId, { title, content }) {
  const updatedNote = await notesRepository.update({
    id: noteId,
    userId,
    title,
    content,
  });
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
  deleteNote,
};
