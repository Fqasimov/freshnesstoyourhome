/* Freshness To Your Home — catalogue
   ------------------------------------------------------------------
   The listings themselves are in shared/catalogue.json, which also seeds the
   database and feeds the app's offline copy — write a listing once and it
   reaches all three. catalogue.generated.js is that file in this page's own
   shape; never edit it by hand.

   None of it is the source of truth. Prices, names and availability live in
   the database and arrive from /api/catalogue, the same public endpoint the
   mobile app uses, so changing a price is a row update rather than a redeploy.

   The bundled copy is what renders on first paint and what the page falls back
   to when the API cannot be reached, so a customer never meets an empty shop.
   Treat any disagreement with the API as the API being right.

   PRODUCTS and CATEGORIES are reactive arrays mutated in place, so every
   component that already imports them updates when the real catalogue lands
   without any of them needing to know where it came from. */

import { computed, reactive, ref } from 'vue'
import {
  CATEGORIES as BUNDLED_CATEGORIES,
  PRODUCTS as BUNDLED_PRODUCTS,
  SETS as BUNDLED_SETS,
} from './catalogue.generated'
import { ZONES } from './delivery'
import { assignSlugs } from './slug'

/* The shop's own details live in shared/brand.json, where the app reads them
   too. Re-exported from here so the many components that already import
   CONTACT from the catalogue keep working. */
export { CONTACT } from './brand'

export const CATEGORIES = reactive(BUNDLED_CATEGORIES.map(c => ({ ...c })))

/* unit.qty is in the unit's base measure; unit.kind drives the per-kg badge */
export const PRODUCTS = reactive(BUNDLED_PRODUCTS.map(p => ({ ...p })))

/* Vite resolves every product photo at build time, so each one gets a
   hashed, cache-busted URL and a missing file fails the build instead of
   404-ing in production. */
const PHOTOS = import.meta.glob('../assets/products/*.jpg', { eager: true, import: 'default' })

/* Each product's page address. The live catalogue brings the server's own;
   these stand in until it lands, made by the same rule. */
assignSlugs(PRODUCTS, p => p.az, p => p.unit?.az).forEach((slug, i) => { PRODUCTS[i].slug = slug })

PRODUCTS.forEach(p => {
  const hit = PHOTOS[`../assets/products/${p.id}.jpg`]
  if (!hit && import.meta.env.DEV) console.warn(`[catalogue] no photo for "${p.id}"`)
  p.img = hit
})

/* Bundles sold at a discount to the sum of their parts. `off` is the
   percentage taken off that sum; the contents and the discount are in
   shared/catalogue.json. */
export const SETS = reactive(BUNDLED_SETS.map(b => ({ ...b })))

/* Collection pages (/kataloq/yeni-il-setleri): put together in the panel, so
   there are none until the live catalogue arrives. */
export const COLLECTIONS = reactive([])

/* On the shelf but out of stock: their pages stay, marked as such, and they
   cannot go in the basket. Never mixed into PRODUCTS, which is what is sold. */
export const UNAVAILABLE = reactive([])

/* Old product addresses, old slug → current one (the server's redirects). */
export const REDIRECTS = reactive({})
/* Products taken off sale for good: old slug → the category page they now
   lead to ('' = the catalogue). The server answers these with a 301 too. */
export const GONE = reactive({})
/* The same for category pages, and the published recipes (/resept/…). */
export const CATEGORY_REDIRECTS = reactive({})
export const ARTICLES = reactive([])

/* Money, rounded to the cent and printed without trailing zeroes. */
/* A whole number stays clean — the price list reads like a poster, not a
   receipt — but anything with qəpik in it gets both digits. "71.5 AZN" looks
   like a typo, and this figure ends up in the message a customer sends the
   shop. */
export const money = n => {
  const rounded = Math.round(n * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

/* What a set costs, before and after its discount.

   The same arithmetic the server uses to write the order: each product is
   discounted on its own and rounded to the qəpik, then multiplied by how many
   are in the set. Rounding the total to a whole manat instead made the card
   say "−10%" over a price that was really 8% or 12% off, and a price that
   differed from the one on the order. */
export function setPricing (set) {
  const items = set.items.map(id => PRODUCTS.find(p => p.id === id)).filter(Boolean)
  /* Bundles from the API carry a quantity per line — two loaves, one tin. The
     bundled fallback sets have none, so the default keeps their arithmetic
     exactly as it was. */
  const qty = id => set.qty?.[id] ?? 1
  if (set.serverPrice) {
    const { full, price } = set.serverPrice
    return { items, full: full / 100, price: price / 100, saving: (full - price) / 100 }
  }
  const minor = p => p.priceMinor ?? Math.round(p.price * 100)
  const fullMinor = items.reduce((sum, p) => sum + Math.round(minor(p) * qty(p.id)), 0)
  const priceMinor = items.reduce((sum, p) =>
    sum + Math.round(Math.round(minor(p) * (100 - set.off) / 100) * qty(p.id)), 0)
  return { items, full: fullMinor / 100, price: priceMinor / 100, saving: (fullMinor - priceMinor) / 100 }
}

/* ─────────────────────────────────────────────────────────────────────────
   The real catalogue
   ───────────────────────────────────────────────────────────────────────── */

/** True while the page is showing the bundled copy rather than live data. */
export const catalogueStale = ref(true)

/** True once the first fetch has finished, however it went. A product page
    waits for this before it says a product does not exist. */
export const catalogueSettled = ref(false)

/* True once the live catalogue has really arrived. The bundled copy that is on
   screen before that is older than the shop (new products, new categories are
   missing from it), so a page that is not in it is NOT thereby missing — and
   must never mark itself "not found" or noindex. Googlebot's renderer is
   refused the API by robots.txt in older setups, a visitor can be offline:
   in both the page then keeps the head the build wrote for it. */
export const catalogueLive = ref(false)

/* How far ahead an order may be dated: the shop's own rule, as the server
   states it. The defaults are what the server ships with. */
export const ORDER_DATES = reactive({ leadDays: 0, maxDaysAhead: 14, close: '23:00' })

const API = import.meta.env.VITE_API_URL

/* The catalogue is authoritative: the live one, or the bundled one on a build
   that has no API at all. Only then may a page say something does not exist. */
export const catalogueKnown = computed(() => catalogueLive.value || !API)

/**
 * Translate the API's shape into the one this site already speaks.
 *
 * Deliberately an adapter rather than a rewrite of every component: the site
 * was built against this shape, it reads well, and the only thing that had to
 * change is where the numbers come from.
 *
 * Money arrives in qəpik as an integer — which is how it is stored, computed
 * and charged. It is divided here only to be displayed; nothing on this page
 * adds prices up any more.
 */
function adaptProduct (p) {
  return {
    id: p.id,
    /* Its own page on the site, /mehsul/{slug}. */
    slug: p.slug ?? p.id,
    cat: p.category_id,
    updated: p.updated_at ?? null,
    /* What it costs today, sale included — what the basket adds up and the
       order charges. The normal price and the badge are only for showing. */
    price: p.price_minor / 100,
    priceMinor: p.price_minor,
    regular: (p.regular_price_minor ?? p.price_minor) / 100,
    discount: p.discount ?? null,
    unit: {
      en: p.unit_label?.en ?? '',
      az: p.unit_label?.az ?? '',
      ru: p.unit_label?.ru ?? '',
      kind: p.unit_kind,
      qty: Number(p.unit_qty) || 1,
    },
    en: p.name?.en ?? p.id,
    az: p.name?.az ?? p.name?.en ?? p.id,
    ru: p.name?.ru ?? p.name?.en ?? p.id,
    popular: Boolean(p.is_popular),
    weighed: Boolean(p.is_weight_based),
    den: p.description?.en ?? '',
    daz: p.description?.az ?? '',
    dru: p.description?.ru ?? '',
    /* The product page's longer text, and what Google is told about it. */
    laz: p.long_description?.az ?? '',
    lru: p.long_description?.ru ?? '',
    len: p.long_description?.en ?? '',
    brand: p.brand ?? null,
    gtin: p.gtin ?? null,
    unitQty: Number(p.unit_qty) || 1,
    inStock: p.in_stock !== false,
    /* Approved reviews: { rating, count, latest: [...] }, or null. */
    reviews: p.reviews ?? null,
    /* A photograph uploaded in the admin panel wins; otherwise the picture
       that ships in this bundle. Removing an upload therefore restores the
       original rather than leaving a gap, and a product added today — which
       has no bundled picture at all — shows the one that was uploaded with
       it. */
    /* WebP copies of the uploaded photograph, for srcset ("url 300w, …"). */
    srcset: (p.image_set ?? []).map(v => `${v.url} ${v.w}w`).join(', ') || null,
    img: p.image_url ?? PHOTOS[`../assets/products/${p.image ?? p.id + '.jpg'}`] ?? null,
    /* Extra photographs, in order; shown as small pictures under the main one. */
    gallery: (p.gallery ?? []).map(g => ({ url: g.image_url, thumb: g.thumb_url ?? g.image_url })),
  }
}

/**
 * A bundle, in the shape the sets section already speaks.
 *
 * The API sends only bundles that are switched on *and* whose every product is
 * in stock, so anything arriving here is genuinely orderable today.
 */
function adaptBundle (b) {
  return {
    id: b.id,
    off: Number(b.discount_percent) || 0,
    /* Worked out by the server, which is the only one that can: an amount
       off a set is not a percentage the page could repeat. */
    serverPrice: Number.isFinite(b.price_minor) ? { full: b.full_minor, price: b.price_minor } : null,
    discount: b.discount ?? null,
    items: (b.items ?? []).map(i => i.product_id),
    qty: Object.fromEntries((b.items ?? []).map(i => [i.product_id, Number(i.qty) || 1])),
    en: b.name?.en ?? b.id,
    az: b.name?.az ?? b.name?.en ?? b.id,
    ru: b.name?.ru ?? b.name?.en ?? b.id,
    den: b.description?.en ?? '',
    daz: b.description?.az ?? '',
    dru: b.description?.ru ?? '',
    /* A photograph of the set itself, when the shop has taken one. Null
       otherwise, and the card falls back to the strip of its products —
       which is what every set has looked like until now. */
    img: b.image_url ?? null,
  }
}

/* A page's own words from the API, as { seo_title: {az, ru, en}, … }. */
const pageOf = x => Object.fromEntries(['seo_title', 'seo_description', 'h1', 'intro', 'body', 'faq'].map(f => [f, x[f] ?? {}]))

/** The API has no "everything" row and no counts; the page wants both. */
function adaptCategories (apiCategories, products) {
  const count = id => products.filter(p => p.cat === id).length
  const pad = n => String(n).padStart(2, '0')

  return [
    { id: 'all', en: 'Everything', az: 'Hamısı', ru: 'Всё', kicker: pad(products.length) },
    ...apiCategories.map(c => ({
      id: c.id,
      slug: c.slug ?? null,
      /* Its page's own words, per language — empty means the template. */
      indexed: c.is_indexed !== false,
      page: pageOf(c),
      en: c.name?.en ?? c.id,
      az: c.name?.az ?? c.name?.en ?? c.id,
      ru: c.name?.ru ?? c.name?.en ?? c.id,
      kicker: pad(count(c.id)),
    })),
  ]
}

/**
 * Fetch the live catalogue and swap it in.
 *
 * Never throws and never blocks the page: if the API is unreachable the
 * bundled copy stays on screen and `catalogueStale` stays true. A shop that
 * shows yesterday's prices is worth more than a shop that shows nothing —
 * which is also why nothing here awaits before the first paint.
 */
/* The delivery areas the server serves, in the website's shape.
   An area the panel added appears; one it switched off disappears; its fee is
   the server's own, exactly — the figure the order will be charged, so the
   home page, the delivery table and the basket can never show another. */
function mergeZones (apiZones) {
  const bundled = new Map(ZONES.map(z => [z.id, z]))
  const next = apiZones.map(z => {
    const fee = Math.round(z.fee_minor) / 100
    const known = bundled.get(z.id)
    const name = z.name ?? {}
    return {
      id: z.id,
      fee: [fee, fee],
      az: name.az ?? known?.az ?? z.id,
      ru: name.ru ?? known?.ru ?? name.az ?? z.id,
      en: name.en ?? known?.en ?? name.az ?? z.id,
    }
  })
  ZONES.splice(0, ZONES.length, ...next)
}

/* Keeps the page in step with the panel: fetched again when the tab comes
   back into view, and once a minute while it is being looked at. The server
   drops its own cache on every panel edit, so the next fetch is the edit. */
export function keepCatalogueLive () {
  const again = () => { if (document.visibilityState === 'visible') loadCatalogue() }
  document.addEventListener('visibilitychange', again)
  setInterval(again, 60_000)
}

export async function loadCatalogue () {
  if (!API) {
    // No API configured — a plain static build of the marketing site. The
    // bundled catalogue is all there is, and that is a valid way to deploy it.
    catalogueSettled.value = true
    return
  }

  try {
    const response = await fetch(`${API}/api/catalogue`, {
      // Always the server's current copy, never one the browser kept.
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return

    const data = await response.json()
    if (!Array.isArray(data.products) || data.products.length === 0) return

    const products = data.products.map(adaptProduct)

    // Mutated in place, so every component already holding a reference to
    // these arrays re-renders without being told.
    PRODUCTS.splice(0, PRODUCTS.length, ...products)
    CATEGORIES.splice(0, CATEGORIES.length, ...adaptCategories(data.categories ?? [], products))

    /* Emptied when the API sends no bundles, rather than falling back to the
       ones in this file. Those three sets and their discounts were invented
       during design and ship switched off; showing them because the shop has
       not switched any on yet would be advertising a price nobody agreed to.
       The admin panel is what turns them on. */
    SETS.splice(0, SETS.length, ...(data.bundles ?? []).map(adaptBundle))
    UNAVAILABLE.splice(0, UNAVAILABLE.length, ...(data.unavailable ?? []).map(adaptProduct))
    for (const k of Object.keys(REDIRECTS)) delete REDIRECTS[k]
    Object.assign(REDIRECTS, data.redirects ?? {})
    for (const k of Object.keys(GONE)) delete GONE[k]
    Object.assign(GONE, data.gone ?? {})
    for (const k of Object.keys(CATEGORY_REDIRECTS)) delete CATEGORY_REDIRECTS[k]
    Object.assign(CATEGORY_REDIRECTS, data.category_redirects ?? {})
    ARTICLES.splice(0, ARTICLES.length, ...(data.articles ?? []))
    COLLECTIONS.splice(0, COLLECTIONS.length, ...(data.collections ?? []).map(c => ({
      slug: c.slug,
      indexed: c.is_indexed !== false,
      az: c.name?.az ?? c.slug, ru: c.name?.ru ?? c.name?.az ?? c.slug, en: c.name?.en ?? c.name?.az ?? c.slug,
      page: pageOf(c),
      products: c.products ?? [],
      sets: c.bundles ?? [],
    })))

    if (Array.isArray(data.zones) && data.zones.length) mergeZones(data.zones)

    const lead = Number(data.delivery?.lead_days)
    const ahead = Number(data.delivery?.max_days_ahead)
    if (Number.isFinite(lead) && lead >= 0) ORDER_DATES.leadDays = lead
    if (Number.isFinite(ahead) && ahead > 0) ORDER_DATES.maxDaysAhead = ahead
    if (/^\d{2}:\d{2}$/.test(data.delivery?.close ?? '')) ORDER_DATES.close = data.delivery.close

    catalogueStale.value = false
    catalogueLive.value = true
  } catch {
    // Offline, blocked, or CORS. The bundled copy stands.
  } finally {
    catalogueSettled.value = true
  }
}
