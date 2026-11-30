// Public surface of the simulated Ask Essie engine. Pure TypeScript, no UI imports.
export * from './types';
export { loadData } from './data';
export { validateBundle, validateRules, assertNoMotorInputs, ruleMetrics, DataValidationError } from './validate';
export { isMotorMetric, MOTOR_METRICS, KNOWN_METRICS } from './metricNames';
export { buildContext, deviceAt, emptyOverlay, MotorAccessError } from './metrics';
export { evaluate } from './dsl';
export { TemplatePhraser, formatValue, type Phraser } from './phraser';
export { checkText, safetyReply, classifyStatement, verifySafetyReply } from './guardrails';
export { createSession, Session, type SessionOptions, type UserAction, type ReplyResult } from './session';
export * as time from './time';
