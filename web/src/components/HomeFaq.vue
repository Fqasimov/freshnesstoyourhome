<script setup>
import { computed, onUnmounted, watchEffect } from 'vue'
import { useI18n } from '../composables/useI18n'
import { setLd } from '../composables/usePageMeta'
import { faqJsonLd } from '../data/productSchema'
import { ZONES } from '../data/delivery'
import { FAQ_TITLE, homeFaq } from '../data/homeFaq'

/* The questions people ask before a first order, answered from the same facts
   the rest of the page states. The prerender writes the same list and the same
   FAQPage data (ld-faq), so crawlers and assistants read exactly this. */
const { lang } = useI18n()
const facts = computed(() => ({
  lo: Math.min(...ZONES.map(z => z.fee[0])),
  hi: Math.max(...ZONES.map(z => z.fee[1])),
  areas: ZONES.length,
}))
const items = computed(() => homeFaq(lang.value, facts.value))

watchEffect(() => setLd('ld-faq', faqJsonLd(items.value)))
onUnmounted(() => setLd('ld-faq', null))
</script>

<template>
  <section class="hfaq" id="faq">
    <div class="wrap hfaq__in">
      <h2 class="display">{{ FAQ_TITLE[lang] ?? FAQ_TITLE.az }}</h2>
      <div class="hfaq__list">
        <details v-for="(x, i) in items" :key="i">
          <summary>{{ x.q }}</summary>
          <p>{{ x.a }}</p>
        </details>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hfaq{ padding:clamp(48px,6vw,88px) 0; border-top:1px solid var(--line); }
.hfaq__in{ max-width:820px; }
.hfaq__list{ margin-top:24px; }
.hfaq details{ border-bottom:1px solid var(--line); padding:14px 0; }
.hfaq summary{ cursor:pointer; font-weight:600; color:var(--ink); line-height:1.4; }
.hfaq details p{ margin:10px 0 0; color:var(--ink-2, var(--ink)); line-height:1.6; }
</style>
