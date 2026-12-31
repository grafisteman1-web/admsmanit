/* ============================================================================
   AdminGuru Pro 2026 — js/06e-visual-math-renderer.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Mesin Visual & Formula Paket 2 (100% Client-Side, Multi-CDN + Fallback Offline):
       1. Formula Matematika & Fisika (LaTeX $$...$$ & $...$):
          • Konversi Unicode rapi (latexToReadableUnicode) untuk teks inline/tabel
          • Render resolusi tinggi 300 DPI via MathJax 3 (tex-svg) -> PNG + fallback Canvas
       2. Grafik Data (chart-json / json Chart.js):
          • Parser toleran (komentar, trailing comma, kutip tunggal, format datar/v4)
          • Render via Chart.js v4 -> PNG + fallback Canvas HTML5 mandiri bila CDN offline
       3. Diagram Vektor (svg-diagram / <svg> mentah):
          • Sanitasi keamanan ketat + Auto-Repair XML (& mentah, tag terpotong, HTML recovery)
          • Rasterisasi SVG -> PNG tajam 2.5x + fallback Kartu Visual Edukatif
       4. Ilustrasi Edukatif AI (image-prompt):
          • Mendukung Hybrid API Key Pool (Pribadi Guru + Pool Bersama Sekolah dari Admin)
          • Model gambar aktif 2026 (Gemini Flash Image / Imagen 4 & OpenAI gpt-image-1)
          • Cache persisten ringan + Kartu Visual Edukatif rapi bila belum di-render
       5. Klasifikasi Kotak Blockquote (STIMULUS, RUMUS PENTING, KUTIPAN, INFO)
       6. Inspektor & Pre-Render asinkron terpadu untuk Live Preview, DOCX (06b) & PDF (06c)
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const state = AG.state || {};
  const U = AG.util || {};
  const S = AG.storage || {};

  // Konstanta 3 backtick aman agar tidak berbenturan dengan parser blok kode
  const FENCE = '\x60\x60\x60';
  const IMG_CACHE_STORAGE_KEY = 'adminguru_pro_2026_visual_img_cache_v1';
  const MAX_PERSISTENT_IMAGES = 14;

  // Palet warna akademik kontras tinggi untuk grafik Chart.js & fallback Canvas
  const CHART_PALETTE = [
    { border: '#1d4ed8', fill: 'rgba(29, 78, 216, 0.16)' },
    { border: '#059669', fill: 'rgba(5, 150, 105, 0.16)' },
    { border: '#d97706', fill: 'rgba(217, 119, 6, 0.16)' },
    { border: '#dc2626', fill: 'rgba(220, 38, 38, 0.16)' },
    { border: '#7c3aed', fill: 'rgba(124, 58, 237, 0.16)' },
    { border: '#0891b2', fill: 'rgba(8, 145, 178, 0.16)' }
  ];

  // Cache memori sesi aktif (menghindari render ulang rumus/grafik/SVG yang sama)
  const memoryAssetCache = new Map();
  const MAX_MEMORY_ASSETS = 120;
  let mathJaxPromise = null;
  let chartJsPromise = null;
  let persistentImgCache = null;

  // Memoisasi inspektor markdown agar render ulang UI/tab tidak memindai dokumen besar berulang kali
  let lastInspectHash = '';
  let lastInspectResult = null;

  // ---------------------- 1. UTILITAS HASH, CACHE, YIELD & LAZY-LOAD CDN ----------------------
  /**
   * Memberi jeda singkat ke main thread browser (1 frame animasi + fallback 32ms
   * untuk tab latar belakang) agar UI tetap bisa diklik/digulir dan tidak memicu
   * peringatan "Page Unresponsive".
   */
  function yieldToMainThread() {
    return new Promise(function (resolve) {
      let settled = false;
      const done = function () {
        if (settled) return;
        settled = true;
        resolve();
      };
      setTimeout(done, 32);
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(function () {
          setTimeout(done, 0);
        });
      } else {
        setTimeout(done, 0);
      }
    });
  }

  /**
   * Membatasi jumlah aset PNG Base64 di RAM agar sesi panjang tidak membengkakkan memori browser.
   */
  function pruneMemoryAssetCache() {
    if (memoryAssetCache.size <= MAX_MEMORY_ASSETS) return;
    const excess = memoryAssetCache.size - MAX_MEMORY_ASSETS;
    let removed = 0;
    for (const key of memoryAssetCache.keys()) {
      memoryAssetCache.delete(key);
      removed++;
      if (removed >= excess) break;
    }
  }

  /**
   * Pembungkus fetch() dengan AbortController timeout ketat agar permintaan gambar AI
   * tidak pernah menggantung tanpa batas waktu.
   */
  async function fetchJsonWithTimeout(url, fetchOpts, timeoutMs) {
    const ms = Number(timeoutMs) || 14000;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(function () {
          try { controller.abort(); } catch (_) {}
        }, ms)
      : null;

    try {
      const opts = Object.assign({}, fetchOpts || {});
      if (controller) opts.signal = controller.signal;
      const res = await fetch(url, opts);
      const json = await res.json().catch(function () { return {}; });
      return { ok: res.ok, status: res.status, json: json };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        const timeoutErr = new Error('Timeout permintaan gambar (' + Math.round(ms / 1000) + ' dtk).');
        timeoutErr.httpStatus = 408;
        throw timeoutErr;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Hash deterministik FNV-1a 32-bit untuk kunci cache cepat tanpa dependensi eksternal.
   */
  function hashKey(str) {
    const s = String(str || '');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'v_' + (h >>> 0).toString(36) + '_' + s.length.toString(36);
  }

  /**
   * Membentuk objek aset visual standar yang dipakai seragam oleh Preview, DOCX & PDF.
   */
  function buildVisualAssetResult(dataUrl, widthPx, heightPx, extra) {
    const o = extra || {};
    const dpiScale = Math.max(1, Number(o.dpiScale) || 2.5);
    const wPx = Math.max(16, Math.round(Number(widthPx) || 320));
    const hPx = Math.max(16, Math.round(Number(heightPx) || 180));
    const cssW = Math.round(wPx / dpiScale);
    const cssH = Math.round(hPx / dpiScale);
    const base64 = String(dataUrl || '').indexOf(',') >= 0
      ? String(dataUrl).split(',')[1]
      : '';

    return Object.assign({
      dataUrl: dataUrl,
      base64: base64,
      widthPx: wPx,
      heightPx: hPx,
      cssWidthPx: cssW,
      cssHeightPx: cssH,
      widthMm: Number((cssW * 0.264583).toFixed(2)),
      heightMm: Number((cssH * 0.264583).toFixed(2)),
      dpiScale: dpiScale,
      kind: o.kind || 'visual',
      title: String(o.title || '').trim(),
      caption: String(o.caption || '').trim()
    }, o);
  }

  /**
   * Memuat skrip eksternal dari daftar CDN mirror secara berurutan dengan timeout.
   */
  function loadScriptFromMirrors(urls, checkFn, label) {
    if (typeof checkFn === 'function' && checkFn()) {
      return Promise.resolve(true);
    }

    const loadOne = function (src) {
      return new Promise(function (resolve, reject) {
        if (U && typeof U.loadExternalScriptOnce === 'function') {
          U.loadExternalScriptOnce(src, 14000).then(resolve).catch(reject);
          return;
        }
        const existing = document.querySelector('script[src="' + src + '"]');
        if (existing && existing.dataset.loaded === '1') {
          resolve();
          return;
        }
        let settled = false;
        const timer = setTimeout(function () {
          if (!settled) {
            settled = true;
            reject(new Error('Timeout memuat ' + src));
          }
        }, 14000);
        const sc = document.createElement('script');
        sc.src = src;
        sc.async = true;
        sc.onload = function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          sc.dataset.loaded = '1';
          resolve();
        };
        sc.onerror = function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try { sc.remove(); } catch (_) {}
          reject(new Error('Gagal memuat ' + src));
        };
        document.head.appendChild(sc);
      });
    };

    return (async function () {
      let lastErr = null;
      for (let i = 0; i < urls.length; i++) {
        try {
          await loadOne(urls[i]);
          if (typeof checkFn !== 'function' || checkFn()) return true;
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr || new Error('Gagal memuat pustaka ' + label + ' dari semua CDN.');
    })();
  }

  /**
   * Memuat MathJax 3 (tex-svg) secara lazy-load agar startup aplikasi tetap instan.
   */
  function ensureMathJaxLoaded() {
    if (window.MathJax && typeof window.MathJax.tex2svg === 'function') {
      return Promise.resolve(window.MathJax);
    }
    if (!mathJaxPromise) {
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
      mathJaxPromise = loadScriptFromMirrors(
        [
          'https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-svg.js',
          'https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.min.js',
          'https://unpkg.com/mathjax@3.2.2/es5/tex-svg.js'
        ],
        function () {
          return Boolean(window.MathJax && (window.MathJax.startup || window.MathJax.tex2svg));
        },
        'MathJax 3'
      ).then(async function () {
        if (window.MathJax && window.MathJax.startup && window.MathJax.startup.promise) {
          await window.MathJax.startup.promise;
        }
        if (!window.MathJax || typeof window.MathJax.tex2svg !== 'function') {
          throw new Error('MathJax tex2svg tidak tersedia setelah dimuat.');
        }
        return window.MathJax;
      }).catch(function (err) {
        mathJaxPromise = null;
        throw err;
      });
    }
    return mathJaxPromise;
  }

  /**
   * Memuat Chart.js v4 secara lazy-load untuk merender blok chart-json.
   */
  function ensureChartJsLoaded() {
    if (typeof window.Chart === 'function') {
      return Promise.resolve(window.Chart);
    }
    if (!chartJsPromise) {
      chartJsPromise = loadScriptFromMirrors(
        [
          'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js',
          'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.3/chart.umd.min.js',
          'https://unpkg.com/chart.js@4.4.3/dist/chart.umd.min.js'
        ],
        function () { return typeof window.Chart === 'function'; },
        'Chart.js 4'
      ).then(function () {
        return window.Chart;
      }).catch(function (err) {
        chartJsPromise = null;
        throw err;
      });
    }
    return chartJsPromise;
  }

  /**
   * Mengonversi satuan dimensi atribut SVG (px, ex, em, pt, mm, cm) ke piksel CSS.
   */
  function parseSvgLengthPx(rawVal, fontSizePx) {
    if (rawVal == null || rawVal === '') return 0;
    const s = String(rawVal).trim();
    const m = s.match(/^(-?\d+(?:\.\d+)?)\s*([a-z%]*)$/i);
    if (!m) return 0;
    const num = parseFloat(m[1]);
    if (!isFinite(num) || num <= 0) return 0;
    const unit = (m[2] || 'px').toLowerCase();
    const fs = Number(fontSizePx) || 16;

    if (unit === 'ex') return num * (fs * 0.52);
    if (unit === 'em') return num * fs;
    if (unit === 'pt') return num * 1.3333;
    if (unit === 'mm') return num * 3.7795;
    if (unit === 'cm') return num * 37.795;
    if (unit === 'in') return num * 96;
    return num;
  }

  /**
   * Mengubah markup SVG XML yang sudah bersih menjadi gambar PNG resolusi tinggi
   * melalui Canvas HTML5 (aman terhadap CORS karena memakai data URL UTF-8).
   */
  function rasterizeSvgToPng(svgString, cssW, cssH, opts) {
    const o = opts || {};
    const scale = Math.max(1.5, Math.min(4, Number(o.scale) || 2.5));
    const padPx = Math.max(0, Number(o.padPx) || 6);
    const bg = o.background != null ? o.background : '#ffffff';
    const wCss = Math.max(24, Math.ceil(Number(cssW) || 320));
    const hCss = Math.max(18, Math.ceil(Number(cssH) || 160));

    return new Promise(function (resolve, reject) {
      const img = new Image();
      let settled = false;
      const timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          reject(new Error('Timeout saat merasterisasi SVG ke PNG.'));
        }
      }, 10000);

      img.onload = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          const outW = Math.max(24, Math.round((wCss + padPx * 2) * scale));
          const outH = Math.max(18, Math.round((hCss + padPx * 2) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          if (bg) {
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, outW, outH);
          }
          ctx.drawImage(
            img,
            Math.round(padPx * scale),
            Math.round(padPx * scale),
            Math.round(wCss * scale),
            Math.round(hCss * scale)
          );
          const pngUrl = canvas.toDataURL('image/png');
          resolve(buildVisualAssetResult(pngUrl, outW, outH, {
            dpiScale: scale,
            kind: o.kind || 'svg',
            title: o.title || '',
            caption: o.caption || ''
          }));
        } catch (drawErr) {
          reject(drawErr);
        }
      };

      img.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('Gambar SVG tidak dapat dimuat ke Canvas.'));
      };

      const encoded = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
      img.src = encoded;
    });
  }

  // ---------------------- 2. MESIN FORMULA MATEMATIKA & FISIKA (LaTeX) ----------------------
  const SUP_MAP = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', 'n': 'ⁿ', 'i': 'ⁱ'
  };
  const SUB_MAP = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
    'a': 'ₐ', 'e': 'ₑ', 'i': 'ᵢ', 'k': 'ₖ', 'm': 'ₘ',
    'n': 'ₙ', 'o': 'ₒ', 'p': 'ₚ', 'r': 'ᵣ', 's': 'ₛ', 't': 'ₜ', 'x': 'ₓ'
  };

  function toScriptChars(str, table, fallbackPrefix) {
    const chars = String(str || '').split('');
    if (chars.length && chars.every(function (ch) { return Boolean(table[ch]); })) {
      return chars.map(function (ch) { return table[ch]; }).join('');
    }
    return fallbackPrefix + '(' + str + ')';
  }

  /**
   * Mengubah ekspresi LaTeX menjadi notasi Unicode akademik yang bersih & mudah dibaca
   * untuk teks sebaris di paragraf, sel tabel, maupun fallback offline.
   */
  function latexToReadableUnicode(tex) {
    let s = String(tex || '').trim();
    if (!s) return '';

    // Tangani \frac bertingkat hingga 3 lapis
    for (let pass = 0; pass < 3; pass++) {
      s = s.replace(/\\(?:d|t)?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '($1)/($2)');
    }
    s = s
      .replace(/\\sqrt\s*\[([^\]]+)\]\s*\{([^{}]+)\}/g, '$1√($2)')
      .replace(/\\sqrt\s*\{([^{}]+)\}/g, '√($1)')
      .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|units)\s*\{([^{}]+)\}/g, '$1')
      .replace(/\\(?:vec|overrightarrow)\s*\{([^{}]+)\}/g, '$1→')
      .replace(/\\(?:bar|overline)\s*\{([^{}]+)\}/g, '$1̄')
      .replace(/\\hat\s*\{([^{}]+)\}/g, '$1̂')
      .replace(/\\left|\\right|\\big|\\Big|\\displaystyle|\\limits/g, '')
      .replace(/\\quad|\\qquad/g, '   ')
      .replace(/\\,|\\;|\\:|\\!/g, ' ')
      .replace(/\\times/g, '×')
      .replace(/\\cdot/g, '·')
      .replace(/\\div/g, '÷')
      .replace(/\\pm/g, '±')
      .replace(/\\mp/g, '∓')
      .replace(/\\leq|\\le/g, '≤')
      .replace(/\\geq|\\ge/g, '≥')
      .replace(/\\neq|\\ne/g, '≠')
      .replace(/\\approx/g, '≈')
      .replace(/\\equiv/g, '≡')
      .replace(/\\propto/g, '∝')
      .replace(/\\infty/g, '∞')
      .replace(/\\sum/g, '∑')
      .replace(/\\prod/g, '∏')
      .replace(/\\int/g, '∫')
      .replace(/\\partial/g, '∂')
      .replace(/\\nabla/g, '∇')
      .replace(/\\angle/g, '∠')
      .replace(/\\perp/g, '⊥')
      .replace(/\\parallel/g, '∥')
      .replace(/\\degree|\\circ/g, '°')
      .replace(/\\rightarrow|\\to/g, '→')
      .replace(/\\leftarrow/g, '←')
      .replace(/\\leftrightarrow/g, '↔')
      .replace(/\\Rightarrow/g, '⇒')
      .replace(/\\Leftrightarrow/g, '⇔')
      .replace(/\\in\b/g, '∈')
      .replace(/\\notin\b/g, '∉')
      .replace(/\\subset\b/g, '⊂')
      .replace(/\\cup\b/g, '∪')
      .replace(/\\cap\b/g, '∩')
      .replace(/\\forall\b/g, '∀')
      .replace(/\\exists\b/g, '∃')
      .replace(/\\alpha\b/g, 'α')
      .replace(/\\beta\b/g, 'β')
      .replace(/\\gamma\b/g, 'γ')
      .replace(/\\Gamma\b/g, 'Γ')
      .replace(/\\delta\b/g, 'δ')
      .replace(/\\Delta\b/g, 'Δ')
      .replace(/\\epsilon|\\varepsilon/g, 'ε')
      .replace(/\\eta\b/g, 'η')
      .replace(/\\theta\b/g, 'θ')
      .replace(/\\Theta\b/g, 'Θ')
      .replace(/\\lambda\b/g, 'λ')
      .replace(/\\mu\b/g, 'μ')
      .replace(/\\pi\b/g, 'π')
      .replace(/\\rho\b/g, 'ρ')
      .replace(/\\sigma\b/g, 'σ')
      .replace(/\\Sigma\b/g, 'Σ')
      .replace(/\\tau\b/g, 'τ')
      .replace(/\\phi|\\varphi/g, 'φ')
      .replace(/\\omega\b/g, 'ω')
      .replace(/\\Omega\b/g, 'Ω')
      .replace(/\\(sin|cos|tan|cot|sec|csc|log|ln|lim|max|min)\b/g, '$1')
      .replace(/\\\\/g, ' ; ')
      .replace(/\^\{([^{}]+)\}/g, function (_m, g1) { return toScriptChars(g1, SUP_MAP, '^'); })
      .replace(/\^([0-9+\-ni])/g, function (_m, g1) { return SUP_MAP[g1] || ('^' + g1); })
      .replace(/_\{([^{}]+)\}/g, function (_m, g1) { return toScriptChars(g1, SUB_MAP, '_'); })
      .replace(/_([0-9a-zA-Z])/g, function (_m, g1) { return SUB_MAP[g1] || ('_' + g1); })
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return s;
  }

  /**
   * Fallback mandiri merender formula LaTeX ke Canvas PNG apabila CDN MathJax offline.
   */
  function renderLatexFallbackCanvas(tex, opts) {
    const o = opts || {};
    const readable = latexToReadableUnicode(tex);
    const scale = 2.5;
    const fontPx = Math.round((Number(o.fontSizePx) || 19) * scale);
    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    mCtx.font = 'italic ' + fontPx + 'px "Cambria Math", Georgia, "Times New Roman", serif';

    const rawLines = readable.split(/\s*;\s*|\n/).filter(Boolean);
    const lines = rawLines.length ? rawLines : [readable || String(tex || '')];
    let maxW = 120;
    lines.forEach(function (ln) {
      maxW = Math.max(maxW, Math.ceil(mCtx.measureText(ln).width));
    });

    const padX = Math.round(24 * scale);
    const padY = Math.round(14 * scale);
    const lineH = Math.round(fontPx * 1.45);
    const outW = Math.min(1800, Math.max(220, maxW + padX * 2));
    const outH = Math.max(72, lines.length * lineH + padY * 2);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = o.background || '#ffffff';
    ctx.fillRect(0, 0, outW, outH);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'italic ' + fontPx + 'px "Cambria Math", Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    lines.forEach(function (ln, idx) {
      const y = padY + lineH * (idx + 0.5);
      ctx.fillText(ln, outW / 2, y, outW - padX);
    });

    return buildVisualAssetResult(canvas.toDataURL('image/png'), outW, outH, {
      dpiScale: scale,
      kind: 'math-block',
      fallback: true
    });
  }

  /**
   * Merender blok formula LaTeX ($$...$$) menjadi PNG 300 DPI tajam via MathJax 3.
   */
  async function renderLatexToPng(tex, opts) {
    const o = opts || {};
    const cleanTex = String(tex || '').trim();
    if (!cleanTex) {
      throw new Error('Ekspresi LaTeX kosong.');
    }

    const displayMode = o.displayMode !== false;
    const fontSizePx = Number(o.fontSizePx) || 19;
    const cacheId = hashKey('math|' + (displayMode ? 'D|' : 'I|') + fontSizePx + '|' + cleanTex);
    if (memoryAssetCache.has(cacheId)) {
      return memoryAssetCache.get(cacheId);
    }

    try {
      const MJ = await ensureMathJaxLoaded();
      const wrapper = MJ.tex2svg(cleanTex, {
        display: displayMode,
        em: fontSizePx,
        ex: fontSizePx * 0.52,
        containerWidth: 680
      });
      const svgEl = wrapper && wrapper.querySelector ? wrapper.querySelector('svg') : null;
      if (!svgEl) {
        throw new Error('MathJax tidak menghasilkan elemen SVG.');
      }

      const clone = svgEl.cloneNode(true);
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('style', 'color:#0f172a;background:transparent;');

      let wPx = parseSvgLengthPx(clone.getAttribute('width'), fontSizePx);
      let hPx = parseSvgLengthPx(clone.getAttribute('height'), fontSizePx);
      const vbAttr = clone.getAttribute('viewBox');
      if ((!wPx || !hPx) && vbAttr) {
        const vb = vbAttr.trim().split(/[\s,]+/).map(Number);
        if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
          wPx = wPx || (vb[2] / 52);
          hPx = hPx || (vb[3] / 52);
        }
      }
      wPx = Math.min(720, Math.max(28, Math.ceil(wPx || 180)));
      hPx = Math.min(340, Math.max(22, Math.ceil(hPx || 44)));

      clone.setAttribute('width', wPx + 'px');
      clone.setAttribute('height', hPx + 'px');

      const svgStr = new XMLSerializer().serializeToString(clone);
      const asset = await rasterizeSvgToPng(svgStr, wPx, hPx, {
        scale: 3.0,
        padPx: 8,
        background: o.background || '#ffffff',
        kind: 'math-block'
      });

      memoryAssetCache.set(cacheId, asset);
      return asset;
    } catch (err) {
      console.warn('[VisualEngine] MathJax fallback ke Canvas Unicode:', err);
      const fb = renderLatexFallbackCanvas(cleanTex, o);
      memoryAssetCache.set(cacheId, fb);
      return fb;
    }
  }

  // ---------------------- 3. MESIN GRAFIK DATA (chart-json -> Chart.js / Fallback Canvas) ----------------------
  function parseChartJsonSpec(rawText) {
    if (rawText && typeof rawText === 'object') return normalizeChartSpecObject(rawText);

    let cleaned = String(rawText || '')
      .replace(/^\s*\x60\x60\x60(?:chart-json|chartjs|chart|json)?\s*/i, '')
      .replace(/\s*\x60\x60\x60\s*$/i, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:\\])\/\/[^\r\n]*/g, '$1')
      .trim();

    // Ambil blok objek JSON utama { ... } jika ada catatan teks di luar kurung kurawal
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
    cleaned = cleaned.replace(/,\s*([}\]])/g, '$1').trim();

    let parsed = null;
    try {
      parsed = JSON.parse(cleaned);
    } catch (_) {
      // Pemulihan ringan bila AI memakai kutip tunggal pada kunci/string JSON
      const singleFixed = cleaned
        .replace(/([{,]\s*)'([^']+)'\s*:/g, '$1"$2":')
        .replace(/:\s*'([^']*)'(\s*[,}\]])/g, ': "$1"$2');
      parsed = JSON.parse(singleFixed);
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Format JSON grafik tidak valid.');
    }
    return normalizeChartSpecObject(parsed);
  }

  /**
   * Menormalisasi baik format ringkas ({ type, title, labels, datasets })
   * maupun format native Chart.js v4 ({ type, data: { labels, datasets }, options: { ... } }).
   */
  function normalizeChartSpecObject(parsed) {
    const allowedTypes = ['line', 'bar', 'pie', 'doughnut', 'scatter', 'radar'];
    const rawType = String(parsed.type || 'line').toLowerCase();
    const chartType = allowedTypes.includes(rawType) ? rawType : 'line';

    const nestedData = (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data))
      ? parsed.data
      : null;
    const nestedOpts = (parsed.options && typeof parsed.options === 'object') ? parsed.options : {};
    const nestedPlugins = (nestedOpts.plugins && typeof nestedOpts.plugins === 'object') ? nestedOpts.plugins : {};
    const nestedScales = (nestedOpts.scales && typeof nestedOpts.scales === 'object') ? nestedOpts.scales : {};

    const rawLabels = Array.isArray(parsed.labels)
      ? parsed.labels
      : (nestedData && Array.isArray(nestedData.labels) ? nestedData.labels : []);
    let labels = rawLabels.map(String);

    let datasets = Array.isArray(parsed.datasets)
      ? parsed.datasets
      : (nestedData && Array.isArray(nestedData.datasets) ? nestedData.datasets : []);
    if (!datasets.length && Array.isArray(parsed.data)) {
      datasets = [{ label: parsed.seriesLabel || parsed.title || 'Data', data: parsed.data }];
    }

    const coerceDatum = function (v) {
      if (v == null) return null;
      if (typeof v === 'number') return isFinite(v) ? v : null;
      if (typeof v === 'object') {
        const x = Number(String(v.x != null ? v.x : 0).replace(',', '.'));
        const y = Number(String(v.y != null ? v.y : 0).replace(',', '.'));
        return { x: isFinite(x) ? x : 0, y: isFinite(y) ? y : 0 };
      }
      const numMatch = String(v).replace(',', '.').match(/-?\d+(?:\.\d+)?/);
      return numMatch ? Number(numMatch[0]) : 0;
    };

    const normDatasets = datasets.map(function (ds, idx) {
      const pal = CHART_PALETTE[idx % CHART_PALETTE.length];
      const isPie = chartType === 'pie' || chartType === 'doughnut';
      const dataArr = Array.isArray(ds.data) ? ds.data.map(coerceDatum) : [];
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

    if (!labels.length && normDatasets.length && chartType !== 'scatter') {
      labels = normDatasets[0].data.map(function (_v, idx) { return String(idx + 1); });
    }

    const titleFromOpts = nestedPlugins.title && typeof nestedPlugins.title.text === 'string'
      ? nestedPlugins.title.text
      : '';
    const xFromOpts = nestedScales.x && nestedScales.x.title && nestedScales.x.title.text
      ? nestedScales.x.title.text
      : '';
    const yFromOpts = nestedScales.y && nestedScales.y.title && nestedScales.y.title.text
      ? nestedScales.y.title.text
      : '';

    const title = String(parsed.title || titleFromOpts || '').trim();
    return {
      type: chartType,
      title: title,
      caption: String(parsed.caption || title || '').trim(),
      xLabel: String(parsed.xLabel || parsed.xAxis || xFromOpts || '').trim(),
      yLabel: String(parsed.yLabel || parsed.yAxis || yFromOpts || '').trim(),
      labels: labels,
      datasets: normDatasets,
      beginAtZero: parsed.beginAtZero !== false
    };
  }

  /**
   * Fallback mandiri menggambar grafik garis/batang/lingkaran langsung di Canvas HTML5
   * apabila CDN Chart.js sedang offline atau diblokir jaringan sekolah.
   */
  function renderChartFallbackCanvas(spec, widthPx, heightPx) {
    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, widthPx, heightPx);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, widthPx - 2, heightPx - 2);

    if (spec.title) {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(spec.title.slice(0, 68), widthPx / 2, 38);
    }

    // Mode Pie / Doughnut mandiri
    if (spec.type === 'pie' || spec.type === 'doughnut') {
      const ds0 = (spec.datasets && spec.datasets[0]) || { data: [] };
      const vals = (ds0.data || []).map(function (v) { return Math.max(0, Number(v) || 0); });
      const sum = vals.reduce(function (a, b) { return a + b; }, 0) || 1;
      const cx = widthPx * 0.36;
      const cy = heightPx * 0.54;
      const radius = Math.min(widthPx * 0.25, heightPx * 0.34);
      let startAng = -Math.PI / 2;

      vals.forEach(function (v, idx) {
        const slice = (v / sum) * Math.PI * 2;
        const col = CHART_PALETTE[idx % CHART_PALETTE.length].border;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, startAng, startAng + slice);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
        startAng += slice;
      });

      if (spec.type === 'doughnut') {
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.48, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }

      // Legenda kanan
      const legX = widthPx * 0.65;
      let legY = 110;
      ctx.textAlign = 'left';
      ctx.font = '15px Inter, Arial, sans-serif';
      vals.forEach(function (v, idx) {
        const col = CHART_PALETTE[idx % CHART_PALETTE.length].border;
        const lbl = (spec.labels && spec.labels[idx]) ? spec.labels[idx] : ('Kategori ' + (idx + 1));
        const pct = Math.round((v / sum) * 100);
        ctx.fillStyle = col;
        ctx.fillRect(legX, legY - 12, 16, 16);
        ctx.fillStyle = '#1e293b';
        ctx.fillText(String(lbl).slice(0, 24) + ' (' + v + ' • ' + pct + '%)', legX + 24, legY + 1);
        legY += 30;
      });

      return buildVisualAssetResult(canvas.toDataURL('image/png'), widthPx, heightPx, {
        dpiScale: 2.2,
        kind: 'chart',
        title: spec.title,
        caption: spec.caption,
        fallback: true
      });
    }

    const pad = { top: 76, right: 44, bottom: 78, left: 86 };
    const plotW = widthPx - pad.left - pad.right;
    const plotH = heightPx - pad.top - pad.bottom;

    const numericVals = [];
    (spec.datasets || []).forEach(function (ds) {
      (ds.data || []).forEach(function (v) {
        const n = typeof v === 'object' && v ? Number(v.y) : Number(v);
        if (isFinite(n)) numericVals.push(n);
      });
    });
    const maxV = Math.max(1, Math.max.apply(null, numericVals.length ? numericVals : [10]));
    const minV = spec.beginAtZero
      ? Math.min(0, Math.min.apply(null, numericVals.length ? numericVals : [0]))
      : Math.min.apply(null, numericVals.length ? numericVals : [0]);
    const spanV = Math.max(0.001, maxV - minV);

    // Garis kisi horizontal & skala Y
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.fillStyle = '#475569';
    ctx.font = '14px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    for (let g = 0; g <= 5; g++) {
      const val = minV + (spanV * g) / 5;
      const gy = pad.top + plotH - (plotH * g) / 5;
      ctx.beginPath();
      ctx.moveTo(pad.left, gy);
      ctx.lineTo(pad.left + plotW, gy);
      ctx.stroke();
      ctx.fillText(Number(val.toFixed(1)).toString(), pad.left - 10, gy + 5);
    }

    // Sumbu X dan Y
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.stroke();

    const labels = spec.labels || [];
    const nPts = Math.max(1, labels.length);
    const stepX = nPts > 1 ? (plotW / (spec.type === 'bar' ? nPts : (nPts - 1))) : plotW;

    // Label sumbu X
    ctx.fillStyle = '#334155';
    ctx.font = '14px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    labels.forEach(function (lbl, idx) {
      const lx = spec.type === 'bar' ? (pad.left + stepX * (idx + 0.5)) : (pad.left + stepX * idx);
      ctx.fillText(String(lbl).slice(0, 14), lx, pad.top + plotH + 24);
    });

    // Gambar seri data
    const dsCount = Math.max(1, (spec.datasets || []).length);
    (spec.datasets || []).forEach(function (ds, dIdx) {
      const pal = CHART_PALETTE[dIdx % CHART_PALETTE.length];
      const strokeCol = typeof ds.borderColor === 'string' ? ds.borderColor : pal.border;
      ctx.strokeStyle = strokeCol;
      ctx.fillStyle = strokeCol;
      ctx.lineWidth = 3;

      if (spec.type === 'bar') {
        const groupW = stepX * 0.72;
        const barW = Math.max(10, groupW / dsCount - 4);
        (ds.data || []).forEach(function (v, idx) {
          const num = typeof v === 'object' && v ? Number(v.y) : Number(v);
          const norm = ((isFinite(num) ? num : 0) - minV) / spanV;
          const bh = Math.max(2, norm * plotH);
          const bx = pad.left + idx * stepX + (stepX - groupW) / 2 + dIdx * (barW + 4);
          const by = pad.top + plotH - bh;
          ctx.fillRect(bx, by, barW, bh);
        });
      } else {
        ctx.beginPath();
        (ds.data || []).forEach(function (v, idx) {
          const num = typeof v === 'object' && v ? Number(v.y) : Number(v);
          const px = pad.left + idx * stepX;
          const py = pad.top + plotH - (((isFinite(num) ? num : 0) - minV) / spanV) * plotH;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        (ds.data || []).forEach(function (v, idx) {
          const num = typeof v === 'object' && v ? Number(v.y) : Number(v);
          const px = pad.left + idx * stepX;
          const py = pad.top + plotH - (((isFinite(num) ? num : 0) - minV) / spanV) * plotH;
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    });

    // Label judul sumbu X & Y
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 16px Inter, Arial, sans-serif';
    if (spec.xLabel) {
      ctx.textAlign = 'center';
      ctx.fillText(spec.xLabel, pad.left + plotW / 2, heightPx - 18);
    }
    if (spec.yLabel) {
      ctx.save();
      ctx.translate(26, pad.top + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.fillText(spec.yLabel, 0, 0);
      ctx.restore();
    }

    return buildVisualAssetResult(canvas.toDataURL('image/png'), widthPx, heightPx, {
      dpiScale: 2.2,
      kind: 'chart',
      title: spec.title,
      caption: spec.caption,
      fallback: true
    });
  }

  /**
   * Merender spesifikasi grafik `chart-json` menjadi PNG tajam via Chart.js v4
   * (dengan fallback otomatis ke Canvas HTML5 apabila CDN tidak terjangkau).
   */
  async function renderChartJsonToPng(rawSpec, opts) {
    const o = opts || {};
    const keyStr = typeof rawSpec === 'string' ? rawSpec : JSON.stringify(rawSpec);
    const cacheId = hashKey('chart|' + keyStr);
    if (memoryAssetCache.has(cacheId)) {
      return memoryAssetCache.get(cacheId);
    }

    const spec = parseChartJsonSpec(rawSpec);
    const widthPx = Number(o.widthPx) || 1080;
    const heightPx = Number(o.heightPx) || 560;

    let ChartCtor = null;
    try {
      ChartCtor = await ensureChartJsLoaded();
    } catch (cdnErr) {
      console.warn('[VisualEngine] CDN Chart.js tidak terjangkau, memakai fallback Canvas:', cdnErr);
      const fbAsset = renderChartFallbackCanvas(spec, widthPx, heightPx);
      memoryAssetCache.set(cacheId, fbAsset);
      return fbAsset;
    }

    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');

    const whiteBgPlugin = {
      id: 'adminguruWhiteBg',
      beforeDraw: function (chart) {
        const c = chart.ctx;
        c.save();
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, chart.width, chart.height);
        c.restore();
      }
    };

    const isRadial = spec.type === 'pie' || spec.type === 'doughnut' || spec.type === 'radar';
    const scalesConfig = isRadial ? {} : {
      x: {
        title: {
          display: Boolean(spec.xLabel),
          text: spec.xLabel,
          color: '#1e293b',
          font: { size: 16, weight: 'bold', family: 'Inter, Arial, sans-serif' }
        },
        ticks: {
          color: '#334155',
          font: { size: 14, family: 'Inter, Arial, sans-serif' }
        },
        grid: { color: '#e2e8f0' }
      },
      y: {
        beginAtZero: spec.beginAtZero,
        title: {
          display: Boolean(spec.yLabel),
          text: spec.yLabel,
          color: '#1e293b',
          font: { size: 16, weight: 'bold', family: 'Inter, Arial, sans-serif' }
        },
        ticks: {
          color: '#334155',
          font: { size: 14, family: 'Inter, Arial, sans-serif' }
        },
        grid: { color: '#e2e8f0' }
      }
    };

    let chartInstance = null;
    try {
      chartInstance = new ChartCtor(ctx, {
        type: spec.type,
        data: {
          labels: spec.labels,
          datasets: spec.datasets
        },
        options: {
          responsive: false,
          animation: false,
          devicePixelRatio: 1,
          layout: { padding: { top: 18, right: 26, bottom: 18, left: 20 } },
          plugins: {
            title: {
              display: Boolean(spec.title),
              text: spec.title,
              color: '#0f172a',
              font: { size: 21, weight: 'bold', family: 'Inter, Arial, sans-serif' },
              padding: { bottom: 14 }
            },
            legend: {
              display: spec.datasets.length > 1 || spec.type === 'pie' || spec.type === 'doughnut',
              position: 'bottom',
              labels: {
                color: '#1e293b',
                font: { size: 14, family: 'Inter, Arial, sans-serif' },
                padding: 16
              }
            }
          },
          scales: scalesConfig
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
    } catch (chartErr) {
      console.warn('[VisualEngine] Chart.js gagal merender, memakai fallback Canvas:', chartErr);
      const fbAsset = renderChartFallbackCanvas(spec, widthPx, heightPx);
      memoryAssetCache.set(cacheId, fbAsset);
      return fbAsset;
    } finally {
      if (chartInstance && typeof chartInstance.destroy === 'function') {
        chartInstance.destroy();
      }
    }
  }

  // ---------------------- 4. DIAGRAM VEKTOR (`svg-diagram` -> PNG AMAN + AUTO-REPAIR XML) ----------------------
  function sanitizeSvgMarkup(rawSvg) {
    let text = String(rawSvg || '')
      .replace(/^\s*\x60\x60\x60(?:svg-diagram|diagram-svg|svg|xml|html)?\s*/i, '')
      .replace(/\s*\x60\x60\x60\s*$/i, '')
      .trim();
    let caption = '';

    const capMatch = text.match(/<!--\s*(?:caption|judul)\s*:\s*([^-->]+?)-->/i);
    if (capMatch) caption = capMatch[1].trim();

    const startIdx = text.search(/<svg[\s>]/i);
    if (startIdx < 0) {
      throw new Error('Blok svg-diagram tidak berisi tag <svg> yang valid.');
    }
    const endIdx = text.search(/<\/svg>/i);
    text = endIdx >= 0 ? text.slice(startIdx, endIdx + 6) : (text.slice(startIdx) + '</svg>');

    // Sanitasi keamanan ketat + auto-escape karakter '&' mentah (penyebab utama parsererror XML)
    text = text
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/<(?:iframe|object|embed|audio|video)[\s\S]*?<\/(?:iframe|object|embed|audio|video)>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(?:xlink:)?href\s*=\s*(?:"(?:javascript:|https?:|\/\/)[^"]*"|'(?:javascript:|https?:|\/\/)[^']*')/gi, '')
      .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');

    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(text, 'image/svg+xml');
    const parseErr = xmlDoc.querySelector('parsererror');
    let svgEl = xmlDoc.documentElement;

    // Fallback pemulihan: jika XML ketat masih gagal (mis. atribut tak berpetik / tag belum tertutup),
    // parse melalui parser HTML toleran lalu serialisasikan ulang menjadi XML SVG valid
    if (parseErr || !svgEl || svgEl.nodeName.toLowerCase() !== 'svg') {
      const htmlDoc = parser.parseFromString(text, 'text/html');
      const recoveredSvg = htmlDoc ? htmlDoc.querySelector('svg') : null;
      if (!recoveredSvg) {
        throw new Error('Sintaks XML pada svg-diagram tidak dapat dipulihkan.');
      }
      svgEl = recoveredSvg;
    }

    if (!svgEl.getAttribute('xmlns')) {
      svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }

    let w = parseSvgLengthPx(svgEl.getAttribute('width'), 16);
    let h = parseSvgLengthPx(svgEl.getAttribute('height'), 16);
    const vbAttr = svgEl.getAttribute('viewBox') || svgEl.getAttribute('viewbox');
    if (vbAttr) {
      svgEl.setAttribute('viewBox', vbAttr);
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

    try {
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
    } catch (err) {
      console.warn('[VisualEngine] Fallback kartu diagram digunakan:', err);
      const capMatch = String(rawSvg || '').match(/<!--\s*(?:caption|judul)\s*:\s*([^-->]+?)-->/i);
      const fallbackAsset = buildImagePlaceholderAsset({
        prompt: capMatch ? capMatch[1].trim() : 'Diagram skematis pendukung pembelajaran',
        caption: capMatch ? capMatch[1].trim() : 'Diagram Konsep Pembelajaran',
        style: 'diagram skematis'
      });
      fallbackAsset.kind = 'svg-diagram-fallback';
      memoryAssetCache.set(cacheId, fallbackAsset);
      return fallbackAsset;
    }
  }

  // ---------------------- 5. GENERATOR ILUSTRASI AI ON-DEMAND & HYBRID POOL ----------------------
  function parseImagePromptSpec(rawText) {
    if (rawText && typeof rawText === 'object') {
      return {
        prompt: String(rawText.prompt || '').trim(),
        caption: String(rawText.caption || rawText.title || '').trim(),
        style: String(rawText.style || 'ilustrasi buku pelajaran modern, bersih, ramah siswa, latar terang').trim(),
        aspect: String(rawText.aspect || '16:9').trim()
      };
    }

    const cleaned = String(rawText || '')
      .replace(/^\s*\x60\x60\x60(?:image-prompt|img-prompt|illustration-prompt|json)?\s*/i, '')
      .replace(/\s*\x60\x60\x60\s*$/i, '')
      .trim();

    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const jsonStr = cleaned.slice(firstBrace, lastBrace + 1).replace(/,\s*([}\]])/g, '$1');
        const obj = JSON.parse(jsonStr);
        return {
          prompt: String(obj.prompt || obj.description || '').trim(),
          caption: String(obj.caption || obj.judul || obj.title || '').trim(),
          style: String(obj.style || 'ilustrasi buku pelajaran modern, bersih, ramah siswa, latar terang').trim(),
          aspect: String(obj.aspect || '16:9').trim()
        };
      } catch (_) {}
    }

    // Fallback parsing berbasis baris "prompt: ..." / "caption: ..."
    const pMatch = cleaned.match(/(?:^|\n)\s*prompt\s*:\s*(.+)/i);
    const cMatch = cleaned.match(/(?:^|\n)\s*(?:caption|judul|keterangan)\s*:\s*(.+)/i);
    const sMatch = cleaned.match(/(?:^|\n)\s*style\s*:\s*(.+)/i);
    const aMatch = cleaned.match(/(?:^|\n)\s*aspect\s*:\s*(.+)/i);

    return {
      prompt: (pMatch ? pMatch[1] : cleaned).trim(),
      caption: cMatch ? cMatch[1].trim() : '',
      style: sMatch ? sMatch[1].trim() : 'ilustrasi buku pelajaran modern, bersih, ramah siswa, latar terang',
      aspect: aMatch ? aMatch[1].trim() : '16:9'
    };
  }

  function loadPersistentImageCache() {
    if (persistentImgCache) return persistentImgCache;
    try {
      const raw = localStorage.getItem(IMG_CACHE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      persistentImgCache = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) {
      persistentImgCache = {};
    }
    return persistentImgCache;
  }

  function savePersistentImageCache() {
    if (!persistentImgCache) return;
    try {
      const keys = Object.keys(persistentImgCache);
      if (keys.length > MAX_PERSISTENT_IMAGES) {
        keys.sort(function (a, b) {
          return (persistentImgCache[a].savedAt || 0) - (persistentImgCache[b].savedAt || 0);
        });
        while (keys.length > MAX_PERSISTENT_IMAGES) {
          const oldest = keys.shift();
          delete persistentImgCache[oldest];
        }
      }
      localStorage.setItem(IMG_CACHE_STORAGE_KEY, JSON.stringify(persistentImgCache));
    } catch (_) {
      // Abaikan bila localStorage hampir penuh (tetap aman tersimpan di memoryAssetCache)
    }
  }

  function getIllustrationCacheKey(rawSpec) {
    const spec = parseImagePromptSpec(rawSpec);
    return hashKey('aiimg|' + spec.prompt.toLowerCase() + '|' + spec.style.toLowerCase() + '|' + spec.aspect);
  }

  function getCachedIllustration(rawSpec) {
    const key = getIllustrationCacheKey(rawSpec);
    if (memoryAssetCache.has(key)) return memoryAssetCache.get(key);
    const store = loadPersistentImageCache();
    if (store[key] && store[key].dataUrl) {
      const entry = store[key];
      const asset = buildVisualAssetResult(entry.dataUrl, entry.widthPx, entry.heightPx, {
        dpiScale: entry.dpiScale || 2.0,
        kind: 'ai-image',
        caption: entry.caption || parseImagePromptSpec(rawSpec).caption,
        provider: entry.provider || '',
        model: entry.model || ''
      });
      memoryAssetCache.set(key, asset);
      return asset;
    }
    return null;
  }

  function storeCachedIllustration(rawSpec, asset) {
    const key = getIllustrationCacheKey(rawSpec);
    memoryAssetCache.set(key, asset);
    pruneMemoryAssetCache();
    // Batalkan memo inspektor agar jumlah gambar ter-cache langsung terbarui
    lastInspectHash = '';
    lastInspectResult = null;
    const store = loadPersistentImageCache();
    store[key] = {
      dataUrl: asset.dataUrl,
      widthPx: asset.widthPx,
      heightPx: asset.heightPx,
      dpiScale: asset.dpiScale || 2.0,
      caption: asset.caption || '',
      provider: asset.provider || '',
      model: asset.model || '',
      savedAt: Date.now()
    };
    savePersistentImageCache();
  }

  /**
   * Mengompresi & menormalisasi gambar hasil API (data URL atau HTTP URL) ke JPEG/PNG
   * berdimensi proporsional (maks 1120px) agar ringan di DOCX, PDF, dan cache browser.
   */
  function normalizeGeneratedImageAsset(srcUrl, metaExtra) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let settled = false;
      const timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          reject(new Error('Timeout memuat gambar hasil AI.'));
        }
      }, 15000);

      img.onload = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          const maxDim = 1120;
          let w = img.naturalWidth || img.width || 960;
          let h = img.naturalHeight || img.height || 540;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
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
          const jpgUrl = canvas.toDataURL('image/jpeg', 0.88);
          resolve(buildVisualAssetResult(jpgUrl, w, h, Object.assign({
            dpiScale: 2.0,
            kind: 'ai-image'
          }, metaExtra || {})));
        } catch (err) {
          if (String(srcUrl || '').startsWith('data:image/')) {
            resolve(buildVisualAssetResult(srcUrl, img.naturalWidth || 960, img.naturalHeight || 540, Object.assign({
              dpiScale: 2.0,
              kind: 'ai-image'
            }, metaExtra || {})));
          } else {
            reject(err);
          }
        }
      };

      img.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('Gambar hasil AI tidak dapat dibaca browser.'));
      };
      img.src = srcUrl;
    });
  }

  /**
   * Mengambil daftar API Key yang mendukung pembuatan gambar (Gemini & OpenAI)
   * dari Hybrid Pool aktif (Pribadi Guru + Pool Bersama Sekolah dari Admin).
   */
  function getImageCapableKeys() {
    let pool = [];
    if (AG.gemini && typeof AG.gemini.getEffectiveKeyPool === 'function') {
      pool = AG.gemini.getEffectiveKeyPool({ onlyUsable: true }).keys || [];
    } else if (state.currentUser && Array.isArray(state.currentUser.apiKeys)) {
      pool = state.currentUser.apiKeys.filter(function (k) {
        return k && k.status !== 'invalid' && k.status !== 'quota_empty';
      });
    }
    return pool.filter(function (k) {
      const p = String(k.provider || 'gemini').toLowerCase();
      return (p === 'gemini' || p === 'openai') && String(k.key || '').trim().length >= 15;
    });
  }

  async function generateViaGeminiImageApi(keyObj, fullPrompt, aspect) {
    const cleanKey = (AG.gemini && AG.gemini.sanitizeApiKey)
      ? AG.gemini.sanitizeApiKey(keyObj.key)
      : String(keyObj.key || '').trim();

    // Batasi maksimal 2 model tercepat (1 Flash Image + 1 Imagen 4) dengan timeout 14 detik
    // dan fail-fast pada 401/403/429 agar ekspor tidak pernah terasa hang
    const flashImgModels = ['gemini-2.5-flash-image'];
    let lastErr = null;

    for (let i = 0; i < flashImgModels.length; i++) {
      const model = flashImgModels[i];
      try {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(cleanKey);
        const res = await fetchJsonWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Buatkan 1 ilustrasi edukatif: ' + fullPrompt }] }],
            generationConfig: {
              responseModalities: ['IMAGE', 'TEXT']
            }
          })
        }, 14000);

        if (!res.ok) {
          const apiErr = new Error((res.json.error && res.json.error.message) || ('HTTP ' + res.status));
          apiErr.httpStatus = res.status;
          throw apiErr;
        }

        const parts = (res.json.candidates && res.json.candidates[0] && res.json.candidates[0].content && res.json.candidates[0].content.parts) || [];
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
        // Langsung hentikan percobaan pada key ini bila invalid (401/403) atau limit kuota (429)
        if (err && (err.httpStatus === 401 || err.httpStatus === 403 || err.httpStatus === 429)) {
          throw err;
        }
      }
    }

    const imagenModels = ['imagen-4.0-fast-generate-001'];
    const safeAspect = ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(aspect) ? aspect : '16:9';
    for (let j = 0; j < imagenModels.length; j++) {
      const imModel = imagenModels[j];
      try {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(imModel) + ':predict?key=' + encodeURIComponent(cleanKey);
        const res = await fetchJsonWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instances: [{ prompt: fullPrompt }],
            parameters: { sampleCount: 1, aspectRatio: safeAspect }
          })
        }, 14000);

        if (!res.ok) {
          const imErr = new Error((res.json.error && res.json.error.message) || ('HTTP ' + res.status));
          imErr.httpStatus = res.status;
          throw imErr;
        }
        const pred = res.json.predictions && res.json.predictions[0];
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
        if (err && (err.httpStatus === 401 || err.httpStatus === 403 || err.httpStatus === 429)) {
          throw err;
        }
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
    // Maksimal 2 percobaan dengan timeout 18 detik & fail-fast pada error auth/kuota
    const attempts = [
      { model: 'gpt-image-1-mini', size: size1, extra: { quality: 'medium' } },
      { model: 'dall-e-3', size: sizeDalle, extra: { response_format: 'b64_json', quality: 'standard' } }
    ];

    let lastErr = null;
    for (let i = 0; i < attempts.length; i++) {
      const a = attempts[i];
      try {
        const res = await fetchJsonWithTimeout(url, {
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
        }, 18000);

        if (!res.ok) {
          const oaiErr = new Error((res.json.error && res.json.error.message) || ('HTTP ' + res.status));
          oaiErr.httpStatus = res.status;
          throw oaiErr;
        }
        const item = res.json.data && res.json.data[0];
        if (item && item.b64_json) {
          return {
            dataUrl: 'data:image/png;base64,' + item.b64_json,
            provider: 'OpenAI',
            model: a.model
          };
        }
        if (item && item.url) {
          return {
            dataUrl: item.url,
            provider: 'OpenAI',
            model: a.model
          };
        }
      } catch (err) {
        lastErr = err;
        if (err && (err.httpStatus === 401 || err.httpStatus === 402 || err.httpStatus === 403 || err.httpStatus === 429)) {
          throw err;
        }
      }
    }
    throw lastErr || new Error('Gagal menghasilkan gambar melalui OpenAI Images API.');
  }

  /**
   * Menghasilkan 1 ilustrasi edukatif AI (atau langsung mengambil dari cache bila sudah pernah dibuat).
   */
  async function generateAiIllustration(rawSpec) {
    const spec = parseImagePromptSpec(rawSpec);
    if (!spec.prompt) {
      throw new Error('Deskripsi prompt ilustrasi kosong.');
    }

    const cached = getCachedIllustration(spec);
    if (cached) return cached;

    const keys = getImageCapableKeys();
    if (!keys.length) {
      throw new Error('Membutuhkan minimal 1 API Key Google Gemini atau OpenAI (Pribadi / Pool Sekolah) untuk merender ilustrasi AI.');
    }

    const fullPrompt = spec.prompt +
      (spec.style ? ('. Gaya visual: ' + spec.style) : '') +
      '. Ramah pendidikan sekolah, bersih, tajam, tanpa teks panjang bertumpuk, tanpa watermark.';

    let lastErr = null;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      try {
        const rawRes = k.provider === 'openai'
          ? await generateViaOpenAIImageApi(k, fullPrompt, spec.aspect)
          : await generateViaGeminiImageApi(k, fullPrompt, spec.aspect);

        const asset = await normalizeGeneratedImageAsset(rawRes.dataUrl, {
          caption: spec.caption,
          provider: rawRes.provider,
          model: rawRes.model
        });

        k.hits = (k.hits || 0) + 1;
        if (k.scope === 'shared' && S && typeof S.recordTeacherSharedKeyUsage === 'function' && state.currentUser) {
          S.recordTeacherSharedKeyUsage(state.currentUser.id);
        }
        if (S && typeof S.saveLocalDB === 'function') S.saveLocalDB();

        storeCachedIllustration(spec, asset);
        return asset;
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr || new Error('Seluruh API Key gagal menghasilkan ilustrasi AI.');
  }

  /**
   * Merender seluruh blok image-prompt yang belum ada di cache pada 1 dokumen Markdown.
   */
  async function renderAllPendingAiImagesInMarkdown(rawMd, onProgress) {
    const info = inspectVisualElementsInMarkdown(rawMd);
    const pending = (info.images || []).filter(function (item) { return !item.cached; });
    const summary = {
      total: info.imagePrompts,
      generated: 0,
      skipped: info.cachedImages,
      failed: []
    };

    for (let i = 0; i < pending.length; i++) {
      const item = pending[i];
      const label = (item.spec && (item.spec.caption || item.spec.prompt))
        ? String(item.spec.caption || item.spec.prompt).slice(0, 60)
        : ('Ilustrasi #' + (i + 1));

      if (typeof onProgress === 'function') {
        onProgress(i + 1, pending.length, label);
      }
      try {
        await generateAiIllustration(item.spec);
        summary.generated++;
      } catch (err) {
        summary.failed.push({
          label: label,
          error: (err && err.message) ? err.message : String(err)
        });
      }
    }

    return summary;
  }

  /**
   * Membangun Kartu Visual Edukatif bergaya buku pelajaran (rapi & layak cetak)
   * apabila ilustrasi AI belum di-render atau pengguna memakai provider teks saja (Groq/Claude).
   */
  function buildImagePlaceholderAsset(rawSpec) {
    const spec = parseImagePromptSpec(rawSpec);
    const w = 880;
    const h = 290;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Latar kartu akademik bersih
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, '#f8fafc');
    bgGrad.addColorStop(1, '#eef2ff');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Garis bingkai rapi & pita aksen kiri
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = '#3730a3';
    ctx.fillRect(2, 2, 10, h - 4);

    // Panel ikon vektor di sisi kiri
    const iconBoxX = 36;
    const iconBoxY = 48;
    const iconBoxSize = 192;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(iconBoxX, iconBoxY, iconBoxSize, iconBoxSize);
    ctx.strokeStyle = '#c7d2fe';
    ctx.lineWidth = 2;
    ctx.strokeRect(iconBoxX, iconBoxY, iconBoxSize, iconBoxSize);

    // Ikon edukatif geometris rapi (grafik/skema buku pelajaran)
    const cx = iconBoxX + iconBoxSize / 2;
    const cy = iconBoxY + iconBoxSize / 2;
    ctx.strokeStyle = '#4338ca';
    ctx.fillStyle = '#e0e7ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy - 18, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy - 4);
    ctx.lineTo(cx - 8, cy - 22);
    ctx.lineTo(cx + 8, cy - 10);
    ctx.lineTo(cx + 26, cy - 32);
    ctx.stroke();

    ctx.fillStyle = '#3730a3';
    ctx.font = 'bold 14px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VISUAL EDUKATIF', cx, iconBoxY + iconBoxSize - 24);

    // Kolom teks kanan (Judul/Caption + Deskripsi adegan terbungkus rapi)
    const textX = iconBoxX + iconBoxSize + 30;
    const maxTextW = w - textX - 34;

    ctx.fillStyle = '#4338ca';
    ctx.font = 'bold 13px Inter, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ILUSTRASI KONTEKSTUAL PEMBELAJARAN', textX, 68);

    const wrapLines = function (str, maxW, maxLines) {
      const words = String(str || '').split(/\s+/).filter(Boolean);
      const out = [];
      let cur = '';
      for (let i = 0; i < words.length; i++) {
        const test = cur ? (cur + ' ' + words[i]) : words[i];
        if (ctx.measureText(test).width > maxW && cur) {
          out.push(cur);
          cur = words[i];
          if (out.length >= maxLines) break;
        } else {
          cur = test;
        }
      }
      if (cur && out.length < maxLines) out.push(cur);
      return out;
    };

    const titleTxt = spec.caption || 'Ilustrasi Pendukung Materi';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px Inter, Arial, sans-serif';
    const titleLines = wrapLines(titleTxt, maxTextW, 2);
    let ty = 100;
    titleLines.forEach(function (ln) {
      ctx.fillText(ln, textX, ty);
      ty += 28;
    });

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(textX, ty - 8);
    ctx.lineTo(w - 34, ty - 8);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = '15px Inter, Arial, sans-serif';
    const descLines = wrapLines(
      spec.prompt || 'Amati ilustrasi kontekstual terkait materi pembelajaran di atas.',
      maxTextW,
      4
    );
    ty += 16;
    descLines.forEach(function (ln) {
      ctx.fillText(ln, textX, ty);
      ty += 22;
    });

    return buildVisualAssetResult(canvas.toDataURL('image/png'), w, h, {
      dpiScale: 2.2,
      kind: 'ai-image-placeholder',
      caption: spec.caption
    });
  }

  // ---------------------- 6. KLASIFIKASI KOTAK KUTIPAN / STIMULUS HOTS / RUMUS PENTING ----------------------
  function classifyBlockquote(rawText) {
    const text = String(rawText || '').trim();
    const head = text.replace(/^\*{1,2}|_{1,2}/g, '').trim();

    if (/^(?:STIMULUS(?:\s+HOTS|\s+SOAL)?|WACANA|STUDI\s+KASUS|KASUS)\s*:/i.test(head)) {
      return {
        variant: 'stimulus',
        label: 'STIMULUS / KASUS KONTEKSTUAL',
        fillHex: 'EFF6FF',
        accentHex: '1D4ED8',
        fillRgb: [239, 246, 255],
        accentRgb: [29, 78, 216],
        textRgb: [15, 23, 42],
        italic: false,
        text: text
      };
    }

    if (/^(?:RUMUS\s+PENTING|KONSEP\s+KUNCI|PRINSIP\s+INTI|DEFINISI|INGAT)\s*:/i.test(head)) {
      return {
        variant: 'formula-box',
        label: 'RUMUS & KONSEP KUNCI',
        fillHex: 'F0FDFA',
        accentHex: '0F766E',
        fillRgb: [240, 253, 250],
        accentRgb: [15, 118, 110],
        textRgb: [19, 78, 74],
        italic: false,
        text: text
      };
    }

    if (/^(?:KUTIPAN|QUOTE|TOKOH|INSPIRASI)\s*:/i.test(head)) {
      return {
        variant: 'quote',
        label: 'KUTIPAN INSPIRATIF',
        fillHex: 'FFFBEB',
        accentHex: 'B45309',
        fillRgb: [255, 251, 235],
        accentRgb: [180, 83, 9],
        textRgb: [69, 26, 3],
        italic: true,
        text: text
      };
    }

    if (/^(?:TAHUKAH\s+KAMU|CATATAN|INFO|TIPS|REFLEKSI)\s*:/i.test(head)) {
      return {
        variant: 'info',
        label: 'CATATAN PENTING',
        fillHex: 'EEF2FF',
        accentHex: '4338CA',
        fillRgb: [238, 242, 255],
        accentRgb: [67, 56, 202],
        textRgb: [30, 27, 75],
        italic: false,
        text: text
      };
    }

    return {
      variant: 'default',
      label: '',
      fillHex: 'F8FAFC',
      accentHex: '1E3A8A',
      fillRgb: [248, 250, 252],
      accentRgb: [30, 58, 138],
      textRgb: [30, 41, 59],
      italic: false,
      text: text
    };
  }

  // ---------------------- 7. INSPEKTOR & PRE-RENDER TERPADU ----------------------
  /**
   * Inspektor super ringan (< 1ms) tanpa memanggil parseMarkdownToBlocks() penuh,
   * dilengkapi memoisasi agar perpindahan tab / pengetikan dokumen besar 0ms lag.
   */
  function inspectVisualElementsInMarkdown(rawMd) {
    const text = String(rawMd || '');
    if (!text) {
      return {
        charts: 0,
        svgDiagrams: 0,
        blockFormulas: 0,
        inlineFormulas: 0,
        imagePrompts: 0,
        cachedImages: 0,
        images: []
      };
    }

    const sig = hashKey(text);
    if (sig === lastInspectHash && lastInspectResult) {
      return lastInspectResult;
    }

    let charts = 0;
    let svgDiagrams = 0;
    let fencedMathBlocks = 0;
    const imageSpecs = [];

    const classifyFn = (AG.exporterCore && typeof AG.exporterCore.classifyVisualFence === 'function')
      ? AG.exporterCore.classifyVisualFence
      : function (langLower, body) {
          if (langLower === 'chart-json' || langLower === 'chart' || langLower === 'chartjs') return 'chart';
          if (langLower === 'svg-diagram' || langLower === 'diagram-svg') return 'svg-diagram';
          if (langLower === 'image-prompt' || langLower === 'img-prompt' || langLower === 'illustration-prompt') return 'image-prompt';
          if (langLower === 'math' || langLower === 'latex' || langLower === 'tex') return 'math-block';
          if ((langLower === '' || langLower === 'svg' || langLower === 'xml' || langLower === 'html') && /<svg[\s>]/i.test(body)) return 'svg-diagram';
          if ((langLower === 'json' || langLower === '') && /"datasets"\s*:\s*\[/i.test(body)) return 'chart';
          if ((langLower === 'json' || langLower === '') && /"prompt"\s*:\s*"/i.test(body) && /"(?:caption|style|aspect|judul)"\s*:\s*"/i.test(body)) return 'image-prompt';
          return null;
        };

    // Pindai seluruh blok berpagar dalam 1 lintasan regex tunggal
    const fenceRe = new RegExp(FENCE + '([^\\r\\n`]*)[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n[ \\t]*' + FENCE, 'g');
    const stripped = text.replace(fenceRe, function (_full, rawLang, body) {
      const langLower = String(rawLang || '').trim().toLowerCase();
      const kind = classifyFn(langLower, body);
      if (kind === 'chart') {
        charts++;
      } else if (kind === 'svg-diagram') {
        svgDiagrams++;
      } else if (kind === 'math-block') {
        fencedMathBlocks++;
      } else if (kind === 'image-prompt') {
        const spec = parseImagePromptSpec(body);
        imageSpecs.push({
          raw: body,
          spec: spec,
          cached: Boolean(getCachedIllustration(spec))
        });
      }
      return '';
    });

    // Hitung tag <svg> mentah yang ditulis AI di luar pagar backtick
    const rawSvgMatches = stripped.match(/<svg[\s>][\s\S]*?<\/svg>/gi);
    if (rawSvgMatches) svgDiagrams += rawSvgMatches.length;

    // Hitung rumus display ($$...$$ dan \[...\]) serta rumus inline ($...$)
    const blockMathMatches = stripped.match(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/g);
    const inlineMathMatches = stripped.match(/(^|[^\\$])\$(?!\s)([^$\n]{1,140}?)(?<!\s)\$(?!\$)/g);

    const result = {
      charts: charts,
      svgDiagrams: svgDiagrams,
      blockFormulas: fencedMathBlocks + (blockMathMatches ? blockMathMatches.length : 0),
      inlineFormulas: inlineMathMatches ? inlineMathMatches.length : 0,
      imagePrompts: imageSpecs.length,
      cachedImages: imageSpecs.filter(function (x) { return x.cached; }).length,
      images: imageSpecs
    };

    lastInspectHash = sig;
    lastInspectResult = result;
    return result;
  }

  /**
   * Merender blok visual (LaTeX, Chart.js, SVG, Ilustrasi AI) secara asinkron anti-macet:
   * - Mendukung opts.shouldAbort() untuk membatalkan render lama seketika saat user pindah tahap
   * - Memberi jeda main thread (yieldToMainThread) setiap 1 blok baru yang dirender agar UI 60 FPS
   * - Mendukung opts.onProgress(done, total, kind) & opts.maxVisualBlocks
   */
  async function preRenderBlocksForExport(blocks, opts) {
    const o = opts || {};
    const list = Array.isArray(blocks) ? blocks : [];
    const shouldAbort = typeof o.shouldAbort === 'function' ? o.shouldAbort : null;
    const onProgress = typeof o.onProgress === 'function' ? o.onProgress : null;
    const maxVisualBlocks = Number(o.maxVisualBlocks) > 0 ? Number(o.maxVisualBlocks) : Infinity;
    const maxAutoImages = Number(o.maxAutoGenerateImages) || 3;

    const visualIndices = [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!b || !b.type) continue;
      if (b.type === 'math-block' || b.type === 'chart' || b.type === 'svg-diagram' || b.type === 'image-prompt') {
        visualIndices.push(i);
      }
    }

    const totalVisual = Math.min(visualIndices.length, maxVisualBlocks);
    let processedVisual = 0;
    let cachedBurst = 0;
    let autoGeneratedCount = 0;

    for (let vi = 0; vi < totalVisual; vi++) {
      if (shouldAbort && shouldAbort()) break;

      const b = list[visualIndices[vi]];
      let wasUncachedWork = false;

      if (onProgress) {
        try { onProgress(processedVisual, totalVisual, b.type); } catch (_) {}
      }

      try {
        if (b.type === 'math-block' && b.tex) {
          const mKey = hashKey('math|D|19|' + String(b.tex).trim());
          wasUncachedWork = !memoryAssetCache.has(mKey);
          b.renderedAsset = await renderLatexToPng(b.tex, {
            displayMode: true,
            fontSizePx: 19,
            background: '#ffffff'
          });
        } else if (b.type === 'chart' && b.specText) {
          const cKey = hashKey('chart|' + String(b.specText));
          wasUncachedWork = !memoryAssetCache.has(cKey);
          b.renderedAsset = await renderChartJsonToPng(b.specText);
        } else if (b.type === 'svg-diagram' && b.svgText) {
          const sKey = hashKey('svg|' + String(b.svgText));
          wasUncachedWork = !memoryAssetCache.has(sKey);
          b.renderedAsset = await renderSvgDiagramToPng(b.svgText);
        } else if (b.type === 'image-prompt' && b.promptText) {
          const cached = getCachedIllustration(b.promptText);
          if (cached) {
            b.renderedAsset = cached;
          } else if (o.autoGenerateMissingImages && autoGeneratedCount < maxAutoImages) {
            wasUncachedWork = true;
            try {
              b.renderedAsset = await generateAiIllustration(b.promptText);
              autoGeneratedCount++;
            } catch (imgErr) {
              console.warn('[VisualEngine] Auto-generate ilustrasi gagal, memakai Kartu Visual Edukatif:', imgErr);
              b.renderedAsset = buildImagePlaceholderAsset(b.promptText);
            }
          } else {
            wasUncachedWork = true;
            b.renderedAsset = buildImagePlaceholderAsset(b.promptText);
          }
        }
      } catch (err) {
        console.warn('[VisualEngine] Gagal merender blok ' + b.type + ':', err);
        b.renderError = (err && err.message) ? err.message : String(err);
      }

      processedVisual++;
      if (shouldAbort && shouldAbort()) break;

      // Selalu beri ruang napas ke main thread setiap selesai merender 1 blok baru (anti-freeze)
      if (wasUncachedWork) {
        cachedBurst = 0;
        await yieldToMainThread();
      } else {
        cachedBurst++;
        if (cachedBurst >= 8) {
          cachedBurst = 0;
          await yieldToMainThread();
        }
      }
    }

    pruneMemoryAssetCache();
    return list;
  }

  function clearVisualCache() {
    memoryAssetCache.clear();
    persistentImgCache = {};
    lastInspectHash = '';
    lastInspectResult = null;
    try { localStorage.removeItem(IMG_CACHE_STORAGE_KEY); } catch (_) {}
  }

  // ---------------------- 8. EKSPOR NAMESPACE ----------------------
  AG.visualEngine = {
    latexToReadableUnicode: latexToReadableUnicode,
    renderLatexToPng: renderLatexToPng,
    parseChartJsonSpec: parseChartJsonSpec,
    renderChartJsonToPng: renderChartJsonToPng,
    sanitizeSvgMarkup: sanitizeSvgMarkup,
    renderSvgDiagramToPng: renderSvgDiagramToPng,
    parseImagePromptSpec: parseImagePromptSpec,
    getCachedIllustration: getCachedIllustration,
    generateAiIllustration: generateAiIllustration,
    renderAllPendingAiImagesInMarkdown: renderAllPendingAiImagesInMarkdown,
    buildImagePlaceholderAsset: buildImagePlaceholderAsset,
    classifyBlockquote: classifyBlockquote,
    inspectVisualElementsInMarkdown: inspectVisualElementsInMarkdown,
    preRenderBlocksForExport: preRenderBlocksForExport,
    clearVisualCache: clearVisualCache
  };
})(window);
