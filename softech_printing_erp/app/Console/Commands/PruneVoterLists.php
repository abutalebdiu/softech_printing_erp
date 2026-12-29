<?php

namespace App\Console\Commands;

use App\VoterRecords;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

#[Signature('voter-slips:prune')]
#[Description('Delete the voter lists that may no longer be kept')]
class PruneVoterLists extends Command
{
    public function handle(): int
    {
        $count = 0;
        $failures = 0;
        foreach (DB::table('voter_lists')->distinct()->pluck('tenant_id') as $tenantId) {
            try {
                $count += VoterRecords::prune((int) $tenantId);
            } catch (Throwable $error) {
                report($error);
                $failures++;
            }
        }

        $this->info("Deleted {$count} voter lists.");
        if ($failures > 0) {
            $this->error("{$failures} shops will be retried.");
        }

        return $failures > 0 ? self::FAILURE : self::SUCCESS;
    }
}
