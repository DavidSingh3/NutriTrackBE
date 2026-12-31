/* ============================================================
   VIEW: DAILY LOG, MISSING DATES & BACKFILL
   Food logging uses one unified catalog + a unit-aware item basket.
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let currentLogDate = NT.todayStr();
  let basket = [];

  function entrySnapshot(entry) {
    return {
      key: entry.key,
      kind: entry.kind,
      refId: entry.refId,
      name: entry.name,
      brand: entry.brand || '',
      cat: entry.cat || '',
      subtitle: entry.subtitle || '',
      per100: entry.per100 ? { ...entry.per100 } : null,
      perPortion: entry.perPortion ? { ...entry.perPortion } : null,
      frozen: entry.frozen ? { ...entry.frozen } : null,
      servingGrams: entry.servingGrams,
      servingLabel: entry.servingLabel,
      defaultUnit: entry.defaultUnit,
      defaultQty: entry.defaultQty
    };
  }

  function sourceForKind(kind) {
    return kind === 'db' ? 'db' : kind === 'custom' ? 'custom' : kind === 'batch' ? 'batch' : 'favorite';
  }

  function kindBadge(kind) {
    const t = NT.t;
    const key = kind === 'db' ? 'food.kindDb'
      : kind === 'custom' ? 'food.kindCustom'
      : kind === 'batch' ? 'food.kindBatch'
      : 'food.kindFavorite';
    return `<span class="badge badge-kind">${NT.escapeHtml(t(key))}</span>`;
  }

  function fmtQty(n) {
    return String(Math.round((Number(n) || 0) * 100) / 100);
  }

  function addItemToBasket(entry, qty, unit, depth, chain) {
    if (!entry) return;
    const level = depth || 0;
    const seen = chain || new Set();
    if (level > 4 || seen.has(entry.key)) return;
    if (entry.kind === 'favorite' && Array.isArray(entry.favoriteItems) && entry.favoriteItems.length) {
      seen.add(entry.key);
      const mult = Math.max(0, Number(qty) || 1);
      entry.favoriteItems.forEach(x => {
        const sub = NT.foodCatalogEntry(x.key);
        if (sub) addItemToBasket(sub, (Number(x.qty) || 1) * mult, x.unit, level + 1, seen);
      });
      return;
    }
    const q = Math.max(0, Number(qty) || entry.defaultQty || 1);
    const u = unit || entry.defaultUnit || 'serving';
    if (q <= 0) return;
    const existing = basket.find(x => x.entry.key === entry.key && x.unit === u);
    if (existing) existing.qty = NT.round1(existing.qty + q);
    else basket.push({ entry: entrySnapshot(entry), qty: q, unit: u });
    renderBasket();
  }

  function addCatalogKey(key) {
    const entry = NT.foodCatalogEntry(key);
    if (entry) addItemToBasket(entry, entry.defaultQty, entry.defaultUnit);
  }

  function switchFoodSubtab() {
    document.querySelectorAll('.subtab-btn[data-logtab]').forEach(b => b.classList.toggle('active', b.dataset.logtab === 'food'));
    ['food', 'exercise', 'weight'].forEach(k => {
      document.getElementById(`logPanel-${k}`).style.display = k === 'food' ? 'block' : 'none';
    });
  }

  function resultHtml(entry) {
    const n = NT.foodEntryNutrition(entry, entry.defaultQty, entry.defaultUnit);
    const unitText = entry.defaultUnit === 'g'
      ? `${fmtQty(n.qty)} g`
      : `${fmtQty(n.qty)} ${NT.servingLabelFor(entry)}`;
    const detail = [entry.brand, entry.subtitle].filter(Boolean).join(' • ');
    return `
      <button class="result-row" data-addkey="${NT.escapeHtml(entry.key)}" type="button">
        <span class="result-main">
          <span class="fw-600">${NT.escapeHtml(entry.name)}</span>
          ${kindBadge(entry.kind)}
          ${detail ? `<span class="text-xs text-subtle">${NT.escapeHtml(detail)}</span>` : ''}
        </span>
        <span class="result-meta">${Math.round(n.kcal)} kcal / ${NT.escapeHtml(unitText)}</span>
      </button>
    `;
  }

  function renderSearchResults() {
    const el = document.getElementById('foodSearchResults');
    if (!el) return;
    const q = document.getElementById('foodSearch').value.trim();
    if (q) {
      const hits = NT.fuzzySearchFoods(q, { limit: 12 });
      el.innerHTML = hits.length
        ? hits.map(resultHtml).join('')
        : `<div class="text-sm text-subtle">${NT.escapeHtml(NT.t('food.noResults', { q }))}</div>`;
      return;
    }
    const recent = NT.getRecentFoods(6);
    const seen = new Set(recent.map(x => x.key));
    const suggested = NT.buildFoodCatalog()
      .filter(x => (x.kind === 'db' || x.kind === 'custom' || x.kind === 'batch') && !seen.has(x.key))
      .slice(0, 8);
    const sections = [];
    if (recent.length) {
      sections.push(`<div class="result-section-label">${NT.escapeHtml(NT.t('food.recentTitle'))}</div>${recent.map(resultHtml).join('')}`);
    }
    if (suggested.length) {
      sections.push(`<div class="result-section-label">${NT.escapeHtml(NT.t('food.allTitle'))}</div>${suggested.map(resultHtml).join('')}`);
    }
    el.innerHTML = sections.join('') || `<div class="text-sm text-subtle">${NT.escapeHtml(NT.t('food.noResults', { q: '' }))}</div>`;
  }

  function basketTotals() {
    return basket.reduce((a, x) => {
      const n = NT.foodEntryNutrition(x.entry, x.qty, x.unit);
      return { kcal: a.kcal + n.kcal, p: a.p + n.p, c: a.c + n.c, f: a.f + n.f };
    }, { kcal: 0, p: 0, c: 0, f: 0 });
  }

  function basketRowHtml(item, i) {
    const n = NT.foodEntryNutrition(item.entry, item.qty, item.unit);
    const units = NT.unitsForEntry(item.entry);
    const gramsText = n.grams !== null ? ` • ${fmtQty(n.grams)} g` : '';
    return `
      <div class="basket-row" data-bidx="${i}">
        <div class="basket-info">
          <div class="fw-600">${NT.escapeHtml(item.entry.name)} ${kindBadge(item.entry.kind)}</div>
          <div class="text-xs text-subtle basket-macros">${Math.round(n.kcal)} kcal • P ${fmtQty(n.p)} g • C ${fmtQty(n.c)} g • F ${fmtQty(n.f)} g${gramsText}</div>
        </div>
        <div class="basket-controls">
          <input type="number" class="input qty-input" step="0.25" min="0.01" value="${fmtQty(item.qty)}" data-basket-qty="${i}" aria-label="${NT.escapeHtml(NT.t('food.quantity'))}">
          <select class="select unit-select" data-basket-unit="${i}" aria-label="${NT.escapeHtml(NT.t('food.unitCol'))}">
            ${units.map(u => `<option value="${u.value}" ${u.value === item.unit ? 'selected' : ''}>${NT.escapeHtml(u.label)}</option>`).join('')}
          </select>
          <button class="btn btn-danger btn-sm" data-basket-rm="${i}" type="button" title="${NT.escapeHtml(NT.t('btn.remove'))}">✕</button>
        </div>
      </div>
    `;
  }

  function renderBasket() {
    const list = document.getElementById('basketList');
    if (!list) return;
    list.innerHTML = basket.length
      ? basket.map(basketRowHtml).join('')
      : `<div class="text-sm text-subtle" data-i18n="food.basketEmpty">${NT.escapeHtml(NT.t('food.basketEmpty'))}</div>`;
    const tot = basketTotals();
    document.getElementById('basketTotalLabel').textContent = basket.length
      ? `${Math.round(tot.kcal)} kcal`
      : '';
    document.getElementById('basketGroupRow').style.display = basket.length ? 'flex' : 'none';
    const grouped = document.getElementById('basketGroupChk').checked;
    document.getElementById('basketMealName').style.display = grouped ? 'block' : 'none';
    const logBtn = document.getElementById('logBasketBtn');
    logBtn.textContent = grouped ? NT.t('food.logMealBtn') : NT.t('food.logItemsBtn');
    logBtn.disabled = !basket.length;
  }

  function updateBasketRow(i) {
    const item = basket[i];
    if (!item) return;
    const row = document.querySelector(`.basket-row[data-bidx="${i}"]`);
    if (!row) return;
    const n = NT.foodEntryNutrition(item.entry, item.qty, item.unit);
    const gramsText = n.grams !== null ? ` • ${fmtQty(n.grams)} g` : '';
    row.querySelector('.basket-macros').textContent = `${Math.round(n.kcal)} kcal • P ${fmtQty(n.p)} g • C ${fmtQty(n.c)} g • F ${fmtQty(n.f)} g${gramsText}`;
    const tot = basketTotals();
    document.getElementById('basketTotalLabel').textContent = `${Math.round(tot.kcal)} kcal`;
  }

  function logBasket() {
    const p = NT.getActiveProfile();
    if (!p || !basket.length) return;
    const grouped = document.getElementById('basketGroupChk').checked;
    const mealName = document.getElementById('basketMealName').value.trim();
    const saveFav = document.getElementById('basketSaveFav').checked;
    const computed = basket.map(x => ({ item: x, n: NT.foodEntryNutrition(x.entry, x.qty, x.unit) }));

    // Decrement remaining portions for any batch items logged
    computed.forEach(({ item, n }) => {
      if (item.entry.kind === 'batch') {
        const b = NT.state.batches.find(x => x.id === item.entry.refId);
        if (b) b.remainingPortions = NT.round1(Math.max(0, (Number(b.remainingPortions) || 0) - n.qty));
      }
    });

    const sum = computed.reduce((a, { n }) => ({
      kcal: a.kcal + n.kcal, p: a.p + n.p, c: a.c + n.c, f: a.f + n.f
    }), { kcal: 0, p: 0, c: 0, f: 0 });

    if (grouped) {
      const name = mealName || NT.t('food.mealFallback', { n: basket.length });
      NT.state.foodLogs.push({
        id: NT.uid('fl'), profileId: p.id, date: currentLogDate, name,
        kcal: NT.round1(sum.kcal), p: NT.round1(sum.p), c: NT.round1(sum.c), f: NT.round1(sum.f),
        source: 'combo',
        items: computed.map(({ item, n }) => ({ key: item.entry.key, qty: n.qty, unit: n.unit, name: n.label }))
      });
      if (saveFav) {
        NT.state.favorites.push({
          id: NT.uid('fav'), name,
          kcal: NT.round1(sum.kcal), p: NT.round1(sum.p), c: NT.round1(sum.c), f: NT.round1(sum.f),
          items: computed.map(({ item, n }) => ({ key: item.entry.key, qty: n.qty, unit: n.unit, name: n.label }))
        });
      }
    } else {
      computed.forEach(({ item, n }) => {
        NT.state.foodLogs.push({
          id: NT.uid('fl'), profileId: p.id, date: currentLogDate, name: n.label,
          kcal: n.kcal, p: n.p, c: n.c, f: n.f,
          source: sourceForKind(item.entry.kind),
          key: item.entry.key, refId: item.entry.refId, qty: n.qty, unit: n.unit,
          grams: n.grams
        });
      });
      if (saveFav) {
        const favName = basket.length === 1
          ? basket[0].entry.name
          : NT.t('food.quickMealName', { name: basket[0].entry.name, n: basket.length - 1 });
        const first = computed[0].n;
        NT.state.favorites.push({
          id: NT.uid('fav'), name: favName,
          kcal: basket.length === 1 ? first.kcal : NT.round1(sum.kcal),
          p: basket.length === 1 ? first.p : NT.round1(sum.p),
          c: basket.length === 1 ? first.c : NT.round1(sum.c),
          f: basket.length === 1 ? first.f : NT.round1(sum.f),
          items: computed.map(({ item, n }) => ({ key: item.entry.key, qty: n.qty, unit: n.unit, name: n.label }))
        });
      }
    }

    basket = [];
    document.getElementById('basketGroupChk').checked = false;
    document.getElementById('basketMealName').value = '';
    document.getElementById('basketSaveFav').checked = false;
    document.getElementById('foodSearch').value = '';
    NT.saveState();
    NT.renderAll();
    NT.toast(grouped ? NT.t('toast.mealLogged') : NT.t('toast.itemsLogged', { n: computed.length }));
  }

  function favoriteKcal(f) {
    if (Array.isArray(f.items) && f.items.length) {
      return f.items.reduce((s, x) => {
        const e = NT.foodCatalogEntry(x.key);
        return s + (e ? NT.foodEntryNutrition(e, x.qty, x.unit).kcal : 0);
      }, 0);
    }
    return Number(f.kcal) || 0;
  }

  function addFavoriteToBasket(id) {
    const f = NT.state.favorites.find(x => x.id === id);
    if (!f) return;
    if (Array.isArray(f.items) && f.items.length) {
      let added = 0;
      f.items.forEach(x => {
        const e = NT.foodCatalogEntry(x.key);
        if (e) { addItemToBasket(e, x.qty, x.unit); added++; }
      });
      if (added) NT.toast(NT.t('toast.addedToBasket', { name: f.name }));
      else NT.toast(NT.t('toast.itemMissing'));
      return;
    }
    const synthetic = {
      key: 'fav:' + f.id, kind: 'favorite', refId: f.id, name: f.name,
      per100: null, frozen: { kcal: Number(f.kcal) || 0, p: Number(f.p) || 0, c: Number(f.c) || 0, f: Number(f.f) || 0 },
      servingGrams: null, servingLabel: NT.t('food.unitServing'), defaultUnit: 'serving', defaultQty: 1
    };
    addItemToBasket(synthetic, 1, 'serving');
    NT.toast(NT.t('toast.addedToBasket', { name: f.name }));
  }

  // --- Date controls & missing logs ---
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

  // --- Unified search + basket events ---
  document.getElementById('foodSearch').addEventListener('input', renderSearchResults);
  document.getElementById('foodSearchResults').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-addkey]');
    if (!btn) return;
    addCatalogKey(btn.dataset.addkey);
    NT.toast(NT.t('toast.addedToBasket', { name: NT.foodCatalogEntry(btn.dataset.addkey)?.name || '' }));
  });
  document.getElementById('logScanBarcodeBtn').addEventListener('click', () => {
    NT.openAddFoodModal();
    NT.openBarcodeScanner();
  });
  document.getElementById('logAddFoodBtn').addEventListener('click', () => NT.openAddFoodModal());

  document.getElementById('basketList').addEventListener('input', (e) => {
    const q = e.target.closest('[data-basket-qty]');
    if (!q) return;
    const i = Number(q.dataset.basketQty);
    if (!basket[i]) return;
    basket[i].qty = Math.max(0, Number(q.value) || 0);
    updateBasketRow(i);
  });
  document.getElementById('basketList').addEventListener('change', (e) => {
    const u = e.target.closest('[data-basket-unit]');
    if (!u) return;
    const i = Number(u.dataset.basketUnit);
    const item = basket[i];
    if (!item) return;
    const oldUnit = item.unit;
    const newUnit = u.value;
    if (oldUnit !== newUnit) {
      const sg = Number(item.entry.servingGrams) || 100;
      let q = Number(item.qty) || 0;
      if (oldUnit === 'g' && newUnit === 'serving') q = q / sg;
      else if (oldUnit === 'serving' && newUnit === 'g') q = q * sg;
      item.qty = Math.round(q * 100) / 100;
      item.unit = newUnit;
    }
    renderBasket();
  });
  document.getElementById('basketList').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-basket-rm]');
    if (!rm) return;
    basket.splice(Number(rm.dataset.basketRm), 1);
    renderBasket();
  });
  document.getElementById('basketGroupChk').addEventListener('change', renderBasket);
  document.getElementById('clearBasketBtn').addEventListener('click', () => {
    basket = [];
    renderBasket();
  });
  document.getElementById('logBasketBtn').addEventListener('click', logBasket);
  document.getElementById('foodSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = document.querySelector('#foodSearchResults [data-addkey]');
      if (first) first.click();
    }
  });

  // --- Exercise ---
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

  // --- Weight ---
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
      ? NT.state.favorites.map(f => `<button class="chip" data-addfav="${f.id}">⭐ ${escapeHtml(f.name)} (${Math.round(favoriteKcal(f))} kcal)</button>`).join('')
      : `<span class="text-sm text-subtle">${escapeHtml(t('log.noFavorites'))}</span>`;

    renderSearchResults();
    renderBasket();

    document.getElementById('logFoodTotalLabel').textContent = t('log.totalsSummary', { kcal: ds.intake.kcal, p: ds.intake.p, c: ds.intake.c, f: ds.intake.f });
    document.getElementById('foodLogBody').innerHTML = ds.foods.map(f => `
      <tr>
        <td class="fw-600">${escapeHtml(f.name)}</td>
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
    const { t, escapeHtml, saveState, renderAll, toast, openEditModal, estimateExKcal } = NT;
    const p = NT.getActiveProfile();

    const fav = e.target.closest('[data-addfav]');
    if (fav) { addFavoriteToBasket(fav.dataset.addfav); switchFoodSubtab(); return; }

    const ep = e.target.closest('[data-logexpreset]');
    if (ep) {
      const pr = NT.state.exercisePresets.find(x => x.id === ep.dataset.logexpreset);
      if (pr) {
        const currentWeight = (NT.getEffectiveCurrentWeight ? NT.getEffectiveCurrentWeight(p) : p.currentWeight);
        const kcal = pr.overrideKcal !== null ? pr.overrideKcal : estimateExKcal(pr.activity, pr.distanceKm, pr.minutes, currentWeight);
        NT.state.exerciseLogs.push({ id: NT.uid('ex'), profileId: p.id, date: currentLogDate, activity: pr.activity, distanceKm: pr.distanceKm, minutes: pr.minutes, kcal });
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

  Object.assign(NT, {
    renderDailyLog,
    switchLogSubtab: switchFoodSubtab,
    addQuickMealToBasket: addFavoriteToBasket,
    addFoodToBasket: (key, opts) => {
      const e = NT.foodCatalogEntry(key);
      if (!e) return false;
      addItemToBasket(e, opts && opts.qty, opts && opts.unit);
      return true;
    }
  });
})();
