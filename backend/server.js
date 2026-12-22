require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');

const app = express();
app.use(express.json());

const authRoutes = require('./routes/auth');

const { startSimulator } = require('./services/simulator');

app.use('/api/auth', authRoutes);

const { router: matchRoutes } = require('./routes/matches');
app.use('/api/matches', matchRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

const PORT = process.env.PORT || 3000;

async function start() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('MongoDB connected');

    startSimulator({
    matchId: 'demo',
    onBall: (ball) => {
      console.log('Ball #' + ball.seq + ': over ' + ball.over + ', runs ' + ball.runs + (ball.wicket ? ', WICKET' : ''));
    },
  });

  app.listen(PORT, () => {
    console.log('Server running on port ' + PORT);
  });
}

start().catch((err) => {
  console.error('Startup failed:', err.message);
  process.exit(1);
});