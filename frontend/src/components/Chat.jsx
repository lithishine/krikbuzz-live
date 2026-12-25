import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

function timeOf(value) {
  if (!value) return '';
  const date = new Date(value);
  return isNaN(date) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function Chat({ matchId, messages, meName }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function send(event) {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.postChat(matchId, value);
      setText('');
    } catch (err) {
      if (err.status === 422) setError('That message was blocked by moderation.');
      else if (err.status === 429) setError('Slow down: you can send 5 messages every 10 seconds.');
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card chat" aria-labelledby="chat-heading">
      <h2 id="chat-heading" className="section-title">
        Fan chat
      </h2>

      <div className="chat-list" ref={listRef} role="log" aria-live="polite" aria-label="Chat messages" tabIndex={0}>
        {messages.length === 0 ? (
          <p className="empty">No messages yet. Say hello to the other fans!</p>
        ) : (
          messages.map((m) => (
            <p key={m.id} className={m.name === meName ? 'msg mine' : 'msg'}>
              <span className="msg-name">{m.name}</span>
              <span className="msg-text">{m.text}</span>
              <span className="msg-time">{timeOf(m.at)}</span>
            </p>
          ))
        )}
      </div>

      <form onSubmit={send} className="chat-form">
        <label htmlFor="chat-input" className="sr-only">
          Your message
        </label>
        <input
          id="chat-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Say something about the match…"
          maxLength={300}
          autoComplete="off"
        />
        <button className="btn primary" type="submit" disabled={busy || !text.trim()}>
          {busy ? '…' : 'Send'}
        </button>
      </form>

      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
