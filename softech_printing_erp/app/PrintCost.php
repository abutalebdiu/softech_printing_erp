<?php

namespace App;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use InvalidArgumentException;

/**
 * FR-23-01 to 23-11. The price of a print job from a shop's rate card.
 *
 * Every amount is a BigDecimal with two decimals, so nothing is a float and nothing can overflow. A page is
 * one printed side; a duplex job prints two pages on each sheet. The steps, in order:
 *   print       pages x copies, times the side rate for the size and colour
 *   paper       sheets, times the price of the chosen weight (GSM)
 *   lamination  sheets, times the lamination price for the size
 *   binding     copies, times the price of the chosen binding
 *   discount    the percent of the highest tier reached by printed sides, taken off the subtotal, rounded down
 *   minimum     raises the charge to the shop's minimum when it falls below it
 *   urgent      a percent of the charge (rounded half up) plus a flat amount
 */
final class PrintCost
{
    public const SIZES = ['A5', 'A4', 'A3', 'Legal', 'Letter'];

    public const COLORS = ['bw', 'color'];

    public const LAMINATIONS = ['matt', 'gloss'];

    public const MAX_PAGES = 10000;

    public const MAX_COPIES = 10000;

    public const MAX_PAPERS = 12;

    public const MAX_BINDINGS = 8;

    public const MAX_TIERS = 6;

    public const RATE_RULE = 'regex:/\A[0-9]{1,6}(?:\.[0-9]{1,2})?\z/';

    public const PERCENT_RULE = 'regex:/\A[0-9]{1,3}(?:\.[0-9]{1,2})?\z/';

    /**
     * @param  array<string, mixed>  $rules  a rate card as stored by PrintRateCards
     * @param  array{size: string, gsm: int, color: string, duplex: bool, lamination: string, binding: ?string, pages: int, copies: int, urgent: bool}  $input
     * @return array{sides: int, sheets: int, lines: list<array<string, mixed>>, subtotal: string, discount_percent: string, discount: string, minimum_adjustment: string, urgent: string, total: string}
     *
     * @throws InvalidArgumentException when the input asks for something the rate card does not offer
     */
    public static function calculate(array $rules, array $input): array
    {
        $size = $rules['sizes'][$input['size']] ?? null;
        $rate = $size[$input['color']] ?? null;
        $paper = $size === null ? null : self::first($size['papers'], fn (array $row): bool => $row['gsm'] === $input['gsm']);
        if ($size === null || $rate === null || $paper === null) {
            throw new InvalidArgumentException('The rate card does not offer this size, colour and weight.');
        }

        $sides = $input['pages'] * $input['copies'];
        $sheets = ($input['duplex'] ? intdiv($input['pages'] + 1, 2) : $input['pages']) * $input['copies'];
        $lines = [
            self::line('print', $sides, $rate),
            self::line('paper', $sheets, $paper['price'], ['gsm' => $paper['gsm']]),
        ];

        if ($input['lamination'] !== 'none') {
            $price = $size['lamination'][$input['lamination']] ?? null;
            if ($price === null) {
                throw new InvalidArgumentException('The rate card does not offer this lamination for the size.');
            }
            $lines[] = self::line('lamination', $sheets, $price, ['type' => $input['lamination']]);
        }

        if ($input['binding'] !== null) {
            $binding = self::first($rules['binding'], fn (array $row): bool => $row['code'] === $input['binding']);
            if ($binding === null) {
                throw new InvalidArgumentException('The rate card does not offer this binding.');
            }
            $lines[] = self::line('binding', $input['copies'], $binding['price'], ['name_bn' => $binding['name_bn'], 'name_en' => $binding['name_en']]);
        }

        $subtotal = array_reduce($lines, fn (BigDecimal $sum, array $line): BigDecimal => $sum->plus($line['amount']), BigDecimal::zero()->toScale(2));

        $percent = BigDecimal::zero()->toScale(2);
        foreach ($rules['discounts'] as $tier) {
            if ($sides >= $tier['min_sides']) {
                $percent = BigDecimal::of($tier['percent']);
            }
        }
        $discount = $subtotal->multipliedBy($percent)->dividedBy(100, 2, RoundingMode::Down);
        $charge = $subtotal->minus($discount);

        $minimum = BigDecimal::of($rules['minimum']);
        $adjustment = $charge->isLessThan($minimum) ? $minimum->minus($charge) : BigDecimal::zero()->toScale(2);
        $charge = $charge->plus($adjustment);

        $urgent = BigDecimal::zero()->toScale(2);
        if ($input['urgent']) {
            $urgent = $charge->multipliedBy($rules['urgent']['percent'])->dividedBy(100, 2, RoundingMode::HalfUp)->plus($rules['urgent']['flat']);
        }

        return [
            'sides' => $sides, 'sheets' => $sheets,
            'lines' => array_map(fn (array $line): array => [...$line, 'amount' => (string) $line['amount']], $lines),
            'subtotal' => (string) $subtotal, 'discount_percent' => (string) $percent, 'discount' => (string) $discount,
            'minimum_adjustment' => (string) $adjustment, 'urgent' => (string) $urgent, 'total' => (string) $charge->plus($urgent)->toScale(2),
        ];
    }

    /**
     * What a job asks for that the rate card does not offer, as the form field and the message to show for it.
     *
     * @param  array<string, mixed>  $rules
     * @param  array<string, mixed>  $input
     * @return array<string, string>
     */
    public static function unavailable(array $rules, array $input): array
    {
        $size = $rules['sizes'][$input['size']] ?? null;
        if ($size === null) {
            return ['size' => __('print_cost.not_offered.size')];
        }
        $problems = [];
        if (($size[$input['color']] ?? null) === null) {
            $problems['color'] = __('print_cost.not_offered.color');
        }
        if (self::first($size['papers'], fn (array $row): bool => $row['gsm'] === (int) $input['gsm']) === null) {
            $problems['gsm'] = __('print_cost.not_offered.gsm');
        }
        if ($input['lamination'] !== 'none' && ($size['lamination'][$input['lamination']] ?? null) === null) {
            $problems['lamination'] = __('print_cost.not_offered.lamination');
        }
        if (($input['binding'] ?? null) !== null && self::first($rules['binding'], fn (array $row): bool => $row['code'] === $input['binding']) === null) {
            $problems['binding'] = __('print_cost.not_offered.binding');
        }

        return $problems;
    }

    /**
     * The validated form as the typed input that calculate() takes.
     *
     * @param  array<string, mixed>  $data
     * @return array{size: string, gsm: int, color: string, duplex: bool, lamination: string, binding: ?string, pages: int, copies: int, urgent: bool}
     */
    public static function input(array $data): array
    {
        return [
            'size' => (string) $data['size'], 'gsm' => (int) $data['gsm'], 'color' => (string) $data['color'], 'duplex' => (bool) $data['duplex'],
            'lamination' => (string) $data['lamination'], 'binding' => ($data['binding'] ?? null) === null ? null : (string) $data['binding'],
            'pages' => (int) $data['pages'], 'copies' => (int) $data['copies'], 'urgent' => (bool) $data['urgent'],
        ];
    }

    /**
     * @param  array<string, mixed>  $extra
     * @return array{key: string, quantity: int, rate: string, amount: BigDecimal}&array<string, mixed>
     */
    private static function line(string $key, int $quantity, string $rate, array $extra = []): array
    {
        return ['key' => $key, 'quantity' => $quantity, 'rate' => $rate, ...$extra,
            'amount' => BigDecimal::of($rate)->multipliedBy($quantity)->toScale(2)];
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @return array<string, mixed>|null
     */
    private static function first(array $rows, callable $matches): ?array
    {
        foreach ($rows as $row) {
            if ($matches($row)) {
                return $row;
            }
        }

        return null;
    }
}
