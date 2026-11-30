import { useEffect, useMemo, useRef, useState } from 'react';
import { createSession, loadData, type Message, type Session, type Track } from '../../engine';
import { Phone } from './Phone';
import { Panels, type Focus } from './Panels';

const DATA = loadData();

export function App() {
  const [personaId, setPersonaId] = useState('existing_all_sources');
  const [scenarioId, setScenarioId] = useState('');
  const [track, setTrack] = useState<Track>('production');
  const [, setTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [focus, setFocus] = useState<Focus>(null);
  const [tab, setTab] = useState<'how' | string>('how');
  const [jump, setJump] = useState(DATA.personas.existing_all_sources.default_now);
  const sessionRef = useRef<Session | null>(null);

  const persona = DATA.personas[personaId];
  const refresh = () => setTick((t) => t + 1);

  const start = (pid: string, tr: Track, now?: string) => {
    sessionRef.current = createSession({ personaId: pid, track: tr, now, data: loadData() });
    setFocus(null);
    setJump(sessionRef.current.now);
    refresh();
  };

  if (!sessionRef.current) sessionRef.current = createSession({ personaId, track, data: loadData() });
  const s = sessionRef.current;

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => { s.advance(); setJump(s.now); setFocus(null); refresh(); }, 800);
    return () => clearInterval(id);
  }, [playing, s]);

  const result = s.evaluate();
  const feed = s.feed();
  const insights = useMemo(() => s.insights(), [s, result]);
  const explain = (m: Message) => { setFocus({ kind: 'message', message: m }); setTab('how'); };

  return (
    <div className="app">
      <header className="header">
        <div>
          <div className="eyebrow">Essara Health / Ask Essie · <span className="sim-badge small">Simulated</span></div>
          <h1>How Essie decides, step by step.</h1>
          <div className="muted">Pick a person and a moment. See what Essie would show, and the reason behind every step. No real people, data or services.</div>
        </div>
        <div className="controls">
          <label>Person
            <select className="field" value={personaId} onChange={(e) => { setPersonaId(e.target.value); setScenarioId(''); setPlaying(false); start(e.target.value, track); }}>
              {DATA.personaIndex.map((p) => <option key={p.id} value={p.id}>{DATA.personas[p.id].profile.display_name} · {p.label}</option>)}
            </select>
          </label>
          <label>Moment
            <select className="field" value={scenarioId} onChange={(e) => {
              const sc = persona.scenarios.find((x) => x.id === e.target.value);
              setScenarioId(e.target.value); setPlaying(false); start(personaId, track, sc?.now);
            }}>
              <option value="">Default time</option>
              {persona.scenarios.map((sc) => <option key={sc.id} value={sc.id}>{sc.label} ({sc.now.slice(11)})</option>)}
            </select>
          </label>
          <div className="seg" role="group" aria-label="Track">
            {(['production', 'demo'] as Track[]).map((t) => (
              <button key={t} className={track === t ? 'on' : ''} onClick={() => { setTrack(t); setPlaying(false); start(personaId, t, s.now); }}>
                {t === 'production' ? 'Production' : 'Demo'}
              </button>
            ))}
          </div>
          <div className="clock">
            <span className="time">{fmtClock(s.now)}</span>
            <button className="btn small" onClick={() => { s.advance(); setJump(s.now); setFocus(null); refresh(); }}>+15 min</button>
            <button className="btn small primary" onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
            <input className="field" type="datetime-local" value={jump} onChange={(e) => setJump(e.target.value)} />
            <button className="btn small" onClick={() => { if (jump) { s.setNow(jump.slice(0, 16)); setFocus(null); refresh(); } }}>Jump</button>
            <button className="btn small ghost" title="Event trigger: run immediately" onClick={() => { s.event('ring_sync'); refresh(); }}>Ring sync</button>
          </div>
        </div>
      </header>

      {track === 'demo' && <div className="demo-banner">Demo track: concepts for investors and partners. Simulated. Never reaches users.</div>}

      <main className="main">
        <Phone session={s} result={result} feed={feed} insights={insights}
          selectedId={focus?.kind === 'message' ? focus.message.id : null} onExplain={explain} onChange={refresh} />
        <Panels session={s} result={result} feed={feed} focus={focus} setFocus={setFocus} tab={tab} setTab={setTab} onChange={refresh} />
      </main>
      <footer className="footer">
        Simulated. Policy {DATA.policy.version}: thresholds and caps are proposed starting values. Regulatory content is a working draft, not legal advice.
      </footer>
    </div>
  );
}

export function fmtClock(iso: string) {
  const d = new Date(iso + ':00Z');
  return d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
}
