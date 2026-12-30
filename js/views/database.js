/* ============================================================
   VIEW: BELGIAN FOOD DATABASE
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});

  function renderDatabase() {
    const q = document.getElementById('dbSearchInput').value.trim().toLowerCase();
    const cat = document.getElementById('dbCatFilter').value;
    const items = NT.BELGIAN_DB.filter(x => (!q || x.name.toLowerCase().includes(q)) && (!cat || x.cat === cat));
    document.getElementById('dbTableBody').innerHTML = items.map(x => `
      <tr>
        <td class="fw-600">${NT.escapeHtml(x.name)}</td>
        <td><span class="badge">${NT.escapeHtml(NT.CAT_I18N[x.cat] ? NT.t(NT.CAT_I18N[x.cat]) : x.cat)}</span></td>
        <td>${x.kcal}</td><td>${x.p}</td><td>${x.c}</td><td>${x.f}</td>
      </tr>
    `).join('');
  }

  document.getElementById('dbSearchInput').addEventListener('input', renderDatabase);
  document.getElementById('dbCatFilter').addEventListener('change', renderDatabase);

  Object.assign(NT, { renderDatabase });
})();
