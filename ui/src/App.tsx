import { useEffect, useMemo, useRef, useState } from 'react';
import { createSession, loadData, type Message, type Session, type Track } from '../../engine';
import { Phone } from './Phone';
import { Panels } from './Panels';

const DATA = loadData();

export function App() {
  const [personaId, setPersonaId] = useState('existing_all_sources');
  const [scenarioId, setScenarioId] = useState('');
  const [track, setTrack] = useState<Track>('production');
  const [, setTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<Message | null>(null);
  const [jump, setJump] = useState(DATA.personas.existing_all_sources.default_now);
  const sessionRef = useRef<Session | null>(null);

  const persona = DATA.personas[personaId];
  const refresh = () => setTick((t) => t + 1);

  const start = (pid: string, tr: Track, now?: string) => {
    sessionRef.current = createSession({ personaId: pid, track: tr, now, data: loadData() });
    setSelected(null);
    setJump(sessionRef.current.now);
    refresh();
  };

  if (!sessionRef.current) sessionRef.current = createSession({ personaId, track, data: loadData() });
  const s = sessionRef.current;

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => { s.advance(); setJump(s.now); refresh(); }, 700);
    return () => clearInterval(id);
  }, [playing, s]);

  const result = s.evaluate();
  const feed = s.feed();
  const insights = useMemo(() => s.insights(), [s, result]);

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <span className="sim-badge">Simulated</span>
          <h1>Ask Essie</h1>
          <span className="muted">Rule engine explorer. No real users, data or APIs.</span>
        </div>
        <div className="controls">
          <label>Persona
            <select value={personaId} onChange={(e) => { setPersonaId(e.target.value); setScenarioId(''); setPlaying(false); start(e.target.value, track); }}>
              {DATA.personaIndex.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label>Scenario
            <select value={scenarioId} onChange={(e) => {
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
            <button onClick={() => { s.advance(); setJump(s.now); refresh(); }}>+15 min</button>
            <button onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
            <input type="datetime-local" value={jump} onChange={(e) => setJump(e.target.value)} />
            <button onClick={() => { if (jump) { s.setNow(jump.slice(0, 16)); refresh(); } }}>Jump</button>
            <button title="Event trigger: run a sweep now" onClick={() => { s.event('ring_sync'); refresh(); }}>Ring sync event</button>
          </div>
        </div>
      </header>

      {track === 'demo' && <div className="demo-banner">Demo track: concepts for investors and partners. Simulated. Never reaches users.</div>}

      <main className="main">
        <Phone
          session={s}
          result={result}
          feed={feed}
          insights={insights}
          selectedId={selected?.id ?? null}
          onSelect={setSelected}
          onChange={refresh}
        />
        <Panels session={s} result={result} feed={feed} selected={selected} onSelect={setSelected} onChange={refresh} />
      </main>
      <footer className="footer muted">
        Simulated. {DATA.policy.version} policy values are proposed starting points. Regulatory content is a working draft, not legal advice.
      </footer>
    </div>
  );
}

export function fmtClock(iso: string) {
  const d = new Date(iso + ':00Z');
  return d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
}
