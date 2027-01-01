-- ============================================================================
-- AdminGuru Pro 2026 — Skema Database Supabase PostgreSQL (Opsi B: Profesional)
-- Arsitektur 6 Tabel Terpisah (Anti-Timpa Data untuk 1 Sekolah Penuh)
-- ----------------------------------------------------------------------------
-- CARA PAKAI (Untuk Pemula):
-- 1. Buka dashboard Supabase -> menu kiri "SQL Editor" -> klik "+ New query"
-- 2. Copy SELURUH isi file ini lalu Paste ke editor
-- 3. Klik tombol hijau "Run" (atau Ctrl + Enter)
-- 4. Jika muncul "Success. No rows returned", database 100% siap digunakan!
-- ============================================================================

-- 1. TABEL PENGATURAN SEKOLAH, REGULASI, KALENDER & KEBIJAKAN AI
CREATE TABLE IF NOT EXISTS public.ag_workspace_settings (
  id TEXT PRIMARY KEY,
  school JSONB NOT NULL DEFAULT '{}'::jsonb,
  regulation JSONB NOT NULL DEFAULT '{}'::jsonb,
  calendar JSONB NOT NULL DEFAULT '{}'::jsonb,
  shared_ai_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at BIGINT NOT NULL DEFAULT 0
);

-- 2. TABEL DAFTAR GURU & AKUN LOGIN (1 Baris per Guru)
CREATE TABLE IF NOT EXISTS public.ag_teachers (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'main',
  username TEXT NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'guru',
  name TEXT NOT NULL,
  nip TEXT DEFAULT '',
  mapel TEXT DEFAULT '',
  jenjang TEXT DEFAULT 'SMP',
  kelas TEXT DEFAULT '',
  fase TEXT DEFAULT 'D',
  ai_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  api_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_ag_teachers_workspace
  ON public.ag_teachers (workspace_id);

-- 3. TABEL DAFTAR MURID PER ROMBEL (1 Baris per Murid — Kuat Ribuan Siswa)
CREATE TABLE IF NOT EXISTS public.ag_students (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'main',
  nis TEXT DEFAULT '',
  name TEXT NOT NULL,
  gender TEXT DEFAULT 'L',
  rombel TEXT DEFAULT 'Umum',
  notes TEXT DEFAULT '',
  updated_at BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_ag_students_workspace_rombel
  ON public.ag_students (workspace_id, rombel);

-- 4. TABEL ARSIP DOKUMEN 9 TAHAP (1 Baris per Dokumen — ANTI TIMPA DATA)
CREATE TABLE IF NOT EXISTS public.ag_documents (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'main',
  stage_id TEXT NOT NULL,
  stage_short TEXT DEFAULT '',
  stage_title TEXT DEFAULT '',
  mapel TEXT DEFAULT '',
  jenjang TEXT DEFAULT 'SMP',
  kelas TEXT DEFAULT '',
  fase TEXT DEFAULT 'D',
  teacher_id TEXT DEFAULT '',
  teacher_name TEXT DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  updated_at BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_ag_documents_workspace_teacher
  ON public.ag_documents (workspace_id, teacher_id, stage_id);

-- 5. TABEL POOL API KEY BERSAMA SEKOLAH (Dikelola Admin)
CREATE TABLE IF NOT EXISTS public.ag_shared_api_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'main',
  label TEXT DEFAULT '',
  provider TEXT DEFAULT 'gemini',
  api_key TEXT NOT NULL,
  model TEXT DEFAULT '',
  base_url TEXT DEFAULT '',
  endpoint_type TEXT DEFAULT 'aistudio',
  enabled BOOLEAN NOT NULL DEFAULT true,
  added_by TEXT DEFAULT '',
  status TEXT DEFAULT 'untested',
  last_error TEXT DEFAULT '',
  hits INTEGER NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_ag_shared_keys_workspace
  ON public.ag_shared_api_keys (workspace_id);

-- 6. TABEL LOG PEMAKAIAN KUOTA HARIAN POOL SEKOLAH PER GURU
CREATE TABLE IF NOT EXISTS public.ag_shared_usage_logs (
  teacher_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'main',
  usage_date TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  total_hits INTEGER NOT NULL DEFAULT 0,
  last_used_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_ag_usage_workspace
  ON public.ag_shared_usage_logs (workspace_id);

-- ============================================================================
-- PENGATURAN KEAMANAN ROW LEVEL SECURITY (RLS)
-- Mengaktifkan RLS pada seluruh tabel agar sesuai standar Supabase,
-- sekaligus mengizinkan aplikasi web AdminGuru Pro membaca/menulis lewat anon key.
-- ============================================================================
ALTER TABLE public.ag_workspace_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ag_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ag_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ag_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ag_shared_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ag_shared_usage_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'ag_workspace_settings',
    'ag_teachers',
    'ag_students',
    'ag_documents',
    'ag_shared_api_keys',
    'ag_shared_usage_logs'
  ]
  LOOP
    pol := 'adminguru_app_access_' || tbl;
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol, tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)',
      pol, tbl
    );
  END LOOP;
END $$;
