/* ============================================================
   JARGON TOOLTIP, INFO MODAL & GENERIC EDIT MODAL
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  const jTip = document.getElementById('jargonTooltip');
  let editSaveFn = null;

  function showJargon(el) {
    const term = el.dataset.term;
    const def = NT.t(`jargon.${term}`);
    if (!def || def === `jargon.${term}`) return;
    jTip.innerHTML = `<strong>${NT.escapeHtml(term)}</strong><br>${NT.escapeHtml(def)}`;
    const r = el.getBoundingClientRect();
    jTip.style.left = Math.min(window.innerWidth - 316, Math.max(8, r.left)) + 'px';
    jTip.style.top = (r.bottom + 8) + 'px';
    jTip.classList.add('show');
  }

  function hideJargon() {
    jTip.classList.remove('show');
  }

  document.addEventListener('mouseover', (e) => { const j = e.target.closest('.jargon'); if (j) showJargon(j); });
  document.addEventListener('mouseout', (e) => { if (e.target.closest('.jargon')) hideJargon(); });
  document.addEventListener('focusin', (e) => { const j = e.target.closest('.jargon'); if (j) showJargon(j); });
  document.addEventListener('focusout', (e) => { if (e.target.closest('.jargon')) hideJargon(); });

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.info-btn');
    if (!btn) return;
    const p = NT.getActiveProfile();
    if (!p) return;
    const m = NT.calcMetrics(p);
    const ds = NT.getDaySummary(p.id, NT.todayStr());
    const infos = {
      dailyTarget: [NT.t('dash.dailyTarget'), `TDEE (${m.tdee} kcal) − ${m.dailyDeficitGoal} kcal = <strong>${m.targetKcal} kcal/day</strong>.`],
      foodIntake: [NT.t('dash.foodIntake'), `${NT.t('dash.itemsToday', { n: ds.foods.length })} (${ds.intake.kcal} kcal).`],
      exerciseBurn: [NT.t('dash.exerciseBurn'), `${NT.t('dash.sessionsToday', { n: ds.exs.length })} (${ds.burned} kcal).`],
      remainingNet: [NT.t('dash.remainingNet'), `${m.targetKcal} − (${ds.intake.kcal} − ${ds.burned}) = <strong>${m.targetKcal - ds.net} kcal</strong>.`],
      currentWeight: [NT.t('dash.currentWeight'), `${p.currentWeight} kg`],
      targetWeight: [NT.t('dash.targetWeight'), `${p.targetWeight} kg`],
      weightDelta: [NT.t('dash.weightDelta'), `${p.startWeight} kg → ${p.currentWeight} kg`],
      estTimeLeft: [NT.t('dash.estTimeLeft'), `${p.goalRate} kg/wk`],
      macros: [NT.t('dash.macrosTitle'), `${NT.t('dash.protein')}: ${m.proteinTarget} g • ${NT.t('dash.carbs')}: ${m.carbTarget} g • ${NT.t('dash.fat')}: ${m.fatTarget} g.`],
      metabolic: [NT.t('dash.metabolicTitle'), `BMR ${m.bmr} × ${p.activity} = TDEE ${m.tdee} kcal/day.`],
      weightChart: [NT.t('dash.weightChart'), NT.t('dash.weightChartSub')],
      calChart: [NT.t('dash.calChart'), NT.t('dash.calChartSub')]
    };
    const [title, body] = infos[btn.dataset.info] || [NT.t('modal.infoTitle'), ''];
    document.getElementById('infoModalTitle').textContent = title;
    document.getElementById('infoModalBody').innerHTML = `<div style="line-height:1.6;">${body}</div>`;
    NT.openModal('infoModal');
  });

  function openEditModal(title, html, onSave) {
    document.getElementById('editModalTitle').textContent = title;
    document.getElementById('editModalBody').innerHTML = html;
    editSaveFn = onSave;
    NT.openModal('editModal');
  }

  document.getElementById('saveEditModalBtn').addEventListener('click', () => {
    if (editSaveFn) {
      editSaveFn();
      NT.saveState();
      NT.renderAll();
      NT.toast(NT.t('toast.changesSaved'));
    }
    NT.closeModal('editModal');
  });

  Object.assign(NT, { openEditModal });
})();
