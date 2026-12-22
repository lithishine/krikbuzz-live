const Ball = require('../models/Ball');

async function recordBall(matchId, data) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await Ball.findOne({ matchId })
      .sort({ seq: -1 })
      .select('seq')
      .lean();
    const seq = last ? last.seq + 1 : 1;

    try {
      return await Ball.create({ ...data, matchId, seq });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  }
  throw new Error('Could not allocate a sequence number');
}

module.exports = { recordBall };
//$inc: { seq: 1 } adds 1 in a single step inside the database, so two balls can never get the same number. This is called an atomic update.
//upsert: true creates the counter the first time, starting from 0, so the first ball gets seq 1.
//recordBall gets the next number, then saves the ball with it. The simulator will call this for every delivery.

//It finds the highest seq saved, adds 1, and saves the ball.
//Error code 11000 means "duplicate key". If another writer grabbed that number first, we simply look again and retry.
//A ball is only numbered when it's actually saved, so a crash can't leave a hole.