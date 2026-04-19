// app.js — Entry point. Hash-based router (works on GitHub Pages with no rewrite rules).

import * as landing from './ui/landing.js';
import * as demo from './ui/demo.js';
import * as sandbox from './ui/sandbox.js';
import * as about from './ui/about.js';

const ROUTES = {
  '/': landing,
  '/demo': demo,
  '/sandbox': sandbox,
  '/about': about
};

function currentRoute() {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  return ROUTES[hash] ? hash : '/';
}

function clearNode(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function render() {
  const app = document.getElementById('app');
  if (!app) return;
  const route = currentRoute();
  highlightNav(route);
  try {
    ROUTES[route].render(app);
  } catch (err) {
    console.error('[agentledger] render failed', err);
    clearNode(app);
    const pre = document.createElement('pre');
    pre.style.margin = '2rem';
    pre.style.color = '#8B1A1A';
    pre.textContent = 'Rendering error: ' + (err.stack || err.message);
    app.appendChild(pre);
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function highlightNav(route) {
  const nav = document.getElementById('primaryNav');
  if (!nav) return;
  for (const a of nav.querySelectorAll('a[data-route]')) {
    if (a.getAttribute('data-route') === route) a.classList.add('active');
    else a.classList.remove('active');
  }
}

window.addEventListener('hashchange', render);
window.addEventListener('load', render);

if (document.readyState === 'complete' || document.readyState === 'interactive') {
  render();
}
