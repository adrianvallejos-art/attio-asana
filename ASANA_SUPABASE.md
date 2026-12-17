# Asana → Supabase: Reportería y Lógica de Sync

Schema: `asana` en AtomKPIs v2 (`fzrrfwjtnagdvvcbqcrf.supabase.co`)  
Script: `sync-asana-supabase.js`  
Migración: `v2_029_asana_schema.sql`

---

## Estructura de portfolios en Asana

```
"Clientes" (1213481895234783)
  └── client_portfolio  (ej. "Cofiño" — 1213481895234786)
        ├── proyecto directo            → asana.projects
        └── sub-portfolio               → asana.projects
              ├── proyecto A
              └── proyecto B
```

Máximo 2 niveles bajo cada cliente. El script escanea ambos.

---

## Tablas

### `asana.projects`
Todos los proyectos de todos los clientes. Columnas clave:

| Columna | Descripción |
|---|---|
| `project_gid` | PK — GID de Asana |
| `attio_company_id` | UUID de Attio (join primario con companies) |
| `atom_id` | ID de Atom (join fallback, más confiable en ONB) |
| `client_portfolio_gid` | GID del portfolio de cliente |
| `project_type` | `onboarding` \| `tickets` \| `csm` \| `client_specific` |
| `status_color` | `green` \| `yellow` \| `red` \| null |
| `num_tasks` | Total tareas (ONB/CSM: desde task_counts API; tickets: calculado de tareas reales) |
| `num_completed_tasks` | Tareas completadas |
| `ciclo_de_vida` | Solo ONB: `Cliente` \| `Piloto` \| etc. |
| `attio_onb_id` | UUID del onboarding en Attio (solo ONB) |

### `asana.status_updates`
Historial de status updates por proyecto (ONB + CSM + client_specific con status activo).  
Hasta 5 updates por proyecto por sync.

### `asana.tasks`
Tareas individuales. **Solo proyectos `tickets`** (100 proyectos, ~310 tareas).  
Permite calcular progreso real y ver asignaciones por persona.

---

## Vistas

### `asana.project_overview`
Proyectos con `pct_complete` calculado, `days_since_status`, `days_since_activity`.

```sql
SELECT * FROM asana.project_overview
WHERE project_type = 'onboarding'
ORDER BY days_since_status DESC NULLS LAST;
```

### `asana.client_summary`
Resumen por cliente (agrupado por `atom_id`).

```sql
SELECT
  atom_id,
  attio_company_id,
  onboarding_count,
  tickets_count,
  csm_count,
  on_track,
  at_risk,
  off_track,
  avg_pct_complete,
  days_since_last_status
FROM asana.client_summary
ORDER BY days_since_last_status DESC NULLS LAST;
```

---

## Clasificación de project_type

Cada proyecto se clasifica comparando su GID contra 3 portfolios de referencia:

| Portfolio | GID | project_type |
|---|---|---|
| OB Customers | `1209745158203291` | `onboarding` |
| Clientes Solicitudes | `1213027143201381` | `tickets` |
| CSM Portfolio | `1211600273774525` | `csm` |
| Solo en client portfolio | — | `client_specific` |

`tickets` sobreescribe si un proyecto aparece en ambos (OB + Tickets).

---

## Lógica de join con Attio

1. **`attio_company_id`** (UUID): presente en proyectos ONB como custom field `1213632895496591`. Si no está en el proyecto, se propaga desde el portfolio de cliente.
2. **`atom_id`** (texto): custom field `1210444217947526` en el portfolio de cliente. Más confiable para tickets/CSM donde `attio_company_id` puede estar vacío.

Ambas claves se denormalizan en `projects`, `status_updates` y `tasks` para facilitar JOINs directos desde el dashboard.

```sql
-- JOIN desde Attio hacia proyectos Asana
SELECT p.*, a.name AS company_name
FROM asana.projects p
JOIN attio_companies a ON a.record_id = p.attio_company_id
WHERE p.project_type = 'onboarding';

-- Fallback por atom_id
SELECT * FROM asana.projects
WHERE atom_id = 'ufW4kEvg7GKMSMeSbDjX';
```

---

## Custom fields GIDs

### En portfolios de cliente (bajo "Clientes")
| Campo | GID |
|---|---|
| atom_id | `1210444217947526` |
| Attio Company ID | `1213632895496591` |
| Attio URL | `1214246840300235` |
| Plan | `1212945918780798` |
| Industria | `1209758682431708` |
| Total MRR | `1214622504155723` |

### En proyectos ONB (OB Customers)
| Campo | GID |
|---|---|
| atom_id | `1210444217947526` |
| Attio Company ID | `1213632895496591` |
| Attio ONB ID | `1213632821526315` |
| Ciclo de vida | `1210562547163309` |

---

## Fases del sync

| Fase | Qué hace | API calls aprox. |
|---|---|---|
| 0 | Pre-carga GIDs de 3 portfolios de referencia → `typeIndex` | 3 |
| 1 | Escanea "Clientes" → mapas `portfolioToAttioId` / `portfolioToAtomId` | 1 |
| 2 | Escanea 2 niveles por cada client portfolio → `uniqueProjects` | ~168 + sub-portfolios |
| 2.5 | `GET /projects/{gid}/task_counts?opt_fields=...` para ONB/CSM/client_specific | ~140 |
| — | Upsert `asana.projects` con task counts ya incluidos | — |
| 3 | Status updates (hasta 5 por proyecto con status activo) | ~133 |
| 4 | Tasks de tickets siempre; todos los tipos con `--tasks` | ~100 |
| — | Actualiza `num_tasks` en proyectos de tickets desde conteo real de tareas | — |

**Nota**: `num_tasks` no se puede obtener vía `opt_fields` en el endpoint `/projects/{gid}` ni en `/portfolios/{gid}/items`. Se debe usar `GET /projects/{gid}/task_counts?opt_fields=num_tasks,num_completed_tasks,num_incomplete_tasks`.

### Comandos
```bash
# Sync completo (proyectos + status updates + tasks de tickets)
node --env-file=.env.local sync-asana-supabase.js

# Dry run (sin escribir en Supabase)
node --env-file=.env.local sync-asana-supabase.js --dry-run

# Sync incluyendo tasks de todos los tipos (no solo tickets)
node --env-file=.env.local sync-asana-supabase.js --tasks
```

### Automatización diaria (GitHub Actions)
Workflow en `.github/workflows/sync-asana-daily.yml`. Corre a las 8:00 AM UTC (2 AM Guatemala / 3 AM Colombia). También disponible como `workflow_dispatch` para correr manualmente desde GitHub.

Requiere 3 secrets en el repo (`Settings → Secrets and variables → Actions`):
- `ASANA_ACCESS_TOKEN`
- `ATOMKPIS_SUPABASE_URL`
- `ATOMKPIS_SUPABASE_SERVICE_KEY`

---

## Queries útiles para el dashboard

### Progreso de tickets por cliente
```sql
SELECT
  p.atom_id,
  p.attio_company_id,
  p.name AS proyecto,
  COUNT(t.task_gid)                          AS total_tareas,
  COUNT(t.task_gid) FILTER (WHERE t.completed) AS completadas,
  ROUND(
    COUNT(t.task_gid) FILTER (WHERE t.completed)::numeric
    / NULLIF(COUNT(t.task_gid), 0) * 100, 1
  )                                          AS pct_progreso,
  COUNT(DISTINCT t.assignee_name)            AS personas_asignadas
FROM asana.projects p
JOIN asana.tasks t ON t.project_gid = p.project_gid
WHERE p.project_type = 'tickets'
GROUP BY p.atom_id, p.attio_company_id, p.name
ORDER BY pct_progreso DESC;
```

### Proyectos ONB en riesgo (sin status update reciente)
```sql
SELECT
  name,
  attio_company_id,
  atom_id,
  ciclo_de_vida,
  status_color,
  days_since_status,
  pct_complete,
  owner_name
FROM asana.project_overview
WHERE project_type = 'onboarding'
  AND (days_since_status > 7 OR days_since_status IS NULL)
ORDER BY days_since_status DESC NULLS FIRST;
```

### Resumen health por cliente (todos los tipos)
```sql
SELECT
  atom_id,
  attio_company_id,
  total_projects,
  onboarding_count,
  tickets_count,
  csm_count,
  on_track,
  at_risk,
  off_track,
  no_status,
  avg_pct_complete,
  days_since_last_status
FROM asana.client_summary
ORDER BY off_track DESC, at_risk DESC;
```

### Tareas pendientes por assignee (tickets)
```sql
SELECT
  t.assignee_name,
  COUNT(*) AS tareas_pendientes,
  COUNT(DISTINCT p.attio_company_id) AS clientes_activos,
  MIN(t.due_date) AS proxima_fecha
FROM asana.tasks t
JOIN asana.projects p ON p.project_gid = t.project_gid
WHERE t.completed = false
  AND t.assignee_name IS NOT NULL
GROUP BY t.assignee_name
ORDER BY tareas_pendientes DESC;
```

---

## Configuración requerida

### Supabase: exponer schema `asana`
El schema no-público debe estar en la lista de schemas expuestos de PostgREST:  
**Supabase Dashboard → Project Settings → Data API → Exposed schemas → seleccionar `asana`**

Sin esto, todos los upserts fallan con `Invalid schema: asana`.

### Variables de entorno
```
ASANA_ACCESS_TOKEN=...
ATOMKPIS_SUPABASE_URL=https://fzrrfwjtnagdvvcbqcrf.supabase.co
ATOMKPIS_SUPABASE_SERVICE_KEY=...
```

---

## Números actuales (sync 2026-05-11)

| Tipo | Proyectos |
|---|---|
| onboarding | 75 |
| tickets | 100 |
| csm | 44 |
| client_specific | 21 |
| **Total** | **240** |

- 168 client portfolios escaneados
- 158 con `attio_company_id` | 164 con `atom_id`
- 863 status updates | 310 tasks (tickets)

---

## Gotchas técnicos

### Emojis en `notes` / `text` / `html_text`
Las notas de tickets contienen emojis fuera del BMP (🎓 🟢 🎫 ✨ etc.) que son surrogate pairs en UTF-16. Un `String.slice(n)` puede cortar en medio de un par y dejar un surrogate solitario, que rompe la serialización JSON con `invalid input syntax for type json`.

**Fix**: truncar por code points con `[...str].slice(0, n).join('')` (función `safeSlice` en el script).

### `num_tasks` no retorna en opt_fields estándar
Los campos `num_tasks`, `num_completed_tasks`, `num_incomplete_tasks` no están disponibles via `opt_fields` en `/portfolios/{gid}/items` ni en `/projects/{gid}`. Requieren el endpoint dedicado `GET /projects/{gid}/task_counts?opt_fields=num_tasks,...`.

Para proyectos `tickets`, estos valores se calculan directamente contando las filas en `asana.tasks` (más preciso que el API).

### Upsert parcial requiere campos NOT NULL
Al hacer un upsert de actualización parcial (ej. solo task counts), se deben incluir todos los campos `NOT NULL` de la tabla (`name` en `projects`) para que PostgreSQL no rechace la operación si hay un INSERT en lugar de UPDATE.
