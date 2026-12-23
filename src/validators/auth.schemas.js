const { z } = require('zod');

const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Must be a valid email address'));

const registerSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(128, 'Password must be at most 128 characters long'),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

module.exports = {
  registerSchema,
  loginSchema,
};
