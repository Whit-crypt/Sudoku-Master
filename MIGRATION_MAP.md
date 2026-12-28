# Android → React PWA migration map

## Application entry and state
- `MainActivity.kt` → `src/main.jsx` + `src/App.jsx`: web entry, screen navigation, system theme handling, browser lifecycle, offline state and install prompt.
- `GameViewModel.kt` → `src/App.jsx`: game lifecycle, timer, foreground pause, scoring, XP/rating, streaks, hints, notes, undo, settings and outcomes.

## `game/`
- `game/Models.kt` → `src/engine.js`: difficulty configuration, palette/theme values, game state helpers, time formatting, XP level progression and achievements.
- `game/SudokuEngine.kt` → `src/engine.js`: randomized backtracking solution generation, minimum-remaining-candidates cell selection, clue removal and uniqueness counting.
- Clue counts remain 40 / 32 / 26 for Easy / Medium / Difficult. The generated puzzles are checked for exactly one solution.

## `data/`
- `data/Store.kt` → `src/storage.js`: IndexedDB database with records for settings, statistics, saved game and intro state.
- Backup support is added through JSON export/import. Import is size-limited and validates supported version, settings, statistics, saved-grid dimensions, values, solution consistency and puzzle uniqueness.

## `audio/`
- `audio/SoundFx.kt` → browser Web Audio feedback tones for correct, wrong and completed moves.
- `audio/MusicEngine.kt` → lightweight generated ambient oscillator layer with selectable tonal styles. The original Android synthesizer's detailed procedural composition is not reproduced sample-for-sample; this is a deliberate lightweight web adaptation.

## `ui/`
- `ui/BoardView.kt` → responsive 9×9 CSS grid, 3×3 separators, given/entered values, selected/peer/same-digit highlights, red wrong entries and 3×3 pencil-note mini-grid.
- `ui/Components.kt` → reusable neo-brutalist buttons, cards, status chips, controls, modal styling and focus-visible treatment.
- `ui/Dialogs.kt` → new-game selection, palette/theme controls, settings, pause, stats, achievements, reset confirmation and outcome dialogs.
- `ui/GameScreen.kt` → game board, timer/error chips, New/Colours/Daily/Pause/Settings controls, Revoke/Rubber/Note/Tips tools and digit pad with remaining counts.
- `ui/IntroScreen.kt` → first-run three-page welcome flow and replay from Settings.
- `ui/MenuScreen.kt` → player card, level/XP bar, daily streak/goal, Continue/New/Daily, Rules, Achievements, Stats and Settings.
- `ui/RulesScreen.kt` → nine-step interactive tutorial for rows, columns, boxes, notes, mistakes, rubber, revoke and tips, followed by the ready-to-play summary.
- `ui/Theme.kt` → cream/patterned backgrounds, bold display/body fonts, dark/light/system mode, original Olive/Orange/Burgundy palettes and an additional Mint palette.

## Android resources
- `res/font/bowlby_one.ttf` and `space_grotesk_*.ttf` are copied to `public/` and used through local `@font-face` rules.
- Launcher foreground XML is replaced by purpose-built PWA PNG icons (192, 512 and maskable 512).
- `strings.xml`, `colors.xml` and `themes.xml` values are represented in the web title, palette variables, CSS and manifest.

## Archive omissions / caveats
- Android generated `build/`, `.gradle/` and IDE files were intentionally excluded.
- The uploaded archive includes no `.git` history, so commit-history secret scanning is not possible.
- No separate font license text was found even though the Android README states the bundled fonts are SIL OFL.
- No remote service, account system, analytics, payment, leaderboard, puzzle server, custom avatar upload or AI feature was present in the source.
- The archive has no production domain, so canonical metadata and an absolute-URL sitemap must be added after hosting is selected.
