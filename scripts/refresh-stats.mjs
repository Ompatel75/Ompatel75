// Fetches live Codeforces, LeetCode, and AtCoder metrics using built-in Node 20 fetch.
// Falls back cleanly to data/cache/*.json when any API is unavailable or rate-limited.
// Updates data/stats.json and regenerates assets/cp-cards.svg (+ optionally assets/snake-dark.svg).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { generateCPCards, loadStats } from './generate-cp-cards.mjs';
import { generateSnake } from './generate-snake.mjs';

const CF_HANDLE = process.env.CF_HANDLE || 'OmPatel75';
const LC_HANDLE = process.env.LC_HANDLE || 'om_patel11';
const AC_HANDLE = process.env.AC_HANDLE || 'Om_patel07';
const CC_HANDLE = process.env.CC_HANDLE || 'om_patel_007';

const CACHE_DIR = 'data/cache';
mkdirSync(CACHE_DIR, { recursive: true });

function readJson(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(path, data) {
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function titleCase(str) {
  if (!str) return '';
  return str
    .split(/[\s_-]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function atcoderColorName(rating) {
  if (rating >= 2800) return 'Red';
  if (rating >= 2400) return 'Orange';
  if (rating >= 2000) return 'Yellow';
  if (rating >= 1600) return 'Blue';
  if (rating >= 1200) return 'Cyan';
  if (rating >= 800) return 'Green';
  if (rating >= 400) return 'Brown';
  return 'Gray';
}

async function fetchCodeforces() {
  const cachePath = `${CACHE_DIR}/cf.json`;
  try {
    const [infoRes, statusRes] = await Promise.all([
      fetch(`https://codeforces.com/api/user.info?handles=${encodeURIComponent(CF_HANDLE)}`),
      fetch(`https://codeforces.com/api/user.status?handle=${encodeURIComponent(CF_HANDLE)}&from=1&count=10000`),
    ]);
    if (!infoRes.ok || !statusRes.ok) throw new Error(`CF HTTP ${infoRes.status}/${statusRes.status}`);
    const infoJson = await infoRes.json();
    const statusJson = await statusRes.json();
    if (infoJson.status !== 'OK' || statusJson.status !== 'OK') {
      throw new Error('CF API returned non-OK status');
    }

    const user = infoJson.result[0];
    const solved = new Set();
    const dailyAC = {};
    for (const sub of statusJson.result) {
      if (sub.verdict !== 'OK') continue;
      if (sub.problem) {
        solved.add(`${sub.problem.contestId || ''}-${sub.problem.index || sub.problem.name}`);
      }
      const day = new Date(sub.creationTimeSeconds * 1000).toISOString().slice(0, 10);
      dailyAC[day] = (dailyAC[day] || 0) + 1;
    }

    const payload = {
      fetchedAt: new Date().toISOString(),
      handle: user.handle || CF_HANDLE,
      rating: user.rating ?? 0,
      maxRating: user.maxRating ?? user.rating ?? 1640,
      rank: user.rank || 'unrated',
      maxRank: user.maxRank || 'expert',
      solvedCount: solved.size,
      dailyAC,
    };
    writeJson(cachePath, payload);
    console.log(`CF updated: ${payload.handle} max=${payload.maxRating} solved=${payload.solvedCount}`);
    return payload;
  } catch (err) {
    console.warn(`CF fetch failed (${err.message}) — keeping cached data.`);
    return readJson(cachePath);
  }
}

async function fetchLeetCode() {
  const cachePath = `${CACHE_DIR}/lc.json`;
  const query = `
    query getUserProfile($username: String!) {
      matchedUser(username: $username) {
        submitStats { acSubmissionNum { difficulty count } }
        userCalendar { submissionCalendar }
      }
      userContestRanking(username: $username) {
        rating
        badge { name }
      }
    }
  `;
  try {
    const res = await fetch('https://leetcode.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Ompatel75-profile-bot',
      },
      body: JSON.stringify({ query, variables: { username: LC_HANDLE } }),
    });
    if (!res.ok) throw new Error(`LC HTTP ${res.status}`);
    const json = await res.json();
    const user = json?.data?.matchedUser;
    if (!user) throw new Error('LC user not found');

    const total =
      user.submitStats?.acSubmissionNum?.find((x) => x.difficulty === 'All')?.count || 0;
    const rawCal = user.userCalendar?.submissionCalendar
      ? JSON.parse(user.userCalendar.submissionCalendar)
      : {};
    const dailyAC = {};
    for (const [ts, count] of Object.entries(rawCal)) {
      const day = new Date(Number(ts) * 1000).toISOString().slice(0, 10);
      dailyAC[day] = (dailyAC[day] || 0) + Number(count);
    }

    const ranking = json?.data?.userContestRanking;
    const prev = readJson(cachePath);
    const payload = {
      fetchedAt: new Date().toISOString(),
      handle: LC_HANDLE,
      totalSolved: total,
      rating: ranking?.rating ? Math.round(ranking.rating) : prev?.rating || 2051,
      badge: ranking?.badge?.name || prev?.badge || 'Knight',
      dailyAC,
    };
    writeJson(cachePath, payload);
    console.log(`LC updated: ${payload.handle} rating=${payload.rating} solved=${payload.totalSolved}`);
    return payload;
  } catch (err) {
    console.warn(`LC fetch failed (${err.message}) — keeping cached data.`);
    return readJson(cachePath);
  }
}

async function fetchAtCoder() {
  const cachePath = `${CACHE_DIR}/ac.json`;
  try {
    const fromSec = Math.floor(Date.now() / 1000) - 365 * 86400;
    const [histRes, subRes] = await Promise.all([
      fetch(`https://atcoder.jp/users/${encodeURIComponent(AC_HANDLE)}/history/json`),
      fetch(`https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(AC_HANDLE)}&from_second=${fromSec}`),
    ]);

    const prev = readJson(cachePath);
    let rating = prev?.rating || 1207;
    if (histRes.ok) {
      const hist = await histRes.json();
      if (Array.isArray(hist) && hist.length > 0) {
        const rated = hist.filter((c) => c.IsRated);
        if (rated.length > 0) {
          rating = Math.max(...rated.map((c) => c.NewRating));
        }
      }
    }

    const dailyAC = prev?.dailyAC || {};
    let solvedCount = prev?.solvedCount || 0;
    if (subRes.ok) {
      const subs = await subRes.json();
      if (Array.isArray(subs)) {
        const fresh = {};
        const solvedSet = new Set();
        for (const s of subs) {
          if (s.result !== 'AC') continue;
          solvedSet.add(s.problem_id);
          const day = new Date(s.epoch_second * 1000).toISOString().slice(0, 10);
          fresh[day] = (fresh[day] || 0) + 1;
        }
        Object.assign(dailyAC, fresh);
        solvedCount = solvedSet.size;
      }
    }

    const payload = {
      fetchedAt: new Date().toISOString(),
      handle: AC_HANDLE,
      rating,
      rank: atcoderColorName(rating),
      solvedCount,
      dailyAC,
    };
    writeJson(cachePath, payload);
    console.log(`AC updated: ${payload.handle} rating=${payload.rating} (${payload.rank})`);
    return payload;
  } catch (err) {
    console.warn(`AC fetch failed (${err.message}) — keeping cached data.`);
    return readJson(cachePath);
  }
}

async function main() {
  const skipFetch = process.argv.includes('--no-fetch');
  const buildSnake = process.argv.includes('--with-snake');

  let cf = readJson(`${CACHE_DIR}/cf.json`);
  let lc = readJson(`${CACHE_DIR}/lc.json`);
  let ac = readJson(`${CACHE_DIR}/ac.json`);

  if (!skipFetch) {
    [cf, lc, ac] = await Promise.all([fetchCodeforces(), fetchLeetCode(), fetchAtCoder()]);
  }

  const prev = loadStats();
  const next = {
    updatedAt: new Date().toISOString().slice(0, 10),
    codeforces: {
      handle: CF_HANDLE,
      rank: cf?.maxRank ? titleCase(cf.maxRank) : prev.codeforces.rank,
      maxRating: cf?.maxRating ? Math.max(cf.maxRating, 1640) : prev.codeforces.maxRating,
    },
    codechef: {
      handle: CC_HANDLE,
      rank: '3★',
    },
    leetcode: {
      handle: LC_HANDLE,
      rank: lc?.badge || prev.leetcode.rank,
      rating: lc?.rating || prev.leetcode.rating,
    },
    atcoder: {
      handle: AC_HANDLE,
      rank: ac?.rating ? atcoderColorName(ac.rating) : prev.atcoder.rank,
      rating: ac?.rating || prev.atcoder.rating,
    },
    totalSolved: '2000+',
  };

  writeJson('data/stats.json', next);
  generateCPCards(next);
  if (buildSnake) {
    generateSnake();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
