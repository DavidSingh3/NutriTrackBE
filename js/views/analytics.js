/* ============================================================
   VIEW: ANALYTICS & GRAPHS
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let analyticsRange = '14';
  let analyticsEnd = NT.todayStr();
  let analyticsStart = NT.shiftDate(NT.todayStr(), -13);

  function getWindowDates() {
    const dates = [];
    let cur = analyticsStart;
    while (cur <= analyticsEnd && dates.length < 731) {
      dates.push(cur);
      cur = NT.shiftDate(cur, 1);
    }
    return dates;
  }

  function getWindowDays() {
    if (analyticsRange === '1') return 1;
    const s = new Date(analyticsStart + 'T12:00:00');
    const e = new Date(analyticsEnd + 'T12:00:00');
    const diff = Math.round((e - s) / 86400000) + 1;
    return Math.max(1, diff || 1);
  }

  function setPresetActive(range) {
    document.querySelectorAll('#analyticsPresets .chip').forEach(c => {
      c.classList.toggle('active', c.dataset.range === range);
    });
  }

  function formatKcal(n) {
    return Math.round(n).toLocaleString();
  }

  function renderAnalytics() {
    const { t, escapeHtml, round1, getActiveProfile, calcMetrics, getDaySummary, chartConfigs, renderLineChart, renderBarChart } = NT;
    const p = getActiveProfile();
    if (!p) return;
    const m = calcMetrics(p);

    const isOneDay = analyticsRange === '1' || analyticsStart === analyticsEnd;
    if (analyticsRange === '1') analyticsEnd = analyticsStart;

    document.getElementById('analyticsStartDate').value = analyticsStart;
    document.getElementById('analyticsEndDate').value = analyticsEnd;
    document.getElementById('analyticsDateSep').style.display = analyticsRange === '1' ? 'none' : '';
    document.getElementById('analyticsEndDate').style.display = analyticsRange === '1' ? 'none' : '';

    const prevBtn = document.getElementById('analyticsPrevBtn');
    const nextBtn = document.getElementById('analyticsNextBtn');
    if (analyticsRange === '1') {
      prevBtn.textContent = t('an.prevDay');
      nextBtn.textContent = t('an.nextDay');
    } else {
      prevBtn.textContent = t('an.prev');
      nextBtn.textContent = t('an.next');
    }

    const dates = getWindowDates();
    const summaries = dates.map(d => getDaySummary(p.id, d));
    const calVals = summaries.map(s => s.net);
    const pVals = summaries.map(s => s.intake.p);
    const loggedSummaries = summaries.filter(s => s.foods.length > 0);
    const unloggedDays = dates.length - loggedSummaries.length;

    const avgCal = loggedSummaries.length ? Math.round(loggedSummaries.reduce((a, s) => a + s.net, 0) / loggedSummaries.length) : 0;
    const avgP = loggedSummaries.length ? round1(loggedSummaries.reduce((a, s) => a + s.intake.p, 0) / loggedSummaries.length) : 0;
    const avgBurn = dates.length ? Math.round(summaries.reduce((a, s) => a + s.burned, 0) / dates.length) : 0;

    document.getElementById('analyticsKpis').innerHTML = `
      <div class="stat-card"><div class="stat-label">${escapeHtml(t('an.loggedDays'))}</div><div class="stat-value">${loggedSummaries.length}</div><div class="stat-sub">${escapeHtml(t('an.ofDays', { n: dates.length }))}</div></div>
      <div class="stat-card"><div class="stat-label">${escapeHtml(t('an.avgNet'))}</div><div class="stat-value text-accent">${avgCal}</div><div class="stat-sub">${escapeHtml(t('an.targetKcal', { n: m.targetKcal }))}</div></div>
      <div class="stat-card"><div class="stat-label">${escapeHtml(t('an.avgProtein'))}</div><div class="stat-value">${avgP} g</div><div class="stat-sub">${escapeHtml(t('an.targetG', { n: m.proteinTarget }))}</div></div>
      <div class="stat-card"><div class="stat-label">${escapeHtml(t('an.avgBurn'))}</div><div class="stat-value text-burn">${avgBurn} kcal</div><div class="stat-sub">${escapeHtml(t('an.perDay'))}</div></div>
    `;

    // Energy Balance (Surplus / Deficit) Widget with TDEE vs Exercise breakdown
    const totalIntake = Math.round(summaries.reduce((a, s) => a + s.intake.kcal, 0));
    const totalExercise = Math.round(summaries.reduce((a, s) => a + s.burned, 0));
    const totalExSessions = summaries.reduce((a, s) => a + s.exs.length, 0);
    const totalTdee = Math.round(m.tdee * dates.length);
    const totalBurned = totalTdee + totalExercise;
    const balance = totalIntake - totalBurned;
    const estKg = Math.round((balance / 7700) * 100) / 100;
    const tdeePct = totalBurned > 0 ? Math.round((totalTdee / totalBurned) * 100) : 0;
    const exPct = totalBurned > 0 ? (100 - tdeePct) : 0;

    const balClass = balance < 0 ? 'text-success' : (balance > 0 ? 'text-danger' : '');
    const balLabel = balance < 0
      ? t('an.balDeficit', { n: `−${formatKcal(Math.abs(balance))}` })
      : (balance > 0 ? t('an.balSurplus', { n: formatKcal(balance) }) : t('an.balMaintenance'));
    const estKgLabel = `${estKg > 0 ? '+' : (estKg < 0 ? '−' : '')}${Math.abs(estKg).toFixed(2)}`;
    const balSub = isOneDay
      ? t('an.balSubOne', { date: analyticsStart })
      : t('an.balSubMany', { n: dates.length, start: analyticsStart, end: analyticsEnd });

    document.getElementById('analyticsBalanceCard').innerHTML = `
      <div class="card-header">
        <div>
          <div class="card-title">${escapeHtml(t('an.balTitle'))}</div>
          <div class="card-subtitle">${escapeHtml(balSub)}</div>
        </div>
        <div style="text-align:right;">
          <div class="fw-700 ${balClass}" style="font-size:22px; line-height:1.15;">${escapeHtml(balLabel)}</div>
          <div class="text-sm text-subtle">${escapeHtml(t('an.balEstLoss', { kg: estKgLabel }))}</div>
        </div>
      </div>

      <div class="balance-stats">
        <div class="balance-stat">
          <div class="balance-stat-label">${escapeHtml(t('an.balIntake'))}</div>
          <div class="balance-stat-val">${formatKcal(totalIntake)} <span class="text-sm text-subtle">kcal</span></div>
          <div class="balance-stat-sub">${escapeHtml(t('an.balLoggedSub', { logged: loggedSummaries.length, n: dates.length }))}</div>
        </div>
        <div class="balance-stat">
          <div class="balance-stat-label">${escapeHtml(t('an.balTotalBurn'))}</div>
          <div class="balance-stat-val">${formatKcal(totalBurned)} <span class="text-sm text-subtle">kcal</span></div>
          <div class="balance-stat-sub">${escapeHtml(t('an.balBurnSub'))}</div>
        </div>
        <div class="balance-stat">
          <div class="balance-stat-label">${escapeHtml(t('an.balTdee'))}</div>
          <div class="balance-stat-val text-accent">${formatKcal(totalTdee)} <span class="text-sm text-subtle">kcal</span></div>
          <div class="balance-stat-sub">${escapeHtml(t('an.balTdeeSub', { per: formatKcal(m.tdee), n: dates.length }))}</div>
        </div>
        <div class="balance-stat">
          <div class="balance-stat-label">${escapeHtml(t('an.balExercise'))}</div>
          <div class="balance-stat-val text-burn">${formatKcal(totalExercise)} <span class="text-sm text-subtle">kcal</span></div>
          <div class="balance-stat-sub">${escapeHtml(t('an.balExSub', { n: totalExSessions }))}</div>
        </div>
      </div>

      <div class="burn-split-track" role="img" aria-label="${escapeHtml(t('an.balTotalBurn'))}: ${tdeePct}% TDEE, ${exPct}% Exercise">
        <div class="burn-seg-tdee" style="width:${tdeePct}%;"></div>
        <div class="burn-seg-ex" style="width:${exPct}%;"></div>
      </div>
      <div class="burn-legend">
        <span><span class="burn-dot burn-dot-tdee"></span><strong>${escapeHtml(t('an.balTdee'))}:</strong> ${formatKcal(totalTdee)} kcal (${escapeHtml(t('an.balPctBurn', { pct: tdeePct }))})</span>
        <span><span class="burn-dot burn-dot-ex"></span><strong>${escapeHtml(t('an.balExercise'))}:</strong> ${formatKcal(totalExercise)} kcal (${escapeHtml(t('an.balPctBurn', { pct: exPct }))})</span>
      </div>
      ${dates.length > 1 && unloggedDays > 0 ? `<div class="balance-note">${escapeHtml(t('an.balUnloggedNote', { n: unloggedDays }))}</div>` : ''}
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
    analyticsRange = btn.dataset.range;
    setPresetActive(analyticsRange);
    analyticsEnd = NT.todayStr();
    if (analyticsRange === 'all') {
      const p = NT.getActiveProfile();
      const first = p ? NT.state.foodLogs.filter(f => f.profileId === p.id).map(f => f.date).sort()[0] : null;
      analyticsStart = first || NT.shiftDate(analyticsEnd, -29);
    } else {
      analyticsStart = NT.shiftDate(analyticsEnd, -(Number(analyticsRange) - 1));
    }
    renderAnalytics();
  });

  document.getElementById('analyticsStartDate').addEventListener('change', (e) => {
    if (!e.target.value) return;
    analyticsStart = e.target.value;
    if (analyticsRange === '1') {
      analyticsEnd = analyticsStart;
    } else {
      analyticsRange = 'custom';
      setPresetActive(null);
      if (analyticsStart > analyticsEnd) analyticsEnd = analyticsStart;
    }
    renderAnalytics();
  });

  document.getElementById('analyticsEndDate').addEventListener('change', (e) => {
    if (!e.target.value) return;
    analyticsEnd = e.target.value;
    analyticsRange = 'custom';
    setPresetActive(null);
    if (analyticsEnd < analyticsStart) analyticsStart = analyticsEnd;
    renderAnalytics();
  });

  document.getElementById('analyticsPrevBtn').addEventListener('click', () => {
    const days = getWindowDays();
    analyticsStart = NT.shiftDate(analyticsStart, -days);
    analyticsEnd = NT.shiftDate(analyticsEnd, -days);
    renderAnalytics();
  });

  document.getElementById('analyticsNextBtn').addEventListener('click', () => {
    const days = getWindowDays();
    analyticsStart = NT.shiftDate(analyticsStart, days);
    analyticsEnd = NT.shiftDate(analyticsEnd, days);
    renderAnalytics();
  });

  document.getElementById('analyticsTodayBtn').addEventListener('click', () => {
    const days = getWindowDays();
    analyticsEnd = NT.todayStr();
    analyticsStart = NT.shiftDate(analyticsEnd, -(days - 1));
    renderAnalytics();
  });

  Object.assign(NT, { renderAnalytics });
})();
