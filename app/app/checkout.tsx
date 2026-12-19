import { useCallback, useRef, useState } from 'react'
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { KeyboardScroll } from '@/components/KeyboardScroll'
import { useFocusEffect, useRouter } from 'expo-router'

import { api, ApiError, type Address } from '@/lib/api'
import { useCart } from '@/lib/cart'
import { useCatalogue } from '@/lib/catalogue'
import { useAuth } from '@/lib/auth'
import { t, useLang } from '@/lib/i18n'
import { money } from '@/lib/money'
import { sendOrderToWhatsApp } from '@/lib/whatsapp'
import { AppBar, Body, Button, Field, Loading, Note, Row, Small, inputStyle } from '@/components/ui'
import { color, font, space } from '@/theme/tokens'

export default function Checkout () {
  const cart = useCart()
  const catalogue = useCatalogue()
  const auth = useAuth()
  const router = useRouter()
  useLang()

  const [addresses, setAddresses] = useState<Address[]>([])
  const [addressId, setAddressId] = useState<string | null>(null)
  const [date, setDate] = useState('')
  const [payment, setPayment] = useState<'cash' | 'pos'>('cash')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [placing, setPlacing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Same day until delivery closes for the day, then tomorrow (as the server rules it).
  const close = catalogue.delivery?.close ?? '23:00'
  const now = new Date()
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const baseLead = catalogue.delivery?.lead_days ?? 0
  const lead = baseLead === 0 && hhmm >= close ? 1 : baseLead
  const minDate = isoDaysFromNow(lead)
  const maxDate = isoDaysFromNow(14)

  // Ids seen on the previous load, so an address added from here is the one
  // chosen on coming back.
  const known = useRef<Set<string> | null>(null)
  const chosenId = useRef<string | null>(null)

  const load = useCallback(async () => {
    try {
      const { data } = await api.addresses()
      setAddresses(data)

      const added = known.current ? data.find(a => !known.current!.has(a.id)) : undefined
      known.current = new Set(data.map(a => a.id))

      const chosen = added
        ?? data.find(a => a.id === chosenId.current)
        ?? data.find(a => a.is_default) ?? data[0]
      chosenId.current = chosen?.id ?? null
      setAddressId(chosenId.current)
      // The delivery fee depends on the zone, so the basket is re-priced now
      // that one is known — it was quoted without a zone.
      if (chosen) cart.setZone(chosen.delivery_zone_id)
      setDate(d => d || minDate)
    } catch (e) {
      setError((e as ApiError).isOffline ? t('err.offline') : t('err.generic'))
    } finally {
      setLoading(false)
    }
    // cart.setZone is stable; re-running on every cart change would refetch
    // addresses on every quantity tap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minDate])

  // Reloaded on every return, so an address added on the form shows up here.
  useFocusEffect(useCallback(() => { load() }, [load]))

  function pickAddress (a: Address) {
    chosenId.current = a.id
    setAddressId(a.id)
    cart.setZone(a.delivery_zone_id)
  }

  const quote = cart.quote
  const canPlace = Boolean(addressId) && Boolean(date) && auth.profileComplete &&
    Boolean(quote?.meets_minimum) && !placing

  async function place () {
    if (!canPlace) return
    setPlacing(true); setError(null)

    try {
      // Ids and quantities only. No prices leave this device.
      const order = await api.placeOrder({
        address_id: addressId,
        delivery_date: date,
        payment_method: payment,
        note: note.trim() || undefined,
        lines: cart.lines,
        bundles: cart.sets,
      })

      await cart.clear()
      // Tracking first, so that is where the customer lands on coming back
      // from WhatsApp, which is where the shop confirms time and weights.
      router.replace({ pathname: '/orders/[id]', params: { id: order.id, placed: '1' } })
      await sendOrderToWhatsApp(order, catalogue.delivery?.weight_tolerance_percent)
    } catch (e) {
      const err = e as ApiError
      const unavailable = (err.payload?.unavailable_product_ids ?? []) as string[]

      if (unavailable.length) {
        await cart.dropUnavailable(unavailable)
        setError(err.message)
      } else {
        setError(Object.values(err.fieldErrors)[0] ?? err.message ?? t('err.generic'))
      }
    } finally {
      setPlacing(false)
    }
  }

  if (loading) return <View style={{ flex: 1 }}><AppBar title={t('checkout.title')} back /><Loading /></View>

  return (
    <View style={{ flex: 1 }}>
      <AppBar title={t('checkout.title')} back />

      <KeyboardScroll contentContainerStyle={{ padding: space.gutter, paddingBottom: 36 }}>
        {/* A courier cannot deliver to a customer with no name and no phone.
            The server refuses the order too, so this is a shortcut rather than
            the control. */}
        {!auth.profileComplete ? (
          <View style={{ marginBottom: 22 }}>
            <Note warn>{t('profile.complete')}</Note>
            <Button
              title={t('profile.title')}
              variant="ghost"
              onPress={() => router.push('/(tabs)/profile')}
              style={{ marginTop: 12 }}
            />
          </View>
        ) : null}

        <Text style={s.heading}>{t('checkout.address')}</Text>

        {addresses.length ? addresses.map(a => (
          <Pressable
            key={a.id}
            onPress={() => pickAddress(a)}
            accessibilityRole="radio"
            accessibilityState={{ selected: addressId === a.id }}
            style={[s.option, addressId === a.id && s.optionOn]}
          >
            <View style={[s.dot, addressId === a.id && s.dotOn]} />
            <View style={{ flex: 1 }}>
              {a.label ? <Text style={s.optionTitle}>{a.label}</Text> : null}
              <Body>{a.line}</Body>
              {a.notes ? <Small muted>{a.notes}</Small> : null}
            </View>
          </Pressable>
        )) : <Small muted>{t('address.none')}</Small>}

        <Button
          title={t('checkout.addAddress')}
          onPress={() => router.push({ pathname: '/profile/addresses', params: { new: '1' } })}
          style={{ marginTop: 12 }}
        />

        <Text style={[s.heading, { marginTop: 26 }]}>{t('checkout.date')}</Text>
        {/* Days to tap, not a date to type: today (until delivery closes),
            tomorrow, then the next two weeks. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.days}
          style={{ marginHorizontal: -space.gutter }}>
          {days(lead, 14).map(d => (
            <Pressable
              key={d.iso}
              onPress={() => setDate(d.iso)}
              accessibilityRole="radio"
              accessibilityState={{ selected: date === d.iso }}
              style={[s.day, date === d.iso && s.dayOn]}
            >
              <Text style={[s.dayTop, date === d.iso && s.dayTextOn]}>{d.top}</Text>
              <Text style={[s.dayBottom, date === d.iso && s.dayTextOn]}>{d.bottom}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {lead === 0 ? <Small muted style={{ marginTop: 8 }}>{t('checkout.dateNote', { close })}</Small> : null}

        <Text style={[s.heading, { marginTop: 26 }]}>{t('checkout.payment')}</Text>
        {(['cash', 'pos'] as const).map(method => (
          <Pressable
            key={method}
            onPress={() => setPayment(method)}
            accessibilityRole="radio"
            accessibilityState={{ selected: payment === method }}
            style={[s.option, payment === method && s.optionOn]}
          >
            <View style={[s.dot, payment === method && s.dotOn]} />
            <Text style={s.optionTitle}>
              {method === 'cash' ? t('checkout.cash') : t('checkout.pos')}
            </Text>
          </Pressable>
        ))}
        <Small muted style={{ marginTop: 8 }}>{t('checkout.paymentNote')}</Small>

        <View style={{ marginTop: 26 }}>
          <Field label={t('checkout.note')}>
            <TextInput
              style={[inputStyle, { minHeight: 80, textAlignVertical: 'top' }]}
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={500}
            />
          </Field>
        </View>

        {quote ? (
          <View style={{ marginTop: 6 }}>
            <Row label={t('cart.subtotal')} value={money(quote.subtotal_minor, quote.currency)} />
            {quote.delivery_fee_minor > 0 ? (
              <Row label={t('cart.delivery')} value={money(quote.delivery_fee_minor, quote.currency)} />
            ) : null}
            <Row
              label={t('cart.total')}
              value={(quote.requires_weighing ? `${t('cart.about')} ` : '') + money(quote.total_minor, quote.currency)}
              strong
            />
            {quote.requires_weighing ? (
              <View style={{ marginTop: 14 }}>
                <Note>
                  {t('shop.weighedNote')}{' '}
                  {t('cart.upTo', { amount: money(quote.weighed_ceiling_minor, quote.currency) })}
                </Note>
              </View>
            ) : null}
          </View>
        ) : null}

        {error ? <View style={{ marginTop: 16 }}><Note warn>{error}</Note></View> : null}

        <Button
          title={placing ? t('checkout.placing') : t('checkout.place')}
          onPress={place}
          disabled={!canPlace}
          busy={placing}
          style={{ marginTop: 22 }}
        />
      </KeyboardScroll>
    </View>
  )
}

/* The phone's own calendar date, not UTC's: in Baku, toISOString() still says
   yesterday until 04:00, and the server refuses yesterday. */
function iso (d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function isoDaysFromNow (days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return iso(d)
}

/* The deliverable days, labelled for the chips: "Bu gün", "Sabah", then the
   weekday; under it the day and the month. */
function days (from: number, to: number) {
  const weekdays = t('weekdays').split(',')
  const months = t('months').split(',')
  const out: { iso: string; top: string; bottom: string }[] = []
  for (let n = from; n <= to; n++) {
    const d = new Date()
    d.setDate(d.getDate() + n)
    const top = n === 0 ? t('day.today') : n === 1 ? t('day.tomorrow') : weekdays[d.getDay()]
    out.push({ iso: iso(d), top, bottom: `${d.getDate()} ${months[d.getMonth()].slice(0, 3)}` })
  }
  return out
}

const s = StyleSheet.create({
  days: { gap: 8, paddingHorizontal: space.gutter, paddingBottom: 2 },
  day: {
    minWidth: 74, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center',
    backgroundColor: '#fff', borderWidth: 1, borderColor: color.line, borderRadius: space.radius,
  },
  dayOn: { backgroundColor: color.forest, borderColor: color.forest },
  dayTop: { fontFamily: font.semi, fontSize: 14, color: color.ink },
  dayBottom: { fontFamily: font.body, fontSize: 13, color: color.ink3, marginTop: 2 },
  dayTextOn: { color: '#fff' },
  heading: { fontFamily: font.displaySemi, fontSize: 19, color: color.ink, marginBottom: 12 },
  option: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12,
    backgroundColor: '#fff', borderWidth: 1, borderColor: color.line,
    borderRadius: space.radius, padding: 14, marginBottom: 10,
  },
  optionOn: { borderColor: color.forest, borderWidth: 2 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: color.line, marginTop: 2 },
  dotOn: { borderColor: color.forest, borderWidth: 6 },
  optionTitle: { fontFamily: font.semi, fontSize: 16, color: color.ink },
})
