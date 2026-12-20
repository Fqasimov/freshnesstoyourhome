#!/usr/bin/env node
/**
 * Tell Bing, Yandex and the other IndexNow engines which pages changed.
 *
 *   node scripts/indexnow.mjs <previous-sitemap.xml> <new-sitemap.xml>
 *
 * Compares the sitemap that was live before this deploy with the one just
 * uploaded, and submits every address that is new, whose <lastmod> moved, or
 * that disappeared (so the engine re-crawls it and sees the redirect or 404).
 * A missing or empty previous sitemap means "submit everything".
 *
 * Google does not take part in IndexNow; it keeps reading the sitemap.
 *
 * The key is public by design: the engines confirm it by fetching
 * https://HOST/<key>.txt, which lives in web/public/. It is found there rather
 * than written here, so there is one place to change it.
 *
 * Never fails the deploy: every problem is a warning.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const BATCH = 10000 // the protocol's per-request limit

const warn = (msg) => { console.log(`::warning::IndexNow: ${msg}`) }

/** Map of <loc> → <lastmod> ('' when absent). */
export function parseSitemap (xml) {
  const out = new Map()
  for (const block of String(xml || '').match(/<url>[\s\S]*?<\/url>/g) || []) {
    const loc = block.match(/<loc>\s*([^<\s]+)\s*<\/loc>/)?.[1]
    if (!loc) continue
    out.set(loc.replace(/&amp;/g, '&'), block.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/)?.[1] || '')
  }
  return out
}

/** Addresses that are new, changed, or gone between two sitemaps. */
export function changedUrls (before, after) {
  const urls = []
  for (const [loc, mod] of after) if (!before.has(loc) || before.get(loc) !== mod) urls.push(loc)
  for (const loc of before.keys()) if (!after.has(loc)) urls.push(loc)
  return urls
}

function findKey () {
  const dir = join(ROOT, 'web', 'public')
  const name = readdirSync(dir).find((f) => /^[a-f0-9]{32}\.txt$/.test(f))
  if (!name) return null
  const key = readFileSync(join(dir, name), 'utf8').trim()
  return key === name.slice(0, -4) ? key : null
}

async function main () {
  const [prevPath, nextPath] = process.argv.slice(2)
  if (!nextPath || !existsSync(nextPath)) return warn(`no new sitemap at ${nextPath}`)

  const key = findKey()
  if (!key) return warn('no key file (web/public/<32 hex>.txt) — skipped')

  const after = parseSitemap(readFileSync(nextPath, 'utf8'))
  const before = prevPath && existsSync(prevPath) ? parseSitemap(readFileSync(prevPath, 'utf8')) : new Map()
  const first = after.keys().next().value
  if (!first) return warn('the new sitemap lists no pages')
  const host = new URL(first).host

  const urls = changedUrls(before, after).filter((u) => { try { return new URL(u).host === host } catch { return false } })
  if (!urls.length) return console.log('IndexNow: nothing changed, nothing to submit.')

  for (let i = 0; i < urls.length; i += BATCH) {
    const urlList = urls.slice(i, i + BATCH)
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList }),
        signal: AbortSignal.timeout(30000),
      })
      // 200 = accepted, 202 = accepted, key not yet verified. Both are fine.
      if (res.ok) console.log(`IndexNow: submitted ${urlList.length} page(s) (HTTP ${res.status}).`)
      else warn(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
    } catch (e) {
      warn(`request failed: ${e.message}`)
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => warn(e.message))
}
