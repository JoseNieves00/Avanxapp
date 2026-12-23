# Avanxapp — Contexto del Producto y Arquitectura

## 1. Producto y cliente objetivo
**Avanxapp** es una PWA B2B para **empresas de construcción, remodelación y adecuaciones en Colombia** (y contratistas independientes como empresas de 1 usuario).

- **Propuesta de valor para gerencia**: saber en un minuto cómo van todas sus obras (avance real vs. programado, días de atraso, presupuesto vs. gastado real, incidencias abiertas) sin llamar al residente.
- **Propuesta de valor en campo**: reportar avance diario con voz e IA (Groq Whisper + Llama 3.3) y fotos en menos de 2 minutos, con soporte offline.
- **Propuesta de valor para el cliente final**: portal web sin contraseña (`/v/:token`) con marca de la empresa, avance por fases, bitácora con fotos, visor 3D/360 opcional, aprobación de adicionales y acta de conformidad con registro inmutable.

---

## 2. Arquitectura y modelo de datos vigente
El código y las migraciones SQL (`supabase/migrations/20261123000001` a `20261223000002`) son la fuente de verdad:

- **Multi-tenancy y roles**:
  - `planes_suscripcion`: planes comerciales (`Starter`, `Pro`, `Enterprise`).
  - `organizaciones`: empresa cliente, marca blanca (`logo_url`, `color_primario`, `color_secundario`), estado (`activa`, `suspendida`, `en_prueba`).
  - `usuarios_perfil`: perfil vinculado a `auth.users` (`is_super_admin`).
  - `organizacion_miembros`: relación usuario ↔ organización con rol (`org_admin`, `ingeniero`, `campo`, `cliente`, `auditor`). `campo` reporta, pero no ve presupuesto, compras ni adicionales.
  - **Revisión de reportes**: lo que reporta `campo` queda `pendiente`; `org_admin`/`ingeniero` lo aprueban, corrigen, devuelven o anulan (historial en `diario_revisiones`). Solo lo aprobado suma avance y llega al cliente.
- **Reglas en Postgres**: contraseña temporal sin cambiar (`seguridad_cuenta`) = sin acceso; suscripción suspendida = solo lectura; límite de usuarios por plan; una cuenta por empresa; el plan y los límites solo los cambia el super admin.
- **Obras, avance y bitácora**:
  - `obras`: datos del proyecto, fechas (el presupuesto va aparte, en `obra_finanzas`), `token_hash` (HMAC-SHA256) y conformidad de entrega (`entregado_a_conformidad`, `entregado_cliente_nombre`, `entregado_at`, `entregado_notas`).
  - `obra_etapas`: fases medibles (`cantidad` o `checklist`), peso porcentual y fechas programadas (`fecha_inicio_estimada`, `fecha_fin_estimada`).
  - `diario_obra_entradas` y `diario_fotos`: bitácora con transcripción/resumen IA y fotos en bucket privado `obra-fotos` (`<organizacion_id>/<obra_id>/<foto_id>`).
- **Control financiero, adicionales, incidencias y catálogos**:
  - `obra_adicionales` y `obra_portal_eventos`: adicionales aprobados/rechazados desde `/v/:token` con auditoría append-only (nombre, fecha, IP, user-agent, `payload_hash`).
  - `obra_compras`: gastos reales por obra y fase (`material`, `mano_obra`, `subcontrato`, `equipo`, `otro`).
  - `obra_incidencias`: problemas abiertos con severidad, responsable y fecha límite.
  - `proveedores`, `materiales`, `consumos` (append-only) y `plantillas_proyecto`.

---

## 3. Reglas de sincronización y seguridad
- **RLS estricto**: cero políticas `USING (true)` públicas. Todo acceso de usuario se filtra por `is_org_member` / `has_org_role` / `is_super_admin`.
- **Portal del cliente (`/v/:token`)**: se sirve exclusivamente desde la Edge Function `owner-view` (`service_role` en servidor, URLs firmadas de 1 h para fotos).
- **Offline-first con sync (`src/lib/sync.ts`)**: Dexie (v12) guarda el estado local y la cola `outbox` / `mediaQueue`; al haber red y sesión activa, empuja en orden FIFO, sube fotos a `obra-fotos` y descarga cambios del servidor sin pisar registros pendientes en `outbox`.
- **Auth**: correo o teléfono colombiano convertido a correo sintético (`_shared/phone.ts`), cambio de clave obligatorio cuando `must_change_password = true`.
