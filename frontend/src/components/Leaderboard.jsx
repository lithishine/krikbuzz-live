import { useEffect, useState } from 'react';
import { api } from '../api';

export default function Leaderboard({ matchId, tick, meId }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await api.leaderboard(matchId);
        if (!cancelled) {
          setRows(data.leaderboard);
          setError('');
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }

    load();
    const timer = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [matchId, tick]);

  return (
    <section className="card" aria-labelledby="lb-heading">
      <h2 id="lb-heading" className="section-title">
        Leaderboard
      </h2>

      {error && !rows && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {!rows && !error && <p className="muted">Loading leaderboard…</p>}
      {rows && rows.length === 0 && (
        <p className="empty">No predictions yet. Be the first to predict an over!</p>
      )}
      {rows && rows.length > 0 && (
        <ol className="leaders">
          {rows.slice(0, 20).map((r) => (
            <li key={r.userId} className={r.userId === meId ? 'leader me' : 'leader'}>
              <span className="rank">{r.rank}</span>
              <span className="leader-name">
                {r.name}
                {r.userId === meId && <em> (you)</em>}
              </span>
              <span className="leader-points">{r.points} pts</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
