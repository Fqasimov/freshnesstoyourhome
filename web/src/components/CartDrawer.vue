<script setup>
import BIcon from './BIcon.vue'
import MapPicker from './MapPicker.vue'
import { computed, watch } from 'vue'
import { money } from '../data/catalogue'
import { ZONES } from '../data/delivery'
import { useI18n } from '../composables/useI18n'
import { useCart } from '../composables/useCart'
import { useAccount } from '../composables/useAccount'

const { t, nm, lp } = useI18n()
const {
  lines, count, total, open, setQty, setQtyTo, remove, whatsapp, weighed, ceiling,
  zoneId, address, mapLink, courierNote, zone, deliveryText, canSend,
  note, deliveryDate, minDate, maxDate, dateOk,
  firstName, lastName, phone, nameOk, phoneOk, send, sending, placedCode, placedOnAccount,
} = useCart()

/* Signed in: start the contact fields from the account, without overwriting
   anything already typed. */
const { user } = useAccount()
watch(user, u => {
  if (!u) return
  const [first, ...rest] = String(u.name ?? '').trim().split(/\s+/)
  if (!firstName.value && first) firstName.value = first
  if (!lastName.value && rest.length) lastName.value = rest.join(' ')
  if (!phone.value && u.phone) phone.value = u.phone
}, { immediate: true })

const countLabel = computed(() =>
  `${count.value} ${count.value === 1 ? t('ui.item') : t('ui.items')}`)
</script>

<template>
  <aside class="drawer" :class="{ on: open }" :aria-hidden="!open" aria-label="Basket">
    <div class="drawer__head">
      <div>
        <h3>{{ t('cart.t') }}</h3>
        <small>{{ countLabel }}</small>
      </div>
      <button class="x" aria-label="Close" @click="open = false">
        <BIcon name="x-lg" :size="14" />
      </button>
    </div>

    <!-- Body and foot scroll together. The foot used to be a fixed block at
         the bottom of a flex column, which was fine while it held a total and
         a button; with the delivery fields in it the foot is taller than a
         short phone, and anything past the bottom edge had nothing to scroll
         it into view. -->
    <div class="drawer__scroll">
    <div class="drawer__body">
      <div v-if="!lines.length" class="drawer__empty">
        <BIcon name="bag" :size="42" />
        <h4>{{ t('ui.cartempty') }}</h4>
        <p>{{ t('ui.cartempty.d') }}</p>
      </div>

      <TransitionGroup v-else name="line" tag="div">
        <div v-for="l in lines" :key="l.key" class="line">
          <div class="line__img"><img :src="l.product.img" alt=""></div>
          <div class="line__t">
            <b>{{ nm(l.product) }}</b>
            <span>{{ l.unit }} · {{ l.price }} ₼</span>
            <em>{{ money(l.price * l.qty) }} ₼</em>
            <small v-if="l.weighed" class="line__w">{{ t('ui.weightVaries') }}</small>
          </div>
          <div class="line__r">
            <div class="qty" :class="{ 'qty--kg': l.weighed }">
              <button @click="setQty(l.key, -1)" aria-label="−">−</button>
              <!-- By the kilo the amount is typed: 0.7, 1.5, 2.25 — whatever
                   the customer wants. -->
              <label v-if="l.weighed" class="qty__kg">
                <input type="text" inputmode="decimal" autocomplete="off"
                       :value="l.qty" :aria-label="t('ui.kgAmount')"
                       @change="setQtyTo(l.key, $event.target.value); $event.target.value = l.qty"
                       @keydown.enter.prevent="$event.target.blur()">
                <i>{{ t('ui.kgShort') }}</i>
              </label>
              <span v-else>{{ l.qty }}</span>
              <button @click="setQty(l.key, 1)" aria-label="+">+</button>
            </div>
            <button class="rm" @click="remove(l.key)">{{ t('ui.remove') }}</button>
          </div>
        </div>
      </TransitionGroup>
    </div>

    <!-- Just ordered: the basket is empty and the order has a code. -->
    <div v-if="placedCode && !lines.length" class="placed">
      <p class="placed__h">{{ t('cart.placed') }}</p>
      <p class="placed__code">{{ placedCode }}</p>
      <p class="placed__p">{{ t('cart.placedP') }}</p>
      <a class="placed__wa" :href="whatsapp" target="_blank" rel="noopener">{{ t('cart.placedWa') }}</a>
      <!-- Tracking: on the account already, or one step away. A guest's
           order waits in this browser and joins the account on sign-in. -->
      <RouterLink :to="lp('/hesab')" class="placed__track" @click="open = false">
        {{ placedOnAccount ? t('acc.trackIn') : t('acc.trackJoin') }}
      </RouterLink>
    </div>

    <div class="drawer__foot" v-if="lines.length">
      <div class="total">
        <span>{{ t('cart.sub') }}</span>
        <b>{{ money(total) }}<i>₼</i></b>
      </div>

      <!-- Goods sold by the kilo are weighed by the courier, so the figure
           above is an estimate. Saying so here, rather than at the door, is
           the whole difference between an expectation and an argument. -->
      <p v-if="weighed && ceiling" class="drawer__weighed">
        {{ t('ui.weighedNote') }}
        <b>{{ t('ui.waWeighed') }} {{ money(ceiling) }} ₼</b>
      </p>

      <!-- Where it is going. Asked here rather than over WhatsApp, so the
           courier reads it off the order instead of a chat thread. -->
      <div class="deliv">
        <p class="deliv__h">{{ t('deliv.h') }}</p>

        <div class="deliv__pair">
          <div>
            <label class="deliv__l" for="cart-first"><span>{{ t('deliv.first') }}<span class="deliv__req" aria-hidden="true"> *</span></span></label>
            <input id="cart-first" class="deliv__in" autocomplete="given-name" required aria-required="true"
                   :class="{ 'deliv__in--bad': firstName && !nameOk(firstName) }"
                   :placeholder="t('deliv.firstPh')" v-model="firstName">
          </div>
          <div>
            <label class="deliv__l" for="cart-last"><span>{{ t('deliv.last') }}</span></label>
            <input id="cart-last" class="deliv__in" autocomplete="family-name"
                   :class="{ 'deliv__in--bad': lastName && !nameOk(lastName) }"
                   :placeholder="t('deliv.lastPh')" v-model="lastName">
          </div>
        </div>

        <label class="deliv__l" for="cart-phone"><span>{{ t('deliv.phone') }}<span class="deliv__req" aria-hidden="true"> *</span></span></label>
        <input id="cart-phone" class="deliv__in" type="tel" inputmode="tel" autocomplete="tel" required aria-required="true"
               :class="{ 'deliv__in--bad': phone && !phoneOk }"
               :placeholder="t('deliv.phonePh')" v-model="phone">

        <label class="deliv__l" for="cart-zone"><span>{{ t('deliv.zone') }}<span class="deliv__req" aria-hidden="true"> *</span></span></label>
        <select id="cart-zone" class="deliv__in" v-model="zoneId">
          <option value="">{{ t('deliv.zonePick') }}</option>
          <option v-for="z in ZONES" :key="z.id" :value="z.id">
            {{ nm(z) }} — {{ z.fee[0] === z.fee[1] ? z.fee[0] : z.fee[0] + '–' + z.fee[1] }} ₼
          </option>
        </select>

        <label class="deliv__l" for="cart-addr"><span>{{ t('deliv.addr') }}</span><span class="deliv__opt">{{ t('deliv.optional') }}</span></label>
        <textarea id="cart-addr" class="deliv__in" rows="2"
                  :placeholder="t('deliv.addrPh')" v-model="address"></textarea>

        <label class="deliv__l" for="cart-courier">
          <span>{{ t('deliv.courier') }}<span class="deliv__opt"> · {{ t('deliv.optional') }}</span></span>
        </label>
        <input id="cart-courier" class="deliv__in" maxlength="200"
               :placeholder="t('deliv.courierPh')" v-model="courierNote">

        <MapPicker v-model="mapLink" @address="a => { if (!address.trim()) address = a }" />

        <label class="deliv__l" for="cart-date">
          <span>{{ t('deliv.date') }}<span class="deliv__opt"> · {{ t('deliv.optional') }}</span></span>
        </label>
        <input id="cart-date" class="deliv__in" type="date" :min="minDate" :max="maxDate"
               :class="{ 'deliv__in--bad': !dateOk }" v-model="deliveryDate">
        <p class="deliv__hint">{{ dateOk ? t('deliv.dateHint') : t('deliv.dateBad') }}</p>

        <label class="deliv__l" for="cart-note">
          <span>{{ t('deliv.note') }}<span class="deliv__opt"> · {{ t('deliv.optional') }}</span></span>
        </label>
        <textarea id="cart-note" class="deliv__in" rows="2" maxlength="500"
                  :placeholder="t('deliv.notePh')" v-model="note"></textarea>

        <div v-if="zone" class="deliv__fee">
          <span>{{ t('ui.waDeliv') }} · {{ nm(zone) }}</span>
          <b>{{ deliveryText }}</b>
        </div>
        <p v-if="zone && zone.fee[0] !== zone.fee[1]" class="deliv__range">
          {{ t('deliv.feeRange') }}
        </p>
      </div>

      <p class="drawer__note">{{ t('cart.note') }}</p>
      <button type="button" class="btn btn--brick" :class="{ 'is-off': !canSend || sending }"
              :aria-disabled="!canSend || sending" @click="send">
        <span>{{ sending ? '…' : t('cart.send') }}</span>
        <BIcon name="arrow-right" :size="14" />
      </button>
      <p v-if="!canSend" class="deliv__need">{{ t('deliv.needAddr') }}</p>
    </div>
    </div>
  </aside>
</template>

<style scoped>
.placed{ margin:18px var(--dpad,24px); padding:18px; border-radius:18px; background:var(--paper-2); text-align:center; }
.placed__h{ margin:0; font-family:var(--display); font-size:1.3rem; }
.placed__code{ margin:8px 0; font-size:1.6rem; font-weight:700; letter-spacing:.12em; color:var(--forest); }
.placed__p{ margin:0 0 10px; font-size:.86rem; color:var(--ink-2); line-height:1.5; }
.placed__track{ display:block; margin-top:12px; padding:10px 14px; border-radius:999px; background:var(--forest); color:#fff; font-size:.84rem; font-weight:600; text-decoration:none; }
.placed__wa{ font-size:.86rem; font-weight:600; color:var(--forest); }
.drawer{
  position:fixed; top:0; right:0; bottom:0; z-index:500;
  width:min(430px,100%); background:var(--paper);
  display:flex; flex-direction:column;
  transform:translateX(101%);
  transition:transform .62s var(--ease-out);
  box-shadow:-20px 0 60px rgba(0,0,0,.2);
}
.drawer.on{ transform:none; }
.drawer__weighed{
  margin:12px 0 0;
  padding:10px 12px;
  background:var(--paper-2);
  border-left:3px solid var(--leaf);
  border-radius:2px;
  font-size:.82rem; line-height:1.5; color:var(--ink-2);
}
.drawer__weighed b{ display:block; margin-top:3px; color:var(--ink); }
.drawer__head{ display:flex; align-items:center; justify-content:space-between; padding:22px var(--dpad,24px); border-bottom:1px solid var(--line); }
.drawer__head h3{ font-family:var(--display); font-size:1.34rem; font-weight:500; margin:0; letter-spacing:-.014em; }
.drawer__head small{ display:block; font-family:var(--sans); font-size:.72rem; letter-spacing:.14em; text-transform:uppercase; color:var(--ink-3); margin-top:4px; }

/* min-height:0 so this may actually shrink inside the flex column — without
   it a tall foot pushes the region past the drawer and nothing scrolls. */
.drawer__scroll{ flex:1; min-height:0; overflow-y:auto; display:flex; flex-direction:column; }
.drawer__body{ padding:8px var(--dpad,24px) 16px; }
.drawer__empty{ text-align:center; padding:70px 10px; color:var(--ink-3); }
.drawer__empty .bi{ margin:0 auto 16px; opacity:.35; }

.line{ display:grid; grid-template-columns:76px 1fr auto; gap:14px; padding:16px 0; border-bottom:1px solid var(--line-soft); align-items:center; }
.line__img{ width:76px; height:76px; border-radius:var(--radius); overflow:hidden; background:var(--paper-2); }
.line__img img{ width:100%; height:100%; object-fit:cover; }
.line__t b{ font-family:var(--display); font-size:1rem; font-weight:500; display:block; letter-spacing:-.01em; line-height:1.2; }
.line__t span{ font-size:.74rem; color:var(--ink-3); display:block; margin-top:3px; }
.line__t em{ font-style:normal; font-size:.8rem; font-weight:600; display:block; margin-top:6px; }
.line__r{ display:flex; flex-direction:column; align-items:flex-end; gap:9px; }
.rm{ font-size:.68rem; letter-spacing:.1em; text-transform:uppercase; color:var(--ink-3); border-bottom:1px solid transparent; transition:color .3s var(--ease), border-color .3s var(--ease); }
.rm:hover{ color:var(--brick); border-color:var(--brick); }

.drawer__foot{ margin-top:auto; border-top:1px solid var(--line); padding:20px var(--dpad,24px) 24px; background:var(--paper-2); }
.total{ display:flex; align-items:baseline; justify-content:space-between; margin-bottom:6px; }
.total span{ font-size:.78rem; letter-spacing:.14em; text-transform:uppercase; color:var(--ink-3); }
.total b{ font-family:var(--display); font-variant-numeric:lining-nums tabular-nums; font-size:1.9rem; font-weight:600; letter-spacing:-.028em; }
.total b i{ font-style:normal; font-size:.5em; opacity:.6; margin-left:3px; }
.drawer__note{ font-size:.74rem; color:var(--ink-3); margin:0 0 16px; line-height:1.5; }
.drawer__foot .btn{ width:100%; justify-content:center; }
/* Not `disabled`: an anchor cannot be, and swapping it for a button would
   lose the middle-click and long-press that open WhatsApp in a new tab. */
.drawer__foot .btn.is-off{ opacity:.45; pointer-events:none; }

/* ---- delivery ---- */
.deliv{ margin:14px 0 16px; padding-top:14px; border-top:1px solid var(--line); }
.deliv__h{
  margin:0 0 10px; font-size:.72rem; letter-spacing:.14em; text-transform:uppercase;
  color:var(--ink-3);
}
.line__w{ display:block; margin-top:3px; font-size:.7rem; line-height:1.35; color:var(--ink-3); }
.qty--kg .qty__kg{ display:flex; align-items:baseline; gap:2px; padding:0 2px; }
.qty--kg .qty__kg input{
  width:3.6em; text-align:center; border:0; background:transparent; outline:0; padding:0;
  font:inherit; font-size:.82rem; font-weight:600; font-variant-numeric:tabular-nums; color:var(--ink);
}
.qty--kg .qty__kg input:focus-visible{ outline:2px solid var(--leaf); outline-offset:2px; border-radius:6px; }
.qty--kg .qty__kg i{ font-style:normal; font-size:.7rem; color:var(--ink-3); }
.deliv__opt{ font-weight:400; opacity:.75; }
.deliv__pair{ display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.deliv__pair > div{ min-width:0; }
.deliv__req{ color:var(--brick); font-weight:700; }
.deliv__in--bad{ border-color:var(--brick); }
.deliv__l{ display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:.72rem; color:var(--ink-3); margin:0 0 4px; }
.deliv__open{ display:inline-flex; align-items:center; gap:4px; color:var(--logo); border-bottom:1px solid transparent; }
.deliv__open:hover{ border-color:currentColor; }
.deliv__in{
  width:100%; margin-bottom:10px; padding:9px 11px;
  border:1px solid var(--line); border-radius:3px; background:var(--paper);
  font-family:var(--sans); font-size:.86rem; color:var(--ink);
  transition:border-color .3s var(--ease);
}
.deliv__in:focus{ outline:none; border-color:var(--logo); }
textarea.deliv__in{ resize:vertical; min-height:52px; }
.deliv__hint{ margin:-4px 0 10px; font-size:.7rem; line-height:1.45; color:var(--ink-3); }

.deliv__fee{
  display:flex; align-items:baseline; justify-content:space-between; gap:12px;
  padding:9px 11px; border-radius:3px; background:var(--paper-3);
  font-size:.8rem;
}
.deliv__fee b{ font-variant-numeric:lining-nums tabular-nums; white-space:nowrap; }
.deliv__range{ margin:7px 0 0; font-size:.7rem; line-height:1.45; color:var(--ink-3); }
.deliv__need{ margin:8px 0 0; font-size:.72rem; color:var(--brick); text-align:center; }
</style>

<style scoped>
/* Lines settle rather than snapping when one is removed. */
.line-move{ transition:transform .4s cubic-bezier(.16,1,.3,1); }
.line-leave-active{ transition:opacity .25s ease, transform .3s ease; position:absolute; width:calc(100% - 48px); }
.line-enter-active{ transition:opacity .35s ease, transform .4s cubic-bezier(.16,1,.3,1); }
.line-enter-from{ opacity:0; transform:translateX(18px); }
.line-leave-to{ opacity:0; transform:translateX(18px); }
@media (prefers-reduced-motion: reduce){
  .line-move,.line-enter-active,.line-leave-active{ transition:none; }
}
</style>
