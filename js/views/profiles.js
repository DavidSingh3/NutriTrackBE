/* ============================================================
   VIEW: PROFILES, HEADER SWITCHER & BACKUP / DATA TOOLS
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let editingProfileId = null;

  function renderHeaderProfiles() {
    const sel = document.getElementById('headerProfileSelect');
    if (!NT.hasProfile()) {
      sel.innerHTML = `<option value="">${NT.escapeHtml(NT.t('prof.noProfile'))}</option>`;
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    sel.innerHTML = NT.state.profiles.map(p =>
      `<option value="${p.id}" ${p.id === NT.state.activeProfileId ? 'selected' : ''}>${NT.escapeHtml(p.name)}</option>`
    ).join('');
  }
  document.getElementById('headerProfileSelect').addEventListener('change', (e) => {
    if (!e.target.value) return;
    NT.state.activeProfileId = e.target.value;
    NT.saveState();
    NT.renderAll();
  });

  function renderProfiles() {
    const { t, escapeHtml } = NT;
    const banner = document.getElementById('noProfileBanner');
    if (banner) banner.style.display = NT.hasProfile() ? 'none' : 'block';
    const tbody = document.getElementById('profilesTableBody');
    if (!NT.state.profiles.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-subtle text-sm" style="text-align:center; padding:18px;">${escapeHtml(t('prof.emptyList'))}</td></tr>`;
      return;
    }
    tbody.innerHTML = NT.state.profiles.map(p => `
      <tr>
        <td class="fw-700">${escapeHtml(p.name)} ${p.id === NT.state.activeProfileId ? `<span class="badge badge-accent">${escapeHtml(t('prof.active'))}</span>` : ''}</td>
        <td>${p.sex === 'female' ? escapeHtml(t('prof.female')) : escapeHtml(t('prof.male'))}</td>
        <td>${p.height} cm</td><td>${p.currentWeight} kg</td><td>${p.targetWeight} kg</td><td>${p.goalRate} kg/wk</td>
        <td>
          <button class="btn btn-secondary btn-sm" data-useprof="${p.id}">${escapeHtml(t('btn.use'))}</button>
          <button class="btn btn-secondary btn-sm" data-editprof="${p.id}">${escapeHtml(t('btn.edit'))}</button>
          ${NT.state.profiles.length > 1 ? `<button class="btn btn-danger btn-sm" data-delprof="${p.id}">✕</button>` : ''}
        </td>
      </tr>
    `).join('');
  }

  document.getElementById('profilesTableBody').addEventListener('click', (e) => {
    const use = e.target.closest('[data-useprof]');
    if (use) { NT.state.activeProfileId = use.dataset.useprof; NT.saveState(); NT.renderAll(); return; }
    const ed = e.target.closest('[data-editprof]');
    if (ed) {
      const p = NT.state.profiles.find(x => x.id === ed.dataset.editprof);
      if (!p) return;
      editingProfileId = p.id;
      document.getElementById('profName').value = p.name;
      document.getElementById('profDob').value = p.dob;
      document.getElementById('profSex').value = p.sex;
      document.getElementById('profHeight').value = p.height;
      document.getElementById('profStartW').value = p.startWeight;
      document.getElementById('profCurrW').value = p.currentWeight;
      document.getElementById('profTargetW').value = p.targetWeight;
      document.getElementById('profActivity').value = p.activity;
      document.getElementById('profGoalRate').value = p.goalRate;
      document.getElementById('profProteinKg').value = p.proteinPerKg;
      NT.toast(NT.t('toast.editingProf', { name: p.name }));
      return;
    }
    const del = e.target.closest('[data-delprof]');
    if (del && NT.state.profiles.length > 1) {
      NT.state.profiles = NT.state.profiles.filter(x => x.id !== del.dataset.delprof);
      if (NT.state.activeProfileId === del.dataset.delprof) NT.state.activeProfileId = NT.state.profiles[0].id;
      NT.saveState();
      NT.renderAll();
    }
  });

  function clearProfileForm() {
    editingProfileId = null;
    ['profName', 'profDob', 'profHeight', 'profStartW', 'profCurrW', 'profTargetW'].forEach(id => {
      document.getElementById(id).value = '';
    });
  }

  document.getElementById('newProfileBtn').addEventListener('click', clearProfileForm);

  document.getElementById('saveProfileBtn').addEventListener('click', () => {
    const name = document.getElementById('profName').value.trim();
    const dob = document.getElementById('profDob').value;
    const height = Number(document.getElementById('profHeight').value);
    const startWeight = Number(document.getElementById('profStartW').value);
    const currentWeight = Number(document.getElementById('profCurrW').value) || startWeight;
    const targetWeight = Number(document.getElementById('profTargetW').value);
    if (!name || !dob || !height || !startWeight || !targetWeight) {
      return NT.toast(NT.t('toast.profRequired'));
    }
    const data = {
      name,
      dob,
      sex: document.getElementById('profSex').value,
      height,
      startWeight,
      currentWeight,
      targetWeight,
      activity: Number(document.getElementById('profActivity').value) || 1.2,
      goalRate: Number(document.getElementById('profGoalRate').value) || -0.5,
      proteinPerKg: Number(document.getElementById('profProteinKg').value) || 1.7
    };
    const wasFirstProfile = !NT.hasProfile();
    if (editingProfileId) {
      const p = NT.state.profiles.find(x => x.id === editingProfileId);
      if (p) Object.assign(p, data);
      editingProfileId = null;
    } else {
      const np = { id: NT.uid('prof'), ...data };
      NT.state.profiles.push(np);
      NT.state.activeProfileId = np.id;
    }
    NT.saveState();
    NT.renderAll();
    if (wasFirstProfile) NT.switchView('dashboard');
    NT.toast(NT.t('toast.profSaved'));
  });

  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(NT.state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nutritrack-be-backup-${NT.todayStr()}.json`;
    a.click();
    NT.toast(NT.t('toast.exported'));
  });

  document.getElementById('importJsonInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.profiles)) throw new Error('Invalid');
        NT.state = parsed;
        if (NT.state.lang !== 'nl' && NT.state.lang !== 'en') NT.state.lang = 'en';
        if (NT.state.profiles.length && !NT.state.profiles.some(p => p.id === NT.state.activeProfileId)) {
          NT.state.activeProfileId = NT.state.profiles[0].id;
        } else if (!NT.state.profiles.length) {
          NT.state.activeProfileId = null;
        }
        NT.applyTheme(NT.state.theme || 'light');
        NT.applyTranslations();
        NT.saveState();
        NT.switchView(NT.hasProfile() ? 'dashboard' : 'profiles');
        NT.toast(NT.t('toast.imported'));
      } catch {
        NT.toast(NT.t('toast.invalidJson'));
      }
    };
    reader.readAsText(file);
  });

  document.getElementById('clearDataBtn').addEventListener('click', () => {
    if (!confirm(NT.t('prof.confirmClear'))) return;
    const lang = NT.getLang();
    const theme = NT.state.theme;
    NT.state = NT.createEmptyState();
    NT.state.lang = lang;
    NT.applyTheme(theme);
    NT.applyTranslations();
    clearProfileForm();
    NT.saveState();
    NT.switchView('profiles');
    NT.toast(NT.t('toast.dataCleared'));
  });

  Object.assign(NT, { renderHeaderProfiles, renderProfiles });
})();
