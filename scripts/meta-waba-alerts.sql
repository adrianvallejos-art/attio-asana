-- Tabla para alertas de Meta/WhatsApp Business recibidas por yenny.trejos@atomchat.io
-- Ejecutar en Supabase SQL Editor antes de correr el script de backfill

CREATE TABLE IF NOT EXISTS meta_waba_alerts (
  id                UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
  email_date        TIMESTAMPTZ,
  subject           TEXT,
  recipient         TEXT,
  sender            TEXT,
  meta_account_name TEXT,
  waba_id           TEXT,
  issue             TEXT,
  body              TEXT,
  company_id        TEXT,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (email_date, waba_id)
);

-- Índices para filtrar por cuenta y fecha
CREATE INDEX IF NOT EXISTS idx_meta_waba_alerts_waba_id    ON meta_waba_alerts (waba_id);
CREATE INDEX IF NOT EXISTS idx_meta_waba_alerts_email_date ON meta_waba_alerts (email_date DESC);
CREATE INDEX IF NOT EXISTS idx_meta_waba_alerts_issue      ON meta_waba_alerts (issue);
