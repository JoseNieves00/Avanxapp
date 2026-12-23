-- ==============================================================================
-- AVANXAPP — CIERRE DE RIESGOS ANTES DE INVITAR TESTERS
-- Archivo: supabase/migrations/20261223000002_cierre_riesgos.sql
-- Requiere: 20261223000001_revision_roles_constancia.sql
-- ==============================================================================
-- 1. El presupuesto sale de `obras` (la leen todos) a `obra_finanzas`.
-- 2. Con contraseña temporal no se lee ni se escribe nada de la empresa.
-- 3. Con la suscripción suspendida solo se puede consultar.
-- 4. El límite de usuarios del plan se aplica en Postgres.
-- 5. Una cuenta pertenece a una sola empresa y el equipo solo lo cambia el servidor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. PRESUPUESTO SEPARADO
-- ------------------------------------------------------------------------------
CREATE TABLE public.obra_finanzas (
    obra_id UUID PRIMARY KEY REFERENCES public.obras(id) ON DELETE CASCADE,
    presupuesto_estimado NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (presupuesto_estimado >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.obra_finanzas (obra_id, presupuesto_estimado)
SELECT id, GREATEST(0, COALESCE(presupuesto_estimado, 0)) FROM public.obras;

ALTER TABLE public.obras DROP COLUMN presupuesto_estimado;

ALTER TABLE public.obra_finanzas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Roles con acceso financiero leen el presupuesto"
    ON public.obra_finanzas FOR SELECT
    USING (public.is_super_admin() OR public.has_obra_role(obra_id, ARRAY['org_admin', 'ingeniero', 'auditor']));

CREATE POLICY "Org admin e ingeniero registran el presupuesto"
    ON public.obra_finanzas FOR INSERT
    WITH CHECK (public.is_super_admin() OR public.has_obra_role(obra_id, ARRAY['org_admin', 'ingeniero']));

CREATE POLICY "Org admin e ingeniero actualizan el presupuesto"
    ON public.obra_finanzas FOR UPDATE
    USING (public.is_super_admin() OR public.has_obra_role(obra_id, ARRAY['org_admin', 'ingeniero']))
    WITH CHECK (public.is_super_admin() OR public.has_obra_role(obra_id, ARRAY['org_admin', 'ingeniero']));

-- ------------------------------------------------------------------------------
-- 2. CAMBIO DE CONTRASEÑA OBLIGATORIO
-- ------------------------------------------------------------------------------
-- Ningún usuario puede escribir esta tabla: la llena `org-team` (service_role) y
-- la libera el trigger cuando la contraseña cambia de verdad.
CREATE TABLE public.seguridad_cuenta (
    user_id UUID PRIMARY KEY REFERENCES public.usuarios_perfil(id) ON DELETE CASCADE,
    debe_cambiar_clave BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
ALTER TABLE public.seguridad_cuenta ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Cada quien consulta su estado"
    ON public.seguridad_cuenta FOR SELECT
    USING (user_id = auth.uid());

-- Cuentas que ya estaban pendientes de cambiar la contraseña.
INSERT INTO public.seguridad_cuenta (user_id)
SELECT p.id
  FROM public.usuarios_perfil p
  JOIN auth.users u ON u.id = p.id
 WHERE u.raw_user_meta_data ->> 'must_change_password' = 'true';

CREATE FUNCTION public.liberar_cambio_clave()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password THEN
        UPDATE public.seguridad_cuenta
           SET debe_cambiar_clave = false, updated_at = timezone('utc'::text, now())
         WHERE user_id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE TRIGGER trg_liberar_cambio_clave
    AFTER UPDATE OF encrypted_password ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.liberar_cambio_clave();

CREATE FUNCTION public.cuenta_bloqueada()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.seguridad_cuenta
         WHERE user_id = auth.uid() AND debe_cambiar_clave
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Todas las políticas pasan por estas tres funciones.
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN NOT public.cuenta_bloqueada() AND EXISTS (
        SELECT 1 FROM public.usuarios_perfil
         WHERE id = auth.uid() AND is_super_admin = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.is_org_member(org_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN NOT public.cuenta_bloqueada() AND EXISTS (
        SELECT 1 FROM public.organizacion_miembros
         WHERE organizacion_id = org_id AND user_id = auth.uid()
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.has_org_role(org_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN AS $$
BEGIN
    RETURN NOT public.cuenta_bloqueada() AND EXISTS (
        SELECT 1 FROM public.organizacion_miembros
         WHERE organizacion_id = org_id
           AND user_id = auth.uid()
           AND rol = ANY(allowed_roles)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- ------------------------------------------------------------------------------
-- 3. SUSCRIPCIÓN SUSPENDIDA: SOLO CONSULTA
-- ------------------------------------------------------------------------------
-- Las Edge Functions (auth.uid() nulo) validan la suscripción por su cuenta; así
-- el cliente final puede seguir respondiendo desde el portal.
CREATE FUNCTION public.bloquear_org_suspendida()
RETURNS TRIGGER AS $$
DECLARE
    fila JSONB;
    org UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN
        fila := to_jsonb(OLD);
    ELSE
        fila := to_jsonb(NEW);
    END IF;

    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        IF TG_TABLE_NAME = 'organizaciones' THEN
            org := (fila ->> 'id')::uuid;
        ELSIF fila ? 'organizacion_id' THEN
            org := (fila ->> 'organizacion_id')::uuid;
        ELSE
            SELECT o.organizacion_id INTO org FROM public.obras o WHERE o.id = (fila ->> 'obra_id')::uuid;
        END IF;

        IF EXISTS (SELECT 1 FROM public.organizaciones WHERE id = org AND estado = 'suspendida') THEN
            RAISE EXCEPTION 'La suscripción de la organización está suspendida: solo puedes consultar.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DO $$
DECLARE
    tabla TEXT;
BEGIN
    FOREACH tabla IN ARRAY ARRAY[
        'organizaciones', 'obras', 'obra_finanzas', 'obra_etapas', 'diario_obra_entradas',
        'diario_fotos', 'obra_adicionales', 'obra_compras', 'obra_incidencias',
        'solicitudes_material', 'proveedores', 'materiales', 'consumos', 'plantillas_proyecto'
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_bloquear_org_suspendida BEFORE INSERT OR UPDATE OR DELETE ON public.%I '
            'FOR EACH ROW EXECUTE FUNCTION public.bloquear_org_suspendida()',
            tabla
        );
    END LOOP;
END;
$$;

CREATE POLICY "Sin subir fotos con la suscripción suspendida"
    ON storage.objects AS RESTRICTIVE FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id <> 'obra-fotos'
        OR NOT EXISTS (
            SELECT 1 FROM public.organizaciones o
             WHERE o.id::text = (storage.foldername(name))[1] AND o.estado = 'suspendida'
        )
    );

-- El administrador de la empresa edita su marca, no su plan.
CREATE FUNCTION public.proteger_organizacion()
RETURNS TRIGGER AS $$
BEGIN
    IF auth.uid() IS NULL OR public.is_super_admin() THEN
        RETURN NEW;
    END IF;
    NEW.plan_id := OLD.plan_id;
    NEW.estado := OLD.estado;
    NEW.limite_obras_activas := OLD.limite_obras_activas;
    NEW.limite_usuarios := OLD.limite_usuarios;
    NEW.storage_usado_mb := OLD.storage_usado_mb;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE TRIGGER trg_proteger_organizacion
    BEFORE UPDATE ON public.organizaciones
    FOR EACH ROW EXECUTE FUNCTION public.proteger_organizacion();

-- ------------------------------------------------------------------------------
-- 4 y 5. EQUIPO: LÍMITE DE USUARIOS Y UNA SOLA EMPRESA POR CUENTA
-- ------------------------------------------------------------------------------
CREATE FUNCTION public.validar_miembro()
RETURNS TRIGGER AS $$
DECLARE
    org_estado TEXT;
    org_limite INTEGER;
BEGIN
    IF public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- Un upsert sobre un miembro existente solo cambia su rol.
    IF EXISTS (
        SELECT 1 FROM public.organizacion_miembros
         WHERE organizacion_id = NEW.organizacion_id AND user_id = NEW.user_id
    ) THEN
        RETURN NEW;
    END IF;

    IF EXISTS (SELECT 1 FROM public.organizacion_miembros WHERE user_id = NEW.user_id) THEN
        RAISE EXCEPTION 'Esa cuenta ya pertenece a otra empresa.';
    END IF;

    -- El bloqueo de la fila evita que dos invitaciones simultáneas pasen el límite.
    SELECT estado, limite_usuarios INTO org_estado, org_limite
      FROM public.organizaciones WHERE id = NEW.organizacion_id FOR UPDATE;

    IF org_estado = 'suspendida' THEN
        RAISE EXCEPTION 'La suscripción de la organización está suspendida: solo puedes consultar.';
    END IF;

    IF (SELECT COUNT(*) FROM public.organizacion_miembros WHERE organizacion_id = NEW.organizacion_id) >= org_limite THEN
        RAISE EXCEPTION 'Alcanzaste el límite de usuarios de tu plan (%).', org_limite;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE TRIGGER trg_validar_miembro
    BEFORE INSERT ON public.organizacion_miembros
    FOR EACH ROW EXECUTE FUNCTION public.validar_miembro();

-- El equipo se gestiona solo con la Edge Function `org-team`.
DROP POLICY IF EXISTS "Org admin gestiona miembros de su organizacion" ON public.organizacion_miembros;
DROP POLICY IF EXISTS "Org admin actualiza miembros de su organizacion" ON public.organizacion_miembros;
DROP POLICY IF EXISTS "Org admin elimina miembros de su organizacion" ON public.organizacion_miembros;

-- La política anterior se consultaba a sí misma (recursión infinita) y nadie podía
-- actualizar su perfil. El trigger cubre lo que intentaba proteger, y además el
-- correo: `org-team` busca cuentas por él.
DROP POLICY IF EXISTS "Usuario actualiza su propio perfil sin elevar privilegios" ON public.usuarios_perfil;
CREATE POLICY "Usuario actualiza su propio perfil"
    ON public.usuarios_perfil FOR UPDATE
    USING (id = auth.uid() AND NOT public.cuenta_bloqueada())
    WITH CHECK (id = auth.uid());

CREATE FUNCTION public.proteger_perfil()
RETURNS TRIGGER AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        NEW.email := OLD.email;
        NEW.is_super_admin := OLD.is_super_admin;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE TRIGGER trg_proteger_perfil
    BEFORE UPDATE ON public.usuarios_perfil
    FOR EACH ROW EXECUTE FUNCTION public.proteger_perfil();
