// anomaly.js — Rolling-statistics anomaly detection for agent transactions.
// In production this would be an LSTM + Isolation Forest ensemble.
// In this prototype we approximate with a sliding-window z-score over four dimensions:
//   (amount, hour-of-day, counterparty-novelty, type-novelty)
// If the combined anomaly score exceeds threshold for N consecutive transactions,
// the agent is flagged (medium severity) or revoked (high severity).

const WINDOW = 60;
const FLAG_THRESHOLD = 2.2;
const REVOKE_THRESHOLD = 3.3;
const CONSECUTIVE_FLAGS_TO_REVOKE = 4;

function mean(xs) {
  if (!xs.length) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function stddev(xs, mu) {
  if (xs.length < 2) return 1;
  const v = xs.reduce((a, b) => a + (b - mu) ** 2, 0) / (xs.length - 1);
  return Math.max(0.01, Math.sqrt(v));
}

export function initAnomalyState() {
  return {
    amounts: [],
    hours: [],
    typeCounts: {},
    counterpartyCounts: {},
    totalSeen: 0,
    consecutiveFlags: 0
  };
}

// Returns { z, flags: { amount, hour, type, counterparty }, severity }
export function evaluate(state, tx) {
  const flags = {};
  let z = 0;

  if (state.amounts.length >= 8) {
    const mu = mean(state.amounts);
    const sd = stddev(state.amounts, mu);
    const amtZ = Math.abs((tx.amount - mu) / sd);
    flags.amount = amtZ;
    z = Math.max(z, amtZ);
  }

  if (state.hours.length >= 8) {
    const mu = mean(state.hours);
    const sd = stddev(state.hours, mu);
    const hourZ = Math.abs((tx.hour - mu) / sd);
    flags.hour = hourZ;
    z = Math.max(z, hourZ * 0.8);
  }

  const typeN = state.typeCounts[tx.type] || 0;
  if (state.totalSeen >= 20 && typeN === 0) {
    flags.type = 4.0;
    z = Math.max(z, 4.0);
  } else if (state.totalSeen >= 20) {
    const freq = typeN / state.totalSeen;
    if (freq < 0.05) { flags.type = 2.5; z = Math.max(z, 2.5); }
  }

  const cpN = state.counterpartyCounts[tx.counterparty] || 0;
  if (state.totalSeen >= 20 && cpN === 0) {
    flags.counterparty = 3.5;
    z = Math.max(z, 3.5);
  }

  const severity =
    z >= REVOKE_THRESHOLD ? 'high' :
    z >= FLAG_THRESHOLD ? 'medium' :
    'normal';

  return { z, flags, severity };
}

export function ingest(state, tx) {
  state.amounts.push(tx.amount);
  state.hours.push(tx.hour);
  state.typeCounts[tx.type] = (state.typeCounts[tx.type] || 0) + 1;
  state.counterpartyCounts[tx.counterparty] = (state.counterpartyCounts[tx.counterparty] || 0) + 1;
  state.totalSeen += 1;

  if (state.amounts.length > WINDOW) state.amounts.shift();
  if (state.hours.length > WINDOW) state.hours.shift();
}

export function trackFlag(state, severity) {
  if (severity === 'normal') {
    state.consecutiveFlags = Math.max(0, state.consecutiveFlags - 1);
  } else {
    state.consecutiveFlags += 1;
  }
  return state.consecutiveFlags >= CONSECUTIVE_FLAGS_TO_REVOKE;
}

export { WINDOW as ANOMALY_WINDOW, FLAG_THRESHOLD, REVOKE_THRESHOLD, CONSECUTIVE_FLAGS_TO_REVOKE };
