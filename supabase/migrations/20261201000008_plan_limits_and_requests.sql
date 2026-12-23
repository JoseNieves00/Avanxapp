-- ==============================================================================
-- AVANXAPP — FASE 2/3: LÍMITES DE PLAN EN SERVIDOR Y SOLICITUDES DE MATERIAL
-- Archivo: supabase/migrations/20261201000008_plan_limits_and_requests.sql
-- ==============================================================================

-- 1. ENFORCEMENT DE LÍMITE DE OBRAS Y ESTADO DE SUSCRIPCIÓN EN POSTGRES
CREATE OR REPLACE FUNCTION public.enforce_obra_plan_limit()
RETURNS TRIGGER AS $$
DECLARE
    org_estado TEXT;
    org_limite INTEGER;
    obras_actuales INTEGER;
BEGIN
    SELECT estado, limite_obras_activas
      INTO org_estado, org_limite
      FROM public.organizaciones
     WHERE id = NEW.organizacion_id;

    IF org_estado IS NULL THEN
        RAISE EXCEPTION 'Organización no encontrada';
    END IF;

    IF org_estado = 'suspendida' THEN
        RAISE EXCEPTION 'La suscripción de la organización está suspendida.';
    END IF;

    IF NEW.estado IN ('activa', 'pausada') AND NEW.deleted_at IS NULL THEN
        SELECT COUNT(*)
          INTO obras_actuales
          FROM public.obras
         WHERE organizacion_id = NEW.organizacion_id
           AND id <> NEW.id
           AND estado IN ('activa', 'pausada')
           AND deleted_at IS NULL;

        IF obras_actuales >= COALESCE(org_limite, 3) THEN
            RAISE EXCEPTION 'Alcanzaste el límite de obras activas de tu plan (%).', org_limite;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_enforce_obra_plan_limit ON public.obras;
CREATE TRIGGER trg_enforce_obra_plan_limit
    BEFORE INSERT ON public.obras
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_obra_plan_limit();

-- 2. SOLICITUDES DE MATERIAL DESDE OBRA -> APROBACIÓN -> PEDIDO
CREATE TABLE IF NOT EXISTS public.solicitudes_material (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
    etapa_id UUID REFERENCES public.obra_etapas(id) ON DELETE SET NULL,
    proveedor_id UUID REFERENCES public.proveedores(id) ON DELETE SET NULL,
    solicitante_id UUID REFERENCES public.usuarios_perfil(id) ON DELETE SET NULL,
    material_nombre TEXT NOT NULL,
    cantidad NUMERIC(12, 3) NOT NULL CHECK (cantidad > 0),
    unidad TEXT NOT NULL DEFAULT 'und',
    estado TEXT NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN ('pendiente', 'aprobada', 'pedida', 'en_sitio', 'rechazada')),
    notas TEXT,
    aprobado_por TEXT,
    aprobado_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_solicitudes_material_obra
    ON public.solicitudes_material(obra_id, estado, created_at DESC);

ALTER TABLE public.solicitudes_material ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admin acceso total a solicitudes"
    ON public.solicitudes_material FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen solicitudes de su organizacion"
    ON public.solicitudes_material FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = solicitudes_material.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );

CREATE POLICY "Org admin e ingeniero crean solicitudes"
    ON public.solicitudes_material FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = solicitudes_material.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin e ingeniero actualizan solicitudes"
    ON public.solicitudes_material FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = solicitudes_material.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = solicitudes_material.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin elimina solicitudes"
    ON public.solicitudes_material FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = solicitudes_material.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin'])
        )
    );
