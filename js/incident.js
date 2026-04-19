// incident.js — GenAI-powered Incident Report Writer.
// When an agent is flagged or revoked, this module calls Claude to generate a plain-English
// incident report suitable for a compliance officer. Uses the Anthropic Messages API directly
// from the browser with the viewer's own API key (BYOK, stored only in sessionStorage).
//
// If no key is provided, a deterministic template fallback is used so the demo never fails.

const SESSION_KEY = 'agentledger:anthropic-key';
const MODEL = 'claude-haiku-4-5-20251001';
const MAX_TOKENS = 700;

export function getApiKey() {
  return sessionStorage.getItem(SESSION_KEY) || '';
}

export function setApiKey(key) {
  if (key) sessionStorage.setItem(SESSION_KEY, key);
  else sessionStorage.removeItem(SESSION_KEY);
}

// Extract a concise, structured behavior summary from the agent's recent history.
function summarizeAgent(agent) {
  const recent = agent.transactions.slice(-25);
  const authorized = recent.filter(t => t.attestation?.authorized).length;
  const blocked = recent.length - authorized;
  const flagKinds = {};
  for (const f of agent.flags.slice(-15)) flagKinds[f.kind] = (flagKinds[f.kind] || 0) + 1;

  return {
    agent_name: agent.name,
    deployer: agent.deployer,
    did: agent.did,
    status: agent.status,
    trust_score: agent.score,
    sub_scores: agent.subScores,
    authorized_policy: agent.policy,
    recent_activity: {
      total: recent.length,
      authorized,
      blocked,
      flag_counts: flagKinds
    },
    recent_blocked_samples: recent.filter(t => !t.attestation?.authorized).slice(0, 5).map(t => ({
      type: t.type, amount: t.amount, counterparty: t.counterparty, hour: t.hour,
      risk_flags: t.attestation?.riskFlags, reason: t.attestation?.reason
    })),
    most_recent_flags: agent.flags.slice(-5)
  };
}

// Template fallback used when no API key is configured.
export function templateIncident(agent, trigger) {
  const summary = summarizeAgent(agent);
  const lines = [
    `INCIDENT REPORT — ${agent.name} (${agent.did})`,
    `Generated: ${new Date().toISOString()}`,
    `Trigger: ${trigger}`,
    ``,
    `STATUS: ${agent.status.toUpperCase()}  |  TRUST SCORE: ${agent.score}`,
    ``,
    `SUMMARY`,
    `The ${agent.deployer} agent "${agent.name}" has been ${agent.status === 'revoked' ? 'revoked' : 'flagged'} following ${summary.recent_activity.blocked} blocked transaction(s) out of ${summary.recent_activity.total} recent attestations. Sub-score drift: reliability ${summary.sub_scores.reliability}, accuracy ${summary.sub_scores.accuracy}, compliance ${summary.sub_scores.compliance}, security ${summary.sub_scores.security}.`,
    ``,
    `DETECTED ANOMALIES`,
    ...Object.entries(summary.recent_activity.flag_counts).map(([k, v]) => `  • ${k}: ${v} occurrence(s)`),
    ``,
    `RECOMMENDED ACTION`,
    agent.status === 'revoked'
      ? `Credential has been auto-revoked network-wide. Notify ${agent.deployer} compliance contact. Begin incident root-cause analysis. Do not reinstate before forensic review.`
      : `Quarantine the agent. Review the flagged transactions with ${agent.deployer}. Confirm whether the behavior reflects an authorized policy change or a compromise.`,
    ``,
    `— AgentLedger Trust Bureau (automated template, no LLM key configured)`
  ];
  return lines.join('\n');
}

// Call Claude. Requires a user-supplied API key. Returns the plain-text incident report.
export async function generateIncidentReport(agent, trigger) {
  const key = getApiKey();
  if (!key) return { text: templateIncident(agent, trigger), source: 'template' };

  const summary = summarizeAgent(agent);
  const system = `You are a senior compliance analyst at AgentLedger, the trust-scoring bureau for autonomous AI agents in financial services.
Your job is to produce a concise incident report that a bank or brokerage's compliance team can read in under two minutes.
Write in the clipped, factual register of a federal regulator. Use short paragraphs and numbered findings.
Do not speculate beyond the provided evidence. Do not apologize or hedge. Do not use emojis.`;

  const userContent = `Generate an incident report for the following flagged AI agent.

TRIGGER: ${trigger}

AGENT CONTEXT (JSON):
${JSON.stringify(summary, null, 2)}

Produce the report in these sections:
1. HEADER (agent name, DID, timestamp, severity)
2. SUMMARY (2–3 sentences)
3. FINDINGS (numbered, evidence-based)
4. RISK ASSESSMENT (one paragraph)
5. RECOMMENDED ACTIONS (bulleted, actionable)
6. ESCALATION (who to notify and why)

Keep the whole report under 350 words.`;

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
      system,
      messages: [{ role: 'user', content: userContent }]
    })
  });

  if (!resp.ok) {
    const errTxt = await resp.text().catch(() => '');
    throw new Error(`Anthropic API ${resp.status}: ${errTxt.slice(0, 200)}`);
  }
  const data = await resp.json();
  const text = (data.content || []).map(b => b.text || '').join('\n').trim();
  return { text: text || templateIncident(agent, trigger), source: 'claude', model: MODEL };
}
