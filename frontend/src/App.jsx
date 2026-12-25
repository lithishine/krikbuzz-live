import { useEffect, useRef, useState } from 'react';
import { api, clearSession, getSession, saveSession } from './api';
import { useMatch } from './useMatch';
import Scoreboard from './components/Scoreboard.jsx';
import BallFeed from './components/BallFeed.jsx';
import Predictions from './components/Predictions.jsx';
import Leaderboard from './components/Leaderboard.jsx';
import Chat from './components/Chat.jsx';
import Ask from './components/Ask.jsx';
import AuthPanel from './components/AuthPanel.jsx';

const TABS = [
  { id: 'live', label: 'Live' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

const STATUS_TEXT = {
  live: 'Live',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
};

function MatchView({ match, session, onAuth }) {
  const {
    scoreboard, balls, chat, status, loading, loadError, leaderboardTick, reload,
  } = useMatch(match.id);
  const [tab, setTab] = useState('live');
  const tabRefs = useRef({});

  function onTabKey(event, index) {
    let target = null;
    if (event.key === 'ArrowRight') target = (index + 1) % TABS.length;
    if (event.key === 'ArrowLeft') target = (index - 1 + TABS.length) % TABS.length;
    if (target !== null) {
      event.preventDefault();
      setTab(TABS[target].id);
      tabRefs.current[TABS[target].id]?.focus();
    }
  }

  if (loading) {
    return (
      <div className="card skeleton" role="status" aria-live="polite">
        <p>Loading the match…</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="card" role="alert">
        <p className="alert error">{loadError}</p>
        <button className="btn primary" onClick={reload}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <>
      <div className={'status ' + status} role="status">
        <span className="dot" aria-hidden="true" />
        {STATUS_TEXT[status] || status}
        {status !== 'live' && ' · you will catch up on any missed balls'}
      </div>

      <Scoreboard scoreboard={scoreboard} matchName={match.name} />

      <div className="tabs" role="tablist" aria-label="Match sections">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            role="tab"
            id={'tab-' + t.id}
            aria-selected={tab === t.id}
            aria-controls={'panel-' + t.id}
            tabIndex={tab === t.id ? 0 : -1}
            ref={(el) => (tabRefs.current[t.id] = el)}
            className={tab === t.id ? 'tab active' : 'tab'}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => onTabKey(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={'panel-' + tab} aria-labelledby={'tab-' + tab} className="panel">
        {tab === 'live' && <BallFeed balls={balls} />}

        {tab === 'predict' &&
          (session ? (
            <>
              <Predictions
                matchId={match.id}
                scoreboard={scoreboard}
                leaderboardTick={leaderboardTick}
              />
              <Leaderboard matchId={match.id} tick={leaderboardTick} meId={session.user.id} />
            </>
          ) : (
            <>
              <AuthPanel onAuth={onAuth} reason="Log in to predict overs and join the leaderboard." />
              <Leaderboard matchId={match.id} tick={leaderboardTick} meId={null} />
            </>
          ))}

        {tab === 'chat' &&
          (session ? (
            <Chat matchId={match.id} messages={chat} meName={session.user.name} />
          ) : (
            <AuthPanel onAuth={onAuth} reason="Log in to chat with other fans." />
          ))}

        {tab === 'ask' && <Ask matchId={match.id} />}
      </div>
    </>
  );
}

export default function App() {
  const [session, setSession] = useState(getSession());
  const [matches, setMatches] = useState(null);
  const [matchError, setMatchError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    function onLogout() {
      setSession(null);
    }
    window.addEventListener('krikbuzz:logout', onLogout);
    return () => window.removeEventListener('krikbuzz:logout', onLogout);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setMatchError('');
    api
      .matches()
      .then((data) => {
        if (!cancelled) setMatches(data.matches);
      })
      .catch((err) => {
        if (!cancelled) setMatchError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function handleAuth(next) {
    saveSession(next);
    setSession(next);
  }

  function logout() {
    clearSession();
    setSession(null);
  }

  const match = matches && matches[0];

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <h1 className="brand">
            Krik<span>buzz</span> Live
          </h1>
          {session ? (
            <div className="user">
              <span className="user-name">{session.user.name}</span>
              <button className="btn small" onClick={logout}>
                Log out
              </button>
            </div>
          ) : (
            <span className="muted light">Watching as guest</span>
          )}
        </div>
      </header>

      <main id="main" className="container">
        {matchError && (
          <div className="card" role="alert">
            <p className="alert error">{matchError}</p>
            <button className="btn primary" onClick={() => setAttempt((a) => a + 1)}>
              Try again
            </button>
          </div>
        )}
        {!matches && !matchError && (
          <div className="card skeleton" role="status">
            <p>Finding live matches…</p>
          </div>
        )}
        {matches && matches.length === 0 && (
          <div className="card">
            <p className="empty">No matches are live right now. Please check back soon.</p>
          </div>
        )}
        {match && <MatchView key={match.id} match={match} session={session} onAuth={handleAuth} />}
      </main>
    </>
  );
}
