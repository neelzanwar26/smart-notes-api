const path = require('path');
const notesRepository = require('../repositories/notes.repository');
const summarizerService = require('./summarizer.service');
const exportService = require('./export.service');
const AppError = require('../utils/AppError');

const MAX_IMAGES_PER_NOTE = 10;

// Inspect leading file bytes so renamed executables or spoofed MIME types are rejected
function detectImageMime(buffer) {
  if (!buffer || buffer.length < 12) {
    return null;
  }

  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') {
    return 'image/gif';
  }

  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

function sanitizeImageFilename(originalName) {
  const base = path.basename(originalName || 'image').replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'image';
}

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

async function createNote(userId, { title, content, tags, is_pinned, color, checklist }) {
  return notesRepository.create({
    userId,
    title,
    content,
    tags,
    isPinned: is_pinned,
    color,
    checklist,
  });
}

async function updateNote(userId, noteId, { title, content, tags, is_pinned, color, checklist }) {
  const updatedNote = await notesRepository.update({
    id: noteId,
    userId,
    title,
    content,
    tags,
    isPinned: is_pinned,
    color,
    checklist,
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

  const checklistText = (note.checklist || []).map((item) => item.text).join('. ');
  const sourceText = note.content.trim() || checklistText || note.title.trim();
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

async function uploadNoteImage(userId, noteId, file) {
  if (!file) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field: 'image', message: 'Please attach an image file' },
    ]);
  }

  const note = await notesRepository.findByIdAndUser(noteId, userId);
  if (!note) {
    throw new AppError(404, 'NOT_FOUND', 'Note not found');
  }

  const existingCount = await notesRepository.countImagesByNote(noteId, userId);
  if (existingCount >= MAX_IMAGES_PER_NOTE) {
    throw new AppError(400, 'IMAGE_LIMIT_REACHED', `A note can have at most ${MAX_IMAGES_PER_NOTE} images`);
  }

  const detectedMime = detectImageMime(file.buffer);
  if (!detectedMime || detectedMime !== file.mimetype) {
    throw new AppError(400, 'INVALID_IMAGE', 'Uploaded file is not a valid PNG, JPEG, WebP, or GIF image');
  }

  return notesRepository.addImage({
    noteId,
    userId,
    filename: sanitizeImageFilename(file.originalname),
    mimeType: detectedMime,
    sizeBytes: file.size,
    data: file.buffer,
  });
}

async function getNoteImage(userId, noteId, imageId) {
  const image = await notesRepository.findImageByIdAndUser(noteId, imageId, userId);
  if (!image) {
    throw new AppError(404, 'NOT_FOUND', 'Image not found');
  }
  return image;
}

async function deleteNoteImage(userId, noteId, imageId) {
  const deleted = await notesRepository.removeImage(noteId, imageId, userId);
  if (!deleted) {
    throw new AppError(404, 'NOT_FOUND', 'Image not found');
  }
}

async function exportNote(userId, noteId, format) {
  const note = await notesRepository.findByIdAndUser(noteId, userId);
  if (!note) {
    throw new AppError(404, 'NOT_FOUND', 'Note not found');
  }

  const images = await notesRepository.findImagesWithDataByNote(noteId, userId);
  return exportService.exportNote(note, images, format);
}

module.exports = {
  listNotes,
  getNote,
  createNote,
  updateNote,
  summarizeNote,
  deleteNote,
  uploadNoteImage,
  getNoteImage,
  deleteNoteImage,
  exportNote,
};
