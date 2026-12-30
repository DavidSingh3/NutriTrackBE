/* ============================================================
   VIEW: ANALYTICS & GRAPHS
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let analyticsRange = '14';
  let analyticsEnd = NT.todayStr();
  let analyticsStart = NT.shiftDate(NT.todayStr(), -13);

  function renderAnalytics() {
    const { t, escapeHtml, round1, shiftDate, getActiveProfile, calcMetrics, getDaySummary, chartConfigs, renderLineChart, renderBarChart } = NT;
    const p = getActiveProfile();
    if (!p) return;
    const m = calcMetrics(p);
    document.getElementById('analyticsStartDate').value = analyticsStart;
    document.getElementById('analyticsEndDate').value = analyticsEnd;

    const dates = [];
    let cur = analyticsStart;
    while (cur <= analyticsEnd && dates.length < 366) {
      dates.push(cur);
      cur = shiftDate(cur, 1);
    }
    const calVals = dates.map(d => getDaySummary(p.id, d).net);
    const pVals = dates.map(d => getDaySummary(p.id, d).intake.p);
    const loggedDays = dates.filter(d => getDaySummary(p.id, d).foods.length > 0);
    const avgCal = loggedDays.length ? Math.round(loggedDays.reduce((a, d) => a + getDaySummary(p.id, d).net, 0) / loggedDays.length) : 0;
    const avgP = loggedDays.length ? round1(loggedDays.reduce((a, d) => a + getDaySummary(p.id, d).intake.p, 0) / loggedDays.length) : 0;
    const avgBurn = dates.length ? Math.round(dates.reduce((a, d) => a + getDaySummary(p.id, d).burned, 0) / dates.length) : 0;

    document.getElementById('analyticsKpis').innerHTML = `
      <div class="stat-card"><div class="stat-label">${escapeHtml(t('an.loggedDays'))}</div><div class="stat-value">${loggedDays.length}</div><div class="stat-sub">${escapeHtml(t('an.ofDays', { n: dates.length }))}</div></div>
      <div class="stat-card"><div class="stat-label">${escapeHtml(t('an.avgNet'))}</div><div class="stat-value text-accent">${avgCal}</div><div class="stat-sub">${escapeHtml(t('an.targetKcal', { n: m.targetKcal }))}</div></div>
      <div class="stat-card"><div class="stat-label">${escapeHtml(t('an.avgProtein'))}</div><div class="stat-value">${avgP} g</div><div class="stat-sub">${escapeHtml(t('an.targetG', { n: m.proteinTarget }))}</div></div>
      <div class="stat-card"><div class="stat-label">${escapeHtml(t('an.avgBurn'))}</div><div class="stat-value text-burn">${avgBurn} kcal</div><div class="stat-sub">${escapeHtml(t('an.perDay'))}</div></div>
    `;

    const wLogs = NT.state.weightLogs
      .filter(w => w.profileId === p.id && w.date >= analyticsStart && w.date <= analyticsEnd)
      .sort((a, b) => a.date.localeCompare(b.date));
    chartConfigs.anWeight = { type: 'line', title: t('an.weightTitle'), labels: wLogs.map(w => w.date), values: wLogs.map(w => Number(w.weight)), target: Number(p.targetWeight), unit: 'kg', color: '#0d9488' };
    renderLineChart('anWeightChart', chartConfigs.anWeight.labels, chartConfigs.anWeight.values, chartConfigs.anWeight.target, 'kg', '#0d9488');

    chartConfigs.anCal = { type: 'bar', title: t('an.calTitle'), labels: dates, values: calVals, target: m.targetKcal, unit: 'kcal', color: '#0d9488' };
    renderBarChart('anCalChart', dates, calVals, m.targetKcal, 'kcal', '#0d9488');

    chartConfigs.anProtein = { type: 'bar', title: t('an.proteinTitle'), labels: dates, values: pVals, target: m.proteinTarget, unit: 'g', color: '#3b82f6' };
    renderBarChart('anProteinChart', dates, pVals, m.proteinTarget, 'g', '#3b82f6');
  }

  document.getElementById('analyticsPresets').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    document.querySelectorAll('#analyticsPresets .chip').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    analyticsRange = btn.dataset.range;
    analyticsEnd = NT.todayStr();
    if (analyticsRange === 'all') {
      const p = NT.getActiveProfile();
      const first = NT.state.foodLogs.filter(f => f.profileId === p.id).map(f => f.date).sort()[0];
      analyticsStart = first || NT.shiftDate(analyticsEnd, -29);
    } else {
      analyticsStart = NT.shiftDate(analyticsEnd, -(Number(analyticsRange) - 1));
    }
    renderAnalytics();
  });

  document.getElementById('analyticsStartDate').addEventListener('change', (e) => { analyticsStart = e.target.value; renderAnalytics(); });
  document.getElementById('analyticsEndDate').addEventListener('change', (e) => { analyticsEnd = e.target.value; renderAnalytics(); });
  document.getElementById('analyticsPrevBtn').addEventListener('click', () => {
    const days = analyticsRange === 'all' ? 30 : Number(analyticsRange);
    analyticsStart = NT.shiftDate(analyticsStart, -days);
    analyticsEnd = NT.shiftDate(analyticsEnd, -days);
    renderAnalytics();
  });
  document.getElementById('analyticsNextBtn').addEventListener('click', () => {
    const days = analyticsRange === 'all' ? 30 : Number(analyticsRange);
    analyticsStart = NT.shiftDate(analyticsStart, days);
    analyticsEnd = NT.shiftDate(analyticsEnd, days);
    renderAnalytics();
  });

  Object.assign(NT, { renderAnalytics });
})();
