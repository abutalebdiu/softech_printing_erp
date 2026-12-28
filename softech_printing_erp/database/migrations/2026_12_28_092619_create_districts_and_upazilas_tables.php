<?php

use App\BdLocations;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Districts and their upazilas/thanas with fixed ids from resources/data/bd-locations.json, and accounts that
     * point at them in place of the names they held before.
     */
    public function up(): void
    {
        Schema::create('districts', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->unsignedSmallInteger('id')->primary();
            $table->string('name_en', 60)->unique();
            $table->string('name_bn', 60);
        });
        Schema::create('upazilas', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->unsignedSmallInteger('id')->primary();
            $table->unsignedSmallInteger('district_id');
            $table->string('name_en', 60);
            $table->string('name_bn', 60);
            $table->unique(['district_id', 'name_en']);
            $table->foreign('district_id')->references('id')->on('districts')->restrictOnDelete();
        });

        foreach (BdLocations::all() as $district) {
            DB::table('districts')->insert(['id' => $district['id'], 'name_en' => $district['en'], 'name_bn' => $district['bn']]);
            DB::table('upazilas')->insert(array_map(fn (array $area): array => [
                'id' => $area['id'], 'district_id' => $district['id'], 'name_en' => $area['en'], 'name_bn' => $area['bn'],
            ], $district['areas']));
        }

        Schema::table('users', function (Blueprint $table): void {
            $table->unsignedSmallInteger('district_id')->nullable();
            $table->unsignedSmallInteger('upazila_id')->nullable();
            $table->foreign('district_id')->references('id')->on('districts')->restrictOnDelete();
            $table->foreign('upazila_id')->references('id')->on('upazilas')->restrictOnDelete();
        });

        foreach (DB::table('users')->whereNotNull('district')->get(['id', 'district', 'upazila']) as $user) {
            $districtId = DB::table('districts')->where('name_en', $user->district)->value('id');
            DB::table('users')->where('id', $user->id)->update([
                'district_id' => $districtId,
                'upazila_id' => DB::table('upazilas')->where('district_id', $districtId)->where('name_en', $user->upazila)->value('id'),
            ]);
        }

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['district', 'upazila']);
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->string('district', 60)->nullable();
            $table->string('upazila', 60)->nullable();
        });

        foreach (DB::table('users')->whereNotNull('district_id')->get(['id', 'district_id', 'upazila_id']) as $user) {
            DB::table('users')->where('id', $user->id)->update([
                'district' => DB::table('districts')->where('id', $user->district_id)->value('name_en'),
                'upazila' => DB::table('upazilas')->where('id', $user->upazila_id)->value('name_en'),
            ]);
        }

        Schema::table('users', function (Blueprint $table): void {
            $table->dropForeign(['district_id']);
            $table->dropForeign(['upazila_id']);
            $table->dropColumn(['district_id', 'upazila_id']);
        });
        Schema::dropIfExists('upazilas');
        Schema::dropIfExists('districts');
    }
};
