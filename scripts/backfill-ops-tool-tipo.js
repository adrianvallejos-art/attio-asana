/**
 * Backfill CS Ops Priorities:
 *   1. Classify Tool custom field based on task name
 *   2. Set Tipo = "Tarea" for all tasks
 *
 * Run dry-run first:   node scripts/backfill-ops-tool-tipo.js
 * Run for real:        node scripts/backfill-ops-tool-tipo.js --execute
 */

import 'dotenv/config'

const TOKEN       = process.env.ASANA_ACCESS_TOKEN
const PROJECT_GID = '1214009015980769'

// Custom field GIDs
const CF_TOOL  = '1217350435067138'
const CF_TIPO  = '1214009015980792'  // "Progreso" no — Tipo = 1216084347353360
                                      // Wait: CF_TIPO field GID

// Correct GIDs from the project inspection
const FIELD = {
  tipo: '1216084347353360',
  tool: '1217350435067138',
}

const TIPO_OPTIONS = {
  Tarea: '1216084347353362',
}

const TOOL_OPTIONS = {
  'Atom KPIs':    '1217350435067139',
  'Audit':        '1217350435067140',
  'Health Score': '1217350435199883',
  'Booking':      '1217350435067141',
  'Quotes':       '1217350435067142',
  'Attio':        '1217350435067143',
  'Asana':        '1217350435067144',
  'Procesos':     '1217350435199865',
  'Data':         '1217350435199866',
  'Otros':        '1217350435199867',
}

// Audit platform launch date — tasks before this cannot be "Audit"
const AUDIT_CUTOFF = '2026-05-15'

// Company-specific names that map to Attio
const ATTIO_COMPANIES = [
  'continental motores', 'ilumno', 'tanner', 'foton nibol', 'champion motors',
  'unnoparts', 'div design', 'umani', 'mastermoto',
]

function classifyTool(name, createdAt) {
  const n    = name.toLowerCase()
  const date = createdAt.slice(0, 10)

  function maybeAudit() {
    return date < AUDIT_CUTOFF ? 'Otros' : 'Audit'
  }

  // ── Explicit bracket tags (highest priority) ──────────────────────────────
  if (n.includes('[atom kpis]'))            return 'Atom KPIs'
  if (n.includes('[audit')
    || n.includes('[audit dashboard]'))     return maybeAudit()
  if (n.includes('[health score]'))         return 'Health Score'
  if (n.includes('[booking]'))              return 'Booking'
  if (n.includes('[asana]'))                return 'Asana'
  if (n.includes('[vitally]'))              return 'Otros'
  if (n.includes('[cs ops]'))               return 'Procesos'

  // ── Health Score ──────────────────────────────────────────────────────────
  if (n.includes('health score') || n.includes('health-score')) return 'Health Score'

  // ── Booking ───────────────────────────────────────────────────────────────
  if (n.includes('booking'))               return 'Booking'

  // ── Quotes ────────────────────────────────────────────────────────────────
  if (n.includes('cpq') || n.includes('quotes') || n.includes('quoting')) return 'Quotes'

  // ── Data ─────────────────────────────────────────────────────────────────
  if (n.includes('bigquery') || n.includes('big query')) return 'Data'
  if (/\bcountry\b/.test(n) && n.length < 20)            return 'Data'  // standalone
  if (/\bindustry\b/.test(n) && n.length < 20)           return 'Data'  // standalone
  if (n.includes('data x '))                             return 'Data'
  if (n.includes('sentimiento x key'))                   return 'Data'
  if (n.includes('montos de br a dólares'))              return 'Data'
  if (n.includes('vitally: country') || n.includes('vitally: [brazil]')) return 'Data'

  // ── Asana ─────────────────────────────────────────────────────────────────
  if (n.startsWith('asana') || n.includes('asana:') || n.includes('asana -')) return 'Asana'

  // ── Attio ─────────────────────────────────────────────────────────────────
  if (n.includes('attio'))                               return 'Attio'
  if (n.includes('ask attio'))                           return 'Attio'
  if (ATTIO_COMPANIES.some(c => n.includes(c)))          return 'Attio'

  // ── Audit (keyword-based, respects cutoff date) ───────────────────────────
  // Note: migración supabase is infrastructure, not Audit tool
  if (n.includes('migración supabase') || n.includes('migracion supabase')) return 'Otros'
  if (n.includes('audit'))                               return maybeAudit()
  // Buying committee/role comes AFTER audit so "Audit: Contactos sin Buying Role" → Audit
  if (n.includes('buying committee') || n.includes('buying role')) return 'Attio'
  if (n.includes('auditoría') || n.includes('auditoria')) return maybeAudit()
  if (n.includes('pulse check') || n.includes('pulse-check')) return maybeAudit()
  if (n.includes('trazabilidad'))                        return maybeAudit()
  if (n.includes('taxonomía de riesgo') || n.includes('nueva taxonomía')) return maybeAudit()
  if (n.includes('riesgo') || n.includes('alertas de riesgo')) return maybeAudit()
  if (n.includes('multiplicidad de alertas'))            return maybeAudit()
  if (n.includes('output: clasificación'))               return maybeAudit()
  if (n.includes('automatización vía workflow') || n.includes('automatización via workflow')) return maybeAudit()
  if (n.includes('prueba de prompt'))                    return maybeAudit()
  if (n.includes('proceso para onb') && (n.includes(' ia') || n.includes('(ia)'))) return maybeAudit()
  if (n.includes('cuentas en retención'))                return maybeAudit()
  if (n.includes('experiencia: por empresa'))            return maybeAudit()
  if (n.includes('producto: adopción de features'))      return maybeAudit()
  if (n.includes('consumo: tendencias'))                 return maybeAudit()
  if (n.includes('corrección errores en lista de riesgos')) return maybeAudit()
  if (n.includes('feedback csm - dashboard'))            return maybeAudit()
  if (n.includes('fix dashboard csm'))                   return maybeAudit()
  if (n.includes('nueva visual csm'))                    return maybeAudit()
  if (n.includes('revisar cuentas en estado churn'))     return maybeAudit()
  if (n.includes('segmentación de producto en dash'))    return maybeAudit()
  if (n.includes('adherencia al proceso'))               return maybeAudit()
  if (n.includes('feedback tabla correos'))              return maybeAudit()
  if (n.includes('mejorar detalle de uso'))              return maybeAudit()
  if (n.includes('csm audit platform'))                  return maybeAudit()

  // ── Atom KPIs ─────────────────────────────────────────────────────────────
  if (n.includes('atom kpis'))                           return 'Atom KPIs'
  if (/\bgrr\b/.test(n))                                 return 'Atom KPIs'
  if (n.includes('tab revenue') || n.includes('tab churn') || n.includes('tab capaci')) return 'Atom KPIs'
  if (/\btab[: ]*(onboarding|deals|asana|risk)/i.test(n)) return 'Atom KPIs'
  if (n.includes('ajustes tab') || n.includes('ajustes - grr')) return 'Atom KPIs'
  if (n.includes('ajustes dashboard') || n.includes('ajustes al dashboard')) return 'Atom KPIs'
  if (n.includes('ajustes dashboard kpis') || n.includes('dashboard kpis')) return 'Atom KPIs'
  if (n.includes('dashboard csm') || n.includes('dashboard kpis onb')) return 'Atom KPIs'
  if (n.includes('vista de leadership') || n.includes('vista de usuario')) return 'Atom KPIs'
  if (n.includes('nueva visual csm'))                    return 'Atom KPIs'  // fallback if before cutoff
  if (n.includes('nps - training'))                      return 'Atom KPIs'
  if (n.includes('métricas de pulse check'))             return 'Atom KPIs'
  if (n.includes('kpis') || n.match(/\bkpi\b/))          return 'Atom KPIs'
  if (n.includes('pipeline generated'))                  return 'Atom KPIs'
  if (n.includes('nuevos kpis'))                         return 'Atom KPIs'
  if (n.includes('cron - atom'))                         return 'Atom KPIs'
  if (n.includes('migración supabase'))                  return 'Otros'
  if (n.includes('task en csm'))                         return 'Atom KPIs'
  if (n.includes('onb: asociación de pipeline'))         return 'Atom KPIs'
  if (n.includes('agregar tiempos en onb'))              return 'Atom KPIs'
  if (n.includes('fix de filtros para onb'))             return 'Atom KPIs'
  if (n.includes('onb: asociación'))                     return 'Atom KPIs'

  // ── Procesos ──────────────────────────────────────────────────────────────
  if (n.includes('proceso core') || n.includes('proceso feature') || n.includes('proceso provisorio')) return 'Procesos'
  if (n.includes('playbook'))                            return 'Procesos'
  if (n.includes('documentar') || n.includes('documentación')) return 'Procesos'
  if (n.includes('regularizar portafolio') || n.includes('regulatizar portafolio')) return 'Procesos'
  if (n.includes('handoff'))                             return 'Procesos'
  if (n.includes('actualización de plantillas'))         return 'Procesos'
  if (n.includes('slas de cara'))                        return 'Procesos'
  if (n.includes('escalamiento'))                        return 'Procesos'
  if (n.includes('seguimiento: '))                       return 'Procesos'
  if (n.includes('smb: automatizaciones'))               return 'Procesos'
  if (n.includes('top customers'))                       return 'Procesos'
  if (n.includes('cs enablement'))                       return 'Procesos'
  if (n.includes('recoletar feedback') || n.includes('reunión con equipo csm')) return 'Procesos'
  if (n.includes('compartir con el equipo') || n.includes('compartir con vic')) return 'Procesos'
  if (n.includes('actualizar owners de portafolio') || n.includes('actualizar owners')) return 'Procesos'
  if (n.includes('procesos complementarios') || n.includes('procesos, documentación')) return 'Procesos'
  if (n.includes('proceso core - expansión'))            return 'Procesos'
  if (n.includes('training team:'))                      return 'Procesos'
  if (n.includes('actualizar documentación'))            return 'Procesos'
  if (n.includes('compartir con vic'))                   return 'Procesos'
  if (n.includes('verificar funcionamiento'))            return 'Procesos'
  if (n.includes('casos especiales de facturación'))     return 'Procesos'
  if (n.includes('sharing') || n.includes('compartir hipervínculos')) return 'Procesos'
  if (n.includes('términos y condiciones') || n.includes('escalamientos:')) return 'Procesos'
  if (n.includes('regulatizar') || n.includes('regularizar')) return 'Procesos'
  if (n.includes('actualización de plantillas onb'))     return 'Procesos'
  if (n.includes('onboarding nuevos'))                   return 'Procesos'
  if (n.includes('companies actuales'))                  return 'Procesos'

  // ── Vitally / Claude / AI → Otros ─────────────────────────────────────────
  if (n.includes('vitally'))                             return 'Otros'
  if (n.includes('claude') || n.includes('mixpanel') || n.includes('ai tokens') || n.includes('ai agent')) return 'Otros'
  if (n.includes('whatan'))                              return 'Otros'
  if (n.includes('teachlr'))                             return 'Otros'
  if (n.includes('intercom'))                            return 'Otros'
  if (n.includes('migración supabase'))                  return 'Otros'
  if (n.includes('content hub'))                         return 'Otros'
  if (n.includes('smarton'))                             return 'Otros'

  return 'Otros'
}

async function fetchAllTasks() {
  const tasks = []
  let offset = null
  while (true) {
    const url = new URL('https://app.asana.com/api/1.0/tasks')
    url.searchParams.set('project', PROJECT_GID)
    url.searchParams.set('opt_fields', 'gid,name,created_at,custom_fields.gid,custom_fields.display_value,custom_fields.enum_value')
    url.searchParams.set('limit', '100')
    if (offset) url.searchParams.set('offset', offset)
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' }
    })
    if (!res.ok) throw new Error(`Asana ${res.status}: ${await res.text()}`)
    const json = await res.json()
    tasks.push(...json.data)
    offset = json.next_page?.offset ?? null
    if (!offset) break
  }
  return tasks
}

async function updateTask(gid, customFields) {
  const res = await fetch(`https://app.asana.com/api/1.0/tasks/${gid}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { custom_fields: customFields } }),
  })
  if (!res.ok) throw new Error(`Update ${gid} failed: ${await res.text()}`)
  return res.json()
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms))
}

async function main() {
  const DRY_RUN = !process.argv.includes('--execute')
  if (DRY_RUN) {
    console.log('═══════════════════════════════════════════')
    console.log('  DRY-RUN — pass --execute to apply changes')
    console.log('═══════════════════════════════════════════\n')
  }

  const tasks = await fetchAllTasks()
  console.log(`Fetched ${tasks.length} tasks\n`)

  const changes = []
  const byTool  = {}

  for (const t of tasks) {
    const toolCf  = t.custom_fields?.find(c => c.gid === FIELD.tool)
    const tipoCf  = t.custom_fields?.find(c => c.gid === FIELD.tipo)

    const currentTool  = toolCf?.enum_value?.name ?? null
    const currentTipo  = tipoCf?.enum_value?.name ?? null
    const newTool      = currentTool ? currentTool : classifyTool(t.name, t.created_at)
    const newTipo      = 'Tarea'

    const toolChanged = !currentTool                                       // only set if unset
    const tipoChanged = !currentTipo                                        // only set if null/empty

    if (!toolChanged && !tipoChanged) continue

    const cf = {}
    if (toolChanged) cf[FIELD.tool] = TOOL_OPTIONS[newTool]
    if (tipoChanged) cf[FIELD.tipo] = TIPO_OPTIONS['Tarea']

    byTool[newTool] = (byTool[newTool] ?? 0) + (toolChanged ? 1 : 0)
    changes.push({ gid: t.gid, name: t.name, date: t.created_at.slice(0, 10), newTool, newTipo, toolChanged, tipoChanged, cf })
  }

  // Print proposed changes
  console.log('═══════════ Tool changes (sin tool → proposed) ═══════════')
  const toolChanges = changes.filter(c => c.toolChanged)
  for (const c of toolChanges) {
    console.log(`  ${c.newTool.padEnd(14)} ${c.date}  ${c.name}`)
  }
  console.log(`\nTotal tool changes: ${toolChanges.length}`)

  console.log('\n═══════════ Tipo changes (→ Tarea) ═══════════')
  const tipoChanges = changes.filter(c => c.tipoChanged)
  console.log(`${tipoChanges.length} tasks will have Tipo set/changed to "Tarea"`)
  if (tipoChanges.length <= 30) {
    for (const c of tipoChanges) console.log(`  ${c.name}`)
  }

  console.log('\n═══════════ Tool distribution (newly classified) ═══════════')
  for (const [tool, count] of Object.entries(byTool).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${tool.padEnd(14)} ${count}`)
  }

  if (!DRY_RUN) {
    console.log('\n\nApplying changes...')
    let ok = 0, fail = 0
    for (const c of changes) {
      try {
        await updateTask(c.gid, c.cf)
        ok++
        process.stdout.write(`\r  ${ok + fail}/${changes.length} done`)
        await sleep(120)  // Asana rate limit: ~8 req/s
      } catch (e) {
        fail++
        console.error(`\nFailed ${c.gid} (${c.name}): ${e.message}`)
      }
    }
    console.log(`\n\nDone: ${ok} updated, ${fail} failed`)
  } else {
    console.log('\nRun with --execute to apply.')
  }
}

main().catch(console.error)
