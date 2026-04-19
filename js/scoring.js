// scoring.js — Agent Trust Score ("Agent FICO") engine.
// Composite score 300-900, built from 4 sub-scores (reliability, accuracy, compliance, security).
// Each sub-score updates via exponentially-weighted moving average on per-transaction evidence.

const WEIGHTS = { reliability: 0.25, accuracy: 0.30, compliance: 0.30, security: 0.15 };
const MIN = 300;
const MAX = 900;
const DEFAULT_INITIAL = 600;

export function initialSubScores() {
  return { reliability: DEFAULT_INITIAL, accuracy: DEFAULT_INITIAL, compliance: DEFAULT_INITIAL, security: DEFAULT_INITIAL };
}

export function composite(subScores) {
  const raw =
    subScores.reliability * WEIGHTS.reliability +
    subScores.accuracy * WEIGHTS.accuracy +
    subScores.compliance * WEIGHTS.compliance +
    subScores.security * WEIGHTS.security;
  return Math.max(MIN, Math.min(MAX, Math.round(raw)));
}

export function bandFor(score) {
  if (score >= 780) return { label: 'Exceptional', band: 'good' };
  if (score >= 700) return { label: 'Strong', band: 'good' };
  if (score >= 620) return { label: 'Fair', band: 'fair' };
  if (score >= 560) return { label: 'Neutral', band: 'fair' };
  if (score >= 480) return { label: 'Marginal', band: 'fair' };
  return { label: 'Distressed', band: 'poor' };
}

// Evidence is the per-transaction signal produced by the attestation layer.
// Each sub-score is nudged up on positive outcomes and down on negative outcomes.
// Alpha controls recency weight; lower = slower change (more history).
export function applyEvidence(subScores, evidence, alpha = 0.05) {
  const target = (key) => {
    switch (key) {
      case 'reliability':
        return evidence.executed ? (evidence.latencyMs < 120 ? 880 : 780) : 480;
      case 'accuracy':
        if (evidence.disputed) return 360;
        if (evidence.executed && !evidence.riskFlags.length) return 860;
        return 640;
      case 'compliance':
        if (evidence.policyViolation) return 300;
        if (evidence.executed && evidence.withinPolicy) return 880;
        return 640;
      case 'security':
        if (evidence.compromiseSignal) return 320;
        if (evidence.anomalyZ > 3) return 520;
        if (evidence.anomalyZ > 2) return 640;
        return 850;
      default: return 600;
    }
  };

  const next = {};
  for (const k of Object.keys(subScores)) {
    const blended = subScores[k] * (1 - alpha) + target(k) * alpha;
    next[k] = Math.max(MIN, Math.min(MAX, Math.round(blended)));
  }
  return next;
}

// Severe penalty — applied instantly when a hard violation or compromise is detected.
export function applyPenalty(subScores, kind) {
  const next = { ...subScores };
  switch (kind) {
    case 'policy-violation':
      next.compliance = Math.max(MIN, next.compliance - 90);
      next.accuracy = Math.max(MIN, next.accuracy - 20);
      break;
    case 'anomaly':
      next.security = Math.max(MIN, next.security - 60);
      break;
    case 'compromise':
      next.security = Math.max(MIN, next.security - 200);
      next.compliance = Math.max(MIN, next.compliance - 80);
      next.accuracy = Math.max(MIN, next.accuracy - 40);
      break;
    case 'dispute':
      next.accuracy = Math.max(MIN, next.accuracy - 55);
      break;
  }
  return next;
}

export { MIN as SCORE_MIN, MAX as SCORE_MAX, DEFAULT_INITIAL as SCORE_INITIAL, WEIGHTS };
