const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const usersRepository = require('../repositories/users.repository');
const AppError = require('../utils/AppError');

const SALT_ROUNDS = 10;
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

async function register({ email, password }) {
  const existingUser = await usersRepository.findByEmail(email);
  if (existingUser) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  try {
    const user = await usersRepository.create(email, passwordHash);
    return { id: user.id, email: user.email };
  } catch (err) {
    // Handle concurrent registrations racing past the pre-check above
    if (err.code === '23505') {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }
    throw err;
  }
}

async function login({ email, password }) {
  const user = await usersRepository.findByEmail(email);
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  if (!passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
  }

  // Keep the JWT payload minimal; never put passwords or sensitive profile fields in it
  const token = jwt.sign({ userId: user.id }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });

  return { token };
}

async function getCurrentUser(userId) {
  const user = await usersRepository.findById(userId);
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  return {
    id: user.id,
    email: user.email,
    created_at: user.created_at,
  };
}

module.exports = {
  register,
  login,
  getCurrentUser,
};
