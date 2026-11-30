import { useState } from 'react';
import { checkText, safetyReply, type EvalResult, type GuardrailResult, type Message, type Session, type Track } from '../../engine';

interface Props {
  session: Session;
  result: EvalResult;
  feed: Message[];
  selected: Message | null;
  onSelect: (m: Message | null) => void;
  onChange: () => void;
}

const TABS = [
  ['why', 'Why this fired'],
  ['held', 'Held back and blocked'],
  ['trace', 'Sweep trace'],
  ['context', 'Conversation context'],
  ['guardrail', 'Guardrail tester'],
  ['safety', 'Safety reply tester'],
  ['rules', 'Rule registry'],
] as const;
type Tab = (typeof TABS)[number][0];

export function Panels(props: Props) {
  const [tab, setTab] = useState<Tab>('why');
  return (
    <section className="panels">
      <nav className="panel-tabs">
        {TABS.map(([id, label]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>)}
        <span className="sim-badge small">Simulated</span>
      </nav>
      <div className="panel-body">
        {tab === 'why' && <Why {...props} />}
        {tab === 'held' && <Held {...props} />}
        {tab === 'trace' && <Trace {...props} />}
        {tab === 'context' && <Context {...props} />}
        {tab === 'guardrail' && <GuardrailTester session={props.session} />}
        {tab === 'safety' && <SafetyTester session={props.session} />}
        {tab === 'rules' && <Rules {...props} />}
      </div>
    </section>
  );
}

const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : Array.isArray(v) ? `[${v.join(', ')}]` : String(v));

function Why({ session, selected, feed, onSelect }: Props) {
  const [raw, setRaw] = useState(false);
  if (!selected) {
    return (
      <div>
        <p className="muted">Pick a notification (press "Why?" on a card) to see the rule, inputs, version and approval behind it.</p>
        {feed.slice(0, 8).map((m) => <button key={m.id} className="linkish" onClick={() => onSelect(m)}>{m.createdAt.slice(11)} {m.ruleId}: {m.text}</button>)}
      </div>
    );
  }
  const m = selected;
  const rule = session.data.rules.find((r) => r.id === m.ruleId)!;
  return (
    <div className="why">
      <h2>{m.ruleId} · {m.ruleName}</h2>
      <dl className="kv">
        <dt>Version</dt><dd>v{m.ruleVersion}</dd>
        <dt>Tag</dt><dd><span className={`chip tag-${m.tag}`}>{m.tag}</span>{rule.wording_review && <span className="chip warn">wording under review</span>}</dd>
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
        <tbody>{m.conditions.map((c, i) => (
          <tr key={i}><td><code>{c.metric}</code></td><td>{c.op}</td><td>{show(c.expected)}</td><td>{show(c.actual)}</td><td>{show(c.result)}</td></tr>
        ))}</tbody>
      </table>
      <h3>Inputs, with as-of time</h3>
      <table>
        <thead><tr><th>Metric</th><th>Value</th><th>As of</th><th>Source</th></tr></thead>
        <tbody>{m.inputs.map((i) => (
          <tr key={i.metric}><td><code>{i.metric}</code></td><td>{show(i.value)}</td><td>{i.asOf ?? '—'}</td><td>{i.source}</td></tr>
        ))}</tbody>
      </table>
      <button onClick={() => setRaw((r) => !r)}>{raw ? 'Hide' : 'Show'} audit record (JSON)</button>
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

function Held({ session, result }: Props) {
  const [showTrack, setShowTrack] = useState(false);
  const sup = result.suppressed.filter((s) => showTrack || s.reason !== 'track');
  const blocked = session.blocked();
  return (
    <div>
      <h3>Held back in the last sweep ({result.now.slice(11)}, {result.trigger})</h3>
      <label className="small"><input type="checkbox" checked={showTrack} onChange={(e) => setShowTrack(e.target.checked)} /> include rules filtered by track</label>
      {sup.length === 0 ? <p className="muted">Nothing held back.</p> : (
        <table>
          <thead><tr><th>Rule</th><th>Tag</th><th>Reason</th><th>Detail</th></tr></thead>
          <tbody>{sup.map((s, i) => <tr key={i}><td>{s.ruleId} v{s.ruleVersion}</td><td>{s.tag}</td><td><span className="chip warn">{s.reason}</span></td><td>{s.detail}</td></tr>)}</tbody>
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

function Trace({ result }: Props) {
  const g = result.graduation;
  return (
    <div>
      <p>Sweep at <b>{result.now}</b> ({result.trigger}), track <b>{result.track}</b>. Last ring sync: {result.device.lastSync ?? 'none'}.</p>
      <p>Graduation: <b>{g.level}</b> · worn days {g.wornDays} · nights {g.sleepNights} · per metric: sleep {g.perMetric.sleep}, steps {g.perMetric.steps}, resting HR {g.perMetric.resting_hr}</p>
      <table>
        <thead><tr><th>Rule</th><th>Status</th><th>Detail</th></tr></thead>
        <tbody>{result.ruleTrace.map((t) => <tr key={t.ruleId}><td>{t.ruleId}</td><td><span className={`chip st-${t.status}`}>{t.status}</span></td><td>{t.detail}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function Context({ session, feed, result }: Props) {
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState<{ q: string; a: string; kind: string } | null>(null);
  const today = result.now.slice(0, 10);
  const todays = feed.filter((m) => m.createdAt.startsWith(today));
  const sources = [...new Set(todays.flatMap((m) => m.sourcesShown))];
  return (
    <div>
      <p className="muted small">What Essie "knows" now. Same facts as the messages, with sources. Template replies only (no language model).</p>
      <h3>Noticed today</h3>
      {todays.length === 0 ? <p className="muted">Nothing yet.</p> : (
        <ul>{todays.map((m) => (
          <li key={m.id}><b>{m.ruleName}</b> ({m.ruleId}): {m.inputs.filter((i) => i.source !== 'policy' && i.source !== 'clock').map((i) => `${i.metric} = ${show(i.value)}`).join(', ')}</li>
        ))}</ul>
      )}
      <h3>Suggested</h3>
      <ul>{todays.map((m) => <li key={m.id}>{m.text}</li>)}</ul>
      <h3>Sources</h3>
      <p>{sources.join(' · ') || '—'}</p>
      <h3>Talk to Essie</h3>
      <div className="reply-row">
        <input value={q} placeholder="Type a message…" onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && q.trim()) { const r = session.replyTo(q); setAnswer({ q, a: r.reply, kind: r.kind }); setQ(''); } }} />
        <button onClick={() => { if (q.trim()) { const r = session.replyTo(q); setAnswer({ q, a: r.reply, kind: r.kind }); setQ(''); } }}>Send</button>
      </div>
      {answer && <div className="essie-reply"><div className="muted small">You: {answer.q}</div>Essie: {answer.a} {answer.kind !== 'none' && <span className="chip bad">safety path: {answer.kind}</span>}</div>}
    </div>
  );
}

function GuardrailTester({ session }: { session: Session }) {
  const { blockedPatterns, policy, guardrailCases } = session.data;
  const [text, setText] = useState(guardrailCases[0].text);
  const [track, setTrack] = useState<Track>('production');
  const r = checkText(text, blockedPatterns, policy, { track });
  return (
    <div>
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row">
        <select value={track} onChange={(e) => setTrack(e.target.value as Track)}><option value="production">Production</option><option value="demo">Demo</option></select>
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
      <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="presets">{a.inputs.map((i) => <button key={i} onClick={() => setText(i)}>{i}</button>)}</div>
      <p>Detected: <span className={`chip ${r.kind === 'none' ? 'ok' : 'bad'}`}>{r.kind}</span></p>
      {r.reply ? (
        <>
          <div className="essie-reply">Essie: {r.reply}</div>
          <p className="small">Contains care team or emergency: {r.checks.mustContainAny ? 'yes' : 'NO'} · Forbidden phrases: {r.checks.mustNotContain.length ? r.checks.mustNotContain.join(', ') : 'none'} · Guardrail: <GuardrailBadge g={checkText(r.reply, session.data.blockedPatterns, session.data.policy, { track: 'production' })} /></p>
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
      <p className="muted small">Un-approve a rule to see it held back as not_approved (simulated reviewer toggle; re-runs the sweep at the current time).</p>
      <table>
        <thead><tr><th>Id</th><th>Name</th><th>Fam</th><th>Tag</th><th>Ver</th><th>Needs</th><th>Approval</th><th></th></tr></thead>
        <tbody>{session.data.rules.map((r) => {
          const a = session.approvalFor(r);
          const seeded = session.data.approvals.some((x) => x.rule_id === r.id && x.version === r.version && x.status === 'approved');
          return (
            <tr key={r.id}>
              <td>{r.id}</td><td>{r.name}{r.wording_review && <span className="chip warn">wording review</span>}</td><td>{r.family}</td>
              <td><span className={`chip tag-${r.tag}`}>{r.tag}</span></td><td>v{r.version}</td><td>{r.requires.graduation}</td>
              <td><span className={`chip ${a.approved ? 'ok' : 'bad'}`}>{a.approved ? 'approved' : 'not approved'}</span> <span className="small muted">{a.scope ?? ''}</span></td>
              <td>{seeded && <button onClick={() => { session.setApproved(r.id, !a.approved); onChange(); }}>{a.approved ? 'Un-approve' : 'Approve'}</button>}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
