# Sudoku Master PWA

A React + JavaScript Progressive Web App migration of the Android Sudoku Master project.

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

## Local-only data
No account is created. Data stays in IndexedDB in the current browser profile on this device. Export a backup before clearing browser data or moving to another device.

## Deployment
Build with `npm run build`, then deploy the contents of `dist/` to a static host with HTTPS. Netlify-compatible headers/redirects and a Vercel configuration are included. Check the host's security-header report after deployment. The final domain is not yet known, so a domain-specific sitemap is intentionally not fabricated; create it after choosing the production URL.

## Service worker updates
`public/sw.js` uses a versioned cache. Increment `CACHE_VERSION` for a new release. The active worker deletes older `sudoku-master-*` caches and claims clients. `sw.js` and the manifest should not be cached as immutable assets.

## Fonts
The original font files were copied from the Android archive. The archive README states they are SIL Open Font License fonts, but the archive did not include a separate font license file. Verify the font license/attribution requirements before public redistribution.


## Optional accounts and cloud progress (Supabase)

1. Copy `.env.example` to `.env.local` in the project root.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using your Supabase project values.
3. In Supabase SQL Editor, run the complete script in `supabase/schema.sql`.
4. In Supabase Authentication settings, enable Email. Configure Google provider credentials before using Google sign-in.
5. Add your local development URL (`http://localhost:5173`) to Supabase Authentication URL Configuration and redirect allowlist.
6. Run `npm install`, `npm run dev`.

Guest play remains available. Signed-in progress is stored in a user-owned `player_progress` row protected by RLS. The first sign-in transfers local guest progress when no cloud record exists. If a cloud record already exists, the first sync combines progress counters conservatively (higher totals and best times), keeps this device's active puzzle when present, and preserves this device's settings. If switching from a previously used account on the same browser, the other account's cloud progress is restored instead of being uploaded. This is a simple first sync policy, not a full simultaneous-edit conflict-resolution system; simultaneous play on two devices can still be last-write-wins for the active puzzle.

Create `.env.local` locally; do not commit it. Never put a Supabase secret/service-role key or Google client secret in frontend variables.
