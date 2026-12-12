<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Search-console report of 12 Dec 2026: addresses that used to be products and
 * now answer 404 lose their place in Google.
 *
 * - product_slug_redirects gains a category: where an address leads when its
 *   product is taken off sale for good or deleted (a 301 to the category).
 * - The renamed products named in the report get their old addresses back as
 *   301s to the current ones.
 *
 * Idempotent, query builder only: a host can run a migration twice, and may
 * still hold yesterday's model files.
 */
return new class extends Migration
{
    /** old address => current address. Only applied while the target exists. */
    private const MOVED = [
        'stratacella-pendiri' => 'stracciatella-pendiri',
        'dondurulmus-beygelsler' => 'dondurulmus-beygel',
        'dondurulmus-edamame' => 'edamame',
        'kere-yagi' => 'kere-yagi-yerli',
        // The plain parmesan became the Parmigiano Reggiano DOP (Zanetti).
        'parmezan-pendiri' => 'parmezan-pendiri-parmigiano-reggiano-dop-zanetti',
    ];

    public function up(): void
    {
        if (! Schema::hasTable('product_slug_redirects')) {
            return;
        }
        if (! Schema::hasColumn('product_slug_redirects', 'category_id')) {
            Schema::table('product_slug_redirects', fn (Blueprint $t) => $t->string('category_id', 60)->nullable()->index());
        }

        foreach (self::MOVED as $old => $new) {
            $target = DB::table('products')->where('slug', $new)->first();
            // A live product that holds the old address itself is not a redirect.
            if ($target === null || DB::table('products')->where('slug', $old)->exists()) {
                continue;
            }
            DB::table('product_slug_redirects')->updateOrInsert(
                ['old_slug' => $old],
                ['product_id' => $target->id, 'category_id' => null, 'created_at' => now(), 'updated_at' => now()],
            );
        }

        \App\Support\CatalogueCache::flush();
    }

    public function down(): void
    {
    }
};
