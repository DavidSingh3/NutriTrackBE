/* ============================================================
   UNIFIED FOOD CATALOG + FUZZY SEARCH + UNIT-AWARE NUTRITION
   One catalog across built-in DB, custom foods, favorites & batches.
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});

  function norm(str) {
    return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  function tokens(str) {
    return norm(str).split(/[^a-z0-9]+/).filter(Boolean);
  }

  function bigrams(s) {
    const out = new Set();
    const t = ` ${s} `;
    for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
    return out;
  }

  function dice(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const A = bigrams(a), B = bigrams(b);
    if (!A.size || !B.size) return 0;
    let hit = 0;
    A.forEach(g => { if (B.has(g)) hit++; });
    return (2 * hit) / (A.size + B.size);
  }

  function isSubsequence(needle, hay) {
    let j = 0;
    for (let i = 0; i < hay.length && j < needle.length; i++) {
      if (hay[i] === needle[j]) j++;
    }
    return j === needle.length;
  }

  function scoreEntry(entry, query) {
    const q = norm(query);
    if (!q) return 0;
    const name = norm(entry.name);
    const hay = norm(`${entry.name} ${entry.brand || ''} ${entry.cat || ''} ${entry.subtitle || ''}`);
    const qTokens = tokens(q);
    if (!qTokens.length) return 0;

    let score = 0;
    if (name === q) score += 1000;
    else if (name.startsWith(q)) score += 600;
    else if (name.includes(q)) score += 400;
    else if (hay.includes(q)) score += 250;

    const nTokens = tokens(name);
    const hTokens = tokens(hay);
    for (const qt of qTokens) {
      if (nTokens.some(t => t === qt)) score += 120;
      else if (nTokens.some(t => t.startsWith(qt))) score += 75;
      else if (hTokens.some(t => t === qt)) score += 55;
      else if (hTokens.some(t => t.startsWith(qt))) score += 40;
      else if (qt.length >= 3) {
        const best = Math.max(0, ...nTokens.map(t => dice(qt, t)));
        if (best >= 0.58) score += Math.round(best * 60);
      }
    }
    if (score === 0 && q.length >= 2 && isSubsequence(q, name)) score += 25;
    return score;
  }

  function buildFoodCatalog() {
    const t = NT.t || (k => k);
    const p = NT.getActiveProfile ? NT.getActiveProfile() : null;
    const pid = p ? p.id : null;
    const state = NT.state || {};
    const list = [];

    (state.favorites || []).forEach(f => {
      const items = Array.isArray(f.items) && f.items.length
        ? f.items.map(x => ({ key: x.key, qty: Number(x.qty) || 1, unit: x.unit }))
        : null;
      list.push({
        key: 'fav:' + f.id,
        kind: 'favorite',
        refId: f.id,
        name: f.name,
        brand: '',
        cat: '',
        subtitle: t('food.quickMeal'),
        per100: null,
        frozen: { kcal: Number(f.kcal) || 0, p: Number(f.p) || 0, c: Number(f.c) || 0, f: Number(f.f) || 0 },
        favorite: f,
        favoriteItems: items,
        servingGrams: null,
        servingLabel: t('food.unitServing'),
        defaultUnit: 'serving',
        defaultQty: 1
      });
    });

    (state.customFoods || []).forEach(c => {
      const sg = Number(c.servingSize) || 100;
      list.push({
        key: 'cust:' + c.id,
        kind: 'custom',
        refId: c.id,
        name: c.name,
        brand: c.brand || '',
        cat: c.cat || '',
        subtitle: `${sg} g / ${t('food.unitServing')}`,
        per100: {
          kcal: Number(c.kcalPer100) || 0,
          p: Number(c.pPer100) || 0,
          c: Number(c.cPer100) || 0,
          f: Number(c.fPer100) || 0
        },
        servingGrams: sg,
        servingLabel: c.servingLabel || 'serving',
        defaultUnit: 'serving',
        defaultQty: 1
      });
    });

    (NT.BELGIAN_DB || []).forEach(x => {
      list.push({
        key: 'db:' + x.id,
        kind: 'db',
        refId: x.id,
        name: x.name,
        brand: '',
        cat: x.cat,
        subtitle: NT.CAT_I18N && NT.CAT_I18N[x.cat] ? t(NT.CAT_I18N[x.cat]) : (x.cat || ''),
        per100: { kcal: Number(x.kcal) || 0, p: Number(x.p) || 0, c: Number(x.c) || 0, f: Number(x.f) || 0 },
        servingGrams: 100,
        servingLabel: t('food.unitServing'),
        defaultUnit: 'g',
        defaultQty: 100
      });
    });

    (state.batches || []).forEach(b => {
      if (pid && b.profileId !== pid) return;
      if (b.archived) return;
      const n = Number(b.totalPortions) || 1;
      list.push({
        key: 'batch:' + b.id,
        kind: 'batch',
        refId: b.id,
        name: b.name,
        brand: '',
        cat: '',
        subtitle: `${b.remainingPortions}/${b.totalPortions} ${b.portionLabel || t('food.unitPortion')}`,
        per100: null,
        perPortion: {
          kcal: (Number(b.totals && b.totals.kcal) || 0) / n,
          p: (Number(b.totals && b.totals.p) || 0) / n,
          c: (Number(b.totals && b.totals.c) || 0) / n,
          f: (Number(b.totals && b.totals.f) || 0) / n
        },
        servingGrams: null,
        servingLabel: b.portionLabel || t('food.unitPortion'),
        defaultUnit: 'portion',
        defaultQty: 1,
        batch: b
      });
    });

    return list;
  }

  function foodCatalogEntry(key) {
    return buildFoodCatalog().find(e => e.key === key) || null;
  }

  function fuzzySearchFoods(query, opts) {
    const options = opts || {};
    let list = buildFoodCatalog();
    if (options.kinds && options.kinds.length) {
      list = list.filter(e => options.kinds.includes(e.kind));
    }
    const q = String(query || '').trim();
    if (!q) return list.slice(0, options.limit || list.length);
    return list
      .map(e => ({ entry: e, score: scoreEntry(e, q) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
      .slice(0, options.limit || 12)
      .map(x => x.entry);
  }

  function fmtQty(n) {
    const v = Number(n) || 0;
    return String(Math.round(v * 100) / 100);
  }

  function servingLabelFor(entry) {
    const t = NT.t || (k => k);
    if (entry.kind === 'batch') return entry.servingLabel && entry.servingLabel !== 'serving'
      ? entry.servingLabel : t('food.unitPortion');
    if (entry.servingLabel && entry.servingLabel !== 'serving') return entry.servingLabel;
    return t('food.unitServing');
  }

  function unitsForEntry(entry) {
    const t = NT.t || (k => k);
    if (entry.kind === 'batch') return [{ value: 'portion', label: servingLabelFor(entry) || t('food.unitPortion') }];
    if (!entry.per100) return [{ value: 'serving', label: servingLabelFor(entry) }];
    return [
      { value: 'serving', label: servingLabelFor(entry) },
      { value: 'g', label: 'g' }
    ];
  }

  function foodEntryNutrition(entry, qty, unit) {
    const t = NT.t || (k => k);
    const q = Math.max(0, Number(qty) || 0);
    const u = unit || entry.defaultUnit;
    let kcal = 0, p = 0, c = 0, f = 0, grams = null;
    let label = entry.name;

    if (entry.kind === 'batch' && entry.perPortion) {
      kcal = entry.perPortion.kcal * q;
      p = entry.perPortion.p * q;
      c = entry.perPortion.c * q;
      f = entry.perPortion.f * q;
      label = `${entry.name} (${fmtQty(q)} ${servingLabelFor(entry)})`;
    } else if (entry.frozen && !entry.per100) {
      kcal = entry.frozen.kcal * q;
      p = entry.frozen.p * q;
      c = entry.frozen.c * q;
      f = entry.frozen.f * q;
      label = q === 1 ? entry.name : `${entry.name} ×${fmtQty(q)}`;
    } else if (entry.per100) {
      grams = u === 'g' ? q : q * (Number(entry.servingGrams) || 100);
      const factor = grams / 100;
      kcal = entry.per100.kcal * factor;
      p = entry.per100.p * factor;
      c = entry.per100.c * factor;
      f = entry.per100.f * factor;
      if (u === 'g') {
        label = `${entry.name} (${fmtQty(grams)} g)`;
      } else if (entry.kind === 'custom') {
        label = `${entry.name} (${fmtQty(q)} ${servingLabelFor(entry)}, ${fmtQty(grams)} g)`;
      } else {
        label = `${entry.name} (${fmtQty(grams)} g)`;
      }
    }

    return {
      kcal: NT.round1 ? NT.round1(kcal) : Math.round(kcal * 10) / 10,
      p: NT.round1 ? NT.round1(p) : Math.round(p * 10) / 10,
      c: NT.round1 ? NT.round1(c) : Math.round(c * 10) / 10,
      f: NT.round1 ? NT.round1(f) : Math.round(f * 10) / 10,
      grams, qty: q, unit: u, label,
      entry
    };
  }

  function getRecentFoods(limit) {
    const p = NT.getActiveProfile ? NT.getActiveProfile() : null;
    if (!p || !NT.state || !Array.isArray(NT.state.foodLogs)) return [];
    const catalog = buildFoodCatalog();
    const seen = new Set();
    const out = [];
    const logs = NT.state.foodLogs.filter(x => x.profileId === p.id).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    for (const log of logs) {
      const base = String(log.name || '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
      const hit = catalog.find(e => norm(e.name) === base || norm(e.name).includes(base) || base.includes(norm(e.name)));
      if (hit && !seen.has(hit.key)) {
        seen.add(hit.key);
        out.push(hit);
      }
      if (out.length >= (limit || 8)) break;
    }
    return out;
  }

  Object.assign(NT, {
    buildFoodCatalog,
    foodCatalogEntry,
    fuzzySearchFoods,
    servingLabelFor,
    unitsForEntry,
    foodEntryNutrition,
    getRecentFoods,
    foodFuzzyScore: scoreEntry
  });
})();
