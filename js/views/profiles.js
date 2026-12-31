/* ============================================================
   VIEW: PROFILES, HEADER SWITCHER & BACKUP / DATA TOOLS
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let editingProfileId = null;

  function getEffectiveCurrentWeight(p) {
    if (!p) return null;
    const logs = (NT.state.weightLogs || [])
      .filter(w => w.profileId === p.id)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
    if (logs.length) return Number(logs[logs.length - 1].weight);
    const cw = Number(p.currentWeight);
    if (!isNaN(cw) && cw > 0) return cw;
    const sw = Number(p.startWeight);
    if (!isNaN(sw) && sw > 0) return sw;
    return null;
  }

  function renderHeaderProfiles() {
    // The top-bar profile switcher was removed; switching is done from the
    // Profile view. Keep this as a safe no-op for older markup/callers.
    const sel = document.getElementById('headerProfileSelect');
    if (!sel) return;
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
  const headerProfileSelect = document.getElementById('headerProfileSelect');
  if (headerProfileSelect) {
    headerProfileSelect.addEventListener('change', (e) => {
      if (!e.target.value) return;
      NT.state.activeProfileId = e.target.value;
      NT.saveState();
      NT.renderAll();
    });
  }

  function activityLabel(v) {
    const n = Number(v);
    if (n <= 1.2) return NT.t('prof.actSed');
    if (n <= 1.375) return NT.t('prof.actLight');
    if (n <= 1.55) return NT.t('prof.actMod');
    return NT.t('prof.actVery');
  }

  function renderActiveProfileDetails() {
    const { t, escapeHtml, round1 } = NT;
    const box = document.getElementById('activeProfileDetails');
    const editBtn = document.getElementById('editActiveProfileBtn');
    const p = NT.getActiveProfile();
    if (!p) {
      if (editBtn) editBtn.style.display = 'none';
      box.innerHTML = `<div class="text-sm text-subtle">${escapeHtml(t('prof.noActive'))}</div>`;
      return;
    }
    if (editBtn) editBtn.style.display = '';
    const currentW = getEffectiveCurrentWeight(p);
    const m = NT.calcMetrics(p);
    const startW = Number(p.startWeight);
    const rows = [
      [t('prof.name'), p.name],
      [t('prof.dob'), p.dob || '—'],
      [t('prof.sex'), p.sex === 'female' ? t('prof.female') : t('prof.male')],
      [t('prof.height'), `${p.height} cm`],
      [t('prof.startWeightLabel'), (!isNaN(startW) && startW > 0) ? `${round1(startW)} kg` : '—'],
      [t('prof.currShort'), currentW ? `${round1(currentW)} kg` : '—'],
      [t('prof.targetShort'), `${round1(Number(p.targetWeight))} kg`],
      [t('prof.activity'), activityLabel(p.activity)],
      [t('prof.goalShort'), `${Number(p.goalRate)} kg/wk`],
      [t('prof.proteinKg'), `${Number(p.proteinPerKg)} g/kg`],
      [t('dash.tdee'), `${m.tdee} kcal/day`],
      [t('dash.bmr'), `${m.bmr} kcal/day`],
    ];
    box.innerHTML = rows.map(([label, value]) => `
      <div class="profile-detail">
        <div class="profile-detail-label">${escapeHtml(label)}</div>
        <div class="profile-detail-value">${escapeHtml(String(value))}</div>
      </div>
    `).join('');
  }

  function renderProfiles() {
    const { t, escapeHtml, round1 } = NT;
    const banner = document.getElementById('noProfileBanner');
    if (banner) banner.style.display = NT.hasProfile() ? 'none' : 'block';
    const tbody = document.getElementById('profilesTableBody');
    if (!NT.state.profiles.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-subtle text-sm" style="text-align:center; padding:18px;">${escapeHtml(t('prof.emptyList'))}</td></tr>`;
      renderActiveProfileDetails();
      return;
    }
    tbody.innerHTML = NT.state.profiles.map(p => {
      const currentW = getEffectiveCurrentWeight(p);
      return `
      <tr>
        <td class="fw-700">${escapeHtml(p.name)} ${p.id === NT.state.activeProfileId ? `<span class="badge badge-accent">${escapeHtml(t('prof.active'))}</span>` : ''}</td>
        <td>${p.sex === 'female' ? escapeHtml(t('prof.female')) : escapeHtml(t('prof.male'))}</td>
        <td>${p.height} cm</td>
        <td>${currentW ? `${round1(currentW)} kg` : '—'}</td>
        <td>${round1(Number(p.targetWeight))} kg</td>
        <td>${Number(p.goalRate)} kg/wk</td>
        <td>
          <button class="btn btn-secondary btn-sm" data-useprof="${p.id}">${escapeHtml(t('btn.use'))}</button>
          <button class="btn btn-secondary btn-sm" data-editprof="${p.id}">${escapeHtml(t('btn.edit'))}</button>
          ${NT.state.profiles.length > 1 ? `<button class="btn btn-danger btn-sm" data-delprof="${p.id}">✕</button>` : ''}
        </td>
      </tr>
    `;}).join('');
    renderActiveProfileDetails();
  }

  function openProfileModal(mode, profile) {
    const { t } = NT;
    editingProfileId = mode === 'edit' && profile ? profile.id : null;
    document.getElementById('profileModalTitle').textContent = mode === 'edit' ? t('prof.editTitle') : t('prof.createTitle');
    document.getElementById('profileModalSubtitle').textContent = mode === 'edit'
      ? t('prof.editSubtitle')
      : t('prof.createSubtitle');

    const weightField = document.getElementById('profWeightField');
    const weightHelp = document.getElementById('profWeightHelp');
    const editNote = document.getElementById('profEditWeightNote');

    document.getElementById('profName').value = profile ? profile.name : '';
    document.getElementById('profDob').value = profile ? profile.dob : '';
    document.getElementById('profSex').value = profile ? profile.sex : 'male';
    document.getElementById('profHeight').value = profile ? profile.height : '';
    document.getElementById('profTargetW').value = profile ? profile.targetWeight : '';
    document.getElementById('profActivity').value = profile ? String(profile.activity) : '1.2';
    document.getElementById('profGoalRate').value = profile ? String(profile.goalRate) : '-0.5';
    document.getElementById('profProteinKg').value = profile ? String(profile.proteinPerKg) : '1.7';

    if (mode === 'edit') {
      weightField.style.display = 'none';
      editNote.style.display = 'block';
      const cw = getEffectiveCurrentWeight(profile);
      editNote.textContent = t('prof.editWeightNote', { weight: cw ? NT.round1(cw) : '—' });
    } else {
      weightField.style.display = '';
      weightHelp.textContent = t('prof.weightHelp');
      editNote.style.display = 'none';
      document.getElementById('profWeight').value = '';
    }

    NT.openModal('profileModal');
  }

  document.getElementById('profilesTableBody').addEventListener('click', (e) => {
    const use = e.target.closest('[data-useprof]');
    if (use) { NT.state.activeProfileId = use.dataset.useprof; NT.saveState(); NT.renderAll(); return; }
    const ed = e.target.closest('[data-editprof]');
    if (ed) {
      const p = NT.state.profiles.find(x => x.id === ed.dataset.editprof);
      if (!p) return;
      openProfileModal('edit', p);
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

  document.getElementById('newProfileBtn').addEventListener('click', () => openProfileModal('create', null));
  document.getElementById('editActiveProfileBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    if (!p) return;
    openProfileModal('edit', p);
  });

  document.getElementById('saveProfileBtn').addEventListener('click', () => {
    const name = document.getElementById('profName').value.trim();
    const dob = document.getElementById('profDob').value;
    const height = Number(document.getElementById('profHeight').value);
    const targetWeight = Number(document.getElementById('profTargetW').value);
    const weightInput = Number(document.getElementById('profWeight').value);
    const isEdit = !!editingProfileId;

    if (!name || !dob || !height || !targetWeight || (!isEdit && !weightInput)) {
      return NT.toast(NT.t('toast.profRequired'));
    }

    const baseData = {
      name,
      dob,
      sex: document.getElementById('profSex').value,
      height,
      targetWeight,
      activity: Number(document.getElementById('profActivity').value) || 1.2,
      goalRate: Number(document.getElementById('profGoalRate').value) || -0.5,
      proteinPerKg: Number(document.getElementById('profProteinKg').value) || 1.7
    };

    const wasFirstProfile = !NT.hasProfile();
    if (isEdit) {
      const p = NT.state.profiles.find(x => x.id === editingProfileId);
      if (p) {
        Object.assign(p, baseData);
        // Keep existing/current weight fields intact (weight history is source of truth).
        if (!p.startWeight && p.currentWeight) p.startWeight = p.currentWeight;
      }
    } else {
      const np = {
        id: NT.uid('prof'),
        ...baseData,
        startWeight: weightInput,
        currentWeight: weightInput
      };
      NT.state.profiles.push(np);
      NT.state.activeProfileId = np.id;
      // Seed initial weight log for consistency with the "weight comes from logs" model
      NT.state.weightLogs.push({
        id: NT.uid('w'),
        profileId: np.id,
        date: NT.todayStr(),
        weight: NT.round1(weightInput),
        note: 'Initial profile weight'
      });
    }
    NT.saveState();
    NT.closeModal('profileModal');
    editingProfileId = null;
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
    NT.saveState();
    NT.switchView('profiles');
    NT.toast(NT.t('toast.dataCleared'));
  });

  Object.assign(NT, { renderHeaderProfiles, renderProfiles });
})();
