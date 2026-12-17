# Arquitectura: Sincronización Asana → Attio

## Objetivo

Cada vez que el equipo de Onboarding publica una **actualización de status** en un proyecto de Asana, se crea automáticamente una **nota** en el registro de Onboarding correspondiente en Attio. Sin intervención manual, sin duplicados, sin notas por cambios que no son actualizaciones de status.

---

## Qué dispara la automatización

**Una sola acción dispara la creación de una nota:**

> El PM de Onboarding publica un **Status Update** en el proyecto de Asana (botón "Add status update" en Asana → campo título + color + texto).

Lo que **NO** dispara la automatización:

- Cambios en nombre del proyecto
- Cambios en campos personalizados
- Agregar/quitar miembros
- Completar tareas
- Cambiar fechas
- Cualquier otra acción que no sea un status update explícito

---

## Flujo técnico

```
Asana (Status Update publicado)
  │
  │  POST /api/asana-webhook
  │  event.resource.resource_type = 'project_status'
  │  event.action = 'added'
  │
  ▼
asana-webhook.js
  ├─ Filtra: solo project_status + added (descarta todo lo demás)
  ├─ Extrae project GID (event.parent.gid)
  ├─ Extrae status GID (event.resource.gid) → clave de deduplicación
  ├─ Busca attio_record_id en onboarding_mapping
  │   └─ Si no existe: consulta Asana por campo "Attio ONB ID", auto-crea mapping
  ├─ Inserta en sync_events (status: 'pending', asana_status_gid = status GID)
  │   └─ Si asana_status_gid ya existe en DB → skip silencioso (unique index)
  └─ Llama onboarding-sync de forma síncrona (await) antes de responder 200
       │
       ▼
  onboarding-sync.js
    ├─ Carga el sync_event de Supabase
    ├─ Obtiene el proyecto de Asana (nombre)
    ├─ Obtiene los últimos status updates del proyecto (limit: 3)
    ├─ Resuelve URLs de Asana en el texto → nombres reales (tareas, personas)
    ├─ Construye el contenido de la nota:
    │     📌 Título del status
    │     Estado: [color en español]
    │     Por: Nombre del autor
    │     Fecha: YYYY-MM-DD
    │
    │     [Texto completo del status update]
    ├─ Crea la nota en Attio (POST /notes)
    ├─ Actualiza propiedades en Attio si aplica (ej: status 'complete' → cierra onboarding)
    └─ Marca sync_event como 'completed'
```

---

## Deduplicación

Cada status update de Asana tiene un GID único (`project_status.gid`). Se almacena en `sync_events.asana_status_gid` con un índice único parcial:

```sql
CREATE UNIQUE INDEX sync_events_asana_status_gid_unique
  ON sync_events(asana_status_gid)
  WHERE asana_status_gid IS NOT NULL;
```

Si Asana envía el mismo evento dos veces (retry de webhook), la segunda inserción falla con `23505` y se descarta. **Un status update = una nota, siempre.**

---

## Red de seguridad: reconciliación diaria

El webhook puede no llegar si:
- El servidor estuvo caído al momento del evento
- El proyecto no tenía webhook registrado aún
- Asana tuvo un error de entrega

Para cubrir esos casos, `/api/daily-reconcile` corre automáticamente cada día a las **08:00 UTC** vía Vercel Cron:

1. Obtiene todos los proyectos activos con Attio ONB ID (portfolios + equipo)
2. Para cada proyecto, consulta los status updates de los últimos **7 días** en Asana
3. Verifica cuáles tienen `asana_status_gid` ya registrado en `sync_events`
4. Los que no están → los procesa igual que el webhook
5. Retorna un resumen: cuántos proyectos revisados, cuántos sincronizados, cuántos ya estaban

El índice único garantiza que si el webhook ya procesó el evento, la reconciliación lo detecta y lo salta.

---

## Webhooks de Asana

Cada proyecto de Asana necesita un webhook registrado apuntando a `/api/asana-webhook`.

**Filtro requerido:**
```json
{ "resource_type": "project_status", "action": "added" }
```

Asana solo envía eventos que coincidan con este filtro. El servidor aplica el mismo filtro como segunda capa de protección.

### Registro de webhooks

Los webhooks se registran vía `/api/register-webhook`:
- Al guardar un Attio ONB ID en el dashboard
- Manualmente desde el dashboard (botón por proyecto)
- Al procesar un evento de un proyecto nuevo sin mapping (auto-discovery)

### Cuándo re-registrar

Si un webhook fue registrado con un filtro incorrecto (ej: `project+changed`), las notas nunca se crean porque Asana no envía los eventos correctos. Para verificar y corregir: revisar los filtros activos en Asana vía API y comparar con lo esperado.

---

## Tablas en Supabase

### `onboarding_mapping`
| Campo | Descripción |
|-------|-------------|
| `asana_project_gid` | GID del proyecto en Asana (unique) |
| `attio_record_id` | UUID del registro Onboarding en Attio (unique) |
| `active` | Si el mapping está activo |
| `team` | Siempre `'onboarding'` por ahora |

### `asana_webhook_subs`
| Campo | Descripción |
|-------|-------------|
| `asana_project_gid` | GID del proyecto |
| `webhook_gid` | GID del webhook en Asana |
| `active` | Si el webhook está activo |
| `x_hook_secret` | Secret del handshake de Asana |

### `sync_events`
| Campo | Descripción |
|-------|-------------|
| `asana_project_gid` | GID del proyecto |
| `attio_record_id` | UUID del registro Attio |
| `asana_status_gid` | GID del status update (unique, clave de dedup) |
| `event_type` | Siempre `'status_update'` |
| `status` | `pending` → `processing` → `completed` / `failed` |
| `payload` | `{ status_gid }` |
| `ai_analysis` | `{ note_created, project_name, properties_updated }` |
| `error_message` | Mensaje de error si falló |

---

## Dashboard

### Propósito

Visibilidad operativa del estado de la integración para cada proyecto activo de Onboarding.

### Datos mostrados por proyecto

| Campo | Fuente |
|-------|--------|
| Nombre del proyecto | Asana |
| Status actual (color + título) | Asana |
| Fecha de creación | Asana |
| Attio ONB ID | Campo custom de Asana |
| Attio Company ID | Campo custom de Asana |
| Atom ID | Campo custom de Asana (o extraído del nombre) |
| Ciclo de vida | Campo custom de Asana |
| Portfolio | Portfolio de Asana al que pertenece |
| Tiene webhook | `asana_webhook_subs` |
| Último sync | `sync_events` más reciente |
| Historial de syncs | Últimos 5 `sync_events` |

### Estado del proyecto (columna "Sync status")

| Estado | Condición |
|--------|-----------|
| `ok` | Tiene Attio ID, webhook, y al menos un sync completado |
| `never_synced` | Tiene Attio ID y webhook, pero ningún sync todavía |
| `no_webhook` | Tiene Attio ID pero no tiene webhook registrado |
| `no_attio_id` | No tiene Attio ONB ID válido (UUID) |
| `sync_failed` | El último sync terminó en `failed` |

### Filtros del dashboard

- **Portfolio**: filtra por el portfolio de Asana al que pertenece el proyecto
- **Activo / Cerrado**: proyectos activos vs cerrados (archived, completed, status 'Finalizado' o 'Descartado')

### Acciones disponibles por proyecto

- **Editar IDs**: modificar Atom ID, Attio Company ID y Attio ONB ID directamente en Asana
  - Si se guarda un Attio ONB ID válido → registra el webhook automáticamente
- **Registrar webhook**: si el proyecto ya tiene Attio ID pero no tiene webhook
- **Ver notas**: lista las notas existentes en Attio para ese record, con opción de eliminar
- **Abrir en Asana**: link directo al proyecto
- **Abrir en Attio**: link directo al registro de Onboarding

### Resumen general (cards)

- Total de proyectos / Activos / Cerrados
- Conteos por estado: OK, Sin webhook, Sin Attio ID, Nunca sincronizados, Con error

Los conteos reflejan los proyectos visibles después de aplicar el filtro de portfolio activo.

---

## Campos custom requeridos en Asana

Para que un proyecto participe en la integración necesita estos campos custom configurados en el equipo de Onboarding:

| Nombre del campo | Tipo | Uso |
|-----------------|------|-----|
| `Attio ONB ID` | Texto | UUID del registro Onboarding en Attio — **obligatorio** |
| `Attio Company ID` | Texto | UUID de la Company en Attio — para link directo |
| `Atom ID` | Texto | ID de la cuenta en Atom — para trazabilidad |
| `Ciclo de vida` | Select | Etapa del onboarding |

---

## Casos no contemplados (fuera de scope)

- Sincronización de Attio → Asana (solo va en una dirección)
- Notificaciones por Slack o email al crear una nota
- Sincronización de tareas de Asana
- Historial de notas en tiempo real (el dashboard muestra el último estado, no streaming)
