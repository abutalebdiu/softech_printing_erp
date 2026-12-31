<?php

namespace App\Console\Commands;

use App\PlanReminders;
use App\PlatformOptions;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('plans:remind')]
#[Description('Remind shop owners whose plan is about to end')]
class RemindEndingPlans extends Command
{
    public function handle(): int
    {
        // Shown on the settings page, so that the platform owner can see the server's timer is working.
        PlatformOptions::markReminderRun();
        $this->info('Reminded '.PlanReminders::send().' shops.');

        return self::SUCCESS;
    }
}
