/* ============================================================================
   AdminGuru Pro 2026 — js/05-pipeline.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Manajemen konteks perangkat ajar aktif (Mapel, Jenjang, Kelas, Fase, Rombel)
   - Stepper 9 tahap berantai (CP → ATP → PROTA → PROMES → Silabus → Modul Ajar
     1 Tahun berbasis Silabus dengan 8 Komponen Baku A–H & Sintaks Resmi →
     Kompilasi LKPD Multi-Pertemuan mengikuti Modul Ajar → Quiz & PH → ASAS 1 & 2)
   - Perlindungan Anti-Macet (Anti-Freeze):
       1. Mode Streaming Ringan selama proses AI berjalan (throttle DOM 300 ms,
          tanpa render MathJax/Chart/SVG di tengah generate, log dibatasi 80 baris)
       2. Penulisan disk LocalStorage tertunda (deferred save) saat batch/Auto-Chain
          berlangsung dan ditulis utuh 1 kali saat selesai
       3. Pratinjau Visual Per-Unit (Paginated Live Visual Preview) untuk dokumen
          panjang (Kompilasi Modul Ajar 1 Tahun & Kompilasi LKPD Multi-Pertemuan)
       4. Pembatalan langsung (shouldAbort) render visual lama saat pindah tahap/unit
   - Studio Perapian, Live Visual Preview (Kop 2 Baris + Logo, Rumus 300 DPI,
     Grafik Chart.js, Diagram SVG, Ilustrasi AI, Matriks PROMES 36 Kolom),
     Inspektor Cek Mutu, Pusat Unduh Parsial/Paket (.ZIP), & Arsip Dokumen Server
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const CONST = AG.CONST || {};
  const state = AG.state || {};
  const U = AG.util || {};
  const S = AG.storage || {};

  // Konstanta 3 backtick aman tanpa mengganggu parser blok kode
  const FENCE = '\x60\x60\x60';

  // ---------------------- 1. PETA SINTAKS RESMI MODEL PEMBELAJARAN (2026) ----------------------
  const LEARNING_MODEL_SYNTAX = {
    'Deep Learning (PBL)': {
      title: 'Problem Based Learning (PBL — Arends) terintegrasi Pembelajaran Mendalam',
      phases: [
        'Fase 1: Orientasi Peserta Didik pada Masalah Kontekstual (Memahami — Berkesadaran)',
        'Fase 2: Mengorganisasikan Peserta Didik untuk Belajar & Pembagian Peran Diferensiasi (Memahami — Menggembirakan)',
        'Fase 3: Membimbing Penyelidikan Individu maupun Kelompok Berbasis Data/Eksplorasi (Mengaplikasi — Bermakna)',
        'Fase 4: Mengembangkan dan Menyajikan Hasil Karya / Solusi (Mengaplikasi — Menggembirakan)',
        'Fase 5: Menganalisis dan Mengevaluasi Proses Pemecahan Masalah serta Refleksi (Merefleksi — Berkesadaran)'
      ]
    },
    'Project Based Learning (PjBL)': {
      title: 'Project Based Learning (PjBL — Lucas Educational Foundation) terintegrasi Pembelajaran Mendalam',
      phases: [
        'Fase 1: Pertanyaan Mendasar / Essential Question (Memahami — Berkesadaran)',
        'Fase 2: Mendesain Perencanaan Proyek & Kriteria Produk (Memahami — Bermakna)',
        'Fase 3: Menyusun Jadwal Pelaksanaan & Pembagian Tugas Diferensiasi (Mengaplikasi — Menggembirakan)',
        'Fase 4: Memonitor Keaktifan dan Perkembangan Proyek (Mengaplikasi — Bermakna)',
        'Fase 5: Menguji Hasil / Presentasi Purwarupa & Umpan Balik (Mengaplikasi — Menggembirakan)',
        'Fase 6: Evaluasi Pengalaman Belajar & Refleksi Mendalam (Merefleksi — Berkesadaran)'
      ]
    },
    'Discovery Learning': {
      title: 'Discovery Learning (Bruner / Kemendikdasmen) terintegrasi Pembelajaran Mendalam',
      phases: [
        'Fase 1: Pemberian Rangsangan / Stimulation (Memahami — Menggembirakan)',
        'Fase 2: Pernyataan / Identifikasi Masalah / Problem Statement (Memahami — Berkesadaran)',
        'Fase 3: Pengumpulan Data / Data Collection (Mengaplikasi — Bermakna)',
        'Fase 4: Pengolahan Data / Data Processing (Mengaplikasi — Bermakna)',
        'Fase 5: Pembuktian / Verification (Mengaplikasi — Berkesadaran)',
        'Fase 6: Menarik Simpulan / Generalization & Refleksi (Merefleksi — Bermakna)'
      ]
    },
    'Inquiry Learning': {
      title: 'Inquiry Learning (Investigasi Ilmiah) terintegrasi Pembelajaran Mendalam',
      phases: [
        'Fase 1: Orientasi Fenomena & Perumusan Masalah Investigasi (Memahami — Berkesadaran)',
        'Fase 2: Merumuskan Hipotesis / Dugaan Awal (Memahami — Bermakna)',
        'Fase 3: Merancang & Melaksanakan Eksperimen / Pengumpulan Bukti (Mengaplikasi — Menggembirakan)',
        'Fase 4: Menganalisis Bukti & Menguji Hipotesis (Mengaplikasi — Bermakna)',
        'Fase 5: Merumuskan Kesimpulan Ilmiah, Komunikasi & Refleksi (Merefleksi — Berkesadaran)'
      ]
    },
    'Diferensiasi Berbasis Kesiapan': {
      title: 'Pembelajaran Berdiferensiasi Berbasis Kesiapan (Tomlinson) & Pembelajaran Mendalam',
      phases: [
        'Fase 1: Asesmen Diagnostik Kilat & Aktivasi Pengetahuan Awal (Memahami — Berkesadaran)',
        'Fase 2: Eksplorasi Konsep Inti Bersama dengan Stimulus Multimodal (Memahami — Bermakna)',
        'Fase 3: Aktivitas Stasiun/Kelompok Terdiferensiasi — Perlu Bimbingan, Cakap, Mahir (Mengaplikasi — Menggembirakan)',
        'Fase 4: Galeri Karya / Presentasi Silang & Penguatan Konsep Esensial (Mengaplikasi — Bermakna)',
        'Fase 5: Cek Pemahaman (Exit Ticket) & Refleksi Metakognitif (Merefleksi — Berkesadaran)'
      ]
    }
  };

  // ---------------------- 2. STATE INTERNAL STUDIO & ANTI-FREEZE ----------------------
  let studioShellMounted = false;
  let previewRenderToken = 0;
  let previewSectionIndex = 0; // Indeks unit aktif pada Pratinjau Visual Per-Unit (-1 = Semua)
  let previewLastStageId = '';
  let previewImageSpecsCache = [];
  let editorInputDebounce = null;
  let streamMonitorState = {
    stageId: '',
    stageTitle: '',
    statusText: '',
    providerLabel: '',
    batchLabel: '',
    startedAt: 0,
    charCount: 0,
    tailText: ''
  };
  let lastStreamPaintAt = 0;
  let streamPaintRaf = null;
  let zipSelectedStageIds = new Set();

  function getStages() {
    return Array.isArray(CONST.PIPELINE_STAGES) ? CONST.PIPELINE_STAGES : [];
  }

  function getStageById(stageId) {
    return getStages().find(function (s) { return s.id === stageId; }) || getStages()[0] || {
      id: 'cp', step: 1, short: 'CP', title: 'Capaian Pembelajaran (CP)', desc: '', deps: []
    };
  }

  function ensureDesignPrefs() {
    if (!state.stageDesignPrefs || typeof state.stageDesignPrefs !== 'object') {
      state.stageDesignPrefs = typeof CONST.createDefaultDesignPrefs === 'function'
        ? CONST.createDefaultDesignPrefs()
        : {
            modulScope: 'FULL_YEAR',
            modulDepth: 'lengkap',
            topic: '',
            meets: 2,
            learningModel: 'Deep Learning (PBL)',
            diffStrategy: 'Konten, Proses & Produk',
            includeRubric: true,
            includeIceBreaking: true,
            lkpdStyle: 'Misi Eksplorasi & Tabel Kerja',
            lkpdScope: 'MATCH_MODUL',
            lkpdDepth: 'seimbang',
            lkpdModulFilter: 'ALL',
            pgCount: 10,
            essayCount: 5,
            asasSem: 'BOTH',
            asasPg: 25,
            asasEssay: 5,
            enableMathLatex: true,
            enableChartsSvg: true,
            enableQuotations: true,
            enableAiImagePrompts: true,
            customNotes: ''
          };
    }
    if (!state.stageDesignPrefs.lkpdScope) state.stageDesignPrefs.lkpdScope = 'MATCH_MODUL';
    if (!state.stageDesignPrefs.lkpdDepth) state.stageDesignPrefs.lkpdDepth = 'seimbang';
    if (!state.stageDesignPrefs.lkpdModulFilter) state.stageDesignPrefs.lkpdModulFilter = 'ALL';
    return state.stageDesignPrefs;
  }

  /**
   * Menjaga agar #ai-execution-log tidak menumpuk ratusan node DOM yang memicu lag.
   */
  function logAiSafe(line) {
    if (AG.gemini && typeof AG.gemini.appendAiLog === 'function') {
      AG.gemini.appendAiLog(line);
    }
    const box = U.$('ai-execution-log');
    if (box && box.children && box.children.length > 80) {
      while (box.children.length > 65) {
        box.removeChild(box.firstElementChild);
      }
    }
  }

  // ---------------------- 3. KONTEKS AKTIF & SINKRONISASI ARSIP ----------------------
  function getActiveContext() {
    const mapelEl = U.$('ctx-mapel');
    const jenjangEl = U.$('ctx-jenjang');
    const kelasEl = U.$('ctx-kelas');
    const faseEl = U.$('ctx-fase');
    const rombelEl = U.$('ctx-rombel-filter');
    const user = state.currentUser || {};

    return {
      mapel: (mapelEl ? mapelEl.value : (user.mapel || 'Informatika')).trim() || 'Informatika',
      jenjang: (jenjangEl ? jenjangEl.value : (user.jenjang || 'SMP')).trim() || 'SMP',
      kelas: (kelasEl ? kelasEl.value : (user.kelas || 'VII')).trim() || 'VII',
      fase: (faseEl ? faseEl.value : (user.fase || 'D')).trim() || 'D',
      rombel: rombelEl ? rombelEl.value : 'ALL'
    };
  }

  function buildContextSignature(ctx) {
    const c = ctx || getActiveContext();
    return [c.mapel, c.jenjang, c.kelas, c.fase]
      .map(function (v) { return String(v || '').trim().toLowerCase(); })
      .join('|');
  }

  function syncFaseFromJenjang() {
    const jenjang = U.$('ctx-jenjang') ? U.$('ctx-jenjang').value : 'SMP';
    const kelasRaw = (U.$('ctx-kelas') ? U.$('ctx-kelas').value : '').trim().toUpperCase();
    const numMatch = kelasRaw.match(/\d+/);
    const kNum = numMatch ? Number(numMatch[0]) : 0;

    let fase = 'D';
    if (jenjang === 'PAUD') {
      fase = 'Fondasi';
    } else if (jenjang === 'SD') {
      if (kNum >= 1 && kNum <= 2) fase = 'A';
      else if (kNum >= 3 && kNum <= 4) fase = 'B';
      else fase = 'C';
    } else if (jenjang === 'SMP') {
      fase = 'D';
    } else if (jenjang === 'SMA' || jenjang === 'SMK') {
      if (kNum === 10 || /^X(?![I|V])/.test(kelasRaw)) fase = 'E';
      else if (kNum === 11 || kNum === 12 || /^XI/.test(kelasRaw)) fase = 'F';
      else fase = 'E';
    }
    U.setVal('ctx-fase', fase);
  }

  function hydrateDraftsFromArchiveForContext() {
    if (!state.DB || !Array.isArray(state.DB.documents)) return;
    const ctxSig = buildContextSignature(getActiveContext());
    const userId = state.currentUser ? state.currentUser.id : '';
    const isAdmin = Boolean(state.currentUser && state.currentUser.role === 'admin');

    const latestByStage = {};
    state.DB.documents.forEach(function (doc) {
      if (!doc || !doc.stageId || !doc.content) return;
      if (!isAdmin && userId && doc.teacherId && doc.teacherId !== userId) return;
      const docSig = buildContextSignature(doc);
      if (docSig !== ctxSig) return;
      const prev = latestByStage[doc.stageId];
      if (!prev || (doc.updatedAt || 0) > (prev.updatedAt || 0)) {
        latestByStage[doc.stageId] = doc;
      }
    });

    getStages().forEach(function (st) {
      if (latestByStage[st.id]) {
        state.stageDrafts[st.id] = latestByStage[st.id].content;
      }
    });
  }

  function onContextChange() {
    if (state.isGenerating) return;
    if (state.currentUser) {
      const ctx = getActiveContext();
      state.currentUser.mapel = ctx.mapel;
      state.currentUser.jenjang = ctx.jenjang;
      state.currentUser.kelas = ctx.kelas;
      state.currentUser.fase = ctx.fase;
    }
    state.stageDrafts = {};
    hydrateDraftsFromArchiveForContext();
    previewSectionIndex = 0;
    renderPipelineStepper();
    renderStagePanel();
    renderDesignStudioPanel();
  }

  // ---------------------- 4. STEPPER & PANEL KIRI TAHAP AKTIF ----------------------
  function renderPipelineStepper() {
    const wrap = U.$('pipeline-stepper');
    if (!wrap) return;
    const stages = getStages();

    wrap.innerHTML = stages.map(function (st) {
      const isCurrent = st.id === state.currentStageId;
      const hasDraft = Boolean(state.stageDrafts[st.id] && state.stageDrafts[st.id].trim());
      const isRunning = state.activeGeneratingStages && state.activeGeneratingStages.has(st.id);

      let cls = 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100';
      if (isCurrent) {
        cls = 'bg-indigo-600 text-white border-indigo-600 shadow-sm';
      } else if (isRunning) {
        cls = 'bg-amber-50 text-amber-800 border-amber-300 animate-pulse';
      } else if (hasDraft) {
        cls = 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100';
      }

      const icon = isRunning
        ? '<span class="inline-block w-2 h-2 rounded-full bg-amber-500"></span>'
        : (hasDraft
            ? '<span class="text-[10px] font-bold">✓</span>'
            : '<span class="text-[10px] font-mono opacity-75">' + st.step + '</span>');

      return '<button type="button" onclick="selectPipelineStage(\'' + st.id + '\')" ' +
        'class="px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ' + cls + '">' +
        icon +
        '<span>' + U.escapeHtml(st.short) + '</span>' +
      '</button>';
    }).join('');
  }

  function selectPipelineStage(stageId) {
    // Simpan dulu isi editor aktif sebelum berpindah tahap
    const rawEd = U.$('doc-raw-editor');
    if (rawEd && state.currentStageId && !state.isGenerating) {
      state.stageDrafts[state.currentStageId] = rawEd.value;
    }

    // Batalkan render visual tahap lama seketika
    previewRenderToken++;
    if (state.currentStageId !== stageId) {
      previewSectionIndex = 0;
    }
    state.currentStageId = stageId;

    renderPipelineStepper();
    renderStagePanel();
    renderDesignStudioPanel();
  }

  function goToNextStage() {
    const stages = getStages();
    const idx = stages.findIndex(function (s) { return s.id === state.currentStageId; });
    if (idx >= 0 && idx + 1 < stages.length) {
      selectPipelineStage(stages[idx + 1].id);
    } else {
      U.showToast('Anda sudah berada di Tahap terakhir (9. ASAS 1 & 2).', 'info');
    }
  }

  function updateDesignPref(key, value) {
    const prefs = ensureDesignPrefs();
    prefs[key] = value;
    if (['modulScope', 'modulDepth', 'learningModel', 'lkpdScope', 'lkpdDepth', 'lkpdModulFilter'].includes(key)) {
      renderStageDynamicInputs(state.currentStageId);
    }
  }

  function renderStageDynamicInputs(stageId) {
    const box = U.$('stage-dynamic-inputs');
    if (!box) return;
    const prefs = ensureDesignPrefs();
    let html = '';

    if (stageId === 'modul') {
      const unitList = extractSyllabusUnitsForModul(prefs.modulScope || 'FULL_YEAR');
      const syntaxInfo = LEARNING_MODEL_SYNTAX[prefs.learningModel] || LEARNING_MODEL_SYNTAX['Deep Learning (PBL)'];

      html +=
        '<div class="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 space-y-2.5">' +
          '<div class="flex items-center justify-between gap-2">' +
            '<span class="text-[11px] font-bold text-indigo-950">Pengaturan Modul Ajar Bersintaks 2026</span>' +
            '<span class="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200">' +
              (prefs.modulScope === 'SINGLE' ? '1 Topik Fokus' : (unitList.length + ' Unit TP Terdeteksi')) +
            '</span>' +
          '</div>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
            '<div>' +
              '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Cakupan Modul Ajar</label>' +
              '<select onchange="updateDesignPref(\'modulScope\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                '<option value="FULL_YEAR" ' + (prefs.modulScope === 'FULL_YEAR' ? 'selected' : '') + '>1 Tahun Penuh (Sem 1 & 2 dari Silabus)</option>' +
                '<option value="SEM1" ' + (prefs.modulScope === 'SEM1' ? 'selected' : '') + '>Semester 1 (Ganjil) dari Silabus</option>' +
                '<option value="SEM2" ' + (prefs.modulScope === 'SEM2' ? 'selected' : '') + '>Semester 2 (Genap) dari Silabus</option>' +
                '<option value="SINGLE" ' + (prefs.modulScope === 'SINGLE' ? 'selected' : '') + '>1 Bab / Topik Khusus (Tercepat)</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Kedalaman & Kelengkapan</label>' +
              '<select onchange="updateDesignPref(\'modulDepth\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                '<option value="lengkap" ' + (prefs.modulDepth !== 'ringkas' ? 'selected' : '') + '>Lengkap Profesional (A–H • 1 Modul/Call)</option>' +
                '<option value="ringkas" ' + (prefs.modulDepth === 'ringkas' ? 'selected' : '') + '>Ringkas Padat (2 Modul/Call • Cepat)</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          (prefs.modulScope === 'SINGLE'
            ? '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2">' +
                '<div class="sm:col-span-2">' +
                  '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Topik / Bab Spesifik</label>' +
                  '<input type="text" value="' + U.escapeHtml(prefs.topic || '') + '" oninput="updateDesignPref(\'topic\', this.value)" placeholder="Mis: Sistem Persamaan Linear / Algoritma" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white" />' +
                '</div>' +
                '<div>' +
                  '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Jml Pertemuan</label>' +
                  '<input type="number" min="1" max="10" value="' + (Number(prefs.meets) || 2) + '" onchange="updateDesignPref(\'meets\', Number(this.value) || 2)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-mono" />' +
                '</div>' +
              '</div>'
            : '') +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
            '<div>' +
              '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Model Pembelajaran (Kunci Sintaks)</label>' +
              '<select onchange="updateDesignPref(\'learningModel\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                Object.keys(LEARNING_MODEL_SYNTAX).map(function (m) {
                  return '<option value="' + U.escapeHtml(m) + '" ' + (prefs.learningModel === m ? 'selected' : '') + '>' + U.escapeHtml(m) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Strategi Diferensiasi</label>' +
              '<input type="text" value="' + U.escapeHtml(prefs.diffStrategy || 'Konten, Proses & Produk') + '" oninput="updateDesignPref(\'diffStrategy\', this.value)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white" />' +
            '</div>' +
          '</div>' +
          '<div class="bg-white/90 border border-indigo-200 rounded-md p-2 text-[10px] text-slate-700 space-y-0.5">' +
            '<div class="font-bold text-indigo-800">Sintaks Terkunci di Bagian D (' + syntaxInfo.phases.length + ' Fase):</div>' +
            '<div class="leading-relaxed text-slate-600">' +
              syntaxInfo.phases.map(function (p) { return '• ' + U.escapeHtml(p.split('(')[0].trim()); }).join('<br>') +
            '</div>' +
          '</div>' +
          '<div class="flex flex-wrap gap-3 text-[11px] text-slate-700 pt-0.5">' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" ' + (prefs.includeRubric !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'includeRubric\', this.checked)" class="rounded border-slate-300 text-indigo-600" /><span>Rubrik KKTP 4 Skala</span></label>' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" ' + (prefs.includeIceBreaking !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'includeIceBreaking\', this.checked)" class="rounded border-slate-300 text-indigo-600" /><span>Ice Breaking & Refleksi</span></label>' +
          '</div>' +
        '</div>';
    } else if (stageId === 'lkpd') {
      const lkpdPlan = extractMeetingsForLkpd(prefs.lkpdScope || 'MATCH_MODUL', prefs.lkpdModulFilter || 'ALL');
      const scopeVal = prefs.lkpdScope || 'MATCH_MODUL';
      const depthVal = prefs.lkpdDepth || 'seimbang';
      const modFilterVal = prefs.lkpdModulFilter || 'ALL';
      const samplePreview = lkpdPlan.meetings.slice(0, 5).map(function (m) {
        return '• P' + m.globalNum + ' (' + U.escapeHtml(m.modulKode) + '): ' + U.escapeHtml(m.meetFocus.slice(0, 58));
      }).join('<br>') + (lkpdPlan.meetings.length > 5 ? ('<br>• ...dan ' + (lkpdPlan.meetings.length - 5) + ' pertemuan lainnya') : '');

      html +=
        '<div class="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 space-y-2.5">' +
          '<div class="flex items-center justify-between gap-2">' +
            '<span class="text-[11px] font-bold text-indigo-950">Pengaturan LKPD Multi-Pertemuan</span>' +
            '<span class="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200">' +
              (scopeVal === 'SINGLE' ? '1 LKPD Fokus' : (lkpdPlan.meetings.length + ' Pertemuan (' + lkpdPlan.sourceLabel + ')')) +
            '</span>' +
          '</div>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
            '<div>' +
              '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Cakupan Jumlah LKPD</label>' +
              '<select onchange="updateDesignPref(\'lkpdScope\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                '<option value="MATCH_MODUL" ' + (scopeVal === 'MATCH_MODUL' ? 'selected' : '') + '>Ikuti Semua Pertemuan di Modul Ajar</option>' +
                '<option value="SEM1" ' + (scopeVal === 'SEM1' ? 'selected' : '') + '>Semua Pertemuan Semester 1</option>' +
                '<option value="SEM2" ' + (scopeVal === 'SEM2' ? 'selected' : '') + '>Semua Pertemuan Semester 2</option>' +
                '<option value="SINGLE" ' + (scopeVal === 'SINGLE' ? 'selected' : '') + '>1 LKPD Fokus Saja (Tercepat)</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Kelengkapan &amp; Batch AI</label>' +
              '<select onchange="updateDesignPref(\'lkpdDepth\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                '<option value="seimbang" ' + (depthVal === 'seimbang' ? 'selected' : '') + '>Lengkap Seimbang (2 LKPD/Call • Direkomendasikan)</option>' +
                '<option value="lengkap" ' + (depthVal === 'lengkap' ? 'selected' : '') + '>Super Detail (1 LKPD/Call • Paling Panjang)</option>' +
                '<option value="ringkas" ' + (depthVal === 'ringkas' ? 'selected' : '') + '>Ringkas Padat (3 LKPD/Call • Cepat)</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          (scopeVal !== 'SINGLE' && lkpdPlan.modules.length > 1
            ? '<div>' +
                '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Filter Modul Ajar Sumber</label>' +
                '<select onchange="updateDesignPref(\'lkpdModulFilter\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                  '<option value="ALL" ' + (modFilterVal === 'ALL' ? 'selected' : '') + '>Semua Modul (' + lkpdPlan.totalAllMeetings + ' Pertemuan)</option>' +
                  lkpdPlan.modules.map(function (mod) {
                    const key = 'MOD_' + mod.modulNum;
                    return '<option value="' + key + '" ' + (modFilterVal === key ? 'selected' : '') + '>' +
                      'Modul ' + mod.modulNum + ' (' + U.escapeHtml(mod.kode) + '): ' + U.escapeHtml(mod.topic.slice(0, 42)) + ' — ' + mod.meetCount + ' Pert' +
                    '</option>';
                  }).join('') +
                '</select>' +
              '</div>'
            : '') +
          '<div>' +
            '<label class="block text-[10px] font-semibold text-slate-700 mb-1">Gaya Aktivitas LKPD</label>' +
            '<select onchange="updateDesignPref(\'lkpdStyle\', this.value)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
              ['Misi Eksplorasi & Tabel Kerja', 'Praktikum / Investigasi Ilmiah', 'Studi Kasus HOTS & Kolaborasi', 'Proyek Mini Kreatif (PjBL)'].map(function (opt) {
                return '<option value="' + U.escapeHtml(opt) + '" ' + (prefs.lkpdStyle === opt ? 'selected' : '') + '>' + U.escapeHtml(opt) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          (scopeVal !== 'SINGLE' && lkpdPlan.meetings.length > 0
            ? '<div class="bg-white/90 border border-indigo-200 rounded-md p-2 text-[10px] text-slate-700 space-y-0.5">' +
                '<div class="font-bold text-indigo-800">Rencana ' + lkpdPlan.meetings.length + ' LKPD Siap Cetak (1 Halaman Baru / LKPD):</div>' +
                '<div class="leading-relaxed text-slate-600">' + samplePreview + '</div>' +
              '</div>'
            : '') +
        '</div>';
    } else if (stageId === 'quiz') {
      html +=
        '<div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">' +
          '<div class="text-[11px] font-bold text-slate-800">Komposisi Soal Quiz &amp; Penilaian Harian</div>' +
          '<div class="grid grid-cols-2 gap-2">' +
            '<div><label class="block text-[10px] font-semibold text-slate-600 mb-1">Jumlah PG</label>' +
              '<input type="number" min="3" max="40" value="' + (Number(prefs.pgCount) || 10) + '" onchange="updateDesignPref(\'pgCount\', Number(this.value) || 10)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-mono" /></div>' +
            '<div><label class="block text-[10px] font-semibold text-slate-600 mb-1">Jumlah Uraian HOTS</label>' +
              '<input type="number" min="1" max="15" value="' + (Number(prefs.essayCount) || 5) + '" onchange="updateDesignPref(\'essayCount\', Number(this.value) || 5)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-mono" /></div>' +
          '</div>' +
        '</div>';
    } else if (stageId === 'asas') {
      html +=
        '<div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">' +
          '<div class="text-[11px] font-bold text-slate-800">Komposisi Naskah ASAS</div>' +
          '<div class="grid grid-cols-3 gap-2">' +
            '<div><label class="block text-[10px] font-semibold text-slate-600 mb-1">Semester</label>' +
              '<select onchange="updateDesignPref(\'asasSem\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                '<option value="BOTH" ' + (prefs.asasSem === 'BOTH' ? 'selected' : '') + '>Sem 1 & 2</option>' +
                '<option value="SEM1" ' + (prefs.asasSem === 'SEM1' ? 'selected' : '') + '>Sem 1 Saja</option>' +
                '<option value="SEM2" ' + (prefs.asasSem === 'SEM2' ? 'selected' : '') + '>Sem 2 Saja</option>' +
              '</select></div>' +
            '<div><label class="block text-[10px] font-semibold text-slate-600 mb-1">PG / Sem</label>' +
              '<input type="number" min="5" max="50" value="' + (Number(prefs.asasPg) || 25) + '" onchange="updateDesignPref(\'asasPg\', Number(this.value) || 25)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-mono" /></div>' +
            '<div><label class="block text-[10px] font-semibold text-slate-600 mb-1">Uraian / Sem</label>' +
              '<input type="number" min="2" max="15" value="' + (Number(prefs.asasEssay) || 5) + '" onchange="updateDesignPref(\'asasEssay\', Number(this.value) || 5)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-mono" /></div>' +
          '</div>' +
        '</div>';
    }

    // Opsi Pengayaan Visual & Formula (Tahap 6, 7, 8, 9)
    if (['modul', 'lkpd', 'quiz', 'asas'].includes(stageId)) {
      html +=
        '<div class="p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-200 space-y-1.5">' +
          '<div class="text-[11px] font-bold text-emerald-950">Pengayaan Visual, Formula &amp; Kotak Stimulus</div>' +
          '<div class="grid grid-cols-2 gap-1.5 text-[11px] text-slate-700">' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" ' + (prefs.enableMathLatex !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'enableMathLatex\', this.checked)" class="rounded border-slate-300 text-emerald-600" /><span>Formula LaTeX</span></label>' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" ' + (prefs.enableChartsSvg !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'enableChartsSvg\', this.checked)" class="rounded border-slate-300 text-emerald-600" /><span>Grafik &amp; Diagram SVG</span></label>' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" ' + (prefs.enableQuotations !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'enableQuotations\', this.checked)" class="rounded border-slate-300 text-emerald-600" /><span>Kotak Stimulus/Kutipan</span></label>' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" ' + (prefs.enableAiImagePrompts !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'enableAiImagePrompts\', this.checked)" class="rounded border-slate-300 text-emerald-600" /><span>Ilustrasi Edukatif AI</span></label>' +
          '</div>' +
        '</div>';
    }

    box.innerHTML = html;
  }

  function renderStagePanel() {
    const st = getStageById(state.currentStageId);
    const hasDraft = Boolean(state.stageDrafts[st.id] && state.stageDrafts[st.id].trim());
    const isRunning = state.activeGeneratingStages && state.activeGeneratingStages.has(st.id);

    U.setText('stage-badge', 'TAHAP ' + st.step + ' DARI ' + getStages().length);
    U.setText('stage-title', st.title);
    U.setText('stage-desc', st.desc);

    const ind = U.$('stage-saved-indicator');
    if (ind) {
      if (isRunning) {
        ind.textContent = 'Sedang memproses AI...';
        ind.className = 'shrink-0 text-[11px] font-semibold text-amber-600 animate-pulse';
      } else if (hasDraft) {
        ind.textContent = 'Siap • ' + Math.round(state.stageDrafts[st.id].length / 100) / 10 + 'k kar';
        ind.className = 'shrink-0 text-[11px] font-semibold text-emerald-700';
      } else {
        ind.textContent = 'Belum dibuat';
        ind.className = 'shrink-0 text-[11px] font-medium text-slate-400';
      }
    }

    const depsList = U.$('stage-deps-list');
    if (depsList) {
      depsList.innerHTML = (st.deps || []).map(function (d) {
        return '<li class="flex items-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span><span>' + U.escapeHtml(d) + '</span></li>';
      }).join('');
    }

    renderStageDynamicInputs(st.id);
    const prefs = ensureDesignPrefs();
    U.setVal('stage-custom-notes', prefs.customNotes || '');

    setGenerationControlsBusy(Boolean(state.isGenerating), isRunning ? ('Menyusun ' + st.short + '...') : '');
  }

  function setGenerationControlsBusy(busy, statusText) {
    const genBtn = U.$('btn-generate-stage');
    const genSpin = U.$('btn-generate-spinner');
    const genTxt = U.$('btn-generate-text');
    const abortBtn = U.$('btn-abort-generate');
    const batchBtn = U.$('btn-batch-chain');

    if (genBtn) genBtn.disabled = busy;
    if (batchBtn) batchBtn.disabled = busy;
    if (genSpin) genSpin.classList.toggle('hidden', !busy);
    if (abortBtn) abortBtn.classList.toggle('hidden', !busy);
    if (genTxt) {
      genTxt.textContent = busy
        ? (statusText || 'Sedang menyusun perangkat...')
        : 'Generate dengan Multi-AI';
    }
  }

  // ---------------------- 5. EKSTRAKTOR UNIT SILABUS & PERTEMUAN MODUL AJAR ----------------------
  /**
   * Mengekstrak daftar unit Tujuan Pembelajaran / Bab dari Silabus (atau fallback ATP/PROTA/PROMES)
   * untuk menyusun Kompilasi Modul Ajar 1 Tahun Penuh tanpa terpotong.
   */
  function extractSyllabusUnitsForModul(scopeMode) {
    const scope = scopeMode || 'FULL_YEAR';
    const cal = (AG.master && AG.master.computeCalendarStats)
      ? AG.master.computeCalendarStats()
      : { s1: { jp: 72 }, s2: { jp: 72 }, jpPerWeek: 4, meetPerWeek: 2, jpMinutes: 40 };
    const ctx = getActiveContext();

    const sources = [
      state.stageDrafts.silabus || '',
      state.stageDrafts.atp || '',
      state.stageDrafts.prota || '',
      state.stageDrafts.promes || ''
    ];

    const units = [];
    const seenKeys = new Set();

    // 1. Coba baca dari blok promes-json bila silabus/atp belum ada
    if (!sources[0] && !sources[1] && sources[3] && AG.exporterCore && AG.exporterCore.buildPromesModelFromMarkdown) {
      try {
        const pm = AG.exporterCore.buildPromesModelFromMarkdown(sources[3]);
        (pm.alloc1.items || []).forEach(function (it) {
          units.push({ sem: 1, kode: it.kode, materi: it.materi, tp: it.tp || it.materi, jp: it.jp || 8 });
        });
        (pm.alloc2.items || []).forEach(function (it) {
          units.push({ sem: 2, kode: it.kode, materi: it.materi, tp: it.tp || it.materi, jp: it.jp || 8 });
        });
      } catch (_) {}
    }

    // 2. Ekstrak dari tabel Markdown Silabus / ATP / PROTA
    if (!units.length) {
      const primarySrc = sources[0] || sources[1] || sources[2] || '';
      const lines = primarySrc.split(/\r?\n/);
      let activeSem = 1;

      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i].trim();
        if (/semester\s*(2|ii\b|genap)/i.test(ln)) activeSem = 2;
        else if (/semester\s*(1|i\b|ganjil)/i.test(ln)) activeSem = 1;

        if (!ln.startsWith('|') || !ln.endsWith('|')) continue;
        const cells = ln.slice(1, -1).split('|').map(function (c) {
          return c.replace(/\*\*/g, '').replace(/`/g, '').trim();
        });
        if (cells.length < 3) continue;
        if (cells.every(function (c) { return /^:?-{2,}:?$/.test(c) || c === ''; })) continue;

        const firstLow = cells[0].toLowerCase();
        const joinedLow = cells.join(' ').toLowerCase();
        if (/^(no\.?|kode|sem|tp|elemen|tujuan)$/.test(firstLow) || /jumlah|total|rekapitulasi/.test(joinedLow)) continue;

        let kode = '';
        let materi = '';
        let tp = '';
        let jp = 0;

        cells.forEach(function (c, idx) {
          if (!kode && /^(tp|bab|unit|kd)?\s*\d+(\.\d+)?$/i.test(c) && idx <= 2) {
            kode = c;
          } else if (idx <= 5 && !jp) {
            const mJp = c.match(/^(\d{1,2})\s*(?:jp)?$/i);
            if (mJp && Number(mJp[1]) >= 2 && Number(mJp[1]) <= 36) jp = Number(mJp[1]);
          }
          if (c.length >= 8 && !/^\d+(\s*jp)?$/i.test(c)) {
            if (!materi) materi = c;
            else if (!tp && c !== materi) tp = c;
          }
        });

        if (!materi) continue;
        const sig = activeSem + '|' + (kode || materi.slice(0, 24)).toLowerCase();
        if (seenKeys.has(sig)) continue;
        seenKeys.add(sig);

        units.push({
          sem: activeSem,
          kode: kode || ('TP ' + activeSem + '.' + (units.filter(function (u) { return u.sem === activeSem; }).length + 1)),
          materi: materi.slice(0, 140),
          tp: (tp || materi).slice(0, 260),
          jp: jp || Math.max(4, (cal.jpPerWeek || 4) * 2)
        });
      }
    }

    // 3. Fallback deterministik bila Silabus/ATP belum di-generate
    if (!units.length) {
      const s1Jp = Math.max(12, Math.round((cal.s1 && cal.s1.jp) || 64));
      const s2Jp = Math.max(12, Math.round((cal.s2 && cal.s2.jp) || 64));
      for (let a = 1; a <= 3; a++) {
        units.push({
          sem: 1,
          kode: 'TP 1.' + a,
          materi: 'Unit Materi ' + a + ' Semester 1 (' + ctx.mapel + ' Kelas ' + ctx.kelas + ')',
          tp: 'Menguasai konsep esensial dan penerapan nyata unit ' + a + ' semester 1 sesuai CP Fase ' + ctx.fase,
          jp: Math.max(4, Math.round(s1Jp / 3))
        });
      }
      for (let b = 1; b <= 3; b++) {
        units.push({
          sem: 2,
          kode: 'TP 2.' + b,
          materi: 'Unit Materi ' + b + ' Semester 2 (' + ctx.mapel + ' Kelas ' + ctx.kelas + ')',
          tp: 'Menguasai konsep esensial dan proyek kontekstual unit ' + b + ' semester 2 sesuai CP Fase ' + ctx.fase,
          jp: Math.max(4, Math.round(s2Jp / 3))
        });
      }
    }

    let filtered = units;
    if (scope === 'SEM1') filtered = units.filter(function (u) { return u.sem === 1; });
    else if (scope === 'SEM2') filtered = units.filter(function (u) { return u.sem === 2; });

    if (!filtered.length) filtered = units.slice(0, 4);
    return filtered.slice(0, 12);
  }

  /**
   * Mengekstrak daftar seluruh Pertemuan dari Modul Ajar (Tahap 6) agar Tahap 7 (LKPD)
   * otomatis membuat 1 LKPD utuh untuk SETIAP pertemuan di Modul Ajar.
   * Jika Modul Ajar belum dibuat, otomatis fallback menghitung pertemuan dari Silabus/ATP/Kalender.
   */
  function extractMeetingsForLkpd(scopeMode, modulFilter) {
    const scope = scopeMode || 'MATCH_MODUL';
    const filterKey = modulFilter || 'ALL';
    const prefs = ensureDesignPrefs();
    const cal = (AG.master && AG.master.computeCalendarStats)
      ? AG.master.computeCalendarStats()
      : { jpPerWeek: 4, meetPerWeek: 2, jpMinutes: 40 };
    const jpPerMeet = Math.max(1, Math.round((cal.jpPerWeek || 4) / Math.max(1, cal.meetPerWeek || 2)));
    const modulText = String(state.stageDrafts.modul || '').trim();

    const modules = [];
    let allMeetings = [];
    let sourceLabel = 'Modul Ajar';

    const defaultMeetStages = [
      'Orientasi Masalah, Eksplorasi Konsep & Pemahaman Awal',
      'Penyelidikan Terbimbing, Pengolahan Data & Aplikasi Konsep',
      'Pengembangan Karya, Pemecahan Masalah HOTS & Presentasi',
      'Evaluasi, Sintesis Proyek & Refleksi Mendalam'
    ];

    if (modulText.length > 150) {
      const lines = modulText.split(/\r?\n/);
      const modStarts = [];
      let inFence = false;

      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i].trim();
        if (ln.startsWith(FENCE)) {
          inFence = !inFence;
          continue;
        }
        if (inFence) continue;
        if (/^##\s+(?:MODUL\s+AJAR|UNIT\s+\d|BAB\s+\d|TP\s+\d)/i.test(ln)) {
          modStarts.push({ lineIdx: i, heading: ln.replace(/^##\s+/, '').replace(/\*\*/g, '').trim() });
        }
      }

      const rawModuleChunks = [];
      if (modStarts.length >= 1) {
        for (let m = 0; m < modStarts.length; m++) {
          const sIdx = modStarts[m].lineIdx;
          const eIdx = (m + 1 < modStarts.length) ? modStarts[m + 1].lineIdx : lines.length;
          rawModuleChunks.push({
            heading: modStarts[m].heading,
            text: lines.slice(sIdx, eIdx).join('\n').trim()
          });
        }
      } else {
        const firstH = (modulText.match(/^#{1,2}\s+(.+)$/m) || [])[1] || (prefs.topic || 'Modul Ajar Aktif');
        rawModuleChunks.push({ heading: firstH.replace(/\*\*/g, '').trim(), text: modulText });
      }

      let globalCounter = 1;

      rawModuleChunks.forEach(function (chunk, cIdx) {
        const numMatch = chunk.heading.match(/MODUL\s+AJAR\s*(\d+)/i);
        const modulNum = numMatch ? Number(numMatch[1]) : (cIdx + 1);
        const kodeMatch = (chunk.heading + '\n' + chunk.text.slice(0, 800)).match(/\b((?:TP|BAB|UNIT|KD)\s*\d+(?:\.\d+)?)\b/i);
        const isSem2 = /semester\s*(?:2|ii\b|genap)|\bTP\s*2\./i.test(chunk.heading + '\n' + chunk.text.slice(0, 900));
        const sem = isSem2 ? 2 : 1;
        const kode = kodeMatch ? kodeMatch[1].replace(/\s+/g, ' ').toUpperCase() : ('TP ' + sem + '.' + modulNum);
        const topicClean = chunk.heading
          .replace(/^MODUL\s+AJAR\s*\d*\s*[:\-–—]?\s*/i, '')
          .replace(/^(?:TP|BAB|UNIT|KD)\s*\d+(?:\.\d+)?\s*[:\-–—]?\s*/i, '')
          .trim() || chunk.heading;

        // Pindai penanda eksplisit Pertemuan 1, Pertemuan 2, ... di dalam Modul Ajar ini
        const cLines = chunk.text.split(/\r?\n/);
        const foundMeetsMap = new Map();
        let inChunkFence = false;

        for (let li = 0; li < cLines.length; li++) {
          const t = cLines[li].trim();
          if (t.startsWith(FENCE)) {
            inChunkFence = !inChunkFence;
            continue;
          }
          if (inChunkFence) continue;

          const mHead = t.match(/^(?:#{3,6}\s*|\*{2}\s*|\|\s*\*{0,2})Pertemuan(?:\s+ke-?)?\s*(\d{1,2})\b(?:\s*\([^)]*\))?(?:\s*[:\-–—|]\s*([^|*\n]+))?/i);
          if (mHead) {
            const pNum = Number(mHead[1]);
            if (pNum >= 1 && pNum <= 12 && !foundMeetsMap.has(pNum)) {
              const focusRaw = (mHead[2] || '').replace(/\*\*/g, '').replace(/\|.*$/, '').trim();
              foundMeetsMap.set(pNum, {
                meetInModul: pNum,
                lineIdx: li,
                focus: focusRaw || (topicClean + ' — Bagian ' + pNum)
              });
            }
          }
        }

        const modIntroExcerpt = chunk.text.slice(0, 1100);
        const modMeetings = [];

        if (foundMeetsMap.size > 0) {
          const sortedMeets = Array.from(foundMeetsMap.values()).sort(function (a, b) {
            return a.meetInModul - b.meetInModul;
          });
          sortedMeets.forEach(function (fm, idx) {
            const nextLineIdx = (idx + 1 < sortedMeets.length)
              ? sortedMeets[idx + 1].lineIdx
              : Math.min(cLines.length, fm.lineIdx + 42);
            const meetSlice = cLines.slice(fm.lineIdx, Math.min(nextLineIdx, fm.lineIdx + 42)).join('\n').trim();
            modMeetings.push({
              globalNum: globalCounter++,
              modulNum: modulNum,
              modulKode: kode,
              modulTitle: topicClean,
              sem: sem,
              meetInModul: fm.meetInModul,
              totalMeetsInModul: sortedMeets.length,
              meetFocus: fm.focus,
              jp: jpPerMeet,
              contextExcerpt: (modIntroExcerpt + '\n\n[FOKUS SKENARIO PERTEMUAN ' + fm.meetInModul + ']:\n' + meetSlice).slice(0, 2200)
            });
          });
        } else {
          // Jika tidak ada sub-heading Pertemuan 1/2, baca jumlah pertemuan dari Alokasi Waktu modul
          const headerPart = chunk.text.slice(0, 1400);
          const meetCountMatch = headerPart.match(/(?:~?\s*)(\d{1,2})\s*Pertemuan/i);
          const jpMatch = headerPart.match(/\b(\d{1,2})\s*JP\b/i);
          let count = 0;
          if (meetCountMatch) count = Number(meetCountMatch[1]);
          else if (jpMatch) count = Math.round(Number(jpMatch[1]) / jpPerMeet);
          else count = rawModuleChunks.length === 1 ? (Number(prefs.meets) || 2) : 2;
          count = Math.max(1, Math.min(8, count || 2));

          for (let p = 1; p <= count; p++) {
            const stageFocus = defaultMeetStages[(p - 1) % defaultMeetStages.length];
            modMeetings.push({
              globalNum: globalCounter++,
              modulNum: modulNum,
              modulKode: kode,
              modulTitle: topicClean,
              sem: sem,
              meetInModul: p,
              totalMeetsInModul: count,
              meetFocus: topicClean + ' (' + stageFocus + ')',
              jp: jpPerMeet,
              contextExcerpt: chunk.text.slice(0, 2000)
            });
          }
        }

        modules.push({
          modulNum: modulNum,
          kode: kode,
          topic: topicClean,
          sem: sem,
          meetCount: modMeetings.length
        });
        allMeetings = allMeetings.concat(modMeetings);
      });
    } else {
      // Fallback bila Tahap 6 (Modul Ajar) belum dibuat: hitung pertemuan dari Silabus/ATP/Kalender
      sourceLabel = state.stageDrafts.silabus ? 'Silabus' : 'Kalender/ATP';
      const units = extractSyllabusUnitsForModul(scope === 'SEM1' || scope === 'SEM2' ? scope : 'FULL_YEAR');
      let globalCounter = 1;

      units.forEach(function (u, idx) {
        const modulNum = idx + 1;
        const count = Math.max(1, Math.min(4, Math.round((u.jp || (jpPerMeet * 2)) / jpPerMeet)));
        modules.push({
          modulNum: modulNum,
          kode: u.kode,
          topic: u.materi,
          sem: u.sem,
          meetCount: count
        });
        for (let p = 1; p <= count; p++) {
          const stageFocus = defaultMeetStages[(p - 1) % defaultMeetStages.length];
          allMeetings.push({
            globalNum: globalCounter++,
            modulNum: modulNum,
            modulKode: u.kode,
            modulTitle: u.materi,
            sem: u.sem,
            meetInModul: p,
            totalMeetsInModul: count,
            meetFocus: u.materi + ' (' + stageFocus + ')',
            jp: jpPerMeet,
            contextExcerpt: 'Kode TP: ' + u.kode + ' | Materi: ' + u.materi + ' | Tujuan Pembelajaran: ' + u.tp + ' | Alokasi Total Unit: ' + u.jp + ' JP (' + count + ' Pertemuan).'
          });
        }
      });
    }

    let filtered = allMeetings.slice();
    if (scope === 'SEM1') filtered = filtered.filter(function (m) { return m.sem === 1; });
    else if (scope === 'SEM2') filtered = filtered.filter(function (m) { return m.sem === 2; });

    if (filterKey && filterKey !== 'ALL' && filterKey.indexOf('MOD_') === 0) {
      const targetModNum = Number(filterKey.slice(4));
      if (targetModNum > 0) {
        filtered = filtered.filter(function (m) { return m.modulNum === targetModNum; });
      }
    }

    if (!filtered.length && allMeetings.length) {
      filtered = allMeetings.slice(0, 6);
    }

    return {
      sourceLabel: sourceLabel,
      modules: modules,
      totalAllMeetings: allMeetings.length,
      meetings: filtered.slice(0, 36)
    };
  }

  // ---------------------- 6. PROMPT BUILDER TERPADU 9 TAHAP ----------------------
  function buildVisualInstructionsSnippet(stageId, prefs) {
    if (!['modul', 'lkpd', 'quiz', 'asas'].includes(stageId)) return '';
    const rules = [];

    if (prefs.enableMathLatex !== false) {
      rules.push(
        '- FORMULA MATEMATIKA/SAINS (jika relevan mapel): Tulis rumus inline dengan `$ ... $` dan rumus utama di baris tersendiri dengan `$$ ... $$` (LaTeX valid).'
      );
    }
    if (prefs.enableChartsSvg !== false) {
      rules.push(
        '- GRAFIK DATA (jika relevan): Tulis DI KOLOM 0 (bukan di dalam poin/list) dalam blok pagar `' + FENCE + 'chart-json` berisi JSON valid ketat: `{"type":"line|bar|pie","title":"...","xLabel":"...","yLabel":"...","labels":[...],"datasets":[{"label":"...","data":[...]}]}`.',
        '- DIAGRAM SKEMATIS SVG (maks 1 per unit): Tulis DI KOLOM 0 dalam blok pagar `' + FENCE + 'svg-diagram` diawali `<!-- caption: Judul Diagram -->` diikuti `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 280">...</svg>`. WAJIB hindari karakter `&` mentah (tulis `dan` atau `&amp;`), tanpa `<script>`, teks pendek terbaca jelas.'
      );
    }
    if (prefs.enableQuotations !== false) {
      rules.push(
        '- KOTAK STIMULUS / RUMUS / KUTIPAN: Gunakan blockquote Markdown berawalan `> **STIMULUS:** ...`, `> **RUMUS PENTING:** ...`, atau `> **KUTIPAN:** ...`.'
      );
    }
    if (prefs.enableAiImagePrompts !== false) {
      rules.push(
        '- ILUSTRASI EDUKATIF AI (maks 1 per unit): Tulis DI KOLOM 0 dalam blok pagar `' + FENCE + 'image-prompt` berisi JSON: `{"caption":"Judul Gambar","prompt":"Deskripsi adegan edukatif spesifik ramah siswa Indonesia","style":"ilustrasi buku pelajaran modern, bersih, cerah","aspect":"16:9"}`.'
      );
    }

    if (!rules.length) return '';
    return '\nATURAN ELEMEN VISUAL & FORMAT (WAJIB PATUH AGAR RAPI DI PRATINJAU, WORD & PDF):\n' + rules.join('\n') + '\n';
  }

  function compactContextDraft(text, maxChars) {
    const clean = String(text || '').trim();
    if (!clean) return '(Belum tersedia — susun selaras dengan konteks mapel, fase & kalender)';
    if (clean.length <= maxChars) return clean;
    return clean.slice(0, maxChars) + '\n...[dipadatkan demi efisiensi token]...';
  }

  /**
   * Merakit prompt lengkap untuk tahap apa pun (1–9), menyuntikkan regulasi 2026,
   * identitas sekolah, Kalender Global Multi-Tahun, data murid rombel, draf tahap
   * sebelumnya, dan sintaks model pembelajaran.
   */
  function buildPromptForStage(stageId, promptOpts) {
    const opts = promptOpts || {};
    const ctx = getActiveContext();
    const prefs = ensureDesignPrefs();
    const school = (state.DB && state.DB.school) || {};
    const reg = (state.DB && state.DB.regulation) || {};
    const user = state.currentUser || {};
    const cal = (AG.master && AG.master.computeCalendarStats)
      ? AG.master.computeCalendarStats()
      : {
          academicYear: school.year || '2026/2027',
          totalGlobalDays: 365,
          totalEfDays: 200,
          jpPerWeek: 4,
          meetPerWeek: 2,
          jpMinutes: 40,
          schoolDays: 5,
          teachingDays: [1, 3],
          s1: { efWeeks: 18, efDays: 95, meetings: 36, jp: 72 },
          s2: { efWeeks: 18, efDays: 95, meetings: 36, jp: 72 }
        };

    const activeYear = cal.academicYear || school.year || '2026/2027';
    const students = (AG.master && AG.master.getFilteredContextStudents)
      ? AG.master.getFilteredContextStudents()
      : [];
    const maleCnt = students.filter(function (s) { return String(s.gender || '').toUpperCase().startsWith('L'); }).length;
    const femaleCnt = students.length - maleCnt;
    const studentProfiles = students.slice(0, 12).map(function (s) {
      return s.name + ' (' + (s.rombel || '-') + (s.notes ? (': ' + s.notes) : '') + ')';
    }).join('; ');

    const agendaSummary = (AG.master && typeof AG.master.getCalendarAgendaSummary === 'function')
      ? AG.master.getCalendarAgendaSummary(12)
      : '';
    const dayNames = (CONST.DAY_NAMES_SHORT_ID || ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']);
    const teachDaysTxt = (cal.teachingDays || [1, 3]).map(function (d) { return dayNames[d] || d; }).join(', ');

    const isTurbo = Boolean(user.aiConfig && user.aiConfig.turboMode !== false);
    const disableTurboForDetailed =
      (stageId === 'modul' && prefs.modulDepth !== 'ringkas') ||
      (stageId === 'lkpd' && prefs.lkpdDepth !== 'ringkas');
    const turboNote = (isTurbo && !disableTurboForDetailed)
      ? 'Gaya penulisan: PADAT, TAJAM, TERSTRUKTUR (langsung ke isi operasional tanpa basa-basi pembuka/penutup).'
      : 'Gaya penulisan: LENGKAP PROFESIONAL, OPERASIONAL, MENDALAM, siap cetak & langsung dibagikan ke siswa serta siap supervisi Kepala Sekolah.';

    const headerContext =
      'Anda adalah Pakar Kurikulum Nasional Indonesia 2026 & Desainer Pembelajaran Mendalam (Deep Learning).\n' +
      'Susun dokumen resmi dalam Bahasa Indonesia baku dan rapi menggunakan Markdown terstruktur (Heading #, ##, ### dan Tabel GFM | ... |).\n' +
      'JANGAN menyertakan Kop Surat atau blok tanda tangan (otomatis dipasang sistem saat pratinjau & ekspor).\n' +
      turboNote + '\n\n' +
      '=== KONTEKS RESMI SEKOLAH & KURIKULUM ===\n' +
      '- Satuan Pendidikan: ' + (school.name || '-') + ' (' + (school.city || '-') + ')\n' +
      '- Tahun Ajaran Aktif: ' + activeYear + ' (' + (cal.totalGlobalDays || 365) + ' hari kalender global' + (cal.isLeapYearEnd ? ', Tahun Kabisat' : '') + ')\n' +
      '- Guru Pengampu: ' + (user.name || '-') + (user.nip ? ' (NIP. ' + user.nip + ')' : '') + '\n' +
      '- Mata Pelajaran: ' + ctx.mapel + ' | Jenjang: ' + ctx.jenjang + ' | Kelas: ' + ctx.kelas + ' | Fase: ' + ctx.fase + '\n' +
      '- Regulasi Acuan: ' + (reg.skUtama || 'Kepka BKPDM Nomor 020 Tahun 2026') + ' (' + (reg.skUbah || 'Kurikulum Nasional') + ')\n' +
      '- Penekanan Kurikulum: ' + (reg.summary || 'Pembelajaran Mendalam (Mindful, Meaningful, Joyful) & 8 Dimensi Profil Lulusan') + '\n' +
      (reg.customCp ? ('- Teks Resmi CP Kunci Guru:\n' + compactContextDraft(reg.customCp, 2600) + '\n') : '') +
      '- Kalender Pendidikan: ' + cal.jpPerWeek + ' JP/mgg (' + cal.meetPerWeek + ' pert × ' + cal.jpMinutes + ' mnt) | Hari Mengajar: ' + teachDaysTxt + ' (' + (cal.schoolDays || 5) + ' hari sekolah)\n' +
      '  • Semester 1: ' + cal.s1.efWeeks + ' Minggu EF (' + (cal.s1.efDays || '-') + ' HEB), ' + cal.s1.meetings + ' Pertemuan, TOTAL ' + cal.s1.jp + ' JP\n' +
      '  • Semester 2: ' + cal.s2.efWeeks + ' Minggu EF (' + (cal.s2.efDays || '-') + ' HEB), ' + cal.s2.meetings + ' Pertemuan, TOTAL ' + cal.s2.jp + ' JP\n' +
      '  • Total 1 Tahun: ' + (cal.s1.jp + cal.s2.jp) + ' JP (' + (cal.s1.meetings + cal.s2.meetings) + ' Pertemuan)\n' +
      (agendaSummary ? ('- Agenda/Libur Kalender Global: ' + agendaSummary + '\n') : '') +
      '- Profil Murid Rombel (' + (ctx.rombel === 'ALL' ? 'Semua Rombel' : ctx.rombel) + '): ' +
        students.length + ' siswa (L:' + maleCnt + ', P:' + femaleCnt + ')' +
        (studentProfiles ? (' — Contoh profil: ' + studentProfiles) : '') + '\n' +
      (prefs.customNotes ? ('- INSTRUKSI TAMBAHAN GURU: ' + prefs.customNotes + '\n') : '') + '\n';

    const visualSnippet = buildVisualInstructionsSnippet(stageId, prefs);

    switch (stageId) {
      case 'cp':
        return headerContext +
          '=== TUGAS TAHAP 1: ANALISIS CAPAIAN PEMBELAJARAN (CP) ===\n' +
          'Buat dokumen lengkap berjudul `# ANALISIS CAPAIAN PEMBELAJARAN (CP)` mencakup:\n' +
          '1. `## A. Rasional & Karakteristik Mata Pelajaran` (selaras Pembelajaran Mendalam 2026).\n' +
          '2. `## B. Pemetaan Elemen & Deskripsi Capaian Pembelajaran (Fase ' + ctx.fase + ')` dalam bentuk TABEL (No | Elemen | Rumusan CP Resmi | Kompetensi Kunci | Konten Esensial).\n' +
          '3. `## C. Integrasi 8 Dimensi Profil Lulusan` (Keimanan & Ketakwaan, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi) dalam tabel implementasi nyata di mapel ' + ctx.mapel + '.\n' +
          '4. `## D. Analisis Kesiapan & Fokus Penguatan Literasi-Numerasi / KKA`.';

      case 'atp':
        return headerContext +
          '=== REFERENSI TAHAP 1 (CP) ===\n' + compactContextDraft(state.stageDrafts.cp, 3200) + '\n\n' +
          '=== TUGAS TAHAP 2: ALUR TUJUAN PEMBELAJARAN (ATP) ===\n' +
          'Buat dokumen `# ALUR TUJUAN PEMBELAJARAN (ATP) — TA ' + activeYear + '` mencakup:\n' +
          '1. `## A. Prinsip Penyusunan Alur & Pengurutan Materi` (Semester 1 = ' + cal.s1.jp + ' JP, Semester 2 = ' + cal.s2.jp + ' JP, Total = ' + (cal.s1.jp + cal.s2.jp) + ' JP).\n' +
          '2. `## B. Matriks Alur Tujuan Pembelajaran (Semester 1 & Semester 2)` dalam TABEL (Kode TP | Sem | Elemen | Rumusan Tujuan Pembelajaran (ABCD) | Lingkup Materi | Alokasi JP | Dimensi Profil Lulusan | Rencana Asesmen).\n' +
          '   WAJIB: Jumlah total JP Semester 1 PERSIS ' + cal.s1.jp + ' JP dan Semester 2 PERSIS ' + cal.s2.jp + ' JP. Gunakan kode TP 1.1, TP 1.2, ... dan TP 2.1, TP 2.2, ...\n' +
          '3. `## C. Rekapitulasi Distribusi JP & Pemetaan KKTP`.';

      case 'prota':
        return headerContext +
          '=== REFERENSI TAHAP 2 (ATP) ===\n' + compactContextDraft(state.stageDrafts.atp, 3400) + '\n\n' +
          '=== TUGAS TAHAP 3: PROGRAM TAHUNAN (PROTA) TA ' + activeYear + ' ===\n' +
          'Buat dokumen `# PROGRAM TAHUNAN (PROTA) TAHUN AJARAN ' + activeYear + '` mencakup:\n' +
          '1. `## A. Perhitungan Minggu Efektif & Alokasi Waktu` (rincian Semester 1: ' + cal.s1.efWeeks + ' mgg EF = ' + cal.s1.jp + ' JP / ' + cal.s1.meetings + ' pert; Semester 2: ' + cal.s2.efWeeks + ' mgg EF = ' + cal.s2.jp + ' JP / ' + cal.s2.meetings + ' pert).\n' +
          '2. `## B. Program Tahunan Semester 1 (Ganjil)` dalam TABEL (No | Kode TP | Tujuan Pembelajaran / Materi Pokok | Jml Pertemuan | Alokasi JP | Keterangan) — Total WAJIB ' + cal.s1.jp + ' JP.\n' +
          '3. `## C. Program Tahunan Semester 2 (Genap)` dalam TABEL yang sama — Total WAJIB ' + cal.s2.jp + ' JP.\n' +
          '4. `## D. Rekapitulasi Total 1 Tahun Ajaran ' + activeYear + '` (' + (cal.s1.jp + cal.s2.jp) + ' JP).';

      case 'promes':
        return headerContext +
          '=== REFERENSI TAHAP 3 (PROTA) ===\n' + compactContextDraft(state.stageDrafts.prota || state.stageDrafts.atp, 3400) + '\n\n' +
          '=== TUGAS TAHAP 4: PROGRAM SEMESTER (PROMES) TA ' + activeYear + ' ===\n' +
          'Sistem akan merender Matriks PROMES 36 Kolom Penuh Warna & Jadwal Pertemuan secara presisi dari JSON yang Anda berikan.\n' +
          'WAJIB keluarkan blok pagar `' + FENCE + 'promes-json` valid di bagian awal dengan format PERSIS berikut:\n' +
          FENCE + 'promes-json\n' +
          '{\n' +
          '  "sem1": [\n' +
          '    { "kode": "TP 1.1", "materi": "Nama Materi Pokok", "tp": "Ringkasan tujuan pembelajaran operasional", "jp": 12 }\n' +
          '  ],\n' +
          '  "sem2": [\n' +
          '    { "kode": "TP 2.1", "materi": "Nama Materi Pokok", "tp": "Ringkasan tujuan pembelajaran operasional", "jp": 12 }\n' +
          '  ],\n' +
          '  "catatan": "Catatan sinkronisasi kalender akademik, STS, ASAS, dan hari libur TA ' + activeYear + '."\n' +
          '}\n' +
          FENCE + '\n' +
          'ATURAN KETAT:\n' +
          '- Total jumlah nilai `"jp"` di `"sem1"` HARUS TEPAT ' + cal.s1.jp + ' JP (terbagi ke 4–6 TP logis).\n' +
          '- Total jumlah nilai `"jp"` di `"sem2"` HARUS TEPAT ' + cal.s2.jp + ' JP (terbagi ke 4–6 TP logis).\n' +
          '- Setelah blok `promes-json`, tambahkan 1 bagian singkat `## Catatan Strategi Pelaksanaan Semester 1 & 2`.';

      case 'silabus':
        return headerContext +
          '=== REFERENSI ATP & PROMES ===\n' +
          compactContextDraft(state.stageDrafts.atp, 2200) + '\n\n' +
          compactContextDraft(state.stageDrafts.promes, 2000) + '\n\n' +
          '=== TUGAS TAHAP 5: SILABUS / PERENCANAAN PEMBELAJARAN (TA ' + activeYear + ') ===\n' +
          'Buat dokumen `# SILABUS / PERENCANAAN PEMBELAJARAN 1 TAHUN — TA ' + activeYear + '` mencakup:\n' +
          '1. `## A. Silabus Semester 1 (Ganjil)` dalam TABEL 7 kolom: | Kode TP | Tujuan Pembelajaran | Materi Pokok & Submateri | Pengalaman Belajar Deep Learning (Memahami–Mengaplikasi–Merefleksi) | Asesmen & KKTP | Alokasi JP | Sumber Belajar |\n' +
          '2. `## B. Silabus Semester 2 (Genap)` dalam TABEL 7 kolom yang sama.\n' +
          'Pastikan setiap baris memiliki Kode TP (mis. `TP 1.1`, `TP 2.1`) dan angka JP yang 100% konsisten dengan PROMES sehingga otomatis dibaca pada Tahap 6 (Modul Ajar).';

      case 'modul': {
        const syntaxSpec = LEARNING_MODEL_SYNTAX[prefs.learningModel] || LEARNING_MODEL_SYNTAX['Deep Learning (PBL)'];
        const batchUnits = Array.isArray(opts.batchUnits) && opts.batchUnits.length ? opts.batchUnits : null;
        const unitOffset = Number(opts.unitOffset) || 0;
        const totalUnits = Number(opts.totalUnits) || (batchUnits ? batchUnits.length : 1);

        const syntaxChecklist = syntaxSpec.phases.map(function (p, i) {
          return '  ' + (i + 1) + '. ' + p;
        }).join('\n');

        let scopeDirective = '';
        if (batchUnits) {
          scopeDirective =
            'SUSUN MODUL AJAR LENGKAP UNTUK UNIT BERIKUT (Bagian dari Kompilasi 1 Tahun TA ' + activeYear + '):\n' +
            batchUnits.map(function (u, idx) {
              const num = unitOffset + idx + 1;
              const estMeets = Math.max(1, Math.round((u.jp || 4) / Math.max(1, Math.round(cal.jpPerWeek / Math.max(1, cal.meetPerWeek)))));
              return '- **MODUL AJAR ' + num + ' dari ' + totalUnits + '** | Semester ' + u.sem +
                ' | Kode: `' + u.kode + '` | Topik: **' + u.materi + '** | TP: ' + u.tp +
                ' | Alokasi: ' + u.jp + ' JP (~' + estMeets + ' Pertemuan × ' + cal.jpMinutes + ' mnt)';
            }).join('\n') + '\n' +
            'Awali setiap modul dengan heading `## MODUL AJAR [Nomor]: [Kode TP] — [Judul Topik]`.\n';
        } else {
          const singleTopic = (prefs.topic || '').trim() || ('Materi Inti ' + ctx.mapel + ' Kelas ' + ctx.kelas);
          const singleMeets = Math.max(1, Number(prefs.meets) || 2);
          const jpPerMeet = Math.max(1, Math.round(cal.jpPerWeek / Math.max(1, cal.meetPerWeek)));
          scopeDirective =
            'SUSUN 1 MODUL AJAR LENGKAP PROFESIONAL:\n' +
            '- Topik / Bab Fokus: **' + singleTopic + '**\n' +
            '- Alokasi Waktu: **' + (singleMeets * jpPerMeet) + ' JP (' + singleMeets + ' Pertemuan × ' + jpPerMeet + ' JP × ' + cal.jpMinutes + ' menit)**\n' +
            'Awali dengan heading `# MODUL AJAR PEMBELAJARAN MENDALAM: ' + singleTopic.toUpperCase() + '`.\n';
        }

        return headerContext +
          '=== REFERENSI SILABUS & ATP ===\n' +
          compactContextDraft(state.stageDrafts.silabus || state.stageDrafts.atp, 2000) + '\n\n' +
          '=== TUGAS TAHAP 6: MODUL AJAR PROFESIONAL 8 KOMPONEN (A–H) BERSINTAKS RESMI ===\n' +
          scopeDirective + '\n' +
          'MODEL PEMBELAJARAN TERKUNCI: **' + syntaxSpec.title + '**\n' +
          'STRATEGI DIFERENSIASI: **' + (prefs.diffStrategy || 'Konten, Proses & Produk') + '**\n' +
          'WAJIB HADIRKAN 8 KOMPONEN BAKU (A s.d. H) PADA SETIAP MODUL:\n' +
          '### A. Informasi Umum & Identitas Modul (Tabel 2 kolom: Penyusun, Instansi, TA ' + activeYear + ', Jenjang/Kls/Fase, Kode TP, Alokasi Waktu, Target Murid, Sarana & Media).\n' +
          '### B. Identifikasi Kesiapan Murid & Strategi Diferensiasi (Kompetensi prasyarat, 3 pertanyaan asesmen diagnostik awal, dan TABEL Diferensiasi 3 Kelompok: Perlu Bimbingan | Cakap | Mahir mencakup Konten, Proses & Produk).\n' +
          '### C. Desain Pembelajaran Mendalam & 8 Dimensi Profil Lulusan (TP & KKTP, Pemahaman Bermakna, 2–3 Pertanyaan Pemantik, Tabel 8 Dimensi Profil Lulusan relevan, serta 4 Pilar Deep Learning: Praktik Pedagogis, Kemitraan, Lingkungan, Pemanfaatan Digital).\n' +
          '### D. Langkah-Langkah Pembelajaran Rinci Berbasis Sintaks (WAJIB dipisah per sub-bagian `#### Pertemuan 1: [Fokus]`, `#### Pertemuan 2: [Fokus]`, dst. sesuai jumlah pertemuan, masing-masing dalam TABEL 4 kolom: | Tahap & Waktu | Fase Sintaks Model | Aktivitas Operasional Guru & Murid | Pengalaman & Prinsip Deep Learning |).\n' +
          '  SINTAKS WAJIB MUNCUL BERURUTAN DI KEGIATAN INTI:\n' + syntaxChecklist + '\n' +
          (prefs.includeIceBreaking !== false ? '  Sertakan aktivitas Ice Breaking singkat di Pendahuluan & Exit Ticket di Penutup.\n' : '') +
          '### E. Asesmen Pembelajaran & Rubrik KKTP 4 Skala (Asesmen formatif observasi + ' +
          (prefs.includeRubric !== false ? 'Tabel Rubrik Analitik 4 Skala: 1 Perlu Bimbingan, 2 Cukup, 3 Baik, 4 Sangat Baik + ' : '') +
          '3 soal sumatif HOTS lengkap kunci & interval KKTP).\n' +
          '### F. Program Remedial & Pengayaan (operasional dan terukur).\n' +
          '### G. Refleksi Peserta Didik & Refleksi Pendidik (masing-masing 3 pertanyaan reflektif).\n' +
          '### H. Lampiran Materi Esensial, Visual, Glosarium & Daftar Pustaka (ringkasan konsep inti, kotak `> **STIMULUS:**` / `> **RUMUS PENTING:**`, glosarium 5 istilah, dan daftar pustaka Kemendikdasmen).\n' +
          visualSnippet;
      }

      case 'lkpd': {
        const batchMeetings = Array.isArray(opts.batchMeetings) && opts.batchMeetings.length ? opts.batchMeetings : null;
        const totalLkpdAll = Number(opts.totalMeetings) || (batchMeetings ? batchMeetings.length : 1);

        if (batchMeetings) {
          const meetingSpecs = batchMeetings.map(function (m) {
            return '--- TARGET LKPD PERTEMUAN ' + m.globalNum + ' (dari ' + totalLkpdAll + ') ---\n' +
              '• Heading Wajib: `## LKPD PERTEMUAN ' + m.globalNum + ': ' + m.modulKode + ' — ' + m.modulTitle + ' (Pertemuan ke-' + m.meetInModul + '/' + m.totalMeetsInModul + ')`\n' +
              '• Semester: ' + m.sem + ' | Alokasi: ' + m.jp + ' JP × ' + cal.jpMinutes + ' menit | Fokus Pertemuan: ' + m.meetFocus + '\n' +
              '• Cuplikan Konteks Modul Ajar:\n' + m.contextExcerpt;
          }).join('\n\n');

          return headerContext +
            '=== TUGAS TAHAP 7: KOMPILASI LKPD MULTI-PERTEMUAN SIAP CETAK (TA ' + activeYear + ') ===\n' +
            'Gaya Aktivitas Pilihan Guru: **' + (prefs.lkpdStyle || 'Misi Eksplorasi & Tabel Kerja') + '**\n' +
            'Model Belajar Acuan: **' + (prefs.learningModel || 'Deep Learning (PBL)') + '**\n\n' +
            'WAJIB susun **' + batchMeetings.length + ' LKPD LENGKAP & TERPISAH** (masing-masing berdiri sendiri dan siap difotokopi per pertemuan, JANGAN digabung atau diringkas jadi 1 LKPD):\n\n' +
            meetingSpecs + '\n\n' +
            'STRUKTUR WAJIB UNTUK SETIAP 1 LKPD PERTEMUAN (JANGAN ADA BAGIAN YANG DILEWATI):\n' +
            '### A. Identitas Peserta Didik & Tujuan Pertemuan (Tabel isian: Nama/Anggota Kelompok, Kelas, Tanggal, Kode TP, Tujuan Pembelajaran Pertemuan, Alokasi Waktu).\n' +
            '### B. Stimulus Dunia Nyata & Masalah Pemantik (WAJIB gunakan kotak `> **STIMULUS:** ...` berisi wacana/kasus/data kontekstual Indonesia sesuai materi pertemuan + 2–3 pertanyaan pemantik awal).\n' +
            '### C. Misi Eksplorasi & Lembar Kerja Isian Siswa (langkah kerja operasional bernomor mengikuti sintaks pertemuan di Modul Ajar + **Tabel Kerja / Pengamatan / Analisis kosong siap diisi siswa** minimal 4–6 baris bermakna).\n' +
            '### D. Aktivitas Pemahaman, Tantangan HOTS & Diferensiasi 3 Level (minimal 3–5 soal/tugas operasional bertingkat: **Level 1 Perlu Bimbingan**, **Level 2 Cakap**, dan **Level 3 Mahir/Pengayaan**, lengkap dengan ruang jawab).\n' +
            '### E. Refleksi Diri Siswa & Rubrik Penilaian Guru (Skala 1–4) (2–3 pertanyaan refleksi siswa + tabel rubrik penilaian guru 4 skala).\n' +
            visualSnippet;
        }

        return headerContext +
          '=== REFERENSI MODUL AJAR ===\n' + compactContextDraft(state.stageDrafts.modul || state.stageDrafts.silabus, 4200) + '\n\n' +
          '=== TUGAS TAHAP 7: LEMBAR KERJA PESERTA DIDIK (LKPD) KONTEKSTUAL LENGKAP ===\n' +
          'Gaya Aktivitas: **' + (prefs.lkpdStyle || 'Misi Eksplorasi & Tabel Kerja') + '**\n' +
          'Buat dokumen `# LEMBAR KERJA PESERTA DIDIK (LKPD) — TA ' + activeYear + '` yang sangat lengkap dan siap cetak untuk siswa mencakup:\n' +
          '1. `## A. Identitas Siswa / Kelompok & Petunjuk Kerja` (tabel isian Nama, Kelas, Kelompok, Tanggal, Tujuan Belajar, Alokasi Waktu).\n' +
          '2. `## B. Pemantik Dunia Nyata` (gunakan kotak `> **STIMULUS:** ...` yang kontekstual & dekat dengan kehidupan siswa Indonesia + 3 pertanyaan pemantik).\n' +
          '3. `## C. Misi Eksplorasi & Tabel Kerja Isian Siswa` (langkah kerja terurut operasional + tabel pengamatan/analisis kosong siap diisi siswa minimal 5 baris).\n' +
          '4. `## D. Latihan Pemahaman, Tantangan HOTS & Diferensiasi 3 Level` (Level Dasar/Perlu Bimbingan, Level Menengah/Cakap, Tantangan Pengayaan/Mahir — total minimal 5 butir tugas).\n' +
          '5. `## E. Refleksi Diri Siswa & Rubrik Penilaian Guru (Skala 1–4)`.\n' +
          visualSnippet;
      }

      case 'quiz':
        return headerContext +
          '=== REFERENSI ATP & MODUL AJAR ===\n' +
          compactContextDraft(state.stageDrafts.atp, 1600) + '\n\n' +
          compactContextDraft(state.stageDrafts.modul || state.stageDrafts.silabus, 2200) + '\n\n' +
          '=== TUGAS TAHAP 8: SOAL QUIZ & PENILAIAN HARIAN (TA ' + activeYear + ') ===\n' +
          'Komposisi: **' + (Number(prefs.pgCount) || 10) + ' Soal Pilihan Ganda (A–D/E)** + **' + (Number(prefs.essayCount) || 5) + ' Soal Uraian HOTS**.\n' +
          'Buat dokumen `# PAKET ASESMEN QUIZ & PENILAIAN HARIAN` mencakup:\n' +
          '1. `## A. Kisi-Kisi Penilaian Harian` dalam TABEL (No | Kode TP | Indikator Soal | Materi | Level Kognitif C1–C6 | Bentuk | No. Soal).\n' +
          '2. `## B. Naskah Soal Pilihan Ganda` (berbasis stimulus/kasus nyata, distraktor logis, bernomor jelas).\n' +
          '3. `## C. Naskah Soal Uraian HOTS` (analisis, evaluasi, pemecahan masalah).\n' +
          '4. `## D. Kunci Jawaban, Pembahasan Singkat & Pedoman Penskoran (Skala 0–100)`.\n' +
          visualSnippet;

      case 'asas': {
        const semChoice = prefs.asasSem || 'BOTH';
        const pgN = Number(prefs.asasPg) || 25;
        const esN = Number(prefs.asasEssay) || 5;
        const semScopeTxt = semChoice === 'SEM1'
          ? 'khusus **Semester 1 (Ganjil)**'
          : (semChoice === 'SEM2' ? 'khusus **Semester 2 (Genap)**' : '**Semester 1 (Ganjil) DAN Semester 2 (Genap)** (pisahkan jelas dengan `## BAGIAN I: ASAS SEMESTER 1` dan `## BAGIAN II: ASAS SEMESTER 2`)');

        return headerContext +
          '=== REFERENSI ATP & PROTA ===\n' +
          compactContextDraft(state.stageDrafts.atp, 1800) + '\n\n' +
          compactContextDraft(state.stageDrafts.prota || state.stageDrafts.promes, 1800) + '\n\n' +
          '=== TUGAS TAHAP 9: ASESMEN SUMATIF AKHIR SEMESTER (ASAS) TA ' + activeYear + ' ===\n' +
          'Susun naskah resmi ASAS untuk ' + semScopeTxt + ' dengan komposisi per semester: **' + pgN + ' PG + ' + esN + ' Uraian HOTS**.\n' +
          'Struktur wajib setiap semester:\n' +
          '1. **Kisi-Kisi Soal ASAS** (Tabel: No | Kode TP | Lingkup Materi | Indikator Soal | Level LOTS/MOTS/HOTS | Bentuk | No. Soal) — proporsi ~30% LOTS, 40% MOTS, 30% HOTS.\n' +
          '2. **Naskah Soal Pilihan Ganda** (lengkapi wacana stimulus kontekstual dan visual/tabel/grafik pendukung bila relevan).\n' +
          '3. **Naskah Soal Uraian HOTS**.\n' +
          '4. **Kunci Jawaban, Pembahasan & Pedoman Penskoran Lengkap**.\n' +
          visualSnippet;
      }

      default:
        return headerContext + 'Susun perangkat ajar profesional sesuai konteks di atas.';
    }
  }

  // ---------------------- 7. STREAMING MONITOR RINGAN (ANTI-FREEZE) ----------------------
  /**
   * Memperbarui UI streaming secara ter-throttle (maks ~3 kali/detik) agar CPU
   * tidak tersedot reflow DOM saat AI mengirim puluhan chunk per detik.
   */
  function scheduleStreamingUIRepaint(stageId, fullText, meta) {
    if (stageId !== state.currentStageId) return;
    const len = String(fullText || '').length;
    streamMonitorState.stageId = stageId;
    streamMonitorState.charCount = len;
    streamMonitorState.tailText = len > 1600 ? ('...\n' + fullText.slice(-1600)) : String(fullText || '');
    if (meta) {
      if (meta.statusText) streamMonitorState.statusText = meta.statusText;
      if (meta.providerLabel) streamMonitorState.providerLabel = meta.providerLabel;
      if (meta.batchLabel != null) streamMonitorState.batchLabel = meta.batchLabel;
    }

    const now = performance.now();
    if (now - lastStreamPaintAt < 300) {
      if (!streamPaintRaf) {
        streamPaintRaf = setTimeout(function () {
          streamPaintRaf = null;
          paintStreamingUIFrame();
        }, 310);
      }
      return;
    }
    paintStreamingUIFrame();
  }

  function paintStreamingUIFrame() {
    lastStreamPaintAt = performance.now();
    const stId = state.currentStageId;
    if (!state.isGenerating) return;

    // 1. Jika user sedang di tab Editor, perbarui textarea dengan tenang
    const rawEd = U.$('doc-raw-editor');
    if (rawEd && state.studioRightTab === 'editor' && state.stageDrafts[stId] != null) {
      rawEd.value = state.stageDrafts[stId];
      rawEd.scrollTop = rawEd.scrollHeight;
    }

    // 2. Jika user sedang di tab Pratinjau Visual, perbarui panel Monitor Streaming Ringan
    const streamChars = U.$('stream-mon-chars');
    const streamTime = U.$('stream-mon-time');
    const streamStatus = U.$('stream-mon-status');
    const streamBatch = U.$('stream-mon-batch');
    const streamTail = U.$('stream-mon-tail');
    const elapsedSec = streamMonitorState.startedAt
      ? ((Date.now() - streamMonitorState.startedAt) / 1000).toFixed(1)
      : '0.0';

    if (streamChars) streamChars.textContent = streamMonitorState.charCount.toLocaleString('id-ID') + ' kar';
    if (streamTime) streamTime.textContent = elapsedSec + ' dtk';
    if (streamStatus && streamMonitorState.statusText) streamStatus.textContent = streamMonitorState.statusText;
    if (streamBatch && streamMonitorState.batchLabel) {
      streamBatch.textContent = streamMonitorState.batchLabel;
      streamBatch.classList.remove('hidden');
    }
    if (streamTail) {
      streamTail.textContent = streamMonitorState.tailText || 'Menunggu token pertama dari server AI...';
      streamTail.scrollTop = streamTail.scrollHeight;
    }
  }

  function renderLightweightStreamingView(container) {
    if (!container) return;
    const st = getStageById(state.currentStageId);
    const elapsedSec = streamMonitorState.startedAt
      ? ((Date.now() - streamMonitorState.startedAt) / 1000).toFixed(1)
      : '0.0';

    container.innerHTML =
      '<div class="p-4 sm:p-5 space-y-3">' +
        '<div class="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-2.5">' +
          '<div class="flex flex-wrap items-center justify-between gap-2">' +
            '<div class="flex items-center gap-2.5">' +
              '<span class="w-4 h-4 border-2 border-indigo-300 border-t-indigo-700 rounded-full animate-spin shrink-0"></span>' +
              '<div>' +
                '<div class="text-xs font-bold text-indigo-950">Mode Streaming Ringan Aktif (Anti-Macet) — ' + U.escapeHtml(st.title) + '</div>' +
                '<div id="stream-mon-status" class="text-[11px] text-indigo-700">' + U.escapeHtml(streamMonitorState.statusText || 'Menghubungkan ke mesin Multi-AI...') + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="flex items-center gap-2 font-mono text-[11px]">' +
              '<span id="stream-mon-batch" class="' + (streamMonitorState.batchLabel ? '' : 'hidden ') + 'px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-800 font-semibold">' + U.escapeHtml(streamMonitorState.batchLabel || '') + '</span>' +
              '<span id="stream-mon-chars" class="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold">' + streamMonitorState.charCount.toLocaleString('id-ID') + ' kar</span>' +
              '<span id="stream-mon-time" class="px-2 py-0.5 rounded bg-slate-900 text-emerald-300 font-semibold">' + elapsedSec + ' dtk</span>' +
            '</div>' +
          '</div>' +
          '<p class="text-[11px] text-slate-600 leading-relaxed">' +
            'Pratinjau visual (rumus LaTeX 300 DPI, grafik Chart.js, diagram SVG) otomatis ditunda hingga proses AI tuntas agar browser tetap 100% responsif &amp; tombol <strong>Stop</strong> dapat diklik seketika.' +
          '</p>' +
        '</div>' +
        '<div class="rounded-xl border border-slate-200 bg-slate-950 text-slate-200 overflow-hidden">' +
          '<div class="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[10px] font-mono text-slate-400">' +
            '<span>CUPLIKAN STREAMING LANGSUNG (1.600 KARAKTER TERAKHIR)</span>' +
            '<span>Auto-Update Ringan</span>' +
          '</div>' +
          '<pre id="stream-mon-tail" class="p-3.5 text-[11px] font-mono leading-relaxed whitespace-pre-wrap break-words max-h-[380px] overflow-y-auto">' +
            U.escapeHtml(streamMonitorState.tailText || 'Menunggu respons aliran teks dari server AI...') +
          '</pre>' +
        '</div>' +
      '</div>';
  }

  // ---------------------- 8. EKSEKUSI GENERATE SATUAN, MODUL 1 TAHUN, LKPD & AUTO-CHAIN ----------------------
  function ensureHasApiKeyBeforeGenerate() {
    if (!AG.gemini || typeof AG.gemini.getEffectiveKeyPool !== 'function') {
      U.showToast('Mesin Multi-AI (js/04-gemini-engine.js) belum termuat.', 'error');
      return false;
    }
    const poolInfo = AG.gemini.getEffectiveKeyPool();
    if (!poolInfo.keys.length) {
      U.showToast(
        poolInfo.sharedBlockedReason
          ? (poolInfo.sharedBlockedReason + ' Tambahkan API Key Pribadi di Tab 6.')
          : 'Belum ada API Key AI aktif. Tambahkan di menu "6. Multi-API Key AI" atau isi Pool Sekolah (Admin).',
        'warning'
      );
      if (AG.master && typeof AG.master.switchTab === 'function') {
        AG.master.switchTab('apikeys');
      }
      return false;
    }
    return true;
  }

  /**
   * Menyusun Kompilasi Modul Ajar 1 Tahun Penuh (Sem 1 & 2) berbasis Silabus.
   * Mode Lengkap Profesional: 1 Modul Ajar Utuh per panggilan AI (anti-terpotong).
   * Mode Ringkas: 2 Modul Ajar per panggilan AI.
   */
  async function generateFullYearModulAjar(opts) {
    const o = opts || {};
    const prefs = ensureDesignPrefs();
    const ctx = getActiveContext();
    const cal = (AG.master && AG.master.computeCalendarStats)
      ? AG.master.computeCalendarStats()
      : { academicYear: (state.DB.school && state.DB.school.year) || '2026/2027' };
    const activeYear = cal.academicYear || '2026/2027';

    const units = extractSyllabusUnitsForModul(prefs.modulScope || 'FULL_YEAR');
    const perBatch = prefs.modulDepth === 'ringkas' ? 2 : 1;
    const batches = [];
    for (let i = 0; i < units.length; i += perBatch) {
      batches.push({ offset: i, units: units.slice(i, i + perBatch) });
    }

    const headerBanner =
      '# KOMPILASI MODUL AJAR PEMBELAJARAN MENDALAM — TA ' + activeYear + '\n\n' +
      '> **CATATAN:** Dokumen ini memuat **' + units.length + ' Modul Ajar Lengkap** (' +
      (prefs.modulScope === 'SEM1' ? 'Semester 1' : (prefs.modulScope === 'SEM2' ? 'Semester 2' : 'Semester 1 & 2')) +
      ') berbasis Silabus ' + ctx.mapel + ' Kelas ' + ctx.kelas + ' Fase ' + ctx.fase +
      ' dengan sintaks resmi **' + (prefs.learningModel || 'Deep Learning (PBL)') + '**.\n\n---\n\n';

    const compiledParts = [headerBanner];
    state.stageDrafts.modul = headerBanner;

    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
      const batch = batches[bIdx];
      const batchLabel = 'Batch ' + (bIdx + 1) + '/' + batches.length + ' (' + batch.units.map(function (u) { return u.kode; }).join(', ') + ')';

      logAiSafe('[Modul Ajar] Memproses ' + batchLabel + '...');
      setGenerationControlsBusy(true, 'Modul ' + (bIdx + 1) + '/' + batches.length + '...');

      const prompt = buildPromptForStage('modul', {
        batchUnits: batch.units,
        unitOffset: batch.offset,
        totalUnits: units.length
      });

      const prefixSoFar = compiledParts.join('\n\n---\n\n');
      const output = await AG.gemini.executeWithMultiKeyPool(prompt, {
        stageId: 'modul',
        stageTag: 'Modul ' + (bIdx + 1) + '/' + batches.length,
        preferredKeyOffset: (o.keyOffset || 0) + bIdx,
        maxOutputTokens: prefs.modulDepth === 'ringkas' ? 10240 : 14336,
        useStreaming: true,
        onStatus: function (info) {
          scheduleStreamingUIRepaint('modul', state.stageDrafts.modul, {
            statusText: 'Menyusun ' + batchLabel + ' via ' + info.provider + ' (' + info.model + ')...',
            batchLabel: batchLabel
          });
        },
        onChunk: function (_delta, partialText) {
          const combinedNow = prefixSoFar + '\n\n' + partialText;
          state.stageDrafts.modul = combinedNow;
          scheduleStreamingUIRepaint('modul', combinedNow, { batchLabel: batchLabel });
        }
      });

      const cleanedOut = (AG.exporterCore && AG.exporterCore.cleanAiMarkdownOutput)
        ? AG.exporterCore.cleanAiMarkdownOutput(output)
        : String(output || '').trim();
      compiledParts.push(cleanedOut);
      state.stageDrafts.modul = compiledParts.join('\n\n---\n\n');

      // Simpan ke memori DB tanpa memblokir disk setiap batch (anti-freeze)
      saveStageDocumentRecord('modul', state.stageDrafts.modul, true);

      if (bIdx + 1 < batches.length) {
        await U.delayMs(140);
      }
    }

    return state.stageDrafts.modul;
  }

  /**
   * Menyusun Kompilasi LKPD Multi-Pertemuan secara berantai mengikuti jumlah pertemuan
   * pada Modul Ajar (Tahap 6) — anti-terpotong, streaming ringan, & deferred disk save.
   */
  async function generateMultiMeetingLkpd(opts) {
    const o = opts || {};
    const prefs = ensureDesignPrefs();
    const ctx = getActiveContext();
    const cal = (AG.master && AG.master.computeCalendarStats)
      ? AG.master.computeCalendarStats()
      : { academicYear: (state.DB.school && state.DB.school.year) || '2026/2027' };
    const activeYear = cal.academicYear || '2026/2027';

    const plan = extractMeetingsForLkpd(prefs.lkpdScope || 'MATCH_MODUL', prefs.lkpdModulFilter || 'ALL');
    const meetings = plan.meetings;
    if (!meetings.length) {
      throw new Error('Belum ada daftar pertemuan yang terdeteksi dari Modul Ajar/Silabus.');
    }

    const depth = prefs.lkpdDepth || 'seimbang';
    const perBatch = depth === 'lengkap' ? 1 : (depth === 'ringkas' ? 3 : 2);
    const batches = [];
    for (let i = 0; i < meetings.length; i += perBatch) {
      batches.push(meetings.slice(i, i + perBatch));
    }

    const headerBanner =
      '# KOMPILASI LEMBAR KERJA PESERTA DIDIK (LKPD) — TA ' + activeYear + '\n\n' +
      '> **CATATAN:** Dokumen ini memuat **' + meetings.length + ' LKPD Siap Cetak** (1 LKPD terpisah untuk setiap pertemuan berdasarkan **' + plan.sourceLabel + '**) untuk mata pelajaran **' + ctx.mapel + '** Kelas ' + ctx.kelas + ' Fase ' + ctx.fase + ' dengan gaya aktivitas **' + (prefs.lkpdStyle || 'Misi Eksplorasi & Tabel Kerja') + '**.\n\n---\n\n';

    const compiledParts = [headerBanner];
    state.stageDrafts.lkpd = headerBanner;

    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
      const batch = batches[bIdx];
      const rangeLabel = batch.length === 1
        ? ('P' + batch[0].globalNum)
        : ('P' + batch[0].globalNum + '–P' + batch[batch.length - 1].globalNum);
      const batchLabel = 'LKPD Batch ' + (bIdx + 1) + '/' + batches.length + ' (' + rangeLabel + ')';

      logAiSafe('[LKPD] Memproses ' + batchLabel + ' dari ' + meetings.length + ' pertemuan...');
      setGenerationControlsBusy(true, 'LKPD ' + (bIdx + 1) + '/' + batches.length + ' (' + rangeLabel + ')...');

      const prompt = buildPromptForStage('lkpd', {
        batchMeetings: batch,
        totalMeetings: meetings.length
      });

      const prefixSoFar = compiledParts.join('\n\n---\n\n');
      const output = await AG.gemini.executeWithMultiKeyPool(prompt, {
        stageId: 'lkpd',
        stageTag: 'LKPD ' + (bIdx + 1) + '/' + batches.length,
        preferredKeyOffset: (o.keyOffset || 0) + bIdx,
        maxOutputTokens: depth === 'ringkas' ? 10240 : 14336,
        useStreaming: true,
        onStatus: function (info) {
          scheduleStreamingUIRepaint('lkpd', state.stageDrafts.lkpd, {
            statusText: 'Menyusun ' + batchLabel + ' via ' + info.provider + ' (' + info.model + ')...',
            batchLabel: batchLabel
          });
        },
        onChunk: function (_delta, partialText) {
          const combinedNow = prefixSoFar + '\n\n' + partialText;
          state.stageDrafts.lkpd = combinedNow;
          scheduleStreamingUIRepaint('lkpd', combinedNow, { batchLabel: batchLabel });
        }
      });

      const cleanedOut = (AG.exporterCore && AG.exporterCore.cleanAiMarkdownOutput)
        ? AG.exporterCore.cleanAiMarkdownOutput(output)
        : String(output || '').trim();
      compiledParts.push(cleanedOut);
      state.stageDrafts.lkpd = compiledParts.join('\n\n---\n\n');

      // Simpan ke memori DB tanpa memblokir LocalStorage di tengah batch
      saveStageDocumentRecord('lkpd', state.stageDrafts.lkpd, true);

      if (bIdx + 1 < batches.length) {
        await U.delayMs(140);
      }
    }

    return state.stageDrafts.lkpd;
  }

  /**
   * Men-generate 1 tahap aktif dengan Mode Streaming Ringan anti-macet.
   */
  async function generateCurrentStage() {
    if (state.isGenerating) {
      U.showToast('Proses AI sedang berjalan. Klik "Stop" bila ingin membatalkan.', 'warning');
      return;
    }
    if (!ensureHasApiKeyBeforeGenerate()) return;

    const stageId = state.currentStageId;
    const st = getStageById(stageId);
    const prefs = ensureDesignPrefs();
    const notesEl = U.$('stage-custom-notes');
    if (notesEl) prefs.customNotes = notesEl.value;

    state.isGenerating = true;
    state.userAbortedChain = false;
    state.activeGeneratingStages.clear();
    state.activeGeneratingStages.add(stageId);
    previewRenderToken++; // Hentikan render visual lama seketika

    streamMonitorState = {
      stageId: stageId,
      stageTitle: st.title,
      statusText: 'Menghubungkan ke Multi-AI Engine...',
      providerLabel: '',
      batchLabel: '',
      startedAt: Date.now(),
      charCount: 0,
      tailText: ''
    };

    renderPipelineStepper();
    renderStagePanel();
    renderDesignStudioPanel();

    try {
      let finalMd = '';
      if (stageId === 'modul' && prefs.modulScope !== 'SINGLE') {
        finalMd = await generateFullYearModulAjar({ keyOffset: 0 });
      } else if (stageId === 'lkpd' && prefs.lkpdScope !== 'SINGLE') {
        finalMd = await generateMultiMeetingLkpd({ keyOffset: 0 });
      } else {
        const prompt = buildPromptForStage(stageId);
        const maxTok = (stageId === 'modul' || stageId === 'lkpd' || stageId === 'asas') ? 14336 : 10240;
        const rawOut = await AG.gemini.executeWithMultiKeyPool(prompt, {
          stageId: stageId,
          stageTag: st.short,
          preferredKeyOffset: 0,
          maxOutputTokens: maxTok,
          useStreaming: true,
          onStatus: function (info) {
            scheduleStreamingUIRepaint(stageId, state.stageDrafts[stageId] || '', {
              statusText: 'Streaming ' + st.short + ' via ' + info.provider + ' (' + info.model + ') — ' + info.keyLabel
            });
          },
          onChunk: function (_delta, fullText) {
            state.stageDrafts[stageId] = fullText;
            scheduleStreamingUIRepaint(stageId, fullText);
          }
        });
        finalMd = (AG.exporterCore && AG.exporterCore.cleanAiMarkdownOutput)
          ? AG.exporterCore.cleanAiMarkdownOutput(rawOut)
          : String(rawOut || '').trim();
        state.stageDrafts[stageId] = finalMd;
      }

      saveStageDocumentRecord(stageId, finalMd, false); // Tulis 1 kali ke disk saat selesai
      previewSectionIndex = 0;
      if (state.studioRightTab === 'summary' || state.studioRightTab === 'export') {
        state.studioRightTab = 'preview';
      }
      U.showToast('Tahap ' + st.step + ' (' + st.short + ') selesai disusun & disimpan!', 'success');
    } catch (err) {
      const msg = (err && err.message) ? err.message : String(err);
      if (state.stageDrafts[stageId] && state.stageDrafts[stageId].trim()) {
        saveStageDocumentRecord(stageId, state.stageDrafts[stageId], false);
      }
      if (!state.userAbortedChain) {
        U.showToast('Gagal generate ' + st.short + ': ' + msg, 'error');
      }
    } finally {
      if (streamPaintRaf) {
        clearTimeout(streamPaintRaf);
        streamPaintRaf = null;
      }
      state.isGenerating = false;
      state.activeGeneratingStages.clear();
      if (AG.gemini && typeof AG.gemini.flushPendingSave === 'function') {
        AG.gemini.flushPendingSave();
      }
      renderPipelineStepper();
      renderStagePanel();
      renderDesignStudioPanel();
    }
  }

  /**
   * Menjalankan Parallel Auto-Chain 9 Tahap dalam gelombang DAG yang saling terhubung:
   * Wave 1: CP -> Wave 2: ATP -> Wave 3: PROTA -> Wave 4: PROMES -> Wave 5: Silabus
   * -> Wave 6: Modul Ajar -> Wave 7 (Paralel Maks 3 Worker): LKPD, Quiz & PH, ASAS 1 & 2.
   * Penulisan LocalStorage ditunda hingga akhir proses agar 0% stutter di browser.
   */
  async function executeAutoChainWaves(skipExisting) {
    const prefs = ensureDesignPrefs();
    const poolInfo = AG.gemini.getEffectiveKeyPool();
    const maxConcurrency = Math.max(1, Math.min(3, poolInfo.keys.length || 1));

    const waves = [
      ['cp'],
      ['atp'],
      ['prota'],
      ['promes'],
      ['silabus'],
      ['modul'],
      ['lkpd', 'quiz', 'asas']
    ];

    let completedCount = 0;
    const failedStages = [];

    for (let wIdx = 0; wIdx < waves.length; wIdx++) {
      if (state.userAbortedChain) break;
      const stageList = waves[wIdx].filter(function (id) {
        if (skipExisting && state.stageDrafts[id] && state.stageDrafts[id].trim().length > 80) {
          logAiSafe('[Auto-Chain] Melewati ' + id.toUpperCase() + ' (sudah tersedia).');
          return false;
        }
        return true;
      });
      if (!stageList.length) continue;

      const queue = stageList.slice();
      const workers = [];
      const workerCount = Math.min(maxConcurrency, queue.length);

      for (let wi = 0; wi < workerCount; wi++) {
        workers.push((async function (workerIdx) {
          while (queue.length && !state.userAbortedChain) {
            const stId = queue.shift();
            if (!stId) break;
            const st = getStageById(stId);

            state.currentStageId = stId;
            state.activeGeneratingStages.add(stId);
            streamMonitorState = {
              stageId: stId,
              stageTitle: st.title,
              statusText: 'Auto-Chain Gelombang ' + (wIdx + 1) + '/' + waves.length + ': ' + st.title,
              providerLabel: '',
              batchLabel: 'Tahap ' + st.step + '/9',
              startedAt: Date.now(),
              charCount: 0,
              tailText: ''
            };

            renderPipelineStepper();
            renderStagePanel();
            renderDesignStudioPanel();

            try {
              let outText = '';
              if (stId === 'modul' && prefs.modulScope !== 'SINGLE') {
                outText = await generateFullYearModulAjar({ keyOffset: workerIdx });
              } else if (stId === 'lkpd' && prefs.lkpdScope !== 'SINGLE') {
                outText = await generateMultiMeetingLkpd({ keyOffset: workerIdx });
              } else {
                const prompt = buildPromptForStage(stId);
                const maxTok = (stId === 'modul' || stId === 'lkpd' || stId === 'asas') ? 14336 : 9216;
                const raw = await AG.gemini.executeWithMultiKeyPool(prompt, {
                  stageId: stId,
                  stageTag: st.step + '.' + st.short,
                  preferredKeyOffset: wIdx + workerIdx,
                  maxOutputTokens: maxTok,
                  useStreaming: true,
                  onStatus: function (info) {
                    scheduleStreamingUIRepaint(stId, state.stageDrafts[stId] || '', {
                      statusText: '[' + st.short + '] ' + info.provider + ' (' + info.model + ') via ' + info.keyLabel,
                      batchLabel: 'Tahap ' + st.step + '/9'
                    });
                  },
                  onChunk: function (_delta, fullText) {
                    state.stageDrafts[stId] = fullText;
                    scheduleStreamingUIRepaint(stId, fullText, { batchLabel: 'Tahap ' + st.step + '/9' });
                  }
                });
                outText = (AG.exporterCore && AG.exporterCore.cleanAiMarkdownOutput)
                  ? AG.exporterCore.cleanAiMarkdownOutput(raw)
                  : String(raw || '').trim();
                state.stageDrafts[stId] = outText;
              }

              // Simpan ke memori DB tanpa memblokir localStorage di tengah gelombang
              saveStageDocumentRecord(stId, outText, true);
              completedCount++;
            } catch (err) {
              if (!state.userAbortedChain) {
                failedStages.push(st.short + ' (' + ((err && err.message) || 'Error') + ')');
                logAiSafe('[Auto-Chain] Gagal di ' + st.short + ': ' + ((err && err.message) || err));
              }
            } finally {
              state.activeGeneratingStages.delete(stId);
              renderPipelineStepper();
            }
          }
        })(wi));
      }

      await Promise.all(workers);
      await U.delayMs(160);
    }

    return { completedCount: completedCount, failedStages: failedStages };
  }

  function runBatchChain() {
    if (state.isGenerating) {
      U.showToast('Proses AI sedang berjalan.', 'warning');
      return;
    }
    if (!ensureHasApiKeyBeforeGenerate()) return;

    const existingCount = getStages().filter(function (st) {
      return Boolean(state.stageDrafts[st.id] && state.stageDrafts[st.id].trim().length > 80);
    }).length;
    const poolInfo = AG.gemini.getEffectiveKeyPool();
    const prefs = ensureDesignPrefs();

    U.openModal(
      'Parallel Auto-Chain (9 Tahap Perangkat Ajar)',
      '<div class="space-y-3 text-xs text-slate-700">' +
        '<p>Sistem akan menyusun berantai <strong>CP → ATP → PROTA → PROMES → Silabus → Modul Ajar → (LKPD + Quiz + ASAS paralel)</strong> secara otomatis menggunakan <strong>' + poolInfo.keys.length + ' API Key</strong> di Pool Efektif Anda.</p>' +
        '<div class="rounded-lg border border-indigo-200 bg-indigo-50/70 p-2.5 text-[11px] text-indigo-950">' +
          '<strong>Perlindungan Anti-Macet Aktif:</strong> Pratinjau visual berat ditunda selama streaming berlangsung dan penyimpanan ke disk dilakukan sekaligus di akhir agar browser tetap 100% responsif.' +
        '</div>' +
        '<label class="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">' +
          '<input id="m-chain-skip-existing" type="checkbox" ' + (existingCount > 0 ? 'checked' : '') + ' class="rounded border-slate-300 text-indigo-600" />' +
          '<span>Lewati tahap yang sudah memiliki draf (' + existingCount + ' tahap sudah terisi)</span>' +
        '</label>' +
        '<label class="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">' +
          '<input id="m-chain-fast-modul" type="checkbox" ' + (prefs.modulDepth === 'ringkas' ? 'checked' : '') + ' class="rounded border-slate-300 text-indigo-600" />' +
          '<span>Gunakan mode Ringkas Padat untuk Modul Ajar &amp; LKPD agar 9 tahap selesai lebih cepat</span>' +
        '</label>' +
      '</div>',
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
      '<button type="button" onclick="startConfirmedBatchChain()" class="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold">Mulai Auto-Chain Sekarang</button>'
    );
  }

  async function startConfirmedBatchChain() {
    const skipExisting = U.$('m-chain-skip-existing') ? U.$('m-chain-skip-existing').checked : false;
    const fastModul = U.$('m-chain-fast-modul') ? U.$('m-chain-fast-modul').checked : false;
    U.closeModal();

    const prefs = ensureDesignPrefs();
    const prevDepth = prefs.modulDepth;
    const prevLkpdDepth = prefs.lkpdDepth;
    if (fastModul) {
      prefs.modulDepth = 'ringkas';
      prefs.lkpdDepth = 'ringkas';
    }

    state.isGenerating = true;
    state.userAbortedChain = false;
    state.activeGeneratingStages.clear();
    previewRenderToken++;

    renderPipelineStepper();
    renderStagePanel();
    renderDesignStudioPanel();

    try {
      const res = await executeAutoChainWaves(skipExisting);
      S.saveLocalDB();
      if (AG.master && typeof AG.master.updateNavCounters === 'function') {
        AG.master.updateNavCounters();
      }
      renderArchiveTable();

      if (state.userAbortedChain) {
        U.showToast('Auto-Chain dihentikan. ' + res.completedCount + ' tahap yang selesai sudah disimpan.', 'warning');
      } else if (res.failedStages.length) {
        U.showToast('Auto-Chain selesai (' + res.completedCount + ' sukses, kendala: ' + res.failedStages.join(', ') + ').', 'warning');
      } else {
        U.showToast('Parallel Auto-Chain 9 Tahap selesai 100% & tersimpan ke arsip!', 'success');
      }
    } catch (err) {
      S.saveLocalDB();
      if (!state.userAbortedChain) {
        U.showToast('Kendala Auto-Chain: ' + ((err && err.message) || err), 'error');
      }
    } finally {
      prefs.modulDepth = prevDepth;
      prefs.lkpdDepth = prevLkpdDepth;
      if (streamPaintRaf) {
        clearTimeout(streamPaintRaf);
        streamPaintRaf = null;
      }
      state.isGenerating = false;
      state.activeGeneratingStages.clear();
      if (AG.gemini && typeof AG.gemini.flushPendingSave === 'function') {
        AG.gemini.flushPendingSave();
      }
      renderPipelineStepper();
      renderStagePanel();
      renderDesignStudioPanel();
    }
  }

  // ---------------------- 9. SIMPAN DOKUMEN KE ARSIP SERVER ----------------------
  function saveStageDocumentRecord(stageId, contentText, skipDiskSave) {
    const clean = String(contentText || '').trim();
    if (!clean || !state.DB) return false;
    if (!Array.isArray(state.DB.documents)) state.DB.documents = [];

    const ctx = getActiveContext();
    const ctxSig = buildContextSignature(ctx);
    const st = getStageById(stageId);
    const user = state.currentUser || {};
    const now = Date.now();

    const existingIdx = state.DB.documents.findIndex(function (d) {
      return d &&
        d.stageId === stageId &&
        buildContextSignature(d) === ctxSig &&
        (!user.id || !d.teacherId || d.teacherId === user.id);
    });

    const record = {
      id: existingIdx >= 0 ? state.DB.documents[existingIdx].id : U.uid('doc'),
      stageId: stageId,
      stageShort: st.short,
      stageTitle: st.title,
      mapel: ctx.mapel,
      jenjang: ctx.jenjang,
      kelas: ctx.kelas,
      fase: ctx.fase,
      teacherId: user.id || '',
      teacherName: user.name || '-',
      content: clean,
      updatedAt: now
    };

    if (existingIdx >= 0) {
      state.DB.documents[existingIdx] = record;
    } else {
      state.DB.documents.unshift(record);
    }

    if (!skipDiskSave) {
      S.saveLocalDB();
      if (AG.master && typeof AG.master.updateNavCounters === 'function') {
        AG.master.updateNavCounters();
      }
      renderArchiveTable();
    }
    return true;
  }

  function saveCurrentDocument(silent) {
    const stageId = state.currentStageId;
    const rawEd = U.$('doc-raw-editor');
    if (rawEd) state.stageDrafts[stageId] = rawEd.value;
    const content = (state.stageDrafts[stageId] || '').trim();
    if (!content) {
      if (!silent) U.showToast('Belum ada isi dokumen untuk disimpan.', 'warning');
      return;
    }
    saveStageDocumentRecord(stageId, content, false);
    renderPipelineStepper();
    renderStagePanel();
    if (!silent) {
      U.showToast('Dokumen ' + getStageById(stageId).short + ' tersimpan ke server.', 'success');
    }
  }

  // ---------------------- 10. STUDIO DESAIN KANAN (4 TAB + PRATINJAU PER-UNIT) ----------------------
  function mountDesignStudioShell() {
    const panel = U.$('studio-right-panel');
    if (!panel) return;
    const s = (state.DB && state.DB.school) || {};

    panel.innerHTML =
      '<!-- Bar Atas: Tab Studio & Pengaturan Ekspor Cepat -->' +
      '<div class="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">' +
        '<div class="flex flex-wrap items-center gap-1">' +
          '<button type="button" data-studio-tab="preview" onclick="setStudioRightTab(\'preview\')" class="studio-tab-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors">Pratinjau Visual</button>' +
          '<button type="button" data-studio-tab="editor" onclick="setStudioRightTab(\'editor\')" class="studio-tab-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors">Editor Markdown</button>' +
          '<button type="button" data-studio-tab="summary" onclick="setStudioRightTab(\'summary\')" class="studio-tab-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors">Ringkasan &amp; Mutu</button>' +
          '<button type="button" data-studio-tab="export" onclick="setStudioRightTab(\'export\')" class="studio-tab-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors">Pusat Unduh (.ZIP)</button>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-1.5">' +
          '<button type="button" id="btn-render-ai-images" onclick="renderAllAiImagesCurrentStage()" class="hidden px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold transition-colors" title="Render semua prompt ilustrasi AI di dokumen ini">✨ Render Ilustrasi AI</button>' +
          '<button type="button" onclick="exportCurrentStageDocx()" class="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition-colors">Unduh DOCX</button>' +
          '<button type="button" onclick="exportCurrentStagePdf()" class="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold transition-colors">Unduh PDF</button>' +
        '</div>' +
      '</div>' +

      '<!-- Bar Kontrol Format Kertas, Tipografi & Kop -->' +
      '<div class="px-3.5 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">' +
        '<div class="flex flex-wrap items-center gap-2">' +
          '<select id="paper-size-select" onchange="setPaperSize(this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white font-medium">' +
            '<option value="A4" ' + (s.paperSize !== 'F4' ? 'selected' : '') + '>Kertas A4</option>' +
            '<option value="F4" ' + (s.paperSize === 'F4' ? 'selected' : '') + '>Kertas F4/Folio</option>' +
          '</select>' +
          '<select id="paper-orientation-select" onchange="setPaperOrientation(this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white font-medium">' +
            '<option value="auto" ' + ((s.paperOrientation || 'auto') === 'auto' ? 'selected' : '') + '>Auto Orientasi</option>' +
            '<option value="portrait" ' + (s.paperOrientation === 'portrait' ? 'selected' : '') + '>Portrait</option>' +
            '<option value="landscape" ' + (s.paperOrientation === 'landscape' ? 'selected' : '') + '>Landscape</option>' +
          '</select>' +
          '<select id="doc-font-select" onchange="setDocFont(this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white font-medium">' +
            '<option value="sans" ' + (s.docFont !== 'serif' ? 'selected' : '') + '>Calibri / Sans</option>' +
            '<option value="serif" ' + (s.docFont === 'serif' ? 'selected' : '') + '>Times New Roman</option>' +
          '</select>' +
          '<select id="doc-density-select" onchange="setDocDensity(this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white font-medium">' +
            '<option value="compact" ' + (s.docDensity === 'compact' ? 'selected' : '') + '>Rapat</option>' +
            '<option value="standard" ' + ((s.docDensity || 'standard') === 'standard' ? 'selected' : '') + '>Standar</option>' +
            '<option value="spacious" ' + (s.docDensity === 'spacious' ? 'selected' : '') + '>Lega</option>' +
          '</select>' +
          '<label class="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer select-none">' +
            '<input id="toggle-kop-surat" type="checkbox" checked onchange="renderDesignStudioPanel()" class="rounded border-slate-300 text-indigo-600" />' +
            '<span>Kop &amp; TTD</span>' +
          '</label>' +
        '</div>' +
        '<div id="studio-layout-badge" class="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">Siap</div>' +
      '</div>' +

      '<!-- PANE 1: PRATINJAU VISUAL LANGSUNG (PER-UNIT ANTI-MACET) -->' +
      '<div id="studio-pane-preview" class="flex-1 flex flex-col min-h-[520px] bg-slate-100/80 overflow-y-auto"></div>' +

      '<!-- PANE 2: EDITOR MARKDOWN MENTAH -->' +
      '<div id="studio-pane-editor" class="hidden flex-1 flex flex-col min-h-[520px]">' +
        '<div class="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">' +
          '<span id="editor-char-stats" class="font-mono text-slate-500">0 karakter • 0 kata</span>' +
          '<div class="flex items-center gap-1.5">' +
            '<button type="button" onclick="cleanCurrentDraftFormatting()" class="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium">Rapikan Spasi</button>' +
            '<button type="button" onclick="copyCurrentDraftToClipboard()" class="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium">Salin Teks</button>' +
            '<button type="button" onclick="clearCurrentStageDraft()" class="px-2 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium">Kosongkan</button>' +
          '</div>' +
        '</div>' +
        '<textarea id="doc-raw-editor" spellcheck="false" placeholder="Hasil generasi AI akan tampil di sini. Anda juga dapat menempel atau menyunting naskah Markdown secara langsung..." ' +
          'class="flex-1 w-full p-4 text-xs text-slate-900 bg-white focus:outline-none resize-none min-h-[480px]"></textarea>' +
      '</div>' +

      '<!-- PANE 3: RINGKASAN & CEK MUTU -->' +
      '<div id="studio-pane-summary" class="hidden flex-1 p-4 space-y-4 overflow-y-auto"></div>' +

      '<!-- PANE 4: PUSAT UNDUH PARSIAL & PAKET (.ZIP) -->' +
      '<div id="studio-pane-export" class="hidden flex-1 p-4 space-y-4 overflow-y-auto"></div>';

    // Listener input editor di-debounce 450 ms agar mengetik dokumen panjang tetap mulus 0ms lag
    const editor = U.$('doc-raw-editor');
    if (editor) {
      editor.addEventListener('input', function () {
        if (state.isGenerating) return;
        state.stageDrafts[state.currentStageId] = editor.value;
        if (editorInputDebounce) clearTimeout(editorInputDebounce);
        editorInputDebounce = setTimeout(function () {
          updateEditorMetaStats(editor.value);
          renderPipelineStepper();
        }, 450);
      });
    }

    if (!['preview', 'editor', 'summary', 'export'].includes(state.studioRightTab)) {
      state.studioRightTab = 'preview';
    }
    studioShellMounted = true;
  }

  function setStudioRightTab(tabName) {
    const rawEd = U.$('doc-raw-editor');
    if (rawEd && state.studioRightTab === 'editor' && !state.isGenerating) {
      state.stageDrafts[state.currentStageId] = rawEd.value;
    }
    previewRenderToken++;
    state.studioRightTab = ['preview', 'editor', 'summary', 'export'].includes(tabName) ? tabName : 'preview';
    renderDesignStudioPanel();
  }

  function updateEditorMetaStats(text) {
    const t = String(text || '');
    const words = t.trim() ? t.trim().split(/\s+/).length : 0;
    U.setText('editor-char-stats', t.length.toLocaleString('id-ID') + ' karakter • ' + words.toLocaleString('id-ID') + ' kata');
  }

  function renderDesignStudioPanel() {
    if (!studioShellMounted || !U.$('studio-pane-preview')) {
      mountDesignStudioShell();
    }
    const stageId = state.currentStageId;
    const rawText = state.stageDrafts[stageId] || '';

    document.querySelectorAll('.studio-tab-btn').forEach(function (btn) {
      const isAct = btn.getAttribute('data-studio-tab') === state.studioRightTab;
      btn.className = 'studio-tab-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ' + (
        isAct
          ? 'bg-indigo-600 text-white shadow-xs'
          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
      );
    });

    ['preview', 'editor', 'summary', 'export'].forEach(function (k) {
      const pane = U.$('studio-pane-' + k);
      if (pane) pane.classList.toggle('hidden', state.studioRightTab !== k);
    });

    const specs = (AG.exporterCore && AG.exporterCore.detectDocumentExportSpecs)
      ? AG.exporterCore.detectDocumentExportSpecs(stageId, rawText)
      : { sizeKey: 'A4', orientation: 'portrait', reason: 'Portrait Standar' };
    U.setText('studio-layout-badge', specs.sizeKey + ' • ' + specs.reason);

    const imgBtn = U.$('btn-render-ai-images');
    if (imgBtn) {
      if (!state.isGenerating && rawText && AG.visualEngine && AG.visualEngine.inspectVisualElementsInMarkdown) {
        const vis = AG.visualEngine.inspectVisualElementsInMarkdown(rawText);
        const pending = Math.max(0, vis.imagePrompts - vis.cachedImages);
        if (vis.imagePrompts > 0) {
          imgBtn.classList.remove('hidden');
          imgBtn.textContent = pending > 0
            ? ('✨ Render ' + pending + ' Ilustrasi AI')
            : ('✓ ' + vis.cachedImages + ' Ilustrasi Siap');
        } else {
          imgBtn.classList.add('hidden');
        }
      } else {
        imgBtn.classList.add('hidden');
      }
    }

    if (state.studioRightTab === 'editor') {
      const rawEd = U.$('doc-raw-editor');
      if (rawEd && rawEd.value !== rawText) {
        rawEd.value = rawText;
      }
      updateEditorMetaStats(rawText);
    } else if (state.studioRightTab === 'preview') {
      if (state.isGenerating) {
        renderLightweightStreamingView(U.$('studio-pane-preview'));
      } else {
        renderVisualPreviewAsync(stageId, rawText);
      }
    } else if (state.studioRightTab === 'summary') {
      renderSummaryAndQualityPane(stageId, rawText);
    } else if (state.studioRightTab === 'export') {
      renderExportCenterPane();
    }
  }

  // ---------------------- 11. PRATINJAU VISUAL PER-UNIT (ANTI-FREEZE LIVE PREVIEW) ----------------------
  /**
   * Memecah dokumen panjang (seperti Kompilasi Modul Ajar 1 Tahun, Kompilasi LKPD Multi-Pertemuan,
   * atau ASAS Sem 1 & 2) berdasarkan heading H2 utama agar Live Visual Preview cukup merender 1 unit aktif saja.
   */
  function splitMarkdownIntoPreviewSections(stageId, rawMd) {
    const clean = (AG.exporterCore && AG.exporterCore.cleanAiMarkdownOutput)
      ? AG.exporterCore.cleanAiMarkdownOutput(rawMd)
      : String(rawMd || '').trim();

    if (!clean || stageId === 'promes') return [];

    const lines = clean.split(/\r?\n/);
    const splitPoints = [];
    let inFence = false;

    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i].trim();
      if (ln.startsWith(FENCE)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      if (/^##\s+/.test(ln)) {
        const title = ln.replace(/^##\s+/, '').replace(/\*\*/g, '').trim();
        if (stageId === 'modul') {
          if (/^(?:MODUL\s+AJAR|UNIT\s+\d|BAB\s+\d|TP\s+\d)/i.test(title)) {
            splitPoints.push({ lineIdx: i, title: title });
          }
        } else if (stageId === 'lkpd') {
          if (/^(?:LKPD\b|LEMBAR\s+KERJA|PERTEMUAN\s+\d|UNIT\s+\d)/i.test(title)) {
            splitPoints.push({ lineIdx: i, title: title });
          }
        } else if (clean.length > 16000) {
          splitPoints.push({ lineIdx: i, title: title });
        }
      }
    }

    if (splitPoints.length < 2) return [];

    const sections = [];
    for (let s = 0; s < splitPoints.length; s++) {
      const startLine = splitPoints[s].lineIdx;
      const endLine = (s + 1 < splitPoints.length) ? splitPoints[s + 1].lineIdx : lines.length;
      sections.push({
        index: s,
        title: splitPoints[s].title.slice(0, 72),
        markdown: lines.slice(startLine, endLine).join('\n').trim()
      });
    }
    return sections;
  }

  function setPreviewSectionIndex(val) {
    previewSectionIndex = Number(val);
    previewRenderToken++;
    renderVisualPreviewAsync(state.currentStageId, state.stageDrafts[state.currentStageId] || '');
  }

  function stepPreviewSection(delta) {
    const sections = splitMarkdownIntoPreviewSections(state.currentStageId, state.stageDrafts[state.currentStageId] || '');
    if (!sections.length) return;
    const cur = previewSectionIndex < 0 ? 0 : previewSectionIndex;
    const next = Math.max(0, Math.min(sections.length - 1, cur + Number(delta || 0)));
    setPreviewSectionIndex(next);
  }

  function buildPreviewKopHtml() {
    const s = (state.DB && state.DB.school) || {};
    const rawInst = String(s.instansi || 'DINAS PENDIDIKAN');
    let b1 = rawInst.trim();
    let b2 = String(s.instansiCabang || '').trim();
    if (rawInst.indexOf('\n') !== -1) {
      const p = rawInst.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
      b1 = p[0] || b1;
      if (p.length > 1) b2 = p.slice(1).join(' ');
    }
    const px = Math.min(76, Math.max(46, Number(s.logoSize || 64)));
    return (
      '<div class="border-b-[3px] border-double border-slate-900 pb-3 mb-4 flex items-center justify-between gap-3">' +
        (s.logoDinas ? '<img src="' + s.logoDinas + '" alt="Logo Dinas" style="width:' + px + 'px;height:' + px + 'px;" class="object-contain shrink-0" />' : '') +
        '<div class="flex-1 text-center leading-snug min-w-0">' +
          '<div class="text-[11px] font-bold uppercase text-slate-700 tracking-wide">' + U.escapeHtml(b1) + '</div>' +
          (b2 ? '<div class="text-[11px] font-bold uppercase text-slate-700 tracking-wide">' + U.escapeHtml(b2) + '</div>' : '') +
          '<div class="text-base font-extrabold uppercase text-slate-950 mt-0.5">' + U.escapeHtml(s.name || 'NAMA SEKOLAH') + '</div>' +
          '<div class="text-[11px] text-slate-600">' + U.escapeHtml((s.address || '-') + (s.npsn ? (' • NPSN: ' + s.npsn) : '')) + '</div>' +
        '</div>' +
        (s.logoSekolah ? '<img src="' + s.logoSekolah + '" alt="Logo Sekolah" style="width:' + px + 'px;height:' + px + 'px;" class="object-contain shrink-0" />' : '') +
      '</div>'
    );
  }

  function buildPreviewIdentityHtml() {
    const s = (state.DB && state.DB.school) || {};
    const reg = (state.DB && state.DB.regulation) || {};
    const ctx = getActiveContext();
    const user = state.currentUser || {};
    const cal = (AG.master && AG.master.computeCalendarStats)
      ? AG.master.computeCalendarStats()
      : { academicYear: s.year || '2026/2027', jpPerWeek: 4, meetPerWeek: 2, jpMinutes: 40, s1: { jp: 0 }, s2: { jp: 0 } };
    const yr = cal.academicYear || s.year || '2026/2027';

    return (
      '<table class="w-full text-[11px] border-collapse border border-slate-300 mb-4">' +
        '<tbody>' +
          '<tr>' +
            '<td class="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold w-[18%]">Satuan Pendidikan</td>' +
            '<td class="border border-slate-300 px-2.5 py-1.5 w-[32%]">' + U.escapeHtml(s.name || '-') + '</td>' +
            '<td class="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold w-[18%]">Tahun Ajaran</td>' +
            '<td class="border border-slate-300 px-2.5 py-1.5 w-[32%]">' + U.escapeHtml(yr + ' • ' + (reg.skUtama || 'BKPDM 020/2026')) + '</td>' +
          '</tr>' +
          '<tr>' +
            '<td class="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Mata Pelajaran</td>' +
            '<td class="border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900">' + U.escapeHtml(ctx.mapel) + '</td>' +
            '<td class="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Jenjang / Kls / Fase</td>' +
            '<td class="border border-slate-300 px-2.5 py-1.5">' + U.escapeHtml(ctx.jenjang + ' / Kelas ' + ctx.kelas + ' / Fase ' + ctx.fase) + '</td>' +
          '</tr>' +
          '<tr>' +
            '<td class="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Guru Pengampu</td>' +
            '<td class="border border-slate-300 px-2.5 py-1.5">' + U.escapeHtml(user.name || '-') + '</td>' +
            '<td class="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Alokasi Kalender</td>' +
            '<td class="border border-slate-300 px-2.5 py-1.5 font-mono">' + U.escapeHtml(cal.jpPerWeek + ' JP/mgg (' + cal.meetPerWeek + ' pert × ' + cal.jpMinutes + '\') • S1:' + cal.s1.jp + ' | S2:' + cal.s2.jp + ' JP') + '</td>' +
          '</tr>' +
        '</tbody>' +
      '</table>'
    );
  }

  function buildPreviewTtdHtml() {
    const s = (state.DB && state.DB.school) || {};
    const user = state.currentUser || {};
    const cal = (AG.master && AG.master.computeCalendarStats) ? AG.master.computeCalendarStats() : {};
    const yr = cal.academicYear || s.year || '2026/2027';

    return (
      '<div class="grid grid-cols-2 gap-8 mt-8 pt-4 text-xs text-slate-900">' +
        '<div>' +
          '<div>Mengetahui,</div>' +
          '<div class="font-bold mb-14">Kepala Sekolah</div>' +
          '<div class="font-bold underline">' + U.escapeHtml(s.kepsek || '-') + '</div>' +
          '<div class="text-[11px] font-mono text-slate-600">NIP. ' + U.escapeHtml(s.kepsekNip || '-') + '</div>' +
        '</div>' +
        '<div>' +
          '<div>' + U.escapeHtml((s.city || 'Kota') + ', Tahun Ajaran ' + yr) + '</div>' +
          '<div class="font-bold mb-14">Guru Mata Pelajaran</div>' +
          '<div class="font-bold underline">' + U.escapeHtml(user.name || '-') + '</div>' +
          '<div class="text-[11px] font-mono text-slate-600">NIP. ' + U.escapeHtml(user.nip || '-') + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderInlineRunsToHtml(text) {
    const runs = (AG.exporterCore && AG.exporterCore.parseInlineRuns)
      ? AG.exporterCore.parseInlineRuns(text)
      : [{ text: String(text || '') }];
    return runs.map(function (r) {
      const safe = U.escapeHtml(r.text || '').replace(/\n/g, '<br>');
      if (r.code) return '<code class="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">' + safe + '</code>';
      if (r.math) return '<span class="font-serif italic text-slate-950 bg-teal-50/70 px-1 rounded">' + safe + '</span>';
      if (r.bold && r.italic) return '<strong><em>' + safe + '</em></strong>';
      if (r.bold) return '<strong class="font-semibold text-slate-950">' + safe + '</strong>';
      if (r.italic) return '<em>' + safe + '</em>';
      return safe;
    }).join('');
  }

  function buildPromesPreviewHtml(rawMd) {
    if (!AG.exporterCore || typeof AG.exporterCore.buildPromesModelFromMarkdown !== 'function') {
      return '<div class="text-xs text-slate-500">Modul parser PROMES belum dimuat.</div>';
    }
    const pm = AG.exporterCore.buildPromesModelFromMarkdown(rawMd);
    const C = AG.exporterCore.PROMES_COLORS;

    function buildHalfTable(title, months, alloc) {
      const st = alloc.stats;
      const headMonths = (months || []).map(function (m, idx) {
        const bg = idx % 2 === 0 ? '#' + C.monthEven.hex : '#' + C.monthOdd.hex;
        const lbl = String(m.month || '').toUpperCase().replace(/\s+\d{4}$/, '');
        return '<th colspan="5" style="background:' + bg + ';color:#fff;" class="border border-slate-500 px-1 py-1 text-center text-[10px]">' + U.escapeHtml(lbl) + '</th>';
      }).join('');

      let weekNums = '';
      for (let m = 0; m < (months || []).length; m++) {
        for (let w = 1; w <= 5; w++) {
          weekNums += '<th class="border border-slate-400 bg-slate-100 text-slate-800 text-[9px] py-0.5 text-center w-5">' + w + '</th>';
        }
      }

      const bodyRows = (alloc.items || []).map(function (it, idx) {
        const weekCells = alloc.slots.map(function (sl, sIdx) {
          const jpHere = it.weekAlloc[sIdx] || 0;
          if (sl.status === 'EF') {
            if (jpHere > 0) {
              const bg = it.colorAlt ? '#' + C.efCellB.hex : '#' + C.efCellA.hex;
              return '<td style="background:' + bg + ';color:#052e16;" class="border border-slate-400 text-center font-mono font-bold text-[10px]">' + jpHere + '</td>';
            }
            return '<td class="border border-slate-300 text-center text-slate-300 text-[10px]">·</td>';
          }
          const stMeta = C.status[sl.status] || C.status.LB;
          return '<td style="background:#' + stMeta.hex + ';color:#' + stMeta.textHex + ';" class="border border-slate-400 text-center font-mono font-bold text-[9px]">' + (idx === 0 ? stMeta.short : '') + '</td>';
        }).join('');

        return '<tr>' +
          '<td class="border border-slate-400 px-1 py-1 text-center font-mono text-[10px]">' + (idx + 1) + '</td>' +
          '<td class="border border-slate-400 px-1.5 py-1 text-center font-mono font-bold text-[10px] whitespace-nowrap">' + U.escapeHtml(it.kode) + '</td>' +
          '<td class="border border-slate-400 px-2 py-1 text-[10px] min-w-[180px]"><div class="font-semibold text-slate-900">' + U.escapeHtml(it.materi) + '</div>' +
            (it.tp && it.tp !== it.materi ? '<div class="text-[9px] text-slate-500 mt-0.5">' + U.escapeHtml(it.tp) + '</div>' : '') + '</td>' +
          '<td class="border border-slate-400 px-1 py-1 text-center font-mono text-[9px] whitespace-nowrap">' + it.pertemuan + '<br>' + U.escapeHtml(it.pertRange) + '</td>' +
          '<td class="border border-slate-400 px-1 py-1 text-center font-mono text-[9px] whitespace-nowrap">' + U.escapeHtml(it.jpPerPertLabel) + '</td>' +
          '<td class="border border-slate-400 px-1 py-1 text-center font-mono font-bold text-[10px]">' + it.jp + '</td>' +
          weekCells +
        '</tr>';
      }).join('');

      return (
        '<div class="mb-5">' +
          '<h3 class="text-xs font-bold text-slate-900 border-l-4 border-indigo-800 pl-2.5 py-1 bg-indigo-50/70 mb-2">' + U.escapeHtml(title) + '</h3>' +
          '<div class="overflow-x-auto border border-slate-400 rounded">' +
            '<table class="w-full border-collapse text-[10px]">' +
              '<thead>' +
                '<tr>' +
                  '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1 py-1">No</th>' +
                  '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1.5 py-1">Kode</th>' +
                  '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-2 py-1">Tujuan Pembelajaran / Materi Pokok</th>' +
                  '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1 py-1">Pert.</th>' +
                  '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1 py-1">JP/P</th>' +
                  '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1 py-1">JP</th>' +
                  headMonths +
                '</tr>' +
                '<tr>' + weekNums + '</tr>' +
              '</thead>' +
              '<tbody>' + bodyRows + '</tbody>' +
            '</table>' +
          '</div>' +
          '<div class="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">' +
            '<span class="promes-chip promes-chip-ef">EF: ' + st.efWeeks + ' mgg (' + st.totalSemJp + ' JP)</span>' +
            '<span class="promes-chip promes-chip-sts">STS: ' + st.stsWeeks + '</span>' +
            '<span class="promes-chip promes-chip-asas">ASAS: ' + st.asasWeeks + '</span>' +
            '<span class="promes-chip promes-chip-lb">LB: ' + st.lbWeeks + '</span>' +
            '<span class="promes-chip promes-chip-kg">KG: ' + st.kgWeeks + '</span>' +
          '</div>' +
        '</div>'
      );
    }

    return (
      '<h1 class="text-center font-extrabold text-sm uppercase border-b-2 border-slate-900 pb-1.5 mb-3">PROGRAM SEMESTER (PROMES)</h1>' +
      buildHalfTable('A. SEMESTER 1 (GANJIL)', pm.sem1Months, pm.alloc1) +
      buildHalfTable('B. SEMESTER 2 (GENAP)', pm.sem2Months, pm.alloc2)
    );
  }

  function renderBlocksToPreviewHtml(blocks) {
    let figureNo = 0;
    previewImageSpecsCache = [];

    return (blocks || []).map(function (b) {
      if (b.type === 'heading') {
        const clean = AG.exporterCore ? AG.exporterCore.stripMarkdownInline(b.text) : b.text;
        if (b.level === 1) {
          return '<h1 class="text-center font-extrabold text-sm uppercase tracking-wide text-slate-950 border-b-2 border-slate-900 pb-1.5 mb-3 mt-1">' + U.escapeHtml(clean) + '</h1>';
        }
        if (b.level === 2) {
          return '<h2 class="text-xs font-extrabold text-slate-950 border-l-4 border-indigo-800 bg-indigo-50/80 px-2.5 py-1.5 rounded-r mt-4 mb-2">' + U.escapeHtml(clean) + '</h2>';
        }
        if (b.level === 3) {
          return '<h3 class="text-xs font-bold text-indigo-900 border-b border-slate-200 pb-1 mt-3.5 mb-1.5">' + U.escapeHtml(clean) + '</h3>';
        }
        return '<h4 class="text-xs font-bold text-slate-800 mt-2.5 mb-1">' + U.escapeHtml(clean) + '</h4>';
      }

      if (b.type === 'paragraph') {
        return '<p class="text-xs text-slate-800 leading-relaxed mb-2">' + renderInlineRunsToHtml(b.text) + '</p>';
      }

      if (b.type === 'blockquote') {
        const qm = b.meta || (AG.visualEngine && AG.visualEngine.classifyBlockquote ? AG.visualEngine.classifyBlockquote(b.text) : null) || {
          label: '', fillHex: 'F8FAFC', accentHex: '1E3A8A', italic: false
        };
        return '<div style="background:#' + (qm.fillHex || 'F8FAFC') + ';border-left:4px solid #' + (qm.accentHex || '1E3A8A') + ';" class="border border-slate-200 rounded-r-lg p-3 my-2.5 text-xs text-slate-800 space-y-1">' +
          (qm.label ? '<div style="color:#' + (qm.accentHex || '1E3A8A') + ';" class="text-[10px] font-extrabold uppercase tracking-wide">' + U.escapeHtml(qm.label) + '</div>' : '') +
          '<div class="leading-relaxed ' + (qm.italic ? 'italic' : '') + '">' + renderInlineRunsToHtml(b.text) + '</div>' +
        '</div>';
      }

      if (b.type === 'math-block') {
        if (b.renderedAsset && b.renderedAsset.dataUrl) {
          return '<div class="my-2.5 py-2 px-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-center overflow-x-auto">' +
            '<img src="' + b.renderedAsset.dataUrl + '" alt="Formula" style="max-height:140px;" class="object-contain" />' +
          '</div>';
        }
        const readable = AG.exporterCore ? AG.exporterCore.formatLatexReadable(b.tex) : b.tex;
        return '<div class="my-2.5 py-2 px-3 rounded-lg bg-slate-50 border border-slate-200 text-center font-serif italic text-sm text-slate-900">' + U.escapeHtml(readable) + '</div>';
      }

      if (b.type === 'chart' || b.type === 'svg-diagram' || b.type === 'image-prompt') {
        figureNo++;
        const kindLabel = b.type === 'chart' ? 'Grafik' : (b.type === 'svg-diagram' ? 'Diagram' : 'Gambar');
        const cap = String(b.caption || (b.renderedAsset && b.renderedAsset.caption) || '').trim();
        const fullCap = kindLabel + ' ' + figureNo + (cap ? ('. ' + cap) : '');

        let actionBtnHtml = '';
        if (b.type === 'image-prompt' && (!b.renderedAsset || b.renderedAsset.kind === 'ai-image-placeholder')) {
          const imgIdx = previewImageSpecsCache.push(b.promptText) - 1;
          actionBtnHtml =
            '<div class="mt-2 text-center">' +
              '<button type="button" onclick="renderSingleAiImageFromPreview(' + imgIdx + ')" ' +
                'class="px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold transition-colors">' +
                '✨ Generate Foto Ilustrasi AI Nyata' +
              '</button>' +
            '</div>';
        }

        if (b.renderedAsset && b.renderedAsset.dataUrl) {
          return '<figure class="my-3 p-2.5 rounded-xl border border-slate-200 bg-white text-center">' +
            '<img src="' + b.renderedAsset.dataUrl + '" alt="' + U.escapeHtml(fullCap) + '" class="mx-auto max-h-[320px] max-w-full object-contain rounded" />' +
            '<figcaption class="text-[11px] italic text-slate-600 mt-1.5">' + U.escapeHtml(fullCap) + '</figcaption>' +
            actionBtnHtml +
          '</figure>';
        }
        return '<div class="my-2.5 p-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-center text-[11px] italic text-slate-500">' +
          U.escapeHtml(fullCap + (b.renderError ? (' (' + b.renderError + ')') : '')) +
          actionBtnHtml +
        '</div>';
      }

      if (b.type === 'list') {
        const tag = b.ordered ? 'ol' : 'ul';
        const listCls = b.ordered ? 'list-decimal' : 'list-disc';
        return '<' + tag + ' class="' + listCls + ' pl-5 space-y-1 my-2 text-xs text-slate-800 leading-relaxed">' +
          (b.items || []).map(function (it) { return '<li>' + renderInlineRunsToHtml(it) + '</li>'; }).join('') +
        '</' + tag + '>';
      }

      if (b.type === 'table') {
        const ths = (b.headers || []).map(function (h) {
          const isCtr = AG.exporterCore && AG.exporterCore.isCenterColumnHeader(h);
          return '<th class="border border-slate-300 bg-slate-100 px-2 py-1.5 font-bold text-slate-900 ' + (isCtr ? 'text-center' : 'text-left') + '">' +
            U.escapeHtml(AG.exporterCore ? AG.exporterCore.stripMarkdownInline(h) : h) + '</th>';
        }).join('');
        const trs = (b.rows || []).map(function (r, rIdx) {
          return '<tr class="' + (rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white') + '">' +
            (r || []).map(function (cell, cIdx) {
              const isCtr = AG.exporterCore && AG.exporterCore.isCenterColumnHeader(b.headers[cIdx]);
              return '<td class="border border-slate-300 px-2 py-1.5 align-top leading-relaxed ' + (isCtr ? 'text-center' : 'text-left') + '">' +
                renderInlineRunsToHtml(cell) + '</td>';
            }).join('') +
          '</tr>';
        }).join('');
        return '<div class="overflow-x-auto my-2.5"><table class="w-full border-collapse border border-slate-300 text-[11px]"><thead><tr>' + ths + '</tr></thead><tbody>' + trs + '</tbody></table></div>';
      }

      if (b.type === 'code') {
        return '<pre class="my-2.5 p-3 rounded-lg bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-800 overflow-x-auto">' + U.escapeHtml(b.text || '') + '</pre>';
      }

      if (b.type === 'hr') {
        return '<hr class="my-3 border-slate-300" />';
      }

      return '';
    }).join('');
  }

  /**
   * Merender Pratinjau Visual secara asinkron, bertahap, per-unit (untuk dokumen panjang),
   * dan langsung membatalkan proses lama (shouldAbort) agar browser tidak pernah macet.
   */
  async function renderVisualPreviewAsync(stageId, rawMd) {
    const pane = U.$('studio-pane-preview');
    if (!pane) return;

    const myToken = ++previewRenderToken;
    const text = String(rawMd || '').trim();

    if (!text) {
      const st = getStageById(stageId);
      pane.innerHTML =
        '<div class="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2.5">' +
          '<div class="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center font-bold text-base">' + st.step + '</div>' +
          '<div class="text-sm font-bold text-slate-800">' + U.escapeHtml(st.title) + ' Belum Dibuat</div>' +
          '<p class="text-xs text-slate-500 max-w-md leading-relaxed">Klik tombol <strong>Generate dengan Multi-AI</strong> di panel kiri (atau jalankan <strong>Parallel Auto-Chain 9 Tahap</strong>) untuk menyusun dokumen otomatis lengkap dengan pratinjau visual.</p>' +
        '</div>';
      return;
    }

    if (previewLastStageId !== stageId) {
      previewSectionIndex = 0;
      previewLastStageId = stageId;
    }

    const showKop = U.$('toggle-kop-surat') ? U.$('toggle-kop-surat').checked : true;
    const sections = splitMarkdownIntoPreviewSections(stageId, text);
    let navBarHtml = '';
    let markdownSlice = text;

    if (sections.length >= 2) {
      if (previewSectionIndex >= sections.length) previewSectionIndex = 0;
      const isAll = previewSectionIndex === -1;
      if (!isAll) {
        markdownSlice = sections[previewSectionIndex].markdown;
      }

      const optsHtml = sections.map(function (sec, idx) {
        return '<option value="' + idx + '" ' + (previewSectionIndex === idx ? 'selected' : '') + '>' +
          (idx + 1) + '. ' + U.escapeHtml(sec.title) + '</option>';
      }).join('') +
        '<option value="-1" ' + (isAll ? 'selected' : '') + '>Tampilkan Semua (' + sections.length + ' Bagian — Berat)</option>';

      navBarHtml =
        '<div class="sticky top-0 z-10 px-3.5 py-2 bg-indigo-50 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs">' +
          '<div class="flex items-center gap-1.5 min-w-0 flex-1">' +
            '<span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-indigo-600 text-white shrink-0">Mode Ringan</span>' +
            '<button type="button" onclick="stepPreviewSection(-1)" ' + (isAll || previewSectionIndex <= 0 ? 'disabled' : '') + ' class="px-2 py-1 rounded border border-indigo-200 bg-white hover:bg-indigo-100 disabled:opacity-40 font-bold">◀</button>' +
            '<select onchange="setPreviewSectionIndex(this.value)" class="flex-1 min-w-0 max-w-md px-2 py-1 rounded border border-indigo-300 bg-white text-xs font-semibold text-slate-800">' + optsHtml + '</select>' +
            '<button type="button" onclick="stepPreviewSection(1)" ' + (isAll || previewSectionIndex >= sections.length - 1 ? 'disabled' : '') + ' class="px-2 py-1 rounded border border-indigo-200 bg-white hover:bg-indigo-100 disabled:opacity-40 font-bold">▶</button>' +
          '</div>' +
          '<span class="text-[10px] font-mono text-indigo-800 shrink-0">' +
            (isAll ? ('Semua ' + sections.length + ' bagian') : ('Bagian ' + (previewSectionIndex + 1) + ' / ' + sections.length + ' (Ekspor DOCX/PDF tetap utuh 100%)')) +
          '</span>' +
        '</div>';
    }

    if (stageId === 'promes') {
      pane.innerHTML =
        '<div class="p-3 sm:p-5">' +
          '<div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-7 max-w-[1120px] mx-auto">' +
            (showKop ? buildPreviewKopHtml() : '') +
            buildPreviewIdentityHtml() +
            buildPromesPreviewHtml(text) +
            (showKop ? buildPreviewTtdHtml() : '') +
          '</div>' +
        '</div>';
      return;
    }

    pane.innerHTML =
      navBarHtml +
      '<div class="p-6 flex items-center justify-center">' +
        '<div class="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs text-xs text-slate-700">' +
          '<span class="w-3.5 h-3.5 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></span>' +
          '<span id="preview-render-progress-txt">Menyiapkan pratinjau dokumen &amp; elemen visual...</span>' +
        '</div>' +
      '</div>';

    await U.delayMs(16);
    if (myToken !== previewRenderToken || state.isGenerating) return;

    const blocks = (AG.exporterCore && AG.exporterCore.parseMarkdownToBlocks)
      ? AG.exporterCore.parseMarkdownToBlocks(markdownSlice)
      : [{ type: 'paragraph', text: markdownSlice }];

    if (AG.visualEngine && typeof AG.visualEngine.preRenderBlocksForExport === 'function') {
      await AG.visualEngine.preRenderBlocksForExport(blocks, {
        autoGenerateMissingImages: false,
        maxVisualBlocks: previewSectionIndex === -1 ? 28 : 40,
        shouldAbort: function () {
          return myToken !== previewRenderToken || state.isGenerating;
        },
        onProgress: function (done, total, kind) {
          const pTxt = U.$('preview-render-progress-txt');
          if (pTxt && total > 0) {
            pTxt.textContent = 'Merender elemen visual ' + (done + 1) + ' / ' + total + ' (' + kind + ')...';
          }
        }
      });
    }

    if (myToken !== previewRenderToken || state.isGenerating) return;

    const st = getStageById(stageId);
    const hasTopH1 = blocks.length > 0 && blocks[0].type === 'heading' && blocks[0].level === 1;
    let bodyHtml = '';
    if (hasTopH1) {
      bodyHtml = renderBlocksToPreviewHtml([blocks[0]]) +
        buildPreviewIdentityHtml() +
        renderBlocksToPreviewHtml(blocks.slice(1));
    } else {
      bodyHtml = '<h1 class="text-center font-extrabold text-sm uppercase tracking-wide text-slate-950 border-b-2 border-slate-900 pb-1.5 mb-3 mt-1">' +
        U.escapeHtml(st.title) + '</h1>' +
        buildPreviewIdentityHtml() +
        renderBlocksToPreviewHtml(blocks);
    }

    pane.innerHTML =
      navBarHtml +
      '<div class="p-3 sm:p-5">' +
        '<div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-8 max-w-[920px] mx-auto">' +
          (showKop ? buildPreviewKopHtml() : '') +
          bodyHtml +
          (showKop ? buildPreviewTtdHtml() : '') +
        '</div>' +
      '</div>';
  }

  async function renderSingleAiImageFromPreview(imgIdx) {
    const rawSpec = previewImageSpecsCache[imgIdx];
    if (!rawSpec || !AG.visualEngine) return;
    U.showToast('Menghasilkan ilustrasi edukatif AI (maks 18 dtk)...', 'info');
    try {
      await AG.visualEngine.generateAiIllustration(rawSpec);
      U.showToast('Ilustrasi AI berhasil dibuat & disimpan ke cache!', 'success');
      renderDesignStudioPanel();
    } catch (err) {
      U.showToast('Gagal membuat ilustrasi AI: ' + ((err && err.message) || err), 'error');
    }
  }

  async function renderAllAiImagesCurrentStage() {
    const text = state.stageDrafts[state.currentStageId] || '';
    if (!text.trim() || !AG.visualEngine) {
      U.showToast('Dokumen masih kosong.', 'warning');
      return;
    }
    const btn = U.$('btn-render-ai-images');
    if (btn) btn.disabled = true;
    U.showToast('Memulai render seluruh ilustrasi AI pada tahap ini...', 'info');
    try {
      const res = await AG.visualEngine.renderAllPendingAiImagesInMarkdown(text, function (cur, tot, lbl) {
        if (btn) btn.textContent = 'Merender ' + cur + '/' + tot + '...';
        logAiSafe('[Ilustrasi AI] ' + cur + '/' + tot + ': ' + lbl);
      });
      if (res.generated > 0) {
        U.showToast('Berhasil merender ' + res.generated + ' ilustrasi AI!', 'success');
      } else if (res.failed.length) {
        U.showToast('Gagal merender ilustrasi: ' + res.failed[0].error, 'error');
      } else {
        U.showToast('Seluruh ilustrasi AI di dokumen ini sudah siap di cache.', 'info');
      }
    } catch (err) {
      U.showToast('Gagal merender ilustrasi AI: ' + ((err && err.message) || err), 'error');
    } finally {
      if (btn) btn.disabled = false;
      renderDesignStudioPanel();
    }
  }

  // ---------------------- 12. PANE RINGKASAN & CEK MUTU ----------------------
  function renderSummaryAndQualityPane(stageId, rawText) {
    const pane = U.$('studio-pane-summary');
    if (!pane) return;
    const text = String(rawText || '').trim();
    const cal = (AG.master && AG.master.computeCalendarStats)
      ? AG.master.computeCalendarStats()
      : { academicYear: '2026/2027', s1: { efWeeks: 0, jp: 0, meetings: 0 }, s2: { efWeeks: 0, jp: 0, meetings: 0 } };
    const vis = (AG.visualEngine && AG.visualEngine.inspectVisualElementsInMarkdown)
      ? AG.visualEngine.inspectVisualElementsInMarkdown(text)
      : { charts: 0, svgDiagrams: 0, blockFormulas: 0, inlineFormulas: 0, imagePrompts: 0, cachedImages: 0 };

    const checks = [
      { label: 'Dokumen terisi substansi memadai (> 400 karakter)', ok: text.length > 400 },
      { label: 'Memuat struktur Heading (## / ###)', ok: /^#{1,3}\s+/m.test(text) },
      { label: 'Memuat Tabel terstruktur (Markdown GFM / PROMES)', ok: /\|.+\|\s*\r?\n\|\s*:?-{2,}/.test(text) || /promes-json/i.test(text) }
    ];

    if (stageId === 'modul') {
      checks.push(
        { label: 'Komponen B: Pemetaan Diferensiasi 3 Kelompok', ok: /diferensiasi|perlu bimbingan/i.test(text) },
        { label: 'Komponen C: 8 Dimensi Profil Lulusan & Deep Learning', ok: /profil lulusan|memahami|mengaplikasi|merefleksi/i.test(text) },
        { label: 'Komponen D: Sintaks Model Pembelajaran Operasional', ok: /fase\s*1|sintaks|kegiatan inti/i.test(text) },
        { label: 'Komponen E–H: Rubrik KKTP, Refleksi & Lampiran', ok: /rubrik|kktp|refleksi|glosarium/i.test(text) }
      );
    } else if (stageId === 'lkpd') {
      const lkpdHeadingCount = (text.match(/^##\s+LKPD\b/gim) || []).length;
      checks.push(
        { label: 'Jumlah LKPD Multi-Pertemuan (' + lkpdHeadingCount + ' LKPD terdeteksi)', ok: lkpdHeadingCount >= 2 || text.length > 2200 },
        { label: 'Memuat Kotak Stimulus Kontekstual Dunia Nyata', ok: /stimulus|pemantik/i.test(text) },
        { label: 'Memuat Tabel Kerja Isian Siswa & Tantangan HOTS/Diferensiasi', ok: /diferensiasi|level\s*1|tantangan\s*hots/i.test(text) },
        { label: 'Memuat Refleksi Diri Siswa & Rubrik Penilaian (1–4)', ok: /refleksi|rubrik/i.test(text) }
      );
    }

    const passed = checks.filter(function (c) { return c.ok; }).length;
    const scorePct = checks.length ? Math.round((passed / checks.length) * 100) : 0;

    pane.innerHTML =
      '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">' +
        '<div class="rounded-xl border border-slate-200 bg-slate-50 p-3">' +
          '<div class="text-[10px] font-bold uppercase text-slate-500">Skor Kelengkapan Struktur</div>' +
          '<div class="text-xl font-extrabold font-mono ' + (scorePct >= 80 ? 'text-emerald-700' : 'text-amber-600') + ' mt-0.5">' + scorePct + '%</div>' +
          '<div class="text-[11px] text-slate-500">' + passed + ' dari ' + checks.length + ' kriteria terpenuhi</div>' +
        '</div>' +
        '<div class="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">' +
          '<div class="text-[10px] font-bold uppercase text-indigo-700">Beban Kalender (TA ' + U.escapeHtml(cal.academicYear || '2026/2027') + ')</div>' +
          '<div class="text-sm font-bold font-mono text-indigo-950 mt-1">S1: ' + cal.s1.jp + ' JP • S2: ' + cal.s2.jp + ' JP</div>' +
          '<div class="text-[11px] text-indigo-700">Total ' + (cal.s1.meetings + cal.s2.meetings) + ' Pertemuan</div>' +
        '</div>' +
        '<div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">' +
          '<div class="text-[10px] font-bold uppercase text-emerald-700">Aset Visual &amp; Formula</div>' +
          '<div class="text-xs font-mono font-bold text-emerald-950 mt-1">' +
            (vis.blockFormulas + vis.inlineFormulas) + ' Rumus • ' + vis.charts + ' Grafik • ' + vis.svgDiagrams + ' SVG' +
          '</div>' +
          '<div class="text-[11px] text-emerald-800">Ilustrasi AI: ' + vis.cachedImages + '/' + vis.imagePrompts + ' ter-cache</div>' +
        '</div>' +
      '</div>' +
      '<div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">' +
        '<div class="text-xs font-bold text-slate-900">Checklist Mutu Dokumen (' + U.escapeHtml(getStageById(stageId).short) + ')</div>' +
        '<ul class="space-y-1.5 text-xs">' +
          checks.map(function (c) {
            return '<li class="flex items-center gap-2">' +
              '<span class="inline-flex w-4 h-4 rounded-full items-center justify-center text-[10px] font-bold ' +
              (c.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400') + '">' + (c.ok ? '✓' : '·') + '</span>' +
              '<span class="' + (c.ok ? 'text-slate-800' : 'text-slate-400') + '">' + U.escapeHtml(c.label) + '</span>' +
            '</li>';
          }).join('') +
        '</ul>' +
      '</div>';
  }

  // ---------------------- 13. PANE PUSAT UNDUH PARSIAL & PAKET (.ZIP) ----------------------
  function renderExportCenterPane() {
    const pane = U.$('studio-pane-export');
    if (!pane) return;
    const stages = getStages();
    const readyIds = stages.filter(function (st) {
      return Boolean(state.stageDrafts[st.id] && state.stageDrafts[st.id].trim());
    }).map(function (st) { return st.id; });

    if (zipSelectedStageIds.size === 0 && readyIds.length > 0) {
      readyIds.forEach(function (id) { zipSelectedStageIds.add(id); });
    }

    const rowsHtml = stages.map(function (st) {
      const hasContent = Boolean(state.stageDrafts[st.id] && state.stageDrafts[st.id].trim());
      const checked = hasContent && zipSelectedStageIds.has(st.id);
      return '<label class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ' +
        (hasContent ? 'border-slate-200 bg-white hover:bg-slate-50 cursor-pointer' : 'border-slate-100 bg-slate-50 opacity-55') + '">' +
        '<div class="flex items-center gap-2.5 min-w-0">' +
          '<input type="checkbox" ' + (checked ? 'checked' : '') + ' ' + (!hasContent ? 'disabled' : '') +
            ' onchange="toggleZipStageSelection(\'' + st.id + '\', this.checked)" class="rounded border-slate-300 text-indigo-600" />' +
          '<div class="min-w-0">' +
            '<div class="text-xs font-semibold text-slate-900 truncate">' + st.step + '. ' + U.escapeHtml(st.title) + '</div>' +
            '<div class="text-[10px] font-mono text-slate-500">' +
              (hasContent ? (state.stageDrafts[st.id].length.toLocaleString('id-ID') + ' karakter • Siap ekspor') : 'Belum dibuat') +
            '</div>' +
          '</div>' +
        '</div>' +
        (hasContent
          ? '<div class="flex items-center gap-1 shrink-0">' +
              '<button type="button" onclick="event.preventDefault(); exportStageByIdDirect(\'' + st.id + '\', \'docx\')" class="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-[10px] font-bold">DOCX</button>' +
              '<button type="button" onclick="event.preventDefault(); exportStageByIdDirect(\'' + st.id + '\', \'pdf\')" class="px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 text-[10px] font-bold">PDF</button>' +
            '</div>'
          : '') +
      '</label>';
    }).join('');

    pane.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">' +
        '<div>' +
          '<div class="text-xs font-bold text-slate-900">Pusat Unduh Parsial &amp; Paket Lengkap 9 Tahap (.ZIP)</div>' +
          '<div class="text-[11px] text-slate-500">Pilih tahap yang ingin dikemas dalam satu arsip .ZIP rapi berisi folder DOCX dan/atau PDF.</div>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-2">' +
          '<select id="studio-zip-format" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-medium">' +
            '<option value="both">DOCX + PDF (Lengkap)</option>' +
            '<option value="docx">Khusus MS Word (.docx)</option>' +
            '<option value="pdf">Khusus PDF Vektor (.pdf)</option>' +
          '</select>' +
          '<button type="button" onclick="selectAllZipStages(true)" class="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium">Pilih Semua</button>' +
          '<button type="button" onclick="exportSelectedZipBundle()" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold">Unduh Pilihan (.ZIP)</button>' +
        '</div>' +
      '</div>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 gap-2">' + rowsHtml + '</div>';
  }

  function toggleZipStageSelection(stageId, isChecked) {
    if (isChecked) zipSelectedStageIds.add(stageId);
    else zipSelectedStageIds.delete(stageId);
  }

  function selectAllZipStages(selectAll) {
    zipSelectedStageIds.clear();
    if (selectAll) {
      getStages().forEach(function (st) {
        if (state.stageDrafts[st.id] && state.stageDrafts[st.id].trim()) {
          zipSelectedStageIds.add(st.id);
        }
      });
    }
    renderExportCenterPane();
  }

  function exportSelectedZipBundle() {
    const fmt = U.$('studio-zip-format') ? U.$('studio-zip-format').value : 'both';
    const ids = Array.from(zipSelectedStageIds);
    if (!ids.length) {
      U.showToast('Centang minimal 1 tahap yang sudah berisi dokumen.', 'warning');
      return;
    }
    if (AG.exporter && typeof AG.exporter.exportStagesAsZip === 'function') {
      AG.exporter.exportStagesAsZip(ids, fmt);
    } else {
      U.showToast('Modul ekspor ZIP (js/06d-export-zip.js) belum dimuat.', 'error');
    }
  }

  function exportAllCompletedZipBundle() {
    const fmt = U.$('studio-zip-format') ? U.$('studio-zip-format').value : 'both';
    const ids = getStages()
      .filter(function (st) { return Boolean(state.stageDrafts[st.id] && state.stageDrafts[st.id].trim()); })
      .map(function (st) { return st.id; });
    if (AG.exporter && typeof AG.exporter.exportStagesAsZip === 'function') {
      AG.exporter.exportStagesAsZip(ids, fmt);
    }
  }

  function exportStageByIdDirect(stageId, format) {
    const md = state.stageDrafts[stageId] || '';
    if (!md.trim()) { U.showToast('Dokumen masih kosong.', 'warning'); return; }
    if (format === 'docx' && AG.exporter && AG.exporter.exportStageDocx) {
      AG.exporter.exportStageDocx(stageId, md);
    } else if (format === 'pdf' && AG.exporter && AG.exporter.exportStagePdf) {
      AG.exporter.exportStagePdf(stageId, md);
    }
  }

  function exportCurrentStageDocx() {
    const rawEd = U.$('doc-raw-editor');
    if (rawEd && state.studioRightTab === 'editor') state.stageDrafts[state.currentStageId] = rawEd.value;
    exportStageByIdDirect(state.currentStageId, 'docx');
  }

  function exportCurrentStagePdf() {
    const rawEd = U.$('doc-raw-editor');
    if (rawEd && state.studioRightTab === 'editor') state.stageDrafts[state.currentStageId] = rawEd.value;
    exportStageByIdDirect(state.currentStageId, 'pdf');
  }

  // ---------------------- 14. UTILITAS EDITOR CEPAT ----------------------
  function copyCurrentDraftToClipboard() {
    const text = state.stageDrafts[state.currentStageId] || '';
    if (!text.trim()) { U.showToast('Belum ada teks untuk disalin.', 'warning'); return; }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text)
        .then(function () { U.showToast('Teks Markdown disalin ke clipboard.', 'success'); })
        .catch(function () {
          if (U.copyTextFallback && U.copyTextFallback(text)) U.showToast('Teks disalin ke clipboard.', 'success');
        });
    } else if (U.copyTextFallback && U.copyTextFallback(text)) {
      U.showToast('Teks disalin ke clipboard.', 'success');
    }
  }

  function cleanCurrentDraftFormatting() {
    const id = state.currentStageId;
    const raw = (state.stageDrafts[id] || '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    state.stageDrafts[id] = raw;
    renderDesignStudioPanel();
    U.showToast('Spasi & baris kosong berlebih berhasil dirapikan.', 'info');
  }

  function clearCurrentStageDraft() {
    const st = getStageById(state.currentStageId);
    U.openConfirmModal('Kosongkan Draf ' + st.short + '?', 'Isi editor tahap ' + st.title + ' akan dibersihkan (arsip tersimpan tetap aman hingga Anda simpan ulang).', function () {
      state.stageDrafts[state.currentStageId] = '';
      previewSectionIndex = 0;
      renderPipelineStepper();
      renderStagePanel();
      renderDesignStudioPanel();
    });
  }

  // ---------------------- 15. TAB 2: ARSIP DOKUMEN SERVER ----------------------
  function populateArchiveStageFilter() {
    const sel = U.$('archive-stage-filter');
    if (!sel) return;
    const prev = sel.value || 'ALL';
    sel.innerHTML = '<option value="ALL">Semua Tahap</option>' +
      getStages().map(function (st) {
        return '<option value="' + st.id + '">' + st.step + '. ' + U.escapeHtml(st.short) + '</option>';
      }).join('');
    sel.value = prev;
  }

  function renderArchiveTable() {
    const tbody = U.$('archive-tbody');
    if (!tbody || !state.currentUser) return;
    const isAdmin = state.currentUser.role === 'admin';
    const q = (U.$('archive-search') ? U.$('archive-search').value : '').trim().toLowerCase();
    const stFilter = U.$('archive-stage-filter') ? U.$('archive-stage-filter').value : 'ALL';

    const list = (state.DB && Array.isArray(state.DB.documents) ? state.DB.documents : []).filter(function (d) {
      if (!d) return false;
      if (!isAdmin && d.teacherId && d.teacherId !== state.currentUser.id) return false;
      if (stFilter !== 'ALL' && d.stageId !== stFilter) return false;
      if (!q) return true;
      return String(d.mapel || '').toLowerCase().includes(q) ||
        String(d.stageTitle || '').toLowerCase().includes(q) ||
        String(d.teacherName || '').toLowerCase().includes(q) ||
        String(d.kelas || '').toLowerCase().includes(q);
    }).sort(function (a, b) {
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-8 text-center text-slate-400">Belum ada dokumen tersimpan yang cocok dengan filter.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(function (d) {
      const st = getStageById(d.stageId);
      return '<tr class="hover:bg-slate-50">' +
        '<td class="py-2.5 px-3"><span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold font-mono text-[11px]">' + st.step + '. ' + U.escapeHtml(st.short) + '</span></td>' +
        '<td class="py-2.5 px-3"><div class="font-semibold text-slate-900">' + U.escapeHtml(d.mapel || '-') + '</div><div class="text-[11px] text-slate-500">' + U.escapeHtml((d.jenjang || '-') + ' • Kls ' + (d.kelas || '-') + ' • Fase ' + (d.fase || '-')) + '</div></td>' +
        '<td class="py-2.5 px-3 text-slate-700">' + U.escapeHtml(d.teacherName || '-') + '</td>' +
        '<td class="py-2.5 px-3 font-mono text-[11px] text-slate-500">' + U.escapeHtml(U.formatDateTime(d.updatedAt)) + '</td>' +
        '<td class="py-2.5 px-3 text-right whitespace-nowrap space-x-2">' +
          '<button type="button" onclick="openArchiveDocument(\'' + d.id + '\')" class="text-indigo-600 hover:text-indigo-800 font-semibold">Buka</button>' +
          '<button type="button" onclick="exportArchiveDocx(\'' + d.id + '\')" class="text-blue-600 hover:text-blue-800 font-semibold">DOCX</button>' +
          '<button type="button" onclick="exportArchivePdf(\'' + d.id + '\')" class="text-rose-600 hover:text-rose-800 font-semibold">PDF</button>' +
          '<button type="button" onclick="deleteArchiveDocument(\'' + d.id + '\')" class="text-slate-400 hover:text-rose-700 font-medium">Hapus</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function openArchiveDocument(docId) {
    const doc = (state.DB.documents || []).find(function (d) { return d.id === docId; });
    if (!doc) return;
    U.setVal('ctx-jenjang', doc.jenjang || 'SMP');
    U.setVal('ctx-mapel', doc.mapel || 'Informatika');
    U.setVal('ctx-kelas', doc.kelas || 'VII');
    U.setVal('ctx-fase', doc.fase || 'D');

    state.stageDrafts = {};
    hydrateDraftsFromArchiveForContext();
    state.stageDrafts[doc.stageId] = doc.content;
    state.currentStageId = doc.stageId;
    state.studioRightTab = 'preview';
    previewSectionIndex = 0;

    if (AG.master && typeof AG.master.switchTab === 'function') {
      AG.master.switchTab('pipeline');
    }
    renderPipelineStepper();
    renderStagePanel();
    renderDesignStudioPanel();
    U.showToast('Dokumen ' + (doc.stageShort || doc.stageId).toUpperCase() + ' dibuka di Studio Desain.', 'info');
  }

  function exportArchiveDocx(docId) {
    const doc = (state.DB.documents || []).find(function (d) { return d.id === docId; });
    if (!doc || !AG.exporter || !AG.exporter.exportStageDocx) return;
    AG.exporter.exportStageDocx(doc.stageId, doc.content, {
      mapel: doc.mapel, jenjang: doc.jenjang, kelas: doc.kelas, fase: doc.fase, teacherName: doc.teacherName
    });
  }

  function exportArchivePdf(docId) {
    const doc = (state.DB.documents || []).find(function (d) { return d.id === docId; });
    if (!doc || !AG.exporter || !AG.exporter.exportStagePdf) return;
    AG.exporter.exportStagePdf(doc.stageId, doc.content, {
      mapel: doc.mapel, jenjang: doc.jenjang, kelas: doc.kelas, fase: doc.fase, teacherName: doc.teacherName
    });
  }

  function deleteArchiveDocument(docId) {
    U.openConfirmModal('Hapus Dokumen Arsip?', 'Dokumen ini akan dihapus permanen dari daftar arsip server. Lanjutkan?', function () {
      state.DB.documents = (state.DB.documents || []).filter(function (d) { return d.id !== docId; });
      S.saveLocalDB();
      if (AG.master && typeof AG.master.updateNavCounters === 'function') AG.master.updateNavCounters();
      renderArchiveTable();
      U.showToast('Dokumen arsip dihapus.', 'info');
    });
  }

  function downloadAllArchiveZip() {
    const fmt = U.$('archive-zip-format') ? U.$('archive-zip-format').value : 'both';
    if (AG.exporter && typeof AG.exporter.exportArchiveRecordsAsZip === 'function') {
      AG.exporter.exportArchiveRecordsAsZip(null, fmt);
    } else {
      U.showToast('Modul ekspor ZIP (js/06d-export-zip.js) belum dimuat.', 'error');
    }
  }

  // ---------------------- 16. EKSPOR NAMESPACE & HANDLER GLOBAL ----------------------
  AG.pipeline = {
    LEARNING_MODEL_SYNTAX: LEARNING_MODEL_SYNTAX,
    getActiveContext: getActiveContext,
    syncFaseFromJenjang: syncFaseFromJenjang,
    hydrateDraftsFromArchiveForContext: hydrateDraftsFromArchiveForContext,
    onContextChange: onContextChange,
    mountDesignStudioShell: mountDesignStudioShell,
    renderPipelineStepper: renderPipelineStepper,
    selectPipelineStage: selectPipelineStage,
    goToNextStage: goToNextStage,
    renderStagePanel: renderStagePanel,
    renderDesignStudioPanel: renderDesignStudioPanel,
    setStudioRightTab: setStudioRightTab,
    setPreviewSectionIndex: setPreviewSectionIndex,
    stepPreviewSection: stepPreviewSection,
    extractSyllabusUnitsForModul: extractSyllabusUnitsForModul,
    extractMeetingsForLkpd: extractMeetingsForLkpd,
    buildPromptForStage: buildPromptForStage,
    generateCurrentStage: generateCurrentStage,
    generateMultiMeetingLkpd: generateMultiMeetingLkpd,
    runBatchChain: runBatchChain,
    startConfirmedBatchChain: startConfirmedBatchChain,
    saveCurrentDocument: saveCurrentDocument,
    populateArchiveStageFilter: populateArchiveStageFilter,
    renderArchiveTable: renderArchiveTable,
    openArchiveDocument: openArchiveDocument,
    exportArchiveDocx: exportArchiveDocx,
    exportArchivePdf: exportArchivePdf,
    deleteArchiveDocument: deleteArchiveDocument,
    downloadAllArchiveZip: downloadAllArchiveZip
  };

  Object.assign(window, {
    syncFaseFromJenjang: syncFaseFromJenjang,
    onContextChange: onContextChange,
    selectPipelineStage: selectPipelineStage,
    goToNextStage: goToNextStage,
    updateDesignPref: updateDesignPref,
    setStudioRightTab: setStudioRightTab,
    setPreviewSectionIndex: setPreviewSectionIndex,
    stepPreviewSection: stepPreviewSection,
    generateCurrentStage: generateCurrentStage,
    runBatchChain: runBatchChain,
    startConfirmedBatchChain: startConfirmedBatchChain,
    saveCurrentDocument: saveCurrentDocument,
    renderAllAiImagesCurrentStage: renderAllAiImagesCurrentStage,
    renderSingleAiImageFromPreview: renderSingleAiImageFromPreview,
    exportCurrentStageDocx: exportCurrentStageDocx,
    exportCurrentStagePdf: exportCurrentStagePdf,
    exportStageByIdDirect: exportStageByIdDirect,
    toggleZipStageSelection: toggleZipStageSelection,
    selectAllZipStages: selectAllZipStages,
    exportSelectedZipBundle: exportSelectedZipBundle,
    exportAllCompletedZipBundle: exportAllCompletedZipBundle,
    copyCurrentDraftToClipboard: copyCurrentDraftToClipboard,
    cleanCurrentDraftFormatting: cleanCurrentDraftFormatting,
    clearCurrentStageDraft: clearCurrentStageDraft,
    renderArchiveTable: renderArchiveTable,
    openArchiveDocument: openArchiveDocument,
    exportArchiveDocx: exportArchiveDocx,
    exportArchivePdf: exportArchivePdf,
    deleteArchiveDocument: deleteArchiveDocument,
    downloadAllArchiveZip: downloadAllArchiveZip
  });
})(window);
