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

  async function lookupBarcode(rawCode) {
    const clean = String(rawCode || '').replace(/\D/g, '');
    const status = document.getElementById('barcodeStatus');
    if (!clean) {
      if (status) status.textContent = NT.t('cust.enterCode');
      return;
    }
    const barcodeInput = document.getElementById('custBarcode');
    if (barcodeInput) barcodeInput.value = clean;
    if (status) status.textContent = NT.t('cust.lookingUp', { code: clean });
    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`);
      const data = await res.json();
      if (!data || data.status !== 1 || !data.product) {
        if (status) status.textContent = NT.t('cust.notFound');
        return;
      }
      const pr = data.product;
      const nut = pr.nutriments || {};
      const serving = parseServing(pr);
      const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
      };
      setVal('custName', pr.product_name || '');
      setVal('custBrand', pr.brands || '');
      setVal('custServing', serving.grams);
      setVal('custServingLabel', serving.label);
      setVal('custKcal', NT.round1(nut['energy-kcal_100g'] || (nut['energy_100g'] ? nut['energy_100g'] / 4.184 : 0)));
      setVal('custP', NT.round1(nut.proteins_100g || 0));
      setVal('custC', NT.round1(nut.carbohydrates_100g || 0));
      setVal('custF', NT.round1(nut.fat_100g || 0));
      if (status) status.textContent = NT.t('cust.found', { name: pr.product_name || clean });
      if (NT.updateServingPreview) NT.updateServingPreview();
      if (NT.openAddFoodModal && !document.getElementById('addFoodModal').classList.contains('open')) {
        NT.openAddFoodModal();
      }
      NT.toast(NT.t('toast.loadedCode', { name: pr.product_name || clean }));
    } catch {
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
