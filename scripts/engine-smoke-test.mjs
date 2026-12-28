import assert from 'node:assert/strict';
import { DIFFICULTIES, countSolutions, generatePuzzle, isValidGame, makeGame } from '../src/engine.js';

for (const [difficulty, config] of Object.entries(DIFFICULTIES)) {
  const { puzzle, solution } = generatePuzzle(difficulty, 20261228);
  assert.equal(puzzle.length, 81, `${difficulty}: puzzle has 81 cells`);
  assert.equal(solution.length, 81, `${difficulty}: solution has 81 cells`);
  assert.equal(puzzle.filter(Boolean).length, config.clues, `${difficulty}: expected clue count`);
  assert.equal(countSolutions(puzzle, 2), 1, `${difficulty}: puzzle must have one solution`);
  assert.ok(puzzle.every((v, i) => v === 0 || v === solution[i]), `${difficulty}: clues match solution`);
}

const dailyA = makeGame('Medium', true);
const dailyB = makeGame('Medium', true);
assert.deepEqual(dailyA.puzzle, dailyB.puzzle, 'daily puzzle must be stable for the local date');
assert.equal(isValidGame(dailyA), true, 'freshly generated game validates');
const invalid = { ...dailyA, values: [1, 2, 3] };
assert.equal(isValidGame(invalid), false, 'malformed saved game is rejected');
console.log('Sudoku engine smoke tests passed: 3 difficulty levels, unique solutions, daily seed and save validation.');
