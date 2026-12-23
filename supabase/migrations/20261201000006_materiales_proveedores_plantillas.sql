-- ==============================================================================
-- AVANXAPP — FASE 2: PROVEEDORES, MATERIALES, CONSUMOS Y PLANTILLAS EN SERVIDOR
-- Archivo: supabase/migrations/20261201000006_materiales_proveedores_plantillas.sql
-- ==============================================================================

-- 1. PROVEEDORES POR ORGANIZACIÓN
CREATE TABLE IF NOT EXISTS public.proveedores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    especialidad TEXT NOT NULL DEFAULT 'general',
    telefono TEXT,
    email TEXT,
    ciudad TEXT,
    notas TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_proveedores_org ON public.proveedores(organizacion_id);

-- 2. MATERIALES POR ORGANIZACIÓN
CREATE TABLE IF NOT EXISTS public.materiales (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    unidad TEXT NOT NULL DEFAULT 'und',
    stock_minimo NUMERIC(12, 3),
    notas TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_materiales_org ON public.materiales(organizacion_id);

-- 3. CONSUMOS DE MATERIAL POR OBRA (APPEND-ONLY)
CREATE TABLE IF NOT EXISTS public.consumos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
    material_id UUID NOT NULL REFERENCES public.materiales(id) ON DELETE RESTRICT,
    cantidad NUMERIC(12, 3) NOT NULL CHECK (cantidad > 0),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    nota TEXT,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    device_id TEXT,
    idempotency_key TEXT
);

CREATE INDEX IF NOT EXISTS idx_consumos_obra ON public.consumos(obra_id, captured_at DESC);

-- 4. PLANTILLAS DE PROYECTO POR ORGANIZACIÓN
CREATE TABLE IF NOT EXISTS public.plantillas_proyecto (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'remodelacion' CHECK (tipo IN ('remodelacion', 'obra_nueva')),
    descripcion TEXT,
    etapas JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ------------------------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------------------------
ALTER TABLE public.proveedores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materiales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plantillas_proyecto ENABLE ROW LEVEL SECURITY;

-- Proveedores
CREATE POLICY "Super admin acceso total a proveedores"
    ON public.proveedores FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen proveedores de su organizacion"
    ON public.proveedores FOR SELECT
    USING (public.is_org_member(organizacion_id));

CREATE POLICY "Org admin e ingeniero gestionan proveedores"
    ON public.proveedores FOR INSERT
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']));

CREATE POLICY "Org admin e ingeniero actualizan proveedores"
    ON public.proveedores FOR UPDATE
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']))
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']));

CREATE POLICY "Org admin elimina proveedores"
    ON public.proveedores FOR DELETE
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin']));

-- Materiales
CREATE POLICY "Super admin acceso total a materiales"
    ON public.materiales FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen materiales de su organizacion"
    ON public.materiales FOR SELECT
    USING (public.is_org_member(organizacion_id));

CREATE POLICY "Org admin e ingeniero crean materiales"
    ON public.materiales FOR INSERT
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']));

CREATE POLICY "Org admin e ingeniero actualizan materiales"
    ON public.materiales FOR UPDATE
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']))
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']));

CREATE POLICY "Org admin elimina materiales"
    ON public.materiales FOR DELETE
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin']));

-- Consumos
CREATE POLICY "Super admin acceso total a consumos"
    ON public.consumos FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen consumos de su organizacion"
    ON public.consumos FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = consumos.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );

CREATE POLICY "Org admin e ingeniero registran consumos"
    ON public.consumos FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = consumos.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

-- Plantillas
CREATE POLICY "Super admin acceso total a plantillas"
    ON public.plantillas_proyecto FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen plantillas de su organizacion"
    ON public.plantillas_proyecto FOR SELECT
    USING (public.is_org_member(organizacion_id));

CREATE POLICY "Org admin gestiona plantillas"
    ON public.plantillas_proyecto FOR ALL
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin']))
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin']));
