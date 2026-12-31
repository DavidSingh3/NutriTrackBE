/* ============================================================
   CLOUD SYNC (Supabase) — optional, SSO + per-user JSON state
   Local mode remains the default and continues to work offline.
   Every local change pushes automatically; frequent polling pulls
   changes from other devices. Conflicts merge record-by-record,
   with the latest version winning for the same data point.
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});

  // Fill these in from Supabase Project Settings -> API.
  // Safe to publish in frontend when RLS is enabled (never use service_role key here).
  NT.SUPABASE_URL = NT.SUPABASE_URL || 'https://ftrsadkorumnemylgnjz.supabase.co';
  NT.SUPABASE_ANON_KEY = NT.SUPABASE_ANON_KEY || 'sb_publishable_7IvKmD8NRr6K7u5PCL_p-Q_mCq5bsL7';

  const CLOUD_MODE_KEY = 'nutritrack_cloud_mode_v1';       // 'local' | 'cloud'
  const CLOUD_CACHE_KEY = 'nutritrack_cloud_cache_v1';
  const SYNC_BASE_KEY = 'nutritrack_sync_base_v1';
  const LOCAL_WRITE_KEY = 'nutritrack_local_write_v1';
  const DEVICE_ID_KEY = 'nutritrack_device_id_v1';
  const RETURN_VIEW_KEY = 'nutritrack_return_view_v1';

  const COLLECTIONS = ['profiles', 'customFoods', 'favorites', 'exercisePresets', 'batches', 'foodLogs', 'exerciseLogs', 'weightLogs'];
  const SCALARS = ['lang', 'theme', 'activeProfileId'];
  const POLL_INTERVAL_MS = 15000;
  const PUSH_DEBOUNCE_MS = 200;
  const TOMBSTONE_MAX_AGE_MS = 30 * 24 * 3600 * 1000;

  function getDeviceId() {
    try {
      let id = localStorage.getItem(DEVICE_ID_KEY);
      if (!id) {
        id = NT.uid ? NT.uid('dev') : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        localStorage.setItem(DEVICE_ID_KEY, id);
      }
      return id;
    } catch {
      return 'dev_anonymous';
    }
  }

  const cloud = {
    enabled: false,
    mode: localStorage.getItem(CLOUD_MODE_KEY) === 'cloud' ? 'cloud' : 'local',
    client: null,
    user: null,
    syncing: false,
    lastSyncedAt: null,
    lastError: null,
    deviceId: getDeviceId(),
    _saveTimer: null,
    _pollTimer: null,
    _resyncRequested: false,
    _initPromise: null,
    _dirty: false,
    _localWriteAt: null,
    _syncBase: null,
    _lastStamp: null,
    _baseReady: null,
  };

  let resolveBaseReady = null;
  cloud._baseReady = new Promise((resolve) => { resolveBaseReady = resolve; });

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

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function nextTimestamp(prev) {
    const prevMs = prev ? Date.parse(prev) : 0;
    const ms = Math.max(Date.now(), (isNaN(prevMs) ? 0 : prevMs) + 1);
    return new Date(ms).toISOString();
  }

  function stableStringify(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  }

  function normalizeState(state) {
    const base = NT.createEmptyState ? NT.createEmptyState() : {};
    const next = (state && typeof state === 'object') ? { ...base, ...state } : { ...base };
    if (next.lang !== 'nl' && next.lang !== 'en') next.lang = 'en';
    COLLECTIONS.forEach(k => {
      if (!Array.isArray(next[k])) next[k] = [];
    });
    if (next.profiles.length && !next.profiles.some(p => p.id === next.activeProfileId)) {
      next.activeProfileId = next.profiles[0].id;
    } else if (!next.profiles.length) {
      next.activeProfileId = null;
    }
    return next;
  }

  function syncMetaOf(state) {
    if (!state._sync || typeof state._sync !== 'object') {
      state._sync = { rev: 1, deviceId: cloud.deviceId, meta: {}, scalars: {} };
    }
    if (!state._sync.meta || typeof state._sync.meta !== 'object') state._sync.meta = {};
    if (!state._sync.scalars || typeof state._sync.scalars !== 'object') state._sync.scalars = {};
    return state._sync;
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

  function saveSyncBase(state) {
    cloud._syncBase = clone(state);
    try {
      localStorage.setItem(SYNC_BASE_KEY, JSON.stringify({
        userId: cloud.user ? cloud.user.id : null,
        state: cloud._syncBase,
      }));
    } catch { /* ignore */ }
  }

  function readSyncBase(userId) {
    try {
      const raw = localStorage.getItem(SYNC_BASE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.state) return null;
      if (parsed.userId && userId && parsed.userId !== userId) return null;
      return parsed.state;
    } catch {
      return null;
    }
  }

  function hasMeaningfulLocalData(state) {
    if (!state || typeof state !== 'object') return false;
    return COLLECTIONS.some(k => Array.isArray(state[k]) && state[k].length > 0);
  }

  /* ------------------------------------------------------------
     LOCAL CHANGE TRACKING
     Diff against the last synced snapshot so creates, edits and
     deletions get a timestamp. Records that predate sync tracking
     fall back to the device's last local write timestamp.
     ------------------------------------------------------------ */
  // Diffs current state against the last synced snapshot. Returns true when
  // at least one record/scalar differs (including deletions).
  function diffAgainstBase(writeAt, { overwrite } = { overwrite: true }) {
    const state = NT.state;
    const base = cloud._syncBase;
    if (!state || !base) return false;
    const sync = syncMetaOf(state);
    let changed = false;
    COLLECTIONS.forEach(col => {
      const curArr = Array.isArray(state[col]) ? state[col] : [];
      const baseArr = Array.isArray(base[col]) ? base[col] : [];
      const curById = new Map(curArr.filter(r => r && r.id).map(r => [r.id, r]));
      const baseById = new Map(baseArr.filter(r => r && r.id).map(r => [r.id, r]));
      const meta = sync.meta[col] || (sync.meta[col] = {});
      curById.forEach((rec, id) => {
        const prev = baseById.get(id);
        if (!prev || stableStringify(prev) !== stableStringify(rec)) {
          if (overwrite || !meta[id]) { meta[id] = { t: writeAt }; changed = true; }
        }
      });
      baseById.forEach((_, id) => {
        if (!curById.has(id)) {
          if (overwrite || !(meta[id] && meta[id].d)) { meta[id] = { t: writeAt, d: 1 }; changed = true; }
        }
      });
    });
    SCALARS.forEach(k => {
      if (stableStringify(state[k]) !== stableStringify(base[k])) {
        if (overwrite || !sync.scalars[k]) { sync.scalars[k] = { t: writeAt }; changed = true; }
      }
    });
    return changed;
  }

  function stampLocalChanges() {
    const state = NT.state;
    if (!state || typeof state !== 'object') return;
    const writeAt = nextTimestamp(cloud._lastStamp || cloud._localWriteAt);
    cloud._lastStamp = writeAt;
    cloud._localWriteAt = writeAt;
    cloud._dirty = true;
    try { localStorage.setItem(LOCAL_WRITE_KEY, writeAt); } catch { /* ignore */ }
    if (cloud._syncBase) diffAgainstBase(writeAt);
  }

  // One-time reconciliation for data written by older app versions (no
  // per-record timestamps): turn differences vs the last cloud snapshot into
  // timestamped edits/tombstones using the device's last write time.
  function reconcileLocalWithBase() {
    if (!cloud._syncBase || !NT.state) return false;
    const stamp = cloud._localWriteAt || nextTimestamp(null);
    const changed = diffAgainstBase(stamp, { overwrite: false });
    if (changed) {
      cloud._dirty = true;
      try { localStorage.setItem(NT.STORAGE_KEY, JSON.stringify(NT.state)); } catch { /* ignore */ }
    }
    return changed;
  }

  /* ------------------------------------------------------------
     MERGE: union of records; for the same id, latest timestamp
     wins. Deletions are tombstones so they propagate too.
     ------------------------------------------------------------ */
  function sideView(state, col, id, fallback) {
    const arr = Array.isArray(state[col]) ? state[col] : [];
    const rec = arr.find(r => r && r.id === id) || null;
    const meta = (state._sync && state._sync.meta && state._sync.meta[col] && state._sync.meta[col][id]) || null;
    return {
      rec,
      tombstone: !rec && !!(meta && meta.d),
      explicitStamp: (meta && typeof meta.t === 'string') ? meta.t : null,
      stamp: (meta && typeof meta.t === 'string') ? meta.t : fallback
    };
  }

  function compareStamps(localStamp, remoteStamp, localDirty) {
    if (localStamp && remoteStamp) {
      if (localStamp === remoteStamp) return 'tie';
      return localStamp > remoteStamp ? 'local' : 'remote';
    }
    if (localStamp && !remoteStamp) return 'local';
    if (!localStamp && remoteStamp) return 'remote';
    return localDirty ? 'local' : 'remote';
  }

  function pickWinner(col, id, l, r, hints) {
    const inBase = !!(hints.baseHas && hints.baseHas(col, id));
    // A device that simply never had the record does not delete it.
    if (l.rec && !r.rec && !r.tombstone) {
      // It existed at the last sync and is now missing from the cloud copy:
      // treat as a legacy remote deletion unless this device edited it later.
      if (inBase && l.stamp && hints.remoteUpdatedAt && l.stamp > hints.remoteUpdatedAt) return 'local';
      if (inBase) return 'remote';
      return 'local';
    }
    if (r.rec && !l.rec && !l.tombstone) {
      // It existed at the last sync and is missing locally: legacy local
      // deletion wins unless the remote has an explicit newer edit.
      if (inBase && r.explicitStamp && hints.localWriteAt && r.explicitStamp > hints.localWriteAt) return 'remote';
      if (inBase) return 'local';
      return 'remote';
    }
    const cmp = compareStamps(l.stamp, r.stamp, hints.localDirty);
    if (cmp !== 'tie') return cmp;
    if (l.tombstone !== r.tombstone) return l.tombstone ? 'local' : 'remote';
    if (!l.tombstone && !r.tombstone) {
      return stableStringify(l.rec) >= stableStringify(r.rec) ? 'local' : 'remote';
    }
    return 'local';
  }

  function mergeStates(local, remote, hints) {
    if (!remote) return normalizeState(clone(local));
    const h = hints || {};
    const localFallback = h.localDirty
      ? (h.localWriteAt || null)
      : (h.lastSyncedAt || null);
    const remoteFallback = h.remoteUpdatedAt || null;
    const base = h.base || null;
    const baseMaps = {};
    COLLECTIONS.forEach(col => {
      baseMaps[col] = new Set((Array.isArray(base && base[col]) ? base[col] : []).filter(r => r && r.id).map(r => r.id));
    });
    h.baseHas = (col, id) => baseMaps[col].has(id);
    const merged = normalizeState(clone(local));
    const sync = syncMetaOf(merged);
    sync.meta = {};
    sync.scalars = {};

    COLLECTIONS.forEach(col => {
      const lMap = new Map((Array.isArray(local[col]) ? local[col] : []).filter(r => r && r.id).map(r => [r.id, r]));
      const rMap = new Map((Array.isArray(remote[col]) ? remote[col] : []).filter(r => r && r.id).map(r => [r.id, r]));
      const lMeta = (local._sync && local._sync.meta && local._sync.meta[col]) || {};
      const rMeta = (remote._sync && remote._sync.meta && remote._sync.meta[col]) || {};
      const ids = new Set([...lMap.keys(), ...rMap.keys(), ...Object.keys(lMeta), ...Object.keys(rMeta)]);
      const out = [];
      const outMeta = {};

      ids.forEach(id => {
        const l = sideView(local, col, id, localFallback);
        const r = sideView(remote, col, id, remoteFallback);
        if (!l.rec && !r.rec && !l.tombstone && !r.tombstone) return;
        const winner = pickWinner(col, id, l, r, h);
        const chosen = winner === 'local' ? l : r;
        const stamp = chosen.stamp || nextTimestamp(null);
        if (chosen.rec) {
          out.push(clone(chosen.rec));
          outMeta[id] = { t: stamp };
        } else if (chosen.tombstone) {
          if (Date.now() - Date.parse(stamp) < TOMBSTONE_MAX_AGE_MS) outMeta[id] = { t: stamp, d: 1 };
        }
      });

      merged[col] = out;
      sync.meta[col] = outMeta;
    });

    SCALARS.forEach(k => {
      const lm = local._sync && local._sync.scalars && local._sync.scalars[k];
      const rm = remote._sync && remote._sync.scalars && remote._sync.scalars[k];
      const ls = (lm && lm.t) ? lm.t : localFallback;
      const rs = (rm && rm.t) ? rm.t : remoteFallback;
      const cmp = compareStamps(ls, rs, h.localDirty);
      const winner = cmp === 'local' ? local : remote;
      merged[k] = winner[k] !== undefined ? winner[k] : (local[k] !== undefined ? local[k] : remote[k]);
      sync.scalars[k] = { t: (cmp === 'local' ? ls : (cmp === 'remote' ? rs : ls)) || nextTimestamp(null) };
    });

    return normalizeState(merged);
  }

  function businessData(state) {
    const out = {};
    COLLECTIONS.concat(SCALARS).forEach(k => { out[k] = state[k]; });
    return stableStringify(out);
  }

  function applyMergedLocally(merged, { advanceBase = true } = {}) {
    const changed = !NT.state || businessData(NT.state) !== businessData(merged);
    NT.state = normalizeState(clone(merged));
    if (NT.applyTheme) NT.applyTheme(NT.state.theme || 'light');
    if (NT.applyTranslations) NT.applyTranslations();
    try { localStorage.setItem(NT.STORAGE_KEY, JSON.stringify(NT.state)); } catch { /* ignore */ }
    cacheCloudState(NT.state);
    // The baseline only advances once the state is confirmed by the cloud
    // (successful push) or when applying a pure remote pull.
    if (advanceBase) saveSyncBase(NT.state);
    return changed;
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

  // Lightweight check used by frequent polling: only the row timestamp, so an
  // unchanged cloud state costs a few bytes instead of the whole JSON blob.
  async function fetchRemoteMeta() {
    const sb = getClient();
    if (!sb || !cloud.user) return null;
    const { data, error } = await sb
      .from('user_state')
      .select('updated_at')
      .eq('user_id', cloud.user.id)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }

  function sameInstant(a, b) {
    if (!a || !b) return false;
    const ta = Date.parse(a), tb = Date.parse(b);
    if (!isNaN(ta) && !isNaN(tb)) return ta === tb;
    return String(a) === String(b);
  }

  async function writeMerged(merged, remote, nowTs) {
    const sb = getClient();
    if (!sb || !cloud.user) return { ok: false, error: new Error('No Supabase client') };
    if (!remote) {
      const { data, error } = await sb.from('user_state')
        .insert({ user_id: cloud.user.id, state: merged, updated_at: nowTs })
        .select('updated_at');
      if (error) return { ok: false, error };
      return { ok: true, updatedAt: (data && data[0] && data[0].updated_at) || nowTs };
    }

    // Conditional update prevents lost writes when both devices push simultaneously.
    const { data, error } = await sb.from('user_state')
      .update({ state: merged, updated_at: nowTs })
      .eq('user_id', cloud.user.id)
      .eq('updated_at', remote.updated_at)
      .select('updated_at');
    if (!error && Array.isArray(data) && data.length) {
      return { ok: true, updatedAt: data[0].updated_at || nowTs };
    }
    if (error) return { ok: false, error };

    // Zero rows: either a concurrent write happened, or the DB normalizes/triggers updated_at.
    const check = await fetchRemoteState();
    if (check && check.updated_at !== remote.updated_at) {
      return { ok: false, conflict: true, error: new Error('Concurrent cloud update') };
    }
    const { data: d2, error: e2 } = await sb.from('user_state')
      .update({ state: merged, updated_at: nowTs })
      .eq('user_id', cloud.user.id)
      .select('updated_at');
    if (e2) return { ok: false, error: e2 };
    return { ok: true, updatedAt: (d2 && d2[0] && d2[0].updated_at) || nowTs };
  }

  let syncRun = null;
  async function syncCycle(reason) {
    if (!isCloudActive() || !NT.state) return false;
    if (cloud._baseReady) {
      try { await Promise.race([cloud._baseReady, new Promise(r => setTimeout(r, 3000))]); } catch { /* ignore */ }
    }
    if (syncRun) {
      cloud._resyncRequested = true;
      return syncRun;
    }
    syncRun = (async () => {
      cloud.syncing = true;
      cloud.lastError = null;
      renderSyncStatus();
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          // Fast path for frequent polls: if nothing is pending locally and the
          // cloud row timestamp matches what we last synced, skip the big read.
          if (!cloud._dirty && cloud.lastSyncedAt) {
            const meta = await fetchRemoteMeta();
            if (meta && sameInstant(meta.updated_at, cloud.lastSyncedAt)) {
              cloud.lastError = null;
              break;
            }
          }
          const remote = await fetchRemoteState();
          const remoteState = remote && remote.state && typeof remote.state === 'object'
            ? normalizeState(remote.state)
            : null;
          const merged = mergeStates(NT.state, remoteState, {
            remoteUpdatedAt: remote ? remote.updated_at : null,
            localDirty: cloud._dirty,
            localWriteAt: cloud._localWriteAt,
            lastSyncedAt: cloud.lastSyncedAt,
            deviceId: cloud.deviceId,
            base: cloud._syncBase
          });
          // Push when: local writes are pending, the cloud row does not exist
          // yet, or the merge produced data the cloud does not have (e.g.
          // pre-existing local data on first sign-in).
          const pushNeeded = cloud._dirty
            || !remoteState
            || businessData(merged) !== businessData(remoteState);
          // For pushes, hold the baseline at the last confirmed cloud state
          // until the write succeeds, so a conflict retry re-merges correctly.
          const changed = applyMergedLocally(merged, { advanceBase: !pushNeeded });
          if (changed && NT.renderAll) NT.renderAll();

          if (!pushNeeded) {
            cloud.lastSyncedAt = (remote && remote.updated_at) || cloud.lastSyncedAt;
            cloud.lastError = null;
            break;
          }

          const nowTs = nextTimestamp(remote && remote.updated_at);
          const res = await writeMerged(merged, remote, nowTs);
          if (res.ok) {
            cloud.lastSyncedAt = res.updatedAt || nowTs;
            cloud._dirty = false;
            cloud._localWriteAt = null;
            cloud._lastStamp = null;
            try { localStorage.removeItem(LOCAL_WRITE_KEY); } catch { /* ignore */ }
            saveSyncBase(NT.state); // confirmed by the cloud
            cloud.lastError = null;
            break;
          }
          if (attempt === 2) throw res.error || new Error('Cloud sync conflict');
        }
        return true;
      } catch (err) {
        cloud.lastError = err && err.message ? err.message : String(err);
        console.warn('[NutriTrackBE] Cloud sync failed:', err);
        // Offline fallback: keep cached cloud copy if local has no unsynced edits.
        if (!cloud._dirty) {
          const cached = readCloudCache(cloud.user.id);
          if (cached && businessData(cached) !== businessData(NT.state)) {
            if (applyMergedLocally(cached) && NT.renderAll) NT.renderAll();
          }
        }
        return false;
      } finally {
        cloud.syncing = false;
        renderSyncStatus();
        if (cloud._resyncRequested) {
          cloud._resyncRequested = false;
          setTimeout(() => syncCycle('queued'), 100);
        }
      }
    })();
    try { return await syncRun; } finally { syncRun = null; }
  }

  function schedulePush(reason) {
    if (!isCloudActive() || !NT.state) return;
    if (!cloud._dirty) stampLocalChanges();
    clearTimeout(cloud._saveTimer);
    cloud._saveTimer = setTimeout(() => {
      cloud._saveTimer = null;
      syncCycle(reason || 'auto').catch(e => console.warn('[NutriTrackBE] auto sync failed:', e));
    }, PUSH_DEBOUNCE_MS);
  }

  function startPolling() {
    stopPolling();
    cloud._pollTimer = setInterval(() => {
      if (isCloudActive() && !document.hidden) {
        syncCycle('poll').catch(e => console.warn('[NutriTrackBE] poll sync failed:', e));
      }
    }, POLL_INTERVAL_MS);
  }

  function stopPolling() {
    if (cloud._pollTimer) { clearInterval(cloud._pollTimer); cloud._pollTimer = null; }
  }

  function onWake() {
    if (isCloudActive() && !document.hidden) {
      syncCycle('wake').catch(e => console.warn('[NutriTrackBE] wake sync failed:', e));
    }
  }

  // Best-effort immediate flush when the tab/app is hidden, so a write made
  // right before switching apps is not left behind the debounce timer.
  function onHide() {
    if (!document.hidden || !isCloudActive() || !cloud._dirty) return;
    if (cloud._saveTimer) { clearTimeout(cloud._saveTimer); cloud._saveTimer = null; }
    syncCycle('hide').catch(() => { /* best effort */ });
  }

  document.addEventListener('visibilitychange', () => { onWake(); onHide(); });
  window.addEventListener('focus', onWake);
  window.addEventListener('online', onWake);
  window.addEventListener('pagehide', onHide);

  async function handleAuthStateChange(event, session) {
    const sb = getClient();
    if (!sb) return;
    const user = session && session.user ? session.user : null;
    cloud.user = user;
    renderSyncStatus();

    if (cloud.mode === 'cloud' && user && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
      await syncCycle('auth');
      startPolling();
    }

    if (event === 'SIGNED_OUT') {
      stopPolling();
      cloud.lastSyncedAt = null;
      renderSyncStatus();
    }
  }

  async function init() {
    if (cloud._initPromise) return cloud._initPromise;
    cloud._initPromise = (async () => {
      cloud.enabled = configured();
      renderSyncStatus();
      if (!cloud.enabled) { if (resolveBaseReady) { resolveBaseReady(); resolveBaseReady = null; } return; }
      const sb = getClient();
      if (!sb) { if (resolveBaseReady) { resolveBaseReady(); resolveBaseReady = null; } return; }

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
      let sessionData = null;
      try {
        const res = await sb.auth.getSession();
        if (res.error) console.warn('[NutriTrackBE] getSession error:', res.error);
        sessionData = res.data;
      } catch (e) {
        console.warn('[NutriTrackBE] getSession failed:', e);
      }
      cloud.user = sessionData && sessionData.session && sessionData.session.user ? sessionData.session.user : null;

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

      // Restore the last synced snapshot for change tracking. Prefer the
      // explicit base; fall back to the last cached cloud copy (upgrades from
      // older versions) so legacy deletions are recognised instead of resurrected.
      const uid = cloud.user ? cloud.user.id : null;
      cloud._syncBase = readSyncBase(uid) || readCloudCache(uid);
      const lastLocalWrite = (() => {
        try { return localStorage.getItem(LOCAL_WRITE_KEY); } catch { return null; }
      })();
      cloud._localWriteAt = lastLocalWrite;
      if (lastLocalWrite && (!cloud._syncBase || lastLocalWrite > (cloud.lastSyncedAt || ''))) {
        cloud._dirty = true;
      }
      // Convert pre-timestamp edits/deletions vs the baseline into meta entries.
      reconcileLocalWithBase();
      if (resolveBaseReady) { resolveBaseReady(); resolveBaseReady = null; }

      if (cloud.mode === 'cloud' && cloud.user) {
        await syncCycle('init');
        startPolling();
        if (code && !cloud.lastError) NT.toast && NT.toast('Signed in. Cloud sync enabled.');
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
    stopPolling();
    if (sb) {
      try { await sb.auth.signOut(); } catch (e) { console.warn(e); }
    }
    cloud.user = null;
    cloud.lastSyncedAt = null;
    cloud.lastError = null;
    cloud._dirty = false;
    setMode('local');
    renderSyncStatus();
    NT.toast && NT.toast('Signed out. This device is back in local-only mode.');
  }

  async function useLocalMode() {
    clearTimeout(cloud._saveTimer);
    stopPolling();
    setMode('local');
    cloud._dirty = false;
    cloud.lastError = null;
    renderSyncStatus();
    NT.toast && NT.toast('Local-only mode enabled on this device.');
  }

  async function syncNow() {
    if (!cloud.enabled) return NT.toast && NT.toast('Cloud sync is not configured.');
    if (!cloud.user) return NT.toast && NT.toast('Sign in first to sync.');
    const ok = await syncCycle('manual');
    NT.toast && NT.toast(ok ? 'Cloud sync complete.' : 'Cloud sync failed.');
  }

  function statusText() {
    if (!cloud.enabled) return NT.t ? NT.t('cloud.statusUnavailable') : 'Unavailable';
    if (cloud.mode !== 'cloud') return NT.t ? NT.t('cloud.statusLocal') : 'This device only';
    if (!cloud.user) return NT.t ? NT.t('cloud.statusSignedOut') : 'Not signed in';
    if (cloud.syncing) return NT.t ? NT.t('cloud.statusSyncing') : 'Syncing…';
    if (cloud.lastError) return NT.t ? NT.t('cloud.statusError') : 'Sync error';
    if (cloud.lastSyncedAt) return NT.t ? NT.t('cloud.statusSynced') : 'Synced';
    return NT.t ? NT.t('cloud.statusConnected') : 'Connected';
  }

  function renderSyncStatus() {
    const el = document.getElementById('cloudSyncStatus');
    if (el) {
      el.textContent = statusText();
      if (cloud.lastError) el.title = cloud.lastError;
      else if (cloud.lastSyncedAt && NT.t) {
        el.title = NT.t('cloud.lastSyncedAt', { time: new Date(cloud.lastSyncedAt).toLocaleTimeString() });
      } else {
        el.title = '';
      }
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
    cloudStampLocalChanges: stampLocalChanges,
    cloudReconcile: reconcileLocalWithBase,
    cloudSyncCycle: syncCycle,
    cloudMergeStates: mergeStates,
    cloudIsActive: isCloudActive,
    cloudRenderStatus: renderSyncStatus,
  });
})();
