@extends('site.layout')

@php
    $tight = $locale === 'en' ? 'tracking-tight' : '';
    $digits = fn (int $n): string => \App\PublicSite::digits((string) $n, $locale);
    // The first of the tools are listed beside the headline; the search reaches all of them.
    $shown = 6;
    $stationIcons = ['clipboard', 'receipt', 'wallet', 'chart'];
    $sample = trans('site.home.sample');
@endphp

@section('content')
    {{-- Hero: the message on one side, a way straight into a tool on the other. --}}
    <section class="on-navy bg-blue-700 text-white">
        <div class="mx-auto grid max-w-6xl items-center gap-8 px-4 pt-6 pb-10 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12 lg:pt-10 lg:pb-12">
            <div>
                <h1 class="text-4xl font-bold sm:text-5xl lg:text-6xl {{ $tight }}">{{ __('site.home.title') }}</h1>
                <p class="mt-4 max-w-xl text-lg text-blue-100">{{ __('site.home.lead') }}</p>
                <div class="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
                    @auth
                        <x-site.button :href="route('dashboard')" variant="accent" big icon="grid">{{ __('site.nav.dashboard') }}</x-site.button>
                    @else
                        <x-site.button :href="route('register')" variant="accent" big icon="userPlus">{{ __('site.home.cta_start') }}</x-site.button>
                    @endauth
                    <a href="#tools" class="inline-flex min-h-11 items-center gap-2 font-bold underline underline-offset-4"><x-site.icon name="grid" />{{ __('site.home.see_tools') }}</a>
                </div>
                <ul class="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-blue-50">
                    @foreach (trans('site.home.trust') as $point)
                        <li class="flex items-center gap-2"><x-site.icon name="check" class="text-accent" />{{ $point }}</li>
                    @endforeach
                </ul>
            </div>

            <div class="on-paper rounded-card bg-white text-ink shadow-lift">
                <div class="px-5 pt-4 pb-3">
                    <h2 class="text-2xl font-bold">{{ __('site.home.finder_title') }}</h2>
                    {{-- Shown by resources/js/site.ts: without scripts there is nothing it could do. --}}
                    <div class="mt-3" data-search-box hidden>
                        <label class="flex min-h-12 items-center gap-2 rounded-control border-2 border-field px-3 text-muted focus-within:border-blue-700 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-blue-700">
                            <x-site.icon name="search" class="shrink-0" />
                            <span class="sr-only">{{ __('site.home.search_label') }}</span>
                            <input type="search" data-tool-search autocomplete="off" placeholder="{{ __('site.home.search_placeholder') }}" class="h-11 min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted">
                        </label>
                    </div>
                </div>
                <ul class="grid border-t-2 border-dashed border-line p-2 sm:grid-cols-2">
                    @foreach ($tools as $i => $tool)
                        <li data-tool="{{ mb_strtolower(__('site.tools.'.$tool['key'].'.name', [], 'bn').' '.__('site.tools.'.$tool['key'].'.name', [], 'en')) }}" @if ($i < $shown) data-featured @else hidden @endif>
                            <a href="{{ route($tool['route']) }}" class="flex min-h-14 items-center gap-3 rounded-lg px-3 py-1 font-bold hover:bg-blue-50">
                                <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><x-site.icon :name="$tool['icon']" /></span>
                                <span class="min-w-0">{{ __('site.tools.'.$tool['key'].'.name') }}</span>
                            </a>
                        </li>
                    @endforeach
                </ul>
                <p class="px-5 pb-3 text-muted" data-tool-none hidden>{{ __('site.home.search_none') }}</p>
                <p class="sr-only" role="status" data-tool-status data-found="{{ __('site.home.search_found') }}" data-none="{{ __('site.home.search_none') }}" data-digits="{{ $locale }}"></p>
                <a href="#tools" class="flex min-h-12 items-center justify-center gap-2 border-t-2 border-dashed border-line px-5 font-bold text-blue-700 underline underline-offset-4"><x-site.icon name="grid" />{{ __('site.home.all_tools', ['count' => $digits(count($tools))]) }}</a>
            </div>
        </div>
    </section>

    {{-- The product itself, with the sample data, and one job drawn as its slip. --}}
    <section class="bg-carbon pb-10 sm:bg-[linear-gradient(to_bottom,var(--color-blue-700)_0_10rem,var(--color-carbon)_10rem)] lg:pb-14">
        <div class="relative mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-0">
            <picture class="block">
                <source media="(max-width: 640px)" srcset="{{ asset('images/site/dashboard-'.$locale.'-phone.webp') }}" width="360" height="740">
                <img src="{{ asset('images/site/dashboard-'.$locale.'.webp') }}" width="1280" height="860" alt="{{ __('site.home.shot_alt') }}" class="mx-auto h-auto w-full max-w-xs rounded-xl border border-line bg-white shadow-[0_34px_60px_-28px_rgb(16_37_77/0.55)] sm:max-w-none">
            </picture>

            <div class="mx-auto mt-4 max-w-xs rounded-card border border-line bg-white p-4 text-ink shadow-lift sm:max-w-sm lg:absolute lg:right-2 lg:-bottom-6 lg:mt-0 lg:w-80">
                <div class="flex items-center justify-between gap-3">
                    <span class="text-xl font-bold tabular-nums">{{ $sample['number'] }}</span>
                    <span class="inline-flex items-center gap-1.5 rounded-md border-2 border-current bg-warning-tint px-2 py-0.5 text-sm font-bold text-warning"><x-site.icon name="clock" class="size-4" />{{ $sample['status'] }}</span>
                </div>
                <p class="mt-1">{{ $sample['service'] }}</p>
                <ol class="mt-3 grid grid-cols-4 gap-1 border-t-2 border-dashed border-line pt-3 text-center text-xs text-muted">
                    @foreach ($sample['stages'] as $i => $stage)
                        <li @if ($i === 1) aria-current="step" @endif class="before:mb-1 before:block before:h-2 before:rounded {{ $i === 0 ? 'before:bg-blue-900' : ($i === 1 ? 'font-bold text-ink before:bg-accent' : 'before:bg-blue-100') }}">{{ $stage }}</li>
                    @endforeach
                </ol>
                <p class="mt-3 flex justify-between gap-3"><span>{{ $sample['total'] }}</span><span class="font-bold text-warning">{{ $sample['due'] }}</span></p>
            </div>

            <p class="mt-4 text-center text-sm text-muted sm:text-left lg:pr-96">{{ __('site.home.demo_note') }}</p>
        </div>
    </section>

    {{-- A day in the shop, in order. --}}
    <section class="bg-white" aria-labelledby="shop-title">
        <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <h2 id="shop-title" class="text-3xl font-bold text-ink sm:text-4xl">{{ __('site.home.shop_title') }}</h2>
            <p class="mt-2 text-lg text-muted">{{ __('site.home.shop_lead') }}</p>
            <a href="#facilities" class="mt-2 inline-flex min-h-11 items-center gap-2 font-bold text-blue-700 underline underline-offset-4"><x-site.icon name="arrow" />{{ __('site.facilities.jump') }}</a>
            <ol class="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0">
                @foreach (trans('site.home.steps') as $i => $step)
                    <li class="group relative pt-12 lg:px-5 lg:first:pl-0">
                        <span class="absolute inset-x-0 top-4 border-t-[3px] border-dashed border-line" aria-hidden="true"></span>
                        <span class="absolute top-0 left-0 grid size-9 place-items-center rounded-full lg:left-5 lg:group-first:left-0 {{ $loop->last ? 'bg-accent text-on-accent' : 'bg-blue-700 text-white' }}"><x-site.icon :name="$stationIcons[$i] ?? 'check'" /></span>
                        <h3 class="text-xl font-bold text-ink">{{ $step['title'] }}</h3>
                        <p class="mt-1 text-muted">{{ $step['text'] }}</p>
                    </li>
                @endforeach
            </ol>
        </div>
    </section>

    <section id="tools" class="scroll-mt-20 bg-carbon" aria-labelledby="tools-title">
        <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <h2 id="tools-title" class="text-3xl font-bold text-ink sm:text-4xl">{{ __('site.nav.tools') }}</h2>
            <p class="mt-2 text-lg text-muted">{{ __('site.home.tools_lead') }}</p>
            <x-site.tool-board :tools="$tools" class="mt-8" />
        </div>
    </section>

    {{-- The privacy promise, only as far as it is true: the free tools never send a file to the server. --}}
    <section class="bg-accent text-on-accent" aria-labelledby="privacy-title">
        <div class="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12">
            <div>
                <h2 id="privacy-title" class="text-3xl font-bold sm:text-4xl">{{ __('site.home.privacy_title') }}</h2>
                <p class="mt-3 text-lg">{{ __('site.home.privacy_lead') }}</p>
            </div>
            <ul class="space-y-3">
                @foreach (trans('site.home.privacy_points') as $point)
                    <li class="flex gap-3 rounded-control bg-white/55 px-4 py-3"><x-site.icon name="check" class="mt-1 shrink-0" /><span>{{ $point }}</span></li>
                @endforeach
            </ul>
        </div>
    </section>

    <section id="facilities" class="scroll-mt-20 bg-carbon" aria-labelledby="facilities-title">
        <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <h2 id="facilities-title" class="text-3xl font-bold text-ink sm:text-4xl">{{ __('site.facilities.title') }}</h2>
            <p class="mt-2 text-lg text-muted">{{ __('site.facilities.lead') }}</p>
            <p class="mt-1 text-muted">{{ __('site.facilities.free_note') }}</p>
            <x-site.facilities :groups="$facilities" class="mt-8" />
            <div class="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
                @auth
                    <x-site.button :href="route('dashboard')" variant="accent" big icon="grid">{{ __('site.nav.dashboard') }}</x-site.button>
                @else
                    <x-site.button :href="route('register')" variant="accent" big icon="userPlus">{{ __('site.home.cta_start') }}</x-site.button>
                @endauth
                <a href="{{ route('site.pricing', $locale) }}" class="inline-flex min-h-11 items-center gap-2 font-bold text-blue-700 underline underline-offset-4"><x-site.icon name="tag" />{{ __('site.facilities.compare') }}</a>
            </div>
        </div>
    </section>

    @if ($plans !== [])
        <section class="bg-white" aria-labelledby="plans-title">
            <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20 {{ count($plans) === 1 ? 'grid items-center gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12' : '' }}">
                <div>
                    <h2 id="plans-title" class="text-3xl font-bold text-ink sm:text-4xl">{{ __('site.home.plans_title') }}</h2>
                    <p class="mt-2 text-lg text-muted">{{ __('site.home.plans_lead') }}</p>
                    <a href="{{ route('site.pricing', $locale) }}" class="mt-2 inline-flex min-h-11 items-center gap-2 font-bold text-blue-700 underline underline-offset-4"><x-site.icon name="tag" />{{ __('site.home.plans_all') }}</a>
                </div>
                <ul class="grid gap-5 {{ count($plans) === 1 ? 'w-full max-w-md lg:justify-self-end' : 'mt-8 md:grid-cols-2 lg:grid-cols-3' }}">
                    @foreach ($plans as $plan)
                        <li><x-site.plan-slip :plan="$plan" heading="h3" /></li>
                    @endforeach
                </ul>
            </div>
        </section>
    @endif

    <section class="bg-carbon" aria-labelledby="faq-title">
        <div class="mx-auto grid max-w-6xl gap-6 px-4 py-14 sm:px-6 lg:grid-cols-[0.9fr_1.6fr] lg:gap-12 lg:py-20">
            <div>
                <h2 id="faq-title" class="text-3xl font-bold text-ink sm:text-4xl">{{ __('site.home.faq_title') }}</h2>
                <p class="mt-2 text-lg text-muted">{{ __('site.home.faq_lead') }}</p>
                <a href="{{ route('site.help', $locale) }}" class="mt-2 inline-flex min-h-11 min-w-11 items-center gap-2 font-bold text-blue-700 underline underline-offset-4"><x-site.icon name="help" />{{ __('site.nav.help') }}</a>
            </div>
            @include('site.faq-list', ['faq' => $faq])
        </div>
    </section>

    <section class="on-navy bg-blue-700 text-white" aria-labelledby="final-title">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-12 sm:px-6 lg:py-16">
            <div>
                <h2 id="final-title" class="text-3xl font-bold sm:text-4xl">{{ __('site.home.final_title') }}</h2>
                <p class="mt-2 text-lg text-blue-100">{{ __('site.home.final_lead') }}</p>
            </div>
            <div class="flex flex-wrap gap-3">
                @auth
                    <x-site.button :href="route('dashboard')" variant="accent" big icon="grid">{{ __('site.nav.dashboard') }}</x-site.button>
                @else
                    <x-site.button :href="route('register')" variant="accent" big icon="userPlus">{{ __('site.home.cta_start') }}</x-site.button>
                    <x-site.button :href="route('login')" variant="outline-light" big icon="login">{{ __('site.nav.login') }}</x-site.button>
                @endauth
            </div>
        </div>
    </section>
@endsection
