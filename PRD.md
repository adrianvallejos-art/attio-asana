---
version: 1.0.0
owner: Adrian Vallejos
status: draft
last_updated: 2026-05-08
dependencies:
  - Attio v2 REST API
  - Asana REST API 1.0
  - Supabase (PostgreSQL)
  - Vercel Serverless (Hobby plan)
  - Claude API (Anthropic) — Fases 6-7
  - Slack Bolt SDK — Fase 7
llm_directives:
  model: claude-sonnet-4-6
  temperature: 0.2
  persona: >
    Eres un ingeniero senior de integraciones. Tu tarea es analizar estos
    requisitos y generar código Node.js ESM limpio para serverless functions en
    Vercel. DEBES cumplir estrictamente con los constraints técnicos.
    NO puedes agregar dependencias npm no listadas ni crear endpoints que
    excedan el límite de 12 funciones del plan Hobby de Vercel.
    NO debes implementar funcionalidades marcadas en "Out of Scope".
---

# PRD: Integración Inteligente Attio ↔ Asana — AtomChat

## 1. Overview & Goals

### 1.1 Product Summary

Plataforma de integración bidireccional entre **Attio** (CRM) y **Asana** (gestión de proyectos) para los equipos de Onboarding y CSM de AtomChat. La integración elimina la sincronización manual entre ambas plataformas, mantiene coherencia de datos en tiempo real y evoluciona hacia un sistema de inteligencia que ayuda proactivamente a los equipos a gestionar su trabajo.

**Principio rector**: La fuente de verdad del cliente vive en Attio. El trabajo operativo vive en Asana. La integración mantiene ambas plataformas coherentes sin intervención manual.

### 1.2 Business Goals

* **Goal-001**: Eliminar el trabajo manual de transcribir status updates de Asana a Attio — cero notas creadas a mano en el objeto Onboarding.
* **Goal-002**: Garantizar que cada nuevo onboarding creado en Attio tenga su proyecto en Asana configurado en menos de 60 segundos, sin intervención del CSM.
* **Goal-003**: Proveer visibilidad consolidada del estado de todos los proyectos activos (ONB + CSM) por cliente en una sola vista, consultable desde Supabase o Attio.
* **Goal-004**: Reducir el tiempo de identificación de proyectos en riesgo de días a horas mediante alertas proactivas del agente IA.
* **Goal-005**: Reemplazar las automatizaciones de Make con código propio, versionado y auditado, reduciendo costos operativos y eliminando dependencias externas no-code.

---

## 2. Technical Constraints & Environment

**CRITICAL**: Estos constraints son inmutables. Todo código generado DEBE cumplirlos sin excepción.

* **Runtime**: Node.js 18+ (ESM — `import/export`, no `require`)
* **Plataforma de deploy**: Vercel Serverless Functions, plan Hobby
* **Límite crítico de Vercel**: Máximo **12 Serverless Functions** por deployment. Los archivos con prefijo `_` en `/api/` y los archivos en `/config/` NO cuentan como funciones.
* **Timeout**: 60 segundos por función. Las operaciones en batch DEBEN usar paginación con `offset/limit`.
* **Bases de datos**: Supabase (PostgreSQL 15) via `@supabase/supabase-js`. RLS configurado en `allow_all` para las tablas de esta integración.
* **APIs externas**:
  * Asana REST API 1.0 — `https://app.asana.com/api/1.0` — Auth: `Bearer ASANA_ACCESS_TOKEN`
  * Attio v2 REST API — `https://api.attio.com/v2` — Auth: `Bearer ATTIO_API_TOKEN`
* **Concurrencia máxima**: 10 peticiones en paralelo (`CONCURRENCY = 10`). Usar `Promise.allSettled` en lugar de `Promise.all` para operaciones en batch.
* **Dependencias npm permitidas**: `@supabase/supabase-js`. No agregar `axios`, `lodash` ni otras librerías de HTTP/utilities — usar `fetch` nativo.
* **Seguridad**: Tokens de API NUNCA en código fuente. Siempre via variables de entorno de Vercel. En local, `.env.local` (en `.gitignore`).
* **Forbidden Patterns**: `eval()`, `exec()`, `require()`, CommonJS modules, tokens hardcodeados en archivos commiteados.
* **Webhook Asana — handshake**: La validación del webhook de Asana (`X-Hook-Secret`) DEBE responderse en la misma petición HTTP síncrona. No usar colas asíncronas para el handshake.
* **Filtro de webhooks Asana**: Solo `{ resource_type: 'project_status', action: 'added' }`. No registrar `project + changed`.

---

## 3. User Personas & Roles

* **Persona-CSM**: Customer Success Manager. Publica status updates en Asana, gestiona proyectos de clientes activos. Necesita que sus actualizaciones lleguen automáticamente a Attio sin pasos manuales adicionales.
* **Persona-ONBManager**: Líder del equipo de Onboarding. Crea records de Onboarding en Attio para nuevos clientes. Necesita que el proyecto en Asana se cree automáticamente con todos los datos correctos.
* **Persona-Ops**: Operaciones / Administrador de la integración. Gestiona webhooks, mappings y re-sincronizaciones. Necesita visibilidad del estado de la integración y herramientas para corregir errores sin intervención de desarrollo.
* **Persona-Exec**: Director / Management. Necesita reportería consolidada del estado de todos los proyectos activos, MRR por cliente, industria y plan contratado.
* **Persona-Dev**: Desarrollador que mantiene y extiende la integración. Necesita código comprensible, bien estructurado y con constraints claros para no romper funcionalidad existente.

---

## 4. Functional Requirements / User Stories

### — FASE 1: Asana → Attio (Status Sync) — Estado: ✅ Completado —

### **US-001**: Recepción de webhook de Asana

* **As a**: Persona-Dev
* **I want to**: que el endpoint `/api/asana-webhook` reciba y procese los eventos de Asana correctamente
* **So that**: cada status update publicado por un CSM dispare la creación de una nota en Attio

**Acceptance Criteria**:

* **AC-001-A**: El sistema MUST responder al handshake de Asana devolviendo el header `X-Hook-Secret` en la misma respuesta HTTP con status 200.
* **AC-001-B**: El sistema MUST filtrar y procesar solo eventos con `resource_type: 'project_status'` y `action: 'added'`; todos los demás eventos MUST descartarse silenciosamente con status 200.
* **AC-001-C**: El sistema MUST agrupar eventos por `parent.gid` (proyecto) antes de procesarlos para evitar múltiples consultas al mismo proyecto.
* **AC-001-D**: El sistema MUST hacer auto-discovery del `attio_record_id` leyendo el campo custom `Attio ONB ID` del proyecto si no existe mapping en Supabase.
* **AC-001-E**: El sistema MUST responder 200 en menos de 10 segundos (Asana desactiva webhooks que no responden rápido); el procesamiento pesado MUST ocurrir en la misma llamada pero después del ACK.

### **US-002**: Creación de nota en Attio desde status update

* **As a**: Persona-CSM
* **I want to**: que mi status update de Asana aparezca automáticamente como nota en el record de Onboarding de mi cliente en Attio
* **So that**: el equipo de management pueda ver el progreso sin entrar a Asana

**Acceptance Criteria**:

* **AC-002-A**: La nota MUST crearse en el objeto `onboardings` del record correspondiente via `POST /v2/notes` con `format: 'plaintext'`.
* **AC-002-B**: El título de la nota MUST incluir el título del status update de Asana.
* **AC-002-C**: El cuerpo de la nota MUST incluir: estado en español (verde/amarillo/rojo/azul/completado), nombre del autor, fecha en formato YYYY-MM-DD, y el texto completo del status update.
* **AC-002-D**: Las URLs de Asana embebidas en el texto del status update MUST resolverse a nombres legibles (tareas → nombre de tarea, perfiles → nombre del usuario).
* **AC-002-E**: El `sync_event` en Supabase MUST marcarse como `status: 'completed'` tras crear la nota exitosamente.

### **US-003**: Deduplicación de notas

* **As a**: Persona-Ops
* **I want to**: que el mismo status update nunca genere más de una nota en Attio
* **So that**: no haya duplicados aunque Asana envíe el webhook dos veces o la reconciliación diaria lo procese

**Acceptance Criteria**:

* **AC-003-A**: El sistema MUST usar el `asana_status_gid` como clave de deduplicación en `sync_events` con un índice único parcial.
* **AC-003-B**: El sistema MUST capturar el error de PostgreSQL `23505` (unique constraint violation) y descartarlo silenciosamente sin lanzar un error al caller.
* **AC-003-C**: Un mismo `asana_status_gid` MUST resultar en exactamente una nota en Attio, independientemente de cuántas veces se intente procesar.

### **US-004**: Reconciliación diaria

* **As a**: Persona-Ops
* **I want to**: que el sistema detecte y procese status updates que no llegaron por webhook
* **So that**: ningún status update se pierda aunque el webhook haya fallado

**Acceptance Criteria**:

* **AC-004-A**: El cron MUST ejecutarse automáticamente a las 08:00 UTC cada día via Vercel Cron.
* **AC-004-B**: El cron MUST revisar todos los proyectos activos con Attio ONB ID de los últimos 7 días.
* **AC-004-C**: El cron MUST saltar los `asana_status_gid` ya registrados en `sync_events` (aprovechando el índice único para deduplicación).
* **AC-004-D**: El cron MUST retornar un resumen: proyectos revisados, nuevos sincronizados, ya existentes.

---

### — FASE 2 & 3: Organización de Portfolios y Datos — Estado: ✅ Completado —

### **US-005**: Estructura de portfolios de clientes en Asana

* **As a**: Persona-Exec
* **I want to**: tener todos los proyectos de un cliente agrupados bajo un sub-portfolio dentro de "Clientes"
* **So that**: pueda ver el estado completo de cada cliente (ONB + Tickets + CSM) en un solo lugar en Asana

**Acceptance Criteria**:

* **AC-005-A**: Cada cliente con `Atom ID` único MUST tener un sub-portfolio dentro del portfolio "Clientes" (`1213481895234783`).
* **AC-005-B**: El sub-portfolio MUST contener como ítems todos los proyectos de ONB, Tickets y CSM asociados al `Atom ID`.
* **AC-005-C**: El sub-portfolio MUST tener correctamente seteados: Atom ID, Attio Company ID, URL Attio, Ciclo de vida, Plan contratado, Industria, Total MRR y Owner.
* **AC-005-D**: Clientes con el mismo `Attio Company ID` pero diferente `Atom ID` (duplicados) MUST mergearse en un solo sub-portfolio, conservando todos sus proyectos.

### **US-006**: Sincronización de datos de Attio a portfolios de Asana

* **As a**: Persona-Exec
* **I want to**: ver el plan, industria y MRR actualizados en cada carpeta de cliente en Asana
* **So that**: pueda filtrar y reportar por esas dimensiones sin entrar a Attio

**Acceptance Criteria**:

* **AC-006-A**: El campo `Plan contratado` MUST mapearse desde `atom_plan` en Attio Company a los GIDs de opciones: Team → `1212945918780799`, Professional → `1212945918780800`, Enterprise → `1212945918780801`.
* **AC-006-B**: El campo `Industria` MUST mapearse desde el atributo `industria` de Attio Company al GID de opción enum de Asana correspondiente (ver mapeo completo en HANDOFF.md sección 4).
* **AC-006-C**: El campo `Total MRR` MUST llenarse con el valor numérico de `total_mrr.currency_value` del objeto Company en Attio.
* **AC-006-D**: El nombre del sub-portfolio MUST actualizarse al nombre canónico de la empresa en Attio (`name` attribute del objeto Company).

---

### — FASE 4: Tabla de Status en Supabase — Estado: 🔵 Próximo —

### **US-007**: Tabla de status consolidado de proyectos

* **As a**: Persona-Exec
* **I want to**: poder consultar el estado actual de todos los proyectos activos por cliente desde Supabase
* **So that**: pueda generar reportería sin depender de la API de Asana en tiempo real y evitar el rate limiting

**Acceptance Criteria**:

* **AC-007-A**: La tabla `client_portfolio_status` MUST existir en Supabase con las columnas: `atom_id`, `attio_company_id`, `company_name`, `asana_portfolio_gid`, `asana_project_gid`, `project_type` (onboarding/csm/tickets), `project_name`, `attio_onb_id`, `status_color`, `status_title`, `status_author`, `status_date`, `ciclo_de_vida`, `project_start_on`, `project_due_on`, `project_completed_at`, `last_sync_at`, `last_sync_status`.
* **AC-007-B**: La tabla MUST tener índices en `atom_id`, `attio_company_id`, `asana_project_gid`, `project_type` y `status_color`.
* **AC-007-C**: El campo `attio_onb_id` MUST tener un índice parcial WHERE NOT NULL.
* **AC-007-D**: La combinación `(atom_id, asana_project_gid)` MUST ser única (un proyecto por cliente).

### **US-008**: Actualización automática del status table

* **As a**: Persona-Dev
* **I want to**: que la tabla `client_portfolio_status` se actualice automáticamente cuando llega un nuevo status update
* **So that**: la tabla siempre refleje el estado actual sin intervención manual

**Acceptance Criteria**:

* **AC-008-A**: Al completar un `sync_event` en `/api/onboarding-sync`, el sistema MUST hacer upsert en `client_portfolio_status` con el nuevo `status_color`, `status_title`, `status_author`, `status_date` y `last_sync_at`.
* **AC-008-B**: El cron `daily-reconcile` MUST barrer todos los proyectos activos y hacer upsert masivo en `client_portfolio_status`, actualizando también `ciclo_de_vida`, `project_due_on` y `project_completed_at`.
* **AC-008-C**: El campo `project_type` MUST derivarse automáticamente: `'onboarding'` si el proyecto tiene `attio_onb_id` válido; `'tickets'` si pertenece al portfolio "Clientes Solicitudes"; `'csm'` en cualquier otro caso.

### **US-009**: API de consulta del status de portfolios

* **As a**: Persona-Ops y Persona-Exec
* **I want to**: consultar el estado de los proyectos via API con filtros
* **So that**: pueda integrarlo en dashboards o herramientas de reportería externas

**Acceptance Criteria**:

* **AC-009-A**: El endpoint `GET /api/portfolio-status` MUST aceptar los query params: `atom_id`, `attio_company_id`, `project_type`, `status_color`.
* **AC-009-B**: La respuesta MUST incluir: array de proyectos con todos los campos de `client_portfolio_status`, y un `summary` con conteos por `status_color` y `project_type`.
* **AC-009-C**: El endpoint MUST retornar en menos de 2 segundos (lee de Supabase, no de Asana API).
* **AC-009-D**: Proyectos con `project_completed_at IS NOT NULL` MUST excluirse por default; incluibles con `?include_completed=true`.

---

### — FASE 5: Creación Automática de Proyectos (Reemplazar Make) — Estado: 🟡 En Progreso —

### **US-010**: Creación de proyecto Asana al crear Onboarding en Attio

* **As a**: Persona-ONBManager
* **I want to**: que al crear un record de Onboarding en Attio, el proyecto en Asana se cree automáticamente con todos los datos del deal
* **So that**: el CSM tenga el proyecto listo en segundos sin configuración manual

**Acceptance Criteria**:

* **AC-010-A**: El endpoint `POST /api/attio-onboarding-webhook` MUST aceptar solo eventos con `event_type` que incluya `'created'` y `object.slug` que incluya `'onboarding'`.
* **AC-010-B**: El sistema MUST obtener datos del record Onboarding, Company y Deal desde Attio antes de crear el proyecto.
* **AC-010-C**: El proyecto MUST crearse duplicando el template (`template_project_gid` en `config/onboarding-config.js`) usando la API de duplication de Asana con polling hasta `status: 'completed'`.
* **AC-010-D**: El nombre del proyecto MUST seguir el formato `"{nombre del deal} - ONB"`.
* **AC-010-E**: El proyecto MUST configurarse con: fechas (start = hoy, end = hoy + 1 mes), campos custom (Ciclo de vida, Attio ONB ID, Attio Company ID, MRR, Industry, Country, SOW URL, Baseline URL, Attio URL), owner resuelto por email en el workspace de Asana, y descripción con resumen de datos clave.
* **AC-010-F**: El proyecto MUST agregarse al portfolio "OB Customers" (`1209745158203291`).
* **AC-010-G**: El sistema MUST crear un sub-portfolio con el nombre de la empresa del cliente y agregar el proyecto ahí.
* **AC-010-H**: El sistema MUST registrar un webhook de Asana en el nuevo proyecto apuntando a `/api/asana-webhook`.
* **AC-010-I**: El sistema MUST crear el mapping `asana_project_gid ↔ attio_record_id` en la tabla `onboarding_mapping` de Supabase.
* **AC-010-J**: Si algún paso no-crítico falla (portfolios, tareas, webhook), el sistema MUST loguear el error y continuar; solo la creación del proyecto es bloqueante.

### **US-011**: Configuración del template de proyecto ONB

* **As a**: Persona-Dev y Persona-ONBManager
* **I want to**: que los valores de configuración del template estén centralizados y sean fáciles de actualizar
* **So that**: no se necesite modificar el código fuente para cambiar el template o los campos

**Acceptance Criteria**:

* **AC-011-A**: Todos los GIDs de campos custom, el GID del template, los mapeos de industria y país, y los nombres de tareas a actualizar MUST vivir en `config/onboarding-config.js`.
* **AC-011-B**: Los valores marcados como `'TODO'` en `onboarding-config.js` MUST completarse antes del primer deploy del Flujo B: `template_project_gid`, `fields.mrr`, `fields.industry`, `fields.country`, `fields.sow_url`, `fields.baseline_url`, `fields.attio_url`, `industry_map`, `country_map`, `tasks_to_update`.
* **AC-011-C**: El sistema MUST retornar un error `500` con mensaje descriptivo si `template_project_gid === 'TODO'` al recibir un webhook.

---

### — FASE 6: Actualización de Propiedades en Attio desde Asana — Estado: ⬜ Planificado —

### **US-012**: Actualizar propiedades del Onboarding en Attio desde status updates

* **As a**: Persona-ONBManager
* **I want to**: que los status updates de Asana actualicen automáticamente campos del record de Onboarding en Attio
* **So that**: el CRM refleje el estado real del proyecto sin entrada manual

**Acceptance Criteria**:

* **AC-012-A**: Cuando un status update tiene `color: 'complete'`, el sistema MUST actualizar el campo de status del onboarding en Attio al slug de opción correspondiente a "Finalizado" (verificar slug exacto en Attio Settings).
* **AC-012-B**: Cuando un status update tiene `color: 'red'`, el sistema MUST actualizar el campo de status en Attio al slug de opción correspondiente a "En riesgo".
* **AC-012-C**: Cuando el proyecto de Asana se marca como completado (`completed_at IS NOT NULL`), el sistema MUST actualizar la fecha de cierre en el record de Onboarding en Attio.
* **AC-012-D**: La actualización de propiedades en Attio MUST ocurrir en `onboarding-sync.js` después de crear la nota, y NO debe ser bloqueante: si el PATCH falla, la nota ya creada MUST conservarse.
* **AC-012-E**: El sistema MUST registrar en `sync_events.ai_analysis` qué propiedades fueron actualizadas en Attio.

### **US-013**: Actualizar propiedades del objeto Company en Attio (segunda iteración)

* **As a**: Persona-Exec
* **I want to**: que el objeto Company en Attio refleje el estado de salud del cliente basado en sus proyectos activos
* **So that**: pueda ver de un vistazo en el CRM qué clientes están saludables y cuáles en riesgo

**Acceptance Criteria**:

* **AC-013-A**: El sistema MUST calcular una `health_score` del cliente basada en el `status_color` de sus proyectos activos en `client_portfolio_status` (verde = saludable, amarillo = atención, rojo = riesgo).
* **AC-013-B**: El campo de salud del cliente en Attio Company MUST actualizarse en la reconciliación diaria, no en tiempo real (para evitar múltiples escrituras).
* **AC-013-C**: El sistema MUST actualizar `fecha_ultimo_contacto` en Company con la fecha del status update más reciente.
* **AC-013-D**: Los slugs exactos de los atributos a actualizar en Company MUST confirmarse en Attio Settings antes de implementar (actualmente sin confirmar).

---

### — FASE 7: Agente IA en Slack — Estado: ⬜ Planificado —

### **US-014**: Procesamiento de llamadas de Attio por el agente IA

* **As a**: Persona-CSM
* **I want to**: que cuando se registra una llamada en Attio con un cliente activo, el agente IA analice la transcripción y extraiga puntos de acción
* **So that**: no tenga que revisar la grabación para recordar qué compromisos adquirí

**Acceptance Criteria**:

* **AC-014-A**: El sistema MUST recibir el webhook de Attio `call.created` (o evento equivalente de llamada) y validar que la llamada pertenece a una Company con proyectos activos en `client_portfolio_status`.
* **AC-014-B**: El agente MUST enviar la transcripción/resumen de la llamada a Claude API (`claude-sonnet-4-6`, temperature 0.3) con el contexto del proyecto actual del cliente.
* **AC-014-C**: Claude MUST identificar y devolver en formato estructurado: compromisos adquiridos, problemas mencionados, próximos pasos acordados, cambios de estado detectados.
* **AC-014-D**: Si no hay transcripción disponible, el agente MUST usar el título y descripción de la llamada como contexto alternativo.

### **US-015**: Interacción conversacional del agente en Slack

* **As a**: Persona-CSM
* **I want to**: recibir un mensaje del agente en Slack después de cada llamada con mi cliente, con sugerencias de tareas y preguntas de confirmación
* **So that**: pueda aprobar, editar o descartar las acciones sugeridas directamente desde Slack

**Acceptance Criteria**:

* **AC-015-A**: El agente MUST enviar un mensaje al Slack del owner del proyecto (identificado por email en la tabla `EMAIL_TO_ASANA`) dentro de los 5 minutos posteriores a la llamada registrada.
* **AC-015-B**: El mensaje MUST incluir: nombre del cliente, resumen de la llamada (máx. 3 líneas), y lista de acciones sugeridas con botones "Agregar tarea" / "Ignorar" por cada una.
* **AC-015-C**: El agente MUST mantener el contexto de la sesión durante 30 minutos para respuestas de seguimiento del CSM, usando la tabla `agent_sessions` en Supabase.
* **AC-015-D**: Si el CSM responde con texto libre, Claude MUST interpretar la intención (crear tarea, editar fecha, asignar a alguien) y confirmar antes de actuar.

### **US-016**: Creación y edición de tareas en Asana desde Slack

* **As a**: Persona-CSM
* **I want to**: aprobar las tareas sugeridas por el agente con un clic o respuesta en Slack y que se creen automáticamente en el proyecto de Asana
* **So that**: no tenga que entrar a Asana para registrar los próximos pasos

**Acceptance Criteria**:

* **AC-016-A**: Al confirmar una tarea sugerida, el sistema MUST crearla en el proyecto de Asana correspondiente via `POST /tasks` con nombre, descripción y fecha de vencimiento (si se mencionó).
* **AC-016-B**: El sistema MUST confirmar en Slack el link directo a la tarea creada en Asana.
* **AC-016-C**: Si el CSM dice "asignar a [nombre]", el sistema MUST resolver el nombre al GID del usuario en Asana y asignársela.
* **AC-016-D**: El sistema MUST crear una nota de seguimiento en Attio (en el record de Onboarding o Company) con el resumen de las acciones tomadas desde Slack.

### **US-017**: Alertas proactivas del agente

* **As a**: Persona-ONBManager
* **I want to**: recibir alertas automáticas en Slack cuando un proyecto está en riesgo o lleva demasiado tiempo sin actualizarse
* **So that**: pueda intervenir antes de que el cliente tenga una mala experiencia

**Acceptance Criteria**:

* **AC-017-A**: El sistema MUST enviar una alerta en Slack al owner del proyecto cuando `status_color = 'red'` y no hubo actividad (tarea completada o status update) en los últimos 3 días.
* **AC-017-B**: El sistema MUST enviar un recordatorio cuando un proyecto de ONB no tiene status update en más de 14 días.
* **AC-017-C**: El sistema MUST enviar un aviso cuando `project_due_on < now() + 7 days` y el `ciclo_de_vida` no es "Finalizado" ni "Descartado".
* **AC-017-D**: Las alertas MUST incluir un link directo al proyecto en Asana y al record en Attio.
* **AC-017-E**: El sistema MUST evitar enviar la misma alerta más de una vez cada 48 horas por proyecto (registro en Supabase o `agent_sessions`).

---

## 5. Non-Functional Requirements (NFRs)

### Performance

* **NFR-Perf-001**: Los endpoints de webhook (`/api/asana-webhook`, `/api/attio-onboarding-webhook`) MUST responder con HTTP 200 en menos de 10 segundos para evitar timeouts de las plataformas externas.
* **NFR-Perf-002**: El endpoint `GET /api/portfolio-status` MUST retornar resultados en menos de 2 segundos consultando Supabase (no la API de Asana).
* **NFR-Perf-003**: Las operaciones en batch MUST usar concurrencia máxima de 10 (`Promise.allSettled`) y paginación con `offset/limit` para no exceder el timeout de 60s de Vercel.
* **NFR-Perf-004**: El agente IA MUST enviar el mensaje inicial en Slack en menos de 5 minutos tras recibir el webhook de llamada.

### Reliability

* **NFR-Rel-001**: El sistema MUST alcanzar 99% de tasa de entrega de notas a Attio para status updates procesados (el 1% restante cubierto por reconciliación diaria).
* **NFR-Rel-002**: La deduplicación por `asana_status_gid` MUST garantizar cero notas duplicadas incluso ante reintentos de webhook.
* **NFR-Rel-003**: Los pasos no-críticos del Flujo B (portfolios, tareas, webhook) MUST fallar silenciosamente sin abortar la creación del proyecto.

### Security

* **NFR-Sec-001**: Ningún token de API (Asana, Attio, Supabase) MUST aparecer en el código fuente ni en el repositorio git.
* **NFR-Sec-002**: Los endpoints de webhook MUST validar el origen: Asana via `X-Hook-Secret` handshake; Attio via validación de `object.slug`.
* **NFR-Sec-003**: Los agentes de Slack MUST autenticar usuarios via Slack OAuth antes de ejecutar acciones en Asana o Attio.

### Maintainability

* **NFR-Maint-001**: Todos los GIDs, slugs y tokens de configuración MUST estar centralizados en `config/onboarding-config.js` o variables de entorno, nunca dispersos en el código.
* **NFR-Maint-002**: El límite de 12 funciones de Vercel MUST mantenerse; si se necesita una función nueva, se MUST consolidar o eliminar una existente.
* **NFR-Maint-003**: Los scripts de utilidad one-off MUST documentarse en HANDOFF.md y MUST incluir `--dry-run` como modo por defecto.

---

## 6. Out of Scope (Non-Goals)

**CRITICAL**: Las siguientes funcionalidades NO serán construidas en este producto. Su implementación está prohibida para prevenir scope creep y alucinaciones del agente.

* Sincronización de tareas individuales de Asana a Attio (solo proyectos y status updates).
* Interfaz de usuario web propia (el dashboard usa `GET /api/dashboard-data` como backend; el frontend no es parte de este repo).
* Notificaciones por email — solo Slack y notas en Attio.
* Gestión de deals o companies en Attio desde Asana (la escritura desde Asana se limita a los objetos Onboarding y Company según Fase 6).
* Integración con otras herramientas de PM distintas de Asana (Jira, Linear, Monday.com, etc.).
* Autenticación multi-tenant o multi-workspace — la integración sirve un único workspace de AtomChat.
* Almacenamiento de grabaciones de llamadas — solo se procesa el texto de la transcripción.
* Creación de Deals u Onboardings en Attio desde Asana — el flujo de creación siempre va Attio → Asana.
* Rollback automático de proyectos creados en Asana si el proceso falla a mitad (se documenta el error y se resuelve manualmente).

---

## 7. Success Metrics & Analytics

### Key Performance Indicators (KPIs)

* **KPI-001**: Tasa de entrega de notas a Attio — objetivo ≥ 99% de status updates publicados en proyectos con Attio ONB ID.
* **KPI-002**: Tiempo de creación de proyecto ONB en Asana — objetivo < 60 segundos desde el webhook de Attio hasta proyecto listo.
* **KPI-003**: Cobertura de portfolios de clientes — objetivo 100% de clientes activos (con Atom ID) tienen sub-portfolio en "Clientes".
* **KPI-004**: Latencia de la tabla `client_portfolio_status` — objetivo < 24 horas de retraso máximo respecto al estado real (cubierto por reconciliación diaria).
* **KPI-005**: Adopción del agente IA en Slack — objetivo ≥ 70% de llamadas procesadas resultan en al menos una tarea confirmada por el CSM (Fase 7).

### Analytics Events

* **Analytics-Event-001**: `note_created` — disparado cada vez que se crea una nota en Attio. Registrado en `sync_events.ai_analysis`.
* **Analytics-Event-002**: `project_created` — disparado al completar el Flujo B. Registrado en `onboarding_mapping`.
* **Analytics-Event-003**: `portfolio_status_updated` — disparado en cada upsert a `client_portfolio_status`.
* **Analytics-Event-004**: `agent_task_created` — disparado cuando el agente IA crea una tarea en Asana desde Slack (Fase 7). Registrado en `agent_sessions`.
* **Analytics-Event-005**: `sync_failed` — disparado cuando un `sync_event` termina en `status: 'failed'`. Alerta operacional.

---

## Appendix A: Cross-Reference Index

### User Stories
US-001, US-002, US-003, US-004, US-005, US-006, US-007, US-008, US-009, US-010, US-011, US-012, US-013, US-014, US-015, US-016, US-017

### Acceptance Criteria
AC-001-A, AC-001-B, AC-001-C, AC-001-D, AC-001-E,
AC-002-A, AC-002-B, AC-002-C, AC-002-D, AC-002-E,
AC-003-A, AC-003-B, AC-003-C,
AC-004-A, AC-004-B, AC-004-C, AC-004-D,
AC-005-A, AC-005-B, AC-005-C, AC-005-D,
AC-006-A, AC-006-B, AC-006-C, AC-006-D,
AC-007-A, AC-007-B, AC-007-C, AC-007-D,
AC-008-A, AC-008-B, AC-008-C,
AC-009-A, AC-009-B, AC-009-C, AC-009-D,
AC-010-A, AC-010-B, AC-010-C, AC-010-D, AC-010-E, AC-010-F, AC-010-G, AC-010-H, AC-010-I, AC-010-J,
AC-011-A, AC-011-B, AC-011-C,
AC-012-A, AC-012-B, AC-012-C, AC-012-D, AC-012-E,
AC-013-A, AC-013-B, AC-013-C, AC-013-D,
AC-014-A, AC-014-B, AC-014-C, AC-014-D,
AC-015-A, AC-015-B, AC-015-C, AC-015-D,
AC-016-A, AC-016-B, AC-016-C, AC-016-D,
AC-017-A, AC-017-B, AC-017-C, AC-017-D, AC-017-E

### Non-Functional Requirements
NFR-Perf-001, NFR-Perf-002, NFR-Perf-003, NFR-Perf-004,
NFR-Rel-001, NFR-Rel-002, NFR-Rel-003,
NFR-Sec-001, NFR-Sec-002, NFR-Sec-003,
NFR-Maint-001, NFR-Maint-002, NFR-Maint-003

### KPIs and Events
KPI-001, KPI-002, KPI-003, KPI-004, KPI-005,
Analytics-Event-001, Analytics-Event-002, Analytics-Event-003, Analytics-Event-004, Analytics-Event-005

---

## Appendix B: Roadmap de Fases

| # | Fase | Estado | Descripción |
|---|------|--------|-------------|
| 1 | Asana → Attio status sync | ✅ Completado | US-001 a US-004 |
| 2-3 | Organización portfolios + datos Attio | ✅ Completado | US-005, US-006 |
| 4 | Tabla `client_portfolio_status` en Supabase | 🔵 Próximo | US-007, US-008, US-009 |
| 5 | Creación automática de proyectos (reemplazar Make) | 🟡 En progreso | US-010, US-011 |
| 6 | Actualización de propiedades en Attio | ⬜ Planificado | US-012, US-013 |
| 7 | Agente IA en Slack | ⬜ Planificado | US-014 a US-017 |

## Appendix C: Referencias Técnicas

* Documentación técnica completa: `HANDOFF.md`
* GIDs de campos, portfolios y usuarios: `HANDOFF.md` sección 4
* Configuración de Flujo B: `config/onboarding-config.js`
* Schema DDL Supabase: `supabase/migrations/`
* Deploy: `vercel --prod` desde la terminal del owner (`adrian.vallejos@atomchat.io`)

---

## Appendix D: Change Log

| Versión | Fecha | Autor | Cambios |
|---------|-------|-------|---------|
| 1.0.0 | 2026-05-08 | Adrián Vallejos | Versión inicial — conversión a formato LLM-native con 7 fases y 17 user stories |
