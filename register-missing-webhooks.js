/**
 * register-missing-webhooks.js
 *
 * Consulta dashboard-data, detecta proyectos activos con Attio ONB ID válido
 * pero sin webhook registrado (status === 'no_webhook'), y los registra.
 *
 * Ejecutar:  node --env-file=.env.local register-missing-webhooks.js
 * Dry run:   node --env-file=.env.local register-missing-webhooks.js --dry-run
 */

const DRY_RUN = process.argv.includes('--dry-run');
const APP_URL = process.env.APP_URL || 'https://attio-asana-sync.vercel.app';

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

// ── 1. Fetch dashboard-data ───────────────────────────────────────────────────

console.log(`\nModo: ${DRY_RUN ? 'DRY RUN' : 'REAL'}\n`);
console.log('1. Consultando dashboard-data…');

const dashRes = await fetch(`${APP_URL}/api/dashboard-data`);
if (!dashRes.ok) throw new Error(`dashboard-data falló: ${dashRes.status}`);

const { summary, projects } = await dashRes.json();

console.log(`   Total proyectos: ${summary.total}`);
console.log(`   ok: ${summary.ok} | no_webhook: ${summary.no_webhook} | no_attio_id: ${summary.no_attio_id} | sync_failed: ${summary.sync_failed}\n`);

// ── 2. Filtrar candidatos ─────────────────────────────────────────────────────

const candidates = projects.filter(p =>
  p.status === 'no_webhook' &&
  !p.is_closed &&
  p.attio_record_id
);

console.log(`2. Proyectos a registrar: ${candidates.length} (activos, con Attio ONB ID, sin webhook)\n`);

if (candidates.length === 0) {
  console.log('   Nada que registrar. Todo está al día.');
  process.exit(0);
}

// ── 3. Registrar en batches ───────────────────────────────────────────────────

let registered = 0, errors = 0;
const errorLog = [];

for (const batch of chunk(candidates, 5)) {
  await Promise.allSettled(batch.map(async (project) => {
    const label = `${project.name} (${project.gid})`;

    if (DRY_RUN) {
      console.log(`  ✓  [DRY] ${label} → attio_record_id: ${project.attio_record_id}`);
      registered++;
      return;
    }

    try {
      const res = await fetch(`${APP_URL}/api/register-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asana_project_gid: project.gid,
          attio_record_id: project.attio_record_id,
          team: 'onboarding',
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }

      console.log(`  ✓  ${label} → webhook: ${json.webhook?.gid}`);
      registered++;
    } catch (err) {
      console.log(`  ✗  ${label}: ${err.message}`);
      errorLog.push({ project: project.name, gid: project.gid, error: err.message });
      errors++;
    }
  }));

  await delay(500);
}

// ── 4. Resumen ────────────────────────────────────────────────────────────────

console.log('\n─────────────────────────────────────────────────');
console.log(`✓ Registrados:  ${registered}`);
console.log(`✗ Errores:      ${errors}`);

if (errorLog.length) {
  console.log('\nErrores detallados:');
  for (const e of errorLog) console.log(`  - ${e.project} (${e.gid}): ${e.error}`);
}

if (!DRY_RUN && registered > 0) {
  console.log('\n5. Lanzando daily-reconcile para backfill de notas históricas…');
  try {
    const r = await fetch(`${APP_URL}/api/daily-reconcile`, { method: 'POST' });
    const j = await r.json();
    console.log(`   Reconciliación: ${JSON.stringify(j)}`);
  } catch (e) {
    console.log(`   ⚠  daily-reconcile falló: ${e.message}`);
  }
}

if (DRY_RUN) console.log('\n⚠  DRY RUN — nada fue escrito.');
