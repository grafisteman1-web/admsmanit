/* ============================================================================
   AdminGuru Pro 2026 — js/04-gemini-engine.js
   Cara A: Classic Script dengan namespace global window.AG (kompatibel AG.gemini)
   Tanggung jawab:
   - Mesin Multi-Provider AI (Opsi A):
       1. Google Gemini (AIza... / AQ.... — AI Studio & Vertex Express)
       2. OpenAI / ChatGPT (sk-... / sk-proj-...) & OpenAI-Compatible
          (OpenRouter sk-or-..., Groq gsk_..., DeepSeek / Mistral / Ollama Custom)
       3. Anthropic Claude (sk-ant-... — direct browser access header)
   - Hybrid API Key Pool (Pool Bersama Sekolah dari Admin + API Key Pribadi Guru):
       • Prioritas Pribadi Dulu / Admin Dulu / Gabung Paralel
       • Penegakan kuota harian per guru (Soft Quota) + reset otomatis ganti hari
       • Panel CRUD & kebijakan khusus Admin; tampilan read-only aman bagi Guru
   - Deteksi otomatis provider dari prefiks API Key + CRUD & Edit Model per Key
   - Real-Time SSE Streaming dengan Dual Watchdog (TTFB + Idle Stall) lintas adapter
   - Klasifikasi error akurat (401/403 Invalid, 402/Billing Saldo Habis, 429 Limit,
     503/529 Server Padat, 400/404 Parameter/Model, 0 Jaringan/CORS + info file://)
   - Uji validitas semua API Key secara paralel lintas vendor + Auto-Discovery /models
   - Penjadwalan Key-Leasing + Cooldown + Round-Robin + Cross-Provider Failover
   ============================================================================ */
(function (window) {
  'use strict';

  const AG = (window.AG = window.AG || {});
  const CONST = AG.CONST;
  const state = AG.state;
  const U = AG.util;
  const S = AG.storage;

  // Penjadwalan runtime multi-key lintas provider (tidak membebani LocalStorage)
  const keyCooldownUntil = new Map();
  const keyInFlight = new Map();
  let saveDebounceTimer = null;
  let hasPendingSave = false;

  /**
   * Menulis perubahan statistik key & kuota ke LocalStorage secara non-blocking
   * (memanfaatkan requestIdleCallback bila tersedia agar tidak mengganggu frame UI).
   */
  function commitDeferredSaveNow() {
    if (!hasPendingSave) return;
    hasPendingSave = false;
    const runCommit = function () {
      S.saveLocalDB();
      syncApiKeyHeaderAndConfig();
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(runCommit, { timeout: 1200 });
    } else {
      setTimeout(runCommit, 0);
    }
  }

  /**
   * Menunda penulisan LocalStorage agar beberapa worker paralel tidak memblokir
   * main thread browser saat memperbarui statistik pemakaian key.
   * Selama state.isGenerating === true, penulisan disk ditahan hingga proses AI tuntas.
   */
  function scheduleDebouncedSave(forceImmediate) {
    hasPendingSave = true;
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
    }

    if (forceImmediate) {
      commitDeferredSaveNow();
      return;
    }

    const waitMs = state.isGenerating ? 1600 : 400;
    saveDebounceTimer = setTimeout(function () {
      saveDebounceTimer = null;
      // Selama AI masih streaming / Auto-Chain berjalan, tunda lagi agar 0% stutter
      if (state.isGenerating) {
        scheduleDebouncedSave(false);
        return;
      }
      commitDeferredSaveNow();
    }, waitMs);
  }

  /**
   * Memaksa penulisan tertunda segera dieksekusi (mis. tepat setelah proses selesai).
   */
  function flushPendingSave() {
    if (!hasPendingSave) return;
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
    }
    commitDeferredSaveNow();
  }

  // ---------------------- 1. SANITASI, DETEKSI PROVIDER & KONFIGURASI ----------------------
  /**
   * Membersihkan API Key dari spasi, tanda kutip, karakter tersembunyi,
   * prefiks "export VAR=", "Label: token", maupun "Bearer ".
   */
  function sanitizeApiKey(raw) {
    if (typeof CONST.cleanRawKeyToken === 'function') {
      return CONST.cleanRawKeyToken(raw);
    }
    let cleaned = String(raw || '').trim();
    cleaned = cleaned.replace(/^export\s+/i, '');
    cleaned = cleaned.replace(/^\d+[.)]\s+/, '');
    if (
      !/^(AIza|AQ\.|sk-|gsk_|xai-|csk-|pplx-|nvapi-|fw_|tgp_v1_)/i.test(cleaned) &&
      /^[A-Za-z0-9_ .\-()]{1,40}\s*[:=]\s*\S/.test(cleaned)
    ) {
      cleaned = cleaned.replace(/^[A-Za-z0-9_ .\-()]{1,40}\s*[:=]\s*/, '');
    }
    cleaned = cleaned.replace(/^Bearer\s+/i, '');
    return cleaned.replace(/[\u200B-\u200D\uFEFF\r\n\t\s"'`,;]/g, '').trim();
  }

  function maskKey(k) {
    const clean = sanitizeApiKey(k);
    if (!clean) return '••••••';
    if (clean.length < 10) return clean.slice(0, 2) + '••••';
    return clean.slice(0, 7) + '••••••' + clean.slice(-4);
  }

  function detectProviderDetails(rawKey) {
    if (typeof CONST.detectProviderDetails === 'function') {
      return CONST.detectProviderDetails(rawKey);
    }
    const clean = sanitizeApiKey(rawKey);
    if (/^sk-ant-/i.test(clean)) return { provider: 'anthropic', confident: true, vendorName: 'Anthropic (Claude)', suggestedBaseUrl: '', suggestedModel: '' };
    if (/^sk-or-/i.test(clean)) return { provider: 'openrouter', confident: true, vendorName: 'OpenRouter', suggestedBaseUrl: '', suggestedModel: '' };
    if (/^gsk_/i.test(clean)) return { provider: 'groq', confident: true, vendorName: 'Groq Cloud', suggestedBaseUrl: '', suggestedModel: '' };
    if (/^(AIza|AQ\.)/.test(clean)) return { provider: 'gemini', confident: true, vendorName: 'Google Gemini', suggestedBaseUrl: '', suggestedModel: '' };
    if (/^sk-/i.test(clean)) return { provider: 'openai', confident: true, vendorName: 'OpenAI (ChatGPT)', suggestedBaseUrl: '', suggestedModel: '' };
    return { provider: null, confident: false, vendorName: '', suggestedBaseUrl: '', suggestedModel: '' };
  }

  function detectProviderFromKey(rawKey) {
    return detectProviderDetails(rawKey).provider;
  }

  function toggleNewKeyVisibility() {
    const inp = U.$('new-key-value');
    const btn = U.$('toggle-new-key-btn');
    if (!inp || !btn) return;
    if (inp.type === 'password') {
      inp.type = 'text';
      btn.textContent = 'Sembunyi';
    } else {
      inp.type = 'password';
      btn.textContent = 'Lihat';
    }
  }

  function getProviderMeta(providerId) {
    if (typeof CONST.getProviderMeta === 'function') {
      return CONST.getProviderMeta(providerId);
    }
    return (CONST.AI_PROVIDERS && CONST.AI_PROVIDERS[providerId]) ||
      (CONST.AI_PROVIDERS && CONST.AI_PROVIDERS.gemini) || {
        id: 'gemini',
        name: 'Google Gemini',
        short: 'Gemini',
        adapter: 'gemini',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        defaultModel: 'gemini-3.5-flash-lite',
        models: [{ id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite' }],
        fallbackModels: ['gemini-3.5-flash-lite']
      };
  }

  function ensureNormalizedKeys(userObj) {
    if (!userObj) return [];
    if (!Array.isArray(userObj.apiKeys)) {
      userObj.apiKeys = [];
      return userObj.apiKeys;
    }
    const fallbackModel = (userObj.aiConfig && userObj.aiConfig.model) || 'gemini-3.5-flash-lite';
    if (typeof CONST.normalizeApiKeyEntry === 'function') {
      let changed = false;
      userObj.apiKeys = userObj.apiKeys
        .filter(function (k) { return k && typeof k === 'object' && String(k.key || '').trim(); })
        .map(function (k, idx) {
          const norm = CONST.normalizeApiKeyEntry(k, idx, fallbackModel);
          norm.scope = 'personal';
          if (norm.provider !== k.provider || norm.model !== k.model || k.scope !== 'personal') changed = true;
          return norm;
        });
      if (changed) scheduleDebouncedSave();
    }
    return userObj.apiKeys;
  }

  function isCurrentUserAdmin() {
    return Boolean(state.currentUser && state.currentUser.role === 'admin');
  }

  /**
   * Mengambil & menormalisasi daftar API Key pada Pool Bersama Sekolah (milik Admin).
   */
  function ensureNormalizedSharedKeys() {
    if (S && typeof S.normalizeSharedPoolInDB === 'function') {
      S.normalizeSharedPoolInDB();
    } else if (!Array.isArray(state.DB.sharedApiKeys)) {
      state.DB.sharedApiKeys = [];
    }
    return state.DB.sharedApiKeys;
  }

  function getSharedPolicy() {
    if (S && typeof S.normalizeSharedPoolInDB === 'function') {
      S.normalizeSharedPoolInDB();
    }
    return (state.DB && state.DB.sharedAiPolicy) ||
      (typeof CONST.createDefaultSharedAiPolicy === 'function'
        ? CONST.createDefaultSharedAiPolicy()
        : { enabled: true, dailyLimitPerTeacher: 0, defaultPriority: 'personal-first', allowTeacherOverridePriority: true });
  }

  function getCurrentQuotaStatus() {
    if (S && typeof S.getTeacherSharedQuotaStatus === 'function') {
      return S.getTeacherSharedQuotaStatus(state.currentUser ? state.currentUser.id : '');
    }
    const policy = getSharedPolicy();
    return {
      teacherId: state.currentUser ? state.currentUser.id : '',
      usedToday: 0,
      totalHits: 0,
      limit: Number(policy.dailyLimitPerTeacher) || 0,
      remaining: Infinity,
      isUnlimited: !(Number(policy.dailyLimitPerTeacher) > 0),
      isAdmin: isCurrentUserAdmin(),
      poolEnabled: policy.enabled !== false,
      isExhausted: false
    };
  }

  function resolveEffectiveKeyPriority(cfg) {
    const policy = getSharedPolicy();
    const valid = ['personal-first', 'shared-first', 'parallel-mix'];
    const defaultPrio = valid.includes(policy.defaultPriority) ? policy.defaultPriority : 'personal-first';
    if (policy.allowTeacherOverridePriority === false && !isCurrentUserAdmin()) {
      return defaultPrio;
    }
    return (cfg && valid.includes(cfg.keyPriority)) ? cfg.keyPriority : defaultPrio;
  }

  /**
   * Menggabungkan API Key Pribadi guru + Pool Bersama Sekolah (Admin) menjadi
   * satu Pool Efektif yang menghormati status aktif & kuota harian per guru.
   * Dipakai bersama oleh 04-gemini-engine, 05-pipeline, dan 06e-visual-math-renderer.
   */
  function getEffectiveKeyPool(opts) {
    const o = opts || {};
    const personalKeys = state.currentUser ? ensureNormalizedKeys(state.currentUser) : [];
    const sharedKeys = ensureNormalizedSharedKeys();
    const policy = getSharedPolicy();
    const quota = getCurrentQuotaStatus();
    const cfg = state.currentUser
      ? Object.assign(CONST.createDefaultAiConfig(), state.currentUser.aiConfig || {})
      : CONST.createDefaultAiConfig();
    const priority = resolveEffectiveKeyPriority(cfg);

    const enabledShared = sharedKeys.filter(function (k) { return k && k.enabled !== false; });
    let sharedBlockedReason = '';
    if (policy.enabled === false) {
      sharedBlockedReason = 'Pool Bersama Sekolah sedang dinonaktifkan oleh Admin.';
    } else if (!quota.isAdmin && quota.isExhausted) {
      sharedBlockedReason = 'Jatah harian Pool Sekolah Anda hari ini sudah habis (' + quota.usedToday + '/' + quota.limit + ' req).';
    }

    const canUseShared = !sharedBlockedReason;
    const personalSigs = new Set(personalKeys.map(function (k) {
      return (k.provider || 'gemini') + '::' + sanitizeApiKey(k.key);
    }));

    // Hindari duplikasi jika guru memasukkan token yang sama persis dengan Pool Admin
    const usableSharedKeys = canUseShared
      ? enabledShared.filter(function (k) {
          const sig = (k.provider || 'gemini') + '::' + sanitizeApiKey(k.key);
          return !personalSigs.has(sig);
        })
      : [];

    let combined = priority === 'shared-first'
      ? usableSharedKeys.concat(personalKeys)
      : personalKeys.concat(usableSharedKeys);

    if (o.onlyUsable) {
      combined = combined.filter(function (k) {
        return k && k.status !== 'invalid' && k.status !== 'quota_empty';
      });
    }

    return {
      keys: combined,
      personalKeys: personalKeys,
      sharedKeys: sharedKeys,
      enabledSharedKeys: enabledShared,
      usableSharedKeys: usableSharedKeys,
      quota: quota,
      policy: policy,
      priority: priority,
      sharedBlockedReason: sharedBlockedReason
    };
  }

  function readCurrentAiConfigFromUI() {
    if (!state.currentUser) return CONST.createDefaultAiConfig();
    const prev = Object.assign(CONST.createDefaultAiConfig(), state.currentUser.aiConfig || {});
    const preferEl = U.$('ai-prefer-provider-select');
    const prioEl = U.$('ai-key-priority-select');
    const modelEl = U.$('ai-model-select');
    const thinkEl = U.$('ai-thinking-select');
    const stratEl = U.$('ai-strategy-select');
    const crossEl = U.$('ai-cross-provider-check');
    const fbEl = U.$('ai-autofallback-check');
    const turboEl = U.$('ai-turbo-check');
    const routeEl = U.$('ai-smart-routing-check');

    state.currentUser.aiConfig = {
      preferProvider: preferEl ? preferEl.value : (prev.preferProvider || 'auto'),
      keyPriority: prioEl ? prioEl.value : (prev.keyPriority || 'personal-first'),
      model: modelEl ? modelEl.value : (prev.model || 'gemini-3.5-flash-lite'),
      thinkingLevel: thinkEl ? thinkEl.value : (prev.thinkingLevel || 'LOW'),
      strategy: stratEl ? stratEl.value : (prev.strategy || 'round-robin'),
      crossProviderFallback: crossEl ? Boolean(crossEl.checked) : (prev.crossProviderFallback !== false),
      autoFallback: fbEl ? Boolean(fbEl.checked) : (prev.autoFallback !== false),
      turboMode: turboEl ? Boolean(turboEl.checked) : (prev.turboMode !== false),
      smartRouting: routeEl ? Boolean(routeEl.checked) : (prev.smartRouting !== false),
      rrIndex: Number(prev.rrIndex) || 0
    };
    return state.currentUser.aiConfig;
  }

  function syncApiKeyHeaderAndConfig() {
    if (!state.currentUser) return;
    const cfg = Object.assign(CONST.createDefaultAiConfig(), state.currentUser.aiConfig || {});
    state.currentUser.aiConfig = cfg;

    const poolInfo = getEffectiveKeyPool();
    const policy = poolInfo.policy;
    const quota = poolInfo.quota;
    const isAdmin = isCurrentUserAdmin();

    U.setVal('ai-prefer-provider-select', cfg.preferProvider || 'auto');
    U.setVal('ai-key-priority-select', poolInfo.priority || 'personal-first');
    if (U.$('ai-key-priority-select')) {
      U.$('ai-key-priority-select').disabled = !isAdmin && policy.allowTeacherOverridePriority === false;
    }
    U.setVal('ai-model-select', cfg.model || 'gemini-3.5-flash-lite');
    U.setVal('ai-thinking-select', cfg.thinkingLevel || 'LOW');
    U.setVal('ai-strategy-select', cfg.strategy || 'round-robin');

    if (U.$('ai-cross-provider-check')) U.$('ai-cross-provider-check').checked = cfg.crossProviderFallback !== false;
    if (U.$('ai-autofallback-check')) U.$('ai-autofallback-check').checked = cfg.autoFallback !== false;
    if (U.$('ai-turbo-check')) U.$('ai-turbo-check').checked = cfg.turboMode !== false;
    if (U.$('ai-smart-routing-check')) U.$('ai-smart-routing-check').checked = cfg.smartRouting !== false;
    if (U.$('quick-turbo-toggle')) U.$('quick-turbo-toggle').checked = cfg.turboMode !== false;

    // Sinkronisasi kontrol kebijakan Pool Bersama (khusus Admin)
    if (U.$('shared-pool-admin-controls')) {
      U.$('shared-pool-admin-controls').classList.toggle('hidden', !isAdmin);
    }
    if (U.$('shared-pool-enabled-check')) U.$('shared-pool-enabled-check').checked = policy.enabled !== false;
    U.setVal('shared-daily-limit-input', Number(policy.dailyLimitPerTeacher) || 0);
    U.setVal('shared-default-priority-select', policy.defaultPriority || 'personal-first');
    if (U.$('shared-allow-override-check')) U.$('shared-allow-override-check').checked = policy.allowTeacherOverridePriority !== false;

    // Banner status kuota Pool Sekolah di Tab 6
    const quotaBanner = U.$('shared-pool-quota-banner');
    if (quotaBanner) {
      const enabledCnt = poolInfo.enabledSharedKeys.length;
      if (policy.enabled === false) {
        quotaBanner.className = 'rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs text-slate-700';
        quotaBanner.innerHTML = '<strong>Pool Bersama Sekolah nonaktif.</strong> Gunakan API Key Pribadi Anda di bawah ini.';
      } else if (enabledCnt === 0) {
        quotaBanner.className = 'rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600';
        quotaBanner.innerHTML = isAdmin
          ? '<strong>Pool Bersama belum diisi.</strong> Tambahkan API Key di bawah agar seluruh guru/tenant otomatis dapat menggunakannya.'
          : '<strong>Pool Bersama dari Admin belum tersedia.</strong> Silakan tambahkan API Key Pribadi Anda di panel bawah.';
      } else if (quota.isAdmin) {
        quotaBanner.className = 'rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-950';
        quotaBanner.innerHTML =
          '<strong>Pool Sekolah Aktif (' + enabledCnt + ' key):</strong> Otomatis tersedia untuk semua guru. ' +
          'Batas per guru: <strong>' + (policy.dailyLimitPerTeacher > 0 ? (policy.dailyLimitPerTeacher + ' req/hari') : 'Tanpa Batas (Bebas Pakai)') + '</strong>.';
      } else if (quota.isExhausted) {
        quotaBanner.className = 'rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900';
        quotaBanner.innerHTML =
          '<strong>Jatah harian Pool Sekolah habis (' + quota.usedToday + '/' + quota.limit + ' req hari ini).</strong> ' +
          'Tambahkan <strong>API Key Pribadi</strong> di bawah agar Anda tetap bisa generate tanpa menunggu besok.';
      } else {
        quotaBanner.className = 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950';
        quotaBanner.innerHTML =
          '<strong>Jatah Pool Sekolah Tersedia (' + enabledCnt + ' key aktif dari Admin):</strong> ' +
          (quota.isUnlimited
            ? 'Pemakaian hari ini <strong>' + quota.usedToday + ' req</strong> (Tanpa Batas). Anda tetap bebas menambah API Key Pribadi di bawah sebagai cadangan.'
            : 'Terpakai hari ini <strong>' + quota.usedToday + ' / ' + quota.limit + ' req</strong> (sisa <strong>' + quota.remaining + '</strong>). Tambahkan API Key Pribadi di bawah agar tidak kehabisan jatah.');
      }
    }

    const effectiveKeys = poolInfo.keys;
    const activeCount = effectiveKeys.filter(function (k) {
      return k.status !== 'invalid' && k.status !== 'quota_empty';
    }).length;
    const vendorShorts = Array.from(new Set(effectiveKeys.map(function (k) {
      return getProviderMeta(k.provider).short;
    })));

    const sidebarLabel = vendorShorts.length > 1
      ? ((cfg.turboMode !== false ? '⚡ ' : '') + vendorShorts.slice(0, 3).join(' + '))
      : ((cfg.turboMode !== false ? '⚡ ' : '') + (cfg.model || 'gemini-3.5-flash-lite'));
    U.setText('sidebar-model-name', sidebarLabel);

    const pCnt = poolInfo.personalKeys.length;
    const sCnt = poolInfo.usableSharedKeys.length;
    let pillText = '0 API Key';
    if (pCnt > 0 && sCnt > 0) {
      pillText = pCnt + ' Pribadi + ' + sCnt + ' Sekolah';
    } else if (sCnt > 0) {
      pillText = sCnt + ' Key Sekolah';
    } else if (pCnt > 0) {
      pillText = pCnt + ' API Key' + (vendorShorts.length > 1 ? (' (' + vendorShorts.length + ' AI)') : '');
    }
    U.setText('header-key-label', pillText);

    const dot = U.$('header-key-dot');
    if (dot) {
      dot.className = 'w-1.5 h-1.5 rounded-full ' + (activeCount > 0 ? 'bg-emerald-500' : 'bg-amber-500');
    }

    // Tampilkan banner peringatan bila dibuka dari file:// dan ada key OpenAI/Claude/OpenRouter/Groq
    const fileWarn = U.$('multi-provider-file-warning');
    if (fileWarn) {
      const isFile = typeof U.isFileProtocol === 'function' ? U.isFileProtocol() : false;
      const hasCorsStrictKey = effectiveKeys.some(function (k) {
        return Boolean(getProviderMeta(k.provider).requiresLiveServer);
      });
      fileWarn.classList.toggle('hidden', !(isFile && hasCorsStrictKey));
    }

    // Lewati render ulang tabel Tab 6 saat sedang generate di tab lain agar main thread ringan
    if (!state.isGenerating || state.currentTab === 'apikeys') {
      renderSharedApiKeysTable();
      renderApiKeysTable();
    }
    if (AG.master && typeof AG.master.updateNavCounters === 'function') {
      AG.master.updateNavCounters();
    }
    U.setText('nav-count-keys', effectiveKeys.length);
  }

  function toggleTurboMode(enabled) {
    if (!state.currentUser) return;
    if (!state.currentUser.aiConfig) readCurrentAiConfigFromUI();
    state.currentUser.aiConfig.turboMode = Boolean(enabled);
    if (U.$('ai-turbo-check')) U.$('ai-turbo-check').checked = Boolean(enabled);
    if (U.$('quick-turbo-toggle')) U.$('quick-turbo-toggle').checked = Boolean(enabled);
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    U.showToast(
      enabled
        ? '⚡ Mode Turbo AKTIF: output padat, kompresi konteks & respon lebih cepat.'
        : 'Mode Standar aktif (penalaran penuh).',
      'info'
    );
  }

  // ---------------------- 2. HELPER UI TAMBAH & EDIT KEY MULTI-PROVIDER ----------------------
  function populateModelSuggestionsForProvider(providerId, selectOrInputId, preferredVal) {
    const el = U.$(selectOrInputId);
    if (!el) return;
    const pMeta = getProviderMeta(providerId);
    const val = preferredVal || pMeta.defaultModel;

    if (el.tagName === 'SELECT') {
      const models = Array.isArray(pMeta.models) ? pMeta.models : [{ id: pMeta.defaultModel, label: pMeta.defaultModel }];
      const hasVal = models.some(function (m) { return m.id === val; });
      const opts = models.map(function (m) {
        return '<option value="' + U.escapeHtml(m.id) + '">' + U.escapeHtml(m.label) + '</option>';
      });
      if (val && !hasVal) {
        opts.unshift('<option value="' + U.escapeHtml(val) + '">' + U.escapeHtml(val) + ' (Custom)</option>');
      }
      el.innerHTML = opts.join('');
      el.value = val;
    } else {
      el.value = val;
      el.placeholder = pMeta.defaultModel;
    }
  }

  /**
   * Dipanggil saat pengguna menempel/mengetik API Key di form Tab 6.
   * Menampilkan hasil deteksi akurat atau peringatan bila prefix tidak dikenali.
   */
  function onNewKeyInputDetect() {
    const rawVal = U.$('new-key-value') ? U.$('new-key-value').value : '';
    const provSel = U.$('new-key-provider');
    const badge = U.$('new-key-detected-badge');
    const urlWrap = U.$('new-key-baseurl-wrap');
    const urlInp = U.$('new-key-baseurl');
    const clean = sanitizeApiKey(rawVal);

    if (!clean) {
      if (badge) badge.classList.add('hidden');
      return;
    }

    const det = detectProviderDetails(clean);
    const isAutoMode = !provSel || provSel.value === 'auto';

    if (det.invalidReason) {
      if (badge) {
        badge.textContent = det.invalidReason;
        badge.className = 'inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold bg-rose-50 text-rose-700 border-rose-300';
        badge.classList.remove('hidden');
      }
      return;
    }

    if (det.confident && det.provider) {
      const pMeta = getProviderMeta(det.provider);
      if (isAutoMode) {
        populateModelSuggestionsForProvider(det.provider, 'new-key-model', det.suggestedModel || pMeta.defaultModel);
        if (urlWrap) urlWrap.classList.toggle('hidden', det.provider !== 'compatible');
        if (urlInp && det.suggestedBaseUrl) {
          urlInp.value = det.suggestedBaseUrl;
        }
      }
      if (badge) {
        const mismatch = !isAutoMode && provSel.value !== det.provider;
        badge.textContent = mismatch
          ? ('Terdeteksi: ' + (det.vendorName || pMeta.short) + ' (berbeda dengan pilihan manual)')
          : ('Terdeteksi: ' + (det.vendorName || pMeta.name));
        badge.className = 'inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ' +
          (mismatch ? 'bg-amber-50 text-amber-800 border-amber-300' : pMeta.badgeClass);
        badge.classList.remove('hidden');
      }
    } else {
      if (badge) {
        badge.textContent = isAutoMode
          ? 'Prefix tidak dikenali — pilih provider manual di kiri'
          : ('Mode Manual: ' + getProviderMeta(provSel.value).short);
        badge.className = 'inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ' +
          (isAutoMode ? 'bg-amber-50 text-amber-800 border-amber-300' : getProviderMeta(provSel.value).badgeClass);
        badge.classList.remove('hidden');
      }
    }
  }

  function onNewKeyProviderChange() {
    const provSel = U.$('new-key-provider');
    const urlWrap = U.$('new-key-baseurl-wrap');
    const urlInp = U.$('new-key-baseurl');
    const keyInp = U.$('new-key-value');
    if (!provSel) return;

    const chosen = provSel.value;
    const det = detectProviderDetails(keyInp ? keyInp.value : '');
    const effectiveProvider = chosen === 'auto'
      ? (det.provider || 'gemini')
      : chosen;
    const pMeta = getProviderMeta(effectiveProvider);

    populateModelSuggestionsForProvider(
      effectiveProvider,
      'new-key-model',
      (chosen === 'auto' && det.suggestedModel) ? det.suggestedModel : pMeta.defaultModel
    );
    if (keyInp) {
      keyInp.placeholder = chosen === 'auto'
        ? 'Tempel API Key (AIza / sk- / sk-ant- / sk-or- / gsk_ / xai-)'
        : (pMeta.keyPlaceholder || 'Tempel API Key...');
    }
    const showBaseUrl = chosen === 'compatible' || (chosen === 'auto' && det.provider === 'compatible');
    if (urlWrap) urlWrap.classList.toggle('hidden', !showBaseUrl);
    if (urlInp && showBaseUrl) {
      if (det.suggestedBaseUrl) urlInp.value = det.suggestedBaseUrl;
      else if (!urlInp.value.trim()) urlInp.value = pMeta.baseUrl || 'https://api.deepseek.com/v1';
    }
    if (keyInp && keyInp.value.trim()) {
      onNewKeyInputDetect();
    }
  }

  // ---------------------- 2B. HELPER FORM & TABEL POOL BERSAMA SEKOLAH (ADMIN) ----------------------
  function toggleSharedKeyVisibility() {
    const inp = U.$('shared-new-key-value');
    const btn = U.$('toggle-shared-key-btn');
    if (!inp || !btn) return;
    if (inp.type === 'password') {
      inp.type = 'text';
      btn.textContent = 'Sembunyi';
    } else {
      inp.type = 'password';
      btn.textContent = 'Lihat';
    }
  }

  function onSharedKeyInputDetect() {
    const rawVal = U.$('shared-new-key-value') ? U.$('shared-new-key-value').value : '';
    const provSel = U.$('shared-new-key-provider');
    const badge = U.$('shared-new-key-detected-badge');
    const urlWrap = U.$('shared-new-key-baseurl-wrap');
    const urlInp = U.$('shared-new-key-baseurl');
    const clean = sanitizeApiKey(rawVal);

    if (!clean) {
      if (badge) badge.classList.add('hidden');
      return;
    }

    const det = detectProviderDetails(clean);
    const isAutoMode = !provSel || provSel.value === 'auto';

    if (det.invalidReason) {
      if (badge) {
        badge.textContent = det.invalidReason;
        badge.className = 'inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold bg-rose-50 text-rose-700 border-rose-300';
        badge.classList.remove('hidden');
      }
      return;
    }

    if (det.confident && det.provider) {
      const pMeta = getProviderMeta(det.provider);
      if (isAutoMode) {
        populateModelSuggestionsForProvider(det.provider, 'shared-new-key-model', det.suggestedModel || pMeta.defaultModel);
        if (urlWrap) urlWrap.classList.toggle('hidden', det.provider !== 'compatible');
        if (urlInp && det.suggestedBaseUrl) urlInp.value = det.suggestedBaseUrl;
      }
      if (badge) {
        const mismatch = !isAutoMode && provSel.value !== det.provider;
        badge.textContent = mismatch
          ? ('Terdeteksi: ' + (det.vendorName || pMeta.short) + ' (berbeda dengan pilihan manual)')
          : ('Terdeteksi: ' + (det.vendorName || pMeta.name));
        badge.className = 'inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ' +
          (mismatch ? 'bg-amber-50 text-amber-800 border-amber-300' : pMeta.badgeClass);
        badge.classList.remove('hidden');
      }
    } else if (badge) {
      badge.textContent = isAutoMode
        ? 'Prefix tidak dikenali — pilih provider manual'
        : ('Mode Manual: ' + getProviderMeta(provSel.value).short);
      badge.className = 'inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ' +
        (isAutoMode ? 'bg-amber-50 text-amber-800 border-amber-300' : getProviderMeta(provSel.value).badgeClass);
      badge.classList.remove('hidden');
    }
  }

  function onSharedKeyProviderChange() {
    const provSel = U.$('shared-new-key-provider');
    const urlWrap = U.$('shared-new-key-baseurl-wrap');
    const urlInp = U.$('shared-new-key-baseurl');
    const keyInp = U.$('shared-new-key-value');
    if (!provSel) return;

    const chosen = provSel.value;
    const det = detectProviderDetails(keyInp ? keyInp.value : '');
    const effectiveProvider = chosen === 'auto' ? (det.provider || 'gemini') : chosen;
    const pMeta = getProviderMeta(effectiveProvider);

    populateModelSuggestionsForProvider(
      effectiveProvider,
      'shared-new-key-model',
      (chosen === 'auto' && det.suggestedModel) ? det.suggestedModel : pMeta.defaultModel
    );
    if (keyInp) {
      keyInp.placeholder = chosen === 'auto'
        ? 'Tempel API Key Sekolah (AIza / sk- / sk-ant- / sk-or- / gsk_)'
        : (pMeta.keyPlaceholder || 'Tempel API Key...');
    }
    const showBaseUrl = chosen === 'compatible' || (chosen === 'auto' && det.provider === 'compatible');
    if (urlWrap) urlWrap.classList.toggle('hidden', !showBaseUrl);
    if (urlInp && showBaseUrl) {
      if (det.suggestedBaseUrl) urlInp.value = det.suggestedBaseUrl;
      else if (!urlInp.value.trim()) urlInp.value = pMeta.baseUrl || 'https://api.deepseek.com/v1';
    }
    if (keyInp && keyInp.value.trim()) onSharedKeyInputDetect();
  }

  function getStatusBadgeMeta(status) {
    const badgeMap = {
      active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      testing: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      overloaded: 'bg-amber-50 text-amber-800 border-amber-200',
      ratelimit: 'bg-orange-50 text-orange-800 border-orange-200',
      quota_empty: 'bg-rose-100 text-rose-800 border-rose-300',
      param_error: 'bg-sky-50 text-sky-800 border-sky-200',
      network_error: 'bg-purple-50 text-purple-800 border-purple-200',
      invalid: 'bg-rose-50 text-rose-700 border-rose-200',
      untested: 'bg-slate-100 text-slate-600 border-slate-200'
    };
    const labelMap = {
      active: 'Aktif',
      testing: 'Menguji...',
      overloaded: 'Server Padat (503/529)',
      ratelimit: 'Limit Kuota (429)',
      quota_empty: 'Saldo / Kredit Habis',
      param_error: 'Error Model/Param',
      network_error: 'Koneksi / CORS',
      invalid: 'Key Invalid (401/403)',
      untested: 'Belum Diuji'
    };
    const st = status || 'untested';
    return {
      cls: badgeMap[st] || badgeMap.untested,
      label: labelMap[st] || st
    };
  }

  /**
   * Merender tabel Pool API Key Bersama Sekolah:
   * - Admin: kontrol penuh (Aktif/Nonaktif, Ganti Model, Uji, Edit, Hapus).
   * - Guru / Tenant: tampilan hanya-baca (read-only) tanpa menampilkan potongan token Admin.
   */
  function renderSharedApiKeysTable() {
    const tbody = U.$('shared-apikeys-tbody');
    if (!tbody || !state.currentUser) return;
    const isAdmin = isCurrentUserAdmin();
    const sharedKeys = ensureNormalizedSharedKeys();

    if (!sharedKeys.length) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="py-6 text-center text-slate-400">' +
        (isAdmin
          ? 'Belum ada API Key di Pool Bersama Sekolah. Tambahkan key di atas agar semua guru/tenant bisa langsung men-generate perangkat ajar.'
          : 'Admin belum menambahkan API Key Bersama Sekolah. Anda tetap dapat menggunakan API Key Pribadi di bawah ini.') +
        '</td></tr>';
      return;
    }

    tbody.innerHTML = sharedKeys.map(function (k, idx) {
      const pMeta = getProviderMeta(k.provider);
      const stMeta = getStatusBadgeMeta(k.status);
      const isEnabled = k.enabled !== false;
      const curModel = k.model || pMeta.defaultModel;
      const subEndpoint = k.provider === 'gemini'
        ? (k.endpointType === 'vertex' ? 'Vertex Express' : 'AI Studio')
        : (k.baseUrl ? k.baseUrl.replace(/^https?:\/\//i, '').slice(0, 32) : pMeta.baseUrl.replace(/^https?:\/\//i, ''));

      let modelCellHtml = '';
      if (isAdmin) {
        const modelOptions = (pMeta.models || []).slice();
        if (!modelOptions.some(function (m) { return m.id === curModel; })) {
          modelOptions.unshift({ id: curModel, label: curModel + ' (Custom)' });
        }
        modelCellHtml =
          '<select onchange="updateSharedApiKeyModel(\'' + k.id + '\', this.value)" ' +
          'class="max-w-[185px] px-1.5 py-1 text-[11px] font-mono rounded border border-slate-300 bg-white text-slate-800">' +
          modelOptions.map(function (m) {
            return '<option value="' + U.escapeHtml(m.id) + '" ' + (m.id === curModel ? 'selected' : '') + '>' + U.escapeHtml(m.id) + '</option>';
          }).join('') +
          '</select>' +
          '<div class="text-[10px] font-mono text-slate-400 mt-0.5 truncate max-w-[185px]" title="' + U.escapeHtml(subEndpoint) + '">' + U.escapeHtml(subEndpoint) + '</div>';
      } else {
        modelCellHtml =
          '<div class="font-mono text-[11px] font-semibold text-slate-700">' + U.escapeHtml(curModel) + '</div>' +
          '<div class="text-[10px] text-slate-400">Dikelola Admin</div>';
      }

      const tokenCellHtml = isAdmin
        ? '<span class="font-mono text-slate-700">' + U.escapeHtml(maskKey(k.key)) + '</span>'
        : '<span class="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-mono">Terkunci (Milik Sekolah)</span>';

      const actionCellHtml = isAdmin
        ? '<button type="button" onclick="toggleSharedApiKeyEnabled(\'' + k.id + '\')" class="' + (isEnabled ? 'text-amber-700 hover:text-amber-900' : 'text-emerald-700 hover:text-emerald-900') + ' font-semibold mr-2">' + (isEnabled ? 'Nonaktifkan' : 'Aktifkan') + '</button>' +
          '<button type="button" onclick="testSingleSharedApiKey(\'' + k.id + '\')" class="text-indigo-600 hover:text-indigo-800 font-semibold mr-2">Uji</button>' +
          '<button type="button" onclick="openEditApiKeyModal(\'' + k.id + '\', \'shared\')" class="text-slate-600 hover:text-slate-900 font-medium mr-2">Edit</button>' +
          '<button type="button" onclick="deleteSharedApiKey(\'' + k.id + '\')" class="text-rose-600 hover:text-rose-800 font-medium">Hapus</button>'
        : '<span class="inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ' +
            (isEnabled ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200') + '">' +
            (isEnabled ? 'Siap Dipakai' : 'Dijeda Admin') + '</span>';

      return '<tr class="hover:bg-slate-50 ' + (!isEnabled ? 'opacity-60' : '') + '">' +
        '<td class="py-2.5 px-3">' +
          '<div class="font-semibold text-slate-800">' + U.escapeHtml(k.label || ('Sekolah ' + pMeta.short + ' #' + (idx + 1))) + '</div>' +
          '<div class="flex flex-wrap items-center gap-1 mt-1">' +
            '<span class="inline-flex px-1.5 py-0.5 rounded border text-[10px] font-semibold ' + pMeta.badgeClass + '">' + U.escapeHtml(pMeta.short) + '</span>' +
            '<span class="inline-flex px-1.5 py-0.5 rounded border text-[10px] font-semibold bg-indigo-50 text-indigo-700 border-indigo-200">Pool Sekolah</span>' +
          '</div>' +
        '</td>' +
        '<td class="py-2.5 px-3">' + tokenCellHtml + '</td>' +
        '<td class="py-2.5 px-3">' + modelCellHtml + '</td>' +
        '<td class="py-2.5 px-3">' +
          '<span class="inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ' + stMeta.cls + '">' + stMeta.label + '</span>' +
          (k.lastError && isAdmin
            ? '<div class="text-[10px] text-slate-500 mt-1 max-w-xs break-words">' + U.escapeHtml(k.lastError) + '</div>'
            : '') +
        '</td>' +
        '<td class="py-2.5 px-3 font-mono text-slate-600">' + (k.hits || 0) + ' req</td>' +
        '<td class="py-2.5 px-3 text-right whitespace-nowrap">' + actionCellHtml + '</td>' +
      '</tr>';
    }).join('');
  }

  function renderApiKeysTable() {
    const tbody = U.$('apikeys-tbody');
    if (!tbody || !state.currentUser) return;
    const keys = ensureNormalizedKeys(state.currentUser);
    const sharedAvail = getEffectiveKeyPool().usableSharedKeys.length;

    if (!keys.length) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="py-7 text-center text-slate-400">' +
        (sharedAvail > 0
          ? 'Belum ada API Key Pribadi. Saat ini Anda otomatis menggunakan <strong>' + sharedAvail + ' key dari Pool Bersama Sekolah</strong> — tambahkan API Key pribadi di atas bila ingin kuota sendiri tanpa batas.'
          : 'Belum ada API Key Pribadi. Tambahkan API Key <strong>Gemini</strong>, <strong>ChatGPT (OpenAI)</strong>, <strong>Claude (Anthropic)</strong>, <strong>OpenRouter</strong>, atau <strong>Groq</strong> di atas.') +
        '</td></tr>';
      return;
    }

    tbody.innerHTML = keys.map(function (k, idx) {
      const stMeta = getStatusBadgeMeta(k.status);
      const pMeta = getProviderMeta(k.provider);
      const modelOptions = (pMeta.models || []).slice();
      const curModel = k.model || pMeta.defaultModel;
      if (!modelOptions.some(function (m) { return m.id === curModel; })) {
        modelOptions.unshift({ id: curModel, label: curModel + ' (Custom)' });
      }
      const modelSelectHtml =
        '<select onchange="updateApiKeyModel(\'' + k.id + '\', this.value)" ' +
        'class="max-w-[190px] px-1.5 py-1 text-[11px] font-mono rounded border border-slate-300 bg-white text-slate-800">' +
        modelOptions.map(function (m) {
          return '<option value="' + U.escapeHtml(m.id) + '" ' + (m.id === curModel ? 'selected' : '') + '>' + U.escapeHtml(m.id) + '</option>';
        }).join('') +
        '</select>';

      const subEndpoint = k.provider === 'gemini'
        ? (k.endpointType === 'vertex' ? 'Vertex Express' : 'AI Studio')
        : (k.baseUrl ? k.baseUrl.replace(/^https?:\/\//i, '').slice(0, 32) : pMeta.baseUrl.replace(/^https?:\/\//i, ''));

      return '<tr class="hover:bg-slate-50">' +
        '<td class="py-2.5 px-3">' +
          '<div class="font-semibold text-slate-800">' + U.escapeHtml(k.label || (pMeta.short + ' #' + (idx + 1))) + '</div>' +
          '<span class="inline-flex mt-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ' + pMeta.badgeClass + '">' + U.escapeHtml(pMeta.short) + '</span>' +
        '</td>' +
        '<td class="py-2.5 px-3 font-mono text-slate-700">' + U.escapeHtml(maskKey(k.key)) + '</td>' +
        '<td class="py-2.5 px-3">' +
          modelSelectHtml +
          '<div class="text-[10px] font-mono text-slate-400 mt-0.5 truncate max-w-[190px]" title="' + U.escapeHtml(subEndpoint) + '">' + U.escapeHtml(subEndpoint) + '</div>' +
        '</td>' +
        '<td class="py-2.5 px-3">' +
          '<span class="inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ' + stMeta.cls + '">' + stMeta.label + '</span>' +
          (k.lastError
            ? '<div class="text-[10px] text-slate-500 mt-1 max-w-xs break-words">' + U.escapeHtml(k.lastError) + '</div>'
            : '') +
        '</td>' +
        '<td class="py-2.5 px-3 font-mono text-slate-600">' + (k.hits || 0) + ' req</td>' +
        '<td class="py-2.5 px-3 text-right whitespace-nowrap">' +
          '<button type="button" onclick="testSingleApiKey(\'' + k.id + '\')" class="text-indigo-600 hover:text-indigo-800 font-semibold mr-2">Uji</button>' +
          '<button type="button" onclick="openEditApiKeyModal(\'' + k.id + '\', \'personal\')" class="text-slate-600 hover:text-slate-900 font-medium mr-2">Edit</button>' +
          '<button type="button" onclick="deleteApiKey(\'' + k.id + '\')" class="text-rose-600 hover:text-rose-800 font-medium">Hapus</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  /**
   * Helper bersama validasi & penyisipan 1 API Key (untuk pool Pribadi maupun Pool Bersama Admin).
   */
  function addApiKeyToTargetList(targetList, scope, fieldIds) {
    const rawInput = U.$(fieldIds.value) ? U.$(fieldIds.value).value : '';
    const rawKey = sanitizeApiKey(rawInput);
    const provInput = U.$(fieldIds.provider) ? U.$(fieldIds.provider).value : 'auto';
    const det = detectProviderDetails(rawKey);

    if (det.invalidReason && provInput !== 'compatible') {
      U.showToast(det.invalidReason, 'error');
      return false;
    }

    if (provInput === 'openai' && !/^sk-/i.test(rawKey)) {
      U.showToast(
        'Secret API Key OpenAI (ChatGPT) harus diawali "sk-proj-..." atau "sk-...". Jika memakai proxy lain (mis. berawalan key_), pilih "Custom OpenAI-Compatible" dan isi Base URL-nya.',
        'error'
      );
      return false;
    }

    if (provInput === 'anthropic' && !/^sk-ant-/i.test(rawKey)) {
      U.showToast(
        'Secret API Key Anthropic (Claude) harus diawali "sk-ant-..." (diambil dari console.anthropic.com → API Keys).',
        'error'
      );
      return false;
    }

    if (provInput === 'auto' && !det.confident) {
      U.showToast(
        'Prefix token tidak dikenali otomatis. Silakan pilih Provider secara manual pada dropdown di sebelah kiri.',
        'warning'
      );
      const provSel = U.$(fieldIds.provider);
      if (provSel) provSel.focus();
      return false;
    }

    const provider = provInput === 'auto' ? det.provider : provInput;
    const pMeta = getProviderMeta(provider);
    const minLen = provider === 'compatible' ? 4 : 15;

    if (rawKey.length < minLen) {
      U.showToast('Format API Key terlalu pendek atau tidak valid.', 'error');
      return false;
    }
    if (targetList.some(function (k) { return sanitizeApiKey(k.key) === rawKey && k.provider === provider; })) {
      U.showToast('API Key ini sudah ada di daftar tersebut.', 'warning');
      return false;
    }

    const prefixLabel = scope === 'shared' ? 'Sekolah ' : '';
    const defaultShort = (det.vendorName && provider === 'compatible') ? det.vendorName.split(' ')[0] : pMeta.short;
    const label = (U.$(fieldIds.label) ? U.$(fieldIds.label).value : '').trim() ||
      (prefixLabel + defaultShort + ' #' + (targetList.length + 1));
    const modelInput = (U.$(fieldIds.model) ? U.$(fieldIds.model).value : '').trim();
    const model = modelInput || det.suggestedModel || (provider === 'gemini'
      ? ((state.currentUser && state.currentUser.aiConfig && state.currentUser.aiConfig.model) || pMeta.defaultModel)
      : pMeta.defaultModel);
    const baseUrl = (U.$(fieldIds.baseUrl) ? U.$(fieldIds.baseUrl).value : '').trim();

    targetList.push({
      id: U.uid(scope === 'shared' ? 'skey' : 'key'),
      label: label,
      provider: provider,
      key: rawKey,
      model: model,
      baseUrl: provider === 'compatible' ? (baseUrl || det.suggestedBaseUrl || pMeta.baseUrl) : baseUrl,
      endpointType: 'aistudio',
      scope: scope,
      enabled: true,
      addedBy: state.currentUser ? state.currentUser.name : 'Admin',
      status: 'untested',
      lastError: '',
      hits: 0
    });

    U.setVal(fieldIds.label, '');
    U.setVal(fieldIds.value, '');
    if (U.$(fieldIds.badge)) U.$(fieldIds.badge).classList.add('hidden');
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    U.showToast(
      'API Key ' + (det.vendorName || pMeta.name) + ' (' + model + ') ditambahkan ke ' +
      (scope === 'shared' ? 'Pool Bersama Sekolah.' : 'Pool Pribadi Anda.'),
      'success'
    );
    return true;
  }

  /**
   * Helper bersama injeksi massal (1 key per baris) untuk pool Pribadi maupun Pool Bersama Admin.
   */
  function addBulkApiKeysToTargetList(targetList, scope, textareaId, providerSelectId) {
    const raw = U.$(textareaId) ? U.$(textareaId).value : '';
    const provSelect = U.$(providerSelectId) ? U.$(providerSelectId).value : 'auto';
    const rawLines = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);

    if (!rawLines.length) {
      U.showToast('Tidak ada API Key valid yang ditemukan.', 'error');
      return;
    }

    let added = 0;
    let unknownCount = 0;
    const providerCounts = {};

    rawLines.forEach(function (line) {
      let customLabel = '';
      if (
        !/^(AIza|AQ\.|sk-|gsk_|xai-|csk-|pplx-|nvapi-|fw_|tgp_v1_)/i.test(line) &&
        /^[A-Za-z0-9_ .\-()]{1,36}\s*[:=]\s*\S/.test(line)
      ) {
        const sepIdx = line.search(/[:=]/);
        if (sepIdx > 0) {
          const left = line.slice(0, sepIdx).replace(/^export\s+/i, '').trim();
          if (!/API_KEY$|^KEY$/i.test(left)) customLabel = left;
        }
      }

      const cleanKey = sanitizeApiKey(line);
      if (cleanKey.length < 15) return;

      const det = detectProviderDetails(cleanKey);
      if (det.invalidReason) {
        unknownCount++;
        return;
      }
      const provider = det.confident ? det.provider : (provSelect !== 'auto' ? provSelect : null);
      if (!provider) {
        unknownCount++;
        return;
      }

      const pMeta = getProviderMeta(provider);
      if (!targetList.some(function (x) { return sanitizeApiKey(x.key) === cleanKey && x.provider === provider; })) {
        const model = det.suggestedModel || (provider === 'gemini'
          ? ((state.currentUser && state.currentUser.aiConfig && state.currentUser.aiConfig.model) || pMeta.defaultModel)
          : pMeta.defaultModel);
        const tagShort = (det.vendorName && provider === 'compatible')
          ? det.vendorName.split(' ')[0]
          : pMeta.short;
        const prefixLabel = scope === 'shared' ? 'Sekolah ' : '';
        targetList.push({
          id: U.uid(scope === 'shared' ? 'skey' : 'key'),
          label: customLabel || (prefixLabel + tagShort + ' #' + (targetList.length + 1)),
          provider: provider,
          key: cleanKey,
          model: model,
          baseUrl: provider === 'compatible' ? (det.suggestedBaseUrl || pMeta.baseUrl) : '',
          endpointType: 'aistudio',
          scope: scope,
          enabled: true,
          addedBy: state.currentUser ? state.currentUser.name : 'Admin',
          status: 'untested',
          lastError: '',
          hits: 0
        });
        providerCounts[tagShort] = (providerCounts[tagShort] || 0) + 1;
        added++;
      }
    });

    U.setVal(textareaId, '');
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();

    const summary = Object.keys(providerCounts).map(function (p) {
      return p + ': ' + providerCounts[p];
    }).join(', ');
    const targetName = scope === 'shared' ? 'Pool Bersama Sekolah' : 'Pool Pribadi';
    if (added > 0 && unknownCount === 0) {
      U.showToast('Berhasil menambahkan ' + added + ' API Key ke ' + targetName + ' (' + summary + ').', 'success');
    } else if (added > 0 && unknownCount > 0) {
      U.showToast('Ditambahkan ' + added + ' key (' + summary + '). ' + unknownCount + ' baris tidak dikenali dilewati.', 'warning');
    } else {
      U.showToast('Prefix ' + unknownCount + ' key tidak dikenali atau berupa Key ID. Pilih provider manual lalu tambahkan satu per satu.', 'warning');
    }
  }

  function addSingleApiKey() {
    if (!state.currentUser) return;
    addApiKeyToTargetList(ensureNormalizedKeys(state.currentUser), 'personal', {
      value: 'new-key-value',
      provider: 'new-key-provider',
      label: 'new-key-label',
      model: 'new-key-model',
      baseUrl: 'new-key-baseurl',
      badge: 'new-key-detected-badge'
    });
  }

  function addBulkApiKeys() {
    if (!state.currentUser) return;
    addBulkApiKeysToTargetList(ensureNormalizedKeys(state.currentUser), 'personal', 'bulk-keys-input', 'new-key-provider');
  }

  function addSingleSharedApiKey() {
    if (!isCurrentUserAdmin()) {
      U.showToast('Hanya Admin yang dapat mengelola Pool Bersama Sekolah.', 'error');
      return;
    }
    addApiKeyToTargetList(ensureNormalizedSharedKeys(), 'shared', {
      value: 'shared-new-key-value',
      provider: 'shared-new-key-provider',
      label: 'shared-new-key-label',
      model: 'shared-new-key-model',
      baseUrl: 'shared-new-key-baseurl',
      badge: 'shared-new-key-detected-badge'
    });
  }

  function addBulkSharedApiKeys() {
    if (!isCurrentUserAdmin()) {
      U.showToast('Hanya Admin yang dapat menginjeksi Pool Bersama Sekolah.', 'error');
      return;
    }
    addBulkApiKeysToTargetList(ensureNormalizedSharedKeys(), 'shared', 'shared-bulk-keys-input', 'shared-new-key-provider');
  }

  function saveSharedPoolPolicy(silent) {
    if (!isCurrentUserAdmin()) {
      if (!silent) U.showToast('Hanya Admin yang dapat mengubah kebijakan Pool Bersama.', 'error');
      return;
    }
    const policy = getSharedPolicy();
    if (U.$('shared-pool-enabled-check')) {
      policy.enabled = Boolean(U.$('shared-pool-enabled-check').checked);
    }
    if (U.$('shared-daily-limit-input')) {
      policy.dailyLimitPerTeacher = Math.max(0, Math.round(Number(U.$('shared-daily-limit-input').value) || 0));
    }
    if (U.$('shared-default-priority-select')) {
      policy.defaultPriority = U.$('shared-default-priority-select').value || 'personal-first';
    }
    if (U.$('shared-allow-override-check')) {
      policy.allowTeacherOverridePriority = Boolean(U.$('shared-allow-override-check').checked);
    }
    state.DB.sharedAiPolicy = policy;
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    if (!silent) {
      U.showToast(
        'Kebijakan Pool Bersama disimpan (' +
        (policy.enabled ? ('Aktif • ' + (policy.dailyLimitPerTeacher > 0 ? (policy.dailyLimitPerTeacher + ' req/guru/hari') : 'Tanpa Batas')) : 'Nonaktif') +
        ').',
        'success'
      );
    }
  }

  function toggleSharedApiKeyEnabled(keyId) {
    if (!isCurrentUserAdmin()) {
      U.showToast('Hanya Admin yang dapat mengubah status key sekolah.', 'error');
      return;
    }
    const list = ensureNormalizedSharedKeys();
    const target = list.find(function (k) { return k.id === keyId; });
    if (!target) return;
    target.enabled = target.enabled === false;
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    U.showToast(target.label + (target.enabled ? ' diaktifkan untuk semua guru.' : ' dijeda sementara.'), 'info');
  }

  function updateSharedApiKeyModel(keyId, newModel) {
    if (!isCurrentUserAdmin()) return;
    const list = ensureNormalizedSharedKeys();
    const target = list.find(function (k) { return k.id === keyId; });
    if (!target) return;
    target.model = String(newModel || '').trim() || getProviderMeta(target.provider).defaultModel;
    S.saveLocalDB();
    U.showToast('Model Pool Sekolah ' + target.label + ' diubah ke ' + target.model + '.', 'info');
  }

  function deleteSharedApiKey(keyId) {
    if (!isCurrentUserAdmin()) {
      U.showToast('Hanya Admin yang dapat menghapus key dari Pool Bersama.', 'error');
      return;
    }
    state.DB.sharedApiKeys = ensureNormalizedSharedKeys().filter(function (k) { return k.id !== keyId; });
    keyCooldownUntil.delete(keyId);
    keyInFlight.delete(keyId);
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    U.showToast('API Key dihapus dari Pool Bersama Sekolah.', 'info');
  }

  function resetAllSharedApiKeyStatus() {
    if (!isCurrentUserAdmin()) return;
    ensureNormalizedSharedKeys().forEach(function (k) {
      k.status = 'untested';
      k.lastError = '';
      keyCooldownUntil.delete(k.id);
      keyInFlight.delete(k.id);
    });
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    U.showToast('Status & cooldown semua key Pool Sekolah telah di-reset.', 'info');
  }

  function resetSharedUsageQuotaToday() {
    if (!isCurrentUserAdmin()) return;
    if (S && typeof S.resetSharedUsageLog === 'function') {
      S.resetSharedUsageLog();
    }
    syncApiKeyHeaderAndConfig();
    U.showToast('Penghitung jatah harian Pool Sekolah seluruh guru telah di-reset ke 0.', 'success');
  }

  function updateApiKeyModel(keyId, newModel) {
    if (!state.currentUser || !Array.isArray(state.currentUser.apiKeys)) return;
    const target = state.currentUser.apiKeys.find(function (k) { return k.id === keyId; });
    if (!target) return;
    target.model = String(newModel || '').trim() || getProviderMeta(target.provider).defaultModel;
    S.saveLocalDB();
    U.showToast('Model untuk ' + target.label + ' diubah ke ' + target.model + '.', 'info');
  }

  function openEditApiKeyModal(keyId, scope) {
    const targetScope = scope === 'shared' ? 'shared' : 'personal';
    if (targetScope === 'shared' && !isCurrentUserAdmin()) {
      U.showToast('Hanya Admin yang dapat menyunting API Key Pool Sekolah.', 'error');
      return;
    }
    const list = targetScope === 'shared'
      ? ensureNormalizedSharedKeys()
      : (state.currentUser ? ensureNormalizedKeys(state.currentUser) : []);
    const k = list.find(function (x) { return x.id === keyId; });
    if (!k) return;

    const pMeta = getProviderMeta(k.provider);
    const providerOpts = (CONST.AI_PROVIDER_ORDER || ['gemini', 'openai', 'anthropic', 'openrouter', 'groq', 'compatible'])
      .map(function (pid) {
        const meta = getProviderMeta(pid);
        return '<option value="' + pid + '" ' + (pid === k.provider ? 'selected' : '') + '>' + U.escapeHtml(meta.name) + '</option>';
      }).join('');

    U.openModal(
      targetScope === 'shared' ? 'Edit API Key Pool Bersama Sekolah' : 'Edit Konfigurasi API Key Pribadi',
      '<div class="space-y-3">' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
          '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Label Key</label>' +
            '<input id="m-key-label" type="text" value="' + U.escapeHtml(k.label || '') + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" /></div>' +
          '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Provider AI</label>' +
            '<select id="m-key-provider" onchange="onModalKeyProviderChange()" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white">' + providerOpts + '</select></div>' +
        '</div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Nama Model (bisa ketik manual)</label>' +
          '<input id="m-key-model" type="text" value="' + U.escapeHtml(k.model || pMeta.defaultModel) + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" />' +
          '<p id="m-key-model-hint" class="text-[10px] text-slate-500 mt-1">Default ' + U.escapeHtml(pMeta.short) + ': ' + U.escapeHtml(pMeta.defaultModel) + '</p></div>' +
        '<div><label class="block text-xs font-semibold text-slate-700 mb-1">Custom Base URL (opsional untuk OpenAI-Compatible / Proxy)</label>' +
          '<input id="m-key-baseurl" type="text" value="' + U.escapeHtml(k.baseUrl || '') + '" placeholder="' + U.escapeHtml(pMeta.baseUrl) + '" class="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono" /></div>' +
      '</div>',
      '<button type="button" onclick="closeModal()" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Batal</button>' +
      '<button type="button" onclick="saveEditedApiKey(\'' + k.id + '\', \'' + targetScope + '\')" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Simpan Perubahan</button>'
    );
  }

  function onModalKeyProviderChange() {
    const provSel = U.$('m-key-provider');
    const modelInp = U.$('m-key-model');
    const urlInp = U.$('m-key-baseurl');
    const hint = U.$('m-key-model-hint');
    if (!provSel) return;
    const pMeta = getProviderMeta(provSel.value);
    if (modelInp) modelInp.value = pMeta.defaultModel;
    if (urlInp) {
      urlInp.placeholder = pMeta.baseUrl;
      if (provSel.value !== 'compatible') urlInp.value = '';
    }
    if (hint) hint.textContent = 'Default ' + pMeta.short + ': ' + pMeta.defaultModel;
  }

  function saveEditedApiKey(keyId, scope) {
    const targetScope = scope === 'shared' ? 'shared' : 'personal';
    if (targetScope === 'shared' && !isCurrentUserAdmin()) return;
    const list = targetScope === 'shared'
      ? ensureNormalizedSharedKeys()
      : (state.currentUser ? ensureNormalizedKeys(state.currentUser) : []);
    const target = list.find(function (k) { return k.id === keyId; });
    if (!target) return;

    const provider = U.$('m-key-provider') ? U.$('m-key-provider').value : target.provider;
    const pMeta = getProviderMeta(provider);
    target.label = (U.$('m-key-label') ? U.$('m-key-label').value : '').trim() || target.label;
    target.provider = provider;
    target.model = (U.$('m-key-model') ? U.$('m-key-model').value : '').trim() || pMeta.defaultModel;
    target.baseUrl = (U.$('m-key-baseurl') ? U.$('m-key-baseurl').value : '').trim();
    target.status = 'untested';
    target.lastError = '';
    keyCooldownUntil.delete(target.id);

    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    U.closeModal();
    U.showToast('Konfigurasi ' + target.label + ' diperbarui.', 'success');
  }

  function deleteApiKey(keyId) {
    if (!state.currentUser || !Array.isArray(state.currentUser.apiKeys)) return;
    state.currentUser.apiKeys = state.currentUser.apiKeys.filter(function (k) { return k.id !== keyId; });
    keyCooldownUntil.delete(keyId);
    keyInFlight.delete(keyId);
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    U.showToast('API Key dihapus dari pool.', 'info');
  }

  function resetAllApiKeyStatus() {
    if (!state.currentUser || !Array.isArray(state.currentUser.apiKeys)) return;
    state.currentUser.apiKeys.forEach(function (k) {
      k.status = 'untested';
      k.lastError = '';
      keyCooldownUntil.delete(k.id);
      keyInFlight.delete(k.id);
    });
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    U.showToast('Status & cooldown semua API Key telah di-reset.', 'info');
  }

  function saveApiKeyPoolToServer(silent) {
    if (!state.currentUser) return;
    readCurrentAiConfigFromUI();
    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
    if (!silent) U.showToast('Konfigurasi Multi-AI & Pool Key tersimpan.', 'success');
  }

  // ---------------------- 3. HELPER WATCHDOG, ABORT & KLASIFIKASI ERROR ----------------------
  function createTrackedAbortController(timeoutMs) {
    const controller = new AbortController();
    state.activeAbortControllers.add(controller);
    const timer = setTimeout(function () {
      try { controller.abort(); } catch (_) {}
    }, timeoutMs || 75000);

    return {
      controller: controller,
      cleanup: function () {
        clearTimeout(timer);
        state.activeAbortControllers.delete(controller);
      }
    };
  }

  function createStreamWatchdog(ttfbTimeoutMs, stallTimeoutMs, hardCapMs) {
    const controller = new AbortController();
    state.activeAbortControllers.add(controller);
    let abortReason = '';

    let idleTimer = setTimeout(function () {
      abortReason = 'Timeout menunggu token pertama (' + Math.round((ttfbTimeoutMs || 26000) / 1000) + ' dtk).';
      try { controller.abort(); } catch (_) {}
    }, ttfbTimeoutMs || 26000);

    const hardTimer = setTimeout(function () {
      abortReason = 'Batas waktu maksimum stream (' + Math.round((hardCapMs || 180000) / 1000) + ' dtk) tercapai.';
      try { controller.abort(); } catch (_) {}
    }, hardCapMs || 180000);

    return {
      controller: controller,
      getReason: function () { return abortReason; },
      bumpIdle: function () {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(function () {
          abortReason = 'Aliran token berhenti selama ' + Math.round((stallTimeoutMs || 22000) / 1000) + ' dtk.';
          try { controller.abort(); } catch (_) {}
        }, stallTimeoutMs || 22000);
      },
      cleanup: function () {
        clearTimeout(idleTimer);
        clearTimeout(hardTimer);
        state.activeAbortControllers.delete(controller);
      }
    };
  }

  /**
   * Mengklasifikasikan HTTP error dari Gemini, OpenAI, Claude, maupun OpenAI-Compatible
   * secara akurat (membedakan Saldo Habis, Rate Limit, Server Padat, dan Key Invalid).
   */
  function classifyProviderHttpError(keyObj, status, errMsg) {
    const msg = String(errMsg || ('HTTP ' + status));
    const lower = msg.toLowerCase();
    const isBilling = status === 402 ||
      /insufficient_quota|credit balance is too low|exceeded your current quota|billing|payment required|credits/i.test(lower);

    if (isBilling) {
      keyObj.status = 'quota_empty';
    } else if (status === 503 || status === 529 || status === 502 || status === 504 || /overloaded/i.test(lower)) {
      keyObj.status = 'overloaded';
    } else if (status === 429 || /rate_limit|rate limit|too many requests/i.test(lower)) {
      keyObj.status = 'ratelimit';
    } else if (/cors requests are not allowed/i.test(lower)) {
      keyObj.status = 'network_error';
      keyObj.lastError = 'HTTP ' + status + ': Organisasi Anthropic menonaktifkan akses browser langsung (CORS). Aktifkan browser access atau gunakan key melalui OpenRouter.';
      const corsErr = new Error(keyObj.lastError);
      corsErr.httpStatus = status;
      corsErr.isBilling = false;
      return corsErr;
    } else if (
      status === 401 ||
      status === 403 ||
      /api key not valid|invalid api key|incorrect api key|invalid x-api-key|authentication_error|permission_denied|unauthenticated/i.test(lower)
    ) {
      keyObj.status = 'invalid';
      if (/incorrect api key provided:\s*key_/i.test(lower)) {
        keyObj.lastError = 'HTTP 401: Yang dimasukkan adalah Key ID (key_...), BUKAN Secret Key OpenAI (sk-proj-...). Buat key baru di platform.openai.com/api-keys lalu salin token sk-proj-...';
        const idErr = new Error(keyObj.lastError);
        idErr.httpStatus = status;
        idErr.isBilling = false;
        return idErr;
      }
    } else if (status === 0) {
      keyObj.status = 'network_error';
    } else {
      keyObj.status = 'param_error';
      if (status === 404 && /does not exist|not found|do not have access|decommissioned|deprecated/i.test(lower)) {
        keyObj.lastError = 'HTTP 404: Model tidak tersedia / sudah dipensiunkan untuk akun ini (' + msg + '). Klik "Uji" untuk deteksi otomatis model aktif atau ganti model pada dropdown.';
        const notFoundErr = new Error(keyObj.lastError);
        notFoundErr.httpStatus = status;
        notFoundErr.isBilling = false;
        return notFoundErr;
      }
    }

    keyObj.lastError = (status ? ('HTTP ' + status + ': ') : '') + msg;
    const err = new Error(keyObj.lastError);
    err.httpStatus = status;
    err.isBilling = isBilling;
    return err;
  }

  function formatNetworkErrorMessage(providerId, netErr, abortReason) {
    if (state.userAbortedChain) return 'Proses dihentikan oleh pengguna.';
    if (abortReason) return abortReason;
    if (netErr && netErr.name === 'AbortError') return 'Timeout koneksi ke server AI.';
    const pMeta = getProviderMeta(providerId);
    const isFile = typeof U.isFileProtocol === 'function'
      ? U.isFileProtocol()
      : (window.location && window.location.protocol === 'file:');
    if (isFile && pMeta.requiresLiveServer) {
      return 'Diblokir CORS pada mode file://. Jalankan lewat Live Server VS Code (http://localhost) untuk memakai ' + pMeta.name + '.';
    }
    return 'Gagal jaringan/CORS ke ' + pMeta.short + ': ' + ((netErr && netErr.message) || 'Periksa internet Anda.');
  }

  // ---------------------- 4. ADAPTER 1: GOOGLE GEMINI ----------------------
  function buildGeminiEndpoint(model, endpointType, isStream, queryKey) {
    const action = isStream ? ':streamGenerateContent' : ':generateContent';
    const base = endpointType === 'vertex'
      ? 'https://aiplatform.googleapis.com/v1/publishers/google/models/' + encodeURIComponent(model) + action
      : 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + action;

    const params = [];
    if (isStream) params.push('alt=sse');
    if (queryKey) params.push('key=' + encodeURIComponent(queryKey));
    return params.length ? (base + '?' + params.join('&')) : base;
  }

  function extractGeminiVisibleText(jsonObj, onThinking) {
    const candidates = jsonObj && jsonObj.candidates;
    const parts = (candidates && candidates[0] && candidates[0].content && candidates[0].content.parts) || [];
    let out = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part && part.thought) {
        if (typeof onThinking === 'function') onThinking();
        continue;
      }
      if (part && typeof part.text === 'string') out += part.text;
    }
    return out;
  }

  function buildGeminiRequestBody(model, promptText, thinkingLevel, maxOutputTokens, isTestMode) {
    const isGemini3 = /^gemini-3/i.test(model);
    const isLite = /lite/i.test(model);
    const safeMaxTokens = isGemini3
      ? Math.max(1024, Number(maxOutputTokens) || 8192)
      : Math.max(128, Number(maxOutputTokens) || 8192);

    const generationConfig = { maxOutputTokens: safeMaxTokens };
    if (!isGemini3) {
      generationConfig.temperature = isTestMode ? 0.1 : 0.4;
    }

    if (isGemini3) {
      let resolvedThink = String(thinkingLevel || '').toUpperCase();
      if (isLite) {
        if (!resolvedThink || resolvedThink === 'OFF') resolvedThink = 'MINIMAL';
      } else if (!resolvedThink || resolvedThink === 'MINIMAL' || resolvedThink === 'OFF') {
        resolvedThink = 'LOW';
      }
      generationConfig.thinkingConfig = { thinkingLevel: resolvedThink };
    }

    return {
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: generationConfig
    };
  }

  async function callGeminiOnce(keyObj, model, promptText, thinkingLevel, maxOutputTokens, opts) {
    const options = opts || {};
    const cleanKey = sanitizeApiKey(keyObj.key);
    if (!cleanKey || cleanKey.length < 15) {
      throw classifyProviderHttpError(keyObj, 401, 'Format API Key Gemini terlalu pendek atau kosong.');
    }

    const body = buildGeminiRequestBody(model, promptText, thinkingLevel, maxOutputTokens, Boolean(options.isTest));
    const timeoutMs = options.timeoutMs || (options.isTest ? 24000 : 90000);

    async function doFetch(epType, useQueryKey) {
      const url = buildGeminiEndpoint(model, epType, false, useQueryKey ? cleanKey : '');
      const headers = { 'Content-Type': 'application/json' };
      if (!useQueryKey) headers['x-goog-api-key'] = cleanKey;

      const tracker = createTrackedAbortController(timeoutMs);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(body),
          signal: tracker.controller.signal
        });
        const textBody = await res.text();
        let json = {};
        try { json = JSON.parse(textBody); } catch (_) { json = {}; }
        return { ok: res.ok, status: res.status, json: json, epType: epType, netError: null };
      } catch (netErr) {
        return { ok: false, status: 0, json: {}, epType: epType, netError: netErr };
      } finally {
        tracker.cleanup();
      }
    }

    const startEp = keyObj.endpointType || 'aistudio';
    let resp = await doFetch(startEp, false);

    if (resp.netError && !state.userAbortedChain) {
      const qResp = await doFetch(startEp, true);
      if (!qResp.netError) resp = qResp;
    }
    if (!resp.ok && !resp.netError && (resp.status === 401 || resp.status === 403)) {
      const qResp2 = await doFetch(startEp, true);
      if (qResp2.ok) resp = qResp2;
    }
    if (!resp.ok && !resp.netError && (resp.status === 401 || resp.status === 403) && cleanKey.startsWith('AQ.')) {
      const altEp = startEp === 'vertex' ? 'aistudio' : 'vertex';
      let altResp = await doFetch(altEp, false);
      if (altResp.netError && !state.userAbortedChain) altResp = await doFetch(altEp, true);
      if (altResp.ok || (!altResp.netError && altResp.status !== 401 && altResp.status !== 403)) {
        keyObj.endpointType = altEp;
        resp = altResp;
      }
    }

    if (resp.netError) {
      const msg = formatNetworkErrorMessage('gemini', resp.netError, '');
      if (!state.userAbortedChain) throw classifyProviderHttpError(keyObj, 0, msg);
      const abortErr = new Error(msg);
      abortErr.httpStatus = 0;
      abortErr.aborted = true;
      throw abortErr;
    }

    if (!resp.ok) {
      const errMsg = (resp.json && resp.json.error && resp.json.error.message)
        ? resp.json.error.message
        : ('HTTP ' + resp.status);
      throw classifyProviderHttpError(keyObj, resp.status, errMsg);
    }

    const visibleText = extractGeminiVisibleText(resp.json, options.onThinking).trim();
    if (!visibleText && !options.allowEmptyOnOk) {
      throw new Error('Respons Gemini kosong atau diblokir filter keamanan.');
    }

    keyObj.status = 'active';
    keyObj.lastError = '';
    keyObj.hits = (keyObj.hits || 0) + 1;
    return visibleText || 'OK';
  }

  async function callGeminiStreamOnce(keyObj, model, promptText, thinkingLevel, maxOutputTokens, opts) {
    const options = opts || {};
    const cleanKey = sanitizeApiKey(keyObj.key);
    if (!cleanKey || cleanKey.length < 15) {
      throw classifyProviderHttpError(keyObj, 401, 'Format API Key Gemini terlalu pendek atau kosong.');
    }

    const body = buildGeminiRequestBody(model, promptText, thinkingLevel, maxOutputTokens, false);

    async function openStream(epType, useQueryKey) {
      const url = buildGeminiEndpoint(model, epType, true, useQueryKey ? cleanKey : '');
      const headers = { 'Content-Type': 'application/json' };
      if (!useQueryKey) headers['x-goog-api-key'] = cleanKey;

      const tracker = createStreamWatchdog(options.ttfbTimeoutMs || 26000, options.stallTimeoutMs || 22000, options.hardCapMs || 180000);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(body),
          signal: tracker.controller.signal
        });
        tracker.bumpIdle();
        return { res: res, tracker: tracker, epType: epType, netError: null };
      } catch (netErr) {
        const reason = tracker.getReason();
        tracker.cleanup();
        return { res: null, tracker: null, epType: epType, netError: netErr, abortReason: reason };
      }
    }

    const startEp = keyObj.endpointType || 'aistudio';
    let conn = await openStream(startEp, false);

    if (conn.netError && !state.userAbortedChain && !conn.abortReason) {
      const qConn = await openStream(startEp, true);
      if (!qConn.netError) conn = qConn;
    }
    if (conn.res && !conn.res.ok && (conn.res.status === 401 || conn.res.status === 403)) {
      const qConn2 = await openStream(startEp, true);
      if (qConn2.res && qConn2.res.ok) {
        conn.tracker.cleanup();
        conn = qConn2;
      } else if (qConn2.tracker) {
        qConn2.tracker.cleanup();
      }
    }
    if (conn.res && !conn.res.ok && (conn.res.status === 401 || conn.res.status === 403) && cleanKey.startsWith('AQ.')) {
      const altEp = startEp === 'vertex' ? 'aistudio' : 'vertex';
      let altConn = await openStream(altEp, false);
      if (altConn.netError && !state.userAbortedChain) altConn = await openStream(altEp, true);
      if (altConn.res && (altConn.res.ok || (altConn.res.status !== 401 && altConn.res.status !== 403))) {
        conn.tracker.cleanup();
        keyObj.endpointType = altEp;
        conn = altConn;
      } else if (altConn.tracker) {
        altConn.tracker.cleanup();
      }
    }

    if (conn.netError || !conn.res) {
      const msg = formatNetworkErrorMessage('gemini', conn.netError, conn.abortReason);
      const err = new Error(msg);
      err.httpStatus = 0;
      err.aborted = state.userAbortedChain;
      throw err;
    }

    try {
      if (!conn.res.ok) {
        const errText = await conn.res.text().catch(function () { return ''; });
        let errJson = {};
        try { errJson = JSON.parse(errText); } catch (_) {}
        const errMsg = (errJson && errJson.error && errJson.error.message)
          ? errJson.error.message
          : ('HTTP ' + conn.res.status);
        throw classifyProviderHttpError(keyObj, conn.res.status, errMsg);
      }

      if (!conn.res.body || !conn.res.body.getReader) {
        const noStreamErr = new Error('Browser tidak mendukung ReadableStream SSE.');
        noStreamErr.httpStatus = 0;
        throw noStreamErr;
      }

      const reader = conn.res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let sseBuffer = '';
      let fullText = '';
      let streamDone = false;

      try {
        while (true) {
          if (state.userAbortedChain) {
            const abortErr = new Error('Proses dihentikan oleh pengguna.');
            abortErr.aborted = true;
            abortErr.httpStatus = 0;
            throw abortErr;
          }
          const step = await reader.read();
          if (step.done) {
            streamDone = true;
            break;
          }
          conn.tracker.bumpIdle();
          sseBuffer += decoder.decode(step.value, { stream: true });

          const lines = sseBuffer.split(/\r?\n/);
          sseBuffer = lines.pop() || '';

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload);
              const delta = extractGeminiVisibleText(parsed, options.onThinking);
              if (delta) {
                fullText += delta;
                if (typeof options.onChunk === 'function') options.onChunk(delta, fullText);
              }
            } catch (_) {}
          }
        }
      } finally {
        if (!streamDone) {
          try { reader.cancel(); } catch (_) {}
        }
      }

      const tail = sseBuffer.trim();
      if (tail.startsWith('data:')) {
        const tailPayload = tail.slice(5).trim();
        if (tailPayload && tailPayload !== '[DONE]') {
          try {
            const parsedTail = JSON.parse(tailPayload);
            const deltaTail = extractGeminiVisibleText(parsedTail, options.onThinking);
            if (deltaTail) {
              fullText += deltaTail;
              if (typeof options.onChunk === 'function') options.onChunk(deltaTail, fullText);
            }
          } catch (_) {}
        }
      }

      const finalTrimmed = fullText.trim();
      if (!finalTrimmed) {
        const emptyErr = new Error('Stream Gemini selesai tetapi teks kosong.');
        emptyErr.httpStatus = 0;
        throw emptyErr;
      }

      keyObj.status = 'active';
      keyObj.lastError = '';
      keyObj.hits = (keyObj.hits || 0) + 1;
      return finalTrimmed;
    } finally {
      if (conn.tracker) conn.tracker.cleanup();
    }
  }

  // ---------------------- 5. ADAPTER 2: OPENAI / CHATGPT & OPENAI-COMPATIBLE ----------------------
  function buildOpenAICompatibleUrl(keyObj) {
    const pMeta = getProviderMeta(keyObj.provider);
    let base = String(keyObj.baseUrl || pMeta.baseUrl || 'https://api.openai.com/v1').trim();
    base = base.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(base)) return base;
    return base + '/chat/completions';
  }

  function buildOpenAICompatibleHeaders(keyObj) {
    const cleanKey = sanitizeApiKey(keyObj.key);
    const headers = { 'Content-Type': 'application/json' };
    if (cleanKey) headers.Authorization = 'Bearer ' + cleanKey;
    if (keyObj.provider === 'openrouter') {
      headers['X-Title'] = 'AdminGuru Pro 2026';
      if (window.location && /^https?:/i.test(window.location.protocol)) {
        headers['HTTP-Referer'] = window.location.origin;
      }
    }
    return headers;
  }

  function buildOpenAIRequestBody(keyObj, model, promptText, maxOutputTokens, isStream, isTestMode) {
    const isOpenAIModern = keyObj.provider === 'openai' && /^(gpt-6|gpt-5|o1|o3|o4)/i.test(model);
    const isReasoningModel = isOpenAIModern || /(gpt-oss|qwen3|qwq|deepseek-r1|reasoning)/i.test(model);
    const safeMax = isTestMode
      ? (isReasoningModel ? 256 : 48)
      : Math.max(512, Math.min(16384, Number(maxOutputTokens) || 8192));

    const body = {
      model: model,
      messages: [{ role: 'user', content: promptText }],
      stream: Boolean(isStream)
    };

    if (isOpenAIModern) {
      body.max_completion_tokens = safeMax;
      if (isTestMode && /^gpt-6/i.test(model)) {
        body.reasoning_effort = 'low';
      }
    } else {
      body.max_tokens = safeMax;
      body.temperature = isTestMode ? 0.1 : 0.4;
    }
    return body;
  }

  function extractOpenAIErrorMessage(jsonObj, status) {
    if (jsonObj && jsonObj.error) {
      if (typeof jsonObj.error === 'string') return jsonObj.error;
      if (jsonObj.error.message) return jsonObj.error.message;
    }
    if (jsonObj && jsonObj.message) return jsonObj.message;
    return 'HTTP ' + status;
  }

  async function callOpenAICompatibleOnce(keyObj, model, promptText, maxOutputTokens, opts) {
    const options = opts || {};
    const url = buildOpenAICompatibleUrl(keyObj);
    const headers = buildOpenAICompatibleHeaders(keyObj);
    const body = buildOpenAIRequestBody(keyObj, model, promptText, maxOutputTokens, false, Boolean(options.isTest));
    const tracker = createTrackedAbortController(options.timeoutMs || (options.isTest ? 24000 : 90000));

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: tracker.controller.signal
      });
      const textBody = await res.text();
      let json = {};
      try { json = JSON.parse(textBody); } catch (_) { json = {}; }

      if (!res.ok) {
        throw classifyProviderHttpError(keyObj, res.status, extractOpenAIErrorMessage(json, res.status));
      }

      const choice = json && json.choices && json.choices[0];
      const msgContent = choice && choice.message ? choice.message.content : '';
      const visibleText = Array.isArray(msgContent)
        ? msgContent.map(function (c) { return (c && c.text) || ''; }).join('').trim()
        : String(msgContent || '').trim();

      if (!visibleText && !options.allowEmptyOnOk) {
        throw new Error('Respons ' + getProviderMeta(keyObj.provider).short + ' kosong.');
      }

      keyObj.status = 'active';
      keyObj.lastError = '';
      keyObj.hits = (keyObj.hits || 0) + 1;
      return visibleText || 'OK';
    } catch (err) {
      if (err && typeof err.httpStatus === 'number') throw err;
      const msg = formatNetworkErrorMessage(keyObj.provider, err, '');
      if (!state.userAbortedChain) throw classifyProviderHttpError(keyObj, 0, msg);
      const abortErr = new Error(msg);
      abortErr.httpStatus = 0;
      abortErr.aborted = true;
      throw abortErr;
    } finally {
      tracker.cleanup();
    }
  }

  async function callOpenAICompatibleStreamOnce(keyObj, model, promptText, maxOutputTokens, opts) {
    const options = opts || {};
    const url = buildOpenAICompatibleUrl(keyObj);
    const headers = buildOpenAICompatibleHeaders(keyObj);
    const body = buildOpenAIRequestBody(keyObj, model, promptText, maxOutputTokens, true, false);
    const tracker = createStreamWatchdog(options.ttfbTimeoutMs || 26000, options.stallTimeoutMs || 22000, options.hardCapMs || 180000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: tracker.controller.signal
      });
      tracker.bumpIdle();

      if (!res.ok) {
        const errText = await res.text().catch(function () { return ''; });
        let errJson = {};
        try { errJson = JSON.parse(errText); } catch (_) {}
        throw classifyProviderHttpError(keyObj, res.status, extractOpenAIErrorMessage(errJson, res.status));
      }

      if (!res.body || !res.body.getReader) {
        const noStreamErr = new Error('Browser tidak mendukung ReadableStream SSE.');
        noStreamErr.httpStatus = 0;
        throw noStreamErr;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let sseBuffer = '';
      let fullText = '';
      let streamDone = false;

      try {
        while (true) {
          if (state.userAbortedChain) {
            const abortErr = new Error('Proses dihentikan oleh pengguna.');
            abortErr.aborted = true;
            abortErr.httpStatus = 0;
            throw abortErr;
          }
          const step = await reader.read();
          if (step.done) {
            streamDone = true;
            break;
          }
          tracker.bumpIdle();
          sseBuffer += decoder.decode(step.value, { stream: true });

          const lines = sseBuffer.split(/\r?\n/);
          sseBuffer = lines.pop() || '';

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload);
              const deltaObj = parsed && parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
              if (deltaObj && deltaObj.reasoning_content && typeof options.onThinking === 'function') {
                options.onThinking();
              }
              const delta = deltaObj && typeof deltaObj.content === 'string' ? deltaObj.content : '';
              if (delta) {
                fullText += delta;
                if (typeof options.onChunk === 'function') options.onChunk(delta, fullText);
              }
            } catch (_) {}
          }
        }
      } finally {
        if (!streamDone) {
          try { reader.cancel(); } catch (_) {}
        }
      }

      const finalTrimmed = fullText.trim();
      if (!finalTrimmed) {
        const emptyErr = new Error('Stream selesai tetapi teks kosong.');
        emptyErr.httpStatus = 0;
        throw emptyErr;
      }

      keyObj.status = 'active';
      keyObj.lastError = '';
      keyObj.hits = (keyObj.hits || 0) + 1;
      return finalTrimmed;
    } catch (err) {
      if (err && typeof err.httpStatus === 'number') throw err;
      const msg = formatNetworkErrorMessage(keyObj.provider, err, tracker.getReason());
      if (!state.userAbortedChain && !tracker.getReason()) {
        throw classifyProviderHttpError(keyObj, 0, msg);
      }
      const netErr = new Error(msg);
      netErr.httpStatus = 0;
      netErr.aborted = state.userAbortedChain;
      throw netErr;
    } finally {
      tracker.cleanup();
    }
  }

  // ---------------------- 6. ADAPTER 3: ANTHROPIC CLAUDE ----------------------
  function buildAnthropicUrl(keyObj) {
    const pMeta = getProviderMeta('anthropic');
    let base = String(keyObj.baseUrl || pMeta.baseUrl || 'https://api.anthropic.com/v1').trim();
    base = base.replace(/\/+$/, '');
    if (/\/messages$/i.test(base)) return base;
    return base + '/messages';
  }

  function buildAnthropicHeaders(keyObj) {
    const pMeta = getProviderMeta('anthropic');
    return {
      'Content-Type': 'application/json',
      'x-api-key': sanitizeApiKey(keyObj.key),
      'anthropic-version': pMeta.apiVersion || '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    };
  }

  function buildAnthropicBody(model, promptText, maxOutputTokens, isStream, isTestMode) {
    const safeMax = isTestMode ? 32 : Math.max(512, Math.min(16384, Number(maxOutputTokens) || 10240));
    return {
      model: model,
      max_tokens: safeMax,
      temperature: isTestMode ? 0.1 : 0.4,
      stream: Boolean(isStream),
      messages: [{ role: 'user', content: promptText }]
    };
  }

  async function callAnthropicOnce(keyObj, model, promptText, maxOutputTokens, opts) {
    const options = opts || {};
    const url = buildAnthropicUrl(keyObj);
    const headers = buildAnthropicHeaders(keyObj);
    const body = buildAnthropicBody(model, promptText, maxOutputTokens, false, Boolean(options.isTest));
    const tracker = createTrackedAbortController(options.timeoutMs || (options.isTest ? 24000 : 90000));

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: tracker.controller.signal
      });
      const textBody = await res.text();
      let json = {};
      try { json = JSON.parse(textBody); } catch (_) { json = {}; }

      if (!res.ok) {
        const errMsg = (json && json.error && json.error.message) ? json.error.message : ('HTTP ' + res.status);
        throw classifyProviderHttpError(keyObj, res.status, errMsg);
      }

      const blocks = Array.isArray(json.content) ? json.content : [];
      const visibleText = blocks
        .filter(function (b) { return b && b.type === 'text' && typeof b.text === 'string'; })
        .map(function (b) { return b.text; })
        .join('\n')
        .trim();

      if (!visibleText && !options.allowEmptyOnOk) {
        throw new Error('Respons Claude kosong.');
      }

      keyObj.status = 'active';
      keyObj.lastError = '';
      keyObj.hits = (keyObj.hits || 0) + 1;
      return visibleText || 'OK';
    } catch (err) {
      if (err && typeof err.httpStatus === 'number') throw err;
      const msg = formatNetworkErrorMessage('anthropic', err, '');
      if (!state.userAbortedChain) throw classifyProviderHttpError(keyObj, 0, msg);
      const abortErr = new Error(msg);
      abortErr.httpStatus = 0;
      abortErr.aborted = true;
      throw abortErr;
    } finally {
      tracker.cleanup();
    }
  }

  async function callAnthropicStreamOnce(keyObj, model, promptText, maxOutputTokens, opts) {
    const options = opts || {};
    const url = buildAnthropicUrl(keyObj);
    const headers = buildAnthropicHeaders(keyObj);
    const body = buildAnthropicBody(model, promptText, maxOutputTokens, true, false);
    const tracker = createStreamWatchdog(options.ttfbTimeoutMs || 26000, options.stallTimeoutMs || 22000, options.hardCapMs || 180000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: tracker.controller.signal
      });
      tracker.bumpIdle();

      if (!res.ok) {
        const errText = await res.text().catch(function () { return ''; });
        let errJson = {};
        try { errJson = JSON.parse(errText); } catch (_) {}
        const errMsg = (errJson && errJson.error && errJson.error.message) ? errJson.error.message : ('HTTP ' + res.status);
        throw classifyProviderHttpError(keyObj, res.status, errMsg);
      }

      if (!res.body || !res.body.getReader) {
        const noStreamErr = new Error('Browser tidak mendukung ReadableStream SSE.');
        noStreamErr.httpStatus = 0;
        throw noStreamErr;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let sseBuffer = '';
      let fullText = '';
      let streamDone = false;

      try {
        while (true) {
          if (state.userAbortedChain) {
            const abortErr = new Error('Proses dihentikan oleh pengguna.');
            abortErr.aborted = true;
            abortErr.httpStatus = 0;
            throw abortErr;
          }
          const step = await reader.read();
          if (step.done) {
            streamDone = true;
            break;
          }
          tracker.bumpIdle();
          sseBuffer += decoder.decode(step.value, { stream: true });

          const lines = sseBuffer.split(/\r?\n/);
          sseBuffer = lines.pop() || '';

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload);
              if (parsed.type === 'content_block_delta' && parsed.delta) {
                if (parsed.delta.type === 'text_delta' && typeof parsed.delta.text === 'string') {
                  fullText += parsed.delta.text;
                  if (typeof options.onChunk === 'function') options.onChunk(parsed.delta.text, fullText);
                } else if (parsed.delta.type === 'thinking_delta' && typeof options.onThinking === 'function') {
                  options.onThinking();
                }
              } else if (parsed.type === 'error' && parsed.error) {
                throw classifyProviderHttpError(keyObj, 529, parsed.error.message || 'Anthropic stream error');
              }
            } catch (parseErr) {
              if (parseErr && typeof parseErr.httpStatus === 'number') throw parseErr;
            }
          }
        }
      } finally {
        if (!streamDone) {
          try { reader.cancel(); } catch (_) {}
        }
      }

      const finalTrimmed = fullText.trim();
      if (!finalTrimmed) {
        const emptyErr = new Error('Stream Claude selesai tetapi teks kosong.');
        emptyErr.httpStatus = 0;
        throw emptyErr;
      }

      keyObj.status = 'active';
      keyObj.lastError = '';
      keyObj.hits = (keyObj.hits || 0) + 1;
      return finalTrimmed;
    } catch (err) {
      if (err && typeof err.httpStatus === 'number') throw err;
      const msg = formatNetworkErrorMessage('anthropic', err, tracker.getReason());
      if (!state.userAbortedChain && !tracker.getReason()) {
        throw classifyProviderHttpError(keyObj, 0, msg);
      }
      const netErr = new Error(msg);
      netErr.httpStatus = 0;
      netErr.aborted = state.userAbortedChain;
      throw netErr;
    } finally {
      tracker.cleanup();
    }
  }

  // ---------------------- 7. DISPATCHER UNIVERSAL LINTAS PROVIDER ----------------------
  async function invokeProviderCall(keyObj, model, promptText, callOpts) {
    const opts = callOpts || {};
    const pMeta = getProviderMeta(keyObj.provider);
    const maxTokens = opts.maxOutputTokens || 8192;

    if (pMeta.adapter === 'gemini') {
      if (opts.useStreaming) {
        return callGeminiStreamOnce(keyObj, model, promptText, opts.thinkingLevel, maxTokens, opts);
      }
      return callGeminiOnce(keyObj, model, promptText, opts.thinkingLevel, maxTokens, opts);
    }

    if (pMeta.adapter === 'anthropic') {
      if (opts.useStreaming) {
        return callAnthropicStreamOnce(keyObj, model, promptText, maxTokens, opts);
      }
      return callAnthropicOnce(keyObj, model, promptText, maxTokens, opts);
    }

    // Default: OpenAI / ChatGPT, OpenRouter, Groq, Custom OpenAI-Compatible
    if (opts.useStreaming) {
      return callOpenAICompatibleStreamOnce(keyObj, model, promptText, maxTokens, opts);
    }
    return callOpenAICompatibleOnce(keyObj, model, promptText, maxTokens, opts);
  }

  // ---------------------- 8. UJI VALIDITAS API KEY LINTAS VENDOR ----------------------
  async function verifyGeminiKeyViaModelsList(keyObj) {
    const cleanKey = sanitizeApiKey(keyObj.key);
    try {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=5&key=' + encodeURIComponent(cleanKey);
      const res = await fetch(url, { method: 'GET' });
      const json = await res.json().catch(function () { return {}; });
      return Boolean(res.ok && Array.isArray(json.models));
    } catch (_) {
      return false;
    }
  }

  /**
   * Membaca daftar model aktif langsung dari endpoint GET /models pada provider
   * OpenAI-Compatible (Groq, OpenRouter, OpenAI, Custom) saat terjadi HTTP 404,
   * lalu menyaring khusus model teks/chat yang benar-benar dapat diakses akun.
   */
  async function discoverActiveOpenAICompatibleModels(keyObj) {
    const pMeta = getProviderMeta(keyObj.provider);
    if (pMeta.adapter !== 'openai-compatible') return [];
    let base = String(keyObj.baseUrl || pMeta.baseUrl || '').trim().replace(/\/+$/, '');
    base = base.replace(/\/chat\/completions$/i, '');
    if (!base) return [];

    const tracker = createTrackedAbortController(12000);
    try {
      const res = await fetch(base + '/models', {
        method: 'GET',
        headers: buildOpenAICompatibleHeaders(keyObj),
        signal: tracker.controller.signal
      });
      if (!res.ok) return [];
      const json = await res.json().catch(function () { return {}; });
      const rows = Array.isArray(json.data) ? json.data : [];
      const excludeRe = /whisper|tts|audio|speech|embed|moderation|guard|vision-preview|dall-e|image|playai|orpheus|safeguard|prompt-guard/i;
      const ids = rows
        .map(function (m) { return m && m.id ? String(m.id).trim() : ''; })
        .filter(function (id) { return id && !excludeRe.test(id); });

      if (keyObj.provider === 'openrouter') {
        const freeOnes = ids.filter(function (id) { return /:free$/i.test(id) || id === 'openrouter/free'; });
        return freeOnes.slice(0, 6);
      }
      ids.sort(function (a, b) {
        const score = function (id) {
          let s = 0;
          if (/gpt-oss|qwen3|llama-4|gpt-6|flash|mini|instant/i.test(id)) s += 5;
          if (/20b|27b|32b|70b|120b|luna|terra/i.test(id)) s += 3;
          return s;
        };
        return score(b) - score(a);
      });
      return ids.slice(0, 6);
    } catch (_) {
      return [];
    } finally {
      tracker.cleanup();
    }
  }

  async function runKeyConnectivityTest(k) {
    if (!k) return;
    const cfg = readCurrentAiConfigFromUI();
    const pMeta = getProviderMeta(k.provider);
    const primaryModel = k.model || (k.provider === 'gemini' ? cfg.model : pMeta.defaultModel) || pMeta.defaultModel;

    k.status = 'testing';
    k.lastError = 'Menguji ' + pMeta.short + ' (' + primaryModel + ')...';
    renderSharedApiKeysTable();
    renderApiKeysTable();

    try {
      await invokeProviderCall(k, primaryModel, 'Balas tepat 1 kata: OK', {
        useStreaming: false,
        thinkingLevel: 'LOW',
        maxOutputTokens: k.provider === 'gemini' ? 1024 : 256,
        isTest: true,
        timeoutMs: 24000,
        allowEmptyOnOk: true
      });
      keyCooldownUntil.delete(k.id);
      U.showToast(k.label + ' (' + pMeta.short + ') AKTIF pada ' + primaryModel + '!', 'success');
    } catch (err) {
      if (err.httpStatus === 503 || err.httpStatus === 529 || err.httpStatus === 404 || err.httpStatus === 400) {
        let probes = (typeof CONST.getFallbackModelsForProvider === 'function'
          ? CONST.getFallbackModelsForProvider(k.provider, primaryModel)
          : (pMeta.fallbackModels || [])
        ).filter(function (m) { return m !== primaryModel; }).slice(0, 3);

        // Jika 404 pada provider OpenAI-Compatible (mis. Groq/OpenRouter), baca daftar /models live
        if (err.httpStatus === 404 && pMeta.adapter === 'openai-compatible') {
          const discovered = await discoverActiveOpenAICompatibleModels(k);
          probes = Array.from(new Set(probes.concat(discovered)))
            .filter(function (m) { return m !== primaryModel; })
            .slice(0, 5);
        }

        let verifiedModel = '';
        for (let i = 0; i < probes.length; i++) {
          try {
            await invokeProviderCall(k, probes[i], 'Balas: OK', {
              useStreaming: false,
              thinkingLevel: 'LOW',
              maxOutputTokens: k.provider === 'gemini' ? 1024 : 256,
              isTest: true,
              timeoutMs: 20000,
              allowEmptyOnOk: true
            });
            verifiedModel = probes[i];
            break;
          } catch (_) {}
        }

        if (verifiedModel) {
          k.status = 'active';
          if (err.httpStatus === 404) {
            k.model = verifiedModel;
            k.lastError = 'Model lama (' + primaryModel + ') 404; otomatis dialihkan ke ' + verifiedModel;
            U.showToast(k.label + ' AKTIF! Model otomatis diperbarui ke ' + verifiedModel + '.', 'success');
          } else {
            k.lastError = primaryModel + ' sibuk (' + err.httpStatus + '); key VALID di ' + verifiedModel;
            U.showToast(k.label + ' VALID (terverifikasi via ' + verifiedModel + ').', 'success');
          }
        } else if (k.provider === 'gemini' && (await verifyGeminiKeyViaModelsList(k))) {
          k.status = 'overloaded';
          k.lastError = 'Key VALID via daftar model; model ' + primaryModel + ' sedang padat (' + err.httpStatus + ').';
          U.showToast(k.label + ' VALID (server model utama sedang padat).', 'warning');
        } else {
          U.showToast(k.label + ': ' + err.message, 'error');
        }
      } else {
        U.showToast(k.label + ': ' + err.message, 'error');
      }
    }

    S.saveLocalDB();
    syncApiKeyHeaderAndConfig();
  }

  async function testSingleApiKey(keyId) {
    if (!state.currentUser || !Array.isArray(state.currentUser.apiKeys)) return;
    const k = state.currentUser.apiKeys.find(function (x) { return x.id === keyId; });
    if (!k) return;
    await runKeyConnectivityTest(k);
  }

  async function testAllApiKeys() {
    if (!state.currentUser || !Array.isArray(state.currentUser.apiKeys) || !state.currentUser.apiKeys.length) {
      U.showToast('Belum ada API Key Pribadi untuk diuji.', 'warning');
      return;
    }
    U.showToast('Menguji ' + state.currentUser.apiKeys.length + ' API Key Pribadi secara paralel...', 'info');
    await Promise.all(state.currentUser.apiKeys.map(function (k) {
      return testSingleApiKey(k.id);
    }));
  }

  async function testSingleSharedApiKey(keyId) {
    if (!isCurrentUserAdmin()) {
      U.showToast('Hanya Admin yang dapat menguji key Pool Bersama Sekolah.', 'warning');
      return;
    }
    const list = ensureNormalizedSharedKeys();
    const k = list.find(function (x) { return x.id === keyId; });
    if (!k) return;
    await runKeyConnectivityTest(k);
  }

  async function testAllSharedApiKeys() {
    if (!isCurrentUserAdmin()) {
      U.showToast('Hanya Admin yang dapat menguji Pool Bersama Sekolah.', 'warning');
      return;
    }
    const list = ensureNormalizedSharedKeys();
    if (!list.length) {
      U.showToast('Belum ada API Key di Pool Bersama Sekolah untuk diuji.', 'warning');
      return;
    }
    U.showToast('Menguji ' + list.length + ' API Key Pool Sekolah secara paralel...', 'info');
    await Promise.all(list.map(function (k) {
      return testSingleSharedApiKey(k.id);
    }));
  }

  // ---------------------- 9. TELEMETRI, ABORT & PENJADWALAN MULTI-PROVIDER ----------------------
  function appendAiLog(line) {
    const box = U.$('ai-execution-log');
    if (!box) return;
    if (box.classList.contains('hidden')) {
      box.classList.remove('hidden');
    }
    const now = new Date().toLocaleTimeString('id-ID', { hour12: false });
    const row = document.createElement('div');
    row.textContent = '[' + now + '] ' + line;
    box.appendChild(row);

    // Batasi maksimal 80 baris log DOM agar streaming panjang / Auto-Chain tetap 60 FPS
    if (box.children && box.children.length > 80) {
      while (box.children.length > 65) {
        box.removeChild(box.firstElementChild);
      }
    }
    box.scrollTop = box.scrollHeight;
  }

  function abortActiveGeneration(silent) {
    if (!state.isGenerating && state.activeAbortControllers.size === 0) return;
    state.userAbortedChain = true;
    state.activeAbortControllers.forEach(function (ctrl) {
      try { ctrl.abort(); } catch (_) {}
    });
    state.activeAbortControllers.clear();
    if (!silent) {
      appendAiLog('⚠ Proses generasi AI dihentikan oleh pengguna.');
      U.showToast('Proses generasi AI dihentikan.', 'warning');
    }
  }

  /**
   * Menentukan urutan model kandidat untuk satu key spesifik.
   */
  function getModelsForKey(keyObj, cfg, stageId, preferredModel) {
    const pMeta = getProviderMeta(keyObj.provider);
    const useSmartRoute = cfg.smartRouting !== false && stageId && CONST.FAST_ROUTING_STAGES.has(stageId);
    let primary = keyObj.model || pMeta.defaultModel;

    if (keyObj.provider === 'gemini') {
      if (preferredModel) {
        primary = preferredModel;
      } else if (useSmartRoute) {
        primary = CONST.FAST_MODEL_PRIMARY || 'gemini-3.5-flash-lite';
      } else {
        primary = keyObj.model || cfg.model || pMeta.defaultModel;
      }
    } else if (useSmartRoute && pMeta.fastModel && !preferredModel) {
      primary = pMeta.fastModel;
    }

    if (cfg.autoFallback === false) return [primary];
    const fallbacks = typeof CONST.getFallbackModelsForProvider === 'function'
      ? CONST.getFallbackModelsForProvider(keyObj.provider, primary)
      : [primary].concat(pMeta.fallbackModels || []);
    return Array.from(new Set(fallbacks));
  }

  /**
   * Mengurutkan kandidat API Key lintas provider & sumber (Hybrid Pool):
   * 1) Hindari key invalid & saldo habis (kecuali tidak ada pilihan lain)
   * 2) Hormati keyPriority ('personal-first' | 'shared-first' | 'parallel-mix')
   * 3) Hormati preferProvider (jika bukan 'auto') dengan opsi Cross-Provider Failover
   * 4) Utamakan key yang tidak cooldown -> inFlight paling kecil -> urutan Round-Robin
   */
  function getPrioritizedKeyOrder(pool, cfg, offset, keyPriority) {
    const now = Date.now();
    const baseIdx = cfg.strategy === 'round-robin' ? ((cfg.rrIndex || 0) % pool.length) : 0;
    const startIdx = (baseIdx + (Number(offset) || 0)) % pool.length;
    const prefer = cfg.preferProvider || 'auto';
    const allowCross = cfg.crossProviderFallback !== false;
    const prio = keyPriority || resolveEffectiveKeyPriority(cfg);

    const indexed = [];
    for (let i = 0; i < pool.length; i++) {
      const idx = (startIdx + i) % pool.length;
      const k = pool[idx];
      const coolUntil = keyCooldownUntil.get(k.id) || 0;
      const prov = k.provider || 'gemini';
      const scope = k.scope === 'shared' ? 'shared' : 'personal';
      let scopeRank = 0;
      if (prio === 'personal-first') scopeRank = scope === 'personal' ? 0 : 1;
      else if (prio === 'shared-first') scopeRank = scope === 'shared' ? 0 : 1;

      indexed.push({
        keyObj: k,
        poolIdx: idx,
        rrRank: i,
        scope: scope,
        scopeRank: scopeRank,
        provider: prov,
        matchesPrefer: prefer === 'auto' || prov === prefer,
        isDead: k.status === 'invalid' || k.status === 'quota_empty',
        inCooldown: coolUntil > now,
        cooldownRem: Math.max(0, coolUntil - now),
        inFlight: keyInFlight.get(k.id) || 0
      });
    }

    let usable = indexed.filter(function (x) { return !x.isDead; });
    if (!usable.length) usable = indexed;

    if (prefer !== 'auto' && !allowCross) {
      const strictlyPreferred = usable.filter(function (x) { return x.matchesPrefer; });
      if (strictlyPreferred.length) usable = strictlyPreferred;
    }

    usable.sort(function (a, b) {
      if (prio !== 'parallel-mix' && a.scopeRank !== b.scopeRank) {
        return a.scopeRank - b.scopeRank;
      }
      if (prefer !== 'auto' && a.matchesPrefer !== b.matchesPrefer) {
        return a.matchesPrefer ? -1 : 1;
      }
      if (a.inCooldown !== b.inCooldown) return a.inCooldown ? 1 : -1;
      if (a.inFlight !== b.inFlight) return a.inFlight - b.inFlight;
      if (a.inCooldown && b.inCooldown && a.cooldownRem !== b.cooldownRem) {
        return a.cooldownRem - b.cooldownRem;
      }
      return a.rrRank - b.rrRank;
    });

    return usable;
  }

  /**
   * Menjalankan 1 percobaan (streaming + fallback non-stream jika stream kosong)
   * sambil memperbarui status inFlight, cooldown, dan log kuota harian Pool Sekolah.
   */
  async function attemptSingleKeyModel(entry, model, promptText, cfg, opts) {
    const keyObj = entry.keyObj;
    const pMeta = getProviderMeta(keyObj.provider);
    const isShared = keyObj.scope === 'shared';
    const isTurbo = cfg.turboMode !== false;
    const useSmartRoute = cfg.smartRouting !== false && opts.stageId && CONST.FAST_ROUTING_STAGES.has(opts.stageId);
    const baseThink = (isTurbo && useSmartRoute) ? 'MINIMAL' : (isTurbo ? 'LOW' : (cfg.thinkingLevel || 'LOW'));
    const modelThink = /lite/i.test(model) ? 'MINIMAL' : (baseThink === 'MINIMAL' ? 'LOW' : baseThink);
    const useStreaming = opts.useStreaming !== false;
    const maxTokens = opts.maxOutputTokens || (isTurbo ? 8192 : 14336);
    const tagPrefix = opts.stageTag ? ('[' + opts.stageTag + '] ') : '';
    const displayLabel = (keyObj.label || (pMeta.short + ' #' + (entry.poolIdx + 1))) + (isShared ? ' [Sekolah]' : '');
    const tStart = performance.now();

    if (typeof opts.onStatus === 'function') {
      opts.onStatus({
        provider: pMeta.short,
        model: model,
        keyLabel: displayLabel,
        scope: isShared ? 'shared' : 'personal',
        phase: 'connecting'
      });
    }

    appendAiLog(
      tagPrefix +
      (useStreaming ? '⚡ Stream ' : 'Memanggil ') +
      pMeta.short + ' / ' + model +
      ' via [' + displayLabel + ']' +
      (isShared && !isCurrentUserAdmin() ? '' : (' (' + maskKey(keyObj.key) + ')')) + '...'
    );

    keyInFlight.set(keyObj.id, (keyInFlight.get(keyObj.id) || 0) + 1);
    try {
      let output;
      const isSlowTtfbModel = keyObj.provider === 'anthropic' ||
        (keyObj.provider === 'openai' && /^(gpt-6|gpt-5|o1|o3|o4)/i.test(model));
      const ttfbMs = opts.ttfbTimeoutMs || (isSlowTtfbModel ? 45000 : 28000);
      const stallMs = opts.stallTimeoutMs || 28000;
      const hardCapMs = opts.hardCapMs || 210000;
      if (useStreaming) {
        try {
          output = await invokeProviderCall(keyObj, model, promptText, {
            useStreaming: true,
            thinkingLevel: modelThink,
            maxOutputTokens: maxTokens,
            ttfbTimeoutMs: ttfbMs,
            stallTimeoutMs: stallMs,
            hardCapMs: hardCapMs,
            onChunk: opts.onChunk,
            onThinking: opts.onThinking
          });
        } catch (streamErr) {
          const canNonStreamFallback = !state.userAbortedChain &&
            !streamErr.aborted &&
            (!streamErr.httpStatus || streamErr.httpStatus === 0) &&
            !/Timeout|berhenti|CORS|file:\/\//i.test(streamErr.message || '');

          if (canNonStreamFallback) {
            appendAiLog(tagPrefix + 'Stream kosong pada ' + displayLabel + '. Fallback ke mode standar...');
            output = await invokeProviderCall(keyObj, model, promptText, {
              useStreaming: false,
              thinkingLevel: modelThink,
              maxOutputTokens: maxTokens,
              timeoutMs: 65000,
              onThinking: opts.onThinking
            });
          } else {
            throw streamErr;
          }
        }
      } else {
        output = await invokeProviderCall(keyObj, model, promptText, {
          useStreaming: false,
          thinkingLevel: modelThink,
          maxOutputTokens: maxTokens,
          timeoutMs: 65000,
          onThinking: opts.onThinking
        });
      }

      const sec = ((performance.now() - tStart) / 1000).toFixed(1);
      keyCooldownUntil.delete(keyObj.id);
      const poolLen = Math.max(1, Number(opts.poolLength) || 1);
      cfg.rrIndex = (entry.poolIdx + 1) % poolLen;

      // Catat pemakaian jatah harian bila memakai Pool Bersama Sekolah
      if (isShared && S && typeof S.recordTeacherSharedKeyUsage === 'function' && state.currentUser) {
        S.recordTeacherSharedKeyUsage(state.currentUser.id);
      }

      scheduleDebouncedSave();
      appendAiLog(tagPrefix + 'SUKSES (' + sec + ' dtk) via [' + displayLabel + '] • ' + pMeta.short + ' (' + model + ').');
      return output;
    } catch (err) {
      if (err.httpStatus === 429 && !err.isBilling) {
        keyCooldownUntil.set(keyObj.id, Date.now() + 18000);
      } else if (err.httpStatus === 503 || err.httpStatus === 529) {
        keyCooldownUntil.set(keyObj.id, Date.now() + 5500);
      }
      throw err;
    } finally {
      const curFlight = keyInFlight.get(keyObj.id) || 1;
      if (curFlight <= 1) keyInFlight.delete(keyObj.id);
      else keyInFlight.set(keyObj.id, curFlight - 1);
    }
  }

  /**
   * Mesin eksekusi utama Multi-Provider AI (Hybrid Pool + 2-Pass Smart Failover):
   * - Menggabungkan API Key Pribadi Guru + Pool Bersama Sekolah (Admin)
   * - Menegakkan kuota harian guru secara live sebelum memanggil key sekolah
   * - Pass 1: Pindah cepat lintas key & provider sesuai prioritas
   * - Pass 2: Auto Model-Fallback mendalam pada key sehat bila semua percobaan Pass 1 gagal
   */
  async function executeWithMultiKeyPool(promptText, execOpts) {
    const opts = execOpts || {};
    if (!state.currentUser) {
      throw new Error('Silakan login terlebih dahulu.');
    }

    const poolInfo = getEffectiveKeyPool();
    const pool = poolInfo.keys;
    if (!pool.length) {
      if (poolInfo.quota && poolInfo.quota.isExhausted && poolInfo.enabledSharedKeys.length > 0) {
        throw new Error(
          'Jatah harian Pool Bersama Sekolah Anda hari ini sudah habis (' +
          poolInfo.quota.usedToday + '/' + poolInfo.quota.limit +
          ' req). Silakan tambahkan API Key Pribadi di menu "6. Multi-API Key AI" agar bisa langsung melanjutkan.'
        );
      }
      throw new Error(
        'Belum ada API Key AI yang tersedia! Tambahkan API Key Pribadi di menu "6. Multi-API Key AI" atau minta Admin mengisi Pool Bersama Sekolah.'
      );
    }

    const cfg = readCurrentAiConfigFromUI();
    const orderedKeys = getPrioritizedKeyOrder(pool, cfg, opts.preferredKeyOffset || 0, poolInfo.priority);
    const callOpts = Object.assign({}, opts, { poolLength: pool.length });
    const tagPrefix = opts.stageTag ? ('[' + opts.stageTag + '] ') : '';
    const triedPairs = new Set();
    let lastError = null;
    let skippedByQuota = false;

    const isSharedKeyAllowedNow = function (keyObj) {
      if (keyObj.scope !== 'shared' || isCurrentUserAdmin()) return true;
      const liveQ = getCurrentQuotaStatus();
      if (!liveQ.poolEnabled || liveQ.isExhausted) {
        skippedByQuota = true;
        return false;
      }
      return true;
    };

    // --- PASS 1: Coba model utama pada setiap key (pindah cepat lintas key & provider) ---
    for (let i = 0; i < orderedKeys.length; i++) {
      if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
      const entry = orderedKeys[i];
      if (!isSharedKeyAllowedNow(entry.keyObj)) {
        appendAiLog(tagPrefix + 'Melewati ' + entry.keyObj.label + ' [Sekolah] karena jatah harian sudah tercapai.');
        continue;
      }

      const models = getModelsForKey(entry.keyObj, cfg, opts.stageId, opts.preferredModel);
      const primaryModel = models[0];
      const pairKey = entry.keyObj.id + '::' + primaryModel;
      triedPairs.add(pairKey);

      try {
        return await attemptSingleKeyModel(entry, primaryModel, promptText, cfg, callOpts);
      } catch (err) {
        if (state.userAbortedChain || err.aborted) {
          throw new Error('Proses dihentikan oleh pengguna.');
        }
        lastError = err;
        appendAiLog(tagPrefix + 'Gagal (' + (err.httpStatus || 'NET') + ') pada ' + entry.keyObj.label + ': ' + err.message);

        // Jika model 404/400 pada key ini, coba 1 model cadangan di key yang sama sebelum lompat
        if ((err.httpStatus === 404 || err.httpStatus === 400) && cfg.autoFallback !== false && models.length > 1) {
          const altModel = models[1];
          triedPairs.add(entry.keyObj.id + '::' + altModel);
          appendAiLog(tagPrefix + 'Model ' + primaryModel + ' tidak tersedia, mencoba ' + altModel + ' pada ' + entry.keyObj.label + '...');
          try {
            return await attemptSingleKeyModel(entry, altModel, promptText, cfg, callOpts);
          } catch (errAlt) {
            if (state.userAbortedChain || errAlt.aborted) throw new Error('Proses dihentikan oleh pengguna.');
            lastError = errAlt;
            appendAiLog(tagPrefix + 'Cadangan gagal pada ' + entry.keyObj.label + ': ' + errAlt.message);
          }
        }

        if (i + 1 < orderedKeys.length) {
          const nextMeta = getProviderMeta(orderedKeys[i + 1].keyObj.provider);
          appendAiLog(tagPrefix + 'Beralih ke [' + orderedKeys[i + 1].keyObj.label + '] (' + nextMeta.short + ')...');
          await U.delayMs(180);
        }
      }
    }

    // --- PASS 2: Auto Model-Fallback mendalam untuk key sehat yang sebelumnya padat/timeout ---
    if (cfg.autoFallback !== false && !state.userAbortedChain) {
      for (let i = 0; i < orderedKeys.length; i++) {
        if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
        const entry = orderedKeys[i];
        const k = entry.keyObj;
        if (k.status === 'invalid' || k.status === 'quota_empty' || k.status === 'network_error') {
          continue;
        }
        if (!isSharedKeyAllowedNow(k)) continue;

        const models = getModelsForKey(k, cfg, opts.stageId, opts.preferredModel);
        for (let m = 0; m < models.length; m++) {
          if (state.userAbortedChain) throw new Error('Proses dihentikan oleh pengguna.');
          const pairKey = k.id + '::' + models[m];
          if (triedPairs.has(pairKey)) continue;
          triedPairs.add(pairKey);

          appendAiLog(tagPrefix + 'Auto-Fallback mendalam -> ' + models[m] + ' via [' + k.label + ']...');
          try {
            return await attemptSingleKeyModel(entry, models[m], promptText, cfg, callOpts);
          } catch (errFb) {
            if (state.userAbortedChain || errFb.aborted) throw new Error('Proses dihentikan oleh pengguna.');
            lastError = errFb;
            appendAiLog(tagPrefix + 'Fallback gagal (' + (errFb.httpStatus || 'NET') + '): ' + errFb.message);
            if (errFb.httpStatus === 401 || errFb.httpStatus === 403 || errFb.isBilling) break;
            await U.delayMs(200);
          }
        }
      }
    }

    scheduleDebouncedSave();
    if (!lastError && skippedByQuota) {
      const q = getCurrentQuotaStatus();
      throw new Error(
        'Jatah harian Pool Bersama Sekolah habis (' + q.usedToday + '/' + q.limit +
        ' req). Tambahkan API Key Pribadi di menu "6. Multi-API Key AI" untuk melanjutkan.'
      );
    }
    throw lastError || new Error('Semua API Key gagal memproses permintaan.');
  }

  // ---------------------- 10. EKSPOR NAMESPACE & HANDLER GLOBAL ----------------------
  // Tetap menggunakan nama AG.gemini agar kompatibel 100% dengan js/05-pipeline.js & js/07-main.js
  AG.gemini = {
    sanitizeApiKey: sanitizeApiKey,
    maskKey: maskKey,
    detectProviderDetails: detectProviderDetails,
    detectProviderFromKey: detectProviderFromKey,
    toggleNewKeyVisibility: toggleNewKeyVisibility,
    toggleSharedKeyVisibility: toggleSharedKeyVisibility,
    isCurrentUserAdmin: isCurrentUserAdmin,
    getEffectiveKeyPool: getEffectiveKeyPool,
    readCurrentAiConfigFromUI: readCurrentAiConfigFromUI,
    toggleTurboMode: toggleTurboMode,
    syncApiKeyHeaderAndConfig: syncApiKeyHeaderAndConfig,
    flushPendingSave: flushPendingSave,
    renderSharedApiKeysTable: renderSharedApiKeysTable,
    renderApiKeysTable: renderApiKeysTable,
    onNewKeyInputDetect: onNewKeyInputDetect,
    onNewKeyProviderChange: onNewKeyProviderChange,
    onSharedKeyInputDetect: onSharedKeyInputDetect,
    onSharedKeyProviderChange: onSharedKeyProviderChange,
    addSingleApiKey: addSingleApiKey,
    addBulkApiKeys: addBulkApiKeys,
    addSingleSharedApiKey: addSingleSharedApiKey,
    addBulkSharedApiKeys: addBulkSharedApiKeys,
    saveSharedPoolPolicy: saveSharedPoolPolicy,
    toggleSharedApiKeyEnabled: toggleSharedApiKeyEnabled,
    updateSharedApiKeyModel: updateSharedApiKeyModel,
    deleteSharedApiKey: deleteSharedApiKey,
    resetAllSharedApiKeyStatus: resetAllSharedApiKeyStatus,
    resetSharedUsageQuotaToday: resetSharedUsageQuotaToday,
    updateApiKeyModel: updateApiKeyModel,
    openEditApiKeyModal: openEditApiKeyModal,
    onModalKeyProviderChange: onModalKeyProviderChange,
    saveEditedApiKey: saveEditedApiKey,
    deleteApiKey: deleteApiKey,
    resetAllApiKeyStatus: resetAllApiKeyStatus,
    saveApiKeyPoolToServer: saveApiKeyPoolToServer,
    testSingleApiKey: testSingleApiKey,
    testAllApiKeys: testAllApiKeys,
    testSingleSharedApiKey: testSingleSharedApiKey,
    testAllSharedApiKeys: testAllSharedApiKeys,
    appendAiLog: appendAiLog,
    abortActiveGeneration: abortActiveGeneration,
    executeWithMultiKeyPool: executeWithMultiKeyPool
  };

  Object.assign(window, {
    toggleTurboMode: toggleTurboMode,
    toggleNewKeyVisibility: toggleNewKeyVisibility,
    toggleSharedKeyVisibility: toggleSharedKeyVisibility,
    onNewKeyInputDetect: onNewKeyInputDetect,
    onNewKeyProviderChange: onNewKeyProviderChange,
    onSharedKeyInputDetect: onSharedKeyInputDetect,
    onSharedKeyProviderChange: onSharedKeyProviderChange,
    addSingleApiKey: addSingleApiKey,
    addBulkApiKeys: addBulkApiKeys,
    addSingleSharedApiKey: addSingleSharedApiKey,
    addBulkSharedApiKeys: addBulkSharedApiKeys,
    saveSharedPoolPolicy: saveSharedPoolPolicy,
    toggleSharedApiKeyEnabled: toggleSharedApiKeyEnabled,
    updateSharedApiKeyModel: updateSharedApiKeyModel,
    deleteSharedApiKey: deleteSharedApiKey,
    resetAllSharedApiKeyStatus: resetAllSharedApiKeyStatus,
    resetSharedUsageQuotaToday: resetSharedUsageQuotaToday,
    updateApiKeyModel: updateApiKeyModel,
    openEditApiKeyModal: openEditApiKeyModal,
    onModalKeyProviderChange: onModalKeyProviderChange,
    saveEditedApiKey: saveEditedApiKey,
    deleteApiKey: deleteApiKey,
    resetAllApiKeyStatus: resetAllApiKeyStatus,
    saveApiKeyPoolToServer: saveApiKeyPoolToServer,
    testSingleApiKey: testSingleApiKey,
    testAllApiKeys: testAllApiKeys,
    testSingleSharedApiKey: testSingleSharedApiKey,
    testAllSharedApiKeys: testAllSharedApiKeys,
    abortActiveGeneration: abortActiveGeneration
  });
})(window);
