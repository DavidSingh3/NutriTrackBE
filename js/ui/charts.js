/* ============================================================
   SVG CHARTS WITH AXES, GRIDLINES, TOOLTIPS & MAXIMIZE
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  const chartTip = document.getElementById('chartTooltip');
  const chartConfigs = {};

  function renderLineChart(containerId, labels, values, targetVal, unit = 'kg', color = '#0d9488', big = false) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!labels.length) {
      el.innerHTML = `<div class="text-subtle text-sm" style="padding:40px; text-align:center;">${NT.escapeHtml(NT.t('chart.noData'))}</div>`;
      return;
    }
    const W = big ? 980 : 540, H = big ? 440 : 250;
    const padL = 52, padR = 20, padT = 20, padB = 42;
    const allV = targetVal !== null && targetVal !== undefined ? [...values, targetVal] : [...values];
    let minV = Math.min(...allV), maxV = Math.max(...allV);
    if (minV === maxV) { minV -= 2; maxV += 2; }
    const padV = (maxV - minV) * 0.12;
    minV -= padV; maxV += padV;

    const xOf = (i) => labels.length === 1 ? (padL + W - padR) / 2 : padL + (i / (labels.length - 1)) * (W - padL - padR);
    const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV)) * (H - padT - padB);

    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const val = minV + (i / 4) * (maxV - minV);
      const y = yOf(val);
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>`;
      grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--text-subtle)">${NT.round1(val)}</text>`;
    }
    const step = Math.max(1, Math.ceil(labels.length / (big ? 10 : 6)));
    let xLabels = '';
    labels.forEach((lbl, i) => {
      if (i % step === 0 || i === labels.length - 1) {
        xLabels += `<text x="${xOf(i)}" y="${H - 14}" text-anchor="middle" font-size="11" fill="var(--text-subtle)">${NT.escapeHtml(lbl.slice(5))}</text>`;
      }
    });
    const targetLine = (targetVal !== null && targetVal !== undefined)
      ? `<line x1="${padL}" y1="${yOf(targetVal)}" x2="${W - padR}" y2="${yOf(targetVal)}" stroke="#ef4444" stroke-dasharray="6,4" stroke-width="1.5"/>`
      : '';
    const pts = values.map((v, i) => `${xOf(i)},${yOf(v)}`).join(' ');
    const dots = values.map((v, i) =>
      `<circle cx="${xOf(i)}" cy="${yOf(v)}" r="${big ? 6 : 4.5}" fill="${color}" stroke="var(--bg-surface)" stroke-width="2"
        class="chart-pt" data-tip="${NT.escapeHtml(labels[i])}: <strong>${NT.round1(v)} ${unit}</strong>" style="cursor:pointer;"/>`
    ).join('');

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}">
      ${grid}
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-width="1"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-width="1"/>
      ${xLabels}${targetLine}
      <polyline fill="none" stroke="${color}" stroke-width="2.5" points="${pts}"/>
      ${dots}
    </svg>`;
  }

  function renderBarChart(containerId, labels, values, targetVal, unit = 'kcal', color = '#0d9488', big = false) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!labels.length) {
      el.innerHTML = `<div class="text-subtle text-sm" style="padding:40px; text-align:center;">${NT.escapeHtml(NT.t('chart.noData'))}</div>`;
      return;
    }
    const W = big ? 980 : 540, H = big ? 440 : 250;
    const padL = 56, padR = 20, padT = 20, padB = 42;
    const maxV = Math.max(10, targetVal || 0, ...values) * 1.15;
    const yOf = (v) => padT + (1 - Math.max(0, v) / maxV) * (H - padT - padB);
    const barW = Math.max(8, Math.min(44, ((W - padL - padR) / labels.length) * 0.65));

    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const val = (i / 4) * maxV;
      const y = yOf(val);
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>`;
      grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--text-subtle)">${Math.round(val)}</text>`;
    }
    const step = Math.max(1, Math.ceil(labels.length / (big ? 12 : 7)));
    let bars = '', xLabels = '';
    labels.forEach((lbl, i) => {
      const cx = padL + ((i + 0.5) / labels.length) * (W - padL - padR);
      const y = yOf(values[i]);
      const h = Math.max(2, (H - padB) - y);
      bars += `<rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${h}" rx="4" fill="${values[i] > (targetVal || Infinity) ? '#f97316' : color}"
        class="chart-pt" data-tip="${NT.escapeHtml(lbl)}: <strong>${Math.round(values[i])} ${unit}</strong>" style="cursor:pointer;"/>`;
      if (i % step === 0 || i === labels.length - 1) {
        xLabels += `<text x="${cx}" y="${H - 14}" text-anchor="middle" font-size="11" fill="var(--text-subtle)">${NT.escapeHtml(lbl.slice(5))}</text>`;
      }
    });
    const targetLine = (targetVal !== null && targetVal !== undefined)
      ? `<line x1="${padL}" y1="${yOf(targetVal)}" x2="${W - padR}" y2="${yOf(targetVal)}" stroke="#ef4444" stroke-dasharray="6,4" stroke-width="1.5"/>`
      : '';

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}">
      ${grid}
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-width="1"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-width="1"/>
      ${xLabels}${bars}${targetLine}
    </svg>`;
  }

  document.addEventListener('mouseover', (e) => {
    const pt = e.target.closest('.chart-pt');
    if (!pt) return;
    chartTip.innerHTML = pt.getAttribute('data-tip');
    chartTip.classList.add('show');
  });

  document.addEventListener('mousemove', (e) => {
    if (!chartTip.classList.contains('show')) return;
    chartTip.style.left = (e.clientX + 12) + 'px';
    chartTip.style.top = (e.clientY - 36) + 'px';
  });

  document.addEventListener('mouseout', (e) => {
    if (e.target.closest('.chart-pt')) chartTip.classList.remove('show');
  });

  document.addEventListener('click', (e) => {
    const maxBtn = e.target.closest('[data-maximize]');
    if (!maxBtn) return;
    const cfg = chartConfigs[maxBtn.dataset.maximize];
    if (!cfg) return;
    document.getElementById('chartModalTitle').textContent = cfg.title;
    NT.openModal('chartModal');
    if (cfg.type === 'line') renderLineChart('chartModalBody', cfg.labels, cfg.values, cfg.target, cfg.unit, cfg.color, true);
    else renderBarChart('chartModalBody', cfg.labels, cfg.values, cfg.target, cfg.unit, cfg.color, true);
  });

  Object.assign(NT, { chartConfigs, renderLineChart, renderBarChart });
})();
