/* ============================================================================
   AdminGuru Pro 2026 — js/05-pipeline.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Manajemen konteks perangkat ajar aktif (Mapel, Jenjang, Kelas, Fase, Rombel)
   - Stepper 9 tahap berantai (CP → ATP → PROTA → PROMES → Silabus → Modul Ajar
     1 Tahun berbasis Silabus dengan 8 Komponen Baku A–H & Sintaks Resmi →
     LKPD → Quiz & PH → ASAS Semester 1 & 2)
   - Studio Perapian, Pratinjau Visual Langsung & Ekspor:
       • Tab Pratinjau Visual (Live Visual Preview: Kop Surat 2 Baris + Logo,
         Identitas, Tabel Rapi, Kotak Stimulus/Rumus/Kutipan, Formula LaTeX
         MathJax, Grafik Chart.js, Diagram SVG, Ilustrasi AI, Matriks PROMES
         36 Kolom Penuh Warna, & Blok TTD)
       • Tab Editor & Perapian (Editor cepat + debounce, Rapikan Otomatis aman
         LaTeX/SVG/JSON, Sisip Cepat Rumus/Grafik/Diagram/Kutipan/Ilustrasi,
         tombol Render Ilustrasi AI on-demand via AG.visualEngine)
       • Tab Ringkasan & Cek Mutu (Skor kelengkapan + Inspektor Visual)
       • Tab Pusat Unduh (.ZIP / DOCX / PDF)
   - Generator Multi-Provider AI (Hybrid Pool Pribadi + Sekolah) dengan SSE live
     banner, 1 Modul Ajar Utuh per panggilan AI (anti-terpotong), Split ASAS
     Sem 1 & 2, serta Parallel Auto-Chain 9 Tahap Lengkap (6 Gelombang DAG)
   - Pengelolaan Tab 2 (Arsip Dokumen) & ekspor arsip satuan maupun paket .ZIP
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const CONST = AG.CONST;
  const state = AG.state;
  const U = AG.util;
  const S = AG.storage;

  // Konstanta 3 backtick agar aman dari konflik parser Markdown
  const FENCE = '\x60\x60\x60';

  // State lokal ringan untuk Studio Desain, debounce editor & token async pratinjau
  let editorDebounceTimer = null;
  let lastStreamPaintAt = 0;
  let studioMounted = false;
  let exportDeselectedStages = new Set();
  let previewRenderToken = 0;

  // Peta 6 gelombang eksekusi DAG untuk menuntaskan seluruh 9 tahap perangkat ajar
  const ALL_CHAIN_WAVES = [
    { label: 'Gelombang 1/6: CP', stages: ['cp'], critical: true },
    { label: 'Gelombang 2/6: ATP', stages: ['atp'], critical: false },
    { label: 'Gelombang 3/6: PROTA', stages: ['prota'], critical: false },
    { label: 'Gelombang 4/6: PROMES & Silabus', stages: ['promes', 'silabus'], critical: false },
    { label: 'Gelombang 5/6: Modul Ajar', stages: ['modul'], critical: false },
    { label: 'Gelombang 6/6: LKPD, Quiz & ASAS', stages: ['lkpd', 'quiz', 'asas'], critical: false }
  ];

  // Peta sintaks operasional wajib per Model Pembelajaran (dikunci ke prompt Modul Ajar)
  const LEARNING_MODEL_SYNTAX = {
    'Deep Learning (PBL)': {
      reference: 'Problem Based Learning (Arends) terintegrasi Deep Learning',
      phases: [
        'Sintaks 1: Orientasi peserta didik pada masalah autentik [Memahami — Mindful & Meaningful]',
        'Sintaks 2: Mengorganisasikan peserta didik untuk belajar & berbagi peran [Memahami — Joyful]',
        'Sintaks 3: Membimbing penyelidikan individu maupun kelompok (diferensiasi 3 level) [Mengaplikasi — Meaningful]',
        'Sintaks 4: Mengembangkan dan menyajikan hasil karya/solusi [Mengaplikasi — Joyful]',
        'Sintaks 5: Menganalisis dan mengevaluasi proses pemecahan masalah [Merefleksi — Mindful]'
      ]
    },
    'Project Based Learning (PjBL)': {
      reference: 'Project Based Learning (Lucas Foundation) terintegrasi Deep Learning',
      phases: [
        'Sintaks 1: Penentuan pertanyaan mendasar (Driving Question) [Memahami — Mindful]',
        'Sintaks 2: Mendesain perencanaan proyek & kriteria produk [Memahami — Meaningful]',
        'Sintaks 3: Menyusun jadwal pelaksanaan proyek & pembagian peran [Mengaplikasi — Mindful]',
        'Sintaks 4: Memonitor keaktifan peserta didik & perkembangan proyek (scaffolding) [Mengaplikasi — Meaningful]',
        'Sintaks 5: Menguji hasil & presentasi/pameran produk [Mengaplikasi — Joyful]',
        'Sintaks 6: Evaluasi pengalaman belajar & refleksi proyek [Merefleksi — Mindful]'
      ]
    },
    'Discovery Learning': {
      reference: 'Discovery Learning (Syah / Kemendikdasmen) terintegrasi Deep Learning',
      phases: [
        'Sintaks 1: Pemberian rangsangan (Stimulation) [Memahami — Mindful & Joyful]',
        'Sintaks 2: Pernyataan / identifikasi masalah (Problem Statement) [Memahami — Meaningful]',
        'Sintaks 3: Pengumpulan data (Data Collection) [Mengaplikasi — Meaningful]',
        'Sintaks 4: Pengolahan data (Data Processing) [Mengaplikasi — Mindful]',
        'Sintaks 5: Pembuktian (Verification) [Mengaplikasi — Meaningful]',
        'Sintaks 6: Menarik simpulan / generalisasi (Generalization) [Merefleksi — Mindful]'
      ]
    },
    'Inquiry Learning': {
      reference: 'Inquiry Learning (Terbimbing / Ilmiah) terintegrasi Deep Learning',
      phases: [
        'Sintaks 1: Orientasi fenomena & perumusan masalah [Memahami — Mindful]',
        'Sintaks 2: Merumuskan hipotesis sementara [Memahami — Meaningful]',
        'Sintaks 3: Merancang & melakukan eksperimen/pengumpulan bukti [Mengaplikasi — Joyful]',
        'Sintaks 4: Menguji hipotesis & menganalisis temuan [Mengaplikasi — Meaningful]',
        'Sintaks 5: Merumuskan kesimpulan & refleksi ilmiah [Merefleksi — Mindful]'
      ]
    },
    'Diferensiasi Berbasis Kesiapan': {
      reference: 'Pembelajaran Berdiferensiasi (TaRL / Kesiapan Murid) terintegrasi Deep Learning',
      phases: [
        'Sintaks 1: Pemantik kontekstual & pemetaan cepat kesiapan belajar [Memahami — Mindful & Joyful]',
        'Sintaks 2: Eksplorasi konsep inti bersama (Mini-Lesson interaktif) [Memahami — Meaningful]',
        'Sintaks 3: Aktivitas berjenjang (Tiered Tasks: Perlu Bimbingan / Cakap / Mahir) [Mengaplikasi — Meaningful]',
        'Sintaks 4: Berbagi temuan lintas kelompok (Gallery Walk / Presentasi) [Mengaplikasi — Joyful]',
        'Sintaks 5: Konsolidasi konsep, asesmen formatif & refleksi diri [Merefleksi — Mindful]'
      ]
    }
  };

  function getLearningModelSyntaxSpec(modelName) {
    const key = String(modelName || '').trim();
    if (LEARNING_MODEL_SYNTAX[key]) return LEARNING_MODEL_SYNTAX[key];
    if (/pjbl|project/i.test(key)) return LEARNING_MODEL_SYNTAX['Project Based Learning (PjBL)'];
    if (/discovery/i.test(key)) return LEARNING_MODEL_SYNTAX['Discovery Learning'];
    if (/inquiry/i.test(key)) return LEARNING_MODEL_SYNTAX['Inquiry Learning'];
    if (/diferensiasi|tarl/i.test(key)) return LEARNING_MODEL_SYNTAX['Diferensiasi Berbasis Kesiapan'];
    return LEARNING_MODEL_SYNTAX['Deep Learning (PBL)'];
  }

  // ---------------------- 1. KONTEKS & PREFERENSI DESAIN ----------------------
  function getActiveContext() {
    const user = state.currentUser || {};
    const mapelEl = U.$('ctx-mapel');
    const jenjangEl = U.$('ctx-jenjang');
    const kelasEl = U.$('ctx-kelas');
    const faseEl = U.$('ctx-fase');
    const rombelEl = U.$('ctx-rombel-filter');

    return {
      mapel: (mapelEl ? mapelEl.value : (user.mapel || 'Informatika')).trim() || 'Informatika',
      jenjang: jenjangEl ? jenjangEl.value : (user.jenjang || 'SMP'),
      kelas: (kelasEl ? kelasEl.value : (user.kelas || 'VII')).trim() || 'VII',
      fase: faseEl ? faseEl.value : (user.fase || 'D'),
      rombel: rombelEl ? rombelEl.value : 'ALL'
    };
  }

  function ensureDesignPrefs() {
    if (!state.stageDesignPrefs || typeof state.stageDesignPrefs !== 'object') {
      state.stageDesignPrefs = CONST.createDefaultDesignPrefs();
    } else {
      state.stageDesignPrefs = Object.assign(CONST.createDefaultDesignPrefs(), state.stageDesignPrefs);
    }
    return state.stageDesignPrefs;
  }

  function updateDesignPref(key, value) {
    const prefs = ensureDesignPrefs();
    prefs[key] = value;
    if (key === 'modulScope' && state.currentStageId === 'modul') {
      renderStagePanel();
    }
  }

  function readDesignPrefsFromUI() {
    const prefs = ensureDesignPrefs();
    if (U.$('dyn-modul-scope')) prefs.modulScope = U.$('dyn-modul-scope').value;
    if (U.$('dyn-modul-depth')) prefs.modulDepth = U.$('dyn-modul-depth').value;
    if (U.$('dyn-topic')) prefs.topic = U.$('dyn-topic').value.trim();
    if (U.$('dyn-meets')) prefs.meets = Math.max(1, Number(U.$('dyn-meets').value) || 2);
    if (U.$('dyn-model')) prefs.learningModel = U.$('dyn-model').value;
    if (U.$('dyn-diff')) prefs.diffStrategy = U.$('dyn-diff').value;
    if (U.$('dyn-lkpd-style')) prefs.lkpdStyle = U.$('dyn-lkpd-style').value;
    if (U.$('dyn-rubric')) prefs.includeRubric = Boolean(U.$('dyn-rubric').checked);
    if (U.$('dyn-ice')) prefs.includeIceBreaking = Boolean(U.$('dyn-ice').checked);
    if (U.$('dyn-pg')) prefs.pgCount = Math.max(5, Number(U.$('dyn-pg').value) || 10);
    if (U.$('dyn-essay')) prefs.essayCount = Math.max(2, Number(U.$('dyn-essay').value) || 5);
    if (U.$('dyn-asas-sem')) prefs.asasSem = U.$('dyn-asas-sem').value;
    if (U.$('dyn-asas-pg')) prefs.asasPg = Math.max(10, Number(U.$('dyn-asas-pg').value) || 25);
    if (U.$('dyn-asas-essay')) prefs.asasEssay = Math.max(3, Number(U.$('dyn-asas-essay').value) || 5);
    if (U.$('dyn-vis-math')) prefs.enableMathLatex = Boolean(U.$('dyn-vis-math').checked);
    if (U.$('dyn-vis-chart')) prefs.enableChartsSvg = Boolean(U.$('dyn-vis-chart').checked);
    if (U.$('dyn-vis-quote')) prefs.enableQuotations = Boolean(U.$('dyn-vis-quote').checked);
    if (U.$('dyn-vis-img')) prefs.enableAiImagePrompts = Boolean(U.$('dyn-vis-img').checked);
    if (U.$('stage-custom-notes')) prefs.customNotes = U.$('stage-custom-notes').value.trim();
    return prefs;
  }

  function syncFaseFromJenjang() {
    const j = U.$('ctx-jenjang') ? U.$('ctx-jenjang').value : 'SMP';
    const k = (U.$('ctx-kelas') ? U.$('ctx-kelas').value : '').toUpperCase();
    let fase = 'D';
    if (j === 'PAUD') fase = 'Fondasi';
    else if (j === 'SD') {
      if (/\b(1|2|I|II)\b/.test(k)) fase = 'A';
      else if (/\b(3|4|III|IV)\b/.test(k)) fase = 'B';
      else fase = 'C';
    } else if (j === 'SMP') {
      fase = 'D';
    } else if (j === 'SMA' || j === 'SMK') {
      fase = (/\b(10|X)\b/.test(k) && !/XI|XII/.test(k)) ? 'E' : 'F';
    }
    U.setVal('ctx-fase', fase);
  }

  function hydrateDraftsFromArchiveForContext() {
    if (!state.currentUser) return;
    const ctx = getActiveContext();
    const docs = Array.isArray(state.DB.documents) ? state.DB.documents : [];
    const targetMapel = ctx.mapel.toLowerCase();
    const targetKelas = ctx.kelas.toLowerCase();

    CONST.PIPELINE_STAGES.forEach(function (st) {
      const match = docs.find(function (d) {
        return d.stageId === st.id &&
          d.teacherId === state.currentUser.id &&
          String(d.mapel || '').trim().toLowerCase() === targetMapel &&
          String(d.kelas || '').trim().toLowerCase() === targetKelas;
      });
      if (match && match.content) {
        state.stageDrafts[st.id] = match.content;
      }
    });
  }

  function onContextChange() {
    if (!state.currentUser) return;
    const ctx = getActiveContext();
    state.currentUser.mapel = ctx.mapel;
    state.currentUser.jenjang = ctx.jenjang;
    state.currentUser.kelas = ctx.kelas;
    state.currentUser.fase = ctx.fase;
    S.saveLocalDB();

    hydrateDraftsFromArchiveForContext();
    renderPipelineStepper();
    renderStagePanel();
  }

  // ---------------------- 2. EKSTRAKSI UNIT SILABUS UNTUK MODUL AJAR 1 TAHUN ----------------------
  function cleanCellForSyllabus(str) {
    if (AG.exporterCore && typeof AG.exporterCore.stripMarkdownInline === 'function') {
      return AG.exporterCore.stripMarkdownInline(str);
    }
    return String(str || '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/<br\s*\/?>/gi, '; ')
      .trim();
  }

  /**
   * Mempelajari tabel Silabus (Tahap 5) — atau fallback ATP/PROTA bila Silabus belum
   * dibuat — untuk mengekstrak seluruh unit TP & Materi Semester 1 & 2 secara otomatis
   * sebagai bahan penyusunan Modul Ajar 1 Tahun Penuh (Tahap 6).
   */
  function extractSyllabusUnitsForModul() {
    const sources = [
      { id: 'silabus', label: 'Silabus (Tahap 5)', text: String(state.stageDrafts.silabus || '') },
      { id: 'atp', label: 'ATP (Tahap 2)', text: String(state.stageDrafts.atp || '') },
      { id: 'prota', label: 'PROTA (Tahap 3)', text: String(state.stageDrafts.prota || '') }
    ];
    const chosenSource = sources.find(function (s) { return s.text.trim().length > 80; });
    if (!chosenSource) {
      return { sourceLabel: '', sourceId: '', sem1: [], sem2: [], all: [] };
    }

    const cal = (AG.master && typeof AG.master.computeCalendarStats === 'function')
      ? AG.master.computeCalendarStats()
      : { jpPerWeek: 4, meetPerWeek: 2 };
    const jpPerMeet = Math.max(1, Math.round((cal.jpPerWeek || 4) / Math.max(1, cal.meetPerWeek || 2)));

    const lines = chosenSource.text.split(/\r?\n/);
    const sem1 = [];
    const sem2 = [];
    let currentSem = 1;
    let colMap = null;
    let c1 = 1;
    let c2 = 1;

    const isSep = function (ln) {
      const s = String(ln || '').trim();
      if (!s.includes('|')) return false;
      const parts = s.replace(/^\|/, '').replace(/\|$/, '').split('|');
      return parts.length >= 2 && parts.every(function (p) { return /^\s*:?-{2,}:?\s*$/.test(p); });
    };

    const splitCols = function (ln) {
      return ln.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cleanCellForSyllabus);
    };

    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t) { colMap = null; continue; }

      if (/^#{1,4}\s+.*semester\s*(2|ii\b|genap)/i.test(t) || /^\*\*.*semester\s*(2|ii\b|genap)/i.test(t)) {
        currentSem = 2;
        continue;
      }
      if (/^#{1,4}\s+.*semester\s*(1|i\b|ganjil)/i.test(t) || /^\*\*.*semester\s*(1|i\b|ganjil)/i.test(t)) {
        currentSem = 1;
        continue;
      }

      if (t.includes('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
        const heads = splitCols(t).map(function (h) { return h.toLowerCase(); });
        colMap = {
          kode: heads.findIndex(function (h) { return /kode|elemen/.test(h); }),
          tp: heads.findIndex(function (h) { return /tujuan\s*pembelajaran|\btp\b/.test(h); }),
          materi: heads.findIndex(function (h) { return /materi|lingkup|topik|pokok/.test(h); }),
          pengalaman: heads.findIndex(function (h) { return /pengalaman|kegiatan|aktivitas|langkah/.test(h); }),
          asesmen: heads.findIndex(function (h) { return /asesmen|penilaian|evaluasi/.test(h); }),
          jp: heads.findIndex(function (h) { return /\bjp\b|alokasi|waktu/.test(h); }),
          sem: heads.findIndex(function (h) { return /\bsem\b|semester/.test(h); }),
          sumber: heads.findIndex(function (h) { return /sumber|media/.test(h); })
        };
        i++;
        continue;
      }

      if (!colMap || !t.includes('|')) continue;

      const cells = splitCols(t);
      if (cells.length < 3) continue;
      const joined = cells.join(' ').toLowerCase();
      if (/^(jumlah|total|rekapitulasi|sub\s*total)/.test(cells[0].toLowerCase()) || /total\s*(jp|semester|tahunan)/.test(joined)) {
        continue;
      }

      let rowSem = currentSem;
      if (colMap.sem >= 0 && cells[colMap.sem]) {
        if (/2|ii|genap/i.test(cells[colMap.sem])) rowSem = 2;
        else if (/1|i|ganjil/i.test(cells[colMap.sem])) rowSem = 1;
      }

      const rawKode = colMap.kode >= 0 ? (cells[colMap.kode] || '') : '';
      const rawTp = colMap.tp >= 0 ? (cells[colMap.tp] || '') : '';
      const rawMateri = colMap.materi >= 0 ? (cells[colMap.materi] || '') : '';
      const rawJp = colMap.jp >= 0 ? (cells[colMap.jp] || '') : '';

      let fallbackText = '';
      cells.forEach(function (c) {
        if (c.length > fallbackText.length && !/^\d+(\s*jp)?$/i.test(c)) fallbackText = c;
      });

      const materi = rawMateri || rawTp || fallbackText;
      const tp = rawTp || rawMateri || fallbackText;
      if (!materi || materi.length < 4) continue;

      const jpMatch = String(rawJp).match(/(\d+)/);
      const jp = jpMatch ? Math.max(2, Math.min(36, Number(jpMatch[1]))) : (jpPerMeet * 2);

      let kode = rawKode;
      const kodeMatch = rawKode.match(/(?:TP|KD|BAB|UNIT)\s*[\d.]+/i);
      if (kodeMatch) kode = kodeMatch[0].toUpperCase();
      if (!kode || kode.length > 24) {
        kode = rowSem === 1 ? ('TP 1.' + c1++) : ('TP 2.' + c2++);
      } else {
        if (rowSem === 1) c1++;
        else c2++;
      }

      const unitObj = {
        sem: rowSem,
        kode: kode,
        materi: materi.slice(0, 180),
        tp: tp.slice(0, 320),
        jp: jp,
        estMeets: Math.max(1, Math.round(jp / jpPerMeet)),
        pengalaman: colMap.pengalaman >= 0 ? String(cells[colMap.pengalaman] || '').slice(0, 260) : '',
        asesmen: colMap.asesmen >= 0 ? String(cells[colMap.asesmen] || '').slice(0, 200) : '',
        sumber: colMap.sumber >= 0 ? String(cells[colMap.sumber] || '').slice(0, 160) : ''
      };

      if (rowSem === 2) sem2.push(unitObj);
      else sem1.push(unitObj);
    }

    if (sem1.length >= 6 && sem2.length === 0) {
      const splitAt = Math.ceil(sem1.length / 2);
      const moved = sem1.splice(splitAt);
      moved.forEach(function (u) {
        u.sem = 2;
        sem2.push(u);
      });
    }

    return {
      sourceLabel: chosenSource.label,
      sourceId: chosenSource.id,
      sem1: sem1,
      sem2: sem2,
      all: sem1.concat(sem2)
    };
  }

  // ---------------------- 3. KOMPONEN UI PENGAYAAN VISUAL (PAKET 2) ----------------------
  function renderVisualEnhancementControlsHtml(prefs) {
    return (
      '<div class="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5 space-y-1.5">' +
        '<div class="flex items-center justify-between gap-2">' +
          '<span class="text-[11px] font-bold text-indigo-950">Pengayaan Visual, Grafik &amp; Formula</span>' +
          '<span class="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-600 text-white font-semibold">PREVIEW • DOCX • PDF</span>' +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-700">' +
          '<label class="inline-flex items-center gap-1.5 cursor-pointer">' +
            '<input id="dyn-vis-math" type="checkbox" ' + (prefs.enableMathLatex !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'enableMathLatex\', this.checked)" class="rounded border-slate-300 text-indigo-600" />' +
            '<span>Formula Mat/Fis (LaTeX)</span>' +
          '</label>' +
          '<label class="inline-flex items-center gap-1.5 cursor-pointer">' +
            '<input id="dyn-vis-chart" type="checkbox" ' + (prefs.enableChartsSvg !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'enableChartsSvg\', this.checked)" class="rounded border-slate-300 text-indigo-600" />' +
            '<span>Grafik &amp; Diagram SVG</span>' +
          '</label>' +
          '<label class="inline-flex items-center gap-1.5 cursor-pointer">' +
            '<input id="dyn-vis-quote" type="checkbox" ' + (prefs.enableQuotations !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'enableQuotations\', this.checked)" class="rounded border-slate-300 text-indigo-600" />' +
            '<span>Kotak Stimulus &amp; Kutipan</span>' +
          '</label>' +
          '<label class="inline-flex items-center gap-1.5 cursor-pointer">' +
            '<input id="dyn-vis-img" type="checkbox" ' + (prefs.enableAiImagePrompts !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'enableAiImagePrompts\', this.checked)" class="rounded border-slate-300 text-indigo-600" />' +
            '<span>Ilustrasi Edukatif AI</span>' +
          '</label>' +
        '</div>' +
      '</div>'
    );
  }

  // ---------------------- 4. STEPPER & PANEL TAHAP KIRI ----------------------
  function renderPipelineStepper() {
    const el = U.$('pipeline-stepper');
    if (!el) return;

    el.innerHTML = CONST.PIPELINE_STAGES.map(function (st) {
      const isActive = st.id === state.currentStageId;
      const isRunning = state.activeGeneratingStages && state.activeGeneratingStages.has(st.id);
      const hasDraft = Boolean(state.stageDrafts[st.id] && state.stageDrafts[st.id].trim());

      let cls = 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100';
      if (isActive) {
        cls = 'bg-indigo-600 text-white border-indigo-600 shadow-sm';
      } else if (isRunning) {
        cls = 'bg-amber-50 text-amber-800 border-amber-300';
      } else if (hasDraft) {
        cls = 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100';
      }

      const dotHtml = isRunning
        ? '<span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span>'
        : (hasDraft && !isActive ? '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>' : '');

      return '<button type="button" onclick="selectPipelineStage(\'' + st.id + '\')" class="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ' + cls + '">' +
        '<span class="font-mono text-[10px] opacity-80">' + st.step + '.</span>' +
        '<span>' + U.escapeHtml(st.short) + '</span>' +
        dotHtml +
      '</button>';
    }).join('');
  }

  function selectPipelineStage(stageId) {
    const ed = U.$('doc-raw-editor');
    if (ed && state.currentStageId) {
      state.stageDrafts[state.currentStageId] = ed.value;
    }
    state.currentStageId = stageId;
    renderPipelineStepper();
    renderStagePanel();
  }

  function goToNextStage() {
    const idx = CONST.PIPELINE_STAGES.findIndex(function (s) { return s.id === state.currentStageId; });
    if (idx >= 0 && idx + 1 < CONST.PIPELINE_STAGES.length) {
      selectPipelineStage(CONST.PIPELINE_STAGES[idx + 1].id);
    } else {
      U.showToast('Anda sudah berada di tahap akhir (ASAS Semester 1 & 2).', 'info');
    }
  }

  function renderStagePanel() {
    const st = CONST.PIPELINE_STAGES.find(function (s) { return s.id === state.currentStageId; }) || CONST.PIPELINE_STAGES[0];
    const prefs = ensureDesignPrefs();

    U.setText('stage-badge', 'TAHAP ' + st.step + ' DARI ' + CONST.PIPELINE_STAGES.length);
    U.setText('stage-title', st.title);
    U.setText('stage-desc', st.desc);

    const depsList = U.$('stage-deps-list');
    if (depsList) {
      depsList.innerHTML = (st.deps || []).map(function (d) {
        return '<li>• ' + U.escapeHtml(d) + '</li>';
      }).join('');
    }

    const dyn = U.$('stage-dynamic-inputs');
    if (dyn) {
      if (st.id === 'modul') {
        const syl = extractSyllabusUnitsForModul();
        const isSingle = prefs.modulScope === 'SINGLE';
        const sylBadge = syl.all.length
          ? '<div class="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-900">' +
              '<strong>Terdeteksi dari ' + U.escapeHtml(syl.sourceLabel) + ':</strong> ' +
              '<span class="font-mono font-bold">' + syl.sem1.length + ' unit Sem 1</span> + ' +
              '<span class="font-mono font-bold">' + syl.sem2.length + ' unit Sem 2</span> ' +
              '(total ' + syl.all.length + ' Modul Ajar — disusun <strong>1 modul utuh per panggilan AI</strong> agar lengkap A–H, bersintaks &amp; anti-terpotong).' +
            '</div>'
          : '<div class="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">' +
              '<strong>Info:</strong> Silabus (Tahap 5) belum dibuat. Jalankan Tahap 5 terlebih dahulu agar Modul Ajar 1 Tahun persis mengikuti seluruh TP Silabus (atau tetap bisa generate langsung).' +
            '</div>';

        const modelOptionsModul = [
          'Deep Learning (PBL)',
          'Project Based Learning (PjBL)',
          'Discovery Learning',
          'Inquiry Learning',
          'Diferensiasi Berbasis Kesiapan'
        ];
        const selectedModelModul = modelOptionsModul.includes(prefs.learningModel)
          ? prefs.learningModel
          : (/inquiry/i.test(prefs.learningModel || '') ? 'Discovery Learning' : 'Deep Learning (PBL)');

        dyn.innerHTML =
          sylBadge +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Cakupan Modul Ajar</label>' +
              '<select id="dyn-modul-scope" onchange="updateDesignPref(\'modulScope\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-medium">' +
                '<option value="FULL_YEAR" ' + (prefs.modulScope === 'FULL_YEAR' ? 'selected' : '') + '>1 Tahun Penuh (Sem 1 &amp; 2 dari Silabus)</option>' +
                '<option value="SEM1" ' + (prefs.modulScope === 'SEM1' ? 'selected' : '') + '>Semester 1 Penuh (Ganjil)</option>' +
                '<option value="SEM2" ' + (prefs.modulScope === 'SEM2' ? 'selected' : '') + '>Semester 2 Penuh (Genap)</option>' +
                '<option value="SINGLE" ' + (prefs.modulScope === 'SINGLE' ? 'selected' : '') + '>1 Topik Spesifik (Manual)</option>' +
              '</select></div>' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kedalaman Uraian</label>' +
              '<select id="dyn-modul-depth" onchange="updateDesignPref(\'modulDepth\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                '<option value="lengkap" ' + (prefs.modulDepth !== 'ringkas' ? 'selected' : '') + '>Lengkap Profesional (A–H + Sintaks + Rubrik)</option>' +
                '<option value="ringkas" ' + (prefs.modulDepth === 'ringkas' ? 'selected' : '') + '>Padat &amp; Cepat (A–H Ringkas Bersintaks)</option>' +
              '</select></div>' +
          '</div>' +
          (isSingle
            ? ('<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Topik / Bab Spesifik</label>' +
                '<input id="dyn-topic" type="text" value="' + U.escapeHtml(prefs.topic || '') + '" oninput="updateDesignPref(\'topic\', this.value)" placeholder="Mis: Bab 1 Berpikir Komputasional / Kinematika" class="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300" /></div>' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Jumlah Pertemuan</label>' +
                '<input id="dyn-meets" type="number" min="1" max="10" value="' + (prefs.meets || 2) + '" onchange="updateDesignPref(\'meets\', Number(this.value)||2)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono" /></div>')
            : '') +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Model &amp; Sintaks Belajar</label>' +
              '<select id="dyn-model" onchange="updateDesignPref(\'learningModel\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                modelOptionsModul.map(function (m) {
                  return '<option value="' + U.escapeHtml(m) + '" ' + (selectedModelModul === m ? 'selected' : '') + '>' + U.escapeHtml(m) + '</option>';
                }).join('') +
              '</select></div>' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Strategi Diferensiasi</label>' +
              '<select id="dyn-diff" onchange="updateDesignPref(\'diffStrategy\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                ['Konten, Proses & Produk', 'Berdasarkan Kesiapan Murid', 'Berdasarkan Gaya Belajar (V/A/K)', 'Berbasis Minat & Proyek'].map(function (d) {
                  return '<option value="' + U.escapeHtml(d) + '" ' + (prefs.diffStrategy === d ? 'selected' : '') + '>' + U.escapeHtml(d) + '</option>';
                }).join('') +
              '</select></div>' +
          '</div>' +
          '<div class="flex flex-wrap gap-3 pt-0.5 text-[11px] text-slate-700">' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input id="dyn-rubric" type="checkbox" ' + (prefs.includeRubric !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'includeRubric\', this.checked)" class="rounded border-slate-300 text-indigo-600" /><span>Rubrik KKTP 4 Skala</span></label>' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input id="dyn-ice" type="checkbox" ' + (prefs.includeIceBreaking !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'includeIceBreaking\', this.checked)" class="rounded border-slate-300 text-indigo-600" /><span>Pemantik / Ice Breaking</span></label>' +
          '</div>' +
          renderVisualEnhancementControlsHtml(prefs);
      } else if (st.id === 'lkpd') {
        dyn.innerHTML =
          '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Topik / Bab / Materi Spesifik</label>' +
            '<input id="dyn-topic" type="text" value="' + U.escapeHtml(prefs.topic || '') + '" oninput="updateDesignPref(\'topic\', this.value)" placeholder="Mis: Bab 1 Berpikir Komputasional / Hukum Newton" class="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300" /></div>' +
          '<div class="grid grid-cols-2 gap-2">' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Jumlah Pertemuan</label>' +
              '<input id="dyn-meets" type="number" min="1" max="10" value="' + (prefs.meets || 2) + '" onchange="updateDesignPref(\'meets\', Number(this.value)||2)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Model Belajar</label>' +
              '<select id="dyn-model" onchange="updateDesignPref(\'learningModel\', this.value)" class="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
                ['Deep Learning (PBL)', 'Project Based Learning (PjBL)', 'Discovery Learning', 'Inquiry Learning', 'Diferensiasi Berbasis Kesiapan'].map(function (m) {
                  return '<option value="' + U.escapeHtml(m) + '" ' + (prefs.learningModel === m ? 'selected' : '') + '>' + U.escapeHtml(m) + '</option>';
                }).join('') +
              '</select></div>' +
          '</div>' +
          '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Gaya Desain LKPD</label>' +
            '<select id="dyn-lkpd-style" onchange="updateDesignPref(\'lkpdStyle\', this.value)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
              ['Misi Eksplorasi & Tabel Kerja', 'Studi Kasus Kontekstual HOTS', 'Proyek Mini Kolaboratif (PjBL)', 'Panduan Praktikum / Lab'].map(function (opt) {
                return '<option value="' + U.escapeHtml(opt) + '" ' + (prefs.lkpdStyle === opt ? 'selected' : '') + '>' + U.escapeHtml(opt) + '</option>';
              }).join('') +
            '</select></div>' +
          '<div class="flex flex-wrap gap-3 pt-0.5 text-[11px] text-slate-700">' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input id="dyn-rubric" type="checkbox" ' + (prefs.includeRubric !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'includeRubric\', this.checked)" class="rounded border-slate-300 text-indigo-600" /><span>Rubrik 4 Skala</span></label>' +
            '<label class="inline-flex items-center gap-1.5 cursor-pointer"><input id="dyn-ice" type="checkbox" ' + (prefs.includeIceBreaking !== false ? 'checked' : '') + ' onchange="updateDesignPref(\'includeIceBreaking\', this.checked)" class="rounded border-slate-300 text-indigo-600" /><span>Pemantik / Ice Breaking</span></label>' +
          '</div>' +
          renderVisualEnhancementControlsHtml(prefs);
      } else if (st.id === 'quiz') {
        dyn.innerHTML =
          '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Topik Penilaian Harian</label>' +
            '<input id="dyn-topic" type="text" value="' + U.escapeHtml(prefs.topic || '') + '" oninput="updateDesignPref(\'topic\', this.value)" placeholder="Kosongkan untuk mengikuti Bab/TP dari ATP" class="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300" /></div>' +
          '<div class="grid grid-cols-2 gap-2">' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Jumlah Soal PG</label>' +
              '<input id="dyn-pg" type="number" min="5" max="30" value="' + (prefs.pgCount || 10) + '" onchange="updateDesignPref(\'pgCount\', Number(this.value)||10)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Jumlah Uraian/HOTS</label>' +
              '<input id="dyn-essay" type="number" min="2" max="15" value="' + (prefs.essayCount || 5) + '" onchange="updateDesignPref(\'essayCount\', Number(this.value)||5)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
          '</div>';
      } else if (st.id === 'asas') {
        dyn.innerHTML =
          '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Cakupan Semester ASAS</label>' +
            '<select id="dyn-asas-sem" onchange="updateDesignPref(\'asasSem\', this.value)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white">' +
              '<option value="BOTH" ' + (prefs.asasSem === 'BOTH' ? 'selected' : '') + '>Lengkap Semester 1 &amp; Semester 2 (2 Paket Otomatis)</option>' +
              '<option value="SEM1" ' + (prefs.asasSem === 'SEM1' ? 'selected' : '') + '>Khusus ASAS Semester 1 (Ganjil)</option>' +
              '<option value="SEM2" ' + (prefs.asasSem === 'SEM2' ? 'selected' : '') + '>Khusus ASAS Semester 2 (Genap)</option>' +
            '</select></div>' +
          '<div class="grid grid-cols-2 gap-2">' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">PG per Semester</label>' +
              '<input id="dyn-asas-pg" type="number" min="10" max="45" value="' + (prefs.asasPg || 25) + '" onchange="updateDesignPref(\'asasPg\', Number(this.value)||25)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Uraian per Semester</label>' +
              '<input id="dyn-asas-essay" type="number" min="3" max="10" value="' + (prefs.asasEssay || 5) + '" onchange="updateDesignPref(\'asasEssay\', Number(this.value)||5)" class="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
          '</div>' +
          renderVisualEnhancementControlsHtml(prefs);
      } else {
        dyn.innerHTML = '';
      }
    }

    if (U.$('stage-custom-notes') && prefs.customNotes && !U.$('stage-custom-notes').value) {
      U.$('stage-custom-notes').value = prefs.customNotes;
    }

    const content = state.stageDrafts[state.currentStageId] || '';
    U.setText('stage-saved-indicator', content.trim() ? 'Draf siap ekspor' : 'Belum dibuat');
    renderDesignStudioPanel();
  }

  // ---------------------- 5. STUDIO DESAIN, LIVE VISUAL PREVIEW & EKSPOR (KANAN) ----------------------
  function mountDesignStudioShell() {
    const panel = U.$('studio-right-panel');
    if (!panel) return;
    const s = state.DB.school || {};

    panel.innerHTML =
      '<div class="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">' +
        '<div class="flex flex-wrap items-center gap-1">' +
          '<button type="button" id="studio-tab-preview" onclick="setStudioRightTab(\'preview\')" class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200">Pratinjau Visual</button>' +
          '<button type="button" id="studio-tab-editor" onclick="setStudioRightTab(\'editor\')" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-900 shadow-sm">Editor &amp; Perapian</button>' +
          '<button type="button" id="studio-tab-summary" onclick="setStudioRightTab(\'summary\')" class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200">Cek Mutu</button>' +
          '<button type="button" id="studio-tab-export" onclick="setStudioRightTab(\'export\')" class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200">Pusat Unduh (.ZIP)</button>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-1.5">' +
          '<label class="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 mr-1 cursor-pointer select-none">' +
            '<input id="toggle-kop-surat" type="checkbox" checked onchange="if (AG.state.studioRightTab === \'preview\') renderLiveVisualPreviewPane();" class="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />' +
            '<span>Kop &amp; TTD</span>' +
          '</label>' +
          '<button type="button" onclick="copyCurrentDocument()" class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700">Salin</button>' +
          '<button type="button" onclick="downloadCurrentDocx()" class="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold">DOCX</button>' +
          '<button type="button" onclick="downloadCurrentPdf()" class="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold">PDF</button>' +
          '<button type="button" onclick="downloadAllReadyZip()" class="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold" title="Kemas seluruh tahap siap pakai ke 1 file .ZIP">ZIP</button>' +
        '</div>' +
      '</div>' +

      '<div class="px-4 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-[11px]">' +
        '<div class="flex flex-wrap items-center gap-2">' +
          '<select id="paper-size-select" onchange="setPaperSize(this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium" title="Ukuran Kertas">' +
            '<option value="A4" ' + (s.paperSize !== 'F4' ? 'selected' : '') + '>A4</option>' +
            '<option value="F4" ' + (s.paperSize === 'F4' ? 'selected' : '') + '>F4 / Folio</option>' +
          '</select>' +
          '<select id="paper-orientation-select" onchange="setPaperOrientation(this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium" title="Orientasi Kertas">' +
            '<option value="auto" ' + ((s.paperOrientation || 'auto') === 'auto' ? 'selected' : '') + '>Auto-Landscape</option>' +
            '<option value="portrait" ' + (s.paperOrientation === 'portrait' ? 'selected' : '') + '>Portrait</option>' +
            '<option value="landscape" ' + (s.paperOrientation === 'landscape' ? 'selected' : '') + '>Landscape</option>' +
          '</select>' +
          '<select id="doc-font-select" onchange="setDocFont(this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium" title="Jenis Huruf">' +
            '<option value="sans" ' + (s.docFont !== 'serif' ? 'selected' : '') + '>Calibri / Sans</option>' +
            '<option value="serif" ' + (s.docFont === 'serif' ? 'selected' : '') + '>Times New Roman</option>' +
          '</select>' +
          '<select id="doc-density-select" onchange="setDocDensity(this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium" title="Kepadatan Tata Letak">' +
            '<option value="compact" ' + (s.docDensity === 'compact' ? 'selected' : '') + '>Rapat</option>' +
            '<option value="standard" ' + ((s.docDensity || 'standard') === 'standard' ? 'selected' : '') + '>Standar</option>' +
            '<option value="spacious" ' + (s.docDensity === 'spacious' ? 'selected' : '') + '>Lega</option>' +
          '</select>' +
          '<span id="studio-orient-badge" class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">Portrait Standar</span>' +
        '</div>' +
        '<div id="studio-doc-metrics" class="font-mono text-slate-500">0 kata • 0 tabel</div>' +
      '</div>' +

      '<div id="studio-stream-banner" class="hidden px-4 py-2 bg-indigo-950 text-indigo-100 text-xs flex items-center justify-between gap-2">' +
        '<div class="flex items-center gap-2 min-w-0">' +
          '<span class="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0"></span>' +
          '<span id="studio-stream-text" class="truncate font-mono">Menghubungkan ke Multi-AI...</span>' +
        '</div>' +
        '<span id="studio-stream-chars" class="font-mono text-[11px] text-emerald-300 shrink-0">0 kar</span>' +
      '</div>' +

      '<div id="studio-pane-preview" class="hidden flex-1 flex flex-col bg-slate-100/80 min-h-[540px]">' +
        '<div class="px-4 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">' +
          '<div class="text-[11px] text-slate-600">' +
            '<strong class="text-slate-900">Pratinjau Dokumen Visual:</strong> Tabel, sintaks model belajar, rumus LaTeX, grafik Chart.js, diagram SVG &amp; ilustrasi tampil langsung di sini.' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-1.5">' +
            '<button type="button" onclick="renderLiveVisualPreviewPane()" class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700">Segarkan</button>' +
            '<button type="button" id="btn-preview-render-images" onclick="renderCurrentStageAiImages()" class="px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-[11px] font-semibold">Render Ilustrasi AI</button>' +
            '<button type="button" onclick="setStudioRightTab(\'editor\')" class="px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold">Edit Teks</button>' +
          '</div>' +
        '</div>' +
        '<div id="studio-preview-canvas" class="flex-1 p-4 sm:p-6 overflow-y-auto"></div>' +
      '</div>' +

      '<div id="studio-pane-editor" class="flex-1 flex flex-col p-4 space-y-2.5">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div class="flex flex-wrap items-center gap-1.5">' +
            '<button type="button" onclick="tidyCurrentStageDocument()" class="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold">Rapikan Otomatis</button>' +
            '<button type="button" onclick="tidyAllStageDocuments()" class="px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold">Rapikan Semua (1–9)</button>' +
            '<button type="button" id="btn-render-ai-images" onclick="renderCurrentStageAiImages()" class="px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-[11px] font-semibold" title="Generate gambar nyata dari blok image-prompt menggunakan API Gemini / OpenAI">Render Ilustrasi AI</button>' +
            '<span class="h-4 w-px bg-slate-200 mx-0.5 hidden sm:inline-block"></span>' +
            '<button type="button" onclick="insertEditorSnippet(\'h2\')" class="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700">+ Judul</button>' +
            '<button type="button" onclick="insertEditorSnippet(\'table\')" class="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700">+ Tabel</button>' +
            '<button type="button" onclick="insertEditorSnippet(\'checklist\')" class="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700">+ Rubrik</button>' +
            '<button type="button" onclick="insertEditorSnippet(\'math\')" class="px-2 py-1 rounded border border-teal-200 bg-teal-50 hover:bg-teal-100 text-[11px] font-semibold text-teal-800" title="Sisipkan contoh rumus Matematika/Fisika LaTeX">+ Rumus</button>' +
            '<button type="button" onclick="insertEditorSnippet(\'chart\')" class="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[11px] font-semibold text-blue-800" title="Sisipkan contoh grafik Chart.js (chart-json)">+ Grafik</button>' +
            '<button type="button" onclick="insertEditorSnippet(\'svg\')" class="px-2 py-1 rounded border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[11px] font-semibold text-indigo-800" title="Sisipkan contoh diagram vektor SVG">+ Diagram</button>' +
            '<button type="button" onclick="insertEditorSnippet(\'quote\')" class="px-2 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[11px] font-semibold text-amber-800" title="Sisipkan kotak Stimulus HOTS / Kutipan">+ Kutipan</button>' +
            '<button type="button" onclick="insertEditorSnippet(\'image\')" class="px-2 py-1 rounded border border-violet-200 bg-violet-50 hover:bg-violet-100 text-[11px] font-semibold text-violet-800" title="Sisipkan blok prompt ilustrasi AI">+ Ilustrasi</button>' +
          '</div>' +
          '<button type="button" onclick="confirmClearCurrentStageDraft()" class="text-[11px] font-medium text-rose-600 hover:text-rose-800">Kosongkan Draf</button>' +
        '</div>' +
        '<textarea id="doc-raw-editor" class="w-full flex-1 min-h-[500px] p-4 font-mono text-xs leading-relaxed rounded-lg border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none resize-y" placeholder="Klik Generate dengan Multi-AI di panel kiri atau tulis langsung konten perangkat ajar di sini..."></textarea>' +
      '</div>' +

      '<div id="studio-pane-summary" class="hidden flex-1 p-4 overflow-y-auto"></div>' +
      '<div id="studio-pane-export" class="hidden flex-1 p-4 overflow-y-auto"></div>';

    const rawEd = U.$('doc-raw-editor');
    if (rawEd) {
      rawEd.addEventListener('input', function () {
        state.stageDrafts[state.currentStageId] = rawEd.value;
        if (editorDebounceTimer) clearTimeout(editorDebounceTimer);
        editorDebounceTimer = setTimeout(function () {
          editorDebounceTimer = null;
          updateDocMetricsStrip();
        }, 180);
      });
    }

    studioMounted = true;
    const initTab = ['preview', 'editor', 'summary', 'export'].includes(state.studioRightTab)
      ? state.studioRightTab
      : 'preview';
    setStudioRightTab(initTab);
  }

  function setStudioRightTab(tabKey) {
    const rawEd = U.$('doc-raw-editor');
    if (rawEd && state.studioRightTab === 'editor' && state.currentStageId) {
      state.stageDrafts[state.currentStageId] = rawEd.value;
    }

    state.studioRightTab = ['preview', 'editor', 'summary', 'export'].includes(tabKey) ? tabKey : 'editor';

    const panes = {
      preview: U.$('studio-pane-preview'),
      editor: U.$('studio-pane-editor'),
      summary: U.$('studio-pane-summary'),
      export: U.$('studio-pane-export')
    };
    const btns = {
      preview: U.$('studio-tab-preview'),
      editor: U.$('studio-tab-editor'),
      summary: U.$('studio-tab-summary'),
      export: U.$('studio-tab-export')
    };

    Object.keys(panes).forEach(function (k) {
      if (panes[k]) panes[k].classList.toggle('hidden', k !== state.studioRightTab);
      if (btns[k]) {
        btns[k].className = k === state.studioRightTab
          ? 'px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-900 shadow-sm'
          : 'px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200';
      }
    });

    renderDesignStudioPanel();
  }

  // ---------------------- 5B. MESIN PRATINJAU VISUAL LANGSUNG (LIVE VISUAL PREVIEW) ----------------------
  function renderInlineRunsToHtml(text) {
    const runs = (AG.exporterCore && typeof AG.exporterCore.parseInlineRuns === 'function')
      ? AG.exporterCore.parseInlineRuns(text)
      : [{ text: String(text || ''), bold: false, italic: false, code: false, math: false }];

    return runs.map(function (r) {
      const safe = U.escapeHtml(r.text || '').replace(/\n/g, '<br/>');
      if (r.code) {
        return '<code class="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px] border border-slate-200">' + safe + '</code>';
      }
      if (r.math) {
        return '<span class="inline-block px-1 py-0.2 rounded bg-teal-50/80 text-teal-950 font-serif italic border border-teal-200/70" title="' + U.escapeHtml(r.tex || '') + '">' + safe + '</span>';
      }
      let out = safe;
      if (r.bold) out = '<strong class="font-semibold text-slate-900">' + out + '</strong>';
      if (r.italic) out = '<em class="italic">' + out + '</em>';
      return out;
    }).join('');
  }

  function buildPreviewKopHtml(school) {
    const s = school || {};
    const px = Math.min(82, Math.max(48, Number(s.logoSize || 68)));
    const rawInst = String(s.instansi || 'DINAS PENDIDIKAN');
    let baris1 = rawInst;
    let baris2 = String(s.instansiCabang || '').trim();
    if (rawInst.indexOf('\n') !== -1) {
      const parts = rawInst.split(/\r?\n/);
      baris1 = (parts[0] || '').trim();
      baris2 = parts.slice(1).join(' ').trim() || baris2;
    }

    const leftLogo = s.logoDinas
      ? '<div class="shrink-0 flex items-center justify-center"><img src="' + s.logoDinas + '" alt="Logo Dinas" style="width:' + px + 'px;height:' + px + 'px;" class="object-contain" /></div>'
      : '';
    const rightLogo = s.logoSekolah
      ? '<div class="shrink-0 flex items-center justify-center"><img src="' + s.logoSekolah + '" alt="Logo Sekolah" style="width:' + px + 'px;height:' + px + 'px;" class="object-contain" /></div>'
      : '';

    return (
      '<div class="border-b-[3px] border-double border-slate-900 pb-3 mb-4 flex items-center justify-between gap-3">' +
        leftLogo +
        '<div class="flex-1 text-center min-w-0 leading-snug">' +
          '<div class="text-[11px] font-bold uppercase tracking-wide text-slate-700">' + U.escapeHtml(baris1) + '</div>' +
          (baris2 ? '<div class="text-[11px] font-bold uppercase tracking-wide text-slate-700">' + U.escapeHtml(baris2) + '</div>' : '') +
          '<div class="text-base sm:text-lg font-extrabold uppercase tracking-tight text-slate-950 mt-0.5">' + U.escapeHtml(s.name || 'NAMA SEKOLAH') + '</div>' +
          '<div class="text-[11px] text-slate-600">' + U.escapeHtml(s.address || '-') + (s.npsn ? (' • NPSN: ' + U.escapeHtml(s.npsn)) : '') + '</div>' +
        '</div>' +
        rightLogo +
      '</div>'
    );
  }

  function buildPreviewIdentityHtml(meta, school) {
    const s = school || {};
    const reg = state.DB.regulation || {};
    const cal = (AG.master && typeof AG.master.computeCalendarStats === 'function')
      ? AG.master.computeCalendarStats()
      : { s1: { jp: 0 }, s2: { jp: 0 }, jpPerWeek: 4, meetPerWeek: 2, jpMinutes: 40 };

    return (
      '<div class="overflow-x-auto mb-4">' +
        '<table class="w-full text-[11px] border-collapse border border-slate-400">' +
          '<tbody>' +
            '<tr>' +
              '<td class="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800 w-[17%]">Satuan Pendidikan</td>' +
              '<td class="border border-slate-400 px-2.5 py-1.5 text-slate-900 w-[33%]">' + U.escapeHtml(s.name || '-') + '</td>' +
              '<td class="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800 w-[17%]">Tahun Ajaran</td>' +
              '<td class="border border-slate-400 px-2.5 py-1.5 text-slate-900 w-[33%]">' + U.escapeHtml((meta.year || s.year || '2026/2027') + ' • ' + (reg.skUtama || 'BKPDM 020/2026')) + '</td>' +
            '</tr>' +
            '<tr>' +
              '<td class="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">Mata Pelajaran</td>' +
              '<td class="border border-slate-400 px-2.5 py-1.5 font-semibold text-slate-950">' + U.escapeHtml(meta.mapel || '-') + '</td>' +
              '<td class="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">Jenjang / Kls / Fase</td>' +
              '<td class="border border-slate-400 px-2.5 py-1.5 text-slate-900">' + U.escapeHtml((meta.jenjang || 'SMP') + ' / Kelas ' + (meta.kelas || '-') + ' / Fase ' + (meta.fase || 'D')) + '</td>' +
            '</tr>' +
            '<tr>' +
              '<td class="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">Guru Pengampu</td>' +
              '<td class="border border-slate-400 px-2.5 py-1.5 text-slate-900">' + U.escapeHtml(meta.teacherName || '-') + '</td>' +
              '<td class="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">Alokasi Kalender</td>' +
              '<td class="border border-slate-400 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800">' + U.escapeHtml(cal.jpPerWeek + ' JP/mgg (' + cal.meetPerWeek + ' pert × ' + cal.jpMinutes + '\') • S1: ' + cal.s1.jp + ' JP | S2: ' + cal.s2.jp + ' JP') + '</td>' +
            '</tr>' +
          '</tbody>' +
        '</table>' +
      '</div>'
    );
  }

  function buildPreviewTtdHtml(meta, school) {
    const s = school || {};
    return (
      '<div class="mt-8 pt-4 grid grid-cols-2 gap-6 text-xs text-slate-900">' +
        '<div>' +
          '<div>Mengetahui,</div>' +
          '<div class="font-semibold">Kepala Sekolah</div>' +
          '<div class="h-14"></div>' +
          '<div class="font-bold underline">' + U.escapeHtml(s.kepsek || '-') + '</div>' +
          '<div class="text-[11px] text-slate-700">NIP. ' + U.escapeHtml(s.kepsekNip || '-') + '</div>' +
        '</div>' +
        '<div>' +
          '<div>' + U.escapeHtml((s.city || 'Kota') + ', Tahun Ajaran ' + (meta.year || s.year || '2026/2027')) + '</div>' +
          '<div class="font-semibold">Guru Mata Pelajaran</div>' +
          '<div class="h-14"></div>' +
          '<div class="font-bold underline">' + U.escapeHtml(meta.teacherName || '-') + '</div>' +
          '<div class="text-[11px] text-slate-700">NIP. ' + U.escapeHtml(meta.teacherNip || '-') + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function buildPromesPreviewSemesterHtml(semNum, semLabel, months, alloc) {
    const st = alloc.stats;
    const statusBg = {
      STS: 'background:#fde047;color:#713f12;',
      ASAS: 'background:#93c5fd;color:#1e3a8a;',
      LB: 'background:#fca5a5;color:#7f1d1d;',
      KG: 'background:#cbd5e1;color:#334155;'
    };
    const statusShort = { STS: 'ST', ASAS: 'AS', LB: 'LB', KG: 'KG' };

    const monthHeaders = (months || []).map(function (m, mIdx) {
      const bg = mIdx % 2 === 0 ? '#1e3a8a' : '#0f766e';
      const title = String(m.month || ('BLN ' + (mIdx + 1))).toUpperCase().replace(/\s+\d{4}$/, '');
      return '<th colspan="5" style="background:' + bg + ';color:#fff;" class="border border-slate-500 px-1 py-1 text-center font-bold text-[10px]">' + U.escapeHtml(title) + '</th>';
    }).join('');

    let weekHeaders = '';
    for (let mIdx = 0; mIdx < (months || []).length; mIdx++) {
      for (let w = 1; w <= 5; w++) {
        weekHeaders += '<th class="border border-slate-400 bg-slate-100 text-slate-800 px-0.5 py-0.5 text-center font-mono text-[9px] w-5">' + w + '</th>';
      }
    }

    const rowsHtml = (alloc.items || []).map(function (it, idx) {
      let cells = '';
      for (let sIdx = 0; sIdx < alloc.slots.length; sIdx++) {
        const sl = alloc.slots[sIdx];
        const jpHere = it.weekAlloc[sIdx] || 0;
        if (sl.status === 'EF') {
          if (jpHere > 0) {
            const bg = it.colorAlt ? '#6ee7b7' : '#86efac';
            cells += '<td style="background:' + bg + ';color:#052e16;" class="border border-slate-400 text-center font-mono font-bold text-[9.5px] px-0.5 py-1">' + jpHere + '</td>';
          } else {
            cells += '<td class="border border-slate-300 text-center text-slate-300 text-[9px]">·</td>';
          }
        } else {
          const sty = statusBg[sl.status] || statusBg.LB;
          const lbl = idx === 0 ? (statusShort[sl.status] || sl.status) : '';
          cells += '<td style="' + sty + '" class="border border-slate-400 text-center font-mono font-bold text-[8.5px] px-0.5">' + lbl + '</td>';
        }
      }

      return '<tr class="hover:bg-slate-50/70">' +
        '<td class="border border-slate-400 px-1 py-1 text-center font-mono text-[10px]">' + (idx + 1) + '</td>' +
        '<td class="border border-slate-400 px-1.5 py-1 text-center font-mono font-bold text-[10px] whitespace-nowrap">' + U.escapeHtml(it.kode) + '</td>' +
        '<td class="border border-slate-400 px-2 py-1 text-[10.5px] min-w-[180px]">' +
          '<div class="font-semibold text-slate-900">' + U.escapeHtml(it.materi) + '</div>' +
          ((it.tp && it.tp !== it.materi) ? '<div class="text-[9.5px] text-slate-600">' + U.escapeHtml(it.tp) + '</div>' : '') +
        '</td>' +
        '<td class="border border-slate-400 px-1 py-1 text-center font-mono text-[9.5px] whitespace-nowrap">' + it.pertemuan + '<br/><span class="text-slate-500">' + U.escapeHtml(it.pertRange) + '</span></td>' +
        '<td class="border border-slate-400 px-1 py-1 text-center font-mono text-[9.5px] whitespace-nowrap">' + U.escapeHtml(it.jpPerPertLabel) + '</td>' +
        '<td class="border border-slate-400 px-1 py-1 text-center font-mono font-bold text-[10px]">' + it.jp + '</td>' +
        cells +
      '</tr>';
    }).join('');

    let totalCells = '';
    for (let sIdx = 0; sIdx < alloc.slots.length; sIdx++) {
      const sl = alloc.slots[sIdx];
      if (sl.status === 'EF') {
        totalCells += '<td style="background:#bbf7d0;color:#052e16;" class="border border-slate-400 text-center font-mono font-bold text-[9.5px] py-1">' + sl.totalJpAssigned + '</td>';
      } else {
        const sty = statusBg[sl.status] || statusBg.LB;
        totalCells += '<td style="' + sty + '" class="border border-slate-400 text-center font-mono font-bold text-[8.5px] py-1">' + (statusShort[sl.status] || sl.status) + '</td>';
      }
    }

    return (
      '<div class="mt-4 space-y-2">' +
        '<h2 class="text-xs sm:text-sm font-bold text-slate-900 border-l-4 border-indigo-800 pl-2.5 py-0.5">' + U.escapeHtml(semLabel) + '</h2>' +
        '<div class="overflow-x-auto border border-slate-400 rounded">' +
          '<table class="w-full border-collapse text-left">' +
            '<thead>' +
              '<tr>' +
                '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1 py-1 text-center text-[10px]">No</th>' +
                '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1.5 py-1 text-center text-[10px]">Kode</th>' +
                '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-2 py-1 text-center text-[10px]">Tujuan Pembelajaran / Materi Pokok</th>' +
                '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1 py-1 text-center text-[10px]">Pert.</th>' +
                '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1 py-1 text-center text-[10px]">JP/P</th>' +
                '<th rowspan="2" class="border border-slate-500 bg-slate-800 text-white px-1 py-1 text-center text-[10px]">JP</th>' +
                monthHeaders +
              '</tr>' +
              '<tr>' + weekHeaders + '</tr>' +
            '</thead>' +
            '<tbody>' +
              rowsHtml +
              '<tr class="bg-slate-200 font-bold text-slate-900">' +
                '<td colspan="3" class="border border-slate-400 px-2 py-1.5 text-right text-[10px]">JUMLAH TOTAL SEMESTER ' + semNum + ' (' + st.efWeeks + ' Mgg EF × ' + st.jpPerWeek + ' JP)</td>' +
                '<td class="border border-slate-400 px-1 py-1.5 text-center font-mono text-[10px]">' + st.totalSemMeetings + '</td>' +
                '<td class="border border-slate-400 px-1 py-1.5 text-center font-mono text-[9.5px]">' + U.escapeHtml(st.meetPatternLabel) + '</td>' +
                '<td class="border border-slate-400 px-1 py-1.5 text-center font-mono text-[10px]">' + st.totalSemJp + '</td>' +
                totalCells +
              '</tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +
        '<div class="flex flex-wrap gap-1.5 text-[10px]">' +
          '<span class="promes-chip promes-chip-ef">Hijau = EF (' + st.efWeeks + ' mgg)</span>' +
          '<span class="promes-chip promes-chip-sts">Kuning = STS (' + st.stsWeeks + ')</span>' +
          '<span class="promes-chip promes-chip-asas">Biru = ASAS (' + st.asasWeeks + ')</span>' +
          '<span class="promes-chip promes-chip-lb">Merah = Libur (' + st.lbWeeks + ')</span>' +
          '<span class="promes-chip promes-chip-kg">Abu = Kegiatan (' + st.kgWeeks + ')</span>' +
        '</div>' +
      '</div>'
    );
  }

  function buildRenderedBlocksPreviewHtml(blocks) {
    let html = '';
    let figCounter = 0;

    (blocks || []).forEach(function (b) {
      if (!b || !b.type) return;

      if (b.type === 'heading') {
        const cleanH = (AG.exporterCore && AG.exporterCore.stripMarkdownInline)
          ? AG.exporterCore.stripMarkdownInline(b.text)
          : b.text;
        if (b.level === 1) {
          html += '<h1 class="text-base sm:text-lg font-extrabold text-center uppercase text-slate-950 border-b-2 border-slate-900 pb-1.5 mt-2 mb-3">' + U.escapeHtml(cleanH) + '</h1>';
        } else if (b.level === 2) {
          html += '<h2 class="text-sm sm:text-[15px] font-bold text-slate-950 border-l-4 border-indigo-800 bg-indigo-50/50 pl-3 pr-2 py-1.5 rounded-r mt-5 mb-2.5">' + U.escapeHtml(cleanH) + '</h2>';
        } else if (b.level === 3) {
          html += '<h3 class="text-xs sm:text-[13px] font-bold text-indigo-950 mt-4 mb-1.5 pb-0.5 border-b border-slate-200">' + U.escapeHtml(cleanH) + '</h3>';
        } else {
          html += '<h4 class="text-xs font-bold text-slate-800 mt-3 mb-1">' + U.escapeHtml(cleanH) + '</h4>';
        }
      } else if (b.type === 'paragraph') {
        html += '<p class="text-xs sm:text-[13px] leading-relaxed text-slate-800 mb-2.5">' + renderInlineRunsToHtml(b.text) + '</p>';
      } else if (b.type === 'blockquote') {
        const qMeta = b.meta ||
          (AG.visualEngine && typeof AG.visualEngine.classifyBlockquote === 'function'
            ? AG.visualEngine.classifyBlockquote(b.text)
            : { label: '', fillHex: 'F8FAFC', accentHex: '1E3A8A', italic: false });
        const qLines = String(b.text || '').split('\n').filter(Boolean).map(function (ln) {
          return '<p class="mb-1 last:mb-0">' + renderInlineRunsToHtml(ln) + '</p>';
        }).join('');
        html +=
          '<div style="background:#' + (qMeta.fillHex || 'F8FAFC') + ';border-left:4px solid #' + (qMeta.accentHex || '1E3A8A') + ';" ' +
            'class="rounded-r-lg border border-slate-200 px-3.5 py-2.5 my-3 text-xs sm:text-[12.5px] leading-relaxed text-slate-800 ' + (qMeta.italic ? 'italic' : '') + '">' +
            (qMeta.label
              ? '<div style="color:#' + (qMeta.accentHex || '1E3A8A') + ';" class="text-[10px] font-extrabold uppercase tracking-wider mb-1 not-italic">' + U.escapeHtml(qMeta.label) + '</div>'
              : '') +
            qLines +
          '</div>';
      } else if (b.type === 'math-block') {
        if (b.renderedAsset && b.renderedAsset.dataUrl) {
          html +=
            '<div class="my-3 py-2.5 px-3 rounded-lg bg-slate-50/80 border border-slate-200 flex justify-center overflow-x-auto">' +
              '<img src="' + b.renderedAsset.dataUrl + '" alt="Rumus Matematika/Fisika" style="max-height:140px;" class="object-contain max-w-full" />' +
            '</div>';
        } else {
          const readable = (AG.exporterCore && AG.exporterCore.formatLatexReadable)
            ? AG.exporterCore.formatLatexReadable(b.tex)
            : String(b.tex || '');
          html += '<div class="my-3 py-2.5 px-4 rounded-lg bg-teal-50/60 border border-teal-200 text-center font-serif italic text-sm text-teal-950">' + U.escapeHtml(readable) + '</div>';
        }
      } else if (b.type === 'chart' || b.type === 'svg-diagram' || b.type === 'image-prompt') {
        figCounter++;
        const kindLabel = b.type === 'chart'
          ? 'Grafik'
          : (b.type === 'svg-diagram' ? 'Diagram' : 'Gambar');
        const capRaw = String(b.caption || (b.renderedAsset && b.renderedAsset.caption) || '').trim();
        const fullCap = kindLabel + ' ' + figCounter + (capRaw ? ('. ' + capRaw) : '');
        const isPlaceholderImg = b.type === 'image-prompt' && b.renderedAsset && b.renderedAsset.kind === 'ai-image-placeholder';

        if (b.renderedAsset && b.renderedAsset.dataUrl) {
          html +=
            '<figure class="my-4 p-3 rounded-xl border border-slate-200 bg-white shadow-xs flex flex-col items-center">' +
              '<img src="' + b.renderedAsset.dataUrl + '" alt="' + U.escapeHtml(fullCap) + '" class="max-w-full max-h-[340px] object-contain rounded border border-slate-100" />' +
              '<figcaption class="mt-2 text-[11px] italic text-slate-600 text-center">' + U.escapeHtml(fullCap) + '</figcaption>' +
              (isPlaceholderImg
                ? '<div class="mt-2 flex items-center gap-2">' +
                    '<button type="button" onclick="renderCurrentStageAiImages()" class="px-3 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold shadow-xs">✨ Generate Foto Ilustrasi AI Nyata</button>' +
                  '</div>'
                : '') +
            '</figure>';
        } else {
          html +=
            '<div class="my-3 p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 text-center">' +
              '<strong>' + U.escapeHtml(fullCap) + '</strong>' +
              (b.renderError ? (' — ' + U.escapeHtml(b.renderError)) : '') +
            '</div>';
        }
      } else if (b.type === 'list') {
        const tag = b.ordered ? 'ol' : 'ul';
        const listCls = b.ordered ? 'list-decimal' : 'list-disc';
        html += '<' + tag + ' class="' + listCls + ' pl-5 space-y-1 text-xs sm:text-[13px] leading-relaxed text-slate-800 mb-3">' +
          (b.items || []).map(function (it) {
            return '<li>' + renderInlineRunsToHtml(it) + '</li>';
          }).join('') +
        '</' + tag + '>';
      } else if (b.type === 'table') {
        const colCount = Math.max(1, (b.headers || []).length);
        const thHtml = (b.headers || []).map(function (h) {
          const isCenter = AG.exporterCore && AG.exporterCore.isCenterColumnHeader(h);
          const cleanH = (AG.exporterCore && AG.exporterCore.stripMarkdownInline)
            ? AG.exporterCore.stripMarkdownInline(h)
            : h;
          return '<th class="border border-slate-400 bg-slate-200/80 px-2.5 py-2 font-bold text-slate-900 ' + (isCenter ? 'text-center' : 'text-left') + '">' + U.escapeHtml(cleanH) + '</th>';
        }).join('');

        const trHtml = (b.rows || []).map(function (row, rIdx) {
          const rowBg = rIdx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white';
          let tds = '';
          for (let cIdx = 0; cIdx < colCount; cIdx++) {
            const isCenter = AG.exporterCore && AG.exporterCore.isCenterColumnHeader(b.headers[cIdx]);
            const val = row[cIdx] != null ? row[cIdx] : '';
            tds += '<td class="border border-slate-400 px-2.5 py-1.5 align-top ' + (isCenter ? 'text-center' : 'text-left') + '">' + renderInlineRunsToHtml(val) + '</td>';
          }
          return '<tr class="' + rowBg + '">' + tds + '</tr>';
        }).join('');

        html +=
          '<div class="overflow-x-auto my-3">' +
            '<table class="w-full border-collapse border border-slate-400 text-[11.5px] leading-snug">' +
              '<thead><tr>' + thHtml + '</tr></thead>' +
              '<tbody>' + trHtml + '</tbody>' +
            '</table>' +
          '</div>';
      } else if (b.type === 'code') {
        html +=
          '<pre class="my-3 p-3 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto"><code>' +
            U.escapeHtml(b.text || '') +
          '</code></pre>';
      } else if (b.type === 'hr') {
        html += '<hr class="my-4 border-t border-slate-300" />';
      }
    });

    return html;
  }

  /**
   * Merender konten tahap aktif secara visual (bukan script mentah) di Tab Pratinjau Visual,
   * lengkap dengan MathJax 300 DPI, grafik Chart.js, diagram SVG, ilustrasi AI & PROMES warna.
   */
  async function renderLiveVisualPreviewPane() {
    const canvas = U.$('studio-preview-canvas');
    if (!canvas) return;

    const myToken = ++previewRenderToken;
    const stageId = state.currentStageId;
    const rawMd = String(state.stageDrafts[stageId] || '').trim();

    if (!rawMd) {
      canvas.innerHTML =
        '<div class="h-full min-h-[420px] flex flex-col items-center justify-center text-center bg-white rounded-xl border border-dashed border-slate-300 p-8">' +
          '<div class="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl font-bold mb-3">📄</div>' +
          '<div class="text-sm font-bold text-slate-800">Belum Ada Dokumen untuk Ditampilkan</div>' +
          '<p class="text-xs text-slate-500 mt-1 max-w-md">Klik <strong>Generate dengan Multi-AI</strong> di panel kiri (atau tulis di tab <strong>Editor &amp; Perapian</strong>). Setelah selesai, Modul Ajar lengkap bersintaks, tabel, rumus, grafik &amp; diagram akan langsung tampil visual rapi di sini.</p>' +
        '</div>';
      return;
    }

    canvas.innerHTML =
      '<div class="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500 space-y-2">' +
        '<div class="inline-block w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>' +
        '<div>Merender pratinjau visual (tabel, rumus LaTeX, grafik &amp; diagram SVG)...</div>' +
      '</div>';

    try {
      const school = state.DB.school || {};
      const showKop = U.$('toggle-kop-surat') ? Boolean(U.$('toggle-kop-surat').checked) : true;
      const meta = (AG.exporterCore && typeof AG.exporterCore.buildExportFileMeta === 'function')
        ? AG.exporterCore.buildExportFileMeta(stageId)
        : Object.assign({ stageTitle: stageId.toUpperCase(), year: school.year || '2026/2027' }, getActiveContext());
      const fontCls = school.docFont === 'serif' ? 'font-serif' : 'font-sans';

      let bodyHtml = '';

      if (stageId === 'promes' && AG.exporter && typeof AG.exporter.buildPromesModelFromMarkdown === 'function') {
        const pm = AG.exporter.buildPromesModelFromMarkdown(rawMd);
        bodyHtml += '<h1 class="text-base sm:text-lg font-extrabold text-center uppercase text-slate-950 border-b-2 border-slate-900 pb-1.5 mt-1 mb-3">PROGRAM SEMESTER (PROMES)</h1>';
        bodyHtml += buildPreviewIdentityHtml(meta, school);
        bodyHtml += buildPromesPreviewSemesterHtml(1, 'A. SEMESTER 1 (GANJIL)', pm.sem1Months, pm.alloc1);
        bodyHtml += buildPromesPreviewSemesterHtml(2, 'B. SEMESTER 2 (GENAP)', pm.sem2Months, pm.alloc2);
        if (pm.catatan) {
          bodyHtml += '<div class="mt-4 p-3 rounded-r-lg border border-teal-200 border-l-4 border-l-teal-700 bg-teal-50/70 text-xs text-teal-950"><strong>Catatan Pelaksanaan:</strong> ' + U.escapeHtml(pm.catatan) + '</div>';
        }
        if (pm.tailMarkdown && AG.exporterCore) {
          const tailBlocks = AG.exporterCore.parseMarkdownToBlocks(pm.tailMarkdown);
          if (AG.visualEngine && typeof AG.visualEngine.preRenderBlocksForExport === 'function') {
            await AG.visualEngine.preRenderBlocksForExport(tailBlocks, { autoGenerateMissingImages: false });
          }
          bodyHtml += buildRenderedBlocksPreviewHtml(tailBlocks);
        }
      } else {
        const blocks = (AG.exporterCore && typeof AG.exporterCore.parseMarkdownToBlocks === 'function')
          ? AG.exporterCore.parseMarkdownToBlocks(rawMd)
          : [{ type: 'paragraph', text: rawMd }];

        if (AG.visualEngine && typeof AG.visualEngine.preRenderBlocksForExport === 'function') {
          await AG.visualEngine.preRenderBlocksForExport(blocks, { autoGenerateMissingImages: false });
        }

        if (blocks.length > 0 && blocks[0].type === 'heading' && blocks[0].level === 1) {
          bodyHtml += buildRenderedBlocksPreviewHtml([blocks[0]]);
          bodyHtml += buildPreviewIdentityHtml(meta, school);
          bodyHtml += buildRenderedBlocksPreviewHtml(blocks.slice(1));
        } else {
          bodyHtml += '<h1 class="text-base sm:text-lg font-extrabold text-center uppercase text-slate-950 border-b-2 border-slate-900 pb-1.5 mt-1 mb-3">' + U.escapeHtml(String(meta.stageTitle || stageId).toUpperCase()) + '</h1>';
          bodyHtml += buildPreviewIdentityHtml(meta, school);
          bodyHtml += buildRenderedBlocksPreviewHtml(blocks);
        }
      }

      // Batalkan penulisan DOM jika pengguna sudah berpindah tahap/tab saat async masih berjalan
      if (myToken !== previewRenderToken || state.studioRightTab !== 'preview') return;

      canvas.innerHTML =
        '<div class="max-w-[920px] mx-auto bg-white rounded-xl border border-slate-300 shadow-sm p-5 sm:p-8 ' + fontCls + '">' +
          (showKop ? buildPreviewKopHtml(school) : '') +
          bodyHtml +
          (showKop ? buildPreviewTtdHtml(meta, school) : '') +
        '</div>';
    } catch (err) {
      if (myToken !== previewRenderToken) return;
      console.error('[LiveVisualPreview] Error:', err);
      canvas.innerHTML =
        '<div class="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-900">' +
          '<strong>Gagal merender pratinjau visual:</strong> ' + U.escapeHtml((err && err.message) ? err.message : String(err)) +
        '</div>';
    }
  }

  function updateDocMetricsStrip() {
    const md = String(state.stageDrafts[state.currentStageId] || '');
    const trimmed = md.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const tableHits = (trimmed.match(/\n[ \t]*\|(?:[ \t]*:?-{2,}:?[ \t]*\|)+/g) || []).length;
    let visSuffix = '';
    const renderImgBtns = [U.$('btn-render-ai-images'), U.$('btn-preview-render-images')].filter(Boolean);

    if (AG.visualEngine && typeof AG.visualEngine.inspectVisualElementsInMarkdown === 'function') {
      const vis = AG.visualEngine.inspectVisualElementsInMarkdown(trimmed);
      const totalFormulas = vis.blockFormulas + vis.inlineFormulas;
      const totalVisuals = vis.charts + vis.svgDiagrams + vis.imagePrompts;
      if (totalFormulas > 0 || totalVisuals > 0) {
        visSuffix = ' • ' + totalFormulas + ' rumus • ' + totalVisuals + ' visual';
      }
      renderImgBtns.forEach(function (btn) {
        if (btn.disabled) return;
        const pendingImgs = Math.max(0, vis.imagePrompts - vis.cachedImages);
        if (pendingImgs > 0) {
          btn.textContent = 'Render Ilustrasi AI (' + pendingImgs + ')';
          btn.className = 'px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold';
        } else if (vis.imagePrompts > 0) {
          btn.textContent = 'Ilustrasi AI Siap (' + vis.cachedImages + '/' + vis.imagePrompts + ')';
          btn.className = 'px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold';
        } else {
          btn.textContent = 'Render Ilustrasi AI';
          btn.className = 'px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold';
        }
      });
    }

    U.setText(
      'studio-doc-metrics',
      words.toLocaleString('id-ID') + ' kata • ' + tableHits + ' tabel' + visSuffix + ' • ' + trimmed.length.toLocaleString('id-ID') + ' kar'
    );

    if (AG.exporter && typeof AG.exporter.detectDocumentExportSpecs === 'function') {
      const specs = AG.exporter.detectDocumentExportSpecs(state.currentStageId, trimmed);
      U.setText('studio-orient-badge', specs.sizeKey + ' • ' + specs.reason);
    }
  }

  function evaluateStageQuality(stageId, md) {
    const text = String(md || '').trim();
    const checks = [];
    const hasHeading = /^#{1,3}\s+/m.test(text);
    const hasTable = /\n[ \t]*\|(?:[ \t]*:?-{2,}:?[ \t]*\|)+/.test('\n' + text);

    checks.push({ label: 'Isi dokumen mencukupi (> 150 karakter)', ok: text.length > 150 });
    checks.push({ label: 'Struktur heading resmi (H1/H2/H3)', ok: hasHeading });

    if (stageId === 'promes') {
      const hasJson = new RegExp(FENCE + '(?:promes-json|json)', 'i').test(text);
      checks.push({ label: 'Blok matriks PROMES deterministik (promes-json)', ok: hasJson || hasTable });
      checks.push({ label: 'Mencakup Semester 1 & Semester 2', ok: /sem1|semester\s*1/i.test(text) && /sem2|semester\s*2/i.test(text) });
    } else if (stageId === 'modul') {
      checks.push({ label: 'Memuat Tabel Skenario Sintaks Model Pembelajaran & Deep Learning', ok: /sintaks\s*1|fase\s*sintaks/i.test(text) && /memahami/i.test(text) && /mengaplikasi/i.test(text) && /merefleksi/i.test(text) });
      checks.push({ label: 'Memuat Pemetaan Diferensiasi 3 Kelompok Kesiapan Murid', ok: /diferensiasi/i.test(text) && /perlu\s*bimbingan|cakap|mahir/i.test(text) });
      checks.push({ label: 'Memuat Asesmen Autentik, Soal Sumatif & Rubrik KKTP 4 Skala', ok: /asesmen/i.test(text) && /rubrik|kktp/i.test(text) && hasTable });
      checks.push({ label: 'Memuat Pengayaan/Remedial, Refleksi & Lampiran (Glosarium/Pustaka)', ok: /remedial/i.test(text) && /refleksi/i.test(text) && /glosarium|daftar\s*pustaka/i.test(text) });
    } else if (stageId === 'lkpd') {
      checks.push({ label: 'Memuat Identitas Siswa & Petunjuk Kerja', ok: /identitas|nama|kelompok|petunjuk/i.test(text) });
      checks.push({ label: 'Memuat Aktivitas & Refleksi / Rubrik', ok: /aktivitas|refleksi|rubrik/i.test(text) });
    } else if (stageId === 'quiz' || stageId === 'asas') {
      checks.push({ label: 'Memuat Tabel Kisi-Kisi Soal', ok: /kisi-kisi|indikator|kognitif/i.test(text) && hasTable });
      checks.push({ label: 'Memuat Kunci Jawaban & Pedoman Penskoran', ok: /kunci\s*jawaban|penskoran|skor/i.test(text) });
    } else {
      checks.push({ label: 'Memuat Tabel Terstruktur (Markdown GFM)', ok: hasTable });
      checks.push({ label: 'Selaras Acuan Regulasi / Dimensi Profil', ok: /profil|dimensi|elemen|tujuan|alokasi|jp/i.test(text) });
    }

    const passed = checks.filter(function (c) { return c.ok; }).length;
    return {
      checks: checks,
      passed: passed,
      total: checks.length,
      pct: checks.length ? Math.round((passed / checks.length) * 100) : 0
    };
  }

  function buildSummaryPaneHtml() {
    const md = String(state.stageDrafts[state.currentStageId] || '');
    const q = evaluateStageQuality(state.currentStageId, md);
    const cal = (AG.master && typeof AG.master.computeCalendarStats === 'function')
      ? AG.master.computeCalendarStats()
      : { s1: { efWeeks: 0, meetings: 0, jp: 0 }, s2: { efWeeks: 0, meetings: 0, jp: 0 } };

    let promesCard = '';
    if (state.currentStageId === 'promes' && md.trim() && AG.exporter && typeof AG.exporter.buildPromesModelFromMarkdown === 'function') {
      try {
        const pm = AG.exporter.buildPromesModelFromMarkdown(md);
        const s1 = pm.alloc1.stats;
        const s2 = pm.alloc2.stats;
        promesCard =
          '<div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">' +
            '<div class="text-xs font-bold text-emerald-950">Validasi Matriks PROMES Deterministik (Sinkron Kalender EF)</div>' +
            '<div class="flex flex-wrap gap-2 text-[11px]">' +
              '<span class="promes-chip promes-chip-ef">Sem 1: ' + s1.efWeeks + ' EF • ' + s1.totalSemMeetings + ' Pert • ' + s1.totalSemJp + ' JP (' + pm.alloc1.items.length + ' TP)</span>' +
              '<span class="promes-chip promes-chip-ef">Sem 2: ' + s2.efWeeks + ' EF • ' + s2.totalSemMeetings + ' Pert • ' + s2.totalSemJp + ' JP (' + pm.alloc2.items.length + ' TP)</span>' +
              '<span class="promes-chip promes-chip-sts">STS: ' + (s1.stsWeeks + s2.stsWeeks) + ' mgg</span>' +
              '<span class="promes-chip promes-chip-asas">ASAS: ' + (s1.asasWeeks + s2.asasWeeks) + ' mgg</span>' +
              '<span class="promes-chip promes-chip-lb">Libur: ' + (s1.lbWeeks + s2.lbWeeks) + ' mgg</span>' +
            '</div>' +
            '<p class="text-[11px] text-emerald-900/80">Matriks 36 kolom penuh warna + rincian jadwal pertemuan langsung tampil di tab <strong>Pratinjau Visual</strong> dan otomatis <strong>Landscape</strong> pada DOCX dan PDF.</p>' +
          '</div>';
      } catch (_) {}
    }

    const doneStages = CONST.PIPELINE_STAGES.filter(function (s) {
      return Boolean(state.stageDrafts[s.id] && state.stageDrafts[s.id].trim());
    }).length;

    let visualCard = '';
    if (AG.visualEngine && typeof AG.visualEngine.inspectVisualElementsInMarkdown === 'function') {
      const vis = AG.visualEngine.inspectVisualElementsInMarkdown(md);
      const pendingImgs = Math.max(0, vis.imagePrompts - vis.cachedImages);
      if (vis.blockFormulas || vis.inlineFormulas || vis.charts || vis.svgDiagrams || vis.imagePrompts) {
        visualCard =
          '<div class="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-2.5">' +
            '<div class="flex flex-wrap items-center justify-between gap-2">' +
              '<div class="text-xs font-bold text-indigo-950">Inspektor Visual, Grafik &amp; Formula Matematika/Fisika</div>' +
              (vis.imagePrompts > 0
                ? '<button type="button" onclick="renderCurrentStageAiImages()" class="px-2.5 py-1 rounded-lg ' +
                    (pendingImgs > 0 ? 'bg-violet-600 hover:bg-violet-700' : 'bg-emerald-600 hover:bg-emerald-700') +
                    ' text-white text-[11px] font-semibold">' +
                    (pendingImgs > 0 ? ('Render ' + pendingImgs + ' Ilustrasi AI Sekarang') : ('Semua Ilustrasi Siap (' + vis.cachedImages + ')')) +
                  '</button>'
                : '') +
            '</div>' +
            '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">' +
              '<div class="bg-white rounded-lg border border-indigo-200 p-2">' +
                '<div class="text-[10px] text-slate-500 uppercase font-semibold">Formula LaTeX</div>' +
                '<div class="font-mono font-bold text-teal-700">' + vis.blockFormulas + ' blok • ' + vis.inlineFormulas + ' inline</div>' +
              '</div>' +
              '<div class="bg-white rounded-lg border border-indigo-200 p-2">' +
                '<div class="text-[10px] text-slate-500 uppercase font-semibold">Grafik Chart.js</div>' +
                '<div class="font-mono font-bold text-blue-700">' + vis.charts + ' grafik</div>' +
              '</div>' +
              '<div class="bg-white rounded-lg border border-indigo-200 p-2">' +
                '<div class="text-[10px] text-slate-500 uppercase font-semibold">Diagram SVG</div>' +
                '<div class="font-mono font-bold text-indigo-700">' + vis.svgDiagrams + ' diagram</div>' +
              '</div>' +
              '<div class="bg-white rounded-lg border border-indigo-200 p-2">' +
                '<div class="text-[10px] text-slate-500 uppercase font-semibold">Ilustrasi AI</div>' +
                '<div class="font-mono font-bold ' + (pendingImgs > 0 ? 'text-amber-700' : 'text-emerald-700') + '">' + vis.cachedImages + '/' + vis.imagePrompts + ' siap</div>' +
              '</div>' +
            '</div>' +
            '<p class="text-[11px] text-indigo-900/80">Formula <code>$$...$$</code>, grafik <code>chart-json</code>, diagram <code>svg-diagram</code>, dan ilustrasi AI tampil langsung di <strong>Pratinjau Visual</strong> serta tertanam tajam (300 DPI) saat ekspor <strong>DOCX</strong> &amp; <strong>PDF</strong>.</p>' +
          '</div>';
      }
    }

    return '<div class="space-y-4">' +
      '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">' +
        '<div class="rounded-lg border border-slate-200 bg-slate-50 p-3">' +
          '<div class="text-[10px] font-bold uppercase text-slate-500">Skor Kelengkapan</div>' +
          '<div class="text-xl font-bold font-mono text-indigo-700 mt-0.5">' + q.pct + '%</div>' +
          '<div class="text-[11px] text-slate-500">' + q.passed + ' dari ' + q.total + ' indikator terpenuhi</div>' +
        '</div>' +
        '<div class="rounded-lg border border-slate-200 bg-slate-50 p-3">' +
          '<div class="text-[10px] font-bold uppercase text-slate-500">Progres 9 Tahap</div>' +
          '<div class="text-xl font-bold font-mono text-emerald-700 mt-0.5">' + doneStages + ' / 9</div>' +
          '<div class="text-[11px] text-slate-500">Tahap siap diunduh DOCX/PDF</div>' +
        '</div>' +
        '<div class="rounded-lg border border-slate-200 bg-slate-50 p-3">' +
          '<div class="text-[10px] font-bold uppercase text-slate-500">Beban Kalender (' + U.escapeHtml(cal.academicYear || (state.DB.school && state.DB.school.year) || '2026/2027') + ')</div>' +
          '<div class="text-xl font-bold font-mono text-slate-900 mt-0.5">' + (cal.s1.jp + cal.s2.jp) + ' JP</div>' +
          '<div class="text-[11px] text-slate-500">' + (cal.s1.meetings + cal.s2.meetings) + ' pert/thn' + (cal.totalGlobalDays ? (' • ' + cal.totalGlobalDays + ' hr global') : '') + '</div>' +
        '</div>' +
      '</div>' +
      promesCard +
      visualCard +
      '<div class="rounded-xl border border-slate-200 p-4 space-y-2">' +
        '<div class="text-xs font-bold text-slate-900">Daftar Cek Mutu Tahap Aktif</div>' +
        '<ul class="space-y-1.5 text-xs">' +
          q.checks.map(function (c) {
            return '<li class="flex items-center gap-2">' +
              '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold ' + (c.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800') + '">' + (c.ok ? 'OK' : 'CEK') + '</span>' +
              '<span class="' + (c.ok ? 'text-slate-700' : 'text-slate-500') + '">' + U.escapeHtml(c.label) + '</span>' +
            '</li>';
          }).join('') +
        '</ul>' +
      '</div>' +
    '</div>';
  }

  function buildExportCenterPaneHtml() {
    const readyIds = CONST.PIPELINE_STAGES
      .filter(function (s) { return Boolean(state.stageDrafts[s.id] && state.stageDrafts[s.id].trim()); })
      .map(function (s) { return s.id; });

    const allChecked = readyIds.length > 0 && readyIds.every(function (id) {
      return !exportDeselectedStages.has(id);
    });

    const rowsHtml = CONST.PIPELINE_STAGES.map(function (s) {
      const md = String(state.stageDrafts[s.id] || '').trim();
      const isReady = md.length > 0;
      const checked = isReady && !exportDeselectedStages.has(s.id);
      const words = isReady ? md.split(/\s+/).length : 0;
      const orientInfo = (isReady && AG.exporter && typeof AG.exporter.detectDocumentExportSpecs === 'function')
        ? AG.exporter.detectDocumentExportSpecs(s.id, md)
        : null;

      return '<tr class="hover:bg-slate-50">' +
        '<td class="py-2 px-3">' +
          '<input type="checkbox" ' + (checked ? 'checked' : '') + ' ' + (!isReady ? 'disabled' : '') +
          ' onchange="toggleExportStageCheckbox(\'' + s.id + '\', this.checked)" class="rounded border-slate-300 text-indigo-600" />' +
        '</td>' +
        '<td class="py-2 px-3 font-semibold text-slate-900">' + s.step + '. ' + U.escapeHtml(s.title) + '</td>' +
        '<td class="py-2 px-3">' +
          (isReady
            ? '<span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">Siap (' + words + ' kata)</span>'
            : '<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px]">Kosong</span>') +
        '</td>' +
        '<td class="py-2 px-3 text-[11px] font-mono text-slate-600">' +
          (orientInfo ? (orientInfo.sizeKey + ' ' + (orientInfo.orientation === 'landscape' ? 'Landscape' : 'Portrait')) : '-') +
        '</td>' +
        '<td class="py-2 px-3 text-right whitespace-nowrap">' +
          (isReady
            ? '<button type="button" onclick="downloadStageDocxById(\'' + s.id + '\')" class="text-blue-600 hover:text-blue-800 font-semibold mr-2">DOCX</button>' +
              '<button type="button" onclick="downloadStagePdfById(\'' + s.id + '\')" class="text-rose-600 hover:text-rose-800 font-semibold">PDF</button>'
            : '<button type="button" onclick="selectPipelineStage(\'' + s.id + '\'); setStudioRightTab(\'editor\');" class="text-indigo-600 hover:text-indigo-800 font-medium">Buat →</button>') +
        '</td>' +
      '</tr>';
    }).join('');

    return '<div class="space-y-4">' +
      '<div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">' +
        '<div>' +
          '<div class="text-xs font-bold text-slate-900">Pusat Unduh Paket Perangkat Ajar (.ZIP)</div>' +
          '<div class="text-[11px] text-slate-500">Pilih dokumen parsial atau kemas seluruh tahap siap pakai dalam 1 file .ZIP (DOCX + PDF + Ringkasan).</div>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-2">' +
          '<select id="studio-zip-format" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-medium">' +
            '<option value="both">DOCX + PDF (2 Folder)</option>' +
            '<option value="docx">Khusus MS Word (.docx)</option>' +
            '<option value="pdf">Khusus PDF Siap Cetak (.pdf)</option>' +
          '</select>' +
          '<button type="button" onclick="downloadSelectedZip()" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Unduh Terpilih (.ZIP)</button>' +
          '<button type="button" onclick="downloadAllReadyZip()" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold">Unduh Semua Siap (' + readyIds.length + ')</button>' +
        '</div>' +
      '</div>' +
      '<div class="overflow-x-auto border border-slate-200 rounded-xl">' +
        '<table class="w-full text-xs text-left border-collapse">' +
          '<thead class="bg-slate-50 border-b border-slate-200 text-slate-600">' +
            '<tr>' +
              '<th class="py-2 px-3 w-8"><input type="checkbox" ' + (allChecked ? 'checked' : '') + ' ' + (!readyIds.length ? 'disabled' : '') + ' onchange="selectAllExportCheckboxes(this.checked)" class="rounded border-slate-300 text-indigo-600" /></th>' +
              '<th class="py-2 px-3 font-semibold">Tahap Perangkat Ajar</th>' +
              '<th class="py-2 px-3 font-semibold">Status</th>' +
              '<th class="py-2 px-3 font-semibold">Format Kertas</th>' +
              '<th class="py-2 px-3 font-semibold text-right">Unduh Satuan</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody class="divide-y divide-slate-100">' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +
    '</div>';
  }

  function toggleExportStageCheckbox(stageId, checked) {
    if (checked) exportDeselectedStages.delete(stageId);
    else exportDeselectedStages.add(stageId);
  }

  function selectAllExportCheckboxes(checked) {
    exportDeselectedStages.clear();
    if (!checked) {
      CONST.PIPELINE_STAGES.forEach(function (s) {
        exportDeselectedStages.add(s.id);
      });
    }
    renderDesignStudioPanel();
  }

  function renderDesignStudioPanel() {
    if (!studioMounted) mountDesignStudioShell();
    const rawEd = U.$('doc-raw-editor');
    const content = state.stageDrafts[state.currentStageId] || '';
    if (rawEd && document.activeElement !== rawEd) {
      rawEd.value = content;
    }

    if (state.studioRightTab === 'preview') {
      renderLiveVisualPreviewPane();
    }

    const sumPane = U.$('studio-pane-summary');
    if (sumPane && state.studioRightTab === 'summary') {
      sumPane.innerHTML = buildSummaryPaneHtml();
    }

    const expPane = U.$('studio-pane-export');
    if (expPane && state.studioRightTab === 'export') {
      expPane.innerHTML = buildExportCenterPaneHtml();
    }

    updateDocMetricsStrip();
  }

  // ---------------------- 6. ALAT PERAPIAN DOKUMEN (AMAN LATEX, SVG, CHART, PROMES) ----------------------
  function autoTidyStageMarkdown(rawText) {
    let text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!text) return '';

    const fullWrap = new RegExp('^' + FENCE + '(?:markdown|md)?\\s*\\n([\\s\\S]*?)\\n' + FENCE + '$', 'i');
    const wrapMatch = text.match(fullWrap);
    if (wrapMatch) text = wrapMatch[1].trim();

    text = text.replace(/^(?:Tentu|Baik|Berikut\s+(?:adalah|ini\s+disajikan)|Silakan)[^\n]{0,140}[:.]\s*\n+/i, '');

    const rawLines = text.split('\n');
    const mergedLines = rawLines.slice();
    const out = [];
    let i = 0;

    const isSepLine = function (ln) {
      const s = String(ln || '').trim();
      if (!s.includes('|')) return false;
      const parts = s.replace(/^\|/, '').replace(/\|$/, '').split('|');
      return parts.length >= 2 && parts.every(function (p) { return /^\s*:?-{2,}:?\s*$/.test(p); });
    };

    const splitRow = function (ln) {
      return ln.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) {
        return c.replace(/\s+/g, ' ').trim();
      });
    };

    let inFence = false;
    let inMathBlock = false;
    let inRawSvg = false;
    while (i < mergedLines.length) {
      const line = mergedLines[i];
      const t = line.trim();

      if (t.startsWith(FENCE)) {
        inFence = !inFence;
        out.push(line);
        i++;
        continue;
      }
      if (!inFence && /^<svg[\s>]/i.test(t)) {
        if (!/<\/svg>/i.test(t)) inRawSvg = true;
        out.push(line);
        i++;
        continue;
      }
      if (inRawSvg) {
        if (/<\/svg>/i.test(t)) inRawSvg = false;
        out.push(line);
        i++;
        continue;
      }
      if (!inFence && t.startsWith('$$')) {
        if (!(t.length > 4 && t.endsWith('$$'))) inMathBlock = !inMathBlock;
        out.push(line);
        i++;
        continue;
      }
      if (inFence || inMathBlock) {
        out.push(line);
        i++;
        continue;
      }

      const looksLikeTableStart =
        t.includes('|') &&
        ((t.startsWith('|') && t.endsWith('|')) || (i + 1 < mergedLines.length && isSepLine(mergedLines[i + 1])));

      if (looksLikeTableStart && i + 1 < mergedLines.length && isSepLine(mergedLines[i + 1])) {
        const heads = splitRow(line);
        const colCnt = heads.length;
        out.push('| ' + heads.join(' | ') + ' |');
        out.push('| ' + heads.map(function () { return '---'; }).join(' | ') + ' |');
        i += 2;

        while (i < mergedLines.length && mergedLines[i].trim().includes('|') && mergedLines[i].trim() !== '') {
          const cells = splitRow(mergedLines[i]);
          while (cells.length < colCnt) cells.push('');
          out.push('| ' + cells.slice(0, colCnt).join(' | ') + ' |');
          i++;
        }
        continue;
      }

      out.push(line);
      i++;
    }

    let inCodeFence = false;
    let inDisplayMath = false;
    let inSvgBlock = false;
    const cleanedLines = out.map(function (rawLn) {
      const trimmed = rawLn.trim();
      if (trimmed.startsWith(FENCE)) {
        inCodeFence = !inCodeFence;
        return rawLn.replace(/[ \t]+$/g, '');
      }
      if (!inCodeFence && /^<svg[\s>]/i.test(trimmed)) {
        if (!/<\/svg>/i.test(trimmed)) inSvgBlock = true;
        return rawLn;
      }
      if (inSvgBlock) {
        if (/<\/svg>/i.test(trimmed)) inSvgBlock = false;
        return rawLn;
      }
      if (!inCodeFence && trimmed.startsWith('$$')) {
        if (!(trimmed.length > 4 && trimmed.endsWith('$$'))) {
          inDisplayMath = !inDisplayMath;
        }
        return rawLn.replace(/[ \t]+$/g, '');
      }
      if (inCodeFence || inDisplayMath) {
        return rawLn;
      }

      let ln = rawLn.replace(/[ \t]+$/g, '');
      ln = ln.replace(/<br\s*\/?>/gi, '; ');
      ln = ln.replace(/^(#{1,6})([^\s#])/, '$1 $2');
      ln = ln.replace(/^(\s*)[•▪▸►]\s+/, '$1- ');

      const boldHeading = ln.match(/^\*\*([A-Z0-9][^*\n]{2,90})\*\*:?$/);
      if (boldHeading) {
        const inner = boldHeading[1].trim();
        if (/^([A-H]\.|[IVX]+\.|MODUL\s+AJAR|BAGIAN\s+|PAKET\s+|SEMESTER\s+|KISI-KISI|KUNCI\s+JAWABAN|RUBRIK)/i.test(inner)) {
          return '## ' + inner;
        }
      }
      return ln;
    });

    return cleanedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function tidyCurrentStageDocument() {
    const ed = U.$('doc-raw-editor');
    const raw = ed ? ed.value : (state.stageDrafts[state.currentStageId] || '');
    if (!raw.trim()) {
      U.showToast('Dokumen tahap ini masih kosong.', 'warning');
      return;
    }
    const tidied = autoTidyStageMarkdown(raw);
    state.stageDrafts[state.currentStageId] = tidied;
    if (ed) ed.value = tidied;
    renderDesignStudioPanel();
    U.showToast('Struktur heading, tabel, dan spasi dokumen dirapikan otomatis.', 'success');
  }

  function tidyAllStageDocuments() {
    const ed = U.$('doc-raw-editor');
    if (ed && state.currentStageId) {
      state.stageDrafts[state.currentStageId] = ed.value;
    }
    let count = 0;
    CONST.PIPELINE_STAGES.forEach(function (st) {
      const raw = String(state.stageDrafts[st.id] || '');
      if (raw.trim()) {
        state.stageDrafts[st.id] = autoTidyStageMarkdown(raw);
        count++;
      }
    });
    if (ed) ed.value = state.stageDrafts[state.currentStageId] || '';
    renderDesignStudioPanel();
    U.showToast(count ? (count + ' tahap dokumen berhasil dirapikan serentak.') : 'Belum ada dokumen untuk dirapikan.', count ? 'success' : 'warning');
  }

  function insertEditorSnippet(kind) {
    const ed = U.$('doc-raw-editor');
    if (!ed) return;
    let snippet = '';

    if (kind === 'h2') {
      snippet = '\n\n## Judul Bagian Baru\nTuliskan uraian perangkat ajar di sini.\n';
    } else if (kind === 'table') {
      snippet = '\n\n| No | Aspek / Komponen | Uraian | Alokasi / Keterangan |\n| --- | --- | --- | --- |\n| 1 | ... | ... | ... |\n';
    } else if (kind === 'checklist') {
      snippet = '\n\n### Kriteria & Rubrik Penilaian\n- **Sangat Baik (4):** ...\n- **Baik (3):** ...\n- **Cukup (2):** ...\n- **Perlu Bimbingan (1):** ...\n';
    } else if (kind === 'math') {
      snippet = '\n\n$$\nv_t = v_0 + a \\cdot t \\quad \\text{dan} \\quad s = v_0 t + \\frac{1}{2} a t^2\n$$\n';
    } else if (kind === 'chart') {
      snippet =
        '\n\n' + FENCE + 'chart-json\n' +
        '{\n' +
        '  "type": "line",\n' +
        '  "title": "Grafik Kecepatan terhadap Waktu (GLBB)",\n' +
        '  "caption": "Hubungan kecepatan v (m/s) terhadap waktu t (s)",\n' +
        '  "xLabel": "Waktu t (s)",\n' +
        '  "yLabel": "Kecepatan v (m/s)",\n' +
        '  "labels": ["0", "1", "2", "3", "4", "5"],\n' +
        '  "datasets": [\n' +
        '    { "label": "Benda A (a = 2 m/s²)", "data": [0, 2, 4, 6, 8, 10] }\n' +
        '  ]\n' +
        '}\n' +
        FENCE + '\n';
    } else if (kind === 'svg') {
      snippet =
        '\n\n' + FENCE + 'svg-diagram\n' +
        '<!-- caption: Diagram Gaya pada Bidang Miring -->\n' +
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 220" width="420" height="220">\n' +
        '  <rect width="420" height="220" fill="#ffffff"/>\n' +
        '  <polygon points="40,190 360,190 360,70" fill="#f1f5f9" stroke="#1e293b" stroke-width="2.5"/>\n' +
        '  <rect x="200" y="96" width="54" height="36" transform="rotate(-20.5 227 114)" fill="#bfdbfe" stroke="#1e3a8a" stroke-width="2"/>\n' +
        '  <line x1="227" y1="114" x2="227" y2="178" stroke="#dc2626" stroke-width="2.5"/>\n' +
        '  <text x="236" y="168" font-family="Arial" font-size="13" font-weight="bold" fill="#dc2626">w = m·g</text>\n' +
        '  <text x="112" y="182" font-family="Arial" font-size="13" fill="#0f172a">θ</text>\n' +
        '</svg>\n' +
        FENCE + '\n';
    } else if (kind === 'quote') {
      snippet =
        '\n\n> **STIMULUS HOTS:** Sebuah kendaraan listrik bergerak dari keadaan diam dengan percepatan konstan $a = 2\\,\\text{m/s}^2$ selama $t = 10\\,\\text{s}$. Berdasarkan data tersebut, analisislah jarak tempuh serta energi kinetik yang dihasilkan.\n';
    } else if (kind === 'image') {
      snippet =
        '\n\n' + FENCE + 'image-prompt\n' +
        '{\n' +
        '  "prompt": "Ilustrasi edukatif eksperimen laboratorium sekolah tentang gerak benda pada bidang miring, bersih dan ramah siswa",\n' +
        '  "caption": "Ilustrasi percobaan gerak benda pada bidang miring",\n' +
        '  "style": "ilustrasi buku pelajaran modern, vektor bersih, latar terang",\n' +
        '  "aspect": "16:9"\n' +
        '}\n' +
        FENCE + '\n';
    }

    const start = ed.selectionStart || ed.value.length;
    const end = ed.selectionEnd || ed.value.length;
    ed.value = ed.value.slice(0, start) + snippet + ed.value.slice(end);
    state.stageDrafts[state.currentStageId] = ed.value;
    ed.focus();
    updateDocMetricsStrip();
  }

  async function renderCurrentStageAiImages() {
    if (!AG.visualEngine || typeof AG.visualEngine.renderAllPendingAiImagesInMarkdown !== 'function') {
      U.showToast('Modul visual js/06e-visual-math-renderer.js belum dimuat.', 'warning');
      return;
    }
    const ed = U.$('doc-raw-editor');
    if (ed && state.studioRightTab === 'editor' && state.currentStageId) {
      state.stageDrafts[state.currentStageId] = ed.value;
    }
    const md = String(state.stageDrafts[state.currentStageId] || '');
    const info = AG.visualEngine.inspectVisualElementsInMarkdown(md);

    if (!info.imagePrompts) {
      U.showToast('Belum ada blok image-prompt pada tahap ini. Klik "+ Ilustrasi" atau generate Modul/LKPD/ASAS dengan opsi Ilustrasi AI aktif.', 'info');
      return;
    }
    if (info.cachedImages >= info.imagePrompts) {
      U.showToast('Seluruh ' + info.imagePrompts + ' ilustrasi AI sudah ter-render di cache dan tampil di Pratinjau, DOCX & PDF!', 'success');
      renderDesignStudioPanel();
      return;
    }

    const btns = [U.$('btn-render-ai-images'), U.$('btn-preview-render-images')].filter(Boolean);
    const pending = info.imagePrompts - info.cachedImages;
    btns.forEach(function (b) {
      b.disabled = true;
      b.textContent = 'Merender 0/' + pending + '...';
    });
    U.showToast('Merender ' + pending + ' ilustrasi edukatif AI...', 'info');

    try {
      const res = await AG.visualEngine.renderAllPendingAiImagesInMarkdown(md, function (idx, total, label) {
        btns.forEach(function (b) { b.textContent = 'Merender ' + idx + '/' + total + '...'; });
        if (AG.gemini && typeof AG.gemini.appendAiLog === 'function') {
          AG.gemini.appendAiLog('[ILUSTRASI AI] (' + idx + '/' + total + ') ' + label);
        }
      });

      if (res.failed.length > 0 && res.generated === 0) {
        U.showToast('Gagal render ilustrasi AI: ' + res.failed[0].error, 'error');
      } else if (res.failed.length > 0) {
        U.showToast(res.generated + ' ilustrasi berhasil, ' + res.failed.length + ' gagal (' + res.failed[0].error + ').', 'warning');
      } else {
        U.showToast(res.generated + ' ilustrasi AI berhasil dirender & langsung tampil di Pratinjau, DOCX, dan PDF!', 'success');
      }
    } catch (err) {
      U.showToast('Gagal merender ilustrasi AI: ' + (err.message || err), 'error');
    } finally {
      btns.forEach(function (b) { b.disabled = false; });
      renderDesignStudioPanel();
    }
  }

  function confirmClearCurrentStageDraft() {
    U.openConfirmModal('Kosongkan Draf Tahap Ini?', 'Teks di editor tahap aktif akan dihapus (arsip lama yang sudah tersimpan tidak ikut terhapus).', function () {
      state.stageDrafts[state.currentStageId] = '';
      const ed = U.$('doc-raw-editor');
      if (ed) ed.value = '';
      renderPipelineStepper();
      renderDesignStudioPanel();
      U.showToast('Draf tahap aktif dikosongkan.', 'info');
    });
  }

  // ---------------------- 7. PEMBANGUN PROMPT 9 TAHAP + MODUL AJAR A–H BERSINTAKS ----------------------
  function compressContextForPrompt(text, maxChars) {
    if (!text) return '';
    const cleaned = String(text)
      .split(/\r?\n/)
      .map(function (l) { return l.trim(); })
      .filter(function (l) { return l && !/^[-=]{3,}$/.test(l); })
      .join('\n');
    if (cleaned.length <= maxChars) return cleaned;
    return cleaned.slice(0, maxChars) + '\n...(diringkas otomatis untuk kecepatan)...';
  }

  function buildVisualPromptGuidelines(stageId, prefs, ctx) {
    if (!['modul', 'lkpd', 'asas'].includes(stageId)) return '';
    const lines = [];
    const mapelLower = String((ctx && ctx.mapel) || '').toLowerCase();
    const isStem = /matematika|fisika|kimia|ipa|ipas|informatika|statistika|ekonomi|akuntansi|teknik/.test(mapelLower);

    if (prefs.enableMathLatex !== false) {
      lines.push(
        '- **FORMULA MATEMATIKA & FISIKA (LaTeX):** ' +
        (isStem
          ? 'WAJIB tuliskan seluruh rumus, persamaan, pecahan, akar, vektor, atau satuan menggunakan LaTeX valid: `$...$` untuk rumus sebaris (mis. `$F = m \\cdot a$`, `$E_k = \\frac{1}{2} m v^2$`) dan blok tersendiri `$$...$$` pada baris baru tanpa indentasi agar dirender tajam 300 DPI di Pratinjau, DOCX & PDF.'
          : 'Apabila materi memuat perhitungan, rumus, atau notasi ilmiah, tuliskan menggunakan sintaks LaTeX `$...$` (sebaris) atau blok `$$...$$` pada baris tersendiri.')
      );
    }

    if (prefs.enableChartsSvg !== false) {
      lines.push(
        '- **GRAFIK DATA (`' + FENCE + 'chart-json`) — WAJIB 100% VALID:** Sertakan minimal 1 grafik relevan memakai pagar pembuka PERSIS `' + FENCE + 'chart-json` (JANGAN memakai `' + FENCE + 'json`) yang berdiri sendiri di kolom 0 (JANGAN diindentasi di dalam nomor daftar). Isi WAJIB JSON murni berkutip ganda (`"`), tanpa komentar `//`, tanpa koma menggantung (*trailing comma*), dan semua nilai `data` berupa angka murni: `{"type":"line|bar|pie|scatter","title":"...","caption":"...","xLabel":"...","yLabel":"...","labels":["..."],"datasets":[{"label":"...","data":[1,2,3]}]}`.'
      );
      lines.push(
        '- **DIAGRAM VEKTOR (`' + FENCE + 'svg-diagram`) — WAJIB XML VALID:** Sertakan minimal 1 diagram skematis/alur konsep/bangun geometri memakai pagar pembuka PERSIS `' + FENCE + 'svg-diagram` di kolom 0 (JANGAN memakai `' + FENCE + 'xml` atau `' + FENCE + 'html`), diawali `<!-- caption: Judul Diagram -->`, diikuti `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 240" width="460" height="240">...</svg>`. ATURAN XML KETAT: DILARANG menulis karakter `&` mentah di dalam teks SVG (tulis kata `dan` atau `&amp;`), DILARANG memakai `<script>` atau URL eksternal, gunakan latar `#ffffff`, garis kontras `#1e293b`, dan huruf jelas minimal `font-size="12"`.'
      );
    }

    if (prefs.enableQuotations !== false) {
      lines.push(
        '- **KOTAK STIMULUS, RUMUS & KUTIPAN (QUOTATIONS):** Gunakan blockquote berlabel di kolom 0 agar otomatis tampil dalam kotak berwarna resmi di Pratinjau, DOCX & PDF: `> **STIMULUS:** ...` untuk wacana kasus/soal HOTS, `> **RUMUS PENTING:** ...` untuk kotak konsep kunci, dan `> **KUTIPAN:** "..." — Tokoh` untuk kutipan inspiratif.'
      );
    }

    if (prefs.enableAiImagePrompts !== false) {
      lines.push(
        '- **ILUSTRASI EDUKATIF AI (`' + FENCE + 'image-prompt`):** Sisipkan 1 blok `' + FENCE + 'image-prompt` di kolom 0 berisi JSON murni berkutip ganda (`{"prompt":"deskripsi adegan ilustrasi edukatif spesifik dan rinci tanpa teks menumpuk","caption":"Keterangan gambar edukatif","style":"ilustrasi buku pelajaran modern bersih, warna harmonis, latar terang","aspect":"16:9"}`) pada bagian pemantik atau bahan bacaan.'
      );
    }

    if (!lines.length) return '';
    return '\nPENGAYAAN VISUAL, GRAFIK, DIAGRAM SVG, KUTIPAN & FORMULA (OTOMATIS DIRENDER MENJADI GAMBAR TAJAM DI PRATINJAU, DOCX & PDF — BUKAN SCRIPT MENTAH):\n' +
      lines.join('\n') +
      '\nPENTING: Pastikan seluruh blok pagar `' + FENCE + 'chart-json`, `' + FENCE + 'svg-diagram`, dan `' + FENCE + 'image-prompt` selalu ditutup dengan `' + FENCE + '` pada baris baru dan tidak diletakkan di dalam sel tabel Markdown.\n';
  }

  /**
   * Membangun spesifikasi baku 8 Komponen Modul Ajar Profesional (A–H)
   * lengkap dengan Tabel Skenario Pembelajaran Berbasis Sintaks Resmi Model Belajar.
   */
  function buildModulAjarProfessionalSpec(prefs, cal, isCompactModul) {
    const modelName = prefs.learningModel || 'Deep Learning (PBL)';
    const syntaxSpec = getLearningModelSyntaxSpec(modelName);
    const syntaxBullets = syntaxSpec.phases.map(function (p) { return '      * ' + p; }).join('\n');
    const rubricClause = prefs.includeRubric !== false
      ? 'WAJIB sertakan Tabel Rubrik Penilaian Analitik 4 Skala (**1 = Perlu Bimbingan, 2 = Cukup, 3 = Baik, 4 = Sangat Baik**) beserta Interval KKTP (0–50% Belum Mencapai, 51–70% Remedial Bagian Tertentu, 71–85% Tuntas, 86–100% Pengayaan).'
      : 'Sertakan kriteria ketuntasan (KKTP) & pedoman penskoran yang terukur.';
    const iceClause = prefs.includeIceBreaking !== false
      ? 'Sertakan aktivitas *ice breaking* / pemantik kontekstual yang menggembirakan pada tahap Pendahuluan setiap pertemuan.'
      : '';

    return (
      'WAJIB menyusun Modul Ajar secara profesional, operasional siap supervisi kepala sekolah/pengawas, dalam **8 KOMPONEN BAKU (A s.d. H)** berikut secara berurutan (gunakan heading `### A.` sampai `### H.`):\n' +
      '1. **### A. Informasi Umum & Identitas Modul** — WAJIB format Tabel Markdown 2 kolom (Komponen | Uraian) berisi: Satuan Pendidikan, Nama Guru & NIP, Tahun Ajaran, Jenjang/Kelas/Fase, Semester, Mata Pelajaran, Kode TP & Topik/Bab, Alokasi Waktu Presisi (mis. `2 Pertemuan × 2 JP × ' + cal.jpMinutes + ' menit`), Target & Jumlah Peserta Didik (sesuai profil rombel DB), Model Pembelajaran (`' + modelName + '`), serta Sarana, Prasarana & Media.\n' +
      '2. **### B. Identifikasi Kesiapan Murid & Pemetaan Diferensiasi** — Memuat: (a) Kompetensi Prasyarat, (b) 3–5 Pertanyaan Asesmen Diagnostik Awal singkat, dan (c) **Tabel Strategi Diferensiasi 3 Kelompok Kesiapan** dengan kolom persis: `| Kategori Kesiapan Murid | Ciri / Hasil Diagnostik | Diferensiasi Konten | Diferensiasi Proses | Diferensiasi Produk |` untuk 3 baris wajib: **Perlu Bimbingan (Awal)**, **Cakap (Berkembang)**, dan **Mahir (Pengayaan)**.\n' +
      '3. **### C. Desain Pembelajaran Mendalam (Deep Learning) & 8 Dimensi Profil Lulusan** — Memuat: (a) CP, Tujuan Pembelajaran (ABCD) & indikator KKTP, (b) Pemahaman Bermakna (*Enduring Understanding*), (c) 2–3 Pertanyaan Pemantik HOTS, (d) **Tabel Pemetaan 3–5 dari 8 Dimensi Profil Lulusan** (*Keimanan & Ketakwaan, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi*) beserta wujud konkretnya di kelas, dan (e) **4 Pilar Pembelajaran Mendalam** (*Praktik Pedagogis, Kemitraan Pembelajaran, Lingkungan Pembelajaran, Pemanfaatan Digital*).\n' +
      '4. **### D. Langkah-Langkah Pembelajaran Rinci Berbasis Sintaks Model (Wajib Per Pertemuan)** — Untuk **SETIAP PERTEMUAN** (Pertemuan 1, Pertemuan 2, dst.), WAJIB tulis dalam **Tabel Skenario 4 Kolom**:\n' +
      '   `| Tahap & Alokasi Waktu | Fase Sintaks Model Pembelajaran | Uraian Aktivitas Guru & Peserta Didik (Operasional) | Pengalaman & Prinsip Deep Learning |`\n' +
      '   - **Pendahuluan (10–15 menit):** Orientasi, salam, doa, cek kehadiran, asesmen diagnostik awal, apersepsi, pertanyaan pemantik, penyampaian tujuan. ' + iceClause + '\n' +
      '   - **Kegiatan Inti (55–65 menit) — WAJIB MEMUNCULKAN SELURUH FASE SINTAKS RESMI `' + syntaxSpec.reference + '` SECARA EKSPLISIT & BERURUTAN** (jangan menulis langkah generik!):\n' +
      syntaxBullets + '\n' +
      '     Setiap baris sintaks harus menguraikan aktivitas konkret guru & siswa (termasuk tindakan diferensiasi bagi kelompok Awal/Cakap/Mahir).\n' +
      '   - **Penutup (10–15 menit):** Penguatan konsep, *exit ticket* / cek pemahaman cepat, refleksi bersama, apresiasi, info pertemuan berikutnya, dan doa.\n' +
      '5. **### E. Asesmen Pembelajaran Autentik & Rubrik KKTP 4 Skala** — Memuat: (a) Asesmen Diagnostik, (b) Asesmen Formatif (Tabel Lembar Observasi Sikap & Dimensi Profil Lulusan + Penilaian Kinerja/Diskusi), (c) Asesmen Sumatif (3–5 soal kontekstual HOTS + Kunci Jawaban & Pembahasan singkat), dan (d) ' + rubricClause + '\n' +
      '6. **### F. Pengayaan & Remedial** — Langkah operasional terarah bagi siswa belum tuntas (tutor sebaya/pendampingan konsep inti) dan siswa mahir (proyek mini/kasus HOTS lanjutan).\n' +
      '7. **### G. Refleksi Peserta Didik & Refleksi Pendidik** — Masing-masing 3–4 pertanyaan refleksi operasional siap isi.\n' +
      '8. **### H. Lampiran Siap Pakai** — Memuat: (a) Ringkasan Materi Esensial (lengkapi dengan kotak `> **RUMUS PENTING:**` atau `> **STIMULUS:**` serta grafik/diagram SVG/ilustrasi bila aktif), (b) Glosarium (5–8 istilah kunci + definisi komunikatif), dan (c) Daftar Pustaka resmi Kemendikdasmen.\n' +
      (isCompactModul
        ? 'CATATAN KEDALAMAN (MODE PADAT): Seluruh 8 komponen A–H dan seluruh fase sintaks di Tabel Bagian D tetap WAJIB hadir lengkap, dengan uraian kalimat ringkas dan langsung operasional.'
        : 'CATATAN KEDALAMAN (MODE LENGKAP PROFESIONAL): Tulis setiap komponen A–H secara tuntas, kaya contoh konkret sesuai konteks materi dan jenjang siswa, jangan disingkat atau dipotong dengan tanda "...".')
    );
  }

  function buildPromptForStage(stageId, promptOpts) {
    const pOpts = promptOpts || {};
    const ctx = getActiveContext();
    const prefs = readDesignPrefsFromUI();
    const cfg = (state.currentUser && state.currentUser.aiConfig) || CONST.createDefaultAiConfig();
    const isTurbo = cfg.turboMode !== false;
    // Nonaktifkan pemadatan Mode Turbo khusus untuk Modul Ajar Mode Lengkap agar A–H & Sintaks utuh
    const applyTurboCompression = isTurbo && !(stageId === 'modul' && (prefs.modulDepth || 'lengkap') !== 'ringkas');

    const cal = (AG.master && typeof AG.master.computeCalendarStats === 'function')
      ? AG.master.computeCalendarStats()
      : { s1: { efWeeks: 18, meetings: 36, jp: 72 }, s2: { efWeeks: 18, meetings: 36, jp: 72 }, jpPerWeek: 4, meetPerWeek: 2, jpMinutes: 40 };

    const students = (AG.master && typeof AG.master.getFilteredContextStudents === 'function')
      ? AG.master.getFilteredContextStudents()
      : [];
    const reg = state.DB.regulation || {};
    const sch = state.DB.school || {};
    const activeTa = cal.academicYear || sch.year || '2026/2027';
    const teachDaysLabel = Array.isArray(cal.teachingDays) && CONST.DAY_NAMES_SHORT_ID
      ? cal.teachingDays.map(function (d) { return CONST.DAY_NAMES_SHORT_ID[d] || d; }).join(', ')
      : '';
    const agendaSummary = (AG.master && typeof AG.master.getCalendarAgendaSummary === 'function')
      ? AG.master.getCalendarAgendaSummary(12)
      : '';

    const studentProfileSummary = students.length
      ? 'Total ' + students.length + ' murid (Rombel: ' + ctx.rombel + '). Sampel profil belajar: ' +
        students.slice(0, applyTurboCompression ? 5 : 10).map(function (s) {
          return s.name + ' (' + s.gender + (s.notes ? ', ' + s.notes : '') + ')';
        }).join('; ')
      : 'Rombel heterogen 32 siswa (visual, auditori, kinestetik).';

    const calSummary =
      'Tahun Ajaran ' + activeTa +
      (cal.totalGlobalDays ? (' (' + cal.totalGlobalDays + ' hari kalender global, ' + cal.totalEfDays + ' HEB, pola ' + (cal.schoolDays || 5) + ' hari/mgg)') : '') + ' | ' +
      'Semester 1: ' + cal.s1.efWeeks + ' mgg EF (' + cal.s1.meetings + ' pert, ' + cal.s1.jp + ' JP) | ' +
      'Semester 2: ' + cal.s2.efWeeks + ' mgg EF (' + cal.s2.meetings + ' pert, ' + cal.s2.jp + ' JP) | ' +
      'Beban: ' + cal.jpPerWeek + ' JP/mgg (' + cal.meetPerWeek + ' pert/mgg, 1 JP = ' + cal.jpMinutes + ' mnt)' +
      (teachDaysLabel ? (' | Hari Mengajar: ' + teachDaysLabel) : '') +
      (agendaSummary ? ('\n- Agenda/Libur Kalender: ' + agendaSummary) : '');

    const headerContext =
      'Anda adalah Konsultan Senior Kurikulum Nasional Indonesia Tahun Ajaran ' + activeTa + '.\n' +
      'WAJIB mengacu pada regulasi terbaru:\n' +
      '- Dasar Hukum Utama: ' + (reg.skUtama || 'Kepka BKPDM No. 020/2026') + ' (' + (reg.tanggal || ('TA ' + activeTa)) + ')\n' +
      '- Keterangan: ' + (reg.skUbah || 'Kurikulum Nasional / Merdeka') + '\n' +
      '- Penekanan: ' + (reg.summary || 'Pembelajaran Mendalam (Deep Learning: Mindful, Meaningful, Joyful) & 8 Dimensi Profil Lulusan') + '\n' +
      (reg.customCp ? ('- TEKS RESMI CP YANG DIKUNCI:\n"""\n' + reg.customCp + '\n"""\n') : '') +
      '\nIDENTITAS PERANGKAT:\n' +
      '- Sekolah: ' + (sch.name || 'Sekolah') + ' (' + (sch.city || '-') + ')\n' +
      '- Guru Penyusun: ' + (state.currentUser ? state.currentUser.name : '-') + (state.currentUser && state.currentUser.nip ? (' (NIP. ' + state.currentUser.nip + ')') : '') + '\n' +
      '- Mata Pelajaran: ' + ctx.mapel + ' | Jenjang: ' + ctx.jenjang + ' | Kelas: ' + ctx.kelas + ' | Fase: ' + ctx.fase + '\n' +
      '- Kalender Sekolah: ' + calSummary + '\n' +
      '- Profil Murid: ' + studentProfileSummary + '\n' +
      (prefs.customNotes ? ('- Instruksi Tambahan Guru: ' + prefs.customNotes + '\n') : '') +
      (applyTurboCompression ? '- GAYA PENULISAN (MODE TURBO): Padat, terstruktur, langsung ke inti tabel & instrumen siap pakai tanpa bertele-tele.\n' : '') +
      '\nATURAN OUTPUT: Langsung tulis isi dokumen resmi dalam Markdown GFM yang rapi (tanpa kata pengantar percakapan AI, tanpa membungkus seluruh jawaban dalam blok kode markdown). Gunakan tabel Markdown lengkap dan konsisten.\n\n';

    const refLimit = isTurbo ? 2400 : 4200;
    const cpRef = state.stageDrafts.cp ? '\n--- REFERENSI CP TAHAP 1 ---\n' + compressContextForPrompt(state.stageDrafts.cp, refLimit) + '\n' : '';
    const atpRef = state.stageDrafts.atp ? '\n--- REFERENSI ATP TAHAP 2 ---\n' + compressContextForPrompt(state.stageDrafts.atp, refLimit) + '\n' : '';
    const protaRef = state.stageDrafts.prota ? '\n--- REFERENSI PROTA TAHAP 3 ---\n' + compressContextForPrompt(state.stageDrafts.prota, refLimit) + '\n' : '';
    const promesRef = state.stageDrafts.promes ? '\n--- REFERENSI PROMES TAHAP 4 ---\n' + compressContextForPrompt(state.stageDrafts.promes, refLimit) + '\n' : '';
    const silabusRef = state.stageDrafts.silabus ? '\n--- REFERENSI SILABUS TAHAP 5 ---\n' + compressContextForPrompt(state.stageDrafts.silabus, refLimit) + '\n' : '';
    const modulRef = state.stageDrafts.modul ? '\n--- REFERENSI MODUL AJAR TAHAP 6 ---\n' + compressContextForPrompt(state.stageDrafts.modul, isTurbo ? 1800 : 3200) + '\n' : '';

    switch (stageId) {
      case 'cp':
        return headerContext +
          'TUGAS TAHAP 1: Susun dokumen **ANALISIS CAPAIAN PEMBELAJARAN (CP)** untuk ' + ctx.mapel + ' Fase ' + ctx.fase + ' (' + ctx.jenjang + ' Kelas ' + ctx.kelas + ').\n' +
          'Wajib memuat:\n1. Rasional & Tujuan Mata Pelajaran\n2. Tabel Elemen CP & Deskripsi Capaian Pembelajaran per Elemen\n3. Tabel Analisis Kompetensi, Lingkup Materi Esensial, dan Keterkaitan 8 Dimensi Profil Lulusan\n4. Pemetaan Distribusi Materi ke Semester 1 dan Semester 2.';

      case 'atp':
        return headerContext + cpRef +
          'TUGAS TAHAP 2: Susun **ALUR TUJUAN PEMBELAJARAN (ATP)** lengkap 1 tahun ajaran (Total ' + (cal.s1.jp + cal.s2.jp) + ' JP: Sem 1 = ' + cal.s1.jp + ' JP, Sem 2 = ' + cal.s2.jp + ' JP).\n' +
          'Wajib memuat tabel lengkap berkolom: Kode TP | Elemen | Rumusan Tujuan Pembelajaran (Deep Learning) | Lingkup Materi | Semester | Alokasi JP | Dimensi Profil Lulusan | Rencana Asesmen. Pastikan jumlah JP per semester persis cocok dengan kalender!';

      case 'prota':
        return headerContext + atpRef +
          'TUGAS TAHAP 3: Susun **PROGRAM TAHUNAN (PROTA)** resmi TA ' + activeTa + '.\n' +
          'Wajib memuat:\n1. Rincian Perhitungan Minggu Efektif & Jam Efektif Semester 1 (' + cal.s1.efWeeks + ' mgg = ' + cal.s1.jp + ' JP) dan Semester 2 (' + cal.s2.efWeeks + ' mgg = ' + cal.s2.jp + ' JP)\n' +
          '2. Tabel PROTA Semester 1 (No | Kode TP | Tujuan Pembelajaran / Materi Pokok | Pertemuan | Alokasi JP) total = ' + cal.s1.jp + ' JP\n' +
          '3. Tabel PROTA Semester 2 total = ' + cal.s2.jp + ' JP\n4. Rekapitulasi Total Tahunan.';

      case 'promes':
        return headerContext + (protaRef || atpRef) +
          'TUGAS TAHAP 4: Susun data terstruktur **PROGRAM SEMESTER (PROMES)** yang sinkron 100% dengan kalender efektif sekolah (Sem 1 = ' + cal.s1.jp + ' JP, Sem 2 = ' + cal.s2.jp + ' JP).\n' +
          'WAJIB tuliskan blok JSON valid dengan pagar persis `' + FENCE + 'promes-json` agar mesin ekspor membangun matriks 36 kolom penuh warna otomatis:\n' +
          FENCE + 'promes-json\n' +
          '{\n' +
          '  "sem1": [\n' +
          '    {"kode": "TP 1.1", "materi": "Nama Materi Pokok", "tp": "Ringkasan tujuan pembelajaran", "jp": 12}\n' +
          '  ],\n' +
          '  "sem2": [\n' +
          '    {"kode": "TP 2.1", "materi": "Nama Materi Pokok", "tp": "Ringkasan tujuan pembelajaran", "jp": 12}\n' +
          '  ],\n' +
          '  "catatan": "Catatan singkat pelaksanaan PROMES, remedi/pengayaan, serta sinkronisasi STS & ASAS."\n' +
          '}\n' +
          FENCE + '\n' +
          'Pastikan total field `jp` pada `sem1` = ' + cal.s1.jp + ' dan total `jp` pada `sem2` = ' + cal.s2.jp + '. Setelah blok JSON, tambahkan ringkasan strategi pelaksanaan singkat (3–5 poin).';

      case 'silabus':
        return headerContext + atpRef + promesRef +
          'TUGAS TAHAP 5: Susun **SILABUS / PERENCANAAN PEMBELAJARAN** utuh untuk Semester 1 & Semester 2 (pisahkan jelas dengan heading `## A. SILABUS SEMESTER 1 (GANJIL)` dan `## B. SILABUS SEMESTER 2 (GENAP)`).\n' +
          'Setiap semester WAJIB memuat tabel berkolom persis: Kode TP | Elemen | Tujuan Pembelajaran | Materi Pokok | Pengalaman Belajar Mendalam (Memahami, Mengaplikasi, Merefleksi) | Asesmen | Alokasi JP | Sumber Belajar.';

      case 'modul': {
        const depth = prefs.modulDepth || 'lengkap';
        const isCompactModul = depth === 'ringkas';
        const visualGuideModul = buildVisualPromptGuidelines('modul', prefs, ctx);
        const componentsGuide = buildModulAjarProfessionalSpec(prefs, cal, isCompactModul);

        if (pOpts.modulBatch && Array.isArray(pOpts.modulBatch.units) && pOpts.modulBatch.units.length) {
          const b = pOpts.modulBatch;
          const unitSpecs = b.units.map(function (u, idx) {
            const modNum = b.startNumber + idx;
            return (
              'MODUL AJAR ' + modNum + ' (Semester ' + u.sem + '):\n' +
              '  - Kode TP: ' + u.kode + '\n' +
              '  - Materi Pokok: ' + u.materi + '\n' +
              '  - Tujuan Pembelajaran (dari Silabus): ' + u.tp + '\n' +
              '  - Alokasi Waktu: ' + u.jp + ' JP (' + u.estMeets + ' pertemuan × ' + Math.max(1, Math.round(u.jp / Math.max(1, u.estMeets))) + ' JP × ' + cal.jpMinutes + ' menit)\n' +
              (u.pengalaman ? ('  - Pengalaman Belajar Silabus: ' + u.pengalaman + '\n') : '') +
              (u.asesmen ? ('  - Rencana Asesmen Silabus: ' + u.asesmen + '\n') : '') +
              (u.sumber ? ('  - Sumber/Media Silabus: ' + u.sumber + '\n') : '')
            );
          }).join('\n');

          return headerContext +
            'TUGAS TAHAP 6 — KOMPILASI MODUL AJAR 1 TAHUN BERBASIS SILABUS (SEMESTER ' + b.sem + ', UNIT ' + b.batchIndex + '/' + b.totalBatches + '):\n' +
            'Pelajari rincian unit dari Silabus di bawah ini, lalu susun **' + b.units.length + ' Modul Ajar profesional utuh** secara lengkap tanpa memotong bagian mana pun:\n\n' +
            unitSpecs + '\n' +
            '- Model & Sintaks Pembelajaran: ' + (prefs.learningModel || 'Deep Learning (PBL)') + '\n' +
            '- Strategi Diferensiasi: ' + (prefs.diffStrategy || 'Konten, Proses & Produk') + '\n' +
            '- FORMAT JUDUL WAJIB tiap modul: awali masing-masing modul dengan heading tepat `## MODUL AJAR [Nomor] — [Kode TP]: [Materi Pokok]` (gunakan `### A.` s.d. `### H.` untuk 8 komponen baku agar pemisah halaman otomatis di DOCX/PDF rapi).\n\n' +
            componentsGuide + '\n' + visualGuideModul;
        }

        if (pOpts.overrideModulSem === 'SEM1' || pOpts.overrideModulSem === 'SEM2') {
          const semNum = pOpts.overrideModulSem === 'SEM1' ? 1 : 2;
          const semJp = semNum === 1 ? cal.s1.jp : cal.s2.jp;
          const semMeet = semNum === 1 ? cal.s1.meetings : cal.s2.meetings;
          const partNo = Number(pOpts.modulPartNo) || 1;
          const partTotal = Number(pOpts.modulPartTotal) || 1;
          const startNum = Number(pOpts.startModNum) || 1;
          const partHint = partTotal > 1
            ? (' (Bagian ' + partNo + ' dari ' + partTotal + ' — fokus pada 1–2 Bab/Unit khusus bagian ini mulai dari Modul Ajar ' + startNum + ')')
            : '';

          return headerContext + (silabusRef || atpRef) +
            'TUGAS TAHAP 6 — KOMPILASI MODUL AJAR PROFESIONAL **SEMESTER ' + semNum + ' (' + (semNum === 1 ? 'GANJIL' : 'GENAP') + ')' + partHint + '**.\n' +
            '- Total Beban Semester ' + semNum + ': ' + semJp + ' JP (' + semMeet + ' pertemuan, 1 JP = ' + cal.jpMinutes + ' menit).\n' +
            '- Susun **' + (partTotal > 1 ? '1 hingga 2' : '2 hingga 3') + ' Modul Ajar profesional utuh** untuk materi Semester ' + semNum + ' sesuai urutan ATP/CP di atas.\n' +
            '- Model & Sintaks Pembelajaran: ' + (prefs.learningModel || 'Deep Learning (PBL)') + ' | Diferensiasi: ' + (prefs.diffStrategy || 'Konten, Proses & Produk') + '\n' +
            '- Awali setiap modul dengan heading tepat `## MODUL AJAR [Nomor] — [Kode TP]: [Materi Pokok]` (gunakan `### A.` s.d. `### H.` untuk 8 komponen baku).\n\n' +
            componentsGuide + '\n' + visualGuideModul;
        }

        const totalJpSingle = Math.max(1, prefs.meets || 2) * Math.max(1, Math.round(cal.jpPerWeek / Math.max(1, cal.meetPerWeek)));
        return headerContext + (silabusRef || atpRef) +
          'TUGAS TAHAP 6: Susun **1 MODUL AJAR PROFESIONAL PEMBELAJARAN MENDALAM (DEEP LEARNING)** siap praktik & supervisi.\n' +
          '- Fokus Topik/Bab: ' + (prefs.topic || 'Ambil Bab/TP pertama dari Silabus/ATP') + '\n' +
          '- Jumlah Pertemuan: ' + (prefs.meets || 2) + ' pertemuan (' + totalJpSingle + ' JP × ' + cal.jpMinutes + ' menit)\n' +
          '- Model & Sintaks Pembelajaran: ' + (prefs.learningModel || 'Deep Learning (PBL)') + '\n' +
          '- Strategi Diferensiasi: ' + (prefs.diffStrategy || 'Konten, Proses & Produk') + '\n' +
          '- Awali dengan heading `## MODUL AJAR 1 — [Kode TP]: [Topik/Materi Pokok]` dan susun lengkap seluruh 8 komponen `### A.` s.d. `### H.`.\n\n' +
          componentsGuide + '\n' + visualGuideModul;
      }

      case 'lkpd': {
        const lkpdBasis = state.stageDrafts.modul
          ? '\n--- RINGKASAN MODUL AJAR TAHAP 6 ---\n' + compressContextForPrompt(state.stageDrafts.modul, isTurbo ? 1800 : 3000) + '\n'
          : (silabusRef || atpRef);
        const visualGuideLkpd = buildVisualPromptGuidelines('lkpd', prefs, ctx);
        return headerContext + lkpdBasis +
          'TUGAS TAHAP 7: Susun **LKPD (LEMBAR KERJA PESERTA DIDIK) MENARIK, RAPI & SIAP CETAK**.\n' +
          '- Topik: ' + (prefs.topic || 'sesuai Bab/TP pada Modul Ajar') + '\n' +
          '- Gaya Desain: ' + (prefs.lkpdStyle || 'Misi Eksplorasi & Tabel Kerja') + '\n' +
          'Wajib memuat:\n1. Header Identitas Siswa/Kelompok & Tujuan Belajar\n2. Tantangan Pemantik / Kasus Dunia Nyata' + (prefs.includeIceBreaking !== false ? ' + Ice Breaking singkat' : '') +
          '\n3. Peta Misi Aktivitas (Aktivitas 1: Eksplorasi Konsep, Aktivitas 2: Kolaborasi dengan tabel isian kosong siap tulis, Aktivitas 3: Tantangan HOTS / Kreasi)\n4. Pojok Refleksi Diri Siswa\n5. ' + (prefs.includeRubric !== false ? 'Rubrik Penilaian 4 Skala & Pedoman Skor Guru.' : 'Pedoman Skor Guru.') +
          visualGuideLkpd;
      }

      case 'quiz':
        return headerContext + atpRef + modulRef +
          'TUGAS TAHAP 8: Susun paket **SOAL QUIZ & PENILAIAN HARIAN (PH)** untuk topik: ' + (prefs.topic || 'sesuai Modul Ajar/ATP') + '.\n' +
          'Komposisi: ' + (prefs.pgCount || 10) + ' Soal Pilihan Ganda (Opsi A-D/E sesuai jenjang) + ' + (prefs.essayCount || 5) + ' Soal Uraian/HOTS.\n' +
          'Wajib memuat:\n1. Tabel Kisi-Kisi Soal (No, TP, Indikator, Level Kognitif C1-C6, Bentuk, Nomor Soal)\n2. Naskah Soal Lengkap berbasis stimulus kontekstual\n3. Kunci Jawaban Lengkap & Pembahasan Singkat\n4. Pedoman Penskoran & KKTP.';

      case 'asas': {
        const effectiveAsasSem = pOpts.overrideAsasSem || prefs.asasSem || 'BOTH';
        const visualGuideAsas = buildVisualPromptGuidelines('asas', prefs, ctx);
        const semScopeText = effectiveAsasSem === 'SEM1'
          ? 'PAKET A: KHUSUS ASAS SEMESTER 1 (Ganjil)'
          : effectiveAsasSem === 'SEM2'
            ? 'PAKET B: KHUSUS ASAS SEMESTER 2 (Genap)'
            : 'LENGKAP DUA PAKET: PAKET A (ASAS SEMESTER 1) DAN PAKET B (ASAS SEMESTER 2)';
        return headerContext + atpRef + protaRef +
          'TUGAS TAHAP 9: Susun paket resmi **SOAL SUMATIF ASAS (' + semScopeText + ')** TA ' + activeTa + '.\n' +
          'Komposisi: ' + (prefs.asasPg || 25) + ' Soal Pilihan Ganda + ' + (prefs.asasEssay || 5) + ' Soal Uraian (proporsi 30% LOTS, 40% MOTS, 30% HOTS).\n' +
          'Wajib memuat:\n1. Identitas Naskah ASAS & Petunjuk Pengerjaan\n2. Tabel Kisi-Kisi Resmi (No, Elemen/TP, Materi, Indikator Soal, Level Kognitif, Bentuk, No Soal)\n3. Naskah Soal Lengkap & Terstruktur\n4. Kunci Jawaban, Rubrik Penskoran Uraian, dan Rumus Nilai Akhir.' +
          visualGuideAsas;
      }

      default:
        return headerContext + 'Susun dokumen perangkat ajar resmi untuk ' + ctx.mapel + '.';
    }
  }

  // ---------------------- 8. EKSEKUSI GENERATOR MULTI-AI (STREAMING, BATCH MODUL & 9-TAHAP AUTO-CHAIN) ----------------------
  function setGenerationButtonsState(running, statusLabel) {
    const btnGen = U.$('btn-generate-stage');
    const spin = U.$('btn-generate-spinner');
    const txt = U.$('btn-generate-text');
    const btnAbort = U.$('btn-abort-generate');
    const btnChain = U.$('btn-batch-chain');

    if (btnGen) btnGen.disabled = running;
    if (btnChain) btnChain.disabled = running;
    if (spin) spin.classList.toggle('hidden', !running);
    if (txt) txt.textContent = running ? (statusLabel || 'Sedang menyusun dengan Multi-AI...') : 'Generate dengan Multi-AI';
    if (btnAbort) btnAbort.classList.toggle('hidden', !running);
  }

  function showStreamBanner(visible, text, charCount) {
    const banner = U.$('studio-stream-banner');
    if (!banner) return;
    banner.classList.toggle('hidden', !visible);
    if (visible) {
      if (text) U.setText('studio-stream-text', text);
      if (charCount != null) U.setText('studio-stream-chars', Number(charCount).toLocaleString('id-ID') + ' kar');
    }
  }

  function buildModulAnnualHeaderToc(ctx, syl, scope) {
    const sch = state.DB.school || {};
    const activeTa = (state.DB.calendar && state.DB.calendar.academicYear) || sch.year || '2026/2027';
    const titleScope = scope === 'SEM1'
      ? 'KOMPILASI MODUL AJAR SEMESTER 1 (GANJIL)'
      : (scope === 'SEM2' ? 'KOMPILASI MODUL AJAR SEMESTER 2 (GENAP)' : 'KOMPILASI MODUL AJAR 1 TAHUN PENUH (SEMESTER 1 & 2)');

    const units = scope === 'SEM1' ? syl.sem1 : (scope === 'SEM2' ? syl.sem2 : syl.all);
    let toc = '# ' + titleScope + ' — ' + ctx.mapel.toUpperCase() + ' KELAS ' + ctx.kelas + '\n\n' +
      'Disusun berdasarkan **' + (syl.sourceLabel || 'Silabus & ATP Kurikulum Nasional') + '** Tahun Ajaran ' + activeTa + '.\n\n';
    if (units.length) {
      toc += '### Daftar Isi Kompilasi Modul Ajar\n' +
        '| No | Semester | Kode TP | Materi Pokok | Alokasi |\n' +
        '| --- | --- | --- | --- | --- |\n' +
        units.map(function (u, idx) {
          return '| ' + (idx + 1) + ' | Sem ' + u.sem + ' | ' + u.kode + ' | ' + u.materi.replace(/\|/g, '/') + ' | ' + u.jp + ' JP (' + u.estMeets + ' pert) |';
        }).join('\n') + '\n';
    }
    return toc;
  }

  async function executeSingleStageTask(stageId, taskOpts) {
    const tOpts = taskOpts || {};
    const prefs = readDesignPrefsFromUI();
    const ctx = getActiveContext();
    const stObj = CONST.PIPELINE_STAGES.find(function (s) { return s.id === stageId; }) || { short: stageId.toUpperCase() };
    const isViewingThis = function () { return state.currentStageId === stageId; };

    state.activeGeneratingStages.add(stageId);
    renderPipelineStepper();

    const makeStreamCallbacks = function (prefixAccum, batchLabel) {
      let activeProviderLabel = 'Multi-AI';
      return {
        onStatus: function (info) {
          activeProviderLabel = (info.provider || 'AI') + ' • ' + (info.keyLabel || '') + ' (' + (info.model || '') + ')';
          if (isViewingThis()) {
            showStreamBanner(
              true,
              (batchLabel ? (batchLabel + ' — ') : '') + activeProviderLabel,
              prefixAccum.length
            );
          }
        },
        onChunk: function (_delta, fullChunk) {
          const combined = prefixAccum ? (prefixAccum + '\n\n' + fullChunk) : fullChunk;
          state.stageDrafts[stageId] = combined;
          const now = Date.now();
          if (isViewingThis() && now - lastStreamPaintAt >= 120) {
            lastStreamPaintAt = now;
            const ed = U.$('doc-raw-editor');
            if (ed && state.studioRightTab === 'editor') {
              ed.value = combined;
              ed.scrollTop = ed.scrollHeight;
            }
            showStreamBanner(
              true,
              (batchLabel ? (batchLabel + ' — ') : '') + activeProviderLabel,
              combined.length
            );
          }
        }
      };
    };

    try {
      // KASUS KHUSUS 1: Tahap 6 (Modul Ajar 1 Tahun / Per Semester berbasis Silabus)
      if (stageId === 'modul' && (prefs.modulScope || 'FULL_YEAR') !== 'SINGLE') {
        const scope = prefs.modulScope || 'FULL_YEAR';
        const syl = extractSyllabusUnitsForModul();
        // Mode Lengkap: 1 Modul Ajar Utuh per panggilan AI agar A–H, Sintaks & Visual tidak pernah terpotong
        const perBatch = prefs.modulDepth === 'ringkas' ? 2 : 1;
        const modulMaxTokens = prefs.modulDepth === 'ringkas' ? 10240 : 14336;
        let combinedOut = buildModulAnnualHeaderToc(ctx, syl, scope);
        state.stageDrafts[stageId] = combinedOut;

        if (syl.all.length > 0) {
          const batches = [];
          let runningModNum = 1;
          const addSemBatches = function (semNum, list) {
            for (let i = 0; i < list.length; i += perBatch) {
              const slice = list.slice(i, i + perBatch);
              batches.push({
                sem: semNum,
                isFirstOfSem: i === 0,
                startNumber: runningModNum,
                units: slice
              });
              runningModNum += slice.length;
            }
          };
          if (scope === 'FULL_YEAR' || scope === 'SEM1') addSemBatches(1, syl.sem1);
          if (scope === 'FULL_YEAR' || scope === 'SEM2') addSemBatches(2, syl.sem2);

          for (let bIdx = 0; bIdx < batches.length; bIdx++) {
            if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
            const b = batches[bIdx];
            if (b.isFirstOfSem) {
              combinedOut += '\n\n## BAGIAN ' + (b.sem === 1 ? 'I' : 'II') + ' — SEMESTER ' + b.sem + ' (' + (b.sem === 1 ? 'GANJIL' : 'GENAP') + ')\n';
            }
            const firstCode = b.units[0] ? b.units[0].kode : ('Unit ' + b.startNumber);
            const batchLabel = b.units.length === 1
              ? ('Modul ' + b.startNumber + '/' + batches.length + ' (' + firstCode + ' • Sem ' + b.sem + ')')
              : ('Modul Batch ' + (bIdx + 1) + '/' + batches.length + ' (Sem ' + b.sem + ')');
            const prompt = buildPromptForStage('modul', {
              modulBatch: {
                sem: b.sem,
                startNumber: b.startNumber,
                units: b.units,
                batchIndex: bIdx + 1,
                totalBatches: batches.length
              }
            });
            const cbs = makeStreamCallbacks(combinedOut, batchLabel);
            const part = await AG.gemini.executeWithMultiKeyPool(prompt, {
              stageId: 'modul',
              stageTag: 'MODUL ' + (bIdx + 1) + '/' + batches.length,
              preferredKeyOffset: (tOpts.preferredKeyOffset || 0) + bIdx,
              maxOutputTokens: modulMaxTokens,
              onStatus: cbs.onStatus,
              onChunk: cbs.onChunk
            });
            combinedOut += '\n\n' + autoTidyStageMarkdown(part);
            state.stageDrafts[stageId] = combinedOut;
            saveStageDocumentById(stageId, true);
          }
          return combinedOut;
        }

        // Fallback ketika Silabus belum dibuat: pecah 2 panggilan per semester agar tiap Modul utuh A–H
        const sems = scope === 'SEM1' ? ['SEM1'] : (scope === 'SEM2' ? ['SEM2'] : ['SEM1', 'SEM2']);
        const partsPerSem = prefs.modulDepth === 'ringkas' ? 1 : 2;
        let fallbackModCounter = 1;
        for (let sIdx = 0; sIdx < sems.length; sIdx++) {
          if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
          const semCode = sems[sIdx];
          combinedOut += '\n\n## BAGIAN ' + (semCode === 'SEM1' ? 'I — SEMESTER 1 (GANJIL)' : 'II — SEMESTER 2 (GENAP)') + '\n';
          for (let pNo = 1; pNo <= partsPerSem; pNo++) {
            if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
            const label = (semCode === 'SEM1' ? 'Modul Sem 1' : 'Modul Sem 2') + (partsPerSem > 1 ? (' (' + pNo + '/' + partsPerSem + ')') : '');
            const prompt = buildPromptForStage('modul', {
              overrideModulSem: semCode,
              modulPartNo: pNo,
              modulPartTotal: partsPerSem,
              startModNum: fallbackModCounter
            });
            const cbs = makeStreamCallbacks(combinedOut, label);
            const part = await AG.gemini.executeWithMultiKeyPool(prompt, {
              stageId: 'modul',
              stageTag: semCode + (partsPerSem > 1 ? ('-' + pNo) : ''),
              preferredKeyOffset: (tOpts.preferredKeyOffset || 0) + (sIdx * partsPerSem) + (pNo - 1),
              maxOutputTokens: modulMaxTokens,
              onStatus: cbs.onStatus,
              onChunk: cbs.onChunk
            });
            combinedOut += '\n\n' + autoTidyStageMarkdown(part);
            state.stageDrafts[stageId] = combinedOut;
            saveStageDocumentById(stageId, true);
            fallbackModCounter += 2;
          }
        }
        return combinedOut;
      }

      // KASUS KHUSUS 2: Tahap 9 (ASAS 1 & 2 dipecah otomatis 2 panggilan ringan anti-timeout)
      if (stageId === 'asas' && (prefs.asasSem || 'BOTH') === 'BOTH') {
        let combinedAsas = '# PAKET LENGKAP ASAS SEMESTER 1 & SEMESTER 2 — ' + ctx.mapel.toUpperCase() + ' KELAS ' + ctx.kelas + '\n';
        const parts = [
          { code: 'SEM1', heading: '## PAKET A — ASAS SEMESTER 1 (GANJIL)', tag: 'ASAS S1' },
          { code: 'SEM2', heading: '## PAKET B — ASAS SEMESTER 2 (GENAP)', tag: 'ASAS S2' }
        ];
        for (let pIdx = 0; pIdx < parts.length; pIdx++) {
          if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
          const p = parts[pIdx];
          combinedAsas += '\n\n' + p.heading + '\n';
          const prompt = buildPromptForStage('asas', { overrideAsasSem: p.code });
          const cbs = makeStreamCallbacks(combinedAsas, p.tag);
          const outPart = await AG.gemini.executeWithMultiKeyPool(prompt, {
            stageId: 'asas',
            stageTag: p.tag,
            preferredKeyOffset: (tOpts.preferredKeyOffset || 0) + pIdx,
            maxOutputTokens: 10240,
            onStatus: cbs.onStatus,
            onChunk: cbs.onChunk
          });
          combinedAsas += '\n\n' + autoTidyStageMarkdown(outPart);
          state.stageDrafts[stageId] = combinedAsas;
          saveStageDocumentById(stageId, true);
        }
        return combinedAsas;
      }

      // KASUS STANDAR (Tahap 1–5, Modul Single, LKPD, Quiz, atau ASAS 1 Semester)
      const prompt = buildPromptForStage(stageId);
      const cbs = makeStreamCallbacks('', stObj.short);
      const stdMaxTokens = stageId === 'modul'
        ? (prefs.modulDepth === 'ringkas' ? 10240 : 14336)
        : undefined;
      const rawOut = await AG.gemini.executeWithMultiKeyPool(prompt, {
        stageId: stageId,
        stageTag: stObj.short,
        preferredKeyOffset: tOpts.preferredKeyOffset || 0,
        maxOutputTokens: stdMaxTokens,
        onStatus: cbs.onStatus,
        onChunk: cbs.onChunk
      });
      const finalClean = autoTidyStageMarkdown(rawOut);
      state.stageDrafts[stageId] = finalClean;
      saveStageDocumentById(stageId, true);
      return finalClean;
    } finally {
      state.activeGeneratingStages.delete(stageId);
      renderPipelineStepper();
      if (isViewingThis()) {
        showStreamBanner(false);
        const ed = U.$('doc-raw-editor');
        if (ed) ed.value = state.stageDrafts[stageId] || '';
        renderDesignStudioPanel();
      }
    }
  }

  async function generateCurrentStage() {
    if (state.isGenerating) return;
    state.isGenerating = true;
    state.userAbortedChain = false;

    const logBox = U.$('ai-execution-log');
    if (logBox) {
      logBox.innerHTML = '';
      logBox.classList.remove('hidden');
    }

    const stObj = CONST.PIPELINE_STAGES.find(function (s) { return s.id === state.currentStageId; });
    setGenerationButtonsState(true, 'Menyusun ' + (stObj ? stObj.short : 'dokumen') + '...');

    try {
      await executeSingleStageTask(state.currentStageId, { preferredKeyOffset: 0 });
      // Otomatis tampilkan Pratinjau Visual agar hasil langsung terlihat rapi (bukan script mentah)
      setStudioRightTab('preview');
      U.showToast('Dokumen ' + (stObj ? stObj.short : '') + ' selesai disusun & ditampilkan pada Pratinjau Visual!', 'success');
    } catch (err) {
      if (AG.gemini && typeof AG.gemini.appendAiLog === 'function') {
        AG.gemini.appendAiLog('ERROR: ' + (err.message || err));
      }
      if (!state.userAbortedChain) {
        U.showToast('Gagal generate: ' + (err.message || err), 'error');
      }
    } finally {
      state.isGenerating = false;
      setGenerationButtonsState(false);
      showStreamBanner(false);
      renderStagePanel();
    }
  }

  /**
   * Menjalankan 1 gelombang tahap secara paralel dengan pembatasan jumlah worker
   * sesuai jumlah API Key aktif serta isolasi error per tahap agar tahap lain tetap jalan.
   */
  async function runWaveWithConcurrency(stageIds, maxWorkers, waveOffset) {
    const concurrency = Math.max(1, Math.min(maxWorkers, stageIds.length));
    let cursor = 0;
    const results = [];

    async function worker(workerIdx) {
      while (cursor < stageIds.length) {
        if (state.userAbortedChain) return;
        const idx = cursor++;
        const sid = stageIds[idx];
        const stObj = CONST.PIPELINE_STAGES.find(function (s) { return s.id === sid; }) || { short: sid.toUpperCase() };
        try {
          if (idx === 0) selectPipelineStage(sid);
          await executeSingleStageTask(sid, { preferredKeyOffset: waveOffset + workerIdx + idx });
          results.push({ id: sid, label: stObj.short, ok: true });
        } catch (err) {
          const msg = (err && err.message) ? err.message : String(err);
          if (AG.gemini && typeof AG.gemini.appendAiLog === 'function') {
            AG.gemini.appendAiLog('[' + stObj.short + '] GAGAL: ' + msg);
          }
          results.push({ id: sid, label: stObj.short, ok: false, error: msg });
        }
      }
    }

    const pool = [];
    for (let w = 0; w < concurrency; w++) {
      pool.push(worker(w));
    }
    await Promise.all(pool);
    return results;
  }

  /**
   * Mengambil Pool Efektif (gabungan API Key Pribadi + Pool Bersama Sekolah)
   * sehingga guru tanpa key pribadi tetap bisa menjalankan Parallel Auto-Chain 9 Tahap.
   */
  function getAvailableEffectivePool() {
    if (AG.gemini && typeof AG.gemini.getEffectiveKeyPool === 'function') {
      return AG.gemini.getEffectiveKeyPool();
    }
    const personal = (state.currentUser && Array.isArray(state.currentUser.apiKeys))
      ? state.currentUser.apiKeys
      : [];
    return {
      keys: personal,
      personalKeys: personal,
      usableSharedKeys: [],
      enabledSharedKeys: [],
      quota: { isExhausted: false, usedToday: 0, limit: 0 }
    };
  }

  /**
   * Menjalankan gelombang Parallel Auto-Chain berdasarkan mode:
   * - 'all9'    : Lengkap semua 9 tahap (CP → ASAS 1 & 2)
   * - 'missing' : Hanya melanjutkan tahap yang masih kosong (mis. Tahap 6–9)
   * - 'core5'   : Khusus Tahap 1–5 (CP → Silabus)
   */
  async function executeAutoChainWaves(mode) {
    if (state.isGenerating) return;
    const poolInfo = getAvailableEffectivePool();
    if (!state.currentUser || !poolInfo.keys.length) {
      const msg = (poolInfo.quota && poolInfo.quota.isExhausted && poolInfo.enabledSharedKeys.length > 0)
        ? ('Jatah harian Pool Sekolah habis (' + poolInfo.quota.usedToday + '/' + poolInfo.quota.limit + ' req). Tambahkan API Key Pribadi di menu 6 untuk melanjutkan.')
        : 'Belum ada API Key AI yang aktif (Pribadi maupun Pool Sekolah). Silakan buka menu 6.';
      U.showToast(msg, 'warning');
      if (AG.master) AG.master.switchTab('apikeys');
      return;
    }

    const ed = U.$('doc-raw-editor');
    if (ed && state.currentStageId) {
      state.stageDrafts[state.currentStageId] = ed.value;
    }

    const targetWaves = ALL_CHAIN_WAVES
      .filter(function (_w, idx) { return mode === 'core5' ? idx < 4 : true; })
      .map(function (w) {
        const filteredStages = mode === 'missing'
          ? w.stages.filter(function (sid) { return !state.stageDrafts[sid] || !state.stageDrafts[sid].trim(); })
          : w.stages.slice();
        return { label: w.label, stages: filteredStages, critical: w.critical };
      })
      .filter(function (w) { return w.stages.length > 0; });

    const totalTarget = targetWaves.reduce(function (acc, w) { return acc + w.stages.length; }, 0);
    if (!totalTarget) {
      U.showToast('Seluruh 9 tahap sudah terisi! Anda langsung dapat mengunduh paket .ZIP.', 'success');
      return;
    }

    state.isGenerating = true;
    state.userAbortedChain = false;
    const logBox = U.$('ai-execution-log');
    if (logBox) {
      logBox.innerHTML = '';
      logBox.classList.remove('hidden');
    }

    const usableKeys = poolInfo.keys.filter(function (k) {
      return k && k.status !== 'invalid' && k.status !== 'quota_empty';
    });
    const maxWorkers = Math.max(1, Math.min(3, usableKeys.length || poolInfo.keys.length));
    const modeDesc = mode === 'missing'
      ? ('Melanjutkan ' + totalTarget + ' tahap tersisa')
      : (mode === 'core5' ? 'Auto-Chain Tahap 1–5 (CP → Silabus)' : 'Auto-Chain Lengkap 9 Tahap (CP → ASAS)');

    setGenerationButtonsState(true, modeDesc + '...');
    U.showToast(modeDesc + ' memakai ' + maxWorkers + ' worker Multi-AI...', 'info');

    const succeeded = [];
    const failed = [];

    try {
      for (let wIdx = 0; wIdx < targetWaves.length; wIdx++) {
        if (state.userAbortedChain) break;
        const wave = targetWaves[wIdx];
        setGenerationButtonsState(true, wave.label + ' (' + succeeded.length + '/' + totalTarget + ')...');
        if (AG.gemini && typeof AG.gemini.appendAiLog === 'function') {
          AG.gemini.appendAiLog('=== ' + wave.label + ' ===');
        }

        const waveRes = await runWaveWithConcurrency(wave.stages, maxWorkers, wIdx);
        waveRes.forEach(function (r) {
          if (r.ok) succeeded.push(r.label);
          else failed.push(r);
        });

        // Jika tahap pondasi CP gagal total (mis. semua key invalid/offline), hentikan agar tidak berulang gagal
        if (wave.critical && waveRes.every(function (r) { return !r.ok; })) {
          break;
        }
      }

      if (!state.userAbortedChain) {
        if (succeeded.length > 0) {
          setStudioRightTab('preview');
        }
        if (failed.length === 0) {
          U.showToast('Selesai! ' + succeeded.length + ' tahap (' + succeeded.join(', ') + ') tuntas & siap ekspor DOCX/PDF/ZIP.', 'success');
        } else if (succeeded.length > 0) {
          const failNames = failed.map(function (f) { return f.label; }).join(', ');
          U.showToast(succeeded.length + ' tahap selesai, namun ' + failed.length + ' tahap gagal (' + failNames + '). Klik Auto-Chain lagi untuk melanjutkan sisanya.', 'warning');
        } else {
          U.showToast('Auto-Chain gagal memulai: ' + (failed[0] ? failed[0].error : 'Periksa API Key Anda.'), 'error');
        }
      }
    } finally {
      state.isGenerating = false;
      setGenerationButtonsState(false);
      showStreamBanner(false);
      renderPipelineStepper();
      renderStagePanel();
    }
  }

  function startAutoChainMode(mode) {
    U.closeModal();
    executeAutoChainWaves(mode || 'all9');
  }

  /**
   * Titik masuk tombol Parallel Auto-Chain:
   * - Jika seluruh 9 tahap masih kosong -> langsung menyusun 9 tahap penuh (CP → ASAS)
   * - Jika sebagian tahap sudah terisi -> tawarkan "Lanjutkan Sisa" atau "Generate Ulang Semua"
   */
  function runBatchChain() {
    if (state.isGenerating) return;
    const poolInfo = getAvailableEffectivePool();
    if (!state.currentUser || !poolInfo.keys.length) {
      const msg = (poolInfo.quota && poolInfo.quota.isExhausted && poolInfo.enabledSharedKeys.length > 0)
        ? ('Jatah harian Pool Sekolah habis (' + poolInfo.quota.usedToday + '/' + poolInfo.quota.limit + ' req). Tambahkan API Key Pribadi di menu 6 untuk melanjutkan.')
        : 'Belum ada API Key AI yang aktif (Pribadi maupun Pool Sekolah). Silakan buka menu 6.';
      U.showToast(msg, 'warning');
      if (AG.master) AG.master.switchTab('apikeys');
      return;
    }

    const ed = U.$('doc-raw-editor');
    if (ed && state.currentStageId) {
      state.stageDrafts[state.currentStageId] = ed.value;
    }

    const filledStages = CONST.PIPELINE_STAGES.filter(function (s) {
      return Boolean(state.stageDrafts[s.id] && state.stageDrafts[s.id].trim());
    });
    const missingStages = CONST.PIPELINE_STAGES.filter(function (s) {
      return !state.stageDrafts[s.id] || !state.stageDrafts[s.id].trim();
    });

    if (filledStages.length === 0) {
      executeAutoChainWaves('all9');
      return;
    }

    const missingListText = missingStages.map(function (s) { return s.step + '. ' + s.short; }).join(', ');
    U.openModal(
      'Pilih Mode Parallel Auto-Chain (9 Tahap)',
      '<div class="space-y-3 text-xs text-slate-700">' +
        '<p>Saat ini sudah tersedia <strong>' + filledStages.length + ' dari 9 tahap</strong> perangkat ajar.</p>' +
        (missingStages.length > 0
          ? '<div class="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-950">' +
              '<strong>Tahap belum terisi (' + missingStages.length + ' file):</strong><br/>' +
              '<span class="font-mono text-[11px]">' + U.escapeHtml(missingListText) + '</span>' +
            '</div>'
          : '<div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">' +
              'Seluruh <strong>9 tahap</strong> sudah terisi lengkap. Anda bisa langsung mengunduh paket <strong>.ZIP</strong> atau men-generate ulang seluruhnya.' +
            '</div>') +
      '</div>',
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100">Batal</button>' +
      '<button type="button" onclick="startAutoChainMode(\'all9\')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold">Generate Ulang Semua (9 Tahap)</button>' +
      (missingStages.length > 0
        ? '<button type="button" onclick="startAutoChainMode(\'missing\')" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Lanjutkan Sisa (' + missingStages.length + ' Tahap)</button>'
        : '')
    );
  }

  // ---------------------- 9. SIMPAN & ARSIP DOKUMEN ----------------------
  function saveStageDocumentById(stageId, silent) {
    if (!state.currentUser) return;
    const content = String(state.stageDrafts[stageId] || '').trim();
    if (!content) {
      if (!silent) U.showToast('Belum ada isi dokumen untuk disimpan.', 'warning');
      return;
    }

    const st = CONST.PIPELINE_STAGES.find(function (s) { return s.id === stageId; });
    const ctx = getActiveContext();

    const existingIdx = state.DB.documents.findIndex(function (d) {
      return d.stageId === stageId &&
        d.teacherId === state.currentUser.id &&
        String(d.mapel || '').trim().toLowerCase() === ctx.mapel.toLowerCase() &&
        String(d.kelas || '').trim().toLowerCase() === ctx.kelas.toLowerCase();
    });

    const record = {
      id: existingIdx >= 0 ? state.DB.documents[existingIdx].id : U.uid('doc'),
      stageId: stageId,
      stageLabel: st ? st.short : stageId.toUpperCase(),
      stageTitle: st ? st.title : stageId,
      teacherId: state.currentUser.id,
      teacherName: state.currentUser.name,
      mapel: ctx.mapel,
      jenjang: ctx.jenjang,
      kelas: ctx.kelas,
      fase: ctx.fase,
      content: content,
      updatedAt: Date.now()
    };

    if (existingIdx >= 0) state.DB.documents[existingIdx] = record;
    else state.DB.documents.unshift(record);

    S.saveLocalDB();
    if (stageId === state.currentStageId) {
      U.setText(
        'stage-saved-indicator',
        'Tersimpan • ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      );
    }
    if (AG.master && typeof AG.master.updateNavCounters === 'function') {
      AG.master.updateNavCounters();
    }
    renderArchiveTable();
    if (!silent) U.showToast('Dokumen ' + record.stageLabel + ' tersimpan ke server.', 'success');
  }

  function saveCurrentDocument(silent) {
    const ed = U.$('doc-raw-editor');
    if (ed && state.studioRightTab === 'editor' && state.currentStageId) {
      state.stageDrafts[state.currentStageId] = ed.value;
    }
    saveStageDocumentById(state.currentStageId, Boolean(silent));
  }

  function populateArchiveStageFilter() {
    const sel = U.$('archive-stage-filter');
    if (!sel) return;
    sel.innerHTML = '<option value="ALL">Semua Tahap</option>' +
      CONST.PIPELINE_STAGES.map(function (s) {
        return '<option value="' + s.id + '">' + s.step + '. ' + U.escapeHtml(s.short) + '</option>';
      }).join('');
  }

  function renderArchiveTable() {
    const tbody = U.$('archive-tbody');
    if (!tbody || !state.currentUser) return;
    const q = (U.$('archive-search') ? U.$('archive-search').value : '').trim().toLowerCase();
    const sf = U.$('archive-stage-filter') ? U.$('archive-stage-filter').value : 'ALL';
    const isAdmin = state.currentUser.role === 'admin';

    const list = (state.DB.documents || []).filter(function (d) {
      if (!isAdmin && d.teacherId !== state.currentUser.id) return false;
      if (sf !== 'ALL' && d.stageId !== sf) return false;
      if (!q) return true;
      return String(d.mapel || '').toLowerCase().includes(q) ||
        String(d.stageTitle || '').toLowerCase().includes(q) ||
        String(d.teacherName || '').toLowerCase().includes(q);
    });

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-8 text-center text-slate-400">Belum ada dokumen tersimpan di arsip.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(function (d) {
      return '<tr class="hover:bg-slate-50">' +
        '<td class="py-2.5 px-3"><span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">' + U.escapeHtml(d.stageLabel) + '</span></td>' +
        '<td class="py-2.5 px-3"><div class="font-semibold text-slate-900">' + U.escapeHtml(d.mapel) + '</div><div class="text-[11px] text-slate-500">' + U.escapeHtml(d.jenjang) + ' Kelas ' + U.escapeHtml(d.kelas) + ' • Fase ' + U.escapeHtml(d.fase) + '</div></td>' +
        '<td class="py-2.5 px-3 text-slate-700">' + U.escapeHtml(d.teacherName) + '</td>' +
        '<td class="py-2.5 px-3 font-mono text-[11px] text-slate-500">' + U.escapeHtml(U.formatDateTime(d.updatedAt)) + '</td>' +
        '<td class="py-2.5 px-3 text-right whitespace-nowrap">' +
          '<button type="button" onclick="loadArchiveDocument(\'' + d.id + '\')" class="text-indigo-600 hover:text-indigo-800 font-semibold mr-2">Buka</button>' +
          '<button type="button" onclick="downloadArchiveItemDocx(\'' + d.id + '\')" class="text-blue-600 hover:text-blue-800 font-semibold mr-2">DOCX</button>' +
          '<button type="button" onclick="downloadArchiveItemPdf(\'' + d.id + '\')" class="text-rose-600 hover:text-rose-800 font-semibold mr-2">PDF</button>' +
          '<button type="button" onclick="deleteArchiveDocument(\'' + d.id + '\')" class="text-slate-500 hover:text-rose-700 font-medium">Hapus</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function loadArchiveDocument(docId) {
    const d = (state.DB.documents || []).find(function (x) { return x.id === docId; });
    if (!d) return;
    U.setVal('ctx-mapel', d.mapel);
    U.setVal('ctx-jenjang', d.jenjang);
    U.setVal('ctx-kelas', d.kelas);
    U.setVal('ctx-fase', d.fase);
    state.stageDrafts[d.stageId] = d.content;
    state.currentStageId = d.stageId;
    if (AG.master) AG.master.switchTab('pipeline');
    setStudioRightTab('preview');
    renderPipelineStepper();
    renderStagePanel();
    U.showToast('Dokumen ' + d.stageLabel + ' dimuat pada Pratinjau Visual.', 'info');
  }

  function deleteArchiveDocument(docId) {
    state.DB.documents = (state.DB.documents || []).filter(function (x) { return x.id !== docId; });
    S.saveLocalDB();
    renderArchiveTable();
    if (AG.master && typeof AG.master.updateNavCounters === 'function') {
      AG.master.updateNavCounters();
    }
    U.showToast('Dokumen dihapus dari arsip.', 'info');
  }

  // ---------------------- 10. AKSI SALIN & EKSPOR DOCX / PDF / ZIP ----------------------
  function copyCurrentDocument() {
    const ed = U.$('doc-raw-editor');
    const md = (ed && state.studioRightTab === 'editor') ? ed.value : (state.stageDrafts[state.currentStageId] || '');
    if (!md.trim()) { U.showToast('Dokumen masih kosong.', 'warning'); return; }
    if (U.copyTextFallback(md)) U.showToast('Teks dokumen disalin ke clipboard.', 'success');
    else U.showToast('Gagal menyalin teks.', 'error');
  }

  function downloadStageDocxById(stageId) {
    const ed = U.$('doc-raw-editor');
    if (ed && state.studioRightTab === 'editor' && state.currentStageId) state.stageDrafts[state.currentStageId] = ed.value;
    const md = state.stageDrafts[stageId] || '';
    if (!AG.exporter || typeof AG.exporter.exportStageDocx !== 'function') {
      U.showToast('Modul ekspor DOCX (js/06b-export-docx.js) belum dimuat.', 'error');
      return;
    }
    AG.exporter.exportStageDocx(stageId, md);
  }

  function downloadStagePdfById(stageId) {
    const ed = U.$('doc-raw-editor');
    if (ed && state.studioRightTab === 'editor' && state.currentStageId) state.stageDrafts[state.currentStageId] = ed.value;
    const md = state.stageDrafts[stageId] || '';
    if (!AG.exporter || typeof AG.exporter.exportStagePdf !== 'function') {
      U.showToast('Modul ekspor PDF (js/06c-export-pdf.js) belum dimuat.', 'error');
      return;
    }
    AG.exporter.exportStagePdf(stageId, md);
  }

  function downloadCurrentDocx() {
    downloadStageDocxById(state.currentStageId);
  }

  function downloadCurrentPdf() {
    downloadStagePdfById(state.currentStageId);
  }

  function downloadSelectedZip() {
    const ed = U.$('doc-raw-editor');
    if (ed && state.studioRightTab === 'editor' && state.currentStageId) state.stageDrafts[state.currentStageId] = ed.value;
    const fmt = U.$('studio-zip-format') ? U.$('studio-zip-format').value : 'both';
    const ids = CONST.PIPELINE_STAGES
      .filter(function (s) {
        return Boolean(state.stageDrafts[s.id] && state.stageDrafts[s.id].trim()) && !exportDeselectedStages.has(s.id);
      })
      .map(function (s) { return s.id; });
    if (!AG.exporter || typeof AG.exporter.exportStagesAsZip !== 'function') {
      U.showToast('Modul ekspor ZIP (js/06d-export-zip.js) belum dimuat.', 'error');
      return;
    }
    AG.exporter.exportStagesAsZip(ids, fmt);
  }

  function downloadAllReadyZip() {
    const ed = U.$('doc-raw-editor');
    if (ed && state.studioRightTab === 'editor' && state.currentStageId) state.stageDrafts[state.currentStageId] = ed.value;
    const fmt = U.$('studio-zip-format') ? U.$('studio-zip-format').value : 'both';
    const ids = CONST.PIPELINE_STAGES
      .filter(function (s) { return Boolean(state.stageDrafts[s.id] && state.stageDrafts[s.id].trim()); })
      .map(function (s) { return s.id; });
    if (!AG.exporter || typeof AG.exporter.exportStagesAsZip !== 'function') {
      U.showToast('Modul ekspor ZIP (js/06d-export-zip.js) belum dimuat.', 'error');
      return;
    }
    AG.exporter.exportStagesAsZip(ids, fmt);
  }

  function downloadArchiveItemDocx(docId) {
    const d = (state.DB.documents || []).find(function (x) { return x.id === docId; });
    if (!d || !AG.exporter || typeof AG.exporter.exportStageDocx !== 'function') return;
    AG.exporter.exportStageDocx(d.stageId, d.content, {
      mapel: d.mapel, jenjang: d.jenjang, kelas: d.kelas, fase: d.fase, teacherName: d.teacherName
    });
  }

  function downloadArchiveItemPdf(docId) {
    const d = (state.DB.documents || []).find(function (x) { return x.id === docId; });
    if (!d || !AG.exporter || typeof AG.exporter.exportStagePdf !== 'function') return;
    AG.exporter.exportStagePdf(d.stageId, d.content, {
      mapel: d.mapel, jenjang: d.jenjang, kelas: d.kelas, fase: d.fase, teacherName: d.teacherName
    });
  }

  function downloadAllArchiveZip() {
    const fmt = U.$('archive-zip-format') ? U.$('archive-zip-format').value : 'both';
    if (!AG.exporter || typeof AG.exporter.exportArchiveRecordsAsZip !== 'function') {
      U.showToast('Modul ekspor ZIP (js/06d-export-zip.js) belum dimuat.', 'error');
      return;
    }
    AG.exporter.exportArchiveRecordsAsZip([], fmt);
  }

  // ---------------------- 11. EKSPOR NAMESPACE & HANDLER GLOBAL ----------------------
  AG.pipeline = {
    getActiveContext: getActiveContext,
    syncFaseFromJenjang: syncFaseFromJenjang,
    hydrateDraftsFromArchiveForContext: hydrateDraftsFromArchiveForContext,
    onContextChange: onContextChange,
    extractSyllabusUnitsForModul: extractSyllabusUnitsForModul,
    renderPipelineStepper: renderPipelineStepper,
    selectPipelineStage: selectPipelineStage,
    goToNextStage: goToNextStage,
    renderStagePanel: renderStagePanel,
    mountDesignStudioShell: mountDesignStudioShell,
    setStudioRightTab: setStudioRightTab,
    renderLiveVisualPreviewPane: renderLiveVisualPreviewPane,
    renderDesignStudioPanel: renderDesignStudioPanel,
    autoTidyStageMarkdown: autoTidyStageMarkdown,
    tidyCurrentStageDocument: tidyCurrentStageDocument,
    tidyAllStageDocuments: tidyAllStageDocuments,
    insertEditorSnippet: insertEditorSnippet,
    renderCurrentStageAiImages: renderCurrentStageAiImages,
    buildPromptForStage: buildPromptForStage,
    generateCurrentStage: generateCurrentStage,
    executeAutoChainWaves: executeAutoChainWaves,
    runBatchChain: runBatchChain,
    saveCurrentDocument: saveCurrentDocument,
    populateArchiveStageFilter: populateArchiveStageFilter,
    renderArchiveTable: renderArchiveTable,
    loadArchiveDocument: loadArchiveDocument,
    deleteArchiveDocument: deleteArchiveDocument
  };

  Object.assign(window, {
    syncFaseFromJenjang: syncFaseFromJenjang,
    onContextChange: onContextChange,
    updateDesignPref: updateDesignPref,
    selectPipelineStage: selectPipelineStage,
    goToNextStage: goToNextStage,
    setStudioRightTab: setStudioRightTab,
    renderLiveVisualPreviewPane: renderLiveVisualPreviewPane,
    tidyCurrentStageDocument: tidyCurrentStageDocument,
    tidyAllStageDocuments: tidyAllStageDocuments,
    insertEditorSnippet: insertEditorSnippet,
    renderCurrentStageAiImages: renderCurrentStageAiImages,
    confirmClearCurrentStageDraft: confirmClearCurrentStageDraft,
    generateCurrentStage: generateCurrentStage,
    startAutoChainMode: startAutoChainMode,
    runBatchChain: runBatchChain,
    saveCurrentDocument: saveCurrentDocument,
    copyCurrentDocument: copyCurrentDocument,
    downloadCurrentDocx: downloadCurrentDocx,
    downloadCurrentPdf: downloadCurrentPdf,
    downloadStageDocxById: downloadStageDocxById,
    downloadStagePdfById: downloadStagePdfById,
    toggleExportStageCheckbox: toggleExportStageCheckbox,
    selectAllExportCheckboxes: selectAllExportCheckboxes,
    downloadSelectedZip: downloadSelectedZip,
    downloadAllReadyZip: downloadAllReadyZip,
    renderArchiveTable: renderArchiveTable,
    loadArchiveDocument: loadArchiveDocument,
    deleteArchiveDocument: deleteArchiveDocument,
    downloadArchiveItemDocx: downloadArchiveItemDocx,
    downloadArchiveItemPdf: downloadArchiveItemPdf,
    downloadAllArchiveZip: downloadAllArchiveZip
  });
})(window);
