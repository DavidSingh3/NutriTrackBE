/* ============================================================
   UNIVERSAL SORTABLE TABLES
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  const tableSortState = {};

  document.addEventListener('click', (e) => {
    const th = e.target.closest('thead th');
    if (!th || th.hasAttribute('data-no-sort')) return;
    const table = th.closest('table');
    const tbody = table.querySelector('tbody');
    if (!tbody) return;
    const idx = Array.from(th.parentNode.children).indexOf(th);
    const key = (tbody.id || 'tbl') + '_' + idx;
    const asc = tableSortState[key] === 'desc';
    tableSortState[key] = asc ? 'asc' : 'desc';

    table.querySelectorAll('thead th').forEach(h => h.querySelector('.sort-ind')?.remove());
    const ind = document.createElement('span');
    ind.className = 'sort-ind';
    ind.textContent = asc ? '▲' : '▼';
    th.appendChild(ind);

    const rows = Array.from(tbody.querySelectorAll('tr'));
    rows.sort((a, b) => {
      const av = (a.children[idx]?.innerText || '').trim();
      const bv = (b.children[idx]?.innerText || '').trim();
      const an = parseFloat(av.replace(/[^\d.-]/g, ''));
      const bn = parseFloat(bv.replace(/[^\d.-]/g, ''));
      if (!isNaN(an) && !isNaN(bn) && !/^\d{4}-\d{2}-\d{2}$/.test(av)) return asc ? an - bn : bn - an;
      return asc ? av.localeCompare(bv) : bv.localeCompare(av);
    });
    rows.forEach(r => tbody.appendChild(r));
  });

  function markSortableHeaders() {
    document.querySelectorAll('thead th').forEach(th => {
      if (!th.hasAttribute('data-no-sort')) th.setAttribute('data-sortable', 'true');
    });
  }

  Object.assign(NT, { markSortableHeaders });
})();
