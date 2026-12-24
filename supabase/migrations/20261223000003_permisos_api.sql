-- ==============================================================================
-- AVANXAPP — PERMISOS DE TABLA PARA LA API
-- Archivo: supabase/migrations/20261223000003_permisos_api.sql
-- ==============================================================================
-- El proyecto no concede permisos automáticos sobre las tablas nuevas: sin esto,
-- la app y las Edge Functions reciben "permission denied". Qué filas ve cada
-- usuario lo sigue decidiendo RLS. `anon` no recibe nada: la app exige sesión y
-- el portal del cliente pasa por `owner-view`.
-- ==============================================================================

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
    TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;

-- El estado de la contraseña temporal solo lo escribe el servidor.
REVOKE INSERT, UPDATE, DELETE ON public.seguridad_cuenta FROM authenticated;
