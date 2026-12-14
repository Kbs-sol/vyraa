#!/usr/bin/env node
/* Compare the storefront's static catalogue snapshot with the live Supabase `products` table.
 * Read-only by default. Uses the PUBLIC anon/publishable key (names only here, never commit values):
 *   SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/catalog-drift.mjs [--write]
 * --write updates price/mrp in src/data/products.json for rows that match by id. Review the diff, then redeploy.
 * Supports both column conventions: (handle,title,price,regular_price) and (slug,name,price,mrp). */
import { readFileSync, writeFileSync } from 'node:fs'
const url = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), key = process.env.SUPABASE_ANON_KEY || ''
if (!url || !key) { console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY'); process.exit(2) }
const file = new URL('../src/data/products.json', import.meta.url)
const snap = JSON.parse(readFileSync(file, 'utf8'))
const res = await fetch(`${url}/rest/v1/products?select=*&limit=1000`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
if (!res.ok) { console.error('Supabase responded', res.status); process.exit(1) }
const live = await res.json()
const byId = new Map(live.map((r) => [Number(r.id), r]))
let drift = 0, missing = 0
for (const p of snap) {
  const r = byId.get(Number(p.id))
  if (!r) { missing++; console.log(`MISSING in DB  id=${p.id} ${p.slug}`); continue }
  const price = Number(r.price), mrp = Number(r.regular_price ?? r.mrp ?? 0) || null
  if (price !== p.price || (mrp && mrp !== p.mrp)) {
    drift++; console.log(`DRIFT id=${p.id} ${p.slug}: price ${p.price} -> ${price}, mrp ${p.mrp} -> ${mrp}`)
    if (process.argv.includes('--write')) { p.price = price; if (mrp) p.mrp = mrp }
  }
}
console.log(`\nsnapshot=${snap.length} live=${live.length} drift=${drift} missing=${missing}`)
if (process.argv.includes('--write') && drift) { writeFileSync(file, JSON.stringify(snap, null, 1)); console.log('products.json updated') }
process.exit(drift || missing ? 1 : 0)
