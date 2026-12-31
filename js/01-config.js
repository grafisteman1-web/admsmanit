/* ============================================================================
   AdminGuru Pro 2026 — js/01-config.js
   Cara A: Classic Script dengan namespace global window.AG
   Tanggung jawab:
   - Konstanta penyimpanan lokal/cloud (kompatibel penuh dengan data v3 lama)
   - Daftar 9 tahap Pipeline Perangkat Ajar (CP → ATP → ... → ASAS 1 & 2)
   - Katalog Multi-Provider AI (Opsi A):
       1. Google Gemini (AIza... / AQ....)
       2. OpenAI / ChatGPT (sk-... / sk-proj-...)
       3. Anthropic / Claude (sk-ant-...)
       4. OpenAI-Compatible: OpenRouter (sk-or-...), Groq (gsk_...), Custom/DeepSeek/Ollama
   - Deteksi otomatis provider dari prefix API Key & normalisasi entry key lama
   - Konfigurasi bawaan Kalender 2026/2027, Regulasi BKPDM 020/2026, Akun & DB
   - Inisialisasi state runtime bersama (AG.state)
   ============================================================================ */
(function (window) {
  'use strict';

  // Inisialisasi namespace tunggal agar seluruh file js/*.js saling terhubung
  const AG = (window.AG = window.AG || {});

  // Kunci penyimpanan LocalStorage (tetap v3 agar data guru/murid/arsip lama utuh)
  const STORAGE_KEYS = {
    DATA: 'adminguru_pro_2026_db_v3',
    SESSION: 'adminguru_pro_2026_session_v3',
    FB_CONFIG: 'adminguru_pro_2026_fb_config_v3'
  };

  // Definisi 9 tahap administrasi guru berantai (Kurikulum Nasional 2026/2027)
  const PIPELINE_STAGES = [
    {
      id: 'cp',
      step: 1,
      short: 'CP',
      title: 'Capaian Pembelajaran (CP)',
      desc: 'Pemetaan elemen Capaian Pembelajaran sesuai acuan Kepka BKPDM No. 020/2026 (perubahan Kepka BSKAP No. 046/H/KR/2025) beserta 8 Dimensi Profil Lulusan.',
      deps: ['Regulasi 2026/2027', 'Konteks Mapel/Fase']
    },
    {
      id: 'atp',
      step: 2,
      short: 'ATP',
      title: 'Alur Tujuan Pembelajaran (ATP)',
      desc: 'Pengolahan CP menjadi Alur Tujuan Pembelajaran (TP) logis dengan kode TP, lingkup materi, alokasi JP persis kalender, dan rencana asesmen.',
      deps: ['Tahap 1: CP', 'Kalender Pendidikan (Total JP)']
    },
    {
      id: 'prota',
      step: 3,
      short: 'PROTA',
      title: 'Program Tahunan (PROTA)',
      desc: 'Distribusi resmi alokasi waktu (JP & jumlah pertemuan) seluruh TP pada Semester 1 dan Semester 2 sesuai kalender efektif sekolah.',
      deps: ['Tahap 2: ATP', 'Kalender Sem 1 & Sem 2']
    },
    {
      id: 'promes',
      step: 4,
      short: 'PROMES',
      title: 'Program Semester (PROMES)',
      desc: 'Matriks jadwal 30 minggu penuh warna (otomatis Landscape di DOCX/PDF) + rincian jadwal & JP per pertemuan yang 100% sinkron dengan status EF/STS/ASAS/LB/KG.',
      deps: ['Tahap 3: PROTA', 'Matriks Minggu Efektif (EF)']
    },
    {
      id: 'silabus',
      step: 5,
      short: 'Silabus',
      title: 'Silabus / Perencanaan Pembelajaran',
      desc: 'Perencanaan pembelajaran utuh Semester 1 & 2 mencakup TP, materi pokok, pengalaman belajar Deep Learning, asesmen, dan sumber belajar.',
      deps: ['Tahap 2: ATP', 'Tahap 4: PROMES']
    },
    {
      id: 'modul',
      step: 6,
      short: 'Modul Ajar',
      title: 'Modul Ajar / RPP Mendalam (1 Tahun)',
      desc: 'Menyusun Kompilasi Modul Ajar 1 Tahun Penuh (Sem 1 & 2) otomatis mempelajari seluruh TP/Materi dari Silabus, lengkap dengan diferensiasi murid, Deep Learning, dan rubrik 4 skala.',
      deps: ['Tahap 5: Silabus (Utama)', 'Tahap 2/4: ATP & PROMES', 'Data Murid Rombel', 'Kalender JP']
    },
    {
      id: 'lkpd',
      step: 7,
      short: 'LKPD',
      title: 'LKPD Menarik & Kontekstual',
      desc: 'Lembar Kerja Peserta Didik siap pakai berisi pemantik dunia nyata, misi kolaboratif, tabel kerja isian siswa, tantangan HOTS, refleksi, dan rubrik.',
      deps: ['Tahap 6: Modul Ajar', 'Data Murid Rombel']
    },
    {
      id: 'quiz',
      step: 8,
      short: 'Quiz & PH',
      title: 'Soal Quiz & Penilaian Harian',
      desc: 'Paket asesmen formatif & sumatif harian lengkap dengan kisi-kisi, naskah soal PG & Uraian HOTS, kunci jawaban, pembahasan, dan pedoman skor.',
      deps: ['Tahap 2: ATP', 'Tahap 6: Modul Ajar']
    },
    {
      id: 'asas',
      step: 9,
      short: 'ASAS 1 & 2',
      title: 'Soal Sumatif ASAS Semester 1 & 2',
      desc: 'Naskah resmi Asesmen Sumatif Akhir Semester (Semester 1 & Semester 2) lengkap dengan kisi-kisi LOTS/MOTS/HOTS, naskah soal, kunci, dan rubrik nilai.',
      deps: ['Tahap 2: ATP', 'Tahap 3: PROTA', 'Tahap 4: PROMES']
    }
  ];

  // ---------------------- KATALOG MULTI-PROVIDER AI (OPSI A) ----------------------
  const AI_PROVIDER_ORDER = ['gemini', 'openai', 'anthropic', 'openrouter', 'groq', 'compatible'];

  const AI_PROVIDERS = {
    gemini: {
      id: 'gemini',
      name: 'Google Gemini',
      short: 'Gemini',
      adapter: 'gemini',
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      keyPlaceholder: 'AIza... atau AQ.... (Google AI Studio / Vertex)',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      requiresLiveServer: false,
      defaultModel: 'gemini-3.5-flash-lite',
      fastModel: 'gemini-3.5-flash-lite',
      models: [
        { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (Tercepat • Direkomendasikan)' },
        { id: 'gemini-3.6-flash', label: 'gemini-3.6-flash (Cepat & Seimbang)' },
        { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash (Kualitas Tertinggi)' },
        { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite (Ringan)' },
        { id: 'gemini-2.5-flash-lite', label: 'gemini-2.5-flash-lite (Cadangan Stabil)' },
        { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash (Stabil)' }
      ],
      fallbackModels: [
        'gemini-3.5-flash-lite',
        'gemini-3.6-flash',
        'gemini-3.8-flash',
        'gemini-3.1-flash-lite',
        'gemini-2.5-flash-lite'
      ]
    },
    openai: {
      id: 'openai',
      name: 'OpenAI (ChatGPT)',
      short: 'ChatGPT',
      adapter: 'openai-compatible',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      keyPlaceholder: 'sk-proj-... (Secret Key OpenAI, BUKAN key_...)',
      baseUrl: 'https://api.openai.com/v1',
      requiresLiveServer: true,
      defaultModel: 'gpt-6-luna',
      fastModel: 'gpt-6-luna',
      models: [
        { id: 'gpt-6-luna', label: 'gpt-6-luna (Tercepat & Paling Hemat)' },
        { id: 'gpt-6.1-terra', label: 'gpt-6.1-terra (Cepat & Rapi untuk Dokumen)' },
        { id: 'gpt-6.2-sol', label: 'gpt-6.2-sol (Pedagogis & Penalaran Tinggi)' },
        { id: 'gpt-6.1-sol', label: 'gpt-6.1-sol (Seimbang & Presisi)' },
        { id: 'gpt-5.6-luna', label: 'gpt-5.6-luna (Cadangan Hemat)' }
      ],
      fallbackModels: ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-5.6-luna']
    },
    anthropic: {
      id: 'anthropic',
      name: 'Anthropic (Claude)',
      short: 'Claude',
      adapter: 'anthropic',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      keyPlaceholder: 'sk-ant-api03-... (Secret Key Anthropic Console)',
      baseUrl: 'https://api.anthropic.com/v1',
      apiVersion: '2023-06-01',
      requiresLiveServer: true,
      defaultModel: 'claude-haiku-5-5',
      fastModel: 'claude-haiku-5-5',
      models: [
        { id: 'claude-haiku-5-5', label: 'claude-haiku-5-5 (Tercepat & Sangat Hemat)' },
        { id: 'claude-sonnet-5-6', label: 'claude-sonnet-5-6 (Terbaru • Pedagogis & Mendalam)' },
        { id: 'claude-sonnet-5-5', label: 'claude-sonnet-5-5 (Stabil & Detail)' },
        { id: 'claude-sonnet-4-6', label: 'claude-sonnet-4-6 (Cadangan Stabil)' },
        { id: 'claude-haiku-4-5', label: 'claude-haiku-4-5 (Cadangan Ringan)' }
      ],
      fallbackModels: [
        'claude-haiku-5-5',
        'claude-sonnet-5-6',
        'claude-sonnet-5-5',
        'claude-haiku-4-5'
      ]
    },
    openrouter: {
      id: 'openrouter',
      name: 'OpenRouter (Multi-Model)',
      short: 'OpenRouter',
      adapter: 'openai-compatible',
      badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
      keyPlaceholder: 'sk-or-v1-... (OpenRouter API)',
      baseUrl: 'https://openrouter.ai/api/v1',
      requiresLiveServer: true,
      defaultModel: 'openrouter/free',
      fastModel: 'openrouter/free',
      models: [
        { id: 'openrouter/free', label: 'openrouter/free (Router Model Gratis Otomatis)' },
        { id: 'google/gemma-4-31b-it:free', label: 'google/gemma-4-31b-it:free (Gemma 4 31B Gratis)' },
        { id: 'google/gemma-4-26b-a4b-it:free', label: 'google/gemma-4-26b-a4b-it:free (Gemma 4 Cepat Gratis)' },
        { id: 'z-ai/glm-5.3:free', label: 'z-ai/glm-5.3:free (GLM 5.3 Gratis)' },
        { id: 'google/gemini-2.5-flash', label: 'google/gemini-2.5-flash (Berbayar • Cepat)' },
        { id: 'deepseek/deepseek-chat', label: 'deepseek/deepseek-chat (Berbayar • Ekonomis)' }
      ],
      fallbackModels: [
        'openrouter/free',
        'google/gemma-4-26b-a4b-it:free',
        'google/gemma-4-31b-it:free',
        'google/gemini-2.5-flash'
      ]
    },
    groq: {
      id: 'groq',
      name: 'Groq (Super Cepat)',
      short: 'Groq',
      adapter: 'openai-compatible',
      badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
      keyPlaceholder: 'gsk_... (Groq Cloud API)',
      baseUrl: 'https://api.groq.com/openai/v1',
      requiresLiveServer: true,
      defaultModel: 'openai/gpt-oss-120b',
      fastModel: 'openai/gpt-oss-20b',
      models: [
        { id: 'openai/gpt-oss-20b', label: 'openai/gpt-oss-20b (~1000 t/s • Pengganti Llama 3.1 8B)' },
        { id: 'openai/gpt-oss-120b', label: 'openai/gpt-oss-120b (~500 t/s • Pengganti Llama 3.3 70B)' },
        { id: 'qwen/qwen3.8-27b', label: 'qwen/qwen3.8-27b (~450 t/s • Qwen 3.8 Terbaru)' }
      ],
      fallbackModels: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b']
    },
    compatible: {
      id: 'compatible',
      name: 'Custom OpenAI-Compatible',
      short: 'Custom API',
      adapter: 'openai-compatible',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
      keyPlaceholder: 'API Key DeepSeek / Mistral / Together / Ollama',
      baseUrl: 'https://api.deepseek.com/v1',
      requiresLiveServer: true,
      defaultModel: 'deepseek-chat',
      fastModel: 'deepseek-chat',
      models: [
        { id: 'deepseek-chat', label: 'deepseek-chat (DeepSeek V3)' },
        { id: 'mistral-small-latest', label: 'mistral-small-latest (Mistral)' },
        { id: 'llama3.2', label: 'llama3.2 (Ollama Lokal)' }
      ],
      fallbackModels: ['deepseek-chat']
    }
  };

  // Tetap pertahankan alias konstanta Gemini untuk kompatibilitas modul lain
  const FALLBACK_MODELS = AI_PROVIDERS.gemini.fallbackModels.slice();

  // Tahap berbasis pola/tabel yang dialihkan ke model kilat saat Smart Model Routing aktif
  const FAST_ROUTING_STAGES = new Set(['prota', 'promes', 'silabus', 'lkpd', 'quiz']);
  const FAST_MODEL_PRIMARY = AI_PROVIDERS.gemini.fastModel;

  /**
   * Membersihkan string mentah API Key (mendukung format .env, "export ...",
   * "Label: token", "Bearer token", maupun spasi/tanda kutip tak terlihat).
   */
  function cleanRawKeyToken(rawKey) {
    let k = String(rawKey || '').trim();
    k = k.replace(/^export\s+/i, '');
    k = k.replace(/^\d+[.)]\s+/, '');
    if (
      !/^(AIza|AQ\.|sk-|gsk_|xai-|csk-|pplx-|nvapi-|fw_|tgp_v1_)/i.test(k) &&
      /^[A-Za-z0-9_ .\-()]{1,40}\s*[:=]\s*\S/.test(k)
    ) {
      k = k.replace(/^[A-Za-z0-9_ .\-()]{1,40}\s*[:=]\s*/, '');
    }
    k = k.replace(/^Bearer\s+/i, '');
    return k.replace(/[\u200B-\u200D\uFEFF\r\n\t\s"'`,;]/g, '').trim();
  }

  /**
   * Mendeteksi detail provider AI secara presisi berdasarkan pola prefiks resmi.
   * Tidak lagi memaksa semua token asing jatuh ke 'gemini' (confident: false jika tidak dikenali).
   */
  function detectProviderDetails(rawKey) {
    const k = cleanRawKeyToken(rawKey);
    if (!k) {
      return {
        provider: null,
        confident: false,
        vendorName: '',
        suggestedBaseUrl: '',
        suggestedModel: '',
        invalidReason: ''
      };
    }

    // 0. Deteksi dini kesalahan salin yang paling sering menyebabkan HTTP 401
    if (/^key_[A-Za-z0-9_-]{8,}$/i.test(k)) {
      return {
        provider: null,
        confident: false,
        vendorName: '',
        suggestedBaseUrl: '',
        suggestedModel: '',
        invalidReason: 'Ini adalah Key ID (key_...), BUKAN Secret API Key! Di OpenAI Platform buat key baru lalu salin token yang berawalan sk-proj-...'
      };
    }
    if (/^apikey_[A-Za-z0-9_-]{8,}$/i.test(k)) {
      return {
        provider: null,
        confident: false,
        vendorName: '',
        suggestedBaseUrl: '',
        suggestedModel: '',
        invalidReason: 'Ini adalah Key ID Anthropic (apikey_...), BUKAN Secret Key! Salin Secret Key Claude yang berawalan sk-ant-api03-...'
      };
    }
    if (/^(org|proj|user|sess|ws)_[A-Za-z0-9_-]{6,}$/i.test(k) || /^org-[A-Za-z0-9]{10,}$/i.test(k)) {
      return {
        provider: null,
        confident: false,
        vendorName: '',
        suggestedBaseUrl: '',
        suggestedModel: '',
        invalidReason: 'Token ini adalah ID Organisasi/Proyek, bukan Secret API Key (sk-proj-... / sk-ant-... / AIza...).'
      };
    }
    if (/\*{3,}|\.{3,}/.test(k)) {
      return {
        provider: null,
        confident: false,
        vendorName: '',
        suggestedBaseUrl: '',
        suggestedModel: '',
        invalidReason: 'API Key masih tersamarkan (berisi **** atau ...). Secret Key hanya tampil utuh sekali saat dibuat — silakan klik "Create new secret key".'
      };
    }

    // 1. Anthropic Claude (sk-ant-...)
    if (/^sk-ant-/i.test(k)) {
      return {
        provider: 'anthropic',
        confident: true,
        vendorName: 'Anthropic (Claude)',
        suggestedBaseUrl: '',
        suggestedModel: AI_PROVIDERS.anthropic.defaultModel
      };
    }

    // 2. OpenRouter (sk-or-...)
    if (/^sk-or-/i.test(k)) {
      return {
        provider: 'openrouter',
        confident: true,
        vendorName: 'OpenRouter',
        suggestedBaseUrl: '',
        suggestedModel: AI_PROVIDERS.openrouter.defaultModel
      };
    }

    // 3. Groq Cloud (gsk_...)
    if (/^gsk_/i.test(k)) {
      return {
        provider: 'groq',
        confident: true,
        vendorName: 'Groq Cloud',
        suggestedBaseUrl: '',
        suggestedModel: AI_PROVIDERS.groq.defaultModel
      };
    }

    // 4. Google Gemini (AIza... atau AQ....)
    if (/^(AIza|AQ\.)/.test(k)) {
      return {
        provider: 'gemini',
        confident: true,
        vendorName: 'Google Gemini',
        suggestedBaseUrl: '',
        suggestedModel: AI_PROVIDERS.gemini.defaultModel
      };
    }

    // 5. OpenAI modern (sk-proj-, sk-svcacct-, sk-admin-, sk-none-)
    if (/^sk-(proj|svcacct|admin|none)-/i.test(k)) {
      return {
        provider: 'openai',
        confident: true,
        vendorName: 'OpenAI (ChatGPT)',
        suggestedBaseUrl: '',
        suggestedModel: AI_PROVIDERS.openai.defaultModel
      };
    }

    // 6. DeepSeek (sk- diikuti tepat 32 karakter hex huruf kecil)
    if (/^sk-[0-9a-f]{32}$/.test(k)) {
      return {
        provider: 'compatible',
        confident: true,
        vendorName: 'DeepSeek (OpenAI-Compatible)',
        suggestedBaseUrl: 'https://api.deepseek.com/v1',
        suggestedModel: 'deepseek-chat'
      };
    }

    // 7. OpenAI standar/legacy lainnya (sk-...)
    if (/^sk-[A-Za-z0-9_-]{12,}$/.test(k)) {
      return {
        provider: 'openai',
        confident: true,
        vendorName: 'OpenAI (ChatGPT)',
        suggestedBaseUrl: '',
        suggestedModel: AI_PROVIDERS.openai.defaultModel
      };
    }

    // 8. Provider OpenAI-Compatible populer lainnya
    if (/^xai-/i.test(k)) {
      return {
        provider: 'compatible',
        confident: true,
        vendorName: 'xAI Grok (OpenAI-Compatible)',
        suggestedBaseUrl: 'https://api.x.ai/v1',
        suggestedModel: 'grok-3-mini'
      };
    }
    if (/^csk-/i.test(k)) {
      return {
        provider: 'compatible',
        confident: true,
        vendorName: 'Cerebras (OpenAI-Compatible)',
        suggestedBaseUrl: 'https://api.cerebras.ai/v1',
        suggestedModel: 'llama-3.3-70b'
      };
    }
    if (/^pplx-/i.test(k)) {
      return {
        provider: 'compatible',
        confident: true,
        vendorName: 'Perplexity (OpenAI-Compatible)',
        suggestedBaseUrl: 'https://api.perplexity.ai',
        suggestedModel: 'sonar'
      };
    }
    if (/^nvapi-/i.test(k)) {
      return {
        provider: 'compatible',
        confident: true,
        vendorName: 'NVIDIA NIM (OpenAI-Compatible)',
        suggestedBaseUrl: 'https://integrate.api.nvidia.com/v1',
        suggestedModel: 'meta/llama-3.3-70b-instruct'
      };
    }
    if (/^fw_/i.test(k)) {
      return {
        provider: 'compatible',
        confident: true,
        vendorName: 'Fireworks AI (OpenAI-Compatible)',
        suggestedBaseUrl: 'https://api.fireworks.ai/inference/v1',
        suggestedModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct'
      };
    }
    if (/^tgp_v1_/i.test(k)) {
      return {
        provider: 'compatible',
        confident: true,
        vendorName: 'Together AI (OpenAI-Compatible)',
        suggestedBaseUrl: 'https://api.together.xyz/v1',
        suggestedModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo'
      };
    }

    // Tidak dikenali — biarkan null agar UI meminta pilihan manual (tidak salah dilabeli Gemini)
    return {
      provider: null,
      confident: false,
      vendorName: '',
      suggestedBaseUrl: '',
      suggestedModel: '',
      invalidReason: ''
    };
  }

  /**
   * Mendeteksi ID provider AI dari API Key (mengembalikan null jika prefix tidak dikenali).
   */
  function detectProviderFromKey(rawKey) {
    return detectProviderDetails(rawKey).provider;
  }

  function getProviderMeta(providerId) {
    const id = String(providerId || '').toLowerCase();
    return AI_PROVIDERS[id] || AI_PROVIDERS.gemini;
  }

  function getDefaultModelForProvider(providerId) {
    return getProviderMeta(providerId).defaultModel;
  }

  function getFallbackModelsForProvider(providerId, primaryModel) {
    const meta = getProviderMeta(providerId);
    const list = [];
    if (primaryModel && String(primaryModel).trim()) {
      list.push(String(primaryModel).trim());
    }
    (meta.fallbackModels || []).forEach(function (m) {
      if (!list.includes(m)) list.push(m);
    });
    return list.length ? list : [meta.defaultModel];
  }

  /**
   * Menormalisasi struktur item API Key sekaligus memperbaiki otomatis key yang
   * sebelumnya salah tersimpan sebagai 'gemini' padahal berprefiks non-Gemini.
   */
  function normalizeApiKeyEntry(entry, idx, fallbackGeminiModel) {
    const raw = entry && typeof entry === 'object' ? entry : {};
    const cleanKey = cleanRawKeyToken(raw.key || '');
    const det = detectProviderDetails(cleanKey);

    let provider = AI_PROVIDERS[raw.provider] ? raw.provider : (det.provider || 'gemini');
    let autoCorrected = false;

    // Perbaiki otomatis apabila key sebelumnya keliru tersimpan sebagai 'gemini'
    if (provider === 'gemini' && det.confident && det.provider && det.provider !== 'gemini') {
      provider = det.provider;
      autoCorrected = true;
    }

    const pMeta = getProviderMeta(provider);
    const defaultModel = det.suggestedModel ||
      ((provider === 'gemini' && fallbackGeminiModel) ? fallbackGeminiModel : pMeta.defaultModel);

    // Jika provider baru saja diperbaiki dari salah-deteksi gemini, perbaiki juga modelnya
    let model = String(raw.model || '').trim();
    let modelMigrated = false;
    const retiredModelMap = {
      'gemini-3.7-flash': 'gemini-3.5-flash-lite',
      'gpt-5-mini': 'gpt-6-luna',
      'gpt-5': 'gpt-6.1-sol',
      'gpt-4o-mini': 'gpt-6-luna',
      'gpt-4.1-mini': 'gpt-6-luna',
      'claude-sonnet-4-5-20250929': 'claude-sonnet-5-6',
      'claude-haiku-4-5-20251001': 'claude-haiku-5-5',
      'claude-3-5-haiku-latest': 'claude-haiku-5-5',
      'claude-3-7-sonnet-latest': 'claude-sonnet-5-6',
      // Model Groq yang dipensiunkan untuk free/developer tier pada 2025–2026
      'llama-3.1-8b-instant': 'openai/gpt-oss-20b',
      'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
      'qwen-qwq-32b': 'qwen/qwen3.8-27b',
      'qwen/qwen3-32b': 'qwen/qwen3.8-27b',
      'qwen/qwen3.6-27b': 'qwen/qwen3.8-27b',
      'gemma2-9b-it': 'openai/gpt-oss-20b',
      // Model OpenRouter lama yang sudah berubah/diganti
      'meta-llama/llama-3.3-70b-instruct:free': 'openrouter/free',
      'openai/gpt-4o-mini': 'openrouter/free',
      'anthropic/claude-3.5-haiku': 'openrouter/free'
    };
    if (retiredModelMap[model]) {
      model = retiredModelMap[model];
      modelMigrated = true;
    }
    if (!model || (autoCorrected && /^gemini-/i.test(model))) {
      model = defaultModel;
    }

    let baseUrl = String(raw.baseUrl || '').trim();
    if (!baseUrl && provider === 'compatible') {
      baseUrl = det.suggestedBaseUrl || pMeta.baseUrl;
    }

    const shouldResetStatus = autoCorrected || (modelMigrated && raw.status === 'param_error');

    return {
      id: raw.id || ('key_' + Date.now().toString(36) + '_' + (idx || 0)),
      label: String(raw.label || (pMeta.short + ' #' + ((idx || 0) + 1))).trim(),
      provider: provider,
      key: cleanKey || String(raw.key || '').trim(),
      model: model,
      baseUrl: baseUrl,
      endpointType: raw.endpointType || 'aistudio',
      scope: raw.scope === 'shared' ? 'shared' : 'personal',
      enabled: raw.enabled !== false,
      addedBy: String(raw.addedBy || '').trim(),
      status: shouldResetStatus ? 'untested' : (raw.status || 'untested'),
      lastError: shouldResetStatus ? '' : String(raw.lastError || ''),
      hits: Number(raw.hits) || 0
    };
  }

  // Siklus & gaya warna badge kalender pendidikan (EF/STS/ASAS/LB/KG)
  const WEEK_STATUS_CYCLE = ['EF', 'STS', 'ASAS', 'LB', 'KG'];
  const WEEK_STATUS_STYLE = {
    EF: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
    STS: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
    ASAS: 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100',
    LB: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100',
    KG: 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
  };

  // Gaya warna sel harian (Mode Advance Per Hari berbasis kalender global)
  const DAY_STATUS_STYLE = {
    EF: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100',
    STS: 'bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200',
    ASAS: 'bg-indigo-100 text-indigo-950 border-indigo-300 hover:bg-indigo-200',
    LB: 'bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200',
    KG: 'bg-slate-200/80 text-slate-800 border-slate-300 hover:bg-slate-300',
    WK: 'bg-slate-50 text-slate-400 border-slate-100 hover:bg-slate-100'
  };

  const MONTH_NAMES_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  // Indeks JS Date.getDay(): 0=Min, 1=Sen, ..., 6=Sab
  const DAY_NAMES_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  // Daftar Hari Libur Nasional Indonesia per tahun (2025–2031) sebagai acuan awal yang dapat disunting
  const INDONESIA_DYNAMIC_HOLIDAYS = {
    2025: {
      '01-27': 'Isra Mikraj Nabi Muhammad SAW',
      '01-29': 'Tahun Baru Imlek 2576',
      '03-29': 'Hari Suci Nyepi Tahun Baru Saka',
      '03-31': 'Hari Raya Idul Fitri 1446 H',
      '04-01': 'Hari Raya Idul Fitri 1446 H (Hari ke-2)',
      '04-18': 'Wafat Yesus Kristus',
      '05-12': 'Hari Raya Waisak',
      '05-29': 'Kenaikan Yesus Kristus',
      '06-06': 'Hari Raya Idul Adha 1446 H',
      '06-27': 'Tahun Baru Islam 1447 H',
      '09-05': 'Maulid Nabi Muhammad SAW'
    },
    2026: {
      '01-16': 'Isra Mikraj Nabi Muhammad SAW',
      '02-17': 'Tahun Baru Imlek 2577',
      '03-19': 'Hari Suci Nyepi Tahun Baru Saka',
      '03-20': 'Hari Raya Idul Fitri 1447 H',
      '03-21': 'Hari Raya Idul Fitri 1447 H (Hari ke-2)',
      '04-03': 'Wafat Yesus Kristus',
      '05-14': 'Kenaikan Yesus Kristus',
      '05-27': 'Hari Raya Idul Adha 1447 H',
      '05-31': 'Hari Raya Waisak',
      '06-16': 'Tahun Baru Islam 1448 H',
      '08-25': 'Maulid Nabi Muhammad SAW'
    },
    2027: {
      '01-05': 'Isra Mikraj Nabi Muhammad SAW',
      '02-06': 'Tahun Baru Imlek 2578',
      '03-08': 'Hari Suci Nyepi Tahun Baru Saka',
      '03-10': 'Hari Raya Idul Fitri 1448 H',
      '03-11': 'Hari Raya Idul Fitri 1448 H (Hari ke-2)',
      '03-26': 'Wafat Yesus Kristus',
      '05-06': 'Kenaikan Yesus Kristus',
      '05-16': 'Hari Raya Idul Adha 1448 H',
      '05-20': 'Hari Raya Waisak',
      '06-06': 'Tahun Baru Islam 1449 H',
      '08-15': 'Maulid Nabi Muhammad SAW',
      '12-26': 'Isra Mikraj Nabi Muhammad SAW (1449 H)'
    },
    2028: {
      '01-26': 'Tahun Baru Imlek 2579',
      '02-26': 'Hari Raya Idul Fitri 1449 H',
      '02-27': 'Hari Raya Idul Fitri 1449 H (Hari ke-2)',
      '03-26': 'Hari Suci Nyepi Tahun Baru Saka',
      '04-14': 'Wafat Yesus Kristus',
      '05-05': 'Hari Raya Idul Adha 1449 H',
      '05-09': 'Hari Raya Waisak',
      '05-25': 'Kenaikan Yesus Kristus & Tahun Baru Islam 1450 H',
      '08-03': 'Maulid Nabi Muhammad SAW',
      '12-14': 'Isra Mikraj Nabi Muhammad SAW'
    },
    2029: {
      '02-13': 'Tahun Baru Imlek 2580',
      '02-14': 'Hari Raya Idul Fitri 1450 H',
      '02-15': 'Hari Raya Idul Fitri 1450 H (Hari ke-2)',
      '03-15': 'Hari Suci Nyepi Tahun Baru Saka',
      '03-30': 'Wafat Yesus Kristus',
      '04-24': 'Hari Raya Idul Adha 1450 H',
      '05-10': 'Kenaikan Yesus Kristus',
      '05-14': 'Tahun Baru Islam 1451 H',
      '05-28': 'Hari Raya Waisak',
      '07-24': 'Maulid Nabi Muhammad SAW',
      '12-03': 'Isra Mikraj Nabi Muhammad SAW'
    },
    2030: {
      '02-03': 'Tahun Baru Imlek 2581',
      '02-04': 'Hari Raya Idul Fitri 1451 H',
      '02-05': 'Hari Raya Idul Fitri 1451 H (Hari ke-2)',
      '03-05': 'Hari Suci Nyepi Tahun Baru Saka',
      '04-13': 'Hari Raya Idul Adha 1451 H',
      '04-19': 'Wafat Yesus Kristus',
      '05-04': 'Tahun Baru Islam 1452 H',
      '05-17': 'Hari Raya Waisak',
      '05-30': 'Kenaikan Yesus Kristus',
      '07-13': 'Maulid Nabi Muhammad SAW',
      '11-23': 'Isra Mikraj Nabi Muhammad SAW'
    },
    2031: {
      '01-23': 'Tahun Baru Imlek 2582',
      '01-24': 'Hari Raya Idul Fitri 1452 H',
      '01-25': 'Hari Raya Idul Fitri 1452 H (Hari ke-2)',
      '03-23': 'Hari Suci Nyepi Tahun Baru Saka',
      '04-02': 'Hari Raya Idul Adha 1452 H',
      '04-11': 'Wafat Yesus Kristus',
      '04-23': 'Tahun Baru Islam 1453 H',
      '05-06': 'Hari Raya Waisak',
      '05-22': 'Kenaikan Yesus Kristus',
      '07-02': 'Maulid Nabi Muhammad SAW',
      '11-12': 'Isra Mikraj Nabi Muhammad SAW'
    }
  };

  /**
   * Mengembalikan peta tanggal libur nasional Indonesia (YYYY-MM-DD -> nama libur)
   * untuk satu tahun kalender Masehi tertentu (libur tetap + dinamis).
   */
  function getIndonesiaHolidaysMap(year) {
    const y = Number(year) || 2026;
    const map = {};
    const fixed = {
      '01-01': 'Tahun Baru Masehi ' + y,
      '05-01': 'Hari Buruh Internasional',
      '06-01': 'Hari Lahir Pancasila',
      '08-17': 'Hari Kemerdekaan Republik Indonesia',
      '12-25': 'Hari Raya Natal'
    };
    Object.keys(fixed).forEach(function (md) {
      map[y + '-' + md] = fixed[md];
    });
    const dyn = INDONESIA_DYNAMIC_HOLIDAYS[y];
    if (dyn) {
      Object.keys(dyn).forEach(function (md) {
        map[y + '-' + md] = dyn[md];
      });
    }
    return map;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatIsoDate(year, monthIndex0, day) {
    return year + '-' + pad2(monthIndex0 + 1) + '-' + pad2(day);
  }

  function isLeapYear(year) {
    const y = Number(year);
    return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
  }

  /**
   * Menentukan status dasar & keterangan untuk satu tanggal kalender global
   * (otomatis memperhitungkan 5/6 hari kerja, Libur Nasional RI, MPLS, STS, ASAS, & libur semester).
   */
  function computeDefaultDayStatus(year, monthIndex0, day, opts) {
    const o = opts || {};
    const schoolDays = Number(o.schoolDays) === 6 ? 6 : 5;
    const autoHol = o.autoNationalHolidays !== false;
    const dt = new Date(year, monthIndex0, day);
    const dow = dt.getDay(); // 0=Min .. 6=Sab
    const iso = formatIsoDate(year, monthIndex0, day);

    if (dow === 0 || (schoolDays === 5 && dow === 6)) {
      return { status: 'WK', label: dow === 0 ? 'Hari Minggu' : 'Akhir Pekan (Sabtu)', isWeekend: true, isHoliday: false };
    }

    if (autoHol) {
      const holMap = getIndonesiaHolidaysMap(year);
      if (holMap[iso]) {
        return { status: 'LB', label: holMap[iso], isWeekend: false, isHoliday: true };
      }
    }

    // Pola kalender akademik nasional Indonesia (dapat disunting bebas oleh guru/admin)
    if (monthIndex0 === 6) {
      if (day <= 12) return { status: 'LB', label: 'Libur Kenaikan Kelas / Pra-TA', isWeekend: false, isHoliday: false };
      if (day <= 17) return { status: 'KG', label: 'MPLS & Awal Tahun Ajaran', isWeekend: false, isHoliday: false };
    } else if (monthIndex0 === 9 && day >= 5 && day <= 10) {
      return { status: 'STS', label: 'Sumatif Tengah Semester 1 (STS)', isWeekend: false, isHoliday: false };
    } else if (monthIndex0 === 11) {
      if (day >= 1 && day <= 12) return { status: 'ASAS', label: 'Asesmen Sumatif Akhir Semester 1 (ASAS)', isWeekend: false, isHoliday: false };
      if (day >= 13 && day <= 19) return { status: 'KG', label: 'Class Meeting & Pembagian Rapor Sem 1', isWeekend: false, isHoliday: false };
      if (day >= 20) return { status: 'LB', label: 'Libur Akhir Semester 1', isWeekend: false, isHoliday: false };
    } else if (monthIndex0 === 0 && day <= 4) {
      return { status: 'LB', label: 'Libur Tahun Baru / Akhir Libur Sem 1', isWeekend: false, isHoliday: false };
    } else if (monthIndex0 === 2 && day >= 9 && day <= 14) {
      return { status: 'STS', label: 'Sumatif Tengah Semester 2 (STS)', isWeekend: false, isHoliday: false };
    } else if (monthIndex0 === 5) {
      if (day >= 1 && day <= 12) return { status: 'ASAS', label: 'Asesmen Sumatif Akhir Semester 2 (ASAS)', isWeekend: false, isHoliday: false };
      if (day >= 13 && day <= 19) return { status: 'KG', label: 'Pengolahan Nilai & Pembagian Rapor Kenaikan', isWeekend: false, isHoliday: false };
      if (day >= 20) return { status: 'LB', label: 'Libur Kenaikan Kelas', isWeekend: false, isHoliday: false };
    }

    return { status: 'EF', label: 'Hari Efektif Belajar', isWeekend: false, isHoliday: false };
  }

  /**
   * Menurunkan matriks mingguan M1–M5 (kompatibel 100% dengan PROMES 36 kolom)
   * dari tanggal kalender global aktual pada bulan & tahun tertentu.
   */
  function deriveWeeklyMatrixFromGlobalCalendar(startYear, opts) {
    const sy = Math.max(2020, Math.min(2050, Math.round(Number(startYear) || 2026)));
    const ey = sy + 1;
    const o = opts || {};
    const overrides = (o.dailyOverrides && typeof o.dailyOverrides === 'object') ? o.dailyOverrides : {};

    function buildHalf(year, monthIndexes) {
      return monthIndexes.map(function (m0) {
        const daysInMonth = new Date(year, m0 + 1, 0).getDate();
        const weeks = [];
        for (let wIdx = 0; wIdx < 5; wIdx++) {
          const dStart = wIdx * 7 + 1;
          const dEnd = wIdx < 4 ? Math.min(daysInMonth, dStart + 6) : daysInMonth;
          if (dStart > daysInMonth) {
            weeks.push('LB');
            continue;
          }
          const tally = { EF: 0, STS: 0, ASAS: 0, LB: 0, KG: 0 };
          let activeDays = 0;
          for (let d = dStart; d <= dEnd; d++) {
            const iso = formatIsoDate(year, m0, d);
            const ov = overrides[iso];
            const base = computeDefaultDayStatus(year, m0, d, o);
            const st = (ov && ov.status) ? ov.status : base.status;
            if (st === 'WK') continue;
            activeDays++;
            if (tally[st] != null) tally[st]++;
          }
          if (activeDays === 0) {
            weeks.push('LB');
          } else if (tally.ASAS >= 2 || (tally.ASAS > 0 && tally.ASAS >= tally.EF)) {
            weeks.push('ASAS');
          } else if (tally.STS >= 2 || (tally.STS > 0 && tally.STS >= tally.EF)) {
            weeks.push('STS');
          } else if (tally.EF >= 2 || (wIdx === 4 && tally.EF >= 1 && tally.EF >= tally.LB && tally.EF >= tally.KG)) {
            weeks.push('EF');
          } else if (tally.KG > 0 && tally.KG >= tally.LB) {
            weeks.push('KG');
          } else {
            weeks.push('LB');
          }
        }
        return {
          month: MONTH_NAMES_ID[m0] + ' ' + year,
          year: year,
          monthIndex: m0,
          daysInMonth: daysInMonth,
          weeks: weeks
        };
      });
    }

    return {
      sem1: buildHalf(sy, [6, 7, 8, 9, 10, 11]),
      sem2: buildHalf(ey, [0, 1, 2, 3, 4, 5])
    };
  }

  /**
   * Membangun kalender pendidikan dinamis lengkap untuk Tahun Ajaran apa pun
   * (misal 2026 -> TA 2026/2027, 2027 -> TA 2027/2028, 2028 -> TA 2028/2029, dst.)
   * sekaligus mensinkronkan matriks M1–M5 dengan jumlah hari kalender global asli.
   */
  function buildAcademicYearCalendar(startYear, opts) {
    const sy = Math.max(2020, Math.min(2050, Math.round(Number(startYear) || 2026)));
    const ey = sy + 1;
    const o = opts || {};
    const schoolDays = Number(o.schoolDays) === 6 ? 6 : 5;
    const teachingDays = Array.isArray(o.teachingDays) && o.teachingDays.length
      ? o.teachingDays.slice()
      : [1, 3];
    const autoNationalHolidays = o.autoNationalHolidays !== false;
    const dailyOverrides = (o.dailyOverrides && typeof o.dailyOverrides === 'object') ? o.dailyOverrides : {};
    const matrices = deriveWeeklyMatrixFromGlobalCalendar(sy, {
      schoolDays: schoolDays,
      autoNationalHolidays: autoNationalHolidays,
      dailyOverrides: dailyOverrides
    });
    const leapTxt = isLeapYear(ey) ? (' • Tahun Kabisat (Feb ' + ey + ': 29 hari)') : '';

    return {
      academicYear: sy + '/' + ey,
      startYear: sy,
      jpPerWeek: Math.max(1, Number(o.jpPerWeek) || 4),
      meetPerWeek: Math.max(1, Number(o.meetPerWeek) || teachingDays.length || 2),
      jpMinutes: Math.max(25, Number(o.jpMinutes) || 40),
      schoolDays: schoolDays,
      teachingDays: teachingDays,
      calcMode: o.calcMode === 'daily' ? 'daily' : 'weekly',
      viewMode: o.viewMode === 'weekly' ? 'weekly' : 'daily',
      dailySemFilter: ['sem1', 'sem2', 'all'].includes(o.dailySemFilter) ? o.dailySemFilter : 'sem1',
      autoNationalHolidays: autoNationalHolidays,
      dailyOverrides: dailyOverrides,
      yearProfiles: (o.yearProfiles && typeof o.yearProfiles === 'object') ? o.yearProfiles : {},
      notes: o.notes != null
        ? o.notes
        : ('TA ' + sy + '/' + ey + leapTxt + ' | MPLS: Jul ' + sy + ' | STS S1: Okt ' + sy + ' | ASAS S1: Des ' + sy + ' | STS S2: Mar ' + ey + ' | ASAS S2: Jun ' + ey + '.'),
      sem1: matrices.sem1,
      sem2: matrices.sem2
    };
  }

  /**
   * Membuat struktur default kalender pendidikan (bawaan TA 2026/2027, fleksibel ke tahun mana pun).
   */
  function createDefaultCalendar(startYear) {
    return buildAcademicYearCalendar(startYear || 2026);
  }

  /**
   * Membuat konfigurasi Multi-Provider AI bawaan untuk setiap akun guru.
   */
  function createDefaultAiConfig() {
    return {
      model: 'gemini-3.5-flash-lite',
      thinkingLevel: 'LOW',
      strategy: 'round-robin',
      preferProvider: 'auto', // 'auto' | 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'groq' | 'compatible'
      keyPriority: 'personal-first', // 'personal-first' | 'shared-first' | 'parallel-mix'
      autoFallback: true,
      crossProviderFallback: true,
      turboMode: true,
      smartRouting: true,
      rrIndex: 0
    };
  }

  /**
   * Membuat kebijakan Pool API Key Bersama dari Admin untuk seluruh guru/tenant.
   * dailyLimitPerTeacher = 0 berarti tanpa batas (bebas pakai seperti Opsi 2);
   * isi angka > 0 (misal 15) untuk membatasi jatah harian per guru (Opsi 1).
   */
  function createDefaultSharedAiPolicy() {
    return {
      enabled: true,
      dailyLimitPerTeacher: 0,
      defaultPriority: 'personal-first', // 'personal-first' | 'shared-first' | 'parallel-mix'
      allowTeacherOverridePriority: true
    };
  }

  /**
   * Membuat preferensi desain perangkat ajar bawaan per guru.
   */
  function createDefaultDesignPrefs() {
    return {
      modulScope: 'FULL_YEAR', // 'FULL_YEAR' | 'SEM1' | 'SEM2' | 'SINGLE'
      modulDepth: 'lengkap',   // 'lengkap' | 'ringkas'
      topic: '',
      meets: 2,
      learningModel: 'Deep Learning (PBL)',
      diffStrategy: 'Konten, Proses & Produk',
      includeRubric: true,
      includeIceBreaking: true,
      lkpdStyle: 'Misi Eksplorasi & Tabel Kerja',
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

  /**
   * Membuat database awal aplikasi beserta 2 akun uji coba (Admin & Guru).
   */
  function createDefaultDB() {
    return {
      school: {
        instansi: 'PEMERINTAH KABUPATEN/KOTA — DINAS PENDIDIKAN',
        name: 'SMP NEGERI 1 NUSANTARA',
        npsn: '20200001',
        address: 'Jl. Pendidikan No. 10, Kecamatan Kota',
        city: 'Bogor',
        year: '2026/2027',
        kepsek: 'Dr. H. Ahmad Fauzi, M.Pd.',
        kepsekNip: '197005121995031002',
        logoDinas: '',
        logoSekolah: '',
        logoSize: 72,
        paperSize: 'A4',
        paperOrientation: 'auto',
        docFont: 'sans',
        docDensity: 'standard'
      },
      regulation: {
        skUtama: 'Keputusan Kepala BKPDM Nomor 020 Tahun 2026',
        tanggal: 'Ditetapkan 11 Juni 2026; Diumumkan resmi 23 Juni 2026',
        skUbah: 'Mengubah sebagian Keputusan Kepala BSKAP Nomor 046/H/KR/2025 (Kurikulum Nasional / Merdeka TA 2026/2027)',
        summary: 'Berlaku mulai Tahun Ajaran 2026/2027. Menekankan Pembelajaran Mendalam (Deep Learning: Berkesadaran/Mindful, Bermakna/Meaningful, Menggembirakan/Joyful), 8 Dimensi Profil Lulusan, penguatan literasi-numerasi, koding & kecerdasan artifisial, serta asesmen autentik dan diferensiasi sesuai kesiapan murid.',
        customCp: ''
      },
      calendar: createDefaultCalendar(),
      teachers: [
        {
          id: 'tch_admin',
          username: 'admin',
          password: 'admin123',
          role: 'admin',
          name: 'Administrator Kurikulum',
          nip: '198001012005011001',
          mapel: 'Informatika',
          jenjang: 'SMP',
          kelas: 'VII',
          fase: 'D',
          aiConfig: createDefaultAiConfig(),
          apiKeys: []
        },
        {
          id: 'tch_guru_demo',
          username: 'guru',
          password: 'guru123',
          role: 'guru',
          name: 'Siti Rahmawati, S.Pd.',
          nip: '199104182019032005',
          mapel: 'Matematika',
          jenjang: 'SMP',
          kelas: 'VII-A',
          fase: 'D',
          aiConfig: createDefaultAiConfig(),
          apiKeys: []
        }
      ],
      students: [
        { id: 'stu_1', nis: '26001', name: 'Aditya Pratama', gender: 'L', rombel: 'VII-A', notes: 'Visual, cepat menangkap logika' },
        { id: 'stu_2', nis: '26002', name: 'Aulia Putri Ramadhani', gender: 'P', rombel: 'VII-A', notes: 'Auditori, aktif diskusi kelompok' },
        { id: 'stu_3', nis: '26003', name: 'Bagas Kurniawan', gender: 'L', rombel: 'VII-A', notes: 'Kinestetik, butuh pendampingan bertahap' },
        { id: 'stu_4', nis: '26004', name: 'Citra Lestari', gender: 'P', rombel: 'VII-B', notes: 'Mandiri, unggul literasi baca' },
        { id: 'stu_5', nis: '26005', name: 'Dimas Saputra', gender: 'L', rombel: 'VII-B', notes: 'Suka proyek praktik langsung' }
      ],
      documents: [],
      sharedApiKeys: [],
      sharedAiPolicy: createDefaultSharedAiPolicy(),
      sharedUsageLog: {}
    };
  }

  // Ekspor konstanta & fungsi factory ke AG.CONST
  AG.CONST = {
    STORAGE_KEYS: STORAGE_KEYS,
    PIPELINE_STAGES: PIPELINE_STAGES,
    AI_PROVIDER_ORDER: AI_PROVIDER_ORDER,
    AI_PROVIDERS: AI_PROVIDERS,
    FALLBACK_MODELS: FALLBACK_MODELS,
    FAST_ROUTING_STAGES: FAST_ROUTING_STAGES,
    FAST_MODEL_PRIMARY: FAST_MODEL_PRIMARY,
    WEEK_STATUS_CYCLE: WEEK_STATUS_CYCLE,
    WEEK_STATUS_STYLE: WEEK_STATUS_STYLE,
    DAY_STATUS_STYLE: DAY_STATUS_STYLE,
    MONTH_NAMES_ID: MONTH_NAMES_ID,
    DAY_NAMES_SHORT_ID: DAY_NAMES_SHORT_ID,
    getIndonesiaHolidaysMap: getIndonesiaHolidaysMap,
    formatIsoDate: formatIsoDate,
    isLeapYear: isLeapYear,
    computeDefaultDayStatus: computeDefaultDayStatus,
    deriveWeeklyMatrixFromGlobalCalendar: deriveWeeklyMatrixFromGlobalCalendar,
    buildAcademicYearCalendar: buildAcademicYearCalendar,
    cleanRawKeyToken: cleanRawKeyToken,
    detectProviderDetails: detectProviderDetails,
    detectProviderFromKey: detectProviderFromKey,
    getProviderMeta: getProviderMeta,
    getDefaultModelForProvider: getDefaultModelForProvider,
    getFallbackModelsForProvider: getFallbackModelsForProvider,
    normalizeApiKeyEntry: normalizeApiKeyEntry,
    createDefaultCalendar: createDefaultCalendar,
    createDefaultAiConfig: createDefaultAiConfig,
    createDefaultSharedAiPolicy: createDefaultSharedAiPolicy,
    createDefaultDesignPrefs: createDefaultDesignPrefs,
    createDefaultDB: createDefaultDB
  };

  // State runtime tunggal yang diakses lintas seluruh modul
  AG.state = {
    DB: createDefaultDB(),
    currentUser: null,
    currentTab: 'pipeline',
    currentStageId: 'cp',
    stageDrafts: {},
    stageDesignPrefs: createDefaultDesignPrefs(),
    studioRightTab: 'editor', // 'editor' | 'summary' | 'export'
    isGenerating: false,
    userAbortedChain: false,
    activeGeneratingStages: new Set(),
    activeAbortControllers: new Set(),
    exportLibPromise: null,
    fbApp: null,
    fbDb: null,
    fbModule: null,
    fbConnected: false
  };
})(window);