<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductTranslation;
use App\Models\BundleItem;
use App\Support\Audit;
use App\Support\Discount;
use App\Support\Slug;
use App\Support\StoredImage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule as ValidationRule;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Illuminate\Validation\Rule;

/**
 * The price list, as the shop sees it.
 *
 * The customer-facing catalogue hides anything inactive or out of stock; this
 * shows everything, because the row you most need to edit is the one nobody
 * can currently buy.
 */
class ProductController extends Controller
{
    private const LOCALES = ['az', 'en', 'ru'];

    /** Fields whose changes are worth a line in the audit trail. */
    private const AUDITED = [
        'price_minor', 'in_stock', 'is_active', 'is_popular', 'category_id', 'sort',
        'unit_kind', 'unit_qty', 'slug', 'brand', 'gtin',
        'discount_kind', 'discount_percent', 'discount_minor', 'discount_show',
    ];

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'search' => ['sometimes', 'nullable', 'string', 'max:60'],
            'category_id' => ['sometimes', 'nullable', 'string', 'max:40'],
        ]);

        $products = Product::with(['translations', 'category.translations', 'gallery'])
            ->when($filters['category_id'] ?? null, fn ($q, $id) => $q->where('category_id', $id))
            ->orderBy('category_id')
            ->orderBy('sort')
            ->get();

        // Searched in PHP rather than SQL on purpose: the whole catalogue is a
        // few dozen rows, and matching across three translation rows per
        // product in SQL costs a join and a LIKE per locale to answer a
        // question the collection answers exactly.
        if ($search = trim((string) ($filters['search'] ?? ''))) {
            $needle = mb_strtolower($search);
            $products = $products->filter(function (Product $p) use ($needle) {
                $haystack = mb_strtolower($p->id.' '.implode(' ', $p->translationMap('name')));

                return str_contains($haystack, $needle);
            });
        }

        return response()->json([
            'data' => $products->map(fn (Product $p) => $this->shape($p))->values(),
        ]);
    }

    /**
     * Add a product.
     *
     * The id is a slug the shopkeeper chooses and can never change afterwards:
     * it is the key on every order line ever written, and it is how the
     * website and the app find the picture in their own bundles. So it is
     * validated hard here and nowhere else accepts it.
     */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'id' => [
                'required', 'string', 'min:3', 'max:60',
                // Lower case, digits and single hyphens. Anything else ends up
                // in a URL, a filename and a JSON key.
                'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/',
                ValidationRule::unique('products', 'id'),
            ],
            'category_id' => ['required', 'string', ValidationRule::exists('categories', 'id')],
            'price_minor' => ['required', 'integer', 'min:1', 'max:10000000'],
            'unit_kind' => ['required', ValidationRule::in([Product::UNIT_KG, Product::UNIT_PIECE])],
            'unit_qty' => ['sometimes', 'numeric', 'min:0.001', 'max:9999'],
            'is_popular' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
            'in_stock' => ['sometimes', 'boolean'],

            // Azerbaijani is the source of truth, so that one is required and
            // the other two are not: a product with no name in any language is
            // unsellable, and one named only in Azerbaijani is merely
            // untranslated.
            'translations' => ['required', 'array'],
            'translations.az.name' => ['required', 'string', 'max:120'],
            'translations.*.name' => ['sometimes', 'nullable', 'string', 'max:120'],
            'translations.*.description' => ['sometimes', 'nullable', 'string', 'max:600'],
            'translations.*.unit_label' => ['sometimes', 'nullable', 'string', 'max:40'],
            ...self::seoRules(),
        ]);

        $product = DB::transaction(function () use ($data) {
            $product = Product::create([
                'id' => $data['id'],
                'category_id' => $data['category_id'],
                'price_minor' => $data['price_minor'],
                'currency' => config('freshness.currency'),
                'unit_kind' => $data['unit_kind'],
                'unit_qty' => $data['unit_qty'] ?? 1,
                'is_popular' => $data['is_popular'] ?? false,
                'is_active' => $data['is_active'] ?? true,
                'in_stock' => $data['in_stock'] ?? true,
                'brand' => $data['brand'] ?? null,
                'gtin' => $data['gtin'] ?? null,
                // No bundled picture exists for something created today, so
                // this stays null and the photograph comes from an upload.
                'image_path' => null,
                'sort' => (int) Product::where('category_id', $data['category_id'])->max('sort') + 1,
            ]);

            foreach ($data['translations'] as $locale => $fields) {
                if (! in_array($locale, self::LOCALES, true) || blank($fields['name'] ?? null)) {
                    continue;
                }

                ProductTranslation::create([
                    'product_id' => $product->id,
                    'locale' => $locale,
                    'name' => $fields['name'],
                    'description' => $fields['description'] ?? null,
                    'unit_label' => $fields['unit_label'] ?? null,
                    'long_description' => $fields['long_description'] ?? null,
                ]);
            }

            // Its page on the website, now that it has a name to make one from.
            $product->assignSlug();

            return $product;
        });

        Audit::record($request->user(), 'product.create', 'product', $product->id, [
            'price_minor' => ['from' => null, 'to' => $product->price_minor],
            'name' => ['from' => null, 'to' => $data['translations']['az']['name']],
        ]);

        return response()->json(
            $this->shape($product->fresh(['translations', 'category.translations', 'gallery'])),
            201,
        );
    }

    /**
     * Attach a photograph, or replace the one that is there.
     *
     * Nothing the client sent is stored: the file is decoded and re-encoded
     * (see StoredImage), so what lands on disk is bytes this server wrote.
     */
    public function photo(Request $request, string $id): JsonResponse
    {
        $request->validate([
            // Two checks that look alike and are not. `image` and `mimes` ask
            // what the bytes are; `max` is in kilobytes and is the only thing
            // standing between the shop and a full disk.
            'photo' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'max:8192'],
        ], [
            // The panel is in Azerbaijani and so is the person using it. A
            // framework default in English is the one string that would give
            // that away, and it appears exactly when somebody has made a
            // mistake and needs to understand what it was.
            'photo.required' => 'Şəkil seçilməyib.',
            'photo.image' => 'Bu fayl şəkil deyil. JPEG, PNG və ya WebP seçin.',
            'photo.mimes' => 'Yalnız JPEG, PNG və ya WebP qəbul olunur.',
            'photo.max' => 'Şəkil 8 MB-dan böyük olmamalıdır.',
        ]);

        $product = Product::with(['translations', 'category.translations', 'gallery'])->findOrFail($id);
        $was = $product->image_file;

        try {
            $stored = StoredImage::store($request->file('photo'), 'products');
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['photo' => $e->getMessage()]);
        }

        $product->forceFill([
            'image_file' => $stored,
            'image_uploaded_at' => now(),
        ])->save();

        // Only after the new one is safely written, so a failed upload leaves
        // the old photograph in place rather than none at all.
        StoredImage::forget($was);

        Audit::record($request->user(), 'product.photo', 'product', $product->id, [
            'image_file' => ['from' => $was, 'to' => $stored],
        ]);

        return response()->json($this->shape($product->fresh(['translations', 'category.translations', 'gallery'])));
    }

    /** Take the photograph off; the bundled picture, if any, comes back. */
    public function removePhoto(Request $request, string $id): JsonResponse
    {
        $product = Product::with(['translations', 'category.translations', 'gallery'])->findOrFail($id);
        $was = $product->image_file;

        if ($was === null) {
            return response()->json($this->shape($product));
        }

        $product->forceFill(['image_file' => null, 'image_uploaded_at' => null])->save();
        StoredImage::forget($was);

        Audit::record($request->user(), 'product.photo.remove', 'product', $product->id, [
            'image_file' => ['from' => $was, 'to' => null],
        ]);

        return response()->json($this->shape($product->fresh(['translations', 'category.translations', 'gallery'])));
    }

    /** How many extra photographs one product may carry. */
    private const GALLERY_MAX = 8;

    /**
     * Add one more photograph to a product's gallery.
     *
     * Same rules as the main photograph: decoded and re-encoded, never stored
     * as it arrived.
     */
    public function addGalleryPhoto(Request $request, string $id): JsonResponse
    {
        $request->validate([
            'photo' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'max:8192'],
        ], [
            'photo.required' => 'Şəkil seçilməyib.',
            'photo.image' => 'Bu fayl şəkil deyil. JPEG, PNG və ya WebP seçin.',
            'photo.mimes' => 'Yalnız JPEG, PNG və ya WebP qəbul olunur.',
            'photo.max' => 'Şəkil 8 MB-dan böyük olmamalıdır.',
        ]);

        $product = Product::with(['translations', 'category.translations', 'gallery'])->findOrFail($id);

        if ($product->gallery->count() >= self::GALLERY_MAX) {
            throw ValidationException::withMessages([
                'photo' => 'Bir məhsula ən çox '.self::GALLERY_MAX.' əlavə şəkil qoymaq olar.',
            ]);
        }

        try {
            $stored = StoredImage::store($request->file('photo'), 'products');
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['photo' => $e->getMessage()]);
        }

        $image = new ProductImage();
        $image->product_id = $product->id;
        $image->file = $stored;
        $image->sort = (int) $product->gallery->max('sort') + 1;
        $image->save();

        Audit::record($request->user(), 'product.gallery.add', 'product', $product->id, [
            'gallery' => ['from' => $product->gallery->count(), 'to' => $product->gallery->count() + 1],
        ]);

        return response()->json($this->shape($product->fresh(['translations', 'category.translations', 'gallery'])), 201);
    }

    public function removeGalleryPhoto(Request $request, string $id, int $imageId): JsonResponse
    {
        $image = ProductImage::where('product_id', $id)->findOrFail($imageId);
        $file = $image->file;
        $image->delete();
        StoredImage::forget($file);

        Audit::record($request->user(), 'product.gallery.remove', 'product', $id, [
            'file' => ['from' => $file, 'to' => null],
        ]);

        $product = Product::with(['translations', 'category.translations', 'gallery'])->findOrFail($id);

        return response()->json($this->shape($product));
    }

    /**
     * Delete a product for good.
     *
     * Past orders keep their own copy of the name and price, so they stay
     * readable. A set that contained it loses that line; a set left with
     * nothing is switched off rather than left empty.
     */
    public function destroy(Request $request, string $id): JsonResponse
    {
        $product = Product::with(['translations', 'gallery'])->findOrFail($id);
        $name = $product->nameIn('az');

        $files = $product->gallery->pluck('file')->push($product->image_file)->filter()->all();

        DB::transaction(function () use ($product) {
            // Its address (and any older ones) keeps leading somewhere: on to
            // its category, with a 301, instead of a 404 that loses what
            // Google has ranked. Written before the row goes.
            if (filled($product->slug)) {
                DB::table('product_slug_redirects')->where('old_slug', $product->slug)->delete();
                DB::table('product_slug_redirects')->insert([
                    'old_slug' => $product->slug, 'product_id' => $product->id, 'category_id' => $product->category_id,
                    'created_at' => now(), 'updated_at' => now(),
                ]);
            }
            DB::table('product_slug_redirects')->where('product_id', $product->id)->update(['category_id' => $product->category_id]);

            $setIds = BundleItem::where('product_id', $product->id)->pluck('bundle_id')->unique();

            BundleItem::where('product_id', $product->id)->delete();
            foreach ($setIds as $setId) {
                if (! BundleItem::where('bundle_id', $setId)->exists()) {
                    \App\Models\Bundle::whereKey($setId)->update(['is_active' => false]);
                }
            }

            ProductImage::where('product_id', $product->id)->delete();
            ProductTranslation::where('product_id', $product->id)->delete();
            $product->delete();
        });

        foreach ($files as $file) {
            StoredImage::forget($file);
        }

        Audit::record($request->user(), 'product.delete', 'product', $id, [
            'name' => ['from' => $name, 'to' => null],
        ]);

        return response()->json(['status' => 'ok']);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            // An upper bound, because a typo in this box is a real risk and
            // 100,000 AZN is not a price anyone means to type.
            'price_minor' => ['sometimes', 'integer', 'min:1', 'max:10000000'],
            'in_stock' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
            'is_popular' => ['sometimes', 'boolean'],
            'sort' => ['sometimes', 'integer', 'min:0', 'max:9999'],
            'category_id' => ['sometimes', 'string', Rule::exists('categories', 'id')],
            'unit_kind' => ['sometimes', Rule::in([Product::UNIT_KG, Product::UNIT_PIECE])],
            'unit_qty' => ['sometimes', 'numeric', 'min:0.001', 'max:9999'],
            // A sale: a percentage to two decimals (16.4) or an amount off in
            // qəpik, and which of the two the website shows. No kind, no sale.
            ...self::discountRules(),
            // Its address on the website, /mehsul/{slug}. Set once from the
            // name; changing it here moves the page, so the old link stops
            // working — the panel says as much next to the box.
            'slug' => [
                'sometimes', 'string', 'min:3', 'max:'.Slug::MAX,
                'regex:'.Slug::PATTERN,
                Rule::unique('products', 'slug')->ignore($id, 'id'),
            ],
            // The product's code. Same shape as when it was created.
            'new_id' => [
                'sometimes', 'string', 'min:3', 'max:60',
                'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/',
                Rule::unique('products', 'id')->ignore($id, 'id'),
            ],

            'translations' => ['sometimes', 'array'],
            'translations.*.name' => ['sometimes', 'nullable', 'string', 'max:120'],
            'translations.*.description' => ['sometimes', 'nullable', 'string', 'max:600'],
            'translations.*.unit_label' => ['sometimes', 'nullable', 'string', 'max:40'],
            ...self::seoRules(),
        ]);

        $product = Product::with(['translations', 'gallery'])->findOrFail($id);
        $renamed = null;

        $changes = DB::transaction(function () use ($product, &$data, &$renamed) {
            if (isset($data['new_id']) && $data['new_id'] !== $product->id) {
                $renamed = ['from' => $product->id, 'to' => $data['new_id']];
                $product = $this->rename($product, $data['new_id']);
            }

            // A new address keeps the old one working as a redirect.
            if (isset($data['slug']) && $data['slug'] !== $product->slug) {
                $product->moveSlug($data['slug']);
            }
            $product->fill(collect($data)->except(['translations', 'new_id', 'slug'])->all());
            self::checkDiscount($product);
            $changes = Audit::diff($product, self::AUDITED);
            $product->save();

            foreach ($data['translations'] ?? [] as $locale => $fields) {
                if (! in_array($locale, self::LOCALES, true)) {
                    continue;
                }

                $row = ProductTranslation::firstOrNew([
                    'product_id' => $product->id,
                    'locale' => $locale,
                ]);
                $row->fill(array_filter(
                    $fields,
                    fn ($v, $k) => in_array($k, ['name', 'description', 'unit_label', 'long_description'], true),
                    ARRAY_FILTER_USE_BOTH,
                ));

                // A product with no name in any language is unsellable, so an
                // empty name is treated as "leave it alone" rather than obeyed.
                if (blank($row->name)) {
                    $row->name = $product->nameIn($locale);
                }

                if ($row->isDirty()) {
                    // Each field that moved, under its own name: a unit label
                    // changed from "1 kg" to "100 g" changes what the price
                    // means, and must not be logged as a change of name.
                    foreach (['name', 'description', 'unit_label', 'long_description'] as $field) {
                        if ($row->isDirty($field)) {
                            $changes["{$field}:{$locale}"] = ['from' => $row->getOriginal($field), 'to' => $row->{$field}];
                        }
                    }
                    $row->save();
                }
            }

            return $changes;
        });

        if ($renamed !== null) {
            $changes['id'] = $renamed;
            $product = Product::findOrFail($renamed['to']);
        }

        if ($changes !== []) {
            Audit::record($request->user(), 'product.update', 'product', $product->id, $changes);
        }

        return response()->json($this->shape($product->fresh(['translations', 'category.translations', 'gallery'])));
    }

    /**
     * Give a product a new code.
     *
     * The code is the primary key and the foreign key on its translations,
     * photographs, set lines and past order lines, none of which cascade on
     * update. So the row is copied under the new code, everything that points
     * at the old one is moved across, and only then is the old row removed —
     * past orders keep pointing at the product instead of being orphaned.
     */
    private function rename(Product $product, string $to): Product
    {
        $from = $product->id;

        $slug = $product->slug;

        $copy = $product->replicate();
        $copy->id = $to;
        // The slug is unique, and the old row still holds it until it is
        // deleted below; the page keeps its address across the rename.
        $copy->slug = null;
        $copy->created_at = $product->created_at;
        $copy->save();

        foreach (['product_translations', 'product_images', 'bundle_items', 'order_items'] as $table) {
            DB::table($table)->where('product_id', $from)->update(['product_id' => $to]);
        }
        DB::table('collection_items')->where('item_type', 'product')->where('item_id', $from)->update(['item_id' => $to]);
        DB::table('product_slug_redirects')->where('product_id', $from)->update(['product_id' => $to]);

        Product::whereKey($from)->delete();
        Product::whereKey($to)->update(['slug' => $slug]);
        \App\Support\CatalogueCache::flush();

        return Product::with(['translations', 'gallery'])->findOrFail($to);
    }

    /**
     * Put the products of one category in the order the shopkeeper chose.
     *
     * The whole list is sent, so the numbers are rewritten 1..n in one go and
     * can never end up duplicated or with gaps that two moves would grow.
     */
    public function reorder(Request $request): JsonResponse
    {
        $data = $request->validate([
            'category_id' => ['required', 'string', Rule::exists('categories', 'id')],
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['string', 'distinct', 'max:60'],
        ]);

        $rows = Product::where('category_id', $data['category_id'])->get()->keyBy('id');

        // Anything not named keeps its place after the named ones.
        $ordered = collect($data['ids'])->filter(fn ($id) => $rows->has($id))->values();
        $rest = $rows->keys()->diff($ordered)->values();

        DB::transaction(function () use ($ordered, $rest, $rows) {
            $ordered->concat($rest)->each(function ($id, $i) use ($rows) {
                $product = $rows[$id];
                if ($product->sort !== $i + 1) {
                    $product->forceFill(['sort' => $i + 1])->save();
                }
            });
        });

        Audit::record($request->user(), 'product.reorder', 'category', $data['category_id'], [
            'order' => ['from' => null, 'to' => $ordered->all()],
        ]);

        return response()->json(['status' => 'ok']);
    }

    /**
     * Take a shelf in or out in one go.
     *
     * The morning job is "the mussels and the langoustine did not arrive", and
     * doing that one PATCH at a time is how half of it gets forgotten.
     */
    public function stock(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'],
            'ids.*' => ['string', 'max:60'],
            'in_stock' => ['required', 'boolean'],
        ]);

        $products = Product::whereIn('id', $data['ids'])->get();

        $touched = $products
            ->filter(fn (Product $p) => $p->in_stock !== $data['in_stock'])
            ->each(fn (Product $p) => $p->forceFill(['in_stock' => $data['in_stock']])->save())
            ->pluck('id')
            ->all();

        if ($touched !== []) {
            Audit::record($request->user(), 'product.stock', 'product', null, [
                'in_stock' => ['from' => ! $data['in_stock'], 'to' => $data['in_stock']],
                'ids' => ['from' => null, 'to' => $touched],
            ]);
        }

        return response()->json(['updated' => $touched]);
    }

    /** @return array<string, mixed> */
    private function shape(Product $p): array
    {
        return [
            'id' => $p->id,
            'slug' => $p->slug,
            'category_id' => $p->category_id,
            'category' => $p->category?->translationMap('name'),
            'price_minor' => $p->price_minor,
            'sale_price_minor' => $p->salePriceMinor(),
            'discount_kind' => $p->discount_kind,
            'discount_percent' => (float) $p->discount_percent,
            'discount_minor' => (int) $p->discount_minor,
            'discount_show' => $p->discount_show ?? 'percent',
            'currency' => $p->currency,
            'unit_kind' => $p->unit_kind,
            'unit_qty' => (float) $p->unit_qty,
            'is_weight_based' => $p->isWeightBased(),
            'is_popular' => $p->is_popular,
            'is_active' => $p->is_active,
            'in_stock' => $p->in_stock,
            'image' => $p->image_path,
            'image_url' => $p->imageUrl(),
            'thumb_url' => $p->thumbUrl(),
            'has_upload' => $p->image_file !== null,
            'gallery' => $p->galleryPayload(),
            'sort' => $p->sort,
            'name' => $p->translationMap('name'),
            'description' => $p->translationMap('description'),
            'unit_label' => $p->translationMap('unit_label'),
            'long_description' => $p->translationMap('long_description'),
            'brand' => $p->brand,
            'gtin' => $p->gtin,
        ];
    }

    /** The product's page beyond its card: long text, brand, barcode. */
    private static function seoRules(): array
    {
        return [
            // 300–800 characters is the aim (what it is, origin, taste, how to
            // serve, storage, pack size, ordering); room is left for more.
            'translations.*.long_description' => ['sometimes', 'nullable', 'string', 'max:3000'],
            // Empty for the shop's own goods: the website then names Freshness.
            'brand' => ['sometimes', 'nullable', 'string', 'max:80'],
            // EAN-8, UPC-A, EAN-13 or GTIN-14, digits only.
            'gtin' => ['sometimes', 'nullable', 'regex:/^(\d{8}|\d{12,14})$/'],
        ];
    }

    /** The rules for a discount, shared with the sets. */
    public static function discountRules(): array
    {
        return [
            'discount_kind' => ['sometimes', 'nullable', Rule::in([Discount::PERCENT, Discount::AMOUNT])],
            'discount_percent' => ['sometimes', 'numeric', 'decimal:0,2', 'min:0', 'max:90'],
            'discount_minor' => ['sometimes', 'integer', 'min:0', 'max:10000000'],
            'discount_show' => ['sometimes', Rule::in([Discount::PERCENT, Discount::AMOUNT])],
        ];
    }

    /**
     * A sale that takes something off and leaves something to pay. Checked
     * against the price as it will be saved, since either may have changed.
     */
    private static function checkDiscount(Product $product): void
    {
        $price = (int) $product->price_minor;

        $error = match ($product->discount_kind) {
            Discount::PERCENT => (float) $product->discount_percent > 0 ? null
                : 'Endirim faizi 0-dan böyük olmalıdır.',
            Discount::AMOUNT => ($product->discount_minor > 0 && $product->discount_minor < $price) ? null
                : 'Endirim məbləği 0-dan böyük və qiymətdən az olmalıdır.',
            default => null,
        };

        if ($error !== null) {
            throw ValidationException::withMessages(['discount' => $error]);
        }

        if ($product->discount_kind === null) {
            // No sale: nothing left behind to come back by surprise.
            $product->discount_percent = 0;
            $product->discount_minor = 0;
        }
    }
}
