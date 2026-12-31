<?php

namespace App\Console\Commands;

use App\DaySummary;
use App\PlatformOptions;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('summary:send')]
#[Description('Mail shop owners the account of the day')]
class SendDaySummaries extends Command
{
    public function handle(): int
    {
        // Shown on the settings page, so that the platform owner can see the server's timer is working.
        PlatformOptions::markSummaryRun();
        $this->info('Sent the day to '.DaySummary::send().' shops.');

        return self::SUCCESS;
    }
}
