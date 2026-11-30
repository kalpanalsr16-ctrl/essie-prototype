import { createSession, loadData, type DataBundle, type EvalResult, type Session, type Track } from '../engine';

export const EXISTING = ['existing_ring_only', 'existing_ring_motor', 'existing_ring_record', 'existing_all_sources'];
export const ALL_PERSONAS = ['new_user_day0', 'new_user_day3', 'new_user_day14', ...EXISTING];

export function session(personaId: string, track: Track = 'production', now?: string, data?: DataBundle): Session {
  return createSession({ personaId, track, now, data });
}

/** Run 15-minute sweeps from `from` until `to` and return every sweep. */
export function runDay(personaId: string, from: string, to: string, track: Track = 'production', data?: DataBundle) {
  const s = createSession({ personaId, track, now: from, data });
  while (s.now < to) s.advance();
  return s;
}

export const fired = (r: EvalResult, ruleId: string) => r.messages.some((m) => m.ruleId === ruleId);
export const triggered = (r: EvalResult, ruleId: string) =>
  fired(r, ruleId) || r.suppressed.some((x) => x.ruleId === ruleId && ['cap', 'cooldown', 'quiet_hours'].includes(x.reason));

export const freshData = () => loadData();
