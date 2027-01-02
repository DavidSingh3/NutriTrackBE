/* ============================================================
   APP VERSION & CHANGELOG
   Update APP_VERSION and CHANGELOG on every committed change.
   ============================================================ */
(() => {
  'use strict';
  const NT = (window.NT = window.NT || {});

  NT.APP_VERSION = '2.3.2';

  NT.CHANGELOG = [
    {
      version: '2.3.2',
      date: '2027-01-02',
      changes: [
        'Fixed graph hover tooltips being clipped at the right (and top) edge of the screen: tooltips now flip to the other side of the data point and stay clamped inside the viewport at all times, including in the maximized chart view.',
        'Tooltips now also hide correctly when scrolling or resizing the window, and very long tooltip content scrolls instead of overflowing the screen.'
      ]
    },
    {
      version: '2.3.1',
      date: '2026-12-31',
      changes: [
        'Fixed a confusing barcode scan for products that exist in Open Food Facts but whose record is still an empty draft (no name, brand or nutrition, e.g. 8710671205650): the app now clearly reports that the data is incomplete, shows the product photo plus an Open Food Facts link, and keeps the form ready for manual entry instead of silently filling blanks.',
        'Barcode lookup now uses additional name/brand fallbacks and can derive per-100 g values from per-serving nutrition or kJ energy, so more products fill automatically.',
        'Fixed a rare issue where opening the Add Food modal during a scan could reset the scanned values.'
      ]
    },
    {
      version: '2.3.0',
      date: '2026-12-31',
      changes: [
        'The Daily Deficit / Surplus chart now includes a blue dash-dot period-average line, averaged over the logged days in the selected range, so you can see how the week balances out despite daily ups and downs.',
        'The average ignores days with no food log, and the line label shows the average net intake in kcal.'
      ]
    },
    {
      version: '2.2.1',
      date: '2026-12-31',
      changes: [
        'The version number and changelog are now reachable on phones: a favicon + version pill sits in the top-left of the top bar on every screen size; tap it to open the changelog.',
        'Removed the profile switcher from the top bar to free up space — switching profiles stays available on the Profile tab.',
        'Shortened tab names: Analytics, Foods and Profile (previously Analytics & Graphs, Foods & Meals, Profiles & Data).'
      ]
    },
    {
      version: '2.2.0',
      date: '2026-12-31',
      changes: [
        'Added a Daily Deficit / Surplus chart to Analytics: bars start at your maintenance (TDEE) line and grow down for deficits or up for surpluses, with a second constant line for your daily target.',
        'Bars use net intake (food minus exercise) so workouts deepen the shown deficit; days without food logs show a small marker instead of a misleading full deficit bar.',
        'Hover any bar for the full breakdown (intake, exercise, net, TDEE, total burn and balance), and use the maximize button for a larger view.'
      ]
    },
    {
      version: '2.1.0',
      date: '2026-12-31',
      changes: [
        'Cloud sync is now automatic: every log, edit or deletion pushes to the cloud immediately (briefly debounced), so no Sync button is needed.',
        'Other devices are checked every 15 seconds while the app is open, and instantly when you return to the tab or reconnect.',
        'Conflicts are now merged instead of overwritten: records from both devices are kept, and when the exact same item was changed on two devices, the latest version wins.',
        'Deletions sync correctly across devices, and simultaneous pushes use optimistic locking so updates cannot silently overwrite each other.',
        'Sync status now shows the last successful sync time on hover, and the manual Sync now button remains available as a fallback.'
      ]
    },
    {
      version: '2.0.0',
      date: '2026-12-31',
      changes: [
        'Combined Store & Custom, Belgian Food DB and Batch Meals into one Foods & Meals tab (7 tabs → 5).',
        'Added one fuzzy search in Daily Log across built-in foods, your foods, batch meals and quick meals — e.g. "banana" finds both Banana and Banana milkshake.',
        'Replaced the source picker with a single item basket: add any mix of items, edit amounts and units inline, and log them individually or as one named meal.',
        'Your custom foods now default to 1 serving (using the serving size you saved) with a toggle to grams, so eating a whole Durum or Berehap needs no re-entry.',
        'Barcode lookup, camera scanning and adding custom foods are now available from both Foods & Meals and Daily Log; scanned products fill in serving size automatically.',
        'Quick Meals now remember their items and amounts; existing data, backups and cloud sync remain fully compatible.'
      ]
    },
    {
      version: '1.5.1',
      date: '2026-12-31',
      changes: [
        'Added the Store & Custom tab to the mobile bottom navigation.'
      ]
    },
    {
      version: '1.5.0',
      date: '2026-12-31',
      changes: [
        'Added URL-based tab navigation so refreshing the page (or returning from sign-in) keeps you on the same tab.',
        'Fixed English locale entries that had been overwritten with Dutch cloud status text.',
        'Preserved the active tab through the Google sign-in redirect and cleaned up OAuth callback URLs.'
      ]
    },
    {
      version: '1.4.4',
      date: '2026-12-31',
      changes: [
        'Adjusted cloud sync controls so local-only mode toggle remains visible when cloud mode is active but not signed in.'
      ]
    },
    {
      version: '1.4.3',
      date: '2026-12-31',
      changes: [
        'Fixed cloud sign-in callback handling so Google login completes after redirect on GitHub Pages.',
        'Removed technical cloud/local setup copy from the UI and renamed the app subtitle.'
      ]
    },
    {
      version: '1.4.2',
      date: '2026-12-31',
      changes: [
        'Documented GitHub Pages URL and public Supabase cloud-sync config in AGENTS.md for project setup continuity.'
      ]
    },
    {
      version: '1.4.1',
      date: '2026-12-31',
      changes: [
        'Configured Supabase project URL and publishable key for cloud sync.'
      ]
    },
    {
      version: '1.4.0',
      date: '2026-12-31',
      changes: [
        'Added optional Supabase cloud sync (Google sign-in) so the same profile data can be used across devices.',
        'Kept local-only mode as a first-class option (device-local localStorage) with manual mode switching in Profiles & Data.'
      ]
    },
    {
      version: '1.3.1',
      date: '2026-12-31',
      changes: [
        'Fixed missing profile/localisation strings (active profile labels, BMR/TDEE labels, profile modal/helper text, NL batches nav label).',
        'Clarified profile weight labels: shows "Current weight" (latest logged weight) and adds "Starting weight" in the active profile summary.'
      ]
    },
    {
      version: '1.3.0',
      date: '2026-12-31',
      changes: [
        'Redesigned Profiles & Data page: profile form moved to a modal, active profile shown as read-only summary, and language setting removed from that page (top-bar toggle remains).',
        'Simplified profile model to a single starting weight field; current weight is derived from latest weight log (with backward-compatible import/export support).'
      ]
    },
    {
      version: '1.2.1',
      date: '2026-12-31',
      changes: [
        'Fixed calorie-estimated weight to include TDEE + exercise burn (previously used exercise only, overstating weight gain/loss).'
      ]
    },
    {
      version: '1.2.0',
      date: '2026-12-30',
      changes: [
        'Fixed weight trend chart tooltip rendering (broken tooltip attributes could leak raw SVG/HTML text under the chart).',
        'Added sidebar version footer with clickable changelog modal.',
        'Added AGENTS.md with instructions to bump semver/changelog and commit work immediately.'
      ]
    },
    {
      version: '1.1.0',
      date: '2026-12-30',
      changes: [
        'Added combined Weight Trend, Estimate & Goal widget in Analytics.',
        'Shows logged weight, 7-day moving average, calorie-based estimate, and profile goal trajectory.',
        'Added forecast horizon controls (+14D/+30D), series toggles, and ETA/pace insights.'
      ]
    },
    {
      version: '1.0.0',
      date: '2026-12-30',
      changes: [
        'Initial NutriTrack BE app: dashboard, analytics, daily log, batch meals, custom foods, Belgian food DB, profiles, and localStorage persistence.'
      ]
    }
  ];

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderChangelog() {
    const list = document.getElementById('changelogList');
    const label = document.getElementById('changelogVersionLabel');
    if (label) label.textContent = `Current version: v${NT.APP_VERSION}`;
    if (!list) return;
    list.innerHTML = NT.CHANGELOG.map(entry => `
      <div class="changelog-entry">
        <div class="changelog-entry-head">
          <div class="changelog-version">v${escapeHtml(entry.version)}</div>
          <div class="changelog-date">${escapeHtml(entry.date)}</div>
        </div>
        <ul class="changelog-items">
          ${(entry.changes || []).map(c => `<li>${escapeHtml(c)}</li>`).join('')}
        </ul>
      </div>
    `).join('');
  }

  function initVersionUI() {
    const text = document.getElementById('appVersionText');
    if (text) text.textContent = NT.APP_VERSION;
    renderChangelog();
    const btn = document.getElementById('versionBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        renderChangelog();
        if (NT.openModal) NT.openModal('changelogModal');
        else document.getElementById('changelogModal').classList.add('open');
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initVersionUI);
  } else {
    initVersionUI();
  }
})();
