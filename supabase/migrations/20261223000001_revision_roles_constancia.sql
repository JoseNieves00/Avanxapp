-- ==============================================================================
-- AVANXAPP — REVISIÓN DE REPORTES, ROL DE CAMPO Y CONSTANCIA DE ADICIONALES
-- Archivo: supabase/migrations/20261223000001_revision_roles_constancia.sql
-- ==============================================================================
-- 1. Rol `campo`: reporta, pero no ve plata ni aprueba.
-- 2. Cada reporte tiene estado de revisión y deja historial al corregirse.
-- 3. El avance de cada fase se calcula en Postgres a partir de los reportes
--    aprobados (ningún cliente edita el saldo).
-- 4. Los adicionales solo se responden desde el portal y, respondidos, no se
--    modifican ni se borran.
-- 5. Columnas que la app ya usaba y no existían en el servidor.
-- `auth.uid() IS NULL` identifica a service_role (Edge Functions) y mantenimiento.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. COLUMNAS
-- ------------------------------------------------------------------------------
ALTER TABLE public.organizacion_miembros DROP CONSTRAINT IF EXISTS organizacion_miembros_rol_check;
ALTER TABLE public.organizacion_miembros
    ADD CONSTRAINT organizacion_miembros_rol_check
    CHECK (rol IN ('org_admin', 'ingeniero', 'campo', 'cliente', 'auditor'));

ALTER TABLE public.obras
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.obra_etapas
    ADD COLUMN IF NOT EXISTS cantidad_base NUMERIC(12, 3) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS materiales_suministros JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE public.diario_obra_entradas
    ADD COLUMN IF NOT EXISTS estado_revision TEXT NOT NULL DEFAULT 'aprobado'
        CHECK (estado_revision IN ('pendiente', 'aprobado', 'devuelto', 'anulado')),
    ADD COLUMN IF NOT EXISTS revisado_por UUID REFERENCES public.usuarios_perfil(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS revisado_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS motivo_revision TEXT,
    ADD COLUMN IF NOT EXISTS autor_nombre TEXT;

ALTER TABLE public.materiales
    ADD COLUMN IF NOT EXISTS categoria TEXT NOT NULL DEFAULT '';

ALTER TABLE public.proveedores
    ADD COLUMN IF NOT EXISTS contacto TEXT,
    ADD COLUMN IF NOT EXISTS direccion TEXT;

ALTER TABLE public.consumos
    ADD COLUMN IF NOT EXISTS etapa_id UUID REFERENCES public.obra_etapas(id) ON DELETE SET NULL;

-- Lo acumulado que no está respaldado por reportes se conserva como saldo base.
UPDATE public.obra_etapas e
   SET cantidad_base = GREATEST(
       0,
       COALESCE(e.cantidad_acumulada, 0) - COALESCE(
           (SELECT SUM(d.cantidad_reportada) FROM public.diario_obra_entradas d WHERE d.etapa_id = e.id), 0
       )
   );

-- ------------------------------------------------------------------------------
-- 2. AVANCE DE FASE CALCULADO
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calcular_avance_etapa()
RETURNS TRIGGER AS $$
DECLARE
    aprobado NUMERIC;
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.cantidad_base := 0;
    ELSE
        NEW.cantidad_base := OLD.cantidad_base;
    END IF;

    IF NEW.tipo_medicion = 'cantidad' THEN
        SELECT COALESCE(SUM(d.cantidad_reportada), 0)
          INTO aprobado
          FROM public.diario_obra_entradas d
         WHERE d.etapa_id = NEW.id
           AND d.obra_id = NEW.obra_id
           AND d.estado_revision = 'aprobado';

        NEW.cantidad_acumulada := NEW.cantidad_base + aprobado;
        IF COALESCE(NEW.cantidad_total, 0) > 0 THEN
            NEW.porcentaje := LEAST(100, ROUND(NEW.cantidad_acumulada * 100 / NEW.cantidad_total, 1));
        END IF;
        NEW.estado := CASE
            WHEN NEW.porcentaje >= 100 THEN 'completada'
            WHEN NEW.porcentaje > 0 THEN 'en_progreso'
            ELSE 'pendiente'
        END;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_calcular_avance_etapa ON public.obra_etapas;
CREATE TRIGGER trg_calcular_avance_etapa
    BEFORE INSERT OR UPDATE ON public.obra_etapas
    FOR EACH ROW EXECUTE FUNCTION public.calcular_avance_etapa();

-- ------------------------------------------------------------------------------
-- 3. REPORTES: AUTOR, REVISIÓN E HISTORIAL
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preparar_entrada_diario()
RETURNS TRIGGER AS $$
DECLARE
    org UUID;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        NEW.obra_id := OLD.obra_id;
        NEW.captured_at := OLD.captured_at;
        NEW.created_at := OLD.created_at;
        -- Un reporte anulado no vuelve a la vida.
        IF OLD.estado_revision = 'anulado' THEN
            NEW.estado_revision := 'anulado';
            NEW.cantidad_reportada := OLD.cantidad_reportada;
        END IF;
    END IF;

    IF NEW.etapa_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.obra_etapas e WHERE e.id = NEW.etapa_id AND e.obra_id = NEW.obra_id
    ) THEN
        RAISE EXCEPTION 'La fase no pertenece a esta obra.';
    END IF;

    IF COALESCE(NEW.cantidad_reportada, 0) < 0 THEN
        RAISE EXCEPTION 'La cantidad reportada no puede ser negativa.';
    END IF;

    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        SELECT o.organizacion_id INTO org FROM public.obras o WHERE o.id = NEW.obra_id;
        SELECT p.id, p.nombre_completo INTO NEW.ingeniero_id, NEW.autor_nombre
          FROM public.usuarios_perfil p WHERE p.id = auth.uid();
        IF NOT (public.is_super_admin() OR public.has_org_role(org, ARRAY['org_admin', 'ingeniero'])) THEN
            NEW.estado_revision := 'pendiente';
            NEW.revisado_por := NULL;
            NEW.revisado_at := NULL;
            NEW.motivo_revision := NULL;
        END IF;
    ELSE
        NEW.ingeniero_id := OLD.ingeniero_id;
        NEW.autor_nombre := OLD.autor_nombre;
        IF NEW.estado_revision IS DISTINCT FROM OLD.estado_revision THEN
            SELECT p.id INTO NEW.revisado_por FROM public.usuarios_perfil p WHERE p.id = auth.uid();
            NEW.revisado_at := timezone('utc'::text, now());
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_preparar_entrada_diario ON public.diario_obra_entradas;
CREATE TRIGGER trg_preparar_entrada_diario
    BEFORE INSERT OR UPDATE ON public.diario_obra_entradas
    FOR EACH ROW EXECUTE FUNCTION public.preparar_entrada_diario();

CREATE TABLE IF NOT EXISTS public.diario_revisiones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entrada_id UUID NOT NULL REFERENCES public.diario_obra_entradas(id) ON DELETE CASCADE,
    obra_id UUID NOT NULL REFERENCES public.obras(id) ON DELETE CASCADE,
    anterior JSONB NOT NULL,
    cambiado_por UUID REFERENCES public.usuarios_perfil(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
ALTER TABLE public.diario_revisiones ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.propagar_entrada_diario()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND (
        OLD.estado_revision, OLD.cantidad_reportada, OLD.nota_tecnica, OLD.resumen_cliente_ia
    ) IS DISTINCT FROM (
        NEW.estado_revision, NEW.cantidad_reportada, NEW.nota_tecnica, NEW.resumen_cliente_ia
    ) THEN
        INSERT INTO public.diario_revisiones (entrada_id, obra_id, anterior, cambiado_por)
        VALUES (
            OLD.id, OLD.obra_id, to_jsonb(OLD),
            (SELECT p.id FROM public.usuarios_perfil p WHERE p.id = auth.uid())
        );
    END IF;

    -- Tocar la fase dispara el recálculo de su avance.
    IF TG_OP <> 'DELETE' THEN
        UPDATE public.obra_etapas SET updated_at = timezone('utc'::text, now()) WHERE id = NEW.etapa_id;
    END IF;
    IF TG_OP <> 'INSERT' THEN
        IF TG_OP = 'DELETE' OR OLD.etapa_id IS DISTINCT FROM NEW.etapa_id THEN
            UPDATE public.obra_etapas SET updated_at = timezone('utc'::text, now()) WHERE id = OLD.etapa_id;
        END IF;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_propagar_entrada_diario ON public.diario_obra_entradas;
CREATE TRIGGER trg_propagar_entrada_diario
    AFTER INSERT OR UPDATE OR DELETE ON public.diario_obra_entradas
    FOR EACH ROW EXECUTE FUNCTION public.propagar_entrada_diario();

CREATE OR REPLACE FUNCTION public.validar_foto_diario()
RETURNS TRIGGER AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.diario_obra_entradas d WHERE d.id = NEW.entrada_id AND d.obra_id = NEW.obra_id
    ) THEN
        RAISE EXCEPTION 'El reporte de la foto no pertenece a esta obra.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_validar_foto_diario ON public.diario_fotos;
CREATE TRIGGER trg_validar_foto_diario
    BEFORE INSERT OR UPDATE ON public.diario_fotos
    FOR EACH ROW EXECUTE FUNCTION public.validar_foto_diario();

-- ------------------------------------------------------------------------------
-- 4. ADICIONALES CON CONSTANCIA
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proteger_adicional()
RETURNS TRIGGER AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.estado := 'pendiente';
        NEW.aprobado_at := NULL;
        NEW.aprobado_por_nombre := NULL;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.estado <> 'pendiente' THEN
            RETURN OLD;
        END IF;
        NEW.obra_id := OLD.obra_id;
        NEW.estado := OLD.estado;
        NEW.aprobado_at := OLD.aprobado_at;
        NEW.aprobado_por_nombre := OLD.aprobado_por_nombre;
        RETURN NEW;
    END IF;

    -- DELETE: se omite en silencio (salvo que se esté borrando la obra completa).
    IF OLD.estado <> 'pendiente' AND EXISTS (SELECT 1 FROM public.obras o WHERE o.id = OLD.obra_id) THEN
        RETURN NULL;
    END IF;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_proteger_adicional ON public.obra_adicionales;
CREATE TRIGGER trg_proteger_adicional
    BEFORE INSERT OR UPDATE OR DELETE ON public.obra_adicionales
    FOR EACH ROW EXECUTE FUNCTION public.proteger_adicional();

-- ------------------------------------------------------------------------------
-- 5. OBRAS: ENLACE Y CONFORMIDAD SOLO DESDE EL SERVIDOR
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proteger_obra()
RETURNS TRIGGER AS $$
BEGIN
    IF auth.uid() IS NULL OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.token_hash := NULL;
        NEW.token_version := 1;
        NEW.entregado_a_conformidad := false;
        NEW.entregado_cliente_nombre := NULL;
        NEW.entregado_at := NULL;
        NEW.entregado_notas := NULL;
        RETURN NEW;
    END IF;

    NEW.organizacion_id := OLD.organizacion_id;
    NEW.token_hash := OLD.token_hash;
    NEW.token_version := OLD.token_version;
    IF OLD.token_hash IS NOT NULL THEN
        NEW.token_cliente := OLD.token_cliente;
    END IF;
    NEW.entregado_a_conformidad := OLD.entregado_a_conformidad;
    NEW.entregado_cliente_nombre := OLD.entregado_cliente_nombre;
    NEW.entregado_at := OLD.entregado_at;
    NEW.entregado_notas := OLD.entregado_notas;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_proteger_obra ON public.obras;
CREATE TRIGGER trg_proteger_obra
    BEFORE INSERT OR UPDATE ON public.obras
    FOR EACH ROW EXECUTE FUNCTION public.proteger_obra();

-- El límite del plan también aplica al reactivar una obra archivada o entregada.
DROP TRIGGER IF EXISTS trg_enforce_obra_plan_limit_reactivar ON public.obras;
CREATE TRIGGER trg_enforce_obra_plan_limit_reactivar
    BEFORE UPDATE OF estado, deleted_at ON public.obras
    FOR EACH ROW
    WHEN (
        NEW.estado IN ('activa', 'pausada') AND NEW.deleted_at IS NULL
        AND (OLD.estado NOT IN ('activa', 'pausada') OR OLD.deleted_at IS NOT NULL)
    )
    EXECUTE FUNCTION public.enforce_obra_plan_limit();

-- ------------------------------------------------------------------------------
-- 6. PERMISOS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_obra_role(p_obra UUID, allowed_roles TEXT[])
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.obras o
         WHERE o.id = p_obra AND public.has_org_role(o.organizacion_id, allowed_roles)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Plata: la ven administrador, ingeniero y auditor.
DROP POLICY IF EXISTS "Miembros leen compras de su organizacion" ON public.obra_compras;
CREATE POLICY "Roles con acceso financiero leen compras"
    ON public.obra_compras FOR SELECT
    USING (public.has_obra_role(obra_id, ARRAY['org_admin', 'ingeniero', 'auditor']));

DROP POLICY IF EXISTS "Miembros leen adicionales de su organizacion" ON public.obra_adicionales;
CREATE POLICY "Roles con acceso financiero leen adicionales"
    ON public.obra_adicionales FOR SELECT
    USING (public.has_obra_role(obra_id, ARRAY['org_admin', 'ingeniero', 'auditor']));

DROP POLICY IF EXISTS "Miembros leen eventos de portal de su organizacion" ON public.obra_portal_eventos;
CREATE POLICY "Roles con acceso financiero leen eventos de portal"
    ON public.obra_portal_eventos FOR SELECT
    USING (public.has_obra_role(obra_id, ARRAY['org_admin', 'ingeniero', 'auditor']));

CREATE POLICY "Roles de supervision leen historial de reportes"
    ON public.diario_revisiones FOR SELECT
    USING (
        public.is_super_admin()
        OR public.has_obra_role(obra_id, ARRAY['org_admin', 'ingeniero', 'auditor'])
    );

-- El rol de campo registra, pero no actualiza ni borra.
CREATE POLICY "Campo crea entradas"
    ON public.diario_obra_entradas FOR INSERT
    WITH CHECK (public.has_obra_role(obra_id, ARRAY['campo']));

CREATE POLICY "Campo crea fotos"
    ON public.diario_fotos FOR INSERT
    WITH CHECK (public.has_obra_role(obra_id, ARRAY['campo']));

CREATE POLICY "Campo crea incidencias"
    ON public.obra_incidencias FOR INSERT
    WITH CHECK (public.has_obra_role(obra_id, ARRAY['campo']));

CREATE POLICY "Campo crea solicitudes"
    ON public.solicitudes_material FOR INSERT
    WITH CHECK (public.has_obra_role(obra_id, ARRAY['campo']));

CREATE POLICY "Campo registra consumos"
    ON public.consumos FOR INSERT
    WITH CHECK (public.has_obra_role(obra_id, ARRAY['campo']));

CREATE POLICY "Campo sube fotos en storage"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'obra-fotos'
        AND public.has_org_role(((storage.foldername(name))[1])::uuid, ARRAY['campo'])
    );
