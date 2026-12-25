const { z } = require('zod');

const NOTE_COLORS = ['default', 'indigo', 'emerald', 'amber', 'rose', 'sky', 'violet'];
const EXPORT_FORMATS = ['pdf', 'docx', 'md', 'txt'];

const positiveIntString = (label) =>
  z
    .string()
    .regex(/^\d+$/, `${label} must be a positive integer`)
    .transform(Number)
    .refine((value) => Number.isSafeInteger(value) && value > 0, `${label} must be a positive integer`);

const noteIdParamSchema = z.object({
  id: positiveIntString('Note id'),
});

const imageIdParamSchema = z.object({
  id: positiveIntString('Note id'),
  imageId: positiveIntString('Image id'),
});

const exportQuerySchema = z.object({
  format: z
    .string()
    .trim()
    .toLowerCase()
    .default('pdf')
    .refine((value) => EXPORT_FORMATS.includes(value), `Format must be one of: ${EXPORT_FORMATS.join(', ')}`),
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

const checklistItemSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Checklist item text cannot be empty')
    .max(300, 'Checklist item must be at most 300 characters'),
  is_checked: z.boolean().default(false),
});

const checklistArraySchema = z
  .array(checklistItemSchema)
  .max(100, 'A note can have at most 100 checklist items');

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
  is_pinned: z.boolean().default(false),
  color: z.enum(NOTE_COLORS).default('default'),
  checklist: checklistArraySchema.default([]),
});

const updateNoteSchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty').max(200, 'Title must be at most 200 characters').optional(),
    content: z.string().max(50000, 'Content must be at most 50,000 characters').optional(),
    tags: tagsArraySchema.optional(),
    is_pinned: z.boolean().optional(),
    color: z.enum(NOTE_COLORS).optional(),
    checklist: checklistArraySchema.optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.content !== undefined ||
      data.tags !== undefined ||
      data.is_pinned !== undefined ||
      data.color !== undefined ||
      data.checklist !== undefined,
    { message: 'Provide at least one field to update' },
  );

module.exports = {
  NOTE_COLORS,
  EXPORT_FORMATS,
  noteIdParamSchema,
  imageIdParamSchema,
  exportQuerySchema,
  listNotesQuerySchema,
  createNoteSchema,
  updateNoteSchema,
};
