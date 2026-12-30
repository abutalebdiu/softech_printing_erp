<?php

use App\StandardPlans;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /** The platform now sells two packages only, Trial and Premium (see App\StandardPlans). */
    public function up(): void
    {
        // A test builds the plans it needs on an empty table; one that wants these two calls publish() itself.
        if (app()->runningUnitTests()) {
            return;
        }

        StandardPlans::publish();
    }

    /** Which plans were on sale before is not recorded, so they are not put back. */
    public function down(): void {}
};
