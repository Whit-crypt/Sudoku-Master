# Security and privacy notes

## Current trust boundary
- This release is a standalone, local-first Sudoku PWA. It has no backend, account system, authentication, remote leaderboard, payment, advertising, analytics, or third-party API.
- Player name, settings, game state, and statistics are stored in this browser's IndexedDB on this device. They are not synced to another device and are not recoverable by the developer if browser data is cleared.
- There is no client/server trust boundary today. If a backend is introduced later, the server must independently authenticate and authorize every request, calculate/verify all scores and entitlements, use idempotent writes, validate inputs, enforce strict CORS allowlists, and serve only over HTTPS with security headers. Never trust role, score, price, quantity, or account identifiers supplied by the browser.

## Client-side protections
- React renders user-controlled strings as text; no `dangerouslySetInnerHTML`, dynamic script execution, or remote script is used.
- Player names are length-limited and strip control characters and angle brackets.
- Backup import is size-limited to 1 MiB, JSON-parsed, schema-checked, and validates the game arrays, dates, counters, solution grid, and puzzle uniqueness before saving.
- File import accepts JSON only and reads text; it does not execute imported content.
- Service worker requests are limited to same-origin GET requests. Cache names are versioned; activation removes older app caches. The service worker script is served with no-cache headers.
- No secrets, API keys, or tokens are required. Do not add secrets to client-side environment variables; any future private credentials belong only on a server.
- The Vite development server is not configured with a public host binding. Keep it on localhost; never use `--host` on an untrusted network. Vite published a critical development-server advisory in December 2026 affecting older releases when the server is network-exposed; this project pins a patched current Vite release and does not expose the dev server.

## Deployment headers
Netlify-compatible headers are in `public/_headers`; a Vercel configuration is provided in `vercel.json`. Confirm that your selected host applies them to the deployed site. CSP permits inline style attributes for the current React UI, but scripts remain same-origin only.

## Known limitations
- Browser/device storage can be cleared or evicted. Users should export a JSON backup before changing devices or clearing browser data.
- A browser extension or compromised device can still inspect or alter local client data. This game has no valuable server-side assets to protect.
- The original Android background score uses a full procedural audio synthesizer. The web port uses a lightweight browser-generated ambient layer and feedback beeps; exact musical parity is not claimed.


## Supabase account layer

The browser uses only the Supabase publishable key. `supabase/schema.sql` enables RLS and limits each authenticated user to the row whose `user_id` equals `auth.uid()`. No secret/service-role key is used in the PWA. Keep `.env.local` out of version control. Review OAuth redirect URLs before production deployment.
