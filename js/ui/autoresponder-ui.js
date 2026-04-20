// autoresponder-ui.js — Modal that visualizes the agentic loop as it runs.
// Shows each turn, Claude's reasoning text, every tool call + its result, and the
// final action taken. This is the "watch the agent work" view that makes the
// agentic loop visible during the pitch demo.

import { h, clear, modal, jsonPre, banner } from './components.js';
import { runAutoResponse } from '../autoresponder.js';
import { getApiKey, setApiKey } from '../incident.js';

export function openAutoResponderModal(agent, trigger) {
  const header = h('div', { class: 'panel-hdr', style: 'border-bottom-color: var(--gold);' }, [
    h('div', {}, [
      h('h2', { style: 'margin: 0 0 4px;' }, 'Auto-Response Agent'),
      h('div', { class: 'small muted' }, `Investigating ${agent.name} — ${agent.did.slice(0, 32)}…`)
    ]),
    h('div', { class: 'pill pill-pending', id: 'arStatus' }, 'RUNNING')
  ]);

  const trace = h('div', { class: 'ar-trace', id: 'arTrace' });
  const footer = h('div', { class: 'small muted mt-2', id: 'arFooter' }, 'The agent will call tools, reason about the evidence, and execute an action against the registry. All actions are real state changes.');

  const content = h('div');
  content.appendChild(header);
  if (!getApiKey()) {
    content.appendChild(keyPrompt(() => {
      clear(content);
      content.appendChild(header);
      content.appendChild(trace);
      content.appendChild(footer);
      start();
    }));
  } else {
    content.appendChild(trace);
    content.appendChild(footer);
  }

  const m = modal(content);

  const start = () => {
    runAutoResponse(agent.id, trigger, (ev) => onStep(trace, ev, header));
  };

  if (getApiKey()) start();

  return m;
}

function keyPrompt(onReady) {
  const wrap = h('div', { class: 'panel-navy panel mt-2', style: 'padding: 1.2rem 1.4rem;' });
  wrap.appendChild(h('h4', { style: 'color: var(--gold);' }, 'Anthropic API Key Required'));
  wrap.appendChild(h('p', { class: 'small' }, 'The auto-response agent uses Claude to investigate. Paste your Anthropic API key (stored only in this browser session) to run the live agentic loop.'));
  const input = h('input', {
    type: 'password',
    placeholder: 'sk-ant-...',
    style: 'width: 100%; padding: 0.55rem 0.7rem; border-radius: 2px; border: 1px solid var(--stone); font-family: var(--mono); font-size: 0.82rem;'
  });
  wrap.appendChild(h('div', { class: 'form-row mt-2' }, [input]));
  const row = h('div', { class: 'row', style: 'justify-content: flex-end;' }, [
    h('button', {
      class: 'btn btn-gold btn-sm', type: 'button',
      on: { click: () => { setApiKey(input.value.trim()); if (getApiKey()) onReady(); } }
    }, 'Save Key and Run')
  ]);
  wrap.appendChild(row);
  return wrap;
}

function onStep(trace, ev, header) {
  switch (ev.kind) {
    case 'start':
      trace.appendChild(stepBlock('start', `Investigation initiated for ${ev.agentId} · model ${ev.model}`, ev.trigger));
      break;
    case 'turn':
      trace.appendChild(turnMarker(ev.n));
      break;
    case 'text':
      trace.appendChild(reasoningBlock(ev.text));
      break;
    case 'tool_use':
      trace.appendChild(toolUseBlock(ev.name, ev.input, ev.id));
      break;
    case 'tool_result': {
      const holder = trace.querySelector(`[data-tool-id="${ev.id}"]`);
      if (holder) attachResult(holder, ev.result);
      else trace.appendChild(toolResultBlock(ev.name, ev.result));
      if (ev.name === 'execute_action') {
        updateStatusPill(header, ev.result?.new_status);
      }
      break;
    }
    case 'end':
      trace.appendChild(endBlock(ev.stopReason));
      updateStatusPill(header, null, 'DONE');
      break;
    case 'error':
      trace.appendChild(banner('danger', 'AGENT ERROR', ' ' + ev.message));
      updateStatusPill(header, null, 'ERROR');
      break;
  }
  trace.scrollTop = trace.scrollHeight;
}

function stepBlock(kind, title, subtitle) {
  return h('div', { class: 'ar-step ar-start' }, [
    h('div', { class: 'ar-label' }, 'BRIEFING'),
    h('div', { class: 'ar-title', style: 'font-family: var(--serif); font-size: 1.02rem; color: var(--navy);' }, title),
    subtitle ? h('div', { class: 'ar-subtitle small', style: 'color: #555;' }, subtitle) : null
  ]);
}

function turnMarker(n) {
  return h('div', { class: 'ar-turn' }, `— turn ${n} —`);
}

function reasoningBlock(text) {
  return h('div', { class: 'ar-step ar-reasoning' }, [
    h('div', { class: 'ar-label' }, 'AGENT REASONING'),
    h('div', { class: 'ar-body', style: 'white-space: pre-wrap;' }, text)
  ]);
}

function toolUseBlock(name, input, id) {
  const badgeClass = name === 'execute_action' ? 'ar-tool-exec' : 'ar-tool';
  const wrap = h('div', { class: 'ar-step ' + badgeClass, 'data-tool-id': id });
  wrap.appendChild(h('div', { class: 'ar-label' }, name === 'execute_action' ? 'TOOL CALL · AUTHORITATIVE' : 'TOOL CALL'));
  const header = h('div', { class: 'ar-tool-head' }, [
    h('span', { class: 'mono', style: 'font-weight: 700; color: var(--navy);' }, name),
    h('span', { class: 'mono small muted' }, '(' + Object.keys(input || {}).join(', ') + ')')
  ]);
  wrap.appendChild(header);
  wrap.appendChild(h('details', { class: 'ar-tool-args', open: true }, [
    h('summary', { class: 'small muted' }, 'input'),
    jsonPre(input)
  ]));
  const resultSlot = h('div', { class: 'ar-tool-result-slot' });
  wrap.appendChild(resultSlot);
  return wrap;
}

function attachResult(toolBlock, result) {
  const slot = toolBlock.querySelector('.ar-tool-result-slot');
  if (!slot) return;
  clear(slot);
  const details = h('details', { open: true }, [
    h('summary', { class: 'small muted' }, 'result'),
    jsonPre(result)
  ]);
  slot.appendChild(details);
}

function toolResultBlock(name, result) {
  return h('div', { class: 'ar-step ar-tool-loose' }, [
    h('div', { class: 'ar-label' }, `TOOL RESULT · ${name}`),
    jsonPre(result)
  ]);
}

function endBlock(stopReason) {
  return h('div', { class: 'ar-step ar-end' }, [
    h('div', { class: 'ar-label' }, 'INVESTIGATION COMPLETE'),
    h('div', { class: 'small muted' }, 'Stop reason: ' + stopReason)
  ]);
}

function updateStatusPill(header, newStatus, override) {
  const pill = header.querySelector('#arStatus');
  if (!pill) return;
  pill.classList.remove('pill-pending', 'pill-active', 'pill-flagged', 'pill-revoked');
  if (override === 'ERROR') { pill.textContent = 'ERROR'; pill.classList.add('pill-revoked'); return; }
  if (override === 'DONE') { pill.textContent = 'DONE'; pill.classList.add('pill-active'); return; }
  if (!newStatus) return;
  pill.textContent = newStatus.toUpperCase();
  if (newStatus === 'revoked') pill.classList.add('pill-revoked');
  else if (newStatus === 'flagged') pill.classList.add('pill-flagged');
  else pill.classList.add('pill-active');
}
