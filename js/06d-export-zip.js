/* ============================================================================
   AdminGuru Pro 2026 — js/06d-export-zip.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Mengemas dokumen parsial (pilihan centang) maupun seluruh 9 tahap sekaligus
     ke dalam satu arsip .ZIP (menggunakan JSZip) dengan struktur folder rapi:
       • Jika format "both" -> folder DOCX/ dan PDF/ + 00_RINGKASAN_PAKET.txt
       • Jika format "docx" atau "pdf" -> langsung di root ZIP + 00_RINGKASAN_PAKET.txt
   - Menampilkan modal progres real-time (progress bar & log tiap file) tanpa
     membekukan UI, aman bila pengguna menutup modal di tengah proses
   - Menangani error per file secara terisolasi agar file lain tetap terkemas
   - Menyediakan tombol Unduh Ulang paket terakhir & ekspor dari arsip tersimpan
   - Melengkapi namespace AG.exporter (exportStagesAsZip, dkk.) untuk js/05-pipeline.js
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const CONST = AG.CONST || {};
  const state = AG.state || {};
  const U = AG.util || {};

  // Guard agar klik ganda pada tombol ZIP tidak memicu dua proses kompresi paralel
  let isZipBuilding = false;
  // Simpan referensi paket .ZIP terakhir untuk tombol "Unduh Ulang" di modal hasil
  let lastZipBundle = null;

  // ---------------------- 1. UTILITAS FORMAT & PENAMAAN ----------------------
  function normalizeExportFormat(fmt) {
    const f = String(fmt || 'both').trim().toLowerCase();
    if (f === 'docx' || f === 'pdf' || f === 'both') return f;
    return 'both';
  }

  function formatLabel(fmt) {
    if (fmt === 'docx') return 'DOCX';
    if (fmt === 'pdf') return 'PDF';
    return 'DOCX_PDF';
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function getDateStamp() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return String(y) + m + d;
  }

  /**
   * Mencegah tabrakan path file di dalam arsip .ZIP bila ada dua item
   * dengan nama dasar yang sama (misal saat mengekspor beberapa arsip).
   */
  function ensureUniqueZipPath(usedPaths, targetPath) {
    if (!usedPaths.has(targetPath)) {
      usedPaths.add(targetPath);
      return targetPath;
    }
    const dotIdx = targetPath.lastIndexOf('.');
    const base = dotIdx >= 0 ? targetPath.slice(0, dotIdx) : targetPath;
    const ext = dotIdx >= 0 ? targetPath.slice(dotIdx) : '';
    let counter = 2;
    let candidate = base + '_' + counter + ext;
    while (usedPaths.has(candidate)) {
      counter++;
      candidate = base + '_' + counter + ext;
    }
    usedPaths.add(candidate);
    return candidate;
  }

  function getStageMeta(stageId) {
    const stages = Array.isArray(CONST.PIPELINE_STAGES) ? CONST.PIPELINE_STAGES : [];
    return stages.find(function (s) { return s.id === stageId; }) || {
      id: stageId,
      step: 0,
      short: String(stageId || 'DOK').toUpperCase(),
      title: String(stageId || 'Dokumen')
    };
  }

  function getSafeSlug(val, fallback) {
    if (U && typeof U.slugifyFile === 'function') return U.slugifyFile(val, fallback);
    const cleaned = String(val || '').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return cleaned || (fallback || 'Dokumen');
  }

  function getActiveKopPreference(overrideVal) {
    if (typeof overrideVal === 'boolean') return overrideVal;
    const el = U.$('toggle-kop-surat');
    return el ? Boolean(el.checked) : true;
  }

  /**
   * Mengonversi Blob hasil DOCX/PDF ke Uint8Array sebelum dimasukkan ke JSZip luar
   * agar 100% bebas error nested-Blob di Chrome/Edge/Firefox maupun mode file://.
   */
  async function blobToUint8Array(blob) {
    if (!blob) throw new Error('Data file kosong.');
    if (typeof blob.arrayBuffer === 'function') {
      const buf = await blob.arrayBuffer();
      return new Uint8Array(buf);
    }
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(new Uint8Array(reader.result)); };
      reader.onerror = function () { reject(new Error('Gagal membaca buffer file untuk ZIP.')); };
      reader.readAsArrayBuffer(blob);
    });
  }

  /**
   * Mencoba memuat ulang skrip modul lokal (06a/06b/06c) secara langsung bila
   * sebelumnya belum sempat tereksekusi atau terlewat karena cache browser.
   */
  function tryReloadLocalModuleScript(relPath) {
    return new Promise(function (resolve) {
      let settled = false;
      const done = function (ok) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(function () { done(false); }, 5000);
      const isFile = typeof U.isFileProtocol === 'function'
        ? U.isFileProtocol()
        : (window.location && window.location.protocol === 'file:');
      const sc = document.createElement('script');
      sc.src = isFile ? relPath : (relPath + '?r=' + Date.now());
      sc.async = true;
      sc.onload = function () { done(true); };
      sc.onerror = function () {
        try { sc.remove(); } catch (_) {}
        done(false);
      };
      document.head.appendChild(sc);
    });
  }

  // ---------------------- 2. REKAP README PAKET (.TXT) ----------------------
  /**
   * Menyusun file teks 00_RINGKASAN_PAKET.txt agar guru mudah mengecek
   * identitas, acuan kalender EF, dan daftar berkas yang berhasil dikemas.
   */
  function buildPackageReadmeText(summary) {
    const school = (state.DB && state.DB.school) || {};
    const reg = (state.DB && state.DB.regulation) || {};
    const core = AG.exporterCore;
    const cal = (core && typeof core.getCalendarSummary === 'function')
      ? core.getCalendarSummary()
      : (AG.master && typeof AG.master.computeCalendarStats === 'function'
          ? AG.master.computeCalendarStats()
          : { s1: { efWeeks: 0, meetings: 0, jp: 0 }, s2: { efWeeks: 0, meetings: 0, jp: 0 }, jpPerWeek: 4, meetPerWeek: 2, jpMinutes: 40 });

    const lines = [
      '========================================================================',
      'PAKET PERANGKAT AJAR — ADMINGURU PRO 2026',
      '========================================================================',
      'Waktu Ekspor     : ' + new Date().toLocaleString('id-ID'),
      'Format Paket     : ' + summary.format.toUpperCase(),
      'Ukuran Kertas    : ' + (school.paperSize === 'F4' ? 'F4 / Folio (215 x 330 mm)' : 'A4 (210 x 297 mm)'),
      'Mode Orientasi   : ' + (school.paperOrientation || 'auto') + ' (PROMES otomatis Landscape)',
      'Kop & TTD Resmi  : ' + (summary.includeKop ? 'Disertakan' : 'Tidak disertakan'),
      '',
      '--- IDENTITAS SEKOLAH & GURU ---',
      'Satuan Pendidikan: ' + (school.name || '-'),
      'NPSN             : ' + (school.npsn || '-'),
      'Alamat           : ' + (school.address || '-'),
      'Kota / Kabupaten : ' + (school.city || '-'),
      'Tahun Ajaran     : ' + (school.year || '2026/2027'),
      'Kepala Sekolah   : ' + (school.kepsek || '-') + ' (NIP. ' + (school.kepsekNip || '-') + ')',
      'Guru Pengampu    : ' + (summary.ctx.teacherName || '-') + ' (NIP. ' + (summary.ctx.teacherNip || '-') + ')',
      'Mata Pelajaran   : ' + (summary.ctx.mapel || '-'),
      'Jenjang/Kls/Fase : ' + (summary.ctx.jenjang || '-') + ' / Kelas ' + (summary.ctx.kelas || '-') + ' / Fase ' + (summary.ctx.fase || '-'),
      '',
      '--- ACUAN REGULASI & KALENDER PENDIDIKAN ---',
      'Dasar Hukum      : ' + (reg.skUtama || 'Kepka BKPDM No. 020/2026'),
      'Perubahan        : ' + (reg.skUbah || '-'),
      'Beban Mingguan   : ' + cal.jpPerWeek + ' JP/mgg | ' + cal.meetPerWeek + ' pert/mgg | ' + cal.jpMinutes + ' mnt/JP',
      'Semester 1       : ' + cal.s1.efWeeks + ' mgg EF | ' + cal.s1.meetings + ' pert | ' + cal.s1.jp + ' JP',
      'Semester 2       : ' + cal.s2.efWeeks + ' mgg EF | ' + cal.s2.meetings + ' pert | ' + cal.s2.jp + ' JP',
      'Total 1 Tahun    : ' + (cal.s1.efWeeks + cal.s2.efWeeks) + ' mgg EF | ' + (cal.s1.meetings + cal.s2.meetings) + ' pert | ' + (cal.s1.jp + cal.s2.jp) + ' JP',
      '',
      '--- DAFTAR FILE BERHASIL DIKEMAS (' + summary.entries.length + ' file) ---'
    ];

    if (!summary.entries.length) {
      lines.push('(Tidak ada file yang berhasil dibuat)');
    } else {
      summary.entries.forEach(function (e, idx) {
        lines.push(
          String(idx + 1).padStart(2, ' ') + '. ' + e.zipPath +
          '  [' + e.format.toUpperCase() + ' | ' + e.sizeLabel + ' | ' +
          e.paper + ' ' + e.orientation + ']'
        );
      });
    }

    if (summary.errors.length) {
      lines.push('');
      lines.push('--- DAFTAR KENDALA / DILEWATI (' + summary.errors.length + ') ---');
      summary.errors.forEach(function (err, idx) {
        lines.push(String(idx + 1).padStart(2, ' ') + '. ' + err.label + ' — ' + err.message);
      });
    }

    lines.push('');
    lines.push('Dibuat otomatis oleh AdminGuru Pro 2026 (DOCX OOXML + PDF Vektor).');
    return lines.join('\r\n');
  }

  // ---------------------- 3. MODAL PROGRES REAL-TIME ----------------------
  function openZipProgressModal(titleText, totalTasks) {
    U.openModal(
      titleText,
      '<div class="space-y-3">' +
        '<div class="flex items-center justify-between text-xs">' +
          '<span id="zip-progress-status" class="font-semibold text-slate-800">Menyiapkan pustaka ekspor (JSZip / jsPDF)...</span>' +
          '<span id="zip-progress-pct" class="font-mono font-bold text-indigo-700">0%</span>' +
        '</div>' +
        '<div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">' +
          '<div id="zip-progress-bar" class="h-full bg-indigo-600 transition-all duration-150" style="width:0%"></div>' +
        '</div>' +
        '<div class="text-[11px] text-slate-500">Total berkas yang diproses: <strong class="font-mono text-slate-800">' + totalTasks + '</strong></div>' +
        '<div id="zip-progress-log" class="bg-slate-950 text-slate-200 rounded-lg p-3 font-mono text-[11px] leading-relaxed max-h-56 overflow-y-auto space-y-0.5">' +
          '<div class="text-slate-400">Memulai pengemasan paket perangkat ajar...</div>' +
        '</div>' +
      '</div>',
      '<button type="button" id="zip-btn-redownload" disabled onclick="downloadLastExportZip()" ' +
        'class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold">Unduh Ulang .ZIP</button>' +
      '<button type="button" id="zip-btn-close" onclick="closeModal()" ' +
        'class="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100">Tutup</button>'
    );
  }

  function updateZipProgressUI(doneCount, totalCount, statusText, barTone) {
    const pct = totalCount > 0 ? Math.min(100, Math.round((doneCount / totalCount) * 100)) : 0;
    const statusEl = U.$('zip-progress-status');
    const pctEl = U.$('zip-progress-pct');
    const barEl = U.$('zip-progress-bar');

    if (statusEl) statusEl.textContent = statusText || '';
    if (pctEl) pctEl.textContent = pct + '%';
    if (barEl) {
      barEl.style.width = pct + '%';
      barEl.className = 'h-full transition-all duration-150 ' + (
        barTone === 'success' ? 'bg-emerald-600' :
        barTone === 'warning' ? 'bg-amber-500' :
        barTone === 'error' ? 'bg-rose-600' :
        'bg-indigo-600'
      );
    }
  }

  function appendZipLog(text, tone) {
    const log = U.$('zip-progress-log');
    if (!log) return;
    const row = document.createElement('div');
    if (tone === 'ok') row.className = 'text-emerald-300';
    else if (tone === 'err') row.className = 'text-rose-300';
    else if (tone === 'info') row.className = 'text-sky-300';
    row.textContent = text;
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
  }

  function enableZipRedownloadButton() {
    const btn = U.$('zip-btn-redownload');
    if (btn) btn.disabled = !lastZipBundle;
  }

  // ---------------------- 4. CORE GENERATOR PAKET .ZIP ----------------------
  /**
   * Mengonversi array item [{ stageId, content, customMeta }] menjadi 1 Blob .ZIP.
   * Setiap format (DOCX / PDF) dibangun terpisah dengan isolasi error per file.
   */
  async function generateZipBlobFromItems(items, format, options) {
    const opts = options || {};
    const normFmt = normalizeExportFormat(format);
    const formats = normFmt === 'both' ? ['docx', 'pdf'] : [normFmt];
    const includeKop = getActiveKopPreference(opts.includeKop);
    const validItems = (items || []).filter(function (it) {
      return it && it.stageId && String(it.content || '').trim().length > 0;
    });

    if (!validItems.length) {
      throw new Error('Tidak ada dokumen berisi teks yang siap dikemas ke .ZIP.');
    }

    await U.ensureExportLibraries({ zip: true, pdf: formats.includes('pdf') });
    if (!window.JSZip) {
      throw new Error('Pustaka JSZip gagal dimuat. Periksa koneksi internet Anda.');
    }

    // Pemulihan otomatis jika modul parser/DOCX/PDF belum terdaftar di window.AG
    if (!AG.exporterCore) {
      await tryReloadLocalModuleScript('js/06a-promes-parser.js');
    }

    let docxGen = (AG.docxExporter && AG.docxExporter.generateDocxBlobForStage) ||
      (AG.exporter && AG.exporter.generateDocxBlobForStage);
    if (formats.includes('docx') && typeof docxGen !== 'function') {
      await tryReloadLocalModuleScript('js/06b-export-docx.js');
      docxGen = (AG.docxExporter && AG.docxExporter.generateDocxBlobForStage) ||
        (AG.exporter && AG.exporter.generateDocxBlobForStage);
    }

    let pdfGen = (AG.pdfExporter && AG.pdfExporter.generatePdfBlobForStage) ||
      (AG.exporter && AG.exporter.generatePdfBlobForStage);
    if (formats.includes('pdf') && typeof pdfGen !== 'function') {
      await tryReloadLocalModuleScript('js/06c-export-pdf.js');
      pdfGen = (AG.pdfExporter && AG.pdfExporter.generatePdfBlobForStage) ||
        (AG.exporter && AG.exporter.generatePdfBlobForStage);
    }

    if (formats.includes('docx') && typeof docxGen !== 'function') {
      throw new Error('Modul pembuat Word (js/06b-export-docx.js) gagal dimuat. Cek nama file di folder js/ atau error sintaks di F12 → Console.');
    }
    if (formats.includes('pdf') && typeof pdfGen !== 'function') {
      throw new Error('Modul pembuat PDF (js/06c-export-pdf.js) gagal dimuat. Pastikan isi file sudah versi terbaru tanpa error (cek F12 → Console) dan tekan Ctrl+Shift+R. Sementara Anda juga bisa memilih format "Khusus MS Word (.docx)".');
    }

    const zip = new window.JSZip();
    const usedPaths = new Set();
    const entries = [];
    const errors = [];
    const totalTasks = validItems.length * formats.length;
    let doneTasks = 0;

    for (let i = 0; i < validItems.length; i++) {
      const item = validItems[i];
      const stMeta = getStageMeta(item.stageId);
      const itemMeta = Object.assign({}, item.customMeta || {}, { includeKop: includeKop });

      for (let fIdx = 0; fIdx < formats.length; fIdx++) {
        const fmt = formats[fIdx];
        const taskLabel = stMeta.step
          ? (stMeta.step + '. ' + stMeta.short + ' (' + fmt.toUpperCase() + ')')
          : (stMeta.short + ' (' + fmt.toUpperCase() + ')');

        if (typeof opts.onProgress === 'function') {
          opts.onProgress({
            done: doneTasks,
            total: totalTasks,
            status: 'Membuat ' + taskLabel + '...'
          });
        }

        // Beri jeda singkat agar render progres UI browser tetap halus dan responsif
        await U.delayMs(15);

        try {
          const genResult = fmt === 'docx'
            ? await docxGen(item.stageId, item.content, itemMeta)
            : await pdfGen(item.stageId, item.content, itemMeta);

          const rawPath = normFmt === 'both'
            ? ((fmt === 'docx' ? 'DOCX/' : 'PDF/') + genResult.fileName)
            : genResult.fileName;
          const uniquePath = ensureUniqueZipPath(usedPaths, rawPath);
          const fileBytes = await blobToUint8Array(genResult.blob);

          zip.file(uniquePath, fileBytes, { binary: true });
          entries.push({
            stageId: item.stageId,
            format: fmt,
            zipPath: uniquePath,
            sizeBytes: fileBytes.byteLength || genResult.blob.size,
            sizeLabel: formatBytes(fileBytes.byteLength || genResult.blob.size),
            paper: genResult.specs ? genResult.specs.sizeKey : 'A4',
            orientation: genResult.specs ? genResult.specs.orientation : 'portrait'
          });

          if (typeof opts.onLog === 'function') {
            opts.onLog('[OK] ' + uniquePath + ' (' + formatBytes(fileBytes.byteLength || genResult.blob.size) + ')', 'ok');
          }
        } catch (err) {
          const errMsg = (err && err.message) ? err.message : String(err);
          errors.push({ label: taskLabel, message: errMsg });
          console.error('[Export ZIP] Gagal memproses ' + taskLabel + ':', err);
          if (typeof opts.onLog === 'function') {
            opts.onLog('[GAGAL] ' + taskLabel + ' — ' + errMsg, 'err');
          }
        }

        doneTasks++;
      }
    }

    if (!entries.length) {
      throw new Error('Seluruh file gagal dibangun. Periksa Console browser untuk detail kendala.');
    }

    const firstMeta = opts.bundleMeta || (function () {
      const ctx = (AG.pipeline && typeof AG.pipeline.getActiveContext === 'function')
        ? AG.pipeline.getActiveContext()
        : {};
      const user = state.currentUser || {};
      const school = (state.DB && state.DB.school) || {};
      return {
        mapel: ctx.mapel || user.mapel || 'Mapel',
        jenjang: ctx.jenjang || user.jenjang || 'SMP',
        kelas: ctx.kelas || user.kelas || 'Kelas',
        fase: ctx.fase || user.fase || 'D',
        teacherName: user.name || '-',
        teacherNip: user.nip || '-',
        year: school.year || '2026/2027'
      };
    })();

    const readmeText = buildPackageReadmeText({
      format: normFmt,
      includeKop: includeKop,
      ctx: firstMeta,
      entries: entries,
      errors: errors
    });
    zip.file('00_RINGKASAN_PAKET.txt', readmeText);

    if (typeof opts.onProgress === 'function') {
      opts.onProgress({
        done: totalTasks,
        total: totalTasks,
        status: 'Mengompresi paket .ZIP...'
      });
    }
    if (typeof opts.onLog === 'function') {
      opts.onLog('Menambahkan 00_RINGKASAN_PAKET.txt dan mengompresi .ZIP...', 'info');
    }

    const zipBlob = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/zip',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });

    const bundleName = opts.fileName || (
      'Perangkat_Ajar_' +
      getSafeSlug(firstMeta.mapel, 'Mapel') + '_' +
      getSafeSlug(firstMeta.kelas, 'Kelas') + '_TA' +
      getSafeSlug(firstMeta.year, '2026_2027') + '_' +
      formatLabel(normFmt) + '_' +
      getDateStamp() + '.zip'
    );

    return {
      blob: zipBlob,
      fileName: bundleName,
      entries: entries,
      errors: errors,
      format: normFmt
    };
  }

  // ---------------------- 5. HANDLER UNDUH PARSIAL / SEKALIGUS ----------------------
  /**
   * Mengemas tahap-tahap aktif dari Studio Desain (dipanggil oleh js/05-pipeline.js).
   */
  async function exportStagesAsZip(stageIds, format, options) {
    if (isZipBuilding) {
      U.showToast('Proses pembuatan paket .ZIP sedang berjalan. Harap tunggu sebentar.', 'warning');
      return;
    }

    const normFmt = normalizeExportFormat(format);
    const activeId = state.currentStageId;
    const rawEditor = U.$('doc-raw-editor');
    if (rawEditor && activeId) {
      state.stageDrafts[activeId] = rawEditor.value;
    }

    const items = (stageIds || [])
      .filter(function (id) { return Boolean(state.stageDrafts[id] && state.stageDrafts[id].trim()); })
      .map(function (id) {
        return {
          stageId: id,
          content: state.stageDrafts[id],
          customMeta: {}
        };
      });

    if (!items.length) {
      U.showToast('Belum ada dokumen yang dipilih atau berisi teks untuk dikemas ke .ZIP.', 'warning');
      return;
    }

    const formatsCount = normFmt === 'both' ? 2 : 1;
    const totalTasks = items.length * formatsCount;

    isZipBuilding = true;
    openZipProgressModal('Mengemas Paket Perangkat Ajar (.ZIP)', totalTasks);

    try {
      const result = await generateZipBlobFromItems(items, normFmt, Object.assign({}, options || {}, {
        onProgress: function (p) {
          updateZipProgressUI(p.done, p.total, p.status, 'indigo');
        },
        onLog: appendZipLog
      }));

      lastZipBundle = { blob: result.blob, fileName: result.fileName };
      enableZipRedownloadButton();
      U.triggerBlobDownload(result.blob, result.fileName);

      if (result.errors.length) {
        updateZipProgressUI(
          totalTasks,
          totalTasks,
          'Selesai dengan catatan (' + result.entries.length + ' berhasil, ' + result.errors.length + ' gagal).',
          'warning'
        );
        appendZipLog('Paket .ZIP diunduh: ' + result.fileName + ' (' + formatBytes(result.blob.size) + ')', 'info');
        U.showToast(
          'ZIP diunduh (' + result.entries.length + ' file OK, ' + result.errors.length + ' gagal). Lihat log.',
          'warning'
        );
      } else {
        updateZipProgressUI(
          totalTasks,
          totalTasks,
          'Selesai! ' + result.entries.length + ' file siap pakai (' + formatBytes(result.blob.size) + ').',
          'success'
        );
        appendZipLog('SUKSES! Paket diunduh: ' + result.fileName + ' (' + formatBytes(result.blob.size) + ')', 'ok');
        U.showToast('Paket .ZIP berhasil diunduh: ' + result.fileName, 'success');
      }
    } catch (err) {
      console.error('[Export ZIP] Error:', err);
      updateZipProgressUI(0, totalTasks, 'Gagal mengemas paket: ' + (err.message || err), 'error');
      appendZipLog('[ERROR] ' + (err.message || err), 'err');
      U.showToast('Gagal membuat paket .ZIP: ' + (err.message || err), 'error');
    } finally {
      isZipBuilding = false;
    }
  }

  /**
   * Mengemas dokumen yang dipilih dari tabel Arsip Dokumen menjadi satu paket .ZIP.
   */
  async function exportArchiveRecordsAsZip(docIds, format) {
    if (isZipBuilding) {
      U.showToast('Proses pembuatan paket .ZIP sedang berjalan.', 'warning');
      return;
    }

    const docs = (state.DB && Array.isArray(state.DB.documents)) ? state.DB.documents : [];
    const targetList = Array.isArray(docIds) && docIds.length
      ? docs.filter(function (d) { return docIds.includes(d.id); })
      : docs.filter(function (d) {
          return state.currentUser && (state.currentUser.role === 'admin' || d.teacherId === state.currentUser.id);
        });

    if (!targetList.length) {
      U.showToast('Tidak ada dokumen arsip yang ditemukan untuk dikemas ke .ZIP.', 'warning');
      return;
    }

    const normFmt = normalizeExportFormat(format);
    const items = targetList.map(function (d) {
      return {
        stageId: d.stageId,
        content: d.content,
        customMeta: {
          mapel: d.mapel,
          jenjang: d.jenjang,
          kelas: d.kelas,
          fase: d.fase,
          teacherName: d.teacherName
        }
      };
    });

    const totalTasks = items.length * (normFmt === 'both' ? 2 : 1);
    const school = (state.DB && state.DB.school) || {};
    const customName = 'Arsip_AdminGuru_' + getSafeSlug(school.name, 'Sekolah') + '_' + formatLabel(normFmt) + '_' + getDateStamp() + '.zip';

    isZipBuilding = true;
    openZipProgressModal('Mengemas Arsip Dokumen (.ZIP)', totalTasks);

    try {
      const result = await generateZipBlobFromItems(items, normFmt, {
        fileName: customName,
        bundleMeta: {
          mapel: 'Multi-Mapel (Arsip)',
          jenjang: '-',
          kelas: 'Arsip',
          fase: '-',
          teacherName: state.currentUser ? state.currentUser.name : '-',
          teacherNip: state.currentUser ? (state.currentUser.nip || '-') : '-',
          year: school.year || '2026/2027'
        },
        onProgress: function (p) {
          updateZipProgressUI(p.done, p.total, p.status, 'indigo');
        },
        onLog: appendZipLog
      });

      lastZipBundle = { blob: result.blob, fileName: result.fileName };
      enableZipRedownloadButton();
      U.triggerBlobDownload(result.blob, result.fileName);

      updateZipProgressUI(
        totalTasks,
        totalTasks,
        'Selesai! ' + result.entries.length + ' file arsip siap pakai (' + formatBytes(result.blob.size) + ').',
        result.errors.length ? 'warning' : 'success'
      );
      appendZipLog('Paket arsip diunduh: ' + result.fileName + ' (' + formatBytes(result.blob.size) + ')', result.errors.length ? 'info' : 'ok');
      U.showToast('Arsip .ZIP berhasil diunduh: ' + result.fileName, 'success');
    } catch (err) {
      console.error('[Export Archive ZIP] Error:', err);
      updateZipProgressUI(0, totalTasks, 'Gagal mengemas arsip: ' + (err.message || err), 'error');
      appendZipLog('[ERROR] ' + (err.message || err), 'err');
      U.showToast('Gagal membuat arsip .ZIP: ' + (err.message || err), 'error');
    } finally {
      isZipBuilding = false;
    }
  }

  function downloadLastExportZip() {
    if (!lastZipBundle || !lastZipBundle.blob) {
      U.showToast('Belum ada paket .ZIP yang siap diunduh ulang.', 'warning');
      return;
    }
    U.triggerBlobDownload(lastZipBundle.blob, lastZipBundle.fileName);
    U.showToast('Mengunduh ulang: ' + lastZipBundle.fileName, 'info');
  }

  // ---------------------- 6. EKSPOR NAMESPACE ----------------------
  AG.zipExporter = {
    generateZipBlobFromItems: generateZipBlobFromItems,
    exportStagesAsZip: exportStagesAsZip,
    exportArchiveRecordsAsZip: exportArchiveRecordsAsZip,
    buildPackageReadmeText: buildPackageReadmeText,
    downloadLastExportZip: downloadLastExportZip
  };

  AG.exporter = Object.assign(AG.exporter || {}, {
    generateZipBlobFromItems: generateZipBlobFromItems,
    exportStagesAsZip: exportStagesAsZip,
    exportArchiveRecordsAsZip: exportArchiveRecordsAsZip,
    buildPackageReadmeText: buildPackageReadmeText,
    downloadLastExportZip: downloadLastExportZip
  });

  window.downloadLastExportZip = downloadLastExportZip;
})(window);