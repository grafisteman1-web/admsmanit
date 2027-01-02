/* ============================================================================
   AdminGuru Pro 2026 — js/02-core-storage.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Helper DOM ringkas ($, setVal, setText), escaping HTML & XML
   - Utilitas clipboard aman iFrame, unduh Blob & lazy-load CDN ekspor (JSZip/jsPDF)
   - Sistem notifikasi Toast & Modal Dialog (tanpa alert()/confirm())
   - Persistensi lokal instan (LocalStorage) + Sinkronisasi Cloud
     **Supabase PostgreSQL (Opsi B — 6 Tabel Terpisah, Anti-Timpa Data)**
     via PostgREST API native (0 dependensi CDN, jalan di localhost & GitHub Pages)
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const CONST = AG.CONST;
  const state = AG.state;

  const SUPABASE_CFG_KEY = 'adminguru_pro_2026_supabase_config_v1';

  // === KONFIGURASI DEFAULT SUPABASE (ISI DI SINI AGAR SEMUA HP/BROWSER LANGSUNG SINKRON) ===
  // Aman untuk Project URL & anon/publishable key. JANGAN pernah isi service_role/secret key!
  const DEFAULT_SUPABASE_CONFIG = {
     url: 'https://xdxbdusdzjzqukivccqm.supabase.co/rest/v1/',
     anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkeGJkdXNkemp6cXVraXZjY3FtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQxNzU0NjEsImV4cCI6MjEwOTc1MTQ2MX0.E_hbvLQVrDCY44NTWr00Ybys5YlcKJhE_QoaXA6VZW8',
     workspaceId: 'main'
   };

  // State internal sinkronisasi Supabase PostgreSQL (Opsi B)
  let sbConfig = null; // { url, anonKey, workspaceId }
  let sbConnected = false;
  let sbSyncTimer = null;
  let sbSyncInProgress = false;
  let sbSyncQueued = false;
  let sbLastPullAt = 0;
  let sbAutoPullBound = false;
  let lastSyncedSnap = {
    settingsHash: '',
    teachers: new Map(),
    students: new Map(),
    documents: new Map(),
    sharedKeys: new Map(),
    usageLogs: new Map()
  };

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

  // ---------------------- 4. NORMALISASI DATA & KUOTA POOL BERSAMA ----------------------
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
      if (t.aiConfig.model === 'gemini-3.7-flash') {
        t.aiConfig.model = 'gemini-3.5-flash-lite';
      }
      if (!['personal-first', 'shared-first', 'parallel-mix'].includes(t.aiConfig.keyPriority)) {
        t.aiConfig.keyPriority = 'personal-first';
      }
      if (!Array.isArray(t.apiKeys)) {
        t.apiKeys = [];
      } else if (typeof CONST.normalizeApiKeyEntry === 'function') {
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

  // ---------------------- 5. PENYIMPANAN LOKAL INSTAN ----------------------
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
      showToast('Penyimpanan browser hampir penuh. Hubungkan Supabase PostgreSQL agar data aman di cloud.', 'warning');
    }
    if (sbConnected && sbConfig) {
      scheduleSupabaseSync();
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
    if (loginBadge) loginBadge.textContent = mode === 'cloud' ? 'Supabase DB' : 'Siap Login';
    if (fbStatus) {
      fbStatus.textContent = mode === 'cloud'
        ? ('Terhubung ke Supabase PostgreSQL (Opsi B — 6 Tabel Terpisah, Anti-Timpa • Workspace: ' + ((sbConfig && sbConfig.workspaceId) || 'main') + ').')
        : 'Mode Penyimpanan Lokal aktif. Klik tombol di kanan untuk menghubungkan database Supabase PostgreSQL (6 tabel terpisah anti-timpa).';
    }
  }

  // ---------------------- 6. MESIN SUPABASE POSTGRESQL (OPSI B — 6 TABEL TERPISAH) ----------------------
  function readSavedSupabaseConfig() {
    try {
      if (window.__supabase_config) {
        const w = typeof window.__supabase_config === 'string'
          ? JSON.parse(window.__supabase_config)
          : window.__supabase_config;
        if (w && w.url && w.anonKey) {
          return {
            url: normalizeSupabaseBaseUrl(w.url),
            anonKey: String(w.anonKey).trim(),
            workspaceId: String(w.workspaceId || 'main').trim() || 'main'
          };
        }
      }
      const raw = localStorage.getItem(SUPABASE_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.url && parsed.anonKey) {
          return {
            url: normalizeSupabaseBaseUrl(parsed.url),
            anonKey: String(parsed.anonKey).trim(),
            workspaceId: String(parsed.workspaceId || 'main').trim() || 'main'
          };
        }
      }
      if (DEFAULT_SUPABASE_CONFIG.url && DEFAULT_SUPABASE_CONFIG.anonKey) {
        return {
          url: normalizeSupabaseBaseUrl(DEFAULT_SUPABASE_CONFIG.url),
          anonKey: String(DEFAULT_SUPABASE_CONFIG.anonKey).trim(),
          workspaceId: String(DEFAULT_SUPABASE_CONFIG.workspaceId || 'main').trim() || 'main'
        };
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function normalizeSupabaseBaseUrl(rawUrl) {
    return String(rawUrl || '')
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/rest\/v1(?:\/.*)?$/i, '')
      .replace(/\/+$/, '');
  }

  function fastHashStr(str) {
    const s = String(str || '');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36) + '_' + s.length;
  }

  function buildSupabaseHeaders(cfg, extraHeaders) {
    return Object.assign({
      apikey: cfg.anonKey,
      Authorization: 'Bearer ' + cfg.anonKey,
      'Content-Type': 'application/json'
    }, extraHeaders || {});
  }

  async function sbFetch(cfg, table, queryString, opts) {
    const o = opts || {};
    const baseUrl = normalizeSupabaseBaseUrl(cfg && cfg.url);
    const cleanTable = String(table || '').replace(/[^a-zA-Z0-9_]/g, '');
    const cleanQuery = String(queryString || '').replace(/^\?+/, '');
    const url = baseUrl + '/rest/v1/' + cleanTable + (cleanQuery ? ('?' + cleanQuery) : '');
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(function () { try { controller.abort(); } catch (_) {} }, o.timeoutMs || 18000) : null;

    try {
      const res = await fetch(url, {
        method: o.method || 'GET',
        headers: buildSupabaseHeaders(cfg, o.headers),
        body: o.body != null ? JSON.stringify(o.body) : undefined,
        signal: controller ? controller.signal : undefined
      });
      const txt = await res.text();
      let data = null;
      if (txt) {
        try { data = JSON.parse(txt); } catch (_) { data = txt; }
      }
      if (!res.ok) {
        const msg = (data && (data.message || data.hint || data.details || data.error))
          ? (data.message + (data.hint ? (' — ' + data.hint) : ''))
          : ('HTTP ' + res.status);
        const err = new Error(table + ': ' + msg);
        err.httpStatus = res.status;
        throw err;
      }
      return data;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Konverter objek lokal <-> baris tabel PostgreSQL
  function toSettingsRow(wsId) {
    return {
      id: wsId,
      school: state.DB.school || {},
      regulation: state.DB.regulation || {},
      calendar: state.DB.calendar || {},
      shared_ai_policy: state.DB.sharedAiPolicy || {},
      updated_at: Date.now()
    };
  }

  function toTeacherRow(t, wsId) {
    return {
      id: String(t.id),
      workspace_id: wsId,
      username: String(t.username || ''),
      password: String(t.password || ''),
      role: String(t.role || 'guru'),
      name: String(t.name || ''),
      nip: String(t.nip || ''),
      mapel: String(t.mapel || ''),
      jenjang: String(t.jenjang || 'SMP'),
      kelas: String(t.kelas || ''),
      fase: String(t.fase || 'D'),
      ai_config: t.aiConfig || {},
      api_keys: Array.isArray(t.apiKeys) ? t.apiKeys : [],
      updated_at: Date.now()
    };
  }

  function fromTeacherRow(r) {
    return {
      id: r.id,
      username: r.username,
      password: r.password,
      role: r.role || 'guru',
      name: r.name,
      nip: r.nip || '',
      mapel: r.mapel || '',
      jenjang: r.jenjang || 'SMP',
      kelas: r.kelas || '',
      fase: r.fase || 'D',
      aiConfig: r.ai_config || CONST.createDefaultAiConfig(),
      apiKeys: Array.isArray(r.api_keys) ? r.api_keys : []
    };
  }

  function toStudentRow(s, wsId) {
    return {
      id: String(s.id),
      workspace_id: wsId,
      nis: String(s.nis || ''),
      name: String(s.name || ''),
      gender: String(s.gender || 'L'),
      rombel: String(s.rombel || 'Umum'),
      notes: String(s.notes || ''),
      updated_at: Date.now()
    };
  }

  function fromStudentRow(r) {
    return {
      id: r.id,
      nis: r.nis || '',
      name: r.name,
      gender: r.gender || 'L',
      rombel: r.rombel || 'Umum',
      notes: r.notes || ''
    };
  }

  function toDocumentRow(d, wsId) {
    return {
      id: String(d.id),
      workspace_id: wsId,
      stage_id: String(d.stageId || ''),
      stage_short: String(d.stageShort || ''),
      stage_title: String(d.stageTitle || ''),
      mapel: String(d.mapel || ''),
      jenjang: String(d.jenjang || 'SMP'),
      kelas: String(d.kelas || ''),
      fase: String(d.fase || 'D'),
      teacher_id: String(d.teacherId || ''),
      teacher_name: String(d.teacherName || ''),
      content: String(d.content || ''),
      updated_at: Number(d.updatedAt) || Date.now()
    };
  }

  function fromDocumentRow(r) {
    return {
      id: r.id,
      stageId: r.stage_id,
      stageShort: r.stage_short || '',
      stageTitle: r.stage_title || '',
      mapel: r.mapel || '',
      jenjang: r.jenjang || 'SMP',
      kelas: r.kelas || '',
      fase: r.fase || 'D',
      teacherId: r.teacher_id || '',
      teacherName: r.teacher_name || '',
      content: r.content || '',
      updatedAt: Number(r.updated_at) || Date.now()
    };
  }

  function toSharedKeyRow(k, wsId) {
    return {
      id: String(k.id),
      workspace_id: wsId,
      label: String(k.label || ''),
      provider: String(k.provider || 'gemini'),
      api_key: String(k.key || ''),
      model: String(k.model || ''),
      base_url: String(k.baseUrl || ''),
      endpoint_type: String(k.endpointType || 'aistudio'),
      enabled: k.enabled !== false,
      added_by: String(k.addedBy || ''),
      status: String(k.status || 'untested'),
      last_error: String(k.lastError || ''),
      hits: Number(k.hits) || 0,
      updated_at: Date.now()
    };
  }

  function fromSharedKeyRow(r) {
    return {
      id: r.id,
      label: r.label || '',
      provider: r.provider || 'gemini',
      key: r.api_key || '',
      model: r.model || '',
      baseUrl: r.base_url || '',
      endpointType: r.endpoint_type || 'aistudio',
      scope: 'shared',
      enabled: r.enabled !== false,
      addedBy: r.added_by || '',
      status: r.status || 'untested',
      lastError: r.last_error || '',
      hits: Number(r.hits) || 0
    };
  }

  function toUsageRow(teacherId, entry, wsId) {
    return {
      teacher_id: String(teacherId),
      workspace_id: wsId,
      usage_date: String((entry && entry.date) || getTodayDateKey()),
      count: Number(entry && entry.count) || 0,
      total_hits: Number(entry && entry.totalHits) || 0,
      last_used_at: (entry && entry.lastUsedAt) ? Number(entry.lastUsedAt) : null
    };
  }

  function rowFingerprint(obj) {
    const clone = Object.assign({}, obj);
    delete clone.updated_at;
    return fastHashStr(JSON.stringify(clone));
  }

  function captureCurrentSnapshot(wsId) {
    const snap = {
      settingsHash: rowFingerprint(toSettingsRow(wsId)),
      teachers: new Map(),
      students: new Map(),
      documents: new Map(),
      sharedKeys: new Map(),
      usageLogs: new Map()
    };
    (state.DB.teachers || []).forEach(function (t) {
      snap.teachers.set(String(t.id), rowFingerprint(toTeacherRow(t, wsId)));
    });
    (state.DB.students || []).forEach(function (s) {
      snap.students.set(String(s.id), rowFingerprint(toStudentRow(s, wsId)));
    });
    (state.DB.documents || []).forEach(function (d) {
      snap.documents.set(String(d.id), rowFingerprint(toDocumentRow(d, wsId)));
    });
    (state.DB.sharedApiKeys || []).forEach(function (k) {
      snap.sharedKeys.set(String(k.id), rowFingerprint(toSharedKeyRow(k, wsId)));
    });
    Object.keys(state.DB.sharedUsageLog || {}).forEach(function (tid) {
      snap.usageLogs.set(String(tid), rowFingerprint(toUsageRow(tid, state.DB.sharedUsageLog[tid], wsId)));
    });
    lastSyncedSnap = snap;
  }

  async function sbUpsertChunks(cfg, table, rows, onConflictCol) {
    if (!rows || !rows.length) return;
    const chunkSize = 40;
    const query = onConflictCol ? ('on_conflict=' + encodeURIComponent(onConflictCol)) : '';
    for (let i = 0; i < rows.length; i += chunkSize) {
      const slice = rows.slice(i, i + chunkSize);
      await sbFetch(cfg, table, query, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: slice
      });
    }
  }

  async function sbDeleteIds(cfg, table, idCol, ids, wsId) {
    if (!ids || !ids.length) return;
    const chunkSize = 40;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const slice = ids.slice(i, i + chunkSize);
      const inList = slice.map(function (id) {
        return '"' + String(id).replace(/[^a-zA-Z0-9_\-]/g, '') + '"';
      }).join(',');
      let q = String(idCol || 'id').replace(/[^a-zA-Z0-9_]/g, '') + '=in.(' + inList + ')';
      if (wsId) q += '&workspace_id=eq.' + encodeURIComponent(String(wsId).replace(/[^a-zA-Z0-9_\-]/g, ''));
      await sbFetch(cfg, table, q, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
    }
  }

  /**
   * Menarik data dari 6 tabel terpisah PostgreSQL Supabase dan menyinkronkannya ke memori lokal.
   * Jika tabel cloud masih kosong (koneksi pertama kali), otomatis mengunggah data lokal awal.
   */
  async function pullDBFromSupabase(cfgOverride) {
    const cfg = cfgOverride || sbConfig;
    if (!cfg || !cfg.url || !cfg.anonKey) return false;
    const wsId = String(cfg.workspaceId || 'main').replace(/[^a-zA-Z0-9_\-]/g, '') || 'main';
    const eqWs = 'workspace_id=eq.' + encodeURIComponent(wsId);

    const results = await Promise.all([
      sbFetch(cfg, 'ag_workspace_settings', 'id=eq.' + encodeURIComponent(wsId) + '&select=*'),
      sbFetch(cfg, 'ag_teachers', eqWs + '&select=*'),
      sbFetch(cfg, 'ag_students', eqWs + '&select=*'),
      sbFetch(cfg, 'ag_documents', eqWs + '&select=*&order=updated_at.desc'),
      sbFetch(cfg, 'ag_shared_api_keys', eqWs + '&select=*'),
      sbFetch(cfg, 'ag_shared_usage_logs', eqWs + '&select=*')
    ]);

    const settingsRows = Array.isArray(results[0]) ? results[0] : [];
    const teacherRows = Array.isArray(results[1]) ? results[1] : [];
    const studentRows = Array.isArray(results[2]) ? results[2] : [];
    const docRows = Array.isArray(results[3]) ? results[3] : [];
    const sharedKeyRows = Array.isArray(results[4]) ? results[4] : [];
    const usageRows = Array.isArray(results[5]) ? results[5] : [];

    const cloudIsEmpty = !settingsRows.length && !teacherRows.length && !docRows.length && !studentRows.length;

    if (cloudIsEmpty) {
      // Koneksi perdana: unggah seluruh data lokal saat ini ke 6 tabel Supabase
      await pushFullDBToSupabase(cfg);
      captureCurrentSnapshot(wsId);
      return true;
    }

    const def = CONST.createDefaultDB();
    const sRow = settingsRows[0] || null;
    const usageMap = {};
    usageRows.forEach(function (u) {
      usageMap[u.teacher_id] = {
        date: u.usage_date || getTodayDateKey(),
        count: Number(u.count) || 0,
        totalHits: Number(u.total_hits) || 0,
        lastUsedAt: u.last_used_at ? Number(u.last_used_at) : null
      };
    });

    state.DB = {
      school: Object.assign({}, def.school, (sRow && sRow.school) || state.DB.school || {}),
      regulation: Object.assign({}, def.regulation, (sRow && sRow.regulation) || state.DB.regulation || {}),
      calendar: Object.assign({}, def.calendar, (sRow && sRow.calendar) || state.DB.calendar || {}),
      teachers: teacherRows.length ? teacherRows.map(fromTeacherRow) : state.DB.teachers,
      students: studentRows.map(fromStudentRow),
      documents: docRows.map(fromDocumentRow),
      sharedApiKeys: sharedKeyRows.map(fromSharedKeyRow),
      sharedAiPolicy: Object.assign({}, def.sharedAiPolicy, (sRow && sRow.shared_ai_policy) || state.DB.sharedAiPolicy || {}),
      sharedUsageLog: usageMap
    };

    ensureDefaultAccountsExist();
    try { localStorage.setItem(CONST.STORAGE_KEYS.DATA, JSON.stringify(state.DB)); } catch (_) {}
    captureCurrentSnapshot(wsId);

    if (state.currentUser) {
      const refreshed = state.DB.teachers.find(function (t) { return t.id === state.currentUser.id; });
      if (refreshed) state.currentUser = refreshed;
      if (AG.master && typeof AG.master.syncAllUI === 'function') {
        AG.master.syncAllUI();
      }
    }
    return true;
  }

  /**
   * Unggah penuh seluruh 6 tabel saat inisialisasi pertama kali.
   */
  async function pushFullDBToSupabase(cfg) {
    const wsId = cfg.workspaceId || 'main';
    await sbUpsertChunks(cfg, 'ag_workspace_settings', [toSettingsRow(wsId)], 'id');
    await sbUpsertChunks(cfg, 'ag_teachers', (state.DB.teachers || []).map(function (t) { return toTeacherRow(t, wsId); }), 'id');
    await sbUpsertChunks(cfg, 'ag_students', (state.DB.students || []).map(function (s) { return toStudentRow(s, wsId); }), 'id');
    await sbUpsertChunks(cfg, 'ag_documents', (state.DB.documents || []).map(function (d) { return toDocumentRow(d, wsId); }), 'id');
    await sbUpsertChunks(cfg, 'ag_shared_api_keys', (state.DB.sharedApiKeys || []).map(function (k) { return toSharedKeyRow(k, wsId); }), 'id');
    const usageArr = Object.keys(state.DB.sharedUsageLog || {}).map(function (tid) {
      return toUsageRow(tid, state.DB.sharedUsageLog[tid], wsId);
    });
    await sbUpsertChunks(cfg, 'ag_shared_usage_logs', usageArr, 'teacher_id');
  }

  /**
   * Sinkronisasi Cerdas Berbasis Perbedaan (Diff-Sync Anti-Timpa Data):
   * - Hanya meng-UPSERT baris yang benar-benar baru atau berubah.
   * - Hanya men-DELETE baris yang dihapus dari sesi aktif ini.
   * - Dokumen guru lain & akun guru lain tidak pernah tertimpa!
   */
  async function pushDBToSupabase() {
    if (!sbConnected || !sbConfig) return;
    if (sbSyncInProgress) {
      sbSyncQueued = true;
      return;
    }

    sbSyncInProgress = true;
    const cfg = sbConfig;
    const wsId = cfg.workspaceId || 'main';
    const isAdmin = Boolean(!state.currentUser || state.currentUser.role === 'admin');
    const myTeacherId = state.currentUser ? String(state.currentUser.id) : '';

    try {
      // 1. Pengaturan Sekolah / Regulasi / Kalender / Kebijakan AI
      const settingsRow = toSettingsRow(wsId);
      const settingsHash = rowFingerprint(settingsRow);
      if (settingsHash !== lastSyncedSnap.settingsHash) {
        await sbUpsertChunks(cfg, 'ag_workspace_settings', [settingsRow], 'id');
        lastSyncedSnap.settingsHash = settingsHash;
      }

      // 2. Guru (Admin: semua guru; Guru biasa: hanya baris dirinya sendiri)
      const teacherUpserts = [];
      const curTeacherIds = new Set();
      (state.DB.teachers || []).forEach(function (t) {
        const id = String(t.id);
        curTeacherIds.add(id);
        if (!isAdmin && myTeacherId && id !== myTeacherId) return;
        const row = toTeacherRow(t, wsId);
        const h = rowFingerprint(row);
        if (lastSyncedSnap.teachers.get(id) !== h) {
          teacherUpserts.push({ id: id, hash: h, row: row });
        }
      });
      if (teacherUpserts.length) {
        await sbUpsertChunks(cfg, 'ag_teachers', teacherUpserts.map(function (x) { return x.row; }), 'id');
        teacherUpserts.forEach(function (x) { lastSyncedSnap.teachers.set(x.id, x.hash); });
      }
      if (isAdmin) {
        const deletedTeacherIds = [];
        lastSyncedSnap.teachers.forEach(function (_h, id) {
          if (!curTeacherIds.has(id)) deletedTeacherIds.push(id);
        });
        if (deletedTeacherIds.length) {
          await sbDeleteIds(cfg, 'ag_teachers', 'id', deletedTeacherIds, wsId);
          deletedTeacherIds.forEach(function (id) { lastSyncedSnap.teachers.delete(id); });
        }
      }

      // 3. Murid (Diff per baris murid)
      const studentUpserts = [];
      const curStudentIds = new Set();
      (state.DB.students || []).forEach(function (s) {
        const id = String(s.id);
        curStudentIds.add(id);
        const row = toStudentRow(s, wsId);
        const h = rowFingerprint(row);
        if (lastSyncedSnap.students.get(id) !== h) {
          studentUpserts.push({ id: id, hash: h, row: row });
        }
      });
      if (studentUpserts.length) {
        await sbUpsertChunks(cfg, 'ag_students', studentUpserts.map(function (x) { return x.row; }), 'id');
        studentUpserts.forEach(function (x) { lastSyncedSnap.students.set(x.id, x.hash); });
      }
      const deletedStudentIds = [];
      lastSyncedSnap.students.forEach(function (_h, id) {
        if (!curStudentIds.has(id)) deletedStudentIds.push(id);
      });
      if (deletedStudentIds.length) {
        await sbDeleteIds(cfg, 'ag_students', 'id', deletedStudentIds, wsId);
        deletedStudentIds.forEach(function (id) { lastSyncedSnap.students.delete(id); });
      }

      // 4. Dokumen 9 Tahap (1 baris per dokumen — aman serentak antar guru!)
      const docUpserts = [];
      const curDocIds = new Set();
      (state.DB.documents || []).forEach(function (d) {
        const id = String(d.id);
        curDocIds.add(id);
        const row = toDocumentRow(d, wsId);
        const h = rowFingerprint(row);
        if (lastSyncedSnap.documents.get(id) !== h) {
          docUpserts.push({ id: id, hash: h, row: row });
        }
      });
      if (docUpserts.length) {
        await sbUpsertChunks(cfg, 'ag_documents', docUpserts.map(function (x) { return x.row; }), 'id');
        docUpserts.forEach(function (x) { lastSyncedSnap.documents.set(x.id, x.hash); });
      }
      const deletedDocIds = [];
      lastSyncedSnap.documents.forEach(function (_h, id) {
        if (!curDocIds.has(id)) deletedDocIds.push(id);
      });
      if (deletedDocIds.length) {
        await sbDeleteIds(cfg, 'ag_documents', 'id', deletedDocIds, wsId);
        deletedDocIds.forEach(function (id) { lastSyncedSnap.documents.delete(id); });
      }

      // 5. Pool API Key Bersama Sekolah
      const sharedUpserts = [];
      const curSharedIds = new Set();
      (state.DB.sharedApiKeys || []).forEach(function (k) {
        const id = String(k.id);
        curSharedIds.add(id);
        const row = toSharedKeyRow(k, wsId);
        const h = rowFingerprint(row);
        if (lastSyncedSnap.sharedKeys.get(id) !== h) {
          sharedUpserts.push({ id: id, hash: h, row: row });
        }
      });
      if (sharedUpserts.length) {
        await sbUpsertChunks(cfg, 'ag_shared_api_keys', sharedUpserts.map(function (x) { return x.row; }), 'id');
        sharedUpserts.forEach(function (x) { lastSyncedSnap.sharedKeys.set(x.id, x.hash); });
      }
      if (isAdmin) {
        const deletedSharedIds = [];
        lastSyncedSnap.sharedKeys.forEach(function (_h, id) {
          if (!curSharedIds.has(id)) deletedSharedIds.push(id);
        });
        if (deletedSharedIds.length) {
          await sbDeleteIds(cfg, 'ag_shared_api_keys', 'id', deletedSharedIds, wsId);
          deletedSharedIds.forEach(function (id) { lastSyncedSnap.sharedKeys.delete(id); });
        }
      }

      // 6. Log Pemakaian Harian Pool Bersama
      const usageUpserts = [];
      Object.keys(state.DB.sharedUsageLog || {}).forEach(function (tid) {
        const row = toUsageRow(tid, state.DB.sharedUsageLog[tid], wsId);
        const h = rowFingerprint(row);
        if (lastSyncedSnap.usageLogs.get(tid) !== h) {
          usageUpserts.push({ id: tid, hash: h, row: row });
        }
      });
      if (usageUpserts.length) {
        await sbUpsertChunks(cfg, 'ag_shared_usage_logs', usageUpserts.map(function (x) { return x.row; }), 'teacher_id');
        usageUpserts.forEach(function (x) { lastSyncedSnap.usageLogs.set(x.id, x.hash); });
      }
    } catch (err) {
      console.warn('[Supabase Sync] Gagal mengirim perubahan (data tetap aman di lokal):', err);
    } finally {
      sbSyncInProgress = false;
      if (sbSyncQueued) {
        sbSyncQueued = false;
        scheduleSupabaseSync();
      }
    }
  }

  function scheduleSupabaseSync() {
    if (sbSyncTimer) clearTimeout(sbSyncTimer);
    sbSyncTimer = setTimeout(function () {
      sbSyncTimer = null;
      pushDBToSupabase();
    }, 650);
  }

  /**
   * Auto-pull real-time ringan: menarik data terbaru dari Supabase setiap kali guru
   * kembali membuka tab browser (dengan jeda cooldown 20 detik agar hemat kuota).
   */
  function bindAutoPullOnFocus() {
    if (sbAutoPullBound) return;
    sbAutoPullBound = true;

    const maybeAutoPull = function () {
      if (!sbConnected || !sbConfig || sbSyncInProgress || state.isGenerating) return;
      if (Date.now() - sbLastPullAt < 20000) return;
      sbLastPullAt = Date.now();
      pullDBFromSupabase(sbConfig).catch(function (err) {
        console.warn('[Supabase Auto-Pull] Dilewati sementara:', err);
      });
    };

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') maybeAutoPull();
    });
    window.addEventListener('focus', maybeAutoPull);
  }

  async function initSupabaseIfConfigured() {
    const cfg = readSavedSupabaseConfig();
    if (!cfg) {
      sbConfig = null;
      sbConnected = false;
      state.fbConnected = false;
      updateServerBadge('local', 'Local Ready');
      return false;
    }

    sbConfig = cfg;
    try {
      await pullDBFromSupabase(cfg);
      sbLastPullAt = Date.now();
      sbConnected = true;
      state.fbConnected = true;
      bindAutoPullOnFocus();
      updateServerBadge('cloud', 'Supabase DB');
      return true;
    } catch (err) {
      console.warn('[Supabase] Gagal terhubung, fallback ke Mode Lokal:', err);
      sbConnected = false;
      state.fbConnected = false;
      updateServerBadge('local', 'Local Mode');
      return false;
    }
  }

  // ---------------------- 7. MODAL KONFIGURASI SUPABASE POSTGRESQL ----------------------
  function openSupabaseConfigModal() {
    const saved = readSavedSupabaseConfig() || { url: '', anonKey: '', workspaceId: 'main' };
    openModal(
      'Konfigurasi Database Supabase PostgreSQL (Opsi B)',
      '<div class="space-y-3">' +
        '<div class="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 leading-relaxed">' +
          '<strong>Mode Profesional 6 Tabel Terpisah (Anti-Timpa Data):</strong> Data Sekolah, Guru, Murid, Arsip 9 Tahap, dan Pool API Key disimpan di tabel PostgreSQL terpisah agar aman dipakai 1 sekolah serentak.' +
        '</div>' +
        '<div>' +
          '<label class="block text-xs font-semibold text-slate-700 mb-1">Supabase Project URL *</label>' +
          '<input id="sb-url-input" type="url" value="' + escapeHtml(saved.url) + '" placeholder="https://abcdefghijkl.supabase.co" ' +
            'class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" />' +
        '</div>' +
        '<div>' +
          '<label class="block text-xs font-semibold text-slate-700 mb-1">Publishable / Anon Public Key *</label>' +
          '<textarea id="sb-anon-input" rows="3" placeholder="Tempel anon / publishable key dari Project Settings -> API Keys (JANGAN pakai service_role key!)" ' +
            'class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono">' + escapeHtml(saved.anonKey) + '</textarea>' +
        '</div>' +
        '<div>' +
          '<label class="block text-xs font-semibold text-slate-700 mb-1">ID Sekolah / Workspace</label>' +
          '<input id="sb-workspace-input" type="text" value="' + escapeHtml(saved.workspaceId || 'main') + '" placeholder="main" ' +
            'class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" />' +
          '<p class="text-[11px] text-slate-500 mt-1">Biarkan <code>main</code> untuk 1 sekolah. Pastikan Anda sudah menjalankan skrip <code>supabase_schema_opsi_b.sql</code> di SQL Editor Supabase.</p>' +
        '</div>' +
      '</div>',
      (sbConnected
        ? '<button type="button" onclick="syncNowFromSupabase()" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Tarik Data Terbaru</button>'
        : '') +
      '<button type="button" onclick="clearSupabaseConfig()" class="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50">Putuskan Cloud</button>' +
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
      '<button type="button" onclick="saveSupabaseConfig()" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Simpan &amp; Hubungkan</button>'
    );
  }

  async function saveSupabaseConfig() {
    const url = normalizeSupabaseBaseUrl($('sb-url-input') ? $('sb-url-input').value : '');
    const anonKey = ($('sb-anon-input') ? $('sb-anon-input').value : '').trim();
    const workspaceId = (($('sb-workspace-input') ? $('sb-workspace-input').value : '').trim() || 'main')
      .replace(/[^a-zA-Z0-9_\-]/g, '');

    if (!url || !anonKey) {
      showToast('Project URL dan Publishable/Anon Key wajib diisi.', 'error');
      return;
    }
    if (!/^https:\/\/[a-z0-9\-]+\.supabase\.co$/i.test(url) && !/^https?:\/\//i.test(url)) {
      showToast('Format Project URL harus diawali https:// (misal https://xxxx.supabase.co).', 'error');
      return;
    }
    if (/service_role|sb_secret_/i.test(anonKey)) {
      showToast('PERINGATAN: Jangan masukkan service_role / secret key! Gunakan anon / publishable key.', 'error');
      return;
    }

    const testCfg = { url: url, anonKey: anonKey, workspaceId: workspaceId || 'main' };
    showToast('Menguji koneksi & 6 tabel PostgreSQL Supabase...', 'info');

    try {
      // Uji ketersediaan tabel utama sebelum menyimpan
      await sbFetch(testCfg, 'ag_workspace_settings', 'select=id&limit=1');
      localStorage.setItem(SUPABASE_CFG_KEY, JSON.stringify(testCfg));
      sbConfig = testCfg;
      await pullDBFromSupabase(testCfg);
      sbLastPullAt = Date.now();
      sbConnected = true;
      state.fbConnected = true;
      bindAutoPullOnFocus();
      updateServerBadge('cloud', 'Supabase DB');
      closeModal();
      showToast('Berhasil terhubung ke Supabase PostgreSQL (6 tabel terpisah aktif)!', 'success');
    } catch (err) {
      const msg = (err && err.message) ? err.message : String(err);
      if (/does not exist|42P01|Could not find the table/i.test(msg)) {
        showToast('Tabel belum ada! Jalankan dulu skrip supabase_schema_opsi_b.sql di SQL Editor Supabase.', 'error');
      } else if (/401|403|Invalid API key/i.test(msg)) {
        showToast('Anon/Publishable Key ditolak Supabase. Periksa kembali key Anda.', 'error');
      } else {
        showToast('Gagal terhubung ke Supabase: ' + msg, 'error');
      }
    }
  }

  async function syncNowFromSupabase() {
    if (!sbConfig) {
      showToast('Supabase belum terhubung.', 'warning');
      return;
    }
    showToast('Menarik pembaruan data terbaru dari Supabase PostgreSQL...', 'info');
    try {
      await pullDBFromSupabase(sbConfig);
      sbLastPullAt = Date.now();
      closeModal();
      showToast('Data terbaru berhasil disinkronkan dari Supabase!', 'success');
    } catch (err) {
      showToast('Gagal menarik data: ' + ((err && err.message) || err), 'error');
    }
  }

  function clearSupabaseConfig() {
    localStorage.removeItem(SUPABASE_CFG_KEY);
    localStorage.removeItem(CONST.STORAGE_KEYS.FB_CONFIG);
    sbConfig = null;
    sbConnected = false;
    state.fbConnected = false;
    updateServerBadge('local', 'Local Mode');
    closeModal();
    showToast('Koneksi cloud diputus. Mode Penyimpanan Lokal diaktifkan.', 'info');
  }

  // ---------------------- 8. EKSPOR NAMESPACE & KOMPATIBILITAS PENUH ----------------------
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
    // Alias penuh agar js/07-main.js & tombol index.html langsung bekerja tanpa perlu diubah
    initSupabaseIfConfigured: initSupabaseIfConfigured,
    pullDBFromSupabase: pullDBFromSupabase,
    pushDBToSupabase: pushDBToSupabase,
    openSupabaseConfigModal: openSupabaseConfigModal,
    saveSupabaseConfig: saveSupabaseConfig,
    syncNowFromSupabase: syncNowFromSupabase,
    clearSupabaseConfig: clearSupabaseConfig,
    initFirebaseIfConfigured: initSupabaseIfConfigured,
    pushDBToFirebase: pushDBToSupabase,
    openFirebaseConfigModal: openSupabaseConfigModal,
    saveFirebaseConfig: saveSupabaseConfig,
    clearFirebaseConfig: clearSupabaseConfig
  };

  Object.assign(window, {
    closeModal: closeModal,
    runPendingConfirm: runPendingConfirm,
    openSupabaseConfigModal: openSupabaseConfigModal,
    saveSupabaseConfig: saveSupabaseConfig,
    syncNowFromSupabase: syncNowFromSupabase,
    clearSupabaseConfig: clearSupabaseConfig,
    openFirebaseConfigModal: openSupabaseConfigModal,
    saveFirebaseConfig: saveSupabaseConfig,
    clearFirebaseConfig: clearSupabaseConfig
  });
})(window);
