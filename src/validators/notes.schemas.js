const { z } = require('zod');

const noteIdParamSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'Note id must be a positive integer')
    .transform(Number)
    .refine((value) => Number.isSafeInteger(value) && value > 0, 'Note id must be a positive integer'),
});

const createNoteSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200, 'Title must be at most 200 characters'),
  content: z.string().max(50000, 'Content must be at most 50,000 characters').default(''),
});

const updateNoteSchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty').max(200, 'Title must be at most 200 characters').optional(),
    content: z.string().max(50000, 'Content must be at most 50,000 characters').optional(),
  })
  .refine(
    (data) => data.title !== undefined || data.content !== undefined,
    { message: 'Provide at least one field to update' },
  );

module.exports = {
  noteIdParamSchema,
  createNoteSchema,
  updateNoteSchema,
};
