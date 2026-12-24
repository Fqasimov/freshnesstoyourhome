/* The front page's questions and answers, in the three languages.

   One source for the visible list on the home page (HomeFaq.vue), the copy
   the prerender writes for crawlers, and the FAQPage structured data, so the
   three can never disagree. AI assistants answer "where can I buy fresh fish
   in Baku" from text like this, so the questions are worded the way people
   ask, and every answer is a fact the shop already states elsewhere on the
   site: hours, areas, fees, payment, weighing, the cold chain. Nothing here
   may promise more than the basket and the delivery table do.

   facts: { lo, hi, areas } — the cheapest and dearest delivery fee in manats
   and the number of delivery areas, from the live zones when they are known. */

const PHONE = '+994 50 352 19 19'

const COPY = {
  az: f => [
    ['Bakıda təzə balıq, kürü və pendiri haradan sifariş etmək olar?',
      `Freshness To Your Home (freshness.az) Bakıda onlayn ərzaq mağazasıdır: təzə və hisə verilmiş balıq, qırmızı və qara kürü, krevet və digər dəniz məhsulları, ət və toyuq, İtaliya və Avropa pendirləri, souslar, şirniyyat, dondurma və ekzotik meyvələr. Saytda, WhatsApp-da və ya telefonla sifariş verirsiniz, biz qapınıza çatdırırıq.`],
    ['Haralara çatdırırsınız və çatdırılma neçəyədir?',
      `Bakıya və Bakı ətrafı qəsəbələrə — ${f.areas} ərazi. Çatdırılma haqqı əraziyə görə ${f.lo}–${f.hi} ₼-dır; hər ərazinin haqqı saytdakı cədvəldə göstərilib.`],
    ['Çatdırılma saatları necədir?',
      'Həftənin 7 günü, 09:00–23:00. Sifarişi bir gün əvvəl vermək məsləhətdir — bəzi məhsullar həmin gün səhər istehsal olunur. Çatdırılma tarixini 14 gün qabağa qədər seçmək olar.'],
    ['Necə sifariş verə bilərəm?',
      `Kataloqdan məhsulları səbətə əlavə edib bir toxunuşla WhatsApp-a göndərin və ya ${PHONE} nömrəsinə zəng edin. Dəqiq çəkini, məbləği və çatdırılma vaxtını sizinlə təsdiqləyirik.`],
    ['Ödəniş necə edilir?',
      'Çatdırılma zamanı nağd və ya POS terminal ilə kartla. Onlayn heç bir ödəniş alınmır.'],
    ['Çəki ilə satılan məhsulların qiyməti necə hesablanır?',
      'Çəkiyə görə satılan məhsullar (məsələn, təzə balıq) ölçülür və qiymət faktiki çəkiyə görə dəqiqləşdirilir. Yekun məbləği çatdırılmadan əvvəl sizə bildiririk.'],
    ['Məhsullar necə daşınır?',
      'Soyuq qablaşdırma ilə — soyuq zəncir qapınıza qədər pozulmur. Məhsulların keyfiyyətinə və düzgün çatdırılmasına zəmanət veririk.'],
  ],
  ru: f => [
    ['Где в Баку заказать свежую рыбу, икру и сыр?',
      `Freshness To Your Home (freshness.az) — онлайн-магазин продуктов в Баку: свежая и копчёная рыба, красная и чёрная икра, креветки и другие морепродукты, мясо и птица, итальянские и европейские сыры, соусы, сладости, мороженое и экзотические фрукты. Заказ на сайте, в WhatsApp или по телефону, доставка до двери.`],
    ['Куда вы доставляете и сколько стоит доставка?',
      `По Баку и пригородным посёлкам (районов доставки: ${f.areas}). Стоимость доставки зависит от района: ${f.lo}–${f.hi} ₼; цена для каждого района указана в таблице на сайте.`],
    ['В какое время вы доставляете?',
      '7 дней в неделю, с 09:00 до 23:00. Заказ лучше делать за день — некоторые продукты производятся утром в день доставки. Дату доставки можно выбрать на 14 дней вперёд.'],
    ['Как сделать заказ?',
      `Добавьте товары из каталога в корзину и одним нажатием отправьте её в WhatsApp или позвоните по номеру ${PHONE}. Мы подтверждаем точный вес, сумму и время доставки.`],
    ['Как оплатить заказ?',
      'При доставке — наличными или картой через POS-терминал. Онлайн ничего не списывается.'],
    ['Как считается цена весовых товаров?',
      'Весовые товары (например, свежая рыба) взвешиваются, и цена уточняется по фактическому весу. Итоговую сумму мы сообщаем до доставки.'],
    ['Как доставляются продукты?',
      'В холодной упаковке — холодовая цепь не прерывается до самой двери. Мы гарантируем качество продуктов и правильную доставку.'],
  ],
  en: f => [
    ['Where can I order fresh fish, caviar and cheese in Baku?',
      `Freshness To Your Home (freshness.az) is an online grocery in Baku: fresh and smoked fish, red and black caviar, shrimp and other seafood, meat and poultry, Italian and European cheeses, sauces, sweets, ice cream and exotic fruit. Order on the website, on WhatsApp or by phone, and it is delivered to your door.`],
    ['Where do you deliver, and how much is delivery?',
      `Across Baku and the surrounding settlements — ${f.areas} areas. The delivery fee depends on the area: ${f.lo}–${f.hi} ₼; each area's fee is in the table on the website.`],
    ['What are your delivery hours?',
      '7 days a week, 09:00–23:00. Ordering a day ahead is best, as some products are made on the morning of delivery. You can choose a delivery date up to 14 days ahead.'],
    ['How do I place an order?',
      `Add products from the catalogue to the basket and send it to WhatsApp in one tap, or call ${PHONE}. We confirm the exact weight, total and delivery time with you.`],
    ['How do I pay?',
      'On delivery, in cash or by card on a POS terminal. Nothing is charged online.'],
    ['How is the price of products sold by weight worked out?',
      'Products sold by weight (fresh fish, for example) are weighed, and the price follows the actual weight. We tell you the final total before delivery.'],
    ['How are the products delivered?',
      'In cold packaging, so the cold chain is unbroken to your door. We guarantee the quality of the products and their proper delivery.'],
  ],
}

export const FAQ_TITLE = { az: 'Tez-tez verilən suallar', ru: 'Частые вопросы', en: 'Frequently asked questions' }

const money = n => (Number.isInteger(n) ? String(n) : n.toFixed(2))

export function homeFaq (lang, facts) {
  const f = { lo: money(facts.lo), hi: money(facts.hi), areas: facts.areas }
  return (COPY[lang] ?? COPY.az)(f).map(([q, a]) => ({ q, a }))
}
