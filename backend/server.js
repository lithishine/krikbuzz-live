require('dotenv').config();
const http = require('http');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');

const authRoutes = require('./routes/auth');
const { router: matchRoutes } = require('./routes/matches');
const { startSimulator } = require('./services/simulator');
const { attachHub, broadcastEvent } = require('./services/hub');
const { settlePredictions } = require('./services/predictionService');
const { generateCommentary } = require('./services/commentary');
const { seedAdmin } = require('./services/seedAdmin');
const { startRetention } = require('./services/retention');

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);

const server = http.createServer(app);
const hub = attachHub(server);

const PORT = process.env.PORT || 3000;

async function start() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('MongoDB connected');
  await seedAdmin();

  startSimulator({
    matchId: 'demo',
    onBall: (ball) => {
      hub.broadcastBall(ball);

      settlePredictions(ball.matchId)
        .then((settled) => {
          if (settled > 0) broadcastEvent(ball.matchId, { type: 'leaderboard' });
        })
        .catch((err) => console.error('Settle failed:', err.message));

      generateCommentary(ball)
        .then((c) =>
          broadcastEvent(c.matchId, { type: 'commentary', seq: c.seq, text: c.text })
        )
        .catch((err) => console.error('Commentary failed:', err.message));

      console.log(
        'Ball #' + ball.seq + ': over ' + ball.over + ', runs ' + ball.runs +
          (ball.wicket ? ', WICKET' : '')
      );
    },
  });

  // Deletes old balls and chat so the free database never fills up.
  startRetention('demo');

  server.listen(PORT, () => {
    console.log('Server running on port ' + PORT);
  });
}

start().catch((err) => {
  console.error('Startup failed:', err.message);
  process.exit(1);
});