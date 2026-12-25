import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

const MAX_BALLS = 60;

export function oversText(legalBalls) {
  return Math.floor(legalBalls / 6) + '.' + (legalBalls % 6);
}

// Adds one ball to the scoreboard. Balls we have already counted are ignored,
// so a replayed or duplicated ball can never be counted twice.
function applyBall(scoreboard, ball) {
  if (!scoreboard) return scoreboard;
  if (ball.seq <= scoreboard.lastSeq) return scoreboard;

  const base =
    ball.innings === scoreboard.innings
      ? scoreboard
      : { ...scoreboard, innings: ball.innings, runs: 0, wickets: 0, legalBalls: 0, extras: 0 };

  const legalBalls = base.legalBalls + (ball.legal ? 1 : 0);
  const runs = base.runs + ball.runs;
  return {
    ...base,
    runs,
    wickets: base.wickets + (ball.wicket ? 1 : 0),
    extras: base.extras + (ball.extras || 0),
    legalBalls,
    overs: oversText(legalBalls),
    runRate: legalBalls ? Math.round((runs / legalBalls) * 6 * 100) / 100 : 0,
    lastSeq: ball.seq,
  };
}

// Loads a match, keeps a WebSocket open, and keeps everything in sync.
// On reconnect it asks the server for every ball after the last one it saw,
// so a fan who loses network catches up without missing a delivery.
export function useMatch(matchId) {
  const [scoreboard, setScoreboard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [chat, setChat] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [leaderboardTick, setLeaderboardTick] = useState(0);
  const [attempt, setAttempt] = useState(0);

  const lastSeq = useRef(0);
  const lastPosition = useRef(null);

  const refreshScoreboard = useCallback(async () => {
    try {
      const fresh = await api.scoreboard(matchId);
      // Only accept the server copy if it is at least as new as ours.
      setScoreboard((prev) => (!prev || fresh.lastSeq >= prev.lastSeq ? fresh : prev));
    } catch {
      /* keep showing the locally updated scoreboard */
    }
  }, [matchId]);

  useEffect(() => {
    let closed = false;
    let socket = null;
    let timer = null;
    let retry = 0;

    setLoading(true);
    setLoadError('');
    setStatus('connecting');
    setScoreboard(null);
    setBalls([]);
    setChat([]);
    lastSeq.current = 0;
    lastPosition.current = null;

    function handle(message) {
      if (message.type === 'ball') {
        if (message.seq <= lastSeq.current) return;
        lastSeq.current = message.seq;

        const position = message.innings + ':' + message.over;
        const overChanged = lastPosition.current !== null && lastPosition.current !== position;
        lastPosition.current = position;

        setBalls((prev) => [...prev, message].slice(-MAX_BALLS));
        setScoreboard((prev) => applyBall(prev, message));
        // A new over (or innings) changes which over fans can predict next.
        if (overChanged) refreshScoreboard();
      } else if (message.type === 'commentary') {
        setBalls((prev) =>
          prev.map((b) => (b.seq === message.seq ? { ...b, commentary: message.text } : b))
        );
      } else if (message.type === 'chat') {
        setChat((prev) =>
          prev.some((c) => c.id === message.id) ? prev : [...prev, message].slice(-100)
        );
      } else if (message.type === 'leaderboard') {
        setLeaderboardTick((t) => t + 1);
      }
    }

    function connect() {
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url =
        protocol + '://' + window.location.host +
        '/ws?matchId=' + encodeURIComponent(matchId) +
        '&since=' + lastSeq.current;

      socket = new WebSocket(url);
      socket.onopen = () => {
        retry = 0;
        setStatus('live');
      };
      socket.onmessage = (event) => {
        try {
          handle(JSON.parse(event.data));
        } catch {
          /* ignore a malformed message */
        }
      };
      socket.onclose = () => {
        if (closed) return;
        setStatus('reconnecting');
        const delay = Math.min(1000 * 2 ** retry, 8000);
        retry += 1;
        timer = setTimeout(connect, delay);
      };
      socket.onerror = () => {
        try {
          socket.close();
        } catch {
          /* ignore */
        }
      };
    }

    (async () => {
      try {
        const sb = await api.scoreboard(matchId);
        const [recent, history] = await Promise.all([
          // Optional: if it fails (for example offline) the scorecard still shows.
          api.balls(matchId, Math.max(0, sb.lastSeq - 30)).catch(() => ({ balls: [] })),
          api.chatHistory(matchId).catch(() => ({ messages: [] })),
        ]);
        if (closed) return;

        // Only keep balls the scoreboard already includes. The WebSocket
        // replays everything after sb.lastSeq, so nothing is shown twice.
        const initial = recent.balls.filter((b) => b.seq <= sb.lastSeq).slice(-MAX_BALLS);
        const last = initial[initial.length - 1];

        lastSeq.current = sb.lastSeq;
        lastPosition.current = last ? last.innings + ':' + last.over : null;
        setScoreboard(sb);
        setBalls(initial);
        setChat(history.messages || []);
        setLoading(false);
        connect();
      } catch (err) {
        if (closed) return;
        setLoadError(err.message || 'Could not load the match.');
        setLoading(false);
      }
    })();

    return () => {
      closed = true;
      clearTimeout(timer);
      if (socket) socket.close();
    };
  }, [matchId, attempt, refreshScoreboard]);

  const reload = useCallback(() => setAttempt((a) => a + 1), []);

  return { scoreboard, balls, chat, status, loading, loadError, leaderboardTick, reload };
}
