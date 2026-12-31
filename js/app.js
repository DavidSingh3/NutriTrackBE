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

  function switchView(viewName) {
    if (!NT.hasProfile() && viewName !== 'profiles') {
      viewName = 'profiles';
    }
    document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
    const sec = document.getElementById(`view-${viewName}`);
    if (sec) sec.classList.add('active');
    document.querySelectorAll('.nav-btn, #mobileNav button').forEach(b => {
      b.classList.toggle('active', b.dataset.view === viewName);
    });
    document.getElementById('pageTitle').textContent = NT.t(`title.${viewName}`);
    renderAll();
  }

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
    NT.renderDatabase();
    if (NT.hasProfile()) {
      NT.renderDashboard();
      NT.renderAnalytics();
      NT.renderDailyLog();
      NT.renderBatches();
      NT.renderCustomFoods();
    }
    if (NT.cloudRenderStatus) NT.cloudRenderStatus();
    NT.markSortableHeaders();
  }

  Object.assign(NT, { updateNavLocks, switchView, renderAll });

  async function bootstrap() {
    NT.loadState();
    switchView(NT.hasProfile() ? 'dashboard' : 'profiles');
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
