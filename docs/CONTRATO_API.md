# Avanxapp — Contrato de API y Edge Functions

Fuente de verdad entre el frontend (`src/`) y las Edge Functions (`supabase/functions/`).

## 1. Convenciones generales
- **CORS**: restringido a los orígenes de `ALLOWED_ORIGINS` (`_shared/http.ts`).
- **Errores uniformes** (`_shared/errors.ts`): `{ code, message, details? }`.
- **Auth de usuarios**: `Authorization: Bearer <access_token>` (JWT de Supabase Auth). Nunca enviar `anon_key` como token de usuario ni exponer `service_role` al cliente.

---

## 2. Edge Functions

### `POST /functions/v1/groq-ia` (y `/transcribe`)
- **Auth**: JWT de usuario obligatorio (`401 unauthorized` si falta o es inválido). Rate-limit por usuario.
- **`POST /groq-ia/transcribe`** (`multipart/form-data`, campo `file`): transcribe audio (máx. 10 MB) con `whisper-large-v3-turbo` → `{ text }`.
- **`POST /groq-ia`** (`application/json`, `{ transcript, etapas }`): estructura el reporte con `openai/gpt-oss-120b` → `{ avances: [{ etapa_id, cantidad_reportada }], nota_tecnica, resumen_cliente, clima, personal_activo, incidencia }` (un reporte puede mover varias fases; la unidad es la de cada fase). `nota_tecnica` es la transcripción tal cual e `incidencia` llega en `null`; la IA solo reparte cantidades y limpia `resumen_cliente`. Sin servidor la app muestra error: no inventa texto.

### `POST /functions/v1/owner-link`
- **Auth**: JWT de usuario con rol `org_admin` o `ingeniero` en la organización de la obra (o `is_super_admin`).
- **Body**: `{ obra_id: string, rotate?: boolean }`.
- **Efecto**: el token se deriva de `obra_id` + `obras.token_version` con `OWNER_TOKEN_PEPPER`, así que compartir de nuevo devuelve el mismo enlace. `rotate: true` sube la versión y anula el anterior. Guarda `token_hash` y limpia `token_cliente`.
- **Respuesta**: `{ token, path, url }`.

### `GET | POST /functions/v1/owner-view`
- **Auth**: pública por token de 43 chars base64url (validado contra `obras.token_hash`, o fallback temporal a 24 hex legados en `token_cliente`).
- **`GET`** (header `x-owner-token` o query `?token=`):
  - Devuelve `{ empresa, obra, opciones: { cantidades, dinero }, presupuesto, etapas, reportes, adicionales, fotos }`.
  - `obra` no incluye notas, tokens, organización, módulos ni presupuesto.
  - Solo reportes **aprobados** y sus fotos (URLs firmadas 1 h). `reportes[].texto` es el resumen para el cliente, o la nota si no hay resumen.
  - `opciones` sale de `obras.modulos_activos.portal_cantidades` / `portal_dinero` (por defecto `true`). Sin cantidades, `cantidad_*` llegan en `null`; sin dinero, `presupuesto` es `null` y solo los adicionales pendientes traen `costo_adicional`.
- **`POST`**:
  - `action: 'responder_adicional'`: `{ token, action, adicional_id, decision: 'aprobado' | 'rechazado', actor_nombre }` (nombre de 3 caracteres o más; solo pendientes). Actualiza `obra_adicionales` e inserta evento inmutable en `obra_portal_eventos`.
  - `action: 'aceptar_conformidad'`: `{ token, action, actor_nombre, notas? }`. Exige avance 100 % y ningún adicional pendiente. Marca la obra como `entregada` / `entregado_a_conformidad = true` e inserta evento inmutable en `obra_portal_eventos`.

### `POST /functions/v1/org-team`
- **Auth**: JWT de usuario con rol `org_admin` en `organizacion_id` (o `is_super_admin`).
- **`action: 'invite'`**: `{ organizacion_id, nombre, identifier, rol }`. Crea usuario en Supabase Auth si no existe (con `must_change_password: true`), perfil en `usuarios_perfil` y membresía en `organizacion_miembros` → `{ ok, miembro, temp_password }`.
- **`action: 'update_role'`**: `{ organizacion_id, miembro_id, rol }`.
- Roles: `org_admin`, `ingeniero`, `campo`, `auditor`, `cliente`. Nadie puede cambiar su propio rol.
- Es la única vía para cambiar el equipo (RLS no deja escribir `organizacion_miembros`).
- `invite` responde `409 phone_taken` si la cuenta es de otra empresa, `409 user_limit_reached` si el plan está lleno y `403 subscription_inactive` si está suspendida.
- Las cuentas nuevas quedan en `seguridad_cuenta`; hasta cambiar la contraseña, RLS no muestra nada y `org-team`, `owner-link` y `groq-ia` responden `403 password_change_required`.
- **`action: 'remove'`**: `{ organizacion_id, miembro_id }` (impide auto-eliminarse).

### `POST /functions/v1/weekly-digest`
- **Auth**: header `x-cron-secret` = `CRON_SECRET`.
- **Body**: `{ mode?: 'weekly_digest' | 'daily_reminder' }`. Solo devuelve datos; todavía no envía mensajes.

`owner-view` y `weekly-digest` van con `verify_jwt = false` (`supabase/config.toml`).

---

### `POST /functions/v1/daily-reminder`
Solo la llama el cron (cabecera `x-cron-secret` = `REMINDER_CRON_SECRET`). Envía un Web Push sin contenido
a quien activó el recordatorio, puede reportar, tiene una obra activa y no ha enviado reporte hoy (Bogotá).
Respuesta: `{ ok, enviados, fallidos }`. Corre de lunes a sábado a las 5:00 p. m.

La app registra cada teléfono en `suscripciones_push` (PostgREST, RLS: cada quien ve y maneja solo las suyas).

## 3. Tablas sincronizadas vía PostgREST (`src/lib/sync.ts`)
Con JWT de sesión y RLS activo:
- Push + Pull: `organizaciones`, `obras`, `obra_etapas`, `diario_obra_entradas`, `diario_fotos`, `obra_adicionales`, `obra_compras`, `obra_incidencias`, `proveedores`, `materiales`, `consumos`.
- Push + Pull también: `solicitudes_material`.
- `presupuesto_estimado` vive en `obra_finanzas` (`obra_id`), legible solo por `org_admin`, `ingeniero` y `auditor`; la app lo une a la obra local.
- Con la organización `suspendida` las escrituras fallan (quedan en la cola local); la lectura sigue.
- El avance de `obra_etapas` (`cantidad_acumulada`, `porcentaje`, `estado`) lo calcula Postgres desde los reportes aprobados; el cliente no lo escribe.
- Directo desde UI (`/cuenta`, `/admin`): `organizacion_miembros`, `plantillas_proyecto`, `planes_suscripcion`.

## 4. Secretos requeridos en Supabase
- `ALLOWED_ORIGINS` (lista separada por comas)
- `OWNER_TOKEN_PEPPER` (mínimo 32 caracteres)
- `APP_URL` (URL pública del frontend, ej. Vercel)
- `GROQ_API_KEY`
- `CRON_SECRET` (para `weekly-digest`)
- `AUTH_EMAIL_DOMAIN` (opcional, por defecto `tel.avanxapp.invalid`)

Recordatorios: `VAPID_PRIVATE_JWK` y `REMINDER_CRON_SECRET` (los crea `scripts/configurar-recordatorios.mjs`,
que también guarda `recordatorio_cron` en Vault).
