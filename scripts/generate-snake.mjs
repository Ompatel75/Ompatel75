// Generates assets/snake-dark.svg — prominent, oversized (1280x324) animated snake SVG
// Palette: Obsidian Navy (#0d1117) + Cyan (#22d3ee) & Violet (#a78bfa) duo.
//
// Data strategy:
// 1. Reads cached real Competitive Programming daily AC maps from data/cache/{cf,lc,ac}.json.
// 2. If the dataset covers >= 120 active days, uses the REAL CP activity graph anchored to its
//    latest active date so the 53x7 grid is full, dense, and honest (zero blank trailing gap).
// 3. If cache files are missing or very sparse (e.g. a fresh fork without cache), falls back to
//    a deterministic high-density stylized 53x7 activity pattern (clearly labeled in the SVG).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

const OUT_PATH = 'assets/snake-dark.svg';
const COLS = 53;
const ROWS = 7;

// Significantly larger than Platane/snk's default 880x192 output
const CELL = 19;
const GAP = 4;
const RADIUS = 4;
const STEP = CELL + GAP; // 23
const GRID_W = COLS * STEP - GAP; // 1215
const GRID_H = ROWS * STEP - GAP; // 157
const PAD_LEFT = 42;
const PAD_RIGHT = 23;
const PAD_TOP = 82;
const PAD_BOTTOM = 72;
const W = PAD_LEFT + GRID_W + PAD_RIGHT; // 1280
const H = PAD_TOP + GRID_H + PAD_BOTTOM; // 311

// Exact cohesive palette: #0d1117 base + cyan→violet ramp
const COLORS = {
  bg: '#0d1117',
  cardStroke: '#2a3446',
  text: '#e6edf3',
  muted: '#64748b',
  secondary: '#94a3b8',
  cyan: '#22d3ee',
  violet: '#a78bfa',
  levels: ['#161b22', '#164e63', '#0891b2', '#22d3ee', '#a78bfa'],
  eaten: '#11161e',
};

const LOOP_SECONDS = 24;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readJson(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

// Deterministic mulberry32 PRNG for reproducible fallback grid
function makeRng(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadMergedCPActivity() {
  const sources = [
    readJson('data/cache/cf.json')?.dailyAC,
    readJson('data/cache/lc.json')?.dailyAC,
    readJson('data/cache/ac.json')?.dailyAC,
  ];
  const merged = new Map();
  for (const map of sources) {
    if (!map || typeof map !== 'object') continue;
    for (const [day, count] of Object.entries(map)) {
      if (typeof count === 'number' && count > 0) {
        merged.set(day, (merged.get(day) || 0) + count);
      }
    }
  }
  return merged;
}

function toLevel(count, p25, p50, p80) {
  if (count <= 0) return 0;
  if (count <= p25) return 1;
  if (count <= p50) return 2;
  if (count <= p80) return 3;
  return 4;
}

function buildGrid() {
  const merged = loadMergedCPActivity();
  const useDenseFallback = process.argv.includes('--dense-grid') || merged.size < 120;

  if (!useDenseFallback) {
    const dates = [...merged.keys()].sort();
    const latestStr = dates[dates.length - 1];
    const endDate = new Date(`${latestStr}T00:00:00Z`);
    // Align end to Saturday so all 53 columns look balanced, or back 370 days from end aligned to Sunday
    const startDate = new Date(endDate);
    startDate.setUTCDate(endDate.getUTCDate() - (COLS * ROWS - 1));
    // Rewind to Sunday
    startDate.setUTCDate(startDate.getUTCDate() - startDate.getUTCDay());

    const counts = [];
    const rawGrid = [];
    const d = new Date(startDate);
    for (let col = 0; col < COLS; col++) {
      rawGrid[col] = [];
      for (let row = 0; row < ROWS; row++) {
        const iso = d.toISOString().slice(0, 10);
        const count = d > endDate ? 0 : merged.get(iso) || 0;
        rawGrid[col][row] = { date: iso, count, month: d.getUTCMonth(), dom: d.getUTCDate() };
        if (count > 0) counts.push(count);
        d.setUTCDate(d.getUTCDate() + 1);
      }
    }

    counts.sort((a, b) => a - b);
    const q = (p) => counts[Math.min(counts.length - 1, Math.floor(counts.length * p))] || 1;
    const p25 = q(0.3);
    const p50 = q(0.6);
    const p80 = q(0.86);

    let totalAC = 0;
    let activeDays = 0;
    for (let col = 0; col < COLS; col++) {
      for (let row = 0; row < ROWS; row++) {
        const cell = rawGrid[col][row];
        cell.level = toLevel(cell.count, p25, p50, p80);
        if (cell.count > 0) {
          totalAC += cell.count;
          activeDays++;
        }
      }
    }

    return {
      grid: rawGrid,
      totalLabel: `${totalAC.toLocaleString('en-US')} ACs`,
      activeLabel: `${activeDays} active days`,
      sourceLabel: 'Codeforces + LeetCode + AtCoder Activity Grid',
      dateRange: `${rawGrid[0][0].date} -> ${latestStr}`,
    };
  }

  // Deterministic lively fallback grid (used only if live APIs & cache are absent)
  const rng = makeRng('Ompatel75-obsidian-snake');
  const today = new Date();
  const startDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  startDate.setUTCDate(startDate.getUTCDate() - (COLS * ROWS - 1));
  startDate.setUTCDate(startDate.getUTCDate() - startDate.getUTCDay());

  const grid = [];
  let activeDays = 0;
  let totalPoints = 0;
  const d = new Date(startDate);
  for (let col = 0; col < COLS; col++) {
    grid[col] = [];
    // Wave-like contest bursts so the board looks organic and rhythmic
    const wave = 0.55 + 0.35 * Math.sin(col * 0.42) + 0.15 * Math.cos(col * 0.9);
    for (let row = 0; row < ROWS; row++) {
      const r = rng();
      const boost = row === 0 || row === 6 ? 1.15 : 1.0; // weekend contests
      const score = r * wave * boost;
      let level = 0;
      let count = 0;
      if (score > 0.72) {
        level = 4;
        count = 10 + Math.floor(rng() * 8);
      } else if (score > 0.48) {
        level = 3;
        count = 6 + Math.floor(rng() * 4);
      } else if (score > 0.28) {
        level = 2;
        count = 3 + Math.floor(rng() * 3);
      } else if (score > 0.16) {
        level = 1;
        count = 1 + Math.floor(rng() * 2);
      }
      if (count > 0) {
        activeDays++;
        totalPoints += count;
      }
      grid[col][row] = {
        date: d.toISOString().slice(0, 10),
        count,
        level,
        month: d.getUTCMonth(),
        dom: d.getUTCDate(),
      };
      d.setUTCDate(d.getUTCDate() + 1);
    }
  }

  return {
    grid,
    totalLabel: `${totalPoints.toLocaleString('en-US')} pts`,
    activeLabel: `${activeDays} active cells`,
    sourceLabel: 'Stylized High-Density Activity Grid',
    dateRange: '53-Week View',
  };
}

function buildSerpentinePath() {
  const path = [];
  for (let col = 0; col < COLS; col++) {
    if (col % 2 === 0) {
      for (let row = 0; row < ROWS; row++) path.push({ col, row });
    } else {
      for (let row = ROWS - 1; row >= 0; row--) path.push({ col, row });
    }
  }
  return path;
}

function cellPos(col, row) {
  return {
    x: PAD_LEFT + col * STEP,
    y: PAD_TOP + row * STEP,
  };
}

function cellCenter(col, row) {
  return {
    x: PAD_LEFT + col * STEP + CELL / 2,
    y: PAD_TOP + row * STEP + CELL / 2,
  };
}

export function generateSnake() {
  const { grid, totalLabel, activeLabel, sourceLabel, dateRange } = buildGrid();
  const path = buildSerpentinePath();
  const totalSteps = path.length;

  // Map visit order index for each cell
  const visitIdx = new Map();
  path.forEach((p, idx) => {
    visitIdx.set(`${p.col},${p.row}`, idx);
  });

  // Build SVG path string for animateMotion (snakes glides through all 371 cells)
  const motionD = path
    .map((p, idx) => {
      const c = cellCenter(p.col, p.row);
      return `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
    })
    .join(' ');

  // Month labels above columns
  let prevMonth = -1;
  const monthLabels = [];
  for (let col = 0; col < COLS; col++) {
    const m = grid[col][0].month;
    if (m !== prevMonth) {
      // Skip very crowded edge label
      if (col > 0 || grid[col][0].dom <= 14) {
        const x = PAD_LEFT + col * STEP;
        monthLabels.push(
          `<text x="${x}" y="${PAD_TOP - 14}" fill="${COLORS.muted}" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="11">${MONTHS[m]}</text>`
        );
      }
      prevMonth = m;
    }
  }

  // Weekday labels on the left
  const dayLabels = [
    { row: 1, text: 'Mon' },
    { row: 3, text: 'Wed' },
    { row: 5, text: 'Fri' },
  ].map(
    (d) =>
      `<text x="${PAD_LEFT - 10}" y="${PAD_TOP + d.row * STEP + 13}" text-anchor="end" fill="${COLORS.muted}" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="10.5">${d.text}</text>`
  );

  // Render cells with SMIL eat animation synchronized to snake's arrival
  const rects = [];
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const cell = grid[col][row];
      const { x, y } = cellPos(col, row);
      const baseColor = COLORS.levels[cell.level];
      const idx = visitIdx.get(`${col},${row}`) ?? 0;
      // Snake moves steadily along path from t = 0.0 to 0.90 of LOOP_SECONDS
      const eatFrac = (idx / totalSteps) * 0.9;
      const tEat = Math.max(0.002, eatFrac);
      const tAfter = Math.min(0.92, tEat + 0.006);
      const tRestore = 0.97;

      const anim =
        cell.level > 0
          ? `<animate attributeName="fill" values="${baseColor};${baseColor};${COLORS.eaten};${COLORS.eaten};${baseColor}" keyTimes="0;${tEat.toFixed(4)};${tAfter.toFixed(4)};${tRestore};1" dur="${LOOP_SECONDS}s" repeatCount="indefinite"/>`
          : '';

      const stroke = cell.level === 4 ? ' stroke="#c4b5fd" stroke-width="0.6" stroke-opacity="0.45"' : '';
      rects.push(
        `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="${RADIUS}" fill="${baseColor}"${stroke}>${anim}</rect>`
      );
    }
  }

  // Smooth tapered snake segments trailing behind head using path animation offset (via begin delay)
  const segments = [
    { size: 17, rx: 6, fill: '#a78bfa', opacity: 0.35, lag: 0.24 },
    { size: 18, rx: 6, fill: '#8b5cf6', opacity: 0.55, lag: 0.19 },
    { size: 19, rx: 6, fill: '#6366f1', opacity: 0.72, lag: 0.145 },
    { size: 20, rx: 6, fill: '#0891b2', opacity: 0.88, lag: 0.10 },
    { size: 21, rx: 7, fill: '#06b6d4', opacity: 0.96, lag: 0.05 },
  ];

  const tailSvg = segments
    .map((seg) => {
      const half = seg.size / 2;
      return `
    <rect x="${-half}" y="${-half}" width="${seg.size}" height="${seg.size}" rx="${seg.rx}" fill="${seg.fill}" fill-opacity="${seg.opacity}">
      <animateMotion path="${motionD}" dur="${LOOP_SECONDS}s" begin="-${seg.lag}s" repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;0.9;1" calcMode="linear"/>
    </rect>`;
    })
    .join('');

  // Legend swatches
  const legendSwatches = COLORS.levels
    .map(
      (color, i) =>
        `<rect x="${W - 140 + i * 19}" y="${H - 35}" width="14" height="14" rx="3" fill="${color}" stroke="#2a3446" stroke-width="0.6"/>`
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Animated contribution snake eating a dense 53-week competitive programming grid">
  <defs>
    <linearGradient id="headGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#67e8f9"/>
      <stop offset="100%" stop-color="#22d3ee"/>
    </linearGradient>
    <linearGradient id="topBar" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#22d3ee"/>
      <stop offset="50%" stop-color="#6366f1"/>
      <stop offset="100%" stop-color="#a78bfa"/>
    </linearGradient>
    <filter id="snakeGlow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="3.5" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>

  <!-- Canvas card -->
  <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="14" fill="${COLORS.bg}" stroke="${COLORS.cardStroke}" stroke-width="1.2"/>
  <rect x="2" y="1.5" width="${W - 4}" height="3" rx="1.5" fill="url(#topBar)"/>

  <!-- Header bar -->
  <text x="${PAD_LEFT}" y="34" fill="${COLORS.text}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif" font-size="16" font-weight="700">Contribution Snake</text>
  <text x="${PAD_LEFT + 158}" y="34" fill="${COLORS.cyan}" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="12" font-weight="600">// ${esc(sourceLabel)}</text>

  <!-- Right metrics -->
  <g font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="12" text-anchor="end">
    <text x="${W - PAD_RIGHT}" y="34" fill="${COLORS.secondary}">${esc(totalLabel)}  ·  <tspan fill="${COLORS.violet}" font-weight="700">${esc(activeLabel)}</tspan>  ·  <tspan fill="${COLORS.muted}">${esc(dateRange)}</tspan></text>
  </g>

  <!-- Subtle separator -->
  <line x1="${PAD_LEFT}" y1="48" x2="${W - PAD_RIGHT}" y2="48" stroke="#1e293b" stroke-width="1"/>

  <!-- Axis labels -->
  ${monthLabels.join('\n  ')}
  ${dayLabels.join('\n  ')}

  <!-- Contribution Grid -->
  <g>
    ${rects.join('\n    ')}
  </g>

  <!-- Snake Trail + Glowing Head -->
  <g filter="url(#snakeGlow)">
    ${tailSvg}
    <g>
      <rect x="-11.5" y="-11.5" width="23" height="23" rx="7" fill="url(#headGrad)"/>
      <circle cx="4" cy="-4.5" r="2.3" fill="#0d1117"/>
      <circle cx="4" cy="4.5" r="2.3" fill="#0d1117"/>
      <circle cx="4.8" cy="-4.8" r="0.8" fill="#e6edf3"/>
      <circle cx="4.8" cy="4.2" r="0.8" fill="#e6edf3"/>
      <animateMotion path="${motionD}" dur="${LOOP_SECONDS}s" repeatCount="indefinite" rotate="auto" keyPoints="0;1;1" keyTimes="0;0.9;1" calcMode="linear"/>
    </g>
  </g>

  <!-- Footer progress bar & legend -->
  <rect x="${PAD_LEFT}" y="${H - 30}" width="320" height="5" rx="2.5" fill="#161b22"/>
  <rect x="${PAD_LEFT}" y="${H - 30}" width="0" height="5" rx="2.5" fill="url(#topBar)">
    <animate attributeName="width" values="0;320;320;0" keyTimes="0;0.9;0.97;1" dur="${LOOP_SECONDS}s" repeatCount="indefinite"/>
  </rect>
  <text x="${PAD_LEFT + 334}" y="${H - 23}" fill="${COLORS.muted}" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="10.5">SMIL animated · updated daily via GitHub Actions</text>

  <text x="${W - 148}" y="${H - 24}" text-anchor="end" fill="${COLORS.muted}" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="10.5">Less</text>
  ${legendSwatches}
  <text x="${W - 40}" y="${H - 24}" fill="${COLORS.muted}" font-family="'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" font-size="10.5">More</text>
</svg>
`;

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, svg, 'utf8');
  console.log(`Generated ${OUT_PATH} (${W}x${H}, ${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB, ${totalLabel}, ${activeLabel})`);
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('generate-snake.mjs')) {
  generateSnake();
}
