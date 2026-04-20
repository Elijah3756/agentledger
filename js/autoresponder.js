// autoresponder.js — The Auto-Response Agent.
// A genuine agentic loop: given a flagged agent, Claude investigates by calling tools,
// reasons about the evidence, and takes authoritative action on the AgentLedger registry
// (monitor / quarantine / revoke / reinstate) — then produces a compliance report.
//
// This is the agentic aspect of the project: multi-step tool use by an LLM with real
// state changes at the end of the loop. Requires an Anthropic API key (BYOK in
// sessionStorage via incident.js helpers).

import { getApiKey } from './incident.js';
import {
  getAgent, getAgents, setStatus, addIncident, appendAudit
} from './registry.js';

const MODEL = 'claude-sonnet-4-5';
const MAX_TURNS = 8;
const MAX_TOKENS = 2500;

const SYSTEM_PROMPT = `You are a senior compliance investigator at AgentLedger, the trust-scoring bureau for autonomous AI agents in financial services. You have been assigned to investigate a flagged agent and determine the appropriate response.

Your process:
1. Call get_agent to understand the agent's profile, policy, and current status.
2. Call list_recent_transactions to inspect what it has been doing.
3. Call list_flags to see what has been recorded against it.
4. Call get_baseline_stats if you need to compare current behavior against the agent's historical baseline.
5. Call list_peer_agents only if you suspect a deployer-wide issue.
6. Reason explicitly and concisely about what the evidence suggests.
7. Call execute_action exactly once with your decision and a 1-2 sentence evidence-cited reason.
8. After execute_action, write a 4-6 sentence closing report in the clipped register of a federal regulator — no hedging, no apologies.

Decision guide:
- monitor: evidence is thin or behavior is within tolerance; log the review, no status change.
- quarantine: behavior is concerning but not dispositive; set status to 'flagged' (transactions continue to authorize but are tagged for human review).
- revoke: clear evidence of compromise, sustained policy violation, or irrecoverable trust loss; set status to 'revoked' (all future attestations return authorized=false). Reserve for strong evidence.
- reinstate: only for a previously-revoked agent that has been cleared. Requires specific evidence that the prior concern is resolved.

Rules:
- Be decisive. Do not loop. Commit to a decision within 3-5 tool calls.
- Be proportional. Revocation is a serious action.
- Cite specific evidence in execute_action.reason.
- Do not produce emoji or flowery prose.`;

// -------- Tool definitions (Anthropic Messages API format) --------
const TOOLS = [
  {
    name: 'get_agent',
    description: 'Retrieve the full profile for a registered AI agent, including name, deployer, model/version, declared policy, current trust score and sub-scores, status, and counts of transactions and flags.',
    input_schema: {
      type: 'object',
      properties: { agent_id: { type: 'string', description: 'The agent identifier (e.g. agent-abc123).' } },
      required: ['agent_id']
    }
  },
  {
    name: 'list_recent_transactions',
    description: 'List the N most recent transactions for an agent with their attestation responses (authorized/blocked, risk flags, trust score at time of call).',
    input_schema: {
      type: 'object',
      properties: {
        agent_id: { type: 'string' },
        n: { type: 'integer', description: 'How many recent transactions to return. Max 50.', default: 15 }
      },
      required: ['agent_id']
    }
  },
  {
    name: 'list_flags',
    description: 'List all recorded risk flags for an agent (policy violations, behavioral anomalies, severe anomalies) with timestamps and reasons.',
    input_schema: {
      type: 'object',
      properties: { agent_id: { type: 'string' } },
      required: ['agent_id']
    }
  },
  {
    name: 'get_baseline_stats',
    description: 'Compute summary statistics (mean, standard deviation, novelty indicators) over the agent\'s transaction history for amount, hour-of-day, counterparty mix, and transaction type mix. Use this to judge whether recent behavior is a deviation.',
    input_schema: {
      type: 'object',
      properties: { agent_id: { type: 'string' } },
      required: ['agent_id']
    }
  },
  {
    name: 'list_peer_agents',
    description: 'List other agents registered under the same deployer. Use this to determine whether an issue is agent-specific or deployer-wide.',
    input_schema: {
      type: 'object',
      properties: { deployer: { type: 'string' } },
      required: ['deployer']
    }
  },
  {
    name: 'execute_action',
    description: 'Authoritative: take action on the agent\'s status in the registry. This changes real state (all future attestations reflect the new status). Call exactly once when investigation is complete.',
    input_schema: {
      type: 'object',
      properties: {
        agent_id: { type: 'string' },
        action: { type: 'string', enum: ['monitor', 'quarantine', 'revoke', 'reinstate'] },
        reason: { type: 'string', description: 'One to two sentences citing specific evidence. Appears in the bureau audit log.' }
      },
      required: ['agent_id', 'action', 'reason']
    }
  }
];

// -------- Tool dispatchers (read from / write to the registry) --------
function dispatchTool(name, input) {
  switch (name) {
    case 'get_agent': return toolGetAgent(input);
    case 'list_recent_transactions': return toolListRecentTransactions(input);
    case 'list_flags': return toolListFlags(input);
    case 'get_baseline_stats': return toolGetBaselineStats(input);
    case 'list_peer_agents': return toolListPeerAgents(input);
    case 'execute_action': return toolExecuteAction(input);
    default: return { error: `Unknown tool: ${name}` };
  }
}

function toolGetAgent({ agent_id }) {
  const a = getAgent(agent_id);
  if (!a) return { error: 'agent_not_found', agent_id };
  return {
    agent_id: a.id,
    name: a.name,
    deployer: a.deployer,
    model: a.model,
    version: a.version,
    did: a.did,
    status: a.status,
    trust_score: a.score,
    sub_scores: a.subScores,
    authorized_policy: a.policy,
    registered_at: new Date(a.registeredAt).toISOString(),
    transactions_count: a.transactions.length,
    flags_count: a.flags.length,
    incidents_count: a.incidents?.length || 0
  };
}

function toolListRecentTransactions({ agent_id, n = 15 }) {
  const a = getAgent(agent_id);
  if (!a) return { error: 'agent_not_found' };
  const cap = Math.max(1, Math.min(50, Number(n) || 15));
  const txs = a.transactions.slice(-cap).map(t => ({
    id: t.id,
    at: new Date(t.timestamp).toISOString(),
    type: t.type,
    amount_usd: t.amount,
    counterparty: t.counterparty,
    hour_et: t.hour,
    authorized: !!t.attestation?.authorized,
    risk_flags: t.attestation?.riskFlags || [],
    reason: t.attestation?.reason || null,
    trust_score_at_time: t.attestation?.trustScore ?? null
  }));
  return { count: txs.length, transactions: txs };
}

function toolListFlags({ agent_id }) {
  const a = getAgent(agent_id);
  if (!a) return { error: 'agent_not_found' };
  return {
    count: a.flags.length,
    flags: a.flags.map(f => ({
      kind: f.kind,
      reason: f.reason,
      tx_id: f.txId,
      at: new Date(f.at).toISOString()
    }))
  };
}

function toolGetBaselineStats({ agent_id }) {
  const a = getAgent(agent_id);
  if (!a) return { error: 'agent_not_found' };
  const all = a.transactions;
  if (all.length < 5) return { error: 'insufficient_history', transactions_observed: all.length };

  const early = all.slice(0, Math.max(10, Math.floor(all.length * 0.5)));
  const recent = all.slice(-Math.max(5, Math.floor(all.length * 0.25)));

  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  const std = (xs, mu) => xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / (xs.length - 1)) : 0;

  const amtE = early.map(t => t.amount);
  const amtR = recent.map(t => t.amount);
  const hrE = early.map(t => t.hour);
  const hrR = recent.map(t => t.hour);

  const muE = mean(amtE); const sdE = std(amtE, muE);
  const muR = mean(amtR); const sdR = std(amtR, muR);
  const hrMuE = mean(hrE); const hrMuR = mean(hrR);

  const uniq = (xs, key) => [...new Set(xs.map(key))];
  const typesE = uniq(early, t => t.type);
  const typesR = uniq(recent, t => t.type);
  const cpE = uniq(early, t => t.counterparty);
  const cpR = uniq(recent, t => t.counterparty);

  return {
    history_size: all.length,
    baseline_window_size: early.length,
    recent_window_size: recent.length,
    amount: {
      baseline_mean_usd: Math.round(muE), baseline_stddev: Math.round(sdE),
      recent_mean_usd: Math.round(muR), recent_stddev: Math.round(sdR),
      shift_z_score: sdE > 0 ? Number(((muR - muE) / sdE).toFixed(2)) : null
    },
    hour_of_day: {
      baseline_mean: Number(hrMuE.toFixed(1)),
      recent_mean: Number(hrMuR.toFixed(1)),
      shifted_hours: Math.abs(hrMuR - hrMuE) > 2
    },
    transaction_types: {
      baseline: typesE, recent: typesR,
      novel_recent: typesR.filter(t => !typesE.includes(t))
    },
    counterparties: {
      baseline: cpE, recent: cpR,
      novel_recent: cpR.filter(c => !cpE.includes(c))
    }
  };
}

function toolListPeerAgents({ deployer }) {
  const peers = getAgents().filter(a => a.deployer === deployer);
  return {
    count: peers.length,
    peers: peers.map(a => ({
      agent_id: a.id,
      name: a.name,
      status: a.status,
      trust_score: a.score,
      flags_count: a.flags.length
    }))
  };
}

function toolExecuteAction({ agent_id, action, reason }) {
  const a = getAgent(agent_id);
  if (!a) return { error: 'agent_not_found' };
  const previousStatus = a.status;

  let statusApplied = a.status;
  switch (action) {
    case 'monitor':
      break;
    case 'quarantine':
      if (a.status !== 'revoked') { setStatus(agent_id, 'flagged', 'auto-responder: ' + reason); statusApplied = 'flagged'; }
      break;
    case 'revoke':
      if (a.status !== 'revoked') { setStatus(agent_id, 'revoked', 'auto-responder: ' + reason); statusApplied = 'revoked'; }
      break;
    case 'reinstate':
      setStatus(agent_id, 'active', 'auto-responder: ' + reason);
      statusApplied = 'active';
      break;
    default:
      return { error: 'unknown_action', action };
  }

  addIncident(agent_id, { source: 'auto-responder', action, reason, previousStatus });
  appendAudit({
    kind: 'auto-response',
    agentId: agent_id,
    summary: `Auto-responder: ${action.toUpperCase()} — ${reason}`
  });

  return {
    applied: true,
    agent_id,
    previous_status: previousStatus,
    new_status: statusApplied,
    action_logged_at: new Date().toISOString()
  };
}

// -------- The agent loop --------
// onStep callback receives { kind, ... } events so the UI can render a live trace.
//   kinds: 'start', 'turn', 'text', 'tool_use', 'tool_result', 'end', 'error'
export async function runAutoResponse(agentId, trigger, onStep = () => {}) {
  const key = getApiKey();
  if (!key) {
    onStep({ kind: 'error', message: 'No Anthropic API key configured. Use the "Claude API Key" button to set one.' });
    return { ok: false, reason: 'no-api-key' };
  }

  onStep({ kind: 'start', agentId, trigger, model: MODEL });

  const messages = [{
    role: 'user',
    content: `A trust event has fired on agent ${agentId}.

Trigger: ${trigger}

Investigate using your tools, reason about the evidence, and call execute_action exactly once with your decision. After executing, write a concise closing report.`
  }];

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    onStep({ kind: 'turn', n: turn + 1 });

    let response;
    try {
      response = await callAnthropic(key, messages);
    } catch (err) {
      onStep({ kind: 'error', message: err.message });
      return { ok: false, reason: 'api-error', error: err.message };
    }

    for (const block of response.content || []) {
      if (block.type === 'text' && block.text.trim()) {
        onStep({ kind: 'text', text: block.text });
      } else if (block.type === 'tool_use') {
        onStep({ kind: 'tool_use', name: block.name, input: block.input, id: block.id });
      }
    }

    if (response.stop_reason === 'end_turn') {
      onStep({ kind: 'end', stopReason: 'end_turn' });
      return { ok: true, finalMessage: response };
    }

    if (response.stop_reason === 'tool_use') {
      const toolUseBlocks = (response.content || []).filter(b => b.type === 'tool_use');
      const toolResults = [];
      for (const tu of toolUseBlocks) {
        const result = dispatchTool(tu.name, tu.input || {});
        onStep({ kind: 'tool_result', name: tu.name, id: tu.id, result });
        toolResults.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: JSON.stringify(result)
        });
      }
      messages.push({ role: 'assistant', content: response.content });
      messages.push({ role: 'user', content: toolResults });
      continue;
    }

    onStep({ kind: 'end', stopReason: response.stop_reason || 'unknown' });
    return { ok: true, finalMessage: response };
  }

  onStep({ kind: 'error', message: `Max turns (${MAX_TURNS}) exceeded without end_turn.` });
  return { ok: false, reason: 'max-turns' };
}

async function callAnthropic(key, messages) {
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      tools: TOOLS,
      messages
    })
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`Anthropic API ${resp.status}: ${text.slice(0, 280)}`);
  }
  return resp.json();
}

export { TOOLS as AUTORESPONDER_TOOLS, MODEL as AUTORESPONDER_MODEL };
