// components.js — Small reusable DOM helpers and shared widgets used by demo + sandbox.
// Intentionally uses only safe DOM APIs (textContent, createElement) — never innerHTML.

import { bandFor, SCORE_MIN, SCORE_MAX } from '../scoring.js';

export function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'on' && typeof v === 'object') {
      for (const [evt, fn] of Object.entries(v)) el.addEventListener(evt, fn);
    }
    else if (k.startsWith('data-')) el.setAttribute(k, v);
    else if (k === 'style' && typeof v === 'string') el.setAttribute('style', v);
    else if (v !== undefined && v !== null) el[k] = v;
  }
  const kids = Array.isArray(children) ? children : [children];
  for (const c of kids) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

export function statusPill(status) {
  const map = { active: 'pill-active', flagged: 'pill-flagged', revoked: 'pill-revoked', pending: 'pill-pending' };
  return h('span', { class: 'pill ' + (map[status] || 'pill-pending') }, status ? status.toUpperCase() : 'PENDING');
}

export function scoreCard(agent) {
  const band = bandFor(agent.score);
  const wrap = h('div', { class: 'score-main' }, [
    h('div', { class: 'score-value' }, String(agent.score)),
    h('div', { class: 'score-band band-' + band.band }, band.label),
    subScoreBars(agent.subScores)
  ]);
  return wrap;
}

function subScoreBars(subs) {
  const wrap = h('div', { class: 'sub-scores' });
  for (const [k, v] of Object.entries(subs)) {
    const pct = ((v - SCORE_MIN) / (SCORE_MAX - SCORE_MIN)) * 100;
    const band = bandFor(v).band;
    wrap.appendChild(h('div', { class: 'sub-score-row' }, [
      h('span', { class: 'name' }, capitalize(k)),
      h('div', { class: 'bar' }, h('div', { class: 'bar-fill ' + band, style: `width: ${pct.toFixed(0)}%` })),
      h('span', { class: 'num' }, String(v))
    ]));
  }
  return wrap;
}

function capitalize(s) { return s[0].toUpperCase() + s.slice(1); }

// Build a syntax-highlighted JSON <pre> using only textContent + spans. No innerHTML.
export function jsonPre(obj) {
  const pre = h('pre');
  const text = JSON.stringify(obj, null, 2);
  const tokenRe = /("(?:\\.|[^"\\])*")(\s*:)?|(\btrue\b|\bfalse\b|\bnull\b)|(-?\d+\.?\d*)/g;
  let cursor = 0;
  for (const match of text.matchAll(tokenRe)) {
    const idx = match.index;
    if (idx > cursor) pre.appendChild(document.createTextNode(text.slice(cursor, idx)));
    if (match[1]) {
      const isKey = !!match[2];
      pre.appendChild(h('span', { class: isKey ? 'k' : 's', text: match[1] }));
      if (isKey) pre.appendChild(document.createTextNode(match[2]));
    } else if (match[3]) {
      pre.appendChild(h('span', { class: 'b', text: match[3] }));
    } else if (match[4]) {
      pre.appendChild(h('span', { class: 'n', text: match[4] }));
    }
    cursor = idx + match[0].length;
  }
  if (cursor < text.length) pre.appendChild(document.createTextNode(text.slice(cursor)));
  return pre;
}

export function vdcCard(identity, agent) {
  const kv = h('div', { class: 'kv' });
  const add = (k, v) => { kv.appendChild(h('span', { class: 'k' }, k)); kv.appendChild(h('span', { class: 'v' }, v)); };
  add('DID', identity.did);
  add('Fingerprint', identity.fingerprint.slice(0, 32) + '…');
  add('Issuer', 'did:agentledger:bureau');
  add('Subject', agent.name);
  add('Deployer', agent.deployer);
  add('Model / Ver', `${agent.model} @ ${agent.version}`);
  add('Auth Tx Types', agent.policy.txTypes.join(', '));
  add('Max Amount', '$' + agent.policy.maxAmount.toLocaleString());
  add('Issued', new Date().toISOString());
  return h('div', { class: 'vdc' }, kv);
}

export function txLogRow(tx, attestation) {
  const time = new Date(tx.timestamp).toISOString().slice(11, 19);
  const cls = attestation.authorized ? 'ok' : (attestation.riskFlags.includes('policy-violation') ? 'warn' : 'bad');
  const status = attestation.authorized ? 'AUTH' : 'BLOCK';
  const flagText = attestation.riskFlags.length ? '⚠ ' + attestation.riskFlags.join(',') : '';
  return h('div', { class: 'row' }, [
    h('span', { class: 't' }, time + ' '),
    h('span', { class: cls }, `[${status}] `),
    h('span', {}, `${tx.type.padEnd(14)} $${tx.amount.toLocaleString().padStart(10)} @ ${tx.counterparty.padEnd(12)} score=${attestation.trustScore ?? '---'}  ${flagText}`)
  ]);
}

export function banner(kind, title, body) {
  return h('div', { class: 'banner banner-' + kind }, [
    h('div', {}, [
      h('strong', {}, title),
      typeof body === 'string' ? document.createTextNode(body) : body
    ])
  ]);
}

export function modal(contents, { onClose } = {}) {
  const bg = h('div', { class: 'modal-bg' });
  const closeBtn = h('button', {
    class: 'modal-close', type: 'button',
    on: { click: () => { bg.remove(); onClose?.(); } }
  }, '×');
  const box = h('div', { class: 'modal' }, [closeBtn, contents]);
  bg.appendChild(box);
  bg.addEventListener('click', (e) => {
    if (e.target === bg) { bg.remove(); onClose?.(); }
  });
  document.body.appendChild(bg);
  return { close: () => { bg.remove(); onClose?.(); } };
}

export function fmtTime(t) {
  return new Date(t).toLocaleString();
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
