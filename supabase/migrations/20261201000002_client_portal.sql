-- ==============================================================================
-- AVANXAPP — FASE 1: PORTAL DEL CLIENTE EN SERVIDOR (TOKEN HASH & AUDITORÍA)
-- Archivo: supabase/migrations/20261201000002_client_portal.sql
-- ==============================================================================

-- 1. Soportar token hasheado (HMAC-SHA256) y hacer token_cliente nullable
ALTER TABLE public.obras
    ADD COLUMN IF NOT EXISTS token_hash TEXT UNIQUE,
    ADD COLUMN IF NOT EXISTS entregado_a_conformidad BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS entregado_cliente_nombre TEXT,
    ADD COLUMN IF NOT EXISTS entregado_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS entregado_notas TEXT;

ALTER TABLE public.obras
    ALTER COLUMN token_cliente DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_obras_token_hash
    ON public.obras(token_hash)
    WHERE token_hash IS NOT NULL;

-- 2. Registro inmutable (append-only) de aprobaciones y conformidad del cliente
CREATE TABLE IF NOT EXISTS public.obra_portal_eventos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL CHECK (tipo IN ('adicional_aprobado', 'adicional_rechazado', 'conformidad_entrega')),
    referencia_id UUID,
    actor_nombre TEXT NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    payload_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_obra_portal_eventos_obra_id
    ON public.obra_portal_eventos(obra_id, created_at DESC);

ALTER TABLE public.obra_portal_eventos ENABLE ROW LEVEL SECURITY;

-- Solo lectura para miembros de la organización y super admin;
-- las inserciones ocurren únicamente vía Edge Function owner-view (service_role).
CREATE POLICY "Super admin lee eventos de portal"
    ON public.obra_portal_eventos FOR SELECT
    USING (public.is_super_admin());

CREATE POLICY "Miembros leen eventos de portal de su organizacion"
    ON public.obra_portal_eventos FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_portal_eventos.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );
