<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Illuminate\Support\Facades\DB;

/**
 * "Send on WhatsApp": a link that opens WhatsApp at the customer's number with a message already written. Nothing is
 * sent from here; the person who presses it reads the message and sends it. There is no link for someone who may not
 * see the customer's phone number, or for a customer who has refused messages about their work.
 */
final class WhatsAppLink
{
    /** A number in Bangladesh has to be a mobile; numbers from abroad are taken as they are written. */
    private const LOCAL_LANDLINE = '/\A\+880(?!1[0-9]{9}\z)/';

    /** @param array{received: string, due: string} $balance what has been taken on a posted bill and what is left */
    public static function bill(object $workspace, User $actor, ?int $customer, string $number, string $total, array $balance): ?string
    {
        $to = self::recipient($workspace, $actor, $customer);
        if ($to === null) {
            return null;
        }

        return self::link($workspace, $to, BigDecimal::of($balance['due'])->isPositive() ? 'bill_due' : 'bill_paid', [
            'number' => $number, 'total' => self::money($total), 'due' => self::money($balance['due']),
        ]);
    }

    /**
     * Adds `whatsappUrl` to each row of the dues report.
     *
     * @param  list<array{id: int|null, due: string, invoices: list<array<string, mixed>>}>  $rows
     * @return list<array<string, mixed>>
     */
    public static function dues(object $workspace, User $actor, array $rows): array
    {
        $recipients = self::recipients($workspace, $actor, array_column($rows, 'id'));

        return array_map(fn (array $row): array => [...$row, 'whatsappUrl' => isset($row['id'], $recipients[$row['id']])
            ? self::link($workspace, $recipients[$row['id']], 'dues', [
                'count' => PublicSite::digits((string) count($row['invoices']), app()->getLocale()), 'due' => self::money($row['due']),
            ]) : null], $rows);
    }

    /** @param array{state: string, amount: string}|null $payment what JobBilling says is still to be collected */
    public static function jobReady(object $workspace, User $actor, ?int $customer, string $number, ?array $payment): ?string
    {
        $to = self::recipient($workspace, $actor, $customer);
        if ($to === null) {
            return null;
        }
        $message = match ($payment['state'] ?? null) {
            JobBilling::DUE => 'ready_due',
            JobBilling::UNBILLED => 'ready_total',
            default => 'ready',
        };
        $amount = self::money($payment['amount'] ?? '0.00');

        return self::link($workspace, $to, $message, ['number' => $number, 'due' => $amount, 'total' => $amount]);
    }

    private static function recipient(object $workspace, User $actor, ?int $customer): ?object
    {
        return $customer === null ? null : self::recipients($workspace, $actor, [$customer])[$customer] ?? null;
    }

    /**
     * Those of these customers who can be written to, with one query for their numbers and one for their answers.
     *
     * @param  list<int|null>  $ids
     * @return array<int, object{id: int, name: string, phone: string}>
     */
    private static function recipients(object $workspace, User $actor, array $ids): array
    {
        $ids = array_values(array_filter($ids));
        if ($ids === [] || ! SalesReports::maySeePhones($actor, (int) $workspace->tenant_id)) {
            return [];
        }
        // Oldest first, so that the latest answer is the one kept for each customer. No answer is not a refusal.
        $answers = DB::table('consent_records')->where('tenant_id', $workspace->tenant_id)->whereIn('customer_id', $ids)
            ->where('purpose', CustomerProfiles::PURPOSE)->orderBy('occurred_at')->orderBy('id')->pluck('decision', 'customer_id');

        return CustomerProfiles::query($workspace)->whereIn('id', $ids)->whereNotNull('phone')->get(['id', 'name', 'phone'])
            ->filter(fn (object $customer): bool => (bool) ($answers[$customer->id] ?? true)
                && CustomerProfiles::isInternationalPhone($customer->phone) && preg_match(self::LOCAL_LANDLINE, $customer->phone) !== 1)
            ->keyBy('id')->all();
    }

    /** @param array<string, string> $details */
    private static function link(object $workspace, object $to, string $message, array $details): string
    {
        $shop = app()->getLocale() === 'en' && $workspace->name_en ? $workspace->name_en : $workspace->name_bn;
        $text = __('whatsapp.'.$message, [...$details, 'shop' => $shop, 'name' => $to->name]);

        return 'https://wa.me/'.ltrim($to->phone, '+').'?text='.rawurlencode($text);
    }

    private static function money(string $amount): string
    {
        return Money::taka($amount, app()->getLocale());
    }
}
