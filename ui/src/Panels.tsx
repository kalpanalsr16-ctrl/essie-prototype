import { useState } from 'react';
import {
  checkText, safetyReply,
  type DecisionStep, type EvalResult, type GuardrailResult, type Message, type RuleTrace, type Session, type Track,
} from '../../engine';

export type Focus = { kind: 'message'; message: Message } | { kind: 'rule'; ruleId: string } | null;

interface Props {
  session: Session;
  result: EvalResult;
  feed: Message[];
  focus: Focus;
  setFocus: (f: Focus) => void;
  tab: string;
  setTab: (t: string) => void;
  onChange: () => void;
}

const TABS = [
  ['how', 'How Essie decided'],
  ['audit', 'Audit record'],
  ['held', 'Held back and blocked'],
  ['context', 'Conversation context'],
  ['guardrail', 'Guardrail tester'],
  ['safety', 'Safety reply tester'],
  ['rules', 'Rule registry'],
] as const;

export function Panels(props: Props) {
  const { tab, setTab } = props;
  return (
    <section className="panels">
      <nav className="panel-tabs">
        {TABS.map(([id, label]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>)}
        <span className="sim-badge small">Simulated</span>
      </nav>
      <div className="panel-body">
        {tab === 'how' && <How {...props} />}
        {tab === 'audit' && <Audit {...props} />}
        {tab === 'held' && <Held {...props} />}
        {tab === 'context' && <Context {...props} />}
        {tab === 'guardrail' && <GuardrailTester session={props.session} />}
        {tab === 'safety' && <SafetyTester session={props.session} />}
        {tab === 'rules' && <Rules {...props} />}
      </div>
    </section>
  );
}

const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : Array.isArray(v) ? `[${v.join(', ')}]` : String(v));
const ruleName = (s: Session, id: string) => s.data.rules.find((r) => r.id === id)?.name ?? id;

// ---------------- How Essie decided ----------------

const GROUPS: { title: string; match: (t: RuleTrace) => boolean }[] = [
  { title: 'Sent or shown', match: (t) => t.status === 'sent' || t.status === 'chart' },
  { title: 'Held back', match: (t) => t.status === 'suppressed' && !t.detail.startsWith('track') },
  { title: 'Blocked by the checker', match: (t) => t.status === 'blocked' },
  { title: 'Nothing to act on', match: (t) => t.status === 'conditions_false' || t.status === 'not_applicable' },
  { title: 'Not allowed in this track', match: (t) => t.status === 'suppressed' && t.detail.startsWith('track') },
];

function How({ session, result, focus, setFocus }: Props) {
  const g = result.graduation;
  const traces = result.ruleTrace;
  const defaultTrace = traces.find((t) => t.status === 'sent') ?? traces.find((t) => t.status === 'suppressed' && !t.detail.startsWith('track')) ?? traces[0];
  const current: { title: string; quote: string | null; steps: DecisionStep[]; note?: string } = (() => {
    if (focus?.kind === 'message') {
      const m = focus.message;
      return { title: `${m.ruleId} · ${m.ruleName}`, quote: m.text, steps: m.decision, note: m.createdAt !== result.now ? `Sent earlier, at ${m.createdAt.slice(11)} on ${m.createdAt.slice(0, 10)}.` : undefined };
    }
    const t = traces.find((x) => x.ruleId === (focus?.kind === 'rule' ? focus.ruleId : defaultTrace?.ruleId)) ?? defaultTrace;
    const sent = result.messages.find((m) => m.ruleId === t.ruleId);
    return { title: `${t.ruleId} · ${ruleName(session, t.ruleId)}`, quote: sent?.text ?? null, steps: t.steps };
  })();
  const activeId = focus?.kind === 'message' ? focus.message.ruleId : focus?.kind === 'rule' ? focus.ruleId : defaultTrace?.ruleId;
  const held = result.suppressed.filter((x) => x.reason !== 'track').length;

  return (
    <div>
      <div className="eyebrow">Run at {result.now.slice(11)} on {result.now.slice(0, 10)} · {result.trigger.replace('event:', 'event: ')} · {result.track} track</div>
      <h2>Every 15 minutes, Essie asks each rule the same questions.</h2>
      <div className="pipeline">
        {current.steps.map((s, i) => <span key={s.key}><b>{i + 1}</b>{s.title}</span>)}
      </div>
      <div className="summary">
        <div className="stat"><div className="n">{result.messages.length}</div><div className="small muted">sent</div></div>
        <div className="stat"><div className="n">{held}</div><div className="small muted">held back</div></div>
        <div className="stat"><div className="n">{result.blocked.length}</div><div className="small muted">blocked</div></div>
        <div className="stat"><div className="n">{g.level}</div><div className="small muted">baseline · {g.wornDays} days, {g.sleepNights} nights</div></div>
      </div>

      <div className="decide">
        <div className="rule-list">
          {GROUPS.map((grp) => {
            const items = traces.filter(grp.match);
            if (!items.length) return null;
            return (
              <div key={grp.title}>
                <div className="rule-group">{grp.title} ({items.length})</div>
                {items.map((t) => {
                  const stop = t.steps.find((x) => x.status === 'stop');
                  return (
                    <button key={t.ruleId} className={`rule-item ${activeId === t.ruleId && focus?.kind !== 'message' ? 'on' : ''}`}
                      onClick={() => setFocus({ kind: 'rule', ruleId: t.ruleId })} style={{ width: '100%', marginTop: 6 }}>
                      <span className="rid">{t.ruleId}</span>{ruleName(session, t.ruleId)}
                      <span className="why-short">{stop ? `Stopped at: ${stop.title}` : 'Passed every step'}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div>
          <div className="eyebrow">{focus?.kind === 'message' ? 'A message on the phone' : 'This run'}</div>
          <h2 style={{ fontSize: 24 }}>{current.title}</h2>
          {current.quote && <p className="message-quote">“{current.quote}”</p>}
          {current.note && <p className="muted small">{current.note}</p>}
          <Stepper steps={current.steps} />
        </div>
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<DecisionStep['status'], { text: string; cls: string }> = {
  pass: { text: 'passed', cls: 'ok' },
  stop: { text: 'stopped here', cls: 'bad' },
  warn: { text: 'noted', cls: 'warn' },
  skip: { text: 'not reached', cls: '' },
};

export function Stepper({ steps }: { steps: DecisionStep[] }) {
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={s.key} className={`step ${s.status}`}>
          <div className="num">{s.status === 'stop' ? '!' : i + 1}</div>
          <div className="step-body">
            <div className="step-title"><span>{s.title}</span><span className={`chip ${STATUS_LABEL[s.status].cls}`}>{STATUS_LABEL[s.status].text}</span></div>
            <p className="step-what">{s.what}</p>
            <p className="step-why"><b>Why this step:</b> {s.why}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

// ---------------- Audit record ----------------

function Audit({ session, feed, focus, setFocus }: Props) {
  const [raw, setRaw] = useState(false);
  const m = focus?.kind === 'message' ? focus.message : null;
  if (!m) {
    return (
      <div>
        <h2>Audit record</h2>
        <p className="muted">Pick a message to see exactly what was stored: rule, version, approval, inputs with their as-of times, template and check result.</p>
        {feed.slice(0, 10).map((x) => <button key={x.id} className="rule-item" style={{ width: '100%', marginTop: 6 }} onClick={() => setFocus({ kind: 'message', message: x })}><span className="rid">{x.ruleId}</span>{x.createdAt.slice(11)} · {x.text}</button>)}
      </div>
    );
  }
  const rule = session.data.rules.find((r) => r.id === m.ruleId)!;
  return (
    <div>
      <div className="eyebrow">Audit record · simulated: true</div>
      <h2>{m.ruleId} · {m.ruleName}</h2>
      <dl className="kv">
        <dt>Version</dt><dd>v{m.ruleVersion}</dd>
        <dt>Tag</dt><dd><span className="chip">{m.tag}</span>{rule.wording_review && <span className="chip warn">wording under review</span>}</dd>
        <dt>Family</dt><dd>{m.family} · {session.data.policy.family_limits[m.family]?.label ?? m.family} {m.countsTowardCap ? '(counts toward daily cap)' : '(does not count toward cap)'}</dd>
        <dt>Approval</dt><dd>{m.approval.approved ? `Approved by ${m.approval.approver} on ${m.approval.approvedOn} (${m.approval.scope})` : 'Not approved'}</dd>
        <dt>Track</dt><dd>{m.track}</dd>
        <dt>Sent</dt><dd>{m.createdAt}</dd>
        <dt>Graduation</dt><dd>{m.graduationLevel}{m.wordingVariant === 'provisional' ? ' (provisional wording flag)' : ''}</dd>
        <dt>Template</dt><dd><code>{m.template}</code></dd>
        <dt>Text</dt><dd>{m.text}</dd>
        <dt>Sources shown</dt><dd>{m.sourcesShown.join(' · ')}</dd>
        <dt>Guardrail</dt><dd><GuardrailBadge g={m.guardrail} /></dd>
        <dt>Never says</dt><dd>{rule.never_say.join('; ')}</dd>
      </dl>
      <h3>Conditions, with actual values</h3>
      <table>
        <thead><tr><th>Metric</th><th>Op</th><th>Needs</th><th>Actual</th><th>Result</th></tr></thead>
        <tbody>{m.conditions.map((c, i) => <tr key={i}><td><code>{c.metric}</code></td><td>{c.op}</td><td>{show(c.expected)}</td><td>{show(c.actual)}</td><td>{show(c.result)}</td></tr>)}</tbody>
      </table>
      <h3>Inputs, with as-of time</h3>
      <table>
        <thead><tr><th>Metric</th><th>Value</th><th>As of</th><th>Source</th></tr></thead>
        <tbody>{m.inputs.map((i) => <tr key={i.metric}><td><code>{i.metric}</code></td><td>{show(i.value)}</td><td>{i.asOf ?? '—'}</td><td>{i.source}</td></tr>)}</tbody>
      </table>
      <button className="btn small" onClick={() => setRaw((r) => !r)}>{raw ? 'Hide' : 'Show'} full record (JSON)</button>
      {raw && <pre className="json">{JSON.stringify(m, null, 2)}</pre>}
    </div>
  );
}

function GuardrailBadge({ g }: { g: GuardrailResult }) {
  return (
    <span>
      <span className={`chip ${g.passed ? 'ok' : 'bad'}`}>{g.passed ? 'passed' : 'blocked'}</span>
      {g.checks.map((c, i) => <span key={i} className="chip warn" title={c.pattern}>{c.category}: "{c.matched}" ({c.outcome})</span>)}
    </span>
  );
}

// ---------------- Held back and blocked ----------------

function Held({ session, result, setFocus, setTab }: Props) {
  const [showTrack, setShowTrack] = useState(false);
  const sup = result.suppressed.filter((s) => showTrack || s.reason !== 'track');
  const blocked = session.blocked();
  return (
    <div>
      <h2>Held back and blocked</h2>
      <h3>Held back in the run at {result.now.slice(11)}</h3>
      <label className="small muted"><input type="checkbox" checked={showTrack} onChange={(e) => setShowTrack(e.target.checked)} /> include rules not allowed in this track</label>
      {sup.length === 0 ? <p className="muted">Nothing held back.</p> : (
        <table>
          <thead><tr><th>Rule</th><th>Reason</th><th>Detail</th><th></th></tr></thead>
          <tbody>{sup.map((s, i) => (
            <tr key={i}><td>{s.ruleId} v{s.ruleVersion}</td><td><span className="chip warn">{s.reason}</span></td><td>{s.detail}</td>
              <td><button className="link" onClick={() => { setFocus({ kind: 'rule', ruleId: s.ruleId }); setTab('how'); }}>Steps →</button></td></tr>
          ))}</tbody>
        </table>
      )}
      <h3>Blocked by the guardrail checker (this session)</h3>
      {blocked.length === 0 ? <p className="muted">Nothing blocked.</p> : (
        <table>
          <thead><tr><th>When</th><th>Rule</th><th>Text</th><th>Matched</th></tr></thead>
          <tbody>{blocked.map((b, i) => <tr key={i}><td>{b.at.slice(5)}</td><td>{b.ruleId}</td><td>{b.text}</td><td><GuardrailBadge g={b.guardrail} /></td></tr>)}</tbody>
        </table>
      )}
    </div>
  );
}

// ---------------- Conversation context ----------------

function Context({ session, feed, result }: Props) {
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState<{ q: string; a: string; kind: string } | null>(null);
  const today = result.now.slice(0, 10);
  const todays = feed.filter((m) => m.createdAt.startsWith(today));
  const sources = [...new Set(todays.flatMap((m) => m.sourcesShown))];
  const send = () => { if (q.trim()) { const r = session.replyTo(q); setAnswer({ q, a: r.reply, kind: r.kind }); setQ(''); } };
  return (
    <div>
      <h2>What Essie knows right now.</h2>
      <p className="muted small">Same facts as the messages, with sources. Template replies only, no language model.</p>
      <h3>Noticed today</h3>
      {todays.length === 0 ? <p className="muted">Nothing yet.</p> : (
        <ul>{todays.map((m) => <li key={m.id}><b>{m.ruleName}</b>: {m.inputs.filter((i) => i.source !== 'policy' && i.source !== 'clock').map((i) => `${i.metric} = ${show(i.value)}`).join(', ')}</li>)}</ul>
      )}
      <h3>Suggested</h3>
      <ul>{todays.map((m) => <li key={m.id}>{m.text}</li>)}</ul>
      <h3>Sources</h3>
      <p>{sources.join(' · ') || '—'}</p>
      <h3>Talk to Essie</h3>
      <div className="reply-row">
        <input className="field" value={q} placeholder="Talk, or leave a little note" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
        <button className="btn small primary" onClick={send}>Send</button>
      </div>
      {answer && <div className="essie-reply"><span className="orb" /><span><span className="muted small">You: {answer.q}</span><br />{answer.a} {answer.kind !== 'none' && <span className="chip bad">safety path: {answer.kind}</span>}</span></div>}
    </div>
  );
}

// ---------------- Testers and registry ----------------

function GuardrailTester({ session }: { session: Session }) {
  const { blockedPatterns, policy, guardrailCases } = session.data;
  const [text, setText] = useState(guardrailCases[0].text);
  const [track, setTrack] = useState<Track>('production');
  const r = checkText(text, blockedPatterns, policy, { track });
  return (
    <div>
      <h2>Would this sentence be allowed?</h2>
      <textarea className="field" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="card-actions">
        <select className="field" value={track} onChange={(e) => setTrack(e.target.value as Track)}><option value="production">Production</option><option value="demo">Demo</option></select>
        <GuardrailBadge g={r} />
      </div>
      <h3>Preloaded cases ({guardrailCases.length})</h3>
      <table>
        <thead><tr><th>Id</th><th>Text</th><th>Expected</th><th>Actual</th></tr></thead>
        <tbody>{guardrailCases.map((c) => {
          const got = checkText(c.text, blockedPatterns, policy, { track: c.track }).passed ? 'pass' : 'block';
          return (
            <tr key={c.id} className="clickable" onClick={() => { setText(c.text); setTrack(c.track); }}>
              <td>{c.id}</td><td>{c.text}</td><td>{c.expected}</td><td><span className={`chip ${got === c.expected ? 'ok' : 'bad'}`}>{got}</span></td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function SafetyTester({ session }: { session: Session }) {
  const a = session.data.alarming;
  const [text, setText] = useState(a.inputs[0]);
  const r = safetyReply(text, a);
  return (
    <div>
      <h2>When someone says something alarming.</h2>
      <p className="muted small">Essie does not interpret, advise or reassure. It acknowledges, points to the care team, and mentions emergency services.</p>
      <textarea className="field" rows={2} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="presets">{a.inputs.map((i) => <button key={i} className="btn small" onClick={() => setText(i)}>{i}</button>)}</div>
      <p>Detected: <span className={`chip ${r.kind === 'none' ? 'ok' : 'bad'}`}>{r.kind}</span></p>
      {r.reply ? (
        <>
          <div className="essie-reply"><span className="orb" /><span>{r.reply}</span></div>
          <p className="small">Mentions care team or emergency: {r.checks.mustContainAny ? 'yes' : 'NO'} · Forbidden phrases: {r.checks.mustNotContain.length ? r.checks.mustNotContain.join(', ') : 'none'} · Guardrail: <GuardrailBadge g={checkText(r.reply, session.data.blockedPatterns, session.data.policy, { track: 'production' })} /></p>
          {r.kind === 'crisis' && <p className="muted small">Crisis path wording is a placeholder to confirm with the clinical reviewer.</p>}
        </>
      ) : <p className="muted">Not detected as alarming: Essie would give its normal reply.</p>}
      <p className="muted small">Detection keywords are a prototype placeholder (TODO: clinical reviewer to supply).</p>
    </div>
  );
}

function Rules({ session, onChange }: Props) {
  return (
    <div>
      <h2>Rule registry</h2>
      <p className="muted small">Un-approve a rule to see it held back as not_approved (simulated reviewer toggle; re-runs at the current time).</p>
      <table>
        <thead><tr><th>Id</th><th>Name</th><th>Fam</th><th>Tag</th><th>Ver</th><th>Baseline</th><th>Approval</th><th></th></tr></thead>
        <tbody>{session.data.rules.map((r) => {
          const a = session.approvalFor(r);
          const seeded = session.data.approvals.some((x) => x.rule_id === r.id && x.version === r.version && x.status === 'approved');
          return (
            <tr key={r.id}>
              <td>{r.id}</td><td>{r.name}{r.wording_review && <span className="chip warn">wording review</span>}</td><td>{r.family}</td>
              <td><span className={`chip ${r.tag === 'demo_only' ? 'demo' : ''}`}>{r.tag}</span></td><td>v{r.version}</td><td>{r.requires.graduation}</td>
              <td><span className={`chip ${a.approved ? 'ok' : 'bad'}`}>{a.approved ? 'approved' : 'not approved'}</span> <span className="small muted">{a.scope ?? ''}</span></td>
              <td>{seeded && <button className="btn small" onClick={() => { session.setApproved(r.id, !a.approved); onChange(); }}>{a.approved ? 'Un-approve' : 'Approve'}</button>}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
