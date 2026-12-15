import blogsJson from './data/blogs.json'
import { families, categories, concerns, products, productBySlug, productsIn } from './lib/catalog'
import type { RuntimeCfg } from './env'

const DISALLOW = ['/api/', '/admin/', '/cart', '/checkout', '/login', '/signup', '/profile', '/orders', '/order-placed', '/shiprocket/', '/wishlist', '/search', '/track-order', '/payment-failed', '/transaction', '/*?utm_', '/*?fbclid=', '/*?gclid=']
const AI = ['GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'ClaudeBot', 'Claude-Web', 'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'GoogleOther', 'meta-externalagent', 'Applebot-Extended', 'Bytespider', 'Amazonbot', 'CCBot', 'DuckAssistBot', 'MistralAI-User', 'YouBot']

export function robotsTxt(rt: RuntimeCfg): string {
  if (!rt.indexable) return 'User-agent: *\nDisallow: /\n'
  const rules = (ua: string) => `User-agent: ${ua}\nAllow: /\n${DISALLOW.map((d) => `Disallow: ${d}`).join('\n')}\n`
  return [rules('*'), ...AI.map(rules), `Host: ${rt.siteOrigin}`, `Sitemap: ${rt.siteOrigin}/sitemap.xml`, ''].join('\n')
}

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

export function sitemapXml(rt: RuntimeCfg): string {
  const o = rt.siteOrigin
  const urls: [string, string, string][] = [
    [o + '/', 'daily', '1.0'], [o + '/shop', 'daily', '0.9'], [o + '/categories', 'weekly', '0.8'], [o + '/concerns', 'weekly', '0.8'],
    [o + '/best-sellers', 'weekly', '0.8'], [o + '/testimonials', 'weekly', '0.7'],
    [o + '/about', 'monthly', '0.9'], [o + '/contact', 'monthly', '0.7'], [o + '/faqs', 'monthly', '0.8'], [o + '/routine', 'monthly', '0.8'], [o + '/blogs', 'weekly', '0.9'],
    [o + '/privacy-policy', 'yearly', '0.3'], [o + '/terms-conditions', 'yearly', '0.3'], [o + '/shipping-policy', 'yearly', '0.4'], [o + '/refund-policy', 'yearly', '0.4'],
    ...(blogsJson as { slug: string; support: boolean }[]).filter((b) => !b.support).map((b): [string, string, string] => [`${o}/blogs/${b.slug}`, 'monthly', '0.7']),
    ...categories.map((c): [string, string, string] => [`${o}/category/${c.slug}`, 'weekly', '0.8']),
    ...concerns.map((c): [string, string, string] => [`${o}/concern/${c.slug}`, 'weekly', '0.9']),
    ...products.map((p): [string, string, string] => [`${o}/product/${encodeURIComponent(p.slug)}`, 'weekly', '0.8']),
  ]
  const now = new Date().toISOString().slice(0, 10)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, f, pr]) => `<url><loc>${x(u)}</loc><lastmod>${now}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`
}

const gcat = (c: string) => {
  c = c.toLowerCase()
  if (c.includes('oil')) return 'Health & Beauty > Personal Care > Hair Care > Hair Oils'
  if (c.includes('shampoo')) return 'Health & Beauty > Personal Care > Hair Care > Shampoo & Conditioner'
  if (c.includes('mask')) return 'Health & Beauty > Personal Care > Hair Care > Hair Masks'
  if (c.includes('comb') || c.includes('massager')) return 'Health & Beauty > Personal Care > Hair Care > Hair Care Accessories'
  return 'Health & Beauty > Personal Care > Hair Care'
}
const abs = (o: string, u: string) => (u.startsWith('http') ? u : o + u)

/** Google Merchant / Meta Commerce RSS feed (same g: fields as the live feed). Price here is the static snapshot; the backend re-prices every order. */
export function feedXml(rt: RuntimeCfg): string {
  const o = rt.siteOrigin
  const items = products.filter((p) => p.price > 0).map((p) => {
    const hasDisc = p.mrp && p.mrp > p.price
    const desc = (p.desc || `${p.name} - 100% natural handmade herbal hair care by Vyra Herbals.`).replace(/\s+/g, ' ').slice(0, 5000)
    return `<item>
  <g:id>${x(p.slug)}</g:id>
  <g:title><![CDATA[${p.name.slice(0, 150)}]]></g:title>
  <g:description><![CDATA[${desc}]]></g:description>
  <g:link>${x(`${o}/product/${encodeURIComponent(p.slug)}`)}</g:link>
  <g:image_link>${x(abs(o, p.images[0] || '/static/img/brand/og.webp'))}</g:image_link>${p.images.slice(1, 11).map((u) => `<g:additional_image_link>${x(abs(o, u))}</g:additional_image_link>`).join('')}
  <g:availability>in_stock</g:availability>
  <g:price>${(hasDisc ? p.mrp! : p.price).toFixed(2)} INR</g:price>${hasDisc ? `\n  <g:sale_price>${p.price.toFixed(2)} INR</g:sale_price>` : ''}
  <g:brand>Vyra Herbals</g:brand>
  <g:identifier_exists>no</g:identifier_exists>
  <g:mpn>${x(p.sku || p.slug)}</g:mpn>
  <g:condition>new</g:condition>
  <g:age_group>adult</g:age_group>
  <g:gender>unisex</g:gender>
  <g:product_type>${x(p.category || 'general')}</g:product_type>
  <g:google_product_category>${x(gcat(p.category || ''))}</g:google_product_category>
  <g:shipping><g:country>IN</g:country><g:service>Standard</g:service><g:price>0.00 INR</g:price></g:shipping>
</item>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n<title>Vyra Herbals</title>\n<link>${o}</link>\n<description>Vyra Herbals product feed</description>\n${items.join('\n')}\n</channel>\n</rss>\n`
}
// keep imports referenced for tree-shaking clarity
void families; void productBySlug; void productsIn
