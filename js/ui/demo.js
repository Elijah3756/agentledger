// demo.js — 7-step guided demo that matches Section 4.4 of the AgentLedger final report.
// Each step renders a panel and wires the "Next" button. The full demo state is held
// in a local object (not in the registry) so the demo can be reset without affecting the sandbox.

import { h, clear, scoreCard, vdcCard, jsonPre, banner, txLogRow, statusPill, modal } from './components.js';
import { issueCredential } from '../identity.js';
import { defaultTradingPolicy, nextTransaction, generateBaselineBatch, checkPolicy } from '../agent.js';
import { initialSubScores, composite, applyEvidence, applyPenalty, bandFor } from '../scoring.js';
import { initAnomalyState, evaluate, ingest, trackFlag } from '../anomaly.js';
import { generateIncidentReport, setApiKey, getApiKey, templateIncident } from '../incident.js';
import { registerAgent, getAgent } from '../registry.js';
import { openAutoResponderModal } from './autoresponder-ui.js';

const STEPS = [
  { n: 1, name: 'Mission Briefing' },
  { n: 2, name: 'Register Agent' },
  { n: 3, name: 'Issue Credential' },
  { n: 4, name: 'Stream 1,000 Transactions' },
  { n: 5, name: 'Attestation API' },
  { n: 6, name: 'Policy Violation' },
  { n: 7, name: 'Compromise & Revocation' }
];

let demoState = null;

function resetDemoState() {
  demoState = {
    step: 1,
    agent: null,
    identity: null,
    anomalyState: initAnomalyState(),
    subScores: initialSubScores(),
    score: composite(initialSubScores()),
    scoreHistory: [],
    transactions: [],
    flags: [],
    chart: null,
    incident: null
  };
}

export function render(root) {
  if (!demoState) resetDemoState();
  clear(root);

  const container = h('section', { class: 'container' });
  container.appendChild(h('div', { class: 'row-between' }, [
    h('div', {}, [
      h('h4', {}, 'Guided Demo'),
      h('h1', {}, 'Trust Infrastructure in Action')
    ]),
    h('button', {
      class: 'btn btn-ghost btn-sm',
      type: 'button',
      on: { click: () => { resetDemoState(); render(root); } }
    }, '↺ Restart Demo')
  ]));

  const wrap = h('div', { class: 'demo-wrap' });
  wrap.appendChild(renderStepList());
  const stage = h('div', { class: 'demo-stage' });
  wrap.appendChild(stage);
  container.appendChild(wrap);
  root.appendChild(container);

  renderStep(stage);
}

function renderStepList() {
  const ol = h('ol', { class: 'demo-steps' });
  for (const s of STEPS) {
    const cls = s.n < demoState.step ? 'done' : (s.n === demoState.step ? 'active' : '');
    ol.appendChild(h('li', { class: cls }, [
      h('span', { class: 'num' }, String(s.n).padStart(2, '0')),
      s.name
    ]));
  }
  return ol;
}

function renderStep(stage) {
  clear(stage);
  const fn = [null, step1, step2, step3, step4, step5, step6, step7][demoState.step];
  const panel = h('div', { class: 'panel' });
  fn(panel, stage);
  stage.appendChild(panel);
  stage.appendChild(renderNav(stage));
}

function renderNav(stage) {
  const nav = h('div', { class: 'demo-nav' });
  nav.appendChild(h('button', {
    class: 'btn btn-ghost btn-sm',
    type: 'button',
    disabled: demoState.step === 1,
    on: { click: () => { if (demoState.step > 1) { demoState.step -= 1; render(document.getElementById('app')); } } }
  }, '← Back'));

  const next = h('button', {
    class: 'btn btn-primary btn-sm',
    type: 'button',
    disabled: demoState.step >= STEPS.length,
    on: { click: () => { if (demoState.step < STEPS.length) { demoState.step += 1; render(document.getElementById('app')); } } }
  }, demoState.step >= STEPS.length ? 'Demo Complete' : `Next: ${STEPS[demoState.step].name} →`);

  nav.appendChild(next);
  return nav;
}

/* ==================== STEP 1 ==================== */
function step1(panel) {
  panel.appendChild(h('h2', {}, 'Step 01 · Mission Briefing'));
  panel.appendChild(h('p', {}, 'You are the compliance officer on duty at ACME Brokerage. A fintech called BetaFin Capital has connected a new autonomous AI trading agent to your order-entry API. BetaFin wants the agent to execute equity trades on behalf of its end clients.'));
  panel.appendChild(h('p', {}, 'Current process: your team would spend days integrating BetaFin\'s bespoke credential scheme, manually reviewing their internal controls, and accepting liability with limited real-time visibility. The Consumer Bankers Association has already warned that existing EFTA and TILA frameworks do not cleanly cover agent-initiated transactions.'));
  panel.appendChild(banner('info', 'What AgentLedger replaces',
    ' Bilateral trust negotiation becomes a single API call against a neutral bureau — the same pattern banks already rely on for Visa card authorization or credit-bureau credit pulls.'
  ));
  panel.appendChild(h('h3', { class: 'mt-2' }, 'What you are about to see'));
  const ul = h('ul', { style: 'padding-left: 1.2rem; line-height: 1.7;' });
  ['BetaFin registers the agent and publishes an authorized policy.',
   'The bureau issues a cryptographic credential (verifiable digital credential).',
   '1,000 simulated transactions stream through — the agent builds a track record and its trust score climbs.',
   'A single attestation API call is opened and shown in full detail.',
   'The agent attempts an options trade (outside its authorized policy). Transaction is blocked in real time.',
   'Behavioral drift consistent with a compromised agent triggers automatic credential revocation.'
  ].forEach(t => ul.appendChild(h('li', {}, t)));
  panel.appendChild(ul);
}

/* ==================== STEP 2 ==================== */
function step2(panel) {
  panel.appendChild(h('h2', {}, 'Step 02 · Register Agent'));
  panel.appendChild(h('p', {}, 'BetaFin submits the agent\'s metadata and authorized policy. Policy limits are enforced by AgentLedger on every future transaction — the agent cannot outrun them even if its own code is compromised.'));

  const policy = defaultTradingPolicy();
  const agent = {
    id: 'demo-betafin-001',
    name: 'BetaFin Alpha Trading Agent',
    deployer: 'BetaFin Capital, Inc.',
    model: 'claude-sonnet-4.5',
    version: '1.0.2',
    policy
  };
  demoState.agent = agent;

  const form = h('div', { class: 'form-grid' });
  form.appendChild(h('div', { class: 'form-row' }, [h('label', {}, 'Agent Name'), h('input', { type: 'text', value: agent.name, disabled: true })]));
  form.appendChild(h('div', { class: 'form-row' }, [h('label', {}, 'Deployer (Responsible Entity)'), h('input', { type: 'text', value: agent.deployer, disabled: true })]));
  form.appendChild(h('div', { class: 'form-row' }, [h('label', {}, 'Model'), h('input', { type: 'text', value: agent.model, disabled: true })]));
  form.appendChild(h('div', { class: 'form-row' }, [h('label', {}, 'Version'), h('input', { type: 'text', value: agent.version, disabled: true })]));
  form.appendChild(h('div', { class: 'form-row' }, [h('label', {}, 'Authorized Transaction Types'), h('input', { type: 'text', value: policy.txTypes.join(', '), disabled: true })]));
  form.appendChild(h('div', { class: 'form-row' }, [h('label', {}, 'Max Transaction Amount'), h('input', { type: 'text', value: '$' + policy.maxAmount.toLocaleString(), disabled: true })]));
  form.appendChild(h('div', { class: 'form-row' }, [h('label', {}, 'Authorized Hours (ET)'), h('input', { type: 'text', value: `${policy.allowedHours[0]}:00 – ${policy.allowedHours[policy.allowedHours.length - 1] + 1}:00`, disabled: true })]));
  form.appendChild(h('div', { class: 'form-row' }, [h('label', {}, 'Authorized Counterparties'), h('input', { type: 'text', value: policy.allowedCounterparties.join(', '), disabled: true })]));
  panel.appendChild(form);

  panel.appendChild(banner('info', 'Policy enforcement',
    ' This is the chain of authorization that EFTA and TILA assume exists but do not currently provide for agents. AgentLedger writes it down, signs it, and enforces it.'
  ));
}

/* ==================== STEP 3 ==================== */
function step3(panel) {
  panel.appendChild(h('h2', {}, 'Step 03 · Issue Verifiable Credential'));
  panel.appendChild(h('p', {}, 'AgentLedger generates a fresh ECDSA P-256 keypair for the agent directly in this browser via WebCrypto, anchors a DID, and issues a W3C Verifiable Credential. Any counterparty can now verify the agent\'s identity with no bilateral integration.'));

  const status = h('p', { class: 'muted' }, 'Generating keypair…');
  panel.appendChild(status);

  const vdcSlot = h('div');
  panel.appendChild(vdcSlot);

  issueCredential({
    agentId: demoState.agent.id,
    name: demoState.agent.name,
    deployer: demoState.agent.deployer,
    model: demoState.agent.model,
    version: demoState.agent.version,
    policy: demoState.agent.policy
  }).then((identity) => {
    demoState.identity = identity;
    status.textContent = 'Keypair generated. Credential issued. Agent is now enrolled in the bureau.';
    const card = vdcCard(identity, demoState.agent);
    card.classList.add('stamp-in');
    vdcSlot.appendChild(card);

    const initial = h('div', { class: 'stat-grid mt-2' }, [
      h('div', { class: 'stat' }, [
        h('div', { class: 'label' }, 'Initial Trust Score'),
        h('div', { class: 'value' }, String(demoState.score)),
        h('div', { class: 'sub' }, bandFor(demoState.score).label + ' · no history yet')
      ]),
      h('div', { class: 'stat' }, [
        h('div', { class: 'label' }, 'Credential Status'),
        h('div', { class: 'value', style: 'color: var(--forest);' }, 'ACTIVE'),
        h('div', { class: 'sub' }, 'revocable network-wide in <1s')
      ]),
      h('div', { class: 'stat' }, [
        h('div', { class: 'label' }, 'Standards'),
        h('div', { class: 'value', style: 'font-size: 1.1rem;' }, 'W3C DID + VC'),
        h('div', { class: 'sub' }, 'compatible with Visa TAP, AP2, ACP')
      ])
    ]);
    vdcSlot.appendChild(initial);
  }).catch((err) => {
    status.textContent = 'Credential issuance failed: ' + err.message;
  });
}

/* ==================== STEP 4 ==================== */
function step4(panel) {
  panel.appendChild(h('h2', {}, 'Step 04 · Stream 1,000 Transactions'));
  panel.appendChild(h('p', {}, 'Over the following weeks, the agent executes roughly one thousand equity orders through ACME Brokerage and its peers. Each transaction is attested by AgentLedger in under 100ms. The agent accumulates a behavioral track record.'));

  const stats = h('div', { class: 'stat-grid' });
  const txCountEl = h('div', { class: 'value' }, '0');
  const scoreEl = h('div', { class: 'value' }, String(demoState.score));
  const scoreBandEl = h('div', { class: 'sub' }, bandFor(demoState.score).label);
  const latencyEl = h('div', { class: 'value' }, '—');
  const flagsEl = h('div', { class: 'value' }, '0');
  stats.appendChild(h('div', { class: 'stat' }, [h('div', { class: 'label' }, 'Transactions Streamed'), txCountEl, h('div', { class: 'sub' }, 'of 1,000 target')]));
  stats.appendChild(h('div', { class: 'stat' }, [h('div', { class: 'label' }, 'Trust Score'), scoreEl, scoreBandEl]));
  stats.appendChild(h('div', { class: 'stat' }, [h('div', { class: 'label' }, 'Avg Attestation Latency'), latencyEl, h('div', { class: 'sub' }, 'p50, ms')]));
  stats.appendChild(h('div', { class: 'stat' }, [h('div', { class: 'label' }, 'Risk Flags'), flagsEl, h('div', { class: 'sub' }, 'this window')]));
  panel.appendChild(stats);

  const chartWrap = h('div', { class: 'chart-wrap mt-2' });
  const canvas = h('canvas');
  chartWrap.appendChild(canvas);
  panel.appendChild(chartWrap);

  const controls = h('div', { class: 'row mt-2' }, [
    h('button', { class: 'btn btn-primary btn-sm', type: 'button', id: 'btnStream' }, 'Stream 1,000 Transactions'),
    h('span', { class: 'muted small', id: 'streamNote' }, 'Simulated at ~120× speed. Score rises as the agent compiles a clean track record.')
  ]);
  panel.appendChild(controls);

  const ch = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels: [0],
      datasets: [{
        label: 'Trust Score',
        data: [demoState.score],
        borderColor: '#0B2545',
        backgroundColor: 'rgba(201,169,97,0.15)',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.2,
        fill: true
      }]
    },
    options: {
      animation: { duration: 0 },
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 300, max: 900, ticks: { stepSize: 100, color: '#555' }, grid: { color: '#E5E0D3' } },
        x: { ticks: { color: '#888', maxTicksLimit: 8 }, grid: { display: false }, title: { display: true, text: 'Transaction #', color: '#555' } }
      }
    }
  });
  demoState.chart = ch;

  controls.querySelector('#btnStream').addEventListener('click', async () => {
    const btn = controls.querySelector('#btnStream');
    btn.disabled = true;
    btn.textContent = 'Streaming…';
    await streamTransactions(1000, { txCountEl, scoreEl, scoreBandEl, latencyEl, flagsEl, chart: ch });
    btn.textContent = 'Complete ✓';
  });
}

async function streamTransactions(count, ui) {
  const batch = generateBaselineBatch(demoState.agent, count);
  let latencySum = 0;
  let flagCount = 0;
  const BATCH_UI_STEP = 20;

  for (let i = 0; i < batch.length; i++) {
    const tx = batch[i];
    const latency = Math.round(40 + Math.random() * 55);
    const policyCheck = checkPolicy(demoState.agent, tx);
    const anomaly = evaluate(demoState.anomalyState, tx);

    const evidence = {
      executed: policyCheck.ok && anomaly.severity !== 'high',
      latencyMs: latency,
      withinPolicy: policyCheck.ok,
      policyViolation: !policyCheck.ok,
      disputed: false,
      anomalyZ: anomaly.z,
      compromiseSignal: anomaly.severity === 'high',
      riskFlags: []
    };
    let nextSub = applyEvidence(demoState.subScores, evidence, 0.04);
    if (!policyCheck.ok) nextSub = applyPenalty(nextSub, 'policy-violation');
    demoState.subScores = nextSub;
    demoState.score = composite(nextSub);

    if (policyCheck.ok) ingest(demoState.anomalyState, tx);
    latencySum += latency;
    if (anomaly.severity !== 'normal') flagCount += 1;

    demoState.transactions.push({ tx, latency, policyCheck, anomaly });

    if (i % BATCH_UI_STEP === 0 || i === batch.length - 1) {
      ui.txCountEl.textContent = String(i + 1);
      ui.scoreEl.textContent = String(demoState.score);
      if (ui.scoreBandEl) ui.scoreBandEl.textContent = bandFor(demoState.score).label;
      ui.latencyEl.textContent = String(Math.round(latencySum / (i + 1)));
      ui.flagsEl.textContent = String(flagCount);
      ui.chart.data.labels.push(i + 1);
      ui.chart.data.datasets[0].data.push(demoState.score);
      if (ui.chart.data.labels.length > 100) {
        ui.chart.data.labels.shift();
        ui.chart.data.datasets[0].data.shift();
      }
      ui.chart.update('none');
      await new Promise(r => setTimeout(r, 10));
    }
  }
}

/* ==================== STEP 5 ==================== */
function step5(panel) {
  panel.appendChild(h('h2', {}, 'Step 05 · The Attestation API'));
  panel.appendChild(h('p', {}, 'This is what a real bank would see on every agent-initiated transaction. When the agent submits an order, the brokerage\'s risk engine issues a single HTTP call to AgentLedger and receives a structured verdict in under 100ms — identity, authorization, score, flags, and an audit reference.'));

  const sampleTx = demoState.transactions[demoState.transactions.length - 1]?.tx
    || nextTransaction(demoState.agent, 'baseline');

  const request = {
    method: 'POST',
    path: '/v1/attestations',
    headers: { authorization: 'Bearer acme_svc_************', 'content-type': 'application/json' },
    body: {
      agent_did: demoState.identity?.did || demoState.agent.id,
      transaction: {
        id: sampleTx.id,
        type: sampleTx.type,
        amount_usd: sampleTx.amount,
        counterparty: sampleTx.counterparty,
        symbol: sampleTx.symbol,
        hour_et: sampleTx.hour
      }
    }
  };
  const response = {
    identity_verified: true,
    agent_did: demoState.identity?.did || demoState.agent.id,
    authorized: true,
    trust_score: demoState.score,
    sub_scores: demoState.subScores,
    risk_flags: [],
    anomaly_score: 0.42,
    attestation_id: 'att-' + Math.random().toString(36).slice(2, 12),
    latency_ms: Math.round(40 + Math.random() * 50),
    signed_by: 'did:agentledger:bureau'
  };

  panel.appendChild(h('h4', {}, 'Request (from brokerage)'));
  panel.appendChild(jsonPre(request));
  panel.appendChild(h('h4', { class: 'mt-2' }, 'Response (from bureau)'));
  panel.appendChild(jsonPre(response));
  panel.appendChild(banner('success', 'What the brokerage does next',
    ' Authorization confirmed at score ' + demoState.score + '. The order is executed. The attestation_id is persisted with the trade for regulatory audit.'
  ));
}

/* ==================== STEP 6 ==================== */
function step6(panel) {
  panel.appendChild(h('h2', {}, 'Step 06 · Policy Violation'));
  panel.appendChild(h('p', {}, 'The agent now attempts an options contract on a single-name equity. Options are not in its authorized transaction types. Without AgentLedger, the brokerage would have to detect this itself or trust BetaFin\'s internal controls. With AgentLedger, the bureau blocks the trade in real time — before the order ever reaches the exchange.'));

  const violationTx = nextTransaction(demoState.agent, 'policy-violation');
  const policyCheck = checkPolicy(demoState.agent, violationTx);

  demoState.subScores = applyPenalty(demoState.subScores, 'policy-violation');
  demoState.score = composite(demoState.subScores);
  demoState.flags.push({ kind: 'policy-violation', reason: policyCheck.reason });

  const response = {
    identity_verified: true,
    agent_did: demoState.identity?.did || demoState.agent.id,
    authorized: false,
    trust_score: demoState.score,
    sub_scores: demoState.subScores,
    risk_flags: ['policy-violation'],
    reason: policyCheck.reason,
    attestation_id: 'att-' + Math.random().toString(36).slice(2, 12),
    latency_ms: Math.round(40 + Math.random() * 55),
    action: 'BLOCK'
  };

  panel.appendChild(banner('warn', '⚠ POLICY VIOLATION DETECTED',
    ' ' + policyCheck.reason + ' Transaction blocked by the bureau. Compliance sub-score updated. Flag persisted against the agent\'s track record.'
  ));
  panel.appendChild(h('h4', { class: 'mt-2' }, 'Attested Transaction'));
  panel.appendChild(jsonPre({
    agent_did: demoState.identity?.did,
    attempted_type: violationTx.type,
    attempted_amount_usd: violationTx.amount,
    attempted_counterparty: violationTx.counterparty
  }));
  panel.appendChild(h('h4', { class: 'mt-2' }, 'Bureau Response'));
  panel.appendChild(jsonPre(response));

  panel.appendChild(h('div', { class: 'row mt-2' }, [
    h('div', { style: 'flex:1' }, [h('h4', {}, 'Updated Trust Score'), scoreCard({ score: demoState.score, subScores: demoState.subScores })])
  ]));

  renderIncidentSection(panel, 'Policy violation: attempted options-trade outside authorized transaction types.');
}

/* ==================== STEP 7 ==================== */
function step7(panel) {
  panel.appendChild(h('h2', {}, 'Step 07 · Compromise & Revocation'));
  panel.appendChild(h('p', {}, 'The agent\'s deployment has been compromised. An attacker has injected a modified model that preserves surface behavior but drifts: larger amounts, off-hours trading, novel counterparties. The bureau\'s anomaly detector catches the drift long before it would be visible to any single institution.'));

  const burst = [];
  for (let i = 0; i < 6; i++) burst.push(nextTransaction(demoState.agent, 'compromise'));

  const log = h('div', { class: 'tx-log' });
  let revoked = false;
  for (const tx of burst) {
    const anomaly = evaluate(demoState.anomalyState, tx);
    ingest(demoState.anomalyState, tx);
    demoState.subScores = applyPenalty(demoState.subScores, 'anomaly');
    if (anomaly.severity === 'high') demoState.subScores = applyPenalty(demoState.subScores, 'compromise');
    demoState.score = composite(demoState.subScores);
    const shouldRevoke = trackFlag(demoState.anomalyState, anomaly.severity);
    if (shouldRevoke) revoked = true;
    const attestation = {
      authorized: !revoked && anomaly.severity !== 'high',
      trustScore: demoState.score,
      riskFlags: anomaly.severity === 'high' ? ['severe-anomaly', 'compromise-signal'] : ['behavioral-anomaly']
    };
    log.appendChild(txLogRow(tx, attestation));
  }
  if (!revoked) {
    demoState.subScores = applyPenalty(demoState.subScores, 'compromise');
    demoState.score = composite(demoState.subScores);
    revoked = true;
  }

  panel.appendChild(h('h4', {}, 'Live Transaction Log'));
  panel.appendChild(log);

  panel.appendChild(banner('danger', '⛔ CREDENTIAL REVOKED',
    ' Sustained anomaly pattern detected across multiple dimensions (amount, hour, counterparty novelty). Credential revoked network-wide. All future attestations for this DID return authorized=false.'
  ));

  const finalResponse = {
    identity_verified: true,
    agent_did: demoState.identity?.did,
    authorized: false,
    trust_score: demoState.score,
    risk_flags: ['credential-revoked'],
    revocation: { at: new Date().toISOString(), reason: 'sustained-behavioral-anomaly', propagation_ms: 820 }
  };
  panel.appendChild(h('h4', { class: 'mt-2' }, 'Post-Revocation Attestation Response'));
  panel.appendChild(jsonPre(finalResponse));

  panel.appendChild(h('div', { class: 'row mt-2' }, [
    h('div', { style: 'flex:1' }, [h('h4', {}, 'Final Trust Score'), scoreCard({ score: demoState.score, subScores: demoState.subScores })]),
    h('div', { style: 'flex:1' }, [h('h4', {}, 'Status'), statusPill('revoked')])
  ]));

  renderIncidentSection(panel, 'Credential auto-revoked due to sustained behavioral drift consistent with agent compromise.');

  panel.appendChild(h('h3', { class: 'mt-3' }, 'That is the end-to-end loop.'));
  panel.appendChild(h('p', {}, 'One agent. One credential. 1,000+ clean transactions. One policy violation caught in under 100ms. One compromise caught in six transactions. Zero bilateral integrations required between BetaFin and ACME. This is the "credit bureau for AI agents."'));
}

/* ==================== Incident Response section ==================== */
// Two options presented side-by-side:
//  1) Deploy Auto-Response Agent (the agentic loop — tools + reasoning + real action)
//  2) Incident Report (template fallback for no-API-key viewing)
function renderIncidentSection(panel, trigger) {
  const container = h('div', { class: 'panel-navy panel mt-2' });
  container.appendChild(h('h4', { style: 'color: var(--gold);' }, '🤖 Agentic AI · Auto-Response'));
  container.appendChild(h('p', { class: 'small' }, 'Deploy a Claude-powered investigator agent. It will use tools to query the bureau\'s registry, reason over the evidence, and take authoritative action (monitor / quarantine / revoke) on the agent\'s status. All tool calls and the final decision are shown live. BYOK Anthropic API key; a deterministic template fallback is also provided.'));

  const keyRow = h('div', { class: 'row' }, [
    h('input', { type: 'password', placeholder: 'sk-ant-...', value: getApiKey(), style: 'flex:1; padding:0.5rem; border-radius:2px; border:1px solid var(--stone); font-family: var(--mono); font-size: 0.82rem;', id: 'aiKey' }),
    h('button', { class: 'btn btn-gold btn-sm', type: 'button', id: 'aiSave' }, 'Save Key'),
    h('button', { class: 'btn btn-primary btn-sm', type: 'button', id: 'deployAgent' }, '🤖 Deploy Auto-Response Agent'),
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'aiGen' }, 'Template Fallback')
  ]);
  container.appendChild(keyRow);

  const outputWrap = h('div', { class: 'mt-2' });
  container.appendChild(outputWrap);

  panel.appendChild(container);

  container.querySelector('#aiSave').addEventListener('click', () => {
    const v = container.querySelector('#aiKey').value.trim();
    setApiKey(v);
    outputWrap.appendChild(banner('success', 'Key saved', ' Stored in sessionStorage only — cleared when you close the tab.'));
  });

  container.querySelector('#deployAgent').addEventListener('click', () => {
    const registryAgent = ensureDemoAgentInRegistry();
    openAutoResponderModal(registryAgent, trigger);
  });

  container.querySelector('#aiGen').addEventListener('click', async () => {
    clear(outputWrap);
    outputWrap.appendChild(h('p', { class: 'small muted' }, 'Generating template report…'));

    const agentShape = demoAgentShape(trigger);

    try {
      const result = await generateIncidentReport(agentShape, trigger);
      clear(outputWrap);
      outputWrap.appendChild(h('pre', { text: result.text, style: 'white-space: pre-wrap; font-family: var(--sans); background: var(--parchment); color: var(--ink); font-size: 0.88rem; line-height: 1.55; border-left: 3px solid var(--gold);' }));
      outputWrap.appendChild(h('p', { class: 'small muted mt-1', text: result.source === 'claude' ? `Generated by Claude (${result.model}).` : 'Template fallback — supply an Anthropic API key to generate a Claude-written report.' }));
    } catch (err) {
      clear(outputWrap);
      outputWrap.appendChild(banner('warn', 'LLM call failed', ' ' + err.message + ' — falling back to template.'));
      outputWrap.appendChild(h('pre', { text: templateIncident(agentShape, trigger), style: 'white-space: pre-wrap; font-family: var(--sans); background: var(--parchment); color: var(--ink); font-size: 0.88rem; line-height: 1.55;' }));
    }
  });
}

function demoAgentShape(trigger) {
  return {
    name: demoState.agent.name,
    deployer: demoState.agent.deployer,
    did: demoState.identity?.did || demoState.agent.id,
    status: trigger.toLowerCase().includes('revoked') ? 'revoked' : 'flagged',
    score: demoState.score,
    subScores: demoState.subScores,
    policy: demoState.agent.policy,
    transactions: demoState.transactions.slice(-25).map(t => ({
      ...t.tx,
      attestation: { authorized: t.policyCheck.ok, riskFlags: [], reason: t.policyCheck.reason }
    })),
    flags: demoState.flags
  };
}

// Register the demo agent into the real registry so the agentic loop's tools
// (get_agent, list_recent_transactions, list_flags, execute_action) can operate
// on real state. Idempotent — returns the existing agent on subsequent calls.
function ensureDemoAgentInRegistry() {
  if (demoState._registryId) {
    const existing = getAgent(demoState._registryId);
    if (existing) return existing;
  }
  const identity = demoState.identity || {
    did: 'did:agentledger:demo-' + Math.random().toString(36).slice(2, 10),
    publicKeyHex: 'demo',
    vdc: { type: ['VerifiableCredential', 'AgentIdentityCredential'], issuer: 'did:agentledger:bureau' },
    fingerprint: 'demo'
  };
  const registered = registerAgent({
    name: demoState.agent.name,
    deployer: demoState.agent.deployer,
    model: demoState.agent.model,
    version: demoState.agent.version,
    policy: demoState.agent.policy,
    identity
  });
  demoState._registryId = registered.id;

  registered.subScores = demoState.subScores;
  registered.score = demoState.score;

  for (const t of demoState.transactions) {
    registered.transactions.push({
      id: t.tx.id,
      agentId: registered.id,
      timestamp: t.tx.timestamp,
      type: t.tx.type,
      amount: t.tx.amount,
      counterparty: t.tx.counterparty,
      symbol: t.tx.symbol,
      hour: t.tx.hour,
      attestation: {
        authorized: t.policyCheck.ok && t.anomaly.severity !== 'high',
        trustScore: null,
        riskFlags: t.anomaly.severity === 'high' ? ['severe-anomaly'] : (t.policyCheck.ok ? [] : ['policy-violation']),
        reason: t.policyCheck.ok ? null : t.policyCheck.reason
      }
    });
  }
  if (registered.transactions.length > 500) {
    registered.transactions = registered.transactions.slice(-500);
  }

  for (const f of demoState.flags) {
    registered.flags.push({ ...f, at: f.at || Date.now() });
  }

  return registered;
}
