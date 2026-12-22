const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function makeToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function publicUser(user) {
  return { id: user._id, email: user.email, name: user.name, role: user.role };
}

router.post('/signup', async (req, res) => {
  const { email, password, name } = req.body;
  if (!email || !password || !name) {
    return res.status(400).json({ error: 'email, password and name are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    return res.status(409).json({ error: 'Email already registered' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const isAdmin =
    process.env.ADMIN_EMAIL &&
    email.toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase();

  const user = await User.create({
    email,
    name,
    passwordHash,
    role: isAdmin ? 'admin' : 'fan',
  });

  res.status(201).json({ token: makeToken(user), user: publicUser(user) });
});

//It checks that email, password and name were sent.
//It refuses an email that's already registered.
//It scrambles the password and saves the user.
//It gives back a token, the user's login pass.

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  const user = await User.findOne({ email: email.toLowerCase() });
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  res.json({ token: makeToken(user), user: publicUser(user) });
});

//It finds the user by email.
//bcrypt.compare scrambles the typed password and checks it against the saved scrambled one.
//A wrong email and a wrong password give the same error, so nobody can guess which emails exist.

router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) {
    return res.status(401).json({ error: 'User not found' });
  }
  res.json({ user: publicUser(user) });
});

module.exports = router;

