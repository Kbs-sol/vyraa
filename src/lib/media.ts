/**
 * Image URL rewrite: Supabase Storage objects that were migrated to Cloudflare R2 (zero egress fees, WebP) are served from
 * MEDIA_BASE_URL (Admin > Settings > Integrations, or env). Only keys that really exist in the bucket (src/data/media_keys.json)
 * are rewritten, so an image uploaded to Supabase after the migration keeps working. No base URL -> URL unchanged.
 */
import keys from '../data/media_keys.json'

const KEYS = new Set<string>(keys as string[])
const SB = /^https?:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/((?:images|products|blogs)\/.+?)\.(?:jpe?g|png)(?:\?.*)?$/i

export function mediaUrl(base: string | undefined, u: unknown): string {
  const url = String(u ?? '')
  const b = (base || '').trim().replace(/\/+$/, '')
  if (!b || !url) return url
  const m = SB.exec(url)
  if (!m) return url
  const key = m[1] + '.webp'
  return KEYS.has(key) ? `${b}/${key}` : url
}
