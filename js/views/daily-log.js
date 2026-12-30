/* ============================================================
   VIEW: DAILY LOG, MISSING DATES & BACKFILL
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let currentLogDate = NT.todayStr();
  let comboDraft = [];

  document.getElementById('logDateInput').value = currentLogDate;
  document.getElementById('logDateInput').addEventListener('change', (e) => {
    currentLogDate = e.target.value;
    renderDailyLog();
  });
  document.getElementById('prevDateBtn').addEventListener('click', () => {
    currentLogDate = NT.shiftDate(currentLogDate, -1);
    document.getElementById('logDateInput').value = currentLogDate;
    renderDailyLog();
  });
  document.getElementById('nextDateBtn').addEventListener('click', () => {
    currentLogDate = NT.shiftDate(currentLogDate, 1);
    document.getElementById('logDateInput').value = currentLogDate;
    renderDailyLog();
  });
  document.getElementById('todayDateBtn').addEventListener('click', () => {
    currentLogDate = NT.todayStr();
    document.getElementById('logDateInput').value = currentLogDate;
    renderDailyLog();
  });

  document.getElementById('openMissingBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const missing = NT.getMissingDates(p.id);
    const sum = document.getElementById('missingModalSummary');
    const list = document.getElementById('missingDatesList');
    if (!missing.length) {
      sum.textContent = NT.t('missing.none');
      list.innerHTML = '';
    } else {
      sum.textContent = NT.t('missing.summary', { n: missing.length });
      list.innerHTML = missing.map(d => `
        <div class="flex justify-between items-center card" style="padding:10px 14px;">
          <label class="flex items-center gap-8 fw-600" style="cursor:pointer;">
            <input type="checkbox" class="missing-chk" value="${d}" checked> ${d}
          </label>
          <button class="btn btn-secondary btn-sm" data-jumpdate="${d}">${NT.escapeHtml(NT.t('missing.jump'))}</button>
        </div>
      `).join('');
    }
    NT.openModal('missingModal');
  });

  document.getElementById('missingDatesList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-jumpdate]');
    if (!btn) return;
    currentLogDate = btn.dataset.jumpdate;
    document.getElementById('logDateInput').value = currentLogDate;
    NT.closeModal('missingModal');
    renderDailyLog();
  });

  document.getElementById('backfillSelectedBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const chks = Array.from(document.querySelectorAll('.missing-chk:checked'));
    if (!chks.length) return NT.toast(NT.t('toast.noDates'));
    const loggedDates = [...new Set(NT.state.foodLogs.filter(f => f.profileId === p.id && f.source !== 'backfill').map(f => f.date))];
    if (!loggedDates.length) return NT.toast(NT.t('toast.needMeal'));
    const totals = loggedDates.reduce((a, d) => {
      const s = NT.getDaySummary(p.id, d).intake;
      return { kcal: a.kcal + s.kcal, p: a.p + s.p, c: a.c + s.c, f: a.f + s.f };
    }, { kcal: 0, p: 0, c: 0, f: 0 });
    const n = loggedDates.length;
    chks.forEach(c => {
      NT.state.foodLogs.push({
        id: NT.uid('fl'), profileId: p.id, date: c.value, name: NT.t('log.backfillName'),
        kcal: Math.round(totals.kcal / n), p: NT.round1(totals.p / n), c: NT.round1(totals.c / n), f: NT.round1(totals.f / n), source: 'backfill'
      });
    });
    NT.saveState();
    NT.closeModal('missingModal');
    NT.renderAll();
    NT.toast(NT.t('toast.backfilled', { n: chks.length }));
  });

  document.getElementById('foodSourceSelect').addEventListener('change', (e) => {
    ['batch', 'custom', 'db', 'combo'].forEach(k => {
      document.getElementById(`srcPanel-${k}`).style.display = k === e.target.value ? (k === 'combo' ? 'block' : 'grid') : 'none';
    });
  });

  function fillDbSelect(selectId, query = '') {
    const q = query.trim().toLowerCase();
    const items = NT.BELGIAN_DB.filter(x => !q || x.name.toLowerCase().includes(q) || x.cat.toLowerCase().includes(q));
    document.getElementById(selectId).innerHTML = items.map(x =>
      `<option value="${x.id}">${NT.escapeHtml(x.name)} (${x.kcal} kcal/100 g)</option>`
    ).join('');
  }
  document.getElementById('logDbSearch').addEventListener('input', (e) => fillDbSelect('logDbSelect', e.target.value));
  document.getElementById('comboIngSearch').addEventListener('input', (e) => fillDbSelect('comboIngSelect', e.target.value));

  document.getElementById('logBatchBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const b = NT.state.batches.find(x => x.id === document.getElementById('logBatchSelect').value);
    const portions = parseFloat(document.getElementById('logBatchPortions').value) || 0;
    if (!b || portions <= 0) return NT.toast(NT.t('toast.selectBatch'));
    const ratio = portions / (Number(b.totalPortions) || 1);
    NT.state.foodLogs.push({
      id: NT.uid('fl'), profileId: p.id, date: currentLogDate,
      name: NT.t('log.portionOf', { portions, label: b.portionLabel, name: b.name }),
      kcal: NT.round1(b.totals.kcal * ratio), p: NT.round1(b.totals.p * ratio), c: NT.round1(b.totals.c * ratio), f: NT.round1(b.totals.f * ratio),
      source: 'batch', batchId: b.id, portions
    });
    b.remainingPortions = NT.round1(Math.max(0, b.remainingPortions - portions));
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.batchLogged'));
  });

  document.getElementById('logCustomBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const c = NT.state.customFoods.find(x => x.id === document.getElementById('logCustomSelect').value);
    const g = parseFloat(document.getElementById('logCustomGrams').value) || 0;
    if (!c || g <= 0) return NT.toast(NT.t('toast.selectFood'));
    const r = g / 100;
    NT.state.foodLogs.push({
      id: NT.uid('fl'), profileId: p.id, date: currentLogDate,
      name: `${c.name} (${g} g)`, kcal: NT.round1(c.kcalPer100 * r), p: NT.round1(c.pPer100 * r), c: NT.round1(c.cPer100 * r), f: NT.round1(c.fPer100 * r), source: 'custom'
    });
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.customLogged'));
  });

  document.getElementById('logDbBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const f = NT.BELGIAN_DB.find(x => x.id === document.getElementById('logDbSelect').value);
    const g = parseFloat(document.getElementById('logDbGrams').value) || 0;
    if (!f || g <= 0) return NT.toast(NT.t('toast.selectFood'));
    const r = g / 100;
    NT.state.foodLogs.push({
      id: NT.uid('fl'), profileId: p.id, date: currentLogDate,
      name: `${f.name} (${g} g)`, kcal: NT.round1(f.kcal * r), p: NT.round1(f.p * r), c: NT.round1(f.c * r), f: NT.round1(f.f * r), source: 'db'
    });
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.foodLogged'));
  });

  document.getElementById('comboAddIngBtn').addEventListener('click', () => {
    const f = NT.BELGIAN_DB.find(x => x.id === document.getElementById('comboIngSelect').value);
    const g = parseFloat(document.getElementById('comboIngGrams').value) || 0;
    if (!f || g <= 0) return;
    const r = g / 100;
    comboDraft.push({ name: f.name, grams: g, kcal: NT.round1(f.kcal * r), p: NT.round1(f.p * r), c: NT.round1(f.c * r), f: NT.round1(f.f * r) });
    renderComboDraft();
  });

  function renderComboDraft() {
    const el = document.getElementById('comboIngList');
    if (!comboDraft.length) {
      el.innerHTML = `<span class="text-subtle">${NT.escapeHtml(NT.t('log.noIngs'))}</span>`;
      return;
    }
    el.innerHTML = comboDraft.map((ing, i) =>
      `<span class="badge" style="margin:2px;">${NT.escapeHtml(ing.name)} ${ing.grams} g (${ing.kcal} kcal) <button data-rmcombo="${i}" style="border:none;background:none;cursor:pointer;color:var(--danger);font-weight:700;">×</button></span>`
    ).join('');
  }
  document.getElementById('comboIngList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rmcombo]');
    if (!b) return;
    comboDraft.splice(Number(b.dataset.rmcombo), 1);
    renderComboDraft();
  });

  document.getElementById('logComboBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const name = document.getElementById('comboName').value.trim();
    if (!name || !comboDraft.length) return NT.toast(NT.t('toast.comboNeed'));
    const tot = comboDraft.reduce((a, x) => ({ kcal: a.kcal + x.kcal, p: a.p + x.p, c: a.c + x.c, f: a.f + x.f }), { kcal: 0, p: 0, c: 0, f: 0 });
    NT.state.foodLogs.push({ id: NT.uid('fl'), profileId: p.id, date: currentLogDate, name, kcal: NT.round1(tot.kcal), p: NT.round1(tot.p), c: NT.round1(tot.c), f: NT.round1(tot.f), source: 'combo' });
    if (document.getElementById('comboSaveFav').checked) {
      NT.state.favorites.push({ id: NT.uid('fav'), name, kcal: NT.round1(tot.kcal), p: NT.round1(tot.p), c: NT.round1(tot.c), f: NT.round1(tot.f) });
    }
    comboDraft = [];
    document.getElementById('comboName').value = '';
    document.getElementById('comboSaveFav').checked = false;
    renderComboDraft();
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.mealLogged'));
  });

  function updateExEstLabel() {
    const p = NT.getActiveProfile();
    const ov = document.getElementById('logExOverrideKcal').value;
    const currentWeight = (NT.getEffectiveCurrentWeight ? NT.getEffectiveCurrentWeight(p) : p.currentWeight);
    const est = ov !== '' ? Number(ov) : NT.estimateExKcal(
      document.getElementById('logExActivity').value,
      document.getElementById('logExDistance').value,
      document.getElementById('logExMinutes').value,
      currentWeight
    );
    document.getElementById('logExEstLabel').textContent = NT.t('ex.estBurn', { kcal: est });
  }
  ['logExActivity', 'logExDistance', 'logExMinutes', 'logExOverrideKcal'].forEach(id => {
    document.getElementById(id).addEventListener('input', updateExEstLabel);
  });

  document.getElementById('logExBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const activity = document.getElementById('logExActivity').value;
    const distanceKm = parseFloat(document.getElementById('logExDistance').value) || 0;
    const minutes = parseFloat(document.getElementById('logExMinutes').value) || 0;
    const ov = document.getElementById('logExOverrideKcal').value;
    const currentWeight = (NT.getEffectiveCurrentWeight ? NT.getEffectiveCurrentWeight(p) : p.currentWeight);
    const kcal = ov !== '' ? Math.round(Number(ov)) : NT.estimateExKcal(activity, distanceKm, minutes, currentWeight);
    NT.state.exerciseLogs.push({ id: NT.uid('ex'), profileId: p.id, date: currentLogDate, activity, distanceKm, minutes, kcal });
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.exLogged'));
  });

  document.getElementById('saveExPresetBtn').addEventListener('click', () => {
    const name = document.getElementById('logExPresetName').value.trim() || `${document.getElementById('logExDistance').value}km ${document.getElementById('logExActivity').value}`;
    const ov = document.getElementById('logExOverrideKcal').value;
    NT.state.exercisePresets.push({
      id: NT.uid('exp'), name,
      activity: document.getElementById('logExActivity').value,
      distanceKm: parseFloat(document.getElementById('logExDistance').value) || 0,
      minutes: parseFloat(document.getElementById('logExMinutes').value) || 0,
      overrideKcal: ov !== '' ? Number(ov) : null
    });
    document.getElementById('logExPresetName').value = '';
    NT.saveState();
    renderDailyLog();
    NT.toast(NT.t('toast.presetSaved'));
  });

  document.getElementById('logWeightBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const w = parseFloat(document.getElementById('logWeightVal').value);
    if (!w || w < 20) return NT.toast(NT.t('toast.validWeight'));
    NT.state.weightLogs.push({ id: NT.uid('w'), profileId: p.id, date: currentLogDate, weight: NT.round1(w), note: document.getElementById('logWeightNote').value.trim() });
    const latest = NT.state.weightLogs.filter(x => x.profileId === p.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest) p.currentWeight = latest.weight; // kept in sync for backward compat / exports
    document.getElementById('logWeightVal').value = '';
    document.getElementById('logWeightNote').value = '';
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.weightLogged'));
  });

  function renderDailyLog() {
    const { t, escapeHtml, round1, getActiveProfile, getDaySummary, getMissingDates } = NT;
    const p = getActiveProfile();
    if (!p) return;
    const ds = getDaySummary(p.id, currentLogDate);
    document.getElementById('missingCountBadge').textContent = getMissingDates(p.id).length;

    const favBar = document.getElementById('favoritesBar');
    favBar.innerHTML = NT.state.favorites.length
      ? NT.state.favorites.map(f => `<button class="chip" data-logfav="${f.id}">⭐ ${escapeHtml(f.name)} (${Math.round(f.kcal)} kcal)</button>`).join('')
      : `<span class="text-sm text-subtle">${escapeHtml(t('log.noFavorites'))}</span>`;

    const activeBatches = NT.state.batches.filter(b => b.profileId === p.id && !b.archived);
    document.getElementById('logBatchSelect').innerHTML = activeBatches.map(b =>
      `<option value="${b.id}">${escapeHtml(b.name)} (${b.remainingPortions}/${b.totalPortions} ${escapeHtml(b.portionLabel)})</option>`
    ).join('');
    document.getElementById('logCustomSelect').innerHTML = NT.state.customFoods.map(c =>
      `<option value="${c.id}">${escapeHtml(c.name)} (${c.kcalPer100} kcal/100 g)</option>`
    ).join('');
    fillDbSelect('logDbSelect', document.getElementById('logDbSearch').value);
    fillDbSelect('comboIngSelect', document.getElementById('comboIngSearch').value);
    renderComboDraft();

    document.getElementById('logFoodTotalLabel').textContent = t('log.totalsSummary', { kcal: ds.intake.kcal, p: ds.intake.p, c: ds.intake.c, f: ds.intake.f });
    document.getElementById('foodLogBody').innerHTML = ds.foods.map(f => `
      <tr>
        <td class="fw-600">${escapeHtml(f.name)}</td>
        <td><span class="badge">${escapeHtml(f.source || 'log')}</span></td>
        <td>${Math.round(f.kcal)}</td><td>${round1(f.p)}</td><td>${round1(f.c)}</td><td>${round1(f.f)}</td>
        <td>
          <button class="btn btn-secondary btn-sm" data-editfood="${f.id}">${escapeHtml(t('btn.edit'))}</button>
          <button class="btn btn-danger btn-sm" data-delfood="${f.id}">✕</button>
        </td>
      </tr>
    `).join('');

    const exBar = document.getElementById('exPresetsBar');
    exBar.innerHTML = NT.state.exercisePresets.length
      ? NT.state.exercisePresets.map(ep => `<button class="chip" data-logexpreset="${ep.id}">⚡ ${escapeHtml(ep.name)} (${ep.distanceKm} km / ${ep.minutes} min)</button>`).join('')
      : `<span class="text-sm text-subtle">${escapeHtml(t('ex.noPresets'))}</span>`;
    updateExEstLabel();

    function exLabel(act) {
      if (act === 'Jog') return t('ex.jog');
      if (act === 'Cycling') return t('ex.cycling');
      return t('ex.walk');
    }

    document.getElementById('exLogBody').innerHTML = ds.exs.map(e => `
      <tr>
        <td class="fw-600">${escapeHtml(exLabel(e.activity))}</td>
        <td>${e.distanceKm} km</td><td>${e.minutes} min</td><td>${e.kcal} kcal</td>
        <td>
          <button class="btn btn-secondary btn-sm" data-editex="${e.id}">${escapeHtml(t('btn.edit'))}</button>
          <button class="btn btn-danger btn-sm" data-delex="${e.id}">✕</button>
        </td>
      </tr>
    `).join('');

    const wLogs = NT.state.weightLogs.filter(w => w.profileId === p.id).sort((a, b) => b.date.localeCompare(a.date));
    document.getElementById('weightLogBody').innerHTML = wLogs.map((w, i) => {
      const prev = wLogs[i + 1];
      const delta = prev ? round1(w.weight - prev.weight) : 0;
      return `
        <tr>
          <td>${w.date}</td><td class="fw-700">${w.weight} kg</td>
          <td class="${delta <= 0 ? 'text-success' : 'text-danger'}">${prev ? (delta > 0 ? '+' : '') + delta + ' kg' : '—'}</td>
          <td>${escapeHtml(w.note || '')}</td>
          <td>
            <button class="btn btn-secondary btn-sm" data-editw="${w.id}">${escapeHtml(t('btn.edit'))}</button>
            <button class="btn btn-danger btn-sm" data-delw="${w.id}">✕</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  document.getElementById('view-log').addEventListener('click', (e) => {
    const { t, escapeHtml, uid, saveState, renderAll, toast, openEditModal, estimateExKcal } = NT;
    const p = NT.getActiveProfile();
    const fav = e.target.closest('[data-logfav]');
    if (fav) {
      const f = NT.state.favorites.find(x => x.id === fav.dataset.logfav);
      if (f) {
        NT.state.foodLogs.push({ id: uid('fl'), profileId: p.id, date: currentLogDate, name: f.name, kcal: f.kcal, p: f.p, c: f.c, f: f.f, source: 'favorite' });
        saveState(); renderAll(); toast(t('toast.loggedItem', { name: f.name }));
      }
      return;
    }
    const ep = e.target.closest('[data-logexpreset]');
    if (ep) {
      const pr = NT.state.exercisePresets.find(x => x.id === ep.dataset.logexpreset);
      if (pr) {
        const currentWeight = (NT.getEffectiveCurrentWeight ? NT.getEffectiveCurrentWeight(p) : p.currentWeight);
        const kcal = pr.overrideKcal !== null ? pr.overrideKcal : estimateExKcal(pr.activity, pr.distanceKm, pr.minutes, currentWeight);
        NT.state.exerciseLogs.push({ id: uid('ex'), profileId: p.id, date: currentLogDate, activity: pr.activity, distanceKm: pr.distanceKm, minutes: pr.minutes, kcal });
        saveState(); renderAll(); toast(t('toast.loggedItem', { name: pr.name }));
      }
      return;
    }
    const df = e.target.closest('[data-delfood]');
    if (df) { NT.state.foodLogs = NT.state.foodLogs.filter(x => x.id !== df.dataset.delfood); saveState(); renderAll(); return; }
    const de = e.target.closest('[data-delex]');
    if (de) { NT.state.exerciseLogs = NT.state.exerciseLogs.filter(x => x.id !== de.dataset.delex); saveState(); renderAll(); return; }
    const dw = e.target.closest('[data-delw]');
    if (dw) { NT.state.weightLogs = NT.state.weightLogs.filter(x => x.id !== dw.dataset.delw); saveState(); renderAll(); return; }

    const ef = e.target.closest('[data-editfood]');
    if (ef) {
      const item = NT.state.foodLogs.find(x => x.id === ef.dataset.editfood);
      if (!item) return;
      openEditModal(t('edit.foodTitle'), `
        <div class="form-grid">
          <div class="field"><label>${escapeHtml(t('col.date'))}</label><input type="date" id="ed_date" class="input" value="${item.date}"></div>
          <div class="field"><label>${escapeHtml(t('col.name'))}</label><input type="text" id="ed_name" class="input" value="${escapeHtml(item.name)}"></div>
          <div class="field"><label>${escapeHtml(t('col.kcal'))}</label><input type="number" step="0.1" id="ed_kcal" class="input" value="${item.kcal}"></div>
          <div class="field"><label>${escapeHtml(t('col.protein'))}</label><input type="number" step="0.1" id="ed_p" class="input" value="${item.p}"></div>
          <div class="field"><label>${escapeHtml(t('col.carbs'))}</label><input type="number" step="0.1" id="ed_c" class="input" value="${item.c}"></div>
          <div class="field"><label>${escapeHtml(t('col.fat'))}</label><input type="number" step="0.1" id="ed_f" class="input" value="${item.f}"></div>
        </div>
      `, () => {
        item.date = document.getElementById('ed_date').value;
        item.name = document.getElementById('ed_name').value;
        item.kcal = Number(document.getElementById('ed_kcal').value) || 0;
        item.p = Number(document.getElementById('ed_p').value) || 0;
        item.c = Number(document.getElementById('ed_c').value) || 0;
        item.f = Number(document.getElementById('ed_f').value) || 0;
      });
      return;
    }
    const ee = e.target.closest('[data-editex]');
    if (ee) {
      const item = NT.state.exerciseLogs.find(x => x.id === ee.dataset.editex);
      if (!item) return;
      openEditModal(t('edit.exTitle'), `
        <div class="form-grid">
          <div class="field"><label>${escapeHtml(t('col.date'))}</label><input type="date" id="ed_date" class="input" value="${item.date}"></div>
          <div class="field"><label>${escapeHtml(t('ex.activity'))}</label><select id="ed_act" class="select"><option value="Walk" ${item.activity === 'Walk' ? 'selected' : ''}>${escapeHtml(t('ex.walk'))}</option><option value="Jog" ${item.activity === 'Jog' ? 'selected' : ''}>${escapeHtml(t('ex.jog'))}</option><option value="Cycling" ${item.activity === 'Cycling' ? 'selected' : ''}>${escapeHtml(t('ex.cycling'))}</option></select></div>
          <div class="field"><label>${escapeHtml(t('ex.distance'))}</label><input type="number" step="0.1" id="ed_dist" class="input" value="${item.distanceKm}"></div>
          <div class="field"><label>${escapeHtml(t('ex.duration'))}</label><input type="number" id="ed_min" class="input" value="${item.minutes}"></div>
          <div class="field"><label>${escapeHtml(t('ex.burned'))}</label><input type="number" id="ed_kcal" class="input" value="${item.kcal}"></div>
        </div>
      `, () => {
        item.date = document.getElementById('ed_date').value;
        item.activity = document.getElementById('ed_act').value;
        item.distanceKm = Number(document.getElementById('ed_dist').value) || 0;
        item.minutes = Number(document.getElementById('ed_min').value) || 0;
        item.kcal = Number(document.getElementById('ed_kcal').value) || 0;
      });
      return;
    }
    const ew = e.target.closest('[data-editw]');
    if (ew) {
      const item = NT.state.weightLogs.find(x => x.id === ew.dataset.editw);
      if (!item) return;
      openEditModal(t('edit.wTitle'), `
        <div class="form-grid">
          <div class="field"><label>${escapeHtml(t('col.date'))}</label><input type="date" id="ed_date" class="input" value="${item.date}"></div>
          <div class="field"><label>${escapeHtml(t('w.weightKg'))}</label><input type="number" step="0.1" id="ed_w" class="input" value="${item.weight}"></div>
          <div class="field"><label>${escapeHtml(t('w.note'))}</label><input type="text" id="ed_note" class="input" value="${escapeHtml(item.note || '')}"></div>
        </div>
      `, () => {
        item.date = document.getElementById('ed_date').value;
        item.weight = Number(document.getElementById('ed_w').value) || item.weight;
        item.note = document.getElementById('ed_note').value;
      });
    }
  });

  Object.assign(NT, { renderDailyLog });
})();
