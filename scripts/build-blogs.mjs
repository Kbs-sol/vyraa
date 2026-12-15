// Pulls the published blog articles from the live API, optimises images, pre-renders markdown -> HTML.
// Output: src/data/blogs.json (+ public/static/img/blog/*.webp). Run: node scripts/build-blogs.mjs
import { marked } from 'marked'
import sharp from 'sharp'
import fs from 'node:fs'

const SRC = process.env.BLOG_SOURCE || 'https://www.vyraherbals.com'
const res = await fetch(`${SRC}/api/blogs`)
const { data } = await res.json()
const out = []

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Some articles were typed without markdown bullets: "Intro line:\nShort line\nShort line". Turn those into lists.
function normalise(md) {
  return md.replace(/\r/g, '').split(/\n{2,}/).map((blk) => {
    const lines = blk.split('\n')
    if (lines.length > 2 && /:\s*$/.test(lines[0]) && !/^(#|\||[-*]|\d+\.)/.test(lines[1]) && lines.slice(1).every((l) => l.trim().length < 90 && !/[.!?]$/.test(l.trim()))) {
      return lines[0] + '\n\n' + lines.slice(1).map((l) => '- ' + l.trim()).join('\n')
    }
    return blk
  }).join('\n\n')
}

for (const b of data) {
  let img = b.image_url || ''
  if (img.startsWith('/')) img = SRC + img
  let file = ''
  try {
    const buf = Buffer.from(await (await fetch(img)).arrayBuffer())
    file = `/static/img/blog/${b.handle.slice(0, 60)}.webp`
    await sharp(buf).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 78 }).toFile('public' + file)
    const small = file.replace('.webp', '-640.webp')
    await sharp(buf).resize({ width: 640, withoutEnlargement: true }).webp({ quality: 74 }).toFile('public' + small)
  } catch (e) { console.error('image failed', b.handle, e.message) }

  let md = normalise(b.content || '')
  // the first H1 duplicates the page title
  md = md.replace(/^\s*#\s+.+\n+/, '')
  let html = marked.parse(md, { gfm: true, breaks: false })
  html = html.replace(/<table>/g, '<div class="prose-table"><table>').replace(/<\/table>/g, '</table></div>')
  const words = md.replace(/[#*|>`-]/g, ' ').split(/\s+/).filter(Boolean).length
  const text = md.replace(/[#*_>`|-]/g, ' ').replace(/\s+/g, ' ').trim()
  out.push({
    slug: b.handle,
    title: b.title,
    excerpt: (b.excerpt && b.excerpt.trim()) || text.slice(0, 170).trim() + '…',
    author: (b.author || 'Vyra Herbals').replace(/^By\s+/i, ''),
    date: b.created_at,
    category: b.category || 'Hair care',
    image: file,
    imageSmall: file ? file.replace('.webp', '-640.webp') : '',
    minutes: Math.max(2, Math.round(words / 200)),
    support: b.handle === 'how-to-use-delete-your-account-and-data',
    html,
  })
}
out.sort((a, b) => +new Date(b.date) - +new Date(a.date))
fs.writeFileSync('src/data/blogs.json', JSON.stringify(out))
console.log(out.length, 'blogs;', (fs.statSync('src/data/blogs.json').size / 1024).toFixed(0), 'KB')
