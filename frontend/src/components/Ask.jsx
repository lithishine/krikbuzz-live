import { useState } from 'react';
import { api } from '../api';

const EXAMPLES = [
  'Who is the top scorer?',
  'What is the current score?',
  'Who has taken the most wickets?',
  'How many sixes so far?',
];

export default function Ask({ matchId }) {
  const [question, setQuestion] = useState('');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function ask(value) {
    const q = value.trim();
    if (!q || busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await api.ask(matchId, q);
      setItems((prev) => [{ q, a: data.answer }, ...prev]);
      setQuestion('');
    } catch (err) {
      setError(err.status === 429 ? 'Too many questions. Please wait a few seconds.' : err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="ask-heading">
      <h2 id="ask-heading" className="section-title">
        Ask the match
      </h2>
      <p className="muted">
        Answers come only from this match&rsquo;s recorded data. If the data can&rsquo;t answer, the AI says so.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="chat-form"
      >
        <label htmlFor="ask-input" className="sr-only">
          Your question
        </label>
        <input
          id="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. Who is the top scorer?"
          maxLength={300}
          autoComplete="off"
        />
        <button className="btn primary" type="submit" disabled={busy || !question.trim()}>
          {busy ? 'Thinking…' : 'Ask'}
        </button>
      </form>

      <div className="examples">
        {EXAMPLES.map((e) => (
          <button key={e} type="button" className="pill" disabled={busy} onClick={() => ask(e)}>
            {e}
          </button>
        ))}
      </div>

      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}

      <div aria-live="polite">
        {items.length === 0 && !busy && <p className="empty">Ask a question to get started.</p>}
        {items.map((item, i) => (
          <div key={items.length - i} className="qa">
            <p className="q">{item.q}</p>
            <p className="a">{item.a}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
