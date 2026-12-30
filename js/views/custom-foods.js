/* ============================================================
   VIEW: STORE & CUSTOM FOODS + BARCODE LOOKUP & CAMERA SCANNER
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let scannerStream = null;
  let scannerTimer = null;
  let scannerFrames = 0;

  document.getElementById('saveCustomFoodBtn').addEventListener('click', () => {
    const name = document.getElementById('custName').value.trim();
    if (!name) return NT.toast(NT.t('toast.enterName'));
    NT.state.customFoods.push({
      id: NT.uid('cust'), name,
      brand: document.getElementById('custBrand').value.trim(),
      servingSize: parseFloat(document.getElementById('custServing').value) || 100,
      kcalPer100: parseFloat(document.getElementById('custKcal').value) || 0,
      pPer100: parseFloat(document.getElementById('custP').value) || 0,
      cPer100: parseFloat(document.getElementById('custC').value) || 0,
      fPer100: parseFloat(document.getElementById('custF').value) || 0
    });
    ['custName', 'custBrand', 'custKcal', 'custP', 'custC', 'custF'].forEach(id => {
      document.getElementById(id).value = '';
    });
    NT.saveState();
    NT.renderAll();
    NT.toast(NT.t('toast.custSaved'));
  });

  function renderCustomFoods() {
    document.getElementById('customFoodsBody').innerHTML = NT.state.customFoods.map(c => `
      <tr>
        <td class="fw-600">${NT.escapeHtml(c.name)}</td>
        <td>${NT.escapeHtml(c.brand || '—')}</td>
        <td>${c.servingSize} g</td>
        <td>${c.kcalPer100}</td><td>${c.pPer100}</td><td>${c.cPer100}</td><td>${c.fPer100}</td>
        <td>
          <button class="btn btn-secondary btn-sm" data-editcust="${c.id}">${NT.escapeHtml(NT.t('btn.edit'))}</button>
          <button class="btn btn-danger btn-sm" data-delcust="${c.id}">✕</button>
        </td>
      </tr>
    `).join('');
  }

  document.getElementById('customFoodsBody').addEventListener('click', (e) => {
    const { t, escapeHtml, saveState, renderAll, openEditModal } = NT;
    const del = e.target.closest('[data-delcust]');
    if (del) {
      NT.state.customFoods = NT.state.customFoods.filter(x => x.id !== del.dataset.delcust);
      saveState(); renderAll(); return;
    }
    const ed = e.target.closest('[data-editcust]');
    if (ed) {
      const c = NT.state.customFoods.find(x => x.id === ed.dataset.editcust);
      if (!c) return;
      openEditModal(t('edit.custTitle'), `
        <div class="form-grid">
          <div class="field"><label>${escapeHtml(t('col.name'))}</label><input type="text" id="ed_name" class="input" value="${escapeHtml(c.name)}"></div>
          <div class="field"><label>${escapeHtml(t('cust.brand'))}</label><input type="text" id="ed_brand" class="input" value="${escapeHtml(c.brand || '')}"></div>
          <div class="field"><label>${escapeHtml(t('cust.serving'))}</label><input type="number" id="ed_serv" class="input" value="${c.servingSize}"></div>
          <div class="field"><label>${escapeHtml(t('cust.kcal100'))}</label><input type="number" step="0.1" id="ed_kcal" class="input" value="${c.kcalPer100}"></div>
          <div class="field"><label>${escapeHtml(t('cust.p100'))}</label><input type="number" step="0.1" id="ed_p" class="input" value="${c.pPer100}"></div>
          <div class="field"><label>${escapeHtml(t('cust.c100'))}</label><input type="number" step="0.1" id="ed_c" class="input" value="${c.cPer100}"></div>
          <div class="field"><label>${escapeHtml(t('cust.f100'))}</label><input type="number" step="0.1" id="ed_f" class="input" value="${c.fPer100}"></div>
        </div>
      `, () => {
        c.name = document.getElementById('ed_name').value;
        c.brand = document.getElementById('ed_brand').value;
        c.servingSize = Number(document.getElementById('ed_serv').value) || 100;
        c.kcalPer100 = Number(document.getElementById('ed_kcal').value) || 0;
        c.pPer100 = Number(document.getElementById('ed_p').value) || 0;
        c.cPer100 = Number(document.getElementById('ed_c').value) || 0;
        c.fPer100 = Number(document.getElementById('ed_f').value) || 0;
      });
    }
  });

  async function lookupBarcode(rawCode) {
    const clean = String(rawCode || '').replace(/\D/g, '');
    const status = document.getElementById('barcodeStatus');
    if (!clean) { status.textContent = NT.t('cust.enterCode'); return; }
    document.getElementById('custBarcode').value = clean;
    status.textContent = NT.t('cust.lookingUp', { code: clean });
    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`);
      const data = await res.json();
      if (!data || data.status !== 1 || !data.product) { status.textContent = NT.t('cust.notFound'); return; }
      const pr = data.product, nut = pr.nutriments || {};
      document.getElementById('custName').value = pr.product_name || '';
      document.getElementById('custBrand').value = pr.brands || '';
      document.getElementById('custKcal').value = NT.round1(nut['energy-kcal_100g'] || (nut['energy_100g'] ? nut['energy_100g'] / 4.184 : 0));
      document.getElementById('custP').value = NT.round1(nut.proteins_100g || 0);
      document.getElementById('custC').value = NT.round1(nut.carbohydrates_100g || 0);
      document.getElementById('custF').value = NT.round1(nut.fat_100g || 0);
      status.textContent = NT.t('cust.found', { name: pr.product_name || clean });
      NT.toast(NT.t('toast.loadedCode', { name: pr.product_name || clean }));
    } catch {
      status.textContent = NT.t('cust.lookupFailed');
    }
  }
  document.getElementById('lookupBarcodeBtn').addEventListener('click', () => lookupBarcode(document.getElementById('custBarcode').value));
  document.getElementById('custBarcode').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); lookupBarcode(e.target.value); }
  });

  function stopScanner() {
    if (scannerTimer) { clearInterval(scannerTimer); scannerTimer = null; }
    if (scannerStream) { scannerStream.getTracks().forEach(trk => trk.stop()); scannerStream = null; }
    NT.closeModal('scannerModal');
  }
  document.getElementById('closeScannerBtn').addEventListener('click', stopScanner);

  function loadZxing() {
    return new Promise((resolve, reject) => {
      if (window.ZXing) return resolve(window.ZXing);
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/@zxing/library@0.20.0/umd/index.min.js';
      s.onload = () => resolve(window.ZXing);
      s.onerror = () => reject(new Error('ZXing load failed'));
      document.head.appendChild(s);
    });
  }

  async function decodeCanvas(canvas) {
    if ('BarcodeDetector' in window) {
      try {
        const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
        const found = await det.detect(canvas);
        if (found.length) return found[0].rawValue;
      } catch {}
    }
    try {
      const ZXing = await loadZxing();
      const hints = new Map();
      hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
      const reader = new ZXing.BrowserMultiFormatReader(hints);
      const img = new Image();
      img.src = canvas.toDataURL('image/png');
      await new Promise(r => { img.onload = r; });
      const res = await reader.decodeFromImageElement(img);
      return res ? res.getText() : null;
    } catch { return null; }
  }

  document.getElementById('scanBarcodeBtn').addEventListener('click', async () => {
    NT.openModal('scannerModal');
    const video = document.getElementById('scannerVideo');
    const status = document.getElementById('scannerStatus');
    status.textContent = NT.t('scan.starting');
    scannerFrames = 0;
    try {
      scannerStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'environment' } });
      video.srcObject = scannerStream;
      await video.play();
      status.textContent = NT.t('scan.scanning');
      scannerTimer = setInterval(async () => {
        if (!video.videoWidth) return;
        scannerFrames++;
        const cv = document.createElement('canvas');
        cv.width = video.videoWidth; cv.height = video.videoHeight;
        cv.getContext('2d').drawImage(video, 0, 0);
        const code = await decodeCanvas(cv);
        if (code) { stopScanner(); lookupBarcode(code); }
        else status.textContent = NT.t('scan.frame', { n: scannerFrames });
      }, 300);
    } catch {
      status.textContent = NT.t('scan.unavailable');
    }
  });

  document.getElementById('snapScanBtn').addEventListener('click', async () => {
    const video = document.getElementById('scannerVideo');
    if (!video.videoWidth) return;
    const cv = document.createElement('canvas');
    cv.width = video.videoWidth; cv.height = video.videoHeight;
    cv.getContext('2d').drawImage(video, 0, 0);
    document.getElementById('scannerStatus').textContent = NT.t('scan.analyzing');
    const code = await decodeCanvas(cv);
    if (code) { stopScanner(); lookupBarcode(code); }
    else document.getElementById('scannerStatus').textContent = NT.t('scan.noSnapshot');
  });

  document.getElementById('uploadBarcodeInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await new Promise(r => { img.onload = r; });
    const cv = document.createElement('canvas');
    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    cv.getContext('2d').drawImage(img, 0, 0);
    const code = await decodeCanvas(cv);
    if (code) { stopScanner(); lookupBarcode(code); }
    else document.getElementById('scannerStatus').textContent = NT.t('scan.noImage');
  });

  Object.assign(NT, { renderCustomFoods });
})();
