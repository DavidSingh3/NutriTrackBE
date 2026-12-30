/* ============================================================
   VIEW: DASHBOARD
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});

  function renderDashboard() {
    const { t, escapeHtml, round1, todayStr, shiftDate, getActiveProfile, getEffectiveCurrentWeight, calcMetrics, getDaySummary, chartConfigs, renderLineChart, renderBarChart } = NT;
    const p = getActiveProfile();
    if (!p) return;
    const m = calcMetrics(p);
    const ds = getDaySummary(p.id, todayStr());
    const remaining = m.targetKcal - ds.net;
    const currentWeight = getEffectiveCurrentWeight(p);
    const startWeight = Number(p.startWeight) || currentWeight;
    const lost = round1(startWeight - currentWeight);
    const toGo = round1(Math.max(0, currentWeight - p.targetWeight));
    const totalToLose = Math.max(0.1, startWeight - p.targetWeight);
    const pctGoal = Math.min(100, Math.max(0, Math.round((lost / totalToLose) * 100)));
    const weeksLeft = (toGo > 0 && p.goalRate < 0) ? Math.ceil(toGo / Math.abs(p.goalRate)) : 0;
    const sexLabel = p.sex === 'female' ? t('prof.female') : t('prof.male');

    document.getElementById('dashWelcome').textContent = t('dash.welcome', { name: p.name });
    document.getElementById('dashProfileMeta').textContent =
      t('dash.meta', { age: m.age, sex: sexLabel, height: p.height, activity: p.activity, goal: p.goalRate });

    document.getElementById('dashCalorieCards').innerHTML = `
      <div class="stat-card">
        <button class="info-btn" data-info="dailyTarget" aria-label="${escapeHtml(t('dash.dailyTarget'))}">i</button>
        <div class="stat-label">${escapeHtml(t('dash.dailyTarget'))}</div>
        <div class="stat-value text-accent">${m.targetKcal} <span style="font-size:14px;">kcal</span></div>
        <div class="stat-sub"><span class="jargon" data-term="TDEE" tabindex="0">TDEE</span> ${m.tdee} • <span class="jargon" data-term="Deficit" tabindex="0">Deficit</span> ${m.dailyDeficitGoal}</div>
      </div>
      <div class="stat-card">
        <button class="info-btn" data-info="foodIntake" aria-label="${escapeHtml(t('dash.foodIntake'))}">i</button>
        <div class="stat-label">${escapeHtml(t('dash.foodIntake'))}</div>
        <div class="stat-value">${ds.intake.kcal} <span style="font-size:14px;">kcal</span></div>
        <div class="stat-sub">${escapeHtml(t('dash.itemsToday', { n: ds.foods.length }))}</div>
      </div>
      <div class="stat-card">
        <button class="info-btn" data-info="exerciseBurn" aria-label="${escapeHtml(t('dash.exerciseBurn'))}">i</button>
        <div class="stat-label">${escapeHtml(t('dash.exerciseBurn'))}</div>
        <div class="stat-value text-burn">${ds.burned} <span style="font-size:14px;">kcal</span></div>
        <div class="stat-sub">${escapeHtml(t('dash.sessionsToday', { n: ds.exs.length }))}</div>
      </div>
      <div class="stat-card">
        <button class="info-btn" data-info="remainingNet" aria-label="${escapeHtml(t('dash.remainingNet'))}">i</button>
        <div class="stat-label">${escapeHtml(t('dash.remainingNet'))}</div>
        <div class="stat-value ${remaining >= 0 ? 'text-success' : 'text-danger'}">${remaining} <span style="font-size:14px;">kcal</span></div>
        <div class="stat-sub">${escapeHtml(t('dash.netToday', { n: ds.net }))}</div>
      </div>
    `;

    document.getElementById('dashGoalCards').innerHTML = `
      <div class="stat-card">
        <button class="info-btn" data-info="currentWeight" aria-label="${escapeHtml(t('dash.currentWeight'))}">i</button>
        <div class="stat-label">${escapeHtml(t('dash.currentWeight'))}</div>
        <div class="stat-value">${round1(currentWeight)} <span style="font-size:14px;">kg</span></div>
        <div class="stat-sub">${escapeHtml(t('dash.startWeight', { w: round1(startWeight) }))}</div>
      </div>
      <div class="stat-card">
        <button class="info-btn" data-info="targetWeight" aria-label="${escapeHtml(t('dash.targetWeight'))}">i</button>
        <div class="stat-label">${escapeHtml(t('dash.targetWeight'))}</div>
        <div class="stat-value text-accent">${p.targetWeight} <span style="font-size:14px;">kg</span></div>
        <div class="stat-sub">${toGo > 0 ? escapeHtml(t('dash.toGo', { w: toGo })) : escapeHtml(t('dash.goalReached'))}</div>
      </div>
      <div class="stat-card">
        <button class="info-btn" data-info="weightDelta" aria-label="${escapeHtml(t('dash.weightDelta'))}">i</button>
        <div class="stat-label">${escapeHtml(t('dash.weightDelta'))}</div>
        <div class="stat-value ${lost >= 0 ? 'text-success' : 'text-danger'}">${lost > 0 ? '−' : '+'}${Math.abs(lost)} <span style="font-size:14px;">kg</span></div>
        <div class="stat-sub">${escapeHtml(t('dash.pctGoal', { pct: pctGoal }))}</div>
      </div>
      <div class="stat-card">
        <button class="info-btn" data-info="estTimeLeft" aria-label="${escapeHtml(t('dash.estTimeLeft'))}">i</button>
        <div class="stat-label">${escapeHtml(t('dash.estTimeLeft'))}</div>
        <div class="stat-value">${weeksLeft ? escapeHtml(t('dash.weeksLeft', { w: weeksLeft })) : '—'}</div>
        <div class="stat-sub">${escapeHtml(t('dash.atRate', { rate: p.goalRate }))}</div>
      </div>
    `;

    const macros = [
      { label: t('dash.protein'), val: ds.intake.p, target: m.proteinTarget, color: '#0d9488' },
      { label: t('dash.carbs'), val: ds.intake.c, target: m.carbTarget, color: '#3b82f6' },
      { label: t('dash.fat'), val: ds.intake.f, target: m.fatTarget, color: '#f59e0b' }
    ];
    document.getElementById('dashMacroBars').innerHTML = macros.map(mc => {
      const realPct = mc.target > 0 ? Math.round((mc.val / mc.target) * 100) : 0;
      const barW = Math.min(100, Math.max(0, realPct));
      const over = realPct > 100;
      return `
        <div class="macro-row">
          <div class="macro-top">
            <span>${escapeHtml(mc.label)}</span>
            <span class="${over ? 'text-danger' : ''}">${mc.val} g / ${mc.target} g (${realPct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${barW}%; background:${over ? '#ef4444' : mc.color};"></div>
          </div>
        </div>
      `;
    }).join('');

    document.getElementById('dashMetabolicList').innerHTML = `
      <div class="flex justify-between mb-8"><span>${escapeHtml(t('dash.bmrRow'))}</span><strong>${escapeHtml(t('dash.kcalPerDay', { n: m.bmr }))}</strong></div>
      <div class="flex justify-between mb-8"><span>${escapeHtml(t('dash.tdeeRow', { act: p.activity }))}</span><strong>${escapeHtml(t('dash.kcalPerDay', { n: m.tdee }))}</strong></div>
      <div class="flex justify-between mb-8"><span>${escapeHtml(t('dash.deficitRow'))}</span><strong>${escapeHtml(t('dash.kcalPerDay', { n: m.dailyDeficitGoal }))}</strong></div>
      <div class="flex justify-between"><span>${escapeHtml(t('dash.proteinRatioRow'))}</span><strong>${p.proteinPerKg} g/kg (${m.proteinTarget} g)</strong></div>
    `;

    const wLogs = NT.state.weightLogs.filter(w => w.profileId === p.id).sort((a, b) => a.date.localeCompare(b.date));
    const wLabels = wLogs.map(w => w.date), wVals = wLogs.map(w => Number(w.weight));
    chartConfigs.dashWeight = { type: 'line', title: t('dash.weightChart'), labels: wLabels, values: wVals, target: Number(p.targetWeight), unit: 'kg', color: '#0d9488' };
    renderLineChart('dashWeightChart', wLabels, wVals, Number(p.targetWeight), 'kg', '#0d9488');

    const cLabels = [], cVals = [];
    for (let i = 6; i >= 0; i--) {
      const d = shiftDate(todayStr(), -i);
      cLabels.push(d);
      cVals.push(getDaySummary(p.id, d).net);
    }
    chartConfigs.dashCal = { type: 'bar', title: t('dash.calChart'), labels: cLabels, values: cVals, target: m.targetKcal, unit: 'kcal', color: '#0d9488' };
    renderBarChart('dashCalChart', cLabels, cVals, m.targetKcal, 'kcal', '#0d9488');
  }

  Object.assign(NT, { renderDashboard });
})();
