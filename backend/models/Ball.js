const mongoose = require('mongoose');

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    seq: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    legal: { type: Boolean, required: true },
    batRuns: { type: Number, default: 0 },
    extras: { type: Number, default: 0 },
    extraType: { type: String, default: null },
    runs: { type: Number, required: true },
    wicket: { type: Boolean, default: false },
    wicketType: { type: String, default: null },
    batter: { type: String, required: true },
    bowler: { type: String, required: true },
    commentary: { type: String, default: null },
    commentarySource: { type: String, default: null },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
// Scoreboard, stats and the prediction lock look balls up by match, innings and over.
ballSchema.index({ matchId: 1, innings: 1, over: 1 });

module.exports = mongoose.model('Ball', ballSchema);

//seq is the ball's order number in the match.
//over is which over it belongs to, starting from 0.
//legal is false for wides and no-balls. They don't count toward the 6 balls of an over.
//batRuns is runs off the bat, extras is bonus runs, and runs is the total added to the score.
//commentary stays empty for now. The AI fills it in later.