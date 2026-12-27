<?php

namespace App;

use App\Models\User;
use Illuminate\Contracts\Pagination\Paginator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

/** FR-23-12. A quote keeps the question, the rate card version and the full breakdown as they were when it was saved. */
final class PrintQuotes
{
    /**
     * @param  array{size: string, gsm: int, color: string, duplex: bool, lamination: string, binding: ?string, pages: int, copies: int, urgent: bool}  $input
     * @param  int  $rateVersion  the version of the prices the person was shown
     * @param  string  $expectedTotal  the total the person was shown; a different total means the prices changed in between
     */
    public static function create(object $workspace, User $actor, array $input, string $submission, int $rateVersion, string $expectedTotal, ?string $note): int
    {
        $reference = hash_hmac('sha256', 'quote:'.$workspace->tenant_id.':'.$workspace->branch_id.':'.$actor->getKey().':'.$submission, (string) config('app.key'));

        return DB::transaction(function () use ($workspace, $actor, $input, $reference, $rateVersion, $expectedTotal, $note): int {
            PrintCostAccess::lock($workspace, $actor, false);
            $existing = DB::table('quotes')->where('tenant_id', $workspace->tenant_id)->where('public_ref', $reference)->value('id');
            if ($existing !== null) {
                return (int) $existing;
            }
            DB::table('branches')->where('tenant_id', $workspace->tenant_id)->where('id', $workspace->branch_id)
                ->where('status', 'active')->whereNull('archived_at')->lockForUpdate()->firstOrFail();

            $card = PrintRateCards::current($workspace->tenant_id);
            if ($card === null || $card['version'] !== $rateVersion) {
                throw ValidationException::withMessages(['quote' => __('print_cost.prices_changed')]);
            }
            try {
                $result = PrintCost::calculate($card['rules'], $input);
            } catch (InvalidArgumentException) {
                throw ValidationException::withMessages(['quote' => __('print_cost.prices_changed')]);
            }
            if ($result['total'] !== Money::decimal($expectedTotal)) {
                throw ValidationException::withMessages(['quote' => __('print_cost.prices_changed')]);
            }

            $now = now();
            $id = DB::table('quotes')->insertGetId([
                'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id, 'rate_card_id' => $card['id'],
                'quote_no' => 'Q-'.strtoupper(substr($reference, 0, 12)), 'version' => 1, 'state' => 'issued', 'public_ref' => $reference,
                'note' => $note, 'total' => $result['total'],
                'totals_snapshot' => json_encode(['rate_version' => $card['version'], 'input' => $input, ...$result], JSON_THROW_ON_ERROR),
                'created_by_user_id' => $actor->getKey(), 'created_at' => $now, 'updated_at' => $now,
            ]);
            AuditLog::append('quote.created', 'quote', $id, $workspace->tenant_id, $actor->getKey(), ['branch_id' => $workspace->branch_id, 'total' => $result['total']]);

            return $id;
        }, 3);
    }

    /** The newest quotes of the selected branch, 25 to a page. */
    /** The saved quotes of the selected branch, with who saved each one. */
    public static function listing(object $workspace): Builder
    {
        return DB::table('quotes')->leftJoin('users', 'users.id', '=', 'quotes.created_by_user_id')
            ->where('quotes.tenant_id', $workspace->tenant_id)->where('quotes.branch_id', $workspace->branch_id)
            ->select(['quotes.id', 'quotes.quote_no', 'quotes.note', 'quotes.total', 'quotes.totals_snapshot', 'quotes.created_at', 'users.name as author']);
    }

    public static function recent(object $workspace): Paginator
    {
        return self::listing($workspace)->orderByDesc('quotes.id')->simplePaginate(25);
    }
}
