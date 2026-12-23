-- ==============================================================================
-- AVANXAPP — FASE 2: INCIDENCIAS CON RESPONSABLE Y FECHA LÍMITE
-- Archivo: supabase/migrations/20261201000007_incidencias.sql
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.obra_incidencias (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
    etapa_id UUID REFERENCES public.obra_etapas(id) ON DELETE SET NULL,
    titulo TEXT NOT NULL,
    descripcion TEXT,
    severidad TEXT NOT NULL DEFAULT 'media' CHECK (severidad IN ('baja', 'media', 'alta')),
    estado TEXT NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'en_progreso', 'cerrada')),
    responsable_nombre TEXT,
    fecha_limite DATE,
    cerrada_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_obra_incidencias_obra_estado
    ON public.obra_incidencias(obra_id, estado, created_at DESC);

ALTER TABLE public.obra_incidencias ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admin acceso total a incidencias"
    ON public.obra_incidencias FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen incidencias de su organizacion"
    ON public.obra_incidencias FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_incidencias.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );

CREATE POLICY "Org admin e ingeniero crean incidencias"
    ON public.obra_incidencias FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_incidencias.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin e ingeniero actualizan incidencias"
    ON public.obra_incidencias FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_incidencias.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_incidencias.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin elimina incidencias"
    ON public.obra_incidencias FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_incidencias.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin'])
        )
    );
