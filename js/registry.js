// registry.js — In-memory agent registry with localStorage persistence.
// This is the canonical store for agents, their credentials, behavior history,
// and audit events. All UI views read and mutate state through this module.

import { initAnomalyState } from './anomaly.js';
import { initialSubScores, composite } from './scoring.js';

const STORAGE_KEY = 'agentledger:v1';
const listeners = new Set();

const defaultState = () => ({
  agents: {},
  auditLog: [],
  createdAt: new Date().toISOString()
});

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    for (const agent of Object.values(parsed.agents || {})) {
      if (!agent._anomalyState) agent._anomalyState = initAnomalyState();
    }
    return parsed;
  } catch (e) {
    console.warn('registry: load failed, starting fresh', e);
    return defaultState();
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('registry: persist failed', e);
  }
  for (const fn of listeners) fn(state);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState() { return state; }
export function getAgents() { return Object.values(state.agents); }
export function getAgent(id) { return state.agents[id] || null; }

export function resetAll() {
  state = defaultState();
  persist();
}

export function registerAgent({ name, deployer, model, version, policy, identity }) {
  const id = 'agent-' + Math.random().toString(36).slice(2, 10);
  const subScores = initialSubScores();
  const agent = {
    id,
    name,
    deployer,
    model,
    version,
    policy,
    did: identity.did,
    publicKeyHex: identity.publicKeyHex,
    vdc: identity.vdc,
    fingerprint: identity.fingerprint,
    status: 'active',
    subScores,
    score: composite(subScores),
    scoreHistory: [{ t: Date.now(), score: composite(subScores), subScores }],
    transactions: [],
    flags: [],
    incidents: [],
    registeredAt: Date.now(),
    _anomalyState: initAnomalyState()
  };
  state.agents[id] = agent;
  appendAudit({ kind: 'agent-registered', agentId: id, summary: `Registered ${name} (${deployer})` });
  persist();
  return agent;
}

export function updateAgent(id, patch) {
  if (!state.agents[id]) return null;
  state.agents[id] = { ...state.agents[id], ...patch };
  persist();
  return state.agents[id];
}

export function recordTransaction(agentId, tx, attestation) {
  const agent = state.agents[agentId];
  if (!agent) return;
  const entry = { ...tx, attestation };
  agent.transactions.push(entry);
  if (agent.transactions.length > 500) agent.transactions.shift();
  persist();
}

export function recordScoreSnapshot(agentId) {
  const agent = state.agents[agentId];
  if (!agent) return;
  agent.scoreHistory.push({ t: Date.now(), score: agent.score, subScores: { ...agent.subScores } });
  if (agent.scoreHistory.length > 2000) agent.scoreHistory.splice(0, agent.scoreHistory.length - 2000);
}

export function addFlag(agentId, flag) {
  const agent = state.agents[agentId];
  if (!agent) return;
  agent.flags.push({ ...flag, at: Date.now() });
  persist();
}

export function addIncident(agentId, incident) {
  const agent = state.agents[agentId];
  if (!agent) return;
  agent.incidents.push({ ...incident, at: Date.now() });
  if (agent.incidents.length > 20) agent.incidents.shift();
  persist();
}

export function setStatus(agentId, status, reason) {
  const agent = state.agents[agentId];
  if (!agent) return;
  agent.status = status;
  appendAudit({
    kind: `status-${status}`,
    agentId,
    summary: `${agent.name} status → ${status.toUpperCase()}${reason ? ' · ' + reason : ''}`
  });
  persist();
}

export function appendAudit(evt) {
  state.auditLog.unshift({ ...evt, at: Date.now() });
  if (state.auditLog.length > 200) state.auditLog.pop();
}

export function persistNow() { persist(); }
