import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

const BUCKETS = ['0-5', '6-10', '11+'];

export default function Predictions({ matchId, scoreboard, leaderboardTick }) {
  const next = scoreboard.nextOver;
  const key = next ? next.innings + ':' + next.over : '';

  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [mine, setMine] = useState(null);

  // A new over means a fresh prediction.
  useEffect(() => {
    setChoice('');
    setMessage(null);
  }, [key]);

  const loadMine = useCallback(async () => {
    try {
      const data = await api.myPredictions(matchId);
      setMine(data.predictions);
    } catch {
      setMine(null);
    }
  }, [matchId]);

  useEffect(() => {
    loadMine();
  }, [loadMine, key, leaderboardTick]);

  const already =
    next && mine && mine.find((p) => p.innings === next.innings && p.over === next.over);

  async function submit() {
    if (!next || !choice) return;
    setBusy(true);
    setMessage(null);
    try {
      await api.predict(matchId, { innings: next.innings, over: next.over, bucket: choice });
      setMessage({ type: 'ok', text: `Locked in: ${choice} runs.` });
      loadMine();
    } catch (err) {
      let text = err.message;
      if (err.status === 409) text = 'You already predicted this over.';
      if (err.status === 403) text = 'That over has already started, so predictions are locked.';
      setMessage({ type: 'error', text });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card" aria-labelledby="predict-heading">
        <h2 id="predict-heading" className="section-title">
          Predict the next over
        </h2>
        {!next ? (
          <p className="muted">Waiting for the match to start…</p>
        ) : (
          <>
            <p className="muted">
              How many runs will be scored in <strong>over {next.over + 1}</strong> (innings{' '}
              {next.innings})? Predictions lock when the over starts. You score 10 points for the
              right range and 3 for the neighbouring range.
            </p>

            {already ? (
              <p className="alert ok" role="status">
                Your prediction for this over: <strong>{already.bucket}</strong> runs.
              </p>
            ) : (
              <fieldset className="buckets">
                <legend className="sr-only">Runs in the next over</legend>
                {BUCKETS.map((b) => (
                  <label key={b} className={choice === b ? 'bucket selected' : 'bucket'}>
                    <input
                      type="radio"
                      name="bucket"
                      value={b}
                      checked={choice === b}
                      onChange={() => setChoice(b)}
                    />
                    <span>{b}</span>
                  </label>
                ))}
              </fieldset>
            )}

            {!already && (
              <button className="btn primary" onClick={submit} disabled={!choice || busy}>
                {busy ? 'Saving…' : 'Lock in prediction'}
              </button>
            )}

            {message && (
              <p
                className={'alert ' + (message.type === 'ok' ? 'ok' : 'error')}
                role={message.type === 'ok' ? 'status' : 'alert'}
              >
                {message.text}
              </p>
            )}
          </>
        )}
      </section>

      {mine && mine.length > 0 && (
        <section className="card" aria-labelledby="mine-heading">
          <h2 id="mine-heading" className="section-title">
            Your recent predictions
          </h2>
          <ul className="mine">
            {mine.map((p) => (
              <li key={p.innings + ':' + p.over}>
                <span>
                  Innings {p.innings}, over {p.over + 1}: <strong>{p.bucket}</strong>
                </span>
                <span className="muted">
                  {p.scored ? `${p.actualBucket || 'void'} · ${p.points} pts` : 'pending'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
