/* ============================================================
   BARCODE LOOKUP (Open Food Facts) + CAMERA / PHOTO SCANNER
   Shared by Foods & Meals and Daily Log.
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

  function parseServing(pr) {
    const size = String(pr.serving_size || '');
    const unit = String(pr.serving_size_unit || '').toLowerCase();
    const qty = Number(pr.serving_quantity);
    let grams = 100;
    let label = '';

    if (qty > 0 && ['g', 'gr', 'gram', 'grams', 'ml', 'cl', 'kg', 'l'].includes(unit)) {
      if (unit === 'cl') grams = qty * 10;
      else if (unit === 'kg') grams = qty * 1000;
      else if (unit === 'l') grams = qty * 1000;
      else grams = qty;
    } else if (size) {
      const m = size.match(/(\d+(?:[.,]\d+)?)\s*(kg|cl|ml|grams?|gr|g|l)\b/i);
      if (m) {
        const n = parseFloat(m[1].replace(',', '.'));
        const u = m[2].toLowerCase();
        if (u === 'kg' || u === 'l') grams = n * 1000;
        else if (u === 'cl') grams = n * 10;
        else grams = n;
        const prefix = size.slice(0, m.index).replace(/^[\d\s\-–x×]+/, '').replace(/[(\[]+\s*$/, '').trim();
        const word = prefix.split(/[\s()[\],–-]+/).filter(Boolean).pop() || '';
        if (/^[a-zA-Z]{2,20}$/.test(word) && !['of', 'per', 'sachet', 'pack', 'the', 'el'].includes(word.toLowerCase())) {
          label = word.toLowerCase();
        }
      }
    }
    return { grams: Math.round((grams || 100) * 10) / 10, label };
  }

  function productDisplayName(pr) {
    return pr.product_name
      || pr.product_name_nl
      || pr.product_name_en
      || pr.generic_name
      || pr.generic_name_nl
      || pr.abbreviated_product_name
      || '';
  }

  function productBrandName(pr) {
    if (pr.brands && String(pr.brands).trim()) return String(pr.brands).trim();
    if (Array.isArray(pr.brands_tags) && pr.brands_tags.length) {
      return pr.brands_tags.map(b => String(b).replace(/^[a-z]{2}:/, '')).join(', ');
    }
    return '';
  }

  // Per-100 g nutrition with fallbacks for records that only carry
  // per-serving values or energy in kJ.
  function nutritionPer100(pr) {
    const n = (pr && pr.nutriments) || {};
    const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
    let kcal = num(n['energy-kcal_100g']);
    if (kcal === null) {
      const kj = num(n.energy_100g);
      if (kj !== null) kcal = kj / 4.184;
    }
    let p = num(n.proteins_100g);
    let c = num(n.carbohydrates_100g);
    let f = num(n.fat_100g);

    const servingQty = num(pr && pr.serving_quantity);
    if (servingQty && servingQty > 0) {
      const scale = 100 / servingQty;
      if (kcal === null) {
        const ks = num(n['energy-kcal_serving']);
        if (ks !== null) kcal = ks * scale;
      }
      if (p === null) { const v = num(n.proteins_serving); if (v !== null) p = v * scale; }
      if (c === null) { const v = num(n.carbohydrates_serving); if (v !== null) c = v * scale; }
      if (f === null) { const v = num(n.fat_serving); if (v !== null) f = v * scale; }
    }
    const out = { kcal: kcal || 0, p: p || 0, c: c || 0, f: f || 0 };
    out.hasData = [out.kcal, out.p, out.c, out.f].some(v => v > 0);
    return out;
  }

  function setProductPreview(pr, clean) {
    const box = document.getElementById('offProductPreview');
    const img = document.getElementById('custProductImg');
    const link = document.getElementById('offProductLink');
    const imgUrl = pr.image_front_url || pr.image_url || pr.image_small_url || '';
    if (img) {
      img.style.display = imgUrl ? 'block' : 'none';
      img.onload = () => { img.style.display = 'block'; };
      img.onerror = () => { img.style.display = 'none'; };
      if (imgUrl) { img.alt = productDisplayName(pr) || clean; img.src = imgUrl; }
      else { img.removeAttribute('src'); img.alt = ''; }
    }
    if (link) link.href = `https://world.openfoodfacts.org/product/${encodeURIComponent(clean)}`;
    if (box) box.style.display = 'flex';
  }

  function resetProductPreview() {
    const box = document.getElementById('offProductPreview');
    const img = document.getElementById('custProductImg');
    if (box) box.style.display = 'none';
    if (img) { img.removeAttribute('src'); img.alt = ''; }
  }

  async function lookupBarcode(rawCode) {
    const clean = String(rawCode || '').replace(/\D/g, '');
    const status = document.getElementById('barcodeStatus');
    if (!clean) {
      if (status) status.textContent = NT.t('cust.enterCode');
      return;
    }

    // Make sure the form modal exists and is open BEFORE filling it, because
    // opening the "Add food" modal resets its fields.
    const modal = document.getElementById('addFoodModal');
    if (NT.openAddFoodModal && modal && !modal.classList.contains('open')) {
      NT.openAddFoodModal();
    }
    const barcodeInput = document.getElementById('custBarcode');
    if (barcodeInput) barcodeInput.value = clean;
    if (status) status.textContent = NT.t('cust.lookingUp', { code: clean });
    resetProductPreview();

    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || data.status !== 1 || !data.product) {
        if (status) status.textContent = NT.t('cust.notFound');
        return;
      }
      const pr = data.product;
      const serving = parseServing(pr);
      const nut = nutritionPer100(pr);
      const name = productDisplayName(pr);
      const brand = productBrandName(pr);
      const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
      };

      // A successful barcode lookup owns the form: replace its contents with
      // whatever the record contains (empty/0 for missing fields) so a scan
      // never leaves the previous product's values behind.
      setVal('custName', name);
      setVal('custBrand', brand);
      setVal('custServing', serving.grams);
      setVal('custServingLabel', serving.label || '');
      setVal('custKcal', nut.hasData ? NT.round1(nut.kcal) : '');
      setVal('custP', nut.hasData ? NT.round1(nut.p) : '');
      setVal('custC', nut.hasData ? NT.round1(nut.c) : '');
      setVal('custF', nut.hasData ? NT.round1(nut.f) : '');
      setProductPreview(pr, clean);
      if (NT.updateServingPreview) NT.updateServingPreview();

      const hasName = !!name;
      if (!hasName && !nut.hasData) {
        // Barcode known, but OFF only has a photo / empty draft.
        if (status) status.textContent = NT.t('cust.incomplete', { code: clean });
        NT.toast(NT.t('toast.barcodeIncomplete'));
        const nameEl = document.getElementById('custName');
        if (nameEl) { try { nameEl.focus(); } catch { /* ignore */ } }
      } else if (!hasName || !nut.hasData) {
        if (status) status.textContent = NT.t('cust.partial', { name: name || clean });
        NT.toast(NT.t('toast.loadedCode', { name: name || clean }));
      } else {
        if (status) status.textContent = NT.t('cust.found', { name });
        NT.toast(NT.t('toast.loadedCode', { name }));
      }
    } catch (err) {
      console.warn('[NutriTrackBE] Barcode lookup failed:', err);
      if (status) status.textContent = NT.t('cust.lookupFailed');
    }
  }

  function stopScanner() {
    scannerActive = false;
    scannerBusy = false;
    if (scannerTimer) { clearTimeout(scannerTimer); scannerTimer = null; }
    if (scannerStream) { scannerStream.getTracks().forEach(trk => trk.stop()); scannerStream = null; }
    const video = document.getElementById('scannerVideo');
    if (video) video.srcObject = null;
    NT.closeModal('scannerModal');
  }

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

  async function openScanner() {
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
  }

  document.getElementById('lookupBarcodeBtn').addEventListener('click', () => lookupBarcode(document.getElementById('custBarcode').value));
  document.getElementById('custBarcode').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); lookupBarcode(e.target.value); }
  });
  document.getElementById('closeScannerBtn').addEventListener('click', stopScanner);
  document.getElementById('scannerModal').addEventListener('click', (e) => {
    if (e.target.id === 'scannerModal') stopScanner();
  });
  document.getElementById('scanBarcodeBtn').addEventListener('click', openScanner);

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

  Object.assign(NT, { lookupBarcode, openBarcodeScanner: openScanner, stopBarcodeScanner: stopScanner });
})();
