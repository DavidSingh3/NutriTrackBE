/* ============================================================
   VIEW: BATCH MEALS
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let batchDraft = [];
  let adjustingBatchId = null;

  function fillBatchIngSelect(q = '') {
    const query = q.trim().toLowerCase();
    const list = [
      ...NT.BELGIAN_DB.map(x => ({ key: 'db:' + x.id, label: `${x.name} (${x.kcal} kcal/100 g)`, kcal: x.kcal, p: x.p, c: x.c, f: x.f })),
      ...NT.state.customFoods.map(x => ({ key: 'c:' + x.id, label: `[Custom] ${x.name} (${x.kcalPer100} kcal/100 g)`, kcal: x.kcalPer100, p: x.pPer100, c: x.cPer100, f: x.fPer100 }))
    ].filter(x => !query || x.label.toLowerCase().includes(query));
    document.getElementById('batchIngSelect').innerHTML = list.map(x =>
      `<option value="${x.key}">${NT.escapeHtml(x.label)}</option>`
    ).join('');
  }
  document.getElementById('batchIngSearch').addEventListener('input', (e) => fillBatchIngSelect(e.target.value));

  document.getElementById('batchAddIngBtn').addEventListener('click', () => {
    const val = document.getElementById('batchIngSelect').value;
    const g = parseFloat(document.getElementById('batchIngGrams').value) || 0;
    if (!val || g <= 0) return;
    const [kind, id] = val.split(':');
    const src = kind === 'db' ? NT.BELGIAN_DB.find(x => x.id === id) : NT.state.customFoods.find(x => x.id === id);
    if (!src) return;
    const r = g / 100;
    batchDraft.push({
      name: src.name, grams: g,
      kcal: NT.round1((kind === 'db' ? src.kcal : src.kcalPer100) * r),
      p: NT.round1((kind === 'db' ? src.p : src.pPer100) * r),
      c: NT.round1((kind === 'db' ? src.c : src.cPer100) * r),
      f: NT.round1((kind === 'db' ? src.f : src.fPer100) * r)
    });
    renderBatchDraft();
  });

  function renderBatchDraft() {
    document.getElementById('batchDraftIngList').innerHTML = batchDraft.length
      ? batchDraft.map((ing, i) => `<span class="badge" style="margin:2px;">${NT.escapeHtml(ing.name)} ${ing.grams} g (${ing.kcal} kcal) <button data-rmbatch="${i}" style="border:none;background:none;color:var(--danger);cursor:pointer;">×</button></span>`).join('')
      : `<span class="text-sm text-subtle">${NT.escapeHtml(NT.t('log.noIngs'))}</span>`;
  }
  document.getElementById('batchDraftIngList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rmbatch]');
    if (!b) return;
    batchDraft.splice(Number(b.dataset.rmbatch), 1);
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
    document.getElementById('batchName').value = '';
    renderBatchDraft();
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
    fillBatchIngSelect(document.getElementById('batchIngSearch').value);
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

  Object.assign(NT, { renderBatches });
})();
