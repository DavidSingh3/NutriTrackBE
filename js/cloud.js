/* ============================================================
   CLOUD SYNC (Supabase) — optional, SSO + per-user JSON state
   Local mode remains the default and continues to work offline.
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});

  // Fill these in from Supabase Project Settings -> API.
  // Safe to publish in frontend when RLS is enabled (never use service_role key here).
  NT.SUPABASE_URL = NT.SUPABASE_URL || 'https://ftrsadkorumnemylgnjz.supabase.co';
  NT.SUPABASE_ANON_KEY = NT.SUPABASE_ANON_KEY || 'sb_publishable_7IvKmD8NRr6K7u5PCL_p-Q_mCq5bsL7';

  const CLOUD_MODE_KEY = 'nutritrack_cloud_mode_v1'; // 'local' | 'cloud'
  const CLOUD_CACHE_KEY = 'nutritrack_cloud_cache_v1';
  const RETURN_VIEW_KEY = 'nutritrack_return_view_v1';

  const cloud = {
    enabled: false,
    mode: localStorage.getItem(CLOUD_MODE_KEY) === 'cloud' ? 'cloud' : 'local',
    client: null,
    user: null,
    syncing: false,
    lastSyncedAt: null,
    lastError: null,
    _saveTimer: null,
    _suppressNextPush: false,
    _initPromise: null,
  };

  NT.cloud = cloud;

  function configured() {
    return !!(NT.SUPABASE_URL && NT.SUPABASE_ANON_KEY && window.supabase && typeof window.supabase.createClient === 'function');
  }

  function setMode(mode) {
    cloud.mode = mode === 'cloud' ? 'cloud' : 'local';
    localStorage.setItem(CLOUD_MODE_KEY, cloud.mode);
  }

  function getClient() {
    if (cloud.client) return cloud.client;
    if (!configured()) return null;
    cloud.client = window.supabase.createClient(NT.SUPABASE_URL, NT.SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false, // handle callback explicitly below
        flowType: 'pkce',
      }
    });
    return cloud.client;
  }

  function isCloudActive() {
    return cloud.mode === 'cloud' && !!cloud.user;
  }

  const VALID_VIEWS = new Set(['dashboard', 'analytics', 'log', 'foods', 'profiles']);
  const VIEW_ALIASES = { batches: 'foods', custom: 'foods', database: 'foods' };

  function currentView() {
    const fromHash = location.hash.replace(/^#/, '').trim().toLowerCase();
    if (VALID_VIEWS.has(fromHash)) return fromHash;
    if (VIEW_ALIASES[fromHash]) return VIEW_ALIASES[fromHash];
    const active = document.querySelector('.nav-btn.active, #mobileNav button.active');
    return (active && VALID_VIEWS.has(active.dataset.view)) ? active.dataset.view : 'dashboard';
  }

  function saveReturnView() {
    try { sessionStorage.setItem(RETURN_VIEW_KEY, currentView()); } catch { /* ignore */ }
  }

  function consumeReturnView() {
    try {
      const v = sessionStorage.getItem(RETURN_VIEW_KEY);
      sessionStorage.removeItem(RETURN_VIEW_KEY);
      if (!v) return null;
      return VALID_VIEWS.has(v) ? v : (VIEW_ALIASES[v] || null);
    } catch {
      return null;
    }
  }

  function cacheCloudState(state) {
    try {
      localStorage.setItem(CLOUD_CACHE_KEY, JSON.stringify({
        userId: cloud.user ? cloud.user.id : null,
        updatedAt: new Date().toISOString(),
        state,
      }));
    } catch { /* ignore cache failures */ }
  }

  function readCloudCache(userId) {
    try {
      const raw = localStorage.getItem(CLOUD_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.userId !== userId || !parsed.state) return null;
      return parsed.state;
    } catch {
      return null;
    }
  }

  function clearCloudCache() {
    try { localStorage.removeItem(CLOUD_CACHE_KEY); } catch { /* ignore */ }
  }

  function hasMeaningfulLocalData(state) {
    if (!state || typeof state !== 'object') return false;
    const arrays = ['profiles', 'customFoods', 'favorites', 'exercisePresets', 'batches', 'foodLogs', 'exerciseLogs', 'weightLogs'];
    return arrays.some(k => Array.isArray(state[k]) && state[k].length > 0);
  }

  function normalizeState(state) {
    const base = NT.createEmptyState ? NT.createEmptyState() : {};
    const next = (state && typeof state === 'object') ? { ...base, ...state } : { ...base };
    if (next.lang !== 'nl' && next.lang !== 'en') next.lang = 'en';
    ['profiles', 'customFoods', 'favorites', 'exercisePresets', 'batches', 'foodLogs', 'exerciseLogs', 'weightLogs'].forEach(k => {
      if (!Array.isArray(next[k])) next[k] = [];
    });
    if (next.profiles.length && !next.profiles.some(p => p.id === next.activeProfileId)) {
      next.activeProfileId = next.profiles[0].id;
    } else if (!next.profiles.length) {
      next.activeProfileId = null;
    }
    return next;
  }

  function applyRemoteState(state) {
    NT.state = normalizeState(state);
    if (NT.applyTheme) NT.applyTheme(NT.state.theme || 'light');
    if (NT.applyTranslations) NT.applyTranslations();
    cacheCloudState(NT.state);
    // Persist as local cache for offline reloads, but do not trigger cloud push loop.
    cloud._suppressNextPush = true;
    try { localStorage.setItem(NT.STORAGE_KEY, JSON.stringify(NT.state)); } catch { /* ignore */ }
  }

  async function fetchRemoteState() {
    const sb = getClient();
    if (!sb || !cloud.user) return null;
    const { data, error } = await sb
      .from('user_state')
      .select('state, updated_at')
      .eq('user_id', cloud.user.id)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }

  async function pushStateNow(reason) {
    const sb = getClient();
    if (!sb || !cloud.user || !NT.state) return false;
    cloud.syncing = true;
    cloud.lastError = null;
    renderSyncStatus();
    const payload = {
      user_id: cloud.user.id,
      state: NT.state,
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb.from('user_state').upsert(payload, { onConflict: 'user_id' });
    cloud.syncing = false;
    if (error) {
      cloud.lastError = error.message || String(error);
      renderSyncStatus();
      console.warn('[NutriTrackBE] Cloud sync failed:', error);
      return false;
    }
    cloud.lastSyncedAt = payload.updated_at;
    cacheCloudState(NT.state);
    renderSyncStatus();
    return true;
  }

  function schedulePush(reason) {
    if (!isCloudActive() || !NT.state) return;
    if (cloud._suppressNextPush) {
      cloud._suppressNextPush = false;
      return;
    }
    clearTimeout(cloud._saveTimer);
    cloud._saveTimer = setTimeout(() => {
      pushStateNow(reason || 'auto');
    }, 800);
  }

  async function refreshFromCloud({ promptOnLocalData = false } = {}) {
    if (!cloud.user) return;
    try {
      const remote = await fetchRemoteState();
      const remoteState = remote && remote.state && typeof remote.state === 'object' ? remote.state : null;
      const hasRemote = remoteState && hasMeaningfulLocalData(remoteState);

      if (hasRemote) {
        applyRemoteState(remoteState);
        cloud.lastSyncedAt = remote.updated_at || null;
        cloud.lastError = null;
        renderSyncStatus();
        if (NT.renderAll) NT.renderAll();
        return;
      }

      // No cloud state yet.
      const local = NT.state;
      const hasLocal = hasMeaningfulLocalData(local);
      if (hasLocal && promptOnLocalData) {
        const upload = window.confirm('Cloud sync is enabled, but no cloud profile was found. Upload this device\'s local data to your cloud profile now?\n\nPress OK to upload local data. Press Cancel to keep cloud empty for now.');
        if (upload) {
          await pushStateNow('initial-upload');
        }
      }
      renderSyncStatus();
    } catch (err) {
      cloud.lastError = err && err.message ? err.message : String(err);
      renderSyncStatus();
      console.warn('[NutriTrackBE] Cloud load failed:', err);
      // Fallback to cached cloud copy for this user if available.
      const cached = readCloudCache(cloud.user.id);
      if (cached) {
        applyRemoteState(cached);
        if (NT.renderAll) NT.renderAll();
        NT.toast && NT.toast('Loaded cached cloud data (offline).');
      } else {
        NT.toast && NT.toast('Cloud sync unavailable. Showing local data.');
      }
    }
  }

  async function handleAuthStateChange(event, session) {
    const sb = getClient();
    if (!sb) return;
    const user = session && session.user ? session.user : null;
    cloud.user = user;
    renderSyncStatus();

    if (cloud.mode === 'cloud' && user && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')) {
      // Avoid duplicate prompt spam during initial code exchange; init handles first upload prompt.
      if (event === 'SIGNED_IN' && cloud.lastSyncedAt == null) {
        // no-op here; init/refresh flow handles
      }
      if (event === 'TOKEN_REFRESHED') return;
      // Refresh in background for sign-in/initial session.
      refreshFromCloud({ promptOnLocalData: false }).catch((e) => console.warn('[NutriTrackBE] refresh after auth change failed:', e));
    }

    if (event === 'SIGNED_OUT') {
      cloud.lastSyncedAt = null;
      renderSyncStatus();
    }
  }

  async function init() {
    if (cloud._initPromise) return cloud._initPromise;
    cloud._initPromise = (async () => {
      cloud.enabled = configured();
      renderSyncStatus();
      if (!cloud.enabled) return;
      const sb = getClient();
      if (!sb) return;

      // Subscribe first so we don't miss auth events from URL session detection.
      sb.auth.onAuthStateChange((event, session) => {
        handleAuthStateChange(event, session).catch((e) => console.warn('[NutriTrackBE] auth state handler error:', e));
      });

      const href = window.location.href;
      const url = new URL(href);
      const code = url.searchParams.get('code');
      const authError = url.searchParams.get('error_description') || url.searchParams.get('error');
      const hasAuthCallbackParams = !!(code || authError || url.hash.includes('access_token') || url.hash.includes('error'));

      if (authError) {
        cloud.lastError = authError;
        console.warn('[NutriTrackBE] OAuth callback error:', authError);
        NT.toast && NT.toast('Sign-in failed. Please try again.');
      }

      // Let Supabase client process URL session if detectSessionInUrl is enabled.
      const { data, error } = await sb.auth.getSession();
      if (error) console.warn('[NutriTrackBE] getSession error:', error);
      cloud.user = data && data.session && data.session.user ? data.session.user : null;

      // Fallback: explicit PKCE code exchange if callback code is present but no session yet.
      if (code && !cloud.user) {
        try {
          const { data: exData, error: exErr } = await sb.auth.exchangeCodeForSession(code);
          if (exErr) {
            cloud.lastError = exErr.message || String(exErr);
            console.warn('[NutriTrackBE] code exchange failed:', exErr);
            NT.toast && NT.toast('Sign-in could not be completed. Please try again.');
          } else if (exData && exData.session && exData.session.user) {
            cloud.user = exData.session.user;
            cloud.lastError = null;
          }
        } catch (e) {
          cloud.lastError = e && e.message ? e.message : String(e);
          console.warn('[NutriTrackBE] code exchange exception:', e);
          NT.toast && NT.toast('Sign-in could not be completed. Please try again.');
        }
      }

      // If we returned from an auth callback and have a user, enable cloud mode.
      if (cloud.user && (cloud.mode !== 'cloud' || hasAuthCallbackParams)) {
        setMode('cloud');
      }

      // Clean callback params from URL while preserving/restoring the active view.
      const returnView = consumeReturnView();
      if (hasAuthCallbackParams || returnView) {
        const hashView = location.hash.replace(/^#/, '').trim().toLowerCase();
        const view = VALID_VIEWS.has(hashView) ? `#${hashView}`
          : (VIEW_ALIASES[hashView] ? `#${VIEW_ALIASES[hashView]}` : `#${returnView || currentView()}`);
        const clean = window.location.origin + window.location.pathname + view;
        window.history.replaceState({}, document.title, clean);
        if (returnView && NT.switchView) NT.switchView(returnView, { updateHash: false });
      }

      if (cloud.mode === 'cloud' && cloud.user) {
        await refreshFromCloud({ promptOnLocalData: !!code });
        if (code) NT.toast && NT.toast('Signed in. Cloud sync enabled.');
      }
      renderSyncStatus();
    })();
    return cloud._initPromise;
  }

  async function signInWithGoogle() {
    const sb = getClient();
    if (!sb) {
      NT.toast && NT.toast('Cloud sync is not configured.');
      return;
    }
    saveReturnView();
    setMode('cloud');
    renderSyncStatus();
    const redirectTo = window.location.origin + window.location.pathname;
    const { data, error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' }
      }
    });
    if (error) {
      cloud.lastError = error.message || String(error);
      renderSyncStatus();
      NT.toast && NT.toast('Sign-in failed. Please try again.');
      console.warn(error);
      return;
    }
    if (data && data.url) {
      window.location.assign(data.url);
    } else {
      cloud.lastError = 'No OAuth redirect URL returned';
      renderSyncStatus();
      NT.toast && NT.toast('Sign-in failed. Please try again.');
    }
  }

  async function signOut() {
    const sb = getClient();
    clearTimeout(cloud._saveTimer);
    if (sb) {
      try { await sb.auth.signOut(); } catch (e) { console.warn(e); }
    }
    cloud.user = null;
    cloud.lastSyncedAt = null;
    cloud.lastError = null;
    setMode('local');
    renderSyncStatus();
    NT.toast && NT.toast('Signed out. This device is back in local-only mode.');
  }

  async function useLocalMode() {
    setMode('local');
    cloud.lastError = null;
    renderSyncStatus();
    NT.toast && NT.toast('Local-only mode enabled on this device.');
  }

  async function syncNow() {
    if (!cloud.enabled) return NT.toast && NT.toast('Cloud sync is not configured.');
    if (!cloud.user) return NT.toast && NT.toast('Sign in first to sync.');
    const ok = await pushStateNow('manual');
    if (ok) NT.toast && NT.toast('Cloud sync complete.');
    else NT.toast && NT.toast('Cloud sync failed.');
  }

  function statusText() {
    if (!cloud.enabled) return NT.t ? NT.t('cloud.statusUnavailable') : 'Unavailable';
    if (cloud.mode !== 'cloud') return NT.t ? NT.t('cloud.statusLocal') : 'This device only';
    if (!cloud.user) return NT.t ? NT.t('cloud.statusSignedOut') : 'Not signed in';
    if (cloud.syncing) return NT.t ? NT.t('cloud.statusSyncing') : 'Syncing…';
    if (cloud.lastError) return NT.t ? NT.t('cloud.statusError') : 'Sync error';
    if (cloud.lastSyncedAt) return (NT.t ? NT.t('cloud.statusSynced') : 'Synced');
    return NT.t ? NT.t('cloud.statusConnected') : 'Connected';
  }

  function renderSyncStatus() {
    const el = document.getElementById('cloudSyncStatus');
    if (el) {
      el.textContent = statusText();
      el.title = cloud.lastError || '';
      el.dataset.state = (!cloud.enabled) ? 'off' : (cloud.lastError ? 'error' : (isCloudActive() ? 'ok' : 'idle'));
    }
    const btnIn = document.getElementById('cloudSignInBtn');
    const btnOut = document.getElementById('cloudSignOutBtn');
    const btnLocal = document.getElementById('cloudLocalModeBtn');
    const btnSync = document.getElementById('cloudSyncNowBtn');
    if (btnIn) btnIn.style.display = (!cloud.user && cloud.enabled) ? '' : 'none';
    if (btnOut) btnOut.style.display = cloud.user ? '' : 'none';
    if (btnLocal) btnLocal.style.display = (cloud.mode === 'cloud') ? '' : 'none';
    if (btnSync) btnSync.style.display = (cloud.user) ? '' : 'none';

    const meta = document.getElementById('cloudAccountMeta');
    if (meta) {
      meta.textContent = cloud.user ? (cloud.user.email || cloud.user.id) : (NT.t ? NT.t('cloud.notSignedIn') : 'Not signed in');
    }
  }

  Object.assign(NT, {
    cloudInit: init,
    cloudSignInWithGoogle: signInWithGoogle,
    cloudSignOut: signOut,
    cloudUseLocalMode: useLocalMode,
    cloudSyncNow: syncNow,
    cloudSchedulePush: schedulePush,
    cloudIsActive: isCloudActive,
    cloudRenderStatus: renderSyncStatus,
  });
})();
