-- ==============================================================================
-- AVANXAPP — RECORDATORIO DIARIO DE REPORTE (WEB PUSH)
-- Archivo: supabase/migrations/20261228000001_recordatorios_push.sql
-- ==============================================================================
-- Cada persona activa el recordatorio en su teléfono. A las 5 p. m. (Bogotá), de
-- lunes a sábado, la función `daily-reminder` avisa a quien no haya enviado
-- reporte ese día. El aviso viaja sin contenido: el texto lo pone el teléfono.
--
-- Antes de la primera ejecución: `node scripts/configurar-recordatorios.mjs`
-- (claves VAPID y secreto `recordatorio_cron` en Vault).
-- ==============================================================================

CREATE TABLE public.suscripciones_push (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.usuarios_perfil(id) ON DELETE CASCADE,
    -- Solo los servicios de los navegadores: el servidor hace POST a esta URL.
    endpoint TEXT NOT NULL UNIQUE CHECK (
        char_length(endpoint) <= 2048 AND endpoint ~
        '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
    ),
    ultimo_envio DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_suscripciones_push_user ON public.suscripciones_push (user_id);

ALTER TABLE public.suscripciones_push ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Cada quien maneja sus suscripciones"
    ON public.suscripciones_push FOR ALL
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.suscripciones_push FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suscripciones_push TO authenticated, service_role;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- 22:00 UTC = 5:00 p. m. en Bogotá (Colombia no cambia de hora).
SELECT cron.schedule(
    'recordatorio-reporte',
    '0 22 * * 1-6',
    $cron$
    SELECT net.http_post(
        url := 'https://lvwfomibndlonierkccr.supabase.co/functions/v1/daily-reminder',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'recordatorio_cron')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 30000
    );
    $cron$
);
