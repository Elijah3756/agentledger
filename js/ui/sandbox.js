// sandbox.js — Free-play interactive dashboard.
// Register custom agents, fire transactions (normal / violating / compromising),
// inject anomalies, manually revoke / reinstate, generate Claude-written incident reports.

import { h, clear, scoreCard, statusPill, banner, jsonPre, txLogRow, vdcCard, modal, fmtTime } from './components.js';
import { issueCredential, shortDid } from '../identity.js';
import { defaultTradingPolicy, nextTransaction } from '../agent.js';
import { attest, revokeAgent, reinstateAgent } from '../attestation.js';
import { getAgents, getAgent, registerAgent, subscribe, resetAll, getState } from '../registry.js';
import { bandFor } from '../scoring.js';
import { generateIncidentReport, setApiKey, getApiKey, templateIncident } from '../incident.js';
import { openAutoResponderModal } from './autoresponder-ui.js';

const AUTO_TRIGGER_KEY = 'agentledger:auto-respond';

let unsubscribe = null;
let selectedAgentId = null;

export function render(root) {
  clear(root);
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }

  const container = h('section', { class: 'container' });
  container.appendChild(h('div', { class: 'row-between' }, [
    h('div', {}, [
      h('h4', {}, 'Sandbox'),
      h('h1', {}, 'Agent Registry & Live Attestation')
    ]),
    h('div', { class: 'row' }, [
      h('label', {
        class: 'small', style: 'display: flex; align-items: center; gap: 0.4rem; color: var(--navy-2); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; font-size: 0.7rem;'
      }, [
        h('input', {
          type: 'checkbox',
          checked: localStorage.getItem(AUTO_TRIGGER_KEY) === '1',
          on: { change: (e) => { localStorage.setItem(AUTO_TRIGGER_KEY, e.target.checked ? '1' : '0'); } }
        }),
        'Auto-Respond on Flags'
      ]),
      h('button', { class: 'btn btn-gold btn-sm', type: 'button', on: { click: () => openRegisterModal() } }, '+ Register Agent'),
      h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: () => openKeyModal() } }, '⚙ Claude API Key'),
      h('button', { class: 'btn btn-danger btn-sm', type: 'button', on: { click: () => { if (confirm('Clear all sandbox state?')) resetAll(); } } }, '↺ Reset')
    ])
  ]));

  const grid = h('div', { class: 'sandbox-grid mt-3' });
  const leftCol = h('div');
  const rightCol = h('div');
  grid.appendChild(leftCol);
  grid.appendChild(rightCol);
  container.appendChild(grid);
  root.appendChild(container);

  const draw = () => {
    clear(leftCol); clear(rightCol);
    renderAgentsTable(leftCol);
    renderAuditLog(leftCol);
    renderDetailPanel(rightCol);
  };
  draw();
  unsubscribe = subscribe(draw);
}

function renderAgentsTable(col) {
  const panel = h('div', { class: 'panel' });
  panel.appendChild(h('div', { class: 'panel-hdr' }, [h('h2', {}, 'Registered Agents'), h('span', { class: 'muted small' }, 'all state persisted locally')]));

  const agents = getAgents();
  if (agents.length === 0) {
    panel.appendChild(h('p', { class: 'muted' }, 'No agents yet. Click "+ Register Agent" to add one.'));
    col.appendChild(panel);
    return;
  }

  const table = h('table');
  const thead = h('thead', {}, h('tr', {}, [
    h('th', {}, 'Agent'),
    h('th', {}, 'DID'),
    h('th', {}, 'Status'),
    h('th', {}, 'Score'),
    h('th', {}, 'Tx / Flags'),
    h('th', {}, '')
  ]));
  table.appendChild(thead);

  const tbody = h('tbody');
  for (const a of agents) {
    const tr = h('tr', { style: 'cursor: pointer;', on: { click: () => { selectedAgentId = a.id; renderDetailPanel(document.querySelector('.sandbox-grid > div:nth-child(2)')); } } }, [
      h('td', {}, [h('div', {}, a.name), h('div', { class: 'muted small' }, a.deployer)]),
      h('td', { class: 'mono small' }, shortDid(a.did)),
      h('td', {}, statusPill(a.status)),
      h('td', {}, [h('strong', {}, String(a.score)), h('div', { class: 'muted small' }, bandFor(a.score).label)]),
      h('td', { class: 'small' }, `${a.transactions.length} · ${a.flags.length}`),
      h('td', {}, h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: (e) => { e.stopPropagation(); selectedAgentId = a.id; renderDetailPanel(document.querySelector('.sandbox-grid > div:nth-child(2)')); } } }, 'View →'))
    ]);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  panel.appendChild(table);
  col.appendChild(panel);
}

function renderAuditLog(col) {
  const panel = h('div', { class: 'panel' });
  panel.appendChild(h('div', { class: 'panel-hdr' }, h('h2', {}, 'Bureau Audit Log')));
  const log = getState().auditLog.slice(0, 20);
  if (log.length === 0) {
    panel.appendChild(h('p', { class: 'muted small' }, 'No events yet.'));
    col.appendChild(panel);
    return;
  }
  const list = h('div', { class: 'tx-log', style: 'max-height: 220px;' });
  for (const e of log) {
    list.appendChild(h('div', { class: 'row' }, [
      h('span', { class: 't' }, new Date(e.at).toISOString().slice(11, 19) + ' '),
      h('span', { class: e.kind.includes('block') || e.kind.includes('revoked') ? 'bad' : (e.kind.includes('flag') ? 'warn' : 'ok') }, `[${e.kind}] `),
      h('span', {}, e.summary)
    ]));
  }
  panel.appendChild(list);
  col.appendChild(panel);
}

function renderDetailPanel(col) {
  clear(col);

  if (!selectedAgentId && getAgents().length > 0) selectedAgentId = getAgents()[0].id;
  const agent = selectedAgentId ? getAgent(selectedAgentId) : null;

  if (!agent) {
    col.appendChild(h('div', { class: 'panel' }, [
      h('h3', {}, 'Select an agent'),
      h('p', { class: 'muted' }, 'Register an agent or click a row on the left to see its full profile.')
    ]));
    return;
  }

  const panel = h('div', { class: 'panel' });
  panel.appendChild(h('div', { class: 'panel-hdr' }, [
    h('div', {}, [
      h('h2', {}, agent.name),
      h('div', { class: 'muted small' }, agent.deployer + ' · ' + shortDid(agent.did))
    ]),
    statusPill(agent.status)
  ]));

  panel.appendChild(scoreCard(agent));

  panel.appendChild(h('h4', { class: 'mt-2' }, 'Authorized Policy'));
  panel.appendChild(h('div', { class: 'small muted' }, [
    `Types: ${agent.policy.txTypes.join(', ')}  ·  Max: $${agent.policy.maxAmount.toLocaleString()}  ·  Hours: ${agent.policy.allowedHours[0]}–${agent.policy.allowedHours[agent.policy.allowedHours.length-1]+1}  ·  Counterparties: ${agent.policy.allowedCounterparties.join(', ')}`
  ]));

  panel.appendChild(h('h4', { class: 'mt-2' }, 'Fire Transaction'));
  const row = h('div', { class: 'row' }, [
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: () => fireTx(agent.id, 'baseline') } }, 'Baseline'),
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: () => fireTx(agent.id, 'baseline', 5) } }, '× 5'),
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: () => fireTx(agent.id, 'baseline', 25) } }, '× 25'),
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', style: 'border-color: var(--ochre); color: var(--ochre);', on: { click: () => fireTx(agent.id, 'policy-violation') } }, '⚠ Policy Violation'),
    h('button', { class: 'btn btn-danger btn-sm', type: 'button', on: { click: () => fireTx(agent.id, 'compromise', 6) } }, '⛔ Compromise Burst')
  ]);
  panel.appendChild(row);

  panel.appendChild(h('div', { class: 'row mt-2' }, [
    agent.status !== 'revoked'
      ? h('button', { class: 'btn btn-danger btn-sm', type: 'button', on: { click: () => { revokeAgent(agent.id, 'manual revocation from sandbox'); } } }, 'Manually Revoke')
      : h('button', { class: 'btn btn-gold btn-sm', type: 'button', on: { click: () => { reinstateAgent(agent.id); } } }, 'Reinstate'),
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: () => openVdcModal(agent) } }, 'View Credential'),
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: () => openAutoResponderModal(agent, triggerFor(agent)) } }, '🤖 Deploy Auto-Response Agent'),
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: () => openIncidentModal(agent) } }, 'Incident Template')
  ]));

  panel.appendChild(h('h4', { class: 'mt-2' }, 'Recent Transactions'));
  const log = h('div', { class: 'tx-log' });
  const recent = agent.transactions.slice(-30).reverse();
  if (recent.length === 0) {
    log.appendChild(h('div', { class: 'row muted' }, 'No transactions yet.'));
  } else {
    for (const t of recent) log.appendChild(txLogRow(t, t.attestation || { authorized: false, riskFlags: [], trustScore: null }));
  }
  panel.appendChild(log);

  if (agent.flags.length) {
    panel.appendChild(h('h4', { class: 'mt-2' }, 'Risk Flags'));
    const ul = h('div', { class: 'small' });
    for (const f of agent.flags.slice(-10).reverse()) {
      ul.appendChild(h('div', {}, [
        h('span', { class: 'pill pill-flagged', style: 'margin-right: 0.4rem;' }, f.kind),
        h('span', {}, f.reason || ''),
        h('span', { class: 'muted' }, ' · ' + fmtTime(f.at))
      ]));
    }
    panel.appendChild(ul);
  }

  col.appendChild(panel);
}

async function fireTx(agentId, scenario, n = 1) {
  const agent = getAgent(agentId);
  if (!agent) return;
  const prevStatus = agent.status;
  const prevFlagCount = agent.flags.length;
  for (let i = 0; i < n; i++) {
    const tx = nextTransaction(agent, scenario);
    attest(agent.id, tx);
    if (n > 1) await new Promise(r => setTimeout(r, 40));
  }
  const post = getAgent(agentId);
  if (!post) return;
  const newFlag = post.flags.length > prevFlagCount;
  const statusWorsened = prevStatus === 'active' && post.status !== 'active';
  const autoOn = localStorage.getItem(AUTO_TRIGGER_KEY) === '1';
  if (autoOn && (statusWorsened || newFlag) && getApiKey()) {
    setTimeout(() => openAutoResponderModal(post, triggerFor(post)), 400);
  }
}

function triggerFor(agent) {
  if (agent.status === 'revoked') return 'Credential revoked — conduct retrospective review and confirm or reverse.';
  if (agent.status === 'flagged') return 'Agent flagged by the bureau — determine appropriate response.';
  if (agent.flags.length > 0) return 'Risk flags recorded against agent — review and decide.';
  return 'Proactive compliance review requested.';
}

function openRegisterModal() {
  const form = h('div');
  form.appendChild(h('h2', {}, 'Register New Agent'));
  form.appendChild(h('p', { class: 'small muted' }, 'The agent will receive a fresh ECDSA credential and a starting trust score of 600.'));

  const policy = defaultTradingPolicy();
  const fields = {
    name: h('input', { type: 'text', value: 'BetaFin Alpha Trading Agent' }),
    deployer: h('input', { type: 'text', value: 'BetaFin Capital, Inc.' }),
    model: h('input', { type: 'text', value: 'claude-sonnet-4.5' }),
    version: h('input', { type: 'text', value: '1.0.2' }),
    txTypes: h('input', { type: 'text', value: policy.txTypes.join(', ') }),
    maxAmount: h('input', { type: 'number', value: String(policy.maxAmount), min: '100' }),
    hours: h('input', { type: 'text', value: policy.allowedHours.join(',') }),
    counterparties: h('input', { type: 'text', value: policy.allowedCounterparties.join(', ') })
  };

  const grid = h('div', { class: 'form-grid' });
  const row = (label, el, hint) => h('div', { class: 'form-row' }, [h('label', {}, label), el, hint ? h('div', { class: 'hint' }, hint) : null]);
  grid.appendChild(row('Agent Name', fields.name));
  grid.appendChild(row('Deployer', fields.deployer));
  grid.appendChild(row('Model', fields.model));
  grid.appendChild(row('Version', fields.version));
  grid.appendChild(row('Authorized Tx Types', fields.txTypes, 'comma-separated'));
  grid.appendChild(row('Max Amount (USD)', fields.maxAmount));
  grid.appendChild(row('Authorized Hours (0-23)', fields.hours, 'comma-separated'));
  grid.appendChild(row('Authorized Counterparties', fields.counterparties, 'comma-separated'));
  form.appendChild(grid);

  const actions = h('div', { class: 'row mt-2', style: 'justify-content: flex-end;' }, [
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'cancelBtn' }, 'Cancel'),
    h('button', { class: 'btn btn-primary btn-sm', type: 'button', id: 'submitBtn' }, 'Issue Credential')
  ]);
  form.appendChild(actions);

  const { close } = modal(form);
  actions.querySelector('#cancelBtn').addEventListener('click', () => close());
  actions.querySelector('#submitBtn').addEventListener('click', async () => {
    const policyInput = {
      txTypes: fields.txTypes.value.split(',').map(s => s.trim()).filter(Boolean),
      maxAmount: Number(fields.maxAmount.value),
      allowedHours: fields.hours.value.split(',').map(s => Number(s.trim())).filter(n => !isNaN(n)),
      allowedCounterparties: fields.counterparties.value.split(',').map(s => s.trim()).filter(Boolean)
    };
    const btn = actions.querySelector('#submitBtn');
    btn.disabled = true;
    btn.textContent = 'Generating keypair…';
    try {
      const identity = await issueCredential({
        agentId: 'temp',
        name: fields.name.value,
        deployer: fields.deployer.value,
        model: fields.model.value,
        version: fields.version.value,
        policy: policyInput
      });
      const agent = registerAgent({
        name: fields.name.value,
        deployer: fields.deployer.value,
        model: fields.model.value,
        version: fields.version.value,
        policy: policyInput,
        identity
      });
      selectedAgentId = agent.id;
      close();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Issue Credential';
      alert('Failed: ' + err.message);
    }
  });
}

function openKeyModal() {
  const form = h('div');
  form.appendChild(h('h2', {}, 'Claude API Key'));
  form.appendChild(h('p', { class: 'small' }, 'Paste your Anthropic API key to enable Claude-generated incident reports. The key is stored only in this browser\'s sessionStorage and is cleared when you close the tab. Get a key at console.anthropic.com.'));
  const input = h('input', { type: 'password', placeholder: 'sk-ant-...', value: getApiKey(), class: 'mono' });
  form.appendChild(h('div', { class: 'form-row mt-2' }, [h('label', {}, 'ANTHROPIC_API_KEY'), input]));
  const actions = h('div', { class: 'row mt-2', style: 'justify-content: flex-end;' }, [
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'kCancel' }, 'Close'),
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', id: 'kClear' }, 'Clear Key'),
    h('button', { class: 'btn btn-primary btn-sm', type: 'button', id: 'kSave' }, 'Save')
  ]);
  form.appendChild(actions);
  const { close } = modal(form);
  actions.querySelector('#kCancel').addEventListener('click', () => close());
  actions.querySelector('#kClear').addEventListener('click', () => { setApiKey(''); input.value = ''; });
  actions.querySelector('#kSave').addEventListener('click', () => { setApiKey(input.value.trim()); close(); });
}

function openVdcModal(agent) {
  const wrap = h('div');
  wrap.appendChild(h('h2', {}, 'Verifiable Digital Credential'));
  wrap.appendChild(vdcCard({ did: agent.did, fingerprint: agent.fingerprint }, agent));
  wrap.appendChild(h('h4', { class: 'mt-2' }, 'Full VDC Payload'));
  wrap.appendChild(jsonPre(agent.vdc));
  modal(wrap);
}

async function openIncidentModal(agent) {
  const wrap = h('div');
  wrap.appendChild(h('h2', {}, 'Incident Report'));
  wrap.appendChild(h('p', { class: 'small muted' }, 'Generating a plain-English report for this agent using the configured Claude key (or template fallback if no key).'));
  const output = h('div');
  wrap.appendChild(output);
  output.appendChild(h('p', { class: 'small pulse' }, 'Generating…'));
  modal(wrap);

  const trigger = agent.status === 'revoked'
    ? 'Credential revoked — generate retrospective incident report'
    : agent.status === 'flagged' ? 'Agent flagged — generate current incident report'
    : 'Proactive compliance review';

  try {
    const result = await generateIncidentReport(agent, trigger);
    clear(output);
    output.appendChild(h('pre', { text: result.text, style: 'white-space: pre-wrap; font-family: var(--sans); font-size: 0.88rem; line-height: 1.55; background: var(--parchment); color: var(--ink); border-left: 3px solid var(--gold);' }));
    output.appendChild(h('p', { class: 'small muted mt-1', text: result.source === 'claude' ? `Generated by Claude (${result.model}).` : 'Template fallback — supply an Anthropic API key to generate a Claude-written report.' }));
  } catch (err) {
    clear(output);
    output.appendChild(banner('warn', 'LLM call failed', ' ' + err.message + ' — showing template fallback.'));
    output.appendChild(h('pre', { text: templateIncident(agent, trigger), style: 'white-space: pre-wrap; font-family: var(--sans); font-size: 0.88rem; line-height: 1.55;' }));
  }
}
