const authService = require('../services/auth.service');

async function register(req, res) {
  const user = await authService.register(req.validated.body);
  return res.status(201).json({ data: user });
}

async function login(req, res) {
  const result = await authService.login(req.validated.body);
  return res.status(200).json({ data: result });
}

async function me(req, res) {
  const user = await authService.getCurrentUser(req.user.id);
  return res.status(200).json({ data: user });
}

module.exports = {
  register,
  login,
  me,
};
