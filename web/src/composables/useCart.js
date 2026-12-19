import { ref, computed, watch } from 'vue'
import { PRODUCTS, SETS, CONTACT, ORDER_DATES, money, setPricing } from '../data/catalogue'
import { zoneById, feeText } from '../data/delivery'
import { useI18n } from './useI18n'
import { authToken, rememberClaim } from './useAccount'
import { track } from '../analytics'

const read = () => {
  try { const v = JSON.parse(localStorage.getItem('fth.cart') || '[]'); return Array.isArray(v) ? v : [] }
  catch (e) { return [] }
}

const readDelivery = () => {
  try { return JSON.parse(localStorage.getItem('fth.delivery') || '{}') || {} }
  catch (e) { return {} }
}

/* Shared across the app: the basket itself, and whether the drawer is open. */
const items = ref(read())
const open  = ref(false)

/* Where it is going. Kept beside the basket and remembered the same way — a
   customer who orders every week should not retype their address every week. */
const saved = readDelivery()
const zoneId  = ref(saved.zoneId || '')
const address = ref(saved.address || '')
const mapLink = ref(saved.mapLink || '')
/* For the courier: block, floor, door code, a landmark. Part of the address,
   so remembered with it (the order's address_notes). */
const courierNote = ref(saved.courierNote || '')
/* First name and surname are asked separately; a name saved by the older single
   field is split on its first space so a returning customer is not asked twice. */
const legacy    = String(saved.name || '').trim().split(/\s+/)
const firstName = ref(saved.firstName ?? legacy[0] ?? '')
const lastName  = ref(saved.lastName ?? legacy.slice(1).join(' '))
const phone   = ref(saved.phone || '')

watch([zoneId, address, mapLink, firstName, lastName, phone, courierNote], ([z, a, m, f, l, p, c]) => {
  try { localStorage.setItem('fth.delivery', JSON.stringify({ zoneId: z, address: a, mapLink: m, firstName: f, lastName: l, phone: p, courierNote: c })) }
  catch (e) {}
})

/* Both optional, and for this order only: a note is about today's basket and a
   date is a wish for one delivery, so neither is remembered for the next. */
const note = ref('')
const deliveryDate = ref('')

/* A date as the server reads it — YYYY-MM-DD, counted from today. */
const isoIn = days => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/* The code of the order just placed, shown in the drawer once it is sent. */
const placedCode = ref('')
/* Whether the last order went on a signed-in account (else it can be claimed). */
const placedOnAccount = ref(false)
const sending = ref(false)

/* The server's pricing of the current basket. Null until it answers, and on a
   static build with no API it stays null for good. */
const quote = ref(null)
const quoting = ref(false)

const API = import.meta.env.VITE_API_URL

/* Guards against a slow quote for an old basket landing after a fast one for
   the current basket and overwriting it. */
let quoteId = 0

watch(items, v => {
  try { localStorage.setItem('fth.cart', JSON.stringify(v)) } catch (e) {}
}, { deep: true })

const keyOf = (id, v, kind) => kind + ':' + id + '::' + (v == null ? '-' : v)

/* Ask the server what the basket costs.
   Sets go as sets, not as their products, so the server applies the set's
   discount itself — the figure in the message is then the figure on the order. */
async function refreshQuote () {
  if (!API) return

  const basket = items.value
    .filter(it => it.kind !== 'set')
    .map(it => ({ product_id: it.id, qty: it.qty }))
  const bundles = items.value
    .filter(it => it.kind === 'set')
    .map(it => ({ id: it.id, qty: Math.max(1, Math.round(it.qty)) }))

  if (basket.length === 0 && bundles.length === 0) { quote.value = null; return }

  const id = ++quoteId
  quoting.value = true

  try {
    const response = await fetch(`${API}/api/orders/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        lines: basket,
        bundles,
        /* The endpoint has always taken this; the site simply never sent it,
           so every basket was priced as though delivery were free. An id the
           table does not know resolves to no zone and no fee, which is why
           sending our own ids is safe while the Zonalar tab is still the two
           seeded placeholders. */
        zone_id: zoneId.value || null,
        locale: document.documentElement.lang || 'az',
      }),
    })
    if (!response.ok) return

    const data = await response.json()
    if (id === quoteId) quote.value = data
  } catch {
    // Offline. The browser's own figure stands, and the drawer says nothing
    // about a ceiling it cannot vouch for.
  } finally {
    if (id === quoteId) quoting.value = false
  }
}

/* Re-price whenever the basket changes. Deep, because quantities are mutated
   in place on the existing line objects. The zone is watched too: it moves the
   total as surely as adding a line does. */
watch(items, refreshQuote, { deep: true, immediate: true })
watch(zoneId, refreshQuote)

/* Goods sold by the kilo can be ordered in any weight, so their quantity is typed
   (or stepped by half a kilo) rather than counted. A product whose "kilo" unit is
   something else — a 1.5 kg pack — is still counted in packs. */
const isWeighed = id => {
  const p = PRODUCTS.find(x => x.id === id)
  return Boolean(p && p.unit?.kind === 'kg' && (p.unit.qty ?? 1) === 1)
}
const WEIGH_MIN = 0.1
const MAX_QTY = 99
const round2 = v => Math.round(v * 100) / 100

/* Dates in the WhatsApp message read "20 noyabr", not "2026-11-20". */
const MONTHS = {
  az: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
}
const niceDate = (iso, lg) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!m) return iso || ''
  const names = MONTHS[lg] || MONTHS.az
  return `${Number(m[3])} ${names[Number(m[2]) - 1]}`
}

export function useCart () {
  const { t, nm, unitOf, lang } = useI18n()

  /* Resolve a stored line into something the drawer can render. A set is
     one line at its bundle price, not its contents at full price. */
  function resolve (it) {
    if (it.kind === 'set') {
      const s = SETS.find(x => x.id === it.id)
      if (!s) return null
      const { items, price } = setPricing(s)
      return {
        key: it.key, qty: it.qty, isSet: true,
        product: { ...s, img: items[0] && items[0].img },
        price,
        unit: `${t('ui.set')} · ${items.length}`
      }
    }
    const p = PRODUCTS.find(x => x.id === it.id)
    if (!p) return null
    const v = (p.variants && it.v != null) ? p.variants[it.v] : null
    return {
      key: it.key, qty: it.qty, product: p,
      price: v ? v.price : p.price,
      unit:  unitOf(p, v),
      weighed: !v && isWeighed(p.id)
    }
  }

  const lines = computed(() => items.value.map(resolve).filter(Boolean))
  const count = computed(() => items.value.reduce((s, c) => s + c.qty, 0))

  /* What the browser thinks the basket comes to.
     Shown while the server's figure is in flight, and used as the fallback on
     a purely static build with no API configured. It is a display convenience,
     never the number the shop is asked to honour. */
  const localTotal = computed(() => lines.value.reduce((s, l) => s + l.price * l.qty, 0))

  /* What the server says it comes to.
     This is the figure that goes into the WhatsApp message, because the shop
     has to be able to stand behind the number a customer sends it. A total the
     browser worked out is a total that disagrees with the till the first time
     a price changes. */
  const total = computed(() => (quote.value ? quote.value.total_minor / 100 : localTotal.value))

  /* Most of this catalogue is sold by the kilo, and a kilo is never exactly a
     kilo. The server returns the ceiling it would quote an app customer; the
     drawer shows the same thing rather than implying a precision we do not
     have. */
  const weighed = computed(() => Boolean(quote.value?.requires_weighing))
  const ceiling = computed(() =>
    quote.value?.weighed_ceiling_minor ? quote.value.weighed_ceiling_minor / 100 : null)

  function add (id, v = null, qty = 1, kind = 'product') {
    const key = keyOf(id, v, kind)
    const hit = items.value.find(c => c.key === key)
    if (hit) hit.qty = round2(Math.min(MAX_QTY, hit.qty + qty))
    else items.value.push({ key, id, v, qty, kind })
    track('add_to_cart', { currency: 'AZN', items: [{ item_id: id, item_category: kind, quantity: qty }] })
  }

  function setQty (key, delta) {
    const it = items.value.find(c => c.key === key)
    if (!it) return
    const weighed = it.kind !== 'set' && isWeighed(it.id)
    it.qty = round2(Math.min(MAX_QTY, it.qty + delta * (weighed ? 0.5 : 1)))
    if (it.qty < (weighed ? WEIGH_MIN : 1)) remove(key)
  }

  /* A typed quantity. Anything that is not a sensible number is ignored, so a
     half-typed "1," does not empty the basket; the field shows the stored
     value again when it loses focus. */
  function setQtyTo (key, raw) {
    const it = items.value.find(c => c.key === key)
    if (!it) return
    const weighed = it.kind !== 'set' && isWeighed(it.id)
    const n = Number(String(raw).trim().replace(',', '.'))
    if (!Number.isFinite(n)) return
    const next = weighed ? round2(n) : Math.round(n)
    if (next < (weighed ? WEIGH_MIN : 1) || next > MAX_QTY) return
    it.qty = next
  }

  const remove = key => { items.value = items.value.filter(c => c.key !== key) }

  /* Nothing is charged online — the basket is handed to WhatsApp already
     written out, which is how the shop actually takes orders.

     The total in that message is the server's, so the figure a customer sends
     and the figure the shop expects are the same one. Where the basket holds
     goods sold by weight the message says so, with the ceiling: a number
     presented as exact, that then is not, is an argument at the door. */
  const zone = computed(() => zoneById(zoneId.value))

  /* Delivery is quoted separately rather than folded into the total, because
     for six of the nineteen zones it is a range and no single number is
     truthful. The shop settles it in the same reply that confirms the
     weights, which is a conversation it was always going to have. */
  const deliveryText = computed(() => (zone.value ? `${feeText(zone.value)} ₼` : ''))

  /* Nowhere to send it is as incomplete a basket as nothing in it. */
  const NAME_OK = /^\p{L}[\p{L}\s'’.-]*$/u
const nameOk = v => v.trim().length >= 2 && NAME_OK.test(v.trim())
const phoneOk = computed(() => /^\+?[0-9 ()-]{7,20}$/.test(phone.value.trim()))
/* Today until the delivery day closes (as the server rules it), then tomorrow.
   The visitor's clock stands in for Baku's: the shop's customers are there. */
const pastClose = () => {
  const d = new Date(), pad = n => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}` >= ORDER_DATES.close
}
const minDate = computed(() => isoIn(ORDER_DATES.leadDays === 0 && pastClose() ? 1 : ORDER_DATES.leadDays))
const maxDate = computed(() => isoIn(ORDER_DATES.maxDaysAhead))
/* Empty is fine. A date that is filled in has to be one the shop takes. */
const dateOk = computed(() => !deliveryDate.value ||
    (deliveryDate.value >= minDate.value && deliveryDate.value <= maxDate.value))
const canSend = computed(() => Boolean(
    zone.value && dateOk.value &&
    (!address.value.trim() || address.value.trim().length >= 5) &&
    nameOk(firstName.value) && (!lastName.value.trim() || nameOk(lastName.value)) && phoneOk.value))

  /* One line of the order as the shop reads it. By weight it is "2 kq", not
     "1 kq × 2"; a single piece is "2 əd", not "1 əd × 2". */
  const lineQty = l => {
    if (l.isSet) return `${t('ui.set')}${l.qty > 1 ? ` × ${l.qty}` : ''}`
    if (l.weighed) return `${round2(l.qty)} ${t('ui.kgShort')}`
    const one = /^1\s+(\S+)$/.exec(String(l.unit).trim())
    if (one) return `${l.qty} ${one[1]}`
    return l.qty > 1 ? `${l.unit} × ${l.qty}` : l.unit
  }

  const messageFor = code => {
    const AZN = v => `${money(v)} AZN`
    const out = [t('ui.waIntro')]
    if (code) out.push('', `🧾 ${t('ui.waCode')}: ${code}`)

    out.push('', `🛒 ${t('ui.waItems')}:`)
    lines.value.forEach(l => {
      out.push(`• ${nm(l.product)} — ${lineQty(l)} ${l.weighed ? '≈' : '='} ${AZN(l.price * l.qty)}`)
    })

    const sub = quote.value ? quote.value.subtotal_minor / 100 : localTotal.value
    out.push('', `💰 ${t('ui.waSubtotal')}: ${AZN(sub)}`)
    if (zone.value) out.push(`🚚 ${t('ui.waDeliv')}: ${nm(zone.value)} — ${deliveryText.value.replace(/\s*₼$/, ' AZN')}`)
    let sum = `✅ ${t('ui.waSum')}: ${weighed.value ? '≈ ' : ''}${AZN(total.value)}`
    if (weighed.value && ceiling.value) sum += ` (${t('ui.waWeighed')} ${AZN(ceiling.value)})`
    out.push(sum)

    const who = `${firstName.value.trim()} ${lastName.value.trim()}`.trim()
    const more = []
    if (deliveryDate.value) more.push(`📅 ${t('ui.waDate')}: ${niceDate(deliveryDate.value, lang.value)}`)
    if (address.value.trim()) more.push(`📍 ${t('ui.waAddr')}: ${address.value.trim()}`)
    if (courierNote.value.trim()) more.push(`🚪 ${t('deliv.courier')}: ${courierNote.value.trim()}`)
    if (mapLink.value.trim()) more.push(`🗺 ${t('ui.waMap')}: ${mapLink.value.trim()}`)
    if (note.value.trim()) more.push(`📝 ${t('ui.waNote')}: ${note.value.trim()}`)
    if (who) more.push(`👤 ${t('deliv.fullName')}: ${who}`)
    if (phone.value.trim()) more.push(`📞 ${t('deliv.phone')}: ${phone.value.trim()}`)
    if (more.length) out.push('', ...more)

    out.push('', t('ui.waOutro'))

    return `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(out.join('\n'))}`
  }

  const whatsapp = computed(() => messageFor(placedCode.value))

  /* What the order is made of, as the server understands it: plain products,
     and each set as itself — the server knows what is in it and what it costs. */
  function orderLines () {
    const qty = new Map()
    const bundles = new Map()
    for (const it of items.value) {
      if (it.kind === 'set') {
        bundles.set(it.id, (bundles.get(it.id) ?? 0) + Math.max(1, Math.round(it.qty)))
      } else {
        qty.set(it.id, (qty.get(it.id) ?? 0) + it.qty)
      }
    }
    return {
      lines: [...qty].map(([product_id, q]) => ({ product_id, qty: q })),
      bundles: [...bundles].map(([id, q]) => ({ id, qty: q })),
    }
  }

  /**
   * Place the order, then open WhatsApp.
   *
   * The order goes to the shop's system first, so it is on the panel beside
   * the app's orders with "website" on it; the WhatsApp message carries its
   * code, and is where the shop confirms the time and the weights. If the
   * system cannot be reached the message still goes — a customer is never
   * stopped from ordering by our server.
   *
   * The tab is opened before the request, while the click still counts as the
   * customer's own, or the browser would block it as a popup.
   */
  async function send () {
    if (!canSend.value || sending.value) return
    track('begin_checkout', { currency: 'AZN', value: total.value, items: lines.value.map(l => ({ item_id: l.product?.id, quantity: l.qty })) })
    const tab = window.open('', '_blank')
    // The tab is about to go to a page that is not ours; it gets no handle on this one.
    if (tab) tab.opener = null
    sending.value = true
    let code = ''

    if (API) {
      try {
        // Signed in: the order goes on the account, and shows in the cabinet
        // and the app. Without an account it gets a claim token instead.
        const headers = { 'Content-Type': 'application/json', Accept: 'application/json' }
        if (authToken()) headers.Authorization = `Bearer ${authToken()}`
        const res = await fetch(`${API}/api/orders/web`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...orderLines(),
            zone_id: zoneId.value,
            contact_first_name: firstName.value.trim(),
            contact_last_name: lastName.value.trim(),
            contact_phone: phone.value.trim(),
            address_line: address.value.trim() || null,
            map_link: mapLink.value.trim() || null,
            address_notes: courierNote.value.trim().slice(0, 200) || null,
            delivery_date: deliveryDate.value || null,
            note: note.value.trim() || null,
          }),
        })
        if (res.ok) {
          const placed = await res.json()
          code = placed.code ?? ''
          placedOnAccount.value = Boolean(placed.signed_in)
          rememberClaim(placed.claim_token, code)
        }
      } catch (e) { /* offline: WhatsApp alone still works */ }
    }

    /* The sale itself, for Google Analytics: an order with its number and
       value is what lets it count sales per channel (Google, Instagram,
       ChatGPT…). WhatsApp opens from code here, not from a link click, so
       whatsapp_click is sent by hand too. Values are snapshotted before the
       basket empties below. */
    const gaItems = lines.value.map(l => ({ item_id: l.product?.id, item_name: l.product ? nm(l.product) : undefined, quantity: l.qty, price: l.price }))
    track('whatsapp_click', { link_url: 'checkout', value: total.value, currency: 'AZN' })
    track('purchase', { transaction_id: code || `wa-${Date.now()}`, value: total.value, currency: 'AZN', items: gaItems })

    const url = messageFor(code)
    if (tab) tab.location.href = url
    else window.location.href = url

    placedCode.value = code
    if (code) { items.value = []; note.value = ''; deliveryDate.value = '' }
    sending.value = false
  }

  /* How many of a plain product (no tin size chosen) are in the basket, and
     a step up or down — what a card's − n + stepper reads and writes. */
  const qtyOf = id => items.value.find(c => c.key === keyOf(id, null, 'product'))?.qty ?? 0
  const step = (id, delta) => setQty(keyOf(id, null, 'product'), delta)

  return {
    items, lines, count, total, localTotal, open,
    add, setQty, setQtyTo, remove, whatsapp, qtyOf, step,
    quote, quoting, weighed, ceiling,
    zoneId, address, mapLink, zone, deliveryText, canSend,
    note, courierNote, deliveryDate, minDate, maxDate, dateOk,
    firstName, lastName, phone, nameOk, phoneOk, send, sending, placedCode, placedOnAccount,
  }
}
