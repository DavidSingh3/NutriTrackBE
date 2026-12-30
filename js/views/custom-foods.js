/* ============================================================
   VIEW: STORE & CUSTOM FOODS + BARCODE LOOKUP & CAMERA SCANNER
   ============================================================ */
(() => {
  'use strict';

  const NT = (window.NT = window.NT || {});
  let scannerStream = null;
  let scannerTimer = null;
  let scannerFrames = 0;
  let scannerBusy = false;
  let scannerActive = false;
  let zxingPromise = null;
  let zxingReader = null;
  let nativeDetectorPromise = null;
  const ZXING_URLS = [
    'https://unpkg.com/@zxing/library@0.20.0/umd/index.min.js',
    'https://cdn.jsdelivr.net/npm/@zxing/library@0.20.0/umd/index.min.js'
  ];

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
    scannerActive = false;
    scannerBusy = false;
    if (scannerTimer) { clearTimeout(scannerTimer); scannerTimer = null; }
    if (scannerStream) { scannerStream.getTracks().forEach(trk => trk.stop()); scannerStream = null; }
    const video = document.getElementById('scannerVideo');
    if (video) video.srcObject = null;
    NT.closeModal('scannerModal');
  }
  document.getElementById('closeScannerBtn').addEventListener('click', stopScanner);
  document.getElementById('scannerModal').addEventListener('click', (e) => {
    if (e.target.id === 'scannerModal') stopScanner();
  });

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => { s.remove(); reject(new Error(`Failed to load ${src}`)); };
      document.head.appendChild(s);
    });
  }

  function loadZxing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    if (zxingPromise) return zxingPromise;
    zxingPromise = (async () => {
      let lastErr = null;
      for (const url of ZXING_URLS) {
        try {
          await loadScript(url);
          if (window.ZXing) return window.ZXing;
        } catch (err) {
          lastErr = err;
        }
      }
      zxingPromise = null;
      throw lastErr || new Error('ZXing load failed');
    })();
    return zxingPromise;
  }

  function getZxingReader(ZXing) {
    if (zxingReader) return zxingReader;
    const hints = new Map();
    if (ZXing.DecodeHintType && ZXing.BarcodeFormat) {
      hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
      hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [
        ZXing.BarcodeFormat.EAN_13,
        ZXing.BarcodeFormat.EAN_8,
        ZXing.BarcodeFormat.UPC_A,
        ZXing.BarcodeFormat.UPC_E,
        ZXing.BarcodeFormat.CODE_128,
        ZXing.BarcodeFormat.CODE_39,
        ZXing.BarcodeFormat.ITF
      ]);
    }
    const reader = new ZXing.MultiFormatReader();
    if (typeof reader.setHints === 'function') reader.setHints(hints);
    zxingReader = reader;
    return zxingReader;
  }

  function getNativeDetector() {
    if (nativeDetectorPromise) return nativeDetectorPromise;
    nativeDetectorPromise = (async () => {
      if (!('BarcodeDetector' in window)) return null;
      const desired = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];
      try {
        const supported = typeof BarcodeDetector.getSupportedFormats === 'function'
          ? await BarcodeDetector.getSupportedFormats()
          : desired;
        const formats = desired.filter(f => supported.includes(f));
        return formats.length ? new BarcodeDetector({ formats }) : null;
      } catch {
        return null;
      }
    })();
    return nativeDetectorPromise;
  }

  function decodeCanvasWithZxing(ZXing, canvas) {
    const reader = getZxingReader(ZXing);
    const src = new ZXing.HTMLCanvasElementLuminanceSource(canvas);
    const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(src));
    try {
      const res = reader.decode(bitmap);
      return res ? res.getText() : null;
    } catch {
      // Retry with inverted luminance for light-on-dark barcodes
      try {
        const inv = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(src.invert()));
        const res = reader.decode(inv);
        return res ? res.getText() : null;
      } catch {
        return null;
      }
    } finally {
      if (typeof reader.reset === 'function') reader.reset();
    }
  }

  async function decodeCanvas(canvas) {
    const det = await getNativeDetector();
    if (det) {
      try {
        const found = await det.detect(canvas);
        if (found && found.length && found[0].rawValue) {
          return { code: found[0].rawValue, error: null };
        }
      } catch {}
    }
    try {
      const ZXing = await loadZxing();
      const code = decodeCanvasWithZxing(ZXing, canvas);
      return { code, error: null };
    } catch (err) {
      return { code: null, error: err };
    }
  }

  function captureVideoCanvases(video) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return [];

    // Crop matching the green reticle (left/right 12%, top/bottom 30%) with slight margin
    const sx = Math.floor(vw * 0.08);
    const sy = Math.floor(vh * 0.25);
    const sw = Math.max(1, Math.floor(vw * 0.84));
    const sh = Math.max(1, Math.floor(vh * 0.50));
    const crop = document.createElement('canvas');
    crop.width = sw;
    crop.height = sh;
    crop.getContext('2d', { willReadFrequently: true }).drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);

    const full = document.createElement('canvas');
    full.width = vw;
    full.height = vh;
    full.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, vw, vh);

    return [crop, full];
  }

  async function decodeFromVideo(video) {
    const canvases = captureVideoCanvases(video);
    let lastError = null;
    for (const cv of canvases) {
      const { code, error } = await decodeCanvas(cv);
      if (code) return { code, error: null };
      if (error) lastError = error;
    }
    return { code: null, error: lastError };
  }

  function formatDecoderError(err) {
    if (!err) return '';
    return ` (${err.name ? err.name + ': ' : ''}${err.message || err})`;
  }

  function scheduleNextScan() {
    if (!scannerActive) return;
    scannerTimer = setTimeout(async () => {
      if (!scannerActive || scannerBusy) return;
      const video = document.getElementById('scannerVideo');
      const status = document.getElementById('scannerStatus');
      if (!video || video.readyState < 2 || !video.videoWidth) {
        scheduleNextScan();
        return;
      }
      scannerBusy = true;
      scannerFrames++;
      const { code, error } = await decodeFromVideo(video);
      scannerBusy = false;
      if (!scannerActive) return;
      if (code) {
        stopScanner();
        lookupBarcode(code);
        return;
      }
      if (error) {
        status.textContent = `${NT.t('scan.unavailable')}${formatDecoderError(error)}`;
      } else {
        status.textContent = NT.t('scan.frame', { n: scannerFrames });
      }
      scheduleNextScan();
    }, 220);
  }

  document.getElementById('scanBarcodeBtn').addEventListener('click', async () => {
    stopScanner();
    NT.openModal('scannerModal');
    const video = document.getElementById('scannerVideo');
    const status = document.getElementById('scannerStatus');
    video.setAttribute('playsinline', '');
    video.muted = true;
    status.textContent = NT.t('scan.starting');
    scannerFrames = 0;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status.textContent = `${NT.t('scan.unavailable')} (Requires HTTPS or localhost)`;
      return;
    }

    // Preload decoder while camera starts
    getNativeDetector().then(det => { if (!det) loadZxing().catch(() => {}); });

    try {
      scannerStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: { ideal: 'environment' }
        },
        audio: false
      });
      if (!document.getElementById('scannerModal').classList.contains('open')) {
        stopScanner();
        return;
      }
      video.srcObject = scannerStream;
      await video.play();
      scannerActive = true;
      status.textContent = NT.t('scan.scanning');
      scheduleNextScan();
    } catch (err) {
      status.textContent = `${NT.t('scan.unavailable')}${formatDecoderError(err)}`;
    }
  });

  document.getElementById('snapScanBtn').addEventListener('click', async () => {
    const video = document.getElementById('scannerVideo');
    const status = document.getElementById('scannerStatus');
    if (!video || video.readyState < 2 || !video.videoWidth) return;
    status.textContent = NT.t('scan.analyzing');
    const { code, error } = await decodeFromVideo(video);
    if (code) { stopScanner(); lookupBarcode(code); }
    else if (error) status.textContent = `${NT.t('scan.unavailable')}${formatDecoderError(error)}`;
    else status.textContent = NT.t('scan.noSnapshot');
  });

  document.getElementById('uploadBarcodeInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const status = document.getElementById('scannerStatus');
    status.textContent = NT.t('scan.analyzing');
    const objUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = objUrl;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('Image load failed'));
      });
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.naturalWidth * scale));
      cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
      cv.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, cv.width, cv.height);
      const { code, error } = await decodeCanvas(cv);
      if (code) { stopScanner(); lookupBarcode(code); }
      else if (error) status.textContent = `${NT.t('scan.noImage')}${formatDecoderError(error)}`;
      else status.textContent = NT.t('scan.noImage');
    } catch (err) {
      status.textContent = `${NT.t('scan.noImage')}${formatDecoderError(err)}`;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  });

  Object.assign(NT, { renderCustomFoods });
})();
