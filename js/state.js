/* ============================================================
   STATE, PERSISTENCE, THEME, LANGUAGE & METRIC CALCULATIONS
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  const STORAGE_KEY = 'nutritrack_be_v1';

  NT.STORAGE_KEY = STORAGE_KEY;
  NT.state = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      NT.state = raw ? JSON.parse(raw) : NT.createEmptyState();
      if (!NT.state || typeof NT.state !== 'object') NT.state = NT.createEmptyState();
      if (NT.state.lang !== 'nl' && NT.state.lang !== 'en') NT.state.lang = 'en';
      ['profiles', 'customFoods', 'favorites', 'exercisePresets', 'batches', 'foodLogs', 'exerciseLogs', 'weightLogs'].forEach(k => {
        if (!Array.isArray(NT.state[k])) NT.state[k] = [];
      });
      if (NT.state.profiles.length && !NT.state.profiles.some(p => p.id === NT.state.activeProfileId)) {
        NT.state.activeProfileId = NT.state.profiles[0].id;
      } else if (!NT.state.profiles.length) {
        NT.state.activeProfileId = null;
      }
    } catch {
      NT.state = NT.createEmptyState();
    }
    applyTheme(NT.state.theme || 'light');
    NT.applyTranslations();
  }

  function saveState() {
    // Track create/edit/delete timestamps for conflict-aware cloud merges
    if (typeof NT.cloudStampLocalChanges === 'function') NT.cloudStampLocalChanges();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(NT.state));
    } catch {
      NT.toast(NT.t('toast.saveError'));
    }
    // Optional cloud sync (pushes automatically when signed in)
    if (typeof NT.cloudSchedulePush === 'function') NT.cloudSchedulePush('save');
  }

  function applyTheme(theme) {
    NT.state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', NT.state.theme);
    document.getElementById('themeToggle').textContent = NT.state.theme === 'dark' ? '☀️' : '🌙';
  }

  function setLanguage(lang) {
    NT.state.lang = lang === 'nl' ? 'nl' : 'en';
    saveState();
    NT.applyTranslations();
    NT.renderAll();
    NT.toast(NT.t('toast.langSwitched'));
  }

  function hasProfile() {
    return Array.isArray(NT.state && NT.state.profiles) && NT.state.profiles.length > 0;
  }

  function getActiveProfile() {
    if (!hasProfile()) return null;
    return NT.state.profiles.find(p => p.id === NT.state.activeProfileId) || NT.state.profiles[0];
  }

  function getEffectiveCurrentWeight(p) {
    if (!p) return 70;
    const logs = (NT.state && Array.isArray(NT.state.weightLogs) ? NT.state.weightLogs : [])
      .filter(w => w.profileId === p.id)
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (logs.length) {
      const lw = Number(logs[logs.length - 1].weight);
      if (!isNaN(lw) && lw > 0) return lw;
    }
    const cw = Number(p.currentWeight);
    if (!isNaN(cw) && cw > 0) return cw;
    const sw = Number(p.startWeight);
    if (!isNaN(sw) && sw > 0) return sw;
    return 70;
  }

  function calcMetrics(p) {
    const dob = p.dob ? new Date(p.dob + 'T12:00:00') : null;
    const age = (dob && !isNaN(dob.getTime()))
      ? Math.max(10, Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000)))
      : 30;
    const w = getEffectiveCurrentWeight(p);
    const h = Number(p.height) || 170;
    const bmr = Math.round(10 * w + 6.25 * h - 5 * age + (p.sex === 'female' ? -161 : 5));
    const tdee = Math.round(bmr * (Number(p.activity) || 1.2));
    const dailyDelta = Math.round((Number(p.goalRate) || -0.5) * 7700 / 7);
    const targetKcal = Math.max(1200, tdee + dailyDelta);
    const proteinTarget = Math.round(w * (Number(p.proteinPerKg) || 1.7));
    const fatTarget = Math.round((targetKcal * 0.25) / 9);
    const carbTarget = Math.max(0, Math.round((targetKcal - proteinTarget * 4 - fatTarget * 9) / 4));
    return { age, bmr, tdee, dailyDeficitGoal: Math.abs(dailyDelta), targetKcal, proteinTarget, fatTarget, carbTarget };
  }

  function getDaySummary(pid, dateStr) {
    const foods = NT.state.foodLogs.filter(f => f.profileId === pid && f.date === dateStr);
    const exs = NT.state.exerciseLogs.filter(e => e.profileId === pid && e.date === dateStr);
    const intake = foods.reduce((a, f) => ({
      kcal: a.kcal + (Number(f.kcal) || 0),
      p: a.p + (Number(f.p) || 0),
      c: a.c + (Number(f.c) || 0),
      f: a.f + (Number(f.f) || 0)
    }), { kcal: 0, p: 0, c: 0, f: 0 });
    intake.kcal = Math.round(intake.kcal);
    intake.p = NT.round1(intake.p);
    intake.c = NT.round1(intake.c);
    intake.f = NT.round1(intake.f);
    const burned = Math.round(exs.reduce((a, e) => a + (Number(e.kcal) || 0), 0));
    return { foods, exs, intake, burned, net: intake.kcal - burned };
  }

  function estimateExKcal(activity, distanceKm, minutes, weightKg) {
    const w = Number(weightKg) || 90;
    const dist = Number(distanceKm) || 0;
    const min = Number(minutes) || 0;
    const distFactor = { Walk: 0.72, Jog: 1.03, Cycling: 0.35 };
    const metFactor = { Walk: 3.5, Jog: 8.0, Cycling: 6.8 };
    if (dist > 0) return Math.round(w * dist * (distFactor[activity] ?? 0.72));
    const met = metFactor[activity] ?? 3.5;
    return Math.round((met * 3.5 * w / 200) * min);
  }

  function getMissingDates(pid) {
    const dates = NT.state.foodLogs.filter(f => f.profileId === pid).map(f => f.date).sort();
    if (!dates.length) return [];
    const loggedSet = new Set(dates);
    const yesterday = NT.shiftDate(NT.todayStr(), -1);
    const missing = [];
    let cur = dates[0];
    while (cur <= yesterday) {
      if (!loggedSet.has(cur)) missing.push(cur);
      cur = NT.shiftDate(cur, 1);
    }
    return missing.reverse();
  }

  Object.assign(NT, {
    loadState,
    saveState,
    applyTheme,
    setLanguage,
    hasProfile,
    getActiveProfile,
    getEffectiveCurrentWeight,
    calcMetrics,
    getDaySummary,
    estimateExKcal,
    getMissingDates
  });
})();
