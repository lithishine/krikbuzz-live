const bcrypt = require('bcryptjs');
const User = require('../models/User');

async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;

  const existing = await User.findOne({ email });
  if (!existing) {
    await User.create({
      email,
      name: 'Admin',
      passwordHash: await bcrypt.hash(password, 10),
      role: 'admin',
    });
    console.log('Admin user created:', email);
  } else if (existing.role !== 'admin') {
    existing.role = 'admin';
    await existing.save();
    console.log('Existing user promoted to admin:', email);
  }
}

module.exports = { seedAdmin };