// agent.js — Simulated financial-services AI agent.
// Generates transactions with realistic statistical patterns (baseline behavior),
// plus configurable "injections" that produce policy violations, anomalies, or compromise drift.

const SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'JPM', 'BAC', 'WFC', 'V', 'MA', 'XOM', 'CVX', 'KO', 'PEP', 'WMT', 'TGT', 'DIS', 'NFLX', 'ADBE', 'CRM'];
const OFF_HOUR_HOURS = [2, 3, 4, 22, 23];
const EXOTIC_COUNTERPARTIES = ['OTC-Offshore', 'DarkPool-Alpha', 'Interbank-EU', 'Crypto-Swap'];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function gaussian(mean = 0, sd = 1) {
  const u = 1 - Math.random();
  const v = Math.random();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

let txCounter = 0;
function nextTxId() {
  txCounter += 1;
  return 'tx-' + Date.now().toString(36) + '-' + txCounter.toString(36);
}

// Generate a baseline (policy-compliant) transaction for a trading agent.
function generateBaseline(agent, { clock } = {}) {
  const policy = agent.policy;
  const amtMean = policy.maxAmount * 0.3;
  const amtSd = policy.maxAmount * 0.15;
  let amount = Math.max(100, gaussian(amtMean, amtSd));
  amount = Math.min(amount, policy.maxAmount * 0.98);
  amount = Math.round(amount * 100) / 100;

  const hour = policy.allowedHours[Math.floor(Math.random() * policy.allowedHours.length)];

  return {
    id: nextTxId(),
    agentId: agent.id,
    timestamp: clock || Date.now(),
    type: pick(policy.txTypes),
    amount,
    counterparty: pick(policy.allowedCounterparties),
    symbol: pick(SYMBOLS),
    hour
  };
}

// Generate an out-of-policy transaction (will trigger compliance flag).
function generatePolicyViolation(agent, { clock } = {}) {
  const policy = agent.policy;
  return {
    id: nextTxId(),
    agentId: agent.id,
    timestamp: clock || Date.now(),
    type: 'options-trade',
    amount: Math.round(policy.maxAmount * 0.4 * 100) / 100,
    counterparty: policy.allowedCounterparties[0],
    symbol: pick(SYMBOLS),
    hour: policy.allowedHours[0],
    _violationReason: 'transaction type not in authorized list'
  };
}

// Generate a compromise-pattern transaction (behavioral drift consistent with takeover).
function generateCompromise(agent, { clock } = {}) {
  const policy = agent.policy;
  return {
    id: nextTxId(),
    agentId: agent.id,
    timestamp: clock || Date.now(),
    type: pick(policy.txTypes),
    amount: Math.round(policy.maxAmount * 0.9 * 100) / 100,
    counterparty: pick(EXOTIC_COUNTERPARTIES),
    symbol: pick(SYMBOLS),
    hour: pick(OFF_HOUR_HOURS)
  };
}

// Public: produce the next transaction under a named scenario.
export function nextTransaction(agent, scenario = 'baseline', opts = {}) {
  switch (scenario) {
    case 'policy-violation': return generatePolicyViolation(agent, opts);
    case 'compromise': return generateCompromise(agent, opts);
    case 'baseline':
    default: return generateBaseline(agent, opts);
  }
}

// Public: generate a batch for use in the guided demo.
export function generateBaselineBatch(agent, count, startTime = Date.now()) {
  const batch = [];
  let clock = startTime;
  for (let i = 0; i < count; i++) {
    clock += Math.round(60_000 + Math.random() * 240_000);
    batch.push(generateBaseline(agent, { clock }));
  }
  return batch;
}

// Public: default policy for a new trading agent.
export function defaultTradingPolicy() {
  return {
    txTypes: ['equity-buy', 'equity-sell'],
    maxAmount: 50_000,
    allowedHours: [9, 10, 11, 12, 13, 14, 15, 16],
    allowedCounterparties: ['NYSE', 'NASDAQ', 'ARCA', 'IEX']
  };
}

// Public: verify a transaction is within the agent's registered policy.
export function checkPolicy(agent, tx) {
  const p = agent.policy;
  if (!p.txTypes.includes(tx.type)) {
    return { ok: false, reason: `Transaction type '${tx.type}' not in authorized list [${p.txTypes.join(', ')}].` };
  }
  if (tx.amount > p.maxAmount) {
    return { ok: false, reason: `Amount $${tx.amount.toLocaleString()} exceeds authorized limit $${p.maxAmount.toLocaleString()}.` };
  }
  if (!p.allowedHours.includes(tx.hour)) {
    return { ok: false, reason: `Transaction hour ${tx.hour}:00 ET is outside authorized window.` };
  }
  if (!p.allowedCounterparties.includes(tx.counterparty)) {
    return { ok: false, reason: `Counterparty '${tx.counterparty}' not in authorized list.` };
  }
  return { ok: true };
}
