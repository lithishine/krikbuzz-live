function chipLabel(b) {
  if (b.wicket) return 'W';
  if (b.extraType === 'wide') return b.runs > 1 ? 'Wd+' + (b.runs - 1) : 'Wd';
  if (b.extraType === 'noball') return 'Nb' + (b.batRuns ? '+' + b.batRuns : '');
  return b.runs === 0 ? '·' : String(b.runs);
}

function chipSpeech(b) {
  if (b.wicket) return 'Wicket, ' + b.wicketType;
  if (b.extraType === 'wide') return 'Wide';
  if (b.extraType === 'noball') return 'No ball';
  return b.runs === 0 ? 'Dot ball' : b.runs + (b.runs === 1 ? ' run' : ' runs');
}

function chipClass(b) {
  if (b.wicket) return 'chip wicket';
  if (b.extraType) return 'chip extra';
  if (b.batRuns === 6) return 'chip six';
  if (b.batRuns === 4) return 'chip four';
  if (b.runs === 0) return 'chip dot';
  return 'chip';
}

function fallbackText(b) {
  if (b.wicket) return `WICKET! ${b.batter} is out, ${b.wicketType}. ${b.bowler} strikes.`;
  if (b.extraType === 'wide') return `Wide from ${b.bowler}.`;
  if (b.extraType === 'noball') return `No-ball from ${b.bowler}.`;
  if (b.runs === 0) return `Dot ball. ${b.bowler} to ${b.batter}.`;
  return `${b.bowler} to ${b.batter}: ${b.runs} run${b.runs > 1 ? 's' : ''}.`;
}

function announcement(b) {
  if (!b) return '';
  if (b.wicket) return `Wicket! ${b.batter} is out, ${b.wicketType}.`;
  if (b.batRuns === 6) return `Six by ${b.batter}.`;
  if (b.batRuns === 4) return `Four by ${b.batter}.`;
  return '';
}

export default function BallFeed({ balls }) {
  const latest = balls[balls.length - 1];
  const thisOver = latest
    ? balls.filter((b) => b.innings === latest.innings && b.over === latest.over)
    : [];
  const feed = [...balls].reverse().slice(0, 30);

  return (
    <section className="card" aria-labelledby="feed-heading">
      <h2 id="feed-heading" className="section-title">
        {latest ? `This over (over ${latest.over + 1})` : 'Ball by ball'}
      </h2>

      {/* Only wickets and boundaries are announced to screen readers, to avoid constant chatter. */}
      <div className="sr-only" aria-live="polite" role="status">
        {announcement(latest)}
      </div>

      {balls.length === 0 ? (
        <p className="empty">No balls yet. The next delivery will appear here.</p>
      ) : (
        <>
          <ol className="chips" aria-label="Deliveries this over">
            {thisOver.map((b) => (
              <li key={b.seq} className={chipClass(b)} aria-label={chipSpeech(b)}>
                {chipLabel(b)}
              </li>
            ))}
          </ol>
          <ul className="feed">
            {feed.map((b) => (
              <li key={b.seq} className="feed-item">
                <span className={chipClass(b)} aria-hidden="true">
                  {chipLabel(b)}
                </span>
                <div>
                  <p className="feed-text">{b.commentary || fallbackText(b)}</p>
                  <p className="feed-meta">
                    Over {b.over + 1} · Ball #{b.seq}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
