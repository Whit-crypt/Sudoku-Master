# Sudoku Master — PWA Product Brief (Migration baseline)

## Product goal
Turn the existing standalone Android Sudoku game into an installable, responsive, offline-capable web app while retaining its playful neo-brutalist card layout, warm backgrounds, custom fonts, Sudoku rules, progression and audio feedback.

## Target experience
A single-player puzzle game for mobile and desktop. No account or internet connection is required for normal play after the app shell has been loaded once. The user owns their local progress and can export/import a JSON backup.

## Functional scope
- Game: unique-solution puzzle generation; Easy (40 clues), Medium (32), Difficult (26); daily Medium puzzle; cell selection; pencil notes; erase; undo; three hints; error counter; configurable mistake limit; countdown/time tracking; pause; win/time-up/out-of-lives states.
- Progress: started/solved counts, win rate, best times, XP and levels, solver rating, daily goal/streak, flawless count and nine achievements.
- UI: first-run intro, menu, game, rules guide, profile/stats, achievements, settings, pause and result dialogs.
- Preferences: player name, palette, system/light/dark appearance, music/sound/vibration, timer, mistake limit, daily goal and music style.
- PWA: manifest, icons, install prompt where supported, offline fallback, same-origin service worker and versioned cache cleanup.
- Data: IndexedDB for settings, stats, intro state and saved game; JSON backup export/import with validation.

## Technology
React + JavaScript + Vite, native browser APIs, IndexedDB and a small custom service worker. No state-management framework, backend, account provider, analytics, payment SDK or external API is needed for the current product.

## Visual direction
The Android source includes cream backgrounds, patterned surfaces, bold borders, offset shadows, Bowlby One display font, Space Grotesk body font, and Olive/Orange/Burgundy palettes. This PWA adds Mint as an extra palette to address the migration brief's mint-teal direction while retaining the original palettes.

## Non-goals
No accounts, cloud sync, public leaderboard, IAP, AI assistant, custom avatar upload, remote puzzle service, Docker, Kubernetes, load balancer, message queue, reverse proxy, circuit breaker or dedicated CDN. These are unnecessary for a static local-first Sudoku game.

## Data and privacy
All user data is local to the browser profile. Clearing browser data may erase it. Backups are user-controlled JSON files. No analytics/cookies are included, so no cookie banner is added in this baseline.

## Release acceptance
Production build succeeds; app loads and plays; generated puzzles have one solution; saved games restore; backup validation rejects malformed data; offline reload works after first successful online load; manifest and icons validate; installability is checked on real Android and desktop browsers; HTTPS and response headers are verified on the selected host.
