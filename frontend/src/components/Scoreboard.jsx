export default function Scoreboard({ scoreboard, matchName }) {
  return (
    <section className="card scoreboard" aria-labelledby="score-heading">
      <h2 id="score-heading" className="eyebrow">
        {matchName || 'Live score'} · Innings {scoreboard.innings}
      </h2>
      <p className="score" aria-label={`${scoreboard.runs} for ${scoreboard.wickets}`}>
        <span className="score-main">
          {scoreboard.runs}/{scoreboard.wickets}
        </span>
        <span className="score-overs" aria-label={`${scoreboard.overs} overs`}>
          ({scoreboard.overs} ov)
        </span>
      </p>
      <dl className="stats">
        <div>
          <dt>Run rate</dt>
          <dd>{scoreboard.runRate.toFixed(2)}</dd>
        </div>
        <div>
          <dt>Extras</dt>
          <dd>{scoreboard.extras}</dd>
        </div>
        <div>
          <dt>Balls</dt>
          <dd>{scoreboard.legalBalls}</dd>
        </div>
      </dl>
    </section>
  );
}
