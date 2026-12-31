/* ============================================================================
   AdminGuru Pro 2026 — js/03-master-data.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   1. Autentikasi Multi-Peran (Admin & Guru) + Manajemen Sesi Login
   2. Navigasi Sidebar, Tab Workspace & Sinkronisasi Badge Counter
   3. Identitas Sekolah, Logo Kop Surat (Dinas & Sekolah) + Standar Kertas/Font
   4. Regulasi Kurikulum Nasional & Master CP 2026/2027 (BKPDM 020/2026)
   5. Kalender Pendidikan Global Multi-Tahun (TA 2025/2026 – 2035/2036+)
      & Mode Advance Per Hari (otomatis jumlah hari global, Tahun Kabisat,
      Libur Nasional RI, 5/6 hari sekolah, hari mengajar mapel, dan sinkron
      dua arah dengan Matriks Mingguan M1–M5 PROMES)
   6. Daftar Murid (Input Manual & Smart Import/Export Excel XLSX)
   7. Daftar Guru & Manajemen Akun Login (Admin + Smart Import/Export XLSX)
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const CONST = AG.CONST;
  const state = AG.state;
  const U = AG.util;
  const S = AG.storage;

  // Kuas aktif pada tampilan Kalender Advance Per Hari ('EF'|'STS'|'ASAS'|'LB'|'KG'|'NOTE')
  let activeCalendarBrush = 'EF';

  // ---------------------- 1. AUTENTIKASI & MANAJEMEN SESI ----------------------
  function toggleLoginPassword() {
    const inp = U.$('login-password');
    const btn = U.$('toggle-pass-btn');
    if (!inp || !btn) return;
    if (inp.type === 'password') {
      inp.type = 'text';
      btn.textContent = 'Sembunyi';
    } else {
      inp.type = 'password';
      btn.textContent = 'Lihat';
    }
  }

  function fillDemoAccount(username, password, autoSubmit) {
    U.setVal('login-username', username);
    U.setVal('login-password', password);
    const errEl = U.$('login-error');
    if (errEl) errEl.classList.add('hidden');
    if (autoSubmit) performLogin(username, password);
  }

  function handleLoginSubmit(e) {
    if (e && e.preventDefault) e.preventDefault();
    const u = (U.$('login-username') ? U.$('login-username').value : '').trim();
    const p = (U.$('login-password') ? U.$('login-password').value : '');
    performLogin(u, p);
    return false;
  }

  function performLogin(usernameInput, passwordInput) {
    const errEl = U.$('login-error');
    if (errEl) errEl.classList.add('hidden');

    S.ensureDefaultAccountsExist();
    const uname = String(usernameInput || '').trim().toLowerCase();
    const pass = String(passwordInput || '');

    if (!uname || !pass) {
      if (errEl) {
        errEl.textContent = 'Username dan password wajib diisi.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    const found = state.DB.teachers.find(function (t) {
      const tUser = String(t.username || '').trim().toLowerCase();
      const tNip = String(t.nip || '').trim().toLowerCase();
      return (tUser === uname || (tNip && tNip === uname)) && String(t.password || '') === pass;
    });

    if (!found) {
      if (errEl) {
        errEl.textContent = 'Username/NIP atau password salah. Gunakan admin/admin123 atau guru/guru123 untuk uji coba.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    state.currentUser = found;
    try {
      localStorage.setItem(CONST.STORAGE_KEYS.SESSION, JSON.stringify({
        userId: found.id,
        loginAt: Date.now()
      }));
    } catch (_) {}

    try {
      enterAppShell();
      U.showToast('Selamat datang, ' + found.name + '!', 'success');
    } catch (err) {
      console.error('[AdminGuru Pro] Gagal membuka workspace setelah login:', err);
      if (errEl) {
        errEl.textContent = 'Terjadi error saat membuka aplikasi: ' + (err && err.message ? err.message : String(err));
        errEl.classList.remove('hidden');
      }
    }
  }

  function enterAppShell() {
    const loginView = U.$('login-view');
    const appShell = U.$('app-shell');
    if (loginView) loginView.classList.add('hidden');
    if (appShell) appShell.classList.remove('hidden');

    U.setVal('ctx-mapel', state.currentUser.mapel || 'Informatika');
    U.setVal('ctx-jenjang', state.currentUser.jenjang || 'SMP');
    U.setVal('ctx-kelas', state.currentUser.kelas || 'VII');
    U.setVal('ctx-fase', state.currentUser.fase || 'D');

    state.stageDrafts = {};
    if (AG.pipeline && typeof AG.pipeline.hydrateDraftsFromArchiveForContext === 'function') {
      AG.pipeline.hydrateDraftsFromArchiveForContext();
    }
    if (AG.pipeline && typeof AG.pipeline.mountDesignStudioShell === 'function') {
      AG.pipeline.mountDesignStudioShell();
    }

    syncAllUI();
    switchTab('pipeline');
  }

  function logoutUser() {
    if (AG.gemini && typeof AG.gemini.abortActiveGeneration === 'function') {
      AG.gemini.abortActiveGeneration(true);
    }
    state.currentUser = null;
    state.stageDrafts = {};
    try { localStorage.removeItem(CONST.STORAGE_KEYS.SESSION); } catch (_) {}

    const loginView = U.$('login-view');
    const appShell = U.$('app-shell');
    if (appShell) appShell.classList.add('hidden');
    if (loginView) loginView.classList.remove('hidden');
    U.setVal('login-password', '');
    U.showToast('Anda telah keluar dari sistem.', 'info');
  }

  function restoreSessionIfValid() {
    try {
      const raw = localStorage.getItem(CONST.STORAGE_KEYS.SESSION);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.userId) return false;
      const found = state.DB.teachers.find(function (t) { return t.id === parsed.userId; });
      if (!found) return false;
      state.currentUser = found;
      enterAppShell();
      return true;
    } catch (_) {
      return false;
    }
  }

  // ---------------------- 2. NAVIGASI & SINKRONISASI UI ----------------------
  function toggleMobileSidebar() {
    const sb = U.$('app-sidebar');
    const bd = U.$('sidebar-backdrop');
    if (!sb || !bd) return;
    const isClosed = sb.classList.contains('-translate-x-full');
    if (isClosed) {
      sb.classList.remove('-translate-x-full');
      bd.classList.remove('hidden');
    } else {
      sb.classList.add('-translate-x-full');
      bd.classList.add('hidden');
    }
  }

  function switchTab(tabName) {
    state.currentTab = tabName;
    document.querySelectorAll('.tab-panel').forEach(function (el) { el.classList.add('hidden'); });
    const target = U.$('tab-' + tabName);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      if (btn.getAttribute('data-tab') === tabName) btn.classList.add('nav-btn-active');
      else btn.classList.remove('nav-btn-active');
    });

    const sb = U.$('app-sidebar');
    const bd = U.$('sidebar-backdrop');
    if (sb && !sb.classList.contains('-translate-x-full') && window.innerWidth < 1024) {
      sb.classList.add('-translate-x-full');
      if (bd) bd.classList.add('hidden');
    }

    if (tabName === 'archive' && AG.pipeline) AG.pipeline.renderArchiveTable();
    if (tabName === 'calendar') syncCalendarUI();
    if (tabName === 'students') renderStudentsTable();
    if (tabName === 'apikeys' && AG.gemini) {
      if (typeof AG.gemini.syncApiKeyHeaderAndConfig === 'function') AG.gemini.syncApiKeyHeaderAndConfig();
      else AG.gemini.renderApiKeysTable();
    }
    if (tabName === 'teachers') renderTeachersTable();
    if (tabName === 'school') syncSchoolUI();
    if (tabName === 'pipeline' && AG.pipeline) AG.pipeline.renderDesignStudioPanel();
  }

  function syncAllUI() {
    if (!state.currentUser) return;
    U.setText('header-user-name', state.currentUser.name);
    U.setText(
      'header-user-role',
      state.currentUser.role === 'admin' ? 'Admin Kurikulum' : ('Guru • ' + (state.currentUser.mapel || '-'))
    );
    U.setText(
      'ctx-teacher-display',
      state.currentUser.name + (state.currentUser.nip ? ' (NIP. ' + state.currentUser.nip + ')' : '')
    );

    syncSchoolUI();
    syncRegulationUI();
    syncCalendarUI();
    syncRombelDropdowns();
    if (AG.gemini && typeof AG.gemini.syncApiKeyHeaderAndConfig === 'function') {
      AG.gemini.syncApiKeyHeaderAndConfig();
    }
    if (AG.pipeline) {
      if (typeof AG.pipeline.renderPipelineStepper === 'function') AG.pipeline.renderPipelineStepper();
      if (typeof AG.pipeline.renderStagePanel === 'function') AG.pipeline.renderStagePanel();
      if (typeof AG.pipeline.populateArchiveStageFilter === 'function') AG.pipeline.populateArchiveStageFilter();
      if (typeof AG.pipeline.renderArchiveTable === 'function') AG.pipeline.renderArchiveTable();
    }
    renderStudentsTable();
    renderTeachersTable();
    updateNavCounters();
  }

  function updateNavCounters() {
    U.setText('nav-count-docs', state.DB.documents.length);
    U.setText('nav-count-students', state.DB.students.length);
    U.setText('nav-count-teachers', state.DB.teachers.length);

    let keyCount = state.currentUser && Array.isArray(state.currentUser.apiKeys)
      ? state.currentUser.apiKeys.length
      : 0;
    if (AG.gemini && typeof AG.gemini.getEffectiveKeyPool === 'function') {
      keyCount = AG.gemini.getEffectiveKeyPool().keys.length;
    }
    U.setText('nav-count-keys', keyCount);

    const st = computeCalendarStats();
    U.setText('nav-count-jp', (st.s1.jp + st.s2.jp) + ' JP');
  }

  // ---------------------- 3. IDENTITAS SEKOLAH & LOGO ----------------------
  function syncSchoolUI() {
    const s = state.DB.school;
    U.setVal('sch-instansi', s.instansi);
    U.setVal('sch-name', s.name);
    U.setVal('sch-npsn', s.npsn);
    U.setVal('sch-address', s.address);
    U.setVal('sch-city', s.city);
    U.setVal('sch-year', s.year);
    U.setVal('sch-kepsek', s.kepsek);
    U.setVal('sch-kepsek-nip', s.kepsekNip);
    U.setVal('sch-logo-size', String(s.logoSize || 72));
    U.setVal('paper-size-select', s.paperSize || 'A4');
    U.setVal('paper-orientation-select', s.paperOrientation || 'auto');
    U.setVal('doc-font-select', s.docFont || 'sans');
    U.setVal('doc-density-select', s.docDensity || 'standard');
    U.setVal('sch-paper-size', s.paperSize || 'A4');
    U.setVal('sch-paper-orient', s.paperOrientation || 'auto');
    U.setVal('sch-doc-font', s.docFont || 'sans');
    U.setVal('sch-doc-density', s.docDensity || 'standard');

    U.setText('header-school-name', s.name || 'AdminGuru Pro 2026');
    updateSchoolLogoPreviews();
  }

  function updateSchoolLogoPreviews() {
    const s = state.DB.school;
    const sizeSel = U.$('sch-logo-size');
    const px = Number(sizeSel ? sizeSel.value : (s.logoSize || 72)) || 72;

    applyLogoToElements(s.logoDinas, px, [
      { img: 'preview-logo-dinas', placeholder: 'placeholder-logo-dinas' }
    ]);
    applyLogoToElements(s.logoSekolah, px, [
      { img: 'preview-logo-sekolah', placeholder: 'placeholder-logo-sekolah' }
    ]);
  }

  function applyLogoToElements(dataUrl, px, targets) {
    targets.forEach(function (t) {
      const img = U.$(t.img);
      const wrap = t.wrap ? U.$(t.wrap) : null;
      const ph = t.placeholder ? U.$(t.placeholder) : null;
      if (!img) return;
      if (dataUrl) {
        img.src = dataUrl;
        img.classList.remove('hidden');
        if (wrap) {
          img.style.width = px + 'px';
          img.style.height = px + 'px';
          wrap.classList.remove('hidden');
        }
        if (ph) ph.classList.add('hidden');
      } else {
        img.removeAttribute('src');
        img.classList.add('hidden');
        if (wrap) wrap.classList.add('hidden');
        if (ph) ph.classList.remove('hidden');
      }
    });
  }

  function handleLogoUpload(event, fieldName) {
    const file = event.target && event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      U.showToast('Ukuran gambar maksimal 5 MB.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = function () {
        const maxDim = 260;
        let w = img.width || 200;
        let h = img.height || 200;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        state.DB.school[fieldName] = canvas.toDataURL('image/png', 0.92);
        S.saveLocalDB();
        updateSchoolLogoPreviews();
        U.showToast(
          (fieldName === 'logoDinas' ? 'Logo Dinas' : 'Logo Sekolah') + ' siap dipakai di Kop DOCX & PDF.',
          'success'
        );
      };
      img.onerror = function () { U.showToast('File gambar tidak dapat dibaca.', 'error'); };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  }

  function removeSchoolLogo(fieldName) {
    state.DB.school[fieldName] = '';
    S.saveLocalDB();
    updateSchoolLogoPreviews();
    U.showToast('Logo berhasil dihapus.', 'info');
  }

  function saveSchoolToServer() {
    const s = state.DB.school;
    s.instansi = (U.$('sch-instansi') ? U.$('sch-instansi').value : '').trim();
    s.name = (U.$('sch-name') ? U.$('sch-name').value : '').trim() || 'Sekolah';
    s.npsn = (U.$('sch-npsn') ? U.$('sch-npsn').value : '').trim();
    s.address = (U.$('sch-address') ? U.$('sch-address').value : '').trim();
    s.city = (U.$('sch-city') ? U.$('sch-city').value : '').trim();
    s.year = (U.$('sch-year') ? U.$('sch-year').value : '').trim() || '2026/2027';
    s.kepsek = (U.$('sch-kepsek') ? U.$('sch-kepsek').value : '').trim();
    s.kepsekNip = (U.$('sch-kepsek-nip') ? U.$('sch-kepsek-nip').value : '').trim();
    s.logoSize = Number(U.$('sch-logo-size') ? U.$('sch-logo-size').value : 72) || 72;
    if (U.$('sch-paper-size')) s.paperSize = U.$('sch-paper-size').value === 'F4' ? 'F4' : 'A4';
    if (U.$('sch-paper-orient')) s.paperOrientation = U.$('sch-paper-orient').value || 'auto';
    if (U.$('sch-doc-font')) s.docFont = U.$('sch-doc-font').value === 'serif' ? 'serif' : 'sans';
    if (U.$('sch-doc-density')) s.docDensity = U.$('sch-doc-density').value || 'standard';

    // Sinkronkan Tahun Ajaran kalender bila guru mengganti TA di Identitas Sekolah
    const yrMatch = s.year.match(/(20\d{2})/);
    if (yrMatch) {
      const parsedSy = Number(yrMatch[1]);
      const cal = getActiveCalendarObj();
      if (parsedSy >= 2020 && parsedSy <= 2050 && parsedSy !== Number(cal.startYear)) {
        changeCalendarAcademicYear(parsedSy, true);
      }
    }

    S.saveLocalDB();
    syncSchoolUI();
    syncRegulationUI();
    if (AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
      AG.pipeline.renderDesignStudioPanel();
    }
    U.showToast('Identitas sekolah & standar perapian dokumen berhasil disimpan.', 'success');
  }

  function setPaperSize(size) {
    state.DB.school.paperSize = size === 'F4' ? 'F4' : 'A4';
    U.setVal('paper-size-select', state.DB.school.paperSize);
    U.setVal('sch-paper-size', state.DB.school.paperSize);
    S.saveLocalDB();
    if (AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
      AG.pipeline.renderDesignStudioPanel();
    }
    U.showToast('Format ekspor diatur ke kertas ' + (size === 'F4' ? 'F4 / Folio (215×330mm)' : 'A4 (210×297mm)') + '.', 'info');
  }

  function setPaperOrientation(orient) {
    state.DB.school.paperOrientation = ['auto', 'portrait', 'landscape'].includes(orient) ? orient : 'auto';
    U.setVal('paper-orientation-select', state.DB.school.paperOrientation);
    U.setVal('sch-paper-orient', state.DB.school.paperOrientation);
    S.saveLocalDB();
    if (AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
      AG.pipeline.renderDesignStudioPanel();
    }
  }

  function setDocFont(fontVal) {
    state.DB.school.docFont = fontVal === 'serif' ? 'serif' : 'sans';
    U.setVal('doc-font-select', state.DB.school.docFont);
    U.setVal('sch-doc-font', state.DB.school.docFont);
    S.saveLocalDB();
    if (AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
      AG.pipeline.renderDesignStudioPanel();
    }
    U.showToast(
      'Jenis huruf ekspor diatur ke ' + (state.DB.school.docFont === 'serif' ? 'Times New Roman (Klasik Dinas)' : 'Calibri / Helvetica (Modern)') + '.',
      'info'
    );
  }

  function setDocDensity(densityVal) {
    state.DB.school.docDensity = ['compact', 'standard', 'spacious'].includes(densityVal) ? densityVal : 'standard';
    U.setVal('doc-density-select', state.DB.school.docDensity);
    U.setVal('sch-doc-density', state.DB.school.docDensity);
    S.saveLocalDB();
    if (AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
      AG.pipeline.renderDesignStudioPanel();
    }
    const labelMap = { compact: 'Rapat (Hemat Halaman)', standard: 'Standar Resmi', spacious: 'Lega' };
    U.showToast('Kepadatan tata letak diatur ke ' + labelMap[state.DB.school.docDensity] + '.', 'info');
  }

  // ---------------------- 4. REGULASI & MASTER CP 2026 ----------------------
  function syncRegulationUI() {
    const r = state.DB.regulation;
    U.setVal('reg-sk-utama', r.skUtama);
    U.setVal('reg-tanggal', r.tanggal);
    U.setVal('reg-sk-ubah', r.skUbah);
    U.setVal('reg-summary', r.summary);
    U.setVal('reg-custom-cp', r.customCp);
    U.setText('header-regulation-short', (r.skUtama || 'Kepka BKPDM No. 020/2026') + ' • TA ' + (state.DB.school.year || '2026/2027'));
    U.setText('ctx-reg-summary', r.skUtama || 'Kepka BKPDM No. 020/2026');
  }

  function saveRegulationToServer() {
    const r = state.DB.regulation;
    r.skUtama = (U.$('reg-sk-utama') ? U.$('reg-sk-utama').value : '').trim();
    r.tanggal = (U.$('reg-tanggal') ? U.$('reg-tanggal').value : '').trim();
    r.skUbah = (U.$('reg-sk-ubah') ? U.$('reg-sk-ubah').value : '').trim();
    r.summary = (U.$('reg-summary') ? U.$('reg-summary').value : '').trim();
    r.customCp = (U.$('reg-custom-cp') ? U.$('reg-custom-cp').value : '').trim();
    S.saveLocalDB();
    syncRegulationUI();
    U.showToast('Pembaruan regulasi CP berhasil disimpan.', 'success');
  }

  // ---------------------- 5. KALENDER PENDIDIKAN GLOBAL & ADVANCE PER HARI ----------------------
  function getActiveCalendarObj() {
    if (S && typeof S.normalizeCalendarInDB === 'function') {
      S.normalizeCalendarInDB();
    }
    return state.DB.calendar;
  }

  /**
   * Mengembalikan status & keterangan efektif untuk 1 tanggal ISO (YYYY-MM-DD),
   * menggabungkan aturan kalender global + Libur Nasional RI + override manual guru.
   */
  function getEffectiveDayInfo(year, monthIndex0, day, calObj) {
    const cal = calObj || getActiveCalendarObj();
    const iso = CONST.formatIsoDate(year, monthIndex0, day);
    const base = CONST.computeDefaultDayStatus(year, monthIndex0, day, {
      schoolDays: cal.schoolDays,
      autoNationalHolidays: cal.autoNationalHolidays
    });
    const ov = cal.dailyOverrides && cal.dailyOverrides[iso];
    const status = (ov && ov.status) ? ov.status : base.status;
    const label = (ov && ov.label != null && ov.label !== '') ? ov.label : base.label;
    const dow = new Date(year, monthIndex0, day).getDay();
    const teachingDays = Array.isArray(cal.teachingDays) ? cal.teachingDays : [1, 3];

    return {
      iso: iso,
      year: year,
      monthIndex: monthIndex0,
      day: day,
      dow: dow,
      status: status,
      label: label,
      isWeekend: base.isWeekend,
      isHoliday: base.isHoliday,
      isOverridden: Boolean(ov),
      isTeachingDay: status === 'EF' && teachingDays.includes(dow)
    };
  }

  /**
   * Membagi JP per minggu ke hari mengajar agar perhitungan JP presisi harian akurat.
   */
  function getJpPerTeachingDayMap(cal) {
    const days = (Array.isArray(cal.teachingDays) && cal.teachingDays.length)
      ? cal.teachingDays.slice().sort(function (a, b) { return a - b; })
      : [1, 3];
    const jpw = Math.max(1, Number(cal.jpPerWeek) || 4);
    const base = Math.floor(jpw / days.length);
    const rem = jpw % days.length;
    const map = {};
    days.forEach(function (d, idx) {
      map[d] = base + (idx < rem ? 1 : 0);
    });
    return map;
  }

  /**
   * Menghitung statistik lengkap mingguan (M1–M5) DAN harian global aktual (365/366 hari)
   * sehingga kompatibel penuh dengan PROMES, PROTA, AI Prompt, dan badge sidebar.
   */
  function computeCalendarStats() {
    const cal = getActiveCalendarObj();
    const sy = Number(cal.startYear) || 2026;
    const ey = sy + 1;
    const jpW = Math.max(1, Number(cal.jpPerWeek) || 4);
    const mW = Math.max(1, Number(cal.meetPerWeek) || 2);
    const jpMap = getJpPerTeachingDayMap(cal);
    const isDailyCalc = cal.calcMode === 'daily';

    function analyzeSemester(rows, year, monthIndexes) {
      let efW = 0, stsW = 0, asasW = 0, lbW = 0, kgW = 0;
      (rows || []).forEach(function (r) {
        (r.weeks || []).forEach(function (w) {
          if (w === 'EF') efW++;
          else if (w === 'STS') stsW++;
          else if (w === 'ASAS') asasW++;
          else if (w === 'KG') kgW++;
          else lbW++;
        });
      });

      let totalDays = 0, efDays = 0, stsDays = 0, asasDays = 0, lbDays = 0, kgDays = 0, wkDays = 0;
      let actualMeetings = 0, actualJp = 0;

      monthIndexes.forEach(function (m0) {
        const dim = new Date(year, m0 + 1, 0).getDate();
        totalDays += dim;
        for (let d = 1; d <= dim; d++) {
          const info = getEffectiveDayInfo(year, m0, d, cal);
          if (info.status === 'EF') {
            efDays++;
            if (info.isTeachingDay) {
              actualMeetings++;
              actualJp += jpMap[info.dow] || Math.max(1, Math.round(jpW / mW));
            }
          } else if (info.status === 'STS') stsDays++;
          else if (info.status === 'ASAS') asasDays++;
          else if (info.status === 'KG') kgDays++;
          else if (info.status === 'WK') wkDays++;
          else lbDays++;
        }
      });

      const weeklyMeetings = efW * mW;
      const weeklyJp = efW * jpW;

      return {
        efWeeks: efW,
        stsWeeks: stsW,
        asasWeeks: asasW,
        lbWeeks: lbW,
        kgWeeks: kgW,
        totalDays: totalDays,
        efDays: efDays,
        stsDays: stsDays,
        asasDays: asasDays,
        lbDays: lbDays,
        kgDays: kgDays,
        weekendDays: wkDays,
        weeklyMeetings: weeklyMeetings,
        weeklyJp: weeklyJp,
        actualMeetings: actualMeetings,
        actualJp: actualJp,
        meetings: isDailyCalc ? actualMeetings : weeklyMeetings,
        jp: isDailyCalc ? actualJp : weeklyJp
      };
    }

    const s1 = analyzeSemester(cal.sem1, sy, [6, 7, 8, 9, 10, 11]);
    const s2 = analyzeSemester(cal.sem2, ey, [0, 1, 2, 3, 4, 5]);

    return {
      academicYear: sy + '/' + ey,
      startYear: sy,
      endYear: ey,
      isLeapYearEnd: CONST.isLeapYear(ey),
      totalGlobalDays: s1.totalDays + s2.totalDays,
      totalEfDays: s1.efDays + s2.efDays,
      totalNonEfDays: (s1.totalDays + s2.totalDays) - (s1.efDays + s2.efDays),
      calcMode: isDailyCalc ? 'daily' : 'weekly',
      schoolDays: Number(cal.schoolDays) === 6 ? 6 : 5,
      teachingDays: Array.isArray(cal.teachingDays) ? cal.teachingDays : [1, 3],
      s1: s1,
      s2: s2,
      jpPerWeek: jpW,
      meetPerWeek: mW,
      jpMinutes: Number(cal.jpMinutes) || 40
    };
  }

  /**
   * Mengumpulkan daftar hari libur & agenda penting dari kalender harian global
   * untuk ditampilkan pada Tab 3 dan disuntikkan ke prompt AI.
   */
  function collectCalendarNotableEvents(calObj) {
    const cal = calObj || getActiveCalendarObj();
    const sy = Number(cal.startYear) || 2026;
    const ey = sy + 1;
    const events = [];
    const segments = [
      { year: sy, months: [6, 7, 8, 9, 10, 11] },
      { year: ey, months: [0, 1, 2, 3, 4, 5] }
    ];

    segments.forEach(function (seg) {
      seg.months.forEach(function (m0) {
        const dim = new Date(seg.year, m0 + 1, 0).getDate();
        for (let d = 1; d <= dim; d++) {
          const info = getEffectiveDayInfo(seg.year, m0, d, cal);
          if (info.isHoliday || info.isOverridden) {
            events.push({
              iso: info.iso,
              dateLabel: d + ' ' + CONST.MONTH_NAMES_ID[m0].slice(0, 3) + ' ' + seg.year,
              status: info.status,
              label: info.label || info.status,
              isCustom: info.isOverridden
            });
          }
        }
      });
    });

    return events;
  }

  function getCalendarAgendaSummary(maxItems) {
    const events = collectCalendarNotableEvents();
    if (!events.length) return '';
    return events.slice(0, maxItems || 14).map(function (ev) {
      return ev.dateLabel + ' [' + ev.status + ']: ' + ev.label;
    }).join('; ');
  }

  /**
   * Menyinkronkan matriks mingguan M1–M5 (sem1 & sem2) dari kalender harian global
   * agar tampilan PROMES 36 kolom & ekspor DOCX/PDF otomatis mengikuti perubahan harian.
   */
  function syncWeeklyMatrixFromDailyInternal(cal) {
    if (!cal || typeof CONST.deriveWeeklyMatrixFromGlobalCalendar !== 'function') return;
    const mats = CONST.deriveWeeklyMatrixFromGlobalCalendar(cal.startYear, {
      schoolDays: cal.schoolDays,
      autoNationalHolidays: cal.autoNationalHolidays,
      dailyOverrides: cal.dailyOverrides
    });
    cal.sem1 = mats.sem1;
    cal.sem2 = mats.sem2;
  }

  function populateAcademicYearSelect(currentStartYear) {
    const sel = U.$('cal-academic-year');
    if (!sel) return;
    const sy = Number(currentStartYear) || 2026;
    const minY = Math.min(2025, sy - 2);
    const maxY = Math.max(2035, sy + 4);
    const opts = [];
    for (let y = minY; y <= maxY; y++) {
      const leapTag = CONST.isLeapYear(y + 1) ? ' ★ Kabisat' : '';
      opts.push(
        '<option value="' + y + '" ' + (y === sy ? 'selected' : '') + '>TA ' + y + '/' + (y + 1) + leapTag + '</option>'
      );
    }
    sel.innerHTML = opts.join('');
    sel.value = String(sy);
  }

  function renderTeachingDaysPills(cal) {
    const wrap = U.$('cal-teaching-days-wrap');
    if (!wrap) return;
    const schoolDays = Number(cal.schoolDays) === 6 ? 6 : 5;
    const selected = Array.isArray(cal.teachingDays) ? cal.teachingDays : [1, 3];
    const maxDow = schoolDays === 6 ? 6 : 5;
    const html = [];

    for (let dow = 1; dow <= maxDow; dow++) {
      const active = selected.includes(dow);
      html.push(
        '<button type="button" onclick="toggleCalendarTeachingDay(' + dow + ')" ' +
        'class="px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ' +
        (active
          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100') + '">' +
          CONST.DAY_NAMES_SHORT_ID[dow] +
        '</button>'
      );
    }
    wrap.innerHTML = html.join('');
  }

  function renderBrushButtons() {
    const brushes = [
      { id: 'EF', label: 'EF Efektif', activeCls: 'bg-emerald-600 text-white border-emerald-700', idleCls: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' },
      { id: 'STS', label: 'STS', activeCls: 'bg-amber-500 text-slate-950 border-amber-600', idleCls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
      { id: 'ASAS', label: 'ASAS', activeCls: 'bg-indigo-600 text-white border-indigo-700', idleCls: 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100' },
      { id: 'LB', label: 'LB Libur', activeCls: 'bg-rose-600 text-white border-rose-700', idleCls: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100' },
      { id: 'KG', label: 'KG Kegiatan', activeCls: 'bg-slate-700 text-white border-slate-800', idleCls: 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200' },
      { id: 'NOTE', label: '✎ Agenda / Detail', activeCls: 'bg-violet-600 text-white border-violet-700', idleCls: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100' }
    ];
    const bar = U.$('cal-brush-bar');
    if (!bar) return;
    bar.innerHTML = brushes.map(function (b) {
      const isAct = activeCalendarBrush === b.id;
      return '<button type="button" onclick="setCalendarBrush(\'' + b.id + '\')" ' +
        'class="px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ' +
        (isAct ? (b.activeCls + ' ring-2 ring-offset-1 ring-slate-400') : b.idleCls) + '">' +
        b.label + '</button>';
    }).join('');
  }

  function renderCalendarDailyGrid() {
    const container = U.$('calendar-daily-grid');
    if (!container) return;
    const cal = getActiveCalendarObj();
    const sy = Number(cal.startYear) || 2026;
    const ey = sy + 1;
    const filter = cal.dailySemFilter || 'sem1';

    const monthsToRender = [];
    if (filter === 'sem1' || filter === 'all') {
      [6, 7, 8, 9, 10, 11].forEach(function (m0) { monthsToRender.push({ year: sy, m0: m0, sem: 1 }); });
    }
    if (filter === 'sem2' || filter === 'all') {
      [0, 1, 2, 3, 4, 5].forEach(function (m0) { monthsToRender.push({ year: ey, m0: m0, sem: 2 }); });
    }

    ['sem1', 'sem2', 'all'].forEach(function (k) {
      const btn = U.$('cal-daily-filter-' + k);
      if (!btn) return;
      btn.className = filter === k
        ? 'px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-600 text-white shadow-sm'
        : 'px-2.5 py-1 rounded-md text-[11px] font-medium bg-white text-slate-600 border border-slate-300 hover:bg-slate-100';
    });

    const weekdayHeaders = ['Sn', 'Sl', 'Rb', 'Km', 'Jm', 'Sb', 'Mg'];

    container.innerHTML = monthsToRender.map(function (item) {
      const dim = new Date(item.year, item.m0 + 1, 0).getDate();
      // Ubah JS getDay (0=Min..6=Sab) menjadi Senin=0 .. Minggu=6
      const firstDowMon = (new Date(item.year, item.m0, 1).getDay() + 6) % 7;
      let efDays = 0;
      let teachDays = 0;

      const dayCells = [];
      for (let empty = 0; empty < firstDowMon; empty++) {
        dayCells.push('<div class="h-9 rounded bg-slate-50/40"></div>');
      }

      for (let d = 1; d <= dim; d++) {
        const info = getEffectiveDayInfo(item.year, item.m0, d, cal);
        if (info.status === 'EF') efDays++;
        if (info.isTeachingDay) teachDays++;

        const stCls = (CONST.DAY_STATUS_STYLE && CONST.DAY_STATUS_STYLE[info.status]) ||
          'bg-white text-slate-800 border-slate-200';
        const tip = info.day + ' ' + CONST.MONTH_NAMES_ID[info.monthIndex] + ' ' + info.year +
          ' (' + CONST.DAY_NAMES_SHORT_ID[info.dow] + ') — ' + info.status +
          (info.label ? (': ' + info.label) : '') +
          (info.isTeachingDay ? ' • Jadwal Mengajar Mapel' : '');

        const statusMini = info.status === 'WK' ? '' : (info.status === 'EF' ? '' : info.status.slice(0, 2));
        const teachDot = info.isTeachingDay
          ? '<span class="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-indigo-600" title="Hari Mengajar Mapel"></span>'
          : '';
        const customMark = info.isOverridden
          ? '<span class="absolute bottom-0.5 left-0.5 w-1 h-1 rounded-full bg-violet-600"></span>'
          : '';

        dayCells.push(
          '<button type="button" onclick="onCalendarDayClick(\'' + info.iso + '\')" ' +
            'title="' + U.escapeHtml(tip) + '" ' +
            'class="relative h-9 rounded border text-center flex flex-col items-center justify-center leading-none transition-colors ' + stCls + '">' +
            teachDot +
            customMark +
            '<span class="text-[11px] font-mono font-bold">' + d + '</span>' +
            (statusMini ? '<span class="text-[8px] font-mono font-semibold opacity-80 mt-0.5">' + statusMini + '</span>' : '') +
          '</button>'
        );
      }

      const isLeapFeb = item.m0 === 1 && dim === 29;
      return '<div class="border border-slate-200 rounded-xl bg-white overflow-hidden shadow-xs">' +
        '<div class="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">' +
          '<div class="text-xs font-bold text-slate-900 truncate">' +
            U.escapeHtml(CONST.MONTH_NAMES_ID[item.m0] + ' ' + item.year) +
            (isLeapFeb ? ' <span class="ml-1 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-mono">29 Hari</span>' : '') +
          '</div>' +
          '<div class="text-[10px] font-mono text-slate-500 shrink-0">' +
            dim + ' hr • <strong class="text-emerald-700">' + efDays + ' HEB</strong> • <strong class="text-indigo-700">' + teachDays + ' Pert</strong>' +
          '</div>' +
        '</div>' +
        '<div class="p-2">' +
          '<div class="grid grid-cols-7 gap-1 mb-1 text-center text-[10px] font-semibold text-slate-400">' +
            weekdayHeaders.map(function (wh, idx) {
              return '<div class="' + (idx === 6 ? 'text-rose-400' : '') + '">' + wh + '</div>';
            }).join('') +
          '</div>' +
          '<div class="grid grid-cols-7 gap-1">' + dayCells.join('') + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    // Render ringkasan agenda & hari libur nasional
    const evWrap = U.$('calendar-events-list');
    if (evWrap) {
      const events = collectCalendarNotableEvents(cal);
      if (!events.length) {
        evWrap.innerHTML = '<span class="text-slate-400 text-[11px]">Tidak ada hari libur nasional/agenda kustom tercatat.</span>';
      } else {
        evWrap.innerHTML = events.map(function (ev) {
          const badgeCls = ev.status === 'LB'
            ? 'bg-rose-50 text-rose-800 border-rose-200'
            : (ev.status === 'STS'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : (ev.status === 'ASAS'
                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    : (ev.status === 'KG'
                        ? 'bg-slate-100 text-slate-700 border-slate-300'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200')));
          return '<button type="button" onclick="openCalendarDayDetailModal(\'' + ev.iso + '\')" ' +
            'class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] hover:opacity-85 ' + badgeCls + '">' +
            '<span class="font-mono font-bold">' + U.escapeHtml(ev.dateLabel) + '</span>' +
            '<span>' + U.escapeHtml(ev.label) + '</span>' +
          '</button>';
        }).join('');
      }
    }
  }

  function syncCalendarUI() {
    const cal = getActiveCalendarObj();
    const sy = Number(cal.startYear) || 2026;
    const ey = sy + 1;

    populateAcademicYearSelect(sy);
    U.setText('cal-year-badge', 'TA ' + sy + '/' + ey);
    U.setText('cal-s1-heading', 'Semester 1 (Juli – Desember ' + sy + ')');
    U.setText('cal-s2-heading', 'Semester 2 (Januari – Juni ' + ey + ')');

    U.setVal('cal-jp-per-week', cal.jpPerWeek);
    U.setVal('cal-meet-per-week', cal.meetPerWeek);
    U.setVal('cal-jp-minutes', cal.jpMinutes);
    U.setVal('cal-school-days', String(cal.schoolDays || 5));
    U.setVal('cal-calc-mode', cal.calcMode || 'weekly');
    U.setVal('cal-notes', cal.notes);
    if (U.$('cal-auto-holidays')) {
      U.$('cal-auto-holidays').checked = cal.autoNationalHolidays !== false;
    }

    renderTeachingDaysPills(cal);
    renderBrushButtons();
    applyCalendarViewModeUI(cal.viewMode || 'daily');
    renderCalendarGrids();
    renderCalendarDailyGrid();
    recalcCalendarStats();
  }

  function applyCalendarViewModeUI(mode) {
    const isDaily = mode !== 'weekly';
    const dailyPane = U.$('cal-view-daily-pane');
    const weeklyPane = U.$('cal-view-weekly-pane');
    const btnDaily = U.$('cal-mode-btn-daily');
    const btnWeekly = U.$('cal-mode-btn-weekly');

    if (dailyPane) dailyPane.classList.toggle('hidden', !isDaily);
    if (weeklyPane) weeklyPane.classList.toggle('hidden', isDaily);
    if (btnDaily) {
      btnDaily.className = isDaily
        ? 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white shadow-sm'
        : 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-100';
    }
    if (btnWeekly) {
      btnWeekly.className = !isDaily
        ? 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white shadow-sm'
        : 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-100';
    }
  }

  function renderCalendarGrids() {
    const cal = getActiveCalendarObj();
    function buildRows(semKey, containerId) {
      const container = U.$(containerId);
      if (!container) return;
      const rows = cal[semKey] || [];
      container.innerHTML = rows.map(function (row, rIdx) {
        const efCount = (row.weeks || []).filter(function (w) { return w === 'EF'; }).length;
        const dimTxt = row.daysInMonth ? (row.daysInMonth + ' hr • ') : '';
        const cells = (row.weeks || []).map(function (status, wIdx) {
          const cls = CONST.WEEK_STATUS_STYLE[status] || CONST.WEEK_STATUS_STYLE.EF;
          return '<button type="button" onclick="cycleCalendarCell(\'' + semKey + '\',' + rIdx + ',' + wIdx + ')" ' +
            'class="py-1.5 px-1 rounded border text-[11px] font-mono font-semibold transition-colors ' + cls + '" ' +
            'title="Klik untuk ganti status minggu M' + (wIdx + 1) + '">' + status + '</button>';
        }).join('');
        return '<div class="grid grid-cols-12 items-center gap-1.5 px-3 py-2 text-xs">' +
          '<div class="col-span-4 font-medium text-slate-800 truncate">' + U.escapeHtml(row.month) +
            ' <span class="text-[10px] font-mono text-slate-400">(' + dimTxt + efCount + ' EF)</span></div>' +
          '<div class="col-span-8 grid grid-cols-5 gap-1">' + cells + '</div>' +
        '</div>';
      }).join('');
    }
    buildRows('sem1', 'calendar-grid-s1');
    buildRows('sem2', 'calendar-grid-s2');
  }

  function cycleCalendarCell(semKey, rowIdx, weekIdx) {
    const cal = getActiveCalendarObj();
    const cur = cal[semKey][rowIdx].weeks[weekIdx];
    const nextIdx = (CONST.WEEK_STATUS_CYCLE.indexOf(cur) + 1) % CONST.WEEK_STATUS_CYCLE.length;
    cal[semKey][rowIdx].weeks[weekIdx] = CONST.WEEK_STATUS_CYCLE[nextIdx];
    renderCalendarGrids();
    recalcCalendarStats();
  }

  function recalcCalendarStats() {
    const cal = getActiveCalendarObj();
    cal.jpPerWeek = Math.max(1, Number(U.$('cal-jp-per-week') ? U.$('cal-jp-per-week').value : cal.jpPerWeek) || 4);
    cal.meetPerWeek = Math.max(1, Number(U.$('cal-meet-per-week') ? U.$('cal-meet-per-week').value : cal.meetPerWeek) || 2);
    cal.jpMinutes = Math.max(25, Number(U.$('cal-jp-minutes') ? U.$('cal-jp-minutes').value : cal.jpMinutes) || 40);

    const st = computeCalendarStats();
    const modeTag = st.calcMode === 'daily' ? 'Harian Global' : 'Mingguan EF';
    U.setText(
      'cal-global-days-badge',
      st.totalGlobalDays + ' Hari Global' + (st.isLeapYearEnd ? ' (Kabisat)' : '') + ' • ' + st.totalEfDays + ' HEB'
    );
    U.setText(
      'cal-stat-global',
      st.totalGlobalDays + ' Hr (' + st.totalEfDays + ' HEB • ' + st.totalNonEfDays + ' Non-EF)'
    );
    U.setText(
      'cal-stat-s1',
      st.s1.efWeeks + ' Mgg • ' + st.s1.efDays + ' HEB • ' + st.s1.meetings + ' Pert • ' + st.s1.jp + ' JP'
    );
    U.setText(
      'cal-stat-s2',
      st.s2.efWeeks + ' Mgg • ' + st.s2.efDays + ' HEB • ' + st.s2.meetings + ' Pert • ' + st.s2.jp + ' JP'
    );
    U.setText(
      'cal-stat-total',
      (st.s1.meetings + st.s2.meetings) + ' Pert • ' + (st.s1.jp + st.s2.jp) + ' JP (' + modeTag + ')'
    );
    U.setText(
      'ctx-calendar-summary',
      'TA ' + st.academicYear + ' (' + st.totalGlobalDays + ' hr) • S1: ' + st.s1.jp + ' JP (' + st.s1.meetings + ' Pert) | S2: ' + st.s2.jp + ' JP (' + st.s2.meetings + ' Pert)'
    );
    updateNavCounters();
  }

  /**
   * Berpindah ke Tahun Ajaran baru (mis. 2027 -> TA 2027/2028, 2028 -> TA 2028/2029)
   * sambil menyimpan profil tahun sebelumnya agar suntingan tidak hilang.
   */
  function changeCalendarAcademicYear(newStartYear, silent) {
    const targetSy = Math.max(2020, Math.min(2050, Math.round(Number(newStartYear) || 2026)));
    const cur = getActiveCalendarObj();
    if (!cur.yearProfiles || typeof cur.yearProfiles !== 'object') cur.yearProfiles = {};

    cur.yearProfiles[cur.academicYear] = {
      dailyOverrides: Object.assign({}, cur.dailyOverrides || {}),
      sem1: cur.sem1,
      sem2: cur.sem2,
      notes: cur.notes
    };

    const targetKey = targetSy + '/' + (targetSy + 1);
    const savedProfile = cur.yearProfiles[targetKey];

    const rebuilt = CONST.buildAcademicYearCalendar(targetSy, {
      jpPerWeek: cur.jpPerWeek,
      meetPerWeek: cur.meetPerWeek,
      jpMinutes: cur.jpMinutes,
      schoolDays: cur.schoolDays,
      teachingDays: cur.teachingDays,
      calcMode: cur.calcMode,
      viewMode: cur.viewMode,
      dailySemFilter: cur.dailySemFilter,
      autoNationalHolidays: cur.autoNationalHolidays,
      dailyOverrides: savedProfile ? Object.assign({}, savedProfile.dailyOverrides || {}) : {},
      yearProfiles: cur.yearProfiles,
      notes: savedProfile ? savedProfile.notes : undefined
    });

    if (savedProfile && Array.isArray(savedProfile.sem1) && savedProfile.sem1.length === 6) {
      rebuilt.sem1 = savedProfile.sem1;
    }
    if (savedProfile && Array.isArray(savedProfile.sem2) && savedProfile.sem2.length === 6) {
      rebuilt.sem2 = savedProfile.sem2;
    }

    state.DB.calendar = rebuilt;
    state.DB.school.year = targetKey;
    S.saveLocalDB();
    syncSchoolUI();
    syncRegulationUI();
    syncCalendarUI();
    if (AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
      AG.pipeline.renderDesignStudioPanel();
    }
    if (!silent) {
      const leapInfo = CONST.isLeapYear(targetSy + 1) ? ' (Tahun Kabisat: Feb ' + (targetSy + 1) + ' = 29 hari)' : '';
      U.showToast('Kalender beralih ke TA ' + targetKey + leapInfo + ' & disinkronkan ke Identitas Sekolah.', 'success');
    }
  }

  function stepCalendarAcademicYear(delta) {
    const cur = getActiveCalendarObj();
    changeCalendarAcademicYear((Number(cur.startYear) || 2026) + Number(delta || 0));
  }

  function setCalendarViewMode(mode) {
    const cal = getActiveCalendarObj();
    cal.viewMode = mode === 'weekly' ? 'weekly' : 'daily';
    applyCalendarViewModeUI(cal.viewMode);
    if (cal.viewMode === 'daily') renderCalendarDailyGrid();
    else renderCalendarGrids();
    S.saveLocalDB();
  }

  function setCalendarCalcMode(mode) {
    const cal = getActiveCalendarObj();
    cal.calcMode = mode === 'daily' ? 'daily' : 'weekly';
    recalcCalendarStats();
    S.saveLocalDB();
    U.showToast(
      cal.calcMode === 'daily'
        ? 'Perhitungan JP memakai Presisi Harian Global (berdasarkan hari mengajar & libur aktual).'
        : 'Perhitungan JP memakai Standar Mingguan (Minggu EF × JP/minggu).',
      'info'
    );
  }

  function setCalendarSchoolDays(days) {
    const cal = getActiveCalendarObj();
    cal.schoolDays = Number(days) === 6 ? 6 : 5;
    if (cal.schoolDays === 5 && Array.isArray(cal.teachingDays)) {
      cal.teachingDays = cal.teachingDays.filter(function (d) { return d <= 5; });
      if (!cal.teachingDays.length) cal.teachingDays = [1, 3];
    }
    syncWeeklyMatrixFromDailyInternal(cal);
    S.saveLocalDB();
    syncCalendarUI();
    U.showToast('Pola sekolah diatur ke ' + cal.schoolDays + ' Hari Kerja/minggu.', 'info');
  }

  function toggleCalendarTeachingDay(dow) {
    const cal = getActiveCalendarObj();
    const list = Array.isArray(cal.teachingDays) ? cal.teachingDays.slice() : [1, 3];
    const idx = list.indexOf(dow);
    if (idx >= 0) {
      if (list.length <= 1) {
        U.showToast('Minimal pilih 1 hari mengajar mata pelajaran.', 'warning');
        return;
      }
      list.splice(idx, 1);
    } else {
      list.push(dow);
    }
    list.sort(function (a, b) { return a - b; });
    cal.teachingDays = list;
    cal.meetPerWeek = list.length;
    U.setVal('cal-meet-per-week', cal.meetPerWeek);
    S.saveLocalDB();
    renderTeachingDaysPills(cal);
    renderCalendarDailyGrid();
    recalcCalendarStats();
  }

  function setCalendarBrush(brushId) {
    activeCalendarBrush = brushId || 'EF';
    renderBrushButtons();
  }

  function setCalendarDailySemFilter(filterKey) {
    const cal = getActiveCalendarObj();
    cal.dailySemFilter = ['sem1', 'sem2', 'all'].includes(filterKey) ? filterKey : 'sem1';
    renderCalendarDailyGrid();
    S.saveLocalDB();
  }

  function toggleAutoNationalHolidays(enabled) {
    const cal = getActiveCalendarObj();
    cal.autoNationalHolidays = Boolean(enabled);
    syncWeeklyMatrixFromDailyInternal(cal);
    S.saveLocalDB();
    renderCalendarDailyGrid();
    renderCalendarGrids();
    recalcCalendarStats();
    U.showToast(
      enabled ? 'Hari Libur Nasional RI otomatis diaktifkan.' : 'Auto Libur Nasional RI dimatikan.',
      'info'
    );
  }

  function openCalendarDayDetailModal(isoDate) {
    const parts = String(isoDate || '').split('-').map(Number);
    if (parts.length !== 3) return;
    const cal = getActiveCalendarObj();
    const info = getEffectiveDayInfo(parts[0], parts[1] - 1, parts[2], cal);
    const niceDate = info.day + ' ' + CONST.MONTH_NAMES_ID[info.monthIndex] + ' ' + info.year + ' (' + CONST.DAY_NAMES_SHORT_ID[info.dow] + ')';

    U.openModal(
      'Detail & Agenda Tanggal — ' + niceDate,
      '<div class="space-y-3">' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Status Hari</label>' +
          '<select id="m-cal-day-status" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white">' +
            '<option value="EF" ' + (info.status === 'EF' ? 'selected' : '') + '>EF — Hari Efektif Belajar</option>' +
            '<option value="STS" ' + (info.status === 'STS' ? 'selected' : '') + '>STS — Sumatif Tengah Semester</option>' +
            '<option value="ASAS" ' + (info.status === 'ASAS' ? 'selected' : '') + '>ASAS — Sumatif Akhir Semester</option>' +
            '<option value="LB" ' + (info.status === 'LB' ? 'selected' : '') + '>LB — Libur Nasional / Sekolah</option>' +
            '<option value="KG" ' + (info.status === 'KG' ? 'selected' : '') + '>KG — Kegiatan Sekolah / Rapat / MPLS</option>' +
          '</select></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Nama Agenda / Keterangan</label>' +
          '<input id="m-cal-day-label" type="text" value="' + U.escapeHtml(info.label || '') + '" placeholder="Mis: Libur Awal Ramadhan / P5 / Rapat Dinas" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" /></div>' +
      '</div>',
      (info.isOverridden
        ? '<button type="button" onclick="clearCalendarDayOverride(\'' + isoDate + '\')" class="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50">Kembalikan Default</button>'
        : '') +
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
      '<button type="button" onclick="saveCalendarDayNote(\'' + isoDate + '\')" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Simpan Tanggal</button>'
    );
  }

  function onCalendarDayClick(isoDate) {
    if (activeCalendarBrush === 'NOTE') {
      openCalendarDayDetailModal(isoDate);
      return;
    }
    const cal = getActiveCalendarObj();
    if (!cal.dailyOverrides || typeof cal.dailyOverrides !== 'object') cal.dailyOverrides = {};
    const statusLabels = {
      EF: 'Hari Efektif Belajar',
      STS: 'Sumatif Tengah Semester',
      ASAS: 'Sumatif Akhir Semester',
      LB: 'Libur / Non-Efektif',
      KG: 'Kegiatan Sekolah'
    };
    const prev = cal.dailyOverrides[isoDate];
    cal.dailyOverrides[isoDate] = {
      status: activeCalendarBrush,
      label: (prev && prev.label && prev.status === activeCalendarBrush) ? prev.label : (statusLabels[activeCalendarBrush] || activeCalendarBrush)
    };
    syncWeeklyMatrixFromDailyInternal(cal);
    S.saveLocalDB();
    renderCalendarDailyGrid();
    renderCalendarGrids();
    recalcCalendarStats();
  }

  function saveCalendarDayNote(isoDate) {
    const cal = getActiveCalendarObj();
    if (!cal.dailyOverrides || typeof cal.dailyOverrides !== 'object') cal.dailyOverrides = {};
    const st = U.$('m-cal-day-status') ? U.$('m-cal-day-status').value : 'EF';
    const lbl = (U.$('m-cal-day-label') ? U.$('m-cal-day-label').value : '').trim();
    cal.dailyOverrides[isoDate] = { status: st, label: lbl };
    syncWeeklyMatrixFromDailyInternal(cal);
    S.saveLocalDB();
    U.closeModal();
    renderCalendarDailyGrid();
    renderCalendarGrids();
    recalcCalendarStats();
    U.showToast('Agenda tanggal ' + isoDate + ' berhasil disimpan.', 'success');
  }

  function clearCalendarDayOverride(isoDate) {
    const cal = getActiveCalendarObj();
    if (cal.dailyOverrides && cal.dailyOverrides[isoDate]) {
      delete cal.dailyOverrides[isoDate];
    }
    syncWeeklyMatrixFromDailyInternal(cal);
    S.saveLocalDB();
    U.closeModal();
    renderCalendarDailyGrid();
    renderCalendarGrids();
    recalcCalendarStats();
    U.showToast('Tanggal ' + isoDate + ' dikembalikan ke status kalender default.', 'info');
  }

  function openCalendarRangeModal() {
    const cal = getActiveCalendarObj();
    const sy = Number(cal.startYear) || 2026;
    const minDate = sy + '-07-01';
    const maxDate = (sy + 1) + '-06-30';

    U.openModal(
      'Tandai Rentang Tanggal Sekaligus (TA ' + cal.academicYear + ')',
      '<div class="space-y-3">' +
        '<p class="text-xs text-slate-600">Praktis untuk menandai <strong>Libur Ramadhan/Idul Fitri</strong>, <strong>Pekan STS/ASAS</strong>, <strong>Pesantren Kilat</strong>, atau <strong>MPLS</strong> dalam sekali klik.</p>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
          '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai</label><input id="m-range-start" type="date" min="' + minDate + '" max="' + maxDate + '" value="' + minDate + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
          '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Selesai</label><input id="m-range-end" type="date" min="' + minDate + '" max="' + maxDate + '" value="' + minDate + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
          '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Status Rentang</label><select id="m-range-status" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"><option value="LB">LB — Libur / Non-Efektif</option><option value="STS">STS — Sumatif Tengah Sem</option><option value="ASAS">ASAS — Sumatif Akhir Sem</option><option value="KG">KG — Kegiatan Sekolah / P5</option><option value="EF">EF — Hari Efektif Belajar</option></select></div>' +
          '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Keterangan / Nama Agenda</label><input id="m-range-label" type="text" placeholder="Mis: Libur Hari Raya Idul Fitri" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" /></div>' +
        '</div>' +
      '</div>',
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
      '<button type="button" onclick="applyCalendarDateRange()" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Terapkan Rentang</button>'
    );
  }

  function applyCalendarDateRange() {
    const startStr = U.$('m-range-start') ? U.$('m-range-start').value : '';
    const endStr = U.$('m-range-end') ? U.$('m-range-end').value : '';
    const status = U.$('m-range-status') ? U.$('m-range-status').value : 'LB';
    const label = (U.$('m-range-label') ? U.$('m-range-label').value : '').trim() || status;

    if (!startStr || !endStr || startStr > endStr) {
      U.showToast('Tanggal selesai harus sama atau sesudah tanggal mulai.', 'error');
      return;
    }

    const cal = getActiveCalendarObj();
    if (!cal.dailyOverrides || typeof cal.dailyOverrides !== 'object') cal.dailyOverrides = {};
    const curDt = new Date(startStr + 'T00:00:00');
    const endDt = new Date(endStr + 'T00:00:00');
    let count = 0;

    while (curDt <= endDt && count < 120) {
      const dow = curDt.getDay();
      const isWk = dow === 0 || (Number(cal.schoolDays) === 5 && dow === 6);
      if (!isWk) {
        const iso = CONST.formatIsoDate(curDt.getFullYear(), curDt.getMonth(), curDt.getDate());
        cal.dailyOverrides[iso] = { status: status, label: label };
        count++;
      }
      curDt.setDate(curDt.getDate() + 1);
    }

    syncWeeklyMatrixFromDailyInternal(cal);
    S.saveLocalDB();
    U.closeModal();
    renderCalendarDailyGrid();
    renderCalendarGrids();
    recalcCalendarStats();
    U.showToast(count + ' hari kerja pada rentang tersebut ditandai sebagai ' + status + '.', 'success');
  }

  function syncWeeklyFromDailyManual() {
    const cal = getActiveCalendarObj();
    syncWeeklyMatrixFromDailyInternal(cal);
    S.saveLocalDB();
    renderCalendarGrids();
    recalcCalendarStats();
    U.showToast('Matriks Mingguan M1–M5 berhasil disinkronkan dari Kalender Harian Global.', 'success');
  }

  function resetDefaultCalendar() {
    const cur = getActiveCalendarObj();
    const sy = Number(cur.startYear) || 2026;
    const profiles = Object.assign({}, cur.yearProfiles || {});
    delete profiles[sy + '/' + (sy + 1)];
    state.DB.calendar = CONST.buildAcademicYearCalendar(sy, {
      jpPerWeek: cur.jpPerWeek,
      meetPerWeek: cur.meetPerWeek,
      jpMinutes: cur.jpMinutes,
      schoolDays: cur.schoolDays,
      teachingDays: cur.teachingDays,
      calcMode: cur.calcMode,
      viewMode: cur.viewMode,
      dailySemFilter: cur.dailySemFilter,
      autoNationalHolidays: true,
      yearProfiles: profiles
    });
    syncCalendarUI();
    S.saveLocalDB();
    U.showToast('Kalender TA ' + sy + '/' + (sy + 1) + ' dikembalikan ke bawaan kalender global.', 'info');
  }

  function saveCalendarToServer() {
    const cal = getActiveCalendarObj();
    cal.notes = (U.$('cal-notes') ? U.$('cal-notes').value : '').trim();
    if (!cal.yearProfiles || typeof cal.yearProfiles !== 'object') cal.yearProfiles = {};
    cal.yearProfiles[cal.academicYear] = {
      dailyOverrides: Object.assign({}, cal.dailyOverrides || {}),
      sem1: cal.sem1,
      sem2: cal.sem2,
      notes: cal.notes
    };
    recalcCalendarStats();
    S.saveLocalDB();
    if (AG.pipeline && typeof AG.pipeline.renderDesignStudioPanel === 'function') {
      AG.pipeline.renderDesignStudioPanel();
    }
    U.showToast('Kalender TA ' + cal.academicYear + ' tersimpan. PROMES & AI otomatis memakai hitungan terbaru.', 'success');
  }

  // ---------------------- 6. HELPER SMART IMPORT EXCEL ----------------------
  function parseSheetRowsSmart(workbook) {
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!matrix || !matrix.length) return { headers: [], rows: [] };

    let headerIdx = 0;
    let bestScore = -1;
    const scanLimit = Math.min(matrix.length, 12);
    for (let i = 0; i < scanLimit; i++) {
      const row = matrix[i] || [];
      const nonEmpty = row.filter(function (c) { return String(c).trim() !== ''; });
      const joined = nonEmpty.join(' ').toLowerCase();
      let score = nonEmpty.length;
      if (/nama|nis|nisn|nip|kelas|rombel|mapel|guru|siswa|jk|kelamin/.test(joined)) score += 10;
      if (score > bestScore) {
        bestScore = score;
        headerIdx = i;
      }
    }

    const rawHeaders = (matrix[headerIdx] || []).map(function (h, idx) {
      const s = String(h || '').trim();
      return s || ('Kolom_' + (idx + 1));
    });
    const rows = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const arr = matrix[r] || [];
      const hasData = arr.some(function (v) { return String(v || '').trim() !== ''; });
      if (!hasData) continue;
      const obj = {};
      rawHeaders.forEach(function (h, cIdx) {
        obj[h] = String(arr[cIdx] == null ? '' : arr[cIdx]).trim();
      });
      rows.push(obj);
    }
    return { headers: rawHeaders, rows: rows };
  }

  function findBestColumn(headers, regex) {
    return headers.find(function (h) { return regex.test(h.toLowerCase()); }) || '';
  }

  // ---------------------- 7. DAFTAR MURID (MANUAL & XLSX) ----------------------
  function syncRombelDropdowns() {
    const rombels = Array.from(new Set(
      state.DB.students.map(function (s) { return String(s.rombel || '').trim(); }).filter(Boolean)
    )).sort();

    ['student-rombel-filter', 'ctx-rombel-filter'].forEach(function (selId) {
      const sel = U.$(selId);
      if (!sel) return;
      const prev = sel.value || 'ALL';
      sel.innerHTML = '<option value="ALL">' + (selId === 'ctx-rombel-filter' ? 'Semua Murid' : 'Semua Kelas / Rombel') + '</option>' +
        rombels.map(function (r) {
          return '<option value="' + U.escapeHtml(r) + '">' + U.escapeHtml(r) + '</option>';
        }).join('');
      if (rombels.includes(prev)) sel.value = prev;
    });
    updateContextStudentSummary();
  }

  function getFilteredContextStudents() {
    const rombel = U.$('ctx-rombel-filter') ? U.$('ctx-rombel-filter').value : 'ALL';
    if (!rombel || rombel === 'ALL') return state.DB.students;
    return state.DB.students.filter(function (s) { return s.rombel === rombel; });
  }

  function updateContextStudentSummary() {
    const list = getFilteredContextStudents();
    const l = list.filter(function (s) { return String(s.gender || '').toUpperCase().startsWith('L'); }).length;
    const p = list.length - l;
    U.setText('ctx-student-summary', list.length + ' siswa (L:' + l + ', P:' + p + ')');
  }

  function renderStudentsTable() {
    const tbody = U.$('students-tbody');
    if (!tbody) return;
    const q = (U.$('student-search') ? U.$('student-search').value : '').trim().toLowerCase();
    const rombel = U.$('student-rombel-filter') ? U.$('student-rombel-filter').value : 'ALL';

    const filtered = state.DB.students.filter(function (s) {
      if (rombel !== 'ALL' && s.rombel !== rombel) return false;
      if (!q) return true;
      return String(s.name || '').toLowerCase().includes(q) ||
        String(s.nis || '').toLowerCase().includes(q) ||
        String(s.rombel || '').toLowerCase().includes(q);
    });

    U.setText('student-total-badge', filtered.length);
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-8 text-center text-slate-400">Belum ada data murid sesuai filter. Tambahkan manual atau import Excel (.xlsx).</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (s, idx) {
      return '<tr class="hover:bg-slate-50">' +
        '<td class="py-2 px-3 font-mono text-slate-400">' + (idx + 1) + '</td>' +
        '<td class="py-2 px-3 font-mono text-slate-700">' + U.escapeHtml(s.nis || '-') + '</td>' +
        '<td class="py-2 px-3 font-semibold text-slate-900">' + U.escapeHtml(s.name) + '</td>' +
        '<td class="py-2 px-3">' + U.escapeHtml(s.gender || '-') + '</td>' +
        '<td class="py-2 px-3"><span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">' + U.escapeHtml(s.rombel || '-') + '</span></td>' +
        '<td class="py-2 px-3 text-slate-600">' + U.escapeHtml(s.notes || '-') + '</td>' +
        '<td class="py-2 px-3 text-right whitespace-nowrap">' +
          '<button type="button" onclick="openAddStudentModal(\'' + s.id + '\')" class="text-indigo-600 hover:text-indigo-800 font-semibold mr-2">Edit</button>' +
          '<button type="button" onclick="deleteStudent(\'' + s.id + '\')" class="text-rose-600 hover:text-rose-800 font-medium">Hapus</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function openAddStudentModal(studentId) {
    const existing = studentId ? state.DB.students.find(function (s) { return s.id === studentId; }) : null;
    U.openModal(
      existing ? 'Edit Data Murid' : 'Tambah Murid Baru',
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">NIS / NISN</label><input id="m-stu-nis" type="text" value="' + U.escapeHtml(existing ? existing.nis : '') + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Kelas / Rombel</label><input id="m-stu-rombel" type="text" value="' + U.escapeHtml(existing ? existing.rombel : 'VII-A') + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" /></div>' +
        '<div class="sm:col-span-2"><label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap Murid *</label><input id="m-stu-name" type="text" value="' + U.escapeHtml(existing ? existing.name : '') + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" /></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin</label><select id="m-stu-gender" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"><option value="L" ' + (existing && existing.gender === 'L' ? 'selected' : '') + '>Laki-laki (L)</option><option value="P" ' + (existing && existing.gender === 'P' ? 'selected' : '') + '>Perempuan (P)</option></select></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Profil Belajar / Catatan</label><input id="m-stu-notes" type="text" value="' + U.escapeHtml(existing ? existing.notes : '') + '" placeholder="Mis: Visual, butuh pengayaan..." class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" /></div>' +
      '</div>',
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
      '<button type="button" onclick="saveStudentFromModal(\'' + (existing ? existing.id : '') + '\')" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Simpan Murid</button>'
    );
  }

  function saveStudentFromModal(studentId) {
    const name = (U.$('m-stu-name') ? U.$('m-stu-name').value : '').trim();
    if (!name) { U.showToast('Nama murid wajib diisi.', 'error'); return; }
    const data = {
      id: studentId || U.uid('stu'),
      nis: (U.$('m-stu-nis') ? U.$('m-stu-nis').value : '').trim(),
      name: name,
      gender: U.$('m-stu-gender') ? U.$('m-stu-gender').value : 'L',
      rombel: (U.$('m-stu-rombel') ? U.$('m-stu-rombel').value : '').trim() || 'Umum',
      notes: (U.$('m-stu-notes') ? U.$('m-stu-notes').value : '').trim()
    };
    if (studentId) {
      const idx = state.DB.students.findIndex(function (s) { return s.id === studentId; });
      if (idx >= 0) state.DB.students[idx] = data;
    } else {
      state.DB.students.push(data);
    }
    S.saveLocalDB();
    syncRombelDropdowns();
    renderStudentsTable();
    updateNavCounters();
    U.closeModal();
    U.showToast('Data murid disimpan.', 'success');
  }

  function deleteStudent(id) {
    state.DB.students = state.DB.students.filter(function (s) { return s.id !== id; });
    S.saveLocalDB();
    syncRombelDropdowns();
    renderStudentsTable();
    updateNavCounters();
    U.showToast('Murid dihapus.', 'info');
  }

  function confirmClearAllStudents() {
    U.openConfirmModal('Hapus Semua Murid?', 'Seluruh daftar murid tersimpan akan dihapus dari database. Lanjutkan?', function () {
      state.DB.students = [];
      S.saveLocalDB();
      syncRombelDropdowns();
      renderStudentsTable();
      updateNavCounters();
      U.showToast('Daftar murid dikosongkan.', 'info');
    });
  }

  function handleStudentXlsxUpload(event) {
    const file = event.target && event.target.files && event.target.files[0];
    if (!file) return;
    if (typeof XLSX === 'undefined') { U.showToast('Library SheetJS belum siap. Periksa koneksi internet.', 'error'); return; }
    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        const parsed = parseSheetRowsSmart(wb);
        if (!parsed.rows.length) { U.showToast('File Excel tidak berisi baris data.', 'error'); return; }
        window.__xlsxImportCache = parsed;
        const h = parsed.headers;
        const colName = findBestColumn(h, /nama.*(siswa|murid|peserta|lengkap)|^nama$/);
        const colNis = findBestColumn(h, /nisn|nis|induk/);
        const colRombel = findBestColumn(h, /rombel|kelas|tingkat/);
        const colGender = findBestColumn(h, /jk|kelamin|gender|l\/p/);

        function opts(selected) {
          return '<option value="">-- Abaikan --</option>' + h.map(function (col) {
            return '<option value="' + U.escapeHtml(col) + '" ' + (col === selected ? 'selected' : '') + '>' + U.escapeHtml(col) + '</option>';
          }).join('');
        }

        U.openModal(
          'Import Murid dari Excel (' + parsed.rows.length + ' baris terdeteksi)',
          '<div class="space-y-3">' +
            '<p class="text-xs text-slate-600">Sesuaikan pemetaan kolom dari file <strong>' + U.escapeHtml(file.name) + '</strong>:</p>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kolom Nama Murid *</label><select id="map-stu-name" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">' + opts(colName) + '</select></div>' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kolom NIS / NISN</label><select id="map-stu-nis" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">' + opts(colNis) + '</select></div>' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kolom Kelas / Rombel</label><select id="map-stu-rombel" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">' + opts(colRombel) + '</select></div>' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kolom L/P (Jenis Kelamin)</label><select id="map-stu-gender" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">' + opts(colGender) + '</select></div>' +
            '</div>' +
            '<label class="inline-flex items-center gap-2 text-xs text-slate-700 pt-1"><input id="map-stu-replace" type="checkbox" class="rounded border-slate-300" /> Ganti seluruh data murid lama (kosongkan untuk menggabungkan)</label>' +
          '</div>',
          '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
          '<button type="button" onclick="confirmImportStudentsXlsx()" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Import Sekarang</button>'
        );
      } catch (err) {
        U.showToast('Gagal membaca file Excel: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
    event.target.value = '';
  }

  function confirmImportStudentsXlsx() {
    const cache = window.__xlsxImportCache;
    if (!cache) return;
    const cName = U.$('map-stu-name') ? U.$('map-stu-name').value : '';
    const cNis = U.$('map-stu-nis') ? U.$('map-stu-nis').value : '';
    const cRombel = U.$('map-stu-rombel') ? U.$('map-stu-rombel').value : '';
    const cGender = U.$('map-stu-gender') ? U.$('map-stu-gender').value : '';
    const replace = U.$('map-stu-replace') ? U.$('map-stu-replace').checked : false;

    if (!cName) { U.showToast('Pilih minimal kolom Nama Murid.', 'error'); return; }
    if (replace) state.DB.students = [];

    let added = 0;
    cache.rows.forEach(function (r) {
      const nm = (r[cName] || '').trim();
      if (!nm) return;
      const rawG = (cGender ? (r[cGender] || '') : '').toUpperCase();
      const gender = rawG.startsWith('P') || rawG.includes('PEREMPUAN') || rawG === 'W' ? 'P' : 'L';
      state.DB.students.push({
        id: U.uid('stu'),
        nis: cNis ? (r[cNis] || '') : '',
        name: nm,
        gender: gender,
        rombel: cRombel ? ((r[cRombel] || '').trim() || 'Umum') : 'Umum',
        notes: ''
      });
      added++;
    });

    window.__xlsxImportCache = null;
    S.saveLocalDB();
    syncRombelDropdowns();
    renderStudentsTable();
    updateNavCounters();
    U.closeModal();
    U.showToast('Berhasil mengimpor ' + added + ' data murid ke server.', 'success');
  }

  function exportStudentsToXlsx() {
    if (typeof XLSX === 'undefined') { U.showToast('SheetJS tidak tersedia.', 'error'); return; }
    const rows = state.DB.students.map(function (s, idx) {
      return {
        No: idx + 1,
        'NIS/NISN': s.nis,
        'Nama Lengkap': s.name,
        'L/P': s.gender,
        'Kelas/Rombel': s.rombel,
        Catatan: s.notes
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daftar Murid');
    XLSX.writeFile(wb, 'Daftar_Murid_AdminGuru_2026.xlsx');
  }

  // ---------------------- 8. DAFTAR GURU & MANAJEMEN LOGIN ----------------------
  function renderTeachersTable() {
    const tbody = U.$('teachers-tbody');
    if (!tbody || !state.currentUser) return;
    const isAdmin = state.currentUser.role === 'admin';
    const adminActions = U.$('admin-teacher-actions');
    if (adminActions) adminActions.classList.toggle('hidden', !isAdmin);

    const q = (U.$('teacher-search') ? U.$('teacher-search').value : '').trim().toLowerCase();
    const list = state.DB.teachers.filter(function (t) {
      if (!isAdmin && t.id !== state.currentUser.id) return false;
      if (!q) return true;
      return String(t.name || '').toLowerCase().includes(q) ||
        String(t.username || '').toLowerCase().includes(q) ||
        String(t.nip || '').toLowerCase().includes(q) ||
        String(t.mapel || '').toLowerCase().includes(q);
    });

    U.setText('teacher-total-badge', list.length);
    tbody.innerHTML = list.map(function (t) {
      const roleBadge = t.role === 'admin'
        ? '<span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">Admin</span>'
        : '<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">Guru</span>';
      const keyCnt = Array.isArray(t.apiKeys) ? t.apiKeys.length : 0;
      return '<tr class="hover:bg-slate-50">' +
        '<td class="py-2.5 px-3"><div class="font-semibold text-slate-900">' + U.escapeHtml(t.name) + '</div><div class="text-[11px] font-mono text-slate-500">NIP: ' + U.escapeHtml(t.nip || '-') + '</div></td>' +
        '<td class="py-2.5 px-3 font-mono text-slate-800">' + U.escapeHtml(t.username) + '</td>' +
        '<td class="py-2.5 px-3">' + roleBadge + '</td>' +
        '<td class="py-2.5 px-3 text-slate-700">' + U.escapeHtml(t.mapel || '-') + ' <span class="text-slate-400">(' + U.escapeHtml(t.jenjang || '-') + ' ' + U.escapeHtml(t.kelas || '') + ')</span></td>' +
        '<td class="py-2.5 px-3 font-mono text-slate-600">' + keyCnt + ' key</td>' +
        '<td class="py-2.5 px-3 text-right whitespace-nowrap">' +
          '<button type="button" onclick="openTeacherModal(\'' + t.id + '\')" class="text-indigo-600 hover:text-indigo-800 font-semibold mr-2">Edit / Password</button>' +
          (isAdmin && t.id !== state.currentUser.id ? '<button type="button" onclick="deleteTeacher(\'' + t.id + '\')" class="text-rose-600 hover:text-rose-800 font-medium">Hapus</button>' : '') +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function openTeacherModal(teacherId) {
    const isAdmin = state.currentUser && state.currentUser.role === 'admin';
    const existing = teacherId ? state.DB.teachers.find(function (t) { return t.id === teacherId; }) : null;
    if (!isAdmin && (!existing || existing.id !== state.currentUser.id)) {
      U.showToast('Hanya Admin yang dapat menambah akun guru baru.', 'warning');
      return;
    }

    U.openModal(
      existing ? 'Edit Akun & Password Guru' : 'Tambah Akun Guru Baru',
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
        '<div class="sm:col-span-2"><label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap &amp; Gelar *</label><input id="m-tch-name" type="text" value="' + U.escapeHtml(existing ? existing.name : '') + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" /></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">NIP / NUPTK</label><input id="m-tch-nip" type="text" value="' + U.escapeHtml(existing ? existing.nip : '') + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Peran Akun</label><select id="m-tch-role" ' + (!isAdmin ? 'disabled' : '') + ' class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"><option value="guru" ' + (!existing || existing.role === 'guru' ? 'selected' : '') + '>Guru</option><option value="admin" ' + (existing && existing.role === 'admin' ? 'selected' : '') + '>Admin Kurikulum</option></select></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Username Login *</label><input id="m-tch-username" type="text" value="' + U.escapeHtml(existing ? existing.username : '') + '" ' + (!isAdmin ? 'readonly' : '') + ' class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Password Login *</label><input id="m-tch-password" type="text" value="' + U.escapeHtml(existing ? existing.password : 'guru123') + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran Utama</label><input id="m-tch-mapel" type="text" value="' + U.escapeHtml(existing ? existing.mapel : '') + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" /></div>' +
        '<div class="grid grid-cols-2 gap-2"><div><label class="block text-xs font-semibold text-slate-700 mb-1">Jenjang</label><select id="m-tch-jenjang" class="w-full px-2 py-2 text-xs rounded-lg border border-slate-300 bg-white">' +
          ['PAUD', 'SD', 'SMP', 'SMA', 'SMK'].map(function (j) {
            return '<option value="' + j + '" ' + (existing && existing.jenjang === j ? 'selected' : (!existing && j === 'SMP' ? 'selected' : '')) + '>' + j + '</option>';
          }).join('') +
        '</select></div><div><label class="block text-xs font-semibold text-slate-700 mb-1">Kelas</label><input id="m-tch-kelas" type="text" value="' + U.escapeHtml(existing ? existing.kelas : 'VII') + '" class="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300" /></div></div>' +
      '</div>',
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
      '<button type="button" onclick="saveTeacherFromModal(\'' + (existing ? existing.id : '') + '\')" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Simpan Akun Guru</button>'
    );
  }

  function saveTeacherFromModal(teacherId) {
    const name = (U.$('m-tch-name') ? U.$('m-tch-name').value : '').trim();
    const username = (U.$('m-tch-username') ? U.$('m-tch-username').value : '').trim().toLowerCase();
    const password = (U.$('m-tch-password') ? U.$('m-tch-password').value : '').trim();
    if (!name || !username || !password) {
      U.showToast('Nama, username, dan password wajib diisi.', 'error');
      return;
    }

    const dup = state.DB.teachers.find(function (t) {
      return String(t.username || '').toLowerCase() === username && t.id !== teacherId;
    });
    if (dup) { U.showToast('Username sudah dipakai akun lain.', 'error'); return; }

    if (teacherId) {
      const target = state.DB.teachers.find(function (t) { return t.id === teacherId; });
      if (target) {
        target.name = name;
        target.nip = (U.$('m-tch-nip') ? U.$('m-tch-nip').value : '').trim();
        target.username = username;
        target.password = password;
        target.role = U.$('m-tch-role') ? U.$('m-tch-role').value : target.role;
        target.mapel = (U.$('m-tch-mapel') ? U.$('m-tch-mapel').value : '').trim();
        target.jenjang = U.$('m-tch-jenjang') ? U.$('m-tch-jenjang').value : 'SMP';
        target.kelas = (U.$('m-tch-kelas') ? U.$('m-tch-kelas').value : '').trim();
        if (state.currentUser && state.currentUser.id === target.id) state.currentUser = target;
      }
    } else {
      state.DB.teachers.push({
        id: U.uid('tch'),
        username: username,
        password: password,
        role: U.$('m-tch-role') ? U.$('m-tch-role').value : 'guru',
        name: name,
        nip: (U.$('m-tch-nip') ? U.$('m-tch-nip').value : '').trim(),
        mapel: (U.$('m-tch-mapel') ? U.$('m-tch-mapel').value : '').trim() || 'Umum',
        jenjang: U.$('m-tch-jenjang') ? U.$('m-tch-jenjang').value : 'SMP',
        kelas: (U.$('m-tch-kelas') ? U.$('m-tch-kelas').value : '').trim() || 'VII',
        fase: 'D',
        aiConfig: CONST.createDefaultAiConfig(),
        apiKeys: []
      });
    }

    S.saveLocalDB();
    syncAllUI();
    U.closeModal();
    U.showToast('Akun guru berhasil disimpan.', 'success');
  }

  function deleteTeacher(id) {
    U.openConfirmModal('Hapus Akun Guru?', 'Akun guru ini tidak akan bisa login lagi. Lanjutkan?', function () {
      state.DB.teachers = state.DB.teachers.filter(function (t) { return t.id !== id; });
      S.saveLocalDB();
      renderTeachersTable();
      updateNavCounters();
      U.showToast('Akun guru dihapus.', 'info');
    });
  }

  function handleTeacherXlsxUpload(event) {
    const file = event.target && event.target.files && event.target.files[0];
    if (!file) return;
    if (typeof XLSX === 'undefined') { U.showToast('Library SheetJS belum siap.', 'error'); return; }
    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        const parsed = parseSheetRowsSmart(wb);
        if (!parsed.rows.length) { U.showToast('File Excel guru kosong.', 'error'); return; }
        window.__xlsxTeacherCache = parsed;
        const h = parsed.headers;
        const colName = findBestColumn(h, /nama.*(guru|ptk|lengkap)|^nama$/);
        const colNip = findBestColumn(h, /nip|nuptk|nik/);
        const colMapel = findBestColumn(h, /mapel|mata pelajaran|bidang|tugas|jabatan/);
        const colUser = findBestColumn(h, /user|email|akun/);

        function opts(selected) {
          return '<option value="">-- Otomatis / Abaikan --</option>' + h.map(function (col) {
            return '<option value="' + U.escapeHtml(col) + '" ' + (col === selected ? 'selected' : '') + '>' + U.escapeHtml(col) + '</option>';
          }).join('');
        }

        U.openModal(
          'Import Daftar Guru dari Excel (' + parsed.rows.length + ' baris)',
          '<div class="space-y-3">' +
            '<p class="text-xs text-slate-600">File: <strong>' + U.escapeHtml(file.name) + '</strong>. Username otomatis dibuat dari nama/NIP bila kolom username kosong.</p>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kolom Nama Guru *</label><select id="map-tch-name" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">' + opts(colName) + '</select></div>' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kolom NIP / NUPTK</label><select id="map-tch-nip" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">' + opts(colNip) + '</select></div>' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kolom Mata Pelajaran</label><select id="map-tch-mapel" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">' + opts(colMapel) + '</select></div>' +
              '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Kolom Username (Opsional)</label><select id="map-tch-user" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">' + opts(colUser) + '</select></div>' +
            '</div>' +
            '<div><label class="block text-[11px] font-semibold text-slate-700 mb-1">Password Awal Default untuk Guru Terimpor</label><input id="map-tch-default-pass" type="text" value="guru2026" class="w-full px-3 py-1.5 text-xs rounded border border-slate-300 font-mono" /></div>' +
          '</div>',
          '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
          '<button type="button" onclick="confirmImportTeachersXlsx()" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Injeksi Guru ke DB</button>'
        );
      } catch (err) {
        U.showToast('Gagal membaca Excel guru: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
    event.target.value = '';
  }

  function confirmImportTeachersXlsx() {
    const cache = window.__xlsxTeacherCache;
    if (!cache) return;
    const cName = U.$('map-tch-name') ? U.$('map-tch-name').value : '';
    const cNip = U.$('map-tch-nip') ? U.$('map-tch-nip').value : '';
    const cMapel = U.$('map-tch-mapel') ? U.$('map-tch-mapel').value : '';
    const cUser = U.$('map-tch-user') ? U.$('map-tch-user').value : '';
    const defPass = (U.$('map-tch-default-pass') ? U.$('map-tch-default-pass').value : 'guru2026').trim() || 'guru2026';

    if (!cName) { U.showToast('Pilih kolom Nama Guru.', 'error'); return; }
    let added = 0;
    cache.rows.forEach(function (r) {
      const nm = (r[cName] || '').trim();
      if (!nm) return;
      const nip = cNip ? (r[cNip] || '').trim() : '';
      let uname = cUser ? (r[cUser] || '').trim().toLowerCase() : '';
      if (!uname) {
        const cleanSlug = nm.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'guru';
        uname = cleanSlug + (added + 1);
      }
      if (state.DB.teachers.some(function (t) { return String(t.username || '').toLowerCase() === uname; })) {
        uname = uname + '_' + Math.floor(Math.random() * 90 + 10);
      }
      state.DB.teachers.push({
        id: U.uid('tch'),
        username: uname,
        password: defPass,
        role: 'guru',
        name: nm,
        nip: nip,
        mapel: cMapel ? ((r[cMapel] || '').trim() || 'Umum') : 'Umum',
        jenjang: 'SMP',
        kelas: 'VII',
        fase: 'D',
        aiConfig: CONST.createDefaultAiConfig(),
        apiKeys: []
      });
      added++;
    });

    window.__xlsxTeacherCache = null;
    S.saveLocalDB();
    renderTeachersTable();
    updateNavCounters();
    U.closeModal();
    U.showToast('Berhasil menginjeksi ' + added + ' akun guru (password awal: ' + defPass + ').', 'success');
  }

  function exportTeachersToXlsx() {
    if (typeof XLSX === 'undefined') { U.showToast('SheetJS tidak tersedia.', 'error'); return; }
    const rows = state.DB.teachers.map(function (t, i) {
      return {
        No: i + 1,
        'Nama Guru': t.name,
        NIP: t.nip,
        Username: t.username,
        Peran: t.role,
        Mapel: t.mapel,
        Jenjang: t.jenjang,
        Kelas: t.kelas
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daftar Guru');
    XLSX.writeFile(wb, 'Daftar_Guru_AdminGuru_2026.xlsx');
  }

  // ---------------------- 9. EKSPOR NAMESPACE & HANDLER GLOBAL ----------------------
  AG.master = {
    toggleLoginPassword: toggleLoginPassword,
    fillDemoAccount: fillDemoAccount,
    handleLoginSubmit: handleLoginSubmit,
    performLogin: performLogin,
    enterAppShell: enterAppShell,
    logoutUser: logoutUser,
    restoreSessionIfValid: restoreSessionIfValid,
    toggleMobileSidebar: toggleMobileSidebar,
    switchTab: switchTab,
    syncAllUI: syncAllUI,
    updateNavCounters: updateNavCounters,
    syncSchoolUI: syncSchoolUI,
    updateSchoolLogoPreviews: updateSchoolLogoPreviews,
    handleLogoUpload: handleLogoUpload,
    removeSchoolLogo: removeSchoolLogo,
    saveSchoolToServer: saveSchoolToServer,
    setPaperSize: setPaperSize,
    setPaperOrientation: setPaperOrientation,
    setDocFont: setDocFont,
    setDocDensity: setDocDensity,
    syncRegulationUI: syncRegulationUI,
    saveRegulationToServer: saveRegulationToServer,
    computeCalendarStats: computeCalendarStats,
    getCalendarAgendaSummary: getCalendarAgendaSummary,
    syncCalendarUI: syncCalendarUI,
    renderCalendarGrids: renderCalendarGrids,
    renderCalendarDailyGrid: renderCalendarDailyGrid,
    cycleCalendarCell: cycleCalendarCell,
    recalcCalendarStats: recalcCalendarStats,
    changeCalendarAcademicYear: changeCalendarAcademicYear,
    stepCalendarAcademicYear: stepCalendarAcademicYear,
    setCalendarViewMode: setCalendarViewMode,
    setCalendarCalcMode: setCalendarCalcMode,
    setCalendarSchoolDays: setCalendarSchoolDays,
    toggleCalendarTeachingDay: toggleCalendarTeachingDay,
    setCalendarBrush: setCalendarBrush,
    setCalendarDailySemFilter: setCalendarDailySemFilter,
    toggleAutoNationalHolidays: toggleAutoNationalHolidays,
    onCalendarDayClick: onCalendarDayClick,
    openCalendarDayDetailModal: openCalendarDayDetailModal,
    saveCalendarDayNote: saveCalendarDayNote,
    clearCalendarDayOverride: clearCalendarDayOverride,
    openCalendarRangeModal: openCalendarRangeModal,
    applyCalendarDateRange: applyCalendarDateRange,
    syncWeeklyFromDailyManual: syncWeeklyFromDailyManual,
    resetDefaultCalendar: resetDefaultCalendar,
    saveCalendarToServer: saveCalendarToServer,
    syncRombelDropdowns: syncRombelDropdowns,
    getFilteredContextStudents: getFilteredContextStudents,
    updateContextStudentSummary: updateContextStudentSummary,
    renderStudentsTable: renderStudentsTable,
    openAddStudentModal: openAddStudentModal,
    saveStudentFromModal: saveStudentFromModal,
    deleteStudent: deleteStudent,
    confirmClearAllStudents: confirmClearAllStudents,
    handleStudentXlsxUpload: handleStudentXlsxUpload,
    confirmImportStudentsXlsx: confirmImportStudentsXlsx,
    exportStudentsToXlsx: exportStudentsToXlsx,
    renderTeachersTable: renderTeachersTable,
    openTeacherModal: openTeacherModal,
    saveTeacherFromModal: saveTeacherFromModal,
    deleteTeacher: deleteTeacher,
    handleTeacherXlsxUpload: handleTeacherXlsxUpload,
    confirmImportTeachersXlsx: confirmImportTeachersXlsx,
    exportTeachersToXlsx: exportTeachersToXlsx
  };

  Object.assign(window, {
    toggleLoginPassword: toggleLoginPassword,
    fillDemoAccount: fillDemoAccount,
    handleLoginSubmit: handleLoginSubmit,
    logoutUser: logoutUser,
    toggleMobileSidebar: toggleMobileSidebar,
    switchTab: switchTab,
    updateSchoolLogoPreviews: updateSchoolLogoPreviews,
    handleLogoUpload: handleLogoUpload,
    removeSchoolLogo: removeSchoolLogo,
    saveSchoolToServer: saveSchoolToServer,
    setPaperSize: setPaperSize,
    setPaperOrientation: setPaperOrientation,
    setDocFont: setDocFont,
    setDocDensity: setDocDensity,
    saveRegulationToServer: saveRegulationToServer,
    cycleCalendarCell: cycleCalendarCell,
    recalcCalendarStats: recalcCalendarStats,
    changeCalendarAcademicYear: changeCalendarAcademicYear,
    stepCalendarAcademicYear: stepCalendarAcademicYear,
    setCalendarViewMode: setCalendarViewMode,
    setCalendarCalcMode: setCalendarCalcMode,
    setCalendarSchoolDays: setCalendarSchoolDays,
    toggleCalendarTeachingDay: toggleCalendarTeachingDay,
    setCalendarBrush: setCalendarBrush,
    setCalendarDailySemFilter: setCalendarDailySemFilter,
    toggleAutoNationalHolidays: toggleAutoNationalHolidays,
    onCalendarDayClick: onCalendarDayClick,
    openCalendarDayDetailModal: openCalendarDayDetailModal,
    saveCalendarDayNote: saveCalendarDayNote,
    clearCalendarDayOverride: clearCalendarDayOverride,
    openCalendarRangeModal: openCalendarRangeModal,
    applyCalendarDateRange: applyCalendarDateRange,
    syncWeeklyFromDailyManual: syncWeeklyFromDailyManual,
    resetDefaultCalendar: resetDefaultCalendar,
    saveCalendarToServer: saveCalendarToServer,
    updateContextStudentSummary: updateContextStudentSummary,
    renderStudentsTable: renderStudentsTable,
    openAddStudentModal: openAddStudentModal,
    saveStudentFromModal: saveStudentFromModal,
    deleteStudent: deleteStudent,
    confirmClearAllStudents: confirmClearAllStudents,
    handleStudentXlsxUpload: handleStudentXlsxUpload,
    confirmImportStudentsXlsx: confirmImportStudentsXlsx,
    exportStudentsToXlsx: exportStudentsToXlsx,
    renderTeachersTable: renderTeachersTable,
    openTeacherModal: openTeacherModal,
    saveTeacherFromModal: saveTeacherFromModal,
    deleteTeacher: deleteTeacher,
    handleTeacherXlsxUpload: handleTeacherXlsxUpload,
    confirmImportTeachersXlsx: confirmImportTeachersXlsx,
    exportTeachersToXlsx: exportTeachersToXlsx
  });
})(window);