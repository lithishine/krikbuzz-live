import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

const EXAMPLES = [
  'Who is the top scorer?',
  'What is the current score?',
  'Who has taken the most wickets?',
  'How many sixes so far?',
];

// Voice input uses the browser's built-in speech recognition (Chrome, Edge, Safari).
// If the browser has none, the microphone button is simply not shown.
const SpeechRecognition =
  typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export default function Ask({ matchId }) {
  const [question, setQuestion] = useState('');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const recogRef = useRef(null);

  useEffect(() => {
    return () => {
      if (recogRef.current) recogRef.current.abort();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  function speak(text) {
    if (!readAloud || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    // Remove the markdown stars so the voice does not read them out.
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/\*+/g, '')));
  }

  async function ask(value) {
    const q = value.trim();
    if (!q || busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await api.ask(matchId, q);
      setItems((prev) => [{ q, a: data.answer }, ...prev]);
      setQuestion('');
      speak(data.answer);
    } catch (err) {
      setError(err.status === 429 ? 'Too many questions. Please wait a few seconds.' : err.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleListening() {
    if (listening) {
      recogRef.current?.stop();
      return;
    }
    setError('');
    const recog = new SpeechRecognition();
    recog.lang = 'en-IN';
    recog.interimResults = true;
    recog.maxAlternatives = 1;
    let finalText = '';
    recog.onresult = (event) => {
      let text = '';
      for (let i = 0; i < event.results.length; i++) text += event.results[i][0].transcript;
      setQuestion(text);
      if (event.results[event.results.length - 1].isFinal) finalText = text;
    };
    recog.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError('Microphone access was blocked. Allow it in the browser to use voice.');
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setError('Voice input did not work. You can type the question instead.');
      }
    };
    recog.onend = () => {
      setListening(false);
      recogRef.current = null;
      if (finalText.trim()) ask(finalText);
    };
    recogRef.current = recog;
    setListening(true);
    recog.start();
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
          placeholder={listening ? 'Listening…' : 'e.g. Who is the top scorer?'}
          maxLength={300}
          autoComplete="off"
        />
        {SpeechRecognition && (
          <button
            type="button"
            className={'btn mic' + (listening ? ' listening' : '')}
            onClick={toggleListening}
            disabled={busy}
            aria-pressed={listening}
            aria-label={listening ? 'Stop listening' : 'Ask by voice'}
            title={listening ? 'Stop listening' : 'Ask by voice'}
          >
            {listening ? '■' : '🎤'}
          </button>
        )}
        <button className="btn primary" type="submit" disabled={busy || !question.trim()}>
          {busy ? 'Thinking…' : 'Ask'}
        </button>
      </form>

      {'speechSynthesis' in window && (
        <label className="muted read-aloud">
          <input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} /> Read answers
          aloud
        </label>
      )}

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
