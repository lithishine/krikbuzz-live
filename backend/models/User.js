const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);

//email must be unique, so two people can't use the same one.
//passwordHash is the scrambled password. We never save the real one.
//role is either fan or admin, and starts as fan