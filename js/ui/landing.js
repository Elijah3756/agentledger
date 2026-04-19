// landing.js — Landing page (hero + value proposition + links to demo / sandbox / about / report).

import { h, clear } from './components.js';

export function render(root) {
  clear(root);

  const hero = h('section', { class: 'hero' }, [
    h('img', { src: 'assets/seal.svg', alt: 'AgentLedger seal', class: 'seal' }),
    h('div', { class: 'eyebrow' }, 'Trust Infrastructure · Established 2026'),
    h('h1', {}, 'The Credit Bureau for AI Agents'),
    h('p', { class: 'lead' }, 'AgentLedger is the identity, reputation, and trust-scoring bureau for autonomous AI agents transacting in financial services. Think Experian for agents. Think Visa authorization, for the agentic economy.'),
    h('div', { class: 'cta-row' }, [
      h('a', { class: 'btn btn-primary', href: '#/demo' }, 'Enter Guided Demo →'),
      h('a', { class: 'btn btn-ghost', href: '#/sandbox' }, 'Open Sandbox'),
      h('a', { class: 'btn btn-ghost', href: '#/about' }, 'Architecture')
    ])
  ]);
  root.appendChild(hero);

  const container = h('section', { class: 'container' });

  // Problem section
  const problem = h('div', { class: 'panel' });
  problem.appendChild(h('h4', {}, 'The Gap'));
  problem.appendChild(h('h2', {}, 'The financial system\u2019s trust infrastructure was built for humans.'));
  problem.appendChild(h('p', {}, 'Humans transacting in finance are authenticated by SSN, EIN, KYC, biometrics. Their creditworthiness is scored by Experian, Equifax, TransUnion. Their authorization is enforced by EFTA, TILA, PSD2. Their misbehavior is adjudicated by decades of case law.'));
  problem.appendChild(h('p', {}, 'AI agents now show up to execute financial transactions. None of this infrastructure applies to them. Institutions face five unanswered questions on every agent-initiated transaction: which agent is this? who authorized it? what is its track record? has it been compromised? who is accountable?'));
  const stats = h('div', { class: 'stat-grid mt-2' }, [
    h('div', { class: 'stat' }, [h('div', { class: 'label' }, 'Agentic commerce by 2030'), h('div', { class: 'value' }, '$1T+'), h('div', { class: 'sub' }, 'US orchestrated revenue · McKinsey 2025')]),
    h('div', { class: 'stat' }, [h('div', { class: 'label' }, 'Finance teams using agents in 2026'), h('div', { class: 'value' }, '44%'), h('div', { class: 'sub' }, '+600% YoY · OneReach AI')]),
    h('div', { class: 'stat' }, [h('div', { class: 'label' }, 'Companies planning vs in production'), h('div', { class: 'value' }, '99% / 11%'), h('div', { class: 'sub' }, 'the trust gap · Neurons Lab 2026')]),
    h('div', { class: 'stat' }, [h('div', { class: 'label' }, 'Agentic AI spend by 2030'), h('div', { class: 'value' }, '$155B'), h('div', { class: 'sub' }, 'Bank of America / Fortune 2025')])
  ]);
  problem.appendChild(stats);
  container.appendChild(problem);

  // Solution section
  const solution = h('div', { class: 'panel panel-navy' });
  solution.appendChild(h('h4', {}, 'The Solution'));
  solution.appendChild(h('h2', {}, 'A neutral bureau for agent identity, reputation, and real-time attestation.'));
  const four = h('div', { class: 'stat-grid mt-2' });
  const feature = (title, body) => {
    const s = h('div', { class: 'stat', style: 'background: rgba(255,255,255,0.06); border-color: rgba(201,169,97,0.3); color: #F7F5EE;' });
    s.appendChild(h('div', { class: 'label', style: 'color: var(--gold);' }, title));
    s.appendChild(h('div', { class: 'sub', style: 'color: #E8E4D2; font-size: 0.88rem; margin-top: 0.4rem;' }, body));
    return s;
  };
  four.appendChild(feature('01 · Identity', 'W3C Verifiable Credentials anchored in ECDSA keypairs. Each agent gets a cryptographic DID, revocable network-wide in under one second.'));
  four.appendChild(feature('02 · Trust Score', 'A 300–900 "Agent FICO" built from four sub-scores: reliability, accuracy, compliance, security. Updated on every transaction.'));
  four.appendChild(feature('03 · Real-time Attestation', 'One sub-100ms API call answers: is this agent verified, authorized, and trustworthy — before the transaction is executed.'));
  four.appendChild(feature('04 · Anomaly & Revocation', 'Continuous behavioral monitoring flags drift consistent with compromise. Auto-revocation propagates across the network.'));
  solution.appendChild(four);
  container.appendChild(solution);

  // Three-row value row
  const value = h('div', { class: 'panel' });
  value.appendChild(h('h4', {}, 'Why This Matters'));
  const grid = h('div', { class: 'stat-grid' }, [
    h('div', { class: 'stat' }, [
      h('div', { class: 'label' }, 'For Banks'),
      h('div', { class: 'sub', style: 'font-size: 0.92rem; line-height: 1.55;' }, 'Accept agent-initiated transactions without bespoke trust negotiation. Single API, full audit trail, regulator-ready.')
    ]),
    h('div', { class: 'stat' }, [
      h('div', { class: 'label' }, 'For Fintechs'),
      h('div', { class: 'sub', style: 'font-size: 0.92rem; line-height: 1.55;' }, 'Ship agents faster. One credential accepted everywhere. Prove to counterparties that your agent is bounded, not rogue.')
    ]),
    h('div', { class: 'stat' }, [
      h('div', { class: 'label' }, 'For Regulators'),
      h('div', { class: 'sub', style: 'font-size: 0.92rem; line-height: 1.55;' }, 'A standardized "Know Your Agent" layer for the EFTA, TILA, and PSD2 gaps the CBA already flagged in January 2026.')
    ])
  ]);
  value.appendChild(grid);
  container.appendChild(value);

  // Links row
  const links = h('div', { class: 'panel text-center' });
  links.appendChild(h('h4', {}, 'Project Artifacts'));
  links.appendChild(h('p', {}, 'Built for MGT 8803 · NLP and GenAI in Finance at Georgia Tech, Spring 2026.'));
  links.appendChild(h('div', { class: 'cta-row mt-2' }, [
    h('a', { class: 'btn btn-primary', href: '#/demo' }, 'Guided Demo →'),
    h('a', { class: 'btn btn-ghost', href: '#/sandbox' }, 'Interactive Sandbox'),
    h('a', { class: 'btn btn-ghost', href: '#/about' }, 'Technical About'),
    h('a', { class: 'btn btn-ghost', href: 'https://github.com/elijah3756/agentledger', target: '_blank', rel: 'noopener' }, 'GitHub Repo ↗')
  ]));
  container.appendChild(links);

  root.appendChild(container);
}
