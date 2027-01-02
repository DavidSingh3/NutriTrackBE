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
        class="chart-pt" data-tip-label="${NT.escapeHtml(labels[i])}" data-tip-value="${NT.round1(v)} ${unit}" style="cursor:pointer;"/>`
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
        class="chart-pt" data-tip-label="${NT.escapeHtml(lbl)}" data-tip-value="${Math.round(values[i])} ${unit}" style="cursor:pointer;"/>`;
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

  // Deficit / Surplus chart: floating bars anchored at the maintenance line.
  // cfg.points[i] = { value:Number|null, tip:HTMLString }
  // cfg.base = maintenance kcal, cfg.target = target kcal (both constant lines).
  function renderBalanceChart(containerId, cfg, big = false) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const labels = cfg.labels || [];
    const points = cfg.points || [];
    const base = Number(cfg.base);
    const target = (cfg.target === null || cfg.target === undefined || isNaN(Number(cfg.target)))
      ? null : Number(cfg.target);
    const avg = (cfg.avg === null || cfg.avg === undefined || isNaN(Number(cfg.avg)))
      ? null : Number(cfg.avg);
    const unit = cfg.unit || 'kcal';
    const deficitColor = cfg.deficitColor || '#0d9488';
    const surplusColor = cfg.surplusColor || '#f97316';
    const baseColor = cfg.baseColor || '#64748b';
    const targetColor = cfg.targetColor || '#ef4444';
    const avgColor = cfg.avgColor || '#2563eb';

    const values = points.map(p => (p && p.value !== null && p.value !== undefined && !isNaN(Number(p.value)))
      ? Number(p.value) : null);

    if (!labels.length || values.every(v => v === null)) {
      el.innerHTML = `<div class="text-subtle text-sm" style="padding:40px; text-align:center;">${NT.escapeHtml(NT.t('chart.noData'))}</div>`;
      return;
    }

    const W = big ? 980 : 920, H = big ? 450 : 300;
    const padL = 56, padR = 24, padT = 30, padB = 42;

    const domain = [base, ...(target !== null ? [target] : []), ...(avg !== null ? [avg] : []), ...values.filter(v => v !== null)];
    let minV = Math.min(...domain);
    let maxV = Math.max(...domain);
    if (minV === maxV) { minV -= 100; maxV += 100; }
    const padV = (maxV - minV) * 0.14;
    minV -= padV;
    maxV += padV;

    const bandW = (W - padL - padR) / labels.length;
    const xOf = (i) => labels.length === 1 ? (padL + W - padR) / 2 : padL + (i + 0.5) * bandW;
    const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV)) * (H - padT - padB);
    const yBase = yOf(base);
    const barW = Math.max(2, Math.min(34, bandW * 0.62));

    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const val = minV + (i / 4) * (maxV - minV);
      const y = yOf(val);
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>`;
      grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--text-subtle)">${Math.round(val)}</text>`;
    }

    const step = Math.max(1, Math.ceil(labels.length / (big ? 12 : 9)));
    let xLabels = '';
    labels.forEach((lbl, i) => {
      if (i % step === 0 || i === labels.length - 1) {
        xLabels += `<text x="${xOf(i)}" y="${H - 14}" text-anchor="middle" font-size="11" fill="var(--text-subtle)">${NT.escapeHtml(String(lbl).slice(5))}</text>`;
      }
    });

    // Constant reference lines with pill labels that stay readable over bars.
    const pillLabel = (x, y, text, color, anchor = 'start') => {
      const safe = NT.escapeHtml(text);
      const tw = text.length * 6.3;
      const w = Math.max(44, tw + 14);
      const rectX = anchor === 'end' ? x - tw - 7 : x - 7;
      return `<rect x="${rectX}" y="${y - 11.5}" width="${w}" height="16.5" rx="4" fill="var(--bg-surface)" opacity="0.92"/>
        <text x="${x}" y="${y + 0.5}" text-anchor="${anchor === 'end' ? 'end' : 'start'}" font-size="11" font-weight="800" fill="${color}">${safe}</text>`;
    };
    const baseLabelY = Math.max(padT + 12, yBase - 8);
    const targetY = target !== null ? yOf(target) : null;
    const targetLabelY = targetY !== null
      ? (targetY - 8 < padT + 12 ? targetY + 16 : targetY - 8)
      : 0;
    const baseLine = `
      <line x1="${padL}" y1="${yBase}" x2="${W - padR}" y2="${yBase}" stroke="${baseColor}" stroke-width="1.8"/>
      ${pillLabel(padL + 6, baseLabelY, cfg.baseLabel || `Maintenance ${Math.round(base)}`, baseColor)}`;
    const targetLine = target !== null ? `
      <line x1="${padL}" y1="${targetY}" x2="${W - padR}" y2="${targetY}" stroke="${targetColor}" stroke-dasharray="6,4" stroke-width="1.6"/>
      ${pillLabel(padL + 6, targetLabelY, cfg.targetLabel || `Target ${Math.round(target)}`, targetColor)}` : '';
    const avgY = avg !== null ? yOf(avg) : 0;
    const avgLine = avg !== null ? `
      <line x1="${padL}" y1="${avgY}" x2="${W - padR}" y2="${avgY}" stroke="${avgColor}" stroke-width="2.1" stroke-dasharray="9,4,2,4" stroke-linecap="round"/>
      ${pillLabel(W - padR - 5, Math.max(padT + 12, avgY - 8), cfg.avgLabel || `Avg ${Math.round(avg)}`, avgColor, 'end')}` : '';

    let bars = '';
    values.forEach((v, i) => {
      const cx = xOf(i);
      if (v === null) {
        // Faint marker for days with no food log (no misleading full deficit bar)
        bars += `<circle cx="${cx}" cy="${yBase}" r="2.2" fill="var(--text-subtle)" opacity="0.4"
          class="chart-pt" data-tip-label="${NT.escapeHtml(labels[i])}" data-tip-value="${NT.escapeHtml(NT.t('an.tipNoFood'))}" style="cursor:pointer;"/>`;
        return;
      }
      const yVal = yOf(v);
      const y = Math.min(yBase, yVal);
      const h = Math.max(2, Math.abs(yBase - yVal));
      const isDeficit = v <= base;
      const color = isDeficit ? deficitColor : surplusColor;
      const tip = points[i] && points[i].tip ? String(points[i].tip) : `${Math.round(v)} ${unit}`;
      bars += `<rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${h}" rx="${barW >= 6 ? 3 : 1}" fill="${color}" opacity="0.9"
        class="chart-pt" data-tip-html="${NT.escapeHtml(tip)}" style="cursor:pointer;"/>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${NT.escapeHtml(cfg.title || 'Deficit / surplus chart')}">
      ${grid}
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-width="1"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-width="1"/>
      ${xLabels}
      ${bars}
      ${baseLine}
      ${targetLine}
      ${avgLine}
    </svg>`;
  }

  function renderMultiLineChart(containerId, cfg, big = false) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const labels = cfg.labels || [];
    const series = (cfg.series || []).filter(s => s && !s.hidden);
    const unit = cfg.unit || 'kg';
    const targetVal = cfg.target;
    const splitIndex = cfg.splitIndex;

    const allV = [];
    series.forEach(s => {
      (s.values || []).forEach(v => { if (v !== null && v !== undefined && !isNaN(v)) allV.push(Number(v)); });
    });
    if (targetVal !== null && targetVal !== undefined && !isNaN(targetVal)) allV.push(Number(targetVal));

    if (!labels.length || !allV.length) {
      el.innerHTML = `<div class="text-subtle text-sm" style="padding:40px; text-align:center;">${NT.escapeHtml(NT.t('chart.noData'))}</div>`;
      return;
    }

    const W = big ? 980 : 920;
    const H = big ? 450 : 300;
    const padL = 56, padR = 24, padT = 24, padB = 42;

    let minV = Math.min(...allV);
    let maxV = Math.max(...allV);
    if (minV === maxV) { minV -= 1.5; maxV += 1.5; }
    const padV = (maxV - minV) * 0.12;
    minV -= padV;
    maxV += padV;

    const xOf = (i) => labels.length === 1 ? (padL + W - padR) / 2 : padL + (i / (labels.length - 1)) * (W - padL - padR);
    const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV)) * (H - padT - padB);

    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const val = minV + (i / 4) * (maxV - minV);
      const y = yOf(val);
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>`;
      grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--text-subtle)">${val.toFixed(1)}</text>`;
    }

    const step = Math.max(1, Math.ceil(labels.length / (big ? 12 : 9)));
    let xLabels = '';
    labels.forEach((lbl, i) => {
      if (i % step === 0 || i === labels.length - 1) {
        xLabels += `<text x="${xOf(i)}" y="${H - 14}" text-anchor="middle" font-size="11" fill="var(--text-subtle)">${NT.escapeHtml(lbl.slice(5))}</text>`;
      }
    });

    let forecastBand = '';
    if (splitIndex !== null && splitIndex !== undefined && splitIndex >= 0 && splitIndex < labels.length - 1) {
      const sx = xOf(splitIndex);
      forecastBand = `
        <rect x="${sx}" y="${padT}" width="${Math.max(0, (W - padR) - sx)}" height="${H - padT - padB}" fill="var(--accent)" opacity="0.06"/>
        <line x1="${sx}" y1="${padT}" x2="${sx}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-dasharray="4,4" stroke-width="1.2"/>
        ${cfg.splitLabel ? `<text x="${sx + 6}" y="${padT + 12}" font-size="11" font-weight="600" fill="var(--text-subtle)">${NT.escapeHtml(cfg.splitLabel)}</text>` : ''}
      `;
    }

    const targetLine = (targetVal !== null && targetVal !== undefined && !isNaN(targetVal))
      ? `<line x1="${padL}" y1="${yOf(targetVal)}" x2="${W - padR}" y2="${yOf(targetVal)}" stroke="#ef4444" stroke-dasharray="6,4" stroke-width="1.5"/>
         <text x="${W - padR - 4}" y="${Math.max(padT + 11, yOf(targetVal) - 5)}" text-anchor="end" font-size="11" font-weight="700" fill="#ef4444">${NT.escapeHtml(cfg.targetLabel || `${NT.round1(targetVal)} ${unit}`)}</text>`
      : '';

    const layers = series.map(s => {
      const dashAttr = s.dash ? `stroke-dasharray="${s.dash}"` : '';
      const sw = s.width || 2.2;
      const vals = s.values || [];

      let segments = [];
      let currentSeg = [];
      vals.forEach((v, i) => {
        if (v !== null && v !== undefined && !isNaN(v)) {
          currentSeg.push(`${xOf(i)},${yOf(Number(v))}`);
        } else if (!s.spanGaps && currentSeg.length) {
          segments.push(currentSeg);
          currentSeg = [];
        }
      });
      if (currentSeg.length) segments.push(currentSeg);

      const pathHtml = segments.map(seg =>
        seg.length > 1 ? `<polyline fill="none" stroke="${s.color}" stroke-width="${sw}" ${dashAttr} stroke-linecap="round" stroke-linejoin="round" points="${seg.join(' ')}"/>` : ''
      ).join('');

      const nonNullCount = vals.filter(v => v !== null && v !== undefined && !isNaN(v)).length;
      const denseDots = nonNullCount > 45;
      const showDots = s.showDots !== false;
      const r = s.dotRadius || (denseDots ? (big ? 3.5 : 2.5) : (big ? 5 : 3.5));

      const dotsHtml = showDots ? vals.map((v, i) => {
        if (v === null || v === undefined || isNaN(v)) return '';
        const nv = Number(v);
        return `<circle cx="${xOf(i)}" cy="${yOf(nv)}" r="${r}" fill="${s.color}" stroke="var(--bg-surface)" stroke-width="1.5"
          class="chart-pt" data-tip-label="${NT.escapeHtml(labels[i])}" data-tip-name="${NT.escapeHtml(s.name)}" data-tip-color="${NT.escapeHtml(s.color)}" data-tip-value="${nv.toFixed(2)} ${unit}" style="cursor:pointer;"/>`;
      }).join('') : '';

      return pathHtml + dotsHtml;
    }).join('');

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}">
      ${grid}
      ${forecastBand}
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-width="1"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--text-subtle)" stroke-width="1"/>
      ${xLabels}${targetLine}${layers}
    </svg>`;
  }

  const TIP_VIEWPORT_MARGIN = 8;
  let tipW = 0;
  let tipH = 0;

  // Measure the tooltip at a neutral left position. A fixed, shrink-to-fit
  // element's offsetWidth depends on the available width from its current
  // left, so measuring in place can under-report the content width and break
  // edge clamping. Called once per tooltip content change.
  function measureChartTooltip() {
    if (!chartTip) return;
    chartTip.style.left = '0px';
    tipW = chartTip.offsetWidth || 0;
    tipH = chartTip.offsetHeight || 0;
  }

  // Keep the fixed-position tooltip fully inside the viewport. Prefer the
  // lower-right of the cursor, flip to the left / below near edges, and
  // clamp as a final guard for unusually tall/wide content.
  function positionChartTooltip(clientX, clientY) {
    if (!chartTip) return;
    const w = tipW || chartTip.offsetWidth || 0;
    const h = tipH || chartTip.offsetHeight || 0;
    const vw = document.documentElement.clientWidth || window.innerWidth || 0;
    const vh = document.documentElement.clientHeight || window.innerHeight || 0;
    const m = TIP_VIEWPORT_MARGIN;

    let left = clientX + 14;
    if (w && left + w > vw - m) left = clientX - w - 14; // flip left
    if (w) left = Math.max(m, Math.min(left, vw - w - m));
    else left = Math.max(m, left);

    let top = clientY - h - 12; // prefer above the cursor
    if (top < m) top = clientY + 18; // flip below
    if (h) top = Math.max(m, Math.min(top, vh - h - m));
    else top = Math.max(m, top);

    chartTip.style.left = `${Math.round(left)}px`;
    chartTip.style.top = `${Math.round(top)}px`;
  }

  document.addEventListener('mouseover', (e) => {
    const pt = e.target.closest('.chart-pt');
    if (!pt) return;
    const richHtml = pt.getAttribute('data-tip-html');
    if (richHtml) {
      chartTip.innerHTML = richHtml;
    } else {
      const label = pt.getAttribute('data-tip-label') || '';
      const name = pt.getAttribute('data-tip-name') || '';
      const color = pt.getAttribute('data-tip-color') || '';
      const value = pt.getAttribute('data-tip-value') || '';
      if (name) {
        chartTip.innerHTML = `${NT.escapeHtml(label)} • <span style="color:${NT.escapeHtml(color)}">●</span> ${NT.escapeHtml(name)}: <strong>${NT.escapeHtml(value)}</strong>`;
      } else {
        chartTip.innerHTML = `${NT.escapeHtml(label)}: <strong>${NT.escapeHtml(value)}</strong>`;
      }
    }
    chartTip.classList.add('show');
    measureChartTooltip();
    positionChartTooltip(e.clientX, e.clientY);
  });

  document.addEventListener('mousemove', (e) => {
    if (!chartTip.classList.contains('show')) return;
    positionChartTooltip(e.clientX, e.clientY);
  });

  document.addEventListener('mouseout', (e) => {
    if (e.target.closest('.chart-pt')) chartTip.classList.remove('show');
  });

  // A scrolling/resize viewport makes the anchored tooltip stale; hide it
  // rather than leaving it floating over the wrong data point.
  window.addEventListener('scroll', () => chartTip.classList.remove('show'), true);
  window.addEventListener('resize', () => {
    tipW = 0; tipH = 0;
    chartTip.classList.remove('show');
  });

  document.addEventListener('click', (e) => {
    const maxBtn = e.target.closest('[data-maximize]');
    if (!maxBtn) return;
    const cfg = chartConfigs[maxBtn.dataset.maximize];
    if (!cfg) return;
    document.getElementById('chartModalTitle').textContent = cfg.title;
    NT.openModal('chartModal');
    if (cfg.type === 'line') renderLineChart('chartModalBody', cfg.labels, cfg.values, cfg.target, cfg.unit, cfg.color, true);
    else if (cfg.type === 'multiline') renderMultiLineChart('chartModalBody', cfg, true);
    else if (cfg.type === 'balance') renderBalanceChart('chartModalBody', cfg, true);
    else renderBarChart('chartModalBody', cfg.labels, cfg.values, cfg.target, cfg.unit, cfg.color, true);
  });

  Object.assign(NT, { chartConfigs, renderLineChart, renderMultiLineChart, renderBarChart, renderBalanceChart });
})();
