-- ==============================================================================
-- AVANXAPP — FASE 1: BUCKET PRIVADO DE FOTOS POR ORGANIZACIÓN
-- Archivo: supabase/migrations/20261201000003_storage_fotos.sql
-- ==============================================================================
-- Ruta esperada en Storage: <organizacion_id>/<obra_id>/<foto_id>.jpg
-- ==============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'obra-fotos',
    'obra-fotos',
    false,
    10485760, -- 10 MB por foto
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Miembros leen fotos de su organizacion en storage" ON storage.objects;
DROP POLICY IF EXISTS "Org admin e ingeniero suben fotos en storage" ON storage.objects;
DROP POLICY IF EXISTS "Org admin elimina fotos en storage" ON storage.objects;

CREATE POLICY "Miembros leen fotos de su organizacion en storage"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'obra-fotos'
        AND (
            public.is_super_admin()
            OR public.is_org_member(((storage.foldername(name))[1])::uuid)
        )
    );

CREATE POLICY "Org admin e ingeniero suben fotos en storage"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'obra-fotos'
        AND (
            public.is_super_admin()
            OR public.has_org_role(((storage.foldername(name))[1])::uuid, ARRAY['org_admin', 'ingeniero'])
        )
    );

CREATE POLICY "Org admin elimina fotos en storage"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'obra-fotos'
        AND (
            public.is_super_admin()
            OR public.has_org_role(((storage.foldername(name))[1])::uuid, ARRAY['org_admin'])
        )
    );
