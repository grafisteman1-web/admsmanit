/* ============================================================================
   AdminGuru Pro 2026 — js/06a-promes-parser.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Palet warna seragam PROMES & identitas dokumen (dipakai DOCX 06b & PDF 06c)
   - Pembersih & parser Markdown -> blok terstruktur (heading, tabel, list,
     kutipan/stimulus, formula LaTeX $$...$$ / \[...\] / $...$, chart-json,
     svg-diagram / <svg> mentah, dan image-prompt untuk Paket 2 visual edukatif)
   - Deteksi toleran blok visual bila AI meleset menuliskan label pagar
     (mis. ```json untuk grafik/ilustrasi atau ```xml / ```html untuk <svg>)
   - Deteksi otomatis ukuran kertas (A4 / F4), font, kepadatan & orientasi
     (Auto-Landscape untuk PROMES dan tabel lebar >= 6 kolom)
   - Kalkulator matriks PROMES deterministik (30 slot minggu + jadwal pertemuan)
     yang 100% akurat & sinkron dengan minggu Efektif (EF) kalender sekolah
   - Mendaftarkan AG.exporterCore serta fungsi deteksi/PROMES ke AG.exporter
     agar js/05-pipeline.js langsung bisa menampilkan cek mutu & orientasi
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const CONST = AG.CONST || {};
  const state = AG.state || {};
  const U = AG.util || {};

  // Konstanta 3 backtick aman tanpa mengganggu blok kode parser editor
  const FENCE = '\x60\x60\x60';

  // ---------------------- 1. PALET WARNA & KONFIGURASI BERSAMA ----------------------
  // Satu sumber kebenaran warna agar tampilan PROMES di Word (.docx) dan PDF (.pdf) identik
  const PROMES_COLORS = {
    metaHeader: { hex: '1E293B', rgb: [30, 41, 59] },
    monthEven:  { hex: '1E3A8A', rgb: [30, 58, 138] },
    monthOdd:   { hex: '0F766E', rgb: [15, 118, 110] },
    weekHeader: { hex: 'F1F5F9', rgb: [241, 245, 249] },
    efCellA:    { hex: '86EFAC', rgb: [134, 239, 172], textHex: '052E16', textRgb: [5, 46, 22] },
    efCellB:    { hex: '6EE7B7', rgb: [110, 231, 183], textHex: '052E16', textRgb: [5, 46, 22] },
    efTotal:    { hex: 'BBF7D0', rgb: [187, 247, 208], textHex: '052E16', textRgb: [5, 46, 22] },
    totalRow:   { hex: 'E2E8F0', rgb: [226, 232, 240], textHex: '0F172A', textRgb: [15, 23, 42] },
    meetTint:   { hex: 'ECFDF5', rgb: [236, 253, 245], textHex: '065F46', textRgb: [6, 95, 70] },
    status: {
      STS:  { hex: 'FDE047', rgb: [253, 224, 71],  textHex: '713F12', textRgb: [113, 63, 18],  short: 'ST' },
      ASAS: { hex: '93C5FD', rgb: [147, 197, 253], textHex: '1E3A8A', textRgb: [30, 58, 138],  short: 'AS' },
      LB:   { hex: 'FCA5A5', rgb: [252, 165, 165], textHex: '7F1D1D', textRgb: [127, 29, 29],  short: 'LB' },
      KG:   { hex: 'CBD5E1', rgb: [203, 213, 225], textHex: '334155', textRgb: [51, 65, 85],   short: 'KG' }
    }
  };

  /**
   * Mengambil data kalender aman beserta nilai fallback bila DB belum lengkap.
   */
  function getSafeCalendar() {
    const fallback = (CONST.createDefaultCalendar && CONST.createDefaultCalendar()) || {
      academicYear: '2026/2027',
      jpPerWeek: 4,
      meetPerWeek: 2,
      jpMinutes: 40,
      sem1: [],
      sem2: []
    };
    const dbCal = (state.DB && state.DB.calendar) || {};
    return {
      academicYear: dbCal.academicYear || fallback.academicYear || '2026/2027',
      jpPerWeek: Math.max(1, Number(dbCal.jpPerWeek) || fallback.jpPerWeek),
      meetPerWeek: Math.max(1, Number(dbCal.meetPerWeek) || fallback.meetPerWeek),
      jpMinutes: Math.max(25, Number(dbCal.jpMinutes) || fallback.jpMinutes),
      sem1: Array.isArray(dbCal.sem1) && dbCal.sem1.length ? dbCal.sem1 : fallback.sem1,
      sem2: Array.isArray(dbCal.sem2) && dbCal.sem2.length ? dbCal.sem2 : fallback.sem2
    };
  }

  /**
   * Menghitung statistik minggu & JP per semester langsung dari kalender aktif.
   */
  function getCalendarSummary() {
    if (AG.master && typeof AG.master.computeCalendarStats === 'function') {
      return AG.master.computeCalendarStats();
    }
    const cal = getSafeCalendar();
    function tally(rows) {
      let ef = 0, sts = 0, asas = 0, lb = 0, kg = 0;
      (rows || []).forEach(function (r) {
        (r.weeks || []).forEach(function (w) {
          if (w === 'EF') ef++;
          else if (w === 'STS') sts++;
          else if (w === 'ASAS') asas++;
          else if (w === 'KG') kg++;
          else lb++;
        });
      });
      return {
        efWeeks: ef,
        stsWeeks: sts,
        asasWeeks: asas,
        lbWeeks: lb,
        kgWeeks: kg,
        meetings: ef * cal.meetPerWeek,
        jp: ef * cal.jpPerWeek
      };
    }
    return {
      academicYear: cal.academicYear,
      s1: tally(cal.sem1),
      s2: tally(cal.sem2),
      jpPerWeek: cal.jpPerWeek,
      meetPerWeek: cal.meetPerWeek,
      jpMinutes: cal.jpMinutes
    };
  }

  /**
   * Menyusun metadata lengkap & nama file standar untuk ekspor DOCX / PDF / ZIP.
   */
  function buildExportFileMeta(stageId, customMeta) {
    const stages = Array.isArray(CONST.PIPELINE_STAGES) ? CONST.PIPELINE_STAGES : [];
    const stObj = stages.find(function (s) { return s.id === stageId; });
    const ctx = (AG.pipeline && typeof AG.pipeline.getActiveContext === 'function')
      ? AG.pipeline.getActiveContext()
      : {};
    const user = state.currentUser || {};
    const school = (state.DB && state.DB.school) || {};
    const activeCalYear = (state.DB && state.DB.calendar && state.DB.calendar.academicYear) || '';
    const slugFn = U.slugifyFile || function (v, fb) {
      return String(v || fb || 'Dokumen').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Dokumen';
    };

    const meta = Object.assign({
      stageId: stageId,
      step: stObj ? stObj.step : 0,
      stageLabel: stObj ? stObj.short : String(stageId || 'DOK').toUpperCase(),
      stageTitle: stObj ? stObj.title : String(stageId || 'Dokumen'),
      mapel: ctx.mapel || user.mapel || 'Umum',
      jenjang: ctx.jenjang || user.jenjang || 'SMP',
      kelas: ctx.kelas || user.kelas || '-',
      fase: ctx.fase || user.fase || 'D',
      teacherName: user.name || '-',
      teacherNip: user.nip || '-',
      schoolName: school.name || 'Sekolah',
      year: activeCalYear || school.year || '2026/2027'
    }, customMeta || {});

    const prefix = meta.step ? (String(meta.step).padStart(2, '0') + '_') : '';
    meta.baseFileName = prefix +
      slugFn(meta.stageLabel, String(stageId || 'DOK').toUpperCase()) + '_' +
      slugFn(meta.mapel, 'Mapel') + '_' +
      slugFn(meta.kelas, 'Kls') + '_TA' +
      slugFn(meta.year, '2026_2027');

    return meta;
  }

  // ---------------------- 2. PARSER MARKDOWN -> BLOK TERSTRUKTUR ----------------------
  /**
   * Membersihkan pembungkus kode markdown luar jika AI mengembalikan seluruh jawaban di dalam fence.
   */
  function cleanAiMarkdownOutput(rawMd) {
    let text = String(rawMd || '').trim();
    const fenceRe = new RegExp('^' + FENCE + '(?:markdown|md)?\\s*\\r?\\n([\\s\\S]*?)\\r?\\n' + FENCE + '\\s*$', 'i');
    const match = text.match(fenceRe);
    if (match) text = match[1].trim();
    return text;
  }

  /**
   * Memvalidasi apakah teks di dalam tanda $...$ benar-benar formula Matematika/Fisika
   * (bukan angka mata uang seperti $50 atau prosa biasa).
   */
  function isLikelyInlineLatex(rawInner) {
    const inner = String(rawInner || '').trim();
    if (!inner || inner.length > 180) return false;
    // Abaikan nominal mata uang/angka murni seperti $50 atau $1.250,00
    if (/^\d[\d.,\s]*$/.test(inner)) return false;
    // Mengandung perintah LaTeX atau operator/notasi matematika & fisika
    if (/[\\^_=<>+*/×÷≤≥≠±√πθΔ{}|]/.test(inner)) return true;
    // Variabel atau fungsi singkat seperti x, v0, f(x), a - b, CO2
    if (/^[A-Za-z0-9().,'\-\s]{1,28}$/.test(inner)) {
      const words = inner.split(/\s+/).filter(Boolean);
      if (words.length <= 3 && /[A-Za-z]/.test(inner)) return true;
    }
    return false;
  }

  /**
   * Mengonversi ekspresi LaTeX menjadi teks matematika Unicode rapi
   * (memakai AG.visualEngine jika tersedia, atau konversi ringan mandiri).
   */
  function formatLatexReadable(tex) {
    if (AG.visualEngine && typeof AG.visualEngine.latexToReadableUnicode === 'function') {
      return AG.visualEngine.latexToReadableUnicode(tex);
    }
    return String(tex || '')
      .replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '($1)/($2)')
      .replace(/\\sqrt\s*\{([^{}]+)\}/g, '√($1)')
      .replace(/\\times/g, '×')
      .replace(/\\cdot/g, '·')
      .replace(/\\div/g, '÷')
      .replace(/\\pm/g, '±')
      .replace(/\\leq|\\le/g, '≤')
      .replace(/\\geq|\\ge/g, '≥')
      .replace(/\\neq|\\ne/g, '≠')
      .replace(/\\approx/g, '≈')
      .replace(/\\pi/g, 'π')
      .replace(/\\theta/g, 'θ')
      .replace(/\\Delta/g, 'Δ')
      .replace(/\\alpha/g, 'α')
      .replace(/\\beta/g, 'β')
      .replace(/\\omega/g, 'ω')
      .replace(/\\Omega/g, 'Ω')
      .replace(/\\circ/g, '°')
      .replace(/\\text\s*\{([^{}]+)\}/g, '$1')
      .replace(/\\mathrm\s*\{([^{}]+)\}/g, '$1')
      .replace(/\\left|\\right/g, '')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Mengekstrak keterangan/caption singkat dari blok visual (chart-json, svg-diagram, image-prompt).
   */
  function extractVisualBlockCaption(kind, rawContent) {
    const content = String(rawContent || '').trim();
    if (!content) return '';

    if (kind === 'chart') {
      if (AG.visualEngine && typeof AG.visualEngine.parseChartJsonSpec === 'function') {
        try {
          const spec = AG.visualEngine.parseChartJsonSpec(content);
          return spec.caption || spec.title || '';
        } catch (_) {}
      }
      const m = content.match(/"(?:caption|title)"\s*:\s*"([^"]+)"/i);
      return m ? m[1].trim() : '';
    }

    if (kind === 'svg-diagram') {
      const cMatch = content.match(/<!--\s*(?:caption|judul)\s*:\s*([^-->]+?)-->/i);
      if (cMatch) return cMatch[1].trim();
      const tMatch = content.match(/<title[^>]*>([^<]+)<\/title>/i);
      return tMatch ? tMatch[1].trim() : '';
    }

    if (kind === 'image-prompt') {
      if (AG.visualEngine && typeof AG.visualEngine.parseImagePromptSpec === 'function') {
        try {
          return AG.visualEngine.parseImagePromptSpec(content).caption || '';
        } catch (_) {}
      }
      const m = content.match(/"(?:caption|judul)"\s*:\s*"([^"]+)"/i) ||
        content.match(/(?:^|\n)\s*(?:caption|judul|keterangan)\s*:\s*(.+)/i);
      return m ? m[1].trim() : '';
    }

    return '';
  }

  /**
   * Mengklasifikasikan blok kode berpagar secara toleran terhadap variasi label AI
   * (mis. AI menulis ```json untuk grafik/ilustrasi atau ```xml/```html untuk <svg>).
   */
  function classifyVisualFence(langLower, codeText) {
    const lang = String(langLower || '').trim().toLowerCase();
    const text = String(codeText || '').trim();
    if (!text) return null;

    if (lang === 'promes-json') return 'promes-json';
    if (lang === 'chart-json' || lang === 'chart' || lang === 'chartjs') return 'chart';
    if (lang === 'svg-diagram' || lang === 'diagram-svg') return 'svg-diagram';
    if (lang === 'image-prompt' || lang === 'img-prompt' || lang === 'illustration-prompt') return 'image-prompt';
    if (lang === 'math' || lang === 'latex' || lang === 'tex') return 'math-block';

    // Deteksi SVG yang dibungkus ```svg, ```xml, ```html, atau pagar tanpa label
    if ((lang === '' || lang === 'svg' || lang === 'xml' || lang === 'html') && /<svg[\s>]/i.test(text)) {
      return 'svg-diagram';
    }

    // Deteksi JSON Grafik atau Prompt Ilustrasi yang dibungkus ```json atau pagar tanpa label
    if (lang === 'json' || lang === '') {
      const hasDatasets = /"datasets"\s*:\s*\[/i.test(text);
      const hasChartType = /"type"\s*:\s*"(?:line|bar|pie|doughnut|scatter|radar)"/i.test(text);
      const hasLabelsOrData = /"(?:labels|data)"\s*:\s*[\[{]/i.test(text);
      if ((hasDatasets && (hasChartType || hasLabelsOrData)) || (hasChartType && hasLabelsOrData)) {
        return 'chart';
      }
      if (/"prompt"\s*:\s*"/i.test(text) && /"(?:caption|style|aspect|judul)"\s*:\s*"/i.test(text)) {
        return 'image-prompt';
      }
    }

    return null;
  }

  /**
   * Menghapus penanda Markdown inline untuk judul tabel, header, atau teks polos PDF
   * sekaligus mengubah rumus LaTeX inline menjadi notasi Unicode yang mudah dibaca.
   */
  function stripMarkdownInline(text) {
    let s = String(text || '')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/_([^_\n]+)_/g, '$1')
      .replace(/\x60([^\x60]+)\x60/g, '$1')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?[^>]+>/g, '');

    // Ubah formula LaTeX inline/display agar sel tabel & judul tidak menampilkan sintaks mentah
    s = s
      .replace(/\$\$([^\n]{1,220}?)\$\$/g, function (_m, inner) {
        return formatLatexReadable(inner);
      })
      .replace(/\\\(([^\n]{1,220}?)\\\)/g, function (_m, inner) {
        return formatLatexReadable(inner);
      })
      .replace(/\$(?!\$|\s)([^$\n]{0,180}?[^\s$\\])\$/g, function (full, inner) {
        return isLikelyInlineLatex(inner) ? formatLatexReadable(inner) : full;
      });

    return s.trim();
  }

  /**
   * Memecah teks paragraf/sel menjadi segmen gaya (tebal, miring, kode, rumus inline LaTeX)
   * untuk dirender presisi di Live Visual Preview, Word (.docx), maupun PDF.
   */
  function parseInlineRuns(text) {
    const cleaned = String(text || '')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?[^>]+>/g, '');

    const runs = [];
    const regex = /(\*\*[^*]+\*\*|__[^_]+__|\x60[^\x60]+\x60|\$\$[^\n]{1,220}?\$\$|\\\([^\n]{1,220}?\\\)|\$(?!\$|\s)[^$\n]{0,180}?[^\s$\\]\$|\*[^*\n]+\*)/g;
    let lastIdx = 0;
    let match;

    while ((match = regex.exec(cleaned)) !== null) {
      if (match.index > lastIdx) {
        runs.push({ text: cleaned.slice(lastIdx, match.index), bold: false, italic: false, code: false, math: false });
      }
      const token = match[0];
      if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
        runs.push({ text: token.slice(2, -2), bold: true, italic: false, code: false, math: false });
      } else if (token.startsWith('\x60') && token.endsWith('\x60')) {
        runs.push({ text: token.slice(1, -1), bold: false, italic: false, code: true, math: false });
      } else if (token.startsWith('$$') && token.endsWith('$$')) {
        const tex = token.slice(2, -2).trim();
        runs.push({ text: formatLatexReadable(tex), tex: tex, bold: false, italic: true, code: false, math: true });
      } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
        const tex = token.slice(2, -2).trim();
        runs.push({ text: formatLatexReadable(tex), tex: tex, bold: false, italic: true, code: false, math: true });
      } else if (token.startsWith('$') && token.endsWith('$')) {
        const inner = token.slice(1, -1).trim();
        if (isLikelyInlineLatex(inner)) {
          runs.push({ text: formatLatexReadable(inner), tex: inner, bold: false, italic: true, code: false, math: true });
        } else {
          runs.push({ text: token, bold: false, italic: false, code: false, math: false });
        }
      } else if (token.startsWith('*') && token.endsWith('*')) {
        runs.push({ text: token.slice(1, -1), bold: false, italic: true, code: false, math: false });
      }
      lastIdx = regex.lastIndex;
    }

    if (lastIdx < cleaned.length) {
      runs.push({ text: cleaned.slice(lastIdx), bold: false, italic: false, code: false, math: false });
    }
    return runs.length ? runs : [{ text: '', bold: false, italic: false, code: false, math: false }];
  }

  function isTableSeparatorLine(line) {
    const t = String(line || '').trim();
    if (!t.includes('|')) return false;
    const parts = t.replace(/^\|/, '').replace(/\|$/, '').split('|');
    return parts.length >= 2 && parts.every(function (p) {
      return /^\s*:?-{2,}:?\s*$/.test(p);
    });
  }

  function splitTableCells(line) {
    return String(line || '')
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map(function (c) { return c.trim(); });
  }

  /**
   * Mengonversi Markdown hasil AI menjadi daftar blok terstruktur (heading, paragraf,
   * tabel GFM, daftar, kutipan/stimulus, formula LaTeX, grafik Chart.js, diagram SVG,
   * dan prompt ilustrasi AI) lengkap dengan pengaman anti-infinite-loop.
   */
  function parseMarkdownToBlocks(rawMd) {
    const md = cleanAiMarkdownOutput(rawMd);
    if (!md) return [];

    const lines = md.split(/\r?\n/);
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const startI = i;
      const line = lines[i].trim();

      if (!line) {
        i++;
        continue;
      }

      // 1. Blok kode berpagar (termasuk chart-json, svg-diagram, image-prompt, math/latex, & fallback json/xml/html)
      if (line.startsWith(FENCE)) {
        const lang = line.slice(3).trim();
        const langLower = lang.toLowerCase();
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(FENCE)) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length && lines[i].trim().startsWith(FENCE)) {
          i++;
        }
        const codeText = codeLines.join('\n').trim();
        const visualKind = classifyVisualFence(langLower, codeText);

        if (visualKind === 'promes-json') {
          // Ditangani khusus oleh mesin PROMES deterministik
        } else if (visualKind === 'chart') {
          blocks.push({
            type: 'chart',
            specText: codeText,
            caption: extractVisualBlockCaption('chart', codeText)
          });
        } else if (visualKind === 'svg-diagram') {
          blocks.push({
            type: 'svg-diagram',
            svgText: codeText,
            caption: extractVisualBlockCaption('svg-diagram', codeText)
          });
        } else if (visualKind === 'image-prompt') {
          blocks.push({
            type: 'image-prompt',
            promptText: codeText,
            caption: extractVisualBlockCaption('image-prompt', codeText)
          });
        } else if (visualKind === 'math-block') {
          blocks.push({ type: 'math-block', tex: codeText });
        } else {
          blocks.push({ type: 'code', lang: lang, text: codeLines.join('\n') });
        }
        continue;
      }

      // 2. Tangkap tag <svg>...</svg> mentah di luar pagar backtick (opsional diawali <!-- caption: ... -->)
      if (
        /^<svg[\s>]/i.test(line) ||
        (/^<!--\s*(?:caption|judul)\s*:/i.test(line) && i + 1 < lines.length && /^<svg[\s>]/i.test(lines[i + 1].trim()))
      ) {
        const svgLines = [lines[i]];
        let hasCloseSvg = /<\/svg>/i.test(lines[i]);
        i++;
        while (!hasCloseSvg && i < lines.length) {
          svgLines.push(lines[i]);
          if (/<\/svg>/i.test(lines[i])) hasCloseSvg = true;
          i++;
        }
        const rawSvgText = svgLines.join('\n').trim();
        blocks.push({
          type: 'svg-diagram',
          svgText: rawSvgText,
          caption: extractVisualBlockCaption('svg-diagram', rawSvgText)
        });
        continue;
      }

      // 3. Blok Formula Matematika & Fisika Display: $$...$$ (1 baris atau multi-baris)
      if (line.startsWith('$$')) {
        if (line.length > 4 && line.endsWith('$$')) {
          const singleTex = line.slice(2, -2).trim();
          if (singleTex) blocks.push({ type: 'math-block', tex: singleTex });
          i++;
          continue;
        }
        const mathLines = [];
        const firstRest = line.slice(2).trim();
        if (firstRest) mathLines.push(firstRest);
        i++;
        while (i < lines.length) {
          const curLn = lines[i].trim();
          if (curLn === '$$') {
            i++;
            break;
          }
          if (curLn.endsWith('$$')) {
            const beforeEnd = curLn.slice(0, -2).trim();
            if (beforeEnd) mathLines.push(beforeEnd);
            i++;
            break;
          }
          mathLines.push(lines[i]);
          i++;
        }
        const fullTex = mathLines.join('\n').trim();
        if (fullTex) blocks.push({ type: 'math-block', tex: fullTex });
        continue;
      }

      // 4. Blok Formula Display alternatif LaTeX: \[ ... \]
      if (line.startsWith('\\[')) {
        if (line.length > 4 && line.endsWith('\\]')) {
          const singleBracketTex = line.slice(2, -2).trim();
          if (singleBracketTex) blocks.push({ type: 'math-block', tex: singleBracketTex });
          i++;
          continue;
        }
        const bMathLines = [];
        const bRest = line.slice(2).trim();
        if (bRest) bMathLines.push(bRest);
        i++;
        while (i < lines.length) {
          const curLn = lines[i].trim();
          if (curLn === '\\]') {
            i++;
            break;
          }
          if (curLn.endsWith('\\]')) {
            const beforeEnd = curLn.slice(0, -2).trim();
            if (beforeEnd) bMathLines.push(beforeEnd);
            i++;
            break;
          }
          bMathLines.push(lines[i]);
          i++;
        }
        const fullBracketTex = bMathLines.join('\n').trim();
        if (fullBracketTex) blocks.push({ type: 'math-block', tex: fullBracketTex });
        continue;
      }

      // 5. Garis pemisah horizontal
      if (/^([-*_]){3,}$/.test(line)) {
        blocks.push({ type: 'hr' });
        i++;
        continue;
      }

      // 6. Heading H1–H6 (sering muncul di Modul Ajar / LKPD / Quiz / ASAS)
      const hMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        blocks.push({ type: 'heading', level: Math.min(4, hMatch[1].length), text: hMatch[2].trim() });
        i++;
        continue;
      }

      // Baris pagar kosong tanpa judul (mis. "###") dilewati agar tidak memicu loop
      if (/^#{1,6}$/.test(line)) {
        i++;
        continue;
      }

      // 7. Tabel Markdown GFM
      if (line.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
        const headers = splitTableCells(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
          const rCells = splitTableCells(lines[i]);
          while (rCells.length < headers.length) rCells.push('');
          rows.push(rCells.slice(0, headers.length));
          i++;
        }
        blocks.push({ type: 'table', headers: headers, rows: rows });
        continue;
      }

      // 8. Kutipan / Blockquote (termasuk klasifikasi STIMULUS, RUMUS PENTING, KUTIPAN)
      if (line.startsWith('>')) {
        const qLines = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        const qText = qLines.join('\n').trim();
        const qMeta = (AG.visualEngine && typeof AG.visualEngine.classifyBlockquote === 'function')
          ? AG.visualEngine.classifyBlockquote(qText)
          : null;
        blocks.push({ type: 'blockquote', text: qText, meta: qMeta });
        continue;
      }

      // 9. Daftar tidak berurut (bullet)
      if (/^[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
          i++;
        }
        blocks.push({ type: 'list', ordered: false, items: items });
        continue;
      }

      // 10. Daftar berurut (nomor)
      if (/^\d+[.)]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
          i++;
        }
        blocks.push({ type: 'list', ordered: true, items: items });
        continue;
      }

      // 11. Paragraf teks biasa (hanya berhenti pada heading valid #{1,6} + spasi, bukan #1/#tag)
      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^#{1,6}(\s+|$)/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith(FENCE) &&
        !/^<svg[\s>]/i.test(lines[i].trim()) &&
        !/^<!--\s*(?:caption|judul)\s*:/i.test(lines[i].trim()) &&
        !lines[i].trim().startsWith('$$') &&
        !lines[i].trim().startsWith('\\[') &&
        !lines[i].trim().startsWith('>') &&
        !/^[-*_]{3,}$/.test(lines[i].trim()) &&
        !/^[-*+]\s+/.test(lines[i].trim()) &&
        !/^\d+[.)]\s+/.test(lines[i].trim()) &&
        !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      if (pLines.length) {
        blocks.push({ type: 'paragraph', text: pLines.join(' ') });
      }

      // Pengaman mutlak anti-infinite-loop: pastikan indeks i selalu maju
      if (i === startI) {
        blocks.push({ type: 'paragraph', text: line });
        i++;
      }
    }

    return blocks;
  }

  /**
   * Mendeteksi kolom pendek/angka yang sebaiknya rata tengah pada tabel DOCX & PDF.
   */
  function isCenterColumnHeader(hText) {
    const h = stripMarkdownInline(hText).toLowerCase();
    return /^(no\.?|jp|alokasi|alokasi\s*jp|pert\.?|pertemuan|sem\.?|semester|kode|kode\s*tp|l\/p|skor|bobot|level|level\s*kognitif|no\.?\s*soal|bentuk|jml|minggu)$/.test(h);
  }

  /**
   * Menghitung bobot proporsional lebar kolom tabel berdasarkan jenis header dan panjang isi.
   */
  function computeProportionalColumnWeights(headers, rows) {
    return (headers || []).map(function (h, cIdx) {
      const cleanH = stripMarkdownInline(h).toLowerCase();
      if (/^no\.?$/.test(cleanH)) return 0.45;
      if (/^(jp|sem\.?|semester|l\/p|skor|bobot|pert\.?|jml)$/.test(cleanH)) return 0.72;
      if (/^(kode|kode\s*tp|level|bentuk|no\.?\s*soal)$/.test(cleanH)) return 0.98;

      let scoreLen = cleanH.length;
      const sampleRows = (rows || []).slice(0, 10);
      sampleRows.forEach(function (r) {
        const len = stripMarkdownInline(r[cIdx] || '').length;
        scoreLen = Math.max(scoreLen, len * 0.52);
      });
      return Math.min(3.4, Math.max(1.1, scoreLen / 18));
    });
  }

  // ---------------------- 3. DETEKSI UKURAN & ORIENTASI KERTAS ----------------------
  /**
   * Pemindai cepat jumlah kolom tabel maksimum tanpa mem-parse ulang seluruh Markdown
   * agar pengetikan dokumen besar (Tahap 6–9) tetap 0ms lag.
   */
  function fastScanMaxTableCols(rawMd) {
    const lines = String(rawMd || '').split(/\r?\n/);
    let maxCols = 0;
    for (let i = 1; i < lines.length; i++) {
      const sep = lines[i];
      if (sep.indexOf('|') === -1 || sep.indexOf('--') === -1) continue;
      if (isTableSeparatorLine(sep) && lines[i - 1].indexOf('|') !== -1) {
        const cols = splitTableCells(lines[i - 1]).length;
        if (cols > maxCols) maxCols = cols;
      }
    }
    return maxCols;
  }

  /**
   * Menentukan ukuran kertas (A4 / F4) dan orientasi otomatis (Landscape untuk
   * matriks PROMES maupun dokumen bertabel lebar >= 6 kolom).
   */
  function detectDocumentExportSpecs(stageId, rawMd) {
    const school = (state.DB && state.DB.school) || {};
    const sizeKey = school.paperSize === 'F4' ? 'F4' : 'A4';
    const prefOrient = school.paperOrientation || 'auto';
    const docFont = school.docFont === 'serif' ? 'serif' : 'sans';
    const docDensity = ['compact', 'standard', 'spacious'].includes(school.docDensity)
      ? school.docDensity
      : 'standard';

    let autoOrient = 'portrait';
    let reason = 'Portrait Standar';

    if (stageId === 'promes') {
      autoOrient = 'landscape';
      reason = 'Auto-Landscape (Matriks PROMES 36 Kolom)';
    } else if (rawMd && String(rawMd).trim()) {
      const maxCols = fastScanMaxTableCols(rawMd);
      if (maxCols >= 6) {
        autoOrient = 'landscape';
        reason = 'Auto-Landscape (Tabel ' + maxCols + ' kolom)';
      } else if ((stageId === 'atp' || stageId === 'silabus') && maxCols >= 5) {
        autoOrient = 'landscape';
        reason = 'Auto-Landscape (Tabel memanjang)';
      }
    }

    const orientation = prefOrient === 'auto' ? autoOrient : prefOrient;
    const isF4 = sizeKey === 'F4';
    const shortMm = isF4 ? 215 : 210;
    const longMm = isF4 ? 330 : 297;
    const isLand = orientation === 'landscape';

    const marginDelta = docDensity === 'compact' ? -2 : (docDensity === 'spacious' ? 3 : 0);
    const fontScale = docDensity === 'compact' ? 0.92 : (docDensity === 'spacious' ? 1.07 : 1.0);
    const lineScale = docDensity === 'compact' ? 0.92 : (docDensity === 'spacious' ? 1.08 : 1.0);

    return {
      sizeKey: sizeKey,
      orientation: orientation,
      docFont: docFont,
      docxFont: docFont === 'serif' ? 'Times New Roman' : 'Calibri',
      pdfFont: docFont === 'serif' ? 'times' : 'helvetica',
      docDensity: docDensity,
      fontScale: fontScale,
      lineScale: lineScale,
      reason: prefOrient === 'auto'
        ? reason
        : (orientation === 'landscape' ? 'Landscape Manual' : 'Portrait Manual'),
      widthMm: isLand ? longMm : shortMm,
      heightMm: isLand ? shortMm : longMm,
      marginXMm: Math.max(8, (isLand ? 10 : 14) + marginDelta),
      marginTopMm: Math.max(8, (isLand ? 10 : 13) + marginDelta),
      marginBottomMm: Math.max(9, (isLand ? 11 : 13) + marginDelta)
    };
  }

  // ---------------------- 4. KALKULATOR PROMES DETERMINISTIK ----------------------
  /**
   * Membagi JP per minggu ke masing-masing pertemuan secara merata.
   * Contoh: 4 JP / 2 pert -> [2, 2]; 5 JP / 2 pert -> [3, 2]; 3 JP / 2 pert -> [2, 1].
   */
  function splitJpAcrossMeetings(jpPerWeek, meetPerWeek) {
    const jpw = Math.max(1, Number(jpPerWeek) || 4);
    const mpw = Math.max(1, Number(meetPerWeek) || 2);
    const base = Math.floor(jpw / mpw);
    const rem = jpw % mpw;
    const out = [];
    for (let i = 0; i < mpw; i++) {
      out.push(base + (i < rem ? 1 : 0));
    }
    return out;
  }

  function formatMeetingJpPattern(pattern) {
    if (!Array.isArray(pattern) || !pattern.length) return '2 JP';
    const allSame = pattern.every(function (v) { return v === pattern[0]; });
    return allSame ? (pattern[0] + ' JP') : (pattern.join('+') + ' JP');
  }

  function parseNumericJp(val, fallback) {
    if (typeof val === 'number' && isFinite(val) && val > 0) return Math.round(val);
    const m = String(val || '').match(/(\d+(?:[.,]\d+)?)/);
    if (m) {
      const n = parseFloat(m[1].replace(',', '.'));
      if (isFinite(n) && n > 0) return Math.round(n);
    }
    return fallback;
  }

  /**
   * Mengekstrak blok JSON `promes-json` (atau `json` berisi sem1/sem2) dari output AI.
   */
  function extractPromesJsonFromText(md) {
    const text = String(md || '');
    const regex = new RegExp(FENCE + '(?:promes-json|json)\\s*\\r?\\n([\\s\\S]*?)\\r?\\n' + FENCE, 'i');
    const match = text.match(regex);
    if (!match) return { data: null, remainingMarkdown: text };

    try {
      // Bersihkan trailing comma yang kadang muncul di output LLM
      const cleanedJson = match[1].replace(/,\s*([}\]])/g, '$1').trim();
      const parsed = JSON.parse(cleanedJson);
      if (parsed && (Array.isArray(parsed.sem1) || Array.isArray(parsed.sem2))) {
        const remaining = (text.slice(0, match.index) + '\n' + text.slice(match.index + match[0].length)).trim();
        return { data: parsed, remainingMarkdown: remaining };
      }
    } catch (err) {
      console.warn('[PROMES Parser] Gagal parse blok promes-json, beralih ke fallback tabel:', err);
    }
    return { data: null, remainingMarkdown: text };
  }

  /**
   * Fallback bila AI tidak menghasilkan blok promes-json (misalnya draf lama berupa tabel Markdown).
   */
  function parsePromesRowsFromMarkdownFallback(md) {
    const cal = getSafeCalendar();
    const lines = String(md || '').split(/\r?\n/);
    const result = { sem1: [], sem2: [], catatan: '' };
    let activeSem = 'sem1';
    let c1 = 1;
    let c2 = 1;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (/semester\s*(2|ii\b|genap)/i.test(line)) activeSem = 'sem2';
      else if (/semester\s*(1|i\b|ganjil)/i.test(line)) activeSem = 'sem1';

      if (!line.startsWith('|') || !line.endsWith('|')) continue;
      const cells = splitTableCells(line).map(stripMarkdownInline);
      if (cells.length < 3) continue;
      if (cells.every(function (c) { return /^:?-{2,}:?$/.test(c) || c === ''; })) continue;

      const joined = cells.join(' ').toLowerCase();
      if (/^(no\b|kode\b)/.test(cells[0].toLowerCase()) || /jumlah|total|rekapitulasi|bulan|minggu efektif/.test(joined)) {
        continue;
      }

      let kode = '';
      let bestText = '';
      let detectedJp = 0;

      cells.forEach(function (c, idx) {
        if (!kode && /^(tp|kd|bab|unit)?\s*\d+(\.\d+)?$/i.test(c) && idx <= 2) kode = c;
        if (c.length > bestText.length && !/^\d+(\s*jp)?$/i.test(c)) bestText = c;
        if (idx >= 2 && idx <= 6 && !detectedJp) {
          const m = c.match(/^(\d{1,2})(?:\s*jp)?$/i);
          if (m) {
            const val = Number(m[1]);
            if (val >= 1 && val <= 48) detectedJp = val;
          }
        }
      });

      if (!bestText || bestText.length < 4) continue;
      if (!kode) kode = activeSem === 'sem1' ? ('TP 1.' + c1++) : ('TP 2.' + c2++);

      result[activeSem].push({
        kode: kode,
        materi: bestText,
        tp: '',
        jp: detectedJp || cal.jpPerWeek * 2
      });
    }
    return result;
  }

  /**
   * Menormalisasi jumlah JP tiap item agar jumlah akhirnya PERSIS sama dengan
   * totalSemJp (minggu Efektif EF × JP per minggu).
   */
  function normalizeSemesterItems(rawItems, totalSemJp, jpPerWeek, semNum) {
    let items = Array.isArray(rawItems)
      ? rawItems.filter(function (x) {
          return x && (String(x.materi || '').trim() || String(x.tp || '').trim());
        }).map(function (x, idx) {
          return {
            kode: String(x.kode || ('TP ' + semNum + '.' + (idx + 1))).trim(),
            materi: String(x.materi || x.tp || ('Materi Pokok ' + (idx + 1))).trim(),
            tp: String(x.tp || '').trim(),
            jp: Math.max(1, parseNumericJp(x.jp, jpPerWeek))
          };
        })
      : [];

    if (!items.length) {
      const blocks = Math.max(3, Math.min(6, Math.round(totalSemJp / Math.max(4, jpPerWeek * 2)) || 4));
      for (let i = 0; i < blocks; i++) {
        items.push({
          kode: 'TP ' + semNum + '.' + (i + 1),
          materi: 'Lingkup Materi ' + (i + 1) + ' Semester ' + semNum,
          tp: 'Sesuai alokasi minggu efektif kalender sekolah',
          jp: Math.max(1, Math.floor(totalSemJp / blocks))
        });
      }
    }

    if (totalSemJp <= 0) {
      items.forEach(function (it) {
        it.jp = 0;
        it.pertemuan = 0;
      });
      return items;
    }

    if (items.length > totalSemJp) {
      items = items.slice(0, totalSemJp);
    }

    const currentSum = items.reduce(function (acc, it) { return acc + it.jp; }, 0);
    if (currentSum !== totalSemJp) {
      const scaled = items.map(function (it) {
        return Math.max(1, Math.round((it.jp / Math.max(1, currentSum)) * totalSemJp));
      });
      let diff = totalSemJp - scaled.reduce(function (a, b) { return a + b; }, 0);
      let guard = 0;

      while (diff !== 0 && guard < 600) {
        guard++;
        if (diff > 0) {
          scaled[(guard - 1) % scaled.length] += 1;
          diff -= 1;
        } else {
          let maxIdx = -1;
          let maxVal = 1;
          for (let j = 0; j < scaled.length; j++) {
            if (scaled[j] > maxVal) {
              maxVal = scaled[j];
              maxIdx = j;
            }
          }
          if (maxIdx < 0) break;
          scaled[maxIdx] -= 1;
          diff += 1;
        }
      }
      items.forEach(function (it, idx) { it.jp = scaled[idx]; });
    }

    return items;
  }

  /**
   * Memetakan daftar TP/Materi secara berurutan ke 30 slot minggu (6 bulan × M1–M5)
   * sekaligus menghasilkan daftar jadwal rinci per pertemuan (P1, P2, ...).
   */
  function allocateItemsToCalendarSlots(rawItems, semRows, jpPerWeek, meetPerWeek, jpMinutes, semNum) {
    const jpw = Math.max(1, Number(jpPerWeek) || 4);
    const mpw = Math.max(1, Number(meetPerWeek) || 2);
    const mins = Math.max(25, Number(jpMinutes) || 40);
    const weekMeetPattern = splitJpAcrossMeetings(jpw, mpw);
    const meetPatternLabel = formatMeetingJpPattern(weekMeetPattern);

    const slots = [];
    let efWeeks = 0, stsWeeks = 0, asasWeeks = 0, lbWeeks = 0, kgWeeks = 0;

    (semRows || []).forEach(function (mRow, mIdx) {
      const weeks = Array.isArray(mRow.weeks) ? mRow.weeks : ['EF', 'EF', 'EF', 'EF', 'EF'];
      for (let wIdx = 0; wIdx < 5; wIdx++) {
        const st = weeks[wIdx] || 'LB';
        if (st === 'EF') efWeeks++;
        else if (st === 'STS') stsWeeks++;
        else if (st === 'ASAS') asasWeeks++;
        else if (st === 'KG') kgWeeks++;
        else lbWeeks++;

        slots.push({
          slotIdx: slots.length,
          monthIdx: mIdx,
          monthName: mRow.month || ('Bulan ' + (mIdx + 1)),
          monthShort: String(mRow.month || '').split(' ')[0].slice(0, 3).toUpperCase(),
          weekNum: wIdx + 1,
          status: st,
          remainingJp: st === 'EF' ? jpw : 0,
          totalJpAssigned: 0
        });
      }
    });

    const totalSemJp = efWeeks * jpw;
    const totalSemMeetings = efWeeks * mpw;
    const items = normalizeSemesterItems(rawItems, totalSemJp, jpw, semNum);

    // Bangun slot pertemuan P1..PN khusus untuk minggu berstatus EF
    const meetingSlots = [];
    let pNum = 1;
    slots.forEach(function (sl) {
      if (sl.status !== 'EF') return;
      weekMeetPattern.forEach(function (mJp) {
        meetingSlots.push({
          pertKe: pNum++,
          slotIdx: sl.slotIdx,
          monthName: sl.monthName,
          monthShort: sl.monthShort,
          weekNum: sl.weekNum,
          jp: mJp,
          remainingJp: mJp,
          tpCodes: [],
          materis: []
        });
      });
    });

    // Distribusi JP tiap TP ke slot minggu dan slot pertemuan secara sinkron
    let slotCursor = 0;
    let meetCursor = 0;
    items.forEach(function (it, idx) {
      it.colorAlt = idx % 2 === 1;
      it.weekAlloc = {};
      it.meetingNums = [];
      it.meetingJpList = [];

      let needW = it.jp;
      while (needW > 0 && slotCursor < slots.length) {
        while (slotCursor < slots.length && (slots[slotCursor].status !== 'EF' || slots[slotCursor].remainingJp <= 0)) {
          slotCursor++;
        }
        if (slotCursor >= slots.length) break;
        const sl = slots[slotCursor];
        const take = Math.min(needW, sl.remainingJp);
        it.weekAlloc[sl.slotIdx] = (it.weekAlloc[sl.slotIdx] || 0) + take;
        sl.remainingJp -= take;
        sl.totalJpAssigned += take;
        needW -= take;
      }

      let needM = it.jp;
      while (needM > 0 && meetCursor < meetingSlots.length) {
        while (meetCursor < meetingSlots.length && meetingSlots[meetCursor].remainingJp <= 0) {
          meetCursor++;
        }
        if (meetCursor >= meetingSlots.length) break;
        const ms = meetingSlots[meetCursor];
        const takeM = Math.min(needM, ms.remainingJp);
        ms.remainingJp -= takeM;
        if (!ms.tpCodes.includes(it.kode)) ms.tpCodes.push(it.kode);
        ms.materis.push(it.materi + (takeM < ms.jp ? (' (' + takeM + ' JP)') : ''));
        if (!it.meetingNums.includes(ms.pertKe)) it.meetingNums.push(ms.pertKe);
        it.meetingJpList.push(takeM);
        needM -= takeM;
      }

      it.pertemuan = it.meetingNums.length;
      it.pertRange = it.meetingNums.length === 1
        ? ('P' + it.meetingNums[0])
        : (it.meetingNums.length > 1
          ? ('P' + it.meetingNums[0] + '-P' + it.meetingNums[it.meetingNums.length - 1])
          : '-');

      const uniqJps = Array.from(new Set(it.meetingJpList));
      it.jpPerPertLabel = uniqJps.length === 1
        ? (uniqJps[0] + ' JP')
        : (uniqJps.length > 1 ? (uniqJps.join('/') + ' JP') : meetPatternLabel);
    });

    return {
      slots: slots,
      items: items,
      meetingSlots: meetingSlots,
      stats: {
        totalWeeks: slots.length,
        efWeeks: efWeeks,
        nonEfWeeks: stsWeeks + asasWeeks + lbWeeks + kgWeeks,
        stsWeeks: stsWeeks,
        asasWeeks: asasWeeks,
        lbWeeks: lbWeeks,
        kgWeeks: kgWeeks,
        totalSemJp: totalSemJp,
        totalSemMeetings: totalSemMeetings,
        jpPerWeek: jpw,
        meetPerWeek: mpw,
        jpMinutes: mins,
        meetPatternLabel: meetPatternLabel
      }
    };
  }

  /**
   * Titik masuk utama perhitungan PROMES dari draf Markdown / JSON AI.
   */
  function buildPromesModelFromMarkdown(rawMd) {
    const md = cleanAiMarkdownOutput(rawMd);
    const cal = getSafeCalendar();
    const extracted = extractPromesJsonFromText(md);
    const parsedData = extracted.data || parsePromesRowsFromMarkdownFallback(md);

    const alloc1 = allocateItemsToCalendarSlots(
      parsedData.sem1,
      cal.sem1,
      cal.jpPerWeek,
      cal.meetPerWeek,
      cal.jpMinutes,
      1
    );
    const alloc2 = allocateItemsToCalendarSlots(
      parsedData.sem2,
      cal.sem2,
      cal.jpPerWeek,
      cal.meetPerWeek,
      cal.jpMinutes,
      2
    );

    return {
      alloc1: alloc1,
      alloc2: alloc2,
      sem1Months: cal.sem1,
      sem2Months: cal.sem2,
      catatan: String(parsedData.catatan || '').trim(),
      tailMarkdown: extracted.data ? extracted.remainingMarkdown : ''
    };
  }

  // ---------------------- 5. EKSPOR NAMESPACE ----------------------
  AG.exporterCore = {
    PROMES_COLORS: PROMES_COLORS,
    getSafeCalendar: getSafeCalendar,
    getCalendarSummary: getCalendarSummary,
    buildExportFileMeta: buildExportFileMeta,
    cleanAiMarkdownOutput: cleanAiMarkdownOutput,
    classifyVisualFence: classifyVisualFence,
    extractVisualBlockCaption: extractVisualBlockCaption,
    isLikelyInlineLatex: isLikelyInlineLatex,
    formatLatexReadable: formatLatexReadable,
    stripMarkdownInline: stripMarkdownInline,
    parseInlineRuns: parseInlineRuns,
    parseMarkdownToBlocks: parseMarkdownToBlocks,
    isCenterColumnHeader: isCenterColumnHeader,
    computeProportionalColumnWeights: computeProportionalColumnWeights,
    detectDocumentExportSpecs: detectDocumentExportSpecs,
    splitJpAcrossMeetings: splitJpAcrossMeetings,
    formatMeetingJpPattern: formatMeetingJpPattern,
    buildPromesModelFromMarkdown: buildPromesModelFromMarkdown
  };

  // Daftarkan ke AG.exporter agar js/05-pipeline.js langsung menampilkan
  // deteksi Auto-Landscape dan kartu rekap PROMES EF tanpa menunggu 06b–06d
  AG.exporter = Object.assign(AG.exporter || {}, {
    detectDocumentExportSpecs: detectDocumentExportSpecs,
    buildPromesModelFromMarkdown: buildPromesModelFromMarkdown
  });
})(window);
