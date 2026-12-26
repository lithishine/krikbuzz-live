# Krikbuzz Live: architecture

## Diagram

```mermaid
flowchart LR
  subgraph Client["Browser (React + Vite, installable PWA)"]
    UI["Live / Predict / Chat / Ask tabs"]
    Hook["useMatch hook: applies balls, tracks last seq, reconnects"]
  end

  subgraph Server["One Node service on Render"]
    API["Express REST API (/api/*)"]
    Static["Static React build"]
    Hub["WebSocket hub (/ws)"]
    Sim["Ball simulator (demo match)"]
    Pred["Prediction settlement"]
    Com["Commentary (AI or template)"]
    Mod["Moderation (word list + AI)"]
    Ask["Ask the match (tool calling)"]
  end

  DB[("MongoDB Atlas")]
  LLM["Groq API (gpt-oss models)"]

  UI -->|HTTPS| API
  UI --> Static
  Hook <-->|WSS: balls, commentary, chat, leaderboard| Hub
  Sim -->|save ball| DB
  Sim --> Hub
  Sim --> Pred
  Sim --> Com
  Pred --> DB
  Com --> LLM
  Mod --> LLM
  Ask --> LLM
  Ask -->|tools read stored balls| DB
  API --> DB
```

### What happens when a ball is bowled

```mermaid
sequenceDiagram
  participant S as Simulator
  participant D as MongoDB
  participant H as WebSocket hub
  participant F as Fans
  S->>D: save ball (seq = last seq + 1)
  S->>H: broadcast ball
  H->>F: {type: "ball", seq, ...}
  S->>D: settle finished overs, update points
  H->>F: {type: "leaderboard"}
  S-->>H: commentary line (after the ball, never blocking)
  H->>F: {type: "commentary", seq, text}
```

### What happens when a fan reconnects

```mermaid
sequenceDiagram
  participant F as Fan (last seq = 120)
  participant H as WebSocket hub
  participant D as MongoDB
  F->>H: connect /ws?matchId=demo&since=120
  H->>H: add fan to room, not live yet (new balls are queued)
  H->>D: balls with seq > 120, oldest first
  D-->>H: 121, 122, 123
  H->>F: 121, 122, 123 (in order)
  H->>F: queued balls, skipping duplicates
  H->>H: mark fan live
```

## Data model (MongoDB, Mongoose)

| Collection | Fields | Indexes and rules |
| --- | --- | --- |
| `users` | email, name, passwordHash (bcrypt), role (`fan` or `admin`), timestamps | `email` unique. Role is set on the server only. |
| `balls` | matchId, seq, innings, over (0-based), legal, batRuns, extras, extraType, runs, wicket, wicketType, batter, bowler, commentary, commentarySource (`ai` or `template`) | **Unique `(matchId, seq)`**: sequence numbers can never repeat. |
| `predictions` | matchId, userId, innings, over, bucket, scored, points, actualBucket | **Unique `(matchId, userId, innings, over)`**: one prediction per fan per over. |
| `chatmessages` | matchId, userId, name, text, createdAt | Read newest 50 per match. |

Overs, run rate and extras are not stored on their own. The scoreboard is calculated from the balls each time, so it can never disagree with them. Overs count legal balls only, and `runRate = runs / legalBalls * 6`.

## Key design decisions

**Sequence numbers.** A ball's `seq` is the last stored `seq` plus one. If two writers collide, the unique index rejects the second one and the code retries. This keeps the numbers gap-free, which is what makes "send me everything after seq N" a correct and simple replay rule.

**Replay before live.** A reconnecting client is added to the room in a queued state, the missed balls are read and sent, then the queue is flushed with duplicates skipped. A ball bowled during the replay is sent once, in order.

**Predictions are locked on the server.** A prediction is rejected if any ball of that over (or a later one) already exists. The check runs again after the save to close the race where a ball lands in between. Scoring runs after each ball and settles any over that has 6 legal balls or has a later over after it. Points: 10 exact, 3 for a neighbouring bucket.

**The AI never writes to the live path.** The ball is saved and broadcast first. Commentary is produced afterwards and arrives as a separate message. If the AI is slow, out of quota, or returns something that is cut off or contains an invented number, a template line is used.

**Grounded answers.** "Ask the match" can only get facts by calling six database tools. A model answer with no tool call is replaced by a fixed refusal, and any number in the answer must appear in the tool output or the question.

**Roles.** The admin role is decided on the server from environment variables at startup, never from the request. `requireAuth` gives 401, `requireAdmin` gives 403.

## Trade-offs

| Decision | Why | Cost |
| --- | --- | --- |
| MongoDB instead of Postgres | Balls, chat and predictions are simple documents. Atlas has a free tier. | No joins. The leaderboard uses an aggregate with `$lookup`. |
| One service for API, WebSocket and site | One deploy, no cross-origin setup, cheapest to keep running. | The API and sockets share one process and one CPU. |
| In-process WebSocket hub | Simple and fast. Each ball is turned into JSON once and sent to everyone. | Cannot span instances without Redis pub/sub (not built). |
| Rate limit in memory | No extra service. | Works for one instance only. |
| Moderation fails open when the AI is unavailable | A free AI plan going down should not silence chat. The word list still runs. | Some abuse can slip past while the AI is out. |
| Rationed AI (viewer-gated, paced, circuit breaker) | The free quota is about 100 calls a day per model. | Not every ball gets an AI-written line. Others use templates. |
| Keep only the latest 50,000 balls | The free database holds 512 MB and the simulator never stops. | Ask and the scoreboard cover the retained balls only. Older history is deleted. |
| Each restart starts a new innings | The simulator keeps no state between restarts. | Innings numbers keep growing. |
| Ball feed capped at 500 per request | An uncapped `since=0` returned the whole history and took 15 s. | Clients page with `hasMore`. |

## What breaks first at 100,000 fans

See the section in `README.md`. In short: reconnect storms hitting MongoDB, then a single process holding every socket, then instances not sharing events.
