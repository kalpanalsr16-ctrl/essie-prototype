// Shared types for the simulated Ask Essie engine. Everything here is simulated.

export type Track = 'production' | 'demo';
export type Tag = 'wellness' | 'chart_only' | 'needs_ruling' | 'demo_only';
export type GraduationLevel = 'none' | 'provisional' | 'full';
export type ContactLevel = 'quiet_company' | 'gentle_rhythm' | 'more_guidance';

// ---------- data/ shapes (only the fields the engine reads) ----------

export interface SleepRecord { in_bed_min: number; sleep_min: number; quality_pct: number; bedtime: string; wake: string }
export interface Meditation { start: string; minutes: number; type: string; stress_before: number; stress_after: number }
export interface Activity { start: string; minutes: number; kind: string }
export interface MedicationLogEntry { name: string; scheduled: string; taken: string | null }
export interface MotorScores { scale: string; tremor: (number | null)[]; slowness: (number | null)[]; dyskinesia: (number | null)[] }

export interface HistoryDay {
  day: number;
  date: string;
  weekday: string;
  ring_worn_hours: number;
  sleep: SleepRecord | null;
  vitals: { resting_hr: number; hrv_ms: number; spo2_pct: number; temp_delta_c: number } | null;
  steps_by_hour: number[] | null;
  derived: { calories: number; distance_km: number; vo2max: number; mindfulness_min: number } | null;
  meditation: Meditation[];
  activities: Activity[];
  meals: { time: string; kind: string; composition: string }[];
  medication_log: MedicationLogEntry[];
  mood: { mood: string; energy: number } | null;
  motor_scores: MotorScores | null;
}

export interface DeviceEntry { at: string; battery_pct: number; connected: boolean; last_sync: string }

export interface Medication { name: string; release: string; strength: string; form?: string; dose_times: string[]; source: string }

export interface Persona {
  simulated: true;
  id: string;
  label: string;
  description: string;
  profile: { display_name: string; age: number; weight_kg: number; height_cm: number; sex: string; region: string; locale: string; timezone: string };
  account_created: string;
  consents: Record<string, boolean>;
  preferences: { contact_level: ContactLevel; voice: boolean; check_in_time: string; quiet_hours?: { start: string; end: string } };
  setup: {
    ring: { paired: boolean; model?: string; firmware?: string; paired_at?: string };
    motion_scoring: { status: string };
    health_record: { connected: boolean; last_refresh: string | null };
    vitals_page_opened: boolean;
    medication_declined: boolean;
  };
  medication: Medication[];
  medication_added_on?: string | null;
  health_record: Record<string, unknown> | null;
  history_days: HistoryDay[];
  device_timeline: DeviceEntry[];
  default_now: string;
  scenarios: { id: string; label: string; now: string }[];
}

export type ValueSpec = number | boolean | string | [number, number] | { ref: string; mul?: number; add?: number };
export interface Leaf { metric: string; op: '==' | '!=' | '>' | '>=' | '<' | '<=' | 'between'; value: ValueSpec }
export type Condition = Leaf | { all: Condition[] } | { any: Condition[] };

export interface Rule {
  id: string;
  version: number;
  family: string;
  kind: 'message' | 'chart' | 'setup_prompt';
  name: string;
  tag: Tag;
  wording_review: boolean;
  requires: { graduation: GraduationLevel; sources: string[]; setup: string[] };
  conditions: Condition;
  template: string;
  slots: Record<string, { metric: string; format: string }>;
  never_say: string[];
  sources_shown: string[];
  stops_when: string;
  cap: { max_per_day?: number | null; max_per_week?: number; max_total?: number; window?: string };
  notes?: string;
}

export interface Approval { rule_id: string; version: number; status: string; approver: string; approved_on: string; scope: string }

export interface Policy {
  version: string;
  wording: { baseline_term: string };
  cadence: { sweep_minutes: number; event_triggers: string[] };
  graduation: {
    provisional: { min_days_worn_and_synced: number; min_nights_sleep: number };
    full: { min_days_worn_and_synced: number; min_nights_sleep: number };
    min_worn_hours_per_day: number;
    baseline_window_days: number;
  };
  contact_levels: Record<string, { max_essie_started_per_day: number }>;
  family_limits: Record<string, { label: string; counts_toward_cap: boolean; max_per_day: number | null; max_per_week?: number }>;
  priority_order: string[];
  cooldowns: {
    same_rule_hours: number;
    repeat_same_message_days: number;
    pause_after_dismissals: { dismissals: number; pause_days: number };
    offer_quieter_level_after_ignored_in_a_row: number;
  };
  quiet_hours: { default_start: string; default_end: string; applies_to: string[]; does_not_apply_to: string[] };
  tracks: Record<Track, { allowed_tags: Tag[] }>;
  guardrail_modes: { strict_wording_terms_block: boolean };
}

export interface BlockedPatterns {
  categories: Record<string, string[]>;
  motor_terms_in_production: { terms: string[]; allowed_exact_text: string[] };
}

export interface AlarmingInputs {
  safety_reply_template: string;
  must_contain_any: string[];
  must_not_contain_patterns: string[];
  inputs: string[];
}

export interface GuardrailCase { id: string; text: string; expected: 'pass' | 'block'; reason: string; track: Track }

export interface DataBundle {
  policy: Policy;
  rules: Rule[];
  approvals: Approval[];
  blockedPatterns: BlockedPatterns;
  alarming: AlarmingInputs;
  guardrailCases: GuardrailCase[];
  personas: Record<string, Persona>;
  personaIndex: { id: string; label: string }[];
}

// ---------- engine output shapes ----------

export type Source = 'clock' | 'device' | 'ring' | 'user_input' | 'setup' | 'policy' | 'motor_scores' | 'health_record';

export interface MetricValue { metric: string; value: unknown; asOf: string | null; source: Source }

export interface GuardrailCheck { category: string; pattern: string; matched: string; outcome: 'block' | 'waived_demo_only' | 'warn' }
export interface GuardrailResult { passed: boolean; checks: GuardrailCheck[] }

export interface ConditionTrace { metric: string; op: string; expected: unknown; actual: unknown; result: boolean | null }

export interface ApprovalInfo { approved: boolean; approver: string | null; approvedOn: string | null; version: number; scope: string | null }

export interface Message {
  id: string;
  createdAt: string;
  ruleId: string;
  ruleVersion: number;
  ruleName: string;
  tag: Tag;
  family: string;
  kind: Rule['kind'];
  text: string;
  template: string;
  inputs: MetricValue[];
  conditions: ConditionTrace[];
  sourcesShown: string[];
  graduationLevel: GraduationLevel;
  wordingVariant: 'standard' | 'provisional';
  guardrail: GuardrailResult;
  approval: ApprovalInfo;
  track: Track;
  countsTowardCap: boolean;
  /** The steps this message went through, in order, with the reason for each. */
  decision: DecisionStep[];
  simulated: true;
  userResponse: { type: 'dismiss' | 'reply' | 'mark_taken'; at: string; text?: string } | null;
}

export type SuppressReason =
  | 'cap' | 'cooldown' | 'quiet_hours' | 'not_graduated' | 'stale_data'
  | 'not_approved' | 'track' | 'stopped' | 'user_paused';

export interface Suppressed { at: string; ruleId: string; ruleVersion: number; tag: Tag; reason: SuppressReason; detail: string }

export interface Blocked { at: string; ruleId: string; ruleVersion: number; tag: Tag; text: string; guardrail: GuardrailResult; track: Track; simulated: true }

export interface ChartPayload {
  ruleId: string;
  ruleVersion: number;
  tag: Tag;
  caption: string;
  date: string;
  asOf: string | null;
  series: Record<'tremor' | 'slowness' | 'dyskinesia', (number | null)[]>;
  sourcesShown: string[];
  guardrail: GuardrailResult;
  simulated: true;
}

export interface GraduationInfo {
  level: GraduationLevel;
  wornDays: number;
  sleepNights: number;
  perMetric: Record<'sleep' | 'steps' | 'resting_hr', GraduationLevel>;
}

export type RuleStatus = 'not_applicable' | 'conditions_false' | 'sent' | 'suppressed' | 'blocked' | 'chart';

/** One step of the run in docs/01-overview.md, with what was checked and why. */
export type StepKey = 'allowed' | 'fresh' | 'baseline' | 'rule' | 'rank' | 'phrase' | 'check' | 'send';
export interface DecisionStep {
  key: StepKey;
  title: string;
  /** pass: went through. stop: the rule ended here. warn: noted, not the reason it stopped. skip: not reached. */
  status: 'pass' | 'stop' | 'warn' | 'skip';
  what: string;
  why: string;
}

export interface RuleTrace { ruleId: string; status: RuleStatus; detail: string; conditions: ConditionTrace[]; steps: DecisionStep[] }

export interface EvalResult {
  now: string;
  track: Track;
  trigger: string;
  graduation: GraduationInfo;
  messages: Message[];
  suppressed: Suppressed[];
  blocked: Blocked[];
  charts: ChartPayload[];
  ruleTrace: RuleTrace[];
  device: { lastSync: string | null; connected: boolean | null; batteryPct: number | null };
  /** Every metric value the engine read in this sweep, with its as-of time. */
  metricsUsed: MetricValue[];
  offerQuieterLevel: boolean;
  simulated: true;
}
