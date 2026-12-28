<?php

namespace App\Console\Commands;

use App\FileTransfers;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Throwable;

#[Signature('transfers:prune')]
#[Description('Remove expired QR transfer files and links')]
class PruneFileTransfers extends Command
{
    public function handle(): int
    {
        $disk = Storage::disk('transfer');
        $failures = 0;
        $count = 0;
        $now = now();

        DB::table('files')->whereNotNull('upload_session_id')->where('expires_at', '<=', $now)
            ->chunkById(100, function ($files) use ($disk, &$count, &$failures): void {
                foreach ($files as $file) {
                    try {
                        if (! $disk->delete($file->storage_key)) {
                            throw new RuntimeException('Could not remove an expired transfer file.');
                        }
                        // The record of a print order outlives its file.
                        $count += DB::transaction(function () use ($file): int {
                            DB::table('print_jobs')->where('tenant_id', $file->tenant_id)->where('file_id', $file->id)->update(['file_id' => null]);

                            return DB::table('files')->where('id', $file->id)->delete();
                        });
                    } catch (Throwable $error) {
                        report($error);
                        $failures++;
                    }
                }
            });

        DB::table('upload_sessions')->where('expires_at', '<=', $now)->whereNotExists(fn (Builder $query) => $query
            ->selectRaw('1')->from('files')->whereColumn('files.tenant_id', 'upload_sessions.tenant_id')
            ->whereColumn('files.upload_session_id', 'upload_sessions.id'))
            ->chunkById(100, function ($sessions) use ($disk, &$failures): void {
                foreach ($sessions as $session) {
                    try {
                        DB::transaction(function () use ($session, $disk): void {
                            $query = DB::table('upload_sessions')->where('id', $session->id);
                            $locked = (clone $query)->lockForUpdate()->first();
                            if ($locked === null || FileTransfers::received($locked)->exists()) {
                                return;
                            }
                            if (! $disk->deleteDirectory(FileTransfers::directory($locked))) {
                                throw new RuntimeException('Could not remove an expired transfer directory.');
                            }
                            $query->delete();
                        });
                    } catch (Throwable $error) {
                        report($error);
                        $failures++;
                    }
                }
            });

        $this->info("Removed {$count} expired transfer files.");
        if ($failures > 0) {
            $this->error("{$failures} cleanup operations will be retried.");
        }

        return $failures > 0 ? self::FAILURE : self::SUCCESS;
    }
}
