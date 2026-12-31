/* ============================================================
   VIEW: ANALYTICS & GRAPHS
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let analyticsRange = '14';
  let analyticsEnd = NT.todayStr();
  let analyticsStart = NT.shiftDate(NT.todayStr(), -13);
  let weightForecastDays = 14;
  const weightSeriesVisibility = { actual: true, ma: true, est: true, goal: true };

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

  function buildDateRange(start, end) {
    const dates = [];
    let cur = start;
    while (cur <= end && dates.length < 900) {
      dates.push(cur);
      cur = NT.shiftDate(cur, 1);
    }
    return dates;
  }

  function computeWeightAnalytics(pid, dates, summaries, currentEndWeight, m) {
    const dayMap = new Map(summaries.map(s => [s.date, s]));
    const logs = (NT.state.weightLogs || [])
      .filter(w => w.profileId === pid)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));

    const inWindow = logs.filter(w => w.date >= dates[0] && w.date <= dates[dates.length - 1]);
    const actualWeightByDate = new Map(inWindow.map(w => [w.date, Number(w.weight)]));

    // Moving average (7-day trailing) over actual weigh-ins
    const maByDate = new Map();
    for (const w of inWindow) {
      const start7 = NT.shiftDate(w.date, -6);
      const windowVals = logs
        .filter(x => x.date >= start7 && x.date <= w.date)
        .map(x => Number(x.weight))
        .filter(v => !isNaN(v));
      if (windowVals.length) maByDate.set(w.date, NT.round1(windowVals.reduce((a, b) => a + b, 0) / windowVals.length));
    }

    // Calorie-estimated weight: anchor at latest weigh-in on/before window start,
    // else at profile current weight on window start.
    const anchorLog = [...logs].reverse().find(w => w.date <= dates[0]) || logs[0] || null;
    let anchorDate = anchorLog ? anchorLog.date : dates[0];
    let anchorWeight = anchorLog ? Number(anchorLog.weight) : Number(currentEndWeight);
    if (isNaN(anchorWeight) || anchorWeight <= 0) anchorWeight = Number(currentEndWeight) || 0;
    if (isNaN(anchorWeight) || anchorWeight <= 0) {
      // last resort: try any weight log or target
      const any = logs[logs.length - 1];
      anchorWeight = any ? Number(any.weight) : (Number((NT.state.profiles.find(pp=>pp.id===pid)||{}).targetWeight) || 80);
    }

    // If anchor is after window start (no prior logs), start at first log in window
    if (anchorLog && anchorLog.date > dates[0] && anchorLog.date <= dates[dates.length - 1]) {
      anchorDate = anchorLog.date;
      anchorWeight = Number(anchorLog.weight);
    }

    const estByDate = new Map();
    let cumulativeKcal = 0;
    const windowStart = dates[0];
    const windowEnd = dates[dates.length - 1];

    // Build balance from anchorDate through windowEnd (include days before window for correct baseline)
    const calcStart = anchorDate < windowStart ? anchorDate : windowStart;
    const calcDates = buildDateRange(calcStart, windowEnd);
    const getSummary = (d) => dayMap.get(d) || NT.getDaySummary(pid, d);
    const dailyTdee = (m && m.tdee) ? Number(m.tdee) : 0;
    const cumulativeByDate = new Map();
    for (const d of calcDates) {
      const s = getSummary(d);
      const hasFoodLog = s ? s.foods.length > 0 : false;
      // Only apply calorie delta on days with food logs; unlogged days held flat (conservative)
      if (hasFoodLog && s) {
        const dailyBurn = dailyTdee + (Number(s.burned) || 0);
        cumulativeKcal += (s.intake.kcal - dailyBurn);
      }
      cumulativeByDate.set(d, cumulativeKcal);
    }

    // Determine anchor cumulative baseline
    const anchorCum = cumulativeByDate.get(anchorDate) ?? 0;
    for (const d of dates) {
      if (d < anchorDate) {
        estByDate.set(d, null);
        continue;
      }
      const deltaKg = ((cumulativeByDate.get(d) ?? anchorCum) - anchorCum) / 7700;
      estByDate.set(d, NT.round1(anchorWeight + deltaKg));
    }

    // Goal trajectory: linear from window start actual/anchor/profile weight toward target at goalRate
    const goalRatePerWeek = Number((NT.state.profiles.find(pp => pp.id === pid) || {}).goalRate) || -0.5; // kg/week
    const targetWeight = Number((NT.state.profiles.find(pp => pp.id === pid) || {}).targetWeight);
    // start point: latest actual on/before window start, else anchor/profile current
    const startRef = [...logs].reverse().find(w => w.date <= dates[0]);
    const goalStartWeight = startRef ? Number(startRef.weight) : anchorWeight;
    const goalStartDate = startRef ? startRef.date : dates[0];
    const goalByDate = new Map();
    for (const d of dates) {
      const daysFromStart = Math.round((new Date(d + 'T12:00:00') - new Date(goalStartDate + 'T12:00:00')) / 86400000);
      const projected = goalStartWeight + (goalRatePerWeek * daysFromStart / 7);
      goalByDate.set(d, NT.round1(projected));
    }

    // Forecast: extend from window end using avg daily balance over logged days in window
    const loggedDays = summaries.filter(s => s.foods.length > 0);
    const dailyTdeeForAvg = (m && m.tdee) ? Number(m.tdee) : 0;
    const avgDailyBalance = loggedDays.length
      ? loggedDays.reduce((a, s) => a + (s.intake.kcal - (dailyTdeeForAvg + (Number(s.burned) || 0))), 0) / loggedDays.length
      : null;

    // last estimated weight at window end (or anchor)
    let lastEst = estByDate.get(windowEnd);
    if (lastEst === null || lastEst === undefined) {
      // fallback: compute from anchor
      lastEst = NT.round1(anchorWeight + (((cumulativeByDate.get(windowEnd) ?? anchorCum) - anchorCum) / 7700));
    }

    const lastActual = [...inWindow].reverse()[0] || null;
    const firstActual = inWindow[0] || null;

    // Actual change
    let actualChange = null;
    if (firstActual && lastActual && firstActual.date !== lastActual.date) {
      actualChange = NT.round1(Number(lastActual.weight) - Number(firstActual.weight));
    }

    // Estimated change over window (from first day in window with est to end)
    let estChange = null;
    const firstEstDay = dates.find(d => estByDate.get(d) !== null && estByDate.get(d) !== undefined);
    if (firstEstDay) {
      const estStartVal = estByDate.get(firstEstDay);
      const estEndVal = estByDate.get(windowEnd);
      if (estStartVal !== null && estEndVal !== null && estStartVal !== undefined && estEndVal !== undefined) {
        estChange = NT.round1(estEndVal - estStartVal);
      }
    }

    const windowDays = dates.length;
    const goalChange = NT.round1(goalRatePerWeek * windowDays / 7);

    // ETA to target (based on avg daily balance)
    let etaDays = null;
    let etaDate = null;
    let etaDirectionOk = true;
    const currentWeightRef = lastActual ? Number(lastActual.weight) : (Number(lastEst) || anchorWeight);
    const remaining = targetWeight - currentWeightRef; // negative means need to lose
    if (!isNaN(targetWeight) && Math.abs(remaining) >= 0.05) {
      if (avgDailyBalance === null) {
        etaDirectionOk = false; // unknown
        etaDays = null;
      } else {
        const dailyKg = avgDailyBalance / 7700;
        if (Math.abs(dailyKg) < 0.001) {
          etaDirectionOk = false;
          etaDays = Infinity;
        } else if ((remaining < 0 && dailyKg < 0) || (remaining > 0 && dailyKg > 0)) {
          etaDays = Math.ceil(Math.abs(remaining / dailyKg));
          etaDate = NT.shiftDate(windowEnd, etaDays);
          etaDirectionOk = true;
        } else {
          etaDirectionOk = false;
          etaDays = Infinity;
        }
      }
    } else if (!isNaN(targetWeight)) {
      etaDays = 0;
      etaDate = windowEnd;
    }

    // Goal ETA (based on profile goal rate)
    let goalEtaDays = null;
    let goalEtaDate = null;
    if (!isNaN(targetWeight) && Math.abs(remaining) >= 0.05 && Math.abs(goalRatePerWeek) > 0.001) {
      const goalDailyKg = goalRatePerWeek / 7;
      if ((remaining < 0 && goalDailyKg < 0) || (remaining > 0 && goalDailyKg > 0)) {
        goalEtaDays = Math.ceil(Math.abs(remaining / goalDailyKg));
        goalEtaDate = NT.shiftDate(windowEnd, goalEtaDays);
      }
    } else if (!isNaN(targetWeight) && Math.abs(remaining) < 0.05) {
      goalEtaDays = 0;
      goalEtaDate = windowEnd;
    }

    return {
      dates,
      actualByDate: actualWeightByDate,
      maByDate,
      estByDate,
      goalByDate,
      avgDailyBalance,
      anchorDate,
      anchorWeight,
      actualChange,
      estChange,
      goalChange,
      goalRatePerWeek,
      targetWeight,
      lastActual,
      firstActual,
      etaDays,
      etaDate,
      etaDirectionOk,
      goalEtaDays,
      goalEtaDate,
      loggedDaysCount: loggedDays.length
    };
  }

  function buildWeightForecast(wa, forecastDays) {
    if (!forecastDays || forecastDays <= 0) {
      return { labels: wa.dates, actual: wa.dates.map(d => wa.actualByDate.has(d) ? wa.actualByDate.get(d) : null),
        ma: wa.dates.map(d => wa.maByDate.has(d) ? wa.maByDate.get(d) : null),
        est: wa.dates.map(d => wa.estByDate.has(d) ? wa.estByDate.get(d) : null),
        goal: wa.dates.map(d => wa.goalByDate.has(d) ? wa.goalByDate.get(d) : null),
        splitIndex: null };
    }
    const lastDate = wa.dates[wa.dates.length - 1];
    const futureDates = [];
    for (let i = 1; i <= forecastDays; i++) futureDates.push(NT.shiftDate(lastDate, i));
    const labels = [...wa.dates, ...futureDates];
    const splitIndex = wa.dates.length - 1;

    const actual = wa.dates.map(d => wa.actualByDate.has(d) ? wa.actualByDate.get(d) : null).concat(futureDates.map(() => null));
    const ma = wa.dates.map(d => wa.maByDate.has(d) ? wa.maByDate.get(d) : null).concat(futureDates.map(() => null));

    // Estimated: continue from last est using avgDailyBalance (only when we have logged data)
    const est = wa.dates.map(d => wa.estByDate.has(d) ? wa.estByDate.get(d) : null);
    let lastEst = null;
    for (let i = est.length - 1; i >= 0; i--) { if (est[i] !== null && est[i] !== undefined) { lastEst = est[i]; break; } }
    if (lastEst === null) lastEst = wa.anchorWeight;
    const avgBal = wa.avgDailyBalance;
    for (let i = 1; i <= forecastDays; i++) {
      if (avgBal === null) {
        est.push(null);
      } else {
        const v = lastEst + (avgBal * i) / 7700;
        est.push(NT.round1(v));
      }
    }

    // Goal: continue trajectory
    const goal = wa.dates.map(d => wa.goalByDate.has(d) ? wa.goalByDate.get(d) : null);
    // recompute goal end reference from last historical goal point
    let lastGoal = null;
    for (let i = goal.length - 1; i >= 0; i--) { if (goal[i] !== null && goal[i] !== undefined) { lastGoal = goal[i]; break; } }
    if (lastGoal === null) lastGoal = wa.anchorWeight;
    const goalDaily = (wa.goalRatePerWeek || 0) / 7;
    for (let i = 1; i <= forecastDays; i++) {
      goal.push(NT.round1(lastGoal + goalDaily * i));
    }

    return { labels, actual, ma, est, goal, splitIndex };
  }

  function fmtSignedKg(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    const v = NT.round1(n);
    return `${v > 0 ? '+' : ''}${v.toFixed(1)} kg`;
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

    // --- Daily Deficit / Surplus chart (bars anchored at maintenance) ---
    const balPoints = summaries.map((s, i) => {
      if (!s.foods.length) return { value: null, tip: null };
      const intake = Math.round(s.intake.kcal);
      const exercise = Math.round(s.burned);
      const net = Math.round(s.net);
      const totalBurn = Math.round(m.tdee + s.burned);
      const balance = Math.round(s.intake.kcal - (m.tdee + s.burned));
      const balColor = balance < 0 ? '#34d399' : balance > 0 ? '#fb923c' : '#e2e8f0';
      const balText = balance < 0
        ? t('an.balDeficit', { n: `−${formatKcal(Math.abs(balance))}` })
        : balance > 0
          ? t('an.balSurplus', { n: formatKcal(balance) })
          : t('an.balMaintenance');
      const tipRow = (label, val) => `
        <div style="display:flex;justify-content:space-between;gap:18px;">
          <span style="opacity:.75;">${escapeHtml(label)}</span><b style="white-space:nowrap;">${val}</b>
        </div>`;
      const tip = `
        <div style="font-weight:800;margin-bottom:6px;">${escapeHtml(dates[i])}</div>
        <div style="display:grid;gap:3px;font-size:12px;">
          ${tipRow(t('an.balIntake'), `${formatKcal(intake)} kcal`)}
          ${tipRow(t('an.balExercise'), `−${formatKcal(exercise)} kcal`)}
          ${tipRow(t('an.tipNet'), `${formatKcal(net)} kcal`)}
          ${tipRow(t('an.balTdee'), `${formatKcal(m.tdee)} kcal`)}
          ${tipRow(t('an.balTotalBurn'), `${formatKcal(totalBurn)} kcal`)}
        </div>
        <div style="margin-top:7px;font-weight:800;color:${balColor};">${escapeHtml(balText)}</div>
      `;
      return { value: net, tip };
    });

    // Period average of the bar values (net intake) across logged days only.
    const loggedNetValues = balPoints.filter(p => p.value !== null).map(p => p.value);
    const avgNet = loggedNetValues.length >= 2
      ? Math.round(loggedNetValues.reduce((a, v) => a + v, 0) / loggedNetValues.length)
      : null;

    chartConfigs.anBalance = {
      type: 'balance',
      title: t('an.defTitle'),
      labels: dates,
      points: balPoints,
      base: m.tdee,
      target: m.targetKcal,
      avg: avgNet,
      baseLabel: t('an.defLineMaint', { n: formatKcal(m.tdee) }),
      targetLabel: t('an.defLineTarget', { n: formatKcal(m.targetKcal) }),
      avgLabel: avgNet !== null ? t('an.defLineAvg', { n: formatKcal(avgNet) }) : '',
      unit: 'kcal'
    };
    NT.renderBalanceChart('anBalanceChart', chartConfigs.anBalance);

        // --- Weight Trend + Calorie Estimate + Goal widget ---
    const effectiveCurrentWeight = NT.getEffectiveCurrentWeight ? NT.getEffectiveCurrentWeight(p) : Number(p.currentWeight);
    const wa = computeWeightAnalytics(p.id, dates, summaries, Number(effectiveCurrentWeight), m);
    const wf = buildWeightForecast(wa, weightForecastDays);

    // Render legend toggles
    const seriesMeta = [
      { key: 'actual', name: t('an.serActual'), color: '#0d9488', dash: '' },
      { key: 'ma',     name: t('an.serMa'),     color: '#2563eb', dash: '6,4' },
      { key: 'est',    name: t('an.serCalEst'), color: '#f59e0b', dash: '4,4' },
      { key: 'goal',   name: t('an.serGoal'),   color: '#8b5cf6', dash: '2,5' },
    ];
    const legendEl = document.getElementById('anWeightLegend');
    if (legendEl) {
      legendEl.innerHTML = seriesMeta.map(s => `
        <button type="button" class="legend-toggle ${weightSeriesVisibility[s.key] ? '' : 'off'}" data-series="${s.key}">
          <span class="legend-swatch ${s.dash ? (s.dash === '2,5' ? 'dotted' : 'dashed') : ''}" style="border-top-color:${s.color};"></span>
          <span>${escapeHtml(s.name)}</span>
        </button>
      `).join('') + `
        <span style="margin-left:auto; display:inline-flex; align-items:center; gap:7px; font-size:12px; color:var(--text-muted); font-weight:600;">
          <span class="legend-swatch dashed" style="border-top-color:#ef4444;"></span>${escapeHtml(t('an.serTarget'))}
        </span>
      `;
    }

    const seriesForChart = [
      { name: t('an.serActual'), color: '#0d9488', width: 2.6, dash: '', values: wf.actual, hidden: !weightSeriesVisibility.actual, spanGaps: false, showDots: true, dotRadius: 3.5 },
      { name: t('an.serMa'),     color: '#2563eb', width: 2.2, dash: '6,4', values: wf.ma, hidden: !weightSeriesVisibility.ma, spanGaps: true, showDots: false },
      { name: t('an.serCalEst'), color: '#f59e0b', width: 2.2, dash: '4,4', values: wf.est, hidden: !weightSeriesVisibility.est, spanGaps: true, showDots: false },
      { name: t('an.serGoal'),   color: '#8b5cf6', width: 2.0, dash: '2,5', values: wf.goal, hidden: !weightSeriesVisibility.goal, spanGaps: true, showDots: false },
    ];

    chartConfigs.anWeight = {
      type: 'multiline',
      title: t('an.weightTitle'),
      labels: wf.labels,
      series: seriesForChart,
      target: Number(p.targetWeight),
      targetLabel: `${t('an.serTarget')}: ${NT.round1(Number(p.targetWeight))} kg`,
      unit: 'kg',
      splitIndex: wf.splitIndex,
      splitLabel: t('an.forecastSplit'),
    };
    NT.renderMultiLineChart('anWeightChart', chartConfigs.anWeight);

    // Insights
    const actualSub = wa.firstActual && wa.lastActual
      ? t('an.insActualSub', { n: new Set((NT.state.weightLogs || []).filter(w => w.profileId === p.id && w.date >= analyticsStart && w.date <= analyticsEnd).map(w => w.date)).size })
      : t('an.insNeedWeigh');
    const estRatePerWeek = (wa.avgDailyBalance !== null) ? (wa.avgDailyBalance * 7 / 7700) : null;
    const estSub = estRatePerWeek !== null
      ? t('an.insEstSub', { rate: (estRatePerWeek > 0 ? '+' : '') + estRatePerWeek.toFixed(2), kcal: (wa.avgDailyBalance > 0 ? '+' : '') + Math.round(wa.avgDailyBalance) })
      : t('an.insEtaNoLogs');

    let etaMain = '—';
    let etaSub = '';
    if (!isNaN(wa.targetWeight) && wa.etaDays === 0) {
      etaMain = t('an.insGoalReached');
      etaSub = '';
    } else if (wa.avgDailyBalance === null) {
      etaMain = '—';
      etaSub = t('an.insEtaNoLogs');
    } else if (!wa.etaDirectionOk) {
      etaMain = '—';
      etaSub = t('an.insEtaWrongWay');
    } else if (wa.etaDate) {
      etaMain = wa.etaDate;
      const weeks = (wa.etaDays / 7).toFixed(1);
      etaSub = t('an.insEtaWeeks', { wk: weeks });
    }

    // Goal ETA as secondary hint in subtitle when available
    let goalEtaHint = '';
    if (wa.goalEtaDate && wa.goalEtaDays > 0) {
      goalEtaHint = ' · ' + t('an.insEtaGoal', { date: wa.goalEtaDate, wk: (wa.goalEtaDays / 7).toFixed(1) });
    } else if (wa.goalEtaDays === 0) {
      goalEtaHint = ' · ' + t('an.insGoalReached');
    }

    const insightsEl = document.getElementById('anWeightInsights');
    if (insightsEl) {
      insightsEl.innerHTML = `
        <div class="balance-stat">
          <div class="balance-stat-label">${escapeHtml(t('an.insActual'))}</div>
          <div class="balance-stat-val ${wa.actualChange !== null ? (wa.actualChange < 0 ? 'text-success' : (wa.actualChange > 0 ? 'text-danger' : '')) : ''}">${wa.actualChange !== null ? escapeHtml(fmtSignedKg(wa.actualChange)) : '—'}</div>
          <div class="balance-stat-sub">${escapeHtml(actualSub)}</div>
        </div>
        <div class="balance-stat">
          <div class="balance-stat-label">${escapeHtml(t('an.insEst'))}</div>
          <div class="balance-stat-val ${wa.estChange !== null ? (wa.estChange < 0 ? 'text-success' : (wa.estChange > 0 ? 'text-danger' : '')) : ''}">${wa.estChange !== null ? escapeHtml(fmtSignedKg(wa.estChange)) : '—'}</div>
          <div class="balance-stat-sub">${escapeHtml(estSub)}</div>
        </div>
        <div class="balance-stat">
          <div class="balance-stat-label">${escapeHtml(t('an.insGoal'))}</div>
          <div class="balance-stat-val text-accent">${escapeHtml(fmtSignedKg(wa.goalChange))}</div>
          <div class="balance-stat-sub">${escapeHtml(t('an.insGoalSub', { delta: (wa.goalChange > 0 ? '+' : '') + wa.goalChange.toFixed(1), n: dates.length }))}</div>
        </div>
        <div class="balance-stat">
          <div class="balance-stat-label">${escapeHtml(t('an.insEta'))}</div>
          <div class="balance-stat-val ${wa.etaDate ? 'text-accent' : ''}" style="font-size:18px;">${escapeHtml(etaMain)}</div>
          <div class="balance-stat-sub">${escapeHtml((etaSub + goalEtaHint) || '—')}</div>
        </div>
      `;
    }

    const noteEl = document.getElementById('anWeightNote');
    if (noteEl) {
      if (wa.avgDailyBalance === null && !wa.lastActual) {
        noteEl.textContent = '';
      } else {
        noteEl.textContent = t('an.weightNote', {
          w: NT.round1(wa.anchorWeight).toFixed(1),
          date: wa.anchorDate,
          kcal: (wa.avgDailyBalance !== null ? ((wa.avgDailyBalance > 0 ? '+' : '') + Math.round(wa.avgDailyBalance)) : '0')
        });
      }
    }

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

  // Forecast horizon pills
  document.getElementById('weightForecastPills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-forecast]');
    if (!btn) return;
    weightForecastDays = Number(btn.dataset.forecast) || 0;
    document.querySelectorAll('#weightForecastPills [data-forecast]').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.forecast) === weightForecastDays);
    });
    renderAnalytics();
  });

  // Legend toggles
  document.getElementById('anWeightLegend').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-series]');
    if (!btn) return;
    const key = btn.dataset.series;
    if (!(key in weightSeriesVisibility)) return;
    weightSeriesVisibility[key] = !weightSeriesVisibility[key];
    renderAnalytics();
  });

  Object.assign(NT, { renderAnalytics });
})();
