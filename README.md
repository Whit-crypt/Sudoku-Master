# Sudoku Master 

## Requirements
- Node.js 20.19+ or 22.12+ (Node 22.12+ recommended)
- npm

## Run locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite. To test the production build:
```bash
npm run build
npm run preview
npm run test:engine
```
The production build is written to `dist/`. The Vite development server uses its localhost default; do not expose it to an untrusted network.

## Main features ported
- Sudoku puzzle generation with a uniqueness check; Easy / Medium / Difficult clue targets.
- Daily seeded challenge, notes, erase, multi-step undo, three hints, error limits, timers, pause and resume.
- XP, solver rating, daily goal and streak, best times, flawless wins, and nine achievements.
- Intro, nine-part rules guide, player name, settings, theme modes, four palettes, stats and achievements.
- Browser audio feedback and a lightweight generated ambient layer.
- IndexedDB persistence, JSON backup export/import, offline app shell, install manifest and service worker.

