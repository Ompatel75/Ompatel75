// Generates assets/cp-cards.svg — cohesive 5-card Competitive Programming telemetry strip
// Reads live/cached stats from data/stats.json with clean fallbacks.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

const OUT_PATH = 'assets/cp-cards.svg';
const STATS_PATH = 'data/stats.json';

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function loadStats() {
  const defaults = {
    updatedAt: new Date().toISOString().slice(0, 10),
    codeforces: { handle: 'OmPatel75', rank: 'Expert', maxRating: 1640 },
    codechef: { handle: 'om_patel_007', rank: '3★' },
    leetcode: { handle: 'om_patel11', rank: 'Knight', rating: 2051 },
    atcoder: { handle: 'Om_patel07', rank: 'Cyan', rating: 1207 },
    totalSolved: '2000+',
  };

  if (!existsSync(STATS_PATH)) return defaults;
  try {
    const parsed = JSON.parse(readFileSync(STATS_PATH, 'utf8'));
    return {
      updatedAt: parsed.updatedAt || defaults.updatedAt,
      codeforces: { ...defaults.codeforces, ...(parsed.codeforces || {}) },
      codechef: { ...defaults.codechef, ...(parsed.codechef || {}) },
      leetcode: { ...defaults.leetcode, ...(parsed.leetcode || {}) },
      atcoder: { ...defaults.atcoder, ...(parsed.atcoder || {}) },
      totalSolved: parsed.totalSolved || defaults.totalSolved,
    };
  } catch {
    return defaults;
  }
}

export function generateCPCards(statsInput) {
  const s = statsInput || loadStats();

  const cards = [
    {
      platform: 'CODEFORCES',
      value: s.codeforces.rank,
      meta: `Max ~${s.codeforces.maxRating}`,
      handle: s.codeforces.handle,
      accent: '#22d3ee',
      subAccent: '#0891b2',
      delay: '0s',
    },
    {
      platform: 'CODECHEF',
      value: s.codechef.rank,
      meta: 'Competitive Rating',
      handle: s.codechef.handle,
      accent: '#a78bfa',
      subAccent: '#7c3aed',
      delay: '0.4s',
    },
    {
      platform: 'LEETCODE',
      value: s.leetcode.rank,
      meta: `Rating ${s.leetcode.rating}`,
      handle: s.leetcode.handle,
      accent: '#22d3ee',
      subAccent: '#0891b2',
      delay: '0.8s',
    },
    {
      platform: 'ATCODER',
      value: s.atcoder.rank,
      meta: s.atcoder.rating ? `Rating ${s.atcoder.rating}` : 'ABC / ARC',
      handle: s.atcoder.handle,
      accent: '#67e8f9',
      subAccent: '#0891b2',
      delay: '1.2s',
    },
    {
      platform: 'TOTAL SOLVED',
      value: s.totalSolved,
      meta: 'Across all judges',
      handle: 'CF · CC · LC · AC',
      accent: '#a78bfa',
      subAccent: '#22d3ee',
      delay: '1.6s',
      highlight: true,
    },
  ];

  const W = 1200;
  const H = 152;
  const gap = 16;
  const padX = 0;
  const cardW = (W - padX * 2 - gap * (cards.length - 1)) / cards.length;
  const cardH = 144;

  const cardsSvg = cards
    .map((c, idx) => {
      const x = padX + idx * (cardW + gap);
      const y = 4;
      const borderColor = c.highlight ? '#4c1d95' : '#2a3446';
      const fillId = c.highlight ? 'url(#highlightBg)' : '#0d1117';
      const topGrad = c.highlight ? 'url(#dualAccent)' : c.accent;
      return `
  <g transform="translate(${x.toFixed(1)}, ${y})">
    <rect width="${cardW.toFixed(1)}" height="${cardH}" rx="12" fill="${fillId}" stroke="${borderColor}" stroke-width="1.2"/>
    <rect x="14" y="0" width="${(cardW - 28).toFixed(1)}" height="3" rx="1.5" fill="${topGrad}">
      <animate attributeName="opacity" values="0.65;1;0.65" dur="3.6s" begin="${c.delay}" repeatCount="indefinite"/>
    </rect>
    <circle cx="${(cardW - 18).toFixed(1)}" cy="24" r="3" fill="${c.accent}">
      <animate attributeName="opacity" values="0.35;1;0.35" dur="2.6s" begin="${c.delay}" repeatCount="indefinite"/>
    </circle>
    <text x="18" y="28" fill="#64748b" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="10.5" font-weight="600" letter-spacing="1.2">${esc(c.platform)}</text>
    <text x="18" y="76" fill="${c.highlight ? '#22d3ee' : '#e6edf3'}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="31" font-weight="800" letter-spacing="-0.6">${esc(c.value)}</text>
    <text x="18" y="101" fill="${c.accent}" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="12" font-weight="600">${esc(c.meta)}</text>
    <line x1="18" y1="114" x2="${(cardW - 18).toFixed(1)}" y2="114" stroke="#1e293b" stroke-width="1"/>
    <text x="18" y="131" fill="#94a3b8" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="11">${esc(c.handle)}</text>
  </g>`;
    })
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Competitive Programming Ratings and Solved Count">
  <defs>
    <linearGradient id="highlightBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <linearGradient id="dualAccent" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#22d3ee"/>
      <stop offset="100%" stop-color="#a78bfa"/>
    </linearGradient>
  </defs>
  ${cardsSvg}
</svg>
`;

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, svg, 'utf8');
  console.log(`Generated ${OUT_PATH} (${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB)`);
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('generate-cp-cards.mjs')) {
  generateCPCards();
}
