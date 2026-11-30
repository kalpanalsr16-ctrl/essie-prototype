import { useState } from 'react';
import type { ChartPayload } from '../../engine';

interface BarProps {
  labels: string[];
  values: (number | null)[];
  overlay?: (number | null)[] | null;
  overlayLabel?: string;
  refLine?: number | null;
  refLabel?: string;
  band?: [number, number] | null;
  bandLabel?: string;
  unit: string;
  baseline?: number;
  format?: (v: number) => string;
}

/** Small SVG bar chart. Display only. */
export function BarChart({ labels, values, overlay, overlayLabel, refLine, refLabel, band, bandLabel, unit, baseline = 0, format }: BarProps) {
  const [tip, setTip] = useState<number | null>(null);
  const W = 320, H = 130, pad = 18;
  const all = [...values, ...(overlay ?? []), refLine ?? null, band?.[1] ?? null].filter((v): v is number => v !== null);
  const max = Math.max(1, ...all) * 1.1;
  const n = Math.max(1, labels.length);
  const bw = (W - pad) / n;
  const y = (v: number) => H - pad - ((Math.max(v, baseline) - baseline) / (max - baseline)) * (H - pad * 2);
  const fmt = format ?? ((v: number) => `${Math.round(v).toLocaleString('en-US')}${unit ? ' ' + unit : ''}`);
  if (!labels.length) return <p className="muted small">No synced data yet.</p>;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {band && <rect x={pad} y={y(band[1])} width={W - pad} height={Math.max(1, y(band[0]) - y(band[1]))} className="band" />}
        {values.map((v, i) => v !== null && (
          <rect key={i} x={pad + i * bw + 1} y={y(v)} width={Math.max(1, bw - 2)} height={H - pad - y(v)}
            className={`bar ${tip === i ? 'hot' : ''}`} onClick={() => setTip(tip === i ? null : i)} />
        ))}
        {overlay && <polyline className="overlay" fill="none"
          points={overlay.map((v, i) => (v === null ? '' : `${pad + i * bw + bw / 2},${y(v)}`)).filter(Boolean).join(' ')} />}
        {refLine != null && <line className="ref" x1={pad} x2={W} y1={y(refLine)} y2={y(refLine)} />}
        {labels.map((l, i) => (n <= 18 || i % 2 === 0) && (
          <text key={i} x={pad + i * bw + bw / 2} y={H - 4} className="axis" textAnchor="middle">{l}</text>
        ))}
      </svg>
      <div className="legend small">
        {tip !== null && values[tip] !== null && <span className="tip">{labels[tip]}: {fmt(values[tip]!)}</span>}
        {overlay && <span><i className="key overlay-key" /> {overlayLabel}</span>}
        {refLine != null && <span><i className="key ref-key" /> {refLabel}: {fmt(refLine)}</span>}
        {band && <span><i className="key band-key" /> {bandLabel}: {Math.round(band[0])} to {Math.round(band[1])}</span>}
      </div>
    </div>
  );
}

const SYMPTOMS = ['tremor', 'slowness', 'dyskinesia'] as const;
type View = (typeof SYMPTOMS)[number] | 'all';

/** Rule I-07: hourly bars per symptom, a metric dropdown, tap a bar for the exact number, one instruction line. */
export function MotorChart({ chart }: { chart: ChartPayload }) {
  const [view, setView] = useState<View>('tremor');
  const [tip, setTip] = useState<{ s: string; h: number } | null>(null);
  const hours = Array.from({ length: 15 }, (_, i) => i + 7);
  const shown = view === 'all' ? SYMPTOMS : [view];
  const W = 320, H = 130, pad = 18, max = 4;
  const bw = (W - pad) / hours.length;
  const sub = bw / shown.length;
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  return (
    <div className="chart motor-chart">
      <select value={view} onChange={(e) => { setView(e.target.value as View); setTip(null); }}>
        <option value="tremor">Tremor</option>
        <option value="slowness">Slowness</option>
        <option value="dyskinesia">Dyskinesia</option>
        <option value="all">All</option>
      </select>
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {[0, 1, 2, 3, 4].map((g) => <line key={g} className="grid" x1={pad} x2={W} y1={y(g)} y2={y(g)} />)}
        {[0, 2, 4].map((g) => <text key={g} className="axis" x={2} y={y(g) + 3}>{g}</text>)}
        {hours.map((h, i) => shown.map((s, j) => {
          const v = chart.series[s][h];
          return v === null ? null : (
            <rect key={`${s}${h}`} x={pad + i * bw + j * sub + 1} y={y(v)} width={Math.max(1, sub - 2)} height={H - pad - y(v)}
              className={`bar m-${s} ${tip?.s === s && tip.h === h ? 'hot' : ''}`} onClick={() => setTip({ s, h })} />
          );
        }))}
        {hours.map((h, i) => i % 2 === 0 && <text key={h} className="axis" x={pad + i * bw + bw / 2} y={H - 4} textAnchor="middle">{h}</text>)}
      </svg>
      <div className="legend small">
        {tip && <span className="tip">{tip.s} {String(tip.h).padStart(2, '0')}:00: {chart.series[tip.s as 'tremor'][tip.h]}</span>}
      </div>
      <p className="caption">{chart.caption}</p>
    </div>
  );
}
