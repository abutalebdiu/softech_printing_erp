<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ServiceJobs
{
    public const FLOW = [
        'received' => ['processing', 'cancelled'],
        'processing' => ['ready', 'cancelled'],
        'ready' => ['delivered', 'cancelled'],
        'delivered' => [],
        'cancelled' => [],
    ];

    public const PRIORITIES = ['normal', 'urgent'];

    /** New jobs are numbered JOB-1001, JOB-1002 and so on, counting separately for each shop. The look of the number is set only here. */
    public const NUMBER_PREFIX = 'JOB-';

    public const FIRST_NUMBER = 1001;

    public static function query(object $workspace): Builder
    {
        return DB::table('service_jobs')->where('service_jobs.tenant_id', $workspace->tenant_id)
            ->where('service_jobs.branch_id', $workspace->branch_id);
    }

    public static function catalog(object $workspace): Builder
    {
        return DB::table('services')->join('service_categories', function (JoinClause $join): void {
            $join->on('service_categories.id', '=', 'services.category_id')
                ->on('service_categories.tenant_id', '=', 'services.tenant_id');
        })->where('services.tenant_id', $workspace->tenant_id)
            ->where('services.active', true)->whereNull('services.archived_at')
            ->where('service_categories.active', true)->whereNull('service_categories.archived_at');
    }

    public static function canManage(User $actor, int $tenant): bool
    {
        return TenantRoles::assignments($tenant, $actor->getMorphClass())->where('model_has_roles.model_id', $actor->getKey())
            ->whereIn('roles.name', [TenantRoles::OWNER, 'manager'])->exists();
    }

    /** @param array{branch_id: int, submission: string, customer_id?: ?int, priority: string, due_at?: ?string, notes?: ?string, items: list<array{service_id: int, quantity: string, quoted_price: string}>} $input */
    public static function create(object $workspace, int $actor, array $input): int
    {
        if ((int) $input['branch_id'] !== (int) $workspace->branch_id) {
            throw ValidationException::withMessages(['branch_id' => __('jobs.branch_changed')]);
        }
        $reference = hash_hmac('sha256', $workspace->tenant_id.':'.$workspace->branch_id.':'.$actor.':'.$input['submission'], (string) config('app.key'));

        return DB::transaction(function () use ($workspace, $actor, $input, $reference): int {
            DB::table('branches')->where('tenant_id', $workspace->tenant_id)->where('id', $workspace->branch_id)
                ->where('status', 'active')->whereNull('archived_at')->lockForUpdate()->firstOrFail();
            $existing = self::query($workspace)->where('public_ref', $reference)->value('id');
            if ($existing !== null) {
                return (int) $existing;
            }

            $customer = $input['customer_id'] ?? null;
            if ($customer !== null && CustomerProfiles::query($workspace)->where('id', $customer)->whereNull('archived_at')->lockForUpdate()->first(['id']) === null) {
                throw ValidationException::withMessages(['customer_id' => __('jobs.customer_unavailable')]);
            }
            $services = self::catalog($workspace)->whereIn('services.id', array_column($input['items'], 'service_id'))
                ->orderBy('services.id')->lockForUpdate()->get(['services.id', 'services.name_bn', 'services.name_en', 'services.unit', 'services.base_price'])->keyBy('id');
            $now = now();
            $rows = [];
            foreach ($input['items'] as $index => $line) {
                $service = $services->get($line['service_id']);
                $field = 'items.'.$index.'.service_id';
                if ($service === null) {
                    throw ValidationException::withMessages([$field => __('jobs.service_unavailable')]);
                }
                if (ServiceFields::fractionNotAllowed($service->unit, (string) $line['quantity'])) {
                    throw ValidationException::withMessages(['items.'.$index.'.quantity' => __('jobs.whole_quantity')]);
                }
                $price = Money::decimal((string) $service->base_price);
                if ($price !== Money::decimal($line['quoted_price'])) {
                    throw ValidationException::withMessages([$field => __('jobs.price_changed')]);
                }
                $rows[] = [
                    'tenant_id' => $workspace->tenant_id, 'service_id' => $service->id,
                    'description_snapshot' => $service->name_bn,
                    'quantity' => (string) BigDecimal::of($line['quantity'])->toScale(3),
                    'unit_price' => $price, 'tax_rate' => '0.000', 'discount' => '0.00',
                    'options' => json_encode(['name_en' => $service->name_en, 'unit' => $service->unit], JSON_THROW_ON_ERROR),
                    'created_at' => $now, 'updated_at' => $now,
                ];
            }

            $deadline = isset($input['due_at']) ? CarbonImmutable::createFromFormat('!Y-m-d\TH:i', $input['due_at'], 'Asia/Dhaka')->utc() : null;
            $id = DB::table('service_jobs')->insertGetId([
                'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id, 'customer_id' => $customer,
                'job_no' => self::nextNumber((int) $workspace->tenant_id), 'public_ref' => $reference,
                'source' => 'counter', 'status' => 'received', 'priority' => $input['priority'],
                'notes' => $input['notes'] ?? null, 'due_at' => $deadline,
                'created_at' => $now, 'updated_at' => $now,
            ]);
            DB::table('job_items')->insert(array_map(fn (array $row): array => [...$row, 'service_job_id' => $id], $rows));
            self::record($workspace, $actor, $id, null, 'received', null);

            return $id;
        }, 3);
    }

    /** @param bool $confirmedUnpaid the person has seen that the work is not billed or not fully paid, and hands it over anyway */
    public static function transition(object $workspace, User $actor, int $id, string $target, int $version, ?string $note, bool $confirmedUnpaid = false): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $target, $version, $note, $confirmedUnpaid): void {
            $query = self::query($workspace)->where('service_jobs.id', $id);
            $job = (clone $query)->lockForUpdate()->firstOrFail();
            if ($target === 'cancelled') {
                abort_unless(self::canManage($actor, $workspace->tenant_id), 403);
            }
            if ($job->status === $target) {
                return;
            }
            if ((int) $job->version !== $version) {
                throw ValidationException::withMessages(['status' => __('jobs.status_changed')]);
            }
            if (! in_array($target, self::FLOW[$job->status], true)) {
                throw ValidationException::withMessages(['status' => __('jobs.status_invalid')]);
            }
            if ($target === 'cancelled' && SalesInvoices::forJob($workspace, $id) !== null) {
                throw ValidationException::withMessages(['status' => __('sales_invoices.invoiced_job')]);
            }
            $unpaid = [];
            if ($target === 'delivered') {
                $billing = JobBilling::states($workspace, [$id])[$id] ?? null;
                if ($billing !== null && $billing['state'] !== JobBilling::PAID) {
                    if (! $confirmedUnpaid) {
                        throw ValidationException::withMessages(['status' => __('jobs.delivery_unpaid.'.$billing['state'])]);
                    }
                    $unpaid = ['unpaid' => $billing['state'], 'amount' => $billing['amount']];
                }
            }
            $query->update([
                'status' => $target, 'version' => $version + 1,
                'completed_at' => $target === 'delivered' ? now() : null,
                'updated_at' => now(),
            ]);
            self::record($workspace, $actor->getKey(), $id, $job->status, $target, $note, $unpaid);
        }, 3);
    }

    /**
     * The shop's next short job number. The shop's counter row is locked until the surrounding transaction ends, so
     * the number is given out once; if the job is not saved, the counter goes back with it.
     */
    private static function nextNumber(int $tenant): string
    {
        $counter = fn (): mixed => DB::table('service_job_sequences')->where('tenant_id', $tenant)->lockForUpdate()->value('last_serial');
        $last = $counter();
        if ($last === null) {
            DB::table('service_job_sequences')->insertOrIgnore(['tenant_id' => $tenant, 'last_serial' => self::FIRST_NUMBER - 1]);
            $last = $counter();
        }
        $next = (int) $last + 1;
        DB::table('service_job_sequences')->where('tenant_id', $tenant)->update(['last_serial' => $next]);

        return self::NUMBER_PREFIX.$next;
    }

    public static function amount(string $price, string $quantity): BigDecimal
    {
        return BigDecimal::of($price)->multipliedBy($quantity)->toScale(2, RoundingMode::HalfUp);
    }

    /** @param array<string, string> $details more to keep in the audit record */
    private static function record(object $workspace, int $actor, int $id, ?string $from, string $to, ?string $note, array $details = []): void
    {
        DB::table('job_status_logs')->insert([
            'tenant_id' => $workspace->tenant_id, 'service_job_id' => $id, 'actor_user_id' => $actor,
            'from_status' => $from, 'to_status' => $to, 'note' => $note, 'created_at' => now(),
        ]);
        AuditLog::append($from === null ? 'job.created' : 'job.status_changed', 'service_job', $id, $workspace->tenant_id, $actor, [
            'branch_id' => $workspace->branch_id, 'from' => $from, 'to' => $to, ...$details,
        ]);
    }
}
