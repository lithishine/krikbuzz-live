const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  _id: String,
  seq: { type: Number, default: 0 },
});  //_id will be the match id (like demo), and seq is the last ball number used.

module.exports = mongoose.model('Counter', counterSchema);