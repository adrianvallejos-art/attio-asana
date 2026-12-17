/**
 * sync-portfolio-data.js
 *
 * Para cada carpeta de cliente en el portfolio "Clientes":
 *   1. Nombre       — actualiza al nombre canónico de Attio (por Attio Company ID)
 *   2. Total MRR    — trae currency_value de Attio y lo pobla en Asana (campo numérico)
 *   3. Industria    — mapea el campo industria de Attio a las opciones del enum de Asana
 *
 * También mergea los 2 duplicados detectados (Santa Maria, Div Design + Umani):
 *   - Mueve los items del duplicado al portfolio principal
 *   - Elimina el duplicado del portfolio Clientes
 *
 * Ejecutar:  node --env-file=.env.local sync-portfolio-data.js
 * Dry run:   node --env-file=.env.local sync-portfolio-data.js --dry-run
 */

import fs from 'fs';

const DRY_RUN = process.argv.includes('--dry-run');

const ASANA_TOKEN = process.env.ASANA_ACCESS_TOKEN;
const ATTIO_TOKEN = process.env.VITE_ATTIO_API_TOKEN || '0bab5f906256a46126d131fe24becd4daae83476762b4703cbaa41f327c5a5bd';
const CLIENTES_GID = '1213481895234783';

const TOOL_DIR = 'C:/Users/User/.claude/projects/c--Users-User--gemini-antigravity-playground-azure-ring-cpq-demo/bf995963-8d8c-42ec-9afa-70b10b5196d0/tool-results';

// ─── Asana field GIDs ─────────────────────────────────────────────────────────
const F = {
  industria:  '1209758682431708',
  total_mrr:  '1214622504155723',
};

// ─── Industry mapping: Attio → Asana enum option GID ─────────────────────────
const INDUSTRIA_MAP = {
  'Automotive':                          '1209758682431710', // Automotriz
  'Education':                           '1209758682431709', // Educación
  'Financial Services':                  '1209758682431711', // Financiera
  'Retail':                              '1209758682431713', // Retail
  'Real Estate':                         '1209758682431712', // Real Estate
  'Insurance':                           '1209758682431711', // Financiera
  'Health, Wellness and Fitness':        '1209758682431714', // Salud
  'Hospital & Health Care':              '1209758682431714', // Salud
  'Pharmaceuticals':                     '1209758682431714', // Salud
  'Cosmetics':                           '1209758682431714', // Salud
  'Consumer Goods':                      '1209758682431713', // Retail
  'Sporting Goods':                      '1209758682431713', // Retail
  'Servicios financieros':               '1209758682431711', // Financiera
  'Information Technology and Services': '1210279392466247', // Otros
  'Entertainment':                       '1210279392466247', // Otros
  'Construction':                        '1210279392466247', // Otros
  'Mining & Metals':                     '1210279392466247', // Otros
  'Telecommunications':                  '1210279392466247', // Otros
  'Oil & Energy':                        '1210279392466247', // Otros
  'Food & Beverages':                    '1210279392466247', // Otros
  'Machinery':                           '1210279392466247', // Otros
  'Utilities':                           '1210279392466247', // Otros
  'Internet':                            '1210279392466247', // Otros
  'Transportation/Trucking/Railroad':    '1210279392466247', // Otros
  'Environmental Services':              '1210279392466247', // Otros
  'Graphic Design':                      '1210279392466247', // Otros
  'Services':                            '1210279392466247', // Otros
};

// ─── Duplicados a mergear ─────────────────────────────────────────────────────
// keep = portfolio a conservar, drop = portfolio a eliminar del padre
const MERGES = [
  {
    coId:  '3278c679-0b92-4e8f-9632-52ff4d3118ea',
    keep:  { gid: '1214588323031446', atom: 'PtdUAPniGd33JiVfpC5H' }, // Santa Maria (ONB)
    drop:  { gid: '1214588446794712', atom: '0wdV5Y3pgKP27aqSTjW7', items: ['1213141497424126'] },
  },
  {
    coId:  'fe9be49c-6e18-4e7f-ba61-8e05cf790af3',
    keep:  { gid: '1214588084019874', atom: 'DPls28v24t2PiZHH5qFL' }, // Div Design + Umani
    drop:  { gid: '1214588322197760', atom: 'Lf7RrDVrM6sgkTLqjAxv', items: ['1212076400788541'] },
  },
];

// ─── Asana ────────────────────────────────────────────────────────────────────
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

// ─── Attio ────────────────────────────────────────────────────────────────────
async function getAttioCompany(coId) {
  const res = await fetch(`https://api.attio.com/v2/objects/companies/records/${coId}`, {
    headers: { Authorization: `Bearer ${ATTIO_TOKEN}` },
  });
  if (!res.ok) return null;
  const json = await res.json();
  const v = json.data?.values || {};
  return {
    name:      v.name?.[0]?.value || null,
    mrr:       v.total_mrr?.[0]?.currency_value ?? null,
    industria: v.industria?.[0]?.option?.title || null,
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function cfVal(item, name) {
  const f = (item.custom_fields || []).find(f => f.name === name);
  return f ? (f.text_value || f.display_value || '').trim() || null : null;
}
function loadPortfolio(path) {
  const data = JSON.parse(fs.readFileSync(path, 'utf8'));
  return (data.data || []).map(item => ({ atom: cfVal(item, 'Atom ID'), co: cfVal(item, 'Attio Company ID') }));
}
function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}
async function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

// ─── Build atom → coId map ────────────────────────────────────────────────────
const sourceItems = [
  ...loadPortfolio(`${TOOL_DIR}/mcp-claude_ai_Asana-get_items_for_portfolio-1778012219313.txt`),
  ...loadPortfolio(`${TOOL_DIR}/toolu_014AtbGkjQberj4auHtCcDuY.txt`),
  ...loadPortfolio(`${TOOL_DIR}/mcp-claude_ai_Asana-get_items_for_portfolio-1778012220166.txt`),
];
const atomToCo = {};
for (const item of sourceItems) {
  if (item.atom && item.co && !atomToCo[item.atom]) atomToCo[item.atom] = item.co;
}
const backfill = JSON.parse(fs.readFileSync('backfill-plans-log.json', 'utf8'));
for (const r of backfill) {
  if (r.status === 'updated' && r.atom && r.coId && !atomToCo[r.atom]) atomToCo[r.atom] = r.coId;
}

// ─── Load client list ─────────────────────────────────────────────────────────
const log = JSON.parse(fs.readFileSync('create-portfolios-log.json', 'utf8')).filter(r => r.status === 'ok');

// Remove duplicates that will be dropped from the processing list
const DROP_GIDS = new Set(MERGES.map(m => m.drop.gid));
const clients = log
  .filter(r => !DROP_GIDS.has(r.gid))
  .map(r => ({ ...r, coId: atomToCo[r.atom] || null }));

console.log(`Modo: ${DRY_RUN ? 'DRY RUN' : 'REAL'}`);
console.log(`Clientes a procesar: ${clients.length} (excluye ${MERGES.length} duplicados a eliminar)\n`);

// ─── PHASE 1: Merge duplicates ────────────────────────────────────────────────
console.log('══ FASE 1: Merge de duplicados ══════════════════════════════');
for (const merge of MERGES) {
  const attio = await getAttioCompany(merge.coId);
  const label = attio?.name || merge.coId;
  console.log(`\n  "${label}" (co:${merge.coId})`);
  console.log(`    keep: ${merge.keep.gid} | drop: ${merge.drop.gid}`);

  if (!DRY_RUN) {
    // Move items from drop → keep
    for (const itemGid of merge.drop.items) {
      try {
        await asana(`/portfolios/${merge.keep.gid}/addItem`, {
          method: 'POST',
          body: { data: { item: itemGid } },
        });
        console.log(`    ✓ Item ${itemGid} movido a keeper`);
      } catch (e) {
        if (!e.message.includes('already')) console.log(`    ⚠ addItem ${itemGid}: ${e.message.slice(0,60)}`);
      }
    }

    // Remove drop portfolio from Clientes
    try {
      await asana(`/portfolios/${CLIENTES_GID}/removeItem`, {
        method: 'POST',
        body: { data: { item: merge.drop.gid } },
      });
      console.log(`    ✓ Duplicado ${merge.drop.gid} removido de Clientes`);
    } catch (e) {
      console.log(`    ⚠ removeItem: ${e.message.slice(0,60)}`);
    }
  } else {
    console.log(`    [DRY] Movería items: [${merge.drop.items.join(',')}] → ${merge.keep.gid}`);
    console.log(`    [DRY] Removería ${merge.drop.gid} de Clientes`);
  }
}

// ─── PHASE 2: Pre-fetch Attio data ───────────────────────────────────────────
console.log('\n══ FASE 2: Fetch de datos Attio ═════════════════════════════');
const uniqueCoIds = [...new Set(clients.filter(c => c.coId).map(c => c.coId))];
const attioCache = {};
let fetched = 0;

for (const batch of chunk(uniqueCoIds, 8)) {
  await Promise.all(batch.map(async coId => {
    attioCache[coId] = await getAttioCompany(coId);
    fetched++;
  }));
  process.stdout.write(`\r  Attio: ${fetched}/${uniqueCoIds.length}`);
  await delay(100);
}
console.log(`\n  Completado: ${fetched} companies`);

// ─── PHASE 3: Update portfolios ───────────────────────────────────────────────
console.log('\n══ FASE 3: Actualización de portfolios ══════════════════════');
let updated = 0, skipped = 0, errors = 0;
const results = [];

for (const batch of chunk(clients, 5)) {
  await Promise.allSettled(batch.map(async client => {
    const attio = client.coId ? attioCache[client.coId] : null;
    if (!attio) {
      skipped++;
      results.push({ name: client.name, status: 'skip', reason: 'no coId' });
      return;
    }

    const newName   = attio.name || null;
    const industGid = INDUSTRIA_MAP[attio.industria] || null;
    const mrr       = attio.mrr;

    const customFields = {};
    if (industGid) customFields[F.industria] = industGid;
    if (mrr !== null) customFields[F.total_mrr] = mrr;

    const changes = [];
    if (newName && newName !== client.name) changes.push(`name: "${client.name}" → "${newName}"`);
    if (industGid) changes.push(`industria: ${attio.industria}`);
    if (mrr !== null) changes.push(`mrr: ${mrr}`);

    if (!DRY_RUN) {
      try {
        const updateBody = {};
        if (newName) updateBody.name = newName;
        if (Object.keys(customFields).length > 0) updateBody.custom_fields = customFields;

        await asana(`/portfolios/${client.gid}`, {
          method: 'PUT',
          body: { data: updateBody },
        });
        updated++;
        console.log(`  ✓ "${newName || client.name}" | ${changes.join(' | ')}`);
        results.push({ name: newName || client.name, status: 'ok', changes });
      } catch (e) {
        errors++;
        console.log(`  ✗ "${client.name}": ${e.message.slice(0, 80)}`);
        results.push({ name: client.name, status: 'error', error: e.message });
      }
    } else {
      updated++;
      console.log(`  [DRY] "${newName || client.name}" | ${changes.join(' | ') || 'sin cambios'}`);
      results.push({ name: newName || client.name, status: 'dry', changes });
    }
  }));
  await delay(200);
}

fs.writeFileSync('sync-portfolio-data-log.json', JSON.stringify(results, null, 2));

console.log(`\n══════════════════════════════════`);
console.log(`Actualizados: ${updated} | Sin coId: ${skipped} | Errores: ${errors}`);
console.log(`Log: sync-portfolio-data-log.json`);
if (DRY_RUN) console.log('\n⚠  DRY RUN — nada escrito. Correr sin --dry-run para aplicar.');
