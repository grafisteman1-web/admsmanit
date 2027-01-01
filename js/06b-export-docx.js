/* ============================================================================
   AdminGuru Pro 2026 — js/06b-export-docx.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Membangun file Microsoft Word native (.docx / Office Open XML valid)
     tanpa trik HTML .doc sehingga rapi dibuka di MS Word, LibreOffice & Google Docs
   - Menyematkan Kop Surat resmi 1 atau 2 baris instansi (Dinas + Cabang Dinas
     Opsional) dengan Logo Dinas (kiri) & Logo Sekolah (kanan) + garis ganda
   - Menyusun Kotak Identitas Perangkat Ajar (sinkron Tahun Ajaran dinamis
     Kalender Global), Tabel Proporsional, Anti-Gap Baris Panjang, & Blok TTD
   - Merender matriks PROMES 36 kolom penuh warna (Auto-Landscape) yang sinkron
     dengan minggu efektif (EF) + jadwal rinci per pertemuan + rekap tahunan
   - Mendukung Paket 2 Visual: Formula Matematika & Fisika 300 DPI, Grafik
     chart-json, Diagram SVG, Auto-Render Ilustrasi Edukatif AI (dengan fallback
     Kartu Visual Edukatif), serta Kotak Stimulus / Rumus / Kutipan
   - Pemuatan pustaka selektif JSZip (tidak menunggu CDN jsPDF)
   - Menambahkan running header halaman 2+ & footer "Halaman X dari Y" otomatis
   - Mendaftarkan generateDocxBlobForStage & exportStageDocx ke AG.exporter
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const state = AG.state || {};
  const U = AG.util || {};
  const CORE = AG.exporterCore;

  // Monotonic counter untuk ID gambar drawing OOXML agar tidak pernah bentrok
  let drawingIdCounter = 100;
  // Font aktif per sesi render DOCX (Calibri atau Times New Roman)
  let activeDocxFont = 'Calibri';

  // Fallback escaping XML apabila utilitas 02-core-storage belum tersedia
  function escXml(str) {
    if (U && typeof U.escapeXml === 'function') return U.escapeXml(str);
    return String(str == null ? '' : str)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function mmToTwips(mm) {
    return Math.round(Number(mm || 0) * 56.6929);
  }

  function pxToEmu(px) {
    return Math.round(Number(px || 0) * 9525);
  }

  function getPalettes() {
    if (CORE && CORE.PROMES_COLORS) return CORE.PROMES_COLORS;
    return {
      metaHeader: { hex: '1E293B' },
      monthEven: { hex: '1E3A8A' },
      monthOdd: { hex: '0F766E' },
      weekHeader: { hex: 'F1F5F9' },
      efCellA: { hex: '86EFAC', textHex: '052E16' },
      efCellB: { hex: '6EE7B7', textHex: '052E16' },
      efTotal: { hex: 'BBF7D0', textHex: '052E16' },
      totalRow: { hex: 'E2E8F0', textHex: '0F172A' },
      meetTint: { hex: 'ECFDF5', textHex: '065F46' },
      status: {
        STS: { hex: 'FDE047', textHex: '713F12', short: 'ST' },
        ASAS: { hex: '93C5FD', textHex: '1E3A8A', short: 'AS' },
        LB: { hex: 'FCA5A5', textHex: '7F1D1D', short: 'LB' },
        KG: { hex: 'CBD5E1', textHex: '334155', short: 'KG' }
      }
    };
  }

  function detectImageFormat(dataUrl) {
    const s = String(dataUrl || '');
    if (/^data:image\/jpe?g/i.test(s)) return { ext: 'jpeg', mime: 'image/jpeg' };
    if (/^data:image\/webp/i.test(s)) return { ext: 'webp', mime: 'image/webp' };
    return { ext: 'png', mime: 'image/png' };
  }

  function normalizeColumnWidths(widths, targetTotal) {
    if (!Array.isArray(widths) || !widths.length) return [];
    const out = widths.slice();
    const currentSum = out.reduce(function (a, b) { return a + b; }, 0);
    const diff = targetTotal - currentSum;
    if (diff !== 0) {
      // Salurkan selisih pembulatan kecil ke kolom terlebar agar sisi kanan tetap sejajar
      let widestIdx = 0;
      for (let i = 1; i < out.length; i++) {
        if (out[i] > out[widestIdx]) widestIdx = i;
      }
      out[widestIdx] = Math.max(200, out[widestIdx] + diff);
    }
    return out;
  }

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

  function makeWordFieldRun(fieldName, sizeHalfPt, colorHex) {
    const sz = sizeHalfPt || 15;
    const color = colorHex || '64748B';
    const rPr =
      '<w:rPr>' +
        '<w:rFonts w:ascii="' + activeDocxFont + '" w:hAnsi="' + activeDocxFont + '" w:cs="' + activeDocxFont + '"/>' +
        '<w:color w:val="' + color + '"/>' +
        '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/>' +
      '</w:rPr>';
    return (
      '<w:r>' + rPr + '<w:fldChar w:fldCharType="begin"/></w:r>' +
      '<w:r>' + rPr + '<w:instrText xml:space="preserve"> ' + escXml(fieldName) + ' </w:instrText></w:r>' +
      '<w:r>' + rPr + '<w:fldChar w:fldCharType="separate"/></w:r>' +
      '<w:r>' + rPr + '<w:t>1</w:t></w:r>' +
      '<w:r>' + rPr + '<w:fldChar w:fldCharType="end"/></w:r>'
    );
  }

  // ---------------------- 1. PEMBANGUN ELEMEN OOXML DASAR ----------------------
  /**
   * Membangun paragraf <w:p> sesuai urutan skema ECMA-376 agar bebas peringatan Word.
   */
  function buildParagraphXml(textOrRuns, opts) {
    const o = opts || {};
    const pPrParts = [];

    if (o.keepNext) pPrParts.push('<w:keepNext/>');
    if (o.keepLines) pPrParts.push('<w:keepLines/>');
    if (o.pageBreakBefore) pPrParts.push('<w:pageBreakBefore/>');

    if (o.borderBottom) {
      pPrParts.push(
        '<w:pBdr><w:bottom w:val="' + (o.borderBottomStyle || 'single') +
        '" w:sz="' + (o.borderBottomSz || 12) +
        '" w:space="4" w:color="' + o.borderBottom + '"/></w:pBdr>'
      );
    } else if (o.borderLeft) {
      pPrParts.push(
        '<w:pBdr><w:left w:val="single" w:sz="18" w:space="6" w:color="' + o.borderLeft + '"/></w:pBdr>'
      );
    } else if (o.borderTop) {
      pPrParts.push(
        '<w:pBdr><w:top w:val="single" w:sz="' + (o.borderTopSz || 4) +
        '" w:space="3" w:color="' + o.borderTop + '"/></w:pBdr>'
      );
    }

    if (o.fill) {
      pPrParts.push('<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>');
    }

    const spBefore = o.spaceBefore != null ? (' w:before="' + o.spaceBefore + '"') : ' w:before="0"';
    const spAfter = o.spaceAfter != null ? (' w:after="' + o.spaceAfter + '"') : ' w:after="60"';
    const spLine = o.line ? (' w:line="' + o.line + '" w:lineRule="auto"') : '';
    pPrParts.push('<w:spacing' + spBefore + spAfter + spLine + '/>');

    if (o.indentLeft) {
      pPrParts.push(
        '<w:ind w:left="' + o.indentLeft + '"' +
        (o.hanging ? (' w:hanging="' + o.hanging + '"') : '') + '/>'
      );
    }

    if (o.align) {
      pPrParts.push('<w:jc w:val="' + o.align + '"/>');
    }

    const runs = Array.isArray(textOrRuns)
      ? textOrRuns
      : (CORE ? CORE.parseInlineRuns(textOrRuns) : [{ text: String(textOrRuns || ''), bold: false, italic: false, code: false }]);

    const runsXml = runs.map(function (r) {
      const sz = o.sizeHalfPt || 20;
      const isBold = Boolean(o.bold || r.bold);
      const isItalic = Boolean(o.italic || r.italic || r.math);
      const font = r.code ? 'Consolas' : (r.math ? 'Cambria Math' : (o.font || activeDocxFont));
      const color = o.color || (r.code ? '0F172A' : (r.math ? '0F172A' : '111827'));

      const rPrParts = [
        '<w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:cs="' + font + '"/>'
      ];
      if (isBold) rPrParts.push('<w:b/><w:bCs/>');
      if (isItalic) rPrParts.push('<w:i/><w:iCs/>');
      rPrParts.push('<w:color w:val="' + color + '"/>');
      rPrParts.push('<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/>');
      if (o.underline) rPrParts.push('<w:u w:val="single"/>');
      if (r.code && !o.fill) {
        rPrParts.push('<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>');
      }

      const segments = String(r.text == null ? '' : r.text).split('\n');
      const textInner = segments.map(function (seg, idx) {
        return (idx > 0 ? '<w:br/>' : '') + '<w:t xml:space="preserve">' + escXml(seg) + '</w:t>';
      }).join('');

      return '<w:r><w:rPr>' + rPrParts.join('') + '</w:rPr>' + textInner + '</w:r>';
    }).join('');

    return '<w:p><w:pPr>' + pPrParts.join('') + '</w:pPr>' + runsXml + '</w:p>';
  }

  /**
   * Membangun elemen gambar inline (<w:drawing>) untuk logo Kop Surat maupun aset visual
   * (rumus LaTeX 300 DPI, grafik Chart.js, diagram SVG, dan ilustrasi AI).
   */
  function buildDrawingParagraphXml(rId, widthPx, heightPx, imgName, opts) {
    const o = opts || {};
    const cx = pxToEmu(widthPx);
    const cy = pxToEmu(heightPx);
    const docPrId = ++drawingIdCounter;
    const spBefore = o.spaceBefore != null ? o.spaceBefore : 0;
    const spAfter = o.spaceAfter != null ? o.spaceAfter : 0;
    const keepNext = o.keepNext ? '<w:keepNext/>' : '';
    const align = o.align || 'center';

    return (
      '<w:p><w:pPr>' + keepNext + '<w:spacing w:before="' + spBefore + '" w:after="' + spAfter + '"/><w:jc w:val="' + align + '"/></w:pPr>' +
      '<w:r><w:drawing>' +
        '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
          '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
          '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
          '<wp:docPr id="' + docPrId + '" name="' + escXml(imgName) + '"/>' +
          '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
          '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
            '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
              '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
                '<pic:nvPicPr>' +
                  '<pic:cNvPr id="' + docPrId + '" name="' + escXml(imgName) + '"/>' +
                  '<pic:cNvPicPr/>' +
                '</pic:nvPicPr>' +
                '<pic:blipFill>' +
                  '<a:blip r:embed="' + rId + '"/>' +
                  '<a:stretch><a:fillRect/></a:stretch>' +
                '</pic:blipFill>' +
                '<pic:spPr>' +
                  '<a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
                  '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
                '</pic:spPr>' +
              '</pic:pic>' +
            '</a:graphicData>' +
          '</a:graphic>' +
        '</wp:inline>' +
      '</w:drawing></w:r></w:p>'
    );
  }

  /**
   * Membangun sel tabel (<w:tc>) dengan urutan properti ECMA-376 valid.
   */
  function buildCellXml(contentXml, opts) {
    const o = opts || {};
    const tcPr = [];
    tcPr.push(
      o.widthTwips
        ? ('<w:tcW w:w="' + o.widthTwips + '" w:type="dxa"/>')
        : '<w:tcW w:w="0" w:type="auto"/>'
    );
    if (o.colSpan && o.colSpan > 1) {
      tcPr.push('<w:gridSpan w:val="' + o.colSpan + '"/>');
    }
    if (o.vMerge) {
      tcPr.push(o.vMerge === 'restart' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>');
    }
    if (o.borderless) {
      tcPr.push(
        '<w:tcBorders>' +
          '<w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>' +
        '</w:tcBorders>'
      );
    } else if (o.bottomDouble) {
      tcPr.push(
        '<w:tcBorders>' +
          '<w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/>' +
          '<w:bottom w:val="double" w:sz="12" w:space="0" w:color="0F172A"/>' +
        '</w:tcBorders>'
      );
    } else if (o.calloutAccent) {
      tcPr.push(
        '<w:tcBorders>' +
          '<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
          '<w:left w:val="single" w:sz="24" w:space="0" w:color="' + o.calloutAccent + '"/>' +
          '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
          '<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
        '</w:tcBorders>'
      );
    }
    if (o.fill) {
      tcPr.push('<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>');
    }
    const padX = o.padX != null ? o.padX : 65;
    const padY = o.padY != null ? o.padY : 40;
    tcPr.push(
      '<w:tcMar>' +
        '<w:top w:w="' + padY + '" w:type="dxa"/>' +
        '<w:left w:w="' + padX + '" w:type="dxa"/>' +
        '<w:bottom w:w="' + padY + '" w:type="dxa"/>' +
        '<w:right w:w="' + padX + '" w:type="dxa"/>' +
      '</w:tcMar>'
    );
    tcPr.push('<w:vAlign w:val="' + (o.vAlign || 'top') + '"/>');

    // Sel kosong tetap wajib berisi minimal 1 paragraf <w:p/>
    const safeInner = contentXml || '<w:p/>';
    return '<w:tc><w:tcPr>' + tcPr.join('') + '</w:tcPr>' + safeInner + '</w:tc>';
  }

  function buildTableXml(rowsXml, opts) {
    const o = opts || {};
    const totalW = o.totalWidth || 9600;
    const borders = o.borderless
      ? '<w:tblBorders>' +
          '<w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/>' +
          '<w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>' +
        '</w:tblBorders>'
      : '<w:tblBorders>' +
          '<w:top w:val="single" w:sz="6" w:space="0" w:color="334155"/>' +
          '<w:left w:val="single" w:sz="6" w:space="0" w:color="334155"/>' +
          '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="334155"/>' +
          '<w:right w:val="single" w:sz="6" w:space="0" w:color="334155"/>' +
          '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="64748B"/>' +
          '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="64748B"/>' +
        '</w:tblBorders>';

    const gridXml = Array.isArray(o.colWidths)
      ? '<w:tblGrid>' + o.colWidths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>'
      : '';

    return (
      '<w:tbl>' +
        '<w:tblPr>' +
          '<w:tblW w:w="' + totalW + '" w:type="dxa"/>' +
          borders +
          (o.fixed ? '<w:tblLayout w:type="fixed"/>' : '') +
        '</w:tblPr>' +
        gridXml +
        rowsXml +
      '</w:tbl>'
    );
  }

  // ---------------------- 2. KOP SURAT (1 ATAU 2 BARIS INSTANSI), IDENTITAS & TTD ----------------------
  /**
   * Memisahkan teks Instansi menjadi Baris 1 (Dinas) dan Baris 2 (Cabang Dinas Opsional)
   * secara native agar tercetak rapi dan seimbang di MS Word.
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

  function buildKopXml(usableTwips, logoDinasInfo, logoSekolahInfo) {
    const s = (state.DB && state.DB.school) || {};
    const inst = parseSchoolInstansiLines(s);
    const maxPx = Math.min(80, Math.max(46, Number(s.logoSize || 68)));
    const hasLeft = Boolean(logoDinasInfo && logoDinasInfo.rId);
    const hasRight = Boolean(logoSekolahInfo && logoSekolahInfo.rId);
    const sideW = (hasLeft || hasRight) ? 1280 : 0;
    const centerW = usableTwips - (hasLeft ? sideW : 0) - (hasRight ? sideW : 0);

    function fitLogo(info) {
      const ratio = Math.max(0.25, info.width / Math.max(1, info.height));
      if (ratio >= 1) return { w: maxPx, h: Math.max(18, Math.round(maxPx / ratio)) };
      return { w: Math.max(18, Math.round(maxPx * ratio)), h: maxPx };
    }

    const colWidths = [];
    let cells = '';

    if (hasLeft) {
      const d = fitLogo(logoDinasInfo);
      colWidths.push(sideW);
      cells += buildCellXml(
        buildDrawingParagraphXml(logoDinasInfo.rId, d.w, d.h, 'LogoDinas'),
        { widthTwips: sideW, vAlign: 'center', bottomDouble: true, padX: 30, padY: 45 }
      );
    }

    colWidths.push(centerW);
    const kopText =
      buildParagraphXml(inst.baris1.toUpperCase(), {
        align: 'center', bold: true, sizeHalfPt: 19, color: '1E293B', spaceBefore: 0, spaceAfter: inst.baris2 ? 12 : 18
      }) +
      (inst.baris2
        ? buildParagraphXml(inst.baris2.toUpperCase(), {
            align: 'center', bold: true, sizeHalfPt: 19, color: '1E293B', spaceBefore: 0, spaceAfter: 18
          })
        : '') +
      buildParagraphXml(String(s.name || 'NAMA SEKOLAH').toUpperCase(), {
        align: 'center', bold: true, sizeHalfPt: 27, color: '000000', spaceBefore: 0, spaceAfter: 18
      }) +
      buildParagraphXml(String(s.address || '-') + (s.npsn ? ' • NPSN: ' + s.npsn : ''), {
        align: 'center', sizeHalfPt: 17, color: '334155', spaceBefore: 0, spaceAfter: 35
      });

    cells += buildCellXml(kopText, {
      widthTwips: centerW, vAlign: 'center', bottomDouble: true, padX: 60, padY: 45
    });

    if (hasRight) {
      const d = fitLogo(logoSekolahInfo);
      colWidths.push(sideW);
      cells += buildCellXml(
        buildDrawingParagraphXml(logoSekolahInfo.rId, d.w, d.h, 'LogoSekolah'),
        { widthTwips: sideW, vAlign: 'center', bottomDouble: true, padX: 30, padY: 45 }
      );
    }

    return (
      buildTableXml('<w:tr><w:trPr><w:cantSplit/></w:trPr>' + cells + '</w:tr>', {
        borderless: true, fixed: true, totalWidth: usableTwips, colWidths: colWidths
      }) +
      buildParagraphXml('', { spaceBefore: 0, spaceAfter: 90 })
    );
  }

  function buildIdentityTableXml(usableTwips, meta) {
    const s = (state.DB && state.DB.school) || {};
    const reg = (state.DB && state.DB.regulation) || {};
    const cal = CORE ? CORE.getCalendarSummary() : {
      s1: { jp: 0, meetings: 0 }, s2: { jp: 0, meetings: 0 }, jpPerWeek: 4, meetPerWeek: 2, jpMinutes: 40
    };
    const activeYear = (meta && meta.year) || cal.academicYear || s.year || '2026/2027';

    const w1 = Math.round(usableTwips * 0.16);
    const w2 = Math.round(usableTwips * 0.34);
    const w3 = Math.round(usableTwips * 0.17);
    const w4 = usableTwips - w1 - w2 - w3;

    const rows = [
      ['Satuan Pendidikan', s.name || '-', 'Tahun Ajaran', activeYear + ' • ' + (reg.skUtama || 'BKPDM 020/2026')],
      ['Mata Pelajaran', meta.mapel || '-', 'Jenjang / Kls / Fase', (meta.jenjang || 'SMP') + ' / Kelas ' + (meta.kelas || '-') + ' / Fase ' + (meta.fase || 'D')],
      ['Guru Pengampu', meta.teacherName || '-', 'Alokasi Kalender', cal.jpPerWeek + ' JP/mgg (' + cal.meetPerWeek + ' pert × ' + cal.jpMinutes + '\') • S1: ' + cal.s1.jp + ' JP | S2: ' + cal.s2.jp + ' JP']
    ];

    const rowsXml = rows.map(function (r) {
      return (
        '<w:tr><w:trPr><w:cantSplit/></w:trPr>' +
          buildCellXml(buildParagraphXml(r[0], { bold: true, sizeHalfPt: 17, spaceAfter: 0 }), { widthTwips: w1, fill: 'F1F5F9', padX: 65, padY: 34 }) +
          buildCellXml(buildParagraphXml(r[1], { sizeHalfPt: 17, spaceAfter: 0 }), { widthTwips: w2, padX: 65, padY: 34 }) +
          buildCellXml(buildParagraphXml(r[2], { bold: true, sizeHalfPt: 17, spaceAfter: 0 }), { widthTwips: w3, fill: 'F1F5F9', padX: 65, padY: 34 }) +
          buildCellXml(buildParagraphXml(r[3], { sizeHalfPt: 17, spaceAfter: 0 }), { widthTwips: w4, padX: 65, padY: 34 }) +
        '</w:tr>'
      );
    }).join('');

    return (
      buildTableXml(rowsXml, { fixed: true, totalWidth: usableTwips, colWidths: [w1, w2, w3, w4] }) +
      buildParagraphXml('', { spaceBefore: 0, spaceAfter: 80 })
    );
  }

  function buildTtdXml(usableTwips, meta) {
    const s = (state.DB && state.DB.school) || {};
    const activeYear = (meta && meta.year) || s.year || '2026/2027';
    const leftW = Math.floor(usableTwips / 2);
    const rightW = usableTwips - leftW;

    const leftXml =
      buildParagraphXml('Mengetahui,', { sizeHalfPt: 19, spaceBefore: 160, spaceAfter: 16 }) +
      buildParagraphXml('Kepala Sekolah', { bold: true, sizeHalfPt: 19, spaceAfter: 720 }) +
      buildParagraphXml(s.kepsek || '-', { bold: true, underline: true, sizeHalfPt: 19, spaceAfter: 16 }) +
      buildParagraphXml('NIP. ' + (s.kepsekNip || '-'), { sizeHalfPt: 18, spaceAfter: 0 });

    const rightXml =
      buildParagraphXml((s.city || 'Kota') + ', Tahun Ajaran ' + activeYear, { sizeHalfPt: 19, spaceBefore: 160, spaceAfter: 16 }) +
      buildParagraphXml('Guru Mata Pelajaran', { bold: true, sizeHalfPt: 19, spaceAfter: 720 }) +
      buildParagraphXml(meta.teacherName || '-', { bold: true, underline: true, sizeHalfPt: 19, spaceAfter: 16 }) +
      buildParagraphXml('NIP. ' + (meta.teacherNip || '-'), { sizeHalfPt: 18, spaceAfter: 0 });

    return buildTableXml(
      '<w:tr><w:trPr><w:cantSplit/></w:trPr>' +
        buildCellXml(leftXml, { widthTwips: leftW, borderless: true, padX: 40, padY: 30 }) +
        buildCellXml(rightXml, { widthTwips: rightW, borderless: true, padX: 40, padY: 30 }) +
      '</w:tr>',
      { borderless: true, fixed: true, totalWidth: usableTwips, colWidths: [leftW, rightW] }
    );
  }

  // ---------------------- 3. MATRIKS PROMES 36 KOLOM PENUH WARNA ----------------------
  function buildPromesSemesterXml(usableTwips, semNum, semLabel, months, alloc, pageBreakBefore) {
    const C = getPalettes();
    const st = alloc.stats;

    // 6 kolom metadata + 30 kolom minggu (M1–M5 × 6 bulan)
    const metaPct = [0.025, 0.056, 0.236, 0.046, 0.042, 0.037];
    const colWidths = metaPct.map(function (p) { return Math.round(usableTwips * p); });
    const metaSum = colWidths.reduce(function (a, b) { return a + b; }, 0);
    const weekColW = Math.max(190, Math.floor((usableTwips - metaSum) / 30));
    for (let c = 0; c < 30; c++) colWidths.push(weekColW);

    // Rapikan sisa pembulatan pada kolom uraian materi (indeks 2)
    const diff = usableTwips - colWidths.reduce(function (a, b) { return a + b; }, 0);
    colWidths[2] = Math.max(1800, colWidths[2] + diff);
    const totalW = colWidths.reduce(function (a, b) { return a + b; }, 0);

    // Baris header 1: meta vMerge restart + nama bulan colSpan 5
    const metaHeaders = ['No', 'Kode', 'Tujuan Pembelajaran / Materi Pokok', 'Pert.', 'JP/P', 'JP'];
    let tr1 = '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>';
    metaHeaders.forEach(function (lbl, idx) {
      tr1 += buildCellXml(
        buildParagraphXml(lbl, { align: 'center', bold: true, sizeHalfPt: 14, color: 'FFFFFF', spaceAfter: 0 }),
        { widthTwips: colWidths[idx], vMerge: 'restart', fill: C.metaHeader.hex, vAlign: 'center', padX: 20, padY: 32 }
      );
    });
    (months || []).forEach(function (m, mIdx) {
      const mFill = mIdx % 2 === 0 ? C.monthEven.hex : C.monthOdd.hex;
      const monthTitle = String(m.month || ('BULAN ' + (mIdx + 1))).toUpperCase().replace(/\s+\d{4}$/, '');
      tr1 += buildCellXml(
        buildParagraphXml(monthTitle, { align: 'center', bold: true, sizeHalfPt: 14, color: 'FFFFFF', spaceAfter: 0 }),
        { widthTwips: weekColW * 5, colSpan: 5, fill: mFill, vAlign: 'center', padX: 16, padY: 32 }
      );
    });
    tr1 += '</w:tr>';

    // Baris header 2: meta vMerge continue + angka minggu 1–5
    let tr2 = '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>';
    for (let idx = 0; idx < 6; idx++) {
      tr2 += buildCellXml(
        buildParagraphXml('', { sizeHalfPt: 12, spaceAfter: 0 }),
        { widthTwips: colWidths[idx], vMerge: 'continue', fill: C.metaHeader.hex, padX: 10, padY: 16 }
      );
    }
    for (let mIdx = 0; mIdx < (months || []).length; mIdx++) {
      for (let w = 1; w <= 5; w++) {
        tr2 += buildCellXml(
          buildParagraphXml(String(w), { align: 'center', bold: true, sizeHalfPt: 13, color: '0F172A', spaceAfter: 0 }),
          { widthTwips: weekColW, fill: C.weekHeader.hex, vAlign: 'center', padX: 6, padY: 18 }
        );
      }
    }
    tr2 += '</w:tr>';

    // Baris isi per Tujuan Pembelajaran / Materi Pokok
    let bodyRows = '';
    alloc.items.forEach(function (it, idx) {
      const descXml =
        buildParagraphXml(it.materi, {
          bold: true, sizeHalfPt: 14, color: '0F172A', spaceAfter: (it.tp && it.tp !== it.materi) ? 14 : 0
        }) +
        ((it.tp && it.tp !== it.materi)
          ? buildParagraphXml(it.tp, { sizeHalfPt: 12, color: '334155', spaceAfter: 0 })
          : '');

      let tr = '<w:tr><w:trPr><w:cantSplit/></w:trPr>' +
        buildCellXml(buildParagraphXml(String(idx + 1), { align: 'center', sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: colWidths[0], vAlign: 'center', padX: 16, padY: 24 }) +
        buildCellXml(buildParagraphXml(it.kode, { align: 'center', bold: true, sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: colWidths[1], vAlign: 'center', padX: 16, padY: 24 }) +
        buildCellXml(descXml, { widthTwips: colWidths[2], vAlign: 'center', padX: 40, padY: 24 }) +
        buildCellXml(buildParagraphXml(it.pertemuan + '\n' + it.pertRange, { align: 'center', sizeHalfPt: 12, spaceAfter: 0 }), { widthTwips: colWidths[3], vAlign: 'center', padX: 10, padY: 24 }) +
        buildCellXml(buildParagraphXml(it.jpPerPertLabel, { align: 'center', sizeHalfPt: 12, spaceAfter: 0 }), { widthTwips: colWidths[4], vAlign: 'center', padX: 10, padY: 24 }) +
        buildCellXml(buildParagraphXml(String(it.jp), { align: 'center', bold: true, sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: colWidths[5], vAlign: 'center', padX: 10, padY: 24 });

      for (let sIdx = 0; sIdx < alloc.slots.length; sIdx++) {
        const sl = alloc.slots[sIdx];
        const jpHere = it.weekAlloc[sIdx] || 0;
        if (sl.status === 'EF') {
          if (jpHere > 0) {
            tr += buildCellXml(
              buildParagraphXml(String(jpHere), {
                align: 'center', bold: true, sizeHalfPt: 13, color: C.efCellA.textHex, spaceAfter: 0
              }),
              { widthTwips: weekColW, fill: it.colorAlt ? C.efCellB.hex : C.efCellA.hex, vAlign: 'center', padX: 4, padY: 18 }
            );
          } else {
            tr += buildCellXml(
              buildParagraphXml('·', { align: 'center', sizeHalfPt: 12, color: 'CBD5E1', spaceAfter: 0 }),
              { widthTwips: weekColW, vAlign: 'center', padX: 4, padY: 18 }
            );
          }
        } else {
          const stInfo = C.status[sl.status] || C.status.LB;
          const lbl = idx === 0 ? stInfo.short : '';
          tr += buildCellXml(
            buildParagraphXml(lbl, { align: 'center', bold: true, sizeHalfPt: 11, color: stInfo.textHex, spaceAfter: 0 }),
            { widthTwips: weekColW, fill: stInfo.hex, vAlign: 'center', padX: 4, padY: 18 }
          );
        }
      }
      tr += '</w:tr>';
      bodyRows += tr;
    });

    // Baris Total Semester
    const spanW = colWidths[0] + colWidths[1] + colWidths[2];
    let totalTr = '<w:tr><w:trPr><w:cantSplit/></w:trPr>' +
      buildCellXml(
        buildParagraphXml(
          'JUMLAH TOTAL SEMESTER ' + semNum + ' (' + st.efWeeks + ' Mgg EF × ' + st.jpPerWeek + ' JP)',
          { align: 'right', bold: true, sizeHalfPt: 13, color: C.totalRow.textHex, spaceAfter: 0 }
        ),
        { widthTwips: spanW, colSpan: 3, fill: C.totalRow.hex, vAlign: 'center', padX: 40, padY: 28 }
      ) +
      buildCellXml(buildParagraphXml(String(st.totalSemMeetings), { align: 'center', bold: true, sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: colWidths[3], fill: C.totalRow.hex, vAlign: 'center', padX: 10, padY: 28 }) +
      buildCellXml(buildParagraphXml(st.meetPatternLabel, { align: 'center', bold: true, sizeHalfPt: 12, spaceAfter: 0 }), { widthTwips: colWidths[4], fill: C.totalRow.hex, vAlign: 'center', padX: 10, padY: 28 }) +
      buildCellXml(buildParagraphXml(String(st.totalSemJp), { align: 'center', bold: true, sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: colWidths[5], fill: C.totalRow.hex, vAlign: 'center', padX: 10, padY: 28 });

    for (let sIdx = 0; sIdx < alloc.slots.length; sIdx++) {
      const sl = alloc.slots[sIdx];
      if (sl.status === 'EF') {
        totalTr += buildCellXml(
          buildParagraphXml(String(sl.totalJpAssigned), {
            align: 'center', bold: true, sizeHalfPt: 12, color: C.efTotal.textHex, spaceAfter: 0
          }),
          { widthTwips: weekColW, fill: C.efTotal.hex, vAlign: 'center', padX: 4, padY: 22 }
        );
      } else {
        const stInfo = C.status[sl.status] || C.status.LB;
        totalTr += buildCellXml(
          buildParagraphXml(stInfo.short, {
            align: 'center', bold: true, sizeHalfPt: 11, color: stInfo.textHex, spaceAfter: 0
          }),
          { widthTwips: weekColW, fill: stInfo.hex, vAlign: 'center', padX: 4, padY: 22 }
        );
      }
    }
    totalTr += '</w:tr>';

    let outXml =
      buildParagraphXml(semLabel, {
        bold: true, sizeHalfPt: 20, color: '0F172A', borderLeft: C.monthEven.hex,
        spaceBefore: pageBreakBefore ? 0 : 120, spaceAfter: 55, keepNext: true,
        pageBreakBefore: Boolean(pageBreakBefore)
      }) +
      buildTableXml(tr1 + tr2 + bodyRows + totalTr, { fixed: true, totalWidth: totalW, colWidths: colWidths }) +
      buildParagraphXml(
        'Legenda Warna: Hijau = Minggu Efektif (' + st.efWeeks + ' mgg, angka = JP) | ' +
        'Kuning (ST) = STS (' + st.stsWeeks + ') | Biru (AS) = ASAS (' + st.asasWeeks + ') | ' +
        'Merah (LB) = Libur (' + st.lbWeeks + ') | Abu (KG) = Kegiatan (' + st.kgWeeks + ').',
        { italic: true, sizeHalfPt: 14, color: '334155', spaceBefore: 45, spaceAfter: 90 }
      );

    // Tabel Rincian Jadwal Per Pertemuan (2 sisi berdampingan agar hemat halaman)
    const msList = alloc.meetingSlots || [];
    if (msList.length > 0) {
      const half = Math.ceil(msList.length / 2);
      const mPct = [0.042, 0.078, 0.072, 0.233, 0.075, 0.042, 0.078, 0.072, 0.233, 0.075];
      const mColW = normalizeColumnWidths(
        mPct.map(function (p) { return Math.round(usableTwips * p); }),
        usableTwips
      );
      const mHeads = [
        'Pert', 'Waktu', 'Kode', 'Materi / Fokus Pertemuan', 'Alokasi',
        'Pert', 'Waktu', 'Kode', 'Materi / Fokus Pertemuan', 'Alokasi'
      ];

      let mRowsXml = '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' +
        mHeads.map(function (lbl, idx) {
          return buildCellXml(
            buildParagraphXml(lbl, { align: 'center', bold: true, sizeHalfPt: 14, color: C.totalRow.textHex, spaceAfter: 0 }),
            { widthTwips: mColW[idx], fill: C.totalRow.hex, vAlign: 'center', padX: 25, padY: 28 }
          );
        }).join('') + '</w:tr>';

      for (let i = 0; i < half; i++) {
        const l = msList[i];
        const r = msList[i + half];
        mRowsXml += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' +
          buildCellXml(buildParagraphXml('P' + l.pertKe, { align: 'center', bold: true, sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[0], fill: 'F8FAFC', vAlign: 'center', padX: 20, padY: 20 }) +
          buildCellXml(buildParagraphXml(l.monthShort + ' M' + l.weekNum, { align: 'center', sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[1], vAlign: 'center', padX: 20, padY: 20 }) +
          buildCellXml(buildParagraphXml(l.tpCodes.join(', '), { align: 'center', bold: true, sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[2], vAlign: 'center', padX: 20, padY: 20 }) +
          buildCellXml(buildParagraphXml(l.materis.join(' + '), { sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[3], vAlign: 'center', padX: 32, padY: 20 }) +
          buildCellXml(buildParagraphXml(l.jp + ' JP (' + (l.jp * st.jpMinutes) + '\')', { align: 'center', bold: true, sizeHalfPt: 13, color: C.meetTint.textHex, spaceAfter: 0 }), { widthTwips: mColW[4], fill: C.meetTint.hex, vAlign: 'center', padX: 16, padY: 20 }) +
          (r
            ? buildCellXml(buildParagraphXml('P' + r.pertKe, { align: 'center', bold: true, sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[5], fill: 'F8FAFC', vAlign: 'center', padX: 20, padY: 20 }) +
              buildCellXml(buildParagraphXml(r.monthShort + ' M' + r.weekNum, { align: 'center', sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[6], vAlign: 'center', padX: 20, padY: 20 }) +
              buildCellXml(buildParagraphXml(r.tpCodes.join(', '), { align: 'center', bold: true, sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[7], vAlign: 'center', padX: 20, padY: 20 }) +
              buildCellXml(buildParagraphXml(r.materis.join(' + '), { sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[8], vAlign: 'center', padX: 32, padY: 20 }) +
              buildCellXml(buildParagraphXml(r.jp + ' JP (' + (r.jp * st.jpMinutes) + '\')', { align: 'center', bold: true, sizeHalfPt: 13, color: C.meetTint.textHex, spaceAfter: 0 }), { widthTwips: mColW[9], fill: C.meetTint.hex, vAlign: 'center', padX: 16, padY: 20 })
            : buildCellXml(buildParagraphXml('', { sizeHalfPt: 13, spaceAfter: 0 }), { widthTwips: mColW[5] + mColW[6] + mColW[7] + mColW[8] + mColW[9], colSpan: 5, fill: 'F8FAFC', padX: 16, padY: 20 })) +
        '</w:tr>';
      }

      outXml +=
        buildParagraphXml(
          'Rincian Alokasi Per Pertemuan — Semester ' + semNum +
          ' (' + st.totalSemMeetings + ' Pertemuan • Pola ' + st.meetPatternLabel + '/Pert • Total ' + st.totalSemJp + ' JP)',
          { bold: true, sizeHalfPt: 17, color: '1E293B', spaceBefore: 70, spaceAfter: 45, keepNext: true }
        ) +
        buildTableXml(mRowsXml, { fixed: true, totalWidth: usableTwips, colWidths: mColW }) +
        buildParagraphXml('', { spaceBefore: 0, spaceAfter: 75 });
    }

    return outXml;
  }

  /**
   * Membangun tabel Rekapitulasi Alokasi Waktu Tahunan PROMES (Semester 1 + Semester 2).
   */
  function buildPromesAnnualRecapXml(usableTwips, pm) {
    const C = getPalettes();
    const s1 = pm.alloc1.stats;
    const s2 = pm.alloc2.stats;
    const totEf = s1.efWeeks + s2.efWeeks;
    const totMeet = s1.totalSemMeetings + s2.totalSemMeetings;
    const totJp = s1.totalSemJp + s2.totalSemJp;
    const totMins = totJp * s1.jpMinutes;

    const colW = normalizeColumnWidths(
      [0.28, 0.14, 0.14, 0.14, 0.15, 0.15].map(function (p) { return Math.round(usableTwips * p); }),
      usableTwips
    );
    const headers = ['Periode', 'Minggu EF', 'Total Pert.', 'Pola JP/Pert', 'Total JP', 'Total Menit'];

    let rowsXml = '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' +
      headers.map(function (h, idx) {
        return buildCellXml(
          buildParagraphXml(h, { align: 'center', bold: true, sizeHalfPt: 16, color: 'FFFFFF', spaceAfter: 0 }),
          { widthTwips: colW[idx], fill: C.metaHeader.hex, vAlign: 'center', padX: 45, padY: 34 }
        );
      }).join('') + '</w:tr>';

    const dataRows = [
      { cells: ['Semester 1 (Ganjil)', s1.efWeeks + ' mgg', String(s1.totalSemMeetings), s1.meetPatternLabel, s1.totalSemJp + ' JP', (s1.totalSemJp * s1.jpMinutes) + ' mnt'], fill: '', bold: false },
      { cells: ['Semester 2 (Genap)', s2.efWeeks + ' mgg', String(s2.totalSemMeetings), s2.meetPatternLabel, s2.totalSemJp + ' JP', (s2.totalSemJp * s2.jpMinutes) + ' mnt'], fill: 'F8FAFC', bold: false },
      { cells: ['TOTAL 1 TAHUN AJARAN', totEf + ' mgg', String(totMeet), s1.meetPatternLabel, totJp + ' JP', totMins + ' mnt'], fill: C.totalRow.hex, bold: true }
    ];

    dataRows.forEach(function (row) {
      rowsXml += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' +
        row.cells.map(function (val, idx) {
          return buildCellXml(
            buildParagraphXml(val, { align: idx === 0 ? 'left' : 'center', bold: row.bold, sizeHalfPt: 16, color: '0F172A', spaceAfter: 0 }),
            { widthTwips: colW[idx], fill: row.fill, vAlign: 'center', padX: 45, padY: 32 }
          );
        }).join('') + '</w:tr>';
    });

    return (
      buildParagraphXml('REKAPITULASI ALOKASI WAKTU TAHUNAN (SINKRON KALENDER EF)', {
        bold: true, sizeHalfPt: 17, color: '0F172A', spaceBefore: 60, spaceAfter: 45, keepNext: true
      }) +
      buildTableXml(rowsXml, { fixed: true, totalWidth: usableTwips, colWidths: colW }) +
      buildParagraphXml('', { spaceBefore: 0, spaceAfter: 75 })
    );
  }

  // ---------------------- 4. RENDER BLOK MARKDOWN & VISUAL KE OOXML ----------------------
  /**
   * Menghitung dimensi proporsional gambar (piksel 96 DPI) agar rapi di dalam lebar halaman Word.
   */
  function fitVisualAssetToDocxPx(asset, usableTwips, maxHeightPx, isFormula) {
    const usablePx = Math.max(240, Math.round(usableTwips / 15));
    const maxW = isFormula
      ? Math.min(usablePx - 48, 520)
      : Math.min(usablePx - 24, 600);
    const maxH = maxHeightPx || (isFormula ? 180 : 340);

    let w = Number(asset.cssWidthPx) || Math.round((Number(asset.widthPx) || 400) / 2.2);
    let h = Number(asset.cssHeightPx) || Math.round((Number(asset.heightPx) || 200) / 2.2);

    // Pastikan grafik / diagram / ilustrasi cukup besar agar angka & label terbaca nyaman
    if (!isFormula && w < maxW * 0.72 && (w / Math.max(1, h)) >= 1.15) {
      const upScale = Math.min(1.35, (maxW * 0.84) / Math.max(1, w));
      w = Math.round(w * upScale);
      h = Math.round(h * upScale);
    }

    if (w > maxW) {
      const sW = maxW / Math.max(1, w);
      w = Math.round(w * sW);
      h = Math.round(h * sW);
    }
    if (h > maxH) {
      const sH = maxH / Math.max(1, h);
      w = Math.round(w * sH);
      h = Math.round(h * sH);
    }
    return { w: Math.max(28, w), h: Math.max(18, h) };
  }

  /**
   * Merender kotak khusus Blockquote (STIMULUS HOTS, RUMUS PENTING, KUTIPAN, atau Catatan)
   * ke dalam sel tabel beraksen warna kiri agar tampil menonjol di Microsoft Word.
   */
  function buildCalloutBoxXml(block, usableTwips, baseSz, lScale) {
    const meta = block.meta ||
      (AG.visualEngine && typeof AG.visualEngine.classifyBlockquote === 'function'
        ? AG.visualEngine.classifyBlockquote(block.text)
        : {
            variant: 'default',
            label: '',
            fillHex: 'F8FAFC',
            accentHex: '1E3A8A',
            italic: false,
            text: block.text
          });

    const lines = String(block.text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    let innerXml = '';

    if (meta.label) {
      innerXml += buildParagraphXml(meta.label, {
        bold: true,
        sizeHalfPt: Math.max(15, baseSz - 2),
        color: meta.accentHex || '1E3A8A',
        spaceBefore: 0,
        spaceAfter: 35,
        keepNext: true
      });
    }

    if (!lines.length) {
      innerXml += buildParagraphXml('', { spaceAfter: 0 });
    } else {
      lines.forEach(function (ln, idx) {
        innerXml += buildParagraphXml(ln, {
          sizeHalfPt: Math.max(15, baseSz - 1),
          italic: Boolean(meta.italic),
          color: '1E293B',
          spaceBefore: 0,
          spaceAfter: idx === lines.length - 1 ? 0 : Math.round(45 * lScale),
          line: Math.round(260 * lScale)
        });
      });
    }

    const isShortBox = String(block.text || '').length < 680;
    const rowXml =
      '<w:tr>' + (isShortBox ? '<w:trPr><w:cantSplit/></w:trPr>' : '') +
        buildCellXml(innerXml, {
          widthTwips: usableTwips,
          calloutAccent: meta.accentHex || '1E3A8A',
          fill: meta.fillHex || 'F8FAFC',
          padX: 140,
          padY: 90
        }) +
      '</w:tr>';

    return (
      buildTableXml(rowXml, { borderless: true, fixed: true, totalWidth: usableTwips, colWidths: [usableTwips] }) +
      buildParagraphXml('', { spaceBefore: 0, spaceAfter: Math.round(80 * lScale) })
    );
  }

  function buildBlocksXml(blocks, usableTwips, isLandscape, specs, mediaHelper) {
    let xml = '';
    let figureCounter = 0;
    const fScale = (specs && specs.fontScale) || 1;
    const lScale = (specs && specs.lineScale) || 1;
    const baseSz = Math.round((isLandscape ? 18 : 20) * fScale);
    const tblBaseSz = Math.round((isLandscape ? 16 : 18) * fScale);
    const bodyLine = Math.round(276 * lScale);
    const listLine = Math.round(266 * lScale);
    const cellPadY = Math.max(24, Math.round(36 * lScale));

    (blocks || []).forEach(function (b) {
      if (b.type === 'heading') {
        const cleanHeading = CORE ? CORE.stripMarkdownInline(b.text) : b.text;
        if (b.level === 1) {
          xml += buildParagraphXml(cleanHeading.toUpperCase(), {
            align: 'center', bold: true, sizeHalfPt: Math.round(25 * fScale), color: '000000',
            borderBottom: '0F172A', borderBottomSz: 12, spaceBefore: 80, spaceAfter: 100, keepNext: true
          });
        } else if (b.level === 2) {
          const shouldBreak = /^(MODUL\s+AJAR\s+(?:[2-9]|\d{2,})\b|LKPD\s+(?:PERTEMUAN\s+)?(?:[2-9]|\d{2,})\b|BAGIAN\s+II\b|PAKET\s+B\b)/i.test(cleanHeading);
          xml += buildParagraphXml(cleanHeading, {
            bold: true, sizeHalfPt: Math.round(21 * fScale), color: '0F172A',
            borderLeft: '1E3A8A', fill: 'EEF2FF',
            spaceBefore: shouldBreak ? 0 : Math.round(150 * lScale), spaceAfter: Math.round(70 * lScale),
            keepNext: true, pageBreakBefore: shouldBreak
          });
        } else if (b.level === 3) {
          xml += buildParagraphXml(cleanHeading, {
            bold: true, sizeHalfPt: baseSz, color: '1E3A8A',
            borderBottom: 'CBD5E1', borderBottomSz: 4,
            spaceBefore: Math.round(115 * lScale), spaceAfter: 50, keepNext: true
          });
        } else {
          xml += buildParagraphXml(cleanHeading, {
            bold: true, sizeHalfPt: Math.max(17, baseSz - 1), color: '1E293B',
            spaceBefore: Math.round(90 * lScale), spaceAfter: 40, keepNext: true
          });
        }
      } else if (b.type === 'paragraph') {
        xml += buildParagraphXml(b.text, { sizeHalfPt: baseSz, spaceAfter: Math.round(85 * lScale), line: bodyLine });
      } else if (b.type === 'blockquote') {
        xml += buildCalloutBoxXml(b, usableTwips, baseSz, lScale);
      } else if (b.type === 'math-block') {
        if (b.renderedAsset && b.renderedAsset.dataUrl && mediaHelper) {
          const rId = mediaHelper.addAsset(b.renderedAsset, 'formula');
          if (rId) {
            const dim = fitVisualAssetToDocxPx(b.renderedAsset, usableTwips, 170, true);
            xml += buildDrawingParagraphXml(rId, dim.w, dim.h, 'Formula_' + drawingIdCounter, {
              spaceBefore: 65, spaceAfter: 85, align: 'center'
            });
            return;
          }
        }
        const readableTex = CORE && typeof CORE.formatLatexReadable === 'function'
          ? CORE.formatLatexReadable(b.tex)
          : String(b.tex || '');
        xml += buildParagraphXml([{ text: readableTex, bold: false, italic: true, code: false, math: true }], {
          align: 'center', sizeHalfPt: baseSz + 2, color: '0F172A', fill: 'F8FAFC',
          spaceBefore: 65, spaceAfter: 85
        });
      } else if (b.type === 'chart' || b.type === 'svg-diagram' || b.type === 'image-prompt') {
        figureCounter++;
        const captionText = String(b.caption || (b.renderedAsset && b.renderedAsset.caption) || '').trim();
        const kindLabel = b.type === 'chart'
          ? 'Grafik'
          : (b.type === 'svg-diagram' ? 'Diagram' : 'Gambar');
        const fullCaption = kindLabel + ' ' + figureCounter + (captionText ? ('. ' + captionText) : '');

        if (b.renderedAsset && b.renderedAsset.dataUrl && mediaHelper) {
          const rId = mediaHelper.addAsset(b.renderedAsset, b.type.replace(/[^a-z]/g, ''));
          if (rId) {
            const dim = fitVisualAssetToDocxPx(b.renderedAsset, usableTwips, isLandscape ? 290 : 340, false);
            xml += buildDrawingParagraphXml(rId, dim.w, dim.h, kindLabel + '_' + figureCounter, {
              spaceBefore: 70, spaceAfter: 30, keepNext: true, align: 'center'
            });
            xml += buildParagraphXml(fullCaption, {
              align: 'center', italic: true, sizeHalfPt: Math.max(15, baseSz - 2), color: '475569',
              spaceBefore: 0, spaceAfter: Math.round(95 * lScale)
            });
            return;
          }
        }

        // Fallback rapi bila visual gagal dirender
        const fbNote = '[' + fullCaption + (b.renderError ? (' — Catatan render: ' + b.renderError) : '') + ']';
        xml += buildParagraphXml(fbNote, {
          align: 'center', italic: true, sizeHalfPt: Math.max(15, baseSz - 2), color: '475569',
          fill: 'F8FAFC', borderLeft: '64748B', spaceBefore: 60, spaceAfter: 85
        });
      } else if (b.type === 'code') {
        xml += buildParagraphXml([{ text: b.text, bold: false, italic: false, code: true }], {
          sizeHalfPt: 16, fill: 'F1F5F9', indentLeft: 140, spaceBefore: 55, spaceAfter: 85
        });
      } else if (b.type === 'hr') {
        xml += buildParagraphXml('', {
          borderBottom: '94A3B8', borderBottomSz: 6, spaceBefore: 50, spaceAfter: 75
        });
      } else if (b.type === 'list') {
        (b.items || []).forEach(function (item, idx) {
          const prefix = b.ordered ? ((idx + 1) + '. ') : '• ';
          xml += buildParagraphXml(prefix + item, {
            sizeHalfPt: baseSz, indentLeft: 340, hanging: 190, spaceAfter: Math.round(42 * lScale), line: listLine
          });
        });
        xml += buildParagraphXml('', { spaceBefore: 0, spaceAfter: 40 });
      } else if (b.type === 'table') {
        const colCount = Math.max(1, (b.headers || []).length);
        const weights = CORE
          ? CORE.computeProportionalColumnWeights(b.headers, b.rows)
          : b.headers.map(function () { return 1; });
        const totalWeight = weights.reduce(function (a, c) { return a + c; }, 0);
        const rawWidths = weights.map(function (w) { return Math.max(380, Math.round((w / Math.max(0.01, totalWeight)) * usableTwips)); });
        const colWidths = normalizeColumnWidths(rawWidths, usableTwips);
        const cellSz = colCount >= 8 ? Math.max(13, tblBaseSz - 3) : (colCount >= 6 ? Math.max(15, tblBaseSz - 2) : tblBaseSz);

        let rowsXml = '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' +
          b.headers.map(function (h, cIdx) {
            const center = CORE && CORE.isCenterColumnHeader(h);
            const hClean = CORE ? CORE.stripMarkdownInline(h) : h;
            return buildCellXml(
              buildParagraphXml(hClean, { align: center ? 'center' : 'left', bold: true, sizeHalfPt: cellSz, color: '0F172A', spaceAfter: 0 }),
              { widthTwips: colWidths[cIdx], fill: 'E2E8F0', vAlign: 'center', padX: 52, padY: cellPadY + 6 }
            );
          }).join('') + '</w:tr>';

        (b.rows || []).forEach(function (r, rIdx) {
          const fill = rIdx % 2 === 1 ? 'F8FAFC' : '';
          // Hitung panjang isi baris agar baris skenario sintaks yang sangat panjang tidak menyisakan ruang kosong besar di bawah halaman
          let rowCharLen = 0;
          for (let cIdx = 0; cIdx < colCount; cIdx++) {
            rowCharLen += String(r[cIdx] != null ? r[cIdx] : '').length;
          }
          const allowCantSplit = rowCharLen < 950;
          rowsXml += '<w:tr>' + (allowCantSplit ? '<w:trPr><w:cantSplit/></w:trPr>' : '');
          for (let cIdx = 0; cIdx < colCount; cIdx++) {
            const cellVal = r[cIdx] != null ? r[cIdx] : '';
            const center = CORE && CORE.isCenterColumnHeader(b.headers[cIdx]);
            rowsXml += buildCellXml(
              buildParagraphXml(cellVal, { align: center ? 'center' : 'left', sizeHalfPt: cellSz, spaceAfter: 0, line: Math.round(242 * lScale) }),
              { widthTwips: colWidths[cIdx], fill: fill, padX: 52, padY: cellPadY }
            );
          }
          rowsXml += '</w:tr>';
        });

        xml += buildTableXml(rowsXml, { fixed: true, totalWidth: usableTwips, colWidths: colWidths }) +
          buildParagraphXml('', { spaceBefore: 0, spaceAfter: 80 });
      }
    });

    return xml;
  }

  // ---------------------- 5. KOMPOSISI FILE XML PAKET .DOCX ----------------------
  function buildHeaderXml(headerText) {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        buildParagraphXml(headerText, {
          align: 'right', italic: true, sizeHalfPt: 15, color: '64748B',
          borderBottom: 'CBD5E1', borderBottomSz: 4, spaceBefore: 0, spaceAfter: 40
        }) +
      '</w:hdr>'
    );
  }

  function buildFooterXml(usableTwips, footerLeft) {
    const leftW = Math.round(usableTwips * 0.72);
    const rightW = usableTwips - leftW;

    const leftP = buildParagraphXml(footerLeft, {
      align: 'left', sizeHalfPt: 15, color: '64748B', spaceBefore: 25, spaceAfter: 0
    });

    const rightP =
      '<w:p><w:pPr><w:spacing w:before="25" w:after="0"/><w:jc w:val="right"/></w:pPr>' +
        '<w:r><w:rPr><w:rFonts w:ascii="' + activeDocxFont + '" w:hAnsi="' + activeDocxFont + '" w:cs="' + activeDocxFont + '"/><w:color w:val="475569"/><w:sz w:val="15"/><w:szCs w:val="15"/></w:rPr>' +
        '<w:t xml:space="preserve">Halaman </w:t></w:r>' +
        makeWordFieldRun('PAGE', 15, '0F172A') +
        '<w:r><w:rPr><w:rFonts w:ascii="' + activeDocxFont + '" w:hAnsi="' + activeDocxFont + '" w:cs="' + activeDocxFont + '"/><w:color w:val="475569"/><w:sz w:val="15"/><w:szCs w:val="15"/></w:rPr>' +
        '<w:t xml:space="preserve"> dari </w:t></w:r>' +
        makeWordFieldRun('NUMPAGES', 15, '0F172A') +
      '</w:p>';

    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:tbl>' +
          '<w:tblPr>' +
            '<w:tblW w:w="' + usableTwips + '" w:type="dxa"/>' +
            '<w:tblBorders>' +
              '<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
              '<w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>' +
              '<w:insideH w:val="none"/><w:insideV w:val="none"/>' +
            '</w:tblBorders>' +
            '<w:tblLayout w:type="fixed"/>' +
          '</w:tblPr>' +
          '<w:tblGrid><w:gridCol w:w="' + leftW + '"/><w:gridCol w:w="' + rightW + '"/></w:tblGrid>' +
          '<w:tr>' +
            buildCellXml(leftP, { widthTwips: leftW, borderless: true, padX: 0, padY: 20 }) +
            buildCellXml(rightP, { widthTwips: rightW, borderless: true, padX: 0, padY: 20 }) +
          '</w:tr>' +
        '</w:tbl>' +
      '</w:ftr>'
    );
  }

  function buildStylesXml() {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:docDefaults>' +
          '<w:rPrDefault><w:rPr>' +
            '<w:rFonts w:ascii="' + activeDocxFont + '" w:hAnsi="' + activeDocxFont + '" w:cs="' + activeDocxFont + '"/>' +
            '<w:color w:val="111827"/>' +
            '<w:sz w:val="20"/><w:szCs w:val="20"/>' +
          '</w:rPr></w:rPrDefault>' +
          '<w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
        '</w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
          '<w:name w:val="Normal"/>' +
          '<w:qFormat/>' +
        '</w:style>' +
      '</w:styles>'
    );
  }

  function buildCorePropsXml(meta) {
    const nowIso = new Date().toISOString();
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
        'xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
        'xmlns:dcterms="http://purl.org/dc/terms/" ' +
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        '<dc:title>' + escXml(meta.stageTitle + ' — ' + meta.mapel) + '</dc:title>' +
        '<dc:subject>' + escXml('Perangkat Ajar TA ' + meta.year + ' | ' + meta.schoolName) + '</dc:subject>' +
        '<dc:creator>' + escXml(meta.teacherName || 'AdminGuru Pro 2026') + '</dc:creator>' +
        '<dcterms:created xsi:type="dcterms:W3CDTF">' + nowIso + '</dcterms:created>' +
        '<dcterms:modified xsi:type="dcterms:W3CDTF">' + nowIso + '</dcterms:modified>' +
      '</cp:coreProperties>'
    );
  }

  function buildContentTypesXml(extraExts) {
    const defaultExts = {
      rels: 'application/vnd.openxmlformats-package.relationships+xml',
      xml: 'application/xml',
      png: 'image/png'
    };
    Object.assign(defaultExts, extraExts || {});

    const defaultsXml = Object.keys(defaultExts).map(function (ext) {
      return '<Default Extension="' + ext + '" ContentType="' + defaultExts[ext] + '"/>';
    }).join('');

    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        defaultsXml +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
        '<Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
        '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
        '<Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
      '</Types>'
    );
  }

  function buildRootRelsXml() {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdDoc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rIdCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '</Relationships>'
    );
  }

  // ---------------------- 6. GENERATOR BLOB & UNDUH .DOCX ----------------------
  /**
   * Menghasilkan Blob file Word (.docx OOXML) siap simpan atau dimasukkan ke paket .ZIP.
   */
  async function generateDocxBlobForStage(stageId, rawMd, customMeta) {
    if (!CORE) {
      throw new Error('Modul parser js/06a-promes-parser.js belum dimuat.');
    }
    const contentText = String(rawMd || '').trim();
    if (!contentText) {
      throw new Error('Konten dokumen tahap ini masih kosong.');
    }

    // Muat hanya JSZip (tidak perlu menunggu CDN jsPDF saat ekspor Word)
    await U.ensureExportLibraries({ zip: true, pdf: false });
    if (!window.JSZip) {
      throw new Error('Pustaka JSZip gagal dimuat. Periksa koneksi internet Anda.');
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

    const zip = new window.JSZip();
    const extraImageTypes = {};
    const rels = [
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
      '<Relationship Id="rIdHeaderDefault" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>',
      '<Relationship Id="rIdHeaderFirst" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/>',
      '<Relationship Id="rIdFooterDefault" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
      '<Relationship Id="rIdFooterFirst" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>'
    ];

    // Helper mendaftarkan aset gambar dinamis (formula, grafik, diagram SVG, ilustrasi AI) ke arsip DOCX
    let visualMediaCounter = 0;
    const mediaHelper = {
      addAsset: function (asset, prefix) {
        if (!asset || !asset.dataUrl) return '';
        const base64 = asset.base64 || String(asset.dataUrl).split(',')[1] || '';
        if (!base64) return '';
        visualMediaCounter++;
        const fmt = detectImageFormat(asset.dataUrl);
        const safePrefix = String(prefix || 'img').replace(/[^a-zA-Z0-9]/g, '') || 'img';
        const fileName = safePrefix + '_' + visualMediaCounter + '.' + fmt.ext;
        const rId = 'rIdVisual' + visualMediaCounter;
        extraImageTypes[fmt.ext] = fmt.mime;
        zip.file('word/media/' + fileName, base64, { base64: true });
        rels.push(
          '<Relationship Id="' + rId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + fileName + '"/>'
        );
        return rId;
      }
    };

    let logoDinasInfo = null;
    let logoSekolahInfo = null;

    if (showKop && school.logoDinas) {
      const m = await U.getImageMeta(school.logoDinas);
      if (m && m.base64) {
        const fmt = detectImageFormat(school.logoDinas);
        const fileName = 'logoDinas.' + fmt.ext;
        extraImageTypes[fmt.ext] = fmt.mime;
        m.rId = 'rIdLogoDinas';
        logoDinasInfo = m;
        zip.file('word/media/' + fileName, m.base64, { base64: true });
        rels.push('<Relationship Id="rIdLogoDinas" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + fileName + '"/>');
      }
    }

    if (showKop && school.logoSekolah) {
      const m = await U.getImageMeta(school.logoSekolah);
      if (m && m.base64) {
        const fmt = detectImageFormat(school.logoSekolah);
        const fileName = 'logoSekolah.' + fmt.ext;
        extraImageTypes[fmt.ext] = fmt.mime;
        m.rId = 'rIdLogoSekolah';
        logoSekolahInfo = m;
        zip.file('word/media/' + fileName, m.base64, { base64: true });
        rels.push('<Relationship Id="rIdLogoSekolah" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + fileName + '"/>');
      }
    }

    const pageW = mmToTwips(specs.widthMm);
    const pageH = mmToTwips(specs.heightMm);
    const marginX = mmToTwips(specs.marginXMm);
    const marginTop = mmToTwips(specs.marginTopMm);
    const marginBot = mmToTwips(specs.marginBottomMm);
    const usableTwips = Math.max(4000, pageW - marginX * 2);
    const isLand = specs.orientation === 'landscape';

    const prevFont = activeDocxFont;
    activeDocxFont = specs.docxFont || 'Calibri';

    let bodyXml = '';
    try {
      if (showKop) {
        bodyXml += buildKopXml(usableTwips, logoDinasInfo, logoSekolahInfo);
      }

      if (stageId === 'promes') {
        const pm = CORE.buildPromesModelFromMarkdown(contentText);
        const yrs = extractSemesterYearPair(meta, pm);
        bodyXml += buildParagraphXml('PROGRAM SEMESTER (PROMES)', {
          align: 'center', bold: true, sizeHalfPt: 25, color: '000000',
          borderBottom: '0F172A', borderBottomSz: 12, spaceBefore: 30, spaceAfter: 80, keepNext: true
        });
        bodyXml += buildIdentityTableXml(usableTwips, meta);
        bodyXml += buildPromesSemesterXml(usableTwips, 1, 'A. SEMESTER 1 (GANJIL) — JULI S.D. DESEMBER ' + yrs.y1, pm.sem1Months, pm.alloc1, false);
        bodyXml += buildPromesSemesterXml(usableTwips, 2, 'B. SEMESTER 2 (GENAP) — JANUARI S.D. JUNI ' + yrs.y2, pm.sem2Months, pm.alloc2, true);
        bodyXml += buildPromesAnnualRecapXml(usableTwips, pm);

        if (pm.catatan) {
          bodyXml += buildParagraphXml('Catatan Pelaksanaan: ' + pm.catatan, {
            sizeHalfPt: 17, color: '1E293B', borderLeft: '0F766E', fill: 'F0FDFA',
            indentLeft: 200, spaceBefore: 40, spaceAfter: 80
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
            bodyXml += buildBlocksXml(tailBlocks, usableTwips, isLand, specs, mediaHelper);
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
          bodyXml += buildBlocksXml([blocks[0]], usableTwips, isLand, specs, mediaHelper);
          bodyXml += buildIdentityTableXml(usableTwips, meta);
          bodyXml += buildBlocksXml(blocks.slice(1), usableTwips, isLand, specs, mediaHelper);
        } else {
          bodyXml += buildParagraphXml(String(meta.stageTitle || stageId).toUpperCase(), {
            align: 'center', bold: true, sizeHalfPt: 25, color: '000000',
            borderBottom: '0F172A', borderBottomSz: 12, spaceBefore: 30, spaceAfter: 85, keepNext: true
          });
          bodyXml += buildIdentityTableXml(usableTwips, meta);
          bodyXml += buildBlocksXml(blocks, usableTwips, isLand, specs, mediaHelper);
        }
      }

      if (showKop) {
        bodyXml += buildTtdXml(usableTwips, meta);
      }

      const headerLabel = meta.stageTitle + ' — ' + meta.mapel + ' (Kls ' + meta.kelas + ') • TA ' + meta.year;
      const footerLabel = meta.schoolName + ' • ' + meta.stageLabel + ' • ' + specs.sizeKey + ' ' + (isLand ? 'Landscape' : 'Portrait');
      const footerXml = buildFooterXml(usableTwips, footerLabel);

      const sectPrXml =
        '<w:sectPr>' +
          '<w:headerReference w:type="default" r:id="rIdHeaderDefault"/>' +
          '<w:headerReference w:type="first" r:id="rIdHeaderFirst"/>' +
          '<w:footerReference w:type="default" r:id="rIdFooterDefault"/>' +
          '<w:footerReference w:type="first" r:id="rIdFooterFirst"/>' +
          '<w:pgSz w:w="' + pageW + '" w:h="' + pageH + '" w:orient="' + specs.orientation + '"/>' +
          '<w:pgMar w:top="' + marginTop + '" w:right="' + marginX + '" w:bottom="' + marginBot + '" w:left="' + marginX + '" w:header="360" w:footer="360" w:gutter="0"/>' +
          '<w:titlePg/>' +
        '</w:sectPr>';

      const documentXml =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document ' +
          'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
          'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
          'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
          'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<w:body>' + bodyXml + sectPrXml + '</w:body>' +
        '</w:document>';

      const docRelsXml =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          rels.join('') +
        '</Relationships>';

      zip.file('[Content_Types].xml', buildContentTypesXml(extraImageTypes));
      zip.file('_rels/.rels', buildRootRelsXml());
      zip.file('docProps/core.xml', buildCorePropsXml(meta));
      zip.file('word/_rels/document.xml.rels', docRelsXml);
      zip.file('word/styles.xml', buildStylesXml());
      zip.file('word/header1.xml', buildHeaderXml(headerLabel));
      zip.file('word/header2.xml', buildHeaderXml(''));
      zip.file('word/footer1.xml', footerXml);
      zip.file('word/footer2.xml', footerXml);
      zip.file('word/document.xml', documentXml);
    } finally {
      activeDocxFont = prevFont;
    }

    const blob = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });

    return {
      blob: blob,
      fileName: meta.baseFileName + '.docx',
      specs: specs,
      meta: meta
    };
  }

  /**
   * Mengunduh langsung 1 dokumen tahap aktif / arsip sebagai file .docx resmi.
   */
  async function exportStageDocx(stageId, rawMd, customMeta) {
    const text = String(rawMd || '').trim();
    if (!text) {
      U.showToast('Dokumen masih kosong. Buat atau isi draf terlebih dahulu sebelum mengunduh DOCX.', 'warning');
      return;
    }

    const vis = (AG.visualEngine && typeof AG.visualEngine.inspectVisualElementsInMarkdown === 'function')
      ? AG.visualEngine.inspectVisualElementsInMarkdown(text)
      : null;
    const pendingImgs = vis ? Math.max(0, vis.imagePrompts - vis.cachedImages) : 0;

    U.showToast(
      pendingImgs > 0
        ? ('Menyusun DOCX + merender otomatis ' + Math.min(3, pendingImgs) + ' ilustrasi AI...')
        : 'Menyusun file Microsoft Word (.docx)...',
      'info'
    );

    try {
      const result = await generateDocxBlobForStage(stageId, text, customMeta);
      U.triggerBlobDownload(result.blob, result.fileName);
      U.showToast(
        'DOCX berhasil diunduh (' + result.specs.sizeKey + ' ' +
        (result.specs.orientation === 'landscape' ? 'Landscape' : 'Portrait') + '): ' + result.fileName,
        'success'
      );
      // Segarkan pratinjau visual bila ilustrasi baru selesai masuk cache
      if (pendingImgs > 0 && AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
        AG.pipeline.renderDesignStudioPanel();
      }
    } catch (err) {
      console.error('[Export DOCX] Error:', err);
      U.showToast('Gagal membuat DOCX: ' + (err.message || err), 'error');
    }
  }

  // ---------------------- 7. EKSPOR NAMESPACE ----------------------
  AG.docxExporter = {
    generateDocxBlobForStage: generateDocxBlobForStage,
    exportStageDocx: exportStageDocx
  };

  AG.exporter = Object.assign(AG.exporter || {}, {
    generateDocxBlobForStage: generateDocxBlobForStage,
    exportStageDocx: exportStageDocx
  });
})(window);
