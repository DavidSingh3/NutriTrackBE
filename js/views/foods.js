/* ============================================================
   VIEW: FOODS & MEALS
   Subtabs: Food Library (built-in + custom + barcode), Batch Meals, Quick Meals.
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let batchDraft = [];
  let batchSelectedEntry = null;
  let adjustingBatchId = null;

  // ---------------- Food Library ----------------

  function renderCatFilter() {
    const sel = document.getElementById('libCatFilter');
    const prev = sel.value;
    const cats = [...new Set((NT.BELGIAN_DB || []).map(x => x.cat))].sort();
    sel.innerHTML = `<option value="">${NT.escapeHtml(NT.t('db.allCats'))}</option>`
      + cats.map(c => `<option value="${NT.escapeHtml(c)}">${NT.escapeHtml(NT.CAT_I18N[c] ? NT.t(NT.CAT_I18N[c]) : c)}</option>`).join('');
    sel.value = prev;
  }

  function renderFoodLibrary() {
    renderCatFilter();
    const { t, escapeHtml, round1 } = NT;
    const q = document.getElementById('libSearch').value.trim();
    const src = document.getElementById('libSourceFilter').value;
    const cat = document.getElementById('libCatFilter').value;
    let list = NT.buildFoodCatalog().filter(e => e.kind === 'db' || e.kind === 'custom');
    if (src !== 'all') list = list.filter(e => e.kind === src);
    if (cat) list = list.filter(e => e.cat === cat);
    if (q) {
      list = list.map(e => ({ e, score: NT.foodFuzzyScore(e, q) }))
        .filter(x => x.score > 0)
        .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name))
        .map(x => x.e);
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    document.getElementById('libraryBody').innerHTML = list.map(e => {
      const sg = Number(e.servingGrams) || 100;
      const label = NT.servingLabelFor(e);
      const perServing = round1((e.per100.kcal * sg) / 100);
      const isCustom = e.kind === 'custom';
      return `
        <tr>
          <td class="fw-600">${escapeHtml(e.name)}${e.brand ? `<div class="text-xs text-subtle">${escapeHtml(e.brand)}</div>` : ''}</td>
          <td><span class="badge">${escapeHtml(t(isCustom ? 'food.kindCustom' : 'food.kindDb'))}</span></td>
          <td>1 ${escapeHtml(label)} = ${sg} g</td>
          <td>${e.per100.kcal}</td>
          <td class="fw-600">${perServing}</td>
          <td>${e.per100.p}</td><td>${e.per100.c}</td><td>${e.per100.f}</td>
          <td>
            <button class="btn btn-secondary btn-sm" data-liblog="${escapeHtml(e.key)}">${escapeHtml(t('food.logBtn'))}</button>
            ${isCustom ? `
              <button class="btn btn-secondary btn-sm" data-libedit="${escapeHtml(e.refId)}">${escapeHtml(t('btn.edit'))}</button>
              <button class="btn btn-danger btn-sm" data-libdel="${escapeHtml(e.refId)}">✕</button>
            ` : ''}
          </td>
        </tr>
      `;
    }).join('');
  }

  function updateServingPreview() {
    const el = document.getElementById('servingPreview');
    if (!el) return;
    const kcal100 = Number(document.getElementById('custKcal').value) || 0;
    const p100 = Number(document.getElementById('custP').value) || 0;
    const c100 = Number(document.getElementById('custC').value) || 0;
    const f100 = Number(document.getElementById('custF').value) || 0;
    const sg = Number(document.getElementById('custServing').value) || 100;
    const label = document.getElementById('custServingLabel').value.trim() || NT.t('food.unitServing');
    const r = sg / 100;
    el.textContent = NT.t('food.servingPreview', {
      label,
      grams: NT.round1(sg),
      kcal: NT.round1(kcal100 * r),
      p: NT.round1(p100 * r),
      c: NT.round1(c100 * r),
      f: NT.round1(f100 * r)
    });
  }

  function openAddFoodModal() {
    ['custBarcode', 'custName', 'custBrand', 'custServingLabel', 'custKcal', 'custP', 'custC', 'custF'].forEach(id => {
      document.getElementById(id).value = '';
    });
    document.getElementById('custServing').value = 100;
    document.getElementById('barcodeStatus').textContent = '';
    const offPreview = document.getElementById('offProductPreview');
    const offImg = document.getElementById('custProductImg');
    if (offPreview) offPreview.style.display = 'none';
    if (offImg) offImg.removeAttribute('src');
    updateServingPreview();
    NT.openModal('addFoodModal');
  }

  ['custServing', 'custServingLabel', 'custKcal', 'custP', 'custC', 'custF'].forEach(id => {
    document.getElementById(id).addEventListener('input', updateServingPreview);
  });

  document.getElementById('addFoodBtn').addEventListener('click', openAddFoodModal);
  document.getElementById('libScanBtn').addEventListener('click', () => {
    openAddFoodModal();
    NT.openBarcodeScanner();
  });
  ['libSearch', 'libSourceFilter', 'libCatFilter'].forEach(id => {
    document.getElementById(id).addEventListener(id === 'libSearch' ? 'input' : 'change', renderFoodLibrary);
  });
  document.getElementById('saveCustomFoodBtn').addEventListener('click', () => {
    const name = document.getElementById('custName').value.trim();
    if (!name) return NT.toast(NT.t('toast.enterName'));
    NT.state.customFoods.push({
      id: NT.uid('cust'), name,
      brand: document.getElementById('custBrand').value.trim(),
      servingSize: Number(document.getElementById('custServing').value) || 100,
      servingLabel: document.getElementById('custServingLabel').value.trim(),
      kcalPer100: parseFloat(document.getElementById('custKcal').value) || 0,
      pPer100: parseFloat(document.getElementById('custP').value) || 0,
      cPer100: parseFloat(document.getElementById('custC').value) || 0,
      fPer100: parseFloat(document.getElementById('custF').value) || 0
    });
    NT.closeModal('addFoodModal');
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.custSaved'));
  });

  document.getElementById('libraryBody').addEventListener('click', (e) => {
    const { t, escapeHtml, saveState, renderAll, toast, openEditModal } = NT;
    const logBtn = e.target.closest('[data-liblog]');
    if (logBtn) {
      const name = NT.foodCatalogEntry(logBtn.dataset.liblog)?.name || '';
      NT.addFoodToBasket(logBtn.dataset.liblog);
      NT.switchView('log');
      NT.switchLogSubtab();
      toast(t('toast.addedToBasket', { name }));
      return;
    }
    const del = e.target.closest('[data-libdel]');
    if (del) {
      NT.state.customFoods = NT.state.customFoods.filter(x => x.id !== del.dataset.libdel);
      saveState(); renderAll(); return;
    }
    const ed = e.target.closest('[data-libedit]');
    if (ed) {
      const c = NT.state.customFoods.find(x => x.id === ed.dataset.libedit);
      if (!c) return;
      openEditModal(t('edit.custTitle'), `
        <div class="form-grid">
          <div class="field"><label>${escapeHtml(t('col.name'))}</label><input type="text" id="ed_name" class="input" value="${escapeHtml(c.name)}"></div>
          <div class="field"><label>${escapeHtml(t('cust.brand'))}</label><input type="text" id="ed_brand" class="input" value="${escapeHtml(c.brand || '')}"></div>
          <div class="field"><label>${escapeHtml(t('cust.serving'))}</label><input type="number" min="1" step="0.1" id="ed_serv" class="input" value="${c.servingSize}"></div>
          <div class="field"><label>${escapeHtml(t('food.servingLabelField'))}</label><input type="text" id="ed_servlabel" class="input" value="${escapeHtml(c.servingLabel || '')}"></div>
          <div class="field"><label>${escapeHtml(t('cust.kcal100'))}</label><input type="number" step="0.1" id="ed_kcal" class="input" value="${c.kcalPer100}"></div>
          <div class="field"><label>${escapeHtml(t('cust.p100'))}</label><input type="number" step="0.1" id="ed_p" class="input" value="${c.pPer100}"></div>
          <div class="field"><label>${escapeHtml(t('cust.c100'))}</label><input type="number" step="0.1" id="ed_c" class="input" value="${c.cPer100}"></div>
          <div class="field"><label>${escapeHtml(t('cust.f100'))}</label><input type="number" step="0.1" id="ed_f" class="input" value="${c.fPer100}"></div>
        </div>
      `, () => {
        c.name = document.getElementById('ed_name').value.trim() || c.name;
        c.brand = document.getElementById('ed_brand').value.trim();
        c.servingSize = Number(document.getElementById('ed_serv').value) || 100;
        c.servingLabel = document.getElementById('ed_servlabel').value.trim();
        c.kcalPer100 = Number(document.getElementById('ed_kcal').value) || 0;
        c.pPer100 = Number(document.getElementById('ed_p').value) || 0;
        c.cPer100 = Number(document.getElementById('ed_c').value) || 0;
        c.fPer100 = Number(document.getElementById('ed_f').value) || 0;
      });
    }
  });

  // ---------------- Batch Meals ----------------

  function fmtQty(n) {
    return String(Math.round((Number(n) || 0) * 100) / 100);
  }

  function renderBatchIngResults() {
    const el = document.getElementById('batchIngResults');
    if (!el) return;
    const q = document.getElementById('batchIngSearch').value.trim();
    const hits = q
      ? NT.fuzzySearchFoods(q, { kinds: ['db', 'custom'], limit: 8 })
      : NT.buildFoodCatalog().filter(e => e.kind === 'db' || e.kind === 'custom').slice(0, 8);
    el.innerHTML = hits.length
      ? hits.map(e => {
        const n = NT.foodEntryNutrition(e, e.defaultQty, e.defaultUnit);
        return `
          <button class="result-row ${batchSelectedEntry && batchSelectedEntry.key === e.key ? 'active' : ''}" type="button" data-batchingkey="${NT.escapeHtml(e.key)}">
            <span class="result-main">
              <span class="fw-600">${NT.escapeHtml(e.name)}</span>
              <span class="badge badge-kind">${NT.escapeHtml(NT.t(e.kind === 'db' ? 'food.kindDb' : 'food.kindCustom'))}</span>
            </span>
            <span class="result-meta">${Math.round(n.kcal)} kcal / ${NT.escapeHtml(fmtQty(n.qty))} ${NT.escapeHtml(e.defaultUnit === 'g' ? 'g' : NT.servingLabelFor(e))}</span>
          </button>
        `;
      }).join('')
      : `<div class="text-sm text-subtle">${NT.escapeHtml(NT.t('food.noResults', { q }))}</div>`;
  }

  function updateBatchUnitSelect() {
    const sel = document.getElementById('batchIngUnit');
    if (!batchSelectedEntry) { sel.innerHTML = ''; return; }
    sel.innerHTML = NT.unitsForEntry(batchSelectedEntry)
      .map(u => `<option value="${u.value}">${NT.escapeHtml(u.label)}</option>`).join('');
    sel.dataset.prevUnit = batchSelectedEntry.defaultUnit;
    document.getElementById('batchIngQty').value = batchSelectedEntry.defaultQty;
  }

  document.getElementById('batchIngUnit').addEventListener('change', (e) => {
    if (!batchSelectedEntry) return;
    const sel = e.target;
    const oldUnit = sel.dataset.prevUnit || batchSelectedEntry.defaultUnit;
    const newUnit = sel.value;
    const qtyEl = document.getElementById('batchIngQty');
    let q = parseFloat(qtyEl.value) || 0;
    if (oldUnit !== newUnit) {
      const sg = Number(batchSelectedEntry.servingGrams) || 100;
      if (oldUnit === 'g' && newUnit === 'serving') q = q / sg;
      else if (oldUnit === 'serving' && newUnit === 'g') q = q * sg;
      qtyEl.value = Math.round(q * 100) / 100;
    }
    sel.dataset.prevUnit = newUnit;
  });

  document.getElementById('batchIngSearch').addEventListener('input', renderBatchIngResults);
  document.getElementById('batchIngResults').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-batchingkey]');
    if (!btn) return;
    batchSelectedEntry = NT.foodCatalogEntry(btn.dataset.batchingkey);
    updateBatchUnitSelect();
    renderBatchIngResults();
  });

  function renderBatchDraft() {
    document.getElementById('batchDraftIngList').innerHTML = batchDraft.length
      ? batchDraft.map((ing, i) => `<span class="badge" style="margin:2px;">${NT.escapeHtml(ing.name)} (${NT.round1(ing.grams)} g, ${ing.kcal} kcal) <button data-rmbatch="${i}" style="border:none;background:none;color:var(--danger);cursor:pointer;font-weight:700;">×</button></span>`).join('')
      : `<span class="text-sm text-subtle">${NT.escapeHtml(NT.t('log.noIngs'))}</span>`;
  }
  document.getElementById('batchDraftIngList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rmbatch]');
    if (!b) return;
    batchDraft.splice(Number(b.dataset.rmbatch), 1);
    renderBatchDraft();
  });

  document.getElementById('batchAddIngBtn').addEventListener('click', () => {
    if (!batchSelectedEntry) return NT.toast(NT.t('toast.selectFood'));
    const qty = parseFloat(document.getElementById('batchIngQty').value) || 0;
    const unit = document.getElementById('batchIngUnit').value || batchSelectedEntry.defaultUnit;
    if (qty <= 0) return;
    const n = NT.foodEntryNutrition(batchSelectedEntry, qty, unit);
    if (n.grams === null) return NT.toast(NT.t('toast.selectFood'));
    batchDraft.push({
      key: batchSelectedEntry.key, qty: n.qty, unit: n.unit,
      name: n.label, grams: NT.round1(n.grams),
      kcal: n.kcal, p: n.p, c: n.c, f: n.f
    });
    renderBatchDraft();
  });

  document.getElementById('saveBatchBtn').addEventListener('click', () => {
    const p = NT.getActiveProfile();
    const name = document.getElementById('batchName').value.trim();
    const portions = parseFloat(document.getElementById('batchPortions').value) || 1;
    if (!name || !batchDraft.length) return NT.toast(NT.t('toast.batchNeed'));
    const totals = batchDraft.reduce((a, x) => ({ kcal: a.kcal + x.kcal, p: a.p + x.p, c: a.c + x.c, f: a.f + x.f }), { kcal: 0, p: 0, c: 0, f: 0 });
    NT.state.batches.push({
      id: NT.uid('batch'), profileId: p.id, name, totalPortions: portions, remainingPortions: portions,
      portionLabel: document.getElementById('batchLabel').value.trim() || 'plate',
      archived: false, createdAt: NT.todayStr(), ingredients: [...batchDraft], totals
    });
    batchDraft = [];
    batchSelectedEntry = null;
    document.getElementById('batchName').value = '';
    document.getElementById('batchIngSearch').value = '';
    updateBatchUnitSelect();
    renderBatchDraft();
    renderBatchIngResults();
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.batchCreated'));
  });

  document.getElementById('showArchivedBatches').addEventListener('change', renderBatches);

  function renderBatches() {
    const { t, escapeHtml, round1, getActiveProfile } = NT;
    const p = getActiveProfile();
    if (!p) return;
    const showArch = document.getElementById('showArchivedBatches').checked;
    renderBatchIngResults();
    renderBatchDraft();
    const list = NT.state.batches.filter(b => b.profileId === p.id && (showArch || !b.archived));
    document.getElementById('batchesTableBody').innerHTML = list.map(b => {
      const n = Number(b.totalPortions) || 1;
      return `
        <tr>
          <td class="fw-600">${escapeHtml(b.name)} ${b.archived ? `<span class="badge">${escapeHtml(t('batch.archivedBadge'))}</span>` : ''}</td>
          <td><strong>${b.remainingPortions} / ${b.totalPortions}</strong> ${escapeHtml(b.portionLabel)}</td>
          <td>${Math.round(b.totals.kcal / n)} kcal</td>
          <td>${round1(b.totals.p / n)} / ${round1(b.totals.c / n)} / ${round1(b.totals.f / n)}</td>
          <td>
            ${b.archived ? '' : `<button class="btn btn-secondary btn-sm" data-batchlog="${b.id}">${escapeHtml(t('food.logBtn'))}</button>`}
            <button class="btn btn-secondary btn-sm" data-decbatch="${b.id}" title="${escapeHtml(t('toast.reducedOne'))}">−1</button>
            <button class="btn btn-secondary btn-sm" data-adjbatch="${b.id}">${escapeHtml(t('btn.edit'))}</button>
            <button class="btn btn-secondary btn-sm" data-dupbatch="${b.id}">${escapeHtml(t('btn.dup'))}</button>
            <button class="btn btn-danger btn-sm" data-archbatch="${b.id}">${b.archived ? escapeHtml(t('btn.restore')) : escapeHtml(t('btn.archive'))}</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  document.getElementById('batchesTableBody').addEventListener('click', (e) => {
    const { t, uid, todayStr, round1, saveState, renderAll, toast, openModal } = NT;
    const logBtn = e.target.closest('[data-batchlog]');
    if (logBtn) {
      const name = NT.foodCatalogEntry('batch:' + logBtn.dataset.batchlog)?.name || '';
      NT.addFoodToBasket('batch:' + logBtn.dataset.batchlog);
      NT.switchView('log');
      NT.switchLogSubtab();
      toast(t('toast.addedToBasket', { name }));
      return;
    }
    const dec = e.target.closest('[data-decbatch]');
    if (dec) {
      const b = NT.state.batches.find(x => x.id === dec.dataset.decbatch);
      if (b) { b.remainingPortions = round1(Math.max(0, b.remainingPortions - 1)); saveState(); renderAll(); toast(t('toast.reducedOne')); }
      return;
    }
    const adj = e.target.closest('[data-adjbatch]');
    if (adj) {
      const b = NT.state.batches.find(x => x.id === adj.dataset.adjbatch);
      if (!b) return;
      adjustingBatchId = b.id;
      document.getElementById('adjBatchLabel').textContent = t('adj.desc', { name: b.name, rem: b.remainingPortions, tot: b.totalPortions, lbl: b.portionLabel });
      document.getElementById('adjBatchInput').value = b.remainingPortions;
      openModal('adjustBatchModal');
      return;
    }
    const dup = e.target.closest('[data-dupbatch]');
    if (dup) {
      const b = NT.state.batches.find(x => x.id === dup.dataset.dupbatch);
      if (b) {
        NT.state.batches.push({ ...JSON.parse(JSON.stringify(b)), id: uid('batch'), name: b.name + t('batch.copySuffix'), remainingPortions: b.totalPortions, archived: false, createdAt: todayStr() });
        saveState(); renderAll(); toast(t('toast.batchDup'));
      }
      return;
    }
    const arch = e.target.closest('[data-archbatch]');
    if (arch) {
      const b = NT.state.batches.find(x => x.id === arch.dataset.archbatch);
      if (b) { b.archived = !b.archived; saveState(); renderAll(); }
    }
  });

  document.getElementById('saveAdjBatchBtn').addEventListener('click', () => {
    const b = NT.state.batches.find(x => x.id === adjustingBatchId);
    if (b) {
      b.remainingPortions = NT.round1(Math.max(0, parseFloat(document.getElementById('adjBatchInput').value) || 0));
      NT.saveState();
      NT.renderAll();
      NT.toast(NT.t('toast.remUpdated'));
    }
    NT.closeModal('adjustBatchModal');
  });

  // ---------------- Quick Meals ----------------

  function renderQuickMeals() {
    const { t, escapeHtml } = NT;
    document.getElementById('quickMealsBody').innerHTML = NT.state.favorites.map(f => {
      let kcal = Number(f.kcal) || 0;
      let itemsText = t('food.quickMealLegacy');
      if (Array.isArray(f.items) && f.items.length) {
        kcal = f.items.reduce((s, x) => {
          const e = NT.foodCatalogEntry(x.key);
          return s + (e ? NT.foodEntryNutrition(e, x.qty, x.unit).kcal : 0);
        }, 0);
        itemsText = f.items.map(x => x.name || NT.foodCatalogEntry(x.key)?.name || '').filter(Boolean).join(' + ');
      }
      return `
        <tr>
          <td class="fw-600">${escapeHtml(f.name)}</td>
          <td class="text-sm text-muted">${escapeHtml(itemsText)}</td>
          <td>${Math.round(kcal)}</td>
          <td>
            <button class="btn btn-secondary btn-sm" data-quicklog="${f.id}">${escapeHtml(t('food.logBtn'))}</button>
            <button class="btn btn-secondary btn-sm" data-quickedit="${f.id}">${escapeHtml(t('btn.edit'))}</button>
            <button class="btn btn-danger btn-sm" data-quickdel="${f.id}">✕</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  document.getElementById('quickMealsBody').addEventListener('click', (e) => {
    const { t, escapeHtml, saveState, renderAll, toast, openEditModal } = NT;
    const logBtn = e.target.closest('[data-quicklog]');
    if (logBtn) {
      const id = logBtn.dataset.quicklog;
      const key = 'fav:' + id;
      NT.switchView('log');
      NT.switchLogSubtab();
      NT.addQuickMealToBasket(id);
      return;
    }
    const del = e.target.closest('[data-quickdel]');
    if (del) {
      NT.state.favorites = NT.state.favorites.filter(x => x.id !== del.dataset.quickdel);
      saveState(); renderAll(); return;
    }
    const ed = e.target.closest('[data-quickedit]');
    if (ed) {
      const f = NT.state.favorites.find(x => x.id === ed.dataset.quickedit);
      if (!f) return;
      openEditModal(t('food.editQuick'), `
        <div class="field"><label>${escapeHtml(t('col.name'))}</label><input type="text" id="ed_name" class="input" value="${escapeHtml(f.name)}"></div>
      `, () => {
        f.name = document.getElementById('ed_name').value.trim() || f.name;
      });
    }
  });

  function renderFoods() {
    renderFoodLibrary();
    renderBatches();
    renderQuickMeals();
  }

  Object.assign(NT, {
    renderFoods,
    renderLibrary: renderFoodLibrary,
    renderBatches,
    renderCustomFoods: renderFoodLibrary, // compatibility aliases
    renderDatabase: renderFoodLibrary,
    openAddFoodModal,
    updateServingPreview
  });
})();
