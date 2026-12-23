-- ==============================================================================
-- AVANXAPP — FASE 2: COMPRAS Y COSTO REAL POR OBRA Y FASE
-- Archivo: supabase/migrations/20261201000005_compras.sql
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.obra_compras (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
    etapa_id UUID REFERENCES public.obra_etapas(id) ON DELETE SET NULL,
    registrado_por UUID REFERENCES public.usuarios_perfil(id) ON DELETE SET NULL,
    concepto TEXT NOT NULL,
    categoria TEXT NOT NULL DEFAULT 'material'
        CHECK (categoria IN ('material', 'mano_obra', 'subcontrato', 'equipo', 'otro')),
    proveedor_nombre TEXT,
    monto_cop NUMERIC(14, 2) NOT NULL CHECK (monto_cop > 0),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    factura_url TEXT,
    notas TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_obra_compras_obra_id
    ON public.obra_compras(obra_id, fecha DESC);

ALTER TABLE public.obra_compras ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admin acceso total a compras"
    ON public.obra_compras FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen compras de su organizacion"
    ON public.obra_compras FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_compras.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );

CREATE POLICY "Org admin e ingeniero registran compras"
    ON public.obra_compras FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_compras.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin elimina compras"
    ON public.obra_compras FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_compras.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin'])
        )
    );
