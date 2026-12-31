# AGENTS.md — NutriTrackBE

These instructions apply to any agent (Codex, Claude, OpenCode, etc.) working in this repository.

## Project basics
- Static vanilla JS app (no build step). Open `index.html` in a browser or serve the folder locally.
- Source lives in `js/`, `css/`, and `index.html`. State is persisted in browser `localStorage`.

## Workflow rules (required)
- **Commit your work immediately** when a task/change is complete. Do not leave finished work uncommitted for the user to chase down.
- Keep commits focused and descriptive. Include the reason/behavior change in the message when useful.
- Run a quick verification before committing when practical (at minimum `node --check` on touched JS files; for this repo: `for f in js/*.js js/ui/*.js js/views/*.js; do node --check "$f"; done`).

## Versioning & changelog (required on every change)
The app shows a clickable semver version in the sidebar footer and a changelog modal.

On **every committed change**:
1. Bump `NT.APP_VERSION` in `js/version.js` using semver:
   - **patch** (x.y.Z): bug fixes / small UI fixes / copy tweaks
   - **minor** (x.Y.0): new user-facing features, non-breaking
   - **major** (X.0.0): breaking/data-shape changes or major rewrites
2. Add a new top entry to `NT.CHANGELOG` in `js/version.js` (newest first) with:
   - `version` (matches `NT.APP_VERSION`)
   - `date` (`YYYY-MM-DD`)
   - `changes` (short, user-facing bullets)
3. Keep the changelog accurate (include the actual change you made).

## UI/behavior notes
- The version button (`#versionBtn`) opens the changelog modal; keep this working.
- Prefer small, consistent, vanilla-JS solutions that match existing patterns (`window.NT` namespace, render functions per view).
- Avoid breaking localStorage data; if you change stored shapes, add safe migration/guards.

## Deployment / cloud sync (project-specific)
- **Live app (GitHub Pages):** `https://davidsingh3.github.io/NutriTrackBE/`
- **Supabase project (public/frontend config):**
  - Project URL: `https://ftrsadkorumnemylgnjz.supabase.co`
  - Publishable/anon key (safe in frontend with RLS): `sb_publishable_7IvKmD8NRr6K7u5PCL_p-Q_mCq5bsL7`
  - Config location in code: `js/cloud.js` (`NT.SUPABASE_URL`, `NT.SUPABASE_ANON_KEY`)
- **Supabase Auth URL Configuration (must match deploy URL):**
  - Site URL: `https://davidsingh3.github.io/NutriTrackBE/`
  - Redirect URLs should include: `https://davidsingh3.github.io/NutriTrackBE/` (and `http://localhost:8000/` for local testing)
- **Do not** put Supabase `service_role` keys in this repo/frontend.
