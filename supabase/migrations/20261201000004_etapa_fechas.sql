-- ==============================================================================
-- AVANXAPP — FASE 2: FECHAS POR FASE (PROGRAMADO VS. EJECUTADO)
-- Archivo: supabase/migrations/20261201000004_etapa_fechas.sql
-- ==============================================================================

ALTER TABLE public.obra_etapas
    ADD COLUMN IF NOT EXISTS fecha_inicio_estimada DATE,
    ADD COLUMN IF NOT EXISTS fecha_fin_estimada DATE;
