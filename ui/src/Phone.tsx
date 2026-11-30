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
  onExplain: (m: Message) => void;
  onChange: () => void;
}

const greeting = (iso: string) => {
  const h = Number(iso.slice(11, 13));
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
const longDate = (iso: string) =>
  new Date(iso + ':00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

export function Phone(props: Props) {
  const [tab, setTab] = useState<'home' | 'insights'>('home');
  const { session, result } = props;
  return (
    <section className="phone" aria-label="Simulated phone">
      <div className="phone-scroll">
        {tab === 'home' ? (
          <Home {...props} openInsights={() => setTab('insights')} />
        ) : (
          <div style={{ background: 'var(--surface-1)' }}>
            <div className="statusbar"><span>{session.now.slice(11)}</span><span className="sim-badge small">Simulated</span></div>
            <div className="hero-top">
              <button className="glass" onClick={() => setTab('home')} aria-label="Back">‹</button>
              <span className="serif" style={{ alignSelf: 'center', fontSize: 18 }}>Insights</span>
              <span style={{ width: 48 }} />
            </div>
            <InsightsTab insights={props.insights} charts={result.charts} />
          </div>
        )}
      </div>
      <div className="phone-tabs" style={{ marginTop: 10 }}>
        <button className={tab === 'home' ? 'on' : ''} onClick={() => setTab('home')}>Home</button>
        <button className={tab === 'insights' ? 'on' : ''} onClick={() => setTab('insights')}>Insights</button>
      </div>
    </section>
  );
}

function Home({ session, result, feed, selectedId, onExplain, onChange, openInsights }: Props & { openInsights: () => void }) {
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [openReply, setOpenReply] = useState<string | null>(null);
  const d = result.device;
  const p = session.persona;
  const latest = feed[0];
  const matched = p.setup.motion_scoring.status === 'matched';

  const reply = (m: Message) => {
    const text = drafts[m.id]?.trim();
    if (!text) return;
    const r = session.userAction({ type: 'reply', messageId: m.id, text }) as { reply: string };
    setReplies((x) => ({ ...x, [m.id]: r.reply }));
    setDrafts((x) => ({ ...x, [m.id]: '' }));
    setOpenReply(null);
    onChange();
  };

  return (
    <>
      <div className="hero">
        <div className="statusbar"><span>{session.now.slice(11)}</span><span className="sim-badge small">Simulated</span></div>
        <div className="hero-top">
          <span className="glass" aria-label="Menu">☰</span>
          <span style={{ display: 'flex', gap: 8 }}>
            <span className="glass" title="Journal">▤</span>
            <span className="glass" title="Ring">
              ◍ {!p.setup.ring.paired || d.lastSync === null ? 'No ring' : d.connected === false ? 'Not synced' : d.batteryPct !== null ? `${d.batteryPct}%` : 'Synced'}
            </span>
          </span>
        </div>
        <div className="greeting">
          <div className="eyebrow">{longDate(session.now)}</div>
          <h2>{greeting(session.now)},<br />{p.profile.display_name}.</h2>
        </div>
        <div className="moment">
          <div className="moment-head">
            <div className="orb" />
            <div>
              <h3>A moment with Essie</h3>
              <p>{latest ? latest.text : 'Nothing new right now.'}</p>
            </div>
          </div>
          <div className="moment-foot">
            <span>{latest ? 'Why did Essie say this?' : 'Talk, or leave a little note'}</span>
            {latest && <button className="link" onClick={() => onExplain(latest)} aria-label="See how Essie decided">→</button>}
          </div>
        </div>
      </div>

      <div className="sheet">
        <div className="handle" />
        <div className="card soft">
          <div className="motion-row"><span className="dot" />
            {matched ? 'Collecting motion data' : p.setup.ring.paired ? `Ring ${d.connected === false ? 'waiting to sync' : 'synced'}${d.lastSync ? ` · ${d.lastSync.slice(11)}` : ''}` : 'Connect your ring to start'}
          </div>
          {matched ? (
            <div className="symptom-chips">
              {['Tremor', 'Slowness', 'Dyskinesia'].map((x) => <button key={x} onClick={openInsights}>{x}</button>)}
            </div>
          ) : (
            <div className="symptom-chips"><button onClick={openInsights}>Steps</button><button onClick={openInsights}>Sleep</button><button onClick={openInsights}>Heart rate</button></div>
          )}
        </div>

        <div className="section-title">From Essie</div>
        {result.offerQuieterLevel && <p className="hint">Getting a lot of messages? You can choose a quieter contact level in settings.</p>}
        {feed.length === 0 && <p className="muted small">Nothing yet. Press +15 min or Play.</p>}
        {feed.map((m) => (
          <article key={m.id} className={`card ${selectedId === m.id ? 'selected' : ''} ${m.userResponse?.type === 'dismiss' ? 'dismissed' : ''}`}>
            <div className="card-meta">
              <span>{m.createdAt.slice(11)}{m.createdAt.slice(0, 10) !== session.now.slice(0, 10) ? ` · ${m.createdAt.slice(5, 10)}` : ''}</span>
              <span className={`chip ${m.tag === 'demo_only' ? 'demo' : ''}`}>{m.ruleId}</span>
              {m.wordingVariant === 'provisional' && <span className="chip warn">provisional baseline</span>}
            </div>
            <p>{m.text}</p>
            <div className="sources">{m.sourcesShown.join(' · ')}</div>
            {m.userResponse && <div className="response">You: {m.userResponse.type === 'reply' ? `"${m.userResponse.text}"` : m.userResponse.type.replace('_', ' ')}</div>}
            {replies[m.id] && <div className="essie-reply"><span className="orb" /><span>{replies[m.id]}</span></div>}
            <div className="card-actions">
              {m.family === 'B' && !m.userResponse && (
                <button className="btn small primary" onClick={() => {
                  const t = m.inputs.find((i) => i.metric === 'dose_due_time')?.value as string;
                  session.userAction({ type: 'markDoseTaken', time: t, messageId: m.id }); onChange();
                }}>Mark taken</button>
              )}
              <button className="btn small" onClick={() => setOpenReply(openReply === m.id ? null : m.id)}>Reply</button>
              {!m.userResponse && <button className="btn small ghost" onClick={() => { session.userAction({ type: 'dismiss', messageId: m.id }); onChange(); }}>Dismiss</button>}
              <button className="link" onClick={() => onExplain(m)}>How Essie decided →</button>
            </div>
            {openReply === m.id && (
              <div className="reply-row">
                <input className="field" autoFocus placeholder="Talk, or leave a little note" value={drafts[m.id] ?? ''}
                  onChange={(e) => setDrafts((x) => ({ ...x, [m.id]: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && reply(m)} />
                <button className="btn small primary" onClick={() => reply(m)}>Send</button>
              </div>
            )}
          </article>
        ))}

        <div className="section-title">Quick tasks</div>
        <div className="quick">
          <button className="btn small" onClick={() => { session.userAction({ type: 'openVitalsPage' }); onChange(); }}>Open vitals page</button>
          <button className="btn small" onClick={() => { session.userAction({ type: 'logActivity', kind: 'walk', minutes: 15 }); onChange(); }}>Log a 15-min walk</button>
          {p.medication.length === 0 && (
            <button className="btn small" onClick={() => { session.userAction({ type: 'declineMedication' }); onChange(); }}>No medication to add</button>
          )}
        </div>
      </div>
    </>
  );
}

function InsightsTab({ insights, charts }: { insights: Insights; charts: ChartPayload[] }) {
  const term = insights.baselineTerm;
  const hours = Array.from({ length: 24 }, (_, h) => h).filter((h) => h >= 6 && h <= 22);
  const motor = charts.find((c) => c.ruleId === 'I-07');
  return (
    <div className="insights">
      <div className="eyebrow">As synced at {insights.lastSync ? insights.lastSync.slice(11) : 'n/a'} · baseline {insights.graduation.level}</div>

      <h3>Steps by hour today</h3>
      <BarChart labels={hours.map((h) => String(h))} values={hours.map((h) => insights.steps.today[h])}
        overlay={insights.steps.typical ? hours.map((h) => insights.steps.typical![h]) : null} overlayLabel={`${term} (median)`} unit="steps" />
      {!insights.steps.typical && <p className="muted small">No {term} amount yet.</p>}

      <h3>Sleep</h3>
      <BarChart labels={insights.sleep.map((x) => x.date.slice(8))} values={insights.sleep.map((x) => x.minutes)}
        refLine={insights.sleepTypical} refLabel={`${term} (median)`} format={(v) => `${Math.floor(v / 60)}h ${Math.round(v % 60)}m`} unit="" />

      <h3>Resting heart rate</h3>
      <BarChart labels={insights.restingHr.map((x) => x.date.slice(8))} values={insights.restingHr.map((x) => x.bpm)}
        band={insights.hrRange.p10 !== null && insights.hrRange.p90 !== null ? [insights.hrRange.p10, insights.hrRange.p90] : null}
        bandLabel={`${term} range (p10 to p90)`} unit="bpm" baseline={50} />

      {motor && (
        <section>
          <h3>{motor.sourcesShown.join(' · ')}</h3>
          <MotorChart chart={motor} />
        </section>
      )}
    </div>
  );
}
