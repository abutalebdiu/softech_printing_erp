{{-- The page a customer opens from a shop's private link. No script and no account; nothing about anyone else. --}}
@php
    use App\Money;
    use App\PublicSite;
    use Carbon\Carbon;

    $pick = fn (string $key): string => $locale === 'en' ? ($job['shop'][$key.'_en'] ?? $job['shop'][$key.'_bn']) : $job['shop'][$key.'_bn'];
    $when = fn (string $value): string => PublicSite::digits(Carbon::parse($value, 'UTC')->setTimezone('Asia/Dhaka')->locale($locale)
        ->isoFormat($locale === 'bn' ? 'D MMMM YYYY, A h:mm' : 'D MMMM YYYY, h:mm A'), $locale);
    $quantity = function (string $value, ?string $unit) use ($locale): string {
        $number = rtrim(rtrim($value, '0'), '.');
        $count = PublicSite::digits($number, $locale);

        return $unit ? trans_choice('tracking.quantity.'.$unit, (float) $number, ['count' => $count]) : $count;
    };
    $stages = ['received', 'processing', 'ready', 'delivered'];
    $other = $locale === 'bn' ? 'en' : 'bn';
@endphp
<!DOCTYPE html>
<html lang="{{ $locale }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow, noarchive">
    <link rel="icon" href="{{ asset('favicon.ico') }}" sizes="any">
    <title>{{ $job ? __('tracking.title').' · '.$job['number'] : __('tracking.gone_title') }}</title>
    @if (file_exists(public_path('build/manifest.json')) || file_exists(public_path('hot')))
        @vite(['resources/css/app.css'])
    @endif
</head>
<body class="site min-h-screen bg-carbon text-ink antialiased">
    <header class="on-navy bg-blue-700 text-white">
        <div class="mx-auto flex min-h-17 max-w-md items-center justify-between gap-3 px-4 py-2">
            <p class="min-w-0 wrap-anywhere">
                @if ($job)
                    <span class="block font-heading text-xl font-bold">{{ $pick('name') }}</span>
                    <span class="block text-sm text-blue-100">{{ $pick('branch') }}</span>
                @else
                    <span class="block font-heading text-xl font-bold">{{ __('site.brand') }}</span>
                @endif
            </p>
            <a href="?lang={{ $other }}" lang="{{ $other }}" hreflang="{{ $other }}" class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-control border border-white/50 px-3 font-medium hover:bg-white/10"><x-site.icon name="globe" />{{ __('tracking.language') }}</a>
        </div>
    </header>

    <main class="mx-auto max-w-md px-4 py-5">
        <article class="rounded-card border border-line bg-white shadow-lift">
            @if (! $job)
                <div class="p-5">
                    <h1 class="text-2xl font-bold">{{ __('tracking.gone_title') }}</h1>
                    <p class="mt-2 text-muted">{{ __('tracking.gone_text') }}</p>
                </div>
            @else
                <div class="p-5">
                    <p class="text-sm text-muted">{{ __('tracking.number', ['number' => $job['number']]) }}</p>
                    <h1 class="mt-1 text-2xl font-bold">{{ __('tracking.heading.'.$job['status']) }}</h1>
                    @if ($job['status'] === 'delivered' && $job['delivered'])
                        <p class="mt-1">{{ __('tracking.delivered_on', ['date' => $when($job['delivered'])]) }}</p>
                    @elseif (in_array($job['status'], ['received', 'processing'], true) && $job['due'])
                        <p class="mt-1">{{ __(Carbon::parse($job['due'], 'UTC')->isPast() ? 'tracking.due_past' : 'tracking.due', ['date' => $when($job['due'])]) }}</p>
                    @endif
                    @if ($job['status'] !== 'cancelled')
                        <ol aria-label="{{ __('tracking.stage_label') }}" class="mt-4 grid grid-cols-4 gap-1 text-center text-sm">
                            @foreach ($stages as $index => $stage)
                                @php($at = array_search($job['status'], $stages, true))
                                <li @if ($index === $at) aria-current="step" @endif @class([
                                    'before:mb-1 before:block before:h-2 before:rounded',
                                    'text-muted before:bg-blue-900' => $index < $at,
                                    'font-bold text-ink before:bg-accent' => $index === $at,
                                    'text-muted before:bg-blue-100' => $index > $at,
                                ])>{{ __('tracking.stages.'.$stage) }}@if ($index < $at)<span class="sr-only"> ({{ __('tracking.stage_done') }})</span>@endif</li>
                            @endforeach
                        </ol>
                    @endif
                </div>
                <section class="border-t-2 border-dashed border-line p-5">
                    <h2 class="text-lg font-bold">{{ __('tracking.services') }}</h2>
                    <ul class="mt-2 divide-y divide-line">
                        @foreach ($job['items'] as $item)
                            <li class="flex flex-wrap justify-between gap-x-3 py-2">
                                <span class="min-w-0 wrap-anywhere">{{ $locale === 'en' ? ($item['name_en'] ?? $item['name_bn']) : $item['name_bn'] }}</span>
                                <span class="text-muted">{{ $quantity($item['quantity'], $item['unit']) }}</span>
                            </li>
                        @endforeach
                    </ul>
                </section>
                @if ($money = $job['money'])
                    <section class="border-t-2 border-dashed border-line p-5">
                        <h2 class="sr-only">{{ __('tracking.money') }}</h2>
                        <dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                            <dt>{{ $money['billed'] ? __('tracking.bill', ['number' => $money['number']]) : __('tracking.price') }}</dt>
                            <dd class="text-end">{{ Money::taka($money['total'], $locale) }}</dd>
                            @if ($money['billed'])
                                <dt>{{ __('tracking.paid') }}</dt>
                                <dd class="text-end">{{ Money::taka($money['paid'], $locale) }}</dd>
                                @if ((float) $money['due'] > 0)
                                    <dt class="text-xl font-bold">{{ __('tracking.due_amount') }}</dt>
                                    <dd class="text-end text-xl font-bold">{{ Money::taka($money['due'], $locale) }}</dd>
                                @endif
                            @endif
                        </dl>
                        @if (! $money['billed'])
                            <p class="mt-1 text-sm text-muted">{{ __('tracking.not_billed') }}</p>
                        @elseif ((float) $money['due'] <= 0)
                            <p class="mt-2 font-bold text-success">{{ __('tracking.settled') }}</p>
                        @endif
                    </section>
                @endif
                @if ($job['shop']['phone'] || $job['shop']['address'])
                    <div class="border-t-2 border-dashed border-line p-5">
                        @if ($job['shop']['phone'])
                            <x-site.button :href="'tel:'.preg_replace('/[^0-9+]/', '', $job['shop']['phone'])" variant="accent" big class="w-full">
                                <x-site.icon name="phone" />{{ __('tracking.call') }}
                            </x-site.button>
                            <p class="mt-2 text-center text-muted">{{ PublicSite::digits($job['shop']['phone'], $locale) }}</p>
                        @endif
                        @if ($job['shop']['address'])
                            <p class="mt-2 text-center text-muted wrap-anywhere">{{ $job['shop']['address'] }}</p>
                        @endif
                    </div>
                @endif
            @endif
        </article>
        @if ($job)
            <p class="mt-4 text-sm text-muted">{{ __('tracking.note') }}</p>
        @endif
    </main>
</body>
</html>
