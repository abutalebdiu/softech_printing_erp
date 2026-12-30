<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** An encrypted mail password or SMS key is longer than the 191 characters a setting could hold. */
    public function up(): void
    {
        Schema::table('platform_settings', function (Blueprint $table): void {
            $table->text('value')->change();
        });
    }

    public function down(): void
    {
        DB::table('platform_settings')->where('name', 'like', 'mail.%')->orWhere('name', 'like', 'sms.%')->delete();
        Schema::table('platform_settings', function (Blueprint $table): void {
            $table->string('value', 191)->change();
        });
    }
};
