export const DIFFICULTIES = {
  Easy: { clues: 40, time: 15 * 60, errors: 6, xp: 20, rating: 10 },
  Medium: { clues: 32, time: 10 * 60, errors: 4, xp: 35, rating: 20 },
  Difficult: { clues: 26, time: 5 * 60, errors: 2, xp: 60, rating: 35 }
};
export const MAX_HINTS = 3;
export const rowOf = (i) => Math.floor(i / 9);
export const colOf = (i) => i % 9;
export const boxOf = (i) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);
export const sees = (a, b) => a !== b && (rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b));
export const formatTime = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
}
function shuffled(items, random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function candidateMask(grid, idx) {
  const r = rowOf(idx), c = colOf(idx); let used = 0;
  for (let i = 0; i < 9; i++) { used |= 1 << grid[r * 9 + i]; used |= 1 << grid[i * 9 + c]; }
  const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) used |= 1 << grid[(br + y) * 9 + bc + x];
  return (~used) & 0x3fe;
}
function fillGrid(grid, random) {
  let best = -1, mask = 0, count = 10;
  for (let i = 0; i < 81; i++) if (!grid[i]) { const m = candidateMask(grid, i), n = bitCount(m); if (!n) return false; if (n < count) { best = i; mask = m; count = n; if (n === 1) break; } }
  if (best < 0) return true;
  const digits = shuffled(Array.from({ length: 9 }, (_, i) => i + 1).filter((d) => mask & (1 << d)), random);
  for (const d of digits) { grid[best] = d; if (fillGrid(grid, random)) return true; }
  grid[best] = 0; return false;
}
function bitCount(n) { let c = 0; while (n) { n &= n - 1; c++; } return c; }
export function countSolutions(input, limit = 2, nodeBudget = 1000000, state = { nodes: 0 }) {
  if (++state.nodes > nodeBudget) return limit;
  const grid = [...input]; let best = -1, mask = 0, count = 10;
  for (let i = 0; i < 81; i++) if (!grid[i]) { const m = candidateMask(grid, i), n = bitCount(m); if (!n) return 0; if (n < count) { best = i; mask = m; count = n; if (n === 1) break; } }
  if (best < 0) return 1;
  let total = 0;
  for (let d = 1; d <= 9; d++) if (mask & (1 << d)) { grid[best] = d; total += countSolutions(grid, limit - total, nodeBudget, state); if (total >= limit) return total; }
  return total;
}
export function generatePuzzle(difficulty = 'Easy', seed = null) {
  const random = seed == null ? Math.random : seededRandom(seed);
  const solution = Array(81).fill(0);
  fillGrid(solution, random);
  const puzzle = [...solution]; let clues = 81;
  for (const pos of shuffled(Array.from({ length: 81 }, (_, i) => i), random)) {
    if (clues <= DIFFICULTIES[difficulty].clues) break;
    const keep = puzzle[pos]; puzzle[pos] = 0;
    if (countSolutions(puzzle, 2) !== 1) puzzle[pos] = keep; else clues--;
  }
  return { puzzle, solution };
}
export function isValidGame(g) {
  if (!g || !['Easy', 'Medium', 'Difficult'].includes(g.difficulty) || typeof g.daily !== 'boolean') return false;
  if (!['puzzle', 'solution', 'values', 'notes'].every((k) => Array.isArray(g[k]) && g[k].length === 81 && g[k].every((v) => Number.isInteger(v) && v >= 0 && v <= (k === 'notes' ? 1022 : 9)))) return false;
  if (!Number.isSafeInteger(g.id) || !Number.isInteger(g.elapsed) || g.elapsed < 0 || g.elapsed > 2592000 || !Number.isInteger(g.errors) || g.errors < 0 || g.errors > 1000 || !Number.isInteger(g.hintsLeft) || g.hintsLeft < 0 || g.hintsLeft > MAX_HINTS) return false;
  if (typeof g.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(g.date)) return false;
  if (!g.puzzle.every((v, i) => v === 0 || (g.values[i] === v && g.solution[i] === v))) return false;
  if (!g.solution.every((v) => v >= 1 && v <= 9)) return false;
  for (let r = 0; r < 9; r++) if (new Set(g.solution.slice(r * 9, r * 9 + 9)).size !== 9) return false;
  for (let c = 0; c < 9; c++) if (new Set(Array.from({length:9}, (_,r) => g.solution[r*9+c])).size !== 9) return false;
  for (let br = 0; br < 3; br++) for (let bc = 0; bc < 3; bc++) { const vals=[]; for (let r=0;r<3;r++) for (let c=0;c<3;c++) vals.push(g.solution[(br*3+r)*9+bc*3+c]); if (new Set(vals).size !== 9) return false; }
  return countSolutions(g.puzzle, 2, 250000) === 1;
}
export function makeGame(difficulty, daily = false) {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const actual = daily ? 'Medium' : difficulty;
  const seed = daily ? [...date].reduce((a, ch) => ((a * 31 + ch.charCodeAt(0)) | 0), 7) : null;
  const { puzzle, solution } = generatePuzzle(actual, seed);
  return { id: Date.now(), puzzle, solution, values: [...puzzle], notes: Array(81).fill(0), difficulty: actual, daily, elapsed: 0, errors: 0, hintsLeft: MAX_HINTS, date };
}
export function levelInfo(totalXp) {
  let level = 1, rest = Math.max(0, totalXp);
  while (rest >= 50 * level) { rest -= 50 * level; level++; }
  return { level, into: rest, need: 50 * level };
}
export function achievements(stats) {
  return [
    ['First win', 'Solve any puzzle', stats.solved >= 1],
    ['Getting hooked', 'Solve 10 puzzles', stats.solved >= 10],
    ['On a roll', 'Reach a 3-day daily streak', stats.streak >= 3],
    ['Week warrior', 'Reach a 7-day daily streak', stats.streak >= 7],
    ['Medium rare', 'Solve a Medium puzzle', stats.best[1] >= 0],
    ['Fearless', 'Solve a Difficult puzzle', stats.best[2] >= 0],
    ['Speed demon', 'Finish a puzzle in under 3 minutes', stats.best.some((v) => v >= 0 && v < 180)],
    ['Flawless', 'Win without a single mistake', stats.flawless >= 1],
    ['Level 5', 'Reach player level 5', levelInfo(stats.xp).level >= 5]
  ].map(([title, desc, unlocked]) => ({ title, desc, unlocked }));
}
