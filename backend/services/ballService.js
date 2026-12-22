const Ball = require('../models/Ball');
const Counter = require('../models/Counter');

async function nextSeq(matchId) {
  const counter = await Counter.findOneAndUpdate(
    { _id: matchId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return counter.seq;
}

async function recordBall(matchId, data) {
  const seq = await nextSeq(matchId);
  return Ball.create({ ...data, matchId, seq });
}

module.exports = { recordBall };

//$inc: { seq: 1 } adds 1 in a single step inside the database, so two balls can never get the same number. This is called an atomic update.
//upsert: true creates the counter the first time, starting from 0, so the first ball gets seq 1.
//recordBall gets the next number, then saves the ball with it. The simulator will call this for every delivery.