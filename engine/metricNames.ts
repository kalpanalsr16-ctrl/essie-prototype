// Metric names from docs/05-insight-rules.md. Motor-score metrics are listed separately:
// they may feed demo-track rules and charts only.

export const MOTOR_METRICS = new Set([
  'slowness_high_before_dose_days_ratio',
  'flagged_dose_time',
  'flagged_days',
  'window_days',
]);

export function isMotorMetric(name: string): boolean {
  return MOTOR_METRICS.has(name) || /tremor|slowness|dyskinesia|motor_score/i.test(name);
}

export const KNOWN_METRICS = new Set([
  // clock
  'hour_of_day', 'weekday', 'days_since_signup', 'hours_since_signup',
  // device
  'ring_paired', 'hours_since_last_sync', 'battery_pct', 'first_sync_done',
  // sleep
  'sleep_data_last_night', 'sleep_min_last_night', 'baseline_sleep_min_median', 'avg_sleep_min_7d',
  // steps
  'steps_so_far_today', 'baseline_steps_by_now_median',
  // vitals
  'resting_hr_today', 'baseline_resting_hr_p10', 'baseline_resting_hr_p90',
  // meditation
  'meditation_sessions_total', 'meditation_completed_minutes_ago', 'meditation_min_7d',
  'last_meditation.minutes', 'last_meditation.type', 'last_meditation.stress_before', 'last_meditation.stress_after',
  // user input
  'dose_due_now', 'dose_due_time', 'dose_marked_taken', 'medication_count', 'medication_declined',
  'activity_ended_minutes_ago', 'last_activity.kind', 'last_activity.minutes', 'walk_count_7d',
  // setup
  'vitals_page_opened', 'motion_scoring_matched',
  // policy
  'policy.wording.baseline_term',
  // demo only (motor)
  ...MOTOR_METRICS,
]);
