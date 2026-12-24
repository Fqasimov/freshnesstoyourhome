# SEO & GEO playbook

A reusable checklist for launching and growing a website in search engines (SEO)
and in AI assistants (GEO: ChatGPT, Claude, Gemini, Perplexity, Copilot).
Written from the freshness.az project; the last section records where that
project stands.

How to use it: work top to bottom on a new project. Each item says **what**,
**why**, and **how to check**. Items marked 🧑 need the owner's accounts
(Google, Bing, hosting); the rest is code or content.

---

## 0. How search engines and AI assistants find a business

| Assistant / engine | Where its live answers come from | What to do |
|---|---|---|
| Google Search, Gemini, AI Overviews | Google's index | Google Search Console, sitemap, structured data, Google Business Profile |
| ChatGPT search, Microsoft Copilot | Largely Bing's index, plus OpenAI's own crawler (OAI-SearchBot) | Bing Webmaster Tools, IndexNow, allow OAI-SearchBot |
| Claude (web search) | Brave Search's index, plus Claude-SearchBot / Claude-User | Get into Brave's index (links and mentions, section 9.4), allow Claude-SearchBot and Claude-User |
| Perplexity | Its own crawler (PerplexityBot) plus other indexes | Allow PerplexityBot |
| Yandex, Alice | Yandex's index | Yandex Webmaster, IndexNow |
| Any assistant answering **without** search | What it learned in training, from the open web | Allow the training crawlers (GPTBot, ClaudeBot, CCBot…), get mentioned on other sites |

**The key lesson:** each assistant reads a different index. Being on Google is
not enough. ChatGPT finding a site while Claude does not usually means the site
is in Bing but not yet in Brave, or that Claude's crawlers are blocked.

---

## 1. Technical foundation

- [ ] **Every page returns its content in the HTML** (server render or prerender), not only after JavaScript runs. Most AI crawlers do not run JavaScript.
  *Check:* `curl -A "Googlebot" https://site/page | grep "<h1"`.
- [ ] **robots.txt allows everything a page needs to render**, including the API calls the page makes. On freshness.az, blocking `/server/api/` made Google render pages without the catalogue, which then wrote `noindex`: 206 pages dropped out of Google.
  *Check:* Search Console → URL Inspection → "Test live URL" → view the rendered HTML and screenshot.
- [ ] **`<meta name="robots">` is right on every page type:** `index, follow` for products and categories; `noindex` only for accounts, search results, real 404s. Never decide `noindex` on data that might still be loading.
- [ ] **Real 404 status** for pages that do not exist (not 200 with "not found" text).
- [ ] **301 redirects:** trailing slash, `/index.html`, upper case → the one canonical URL; renamed or removed products → the new page or their category.
- [ ] **Canonical tag** on every page, pointing to itself.
- [ ] **HTTPS everywhere**, HSTS header, one host (no `www` / no-`www` duplicates).
- [ ] **Sitemap.xml** with every indexable URL in every language, `<lastmod>` from real change dates, `image:image` for product photos; rebuilt on every deploy.
- [ ] **Pages follow content changes quickly.** A price edited in the CMS should reach the pages within hours (freshness.az: a 3-hourly check rebuilds only when the catalogue changes).
- [ ] **manifest.webmanifest, favicons, apple-touch-icon.**
- [ ] **Hosting does not block crawlers** you want. Test each user agent (section 9.1); a host's "bad bot" list can block AI crawlers without anyone deciding to.

## 2. Page content

- [ ] **Unique `<title>` (30–60 characters) and meta description (120–160) per page.** Product title pattern: `{Name} {weight} — {price} ₼ | delivery in {city}`.
- [ ] **One `<h1>` per page**, saying what the page is.
- [ ] **Product descriptions of 300–800 characters:** what it is, origin and brand, taste, how to cook or serve, storage, weight or pack size, ordering terms. Under 150 characters counts as thin.
- [ ] **Category pages: 100–200 words of intro, plus 3–5 FAQs.**
- [ ] **Home-page FAQ**, worded the way people ask ("Where can I order fresh fish in Baku?"). AI assistants quote question-and-answer text more than any other kind.
- [ ] **Recipes or guides** (1–2 a month), each linking to the products it uses.
- [ ] **Internal links:** related products, "bought together", the category, the catalogue.
- [ ] **No typos in names; consistent capitalisation; slugs that match the name.**

## 3. Structured data (JSON-LD)

- [ ] **Store / LocalBusiness** (the most specific type, e.g. `GroceryStore`) on every page, including:
  - name, `alternateName` (every name people use), url, logo, image, telephone, email
  - address (at least city and country), `geo` if there is a shop, `areaServed`
  - `openingHoursSpecification`, real `priceRange`, payment
  - `sameAs` (Instagram, Google Business Profile, Facebook…) and `hasMap`
- [ ] **Product + Offer** on product pages:
  - the product: real `brand`, `gtin13` (barcode), sku, weight, images
  - the offer: price, currency and the real `availability` (InStock / OutOfStock)
  - `shippingDetails` and `hasMerchantReturnPolicy` (Google warns when these are missing)
  - `aggregateRating` / `review`, only from real reviews
- [ ] **BreadcrumbList** on products and categories.
- [ ] **ItemList** on categories and collections.
- [ ] **FAQPage** wherever there is a visible FAQ, and only then.
- [ ] **Article / Recipe** on articles.
- *Check:* Google Rich Results Test (search.google.com/test/rich-results) and the Schema.org validator, on a product, a category and the home page.

## 4. Multiple languages

- [ ] **Each language at its own URL** (`/`, `/ru`, `/en`), rendered on the server. A language switch that only works in the browser is invisible to search engines.
- [ ] **hreflang** for every language plus `x-default` on every page, and in the sitemap.
- [ ] **`<html lang>` and `og:locale`** set per language.
- [ ] **All content translated**, data included (category names, product names), and checked in every language. Swapped translations (e.g. a Russian word on the English page) happen in CMS data, not only in code.
- [ ] **Fonts cover every character of every language** (for Azerbaijani: ə Ə ş ğ ı İ ç ö ü).

## 5. Speed and images

- [ ] **Mobile targets:** LCP < 2.5 s, CLS < 0.1, INP < 200 ms. *Check:* PageSpeed Insights, mobile tab.
- [ ] **Images:** WebP or AVIF, `srcset` (300/600/1200), `loading="lazy"` except the first image, `fetchpriority="high"` and preload for the main image, width and height set.
- [ ] **Hero image ≤ 100 KB.**
- [ ] **Cache static files with hashed names for a year.**

## 6. Indexing tools 🧑

- [ ] **Google Search Console:** verify the domain property through DNS, submit the sitemap, add the other owners.
  - Use URL Inspection → "Test live URL" after any big change.
  - After a fix, use "Validate fix" on each issue (one click covers every page on the list; do not request indexing page by page, as the limit is about 10 a day).
- [ ] **Bing Webmaster Tools:** import the site from Search Console and submit the sitemap. This matters for ChatGPT and Copilot.
- [ ] **Yandex Webmaster**, for Russian-speaking audiences.
- [ ] **IndexNow**: on every deploy, submit new, changed and removed URLs. This reaches Bing, Yandex and others within hours. Google does not take part, so it relies on the sitemap.

## 7. Analytics 🧑

- [ ] **GA4 installed, with events:**
  - `add_to_cart` and `begin_checkout`
  - `purchase` or the order hand-off (e.g. `whatsapp_click`)
  - `phone_click`
- [ ] **The money events marked as key events in GA4.**
- [ ] **Search Console linked to GA4.**

## 8. Local presence 🧑

- [ ] **Google Business Profile:** category, service area, hours, phone, website, photos, products; ask happy customers for reviews. Then link it from the site (`sameAs`, `hasMap`, footer).
- [ ] **Bing Places** (import from Google), **Apple Business Connect** (Apple Maps, Siri), **Yandex Business** (Yandex Maps).
- [ ] **Local maps and directories people use in the region:** for Azerbaijan, 2GIS and Yandex Maps.
- [ ] **NAP consistency:** the same Name, Address (or area) and Phone everywhere: site, structured data, Instagram bio, maps, directories, delivery apps. Assistants trust a business they find described the same way in many places.

## 9. GEO: being recommended by AI assistants

### 9.1 Crawler access
Test every crawler with:
`curl -s -o /dev/null -w "%{http_code}" -A "Mozilla/5.0 (compatible; GPTBot/1.1)" https://site/`

| Crawler | Used for | Recommendation |
|---|---|---|
| Googlebot, Bingbot, YandexBot, Applebot, DuckAssistBot | search | allow |
| OAI-SearchBot, ChatGPT-User | ChatGPT search and browsing | allow |
| Claude-SearchBot, Claude-User | Claude search and fetching | allow |
| PerplexityBot, Perplexity-User | Perplexity | allow |
| Google-Extended | Gemini training (a robots.txt token, not a crawler) | allow |
| GPTBot, ClaudeBot, CCBot, Applebot-Extended | model training: how assistants know a brand *without* searching | allow for a business that wants to be recommended |
| Bytespider, meta-externalagent, Amazonbot | other training | owner's choice |

If the host blocks some of these (a 403 that is not from your own code), ask the host to allow them.

### 9.2 Files and markup for AI
- [ ] **`/llms.txt`** (llmstxt.org): a plain Markdown summary of the business, generated from live data. Include what it sells, the area, hours, fees, payment, contact, main pages, and products with prices. It must be served as UTF-8.
- [ ] **FAQ content** on the home and category pages, with FAQPage markup (section 2).
- [ ] **`alternateName`** in the structured data: every name the business goes by (brand, domain, short name).
- [ ] **Clear, factual sentences** on the home page that answer "who, what, where, how much": "X is an online grocery in Baku delivering fresh fish, caviar and cheese, 09:00–23:00, fee 5–20 ₼". Assistants lift whole sentences.

### 9.3 Being mentioned elsewhere (the biggest factor)
Assistants recommend businesses that other sites mention.
- [ ] **Listings:**
  - local directories, maps (section 8) and delivery platforms (e.g. Wolt, Bolt Food)
  - "best of" lists ("best seafood delivery in Baku"): ask to be added
- [ ] **Press and blogs:** local food bloggers, city guides, news sites.
- [ ] **Community:** honest answers on Reddit, local forums and Facebook groups.
- [ ] **Social profiles** that link to the site: Instagram bio, TikTok, Facebook.
- [ ] **Wikidata entry** for the business, once it has independent sources.
- [ ] **Reviews** on Google, 2GIS and Yandex: quantity, recency and text.

### 9.4 Brave Search (for Claude)
- [ ] **Brave has no webmaster console or submission tool.** It finds pages through links and through what Brave browser users visit, so section 9.3 is how to get in.
- [ ] **Keep robots.txt open**: Brave honours the rules written for Googlebot.
- *Check:* search `site:yourdomain` on search.brave.com. If nothing comes up, the site is not in Claude's search index yet.

### 9.5 Test it every month
Ask each assistant the questions a customer would, in every language. For example:
- "Where can I order fresh fish in Baku?"
- "Где в Баку купить красную икру с доставкой?"
- "Bakıda pendir çatdırılması"

Note who mentions the site, and which sources they cite. The cited sources are where to get listed next.

## 10. Monitoring cadence

| When | What |
|---|---|
| Every deploy | Sitemap, IndexNow and smoke test run automatically |
| Weekly | Search Console → Pages (errors, noindex count); Performance (clicks, queries) |
| Monthly | AI assistant test (9.5); PageSpeed; Rich Results Test on one page of each type; new reviews |
| Quarterly | Content plan (new recipes or guides), directory and mention outreach, check translations in every language |

## 11. Lessons from freshness.az

1. **Never `noindex` on data that may not have loaded.** A page that wrote `noindex` when the live catalogue was unreachable dropped 206 pages from Google.
2. **robots.txt must allow what the page fetches to render itself** (the catalogue API).
3. **A client-only language switch means one language in Google.** Give each language its own server-rendered URL.
4. **Google can show prices from structured data that is wrong or stale** (the "9,18 AZN" snippet). Keep the Offer price identical to the visible price, and rebuild pages when prices change.
5. **Sold-out is not gone.** Keep the page with `OutOfStock` and a "notify me" link. 301 to the category only when the product is really removed.
6. **The host can block AI crawlers on its own.** Test every user agent once a quarter.
7. **Translation bugs live in data too.** Check every language, not only the main one.

---

## Status: freshness.az (24 December 2026)

### Done and live
- Prerendered pages in az/ru/en with hreflang, `og:locale`, `<html lang>`; every language in the sitemap with images.
- Real 404s; 301s for trailing slash, `/index.html`, upper case, renamed and removed products.
- Account pages `noindex` and disallowed in robots.txt.
- GroceryStore, Product, Offer, BreadcrumbList, ItemList, FAQPage (categories, once filled) and Article structured data.
- Real stock status, out-of-stock pages kept with a WhatsApp "notify me".
- WebP images with `srcset`, main image preloaded; manifest and icons.
- GA4 with events.
- Search Console verified and sitemap submitted; noindex fix live, and "Validate fix" started on 20 December.
- Pages rebuilt within 3 hours of a CMS change; IndexNow on every deploy (all 421 pages submitted on 20 December).
- **GEO pass:**
  - `/llms.txt`, generated from the live catalogue
  - home-page FAQ in az/ru/en with FAQPage markup
  - `alternateName` in the shop's structured data
  - `.txt` files served as UTF-8

### Still open
🧑 **Owner's accounts**
- [ ] **Hosting (hostinq.az):** their server blocks GPTBot, ClaudeBot, CCBot, Amazonbot, meta-externalagent and Bytespider with a 403. Ask them to allow at least GPTBot, ClaudeBot and CCBot, so future AI models learn about the shop. (Claude's and ChatGPT's *search* crawlers are already allowed.)
- [ ] **Google Business Profile**, then send the link so the site can carry it.
- [ ] **Bing Webmaster Tools** (import from Search Console), **Yandex Webmaster**, **Bing Places**, **Apple Business Connect**, **2GIS**, **Yandex Maps**.
- [ ] **GA4:** mark `purchase`, `whatsapp_click`, `phone_click` and `add_to_cart` as key events.
- [ ] **Search Console:** check the noindex validation result (started 20 December).
- [ ] **Return policy** decided, so product data can carry `hasMerchantReturnPolicy` and `shippingDetails`.

📝 **Content in the CMS** (the fields exist)
- [ ] Long descriptions for the ~67 products under 150 characters.
- [ ] A real brand for every product (all 122 currently fall back to the shop's name).
- [ ] Barcodes (GTIN): 0 of 122 filled.
- [ ] Category intro texts and 3–5 FAQs each: 0 of 14.
- [ ] Recipes: 0. The first three to write: how to serve red caviar, burrata dishes, how to choose salmon.
- [ ] Collections, e.g. "Yeni il setləri".

🌍 **Mentions elsewhere** (why Claude does not recommend the shop yet)
- [ ] The shop is not yet in Brave Search's index, which Claude's search uses. Get it linked and listed: Instagram bio link, directories, maps, delivery apps, food bloggers, "best of Baku" lists.
- [ ] Reviews on Google, 2GIS and Yandex.
- [ ] A Wikidata entry, once there are independent sources.

✅ **Checks**
- [ ] Rich Results Test on a product, a category and the home page.
- [ ] PageSpeed on mobile.
- [ ] The monthly AI assistant test (9.5), starting January.
