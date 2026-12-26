# Krikbuzz Live

A live cricket match centre: ball-by-ball scores pushed to every fan in real time, over-by-over predictions with a leaderboard, moderated fan chat, and an "Ask the match" assistant that answers only from recorded match data.

- **Live app:** https://krikbuzz-live-57g2.onrender.com
- **Health check:** https://krikbuzz-live-57g2.onrender.com/api/health
- **Design doc:** [ARCHITECTURE.md](ARCHITECTURE.md) (diagrams, data model, trade-offs)
- **Demo match id:** `demo` (Blue Tigers vs Red Falcons). A simulator bowls one ball every 2.5 seconds, forever.

> The first request after a quiet period can take up to a minute while the free Render instance wakes up. An uptime monitor pings `/api/health` every 5 minutes to keep it awake, so the demo match keeps running.

## Test logins

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@krikbuzz.test` | `ADMIN_PASSWORD_HERE` |
| Fan | `fan@krikbuzz.test` | `FAN_PASSWORD_HERE` |

You can also sign up as a new fan in the app or with `POST /api/auth/signup`. These two accounts exist only for judging and their passwords are used nowhere else. The admin role is decided on the server only (from `ADMIN_EMAIL` and `ADMIN_PASSWORD` at startup), so a signup request can never ask for it. Admin can call `POST /api/matches/demo/simulate` to bowl one extra ball.

## Architecture

```
 Browser (React + Vite)                  One Render web service (Node 20+)
 ┌──────────────────────┐   HTTPS   ┌────────────────────────────────────────┐
 │ Live / Predict /     │ ────────► │ Express REST API   /api/*              │
 │ Chat / Ask tabs      │           │ Static React build /                   │
 │                      │   WSS     │ WebSocket hub      /ws?matchId=&since= │
 │ useMatch hook        │ ◄──────── │                                        │
 └──────────────────────┘           │ Simulator ── bowls a ball every 2.5 s  │
                                    │   └─► save ball ─► broadcast to fans   │
                                    │        ├─► settle predictions          │
                                    │        └─► commentary (AI or template) │
                                    └───────────────┬────────────────────────┘
                                                    │
                                   MongoDB Atlas ◄──┘      Groq API (AI)
```

One service hosts the API, the WebSocket server and the website. That keeps deployment simple and means the browser never has to deal with cross-origin settings.

**Stack:** Node, Express 5, Mongoose, `ws`, bcryptjs, jsonwebtoken · React 19, Vite · MongoDB Atlas · Groq (open-weight `gpt-oss` models) · Jest, Supertest.

## Run it locally

You need Node 20+ and a MongoDB database (a free Atlas cluster works).

```bash
# backend
cd backend
npm install
```

Copy [`.env.example`](.env.example) to `backend/.env` and fill it in (never commit the real file):

```
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/krikbuzz_dev?retryWrites=true&w=majority
JWT_SECRET=<a long random string>
ADMIN_EMAIL=<admin email>
ADMIN_PASSWORD=<admin password>
GROQ_API_KEY=<optional, enables AI features>
PORT=3000
```

Use a separate database name locally (`krikbuzz_dev`) so your local simulator never mixes balls with the live one.

```bash
node server.js            # API + WebSocket + built site on http://localhost:3000

# frontend (second terminal) - hot reload on http://localhost:5173
cd frontend
npm install
npm run dev

# production build: writes the site into backend/public
npm run build
```

Without `GROQ_API_KEY` everything still works: commentary uses templates, moderation uses the word list only, and "Ask the match" returns 503.

## API

All bodies are JSON. Protected routes need `Authorization: Bearer <token>`.

| Method and path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | none | `{ "status": "ok" }` |
| `POST /api/auth/signup` | none | `{email, password, name}` returns `{token, user}`. 400 bad input, 409 email taken. |
| `POST /api/auth/login` | none | `{email, password}` returns `{token, user}`. 401 wrong credentials. |
| `GET /api/auth/me` | fan | Current user. |
| `GET /api/matches` | none | `{ matches: [...] }` |
| `GET /api/matches/:id/balls?since=<seq>` | none | `{ balls, hasMore }`. Balls with `seq > since`, oldest first, at most 500 per call. If `hasMore` is true, call again with the last `seq`. |
| `GET /api/matches/:id/scoreboard` | none | Runs, wickets, overs, run rate, extras, `lastSeq`, `nextOver`. |
| `WS /ws?matchId=<id>&since=<seq>` | none | Replays every ball after `since`, then streams live. Ball messages are `{type:"ball", seq, ...}`. Other message types: `commentary`, `chat`, `leaderboard`. |
| `POST /api/matches/:id/predictions` | fan | `{innings, over, bucket}`, bucket is `"0-5"`, `"6-10"` or `"11+"`. 201 created, 400 bad input, 403 over already started, 409 already predicted. |
| `GET /api/matches/:id/predictions/me` | fan | The caller's last 10 predictions with points. |
| `GET /api/matches/:id/leaderboard` | none | Total points per fan, ties share a rank. |
| `POST /api/matches/:id/chat` | fan | `{text}` (1 to 300 characters). 201 posted, 401 no token, 422 blocked by moderation, 429 more than 5 messages in 10 seconds. |
| `GET /api/matches/:id/chat` | none | Last 50 messages. |
| `POST /api/matches/:id/ask` | none | `{question}` returns `{answer}`. 429 if too frequent (per IP), 503 if the AI service is down. |
| `POST /api/matches/:id/simulate` | admin | Bowls one extra ball now. 401 without a token, 403 for a fan. |

## How a reconnecting fan gets the balls they missed

Every ball has a `seq` number that goes up by exactly one. A unique index on `(matchId, seq)` makes duplicates and gaps impossible. The number is allocated as "last seq + 1", and a collision on the index triggers a retry.

The client remembers the last `seq` it applied. When the socket drops, it reconnects with `?since=<that seq>`, backing off from 1 s up to 8 s.

On the server, the order of steps matters, because a ball could be bowled while the replay is still being read from the database:

1. Register the client in the room in a "not live yet" state. New balls are queued for it, not sent.
2. Read all balls with `seq > since` from MongoDB, oldest first, and send them.
3. Flush the queue, skipping anything already sent (compared with the client's last sent `seq`), then mark the client live.

So a ball bowled during the replay is delivered once, in order. The client also ignores any ball it has already applied, so a repeat could never show up twice in the feed. `scripts/loadtest.js` checks this: it drops 10 fans, waits 7 seconds, reconnects them, and verifies the replay is gap-free.

## How the AI is stopped from inventing stats

The assistant never sees "general knowledge" as a source. It has to ask for numbers.

1. **Tools, not memory.** "Ask the match" uses tool calling over six functions that query MongoDB: top scorers, top wicket takers, innings score, a player's figures, boundary counts and the last balls. The model chooses a tool, the server runs it, and the model writes the answer from the result.
2. **No tool, no answer.** If the model calls no tool (for example "Who will win?"), the server returns a fixed refusal: it can only answer from recorded data.
3. **Number check.** Every number in the answer must also appear in the tool outputs or in the question. If one does not, the answer is replaced with an "unverified" message.
4. **Live commentary** is checked the same way: an AI line is discarded if it contains a number that is not in that ball's data, or if it was cut off by the token limit. A template line is used instead.

**Limit:** this guards numbers. It does not guard wording, so the model could still phrase a true number misleadingly. Tool outputs are small, so that risk is low.

## AI under a free-tier quota

The free Groq plan allows roughly 100 requests per day per model. During testing the daily quota ran out, so AI use is rationed on purpose:

- Each feature uses a separate model with its own quota: commentary `gpt-oss-20b`, ask `gpt-oss-120b`, moderation `gpt-oss-safeguard-20b`.
- Commentary uses the AI only when at least one fan is connected, at most once every 8 seconds, and never while another call is running. After a 429 it stops for 10 minutes. Otherwise a template line is used. Commentary never delays a ball: the ball is broadcast first and the line follows as a `commentary` message.
- "Ask the match" is rate limited per IP.

**Moderation** runs two layers. A word and phrase list (with look-alike characters, spaced letters and repeated letters handled) always runs and needs no quota. Then the AI check runs. If the AI is unavailable it **fails open**: the message is allowed, because blocking all chat whenever a free API is down seemed worse for fans. This is a trade-off, not an oversight, and a production system would want a second provider.

## Predictions

- One prediction per fan per over (unique index).
- Locked once any ball of that over has been bowled. The check runs again after saving to close the race where a ball lands between the check and the save.
- Scored after every ball. An over counts as complete when it has 6 legal balls, or when a later over exists.
- **10 points** for the right bucket, **3 points** for a neighbouring bucket. *Assumption:* "3 for the next one" is read as "one bucket away, either side". The wording in the brief is ambiguous.

## What breaks first at 100,000 fans

I have load-tested 50 fans, not 100,000, so this is reasoning from the design:

1. **Reconnect storms hit the database.** After a deploy or a network blip, every fan reconnects at once and each reconnect runs a MongoDB query. Fix: keep the last few hundred balls in memory so most replays never touch the database, and add random jitter to the client's backoff.
2. **One process holds every socket.** Fan-out is already efficient (each ball is turned into JSON once and the same string is sent to everyone), but one Node process is limited by memory, file descriptors and a single CPU. Fix: several instances behind a load balancer.
3. **Instances do not know about each other.** Broadcasting is in memory, so a second instance would miss balls bowled on the first, and the chat rate limit is also per process. Fix: Redis pub/sub for events and Redis for the rate limit. Only one instance should run the simulator.
4. **The scoreboard is computed from the database on each request.** Fix: cache it per `seq`, since it only changes when a ball arrives.
5. **AI quota.** Already handled by rationing, but the real fix is a paid tier or a second provider.

Already fixed: `GET /balls?since=0` used to return the whole history. It is now capped at 500 per call.

## Tests

```bash
cd backend
npm test                    # 35 unit tests, no server needed
npm run test:contract       # 15 API contract tests against http://localhost:3000
BASE_URL=https://krikbuzz-live-57g2.onrender.com npm run test:contract   # against the live app
node scripts/loadtest.js https://krikbuzz-live-57g2.onrender.com 50 8    # 50 WebSocket fans
```

- **Unit:** prediction buckets and scoring, the chat rate limiter, the moderation word list (including normal cricket chat that must not be blocked).
- **Contract:** health, auth, matches, `balls?since=`, WebSocket replay, prediction lock, role checks (401 and 403).
- **Load test:** connects 50 fans, checks every fan receives every ball in order, measures the gap between the fastest and slowest fan, then drops and reconnects 10 fans to check replay. On the live app: all 50 connected, no missing balls, slowest fan 283 ms behind the fastest (limit 1000 ms), replay gap-free.

Windows PowerShell: set the URL with `$env:BASE_URL="https://..."` before `npm run test:contract`.

## Feature status

| Item | Status |
| --- | --- |
| M1 Auth and roles | Done |
| M2 Live feed and scoreboard | Done |
| M3 Realtime fan-out and reconnect replay | Done (50-fan load test, see Tests) |
| M4 Predictions and leaderboard | Done |
| M5 Fan chat, rate limit, AI moderation | Done |
| M6a Commentary on every ball | **Partly.** Every ball gets a line, but only some are written by the AI because of the free quota. The rest are template lines. Marked per ball in `commentarySource`. |
| M6b Ask the match | Done |
| M7 Product quality | Done (mobile layout, loading, empty and error states, keyboard and screen-reader basics) |
| G1 Redis across 2 instances | Not done |
| G2 AI innings summary | Not done |
| Bonus: PWA with offline scorecard | Done (open the site twice online first) |
| Bonus: voice "Ask the match" | Done (browser speech recognition, hidden if unsupported) |
| Bonus: push notifications for wickets | Not done |

## AI usage log

**AI inside the product** (Groq, open-weight models):

| Feature | Model | How it is kept honest |
| --- | --- | --- |
| Ball commentary | `openai/gpt-oss-20b` | Written only from that ball's data. Discarded if cut off or if it contains a number not in the data. Template line used instead. |
| Ask the match | `openai/gpt-oss-120b` | Tool calling over database queries. No tool call gives a fixed refusal. Every number must appear in the tool output or the question. |
| Chat moderation | `openai/gpt-oss-safeguard-20b` | Runs after the word list. Fails open if unavailable. |

**AI used to build it:** I used Claude (Anthropic) as a coding assistant. It helped me plan the stack, draft the code, tests and documents, and debug errors. I ran every step myself on my own machine, pasted in the error messages, tested the results (unit tests, contract tests, the 50-client load test, and manual checks on the live site), deployed it, and made the decisions about the stack and the trade-offs listed in `ARCHITECTURE.md`.

## Project layout

```
backend/
  server.js            app setup, startup, wiring
  config.js            overs per innings, AI model names
  routes/              auth.js, matches.js
  middleware/auth.js   requireAuth (401), requireAdmin (403)
  models/              User, Ball, Prediction, ChatMessage
  services/            simulator, ballService, hub (WebSocket), scoreboard,
                       buckets, predictionService, rateLimit, moderation,
                       groq, commentary, stats, ask, seedAdmin
  scripts/             loadtest.js, watch.js, testGroq.js, testAsk.js
  tests/               unit and contract tests
  public/              built React app (generated by `npm run build`)
frontend/              React + Vite source
```

## Known limitations

- The AI features depend on a free quota. They degrade to templates or a 503, never to invented answers.
- Each server restart starts a new innings, so innings numbers keep growing.
- Chat rate limiting is in memory and works for one instance only.
- Moderation fails open when the AI is unavailable (word list still applies).
- Only the latest 50,000 balls (about a day and a half of play) are kept, because the free database is 512 MB and the simulator never stops. Older balls are deleted by a cleanup job, so "Ask the match" and the scoreboard cover the retained balls only. A production version would archive old innings instead.
- Only the `demo` match exists. Adding more means more simulators and a matches collection instead of a constant.