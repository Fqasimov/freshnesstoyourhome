<script setup>
import { ref, computed, onMounted } from 'vue'
import { api, toAzn, toMinor } from '../api'
import { say, complain } from '../toast'
import PhotoField from './PhotoField.vue'
import { bundledPhoto } from '../bundledPhotos'
import NewProduct from './NewProduct.vue'
import EditProduct from './EditProduct.vue'

/**
 * The price list.
 *
 * Edited in place, one row at a time, and saved per row rather than behind a
 * single "save everything" button: a shopkeeper changing one price should not
 * be able to commit forty other half-finished edits by accident.
 */
const rows = ref([])
const search = ref('')
const category = ref('')
const busy = ref(true)
const saving = ref(null)
const picked = ref(new Set())
const adding = ref(false)
const editing = ref(null)

/* The edited value lives beside the row, so the row still knows what the
   server last said and can show that the field has been touched. */
const draft = ref({})

/* Every category, empty ones too — a new category has no product to be
   found through, and this is where the first product gets put into it. */
const categoryList = ref([])
const categories = computed(() => {
  const seen = new Map()
  categoryList.value.forEach(c => seen.set(c.id, c.name?.az ?? c.id))
  rows.value.forEach(r => { if (!seen.has(r.category_id)) seen.set(r.category_id, r.category?.az ?? r.category_id) })
  return [...seen].sort((a, b) => a[1].localeCompare(b[1], 'az'))
})

const shown = computed(() => {
  const q = search.value.trim().toLowerCase()
  return rows.value.filter(r =>
    (!category.value || r.category_id === category.value) &&
    (!q || `${r.id} ${r.name?.az ?? ''} ${r.name?.en ?? ''} ${r.name?.ru ?? ''}`.toLowerCase().includes(q)))
})

const dirty = r => draft.value[r.id] !== undefined && toMinor(draft.value[r.id]) !== r.price_minor

async function load () {
  busy.value = true
  try {
    rows.value = (await api('/admin/products')).data
    draft.value = Object.fromEntries(rows.value.map(r => [r.id, toAzn(r.price_minor)]))
  } catch (e) {
    complain(e)
  } finally {
    busy.value = false
  }
}

async function patch (row, body, note) {
  saving.value = row.id
  try {
    const updated = await api(`/admin/products/${row.id}`, { method: 'PATCH', body })
    Object.assign(row, updated)
    draft.value[row.id] = toAzn(row.price_minor)
    say(note)
  } catch (e) {
    complain(e)
    // Put the row back to what the server actually holds, so the screen is
    // never showing a price that was refused.
    draft.value[row.id] = toAzn(row.price_minor)
  } finally {
    saving.value = null
  }
}

function savePrice (row) {
  const minor = toMinor(draft.value[row.id])
  if (!Number.isFinite(minor) || minor < 1) {
    complain({ message: 'Qiymət düzgün deyil.' })
    draft.value[row.id] = toAzn(row.price_minor)
    return
  }
  if (minor === row.price_minor) return
  patch(row, { price_minor: minor }, `${row.name?.az ?? row.id}: ${toAzn(minor)} ₼`)
}

/* Order is set within one category. The arrows move a product past its
   neighbour in that category (hidden by a search or not), and the whole new
   order is sent so the server rewrites it in one go. */
const moving = ref(false)
const siblings = r => rows.value.filter(x => x.category_id === r.category_id)
  .sort((a, b) => a.sort - b.sort)
const canMove = (r, dir) => {
  const list = siblings(r)
  const i = list.indexOf(r)
  return i + dir >= 0 && i + dir < list.length
}
async function move (row, dir) {
  if (moving.value || !canMove(row, dir)) return
  const list = siblings(row)
  const i = list.indexOf(row)
  const next = list.slice()
  ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
  moving.value = true
  try {
    await api('/admin/products/order', {
      method: 'POST',
      body: { category_id: row.category_id, ids: next.map(r => r.id) },
    })
    // Rewrite the rows in place: the slots this category occupies are filled
    // in the new order, everything else stays where it was.
    const slots = rows.value.reduce((acc, r, idx) => (r.category_id === row.category_id ? [...acc, idx] : acc), [])
    const copy = rows.value.slice()
    slots.forEach((idx, n) => { copy[idx] = next[n]; next[n].sort = n + 1 })
    rows.value = copy
  } catch (e) {
    complain(e)
  } finally {
    moving.value = false
  }
}

const toggle = (row, field) =>
  patch(row, { [field]: !row[field] }, `${row.name?.az ?? row.id} yeniləndi`)

function pick (id) {
  const next = new Set(picked.value)
  next.has(id) ? next.delete(id) : next.add(id)
  picked.value = next
}

async function bulkStock (inStock) {
  try {
    await api('/admin/products/stock', {
      method: 'POST',
      body: { ids: [...picked.value], in_stock: inStock },
    })
    rows.value.forEach(r => { if (picked.value.has(r.id)) r.in_stock = inStock })
    say(`${picked.value.size} məhsul ${inStock ? 'stoka qaytarıldı' : 'stokdan çıxarıldı'}`)
    picked.value = new Set()
  } catch (e) {
    complain(e)
  }
}

/* Replace the row in place rather than reloading the table: a photograph is
   edited while looking at the row next to it, and a full reload would throw
   away the scroll position and any half-typed price. */
function replaceRow (updated) {
  const row = rows.value.find(r => r.id === updated.id)
  if (row) Object.assign(row, updated)
}

function edited (updated, was = updated.id) {
  // The product's code may just have changed, so the row is found by the old one.
  const row = rows.value.find(r => r.id === was)
  if (row) {
    Object.assign(row, updated)
    if (was !== updated.id) {
      delete draft.value[was]
    }
    draft.value[updated.id] = toAzn(row.price_minor)
  }
  editing.value = null
}

function removed (id) {
  rows.value = rows.value.filter(r => r.id !== id)
  editing.value = null
}

function added (product) {
  adding.value = false
  // A new product goes last in its category, which is where the server put it.
  const at = rows.value.map(r => r.category_id).lastIndexOf(product.category_id)
  at < 0 ? rows.value.push(product) : rows.value.splice(at + 1, 0, product)
  draft.value[product.id] = toAzn(product.price_minor)
}

onMounted(() => {
  load()
  api('/admin/categories').then(r => { categoryList.value = r.data }).catch(() => {})
})
</script>

<template>
  <div class="a-row" style="align-items:flex-start">
    <div style="flex:1">
      <h2 class="a-h">Məhsullar və qiymətlər</h2>
      <p class="a-sub">
        Qiyməti dəyişin və Enter basın. Adı, təsviri və vahidi dəyişmək üçün məhsulun adına toxunun.
        Şəkil üçün çərçivəyə toxunun və ya faylı üstünə atın.
        Məhsulun öz bölməsindəki yerini ↑ ↓ düymələri ilə dəyişin.
        Dəyişiklik saytda və tətbiqdə dərhal görünür.
      </p>
      <p class="a-sub">
        <b>Stok</b> söndürülsə (müvəqqəti yoxdur): məhsulun səhifəsi qalır, “Hazırda yoxdur” və “Daxil olanda xəbər verin”
        düyməsi ilə, kataloqdan isə gizlənir — Google mövqeyini itirmir.
        <b>Vitrin</b> söndürülsə və ya məhsul silinsə (həmişəlik): köhnə ünvan bölməsinin səhifəsinə yönləndirilir.
      </p>
    </div>
    <button class="a-btn" @click="adding = true">+ Yeni məhsul</button>
  </div>

  <div class="a-row" style="margin-bottom:12px">
    <input v-model="search" class="a-in" style="max-width:260px" placeholder="Axtar…">
    <select v-model="category" class="a-in" style="max-width:210px">
      <option value="">Bütün bölmələr</option>
      <option v-for="[id, name] in categories" :key="id" :value="id">{{ name }}</option>
    </select>
    <span class="a-muted" style="font-size:.8rem">{{ shown.length }} sətir</span>

    <template v-if="picked.size">
      <span class="a-top__spacer"></span>
      <span class="a-muted" style="font-size:.8rem">{{ picked.size }} seçilib</span>
      <button class="a-btn a-btn--sm a-btn--danger" @click="bulkStock(false)">Stokdan çıxar</button>
      <button class="a-btn a-btn--sm a-btn--ghost" @click="bulkStock(true)">Stoka qaytar</button>
    </template>
  </div>

  <div v-if="busy" class="a-empty">Yüklənir…</div>
  <div v-else-if="!shown.length" class="a-empty">Uyğun məhsul yoxdur.</div>

  <div v-else class="a-scroll">
    <table class="a-t">
      <thead>
        <tr>
          <th style="width:30px"></th>
          <th style="width:76px">Sıra</th>
          <th style="width:120px">Şəkil</th>
          <th>Məhsul</th>
          <th>Bölmə</th>
          <th>Vahid</th>
          <th class="num">Qiymət (₼)</th>
          <th>Stok</th>
          <th>Vitrin</th>
          <th>Populyar</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in shown" :key="r.id">
          <td>
            <input type="checkbox" :checked="picked.has(r.id)" @change="pick(r.id)"
                   :aria-label="r.name?.az">
          </td>
          <td class="a-move">
            <button type="button" class="a-btn a-btn--sm a-btn--ghost" :disabled="moving || !canMove(r, -1)"
                    aria-label="Yuxarı" @click="move(r, -1)">↑</button>
            <button type="button" class="a-btn a-btn--sm a-btn--ghost" :disabled="moving || !canMove(r, 1)"
                    aria-label="Aşağı" @click="move(r, 1)">↓</button>
          </td>
          <td>
            <PhotoField
              :subject="r"
              :endpoint="`/admin/products/${r.id}/photo`"
              :fallback-srcs="bundledPhoto(r.image) ? [bundledPhoto(r.image)] : []"
              fallback-label="paketdə"
              @updated="replaceRow" />
          </td>
          <td>
            <button type="button" class="a-link" @click="editing = r">{{ r.name?.az ?? r.id }}</button>
            <div class="a-mono a-muted">{{ r.id }}</div>
            <div v-if="r.description?.az" class="a-muted" style="font-size:.76rem; max-width:32ch; white-space:nowrap; overflow:hidden; text-overflow:ellipsis">
              {{ r.description.az }}
            </div>
          </td>
          <td class="a-muted">{{ r.category?.az ?? r.category_id }}</td>
          <td class="a-muted">
            {{ r.unit_label?.az ?? r.unit_kind }}
            <span v-if="r.is_weight_based" class="a-pill" style="margin-left:4px">çəki</span>
          </td>
          <td class="num">
            <input v-model="draft[r.id]" class="a-in a-in--num" :class="{ 'a-in--dirty': dirty(r) }"
                   inputmode="decimal" :disabled="saving === r.id"
                   @keyup.enter="savePrice(r)" @blur="savePrice(r)">
            <!-- The normal price is edited here; a sale on it is set in the
                 product's own page and shown here so it is not forgotten. -->
            <div v-if="r.discount_kind && r.sale_price_minor < r.price_minor" class="a-sale"
                 :title="'Endirimli qiymət'">
              → {{ toAzn(r.sale_price_minor) }}
              ({{ r.discount_kind === 'percent' ? `−${Number(r.discount_percent)}%` : `−${toAzn(r.discount_minor)}` }})
            </div>
          </td>
          <td>
            <label class="a-sw">
              <input type="checkbox" :checked="r.in_stock" @change="toggle(r, 'in_stock')">
            </label>
          </td>
          <td>
            <label class="a-sw">
              <input type="checkbox" :checked="r.is_active" @change="toggle(r, 'is_active')">
            </label>
          </td>
          <td>
            <label class="a-sw">
              <input type="checkbox" :checked="r.is_popular" @change="toggle(r, 'is_popular')">
            </label>
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <EditProduct v-if="editing" :product="editing" :categories="categories"
               @close="editing = null" @saved="edited" @changed="replaceRow" @deleted="removed" />
  <NewProduct v-if="adding" :categories="categories" @close="adding = false" @created="added" />
</template>
