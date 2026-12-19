<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The "Yağlar" category had its English and Russian names swapped in the
 * panel: an English-speaking customer saw "Масла" and a Russian-speaking one
 * "Oils". Swapped back only while the values are still the swapped ones, so
 * an edit made since is left alone.
 */
return new class extends Migration
{
    public function up(): void
    {
        $en = DB::table('category_translations')->where('locale', 'en')->where('name', 'Масла');
        $ru = DB::table('category_translations')->where('locale', 'ru')->where('name', 'Oils');
        $ids = (clone $en)->pluck('category_id')->intersect((clone $ru)->pluck('category_id'));
        foreach ($ids as $id) {
            DB::table('category_translations')->where('category_id', $id)->where('locale', 'en')->update(['name' => 'Oils', 'updated_at' => now()]);
            DB::table('category_translations')->where('category_id', $id)->where('locale', 'ru')->update(['name' => 'Масла', 'updated_at' => now()]);
        }
        \App\Support\CatalogueCache::flush();
    }

    public function down(): void
    {
    }
};
