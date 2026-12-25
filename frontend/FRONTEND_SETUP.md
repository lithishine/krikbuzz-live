# Krikbuzz Live frontend: setup guide

React + Vite, mobile-first. Tabs: Live, Predict, Chat, Ask.
Live updates use the WebSocket; on a dropped connection it reconnects and asks
the server for every ball after the last one it saw (`/ws?matchId=demo&since=<seq>`).

## 1. Put it in your project

Unzip so you have this layout:

    krikbuzz-live/
      backend/
      frontend/        <- this folder

Then, in a terminal inside `frontend`:

    npm install

## 2. Three small backend edits

### a) `backend/server.js`: serve the built website

Add `const path = require('path');` with the other requires at the top, and add
this line right after `app.use(express.json());`

    app.use(express.static(path.join(__dirname, 'public')));

### b) `backend/server.js`: tell fans when the leaderboard changes

In the `onBall` function, replace the existing `settlePredictions(...)` line
(the one ending in `console.error('Settle failed:' ...)`) with:

    settlePredictions(ball.matchId)
      .then((settled) => {
        if (settled > 0) broadcastEvent(ball.matchId, { type: 'leaderboard' });
      })
      .catch((err) => console.error('Settle failed:', err.message));

### c) `backend/routes/matches.js`: "my predictions"

Add this route above `module.exports`:

    router.get('/:id/predictions/me', requireAuth, async (req, res) => {
      if (!findMatch(req.params.id)) {
        return res.status(404).json({ error: 'Match not found' });
      }
      const rows = await Prediction.find({
        matchId: req.params.id,
        userId: req.user.id,
      })
        .sort({ innings: -1, over: -1 })
        .limit(10)
        .lean();
      res.json({
        predictions: rows.map((p) => ({
          innings: p.innings,
          over: p.over,
          bucket: p.bucket,
          scored: p.scored,
          points: p.points,
          actualBucket: p.actualBucket,
        })),
      });
    });

## 3. Try it on your computer

Terminal 1 (folder `backend`):   node server.js
Terminal 2 (folder `frontend`):  npm run dev

Open http://localhost:5173 (the dev server forwards /api and /ws to port 3000).
Sign up in the Predict or Chat tab to use those features.

## 4. Put it online

In the `frontend` folder:

    npm run build

This writes the finished site into `backend/public`. Commit and push it:

    git add .
    git commit -m "Add frontend"
    git push

Render redeploys, and your live link (the same one as the API) now shows the app.
Re-run `npm run build` and push again after any frontend change.
