/* ============================================================================
   AdminGuru Pro 2026 — js/02-core-storage.js
   Tanggung jawab:
   - Helper DOM ringkas ($, setVal, setText), escaping HTML & XML
   - Utilitas clipboard aman iFrame, unduh Blob & lazy-load CDN ekspor (JSZip/jsPDF)
   - Sistem notifikasi Toast & Modal Dialog (tanpa alert()/confirm())
   - Persistensi lokal instan (LocalStorage) + sinkronisasi opsional Firebase Firestore
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const CONST = AG.CONST;
  const state = AG.state;

  // ---------------------- 1. HELPER DOM & TEKS ----------------------
  function $(id) {
    return document.getElementById(id);
  }

  function setVal(id, val) {
    const el = $(id);
    if (el) el.value = val == null ? '' : val;
  }

  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text == null ? '' : String(text);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function slugifyFile(str, fallback) {
    const cleaned = String(str || '').trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return cleaned || (fallback || 'Dokumen');
  }

  function formatDateTime(ts) {
    if (!ts) return '-';
    try {
      return new Date(ts).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return String(ts);
    }
  }

  /**
   * Menghasilkan kunci tanggal lokal YYYY-MM-DD untuk reset otomatis jatah harian guru.
   */
  function getTodayDateKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function delayMs(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function isFileProtocol() {
    return Boolean(window.location && window.location.protocol === 'file:');
  }

  // Salin teks kompatibel dengan iFrame maupun protokol file://
  function copyTextFallback(text) {
    const ta = document.createElement('textarea');
    ta.value = String(text || '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  // ---------------------- 2. UNDUH FILE & LAZY LOAD LIBRARY EKSPOR ----------------------
  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Jeda 30 detik agar file .ZIP besar (banyak DOCX + PDF + gambar) tuntas dibaca browser
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }

  function loadExternalScriptOnce(src, timeoutMs) {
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
          reject(new Error('Timeout memuat pustaka ekspor: ' + src));
        }
      }, timeoutMs || 15000);

      const finishOk = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const finishErr = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('Gagal memuat pustaka ekspor: ' + src));
      };

      if (existing) {
        existing.addEventListener('load', finishOk, { once: true });
        existing.addEventListener('error', finishErr, { once: true });
        return;
      }
      const sc = document.createElement('script');
      sc.src = src;
      sc.async = true;
      sc.onload = function () {
        sc.dataset.loaded = '1';
        finishOk();
      };
      sc.onerror = function () {
        try { sc.remove(); } catch (_) {}
        finishErr();
      };
      document.head.appendChild(sc);
    });
  }

  async function loadScriptFromMirrors(urls, checkFn, label) {
    if (typeof checkFn === 'function' && checkFn()) return true;
    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      try {
        await loadExternalScriptOnce(urls[i], 15000);
        if (typeof checkFn !== 'function' || checkFn()) return true;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Gagal memuat ' + label + ' dari semua CDN. Periksa koneksi internet Anda.');
  }

  function hasJsPdfAutoTable() {
    const ctor = window.jspdf && window.jspdf.jsPDF;
    if (!ctor) return false;
    return Boolean(
      (ctor.API && typeof ctor.API.autoTable === 'function') ||
      (ctor.prototype && typeof ctor.prototype.autoTable === 'function')
    );
  }

  /**
   * Lazy-load JSZip, jsPDF, dan AutoTable dengan fallback Multi-CDN (jsDelivr -> cdnjs -> unpkg).
   * Mendukung pemuatan selektif: ensureExportLibraries({ zip: true, pdf: false }) agar ZIP khusus DOCX
   * tetap sukses meski CDN PDF sedang lambat.
   */
  async function ensureExportLibraries(opts) {
    const needZip = !opts || opts.zip !== false;
    const needPdf = !opts || opts.pdf !== false;

    const okZip = !needZip || Boolean(window.JSZip);
    const okPdf = !needPdf || (Boolean(window.jspdf && window.jspdf.jsPDF) && hasJsPdfAutoTable());
    if (okZip && okPdf) return true;

    if (needZip && !window.JSZip) {
      await loadScriptFromMirrors([
        'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
        'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
        'https://unpkg.com/jszip@3.10.1/dist/jszip.min.js'
      ], function () { return Boolean(window.JSZip); }, 'JSZip');
    }

    if (needPdf) {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        await loadScriptFromMirrors([
          'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js',
          'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.2/jspdf.umd.min.js',
          'https://unpkg.com/jspdf@2.5.2/dist/jspdf.umd.min.js'
        ], function () { return Boolean(window.jspdf && window.jspdf.jsPDF); }, 'jsPDF');
      }

      if (!hasJsPdfAutoTable()) {
        await loadScriptFromMirrors([
          'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js',
          'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.4/jspdf.plugin.autotable.min.js',
          'https://unpkg.com/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js'
        ], hasJsPdfAutoTable, 'jsPDF-AutoTable');
      }
    }

    return true;
  }

  function getImageMeta(dataUrl) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = function () {
        resolve({
          dataUrl: dataUrl,
          width: img.naturalWidth || img.width || 120,
          height: img.naturalHeight || img.height || 120,
          base64: dataUrl.split(',')[1] || ''
        });
      };
      img.onerror = function () { resolve(null); };
      img.src = dataUrl;
    });
  }

  // ---------------------- 3. TOAST & MODAL DIALOG ----------------------
  function showToast(message, type) {
    const container = $('toast-container');
    if (!container) return;
    const palette = {
      success: 'bg-emerald-600 text-white border-emerald-700',
      error: 'bg-rose-600 text-white border-rose-700',
      warning: 'bg-amber-500 text-slate-950 border-amber-600',
      info: 'bg-slate-900 text-white border-slate-700'
    }[type || 'info'];

    const toast = document.createElement('div');
    toast.className = 'pointer-events-auto px-3.5 py-2.5 rounded-lg border shadow-lg text-xs font-medium flex items-center justify-between gap-2 transition-all ' + palette;
    toast.innerHTML = '<span>' + escapeHtml(message) + '</span>';
    container.appendChild(toast);

    setTimeout(function () {
      toast.style.opacity = '0';
      setTimeout(function () { toast.remove(); }, 260);
    }, 3600);
  }

  function openModal(title, bodyHtml, footerHtml) {
    setText('modal-title', title);
    const body = $('modal-body');
    const footer = $('modal-footer');
    const backdrop = $('modal-backdrop');
    if (body) body.innerHTML = bodyHtml || '';
    if (footer) {
      footer.innerHTML = footerHtml ||
        '<button type="button" onclick="closeModal()" class="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100">Tutup</button>';
    }
    if (backdrop) {
      backdrop.classList.remove('hidden');
      backdrop.classList.add('flex');
    }
  }

  function closeModal() {
    const backdrop = $('modal-backdrop');
    if (backdrop) {
      backdrop.classList.add('hidden');
      backdrop.classList.remove('flex');
    }
  }

  function openConfirmModal(title, message, onConfirm) {
    window.__pendingConfirm = onConfirm;
    openModal(
      title,
      '<p class="text-xs text-slate-700 leading-relaxed">' + escapeHtml(message) + '</p>',
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100">Batal</button>' +
      '<button type="button" onclick="runPendingConfirm()" class="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold">Ya, Lanjutkan</button>'
    );
  }

  function runPendingConfirm() {
    const fn = window.__pendingConfirm;
    window.__pendingConfirm = null;
    closeModal();
    if (typeof fn === 'function') fn();
  }

  // ---------------------- 4. PENYIMPANAN LOKAL & FIREBASE FIRESTORE ----------------------
  /**
   * Menormalisasi Pool API Key Bersama (sharedApiKeys), kebijakan Admin (sharedAiPolicy),
   * dan log pemakaian harian (sharedUsageLog) agar aman dari data lama/korup.
   */
  function normalizeSharedPoolInDB() {
    const defPolicy = typeof CONST.createDefaultSharedAiPolicy === 'function'
      ? CONST.createDefaultSharedAiPolicy()
      : { enabled: true, dailyLimitPerTeacher: 0, defaultPriority: 'personal-first', allowTeacherOverridePriority: true };

    const rawPolicy = (state.DB && state.DB.sharedAiPolicy && typeof state.DB.sharedAiPolicy === 'object')
      ? state.DB.sharedAiPolicy
      : {};
    const validPriorities = ['personal-first', 'shared-first', 'parallel-mix'];
    const mergedPolicy = Object.assign({}, defPolicy, rawPolicy);
    mergedPolicy.enabled = mergedPolicy.enabled !== false;
    mergedPolicy.dailyLimitPerTeacher = Math.max(0, Math.round(Number(mergedPolicy.dailyLimitPerTeacher) || 0));
    mergedPolicy.defaultPriority = validPriorities.includes(mergedPolicy.defaultPriority)
      ? mergedPolicy.defaultPriority
      : 'personal-first';
    mergedPolicy.allowTeacherOverridePriority = mergedPolicy.allowTeacherOverridePriority !== false;
    state.DB.sharedAiPolicy = mergedPolicy;

    if (!Array.isArray(state.DB.sharedApiKeys)) {
      state.DB.sharedApiKeys = [];
    } else if (typeof CONST.normalizeApiKeyEntry === 'function') {
      state.DB.sharedApiKeys = state.DB.sharedApiKeys
        .filter(function (k) {
          return k && typeof k === 'object' && String(k.key || '').trim().length > 0;
        })
        .map(function (k, idx) {
          const norm = CONST.normalizeApiKeyEntry(k, idx, 'gemini-3.5-flash-lite');
          norm.scope = 'shared';
          return norm;
        });
    }

    if (!state.DB.sharedUsageLog || typeof state.DB.sharedUsageLog !== 'object' || Array.isArray(state.DB.sharedUsageLog)) {
      state.DB.sharedUsageLog = {};
    }
  }

  /**
   * Menormalisasi objek kalender pendidikan agar data lama (TA 2026/2027) tetap utuh
   * sekaligus memiliki seluruh properti dinamis multi-tahun & advance per hari.
   */
  function normalizeCalendarInDB() {
    const raw = (state.DB && state.DB.calendar && typeof state.DB.calendar === 'object')
      ? state.DB.calendar
      : {};

    let startYear = Number(raw.startYear);
    if (!isFinite(startYear) || startYear < 2020 || startYear > 2050) {
      const yrText = String(raw.academicYear || (state.DB.school && state.DB.school.year) || '');
      const ym = yrText.match(/(20\d{2})/);
      if (ym) {
        startYear = Number(ym[1]);
      } else if (Array.isArray(raw.sem1) && raw.sem1[0] && raw.sem1[0].month) {
        const sm = String(raw.sem1[0].month).match(/(20\d{2})/);
        startYear = sm ? Number(sm[1]) : 2026;
      } else {
        startYear = 2026;
      }
    }

    const base = typeof CONST.buildAcademicYearCalendar === 'function'
      ? CONST.buildAcademicYearCalendar(startYear, {
          jpPerWeek: raw.jpPerWeek,
          meetPerWeek: raw.meetPerWeek,
          jpMinutes: raw.jpMinutes,
          schoolDays: raw.schoolDays,
          teachingDays: raw.teachingDays,
          calcMode: raw.calcMode,
          viewMode: raw.viewMode,
          dailySemFilter: raw.dailySemFilter,
          autoNationalHolidays: raw.autoNationalHolidays,
          dailyOverrides: raw.dailyOverrides,
          yearProfiles: raw.yearProfiles,
          notes: raw.notes
        })
      : CONST.createDefaultCalendar();

    // Pertahankan suntingan manual sem1/sem2 lama apabila masih milik tahun ajaran yang sama
    const preserveSem = function (savedRows, baseRows) {
      if (!Array.isArray(savedRows) || savedRows.length !== 6) return baseRows;
      const firstSavedYear = (String(savedRows[0].month || '').match(/(20\d{2})/) || [])[1];
      const firstBaseYear = (String(baseRows[0].month || '').match(/(20\d{2})/) || [])[1];
      if (firstSavedYear && firstBaseYear && firstSavedYear !== firstBaseYear) {
        return baseRows;
      }
      return baseRows.map(function (bRow, idx) {
        const sRow = savedRows[idx];
        const weeks = (sRow && Array.isArray(sRow.weeks) && sRow.weeks.length === 5)
          ? sRow.weeks.slice()
          : bRow.weeks.slice();
        return Object.assign({}, bRow, { weeks: weeks });
      });
    };

    base.sem1 = preserveSem(raw.sem1, base.sem1);
    base.sem2 = preserveSem(raw.sem2, base.sem2);
    state.DB.calendar = base;
  }

  /**
   * Menghitung status kuota harian pemakaian Pool Bersama Admin untuk 1 guru/tenant.
   * Admin sendiri selalu mendapatkan status bebas batas (unlimited).
   */
  function getTeacherSharedQuotaStatus(teacherId) {
    normalizeSharedPoolInDB();
    const policy = state.DB.sharedAiPolicy;
    const today = getTodayDateKey();
    const tid = String(teacherId || (state.currentUser && state.currentUser.id) || '').trim();
    const teacher = (state.DB.teachers || []).find(function (t) { return t.id === tid; });
    const isAdmin = Boolean(teacher && teacher.role === 'admin');

    const entry = (tid && state.DB.sharedUsageLog[tid]) ? state.DB.sharedUsageLog[tid] : null;
    const usedToday = (entry && entry.date === today) ? (Number(entry.count) || 0) : 0;
    const totalHits = entry ? (Number(entry.totalHits) || 0) : 0;
    const limit = isAdmin ? 0 : (Number(policy.dailyLimitPerTeacher) || 0);
    const isUnlimited = limit <= 0;
    const remaining = isUnlimited ? Infinity : Math.max(0, limit - usedToday);

    return {
      teacherId: tid,
      date: today,
      usedToday: usedToday,
      totalHits: totalHits,
      limit: limit,
      remaining: remaining,
      isUnlimited: isUnlimited,
      isAdmin: isAdmin,
      poolEnabled: policy.enabled !== false,
      isExhausted: !isUnlimited && usedToday >= limit
    };
  }

  /**
   * Mencatat 1 pemakaian key dari Pool Bersama Admin untuk guru terkait.
   */
  function recordTeacherSharedKeyUsage(teacherId) {
    normalizeSharedPoolInDB();
    const tid = String(teacherId || (state.currentUser && state.currentUser.id) || '').trim();
    if (!tid) return null;

    const today = getTodayDateKey();
    const prev = state.DB.sharedUsageLog[tid];
    const nextCount = (prev && prev.date === today) ? ((Number(prev.count) || 0) + 1) : 1;
    const nextTotal = (prev ? (Number(prev.totalHits) || 0) : 0) + 1;

    state.DB.sharedUsageLog[tid] = {
      date: today,
      count: nextCount,
      totalHits: nextTotal,
      lastUsedAt: Date.now()
    };
    return getTeacherSharedQuotaStatus(tid);
  }

  /**
   * Mereset penghitung jatah harian guru (1 guru tertentu atau seluruh guru).
   */
  function resetSharedUsageLog(teacherId) {
    normalizeSharedPoolInDB();
    const today = getTodayDateKey();
    if (teacherId) {
      const prev = state.DB.sharedUsageLog[teacherId];
      state.DB.sharedUsageLog[teacherId] = {
        date: today,
        count: 0,
        totalHits: prev ? (Number(prev.totalHits) || 0) : 0,
        lastUsedAt: prev ? prev.lastUsedAt : null
      };
    } else {
      Object.keys(state.DB.sharedUsageLog).forEach(function (tid) {
        const prev = state.DB.sharedUsageLog[tid];
        state.DB.sharedUsageLog[tid] = {
          date: today,
          count: 0,
          totalHits: prev ? (Number(prev.totalHits) || 0) : 0,
          lastUsedAt: prev ? prev.lastUsedAt : null
        };
      });
    }
    saveLocalDB();
  }

  function ensureDefaultAccountsExist() {
    if (!Array.isArray(state.DB.teachers)) state.DB.teachers = [];
    const hasAdmin = state.DB.teachers.some(function (t) {
      return String(t.username || '').toLowerCase() === 'admin';
    });
    if (!hasAdmin) state.DB.teachers.unshift(CONST.createDefaultDB().teachers[0]);

    const hasGuru = state.DB.teachers.some(function (t) {
      return String(t.username || '').toLowerCase() === 'guru';
    });
    if (!hasGuru && state.DB.teachers.length < 2) {
      state.DB.teachers.push(CONST.createDefaultDB().teachers[1]);
    }

    state.DB.teachers.forEach(function (t) {
      t.aiConfig = Object.assign(CONST.createDefaultAiConfig(), t.aiConfig || {});
      // Migrasi aman model lama yang sudah tidak dipakai
      if (t.aiConfig.model === 'gemini-3.7-flash') {
        t.aiConfig.model = 'gemini-3.5-flash-lite';
      }
      if (!['personal-first', 'shared-first', 'parallel-mix'].includes(t.aiConfig.keyPriority)) {
        t.aiConfig.keyPriority = 'personal-first';
      }
      if (!Array.isArray(t.apiKeys)) {
        t.apiKeys = [];
      } else if (typeof CONST.normalizeApiKeyEntry === 'function') {
        // Upgrade otomatis semua key lama v3 agar punya provider, model, dan baseUrl valid
        t.apiKeys = t.apiKeys
          .filter(function (k) {
            return k && typeof k === 'object' && String(k.key || '').trim().length > 0;
          })
          .map(function (k, idx) {
            const norm = CONST.normalizeApiKeyEntry(k, idx, t.aiConfig.model);
            norm.scope = 'personal';
            return norm;
          });
      }
    });

    normalizeSharedPoolInDB();
    normalizeCalendarInDB();
  }

  function loadLocalDB() {
    const def = CONST.createDefaultDB();
    try {
      const raw = localStorage.getItem(CONST.STORAGE_KEYS.DATA);
      if (raw) {
        const parsed = JSON.parse(raw);
        state.DB = {
          school: Object.assign({}, def.school, parsed.school || {}),
          regulation: Object.assign({}, def.regulation, parsed.regulation || {}),
          calendar: Object.assign({}, def.calendar, parsed.calendar || {}),
          teachers: Array.isArray(parsed.teachers) && parsed.teachers.length ? parsed.teachers : def.teachers,
          students: Array.isArray(parsed.students) ? parsed.students : def.students,
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          sharedApiKeys: Array.isArray(parsed.sharedApiKeys) ? parsed.sharedApiKeys : [],
          sharedAiPolicy: Object.assign({}, def.sharedAiPolicy, parsed.sharedAiPolicy || {}),
          sharedUsageLog: (parsed.sharedUsageLog && typeof parsed.sharedUsageLog === 'object') ? parsed.sharedUsageLog : {}
        };
      } else {
        state.DB = def;
      }
    } catch (err) {
      console.warn('Reset local DB karena gagal parse:', err);
      state.DB = def;
    }
    ensureDefaultAccountsExist();
  }

  function saveLocalDB() {
    try {
      localStorage.setItem(CONST.STORAGE_KEYS.DATA, JSON.stringify(state.DB));
    } catch (err) {
      console.warn('Peringatan kuota LocalStorage:', err);
      showToast('Penyimpanan browser hampir penuh. Perkecil ukuran logo atau hapus arsip lama.', 'warning');
    }
    if (state.fbConnected) {
      pushDBToFirebase().catch(function (e) {
        console.warn('Sinkronisasi Firebase tertunda:', e);
      });
    }
  }

  function updateServerBadge(mode, label) {
    const dot = $('server-status-dot');
    const txt = $('server-status-text');
    const loginBadge = $('login-db-badge');
    const fbStatus = $('firebase-config-status');
    if (txt) txt.textContent = label;
    if (dot) {
      dot.className = 'w-1.5 h-1.5 rounded-full ' +
        (mode === 'cloud' ? 'bg-emerald-500' : mode === 'error' ? 'bg-rose-500' : 'bg-indigo-500');
    }
    if (loginBadge) loginBadge.textContent = mode === 'cloud' ? 'Firebase Sync' : 'Siap Login';
    if (fbStatus) {
      fbStatus.textContent = mode === 'cloud'
        ? 'Terhubung ke Firebase Firestore (Sinkronisasi Cloud Aktif).'
        : 'Mode Penyimpanan Lokal aktif (siap dipakai langsung). Hubungkan proyek Firebase Anda untuk sinkronisasi cloud multi-perangkat.';
    }
  }

  async function initFirebaseIfConfigured() {
    let cfg = null;
    try {
      if (window.__firebase_config) {
        cfg = typeof window.__firebase_config === 'string'
          ? JSON.parse(window.__firebase_config)
          : window.__firebase_config;
      } else {
        const saved = localStorage.getItem(CONST.STORAGE_KEYS.FB_CONFIG);
        if (saved) cfg = JSON.parse(saved);
      }
    } catch (_) {
      cfg = null;
    }

    // Jika belum dikonfigurasi, tetap di mode lokal tanpa request jaringan
    if (!cfg || !cfg.apiKey || !cfg.projectId) {
      updateServerBadge('local', 'Local Ready');
      return;
    }

    try {
      const appMod = await import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js');
      const fsMod = await import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js');
      state.fbModule = fsMod;
      state.fbApp = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(cfg);
      state.fbDb = fsMod.getFirestore(state.fbApp);

      const docRef = fsMod.doc(state.fbDb, 'adminguru_pro_2026', 'workspace_main');
      const snap = await fsMod.getDoc(docRef);
      if (snap.exists() && snap.data() && snap.data().payload) {
        const remote = JSON.parse(snap.data().payload);
        const def = CONST.createDefaultDB();
        state.DB = {
          school: Object.assign({}, def.school, remote.school || {}),
          regulation: Object.assign({}, def.regulation, remote.regulation || {}),
          calendar: Object.assign({}, def.calendar, remote.calendar || {}),
          teachers: Array.isArray(remote.teachers) && remote.teachers.length ? remote.teachers : state.DB.teachers,
          students: Array.isArray(remote.students) ? remote.students : state.DB.students,
          documents: Array.isArray(remote.documents) ? remote.documents : state.DB.documents,
          sharedApiKeys: Array.isArray(remote.sharedApiKeys) ? remote.sharedApiKeys : (state.DB.sharedApiKeys || []),
          sharedAiPolicy: Object.assign({}, def.sharedAiPolicy, remote.sharedAiPolicy || state.DB.sharedAiPolicy || {}),
          sharedUsageLog: (remote.sharedUsageLog && typeof remote.sharedUsageLog === 'object') ? remote.sharedUsageLog : (state.DB.sharedUsageLog || {})
        };
        ensureDefaultAccountsExist();
        try { localStorage.setItem(CONST.STORAGE_KEYS.DATA, JSON.stringify(state.DB)); } catch (_) {}

        if (state.currentUser) {
          const refreshed = state.DB.teachers.find(function (t) { return t.id === state.currentUser.id; });
          if (refreshed) state.currentUser = refreshed;
          if (AG.master && typeof AG.master.syncAllUI === 'function') AG.master.syncAllUI();
        }
      } else {
        await fsMod.setDoc(docRef, { payload: JSON.stringify(state.DB), updatedAt: Date.now() });
      }

      state.fbConnected = true;
      updateServerBadge('cloud', 'Firebase Cloud');
    } catch (err) {
      console.warn('Firebase fallback ke mode lokal:', err);
      state.fbConnected = false;
      updateServerBadge('local', 'Local Mode');
    }
  }

  async function pushDBToFirebase() {
    if (!state.fbConnected || !state.fbDb || !state.fbModule) return;
    const docRef = state.fbModule.doc(state.fbDb, 'adminguru_pro_2026', 'workspace_main');
    await state.fbModule.setDoc(docRef, { payload: JSON.stringify(state.DB), updatedAt: Date.now() });
  }

  function openFirebaseConfigModal() {
    const saved = localStorage.getItem(CONST.STORAGE_KEYS.FB_CONFIG) || '';
    openModal(
      'Konfigurasi Backend Firebase Firestore',
      '<div class="space-y-3">' +
        '<p class="text-xs text-slate-600 leading-relaxed">Tempel objek JSON <code>firebaseConfig</code> dari Firebase Console (Firestore Database) untuk menyinkronkan data guru, murid, kalender, dan dokumen ke server cloud. Kosongkan untuk tetap memakai mode lokal.</p>' +
        '<textarea id="fb-config-textarea" rows="8" placeholder=\'{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "..."\n}\' class="w-full p-3 font-mono text-xs rounded-lg border border-slate-300">' + escapeHtml(saved) + '</textarea>' +
      '</div>',
      '<button type="button" onclick="clearFirebaseConfig()" class="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50">Putuskan Cloud</button>' +
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
      '<button type="button" onclick="saveFirebaseConfig()" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Simpan &amp; Hubungkan</button>'
    );
  }

  async function saveFirebaseConfig() {
    const raw = ($('fb-config-textarea') ? $('fb-config-textarea').value : '').trim();
    if (!raw) {
      clearFirebaseConfig();
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      if (!parsed.apiKey || !parsed.projectId) {
        showToast('JSON harus memiliki apiKey dan projectId.', 'error');
        return;
      }
      localStorage.setItem(CONST.STORAGE_KEYS.FB_CONFIG, JSON.stringify(parsed, null, 2));
      closeModal();
      showToast('Menghubungkan ke Firebase Firestore...', 'info');
      await initFirebaseIfConfigured();
      if (state.fbConnected) showToast('Berhasil terhubung ke Firebase Cloud!', 'success');
      else showToast('Gagal terhubung ke Firebase. Pastikan Firestore Rules mengizinkan akses.', 'error');
    } catch (_) {
      showToast('Format JSON Firebase tidak valid.', 'error');
    }
  }

  function clearFirebaseConfig() {
    localStorage.removeItem(CONST.STORAGE_KEYS.FB_CONFIG);
    state.fbConnected = false;
    updateServerBadge('local', 'Local Mode');
    closeModal();
    showToast('Mode penyimpanan lokal diaktifkan.', 'info');
  }

  // Ekspor ke AG.util & AG.storage
  AG.util = {
    $: $,
    setVal: setVal,
    setText: setText,
    escapeHtml: escapeHtml,
    escapeXml: escapeXml,
    uid: uid,
    slugifyFile: slugifyFile,
    formatDateTime: formatDateTime,
    getTodayDateKey: getTodayDateKey,
    delayMs: delayMs,
    isFileProtocol: isFileProtocol,
    copyTextFallback: copyTextFallback,
    triggerBlobDownload: triggerBlobDownload,
    loadExternalScriptOnce: loadExternalScriptOnce,
    ensureExportLibraries: ensureExportLibraries,
    getImageMeta: getImageMeta,
    showToast: showToast,
    openModal: openModal,
    closeModal: closeModal,
    openConfirmModal: openConfirmModal,
    runPendingConfirm: runPendingConfirm
  };

  AG.storage = {
    normalizeSharedPoolInDB: normalizeSharedPoolInDB,
    normalizeCalendarInDB: normalizeCalendarInDB,
    getTeacherSharedQuotaStatus: getTeacherSharedQuotaStatus,
    recordTeacherSharedKeyUsage: recordTeacherSharedKeyUsage,
    resetSharedUsageLog: resetSharedUsageLog,
    ensureDefaultAccountsExist: ensureDefaultAccountsExist,
    loadLocalDB: loadLocalDB,
    saveLocalDB: saveLocalDB,
    updateServerBadge: updateServerBadge,
    initFirebaseIfConfigured: initFirebaseIfConfigured,
    pushDBToFirebase: pushDBToFirebase,
    openFirebaseConfigModal: openFirebaseConfigModal,
    saveFirebaseConfig: saveFirebaseConfig,
    clearFirebaseConfig: clearFirebaseConfig
  };

  // Ekspos handler yang dipanggil langsung dari atribut onclick HTML
  Object.assign(window, {
    closeModal: closeModal,
    runPendingConfirm: runPendingConfirm,
    openFirebaseConfigModal: openFirebaseConfigModal,
    saveFirebaseConfig: saveFirebaseConfig,
    clearFirebaseConfig: clearFirebaseConfig
  });
})(window);