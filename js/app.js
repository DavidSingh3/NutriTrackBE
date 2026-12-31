/* ============================================================
   APP SHELL: NAVIGATION, GLOBAL CONTROLS & BOOTSTRAP
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});

  function updateNavLocks() {
    const unlocked = NT.hasProfile();
    document.querySelectorAll('.nav-btn, #mobileNav button').forEach(b => {
      const isProfile = b.dataset.view === 'profiles';
      const locked = !unlocked && !isProfile;
      b.classList.toggle('locked', locked);
      b.disabled = locked;
      b.setAttribute('aria-disabled', String(locked));
      if (locked) b.setAttribute('title', NT.t('toast.createProfileFirst'));
      else b.removeAttribute('title');
    });
  }

  const VIEW_NAMES = new Set(['dashboard','analytics','log','foods','profiles']);
  const VIEW_ALIASES = { batches: 'foods', custom: 'foods', database: 'foods' };

  function normalizeViewName(viewName) {
    const v = String(viewName || '').replace(/^#/, '').trim().toLowerCase();
    return VIEW_NAMES.has(v) ? v : (VIEW_ALIASES[v] || 'dashboard');
  }

  function switchView(viewName, opts) {
    const options = opts || {};
    let next = normalizeViewName(viewName);
    if (!NT.hasProfile() && next !== 'profiles') {
      next = 'profiles';
    }
    document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
    const sec = document.getElementById(`view-${next}`);
    if (sec) sec.classList.add('active');
    document.querySelectorAll('.nav-btn, #mobileNav button').forEach(b => {
      b.classList.toggle('active', b.dataset.view === next);
    });
    const titleKey = `title.${next}`;
    document.getElementById('pageTitle').textContent = NT.t(titleKey);
    if (options.updateHash !== false) {
      const wantedHash = `#${next}`;
      if (location.hash !== wantedHash) {
        // pushState/replaceState avoid firing a duplicate hashchange event.
        if (options.replaceHash) history.replaceState(null, '', wantedHash);
        else history.pushState(null, '', wantedHash);
      }
    }
    renderAll();
  }

  function syncViewFromUrl() {
    const view = normalizeViewName(location.hash || 'dashboard');
    switchView(view, { updateHash: false });
  }

  window.addEventListener('popstate', syncViewFromUrl);
  window.addEventListener('hashchange', syncViewFromUrl);

  document.addEventListener('click', (e) => {
    const navBtn = e.target.closest('.nav-btn, #mobileNav button, [data-goto]');
    if (navBtn) {
      const v = navBtn.dataset.view || navBtn.dataset.goto;
      if (v) {
        if (!NT.hasProfile() && v !== 'profiles') {
          NT.toast(NT.t('toast.createProfileFirst'));
          return;
        }
        switchView(v);
      }
      return;
    }
    const logTab = e.target.closest('.subtab-btn[data-logtab]');
    if (logTab) {
      document.querySelectorAll('.subtab-btn[data-logtab]').forEach(b => b.classList.remove('active'));
      logTab.classList.add('active');
      const target = logTab.dataset.logtab;
      ['food', 'exercise', 'weight'].forEach(k => {
        document.getElementById(`logPanel-${k}`).style.display = k === target ? 'block' : 'none';
      });
      return;
    }
    const foodTab = e.target.closest('.subtab-btn[data-foodtab]');
    if (foodTab) {
      document.querySelectorAll('.subtab-btn[data-foodtab]').forEach(b => b.classList.remove('active'));
      foodTab.classList.add('active');
      const target = foodTab.dataset.foodtab;
      ['library', 'batches', 'quick'].forEach(k => {
        document.getElementById(`foodsPanel-${k}`).style.display = k === target ? 'block' : 'none';
      });
    }
  });

  document.getElementById('themeToggle').addEventListener('click', () => {
    NT.applyTheme(NT.state.theme === 'dark' ? 'light' : 'dark');
    NT.saveState();
  });

  document.getElementById('headerLangSelect').addEventListener('change', (e) => NT.setLanguage(e.target.value));

  // Cloud sync controls (optional)
  const cloudSignInBtn = document.getElementById('cloudSignInBtn');
  const cloudSignOutBtn = document.getElementById('cloudSignOutBtn');
  const cloudSyncNowBtn = document.getElementById('cloudSyncNowBtn');
  const cloudLocalModeBtn = document.getElementById('cloudLocalModeBtn');
  if (cloudSignInBtn) cloudSignInBtn.addEventListener('click', () => NT.cloudSignInWithGoogle && NT.cloudSignInWithGoogle());
  if (cloudSignOutBtn) cloudSignOutBtn.addEventListener('click', () => NT.cloudSignOut && NT.cloudSignOut());
  if (cloudSyncNowBtn) cloudSyncNowBtn.addEventListener('click', () => NT.cloudSyncNow && NT.cloudSyncNow());
  if (cloudLocalModeBtn) cloudLocalModeBtn.addEventListener('click', () => NT.cloudUseLocalMode && NT.cloudUseLocalMode());

  function renderAll() {
    updateNavLocks();
    NT.renderHeaderProfiles();
    NT.renderProfiles();
    if (NT.hasProfile()) {
      NT.renderDashboard();
      NT.renderAnalytics();
      NT.renderDailyLog();
      NT.renderFoods();
    }
    if (NT.cloudRenderStatus) NT.cloudRenderStatus();
    NT.markSortableHeaders();
  }

  Object.assign(NT, { updateNavLocks, switchView, renderAll });

  async function bootstrap() {
    NT.loadState();
    const initialHash = location.hash;
    const initialView = initialHash && initialHash !== '#'
      ? normalizeViewName(initialHash)
      : (NT.hasProfile() ? 'dashboard' : 'profiles');
    switchView(initialView, { replaceHash: true });
    if (NT.cloudInit) {
      try {
        await NT.cloudInit();
        // cloudInit may have loaded remote state; re-render to reflect it
        NT.renderAll();
      } catch (e) {
        console.warn('[NutriTrackBE] Cloud init failed:', e);
      }
    }
  }

  bootstrap();
})();
