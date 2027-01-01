/* ============================================================================
   AdminGuru Pro 2026 — js/06c-export-pdf.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Membangun file PDF vektor siap cetak (jsPDF + jsPDF-AutoTable)
     dengan tata letak A4 / F4 & Auto-Landscape identik dengan js/06b-export-docx.js
   - Menyematkan Kop Surat resmi 1 atau 2 baris instansi (Dinas + Cabang Dinas
     Opsional) dengan Logo Dinas kiri & Logo Sekolah kanan + garis ganda
   - Menyusun Kotak Identitas Perangkat Ajar (sinkron Tahun Ajaran dinamis
     Kalender Global), Tabel Proporsional (ulang <thead>, anti-gap baris panjang)
     dan Blok Tanda Tangan utuh (tidak terpotong antar halaman)
   - Merender matriks PROMES 36 kolom penuh warna (sinkron minggu EF kalender)
     lengkap dengan legenda warna vektor, jadwal per pertemuan & rekap tahunan
   - Mendukung Paket 2 Visual: Formula Matematika & Fisika 300 DPI, Grafik
     chart-json, Diagram SVG, Auto-Render Ilustrasi Edukatif AI (dengan fallback
     Kartu Visual Edukatif), serta Kotak Stimulus / Rumus / Kutipan
   - Menambahkan running header halaman 2+ & footer "Halaman X dari Y" akurat
   - Mendaftarkan generatePdfBlobForStage & exportStagePdf ke AG.exporter
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const state = AG.state || {};
  const U = AG.util || {};
  const CORE = AG.exporterCore;

  // Jarak cadangan untuk running header (hal 2+) & footer nomor halaman (mm)
  const HEADER_BAND_MM = 6.5;
  const FOOTER_BAND_MM = 7.5;

  // ---------------------- 1. PALET WARNA & SANITASI TEKS ----------------------
  function getPalettes() {
    if (CORE && CORE.PROMES_COLORS) return CORE.PROMES_COLORS;
    return {
      metaHeader: { rgb: [30, 41, 59] },
      monthEven:  { rgb: [30, 58, 138] },
      monthOdd:   { rgb: [15, 118, 110] },
      weekHeader: { rgb: [241, 245, 249] },
      efCellA:    { rgb: [134, 239, 172], textRgb: [5, 46, 22] },
      efCellB:    { rgb: [110, 231, 183], textRgb: [5, 46, 22] },
      efTotal:    { rgb: [187, 247, 208], textRgb: [5, 46, 22] },
      totalRow:   { rgb: [226, 232, 240], textRgb: [15, 23, 42] },
      meetTint:   { rgb: [236, 253, 245], textRgb: [6, 95, 70] },
      status: {
        STS:  { rgb: [253, 224, 71],  textRgb: [113, 63, 18], short: 'ST' },
        ASAS: { rgb: [147, 197, 253], textRgb: [30, 58, 138], short: 'AS' },
        LB:   { rgb: [252, 165, 165], textRgb: [127, 29, 29], short: 'LB' },
        KG:   { rgb: [203, 213, 225], textRgb: [51, 65, 85],  short: 'KG' }
      }
    };
  }

  /**
   * Menormalisasi karakter Unicode di luar WinAnsiEncoding (Helvetica/Times bawaan jsPDF)
   * termasuk simbol Yunani & operator fisika/matematika agar tidak hilang atau rusak di PDF.
   */
  function sanitizePdfText(str) {
    return String(str == null ? '' : str)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[→➜➔⟶]/g, '->')
      .replace(/[⇒]/g, '=>')
      .replace(/[←⟵]/g, '<-')
      .replace(/[↔⇄]/g, '<->')
      .replace(/[≥]/g, '>=')
      .replace(/[≤]/g, '<=')
      .replace(/[≠]/g, '!=')
      .replace(/[≈]/g, '~')
      .replace(/[≡]/g, '===')
      .replace(/[∝]/g, '~')
      .replace(/[∞]/g, 'tak hingga')
      .replace(/[√]/g, 'sqrt')
      .replace(/[π]/g, 'pi')
      .replace(/[Δ]/g, 'Delta ')
      .replace(/[θ]/g, 'theta')
      .replace(/[α]/g, 'alpha')
      .replace(/[β]/g, 'beta')
      .replace(/[γ]/g, 'gamma')
      .replace(/[δ]/g, 'delta')
      .replace(/[λ]/g, 'lambda')
      .replace(/[ρ]/g, 'rho')
      .replace(/[σ]/g, 'sigma')
      .replace(/[Σ∑]/g, 'Sigma ')
      .replace(/[∫]/g, 'Integral ')
      .replace(/[ω]/g, 'omega')
      .replace(/[Ω]/g, 'Ohm')
      .replace(/[φ]/g, 'phi')
      .replace(/[η]/g, 'eta')
      .replace(/[τ]/g, 'tau')
      .replace(/[∠]/g, 'sudut ')
      .replace(/[⊥]/g, ' tegak lurus ')
      .replace(/[∥]/g, ' // ')
      .replace(/[✓✔☑]/g, '[v]')
      .replace(/[✗✘☒]/g, '[x]')
      .replace(/[★☆]/g, '*')
      .replace(/[▪▸►●◦]/g, '•')
      // Hapus emoji / pasangan surrogate di luar BMP yang tidak didukung font standar jsPDF
      .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
      .replace(/[^\x0A\x0D\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, '');
  }

  function detectPdfImageFormat(dataUrl) {
    const s = String(dataUrl || '');
    if (/^data:image\/jpe?g/i.test(s)) return 'JPEG';
    if (/^data:image\/webp/i.test(s)) return 'WEBP';
    return 'PNG';
  }

  function normalizeWidthsMm(widths, targetTotal) {
    if (!Array.isArray(widths) || !widths.length) return [];
    const out = widths.map(function (w) { return Number(w) || 1; });
    const sum = out.reduce(function (a, b) { return a + b; }, 0);
    const diff = targetTotal - sum;
    if (Math.abs(diff) > 0.001) {
      let widestIdx = 0;
      for (let i = 1; i < out.length; i++) {
        if (out[i] > out[widestIdx]) widestIdx = i;
      }
      out[widestIdx] = Math.max(4, out[widestIdx] + diff);
    }
    return out;
  }

  function ptToMm(pt) {
    return Number(pt || 10) * 0.352778;
  }

  function getLastTableEndY(doc, fallbackY) {
    if (doc && doc.lastAutoTable && typeof doc.lastAutoTable.finalY === 'number') {
      return doc.lastAutoTable.finalY;
    }
    return fallbackY;
  }

  /**
   * Memisahkan teks Instansi menjadi Baris 1 (Dinas) dan Baris 2 (Cabang Dinas Opsional)
   * secara native agar tercetak rapi dan proporsional di PDF (identik dengan 06b DOCX).
   */
  function parseSchoolInstansiLines(school) {
    const s = school || {};
    const rawInst = String(s.instansi || 'DINAS PENDIDIKAN');
    let baris1 = rawInst.trim();
    let baris2 = String(s.instansiCabang || '').trim();

    if (rawInst.indexOf('\n') !== -1) {
      const parts = rawInst.split(/\r?\n/).map(function (p) { return p.trim(); }).filter(Boolean);
      baris1 = parts[0] || 'DINAS PENDIDIKAN';
      if (parts.length > 1) {
        baris2 = parts.slice(1).join(' ');
      }
    }
    return {
      baris1: baris1 || 'DINAS PENDIDIKAN',
      baris2: baris2
    };
  }

  /**
   * Mengekstrak pasangan tahun Semester 1 & Semester 2 secara dinamis (mis. 2027 & 2028)
   * mengikuti Kalender Pendidikan Multi-Tahun.
   */
  function extractSemesterYearPair(meta, pm) {
    const yrStr = String((meta && meta.year) || (state.DB && state.DB.school && state.DB.school.year) || '2026/2027');
    const m = yrStr.match(/(20\d{2})\s*[\/\-]\s*(20\d{2})/);
    if (m) return { y1: m[1], y2: m[2] };
    const m1 = pm && pm.sem1Months && pm.sem1Months[0] && String(pm.sem1Months[0].month || '').match(/(20\d{2})/);
    const m2 = pm && pm.sem2Months && pm.sem2Months[0] && String(pm.sem2Months[0].month || '').match(/(20\d{2})/);
    return {
      y1: m1 ? m1[1] : '2026',
      y2: m2 ? m2[1] : '2027'
    };
  }

  // ---------------------- 2. KONTEKS HALAMAN & PENATAAN TEKS ----------------------
  function createPdfLayoutContext(doc, specs, meta) {
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const marginX = specs.marginXMm;
    const contentW = Math.max(60, pageW - marginX * 2);
    const topPage1 = specs.marginTopMm;
    const topNext = specs.marginTopMm + HEADER_BAND_MM;
    const bottomLimit = pageH - specs.marginBottomMm - FOOTER_BAND_MM;

    return {
      doc: doc,
      specs: specs,
      meta: meta,
      bodyFont: specs.pdfFont || 'helvetica',
      fontScale: specs.fontScale || 1.0,
      lineScale: specs.lineScale || 1.0,
      pageW: pageW,
      pageH: pageH,
      marginX: marginX,
      contentW: contentW,
      topPage1: topPage1,
      topNext: topNext,
      bottomLimit: bottomLimit,
      y: topPage1,
      newPage: function () {
        doc.addPage([pageW, pageH], specs.orientation);
        this.y = topNext;
      },
      ensureSpace: function (neededMm) {
        if (this.y + neededMm > this.bottomLimit && this.y > topNext + 2) {
          this.newPage();
          return true;
        }
        return false;
      },
      /**
       * Mengembalikan opsi margin standar autoTable agar header ulangan di halaman 2+
       * tidak pernah bertumpuk dengan running header atau footer.
       */
      tableMargin: function () {
        return {
          top: topNext,
          left: marginX,
          right: marginX,
          bottom: specs.marginBottomMm + FOOTER_BAND_MM
        };
      }
    };
  }

  /**
   * Memecah array inline runs (bold/italic/code/math) menjadi baris-baris kata presisi
   * terhadap batas lebar kolom (maxWidthMm) agar teks rapi tanpa tumpang tindih.
   */
  function wrapStyledRuns(doc, runs, maxWidthMm, baseFontSize, defaultStyle, bodyFont) {
    const tokens = [];
    const safeRuns = Array.isArray(runs) && runs.length
      ? runs
      : [{ text: '', bold: false, italic: false, code: false }];
    const baseFam = bodyFont || 'helvetica';

    safeRuns.forEach(function (r) {
      const style = r.bold
        ? (r.italic || r.math ? 'bolditalic' : 'bold')
        : (r.italic || r.math ? 'italic' : (defaultStyle || 'normal'));
      const font = r.code ? 'courier' : (r.math ? 'times' : baseFam);
      const fontSize = r.code ? Math.max(6.5, baseFontSize - 0.8) : baseFontSize;
      const cleaned = sanitizePdfText(r.text);
      const rawLines = cleaned.split('\n');

      doc.setFont(font, style);
      doc.setFontSize(fontSize);

      rawLines.forEach(function (seg, lineIdx) {
        if (lineIdx > 0) tokens.push({ newline: true });
        if (!seg) return;
        const parts = seg.match(/\S+|\s+/g) || [];
        parts.forEach(function (p) {
          const isSpace = /^\s+$/.test(p);
          const w = doc.getTextWidth(p);
          tokens.push({
            text: p,
            isSpace: isSpace,
            font: font,
            style: style,
            fontSize: fontSize,
            code: Boolean(r.code),
            width: w
          });
        });
      });
    });

    const lines = [[]];
    let curW = 0;

    function pushNewLine() {
      const cur = lines[lines.length - 1];
      while (cur.length && cur[cur.length - 1].isSpace) {
        cur.pop();
      }
      lines.push([]);
      curW = 0;
    }

    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (tk.newline) {
        pushNewLine();
        continue;
      }

      const curLine = lines[lines.length - 1];
      if (tk.isSpace && curLine.length === 0) continue;

      if (!tk.isSpace && curLine.length > 0 && curW + tk.width > maxWidthMm) {
        pushNewLine();
      }

      // Tangani token kata/URL sangat panjang melebihi 1 baris
      if (!tk.isSpace && tk.width > maxWidthMm && lines[lines.length - 1].length === 0) {
        doc.setFont(tk.font, tk.style);
        doc.setFontSize(tk.fontSize);
        const chunks = doc.splitTextToSize(tk.text, maxWidthMm);
        chunks.forEach(function (ch, cIdx) {
          if (cIdx > 0) pushNewLine();
          const cw = doc.getTextWidth(ch);
          lines[lines.length - 1].push({
            text: ch,
            isSpace: false,
            font: tk.font,
            style: tk.style,
            fontSize: tk.fontSize,
            code: tk.code,
            width: cw
          });
          curW += cw;
        });
        continue;
      }

      lines[lines.length - 1].push(tk);
      curW += tk.width;
    }

    const last = lines[lines.length - 1];
    while (last.length && last[last.length - 1].isSpace) last.pop();
    return lines;
  }

  /**
   * Merender baris-baris inline run ke dokumen PDF beserta perpindahan halaman otomatis.
   */
  function drawStyledParagraph(ctx, textOrRuns, opts) {
    const o = opts || {};
    const doc = ctx.doc;
    const fontSize = o.fontSize || 9.2;
    const lineH = o.lineH || ptToMm(fontSize) * 1.42;
    const startX = o.x != null ? o.x : ctx.marginX;
    const maxW = o.maxW != null ? o.maxW : ctx.contentW;
    const align = o.align || 'left';
    const color = o.color || [17, 24, 39];
    const defaultStyle = o.bold ? 'bold' : (o.italic ? 'italic' : 'normal');

    const runs = Array.isArray(textOrRuns)
      ? textOrRuns
      : (CORE ? CORE.parseInlineRuns(textOrRuns) : [{ text: String(textOrRuns || ''), bold: false, italic: false, code: false }]);

    const lines = wrapStyledRuns(doc, runs, maxW, fontSize, defaultStyle, ctx.bodyFont);

    if (o.spaceBefore) ctx.y += o.spaceBefore;

    for (let li = 0; li < lines.length; li++) {
      ctx.ensureSpace(lineH + 0.6);
      const lineTokens = lines[li];
      const baselineY = ctx.y + ptToMm(fontSize) * 0.92;
      const lineTotalW = lineTokens.reduce(function (acc, tk) { return acc + tk.width; }, 0);

      let cursorX = startX;
      if (align === 'center') cursorX = startX + Math.max(0, (maxW - lineTotalW) / 2);
      else if (align === 'right') cursorX = startX + Math.max(0, maxW - lineTotalW);

      for (let ti = 0; ti < lineTokens.length; ti++) {
        const tk = lineTokens[ti];
        if (tk.code) {
          doc.setFillColor(241, 245, 249);
          doc.rect(cursorX - 0.3, ctx.y + 0.25, tk.width + 0.6, ptToMm(fontSize) * 1.12, 'F');
        }
        doc.setFont(tk.font, tk.style);
        doc.setFontSize(tk.fontSize);
        doc.setTextColor(color[0], color[1], color[2]);
        doc.text(tk.text, cursorX, baselineY);
        cursorX += tk.width;
      }

      ctx.y += lineH;
    }

    if (o.spaceAfter) ctx.y += o.spaceAfter;
  }

  // ---------------------- 3. KOP SURAT (1 ATAU 2 BARIS INSTANSI), IDENTITAS & TTD ----------------------
  function drawKopSurat(ctx, logoDinasInfo, logoSekolahInfo) {
    const doc = ctx.doc;
    const s = (state.DB && state.DB.school) || {};
    const inst = parseSchoolInstansiLines(s);
    const maxLogoMm = Math.min(20, Math.max(12, Number(s.logoSize || 68) * 0.24));
    const hasLeft = Boolean(logoDinasInfo && logoDinasInfo.dataUrl);
    const hasRight = Boolean(logoSekolahInfo && logoSekolahInfo.dataUrl);
    const sidePad = (hasLeft || hasRight) ? (maxLogoMm + 4) : 0;

    const topY = ctx.y;
    const textCenterX = ctx.marginX + ctx.contentW / 2;
    const textMaxW = Math.max(60, ctx.contentW - sidePad * 2);

    const inst1Txt = sanitizePdfText(inst.baris1.toUpperCase());
    const inst2Txt = inst.baris2 ? sanitizePdfText(inst.baris2.toUpperCase()) : '';
    const nameTxt = sanitizePdfText(String(s.name || 'NAMA SEKOLAH').toUpperCase());
    const addrTxt = sanitizePdfText(String(s.address || '-') + (s.npsn ? ' • NPSN: ' + s.npsn : ''));
    const fFam = ctx.bodyFont || 'helvetica';

    doc.setFont(fFam, 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 41, 59);
    const inst1Lines = doc.splitTextToSize(inst1Txt, textMaxW);
    const inst2Lines = inst2Txt ? doc.splitTextToSize(inst2Txt, textMaxW) : [];

    doc.setFont(fFam, 'bold');
    doc.setFontSize(12.8);
    doc.setTextColor(0, 0, 0);
    const nameLines = doc.splitTextToSize(nameTxt, textMaxW);

    doc.setFont(fFam, 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(51, 65, 85);
    const addrLines = doc.splitTextToSize(addrTxt, textMaxW);

    const textBlockH =
      (inst1Lines.length * 3.85) +
      (inst2Lines.length ? (inst2Lines.length * 3.85 + 0.3) : 0) +
      (nameLines.length * 5.0) +
      (addrLines.length * 3.55);
    const blockH = Math.max(textBlockH + 2.2, (hasLeft || hasRight) ? (maxLogoMm + 1.2) : 14);

    function renderLogo(info, alignRight) {
      try {
        const ratio = Math.max(0.25, info.width / Math.max(1, info.height));
        let lw = maxLogoMm;
        let lh = maxLogoMm;
        if (ratio >= 1) lh = Math.max(6, maxLogoMm / ratio);
        else lw = Math.max(6, maxLogoMm * ratio);
        const lx = alignRight ? (ctx.marginX + ctx.contentW - lw) : ctx.marginX;
        const ly = topY + Math.max(0, (blockH - lh) / 2) - 0.5;
        doc.addImage(info.dataUrl, detectPdfImageFormat(info.dataUrl), lx, ly, lw, lh, undefined, 'FAST');
      } catch (err) {
        console.warn('[Export PDF] Logo dilewati karena format tidak didukung:', err);
      }
    }

    if (hasLeft) renderLogo(logoDinasInfo, false);
    if (hasRight) renderLogo(logoSekolahInfo, true);

    let ty = topY + Math.max(3.0, (blockH - textBlockH) / 2 + 2.4);
    doc.setFont(fFam, 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 41, 59);
    doc.text(inst1Lines, textCenterX, ty, { align: 'center' });
    ty += inst1Lines.length * 3.85 + (inst2Lines.length ? 0.3 : 0.7);

    if (inst2Lines.length) {
      doc.setFont(fFam, 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(30, 41, 59);
      doc.text(inst2Lines, textCenterX, ty, { align: 'center' });
      ty += inst2Lines.length * 3.85 + 0.7;
    }

    doc.setFont(fFam, 'bold');
    doc.setFontSize(12.8);
    doc.setTextColor(0, 0, 0);
    doc.text(nameLines, textCenterX, ty, { align: 'center' });
    ty += nameLines.length * 4.85;

    doc.setFont(fFam, 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(51, 65, 85);
    doc.text(addrLines, textCenterX, ty, { align: 'center' });

    // Garis ganda resmi bawah Kop Surat
    const ruleY = topY + blockH + 1.2;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.7);
    doc.line(ctx.marginX, ruleY, ctx.marginX + ctx.contentW, ruleY);
    doc.setLineWidth(0.25);
    doc.line(ctx.marginX, ruleY + 0.95, ctx.marginX + ctx.contentW, ruleY + 0.95);

    ctx.y = ruleY + 4.4;
  }

  function drawDocumentTitleBanner(ctx, titleText) {
    const doc = ctx.doc;
    const clean = sanitizePdfText(String(titleText || '').toUpperCase());
    doc.setFont(ctx.bodyFont || 'helvetica', 'bold');
    doc.setFontSize(11.5 * ctx.fontScale);
    doc.setTextColor(0, 0, 0);
    const lines = doc.splitTextToSize(clean, ctx.contentW);
    const blockH = lines.length * 4.9 + 2.5;
    ctx.ensureSpace(blockH + 4);

    doc.text(lines, ctx.marginX + ctx.contentW / 2, ctx.y + 3.8, { align: 'center' });
    const lineY = ctx.y + lines.length * 4.9 + 0.9;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.45);
    doc.line(ctx.marginX, lineY, ctx.marginX + ctx.contentW, lineY);
    ctx.y = lineY + 3.0;
  }

  function drawSectionAccentHeading(ctx, text, opts) {
    const o = opts || {};
    const doc = ctx.doc;
    const clean = sanitizePdfText(text);
    const fontSize = o.fontSize || 9.8;
    const color = o.accentRgb || [30, 58, 138];
    const padY = o.fillRgb ? 1.5 : 0.4;

    doc.setFont(ctx.bodyFont || 'helvetica', 'bold');
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(clean, ctx.contentW - 5.5);
    const textH = lines.length * (ptToMm(fontSize) * 1.32);
    const boxH = textH + padY * 2;

    if (o.pageBreakBefore) {
      ctx.newPage();
    } else {
      ctx.ensureSpace(boxH + (o.keepWithNextMm || 14));
    }

    if (o.spaceBefore) ctx.y += o.spaceBefore;

    if (o.fillRgb) {
      doc.setFillColor(o.fillRgb[0], o.fillRgb[1], o.fillRgb[2]);
      doc.rect(ctx.marginX, ctx.y, ctx.contentW, boxH, 'F');
    }

    doc.setFillColor(color[0], color[1], color[2]);
    doc.rect(ctx.marginX, ctx.y, 1.15, boxH, 'F');

    doc.setFont(ctx.bodyFont || 'helvetica', 'bold');
    doc.setFontSize(fontSize);
    doc.setTextColor(15, 23, 42);
    doc.text(lines, ctx.marginX + 3.2, ctx.y + padY + ptToMm(fontSize) * 0.92);

    ctx.y += boxH + (o.spaceAfter != null ? o.spaceAfter : 2.2);
  }

  function drawIdentityTable(ctx, meta) {
    const doc = ctx.doc;
    const s = (state.DB && state.DB.school) || {};
    const reg = (state.DB && state.DB.regulation) || {};
    const cal = CORE ? CORE.getCalendarSummary() : {
      s1: { jp: 0 }, s2: { jp: 0 }, jpPerWeek: 4, meetPerWeek: 2, jpMinutes: 40
    };
    const activeYear = (meta && meta.year) || cal.academicYear || s.year || '2026/2027';

    const cw = normalizeWidthsMm(
      [ctx.contentW * 0.16, ctx.contentW * 0.34, ctx.contentW * 0.17, ctx.contentW * 0.33],
      ctx.contentW
    );

    const rows = [
      [
        'Satuan Pendidikan',
        sanitizePdfText(s.name || '-'),
        'Tahun Ajaran',
        sanitizePdfText(activeYear + ' • ' + (reg.skUtama || 'BKPDM 020/2026'))
      ],
      [
        'Mata Pelajaran',
        sanitizePdfText(meta.mapel || '-'),
        'Jenjang / Kls / Fase',
        sanitizePdfText((meta.jenjang || 'SMP') + ' / Kelas ' + (meta.kelas || '-') + ' / Fase ' + (meta.fase || 'D'))
      ],
      [
        'Guru Pengampu',
        sanitizePdfText(meta.teacherName || '-'),
        'Alokasi Kalender',
        sanitizePdfText(cal.jpPerWeek + ' JP/mgg (' + cal.meetPerWeek + ' pert × ' + cal.jpMinutes + '\') • S1: ' + cal.s1.jp + ' JP | S2: ' + cal.s2.jp + ' JP')
      ]
    ];

    doc.autoTable({
      startY: ctx.y,
      body: rows,
      theme: 'grid',
      margin: ctx.tableMargin(),
      tableWidth: ctx.contentW,
      styles: {
        font: ctx.bodyFont || 'helvetica',
        fontSize: (ctx.specs.orientation === 'landscape' ? 7.6 : 8.0) * ctx.fontScale,
        textColor: [17, 24, 39],
        lineColor: [100, 116, 139],
        lineWidth: 0.18,
        cellPadding: { top: 1.5 * ctx.lineScale, right: 2.2, bottom: 1.5 * ctx.lineScale, left: 2.2 },
        valign: 'middle'
      },
      columnStyles: {
        0: { cellWidth: cw[0], fillColor: [241, 245, 249], fontStyle: 'bold' },
        1: { cellWidth: cw[1] },
        2: { cellWidth: cw[2], fillColor: [241, 245, 249], fontStyle: 'bold' },
        3: { cellWidth: cw[3] }
      },
      rowPageBreak: 'avoid'
    });

    ctx.y = getLastTableEndY(doc, ctx.y) + 3.5;
  }

  function drawSignatureBlock(ctx, meta) {
    const doc = ctx.doc;
    const s = (state.DB && state.DB.school) || {};
    const activeYear = (meta && meta.year) || s.year || '2026/2027';
    const neededH = 34;
    ctx.ensureSpace(neededH);
    ctx.y += 5;

    const topY = ctx.y;
    const colW = ctx.contentW / 2;
    const leftX = ctx.marginX + 2;
    const rightX = ctx.marginX + colW + 4;

    const kepsekName = sanitizePdfText(s.kepsek || '-');
    const kepsekNip = sanitizePdfText('NIP. ' + (s.kepsekNip || '-'));
    const cityDate = sanitizePdfText((s.city || 'Kota') + ', Tahun Ajaran ' + activeYear);
    const guruName = sanitizePdfText(meta.teacherName || '-');
    const guruNip = sanitizePdfText('NIP. ' + (meta.teacherNip || '-'));
    doc.setFontSize(8.8 * ctx.fontScale);
    doc.setTextColor(17, 24, 39);
    const fFam = ctx.bodyFont || 'helvetica';

    // Kiri: Kepala Sekolah
    doc.setFont(fFam, 'normal');
    doc.text('Mengetahui,', leftX, topY + 3);
    doc.setFont(fFam, 'bold');
    doc.text('Kepala Sekolah', leftX, topY + 7.2);

    const signY = topY + 23;
    doc.text(kepsekName, leftX, signY);
    const kW = doc.getTextWidth(kepsekName);
    doc.setDrawColor(17, 24, 39);
    doc.setLineWidth(0.28);
    doc.line(leftX, signY + 0.7, leftX + Math.max(25, kW), signY + 0.7);
    doc.setFont(fFam, 'normal');
    doc.setFontSize(8.2 * ctx.fontScale);
    doc.text(kepsekNip, leftX, signY + 4.3);

    // Kanan: Guru Mata Pelajaran
    doc.setFontSize(8.8 * ctx.fontScale);
    doc.setFont(fFam, 'normal');
    doc.text(cityDate, rightX, topY + 3);
    doc.setFont(fFam, 'bold');
    doc.text('Guru Mata Pelajaran', rightX, topY + 7.2);

    doc.text(guruName, rightX, signY);
    const gW = doc.getTextWidth(guruName);
    doc.line(rightX, signY + 0.7, rightX + Math.max(25, gW), signY + 0.7);
    doc.setFont(fFam, 'normal');
    doc.setFontSize(8.2 * ctx.fontScale);
    doc.text(guruNip, rightX, signY + 4.3);

    ctx.y = signY + 7.5;
  }

  // ---------------------- 4. MATRIKS PROMES 36 KOLOM PENUH WARNA ----------------------
  function drawPromesLegendSwatches(ctx, stats) {
    const C = getPalettes();
    const doc = ctx.doc;
    ctx.ensureSpace(7.5);

    const items = [
      { label: 'EF = Minggu Efektif (' + stats.efWeeks + ' mgg, angka = JP)', rgb: C.efCellA.rgb },
      { label: 'ST = STS (' + stats.stsWeeks + ')', rgb: C.status.STS.rgb },
      { label: 'AS = ASAS (' + stats.asasWeeks + ')', rgb: C.status.ASAS.rgb },
      { label: 'LB = Libur (' + stats.lbWeeks + ')', rgb: C.status.LB.rgb },
      { label: 'KG = Kegiatan (' + stats.kgWeeks + ')', rgb: C.status.KG.rgb }
    ];

    let x = ctx.marginX;
    let y = ctx.y + 1.0;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Legenda:', x, y + 2.3);
    x += doc.getTextWidth('Legenda:') + 2.5;

    doc.setFont('helvetica', 'normal');
    items.forEach(function (it) {
      const txtW = doc.getTextWidth(it.label);
      if (x + 4 + txtW > ctx.marginX + ctx.contentW) {
        x = ctx.marginX + 12;
        y += 4.0;
        ctx.ensureSpace(4.5);
      }
      doc.setFillColor(it.rgb[0], it.rgb[1], it.rgb[2]);
      doc.setDrawColor(51, 65, 85);
      doc.setLineWidth(0.16);
      doc.rect(x, y + 0.1, 2.7, 2.5, 'FD');
      doc.setTextColor(30, 41, 59);
      doc.text(it.label, x + 3.6, y + 2.25);
      x += 3.6 + txtW + 4.2;
    });

    ctx.y = y + 5.2;
  }

  function drawPromesSemesterMatrix(ctx, semNum, semLabel, months, alloc, pageBreakBefore) {
    const C = getPalettes();
    const doc = ctx.doc;
    const st = alloc.stats;

    drawSectionAccentHeading(ctx, semLabel, {
      fontSize: 9.2,
      accentRgb: C.monthEven.rgb,
      fillRgb: [238, 242, 255],
      pageBreakBefore: pageBreakBefore,
      keepWithNextMm: 28,
      spaceBefore: pageBreakBefore ? 0 : 1.5,
      spaceAfter: 1.8
    });

    // 6 kolom metadata + 30 kolom minggu (M1–M5 × 6 bulan)
    const metaPct = [0.025, 0.056, 0.236, 0.046, 0.042, 0.037];
    const colWidths = metaPct.map(function (p) { return ctx.contentW * p; });
    const metaSum = colWidths.reduce(function (a, b) { return a + b; }, 0);
    const weekW = (ctx.contentW - metaSum) / 30;
    for (let w = 0; w < 30; w++) colWidths.push(weekW);

    const colStyles = {};
    colWidths.forEach(function (w, idx) {
      colStyles[idx] = {
        cellWidth: w,
        halign: idx === 2 ? 'left' : 'center'
      };
    });

    // Baris Header 1 & 2 (rowSpan 2 untuk kolom meta, colSpan 5 untuk tiap bulan)
    const headRow1 = [
      { content: 'No', rowSpan: 2, styles: { fillColor: C.metaHeader.rgb, textColor: [255, 255, 255], halign: 'center', valign: 'middle' } },
      { content: 'Kode', rowSpan: 2, styles: { fillColor: C.metaHeader.rgb, textColor: [255, 255, 255], halign: 'center', valign: 'middle' } },
      { content: 'Tujuan Pembelajaran / Materi Pokok', rowSpan: 2, styles: { fillColor: C.metaHeader.rgb, textColor: [255, 255, 255], halign: 'center', valign: 'middle' } },
      { content: 'Pert.', rowSpan: 2, styles: { fillColor: C.metaHeader.rgb, textColor: [255, 255, 255], halign: 'center', valign: 'middle' } },
      { content: 'JP/P', rowSpan: 2, styles: { fillColor: C.metaHeader.rgb, textColor: [255, 255, 255], halign: 'center', valign: 'middle' } },
      { content: 'JP', rowSpan: 2, styles: { fillColor: C.metaHeader.rgb, textColor: [255, 255, 255], halign: 'center', valign: 'middle' } }
    ];

    (months || []).forEach(function (m, mIdx) {
      const mColor = mIdx % 2 === 0 ? C.monthEven.rgb : C.monthOdd.rgb;
      const monthTitle = sanitizePdfText(String(m.month || ('BULAN ' + (mIdx + 1))).toUpperCase().replace(/\s+\d{4}$/, ''));
      headRow1.push({
        content: monthTitle,
        colSpan: 5,
        styles: { fillColor: mColor, textColor: [255, 255, 255], halign: 'center', valign: 'middle' }
      });
    });

    const headRow2 = [];
    for (let mIdx = 0; mIdx < (months || []).length; mIdx++) {
      for (let w = 1; w <= 5; w++) {
        headRow2.push({
          content: String(w),
          styles: { fillColor: C.weekHeader.rgb, textColor: [15, 23, 42], halign: 'center', valign: 'middle', fontSize: 5.5 }
        });
      }
    }

    // Baris isi TP/Materi
    const bodyRows = alloc.items.map(function (it, idx) {
      const descText = sanitizePdfText(
        it.materi + ((it.tp && it.tp !== it.materi) ? ('\n' + it.tp) : '')
      );
      const row = [
        { content: String(idx + 1), styles: { halign: 'center', valign: 'middle' } },
        { content: sanitizePdfText(it.kode), styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' } },
        { content: descText, styles: { halign: 'left', valign: 'middle', cellPadding: { top: 1.1, right: 1.3, bottom: 1.1, left: 1.3 } } },
        { content: sanitizePdfText(it.pertemuan + '\n' + it.pertRange), styles: { halign: 'center', valign: 'middle', fontSize: 5.4 } },
        { content: sanitizePdfText(it.jpPerPertLabel), styles: { halign: 'center', valign: 'middle', fontSize: 5.4 } },
        { content: String(it.jp), styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' } }
      ];

      for (let sIdx = 0; sIdx < alloc.slots.length; sIdx++) {
        const sl = alloc.slots[sIdx];
        const jpHere = it.weekAlloc[sIdx] || 0;
        if (sl.status === 'EF') {
          if (jpHere > 0) {
            row.push({
              content: String(jpHere),
              styles: {
                fillColor: it.colorAlt ? C.efCellB.rgb : C.efCellA.rgb,
                textColor: C.efCellA.textRgb,
                fontStyle: 'bold',
                halign: 'center',
                valign: 'middle',
                fontSize: 5.6
              }
            });
          } else {
            row.push({
              content: '·',
              styles: { textColor: [203, 213, 225], halign: 'center', valign: 'middle', fontSize: 5.2 }
            });
          }
        } else {
          const stInfo = C.status[sl.status] || C.status.LB;
          row.push({
            content: idx === 0 ? stInfo.short : '',
            styles: {
              fillColor: stInfo.rgb,
              textColor: stInfo.textRgb,
              fontStyle: 'bold',
              halign: 'center',
              valign: 'middle',
              fontSize: 4.8
            }
          });
        }
      }
      return row;
    });

    // Baris Total Semester
    const totalRow = [
      {
        content: sanitizePdfText('JUMLAH TOTAL SEMESTER ' + semNum + ' (' + st.efWeeks + ' Mgg EF × ' + st.jpPerWeek + ' JP)'),
        colSpan: 3,
        styles: { fillColor: C.totalRow.rgb, textColor: C.totalRow.textRgb, fontStyle: 'bold', halign: 'right', valign: 'middle', cellPadding: { top: 1.3, right: 1.8, bottom: 1.3, left: 1.3 } }
      },
      { content: String(st.totalSemMeetings), styles: { fillColor: C.totalRow.rgb, textColor: C.totalRow.textRgb, fontStyle: 'bold', halign: 'center', valign: 'middle' } },
      { content: sanitizePdfText(st.meetPatternLabel), styles: { fillColor: C.totalRow.rgb, textColor: C.totalRow.textRgb, fontStyle: 'bold', halign: 'center', valign: 'middle', fontSize: 5.3 } },
      { content: String(st.totalSemJp), styles: { fillColor: C.totalRow.rgb, textColor: C.totalRow.textRgb, fontStyle: 'bold', halign: 'center', valign: 'middle' } }
    ];

    for (let sIdx = 0; sIdx < alloc.slots.length; sIdx++) {
      const sl = alloc.slots[sIdx];
      if (sl.status === 'EF') {
        totalRow.push({
          content: String(sl.totalJpAssigned),
          styles: { fillColor: C.efTotal.rgb, textColor: C.efTotal.textRgb, fontStyle: 'bold', halign: 'center', valign: 'middle', fontSize: 5.5 }
        });
      } else {
        const stInfo = C.status[sl.status] || C.status.LB;
        totalRow.push({
          content: stInfo.short,
          styles: { fillColor: stInfo.rgb, textColor: stInfo.textRgb, fontStyle: 'bold', halign: 'center', valign: 'middle', fontSize: 4.8 }
        });
      }
    }

    bodyRows.push(totalRow);

    doc.autoTable({
      startY: ctx.y,
      head: [headRow1, headRow2],
      body: bodyRows,
      theme: 'grid',
      margin: ctx.tableMargin(),
      tableWidth: ctx.contentW,
      showHead: 'everyPage',
      styles: {
        font: ctx.bodyFont || 'helvetica',
        fontSize: 6.0,
        textColor: [17, 24, 39],
        lineColor: [71, 85, 105],
        lineWidth: 0.14,
        cellPadding: { top: 0.9, right: 0.5, bottom: 0.9, left: 0.5 },
        valign: 'middle',
        overflow: 'linebreak'
      },
      headStyles: {
        fontSize: 5.8,
        fontStyle: 'bold',
        lineColor: [71, 85, 105],
        lineWidth: 0.14,
        cellPadding: { top: 1.0, right: 0.5, bottom: 1.0, left: 0.5 }
      },
      columnStyles: colStyles,
      rowPageBreak: 'avoid'
    });

    ctx.y = getLastTableEndY(doc, ctx.y) + 1.5;
    drawPromesLegendSwatches(ctx, st);

    // Tabel Rincian Jadwal Per Pertemuan (2 sisi berdampingan agar hemat halaman)
    const msList = alloc.meetingSlots || [];
    if (msList.length > 0) {
      ctx.ensureSpace(22);
      drawStyledParagraph(
        ctx,
        'Rincian Alokasi Per Pertemuan — Semester ' + semNum +
        ' (' + st.totalSemMeetings + ' Pertemuan • Pola ' + st.meetPatternLabel + '/Pert • Total ' + st.totalSemJp + ' JP)',
        {
          bold: true,
          fontSize: 7.8,
          color: [30, 41, 59],
          spaceBefore: 1.0,
          spaceAfter: 1.4
        }
      );

      const half = Math.ceil(msList.length / 2);
      const mPct = [0.042, 0.078, 0.072, 0.233, 0.075, 0.042, 0.078, 0.072, 0.233, 0.075];
      const mColW = normalizeWidthsMm(
        mPct.map(function (p) { return ctx.contentW * p; }),
        ctx.contentW
      );
      const mColStyles = {};
      mColW.forEach(function (w, idx) {
        mColStyles[idx] = {
          cellWidth: w,
          halign: (idx === 3 || idx === 8) ? 'left' : 'center'
        };
      });

      const mHead = [[
        'Pert', 'Waktu', 'Kode', 'Materi / Fokus Pertemuan', 'Alokasi',
        'Pert', 'Waktu', 'Kode', 'Materi / Fokus Pertemuan', 'Alokasi'
      ]];

      const mBody = [];
      for (let i = 0; i < half; i++) {
        const l = msList[i];
        const r = msList[i + half];
        const row = [
          { content: 'P' + l.pertKe, styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
          sanitizePdfText(l.monthShort + ' M' + l.weekNum),
          { content: sanitizePdfText(l.tpCodes.join(', ')), styles: { fontStyle: 'bold' } },
          sanitizePdfText(l.materis.join(' + ')),
          { content: sanitizePdfText(l.jp + ' JP (' + (l.jp * st.jpMinutes) + '\')'), styles: { fillColor: C.meetTint.rgb, textColor: C.meetTint.textRgb, fontStyle: 'bold' } }
        ];
        if (r) {
          row.push(
            { content: 'P' + r.pertKe, styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
            sanitizePdfText(r.monthShort + ' M' + r.weekNum),
            { content: sanitizePdfText(r.tpCodes.join(', ')), styles: { fontStyle: 'bold' } },
            sanitizePdfText(r.materis.join(' + ')),
            { content: sanitizePdfText(r.jp + ' JP (' + (r.jp * st.jpMinutes) + '\')'), styles: { fillColor: C.meetTint.rgb, textColor: C.meetTint.textRgb, fontStyle: 'bold' } }
          );
        } else {
          row.push({ content: '', colSpan: 5, styles: { fillColor: [248, 250, 252] } });
        }
        mBody.push(row);
      }

      doc.autoTable({
        startY: ctx.y,
        head: mHead,
        body: mBody,
        theme: 'grid',
        margin: ctx.tableMargin(),
        tableWidth: ctx.contentW,
        showHead: 'everyPage',
        styles: {
          font: ctx.bodyFont || 'helvetica',
          fontSize: 6.2,
          textColor: [17, 24, 39],
          lineColor: [100, 116, 139],
          lineWidth: 0.14,
          cellPadding: { top: 1.0, right: 1.2, bottom: 1.0, left: 1.2 },
          valign: 'middle',
          overflow: 'linebreak'
        },
        headStyles: {
          fillColor: C.totalRow.rgb,
          textColor: C.totalRow.textRgb,
          fontStyle: 'bold',
          fontSize: 6.3,
          halign: 'center'
        },
        columnStyles: mColStyles,
        rowPageBreak: 'avoid'
      });

      ctx.y = getLastTableEndY(doc, ctx.y) + 3.5;
    }
  }

  /**
   * Merender tabel Rekapitulasi Alokasi Waktu Tahunan PROMES (Semester 1 + Semester 2).
   */
  function drawPromesAnnualRecap(ctx, pm) {
    const C = getPalettes();
    const doc = ctx.doc;
    const s1 = pm.alloc1.stats;
    const s2 = pm.alloc2.stats;
    const totEf = s1.efWeeks + s2.efWeeks;
    const totMeet = s1.totalSemMeetings + s2.totalSemMeetings;
    const totJp = s1.totalSemJp + s2.totalSemJp;
    const totMins = totJp * s1.jpMinutes;

    ctx.ensureSpace(26);
    drawStyledParagraph(ctx, 'REKAPITULASI ALOKASI WAKTU TAHUNAN (SINKRON KALENDER EF)', {
      bold: true,
      fontSize: 8.2,
      color: [15, 23, 42],
      spaceBefore: 1.5,
      spaceAfter: 1.4
    });

    const cw = normalizeWidthsMm(
      [0.28, 0.14, 0.14, 0.14, 0.15, 0.15].map(function (p) { return ctx.contentW * p; }),
      ctx.contentW
    );
    const colStyles = {};
    cw.forEach(function (w, idx) {
      colStyles[idx] = { cellWidth: w, halign: idx === 0 ? 'left' : 'center' };
    });

    doc.autoTable({
      startY: ctx.y,
      head: [['Periode', 'Minggu EF', 'Total Pert.', 'Pola JP/Pert', 'Total JP', 'Total Menit']],
      body: [
        ['Semester 1 (Ganjil)', s1.efWeeks + ' mgg', String(s1.totalSemMeetings), sanitizePdfText(s1.meetPatternLabel), s1.totalSemJp + ' JP', (s1.totalSemJp * s1.jpMinutes) + ' mnt'],
        ['Semester 2 (Genap)', s2.efWeeks + ' mgg', String(s2.totalSemMeetings), sanitizePdfText(s2.meetPatternLabel), s2.totalSemJp + ' JP', (s2.totalSemJp * s2.jpMinutes) + ' mnt'],
        [
          { content: 'TOTAL 1 TAHUN AJARAN', styles: { fillColor: C.totalRow.rgb, fontStyle: 'bold' } },
          { content: totEf + ' mgg', styles: { fillColor: C.totalRow.rgb, fontStyle: 'bold' } },
          { content: String(totMeet), styles: { fillColor: C.totalRow.rgb, fontStyle: 'bold' } },
          { content: sanitizePdfText(s1.meetPatternLabel), styles: { fillColor: C.totalRow.rgb, fontStyle: 'bold' } },
          { content: totJp + ' JP', styles: { fillColor: C.totalRow.rgb, fontStyle: 'bold' } },
          { content: totMins + ' mnt', styles: { fillColor: C.totalRow.rgb, fontStyle: 'bold' } }
        ]
      ],
      theme: 'grid',
      margin: ctx.tableMargin(),
      tableWidth: ctx.contentW,
      styles: {
        font: ctx.bodyFont || 'helvetica',
        fontSize: 7.4,
        textColor: [17, 24, 39],
        lineColor: [100, 116, 139],
        lineWidth: 0.16,
        cellPadding: { top: 1.4, right: 1.8, bottom: 1.4, left: 1.8 },
        valign: 'middle'
      },
      headStyles: {
        fillColor: C.metaHeader.rgb,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center'
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252]
      },
      columnStyles: colStyles,
      rowPageBreak: 'avoid'
    });

    ctx.y = getLastTableEndY(doc, ctx.y) + 3.5;
  }

  // ---------------------- 5. RENDER BLOK MARKDOWN & VISUAL KE PDF ----------------------
  /**
   * Menghitung ukuran proporsional (mm) gambar visual agar tajam & muat rapi dalam halaman PDF.
   */
  function fitVisualAssetToPdfMm(asset, ctx, maxHeightMm, isFormula) {
    const maxW = isFormula
      ? Math.min(ctx.contentW - 14, 138)
      : Math.min(ctx.contentW - 6, 168);
    const maxH = Math.min(maxHeightMm || (isFormula ? 42 : 88), ctx.bottomLimit - ctx.topNext - 16);

    let w = Number(asset.widthMm) || ((Number(asset.cssWidthPx) || 360) * 0.264583);
    let h = Number(asset.heightMm) || ((Number(asset.cssHeightPx) || 180) * 0.264583);

    // Perbesar lembut grafik / diagram / ilustrasi agar detail angka & label mudah dibaca
    if (!isFormula && w < maxW * 0.74 && (w / Math.max(1, h)) >= 1.15) {
      const upScale = Math.min(1.35, (maxW * 0.86) / Math.max(1, w));
      w = w * upScale;
      h = h * upScale;
    }

    if (w > maxW) {
      const sW = maxW / Math.max(0.1, w);
      w = w * sW;
      h = h * sW;
    }
    if (h > maxH) {
      const sH = maxH / Math.max(0.1, h);
      w = w * sH;
      h = h * sH;
    }
    return { w: Math.max(10, w), h: Math.max(5.5, h) };
  }

  /**
   * Menyematkan gambar visual (formula LaTeX 300 DPI, grafik Chart.js, diagram SVG,
   * atau ilustrasi AI) di tengah halaman beserta keterangan bernomor otomatis.
   */
  function drawVisualFigureBlock(ctx, asset, captionText, opts) {
    const o = opts || {};
    const doc = ctx.doc;
    const isFormula = Boolean(o.isFormula);
    const dim = fitVisualAssetToPdfMm(asset, ctx, o.maxHeightMm || (isFormula ? 40 : 86), isFormula);

    const hasCaption = Boolean(captionText && !isFormula);
    const captionFontSz = Math.max(7.0, (o.baseSz || 8.8) - 1.1);
    let capLines = [];
    let capH = 0;

    if (hasCaption) {
      doc.setFont(ctx.bodyFont || 'helvetica', 'italic');
      doc.setFontSize(captionFontSz);
      capLines = doc.splitTextToSize(sanitizePdfText(captionText), ctx.contentW - 10);
      capH = capLines.length * (ptToMm(captionFontSz) * 1.35) + 1.8;
    }

    const totalNeedH = dim.h + capH + (isFormula ? 3.5 : 5.5);
    ctx.ensureSpace(totalNeedH);
    ctx.y += isFormula ? 1.2 : 2.0;

    const imgX = ctx.marginX + Math.max(0, (ctx.contentW - dim.w) / 2);
    try {
      doc.addImage(
        asset.dataUrl,
        detectPdfImageFormat(asset.dataUrl),
        imgX,
        ctx.y,
        dim.w,
        dim.h,
        undefined,
        'FAST'
      );
      if (!isFormula && o.frame !== false) {
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.18);
        doc.rect(imgX, ctx.y, dim.w, dim.h, 'S');
      }
    } catch (err) {
      console.warn('[Export PDF] Gagal menyisipkan gambar visual:', err);
      drawTintedBox(ctx, '[' + (captionText || 'Elemen visual tidak dapat dirender') + ']', {
        fontSize: captionFontSz,
        fillRgb: [248, 250, 252],
        accentRgb: [100, 116, 139],
        textRgb: [71, 85, 105]
      });
      return;
    }

    ctx.y += dim.h + (hasCaption ? 1.6 : 2.6);

    if (hasCaption && capLines.length) {
      doc.setFont(ctx.bodyFont || 'helvetica', 'italic');
      doc.setFontSize(captionFontSz);
      doc.setTextColor(71, 85, 105);
      doc.text(capLines, ctx.marginX + ctx.contentW / 2, ctx.y + ptToMm(captionFontSz) * 0.9, { align: 'center' });
      ctx.y += capH + 1.8;
    }
  }

  function drawTintedBox(ctx, text, opts) {
    const o = opts || {};
    const doc = ctx.doc;
    const fontSize = o.fontSize || 8.4;
    const lineH = ptToMm(fontSize) * 1.40;
    const padX = 3.2;
    const padY = 2.2;
    const innerW = ctx.contentW - padX * 2 - 1.4;
    const font = o.font || ctx.bodyFont || 'helvetica';
    const textStyle = o.italic ? 'italic' : 'normal';
    const hasLabel = Boolean(o.label);
    const labelFontSz = Math.max(6.8, fontSize - 0.8);
    const labelH = hasLabel ? (ptToMm(labelFontSz) * 1.45 + 1.0) : 0;

    const rawLines = o.preformatted
      ? sanitizePdfText(text).split('\n').reduce(function (acc, l) {
          doc.setFont(font, textStyle);
          doc.setFontSize(fontSize);
          return acc.concat(doc.splitTextToSize(l || ' ', innerW));
        }, [])
      : (function () {
          doc.setFont(font, textStyle);
          doc.setFontSize(fontSize);
          const paragraphs = String(text || '').split('\n');
          return paragraphs.reduce(function (acc, p) {
            const clean = CORE ? CORE.stripMarkdownInline(p) : p;
            if (!clean.trim()) return acc;
            return acc.concat(doc.splitTextToSize(sanitizePdfText(clean), innerW));
          }, []);
        })();

    if (!rawLines.length && !hasLabel) return;

    const fill = o.fillRgb || [248, 250, 252];
    const border = o.accentRgb || [30, 58, 138];
    const textRgb = o.textRgb || [30, 41, 59];

    let idx = 0;
    let firstChunk = true;
    while (idx < rawLines.length || (firstChunk && hasLabel && rawLines.length === 0)) {
      const topExtra = (firstChunk && hasLabel) ? labelH : 0;
      const availH = ctx.bottomLimit - ctx.y - padY * 2 - topExtra;
      let maxLines = Math.floor(availH / Math.max(1, lineH));
      if (maxLines < 1) {
        ctx.newPage();
        maxLines = Math.max(1, Math.floor((ctx.bottomLimit - ctx.y - padY * 2 - topExtra) / Math.max(1, lineH)));
      }

      const slice = rawLines.slice(idx, idx + maxLines);
      const boxH = topExtra + slice.length * lineH + padY * 2;

      doc.setFillColor(fill[0], fill[1], fill[2]);
      doc.rect(ctx.marginX, ctx.y, ctx.contentW, boxH, 'F');
      if (o.accentBar !== false) {
        doc.setFillColor(border[0], border[1], border[2]);
        doc.rect(ctx.marginX, ctx.y, 1.15, boxH, 'F');
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.14);
        doc.rect(ctx.marginX, ctx.y, ctx.contentW, boxH, 'S');
      } else {
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.18);
        doc.rect(ctx.marginX, ctx.y, ctx.contentW, boxH, 'S');
      }

      let ty = ctx.y + padY;
      if (firstChunk && hasLabel) {
        doc.setFont(font, 'bold');
        doc.setFontSize(labelFontSz);
        doc.setTextColor(border[0], border[1], border[2]);
        doc.text(sanitizePdfText(o.label), ctx.marginX + padX + 1.0, ty + ptToMm(labelFontSz) * 0.9);
        ty += labelH;
      }

      doc.setFont(font, textStyle);
      doc.setFontSize(fontSize);
      doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
      let lineY = ty + ptToMm(fontSize) * 0.9;
      slice.forEach(function (ln) {
        doc.text(ln, ctx.marginX + padX + 1.0, lineY);
        lineY += lineH;
      });

      ctx.y += boxH + 2.2;
      idx += slice.length;
      firstChunk = false;
      if (!slice.length) break;
    }
  }

  function drawMarkdownBlocks(ctx, blocks) {
    const doc = ctx.doc;
    let figureCounter = 0;
    const isLand = ctx.specs.orientation === 'landscape';
    const baseSz = (isLand ? 8.4 : 9.1) * ctx.fontScale;
    const tblBaseSz = (isLand ? 7.0 : 7.8) * ctx.fontScale;
    const fFam = ctx.bodyFont || 'helvetica';
    const tblPadY = Math.max(0.9, 1.4 * ctx.lineScale);

    (blocks || []).forEach(function (b) {
      if (b.type === 'heading') {
        const cleanHeading = CORE ? CORE.stripMarkdownInline(b.text) : b.text;
        if (b.level === 1) {
          drawDocumentTitleBanner(ctx, cleanHeading);
        } else if (b.level === 2) {
          const shouldBreak = /^(MODUL\s+AJAR\s+(?:[2-9]|\d{2,})\b|LKPD\s+(?:PERTEMUAN\s+)?(?:[2-9]|\d{2,})\b|BAGIAN\s+II\b|PAKET\s+B\b)/i.test(cleanHeading);
          drawSectionAccentHeading(ctx, cleanHeading, {
            fontSize: (isLand ? 9.6 : 10.2) * ctx.fontScale,
            accentRgb: [30, 58, 138],
            fillRgb: [238, 242, 255],
            spaceBefore: shouldBreak ? 0 : (3.0 * ctx.lineScale),
            spaceAfter: 2.0 * ctx.lineScale,
            keepWithNextMm: 14,
            pageBreakBefore: shouldBreak
          });
        } else if (b.level === 3) {
          ctx.ensureSpace(13);
          drawStyledParagraph(ctx, cleanHeading, {
            bold: true,
            fontSize: baseSz + 0.35,
            color: [30, 58, 138],
            spaceBefore: 2.2 * ctx.lineScale,
            spaceAfter: 0.7 * ctx.lineScale
          });
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.2);
          doc.line(ctx.marginX, ctx.y, ctx.marginX + ctx.contentW, ctx.y);
          ctx.y += 1.5 * ctx.lineScale;
        } else {
          ctx.ensureSpace(11);
          drawStyledParagraph(ctx, cleanHeading, {
            bold: true,
            fontSize: baseSz,
            color: [30, 41, 59],
            spaceBefore: 1.6 * ctx.lineScale,
            spaceAfter: 1.0 * ctx.lineScale
          });
        }
      } else if (b.type === 'paragraph') {
        drawStyledParagraph(ctx, b.text, {
          fontSize: baseSz,
          lineH: ptToMm(baseSz) * 1.42 * ctx.lineScale,
          spaceAfter: 2.2 * ctx.lineScale
        });
      } else if (b.type === 'blockquote') {
        const qMeta = b.meta ||
          (AG.visualEngine && typeof AG.visualEngine.classifyBlockquote === 'function'
            ? AG.visualEngine.classifyBlockquote(b.text)
            : {
                label: '',
                fillRgb: [248, 250, 252],
                accentRgb: [30, 58, 138],
                textRgb: [30, 41, 59],
                italic: false
              });
        drawTintedBox(ctx, b.text, {
          label: qMeta.label || '',
          italic: Boolean(qMeta.italic),
          fontSize: baseSz - 0.5,
          fillRgb: qMeta.fillRgb || [248, 250, 252],
          accentRgb: qMeta.accentRgb || [30, 58, 138],
          textRgb: qMeta.textRgb || [30, 41, 59]
        });
      } else if (b.type === 'math-block') {
        if (b.renderedAsset && b.renderedAsset.dataUrl) {
          drawVisualFigureBlock(ctx, b.renderedAsset, '', {
            isFormula: true,
            baseSz: baseSz,
            maxHeightMm: 42
          });
        } else {
          const readableTex = CORE && typeof CORE.formatLatexReadable === 'function'
            ? CORE.formatLatexReadable(b.tex)
            : String(b.tex || '');
          drawTintedBox(ctx, readableTex, {
            font: 'times',
            italic: true,
            fontSize: baseSz + 0.4,
            fillRgb: [248, 250, 252],
            accentRgb: [15, 118, 110],
            textRgb: [15, 23, 42]
          });
        }
      } else if (b.type === 'chart' || b.type === 'svg-diagram' || b.type === 'image-prompt') {
        figureCounter++;
        const rawCap = String(b.caption || (b.renderedAsset && b.renderedAsset.caption) || '').trim();
        const kindLabel = b.type === 'chart'
          ? 'Grafik'
          : (b.type === 'svg-diagram' ? 'Diagram' : 'Gambar');
        const fullCaption = kindLabel + ' ' + figureCounter + (rawCap ? ('. ' + rawCap) : '');

        if (b.renderedAsset && b.renderedAsset.dataUrl) {
          drawVisualFigureBlock(ctx, b.renderedAsset, fullCaption, {
            isFormula: false,
            baseSz: baseSz,
            maxHeightMm: isLand ? 74 : 88,
            frame: b.type !== 'chart'
          });
        } else {
          drawTintedBox(ctx, '[' + fullCaption + (b.renderError ? (' — ' + b.renderError) : '') + ']', {
            italic: true,
            fontSize: baseSz - 0.8,
            fillRgb: [248, 250, 252],
            accentRgb: [100, 116, 139],
            textRgb: [71, 85, 105]
          });
        }
      } else if (b.type === 'code') {
        drawTintedBox(ctx, b.text, {
          font: 'courier',
          fontSize: 7.4,
          fillRgb: [241, 245, 249],
          accentBar: false,
          textRgb: [15, 23, 42],
          preformatted: true
        });
      } else if (b.type === 'hr') {
        ctx.ensureSpace(4);
        ctx.y += 1.4;
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.22);
        doc.line(ctx.marginX, ctx.y, ctx.marginX + ctx.contentW, ctx.y);
        ctx.y += 2.6;
      } else if (b.type === 'list') {
        (b.items || []).forEach(function (item, idx) {
          const marker = b.ordered ? ((idx + 1) + '.') : '•';
          const lineH = ptToMm(baseSz) * 1.40 * ctx.lineScale;
          ctx.ensureSpace(lineH + 0.8);

          const markerY = ctx.y + ptToMm(baseSz) * 0.92;
          doc.setFont(fFam, b.ordered ? 'bold' : 'normal');
          doc.setFontSize(baseSz);
          doc.setTextColor(30, 41, 59);
          doc.text(marker, ctx.marginX + 1.8, markerY);

          drawStyledParagraph(ctx, item, {
            x: ctx.marginX + 6.4,
            maxW: ctx.contentW - 6.4,
            fontSize: baseSz,
            lineH: lineH,
            spaceAfter: 0.95 * ctx.lineScale
          });
        });
        ctx.y += 1.4 * ctx.lineScale;
      } else if (b.type === 'table') {
        const colCount = Math.max(1, (b.headers || []).length);
        const weights = CORE
          ? CORE.computeProportionalColumnWeights(b.headers, b.rows)
          : b.headers.map(function () { return 1; });
        const totalWeight = weights.reduce(function (a, c) { return a + c; }, 0);
        const minColMm = Math.min(11, (ctx.contentW / colCount) * 0.65);
        const rawWidths = weights.map(function (w) {
          return Math.max(minColMm, (w / Math.max(0.01, totalWeight)) * ctx.contentW);
        });
        const rawSum = rawWidths.reduce(function (a, c) { return a + c; }, 0);
        const colWidths = normalizeWidthsMm(
          rawWidths.map(function (w) { return (w / rawSum) * ctx.contentW; }),
          ctx.contentW
        );

        const cellFontSz = colCount >= 8
          ? Math.max(5.8, tblBaseSz - 1.3)
          : (colCount >= 6 ? Math.max(6.4, tblBaseSz - 0.8) : tblBaseSz);

        const colStyles = {};
        const headRow = b.headers.map(function (h, cIdx) {
          const isCenter = CORE && CORE.isCenterColumnHeader(h);
          colStyles[cIdx] = {
            cellWidth: colWidths[cIdx],
            halign: isCenter ? 'center' : 'left'
          };
          const cleanH = CORE ? CORE.stripMarkdownInline(h) : h;
          return {
            content: sanitizePdfText(cleanH),
            styles: { halign: isCenter ? 'center' : 'left' }
          };
        });

        // Pantau panjang baris terbesar agar tabel skenario sintaks panjang tidak meninggalkan ruang kosong besar
        let maxRowChars = 0;
        const bodyRows = (b.rows || []).map(function (r) {
          const out = [];
          let rowChars = 0;
          for (let cIdx = 0; cIdx < colCount; cIdx++) {
            const rawVal = r[cIdx] != null ? r[cIdx] : '';
            const cleanVal = CORE ? CORE.stripMarkdownInline(rawVal) : rawVal;
            rowChars += cleanVal.length;
            out.push(sanitizePdfText(cleanVal));
          }
          if (rowChars > maxRowChars) maxRowChars = rowChars;
          return out;
        });

        ctx.ensureSpace(16);
        doc.autoTable({
          startY: ctx.y,
          head: [headRow],
          body: bodyRows,
          theme: 'grid',
          margin: ctx.tableMargin(),
          tableWidth: ctx.contentW,
          showHead: 'everyPage',
          styles: {
            font: fFam,
            fontSize: cellFontSz,
            textColor: [17, 24, 39],
            lineColor: [100, 116, 139],
            lineWidth: 0.16,
            cellPadding: { top: tblPadY, right: 1.5, bottom: tblPadY, left: 1.5 },
            valign: 'top',
            overflow: 'linebreak'
          },
          headStyles: {
            fillColor: [226, 232, 240],
            textColor: [15, 23, 42],
            fontStyle: 'bold',
            fontSize: cellFontSz,
            valign: 'middle'
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252]
          },
          columnStyles: colStyles,
          rowPageBreak: maxRowChars >= 850 ? 'auto' : 'avoid'
        });

        ctx.y = getLastTableEndY(doc, ctx.y) + 3.2;
      }
    });
  }

  // ---------------------- 6. RUNNING HEADER & FOOTER (HALAMAN X DARI Y) ----------------------
  function stampHeadersAndFooters(ctx) {
    const doc = ctx.doc;
    const meta = ctx.meta;
    const totalPages = doc.internal.getNumberOfPages();
    const isLand = ctx.specs.orientation === 'landscape';
    const headerRight = sanitizePdfText(
      meta.stageTitle + ' — ' + meta.mapel + ' (Kls ' + meta.kelas + ') • TA ' + meta.year
    );
    const footerLeft = sanitizePdfText(
      meta.schoolName + ' • ' + meta.stageLabel + ' • ' + ctx.specs.sizeKey + ' ' + (isLand ? 'Landscape' : 'Portrait')
    );

    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      const fFam = ctx.bodyFont || 'helvetica';

      // Running header hanya mulai halaman 2 agar tidak mengganggu Kop Surat halaman 1
      if (p > 1) {
        const hy = ctx.specs.marginTopMm + 2.8;
        doc.setFont(fFam, 'italic');
        doc.setFontSize(7.1);
        doc.setTextColor(100, 116, 139);
        doc.text(headerRight, ctx.marginX + ctx.contentW, hy, { align: 'right' });
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.2);
        doc.line(ctx.marginX, hy + 1.4, ctx.marginX + ctx.contentW, hy + 1.4);
      }

      // Footer konsisten di semua halaman dengan nomor akurat
      const fyLine = ctx.pageH - ctx.specs.marginBottomMm - 4.8;
      const fyText = fyLine + 3.4;
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.line(ctx.marginX, fyLine, ctx.marginX + ctx.contentW, fyLine);

      doc.setFont(fFam, 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(footerLeft, ctx.marginX, fyText, { align: 'left' });

      doc.setFont(fFam, 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text('Halaman ' + p + ' dari ' + totalPages, ctx.marginX + ctx.contentW, fyText, { align: 'right' });
    }
  }

  // ---------------------- 7. GENERATOR BLOB & UNDUH .PDF ----------------------
  /**
   * Menghasilkan Blob file PDF vektor (.pdf) siap cetak atau dimasukkan ke paket .ZIP.
   */
  async function generatePdfBlobForStage(stageId, rawMd, customMeta) {
    if (!CORE) {
      throw new Error('Modul parser js/06a-promes-parser.js belum dimuat.');
    }
    const contentText = String(rawMd || '').trim();
    if (!contentText) {
      throw new Error('Konten dokumen tahap ini masih kosong.');
    }

    await U.ensureExportLibraries({ zip: false, pdf: true });
    const JsPDFCtor = window.jspdf && window.jspdf.jsPDF;
    if (!JsPDFCtor) {
      throw new Error('Pustaka jsPDF gagal dimuat. Periksa koneksi internet Anda.');
    }

    const meta = CORE.buildExportFileMeta(stageId, customMeta);
    const specs = CORE.detectDocumentExportSpecs(stageId, contentText);
    const school = (state.DB && state.DB.school) || {};
    const kopToggle = U.$('toggle-kop-surat');
    const showKop = (customMeta && typeof customMeta.includeKop === 'boolean')
      ? customMeta.includeKop
      : (kopToggle ? kopToggle.checked : true);
    // Otomatis render ilustrasi AI yang belum di-cache bila tersedia key Gemini/OpenAI (maks 3 gambar/dokumen)
    const autoGenImages = (customMeta && typeof customMeta.autoGenerateMissingImages === 'boolean')
      ? customMeta.autoGenerateMissingImages
      : true;

    const doc = new JsPDFCtor({
      orientation: specs.orientation,
      unit: 'mm',
      format: [specs.widthMm, specs.heightMm],
      compress: true
    });

    if (typeof doc.autoTable !== 'function') {
      throw new Error('Plugin jsPDF-AutoTable gagal dimuat.');
    }

    doc.setProperties({
      title: sanitizePdfText(meta.stageTitle + ' — ' + meta.mapel),
      subject: sanitizePdfText('Perangkat Ajar TA ' + meta.year + ' | ' + meta.schoolName),
      author: sanitizePdfText(meta.teacherName || 'AdminGuru Pro 2026'),
      creator: 'AdminGuru Pro 2026'
    });

    const ctx = createPdfLayoutContext(doc, specs, meta);

    let logoDinasInfo = null;
    let logoSekolahInfo = null;
    if (showKop && school.logoDinas) logoDinasInfo = await U.getImageMeta(school.logoDinas);
    if (showKop && school.logoSekolah) logoSekolahInfo = await U.getImageMeta(school.logoSekolah);

    if (showKop) {
      drawKopSurat(ctx, logoDinasInfo, logoSekolahInfo);
    }

    if (stageId === 'promes') {
      const pm = CORE.buildPromesModelFromMarkdown(contentText);
      const yrs = extractSemesterYearPair(meta, pm);
      drawDocumentTitleBanner(ctx, 'PROGRAM SEMESTER (PROMES)');
      drawIdentityTable(ctx, meta);
      drawPromesSemesterMatrix(ctx, 1, 'A. SEMESTER 1 (GANJIL) — JULI S.D. DESEMBER ' + yrs.y1, pm.sem1Months, pm.alloc1, false);
      drawPromesSemesterMatrix(ctx, 2, 'B. SEMESTER 2 (GENAP) — JANUARI S.D. JUNI ' + yrs.y2, pm.sem2Months, pm.alloc2, true);
      drawPromesAnnualRecap(ctx, pm);

      if (pm.catatan) {
        drawTintedBox(ctx, 'Catatan Pelaksanaan: ' + pm.catatan, {
          fontSize: 8.0,
          fillRgb: [240, 253, 250],
          accentRgb: [15, 118, 110],
          textRgb: [19, 78, 74]
        });
      }
      if (pm.tailMarkdown) {
        const tailBlocks = CORE.parseMarkdownToBlocks(pm.tailMarkdown);
        if (tailBlocks.length) {
          if (AG.visualEngine && typeof AG.visualEngine.preRenderBlocksForExport === 'function') {
            await AG.visualEngine.preRenderBlocksForExport(tailBlocks, {
              autoGenerateMissingImages: autoGenImages,
              maxAutoGenerateImages: 3
            });
          }
          drawMarkdownBlocks(ctx, tailBlocks);
        }
      }
    } else {
      const blocks = CORE.parseMarkdownToBlocks(contentText);
      if (AG.visualEngine && typeof AG.visualEngine.preRenderBlocksForExport === 'function') {
        await AG.visualEngine.preRenderBlocksForExport(blocks, {
          autoGenerateMissingImages: autoGenImages,
          maxAutoGenerateImages: 3
        });
      }
      if (blocks.length > 0 && blocks[0].type === 'heading' && blocks[0].level === 1) {
        drawDocumentTitleBanner(ctx, CORE.stripMarkdownInline(blocks[0].text));
        drawIdentityTable(ctx, meta);
        drawMarkdownBlocks(ctx, blocks.slice(1));
      } else {
        drawDocumentTitleBanner(ctx, String(meta.stageTitle || stageId));
        drawIdentityTable(ctx, meta);
        drawMarkdownBlocks(ctx, blocks);
      }
    }

    if (showKop) {
      drawSignatureBlock(ctx, meta);
    }

    // Bubuhkan running header (hal 2+) dan nomor halaman akurat setelah semua halaman terbentuk
    stampHeadersAndFooters(ctx);

    const blob = doc.output('blob');
    return {
      blob: blob,
      fileName: meta.baseFileName + '.pdf',
      specs: specs,
      meta: meta
    };
  }

  /**
   * Mengunduh langsung 1 dokumen tahap aktif / arsip sebagai file PDF vektor siap cetak.
   */
  async function exportStagePdf(stageId, rawMd, customMeta) {
    const text = String(rawMd || '').trim();
    if (!text) {
      U.showToast('Dokumen masih kosong. Buat atau isi draf terlebih dahulu sebelum mengunduh PDF.', 'warning');
      return;
    }

    const vis = (AG.visualEngine && typeof AG.visualEngine.inspectVisualElementsInMarkdown === 'function')
      ? AG.visualEngine.inspectVisualElementsInMarkdown(text)
      : null;
    const pendingImgs = vis ? Math.max(0, vis.imagePrompts - vis.cachedImages) : 0;

    U.showToast(
      pendingImgs > 0
        ? ('Menyusun PDF + merender otomatis ' + Math.min(3, pendingImgs) + ' ilustrasi AI...')
        : 'Menyusun file PDF vektor siap cetak...',
      'info'
    );

    try {
      const result = await generatePdfBlobForStage(stageId, text, customMeta);
      U.triggerBlobDownload(result.blob, result.fileName);
      U.showToast(
        'PDF berhasil diunduh (' + result.specs.sizeKey + ' ' +
        (result.specs.orientation === 'landscape' ? 'Landscape' : 'Portrait') + '): ' + result.fileName,
        'success'
      );
      if (pendingImgs > 0 && AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
        AG.pipeline.renderDesignStudioPanel();
      }
    } catch (err) {
      console.error('[Export PDF] Error:', err);
      U.showToast('Gagal membuat PDF: ' + (err.message || err), 'error');
    }
  }

  // ---------------------- 8. EKSPOR NAMESPACE ----------------------
  AG.pdfExporter = {
    generatePdfBlobForStage: generatePdfBlobForStage,
    exportStagePdf: exportStagePdf
  };

  AG.exporter = Object.assign(AG.exporter || {}, {
    generatePdfBlobForStage: generatePdfBlobForStage,
    exportStagePdf: exportStagePdf
  });
})(window);
