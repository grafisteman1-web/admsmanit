/* ============================================================================
   AdminGuru Pro 2026 — js/07-main.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Memeriksa kelengkapan modul AG (01–06) tanpa memblokir login lokal
   - Memuat database lokal instan & memulihkan sesi pengguna terakhir
   - Memasang seluruh event listener statis (login, Kop live, auto-save AI,
     catatan desain, klik luar modal, shortcut Keyboard Ctrl+S / Esc)
   - Menjaga agar proses generasi AI tidak tertutup tanpa sengaja (beforeunload)
   - Memulai sinkronisasi opsional Firebase Firestore secara non-blocking
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});

  // Cegah inisialisasi ganda apabila skrip tidak sengaja termuat dua kali
  let bootstrapped = false;

  /**
   * Memeriksa modul mana saja yang sudah tersedia di namespace window.AG.
   * Berguna saat debugging di Console Visual Studio Code / Browser DevTools.
   */
  function verifyModulesLoaded() {
    const required = [
      { key: 'CONST', file: 'js/01-config.js' },
      { key: 'state', file: 'js/01-config.js' },
      { key: 'util', file: 'js/02-core-storage.js' },
      { key: 'storage', file: 'js/02-core-storage.js' },
      { key: 'master', file: 'js/03-master-data.js' },
      { key: 'gemini', file: 'js/04-gemini-engine.js' },
      { key: 'pipeline', file: 'js/05-pipeline.js' }
    ];

    const optional = [
      { key: 'exporterCore', file: 'js/06a-promes-parser.js' },
      { key: 'docxExporter', file: 'js/06b-export-docx.js' },
      { key: 'pdfExporter', file: 'js/06c-export-pdf.js' },
      { key: 'zipExporter', file: 'js/06d-export-zip.js' },
      { key: 'visualEngine', file: 'js/06e-visual-math-renderer.js' },
      { key: 'exporter', file: 'AG.exporter (gabungan 06a–06e)' }
    ];

    const missingRequired = required.filter(function (m) { return !AG[m.key]; });
    const missingOptional = optional.filter(function (m) { return !AG[m.key]; });

    if (missingRequired.length) {
      console.error(
        '[AdminGuru Pro] Modul wajib belum termuat:',
        missingRequired.map(function (m) { return m.file; }).join(', ')
      );
    }
    if (missingOptional.length) {
      console.info(
        '[AdminGuru Pro] Modul ekspor opsional belum termuat:',
        missingOptional.map(function (m) { return m.file; }).join(', ')
      );
    }

    return {
      ok: missingRequired.length === 0,
      missingRequired: missingRequired.map(function (m) { return m.file; }),
      missingOptional: missingOptional.map(function (m) { return m.file; })
    };
  }

  /**
   * Menampilkan ringkasan status runtime (aman dipanggil dari DevTools Console: AGDiagnostics()).
   */
  function getAppDiagnostics() {
    const st = AG.state || {};
    const db = st.DB || {};
    return {
      protocol: window.location.protocol,
      modules: verifyModulesLoaded(),
      loggedIn: Boolean(st.currentUser),
      userRole: st.currentUser ? st.currentUser.role : null,
      firebaseConnected: Boolean(st.fbConnected),
      teacherCount: Array.isArray(db.teachers) ? db.teachers.length : 0,
      studentCount: Array.isArray(db.students) ? db.students.length : 0,
      documentCount: Array.isArray(db.documents) ? db.documents.length : 0,
      activeTab: st.currentTab || null,
      activeStage: st.currentStageId || null,
      isGenerating: Boolean(st.isGenerating)
    };
  }

  /**
   * Memasang seluruh listener antarmuka statis secara aman (null-checked).
   */
  function bindStaticEventListeners() {
    const U = AG.util;
    const M = AG.master;
    const state = AG.state;

    // 1. Form Login (hanya pasang bila belum memakai atribut onsubmit inline)
    const loginForm = U.$('login-form');
    if (loginForm && !loginForm.hasAttribute('onsubmit') && M && typeof M.handleLoginSubmit === 'function') {
      loginForm.addEventListener('submit', M.handleLoginSubmit);
    }

    // 2. Sinkronisasi pratinjau logo saat identitas sekolah disunting (Tab 7)
    ['sch-instansi', 'sch-name', 'sch-address', 'sch-npsn'].forEach(function (id) {
      const el = U.$(id);
      if (el && M && typeof M.updateSchoolLogoPreviews === 'function') {
        el.addEventListener('input', M.updateSchoolLogoPreviews);
      }
    });

    // 3. Simpan otomatis konfigurasi model, prioritas sumber/provider & kecepatan AI saat diubah (Tab 6)
    [
      'ai-key-priority-select',
      'ai-prefer-provider-select',
      'ai-model-select',
      'ai-thinking-select',
      'ai-strategy-select',
      'ai-cross-provider-check',
      'ai-autofallback-check',
      'ai-turbo-check',
      'ai-smart-routing-check'
    ].forEach(function (id) {
      const el = U.$(id);
      if (el && AG.gemini && typeof AG.gemini.saveApiKeyPoolToServer === 'function') {
        el.addEventListener('change', function () {
          AG.gemini.saveApiKeyPoolToServer(true);
        });
      }
    });

    // 3b. Simpan otomatis kebijakan Pool Bersama Sekolah saat diubah oleh Admin (Tab 6)
    [
      'shared-pool-enabled-check',
      'shared-daily-limit-input',
      'shared-default-priority-select',
      'shared-allow-override-check'
    ].forEach(function (id) {
      const el = U.$(id);
      if (el && AG.gemini && typeof AG.gemini.saveSharedPoolPolicy === 'function') {
        el.addEventListener('change', function () {
          AG.gemini.saveSharedPoolPolicy(true);
        });
      }
    });

    // 4. Sinkronisasi catatan tambahan guru ke preferensi desain aktif
    const customNotes = U.$('stage-custom-notes');
    if (customNotes) {
      customNotes.addEventListener('input', function () {
        if (!state.stageDesignPrefs && AG.CONST && typeof AG.CONST.createDefaultDesignPrefs === 'function') {
          state.stageDesignPrefs = AG.CONST.createDefaultDesignPrefs();
        }
        if (state.stageDesignPrefs) {
          state.stageDesignPrefs.customNotes = customNotes.value;
        }
      });
    }

    // 5. Tutup modal dialog ketika pengguna mengklik area gelap di luar kotak modal
    const modalBackdrop = U.$('modal-backdrop');
    if (modalBackdrop) {
      modalBackdrop.addEventListener('click', function (e) {
        if (e.target === modalBackdrop) {
          U.closeModal();
        }
      });
    }

    // 6. Pintasan Keyboard: Escape (tutup modal/sidebar) & Ctrl+S / Cmd+S (simpan draf)
    document.addEventListener('keydown', function (e) {
      const key = String(e.key || '');

      if (key === 'Escape') {
        const backdrop = U.$('modal-backdrop');
        if (backdrop && !backdrop.classList.contains('hidden')) {
          U.closeModal();
          return;
        }
        const sb = U.$('app-sidebar');
        const bd = U.$('sidebar-backdrop');
        if (sb && !sb.classList.contains('-translate-x-full') && window.innerWidth < 1024) {
          sb.classList.add('-translate-x-full');
          if (bd) bd.classList.add('hidden');
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 's') {
        if (state.currentUser && state.currentTab === 'pipeline' && AG.pipeline) {
          e.preventDefault();
          AG.pipeline.saveCurrentDocument(false);
        } else if (state.currentUser && state.currentTab === 'school' && AG.master) {
          e.preventDefault();
          AG.master.saveSchoolToServer();
        } else if (state.currentUser && state.currentTab === 'calendar' && AG.master) {
          e.preventDefault();
          AG.master.saveCalendarToServer();
        } else if (state.currentUser && state.currentTab === 'regulation' && AG.master) {
          e.preventDefault();
          AG.master.saveRegulationToServer();
        }
      }
    });

    // 7. Peringatan jika tab browser ditutup saat AI sedang men-stream perangkat ajar
    window.addEventListener('beforeunload', function (e) {
      if (state.isGenerating) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  /**
   * Titik masuk utama aplikasi AdminGuru Pro 2026.
   */
  function bootstrapApp() {
    if (bootstrapped) return;
    bootstrapped = true;

    const status = verifyModulesLoaded();
    const U = AG.util;
    const S = AG.storage;
    const M = AG.master;

    if (!U || !S || !M) {
      const errBox = document.getElementById('login-error');
      const badge = document.getElementById('login-db-badge');
      if (badge) {
        badge.textContent = 'Modul Inti Kurang';
        badge.className = 'shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200';
      }
      if (errBox) {
        errBox.textContent = 'Modul inti belum termuat: ' + status.missingRequired.join(', ');
        errBox.classList.remove('hidden');
      }
      return;
    }

    if (!status.ok) {
      const errBox = U.$('login-error');
      if (errBox) {
        errBox.textContent = 'Peringatan: file belum termuat -> ' + status.missingRequired.join(', ') + '. Periksa folder js/ di VS Code.';
        errBox.classList.remove('hidden');
      }
    }

    try {
      // Muat data lokal seketika agar login bekerja tanpa menunggu jaringan
      S.loadLocalDB();

      const badge = U.$('login-db-badge');
      if (badge && status.ok) {
        badge.textContent = 'Siap Login';
        badge.className = 'shrink-0 text-[11px] font-medium px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200';
      }

      // Pasang seluruh event listener antarmuka
      bindStaticEventListeners();

      // Pulihkan sesi sebelumnya bila valid; jika tidak, fokuskan input username
      const restored = M.restoreSessionIfValid();
      if (!restored) {
        const userInp = U.$('login-username');
        if (userInp && typeof userInp.focus === 'function') {
          userInp.focus();
        }
      }

      // Info ramah saat dijalankan langsung lewat file:// (double-click)
      if (window.location.protocol === 'file:') {
        console.info(
          '[AdminGuru Pro] Mode file:// aktif — Gemini, Excel XLSX, dan Ekspor DOCX/PDF/ZIP siap dipakai. Gunakan Live Server (http://localhost) untuk OpenAI/Claude/Groq.'
        );
      }

      // Inisialisasi Firebase Firestore secara non-blocking
      Promise.resolve()
        .then(function () { return S.initFirebaseIfConfigured(); })
        .catch(function (err) {
          console.warn('[AdminGuru Pro] Sinkronisasi Firebase dilewati:', err);
          if (typeof S.updateServerBadge === 'function') {
            S.updateServerBadge('local', 'Local Mode');
          }
        });
    } catch (err) {
      console.error('[AdminGuru Pro] Kesalahan saat bootstrap:', err);
      if (U && typeof U.showToast === 'function') {
        U.showToast('Terjadi kendala inisialisasi aplikasi. Periksa Console browser.', 'error');
      }
    }
  }

  // Ekspor namespace AG.main & utilitas diagnostik
  AG.main = {
    bootstrapApp: bootstrapApp,
    verifyModulesLoaded: verifyModulesLoaded,
    getAppDiagnostics: getAppDiagnostics
  };
  window.AGDiagnostics = getAppDiagnostics;

  // Jalankan bootstrap otomatis segera setelah DOM siap
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapApp);
  } else {
    bootstrapApp();
  }
})(window);