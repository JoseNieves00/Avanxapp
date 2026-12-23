-- ==============================================================================
-- AVANXAPP — FASE 0: ENDURECIMIENTO DE SEGURIDAD Y RLS
-- Archivo: supabase/migrations/20261201000001_security_hardening.sql
-- ==============================================================================
-- 1. Fija search_path = '' en funciones SECURITY DEFINER.
-- 2. Elimina todas las políticas públicas USING (true) (el portal del cliente
--    debe servirse únicamente vía Edge Function owner-view con service_role).
-- 3. Separa permisos por operación (SELECT vs INSERT/UPDATE/DELETE) y por rol
--    (org_admin / ingeniero escriben; cliente / auditor solo leen), con WITH CHECK.
-- 4. Agrega políticas faltantes en usuarios_perfil, organizacion_miembros y
--    planes_suscripcion.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. FUNCIONES HELPER SEGURAS (SET search_path = '')
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.usuarios_perfil
        WHERE id = auth.uid() AND is_super_admin = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.is_org_member(org_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.organizacion_miembros
        WHERE organizacion_id = org_id AND user_id = auth.uid()
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.has_org_role(org_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.organizacion_miembros
        WHERE organizacion_id = org_id
          AND user_id = auth.uid()
          AND rol = ANY(allowed_roles)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- ------------------------------------------------------------------------------
-- 2. ELIMINAR POLÍTICAS INSEGURAS / DEMASIADO AMPLIAS DE LA MIGRACIÓN INICIAL
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Acceso publico de lectura por token para cliente" ON public.obras;
DROP POLICY IF EXISTS "Lectura publica de etapas de obra activa" ON public.obra_etapas;
DROP POLICY IF EXISTS "Lectura publica de entradas de diario" ON public.diario_obra_entradas;
DROP POLICY IF EXISTS "Lectura publica de fotos" ON public.diario_fotos;
DROP POLICY IF EXISTS "Lectura publica de adicionales" ON public.obra_adicionales;

DROP POLICY IF EXISTS "Super admin acceso total a organizaciones" ON public.organizaciones;
DROP POLICY IF EXISTS "Super admin acceso total a obras" ON public.obras;
DROP POLICY IF EXISTS "Miembros de la organizacion pueden ver y gestionar sus obras" ON public.obras;
DROP POLICY IF EXISTS "Acceso a etapas por pertenencia de obra" ON public.obra_etapas;
DROP POLICY IF EXISTS "Acceso a entradas de diario por pertenencia de obra" ON public.diario_obra_entradas;
DROP POLICY IF EXISTS "Acceso a fotos por pertenencia de obra" ON public.diario_fotos;
DROP POLICY IF EXISTS "Acceso a adicionales por pertenencia de obra" ON public.obra_adicionales;

-- ------------------------------------------------------------------------------
-- 3. PLANES DE SUSCRIPCIÓN
-- ------------------------------------------------------------------------------
ALTER TABLE public.planes_suscripcion ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios autenticados pueden ver planes"
    ON public.planes_suscripcion FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Super admin gestiona planes"
    ON public.planes_suscripcion FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- ------------------------------------------------------------------------------
-- 4. ORGANIZACIONES
-- ------------------------------------------------------------------------------
CREATE POLICY "Super admin acceso total a organizaciones"
    ON public.organizaciones FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Org admin actualiza su organizacion"
    ON public.organizaciones FOR UPDATE
    USING (public.has_org_role(id, ARRAY['org_admin']))
    WITH CHECK (public.has_org_role(id, ARRAY['org_admin']));

-- ------------------------------------------------------------------------------
-- 5. USUARIOS_PERFIL
-- ------------------------------------------------------------------------------
CREATE POLICY "Super admin acceso total a perfiles"
    ON public.usuarios_perfil FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Usuario lee su propio perfil o companeros de org"
    ON public.usuarios_perfil FOR SELECT
    USING (
        id = auth.uid()
        OR EXISTS (
            SELECT 1
            FROM public.organizacion_miembros om_me
            JOIN public.organizacion_miembros om_other
              ON om_me.organizacion_id = om_other.organizacion_id
            WHERE om_me.user_id = auth.uid()
              AND om_other.user_id = public.usuarios_perfil.id
        )
    );

CREATE POLICY "Usuario actualiza su propio perfil sin elevar privilegios"
    ON public.usuarios_perfil FOR UPDATE
    USING (id = auth.uid())
    WITH CHECK (
        id = auth.uid()
        AND is_super_admin = (
            SELECT up.is_super_admin
            FROM public.usuarios_perfil up
            WHERE up.id = auth.uid()
        )
    );

-- ------------------------------------------------------------------------------
-- 6. ORGANIZACION_MIEMBROS
-- ------------------------------------------------------------------------------
CREATE POLICY "Super admin acceso total a miembros"
    ON public.organizacion_miembros FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen equipo de su organizacion"
    ON public.organizacion_miembros FOR SELECT
    USING (public.is_org_member(organizacion_id));

CREATE POLICY "Org admin gestiona miembros de su organizacion"
    ON public.organizacion_miembros FOR INSERT
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin']));

CREATE POLICY "Org admin actualiza miembros de su organizacion"
    ON public.organizacion_miembros FOR UPDATE
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin']))
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin']));

CREATE POLICY "Org admin elimina miembros de su organizacion"
    ON public.organizacion_miembros FOR DELETE
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin']));

-- ------------------------------------------------------------------------------
-- 7. OBRAS
-- ------------------------------------------------------------------------------
CREATE POLICY "Super admin acceso total a obras"
    ON public.obras FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen obras de su organizacion"
    ON public.obras FOR SELECT
    USING (public.is_org_member(organizacion_id));

CREATE POLICY "Org admin e ingeniero crean obras"
    ON public.obras FOR INSERT
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']));

CREATE POLICY "Org admin e ingeniero actualizan obras"
    ON public.obras FOR UPDATE
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']))
    WITH CHECK (public.has_org_role(organizacion_id, ARRAY['org_admin', 'ingeniero']));

CREATE POLICY "Org admin elimina obras"
    ON public.obras FOR DELETE
    USING (public.has_org_role(organizacion_id, ARRAY['org_admin']));

-- ------------------------------------------------------------------------------
-- 8. OBRA_ETAPAS
-- ------------------------------------------------------------------------------
CREATE POLICY "Super admin acceso total a etapas"
    ON public.obra_etapas FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen etapas de su organizacion"
    ON public.obra_etapas FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_etapas.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );

CREATE POLICY "Org admin e ingeniero escriben etapas"
    ON public.obra_etapas FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_etapas.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin e ingeniero actualizan etapas"
    ON public.obra_etapas FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_etapas.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_etapas.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin elimina etapas"
    ON public.obra_etapas FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_etapas.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin'])
        )
    );

-- ------------------------------------------------------------------------------
-- 9. DIARIO_OBRA_ENTRADAS
-- ------------------------------------------------------------------------------
CREATE POLICY "Super admin acceso total a entradas"
    ON public.diario_obra_entradas FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen entradas de su organizacion"
    ON public.diario_obra_entradas FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = diario_obra_entradas.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );

CREATE POLICY "Org admin e ingeniero crean entradas"
    ON public.diario_obra_entradas FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = diario_obra_entradas.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin e ingeniero actualizan entradas"
    ON public.diario_obra_entradas FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = diario_obra_entradas.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = diario_obra_entradas.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin elimina entradas"
    ON public.diario_obra_entradas FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = diario_obra_entradas.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin'])
        )
    );

-- ------------------------------------------------------------------------------
-- 10. DIARIO_FOTOS
-- ------------------------------------------------------------------------------
CREATE POLICY "Super admin acceso total a fotos"
    ON public.diario_fotos FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen fotos de su organizacion"
    ON public.diario_fotos FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = diario_fotos.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );

CREATE POLICY "Org admin e ingeniero crean fotos"
    ON public.diario_fotos FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = diario_fotos.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin elimina fotos"
    ON public.diario_fotos FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = diario_fotos.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin'])
        )
    );

-- ------------------------------------------------------------------------------
-- 11. OBRA_ADICIONALES
-- ------------------------------------------------------------------------------
CREATE POLICY "Super admin acceso total a adicionales"
    ON public.obra_adicionales FOR ALL
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

CREATE POLICY "Miembros leen adicionales de su organizacion"
    ON public.obra_adicionales FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_adicionales.obra_id
              AND public.is_org_member(o.organizacion_id)
        )
    );

CREATE POLICY "Org admin e ingeniero crean adicionales"
    ON public.obra_adicionales FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_adicionales.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin e ingeniero actualizan adicionales"
    ON public.obra_adicionales FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_adicionales.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_adicionales.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin elimina adicionales"
    ON public.obra_adicionales FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.obras o
            WHERE o.id = obra_adicionales.obra_id
              AND public.has_org_role(o.organizacion_id, ARRAY['org_admin'])
        )
    );
