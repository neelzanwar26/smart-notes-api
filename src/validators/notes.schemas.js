const { z } = require('zod');

const noteIdParamSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'Note id must be a positive integer')
    .transform(Number)
    .refine((value) => Number.isSafeInteger(value) && value > 0, 'Note id must be a positive integer'),
});

const tagNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Tag name cannot be empty')
  .max(50, 'Tag name must be at most 50 characters');

const tagsArraySchema = z
  .array(tagNameSchema)
  .max(20, 'A note can have at most 20 tags')
  .transform((tags) => [...new Set(tags)]);

function boundedIntQuery(fallback, max, label) {
  return z.preprocess(
    (value) => (value === undefined || value === '' ? fallback : value),
    z.coerce
      .number(`${label} must be a whole number`)
      .int(`${label} must be a whole number`)
      .min(1, `${label} must be at least 1`)
      .max(max, `${label} must be at most ${max}`),
  );
}

const listNotesQuerySchema = z.object({
  search: z.string().trim().max(200, 'Search query must be at most 200 characters').optional()
    .transform((value) => (value ? value : undefined)),
  tag: z.string().trim().toLowerCase().max(50, 'Tag filter must be at most 50 characters').optional()
    .transform((value) => (value ? value : undefined)),
  page: boundedIntQuery(1, 100000, 'Page'),
  limit: boundedIntQuery(10, 50, 'Limit'),
});

const createNoteSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200, 'Title must be at most 200 characters'),
  content: z.string().max(50000, 'Content must be at most 50,000 characters').default(''),
  tags: tagsArraySchema.default([]),
});

const updateNoteSchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty').max(200, 'Title must be at most 200 characters').optional(),
    content: z.string().max(50000, 'Content must be at most 50,000 characters').optional(),
    tags: tagsArraySchema.optional(),
  })
  .refine(
    (data) => data.title !== undefined || data.content !== undefined || data.tags !== undefined,
    { message: 'Provide at least one field to update' },
  );

module.exports = {
  noteIdParamSchema,
  listNotesQuerySchema,
  createNoteSchema,
  updateNoteSchema,
};
