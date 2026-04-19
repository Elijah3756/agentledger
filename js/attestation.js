// attestation.js — The "attestation gateway" API.
// In production this would be a sub-100ms gRPC endpoint queried by banks / brokerages
// before they execute an agent-initiated transaction.
// Here it is a JS function that returns the same structured response the real API would.

import { checkPolicy } from './agent.js';
import { evaluate, ingest, trackFlag } from './anomaly.js';
import { applyEvidence, applyPenalty, composite } from './scoring.js';
import {
  getAgent, recordTransaction, recordScoreSnapshot, updateAgent,
  addFlag, setStatus, appendAudit
} from './registry.js';

function attestationId() {
  return 'att-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function simulatedLatency() {
  return Math.round(40 + Math.random() * 55);
}

// Core attestation call. Mimics the contract of a real API:
//   POST /v1/attestations  { agent_did, transaction }
//   → { identity_verified, authorized, trust_score, sub_scores, risk_flags, attestation_id, latency_ms }
export function attest(agentId, tx) {
  const latencyMs = simulatedLatency();
  const agent = getAgent(agentId);
  if (!agent) {
    return {
      identityVerified: false,
      authorized: false,
      trustScore: null,
      subScores: null,
      riskFlags: ['unknown-agent'],
      attestationId: attestationId(),
      latencyMs,
      executed: false
    };
  }

  if (agent.status === 'revoked') {
    return {
      identityVerified: true,
      agentDid: agent.did,
      authorized: false,
      trustScore: agent.score,
      subScores: agent.subScores,
      riskFlags: ['credential-revoked'],
      attestationId: attestationId(),
      latencyMs,
      executed: false
    };
  }

  const policyCheck = checkPolicy(agent, tx);
  const anomalyEval = evaluate(agent._anomalyState, tx);

  const riskFlags = [];
  if (!policyCheck.ok) riskFlags.push('policy-violation');
  if (anomalyEval.severity === 'medium') riskFlags.push('behavioral-anomaly');
  if (anomalyEval.severity === 'high') riskFlags.push('severe-anomaly');

  const authorized = policyCheck.ok && anomalyEval.severity !== 'high' && agent.status !== 'revoked';

  const evidence = {
    executed: authorized,
    latencyMs,
    withinPolicy: policyCheck.ok,
    policyViolation: !policyCheck.ok,
    disputed: false,
    anomalyZ: anomalyEval.z,
    compromiseSignal: anomalyEval.severity === 'high',
    riskFlags
  };

  let nextSub = applyEvidence(agent.subScores, evidence);
  if (!policyCheck.ok) nextSub = applyPenalty(nextSub, 'policy-violation');
  if (anomalyEval.severity === 'medium') nextSub = applyPenalty(nextSub, 'anomaly');
  if (anomalyEval.severity === 'high') nextSub = applyPenalty(nextSub, 'compromise');

  agent.subScores = nextSub;
  agent.score = composite(nextSub);

  if (policyCheck.ok) ingest(agent._anomalyState, tx);

  if (!policyCheck.ok) {
    addFlag(agent.id, { kind: 'policy-violation', reason: policyCheck.reason, txId: tx.id });
  }
  if (anomalyEval.severity === 'medium') {
    addFlag(agent.id, { kind: 'anomaly', reason: `z=${anomalyEval.z.toFixed(2)}`, txId: tx.id });
  }
  if (anomalyEval.severity === 'high') {
    addFlag(agent.id, { kind: 'severe-anomaly', reason: `z=${anomalyEval.z.toFixed(2)}`, txId: tx.id });
  }

  const shouldRevoke = trackFlag(agent._anomalyState, anomalyEval.severity);
  if (shouldRevoke && agent.status !== 'revoked') {
    setStatus(agent.id, 'revoked', 'sustained behavioral anomaly (auto-revoke)');
  }

  if (!policyCheck.ok && agent.status === 'active') {
    setStatus(agent.id, 'flagged', 'policy violation');
  }

  const response = {
    identityVerified: true,
    agentDid: agent.did,
    authorized,
    trustScore: agent.score,
    subScores: { ...agent.subScores },
    riskFlags,
    reason: policyCheck.ok ? null : policyCheck.reason,
    anomalyScore: Number(anomalyEval.z.toFixed(2)),
    attestationId: attestationId(),
    latencyMs,
    executed: authorized
  };

  recordTransaction(agent.id, tx, response);
  recordScoreSnapshot(agent.id);
  updateAgent(agent.id, {
    subScores: agent.subScores,
    score: agent.score,
    _anomalyState: agent._anomalyState
  });

  appendAudit({
    kind: authorized ? 'tx-authorized' : 'tx-blocked',
    agentId: agent.id,
    summary: `${tx.type} $${tx.amount.toLocaleString()} @ ${tx.counterparty} → ${authorized ? 'AUTH' : 'BLOCK'} (score ${agent.score})`,
    attestationId: response.attestationId
  });

  return response;
}

// Public helper for the audit/incident UI.
export function revokeAgent(agentId, reason = 'manual revocation') {
  setStatus(agentId, 'revoked', reason);
}

export function reinstateAgent(agentId) {
  setStatus(agentId, 'active', 'manual reinstatement');
}
