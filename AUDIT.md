# Security, reliability, UX and launch audit

Audit basis: the uploaded Android source archive, excluding `build/`, `.gradle/`, and IDE-generated artifacts, plus the React PWA migration source in this folder. Severity describes the practical risk for this standalone single-player product.

## Findings from the Android source

| Source file / component | Finding | Severity | PWA response |
|---|---|---:|---|
| `app/src/main/java/com/sudokumaster/app/data/Store.kt` | Settings, statistics and the current game are stored in local SharedPreferences. No remote sync or encryption layer exists. | Low for this game; local privacy limitation | IndexedDB remains local to the browser profile. The UI explains this and provides JSON backup export/import. Do not store passwords or secrets here. |
| `data/Store.kt` — `loadGame()` | It catches malformed values and checks array lengths, but does not validate all value ranges, solution correctness or puzzle uniqueness. | Medium reliability | `src/engine.js:isValidGame()` validates structure, value ranges, fixed clues, completed solution rows/columns/boxes and one-solution puzzle integrity before restoring/importing. |
| `app/build.gradle.kts` | Android release `isMinifyEnabled = false`; the archive contains build artifacts. | Low / release hygiene | Android build output is not carried over. Vite production build minifies and disables source maps. `dist/` and `node_modules/` are ignored. |
| `app/src/main/AndroidManifest.xml` | Only the vibration permission is declared; no Android Internet permission is present. | Informational | The PWA does not add network services or permissions. The service worker only handles same-origin GET requests. |
| `GameViewModel.kt` | Scores, XP, mistakes, daily streak and puzzle state are calculated on the client. | Not a current vulnerability because there is no server or competition | There is no leaderboard or remote score submission. If a backend is ever introduced, client scores must be treated as untrusted and recalculated/verified server-side. |
| `audio/MusicEngine.kt`, `audio/SoundFx.kt` | Audio is generated locally; there are no bundled remote audio endpoints or audio files. | Low | Web Audio reproduces feedback beeps and a lightweight ambient layer. It is not an exact port of the original four-style synthesizer. |
| `ui/BoardView.kt`, `ui/Components.kt` | Compose board is custom-drawn; several decorative/icon elements have no spoken descriptions. | Low UX/accessibility | Web cells and important controls have accessible names, status messages and focus indicators. Manual screen-reader testing remains required. |
| `ui/RulesScreen.kt` | The original rules tutorial is interactive and contains nine tasks. | Porting requirement | The PWA includes a nine-step interactive tutorial covering rows, columns, boxes, notes, mistakes, erase, undo and hints. |
| `ui/Theme.kt`, `res/font/*`, `res/drawable/*` | Three palettes (Olive, Orange, Burgundy), cream surfaces, Bowlby One and Space Grotesk fonts, patterned backgrounds and offset card shadows. | Porting requirement | These visual choices and fonts are carried into the PWA. Mint is added as an extra palette to meet the migration brief. |
| `local.properties` | Contains a machine-specific Android SDK directory path; it is not an API key or token. | Low; repository hygiene | Not copied into the PWA. Keep local SDK paths and other machine-specific files out of Git. |

## Blocker checks

- **Secrets:** no API keys, tokens, `.env` files, signing keys or `.git` history were present in the inspected source set. `local.properties` only contains a machine-specific SDK path. The archive does not include Git history, so historical secret exposure cannot be ruled out from this ZIP alone.
- **Backend trust boundaries:** no backend, accounts, leaderboard, payment or admin role exists. Authentication, server-side authorization, idempotency, CORS and server-side score validation are not applicable today. Requirements for a future backend are documented in `SECURITY.md`.
- **Safe rendering:** React escapes text by default. No `dangerouslySetInnerHTML`, `eval`, dynamic script construction or external script is used. Player names are length-limited and sanitized. Backup import is size-limited to 1 MiB and schema-validated before persistence.
- **File handling:** only JSON backup import is supported. No avatar or arbitrary puzzle file upload exists. Imported JSON is parsed as data, never executed.
- **Dependencies:** direct dependencies are pinned to React/React DOM 19.3.1, Vite 8.4.6 and `@vitejs/plugin-react` 6.4.0. The project does not include React Server Components or server-function packages. `npm install` timed out in this environment, so a lockfile and `npm audit` result could not be produced here; run those locally before release.
- **Production build:** Vite is configured for minified production output with source maps disabled. A production build could not be executed here because dependency installation did not complete.
- **Development server exposure:** Vite's server is not configured with a public host binding; keep it on localhost. Do not run it with `--host` on an untrusted network. A critical Vite development-server advisory was published in December 2026 for network-exposed affected versions; the selected Vite version is newer than the published fixed 8.3.7 line. See the current Vite advisory and release references in the project handoff.

## PWA, UX and reliability implementation

- Web App Manifest with standalone display and 192px, 512px and maskable icons.
- Service worker with same-origin GET handling, install-time shell and hashed JS/CSS/font precaching, offline navigation fallback, versioned cache names and old-cache deletion on activation.
- Update-ready notice asks the player to reload after a new worker takes control.
- IndexedDB persistence for settings, statistics, intro state and saved game; local JSON backup export/import.
- Loading state, local-storage error warning, offline banner, offline fallback page, custom not-found view and toast feedback.
- Accessible labels for board cells, modal roles, focus-visible styling and reduced-motion handling.
- SEO title, description, Open Graph metadata, icon and robots file. A canonical URL and `sitemap.xml` are intentionally deferred until the real production domain is chosen.
- No analytics, advertising or non-essential cookies are included; therefore no cookie banner is added. No account privacy/terms/contact flows are needed for the current local-only product. A local-data explanation is shown in Settings.

## Scale and operations — report only

- IndexedDB uses database version 1. If the data model changes, increment the DB version and write explicit `onupgradeneeded` migrations; retain backward-compatible backup import where practical.
- Users should export a JSON backup before clearing browser data, changing devices or reinstalling the browser.
- Add basic CI after a lockfile is generated: clean `npm ci`, engine smoke tests, production build, and `npm audit` (or equivalent dependency scanning).
- Error tracking is not added because there is no analytics/telemetry consent model and no backend. If added later, review privacy and retention first.
- Network timeouts are not part of gameplay because puzzle generation and persistence are local. Hosting/CDN availability affects initial delivery and updates only.
- Docker, Kubernetes, load balancing, message queues, reverse proxies, circuit breakers and dedicated backend infrastructure are out of scope and not needed for this static Sudoku PWA unless a backend is introduced.

## Human verification required before launch

- [ ] Install dependencies on the development PC; generate and commit `package-lock.json` with `npm install`.
- [ ] Run `npm audit` and resolve or explicitly accept any findings; confirm transitive dependency tree.
- [ ] Run `npm run test:engine` and `npm run build` on the target Node version.
- [ ] Test puzzle generation and play manually on Easy, Medium and Difficult; test win, mistakes, time-up, pause, undo, notes, erase and hints.
- [ ] Test reload recovery, browser restart recovery, backup export/import and rejection of malformed or oversized JSON.
- [ ] Deploy to the chosen host over HTTPS; confirm TLS certificate, HSTS policy (host-level), CSP and all security headers in the actual HTTP response.
- [ ] Verify manifest, icon sizes, service worker scope, offline reload after the first successful online visit, update activation and stale-cache removal.
- [ ] Test installation and standalone launch on real Android Chrome and desktop Chrome/Edge; test iOS Safari's Add to Home Screen instructions separately.
- [ ] Confirm font licensing/attribution. The Android README states SIL OFL, but no separate font license file was present in the uploaded archive.
- [ ] Choose the production domain, then add canonical metadata and a valid absolute-URL `sitemap.xml`.
- [ ] If any secret was ever committed to a separate Git repository, rotate it and purge repository history as appropriate; the supplied ZIP had no `.git` history to audit.
- [ ] Review privacy/legal requirements if analytics, advertising, cookies, accounts or remote services are added later.
