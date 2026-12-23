<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** A shop's prices for the print cost calculator. Saving adds a new version; an old version is never changed. */
final class PrintRateCards
{
    /** @return array{id: int, version: int, rules: array<string, mixed>}|null */
    public static function current(int $tenant): ?array
    {
        $card = DB::table('print_rate_cards')->where('tenant_id', $tenant)->orderByDesc('version')->first(['id', 'version', 'rules']);

        return $card === null ? null : [
            'id' => (int) $card->id, 'version' => (int) $card->version,
            'rules' => json_decode($card->rules, true, flags: JSON_THROW_ON_ERROR),
        ];
    }

    /**
     * Turns the validated form into the stored rules: sizes in a fixed order, weights and discount tiers sorted,
     * every amount with two decimals and a binding code that matches its place in the list.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public static function rules(array $input): array
    {
        $price = fn (mixed $value): ?string => ($value === null || $value === '') ? null : Money::decimal((string) $value);
        $sizes = [];
        foreach (PrintCost::SIZES as $name) {
            if (! isset($input['sizes'][$name])) {
                continue;
            }
            $size = $input['sizes'][$name];
            $papers = array_map(fn (array $paper): array => ['gsm' => (int) $paper['gsm'], 'price' => Money::decimal((string) $paper['price'])], array_values($size['papers']));
            usort($papers, fn (array $a, array $b): int => $a['gsm'] <=> $b['gsm']);
            $sizes[$name] = [
                'bw' => $price($size['bw'] ?? null), 'color' => $price($size['color'] ?? null), 'papers' => $papers,
                'lamination' => ['matt' => $price($size['lamination']['matt'] ?? null), 'gloss' => $price($size['lamination']['gloss'] ?? null)],
            ];
        }

        $binding = [];
        foreach (array_values($input['binding'] ?? []) as $index => $row) {
            $english = trim((string) ($row['name_en'] ?? ''));
            $binding[] = ['code' => 'b'.($index + 1), 'name_bn' => trim($row['name_bn']), 'name_en' => $english === '' ? null : $english,
                'price' => Money::decimal((string) $row['price'])];
        }

        $discounts = array_map(fn (array $tier): array => ['min_sides' => (int) $tier['min_sides'], 'percent' => (string) BigDecimal::of($tier['percent'])->toScale(2)], array_values($input['discounts'] ?? []));
        usort($discounts, fn (array $a, array $b): int => $a['min_sides'] <=> $b['min_sides']);

        return [
            'sizes' => $sizes, 'binding' => $binding, 'discounts' => $discounts,
            'minimum' => Money::decimal((string) ($input['minimum'] ?? '0')),
            'urgent' => ['percent' => (string) BigDecimal::of($input['urgent_percent'] ?? '0')->toScale(2), 'flat' => Money::decimal((string) ($input['urgent_flat'] ?? '0'))],
        ];
    }

    /**
     * @param  array<string, mixed>  $input  the validated form
     * @param  int  $baseVersion  the version the person was editing, 0 when the shop has no prices yet
     */
    public static function save(object $workspace, User $actor, array $input, int $baseVersion): void
    {
        $rules = self::rules($input);

        DB::transaction(function () use ($workspace, $actor, $rules, $baseVersion): void {
            PrintCostAccess::lock($workspace, $actor, true);
            $current = self::current($workspace->tenant_id);
            if (($current['version'] ?? 0) !== $baseVersion) {
                throw ValidationException::withMessages(['rates' => __('print_cost.rates_changed')]);
            }
            if ($current !== null && $current['rules'] == $rules) {
                return;
            }

            $version = $baseVersion + 1;
            $id = DB::table('print_rate_cards')->insertGetId([
                'tenant_id' => $workspace->tenant_id, 'version' => $version, 'rules' => json_encode($rules, JSON_THROW_ON_ERROR),
                'created_by_user_id' => $actor->getKey(), 'created_at' => now(),
            ]);
            AuditLog::append('print_rates.saved', 'print_rate_card', $id, $workspace->tenant_id, $actor->getKey(), ['version' => $version]);
        }, 3);
    }
}
