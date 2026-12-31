/* ============================================================================
   AdminGuru Pro 2026 — js/06e-visual-math-renderer.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab (Paket 2 — Mesin Visual & Formula Matematika/Fisika):
   1. Formula Matematika & Fisika (LaTeX $...$ dan $$...$$):
      - Lazy-load MathJax 3 (tex-svg, fontCache: 'none') dengan Multi-CDN mirror
      - Render LaTeX -> SVG mandiri -> PNG resolusi tinggi (300 DPI) untuk DOCX & PDF
      - Fallback otomatis Canvas Unicode bila offline / CDN MathJax tidak terjangkau
   2. Grafik & Kurva Akurat (`chart-json`):
      - Lazy-load Chart.js 4 dengan Multi-CDN mirror hanya saat dokumen berisi grafik
      - Mendukung line, bar, pie, doughnut, scatter, radar dengan palet akademik rapi
   3. Diagram Vektor Skematis (`svg-diagram`):
      - Sanitasi keamanan ketat (bebas <script>, event handler, & tautan eksternal)
      - Rasterisasi presisi ber-timeout aman ke PNG resolusi tinggi berlatar putih
   4. Ilustrasi Foto / Kartun Edukatif AI On-Demand (`image-prompt`):
      - Mendukung Google Gemini (gemini-2.5-flash-image / Imagen 3) & OpenAI (gpt-image-1 / dall-e-3)
      - Menyimpan hasil gambar pada cache terpisah (localStorage terkompresi)
   5. Klasifikasi Kotak Kutipan / Stimulus HOTS / Rumus Penting untuk DOCX & PDF
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const state = AG.state || {};
  const U = AG.util || {};

  // Kunci cache khusus ilustrasi AI (terpisah dari DB utama agar tetap ringan)
  const AI_IMG_CACHE_KEY = 'adminguru_pro_2026_ai_img_cache_v1';
  const MAX_CACHED_AI_IMAGES = 16;

  // Konstanta 3 backtick aman tanpa mengganggu parser markdown
  const FENCE = '\x60\x60\x60';

  // Cache memori per sesi untuk formula, grafik, dan diagram SVG (hemat waktu ekspor ZIP)
  const memoryAssetCache = new Map();
  let mathJaxPromise = null;
  let chartJsPromise = null;

  // Palet warna akademik kontras tinggi untuk dataset Chart.js
  const CHART_PALETTE = [
    { border: '#1e3a8a', fill: 'rgba(30, 58, 138, 0.22)' },
    { border: '#0f766e', fill: 'rgba(15, 118, 110, 0.22)' },
    { border: '#d97706', fill: 'rgba(217, 119, 6, 0.24)' },
    { border: '#be123c', fill: 'rgba(190, 18, 60, 0.22)' },
    { border: '#6d28d9', fill: 'rgba(109, 40, 217, 0.22)' },
    { border: '#0369a1', fill: 'rgba(3, 105, 161, 0.22)' },
    { border: '#15803d', fill: 'rgba(21, 128, 61, 0.22)' }
  ];

  // ---------------------- 1. UTILITAS HASH, SCRIPT LOADER & GAMBAR ----------------------
  function hashKey(str) {
    const s = String(str || '');
    let h = 5381;
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) + h) ^ s.charCodeAt(i);
    }
    return 'v_' + (h >>> 0).toString(36) + '_' + s.length;
  }

  function loadScriptOnce(src, timeoutMs) {
    if (U && typeof U.loadExternalScriptOnce === 'function') {
      return U.loadExternalScriptOnce(src, timeoutMs || 12000);
    }
    return new Promise(function (resolve, reject) {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing && existing.dataset.loaded === '1') {
        resolve();
        return;
      }
      let settled = false;
      const timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          reject(new Error('Timeout memuat: ' + src));
        }
      }, timeoutMs || 12000);
      const doneOk = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const doneErr = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('Gagal memuat pustaka visual: ' + src));
      };
      if (existing) {
        existing.addEventListener('load', doneOk, { once: true });
        existing.addEventListener('error', doneErr, { once: true });
        return;
      }
      const sc = document.createElement('script');
      sc.src = src;
      sc.async = true;
      sc.onload = function () {
        sc.dataset.loaded = '1';
        doneOk();
      };
      sc.onerror = function () {
        try { sc.remove(); } catch (_) {}
        doneErr();
      };
      document.head.appendChild(sc);
    });
  }

  async function loadScriptFromMirrors(urls, checkFn) {
    if (typeof checkFn === 'function' && checkFn()) return true;
    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      try {
        await loadScriptOnce(urls[i], 12000);
        if (typeof checkFn !== 'function' || checkFn()) return true;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Gagal memuat pustaka visual dari semua mirror CDN.');
  }

  /**
   * Memuat dataUrl gambar/SVG ke HTMLImageElement dilengkapi pengaman timeout (8 detik)
   * agar satu blok SVG/gambar bermasalah tidak pernah membuat ekspor Tahap 6–9 macet.
   */
  function loadImageElement(src, timeoutMs) {
    return new Promise(function (resolve, reject) {
      let settled = false;
      const timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          reject(new Error('Timeout saat merender objek gambar/SVG ke canvas.'));
        }
      }, timeoutMs || 8000);

      const img = new Image();
      if (/^https?:/i.test(String(src || ''))) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('Gagal merender objek gambar/SVG ke canvas.'));
      };
      img.src = src;
    });
  }

  function svgStringToBase64DataUrl(svgString) {
    const bytes = new TextEncoder().encode(String(svgString || ''));
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return 'data:image/svg+xml;base64,' + btoa(binary);
  }

  function parseSvgLengthPx(rawVal, fontSizePx) {
    const basePx = Number(fontSizePx) || 18;
    const s = String(rawVal || '').trim();
    const m = s.match(/^([0-9]*\.?[0-9]+)\s*(ex|em|px|pt|mm|cm)?$/i);
    if (!m) return 0;
    const num = parseFloat(m[1]);
    if (!isFinite(num) || num <= 0) return 0;
    const unit = (m[2] || 'px').toLowerCase();
    if (unit === 'ex') return num * (basePx * 0.465);
    if (unit === 'em') return num * basePx;
    if (unit === 'pt') return num * 1.3333;
    if (unit === 'mm') return num * 3.7795;
    if (unit === 'cm') return num * 37.795;
    return num;
  }

  function buildVisualAssetResult(dataUrl, widthPx, heightPx, extra) {
    const safeW = Math.max(16, Math.round(Number(widthPx) || 200));
    const safeH = Math.max(12, Math.round(Number(heightPx) || 80));
    const dpiScale = (extra && extra.dpiScale) || 3;
    const cssW = safeW / dpiScale;
    const cssH = safeH / dpiScale;
    const widthMm = Number((cssW * 0.264583).toFixed(2));
    const heightMm = Number((cssH * 0.264583).toFixed(2));
    const mimeMatch = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);

    return Object.assign({
      dataUrl: dataUrl,
      base64: String(dataUrl || '').split(',')[1] || '',
      mimeType: mimeMatch ? mimeMatch[1] : 'image/png',
      widthPx: safeW,
      heightPx: safeH,
      cssWidthPx: Math.round(cssW),
      cssHeightPx: Math.round(cssH),
      widthMm: widthMm,
      heightMm: heightMm,
      aspectRatio: safeW / Math.max(1, safeH)
    }, extra || {});
  }

  async function rasterizeSvgToPng(svgString, targetWidthPx, targetHeightPx, opts) {
    const o = opts || {};
    const scale = Math.min(4, Math.max(1.5, Number(o.scale) || 3));
    const padPx = Number(o.padPx != null ? o.padPx : 6);
    const canvasW = Math.max(24, Math.round((targetWidthPx + padPx * 2) * scale));
    const canvasH = Math.max(18, Math.round((targetHeightPx + padPx * 2) * scale));

    const dataSrc = svgStringToBase64DataUrl(svgString);
    const img = await loadImageElement(dataSrc, 8000);
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');

    if (o.background) {
      ctx.fillStyle = o.background;
      ctx.fillRect(0, 0, canvasW, canvasH);
    } else {
      ctx.clearRect(0, 0, canvasW, canvasH);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      Math.round(padPx * scale),
      Math.round(padPx * scale),
      Math.round(targetWidthPx * scale),
      Math.round(targetHeightPx * scale)
    );

    const dataUrl = canvas.toDataURL('image/png');
    return buildVisualAssetResult(dataUrl, canvasW, canvasH, {
      dpiScale: scale,
      kind: o.kind || 'svg',
      caption: o.caption || ''
    });
  }

  // ---------------------- 2. FORMULA MATEMATIKA & FISIKA (LATEX -> PNG) ----------------------
  async function ensureMathJaxLoaded() {
    if (window.MathJax && typeof window.MathJax.tex2svgPromise === 'function') {
      return window.MathJax;
    }
    if (!mathJaxPromise) {
      mathJaxPromise = (async function () {
        if (!window.MathJax) {
          window.MathJax = {
            tex: {
              inlineMath: [['$', '$'], ['\\(', '\\)']],
              displayMath: [['$$', '$$'], ['\\[', '\\]']],
              processEscapes: true
            },
            svg: {
              fontCache: 'none'
            },
            startup: {
              typeset: false
            }
          };
        }
        await loadScriptFromMirrors([
          'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js',
          'https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.min.js',
          'https://unpkg.com/mathjax@3/es5/tex-svg.js'
        ], function () {
          return Boolean(window.MathJax && (window.MathJax.startup || typeof window.MathJax.tex2svgPromise === 'function'));
        });
        if (window.MathJax && window.MathJax.startup && window.MathJax.startup.promise) {
          await window.MathJax.startup.promise;
        }
        if (!window.MathJax || typeof window.MathJax.tex2svgPromise !== 'function') {
          throw new Error('MathJax tex2svgPromise tidak tersedia.');
        }
        return window.MathJax;
      })().catch(function (err) {
        mathJaxPromise = null;
        throw err;
      });
    }
    return mathJaxPromise;
  }

  function latexToReadableUnicode(tex) {
    let s = String(tex || '').trim();
    for (let pass = 0; pass < 3; pass++) {
      s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '($1)/($2)');
      s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, '√($1)');
    }
    const symbolMap = {
      '\\times': '×', '\\cdot': '·', '\\div': '÷', '\\pm': '±', '\\mp': '∓',
      '\\leq': '≤', '\\le': '≤', '\\geq': '≥', '\\ge': '≥', '\\neq': '≠', '\\ne': '≠',
      '\\approx': '≈', '\\equiv': '≡', '\\infty': '∞', '\\propto': '∝',
      '\\rightarrow': '→', '\\to': '→', '\\leftarrow': '←', '\\leftrightarrow': '↔', '\\Rightarrow': '⇒',
      '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\delta': 'δ', '\\Delta': 'Δ',
      '\\theta': 'θ', '\\lambda': 'λ', '\\mu': 'μ', '\\pi': 'π', '\\rho': 'ρ',
      '\\sigma': 'σ', '\\Sigma': 'Σ', '\\sum': '∑', '\\int': '∫', '\\omega': 'ω', '\\Omega': 'Ω',
      '\\phi': 'φ', '\\psi': 'ψ', '\\eta': 'η', '\\tau': 'τ', '\\epsilon': 'ε',
      '\\circ': '°', '\\degree': '°', '\\angle': '∠', '\\perp': '⊥', '\\parallel': '∥'
    };
    Object.keys(symbolMap).forEach(function (k) {
      s = s.split(k).join(symbolMap[k]);
    });
    s = s
      .replace(/\\text\s*\{([^{}]+)\}/g, '$1')
      .replace(/\\mathrm\s*\{([^{}]+)\}/g, '$1')
      .replace(/\\mathbf\s*\{([^{}]+)\}/g, '$1')
      .replace(/\\vec\s*\{([^{}]+)\}/g, '$1⃗')
      .replace(/\\left|\\right/g, '')
      .replace(/\^\{([^}]+)\}/g, '^($1)')
      .replace(/_\{([^}]+)\}/g, '_$1')
      .replace(/\\[,;:! ]/g, ' ')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return s;
  }

  function renderFormulaFallbackCanvas(tex, opts) {
    const o = opts || {};
    const readable = latexToReadableUnicode(tex);
    const scale = 3;
    const fontSize = o.displayMode ? 17 : 13.5;
    const padX = o.displayMode ? 14 : 5;
    const padY = o.displayMode ? 8 : 3;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const fontStr = 'italic ' + fontSize + 'px "Cambria Math", "Times New Roman", Georgia, serif';
    ctx.font = fontStr;
    const measuredW = Math.ceil(ctx.measureText(readable || ' ').width);
    const cssW = Math.max(24, measuredW + padX * 2);
    const cssH = Math.max(18, Math.ceil(fontSize * 1.45) + padY * 2);

    canvas.width = Math.round(cssW * scale);
    canvas.height = Math.round(cssH * scale);
    ctx.scale(scale, scale);

    if (o.background) {
      ctx.fillStyle = o.background;
      ctx.fillRect(0, 0, cssW, cssH);
    }
    ctx.font = fontStr;
    ctx.fillStyle = o.color || '#0f172a';
    ctx.textBaseline = 'middle';
    ctx.fillText(readable, padX, cssH / 2);

    return buildVisualAssetResult(canvas.toDataURL('image/png'), canvas.width, canvas.height, {
      dpiScale: scale,
      kind: 'formula',
      tex: tex,
      displayMode: Boolean(o.displayMode),
      fallback: true
    });
  }

  async function renderLatexToPng(rawTex, opts) {
    const o = opts || {};
    const tex = String(rawTex || '').trim();
    if (!tex) return null;

    const displayMode = o.displayMode !== false;
    const fontSizePx = Number(o.fontSizePx) || (displayMode ? 19 : 14);
    const color = o.color || '#0f172a';
    const bg = o.background || (displayMode ? '#ffffff' : '');
    const cacheId = hashKey('tex|' + (displayMode ? 'D' : 'I') + '|' + fontSizePx + '|' + color + '|' + bg + '|' + tex);

    if (memoryAssetCache.has(cacheId)) {
      return memoryAssetCache.get(cacheId);
    }

    try {
      const mj = await ensureMathJaxLoaded();
      const wrapper = await mj.tex2svgPromise(tex, {
        display: displayMode,
        em: fontSizePx,
        ex: fontSizePx * 0.465,
        containerWidth: 720
      });

      const svgEl = wrapper ? wrapper.querySelector('svg') : null;
      if (!svgEl) throw new Error('Elemen SVG MathJax tidak ditemukan.');

      svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svgEl.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
      svgEl.style.color = color;

      let wPx = parseSvgLengthPx(svgEl.getAttribute('width'), fontSizePx);
      let hPx = parseSvgLengthPx(svgEl.getAttribute('height'), fontSizePx);

      if ((!wPx || !hPx) && svgEl.getAttribute('viewBox')) {
        const vb = svgEl.getAttribute('viewBox').trim().split(/\s+/).map(Number);
        if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
          wPx = Math.max(16, (vb[2] / 1000) * fontSizePx);
          hPx = Math.max(14, (vb[3] / 1000) * fontSizePx);
        }
      }

      wPx = Math.min(820, Math.max(14, Math.ceil(wPx || 120)));
      hPx = Math.min(420, Math.max(14, Math.ceil(hPx || 28)));

      svgEl.setAttribute('width', wPx + 'px');
      svgEl.setAttribute('height', hPx + 'px');

      const serialized = new XMLSerializer()
        .serializeToString(svgEl)
        .replace(/currentColor/g, color);

      const asset = await rasterizeSvgToPng(serialized, wPx, hPx, {
        scale: 3,
        padPx: displayMode ? 8 : 2,
        background: bg,
        kind: 'formula'
      });
      asset.tex = tex;
      asset.displayMode = displayMode;
      asset.readable = latexToReadableUnicode(tex);

      memoryAssetCache.set(cacheId, asset);
      return asset;
    } catch (err) {
      console.warn('[VisualEngine] Fallback formula Canvas digunakan:', err);
      const fb = renderFormulaFallbackCanvas(tex, {
        displayMode: displayMode,
        color: color,
        background: bg
      });
      memoryAssetCache.set(cacheId, fb);
      return fb;
    }
  }

  // ---------------------- 3. GRAFIK & KURVA AKURAT (`chart-json` -> PNG) ----------------------
  async function ensureChartJsLoaded() {
    if (window.Chart) return window.Chart;
    if (!chartJsPromise) {
      chartJsPromise = (async function () {
        await loadScriptFromMirrors([
          'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js',
          'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
          'https://unpkg.com/chart.js@4.4.7/dist/chart.umd.min.js'
        ], function () { return Boolean(window.Chart); });
        if (!window.Chart) throw new Error('Pustaka Chart.js gagal dimuat.');
        return window.Chart;
      })().catch(function (err) {
        chartJsPromise = null;
        throw err;
      });
    }
    return chartJsPromise;
  }

  function parseChartJsonSpec(rawText) {
    if (rawText && typeof rawText === 'object') return rawText;
    const cleaned = String(rawText || '')
      .replace(/^\s*```(?:chart-json|json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .replace(/\/\/[^\r\n]*/g, '')
      .replace(/,\s*([}\]])/g, '$1')
      .trim();

    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Format JSON grafik tidak valid.');
    }
    const allowedTypes = ['line', 'bar', 'pie', 'doughnut', 'scatter', 'radar'];
    const rawType = String(parsed.type || 'line').toLowerCase();
    const chartType = allowedTypes.includes(rawType) ? rawType : 'line';
    const labels = Array.isArray(parsed.labels) ? parsed.labels.map(String) : [];

    let datasets = Array.isArray(parsed.datasets) ? parsed.datasets : [];
    if (!datasets.length && Array.isArray(parsed.data)) {
      datasets = [{ label: parsed.seriesLabel || parsed.title || 'Data', data: parsed.data }];
    }

    const normDatasets = datasets.map(function (ds, idx) {
      const pal = CHART_PALETTE[idx % CHART_PALETTE.length];
      const isPie = chartType === 'pie' || chartType === 'doughnut';
      const dataArr = Array.isArray(ds.data) ? ds.data : [];
      const multiColors = dataArr.map(function (_v, cIdx) {
        return CHART_PALETTE[cIdx % CHART_PALETTE.length].border;
      });

      return {
        label: String(ds.label || ('Seri ' + (idx + 1))),
        data: dataArr,
        borderColor: ds.borderColor || (isPie ? '#ffffff' : pal.border),
        backgroundColor: ds.backgroundColor || (isPie ? multiColors : (chartType === 'bar' ? pal.border : pal.fill)),
        borderWidth: Number(ds.borderWidth) || (isPie ? 2 : 2.6),
        tension: ds.tension != null ? Number(ds.tension) : (chartType === 'line' ? 0.25 : 0),
        fill: ds.fill != null ? Boolean(ds.fill) : false,
        pointRadius: ds.pointRadius != null ? Number(ds.pointRadius) : (chartType === 'scatter' ? 5 : 3.8)
      };
    });

    return {
      type: chartType,
      title: String(parsed.title || '').trim(),
      caption: String(parsed.caption || parsed.title || '').trim(),
      xLabel: String(parsed.xLabel || parsed.xAxis || '').trim(),
      yLabel: String(parsed.yLabel || parsed.yAxis || '').trim(),
      labels: labels,
      datasets: normDatasets,
      beginAtZero: parsed.beginAtZero !== false
    };
  }

  async function renderChartJsonToPng(rawSpec, opts) {
    const o = opts || {};
    const keyStr = typeof rawSpec === 'string' ? rawSpec : JSON.stringify(rawSpec);
    const cacheId = hashKey('chart|' + keyStr);
    if (memoryAssetCache.has(cacheId)) {
      return memoryAssetCache.get(cacheId);
    }

    const spec = parseChartJsonSpec(rawSpec);
    const ChartCtor = await ensureChartJsLoaded();

    const widthPx = Number(o.widthPx) || 1080;
    const heightPx = Number(o.heightPx) || 560;

    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;

    const whiteBgPlugin = {
      id: 'agWhiteBg',
      beforeDraw: function (chart) {
        const c = chart.ctx;
        c.save();
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, chart.width, chart.height);
        c.strokeStyle = '#cbd5e1';
        c.lineWidth = 2;
        c.strokeRect(1, 1, chart.width - 2, chart.height - 2);
        c.restore();
      }
    };

    const isCircular = spec.type === 'pie' || spec.type === 'doughnut' || spec.type === 'radar';
    const scales = isCircular ? {} : {
      x: {
        title: {
          display: Boolean(spec.xLabel),
          text: spec.xLabel,
          color: '#0f172a',
          font: { family: 'Inter, Arial, sans-serif', size: 18, weight: 'bold' }
        },
        ticks: { color: '#334155', font: { size: 15 } },
        grid: { color: '#e2e8f0' }
      },
      y: {
        beginAtZero: spec.beginAtZero,
        title: {
          display: Boolean(spec.yLabel),
          text: spec.yLabel,
          color: '#0f172a',
          font: { family: 'Inter, Arial, sans-serif', size: 18, weight: 'bold' }
        },
        ticks: { color: '#334155', font: { size: 15 } },
        grid: { color: '#e2e8f0' }
      }
    };

    let chartInstance = null;
    try {
      chartInstance = new ChartCtor(canvas.getContext('2d'), {
        type: spec.type,
        data: {
          labels: spec.labels,
          datasets: spec.datasets
        },
        options: {
          responsive: false,
          animation: false,
          devicePixelRatio: 1,
          layout: { padding: { top: 22, right: 28, bottom: 20, left: 22 } },
          plugins: {
            title: {
              display: Boolean(spec.title),
              text: spec.title,
              color: '#0f172a',
              font: { family: 'Inter, Arial, sans-serif', size: 22, weight: 'bold' },
              padding: { bottom: 14 }
            },
            legend: {
              display: true,
              position: isCircular ? 'right' : 'top',
              labels: {
                color: '#1e293b',
                font: { family: 'Inter, Arial, sans-serif', size: 15, weight: '600' },
                boxWidth: 18,
                padding: 14
              }
            }
          },
          scales: scales
        },
        plugins: [whiteBgPlugin]
      });

      const dataUrl = canvas.toDataURL('image/png');
      const asset = buildVisualAssetResult(dataUrl, widthPx, heightPx, {
        dpiScale: 2.2,
        kind: 'chart',
        title: spec.title,
        caption: spec.caption
      });
      memoryAssetCache.set(cacheId, asset);
      return asset;
    } finally {
      if (chartInstance && typeof chartInstance.destroy === 'function') {
        chartInstance.destroy();
      }
    }
  }

  // ---------------------- 4. DIAGRAM VEKTOR (`svg-diagram` -> PNG AMAN) ----------------------
  function sanitizeSvgMarkup(rawSvg) {
    let text = String(rawSvg || '').trim();
    let caption = '';

    const capMatch = text.match(/<!--\s*(?:caption|judul)\s*:\s*([^-->]+?)-->/i);
    if (capMatch) caption = capMatch[1].trim();

    const startIdx = text.search(/<svg[\s>]/i);
    const endIdx = text.search(/<\/svg>/i);
    if (startIdx < 0 || endIdx < 0) {
      throw new Error('Blok svg-diagram tidak berisi tag <svg>...</svg> yang lengkap.');
    }
    text = text.slice(startIdx, endIdx + 6);

    text = text
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/<(?:iframe|object|embed|audio|video)[\s\S]*?<\/(?:iframe|object|embed|audio|video)>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(?:xlink:)?href\s*=\s*(?:"(?:javascript:|https?:|\/\/)[^"]*"|'(?:javascript:|https?:|\/\/)[^']*')/gi, '');

    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(text, 'image/svg+xml');
    const parseErr = xmlDoc.querySelector('parsererror');
    const svgEl = xmlDoc.documentElement;
    if (parseErr || !svgEl || svgEl.nodeName.toLowerCase() !== 'svg') {
      throw new Error('Sintaks XML pada svg-diagram tidak valid.');
    }

    if (!svgEl.getAttribute('xmlns')) {
      svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }

    let w = parseSvgLengthPx(svgEl.getAttribute('width'), 16);
    let h = parseSvgLengthPx(svgEl.getAttribute('height'), 16);
    const vbAttr = svgEl.getAttribute('viewBox');
    if (vbAttr) {
      const vb = vbAttr.trim().split(/[\s,]+/).map(Number);
      if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
        if (!w) w = vb[2];
        if (!h) h = vb[3];
      }
    }
    w = Math.min(960, Math.max(160, Math.round(w || 520)));
    h = Math.min(680, Math.max(120, Math.round(h || 320)));

    if (!vbAttr) svgEl.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svgEl.setAttribute('width', String(w));
    svgEl.setAttribute('height', String(h));

    if (!caption) {
      const titleEl = svgEl.querySelector('title');
      if (titleEl && titleEl.textContent) caption = titleEl.textContent.trim();
    }

    return {
      svgString: new XMLSerializer().serializeToString(svgEl),
      widthPx: w,
      heightPx: h,
      caption: caption
    };
  }

  async function renderSvgDiagramToPng(rawSvg) {
    const cacheId = hashKey('svg|' + String(rawSvg || ''));
    if (memoryAssetCache.has(cacheId)) {
      return memoryAssetCache.get(cacheId);
    }

    const clean = sanitizeSvgMarkup(rawSvg);
    const asset = await rasterizeSvgToPng(clean.svgString, clean.widthPx, clean.heightPx, {
      scale: 2.5,
      padPx: 10,
      background: '#ffffff',
      kind: 'svg-diagram',
      caption: clean.caption
    });

    memoryAssetCache.set(cacheId, asset);
    return asset;
  }

  // ---------------------- 5. PAKET 2: GENERATOR ILUSTRASI AI ON-DEMAND ----------------------
  function parseImagePromptSpec(rawText) {
    if (rawText && typeof rawText === 'object') {
      return {
        prompt: String(rawText.prompt || rawText.deskripsi || '').trim(),
        caption: String(rawText.caption || rawText.judul || '').trim(),
        style: String(rawText.style || 'ilustrasi edukatif buku pelajaran modern, bersih, tanpa teks berlebihan').trim(),
        aspect: String(rawText.aspect || '16:9').trim()
      };
    }

    const cleaned = String(rawText || '')
      .replace(/^\s*```(?:image-prompt|img-prompt|json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();

    if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
      try {
        const obj = JSON.parse(cleaned.replace(/,\s*([}\]])/g, '$1'));
        return {
          prompt: String(obj.prompt || obj.deskripsi || cleaned).trim(),
          caption: String(obj.caption || obj.judul || '').trim(),
          style: String(obj.style || 'ilustrasi edukatif buku pelajaran modern, bersih, ramah siswa').trim(),
          aspect: String(obj.aspect || '16:9').trim()
        };
      } catch (_) {}
    }

    const capMatch = cleaned.match(/(?:^|\n)\s*(?:caption|judul|keterangan)\s*:\s*(.+)/i);
    const promptOnly = cleaned
      .replace(/(?:^|\n)\s*(?:caption|judul|keterangan)\s*:\s*.+/ig, '')
      .replace(/^\s*(?:prompt|deskripsi)\s*:\s*/i, '')
      .trim();

    return {
      prompt: promptOnly || cleaned,
      caption: capMatch ? capMatch[1].trim() : promptOnly.slice(0, 90),
      style: 'ilustrasi edukatif buku pelajaran modern, latar terang, jelas, ramah siswa',
      aspect: '16:9'
    };
  }

  function getImagePromptCacheKey(rawSpec) {
    const spec = parseImagePromptSpec(rawSpec);
    return hashKey('aiimg|' + spec.aspect + '|' + spec.style + '|' + spec.prompt);
  }

  function loadAiImageStore() {
    try {
      const raw = localStorage.getItem(AI_IMG_CACHE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveAiImageToStore(key, entry) {
    const store = loadAiImageStore();
    store[key] = Object.assign({}, entry, { savedAt: Date.now() });

    const keys = Object.keys(store).sort(function (a, b) {
      return (store[b].savedAt || 0) - (store[a].savedAt || 0);
    });
    while (keys.length > MAX_CACHED_AI_IMAGES) {
      const dropKey = keys.pop();
      delete store[dropKey];
    }

    try {
      localStorage.setItem(AI_IMG_CACHE_KEY, JSON.stringify(store));
    } catch (_) {
      const keep = keys.slice(0, Math.max(1, Math.floor(keys.length / 2)));
      const slim = {};
      keep.forEach(function (k) { slim[k] = store[k]; });
      slim[key] = store[key];
      try { localStorage.setItem(AI_IMG_CACHE_KEY, JSON.stringify(slim)); } catch (__) {}
    }
  }

  function getCachedIllustration(rawSpec) {
    const key = getImagePromptCacheKey(rawSpec);
    if (memoryAssetCache.has(key)) return memoryAssetCache.get(key);
    const store = loadAiImageStore();
    if (store[key] && store[key].dataUrl) {
      memoryAssetCache.set(key, store[key]);
      return store[key];
    }
    return null;
  }

  async function normalizeGeneratedImageDataUrl(rawDataUrl, caption, metaExtra) {
    const img = await loadImageElement(rawDataUrl, 10000);
    const maxW = 960;
    const maxH = 640;
    let w = img.naturalWidth || img.width || 800;
    let h = img.naturalHeight || img.height || 450;

    if (w > maxW || h > maxH) {
      const ratio = Math.min(maxW / w, maxH / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const outDataUrl = canvas.toDataURL('image/jpeg', 0.88);
    return buildVisualAssetResult(outDataUrl, w, h, Object.assign({
      dpiScale: 2.2,
      kind: 'ai-image',
      caption: caption || ''
    }, metaExtra || {}));
  }

  async function generateViaGeminiImageApi(keyObj, fullPrompt, aspect) {
    const cleanKey = (AG.gemini && AG.gemini.sanitizeApiKey)
      ? AG.gemini.sanitizeApiKey(keyObj.key)
      : String(keyObj.key || '').trim();

    const flashImgModels = ['gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation'];
    let lastErr = null;

    for (let i = 0; i < flashImgModels.length; i++) {
      const model = flashImgModels[i];
      try {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(cleanKey);
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Buatkan 1 ilustrasi edukatif: ' + fullPrompt }] }],
            generationConfig: {
              responseModalities: ['IMAGE', 'TEXT']
            }
          })
        });
        const json = await res.json().catch(function () { return {}; });
        if (!res.ok) {
          throw new Error((json.error && json.error.message) || ('HTTP ' + res.status));
        }

        const parts = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
        const imgPart = parts.find(function (p) { return p && p.inlineData && p.inlineData.data; });
        if (imgPart) {
          const mime = imgPart.inlineData.mimeType || 'image/png';
          return {
            dataUrl: 'data:' + mime + ';base64,' + imgPart.inlineData.data,
            provider: 'Gemini',
            model: model
          };
        }
      } catch (err) {
        lastErr = err;
      }
    }

    const imagenModels = ['imagen-3.0-generate-002', 'imagen-4.0-generate-001'];
    const safeAspect = ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(aspect) ? aspect : '16:9';
    for (let j = 0; j < imagenModels.length; j++) {
      const imModel = imagenModels[j];
      try {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(imModel) + ':predict?key=' + encodeURIComponent(cleanKey);
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instances: [{ prompt: fullPrompt }],
            parameters: { sampleCount: 1, aspectRatio: safeAspect }
          })
        });
        const json = await res.json().catch(function () { return {}; });
        if (!res.ok) {
          throw new Error((json.error && json.error.message) || ('HTTP ' + res.status));
        }
        const pred = json.predictions && json.predictions[0];
        if (pred && pred.bytesBase64Encoded) {
          const mime = pred.mimeType || 'image/png';
          return {
            dataUrl: 'data:' + mime + ';base64,' + pred.bytesBase64Encoded,
            provider: 'Gemini Imagen',
            model: imModel
          };
        }
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr || new Error('API Key Gemini ini belum mendukung endpoint pembuatan gambar.');
  }

  async function generateViaOpenAIImageApi(keyObj, fullPrompt, aspect) {
    const cleanKey = (AG.gemini && AG.gemini.sanitizeApiKey)
      ? AG.gemini.sanitizeApiKey(keyObj.key)
      : String(keyObj.key || '').trim();
    const base = String(keyObj.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const url = base + '/images/generations';

    const size1 = aspect === '1:1' ? '1024x1024' : '1536x1024';
    const sizeDalle = aspect === '1:1' ? '1024x1024' : '1792x1024';
    const attempts = [
      { model: 'gpt-image-1', size: size1, extra: { quality: 'medium' } },
      { model: 'dall-e-3', size: sizeDalle, extra: { response_format: 'b64_json', quality: 'standard' } }
    ];

    let lastErr = null;
    for (let i = 0; i < attempts.length; i++) {
      const a = attempts[i];
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + cleanKey
          },
          body: JSON.stringify(Object.assign({
            model: a.model,
            prompt: fullPrompt,
            n: 1,
            size: a.size
          }, a.extra))
        });
        const json = await res.json().catch(function () { return {}; });
        if (!res.ok) {
          throw new Error((json.error && json.error.message) || ('HTTP ' + res.status));
        }
        const item = json.data && json.data[0];
        if (item && item.b64_json) {
          return {
            dataUrl: 'data:image/png;base64,' + item.b64_json,
            provider: 'OpenAI',
            model: a.model
          };
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Gagal menghasilkan gambar melalui OpenAI Images API.');
  }

  async function generateAiIllustration(rawSpec, opts) {
    const o = opts || {};
    const spec = parseImagePromptSpec(rawSpec);
    if (!spec.prompt) {
      throw new Error('Deskripsi prompt gambar masih kosong.');
    }

    const cacheKey = getImagePromptCacheKey(spec);
    if (!o.forceRegenerate) {
      const cached = getCachedIllustration(spec);
      if (cached) return cached;
    }

    // Gunakan Pool Efektif (gabungan API Key Pribadi + Pool Bersama Sekolah)
    let allKeys = [];
    if (AG.gemini && typeof AG.gemini.getEffectiveKeyPool === 'function') {
      allKeys = AG.gemini.getEffectiveKeyPool({ onlyUsable: true }).keys;
    } else {
      const user = state.currentUser;
      allKeys = (user && Array.isArray(user.apiKeys)) ? user.apiKeys : [];
    }
    const candidates = allKeys.filter(function (k) {
      return k && (k.provider === 'gemini' || k.provider === 'openai') &&
        k.status !== 'invalid' && k.status !== 'quota_empty';
    });

    if (!candidates.length) {
      throw new Error('Generator Ilustrasi AI memerlukan minimal 1 API Key Google Gemini atau OpenAI aktif (Pribadi atau Pool Sekolah) di menu 6.');
    }

    const fullPrompt = spec.prompt + '. Gaya visual: ' + spec.style + '. Kualitas tajam, bersih, cocok dicetak pada lembar ajar sekolah.';
    let lastErr = null;

    for (let i = 0; i < candidates.length; i++) {
      const keyObj = candidates[i];
      try {
        const rawOut = keyObj.provider === 'openai'
          ? await generateViaOpenAIImageApi(keyObj, fullPrompt, spec.aspect)
          : await generateViaGeminiImageApi(keyObj, fullPrompt, spec.aspect);

        const asset = await normalizeGeneratedImageDataUrl(rawOut.dataUrl, spec.caption, {
          provider: rawOut.provider,
          model: rawOut.model,
          prompt: spec.prompt
        });

        // Catat jatah harian guru bila memakai API Key dari Pool Bersama Sekolah
        if (keyObj.scope === 'shared' && AG.storage && typeof AG.storage.recordTeacherSharedKeyUsage === 'function' && state.currentUser) {
          AG.storage.recordTeacherSharedKeyUsage(state.currentUser.id);
          AG.storage.saveLocalDB();
          if (AG.gemini && typeof AG.gemini.syncApiKeyHeaderAndConfig === 'function') {
            AG.gemini.syncApiKeyHeaderAndConfig();
          }
        }

        memoryAssetCache.set(cacheKey, asset);
        saveAiImageToStore(cacheKey, asset);
        return asset;
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr || new Error('Seluruh API Key Gemini/OpenAI gagal menghasilkan ilustrasi.');
  }

  function buildImagePlaceholderAsset(rawSpec) {
    const spec = parseImagePromptSpec(rawSpec);
    const w = 780;
    const h = 210;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#94a3b8';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.setLineDash([]);

    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'bold 20px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AREA ILUSTRASI EDUKATIF (BELUM DI-RENDER)', w / 2, 62);

    ctx.fillStyle = '#334155';
    ctx.font = '16px Inter, Arial, sans-serif';
    const previewDesc = (spec.caption || spec.prompt || 'Ilustrasi pendukung pembelajaran').slice(0, 88);
    ctx.fillText(previewDesc + (previewDesc.length >= 88 ? '...' : ''), w / 2, 108);

    ctx.fillStyle = '#64748b';
    ctx.font = 'italic 14px Inter, Arial, sans-serif';
    ctx.fillText('Tip: Klik tombol "Render Ilustrasi AI" di Studio Desain sebelum ekspor untuk menyisipkan gambar penuh.', w / 2, 156);

    return buildVisualAssetResult(canvas.toDataURL('image/png'), w, h, {
      dpiScale: 2.2,
      kind: 'ai-image-placeholder',
      caption: spec.caption
    });
  }

  // ---------------------- 6. KOTAK KUTIPAN / STIMULUS HOTS / RUMUS PENTING ----------------------
  function classifyBlockquote(rawText) {
    const text = String(rawText || '').trim();
    const cleanedStart = text.replace(/^\*\*/, '');

    if (/^(STIMULUS|WACANA|STUDI\s+KASUS|KASUS|PERHATIKAN)\b/i.test(cleanedStart)) {
      return {
        variant: 'stimulus',
        label: 'STIMULUS / WACANA',
        fillHex: 'EEF2FF',
        fillRgb: [238, 242, 255],
        accentHex: '3730A3',
        accentRgb: [55, 48, 163],
        textRgb: [30, 27, 75],
        italic: false,
        text: text
      };
    }

    if (/^(RUMUS\s+PENTING|RUMUS|FORMULA|KONSEP\s+KUNCI|INGAT|DEFINISI)\b/i.test(cleanedStart)) {
      return {
        variant: 'formula-box',
        label: 'RUMUS & KONSEP KUNCI',
        fillHex: 'ECFDF5',
        fillRgb: [236, 253, 245],
        accentHex: '0F766E',
        accentRgb: [15, 118, 110],
        textRgb: [19, 78, 74],
        italic: false,
        text: text
      };
    }

    if (/^(KUTIPAN|QUOTE|QUOTATION|TOKOH)\b/i.test(cleanedStart) || /^[""“]/.test(text)) {
      return {
        variant: 'quote',
        label: 'KUTIPAN',
        fillHex: 'FFFBEB',
        fillRgb: [255, 251, 235],
        accentHex: 'B45309',
        accentRgb: [180, 83, 9],
        textRgb: [69, 26, 3],
        italic: true,
        text: text
      };
    }

    return {
      variant: 'default',
      label: '',
      fillHex: 'F8FAFC',
      fillRgb: [248, 250, 252],
      accentHex: '1E3A8A',
      accentRgb: [30, 58, 138],
      textRgb: [30, 41, 59],
      italic: false,
      text: text
    };
  }

  // ---------------------- 7. INSPEKTOR & PRE-RENDER TERPADU UNTUK EKSPOR ----------------------
  function inspectVisualElementsInMarkdown(rawMd) {
    const text = String(rawMd || '');
    const chartRe = new RegExp(FENCE + 'chart-json\\b[\\s\\S]*?' + FENCE, 'gi');
    const svgRe = new RegExp(FENCE + 'svg-diagram\\b[\\s\\S]*?' + FENCE, 'gi');
    const imgRe = new RegExp(FENCE + 'image-prompt\\b\\s*\\r?\\n([\\s\\S]*?)\\r?\\n' + FENCE, 'gi');
    const blockMathRe = /\$\$[\s\S]+?\$\$/g;
    const inlineMathRe = /(^|[^\\$])\$(?!\s)([^$\n]{1,140}?)(?<!\s)\$(?!\$)/g;

    const imageSpecs = [];
    let m;
    while ((m = imgRe.exec(text)) !== null) {
      const spec = parseImagePromptSpec(m[1]);
      imageSpecs.push({
        raw: m[1],
        spec: spec,
        cached: Boolean(getCachedIllustration(spec))
      });
    }

    return {
      charts: (text.match(chartRe) || []).length,
      svgDiagrams: (text.match(svgRe) || []).length,
      blockFormulas: (text.match(blockMathRe) || []).length,
      inlineFormulas: (text.match(inlineMathRe) || []).length,
      imagePrompts: imageSpecs.length,
      cachedImages: imageSpecs.filter(function (x) { return x.cached; }).length,
      images: imageSpecs
    };
  }

  /**
   * Merender seluruh blok visual secara asinkron dengan jeda event-loop berkala
   * agar ekspor dokumen panjang (Modul Ajar 1 Tahun, LKPD, ASAS) tetap responsif.
   */
  async function preRenderBlocksForExport(blocks, opts) {
    const o = opts || {};
    const list = Array.isArray(blocks) ? blocks : [];
    let renderedCount = 0;

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!b || !b.type) continue;

      const isVisual = b.type === 'math-block' || b.type === 'chart' || b.type === 'svg-diagram' || b.type === 'image-prompt';
      if (!isVisual) continue;

      try {
        if (b.type === 'math-block' && b.tex) {
          b.renderedAsset = await renderLatexToPng(b.tex, {
            displayMode: true,
            fontSizePx: 19,
            background: '#ffffff'
          });
        } else if (b.type === 'chart' && b.specText) {
          b.renderedAsset = await renderChartJsonToPng(b.specText);
        } else if (b.type === 'svg-diagram' && b.svgText) {
          b.renderedAsset = await renderSvgDiagramToPng(b.svgText);
        } else if (b.type === 'image-prompt' && b.promptText) {
          const cached = getCachedIllustration(b.promptText);
          if (cached) {
            b.renderedAsset = cached;
          } else if (o.autoGenerateMissingImages) {
            b.renderedAsset = await generateAiIllustration(b.promptText);
          } else {
            b.renderedAsset = buildImagePlaceholderAsset(b.promptText);
          }
        }
      } catch (err) {
        console.warn('[VisualEngine] Gagal merender blok ' + b.type + ':', err);
        b.renderError = (err && err.message) ? err.message : String(err);
      }

      renderedCount++;
      if (renderedCount % 3 === 0) {
        await new Promise(function (resolve) { setTimeout(resolve, 0); });
      }
    }

    return list;
  }

  async function renderAllPendingAiImagesInMarkdown(rawMd, onProgress) {
    const info = inspectVisualElementsInMarkdown(rawMd);
    const results = { total: info.images.length, generated: 0, fromCache: 0, failed: [] };
    if (!info.images.length) return results;

    for (let i = 0; i < info.images.length; i++) {
      const item = info.images[i];
      if (typeof onProgress === 'function') {
        onProgress(i + 1, info.images.length, item.spec.caption || item.spec.prompt.slice(0, 50));
      }
      if (item.cached) {
        results.fromCache++;
        continue;
      }
      try {
        await generateAiIllustration(item.spec);
        results.generated++;
      } catch (err) {
        results.failed.push({
          caption: item.spec.caption || ('Gambar #' + (i + 1)),
          error: (err && err.message) ? err.message : String(err)
        });
      }
    }
    return results;
  }

  function clearVisualCache(includeAiImages) {
    memoryAssetCache.clear();
    if (includeAiImages) {
      try { localStorage.removeItem(AI_IMG_CACHE_KEY); } catch (_) {}
    }
  }

  // ---------------------- 8. EKSPOR NAMESPACE ----------------------
  AG.visualEngine = {
    ensureMathJaxLoaded: ensureMathJaxLoaded,
    ensureChartJsLoaded: ensureChartJsLoaded,
    latexToReadableUnicode: latexToReadableUnicode,
    renderLatexToPng: renderLatexToPng,
    parseChartJsonSpec: parseChartJsonSpec,
    renderChartJsonToPng: renderChartJsonToPng,
    sanitizeSvgMarkup: sanitizeSvgMarkup,
    renderSvgDiagramToPng: renderSvgDiagramToPng,
    parseImagePromptSpec: parseImagePromptSpec,
    getCachedIllustration: getCachedIllustration,
    generateAiIllustration: generateAiIllustration,
    buildImagePlaceholderAsset: buildImagePlaceholderAsset,
    classifyBlockquote: classifyBlockquote,
    inspectVisualElementsInMarkdown: inspectVisualElementsInMarkdown,
    preRenderBlocksForExport: preRenderBlocksForExport,
    renderAllPendingAiImagesInMarkdown: renderAllPendingAiImagesInMarkdown,
    clearVisualCache: clearVisualCache
  };
})(window);