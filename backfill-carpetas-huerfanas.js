/**
 * backfill-carpetas-huerfanas.js
 *
 * One-shot: escribe Atom ID y Attio Company ID en las carpetas de "Clientes"
 * que no tienen esos campos (las creadas sin metadata en runs anteriores).
 * Luego mergea los duplicados.
 *
 * Ejecutar: node --env-file=.env.local backfill-carpetas-huerfanas.js
 * Dry run:  node --env-file=.env.local backfill-carpetas-huerfanas.js --dry-run
 */

const DRY_RUN     = process.argv.includes('--dry-run');
const ASANA_TOKEN = process.env.ASANA_ACCESS_TOKEN;
const ATTIO_TOKEN = process.env.ATTIO_API_KEY || process.env.VITE_ATTIO_API_TOKEN || process.env.ATTIO_API_TOKEN;

if (!ASANA_TOKEN) throw new Error('Falta ASANA_ACCESS_TOKEN');
if (!ATTIO_TOKEN) throw new Error('Falta ATTIO_API_KEY / ATTIO_API_TOKEN');

const CLIENTES_GID    = '1213481895234783';
const SOLICITUDES_GID = '1213027143201381';

const GID = {
  atom_id:       '1210444217947526',
  attio_company: '1213632895496591',
  ciclo_de_vida: '1210562547163309',
};
const CICLO_CLIENTE_GID = '1210562547163312';

// ── Helpers ───────────────────────────────────────────────────────────────────

async function asana(path, { method = 'GET', body } = {}) {
  const res = await fetch(`https://app.asana.com/api/1.0${path}`, {
    method,
    headers: { Authorization: `Bearer ${ASANA_TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${res.status}: ${json.errors?.[0]?.message || JSON.stringify(json)}`);
  return json.data;
}

async function asanaGetAll(path) {
  const items = [];
  let url = `https://app.asana.com/api/1.0${path}`;
  while (url) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${ASANA_TOKEN}` } });
    const json = await res.json();
    if (!res.ok) { console.warn('  Paginación error:', json.errors?.[0]?.message?.slice(0, 60)); break; }
    items.push(...(json.data || []));
    url = json.next_page ? `https://app.asana.com/api/1.0${json.next_page.path}` : null;
  }
  return items;
}

async function attioQueryByAtomId(atomId) {
  const res = await fetch('https://api.attio.com/v2/objects/companies/records/query', {
    method: 'POST',
    headers: { Authorization: `Bearer ${ATTIO_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ filter: { atom_id: { '$eq': atomId } }, limit: 1 }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const record = json?.data?.[0];
  return record?.id?.record_id || null;
}

function cfVal(item, fieldGid) {
  const f = (item.custom_fields || []).find(f => f.gid === fieldGid);
  return f ? (f.text_value || f.display_value || '').trim() || null : null;
}

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

const CF = 'gid,name,resource_type,custom_fields.gid,custom_fields.name,custom_fields.text_value,custom_fields.display_value';

// ── 1. Fetch Solicitudes → mapa nombre → {atom_id, attio_co} ─────────────────

console.log(`\nModo: ${DRY_RUN ? 'DRY RUN' : 'REAL'}\n`);
console.log('1. Cargando proyectos de Clientes Solicitudes...');

const solItems = await asanaGetAll(`/portfolios/${SOLICITUDES_GID}/items?opt_fields=${CF}&limit=100`);
const solByName = {};
for (const p of solItems.filter(i => i.resource_type === 'project')) {
  const name = p.name?.trim().toLowerCase();
  if (name) solByName[name] = {
    atom_id:  cfVal(p, GID.atom_id),
    attio_co: cfVal(p, GID.attio_company),
  };
}
console.log(`   ${Object.keys(solByName).length} proyectos indexados por nombre\n`);

// ── 2. Fetch portfolios de Clientes sin Atom ID ───────────────────────────────

console.log('2. Cargando carpetas de Clientes sin Atom ID...');

const clientesItems = await asanaGetAll(`/portfolios/${CLIENTES_GID}/items?opt_fields=${CF}&limit=100`);
const orphans = clientesItems
  .filter(i => i.resource_type === 'portfolio')
  .filter(p => !cfVal(p, GID.atom_id))
  .map(p => ({
    gid:      p.gid,
    name:     p.name?.trim(),
    attio_co: cfVal(p, GID.attio_company),
  }));

console.log(`   ${orphans.length} carpetas sin Atom ID\n`);

// ── 3. Backfill secuencial ────────────────────────────────────────────────────

console.log('3. Backfill Atom ID + Attio Company ID (secuencial)...\n');

let ok = 0, noMatch = 0, noAtomId = 0, errors = 0;

for (const p of orphans) {
  const sol = solByName[p.name?.toLowerCase()];

  if (!sol) {
    console.log(`  –  "${p.name}": sin match en Solicitudes`);
    noMatch++;
    continue;
  }

  if (!sol.atom_id) {
    console.log(`  –  "${p.name}": proyecto en Solicitudes sin Atom ID`);
    noAtomId++;
    continue;
  }

  // Si no tiene attio_co todavía, intentar buscar en Attio por atom_id
  let attio_co = p.attio_co || sol.attio_co;
  if (!attio_co) {
    attio_co = await attioQueryByAtomId(sol.atom_id);
    await delay(150);
  }

  const customFields = {
    [GID.atom_id]:       sol.atom_id,
    [GID.ciclo_de_vida]: CICLO_CLIENTE_GID,
  };
  if (attio_co) customFields[GID.attio_company] = attio_co;

  if (DRY_RUN) {
    console.log(`  ✓  [DRY] "${p.name}": atom_id=${sol.atom_id}${attio_co ? ` | attio_co=${attio_co}` : ''}`);
    ok++;
    await delay(50);
    continue;
  }

  try {
    await asana(`/portfolios/${p.gid}`, {
      method: 'PUT',
      body: { data: { custom_fields: customFields } },
    });
    console.log(`  ✓  "${p.name}": atom_id=${sol.atom_id}${attio_co ? ` | attio_co seteado` : ''}`);
    ok++;
  } catch (e) {
    console.log(`  ✗  "${p.name}": ${e.message.slice(0, 80)}`);
    errors++;
  }

  await delay(400); // secuencial con pausa para evitar rate limit
}

console.log(`\n   OK: ${ok} | Sin match: ${noMatch} | Sin Atom ID: ${noAtomId} | Errores: ${errors}`);

if (errors > 0) {
  console.log('\n⚠  Hubo errores. Volvé a correr el script para reintentar los fallidos.');
  process.exit(0);
}

if (DRY_RUN) { console.log('\n⚠  DRY RUN — nada fue escrito.'); process.exit(0); }

// ── 4. Merge duplicados ───────────────────────────────────────────────────────

console.log('\n4. Merge de duplicados (mismo Atom ID)...\n');

// Re-fetch con los Atom IDs ya escritos
const refreshed = await asanaGetAll(`/portfolios/${CLIENTES_GID}/items?opt_fields=${CF}&limit=100`);
const allPf = refreshed
  .filter(i => i.resource_type === 'portfolio')
  .map(p => ({
    gid:      p.gid,
    name:     p.name?.trim(),
    atom_id:  cfVal(p, GID.atom_id),
    attio_co: cfVal(p, GID.attio_company),
  }));

const byAtom = {};
for (const p of allPf) {
  if (!p.atom_id) continue;
  if (!byAtom[p.atom_id]) byAtom[p.atom_id] = [];
  byAtom[p.atom_id].push(p);
}

const dupeGroups = Object.values(byAtom).filter(g => g.length > 1);
console.log(`   ${dupeGroups.length} grupos de duplicados\n`);

let merged = 0, mergeErrors = 0;

for (const group of dupeGroups) {
  // Keeper: el que tiene Attio Company ID; si empatan, el de GID más bajo
  const withAttio = group.filter(p => p.attio_co);
  const keeper = (withAttio.length > 0 ? withAttio : group)
    .sort((a, b) => a.gid.localeCompare(b.gid))[0];
  const drops = group.filter(p => p.gid !== keeper.gid);

  console.log(`  keeper: "${keeper.name}" (${keeper.gid})`);

  for (const drop of drops) {
    console.log(`  drop:   "${drop.name}" (${drop.gid})`);

    // Mover items del drop al keeper
    try {
      const items = await asanaGetAll(`/portfolios/${drop.gid}/items?opt_fields=gid,name,resource_type&limit=100`);
      for (const item of items) {
        try {
          await asana(`/portfolios/${keeper.gid}/addItem`, {
            method: 'POST',
            body: { data: { item: item.gid } },
          });
          console.log(`    ✓ "${item.name}" movido a keeper`);
        } catch (e) {
          if (!e.message.includes('already')) console.log(`    ⚠ addItem: ${e.message.slice(0, 60)}`);
        }
        await delay(200);
      }

      // Remover drop de Clientes
      await asana(`/portfolios/${CLIENTES_GID}/removeItem`, {
        method: 'POST',
        body: { data: { item: drop.gid } },
      });
      console.log(`    ✓ "${drop.name}" removido de Clientes`);
      merged++;
    } catch (e) {
      console.log(`    ✗ "${drop.name}": ${e.message.slice(0, 80)}`);
      mergeErrors++;
    }

    await delay(500);
  }
  console.log();
}

console.log(`Merge: ${merged} realizados, ${mergeErrors} errores`);
