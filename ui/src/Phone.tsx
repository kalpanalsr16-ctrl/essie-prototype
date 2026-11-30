import { useState } from 'react';
import type { ChartPayload, EvalResult, Message, Session } from '../../engine';
import { BarChart, MotorChart } from './Charts';

type Insights = ReturnType<Session['insights']>;

interface Props {
  session: Session;
  result: EvalResult;
  feed: Message[];
  insights: Insights;
  selectedId: string | null;
  onSelect: (m: Message) => void;
  onChange: () => void;
}

export function Phone({ session, result, feed, insights, selectedId, onSelect, onChange }: Props) {
  const [tab, setTab] = useState<'home' | 'insights'>('home');
  return (
    <section className="phone" aria-label="Simulated phone">
      <div className="phone-top">
        <span>{session.now.slice(11)}</span>
        <span className="sim-badge small">Simulated</span>
        <span>{session.persona.profile.display_name}</span>
      </div>
      <div className="phone-tabs">
        <button className={tab === 'home' ? 'on' : ''} onClick={() => setTab('home')}>Home</button>
        <button className={tab === 'insights' ? 'on' : ''} onClick={() => setTab('insights')}>Insights</button>
      </div>
      <div className="phone-body">
        {tab === 'home'
          ? <Home session={session} result={result} feed={feed} selectedId={selectedId} onSelect={onSelect} onChange={onChange} />
          : <InsightsTab insights={insights} charts={result.charts} />}
      </div>
    </section>
  );
}

function Home({ session, result, feed, selectedId, onSelect, onChange }: Omit<Props, 'insights'>) {
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const d = result.device;
  const latest = feed[0];
  const ringLine = !session.persona.setup.ring.paired || d.lastSync === null
    ? 'Ring not connected'
    : `Ring ${d.connected === false ? 'not synced' : 'synced'} · last sync ${d.lastSync.slice(11)}${d.batteryPct !== null ? ` · battery ${d.batteryPct}%` : ''}`;

  const reply = (m: Message) => {
    const text = drafts[m.id]?.trim();
    if (!text) return;
    const r = session.userAction({ type: 'reply', messageId: m.id, text }) as { reply: string };
    setReplies((x) => ({ ...x, [m.id]: r.reply }));
    setDrafts((x) => ({ ...x, [m.id]: '' }));
    onChange();
  };

  return (
    <div className="home">
      <div className="status">{ringLine}</div>
      <div className="essie-card">
        <div className="essie-name">Essie</div>
        <p>{latest ? latest.text : 'Nothing new right now.'}</p>
        {result.offerQuieterLevel && <p className="hint">Getting a lot of messages? You can choose a quieter contact level in settings.</p>}
      </div>
      <div className="quick">
        <button onClick={() => { session.userAction({ type: 'openVitalsPage' }); onChange(); }}>Open vitals page</button>
        <button onClick={() => { session.userAction({ type: 'logActivity', kind: 'walk', minutes: 15 }); onChange(); }}>Log a 15-min walk</button>
        {session.persona.medication.length === 0 && (
          <button onClick={() => { session.userAction({ type: 'declineMedication' }); onChange(); }}>No medication to add</button>
        )}
      </div>
      <h3 className="feed-title">Notifications</h3>
      {feed.length === 0 && <p className="muted">No notifications yet. Press +15 min or Play.</p>}
      {feed.map((m) => (
        <article key={m.id} className={`card ${selectedId === m.id ? 'selected' : ''} ${m.userResponse?.type === 'dismiss' ? 'dismissed' : ''}`}>
          <div className="card-meta">
            <span>{m.createdAt.slice(5, 10)} {m.createdAt.slice(11)}</span>
            <span className={`chip tag-${m.tag}`}>{m.ruleId} · {m.tag}</span>
            {m.wordingVariant === 'provisional' && <span className="chip warn">provisional baseline</span>}
          </div>
          <p>{m.text}</p>
          <div className="sources">{m.sourcesShown.join(' · ')}</div>
          {m.userResponse && <div className="response">You: {m.userResponse.type === 'reply' ? `"${m.userResponse.text}"` : m.userResponse.type.replace('_', ' ')}</div>}
          {replies[m.id] && <div className="essie-reply">Essie: {replies[m.id]}</div>}
          <div className="card-actions">
            <button onClick={() => onSelect(m)}>Why?</button>
            {m.family === 'B' && !m.userResponse && (
              <button onClick={() => {
                const t = m.inputs.find((i) => i.metric === 'dose_due_time')?.value as string;
                session.userAction({ type: 'markDoseTaken', time: t, messageId: m.id }); onChange();
              }}>Mark taken</button>
            )}
            {!m.userResponse && <button onClick={() => { session.userAction({ type: 'dismiss', messageId: m.id }); onChange(); }}>Dismiss</button>}
          </div>
          <div className="reply-row">
            <input placeholder="Reply…" value={drafts[m.id] ?? ''} onChange={(e) => setDrafts((x) => ({ ...x, [m.id]: e.target.value }))}
              onKeyDown={(e) => e.key === 'Enter' && reply(m)} />
            <button onClick={() => reply(m)}>Send</button>
          </div>
        </article>
      ))}
    </div>
  );
}

function InsightsTab({ insights, charts }: { insights: Insights; charts: ChartPayload[] }) {
  const term = insights.baselineTerm;
  const hours = Array.from({ length: 24 }, (_, h) => h).filter((h) => h >= 6 && h <= 22);
  const motor = charts.find((c) => c.ruleId === 'I-07');
  return (
    <div className="insights">
      <p className="muted small">Data as synced at {insights.lastSync ? insights.lastSync.slice(11) : 'n/a'}. Baseline: {insights.graduation.level}.</p>

      <h3>Steps by hour today</h3>
      <BarChart
        labels={hours.map((h) => String(h))}
        values={hours.map((h) => insights.steps.today[h])}
        overlay={insights.steps.typical ? hours.map((h) => insights.steps.typical![h]) : null}
        overlayLabel={`${term} (median)`}
        unit="steps"
      />
      {!insights.steps.typical && <p className="muted small">No {term} amount yet.</p>}

      <h3>Sleep</h3>
      <BarChart
        labels={insights.sleep.map((s) => s.date.slice(8))}
        values={insights.sleep.map((s) => s.minutes)}
        refLine={insights.sleepTypical}
        refLabel={`${term} (median)`}
        format={(v) => `${Math.floor(v / 60)}h ${Math.round(v % 60)}m`}
        unit=""
      />

      <h3>Resting heart rate</h3>
      <BarChart
        labels={insights.restingHr.map((s) => s.date.slice(8))}
        values={insights.restingHr.map((s) => s.bpm)}
        band={insights.hrRange.p10 !== null && insights.hrRange.p90 !== null ? [insights.hrRange.p10, insights.hrRange.p90] : null}
        bandLabel={`${term} range (p10 to p90)`}
        unit="bpm"
        baseline={50}
      />

      {motor && (
        <section className="motor">
          <h3>{motor.sourcesShown.join(' · ')}</h3>
          <MotorChart chart={motor} />
        </section>
      )}
    </div>
  );
}
