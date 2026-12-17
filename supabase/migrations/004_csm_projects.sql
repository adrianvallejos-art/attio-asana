-- ============================================================
-- Módulo "Proyectos" de csm-audit — extiende la infra de sync existente.
-- Ejecutar en: Supabase → SQL Editor → New Query → Run
-- ============================================================

-- onboarding_mapping.team ya soportaba valores libres (default 'onboarding');
-- se usa 'csm_project' para proyectos creados desde el wizard de Audit.
-- project_label guarda el "hilo conductor" (nombre con Atom ID + iniciativa)
-- para construir el título de notas Attio sin tener que volver a Asana.
ALTER TABLE onboarding_mapping ADD COLUMN IF NOT EXISTS project_label TEXT;

-- Espejo de los status updates de Asana para proyectos CSM, para que
-- csm-audit los lea vía el endpoint api/csm-project.js (no acceso directo
-- a este Supabase desde csm-audit).
CREATE TABLE IF NOT EXISTS csm_project_status_updates (
  id                UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  asana_project_gid TEXT NOT NULL,
  attio_record_id   TEXT,
  asana_status_gid  TEXT UNIQUE,
  title             TEXT,
  text              TEXT,
  color             TEXT,
  author_name       TEXT,
  attio_note_created BOOLEAN DEFAULT false,
  created_at_asana  TIMESTAMPTZ,
  created_at        TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_csm_status_updates_project
  ON csm_project_status_updates(asana_project_gid);

ALTER TABLE csm_project_status_updates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all" ON csm_project_status_updates FOR ALL USING (true) WITH CHECK (true);
