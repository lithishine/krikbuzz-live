const Ball = require('../models/Ball');
const { recordBall } = require('./ballService');

const { OVERS } = require('../config');
const INTERVAL_MS = Number(process.env.SIM_INTERVAL_MS) || 2500;

const TEAM_A = {
  name: 'Blue Tigers',
  players: ['A Rao', 'B Menon', 'C Iyer', 'D Nair', 'E Khan', 'F Joshi', 'G Bose', 'H Patil', 'I Verma', 'J Das', 'K Shah'],
};
const TEAM_B = {
  name: 'Red Falcons',
  players: ['L Gill', 'M Reddy', 'N Singh', 'O Pillai', 'P Mehta', 'Q Roy', 'R Naik', 'S Kapoor', 'T Sen', 'U Rane', 'V Dutt'],
};

const WICKETS = ['bowled', 'caught', 'lbw', 'run out'];

const OUTCOMES = [
  { weight: 32, type: 'run', runs: 0 },
  { weight: 30, type: 'run', runs: 1 },
  { weight: 8, type: 'run', runs: 2 },
  { weight: 1, type: 'run', runs: 3 },
  { weight: 12, type: 'run', runs: 4 },
  { weight: 6, type: 'run', runs: 6 },
  { weight: 5, type: 'wicket' },
  { weight: 4, type: 'wide' },
  { weight: 2, type: 'noball' },
];

function pickOutcome() {
  const total = OUTCOMES.reduce((sum, o) => sum + o.weight, 0);
  let r = Math.random() * total;
  for (const o of OUTCOMES) {
    r -= o.weight;
    if (r < 0) return o;
  }
  return OUTCOMES[0];
}

function newInnings(inningsNo) {
  const oddInnings = inningsNo % 2 === 1;
  return {
    inningsNo,
    batting: oddInnings ? TEAM_A : TEAM_B,
    bowling: oddInnings ? TEAM_B : TEAM_A,
    over: 0,
    legalInOver: 0,
    wickets: 0,
    striker: 0,
    nonStriker: 1,
    next: 2,
    finished: false,
  };
}

function generateBall(s) {
  const outcome = pickOutcome();
  const bowlers = s.bowling.players.slice(-5);
  const ball = {
    innings: s.inningsNo,
    over: s.over,
    legal: true,
    batRuns: 0,
    extras: 0,
    extraType: null,
    runs: 0,
    wicket: false,
    wicketType: null,
    batter: s.batting.players[s.striker],
    bowler: bowlers[s.over % bowlers.length],
  };

  if (outcome.type === 'run') {
    ball.batRuns = outcome.runs;
    ball.runs = outcome.runs;
  } else if (outcome.type === 'wide') {
    ball.legal = false;
    ball.extras = 1;
    ball.extraType = 'wide';
    ball.runs = 1;
  } else if (outcome.type === 'noball') {
    ball.legal = false;
    ball.extras = 1;
    ball.extraType = 'noball';
    ball.batRuns = [0, 0, 1, 4][Math.floor(Math.random() * 4)];
    ball.runs = 1 + ball.batRuns;
  } else {
    ball.wicket = true;
    ball.wicketType = WICKETS[Math.floor(Math.random() * WICKETS.length)];
  }
  return ball;
}

function swapStrike(s) {
  const t = s.striker;
  s.striker = s.nonStriker;
  s.nonStriker = t;
}

function advance(s, ball) {
  if (ball.wicket) {
    s.wickets += 1;
    if (s.wickets < 10) {
      s.striker = s.next;
      s.next += 1;
    }
  } else if (ball.batRuns % 2 === 1) {
    swapStrike(s);
  }

  if (ball.legal) {
    s.legalInOver += 1;
    if (s.legalInOver === 6) {
      s.over += 1;
      s.legalInOver = 0;
      swapStrike(s);
    }
  }

  if (s.wickets >= 10 || s.over >= OVERS) {
    s.finished = true;
  }
}

let sim = null;
let chain = Promise.resolve();

function emitOne() {
  const run = async () => {
    if (!sim) throw new Error('Simulator is not running');
    const data = generateBall(sim.state);
    const ball = await recordBall(sim.matchId, data);
    advance(sim.state, data);
    if (sim.state.finished) {
      sim.state = newInnings(sim.state.inningsNo + 1);
    }
    if (sim.onBall) sim.onBall(ball);
    return ball;
  };
  const result = chain.then(run);
  chain = result.catch(() => {});
  return result;
}

async function startSimulator({ matchId = 'demo', onBall } = {}) {
  const last = await Ball.findOne({ matchId }).sort({ seq: -1 });
  sim = { matchId, onBall, state: newInnings(last ? last.innings + 1 : 1) };

  async function tick() {
    try {
      await emitOne();
    } catch (err) {
      console.error('Simulator error:', err.message);
    }
    setTimeout(tick, INTERVAL_MS);
  }

  tick();
}

module.exports = { startSimulator, emitOne };